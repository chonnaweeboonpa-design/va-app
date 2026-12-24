// Pure helpers: fund NAV feed, units held, and value = units x NAV.
import { DEFAULTS } from './plan.js';
import { isValidISODate } from './dates.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const round = (x, dp) => Math.round((x + Number.EPSILON) * 10 ** dp) / 10 ** dp;
const NAV_WAIT_DAYS = 7;

// nav.json is untrusted. Always returns { FUND: [{ date, value }] } sorted by date; anything odd is dropped,
// and a fund whose code is not the owner's fund gives no rows.
export function cleanNavs(raw) {
  const funds = raw && typeof raw === 'object' && raw.funds && typeof raw.funds === 'object' ? raw.funds : {};
  const out = {};
  for (const f of DEFAULTS.funds) {
    const src = funds[f.id];
    const rows = src && src.code === f.name && Array.isArray(src.navs) ? src.navs : [];
    const byDate = new Map();
    for (const r of rows) if (Array.isArray(r) && isValidISODate(r[0]) && num(r[1]) && r[1] > 0) byDate.set(r[0], r[1]);
    out[f.id] = [...byDate].map(([date, value]) => ({ date, value })).sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  return out;
}

const rowsOf = (navs, fundId) => (navs && navs[fundId]) || [];

export function latestNav(navs, fundId) {
  const rows = rowsOf(navs, fundId);
  return rows.length ? rows[rows.length - 1] : null;
}

export const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;

// An order placed on a holiday gets the next NAV, so take the first one on or after the date.
export function navOn(navs, fundId, date) {
  if (!isValidISODate(date)) return null;
  const hit = rowsOf(navs, fundId).find((r) => r.date >= date);
  return hit && daysBetween(date, hit.date) <= NAV_WAIT_DAYS ? hit : null;
}

// Signed units of one trade (sells negative), or null when nothing tells how many.
// `estimated` marks units worked out from the feed's NAV rather than from what the owner typed.
export function tradeUnits(t, navs) {
  const sign = t.amount < 0 ? -1 : 1;
  if (num(t.units) && t.units > 0) return { units: sign * t.units, estimated: false };
  if (num(t.nav) && t.nav > 0) return { units: round(t.amount / t.nav, 4), estimated: false };
  const hit = navOn(navs, t.fund, t.date);
  return hit ? { units: round(t.amount / hit.value, 4), estimated: true } : null;
}

const after = (a, b) => (a.ts !== b.ts ? a.ts > b.ts : a.id > b.id);

// Units of a trade so recent that its own NAV is not out yet, estimated with the last NAV; null otherwise.
function pendingUnits(t, navs) {
  const last = latestNav(navs, t.fund);
  if (!last || !isValidISODate(t.date) || t.date <= last.date || daysBetween(last.date, t.date) > NAV_WAIT_DAYS) return null;
  return { units: round(t.amount / last.value, 4) };
}

// Units bought by the plan's start value, or null when it is not set or has no NAV to divide by.
function startUnits(settings, fundId, navs) {
  const value = settings.startValues && settings.startValues[fundId];
  if (!num(value) || value < 0) return null;
  if (value === 0) return 0;
  const hit = navOn(navs, fundId, settings.startDate);
  return hit ? round(value / hit.value, 4) : null;
}

// Units held per fund: the latest month's check-in that recorded units, plus trades recorded after it.
// Before any such check-in: the plan's start value turned into units, plus every recorded trade.
// units is null when neither is known, or when a count from the start lacks the units of some trade.
// `missing` counts trades whose units are unknown, `pending` those estimated with the last NAV.
// A check-in marked `pending` for a fund had such trades, so it is no base: they are worked out again
// once their real NAV is known.
export function heldUnits(events, navs) {
  const valid = (events || []).filter((e) => e && typeof e === 'object' && num(e.ts) && e.data && typeof e.data === 'object');
  const winners = {};
  for (const e of valid) {
    if (e.type === 'checkin' && typeof e.data.month === 'string' && (!winners[e.data.month] || after(e, winners[e.data.month]))) winners[e.data.month] = e;
  }
  const settings = Object.assign({}, ...valid.filter((e) => e.type === 'settings').sort((a, b) => (after(a, b) ? 1 : -1)).map((e) => e.data));
  const out = {};
  for (const f of DEFAULTS.funds) {
    const has = (e) => e.data.units && num(e.data.units[f.id]) && e.data.units[f.id] >= 0
      && !(Array.isArray(e.data.pending) && e.data.pending.includes(f.id));
    const base = Object.values(winners).filter(has).reduce((b, e) => (!b || e.data.month > b.data.month ? e : b), null);
    const r = { units: base ? base.data.units[f.id] : startUnits(settings, f.id, navs), trades: 0, estimated: 0, pending: 0, missing: 0, from: base ? 'checkin' : 'start' };
    r.startEstimated = !base && r.units > 0;
    if (r.units !== null) {
      for (const e of valid) {
        if (e.type !== 'trade' || (base && e.ts <= base.ts) || e.data.fund !== f.id || !num(e.data.amount)) continue;
        r.trades += 1;
        const own = tradeUnits(e.data, navs);
        const u = own || pendingUnits(e.data, navs);
        if (!u) { r.missing += 1; continue; }
        if (!own) r.pending += 1;
        else if (u.estimated) r.estimated += 1;
        r.units += u.units;
      }
      r.units = !base && r.missing > 0 ? null : Math.max(0, round(r.units, 4));
    }
    out[f.id] = r;
  }
  return out;
}

// Value in THB to two decimals, or null when a number is missing. No units means no value, whatever the NAV.
export function unitValue(units, nav) {
  if (!num(units) || units < 0) return null;
  if (units === 0) return 0;
  return num(nav) && nav > 0 ? round(units * nav, 2) : null;
}
