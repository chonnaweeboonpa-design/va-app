// Decorative pixel pygmy hedgehog carrying a coin. Static literals only (no data in the markup); colours live in CSS.
// Poses: idle bob, blink, sniff, little shuffle-walk; while it rains it curls into a spiky ball and rolls.
import { makeItRain } from './rain.js';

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
const LEGS_A =[['mc-leg', 5, 14, 2, 2], ['mc-leg', 12, 14, 2, 2]];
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

export function mascot() {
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
  group(bobber, 'mc-head', HEAD);
  group(hog, 'mc-legs-a', LEGS_A);
  group(hog, 'mc-legs-b', LEGS_B);
  group(emptyGroup(svg, 'mc-ball'), 'mc-ball-in', BALL);
  const stars = emptyGroup(svg, 'mc-stars');
  for (let i = 0; i < 3; i++) group(stars, `mc-star mc-star-${i}`, STAR);
  group(svg, 'mc-coin-g', COIN);
  for (const [x, y, i] of SPARKS) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', `mc-spark mc-spark-${i}`);
    rect(g, ['mc-dot', x, y, 1, 1]);
    svg.append(g);
  }
  // Easter egg: tap the hedgehog to make it rain. Decorative, so it stays out of the keyboard/a11y tree.
  svg.addEventListener('click', makeItRain);
  const track = document.createElement('div');
  track.className = 'mascot-track';
  track.append(svg);
  wrap.append(track);
  choreograph(wrap, track, svg);
  return wrap;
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
];
let lastPose = -1;
function pickPose() {
  let i;
  do { i = Math.floor(Math.random() * POSES.length); } while (i === lastPose);
  lastPose = i;
  return POSES[i];
}
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Loops forever while the mascot is on screen: curl up and roll from the right edge all the way to the
// left, uncurl, do a random trick, walk back, rest. The loop ends by itself when a re-render removes the element.
function choreograph(wrap, track, svg) {
  if (reducedMotion() || typeof setTimeout !== 'function') return;
  const moveTo = (x, ms) => {
    track.style.transition = `transform ${ms}ms linear`;
    track.style.transform = `translateX(${x}px)`;
  };
  (async () => {
    await wait(2500);
    while (wrap.isConnected) {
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
      wrap.classList.add(pose);
      await wait(poseMs);
      wrap.classList.remove(pose);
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
