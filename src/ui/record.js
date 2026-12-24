// Record trades screen. Append-only: there is no delete; corrections are an opposite trade.
import { DEFAULTS } from '../core/plan.js';
import { deriveState, makeEvent } from '../core/events.js';
import { signedTradeAmount, confirmReady, isBeforeStart, preStartMessage } from '../core/portfolio.js';
import { tradeUnits, navOn } from '../core/units.js';
import { loadNavs } from '../storage/local.js';
import { store } from '../store.js';
import { el, fmt, parseNum, today, field, arrowIcon } from './dom.js';
import { makeItRain } from './rain.js';
import { investTabs } from './nav.js';

let flash = '';
const SHOWN = 20; // newest trades listed at first; the rest are one tap away

const fundName = (id) => {
  const f = DEFAULTS.funds.find((x) => x.id === id);
  return f ? f.name : String(id);
};

export function renderRecord(root) {
  const state = deriveState(store.events);
  root.replaceChildren();

  const fund = el('select');
  for (const f of DEFAULTS.funds) fund.append(el('option', { value: f.id, text: f.name }));
  const date = el('input', { type: 'date', value: today() });
  const side = el('select');
  side.append(el('option', { value: 'buy', text: 'ซื้อ' }), el('option', { value: 'sell', text: 'ขาย' }));
  const amount = el('input', { type: 'number', min: '0', step: 'any', placeholder: '3700' });
  const nav = el('input', { type: 'number', min: '0', step: 'any' });
  const units = el('input', { type: 'number', min: '0', step: 'any' });
  // Rarely needed, so kept closed: the app works the units out from the NAV of the trade date.
  const byHand = el('details', { className: 'by-hand' },
    el('summary', { text: 'ใส่ NAV/หน่วยเอง' }),
    el('div', { className: 'field-pair' }, field('NAV (ไม่บังคับ)', nav), field('จำนวนหน่วย (ไม่บังคับ)', units)));
  // What the app will count as units for this trade, before it is saved.
  const navs = loadNavs();
  const unitsNote = el('div', { className: 'note' });
  const showUnits = () => {
    const signed = signedTradeAmount(side.value, amount.value);
    const t = { fund: fund.value, date: date.value, amount: signed.amount, nav: parseNum(nav.value), units: parseNum(units.value) };
    const u = signed.amount === undefined || t.units !== null ? null : tradeUnits(t, navs);
    const hit = t.nav === null ? navOn(navs, t.fund, t.date) : null;
    unitsNote.textContent = u
      ? `ประมาณ ${Math.abs(u.units)} หน่วย${hit ? ` จาก NAV ${hit.value} ณ ${hit.date}` : ''}`
      : t.units !== null ? `ใช้ ${t.units} หน่วยตามที่กรอกเอง`
        : t.nav === null ? 'แอปจะคิดจำนวนหน่วยให้เอง เมื่อมี NAV ของวันที่ซื้อขาย' : '';
  };
  const err = el('div', { className: 'error' });
  err.hidden = true;
  err.setAttribute('role', 'alert');
  const saved = el('div', { className: 'saved', text: flash });
  flash = '';

  const confirmLine = el('div', { className: 'warn' });
  confirmLine.style.whiteSpace = 'pre-line';
  confirmLine.hidden = true;
  confirmLine.setAttribute('role', 'status');
  const SAVE_LABEL = 'บันทึกรายการ';
  const save = el('button', { type: 'button', className: 'btn-primary', text: SAVE_LABEL });
  let confirming = false;
  let shownAt = null;
  const resetConfirm = () => { confirming = false; shownAt = null; confirmLine.hidden = true; save.textContent = SAVE_LABEL; };
  for (const i of [fund, side, date, amount, nav, units]) {
    i.addEventListener('input', resetConfirm);
    i.addEventListener('change', resetConfirm);
    i.addEventListener('input', showUnits);
    i.addEventListener('change', showUnits);
  }
  showUnits();
  save.addEventListener('click', () => {
    const signed = signedTradeAmount(side.value, amount.value);
    const amt = signed.amount === undefined ? null : signed.amount;
    const navV = nav.value.trim() === '' ? undefined : parseNum(nav.value);
    const unitsV = units.value.trim() === '' ? undefined : parseNum(units.value);
    let msg = '';
    if (!date.value) msg = 'กรุณาเลือกวันที่';
    else if (amt === null) msg = signed.error;
    else if (navV === null || (navV !== undefined && navV <= 0)) msg = 'NAV ต้องเป็นตัวเลขมากกว่า 0 หรือเว้นว่าง';
    else if (unitsV === null || (unitsV !== undefined && unitsV <= 0)) msg = 'จำนวนหน่วยต้องเป็นตัวเลขมากกว่า 0 หรือเว้นว่าง';
    if (msg) {
      resetConfirm();
      if (navV === null || navV <= 0 || unitsV === null || unitsV <= 0) byHand.open = true; // never complain about a hidden field
      err.textContent = msg;
      err.hidden = false;
      return;
    }
    err.hidden = true;
    if (!confirming) {
      confirming = true;
      shownAt = Date.now();
      const startDate = state.settings && state.settings.startDate;
      const summary = `จะบันทึก: ${amt > 0 ? 'ซื้อ' : 'ขาย'} ${fundName(fund.value)} ${fmt(Math.abs(amt))} บาท`;
      confirmLine.textContent = isBeforeStart(date.value, startDate) ? `${summary}\n${preStartMessage(startDate)}` : summary;
      confirmLine.hidden = false;
      save.textContent = 'ยืนยัน';
      return;
    }
    if (!confirmReady(shownAt, Date.now())) return;
    const data = { fund: fund.value, date: date.value, amount: amt };
    if (navV !== undefined) data.nav = navV;
    if (unitsV !== undefined) data.units = unitsV;
    flash = 'บันทึกรายการแล้ว';
    if (!store.add(makeEvent('trade', data))) { flash = ''; return; }
    if (amt > 0) makeItRain(); // buys only; selling gets no celebration
  });

  root.append(
    el('h1', { text: 'บันทึกการซื้อ/ขาย' }), investTabs('record'),
    el('div', { className: 'card form-card' },
      field('กองทุน', fund),
      el('div', { className: 'field-pair' }, field('วันที่', date), field('ซื้อ / ขาย', side)),
      field('จำนวนเงิน (บาท) กรอกเป็นเลขบวก', amount),
      unitsNote, byHand),
    saved,
    // Errors and the confirm summary sit with the button so they are never off-screen behind the fixed bar.
    el('div', { className: 'save-bar' }, save, confirmLine, err),
    el('h2', { text: 'รายการที่บันทึกไว้' }),
  );

  const trades = state.trades
    .filter((t) => t && typeof t === 'object' && Number.isFinite(t.amount))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => String(b.t.date).localeCompare(String(a.t.date)) || b.i - a.i);
  if (trades.length === 0) {
    root.append(el('div', { className: 'note', text: 'ยังไม่มีรายการ' }));
  }
  const tradeCard = ({ t }) => {
    const cls = t.amount > 0 ? 'buy' : 'sell';
    const card = el('div', { className: 'card' },
      el('div', { className: 'row' },
        el('span', { text: `${t.date} ${fundName(t.fund)}` }),
        el('span', { className: `${cls} trade-side` }, arrowIcon(t.amount > 0 ? 'buy' : 'sell'), el('span', { text: `${t.amount > 0 ? 'ซื้อ' : 'ขาย'} ${fmt(Math.abs(t.amount))} บาท` }))),
    );
    const extra = [];
    if (Number.isFinite(t.nav)) extra.push(`NAV ${t.nav}`);
    if (Number.isFinite(t.units)) extra.push(`${t.units} หน่วย`);
    if (extra.length) card.append(el('div', { className: 'note', text: extra.join(' · ') }));
    return card;
  };
  root.append(...trades.slice(0, SHOWN).map(tradeCard));
  if (trades.length > SHOWN) {
    const more = el('button', { type: 'button', className: 'btn', text: `แสดงทั้งหมด ${trades.length} รายการ` });
    more.addEventListener('click', () => {
      const rest = trades.slice(SHOWN).map(tradeCard);
      more.replaceWith(...rest);
      rest[0].tabIndex = -1; // the button is gone: keep the reading position for keyboards and screen readers
      rest[0].focus({ preventScroll: true });
    });
    root.append(more);
  }
  root.append(el('p', {
    className: 'note',
    text: 'รายการลบไม่ได้ ถ้าบันทึกผิดให้บันทึกรายการตรงข้ามเพื่อแก้ไข',
  }));
}
