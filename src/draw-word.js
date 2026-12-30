// draw-word.js — a drawing as a word of the address (`drawn=`, page-address.js), so that a link opens what he drew.
//
//   drawnWord(packed)    the word for a drawing as the browser's store has it (draw-model.js, packDrawing)
//   drawnFrom(word, kind)   such a drawing read back, on a surface of this kind, for unpackDrawing; null for no word of ours
//
// The word is a row of whole numbers written as bits, six to a letter, the letters those that an address leaves as they are. Each thing begins at a letter and stands by itself, in the order they were made, and ends with a letter that
// goes by its others (sealOf): the last word of an address may be cut off on its way, or changed, and what comes before that is read. (One letter changed, and the rest was read as other things: a pulse that grows by 50 units a
// period, and the page stood still)
//
// A line is told on a grid of its own, a twelfth of its width: no point of it lies farther off than that, half a pixel for the pen as it opens, whatever the zoom that it was drawn at. From its first point on each is told by the
// step to it. A cannon is told to a part in 10⁹, for one that Solve has closed is to be closed when it is read.
// Not told: a thing's phase and the size of a bead, for nothing on the page sets them, and the names, which are the store's.
// What was drawn some repeats farther on round a tube's ring than its numbers say (draw-model.js, `on`) says so before how opaque it is: FAR_ON, which no opacity is, and how many.
// Pure: no DOM, no WebGL.

import { fixPoint, someDir, angleTo, turned } from './draw-geom.js';
import { thinLine } from './draw-model.js';

/**
 * So many letters has the word at the most, and with the rest of the address, some 100 to 250, that is about 1,500: a link stays one line of a message. A drawing that takes more is told on a grid twice as coarse and then four times;
 * where that is too long still, the last things that he made are in it, as many as fit. (Left out altogether, a link of an evening's drawing would open on another picture)
 */
export const WORD_MOST = 1300;
const LEVELS = [0, 1, 2];
const VERSION = '1', LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** The word's last letter, too little to be a thing: a chat takes a `_` or a `-` at the end of an address for the end of its sentence. */
const END = '0';
const TYPES = ['s', 'w', 'c', 'p'], TAU = 2 * Math.PI, FAR_ON = 127;
const sealOf = (text) => { let sum = 1; for (const c of text) sum = (5 * sum + LETTERS.indexOf(c)) % 64; return LETTERS[sum]; };
/** A pace in turns a period is told in these parts: a quarter of a turn, as the bar has it, and a spoke of up to twelve, as Solve has it, are whole numbers of them. */
const PACE = 27720;
/** How fine a cannon's place is told, and its heading, its pace and its life. */
const CLOSE = 30;

function writer() {
  let text = '', six = 0, n = 0;
  const put = (v, bits) => { for (let k = bits - 1; k >= 0; k--) { six = 2 * six + (Math.floor(v / 2 ** k) % 2); if (++n === 6) { text += LETTERS[six]; six = n = 0; } } };
  // (a whole number that is mostly under 2^k takes k + 1 bits, and two more for each time that it is twice as large)
  const whole = (v, k) => { const bits = bitsOf(v, k); put(0, bits - k - 1); put(v + 2 ** k, bits); };
  return {
    put, whole, signed: (v, k) => whole(folded(v), k),
    // (a length: its power of two, and `bits` of what is left)
    real: (x, bits) => { const e = Math.floor(Math.log2(x)); put(Math.max(0, Math.round((e + 19 + x / 2 ** e) * 2 ** bits)), bits + 6); },
    done: () => { while (n) put(0, 1); return text + sealOf(text); },
  };
}
const folded = (v) => (v < 0 ? -2 * v - 1 : 2 * v);
const bitsOf = (v, k) => { let bits = k + 1; while (2 ** bits <= v + 2 ** k) bits++; return bits; };

function reader(text, from) {
  let at = from, six = 0, n = 0, over = false;
  const bit = () => { if (!n) { six = LETTERS.indexOf(text[at++] ?? ' '); if (six < 0) { over = true; six = 63; } n = 6; } return (six >> --n) & 1; };
  const get = (bits) => { let v = 0; for (let k = 0; k < bits; k++) v = 2 * v + bit(); return v; };
  const whole = (k) => { let more = 0; while (!bit()) if (++more > 48) { over = true; return 0; } return 2 ** (more + k) + get(more + k) - 2 ** k; };
  return {
    get, whole, signed: (k) => { const v = whole(k); return v % 2 ? -(v + 1) / 2 : v / 2; },
    real: (bits) => { const v = get(bits + 6) / 2 ** bits, e = Math.floor(v); return (1 + v - e) * 2 ** (e - 20); },
    at: () => at, over: () => over,
  };
}

/** The grid that is as fine as `q`, a length: its step is 2^-e. */
const gridOf = (q) => Math.max(0, Math.min(40, Math.ceil(-Math.log2(q))));
/** Which order of `whole` tells these numbers in the fewest bits. */
function orderFor(list) {
  let best = 0, least = Infinity;
  for (let k = 0; k < 16; k++) { let sum = 0; for (const v of list) sum += 2 * bitsOf(folded(v), k) - k; if (sum < least) { least = sum; best = k; } }
  return best;
}

/** The points [x, y, …] of a line, k numbers to a point, as whole steps of a grid: the first by itself, and then the way to each. */
function lineOf(kind, it, level) {
  const k = kind === 'S' ? 3 : 2, tol = (it.w / 24) * 2 ** level, e = gridOf(2 * tol), raw = [], out = [];
  for (let i = 0; i + k <= it.p.length; i += k) raw.push(...fixPoint(kind, [it.p[i], it.p[i + 1], it.p[i + 2]]));
  const pts = thinLine(kind, raw, tol);
  let was = null;
  for (let i = 0; i < pts.length; i += 3) {
    const at = pts.slice(i, i + k).map((x) => Math.round(x * 2 ** e));
    if (was && at.every((x, j) => x === was[j])) continue;
    out.push(...at.map((x, j) => (was ? x - was[j] : x)));
    was = at;
  }
  return { k, e, steps: out };
}

function tellThing(kind, it, level) {
  const W = writer(), type = TYPES.indexOf(it.t), k = kind === 'S' ? 3 : 2;
  W.put(type, 2);
  if (it.ink[0] === 'c') W.put(Number(it.ink[1]), 4); else { W.put(1, 1); W.put(parseInt(it.ink.slice(1), 16), 24); }
  if (it.on) { W.put(FAR_ON, 7); W.signed(it.on, 2); }
  W.put(Math.round(100 * it.a), 7);
  W.real(it.w, 6);
  const pace = () => W.signed(Math.round(it.sp * PACE), 14);
  if (it.t === 's') {
    W.put(it.b, 4);
    if (it.b) pace();
    const { e, steps } = lineOf(kind, it, level), order = orderFor(steps.slice(k));
    W.put(e, 6); W.put(order, 4); W.whole(steps.length / k - 1, 4);
    steps.forEach((v, i) => W.signed(v, i < k ? e : order));
    return W.done();
  }
  // (a thing that stands: its place on the grid, and the way it heads from there)
  const isCannon = it.t === 'c', e = isCannon ? CLOSE : gridOf((it.t === 'w' ? it.r : it.sp * it.life) / 400), at = it.q.map((x) => Math.round(x * 2 ** e)), P = fixPoint(kind, at.map((x) => x / 2 ** e));
  if (!isCannon) W.put(e, 6);
  for (const x of at) W.signed(x, e);
  const bits = isCannon ? CLOSE + 2 : 14, a = angleTo(kind, P, someDir(kind, P), it.d) / TAU;
  W.put(Math.round((a - Math.floor(a)) * 2 ** bits) % 2 ** bits, bits);
  W.put(it.n, 5);
  if (it.t !== 'p') W.real(it.r, 10);
  if (it.t === 'w') pace(); else { W.real(it.sp, isCannon ? CLOSE : 10); W.real(it.life, isCannon ? CLOSE : 10); }
  return W.done();
}

/** The next thing of the word, as packDrawing has it. */
function readThing(kind, R) {
  const k = kind === 'S' ? 3 : 2, t = TYPES[R.get(2)], ink = R.get(1) ? '#' + R.get(24).toString(16).padStart(6, '0') : 'c' + R.get(3), first = R.get(7), far = first === FAR_ON ? { on: R.signed(2) } : null, a = (far ? R.get(7) : first) / 100, w = R.real(6), pace = () => R.signed(14) / PACE;
  if (t === 's') {
    const b = R.get(4), sp = b ? pace() : 1, e = R.get(6), order = R.get(4), n = R.whole(4) + 1, p = [];
    for (let i = 0; i < n && !R.over(); i++) for (let j = 0; j < k; j++) p.push(R.signed(i ? order : e) + (i ? p[p.length - k] : 0));
    return { t, ink, w, a, b, sp, r: 0, p: p.map((x) => x / 2 ** e), ...far };
  }
  const isCannon = t === 'c', e = isCannon ? CLOSE : R.get(6), q = Array.from({ length: k }, () => R.signed(e) / 2 ** e), P = fixPoint(kind, q), bits = isCannon ? CLOSE + 2 : 14, angle = (TAU * R.get(bits)) / 2 ** bits;
  const it = { t, ink, w, a, q, d: turned(kind, P, someDir(kind, P), angle), n: R.get(5), sp: 0, ph: 0, ...far };
  if (t !== 'p') it.r = R.real(10);
  if (t === 'w') it.sp = pace(); else { it.sp = R.real(isCannon ? CLOSE : 10); it.life = R.real(isCannon ? CLOSE : 10); }
  return it;
}

/** The letters of each thing, made once: at each fineness; or `read`, where the thing came from a word: those it had there, so that the page writes the same address again. */
const told = new WeakMap();
function lettersOf(kind, it, level) {
  if (!told.has(it)) told.set(it, {});
  const had = told.get(it);
  return had.read ?? (had[level] ??= tellThing(kind, it, level));
}

export function drawnWord({ kind, items }) {
  const room = WORD_MOST - VERSION.length - END.length, taken = [];
  let texts = [], left = room;
  for (const level of LEVELS) { texts = items.map((it) => lettersOf(kind, it, level)); if (texts.join('').length <= room) break; }
  for (const text of texts.reverse()) {
    if (text.length > room) continue;                    // (one endless scribble: the rest is told without it)
    if (text.length > left) break;
    taken.unshift(text); left -= text.length;
  }
  return items.length && !taken.length ? '' : VERSION + taken.join('') + END;
}

export function drawnFrom(word, kind) {
  if (typeof word !== 'string' || word[0] !== VERSION) return null;
  const items = [];
  for (let at = VERSION.length; at < word.length;) {
    const R = reader(word, at), it = readThing(kind, R), end = R.at();
    if (R.over() || word[end] !== sealOf(word.slice(at, end))) break;
    told.set(it, { read: word.slice(at, end + 1) });
    items.push(it); at = end + 1;
  }
  return { v: 1, kind, items };
}
