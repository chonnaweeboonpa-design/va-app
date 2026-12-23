// Settings screen: editable rules, start values, export. User values go through textContent / .value only.
// GitHub owner/repo/token live in the header panel (index.html); the token is never read or shown here.
import { DEFAULTS } from '../core/plan.js';
import { deriveState, makeEvent } from '../core/events.js';
import { planSettingsFrom, validateSettingsInput } from '../core/settings.js';
import { buildJsonExport, buildTradesCsv } from '../core/export.js';
import { parseBackup, countNew } from '../core/import.js';
import { latestCheckinStart } from '../core/buildview.js';
import { cycleDayOf } from '../core/money.js';
import { store } from '../store.js';
import { el, today, field, download, fileButton } from './dom.js';

const NOTICE = 'เครื่องมือคำนวณตามกฎที่คุณตั้งเอง ไม่ใช่คำแนะนำการลงทุน';
let flash = '';
let importFlash = '';
const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

// Import card: choose a file, see what is new, then confirm. Merging never deletes or replaces anything.
function importSection() {
  const out = el('div');
  out.setAttribute('role', 'status');
  if (importFlash) out.append(el('div', { className: 'saved', text: importFlash }));
  importFlash = '';
  const showError = (text) => out.replaceChildren(el('div', { className: 'error', text }));

  async function onFile(file) {
    out.replaceChildren();
    if (file.size > MAX_BACKUP_BYTES) { showError('ไฟล์ใหญ่เกิน 10 MB'); return; }
    let r;
    try { r = parseBackup(await file.text()); } catch { r = { error: 'เปิดไฟล์นี้ไม่ได้' }; }
    if (r.error) { showError(r.error); return; }
    const fresh = countNew(store.events, r.events);
    const skipped = r.skipped > 0 ? `ข้าม ${r.skipped} รายการที่อ่านไม่ได้` : '';
    if (fresh === 0) {
      out.replaceChildren(el('div', { className: 'card' }, el('div', { text: 'ข้อมูลในไฟล์มีอยู่ครบแล้ว' }),
        skipped ? el('div', { className: 'note', text: skipped }) : null));
      return;
    }
    const ok = el('button', { type: 'button', className: 'btn-primary', text: 'ยืนยันนำเข้า' });
    const cancel = el('button', { type: 'button', className: 'btn', text: 'ยกเลิก' });
    ok.addEventListener('click', () => {
      importFlash = `นำเข้าแล้ว ${fresh} รายการ`;
      if (!store.merge(r.events)) importFlash = '';
    });
    cancel.addEventListener('click', () => out.replaceChildren());
    out.replaceChildren(el('div', { className: 'card' },
      el('div', { text: `พบรายการใหม่ ${fresh} รายการ จากทั้งหมด ${r.events.length}` }),
      skipped ? el('div', { className: 'note', text: skipped }) : null,
      el('div', { className: 'note', text: 'ข้อมูลที่มีอยู่จะไม่ถูกลบหรือทับ' }), ok, cancel));
  }
  return [
    el('h2', { text: 'นำเข้าข้อมูล' }),
    fileButton('นำเข้าไฟล์สำรอง (JSON)', '.json,application/json', 'btn', onFile),
    out,
  ];
}

export function renderSettings(root) {
  const state = deriveState(store.events);
  const cur = planSettingsFrom(state.settings);
  const hasCheckins = Object.keys(state.checkins).length > 0;
  const hadStart = !!state.settings.startValues;
  const curDate = typeof state.settings.startDate === 'string' ? state.settings.startDate : today();
  root.replaceChildren();

  const minOrder = el('input', { type: 'number', min: '0', step: 'any', value: String(cur.minOrder) });
  const minimumAmount = el('input', { type: 'number', min: '0', step: 'any', value: String(cur.minimumAmount) });
  const cycleDay = el('input', { type: 'number', min: '1', max: '28', step: '1', value: String(cycleDayOf(state.settings)) });
  const startDate = el('input', { type: 'date', value: curDate });
  const startInputs = {};
  for (const f of cur.funds) startInputs[f.id] = el('input', { type: 'number', min: '0', step: 'any', value: String(f.start) });

  const err = el('div', { className: 'error' });
  err.hidden = true;
  const warn = el('div', { className: 'warn' });
  warn.hidden = true;
  const saved = el('div', { className: 'saved', text: flash });
  flash = '';
  const save = el('button', { type: 'button', className: 'btn-primary', text: 'บันทึกการตั้งค่า' });
  const confirm = el('button', { type: 'button', className: 'btn-danger', text: 'ยืนยัน' });
  confirm.hidden = true;

  function collect() {
    const startValues = {};
    for (const f of DEFAULTS.funds) startValues[f.id] = startInputs[f.id].value;
    return validateSettingsInput({
      minOrder: minOrder.value,
      minimumAmount: minimumAmount.value,
      cycleDay: cycleDay.value,
      startDate: startDate.value,
      startValues,
    });
  }

  function commit(data) {
    flash = 'บันทึกการตั้งค่าแล้ว';
    if (!store.add(makeEvent('settings', data))) flash = '';
  }

  function startChanged(data) {
    if (!hadStart) return false;
    if (data.startDate !== curDate) return true;
    return cur.funds.some((f) => data.startValues[f.id] !== f.start);
  }

  // Any further edit cancels a pending confirmation.
  function resetConfirm() {
    warn.hidden = true;
    confirm.hidden = true;
  }
  for (const i of [minOrder, minimumAmount, cycleDay, startDate, ...Object.values(startInputs)]) i.addEventListener('input', resetConfirm);

  save.addEventListener('click', () => {
    saved.textContent = '';
    const { errors, data } = collect();
    if (errors.length) {
      err.replaceChildren(...errors.map((m) => el('div', { text: m })));
      err.hidden = false;
      resetConfirm();
      return;
    }
    err.hidden = true;
    if (hasCheckins && startChanged(data)) {
      warn.textContent = 'คุณเปลี่ยนมูลค่าเริ่มต้นหรือวันที่เริ่มแผน ทั้งที่มีเช็กอินแล้ว เป้าหมายทั้งเส้นจะถูกคำนวณใหม่จากค่าใหม่ ยอดซื้อ/ขายที่แนะนำของเดือนที่ผ่านมาอาจเปลี่ยนไป กด "ยืนยัน" เพื่อบันทึก';
      warn.hidden = false;
      confirm.hidden = false;
      return;
    }
    commit(data);
  });
  confirm.addEventListener('click', () => {
    const { errors, data } = collect();
    if (errors.length) {
      err.replaceChildren(...errors.map((m) => el('div', { text: m })));
      err.hidden = false;
      resetConfirm();
      return;
    }
    commit(data);
  });

  // Convenience only: fills the form from the latest check-in. It never saves; the owner still presses save (+ confirm).
  const prefillStart = latestCheckinStart(state.checkins, today());
  const prefillBtn = el('button', { type: 'button', className: 'btn', text: 'ใช้มูลค่าเช็กอินล่าสุดเป็นจุดเริ่มต้นใหม่' });
  prefillBtn.dataset.dirty = '1'; // app.js treats a real click here like typing, so a sync never wipes the prefill
  prefillBtn.disabled = !prefillStart;
  const prefillHint = el('div', { className: 'note', text: prefillStart
    ? `จะใส่มูลค่าจากเช็กอินเดือน ${prefillStart.month} และวันที่วันนี้ลงในช่องด้านบน ยังไม่บันทึกจนกว่าจะกด "บันทึกการตั้งค่า"`
    : 'ยังไม่มีเช็กอิน จึงใช้ปุ่มนี้ไม่ได้' });
  prefillBtn.addEventListener('click', () => {
    if (!prefillStart) return;
    startDate.value = prefillStart.startDate;
    for (const f of DEFAULTS.funds) {
      if (f.id in prefillStart.startValues) startInputs[f.id].value = String(prefillStart.startValues[f.id]);
    }
    err.hidden = true;
    saved.textContent = '';
    resetConfirm();
  });

  const exportJson = el('button', { type: 'button', className: 'btn', text: 'ส่งออกข้อมูล (JSON)' });
  exportJson.addEventListener('click', () => {
    download('va-data.json', 'application/json', buildJsonExport(store.events));
  });
  const exportCsv = el('button', { type: 'button', className: 'btn', text: 'ส่งออกรายการซื้อขาย (CSV)' });
  exportCsv.addEventListener('click', () => {
    download('va-trades.csv', 'text/csv;charset=utf-8', buildTradesCsv(store.events));
  });

  const rulesCard = el('div', { className: 'card form-card' },
    field('ขั้นต่ำการซื้อต่อกองทุน (บาท)', minOrder),
    field('ยอดรวมในโหมดขั้นต่ำ (บาท)', minimumAmount));
  const moneyCard = el('div', { className: 'card form-card' }, field('วันเริ่มรอบสรุปเงิน (1–28)', cycleDay));
  const startCard = el('div', { className: 'card form-card' }, field('วันที่เริ่มแผน', startDate));
  for (const f of cur.funds) startCard.append(field(`มูลค่าเริ่มต้น ${f.name} (บาท)`, startInputs[f.id]));
  startCard.append(
    el('div', { className: 'note', text: 'มูลค่าเริ่มต้นและวันที่เริ่มแผนควรตั้งครั้งเดียว การเปลี่ยนภายหลังจะทำให้เป้าหมายถูกคำนวณใหม่' }),
    prefillBtn, prefillHint);
  root.append(
    el('h1', { text: 'ตั้งค่า' }),
    rulesCard, moneyCard, startCard,
    err, warn, save, confirm, saved,
    el('h2', { text: 'ส่งออกข้อมูล' }),
    el('div', { className: 'note', text: 'ไฟล์ส่งออกไม่มี token ของ GitHub' }),
    exportJson, exportCsv,
    ...importSection(),
    el('h2', { text: 'GitHub' }),
    el('div', { className: 'note', text: 'ตั้งค่า GitHub อยู่ที่แถบด้านบน (เชื่อม GitHub)' }),
    el('p', { className: 'notice', text: NOTICE }),
  );
}
