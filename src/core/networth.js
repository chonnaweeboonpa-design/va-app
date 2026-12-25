// Net worth and reserve. One `balances` event a month holds every amount as it stood when it was saved,
// so later trades, payments or check-ins never change a past month and no money is counted twice.
import { DEFAULTS } from './plan.js';
import { isValidISODate } from './dates.js';
import { monthRange } from './portfolio.js';
import { coveredRange, cycleFor, shiftCycle, summarizeCycle } from './money.js';
import { heldUnits, latestNav, unitValue } from './units.js';

const KINDS = ['cash', 'asset', 'debt'];
const MAX_AMOUNT = 1e12;
const MAX_NAME = 30;
const MAX_TARGET = 60;
const AVERAGE_CYCLES = 3;

const amountOk = (v) => typeof v === 'number' && v >= 0 && v <= MAX_AMOUNT;
const satangOf = (baht) => Math.round((baht + Number.EPSILON) * 100);

// Typed or stored amount -> baht rounded to satang, null when it is not a number from 0 up.
export function readAmount(v) {
  const n = typeof v === 'number' ? v : String(v ?? '').trim() === '' ? NaN : Number(v);
  return amountOk(n) ? satangOf(n) / 100 : null;
}

const validAccount = (a) => !!a && typeof a === 'object' && typeof a.name === 'string' && KINDS.includes(a.kind) && amountOk(a.amount);
const validSnapshot = (d) => isValidISODate(d.date) && Array.isArray(d.accounts) && d.accounts.every(validAccount)
  && !!d.funds && typeof d.funds === 'object' && DEFAULTS.funds.every((f) => amountOk(d.funds[f.id])) && amountOk(d.debt);

// Data of a `balances` event with its sums in baht.
export function withTotals(d) {
  const sum = (kind) => d.accounts.reduce((s, a) => s + (a.kind === kind ? satangOf(a.amount) : 0), 0);
  const cash = sum('cash');
  const asset = sum('asset');
  const funds = DEFAULTS.funds.reduce((s, f) => s + satangOf(d.funds[f.id]), 0);
  const debt = satangOf(d.debt) + sum('debt');
  return {
    month: d.date.slice(0, 7), date: d.date, accounts: d.accounts, funds: d.funds, debt: d.debt,
    cash: cash / 100, asset: asset / 100, fundTotal: funds / 100, debtTotal: debt / 100, net: (cash + asset + funds - debt) / 100,
  };
}

// Saved snapshots in month order, the latest (ts, id) for each month. Malformed ones are skipped as a whole.
export function deriveBalances(events) {
  const winners = new Map();
  for (const e of events || []) {
    if (!e || e.type !== 'balances' || !Number.isFinite(e.ts) || !e.data || typeof e.data !== 'object' || !validSnapshot(e.data)) continue;
    const month = e.data.date.slice(0, 7);
    const w = winners.get(month);
    if (!w || e.ts > w.ts || (e.ts === w.ts && e.id > w.id)) winners.set(month, e);
  }
  return [...winners.values()].map((e) => withTotals(e.data)).sort((a, b) => (a.month < b.month ? -1 : 1));
}

// Newest snapshot against the one before it -> { amount, month: the earlier month } or null.
export function netChange(list) {
  if (list.length < 2) return null;
  const [prev, last] = list.slice(-2);
  return { amount: (satangOf(last.net) - satangOf(prev.net)) / 100, month: prev.month };
}

// Net worth for each calendar month of the last twelve that end with the newest snapshot; null where none was saved.
export function netByMonth(list) {
  if (!list.length) return { months: [], net: [] };
  const months = monthRange(list[0].month, list[list.length - 1].month).slice(-12);
  const byMonth = new Map(list.map((s) => [s.month, s.net]));
  return { months, net: months.map((m) => byMonth.get(m) ?? null) };
}

// Why a trimmed name for `what` cannot be used (Thai), or null.
export function nameProblem(name, what) {
  if (name === '' || name.length > MAX_NAME) return `กรุณาตั้งชื่อ${what} 1 ถึง ${MAX_NAME} ตัวอักษร`;
  // Account numbers are often written with dashes, dots or spaces.
  return /[0-9๐-๙]{6}/.test(name.replace(/[\s.\-–]/g, '')) ? 'ชื่อนี้มีเลขยาวคล้ายเลขบัญชี ใช้ชื่อเล่นแทน' : null;
}

// One account from the form (amount as typed) -> { account } or { error } (Thai).
export function checkAccount({ id, name, kind, amount, reserve }) {
  const n = String(name ?? '').trim();
  const problem = nameProblem(n, 'บัญชี');
  if (problem) return { error: problem };
  if (!KINDS.includes(kind)) return { error: 'กรุณาเลือกประเภท' };
  const value = readAmount(amount);
  if (value === null) return { error: `กรุณากรอกยอดของ ${n} เป็นตัวเลขตั้งแต่ 0 ขึ้นไป` };
  return { account: { id, name: n, kind, amount: value, ...(kind === 'cash' && reserve ? { reserve: true } : {}) } };
}

// Form values -> { errors, data } where data is the payload of a `balances` event, null when anything is missing.
export function buildBalances({ date, accounts, funds, debt }) {
  const errors = [];
  const checked = accounts.map(checkAccount);
  for (const c of checked) if (c.error) errors.push(c.error);
  if (accounts.length === 0) errors.push('กรุณาเพิ่มอย่างน้อย 1 บัญชี');
  const values = {};
  for (const f of DEFAULTS.funds) {
    values[f.id] = readAmount(funds[f.id]);
    if (values[f.id] === null) errors.push(`กรุณากรอกมูลค่า ${f.name} (ไม่มีให้ใส่ 0)`);
  }
  if (errors.length) return { errors, data: null };
  return { errors, data: { date, accounts: checked.map((c) => c.account), funds: values, debt: readAmount(debt) } };
}

// What each fund is worth now. value is null when it cannot be known: no units, no NAV, or a trade whose units are missing.
export function fundValues(events, navs) {
  const held = heldUnits(events, navs);
  const out = {};
  for (const f of DEFAULTS.funds) {
    const { units, missing, pending } = held[f.id];
    const nav = latestNav(navs, f.id);
    out[f.id] = { value: missing > 0 ? null : unitValue(units, nav ? nav.value : null), units, nav, missing, pending };
  }
  return out;
}

const targetOk = (v) => typeof v === 'number' && v > 0 && v <= MAX_TARGET;

// Owner's reserve choices from the derived settings: target months (null = not set) and spending categories left out.
export function reserveSettings(settings) {
  const s = settings || {};
  const skip = Array.isArray(s.reserveSkip) ? [...new Set(s.reserveSkip.filter((c) => typeof c === 'string'))] : [];
  return { target: targetOk(s.reserveMonths) ? s.reserveMonths : null, skip };
}

// Typed target -> { target } (null when left blank) or { error } (Thai).
export function checkTarget(text) {
  const t = String(text ?? '').trim();
  if (t === '') return { target: null };
  return targetOk(Number(t)) ? { target: Number(t) } : { error: `เป้าต้องเป็นตัวเลขมากกว่า 0 ถึง ${MAX_TARGET} เดือน หรือเว้นว่าง` };
}

// Mean spending of the newest complete cycles (at most three, newest first), without the categories in `skip`.
// byCategory holds the mean of every category, left out or not. Null without a complete cycle.
export function averageSpending(money, day, skip) {
  const range = coveredRange(money);
  if (!range) return null;
  const cycles = [];
  const sums = new Map();
  for (let c = cycleFor(range.last, day); c.to >= range.first && cycles.length < AVERAGE_CYCLES; c = shiftCycle(c, -1, day)) {
    const s = summarizeCycle(money, c);
    if (!s.complete) continue;
    cycles.push(c);
    for (const g of s.byCategory) sums.set(g.name, (sums.get(g.name) || 0) + satangOf(g.amount));
  }
  if (!cycles.length) return null;
  const mean = (satang) => Math.round(satang / cycles.length) / 100;
  const kept = [...sums].reduce((s, [name, satang]) => s + (skip.includes(name) ? 0 : satang), 0);
  const byCategory = [...sums].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([name, satang]) => ({ name, amount: mean(satang) }));
  return { amount: mean(kept), cycles, byCategory };
}

// Money in the ticked accounts and how many months of average spending it covers, rounded down to a tenth.
export function reserveStatus(snapshot, average) {
  const total = snapshot.accounts.reduce((s, a) => s + (a.kind === 'cash' && a.reserve === true ? satangOf(a.amount) : 0), 0) / 100;
  const months = average && average.amount > 0 ? Math.floor((total / average.amount) * 10 + 1e-9) / 10 : null;
  return { total, months };
}
