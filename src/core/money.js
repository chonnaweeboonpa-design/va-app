// Money totals from Meowjot imports. Each import is one compact `money` event of daily sums per
// kind + category + tag; for every day only the latest import covering it counts, so nothing doubles.
import { isValidISODate } from './dates.js';

const DAY_MS = 864e5;
const MAX_DAYS = 3700; // a longer range is treated as damaged data, so it can never hang the page
const JOIN_DAYS = 7; // changed days this close together are stored as one import
const MAX_GAP_DAYS = 3; // days without entries where two files meet
const KINDS = ['spending', 'income'];
const DEFAULT_CYCLE_DAY = 24;

const toMs = (iso) => Date.parse(`${iso}T00:00:00Z`);
const toISO = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso, n) => toISO(toMs(iso) + n * DAY_MS);
const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY_MS);
const satangOf = (baht) => Math.round(baht * 100);

// Sums rows that share day, kind, category and tag -> Map(key -> { date, kind, category, tag, satang }).
function sumRows(rows) {
  const sums = new Map();
  for (const r of rows) {
    const key = JSON.stringify([r.date, r.kind, r.category, r.tag]);
    const satang = r.satang ?? satangOf(r.amount);
    const s = sums.get(key);
    if (s) s.satang += satang; else sums.set(key, { date: r.date, kind: r.kind, category: r.category, tag: r.tag, satang });
  }
  return sums;
}

// Parsed file -> data of a `money` event: rows are [day offset, 0 spending | 1 income, category #, tag #, baht].
export function packImport(parsed) {
  const categories = [];
  const tags = [];
  const indexIn = (list, name) => {
    const i = list.indexOf(name);
    return i >= 0 ? i : list.push(name) - 1;
  };
  const rows = [...sumRows(parsed.rows).values()].map((r) => [
    daysBetween(parsed.from, r.date), KINDS.indexOf(r.kind), indexIn(categories, r.category), indexIn(tags, r.tag), r.satang / 100,
  ]);
  rows.sort((a, b) => a[0] - b[0]);
  return { from: parsed.from, to: parsed.to, categories, tags, rows };
}

// Event data -> rows, or null when any part is malformed.
function unpack(d) {
  if (!d || typeof d !== 'object' || !isValidISODate(d.from) || !isValidISODate(d.to)) return null;
  const last = daysBetween(d.from, d.to);
  if (last < 0 || last > MAX_DAYS) return null;
  if (![d.categories, d.tags].every((l) => Array.isArray(l) && l.every((s) => typeof s === 'string'))) return null;
  if (!Array.isArray(d.rows)) return null;
  const within = (i, n) => Number.isInteger(i) && i >= 0 && i < n;
  const rows = [];
  for (const r of d.rows) {
    if (!Array.isArray(r)) return null;
    const [day, kind, cat, tag, baht] = r;
    if (!within(day, last + 1) || !within(kind, 2) || !within(cat, d.categories.length) || !within(tag, d.tags.length)) return null;
    if (typeof baht !== 'number' || !(Math.abs(baht) <= 1e12)) return null;
    rows.push({ date: addDays(d.from, day), kind: KINDS[kind], category: d.categories[cat], tag: d.tags[tag], satang: satangOf(baht) });
  }
  return { days: last + 1, rows };
}

// Replays every import -> { rows, covered }. Damaged events are ignored as a whole.
export function deriveMoney(events) {
  const imports = events
    .filter((e) => e && e.type === 'money')
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))
    .map((e) => ({ data: e.data, parts: unpack(e.data) }))
    .filter((i) => i.parts);
  const owner = new Map();
  for (const i of imports) {
    for (let n = 0; n < i.parts.days; n++) owner.set(addDays(i.data.from, n), i);
  }
  return {
    rows: imports.flatMap((i) => i.parts.rows.filter((r) => owner.get(r.date) === i)),
    covered: new Set(owner.keys()),
  };
}

// Days of the file that are new here or whose sums differ, in date order.
function changedDays(money, parsed) {
  const next = sumRows(parsed.rows);
  const now = sumRows(money.rows);
  const differs = new Set();
  for (const [key, r] of next) if (now.get(key)?.satang !== r.satang) differs.add(r.date);
  for (const [key, r] of now) if (!next.has(key)) differs.add(r.date);
  const out = [];
  for (let n = 0; n <= daysBetween(parsed.from, parsed.to); n++) {
    const d = addDays(parsed.from, n);
    if (!money.covered.has(d) || differs.has(d)) out.push(d);
  }
  return out;
}

// What importing `parsed` would change: days whose existing data is replaced, and whether nothing changes at all.
export function importChanges(money, parsed) {
  const days = changedDays(money, parsed);
  return { replacedDays: days.filter((d) => money.covered.has(d)).length, identical: days.length === 0 };
}

// Data of the `money` events to store for a file: only its new or changed days. Files usually repeat
// the whole history, and storing that again every month would outgrow the device and the sync.
export function packChanges(money, parsed) {
  const runs = [];
  for (const d of changedDays(money, parsed)) {
    const run = runs[runs.length - 1];
    if (run && daysBetween(run.to, d) <= JOIN_DAYS) run.to = d; else runs.push({ from: d, to: d });
  }
  return runs.map(({ from, to }) => packImport({ from, to, rows: parsed.rows.filter((r) => r.date >= from && r.date <= to) }));
}

export function cycleDayOf(settings) {
  const d = settings?.cycleDay;
  return Number.isInteger(d) && d >= 1 && d <= 28 ? d : DEFAULT_CYCLE_DAY;
}

// The cycle starting on `day` of the given month (month may run past 0-11).
function cycleStarting(year, month, day) {
  return { from: toISO(Date.UTC(year, month, day)), to: toISO(Date.UTC(year, month + 1, day - 1)) };
}

export function cycleFor(dateISO, day) {
  const [y, m, d] = dateISO.split('-').map(Number);
  return cycleStarting(y, d >= day ? m - 1 : m - 2, day);
}

export function shiftCycle(cycle, n, day) {
  const [y, m] = cycle.from.split('-').map(Number);
  return cycleStarting(y, m - 1 + n, day);
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const dayMonth = (iso) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
export const dateLabel = (iso) => `${dayMonth(iso)} ${iso.slice(0, 4)}`;
export const monthLabel = (month) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

export function cycleLabel({ from, to }) {
  return `${from.slice(0, 4) === to.slice(0, 4) ? dayMonth(from) : dateLabel(from)} – ${dateLabel(to)}`;
}

// First and last covered dates, or null without data.
export function coveredRange(money) {
  let first = null;
  let last = null;
  for (const d of money.covered) {
    if (first === null || d < first) first = d;
    if (last === null || d > last) last = d;
  }
  return first === null ? null : { first, last };
}

function groupBy(rows, field) {
  const sums = new Map();
  for (const r of rows) sums.set(r[field], (sums.get(r[field]) || 0) + r.satang);
  return [...sums].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([name, satang]) => ({ name, amount: satang / 100 }));
}

// Totals of one cycle in baht; the groups hold spending only.
export function summarizeCycle(money, cycle) {
  const rows = money.rows.filter((r) => r.date >= cycle.from && r.date <= cycle.to);
  const spent = rows.filter((r) => r.kind === 'spending');
  const sum = (list) => list.reduce((s, r) => s + r.satang, 0);
  const spending = sum(spent);
  const income = sum(rows) - spending;

  let dataTo = null;
  let gap = 0;
  let longestGap = 0;
  for (let d = cycle.from; d <= cycle.to; d = addDays(d, 1)) {
    if (money.covered.has(d)) { dataTo = d; gap = 0; } else { gap += 1; longestGap = Math.max(longestGap, gap); }
  }
  const range = coveredRange(money);
  return {
    income: income / 100,
    spending: spending / 100,
    remaining: (income - spending) / 100,
    byCategory: groupBy(spent, 'category'),
    byTag: groupBy(spent, 'tag'),
    complete: !!range && range.last >= cycle.to && longestGap <= MAX_GAP_DAYS,
    dataTo,
  };
}

// The newest cycle whose data is complete -> { cycle, remaining } or null.
export function latestCompleteCycle(money, day) {
  const range = coveredRange(money);
  if (!range) return null;
  for (let c = cycleFor(range.last, day); c.to >= range.first; c = shiftCycle(c, -1, day)) {
    const s = summarizeCycle(money, c);
    if (s.complete) return { cycle: c, remaining: s.remaining };
  }
  return null;
}

// Amount offered at check-in: whole baht left in the newest complete cycle, at most `max`.
// Null when nothing is left there; older cycles are never used instead.
export function suggestAvailable(money, day, max) {
  const latest = latestCompleteCycle(money, day);
  const amount = latest ? Math.min(max, Math.floor(latest.remaining)) : 0;
  return amount > 0 ? { amount, cycle: latest.cycle } : null;
}
