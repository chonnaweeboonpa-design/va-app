// Small DOM helpers. User-entered values go through textContent / .value only.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  const { className, text, ...rest } = props;
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  Object.assign(node, rest);
  for (const c of children) if (c) node.append(c);
  return node;
}

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
// Always two decimals (satang).
export const fmt2 = (n) => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtSigned = (n) => (n > 0 ? '+' : '') + fmt(n);

// Blank / non-numeric -> null.
export function parseNum(s) {
  const t = String(s).trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Writes `${fmt(value)}${suffix}` into node, counting up/down from the last value shown under `key`
// (0 the first time). The final text is always exact; reduced-motion users get it immediately.
const shownNumbers = new Map();
export function countText(node, value, key, suffix = '') {
  const to = Math.round(value);
  const from = shownNumbers.has(key) ? shownNumbers.get(key) : 0;
  shownNumbers.set(key, to);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (from === to || reduced || typeof requestAnimationFrame !== 'function') {
    node.textContent = `${fmt(to)}${suffix}`;
    return;
  }
  node.textContent = `${fmt(from)}${suffix}`;
  const DURATION = 400;
  let t0 = null;
  const step = (t) => {
    if (!node.isConnected) return;
    if (t0 === null) t0 = t;
    const p = Math.min(1, (t - t0) / DURATION);
    const eased = 1 - (1 - p) ** 3;
    node.textContent = `${fmt(from + (to - from) * eased)}${suffix}`;
    if (p < 1) requestAnimationFrame(step); else node.textContent = `${fmt(to)}${suffix}`;
  };
  requestAnimationFrame(step);
}

// Hands the user a text file made on this device.
export function download(filename, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function today() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Button that opens the file picker and hands over the chosen File. The input is emptied after every
// choice so the same file can be picked again. data-dirty: a sync must not redraw the screen meanwhile.
export function fileButton(label, accept, className, onFile) {
  const input = el('input', { type: 'file', accept });
  input.hidden = true;
  const btn = el('button', { type: 'button', className, text: label });
  btn.dataset.dirty = '1';
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (file) onFile(file);
    input.value = '';
  });
  return el('div', {}, btn, input);
}

// Label + control pair with a real for/id association (ids are unique per page load).
let fieldSeq = 0;
export function field(labelText, control, hint) {
  fieldSeq += 1;
  const id = `fld-${fieldSeq}`;
  control.id = id;
  const label = el('label', { text: labelText });
  label.htmlFor = id;
  const box = el('div', { className: 'field' }, label, control);
  if (hint) box.append(hint);
  return box;
}

// Static arrow icon (no data in the markup). dir: 'buy' (up) | 'sell' (down) | 'none' (dash).
export function arrowIcon(dir) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  s.setAttribute('class', 'icon');
  const p = document.createElementNS(NS, 'path');
  const d = { buy: 'M12 19V5M5 12l7-7 7 7', sell: 'M12 5v14M5 12l7 7 7-7', none: 'M6 12h12' };
  p.setAttribute('d', d[dir] || d.none);
  s.append(p);
  return s;
}
