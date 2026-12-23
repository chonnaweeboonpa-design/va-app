// Plan check: four market scenarios plus the debt tracker (saved as `debt` / `payment` events).
import { DEFAULTS, monthlyRate } from '../core/plan.js';
import { deriveState, makeEvent } from '../core/events.js';
import { simulate } from '../core/scenarios.js';
import { planSettingsFrom } from '../core/settings.js';
import { simulationStart } from '../core/steps.js';
import { monthsToPayoff, deriveDebt } from '../core/debt.js';
import { store } from '../store.js';
import { el, fmt, parseNum, today, field, countText } from './dom.js';
import { makeItRain } from './rain.js';
import { overviewTabs } from './nav.js';

const NOTICE = 'เครื่องมือคำนวณตามกฎที่คุณตั้งเอง ไม่ใช่คำแนะนำการลงทุน';
const SCENARIOS = [
  ['ตลาดนิ่ง 0%', 0],
  ['ตลาดลง 30%', -0.3],
  ['ตลาดโต 6%', 0.06],
  ['ตลาดโต 12%', 0.12],
];

// Typed values stay in memory only, so a re-render does not wipe them.
const memo = { available: String(DEFAULTS.defaultAvailable), balance: '', rate: '', payment: '' };

function startValues() {
  const sv = deriveState(store.events).settings.startValues || {};
  const out = {};
  for (const f of DEFAULTS.funds) out[f.id] = Number.isFinite(sv[f.id]) ? sv[f.id] : f.start;
  return out;
}

function renderScenarios(box, availableText) {
  box.replaceChildren();
  const available = parseNum(availableText);
  if (available === null || available < 0 || available > DEFAULTS.maxAvailable) {
    box.append(el('div', { className: 'error', text: `เงินที่ใช้ได้ต่อเดือนต้องเป็นตัวเลข 0 ถึง ${fmt(DEFAULTS.maxAvailable)}` }));
    return;
  }
  const sv = startValues();
  const state = deriveState(store.events);
  const from = simulationStart(state.settings, state.checkins);
  const table = el('table', { className: 'plan-table' });
  table.append(el('thead', {}, el('tr', {},
    el('th', { text: 'สถานการณ์' }),
    el('th', { text: 'เฉลี่ยที่ลงจริงต่อเดือน' }),
    el('th', { text: 'เดือนที่ลงมากสุด' }),
    el('th', { text: 'ต้องการสูงสุดก่อนติดเพดาน' }),
    el('th', { text: 'ตามหลังเป้า ณ เดือนที่ 12' }))));
  const body = el('tbody');
  const over = [];
  for (const [label, ret] of SCENARIOS) {
    const r = simulate({
      months: 12, annualReturn: ret, available, startValues: sv,
      startSteps: from.startSteps, currentValues: from.currentValues || undefined,
    }, planSettingsFrom(state.settings));
    if (r.peakNeed > available) over.push(label);
    body.append(el('tr', {},
      el('td', { text: label }),
      el('td', { text: fmt(r.average) }),
      el('td', { text: fmt(r.peak) }),
      el('td', { text: fmt(r.peakNeed) }),
      el('td', { text: fmt(r.endShortfall) })));
  }
  table.append(body);
  box.append(el('div', { className: 'table-scroll' }, table));
  for (const label of over) box.append(el('div', { className: 'error', text: `มีเดือนที่แผนต้องการเงินเกินที่ใช้ได้ (${label})` }));
  box.append(el('div', { className: 'note', text: from.asOfMonth ? `คำนวณจากสถานะล่าสุด (เช็กอินเดือน ${from.asOfMonth})` : 'คำนวณจากจุดเริ่มต้นแผน' }));
  box.append(el('div', { className: 'note', text: 'จำลอง 12 เดือน โหมดเต็มแผน หน่วยบาท ต้องการสูงสุดก่อนติดเพดาน = ยอดซื้อที่แผนต้องการในเดือนที่มากสุด ตามหลังเป้า = ยอดที่ยังขาดจากเป้า ณ เดือนที่ 12' }));
}

function renderDebt(box, m) {
  box.replaceChildren();
  if (m.balance === '' && m.rate === '' && m.payment === '') return;
  const balance = parseNum(m.balance);
  const rate = parseNum(m.rate);
  const payment = parseNum(m.payment);
  if (balance === null || balance < 0 || rate === null || rate < 0 || payment === null || payment <= 0) {
    box.append(el('div', { className: 'error', text: 'กรุณากรอกยอดหนี้ ดอกเบี้ย และยอดจ่ายต่อเดือนเป็นตัวเลข (ยอดหนี้และดอกเบี้ยไม่ติดลบ ยอดจ่ายมากกว่า 0)' }));
    return;
  }
  const months = monthsToPayoff(balance, rate / 100, payment);
  const interest = (balance * rate) / 100 / 12;
  const growth = balance * monthlyRate(DEFAULTS.annualGrowth);
  box.append(el('div', { className: 'row' }, el('span', { text: 'ใช้เวลาจ่ายหมด' }),
    el('span', { text: months === null ? 'จ่ายเท่านี้ไม่มีวันหมด' : `${months} เดือน` })));
  box.append(el('div', { className: 'row' }, el('span', { text: 'ดอกเบี้ยหนี้ต่อเดือน (ประมาณ)' }), el('span', { text: `${fmt(interest)} บาท` })));
  box.append(el('div', { className: 'row' }, el('span', { text: `สมมติฐานแผน ${DEFAULTS.annualGrowth * 100}% ต่อปี กับเงินก้อนเท่ากัน ต่อเดือน` }), el('span', { text: `${fmt(growth)} บาท` })));
  box.append(el('div', { className: 'note', text: 'แสดงตัวเลขเทียบกันเท่านั้น ผลตอบแทนการลงทุนไม่แน่นอน ไม่ได้บอกว่าทางไหนดีกว่า' }));
}

export function renderPlanCheck(root) {
  root.replaceChildren();
  root.append(el('h1', { text: 'ตรวจแผน' }), overviewTabs('plancheck'));
  root.append(el('div', { className: 'note', text: NOTICE }));

  const availInput = el('input', { type: 'number', min: '0', max: String(DEFAULTS.maxAvailable), step: 'any', value: memo.available });
  const results = el('div');
  const draw = () => { memo.available = availInput.value; renderScenarios(results, availInput.value); };
  availInput.addEventListener('input', draw);
  root.append(el('div', { className: 'card' },
    field(`เงินที่ใช้ได้ต่อเดือน (0 ถึง ${fmt(DEFAULTS.maxAvailable)} บาท)`, availInput), results));
  draw();

  root.append(buildDebtCard());
}

let debtFlash = '';

const numInput = (value) => el('input', { type: 'number', min: '0', step: 'any', value: String(value) });

// Validates the three typed strings; -> { data } or { error }.
function readSetup(m) {
  const balance = parseNum(m.balance);
  const rate = parseNum(m.rate);
  const payment = parseNum(m.payment);
  if (balance === null || balance < 0 || rate === null || rate < 0 || payment === null || payment <= 0) {
    return { error: 'กรุณากรอกยอดหนี้ ดอกเบี้ย และยอดจ่ายต่อเดือนเป็นตัวเลข (ยอดหนี้และดอกเบี้ยไม่ติดลบ ยอดจ่ายมากกว่า 0)' };
  }
  return { data: { balance, rate, payment } };
}

function buildDebtCard() {
  const saved = deriveDebt(store.events);
  const card = el('div', { className: 'card' }, el('strong', { text: 'ตัวติดตามหนี้' }));
  const flash = el('div', { className: 'saved', text: debtFlash });
  flash.setAttribute('role', 'status');
  debtFlash = '';
  const err = el('div', { className: 'error' });
  err.hidden = true;
  err.setAttribute('role', 'alert');
  const showErr = (msg) => { flash.textContent = ''; err.textContent = msg; err.hidden = false; };

  const bal = numInput(saved ? saved.remaining : memo.balance);
  const rate = numInput(saved ? saved.setup.rate : memo.rate);
  const pay = numInput(saved ? saved.setup.payment : memo.payment);
  const out = el('div');
  const saveSetup = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกหนี้' });
  saveSetup.addEventListener('click', () => {
    const r = readSetup({ balance: bal.value, rate: rate.value, payment: pay.value });
    if (r.error) { showErr(r.error); return; }
    err.hidden = true;
    debtFlash = 'บันทึกหนี้แล้ว';
    if (!store.add(makeEvent('debt', r.data))) debtFlash = '';
  });
  const setupFields = [field('ยอดหนี้คงเหลือ (บาท)', bal), field('ดอกเบี้ยต่อปี (%)', rate), field('ยอดจ่ายต่อเดือน (บาท)', pay), saveSetup];

  if (!saved) {
    const drawDebt = () => {
      memo.balance = bal.value; memo.rate = rate.value; memo.payment = pay.value;
      renderDebt(out, memo);
    };
    for (const i of [bal, rate, pay]) i.addEventListener('input', drawDebt);
    card.append(...setupFields, out, flash, err);
    drawDebt();
    return card;
  }

  const remainingText = el('span');
  countText(remainingText, saved.remaining, 'debt-remaining', ' บาท');
  card.append(
    el('div', { className: 'row' }, el('span', { text: 'ยอดหนี้คงเหลือ' }), remainingText),
    out);
  renderDebt(out, { balance: String(saved.remaining), rate: String(saved.setup.rate), payment: String(saved.setup.payment) });

  const date = el('input', { type: 'date', value: today() });
  const amount = numInput(saved.setup.payment);
  const savePay = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกยอดจ่าย' });
  savePay.addEventListener('click', () => {
    const amt = parseNum(amount.value);
    if (!date.value) { showErr('กรุณาเลือกวันที่'); return; }
    if (amt === null || amt <= 0) { showErr('ยอดจ่ายต้องเป็นตัวเลขมากกว่า 0'); return; }
    err.hidden = true;
    debtFlash = 'บันทึกยอดจ่ายแล้ว';
    if (!store.add(makeEvent('payment', { date: date.value, amount: amt }))) { debtFlash = ''; return; }
    makeItRain();
  });
  card.append(
    el('strong', { text: 'บันทึกยอดจ่าย' }),
    el('div', { className: 'field-pair' }, field('วันที่', date), field('ยอดจ่าย (บาท)', amount)),
    savePay, flash, err);

  if (saved.payments.length > 0) {
    card.append(el('strong', { text: 'ยอดจ่ายที่บันทึกไว้' }));
    for (const p of [...saved.payments].reverse()) {
      card.append(el('div', { className: 'row' }, el('span', { text: p.date }), el('span', { text: `${fmt(p.amount)} บาท` })));
    }
  }
  card.append(el('details', {},
    el('summary', { text: 'แก้ไขข้อมูลหนี้ (ตั้งยอดใหม่ให้ตรงใบแจ้งหนี้)' }),
    ...setupFields,
    el('div', { className: 'note', text: 'การบันทึกหนี้ใหม่เริ่มนับยอดจ่ายใหม่ ยอดจ่ายเก่ายังอยู่ในบันทึกแต่ไม่หักซ้ำ' })));
  return card;
}
