// Pure monthly history series for the combined-portfolio chart, built from the owner's
// recorded check-ins and trades (derived state). No DOM, no simulation.
import { DEFAULTS } from './plan.js';
import { monthRange, targetSeries, isBeforeStart } from './portfolio.js';
import { isValidISODate } from './prices.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const KEYS = ['months', 'value', 'target', 'budget', 'buys', 'sells', 'net', 'cash'];

// state = deriveState(events) result; settings = state.settings. Returns null when there is no
// start date, or no check-in and no (valid, on/after-start) trade to show.
export function buildHistory(state, settings) {
  const startDate = settings && settings.startDate;
  if (!isValidISODate(startDate)) return null;
  const startMonth = startDate.slice(0, 7);
  const checkins = (state && state.checkins) || {};

  const usableCheckins = {};
  let last = null;
  for (const [month, c] of Object.entries(checkins)) {
    if (!c || typeof c !== 'object' || !isMonth(month) || month < startMonth) continue;
    usableCheckins[month] = c;
    if (last === null || month > last) last = month;
  }

  const tradesByMonth = {};
  for (const t of (state && state.trades) || []) {
    if (!t || typeof t !== 'object' || !num(t.amount) || !isValidISODate(t.date)) continue;
    if (!DEFAULTS.funds.some((f) => f.id === t.fund)) continue;
    if (isBeforeStart(t.date, startDate)) continue;
    const m = t.date.slice(0, 7);
    const o = tradesByMonth[m] || (tradesByMonth[m] = { buys: 0, sells: 0 });
    if (t.amount > 0) o.buys += t.amount; else o.sells += -t.amount;
    if (last === null || m > last) last = m;
  }
  if (last === null) return null;

  const months = monthRange(startMonth, last);
  const perFund = DEFAULTS.funds.map((f) => {
    const byMonth = {};
    for (const p of targetSeries(f.id, settings, usableCheckins)) byMonth[p.month] = p;
    return byMonth;
  });

  const out = { months, value: [], target: [], budget: [], buys: [], sells: [], net: [], cash: [] };
  let cash = 0;
  for (const m of months) {
    const c = usableCheckins[m];
    let value = null;
    let target = null;
    let budget = 0;
    if (c) {
      const pts = perFund.map((byMonth) => byMonth[m]);
      value = pts.every((p) => p && p.actual !== null) ? pts.reduce((s, p) => s + p.actual, 0) : null;
      target = pts.every(Boolean) ? pts.reduce((s, p) => s + p.target, 0) : null;
      budget = num(c.available) ? c.available : 0;
    }
    const t = tradesByMonth[m] || { buys: 0, sells: 0 };
    cash += budget - t.buys + t.sells;
    out.value.push(value);
    out.target.push(target);
    out.budget.push(budget);
    out.buys.push(t.buys);
    out.sells.push(t.sells);
    out.net.push(t.buys - t.sells);
    out.cash.push(cash);
  }
  return out;
}

// Keep the last n months of every array. Cash is not re-based. n >= length or non-finite: unchanged.
export function lastMonths(history, n) {
  if (!history || !Number.isFinite(n) || n < 1 || n >= history.months.length) return history;
  const k = Math.floor(n);
  const out = {};
  for (const key of KEYS) out[key] = history[key].slice(-k);
  return out;
}
