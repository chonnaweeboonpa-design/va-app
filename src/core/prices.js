// Reference price helpers (QQQM / SOXX). Pure functions, no DOM. Never part of the plan maths.
export const MAX_CSV_CHARS = 2 * 1024 * 1024;
export const MAX_ROWS = 20000;
const MAX_ERRORS = 200;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/;
const MONTHS = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 };

function validDate(y, m, d) {
  if (y < 1900 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function splitLine(line, delim) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function isValidISODate(s) {
  const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  return !!m && validDate(+m[1], +m[2], +m[3]);
}

function fatalResult(msg) {
  return { rows: [], errors: [], errorCount: 0, truncatedNote: null, fatal: msg, column: null };
}

export function parsePriceCsv(text) {
  if (typeof text !== 'string') return fatalResult('ไม่มีข้อมูล CSV');
  if (text.length > MAX_CSV_CHARS) return fatalResult('ข้อมูลใหญ่เกินไป (เกิน 2 MB)');
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  let h = 0;
  while (h < lines.length && lines[h].trim() === '') h++;
  if (h >= lines.length) return fatalResult('ไม่มีข้อมูล CSV');
  const delim = lines[h].includes('\t') ? '\t' : ',';
  const header = splitLine(lines[h], delim).map((s) => s.toLowerCase().replace(/^\uFEFF/, ''));
  const dateIdx = header.indexOf('date');
  if (dateIdx < 0) return fatalResult('ไม่พบคอลัมน์ Date ในแถวหัวตาราง');
  let priceIdx = header.findIndex((n) => /^adj[ _]?close$/.test(n));
  let column = 'Adj Close';
  if (priceIdx < 0) { priceIdx = header.indexOf('close'); column = 'Close'; }
  if (priceIdx < 0) return fatalResult('ไม่พบคอลัมน์ Adj Close หรือ Close ในแถวหัวตาราง');

  const byDate = new Map();
  const errors = [];
  let errorCount = 0;
  const err = (line, reason) => { errorCount++; if (errors.length < MAX_ERRORS) errors.push({ line, reason }); };
  for (let i = h + 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    const line = i + 1;
    const f = splitLine(lines[i], delim);
    if (f.length <= Math.max(dateIdx, priceIdx)) { err(line, 'จำนวนคอลัมน์ไม่ครบ'); continue; }
    const m = DATE_RE.exec(f[dateIdx]);
    if (!m || !validDate(+m[1], +m[2], +m[3])) { err(line, 'วันที่ต้องเป็นรูปแบบ YYYY-MM-DD'); continue; }
    const raw = f[priceIdx].replace(/^\$/, '');
    const cleaned = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replace(/,/g, '') : raw;
    const close = /^\d*\.?\d+(?:[eE][+-]?\d+)?$|^\d+\.$/.test(cleaned) ? Number(cleaned) : NaN;
    if (!Number.isFinite(close) || close <= 0) { err(line, 'ราคาปิดต้องเป็นตัวเลขมากกว่า 0'); continue; }
    byDate.set(`${m[1]}-${m[2]}-${m[3]}`, close);
  }
  const rows = [...byDate].map(([date, close]) => ({ date, close })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const truncatedNote = rows.length > MAX_ROWS ? 'มีมากกว่า 20,000 แถว ระบบจะเก็บเฉพาะ 20,000 แถวล่าสุด' : null;
  if (rows.length === 0) return { rows, errors, errorCount, truncatedNote, fatal: 'ไม่พบแถวข้อมูลที่ใช้ได้', column };
  return { rows, errors, errorCount, truncatedNote, fatal: null, column };
}

export function mergePrices(existing, incoming) {
  const m = new Map();
  for (const r of existing || []) m.set(r.date, r.close);
  for (const r of incoming || []) m.set(r.date, r.close);
  const all = [...m].map(([date, close]) => ({ date, close })).sort((a, b) => (a.date < b.date ? -1 : 1));
  return all.length > MAX_ROWS ? all.slice(all.length - MAX_ROWS) : all;
}

function dayNum(iso) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function priceWarnings(rows, todayISO) {
  if (!isValidISODate(todayISO)) return [];
  const out = [];
  const a = rows || [];
  for (let i = 1; i < a.length; i++) {
    const gap = dayNum(a[i].date) - dayNum(a[i - 1].date);
    const ch = Math.abs(a[i].close / a[i - 1].close - 1);
    if (gap <= 5 && ch > 0.25) {
      out.push(`ราคาเปลี่ยนมากกว่า 25% ภายใน ${gap} วัน (${a[i - 1].date} ถึง ${a[i].date}) ควรตรวจว่าข้อมูลถูกต้อง`);
    }
  }
  if (a.length && a[a.length - 1].date > todayISO) {
    out.push(`วันที่ล่าสุดในข้อมูล (${a[a.length - 1].date}) อยู่หลังวันนี้ ควรตรวจว่าข้อมูลถูกต้อง`);
  }
  return out;
}

export function rangeSeries(rows, rangeKey) {
  const a = rows || [];
  if (!a.length) return [];
  const months = MONTHS[rangeKey];
  if (!months) return a.slice();
  const [y, m, d] = a[a.length - 1].date.split('-').map(Number);
  const total = y * 12 + (m - 1) - months;
  const cy = Math.floor(total / 12);
  const cm = total - cy * 12; // 0-based
  const cd = Math.min(d, new Date(Date.UTC(cy, cm + 1, 0)).getUTCDate());
  const cutoff = `${String(cy).padStart(4, '0')}-${String(cm + 1).padStart(2, '0')}-${String(cd).padStart(2, '0')}`;
  return a.filter((r) => r.date >= cutoff);
}

export function priceStats(rows, rangeKey, todayISO) {
  if (!isValidISODate(todayISO)) return null;
  const s = rangeSeries(rows, rangeKey);
  if (!s.length) return null;
  const first = s[0];
  const last = s[s.length - 1];
  const staleDays = dayNum(todayISO) - dayNum(last.date);
  return {
    first, last,
    changePct: ((last.close - first.close) / first.close) * 100,
    staleDays,
    stale: staleDays > 7,
    count: s.length,
  };
}

export function downsample(rows, maxPoints) {
  const a = rows || [];
  if (!Number.isFinite(maxPoints) || a.length <= maxPoints || a.length <= 2) return a.slice();
  const n = Math.max(2, Math.floor(maxPoints));
  const out = [];
  for (let i = 0; i < n; i++) out.push(a[Math.round((i * (a.length - 1)) / (n - 1))]);
  return out;
}
