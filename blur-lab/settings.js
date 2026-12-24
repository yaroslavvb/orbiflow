// Every choice on the page, and the address that keeps them.
import { isBack, wheel } from './motion.js';
import { plain } from './shutter.js';

/** The surfaces on offer. The address takes any other of the plane and of the disc that Orbiflow Mini can draw. */
export const surfaces = [
  { sig: '*632', name: '∗632', tc: '' },
  { sig: '*642', name: '∗642', tc: 'c2.0.0.1_t2.0.0.1' },
];
export const speeds = [240, 9600]; // pixels a second, the ends of the slider. A hand can be faster.
/** Where a speed is between them, from 0 to 1. Twice as fast is the same way on, wherever it begins. */
export const speedScale = {
  to: (speed) => Math.log(speed / speeds[0]) / Math.log(speeds[1] / speeds[0]),
  from: (x) => speeds[0] * (speeds[1] / speeds[0]) ** x,
};
export const most = { gap: 8, blur: 2 };
export const isSmall = ([w, h] = [innerWidth, innerHeight]) => Math.min(w, h) < 600;

/**
 * The methods. What one leaves out is as in `plain`, and the rate stays unless it has one. Some are only for a flat slide,
 * where all goes with the dot, and some only for a motion in which places go past it.
 */
export const methods = [
  { id: 'none', name: 'No blur', blur: 0, says: 'Every frame is sharp.' },
  { id: 'none-crisp', name: 'No blur, crisp', on: 'flat', blur: 0, crisp: 1, says: 'Every frame is sharp, and sharpened to make up for the blur that the screen adds while you track.' },
  { id: 'one', name: '1 frame', blur: 1, says: 'Blurred from one frame to the next, without a gap.' },
  { id: 'two', name: '2 frames', blur: 2, says: 'Twice as long, with soft ends.' },
  { id: 'least', name: 'Just enough', blur: 'least', says: 'The least blur that hides the ghosts at this speed, also from an eye that rests.' },
  { id: 'least-crisp', name: 'Just enough, crisp', on: 'flat', blur: 'least', crisp: 2, says: 'More blur than Just enough, and Crisp at 200%. Edges can get rims.' },
  { id: 'half', name: 'Halfway', on: 'past', blur: 2, follow: 'most', says: 'Sharper at the dot, as far as that shows no ghosts to eyes at rest.' },
  { id: 'eye', name: 'Sharp where I look', on: 'past', blur: 'least', follow: 1, says: 'Blurs only what moves past the dot, or past your finger.' },
  { id: 'eye-crisp', name: 'Where I look, crisp', on: 'past', blur: 'least', follow: 1, crisp: 1, says: 'Sharp where I look, and sharpened to make up for the blur that the screen adds while you track.' },
  { id: 'today', name: 'Orbiflow today', rate: 60, blur: 'today', says: '60 fps, 1 frame of blur when slow and 2 when fast.' },
];
const pick = ({ id, name, on, says, ...shutter }) => shutter;
export const method = (id, rate = plain.rate) => ({ ...plain, rate, ...pick(methods.find((m) => m.id === id)) });
/** The method that a side stands on, or nothing. */
export const methodOf = (shutter) =>
  methods.find((m) => Object.entries(method(m.id, shutter.rate)).every(([key, value]) => shutter[key] === value));

export const start = {
  kind: 'slide', // or 'spin' or 'hand'
  speed: 1400, // of the dot, CSS pixels a second
  angle: 0, // of a slide in degrees, 0 to the right and 90 up. A wheel turns clockwise at 0 and back at 180.
  playing: true,
  dot: 'moves', // or 'stays'
  sig: '*632',
  tc: '',
  lines: false,
  zoom: 1,
  view: 'both', // or 'a' or 'b'
  swap: false, // the sides have changed places
  side: 'b', // the one that the panel changes
  eye: false, // show what an eye adds up
  mine: [], // points [pixels a second, ghosts]: what this pair of eyes lets pass, in just-noticeable differences
  a: method('today'),
  b: method('one'),
  auto: true, // nobody has picked anything for side B, so it goes by the screen
};
/** What stands beside Orbiflow then. One frame of blur at 120 fps has nothing to show on a slower screen. */
export const besides = (hz) => (hz < 100 ? method('none', 60) : method('one', 120));
/** For a window of a size: the dot crosses its long side in a bit over a second. A small one shows one side at a time. */
export const startFor = ([w, h]) => {
  const small = isSmall([w, h]);
  return {
    ...structuredClone(start),
    speed: +(Math.max(w, h) / (small ? 1.4 : 1.2)).toPrecision(2),
    angle: w < h ? 270 : 0,
    view: small ? 'a' : 'both',
    side: small ? 'a' : 'b',
  };
};

// A side in the address is a row of letters with numbers. What it leaves out is as in `plain`.
const letters = { r: 'rate', b: 'blur', g: 'gap', e: 'follow', c: 'crisp', x: 'layer' };
const hundredths = ['blur', 'follow', 'crisp', 'layer'];
const ranges = { rate: [24, 240], blur: [0, 2], gap: [0, 80], follow: [0, 1], crisp: [0, 2], layer: [0, 1] };
const rules = { blur: ['today', 'least'], follow: ['most'] };
export const within = (x, [low, high]) => Math.max(low, Math.min(x, high));
export const speedOf = (v) => +within(v, [30, 24000]).toPrecision(3);

export const writeSide = (shutter) =>
  Object.entries(letters)
    .filter(([, key]) => shutter[key] !== plain[key])
    .map(([letter, key]) => {
      const value = shutter[key];
      return letter + (isNaN(value) ? value : hundredths.includes(key) ? Math.round(value * 100) : value);
    })
    .join('_') || 'plain';

export function readSide(text) {
  const shutter = { ...plain };
  for (const part of text.split('_')) {
    const key = letters[part[0]];
    const value = part.slice(1);
    if (!key || !value || part === 'plain') continue;
    if (rules[key]?.includes(value)) shutter[key] = value;
    else if (isFinite(value)) shutter[key] = within(value / (hundredths.includes(key) ? 100 : 1), ranges[key]);
  }
  // Only one number can be open.
  if (isNaN(shutter.blur) && isNaN(shutter.follow)) shutter.follow = 0;
  return shutter;
}
const writePoints = (points) => points.map(([speed, ghosts]) => `${Math.round(speed)}-${+ghosts.toFixed(1)}`).join('_');
const readPoints = (text) =>
  text
    .split('_')
    .map((point) => point.split('-').map(Number))
    .filter(([speed, ghosts]) => speed >= 100 && ghosts > 0 && ghosts <= 1000)
    .sort((p, q) => p[0] - q[0]);

// The rest of the address. A choice that is as at the start is not in it, but for those that go by the window.
const one = (...names) => [(v) => (names.includes(v) ? v : names[0]), String];
const flag = [(v) => v === '1', Number];
const fields = {
  k: ['sig', String, String],
  tc: ['tc', String, String],
  m: ['kind', ...one('slide', 'spin', 'hand')],
  v: ['speed', (v) => speedOf(+v || start.speed), String],
  d: ['angle', (v) => (((+v % 360) + 360) % 360) || 0, String],
  play: ['playing', ...flag],
  dot: ['dot', ...one('moves', 'stays')],
  show: ['lines', (v) => v === 'lines', (v) => (v ? 'lines' : 'jets')],
  z: ['zoom', (v) => within(+v || 1, [0.25, 8]), (v) => String(+v.toFixed(3))],
  view: ['view', ...one('both', 'a', 'b')],
  swap: ['swap', ...flag],
  side: ['side', ...one('b', 'a')],
  eye: ['eye', ...flag],
  mine: ['mine', readPoints, writePoints],
  a: ['a', readSide, writeSide],
  b: ['b', readSide, writeSide],
};
const always = ['v', 'd', 'view', 'a', 'b'];
export function write(state) {
  const link = new URLSearchParams();
  for (const [name, [key, , spell]] of Object.entries(fields)) {
    const [now, usual] = [spell(state[key]), spell(start[key])].map(String);
    if (now !== usual || always.includes(name)) link.set(name, now);
  }
  if (state.auto) link.delete('b');
  return '#' + String(link).replaceAll('%2A', '*');
}
export function read(hash) {
  const link = new URLSearchParams(hash.replace(/^#/, ''));
  const state = structuredClone(start);
  for (const [name, [key, parse]] of Object.entries(fields)) if (link.has(name)) state[key] = parse(link.get(name));
  state.auto = !link.has('b');
  if (state.view !== 'both') state.side = state.view; // one side alone is the one that the panel changes
  if (state.kind === 'hand') state.playing = false; // nobody has thrown it yet
  return state;
}

/**
 * Where Orbiflow shows the same shutter on the same motion, and what to say of that. Null when it has no such shutter.
 * `look` and `hub` tell of the live picture.
 */
export function inOrbiflow(shutter, blur, { sig, tc, kind, speed, angle, zoom }, { look, hub }) {
  const { rate, gap, follow, crisp, layer } = shutter;
  if (gap || follow || crisp || layer || rate < 60 || (kind === 'spin' && !hub.order)) return null;
  const keys = new URLSearchParams();
  if (rate > 60) keys.set('mrate', 'native');
  if (shutter.blur !== 'today') {
    keys.set('mblur', +blur.toFixed(2));
    keys.set('msoft', 0);
  }
  // Its rate 1 is 100 pixels a second, and a turn about a corner of the order n takes 6 n seconds.
  const turns = speed / (2 * Math.PI * wheel * look.rim);
  const wants = kind === 'spin' ? 6 * hub.order * turns : speed / 100;
  const pace = +within(wants, [0.25, 16]).toFixed(2);
  const way = kind === 'spin' ? `&dir=orbit.${hub.order}${hub.alone ? '' : '.0'}` : look.k ? '' : `&dir=${Math.round(angle)}`;
  const back = kind === 'spin' && !isBack(angle) ? '-' : ''; // a wheel turns counterclockwise there
  return {
    href: `https://yaroslavvb.github.io/orbiflow/?${keys}#k=${sig}&p=k0-k1-k2${tc && '&tc=' + tc}&c=&print=jets${way}&rate=${back}${pace}${zoom === 1 ? '' : '&z=' + +zoom.toFixed(3)}&play=1`,
    says:
      wants > 16
        ? `The same blur in Orbiflow, which goes ${Math.round((100 * 16) / wants)}% as fast at the most.`
        : `The same blur and speed in Orbiflow itself${look.k && kind !== 'spin' ? ', on a way of its own' : ''}.`,
  };
}
