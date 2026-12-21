// Local copy of engine-sample/pattern-ext.js with `outline: false`, `center`, `dots`, and `setView(v, { moving })`.
// pattern.js — the pattern pane of the Symmetries tab: a 2D canvas that draws one repeating pattern in the geometry
// it lives in, and lets you slide it about by the motions of that geometry.
//
//   hyperbolic plane  the Poincare disc (angles true, straight lines drawn as arcs square to the rim); a drag slides
//                     the pattern along a hyperbolic line, so every tile can be brought to the middle
//
// Orbiflow hands it hyperbolic tiles only, never outlined, with a print of its own (src/page-pane.js). What no page of
// Orbiflow could reach was taken out on Sun 13 Dec 2026 (the refactor's take-outs, pt-13a): the sphere's and the
// plane's branches, the outlined tile with its glued edges and their note, the trace, the auto-play and timing API,
// the read-back of pixels, and the pane's own fall-back prints.
//
// What is drawn, tile by tile:
//   the tile itself     one tone for every tile. Until Tue 17 Nov 2026 a mirror-image tile was sand and a copy teal;
//                       Chaim Goodman-Strauss's note on the page that day: "*pqr's show two colors, and break the
//                       symmetry, to be pqr!". He is right: a reflection then swapped the two tones, so what was
//                       drawn under *632 had only the symmetries of 632. The picture has to have the signature's
//                       symmetry and no less, so nothing may tell a tile from its mirror image but the print
//   the print           the model's own design on every tile, in a darker tone; in a mirror-image tile it is the
//                       mirror image
//   red lines           mirrors (one colour of the book's signature: what reflects)        dashed: a glide's axis
//   blue / red marks    gyration points (blue) and the points where mirrors cross (red): a lens for order 2, then
//                       a triangle, a square, a pentagon ... as crystallographers draw them
// One tile is the one the surface in the other pane is folded from (base). When the view has carried it out of sight
// (toward the disc's rim), it goes to the tile nearest the middle of the view: his note, "dragging the fd away to
// infinity, it could snap back". Any tile is as good a fundamental domain as another.
//
//   const P = createPattern(canvas, opts);
//   P.set({ D, A, design })             a new pattern (the view starts over); P.set(null): none, the pane is cleared
//   P.resetView()   P.draw()   P.state()   for the tests
//
// For a page whose tile moves under a knob (the twist pages, Nov 2026); all of it off unless asked for:
//   P.set(model, { keepView, moving })  the view and the chosen character stay; moving: draw as during a drag
//   model.design(D)                     the print
//   model.lines = [{ a, b, color, width, dash, alpha }]   lines in the tile's coordinates, on every tile
//   model.marks = [class id, ...]       corner classes brought out together
//   model.bare = true                   nothing of the group is marked: no mirror's line, no glide's axis, no mark at
//                                       a gyration point or where mirrors cross. The tiles, the print and the caller's
//                                       own lines are drawn as ever (the Fenchel-Nielsen page's key for the marks, Dec 2026)
//   model.area                          the area the pane's scale is set by, in place of the tile's own

import { apply, det, I3 } from '../sym/geom.js';
import { PRINT_FRONT, hexToRgb } from '../folding/palette.js';
import { psuI, psuNorm, psuInv, psuMul, psuApplyDisc, psuToSO21, so21ToPSU, discDist } from '../psu.js';
import { createHyperbolicGL, getLastGlInitError, buildKleinNorms, hScaleOf, markScaleOf } from './pattern-gl.js';
import {
  isIdealPt, toDiscAny, pointTowardIdeal, footOnAny, domainAreaH,
  parabolicJumpDisc, maxCuspDepthDisc,
} from './ideal.js';
import { createMotionPacer, parseMotionConfig, genLog, genIsZero, psuMaxTravel } from './motion-60hz.js';

const TAU = 2 * Math.PI;
export const BLUE = [0, 0.447, 0.698], RED = [0.835, 0.369, 0];

/** Center-anchored wheel pan transform: immune to off-center hyperbolic/spherical curvature. */
export function wheelPanTransform(G, R, dx, dy) {
  const u = -dx / R, v = dy / R, d2 = u * u + v * v;
  const d = Math.min(12, 2 * Math.sqrt(d2));
  if (d < 1e-12) return I3.slice();
  const to = G.polar(d, Math.atan2(v, u));
  return G.translate(G.origin, to);
}

function psuBoostVec(vx, vy) {
  const d = Math.hypot(vx, vy);
  if (!(d > 1e-12)) return psuI();
  const ch = Math.cosh(0.5 * d), sh = Math.sinh(0.5 * d);
  return [ch, 0, sh * (vx / d), sh * (vy / d), 0];
}

/**
 * Emit a smooth closed centripetal Catmull-Rom spline (alpha = 0.5) as cubic Bezier segments
 * on `path` for deduplicated screen-space vertices `(xs[0..count-1], ys[0..count-1])`,
 * preserving sharp corners (turn angle > 60 deg, e.g. comma tail tips).
 */
export function smoothClosedPath(path, xs, ys, count, buf = null) {
  if (count <= 0) return;
  if (count < 3 || typeof path.bezierCurveTo !== 'function') {
    path.moveTo(xs[0], ys[0]);
    for (let i = 1; i < count; i++) path.lineTo(xs[i], ys[i]);
    if (count >= 2 && typeof path.closePath === 'function') path.closePath();
    return;
  }
  const b = buf && buf.cap >= count ? buf : {
    dx: new Float64Array(count),
    dy: new Float64Array(count),
    len: new Float64Array(count),
    rt: new Float64Array(count),
    tx: new Float64Array(count),
    ty: new Float64Array(count),
    sharp: new Uint8Array(count),
  };
  const { dx, dy, len, rt, tx, ty, sharp } = b;
  for (let i = 0; i < count; i++) {
    const j = i + 1 === count ? 0 : i + 1;
    const vx = xs[j] - xs[i], vy = ys[j] - ys[i];
    const l = Math.hypot(vx, vy) || 1e-9;
    dx[i] = vx; dy[i] = vy; len[i] = l; rt[i] = Math.sqrt(l);
  }
  for (let i = 0; i < count; i++) {
    const p = i === 0 ? count - 1 : i - 1;
    const cosTurn = (dx[p] * dx[i] + dy[p] * dy[i]) / (len[p] * len[i]);
    if (cosTurn < 0.5) { sharp[i] = 1; continue; }
    sharp[i] = 0;
    const dp = rt[p], di = rt[i], s = dp + di || 1e-9;
    const w1 = di / (dp * s), w2 = dp / (di * s);
    tx[i] = w1 * dx[p] + w2 * dx[i];
    ty[i] = w1 * dy[p] + w2 * dy[i];
  }
  path.moveTo(xs[0], ys[0]);
  for (let i = 0; i < count; i++) {
    const j = i + 1 === count ? 0 : i + 1;
    if (sharp[i] && sharp[j]) { path.lineTo(xs[j], ys[j]); continue; }
    const d3 = rt[i] / 3;
    let c1x, c1y, c2x, c2y;
    if (sharp[i]) {
      c2x = xs[j] - d3 * tx[j]; c2y = ys[j] - d3 * ty[j];
      c1x = (xs[i] + 2 * xs[j]) / 3 - d3 * tx[j]; c1y = (ys[i] + 2 * ys[j]) / 3 - d3 * ty[j];
    } else if (sharp[j]) {
      c1x = xs[i] + d3 * tx[i]; c1y = ys[i] + d3 * ty[i];
      c2x = (xs[j] + 2 * xs[i]) / 3 + d3 * tx[i]; c2y = (ys[j] + 2 * ys[i]) / 3 + d3 * ty[i];
    } else {
      c1x = xs[i] + d3 * tx[i]; c1y = ys[i] + d3 * ty[i];
      c2x = xs[j] - d3 * tx[j]; c2y = ys[j] - d3 * ty[j];
    }
    path.bezierCurveTo(c1x, c1y, c2x, c2y, xs[j], ys[j]);
  }
  path.closePath();
}
const DARK = [0.08, 0.09, 0.12];
// the paper of The Folding's prints: teal, a light tone for the tile and a dark one for what is printed on it
const FRONT = hexToRgb(PRINT_FRONT[0]), FRONT_INK = hexToRgb(PRINT_FRONT[1]);
const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

const hypLerp = (G, a, b, u) => {
  const d = G.dist(a, b);
  if (d < 1e-3) return G.norm([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]);
  const e2 = Math.exp(-2 * d), invDen = 1 / (1 - e2);
  const wa = (Math.exp(-u * d) - Math.exp((u - 2) * d)) * invDen;
  const wb = (Math.exp(-(1 - u) * d) - Math.exp(-(1 + u) * d)) * invDen;
  return G.norm([wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]]);
};

const clampDisc = (w) => {
  const r = Math.hypot(w[0], w[1]);
  return r >= 1 - 1e-12 ? [(w[0] * (1 - 1e-12)) / r, (w[1] * (1 - 1e-12)) / r] : w;
};
// (not pattern-gl.js's discToKlein: that one sums 1 + w0^2 + w1^2 in another order, and differs in the last bit at
// about one point of the disc in seven)
const discToKlein = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], s = 1 / (1 + r2); return [2 * w[0] * s, 2 * w[1] * s, 1]; };
const kleinToDisc = (k) => { const r2 = k[0] * k[0] + k[1] * k[1], s = 1 / (1 + Math.sqrt(Math.max(1e-15, 1 - r2))); return [k[0] * s, k[1] * s]; };

/** Exact Cyrus-Beck geodesic ray-marcher in Klein disc + PSU(1,1) x Z2 returning tile g containing `targetDisc`. */
export function locateTilePSU(D, A, targetDisc, maxSteps = 400) {
  if (!D.n) return { g: psuI(), inside: true, steps: 0 };
  const target = clampDisc(targetDisc);
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const norms = buildKleinNorms(D);
  const atD = [D.at[0] / (1 + D.at[2]), D.at[1] / (1 + D.at[2])];
  let gAcc = psuI(), pD = atD, lastEdge = -1, zeroRun = 0;
  let bestG = gAcc, bestDist = discDist(target, atD);

  for (let step = 0; step < maxSteps; step++) {
    const qD = clampDisc(psuApplyDisc(psuInv(gAcc), target));
    const qDist = discDist(qD, atD);
    if (qDist < bestDist) { bestDist = qDist; bestG = gAcc; }
    const qK = discToKlein(qD);
    let minSq = Infinity;
    const sqs = new Array(D.n);
    for (let i = 0; i < D.n; i++) {
      const N = norms[i], s = N[0] * qK[0] + N[1] * qK[1] + N[2] * qK[2];
      sqs[i] = s;
      if (s < minSq) minSq = s;
    }
    if (minSq >= -1e-11) return { g: gAcc, inside: true, steps: step };
    if (A.ideals && A.ideals.length) {
      const jmp = parabolicJumpDisc(A.ideals, qD);
      if (jmp) {
        gAcc = psuMul(gAcc, jmp.gJump);
        pD = atD;
        lastEdge = -1;
        zeroRun = 0;
        continue;
      }
    }

    const pK = discToKlein(pD);
    let bestEdge = -1, bestT = Infinity;
    for (let i = 0; i < D.n; i++) {
      if (i === lastEdge) continue;
      const sq = sqs[i];
      if (sq >= -1e-14) continue;
      const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
      const t = sp / (sp - sq);
      if (t < bestT) { bestT = t; bestEdge = i; }
    }
    if (bestEdge < 0) {
      for (let i = 0; i < D.n; i++) {
        const sq = sqs[i];
        if (sq >= -1e-14) continue;
        const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
        const t = sp / (sp - sq);
        if (t < bestT) { bestT = t; bestEdge = i; }
      }
      if (bestEdge < 0) return { g: bestG, inside: false, steps: step };
    }
    if (bestT < 1e-9) {
      zeroRun++;
      if (zeroRun > 12) {
        pD = [pD[0] + 1e-5 * (atD[0] - pD[0]), pD[1] + 1e-5 * (atD[1] - pD[1])];
        zeroRun = 0; lastEdge = -1;
        continue;
      }
    } else zeroRun = 0;

    const wK = [pK[0] + bestT * (qK[0] - pK[0]), pK[1] + bestT * (qK[1] - pK[1]), 1];
    const stepG = maps2[bestEdge];
    gAcc = psuMul(gAcc, stepG);
    pD = clampDisc(psuApplyDisc(psuInv(stepG), kleinToDisc(wK)));
    const e = D.edges[bestEdge];
    lastEdge = e.mirror ? bestEdge : e.to;
  }
  return { g: bestG, inside: false, steps: maxSteps };
}

/** Exact PSU(1,1) x Z2 hyperbolic tile enumerator centered at `focus` (in Poincare disc). */
export function tilesPSU(D, A, { focus = [0, 0], radius = 5.6, max = 4200, ms = 1500, extraSamples = null } = {}) {
  const G = D.G, n = D.n;
  if (!n) return [{ g: psuI(), M: I3.slice(), flip: false, d: 0 }];
  const [fx, fy] = clampDisc(focus);
  const focusTo0 = psuNorm([1, 0, -fx, -fy, 0]);
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  const atD = toDisc(D.at);
  const samplesD = [atD];
  for (let i = 0; i < n; i++) {
    if (!(D.ideal && D.ideal[i]) && !isIdealPt(D.verts[i])) samplesD.push(toDisc(D.verts[i]));
  }
  for (let i = 0; i < n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % n];
    const aInf = (D.ideal && D.ideal[i]) || isIdealPt(a);
    const bInf = (D.ideal && D.ideal[(i + 1) % n]) || isIdealPt(b);
    if (!aInf && !bInf) {
      const len = G.dist(a, b);
      if (len > 2.0) {
        const k = Math.ceil(len / 2.0);
        for (let s = 1; s < k; s++) samplesD.push(toDisc(hypLerp(G, a, b, s / k)));
      }
    } else if (!aInf && bInf) {
      for (const d of [1.5, 3.0, 4.5]) samplesD.push(toDisc(pointTowardIdeal(a, b, d)));
    } else if (aInf && !bInf) {
      for (const d of [1.5, 3.0, 4.5]) samplesD.push(toDisc(pointTowardIdeal(b, a, d)));
    } else {
      const f = footOnAny(D.at, a, b);
      samplesD.push(toDisc(f));
      for (const d of [1.5, 3.0, 4.5]) {
        samplesD.push(toDisc(pointTowardIdeal(f, a, d)));
        samplesD.push(toDisc(pointTowardIdeal(f, b, d)));
      }
    }
  }
  if (extraSamples && extraSamples.length) {
    for (let i = 0; i < extraSamples.length; i++) samplesD.push(toDisc(extraSamples[i]));
  }
  const ns = samplesD.length, sX = new Float64Array(ns), sY = new Float64Array(ns);
  for (let i = 0; i < ns; i++) { sX[i] = samplesD[i][0]; sY[i] = samplesD[i][1]; }
  const tMax = Math.tanh(radius / 2), maxR2 = Math.min(1 - 1e-15, tMax * tMax);
  const tau = Math.max(1e-7, 1e-3 * Math.min(1, D.clear || 1));
  const grid = new Map();
  const cells = (w, flip) => {
    const out = [], tag = flip ? 'f' : 'd';
    const r = Math.hypot(w[0], w[1]), d = 2 * Math.atanh(Math.min(1 - 1e-15, r)), th = Math.atan2(w[1], w[0]);
    const e = 3 * tau + 1e-6;
    for (let id = Math.floor((d - e) * 16); id <= Math.floor((d + e) * 16); id++) {
      if (id < 0) continue;
      const N = Math.max(1, Math.min(1 << 20, Math.round(16 * Math.sinh((id + 0.5) / 16)))), k = N / TAU, et = e / Math.max(0.05, Math.sinh(d));
      const lo = Math.floor((th - et) * k), hi = Math.min(lo + N - 1, Math.floor((th + et) * k));
      for (let it = lo; it <= hi; it++) out.push(tag + id + ':' + (((it % N) + N) % N));
    }
    return out;
  };
  const cellKey = (w, flip) => {
    const r = Math.hypot(w[0], w[1]), d = 2 * Math.atanh(Math.min(1 - 1e-15, r)), th = Math.atan2(w[1], w[0]);
    const id = Math.max(0, Math.floor(d * 16));
    const N = Math.max(1, Math.min(1 << 20, Math.round(16 * Math.sinh((id + 0.5) / 16)))), k = N / TAU;
    const it = Math.floor(th * k);
    return (flip ? 'f' : 'd') + id + ':' + (((it % N) + N) % N);
  };
  const known = (w, flip) => {
    const list = grid.get(cellKey(w, flip));
    if (list) for (const q of list) if (discDist(w, q) < tau) return true;
    return false;
  };
  const put = (w, flip) => { for (const key of cells(w, flip)) { const l = grid.get(key); if (l) l.push(w); else grid.set(key, [w]); } };
  const minR2Of = (gRel) => {
    const ar = gRel[0], ai = gRel[1], br = gRel[2], bi = gRel[3], flip = gRel[4];
    let bestR2 = Infinity;
    for (let i = 0; i < ns; i++) {
      const u = sX[i], v = flip ? -sY[i] : sY[i];
      const nr = ar * u - ai * v + br, ni = ar * v + ai * u + bi;
      const dr = br * u + bi * v + ar, di = br * v - bi * u - ai;
      const r2 = (nr * nr + ni * ni) / (dr * dr + di * di);
      if (r2 < bestR2) bestR2 = r2;
    }
    return bestR2;
  };
  const distFromR2 = (r2) => 2 * Math.atanh(Math.sqrt(Math.min(1 - 1e-15, r2)));
  const heap = [];
  const push = (t) => { heap.push(t); for (let i = heap.length - 1; i > 0;) { const up = (i - 1) >> 1; if (heap[up].d <= heap[i].d) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].d < heap[m].d) m = l; if (r < heap.length && heap[r].d < heap[m].d) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };

  const out = [], t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const g0 = locateTilePSU(D, A, [fx, fy]).g;
  const gRel0 = psuMul(focusTo0, g0);
  put(psuApplyDisc(gRel0, atD), !!g0[4]);
  push({ g: g0, gRel: gRel0, flip: !!g0[4], d: distFromR2(minR2Of(gRel0)) });
  while (heap.length && out.length < max) {
    const t = pop();
    out.push({ g: t.g, M: psuToSO21(t.g), flip: t.flip, d: t.d });
    if ((out.length & 63) === 0 && typeof performance !== 'undefined' && performance.now() - t0 > ms) break;
    for (let i = 0; i < n; i++) {
      const gRel = psuMul(t.gRel, maps2[i]);
      const r2 = minR2Of(gRel);
      if (!(r2 <= maxR2)) continue;
      const g = psuMul(t.g, maps2[i]), flip = !!g[4];
      const w = psuApplyDisc(gRel, atD);
      if (known(w, flip)) continue;
      put(w, flip); push({ g, gRel, flip, d: distFromR2(r2) });
    }
  }
  return out;
}

export function createPattern(canvas, opts = {}) {
  const baseCtx = canvas.getContext('2d');
  let ctx = baseCtx;
  const gl = createHyperbolicGL(canvas);
  let blurSrcCanvas = null, blurSrcCtx = null;
  const initMotionCfg = (typeof location !== 'undefined' && !opts.externalPacer)
    ? parseMotionConfig(location.search, location.hash)
    : {};
  const pacer = opts.pacer || createMotionPacer({ ...initMotionCfg, ...(opts.motion || {}) });
  if (!opts.externalPacer && !opts.pacer) {
    pacer.probeDisplayHz(14);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) { pacer.resetDisplayRate(); pacer.probeDisplayHz(12); }
      });
    }
  }
  let W = 0, H = 0, dpr = 1, sizeDirty = true;
  const hasResizeObserver = typeof ResizeObserver === 'function';
  let usingGL = false, overlayDirty = true, overlayHidden = false;
  let glScaleOverride = 0;
  let activeMotion = null, lastFrameBlurred = false;
  let model = null, G = null, V = I3.slice(), base = I3.slice(), zoom = 1, sel = null, quick = false;
  let cachedMarks = null, cachedMarksSet = null;
  // Does V turn the plane over? Does base? Kept as facts (each flips when the middle of the view crosses onto a
  // mirror-image neighbour; base's is set when the outline moves), never read back off a determinant: a long way
  // out on the hyperbolic plane a determinant is rounding. fix() is told them.
  const H_CACHE_RADIUS = 6.5, H_REBUILD_DRIFT = 0.65, H_CULL_Z = Math.cosh(5.8), H_FULL_MAX = 4200;
  const isIdentityPsu = (g) => Math.abs(g[0] - 1) < 1e-12 && !g[4] && Math.hypot(g[1], g[2], g[3]) < 1e-12;
  let vRev = false, bRev = false;
  let vPsu = psuI(), bPsu = psuI();
  const vHand = () => (vRev ? -1 : 1), bHand = () => (bRev ? -1 : 1);
  const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let budget = H_FULL_MAX, emaMs = 8, hCache = null, hMidSamples = [], des = [], desAt = [], desRad = [], desExpNeg = [], desSamples = [], area = 1, stats = { tiles: 0, drawn: 0 };
  const smBuf = { cap: 0, sx: null, sy: null, dx: null, dy: null, len: null, rt: null, tx: null, ty: null, sharp: null };
  let raf = 0;
  let home = null;      // the middle of the tile the surface is folded from, on the screen, and its room there in px

  const ensureBlur2DSource = () => {
    if (!blurSrcCanvas) {
      blurSrcCanvas = document.createElement('canvas');
      blurSrcCtx = blurSrcCanvas.getContext('2d');
    }
    if (W > 0 && H > 0) {
      const blurDpr = Math.min(dpr, 1, 800 / Math.max(1, W, H));
      const bw = Math.max(2, Math.round(W * blurDpr));
      const bh = Math.max(2, Math.round(H * blurDpr));
      if (blurSrcCanvas.width !== bw || blurSrcCanvas.height !== bh) {
        blurSrcCanvas.width = bw;
        blurSrcCanvas.height = bh;
      }
      return { bw, bh };
    }
    return { bw: blurSrcCanvas.width || 2, bh: blurSrcCanvas.height || 2 };
  };

  function ensureOverlayCanvasSize() {
    const wPx = Math.max(1, Math.round(W * dpr));
    const hPx = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== wPx || canvas.height !== hPx) {
      canvas.width = wPx;
      canvas.height = hPx;
    }
    if (overlayHidden) {
      canvas.style.opacity = '';
      overlayHidden = false;
    }
  }

  function hideEmptyOverlay() {
    if (overlayDirty) {
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      baseCtx.clearRect(0, 0, W, H);
      overlayDirty = false;
    }
    if (!overlayHidden) {
      canvas.style.opacity = '0';
      if (canvas.width !== 1 || canvas.height !== 1) {
        canvas.width = 1;
        canvas.height = 1;
      }
      overlayHidden = true;
    }
  }

  function makeMotionPayload(kind, stepObj, p) {
    if (!p || !(p.openSec > 0) || !stepObj || !(p.stepSec > 1e-6)) return null;
    const cfg = pacer.getConfig();
    if (cfg.shutter <= 0) return null;
    if (kind === 'H') {
      if (isIdentityPsu(stepObj)) return null;
      const X = genLog(stepObj, p.stepSec);
      if (genIsZero(X)) return null;
      return { kind: 'H', X, open: p.openSec, frameT: p.frameT, gate: cfg.gate, taps: p.taps };
    }
    return null;
  }

  function wants2DBlur(kind, L, motion) {
    if (usingGL || !gl || !gl.isReady() || !motion || !(motion.open > 0) || typeof document === 'undefined') return false;
    if (kind === 'H') return psuMaxTravel(motion.X, motion.open) * L.R >= 0.35;
    return false;
  }

  function size(force = false) {
    const d = Math.min(2, window.devicePixelRatio || 1);      // 2 is sharp enough, and a 3x phone fills 2.25 times fewer pixels
    if (!force && hasResizeObserver && !sizeDirty && W > 0 && H > 0 && d === dpr) return;
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    sizeDirty = false;
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d;
    if (!overlayHidden) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    if (gl) {
      gl.resize(Math.round(W * dpr), Math.round(H * dpr));
      if (!usingGL) {
        if (gl.prepare2DBox) gl.prepare2DBox(W, H, dpr);
        const { bw, bh } = ensureBlur2DSource();
        if (gl.prepare2DTargets) gl.prepare2DTargets(bw, bh);
      }
    }
    overlayDirty = true;
  }
  // what a unit of the geometry is on the screen, and where its origin goes
  const lay = () => {
    const half = Math.min(W, H) / 2;
    return { cx: W / 2, cy: H / 2, R: half * 0.94 * zoom, half };
  };

  function firstView() {
    base = I3.slice(); vRev = false; bRev = false; bPsu = psuI();
    // a model may say how it opens (firstV: a motion that keeps the plane's hand); else its centre goes to the middle
    V = model.firstV ? G.fix(model.firstV, 1) : G.translate(model.center || model.D.at, G.origin);
    vPsu = so21ToPSU(V, false);
  }
  /** Keep the tile containing the middle of the view the one the list of tiles is centred on (the pattern does not move). */
  function recentre(V0) {
    const { D, A } = model;
    const focus = psuApplyDisc(psuInv(vPsu), [0, 0]);
    const { g } = locateTilePSU(D, A, focus);
    if (isIdentityPsu(g)) return V0;
    vPsu = psuMul(vPsu, g);
    V = psuToSO21(vPsu); vRev = !!vPsu[4];
    const invG = psuInv(g);
    bPsu = psuMul(invG, bPsu);
    if (Math.hypot(bPsu[0], bPsu[1]) > 150) { bPsu = psuI(); base = I3.slice(); bRev = false; }
    else { base = psuToSO21(bPsu); bRev = !!bPsu[4]; }
    if (hCache) hCache.shift = psuMul(invG, hCache.shift);
    return V0 ? psuMul(V0, g) : V0;
  }
  /** Is the tile the surface is folded from still to be seen? Not once it has shrunk toward the disc's rim. */
  function outlineSeen() {
    const D = model.D;
    if (!D.n) return true;
    const M = psuToSO21(psuMul(vPsu, bPsu));
    const c = apply(M, D.at);
    if (!(Number.isFinite(c[0]) && Number.isFinite(c[1]) && Number.isFinite(c[2]))) return false;
    return c[2] < 4;                  // within two units of the middle (0.77 of the disc's radius): farther out it is a speck
  }
  /** If that tile is out of sight, it is the tile nearest the middle of the view from now on. Returns whether it moved. */
  function settle() {
    if (!model || !model.D.n || outlineSeen()) return false;
    base = I3.slice(); bRev = false; bPsu = psuI();          // recentre() keeps the list centred on that tile
    return true;
  }

  function tileList() {
    const { D, A } = model;
    const wantMax = quick ? budget : H_FULL_MAX;
    let need = !hCache || (!quick && hCache.max < H_FULL_MAX && hCache.list.length >= hCache.max);
    if (!need) {
      const vEff = psuMul(vPsu, hCache.shift);
      const focusInCache = psuApplyDisc(psuInv(vEff), [0, 0]);
      if (discDist(focusInCache, hCache.focus) >= H_REBUILD_DRIFT) need = true;
    }
    if (need) {
      const focus = psuApplyDisc(psuInv(vPsu), [0, 0]);
      hCache = { focus, shift: psuI(), max: wantMax, list: tilesPSU(D, A, { focus, radius: H_CACHE_RADIUS, max: wantMax, extraSamples: desSamples }) };
    }
    return quick && hCache.list.length > budget ? hCache.list.slice(0, budget) : hCache.list;
  }

  // ---- drawing
  function draw() {
    raf = 0;
    if (!model) return;
    const t0 = performance.now();
    size();
    const { D, A, binding } = model, kind = G.kind, L = lay(), { cx, cy, R } = L;
    const n = D.n;
    const pick = sel !== null && binding && binding[sel] ? binding[sel] : null;
    const also = !pick && model.marks ? (model.marks === cachedMarks ? cachedMarksSet : new Set(model.marks)) : null;

    ctx = baseCtx;
    if (usingGL && gl && gl.isReady()) {
      gl.render({
        W, H, dpr, cx, cy, R, vPsu, pick, also,
        interactive: glInteractive,
        scaleOverride: glInteractive ? glScaleOverride : 0,
        motion: activeMotion,
      });
      lastFrameBlurred = !!(gl.renderInfo && gl.renderInfo().blurActive);
      const M = psuToSO21(psuMul(vPsu, bPsu)), c = apply(M, D.at), ppu = R / (1 + c[2]), px = D.clear * ppu;
      if (n && px > 3) {
        const hx = cx + R * (isIdealPt(c) ? c[0] / c[2] : c[0] / (1 + c[2]));
        const hy = cy - R * (isIdealPt(c) ? c[1] / c[2] : c[1] / (1 + c[2]));
        home = [hx, hy, px];
      } else {
        home = null;
      }
      const est = Math.min(2900, Math.max(16, Math.round((2 * Math.PI * (Math.cosh(7.9) - 1)) / Math.max(0.05, area))));
      stats = { tiles: est, drawn: est };
      // (nothing is drawn over the WebGL picture: the 2D canvas is emptied and hidden)
      hideEmptyOverlay();
      return;
    }

    const X = (p) => cx + R * (isIdealPt(p) ? p[0] / p[2] : p[0] / (1 + p[2]));
    const Y = (p) => cy - R * (isIdealPt(p) ? p[1] / p[2] : p[1] / (1 + p[2]));
    const hypArcD = (path, ax, ay, sx1, sy1, bx, by, sx2, sy2, move) => {
      if (move) path.moveTo(sx1, sy1);
      const dx = sx2 - sx1, dy = sy2 - sy1, ch2 = dx * dx + dy * dy;
      const det2 = 2 * (ax * by - ay * bx);
      if (ch2 < 2.25 || Math.abs(det2) < 1e-6) { path.lineTo(sx2, sy2); return; }
      const r1 = 1 + ax * ax + ay * ay, r2 = 1 + bx * bx + by * by;
      const ux = (r1 * by - r2 * ay) / det2, uy = (ax * r2 - bx * r1) / det2;
      const rc2 = ux * ux + uy * uy - 1;
      if (!(rc2 > 0)) { path.lineTo(sx2, sy2); return; }
      const sr = R * Math.sqrt(rc2);
      if (sr > 2e5 || (sr > 4 && ch2 < 1.6 * sr)) { path.lineTo(sx2, sy2); return; }
      const scx = cx + R * ux, scy = cy - R * uy;
      const a1 = Math.atan2(sy1 - scy, sx1 - scx), a2 = Math.atan2(sy2 - scy, sx2 - scx);
      let da = a2 - a1;
      if (da > Math.PI) da -= TAU;
      else if (da < -Math.PI) da += TAU;
      path.arc(scx, scy, sr, a1, a2, da < 0);
    };
    const hypArc = (path, a, b, move) => {
      const [ax, ay] = toDiscAny(a), [bx, by] = toDiscAny(b);
      hypArcD(path, ax, ay, cx + R * ax, cy - R * ay, bx, by, cx + R * bx, cy - R * by, move);
    };

    const blur2d = wants2DBlur(kind, L, activeMotion);
    if (blur2d) {
      const { bw, bh } = ensureBlur2DSource();
      ctx = blurSrcCtx;
      ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
    } else {
      if (gl && !usingGL) gl.setVisible(false);
      ctx = baseCtx;
      ensureOverlayCanvasSize();
      if (canvas.style && canvas.style.opacity !== '') canvas.style.opacity = '';
      overlayDirty = true;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const list = tileList();
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
    {
      // the hyperbolic disc has infinitely many tiles toward its rim and only some thousands are drawn: what is left
      // of the rim gets the colour the tiles there would blur to, not the page's white
      const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const bg = A.stars.length ? mixc(FRONT, RED, 0.35) : FRONT;
      ctx.fillStyle = css(bg); ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    }

    // which corner class, star, glide the selected character stands for
    const dim = pick ? 0.32 : also ? 0.38 : 1;
    const pickHalo = pick && pick.t === 'd' ? new Path2D() : null;
    const needFill = A.stars.length > 0;
    const showEdges = model.tileEdges !== false;
    const fill = new Path2D(), edge = [0, 1, 2].map(() => new Path2D());
    const ink = new Path2D();       // the print, in the darker tone
    // a comma of the print, carried to a tile; on a small tile it keeps every second or third of its points,
    // and when large enough on screen it renders as a corner-preserving closed Catmull-Rom spline
    const print = (path, sh, M, b, rPx = 0) => {
      const pts0 = sh.pts, nPts = pts0.length;
      if (!nPts) return;
      const smooth = b === 0 && rPx >= 10;
      const skip = b ? Math.min(2 * b + 1, Math.max(1, Math.floor(nPts / 8))) : 1;
      let sx, sy, sc = 0;
      const ensureSm = () => {
        if (smBuf.cap < nPts) {
          const cap = Math.max(128, nPts);
          smBuf.cap = cap;
          smBuf.sx = new Float64Array(cap); smBuf.sy = new Float64Array(cap);
          smBuf.dx = new Float64Array(cap); smBuf.dy = new Float64Array(cap);
          smBuf.len = new Float64Array(cap); smBuf.rt = new Float64Array(cap);
          smBuf.tx = new Float64Array(cap); smBuf.ty = new Float64Array(cap);
          smBuf.sharp = new Uint8Array(cap);
        }
        sx = smBuf.sx; sy = smBuf.sy;
      };
      const pushPt = (x, y) => {
        if (!sc || (x - sx[sc - 1]) * (x - sx[sc - 1]) + (y - sy[sc - 1]) * (y - sy[sc - 1]) > 1e-4) {
          sx[sc] = x; sy[sc] = y; sc++;
        }
      };
      const trimClose = () => {
        while (sc > 1 && (sx[0] - sx[sc - 1]) * (sx[0] - sx[sc - 1]) + (sy[0] - sy[sc - 1]) * (sy[0] - sy[sc - 1]) <= 1e-4) sc--;
      };
      const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
      if (smooth) {
        ensureSm();
        for (let i = 0; i < nPts; i++) {
          const p = pts0[i], z = R / (1 + m6 * p[0] + m7 * p[1] + m8 * p[2]);
          pushPt(cx + (m0 * p[0] + m1 * p[1] + m2 * p[2]) * z, cy - (m3 * p[0] + m4 * p[1] + m5 * p[2]) * z);
        }
        trimClose();
        smoothClosedPath(path, sx, sy, sc, smBuf);
        return;
      }
      const p0 = pts0[0], z0 = R / (1 + m6 * p0[0] + m7 * p0[1] + m8 * p0[2]);
      path.moveTo(cx + (m0 * p0[0] + m1 * p0[1] + m2 * p0[2]) * z0, cy - (m3 * p0[0] + m4 * p0[1] + m5 * p0[2]) * z0);
      for (let i = skip; i < nPts; i += skip) {
        const p = pts0[i], z = R / (1 + m6 * p[0] + m7 * p[1] + m8 * p[2]);
        path.lineTo(cx + (m0 * p[0] + m1 * p[1] + m2 * p[2]) * z, cy - (m3 * p[0] + m4 * p[1] + m5 * p[2]) * z);
      }
    };
    const mirrors = A.stars.map(() => [0, 1, 2].map(() => new Path2D())), glides = A.glides.map(() => [0, 1, 2].map(() => new Path2D()));
    const extras = (model.lines || []).map(() => [0, 1, 2].map(() => new Path2D()));          // the caller's own lines (a loop of the orbifold), tile by tile
    const marks = A.classes.map(() => new Path2D());
    const fadingMarks = [];
    const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const stampMark = (path, order, x, y, r, ang) => {
      if (order === 2) {
        const ux = Math.cos(ang), uy = Math.sin(ang), a1 = 1.25 * r, w = 0.95 * r;
        path.moveTo(x + a1 * ux, y + a1 * uy);
        path.quadraticCurveTo(x - w * uy, y + w * ux, x - a1 * ux, y - a1 * uy);
        path.quadraticCurveTo(x + w * uy, y - w * ux, x + a1 * ux, y + a1 * uy);
      } else {
        const rr = r * (order === 3 ? 1.25 : 1.08), x0 = x + rr * Math.cos(ang), y0 = y + rr * Math.sin(ang);
        path.moveTo(x0, y0);
        for (let k = 1; k < order; k++) { const a = ang + (TAU * k) / order; path.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
        path.lineTo(x0, y0);
      }
    };
    const starOf = new Array(n).fill(-1);
    A.stars.forEach((s, k) => s.edges.forEach((e) => { starOf[e] = k; }));
    const hScale = hScaleOf(area);
    const markScale = markScaleOf(area);
    const segBucket = (a, q) => {
      const aInf = isIdealPt(a), qInf = isIdealPt(q);
      let minZSeg;
      if (aInf || qInf) {
        const ft = footOnAny(G.origin, a, q);
        minZSeg = ft[2];
        if (!aInf && a[2] < minZSeg) minZSeg = a[2];
        if (!qInf && q[2] < minZSeg) minZSeg = q[2];
      } else {
        const midZ = (a[2] + q[2]) / Math.sqrt(Math.max(1e-12, 2 * (1 + a[2] * q[2] - a[0] * q[0] - a[1] * q[1])));
        minZSeg = Math.min(a[2], q[2], midZ);
      }
      const sPx = (hScale * R) / (1 + minZSeg);
      return sPx >= 20 ? 0 : sPx >= 7 ? 1 : 2;
    };
    // the corner classes that get a mark, and from which corner each is drawn
    const marked = model.bare ? [] : A.classes.filter((c) => c.n > 1 && Number.isFinite(c.n)).map((c) => {
      const ref = model.markRefs && model.markRefs[c.id];
      const v = ref ? ref.v : c.verts[0];
      let toward = null;
      if (!ref && c.kind === 'corner') { const en = c.ends[0]; toward = en.side === 'start' ? (en.e + 1) % n : en.e; }
      return { c, v, toward, dir: ref ? ref.dir : null };
    });
    let drawn = 0;
    const P = new Array(n);
    const vPsuEff = hCache ? psuMul(vPsu, hCache.shift) : vPsu;
    const DX = n ? new Float64Array(n) : null;
    const DY = DX ? new Float64Array(n) : null;
    const SX = DX ? new Float64Array(n) : null;
    const SY = DX ? new Float64Array(n) : null;
    for (const t of list) {
      const M = psuToSO21(psuMul(vPsuEff, t.g));
      const c = apply(M, D.at);
      for (let i = 0; i < n; i++) P[i] = apply(M, D.verts[i]);
      let b, effPx;
      {
        const m6 = M[6], m7 = M[7], m8 = M[8];
        let minZ = c[2];
        for (let i = 0; i < n; i++) if (!(D.ideal && D.ideal[i]) && P[i][2] < minZ) minZ = P[i][2];
        for (let i = 0; i < hMidSamples.length; i++) {
          const s = hMidSamples[i], sz = m6 * s[0] + m7 * s[1] + m8 * s[2];
          if (sz < minZ) minZ = sz;
        }
        for (let si = 0; si < desAt.length; si++) {
          const da = desAt[si];
          const cz = Math.max(1, (m6 * da[0] + m7 * da[1] + m8 * da[2]) * desExpNeg[si]);
          if (cz < minZ) minZ = cz;
        }
        if (minZ > H_CULL_Z) continue;
        drawn++;
        effPx = (hScale * R) / (1 + minZ);
        b = effPx >= 20 ? 0 : effPx >= 7 ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const pi = P[i];
          const isInf = (D.ideal && D.ideal[i]) || isIdealPt(pi);
          const invZ = isInf ? 1 / pi[2] : 1 / (1 + pi[2]);
          const dx = pi[0] * invZ, dy = pi[1] * invZ;
          DX[i] = dx; DY[i] = dy;
          SX[i] = cx + R * dx; SY[i] = cy - R * dy;
        }
        if (n) {
          if (needFill) {
            fill.moveTo(SX[0], SY[0]);
            for (let i = 0; i < n; i++) {
              const j = i + 1 === n ? 0 : i + 1;
              hypArcD(fill, DX[i], DY[i], SX[i], SY[i], DX[j], DY[j], SX[j], SY[j], false);
            }
          }
          if (showEdges && effPx >= 2.0) {
            const ep = edge[b];
            ep.moveTo(SX[0], SY[0]);
            for (let i = 0; i < n; i++) {
              const j = i + 1 === n ? 0 : i + 1;
              hypArcD(ep, DX[i], DY[i], SX[i], SY[i], DX[j], DY[j], SX[j], SY[j], false);
            }
          }
        } else {
          if (needFill) fill.arc(cx, cy, R, 0, TAU);
        }
        for (let i = 0; i < n; i++) {
          if (starOf[i] >= 0) {
            const j = i + 1 === n ? 0 : i + 1;
            const mb = segBucket(P[i], P[j]);
            hypArcD(mirrors[starOf[i]][mb], DX[i], DY[i], SX[i], SY[i], DX[j], DY[j], SX[j], SY[j], true);
          }
        }
        A.glides.forEach((g, k) => { if (g.seg) { const ga = apply(M, g.seg[0]), gb = apply(M, g.seg[1]); hypArc(glides[k][segBucket(ga, gb)], ga, gb, true); } });
        (model.lines || []).forEach((ln, k) => { if (!ln.once) { const la = apply(M, ln.a), lb = apply(M, ln.b); hypArc(extras[k][segBucket(la, lb)], la, lb, true); } });
      }
      {
        // an outline is drawn by its own size on the screen (its near-edge reach from its middle, at the disc's scale
        // there, so a large comma extending inward from the rim still renders smoothly): all points + splines from
        // 9 px (smooth >= 10 px), every third from 4 px, every fifth below, and not at all under 1.2 px.
        for (let si = 0; si < des.length; si++) {
          const sh = des[si], q = apply(M, desAt[si] || D.at);
          const rNear = (desRad[si] * R) / (1 + Math.max(1, q[2] * desExpNeg[si]));
          if (rNear >= 1.2) print(ink, sh, M, rNear >= 9 ? 0 : rNear >= 4 ? 1 : 2, rNear);
        }
      }
      for (const mk of marked) {
        const picked = !!(pick && pick.t === 'd' && pick.cls === mk.c.id);
        const p = P[mk.v];
        const on = picked || !!(also && also.has(mk.c.id));
        const rHyp = (picked ? 0.125 : on ? 0.115 : 0.080) * markScale;
        const r = (rHyp * R) / (1 + p[2]);
        if (r < 0.40) continue;
        let ang;
        if (mk.dir) {
          const u = apply(M, mk.dir);
          ang = Math.atan2(-(u[1] * (1 + p[2]) - p[1] * u[2]), u[0] * (1 + p[2]) - p[0] * u[2]);
        } else {
          const tgt = mk.toward === null ? c : P[mk.toward];
          const q = isIdealPt(tgt) ? pointTowardIdeal(p, tgt, 0.06) : hypLerp(G, p, tgt, 0.06);
          ang = Math.atan2(Y(q) - Y(p), X(q) - X(p));
        }
        const x = X(p), y = Y(p);
        if (picked && pickHalo && r >= 0.7) {
          const hr = r * 1.85;
          pickHalo.moveTo(x + hr, y);
          pickHalo.arc(x, y, hr, 0, TAU);
        }
        if (r < 2.8) {
          fadingMarks.push({ mk, picked, on, r, x, y, ang });
        } else {
          stampMark(marks[mk.c.id], mk.c.n, x, y, r, ang);
        }
      }
    }
    stats = { tiles: list.length, drawn };

    if (needFill) { ctx.fillStyle = css(FRONT); ctx.fill(fill); }
    ctx.fillStyle = css(FRONT_INK); ctx.fill(ink);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (showEdges) [[0.9, 0.2], [0.7, 0.16], [0.5, 0.12]].forEach(([w, a], b) => { ctx.lineWidth = w; ctx.strokeStyle = css(DARK, a); ctx.stroke(edge[b]); });
    // mirrors and glide axes: red (none of them on a bare pattern)
    const widths = [2.1, 1.4, 0.8];
    if (!model.bare) A.stars.forEach((s, k) => {
      // chosen: bold. One of its corners chosen: left at full strength, since that corner is where these mirrors cross
      const on = pick && pick.t === '*' && pick.star === k, near = pick && pick.t === 'd' && pick.role === 'corner' && pick.star === k;
      if (on) {
        ctx.strokeStyle = css(RED, 0.25);
        mirrors[k].forEach((p, b) => { ctx.lineWidth = widths[b] * 3.6; ctx.stroke(p); });
      }
      ctx.strokeStyle = css(RED, on || near || !pick ? 1 : dim);
      mirrors[k].forEach((p, b) => { ctx.lineWidth = widths[b] * (on ? 1.85 : 1); ctx.stroke(p); });
    });
    if (!model.bare) A.glides.forEach((g, k) => {
      const on = pick && pick.t === 'x' && pick.k % A.glides.length === k;
      const a0 = on || !pick ? 1 : dim;
      if (on) {
        ctx.setLineDash([]);
        ctx.strokeStyle = css(RED, 0.24);
        glides[k].forEach((p, b) => { ctx.lineWidth = widths[b] * 3.6; ctx.stroke(p); });
      }
      glides[k].forEach((p, b) => { ctx.strokeStyle = css(RED, b === 2 ? a0 * 0.78 : a0); ctx.lineWidth = widths[b] * (on ? 1.85 : 1); ctx.setLineDash(b === 2 ? [] : [widths[b] * 3.2, widths[b] * 3]); ctx.stroke(p); });
      ctx.setLineDash([]);
    });
    // the caller's lines, in their own colour (never the mirrors' red or the gyration points' blue), thinner on small tiles
    (model.lines || []).forEach((ln, k) => {
      if (ln.once) return;
      const on = !!(pick && pick.t === 'o' && ln.role === 'o');
      const a0 = on ? 1 : (ln.alpha === undefined ? 1 : ln.alpha) * (pick ? 0.38 : 1);
      if (on) {
        ctx.setLineDash([]);
        extras[k].forEach((p, b) => { const f = [1, 0.7, 0.4][b]; ctx.strokeStyle = css(ln.color || BLUE, 0.26); ctx.lineWidth = (ln.width || 2) * 3.2 * f; ctx.stroke(p); });
      }
      extras[k].forEach((p, b) => { const f = [1, 0.7, 0.4][b]; ctx.strokeStyle = css(ln.color || DARK, b === 2 && ln.dash ? a0 * 0.78 : a0); ctx.lineWidth = (ln.width || 2) * (on ? 1.8 : 1) * f; ctx.setLineDash(b === 2 || !ln.dash ? [] : ln.dash.map((x) => x * f)); ctx.stroke(p); });
      ctx.setLineDash([]);
    });
    // the marked points: blue inside the surface (gyrations), red on a mirror. Drawn last, over the outlined tile,
    // whose coloured edges would otherwise cover the marks at its corners
    const drawMarks = () => {
      if (pickHalo && A.classes[pick.cls]) {
        const col = A.classes[pick.cls].kind === 'cone' ? BLUE : RED;
        ctx.fillStyle = css(col, 0.22);
        ctx.fill(pickHalo);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = css(col, 0.78);
        ctx.stroke(pickHalo);
      }
      for (const mk of marked) {
        const picked = !!(pick && pick.t === 'd' && pick.cls === mk.c.id);
        const on = picked || !!(also && also.has(mk.c.id)), col = mk.c.kind === 'cone' ? BLUE : RED;
        // model.dimMarks === false: every mark in its full colour, as on the Classification of Surfaces page with
        // nothing chosen; the marks brought out together are told by their size alone
        const full = on || !(pick || also) || (!pick && model.dimMarks === false);
        ctx.fillStyle = css(col, full ? 1 : dim);
        ctx.fill(marks[mk.c.id]);
        ctx.lineWidth = picked ? 2 : on ? 1.6 : 1; ctx.strokeStyle = `rgba(255,255,255,${full ? 0.95 : 0.5})`;
        ctx.stroke(marks[mk.c.id]);
      }
      for (const item of fadingMarks) {
        const { mk, picked, on, r, x, y, ang } = item;
        const col = mk.c.kind === 'cone' ? BLUE : RED;
        const full = on || !(pick || also) || (!pick && model.dimMarks === false);
        const fillVis = smoothstep(0.40, 2.8, r);
        const strokeVis = smoothstep(1.2, 3.0, r);
        if (fillVis <= 0.005) continue;
        const p = new Path2D();
        stampMark(p, mk.c.n, x, y, r, ang);
        ctx.fillStyle = css(col, (full ? 1 : dim) * fillVis);
        ctx.fill(p);
        if (strokeVis > 0.01) {
          const baseSw = picked ? 2 : on ? 1.6 : 1;
          ctx.lineWidth = Math.min(baseSw, Math.max(0.25, 0.24 * r));
          ctx.strokeStyle = `rgba(255,255,255,${(full ? 0.95 : 0.5) * strokeVis})`;
          ctx.stroke(p);
        }
      }
    };

    // ---- the tile the surface is folded from: its middle on the screen, and its room there in px
    home = null;
    {
      const M = psuToSO21(psuMul(vPsu, bPsu)), c = apply(M, D.at);
      const ppu = R / (1 + c[2]), px = D.clear * ppu;
      if (n && px > 3) home = [X(c), Y(c), px];
    }
    drawMarks();
    ctx.restore();

    // the edge of the world: the disc's rim
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 1.2; ctx.strokeStyle = css(DARK, 0.55); ctx.stroke();
    if (blur2d) {
      ctx = baseCtx;
      const ok = gl.blurCanvas2D({
        sourceCanvas: blurSrcCanvas,
        W, H, dpr, cx, cy, R, kind,
        motion: activeMotion,
      });
      if (ok) {
        if (canvas.style && canvas.style.opacity !== '0') canvas.style.opacity = '0';
        lastFrameBlurred = true;
      } else {
        ensureOverlayCanvasSize();
        if (canvas.style && canvas.style.opacity !== '') canvas.style.opacity = '';
        baseCtx.setTransform(1, 0, 0, 1, 0, 0);
        baseCtx.clearRect(0, 0, canvas.width, canvas.height);
        baseCtx.drawImage(blurSrcCanvas, 0, 0, canvas.width, canvas.height);
        if (gl && !usingGL) gl.setVisible(false);
        overlayDirty = true;
        lastFrameBlurred = false;
      }
    } else {
      lastFrameBlurred = false;
    }
    // Keep 60+ fps smooth with EMA hysteresis and zero frame-to-frame budget oscillation
    if (quick) {
      const ms = performance.now() - t0;
      emaMs = 0.75 * emaMs + 0.25 * ms;
      if (emaMs > 18) budget = Math.max(1600, Math.round(budget * 0.88));
      else if (emaMs < 11 && budget < H_FULL_MAX) budget = Math.min(H_FULL_MAX, Math.round(budget * 1.15));
    }
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { draw(); }); };

  // ---- sliding the pattern about
  // (the page slides it: src/page-pane.js hands every view over by setView. The pane's own drag, its release and
  // coast were taken out on Sun 13 Dec 2026, pt-13b: the page's capture listener on the pane's stage stops every
  // pointerdown on its canvas but a mouse button other than the first, and then the pane's own handler stops too)
  let still = 0;
  const WHEEL_TAU = 30;
  const WHEEL_STOP_EPS = 4e-5;
  const PAGE_SCROLL_HOLD_MS = 450;
  let wheelRaf = 0;
  let wRemX = 0, wRemY = 0, wLeadX = 0, wLeadY = 0, panDist = 0;
  let pageScrollLatched = false, pageScrollUntil = 0;
  let lastPtrX = NaN, lastPtrY = NaN, scrollPtrX = NaN, scrollPtrY = NaN;
  const markPageScroll = () => {
    pageScrollLatched = true;
    pageScrollUntil = performance.now() + PAGE_SCROLL_HOLD_MS;
    scrollPtrX = lastPtrX;
    scrollPtrY = lastPtrY;
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('scroll', markPageScroll, { passive: true });
    window.addEventListener('resize', () => { sizeDirty = true; }, { passive: true });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('fullscreenchange', () => { sizeDirty = true; });
    document.addEventListener('webkitfullscreenchange', () => { sizeDirty = true; });
    document.addEventListener('wheel', (e) => {
      if (e.target !== canvas && !(canvas.contains && canvas.contains(e.target))) markPageScroll();
    }, { capture: true, passive: true });
    document.addEventListener('pointermove', (e) => {
      const movedFromScroll = !Number.isFinite(scrollPtrX) || Math.hypot(e.clientX - scrollPtrX, e.clientY - scrollPtrY) > 6;
      lastPtrX = e.clientX; lastPtrY = e.clientY;
      if (pageScrollLatched && movedFromScroll && performance.now() > pageScrollUntil
          && (e.target === canvas || (canvas.contains && canvas.contains(e.target)))) {
        pageScrollLatched = false;
      }
    }, { capture: true, passive: true });
  }
  let glInteractive = false, glRefine = 0;
  const markGlInteractive = (ms = 140) => {
    glInteractive = true;
    clearTimeout(glRefine);
    glRefine = setTimeout(() => {
      glRefine = 0;
      if (!wheelRaf && glInteractive) {
        glInteractive = false;
        glScaleOverride = 0;
        activeMotion = null;
        if (model) schedule();
      }
    }, ms);
  };
  const CUSP_DEPTH_MAX = 2.6;
  const hypCuspDepth = (vTest) => {
    const focus = psuApplyDisc(psuInv(vTest), [0, 0]);
    const { g } = locateTilePSU(model.D, model.A, focus);
    const qD = clampDisc(psuApplyDisc(psuInv(g), focus));
    return maxCuspDepthDisc(model.A.ideals, qD);
  };
  const allowHypView = (vNext, vCur = vPsu) => {
    if (!model || !model.A || !model.A.ideals || !model.A.ideals.length) return true;
    const dNext = hypCuspDepth(vNext);
    if (dNext <= CUSP_DEPTH_MAX) return true;
    return dNext < hypCuspDepth(vCur) - 1e-6;
  };
  const applyWheelStep = (vx, vy) => {
    const d = Math.hypot(vx, vy);
    if (!(d > 1e-12)) return null;
    const stepPsu = psuBoostVec(vx, vy);
    const nextPsu = psuMul(stepPsu, vPsu);
    if (!allowHypView(nextPsu, vPsu)) { wRemX *= 0.2; wRemY *= 0.2; wLeadX *= 0.2; wLeadY *= 0.2; return null; }
    panDist += d;
    vPsu = nextPsu;
    V = psuToSO21(vPsu); vRev = !!vPsu[4];
    recentre(null);
    if (usingGL) settle();
    return stepPsu;
  };
  const stopMotion = (commit = false) => {
    if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; }
    if (commit && model && G) {
      applyWheelStep(wRemX + wLeadX, wRemY + wLeadY);
    }
    wRemX = 0; wRemY = 0; wLeadX = 0; wLeadY = 0;
    activeMotion = null;
    pacer.resetCadence();
    clearTimeout(glRefine); glRefine = 0;
    glInteractive = false;
    glScaleOverride = 0;
  };
  function stepWheel(now) {
    wheelRaf = 0;
    if (!model || !G) return;
    const p = pacer.step(now, { policy: 'catch' });
    if (!p.draw) {
      wheelRaf = requestAnimationFrame(stepWheel);
      return;
    }
    const dt = Math.min(40, Math.max(2, p.stepSec * 1000));
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const midX = wRemX * a, midY = wRemY * a;
    wRemX -= midX; wRemY -= midY;
    wLeadX += midX; wLeadY += midY;
    const stepX = wLeadX * a, stepY = wLeadY * a;
    wLeadX -= stepX; wLeadY -= stepY;
    const stepObj = applyWheelStep(stepX, stepY);
    if (Math.hypot(wRemX, wRemY) >= WHEEL_STOP_EPS || Math.hypot(wLeadX, wLeadY) >= WHEEL_STOP_EPS) {
      glInteractive = usingGL;
      quick = !usingGL;
      activeMotion = makeMotionPayload(G.kind, stepObj, p);
      clearTimeout(glRefine); glRefine = 0;
      clearTimeout(still); still = 0;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      draw();
      wheelRaf = requestAnimationFrame(stepWheel);
    } else {
      applyWheelStep(wRemX + wLeadX, wRemY + wLeadY);
      wRemX = 0; wRemY = 0; wLeadX = 0; wLeadY = 0;
      quick = false;
      activeMotion = null;
      pacer.resetCadence();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (usingGL) {
        glInteractive = true;
        draw();
        markGlInteractive(160);
      } else {
        settle();
        glInteractive = false;
        draw();
      }
    }
  }
  // A pointerdown on the canvas reaches this only where the page lets it through (a mouse button other than the
  // first): it stops a wheel's glide where it is.
  canvas.addEventListener('pointerdown', () => {
    pageScrollLatched = false; pageScrollUntil = 0;
    stopMotion(true);
  });
  // A trackpad's two-finger swipe slides the pattern as well (Shepherd's change on the live page, Sat 21 Nov 2026
  // 20:15, for his note that on the MacBook's trackpad a finger drag only zoomed): a wheel without ctrl moves the point
  // under the pointer by the scroll, the way the fingers go with natural scrolling; a mouse wheel slides it too. A
  // pinch does nothing here.
  canvas.addEventListener('wheel', (e) => {
    if (!model || e.ctrlKey) return;
    if (pageScrollLatched) {
      const tNow = performance.now();
      if (tNow <= pageScrollUntil) { pageScrollUntil = tNow + PAGE_SCROLL_HOLD_MS; return; }
      pageScrollLatched = false;
    }
    if (opts.canWheel && !opts.canWheel(e)) { markPageScroll(); return; }
    e.preventDefault();
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 30; dy *= 30; } else if (e.deltaMode === 2) { dx *= 300; dy *= 300; }
    dx = Math.max(-2000, Math.min(2000, dx)); dy = Math.max(-2000, Math.min(2000, dy));
    if (!dx && !dy) return;
    if (!calm && typeof requestAnimationFrame === 'function') {
      const R = Math.max(1, lay().R);
      const scale = 2;
      const cap = 12;
      let vx = (-scale * dx) / R, vy = (scale * dy) / R;
      const vd = Math.hypot(vx, vy);
      if (vd > cap) { vx *= cap / vd; vy *= cap / vd; }
      wRemX += vx; wRemY += vy;
      clearTimeout(glRefine); glRefine = 0;
      clearTimeout(still); still = 0;
      glInteractive = usingGL;
      if (!wheelRaf) wheelRaf = requestAnimationFrame(stepWheel);
      return;
    }
    const T = wheelPanTransform(G, lay().R, dx, dy);
    const nextPsu = psuMul(so21ToPSU(T, false), vPsu);
    if (!allowHypView(nextPsu, vPsu)) return;
    vPsu = nextPsu;
    V = psuToSO21(vPsu); vRev = !!vPsu[4];
    recentre(null);
    quick = !usingGL; clearTimeout(still);
    if (usingGL) {
      settle();
    } else {
      still = setTimeout(() => {
        const moved = settle();
        const wasTruncated = G.kind === 'H' && (!hCache || (hCache.max < H_FULL_MAX && hCache.list.length >= hCache.max));
        quick = false;
        if (moved || wasTruncated) schedule();
      }, 180);     // the tile comes back, and the far rim is filled in, once it rests
    }
    schedule();
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (!model) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (e.key === '0' || e.key === 'Home') { api.resetView(); e.preventDefault(); return; }
    if (!d) return;
    e.preventDefault();
    stopMotion(true);
    const step = 0.35;
    const T = G.translate(G.origin, G.polar(step, Math.atan2(d[1], d[0])));
    const nextPsu = psuMul(so21ToPSU(T, false), vPsu);
    if (!allowHypView(nextPsu, vPsu)) return;
    vPsu = nextPsu;
    V = psuToSO21(vPsu); vRev = !!vPsu[4];
    recentre(null);
    settle();
    schedule();
  });
  if (hasResizeObserver) new ResizeObserver(() => { sizeDirty = true; if (model) schedule(); }).observe(canvas);

  const api = {
    /**
     * A new pattern. o.keepView: it is the last one a little changed (a knob moved its tile), so the view, the
     * outline's place and the chosen character stay. o.moving: more such changes follow at once, so draw as during a
     * drag (on the hyperbolic plane: the nearest tiles only) and fill in when they stop. o.carry (with keepView, on
     * the hyperbolic plane): a motion, as a spinor, by which the new pattern's frame differs from the last one's;
     * the view goes with it, so that what the page holds still (a picked pair) stays where it is on the screen.
     */
    set(m, o = {}) {
      stopMotion(!!o.keepView);
      home = null;
      if (!m) { usingGL = false; if (gl) gl.setVisible(false); ensureOverlayCanvasSize(); overlayDirty = false; glScaleOverride = 0; model = null; G = null; sel = null; cachedMarks = null; cachedMarksSet = null; hCache = null; hMidSamples = []; des = []; desAt = []; desRad = []; desExpNeg = []; desSamples = []; stats = { tiles: 0, drawn: 0 }; size(true); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); return; }      // a signature no pattern has
      const keep = !!(o.keepView && model && G);
      model = m; G = m.D.G;
      cachedMarks = m.marks || null;
      cachedMarksSet = m.marks ? new Set(m.marks) : null;
      if (o.sel !== undefined) sel = o.sel; else if (!keep) sel = null; quick = false;
      hCache = null;
      hMidSamples = [];
      if (m.D.n) {
        const Dn = m.D.n, Dv = m.D.verts;
        for (let i = 0; i < Dn; i++) {
          const a = Dv[i], b = Dv[(i + 1) % Dn];
          const aInf = (m.D.ideal && m.D.ideal[i]) || isIdealPt(a);
          const bInf = (m.D.ideal && m.D.ideal[(i + 1) % Dn]) || isIdealPt(b);
          if (!aInf && !bInf) {
            const len = G.dist(a, b);
            if (len > 2.0) {
              const k = Math.ceil(len / 2.0);
              for (let s = 1; s < k; s++) hMidSamples.push(hypLerp(G, a, b, s / k));
            }
          } else if (!aInf && bInf) {
            for (const d of [1.5, 3.0, 4.5]) hMidSamples.push(pointTowardIdeal(a, b, d));
          } else if (aInf && !bInf) {
            for (const d of [1.5, 3.0, 4.5]) hMidSamples.push(pointTowardIdeal(b, a, d));
          } else {
            const f = footOnAny(m.D.at, a, b);
            hMidSamples.push(f);
            for (const d of [1.5, 3.0, 4.5]) {
              hMidSamples.push(pointTowardIdeal(f, a, d));
              hMidSamples.push(pointTowardIdeal(f, b, d));
            }
          }
        }
      }
      area = m.area > 0 ? m.area : m.D.hasIdeal ? domainAreaH(m.D, m.A) : (m.D.n ? Math.abs(G.area(m.D.verts)) || 1 : 1);
      des = m.design(m.D);
      desAt = des.map((sh) => {
        if (!sh.pts || !sh.pts.length) return m.D.at;
        const s = [0, 0, 0];
        for (const p of sh.pts) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
        return G.norm(s);
      });
      // each outline's own reach from its middle: how large it comes out on the screen decides how finely it is drawn
      desRad = des.map((sh, i) => (sh.pts && sh.pts.length ? Math.max(...sh.pts.map((p) => G.dist(desAt[i], p))) : 0));
      desExpNeg = desRad.map((r) => Math.exp(-r));
      desSamples = [];
      for (let si = 0; si < des.length; si++) {
        const pts = des[si].pts;
        if (!pts || !pts.length) continue;
        desSamples.push(desAt[si]);
        for (let k = 0; k < 6; k++) desSamples.push(pts[Math.floor((k * pts.length) / 6)]);
      }
      size(!keep || W === 0);
      const wantGL = !!(gl && gl.isReady() && m.D.n > 0 && m.D.n <= 32);
      usingGL = wantGL ? gl.setModel(m, { des, desAt, desRad, area, smoothClosedPath, locateTile: locateTilePSU }) : false;
      if (gl) {
        gl.setVisible(usingGL);
        if (!usingGL && W > 0 && H > 0) {
          if (gl.prepare2DBox) gl.prepare2DBox(W, H, dpr);
          const { bw, bh } = ensureBlur2DSource();
          if (gl.prepare2DTargets) gl.prepare2DTargets(bw, bh);
        }
      }
      if (!keep) { emaMs = 8; budget = H_FULL_MAX; firstView(); }
      else {
        const carry = o.carry && o.carry.length >= 4 && o.carry.every(Number.isFinite) && !isIdentityPsu(o.carry) ? o.carry : null;
        if (!isIdentityPsu(bPsu) || carry) {
          const step = carry ? psuMul(bPsu, carry) : bPsu, vWorld = psuNorm(psuMul(vPsu, step));
          if (Number.isFinite(vWorld[0]) && Number.isFinite(vWorld[1]) && Math.hypot(vWorld[0], vWorld[1]) < 150) {
            vPsu = vWorld; V = psuToSO21(vPsu); vRev = !!vPsu[4];
          }
          bPsu = psuI(); base = I3.slice(); bRev = false;
        }
        recentre(null);
        if (o.moving) {
          if (usingGL) {
            glScaleOverride = o.scaleOverride || 0;
            markGlInteractive(140);
          } else {
            quick = true; clearTimeout(still); still = setTimeout(() => { quick = false; schedule(); }, 180);
          }
        } else if (usingGL) {
          clearTimeout(glRefine); glRefine = 0; glInteractive = false; glScaleOverride = 0;
        }
      }
      draw();
    },
    getZoom() { return zoom; },
    setZoom(z, o = {}) {
      const nz = Number.isFinite(z) && z > 0 ? Math.max(0.25, Math.min(16, z)) : 1;
      if (Math.abs(nz - zoom) < 1e-9) return zoom;
      zoom = nz;
      if (model) {
        if (o.sync) draw();
        else schedule();
      }
      return zoom;
    },
    resetView() { stopMotion(false); zoom = 1; if (!model) return; hCache = null; emaMs = 8; budget = H_FULL_MAX; firstView(); quick = false; schedule(); },
    /** Where the pattern and its outlined tile are on the screen, to hand to another screen: { V, base, turned } (turned: base turns the plane over; null: no pattern). */
    getView() { return model ? { V: V.slice(), base: base.slice(), turned: bRev } : null; },
    /** Put the pattern where another screen has it (what its getView() gave). Anything else is left alone. */
    setView(v, o = {}) {
      const nine = (m) => Array.isArray(m) && m.length === 9 && m.every(Number.isFinite);
      if (!model || !v || !nine(v.V) || !nine(v.base)) return false;
      stopMotion(false);
      vRev = det(v.V) < 0; bRev = !!v.turned;              // V is always near the middle of the view: its determinant can be trusted
      V = G.fix(v.V, vHand()); base = G.fix(v.base, bHand());
      vPsu = so21ToPSU(V, vRev);
      bPsu = so21ToPSU(base, bRev);
      if (hCache && !isIdentityPsu(hCache.shift)) hCache = null;
      quick = !usingGL && !!o.moving;
      activeMotion = o.motion || null;
      if (usingGL && o.moving) markGlInteractive(140);
      else if (usingGL && !o.moving) { clearTimeout(glRefine); glRefine = 0; glInteractive = false; glScaleOverride = 0; }
      if (o.sync) draw(); else schedule();
      return true;
    },
    draw: () => { sizeDirty = true; activeMotion = null; draw(); },
    state: () => ({
      kind: G && G.kind,
      gl: usingGL,
      glScale: usingGL && gl ? gl.lastScale() : 1,
      blurActive: lastFrameBlurred,
      motion: pacer.snapshot(),
      glInfo: usingGL && gl && gl.renderInfo
        ? gl.renderInfo()
        : { scale: 1, targetW: canvas.width, targetH: canvas.height, canvasW: canvas.width, canvasH: canvas.height, mode: '2d', initError: getLastGlInitError() },
      panDist,
      ...stats,
      V: V.slice(),
      base: base.slice(),
      sel,
      turned: bRev,
      shapes: des.length,
      home: home && home.slice(),
      // (no glued edge is ever brought out here: the outlined tile and its note were taken out, Sun 13 Dec 2026)
      hot: null,
      edges: [],
    }),
  };
  return api;
}
