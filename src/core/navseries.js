// Pure helpers for the NAV charts. Rows are { date, value } sorted by date. Information only, never part of the plan maths.

// Rows of the last `months` months, counted back from the last row's date.
export function navRange(rows, months) {
  if (!rows.length) return [];
  const [y, m, d] = rows[rows.length - 1].date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  const from = new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay))).toISOString().slice(0, 10);
  return rows.filter((r) => r.date >= from);
}

export function changePct(rows) {
  return rows.length > 1 ? ((rows[rows.length - 1].value - rows[0].value) / rows[0].value) * 100 : null;
}

// Index of the point closest to x; xs is ascending.
export function nearestIndex(xs, x) {
  let best = -1;
  for (let i = 0; i < xs.length; i++) if (best < 0 || Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
  return best;
}

// Percent with 1 decimal and an explicit sign. Values that round to zero show no sign.
export function fmtPct(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '-';
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '0.0%';
  return `${r > 0 ? '+' : '-'}${Math.abs(r).toFixed(1)}%`;
}

export const fmtNav = (v, dp = 4) => v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
