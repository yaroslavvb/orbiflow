// fluid-domain-splats.js — what a hand lays on the fluid's piece: how wide a stroke is on the screen, a stroke's splats, their
// echoes under "Time + Color", and the splats a fresh piece opens with. Folding, frames, copies, remaps and substeps have
// files of their own, given out here too. Pure ES module (zero DOM/WebGL).

import { I3, unitPt, mul, apply, toDisc, dist } from './hyp.js';
import { turnInk, turnInkBack, inkOfCode, wheelCode } from './color-sym.js';
import { sdist } from './sphere.js';
import { sphereScaleAt } from './sphere-chart.js';
import { scaleAt as chartScaleAt } from './chart.js';
import { computeBrushNormalization } from './fluid-quality.js';
import { euclidScaleAt, ringCopies, ringPeriodOf } from './euclid-chart.js';
import { strokeNearer } from './fluid-ring-round.js';
import { invE } from './euclid-model.js';
import { tcMoves, tcLocate } from './tc-kernel.js';
import { flowOf, permMul, permShift } from './tc-group.js';
import { inkLater, sheetsOf } from './tc-inks.js';
import { dot3, norm3, transpose3, apply3 } from './gl-math.js';
import { safeFromDisc, nearbySplatCopiesS, pushforwardVel, nearbySplatCopies, codeCopies } from './fluid-domain-copies.js';
import { picToDomMatrix } from './fluid-domain-frame.js';
import { foldPoint } from './fluid-domain-fold.js';
import { torusUv, wrap01 } from './fluid-domain-flat.js';
export { Seen, acquireSeen, releaseSeen } from './fluid-domain-seen.js';
export { foldPoint, foldSpherePoint } from './fluid-domain-fold.js';
export { MAX_SPLAT_COPIES, nearbySplatCopiesS, tangentBasis, pushforwardVel, nearbySplatCopiesS2, nearbySplatCopies, nearbySplatCopies2 } from './fluid-domain-copies.js';
export { picToDomMatrix, picToDomBefore, picToDomBeforeExact } from './fluid-domain-frame.js';
export { tcLatticeRemap, unimodularLatticeRemap } from './fluid-domain-remap.js';
export { fluidSubstepsForQueue, buildSubstepSplatQueue } from './fluid-substeps.js';

const MAX_SPEED = 14;

function clampSpeed(vx, vy, maxSpd = MAX_SPEED) {
  const s = Math.hypot(vx, vy);
  if (!(s > maxSpd)) return [vx, vy];
  const k = maxSpd / s;
  return [vx * k, vy * k];
}

function clampSpeed3(v, maxSpd = MAX_SPEED) {
  const s = Math.hypot(v[0], v[1], v[2]);
  if (!(s > maxSpd)) return v;
  const k = maxSpd / s;
  return [v[0] * k, v[1] * k, v[2] * k];
}

const blend3 = (p0, p1, a, b) => [a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]];
/** The point a part t of the way from p0 to p1, which stand d apart: `sine` is the geometry's, and `onto` puts a point back on its surface. */
function between(sine, onto, p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return onto(blend3(p0, p1, 1 - t, t));
  const sd = sine(d);
  return onto(blend3(p0, p1, sine((1 - t) * d) / sd, sine(t * d) / sd));
}
const interpS2 = (p0, p1, d, t) => between(Math.sin, norm3, p0, p1, d, t);
const interpHyp = (p0, p1, d, t) => between(Math.sinh, unitPt, p0, p1, d, t);

/**
 * Target CSS-pixel brush radius for a canvas of size W x H.
 */
export function brushTargetPx(W, H) {
  return Math.max(11, Math.min(20, 0.028 * Math.min(W || 400, H || 400)));
}

/** Flat-tile brush cap fraction of tile inradius (keeps strokes crisp on wallpapers like 632). */
export const FLAT_PEN = 0.24;

/** Approximate tile inradius (~0.4 * sqrt(cell_area / |syms|)), or 0 for rosettes. */
export function flatTileInradius(domain) {
  if (!domain || domain.kind !== 'E' || domain.rosette || !Array.isArray(domain.e1) || !Array.isArray(domain.e2)) return 0;
  const cell = Math.abs(domain.e1[0] * domain.e2[1] - domain.e1[1] * domain.e2[0]);
  const copies = Math.max(1, Array.isArray(domain.syms) ? domain.syms.length : 1);
  return cell > 0 ? 0.4 * Math.sqrt(cell / copies) : 0;
}

/**
 * How many CSS pixels a unit of the surface takes on the screen at `p`, as the view's options say it (the same
 * reading viewSplatRadius makes); 0 where they do not say.
 */
export function viewScale(domain, p, opts = null) {
  if (!domain || !opts) return 0;
  let k;
  if (typeof opts.scaleAt === 'function') {
    k = opts.scaleAt(p);
  } else if (domain.kind === 'H' && opts.geom) {
    k = chartScaleAt(opts.geom, p);
  } else if (domain.kind === 'S') {
    k = opts.sphereGeom ? sphereScaleAt(opts.sphereGeom, p) : (opts.scaleS || opts.originScale);
  } else if (domain.kind === 'E' && opts.euclidGeom) {
    k = euclidScaleAt(opts.euclidGeom, p);
  } else {
    k = opts.scaleE;
  }
  return k > 1e-6 ? k : 0;
}

/**
 * Intrinsic splat radius at hyperboloid/plane point `p` matching `opts.targetPx` on screen,
 * falling back to `domain.splatRadius * radiusScale` when `opts.targetPx` is absent.
 */
export function viewSplatRadius(domain, p, opts = null) {
  const radiusScale = opts && opts.radiusScale > 0 ? opts.radiusScale : 1;
  if (!domain || !opts || !(opts.targetPx > 0)) {
    return (domain ? domain.splatRadius : 0.14) * radiusScale;
  }
  const k = viewScale(domain, p, opts);
  if (!(k > 1e-6)) return domain.splatRadius * radiusScale;
  const want = (opts.targetPx * radiusScale) / k;
  let rMax = Math.min(0.32, Math.max(domain.splatRadius * 1.8, 0.16)) * Math.max(1, radiusScale);
  if (domain.kind === 'H' && !domain.hasIdeal && domain.rMaxP > 0.05 && domain.rMaxP < 0.45) {
    // Compact small-tile hyperbolic domains (*237, 237, *238, *642, *552): bound brush width
    // against the fundamental polygon's actual hyperbolic inradius so drawing traces fine
    // ribbons inside each tile instead of flooding the entire fundamental domain (Hi-Q 16:42).
    let inrad = domain._inradius;
    if (!(inrad > 0) && Array.isArray(domain.walls) && domain.walls.length > 0) {
      let minD = Infinity;
      for (let i = 0; i < domain.walls.length; i++) {
        const w = domain.walls[i];
        if (w && w.w && w.w[2] > 1) {
          const d = 0.5 * Math.acosh(w.w[2]);
          if (d > 1e-4 && d < minD) minD = d;
        }
      }
      inrad = Number.isFinite(minD) ? minD : domain.rMaxP;
      domain._inradius = inrad;
    }
    const domRef = inrad > 0 ? Math.min(inrad, domain.rMaxP) : domain.rMaxP;
    const domCap = Math.max(0.012, 0.24 * domRef) * Math.max(1, radiusScale);
    if (domCap < rMax) rMax = domCap;
  }
  // Cap Euclidean brush width to FLAT_PEN of tile inradius unless zoomed in past it.
  if (domain.kind === 'E') {
    const capE = FLAT_PEN * flatTileInradius(domain) * Math.max(1, radiusScale);
    if (capE > 0 && capE < rMax) rMax = capE;
  }
  if (radiusScale < 1) rMax *= radiusScale;
  const rMin = 0.006;
  return Math.max(rMin, Math.min(rMax, want));
}

function liftToS2Screen(pt) {
  if (pt.p && pt.p.length >= 3 && Number.isFinite(pt.p[2])) return norm3(pt.p);
  const z = pt.z || pt.p || [0, 0];
  const r2 = z[0] * z[0] + z[1] * z[1];
  if (r2 >= 1) {
    const r = Math.sqrt(r2) || 1;
    return [z[0] / r, z[1] / r, 0];
  }
  return [z[0], z[1], Math.sqrt(1 - r2)];
}

/** The place `pt` of the picture as a point of the surface's geometry: of the hyperboloid, the plane, or the half of the sphere towards the eye. */
const placeOf = (kind, pt) => (kind === 'S' ? liftToS2Screen(pt) : pt.p || (kind === 'E' ? [pt.z[0], pt.z[1], 1] : safeFromDisc(pt.z[0], pt.z[1])));

/** Whether a place lies off what the fluid has of the plane: beyond a frieze's strip, or a rosette's square. */
function offThePiece(domain, x, y) {
  if (domain.frieze && Math.abs(y) > domain.stripHalf * 1.15) return true;
  if (!domain.rosette) return false;
  const [a, b, c, d] = domain.inv;
  return !(Math.abs(a * x + b * y - 0.5) < 0.5 && Math.abs(c * x + d * y - 0.5) < 0.5);
}

/**
 * Generate symmetric splat packets along a pointer stroke (or tap splash) in picture coordinates.
 */
export function strokeSplats(model, domain, fromPt, toPt, colorRgb, opts = {}) {
  if (!fromPt || !toPt || !domain) return [];
  const o = opts || {};
  const zoomNow = [o.zoom, o.geom?.zoom, o.sphereGeom?.zoom, o.euclidGeom?.zoom].find((v) => Number.isFinite(v) && v > 0) || 1;
  const brushNorm = computeBrushNormalization(zoomNow, domain, o.chart);
  const from = placeOf(domain.kind, fromPt), to = placeOf(domain.kind, toPt);
  // (inkScale: the ink is laid this part of the push's reach wide, as a jet's is narrower than its nozzle; 1 or
  //  none: as wide as the push, as strokes were. inkLeastPx: and never narrower on the screen than this many CSS
  //  pixels, nor wider than the push: on a phone the tile bounds the brush, and half of that is a hair)
  const inkPx = o.inkLeastPx > 0 ? viewScale(domain, to, o) : 0;
  const inkOf = (r) => {
    if (!(o.inkScale > 0 && o.inkScale < 1)) return null;
    const least = inkPx > 0 ? Math.min(r, o.inkLeastPx / inkPx) : 0;
    return { dyeRadius: Math.max(0.004, o.inkScale * r, least) };
  };
  const r0 = viewSplatRadius(domain, from, o), r1 = viewSplatRadius(domain, to, o);
  brush.o = o; brush.color = colorRgb; brush.inkOf = inkOf;
  brush.forceScale = (o.forceScale ?? 1) * brushNorm.velGain; brush.alphaGain = brushNorm.alphaGain;
  brush.r1 = r1; brush.rMinStep = Math.min(r0, r1); brush.maxSteps = o.maxSteps ?? (o.targetPx > 0 ? 8 : 6);
  if (domain.kind === 'S') return strokeOnSphere(model, domain, from, to);
  return domain.kind === 'E' ? strokeOnPlane(model, domain, from, to) : strokeOnHyperboloid(model, domain, from, to);
}

// The brush of the stroke at hand (strokeSplats writes it anew): the view's options, the ink and how wide it is laid (`inkOf`), how
// hard it pushes, its radius at the stroke's end and at the narrower one, and in how many steps a stroke is laid at most.
const brush = { o: null, color: null, inkOf: null, forceScale: 1, alphaGain: 1, r1: 0, rMinStep: 0, maxSteps: 0 };
/** In how many steps a stroke of the length d is laid: each under half of the brush's narrower end. */
const stepsOver = (d) => Math.max(1, Math.min(brush.maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * brush.rMinStep))));

function strokeOnSphere(model, domain, p0Scr, p1Scr) {
  const { o, color, forceScale, alphaGain, inkOf } = brush;
  const Vt = transpose3(model.st.view || I3);
  const p0 = norm3(apply3(Vt, p0Scr)), p1 = norm3(apply3(Vt, p1Scr));
  const d = sdist(p0, p1), nSteps = stepsOver(d), out = [];

  for (let k = 1; k <= nSteps; k++) {
    const t0 = (k - 1) / nSteps, t1 = k / nSteps;
    const pA = interpS2(p0, p1, d, t0), pB = interpS2(p0, p1, d, t1);
    const rStep = viewSplatRadius(domain, interpS2(p0Scr, p1Scr, d, t1), o), dStep = sdist(pA, pB);
    let v3 = [0, 0, 0];
    if (dStep > 1e-8) {
      const dp = dot3(pA, pB), spd = Math.min(MAX_SPEED, dStep * 14 * forceScale);
      const dir = norm3([dp * pB[0] - pA[0], dp * pB[1] - pA[1], dp * pB[2] - pA[2]]);
      v3 = clampSpeed3([dir[0] * spd, dir[1] * spd, dir[2] * spd]);
    }
    const splats = nearbySplatCopiesS(domain, pB, v3, rStep);
    out.push({ kind: 'S', splats, copies: splats, color, radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), src: { p: pB, v: v3 } });
  }
  return out;
}

function strokeOnPlane(model, domain, pFrom, pTo) {
  const { o, color, forceScale, alphaGain, inkOf } = brush;
  const Vi = invE(model.st.view);
  const w0 = apply(Vi, pFrom), w1 = apply(Vi, pTo);
  const ringHalf = o.euclidGeom && o.euclidGeom.ringHalf > 0
    ? o.euclidGeom.ringHalf
    : (o.euclidGeom && o.euclidGeom.ringKappa > 0 ? Math.PI * o.euclidGeom.ringKappa : ringCopies(ringPeriodOf(domain)));
  const period = ringHalf * 2;
  let dx = w1[0] - w0[0], pDx = pTo[0] - pFrom[0];
  if (o.chart === 'ring') {
    dx -= Math.round(dx / period) * period;
    pDx -= Math.round(pDx / period) * period;
  }
  const dy = w1[1] - w0[1], pDy = pTo[1] - pFrom[1], d = Math.hypot(dx, dy);
  const nSteps = stepsOver(d), out = [];

  for (let k = 1; k <= nSteps; k++) {
    const t0 = (k - 1) / nSteps, t1 = k / nSteps;
    const ax = w0[0] + t0 * dx, ay = w0[1] + t0 * dy, bx = w0[0] + t1 * dx, by = w0[1] + t1 * dy;
    if (offThePiece(domain, bx, by)) continue;
    const rStep = o.euclidGeom ? viewSplatRadius(domain, [pFrom[0] + t1 * pDx, pFrom[1] + t1 * pDy, 1], o) : brush.r1;
    const [vx, vy] = clampSpeed((bx - ax) * 14 * forceScale, (by - ay) * 14 * forceScale);
    out.push({ kind: 'E', uv: torusUv(domain, bx, by, 0.02), v: [vx, vy], color, radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), src: { p: [bx, by], v: [vx, vy] } });
  }
  return out;
}

function strokeOnHyperboloid(model, domain, from, to) {
  const { o, color, forceScale, alphaGain, inkOf } = brush, { M: picM, colorPerm } = picToDomMatrix(model, domain);
  const { p0, p1, perm: perm0 } = o.geom ? strokeNearer(domain, picM, o.geom, from, to, colorPerm) : { p0: from, p1: to, perm: colorPerm };
  const d = dist(p0, p1), nSteps = stepsOver(d), out = [];
  // Color-symmetric H domains store ink in home-triangle permutation order and carry symPerm for sparks.
  const sym = domain.colorSym && domain.colorSym.basis ? domain.colorSym : null;

  for (let k = 1; k <= nSteps; k++) {
    const t0 = (k - 1) / nSteps, t1 = k / nSteps;
    const pA = interpHyp(p0, p1, d, t0);
    const pB = interpHyp(p0, p1, d, t1);
    const rStep = viewSplatRadius(domain, pB, o);
    const qRawA = apply(picM, pA);
    const qRawB = apply(picM, pB);
    const folded = foldPoint(domain, qRawB, 48, perm0);
    const qA = apply(folded.M, qRawA);
    qA[2] = Math.hypot(1, qA[0], qA[1]);
    const qB = folded.q;
    const zA = toDisc(qA);
    const zB = toDisc(qB);
    const conf = 2 / Math.max(0.04, 1 - (zB[0] * zB[0] + zB[1] * zB[1]));
    const [vx, vy] = clampSpeed((zB[0] - zA[0]) * conf * 14 * forceScale, (zB[1] - zA[1]) * conf * 14 * forceScale);
    const copies = nearbySplatCopies(domain, qB, [vx, vy], rStep);
    if (sym) {
      codeCopies(domain, copies, folded.colorPerm[2]);
      const src = domain.times ? { src: { q: qB, v: [vx, vy] } } : null;   // (under an assignment there may be copies at other times: strokeEchoes)
      out.push({ kind: 'H', copies, color: turnInkBack(sym, color, folded.colorPerm), radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), symPerm: folded.colorPerm, ...src });
      continue;
    }
    out.push({ kind: 'H', copies, color, radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), src: { q: qB, v: [vx, vy] } });
  }
  return out;
}

/**
 * A stroke's splat again, as the symmetry M of the fluid's own model carries it (a matrix of the plane, the sphere
 * or the hyperboloid, as tc-kernel.js gives them): its place, and the way it pushes, carried by M and brought back
 * into the fluid's piece. For "Time + Color": what is drawn in one copy of the surface is laid in the copies of
 * another kind too, a part of the period later (fluid-paint.js). `s`: a splat of strokeSplats, which remembers where
 * it was laid (`src`). Null where it cannot be laid (no record; off a frieze's strip; a piece coloured by
 * color-sym.js, whose strokes are carried by that module's own rule).
 * `back`: the symmetry turns time round. A stroke pushes the way the pencil goes, and in the copy the pencil goes
 * the other way along the carried line (the copies of the stroke's splats fall due in the stroke's order turned
 * round: strokeEchoes): so the push is the carried one, turned round.
 */
export function strokeEcho(domain, s, M, back = false) {
  if (!domain || !s || !s.src || !M || (domain.colorSym && !domain.times)) return null;
  if (back) s = { ...s, src: { ...s.src, v: s.src.v.map((x) => -x) } };
  if (s.kind === 'E' && domain.kind === 'E') {
    const [px, py] = s.src.p, [vx, vy] = s.src.v;
    const bx = M[0] * px + M[1] * py + M[2], by = M[3] * px + M[4] * py + M[5], wx = M[0] * vx + M[1] * vy, wy = M[3] * vx + M[4] * vy;
    if (offThePiece(domain, bx, by)) return null;
    return { ...s, uv: torusUv(domain, bx, by, 0.02), v: [wx, wy], src: { p: [bx, by], v: [wx, wy] } };
  }
  if (s.kind === 'S' && domain.kind === 'S') {
    const p = norm3(apply3(M, s.src.p)), v = apply3(M, s.src.v), splats = nearbySplatCopiesS(domain, p, v, s.radius);
    return { ...s, splats, copies: splats, src: { p, v } };
  }
  if (s.kind === 'H' && domain.kind === 'H') {
    // (carried by M, then folded back into the piece: the push goes with the place both times)
    const there = pushforwardVel(M, toDisc(s.src.q), s.src.v), f = foldPoint(domain, there.qTo, 48), back = pushforwardVel(f.M, there.zTo, there.vTo);
    return { ...s, copies: codeCopies(domain, nearbySplatCopies(domain, f.q, back.vTo, s.radius)), src: { q: f.q, v: back.vTo }, ...(domain.times ? { symPerm: f.colorPerm } : null) };
  }
  return null;
}

/**
 * "Time + Color", the pencil: when and where a stroke's splats are laid again so that the film keeps the
 * assignment's law. The fluid's piece holds one copy of the surface for each kind of copy the assignment tells
 * apart; a symmetry that carries a copy of one kind onto a copy of another costs so many parts of the period and
 * moves the colours on so, and carries the picture into the picture that much later, in those colours. So a splat
 * laid in a copy of one kind is laid again in the copy of every other kind, as the symmetry carries it: after that
 * symmetry's own wait (at once where it costs no time), and in the colour its permutation gives.
 * Returns [{ wait (seconds of the Jets' clock), kind (the copy's), perm (how the colours go, by number: a thing of
 * the colour c in the stroke's copy is of the colour perm[c] there; null where the assignment has no colours),
 * s (the splat to lay then, in the stroke's own ink: the caller turns the ink) }], soonest first.
 * None where no assignment is on.
 *
 * `now`: the time the splats were laid at, in seconds, by the clock of the picture the copies stand in: the Jets'
 * under the Jets, the scrolls' own over the Clocks (fluid-paint.js, echoNow). A symmetry that turns time round
 * carries what is laid at the time t into the time −t + its offset, so its wait is not one number: it is that time
 * less now, counted round the period, and what was laid later comes sooner. The copy of a whole stroke is then the
 * stroke drawn backwards. Such a splat says so (`back`): where the fluid has jets that catch, the film brings that copy (fluid-feed.js, echoes).
 *
 * Where time by itself moves the colours everything comes again with each beat, in the next colours. So a copy waits a part of a beat at the most, and has the colours that it
 * has then (tc-group.js, flowOf): of one whose time runs backwards, as many steps on as there are beats between its first time of all and the one that comes.
 */
export function strokeEchoes(domain, splats, now = 0) {
  const tc = domain && domain.tc, out = [];
  if (!tc || !(tc.N > 1) || !splats) return out;
  if (sheetsOf(domain)) return echoesOnSheets(domain, splats);
  const N = tc.N, T = tc.period, flow = flowOf(tc), since = Number.isFinite(now) ? now : 0, round = (x) => (T > 0 ? ((x % T) + T) % T : 0);
  // (where the colours are carried over the walls, tc-inks.js, the piece holds a copy for each time, and the others show the stroke by themselves: `at`, the times that have been laid)
  const { times, colorSym: sym } = domain;
  for (const s of splats) {
    if (!s || !s.src) continue;
    // (the copies are told in the frame of the surface's own piece: fluid-domain-kernel.js, openDomainH)
    const mid = s.kind === 'H' && domain.mid ? domain.mid : null;
    const x = s.kind === 'E' ? [s.src.p[0], s.src.p[1], 1] : s.kind === 'H' ? (mid ? apply(domain.midInv, s.src.q) : s.src.q) : s.src.p;
    const here = tcLocate(tc, x).vi, at = [flow[here].t];
    for (const mv of tcMoves(tc, x)) {
      if (mv.vi === here) continue;
      if (times) { const { t } = flow[mv.vi]; if (times.N === 1 || at.includes(t)) continue; at.push(t); }
      // (the symmetry that carries the stroke's copy onto this one: the value of this copy after the inverse of that one's)
      const rel = flow[tc.mul[mv.vi * N + tc.inv[here]]];
      const echo = strokeEcho(domain, s, mid ? mul(mul(mid, mv.M), domain.midInv) : mv.M, !!rel.r);
      const lag = tc.m > 1 ? (rel.t / tc.m) * T : 0;
      if (echo && rel.r) echo.back = true;
      if (echo && times) {
        const there = (rgb) => rgb && turnInkBack(sym, turnInk(sym, rgb, inkOfCode(sym, wheelCode(rel.p))), echo.symPerm);
        echo.color = there(echo.color);
        if (echo.sparkTint) echo.sparkTint = there(echo.sparkTint);
      }
      const one = echo && { wait: rel.r ? round(lag - 2 * (Number.isFinite(now) ? now : 0)) : lag, kind: mv.vi, perm: tc.n > 1 && !times ? rel.p.slice() : null, s: echo };
      // (where that is so many beats after its first time of all, its colours are as many steps on)
      if (one && rel.r && tc.step) one.perm = permMul(permShift(tc.n, tc.step * Math.round((one.wait - lag + 2 * since) / T)), rel.p);
      if (one) out.push(one);
    }
  }
  return out.sort((a, b) => a.wait - b.wait);
}

/**
 * The same where each time has a sheet (fluid-sheets.js): the stroke's splat at its own place, on each of the other sheets, so many steps later as that is on. Its ink is kept as the piece has it at home, and so it is the same on all of them. (Of a period of several
 * beats, in each of which it comes: it comes there first in the part of a beat that is over the whole ones, in the ink of so many beats before.)
 */
function echoesOnSheets(domain, splats) {
  const { times: { N, first }, tc: { period, beats = 1 } } = domain, out = [];
  for (const s of splats) if (s?.src) for (let k = 1; k < N; k++) {
    const on = (x) => (x + k) % N, copies = s.copies.map((c) => ({ ...c, s: on(c.s) })), whole = Math.floor((k * beats) / N), ink = (rgb) => inkLater(domain, rgb, -whole);
    const inks = whole ? { color: ink(s.color), ...(s.sparkTint ? { sparkTint: ink(s.sparkTint) } : null) } : null;
    out.push({ wait: ((k * beats) / N - whole) * period, kind: first[on(s.symPerm[2])], perm: null, s: { ...s, copies, symPerm: [s.symPerm[0], s.symPerm[1], on(s.symPerm[2])], ...inks } });
  }
  return out.sort((a, b) => a.wait - b.wait);
}

const STARTER_COLORS = [
  [0.06, 0.84, 0.94],
  [0.98, 0.42, 0.14],
  [0.14, 0.90, 0.54],
  [0.86, 0.28, 0.96],
  [0.98, 0.78, 0.12],
  [0.24, 0.56, 0.98],
];

function sphereBasisAt(p0) {
  const ref = Math.abs(p0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = norm3([p0[1] * ref[2] - p0[2] * ref[1], p0[2] * ref[0] - p0[0] * ref[2], p0[0] * ref[1] - p0[1] * ref[0]]);
  const e2 = norm3([p0[1] * e1[2] - p0[2] * e1[1], p0[2] * e1[0] - p0[0] * e1[2], p0[0] * e1[1] - p0[1] * e1[0]]);
  return { e1, e2 };
}

/** Generate symmetric starter splats inside the domain so Fluid immediately flows and swirls. */
export function starterSplats(domain, count = 4, opts = {}) {
  const n = Math.max(1, count | 0);
  const defaultR = domain.kind === 'H' && domain.rMaxP > 0.05 && domain.rMaxP < 0.45
    ? Math.max(0.024, Math.min(domain.splatRadius, 0.14 * domain.rMaxP))
    : domain.splatRadius;
  const splatR = Number.isFinite(opts?.radius) && opts.radius > 0 ? opts.radius : defaultR;
  const out = [];

  if (domain.kind === 'S') {
    const p0 = norm3(domain.p0 || [0, 0, 1]), { e1, e2 } = sphereBasisAt(p0);
    const radOff = Math.min(0.38, Math.max(0.05, 1.5 * splatR));
    const spd = 4.6 * Math.min(1.0, Math.max(0.45, Math.sqrt(4 / Math.max(1, (domain.group || []).length))));
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.37, rk = radOff * (0.85 + 0.25 * (k % 2)), ca = Math.cos(ang), sa = Math.sin(ang);
      const rx = ca * e1[0] + sa * e2[0], ry = ca * e1[1] + sa * e2[1], rz = ca * e1[2] + sa * e2[2];
      const pRaw = norm3([p0[0] + rk * rx, p0[1] + rk * ry, p0[2] + rk * rz]);
      const ux = -sa * e1[0] + ca * e2[0], uy = -sa * e1[1] + ca * e2[1], uz = -sa * e1[2] + ca * e2[2];
      const vTmp = [0.94 * ux - 0.34 * rx, 0.94 * uy - 0.34 * ry, 0.94 * uz - 0.34 * rz];
      const dv = dot3(vTmp, pRaw);
      const vDir = norm3([vTmp[0] - dv * pRaw[0], vTmp[1] - dv * pRaw[1], vTmp[2] - dv * pRaw[2]]);
      const splats = nearbySplatCopiesS(domain, pRaw, [vDir[0] * spd, vDir[1] * spd, vDir[2] * spd], splatR);
      out.push({ kind: 'S', splats, copies: splats, color: STARTER_COLORS[k % STARTER_COLORS.length], radius: splatR });
    }
    return out;
  }

  if (domain.kind === 'E') {
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.41, tx0 = -Math.sin(ang), ty0 = Math.cos(ang);
      const wx = domain.e1[0] * tx0 + domain.e2[0] * ty0, wy = domain.e1[1] * tx0 + domain.e2[1] * ty0;
      const wLen = Math.hypot(wx, wy) || 1;
      out.push({
        kind: 'E',
        uv: [wrap01(0.5 + (domain.frieze ? 0.22 : 0.24) * Math.cos(ang)), domain.frieze ? 0.5 + 0.18 * Math.sin(ang) : wrap01(0.5 + 0.24 * Math.sin(ang))],
        v: [(wx / wLen) * 5.5, (wy / wLen) * 5.5],
        color: STARTER_COLORS[k % STARTER_COLORS.length], radius: splatR,
      });
    }
    return out;
  }

  const baseR = domain.rMaxP > 0.08
    ? Math.min(0.52, 0.46 * domain.rMaxP)
    : Math.min(0.42, 0.48 * Math.min(domain.domHalf ? domain.domHalf[0] : 0.9, domain.domHalf ? domain.domHalf[1] : 0.9));
  const spd = 5.4 * (domain.rMaxP > 0.05 ? Math.min(1.0, Math.max(0.42, domain.rMaxP / 0.55)) : 0.85);
  for (let k = 0; k < n; k++) {
    const ang = (k * 2 * Math.PI) / n + 0.37, rk = baseR * (0.85 + 0.24 * (k % 2));
    const folded = foldPoint(domain, safeFromDisc(rk * Math.cos(ang), rk * Math.sin(ang)));
    const zIn = toDisc(folded.q), r = Math.hypot(zIn[0], zIn[1]);
    const ux = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang), uy = r > 1e-4 ? zIn[0] / r : Math.cos(ang);
    const rx = r > 1e-4 ? -zIn[0] / r : -Math.cos(ang), ry = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const copies = nearbySplatCopies(domain, folded.q, [spd * (0.94 * ux + 0.34 * rx), spd * (0.94 * uy + 0.34 * ry)], splatR);
    out.push({ kind: 'H', copies, color: STARTER_COLORS[k % STARTER_COLORS.length], radius: splatR });
  }
  return out;
}
