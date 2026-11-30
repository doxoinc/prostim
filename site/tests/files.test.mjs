import test from 'node:test';
import assert from 'node:assert/strict';
import { markTaskFilesRemoved, taskFilesToDrop, TASK_FILE_KEEP, TASK_FILE_MAX } from '../server/files.mjs';

const hour = 3600 * 1000;

test('AI task files leave the server a day after the computer took them, or a week after upload', () => {
  const now = 100 * 24 * hour;
  const uploads = {
    'f-taken.png': { type: 'file', createdAt: now - 3 * 24 * hour, fetchedAt: now - 2 * 24 * hour },
    'f-just-taken.png': { type: 'file', createdAt: now - 3 * hour, fetchedAt: now - 2 * hour },
    'f-never-taken.zip': { type: 'file', createdAt: now - TASK_FILE_MAX - hour },
    'f-fresh.zip': { type: 'file', createdAt: now - 2 * 24 * hour },
    'f-waiting.mp3': { type: 'file', createdAt: now - TASK_FILE_MAX - hour },
    'f-recent-task.png': { type: 'file', createdAt: now - 3 * 24 * hour, fetchedAt: now - 3 * 24 * hour },
    'i-photo.jpg': { type: 'image', createdAt: 0 }
  };
  const tasks = {
    a: { status: 'done', finishedAt: now - 2 * 24 * hour, attachments: [{ id: 'f-taken.png' }] },
    b: { status: 'running', attachments: [{ id: 'f-just-taken.png' }] },
    c: { status: 'waiting', createdAt: now - 8 * 24 * hour, attachments: [{ id: 'f-waiting.mp3' }] },
    d: { status: 'done', finishedAt: now - TASK_FILE_KEEP + hour, attachments: [{ id: 'f-recent-task.png' }] }
  };
  const drop = taskFilesToDrop(uploads, tasks, now);
  assert.deepEqual(drop.sort(), ['f-never-taken.zip', 'f-taken.png']);
  assert.ok(!drop.includes('f-waiting.mp3'), 'a task waiting for an offline computer keeps its file however old');
  assert.ok(!drop.includes('f-recent-task.png'), 'a day passes after the task ends, not just after the download');
  assert.ok(!drop.includes('i-photo.jpg'), 'only task files, never photos of posts');
  markTaskFilesRemoved(tasks, drop);
  assert.deepEqual(tasks.a.attachments, [{ id: 'f-taken.png', removed: true }]);
  assert.equal(tasks.d.attachments[0].removed, undefined);
});
