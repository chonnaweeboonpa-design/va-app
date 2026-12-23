// Decorative "make it rain" effect: pixel banknotes and coins fall over the screen for ~2 s.
// Lives on <body> (outside #app) so a re-render does not cut it off. Never intercepts input.
const NS = 'http://www.w3.org/2000/svg';
const PIECES = 26;
const LIFETIME_MS = 3800;

// [class, x, y, w, h] on a small pixel grid per kind.
const BILL = { box: '0 0 8 5', rects: [['rn-bill', 0, 0, 8, 5], ['rn-bill-dark', 1, 1, 6, 3], ['rn-bill', 3, 1, 2, 3], ['rn-bill-dark', 3, 2, 2, 1]] };
const COIN = { box: '0 0 5 5', rects: [['rn-coin', 1, 0, 3, 1], ['rn-coin', 0, 1, 5, 3], ['rn-coin', 1, 4, 3, 1], ['rn-coin-dark', 2, 1, 1, 3]] };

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

export function makeItRain() {
  if (typeof document === 'undefined' || reducedMotion()) return;
  for (const old of document.querySelectorAll('.rain')) old.remove();
  const layer = document.createElement('div');
  layer.className = 'rain';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < PIECES; i++) {
    const isBill = Math.random() < 0.6;
    const size = isBill ? 30 + Math.random() * 18 : 16 + Math.random() * 10;
    layer.append(piece(isBill ? BILL : COIN, {
      '--x': `${(Math.random() * 96).toFixed(1)}%`,
      '--s': `${size.toFixed(0)}px`,
      '--delay': `${(Math.random() * 0.9).toFixed(2)}s`,
      '--dur': `${(1.5 + Math.random() * 1.0).toFixed(2)}s`,
      '--sway': `${(Math.random() * 80 - 40).toFixed(0)}px`,
      '--rot': `${(Math.random() * 360 - 180).toFixed(0)}deg`,
    }));
  }
  document.body.append(layer);
  for (const m of document.querySelectorAll('.mascot')) {
    m.classList.add('cheer');
    setTimeout(() => m.classList.remove('cheer'), 2000);
  }
  setTimeout(() => layer.remove(), LIFETIME_MS);
}
