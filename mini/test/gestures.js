// Fingers on the glass, and what the full app makes of them: how far it takes the middle of the
// picture in all, in px, where to, how much larger the picture is in the end and how far it has
// turned, both ways in degrees. tools/mini-feel.mjs asks the code of the full app again.
import { ORIGIN, apply, inv, mul } from '../math.js';
import { fingers, load, stand } from './kit.js';

// How far a finger has gone that goes v px a ms: it starts within `up` ms, and from `slow` on
// it loses all but the part `left` of that within `down` ms.
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u ** 3 * (10 - 15 * u + 6 * u * u));
export function way(v, { up = 50, slow = Infinity, down = 100, left = 0 } = {}) {
  const speed = (t) => v * ease(t / up) * (1 - (1 - left) * ease((t - slow) / down));
  const gone = [0];
  for (let t = 0; t < 2000; t++) gone.push(gone[t] + speed(t + 0.5));
  return (t) => gone[Math.round(t)];
}
const line = (far, [x, y] = [-160, 120], [across, down] = [0.8, -0.6]) => [
  (t) => [x + across * far(t), y + down * far(t)],
];
// Two fingers about a middle, each so far from it, in a direction.
function pair({ middle = () => [0, 0], half = () => 150, turned = () => 0.2 }) {
  const side = (s) => (t) => {
    const [[x, y], r, a] = [middle(t), s * half(t), turned(t)];
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  };
  return [side(-1), side(1)];
}
const [fast, usual, slow] = [2, 1, 0.3].map((v) => way(v));

export const gestures = {
  'a drag that goes on': { ways: line(usual), lifts: 250, full: [719, -37, 1, 0] },
  'a slow one': { ways: line(slow), lifts: 400, full: [268, -37, 1, 0] },
  'a flick': { ways: line(fast), lifts: 120, full: [1240, -37, 1, 0] },
  'a drag that slows down': {
    ways: line(way(1, { slow: 200, down: 120, left: 0.25 })),
    lifts: 320,
    full: [316, -37, 1, 0],
  },
  'one that stops': { ways: line(way(1, { slow: 200, down: 80 })), lifts: 400, full: [228, -37, 1, 0] },
  'one that whips': { ways: line(way(2, { up: 250 })), lifts: 190, full: [979, -37, 1, 0] },
  'two fingers slide': { ways: pair({ middle: line(usual)[0] }), lifts: [250, 259], full: [725, -37, 1, 0] },
  'two part': { ways: pair({ half: (t) => 80 + usual(t) }), lifts: [200, 209], full: [0, 0, 6.1, 0] },
  'two close': { ways: pair({ half: (t) => 250 - slow(t) }), lifts: [300, 300], full: [0, 0, 0.46, 0] },
  'two that stop': {
    ways: pair({ half: (t) => 80 + way(1, { slow: 150, down: 80 })(t) }),
    lifts: [350, 359],
    full: [0, 0, 3.06, 0],
  },
  'two twist': {
    ways: pair({ turned: (t) => way(0.5)(t) / 150 }),
    lifts: [250, 259],
    full: [0, 0, 1, 135.5],
  },
  'two twist and close': {
    ways: pair({ half: (t) => 200 - slow(t), turned: (t) => slow(t) / 150 }),
    lifts: [260, 269],
    full: [0, 0, 0.38, 83.3],
  },
  'one lifts late': {
    ways: pair({ middle: line(usual)[0], half: (t) => 150 - slow(t) }),
    lifts: [240, 300],
    full: [1185, -37, 0.58, 0],
  },
  'a slow pinch about a thumb': {
    ways: [() => [-60, 40], line(way(0.12), [80, 40], [1, 0])[0]],
    lifts: [500, 509],
    full: [24, 0, 1.63, 0],
  },
  'a thumb rests': { ways: [() => [-150, 90], line(usual, [230, -140], [-0.8, 0.6])[0]], lifts: [250, 259] },
  'by the rim': { ways: line(usual, [380, 110], [0, -1]), lifts: 220 },
  'in from the rim': { ways: line(usual, [430, 40], [-1, 0]), lifts: 200, full: [1180, -176, 1, 0] },
  'out to the rim': { ways: line(usual, [200, -40], [1, 0]), lifts: 200, full: [1192, -4, 1, 0] },
  'out over the rim': { ways: line(usual, [330, -40], [1, 0]), lifts: 250 },
  'beside the disc': { ways: line(usual, [560, 60], [0, -1]), lifts: 200, full: [523, -90, 1, 0] },
};

// Do one on the disc of *642, as large as an iPad shows it. `outcome` reads where the disc of
// either app is then: its middle and its radius, and where it shows two points that lay in the
// middle and a millionth of the radius beside it.
export const ipad = { width: 1376, height: 1032 };
const RADIUS = 0.47 * ipad.height;
export function outcome({ middle: [x, y], radius, points: [[a, b], [c, d]] }) {
  const degrees = (u, v) => (Math.atan2(v, u) * 180) / Math.PI;
  const [dx, dy] = [a - x, b - y];
  const gone = RADIUS * Math.atanh(Math.hypot(dx, dy) / radius);
  return [gone, gone > 1 ? degrees(dx, dy) : 0, radius / RADIUS, degrees(c - a, d - b)];
}
export function played({ ways, lifts }, { hz = 120, rate } = {}) {
  const state = load('#k=*642&print=quotient&paused=1');
  const { eye, play } = stand(state, ipad, { hz });
  const { course } = eye.pose();
  play(fingers(ways, lifts, rate), 4000);
  const { center, radius, course: now } = eye.view();
  const back = mul(inv(now), course);
  function show(point) {
    const [x, y] = state.chart.fromModel(apply(back, point));
    return [center[0] + radius * x, center[1] - radius * y];
  }
  return outcome({ middle: center, radius, points: [ORIGIN, [1e-6, 0, 1]].map(show) });
}
