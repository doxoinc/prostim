// The money of people on dotop (src/money.js has the sums and rules). Each move is one line of D.ledger, and the
// three numbers on a person follow from it:
//   fund   — put in by an author to pay people with
//   earned — paid to a person for accepted work or by a share; may be taken out or spent on paying others
//   out    — asked to be taken out and not sent yet
// An open paid test holds its unspent seats, with the fee, out of fund and earned together (fund goes first).
// Money leaves dotop only by an admin's hand: a request waits, the admin sends it and marks it as sent.
import { randomUUID } from 'node:crypto';
import { cashHeldFor } from './bounties.mjs';
import { detachedHold } from './test-cases.mjs';
import { costOf, feeOf, MONEY_OUT_MIN, splitIncome } from '../src/money.js';

const whole = cents => Number.isSafeInteger(cents) && cents > 0;

export function createMoney({ D }) {
  D.ledger ||= [];
  D.payouts ||= {};
  const purse = user => (user.money ||= { fund: 0, earned: 0, out: 0 });
  const write = entry => { const line = { id: `m-${randomUUID().slice(0, 13)}`, at: Date.now(), ...entry }; D.ledger.push(line); return line; };

  function reserved(user, now = Date.now()) {
    let sum = 0;
    for (const project of D.projects) if (project.ownerId === user.id) sum += cashHeldFor(project);
    for (const row of Object.values(D.testCases)) if (row.money && row.ownerId === user.id) sum += costOf(detachedHold(row, now));
    return sum;
  }

  function wallet(user) {
    const { fund = 0, earned = 0, out = 0 } = user.money || {};
    const held = fund || earned ? reserved(user) : 0;
    return { fund, earned, out, reserved: held, free: Math.max(0, fund + earned - held), canOut: Math.max(0, Math.min(earned, fund + earned - held)) };
  }

  function deposit(user, cents, ref, by = '') {
    if (!whole(cents) || D.ledger.some(line => line.kind === 'deposit' && line.ref === ref)) return null;
    purse(user).fund += cents;
    return write({ kind: 'deposit', to: user.id, cents, ref, ...(by ? { by } : {}) });
  }

  // From one person to another for work. The caller has checked the reserve; the whole sum must be there anyway.
  function pay(from, to, cents, { kind, project, ref, note = '' }) {
    const cost = costOf(cents);
    const purseFrom = purse(from);
    if (!whole(cents) || from.id === to.id || purseFrom.fund + purseFrom.earned < cost) return null;
    if (D.ledger.some(line => line.kind === kind && line.ref === ref && line.to === to.id)) return null;
    const fromFund = Math.min(purseFrom.fund, cost);
    purseFrom.fund -= fromFund;
    purseFrom.earned -= cost - fromFund;
    purse(to).earned += cents;
    return write({ kind, from: from.id, to: to.id, cents, fee: feeOf(cents), ref, projectId: project.id, title: project.title, ...(note ? { note } : {}) });
  }

  // The author tells the game's income; each share gets its part from the author's own money. All parts or none.
  function payShares(owner, project, income, note) {
    const parts = splitIncome(income, project.shares).parts.filter(part => part.cents > 0 && D.users[part.userId]);
    const total = parts.reduce((sum, part) => sum + costOf(part.cents), 0);
    if (!parts.length) return { error: 'empty' };
    if (wallet(owner).free < total) return { error: 'short', total };
    const ref = `split-${randomUUID().slice(0, 8)}`;
    for (const part of parts) pay(owner, D.users[part.userId], part.cents, { kind: 'share', project, ref, note });
    return { parts, total };
  }

  // Income that came to dotop itself (Steam pays one account): divided between the author and the shares at once.
  function income(project, cents, note, by) {
    if (!whole(cents)) return null;
    const { parts, rest } = splitIncome(cents, project.shares);
    const ref = `income-${randomUUID().slice(0, 8)}`;
    const all = [...parts, { userId: project.ownerId, cents: rest }].filter(part => part.cents > 0 && D.users[part.userId]);
    for (const part of all) {
      purse(D.users[part.userId]).earned += part.cents;
      write({ kind: 'income', to: part.userId, cents: part.cents, ref, projectId: project.id, title: project.title, note, by });
    }
    return all;
  }

  function askOut(user, cents, way, to, tail) {
    if (!whole(cents) || cents < MONEY_OUT_MIN || cents > wallet(user).canOut) return null;
    purse(user).earned -= cents;
    purse(user).out += cents;
    const request = { id: `out-${randomUUID().slice(0, 13)}`, userId: user.id, cents, way, to, tail, state: 'waiting', at: Date.now() };
    D.payouts[request.id] = request;
    write({ kind: 'out', from: user.id, cents, ref: request.id });
    return request;
  }

  // paid — it was sent; anything else gives the money back.
  function settle(request, state, note, by) {
    if (request?.state !== 'waiting' || !['paid', 'declined', 'canceled'].includes(state)) return false;
    const user = D.users[request.userId];
    purse(user).out -= request.cents;
    if (state !== 'paid') purse(user).earned += request.cents;
    // The address is needed no more once the money is sent or given back.
    delete request.to;
    Object.assign(request, { state, note, doneAt: Date.now(), ...(by ? { by } : {}) });
    write({ kind: state === 'paid' ? 'sent' : 'back', ...(state === 'paid' ? { from: user.id } : { to: user.id }), cents: request.cents, ref: request.id });
    return true;
  }

  // A person's own moves, the newest first. «sent» changes nothing for them: the money left when they asked.
  const history = (user, limit = 40) => D.ledger.filter(line => (line.to === user.id || line.from === user.id) && line.kind !== 'sent').slice(-limit).reverse()
    .map(line => {
      const mine = line.to === user.id;
      const other = D.users[mine ? line.from : line.to];
      return { id: line.id, at: line.at, kind: line.kind, cents: mine ? line.cents : -(line.cents + (line.fee || 0)), fee: mine ? 0 : line.fee || 0, title: line.title || '', projectId: line.projectId || '', handle: other && other.id !== user.id ? other.handle : '', note: line.note || '' };
    });
  const outsOf = user => Object.values(D.payouts).filter(item => item.userId === user.id).sort((left, right) => right.at - left.at).slice(0, 10)
    .map(({ id, cents, way, tail, state, at, doneAt, note }) => ({ id, cents, way, tail, state, at, doneAt: doneAt || 0, note: note || '' }));

  // Everything dotop owes and has taken, for the admin; `kept` must always equal what people hold.
  function totals() {
    const sum = pick => Object.values(D.users).reduce((all, user) => all + (user.money ? pick(user.money) : 0), 0);
    const moved = (kind, field = 'cents') => D.ledger.reduce((all, line) => all + (!kind || line.kind === kind ? line[field] || 0 : 0), 0);
    return { fund: sum(m => m.fund), earned: sum(m => m.earned), out: sum(m => m.out), fees: moved('', 'fee'), sent: moved('sent'), in: moved('deposit') + moved('income') };
  }

  return { wallet, deposit, pay, payShares, income, askOut, settle, history, outsOf, totals, purse };
}
