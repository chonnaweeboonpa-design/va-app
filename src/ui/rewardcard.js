// Points game on the home screen: the reward being worked for, claiming it within its budget, and past rewards.
import { makeEvent } from '../core/events.js';
import { GOALS, DEFAULT_GOAL, MONTH_POINTS, MAX_NAME, deriveRewards, checkGoal, checkClaim } from '../core/rewards.js';
import { dateLabel, cycleLabel, monthLabel } from '../core/money.js';
import { store } from '../store.js';
import { el, fmt, today, field, countText } from './dom.js';
import { rewardMap } from './rewardmap.js';
import { celebrate } from './rain.js';

const YEARS = { 600: '6 เดือน', 1200: '1 ปี', 1800: '1 ปีครึ่ง', 2400: '2 ปี' };
const RULES = [
  `งานในรายการเดือนนี้ได้งานละ 10 แต้ม ครบทุกงานได้ ${MONTH_POINTS} แต้ม`,
  'นับเฉพาะงานที่บันทึกภายในเดือน ทำย้อนหลังไม่ได้แต้ม',
  'รายจ่ายรอบใหม่ที่นำเข้าช่วงปลายเดือน นับเป็นแต้มของเดือนถัดไป',
  'รอบไหนจ่ายมากกว่ารับ เดือนที่รอบนั้นจบได้ 0 แต้ม แต้มเดือนอื่นยังอยู่ ดูจากยอดคงเหลือในหน้าเงินของรอบที่นำเข้าครบแล้ว',
  'จำนวนเงินที่ลงทุนไม่มีผลกับแต้ม',
  'แอปไม่หักค่ารางวัลจากบัญชีไหน จดในแอปรายจ่ายตามปกติ',
];

let flash = '';
// Whether the goal was reached when last drawn (null the first time), so reaching it is celebrated once.
let wasReached = null;

const amount = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const typed = (input) => (input.validity.badInput ? 'x' : input.value);

function alertBox() {
  const box = el('div', { className: 'error' });
  box.hidden = true;
  box.setAttribute('role', 'alert');
  return box;
}

// Saves the events and leaves `text` for the next drawing; nothing is said when the save fails.
function save(type, data, text) {
  flash = text;
  const ok = store.add(makeEvent(type, data));
  if (!ok) flash = '';
  return ok;
}

function goalForm(goal) {
  const name = el('input', { type: 'text', maxLength: MAX_NAME, autocomplete: 'off', value: goal ? goal.name : '' });
  const points = el('select');
  for (const g of GOALS) points.append(el('option', { value: String(g), text: `${fmt(g)} แต้ม (ครบทุกงาน ${YEARS[g]})` }));
  points.value = String(goal && GOALS.includes(goal.points) ? goal.points : DEFAULT_GOAL);
  const budget = el('input', { type: 'number', min: '0', step: 'any', value: goal ? String(goal.budget) : '' });
  const err = alertBox();
  const button = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกรางวัล' });
  button.addEventListener('click', () => {
    const r = checkGoal({ name: name.value, points: points.value, budget: typed(budget) });
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    save('goal', r.data, 'บันทึกรางวัลแล้ว');
  });
  return el('details', {}, el('summary', { text: goal ? 'เปลี่ยนรางวัลหรือเป้า' : 'ตั้งรางวัลแรก' }),
    field('รางวัลที่อยากได้', name), field('เป้าแต้ม', points), field('งบรางวัล (บาท)', budget), err, button);
}

function claimForm(rewards, say) {
  const paid = el('input', { type: 'number', min: '0', step: 'any' });
  const err = alertBox();
  const button = el('button', { type: 'button', className: 'btn-primary', text: 'รับรางวัล' });
  button.addEventListener('click', () => {
    const r = checkClaim(typed(paid), rewards, today());
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    say('เก่งมาก ไปสนุกกับรางวัลเลย');
    if (save('reward', r.data, 'รับรางวัลแล้ว เริ่มเก็บแต้มรอบใหม่ได้เลย')) celebrate(); else say('');
  });
  return [el('strong', { className: 'rw-ready', text: 'ครบเป้าแล้ว รับรางวัลได้เลย' }), field('ซื้อจริงกี่บาท (ไม่เกินงบ)', paid), err, button];
}

function history(claims, mask) {
  const undo = el('button', { type: 'button', className: 'btn-ghost', text: 'ยกเลิกรายการล่าสุด' });
  let asked = false;
  undo.addEventListener('click', () => {
    if (!asked) { asked = true; undo.textContent = 'แตะอีกครั้งเพื่อยกเลิกและคืนแต้ม'; return; }
    wasReached = null; // points given back are not a new success
    save('reward', { undo: claims[0].id }, 'ยกเลิกแล้ว คืนแต้มให้แล้ว');
  });
  return el('details', {}, el('summary', { text: `รางวัลที่เคยรับ (${claims.length})` }),
    ...claims.map((c) => el('div', { className: 'rw-past' }, el('div', { text: c.name }),
      el('div', { className: 'note', text: `${dateLabel(c.date)} · จ่าย ${mask(amount(c.paid))} จากงบ ${mask(amount(c.budget))} บาท` }))), undo);
}

// mask hides amounts of money; say(text) is what the hedgehog says on the next drawing.
// -> { card, reachedNow: the goal was reached since the last drawing }
export function rewardCard(mask, say, money) {
  const rewards = deriveRewards(store.events, today(), money);
  const saved = el('div', { className: 'saved', text: flash });
  saved.setAttribute('role', 'status');
  flash = '';
  const card = el('div', { className: 'card reward-card' });
  if (!rewards) {
    wasReached = null;
    card.append(el('strong', { text: 'เกมเก็บแต้ม' }),
      el('div', { className: 'note', text: 'ทำงานประจำเดือนให้ครบเพื่อเก็บแต้ม ถึงเป้าแล้วให้รางวัลตัวเองได้ในงบที่ตั้งไว้' }), goalForm(null));
    return { card, reachedNow: false };
  }
  const { goal, months, balance, claims } = rewards;
  const reached = balance >= goal.points;
  const reachedNow = reached && wasReached === false;
  wasReached = reached;
  // Told for as long as it is news: in the month it happened and the one after.
  const lost = months.slice(-2).reverse().find((m) => m.negative);
  const points = el('span', { className: 'rw-points' });
  countText(points, balance, 'home-points');
  const row = (label, value) => el('div', { className: 'row' }, el('span', { text: label }), el('span', { className: 'rw-value', text: value }));
  card.append(
    el('div', { className: 'row' }, el('strong', { text: 'เกมเก็บแต้ม' }), el('span', { className: 'note', text: `เดือนนี้ได้ ${months[months.length - 1].points} จาก ${MONTH_POINTS}` })),
    rewardMap(balance, goal.points, MONTH_POINTS),
    el('div', { className: 'rw-score' }, el('span', {}, points, el('span', { className: 'note', text: ` / ${fmt(goal.points)} แต้ม` })),
      el('span', { className: 'note', text: reached ? 'ครบแล้ว' : `อีก ${fmt(goal.points - balance)} แต้ม` })),
    row('รางวัล', goal.name), row('งบ', `${mask(amount(goal.budget))} บาท`),
    lost ? el('div', { className: 'note', text: `${monthLabel(lost.month)} ได้ 0 แต้ม เพราะรอบ ${cycleLabel(lost.negative)} จ่ายมากกว่ารับ` }) : '', saved);
  if (reached) card.append(...claimForm(rewards, say));
  if (claims.length) card.append(history(claims, mask));
  card.append(goalForm(goal), el('details', {}, el('summary', { text: 'กติกา' }), el('ul', { className: 'rw-rules' }, ...RULES.map((text) => el('li', { text })))));
  return { card, reachedNow };
}
