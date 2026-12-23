// Every choice on the page, and the address that keeps them.
import { plain } from './shutter.js';

/** The surfaces on offer. The address takes any other that Orbiflow Mini can draw. */
export const surfaces = [
  { sig: '*632', name: '∗632', tc: '' },
  { sig: '*642', name: '∗642', tc: 'c2.0.0.1_t2.0.0.1' },
];
export const speeds = [240, 9600]; // pixels a second, the ends of the slider. A hand can be faster.
export const most = { gap: 8, blur: 2 };

/** Where a side can start from. What a name leaves out is as in `plain`, and the rate stays unless it has one. */
export const presets = [
  { id: 'none', name: 'No blur', blur: 0, says: 'Every frame is sharp.' },
  { id: 'one', name: '1 frame', blur: 1, says: 'Blurred from one frame to the next, without a gap.' },
  { id: 'two', name: '2 frames', blur: 2, says: 'Twice as long, with soft ends.' },
  { id: 'crisp', name: '2 frames, crisp', blur: 2, crisp: 1, says: 'Soft ends, then sharpened by what the screen will take from an eye that tracks.' },
  { id: 'least', name: 'Just enough', blur: 'least', says: 'The least blur that hides the ghosts at this speed.' },
  { id: 'today', name: 'Orbiflow today', rate: 60, blur: 'today', says: '60 fps, 1 frame of blur when slow and 2 when fast.' },
  { id: 'eye', name: 'Sharp where I look', blur: 2, follow: 1, says: 'Blurs only what moves past the dot, or past your finger.' },
];
const pick = ({ id, name, says, ...shutter }) => shutter;
export const preset = (id, rate = plain.rate) => ({ ...plain, rate, ...pick(presets.find((p) => p.id === id)) });
/** The preset that a side stands on, or nothing. */
export const presetOf = (shutter) =>
  presets.find((p) => Object.entries(preset(p.id, shutter.rate)).every(([key, value]) => shutter[key] === value));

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
  most: 8, // the ghosts that this pair of eyes lets pass, in just-noticeable differences
  mine: [], // points [pixels a frame, frames of blur] that this pair of eyes chose
  a: preset('today'),
  b: preset('one'),
  auto: true, // nobody has picked anything for side B, so it goes by the screen
};
/** What stands beside Orbiflow then. One frame of blur at 120 fps has nothing to show on a slower screen. */
export const besides = (hz) => (hz < 100 ? preset('none', 60) : preset('one', 120));
/** For a window of a size: the dot crosses its long side in a bit over a second. A small one shows one side at a time. */
export const startFor = ([w, h]) => ({
  ...structuredClone(start),
  speed: +(Math.max(w, h) / 1.2).toPrecision(2),
  angle: w < h ? 270 : 0,
  view: Math.min(w, h) < 600 ? 'a' : 'both',
  side: Math.min(w, h) < 600 ? 'a' : 'b',
});

// A side in the address is a row of letters with numbers. What it leaves out is as in `plain`.
const letters = { r: 'rate', b: 'blur', g: 'gap', e: 'follow', c: 'crisp', x: 'layer' };
const hundredths = ['blur', 'follow', 'crisp', 'layer'];
const ranges = { rate: [24, 240], blur: [0, 2], gap: [0, 80], follow: [0, 1], crisp: [0, 2], layer: [0, 1] };
const within = (x, [low, high]) => Math.max(low, Math.min(x, high));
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
    if (key === 'blur' && ['today', 'least'].includes(value)) shutter.blur = value;
    else if (isFinite(value)) shutter[key] = within(value / (hundredths.includes(key) ? 100 : 1), ranges[key]);
  }
  return shutter;
}
const writePoints = (points) => points.map(([x, b]) => `${+x.toFixed(1)}-${+b.toFixed(2)}`).join('_');
const readPoints = (text) =>
  text
    .split('_')
    .map((point) => point.split('-').map(Number))
    .filter(([x, b]) => x > 0 && b >= 0 && b <= 2)
    .sort((p, q) => p[0] - q[0]);

// The rest of the address. A choice that is as at the start is not in it, but for those that go by the window.
const one = (...names) => [(v) => (names.includes(v) ? v : names[0]), String];
const flag = [(v) => v === '1', Number];
const fields = {
  k: ['sig', String, String],
  tc: ['tc', String, String],
  m: ['kind', ...one('slide', 'spin', 'hand')],
  v: ['speed', (v) => speedOf(+v || start.speed), String],
  d: ['angle', (v) => (((+v || 0) % 360) + 360) % 360, String],
  play: ['playing', ...flag],
  dot: ['dot', ...one('moves', 'stays')],
  show: ['lines', (v) => v === 'lines', (v) => (v ? 'lines' : 'jets')],
  z: ['zoom', (v) => within(+v || 1, [0.25, 8]), (v) => String(+v.toFixed(3))],
  view: ['view', ...one('both', 'a', 'b')],
  swap: ['swap', ...flag],
  side: ['side', ...one('b', 'a')],
  eye: ['eye', ...flag],
  most: ['most', (v) => within(+v || start.most, [0.5, 100]), (v) => String(+v.toFixed(1))],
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
  if (state.kind === 'hand') state.playing = false; // nobody has thrown it yet
  return state;
}

/** Where Orbiflow shows the same shutter, or null when it has no such one. */
export function inOrbiflow(shutter, blur, { sig, kind }) {
  const { rate, gap, follow, crisp, layer } = shutter;
  if (gap || follow || crisp || layer || rate < 60) return null;
  const keys = new URLSearchParams();
  if (rate > 60) keys.set('mrate', 'native');
  if (shutter.blur !== 'today') {
    keys.set('mblur', +blur.toFixed(2));
    keys.set('msoft', 0);
  }
  const way = kind === 'spin' ? '&dir=orbit.6&rate=16' : '&rate=8';
  return `https://yaroslavvb.github.io/orbiflow/?${keys}#k=${sig}&p=k0-k1-k2&c=&print=jets${way}&play=1`;
}
