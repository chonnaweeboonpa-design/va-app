// Money page: totals of one cycle from imported Meowjot files. Names from the file go through textContent only.
import { deriveState, makeEvent } from '../core/events.js';
import { parseMeowjot } from '../core/meowjot.js';
import {
  packChanges, deriveMoney, importChanges, coveredRange, cycleDayOf, cycleFor, shiftCycle, cycleLabel, dateLabel, summarizeCycle,
} from '../core/money.js';
import { derivePlan, budgetStatus } from '../core/moneyplan.js';
import { store } from '../store.js';
import { el, fmt2, fileButton } from './dom.js';
import { donut, slotOf, positiveTotal } from './donut.js';
import { moneyIcon, iconFor } from './moneyicons.js';
import { moneyTabs } from './nav.js';

const NOTICE = 'เครื่องมือคำนวณตามกฎที่คุณตั้งเอง ไม่ใช่คำแนะนำการลงทุน';
const MAX_CSV_BYTES = 5 * 1024 * 1024;
// Phones label CSV files in several ways; a narrower list greys them out in the picker.
const CSV_TYPES = '.csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain';

// Kept in memory across re-renders. `anchor` is a date inside the chosen cycle; null = the newest data.
let anchor = null;
let view = 'category';
let flash = '';

const signed = (n) => `${n > 0 ? '+' : ''}${fmt2(n)}`;

function cycleSwitcher(root, cycle, range, day) {
  const step = (id, label, n, enabled) => {
    const b = el('button', { type: 'button', className: 'btn-ghost cycle-step' }, moneyIcon(id));
    b.setAttribute('aria-label', label);
    b.dataset.step = id;
    b.disabled = !enabled;
    b.addEventListener('click', () => {
      anchor = shiftCycle(cycle, n, day).from;
      root.classList.remove('enter'); // moving between cycles does not replay the entrance
      renderMoney(root);
      const same = root.querySelector(`[data-step="${id}"]`);
      if (same && !same.disabled) same.focus();
    });
    return b;
  };
  const label = el('span', { className: 'cycle-label', text: cycleLabel(cycle) });
  label.setAttribute('aria-live', 'polite');
  return el('div', { className: 'cycle-switch' },
    step('prev', 'รอบก่อนหน้า', -1, cycle.from > range.first), label,
    step('next', 'รอบถัดไป', 1, cycle.to < range.last));
}

function totalsCard(s) {
  const item = (icon, label, value, cls = '') => el('div', { className: 'meta' },
    el('span', { className: 'meta-label money-label' }, moneyIcon(icon), el('span', { text: label })),
    el('span', { className: `money-big ${cls}`, text: value }));
  return el('div', { className: 'card money-totals' },
    el('div', { className: 'money-pair' },
      item('in', 'รายรับ', signed(s.income), 'buy'), item('out', 'รายจ่าย', fmt2(s.spending))),
    el('div', { className: 'money-remaining' },
      el('span', { className: 'meta-label', text: 'คงเหลือ' }), el('span', { className: 'money-big', text: `${signed(s.remaining)} บาท` })));
}

// Data-up-to note for an unfinished cycle, otherwise the change from the previous one (when that is complete too).
function statusLine(s, prev, cycle, range) {
  if (!s.complete) {
    if (!s.dataTo) return 'ไม่มีข้อมูลในรอบนี้';
    return range.last < cycle.to ? `ข้อมูลถึง ${dateLabel(s.dataTo)}` : 'ข้อมูลไม่ครบรอบ';
  }
  if (!prev.complete) return '';
  const diff = Math.round((s.spending - prev.spending) * 100) / 100;
  if (diff === 0) return 'เท่ากับรอบก่อน';
  return `${diff < 0 ? 'ลดลง' : 'เพิ่มขึ้น'} ${fmt2(Math.abs(diff))} บาทจากรอบก่อน`;
}

function groupRows(groups) {
  const total = positiveTotal(groups);
  return groups.map((g, i) => {
    const byTag = view === 'tag';
    const icon = el('span', { className: `money-icon cat-${slotOf(groups, i)}` },
      moneyIcon(byTag && g.name !== '' ? 'hash' : iconFor(g.name)));
    return el('li', { className: 'money-row' }, icon,
      el('span', { className: 'money-name' },
        el('span', { text: g.name || (byTag ? 'ไม่มีแท็ก' : 'ไม่ระบุหมวด') }),
        g.amount > 0 ? el('span', { className: 'note', text: `${((g.amount / total) * 100).toFixed(1)}%` }) : null),
      el('span', { className: 'money-amount', text: fmt2(g.amount) }));
  });
}

function spendingCard(s, status) {
  const ring = el('div');
  const list = el('ul', { className: 'money-list' });
  const tabs = el('div', { className: 'money-tabs' });
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'จัดกลุ่มรายจ่าย');
  const buttons = [['category', 'ตามหมวด'], ['tag', 'ตามแท็ก']].map(([id, text]) => {
    const b = el('button', { type: 'button', text });
    b.addEventListener('click', () => { view = id; draw(); });
    tabs.append(b);
    return [id, b];
  });
  function draw() {
    const groups = view === 'tag' ? s.byTag : s.byCategory;
    for (const [id, b] of buttons) b.setAttribute('aria-pressed', String(id === view));
    ring.replaceChildren(donut(groups, 'รายจ่ายรอบนี้', fmt2(s.spending)));
    list.replaceChildren(...groupRows(groups));
    if (groups.length === 0) list.append(el('li', { className: 'note', text: 'ไม่มีรายจ่ายในรอบนี้' }));
  }
  draw();
  return el('div', { className: 'card' }, ring,
    status ? el('div', { className: 'note money-status', text: status }) : null, tabs, list);
}

// The shown cycle against the budgets as they are set now; null when none are.
function budgetCard(s) {
  const list = budgetStatus(derivePlan(store.events), s);
  if (!list.length) return null;
  const card = el('div', { className: 'card' }, el('strong', { text: 'เทียบกับงบที่ตั้งไว้ตอนนี้' }));
  for (const b of list) {
    const name = b.category || 'ไม่ระบุหมวด';
    const text = b.left < 0 ? `เกิน ${fmt2(-b.left)}` : `เหลือ ${fmt2(b.left)}`;
    const meter = el('div', { className: 'meter' }, el('span'));
    meter.firstChild.style.width = `${Math.min(100, Math.max(0, (b.used / b.limit) * 100))}%`;
    meter.setAttribute('aria-hidden', 'true'); // the text says the same
    card.append(el('div', { className: 'budget' }, el('div', { className: 'row' }, el('span', { className: 'budget-name', text: name }), el('span', { text })),
      meter, el('div', { className: 'note', text: `ใช้ ${fmt2(b.used)} จาก ${fmt2(b.limit)} บาท` })));
  }
  return card;
}

// Choose a file, see what it holds, then confirm.
function importSection(money) {
  const out = el('div');
  out.setAttribute('role', 'status');
  const show = (...nodes) => {
    out.replaceChildren(...nodes);
    out.scrollIntoView({ block: 'nearest' });
  };

  async function onFile(file) {
    out.replaceChildren();
    if (file.size > MAX_CSV_BYTES) { show(el('div', { className: 'error', text: 'ไฟล์ใหญ่เกิน 5 MB' })); return; }
    let p;
    try { p = parseMeowjot(await file.text()); } catch { p = { error: 'เปิดไฟล์นี้ไม่ได้' }; }
    if (p.error) { show(el('div', { className: 'error', text: p.error })); return; }

    const sum = (kind) => p.rows.reduce((t, r) => t + (r.kind === kind ? Math.round(r.amount * 100) : 0), 0) / 100;
    const { replacedDays, identical } = importChanges(money, p);
    const line = (label, value) => el('div', { className: 'row' }, el('span', { text: label }), el('span', { text: value }));
    const card = el('div', { className: 'card' }, el('strong', { text: 'ข้อมูลในไฟล์' }),
      line('ช่วงวันที่', `${dateLabel(p.from)} – ${dateLabel(p.to)}`),
      line('จำนวนรายการ', `${p.count.toLocaleString('en-US')} รายการ`),
      line('รายรับ', `${fmt2(sum('income'))} บาท`),
      line('รายจ่าย', `${fmt2(sum('spending'))} บาท`),
      p.skipped > 0 ? line('ไม่นับ (เช่น รายการโอน)', `${p.skipped} รายการ`) : null);
    if (identical) {
      card.append(el('div', { className: 'note', text: 'ข้อมูลตรงกับที่มีอยู่แล้ว' }));
      show(card);
      return;
    }
    if (replacedDays > 0) card.append(el('div', { className: 'note', text: `แทนข้อมูลเดิม ${replacedDays} วันด้วยข้อมูลจากไฟล์นี้ ยอดไม่นับซ้ำ` }));
    const ok = el('button', { type: 'button', className: 'btn-primary', text: 'ยืนยัน' });
    const cancel = el('button', { type: 'button', className: 'btn', text: 'ยกเลิก' });
    ok.addEventListener('click', () => {
      const before = anchor;
      flash = 'นำเข้าแล้ว';
      anchor = null;
      // Compared with what is stored now: a sync may have brought data since the file was opened.
      if (store.addAll(packChanges(deriveMoney(store.events), p).map((data) => makeEvent('money', data)))) window.scrollTo(0, 0);
      else { flash = ''; anchor = before; }
    });
    cancel.addEventListener('click', () => out.replaceChildren());
    card.append(ok, cancel);
    show(card);
  }
  return [
    fileButton('นำเข้าไฟล์ Meowjot', CSV_TYPES, money.covered.size ? 'btn' : 'btn-primary', onFile),
    el('div', { className: 'note', text: 'แอปเก็บเฉพาะยอดรวมรายวันต่อหมวดและแท็ก ไม่เก็บชื่อผู้รับ โน้ต หรือธนาคาร' }),
    out,
  ];
}

export function renderMoney(root) {
  const day = cycleDayOf(deriveState(store.events).settings);
  const money = deriveMoney(store.events);
  const range = coveredRange(money);
  root.replaceChildren();
  const head = el('div', { className: 'money-head' }, el('h1', { text: 'เงิน' }));
  const saved = el('div', { className: 'saved', text: flash });
  saved.setAttribute('role', 'status');
  flash = '';
  root.append(head, moneyTabs('money'), saved);
  if (range) {
    const clamp = (d) => (d < range.first ? range.first : d > range.last ? range.last : d);
    const cycle = cycleFor(anchor === null ? range.last : clamp(anchor), day);
    head.append(cycleSwitcher(root, cycle, range, day));
    const s = summarizeCycle(money, cycle);
    const prev = summarizeCycle(money, shiftCycle(cycle, -1, day));
    root.append(totalsCard(s), spendingCard(s, statusLine(s, prev, cycle, range)));
    const budgets = budgetCard(s);
    if (budgets) root.append(budgets);
  } else {
    root.append(el('div', { className: 'card' }, el('strong', { text: 'ยังไม่มีข้อมูล' }),
      el('div', { text: 'ส่งออกรายการจากแอป Meowjot เป็นไฟล์ CSV แล้วเลือกไฟล์นั้นที่ปุ่มด้านล่าง นำเข้าซ้ำได้ ยอดไม่นับซ้ำ' })));
  }
  root.append(...importSection(money), el('p', { className: 'notice', text: NOTICE }));
}
