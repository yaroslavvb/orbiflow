// fluid-domain-frame.js — the motion that takes the picture to the fluid's piece, now and a frame ago, and how far the picture
// went between the two.

import { I3, ORIGIN, mul, apply, inv, flipOf, toDisc, fromDisc, tidy } from './hyp.js';
import { goneSince, heldView } from './slider-hold.js';
import { shiftOf } from './flat.js';
import { invE } from './euclid-model.js';
import { geometry, pantsFrom, tubeAt } from './tree.js';
import { inkHome, crossInk } from './color-sym.js';
import { sheetStep } from './sphere-chart.js';
import { tcStandAgain, tcViewInto } from './tc-kernel.js';
import { transpose3, mul3, maxAbsDiff3 } from './gl-math.js';
import { bestFoldWall } from './fluid-domain-fold.js';

/**
 * Picture-to-domain transport matrix (bounded near the domain origin even after large panning). at: which place of the picture lies in the piece by it, and not in a copy; without a word its middle.
 */
export function picToDomMatrix(model, domain, at = ORIGIN) {
  if (domain.kind === 'S') {
    return {
      kind: 'S',
      view: model.st.view.slice(),
      peircePan: model.st.peircePan ? model.st.peircePan.slice() : [0, 0],
      sheet: model.st.stand === 'lee' || model.st.stand === 'mercator' ? model.st.stand : 'peirce',
    };
  }
  if (domain.kind === 'E') {
    const { st } = model, Vi = invE(st.view);
    // (under a slider the piece may be of the shape of a moment ago, and lies in the picture as that shape would: what the slider leaves where it is stands in both. flat.js, reshapeFlat)
    if (domain.len !== undefined && st.len > 0 && (st.len !== domain.len || st.tw !== domain.tw)) {
      const [x, y] = shiftOf(st.view, st.heldAt || [0, 0], st, domain);
      Vi[2] -= x; Vi[5] -= y;
    }
    return { kind: 'E', Vi };
  }
  const geo = model.geo || geometry(model.st);
  const { M: pants, on } = pantsIn(model.st, geo, domain);
  let T = mul(domain.tc ? domain.tc.base.C0 : domain.C0, inv(pants));
  // (a colouring or a timing is on, tc-kernel.js: the fluid's piece is several copies of the surface's own, and the
  // view keeps to the copy it stands on while the page moves it from tile to tile. `mid`: that piece may have a middle
  // of its own, fluid-domain-kernel.js, openDomainH)
  if (domain.tc) { T = tcViewInto(domain.tc, T, on); if (domain.mid) T = mul(domain.mid, T); }
  const walls = domain.walls || [];
  // (∗238c keeps the colours of its tile with its state. Under an assignment tcViewInto has gone to the copy already, whose colours are told from the piece's own: tc-inks.js)
  let colorPerm = domain.colorSym ? ((!domain.tc && model.st && model.st.colorPerm) || inkHome(domain.colorSym)).slice() : null;
  for (let s = 0; s < 64; s++) {
    const bestWall = bestFoldWall(walls, ...(at === ORIGIN ? [T[2], T[5], T[8]] : apply(T, at)));
    if (!bestWall) break;
    T = tidy(mul(bestWall.gInv, T));
    if (colorPerm && bestWall.colorSwap) colorPerm = crossInk(domain.colorSym, colorPerm, bestWall.colorSwap);
  }
  T = tidy(T);
  return { kind: 'H', M: T, flip: flipOf(T) < 0, ...(colorPerm ? { colorPerm } : null) };
}

/**
 * Where the pair of pants that the piece stands on is in the picture: { M, and `on`, by whose word the copy is told that this one is on (tc-kernel.js, tcStanding) }. Under a slider the piece may be of the shape of a while ago
 * (slider-pace.js). It lies as that shape would then, by the slider's own hold: so the ink in the middle stays there with all the rest, and need not be brought back each time that a new piece is made. (Until Sun 27 Dec
 * 2026 it went with the frame of its pants, some 11 px in ten pictures of a quick Length.) So it does as a hand takes the picture along meanwhile, or the page turns it on the band, and as the slider is let go of: the page has the
 * picture told from the tile at its own middle then, and in one that is zoomed in that is another than the one that stands in the middle of the pane.
 */
function pantsIn(st, geo, { geo: its, domPants, len, waist, tc }) {
  if (len !== undefined) { const now = st.cuts[1].len; return { M: len === now ? geo.M[domPants] : tubeAt(st, st.heldAt ?? ORIGIN, len, now), on: st }; }
  const held = st._held, round = tc ? tc.base.waist : waist;
  if (held?.now !== st.view || !its || its.st !== st || its._cutsVer === geo._cutsVer) return { M: geo.M[domPants], on: st };
  const S = goneSince(held), on = held.step ? (held.on ??= {}) : st;
  if (held.step) tcStandAgain(on, held.stood);
  // (22f is all funnel too: its one tile stands on the waist, with its middle at the same share of the way round in every shape. So it lies as a tube does, and what a hand slides the picture by is the same share of the round on the piece as on the surface: so the
  //  ring and the strip show it, fluid-ring-round.js, ownScale. By the hand's own way a slide of 140 px, right after a pull by a fifth, left the ink 27 px beside the cone points, and there the window's stayed on a print that is stopped. Found Wed 30 Dec 2026)
  const view = round ? tubeAt({ view: S ? mul(S, held.view) : held.view }, held.at, round, Object.values(st.cuts)[0].len) : heldView(held, its.hex[held.root]);
  return { M: pantsFrom(its, held.root, S && !round ? mul(S, view) : view)[domPants], on };
}

/**
 * Where that pair stands for a piece of the shape that the surface has now as well as for one of a moment ago, told from the same tile for the two (fluid-domain-slide.js): from the one that the slider's hold goes by, though the page has the
 * picture told from another one since.
 */
export function standsAt(model, domain) {
  const { st } = model, geo = model.geo || geometry(st), held = st._held, isNow = domain.geo?._cutsVer === geo._cutsVer;
  return isNow && held?.step && held.now === st.view ? pantsFrom(geo, held.root, mul(st.view, inv(held.step)))[domain.domPants] : pantsIn(st, geo, domain).M;
}

/** Points of the picture by which a travel is measured: its middle and four round it. */
const RING_06 = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
const RING_14 = [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]];

function travelE(A, B, lim) {
  const V = invE(B);
  let t = 0;
  for (const z of RING_14) {
    const x = A[0] * z[0] + A[1] * z[1] + A[2], y = A[3] * z[0] + A[4] * z[1] + A[5];
    const d = Math.hypot(V[0] * x + V[1] * y + V[2] - z[0], V[3] * x + V[4] * y + V[5] - z[1]);
    if (!(d <= lim)) return -1;
    if (d > t) t = d;
  }
  return t;
}

function travelS(A, B, lim) {
  let t = 0;
  for (const z of RING_06) {
    const p = [z[0], z[1], Math.sqrt(Math.max(0, 1 - z[0] * z[0] - z[1] * z[1]))];
    const w = [A[0] * p[0] + A[3] * p[1] + A[6] * p[2], A[1] * p[0] + A[4] * p[1] + A[7] * p[2], A[2] * p[0] + A[5] * p[1] + A[8] * p[2]];
    const d = Math.hypot(B[0] * w[0] + B[1] * w[1] + B[2] * w[2] - z[0], B[3] * w[0] + B[4] * w[1] + B[5] * w[2] - z[1]);
    if (!(d <= lim)) return -1;
    if (d > t) t = d;
  }
  return t;
}

function peircePanStep(nowPan, wasPan, maxPanD, travel, sheet = 'peirce') {
  let panBefore = wasPan ? wasPan.slice() : [0, 0];
  let bestTravel = travel;
  if (nowPan && wasPan) {
    const [dux, duy] = sheetStep(sheet, nowPan, wasPan);
    const panD = Math.hypot(dux, duy);
    if (maxPanD > 0 && panD > maxPanD) return null;
    panBefore = [nowPan[0] + dux, nowPan[1] + duy];
    bestTravel = Math.max(bestTravel, panD * 0.55);
  }
  return { panBefore, travel: bestTravel };
}

/** Of the copies of the frame before by the piece's walls, the one the picture went the shortest way from: { kind, M, travel }, or null beyond half the picture. */
function nearestBeforeH(now, was, domain) {
  const pts = RING_06.map((z) => ({ z, q: apply(now.M, fromDisc(z[0], z[1])) }));
  // (a point of the disc, z: what stands there now stood at inv(B) M z a frame ago)
  const tryB = (B, lim) => {
    const Bi = inv(B);
    let t = 0;
    for (const { z, q } of pts) { const w = toDisc(apply(Bi, q)), d = Math.hypot(w[0] - z[0], w[1] - z[1]); if (!(d <= lim)) return -1; if (d > t) t = d; }
    return t;
  };
  let best = was.M, travel = tryB(was.M, 0.5);
  const walls = (domain && domain.walls) || [];
  if (!walls.length || (travel >= 0 && travel < 1e-9)) return travel < 0 ? null : { kind: 'H', M: best, travel };
  const c = apply(now.M, ORIGIN), d0 = Math.acosh(Math.max(1, c[2]));
  const same = (A, B) => { for (let i = 0; i < 9; i++) if (Math.abs(A[i] - B[i]) > 1e-6 * (1 + Math.abs(A[8]))) return false; return true; };
  for (const [reach, enough, most] of [[0.2, 0.2, 40], [0.6, 0.5, 72]]) {
    const lim = Math.cosh(d0 + 2 * reach), seen = [I3];
    let level = [{ h: I3, u: c }];
    for (let depth = 0; depth < 4 && level.length && seen.length < most; depth++) {
      const next = [];
      for (const node of level) {
        for (const wall of walls) {
          if (seen.length >= most) break;
          const u = apply(wall.gInv, node.u);
          if (!(u[2] <= lim)) continue;
          const h = mul(node.h, wall.g);
          if (seen.some((x) => same(x, h))) continue;
          seen.push(h);
          const B = tidy(mul(h, was.M)), t = tryB(B, travel < 0 ? 0.5 : travel);
          if (t >= 0 && (travel < 0 || t < travel)) { travel = t; best = B; }
          next.push({ h, u });
        }
      }
      level = next;
    }
    if (travel >= 0 && travel <= enough) break;
  }
  return travel < 0 ? null : { kind: 'H', M: best, travel };
}

/**
 * Reproject the prior frame's `picToDomMatrix` (`was`) beside `now` across deck-group copies (accounting for
 * wall jumps), returning `{ ..., travel }` or null on cross-kind / huge-jump discontinuities.
 */
export function picToDomBefore(now, was, domain = null) {
  if (!now || !was || now.kind !== was.kind) return null;
  if (now.kind === 'H') return now.M && was.M ? nearestBeforeH(now, was, domain) : null;
  if (now.kind === 'E') {
    if (!now.Vi || !was.Vi) return null;
    const travel = travelE(now.Vi, was.Vi, 1.2);
    return travel < 0 ? null : { kind: 'E', Vi: was.Vi, travel };
  }
  if (now.kind === 'S') {
    if (!now.view || !was.view) return null;
    const travel = travelS(now.view, was.view, 0.72);
    if (travel < 0) return null;
    const pan = peircePanStep(now.peircePan, was.peircePan, 1.4, travel, now.sheet);
    if (!pan) return null;
    return { kind: 'S', view: was.view, peircePan: pan.panBefore, travel: pan.travel };
  }
  return null;
}

function psuToSO21Local(g) {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const n2 = ar * ar + ai * ai - br * br - bi * bi;
  const k = n2 > 1e-30 ? 1 / Math.sqrt(n2) : 1;
  const a0 = ar * k, a1 = ai * k, b0 = br * k, b1 = bi * k;
  const a2r = a0 * a0 - a1 * a1, a2i = 2 * a0 * a1;
  const b2r = b0 * b0 - b1 * b1, b2i = 2 * b0 * b1;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (a0 * b0 - a1 * b1),
    a2i + b2i, s * (a2r - b2r), 2 * (a0 * b1 + a1 * b0),
    2 * (a0 * b0 + a1 * b1), s * 2 * (a0 * b1 - a1 * b0), a0 * a0 + a1 * a1 + b0 * b0 + b1 * b1,
  ];
}

const isList = (x) => Array.isArray(x) || ArrayBuffer.isView(x);
const finite9 = (M) => { for (let i = 0; i < 9; i++) if (!Number.isFinite(M[i])) return false; return true; };

/**
 * Exact frame-delta counterpart to `picToDomBefore` using `exactStepMat` (prevents small-domain tile aliasing): the
 * step as a matrix of the geometry, or a record that holds one. Where the step says nothing of this geometry, it is
 * searched for as picToDomBefore does.
 */
export function picToDomBeforeExact(now, was, exactStepMat, domain = null) {
  if (!now) return null;
  if (was && was.kind !== now.kind) return null;
  if (exactStepMat == null) return picToDomBefore(now, was, domain);
  const before = now.kind === 'H' ? exactBeforeH(now, exactStepMat)
    : now.kind === 'E' ? exactBeforeE(now, exactStepMat)
    : now.kind === 'S' ? exactBeforeS(now, was, exactStepMat) : null;
  return before === undefined ? picToDomBefore(now, was, domain) : before;
}

// (each: the frame before with how far the picture went; null where the numbers are no frame; undefined where the step says nothing)

function exactBeforeH(now, step) {
  if (!now.M) return null;
  const raw = isList(step) ? step : (step.deltaH || step.S || step.frameAccH || null);
  if (!raw) return undefined;
  const S = raw.length === 9 ? raw : raw.length === 4 || raw.length === 5 ? psuToSO21Local(raw) : null;
  if (!S) return undefined;
  if (!finite9(S)) return null;
  const B = tidy(mul(now.M, S));
  if (!finite9(B)) return null;
  const Bi = inv(B);
  let travel = 0;
  for (const z of RING_06) {
    const q = apply(now.M, fromDisc(z[0], z[1]));
    const w = toDisc(apply(Bi, q));
    const d = Math.hypot(w[0] - z[0], w[1] - z[1]);
    if (!Number.isFinite(d)) return null;
    if (d > travel) travel = d;
  }
  return { kind: 'H', M: B, travel };
}

function exactBeforeE(now, step) {
  if (!now.Vi) return null;
  const raw = isList(step) ? step : (step.deltaE || step.frameAccE || null);
  if (!raw) return undefined;
  const D = raw.length === 4 ? [raw[0], -raw[1], raw[2], raw[1], raw[0], raw[3], 0, 0, 1] : raw.length === 9 ? raw : null;
  if (!D) return undefined;
  if (!finite9(D)) return null;
  const B = mul3(now.Vi, D);
  if (!finite9(B)) return null;
  const travel = travelE(now.Vi, B, Infinity);
  return travel < 0 ? null : { kind: 'E', Vi: B, travel };
}

function exactBeforeS(now, was, step) {
  if (!now.view) return null;
  const viewBefore = sphereViewBefore(now, was, step);
  if (!viewBefore || viewBefore.length < 9) return undefined;
  if (!finite9(viewBefore)) return null;
  const travel = travelS(now.view, viewBefore, Infinity);
  if (travel < 0) return null;
  const said = !isList(step) && typeof step === 'object' && (step.prevPeircePan || step.peircePan);
  const pan = peircePanStep(now.peircePan, said || (was && was.peircePan) || null, 0, travel, now.sheet);
  return { kind: 'S', view: viewBefore.slice(), peircePan: pan.panBefore, travel: pan.travel };
}

/** The globe's view a frame ago, as the step has it: the view itself, or the turn since. */
function sphereViewBefore(now, was, step) {
  if (isList(step)) {
    if (step.length !== 9) return null;
    // (a turn, where it takes the view of then to the view of now; else it is that view)
    if (was && was.view && !(maxAbsDiff3(step, was.view) < 1e-4) && maxAbsDiff3(mul3(step, was.view), now.view) < 1e-4) return mul3(transpose3(step), now.view);
    return step;
  }
  if (typeof step !== 'object') return null;
  if (step.prevView || step.view) return step.prevView || step.view;
  const R = step.deltaS || step.R;
  if (R) return R.length === 9 ? mul3(transpose3(R), now.view) : null;
  return was && was.view ? was.view : null;
}
