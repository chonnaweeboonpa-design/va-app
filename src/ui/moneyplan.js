// Money plan: one form for the whole month, with what can be invested worked out while typing.
// Names typed by the owner go through textContent / .value only.
import { deriveState, makeEvent } from '../core/events.js';
import { derivePlan, monthlyDebt, planTotals, buildPlan, averageIncome } from '../core/moneyplan.js';
import { deriveDebt } from '../core/debt.js';
import { averageSpending, readAmount } from '../core/networth.js';
import { deriveMoney, cycleDayOf } from '../core/money.js';
import { store } from '../store.js';
import { el, fmt, fmt2, field } from './dom.js';
import { moneyTabs, go } from './nav.js';

const NOTICE = 'เครื่องมือคำนวณตามกฎที่คุณตั้งเอง ไม่ใช่คำแนะนำการลงทุน';
// [part of planTotals, label]; the place in the list is also its colour.
const PARTS = [['bills', 'บิลประจำ'], ['debt', 'จ่ายหนี้'], ['saving', 'เงินออม'], ['everyday', 'ใช้จ่ายทั่วไป'], ['left', 'ลงทุนได้']];

let flash = '';

const amountInput = (value) => el('input', { type: 'number', min: '0', step: 'any', inputMode: 'decimal', value });
const typed = (input) => (input.validity.badInput ? 'x' : input.value);
const show = (n) => (Number.isInteger(n) ? fmt(n) : fmt2(n));

function resultCard(t) {
  const card = el('div', { className: 'card plan-result' });
  if (!t) {
    card.append(el('span', { className: 'note', text: 'ลงทุนได้ต่อเดือน' }), el('div', { className: 'net-big', text: '-' }),
      el('div', { className: 'note', text: 'กรอกรายรับและใช้จ่ายทั่วไปด้านล่าง แล้วแอปจะคิดให้ทันที' }));
    return card;
  }
  const over = t.left < 0;
  const bar = el('div', { className: 'plan-bar' });
  bar.setAttribute('aria-hidden', 'true'); // the rows below say the same
  const rows = el('div', { className: 'net-parts' }, el('div', { className: 'row' }, el('span', { text: 'รายรับ' }), el('span', { text: show(t.income) })));
  PARTS.forEach(([id, label], i) => {
    if (t[id] > 0) {
      const part = el('span', { className: `cat-${i}` });
      part.style.flexGrow = String(t[id]);
      bar.append(part);
    }
    if (id === 'left') return;
    rows.append(el('div', { className: 'row' }, el('span', { className: 'plan-label' }, el('i', { className: `plan-dot cat-${i}` }), el('span', { text: label })),
      el('span', { text: t[id] > 0 ? `-${show(t[id])}` : '0' })));
  });
  card.append(el('span', { className: 'note plan-label' }, over ? null : el('i', { className: 'plan-dot cat-4' }), el('span', { text: over ? 'แผนนี้มากกว่ารายรับ' : 'ลงทุนได้ต่อเดือน' })),
    el('div', { className: 'net-big', text: `${show(Math.abs(t.left))} บาท` }), bar, rows);
  return card;
}

// A card of rows that can be added and removed. make(value, rows so far) -> { controls, read(), focus } for one row.
function rowsCard({ title, note, addText, values, make, changed }) {
  let rows = [];
  const list = el('div');
  const add = el('button', { type: 'button', className: 'btn', text: addText });
  function append(value) {
    const row = make(value, rows);
    const drop = el('button', { type: 'button', className: 'btn-ghost plan-drop', text: '×' });
    drop.setAttribute('aria-label', `เอาแถวนี้ออกจาก${title}`);
    drop.dataset.dirty = '1';
    const box = el('div', { className: 'plan-row' }, ...row.controls, drop);
    drop.addEventListener('click', () => {
      rows = rows.filter((r) => r !== row);
      box.remove();
      add.focus();
      changed();
    });
    rows.push(row);
    list.append(box);
    return row;
  }
  add.dataset.dirty = '1';
  add.addEventListener('click', () => append(null).focus.focus());
  for (const v of values) append(v);
  return {
    card: el('div', { className: 'card form-card' }, el('strong', { text: title }), el('div', { className: 'note', text: note }), list, add),
    read: () => rows.map((r) => r.read()),
  };
}

function itemRow(kind, placeholder) {
  return (item) => {
    const name = el('input', { type: 'text', maxLength: 30, autocomplete: 'off', placeholder, value: item ? item.name : '' });
    name.setAttribute('aria-label', 'ชื่อ');
    const amount = amountInput(item ? String(item.amount) : '');
    amount.placeholder = 'บาท';
    amount.setAttribute('aria-label', 'ยอดต่อเดือน (บาท)');
    const id = item ? item.id : crypto.randomUUID().slice(0, 8);
    return { controls: [name, amount], focus: name, read: () => ({ id, name: name.value, kind, amount: typed(amount) }) };
  };
}

function budgetRow(categories) {
  return (budget, rows) => {
    const select = el('select', {}, ...categories.map((c) => el('option', { value: c.name, text: `${c.name || 'ไม่ระบุหมวด'}${c.amount > 0 ? ` (เฉลี่ย ${fmt(c.amount)})` : ''}` })));
    select.setAttribute('aria-label', 'หมวด');
    // A new row starts on a category that has no budget yet.
    const taken = new Set(rows.map((r) => r.read().category));
    const first = budget ? { name: budget.category } : categories.find((c) => !taken.has(c.name));
    if (first) select.value = first.name;
    const amount = amountInput(budget ? String(budget.amount) : '');
    amount.placeholder = 'บาท';
    amount.setAttribute('aria-label', 'งบต่อเดือน (บาท)');
    return { controls: [select, amount], focus: select, read: () => ({ category: select.value, amount: typed(amount) }) };
  };
}

export function renderPlan(root) {
  const plan = derivePlan(store.events);
  const money = deriveMoney(store.events);
  const day = cycleDayOf(deriveState(store.events).settings);
  const average = averageSpending(money, day, []);
  const debt = monthlyDebt(deriveDebt(store.events));

  const saved = el('div', { className: 'saved', text: flash });
  saved.setAttribute('role', 'status');
  flash = '';
  const result = el('div');
  const err = el('div', { className: 'error' });
  err.hidden = true;
  err.setAttribute('role', 'alert');

  const income = amountInput(plan ? String(plan.income) : '');
  const everyday = amountInput(plan ? String(plan.everyday) : '');
  const usual = averageIncome(money, day);
  let useIncome = null;
  if (usual > 0) {
    useIncome = el('button', { type: 'button', className: 'btn', text: `ใช้ค่าเฉลี่ย ${fmt(usual)} บาท` });
    useIncome.dataset.dirty = '1';
    useIncome.addEventListener('click', () => { income.value = String(usual); changed(); });
  }

  // Every category seen in spending so far, plus those a budget is set for, the largest first.
  const known = new Map((average ? average.byCategory : []).map((c) => [c.name, c.amount]));
  for (const name of [...money.rows.filter((r) => r.kind === 'spending').map((r) => r.category), ...(plan ? plan.budgets.map((b) => b.category) : [])]) if (!known.has(name)) known.set(name, 0);
  const categories = [...known].map(([name, amount]) => ({ name, amount }));

  const itemsOf = (kind) => (plan ? plan.items.filter((i) => i.kind === kind) : []);
  const bills = rowsCard({ title: 'บิลประจำ', note: 'ยอดที่จ่ายเท่าเดิมทุกเดือน เช่น ค่าเช่า ค่าเน็ต', addText: 'เพิ่มบิล', values: itemsOf('bill'), make: itemRow('bill', 'เช่น ค่าเน็ต'), changed: () => changed() });
  const saving = rowsCard({ title: 'เงินออม', note: 'เงินที่กันไว้ก่อนลงทุน เช่น เงินสำรอง', addText: 'เพิ่มเงินออม', values: itemsOf('save'), make: itemRow('save', 'เช่น เงินสำรอง'), changed: () => changed() });
  const budgets = categories.length
    ? rowsCard({ title: 'งบรายหมวด', note: 'ตั้งเฉพาะหมวดที่อยากคุม ใช้เทียบในหน้าจ่ายจริง ไม่หักจากรายรับอีก', addText: 'เพิ่มงบหมวด', values: plan ? plan.budgets : [], make: budgetRow(categories), changed: () => changed() })
    : { card: el('div', { className: 'card' }, el('strong', { text: 'งบรายหมวด' }), el('div', { className: 'note', text: 'นำเข้ารายจ่ายในแท็บจ่ายจริงก่อน แล้วจะเลือกหมวดได้' })), read: () => [] };

  const collect = () => ({ income: typed(income), everyday: typed(everyday), items: [...bills.read(), ...saving.read()], budgets: budgets.read() });

  function changed() {
    err.hidden = true;
    saved.textContent = '';
    // A row still being filled in does not hide the result: it counts once its amount can be read.
    const f = collect();
    const { data } = buildPlan({ ...f, items: f.items.filter((i) => readAmount(i.amount)).map((i) => ({ ...i, name: '-' })), budgets: [] });
    result.replaceChildren(resultCard(data ? planTotals(data, debt) : null));
  }

  const toDebt = el('button', { type: 'button', className: 'btn', text: 'ไปหน้าหนี้' });
  toDebt.addEventListener('click', () => go('debt'));
  const save = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกแผน' });
  save.addEventListener('click', () => {
    const { errors, data } = buildPlan(collect());
    if (errors.length) { err.replaceChildren(...errors.map((text) => el('div', { text }))); err.hidden = false; return; }
    flash = 'บันทึกแผนแล้ว';
    if (store.add(makeEvent('plan', data))) window.scrollTo(0, 0); else flash = '';
  });

  const form = el('div', {},
    el('div', { className: 'card form-card' }, field('รายรับต่อเดือน (บาท)', income, useIncome)),
    bills.card,
    el('div', { className: 'card form-card' }, el('div', { className: 'row' }, el('strong', { text: 'จ่ายหนี้' }), el('span', { text: debt > 0 ? `${show(debt)} บาท` : 'ไม่มี' })),
      el('div', { className: 'note', text: debt > 0 ? 'ใช้ยอดจ่ายต่อเดือนจากหน้าหนี้ ไม่ต้องใส่เป็นบิลอีก' : 'ถ้ามีหนี้ ตั้งไว้ในหน้าหนี้ แล้วแอปจะหักให้' }), toDebt),
    saving.card,
    el('div', { className: 'card form-card' }, field('ใช้จ่ายทั่วไปต่อเดือน (บาท)', everyday,
      el('div', { className: 'note', text: `ค่ากิน เดินทาง ของใช้ และอื่นๆ ที่ไม่ใช่บิล${average ? ` รายจ่ายจริงเฉลี่ย ${fmt(average.amount)} บาทต่อเดือน ยอดนี้รวมทุกอย่างที่จดไว้ จึงหักบิล หนี้ และการซื้อกองทุนออกก่อนใส่` : ''}` }))),
    budgets.card);
  for (const type of ['input', 'change']) form.addEventListener(type, changed);

  root.replaceChildren(el('div', { className: 'money-head' }, el('h1', { text: 'แผนเงินรายเดือน' })), moneyTabs('plan'), saved, result, form,
    el('p', { className: 'notice', text: NOTICE }), el('div', { className: 'save-bar' }, err, save));
  const said = saved.textContent;
  changed();
  saved.textContent = said;
}
