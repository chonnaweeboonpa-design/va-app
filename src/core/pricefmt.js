// Display helpers for reference prices. Pure functions, no DOM, never part of the plan maths.
import { priceWarnings } from './prices.js';

const MAX_SHOWN_ERRORS = 5;

// Percent with 1 decimal and an explicit sign. Values that round to zero show no sign.
export function fmtPct(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '-';
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '0.0%';
  return `${r > 0 ? '+' : '-'}${Math.abs(r).toFixed(1)}%`;
}

export function fmtUsd(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '-';
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function staleMessage(lastDate) {
  return `ข้อมูลล่าสุดวันที่ ${lastDate} (เก่ากว่า 7 วัน) วางไฟล์ใหม่เพื่ออัปเดต`;
}

export function preStartMessage(startDate) {
  return `รายการนี้เกิดก่อนวันเริ่มแผน (${startDate}) การบันทึกอาจทำให้กำไร/ขาดทุนเพี้ยน กดยืนยันอีกครั้งถ้าต้องการบันทึก`;
}

// Summary shown in the paste-box preview. `parsed` is the result of parsePriceCsv.
export function previewSummary(parsed, existing, todayISO) {
  const p = parsed || {};
  const rows = Array.isArray(p.rows) ? p.rows : [];
  const ok = p.fatal === null && rows.length >= 1;
  const errorCount = Number.isFinite(p.errorCount) ? p.errorCount : 0;
  const errs = Array.isArray(p.errors) ? p.errors : [];
  const shown = errs.slice(0, MAX_SHOWN_ERRORS);
  const have = new Map((existing || []).map((r) => [r.date, r.close]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const r of rows) {
    if (!have.has(r.date)) added++;
    else if (have.get(r.date) !== r.close) updated++;
    else unchanged++;
  }
  return {
    ok,
    fatal: ok ? null : (p.fatal || 'ไม่พบแถวข้อมูลที่ใช้ได้'),
    count: rows.length,
    from: rows.length ? rows[0].date : null,
    to: rows.length ? rows[rows.length - 1].date : null,
    added,
    updated,
    unchanged,
    column: p.column || null,
    errorCount,
    errorLines: shown.map((e) => `แถว ${e.line}: ${e.reason}`),
    moreErrors: Math.max(0, errorCount - shown.length),
    warnings: priceWarnings(rows, todayISO),
    truncatedNote: p.truncatedNote || null,
    dateNote: p.dateNote || null,
  };
}

// The other symbol that a chosen file's name mentions, or null. Guards against loading a file into the wrong card.
export function otherSymbolIn(fileName, symbol, symbols) {
  const name = String(fileName).toUpperCase();
  if (name.includes(symbol)) return null;
  return symbols.find((s) => s !== symbol && name.includes(s)) || null;
}
