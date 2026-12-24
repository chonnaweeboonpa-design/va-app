// Pixel map of the points game: the hedgehog walks to a gift box that opens when the goal is reached.
// Static shapes only (no data in the markup); colours live in CSS.
import { standingHedgehog } from './mascot.js';

const NS = 'http://www.w3.org/2000/svg';
const WALK = 80; // grid columns from the start to the box
const SNOUT = 21;
const LOOT = [['rw-gold', 106, 3, 3, 3], ['rw-gold', 111, 1, 3, 3], ['rw-gold', 109, 5, 3, 2]];
const BOX = [['rw-box', 105, 9, 12, 7], ['rw-gold', 110, 9, 2, 7]];
const LID = [['rw-lid', 104, 7, 14, 2], ['rw-gold', 110, 7, 2, 2], ['rw-gold', 108, 5, 2, 2], ['rw-gold', 112, 5, 2, 2]];

// How far along it was drawn last, so it walks on from there.
let shownAt = 0;

function add(parent, tag, attrs) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent.append(n);
  return n;
}
const rects = (parent, list) => list.forEach(([cls, x, y, width, height]) => add(parent, 'rect', { class: cls, x, y, width, height }));

// step: points between two flags on the path (one full month).
export function rewardMap(balance, goal, step) {
  const at = Math.min(1, balance / goal);
  const svg = document.createElementNS(NS, 'svg');
  const attrs = { viewBox: '0 0 120 19', focusable: 'false', 'shape-rendering': 'crispEdges', class: at === 1 ? 'rw-map open' : 'rw-map', role: 'img', 'aria-label': `เก็บได้ ${balance.toLocaleString('en-US')} จาก ${goal.toLocaleString('en-US')} แต้ม` };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  rects(svg, [['rw-ground', 0, 16, 120, 1]]);
  for (let p = step; p < goal; p += step) rects(svg, [[p <= balance ? 'rw-gold' : 'rw-ground', SNOUT + (WALK * p) / goal, 17, 1, 2]]);
  rects(add(svg, 'g', { class: 'rw-loot' }), LOOT);
  rects(svg, BOX);
  rects(add(svg, 'g', { class: 'rw-lid-g' }), LID);
  const hog = add(svg, 'g', { class: 'rw-hog' });
  hog.style.setProperty('--from', `${WALK * shownAt}px`);
  hog.style.setProperty('--to', `${WALK * at}px`);
  standingHedgehog(hog);
  shownAt = at;
  return svg;
}
