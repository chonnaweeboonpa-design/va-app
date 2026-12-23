export const DEFAULTS = {
  annualGrowth: 0.12,
  minOrder: 1000,
  roundTo: 100,
  maxAvailable: 10000,
  defaultAvailable: 5000,
  minimumAmount: 1000,
  funds: [
    { id: 'NDQ100', name: 'KKP NDQ100-UH-E', weight: 0.4, base: 2000, start: 0 },
    { id: 'SEMICON', name: 'KKP SEMICON-H', weight: 0.6, base: 3000, start: 0 },
  ],
};

export function monthlyRate(annual) {
  return Math.pow(1 + annual, 1 / 12) - 1;
}

// T(0) = start; T(n) = T(n-1) * (1 + rate) + base
export function targetAt(start, base, rate, steps) {
  let t = start;
  for (let i = 0; i < steps; i++) t = t * (1 + rate) + base;
  return t;
}

const round2 = (x) => Math.round(x * 100) / 100;
const ceil100 = (x) => Math.ceil(round2(x) / 100) * 100;
const floor100 = (x) => Math.floor(round2(x) / 100) * 100;

const emptyResult = (errors) => ({
  funds: {}, totalBuy: 0, totalSell: 0, net: 0, shortfall: 0, errors,
});

const validNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export const MODE_LABELS = { pause: 'พัก', minimum: 'ขั้นต่ำ', full: 'เต็มแผน', build: 'เติม NDQ100' };

export function modeLabel(mode) {
  return Object.prototype.hasOwnProperty.call(MODE_LABELS, mode) ? MODE_LABELS[mode] : String(mode);
}

export const MODES = Object.keys(MODE_LABELS);

// steps: for 'full' the number of full months including this one;
// for 'pause'/'minimum'/'build' the completed full-month count (frozen target, display only).
export function computeMonth(input, settings = DEFAULTS) {
  const { mode, available, steps, actual } = input;
  const errors = [];
  if (!MODES.includes(mode)) errors.push('โหมดไม่ถูกต้อง');
  if (!validNumber(available) || available > settings.maxAvailable) {
    errors.push(`เงินที่มีเดือนนี้ต้องเป็นตัวเลข 0 ถึง ${settings.maxAvailable}`);
  }
  if (!Number.isInteger(steps) || steps < 0) errors.push('จำนวนเดือนไม่ถูกต้อง');
  for (const f of settings.funds) {
    if (!actual || !validNumber(actual[f.id])) {
      errors.push(`กรุณากรอกมูลค่าปัจจุบันของ ${f.name} เป็นตัวเลขตั้งแต่ 0 ขึ้นไป`);
    }
  }
  if (errors.length) return emptyResult(errors);

  const rate = monthlyRate(settings.annualGrowth);
  const funds = {};
  for (const f of settings.funds) {
    const target = targetAt(f.start, f.base, rate, steps);
    const a = actual[f.id];
    funds[f.id] = { target, actual: a, gap: target - a, action: 'hold', amount: 0 };
  }

  if (mode === 'minimum') {
    const pool = Math.min(settings.minimumAmount, available);
    for (const f of settings.funds) {
      const amount = floor100(pool * f.weight);
      funds[f.id].amount = amount;
      funds[f.id].action = amount > 0 ? 'buy' : 'skip';
    }
  } else if (mode === 'full') {
    for (const f of settings.funds) {
      const r = funds[f.id];
      const gap = round2(r.gap);
      if (gap > 0) {
        if (gap < settings.minOrder) {
          r.action = 'skip';
        } else {
          r.action = 'buy';
          r.amount = ceil100(gap);
        }
      } else if (-gap >= settings.minOrder) {
        const amount = Math.min(floor100(-gap), r.actual);
        r.action = amount > 0 ? 'sell' : 'hold';
        r.amount = amount;
      }
    }
  }

  let build;
  if (mode === 'build') {
    // Buy only: fill NDQ100 toward its weight against SEMICON, SEMICON paused. Never a sell.
    const nf = settings.funds.find((f) => f.id === 'NDQ100');
    const sf = settings.funds.find((f) => f.id === 'SEMICON');
    const aN = actual.NDQ100;
    const aS = actual.SEMICON;
    const needed = round2((aS * nf.weight) / sf.weight - aN);
    const done = needed <= 0 || needed < settings.minOrder;
    let buy = 0;
    if (!done) {
      const amt = Math.min(ceil100(needed), floor100(available));
      if (amt >= settings.minOrder) buy = amt;
    }
    funds.NDQ100.action = buy > 0 ? 'buy' : 'skip';
    funds.NDQ100.amount = buy;
    funds.SEMICON.action = 'skip';
    funds.SEMICON.amount = 0;
    funds.SEMICON.note = 'พักซื้อระหว่างเติม NDQ100';
    const total = aN + aS;
    build = {
      fund: 'NDQ100',
      needed,
      shareNow: total > 0 ? aN / total : 0,
      shareTarget: nf.weight / (nf.weight + sf.weight),
      done,
      unused: round2(available - buy),
    };
  }

  const sum = (action) => settings.funds.reduce(
    (s, f) => s + (funds[f.id].action === action ? funds[f.id].amount : 0), 0);
  let totalBuy = sum('buy');
  let shortfall = 0;
  if (totalBuy > available) {
    const scale = available / totalBuy;
    for (const f of settings.funds) {
      if (funds[f.id].action === 'buy') funds[f.id].amount = floor100(funds[f.id].amount * scale);
    }
    const scaled = sum('buy');
    shortfall = totalBuy - scaled;
    totalBuy = scaled;
  }
  const totalSell = sum('sell');
  const result = { funds, totalBuy, totalSell, net: totalBuy - totalSell, shortfall, errors: [] };
  if (build) result.build = build;
  return result;
}
