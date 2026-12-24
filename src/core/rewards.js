// Points for the month's tasks, and the rewards the owner buys with them. Points are never stored: they are
// worked out from the log, so every device shows the same number and a sync cannot count one twice.
// They follow what was done, not how much was invested; only a month whose spending cycle ended below zero earns none.
import { monthTasks } from './monthtasks.js';
import { deriveState } from './events.js';
import { deriveMoney, cycleDayOf, cycleFor, summarizeCycle } from './money.js';
import { monthRange } from './portfolio.js';
import { readAmount } from './networth.js';
import { isValidISODate } from './dates.js';

const TASK_POINTS = 10;
export const MONTH_POINTS = 100;
export const GOALS = [600, 1200, 1800, 2400]; // 6 months to 2 years with nothing missed
export const DEFAULT_GOAL = 1200;
export const MAX_NAME = 40;

// A finished month is always worth the same, also when it had fewer tasks.
export function monthPoints(tasks) {
  const done = tasks.filter((t) => t.done).length;
  return done > 0 && done === tasks.length ? MONTH_POINTS : done * TASK_POINTS;
}

const nameOk = (v) => typeof v === 'string' && v.trim() !== '';
const pointsOk = (v) => Number.isInteger(v) && v > 0;
const validGoal = (d) => nameOk(d.name) && pointsOk(d.points) && Number.isFinite(d.budget) && d.budget > 0;
const validClaim = (d) => nameOk(d.name) && pointsOk(d.points) && Number.isFinite(d.budget) && Number.isFinite(d.paid) && d.paid >= 0 && isValidISODate(d.date);

function monthOf(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Only what was recorded before the month ended earns points, so doing it later changes nothing.
// Seen from the 1st: the spending cycle that belongs to the month is the one that had ended by then.
// The cycle that ends in this month is judged with all data known now: its file often arrives a month later.
function monthResult(events, month, money) {
  const [y, m] = month.split('-').map(Number);
  const end = new Date(y, m, 1).getTime();
  // Imports that end before that cycle can begin say nothing about it; reading them for every month is slow.
  const oldest = `${monthOf(new Date(y, m - 3, 1).getTime())}-01`;
  const known = events.filter((e) => e.ts < end && !(e.type === 'money' && e.data.to < oldest));
  const cycle = cycleFor(`${month}-01`, cycleDayOf(deriveState(known).settings));
  const { complete, remaining } = summarizeCycle(money, cycle);
  if (complete && remaining < 0) return { month, points: 0, negative: cycle };
  return { month, points: monthPoints(monthTasks(known, `${month}-01`)) };
}

// -> null before the first reward is set | { goal, months, balance, claims: newest first }
// months: [{ month, points, negative: the cycle that took its points, if one did }]
export function deriveRewards(events, today, money = deriveMoney(events)) {
  const list = (events || []).filter((e) => e && typeof e === 'object' && Number.isFinite(e.ts) && e.data && typeof e.data === 'object')
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  const goals = list.filter((e) => e.type === 'goal' && validGoal(e.data));
  if (!goals.length) return null;
  const { name, points, budget } = goals[goals.length - 1].data;
  const since = monthOf(goals[0].ts);
  const now = today.slice(0, 7);
  const months = monthRange(since, now < since ? since : now).map((month) => monthResult(list, month, money));

  const rewards = list.filter((e) => e.type === 'reward');
  const undone = new Set(rewards.map((e) => e.data.undo));
  const taken = rewards.filter((e) => validClaim(e.data) && !undone.has(e.id));
  const claims = [...taken].reverse()
    .map((e) => ({ id: e.id, date: e.data.date, name: e.data.name, points: e.data.points, budget: e.data.budget, paid: e.data.paid }));
  // Month by month, never below 0: the same reward claimed on two devices must not eat later points.
  let balance = 0;
  for (const m of months) {
    const spent = taken.reduce((s, e) => s + (monthOf(e.ts) === m.month ? e.data.points : 0), 0);
    balance = Math.max(0, balance + m.points - spent);
  }
  return { goal: { name, points, budget }, months, balance, claims };
}

// Form values -> { data } of a `goal` event or { error } (Thai).
export function checkGoal({ name, points, budget }) {
  const n = String(name ?? '').trim();
  if (n === '' || n.length > MAX_NAME) return { error: `กรุณาใส่ชื่อรางวัล 1 ถึง ${MAX_NAME} ตัวอักษร` };
  if (!GOALS.includes(Number(points))) return { error: 'กรุณาเลือกเป้าแต้ม' };
  const b = readAmount(budget);
  if (!b) return { error: 'งบรางวัลต้องเป็นตัวเลขมากกว่า 0' };
  return { data: { name: n, points: Number(points), budget: b } };
}

const baht = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

// What was really paid -> { data } of a `reward` event or { error } (Thai). Never above the budget.
export function checkClaim(paid, { goal, balance }, date) {
  if (balance < goal.points) return { error: `ยังขาดอีก ${baht(goal.points - balance)} แต้ม` };
  const p = readAmount(paid);
  if (p === null) return { error: 'กรุณาใส่ยอดที่ซื้อจริงเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' };
  if (p > goal.budget) return { error: `เกินงบอยู่ ${baht(p - goal.budget)} บาท` };
  return { data: { date, ...goal, paid: p } };
}
