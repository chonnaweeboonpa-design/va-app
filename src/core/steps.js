import { MODES } from './plan.js';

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
