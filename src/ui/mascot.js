// Decorative pixel pygmy hedgehog carrying a coin. Static literals only (no data in the markup); colours live in CSS.
// Poses: idle bob, blink, sniff, little shuffle-walk; while it rains it curls into a spiky ball and rolls.
// It dresses up on festival days, sleeps after midnight, and talks in a speech bubble.
import { lookFor, isAsleep, greeting, pickOther } from '../core/mascotmood.js';
import { makeItRain } from './rain.js';
import { el, today } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';

// [class, x, y, width, height] on a 24x16 pixel grid; the feet rest on the top edge of the first card.
const BODY = [
  // spiny back, widest at rows 7-10
  ['mc-spike', 6, 5, 7, 1], ['mc-spike', 4, 6, 11, 1], ['mc-spike', 3, 7, 13, 4], ['mc-spike', 4, 11, 11, 1],
  ['mc-spike-light', 7, 5, 1, 1], ['mc-spike-light', 10, 6, 1, 1], ['mc-spike-light', 5, 7, 1, 1],
  ['mc-spike-light', 8, 8, 1, 1], ['mc-spike-light', 12, 7, 1, 1], ['mc-spike-light', 14, 9, 1, 1],
  ['mc-spike-light', 4, 10, 1, 1], ['mc-spike-light', 10, 10, 1, 1], ['mc-spike-light', 7, 11, 1, 1],
  ['mc-body', 5, 12, 9, 2],
];
const HEAD = [
  ['mc-body', 14, 8, 5, 5],
  ['mc-snout', 19, 10, 2, 2],
  ['mc-nose', 20, 10, 1, 1],
  ['mc-dark', 14, 7, 2, 1],
  ['mc-eye', 17, 9, 1, 1],
  // Open mouth, only shown while yawning.
  ['mc-mouth', 18, 12, 3, 2], ['mc-tongue', 19, 13, 1, 1],
];
// Dizzy star: a small plus drawn at the ring centre above the head; CSS moves three of them around it.
const STAR = [['mc-starpix', 16, 5, 1, 3], ['mc-starpix', 15, 6, 3, 1]];
const LEGS_A = [['mc-leg', 5, 14, 2, 2], ['mc-leg', 12, 14, 2, 2]];
const LEGS_B = [['mc-leg', 9, 14, 2, 2], ['mc-leg', 16, 14, 2, 2]];
// Curled-up pose: an 11x11 round spiky ball (columns 6-16, rows 5-15, so it touches the ground row and
// stays inside it while rolling) with light flecks so the roll is visible.
const BALL_LEFT = 6; // grid columns of empty space left of the ball
const BALL = [
  ['mc-spike', 9, 5, 5, 1], ['mc-spike', 7, 6, 9, 1], ['mc-spike', 6, 7, 11, 7],
  ['mc-spike', 7, 14, 9, 1], ['mc-spike', 9, 15, 5, 1],
  ['mc-spike-light', 8, 8, 1, 1], ['mc-spike-light', 12, 7, 1, 1], ['mc-spike-light', 14, 9, 1, 1],
  ['mc-spike-light', 7, 11, 1, 1], ['mc-spike-light', 11, 11, 1, 1], ['mc-spike-light', 13, 13, 1, 1],
  ['mc-spike-light', 9, 14, 1, 1],
];
const COIN = [
  ['mc-coin', 15, 0, 3, 1], ['mc-coin', 14, 1, 5, 3], ['mc-coin', 15, 4, 3, 1],
  ['mc-coin-dark', 16, 1, 1, 3],
];
// Headwear, drawn as part of the head (rows 2-7, just above the eyes). On festival days the coin floats higher.
const cap = (cls) => [[cls, 15, 3, 3, 1], [cls, 14, 4, 4, 1], [cls, 14, 5, 5, 2], ['mc-hat-white', 12, 4, 2, 2], ['mc-hat-white', 13, 7, 7, 1]];
const HATS = {
  xmas: cap('mc-hat-red'),
  newyear: [['mc-hat-gold', 16, 2, 1, 1], ['mc-hat-violet', 16, 3, 1, 1], ['mc-hat-gold', 15, 4, 3, 1], ['mc-hat-violet', 15, 5, 3, 1], ['mc-hat-gold', 14, 6, 5, 1], ['mc-hat-violet', 14, 7, 5, 1]],
  valentine: [['mc-hat-pink', 14, 2, 2, 2], ['mc-hat-pink', 17, 2, 2, 2], ['mc-hat-pink', 14, 3, 5, 2], ['mc-hat-pink', 15, 5, 3, 1], ['mc-hat-pink', 16, 6, 1, 1]],
  songkran: [['mc-hat-pink', 14, 3, 1, 5], ['mc-hat-pink', 13, 4, 3, 3], ['mc-hat-pink', 12, 5, 5, 1], ['mc-hat-gold', 14, 5, 1, 1], ['mc-leaf', 16, 6, 2, 1]],
};
const NIGHTCAP = cap('mc-hat-blue');
// Paw held over the eye while the amounts are hidden.
const PAW = [['mc-dark', 16, 8, 3, 3], ['mc-leg', 17, 11, 1, 2]];
const ZED = [['mc-zed', 0, 0, 3, 1], ['mc-zed', 1, 1, 1, 1], ['mc-zed', 0, 2, 3, 1]];
// Strawberry in front of the snout, one group per bite, and the heart that follows it.
const BITES = [
  [['mc-berry', 21, 11, 1, 2]],
  [['mc-berry', 22, 11, 1, 3], ['mc-leaf', 22, 10, 1, 1]],
  [['mc-berry', 23, 11, 1, 2], ['mc-leaf', 23, 10, 1, 1]],
];
const HEART = [['mc-hat-pink', 20, 4, 1, 2], ['mc-hat-pink', 22, 4, 1, 2], ['mc-hat-pink', 21, 5, 1, 2]];
const SPARKS = [[2, 3, 0], [21, 4, 1], [8, 1, 2], [22, 13, 3]];

function rect(parent, [cls, x, y, w, h]) {
  const r = document.createElementNS(NS, 'rect');
  r.setAttribute('class', cls);
  r.setAttribute('x', String(x));
  r.setAttribute('y', String(y));
  r.setAttribute('width', String(w));
  r.setAttribute('height', String(h));
  parent.append(r);
}

function group(parent, cls, items) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', cls);
  for (const p of items) rect(g, p);
  parent.append(g);
  return g;
}

function emptyGroup(parent, cls) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', cls);
  parent.append(g);
  return g;
}

// The hedgehog standing still, dressed for the day, for other drawings.
export function standingHedgehog(parent) {
  for (const p of [...BODY, ...HEAD, ...LEGS_A, ...LEGS_B, ...(HATS[lookFor(today())] || [])]) rect(parent, p);
}

// What it answers when tapped.
const LINES = ['จั๊กจี้นะ', 'ระวังหนามนะ', 'ขอสตรอว์เบอร์รีหน่อย', 'ม้วนตัวให้ดูอีกไหม', 'เหรียญนี้ของเม่นนะ', 'วันนี้กลิ้งไปหลายรอบแล้ว', 'ดีใจที่แวะมา'];
const WOKEN = 'หืม… ตื่นแล้ว';
let lastLine = -1;
let lastGreeting = '';
// Tapped awake at night: until this time it stays up, also on other screens.
let awakeUntil = 0;
const AWAKE_MS = 120000;
const asleep = () => isAsleep(new Date().getHours()) && Date.now() > awakeUntil;

// left: open tasks of the month, for the greeting (home only). shy: amounts are hidden, so it covers its eyes.
// line: something to say now instead of the greeting.
export function mascot({ left = null, shy = false, line = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'mascot';
  wrap.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 16');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const hog = emptyGroup(svg, 'mc-hog');
  // Only the upper body bobs; the legs stay planted so the feet rest on the card edge.
  const bobber = emptyGroup(hog, 'mc-bobber');
  group(bobber, 'mc-body-g', BODY);
  const head = group(bobber, 'mc-head', HEAD);
  const look = lookFor(today());
  if (look) group(head, 'mc-hat', HATS[look]); else group(head, 'mc-nightcap', NIGHTCAP);
  if (shy) group(head, 'mc-paw', PAW);
  group(hog, 'mc-legs-a', LEGS_A);
  group(hog, 'mc-legs-b', LEGS_B);
  group(emptyGroup(svg, 'mc-ball'), 'mc-ball-in', BALL);
  const stars = emptyGroup(svg, 'mc-stars');
  for (let i = 0; i < 3; i++) group(stars, `mc-star mc-star-${i}`, STAR);
  const coin = emptyGroup(svg, 'mc-coin-at');
  if (look) coin.setAttribute('transform', 'translate(0 -4)');
  group(coin, 'mc-coin-g', COIN);
  BITES.forEach((bite, i) => group(svg, `mc-bite mc-bite-${i}`, bite));
  group(svg, 'mc-heart', HEART);
  for (let i = 0; i < 3; i++) group(svg, `mc-z mc-z-${i}`, ZED);
  for (const [x, y, i] of SPARKS) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', `mc-spark mc-spark-${i}`);
    rect(g, ['mc-dot', x, y, 1, 1]);
    svg.append(g);
  }
  // Easter egg: tap the hedgehog to make it rain. Decorative, so it stays out of the keyboard/a11y tree.
  const say = talker(wrap);
  let wake = () => {};
  svg.addEventListener('click', () => {
    makeItRain();
    if (asleep()) {
      awakeUntil = Date.now() + AWAKE_MS;
      wrap.classList.remove('sleeping');
      say(WOKEN);
      wake();
      return;
    }
    lastLine = pickOther(LINES.length, lastLine);
    say(LINES[lastLine]);
  });
  const track = document.createElement('div');
  track.className = 'mascot-track';
  track.append(svg);
  wrap.append(track);
  if (shy) wrap.classList.add('shy');
  if (asleep()) wrap.classList.add('sleeping');
  let greeted = false;
  if (line) greeted = say(line);
  else if (left !== null && !asleep()) {
    const text = greeting({ date: today(), hour: new Date().getHours(), left });
    // Said again only when there is something new in it.
    if (text !== lastGreeting) greeted = say(text);
    lastGreeting = text;
  }
  choreograph(wrap, track, svg, greeted ? BUBBLE_MS + 500 : 2500, () => new Promise((resolve) => { wake = resolve; }));
  return wrap;
}

const BUBBLE_MS = 5500;
// Speech bubble beside the hedgehog. Quiet while it travels, so the bubble never sits on top of it.
function talker(wrap) {
  let timer = 0;
  return (text) => {
    for (const old of wrap.querySelectorAll('.mc-bubble')) old.remove();
    if (wrap.classList.contains('left') || wrap.classList.contains('walking')) return false;
    const bubble = document.createElement('span');
    bubble.className = 'mc-bubble';
    // Each phrase stays in one piece when the bubble needs a second line.
    for (const phrase of text.split(' ')) bubble.append(el('span', { text: phrase }), ' ');
    wrap.append(bubble);
    clearTimeout(timer);
    timer = setTimeout(() => bubble.remove(), BUBBLE_MS);
    return true;
  };
}

const WALK_MS_PER_PX = 18;
const ROLL_MS_PER_PX = 10; // rolling is quicker than walking
const TUCK_MS = 900; // curl up in place before rolling off
// Poses shown at the left end of the roll: [class, duration in ms]. Durations match styles.css, plus slack.
const POSES = [
  ['tossing', 2100], // hop twice, coin flips high
  ['dizzy', 2400], // wobble with stars circling the head
  ['yawning', 2200], // eyes shut, mouth wide open
  ['bowing', 2000], // bow forward and come back up
  ['eating', 3300], // a strawberry in three bites
];
let lastPose = -1;
function pickPose() {
  lastPose = pickOther(POSES.length, lastPose);
  return POSES[lastPose];
}
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Loops forever while the mascot is on screen: curl up and roll from the right edge all the way to the
// left, uncurl, do a random trick, walk back, rest. Asleep it stays where it is until it is tapped or morning comes.
// The loop ends by itself when a re-render removes the element.
function choreograph(wrap, track, svg, firstRest, woken) {
  if (reducedMotion() || typeof setTimeout !== 'function') return;
  const moveTo = (x, ms) => {
    track.style.transition = `transform ${ms}ms linear`;
    track.style.transform = `translateX(${x}px)`;
  };
  (async () => {
    await wait(firstRest);
    while (wrap.isConnected) {
      if (asleep()) {
        wrap.classList.add('sleeping');
        await Promise.race([woken(), wait(5000)]);
        if (!asleep()) { wrap.classList.remove('sleeping'); await wait(BUBBLE_MS); }
        continue;
      }
      for (const b of wrap.querySelectorAll('.mc-bubble')) b.remove();
      // Far enough that the ball's left edge reaches the left edge of the cards (past the wrapper's margin).
      const margin = parseFloat(getComputedStyle(wrap).marginLeft) || 0;
      const dist = Math.max(0, wrap.clientWidth - svg.clientWidth + margin + (svg.clientWidth / 24) * BALL_LEFT);
      // Roll left: tuck in, then roll the whole way as a spiky ball.
      wrap.classList.add('left', 'curling');
      await wait(TUCK_MS);
      if (!wrap.isConnected) break;
      wrap.classList.add('rolling');
      const rollMs = Math.max(1, dist * ROLL_MS_PER_PX);
      moveTo(-dist, rollMs);
      await wait(rollMs);
      if (!wrap.isConnected) break;
      // Uncurl at the edge, turn around and step inside the card (the sprite is wider than the ball).
      const nudge = Math.min(dist, (svg.clientWidth / 24) * 6);
      wrap.classList.remove('rolling', 'curling', 'left');
      wrap.classList.add('walking');
      moveTo(-dist + nudge, Math.max(1, nudge * WALK_MS_PER_PX));
      await wait(Math.max(1, nudge * WALK_MS_PER_PX));
      wrap.classList.remove('walking');
      // A random trick, never the same one twice in a row, then walk straight back.
      const [pose, poseMs] = pickPose();
      wrap.classList.add('at-left', pose);
      await wait(poseMs);
      wrap.classList.remove('at-left', pose);
      for (const b of wrap.querySelectorAll('.mc-bubble')) b.remove();
      if (!wrap.isConnected) break;
      wrap.classList.add('walking');
      const walkMs = Math.max(1, (dist - nudge) * WALK_MS_PER_PX);
      moveTo(0, walkMs);
      await wait(walkMs);
      wrap.classList.remove('walking');
      await wait(3500);
    }
  })();
}
