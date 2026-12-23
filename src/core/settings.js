// Pure helpers for user-editable settings: building plan settings and validating form input.
import { DEFAULTS } from './plan.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Merge a derived `settings` event payload over DEFAULTS. Invalid values fall back to defaults.
export function planSettingsFrom(data) {
  const d = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const sv = d.startValues && typeof d.startValues === 'object' ? d.startValues : {};
  return {
    ...DEFAULTS,
    minOrder: isNum(d.minOrder) && d.minOrder > 0 ? d.minOrder : DEFAULTS.minOrder,
    minimumAmount: isNum(d.minimumAmount) && d.minimumAmount >= 0 ? d.minimumAmount : DEFAULTS.minimumAmount,
    funds: DEFAULTS.funds.map((f) => ({ ...f, start: isNum(sv[f.id]) && sv[f.id] >= 0 ? sv[f.id] : f.start })),
  };
}

function toNum(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const t = String(s ?? '').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// input: { minOrder, minimumAmount, startDate, startValues: {FUND: text|number} } (text from form fields)
// `cycleDay` (money page) is optional and only checked and returned when given.
// Returns { errors: string[] (Thai), data } where data is the settings event payload.
export function validateSettingsInput(input) {
  const errors = [];
  const minOrder = toNum(input?.minOrder);
  const minimumAmount = toNum(input?.minimumAmount);
  if (minOrder === null || minOrder <= 0) errors.push('ขั้นต่ำการซื้อต้องเป็นตัวเลขมากกว่า 0');
  if (minimumAmount === null || minimumAmount < 0) errors.push('ยอดโหมดขั้นต่ำต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  if (!validDate(input?.startDate)) errors.push('กรุณาเลือกวันที่เริ่มแผนให้ถูกต้อง');
  const startValues = {};
  for (const f of DEFAULTS.funds) {
    const v = toNum(input?.startValues?.[f.id]);
    if (v === null || v < 0) errors.push(`มูลค่าเริ่มต้นของ ${f.name} ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป`);
    else startValues[f.id] = v;
  }
  const data = { minOrder, minimumAmount, startDate: input?.startDate, startValues };
  if (input?.cycleDay !== undefined) {
    data.cycleDay = toNum(input.cycleDay);
    if (!Number.isInteger(data.cycleDay) || data.cycleDay < 1 || data.cycleDay > 28) errors.push('วันเริ่มรอบสรุปเงินต้องเป็นเลขจำนวนเต็ม 1 ถึง 28');
  }
  return errors.length ? { errors, data: null } : { errors, data };
}
