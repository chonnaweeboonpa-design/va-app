// One pixel coin per task of the month: gold when done, an empty slot when not. Decorative; the card says it in words.
const NS = 'http://www.w3.org/2000/svg';
const RECTS = [['', 1, 0, 3, 1], ['', 0, 1, 5, 3], ['', 1, 4, 3, 1], ['cr-dark', 2, 1, 1, 3]];

export function coinRow(tasks, fresh) {
  const row = document.createElement('div');
  row.className = 'coin-row';
  row.setAttribute('aria-hidden', 'true');
  let turn = 0;
  for (const t of tasks) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 5 5');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('class', t.done ? 'cr-coin got' : 'cr-coin');
    for (const [cls, x, y, w, h] of RECTS) {
      const r = document.createElementNS(NS, 'rect');
      for (const [k, v] of Object.entries({ class: cls, x, y, width: w, height: h })) r.setAttribute(k, String(v));
      svg.append(r);
    }
    if (fresh.includes(t.id)) {
      svg.classList.add('fresh');
      svg.style.animationDelay = `${0.35 + 0.18 * turn++}s`;
    }
    row.append(svg);
  }
  return row;
}
