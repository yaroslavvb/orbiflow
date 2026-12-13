// unfold-open.js — Unfold for the flat surfaces that run on without end: the rosettes (a cone, a wedge between two mirrors, half the plane) and the seven friezes. Pure: no DOM, no WebGL.
//
// His ask, Fri 11 Dec 2026, typed, with the audit "The State of Unfolding" beside it: "try to find add unfolding
// animations to the missing categories". The rosettes and the friezes had none: their surfaces are not closed, and
// The Folding's seventeen (unfold.js) are.
//
// The page already draws each of these surfaces out to a rim that fades, where it runs on for ever (figure.js,
// buildTubePose; gl3-mesh.js, emitTube). So here the sheet IS that figure: closed, every point of the paper stands
// on the page's own figure, in the figure's own measure, and the first leg is no motion at all (a kaleidoscope's
// strip, which the page draws with a swell, lies down). Then the sheet opens as paper does:
//     a cone  n•             slit down the side that faces the eye, and unrolled into its sector of 2π/n
//     a wedge ∗n•, half ∗•   not folded: the tile is the surface
//     a tube  ∞∞, ∞∗         slit along the side that faces the eye, and unrolled
//     a pillow's end  22∞    slit along its front and along the seam between its two cone points, and unrolled
//     a strip  ∗∞∞, ∗22∞     not folded
//     a strip folded shut about a cone point  2∗∞     cut from the point along its middle, and opened like a fan
//     a Möbius band  ∞×      cut across, unrolled and untwisted
// and the tile makes its copies as every tile does: a turn or a slide over the paper, a mirror's copy turned over
// under it. A rosette has as many copies as its group has elements; a frieze has a row of them, as far as OPEN.reach.
//
// The coordinates are The Folding's, laid on the figure as unfold.js lays them (x: the picture's right, y: up, z:
// toward the eye), in the figure's own measure, about the middle of its piece. A point (X, Y, Z) of the figure's
// piece (the world's, less the piece's middle) is (−X, Z, Y) here.
//
//   openUnfoldKey(sig)       the key of a signature (model.js, sigOf), or null: 'e:5.', 'e:*5.', 'e:*.', 'e:ii', 'e:2*i'
//   canUnfoldOpen(key)       is it one of these
//   buildUnfoldOpen(key)     the scene, shaped as unfold-sph.js shapes its own, with its doors in scene.hyp.own
//   openWorld(key)           the geometry alone, for tests

import { SHAPE } from './vendor/folding/hyperbolic/print.js';
import { TIMING, START_S } from './vendor/folding/hyperbolic/tiling.js';
import { classColor, hexToRgb } from './vendor/folding/palette.js';
import { MOBIUS_TILT } from './gl3-mesh.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from './model.js';
import { build, pose as poseOf } from './figure.js';
import {
  clamp01, smooth, frameOf, PRINT_SIZE, UNFOLD_WIDTHS, EYE_STEPS,
  initHypScene, pushBaseEdges, finalizeEyeWay, smoothEyeWay, evalEyeFrame, bakeDiscs,
} from './unfold-handle.js';

/**
 * seconds: the fold's length, by the way it opens. reach: a frieze's copies are made while their middle is no
 * farther along it from the tile's than the last of these three times its period (how far it slides onto itself),
 * that way not less than the first nor more than the second (the figure's own measure: a tube's girth is 3.5).
 * fade: how far the sheet pales at a rim that runs on, into the gray the page's figures pale into; fadeFrom: where
 * that begins, as a share of the way to the rim (gl3.js: its own figures pale by 0.72, over the last 0.34 of the
 * way). over, overStep: how high a copy that turns or
 * slides rides over the paper, in tile sizes (tiling3d.js OVER). nearEnd: where a strip's near end stands, in half
 * lengths (gl3-mesh.js, emitTube). swell: how far a strip swells toward the eye at its middle (the same place).
 */
export const OPEN = Object.freeze({
  seconds: Object.freeze({ cone: 5, tube: 5, pillow: 6, fan: 5, band: 6.5 }),
  reach: Object.freeze([3, 6, 1.25]), fade: 0.72, fadeFrom: 0.66, over: 0.014, overStep: 0.22, nearEnd: 0.85, swell: 0.16,
});

const PI = Math.PI, TAU = 2 * PI;
const COPY_RGB = hexToRgb('#8a8a93');
const smooth01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- motions of the plane ---------------------------------------------------------------------------------------------
// An isometry is { a, b, c, d, tx, ty }: (x, y) -> (a x + b y + tx, c x + d y + ty), as geom.js writes it.
const IDENT = Object.freeze({ a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 });
/** g after h. */
const after = (g, h) => ({ a: g.a * h.a + g.b * h.c, b: g.a * h.b + g.b * h.d, c: g.c * h.a + g.d * h.c, d: g.c * h.b + g.d * h.d, tx: g.a * h.tx + g.b * h.ty + g.tx, ty: g.c * h.tx + g.d * h.ty + g.ty });
const turnAbout = (c, ang) => { const co = Math.cos(ang), si = Math.sin(ang); return { a: co, b: -si, c: si, d: co, tx: c[0] - co * c[0] + si * c[1], ty: c[1] - si * c[0] - co * c[1] }; };
const slideBy = (v) => ({ a: 1, b: 0, c: 0, d: 1, tx: v[0], ty: v[1] });
/** The mirror in the line through p along the unit direction u. */
const mirrorIn = (p, u) => { const a = 2 * u[0] * u[0] - 1, b = 2 * u[0] * u[1], d = 2 * u[1] * u[1] - 1; return { a, b, c: b, d, tx: p[0] - a * p[0] - b * p[1], ty: p[1] - b * p[0] - d * p[1] }; };
/** How a copy comes out of its parent across an edge (replicate.js's four), with the element it ends as. */
const turnOf = (centre, angle) => ({ kind: 'rotation', centre, angle, g: turnAbout(centre, angle) });
const slideOf = (v) => ({ kind: 'translation', v, g: slideBy(v) });
const mirrorOf = (p, u) => ({ kind: 'reflection', p, u, g: mirrorIn(p, u) });
const glideOf = (p, u, dist) => ({ kind: 'glide', p, u, dist, g: after(slideBy([u[0] * dist, u[1] * dist]), mirrorIn(p, u)) });
/**
 * The tile's point (x, y) at the share s of a motion, in the tile's own frame, into out at o (tiling3d.js,
 * placePoint): a turn or a slide in the paper, lifted by `lift`; a mirror's half-turn of space about its line, under
 * the paper; a glide's half screw about its axis, sunk by `dip`, the tile's half width across it.
 */
function moveAt(m, s, x, y, lift, dip, out, o) {
  if (m.kind === 'rotation') {
    const a = s * m.angle, co = Math.cos(a), si = Math.sin(a), dx = x - m.centre[0], dy = y - m.centre[1];
    out[o] = m.centre[0] + co * dx - si * dy; out[o + 1] = m.centre[1] + si * dx + co * dy; out[o + 2] = lift;
  } else if (m.kind === 'translation') {
    out[o] = x + s * m.v[0]; out[o + 1] = y + s * m.v[1]; out[o + 2] = lift;
  } else {
    const nx = -m.u[1], ny = m.u[0], d = (x - m.p[0]) * nx + (y - m.p[1]) * ny, k = 1 - Math.cos(PI * s), sl = m.kind === 'glide' ? s * m.dist : 0;
    out[o] = x - d * k * nx + sl * m.u[0]; out[o + 1] = y - d * k * ny + sl * m.u[1];
    out[o + 2] = -Math.sin(PI * s) * (m.kind === 'glide' ? d + dip : Math.abs(d));
  }
}

// ---- the key -----------------------------------------------------------------------------------------------------------
// 'e:' and the page's own name of the surface (model.js, st.key): 5. *5. *. ii ix i* *ii 22i 2*i *22i
const KEY = /^e:((?:\*?\d*\.)|ii|ix|i\*|\*ii|22i|2\*i|\*22i)$/;
/** A rosette's turns, or its mirrors: no more than this (the page lists up to eight). */
export const ROSETTE_MOST = 24;
/**
 * The key of the surface with the signature `sig` (model.js, sigOf), or null: not a rosette nor a frieze; or the
 * plane with no symmetry, which has nothing to unfold.
 */
export function openUnfoldKey(sig) {
  if (!sig || sig.bad || sig.handles || sig.funnels || sig.halfFunnels) return null;
  let name = null;
  if (sig.frieze) name = String(sig.frieze);
  else if (sig.rosette) {
    const orders = sig.orders || [], mirrors = sig.mirrors || [];
    const whole = (n) => Number.isInteger(n) && n >= 2 && n <= ROSETTE_MOST;
    if (sig.cross) return null;
    if (!mirrors.length && orders.length === 1 && whole(orders[0])) name = orders[0] + '.';
    else if (mirrors.length === 1 && !orders.length && mirrors[0].length <= 1 && (!mirrors[0].length || whole(mirrors[0][0]))) name = '*' + (mirrors[0].length ? mirrors[0][0] : '') + '.';
  }
  const key = name ? 'e:' + name : null;
  return key && KEY.test(key) && openWorld(key) ? key : null;
}
export const canUnfoldOpen = (key) => typeof key === 'string' && key.charCodeAt(0) === 101 && key.charCodeAt(1) === 58 && KEY.test(key) && !!openWorld(key);

// ---- meshes and lines of the paper ---------------------------------------------------------------------------------------
/** A grid of (nu + 1) by (nv + 1) points at(i / nu, j / nv) -> [x, y] of the paper: { n, xy, tri }, counter-clockwise seen from +z. */
function gridMesh(nu, nv, at) {
  const n = (nu + 1) * (nv + 1), xy = new Float32Array(2 * n), tri = [], id = (i, j) => i * (nv + 1) + j;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = at(i / nu, j / nv); xy[2 * id(i, j)] = p[0]; xy[2 * id(i, j) + 1] = p[1]; }
  const way = (a, b, c) => (xy[2 * b] - xy[2 * a]) * (xy[2 * c + 1] - xy[2 * a + 1]) - (xy[2 * b + 1] - xy[2 * a + 1]) * (xy[2 * c] - xy[2 * a]);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
    if (way(a, b, c) + way(a, c, d) >= 0) tri.push(a, b, c, a, c, d); else tri.push(a, c, b, a, d, c);
  }
  return { n, xy, tri: Uint32Array.from(tri) };
}
/** The straight line from a to b in k steps: Float64Array(2 (k + 1)). */
function lineOf(a, b, k = 24) {
  const p = new Float64Array(2 * (k + 1));
  for (let i = 0; i <= k; i++) { const t = i / k; p[2 * i] = a[0] + t * (b[0] - a[0]); p[2 * i + 1] = a[1] + t * (b[1] - a[1]); }
  return p;
}
/** The arc about c of the radius r from the direction a0 to a1 (radians from +x), in k steps. */
function arcOf(c, r, a0, a1, k = 48) {
  const p = new Float64Array(2 * (k + 1));
  for (let i = 0; i <= k; i++) { const a = a0 + ((a1 - a0) * i) / k; p[2 * i] = c[0] + r * Math.cos(a); p[2 * i + 1] = c[1] + r * Math.sin(a); }
  return p;
}
const zip = (cls, pts, motion) => ({ kind: 'zip', cls, pts, motion, g: motion.g });
const mirror = (pts, motion) => ({ kind: 'mirror', cls: -1, pts, motion, g: motion.g });
const open = (pts) => ({ kind: 'open', cls: -1, pts, motion: null, g: null });
/** The sheet pales toward a round rim about c (radius R), or toward the lines |form| = 1, or toward form = 1 on one side. */
const fadeRound = (c, R, from = OPEN.fadeFrom, much = OPEN.fade) => ({ mode: 1, p: [1 / R, 0, -c[0] / R], q: [0, 1 / R, -c[1] / R], k: [from, 1, much] });
const fadeBand = (form, from = OPEN.fadeFrom, much = OPEN.fade) => ({ mode: 1, p: [0, 0, 0], q: form, k: [from, 1, much] });
const fadeEnd = (form, from = OPEN.fadeFrom, much = OPEN.fade) => ({ mode: 2, p: [0, 0, 0], q: form, k: [from, 1, much] });

// ---- the worlds: one for each of the page's figures ----------------------------------------------------------------------
// A world is {
//   tube                     the figure's own numbers (figure.js, buildTubePose), which every length here is read from
//   shape                    a word for the closed surface;  fold: how it opens ('roll', 'fan', 'band'; none: it is still)
//   seconds                  the fold's length (0: still);   swell: a still tile that the figure draws with a swell
//   mesh(fine)               the tile's mesh: the one that folds, or a copy's (which lies flat)
//   pose(e, x, y, out, o)    where the paper's point (x, y) is when the surface is e closed: 1 the page's figure, 0 flat
//   edges                    [{ kind: 'zip' | 'mirror' | 'open', cls, pts, motion, g }]
//   marks                    [{ x, y, order, onMirror, label, cls, f }]   f: the figure's feature, where it says
//   fade, centre, area, comma: { at, room, turn }
//   period, along            a frieze: how far it slides onto itself, and which way it runs (0: across the picture, 1: up it)
// }

/** n•: the cone whose side makes the angle A with its axis, sin A = 1 / n, point up; its sector hangs from the point. */
function coneWorld(tb) {
  const n = tb.n, R = tb.reach, A = Math.asin(tb.sinA), cotA = tb.cosA / tb.sinA, h0 = tb.apex[2], th = TAU / n, EPS = 1e-3 * R;
  const at = (psi, rho) => [rho * Math.sin(psi), h0 - rho * Math.cos(psi)];
  const mesh = (fine) => gridMesh(fine ? 72 : Math.max(3, Math.ceil(54 / n)), fine ? 18 : 1, (u, v) => at(-th / 2 + th * u, EPS + (R - EPS) * v));
  // The paper's point at the distance rho from the point and the angle psi from the middle of the sector lies on a
  // cone of the half angle al about an axis that leans toward the eye as the cone opens: cot al = e cot A (so the
  // slit opens evenly where it begins and the sheet lies down evenly where it ends), and the line down the back of
  // the cone, opposite the slit, swings from A behind the upright to upright.
  function pose(e, x, y, out, o) {
    const rho = Math.hypot(x, y - h0), psi = Math.atan2(x, h0 - y);
    const ct = e * cotA, sa = 1 / Math.sqrt(1 + ct * ct), ca = ct * sa, phi = psi / sa, be = Math.atan2(sa, ca) - A * e, cb = Math.cos(be), sb = Math.sin(be), cp = Math.cos(phi);
    out[o] = rho * sa * Math.sin(phi); out[o + 1] = h0 - rho * (ca * cb + sa * cp * sb); out[o + 2] = rho * (ca * sb - sa * cp * cb);
  }
  const apex = [0, h0], left = at(-th / 2, R), right = at(th / 2, R);
  const f = (tb.cones && tb.cones[0] && Number.isInteger(tb.cones[0].f)) ? tb.cones[0].f : undefined;
  // (the comma: as large as fits between the sector's two sides and the part of it that fades)
  const sn = Math.sin(Math.min(th / 2, PI / 2)), mid = (0.82 * R) / (1 + sn);
  return {
    shape: 'cone', fold: 'roll', seconds: OPEN.seconds.cone, mesh, pose,
    edges: [
      zip(0, lineOf(apex, right), turnOf(apex, th)), zip(0, lineOf(left, apex), turnOf(apex, -th)),
      open(arcOf(apex, R, -PI / 2 + th / 2, -PI / 2 - th / 2)),
    ],
    marks: [{ x: 0, y: h0, order: n, onMirror: false, label: String(n), cls: 0, f }],
    // (the figure's side fades over the last 0.34 of the way from where its point's own part ends, 0.3 R)
    fade: fadeRound(apex, R, 1 - 0.34 * 0.7), centre: at(0, 0.55 * R), area: (th * R * R) / 2,
    comma: { at: at(0, mid), room: 0.9 * mid * sn, turn: 0.6 },
  };
}

/** ∗n•: the wedge between two mirrors, its corner below; ∗•: the half of the plane beside one mirror, which stands upright. */
function wedgeWorld(tb) {
  const n = tb.n, R = tb.reach, w = PI / n, half = tb.style === 'half', b0 = half ? 0 : PI / 2, c = [0, half ? 0 : tb.apex[2]], EPS = 1e-3 * R;
  // (a point at the angle a from the wedge's middle, toward the picture's right for a wedge, downward for the half plane)
  const at = (a, rho) => [c[0] + rho * Math.cos(b0 - a), c[1] + rho * Math.sin(b0 - a)];
  const mesh = (fine) => gridMesh(fine ? Math.max(8, Math.ceil(96 / n)) : Math.max(3, Math.ceil(48 / n)), fine ? 12 : 1, (u, v) => at(-w / 2 + w * u, EPS + (R - EPS) * v));
  const dir = (a) => [Math.cos(b0 - a), Math.sin(b0 - a)];
  const sn = Math.sin(Math.min(w / 2, PI / 2)), mid = (0.72 * R) / (1 + sn);
  return {
    shape: half ? 'half plane' : 'wedge', fold: 'disc', seconds: 0, mesh,
    pose(e, x, y, out, o) { out[o] = x; out[o + 1] = y; out[o + 2] = 0; },
    edges: [
      mirror(lineOf(c, at(w / 2, R)), mirrorOf(c, dir(w / 2))), mirror(lineOf(at(-w / 2, R), c), mirrorOf(c, dir(-w / 2))),
      open(arcOf(c, R, b0 - w / 2, b0 + w / 2)),
    ],
    marks: n >= 2 ? [{ x: c[0], y: c[1], order: n, onMirror: true, label: '∗' + n, cls: 0 }] : [],
    fade: fadeRound(c, R), centre: at(0, 0.55 * R), area: (w * R * R) / 2,
    comma: { at: at(0, mid), room: 0.9 * mid * sn, turn: 0.6 },
  };
}

/** The sheet of the girth 2 π w rolled about a line: the point at the distance a round it from the back, e closed. -> [across, toward the eye]. */
function rolled(w, e, a, out) {
  if (!(e > 1e-7)) { out[0] = a; out[1] = 0; return out; }
  const r = w / e, t = a / r;
  out[0] = r * Math.sin(t); out[1] = -w * e + r * (1 - Math.cos(t));
  return out;
}

/** ∞∞: the upright tube, open at both ends. */
function tubeWorld(tb) {
  const w = tb.waistR, H = tb.halfH, C = TAU * w, q = [0, 0];
  return {
    shape: 'tube', fold: 'roll', seconds: OPEN.seconds.tube,
    mesh: (fine) => gridMesh(fine ? 72 : 2, fine ? 10 : 2, (u, v) => [-C / 2 + C * u, -H + 2 * H * v]),
    pose(e, x, y, out, o) { rolled(w, e, x, q); out[o] = q[0]; out[o + 1] = y; out[o + 2] = q[1]; },
    edges: [
      zip(0, lineOf([C / 2, -H], [C / 2, H]), slideOf([C, 0])), zip(0, lineOf([-C / 2, H], [-C / 2, -H]), slideOf([-C, 0])),
      open(lineOf([C / 2, H], [-C / 2, H])), open(lineOf([-C / 2, -H], [C / 2, -H])),
    ],
    marks: [], fade: fadeBand([0, 1 / H, 0]), centre: [0, 0], area: 2 * C * H,
    comma: { at: [0, 0], room: 0.6 * H, turn: 0.6 },
    period: C, along: 0,
  };
}

/** ∞∗: the tube on its side, a mirror round its near end, running out at the far one. */
function halfTubeWorld(tb) {
  const w = tb.waistR, Hh = tb.halfH, C = TAU * w, x0 = -OPEN.nearEnd * Hh, x1 = Hh, q = [0, 0];
  return {
    shape: 'tube', fold: 'roll', seconds: OPEN.seconds.tube,
    mesh: (fine) => gridMesh(fine ? 10 : 2, fine ? 72 : 2, (u, v) => [x0 + (x1 - x0) * u, -C / 2 + C * v]),
    pose(e, x, y, out, o) { rolled(w, e, y, q); out[o] = x; out[o + 1] = q[0]; out[o + 2] = q[1]; },
    edges: [
      mirror(lineOf([x0, C / 2], [x0, -C / 2]), mirrorOf([x0, 0], [0, 1])),
      zip(0, lineOf([x1, C / 2], [x0, C / 2]), slideOf([0, C])), zip(0, lineOf([x0, -C / 2], [x1, -C / 2]), slideOf([0, -C])),
      open(lineOf([x1, -C / 2], [x1, C / 2])),
    ],
    marks: [], fade: fadeEnd([1 / (x1 - x0), 0, -x0 / (x1 - x0)]), centre: [(x0 + x1) / 2, 0], area: (x1 - x0) * C,
    comma: { at: [x0 + 0.36 * (x1 - x0), 0], room: 0.28 * (x1 - x0), turn: 0.6 },
    period: C, along: 1,
  };
}

/** ∗∞∞: the strip between two mirrors; ∗22∞: the strip with a mirror along both sides and across its near end. */
function stripWorld(tb) {
  const w = tb.waistR, Hh = tb.halfH, ended = tb.style === 'corner-strip', x0 = ended ? -OPEN.nearEnd * Hh : -Hh, x1 = Hh;
  const edges = [
    mirror(lineOf([x1, w], [x0, w]), mirrorOf([0, w], [1, 0])), mirror(lineOf([x0, -w], [x1, -w]), mirrorOf([0, -w], [1, 0])),
    open(lineOf([x1, -w], [x1, w])),
  ];
  if (ended) edges.push(mirror(lineOf([x0, w], [x0, -w]), mirrorOf([x0, 0], [0, 1]))); else edges.push(open(lineOf([x0, w], [x0, -w])));
  return {
    shape: 'strip', fold: 'disc', seconds: 0, swell: true,
    mesh: (fine) => gridMesh(fine ? 12 : 2, fine ? 14 : 2, (u, v) => [x0 + (x1 - x0) * u, -w + 2 * w * v]),
    // (the page draws the strip swollen toward the eye along its middle line)
    pose(e, x, y, out, o) { const s = y / w; out[o] = x; out[o + 1] = y; out[o + 2] = e * OPEN.swell * (1 - s * s); },
    edges,
    marks: ended ? [{ x: x0, y: w, order: 2, onMirror: true, label: '∗2', cls: 0 }, { x: x0, y: -w, order: 2, onMirror: true, label: '∗2', cls: 1 }] : [],
    fade: ended ? fadeEnd([1 / (x1 - x0), 0, -x0 / (x1 - x0)]) : fadeBand([1 / Hh, 0, 0]),
    centre: [(x0 + x1) / 2, 0], area: 2 * w * (x1 - x0),
    comma: { at: [ended ? x0 + 0.42 * (x1 - x0) : 0, 0], room: 0.66 * w, turn: 0.6 },
    period: 4 * w, along: 1,
  };
}

/**
 * 22∞: the tube pressed shut at its near end, where its two cone points are the two ends of the seam, and round
 * where it runs out. gl3-mesh.js draws it (emitTube, 'half-pillow'), and `closed` is that drawing.
 * The paper is the tube slit along its front and along the seam, unrolled: across it the way along the tube, up it
 * the way round, from the front (the bottom of the paper) by the lower cone point, the back and the upper one to
 * the front again. Row by row, each stretch of the way round keeps its place in the row and turns by the share e
 * of the angle it has in the figure, and is as long as the figure has it by the share e: closed, it is the figure;
 * open, the row is a straight line.
 */
function pillowWorld(tb) {
  const w = tb.waistR, Hh = tb.halfH, at0 = tb.seamAt, half0 = tb.seamHalf, reach = tb.earReach;
  const ears = (tb.cones || []).filter((ic) => ic.corner).map((ic) => ({ c: ic.corner, d: [ic.tip[0] - ic.corner[0], ic.tip[1] - ic.corner[1], ic.tip[2] - ic.corner[2]], f: ic.f }));
  const closed = (s, ph) => {
    const nose = Math.sqrt(Math.max(0, Math.min(1, s * 6))), wide = 0.28 * nose + 0.72 * Math.pow(smooth01(0, 1, s), 0.65), zs = half0 + (1 - half0) * nose;
    const q = [Hh * (at0 - (1 + at0) * s), 0.42 * wide * Math.sin(ph), w * zs * Math.cos(ph)];
    for (const e of ears) {
      const d = Math.hypot(q[0] - e.c[0], q[1] - e.c[1], q[2] - e.c[2]);
      if (d >= reach) continue;
      const k = (1 - d / reach) * (1 - d / reach);
      q[0] += k * e.d[0]; q[1] += k * e.d[1]; q[2] += k * e.d[2];
      break;
    }
    return [-q[0], q[2], q[1]];
  };
  const NS = 22, NA = 64, back = NA / 2, sOf = (j) => Math.pow(j / NS, 1.7), x0 = -at0 * Hh, x1 = Hh;
  const node = (j, i) => closed(sOf(j), -1.5 * PI + (TAU * i) / NA);
  // the girth: the way round where the tube is round
  let C = 0;
  for (let i = 0; i < NA; i++) { const a = node(NS, i), b = node(NS, i + 1); C += Math.hypot(b[1] - a[1], b[2] - a[2]); }
  const da = C / NA, cols = NA + 1, at = (j, i) => j * cols + i;
  const Q = new Float64Array(3 * (NS + 1) * cols), TH = new Float64Array((NS + 1) * cols), LEN = new Float64Array((NS + 1) * cols);
  for (let j = 0; j <= NS; j++) for (let i = 0; i <= NA; i++) Q.set(node(j, i), 3 * at(j, i));
  for (let j = 0; j <= NS; j++) {
    // (each stretch from the back, both ways: its length, and its angle from the way it sets out, which only grows)
    for (const way of [1, -1]) {
      let prev = 0;
      for (let i = back; way > 0 ? i < NA : i > 0; i += way) {
        const a = 3 * at(j, i), b = 3 * at(j, i + way), dy = way * (Q[b + 1] - Q[a + 1]), dz = Q[b + 2] - Q[a + 2], l = Math.hypot(dy, dz);
        let th = prev;
        if (l > 1e-12) { let d = Math.atan2(dz, dy) - prev; d -= TAU * Math.round(d / TAU); if (d < -0.5 * PI) d += TAU; th = prev + d; }
        const k = at(j, way > 0 ? i : i - 1);
        TH[k] = th; LEN[k] = l; prev = th;
      }
    }
  }
  const P = new Float64Array(Q.length);
  let eAt = NaN;
  function roll(e) {
    if (e === eAt) return;
    eAt = e;
    for (let j = 0; j <= NS; j++) {
      const xf = x0 + (x1 - x0) * sOf(j), m = 3 * at(j, back);
      P[m] = (1 - e) * xf + e * Q[m]; P[m + 1] = e * Q[m + 1]; P[m + 2] = e * Q[m + 2];
      for (let i = back; i < NA; i++) {
        const k = at(j, i), l = (1 - e) * da + e * LEN[k], a = 3 * k, b = a + 3;
        P[b] = (1 - e) * xf + e * Q[b]; P[b + 1] = P[a + 1] + l * Math.cos(e * TH[k]); P[b + 2] = P[a + 2] + l * Math.sin(e * TH[k]);
      }
      for (let i = back; i > 0; i--) {
        const k = at(j, i - 1), l = (1 - e) * da + e * LEN[k], a = 3 * at(j, i), b = a - 3;
        P[b] = (1 - e) * xf + e * Q[b]; P[b + 1] = P[a + 1] - l * Math.cos(e * TH[k]); P[b + 2] = P[a + 2] + l * Math.sin(e * TH[k]);
      }
    }
  }
  function pose(e, x, y, out, o) {
    roll(e);
    const s = Math.max(0, Math.min(1, (x - x0) / (x1 - x0))), jf = Math.min(NS, NS * Math.pow(s, 1 / 1.7)), af = Math.max(0, Math.min(NA, ((y + C / 2) / C) * NA));
    const j = Math.min(NS - 1, Math.floor(jf)), i = Math.min(NA - 1, Math.floor(af)), fj = jf - j, fi = af - i;
    const a = 3 * at(j, i), b = 3 * at(j + 1, i), c = a + 3, d = b + 3;
    for (let k = 0; k < 3; k++) out[o + k] = (1 - fj) * ((1 - fi) * P[a + k] + fi * P[c + k]) + fj * ((1 - fi) * P[b + k] + fi * P[d + k]);
  }
  const A = [x0, C / 4], B = [x0, -C / 4];
  return {
    shape: 'pillow\'s end', fold: 'roll', seconds: OPEN.seconds.pillow, C,
    mesh: (fine) => (fine ? gridMesh(NS, NA, (u, v) => [x0 + (x1 - x0) * sOf(Math.round(u * NS)), -C / 2 + C * v]) : gridMesh(2, 2, (u, v) => [x0 + (x1 - x0) * u, -C / 2 + C * v])),
    pose,
    edges: [
      zip(0, lineOf([x1, C / 2], [x0, C / 2]), slideOf([0, C])), zip(0, lineOf([x0, -C / 2], [x1, -C / 2]), slideOf([0, -C])),
      zip(1, lineOf([x0, C / 2], A, 12), turnOf(A, PI)), zip(1, lineOf(A, [x0, 0], 12), turnOf(A, PI)),
      zip(2, lineOf([x0, 0], B, 12), turnOf(B, PI)), zip(2, lineOf(B, [x0, -C / 2], 12), turnOf(B, PI)),
      open(lineOf([x1, -C / 2], [x1, C / 2])),
    ],
    marks: [
      { x: A[0], y: A[1], order: 2, onMirror: false, label: '2', cls: 0, f: ears[0] ? ears[0].f : undefined },
      { x: B[0], y: B[1], order: 2, onMirror: false, label: '2', cls: 1, f: ears[1] ? ears[1].f : undefined },
    ],
    fade: fadeEnd([1 / (x1 - x0), 0, -x0 / (x1 - x0)]), centre: [(x0 + x1) / 2, 0], area: (x1 - x0) * C,
    comma: { at: [x0 + 0.36 * (x1 - x0), 0], room: 0.28 * (x1 - x0), turn: 0.6 },
    period: C, along: 1,
  };
}

/**
 * 2∗∞: the strip folded shut about its cone point, so that its two long edges are one mirror, which runs round the
 * near end. The page draws it flat, round at that end, the cone point in the middle of the round (gl3-mesh.js,
 * 'cone-strip'): all the way round the point, where the surface has half of that.
 * The paper is the strip cut from the cone point along its middle line and opened about the point like a fan, until
 * the two sides of the cut are one straight edge: an upright strip, the mirror down its left side, the cone point
 * at the middle of its right. A point of the paper is told by its direction from the cone point and by its share of
 * the way from the point to the rim in that direction; closed, the direction is twice as far from the leftward one
 * (where the mirror is nearest), and the rim is the figure's.
 */
function fanWorld(tb) {
  const w = tb.waistR, Hh = tb.halfH, u0 = -OPEN.nearEnd * Hh, uc = u0 + w, u1 = Hh, L = u1 - uc;
  const cone = (tb.cones || [])[0] || null, r0 = cone ? cone.r0 : 0, hs = cone ? cone.h : 0;
  const d0 = Math.atan2(w, L), D1 = Math.atan2(w, L);            // the way to a corner: of the paper (from upright), of the figure (from the cut)
  /** The figure's own height at its point (u, v): the strip's swell, and the cone point's spike (gl3-mesh.js, emitLocalSpike). */
  const rise = (u, v) => {
    const wl = u < uc ? Math.sqrt(Math.max(0, w * w - (uc - u) * (uc - u))) : w, sv = wl > 1e-9 ? Math.max(-1, Math.min(1, v / wl)) : 1;
    const r = Math.hypot(u - uc, v), spike = r < r0 ? hs * Math.pow(1 - r / r0, 1.5) : 0;
    return OPEN.swell * (wl / w) * (1 - sv * sv) + spike;
  };
  function pose(e, x, y, out, o) {
    const dx = uc - x, dy = Math.abs(y), sg = y < 0 ? -1 : 1, rr = Math.hypot(dx, dy);
    if (rr < 1e-12) { out[o] = uc; out[o + 1] = 0; out[o + 2] = e * rise(uc, 0); return; }
    // (the paper: de from upright toward the left; its rim that way: the mirror, or an end)
    const de = Math.atan2(dx, dy), rim0 = Math.min(de > 1e-9 ? w / Math.sin(de) : Infinity, de < PI / 2 - 1e-9 ? L / Math.cos(de) : Infinity), f = Math.min(1, rr / rim0);
    // (the figure: a1 from the cut toward the left, corner on corner; its rim: the end, the long edge, the round)
    const a1 = de <= d0 ? (de / d0) * D1 : D1 + ((de - d0) / (PI / 2 - d0)) * (PI - D1);
    const rim1 = a1 <= D1 ? L / Math.cos(a1) : a1 <= PI / 2 ? w / Math.sin(a1) : w;
    const u = uc + f * rim1 * Math.cos(a1), v = f * rim1 * Math.sin(a1);
    const ang = (1 - e) * (PI / 2 + de) + e * a1, r = (1 - e) * rr + e * f * rim1;
    out[o] = uc + r * Math.cos(ang); out[o + 1] = sg * r * Math.sin(ang); out[o + 2] = e * rise(u, v);
  }
  const cp = [uc, 0];
  return {
    shape: 'folded strip', fold: 'fan', seconds: OPEN.seconds.fan,
    mesh: (fine) => (fine ? gridMesh(14, 64, (u, v) => [u0 + w * (1 - (1 - u) * (1 - u)), -L + 2 * L * (0.5 + 0.5 * Math.sign(v - 0.5) * Math.pow(Math.abs(2 * v - 1), 1.5))]) : gridMesh(2, 2, (u, v) => [u0 + w * u, -L + 2 * L * v])),
    pose,
    edges: [
      mirror(lineOf([u0, L], [u0, -L], 48), mirrorOf([u0, 0], [0, 1])),
      zip(0, lineOf([uc, -L], cp), turnOf(cp, PI)), zip(0, lineOf(cp, [uc, L]), turnOf(cp, PI)),
      open(lineOf([uc, L], [u0, L])), open(lineOf([u0, -L], [uc, -L])),
    ],
    marks: [{ x: uc, y: 0, order: cone ? cone.order : 2, onMirror: false, label: String(cone ? cone.order : 2), cls: 0, f: cone ? cone.f : undefined }],
    fade: fadeBand([0, 1 / L, 0]), centre: [u0 + w / 2, 0], area: 2 * w * L,
    comma: { at: [u0 + 0.5 * w, 0.42 * L], room: 0.4 * w, turn: 0.6 },
    period: 4 * w, along: 0,
  };
}

/**
 * ∞×: the Möbius band, open along its one edge (gl3-mesh.js, 'mobius': the ring of the radius R tipped back by
 * MOBIUS_TILT, the band across it turning half round as it goes once round).
 * It is cut across where it comes nearest the eye, on top; the middle of the paper is the band's lowest place,
 * where it runs level. The ring unrolls about that place (its bend falls with e), the band's half turn unwinds
 * from the same place, and what is left of the tip goes as it lies down.
 */
function bandWorld(tb) {
  const R = tb.waistR, H = tb.halfH, ct = Math.cos(MOBIUS_TILT), st = Math.sin(MOBIUS_TILT), Lh = PI * R;
  // in the picture's coordinates: at the band's lowest place, the ring's way on (t0), its way out (r0), its axis (n0)
  const t0 = [-1, 0, 0], r0 = [0, -st, -ct], n0 = [0, ct, -st], M = [R * r0[0], R * r0[1], R * r0[2]];
  // (the band stands across the ring at 3π/4 there: nearly upright. zeta: what is left to upright.)
  const c0 = Math.cos(0.75 * PI), s0 = Math.sin(0.75 * PI), D0 = [c0 * r0[0] + s0 * n0[0], c0 * r0[1] + s0 * n0[1], c0 * r0[2] + s0 * n0[2]], zeta = Math.atan2(-D0[2], D0[1]);
  function pose(e, x, y, out, o) {
    const th = -x / R, s = y / H, a = e * th;
    // the middle line: a circle of the radius R / e through the lowest place
    const sn = e > 1e-7 ? (R / e) * Math.sin(a) : R * th, cs = e > 1e-7 ? (R / e) * (1 - Math.cos(a)) : 0;
    const ca = Math.cos(a), sa = Math.sin(a), om = 0.75 * PI + (e * th) / 2, co = Math.cos(om), so = Math.sin(om), wv = s * H;
    // (the way out of the ring there: r0 turned by a toward t0)
    let px = sn * t0[0] - cs * r0[0] + wv * (co * (ca * r0[0] + sa * t0[0]) + so * n0[0]);
    let py = sn * t0[1] - cs * r0[1] + wv * (co * (ca * r0[1] + sa * t0[1]) + so * n0[1]);
    let pz = sn * t0[2] - cs * r0[2] + wv * (co * (ca * r0[2] + sa * t0[2]) + so * n0[2]);
    // what is left of the tip: a turn about the picture's x
    const g = (1 - e) * zeta, cg = Math.cos(g), sgn = Math.sin(g), qy = py * cg - pz * sgn, qz = py * sgn + pz * cg;
    px += e * M[0]; py = qy + e * M[1]; pz = qz + e * M[2];
    out[o] = px; out[o + 1] = py; out[o + 2] = pz;
  }
  return {
    shape: 'Möbius band', fold: 'band', seconds: OPEN.seconds.band,
    mesh: (fine) => gridMesh(fine ? 96 : 2, fine ? 8 : 2, (u, v) => [-Lh + 2 * Lh * u, -H + 2 * H * v]),
    pose,
    edges: [
      zip(0, lineOf([Lh, -H], [Lh, H], 12), glideOf([0, 0], [1, 0], 2 * Lh)), zip(0, lineOf([-Lh, H], [-Lh, -H], 12), glideOf([0, 0], [1, 0], -2 * Lh)),
      open(lineOf([Lh, H], [-Lh, H], 64)), open(lineOf([-Lh, -H], [Lh, -H], 64)),
    ],
    // (the figure pales from 0.64 of the way to its edge, and by 0.68: gl3-mesh.js)
    marks: [], fade: fadeBand([0, 1 / H, 0], 0.64, 0.68), centre: [0, 0], area: 4 * Lh * H,
    comma: { at: [0, 0], room: 0.8 * H, turn: 0.2 },
    period: 4 * Lh, along: 0,
  };
}

/** The page's own figure of a surface by its name (model.js: '5.', '*5.', 'ii' ...): its one piece's tube, or null. */
function figureOf(name) {
  // (a rosette of ten turns and more is typed with its number in brackets: signature.js, parseRosette)
  const r = /^(\*?)(\d{2,})\.$/.exec(name), typed = r ? r[1] + '(' + r[2] + ').' : name;
  const m = makeModel(parseSignature(typed)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
  if (m.kind !== 'E' || m.st.key !== name) return null;
  const P = poseOf(build(view), view), one = P.pieces.length === 1 ? P.pieces[0] : null;
  return one && one.shape === 'tube' && one.tube ? one.tube : null;
}
/** The numbers a figure is drawn by: two figures with the same are one. */
const tubeNumbers = (tb) => [tb.variant, tb.style, tb.n || 0, tb.reach || 0, tb.sinA || 0, tb.waistR, tb.halfH, (tb.apex || []).join(), (tb.cones || []).map((c) => (c.tip || []).join()).join(';')].join('|');

const worlds = new Map();
/** Why a key has no world: the error that stopped its making (for tests). */
export const openErrors = new Map();
/** The geometry of a key (made once), or null. */
export function openWorld(key) {
  if (worlds.has(key)) return worlds.get(key);
  let W = null;
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  if (m) {
    try {
      const tb = figureOf(m[1]);
      if (!tb) throw new Error('unfold-open: the figure is not one piece');
      if (tb.variant === 'rosette') W = tb.style === 'cone' ? coneWorld(tb) : tb.style === 'wedge' || tb.style === 'half' ? wedgeWorld(tb) : null;
      else if (tb.variant === 'hyperboloid' && tb.style === 'cylinder') W = tubeWorld(tb);
      else if (tb.variant === 'mobius' && tb.style === 'open') W = bandWorld(tb);
      else if (tb.variant === 'strip') W = tb.style === 'half-cylinder' ? halfTubeWorld(tb) : tb.style === 'half-pillow' ? pillowWorld(tb) : tb.style === 'cone-strip' ? fanWorld(tb) : stripWorld(tb);
      if (!W) throw new Error('unfold-open: a figure this was not written for: ' + tb.variant + ' ' + tb.style);
      W.key = key; W.name = m[1]; W.tube = tb; W.numbers = tubeNumbers(tb); W.still = !(W.seconds > 0); W.size = Math.sqrt(W.area); W.plan = null;
      // (a frieze: its copies are made along it while their middle is within `reach` of the tile's; a rosette: all of them)
      W.reach = W.period > 0 ? Math.max(OPEN.reach[0], Math.min(OPEN.reach[1], OPEN.reach[2] * W.period)) : Infinity;
      const ax = W.along, c0 = W.centre;
      W.shows = W.period > 0 ? (g) => Math.abs((ax ? g.c * c0[0] + g.d * c0[1] + g.ty : g.a * c0[0] + g.b * c0[1] + g.tx) - c0[ax]) <= W.reach + 1e-9 : () => true;
    } catch (e) { W = null; openErrors.set(key, e); }
  }
  worlds.set(key, W);
  return W;
}

// ---- the print: The Folding's comma, flat -------------------------------------------------------------------------------
/** The comma about `at` as large as fits the disc of the radius `room` there, turned by `turn`: [x, y, r, …], its discs. */
function commaDiscs(at, room, turn, e = 0.75, n = 96) {
  const K = SHAPE, RAD = PI / 180;
  const L = K.L0 + (K.L1 - K.L0) * e, Th = (K.turn0 + (K.turn1 - K.turn0) * e) * RAD, m = K.late0 + (K.late1 - K.late0) * e;
  const cEnd = Math.acos(Math.pow(K.tip, 1 / K.taper)), wd = (t) => Math.pow(Math.cos(cEnd * t), K.taper), th = (t) => PI / 2 + Th * ((1 - m) * t + m * t * t);
  // (in head radii: the spine by straight steps, each along the mean of its two headings)
  const pts = [[0, 0, wd(0)]];
  let x = 0, y = 0, mx = 0, my = 0;
  for (let i = 1; i <= n; i++) { const a = (th(i / n) + th((i - 1) / n)) / 2; x += (L / n) * Math.cos(a); y += (L / n) * Math.sin(a); pts.push([x, y, wd(i / n)]); }
  for (const p of pts) { mx += p[0] / pts.length; my += p[1] / pts.length; }
  let far = 0;
  for (const p of pts) far = Math.max(far, Math.hypot(p[0] - mx, p[1] - my) + p[2]);
  const sigma = room / far, co = Math.cos(turn), si = Math.sin(turn), out = [];
  for (const p of pts) { const dx = (p[0] - mx) * sigma, dy = (p[1] - my) * sigma; out.push(at[0] + co * dx - si * dy, at[1] + si * dx + co * dy, p[2] * sigma); }
  return out;
}
/** The print of the tile: one comma in it, baked over the square that holds the tile. */
function printOf(W, xy) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < xy.length; k += 2) { x0 = Math.min(x0, xy[k]); x1 = Math.max(x1, xy[k]); y0 = Math.min(y0, xy[k + 1]); y1 = Math.max(y1, xy[k + 1]); }
  const side = Math.max(x1 - x0, y1 - y0) * 1.12, box = [(x0 + x1) / 2 - side / 2, (y0 + y1) / 2 - side / 2, side];
  const discs = commaDiscs(W.comma.at, W.comma.room, W.comma.turn);
  // (a head of few texels would be a blot: a long tile takes the larger texture)
  const size = discs[2] < 14 * (side / PRINT_SIZE.small) ? PRINT_SIZE.large : PRINT_SIZE.small;
  return { ...bakeDiscs(Float64Array.from(discs), box, size), marks: discs.length / 3 };
}

// ---- the scene -------------------------------------------------------------------------------------------------------------
export function buildUnfoldOpen(key) {
  const W = openWorld(key);
  if (!W) return null;
  const mesh = W.mesh(true), n = mesh.n, seamOf = new Map();
  const edges = W.edges.map((b, i) => {
    const seam = b.kind === 'zip' ? b.cls : -1;
    seamOf.set(i, seam);
    return { edge: i, mirror: b.kind === 'mirror', open: b.kind === 'open', color: seam >= 0 ? hexToRgb(classColor(seam)) : null, seam, pts: b.pts, out: new Float32Array(3 * (b.pts.length >> 1)) };
  });
  const cones = W.marks.map((c) => ({ x: c.x, y: c.y, cell: 0, order: c.order, onMirror: !!c.onMirror, label: c.label, cls: c.cls, f: c.f, p: [0, 0, 0] }));
  let print = null;
  try { print = printOf(W, mesh.xy); } catch { print = null; }
  const stops = [{ t: 0, label: 'flat' }, { t: 1, label: 'closed' }], duration = W.still ? 0 : W.seconds;
  const scene = {
    id: key,
    group: { id: key, fold: W.still ? 'disc' : W.fold, shape: W.shape },
    domain: null, fold: { still: W.still, stops, duration },
    M: { tri: mesh.tri, xy: mesh.xy, cell: new Uint16Array(n) }, n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n), edges, creases: [], cuts: [], cutsFlat: [], cones,
    stops, duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    // (the rim that runs on: the renderer pales the sheet toward it, as the page pales its figure)
    fade: W.fade,
    hyp: { geo: 'e', open: true, W, flat: null, map: mapUnfoldOpen, placeOn: placeOpen, own: { tilingOf: tilingOfOpen, mapTiling: mapTilingOpen, tilingLines: tilingLinesOpen, wordsAt: wordsAtOpen, frameOverPattern: frameOverPatternOpen } },
  };
  return initHypScene(scene, mapUnfoldOpen);
}

/** The scene at t (1 the surface, 0 the flat tile): what unfold-hyp.js's mapUnfoldHyp fills. A still tile lies flat at every t. */
export function mapUnfoldOpen(scene, t) {
  t = clamp01(t);
  const W = scene.hyp.W, e = W.still ? 0 : smooth(t), { pos, n } = scene, xy = scene.M.xy;
  let bad = 0;
  for (let v = 0; v < n; v++) W.pose(e, xy[2 * v], xy[2 * v + 1], pos, 3 * v);
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  for (const b of scene.edges) {
    const p = b.pts, o = b.out;
    for (let i = 0, k = p.length >> 1; i < k; i++) { W.pose(e, p[2 * i], p[2 * i + 1], o, 3 * i); if (!Number.isFinite(o[3 * i] + o[3 * i + 1] + o[3 * i + 2])) { bad++; o[3 * i] = o[3 * i + 1] = o[3 * i + 2] = 0; } }
  }
  for (const c of scene.cones) { W.pose(e, c.x, c.y, c.p, 0); if (!Number.isFinite(c.p[0] + c.p[1] + c.p[2])) { bad++; c.p[0] = c.p[1] = c.p[2] = 0; } }
  scene.axis = [];
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

/**
 * Where the sheet lies on the page's figure (unfold.js, placeOnFigure asks): on it, point for point, in its own
 * measure, about the middle of its piece. So nothing has to move in the first leg (a stand-in that stands exactly),
 * but for a kaleidoscope's strip, which the page draws with a swell and the tile lies down from.
 *   pose, feats   the figure in the stage and the surface's features;   H: { home, makeXform, U, V }, unfold.js's own
 * null where the figure is not the one the world was made from: the caller then fades to a stand-in.
 */
function placeOpen(scene, pose, feats, H) {
  const W = scene.hyp.W, one = pose && pose.pieces && pose.pieces.length === 1 ? pose.pieces[0] : null, tb = one && one.shape === 'tube' ? one.tube : null;
  if (!tb || tubeNumbers(tb) !== W.numbers) return null;
  const cf = [0, 0, 0], cw = [one.c[0], one.c[1], one.c[2]], match = new Map(), left = (feats || []).slice();
  for (const c of scene.cones) {
    if (match.has(c.cls)) continue;
    const want = c.onMirror ? 'corner' : 'cone';
    let k = Number.isInteger(c.f) ? left.findIndex((x) => x && x.i === c.f && x.kind === want) : -1;
    if (k < 0) k = left.findIndex((x) => x && x.kind === want && x.order === c.order);
    match.set(c.cls, k >= 0 ? left[k].i : -1);
    if (k >= 0) left[k] = null;
  }
  const place = { kind: 'fade', exact: true, sc: 1, turn: 0, cf, cw, ...H.makeXform(1, H.U.slice(), H.V.slice(), cf, cw), home: H.home, match, id: scene.id, err: 0, sets: null, oneSided: W.fold === 'band' };
  if (W.still && W.swell) {
    mapUnfoldOpen(scene, 1);
    const pair = (arr, at) => {
      const to = Float32Array.from(arr), from = new Float32Array(arr.length);
      for (let i = 0, k = arr.length / 3; i < k; i++) { const q = at(i); W.pose(1, q[0], q[1], from, 3 * i); }
      return { arr, from, to };
    };
    const xy = scene.M.xy, sets = [pair(scene.pos, (i) => [xy[2 * i], xy[2 * i + 1]])];
    for (const b of scene.edges) sets.push(pair(b.out, (i) => [b.pts[2 * i], b.pts[2 * i + 1]]));
    for (const c of scene.cones) sets.push(pair(c.p, () => [c.x, c.y]));
    place.kind = 'plate'; place.exact = false; place.sets = sets;
  }
  return place;
}

// ---- the pattern: the tile's copies ---------------------------------------------------------------------------------------
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const spot = (p) => Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4);
const put = (g, x, y) => [g.a * x + g.b * y + g.tx, g.c * x + g.d * y + g.ty];
/**
 * The plan of the copies (unfold-sph.js, sphPlan): the tile's copies grow out of it across its own edges, breadth
 * first; the first layer seam by seam and mirror by mirror, the later layers each at once. A copy is told by where
 * it carries the tile's middle, which no element but the identity leaves in place.
 *   { copies: [{ index, g, parent, depth, pair, centre, flip, t0, t1 }], pairs: [{ edge, motion, key }], at, layers, phases, T, stops }
 */
export function openPlan(W) {
  if (W.plan) return W.plan;
  const pairs = [];
  W.edges.forEach((b, i) => { if (b.kind !== 'open') pairs.push({ edge: i, motion: b.motion, key: b.kind === 'mirror' ? 'm' + i : 'z' + b.cls }); });
  const c0 = W.centre, far = (c) => Math.hypot(c.centre[0] - c0[0], c.centre[1] - c0[1]);
  const copies = [{ index: 0, g: IDENT, parent: -1, depth: 0, pair: -1, centre: c0.slice(), flip: 0 }], at = new Map([[spot(c0), 0]]);
  for (let layer = [0]; layer.length;) {
    const found = new Map();
    for (const a of layer) {
      for (let i = 0; i < pairs.length; i++) {
        const g = after(copies[a].g, pairs[i].motion.g), c = put(g, c0[0], c0[1]), key = spot(c);
        if (at.has(key) || !W.shows(g)) continue;
        const was = found.get(key);
        // (the parent nearest the tile: the pattern grows outward)
        if (!was || far(copies[a]) < far(copies[was.parent]) - 1e-9) found.set(key, { g, parent: a, pair: i, centre: c });
      }
    }
    const next = [];
    for (const [key, f] of found) {
      const id = copies.length;
      at.set(key, id);
      copies.push({ index: id, g: f.g, parent: f.parent, depth: copies[f.parent].depth + 1, pair: f.pair, centre: f.centre, flip: f.g.a * f.g.d - f.g.b * f.g.c < 0 ? 1 : 0 });
      next.push(id);
    }
    layer = next;
  }
  const layers = copies.reduce((k, c) => Math.max(k, c.depth), 0), phases = [], firstKeys = [];
  for (const c of copies) if (c.depth === 1 && !firstKeys.includes(pairs[c.pair].key)) firstKeys.push(pairs[c.pair].key);
  let t = 0;
  for (const key of firstKeys) {
    const members = copies.filter((c) => c.depth === 1 && pairs[c.pair].key === key);
    phases.push({ layer: 1, key, t0: t, t1: t + TIMING.first, copies: members.map((c) => c.index), pair: members[0].pair });
    t += TIMING.first;
  }
  const later = [];
  for (let k = 2; k <= layers; k++) later.push(Math.max(TIMING.min, TIMING.next * TIMING.decay ** (k - 2)));
  const sum = later.reduce((s, v) => s + v, 0), squeeze = sum > TIMING.later ? TIMING.later / sum : 1;
  for (let k = 2; k <= layers; k++) {
    const d = later[k - 2] * squeeze;
    phases.push({ layer: k, key: 'layer' + k, t0: t, t1: t + d, copies: copies.filter((c) => c.depth === k).map((c) => c.index), pair: -1 });
    t += d;
  }
  phases.forEach((ph, i) => { for (const c of ph.copies) { copies[c].t0 = ph.t0; copies[c].t1 = ph.t1; copies[c].phase = i; } });
  copies[0].t0 = copies[0].t1 = 0; copies[0].phase = -1;
  const total = Math.max(t, 0.5);
  // (a glide's copy sinks by the tile's half width across its axis while it turns: tiling3d.js)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const b of W.edges) for (let k = 0; k < b.pts.length; k += 2) { x0 = Math.min(x0, b.pts[k]); x1 = Math.max(x1, b.pts[k]); y0 = Math.min(y0, b.pts[k + 1]); y1 = Math.max(y1, b.pts[k + 1]); }
  for (const p of pairs) {
    const mo = p.motion;
    p.dip = 0;
    if (mo.kind !== 'glide') continue;
    for (const q of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) p.dip = Math.max(p.dip, Math.abs((q[0] - mo.p[0]) * -mo.u[1] + (q[1] - mo.p[1]) * mo.u[0]));
  }
  W.plan = { copies, pairs, at, layers, phases, T: total, stops: phases.slice(0, -1).map((ph) => ({ t: ph.t1 / total, label: '' })) };
  return W.plan;
}
/** Where a copy stands at s of its way (0 on its parent, 1 at rest): a function that puts the tile's point (x, y) into out. */
function placer(W, plan, c, s) {
  if (c.index === 0 || s >= 1) { const g = c.g; return (x, y, out, o) => { out[o] = g.a * x + g.b * y + g.tx; out[o + 1] = g.c * x + g.d * y + g.ty; out[o + 2] = 0; }; }
  const h = plan.copies[c.parent].g, pr = plan.pairs[c.pair], bump = Math.sin(PI * s);
  const lift = OPEN.over * W.size * (1 + OPEN.overStep * (c.index % 5)) * Math.sqrt(bump > 0 ? bump : 0);
  return (x, y, out, o) => {
    moveAt(pr.motion, s, x, y, lift, pr.dip, out, o);
    const X = out[o], Y = out[o + 1];
    out[o] = h.a * X + h.b * Y + h.tx; out[o + 1] = h.c * X + h.d * Y + h.ty;
  };
}
const progress = (c, tau) => (c.index === 0 ? 1 : tau <= c.t0 ? 0 : tau < c.t1 ? ((s) => (s > START_S ? s : 0))(ease((tau - c.t0) / (c.t1 - c.t0))) : 1);

/** The pattern of a scene, made at the first call: one mesh for all the copies (the tile keeps the mesh it is folded with). */
export function tilingOfOpen(scene) {
  if (scene.tiling) return scene.tiling;
  const W = scene.hyp.W, plan = openPlan(W), copies = plan.copies, K = copies.length;
  const own = { n: scene.n, xy: scene.M.xy, tri: scene.M.tri }, low = W.mesh(false);
  const off = new Uint32Array(K + 1);
  for (let k = 0; k < K; k++) off[k + 1] = off[k] + (k ? low.n : own.n);
  const n = off[K], m = own.tri.length + (K - 1) * low.tri.length;
  const pos = new Float32Array(3 * n), tri = new Uint32Array(m), uv = new Float32Array(2 * n);
  for (let k = 0, o = 0; k < K; k++) {
    const L = k ? low : own;
    uv.set(L.xy, 2 * off[k]);
    for (let i = 0; i < L.tri.length; i++) tri[o + i] = L.tri[i] + off[k];
    o += L.tri.length;
  }
  // the outlines: every copy's edges that are seams or mirrors; one that two copies share is drawn by the earlier of the two
  const outlines = [];
  for (const c of copies) {
    if (!c.index) continue;
    W.edges.forEach((b, i) => {
      if (b.kind === 'open') return;
      const nb = plan.at.get(spot(put(after(c.g, b.g), W.centre[0], W.centre[1])));
      outlines.push({ copy: c.index, edge: i, kind: b.kind, cls: b.cls, pts: b.pts, out: new Float32Array(3 * (b.pts.length >> 1)), shown: false, moving: false, under: false, alpha: 1, dup: nb !== undefined && nb < c.index ? nb : -1, first: c.depth === 1, state: -1 });
    });
  }
  // the points a copy is framed by: its rim's
  const hull = [];
  for (const b of W.edges) for (let i = 0, k = b.pts.length >> 1, step = Math.max(1, Math.floor(k / 12)); i < k; i += step) hull.push([b.pts[2 * i], b.pts[2 * i + 1]]);
  const T = {
    W, plan, copies, layers: plan.layers, own, low, off, n, pos, tri, uv, outlines, hull, state: new Int8Array(K).fill(-1), sOf: new Float32Array(K),
    frame: null, radius: scene.hyp.flat ? scene.hyp.flat.radius : 1, shown: 0, u: -1, size: W.size,
  };
  scene.tiling = T;
  return T;
}

/** The pattern at u (0 the tile alone, 1 every copy made): fills T.pos, the outlines and T.frame. */
export function mapTilingOpen(scene, u) {
  const T = tilingOfOpen(scene), { W, plan, copies, off, pos, state, sOf } = T, tau = clamp01(u) * plan.T, tmp = [0, 0, 0];
  if (scene.t !== 0) mapUnfoldOpen(scene, 0);
  let shown = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const fns = new Array(copies.length);
  for (let k = 0; k < copies.length; k++) {
    const c = copies[k], s = progress(c, tau), code = s <= 0 ? 0 : s >= 1 ? 2 : 1;
    sOf[k] = s;
    if (code) {
      shown++;
      const f = fns[k] = placer(W, plan, c, s);
      for (const h of T.hull) { f(h[0], h[1], tmp, 0); if (tmp[0] < x0) x0 = tmp[0]; if (tmp[0] > x1) x1 = tmp[0]; if (tmp[1] < y0) y0 = tmp[1]; if (tmp[1] > y1) y1 = tmp[1]; if (tmp[2] < z0) z0 = tmp[2]; if (tmp[2] > z1) z1 = tmp[2]; }
    }
    if (code !== 1 && state[k] === code) continue;
    state[k] = code;
    const L = k ? T.low : T.own, xy = L.xy, nv = L.n;
    let o = 3 * off[k];
    if (code === 0) { for (let v = 0; v < nv; v++, o += 3) { pos[o] = W.centre[0]; pos[o + 1] = W.centre[1]; pos[o + 2] = 0; } continue; }
    const f = fns[k];
    for (let v = 0; v < nv; v++, o += 3) f(xy[2 * v], xy[2 * v + 1], pos, o);
  }
  // the frame: the sphere about the middle of the box of what is shown
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r2 = 0;
  for (let k = 0; k < copies.length; k++) {
    if (!state[k]) continue;
    for (const h of T.hull) { fns[k](h[0], h[1], tmp, 0); r2 = Math.max(r2, (tmp[0] - cx) ** 2 + (tmp[1] - cy) ** 2 + (tmp[2] - cz) ** 2); }
  }
  T.frame = { center: [cx, cy, cz], radius: Math.sqrt(r2) || T.radius };
  for (const L of T.outlines) {
    const k = L.copy, code = state[k];
    L.shown = code > 0 && !(code === 2 && L.dup >= 0 && state[L.dup] === 2); L.moving = code === 1;
    if (!code) { L.state = 0; continue; }
    if (code === 2 && L.state === 2) continue;
    L.state = code;
    const kind = plan.pairs[copies[k].pair].motion.kind;
    L.under = code === 1 && (kind === 'reflection' || kind === 'glide');
    const f = fns[k], p = L.pts, o = L.out;
    for (let i = 0, kk = p.length >> 1; i < kk; i++) f(p[2 * i], p[2 * i + 1], o, 3 * i);
  }
  T.shown = shown; T.u = u; T.tau = tau;
  return T;
}

/** The pattern's lines (unfold-sph.js, tilingLinesSph): the copies' seams thin and gray, their mirrors in red, the tile's own bold. */
export function tilingLinesOpen(scene, u, k = 1, look = {}) {
  const T = tilingOfOpen(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink || [0.1, 0.1, 0.12];
  const seamColour = (e) => (look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);
  for (const L of T.outlines) {
    if (!L.shown || L.kind === 'mirror') continue;
    const first = L.moving && L.first, e = scene.edges[L.edge];
    lines.push({ points: L.out, color: first && e ? seamColour(e) : look.copy || COPY_RGB, width: (first ? UNFOLD_WIDTHS.copyMoving : UNFOLD_WIDTHS.copy) * thin, alpha: 1, xray: L.under ? 0 : 0.25 });
  }
  for (const L of T.outlines) if (L.shown && L.kind === 'mirror') lines.push({ points: L.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.copyMirror * thin, alpha: 1, xray: L.under ? 0 : 0.3 });
  pushBaseEdges(lines, scene, k, look, seamColour);
  return lines;
}

/** The words for what acts (tiling.js, planCaption). */
export function wordsAtOpen(scene, st) {
  if (!scene || !st || st.t > 0 || !(st.tile > 1e-4 && st.tile < 1 - 1e-4)) return '';
  const plan = openPlan(scene.hyp.W), tau = clamp01(st.tile) * plan.T, ph = plan.phases.find((p) => tau > p.t0 && tau <= p.t1);
  if (!ph) return '';
  if (ph.layer > 1) return `layer ${ph.layer} of ${plan.layers}`;
  const m = plan.pairs[ph.pair].motion;
  if (m.kind === 'rotation') {
    const order = Math.round(TAU / Math.abs(m.angle));
    return order === 2 ? 'a half-turn about the cone point 2' : `turns by ±2π/${order} about the cone point ${order}`;
  }
  if (m.kind === 'translation') return 'a slide along the strip';
  return m.kind === 'reflection' ? 'turns over its mirror, under the paper' : 'a glide: turns over its axis while it slides';
}

// ---- the eye over the pattern (unfold-sph.js, eyeOverPatternSph, over the paper) --------------------------------------------
const eyes = new WeakMap();
function eyeOverPatternOpen(scene, place, pad, frameIn) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const T = tilingOfOpen(scene), { W, plan, copies, hull } = T;
  if (scene.t !== 0) mapUnfoldOpen(scene, 0);
  const F0 = frameIn(place, scene.pos, scene.n, k), buf = new Float32Array(3 * copies.length * hull.length);
  const at = (u) => {
    const tau = clamp01(u) * plan.T;
    let m = 0;
    for (const c of copies) {
      const s = progress(c, tau);
      if (!(s > 0)) continue;
      const f = placer(W, plan, c, s);
      for (const h of hull) { f(h[0], h[1], buf, m); m += 3; }
    }
    return m;
  };
  const F1 = frameIn(place, buf, at(1) / 3, k);
  const eye = { scene, k, F0: null, dc: null, dr: 0, rho: 1, g: new Float32Array(EYE_STEPS + 1) };
  const { dr, rho, A, lg } = finalizeEyeWay(eye, F0, F1);
  eyes.set(place, eye);
  if (!(dr > 1e-9 * F0.r)) return eye;
  const { dc, g } = eye, c0 = F0.c, r0 = F0.r;
  for (let i = 1; i <= EYE_STEPS; i++) {
    const m = at(i / EYE_STEPS);
    let x = 0;
    for (let o = 0; o < m; o += 3) {
      const px = buf[o] - c0[0], py = buf[o + 1] - c0[1], pz = buf[o + 2] - c0[2], C = px * px + py * py + pz * pz - r0 * r0;
      if (C <= 0) continue;
      const B = px * dc[0] + py * dc[1] + pz * dc[2] + r0 * dr, den = B + Math.sqrt(Math.max(0, B * B - A * C)), q = den > 0 ? C / den : 1;
      if (q > x) x = q;
    }
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  return smoothEyeWay(eye);
}
export const frameOverPatternOpen = (scene, place, pad, u, frameIn) => evalEyeFrame(eyeOverPatternOpen(scene, place, pad, frameIn), place, u);
