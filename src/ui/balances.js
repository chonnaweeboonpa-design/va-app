// Monthly balances form: the owner's accounts, plus fund values and the tracked debt filled in by the app.
// Everything is saved together as one snapshot of today. Account names go through textContent / .value only.
import { DEFAULTS } from '../core/plan.js';
import { makeEvent } from '../core/events.js';
import { deriveBalances, checkAccount, buildBalances, fundValues, withTotals } from '../core/networth.js';
import { deriveDebt } from '../core/debt.js';
import { dateLabel } from '../core/money.js';
import { daysBetween } from '../core/units.js';
import { loadNavs } from '../storage/local.js';
import { store } from '../store.js';
import { el, fmt, today, field } from './dom.js';
import { sayAtHome } from './home.js';
import { go } from './nav.js';

const KINDS = [['cash', 'เงินสด'], ['asset', 'ทรัพย์สินอื่น'], ['debt', 'หนี้อื่น']];
const OLD_NAV_DAYS = 7;

// Set while the form is open: shows fund values that a sync has just made available.
let onNavs = () => {};
export const balancesNavsArrived = () => onNavs();

const amountInput = (value) => el('input', { type: 'number', min: '0', step: 'any', inputMode: 'decimal', value });
// An unreadable number field reports an empty value; keep it an error rather than "blank".
const typed = (input) => (input.validity.badInput ? 'x' : input.value);

function check(text, checked) {
  const box = el('input', { type: 'checkbox', checked });
  return { box, label: el('label', { className: 'check' }, box, el('span', { text })) };
}

export function renderBalances(root) {
  const list = deriveBalances(store.events);
  const last = list[list.length - 1];
  const makeRow = (a) => ({ id: a.id, name: a.name, kind: a.kind, input: amountInput(String(a.amount)), reserve: a.kind === 'cash' ? check('นับเป็นเงินสำรอง', a.reserve === true) : null });
  let rows = last ? last.accounts.map(makeRow) : [];

  const groups = el('div');
  const auto = el('div');
  const addBox = el('div');
  const total = el('strong', { className: 'net-total' });
  const said = el('div', { className: 'note' });
  said.setAttribute('role', 'status');
  const err = el('div', { className: 'error' });
  err.hidden = true;
  err.setAttribute('role', 'alert');
  const showErr = (messages) => { err.replaceChildren(...messages.map((text) => el('div', { text }))); err.hidden = messages.length === 0; };

  // Value fields for funds the app cannot value, kept when the card is drawn again.
  const byHand = {};
  for (const f of DEFAULTS.funds) byHand[f.id] = amountInput('');
  let values = {};
  const debt = deriveDebt(store.events);

  const collect = () => buildBalances({
    date: today(),
    accounts: rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, amount: typed(r.input), reserve: !!r.reserve && r.reserve.box.checked })),
    funds: Object.fromEntries(DEFAULTS.funds.map((f) => [f.id, values[f.id].value ?? typed(byHand[f.id])])),
    debt: debt ? debt.remaining : 0,
  });

  function update() {
    showErr([]);
    const { data } = collect();
    total.textContent = data ? `${fmt(Math.round(withTotals(data).net) || 0)} บาท` : '-';
  }

  function drawGroups() {
    groups.replaceChildren();
    for (const [kind, title] of KINDS) {
      const mine = rows.filter((r) => r.kind === kind);
      if (!mine.length) continue;
      const card = el('div', { className: 'card' }, el('strong', { text: title }));
      if (kind === 'debt') card.append(el('div', { className: 'note', text: 'ไม่รวมก้อนที่ติดตามอยู่ในหน้าหนี้ แอปนับให้แล้ว' }));
      for (const r of mine) {
        const drop = el('button', { type: 'button', className: 'btn-ghost drop-btn', text: 'เอาออก' });
        drop.dataset.dirty = '1';
        drop.setAttribute('aria-label', `เอา ${r.name} ออก`);
        drop.addEventListener('click', () => {
          rows = rows.filter((x) => x !== r);
          said.textContent = `เอา ${r.name} ออกแล้ว มีผลเมื่อกดบันทึก เดือนเก่ายังอยู่`;
          drawGroups();
          drawAdd(rows.length === 0);
          update();
        });
        const line = field(r.name, r.input);
        line.classList.add('account-line');
        card.append(el('div', { className: 'account' }, line, el('div', { className: 'account-more' }, r.reserve ? r.reserve.label : el('span'), drop)));
      }
      groups.append(card);
    }
  }

  function drawAuto() {
    values = fundValues(store.events, loadNavs());
    const card = el('div', { className: 'card' }, el('strong', { text: 'กองทุนและหนี้' }), el('div', { className: 'note', text: 'แอปเติมให้จากหน้าลงทุนและหน้าหนี้' }));
    for (const f of DEFAULTS.funds) {
      const v = values[f.id];
      if (v.value === null) {
        const why = !v.nav ? 'เครื่องนี้ยังไม่มี NAV' : v.units === null ? 'ยังไม่รู้จำนวนหน่วยที่ถือ' : `มีรายการซื้อขาย ${v.missing} รายการที่ยังไม่รู้จำนวนหน่วย`;
        card.append(field(`${f.name} (บาท)`, byHand[f.id], el('div', { className: 'note', text: `${why} กรอกมูลค่าจาก Dime! หรือใส่ 0 ถ้าไม่มี` })));
        continue;
      }
      card.append(el('div', { className: 'row' }, el('span', { text: f.name }), el('span', { text: fmt(v.value) })));
      if (v.units > 0) {
        const old = daysBetween(v.nav.date, today()) > OLD_NAV_DAYS ? ` เก่ากว่า ${OLD_NAV_DAYS} วัน` : '';
        const waiting = v.pending > 0 ? ` มี ${v.pending} รายการที่ยังใช้ NAV ล่าสุดไปก่อน` : '';
        card.append(el('div', { className: 'note', text: `${v.units} หน่วย × NAV ${v.nav.value} ณ ${dateLabel(v.nav.date)}${old}${waiting}` }));
      }
    }
    if (debt) card.append(el('div', { className: 'row' }, el('span', { text: 'หนี้ที่ติดตามอยู่' }), el('span', { text: debt.remaining > 0 ? `-${fmt(debt.remaining)}` : '0' })));
    auto.replaceChildren(card);
  }

  // The open "add account" form, or null while only its button shows.
  let adding = null;
  function commitAdd() {
    const a = adding;
    const r = checkAccount({ id: crypto.randomUUID().slice(0, 8), name: a.name.value, kind: a.kind.value, amount: typed(a.amount), reserve: a.reserve.box.checked });
    if (r.error) { showErr([r.error]); return false; }
    rows.push(makeRow(r.account));
    said.textContent = `เพิ่ม ${r.account.name} แล้ว มีผลเมื่อกดบันทึก`;
    drawGroups();
    drawAdd(false);
    update();
    return true;
  }
  function drawAdd(open) {
    adding = null;
    if (!open) {
      const b = el('button', { type: 'button', className: 'btn', text: 'เพิ่มบัญชี' });
      b.dataset.dirty = '1';
      b.addEventListener('click', () => { drawAdd(true); adding.name.focus(); });
      addBox.replaceChildren(b);
      return;
    }
    const name = el('input', { type: 'text', maxLength: 30, autocomplete: 'off', placeholder: 'เช่น บัญชีออม' });
    const kind = el('select', {}, ...KINDS.map(([value, text]) => el('option', { value, text })));
    const amount = amountInput('');
    const reserve = check('นับเป็นเงินสำรอง', false);
    kind.addEventListener('change', () => { reserve.label.hidden = kind.value !== 'cash'; });
    adding = { name, kind, amount, reserve };
    const ok = el('button', { type: 'button', className: 'btn', text: 'เพิ่มบัญชีนี้' });
    ok.dataset.dirty = '1';
    ok.addEventListener('click', commitAdd);
    const cancel = el('button', { type: 'button', className: 'btn-ghost', text: 'ยกเลิก' });
    cancel.addEventListener('click', () => { showErr([]); drawAdd(false); });
    addBox.replaceChildren(el('div', { className: 'card form-card' }, el('strong', { text: 'เพิ่มบัญชี' }),
      field('ชื่อเล่น (ไม่ต้องใส่เลขบัญชี)', name), field('ประเภท', kind), field('ยอดวันนี้ (บาท)', amount), reserve.label,
      ok, rows.length ? cancel : null));
  }

  const save = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกยอดเดือนนี้' });
  save.addEventListener('click', () => {
    // A filled-in account that was not added yet belongs to what is being saved.
    if (adding && (adding.name.value.trim() || typed(adding.amount)) && !commitAdd()) return;
    const { errors, data } = collect();
    if (errors.length) { showErr(errors); return; }
    if (!store.add(makeEvent('balances', data))) return;
    sayAtHome('บันทึกยอดเดือนนี้แล้ว');
    go('home');
  });

  onNavs = () => {
    if (!auto.isConnected || auto.contains(document.activeElement)) return;
    drawAuto();
    const { data } = collect();
    if (data) update();
  };

  drawGroups();
  drawAuto();
  drawAdd(rows.length === 0);
  const back = el('button', { type: 'button', className: 'btn-ghost back-btn', text: '‹ หน้าแรก' });
  back.addEventListener('click', () => go('home'));
  root.replaceChildren(back, el('h1', { text: 'อัปเดตยอดบัญชี' }),
    el('div', { className: 'note', text: last ? `ใส่ยอดที่เห็นในแอปธนาคารวันนี้ เติมยอดของ ${dateLabel(last.date)} ไว้ให้แล้ว` : 'ใส่ยอดที่เห็นในแอปธนาคารวันนี้ ทำเดือนละครั้งก็พอ' }),
    groups, said, addBox, auto,
    el('div', { className: 'card' }, el('div', { className: 'row' }, el('span', { text: 'รวมสุทธิ' }), total)),
    el('div', { className: 'save-bar' }, err, save));
  for (const type of ['input', 'change']) for (const box of [groups, auto]) box.addEventListener(type, update);
  update();
}
