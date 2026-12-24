// Event store: local persistence plus subscribers. Screens import it from here.
import { loadLocal, saveLocal } from './storage/local.js';
import { mergeEvents } from './core/events.js';

const subscribers = [];
const saveErrorListeners = [];
const localChangeListeners = [];

// True when `merged` holds an id that `current` lacks. Malformed entries are ignored.
export function hasNewEvents(current, merged) {
  const ids = new Set();
  for (const e of current) if (e && typeof e.id === 'string') ids.add(e.id);
  return merged.some((e) => e && typeof e.id === 'string' && !ids.has(e.id));
}

// Saves first, so memory never holds something the device failed to keep. Returns false on failure.
function trySave(events) {
  try {
    saveLocal(events);
    return true;
  } catch {
    for (const fn of saveErrorListeners) fn();
    return false;
  }
}

// Save, then tell the screens, then whoever wants changes made on this device (sync).
function commit(next) {
  if (!trySave(next)) return false;
  store.events = next;
  for (const fn of subscribers) fn(next);
  for (const fn of localChangeListeners) fn();
  return true;
}

export const store = {
  events: loadLocal(),
  // Stamps a monotonic ts so clock skew between devices cannot order a later event before an earlier one.
  // Returns true when saved. On false nothing changed: no event kept, nobody notified except onSaveError.
  add(event) {
    return this.addAll([event]);
  },
  // Like add(), for several events that are saved together or not at all.
  addAll(events) {
    let maxTs = 0;
    for (const e of this.events) if (e && Number.isFinite(e.ts) && e.ts > maxTs) maxTs = e.ts;
    const ts = Math.max(Date.now(), maxTs + 1);
    const next = [...this.events, ...events.map((e, i) => ({ ...e, ts: ts + i }))];
    return commit(next);
  },
  // Adds the events of a backup that are not here yet; stored events always win. Returns like add().
  merge(events) {
    return commit(mergeEvents(this.events, events));
  },
  // Adopt an already-merged list (e.g. from sync) without creating events.
  // With { silent: true } subscribers are not notified (caller renders later). Throws when the save fails.
  replace(events, { silent = false } = {}) {
    saveLocal(events);
    this.events = events;
    if (!silent) for (const fn of subscribers) fn(this.events);
  },
  onSaveError(fn) {
    saveErrorListeners.push(fn);
  },
  // Called after add, addAll and merge, not after replace.
  onLocalChange(fn) {
    localChangeListeners.push(fn);
  },
  subscribe(fn) {
    subscribers.push(fn);
    return () => {
      const i = subscribers.indexOf(fn);
      if (i >= 0) subscribers.splice(i, 1);
    };
  },
};
