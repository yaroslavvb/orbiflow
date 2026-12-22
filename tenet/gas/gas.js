// gas.js: the law of rule.js on the processor, one gas at a time. The tests run it, and the graphics chip is held to it.

import { LABELS, MOVES, NONE, PLAIN, PLACES, WAYS, blowing, keyOf, makeTable, mix, start } from './rule.js';

const { table } = makeTable();
/** One bit for each place of a word that holds something. */
const some = (w) => { w |= w >>> 1; w |= w >>> 2; return w & 0x11111111; };
const swap = (v, a, b) => (v === a ? b : v === b ? a : v);
/** The six moving places of a word, turned by t bits. */
const turn = (w, t) => { const m = w & 0xffffff; return (w & 0xff000000) | (((m << t) | (m >>> (24 - t))) & 0xffffff); };

/** The two places at rest that take part in a collision change with two of the other eight. */
function rest(v, h) {
  const s = (h >>> 1 & 3) << 3, a = v[0] >>> 24, b = v[1] >>> s & 255;
  v[0] = (v[0] & 0xffffff) | (b << 24);
  v[1] = (v[1] & ~(255 << s)) | (a << s);
}
/** Particles that would go straight on change labels with particles at rest: ink spreads less, and the flow is the same. */
function trade(v, straight, h, back) {
  for (let i = 0; i < 4; i++) {
    const p = (((back ? 3 - i : i) + (h >>> 3)) & 7) << 2, there = p ? (v[1] << p) | (v[1] >>> (32 - p)) : v[1];
    const d = (v[0] ^ there) & straight & ((some(v[0]) & some(there)) * 15);
    v[0] ^= d;
    v[1] ^= p ? (d >>> p) | (d << (32 - p)) : d;
  }
}
function collide(v, h, back) {
  const t = ((((h >>> 8) & 0xffff) * 6) >>> 16) << 2;
  v[0] = turn(v[0], t);
  let full = 0, out = 0;
  for (let k = 0; k < 8; k++) if (v[0] >>> (4 * k) & 15) full |= 1 << k;
  const from = table[full | ((h & 1) ^ (back ? 1 : 0)) << 8], straight = ~(some(from ^ 0x543210) * 15) & 0xffffff;
  if (back) trade(v, straight, h, true);
  for (let k = 0; k < 8; k++) out |= (v[0] >>> ((from >>> (4 * k) & 7) << 2) & 15) << (4 * k);
  v[0] = out;
  if (!back) trade(v, straight, h, false);
  v[0] = turn(v[0], (24 - t) % 24);
}
function mouths(v, map, blow, x, y, key, back) {
  for (let k = 0; k < MOVES; k++) {
    const label = map >>> (4 * k) & 15, ink = blow[2 * label];
    if (!label || !ink) continue;
    const push = (map >>> (24 + k) & 1) && mix(x, y, key ^ Math.imul(k + 1, 0x9e3779b9)) < blow[2 * label + 1];
    let a = v[0] >>> (4 * k) & 15;
    if (push && !back) a = swap(a, NONE, PLAIN);
    a = swap(a, PLAIN, ink);
    if (push && back) a = swap(a, NONE, PLAIN);
    v[0] = (v[0] & ~(15 << (4 * k))) | (a << (4 * k));
  }
}

/** The node one hop from (x, y) in direction k, or -1 past the edge. */
const beside = (x, y, k, W, H) => {
  const i = x + ((WAYS[k][0] + (y & 1)) >> 1), j = y + WAYS[k][1];
  return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
};

/** A gas on a lattice `lat` with the jets of `plan`, or with none. */
export function makeTwin(lat, plan = { mine: [], map: null }, T = 6, first = start(lat.W, lat.H)) {
  const { W, H, steps } = lat, blow = new Uint32Array(2 * LABELS), v = new Int32Array(2);
  let now = first.slice(), was = new Uint32Array(now.length), n = 0;
  /** What comes to every node: from behind when the gas goes forward, from ahead when it goes back. */
  function hop(back) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const at = 2 * (y * W + x);
      let w = now[at] & 0xff000000;
      for (let k = 0; k < MOVES; k++) {
        const o = (k + 3) % MOVES, from = beside(x, y, back ? k : o, W, H);
        w |= from < 0 ? (now[at] >>> (4 * o) & 15) << (4 * k) : now[2 * from] & (15 << (4 * k));
      }
      was[at] = w; was[at + 1] = now[at + 1];
    }
    [now, was] = [was, now];
  }
  function touch(step, back) {
    const key = keyOf(step), blows = blowing(plan, step, steps, T, blow).length;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const h = mix(x, y, key), map = blows ? plan.map[i] : 0;
      v[0] = now[2 * i]; v[1] = now[2 * i + 1];
      if (map && !back) mouths(v, map, blow, x, y, key, false);
      if (!back) { rest(v, h); collide(v, h, false); } else { collide(v, h, true); rest(v, h); }
      if (map && back) mouths(v, map, blow, x, y, key, true);
      now[2 * i] = v[0]; now[2 * i + 1] = v[1];
    }
  }
  return {
    W, H,
    get n() { return n; }, get gas() { return now; },
    step() { hop(false); touch(n++, false); },
    unstep() { touch(--n, true); hop(true); },
  };
}

/** How much a gas holds: particles, where they go together (in half nodes and rows), and how many of each label. */
export function census(gas) {
  const labels = new Array(LABELS).fill(0);
  let x = 0, y = 0;
  for (let i = 0; i < gas.length; i += 2) for (let k = 0; k < PLACES; k++) {
    const label = gas[i + (k >> 3)] >>> (4 * (k & 7)) & 15;
    labels[label]++;
    if (label && k < MOVES) { x += WAYS[k][0]; y += WAYS[k][1]; }
  }
  return { count: labels.reduce((a, b, i) => (i ? a + b : a), 0), going: [x, y], labels };
}
