// Reference price section (QQQM / SOXX) for the Overview screen. Information only; never part of the plan maths.
import { MAX_CSV_CHARS, parsePriceCsv, mergePrices, rangeSeries, priceStats, downsample } from '../core/prices.js';
import { fmtPct, fmtUsd, otherSymbolIn, previewSummary, staleMessage } from '../core/pricefmt.js';
import { loadPrices, savePrices, clearPrices } from '../storage/local.js';
import { el, today, fileButton } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const SYMBOLS = [
  { id: 'QQQM', label: 'QQQM · อ้างอิงของ KKP NDQ100-UH-E' },
  { id: 'SOXX', label: 'SOXX · อ้างอิงของ KKP SEMICON-H' },
];
const RANGES = [['1M', '1M'], ['3M', '3M'], ['6M', '6M'], ['1Y', '1Y'], ['ALL', 'ทั้งหมด']];
const MAX_POINTS = 400;
const CLEAR_WINDOW_MS = 4000;
const SECTION_NOTICE = 'ราคาปิดของ ETF เป็นดอลลาร์ ใช้ประกอบเท่านั้น ไม่ใช่ราคากองทุน KKP และไม่เข้าการคำนวณแผน';
const EMPTY_TEXT = 'ยังไม่มีข้อมูล เลือกไฟล์ CSV ด้านล่าง';
const WAITING_TEXT = 'เลือกไฟล์หรือวางข้อมูลก่อน แล้วปุ่ม "นำเข้า" จะกดได้';
// Phones label CSV files in several ways; a narrower list greys them out in the picker.
const CSV_TYPES = '.csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain';
const CHECK_DELAY_MS = 300;

// Selected range per symbol survives a re-render of the Overview screen.
const selectedRange = { QQQM: '1Y', SOXX: '1Y' };

function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

function dayNum(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

function priceChart(symbol, rangeLabel, series, plotted) {
  const W = 320;
  const H = 170;
  const L = 52;
  const R = 8;
  const T = 12;
  const B = 24;
  const lo = Math.min(...series.map((p) => p.close));
  const hi = Math.max(...series.map((p) => p.close));
  const span = hi - lo || Math.max(hi * 0.02, 0.01);
  const yMin = hi - lo ? lo : lo - span;
  const yMax = hi - lo ? hi : hi + span;
  const d0 = dayNum(series[0].date);
  const d1 = dayNum(series[series.length - 1].date);
  const x = (date) => (d1 === d0 ? (L + W - R) / 2 : L + ((dayNum(date) - d0) / (d1 - d0)) * (W - L - R));
  const y = (v) => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
  const first = series[0];
  const last = series[series.length - 1];
  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`,
    width: '100%',
    role: 'img',
    'aria-label': `กราฟราคาปิด ${symbol} ช่วง ${rangeLabel} ตั้งแต่ ${first.date} ถึง ${last.date} ราคาต่ำสุด ${fmtUsd(lo)} สูงสุด ${fmtUsd(hi)} ล่าสุด ${fmtUsd(last.close)}`,
  });
  root.append(svg('line', { x1: L, y1: H - B, x2: W - R, y2: H - B, class: 'ch-axis' }));
  root.append(svg('text', { x: L - 4, y: T + 3, 'font-size': 9, class: 'ch-t', 'text-anchor': 'end' }, fmtUsd(hi)));
  root.append(svg('text', { x: L - 4, y: H - B, 'font-size': 9, class: 'ch-t', 'text-anchor': 'end' }, fmtUsd(lo)));
  root.append(svg('text', { x: L, y: H - 8, 'font-size': 9, class: 'ch-t' }, first.date));
  if (series.length > 1) {
    root.append(svg('text', { x: W - R, y: H - 8, 'font-size': 9, class: 'ch-t', 'text-anchor': 'end' }, last.date));
  }
  if (plotted.length > 1) {
    root.append(svg('polyline', {
      points: plotted.map((p) => `${x(p.date).toFixed(1)},${y(p.close).toFixed(1)}`).join(' '),
      fill: 'none', class: 'ch-s-value', 'stroke-width': 1.5, 'stroke-linejoin': 'round',
    }));
  } else {
    root.append(svg('circle', { cx: x(plotted[0].date).toFixed(1), cy: y(plotted[0].close).toFixed(1), r: 3.5, class: 'ch-f-value' }));
  }
  return root;
}

function buildCard(symbol) {
  const card = el('div', { className: 'card price-card' }, el('strong', { text: symbol.label }));
  const rangeBar = el('div', { className: 'ranges' });
  const chartBox = el('div', { className: 'price-chart' });
  const statsBox = el('div', { className: 'price-stats' });
  card.append(rangeBar, chartBox, statsBox);

  const drawChart = () => {
    const rows = loadPrices(symbol.id);
    const key = selectedRange[symbol.id];
    const rangeLabel = (RANGES.find(([k]) => k === key) || RANGES[3])[1];
    for (const b of rangeBar.children) b.setAttribute('aria-pressed', String(b.dataset.range === key));
    chartBox.replaceChildren();
    statsBox.replaceChildren();
    const series = rangeSeries(rows, key);
    if (!series.length) {
      chartBox.append(el('div', { className: 'note', text: EMPTY_TEXT }));
      return;
    }
    chartBox.append(priceChart(symbol.id, rangeLabel, series, downsample(series, MAX_POINTS)));
    const st = priceStats(rows, key, today());
    if (!st) return;
    statsBox.append(el('div', { className: 'row' },
      el('span', { text: `ล่าสุด ${fmtUsd(st.last.close)} (${st.last.date})` }),
      el('span', { text: st.count > 1 ? `เปลี่ยนแปลงในช่วงนี้ ${fmtPct(st.changePct)}` : '' })));
    if (st.stale) statsBox.append(el('div', { className: 'warn', text: staleMessage(st.last.date) }));
  };

  for (const [key, label] of RANGES) {
    const b = el('button', { type: 'button', text: label });
    b.dataset.range = key;
    b.addEventListener('click', () => { selectedRange[symbol.id] = key; drawChart(); });
    rangeBar.append(b);
  }

  // Paste box
  const area = el('textarea', { rows: 5, placeholder: 'Date,Close\n2026-01-02,123.45' });
  area.id = `csv-${symbol.id}`;
  area.setAttribute('spellcheck', 'false');
  const areaLabel = el('label', { text: 'หรือวางข้อมูล CSV' });
  areaLabel.htmlFor = area.id;
  // Set while the text in the box came from a chosen file.
  let fileName = '';
  const pick = fileButton('เลือกไฟล์ CSV', CSV_TYPES, 'btn', async (file) => {
    status.textContent = '';
    if (file.size > MAX_CSV_CHARS * 3) { showFatal('ข้อมูลใหญ่เกินไป (เกิน 2 MB)'); return; }
    let text;
    try { text = await file.text(); } catch { showFatal('เปิดไฟล์นี้ไม่ได้'); return; }
    area.value = text;
    fileName = file.name;
    check();
  });
  const importBtn = el('button', { type: 'button', className: 'btn-primary', text: 'นำเข้า' });
  importBtn.disabled = true;
  const clearBtn = el('button', { type: 'button', className: 'btn-danger', text: 'ล้างข้อมูล' });
  const out = el('div', { className: 'price-preview' });
  const status = el('div', { className: 'note' });
  status.setAttribute('role', 'status');
  const btnRow = el('div', { className: 'price-actions' }, importBtn, clearBtn);
  card.append(pick, areaLabel, area, out, btnRow, status);

  let parsed = null;
  let clearTimer = null;
  let checkTimer = null;
  const disarmClear = () => {
    if (clearTimer) clearTimeout(clearTimer);
    clearTimer = null;
    clearBtn.textContent = 'ล้างข้อมูล';
  };
  const invalidatePreview = () => {
    clearTimeout(checkTimer);
    parsed = null;
    importBtn.disabled = true;
    out.replaceChildren(el('div', { className: 'note', text: WAITING_TEXT }));
  };
  const showFatal = (text) => {
    invalidatePreview();
    out.replaceChildren(el('div', { className: 'error', text }));
  };

  area.addEventListener('input', () => {
    invalidatePreview();
    fileName = '';
    status.textContent = '';
    checkTimer = setTimeout(check, CHECK_DELAY_MS);
  });

  // Reads the box and shows what would be imported; "นำเข้า" works only after this succeeds.
  function check() {
    invalidatePreview();
    if (area.value.trim() === '') return;
    const p = parsePriceCsv(area.value);
    const s = previewSummary(p, loadPrices(symbol.id), today());
    if (!s.ok) {
      showFatal(s.fatal);
      if (s.errorLines.length) out.append(el('div', { className: 'note', text: s.errorLines.join('\n') }));
      return;
    }
    parsed = p;
    importBtn.disabled = false;
    out.replaceChildren(
      el('div', { className: 'note', text: `พบ ${s.count} แถว ช่วงวันที่ ${s.from} ถึง ${s.to} ใช้คอลัมน์ ${s.column}` }),
      el('div', { className: 'note', text: `ใหม่ ${s.added} แถว อัปเดตค่าเดิม ${s.updated} แถว ไม่เปลี่ยน ${s.unchanged} แถว` }),
    );
    if (s.dateNote) out.append(el('div', { className: 'note', text: s.dateNote }));
    const other = otherSymbolIn(fileName, symbol.id, SYMBOLS.map((x) => x.id));
    if (other) out.append(el('div', { className: 'warn', text: `ชื่อไฟล์เป็นของ ${other} แต่ช่องนี้เป็นของ ${symbol.id} ตรวจว่าเลือกไฟล์ถูกก่อนนำเข้า` }));
    if (s.truncatedNote) out.append(el('div', { className: 'warn', text: s.truncatedNote }));
    if (s.errorCount > 0) {
      const more = s.moreErrors > 0 ? `\nและอีก ${s.moreErrors} แถว` : '';
      out.append(el('div', { className: 'warn', text: `ข้ามแถวที่ใช้ไม่ได้ ${s.errorCount} แถว\n${s.errorLines.join('\n')}${more}` }));
    }
    for (const w of s.warnings) out.append(el('div', { className: 'warn', text: w }));
  }

  importBtn.addEventListener('click', () => {
    if (!parsed || importBtn.disabled) return;
    const merged = mergePrices(loadPrices(symbol.id), parsed.rows);
    if (!savePrices(symbol.id, merged)) {
      status.textContent = 'บันทึกข้อมูลไม่สำเร็จ พื้นที่เก็บข้อมูลของเบราว์เซอร์อาจเต็มหรือถูกปิดไว้';
      return;
    }
    const n = parsed.rows.length;
    area.value = '';
    fileName = '';
    invalidatePreview();
    status.textContent = `นำเข้าแล้ว ${n} แถว`;
    drawChart();
  });

  clearBtn.addEventListener('click', () => {
    if (!clearTimer) {
      clearBtn.textContent = 'กดอีกครั้งเพื่อยืนยันการล้างข้อมูล';
      clearTimer = setTimeout(disarmClear, CLEAR_WINDOW_MS);
      return;
    }
    disarmClear();
    clearPrices(symbol.id);
    status.textContent = `ล้างข้อมูล ${symbol.id} แล้ว`;
    drawChart();
  });

  invalidatePreview();
  drawChart();
  return card;
}

export function renderPriceSection() {
  const sec = el('section', { className: 'price-section' },
    el('h2', { text: 'ราคาอ้างอิง' }),
    el('div', { className: 'note', text: SECTION_NOTICE }));
  for (const s of SYMBOLS) sec.append(buildCard(s));
  return sec;
}
