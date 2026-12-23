// Append-only event log: creation, merge, and replay into derived state.

export function makeEvent(type, data, now = Date.now()) {
  return { id: crypto.randomUUID(), ts: now, type, data };
}

function compare(a, b) {
  if (a.ts !== b.ts) return a.ts - b.ts;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// Synced and imported data is untrusted: keep only well-formed events. Types this version does not know are kept too,
// so an older device never deletes what a newer one wrote; deriveState and friends simply ignore them.
export function sanitizeEvents(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((e) => e !== null && typeof e === 'object' && !Array.isArray(e)
    && typeof e.id === 'string' && typeof e.type === 'string' && e.type !== '' && typeof e.ts === 'number' && Number.isFinite(e.ts));
}

// Union by id, sorted by (ts, id). Order of arguments does not matter.
export function mergeEvents(a, b) {
  const byId = new Map();
  for (const e of [...a, ...b]) if (!byId.has(e.id)) byId.set(e.id, e);
  return [...byId.values()].sort(compare);
}

// `steps` counts months whose winning check-in is 'full', including the
// latest check-in's own month; UI callers subtract it themselves if needed.
export function deriveState(events) {
  const settings = {};
  const checkins = {};
  const trades = [];
  // Malformed events (null, missing data, checkin without month) are skipped, never thrown on.
  const valid = events.filter((e) => e && typeof e === 'object' && e.data && typeof e.data === 'object');
  for (const e of valid.sort(compare)) {
    if (e.type === 'settings') Object.assign(settings, e.data);
    else if (e.type === 'checkin') {
      if (e.data.month) checkins[e.data.month] = e.data;
    } else if (e.type === 'trade') trades.push(e.data);
  }
  const steps = Object.values(checkins).filter((c) => c.mode === 'full').length;
  return { settings, checkins, trades, steps };
}
