// Pure helpers for the build-mode ("เติม NDQ100") UI: status text and the Settings prefill values.
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// "40:60" from the fund weights (NDQ100 first, then SEMICON), never a hard-coded constant.
export function weightText(funds) {
  const total = funds.reduce((s, f) => s + f.weight, 0);
  return funds.map((f) => Math.round((f.weight / total) * 100)).join(':');
}

export const doneMessage = (funds) =>
  `NDQ100 ถึงสัดส่วน ${weightText(funds)} แล้ว ถ้าต้องการเริ่ม VA ของทั้งสองกอง ให้เลือกโหมดเต็มแผนและตั้งจุดเริ่มต้นใหม่ในหน้าตั้งค่า`;

// Default-weights text, exactly as in the spec.
export const DONE_MESSAGE = 'NDQ100 ถึงสัดส่วน 40:60 แล้ว ถ้าต้องการเริ่ม VA ของทั้งสองกอง ให้เลือกโหมดเต็มแผนและตั้งจุดเริ่มต้นใหม่ในหน้าตั้งค่า';

// build = computeMonth(...).build. Returns the lines to show in the status card (null = hide).
export function buildStatus(build, funds) {
  const now = `ตอนนี้ NDQ100 ${(build.shareNow * 100).toFixed(1)}%`;
  return {
    done: build.done,
    headline: `เติม NDQ100 ให้ถึงสัดส่วน ${weightText(funds)}`,
    nowLine: build.done ? now : `${now} ต้องการอีก ${fmt(build.needed)} บาท`,
    doneMessage: build.done ? doneMessage(funds) : null,
    unusedLine: build.unused > 0 ? `เหลือจากงบ ${fmt(build.unused)} บาท ไม่ได้ใช้ในเดือนนี้` : null,
  };
}

const usable = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

// Values to prefill the Settings start form from the latest check-in (by month) and today's date.
// Returns null when there is no check-in with a usable actual (the button is then disabled).
export function latestCheckinStart(checkins, todayStr) {
  const months = Object.keys(checkins && typeof checkins === 'object' ? checkins : {}).sort();
  if (!months.length) return null;
  const month = months[months.length - 1];
  const act = checkins[month] && typeof checkins[month].actual === 'object' && checkins[month].actual ? checkins[month].actual : {};
  const startValues = {};
  for (const [id, v] of Object.entries(act)) if (usable(v)) startValues[id] = v;
  if (!Object.keys(startValues).length) return null;
  return { month, startDate: todayStr, startValues };
}
