// Check-in screen. All user-entered values are written via textContent / .value, never innerHTML.
import { DEFAULTS, computeMonth, MODES as KNOWN_MODES, MODE_LABELS } from '../core/plan.js';
import { buildStatus, weightText } from '../core/buildview.js';
import { deriveState, makeEvent } from '../core/events.js';
import { stepsFor, startMonthOf, defaultMode } from '../core/steps.js';
import { checkinEventFor, nextCheckinEventAfter, tradedSince, tradesAfter } from '../core/portfolio.js';
import { planSettingsFrom } from '../core/settings.js';
import { deriveMoney, cycleDayOf, cycleLabel, suggestAvailable } from '../core/money.js';
import { derivePlan, monthlyDebt, planAvailable } from '../core/moneyplan.js';
import { deriveDebt } from '../core/debt.js';
import { heldUnits, latestNav, unitValue, daysBetween } from '../core/units.js';
import { loadNavs } from '../storage/local.js';
import { store } from '../store.js';
import { field, arrowIcon, fmt2 } from './dom.js';
import { mascot } from './mascot.js';
import { investTabs } from './nav.js';

// Button order; labels come from the shared MODE_LABELS (single source of truth).
const MODE_ORDER = ['pause', 'minimum', 'build', 'full'];
const MODES = MODE_ORDER.filter((id) => KNOWN_MODES.includes(id)).map((id) => [id, MODE_LABELS[id]]);
const RESAVE_NOTE = 'บันทึกเช็กอินใหม่จะถือว่ารายการซื้อขายที่บันทึกไว้แล้วทั้งหมดเกิดก่อนค่านี้ — ถ้าซื้อ/ขายไปแล้ว ให้กรอกมูลค่าหลังทำรายการ';
const RESAVE_UNITS_NOTE = 'บันทึกเช็กอินใหม่จะถือว่ารายการซื้อขายที่บันทึกไว้แล้วทั้งหมดเกิดก่อนค่านี้ — ถ้าซื้อ/ขายไปแล้ว ให้กรอกจำนวนหน่วยหลังทำรายการ หรือกดปุ่มใช้หน่วยล่าสุด';
const ENTRY_WAYS = [['units', 'คิดให้อัตโนมัติ'], ['value', 'กรอกมูลค่าเอง']];
const OLD_NAV_DAYS = 7;
const NOTICE = 'เครื่องมือคำนวณตามกฎที่คุณตั้งเอง ไม่ใช่คำแนะนำการลงทุน';
const fmt = (n) => Math.round(n).toLocaleString('en-US');

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  const { className, text, ...rest } = props;
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  Object.assign(node, rest);
  for (const c of children) if (c) node.append(c);
  return node;
}

// Blank / non-numeric -> null so computeMonth rejects it with a Thai message.
function parseNum(s) {
  const t = String(s).trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function today() {
  const d = new Date();
  return `${currentMonth()}-${String(d.getDate()).padStart(2, '0')}`;
}

function renderSetup(root) {
  root.replaceChildren();
  const inputs = {};
  const err = el('div', { className: 'error' });
  err.hidden = true;
  const date = el('input', { type: 'date', value: today() });
  const form = el('div', { className: 'card form-card' }, field('วันที่เริ่มแผน', date));
  root.append(el('h1', { text: 'ตั้งค่าครั้งแรก' }), investTabs('checkin'), form);
  for (const f of DEFAULTS.funds) {
    inputs[f.id] = el('input', { type: 'number', min: '0', step: 'any', value: String(f.start) });
    form.append(field(`มูลค่าเริ่มต้น ${f.name} (บาท)`, inputs[f.id]));
  }
  const save = el('button', { type: 'button', text: 'บันทึกการตั้งค่า' });
  save.addEventListener('click', () => {
    const startValues = {};
    for (const f of DEFAULTS.funds) startValues[f.id] = parseNum(inputs[f.id].value);
    const bad = !date.value || Object.values(startValues).some((v) => v === null || v < 0);
    if (bad) {
      err.textContent = 'กรุณากรอกวันที่และมูลค่าเริ่มต้นเป็นตัวเลขตั้งแต่ 0 ขึ้นไป';
      err.hidden = false;
      return;
    }
    store.add(makeEvent('settings', { startDate: date.value, startValues }));
  });
  root.append(err, save, el('p', { className: 'notice', text: NOTICE }));
}

function fundCard(fund, r, minOrder, since) {
  const card = el('div', { className: 'card fund-card' });
  card.append(
    el('strong', { text: fund.name }),
    el('div', { className: 'fund-meta' },
      el('div', { className: 'meta' }, el('span', { className: 'meta-label', text: 'เป้าหมาย' }), el('span', { className: 'meta-val', text: `${fmt(r.target)} บาท` })),
      el('div', { className: 'meta' }, el('span', { className: 'meta-label', text: 'มูลค่าปัจจุบัน' }), el('span', { className: 'meta-val', text: `${fmt(r.actual)} บาท` }))),
  );
  let label = 'ไม่ต้องทำ';
  let cls = 'action';
  let dir = 'none';
  if (r.amount > 0 && r.action === 'buy') {
    label = `ซื้อ ${fmt(r.amount)} บาท`;
    cls += ' buy';
    dir = 'buy';
  } else if (r.amount > 0 && r.action === 'sell') {
    label = `ขาย ${fmt(r.amount)} บาท`;
    cls += ' sell';
    dir = 'sell';
  }
  card.append(el('div', { className: cls }, arrowIcon(dir), el('span', { text: label })));
  if (r.note) card.append(el('div', { className: 'note', text: r.note }));
  if (r.action === 'buy' && r.amount > 0 && r.amount < minOrder) {
    card.append(el('div', { className: 'note', text: 'ต่ำกว่าขั้นต่ำการซื้อ ตรวจกับ Dime!' }));
  }
  if (since) {
    if (since.bought > 0) card.append(el('div', { className: 'saved', text: `บันทึกการซื้อไปแล้ว ${fmt(since.bought)} บาท` }));
    if (since.sold > 0) card.append(el('div', { className: 'saved', text: `บันทึกการขายไปแล้ว ${fmt(since.sold)} บาท` }));
  }
  return card;
}

function buildCard(result, funds) {
  const s = buildStatus(result.build, funds);
  const card = el('div', { className: 'card build-status' }, el('strong', { text: s.headline }), el('div', { text: s.nowLine }));
  if (s.doneMessage) card.append(el('div', { className: 'saved', text: s.doneMessage }));
  if (s.unusedLine) card.append(el('div', { className: 'note', text: s.unusedLine }));
  return card;
}

function gapBar(result, funds) {
  const [a, b] = funds;
  const va = result.funds[a.id].actual;
  const vb = result.funds[b.id].actual;
  const total = va + vb;
  const [wa, wb] = [a, b].map((f) => Math.round((f.weight / (a.weight + b.weight)) * 100));
  const box = el('div', { className: 'card' }, el('strong', { text: `สัดส่วนจริง เทียบ ${weightText(funds)}` }));
  if (total <= 0) {
    box.append(el('div', { className: 'note', text: 'ยังไม่มีมูลค่า' }));
  } else {
    const pa = (va / total) * 100;
    const sa = el('span', { className: 'a' });
    const sb = el('span', { className: 'b' });
    sa.style.width = `${pa}%`;
    sb.style.width = `${100 - pa}%`;
    box.append(
      el('div', { className: 'bar' }, sa, sb),
      el('div', { className: 'bar-label' },
        el('span', { text: `${a.id} ${pa.toFixed(1)}% (เป้า ${wa}%)` }),
        el('span', { text: `${b.id} ${(100 - pa).toFixed(1)}% (เป้า ${wb}%)` })),
    );
  }
  box.append(el('div', { className: 'note', text: 'ข้อมูลเท่านั้น ไม่ได้แนะนำให้ปรับ' }));
  return box;
}

function netTextOf(net) {
  return net > 0
    ? `ต้องเตรียมเงิน ${fmt(net)} บาท`
    : net < 0 ? `ได้เงินคืนจากการขาย ${fmt(-net)} บาท` : 'ไม่ต้องเตรียมเงิน';
}

// Summary card: only numbers the screen already computes (net, per-fund amounts, available).
function renderSummary(box, result, modeId, monthText, availableNum) {
  box.replaceChildren();
  if (result.errors.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  let buy = 0;
  let sell = 0;
  for (const f of DEFAULTS.funds) {
    const r = result.funds[f.id];
    if (r.action === 'buy') buy += r.amount;
    else if (r.action === 'sell') sell += r.amount;
  }
  const item = (label, value, dir) => el('div', { className: 'meta' },
    el('span', { className: 'meta-label', text: label }),
    el('span', { className: `meta-val ${dir || ''}` }, ...(dir ? [arrowIcon(dir)] : []), el('span', { text: value })));
  box.append(
    el('div', { className: 'summary-head' }, el('span', { text: monthText }), el('span', { className: 'chip', text: MODE_LABELS[modeId] || modeId })),
    el('strong', { className: 'summary-main', text: netTextOf(result.net) }),
    el('div', { className: 'fund-meta summary-grid' },
      item('ซื้อรวม', `${fmt(buy)} บาท`, buy > 0 ? 'buy' : 'none'),
      item('ขายรวม', `${fmt(sell)} บาท`, sell > 0 ? 'sell' : 'none'),
      item('เงินที่ใช้ได้', availableNum === null ? '-' : `${fmt(availableNum)} บาท`)),
  );
}

function renderResult(out, result, minOrder, since, funds) {
  out.replaceChildren();
  if (result.errors.length) {
    for (const m of result.errors) out.append(el('div', { className: 'error', text: m }));
    return;
  }
  if (result.build) out.append(buildCard(result, funds));
  for (const f of DEFAULTS.funds) out.append(fundCard(f, result.funds[f.id], minOrder, since ? since[f.id] : null));
  if (result.shortfall > 0) {
    out.append(el('div', {
      className: 'warn',
      text: `เงินที่ใช้ได้ไม่พอ ขาดอีก ${fmt(result.shortfall)} บาท จึงลดยอดซื้อลงตามสัดส่วน`,
    }));
  }
  out.append(gapBar(result, funds));
}

// Set while the check-in form is open: puts newly synced NAV into fields the owner has left blank.
let fillBlankNavs = () => {};
export const navsArrived = () => fillBlankNavs();

export function renderCheckin(root) {
  fillBlankNavs = () => {};
  const state = deriveState(store.events);
  if (!state.settings.startValues) {
    renderSetup(root);
    return;
  }
  const settings = planSettingsFrom(state.settings);
  root.replaceChildren();

  let mode = defaultMode(state.checkins);
  const month = el('input', { type: 'month', value: currentMonth() });
  const available = el('input', { type: 'number', min: '0', max: String(DEFAULTS.maxAvailable), step: 'any', value: String(DEFAULTS.defaultAvailable) });
  const actualInputs = {};
  for (const f of DEFAULTS.funds) actualInputs[f.id] = el('input', { type: 'number', min: '0', step: 'any', value: '' });
  // How each fund's current value is entered: units x NAV (default) or typed directly.
  let entry = 'units';
  let navs = loadNavs();
  let held = heldUnits(store.events, navs);
  const unitForms = {};
  for (const f of DEFAULTS.funds) {
    unitForms[f.id] = {
      units: el('input', { type: 'number', min: '0', step: 'any' }),
      nav: el('input', { type: 'number', min: '0', step: 'any' }),
      counted: false, // the units shown are the app's own count: not typed, not from a saved check-in
      navDate: null, // date of a prefilled NAV; null once typed by hand
      total: el('strong'),
      line: el('div', { className: 'note' }),
      byHand: el('details', { className: 'by-hand' }),
      est: el('div', { className: 'note' }),
      warn: el('div', { className: 'warn' }),
    };
  }
  const out = el('div');
  const saveBtn = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกเช็กอิน' });
  const summary = el('div', { className: 'card summary-card' });
  summary.hidden = true;
  const savedMsg = el('div', { className: 'saved' });
  const resaveNote = el('div', { className: 'warn' });
  resaveNote.hidden = true;
  const modeBtns = {};
  const modeBox = el('div', { className: 'modes segmented' });

  function compute() {
    const actual = {};
    const missing = [];
    for (const f of DEFAULTS.funds) {
      const u = unitForms[f.id];
      actual[f.id] = entry === 'units'
        ? unitValue(parseNum(u.units.value), parseNum(u.nav.value))
        : parseNum(actualInputs[f.id].value);
      if (entry === 'units' && actual[f.id] === null) missing.push(`กรุณากรอกจำนวนหน่วยและ NAV ของ ${f.name}`);
    }
    const input = {
      mode,
      available: parseNum(available.value),
      steps: stepsFor(state.checkins, month.value, mode, startMonthOf(state.settings)),
      actual,
    };
    let result = { errors: ['กรุณาเลือกเดือน'] };
    if (month.value) result = missing.length ? { errors: missing } : computeMonth(input, settings);
    return { input, result };
  }

  // Value line and warnings under one fund's units and NAV.
  function showUnitForm(f) {
    const u = unitForms[f.id];
    const h = held[f.id];
    const value = unitValue(parseNum(u.units.value), parseNum(u.nav.value));
    u.total.textContent = value === null ? '-' : `${fmt2(value)} บาท`;
    u.line.textContent = value === null
      ? 'ยังคิดมูลค่าให้ไม่ได้ กรอกช่องที่ว่างด้านล่าง (จำนวนหน่วยดูได้ในแอป Dime!)'
      : `${parseNum(u.units.value)} หน่วย${u.nav.value.trim() ? ` × NAV ${u.nav.value.trim()}` : ''}${u.navDate ? ` ณ ${u.navDate}` : ''}`;
    if (value === null || (u.counted && h.missing > 0)) u.byHand.open = true; // never leave a needed field hidden
    const warns = [];
    if (u.counted && h.missing > 0) warns.push(`มีรายการซื้อขาย ${h.missing} รายการที่ยังไม่รู้จำนวนหน่วย จึงยังไม่รวมในช่องนี้ ตรวจกับ Dime! แล้วแก้ให้ตรง`);
    const est = [];
    if (u.counted) {
      const parts = [];
      if (h.from === 'checkin') parts.push('เช็กอินครั้งก่อน');
      else if (h.startEstimated) parts.push('มูลค่าเริ่มต้น');
      if (h.trades) parts.push(`รายการซื้อขาย ${h.trades} รายการ`);
      const check = h.from === 'start' ? ' ครั้งแรกให้เทียบจำนวนหน่วยกับ Dime!' : h.estimated > 0 ? ' อาจต่างจาก Dime! เล็กน้อย' : '';
      est.push(`${parts.length ? `คิดจาก${parts.join(' และ')}` : 'ยังไม่มีรายการซื้อขายที่บันทึกไว้'}${check}`);
      if (h.pending > 0) est.push(`${h.pending} รายการยังไม่มี NAV ของวันนั้น จึงใช้ NAV ล่าสุดไปก่อน แล้วแอปจะคิดใหม่ให้เอง`);
    }
    u.est.textContent = est.join('\n');
    u.est.hidden = est.length === 0;
    if (u.navDate && month.value === currentMonth() && daysBetween(u.navDate, today()) > OLD_NAV_DAYS) warns.push(`NAV นี้เก่ากว่า ${OLD_NAV_DAYS} วัน ตรวจราคาล่าสุดก่อนใช้`);
    u.warn.textContent = warns.join('\n');
    u.warn.hidden = warns.length === 0;
  }

  fillBlankNavs = () => {
    if (!out.isConnected) return;
    navs = loadNavs();
    held = heldUnits(store.events, navs);
    const isLatest = nextCheckinEventAfter(store.events, month.value) === null;
    for (const f of DEFAULTS.funds) {
      const u = unitForms[f.id];
      const n = month.value === currentMonth() ? latestNav(navs, f.id) : null;
      if (u.units.value === '' && document.activeElement !== u.units) u.counted = isLatest && held[f.id].units !== null;
      if (u.counted) u.units.value = String(held[f.id].units);
      if (n && u.nav.value === '' && document.activeElement !== u.nav) {
        u.nav.value = String(n.value);
        u.navDate = n.date;
      }
      if (u.counted && !u.byHand.contains(document.activeElement)) u.byHand.open = false;
    }
    const said = savedMsg.textContent; // update() clears it
    update();
    savedMsg.textContent = said;
  };

  // Units held now, and the feed's NAV when the current month is open.
  function fillLatest() {
    entry = 'units';
    // The count is today's, so it does not fit a month that has a later check-in.
    const isLatest = nextCheckinEventAfter(store.events, month.value) === null;
    for (const f of DEFAULTS.funds) {
      const u = unitForms[f.id];
      const n = month.value === currentMonth() ? latestNav(navs, f.id) : null;
      u.counted = isLatest && held[f.id].units !== null;
      u.units.value = u.counted ? String(held[f.id].units) : '';
      u.nav.value = n ? String(n.value) : '';
      u.navDate = n ? n.date : null;
      u.byHand.open = false;
    }
  }

  function update() {
    for (const [id, btn] of Object.entries(entryBtns)) {
      btn.classList.toggle('active', id === entry);
      btn.setAttribute('aria-pressed', String(id === entry));
    }
    noNavs.hidden = DEFAULTS.funds.some((f) => latestNav(navs, f.id));
    unitsBox.hidden = entry !== 'units';
    valueBox.hidden = entry !== 'value';
    for (const f of DEFAULTS.funds) showUnitForm(f);
    for (const [id, btn] of Object.entries(modeBtns)) {
      btn.classList.toggle('active', id === mode);
      btn.setAttribute('aria-pressed', String(id === mode));
    }
    const { result } = compute();
    renderSummary(summary, result, mode, month.value, parseNum(available.value));
    // Trades recorded since this month's saved check-in (same ts cut-off as the P/L).
    const ce = month.value ? checkinEventFor(store.events, month.value) : null;
    const next = ce ? nextCheckinEventAfter(store.events, month.value) : null;
    const until = next ? next.ts : Infinity;
    renderResult(out, result, settings.minOrder, ce ? tradedSince(store.events, ce.ts, until) : null, settings.funds);
    const traded = !!ce && tradesAfter(store.events, ce.ts, until).length > 0;
    resaveNote.textContent = entry === 'units' ? RESAVE_UNITS_NOTE : RESAVE_NOTE;
    resaveNote.hidden = !traded;
    // Units held now belong to the latest month only.
    useHeld.hidden = !(traded && !next && DEFAULTS.funds.some((f) => held[f.id].units !== null));
    saveBtn.disabled = result.errors.length > 0;
    savedMsg.textContent = '';
  }

  function prefill() {
    fillLatest();
    const c = state.checkins[month.value];
    if (!c) return;
    if (KNOWN_MODES.includes(c.mode)) mode = c.mode;
    available.value = Number.isFinite(c.available) ? String(c.available) : '';
    const act = c.actual && typeof c.actual === 'object' ? c.actual : {};
    for (const f of DEFAULTS.funds) {
      actualInputs[f.id].value = Number.isFinite(act[f.id]) ? String(act[f.id]) : '';
    }
    // A check-in saved with units shows exactly what was saved; one saved as plain values stays that way.
    const saved = DEFAULTS.funds.every((f) => c.units && Number.isFinite(c.units[f.id]));
    entry = saved ? 'units' : 'value';
    if (!saved) return;
    for (const f of DEFAULTS.funds) {
      const n = (c.nav && c.nav[f.id]) || {};
      unitForms[f.id].counted = false;
      unitForms[f.id].units.value = String(c.units[f.id]);
      unitForms[f.id].nav.value = Number.isFinite(n.value) ? String(n.value) : '';
      unitForms[f.id].navDate = typeof n.date === 'string' ? n.date : null;
    }
  }

  for (const [id, label] of MODES) {
    const b = el('button', { type: 'button', text: label });
    b.addEventListener('click', () => { mode = id; update(); });
    modeBtns[id] = b;
    modeBox.append(b);
  }
  const entryBtns = {};
  const entryBox = el('div', { className: 'segmented' });
  for (const [id, label] of ENTRY_WAYS) {
    const b = el('button', { type: 'button', text: label });
    b.addEventListener('click', () => { entry = id; update(); });
    entryBtns[id] = b;
    entryBox.append(b);
  }
  const noNavs = el('div', { className: 'note', text: 'เครื่องนี้ยังไม่ได้รับ NAV อัตโนมัติ กด "เชื่อม GitHub" ด้านบนให้ขึ้น "ซิงค์แล้ว" แล้วแอปจะเติมให้ หรือกรอก NAV เองได้' });
  const unitsBox = el('div', {}, noNavs);
  const valueBox = el('div');
  const useHeld = el('button', { type: 'button', className: 'btn', text: 'ใช้หน่วยล่าสุด (รวมที่ซื้อขายแล้ว)' });
  useHeld.dataset.dirty = '1';
  useHeld.addEventListener('click', () => { fillLatest(); update(); });
  for (const f of DEFAULTS.funds) {
    const u = unitForms[f.id];
    u.warn.style.whiteSpace = 'pre-line';
    u.est.style.whiteSpace = 'pre-line';
    u.byHand.append(el('summary', { text: 'แก้หน่วย/NAV' }),
      el('div', { className: 'field-pair' }, field('จำนวนหน่วย', u.units), field('NAV (บาท)', u.nav)));
    u.units.addEventListener('input', () => { u.counted = false; update(); });
    u.nav.addEventListener('input', () => { u.navDate = null; update(); });
    unitsBox.append(el('div', { className: 'field unit-fund' },
      el('div', { className: 'row' }, el('strong', { text: f.name }), u.total),
      u.line, u.est, u.warn, u.byHand));
    valueBox.append(field(`มูลค่าปัจจุบัน ${f.name} (บาท)`, actualInputs[f.id]));
  }
  month.addEventListener('change', () => { prefill(); update(); });
  available.addEventListener('input', update);
  for (const i of Object.values(actualInputs)) i.addEventListener('input', update);

  saveBtn.addEventListener('click', () => {
    const { input, result } = compute();
    if (result.errors.length) return;
    const data = { month: month.value, mode: input.mode, available: input.available, actual: input.actual };
    if (entry === 'units') {
      data.units = {};
      data.nav = {};
      const pending = DEFAULTS.funds.filter((f) => unitForms[f.id].counted && held[f.id].pending + held[f.id].missing > 0).map((f) => f.id);
      if (pending.length) data.pending = pending;
      for (const f of DEFAULTS.funds) {
        const u = unitForms[f.id];
        const nav = parseNum(u.nav.value);
        data.units[f.id] = parseNum(u.units.value);
        if (nav !== null) data.nav[f.id] = u.navDate ? { value: nav, date: u.navDate } : { value: nav };
      }
    }
    store.add(makeEvent('checkin', data));
  });

  const modeLabel = el('span', { className: 'field-label', text: 'โหมด' });
  modeLabel.id = 'mode-label';
  const modeGroup = el('div', { className: 'field' }, modeLabel, modeBox);
  modeGroup.setAttribute('role', 'group');
  modeGroup.setAttribute('aria-labelledby', 'mode-label');
  // Offers what the money plan leaves and what the last finished cycle left over. They only fill the field;
  // the owner still edits and saves.
  const offers = el('div');
  const offer = (amount, text) => {
    const b = el('button', { type: 'button', className: 'btn', text: `${text} (${fmt(amount)} บาท)` });
    b.dataset.dirty = '1';
    b.addEventListener('click', () => { available.value = String(amount); update(); });
    offers.append(b);
  };
  const planned = planAvailable(derivePlan(store.events), monthlyDebt(deriveDebt(store.events)), DEFAULTS.maxAvailable);
  if (planned) offer(planned, 'ใช้ยอดตามแผนเงิน');
  const left = suggestAvailable(deriveMoney(store.events), cycleDayOf(state.settings), DEFAULTS.maxAvailable);
  if (left) offer(left.amount, `ใช้ยอดคงเหลือรอบ ${cycleLabel(left.cycle)}`);
  const form = el('div', { className: 'card form-card' },
    field('เดือน', month),
    modeGroup,
    field(`เงินที่ใช้ได้เดือนนี้ (สูงสุด ${fmt(DEFAULTS.maxAvailable)} บาท)`, available, offers),
  );
  const entryLabel = el('span', { className: 'field-label', text: 'มูลค่าปัจจุบันของกองทุน' });
  entryLabel.id = 'entry-label';
  const entryGroup = el('div', { className: 'field' }, entryLabel, entryBox);
  entryGroup.setAttribute('role', 'group');
  entryGroup.setAttribute('aria-labelledby', 'entry-label');
  form.append(entryGroup, unitsBox, valueBox);
  root.append(
    el('h1', { text: 'เช็กอินประจำเดือน' }), investTabs('checkin'),
    mascot(),
    summary,
    form,
    el('h2', { text: 'ผลคำนวณ' }), out, resaveNote, useHeld, savedMsg,
    el('p', { className: 'notice', text: NOTICE }),
    el('div', { className: 'save-bar' }, saveBtn),
  );

  prefill();
  update();
  if (state.checkins[month.value]) savedMsg.textContent = 'บันทึกเช็กอินของเดือนนี้แล้ว';
}
