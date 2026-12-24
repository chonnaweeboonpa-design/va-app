// What the hedgehog wears and says. Pure: the caller passes the local date, the hour and what is left to do.
// It talks about the time of day and the to-do list only, never about money going up or down.

// [look, first day, last day] as MM-DD, both included.
const LOOKS = [
  ['newyear', '12-31', '12-31'], ['newyear', '01-01', '01-03'],
  ['valentine', '02-14', '02-14'], ['songkran', '04-13', '04-15'], ['xmas', '12-15', '12-30'],
];
// Greetings for the days themselves; a look can start earlier than its festival.
const FESTIVE = [
  ['12-24', '12-25', 'เมอร์รี่คริสต์มาส'], ['12-31', '12-31', 'สวัสดีปีใหม่'], ['01-01', '01-03', 'สวัสดีปีใหม่'],
  ['02-14', '02-14', 'สุขสันต์วันวาเลนไทน์'], ['04-13', '04-15', 'สุขสันต์วันสงกรานต์'],
];
const HOURS = [[5, 'สวัสดีตอนดึก'], [12, 'สวัสดีตอนเช้า'], [16, 'สวัสดีตอนบ่าย'], [19, 'สวัสดีตอนเย็น'], [24, 'สวัสดีตอนค่ำ']];

export function lookFor(date) {
  const day = date.slice(5);
  const hit = LOOKS.find(([, from, to]) => day >= from && day <= to);
  return hit ? hit[0] : null;
}

export const isAsleep = (hour) => hour < 5;

// `left` is how many of this month's tasks are still open. Plain spaces are where the bubble may start a new line.
export function greeting({ date, hour, left }) {
  const day = date.slice(5);
  const festive = FESTIVE.find(([from, to]) => day >= from && day <= to);
  const hello = festive ? festive[2] : HOURS.find(([until]) => hour < until)[1];
  return `${hello} ${left > 0 ? `เดือนนี้เหลืออีก\u00a0${left}\u00a0อย่าง` : 'เดือนนี้เสร็จครบแล้ว พักได้เลย'}`;
}

// A random index below `count` that is not `last` (-1 when nothing was picked before).
export function pickOther(count, last, random = Math.random) {
  if (last < 0) return Math.floor(random() * count);
  const i = Math.floor(random() * (count - 1));
  return i < last ? i : i + 1;
}
