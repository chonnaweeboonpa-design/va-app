// Decorative effects: pixel banknotes and coins rain over the screen for ~2 s (with snow, hearts or water on
// festival days), and a burst of paper confetti for a finished month.
// Lives on <body> (outside #app) so a re-render does not cut it off. Never intercepts input.
import { lookFor } from '../core/mascotmood.js';
import { today } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const PIECES = 26;
const LIFETIME_MS = 3800;
const CONFETTI = 44;
const CONFETTI_MS = 3200;

// [class, x, y, w, h] on a small pixel grid per kind.
const BILL = { box: '0 0 8 5', rects: [['rn-bill', 0, 0, 8, 5], ['rn-bill-dark', 1, 1, 6, 3], ['rn-bill', 3, 1, 2, 3], ['rn-bill-dark', 3, 2, 2, 1]] };
const COIN = { box: '0 0 5 5', rects: [['rn-coin', 1, 0, 3, 1], ['rn-coin', 0, 1, 5, 3], ['rn-coin', 1, 4, 3, 1], ['rn-coin-dark', 2, 1, 1, 3]] };

// What falls along with the money on festival days.
const FESTIVE = {
  xmas: { box: '0 0 5 5', rects: [['rn-snow', 2, 0, 1, 5], ['rn-snow', 0, 2, 5, 1], ['rn-snow', 1, 1, 1, 1], ['rn-snow', 3, 1, 1, 1], ['rn-snow', 1, 3, 1, 1], ['rn-snow', 3, 3, 1, 1]] },
  valentine: { box: '0 0 5 5', rects: [['rn-heart', 0, 0, 2, 3], ['rn-heart', 3, 0, 2, 3], ['rn-heart', 1, 1, 3, 3], ['rn-heart', 2, 4, 1, 1]] },
  songkran: { box: '0 0 5 5', rects: [['rn-drop', 2, 0, 1, 2], ['rn-drop', 1, 2, 3, 3]] },
};

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function piece(kind, style) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', kind.box);
  svg.setAttribute('class', 'rain-piece');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('focusable', 'false');
  for (const [cls, x, y, w, h] of kind.rects) {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('class', cls);
    r.setAttribute('x', String(x));
    r.setAttribute('y', String(y));
    r.setAttribute('width', String(w));
    r.setAttribute('height', String(h));
    svg.append(r);
  }
  for (const [k, v] of Object.entries(style)) svg.style.setProperty(k, v);
  return svg;
}

// An empty layer over the page that removes itself; a new one replaces the old.
function newLayer(ms) {
  for (const old of document.querySelectorAll('.rain')) old.remove();
  const layer = document.createElement('div');
  layer.className = 'rain';
  layer.setAttribute('aria-hidden', 'true');
  setTimeout(() => layer.remove(), ms);
  return layer;
}

function cheer() {
  for (const m of document.querySelectorAll('.mascot')) {
    m.classList.add('cheer');
    setTimeout(() => m.classList.remove('cheer'), 2000);
  }
}

export function makeItRain() {
  if (typeof document === 'undefined' || reducedMotion()) return;
  const layer = newLayer(LIFETIME_MS);
  const extra = FESTIVE[lookFor(today())];
  for (let i = 0; i < PIECES; i++) {
    const isBill = Math.random() < 0.6;
    const size = isBill ? 30 + Math.random() * 18 : 16 + Math.random() * 10;
    layer.append(piece(extra && i % 2 ? extra : isBill ? BILL : COIN, {
      '--x': `${(Math.random() * 96).toFixed(1)}%`,
      '--s': `${size.toFixed(0)}px`,
      '--delay': `${(Math.random() * 0.9).toFixed(2)}s`,
      '--dur': `${(1.5 + Math.random() * 1.0).toFixed(2)}s`,
      '--sway': `${(Math.random() * 80 - 40).toFixed(0)}px`,
      '--rot': `${(Math.random() * 360 - 180).toFixed(0)}deg`,
    }));
  }
  document.body.append(layer);
  cheer();
}

// Paper confetti shot up from the middle of the screen: every task of the month is done.
export function celebrate() {
  if (typeof document === 'undefined' || reducedMotion()) return;
  const layer = newLayer(CONFETTI_MS);
  for (let i = 0; i < CONFETTI; i++) {
    const p = document.createElement('i');
    p.className = `confetti cf-${i % 5}`;
    const style = {
      '--dx': `${(Math.random() * 90 - 45).toFixed(1)}vw`,
      '--up': `${(-18 - Math.random() * 38).toFixed(1)}vh`,
      '--rot': `${(Math.random() * 1080 - 540).toFixed(0)}deg`,
      '--dur': `${(1.9 + Math.random() * 0.8).toFixed(2)}s`,
      '--delay': `${(Math.random() * 0.25).toFixed(2)}s`,
    };
    for (const [k, v] of Object.entries(style)) p.style.setProperty(k, v);
    layer.append(p);
  }
  document.body.append(layer);
  cheer();
}
