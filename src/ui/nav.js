// Screen changes asked for from inside a screen. app.js owns navigation and registers the handler.
import { el } from './dom.js';

let handler = () => {};
export function onGo(fn) { handler = fn; }
export function go(screenId) { handler(screenId); }

const TABS = [['checkin', 'เช็กอิน'], ['record', 'บันทึก'], ['dashboard', 'ภาพรวม']];

// The screens of the investing section.
export function investTabs(active) {
  const box = el('div', { className: 'money-tabs invest-tabs' });
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'หน้าในหมวดลงทุน');
  for (const [id, text] of TABS) {
    const b = el('button', { type: 'button', text });
    b.setAttribute('aria-pressed', String(id === active));
    b.addEventListener('click', () => { if (id !== active) go(id); });
    box.append(b);
  }
  return box;
}
