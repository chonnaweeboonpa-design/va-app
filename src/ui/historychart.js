// Combined-portfolio history card for the Overview screen: red value bars, dashed target line,
// blue cash bars, and a lower chart of monthly net buy/sell. Built from recorded data only.
import { lastMonths } from '../core/history.js';
import { el, fmt, fmtSigned } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 320;
const R = 8;
// Colours live in styles.css tokens (light/dark); JS only picks the class.
const VALUE = 'ch-f-hvalue';
const CASH = 'ch-f-hcash';
const BUY = 'ch-f-buy';
const SELL = 'ch-f-sell';
const CAPTION = 'เงินสด = ผลรวมเงินที่ใช้ได้ที่กรอกตอนเช็กอิน − ซื้อ + ขาย (ตามที่คุณบันทึก) ติดลบ = ซื้อมากกว่างบที่ตั้งไว้ ข้อมูลประกอบ ไม่ใช่คำแนะนำการลงทุน';
const EMPTY_TEXT = 'ยังไม่มีข้อมูลเช็กอิน';

// Selected range survives a re-render of the Overview screen.
let selectedRange = 'ALL';

// Whole baht with thousands separators; never "-0" and no float noise (money is accumulated as raw floats).
export const fmtBaht = (n) => fmt(Math.round(n) || 0);

// Axis that always includes 0. Returns { min, max, ticks } with "nice" steps (1, 2, 5 x 10^k).
export function niceScale(min, max, ticks = 4) {
  let lo = Number.isFinite(min) ? min : 0;
  let hi = Number.isFinite(max) ? max : 0;
  if (hi < lo) [lo, hi] = [hi, lo];
  lo = Math.min(lo, 0);
  hi = Math.max(hi, 0);
  if (lo === hi) hi = 1;
  const n = Math.max(2, Math.floor(Number.isFinite(ticks) ? ticks : 4));
  const raw = (hi - lo) / (n - 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
  const clean = (v) => Math.round(v * 1e9) / 1e9;
  const a = Math.floor(lo / step + 1e-9);
  const b = Math.ceil(hi / step - 1e-9);
  const out = [];
  for (let k = a; k <= b; k++) out.push(clean(k * step));
  return { min: out[0], max: out[out.length - 1], ticks: out };
}

// Indices of axis labels to show: always first and last, evenly spaced, at most maxLabels.
export function thinLabels(count, maxLabels) {
  if (!(count > 0)) return [];
  if (count === 1) return [0];
  const max = Math.floor(maxLabels);
  if (!(max >= 2)) return [0, count - 1];
  if (count <= max) return Array.from({ length: count }, (_, i) => i);
  const step = Math.ceil((count - 1) / (max - 1));
  const idx = [];
  for (let i = count - 1; i >= 0; i -= step) idx.push(i);
  idx.reverse();
  idx[0] = 0;
  return idx;
}

function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

const r1 = (v) => Math.round(v * 10) / 10;
const shortMonth = (m) => `${m.slice(2, 4)}-${m.slice(5)}`;

// Shared geometry: left margin fits the widest y label; bars centred in equal month slots.
function frame(months, scale, H, T, B) {
  const labels = scale.ticks.map(fmtBaht);
  const L = Math.max(34, Math.ceil(Math.max(...labels.map((s) => s.length)) * 5.6) + 8);
  const slot = (W - L - R) / months.length;
  const barW = Math.min(18, Math.max(2, slot * 0.38));
  const cx = (i) => L + slot * (i + 0.5);
  const y = (v) => T + (1 - (v - scale.min) / (scale.max - scale.min)) * (H - T - B);
  return { L, slot, barW, cx, y, labels };
}

function drawAxes(root, f, scale, months, H, T, B) {
  scale.ticks.forEach((t, i) => {
    const yy = r1(f.y(t));
    root.append(svg('line', { x1: f.L, y1: yy, x2: W - R, y2: yy, class: t === 0 ? 'ch-axis' : 'ch-grid', 'stroke-width': t === 0 ? 1.2 : 1 }));
    root.append(svg('text', { x: f.L - 4, y: yy + 3.5, 'font-size': 10, class: 'ch-t', 'text-anchor': 'end' }, f.labels[i]));
  });
  // Each label is ~38px wide at 10px; keep >= ~46px between label centres so none overlap at 320px.
  const maxLabels = Math.max(2, Math.floor((W - f.L - R) / 46));
  for (const i of thinLabels(months.length, maxLabels)) {
    const x = f.cx(i);
    const anchor = i === 0 && months.length > 1 ? 'start' : i === months.length - 1 && months.length > 1 ? 'end' : 'middle';
    const tx = anchor === 'start' ? Math.max(f.L, x - 19) : anchor === 'end' ? Math.min(W - R, x + 19) : x;
    root.append(svg('text', { x: r1(tx), y: H - B + 14, 'font-size': 10, class: 'ch-t', 'text-anchor': anchor }, shortMonth(months[i])));
  }
}

function bar(root, x, w, y0, y1, fill) {
  const top = Math.min(y0, y1);
  const h = Math.max(Math.abs(y1 - y0), 0.5);
  root.append(svg('rect', { x: r1(x), y: r1(top), width: r1(w), height: r1(h), class: fill }));
}

function summary(h) {
  const i = h.months.length - 1;
  const m = h.months[i];
  const v = h.value[i];
  const t = h.target[i];
  const part = v === null ? 'ยังไม่มีเช็กอินเดือนนี้' : `มูลค่า ${fmtBaht(v)} บาท เป้า VA ${fmtBaht(t === null ? 0 : t)} บาท`;
  return `กราฟภาพรวมทุกกอง เดือน ${m} ${part} เงินสด ${fmtBaht(h.cash[i])} บาท`;
}

function topChart(h) {
  const H = 190;
  const T = 10;
  const B = 24;
  const all = [0, ...h.value.filter((v) => v !== null), ...h.target.filter((v) => v !== null), ...h.cash];
  const scale = niceScale(Math.min(...all), Math.max(...all), 5);
  const f = frame(h.months, scale, H, T, B);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': summary(h) });
  drawAxes(root, f, scale, h.months, H, T, B);
  const zero = f.y(0);
  const bw = f.barW;
  const overlap = f.slot < bw * 2 + 1;
  h.months.forEach((_, i) => {
    const x = f.cx(i);
    const v = h.value[i];
    if (v !== null) bar(root, overlap ? x - bw / 2 : x - bw - 0.5, bw, zero, f.y(v), VALUE);
    bar(root, overlap ? x - bw / 2 : x + 0.5, bw, zero, f.y(h.cash[i]), CASH);
  });
  // Dashed target line over month centres; broken (not interpolated) where a month has no check-in.
  let seg = [];
  const flush = () => {
    if (seg.length > 1) {
      root.append(svg('polyline', { points: seg.map(([a, b]) => `${r1(a)},${r1(b)}`).join(' '), fill: 'none', class: 'ch-s-target', 'stroke-width': 1.5, 'stroke-dasharray': '4 3', 'stroke-linejoin': 'round' }));
    } else if (seg.length === 1) {
      root.append(svg('line', { x1: r1(seg[0][0] - Math.min(f.slot / 2, 14)), y1: r1(seg[0][1]), x2: r1(seg[0][0] + Math.min(f.slot / 2, 14)), y2: r1(seg[0][1]), class: 'ch-s-target', 'stroke-width': 2, 'stroke-dasharray': '4 3' }));
    }
    seg = [];
  };
  h.target.forEach((t, i) => {
    if (t === null) flush(); else seg.push([f.cx(i), f.y(t)]);
  });
  flush();
  return root;
}

function netChart(h) {
  const H = 120;
  const T = 8;
  const B = 24;
  // With no buys or sells yet, show a readable 0-1,000 axis instead of duplicate "1" labels.
  const flat = h.net.every((v) => !Math.round(v));
  const scale = niceScale(Math.min(0, ...h.net), flat ? 1000 : Math.max(0, ...h.net), 3);
  const f = frame(h.months, scale, H, T, B);
  const i = h.months.length - 1;
  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img',
    'aria-label': `กราฟยอดซื้อ/ขายรายเดือน เดือน ${h.months[i]} สุทธิ ${fmtSigned(Math.round(h.net[i]) || 0)} บาท`,
  });
  drawAxes(root, f, scale, h.months, H, T, B);
  const zero = f.y(0);
  h.months.forEach((_, k) => {
    const n = Math.round(h.net[k]) || 0;
    if (n !== 0) bar(root, f.cx(k) - f.barW / 2, f.barW, zero, f.y(h.net[k]), n > 0 ? BUY : SELL);
  });
  return root;
}

function keyItem(swatch, text) {
  return el('span', { className: 'hc-key' }, swatch, el('span', { text }));
}

function swatch(cls, dashed) {
  return el('span', { className: dashed ? 'hc-swatch hc-dash' : `hc-swatch ${cls}` });
}

export function renderHistoryCard(history) {
  const card = el('div', { className: 'card history-card' }, el('strong', { text: 'ภาพรวมทุกกอง (ข้อมูลที่บันทึกจริง)' }));
  if (!history || !history.months || !history.months.length) {
    card.append(el('div', { className: 'note', text: EMPTY_TEXT }));
    return card;
  }
  const ranges = el('div', { className: 'ranges' });
  const box = el('div', { className: 'history-charts' });
  const draw = () => {
    for (const b of ranges.children) b.setAttribute('aria-pressed', String(b.dataset.range === selectedRange));
    const h = selectedRange === '12M' ? lastMonths(history, 12) : history;
    box.replaceChildren(
      topChart(h),
      el('div', { className: 'hc-sub', text: 'ยอดซื้อ/ขายรายเดือน' }),
      netChart(h),
      el('div', { className: 'note', text: 'แท่งขึ้น = ซื้อสุทธิ แท่งลง = ขายสุทธิ ของเดือนนั้น' }),
    );
  };
  for (const [key, label] of [['ALL', 'ทั้งหมด'], ['12M', '12 เดือนล่าสุด']]) {
    const b = el('button', { type: 'button', text: label });
    b.dataset.range = key;
    b.addEventListener('click', () => { selectedRange = key; draw(); });
    ranges.append(b);
  }
  card.append(
    el('div', { className: 'legend note hc-legend' },
      keyItem(swatch('sw-hvalue'), 'มูลค่าที่กรอกตอนเช็กอิน'),
      keyItem(swatch('', true), 'เป้า VA'),
      keyItem(swatch('sw-hcash'), 'เงินสด')),
    ranges, box,
    el('div', { className: 'note', text: CAPTION }));
  draw();
  return card;
}
