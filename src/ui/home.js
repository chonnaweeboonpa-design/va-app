// Home screen: net worth, what is left to do this month, and how long the reserve lasts.
// Amounts come from the monthly snapshots only, so they hold still between two of them.
import { deriveState, makeEvent } from '../core/events.js';
import { deriveBalances, netChange, reserveSettings, checkTarget, averageSpending, reserveStatus } from '../core/networth.js';
import { monthTasks, newlyDone } from '../core/monthtasks.js';
import { deriveMoney, cycleDayOf, cycleLabel, dateLabel, monthLabel } from '../core/money.js';
import { amountsHidden, setAmountsHidden } from '../storage/local.js';
import { store } from '../store.js';
import { el, fmt, today, field, countText } from './dom.js';
import { mascot } from './mascot.js';
import { celebrate } from './rain.js';
import { coinRow } from './coinrow.js';
import { rewardCard } from './rewardcard.js';
import { moneyIcon } from './moneyicons.js';
import { netWorthCard } from './networthchart.js';
import { go } from './nav.js';

const NOTICE = 'เครื่องมือคำนวณตามกฎที่คุณตั้งเอง ไม่ใช่คำแนะนำการลงทุน';
const DOTS = '••••';
// id -> [label, screen it opens]
const TASKS = {
  import: ['นำเข้ารายจ่าย', 'money'],
  balances: ['อัปเดตยอดบัญชี', 'balances'],
  checkin: ['เช็กอินลงทุน', 'checkin'],
  trade: ['บันทึกการซื้อขาย', 'record'],
  debt: ['จ่ายหนี้', 'debt'],
};

let flash = '';
let reserveFlash = '';
// The to-do list as last shown, so that what was finished since then can be celebrated once.
let shownTasks = null;
// What the hedgehog says on the next drawing, instead of its greeting.
let line = '';
export function sayAtHome(text) { flash = text; }

function statusLine(text) {
  const box = el('div', { className: 'saved', text });
  box.setAttribute('role', 'status');
  return box;
}

const whole = (n) => fmt(Math.round(n) || 0); // never "-0"

function goButton(text, screen, className = 'btn') {
  const b = el('button', { type: 'button', className, text });
  b.addEventListener('click', () => go(screen));
  return b;
}

function eyeButton(root, hidden) {
  const b = el('button', { type: 'button', className: 'btn-ghost icon-btn eye-btn' }, moneyIcon(hidden ? 'eyeOff' : 'eye'));
  b.setAttribute('aria-label', 'ซ่อนตัวเลข');
  b.setAttribute('aria-pressed', String(hidden));
  b.addEventListener('click', () => {
    setAmountsHidden(!hidden);
    line = hidden ? 'ลืมตาแล้ว' : 'ปิดตาแล้ว ไม่แอบดูนะ';
    root.classList.remove('enter');
    renderHome(root);
    root.querySelector('.eye-btn').focus();
  });
  return b;
}

function netCard(root, list, hidden, mask) {
  const s = list[list.length - 1];
  const big = el('div', { className: 'net-big' });
  if (hidden) big.textContent = `${DOTS} บาท`; else countText(big, s.net || 0, 'home-net', ' บาท');
  const change = netChange(list);
  const amount = change ? Math.round(change.amount) || 0 : 0;
  const changeText = !change ? '' : amount === 0 ? `เท่ากับ ${monthLabel(change.month)}`
    : `${amount > 0 ? '+' : '-'}${mask(whole(Math.abs(amount)))} จาก ${monthLabel(change.month)}`;
  const row = (label, value, minus) => el('div', { className: 'row' }, el('span', { text: label }), el('span', { text: `${minus ? '-' : ''}${mask(whole(value))}` }));
  return el('div', { className: 'card' },
    el('div', { className: 'net-head' }, el('span', { className: 'note', text: `ความมั่งคั่งสุทธิ ณ ${dateLabel(s.date)}` }), eyeButton(root, hidden)),
    big,
    change ? el('div', { className: amount > 0 ? 'net-change buy' : 'net-change', text: changeText }) : null,
    el('div', { className: 'net-parts' },
      row('เงินสด', s.cash), row('กองทุน', s.fundTotal),
      s.asset > 0 ? row('ทรัพย์สินอื่น', s.asset) : null,
      s.debtTotal > 0 ? row('หนี้', s.debtTotal, true) : null));
}

function firstTimeCard() {
  return el('div', { className: 'card form-card' }, el('strong', { text: 'ความมั่งคั่งสุทธิ' }),
    el('div', { text: 'ใส่ยอดบัญชีเดือนละครั้ง แล้วแอปจะรวมกับมูลค่ากองทุนและหักหนี้ให้' }),
    goButton('เพิ่มบัญชีแรก', 'balances', 'btn-primary'));
}

function tasksCard(tasks, fresh) {
  const list = el('ul', { className: 'task-list' });
  for (const t of tasks) {
    const [label, screen] = TASKS[t.id];
    const b = el('button', { type: 'button', className: `task${t.done ? ' done' : ''}${fresh.includes(t.id) ? ' fresh' : ''}` },
      moneyIcon(t.done ? 'done' : 'todo'), el('span', { className: 'task-name', text: label }),
      t.done ? el('span', { className: 'note', text: 'เสร็จแล้ว' }) : moneyIcon('next'));
    b.addEventListener('click', () => go(screen));
    list.append(el('li', {}, b));
  }
  return el('div', { className: 'card' },
    el('div', { className: 'row' }, el('strong', { text: 'เดือนนี้' }), el('span', { className: 'note', text: `เสร็จ ${tasks.filter((t) => t.done).length} จาก ${tasks.length}` })), coinRow(tasks, fresh), list);
}

// Target months and which categories count as spending. Saved together, as one settings event.
function reserveForm(target, skip, average, mask) {
  const input = el('input', { type: 'number', min: '0', max: '60', step: 'any', value: target === null ? '' : String(target) });
  const err = el('div', { className: 'error' });
  err.hidden = true;
  err.setAttribute('role', 'alert');
  const boxes = [];
  const list = el('fieldset', { className: 'check-list' }, el('legend', { className: 'field-label', text: 'หมวดที่นับเป็นรายจ่าย' }),
    el('div', { className: 'note', text: 'เอาติ๊กออกสำหรับหมวดที่ไม่ใช่ค่าใช้จ่ายประจำ เช่น ซื้อกองทุน หรือโอนเข้าบัญชีออม' }));
  for (const c of average ? average.byCategory : []) {
    const box = el('input', { type: 'checkbox', checked: !skip.includes(c.name) });
    boxes.push([c.name, box]);
    list.append(el('label', { className: 'check' }, box, el('span', { className: 'check-name', text: c.name || 'ไม่ระบุหมวด' }), el('span', { className: 'num', text: mask(whole(c.amount)) })));
  }
  const save = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกเป้าและหมวด' });
  save.addEventListener('click', () => {
    const r = checkTarget(input.validity.badInput ? 'x' : input.value);
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    const listed = new Set(boxes.map(([name]) => name));
    const reserveSkip = [...skip.filter((name) => !listed.has(name)), ...boxes.filter(([, b]) => !b.checked).map(([name]) => name)];
    reserveFlash = 'บันทึกแล้ว';
    if (!store.add(makeEvent('settings', { reserveMonths: r.target, reserveSkip }))) reserveFlash = '';
  });
  return el('details', {}, el('summary', { text: 'ตั้งเป้าและวิธีคิด' }),
    el('div', { className: 'note', text: 'เงินสำรองอยู่ได้ = ยอดบัญชีที่ติ๊ก "นับเป็นเงินสำรอง" ÷ รายจ่ายเฉลี่ยต่อเดือน (รอบที่ข้อมูลครบ ไม่เกิน 3 รอบล่าสุด)' }),
    average ? el('div', { className: 'note', text: `รอบที่ใช้: ${average.cycles.map(cycleLabel).join(', ')}` }) : null,
    field('เป้าหมาย (เดือน) เว้นว่างได้', input), boxes.length ? list : null, err, save);
}

function reserveCard(snapshot, money, settings, mask) {
  const { target, skip } = reserveSettings(settings);
  const average = averageSpending(money, cycleDayOf(settings), skip);
  const { total, months } = reserveStatus(snapshot, average);
  const ticked = snapshot.accounts.some((a) => a.kind === 'cash' && a.reserve === true);
  const known = ticked && months !== null;
  const card = el('div', { className: 'card reserve-card' },
    el('div', { className: 'row' }, el('strong', { text: 'เงินสำรอง' }), el('strong', { text: known ? `อยู่ได้ ${months.toLocaleString('en-US')} เดือน` : '' })));
  if (known && target !== null) {
    const meter = el('div', { className: 'meter' }, el('span'));
    meter.firstChild.style.width = `${Math.min(100, (months / target) * 100)}%`;
    meter.setAttribute('role', 'img');
    meter.setAttribute('aria-label', `อยู่ได้ ${months} เดือน จากเป้า ${target} เดือน`);
    card.append(meter);
  }
  const row = (label, value) => el('div', { className: 'row' }, el('span', { text: label }), el('span', { text: value }));
  if (ticked) card.append(row('ยอดในบัญชีที่ติ๊กไว้', mask(whole(total))));
  if (average) card.append(row('รายจ่ายเฉลี่ยต่อเดือน', mask(whole(average.amount))));
  if (target !== null) card.append(row('เป้าที่คุณตั้ง', `${target} เดือน`));
  if (!ticked) card.append(el('div', { className: 'note', text: 'ยังไม่ได้เลือกว่าบัญชีไหนเป็นเงินสำรอง' }), goButton('เลือกบัญชีเงินสำรอง', 'balances'));
  if (!average) card.append(el('div', { className: 'note', text: 'ต้องมีรายจ่ายที่นำเข้าครบอย่างน้อย 1 รอบ จึงจะคิดจำนวนเดือนได้' }), goButton('นำเข้ารายจ่าย', 'money'));
  else if (months === null) card.append(el('div', { className: 'note', text: 'ไม่มีหมวดที่นับเป็นรายจ่าย จึงยังคิดจำนวนเดือนไม่ได้' }));
  card.append(statusLine(reserveFlash), reserveForm(target, skip, average, mask));
  reserveFlash = '';
  return card;
}

export function renderHome(root) {
  const list = deriveBalances(store.events);
  const money = deriveMoney(store.events);
  const hidden = amountsHidden();
  const mask = (text) => (hidden ? DOTS : text);
  const saved = statusLine(flash);
  flash = '';
  const tasks = monthTasks(store.events, today(), money);
  const { fresh, finished } = newlyDone(shownTasks, tasks);
  shownTasks = tasks;
  const hog = mascot({ left: tasks.filter((t) => !t.done).length, shy: hidden, line });
  line = '';
  const { card, reachedNow } = rewardCard(mask, (text) => { line = text; }, money);
  root.replaceChildren(el('h1', { text: 'หน้าแรก' }), saved, hog,
    list.length ? netCard(root, list, hidden, mask) : firstTimeCard(),
    tasksCard(tasks, fresh), card);
  if (list.length) root.append(reserveCard(list[list.length - 1], money, deriveState(store.events).settings, mask));
  if (list.length > 1) root.append(netWorthCard(list, mask));
  root.append(el('p', { className: 'notice', text: NOTICE }));
  if (finished || reachedNow) celebrate();
}
