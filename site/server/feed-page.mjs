// A keyset cursor survives deletion of the last seen post. The id breaks ties when
// several posts share a millisecond. Apply visibility before taking a page.
export function guestFeedPage(visible, after = '') {
  const limit = 20;
  const key = p => `${Number(p.createdAt) || 0}:${p.id}`;
  const split = after.indexOf(':');
  const before = Number(after.slice(0, split));
  const compare = (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
    || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
  const cursor = split > 0 && Number.isFinite(before) ? { createdAt: before, id: after.slice(split + 1) } : null;
  const rows = visible.filter(p => !p.forkPending && (!cursor || compare(p, cursor) > 0)).sort(compare);
  const projects = rows.slice(0, limit);
  return { projects, next: rows.length > limit ? key(projects.at(-1)) : '' };
}
