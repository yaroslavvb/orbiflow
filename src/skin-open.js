// skin-open.js — where a point of the figure lies in the pattern of a surface that runs on without end and has nothing else to it: a strip or a rosette
// on the plane, and on the hyperbolic plane what is all funnel (f f, f∗, f×, 22f). Pure: no DOM, no WebGL.
//
// (skin-rigid.js is the same for the flat surfaces that close up.) The paper of these is told by a few numbers (unfold-open.js, openWorld), and so is their
// pattern (euclid-model.js). So here the way from the one to the other is written down, and need not be looked for.
//
// A ROSETTE looks alike at every size. Its point goes onto the pattern's, its mirrors onto mirrors, and the rim where the figure ends onto the rim of
// what the page shows of the pattern.
//
// A STRIP has its size from its period: once round the figure is one period of the pattern. Across, both run on for ever. The print stops at three
// quarters of a period either way, and the figure much sooner. All of the print is to be on the figure, for it opens to the whole strip that the Pattern
// shows. So the way across is told the longer, the farther out it is, as a thing is drawn that goes away from the eye: beside its mirror, or on its middle
// line, the print has its own proportions, and the last of it lies at the figure's end, where the figure fades. (∞× is the one that cannot have them: its
// band is five times as long as it is wide, and its pattern three times as wide as it is long. There the print is drawn out along the band.)
//
// WHAT IS ALL FUNNEL has one closed line, its waist, and runs on from it to both sides. The page draws f f and f∗ with every length and every angle right, as
// far out as space can hold them (figure-sizes.js, bellOf). So each point of the figure simply has its place: so far round the waist, and so far from it.
// Unfold has no tile for them; the sheet is the figure itself, cut open along one line. The band of f× is far too long for its width to be right as well: once
// round it is half the waist, and on it lies as much of the pattern to either side as makes a tile as wide as it is long. The waist of 22f is a line there and back
// between its two points, and the figure round it is no tube: skin-pillowcase.js.
//
//   openScene(key)        what skin-sheet.js makes the sheet of: Unfold's scene of the surface, its mesh with more rows across, where the way across bends, and
//                         closed about a rosette's point; and a round piece of the plane for the surface with no symmetry at all ('.'), which Unfold does not have
//   openKeyOf(model)      the key of a strip, a rosette or that last one, or of a surface that is all funnel, or null. Told by the surface's name: nothing is made for it
//   tubeSheet(key, pose, tools)  the sheet of what is all funnel, on the page's figure of it: { tube, scene, pos, tri, norm, rails, … }. tools: skin-pillowcase.js
//   tubePlaces(model, sheet)  the places of its points in the pattern's home frame, three numbers each
//   openMap(model, W)     -> at(x, y, out, o): the place of the paper's point (x, y) in the pattern's model coordinates; W: the scene's world

import { MOBIUS_FLARE, bandPoint, tubePlace } from './rim.js';
import { HOME_EYE } from './round-plate.js';
import { casePlaces, caseSheet } from './skin-pillowcase.js';
import { buildUnfold } from './unfold.js';
import { isOpenKey } from './unfold-open.js';
import { modelOfEuclid } from './euclid-model.js';
import { FRIEZE_STRIP_SCALE, ROSETTE_CELL, ROSETTE_VIEW } from './euclid-rosette.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

/** The plane with no symmetry: a disc of it, as gl3-mesh.js draws it (emitRosette). */
const PLANE = 'e:.', DISC = Object.freeze({ style: 'plane', n: 1, reach: 1.25, apex: [0, 0, 0] });
/** What is all funnel, by the name that its state gives it (tree.js); and two cone points of order two with a funnel, and nothing else. */
const FUNNELS = 'all funnel ', CASE = FUNNELS + '22f';
const isCase = (st) => st.F === 1 && st.B === 1 && !st.H && !st.X && !st.halfFunnels && st.orders.length === 2 && st.orders.every((n) => n === 2);
export function openKeyOf(model) {
  const { kind, st } = model || {};
  if (!st) return null;
  if (kind === 'E') { const key = st.frieze || st.rosette || st.key === '.' ? `e:${st.key}` : null; return isOpenKey(key) ? key : null; }
  return kind !== 'H' ? null : st.elementary ? FUNNELS + st.elementary : isCase(st) ? CASE : null;
}
export const isTubeKey = (key) => !!key && key.startsWith(FUNNELS);

/** Is the scene one of a surface that runs on? */
export const isOpenScene = (scene) => !!(scene && scene.hyp && scene.hyp.open);

/** An even grid over the box of the paper: nu by nv pieces, their corners round as the paper is seen. */
function evenGrid([x0, y0, x1, y1], nu, nv) {
  const xy = new Float32Array(2 * (nu + 1) * (nv + 1)), tri = [], id = (i, j) => i * (nv + 1) + j;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { xy[2 * id(i, j)] = x0 + ((x1 - x0) * i) / nu; xy[2 * id(i, j) + 1] = y0 + ((y1 - y0) * j) / nv; }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) tri.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  return { xy, tri: Uint32Array.from(tri) };
}
/** The box round the paper: [x0, y0, x1, y1]. */
function boxOf(W) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { pts } of W.edges) for (let i = 0; i < pts.length; i += 2) { b[0] = Math.min(b[0], pts[i]); b[1] = Math.min(b[1], pts[i + 1]); b[2] = Math.max(b[2], pts[i]); b[3] = Math.max(b[3], pts[i + 1]); }
  return b;
}

/** A fan about the paper's point c out to R, from the direction a0 to a1 in nu pieces and out in nv rows: closed about the point, which Unfold's own leaves a hair open. */
function fanGrid(c, R, a0, a1, nu, nv) {
  const whole = Math.abs(a1 - a0) > 2 * Math.PI - 1e-9, across = whole ? nu : nu + 1, xy = [c[0], c[1]], tri = [], id = (i, j) => 1 + (j - 1) * across + (i % across);
  for (let j = 1; j <= nv; j++) for (let i = 0; i < across; i++) { const a = a0 + ((a1 - a0) * i) / nu, r = (R * j) / nv; xy.push(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)); }
  for (let i = 0; i < nu; i++) { tri.push(0, id(i, 1), id(i + 1, 1)); for (let j = 1; j < nv; j++) tri.push(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i + 1, j)); }
  return { xy: Float32Array.from(xy), tri: Uint32Array.from(tri) };
}
/**
 * The paper of 2∗∞, which folds round its cone point as a fan does (unfold-open.js, fanWorld): rays from that point to the paper's border, by even angles of the figure, nu half round, and nv rows on each, closer together
 * near the point. An even grid ran across the cone aslant, and the cone's outline had teeth.
 */
function foldedFan([x0, y0, x1, y1], nu, nv) {
  const w = x1 - x0, L = (y1 - y0) / 2, corner = Math.atan2(w, L), first = Math.max(2, Math.round((nu * corner) / Math.PI)), xy = [x1, (y0 + y1) / 2], tri = [], rays = [], id = (i, j) => 1 + i * nv + j - 1;
  // (from the cut to the corner a ray's angle is the paper's own, and from there to the middle it is wider on the figure)
  for (let i = 0; i <= nu; i++) rays.push(i <= first ? (corner * i) / first : corner + ((i - first) / (nu - first)) * (Math.PI / 2 - corner));
  for (const [sign, all] of [[1, rays], [-1, rays.slice(0, -1).reverse()]]) for (const a of all) {
    const far = Math.min(a > 1e-9 ? w / Math.sin(a) : Infinity, a < Math.PI / 2 - 1e-9 ? L / Math.cos(a) : Infinity);
    for (let j = 1; j <= nv; j++) { const t = j / nv, r = far * t * (0.4 + 0.6 * t); xy.push(x1 - r * Math.sin(a), xy[1] + sign * r * Math.cos(a)); }
  }
  for (let i = 0; i < 2 * nu; i++) { tri.push(0, id(i, 1), id(i + 1, 1)); for (let j = 1; j < nv; j++) tri.push(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i + 1, j)); }
  return { xy: Float32Array.from(xy), tri: Uint32Array.from(tri) };
}
/** The paper of a rosette: a cone's sector hangs from its point, a wedge stands on its corner, and the half of the plane lies to the right of its mirror. */
function rosettePaper({ style, n, reach, apex }) {
  if (style === 'cone') return fanGrid([0, apex[2]], reach, -Math.PI / 2 - Math.PI / n, -Math.PI / 2 + Math.PI / n, 72, 16);
  if (style === 'wedge') return fanGrid([0, apex[2]], reach, Math.PI / 2 - Math.PI / (2 * n), Math.PI / 2 + Math.PI / (2 * n), Math.max(8, Math.ceil(96 / n)), 14);
  return style === 'half' ? fanGrid([0, 0], reach, -Math.PI / 2, Math.PI / 2, 48, 14) : fanGrid([0, 0], reach, 0, 2 * Math.PI, 72, 14);
}

/** So many pieces along the strip and across it, for the worlds whose paper is an even grid. */
const ALONG = { tube: 72, strip: 16, 'Möbius band': 120 }, ACROSS = 26;

function planeScene() {
  const { xy, tri } = rosettePaper(DISC), n = xy.length / 2, pos = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) { pos[3 * i] = -xy[2 * i]; pos[3 * i + 2] = xy[2 * i + 1]; }
  return { M: { xy, tri }, n, pos, edges: [], cones: [], hyp: { geo: 'e', open: true, W: { name: '.', shape: 'plane', fold: 'disc', edges: [], tube: DISC } } };
}

/** A line of the paper with three more points between each two of its own: Unfold has two dozen round a tube, and a mirror's rail of so few is a polygon. */
const finer = (pts) => { const out = [pts[0], pts[1]]; for (let i = 2; i < pts.length; i += 2) for (let q = 1; q <= 4; q++) for (let k = 0; k < 2; k++) out.push(pts[i - 2 + k] + (q / 4) * (pts[i + k] - pts[i - 2 + k])); return Float32Array.from(out); };

export function openScene(key) {
  if (key === PLANE) return planeScene();
  const scene = buildUnfold(key, { bare: true });
  if (!isOpenScene(scene)) return scene;
  scene.edges = scene.edges.map((e) => { if (!e.mirror) return e; const pts = finer(e.pts); return { ...e, pts, out: new Float32Array((3 * pts.length) / 2) }; });
  const { W } = scene.hyp, along = ALONG[W.shape], paper = along ? evenGrid(boxOf(W), ...(W.along ? [ACROSS, along] : [along, ACROSS])) : W.fold === 'fan' && W.period ? foldedFan(boxOf(W), 40, 24) : W.period ? null : rosettePaper(W.tube);
  if (paper) { const n = paper.xy.length / 2; Object.assign(scene, { M: { ...scene.M, ...paper, cell: new Uint16Array(n) }, n, pos: new Float32Array(3 * n) }); }
  return scene;
}

/** Of each strip: where in a period the middle of its paper lies, and has it one end only? */
const STRIPS = { ii: [0, false], ix: [0, false], '*ii': [1 / 4, false], '2*i': [1 / 8, false], 'i*': [0, true], '22i': [1 / 4, true], '*22i': [1 / 4, true] };
/** The way across may bend so much: at 2 the print is six times as narrow at the figure's end as it would be on its middle line, and drawn out by a half there on ∞∞. */
const BEND = 2;
/** The c for which c / sinh c is k: how much a way of `1 / k` times its own length has to bend that it begins as it is. */
function bendFor(k) {
  if (k >= 1) return 0;
  let lo = 0, hi = BEND;
  if (hi / Math.sinh(hi) >= k) return hi;
  for (let i = 0; i < 40; i++) { const c = (lo + hi) / 2; if (c / Math.sinh(c) > k) lo = c; else hi = c; }
  return lo;
}

/**
 * The paper of 2∗∞ lies on the figure as a fan about the cone point (unfold-open.js, fanWorld), and its mirror runs round the near end. So a line straight across the paper lies on the figure behind itself at the mirror, by as
 * much as the round is longer than the way straight through; and the print's far end, which is such a line, had its corners cut off. Here what is far from the round lies as far along the strip as it does along the figure.
 * (x, y) of the paper -> how far along the strip it is.
 */
function straightened([x0, , x1, L]) {
  const w = x1 - x0, corner = Math.atan2(w, L);
  return (x, y) => {
    const dx = x1 - x, dy = Math.abs(y), de = Math.atan2(dx, dy);
    if (de <= corner) return y;
    // (its way from the cone point, on the figure: between the corner and the near end)
    const a = corner + ((de - corner) / (Math.PI / 2 - corner)) * (Math.PI - corner), far = (dx / w) * (a <= Math.PI / 2 ? w / Math.tan(a) : w * Math.cos(a)), t = Math.max(0, Math.min(1, far / (0.75 * L))), k = t * t * (3 - 2 * t);
    return Math.sign(y) * (dy + k * (far - dy));
  };
}

function stripMap(model, W) {
  const [middle, one] = STRIPS[W.name], { L } = modelOfEuclid(model.st), [x0, y0, x1, y1] = boxOf(W), s = L / W.period, half = FRIEZE_STRIP_SCALE * L;
  // (a strip that runs up its paper, along 1, lies along the pattern by a quarter turn; b0: its mirror, its seam or its middle line)
  const up = !!W.along, a0 = up ? (y0 + y1) / 2 : (x0 + x1) / 2, [lo, hi] = up ? [x0, x1] : [y0, y1], b0 = one ? lo : (lo + hi) / 2, D = one ? hi - lo : (hi - lo) / 2;
  const c = bendFor((s * D) / half), across = c > 1e-6 ? (b) => (half * Math.sinh((c * b) / D)) / Math.sinh(c) : (b) => (half * b) / D, along = W.fold === 'fan' ? straightened([x0, y0, x1, y1]) : (x, y) => y - b0;
  return (x, y, out, o = 0) => {
    out[o] = L * middle + s * (up ? a0 - y : x - a0);
    out[o + 1] = across(up ? x - b0 : along(x, y));
  };
}

function rosetteMap(W) {
  const { reach, apex, style, n } = W.tube, s = ROSETTE_VIEW / reach, c = 0.5 * ROSETTE_CELL, y0 = style === 'half' ? 0 : apex[2];
  // (a wedge stands upright between its two mirrors, and one of the pattern's mirrors is upright: half a wedge's turn)
  const a = style === 'wedge' ? -Math.PI / (2 * n) : 0, co = s * Math.cos(a), si = s * Math.sin(a);
  return (x, y, out, o = 0) => { out[o] = c + co * x - si * (y - y0); out[o + 1] = c + si * x + co * (y - y0); };
}

export const openMap = (model, W) => (STRIPS[W.name] ? stripMap(model, W) : rosetteMap(W));

// ---- what is all funnel -------------------------------------------------------------------------------------------------

/** So many pieces round the waist of a tube, and round the band; and rows across the band. */
const ROUND = { tube: 96, band: 144 }, BAND_ROWS = 24;
/** The sheet is cut open along the line that faces the eye at home: there the figure opens, and shows the inside of its back, as all others do that open from the front. */
const FROM = Math.atan2(Math.cos(HOME_EYE.az), -Math.sin(HOME_EYE.az));
export function* tubeSheet(key, P, tools) {
  if (key === CASE) return yield* caseSheet(P, tools);
  const [p] = P.pieces, tb = p.tube, name = key.slice(FUNNELS.length), pos = [], norm = [], round = [], out = [], tri = [];
  let nu, nv, row;
  if (name === 'fx') {
    const at = bandPoint(tb);
    nu = ROUND.band; nv = BAND_ROWS;
    row = (j) => { const s = (2 * j) / nv - 1; return { far: (s * (1 + MOBIUS_FLARE * s * s)) / (1 + MOBIUS_FLARE), put: (a) => add(p.c, at(a, s)), nrm: (a) => { const d = 1e-3, x = less(at(a + d, s), at(a - d, s)), y = less(at(a, s + d), at(a, s - d)); return unit(cross(x, y)); } }; };
  } else {
    // (the rings of its bells as they are drawn, from the lowest up; their way out from the waist is told by how much wider they are)
    const { put, turn } = tubePlace(p), rings = tb.bell.rings.map((q) => ({ ...q, far: Math.acosh(Math.max(1, q.B)) })), all = [...(name === 'ff' ? rings.slice(1).reverse().map((q) => ({ ...q, A: -q.A, nA: -q.nA, far: -q.far })) : []), ...rings], w = tb.waistR;
    nu = ROUND.tube; nv = all.length - 1;
    row = (j) => { const q = all[j]; return { far: q.far, put: (a) => put([w * q.B * Math.cos(a), w * q.B * Math.sin(a), w * q.A]), nrm: (a) => turn([q.nB * Math.cos(a), q.nB * Math.sin(a), q.nA]) }; };
  }
  const rows = Array.from({ length: nv + 1 }, (_, j) => row(j)), id = (i, j) => i * (nv + 1) + j, angle = (i) => (2 * Math.PI * i) / nu + FROM;
  for (let i = 0; i <= nu; i++) { const a = angle(i); for (const { far, put, nrm } of rows) { pos.push(...put(a)); norm.push(...nrm(a).map((x) => -x)); round.push(i / nu); out.push(far); } }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1); tri.push(a, c, b, a, d, c); }
  const rails = name === 'f*' ? [{ points: Array.from({ length: nu + 1 }, (_, i) => rows[0].put(angle(i))), closed: true }] : [];
  return { tube: name, scene: null, pos: Float32Array.from(pos), norm: Float32Array.from(norm), tri: Uint16Array.from(tri), round, out, featOf: () => undefined, rails, seams: [] };
}

/**
 * Its places: along the waist, which is the x axis of the home frame, and out from it. On f f the first funnel is the one whose bell hangs down (figure.js), and it lies above the axis. The pattern is seen as it is from
 * within, as on every sheet that opens to its flat tile. Once round the band is half the waist's length: there it comes back turned over.
 */
export function* tubePlaces(model, sheet) {
  const { tube, round, out } = sheet, { st } = model;
  if (tube === '22f') return casePlaces(model, sheet);
  const L = st.cuts[1].len, P = new Float64Array(3 * round.length), way = tube === 'ff' ? -1 : 1, once = tube === 'fx' ? L / 2 : L;
  for (let i = 0; i < round.length; i++) {
    const x = -way * once * (round[i] - 0.5), y = way * (tube === 'fx' ? (once / 2) * out[i] : out[i]), c = Math.cosh(y);
    P[3 * i] = c * Math.sinh(x); P[3 * i + 1] = Math.sinh(y); P[3 * i + 2] = c * Math.cosh(x);
  }
  return P;
}
