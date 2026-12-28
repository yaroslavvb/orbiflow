// body-torus.js — the flat torus o as the scissors have it: open at its waist, as every handle is.
//
// His note of Sun 27 Dec 2026, 14:58, with the scissors on: "doing the twist on the torus. There's nothing in the actual shape in the Fenchel-Nielsen cut that shows — there's nothing moving in this cut. So maybe
// follow the example of the twist of O". Until then the donut stood whole under them, and a Twist did no more than lean its print; and the Quotient, which is made of the lattice's own triangles, lay on it alike at
// every Twist.
//
// On The Twist of O a line goes once round the torus the long way, and the Twist winds it round the tube: it comes back to the loop that it set out from off by the Twist. So it is here. The loop is the waist. The
// scissors open it as they open a handle's (body-cut.js, body-twist.js): two rims with a cuff on either, and a bead on each, that meet at Twist 0 and stand off by the Twist. And while the Twist is under the hand
// the thin line goes from the one bead round all of the ring to the other. (A handle's is short, and across the cut: its tube ends in the rest of the surface. This one ends in itself.) It is the way straight
// across the pattern's tile, square to the waist, and so it leans as the print does.
//
// It takes no pair of pants and no mesh to be cut, for a torus is one tube bent round: a place of it is so far round the ring and so far round the tube. It is cut where it comes nearest to the home eye ("I want
// the cut facing the camera", he said of The Twist of O, 28 Nov): one place round the ring is as good a waist as another, and seen from there the gap is bare from rim to rim. The two ends draw apart square to
// the cut, and the ring goes along with them, less and less, up to its far side, which stands.
//
// The page has it for as long as the scissors are on, and until its rims have closed (page-body.js). Before and after that the donut is the stage's own (gl3-model.js, emitTorus): this one, closed, is that one, and
// wears its picture as that does. Pure: no DOM, no WebGL.
//
//   isTorus(m)              is it o?
//   makeTorus()             -> its figure: it answers all that the one of createBodyFigure does (body-figure.js) where a surface has its one cut from the first
//   alongWaist(fm, [a, b])  the lattice of a and b, told by a way along the waist and one on from there: so lies the repeat that it wears

import { AREA } from './flat.js';
import { modelOfEuclid } from './euclid-model.js';
import { SHAPES, TORUS_R as R, TORUS_r as r } from './surface-shapes.js';
import { MODEL_R, meshOf } from './surface-mesh.js';
import { CUFF, GAP, hitOn, numbersOn } from './body-cut.js';
import { coarse } from './body-draw.js';
import { pictureOf } from './open-unfold.js';
import { inversePlane } from './printed-unfold.js';
import { fromAxes } from './turn.js';
import { norm3 } from './gl-math.js';
import { I3 } from './hyp.js';

export const isTorus = (m) => m?.kind === 'E' && !!m.euclid && m.st?.key === 'o';
/**
 * The tube is cut round, so the way once round it is to be the waist, or so many times that. Where the copies have no colours of their own it is so. Where they have, the repeat is told by its shortest sides
 * (plane-sublattice.js), of which either may be the way round the tube; and another may as a slider goes. fm: the pattern's own two steps, the first of them the waist (euclid-model.js).
 */
export function alongWaist({ v1, v2 }, [a, b]) {
  const all = v1[0] * v2[1] - v1[1] * v2[0], stepsOf = ([x, y]) => [(x * v2[1] - y * v2[0]) / all, (v1[0] * y - v1[1] * x) / all].map(Math.round), less = (p, q, k) => p.map((v, i) => v - k * q[i]);
  let [on, round] = [stepsOf(a), stepsOf(b)];
  while (round[1]) [on, round] = [round, less(on, round, Math.round(on[1] / round[1]))];
  if (round[0] < 0) round = less([0, 0], round, 1);
  if (on[1] < 0) on = less([0, 0], on, 1);
  on = less(on, round, Math.round(on[0] / round[0]));
  return [round, on].map(([i, j]) => [i * v1[0] + j * v2[0], i * v1[1] + j * v2[1]]);
}

const TAU = 2 * Math.PI, smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** The grid of the stage's own drawing: so many steps round the ring, and so many round the tube. */
const [LONG, SHORT] = SHAPES.torus.charts()[0].n;
/** So many of its steps round the ring the cut stands from where the grid begins: a step or two aside from facing the home eye, so that one looks a little into the one end, as into a handle's. */
const AT = 87;
/** To either side of the cut so many steps round the ring are told anew, for a row of points to lie along the edge of the cuff: so many rows on the cuff, and so many from there to the first of the grid's own. */
const BESIDE = 12, ON_CUFF = 4, OFF_CUFF = 10, NEAR = ON_CUFF + OFF_CUFF, ROWS = LONG - 2 * BESIDE + 2 * NEAR;
/** The beads meet on the tube's very top, a quarter round from its outermost line: there the line of The Twist of O runs at Twist 0, and all of it is in sight from the home eye. The names stand by a place of the rims a little below that line, past the outline of the donut. */
const TOP = 0.25, NAMED = Math.round(0.9 * SHORT);
/** A tap means the end whose rim is no farther than this share of the ring. */
const NEAR_END = 1 / 6;
/** The line of the Twist is told by so many points. */
const POINTS = 144;

let still = null;
/** How the stage has the donut at rest: its axes in the stage's world, the first to the middle of the cut, the second along the ring there and the third up from it; and how many times larger than its own measure. */
function atRest() {
  if (still) return still;
  const c = Math.cos((TAU * AT) / LONG), s = Math.sin((TAU * AT) / LONG), axes = [[c, s, 0], [-s, c, 0], [0, 0, 1]].map(meshOf(SHAPES.torus).place), scale = Math.hypot(...axes[0]);
  return (still = { scale, start: fromAxes(...axes.map((a) => a.map((v) => v / scale))) });
}
/** How far a place goes along the ring's way at the cut as the ends draw apart. ring: how far round it lies, from the one rim (0) to the other (1), in turns. */
const goes = (ring) => ((ring < 0.5 ? 1 : -1) * GAP * MODEL_R * (1 + Math.cos(TAU * ring))) / 4;
/** Where the place so far round the ring and so far round the tube stands with the ends so far apart, by those axes, as large as the stage has it. */
function placeAt(ring, tube, apart) {
  const { scale } = atRest(), a = TAU * ring, v = TAU * tube, far = scale * (R + r * Math.cos(v));
  return [far * Math.cos(a), far * Math.sin(a) + apart * goes(ring), scale * r * Math.sin(v)];
}
/** How far round the ring the row k of the mesh lies at the place `tube` of the tube, in turns: the cuff is as wide on the inside of the ring as on its outside. */
function ringAt(k, tube) {
  if (2 * k > ROWS) return 1 - ringAt(ROWS - k, tube);
  if (k >= NEAR) return (BESIDE + k - NEAR) / LONG;
  const cuff = (CUFF * (R + r)) / (TAU * (R + r * Math.cos(TAU * tube)));
  return k <= ON_CUFF ? (cuff * k) / ON_CUFF : cuff + ((BESIDE / LONG - cuff) * (k - ON_CUFF)) / OFF_CUFF;
}

let made = null;
/** The shape, once, as body-cut.js tells one that is cut: { X, N, n, tri (the print first, then either cuff), node, band, sides, wide … }; and `at`, how far round the ring and the tube each of its points lies, in turns. */
function shapeOf() {
  if (made) return made;
  const n = (ROWS + 1) * (SHORT + 1), point = (k, j) => k * (SHORT + 1) + j, X = new Float64Array(3 * n), N = new Float64Array(3 * n), at = new Float64Array(2 * n), D = new Float64Array(3 * n), node = new Int32Array(n), parts = [[], [], []];
  for (let k = 0; k <= ROWS; k++) for (let j = 0; j <= SHORT; j++) {
    const i = point(k, j), tube = j / SHORT, ring = ringAt(k, tube), a = TAU * ring, v = TAU * tube;
    X.set(placeAt(ring, tube, 0), 3 * i); N.set([Math.cos(v) * Math.cos(a), Math.cos(v) * Math.sin(a), Math.sin(v)], 3 * i);
    at.set([ring, tube], 2 * i); D[3 * i + 1] = goes(ring);
    // (the last line round the ring is the first one again, for the print to begin anew there)
    node[i] = point(k, j % SHORT);
    if (k < ROWS && j < SHORT) { const [b, c, d] = [point(k + 1, j), point(k, j + 1), point(k + 1, j + 1)]; parts[k < ON_CUFF ? 1 : k >= ROWS - ON_CUFF ? 2 : 0].push(i, b, c, b, d, c); }
  }
  const rim = (k) => Array.from({ length: SHORT }, (_, j) => point(k, j)), count = parts.map((x) => x.length / 3);
  const sides = [0, 1].map((s) => ({ c: 1, s, key: s ? 'c1+' : 'c1-', other: 1 - s, rim: rim(s ? ROWS : 0), from: count[0] + s * count[1], count: count[1 + s] }));
  return (made = { X, N, n, at, node, sides, wide: CUFF * MODEL_R, gap: GAP, cuts: [1], base: { size: MODEL_R, middle: [0, 0, 0] }, open: { D }, tri: Uint32Array.from(parts.flat()), band: Int8Array.from(count.flatMap((many, s) => Array(many).fill(s - 1))) });
}

export function makeTorus() {
  const cut = shapeOf(), { base: { size }, sides } = cut, { start } = atRest(), pos = Float32Array.from(cut.X), norm = Float32Array.from(cut.N);
  // (step: its points have moved; token: another one when they have come to rest elsewhere. body-figure.js)
  let step = 0, token = {}, apart = 0, told = null, twisted = null, shade = null;

  /** The two sides of the repeat that it wears, as the pattern lies in the picture, y up: once round the tube, and round the ring. (Where none is worn it is the pattern's own tile) */
  function sidesOf({ st }, cell) {
    if (cell?.basis) { const [ax, ay, bx, by] = cell.basis; return [[ax, -ay], [bx, -by]]; }
    const { v1, v2 } = modelOfEuclid(st), V = st.view;
    return [v1, v2].map(([x, y]) => [V[0] * x + V[1] * y, V[3] * x + V[4] * y]);
  }
  /** Where its points lie in the pattern now, about the tile's middle; and by how much of a turn of the tube its two beads stand off (lean). */
  function tell(now, cell) {
    const { st } = now, [a, b] = sidesOf(now, cell), word = [...a, ...b, ...st.view, st.len, st.tw].join();
    if (told?.word === word) return;
    const uv = new Float32Array(2 * cut.n), once = Math.hypot(...a), area = Math.abs(a[0] * b[1] - a[1] * b[0]);
    // (the tile's middle lies half way round the grid of the stage's own drawing, both ways: from there to here the print goes on over the tile's edge, and begins again)
    for (let i = 0; i < cut.n; i++) { const u = cut.at[2 * i + 1] - 0.5, v = cut.at[2 * i] + AT / LONG - 1.5; uv[2 * i] = u * a[0] + v * b[0]; uv[2 * i + 1] = u * a[1] + v * b[1]; }
    // (a repeat of several copies, which have colours or times of their own, goes so many of them round the tube and has so many waists round the ring, each with the one Twist)
    told = { word, cell, lean: ((st.tw || 0) * area * st.len ** 2) / (AREA * once ** 2), mesh: { pos, norm, uv, tri: cut.tri, get body() { return token; }, get step() { return step; } } };
  }
  function record(now, cell = null) {
    const wears = cell ?? told?.cell ?? null;
    tell(now, wears);
    const { mesh } = told;
    return { id: 'torus', kappa: 0, front: 'up', start, mesh: { at: () => mesh }, view: pictureOf(wears), home: inversePlane(now.st.view), camera: () => I3, centre: [0, 0, 0], radius: size, rails: [], seams: [], ends: [], figure };
  }
  function stand(share) {
    if (share === apart) return false;
    const { X, open: { D } } = cut;
    for (let i = 0; i < pos.length; i++) pos[i] = X[i] + share * D[i];
    apart = share; step++;
    if (share === 0 || share === 1) token = {};
    return false;
  }

  // ---- what is seen on it

  const at3 = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], off = (x, out, d) => x.map((v, k) => v + d * size * out[k]);
  const cuffs = (theme, chosen) => (apart ? sides.map((x) => ({ first: 3 * x.from, count: 3 * x.count, share: smooth(1.4 * apart), rgb: chosen(x.key) ? theme.hi || theme.ink : theme.ink })).filter((x) => x.share > 0.002) : []);
  /** The names of its two ends, each at a place of its rim, outward and to its own side of the cut; and the number of the cut, in the gap where that is nearest the eye. */
  function marks(eye) {
    const names = sides.map(({ key, c, s, rim }) => { const i = rim[NAMED], x = at3(i); return { key, c, s, x, at: off(x, norm3([cut.N[3 * i], s ? -0.8 : 0.8, cut.N[3 * i + 2]]), 0.085) }; });
    const numbers = apart ? numbersOn(cut, { eye }).map(({ c, points: [i, k], out }) => { const y = at3(k), x = at3(i).map((v, q) => (v + y[q]) / 2); return { key: 'w' + c, c, number: true, whole: false, x, at: off(x, out, 0.02) }; }) : [];
    return [...names, ...numbers];
  }
  /** It with few points, for what stands behind it: those of the two halves of the ring apart, for the rims are in one place when they are closed. */
  function hides() {
    if (!shade) { const { X, n, tri, at } = cut; shade = { ...coarse({ X, n, tri, piece: Uint8Array.from({ length: n }, (_, i) => (at[2 * i] < 0.5 ? 0 : 1)) }, 0.055 * size), step: -1 }; shade.pos = new Float32Array(3 * shade.of.length); }
    if (shade.step !== step) { shade.of.forEach((i, k) => shade.pos.set(pos.subarray(3 * i, 3 * i + 3), 3 * k)); shade.step = step; }
    return { pos: shade.pos, n: shade.of.length, tri: shade.tri, m: shade.tri.length / 3 };
  }
  /** What a ray meets: the end whose cuff or whose part of the ring is there, and none on the ring's far side. */
  function hit(from, ray) {
    const h = hitOn(cut, pos, from, ray);
    if (!h) return null;
    const ring = [0, 1, 2].reduce((sum, c) => sum + h.at[c] * cut.at[2 * cut.tri[3 * h.tri + c]], 0), s = +(ring > 0.5);
    return Math.min(ring, 1 - ring) < NEAR_END ? { key: sides[s].key, c: 1, s, t: h.t } : { t: h.t, none: true };
  }
  const rims = () => (apart ? sides.map(({ key, c, s, rim }) => ({ key, c, s, points: rim.map(at3) })) : []);
  /** The beads, and, where the Twist of the cut c is under the hand, the line from the one to the other (body-twist.js, twistsAt). The same object for as long as nothing of it has changed. */
  function twists(c) {
    const { lean } = told ?? { lean: 0 }, isHeld = String(c) === '1', word = `${step}|${isHeld}|${lean}`;
    if (twisted?.word === word) return twisted;
    const out = apart, on = (ring) => placeAt(ring, TOP + lean * (0.5 - ring), apart), isSeen = out > 0.02;
    return (twisted = {
      word, of: cut, beads: isSeen ? sides.map(({ key, c, s }) => ({ key, c, s, out, at: on(s) })) : [],
      lines: isSeen && isHeld ? [{ c: 1, out, points: Array.from({ length: POINTS + 1 }, (_, k) => on(k / POINTS)) }] : [],
    });
  }

  const none = () => [];
  const figure = {
    id: 'torus', size, stance: { id: 'torus', start }, record, stand, cuffs, marks, hides, hit, rims, twists,
    // (nobody cuts it another way: there is no loop to be shown about two of its ends, and nothing is chosen on it but those, which are lit by their cuffs)
    cutAs() {}, loopAbout: () => null, dashes: none, arcs: none, choose() {}, after: () => true, fits: isTorus,
    /** Unfold opens the donut by a way of its own, cut or not (torus-unfold.js). */
    formOf: () => 'torus',
    /** It is there for the scissors alone, and goes with them: the page's own drawing is this one, closed. */
    isLent: true,
    get step() { return step; }, get apart() { return apart; }, get moving() { return false; }, get cuts() { return cut.cuts; }, get cut() { return cut; },
  };
  return figure;
}
