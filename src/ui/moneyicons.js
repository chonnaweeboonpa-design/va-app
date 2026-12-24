// Own line icons for spending groups, picked by a keyword in the group's name.
const RULES = [
  ['card', /loan|\bcards?\b|debt|บัตร|หนี้|ผ่อน/i],
  ['food', /food|drink|อาหาร|เครื่องดื่ม|กาแฟ/i],
  ['home', /home|utilit|rent|บ้าน|ค่าเช่า|ค่าน้ำ|ค่าไฟ/i],
  ['bag', /shop|ช้อป|ของใช้/i],
  ['heart', /health|wellness|สุขภาพ|หมอ|ยา$/i],
  ['car', /transport|\bcar\b|travel|เดินทาง|น้ำมัน|^รถ/i],
  ['film', /entertain|บันเทิง|เกม/i],
  ['cap', /educat|เรียน|หนังสือ/i],
  ['gift', /giving|gift|donat|บริจาค|ของขวัญ/i],
  ['shirt', /laundry|cloth|ซัก|เสื้อ/i],
];

export function iconFor(name) {
  if (name === '') return 'none';
  const rule = RULES.find(([, re]) => re.test(name));
  return rule ? rule[0] : 'label';
}

// 24px grid, stroke only. Fixed literals, never data-derived.
const PATHS = {
  card: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5zM3 10h18M7 14.5h3',
  food: 'M4 11h16a8 8 0 0 1-16 0zM9 21h6M9 4v3M13 4v3',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
  bag: 'M5 8h14l-1 13H6zM9 10V6a3 3 0 0 1 6 0v4',
  heart: 'M12 20s-8-4.8-8-10.5A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.5C20 15.2 12 20 12 20z',
  car: 'M4 17v-5l2-5h12l2 5v5zM4 12h16M6 17v2M18 17v2M7.5 14.5h1M15.5 14.5h1',
  film: 'M4 6h16v12H4zM10 9.5v5l4-2.5z',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5',
  gift: 'M5 11h14v9H5zM3.5 7h17v4h-17zM12 7v13M12 7C7 7 7 3 9.5 3S12 7 12 7zM12 7c5 0 5-4 2.5-4S12 7 12 7z',
  shirt: 'M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0z',
  label: 'M4 4h7l9 9-7 7-9-9zM8 8h.01',
  hash: 'M5 9h14M5 15h14M10 4L8 20M16 4l-2 16',
  none: 'M6 12h.01M12 12h.01M18 12h.01',
  in: 'M12 5v14M6 13l6 6 6-6',
  out: 'M12 19V5M6 11l6-6 6 6',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  done: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 12.5l2.7 2.7L16 9.5',
  todo: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5',
  eyeOff: 'M4 4l16 16M9.5 5.9A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.2 7.6A15.5 15.5 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-1M10 10.3a2.5 2.5 0 0 0 3.6 3.5',
};

export function moneyIcon(id) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  s.setAttribute('class', 'icon');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[id] || PATHS.label);
  s.append(p);
  return s;
}
