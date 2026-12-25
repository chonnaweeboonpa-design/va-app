// App entry: re-exports the store, mounts screens and navigation.
import { store, hasNewEvents } from '../store.js';
import { renderHome } from './home.js';
import { renderBalances, balancesNavsArrived } from './balances.js';
import { renderCheckin, navsArrived } from './checkin.js';
import { renderMoney } from './money.js';
import { renderPlan } from './moneyplan.js';
import { renderRecord } from './record.js';
import { renderDashboard } from './dashboard.js';
import { renderDebtScreen } from './debt.js';
import { renderSettings } from './settings.js';
import { onGo } from './nav.js';
import { createGithubStore } from '../storage/github.js';
import { getToken, setToken, corruptCopy, clearCorruptCopy, saveNavs } from '../storage/local.js';
import { mergeEvents, deriveState } from '../core/events.js';
import { decideRender } from '../core/renderdecision.js';
import { shouldAutoSync } from '../core/autosync.js';
import { el, download } from './dom.js';

export { store } from '../store.js';

// [id, label, render, parent]: a screen with a parent has no tab of its own; its parent's tab stays active.
const SCREENS = [
  ['home', 'หน้าแรก', renderHome],
  ['money', 'เงิน', renderMoney],
  ['checkin', 'ลงทุน', renderCheckin],
  ['debt', 'หนี้', renderDebtScreen],
  ['settings', 'ตั้งค่า', renderSettings],
  ['balances', 'ยอดบัญชี', renderBalances, 'home'],
  ['plan', 'แผนเงิน', renderPlan, 'money'],
  ['record', 'บันทึก', renderRecord, 'checkin'],
  ['dashboard', 'ภาพรวม', renderDashboard, 'checkin'],
];

// Static tab icons (24px grid, 1.75 stroke set in CSS). Fixed literals, never data-derived.
const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  home: [['path', { d: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6' }]],
  checkin: [['path', { d: 'M5 20V10M12 20V4M19 20v-7' }]],
  debt: [['path', { d: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5zM3 10h18M7 14.5h3' }]],
  money: [['path', { d: 'M4 7.5V18a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1 0-4h11v4' }], ['path', { d: 'M16 14.5h.01' }]],
  settings: [['path', { d: 'M4 7h10M18 7h2M4 17h2M10 17h10' }], ['circle', { cx: 16, cy: 7, r: 2 }], ['circle', { cx: 8, cy: 17, r: 2 }]],
};

function makeIcon(id) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  for (const [tag, attrs] of ICONS[id] || []) {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    s.append(n);
  }
  return s;
}

const LABELS = {
  synced: 'ซิงค์แล้ว',
  offline: 'ยังไม่ได้ซิงค์',
  auth: 'token ใช้ไม่ได้',
  none: 'ยังไม่ได้เชื่อม GitHub',
  error: 'ซิงค์ผิดพลาด',
};

function readConfig() {
  try {
    const c = JSON.parse(localStorage.getItem('va.github') || 'null');
    if (c && typeof c.owner === 'string' && typeof c.repo === 'string' && c.owner && c.repo) return c;
  } catch { /* ignore corrupt config */ }
  return null;
}

function setStatus(key) {
  const node = document.getElementById('sync-status');
  if (!node) return;
  node.textContent = LABELS[key] || LABELS.error;
  node.classList.toggle('ok', key === 'synced');
  node.classList.toggle('bad', key === 'auth' || key === 'error');
}

// Shown while a copy of unreadable local data exists; deleting it takes a second tap.
function corruptBanner() {
  const box = el('div', { className: 'warn app-banner' },
    el('div', { text: 'ข้อมูลเดิมในเครื่องนี้อ่านไม่ได้ แอปเก็บสำเนาไว้ให้แล้ว' }));
  const save = el('button', { type: 'button', className: 'btn', text: 'ดาวน์โหลดสำเนา' });
  save.addEventListener('click', () => download('va-data-corrupt.txt', 'text/plain;charset=utf-8', corruptCopy() || ''));
  const drop = el('button', { type: 'button', className: 'btn', text: 'ลบสำเนา' });
  let asked = false;
  drop.addEventListener('click', () => {
    if (!asked) {
      asked = true;
      drop.textContent = 'ยืนยันลบสำเนา';
      drop.className = 'btn-danger';
      return;
    }
    clearCorruptCopy();
    box.remove();
  });
  box.append(save, drop);
  return box;
}

// True when a field inside `root` currently has focus.
function focusInside(root) {
  const active = document.activeElement;
  return !!(root && active && root.contains(active) && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName));
}

// Screen state shared by render(), the sync decision and the refresh banner.
let current = 'home';
// Set only by real user input/change events inside the screen; reset on every render.
let dirty = false;
let refreshBanner = null;
// Syncs run one at a time; failures never touch local data.
let chain = Promise.resolve();
let lastSyncAt = null;
// Redraws the open screen; set once the screens are mounted.
let redraw = () => {};
let lastNavAt = 0;
const NAV_EVERY_MS = 10 * 60 * 1000;

// Reads nav.json (written by the job in the data repo). Any failure keeps the NAV already on this device.
async function refreshNavs(cfg, token) {
  if (Date.now() - lastNavAt < NAV_EVERY_MS) return;
  lastNavAt = Date.now();
  const raw = await createGithubStore({ owner: cfg.owner, repo: cfg.repo, path: 'nav.json', token }).readJson();
  if (!raw) { lastNavAt = 0; return; }
  if (!saveNavs(raw)) return;
  // A form being filled in is never redrawn; it only gets what the new NAV can fill in.
  if (current === 'checkin') navsArrived();
  else if (current === 'balances') balancesNavsArrived();
  else if (current === 'dashboard') redraw();
  else if (current === 'record' && !dirty && !focusInside(document.getElementById('app'))) redraw();
}
function sync() {
  lastSyncAt = Date.now();
  chain = chain.then(async () => {
    const cfg = readConfig();
    const token = getToken();
    if (!cfg || !token) return setStatus('none');
    try {
      const gh = createGithubStore({ owner: cfg.owner, repo: cfg.repo, token });
      const r = await gh.push(store.events);
      if (r.ok) {
        // Events added while the request was in flight are re-merged so none are lost.
        const merged = mergeEvents(r.events, store.events);
        if (hasNewEvents(store.events, merged)) {
          const hadSettings = !!deriveState(store.events).settings.startValues;
          const action = decideRender({
            dirty,
            focusInside: focusInside(document.getElementById('app')),
            hasNewEvents: true,
            screen: current === 'checkin' && !hadSettings ? 'setup' : current,
            settingsExistNow: !!deriveState(merged).settings.startValues,
          });
          // Never re-render under the user's hands: keep the screen and offer a tap-to-refresh banner.
          store.replace(merged, { silent: action === 'banner' });
          if (action === 'banner' && refreshBanner) refreshBanner.hidden = false;
        }
        setStatus('synced');
        await refreshNavs(cfg, token);
      } else setStatus(r.status);
    } catch {
      setStatus('error');
    }
  });
  return chain;
}

function initGithubPanel() {
  const owner = document.getElementById('gh-owner');
  const repo = document.getElementById('gh-repo');
  const tokenInput = document.getElementById('gh-token');
  const save = document.getElementById('gh-save');
  const cfg = readConfig();
  setStatus(cfg && getToken() ? 'offline' : 'none');
  if (!owner || !repo || !tokenInput || !save) return;
  if (cfg) { owner.value = cfg.owner; repo.value = cfg.repo; }
  save.addEventListener('click', () => {
    const o = owner.value.trim();
    const r = repo.value.trim();
    if (!o || !r) { tokenInput.value = ''; return setStatus('error'); }
    localStorage.setItem('va.github', JSON.stringify({ owner: o, repo: r }));
    if (tokenInput.value) setToken(tokenInput.value.trim());
    tokenInput.value = '';
    sync();
  });
  // Sync after every add and import (not after replace, which would loop).
  store.onLocalChange(() => sync());
  if (cfg && getToken()) sync();
  const auto = (reason) => { if (shouldAutoSync(reason, Date.now(), lastSyncAt)) sync(); };
  window.addEventListener('online', () => auto('online'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') auto('visible'); });
}

const root = document.getElementById('app');
const nav = document.getElementById('nav');
if (root) {
  const buttons = {};

  // `mode === 'enter'` (first load, tab switch) plays the entrance animation; other re-renders stay still.
  const render = (mode) => {
    root.classList.remove('enter');
    const screen = SCREENS.find(([id]) => id === current) || SCREENS[0];
    for (const [id, btn] of Object.entries(buttons)) {
      const active = id === (screen[3] || current);
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    }
    dirty = false;
    if (refreshBanner) refreshBanner.hidden = true;
    screen[2](root);
    if (mode === 'enter') root.classList.add('enter');
  };

  refreshBanner = document.createElement('button');
  refreshBanner.type = 'button';
  refreshBanner.className = 'warn refresh-banner';
  refreshBanner.textContent = 'มีข้อมูลใหม่จากอีกเครื่อง แตะเพื่อรีเฟรช';
  refreshBanner.hidden = true;
  refreshBanner.addEventListener('click', () => render());
  root.before(refreshBanner);
  if (corruptCopy() !== null) root.before(corruptBanner());
  const saveError = el('div', { className: 'error app-banner', text: 'บันทึกลงเครื่องไม่สำเร็จ พื้นที่อาจเต็ม ข้อมูลที่พิมพ์ยังอยู่ ลองใหม่อีกครั้ง' });
  saveError.setAttribute('role', 'alert');
  saveError.hidden = true;
  root.before(saveError);
  store.onSaveError(() => {
    saveError.hidden = false;
    saveError.scrollIntoView({ block: 'center' }); // the save button may be far below it
  });
  // Only real user events mark the form as edited (programmatic prefill never fires these).
  for (const type of ['input', 'change']) root.addEventListener(type, (e) => { if (e.isTrusted) dirty = true; });
  // A real click on a button that prefills fields (data-dirty) counts as an edit too, so a sync keeps it.
  root.addEventListener('click', (e) => {
    if (e.isTrusted && e.target instanceof Element && e.target.closest('[data-dirty]')) dirty = true;
  });

  // A new screen starts at its top, not where the last one was scrolled to.
  const open = (id) => {
    const moved = id !== current;
    current = id;
    render('enter');
    if (moved) window.scrollTo(0, 0);
  };

  if (nav) {
    for (const [id, label, , parent] of SCREENS) {
      if (parent) continue;
      const b = document.createElement('button');
      b.type = 'button';
      const text = document.createElement('span');
      text.textContent = label;
      b.append(makeIcon(id), text);
      b.addEventListener('click', () => open(id));
      buttons[id] = b;
      nav.append(b);
    }
  }

  redraw = render;
  onGo(open);
  render('enter');
  store.subscribe(() => { saveError.hidden = true; render(); });
  initGithubPanel();
}
