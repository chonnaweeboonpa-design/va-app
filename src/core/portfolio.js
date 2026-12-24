// Pure portfolio calculations: invested totals, target-vs-actual series, profit/loss.
import { DEFAULTS, monthlyRate, targetAt } from './plan.js';
import { isValidISODate } from './dates.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);

function startOf(fund, settings) {
  const sv = settings && settings.startValues;
  return sv && num(sv[fund.id]) ? sv[fund.id] : fund.start;
}

// Sum of trade amounts per fund (buys positive, sells negative) plus the total.
export function investedByFund(trades) {
  const out = {};
  for (const f of DEFAULTS.funds) out[f.id] = 0;
  for (const t of trades || []) {
    if (t && typeof t === 'object' && num(t.amount) && Object.hasOwn(out, t.fund)) out[t.fund] += t.amount;
  }
  out.total = DEFAULTS.funds.reduce((s, f) => s + out[f.id], 0);
  return out;
}

// Inclusive list of 'YYYY-MM' keys from a to b; [] if b is before a.
export function monthRange(a, b) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  const out = [];
  let y = ya;
  let m = ma;
  while (y < yb || (y === yb && m <= mb)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

// One point per month from the start month to the latest check-in month.
// n = count of 'full' check-ins up to and including that month (frozen-path rule);
// target = targetAt(start, base, rate, n). actual is null when the month has no check-in.
export function targetSeries(fundId, settings, checkins) {
  const fund = DEFAULTS.funds.find((f) => f.id === fundId);
  const startDate = settings && settings.startDate;
  if (!fund || typeof startDate !== 'string' || startDate.length < 7) return [];
  const startMonth = startDate.slice(0, 7);
  const cs = Object.values(checkins || {}).filter((c) => c && typeof c.month === 'string');
  const last = cs.reduce((m, c) => (c.month > m ? c.month : m), startMonth);
  const rate = monthlyRate(DEFAULTS.annualGrowth);
  const start = startOf(fund, settings);
  let n = 0;
  return monthRange(startMonth, last).map((month) => {
    const c = checkins[month];
    if (c && c.mode === 'full') n += 1;
    const actual = c && c.actual && num(c.actual[fund.id]) ? c.actual[fund.id] : null;
    return { month, n, target: targetAt(start, fund.base, rate, n), actual };
  });
}

const cmp = (a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// P/L per fund from the raw event log, as of the latest winning check-in:
// pl = check-in actual - (start value + net of trades whose event ts <= that check-in's ts).
// Trades recorded after that check-in are not counted until the next check-in.
// Uses the same malformed-event filtering as deriveState. null when no usable value.
export function profitLossFromEvents(events) {
  const valid = (events || []).filter((e) => e && typeof e === 'object' && e.data && typeof e.data === 'object');
  valid.sort(cmp);
  const settings = {};
  const winners = {};
  for (const e of valid) {
    if (e.type === 'settings') Object.assign(settings, e.data);
    else if (e.type === 'checkin' && e.data.month) winners[e.data.month] = e;
  }
  const latest = Object.values(winners).reduce(
    (best, e) => (!best || e.data.month > best.data.month ? e : best), null);
  const out = {};
  let tInvested = 0;
  let tValue = 0;
  let complete = latest !== null;
  for (const f of DEFAULTS.funds) {
    let invested = startOf(f, settings);
    if (latest) {
      for (const e of valid) {
        if (e.type === 'trade' && e.ts <= latest.ts && e.data.fund === f.id && num(e.data.amount)) invested += e.data.amount;
      }
    }
    const a = latest && latest.data.actual;
    const value = a && num(a[f.id]) ? a[f.id] : null;
    out[f.id] = { invested, value, pl: value === null ? null : value - invested };
    tInvested += invested;
    if (value === null) complete = false; else tValue += value;
  }
  out.total = { invested: tInvested, value: complete ? tValue : null, pl: complete ? tValue - tInvested : null };
  out.asOfMonth = latest ? latest.data.month : null;
  return out;
}

const isTradeEvent = (e) => e && typeof e === 'object' && e.type === 'trade' && e.data && typeof e.data === 'object'
  && num(e.ts) && num(e.data.amount) && typeof e.data.fund === 'string';

// The winning (latest by ts, id) check-in event of a month, or null.
export function checkinEventFor(events, month) {
  const list = (events || []).filter((e) => e && typeof e === 'object' && e.type === 'checkin'
    && e.data && typeof e.data === 'object' && e.data.month === month && num(e.ts));
  list.sort(cmp);
  return list.length ? list[list.length - 1] : null;
}

// Trade events recorded after a check-in event (event ts strictly greater). This is the exact
// complement of the P/L cut-off (trades with ts <= check-in ts count as already in the value).
// Optional untilTs (e.g. the next later check-in's ts) bounds it above, inclusive.
export function tradesAfter(events, checkinTs, untilTs = Infinity) {
  return (events || []).filter((e) => isTradeEvent(e) && e.ts > checkinTs && e.ts <= untilTs).sort(cmp);
}

// Per fund: total bought and total sold (positive numbers) in trades recorded after checkinTs.
export function tradedSince(events, checkinTs, untilTs = Infinity) {
  const out = {};
  for (const f of DEFAULTS.funds) out[f.id] = { bought: 0, sold: 0 };
  for (const e of tradesAfter(events, checkinTs, untilTs)) {
    const o = out[e.data.fund];
    if (!o) continue;
    if (e.data.amount > 0) o.bought += e.data.amount; else o.sold += -e.data.amount;
  }
  return out;
}

// Trade form rule: the typed amount must be a positive number; the buy/sell side sets the sign
// (sell = negative, as stored). Returns { amount } or { error } (Thai).
export function signedTradeAmount(side, text) {
  if (side !== 'buy' && side !== 'sell') return { error: 'กรุณาเลือกซื้อหรือขาย' };
  const s = String(text ?? '').trim();
  const n = s === '' ? NaN : Number(s);
  if (!Number.isFinite(n)) return { error: 'กรุณากรอกจำนวนเงินเป็นตัวเลข' };
  if (n < 0) return { error: 'กรุณากรอกจำนวนเงินเป็นเลขบวก แล้วเลือกซื้อหรือขายด้านบน' };
  if (n === 0) return { error: 'จำนวนเงินต้องมากกว่า 0' };
  return { amount: side === 'sell' ? -n : n };
}

// Winning check-in event of the nearest later month than `month`, or null.
export function nextCheckinEventAfter(events, month) {
  const months = new Set();
  for (const e of events || []) {
    if (e && typeof e === 'object' && e.type === 'checkin' && e.data && typeof e.data.month === 'string' && e.data.month > month) months.add(e.data.month);
  }
  const next = [...months].sort()[0];
  return next ? checkinEventFor(events, next) : null;
}

export function preStartMessage(startDate) {
  return `รายการนี้เกิดก่อนวันเริ่มแผน (${startDate}) การบันทึกอาจทำให้กำไร/ขาดทุนเพี้ยน กดยืนยันอีกครั้งถ้าต้องการบันทึก`;
}

// True when a trade date falls before the plan start date. ISO strings compare lexically; no start date -> false.
export function isBeforeStart(dateISO, startDateISO) {
  if (!isValidISODate(dateISO) || !isValidISODate(startDateISO)) return false;
  return dateISO < startDateISO;
}

// Double-click guard: the confirm click counts only after `delay` ms since the confirm line appeared.
export function confirmReady(shownAt, now, delay = 400) {
  return Number.isFinite(shownAt) && now - shownAt >= delay;
}
