// skin-open.js — where a point of Unfold's tile lies in the pattern of a strip or a rosette, the flat surfaces that run on without end. Pure: no DOM, no WebGL.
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
//   openScene(key)        what skin-sheet.js makes the sheet of: Unfold's scene of the surface, its mesh with more rows across, where the way across bends, and
//                         closed about a rosette's point; and a round piece of the plane for the surface with no symmetry at all ('.'), which Unfold does not have
//   openKeyOf(model)      the key of that last one, or null
//   openMap(model, W)     -> at(x, y, out, o): the place of the paper's point (x, y) in the pattern's model coordinates; W: the scene's world

import { buildUnfold } from './unfold.js';
import { modelOfEuclid } from './euclid-model.js';
import { FRIEZE_STRIP_SCALE, ROSETTE_CELL, ROSETTE_VIEW } from './euclid-rosette.js';

/** The plane with no symmetry: a disc of it, as gl3-mesh.js draws it (emitRosette). */
const PLANE = 'e:.', DISC = Object.freeze({ style: 'plane', n: 1, reach: 1.25, apex: [0, 0, 0] });
export const openKeyOf = (model) => (model && model.kind === 'E' && model.st && model.st.key === '.' ? PLANE : null);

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
  const { W } = scene.hyp, along = ALONG[W.shape], paper = along ? evenGrid(boxOf(W), ...(W.along ? [ACROSS, along] : [along, ACROSS])) : W.period ? null : rosettePaper(W.tube);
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

function stripMap(model, W) {
  const [middle, one] = STRIPS[W.name], { L } = modelOfEuclid(model.st), [x0, y0, x1, y1] = boxOf(W), s = L / W.period, half = FRIEZE_STRIP_SCALE * L;
  // (a strip that runs up its paper, along 1, lies along the pattern by a quarter turn; b0: its mirror, its seam or its middle line)
  const up = !!W.along, a0 = up ? (y0 + y1) / 2 : (x0 + x1) / 2, [lo, hi] = up ? [x0, x1] : [y0, y1], b0 = one ? lo : (lo + hi) / 2, D = one ? hi - lo : (hi - lo) / 2;
  const c = bendFor((s * D) / half), across = c > 1e-6 ? (b) => (half * Math.sinh((c * b) / D)) / Math.sinh(c) : (b) => (half * b) / D;
  return (x, y, out, o = 0) => {
    out[o] = L * middle + s * (up ? a0 - y : x - a0);
    out[o + 1] = across(up ? x - b0 : y - b0);
  };
}

function rosetteMap(W) {
  const { reach, apex, style, n } = W.tube, s = ROSETTE_VIEW / reach, c = 0.5 * ROSETTE_CELL, y0 = style === 'half' ? 0 : apex[2];
  // (a wedge stands upright between its two mirrors, and one of the pattern's mirrors is upright: half a wedge's turn)
  const a = style === 'wedge' ? -Math.PI / (2 * n) : 0, co = s * Math.cos(a), si = s * Math.sin(a);
  return (x, y, out, o = 0) => { out[o] = c + co * x - si * (y - y0); out[o + 1] = c + si * x + co * (y - y0); };
}

export const openMap = (model, W) => (STRIPS[W.name] ? stripMap(model, W) : rosetteMap(W));
