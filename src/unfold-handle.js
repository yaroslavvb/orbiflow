// unfold-handle.js — Unfold for surfaces with handles and cross-caps: the handles cut open, the ball unfolds like a book into a
// hyperbolic tile and Poincaré disc tiling. Here is where a point of the tile is at t, the print and the scene; its cell and
// tile are unfold-handle-cell.js's, their meshes -mesh.js's, the pattern's copies -copies.js's, the way onto the page's figure
// -lead.js's. Pure: no DOM, no WebGL.

import { form, onSheet, mul, apply, inv, rotation, boost, dist, footOn } from './vendor/folding/hyperbolic/h2.js';
import { rotLine } from './vendor/folding/hyperbolic/h3.js';
import { bakeDiscs, commaDiscs, printBox } from './vendor/folding/hyperbolic/print.js';
import { hingeSchedule } from './vendor/folding/folds/hinge.js';
import { classColor, hexToRgb } from './vendor/folding/palette.js';
import { COLLAR } from './vendor/folding/hyperbolic/mesh.js';
import { smooth, smoother } from './vendor/zipper/geo/vec.js';
import { wrap, HANDLE, NF, handleWorld, bookWorld, CROSSCAP_DOUBLE_FROM, stripAt, setHandles } from './unfold-handle-cell.js';
import { PI, clamp01, toKleinInPlace, FUNNEL_FADE, bakeDiscSize, mendPoint, eachRun, settle, initHypScene } from './unfold-scene.js';
import { RINGS, sidePoints, tileMesh, foldMesh } from './unfold-handle-mesh.js';
import { firstCopies, growCopies } from './unfold-handle-copies.js';

// ---- a point of the tile, and where it is at t ---------------------------------------------------------------------------
/**
 * Everything of a point that does not depend on the time. u: the point in the cell's own frame (hyperboloid);
 * piece: 0 the cell (the back of the ball), 1 its mirror image (the front, which turns over the hinge).
 */
function recOf(W, u, piece) {
  const x = apply(W.A, u), h = W.height(u), q = apply(W.Rc, u), ch = Math.cosh(h), sh = Math.sinh(h), kk = 1 / (1 + q[2] * ch);
  const rec = {
    x0: piece ? -x[0] : x[0], x1: x[1], x2: x[2], q0: q[0], q1: q[1], q2: q[2], piece, h,
    X: q[0] * ch * kk, Y: q[1] * ch * kk, Z: (piece ? sh : -sh) * kk,           // on the closed ball
    c: -1, f: 0, sig: 0, cosS: 1, sinS: 0, dt: 0, dn: 0, dz: 0, rx: 0, ry: 0, ra: 0,
    fIdx: -1, fFar: 0, fBlend: 0, fTau: 0,
    mIdx: -1, mBlend: 0, mTau: 0,
  };
  const lim = Math.sinh(W.depth);
  for (const M of W.mouths) {
    const sd = form(u, M.n);
    if (!(sd < lim)) continue;
    const d = Math.asinh(Math.max(0, sd)), f = 1 - Math.sqrt(d / W.depth), at = stripAt(W, M, d, { x: 0, y: 0, al: 0, v: 0 });
    const ca = Math.cos(at.al), sa = Math.sin(at.al), ex = rec.X - at.x, ey = rec.Y - at.y;
    rec.c = M.index; rec.f = f; rec.sig = clamp01(dist(M.Pin, footOn(M.n, u)) / M.len);
    rec.cosS = Math.cos(PI * rec.sig); rec.sinS = Math.sin(PI * rec.sig);                       // (where round the tube it lies)
    rec.dt = ex * ca + ey * sa; rec.dn = M.sN * (-ex * sa + ey * ca); rec.dz = rec.Z;
    // (what the table's straight steps leave of the strip's own line: given back as the handle goes in)
    const s = f * NF, i = Math.min(NF - 1, Math.floor(s)), w = s - i;
    rec.rx = at.x - (M.c0x[i] + w * (M.c0x[i + 1] - M.c0x[i])); rec.ry = at.y - (M.c0y[i] + w * (M.c0y[i + 1] - M.c0y[i]));
    rec.ra = wrap(at.al - (M.a0[i] + w * (M.a0[i + 1] - M.a0[i])));
    break;
  }
  if (rec.c < 0 && W.funnels.length) {
    let bestF = null, bestV = Infinity;
    for (const F of W.funnels) { const v = form(u, F.n); if (v < bestV) { bestV = v; bestF = F; } }
    if (bestF && (bestV < -1e-7 || bestV < Math.sinh(W.fDepth))) {
      const p = footOn(bestF.n, u), da = dist(bestF.va, p), db = dist(bestF.vb, p);
      rec.fIdx = bestF.index;
      rec.fTau = da <= bestF.len && db <= bestF.len ? da / bestF.len : da < db ? 0 : 1;
      if (bestV < -1e-7) rec.fFar = clamp01(Math.asinh(-bestV) / COLLAR);
      else rec.fBlend = smooth(1 - Math.asinh(Math.max(0, bestV)) / W.fDepth);
    }
  }
  if (rec.c < 0 && rec.fIdx < 0 && W.mirrors.length) {
    let bestM = null, bestPart = null, bestV = Infinity;
    for (const M of W.mirrors) for (const pt of M.parts) {
      const v = form(u, pt.n);
      if (v < bestV) { bestV = v; bestM = M; bestPart = pt; }
    }
    if (bestM && bestV < Math.sinh(W.mDepth)) {
      const p = footOn(bestPart.n, u), da = dist(bestPart.va, p), db = dist(bestPart.vb, p);
      const localTau = da <= bestPart.len && db <= bestPart.len ? da / bestPart.len : da < db ? 0 : 1;
      rec.mIdx = bestM.index;
      rec.mTau = bestPart.s0 + (bestPart.s1 - bestPart.s0) * localTau;
      rec.mBlend = smooth(1 - Math.asinh(Math.max(0, bestV)) / W.mDepth);
    }
  }
  return rec;
}
/** The state of the fold at t: which leg, and the numbers of it. */
function stateAt(W, t, st) {
  t = clamp01(t);
  const book = HANDLE.book;
  st.t = t;
  if (t >= book) {
    st.leg = 1; st.e = smoother((t - book) / (1 - book)); st.theta = PI; st.beta = 1;
    setHandles(W, st.e);
    return st;
  }
  st.leg = 0; st.e = 0;
  hingeSchedule(t / book, st.sch);
  st.theta = st.sch[0]; st.beta = st.sch[1];
  // the eye of the ball model: over the hinge's middle for the flat tile, over the ball's middle when it is shut
  const s = (W.rho * (1 - Math.cos(st.theta))) / 2, c = Math.cosh(s), h = Math.sinh(s);
  // V = the slide along x (a 4 x 4 of space, rows x y z w), and V · the turn about the hinge
  const V = st.V, R = st.R, T = st.T;
  V[0] = c; V[1] = 0; V[2] = 0; V[3] = h; V[4] = 0; V[5] = 1; V[6] = 0; V[7] = 0; V[8] = 0; V[9] = 0; V[10] = 1; V[11] = 0; V[12] = h; V[13] = 0; V[14] = 0; V[15] = c;
  rotLine([1, 0, 0], st.theta, R);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) T[4 * i + j] = V[4 * i] * R[j] + V[4 * i + 1] * R[4 + j] + V[4 * i + 2] * R[8 + j] + V[4 * i + 3] * R[12 + j];
  return st;
}
const newState = () => ({ t: -1, leg: 0, e: 0, theta: 0, beta: 0, sch: [0, 0], V: new Array(16).fill(0), R: new Array(16).fill(0), T: new Array(16).fill(0) });
/** Where the point `rec` is in the state `st`: the Poincaré ball's point, into out at o. */
function put(W, rec, st, out, o) {
  if (st.leg === 1) {
    if (rec.c < 0 || !(st.e > 0)) { out[o] = rec.X; out[o + 1] = rec.Y; out[o + 2] = rec.Z; return; }
    const M = W.mouths[rec.c], e = st.e, s0 = rec.f * NF, i = Math.min(NF - 1, Math.floor(s0)), w = s0 - i;
    const cx = M.Cx[i] + w * (M.Cx[i + 1] - M.Cx[i]) + (1 - e) * rec.rx, cy = M.Cy[i] + w * (M.Cy[i + 1] - M.Cy[i]) + (1 - e) * rec.ry;
    // (the section's own heading: the strip's at the mouth, the middle line's from where the tube is round)
    const rise = smooth(rec.f / HANDLE.round0), a0 = M.a0[i] + w * (M.a0[i + 1] - M.a0[i]) + rec.ra;
    const a = a0 + rise * (M.al[i] + w * (M.al[i + 1] - M.al[i]) + (1 - e) * rec.ra - a0), ca = Math.cos(a), sa = Math.sin(a);
    const s = smooth(e / HANDLE.open) * rise, { cosS, sinS } = rec;
    if (M.type === 'cross') {
      const pinch = smooth((e - 0.15) / 0.85);
      const uCap = rec.f > HANDLE.round0 ? (rec.f - HANDLE.round0) / (1 - HANDLE.round0) : 0, tCap = 1 - uCap;
      const prof = 1 - 2 * Math.pow(Math.abs(sinS), 3.2);
      const { thB, R_cap, H_cap, k_cap } = M.cross;
      const phi = thB * Math.pow(tCap, 0.72), g = Math.pow(Math.max(0, 1 - tCap * tCap), 1.45);
      const puff = Math.sin(PI * tCap) * 0.24 * M.r * (0.5 + 0.5 * prof);
      const rad = (1 - pinch) * M.r + pinch * (R_cap * Math.sin(phi) + puff);
      const axial = pinch * (R_cap * (Math.cos(phi) - Math.cos(thB)) + g * (H_cap + k_cap * prof));
      const at = (1 - s) * rec.dt + s * axial, an = (1 - s) * rec.dn - s * rad * cosS, az = (1 - s) * rec.dz + s * (rec.piece ? 1 : -1) * rad * sinS;
      out[o] = cx + at * ca - M.sN * an * sa; out[o + 1] = cy + at * sa + M.sN * an * ca; out[o + 2] = az;
      return;
    }
    const at = (1 - s) * rec.dt, an = (1 - s) * rec.dn - s * (M.r * cosS + M.inward), az = (1 - s) * rec.dz + s * (rec.piece ? 1 : -1) * M.r * sinS;
    out[o] = cx + at * ca - M.sN * an * sa; out[o + 1] = cy + at * sa + M.sN * an * ca; out[o + 2] = az;
    return;
  }
  const m = rec.piece ? st.T : st.V, bh = st.beta * rec.h, ch = bh ? Math.cosh(bh) : 1, sh = bh ? Math.sinh(bh) : 0;
  const a = rec.x0 * ch, b = rec.x1 * ch, c = -sh, d = rec.x2 * ch;
  const X = m[0] * a + m[1] * b + m[2] * c + m[3] * d, Y = m[4] * a + m[5] * b + m[6] * c + m[7] * d;
  const Z = m[8] * a + m[9] * b + m[10] * c + m[11] * d, Wd = m[12] * a + m[13] * b + m[14] * c + m[15] * d, kk = 1 / (1 + Wd);
  out[o] = X * kk; out[o + 1] = Y * kk; out[o + 2] = Z * kk;
}

/**
 * The fold of any points of the sheet: U their places in the cell's own frame, piece the leaf each is on. -> (t, out), which
 * puts them into out where they are at t. (A drawing with a mesh of its own folds by it: double-mesh.js.)
 */
export function foldPoints(W, U, piece) {
  const recs = Array.from(piece, (p, v) => recOf(W, [U[3 * v], U[3 * v + 1], U[3 * v + 2]], p)), st = newState();
  return (t, out) => {
    stateAt(W, t, st);
    for (let v = 0; v < recs.length; v++) put(W, recs[v], st, out, 3 * v);
    return out;
  };
}

// ---- the print -------------------------------------------------------------------------------------------------------
/** The disc of the Poincaré picture of the hyperbolic disc about c of the radius R: [x, y, r]. */
function roundOf(c, R) {
  const w = c[2] > 1 ? c[2] : 1, dc = Math.acosh(w), a = Math.tanh((dc - R) / 2), b = Math.tanh((dc + R) / 2), l = Math.hypot(c[0], c[1]);
  const m = (a + b) / 2;
  return l > 1e-300 ? [(c[0] / l) * m, (c[1] / l) * m, (b - a) / 2] : [0, 0, (b - a) / 2];
}
/**
 * A comma about the point `at` of the tile, as large as fits the disc of the radius `room` about it and no larger
 * than `most` (its head's radius), turned by `turn`: its discs [{ c, R }].
 */
function commaIn(at, room, most, turn, e) {
  const make = (sigma) => {
    const ds = commaDiscs({ x: 0, y: 0, turn: 0, sigma, e, stout: 0, tip: 0 }, 96), s = [0, 0, 0];
    for (const d of ds) { s[0] += d.c[0]; s[1] += d.c[1]; s[2] += d.c[2]; }
    const m = onSheet(s);
    let far = 0;
    for (const d of ds) far = Math.max(far, dist(m, d.c) + d.R);
    return { ds, m, far };
  };
  let lo = 0, hi = most, C = make(hi);
  if (C.far > room) {
    for (let it = 0; it < 22; it++) { const mid = (lo + hi) / 2; C = make(mid); if (C.far > room) hi = mid; else lo = mid; }
    C = make(lo);
  }
  const G = mul(boost(at), mul(rotation(turn), inv(boost(C.m))));
  return C.ds.map((d) => ({ c: onSheet(apply(G, d.c)), R: d.R }));
}
/**
 * The print of the tile as the renderer's shape print (print.js, bakePrint): one comma on each half of the tile,
 * each wholly inside its half, so the copies of the tile carry the whole pattern and nothing of a comma is cut.
 */
function bakePrintOf(W, size, hold = null) {
  const { D, rho, depth } = W, box = printBox(D, 0.09, hold);
  const room = Math.max(0.05 * rho, 0.84 * (rho - 0.6 * depth));
  const marks = [
    ...commaIn([Math.sinh(rho), 0, Math.cosh(rho)], room, 0.4 * rho, 0.9, 0.75),
    ...commaIn([-Math.sinh(rho), 0, Math.cosh(rho)], 0.62 * room, 0.26 * rho, 3.6, 0.3),
  ];
  const discs = new Float64Array(3 * marks.length);
  marks.forEach((d, i) => { const r = roundOf(d.c, d.R); discs[3 * i] = r[0]; discs[3 * i + 1] = r[1]; discs[3 * i + 2] = r[2]; });
  return { ...bakeDiscs(discs, box, size), marks };
}

// ---- the scene -------------------------------------------------------------------------------------------------------
export const ringsFor = (k) => Math.max(RINGS.least, Math.min(RINGS.most, Math.round(RINGS.per / Math.sqrt(k))));

export function buildUnfoldHandle(key, opts = {}) {
  const W = handleWorld(key);
  return W ? buildBookScene(W, key, opts) : null;
}

export function buildUnfoldBook(key, opts = {}) {
  const W = bookWorld(key);
  return W ? buildBookScene(W, key, opts) : null;
}

function buildBookScene(W, key, { bare = false, chart = 'disc', fine = 1, rings = 0, rows = 0 } = {}) {
  const hypChart = chart === 'klein' ? 'klein' : 'disc';
  const xyOf = (x, y) => { if (hypChart !== 'klein') return [x, y]; const k = 2 / (1 + x * x + y * y); return [x * k, y * k]; };
  const { D, O, cell } = W, k = cell.k;
  // (fine: how much finer than for Unfold, whose sheet is made anew at every step. The rows are the ones along a handle's tube. rings, rows: or just so many)
  const mesh = foldMesh(W, rings || Math.round(ringsFor(k) * Math.sqrt(fine)), rows || Math.round(RINGS.rows * fine)), n = mesh.n;
  // (a point of the second leaf is its twin on the first, mirrored)
  const recs = new Array(n);
  mesh.twin.forEach((w, v) => {
    const r = recs[v] = recOf(W, [mesh.U[3 * v], mesh.U[3 * v + 1], mesh.U[3 * v + 2]], 0);
    if (w !== v) recs[w] = { ...r, x0: -r.x0, Z: -r.Z, dz: r.c < 0 ? 0 : -r.Z, piece: 1 };
  });
  const seamOf = new Map();
  const edges = mesh.boundary.map((b) => {
    const m = b.piece.length, rs = new Array(m), open = b.kind === 'open', mirror = b.kind === 'mirror', seam = mirror || open ? -1 : b.hue;
    const E = D.edges[b.edge], onSeamLine = W.cell.hasIdeal && (E.type === 'outer' || E.type === 'inner'), nSide = onSeamLine ? W.cell.normals[E.side] : null;
    for (let i = 0; i < m; i++) {
      let u = [b.U[3 * i], b.U[3 * i + 1], b.U[3 * i + 2]];
      if (nSide) u = footOn(nSide, u);
      const r = recOf(W, u, b.piece[i]);
      if (mirror) r.onMirror = true;
      rs[i] = r;
    }
    seamOf.set(b.edge, seam);
    return { edge: b.edge, mirror, open, waist: open, color: seam >= 0 ? hexToRgb(classColor(seam)) : null, seam, X: b.X, cells: b.piece, recs: rs, out: new Float32Array(3 * m) };
  });
  const hp = sidePoints(W, cell.hinge, 16), creases = [{ X: null, cell: 1, recs: hp.map((u) => recOf(W, u, 1)), out: new Float32Array(3 * hp.length) }];
  // the cones, then the mirrors' corners: each at its corner of the cell, on both pieces unless the hinge runs to it
  const cones = [], mark = (i, order, cls, onMirror) => {
    const ideal = order === Infinity, onH = i === cell.hinge || i === (cell.hinge + 1) % k;
    for (const piece of (onH ? [0] : [0, 1])) {
      const rec = recOf(W, cell.verts[i], piece);
      cones.push({ q: [rec.x0, rec.x1, rec.x2], cell: piece, h: 0, rec, order, onMirror, label: (onMirror ? '∗' : '') + (ideal ? '∞' : order), cls, p: [0, 0, 0], ideal });
    }
  };
  W.sides.forEach((s, i) => { if (s.cone >= 0) mark(i, s.start, s.cone, false); });
  let corner = W.parts.cones.length;
  W.sides.forEach((s, i) => { if (s.cornerOrder) mark(i, s.cornerOrder, corner++, true); });
  let print = null;
  if (!bare) {
    try { print = bakePrintOf(W, bakeDiscSize(D), mesh.fade ? mesh.uv : null); } catch { print = null; }
  }
  const c = W.crosses.length;
  const axes = W.crosses.map(() => new Float32Array(3 * 9));
  const doubleLine = c ? (t) => {
    const st = newState();
    stateAt(W, t, st);
    return doubleLines(W, st, axes);
  } : null;
  const book = HANDLE.book, stops = [{ t: 0, label: 'flat' }, { t: book, label: c && !W.units.length ? 'cuts open' : 'handles cut' }, { t: 1, label: 'closed' }];
  const scene = {
    id: key,
    group: { id: key, fold: W.units.length ? 'handle' : 'crosscap', shape: W.shape, ...(c ? { crosscap: true } : {}) },
    domain: D,
    fold: { still: false, stops, duration: HANDLE.seconds, creaseAlpha: (t) => 1 - smooth((clamp01(t) / book - 0.45) / 0.55), ...(doubleLine ? { doubleLine } : {}) },
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece, ...(mesh.fade ? { fade: mesh.fade } : {}) }, n, size: 1, print, printU: print, seamOf,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops, duration: HANDLE.seconds,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    fade: mesh.fade ? { mode: 3, p: [0, 0, 0], q: [0, 0, 0], k: [0, 1, FUNNEL_FADE] } : null,
    standTurn: PI / 2,
    anchors: [
      ...W.units.map((u) => ({ kind: 'handle', xy: xyOf(u.apex[0], u.apex[1]) })),
      ...W.crosses.map((m) => ({ kind: 'cross', xy: xyOf(m.p1x[NF], m.p1y[NF]) })),
    ],
    hyp: {
      chart: hypChart,
      O, D, mesh, flat: null, fold: null, funnels: W.funnels.length > 0,
      handle: { W, recs, state: newState(), axes },
      map: mapUnfoldHandle,
      limits: { grow: () => growCopies(W), ...firstCopies(D) },
      meshOf: (density) => tileMesh(W, Math.max(1, Math.round(density)), Math.max(4, 2 * Math.round(density))),
    },
  };
  return bare ? scene : initHypScene(scene, mapUnfoldHandle);
}

function doubleLines(W, state, axes) {
  if (state.leg !== 1 || !axes.length) return [];
  const pinch = smooth((state.e - 0.15) / 0.85);
  if (!(pinch > CROSSCAP_DOUBLE_FROM)) return [];
  const share = pinch >= 1 ? 1 : pinch * smooth((pinch - CROSSCAP_DOUBLE_FROM) / (1 - CROSSCAP_DOUBLE_FROM));
  const out = [];
  for (let j = 0; j < W.crosses.length; j++) {
    const M = W.crosses[j], arr = axes[j], { axMin, axMax, dir } = M.cross;
    const d0 = axMax - share * (axMax - axMin), cx = M.Cx[NF], cy = M.Cy[NF];
    for (let i = 0; i < 9; i++) {
      const d = d0 + (axMax - d0) * (i / 8);
      arr[3 * i] = cx + d * dir[0]; arr[3 * i + 1] = cy + d * dir[1]; arr[3 * i + 2] = 0;
    }
    out.push(arr);
  }
  return out;
}

export function mapUnfoldHandle(scene, t) {
  t = clamp01(t);
  const { W, recs, state, axes } = scene.hyp.handle, { pos, n } = scene;
  stateAt(W, t, state);
  let bad = 0;
  for (let v = 0; v < n; v++) put(W, recs[v], state, pos, 3 * v);
  const place = (rec, arr, o) => { put(W, rec, state, arr, o); bad += mendPoint(arr, o); };
  for (const e of scene.edges) for (let i = 0; i < e.recs.length; i++) place(e.recs[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0; i < c.recs.length; i++) place(c.recs[i], c.out, 3 * i);
  for (const c of scene.cones) place(c.rec, c.p, 0);
  scene.axis = doubleLines(W, state, axes);
  if (scene.hyp.chart === 'klein') eachRun(scene, toKleinInPlace);
  return settle(scene, t, bad);
}
