// field-piece.js — the surface's own piece, for a field that is worked out on it (fields.js): its walls and what the way over each costs in colors and in
// time, its outline in one chart that keeps angles, the grid over that, and the places that its waves come from. Pure: no DOM, no WebGL.
//
// The law of "Time + Color" (tc-kernel.js): the picture at g x is that at x with its colors changed by σ(g), τ(g) T later, and run backwards where g turns
// time round. A film A(x, t) = e^{iωt} B(x), with such a field for each color, keeps to it when
//
//     B(g x) = e^{−2πiτ} B(x),     and where g turns time round     B(g x) = e^{−2πiτ} conj B(x),     and the fields of the colors change places by σ(g).
//
// So the field is worked out once, on the surface's own piece, whatever the law costs, and a copy is told from it by the number of its value. (The fluid of the Jets
// has a piece as large as all the copies that differ, and a film of its last period for a time that runs backwards: a flow has no such symmetry.)
//
// And where time by itself moves the colors on (tc-store.js, `step`: his "advancing by half a period, also rotates the colors") every color is the next one a beat later, A_{c+s}(x, t + a beat) = A_c(x, t). So the colors that a beat carries into one
// another are one field, a family, which each of them has as many beats later as it takes to come to it from the first. The walls then change the families' places, and a family may come over a wall some beats later than its offset says: `late`.
//
// All places are told in one frame, with the piece's own point p0 at the middle of the chart: a point of the hyperboloid, of the plane (x, y, 1) or of the
// sphere, p0 = (0, 0, 1) in each; and its place in the chart, z: Poincaré's disc, the plane itself, or the sphere from the point opposite the middle. A ball's piece may lie far to one side of p0, half of the ball about a
// place near its edge: there the frame has the piece's own middle in the middle, and p0 beside it (`own`).

import { tcGroup } from './tc-kernel.js';
import { apply3, invIso, maxAbsDiff3, mul3 } from './gl-math.js';
import { flipsIso } from './tc-group.js';
import { jetFrames } from './jet-nozzles.js';
import { ROSETTE_CELL } from './euclid-rosette.js';
import { MAX_FLUID_WALLS } from './domain-capacity.js';

const TAU = 2 * Math.PI, I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], OPPOSITE = I3.map((x) => -x);
/** How far the piece is followed in its chart where it has no end: in a cusp or a funnel, and on a ball toward the point opposite its middle. */
const FAR = { H: 0.97, E: Infinity, S: 4 };
/** So many ways out of its middle the piece is measured along. */
const WAYS = 1440;
/** So many texels beyond the piece's walls the field is told from its home: a stencil reaches one, and the picture's soft reading two. */
const BESIDE = 3;
/** A home is told by a cubic where so many of the sixteen texels about it are the piece's own. */
const NARROW = 9;
/** Where a side of the piece is just so many texels long, as at the most that a grid may have, no more of them for the last digits of its length, which a cut makes others: with a line more what the field is held by was laid slanted, or the card would not have it. */
const HAIR = 1e-3;
/** Two walls are one that lie no farther apart than this part of the way to them: a cut puts the far ones of four handles a fifth of it off, by the last digits alone. */
const SAME = 1e-3;

/** The isometry that carries the point p to the middle of the chart. */
export function toMiddle(kind, p) {
  if (kind === 'E') return [1, 0, -p[0], 0, 1, -p[1], 0, 0, 1];
  const [x, y, z] = p, r = Math.hypot(x, y);
  if (r < 1e-12) return kind === 'S' && z < 0 ? [1, 0, 0, 0, -1, 0, 0, 0, -1] : I3.slice();
  const c = x / r, s = y / r, k = kind === 'H' ? -r : r;
  return mul3([c, -s, 0, s, c, 0, 0, 0, 1], mul3([z, 0, -r, 0, 1, 0, k, 0, z], [c, s, 0, -s, c, 0, 0, 0, 1]));
}

/** The isometry that carries the middle of a ball's piece about p0, its places in the mean, to the middle of the chart. */
function middleOfBall({ p0, walls: { all } }) {
  const In = toMiddle('S', p0), ends = all.map((g) => apply3(In, apply3(g, p0))), sum = [0, 0, 0];
  for (let i = 0; i < 360; i++) {
    const c = Math.cos(i * TAU / 360), s = Math.sin(i * TAU / 360);
    let R = Math.PI;
    for (const w of ends) R = Math.min(R, Math.atan2(1 - w[2], w[0] * c + w[1] * s));
    const out = 0.5 * R - 0.25 * Math.sin(2 * R);
    sum[0] += c * out; sum[1] += s * out; sum[2] += 0.5 * Math.sin(R) ** 2;
  }
  const l = Math.hypot(...sum);
  return l > 1e-6 ? mul3(toMiddle('S', sum.map((x) => x / l)), In) : In;
}

/** The place in the chart of the point x, and the point of the place (a, b): null off the plane. */
export const placeOf = (kind, x) => (kind === 'E' ? [x[0], x[1]] : [x[0] / (1 + x[2]), x[1] / (1 + x[2])]);
export function pointOf(kind, a, b) {
  if (kind === 'E') return [a, b, 1];
  const r2 = a * a + b * b;
  if (kind === 'H') { if (!(r2 < 0.99999)) return null; const k = 1 / (1 - r2); return [2 * a * k, 2 * b * k, (1 + r2) * k]; }
  const k = 1 / (1 + r2);
  return [2 * a * k, 2 * b * k, (1 - r2) * k];
}
/** How long the chart's unit is on the surface, r² from its middle. */
export const unitAt = (kind, r2) => (kind === 'H' ? 2 / Math.max(1e-3, 1 - r2) : kind === 'S' ? 2 / (1 + r2) : 1);
/** How far the points x and y of the surface are from one another. */
export const farOf = (kind, x, y) => (kind === 'H' ? Math.acosh(Math.max(1, x[2] * y[2] - x[0] * y[0] - x[1] * y[1])) : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2]))) : Math.hypot(x[0] - y[0], x[1] - y[1]));

/**
 * The piece of the surface whose own domain is `base` (baseFluidDomain), under the assignment `tc` that is on (tcPlanOn), or none:
 *   own            the piece's own point p0 in that frame, the middle but on a ball
 *   kind, walls    { w (where the wall's motion carries the middle), g, gInv, flip, vi (its value's number) }, and In, Out: from the domain's frame to this one and back
 *   N, mul, kinds  the values, their table of products, and each as { t (a part of the period), r, p (the colors' places), f (the copy is turned over; told only where there are two `sides`) }; n: how many colors
 *   shown, of      the numbers of the colors that are there, of so many that the law has (colorsOf): all that follows counts by their places in that list
 *   colors, beats, step   how many there are, how many beats the period has, and by how many colors a beat moves them on (1 and 0: by none). With a step `n`, `t` and `p` are of the families, `late` says by how much more of the
 *                  period each comes later than the first (null: none does), and `whole` has { t, p } of the colors themselves, by which the picture goes
 *   sides          2 where a mirror costs half a period (twoSided), else 1
 *   lat            of a flat surface: its two slides { e1, e2, inv }, and the numbers of the powers of their values, `pa` and `pb`; null: it has none
 *   turn, at       of a flat surface: how far its frame is turned against the plane's own axes (after a cut on 2222, scroll-frame.js), and its point there
 *   sign           by which it is known again, whatever its walls are called: where they stand, and what they cost
 *   strip, rim     where a strip ends either way of the middle's height, { lo, hi }; and a rosette's round rim, { x, y, r }
 *   reach(a)       how far it goes from its middle that way, in the chart; box: [x0, y0, x1, y1], and `wide`, the one that has the tips of its cusps too; area; size: the side of a square as large
 */
export function fieldPiece(base, tc = null) {
  const grp = tcGroup(base);
  if (!grp) return null;
  const { kind, p0 } = grp, turn = (kind === 'E' && base.scrollAngle) || 0, cos = Math.cos(turn), sin = Math.sin(turn), In = kind === 'H' ? I3 : kind === 'S' ? middleOfBall(grp) : mul3([cos, -sin, 0, sin, cos, 0, 0, 0, 1], toMiddle(kind, p0)), Out = kind === 'H' ? I3 : invIso(kind, In), into = (M) => (kind === 'H' ? M : mul3(mul3(In, M), Out));
  const list = tc ? tc.walls.map(({ g, gInv, vi }) => ({ g, gInv, vi })) : grp.walls.all.map((g) => ({ g, gInv: invIso(kind, g), vi: 0 }));
  const own = kind === 'S' ? apply3(In, p0) : [0, 0, 1], walls = list.map(({ g, gInv, vi }) => { const G = into(g); return { g: G, gInv: into(gInv), w: apply3(G, own), flip: flipsIso(kind, G), vi }; });
  // (a ball without a symmetry has no wall, and no chart has all of it. Its field is one that is alike at opposite places, so that half of the ball has it)
  if (kind === 'S' && !walls.length) walls.push({ g: OPPOSITE, gInv: OPPOSITE, w: own.map((x) => -x), flip: true, vi: 0 });
  const N = tc ? tc.N : 1, m = tc ? tc.m : 1, of = tc ? tc.n : 1, shown = colorsOf(tc), n = shown.length, step = shown.indexOf(tc?.step ?? 0);
  const { families, beats, to } = familiesOf({ n, step, beats: tc?.beats ?? 1 }), kinds = tc ? tc.vals.map((v) => kindOf({ ...v, p: shown.map((c) => shown.indexOf(v.p[c])) }, m, to, families, beats)) : [{ t: 0, r: 0, p: [0], f: 0, late: null, whole: { t: 0, p: [0] } }];
  const slide = ([x, y]) => [cos * x - sin * y, sin * x + cos * y], [i0, i1, i2, i3] = base.inv ?? [0, 0, 0, 0];
  const L = kind === 'E' && !base.rosette ? { e1: slide(base.e1), e2: slide(base.e2), inv: [i0 * cos - i1 * sin, i0 * sin + i1 * cos, i2 * cos - i3 * sin, i2 * sin + i3 * cos], frieze: !!base.frieze, pa: tc ? tc.lat.pa : [0], pb: tc ? tc.lat.pb : [0] } : null;
  const c = 0.5 * ROSETTE_CELL, P = {
    kind, key: base.key, own, walls, In, Out, N, n: families, shown, of, colors: n, beats, step, mul: tc ? tc.mul : [0], kinds, lat: L, sides: 1, turn, at: [p0[0], p0[1]], sign: '',
    strip: base.frieze ? { lo: -base.stripHalf - p0[1], hi: base.stripHalf - p0[1] } : null,
    rim: base.rosette ? { x: c - p0[0], y: c - p0[1], r: c * base.rosette.rim } : null,
    // (a cusp or a funnel. The far corners of a closed surface of four handles are as good as at the rim, and the fluid's own word for that is not this one: a third of such a surface had no Storm)
    hasIdeal: !!(base.hasFunnel || base.allCusps?.length),
  };
  P.reach = (a) => reachOf(P, Math.cos(a), Math.sin(a));
  measure(P);
  if (isHalved(P)) twoSided(P);
  const round = (x) => Math.round(1e4 * x) / 1e4 + 0, tells = P.walls.map(({ w, vi }) => { const k = P.kinds[vi]; return `${round(Math.atan2(w[1], w[0]))}:${w.map(round)}:${round(k.t)}${k.r}${k.f}${k.p}${k.late?.map(round) ?? ''}`; });
  P.sign = `${kind}${P.n}${beats > 1 ? `/${n}+${P.step}` : ''}|${tells.sort().join('|')}`;
  return P;
}
/**
 * The numbers of the colors that are there: those that the first, the piece's own, becomes in some copy or with some beat. Of four that go on by two at a time, on a surface that changes none by one, there are two, and the film is that of two
 * colors. (Told as four it had a field that nobody saw: the Pool a third of its light less, the Crystal paler gems, and with eight no room for the second side of a mirror. A reader's find, Thu 31 Dec 2026.) A law that leaves the first alone is told as it is.
 */
function colorsOf(tc) {
  const { n = 1, step = 0, vals = [] } = tc ?? {}, there = new Set([0]);
  for (const c of there) { there.add((c + step) % n); for (const { p } of vals) there.add(p[c]); }
  return there.size > 1 ? [...there].sort((a, b) => a - b) : Array.from({ length: n }, (_, c) => c);
}
/** The families of the colors that a beat carries into one another: how many, after how many beats a color is back, and of each color its family, and how many beats it takes to come to it from the first of that. */
function familiesOf({ n, step, beats }) {
  const families = n / beats, to = new Array(n);
  for (let family = 0; family < families; family++) for (let k = 0; k < beats; k++) to[(family + k * step) % n] = { family, k };
  return { families, beats, to };
}
/** The value `v` of a copy as the fields have it, `m` parts to the period. (In whole numbers until the last: which offsets are one is asked by the last digit.) */
function kindOf(v, m, to, families, beats) {
  const at = Array.from({ length: families }, (_, family) => to[v.p[family]]), of = m * beats, first = at[0].k, late = at.map(({ k }) => mod(first - k, beats) / beats);
  return { t: mod(v.t * beats - first * m, of) / of, r: v.r ? 1 : 0, p: at.map(({ family }) => family), f: 0, late: late.some(Boolean) ? late : null, whole: { t: v.t / m, p: v.p } };
}

/**
 * Are the two one piece under one law, whatever their walls and the kinds of their copies are called? Each wall of the one stands where one of the other does, to a thousandth of its way, and costs the same; but for one that touches the piece in a
 * corner alone, which is found or not by the last digits. (By the words of their signs three handles were another piece after every fourth cut, and seven cones after one of six. A slow slide of a Length moves the walls by less than that at a step:
 * whoever asks this again and again asks of the first piece, and not of the last. fields.js, carryFields)
 */
export function isSamePiece(a, b) {
  if (a.sign === b.sign) return true;
  if (a.kind !== b.kind || a.colors !== b.colors || a.step !== b.step || a.n !== b.n || a.sides !== b.sides || Math.abs(a.area / b.area - 1) > 1e-4) return false;
  const costs = (P, { vi, flip }) => { const { t, r, p, f, late } = P.kinds[vi]; return `${Math.round(1e4 * t) % 1e4}:${r}:${f}:${p}:${late?.map((x) => Math.round(1e4 * x)) ?? ''}:${flip}`; };
  const isIn = (P, Q) => P.walls.every((wall) => Q.walls.some((o) => Math.hypot(o.w[0] - wall.w[0], o.w[1] - wall.w[1], o.w[2] - wall.w[2]) < SAME * (P.kind === 'E' ? P.size : Math.max(1, Math.abs(wall.w[2]))) && costs(P, wall) === costs(Q, o)) || !isSide(P, wall));
  return isIn(a, b) && isIn(b, a);
}
/** Does the piece end at that wall, and not in one corner alone? */
function isSide({ kind, own, ways }, wall) {
  let n = 0;
  for (let i = 0; i < WAYS; i++) { const a = (i * TAU) / WAYS; if (reachOf({ kind, own, walls: [wall], strip: null, rim: null }, Math.cos(a), Math.sin(a)) < ways[i] + 1e-9 && ways[i] < FAR[kind]) n++; }
  return n > 1;
}

/**
 * Does a mirror cost half a period, and leave a color where it is? The law is B(g x) = −B(x) there, so that such a field is nothing all along it: a dark line on the edge of every tile (*442 with half a period on its mirrors, found on
 * Thu 31 Dec 2026).
 */
const isHalved = ({ walls, kinds }) => walls.some(({ g, flip, vi }) => { const { t, r, p, late } = kinds[vi]; return flip && !r && p.some((to, c) => to === c && Math.abs(mod(t + (late?.[c] ?? 0), 1) - 0.5) < 1e-9) && maxAbsDiff3(mul3(g, g), I3) < 1e-6; });
/**
 * So there each color has two fields, which every motion that turns the surface over exchanges: F and F′, with F′(g x) = −F(x) over such a mirror. Along it one is the other half a period later, and neither is nothing. Both are shown everywhere,
 * in the one ink, and what they show together keeps the law as one does. The values are told apart by the side then: v, and v + N for the copies that are turned over.
 */
function twoSided(P) {
  const { N, mul, kinds, walls } = P, all = 2 * N;
  return Object.assign(P, {
    sides: 2, N: all, kinds: [0, 1].flatMap((f) => kinds.map((k) => ({ ...k, f }))), walls: walls.map((w) => ({ ...w, vi: w.vi + (w.flip ? N : 0) })),
    mul: Array.from({ length: all * all }, (_, i) => { const a = Math.floor(i / all), b = i % all; return mul[(a % N) * N + (b % N)] + (a >= N === b >= N ? 0 : N); }),
  });
}

/**
 * The law as the card has it (field-gl.js), a row for each kind of copy, KIND_ROW places of four numbers:
 *   0      (cos, −sin) of 2π times the part of the period that it is behind; 1 where its time runs backwards, and 2 more where it is turned over; 0
 *   1, 2   where each of the eight colors goes there; where a beat moves the colors on, each family of them
 *   3, 4   by how much more of the period each of those comes later than the first
 *   5      what the picture goes by, where every color is its own: as the first, by the offset itself, and last where each of the eight colors goes, three digits of two for each, from the first on: twenty-four, as many as the number has
 *   6      and the way back: which color has come to be each of the eight, in the same digits; 0, 0, 0
 */
export const KIND_ROW = 7;
export function kindRows({ N, n, colors, kinds }) {
  const rows = new Float32Array(4 * KIND_ROW * N);
  kinds.forEach(({ t, r, p, f, late, whole }, v) => {
    const o = 4 * KIND_ROW * v, turn = (by) => [Math.cos(TAU * by), -Math.sin(TAU * by), r + 2 * f];
    let to = 0, from = 0;
    for (let i = 0; i < 8; i++) { const j = colors > 1 ? whole.p[i] ?? i : i; rows[o + 4 + i] = n > 1 ? p[i] ?? i : i; rows[o + 12 + i] = late?.[i] ?? 0; to += j * 8 ** i; from += i * 8 ** j; }
    rows.set(turn(t), o); rows.set([...turn(whole.t), to, from], o + 20);
  });
  return rows;
}

/** How far the piece goes from its middle the way (c, s), as its chart has it: half the way to where the nearest wall's motion carries the middle stands the wall. */
function reachOf({ kind, own, walls, strip, rim }, c, s) {
  let r = FAR[kind];
  for (const { w } of walls) {
    const k = w[0] * c + w[1] * s;
    if (kind === 'S') r = Math.min(r, Math.tan(0.5 * Math.atan2(own[2] - w[2], k - own[0] * c - own[1] * s)));
    else if (kind === 'E') { if (k > 0) r = Math.min(r, (0.5 * (w[0] * w[0] + w[1] * w[1])) / k); } else if (k > w[2] - 1) { const t = (w[2] - 1) / k; r = Math.min(r, t / (1 + Math.sqrt(1 - t * t))); }
  }
  if (strip && s) r = Math.min(r, (s > 0 ? strip.hi : strip.lo) / s);
  if (rim) { const b = rim.x * c + rim.y * s; r = Math.min(r, b + Math.sqrt(Math.max(0, b * b + rim.r * rim.r - rim.x * rim.x - rim.y * rim.y))); }
  return r;
}

function measure(P) {
  const box = [0, 0, 0, 0], ways = new Float64Array(WAYS);
  let area = 0;
  for (let i = 0; i < WAYS; i++) {
    const a = (i * TAU) / WAYS, c = Math.cos(a), s = Math.sin(a), r = reachOf(P, c, s), r2 = r * r;
    ways[i] = r;
    box[0] = Math.min(box[0], r * c); box[1] = Math.min(box[1], r * s); box[2] = Math.max(box[2], r * c); box[3] = Math.max(box[3], r * s);
    area += P.kind === 'E' ? 0.5 * r2 : P.kind === 'H' ? (2 * r2) / (1 - r2) : (2 * r2) / (1 + r2);
  }
  P.ways = ways; P.box = box; P.area = (area * TAU) / WAYS; P.size = Math.sqrt(P.area);
  // (a cusp gets narrower than the way from one of these directions to the next long before its tip. The box that has the tips too is for who tells what is there in one line: field-quantum.js)
  P.wide = box.slice();
  if (P.hasIdeal && P.kind === 'H') for (let i = 0; i < WAYS; i++) {
    if (ways[i] < 0.7 || ways[i] < ways[(i + 1) % WAYS] || ways[i] < ways[(i + WAYS - 1) % WAYS]) continue;
    let a = ((i - 1) * TAU) / WAYS, b = ((i + 1) * TAU) / WAYS;
    for (let k = 0; k < 40; k++) { const p = a + (b - a) / 3, q = b - (b - a) / 3; if (reachOf(P, Math.cos(p), Math.sin(p)) < reachOf(P, Math.cos(q), Math.sin(q))) a = p; else b = q; }
    const c = Math.cos(a), s = Math.sin(a), r = reachOf(P, c, s);
    P.wide = [Math.min(P.wide[0], r * c), Math.min(P.wide[1], r * s), Math.max(P.wide[2], r * c), Math.max(P.wide[3], r * s)];
  }
}

const mod = (a, n) => ((a % n) + n) % n;
/** So many fours of walls there are at the most. */
export const WALL_FOURS = Math.ceil(MAX_FLUID_WALLS / 4);
/**
 * The walls as the picture's shader looks for the one that a place is farthest beyond (field-shaders.js, farthest), four at a time: of each the three numbers whose product with the place, a point of the surface's frame, is how far that is beyond it
 * (`beyond`, below), in three rows of WALL_FOURS times four. Where there is none they are nought, and nothing is beyond that.
 */
export function wallFours({ kind, own, walls }) {
  const out = new Float32Array(12 * WALL_FOURS);
  walls.slice(0, MAX_FLUID_WALLS).forEach(({ w: [a, b, c] }, i) => { (kind === 'H' ? [a, b, 1 - c] : kind === 'S' ? [a - own[0], b - own[1], c - own[2]] : [a, b, -0.5 * (a * a + b * b)]).forEach((v, e) => { out[4 * WALL_FOURS * e + i] = v; }); });
  return out;
}
/**
 * Which copy of the piece the point x lies in, and where it is at home: { x (its home), vi (the number of the value of that copy) }, and with `G` asked for the
 * motion that brings it home. The shader's own steps (field-shaders.js, homeOf): whole slides of the lattice first, and then over the wall that it is farthest beyond, until it is in.
 */
export function homeOf(P, x, wantsG = false) {
  const { kind, own, walls, N, mul, lat } = P;
  let [a, b, c] = x, vi = 0, G = wantsG ? I3 : null;
  if (lat) {
    const { e1, e2, inv, pa, pb } = lat, i = Math.round(inv[0] * a + inv[1] * b), j = lat.frieze ? 0 : Math.round(inv[2] * a + inv[3] * b);
    if (i || j) {
      const u = i * e1[0] + j * e2[0], v = i * e1[1] + j * e2[1];
      a -= u; b -= v; vi = mul[pa[mod(i, pa.length)] * N + pb[mod(j, pb.length)]];
      if (G) G = [1, 0, -u, 0, 1, -v, 0, 0, 1];
    }
  }
  for (let step = 0; step < 400; step++) {
    let best = null, most = kind === 'H' ? 1e-9 * c : kind === 'E' ? 1e-9 : 1e-12;
    for (const wall of walls) { const d = beyond(kind, wall.w, a, b, c, own); if (d > most) { most = d; best = wall; } }
    if (!best) break;
    const g = best.gInv, u = g[0] * a + g[1] * b + g[2] * c, v = g[3] * a + g[4] * b + g[5] * c;
    c = kind === 'H' ? Math.sqrt(1 + u * u + v * v) : kind === 'E' ? 1 : g[6] * a + g[7] * b + g[8] * c;
    a = u; b = v; vi = mul[vi * N + best.vi];
    if (G) G = mul3(g, G);
  }
  return { x: [a, b, c], vi, G };
}
/** How far the point (a, b, c) is beyond the wall whose motion carries the middle to w: more than nothing where it is nearer to w than to the middle, and the most for the nearest. */
const beyond = (kind, w, a, b, c, own) => (kind === 'H' ? c - c * w[2] + a * w[0] + b * w[1] : kind === 'S' ? a * (w[0] - own[0]) + b * (w[1] - own[1]) + c * (w[2] - own[2]) : a * w[0] + b * w[1] - 0.5 * (w[0] * w[0] + w[1] * w[1]));

/**
 * The grid over the piece, its texels `dx` wide in the chart: { w, h, x0, y0, dx, own, map }, x0 and y0 the corner of its first texel. isWide: as far as the tips of its cusps, where the piece itself is finer than a texel. `map` has four numbers a texel: where its home is, in
 * texels from the first one's middle, the number of the copy's value, and 1 for one of the piece's own, 0 for one beside it (a quarter where it touches the piece, and an eighth more where that is narrow at its home), -1 for one that nobody reads. Beyond the end of a strip or a rosette lies what
 * is as far within it, as over a mirror that costs nothing: no wave comes back from there with another phase.
 */
export function gridOf(P, dx, isWide = false) {
  const { kind, ways } = P, box = isWide ? P.wide : P.box, pad = BESIDE + 1, x0 = box[0] - pad * dx, y0 = box[1] - pad * dx, w = Math.ceil((box[2] - x0) / dx - HAIR) + pad, h = Math.ceil((box[3] - y0) / dx - HAIR) + pad, map = new Float32Array(4 * w * h), ring = new Uint8Array(w * h);
  const at = (i, j) => [x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx], homeAt = (a, b) => { const x = pointOf(kind, ...within(P, a, b)), h = x && homeOf(P, x); return h && { vi: h.vi, z: placeOf(kind, h.x) }; };
  let own = 0;
  // (between two of the ways out the piece has no corner that reaches much farther than either, and what lies by its edge is asked of the walls themselves)
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const [a, b] = at(i, j), r = Math.hypot(a, b), way = mod(Math.atan2(b, a) / TAU, 1) * WAYS, n = Math.floor(way) % WAYS, one = ways[n], next = ways[(n + 1) % WAYS];
    map[4 * k] = i; map[4 * k + 1] = j; map[4 * k + 3] = -1;
    if (r > Math.max(one, next) + 1.5 * dx) continue;
    if (r >= Math.min(one, next) - 1.5 * dx) { const it = homeAt(a, b); if (!it || Math.hypot(it.z[0] - a, it.z[1] - b) > 1e-7) continue; }
    map[4 * k + 3] = 1; own++;
  }
  // (by the rings about it: told by how far a texel lies beyond the piece on its way out of the middle, those by the walls of a sharp corner were nobody's, and each such corner had a star)
  // (about the outermost of the piece's own alone, for the nearest of them always is one)
  const isOwn = (k) => map[4 * k + 3] === 1, isInner = (k) => { for (let b = -w; b <= w; b += w) for (let a = -1; a <= 1; a++) if (!isOwn(k + b + a)) return false; return true; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (isOwn(j * w + i) && !isInner(j * w + i)) for (let b = -BESIDE; b <= BESIDE; b++) for (let a = -BESIDE; a <= BESIDE; a++) {
    const u = i + a, v = j + b, k = v * w + u, far = Math.max(Math.abs(a), Math.abs(b));
    if (u >= 0 && v >= 0 && u < w && v < h && map[4 * k + 3] !== 1 && (!ring[k] || ring[k] > far)) ring[k] = far;
  }
  for (let k = 0; k < w * h; k++) if (ring[k]) {
    const it = homeAt(...at(k % w, Math.floor(k / w)));
    if (!it) continue;
    const u = (it.z[0] - x0) / dx - 0.5, v = (it.z[1] - y0) / dx - 0.5, i0 = Math.floor(u) - 1, j0 = Math.floor(v) - 1;
    let n = 0;
    // (where the piece is narrow, in a sharp corner or down a cusp, the sixteen texels about a home are for the most part not the piece's own: they read one another, and a cubic through them grows without end)
    for (let j = j0; j < j0 + 4; j++) for (let i = i0; i < i0 + 4; i++) if (i >= 0 && j >= 0 && i < w && j < h && map[4 * (j * w + i) + 3] === 1) n++;
    map[4 * k] = u; map[4 * k + 1] = v; map[4 * k + 2] = it.vi; map[4 * k + 3] = (ring[k] === 1 ? 0.25 : 0) + (n < NARROW ? 0.125 : 0);
  }
  return { w, h, x0, y0, dx, own, map };
}
/** A place beyond the end of a strip, or of a rosette, as far within it; any other as it is. */
function within({ strip, rim }, a, b) {
  if (strip) return [a, b > strip.hi ? 2 * strip.hi - b : b < strip.lo ? 2 * strip.lo - b : b];
  if (!rim) return [a, b];
  const u = a - rim.x, v = b - rim.y, r = Math.hypot(u, v), k = r > rim.r ? (2 * rim.r - r) / r : 1;
  return [rim.x + k * u, rim.y + k * v];
}

// ---- where the waves come from

/** The features that a wave comes from, at the place of their own frame. A cusp sends it from its tip; the open ends of a strip, a rosette and a funnel take what comes. */
const SENDS = { cone: 1, corner: 1, free: 1, mirror: 1, cross: 1, port: 1, round: 1, cusp: 1, 'ideal-corner': 1 };
/** A step of the length d along a frame's heading. */
const along = (kind, d) => (kind === 'H' ? [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)] : I3);
/** So far about a place it is looked at from all sides, in the surface's own size. */
const ROUND = 0.02;

/**
 * The sources of the surface's waves: { kind, fi, order, x (the place, at home), tip (a cusp: the ideal point, as long as its horocycle of length 1 has it), isCore, turn }. isCore: to go round the place
 * costs time, so that the field is nothing there and turns about it, `turn` times in a round (a part of one or more, with its sign); at a corner of mirrors, NaN. around: the kinds of the copies that lie about it.
 * A surface that has none has one, in the middle of its piece.
 */
export function sourcesOf(model, base, P) {
  const out = [], seen = new Set();
  for (const f of jetFrames(model, base)) {
    // (the two ends of a handle stand on one line, about which they are one another's image: the second half of its length farther on)
    const D = f.kind === 'round' ? mul3(f.D, along(P.kind, 0.5 * (f.whole || f.len))) : f.D, x = apply3(P.In, [D[2], D[5], D[8]]), name = `${f.kind}:${f.fi}:${f.sub}`;
    if (!SENDS[f.kind] || !x.every(Number.isFinite) || seen.has(name)) continue;
    seen.add(name);
    const isTip = f.kind === 'cusp' || f.kind === 'ideal-corner', src = { kind: f.kind, fi: f.fi, order: f.order || 1, x: homeOf(P, x).x, tip: null, isCore: false, turn: 0 };
    if (isTip) { const t = apply3(P.In, apply3(f.D, [0, -1, 1])), h = homeOf(P, apply3(P.In, apply3(f.D, DEEP)), true); src.tip = apply3(h.G, t); src.x = h.x; }
    Object.assign(src, costOf(P, src, isTip ? { D: f.D } : null));
    out.push(src);
  }
  return out.length ? out : [{ kind: 'free', fi: 0, order: 1, x: [0, 0, 1], tip: null, isCore: false, turn: 0, around: [P.kinds[0]] }];
}
/** A place inside a cusp, at x = 0.25 and y = 3 of its frame. */
const DEEP = [0.25 / 3, (1 - 0.0625 - 9) / 6, (1 + 0.0625 + 9) / 6];

/** What a round about the source costs in time: by the copies that lie about it, one after another. */
function costOf(P, { x, order }, cusp) {
  // (eight places to each copy that may lie about it)
  const { kind, kinds } = P, n = cusp ? 48 : Math.max(48, 8 * Math.min(500, order)), seen = new Set();
  const at = cusp
    ? (i) => { const u = i / n, y = 3; return apply3(P.In, apply3(cusp.D, [u / y, (1 - u * u - y * y) / (2 * y), (1 + u * u + y * y) / (2 * y)])); }
    : (() => { const back = invIso(kind, toMiddle(kind, x)), e = ROUND * P.size, r = kind === 'E' ? e : kind === 'H' ? Math.tanh(0.5 * e) : Math.tan(0.5 * e); return (i) => apply3(back, pointOf(kind, r * Math.cos((i + 0.37) * (TAU / n)), r * Math.sin((i + 0.37) * (TAU / n)))); })();
  let sum = 0, isMirrored = false, last = null;
  for (let i = 0; i <= n; i++) {
    const p = at(i % n || (cusp && i === n) ? i : 0), h = homeOf(P, i === n && !cusp ? at(0) : p, true), k = kinds[h.vi], flip = flipsIso(kind, h.G);
    seen.add(k);
    if (last && (last.flip !== flip || last.r !== k.r)) isMirrored = true;
    // (from one copy to the next the phase goes the short way: a part of a round between -1/2 and 1/2)
    if (last && !isMirrored && k.t !== last.t) { let d = k.t - last.t; d -= Math.round(d - 1e-9); sum -= d; }
    last = { t: k.t, r: k.r, flip };
  }
  const isCore = new Set([...seen].map((s) => s.t)).size > 1;
  return { isCore, turn: isCore ? (isMirrored ? NaN : sum) : 0, around: [...seen] };
}
