// Pure export builders. They take only the event log, so a GitHub token can never appear in them.

// JSON backup of the whole event log.
export function buildJsonExport(events, now = new Date()) {
  return JSON.stringify({ version: 1, exportedAt: now.toISOString(), events }, null, 2);
}

// One CSV field. Numbers are written as-is (negative sells are fine). Text is quoted when needed and
// guarded against spreadsheet formula injection by an apostrophe prefix.
export function csvField(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v);
  if (/^[\t\r ]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

// Trades as CSV with a UTF-8 BOM so Excel reads it correctly. Sells are negative amounts.
export function buildTradesCsv(events) {
  const rows = [];
  for (const e of events) {
    if (!e || e.type !== 'trade' || !e.data || typeof e.data !== 'object') continue;
    const t = e.data;
    if (typeof t.amount !== 'number' || !Number.isFinite(t.amount)) continue;
    rows.push(t);
  }
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const lines = ['date,fund,amount,nav,units'];
  for (const t of rows) {
    lines.push([t.date, t.fund, t.amount, t.nav, t.units].map(csvField).join(','));
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}
