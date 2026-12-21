// Holds are derived from open rounds, so removing a project or closing it cannot orphan a hold.
// Rounds from before funding was introduced keep the old pay-as-you-go terms until edited.
export function paidSeats(project) {
  const round = project.playtest;
  if (!round?.bounty) return 0;
  const paid = new Set(project.comments.filter(c => c.test?.id === round.id && c.bountyPaid).map(c => c.userId));
  return round.testers.filter(t => t.paid || paid.has(t.userId)).length;
}

export function heldFor(project) {
  const round = project.playtest;
  if (!round?.funded || !round.open || !round.bounty) return 0;
  return Math.max(0, round.slots - paidSeats(project)) * round.bounty;
}

export function sparkWallet(user, projects) {
  let reserved = 0;
  for (const project of projects) if (project.ownerId === user.id) reserved += heldFor(project);
  return { sparks: Math.max(0, (user.sparks || 0) - reserved), reserved };
}
