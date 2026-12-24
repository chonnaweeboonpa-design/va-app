// What is left to do this month, worked out from the event log. Nothing is ticked by hand.
import { computeMonth } from './plan.js';
import { deriveState } from './events.js';
import { planSettingsFrom } from './settings.js';
import { stepsFor, startMonthOf } from './steps.js';
import { deriveDebt } from './debt.js';
import { deriveBalances } from './networth.js';
import { deriveMoney, cycleDayOf, cycleFor, shiftCycle, summarizeCycle } from './money.js';

// True when the month's check-in came out as something to buy or sell.
function hasOrders(state, month) {
  const { mode, available, actual } = state.checkins[month];
  const steps = stepsFor(state.checkins, month, mode, startMonthOf(state.settings));
  const r = computeMonth({ mode, available, steps, actual }, planSettingsFrom(state.settings));
  return r.totalBuy > 0 || r.totalSell > 0;
}

// -> [{ id, done }] in the order they are best done: balances come before buying funds.
export function monthTasks(events, today, money = deriveMoney(events)) {
  const state = deriveState(events);
  const month = today.slice(0, 7);
  const day = cycleDayOf(state.settings);
  const inMonth = (type, key) => events.filter((e) => e && e.type === type && e.data && typeof e.data[key] === 'string' && e.data[key].slice(0, 7) === month);

  const tasks = [
    { id: 'import', done: summarizeCycle(money, shiftCycle(cycleFor(today, day), -1, day)).complete },
    { id: 'balances', done: deriveBalances(events).some((b) => b.month === month) },
    { id: 'checkin', done: !!state.checkins[month] },
  ];

  const checkins = inMonth('checkin', 'month');
  if (checkins.length) {
    // Counted from the month's first check-in, so saving it again after buying does not ask to buy again.
    const first = Math.min(...checkins.map((e) => e.ts));
    const traded = events.some((e) => e && e.type === 'trade' && e.ts > first);
    if (traded || hasOrders(state, month)) tasks.push({ id: 'trade', done: traded });
  }

  const debt = deriveDebt(events);
  const paid = inMonth('payment', 'date').length > 0;
  if (debt && (debt.remaining > 0 || paid)) tasks.push({ id: 'debt', done: paid });
  return tasks;
}

// Compares the list with the one shown before (null the first time) -> ids ticked since then, and whether
// that completed the list.
export function newlyDone(before, tasks) {
  if (!before) return { fresh: [], finished: false };
  const had = new Set(before.filter((t) => t.done).map((t) => t.id));
  const fresh = tasks.filter((t) => t.done && !had.has(t.id)).map((t) => t.id);
  return { fresh, finished: fresh.length > 0 && tasks.every((t) => t.done) };
}
