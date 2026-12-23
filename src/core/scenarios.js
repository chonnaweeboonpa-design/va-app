// Plan-check simulation: runs the monthly rule over a constant-return market path.
import { DEFAULTS, computeMonth } from './plan.js';

// startValues: the plan's start values (they define the target path).
// startSteps: full months already completed (default 0); the simulation continues from there.
// currentValues: before-trade values entered at the latest check-in. Simulated month 1 IS that check-in
// month, so those values are not grown before month 1 (startSteps = full months strictly before it).
// Without currentValues the simulation starts from the start values and grows them every month.
export function simulate(params, settings = DEFAULTS) {
  const { months, annualReturn, available, startValues, currentValues } = params;
  const startSteps = Number.isInteger(params.startSteps) && params.startSteps > 0 ? params.startSteps : 0;
  const g = Math.pow(1 + annualReturn, 1 / 12) - 1;
  const cfg = {
    ...settings,
    funds: settings.funds.map((f) => ({
      ...f,
      start: Number.isFinite(startValues?.[f.id]) ? startValues[f.id] : f.start,
    })),
  };
  let cur = {};
  for (const f of cfg.funds) cur[f.id] = Number.isFinite(currentValues?.[f.id]) ? Math.max(0, currentValues[f.id]) : f.start;

  const monthly = [];
  const values = [];
  const needs = [];
  let totalCut = 0;
  let endShortfall = 0;
  for (let m = 1; m <= months; m++) {
    const grown = {};
    const growNow = !(m === 1 && currentValues);
    for (const f of cfg.funds) grown[f.id] = Math.max(0, growNow ? cur[f.id] * (1 + g) : cur[f.id]);
    const r = computeMonth({ mode: 'full', available, steps: startSteps + m, actual: grown }, cfg);
    if (r.errors.length) throw new Error(r.errors.join('; '));
    const next = {};
    for (const f of cfg.funds) {
      const x = r.funds[f.id];
      const delta = x.action === 'buy' ? x.amount : x.action === 'sell' ? -x.amount : 0;
      next[f.id] = Math.max(0, grown[f.id] + delta);
    }
    cur = next;
    monthly.push(r.net);
    values.push({ ...cur });
    totalCut += r.shortfall;
    endShortfall = r.shortfall;
    needs.push(r.totalBuy + r.shortfall);
  }
  const average = monthly.length ? monthly.reduce((a, b) => a + b, 0) / monthly.length : 0;
  const peak = monthly.length ? Math.max(...monthly) : 0;
  const peakNeed = needs.length ? Math.max(...needs) : 0;
  const averageNeed = needs.length ? needs.reduce((a, b) => a + b, 0) / needs.length : 0;
  return { monthly, average, peak, totalCut, values, peakNeed, averageNeed, endShortfall };
}
