// NAV charts of both funds for the Overview screen. Reads the synced NAV; information only.
import { DEFAULTS } from '../core/plan.js';
import { daysBetween } from '../core/units.js';
import { navRange, changePct, nearestIndex, fmtPct, fmtNav } from '../core/navseries.js';
import { loadNavs } from '../storage/local.js';
import { el, today } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 320;
const H = 160;
const R = 10;
const T = 12;
const B = 24;
const RANGES = [[1, '1M'], [3, '3M'], [6, '6M'], [12, '1Y']];
// Each fund keeps the colour it has in the 40:60 bar.
const COLORS = { NDQ100: 'value', SEMICON: 'cash' };
const NOTICE = 'NAV ต่อหน่วย (บาท) จากข้อมูลของ ก.ล.ต. แตะหรือลากบนกราฟเพื่อดูแต่ละวัน';
const EMPTY_TEXT = 'เครื่องนี้ยังไม่ได้รับ NAV กด "เชื่อม GitHub" ด้านบนให้ขึ้น "ซิงค์แล้ว" แล้วกราฟจะแสดงเอง';

// Selected range (months) survives a re-render of the Overview screen.
let months = 12;

function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

const r1 = (v) => Math.round(v * 10) / 10;

// The chart is a slider over the days: pointer, touch and arrow keys all call onPick(row), null = back to the latest.
function navSvg(name, rows, color, onPick) {
  const values = rows.map((r) => r.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = hi === lo ? hi * 0.01 : 0;
  const ticks = hi === lo ? [hi] : [hi, (hi + lo) / 2, lo];
  const labels = ticks.map((t) => fmtNav(t, 2));
  const L = Math.ceil(Math.max(...labels.map((s) => s.length)) * 5.6) + 8;
  const days = daysBetween(rows[0].date, rows[rows.length - 1].date);
  const xs = rows.map((r) => (days ? L + (daysBetween(rows[0].date, r.date) / days) * (W - L - R) : (L + W - R) / 2));
  const y = (v) => T + ((hi + pad - v) / (hi - lo + 2 * pad)) * (H - T - B);
  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`, width: '100%', class: 'nav-svg', tabindex: 0, role: 'slider',
    'aria-label': `กราฟ NAV ${name} ${rows[0].date} ถึง ${rows[rows.length - 1].date} ต่ำสุด ${fmtNav(lo)} สูงสุด ${fmtNav(hi)} บาท`,
    'aria-valuemin': 1, 'aria-valuemax': rows.length,
  });
  ticks.forEach((t, i) => {
    root.append(svg('line', { x1: L, y1: r1(y(t)), x2: W - R, y2: r1(y(t)), class: 'ch-grid' }));
    root.append(svg('text', { x: L - 4, y: r1(y(t)) + 3.5, 'font-size': 10, class: 'ch-t', 'text-anchor': 'end' }, labels[i]));
  });
  root.append(svg('text', { x: L, y: H - 8, 'font-size': 10, class: 'ch-t' }, rows[0].date));
  if (rows.length > 1) root.append(svg('text', { x: W - R, y: H - 8, 'font-size': 10, class: 'ch-t', 'text-anchor': 'end' }, rows[rows.length - 1].date));
  root.append(svg('polyline', {
    points: rows.map((r, i) => `${r1(xs[i])},${r1(y(r.value))}`).join(' '),
    fill: 'none', class: `ch-s-${color}`, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
  }));
  const cross = svg('line', { y1: T, y2: H - B, class: 'ch-axis' });
  const dot = svg('circle', { r: 4, class: `ch-f-${color} nav-dot` });
  root.append(cross, dot);

  let at = 0;
  const pick = (i, picked = true) => {
    at = i;
    cross.setAttribute('x1', r1(xs[i]));
    cross.setAttribute('x2', r1(xs[i]));
    cross.style.display = picked ? '' : 'none';
    dot.setAttribute('cx', r1(xs[i]));
    dot.setAttribute('cy', r1(y(rows[i].value)));
    root.setAttribute('aria-valuenow', i + 1);
    root.setAttribute('aria-valuetext', `${rows[i].date} ${fmtNav(rows[i].value)} บาท`);
    onPick(picked ? rows[i] : null);
  };
  const latest = () => pick(rows.length - 1, false);
  const byPointer = (e) => {
    const box = root.getBoundingClientRect();
    pick(nearestIndex(xs, ((e.clientX - box.left) / box.width) * W));
  };
  root.addEventListener('pointerdown', byPointer);
  root.addEventListener('pointermove', byPointer);
  root.addEventListener('pointerleave', latest);
  root.addEventListener('pointercancel', latest);
  root.addEventListener('blur', latest);
  root.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick(Math.min(rows.length - 1, Math.max(0, to)));
  });
  latest();
  return root;
}

function navCard(fund, all) {
  const card = el('div', { className: 'card' }, el('strong', { text: fund.name }));
  if (!all.length) {
    card.append(el('div', { className: 'note', text: EMPTY_TEXT }));
    return card;
  }
  const rows = navRange(all, months);
  const last = rows[rows.length - 1];
  const ch = changePct(rows);
  const price = el('strong');
  const date = el('div', { className: 'note' });
  const chart = navSvg(fund.name, rows, COLORS[fund.id], (r) => {
    price.textContent = `${fmtNav((r || last).value)} บาท`;
    date.textContent = r ? `ณ ${r.date}` : `ณ ${last.date} (ล่าสุด)`;
  });
  card.append(
    el('div', { className: 'row nav-read' }, price, el('span', { text: ch === null ? '' : `ช่วงนี้ ${fmtPct(ch)}` })),
    date, chart);
  if (daysBetween(last.date, today()) > 7) card.append(el('div', { className: 'warn', text: `NAV ล่าสุดเก่ากว่า 7 วัน (${last.date})` }));
  return card;
}

export function renderNavSection() {
  const navs = loadNavs();
  const sec = el('section', {}, el('h2', { text: 'ราคากองทุน (NAV)' }), el('div', { className: 'note', text: NOTICE }));
  const ranges = el('div', { className: 'ranges' });
  const box = el('div');
  const draw = () => {
    for (const b of ranges.children) b.setAttribute('aria-pressed', String(Number(b.dataset.range) === months));
    box.replaceChildren(...DEFAULTS.funds.map((f) => navCard(f, navs[f.id])));
  };
  for (const [m, label] of RANGES) {
    const b = el('button', { type: 'button', text: label });
    b.dataset.range = m;
    b.addEventListener('click', () => { months = m; draw(); });
    ranges.append(b);
  }
  sec.append(ranges, box);
  draw();
  return sec;
}
