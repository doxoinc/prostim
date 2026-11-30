/* Files attached to AI tasks. The computer copies them into the project's .prostim/inbox before the task runs,
   so the server's copy is only a hand-over: it goes a day after the computer took it and its tasks ended, and in
   any case a week after upload — unless a task is still waiting for it (a computer can be off for a while). */

export const TASK_FILE_KEEP = 24 * 3600 * 1000;
export const TASK_FILE_MAX = 7 * 24 * 3600 * 1000;
// Pictures a task showed (screenshots, images from .prostim/outbox): kept a month, then the task says so.
export const TASK_SHOT_KEEP = 30 * 24 * 3600 * 1000;

const live = status => ['waiting', 'sent', 'queued', 'running'].includes(status);

// Names of task files to delete now: `uploads` and `tasks` are the state's maps.
export function taskFilesToDrop(uploads, tasks, now = Date.now()) {
  const users = new Map();
  for (const task of Object.values(tasks || {})) {
    for (const item of task.attachments || []) {
      if (!users.has(item.id)) users.set(item.id, []);
      users.get(item.id).push(task);
    }
  }
  const drop = [];
  for (const [name, meta] of Object.entries(uploads || {})) {
    if (meta?.type === 'shot') {
      if (now - (meta.createdAt || 0) > TASK_SHOT_KEEP) drop.push(name);
      continue;
    }
    if (meta?.type !== 'file') continue;
    const used = users.get(name) || [];
    if (used.some(task => live(task.status))) continue;
    const ended = Math.max(0, ...used.map(task => task.finishedAt || task.createdAt || 0));
    const taken = meta.fetchedAt && now - Math.max(meta.fetchedAt, ended) > TASK_FILE_KEEP;
    if (taken || now - (meta.createdAt || 0) > TASK_FILE_MAX) drop.push(name);
  }
  return drop;
}

// The tasks keep the file's name and kind, marked as gone from the server.
export function markTaskFilesRemoved(tasks, names) {
  const gone = new Set(names);
  for (const task of Object.values(tasks || {})) {
    for (const item of task.attachments || []) if (gone.has(item.id)) item.removed = true;
    for (const event of task.events || []) if (event.kind === 'image' && gone.has(event.id)) event.removed = true;
  }
}
