// Cloud computers («Облако dotop»): a person's own Linux on our servers, for when there is no computer at
// hand — an iPhone, an Android phone, Blender or Unity work that a phone cannot run. Each one is a separate
// small virtual machine (an AWS Fargate task), so people never share a kernel, files or a network card.
// Inside runs the same agent as on a person's computer, so ИИ-мир works with it unchanged: projects, tasks,
// files, «Опубликовать как обновление». Files live in /work and are saved between sessions (on stop and every
// few minutes); a computer nobody uses for a while stops by itself, and the minutes it ran are counted.
//
// Two kinds of computers. «Процессор»: a Fargate task, no screen — the AI works in it, Blender renders on the
// processor. «Видеокарта»: an EC2 machine with an NVIDIA card and a desktop the person sees and uses in the
// browser (the picture goes through our server, see server/screen.mjs) — Blender, Godot, Unity with a window,
// rendering on the card.
//
// Runners: «ecs» starts Fargate tasks (BOX_CLUSTER, BOX_TASK_ARM, BOX_TASK_X86, BOX_SUBNETS,
// BOX_SECURITY_GROUP); with BOX_GPU_AMI set (deploy/aws/gpu-setup.sh) the cards start as EC2 instances in the
// same subnets and security group. «local» runs the boot script as a process on this machine, for development
// and tests only; without BOX_RUNNER the feature is off and the page says so. Files: S3 with BOX_BUCKET, else disk.
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

// Sizes and prices. cost — roughly what AWS charges us an hour in eu-north-1, on-demand, with a public address
// (for the cards also the 100 GB disk); price — what an hour costs the person from the balance. Plus includes
// hours of «Стандарт». A computer of the processor kind has no screen: the AI works in it, Blender renders
// without a window. One with a card has a desktop in the browser.
export const boxSizes = {
  standard: { kind: 'cpu', label: 'Стандарт', cpu: 2, memory: 4, disk: 30, arch: 'arm64', costUsdHour: 0.085, priceUsdHour: 0.15, what: 'Сайты, боты, программы, Godot, Python' },
  power: { kind: 'cpu', label: 'Мощный', cpu: 4, memory: 16, disk: 60, arch: 'x86_64', costUsdHour: 0.24, priceUsdHour: 0.4, what: 'Большие сборки и тесты, рендер Blender на процессоре — без окна' },
  studio: { kind: 'cpu', label: 'Студия', cpu: 8, memory: 32, disk: 100, arch: 'x86_64', costUsdHour: 0.48, priceUsdHour: 0.8, what: 'Тяжёлые сборки, рендер Blender на 8 ядрах — без окна' },
  gpu: { kind: 'gpu', label: 'Видео T4', cpu: 4, memory: 16, disk: 100, arch: 'x86_64', instanceType: 'g4dn.xlarge', gpu: 'NVIDIA T4 · 16 ГБ', costUsdHour: 0.575, priceUsdHour: 0.99, what: 'Рабочий стол в браузере: Blender, Godot, Unity с окном, рендер на видеокарте' },
  gpuPro: { kind: 'gpu', label: 'Видео L4', cpu: 4, memory: 16, disk: 100, arch: 'x86_64', instanceType: 'g6.xlarge', gpu: 'NVIDIA L4 · 24 ГБ', costUsdHour: 0.87, priceUsdHour: 1.49, what: 'Новее и быстрее T4: тяжёлые сцены, Unity, рендер на видеокарте' }
};
export const boxKind = sizeKey => boxSizes[sizeKey]?.kind || 'cpu';
export const BOX_PLUS_MINUTES = 600;      // 10 hours of «Стандарт» a month in Plus
export const BOX_IDLE_MINUTES = 20;       // stops by itself after this long without tasks
export const BOX_SNAPSHOT_LIMIT = 3 * 1024 ** 3;

const monthKey = time => new Date(time).toISOString().slice(0, 7);

// What a run of minutes costs: Plus minutes of «Стандарт» first, the rest from the balance.
export function boxCharge(sizeKey, minutes, includedLeft) {
  const size = boxSizes[sizeKey] || boxSizes.standard;
  const included = sizeKey === 'standard' ? Math.min(minutes, Math.max(0, includedLeft)) : 0;
  return { included, paidUsd: Math.round((minutes - included) / 60 * size.priceUsdHour * 10000) / 10000 };
}

/* Runners */

function localRunner({ dataDir }) {
  const children = new Map();
  const script = fileURLToPath(new URL('../agent/box-boot.sh', import.meta.url));
  return {
    kind: 'local',
    async start({ boxId, env }) {
      const work = path.join(dataDir, 'box-work', boxId);
      await rm(work, { recursive: true, force: true });
      await mkdir(work, { recursive: true });
      const { openSync } = await import('node:fs');
      const log = openSync(path.join(dataDir, 'box-work', `${boxId}.log`), 'a');
      const child = spawn('bash', [script], { env: { ...process.env, ...env, DOTOP_WORK: work, DOTOP_SKIP_INSTALL: '1', PROSTIM_AGENT_CONFIG: '' }, stdio: ['ignore', log, log] });
      const id = `local-${boxId}-${Date.now()}`;
      children.set(id, child);
      child.on('exit', () => children.delete(id));
      return { taskId: id };
    },
    async stop(taskId) { children.get(taskId)?.kill('SIGTERM'); },
    async running(taskId) { return children.has(taskId); }
  };
}

function ecsRunner(env) {
  let client = null;
  const ecs = async () => {
    if (!client) { const { ECSClient } = await import('@aws-sdk/client-ecs'); client = new ECSClient({ region: env.AWS_REGION || env.BOX_REGION || 'eu-north-1' }); }
    return client;
  };
  return {
    kind: 'ecs',
    async start({ boxId, size, env: vars }) {
      const { RunTaskCommand } = await import('@aws-sdk/client-ecs');
      const result = await (await ecs()).send(new RunTaskCommand({
        cluster: env.BOX_CLUSTER,
        taskDefinition: size.arch === 'arm64' ? env.BOX_TASK_ARM : env.BOX_TASK_X86,
        launchType: 'FARGATE',
        count: 1,
        startedBy: `box-${boxId}`.slice(0, 36),
        networkConfiguration: { awsvpcConfiguration: { subnets: String(env.BOX_SUBNETS || '').split(',').filter(Boolean), securityGroups: [env.BOX_SECURITY_GROUP], assignPublicIp: 'ENABLED' } },
        overrides: {
          cpu: String(size.cpu * 1024), memory: String(size.memory * 1024), ephemeralStorage: { sizeInGiB: size.disk },
          containerOverrides: [{ name: 'box', environment: Object.entries(vars).map(([name, value]) => ({ name, value: String(value) })) }]
        }
      }));
      const task = result.tasks?.[0];
      if (!task) throw new Error(result.failures?.[0]?.reason || 'AWS не запустил компьютер');
      return { taskId: task.taskArn };
    },
    async stop(taskId) {
      const { StopTaskCommand } = await import('@aws-sdk/client-ecs');
      await (await ecs()).send(new StopTaskCommand({ cluster: env.BOX_CLUSTER, task: taskId, reason: 'Остановлен в dotop' }));
    },
    async running(taskId) {
      const { DescribeTasksCommand } = await import('@aws-sdk/client-ecs');
      const result = await (await ecs()).send(new DescribeTasksCommand({ cluster: env.BOX_CLUSTER, tasks: [taskId] }));
      const status = result.tasks?.[0]?.lastStatus;
      return Boolean(status && status !== 'STOPPED' && status !== 'DEPROVISIONING');
    }
  };
}

// A computer with a card: an EC2 instance from the NVIDIA image prepared by deploy/aws/gpu-setup.sh. Its user data
// sets the same environment a Fargate task gets and runs /box-boot.sh; when that ends, the machine shuts down,
// and a shut-down machine is deleted (InstanceInitiatedShutdownBehavior), so nothing is left to pay for.
const shellWord = value => `'${String(value).replace(/'/g, `'\\''`)}'`;
export function gpuUserData(vars) {
  return ['#!/bin/bash', ...Object.entries({ ...vars, DOTOP_GPU: '1' }).map(([name, value]) => `export ${name}=${shellWord(value)}`),
    'curl -fsSL --retry 5 "$DOTOP_SERVER/box-boot.sh" -o /tmp/dotop-boot.sh && bash /tmp/dotop-boot.sh > /var/log/dotop-box.log 2>&1',
    'shutdown -h now', ''].join('\n');
}

function ec2Runner(env) {
  let client = null;
  const ec2 = async () => {
    if (!client) { const { EC2Client } = await import('@aws-sdk/client-ec2'); client = new EC2Client({ region: env.AWS_REGION || env.BOX_REGION || 'eu-north-1' }); }
    return client;
  };
  return {
    kind: 'ec2',
    async start({ boxId, size, env: vars }) {
      const { RunInstancesCommand } = await import('@aws-sdk/client-ec2');
      const subnet = String(env.BOX_SUBNETS || '').split(',').filter(Boolean)[0];
      const result = await (await ec2()).send(new RunInstancesCommand({
        ImageId: env.BOX_GPU_AMI,
        InstanceType: size.instanceType,
        MinCount: 1,
        MaxCount: 1,
        InstanceInitiatedShutdownBehavior: 'terminate',
        UserData: Buffer.from(gpuUserData(vars)).toString('base64'),
        NetworkInterfaces: [{ DeviceIndex: 0, SubnetId: subnet, Groups: [env.BOX_SECURITY_GROUP], AssociatePublicIpAddress: true, DeleteOnTermination: true }],
        BlockDeviceMappings: [{ DeviceName: env.BOX_GPU_ROOT || '/dev/sda1', Ebs: { VolumeSize: size.disk, VolumeType: 'gp3', DeleteOnTermination: true, Encrypted: true } }],
        MetadataOptions: { HttpTokens: 'required', HttpEndpoint: 'enabled' },
        TagSpecifications: [{ ResourceType: 'instance', Tags: [{ Key: 'Name', Value: `dotop-box-${boxId}` }, { Key: 'dotop-box', Value: boxId }] }]
      }));
      const instance = result.Instances?.[0];
      if (!instance?.InstanceId) throw new Error('AWS не запустил компьютер с видеокартой');
      return { taskId: instance.InstanceId };
    },
    async stop(taskId) {
      const { TerminateInstancesCommand } = await import('@aws-sdk/client-ec2');
      await (await ec2()).send(new TerminateInstancesCommand({ InstanceIds: [taskId] }));
    },
    async running(taskId) {
      const { DescribeInstancesCommand } = await import('@aws-sdk/client-ec2');
      const result = await (await ec2()).send(new DescribeInstancesCommand({ InstanceIds: [taskId] }));
      const state = result.Reservations?.[0]?.Instances?.[0]?.State?.Name;
      return Boolean(state && ['pending', 'running'].includes(state));
    }
  };
}

// AWS says no machine with a card can be had (the project's quota is 0, or the type is sold out right now).
export function gpuRefusal(error) {
  const text = String(error?.name || '') + ' ' + String(error?.message || error || '');
  if (/VcpuLimitExceeded|vCPU limit|InstanceLimitExceeded/i.test(text)) return 'AWS пока не даёт машины с видеокартой: лимит проекта ещё не поднят. Попробуй позже или выбери компьютер на процессоре';
  if (/InsufficientInstanceCapacity/i.test(text)) return 'Сейчас у AWS нет свободных машин с этой видеокартой — попробуй через несколько минут или другую видеокарту';
  return '';
}

/* Where the files of a computer are kept between sessions */

function diskStore(dataDir) {
  const file = boxId => path.join(dataDir, 'boxes', `${boxId.replace(/[^\w-]/g, '')}.tgz`);
  return {
    async read(boxId) { try { const info = await stat(file(boxId)); return { stream: createReadStream(file(boxId)), size: info.size }; } catch { return null; } },
    async write(boxId, stream) { await mkdir(path.dirname(file(boxId)), { recursive: true }); await pipeline(stream, createWriteStream(`${file(boxId)}.part`)); const { rename } = await import('node:fs/promises'); await rename(`${file(boxId)}.part`, file(boxId)); },
    async remove(boxId) { await rm(file(boxId), { force: true }); }
  };
}

function s3Store(env) {
  let client = null;
  const s3 = async () => { if (!client) { const { S3Client } = await import('@aws-sdk/client-s3'); client = new S3Client({ region: env.AWS_REGION || env.BOX_REGION || 'eu-north-1' }); } return client; };
  const key = boxId => `boxes/${boxId.replace(/[^\w-]/g, '')}.tgz`;
  return {
    async read(boxId) {
      const { GetObjectCommand } = await import('@aws-sdk/client-s3');
      try { const result = await (await s3()).send(new GetObjectCommand({ Bucket: env.BOX_BUCKET, Key: key(boxId) })); return { stream: result.Body, size: result.ContentLength || 0 }; } catch { return null; }
    },
    async write(boxId, stream) {
      const { Upload } = await import('@aws-sdk/lib-storage');
      await new Upload({ client: await s3(), params: { Bucket: env.BOX_BUCKET, Key: key(boxId), Body: stream, ContentType: 'application/gzip' } }).done();
    },
    async remove(boxId) {
      const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');
      await (await s3()).send(new DeleteObjectCommand({ Bucket: env.BOX_BUCKET, Key: key(boxId) })).catch(() => {});
    }
  };
}

/* The computers of people */

// `changed(box)` tells the owner's pages that the computer's state moved; `stopped(box)` runs once it has stopped.
export function createBoxes({ D, save, env, dataDir, hasPlus, newDevice, online, randomId, now = () => Date.now(), changed = () => {}, stopped = () => {}, describeDevice = () => null }) {
  const kind = env.BOX_RUNNER || '';
  const runner = kind === 'ecs' ? ecsRunner(env) : kind === 'local' ? localRunner({ dataDir }) : null;
  // Cards: EC2 once the image is ready (BOX_GPU_AMI); in development the local runner plays them too.
  // BOX_GPU_VCPU is the project's AWS limit for them (gpu-setup.sh writes it): below one machine (4 vCPU) they read «скоро».
  const gpuRunner = kind === 'ecs' && env.BOX_GPU_AMI && Number(env.BOX_GPU_VCPU || 0) >= 4 ? ec2Runner(env) : kind === 'local' ? runner : null;
  const runnerFor = sizeKey => (boxKind(sizeKey) === 'gpu' ? gpuRunner : runner);
  const store = env.BOX_BUCKET ? s3Store(env) : diskStore(dataDir);
  D.boxes ||= {};

  const boxOf = userId => D.boxes[userId] || null;
  const usage = box => {
    const month = monthKey(now());
    if (box.month !== month) { box.month = month; box.minutes = {}; }
    box.minutes ||= {};
    return box.minutes;
  };
  const includedLeft = (user, box) => (hasPlus(user) ? BOX_PLUS_MINUTES : 0) - (box ? usage(box).standard || 0 : 0);

  function view(user) {
    const box = boxOf(user.id);
    // The agent inside has connected: it is running now, not at the next minute's tick.
    if (box?.status === 'starting' && box.deviceId && online(box.deviceId)) { box.status = 'running'; save(); changed(box); }
    const used = box ? usage(box) : {};
    const included = hasPlus(user) ? BOX_PLUS_MINUTES : 0;
    return {
      enabled: Boolean(runner), plus: hasPlus(user), balanceUsd: Math.max(0, Math.round((Number(user.cloudUsd) || 0) * 100) / 100),
      sizes: Object.entries(boxSizes).map(([key, size]) => ({ key, kind: size.kind, label: size.label, cpu: size.cpu, memory: size.memory, disk: size.disk, gpu: size.gpu || '', priceUsdHour: size.priceUsdHour, what: size.what, ready: Boolean(runnerFor(key)) })),
      includedMinutes: included, usedMinutes: used.standard || 0, minutesLeft: Math.max(0, included - (used.standard || 0)), idleMinutes: BOX_IDLE_MINUTES,
      box: box ? { id: box.id, size: box.size, kind: boxKind(box.size), status: box.status, online: Boolean(box.deviceId && online(box.deviceId)), startedAt: box.startedAt || 0, error: box.error || '', deviceId: box.deviceId || '', screen: Boolean(box.screen), device: box.deviceId ? describeDevice(box.deviceId, user.id) : null } : null
    };
  }

  async function start(user, sizeKey, origin) {
    if (!runner) throw Object.assign(new Error('Облачные компьютеры ещё не включены на сервере'), { status: 503 });
    const size = boxSizes[sizeKey] ? sizeKey : 'standard';
    if (!runnerFor(size)) throw Object.assign(new Error('Компьютеры с видеокартой ещё не включены: ждём, когда AWS откроет их проекту'), { status: 503 });
    let box = boxOf(user.id);
    if (box && ['starting', 'running'].includes(box.status)) return view(user);
    // Anyone can rent one, with Plus or without: Plus hours of «Стандарт» go first; past them the balance has to
    // hold at least an hour of the chosen size, so a computer is not started for a few minutes and cut off.
    if (!(size === 'standard' && includedLeft(user, box) > 0) && (Number(user.cloudUsd) || 0) < boxSizes[size].priceUsdHour) {
      throw Object.assign(new Error(`Пополни баланс хотя бы на час: «${boxSizes[size].label}» стоит $${boxSizes[size].priceUsdHour} в час`), { status: 402 });
    }
    box ||= D.boxes[user.id] = { id: randomId(), ownerId: user.id, createdAt: now(), minutes: {}, month: monthKey(now()) };
    // A fresh token every start: the old one stops working, so a token seen in a task's settings is short-lived.
    const device = newDevice(user, box);
    Object.assign(box, { size, status: 'starting', deviceId: device.id, startedAt: now(), lastTickAt: now(), lastActiveAt: now(), error: '' });
    save();
    changed(box);
    try {
      const { taskId } = await runnerFor(size).start({ boxId: box.id, size: boxSizes[size], env: { DOTOP_SERVER: env.BOX_SERVER || origin, DOTOP_TOKEN: device.token, DOTOP_BOX: box.id, ...(boxKind(size) === 'gpu' ? { DOTOP_GPU: '1' } : {}) } });
      box.taskId = taskId;
    } catch (error) {
      Object.assign(box, { status: 'stopped', error: (gpuRefusal(error) || String(error.message || error)).slice(0, 240) });
      stopped(box);
    }
    save();
    changed(box);
    return view(user);
  }

  async function stop(user, reason = '') {
    const box = boxOf(user.id);
    if (!box || box.status === 'stopped') return view(user);
    count(box, user);
    box.status = 'stopping';
    if (reason) box.error = reason;
    save();
    changed(box);
    try { if (box.taskId) await runnerFor(box.size)?.stop(box.taskId); } catch {}
    return view(user);
  }

  // Minutes since the last count go to the month; past Plus hours, the balance pays.
  function count(box, user) {
    if (!['starting', 'running', 'stopping'].includes(box.status)) return;
    const minutes = Math.max(0, (now() - (box.lastTickAt || now())) / 60000);
    box.lastTickAt = now();
    if (!minutes) return;
    const left = includedLeft(user, box);
    const { paidUsd } = boxCharge(box.size, minutes, left);
    const used = usage(box);
    used[box.size] = Math.round(((used[box.size] || 0) + minutes) * 100) / 100;
    if (paidUsd) user.cloudUsd = Math.round(((Number(user.cloudUsd) || 0) - paidUsd) * 10000) / 10000;
  }

  // Every minute: count, notice a computer that came up or went down, stop the idle and the unpaid.
  async function tick() {
    for (const box of Object.values(D.boxes)) {
      const user = D.users[box.ownerId];
      if (!user || box.status === 'stopped') continue;
      count(box, user);
      const isOnline = Boolean(box.deviceId && online(box.deviceId));
      if (box.status === 'starting' && isOnline) { box.status = 'running'; changed(box); }
      let alive = true;
      try { alive = box.taskId ? await runnerFor(box.size)?.running(box.taskId) : false; } catch {}
      if (!alive && box.status !== 'starting') { box.status = 'stopped'; box.taskId = ''; stopped(box); changed(box); continue; }
      if (box.status === 'starting' && !alive && now() - box.startedAt > (boxKind(box.size) === 'gpu' ? 180000 : 60000)) { Object.assign(box, { status: 'stopped', error: 'Компьютер не запустился', taskId: '' }); stopped(box); changed(box); continue; }
      if (box.status === 'running' && now() - (box.lastActiveAt || 0) > BOX_IDLE_MINUTES * 60000) await stop(user, `Остановлен: ${BOX_IDLE_MINUTES} минут без задач`);
      else if (box.status === 'running' && (box.size !== 'standard' ? (Number(user.cloudUsd) || 0) <= 0 : includedLeft(user, box) <= 0 && (Number(user.cloudUsd) || 0) <= 0)) await stop(user, 'Остановлен: закончились часы и баланс');
    }
    save();
  }

  const touch = deviceId => { const box = Object.values(D.boxes).find(item => item.deviceId === deviceId); if (box) box.lastActiveAt = now(); };
  const byDevice = deviceId => Object.values(D.boxes).find(item => item.deviceId === deviceId) || null;

  // The sizes and their prices for the top-up sheet, cheapest first; «ready» — this kind can start here now.
  const sizes = () => Object.entries(boxSizes).map(([key, size]) => ({ key, kind: size.kind, label: size.label, cpu: size.cpu, memory: size.memory, gpu: size.gpu || '', priceUsdHour: size.priceUsdHour, what: size.what, ready: Boolean(runnerFor(key)) })).sort((left, right) => left.priceUsdHour - right.priceUsdHour);
  return { enabled: Boolean(runner), view, sizes, start, stop, tick, touch, byDevice, store, runner };
}
