// Dashboard: target-vs-actual chart per fund, invested, profit/loss, 40:60 info bar.
import { DEFAULTS } from '../core/plan.js';
import { deriveState } from '../core/events.js';
import { investedByFund, profitLossFromEvents, targetSeries } from '../core/portfolio.js';
import { buildHistory } from '../core/history.js';
import { store } from '../store.js';
import { renderHistoryCard } from './historychart.js';
import { el, fmt, fmtSigned, countText } from './dom.js';
import { renderPriceSection } from './pricechart.js';
import { mascot } from './mascot.js';
import { overviewTabs } from './nav.js';

// A "N บาท" span whose number counts up to the new value.
const baht = (value, key) => {
  const s = el('span');
  countText(s, value, key, ' บาท');
  return s;
};

const NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

function chart(series) {
  const W = 320;
  const H = 170;
  const L = 8;
  const R = 8;
  const T = 14;
  const B = 24;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': 'กราฟเป้าหมายเทียบมูลค่าจริง' });
  const values = series.flatMap((p) => [p.target, p.actual]).filter((v) => v !== null);
  const max = Math.max(1, ...values);
  const x = (i) => (series.length <= 1 ? W / 2 : L + (i * (W - L - R)) / (series.length - 1));
  const y = (v) => T + (1 - v / max) * (H - T - B);
  root.append(svg('line', { x1: L, y1: H - B, x2: W - R, y2: H - B, class: 'ch-axis' }));
  root.append(svg('text', { x: L, y: 10, 'font-size': 9, class: 'ch-t' }, fmt(max)));
  if (series.length) {
    root.append(svg('text', { x: L, y: H - 8, 'font-size': 9, class: 'ch-t' }, series[0].month));
    if (series.length > 1) {
      root.append(svg('text', { x: W - R, y: H - 8, 'font-size': 9, class: 'ch-t', 'text-anchor': 'end' }, series[series.length - 1].month));
    }
  }
  const tPts = series.map((p, i) => `${x(i).toFixed(1)},${y(p.target).toFixed(1)}`).join(' ');
  if (series.length > 1) root.append(svg('polyline', { points: tPts, fill: 'none', class: 'ch-s-dtarget', 'stroke-width': 2, 'stroke-dasharray': '5 3' }));
  else if (series.length === 1) root.append(svg('circle', { cx: x(0), cy: y(series[0].target), r: 3, class: 'ch-f-dtarget' }));
  const aPts = [];
  series.forEach((p, i) => { if (p.actual !== null) aPts.push([x(i), y(p.actual)]); });
  if (aPts.length > 1) {
    root.append(svg('polyline', { points: aPts.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' '), fill: 'none', class: 'ch-s-dactual', 'stroke-width': 2 }));
  }
  for (const [cx, cy] of aPts) root.append(svg('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: 3.5, class: 'ch-f-dactual' }));
  return root;
}

function plText(v) {
  return v === null ? 'ยังไม่มีข้อมูลเช็กอิน' : `${fmtSigned(v)} บาท`;
}

function plClass(v) {
  return v === null ? '' : v >= 0 ? 'buy' : 'sell';
}

function fundCard(fund, state, inv, pl) {
  const card = el('div', { className: 'card' }, el('strong', { text: fund.name }));
  const series = targetSeries(fund.id, state.settings, state.checkins);
  card.append(chart(series));
  card.append(el('div', { className: 'legend note' },
    el('span', { className: 'key-dtarget hc-key' }, el('span', { className: 'hc-swatch hc-dash hc-dash-blue' }), el('span', { text: 'เป้าหมาย' })),
    el('span', { className: 'key-dactual hc-key' }, el('span', { className: 'hc-swatch sw-dactual' }), el('span', { text: 'มูลค่าที่กรอกตอนเช็กอิน' }))));
  card.append(
    el('div', { className: 'row' }, el('span', { text: 'เงินลงทุนสะสม (ซื้อ-ขาย)' }), baht(inv[fund.id], `inv-${fund.id}`)),
    el('div', { className: 'row' }, el('span', { text: `กำไร/ขาดทุน${pl.asOfMonth ? ` (ณ เช็กอินเดือน ${pl.asOfMonth})` : ''}` }), el('span', { className: plClass(pl[fund.id].pl), text: plText(pl[fund.id].pl) })),
  );
  return card;
}

function gapBar(pl) {
  const [a, b] = DEFAULTS.funds;
  const va = pl[a.id].value;
  const vb = pl[b.id].value;
  const box = el('div', { className: 'card' }, el('strong', { text: 'สัดส่วนจริง เทียบ 40:60' }));
  if (va === null || vb === null || va + vb <= 0) {
    box.append(el('div', { className: 'note', text: 'ยังไม่มีมูลค่า' }));
  } else {
    const pa = (va / (va + vb)) * 100;
    const sa = el('span', { className: 'a' });
    const sb = el('span', { className: 'b' });
    sa.style.width = `${pa}%`;
    sb.style.width = `${100 - pa}%`;
    box.append(
      el('div', { className: 'bar' }, sa, sb),
      el('div', { className: 'bar-label' },
        el('span', { text: `${a.id} ${pa.toFixed(1)}% (เป้า 40%)` }),
        el('span', { text: `${b.id} ${(100 - pa).toFixed(1)}% (เป้า 60%)` })),
    );
  }
  box.append(el('div', { className: 'note', text: 'ข้อมูลเท่านั้น ไม่ได้แนะนำให้ปรับ' }));
  return box;
}

export function renderDashboard(root) {
  const state = deriveState(store.events);
  root.replaceChildren();
  root.append(el('h1', { text: 'ภาพรวม' }), overviewTabs('dashboard'), mascot());
  const inv = investedByFund(state.trades);
  const pl = profitLossFromEvents(store.events);
  const asOf = pl.asOfMonth ? ` (ณ เช็กอินเดือน ${pl.asOfMonth})` : '';

  root.append(renderHistoryCard(buildHistory(state, state.settings)));
  for (const f of DEFAULTS.funds) root.append(fundCard(f, state, inv, pl));

  root.append(el('div', { className: 'card' },
    el('strong', { text: 'รวมทุกกอง' }),
    el('div', { className: 'row' }, el('span', { text: 'เงินลงทุนสะสม (ซื้อ-ขาย)' }), baht(inv.total, 'inv-total')),
    el('div', { className: 'row' }, el('span', { text: `กำไร/ขาดทุน${asOf}` }), el('span', { className: plClass(pl.total.pl), text: plText(pl.total.pl) })),
    el('div', { className: 'note', text: 'กำไร/ขาดทุน = มูลค่าจากเช็กอินล่าสุด − (มูลค่าเริ่มต้น + ยอดซื้อ − ยอดขาย) นับเฉพาะรายการที่บันทึกก่อนหรือพร้อมเช็กอินนั้น รายการที่บันทึกหลังเช็กอินจะยังไม่นับจนกว่าจะเช็กอินครั้งถัดไป' }),
  ));
  root.append(gapBar(pl));
  root.append(renderPriceSection());
}
