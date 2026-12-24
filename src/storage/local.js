// localStorage adapter. The token is kept under its own key and never in events.
import { isValidISODate } from '../core/prices.js';
import { cleanNavs } from '../core/units.js';

const EVENTS_KEY = 'va.events';
const TOKEN_KEY = 'va.token';
const CORRUPT_KEY = 'va.events.corrupt';

// Raw text that could not be read and could not be copied aside yet; while set, va.events is not overwritten.
let unsaved = null;

// Copies unreadable text aside. An existing copy is kept and the new text added after it.
function preserve(raw) {
  try {
    const old = localStorage.getItem(CORRUPT_KEY);
    if (old === null) localStorage.setItem(CORRUPT_KEY, raw);
    else if (!old.includes(raw)) localStorage.setItem(CORRUPT_KEY, `${old}\n\n${raw}`);
    unsaved = null;
  } catch {
    unsaved = raw;
  }
}

export function loadLocal() {
  unsaved = null;
  let raw = null;
  try { raw = localStorage.getItem(EVENTS_KEY); } catch { /* storage blocked: start empty */ }
  if (!raw) return [];
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch { /* handled below */ }
  if (!Array.isArray(parsed)) {
    preserve(raw);
    return [];
  }
  return parsed.filter((e) => e !== null && typeof e === 'object' && !Array.isArray(e)
    && typeof e.type === 'string' && typeof e.id === 'string');
}

// The copy of unreadable data, or null.
export function corruptCopy() {
  try { return localStorage.getItem(CORRUPT_KEY); } catch { return null; }
}

export function clearCorruptCopy() {
  localStorage.removeItem(CORRUPT_KEY);
}

// Throws when storage is full, or when it would overwrite unreadable data that has no copy yet.
export function saveLocal(events) {
  if (unsaved !== null) preserve(unsaved);
  if (unsaved !== null) throw new Error('unreadable data not preserved');
  localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(t) {
  localStorage.setItem(TOKEN_KEY, t);
}

const PRICE_SYMBOLS = ['QQQM', 'SOXX'];
const priceKey = (s) => `va.prices.${s}`;

// Reference prices are device-local only; never part of events, export or sync.
export function loadPrices(symbol) {
  if (!PRICE_SYMBOLS.includes(symbol)) return [];
  try {
    const raw = localStorage.getItem(priceKey(symbol));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byDate = parsed.filter((r) => r !== null && typeof r === 'object' && isValidISODate(r.date)
      && typeof r.close === 'number' && Number.isFinite(r.close) && r.close > 0)
      .reduce((m, r) => m.set(r.date, r.close), new Map());
    return [...byDate].map(([date, close]) => ({ date, close })).sort((a, b) => (a.date < b.date ? -1 : 1));
  } catch {
    return [];
  }
}

export function savePrices(symbol, rows) {
  if (!PRICE_SYMBOLS.includes(symbol)) return false;
  try {
    localStorage.setItem(priceKey(symbol), JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

export function clearPrices(symbol) {
  if (!PRICE_SYMBOLS.includes(symbol)) return;
  try { localStorage.removeItem(priceKey(symbol)); } catch { /* ignore */ }
}

// Copy of the synced nav.json, so check-in works offline. Public data; never part of events or export.
const NAV_KEY = 'va.nav';

export function loadNavs() {
  try { return cleanNavs(JSON.parse(localStorage.getItem(NAV_KEY))); } catch { return cleanNavs(null); }
}

// Keeps a newly read feed when it has usable NAV. Returns true when the stored copy changed.
export function saveNavs(raw) {
  if (!Object.values(cleanNavs(raw)).some((rows) => rows.length)) return false;
  try {
    const text = JSON.stringify(raw);
    if (localStorage.getItem(NAV_KEY) === text) return false;
    localStorage.setItem(NAV_KEY, text);
    return true;
  } catch {
    return false;
  }
}
