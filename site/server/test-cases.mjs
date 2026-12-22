// Private records of submitted work. No build links, prompts, folder access or payment details.
// A new revision supersedes the declined one only until an appeal freezes the evidence.
export const REVIEW_MS = 48 * 3600000;
export const APPEAL_MS = 72 * 3600000;

export function submittedCase(project, report, now, fullText = report.text) {
  const round = project.playtest;
  return {
    id: report.id, projectId: project.id, projectTitle: project.title, roundId: round.id,
    title: round.title, ownerId: project.ownerId, testerId: report.userId, amount: round.bounty, ...(round.money ? { money: true } : {}),
    report: fullText, submittedAt: now, version: report.editedAt || report.createdAt,
    state: 'pending', changedAt: now, reviewBy: now + REVIEW_MS
  };
}

export function declineTest(record, reason, now) {
  Object.assign(record, { state: 'declined', reason, changedAt: now, appealBy: now + APPEAL_MS });
}

export function canAppeal(record, now) {
  if (record.state === 'pending') return now >= record.reviewBy;
  return record.state === 'declined' && now < record.appealBy;
}

export function caseLocked(record) {
  return ['appealed', 'paid', 'denied'].includes(record?.state);
}

// Once a round closes, only contested seats and unexpired refusal windows have their own hold.
export function detachedHold(record, now) {
  return record.detachedAt && (record.state === 'appealed' ||
    (record.state === 'declined' && now < record.appealBy)) ? record.amount : 0;
}

export function detachRound(project, cases, now) {
  const detached = [];
  for (const seat of project.playtest?.testers || []) {
    const record = cases[seat.reportId];
    if (!record || record.detachedAt || record.roundId !== project.playtest.id || record.projectId !== project.id) continue;
    record.detachedAt = now;
    // A project removed or an inaccessible report still has the full appeal window.
    if (record.state === 'pending') {
      declineTest(record, '', now);
      detached.push(record);
    }
  }
  return detached;
}

// Keep only receipt metadata once the refusal can no longer be appealed.
// An open dispute always keeps its evidence, even after the original deadline.
export function clearExpiredReports(cases, now) {
  let removed = 0;
  for (const row of Object.values(cases)) {
    if (row.state !== 'declined' || now < row.appealBy || !row.report) continue;
    delete row.report;
    removed++;
  }
  return removed;
}

function visibleCase(record, role, now) {
  const { id, title, projectTitle, amount, state, changedAt, submittedAt, version, reviewBy, appealBy, decision, reason, detachedAt, money } = record;
  const expired = state === 'declined' && now >= appealBy;
  return {
    id, title, projectTitle, ...(role === 'admin' ? {} : { projectId: record.projectId }), amount, state: expired ? 'expired' : state, changedAt, submittedAt, version,
    ...(money ? { money } : {}), reviewBy, appealBy, reason, decision, detachedAt, heldAfterClose: detachedHold(record, now),
    mayAppeal: role === 'tester' && canAppeal(record, now),
    ...(role !== 'owner' && !expired && !['paid', 'denied'].includes(state) ? { report: record.report, appeal: record.appeal } : {})
  };
}

const total = (rows, state, money) => rows.reduce((sum, row) => sum + (row.state === state && Boolean(row.money) === money ? row.amount : 0), 0);

export function casePage(cases, viewer, role, after, now) {
  const rows = Object.values(cases).filter(row => {
    if (role === 'admin') return row.state === 'appealed' && ![row.ownerId, row.testerId].includes(viewer);
    return (role === 'owner' ? row.ownerId : row.testerId) === viewer;
  }).sort((a, b) => (role === 'admin' ? a.changedAt - b.changedAt : b.changedAt - a.changedAt) || a.id.localeCompare(b.id));
  const start = after ? rows.findIndex(item => item.id === after) + 1 : 0;
  const page = rows.slice(start, start + 20);
  return {
    now, total: rows.length, next: start + page.length < rows.length ? page.at(-1).id : '',
    paid: total(rows, 'paid', false), disputed: total(rows, 'appealed', false),
    paidCash: total(rows, 'paid', true), disputedCash: total(rows, 'appealed', true),
    rows: page.map(row => visibleCase(row, role, now))
  };
}
