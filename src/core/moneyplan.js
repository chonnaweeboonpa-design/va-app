// The owner's monthly money plan: income less bills, debt payment, saving and everyday spending is what can be invested.
// One plan holds until it is changed. It never subtracts imported spending, so nothing is counted twice;
// category budgets are ceilings to compare with and are not taken off the income either.
import { readAmount, nameProblem, averageSpending } from './networth.js';
import { summarizeCycle } from './money.js';

const KINDS = ['bill', 'save'];
const satangOf = (baht) => Math.round((baht + Number.EPSILON) * 100);
const amountOk = (v) => typeof v === 'number' && readAmount(v) !== null;
const above0 = (v) => amountOk(v) && v > 0;

const validItem = (i) => !!i && typeof i === 'object' && typeof i.name === 'string' && KINDS.includes(i.kind) && above0(i.amount);
const validBudget = (b) => !!b && typeof b === 'object' && typeof b.category === 'string' && above0(b.amount);
const validPlan = (d) => !!d && typeof d === 'object' && above0(d.income) && amountOk(d.everyday)
  && Array.isArray(d.items) && d.items.every(validItem) && Array.isArray(d.budgets) && d.budgets.every(validBudget);

// Data of the latest (ts, id) well-formed `plan` event, or null.
export function derivePlan(events) {
  let last = null;
  for (const e of events || []) {
    if (!e || e.type !== 'plan' || !Number.isFinite(e.ts) || !validPlan(e.data)) continue;
    if (!last || e.ts > last.ts || (e.ts === last.ts && e.id > last.id)) last = e;
  }
  return last ? last.data : null;
}

// This month's payment on the tracked debt (from deriveDebt), never more than what is left of it.
export function monthlyDebt(debt) {
  return debt ? Math.min(debt.setup.payment, debt.remaining) : 0;
}

export function planTotals(plan, debtPayment) {
  const sum = (kind) => plan.items.reduce((s, i) => s + (i.kind === kind ? satangOf(i.amount) : 0), 0);
  const income = satangOf(plan.income);
  const bills = sum('bill');
  const debt = satangOf(debtPayment);
  const saving = sum('save');
  const everyday = satangOf(plan.everyday);
  return {
    income: income / 100, bills: bills / 100, debt: debt / 100, saving: saving / 100, everyday: everyday / 100,
    left: (income - bills - debt - saving - everyday) / 100,
  };
}

const blank = (v) => String(v ?? '').trim() === '';

// Form values (amounts as typed) -> { errors (Thai), data } where data is the payload of a `plan` event, null when
// anything is wrong. Rows left empty are dropped.
export function buildPlan({ income, everyday, items, budgets }) {
  const errors = [];
  const inc = readAmount(income);
  if (!inc) errors.push('กรุณากรอกรายรับต่อเดือนเป็นตัวเลขมากกว่า 0');
  const day = readAmount(everyday);
  if (day === null) errors.push('กรุณากรอกใช้จ่ายทั่วไปเป็นตัวเลข (ไม่มีให้ใส่ 0)');

  const kept = [];
  for (const i of items) {
    const name = String(i.name ?? '').trim();
    if (name === '' && blank(i.amount)) continue;
    const problem = nameProblem(name, i.kind === 'save' ? 'เงินออม' : 'บิล');
    const amount = readAmount(i.amount);
    if (problem) errors.push(problem);
    else if (!amount) errors.push(`กรุณากรอกยอดของ ${name} เป็นตัวเลขมากกว่า 0`);
    else kept.push({ id: i.id, name, kind: i.kind, amount });
  }

  const limits = new Map();
  for (const b of budgets) {
    if (blank(b.amount)) continue;
    const label = b.category || 'ไม่ระบุหมวด';
    const amount = readAmount(b.amount);
    if (!amount) errors.push(`กรุณากรอกงบของ ${label} เป็นตัวเลขมากกว่า 0`);
    else if (limits.has(b.category)) errors.push(`ตั้งงบของ ${label} ไว้ 2 แถว เหลือไว้แถวเดียว`);
    else limits.set(b.category, amount);
  }
  if (errors.length) return { errors, data: null };
  return { errors, data: { income: inc, everyday: day, items: kept, budgets: [...limits].map(([category, amount]) => ({ category, amount })) } };
}

// What the cycle summed up in `summary` (from summarizeCycle) used of each budget.
export function budgetStatus(plan, summary) {
  const used = new Map(summary.byCategory.map((g) => [g.name, g.amount]));
  return (plan ? plan.budgets : []).map(({ category, amount }) => {
    const u = used.get(category) ?? 0;
    return { category, limit: amount, used: u, left: (satangOf(amount) - satangOf(u)) / 100 };
  });
}

// Amount offered at check-in: whole baht left in the plan, at most `max`; null when nothing is left.
export function planAvailable(plan, debtPayment, max) {
  const amount = plan ? Math.min(max, Math.floor(planTotals(plan, debtPayment).left)) : 0;
  return amount > 0 ? amount : null;
}

// Mean income of the same newest complete cycles as averageSpending, in whole baht. Null without one.
export function averageIncome(money, day) {
  const average = averageSpending(money, day, []);
  if (!average) return null;
  return Math.floor(average.cycles.reduce((s, c) => s + summarizeCycle(money, c).income, 0) / average.cycles.length);
}
