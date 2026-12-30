// skin-ball.js — a sheet that lies on the page's figure of a hyperbolic surface where the figure is one ball, whatever stands on it: cone points and
// cusps, handles, funnels, mirrors plain and with corners. Pure: no DOM, no WebGL.
//
// The sheet is a cell twice over (unfold-handle-cell.js, makeWorld: a polygon with a corner for every cone point and a run of sides for every opening), the
// cell on the half of the ball behind and its mirror image on the half toward the eye, joined all round along the ball's seam: as Unfold has it, whose tile
// keeps the cell whole and opens the front. Unfold lays its own sheets on the same figures, from the shape its cell has when it is shut; here a point goes
// from the cell to the figure and past no shape between, so that the cell only has to have the surface's ends and not its orders (skin-twin.js), and nothing
// is asked of a kaleidoscope.
//
//   the rim of the cell   goes once round the half: a seam along the great circle from one end to the next, evenly by its length on the figure; an opening
//                         along the half of its neck's rim
//   the inside            evenly from its rim (unfold-cell.js, evenWithin), on the half as it is seen from the pole behind it, its openings pressed flat (pressing)
//   a crown               along its neck, over the gap and up its cup (unfold-lead.js, crownWay); its corners stand round the neck where the figure has
//                         them, a quarter turn from where the seams meet it, and the turn is made on the way down the neck
//   a handle              each of its two cuffs is a strip of the cell that covers its half of the tube
//   a cross-cap           a strip too: it is told as half a tube that brings its own shape along (`half`: skin-caps.js)
//   a funnel              beyond the waist the sheet runs on in a collar, which is the bell
//   a cusp                the cell's needle goes up the horn, by its width: its mouth is the horn's foot, and it ends where little of the pattern is left (hornLaw)
//
//   ballSheet(pose, W, names, marks, rest, patterns, made) -> in steps (in-steps.js), { scene, pos, rails, stand, spikes } | null

import { apply, form, dist, footOn, offLine } from './vendor/folding/hyperbolic/h2.js';
import { COLLAR } from './vendor/folding/hyperbolic/mesh.js';
import { isMouth } from './unfold-handle-cell.js';
import { foldMesh } from './unfold-handle-mesh.js';
import { ringsFor } from './unfold-handle.js';
import { tubeHalves } from './unfold-handle-lead.js';
import { HORN_LOG, HORN_MOUTH, HORN_TOP, ballReach, crownMark, crownWay, neckProfile } from './unfold-lead.js';
import { TAU, acrossNeedle, cellOf, clampNum, evenWay, evenWithin, inNeedle, onBell, wrapPi, wrapTau } from './unfold-cell.js';
import { towardRim } from './vendor/folding/hyperbolic/kaleido.js';
import { add3 as add, cross3 as cross, dot3 as dot, norm3 as unit, scale3 as scale } from './gl-math.js';
import { createRest } from './in-steps.js';

/** A needle is no wider at its mouth than this share of its width at the foot of the cell's middle on either of its sides. */
const NEARER = 0.75;
/** The needle of a mirror's corner has a mouth this much narrower than a cusp's: a horn's foot takes a good part of the ball, but an open end only a little of its crown's rim, and the sheet is not to be drawn together there. (On a tube too: and the surface's own corner is cut across the deeper, on whose two sides the cut stands higher and lower.) */
export const TIP_MOUTH = 0.4;
/** Toward the eye, and the picture's own right and up (figure-homes.js: the ball's ends stand in the plane of the last two, counter-clockwise). */
const EYE = [0, 1, 0], RIGHT = [-1, 0, 0], UP = [0, 0, 1];
const round = (a) => [-Math.cos(a), 0, Math.sin(a)], angleOf = (d) => Math.atan2(dot(d, UP), dot(d, RIGHT));
/** The share f of the way from a to b. */
const between = (a, b, f) => { const l = dist(a, b), s0 = Math.sinh((1 - f) * l), s1 = Math.sinh(f * l), s = Math.sinh(l); return l > 1e-12 ? [0, 1, 2].map((i) => (s0 * a[i] + s1 * b[i]) / s) : a.slice(); };
/** How much of the pattern may be left out beyond the end of a cusp's horn or of a corner's at infinity, by its area; and how thin a needle may be made to end for that. */
const LEFT = 0.05, THINNEST = 0.001;
/** So many rings the cell's mesh has of the number that Unfold's has. */
const SHARE = 0.7;
/** From 0 to 1, level at either end. */
const softly = (x) => { const t = clampNum(x, 0, 1); return t * t * (3 - 2 * t); };
/** From 0 to 1 and level at 1 alone, and nowhere steeper than 1.25: softly is 1.5 in its middle, and where there is little room that is too much. */
const firmly = (x) => { const t = clampNum(x, 0, 1); return t < 0.6 ? 1.25 * t : 1 - 1.5625 * (1 - t) ** 2; };
/** The direction at the angle g from D, at the angle chi round it from E toward N. */
const turnFrom = (D, E, N, g, chi) => { const c = Math.cos(g), x = Math.sin(g) * Math.cos(chi), y = Math.sin(g) * Math.sin(chi); return [0, 1, 2].map((i) => c * D[i] + x * E[i] + y * N[i]); };

/** The cell's ends in their order round it: { type, at: the corner it stands at, or side, sides: the run of sides it is, role: which end of a handle, mirror: its number }. */
function endsOfCell({ sides }) {
  const out = [], k = sides.length;
  for (let s = 0; s < k; s++) {
    const { type, cone, role, mirror, start } = sides[s];
    if (cone >= 0) out.push({ type: start === Infinity ? 'cusp' : 'cone', at: s });
    if (isMouth(sides[s])) out.push({ type: 'port', side: s, sides: 1, role });
    if (type === 'open') out.push({ type: 'funnel', side: s, sides: 1 });
    if (type !== 'mirror' || (s && sides[s - 1].type === 'mirror' && sides[s - 1].mirror === mirror)) continue;
    let n = 1;
    while (s + n < k && sides[s + n].type === 'mirror' && sides[s + n].mirror === mirror) n++;
    out.push({ type: n > 1 || sides[s].cornerOrder || sides[(s + n) % k].cornerOrder ? 'crown' : 'mirror', side: s, sides: n, mirror });
  }
  return out;
}

/** The cell's ends, each with the ball's end of its name (`e`), and a handle's with the tube; null where the ball has others. */
function paired(list, names, ball, tubes) {
  const ends = ball.ends || [], on = list.map((a, i) => {
    const { f, c, s } = names[i] || {}, tube = a.type === 'port' ? tubes.find((t) => t.c === c) : null, e = ends.find((x) => (f !== undefined ? x.kind === 'spike' && x.f === f : x.c === c && x.s === s));
    return e && e.dir && (!tube || tube[a.role] === e) ? { ...a, e, tube } : null;
  });
  const kinds = { cone: (e) => e.kind === 'spike' && !e.cusp, cusp: (e) => e.kind === 'spike' && !!e.cusp, port: (e) => e.kind === 'port', funnel: (e) => !!e.flare && !!e.bell && !!e.bell.rings && e.bell.rings.length > 1, mirror: (e) => e.kind === 'mirror' && !e.flare, crown: (e) => e.kind === 'crown' };
  return ends.length === list.length && on.every((a) => a && kinds[a.type](a.e) && (a.type !== 'port' || a.tube) && (a.side === undefined || Number.isFinite(a.e.thB + a.e.rimH + a.e.rimR))) ? on : null;
}

/**
 * The cell as unfold-cell.js reads one, whose helpers go by it: `read` its sides, its mouths with the corners of their mirrors and its needles, H the scene's part
 * that it was read from, which Unfold's own plans ask for. signOf(s): what stands for the order of the mirror's corner s, where a plan goes by it (skin-twin.js);
 * tip: how wide the mouths of the mirrors' needles are, against a cusp's.
 */
export function readCell(W, signOf = (s) => W.sides[s].cornerOrder, tip = 1) {
  const { cell, sides } = W, { k, normals, verts, ideal, xi } = cell, seam = (s) => sides[s].type === 'outer' || sides[s].type === 'inner';
  const features = sides.map((sd, s) => (sd.cone >= 0 ? { kind: 'cone', order: sd.start, ideal: ideal[s] } : sd.cornerOrder ? { kind: 'corner', order: signOf(s), ideal: ideal[s] } : null));
  const tips = [], cusps = [];
  sides.forEach((sd, s) => {
    if (!ideal[s]) return;
    // (its mouth is a share of its width at the middle of the cell, and on the nearer half of either side: where many cusps stand side by side their mouths would run into one another)
    const n1 = normals[(s + k - 1) % k], n2 = normals[s], mid = [0, 0, 1];
    (sd.cone >= 0 ? cusps : tips).push({ cls: s, xi: xi[s], n1, n2, mouth: (sd.cone >= 0 ? 1 : tip) * Math.min(HORN_MOUTH * (form(mid, n1) + form(mid, n2)), NEARER * form(footOn(n2, mid), n1), NEARER * form(footOn(n1, mid), n2)) });
  });
  const H = { O: { K: { k, normals, verts, ideal, xi }, glued: sides.map((_, s) => seam(s)), features, opens: sides.map((sd) => sd.type === 'open' || sd.type === 'cuff') }, mesh: { pieces: [{ M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }], root: 0 }, tips, cusps };
  return { read: cellOf(H), cusps, tips, H };
}

/**
 * Where the ball's directions go when more ends stand on it than have room in the picture's plane: they stand in rings before the plane and behind it
 * (figure-homes.js, placeHomes), and the seam goes to and fro between them. The directions are told as the half sees them where all the ends stand evenly in
 * the plane; each keeps its place in the row from end to end, leans before the plane or behind it as the ends beside it do, and goes round as far as the ends
 * of the rings it is between. The seam's to and fro is gone twice as far above it as the rings are from the plane (any
 * sooner, and it would fold the half over), and toward the pole the way round is even again: the middle of the half knows nothing of it.
 * null where the ends of a ring do not come in their order round it.
 */
function leaning(list) {
  const n = list.length, latOf = (d) => Math.asin(clampNum(d[1], -1, 1)), full = Math.PI / 2;
  list.forEach((a) => { a.lat = latOf(a.e.dir); });
  // (a ring: the ends that stand as high as the next lower one, or a little higher, where they have pushed one another off their places)
  const levels = [], high = Math.max(...list.map((a) => Math.abs(a.lat)));
  list.map((a, i) => ({ i, lat: a.lat, az: angleOf(a.e.dir) })).sort((a, b) => a.lat - b.lat).forEach((x) => { const L = levels[levels.length - 1]; if (L && x.lat - L.hi < 0.15) { L.on.push(x); L.hi = x.lat; } else levels.push({ lo: x.lat, hi: x.lat, on: [x] }); });
  for (const L of levels) L.on.sort((a, b) => a.i - b.i);
  // (each ring's way round, once more than whole: from the place in the row of all the ends to the angle)
  for (const L of levels) {
    let az = L.on[0].az, all = 0;
    L.way = L.on.map((x, j) => { const step = j ? wrapTau(x.az - L.on[j - 1].az) : 0; az += step; all += step; return [x.i, az]; });
    const m = L.on.length, last = m > 1 ? wrapTau(L.on[0].az - L.on[m - 1].az) : TAU;
    if (Math.abs(all + last - TAU) > 1e-6) return null;
    L.way.push([L.on[0].i + n, L.way[0][1] + TAU]);
    // (how fast it goes round at each end: between the stretches before it and after it, and nearer the slower, so that it never turns back)
    const pace = L.way.slice(1).map(([x, y], j) => (y - L.way[j][1]) / (x - L.way[j][0]));
    L.pace = pace.map((after, j) => { const before = pace[(j + m - 1) % m]; return (2 * before * after) / (before + after); });
    L.pace.push(L.pace[0]);
    L.off = L.on.reduce((sum, x, j) => sum + (L.way[j][1] - (TAU * x.i) / n) / m, 0);
  }
  /** A ring's angle at the place x of the row. */
  const angleAt = ({ way, pace }, x) => {
    const x0 = way[0][0], turns = Math.floor((x - x0) / n), y = x - turns * n;
    let j = 0;
    while (j < way.length - 2 && way[j + 1][0] <= y) j++;
    const [a, p] = way[j], [b, q] = way[j + 1], h = b - a, t = (y - a) / h, u = 1 - t;
    return turns * TAU + p * u * u * (1 + 2 * t) + q * t * t * (3 - 2 * t) + h * t * u * (pace[j] * u - pace[j + 1] * t);
  };
  return (d) => {
    const x = ((angleOf(d) + TAU) / TAU) * n, i = Math.floor(x), s = softly(x - i), lean = list[((i % n) + n) % n].lat * (1 - s) + list[(((i + 1) % n) + n) % n].lat * s;
    const up = latOf(d), lat = up + lean * (1 - softly(Math.abs(up) / (2 * high)));
    // between which two rings, and how far (told by the first, the other brought within half a turn of it); beyond the last of them, how far toward the pole
    let j = 0;
    while (j < levels.length - 1 && levels[j + 1].lo < lat) j++;
    const A = levels[j], B = levels[Math.min(levels.length - 1, j + 1)], a = angleAt(A, x), over = Math.max(0, lat - levels[levels.length - 1].hi, levels[0].lo - lat);
    const az = over ? a + ((TAU * x) / n + A.off - a) * softly(over / (0.75 * (full - high))) : A === B ? a : a + wrapPi(angleAt(B, x) - a) * softly((lat - A.hi) / (B.lo - A.hi)), c = Math.cos(lat);
    return [-Math.cos(az) * c, Math.sin(lat), Math.sin(az) * c];
  };
}

/**
 * The half of the ball less its openings, with every opening pressed flat against the half's rim, so that what is left is a whole disc. Seen from the pole behind (as x + iy in
 * the unit disc) an opening's rim is a circle square to the disc's; in the half plane that has the opening's middle at 0 and the point opposite it at infinity it is half the circle
 * |h| = r, and h - r r / h takes what is outside it onto the whole half plane and keeps every angle. The openings are pressed one after another, each where the ones before it have
 * put it. The rim of a disc bows in nowhere, which evenWithin asks for: beside a rim that does it may fold the inside over.
 *   openings   { az: the opening's middle on the rim, rim: how far it reaches to either side of it }
 * -> { flat, back }: each (x, y) => [x, y]
 */
function pressing(openings) {
  const steps = [], over = (a, b, c, d) => { const q = c * c + d * d; return [(a * c + b * d) / q, (b * c - a * d) / q]; };
  /** From the disc to the half plane of the step or, since the map is its own inverse, back; less the turn. */
  const plane = (x, y) => over(1 - x, -y, 1 + x, y);
  const turn = (x, y, c, s) => [x * c - y * s, x * s + y * c];
  const flat = (x, y) => {
    let p = [x, y];
    for (const { c, s, r } of steps) {
      // (there and back in one, with h = N / D: the point opposite the opening's middle, where D is nought, stays where it is)
      const [u, v] = turn(...p, c, -s), a = 1 - u, b = 1 + u, nd = [a * b + v * v, v * a - v * b], e = [a * a - v * v - r * r * (b * b - v * v), -2 * v * (a + r * r * b)];
      p = turn(...over(nd[0] - e[0], nd[1] - e[1], nd[0] + e[0], nd[1] + e[1]), c, s);
    }
    return p;
  };
  const back = (x, y) => {
    let p = [x, y];
    for (let i = steps.length - 1; i >= 0; i--) {
      const { c, s, r } = steps[i], [a, b] = plane(...turn(...p, c, -s)), re = a * a - b * b + 4 * r * r, im = 2 * a * b, l = Math.hypot(re, im), u = Math.sqrt(Math.max(0, (l + re) / 2)), v = Math.sqrt(Math.max(0, (l - re) / 2)) * (b < 0 ? -1 : 1);
      p = turn(...plane((a + u) / 2, (b + v) / 2), c, s);
    }
    return p;
  };
  for (const { az, rim } of openings) {
    const [a, b] = [az - rim, az + rim].map((x) => { const p = flat(Math.cos(x), Math.sin(x)); return Math.atan2(p[1], p[0]); }), half = wrapTau(b - a) / 2;
    steps.push({ c: Math.cos(a + half), s: Math.sin(a + half), r: Math.tan(half / 2) });
  }
  return { flat, back };
}

/** How far a handle's tube is come up at the distance d from its cuff, `deep` the strip's own, evenly as a tube of one width has it; and how far from the cuff that is. */
const upTube = (d, deep) => 1 - Math.atan(Math.tanh(Math.max(0, d) / 2)) / Math.atan(Math.tanh(deep / 2)), downTube = (up, deep) => 2 * Math.atanh(Math.tan((1 - up) * Math.atan(Math.tanh(deep / 2))));
/** By how much a handle's tube may bend from one row of the mesh to the next, for its outline to look round; and how many rows a half of the handle that bends the most needs for that. */
const TUBE_BEND = 0.105;
const rowsUp = (tubes) => Math.max(12, ...tubes.map(({ path }) => {
  let all = 0;
  for (let i = 2; i < path.length; i++) { const [a, b] = [i - 1, i].map((j) => unit([0, 1, 2].map((x) => path[j][x] - path[j - 1][x]))); all += Math.acos(clampNum(dot(a, b), -1, 1)); }
  return Math.ceil(all / 2 / TUBE_BEND);
}));
/** The mesh with the rows of its cuffs' strips evenly up the tube: foldMesh has them the closer the nearer the cuff, for a sheet that is cut there. */
function upEvenly(W, mesh) {
  const { A, depth, mouths } = W, { n, X, U, uv, piece } = mesh;
  for (let v = 0; mouths.length && v < n; v++) {
    const u = [U[3 * v], U[3 * v + 1], U[3 * v + 2]];
    for (const m of mouths) {
      const d = Math.asinh(form(u, m.n));
      if (!(d < depth - 1e-9)) continue;
      const to = offLine(footOn(m.n, u), m.n, downTube(1 - Math.sqrt(Math.max(0, d) / depth), depth)), x = apply(A, to);
      if (piece[v]) x[0] = -x[0];
      U.set(to, 3 * v); X.set(x, 3 * v); uv[2 * v] = x[0] / (1 + x[2]); uv[2 * v + 1] = x[1] / (1 + x[2]);
      break;
    }
  }
  return mesh;
}

/**
 * How a needle of the cell goes up its horn. A horn ends where it is HORN_TOP times as wide as at its foot, and the needle with it, as thin: what is beyond is on no part of the figure.
 * The cell stands for the surface (skin-twin.js), whose own needle may be far wider there, in a crown with large orders fifty times as wide: a tenth of the whole pattern was left out. So
 * it ends where the pattern beyond it is no more than LEFT, and on the way there it is told to be wider than it is: at its mouth as it is, and more and more so toward its end.
 *   leaves    the numbers of the cell's leaves
 *   patterns  the ways the cell may lie in the pattern, of which the one that leaves out most counts, each (u, piece, out): where a point of it is
 *   reaches   (t): whether the mesh has a point as far up as where the needle is t as wide as its mouth
 * -> (t) => what stands for t; null for a needle that ends as it is.
 */
function hornLaw(nd, leaves, patterns, reaches) {
  const [A, B] = [[nd.n1, nd.n2], [nd.n2, nd.n1]].map(([on, off]) => { const p = footOn(on, [0, 0, 1]); return towardRim(p, nd.xi, Math.log(form(p, off) / nd.mouth)); }), STEPS = 24;
  /**
   * The area of the pattern beyond where the needle is t as wide as its mouth, on all the leaves. Seen from its end, a needle is a strip between two lines that stand up, and what is beyond a point at the
   * height y is 1 / y for each step across; the points that stand as high on the cell do not on the pattern, where one side may be far up while the other is not.
   */
  const beyond = (t) => Math.max(...patterns.map((place) => leaves.reduce((sum, leaf) => {
    const at = (w, more) => { const p = towardRim(between(A, B, w), nd.xi, 0), q = towardRim(p, nd.xi, Math.log(acrossNeedle(nd, { Q: p, f: 1 }).t / t) + more), out = [0, 0, 0]; place(q, leaf, out); return out; };
    const end = at(0.5, 9), high = (p) => -1 / form(p, end), row = Array.from({ length: STEPS + 1 }, (_, i) => at(i / STEPS, 0));
    let all = 0;
    for (let i = 0; i < STEPS; i++) { const p = row[i], q = row[i + 1], y = high(p), z = high(q), d = Math.sinh(dist(p, q) / 2); all += Math.sqrt(Math.max(0, 4 * y * z * d * d - (y - z) ** 2)) * (1 / y + 1 / z) / 2; }
    return sum + all;
  }, 0)));
  let end = HORN_TOP;
  for (let i = 0; i < 3; i++) { const more = beyond(end); if (more > LEFT || end < HORN_TOP) end = clampNum((end * LEFT) / more, THINNEST, HORN_TOP); }
  while (end < HORN_TOP && !reaches(end)) end = Math.min(HORN_TOP, 1.1 * end);
  // (by the logarithm of the width, which is the way up: s of the needle's stands for s / (1 + k s) of the horn's)
  const all = -Math.log(end), k = (all / HORN_LOG - 1) / all;
  return end < HORN_TOP ? (t) => { const s = -Math.log(t); return s > 0 ? Math.exp(-s / (1 + k * s)) : t; } : null;
}

/**
 * The cell twice over as a mesh (unfold-handle-mesh.js, foldMesh), in steps (in-steps.js). A cusp's needle, and that of a mirror's corner at infinity, is cut off straight across where its horn
 * ends. And a point of its rim is on its side to the last digit, so that the two leaves meet there: beside a needle the mesh has it a millionth off, and where it has two so, they are one. It has
 * fewer rings than Unfold's (it is cut finer where the figure asks for it: skin-smooth.js). `rows`: how many there are along each half of a handle's tube; `patterns`: hornLaw's; `share`: how many
 * rings it has of the number that Unfold's has; `across`: false where a needle ends with whole triangles instead. (Cut across, some of them are a hair wide, and skin-even.js takes those out.)
 */
export function* cellMesh(W, needles, patterns, rows = 1, { share = SHARE, across = true } = {}, rest = createRest()) {
  const folded = foldMesh(W, Math.max(8, Math.round(share * ringsFor(W.cell.k))), rows);
  yield* rest();
  const mesh = upEvenly(W, folded), { normals } = W.cell;
  yield* rest();
  if (!needles.length) return mesh;
  for (const nd of patterns.length ? needles : []) { yield* rest(); nd.law = hornLaw(nd, W.leaf ? [0] : [0, 1], patterns, (t) => { for (let v = 0; v < mesh.n; v++) if (inNeedle(nd, { Q: mesh.U.subarray(3 * v, 3 * v + 3), f: 1 }).t < 0.9 * t) return true; return false; }); }
  yield* rest();
  const U = Array.from(mesh.U), piece = Array.from(mesh.piece), fade = mesh.fade ? Array.from(mesh.fade) : null, to = [], tri = [], kept = [], on = new Map(), uOf = (v) => [U[3 * v], U[3 * v + 1], U[3 * v + 2]];
  /** How much wider the needle is where a point is than where it ends: the least of them all. (A point of the mesh that is as good as there is there: cut beside it, the edges that meet in it would have an end each, a millionth apart.) */
  const over = (Q) => { let least = Infinity; for (const nd of needles) least = Math.min(least, inNeedle(nd, { Q, f: 1 }).t - HORN_TOP); return least; }, high = Array.from({ length: mesh.n }, (_, v) => { const x = over(uOf(v)); return Math.abs(x) < 0.03 * HORN_TOP ? 0 : x; });
  /** Where the edge from a (on this side of the end) to b (beyond it) goes over the end: one point for the triangles on both sides of the edge. */
  const cut = (a, b) => {
    const key = Math.min(a, b) * mesh.n + Math.max(a, b);
    if (!on.has(key)) {
      const A = uOf(a), B = uOf(b);
      let t0 = 0, t1 = 1;
      for (let i = 0; i < 48; i++) { const t = (t0 + t1) / 2; if (over(between(A, B, t)) > 0) t0 = t; else t1 = t; }
      on.set(key, piece.length); U.push(...between(A, B, t0)); piece.push(Math.max(piece[a], piece[b])); if (fade) fade.push(fade[a]);
    }
    return on.get(key);
  };
  for (let t = 0; t < mesh.tri.length; t += 3) {
    if (!(t & 511)) yield* rest();
    const v = [mesh.tri[t], mesh.tri[t + 1], mesh.tri[t + 2]], out = [];
    if (!v.some((a) => high[a] > 0)) continue;
    if (!across) { tri.push(...v); continue; }
    v.forEach((a, i) => { const b = v[(i + 1) % 3]; if (high[a] >= 0) out.push(a); if (high[a] * high[b] < 0) out.push(high[a] > 0 ? cut(a, b) : cut(b, a)); });
    for (let i = 2; i < out.length; i++) tri.push(out[0], out[i - 1], out[i]);
  }
  const stands = [], one = [], placeOf = (v) => {
    // (its nearest side, and how far off the next one is)
    const u = uOf(v);
    let near = Infinity, then = Infinity, side = null;
    for (const n of normals) { const d = Math.abs(form(u, n)); if (d < near) { then = near; near = d; side = n; } else if (d < then) then = d; }
    return near < 1e-5 * u[2] && near < 0.05 * then ? footOn(side, u) : u;
  }, whole = (v) => { while (one[v] !== v) v = one[v]; return v; };
  yield* rest();
  for (const v of tri) if (!stands[v]) { stands[v] = placeOf(v); one[v] = v; }
  yield* rest();
  tri.forEach((a, h) => { const b = tri[h % 3 === 2 ? h - 2 : h + 1], p = stands[a], q = stands[b]; if (Math.hypot(p[0] / p[2] - q[0] / q[2], p[1] / p[2] - q[1] / q[2]) * p[2] * p[2] < 1e-5) one[Math.max(whole(a), whole(b))] = Math.min(whole(a), whole(b)); });
  const left = [];
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [whole(tri[t]), whole(tri[t + 1]), whole(tri[t + 2])]; if (a !== b && b !== c && c !== a) left.push(a, b, c); }
  for (const v of left) if (to[v] === undefined) { to[v] = kept.length; kept.push(v); }
  yield* rest();
  const at = new Float64Array(3 * kept.length), X = new mesh.X.constructor(3 * kept.length), uv = new mesh.uv.constructor(2 * kept.length);
  kept.forEach((v, i) => {
    const u = stands[v], x = apply(W.A, u);
    if (piece[v]) x[0] = -x[0];
    at.set(u, 3 * i); X.set(x, 3 * i); uv[2 * i] = x[0] / (1 + x[2]); uv[2 * i + 1] = x[1] / (1 + x[2]);
  });
  return { ...mesh, n: kept.length, X, U: at, uv, piece: mesh.piece.constructor.from(kept, (v) => piece[v]), tri: Uint32Array.from(left, (v) => to[v]), ...(fade ? { fade: mesh.fade.constructor.from(kept, (v) => fade[v]) } : {}) };
}

/** The spikes of a ball, each with how far up it a point of the figure is: 0 at its foot, less outside, 1 at its tip (a cusp's: where its horn ends). */
const spikesOn = (ball) => (ball.ends || []).filter((e) => e.kind === 'spike').map((e) => ({
  up: (p) => {
    const x = p[0] - ball.c[0], y = p[1] - ball.c[1], z = p[2] - ball.c[2], c = (x * e.dir[0] + y * e.dir[1] + z * e.dir[2]) / Math.sqrt(x * x + y * y + z * z);
    if (!(c > Math.cos(1.5 * e.th0))) return -0.5;
    const g = Math.acos(Math.min(1, c));
    return e.cusp ? Math.log(e.th0 / Math.max(1e-12, g)) / HORN_LOG : 1 - g / e.th0;
  },
}));

/** The rims of a sheet's mirrors: for each side of the cell that is a mirror's, on either leaf, the line through the sheet's own points on it, as it runs along the side. */
export function rimLines(W, { n, U, piece, tri }, pos) {
  if (!W.mirrors.length && !W.leaf) return [];
  const { normals, verts } = W.cell, k = normals.length, rim = new Map(), out = [], at = (v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]];
  for (let t = 0; t < tri.length; t += 3) for (let i = 0; i < 3; i++) { const a = tri[t + i], b = tri[t + ((i + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); if (rim.has(key)) rim.set(key, null); else rim.set(key, [a, b]); }
  const points = [...new Set([...rim.values()].filter(Boolean).flat())], beside = (v, nm) => Math.abs(form([U[3 * v], U[3 * v + 1], U[3 * v + 2]], nm)) < 1e-9 * U[3 * v + 2];
  W.sides.forEach(({ type }, s) => {
    if (type !== 'mirror' && !W.leaf) return;
    // (where the two leaves meet, at the end of a seam that the sheet is not cut along, the one's point is the other's too)
    const nm = normals[s], l = Math.hypot(nm[0], nm[1]), on = points.filter((v) => beside(v, nm)).map((v) => ({ v, t: (nm[0] * U[3 * v + 1] - nm[1] * U[3 * v]) / (l * U[3 * v + 2]) })).sort((a, b) => a.t - b.t), ends = [verts[s], verts[(s + 1) % k]].filter((P) => P && P.every(Number.isFinite)).map((P) => (nm[0] * P[1] - nm[1] * P[0]) / (l * P[2]));
    for (const leaf of W.leaf ? [0] : [0, 1]) {
      const own = on.filter(({ v }) => (piece[v] ? 1 : 0) === leaf), near = (e) => ({ t }) => Math.abs(e - t) < 1e-9;
      for (const e of ends) if (!own.some(near(e))) own.push(...on.filter(near(e)).slice(0, 1));
      const line = own.sort((a, b) => a.t - b.t).filter(({ t }, i) => !i || t - own[i - 1].t > 1e-9);
      if (line.length > 1) out.push(line.map(({ v }) => at(v)));
    }
  });
  return out;
}

/**
 * How far up its needle a point is and which share of the way across it: unfold-cell.js's inNeedle, by the needle's law too, { t: how wide the needle is there, against its mouth, w }, but from the
 * straight line over the mouth on, and not from the arc across which the needle is as wide as at the mouth's two ends: that one bows into the cell, and evenWithin asks for a rim
 * that does so nowhere. (With the needle's point at infinity in the half plane, 1 / t is a height, and the line stands above the arc by the square root's excess over 1.)
 */
const upNeedle = (nd, at) => { const { t, w } = acrossNeedle(nd, at), h = 1 / t + 1 - Math.sqrt(1 + nd.mouth * nd.mouth * w * (1 - w)); return { t: h > 1 ? (nd.law ? nd.law(1 / h) : 1 / h) : 1, w }; };

/**
 * The sheet of the cell W (makeWorld) on the ball of the pose.
 *   names   for each end of the cell in its order (handles, cone points, funnels, mirrors) the figure's that it goes on: { f } a cone point, { c, s } a handle's one end,
 *           { c } a funnel or a mirror. They have to come round the figure in the same order (as tree.js, pieces, lists them for the figure)
 *   marks   for each mirror with corners, by its number: which corner of the crown stands at each corner of the run of sides that is its half toward the eye,
 *           from the run's first corner to its last (null for one that is the middle of a side)
 *   patterns  how the cell lies in the surface's pattern, for its needles to end where they should (hornLaw)
 * -> scene   what skin-map.js and skin-cut.js read of a scene: { hyp: { mesh, handle: { W } }, M: { xy, tri } }
 *    pos     where every point of the mesh is, in the figure's world
 *    rails   the lines along the mirrors' rims, through the sheet's own points
 *    stand   (u, piece) => where the point u of the cell is, on the leaf `piece`; onto   (p) => what the place p beside the figure is on it
 *    spikes  each with how far up it a point of the figure is (spikesOn)
 * null for a figure that is no such ball.
 */
export function* ballSheet(pose, W, names, marks, rest = createRest(), patterns = [], made = {}) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null, list = ball && !ball.shape && ball.R > 0 ? paired(endsOfCell(W), names, ball, pose.tubes || []) : null;
  if (!list || list.length < 2) return null;
  const { read, cusps, tips } = readCell(W, undefined, TIP_MOUTH);
  if (!read) return null;
  yield* rest();
  const { cell, sides, depth } = W, { k, normals } = cell, c0 = ball.c, n = list.length, flat = list.every((a) => Math.abs(a.e.dir[1]) < 1e-6), warp = flat ? null : leaning(list);
  if (!flat && !warp) return null;
  yield* rest();

  // ---- the ends: where each stands on the half (`az`), how wide its opening is there (`rim`), and its own axes on the ball
  const wide = (Math.PI / n) * 0.5;
  list.forEach((a, i) => {
    const D = a.e.dir, N = unit(add(EYE, scale(D, -dot(EYE, D))));
    a.D = D; a.N = N; a.E = cross(N, D);                                       // (E: across the end, the way the ends go round)
    a.az = flat ? angleOf(D) : (TAU * i) / n;
    a.mouth = a.side !== undefined;
    if (a.mouth) { a.prof = neckProfile(ball.R, a.e); a.rim = flat ? a.prof.rim : Math.min(a.prof.rim, wide); a.D0 = round(a.az); a.E0 = cross(EYE, a.D0); a.reach = 1.7 * wide; }
  });
  for (let i = 0; i < n; i++) if (!(wrapTau(list[(i + 1) % n].az - list[i].az) - (list[i].rim || 0) - (list[(i + 1) % n].rim || 0) > 1e-3)) return null;
  if (Math.abs(list.reduce((sum, a, i) => sum + wrapTau(list[(i + 1) % n].az - a.az), 0) - TAU) > 1e-6) return null;
  // (a horn is an opening too, whose rim is its foot: where many stand side by side their feet touch, and a seam needs some way between them)
  list.forEach((a, i) => {
    if (a.type !== 'cusp') return;
    const room = Math.min(wrapTau(list[(i + 1) % n].az - a.az), wrapTau(a.az - list[(i + n - 1) % n].az));
    a.rim = Math.min(a.e.th0, (flat ? 0.42 : 0.3) * room); a.D0 = round(a.az); a.E0 = cross(EYE, a.D0); a.reach = 0.49 * room;
    a.prof = { rim: flat ? a.rim : a.e.th0 };
    a.needle = cusps.find((c) => c.cls === a.at);
  });
  const mouths = list.filter((a) => a.mouth), horns = list.filter((a) => a.type === 'cusp'), crowns = list.filter((a) => a.type === 'crown'), ports = list.filter((a) => a.type === 'port');
  /**
   * A direction of the half, as the ball has it. Where the ends lean this is done in three steps, each of them one to one: an opening is shrunk to its middle, on the half; that goes
   * to the end's own place, on the ball; and there everything near it makes room again for the opening, away from the end's axis. (`even`: how much the way round it is drawn out
   * on its way, which the first step makes good, for the opening's rim to go evenly round. The second step keeps the ends apart, so there is room between them.)
   */
  const openings = [...mouths, ...horns], onBall = (d) => {
    if (flat) return d;
    let chi = 0, p = d;
    for (const a of openings) {
      const g = Math.acos(clampNum(dot(d, a.D0), -1, 1));
      if (g >= a.reach) continue;
      const b = softly((a.reach - g) / (a.reach - a.rim));
      chi = Math.atan2(dot(d, EYE), dot(d, a.E0));
      p = turnFrom(a.D0, a.E0, EYE, g - b * a.rim, chi + b * (Math.atan2(a.even * Math.sin(chi), Math.cos(chi)) - chi));
      break;
    }
    const q = warp(p);
    for (const a of openings) {
      const x = dot(q, a.E), y = dot(q, a.N), r = Math.hypot(x, y), g = Math.atan2(r, dot(q, a.D));
      if (g < a.room) return turnFrom(a.D, a.E, a.N, g + a.prof.rim * (1 - a.wayOut(g / a.room)), r > 1e-6 ? Math.atan2(y, x) : chi);
    }
    return q;
  };
  if (!flat) for (const a of openings) {
    a.even = Math.acos(clampNum(dot(warp(turnFrom(a.D0, a.E0, EYE, 1e-3, 0)), a.D), -1, 1)) / 1e-3;
    // (of the way to another opening each has its part, by how wide it is itself)
    a.room = Math.min(...list.filter((b) => b !== a).map((b) => (Math.acos(clampNum(dot(a.D, b.D), -1, 1)) * (openings.includes(b) ? a.prof.rim / (a.prof.rim + b.prof.rim) : 0.5))));
    // (what stands between the opening and there is pressed together, and must not turn back)
    a.wayOut = a.room > 1.6 * a.prof.rim ? softly : firmly;
    if (!(a.room > 1.3 * a.prof.rim)) return null;
  }

  // ---- the crowns
  yield* rest();
  const reach = ballReach({ R: ball.R, ends: ball.ends.filter((e) => e.kind !== 'crown') }, HORN_LOG);
  if (!reach) return null;
  const mesh = yield* cellMesh(W, [...cusps, ...tips], patterns, ports.length ? rowsUp(ports.map((a) => a.tube)) : 1, made, rest);
  yield* rest();
  const paper = { n: mesh.n, pos: new Float32Array(3 * mesh.n) };
  for (let v = 0; v < mesh.n; v++) { const c = 1 / (1 + mesh.U[3 * v + 2]); paper.pos[3 * v] = c * mesh.U[3 * v]; paper.pos[3 * v + 1] = c * mesh.U[3 * v + 1]; }
  for (const a of crowns) {
    const run = read.mouths.find((x) => x.side === a.side), on = marks[a.mirror];
    if (!run || !on) return null;
    Object.assign(a, { at: run.at, corners: run.corners, to: { e: a.e } });
    // (every corner of the half toward the eye says how far the crown stands turned from the sheet, and they agree)
    const turns = on.flatMap((x, q) => (x === null ? [] : [wrapPi(crownMark(a.e, x) - Math.PI * (1 - run.at[q]))]));
    if (!turns.length || turns.some((x) => Math.abs(wrapPi(x - turns[0])) > 1e-6)) return null;
    a.turn = turns[0];
    if (!crownWay(a, paper, ball, ball.ends, read, a.N)) return null;
  }
  yield* rest();
  const c1 = [0, 0, 0];
  /** The figure's point under the direction d of the ball, from the ball's middle: on it, on a neck, or on a crown. */
  const outTo = (d, s) => { for (const a of crowns) if (a.put(d, s, c1)) return c1; return scale(d, reach(d)); };

  // ---- the rim of the cell: where each seam goes, and each opening
  const atCorner = new Map(list.filter((a) => !a.mouth).map((a) => [a.at, a])), isCuff = (s) => isMouth(sides[(s + k) % k]), cornerAz = (s) => {
    const a = atCorner.get(s % k);
    if (a) return a.az;
    const next = mouths.find((x) => x.side === s % k), last = mouths.find((x) => (x.side + x.sides) % k === s % k);
    return next ? next.az - next.rim : last ? last.az + last.rim : NaN;
  };
  /** A side's own ends for the sheet's body: from the strip of a cuff beside it, from the mouth of a needle beside it. */
  const seams = [];
  for (let s = 0; s < k; s++) {
    if (sides[s].type !== 'outer' && sides[s].type !== 'inner') continue;
    let { va, vb } = read.sides[s];
    const l = dist(va, vb);
    if (isCuff(s - 1)) va = between(va, vb, depth / l);
    if (isCuff(s + 1)) vb = between(read.sides[s].va, vb, 1 - depth / l);
    const a = atCorner.get(s), b = atCorner.get((s + 1) % k), wa = (a && a.rim) || 0, wb = (b && b.rim) || 0;
    const from = cornerAz(s) + wa, span = wrapTau(cornerAz(s + 1) - cornerAz(s)) - wa - wb;
    if (!(span > 0) || !(dist(va, vb) > 1e-9)) return null;
    seams.push({ s, va, vb, len: dist(va, vb), from, span, pace: evenWay((x) => outTo(onBall(round(from + span * x)), 1).slice()) });
  }
  /** How far along the seam a point of its line is: by the straight line, as the sheet's own points stand. */
  const shareOf = ({ va, vb }, P) => { const ax = va[0] / va[2], ay = va[1] / va[2], bx = vb[0] / vb[2] - ax, by = vb[1] / vb[2] - ay; return clampNum(((P[0] / P[2] - ax) * bx + (P[1] / P[2] - ay) * by) / (bx * bx + by * by), 0, 1); };
  const seamDir = (m, P) => round(m.from + m.span * m.pace(shareOf(m, P)));
  /** The opening a's own rim on the half s, the share tau of the way along it. */
  const rimDir = (a, tau, s) => { const D = flat ? a.D : a.D0, E = flat ? a.E : a.E0, cs = -Math.cos(Math.PI * tau) * Math.sin(a.rim), sn = Math.sin(Math.PI * tau) * Math.sin(a.rim) * s, cg = Math.cos(a.rim); return [0, 1, 2].map((i) => cg * D[i] + cs * E[i] + sn * EYE[i]); };
  /** Where along the opening's rim the point P of its side (the q-th of the run) stands. */
  const along = (a, q, P) => {
    const sd = read.sides[a.side + q], x = shareOf(sd, P);
    if (a.wall) return a.wall[q](x);
    const x0 = dist(sd.va, P), x1 = dist(sd.vb, P);
    return x0 <= sd.len && x1 <= sd.len ? x0 / sd.len : x0 < x1 ? 0 : 1;
  };

  // ---- the inside, from its rim
  yield* rest();
  // (each place of it once: from two that stand together to the last digit evenWithin would tell the inside by the angle between them)
  const press = pressing(openings), ring = [], seen = (P, d) => {
    const c = 1 / (1 + dot(d, EYE)), x = P[0] / P[2], y = P[1] / P[2], q = ring[ring.length - 1];
    if (!q || Math.hypot(x - q[0], y - q[1]) > 1e-9) ring.push([x, y, ...press.flat(c * dot(d, RIGHT), c * dot(d, UP))]);
  };
  // (a stretch of it in steps short enough for the straight lines between them to stand for it)
  const strip = new Map(W.mouths.map((m) => [m.side, m])), stepsOf = (angle) => Math.max(10, Math.ceil(angle / 0.035));
  /** The point of a cuff's strip at the distance d from it, the share sig of the way from the handle's inner side to its outer. */
  const onStrip = (m, sig, d) => { const p = between(m.Pin, m.Pout, sig), ch = Math.cosh(d), sh = Math.sinh(d); return [0, 1, 2].map((i) => ch * p[i] + sh * m.n[i]); };
  /** The rim over the mouth of the needle x at the corner j, onto where dirAt(w) has the share w of the way across it. */
  const over = (x, j, dirAt) => {
    for (let i = 0; i < 12; i++) { const C = between(read.sides[(j + k - 1) % k].vb, read.sides[j].va, i / 12); seen(C, dirAt(inNeedle(x, { Q: C, f: 1 }).w)); }
  };
  for (let s = 0; s < k; s++) {
    const m = seams.find((x) => x.s === s), horn = horns.find((a) => a.at === s);
    if (horn) over(horn.needle, s, (w) => rimDir(horn, w, 1));
    if (m) { const M = stepsOf(m.span); for (let i = 0; i < M; i++) { const P = between(m.va, m.vb, i / M); seen(P, seamDir(m, P)); } continue; }
    const a = mouths.find((x) => s >= x.side && s < x.side + x.sides), q = s - a.side, M = stepsOf((Math.PI * Math.sin(a.rim)) / a.sides);
    if (a.type === 'port') { const cuff = strip.get(s), back = cuff.role === 'a'; for (let i = 0; i < M; i++) seen(onStrip(cuff, back ? 1 - i / M : i / M, depth), rimDir(a, i / M, 1)); continue; }
    const nd = (a.needles || []).find((x) => x.q === q), sd = read.sides[s], across = (x) => over(x, x.j, (w) => rimDir(a, a.across(x, w), 1));
    if (nd) across(nd);
    for (let i = 0; i < M; i++) { const P = between(sd.va, sd.vb, i / M); seen(P, rimDir(a, along(a, q, P), 1)); }
    const end = q === a.sides - 1 && (a.needles || []).find((x) => x.q === a.sides);
    if (end) { const P = sd.vb; seen(P, rimDir(a, along(a, q, P), 1)); across(end); }
  }
  yield* rest();
  const even = evenWithin(ring);

  // ---- a point of the sheet
  for (const a of ports) { const halves = a.tube.half ? a.tube.half : tubeHalves(a.tube, c0); if (!halves) return null; a.half = halves(a.role === 'a'); a.cuff = strip.get(a.side); }
  const waists = mouths.filter((a) => a.type === 'funnel'), needles = crowns.flatMap((a) => a.needles.map((nd) => ({ a, nd }))), ab = [0, 0];
  /** Where the point u of the cell is on the leaf `piece` (0 behind, 1 toward the eye), in the world. */
  const stand = (u, piece) => {
    const s = piece ? 1 : -1, at = { Q: u, f: 1 };
    // in a handle's tube
    for (const a of ports) {
      const m = a.cuff, d = Math.asinh(form(u, m.n));
      if (!(d < depth - 1e-9)) continue;
      const foot = footOn(m.n, u), sig = clampNum(dist(m.Pin, foot) / m.len, 0, 1), up = upTube(d, depth), p = a.half(up, sig, s > 0 ? 1 : 0), w = clampNum(1 - up / 0.2, 0, 1);
      if (!w) return p;
      const chi = a.role === 'a' ? Math.PI * sig : Math.PI * (1 - sig), q = [0, 1, 2].map((i) => c0[i] + a.D[i] * a.e.rimH + a.e.rimR * (Math.cos(chi) * a.E[i] + s * Math.sin(chi) * a.N[i])), t0 = a.half(0, sig, s > 0 ? 1 : 0);
      // (the tube's first ring and the neck's rim are one circle, but for the last digits of them)
      return [0, 1, 2].map((i) => p[i] + w * (q[i] - t0[i]));
    }
    // beyond a waist
    for (const a of waists) {
      const sd = read.sides[a.side], v = form(u, normals[a.side]);
      if (!(v < -1e-9)) continue;
      const foot = footOn(normals[a.side], u), x0 = dist(sd.va, foot), x1 = dist(sd.vb, foot), tau = x0 <= sd.len && x1 <= sd.len ? x0 / sd.len : x0 < x1 ? 0 : 1, bell = onBell(a.e.bell.rings, clampNum(Math.asinh(-v) / COLLAR, 0, 1));
      const h = a.e.rimH + a.e.rimR * bell.A, r = a.e.rimR * bell.B, cs = -Math.cos(Math.PI * tau), sn = Math.sin(Math.PI * tau) * s;
      return [0, 1, 2].map((i) => c0[i] + a.D[i] * h + r * (cs * a.E[i] + sn * a.N[i]));
    }
    // up a horn, whose own width falls as the needle's does
    for (const a of horns) {
      const { t, w } = upNeedle(a.needle, at);
      if (!(t < 1)) continue;
      const g = a.prof.rim * Math.max(HORN_TOP, t), cs = -Math.cos(Math.PI * w) * Math.sin(g), sn = Math.sin(Math.PI * w) * Math.sin(g) * s, cg = Math.cos(g);
      return add(c0, outTo([0, 1, 2].map((i) => cg * a.D[i] + cs * a.E[i] + sn * a.N[i]), s));
    }
    // up a crown's open end
    for (const { a, nd } of needles) { const { t, w } = upNeedle(nd, at); if (t < 1) { a.up(nd, t, w, s, c1); return add(c0, c1); } }
    // on the rim, or within
    const on = normals.findIndex((nm, j) => !isMouth(sides[j]) && Math.abs(form(u, nm)) < 1e-9 * u[2]);
    let d;
    if (on >= 0) {
      const m = seams.find((x) => x.s === on);
      if (m) d = seamDir(m, u);
      else { const a = mouths.find((x) => on >= x.side && on < x.side + x.sides); d = rimDir(a, along(a, on - a.side, u), s); }
    } else {
      const a = ports.find((x) => Math.asinh(form(u, x.cuff.n)) < depth + 1e-9);
      if (a) { const m = a.cuff, sig = clampNum(dist(m.Pin, footOn(m.n, u)) / m.len, 0, 1); d = rimDir(a, a.role === 'a' ? 1 - sig : sig, s); }
      else {
        even(u, ab);
        const [x, y] = press.back(ab[0], ab[1]), q = 2 / (1 + x * x + y * y);
        d = [0, 1, 2].map((i) => q * (x * RIGHT[i] + y * UP[i]) + s * (q - 1) * EYE[i]);
      }
    }
    return add(c0, outTo(flat ? d : onBall(d), s));
  };

  /** What the place p beside the figure is on it. */
  const onto = (p) => {
    const q = [p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]], l = Math.hypot(...q) || 1;
    for (const a of crowns) { const x = a.onto(q); if (x) return add(c0, x); }
    return add(c0, scale(q, reach(scale(q, 1 / l)) / l));
  };
  const at = [];
  for (let v = 0; v < mesh.n; v++) { if (!(v & 31)) yield* rest(); at.push(...stand([mesh.U[3 * v], mesh.U[3 * v + 1], mesh.U[3 * v + 2]], mesh.piece[v])); }
  if (!at.every(Number.isFinite)) return null;
  const pos = Float32Array.from(at);
  return { scene: { n: mesh.n, hyp: { mesh, handle: { W } }, M: { xy: mesh.uv, tri: mesh.tri } }, pos, rails: rimLines(W, mesh, pos), stand, onto, spikes: spikesOn(ball) };
}
