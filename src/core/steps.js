import { DEFAULTS, MODES } from './plan.js';

// 'YYYY-MM' of the plan's start date, or undefined when there are no usable settings.
export function startMonthOf(settings) {
  const d = settings && settings.startDate;
  return typeof d === 'string' && d.length >= 7 ? d.slice(0, 7) : undefined;
}

// Number of full-plan months already recorded BEFORE the selected month and not before the
// plan's start month (same rule as targetSeries in portfolio.js). Later months are ignored.
export function fullMonthsExcluding(checkins, month, startMonth) {
  return Object.values(checkins || {}).filter((c) => c && typeof c.month === 'string'
    && c.month < month && (!startMonth || c.month >= startMonth) && c.mode === 'full').length;
}

// steps to pass to computeMonth: 'full' counts the selected month too;
// 'pause'/'minimum'/'build' keep the frozen path (display only).
export function stepsFor(checkins, month, mode, startMonth) {
  const done = fullMonthsExcluding(checkins, month, startMonth);
  return mode === 'full' ? done + 1 : done;
}

// The mode a new check-in starts in: the mode of the latest check-in (the app never switches
// mode on its own, spec 4.1); 'full' only when there is no usable check-in yet.
export function defaultMode(checkins) {
  let latest = null;
  for (const c of Object.values(checkins || {})) {
    if (c && typeof c.month === 'string' && (!latest || c.month > latest.month)) latest = c;
  }
  return latest && MODES.includes(latest.mode) ? latest.mode : 'full';
}

// Where the plan-check simulation starts: the latest check-in on or after the start month with
// usable values for both funds, and the number of full months strictly before it (same rule as
// stepsFor; the latest month itself is simulated month 1). Falls back to the plan start (0 steps, no current values) without such a check-in.
export function simulationStart(settings, checkins) {
  const startMonth = startMonthOf(settings);
  let latest = null;
  for (const c of Object.values(checkins || {})) {
    if (!c || typeof c.month !== 'string' || (startMonth && c.month < startMonth)) continue;
    const a = c.actual;
    const ok = a && typeof a === 'object' && DEFAULTS.funds.every((f) => Number.isFinite(a[f.id]) && a[f.id] >= 0);
    if (ok && (!latest || c.month > latest.month)) latest = c;
  }
  if (!latest) return { startSteps: 0, currentValues: null, asOfMonth: null };
  const startSteps = Object.values(checkins).filter((c) => c && typeof c.month === 'string'
    && c.month < latest.month && (!startMonth || c.month >= startMonth) && c.mode === 'full').length;
  return { startSteps, currentValues: { ...latest.actual }, asOfMonth: latest.month };
}
