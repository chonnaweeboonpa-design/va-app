// Screen changes asked for from inside a screen. app.js owns navigation and registers the handler.
import { el } from './dom.js';

let handler = () => {};
export function onGo(fn) { handler = fn; }
export function go(screenId) { handler(screenId); }

const TABS = [['dashboard', 'ภาพรวม'], ['plancheck', 'ตรวจแผน']];

// The two halves of the overview: the dashboard and the plan check.
export function overviewTabs(active) {
  const box = el('div', { className: 'segmented overview-tabs' });
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'มุมมองภาพรวม');
  for (const [id, text] of TABS) {
    const b = el('button', { type: 'button', text });
    b.setAttribute('aria-pressed', String(id === active));
    b.addEventListener('click', () => { if (id !== active) go(id); });
    box.append(b);
  }
  return box;
}
