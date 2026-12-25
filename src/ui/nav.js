// Screen changes asked for from inside a screen. app.js owns navigation and registers the handler.
import { el } from './dom.js';

let handler = () => {};
export function onGo(fn) { handler = fn; }
export function go(screenId) { handler(screenId); }

// The screens of one section as tabs.
function tabs(label, list, active) {
  const box = el('div', { className: 'money-tabs invest-tabs' });
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  for (const [id, text] of list) {
    const b = el('button', { type: 'button', text });
    b.setAttribute('aria-pressed', String(id === active));
    b.addEventListener('click', () => { if (id !== active) go(id); });
    box.append(b);
  }
  return box;
}

export const investTabs = (active) => tabs('หน้าในหมวดลงทุน', [['checkin', 'เช็กอิน'], ['record', 'บันทึก'], ['dashboard', 'ภาพรวม']], active);
export const moneyTabs = (active) => tabs('หน้าในหมวดเงิน', [['money', 'จ่ายจริง'], ['plan', 'แผน']], active);
