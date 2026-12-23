// Reads the CSV exported from Meowjot. Only date, type, category, tag and amount leave this module;
// payee, note, bank and payment method are never returned, stored or synced.
import { isValidISODate } from './prices.js';

// RFC 4180 rows: quoted fields may hold commas, line breaks and doubled quotes.
export function parseCsv(text) {
  const s = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endRow = () => { row.push(cell); rows.push(row); row = []; cell = ''; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') endRow();
    else if (c === '\r' && s[i + 1] === '\n') { endRow(); i += 1; } else cell += c;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

const NEEDED = ['Date', 'Type', 'Category', 'Tag', 'Amount'];
const KINDS = { spending: 'spending', income: 'income' };

// DD/MM/YYYY (CE) -> ISO, or null.
function toISO(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (!m || +m[3] < 2000 || +m[3] > 2100) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isValidISODate(iso) ? iso : null;
}

function toAmount(s) {
  if (!/^[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return Math.abs(n) <= 1e10 ? n : null;
}

const blank = (s) => (s === '-' ? '' : s);

// -> { from, to, count, skipped, rows } or { error } (Thai). One bad row rejects the whole file.
export function parseMeowjot(text) {
  if (/^\uFEFF?PK/.test(String(text))) return { error: 'ไฟล์นี้เป็น Excel กรุณาส่งออกเป็น CSV' };
  const [head, ...body] = parseCsv(text);
  const col = {};
  for (const name of NEEDED) col[name] = head ? head.findIndex((h) => h.trim() === name) : -1;
  if (NEEDED.some((name) => col[name] < 0)) return { error: 'ไฟล์นี้ไม่ใช่ไฟล์ CSV จาก Meowjot' };

  const rows = [];
  let skipped = 0;
  let from = null;
  let to = null;
  for (let i = 0; i < body.length; i++) {
    if (body[i].every((c) => c.trim() === '')) continue;
    const cell = (name) => (body[i][col[name]] ?? '').trim();
    const at = `แถวที่ ${i + 2}`; // the header is row 1
    const date = toISO(cell('Date'));
    if (!date) return { error: `${at}: วันที่ไม่ถูกต้อง จึงยังไม่นำเข้าทั้งไฟล์` };
    const type = blank(cell('Type')).toLowerCase();
    if (type === '') return { error: `${at}: ไม่มีประเภทรายการ จึงยังไม่นำเข้าทั้งไฟล์` };
    if (from === null || date < from) from = date;
    if (to === null || date > to) to = date;
    if (!Object.hasOwn(KINDS, type)) { skipped += 1; continue; }
    const n = toAmount(cell('Amount'));
    if (n === null) return { error: `${at}: จำนวนเงินไม่ถูกต้อง จึงยังไม่นำเข้าทั้งไฟล์` };
    rows.push({
      date,
      kind: KINDS[type],
      category: blank(cell('Category')),
      tag: blank(cell('Tag')).replace(/^#/, ''),
      amount: type === 'spending' ? 0 - n : n, // the file writes spending as negative
    });
  }
  if (rows.length === 0) return { error: 'ไม่พบรายรับหรือรายจ่ายในไฟล์นี้' };
  return { from, to, count: rows.length, skipped, rows };
}
