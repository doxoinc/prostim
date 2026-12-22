import { detachedHold } from './test-cases.mjs';
import { costOf } from '../src/money.js';

// Active rounds hold unspent seats. Closed rounds only retain individual appeal holds.
// Rounds from before funding was introduced keep the old pay-as-you-go terms until edited.
export function paidSeats(project) {
  const round = project.playtest;
  if (!round?.bounty) return 0;
  const paid = new Set(project.comments.filter(c => c.test?.id === round.id && c.bountyPaid).map(c => c.userId));
  return round.testers.filter(t => t.paid || paid.has(t.userId)).length;
}

export function settledSeats(project) {
  return paidSeats(project) + project.playtest.testers.filter(t => t.denied && !t.paid).length;
}

function heldIn(project, cost) {
  const round = project.playtest;
  if (!round?.funded || !round.open || !round.bounty) return 0;
  return Math.max(0, round.slots - settledSeats(project)) * cost;
}
// A round pays in sparks or in money (round.money, cents), never in both: each hold counts only its own.
export const heldFor = project => (project.playtest?.money ? 0 : heldIn(project, project.playtest?.bounty));
export const cashHeldFor = project => (project.playtest?.money ? heldIn(project, costOf(project.playtest.bounty)) : 0);

// What the author has set aside for comments that help (POST /api/projects/:id/pot): theirs until it is given.
export const potLeft = project => Math.max(0, Math.round(Number(project.pot?.left) || 0));

export function sparkWallet(user, projects, cases = {}, now = Date.now()) {
  let reserved = 0;
  for (const project of projects) if (project.ownerId === user.id) reserved += heldFor(project) + potLeft(project);
  for (const record of Object.values(cases)) if (record.ownerId === user.id && !record.money) reserved += detachedHold(record, now);
  return { sparks: Math.max(0, (user.sparks || 0) - reserved), reserved };
}
