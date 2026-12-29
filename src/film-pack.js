// film-pack.js — the film of a flow (fluid-turn-gl.js: one period of what the jets that blow make) as a small file, and back. Pure.
//
//   film   { period (seconds), side: [w, h], shots, start (the jets' clock at the first of them), data: Float32Array(2 · w · h · shots) }; the flow at the cell (x, y) of the shot s stands at 2 (w (h s + y) + x)
//
// A flow of the jets is smooth and comes round, so nearly all of it is in few waves: over the piece cosines (DCT-II, which asks nothing of its rim), and round the period cosines and sines. These are rounded to whole numbers of one step, which is as large as leaves an error of LOSS of the
// flow itself (the root of the mean square), and the whole numbers are written by a coder that learns, from those already written beside each, how large the next one will be. A film of 256 by 256 cells and 72 shots, 38 MB, is some 100 kB.
// No picture format is asked for: a browser may put an image's numbers through a colour profile, and gives them back in eight bits. And nothing of the browser's own is (CompressionStream is not on every iPad).
//
// Both ways are made in steps (in-steps.js), for a phone takes some tenths of a second for either.

import { createRest, whole } from './in-steps.js';

/** How far a film that comes back is off, as a part of the flow. (From one period to the next the flow of a solve is off by 4 to 7 hundredths itself.) */
export const LOSS = 0.02;
/** So many waves along either side at the most, and so many round the period. */
const WAVES = 128, ROUNDS = 30;
const MARK = 0x4f46, FORM = 2, HEAD = 28, SUM = 24;
/** What a file may say of itself, so that a broken one asks for no memory. */
const MOST_SIDE = 512, MOST_SHOTS = 256;

/** A sum of all the bytes but its own four (FNV-1a), by which a file is known to be whole: a wrong bit in the step or in the numbers makes a flow of any strength, and one that is no number stays in the fluid. */
function sumOf(bytes) {
  let a = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) if (i < SUM || i >= HEAD) a = Math.imul(a ^ bytes[i], 0x01000193);
  return a >>> 0;
}

// ---- the coder: a range coder of yes and no, each with a chance of its own that goes after what has come (LZMA's)

const TOP = 2 ** 24, HALF = 1024, BITS = 11, LEARN = 5;
function createWriter() {
  let bytes = new Uint8Array(1 << 16), n = 0, low = 0, range = 0xffffffff, held = 0, wait = 1;
  const put = (b) => { if (n === bytes.length) { const more = new Uint8Array(2 * n); more.set(bytes); bytes = more; } bytes[n++] = b; };
  function shift() {
    if (low < 0xff000000 || low > 0xffffffff) {
      const carry = low > 0xffffffff ? 1 : 0;
      for (; wait > 0; wait--) { put((held + carry) & 255); held = 255; }
      held = (low >>> 24) & 255;
    }
    wait++;
    low = (low % TOP) * 256;
  }
  return {
    bit(chances, i, yes) {
      const p = chances[i], cut = (range >>> BITS) * p;
      if (yes) { low += cut; range -= cut; chances[i] = p - (p >> LEARN); } else { range = cut; chances[i] = p + ((2048 - p) >> LEARN); }
      while (range < TOP) { range = (range * 256) >>> 0; shift(); }
    },
    done() { for (let i = 0; i < 5; i++) shift(); return bytes.subarray(0, n); },
  };
}
function createReader(bytes, from) {
  let at = from + 1, range = 0xffffffff, code = 0;
  const next = () => (at < bytes.length ? bytes[at++] : (at++, 0));
  for (let i = 0; i < 4; i++) code = ((code << 8) | next()) >>> 0;
  return {
    bit(chances, i) {
      const p = chances[i], cut = (range >>> BITS) * p;
      let yes = 0;
      if (code < cut) { range = cut; chances[i] = p + ((2048 - p) >> LEARN); } else { code -= cut; range -= cut; chances[i] = p - (p >> LEARN); yes = 1; }
      while (range < TOP) { range = (range * 256) >>> 0; code = ((code << 8) | next()) >>> 0; }
      return yes;
    },
    /** Whether more has been read than there was. */
    over: () => at > bytes.length + 4,
  };
}

// A whole number by such yeses and noes: is it none; its sign; one more, one more …; and what is over LONG in the way of Elias. `near`: how large those beside it are.
const LEVELS = 14, LONG = 12, chancesOf = () => ({ none: new Uint16Array(LEVELS).fill(HALF), more: new Uint16Array(LEVELS * LONG).fill(HALF), sign: new Uint16Array(1), bits: new Uint16Array(32).fill(HALF), size: new Uint16Array(32).fill(HALF) });
const LEVEL = Uint8Array.from({ length: 64 }, (_, i) => (i < 6 ? i : Math.min(LEVELS - 1, 6 + Math.floor(2 * Math.log2(i / 6)))));
function writeNumber(to, c, near, v) {
  const m = Math.abs(v);
  to.bit(c.none, near, m > 0);
  if (!m) return;
  c.sign[0] = HALF; to.bit(c.sign, 0, v < 0);
  for (let k = 1; k <= LONG; k++) { to.bit(c.more, near * LONG + k - 1, m > k); if (m === k) return; }
  const rest = m - LONG, long = 31 - Math.clz32(rest);
  for (let i = 0; i <= long; i++) to.bit(c.size, i, i < long);
  for (let i = long - 1; i >= 0; i--) { c.sign[0] = HALF; to.bit(c.sign, 0, (rest >> i) & 1); }
}
function readNumber(from, c, near) {
  if (!from.bit(c.none, near)) return 0;
  c.sign[0] = HALF;
  const minus = from.bit(c.sign, 0);
  let m = 1;
  while (m <= LONG && from.bit(c.more, near * LONG + m - 1)) m++;
  if (m > LONG) {
    let long = 0, rest = 1;
    while (long < 30 && from.bit(c.size, long)) long++;
    for (let i = 0; i < long; i++) { c.sign[0] = HALF; rest = 2 * rest + from.bit(c.sign, 0); }
    m = LONG + rest;
  }
  return minus ? -m : m;
}

/**
 * The numbers of all the waves, one round after the other and in each the two parts of the flow, each a box of `mx` by `my` waves: `code(near, i)` writes the one at i, or reads it. What stands beside it: the waves before it along and up, the same one in the last two rounds, and in the other part.
 */
function* inOrder(q, waves, across, up, boxes, code, rest) {
  const plane = across * up;
  for (let t = 0; t < waves; t++) for (let c = 0; c < 2; c++) {
    const mx = boxes[4 * t + 2 * c], my = boxes[4 * t + 2 * c + 1], at = (2 * t + c) * plane;
    for (let y = 0; y < my; y++) {
      for (let x = 0; x < mx; x++) {
        const i = at + y * across + x;
        let sum = 0;
        if (x > 0) sum += 2 * Math.abs(q[i - 1]);
        if (x > 1) sum += Math.abs(q[i - 2]);
        if (y > 0) { sum += 2 * Math.abs(q[i - across]); if (x > 0) sum += Math.abs(q[i - across - 1]); if (x + 1 < across) sum += Math.abs(q[i - across + 1]); }
        if (y > 1) sum += Math.abs(q[i - 2 * across]);
        if (t > 0) sum += Math.abs(q[i - 2 * plane]);
        if (t > 1) sum += 2 * Math.abs(q[i - 4 * plane]);
        if (c > 0) sum += Math.abs(q[i - plane]);
        code(LEVEL[sum < 63 ? sum : 63], i);
      }
      yield* rest();
    }
  }
}

// ---- the waves

/** The cosines of n cells, `most` of them, row by row for the first half of the cells: a wave of an even number is the same from the other end, and one of an odd number the same with its sign turned. */
function cosines(n, most) {
  const half = Math.ceil(n / 2), out = new Float32Array(half * most);
  for (let x = 0; x < half; x++) for (let k = 0; k < most; k++) out[x * most + k] = Math.sqrt((k ? 2 : 1) / n) * Math.cos((Math.PI * (x + 0.5) * k) / n);
  return out;
}
/** What the wave t of a period has at the shot s (0 the mean; 1, 3, … cosines; 2, 4, … sines). */
function roundAt(t, s, shots) {
  const n = (t + 1) >> 1, a = (2 * Math.PI * n * s) / shots;
  return Math.sqrt((n && 2 * n < shots ? 2 : 1) / shots) * (t & 1 ? Math.cos(a) : n ? Math.sin(a) : 1);
}
/** How many waves round a period of so many shots. (The last sine of an even count is nothing at every shot.) */
const wavesRound = (shots) => 1 + 2 * Math.min(ROUNDS, shots >> 1);

/** `out[to + x] += Σ f_j · rows[j · w + x]`, over every other row j from `from` to `end`: three rows in one go, for most of the time went into fetching the sum and putting it back. */
function addRows(out, to, rows, w, f, at, from, end) {
  for (let j = from; j < end; j += 6) {
    const a = f[at + j], b = j + 2 < end ? f[at + j + 2] : 0, c = j + 4 < end ? f[at + j + 4] : 0, ra = j * w, rb = b ? (j + 2) * w : ra, rc = c ? (j + 4) * w : ra;
    for (let x = 0; x < w; x++) out[to + x] += a * rows[ra + x] + b * rows[rb + x] + c * rows[rc + x];
  }
}

/** One part of a shot told by its waves: `out[y · mx + x]`. */
function toWaves(data, at, w, h, cx, cy, mx, my, mid, out) {
  for (let y = 0; y < h; y++) {
    const row = y * mx;
    for (let k = 0; k < mx; k++) mid[row + k] = 0;
    for (let x = 0, half = w >> 1; x < half; x++) {
      const a = data[at + 2 * (y * w + x)], b = data[at + 2 * (y * w + w - 1 - x)], even = a + b, odd = a - b, r = x * mx;
      for (let k = 0; k + 1 < mx; k += 2) { mid[row + k] += even * cx[r + k]; mid[row + k + 1] += odd * cx[r + k + 1]; }
      if (mx & 1) mid[row + mx - 1] += even * cx[r + mx - 1];
    }
    if (w & 1) { const x = w >> 1, v = data[at + 2 * (y * w + x)]; for (let k = 0; k < mx; k++) mid[row + k] += v * cx[x * mx + k]; }
  }
  // (the two rows as far from either end are one for the even waves, their sum, and one for the odd, their difference)
  for (let y = 0; y < h >> 1; y++) for (let k = 0, a = y * mx, b = (h - 1 - y) * mx; k < mx; k++) { const p = mid[a + k], q = mid[b + k]; mid[a + k] = p + q; mid[b + k] = p - q; }
  out.fill(0);
  for (let j = 0; j < my; j++) for (let y = 0, half = j & 1 ? h >> 1 : Math.ceil(h / 2), to = j * mx; y < half; y += 3) {
    const row = (i) => (j & 1 ? h - 1 - i : i) * mx, f = cy[y * my + j], g = y + 1 < half ? cy[(y + 1) * my + j] : 0, e = y + 2 < half ? cy[(y + 2) * my + j] : 0, a = row(y), b = g ? row(y + 1) : a, c = e ? row(y + 2) : a;
    for (let k = 0; k < mx; k++) out[to + k] += f * mid[a + k] + g * mid[b + k] + e * mid[c + k];
  }
}

/** All that is needed to come back: a plane of cells from a box of waves, `bx` by `by` of the `across` that a row has. */
function fromWaves(q, at, across, bx, by, step, w, h, cx, cy, mx, my, mid, out) {
  const halfW = Math.ceil(w / 2);
  for (let j = 0; j < by; j++) {
    const from = at + j * across;
    let last = bx;                                            // (the farther up, the fewer: a row ends at the last wave that is something)
    while (last > 0 && !q[from + last - 1]) last--;
    for (let x = 0; x < halfW; x++) {
      let even = 0, odd = 0;
      const r = x * mx;
      for (let k = 0; k < last; k += 2) even += q[from + k] * cx[r + k];
      for (let k = 1; k < last; k += 2) odd += q[from + k] * cx[r + k];
      mid[j * w + x] = step * (even + odd); mid[j * w + w - 1 - x] = step * (even - odd);
    }
  }
  // (the even waves of the other way and the odd ones apart: the cells of the lower half have the same two, with one of the signs turned)
  out.fill(0);
  for (let y = 0; y < h >> 1; y++) {
    const top = y * w, low = (h - 1 - y) * w, r = y * my;
    addRows(out, top, mid, w, cy, r, 0, by); addRows(out, low, mid, w, cy, r, 1, by);
    for (let x = 0; x < w; x++) { const even = out[top + x], odd = out[low + x]; out[top + x] = even + odd; out[low + x] = even - odd; }
  }
  if (h & 1) { const y = h >> 1; addRows(out, y * w, mid, w, cy, y * my, 0, by); }
}

// ---- a film into a file

/** Whether that is a film at all. */
export function isFilm(f) {
  if (!f || !(f.period > 0) || !Number.isFinite(f.start) || !Array.isArray(f.side)) return false;
  const [w, h] = f.side, { shots } = f, whole = (x, most) => Number.isInteger(x) && x >= 2 && x <= most;
  return whole(w, MOST_SIDE) && whole(h, MOST_SIDE) && whole(shots, MOST_SHOTS) && f.data?.length === 2 * w * h * shots;
}

/** The rounding: what is nearly nothing is nothing, for a one costs more than it gives. */
const roundTo = (v, step) => { const m = Math.floor(Math.abs(v) / step + 0.4); return v < 0 ? -m : m; };
/** The step that leaves an error of `loss` of all the waves `z` have, in steps. */
function* stepFor(z, loss, rest) {
  const PART = 1 << 14;
  let all = 0;
  for (let i = 0; i < z.length; i++) { all += z[i] * z[i]; if (!(i % PART)) yield* rest(); }
  if (!(all > 0)) return Number.isFinite(all) ? 1 : NaN;
  const most = loss * loss * all;
  let lo = 0, hi = Math.sqrt(all);
  for (let n = 0; n < 18; n++) {
    const step = lo ? Math.sqrt(lo * hi) : hi / 1024;
    let off = 0;
    for (let i = 0; i < z.length && off <= most; i++) { const e = z[i] - step * roundTo(z[i], step); off += e * e; if (!(i % PART)) yield* rest(); }
    if (off > most) hi = step; else lo = step;
    if (lo && hi / lo < 1.01) break;
  }
  return lo || hi / 1024;
}

/** The film as bytes, in steps; null where it is none, or where a number in it is none. */
export function* packSteps(film, { loss = LOSS, rest = createRest() } = {}) {
  if (!isFilm(film)) return null;
  const { side: [w, h], shots, data } = film, across = Math.min(WAVES, w), up = Math.min(WAVES, h), plane = across * up, waves = wavesRound(shots);
  const cx = cosines(w, across), cy = cosines(h, up), mid = new Float32Array(h * across), shot = new Float32Array(plane), z = new Float32Array(2 * waves * plane);
  for (let s = 0; s < shots; s++) for (let c = 0; c < 2; c++) {
    toWaves(data, 2 * w * h * s + c, w, h, cx, cy, across, up, mid, shot);
    yield* rest();
    for (let t = 0; t < waves; t++) { const f = roundAt(t, s, shots), to = (2 * t + c) * plane; for (let i = 0; i < plane; i++) z[to + i] += f * shot[i]; }
    yield* rest();
  }
  const step = yield* stepFor(z, loss, rest);
  if (!(step > 0)) return null;
  const q = new Int32Array(z.length), boxes = new Uint8Array(4 * waves);
  for (let p = 0; p < 2 * waves; p++) {
    let mx = 0, my = 0;
    for (let y = 0, i = p * plane; y < up; y++) for (let x = 0; x < across; x++, i++) if ((q[i] = roundTo(z[i], step))) { my = y + 1; if (x >= mx) mx = x + 1; }
    boxes[2 * p] = mx; boxes[2 * p + 1] = my;
    yield* rest();
  }
  const to = createWriter(), chances = [chancesOf(), chancesOf()];
  yield* inOrder(q, waves, across, up, boxes, (near, i) => writeNumber(to, chances[i < 2 * plane ? 0 : 1], near, q[i]), rest);
  const body = to.done(), out = new Uint8Array(HEAD + boxes.length + body.length), head = new DataView(out.buffer);
  head.setUint16(0, MARK); head.setUint8(2, FORM); head.setUint8(3, waves);
  head.setUint16(4, w); head.setUint16(6, h); head.setUint16(8, shots); head.setUint8(10, across); head.setUint8(11, up);
  head.setFloat32(12, film.period); head.setFloat32(16, film.start); head.setFloat32(20, step);
  out.set(boxes, HEAD); out.set(body, HEAD + boxes.length);
  head.setUint32(SUM, sumOf(out));
  return out;
}

/**
 * And back, in steps; null where the bytes are no film. `most`: no side of it is to have more cells than this (the waves are told on as many cells as one likes: a card that keeps its flows on fewer has them at once, in a part of the time).
 */
export function* unpackSteps(bytes, { most = Infinity, rest = createRest() } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length < HEAD) return null;
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (head.getUint16(0) !== MARK || head.getUint8(2) !== FORM || head.getUint32(SUM) !== sumOf(bytes)) return null;
  const waves = head.getUint8(3), side = [head.getUint16(4), head.getUint16(6)], shots = head.getUint16(8), across = head.getUint8(10), up = head.getUint8(11), step = head.getFloat32(20), body = HEAD + 4 * waves;
  if (side.some((x) => x < 2 || x > MOST_SIDE) || shots < 2 || shots > MOST_SHOTS || waves !== wavesRound(shots) || across !== Math.min(WAVES, side[0]) || up !== Math.min(WAVES, side[1]) || !(step > 0) || bytes.length < body) return null;
  const boxes = bytes.subarray(HEAD, body), plane = across * up;
  if (boxes.some((x, i) => x > (i & 1 ? up : across))) return null;
  const q = new Int32Array(2 * waves * plane), from = createReader(bytes, body), chances = [chancesOf(), chancesOf()];
  yield* inOrder(q, waves, across, up, boxes, (near, i) => { q[i] = readNumber(from, chances[i < 2 * plane ? 0 : 1], near); }, rest);
  if (from.over()) return null;
  // (on fewer cells: the waves that these can hold, and as strong)
  const [w, h] = side.map((x) => Math.min(x, Math.max(2, Math.floor(most)))), much = step * Math.sqrt((w * h) / (side[0] * side[1]));
  const cx = cosines(w, across), cy = cosines(h, up), mid = new Float32Array(up * w), planes = [0, 1, 2, 3].map(() => new Float32Array(w * h)), [au, av, bu, bv] = planes, data = new Float32Array(2 * w * h * shots);
  for (let t = 0; t < waves; t += t ? 2 : 1) {
    let any = false;
    for (let p = 0; p < 4; p++) {                              // (the cosine's two parts, and the sine's)
      const k = t + (p >> 1), c = p & 1, bx = p > 1 && !t ? 0 : Math.min(w, boxes[4 * k + 2 * c]), by = bx ? Math.min(h, boxes[4 * k + 2 * c + 1]) : 0;
      if (bx) any = true;
      fromWaves(q, (2 * k + c) * plane, across, bx, by, much, w, h, cx, cy, across, up, mid, planes[p]);
      yield* rest();
    }
    // (a cosine is the same as long before the end as after the beginning, and a sine has its sign turned)
    if (any) for (let s = 0; 2 * s <= shots; s++) {
      const f = roundAt(t, s, shots), g = t ? roundAt(t + 1, s, shots) : 0, to = 2 * w * h * s, back = s > 0 && 2 * s < shots ? 2 * w * h * (shots - s) : -1;
      for (let i = 0; i < w * h; i++) {
        const a = f * au[i], b = g * bu[i], c = f * av[i], d = g * bv[i];
        data[to + 2 * i] += a + b; data[to + 2 * i + 1] += c + d;
        if (back >= 0) { data[back + 2 * i] += a - b; data[back + 2 * i + 1] += c - d; }
      }
      yield* rest();
    }
  }
  return { period: head.getFloat32(12), side: [w, h], shots, start: head.getFloat32(16), data };
}

export const packFilm = (film, how) => whole(packSteps(film, how));
export const unpackFilm = (bytes, how) => whole(unpackSteps(bytes, how));

/** How far the film b is off the film a, as a part of a (both on the same cells). */
export function filmError(a, b) {
  let off = 0, all = 0;
  for (let i = 0; i < a.data.length; i++) { off += (a.data[i] - b.data[i]) ** 2; all += a.data[i] ** 2; }
  return all > 0 ? Math.sqrt(off / all) : off > 0 ? Infinity : 0;
}
