// Cloud computers («Облако dotop»): a person's own Linux on our servers, for when there is no computer at
// hand — an iPhone, an Android phone, Blender or Unity work that a phone cannot run. Each one is a separate
// small virtual machine (an AWS Fargate task), so people never share a kernel, files or a network card.
// Inside runs the same agent as on a person's computer, so ИИ-мир works with it unchanged: projects, tasks,
// files, «Опубликовать как обновление». Files live in /work and are saved between sessions (on stop and every
// few minutes); a computer nobody uses for a while stops by itself, and the minutes it ran are counted.
//
// Runners: «ecs» starts Fargate tasks (BOX_CLUSTER, BOX_TASK_ARM, BOX_TASK_X86, BOX_SUBNETS,
// BOX_SECURITY_GROUP); «local» runs the boot script as a process on this machine, for development and tests
// only; without BOX_RUNNER the feature is off and the page says so. Files: S3 when BOX_BUCKET is set, else disk.
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

// Sizes and prices. cost — roughly what AWS charges us an hour (Fargate in eu-north-1, on-demand, with a public
// address); price — what an hour costs the person from the balance. Plus includes hours of «Стандарт».
export const boxSizes = {
  standard: { label: 'Стандарт', cpu: 2, memory: 4, disk: 30, arch: 'arm64', costUsdHour: 0.085, priceUsdHour: 0.15, what: 'Сайты, боты, программы, Godot, Python' },
  power: { label: 'Мощный', cpu: 4, memory: 16, disk: 60, arch: 'x86_64', costUsdHour: 0.24, priceUsdHour: 0.4, what: 'Большие сборки, Blender на процессоре' },
  studio: { label: 'Студия', cpu: 8, memory: 32, disk: 100, arch: 'x86_64', costUsdHour: 0.48, priceUsdHour: 0.8, what: 'Blender-рендер, Unity в пакетном режиме' }
};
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

export function createBoxes({ D, save, env, dataDir, hasPlus, newDevice, online, randomId, now = () => Date.now() }) {
  const kind = env.BOX_RUNNER || '';
  const runner = kind === 'ecs' ? ecsRunner(env) : kind === 'local' ? localRunner({ dataDir }) : null;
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
    if (box?.status === 'starting' && box.deviceId && online(box.deviceId)) { box.status = 'running'; save(); }
    const used = box ? usage(box) : {};
    const included = hasPlus(user) ? BOX_PLUS_MINUTES : 0;
    return {
      enabled: Boolean(runner), plus: hasPlus(user), balanceUsd: Math.max(0, Math.round((Number(user.cloudUsd) || 0) * 100) / 100),
      sizes: Object.entries(boxSizes).map(([key, size]) => ({ key, label: size.label, cpu: size.cpu, memory: size.memory, disk: size.disk, priceUsdHour: size.priceUsdHour, what: size.what })),
      includedMinutes: included, usedMinutes: used.standard || 0, minutesLeft: Math.max(0, included - (used.standard || 0)), idleMinutes: BOX_IDLE_MINUTES,
      box: box ? { id: box.id, size: box.size, status: box.status, online: Boolean(box.deviceId && online(box.deviceId)), startedAt: box.startedAt || 0, error: box.error || '', deviceId: box.deviceId || '' } : null
    };
  }

  async function start(user, sizeKey, origin) {
    if (!runner) throw Object.assign(new Error('Облачные компьютеры ещё не включены на сервере'), { status: 503 });
    if (!hasPlus(user)) throw Object.assign(new Error('Облачный компьютер — в Плюсе'), { status: 402 });
    const size = boxSizes[sizeKey] ? sizeKey : 'standard';
    let box = boxOf(user.id);
    if (box && ['starting', 'running'].includes(box.status)) return view(user);
    if (size === 'standard' ? includedLeft(user, box) <= 0 && (Number(user.cloudUsd) || 0) <= 0.05 : (Number(user.cloudUsd) || 0) < boxSizes[size].priceUsdHour / 4) {
      throw Object.assign(new Error(size === 'standard' ? 'Часы Плюса на этот месяц закончились — пополни баланс' : `Пополни баланс: «${boxSizes[size].label}» стоит $${boxSizes[size].priceUsdHour} в час`), { status: 402 });
    }
    box ||= D.boxes[user.id] = { id: randomId(), ownerId: user.id, createdAt: now(), minutes: {}, month: monthKey(now()) };
    // A fresh token every start: the old one stops working, so a token seen in a task's settings is short-lived.
    const device = newDevice(user, box);
    Object.assign(box, { size, status: 'starting', deviceId: device.id, startedAt: now(), lastTickAt: now(), lastActiveAt: now(), error: '' });
    save();
    try {
      const { taskId } = await runner.start({ boxId: box.id, size: boxSizes[size], env: { DOTOP_SERVER: env.BOX_SERVER || origin, DOTOP_TOKEN: device.token, DOTOP_BOX: box.id } });
      box.taskId = taskId;
    } catch (error) {
      Object.assign(box, { status: 'stopped', error: String(error.message || error).slice(0, 200) });
    }
    save();
    return view(user);
  }

  async function stop(user, reason = '') {
    const box = boxOf(user.id);
    if (!box || box.status === 'stopped') return view(user);
    count(box, user);
    box.status = 'stopping';
    if (reason) box.error = reason;
    save();
    try { if (box.taskId) await runner?.stop(box.taskId); } catch {}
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
      if (box.status === 'starting' && isOnline) box.status = 'running';
      let alive = true;
      try { alive = box.taskId ? await runner?.running(box.taskId) : false; } catch {}
      if (!alive && box.status !== 'starting') { box.status = 'stopped'; box.taskId = ''; continue; }
      if (box.status === 'starting' && !alive && now() - box.startedAt > 60000) { Object.assign(box, { status: 'stopped', error: 'Компьютер не запустился', taskId: '' }); continue; }
      if (box.status === 'running' && now() - (box.lastActiveAt || 0) > BOX_IDLE_MINUTES * 60000) await stop(user, `Остановлен: ${BOX_IDLE_MINUTES} минут без задач`);
      else if (box.status === 'running' && (box.size !== 'standard' ? (Number(user.cloudUsd) || 0) <= 0 : includedLeft(user, box) <= 0 && (Number(user.cloudUsd) || 0) <= 0)) await stop(user, 'Остановлен: закончились часы и баланс');
    }
    save();
  }

  const touch = deviceId => { const box = Object.values(D.boxes).find(item => item.deviceId === deviceId); if (box) box.lastActiveAt = now(); };
  const byDevice = deviceId => Object.values(D.boxes).find(item => item.deviceId === deviceId) || null;

  return { enabled: Boolean(runner), view, start, stop, tick, touch, byDevice, store, runner };
}
