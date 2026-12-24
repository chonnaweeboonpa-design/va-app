// Monthly net worth bars for the home screen. Pointer, touch and arrow keys all read one month at a time.
import { netByMonth } from '../core/networth.js';
import { monthLabel } from '../core/money.js';
import { nearestIndex } from '../core/navseries.js';
import { niceScale, frame, drawAxes, bar, svg, fmtBaht } from './historychart.js';
import { el } from './dom.js';

const W = 320;
const H = 170;
const T = 10;
const B = 24;

// `mask` replaces every amount with dots while the owner hides them.
export function netWorthCard(list, mask) {
  const { months, net } = netByMonth(list);
  const saved = net.filter((v) => v !== null);
  const say = (i) => (net[i] === null ? 'ไม่ได้บันทึก' : `${mask(fmtBaht(net[i]))} บาท`);
  const scale = niceScale(Math.min(...saved), Math.max(...saved), 4);
  const f = frame(months, scale, H, T, B);
  f.labels = f.labels.map(mask);

  const month = el('span', { className: 'note' });
  const amount = el('strong');
  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`, width: '100%', class: 'nav-svg', tabindex: 0, role: 'slider',
    'aria-label': 'ความมั่งคั่งสุทธิรายเดือน', 'aria-valuemin': 1, 'aria-valuemax': months.length,
  });
  drawAxes(root, f, scale, months, H, T, B);
  const bars = months.map((_, i) => {
    if (net[i] === null) return null;
    bar(root, f.cx(i) - f.barW / 2, f.barW, f.y(0), f.y(net[i]), 'ch-f-value');
    const b = root.lastChild;
    // Month by month from the left; bars below zero grow downwards.
    b.style.animationDelay = `${(0.12 + i * 0.07).toFixed(2)}s`;
    if (net[i] < 0) b.style.transformOrigin = '50% 0';
    return b;
  });

  let at = months.length - 1;
  const pick = (i, picked = true) => {
    at = i;
    bars.forEach((b, k) => { if (b) b.classList.toggle('dim', picked && k !== i); });
    month.textContent = monthLabel(months[i]);
    amount.textContent = say(i);
    root.setAttribute('aria-valuenow', i + 1);
    root.setAttribute('aria-valuetext', `${monthLabel(months[i])} ${say(i)}`);
  };
  const latest = () => pick(months.length - 1, false);
  const centres = months.map((_, i) => f.cx(i));
  const byPointer = (e) => {
    const box = root.getBoundingClientRect();
    pick(nearestIndex(centres, ((e.clientX - box.left) / box.width) * W));
  };
  root.addEventListener('pointerdown', byPointer);
  root.addEventListener('pointermove', byPointer);
  for (const type of ['pointerleave', 'pointercancel', 'blur']) root.addEventListener(type, latest);
  root.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: months.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick(Math.min(months.length - 1, Math.max(0, to)));
  });
  latest();
  return el('div', { className: 'card' }, el('strong', { text: 'ความมั่งคั่งสุทธิรายเดือน' }),
    el('div', { className: 'row nav-read' }, month, amount), root);
}
