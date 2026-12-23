const num = (v) => typeof v === 'number' && Number.isFinite(v);

// Replay the event log into the saved debt: the latest `debt` setup is the baseline,
// `payment` events recorded after it reduce the balance. No interest is added.
// -> null (no setup) | { setup: {balance, rate, payment}, payments: [{date, amount, ts}], remaining }
export function deriveDebt(events) {
  const list = (events || []).filter((e) => e && typeof e === 'object' && num(e.ts) && e.data && typeof e.data === 'object');
  let setup = null;
  for (const e of list) {
    const d = e.data;
    if (e.type !== 'debt' || !num(d.balance) || d.balance < 0 || !num(d.rate) || d.rate < 0 || !num(d.payment) || d.payment <= 0) continue;
    if (!setup || e.ts > setup.ts || (e.ts === setup.ts && e.id > setup.id)) setup = e;
  }
  if (!setup) return null;
  const payments = list
    .filter((e) => e.type === 'payment' && num(e.data.amount) && e.data.amount > 0 && typeof e.data.date === 'string' && e.ts > setup.ts)
    .sort((a, b) => a.ts - b.ts)
    .map((e) => ({ date: e.data.date, amount: e.data.amount, ts: e.ts }));
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const { balance, rate, payment } = setup.data;
  return { setup: { balance, rate, payment }, payments, remaining: Math.max(0, balance - paid) };
}

// Months to pay off a loan with fixed payment. Closed-form annuity, rounded up.
// Returns null when it never pays off or inputs are invalid; 0 when balance is 0.
export function monthsToPayoff(balance, annualRate, payment) {
  if (![balance, annualRate, payment].every(Number.isFinite)) return null;
  if (balance < 0 || annualRate < 0 || payment <= 0) return null;
  if (balance === 0) return 0;
  const r = annualRate / 12;
  if (r === 0) return Math.ceil(balance / payment);
  if (payment <= balance * r) return null;
  const n = -Math.log(1 - (balance * r) / payment) / Math.log(1 + r);
  // Guard against float noise just above an integer (e.g. 11.0000000001).
  return Math.ceil(Math.round(n * 1e9) / 1e9);
}