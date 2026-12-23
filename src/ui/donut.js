// Donut of spending groups. Colours: six slots for the largest named groups, grey for everything else.
const SLOTS = 6;

const isColoured = (g) => g.name !== '' && g.amount > 0;

// Colour slot of groups[index]; `groups` is sorted largest first.
export function slotOf(groups, index) {
  if (!isColoured(groups[index])) return 'other';
  const rank = groups.slice(0, index).filter(isColoured).length;
  return rank < SLOTS ? rank : 'other';
}

export const positiveTotal = (groups) => groups.reduce((s, g) => s + Math.max(0, g.amount), 0);

// -> [{ share, slot }] in drawing order, the combined grey part last. Zero and negative groups are not drawn.
export function donutParts(groups) {
  const total = positiveTotal(groups);
  if (total <= 0) return [];
  const parts = [];
  let other = 0;
  groups.forEach((g, i) => {
    if (g.amount <= 0) return;
    const slot = slotOf(groups, i);
    if (slot === 'other') other += g.amount; else parts.push({ share: g.amount / total, slot });
  });
  if (other > 0) parts.push({ share: other / total, slot: 'other' });
  return parts;
}

const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

// The ring with a label and the total (already formatted) in the middle.
export function donut(groups, label, totalText) {
  const root = svg('svg', { viewBox: '0 0 240 240', class: 'donut', role: 'img', 'aria-label': `${label} ${totalText} บาท` });
  const ring = { cx: 120, cy: 120, r: 98, fill: 'none', 'stroke-width': 26, pathLength: 100 };
  const arcs = svg('g', { transform: 'rotate(-90 120 120)' });
  const parts = donutParts(groups);
  if (parts.length === 0) arcs.append(svg('circle', { ...ring, class: 'donut-empty' }));
  const gap = parts.length > 1 ? 0.6 : 0;
  let start = 0;
  for (const p of parts) {
    const size = p.share * 100;
    const drawn = Math.max(0.2, size - gap);
    arcs.append(svg('circle', { ...ring, class: `cat-${p.slot}`, 'stroke-dasharray': `${drawn} ${100 - drawn}`, 'stroke-dashoffset': -start }));
    start += size;
  }
  root.append(arcs,
    svg('text', { x: 120, y: 100, 'text-anchor': 'middle', class: 'donut-label' }, label),
    svg('text', { x: 120, y: 128, 'text-anchor': 'middle', class: 'donut-total' }, totalText),
    svg('text', { x: 120, y: 150, 'text-anchor': 'middle', class: 'donut-label' }, 'บาท'));
  return root;
}
