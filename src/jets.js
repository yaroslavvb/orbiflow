// jets.js — Continuous feature-driven fluid nozzles & wells (`fill` vs `glow` looks).
// Places jets/wells on orbifold features (cones, corners, cusps, handles, mirrors, crosscaps, funnels,
// rosette dots, bare surfaces), aiming asymmetrically and lending coarse rim features to inner `moved` stand-ins.
// Pure ES module (zero DOM/WebGL); outputs fluid-gl.js splat packets.

import { mul, apply, mdot, toDisc, horo, rot, coordOn, det, dist, frameToward, ORIGIN } from './hyp.js';
import { det3 } from './gl-math.js';
import { featureScene } from './feature-scene.js';
import { cornerFrame } from './collars-h.js';
import { TileSet, coshGap, tileHere } from './tree.js';
import { featuresOf, sigOf } from './model.js';
import { chiOf } from './signature.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { ROSETTE_CELL } from './euclidean.js';
import { picToDomMatrix, foldPoint, foldSpherePoint, nearbySplatCopies, nearbySplatCopiesS, nearbySplatCopies2, nearbySplatCopiesS2, tangentBasis, MAX_SPLAT_COPIES } from './fluid-domain.js';
import { slotsFor, permCode } from './color-sym.js';
import { tcMoves, tcLocate, tcDepth, tcMirrorBeside, tcColorOf, TC_MAX_JETS } from './tc-kernel.js';

/** Source budgets for one piece, before symmetry copies. */
export const MAX_JETS = 12;
export const MAX_WELLS = 24;
/** Total packet budgets for Time + Color flows with no cone or corner sources. */
export { TC_MAX_JETS };
export const TC_MAX_WELLS = 48;

/** The look, in one place. */
export const TUNE = {
  speed: 28,      // how hard a jet pushes: its stream settles at about this many nozzle radii a second
  apart: 6,       // how far a nozzle stands from its nearest copy, in nozzle radii
  thin: 0.45,     // how much narrower a nozzle may be made to fit its feature's room
  tilt: 0.9,      // how far a cone point's nozzle is turned from straight away from the point (radians)
  ink: 1,         // the ink's thread, as a part of the nozzle's width
  band: 0.55,     // how long one band of a tone lasts (seconds)
  sway: 1,        // how far the jets sway (1: as each kind of feature sets it)
  wide: 1,        // the nozzle's width (1: as the surface's room sets it)
  room: 0.056,    // a nozzle's radius, as a part of the side of the square of surface each jet has to itself
  cusp: 'both',   // a cusp's jets: 'in' (up the cusp), 'out' (into the surface), or 'both'
  pitch: 0.6,     // how far a cusp's jet is turned from straight into the cusp (radians)
  depth: 0.25,    // how far inside its horocycle of length 1 a cusp's nozzle stands
  few: 3,         // a surface of one line and nothing else gets this many jets along it
  up: 1.5,        // a jet that blows up a cusp is at least this fast (the surface's units a second): a cusp is as
                  // deep on a small surface as on a large one
  coarse: 1.0,    // no nozzle where the fluid's grid is coarser than this many nozzle radii
  flare: 1.0,     // how far out from its cuff a funnel counts as room for the jets (the surface's units)
  well: 1.5,      // the well of ink on a point feature: its radius, in nozzle radii (0: no wells)
  wellCoarse: 2,  // no well on a point where a cell of the fluid's grid is wider than this many of the well's radii
  every: 1,       // a well gives its ink once in this many frames (1: every frame, with gentle deposition, no 15 Hz strobe)
  share: 3.2,     // the n streams of a point of order n are 1/n of this many nozzles wide each (never wider than one)
  lean: 0.25,     // where in its wedge a corner's nozzle stands: this part of the way from one mirror to the other
  slant: 0.2,     // how far a corner's nozzle is turned from straight out of the corner, into the wedge (radians)
  spin: 1,        // whether a cone point's nozzle stands off the lines that join the point to its neighbours
  deep: 0,        // cusps fade naturally before infinity: zero synthetic deep wells up the cusp
  bore: 0.6,      // how wide each is (the surface's units: a cusp is the same on every surface)
  brim: 6,        // and where the lowest of them begins: where the cusp is this many nozzle radii round
  out: 1,         // whether a funnel has a second jet, out along its flare
  splay: 0.75,    // on a surface that is all funnel: how far the jets are turned from along the core, out into the flare (radians)
  flash: 0,       // the look: 0 the streams are even (`fill`), 1 they come in flashes (`glow`); setJetLook sets it
  hot: 0.6,       // how white the ink of a flash is at its peak (0: its own colour; the page sets 0 on a light ground)
  sparks: 60,     // in a flash a jet throws off sparks: this many a second at the peak (0: none). The `glow` look only
  sparkKick: 0.9, // how hard they are thrown, as a part of the stream's own speed
  sparkSpread: 1.1, // and how far to either side of the stream (radians)
  sparkWell: 16,  // a well throws this many a second, outwards, while its ink is at its hottest (0: none)
  sparkWellKick: 12, // how hard: this many of the well's radii a second
  sparkSize: 0.19, // a spark's radius, as a part of its nozzle's
  sparkWhite: 0.72, // a spark's colour: this far from its jet's towards white
  sparkDay: 0,    // on a light ground white would not show: the page sets 1 there, and a spark is a drop of its jet's ink
  sparkOff: 0,    // the page sets 1 at its lowest level of quality: none are thrown there (a step is about a fifth dearer with them)
  specks: 5,      // specks afloat in the ink (his note of Sat 5 Dec 2026, 17:22): this many to a unit of the area of the piece of surface the ink is kept on, never more than the engine keeps (0: none)
  speckSize: 0.2, // a speck's radius, as a part of a nozzle's (held between a least and a most, in the surface's units: fluid-loop.js)
  speckLife: 40,  // how long one stays before it comes up at another place (seconds; more or less from one to the next)
  darkPlume: 1, // out-of-sync dark-ink contrast plume strength in the dark half of each cycle (Hi-Q 2026-12-05 15:49)
};
/**
 * What the fluid runs on under the jets (fluid-gl.js, setTuning), for each of the two looks. `fill`: the ink does not
 * fade, and what a jet has filled stays filled; ground that holds little takes thin ink up to seepCap. `glow`: the ink
 * fades to a third in four seconds (0.9955 a sixtieth of a second), and the seep keeps a dim floor under it.
 */
export const JET_LOOKS = {
  fill: { velFade: 0.992, dyeFade: 1, curl: 6, viscosity: JETS_VISCOSITY, seep: 0.1, seepCap: 0.7, seepReach: 2 },
  // Repeated seep replenishes even untouched ground. At 10% the
  // neighbours' colour stayed visible long after a flash had faded.
  // Keep the shared base and zoom floor within ~3 display levels of
  // the ground before lighting, without damping the streams themselves.
  glow: { velFade: 0.992, dyeFade: 0.9955, curl: 6, viscosity: JETS_VISCOSITY, seep: 0.1, seepCap: 0.01, seepReach: 2 },
};
/** The engine's numbers as they stand (the look that is on; tools may change them: fluid-loop.js, jetsTune). This module opens with `fill`, the look its own tests measure; the page opens with `glow` (fluid-loop.js). */
export const JET_ENGINE = { ...JET_LOOKS.fill };
/** Put a look on: the engine's numbers and the way the jets stream. Gives back the look's name (`glow` unless `fill` is asked). */
export function setJetLook(name) {
  const k = name === 'fill' ? 'fill' : 'glow';
  Object.assign(JET_ENGINE, JET_LOOKS[k]);
  TUNE.flash = k === 'glow' ? 1 : 0;
  return k;
}
/** The look that is on. */
export const jetLook = () => (TUNE.flash > 0 ? 'glow' : 'fill');

import { JET_INKS, tcInk } from './ink-palette.js';
export { JET_INKS, tcInk };

/** The hue of a colour (degrees), or null for a gray. */
const hueOf = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!(d > 1e-4)) return null;
  const h = mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (60 * h + 360) % 360;
};
/**
 * An ink of the picture as a copy of another kind shows it ("Time + Color", n colours): the colour number it is
 * nearest to in hue goes where `perm` sends it, and the ink's hue is turned by as much as that takes; how light and
 * how strong it is stay. A gray (the pencil's dark ink, a white spark) has no colour number, and stays.
 *   rgb    the ink, 0 to 1
 *   perm   a thing of the colour c in the stroke's copy is of the colour perm[c] in the other
 */
export function tcRecolour(n, rgb, perm) {
  if (!(n > 1) || !perm || !rgb) return rgb;
  const h = hueOf(rgb[0], rgb[1], rgb[2]);
  if (h === null) return rgb;
  const hues = [];
  let from = -1, least = Infinity;
  for (let c = 0; c < n; c++) {
    const k = tcInk(n, c), hk = hueOf(0.5 * (k.a[0] + k.b[0]), 0.5 * (k.a[1] + k.b[1]), 0.5 * (k.a[2] + k.b[2]));
    hues.push(hk);
    if (hk === null) continue;
    const d = Math.min(Math.abs(hk - h), 360 - Math.abs(hk - h));
    if (d < least) { least = d; from = c; }
  }
  if (from < 0) return rgb;
  const to = perm[from];
  if (to === from || hues[to] === null || hues[to] === undefined) return rgb;
  // (the same colour, its hue turned: lightness and strength kept)
  const mx = Math.max(rgb[0], rgb[1], rgb[2]), mn = Math.min(rgb[0], rgb[1], rgb[2]), d = mx - mn;
  const h2 = ((h + hues[to] - hues[from]) % 360 + 360) % 360, x = h2 / 60, i = Math.floor(x) % 6, f = x - Math.floor(x);
  const p = mn, q = mx - d * f, t = mn + d * f;
  return i === 0 ? [mx, t, p] : i === 1 ? [q, mx, p] : i === 2 ? [p, mx, t] : i === 3 ? [p, q, mx] : i === 4 ? [t, p, mx] : [mx, p, q];
}

const TAU = 2 * Math.PI, I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const transpose = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const invE = (M) => { const a = M[0], b = M[1], x = M[2], c = M[3], d = M[4], y = M[5]; return [a, c, -(a * x + c * y), b, d, -(b * x + d * y), 0, 0, 1]; };
const wrap01 = (x) => { const r = x - Math.floor(x); return r >= 1 || r < 0 ? 0 : r; };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** One step along a frame's heading, in each geometry (a frame's columns: its heading, its left, its place). */
const STEP = {
  H: (d) => { const c = Math.cosh(d), s = Math.sinh(d); return [c, 0, s, 0, 1, 0, s, 0, c]; },
  E: (d) => [1, 0, d, 0, 1, 0, 0, 0, 1],
  S: (d) => { const c = Math.cos(d), s = Math.sin(d); return [c, 0, s, 0, 1, 0, -s, 0, c]; },
};
const SINE = { H: Math.sinh, E: (x) => x, S: Math.sin }, ASINE = { H: Math.asinh, E: (x) => x, S: (x) => Math.asin(Math.min(1, x)) };

/** How far out the scene is listed, in turn, until it holds every feature (hyperbolic surfaces). */
const SCENE_REACH = [3.0, 4.4, 5.8, 7.2];
/** The fluid's grid on a hyperbolic domain, as the engine lays it (fluid-gl.js: 128 cells across on a phone, 160 elsewhere). */
const GRID = 128;
/** How large one cell of that grid is at the point z of the domain's disc, in the surface's own measure. */
export const cellAt = (domain, z) => {
  const h = domain.domHalf || [domain.rBox || 0.9, domain.rBox || 0.9];
  return ((h[0] + h[1]) / GRID) * (2 / (1 - Math.min(0.985, z[0] * z[0] + z[1] * z[1])));
};

/** Rosette nozzle radius and dot-ring distance on the 6-unit open square. */
export const ROSETTE_NOZZLE = 0.13, ROSETTE_RING = 1.6;

/** Fluid nozzle radius scale for domain `domain`. */
export function jetRadius(domain) {
  if (!domain) return 0.05;
  if (domain.kind === 'S') return clamp(0.42 * domain.splatRadius, 0.016, 0.1);
  if (domain.kind === 'E' && domain.rosette) return ROSETTE_NOZZLE;
  if (domain.kind === 'E') return clamp(0.4 * domain.splatRadius, 0.03, 0.06);
  const base = domain.rMaxP > 0.05 && domain.rMaxP < 0.45 ? Math.max(0.03, Math.min(domain.splatRadius, 0.165 * domain.rMaxP)) : domain.splatRadius;
  return clamp(0.42 * base, 0.012, 0.075);
}

/** Nozzle radius scaled by per-jet body area (or domain brush on E, S, or pure-funnel domains). */
export function jetBase(model, domain, count, more = 0) {
  const r = jetRadius(domain);
  if (!domain || domain.kind !== 'H' || !model || model.kind !== 'H') return r;
  const area = bodyArea(model);
  if (!(area > 0.01)) return clamp(domain.splatRadius || r, 0.05, 0.11);
  return clamp(TUNE.room * Math.sqrt((area + Math.max(0, more)) / Math.max(1, count)), 0.012, 0.13);
}

/** The area of a hyperbolic surface's body (its funnels cut off at their cuffs): 0 where it is all funnel, as ff and 22f. */
export function bodyArea(model) {
  if (!model || model.kind !== 'H') return 0;
  try { const chi = chiOf(sigOf(model)); return Math.max(0, -TAU * (chi[0] / chi[1])); } catch { return 0; }
}

// Metric floor for identifying coincident hyperboloid scene copies (accounts for slider drift scaling with h).
const SELF = (h) => Math.max(0.02, 3e-5 * h);

const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];

// Reusable scratch buffers for fast hyperbolic anchor extraction (avoids full scene() + segs/lines/funnels work)
const _jtPool = [];
function acquireJetTileSet(cap = 512) {
  const ts = _jtPool.pop();
  if (ts) { ts.clear(); return ts; }
  return new TileSet(cap);
}
function releaseJetTileSet(ts) {
  if (_jtPool.length < 10) _jtPool.push(ts);
}
let _jwCap = 2048;
let _jwY = new Int32Array(_jwCap);
let _jwPar = new Uint8Array(_jwCap);
let _jwIn3 = new Uint8Array(_jwCap);
let _jwMc = new Float64Array(_jwCap * 9);
function ensureJwCap(need) {
  if (need <= _jwCap) return;
  let cap = _jwCap;
  while (cap < need) cap <<= 1;
  const nY = new Int32Array(cap), nP = new Uint8Array(cap), nI = new Uint8Array(cap), nM = new Float64Array(cap * 9);
  nY.set(_jwY); nP.set(_jwPar); nI.set(_jwIn3); nM.set(_jwMc);
  _jwCap = cap; _jwY = nY; _jwPar = nP; _jwIn3 = nI; _jwMc = nM;
}
let _jwPtBuf = new Float64Array(3072);
function ensureJwPtCap(needFloats) {
  if (needFloats <= _jwPtBuf.length) return;
  let cap = _jwPtBuf.length;
  while (cap < needFloats) cap <<= 1;
  const nb = new Float64Array(cap);
  nb.set(_jwPtBuf);
  _jwPtBuf = nb;
}
const _jwTmpMc = new Float64Array(9);
const _jwV3 = new Float64Array(3);

/** Interior clearance from cuff `end` at `along` into its pants hexagon `H`, along the inward normal (+y). */
function handleRoom(H, end, along) {
  let room = Infinity;
  const F0 = mul(end.K, mul(STEP.H(along), rot(Math.PI / 2)));
  const p = [F0[2], F0[5], F0[8]], v = [F0[0], F0[3], F0[6]];
  for (const sd of H.sides) {
    const a = mdot(p, sd.n), b = mdot(v, sd.n);
    if (b > -a + 1e-12 && a <= 1e-9) {
      const t = Math.atanh(Math.max(0, Math.min(1 - 1e-12, -a / b)));
      if (t > 1e-4 && t < room) room = t;
    }
  }
  return room;
}

/** Precompute centre-frame local point & frame descriptors per (pants y, par, end i) on geo._jetMeta. */
function getJetMeta(geo, st) {
  if (geo._jetMeta) return geo._jetMeta;
  const nP = st.pants.length;
  const meta = new Array(nP);
  const allMirSeams = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
  for (let y = 0; y < nP; y++) {
    const H = geo.hex[y], pp = st.pants[y], Ci = geo.Ci[y];
    const top = !!pp[1].twin, collar = top || allMirSeams || pp.some((e) => e.k !== undefined);
    const byPar = [[], []];
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      const twinCone = !!(e.twin && e.f !== undefined);
      const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
      if (e.twin && !twinCone && !twinBorder) continue;
      const end = H.end[i];
      const refl = H.refl[(i + 1) % 3];
      const cut = e.c !== undefined ? st.cuts[e.c] : null;
      const isMir = !!(cut && cut.mir !== undefined);
      const isCr = !!(cut && cut.cross !== undefined);
      const edgeOk = !collar || st.mirrorDouble === 'half-funnel' || (st.mirrorDouble === 'two-border' && (isMir || isCr));
      const isRow = e.s !== undefined;
      const isEdge = e.c !== undefined && edgeOk && (isMir || cut.crown !== undefined || isCr);
      const halfLenLim = cut ? cut.len / 2 + 0.6 : 0;

      let cornerT = null, cuspCornerF = null;
      if (e.k !== undefined) {
        if (end.kind === 'cusp') {
          cuspCornerF = top ? mul(end.K, horo(0.25)) : end.K;
        } else {
          const P = end.P;
          if (top) {
            cornerT = frameToward(P, ORIGIN);
          } else {
            const idx = H.verts.indexOf(P);
            let q = P;
            for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
            cornerT = dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
          }
        }
      }

      for (let par = 0; par < 2; par++) {
        const evenM = par === 0 ? Ci : mul(Ci, refl);
        const addF = (kind, F, extra) => byPar[par].push({ kind, F, p0: F[2], p1: F[5], p2: F[8], ...extra });
        if (e.k !== undefined && end.kind === 'cusp') { addF(4, mul(top ? evenM : Ci, cuspCornerF), { k: e.k }); continue; }
        if (e.k !== undefined) { addF(3, mul(top ? evenM : Ci, cornerT), { k: e.k }); continue; }
        if (isRow) {
          const room = e.s === 0 && cut ? handleRoom(H, end, 0.16 * (cut.len || 2)) : Infinity;
          addF(5, mul(evenM, end.K), { c: e.c, cNum: Number(e.c), cStr: String(e.c), s: e.s, halfLenLim, room });
        }
        else if (isEdge) {
          // As in pattern.js, the twin must carry the first cuff's marked origin.
          const K = twinBorder ? mul(FLIP_X, H.end[0].K) : end.K;
          const F = mul(evenM, K), bs = apply(F, BESIDE);
          addF(6, F, { c: e.c, cNum: Number(e.c), cStr: String(e.c), halfLenLim, flip: det(F) < 0 ? 1 : 0, b0: bs[0], b1: bs[1], b2: bs[2] });
        }
        if (twinCone) {
          const Te = mul(evenM, FLIP_X), E0 = H.end[0];
          if (E0.kind === 'cusp') addF(2, mul(Te, E0.K), { f: e.f });
          else { const p = apply(Te, E0.P); byPar[par].push({ kind: 1, f: e.f, F: Te, p0: p[0], p1: p[1], p2: p[2] }); }
        } else if (e.f !== undefined && end.kind === 'cusp') {
          addF(2, mul(evenM, end.K), { f: e.f });
        } else if (e.f !== undefined) {
          const p = apply(evenM, end.P);
          byPar[par].push({ kind: 1, f: e.f, F: evenM, p0: p[0], p1: p[1], p2: p[2] });
        }
      }
    }
    meta[y] = byPar;
  }
  geo._jetMeta = meta;
  return meta;
}

/** Fast exact hyperbolic anchor extraction without building unused scene segments/funnels. */
function hyperbolicAnchors(model) {
  const { st, geo } = model;
  const feats = featuresOf(model);
  const meta = getJetMeta(geo, st);
  const start = tileHere(geo) || { y: st.root, par: 0, M: geo.M[st.root] };

  // Build descriptor slots matching jetAnchors(model, sc) feature order
  const slots = [];
  const coneSlot = new Map(), cuspSlot = new Map(), rowSlot = new Map(), edgeSlot = new Map(), cornerSlot = new Map();
  let hasPointFeat = false;
  for (let fi = 0; fi < feats.length; fi++) {
    const x = feats[fi], e = x.end || {};
    if (x.kind === 'cone') {
      hasPointFeat = true;
      const idx = slots.length;
      slots.push({ x, kind: 'cone', f: e.f, order: x.order, fi: x.i, cf: cornerFrame(geo, e.f) });
      coneSlot.set(e.f, idx);
    } else if (x.kind === 'cusp') {
      const idx = slots.length;
      slots.push({ x, kind: 'cusp', f: e.f, fi: x.i });
      cuspSlot.set(e.f, idx);
    } else if (x.kind === 'port') {
      const cut = st.cuts && st.cuts[e.c];
      const cStr = String(e.c);
      const idx = slots.length;
      slots.push({ x, kind: e.s === 0 ? 'port' : 'round', cStr, fi: x.i, len: cut ? cut.len : 0 });
      const prev = rowSlot.get(cStr);
      if (prev) prev.push(idx); else rowSlot.set(cStr, [idx]);
    } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
      const cut = st.cuts && st.cuts[e.c];
      const cStr = String(e.c);
      const idx = slots.length;
      slots.push({ x, kind: x.kind, cStr, fi: x.i, len: cut ? cut.len : 0, side: e.s });
      const prev = edgeSlot.get(cStr);
      if (prev) prev.push(idx); else edgeSlot.set(cStr, [idx]);
    } else if (x.kind === 'crown') {
      const cs = x.corners || [];
      for (let j = 0; j < cs.length; j++) {
        const k = cs[j];
        const ord = (x.orders && x.orders[j]) || 2;
        if (st.corners[k] !== Infinity) hasPointFeat = true;
        const idx = slots.length;
        slots.push({ x, kind: 'corner', k, ord, fi: x.i, sub: j });
        cornerSlot.set(k, idx);
      }
    } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
      if (x.kind === 'corner' && st.corners[e.k] !== Infinity) hasPointFeat = true;
      const idx = slots.length;
      slots.push({ x, kind: 'corner', k: e.k, ord: x.order, fi: x.i, sub: undefined });
      cornerSlot.set(e.k, idx);
    }
  }

  const nSlots = slots.length;
  const bestZ = new Float64Array(nSlots);
  const bestPx = new Float64Array(nSlots);
  const bestPy = new Float64Array(nSlots);
  const bestIdeal = new Uint8Array(nSlots);
  const bestTileIdx = new Int32Array(nSlots);
  const bestItem = new Array(nSlots);
  const foundInCheckR = new Uint8Array(nSlots);

  const collectAt = (R, checkR = 0) => {
    const zmax = Math.cosh(R), shmax = Math.sqrt(Math.max(0, zmax * zmax - 1)), zCuspLim = Math.cosh(R + 1.1);
    const checkZ = checkR > 0 ? Math.cosh(checkR) : 0, checkCuspZ = checkR > 0 ? Math.cosh(checkR + 1.1) : 0;
    const coshLimCache = new Map(), checkLimCache = checkR > 0 ? new Map() : null;
    const cachedCosh = (cache, base, lim) => { let v = cache.get(lim); if (v === undefined) { v = Math.cosh(base + lim); cache.set(lim, v); } return v; };
    const getCoshLim = (lim) => cachedCosh(coshLimCache, R, lim);
    const getCheckLim = (lim) => cachedCosh(checkLimCache, checkR, lim);

    bestZ.fill(Infinity);
    bestTileIdx.fill(-1);
    bestIdeal.fill(0);
    foundInCheckR.fill(0);
    let ptCount = 0;

    const tileSeen = acquireJetTileSet(512);
    const seenP = acquireJetTileSet(256);
    const seenK = acquireJetTileSet(256);
    const seenC = acquireJetTileSet(64);
    const seenR = acquireJetTileSet(64);
    const seenE = acquireJetTileSet(64);

    try {
      // Seed walk identically to tilesNear(geo, R, { from: start })
      _jwMc.set(mul(start.M, geo.C[start.y]));
      _jwY[0] = start.y;
      _jwPar[0] = start.par;
      _jwIn3[0] = checkR > 0 ? 1 : 0;
      _jwV3[0] = _jwMc[2]; _jwV3[1] = _jwMc[5]; _jwV3[2] = _jwMc[8];
      tileSeen.add(start.y, start.par, _jwV3);

      const recordBest = (sl, qIdx, pz, px, py, it, in3Ok, idealFlag) => {
        if (sl === undefined) return;
        if (in3Ok) foundInCheckR[sl] = 1;
        if (pz < bestZ[sl]) {
          bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestTileIdx[sl] = qIdx; bestItem[sl] = it;
          if (idealFlag !== undefined) bestIdeal[sl] = idealFlag;
        }
      };
      const recordSlotList = (sls, qIdx, pz, px, py, it, in3Ok) => {
        if (!sls) return;
        for (let si = 0; si < sls.length; si++) recordBest(sls[si], qIdx, pz, px, py, it, in3Ok);
      };

      let qLen = 1;
      for (let q = 0; q < qLen && qLen < 60000; q++) {
        const ty = _jwY[q], tpar = _jwPar[q], tin3 = _jwIn3[q];
        const off = q * 9;
        const a0 = _jwMc[off], a1 = _jwMc[off + 1], a2 = _jwMc[off + 2];
        const a3 = _jwMc[off + 3], a4 = _jwMc[off + 4], a5 = _jwMc[off + 5];
        const a6 = _jwMc[off + 6], a7 = _jwMc[off + 7], a8 = _jwMc[off + 8];

        // Extract features for tile q in exact scene() order
        const items = meta[ty][tpar];
        for (let ii = 0; ii < items.length; ii++) {
          const it = items[ii];
          const pz = a6 * it.p0 + a7 * it.p1 + a8 * it.p2;
          const knd = it.kind;
          const lim = knd === 1 || knd === 3 ? zmax : (knd === 2 || knd === 4 ? zCuspLim : getCoshLim(it.halfLenLim));
          if (pz > lim) continue;
          const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
          const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
          if (knd === 1 || knd === 3) {
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            const ok = knd === 1 ? seenP.add(it.f, 0, _jwV3) : seenK.add(it.k, 0, _jwV3);
            if (!ok) continue;
            const pOff = ptCount * 3;
            if (pOff + 3 > _jwPtBuf.length) ensureJwPtCap(pOff + 3);
            _jwPtBuf[pOff] = px; _jwPtBuf[pOff + 1] = py; _jwPtBuf[pOff + 2] = pz;
            ptCount++;
            recordBest(knd === 1 ? coneSlot.get(it.f) : cornerSlot.get(it.k), q, pz, px, py, it, tin3 && pz <= checkZ, knd === 3 ? 0 : undefined);
          } else if (knd === 2 || knd === 4) {
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            const ok = knd === 4 ? seenK.add(it.k, 0, _jwV3) : seenC.add(it.f, 0, _jwV3);
            if (!ok) continue;
            recordBest(knd === 4 ? cornerSlot.get(it.k) : cuspSlot.get(it.f), q, pz, px, py, it, tin3 && pz <= checkCuspZ, knd === 4 ? 1 : undefined);
          } else if (knd === 5) {
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            if (!seenR.add(it.cNum, it.s, _jwV3)) continue;
            if (it.s === 0) recordSlotList(rowSlot.get(it.cStr), q, pz, px, py, it, tin3 && pz <= getCheckLim(it.halfLenLim));
          } else {
            _jwV3[0] = a0 * it.b0 + a1 * it.b1 + a2 * it.b2;
            _jwV3[1] = a3 * it.b0 + a4 * it.b1 + a5 * it.b2;
            _jwV3[2] = a6 * it.b0 + a7 * it.b1 + a8 * it.b2;
            if (!seenE.add(it.cNum, it.flip, _jwV3)) continue;
            recordSlotList(edgeSlot.get(it.cStr), q, pz, px, py, it, tin3 && pz <= getCheckLim(it.halfLenLim));
          }
        }

        // Expand neighbors identically to tilesNear(geo, R), computing cz & row-2 before full 3x3 mul
        const list = geo.nb[ty][tpar];
        for (let k = 0; k < list.length; k++) {
          const r = list[k], rM = r.Mc, H = geo.hc[r.y];
          const b2 = rM[2], b5 = rM[5], b8 = rM[8];
          const cz = a6 * b2 + a7 * b5 + a8 * b8;
          if (H.maxCoshR !== undefined && cz > (zmax * H.maxCoshR + shmax * H.maxSinhR) * (1 + 1e-9)) continue;
          const b0 = rM[0], b1 = rM[1], b3 = rM[3], b4 = rM[4], b6 = rM[6], b7 = rM[7];
          _jwTmpMc[6] = a6 * b0 + a7 * b3 + a8 * b6;
          _jwTmpMc[7] = a6 * b1 + a7 * b4 + a8 * b7;
          _jwTmpMc[8] = cz;
          const gap = coshGap(H, _jwTmpMc, zmax, shmax);
          if (!(gap <= zmax)) continue;
          const cx = a0 * b2 + a1 * b5 + a2 * b8;
          const cy = a3 * b2 + a4 * b5 + a5 * b8;
          _jwV3[0] = cx; _jwV3[1] = cy; _jwV3[2] = cz;
          if (!tileSeen.add(r.y, r.par, _jwV3, TileSet.slack(cz))) continue;
          if (qLen >= _jwCap) ensureJwCap(qLen + 1);
          const nOff = qLen * 9;
          _jwMc[nOff]     = a0 * b0 + a1 * b3 + a2 * b6;
          _jwMc[nOff + 1] = a0 * b1 + a1 * b4 + a2 * b7;
          _jwMc[nOff + 2] = cx;
          _jwMc[nOff + 3] = a3 * b0 + a4 * b3 + a5 * b6;
          _jwMc[nOff + 4] = a3 * b1 + a4 * b4 + a5 * b7;
          _jwMc[nOff + 5] = cy;
          _jwMc[nOff + 6] = _jwTmpMc[6];
          _jwMc[nOff + 7] = _jwTmpMc[7];
          _jwMc[nOff + 8] = cz;
          _jwY[qLen] = r.y;
          _jwPar[qLen] = r.par;
          _jwIn3[qLen] = tin3 && gap <= checkZ ? 1 : 0;
          qLen++;
          if (qLen >= 60000) break;
        }
      }

      let missing = 0, missingInCheck = 0;
      for (let sl = 0; sl < nSlots; sl++) {
        if (bestTileIdx[sl] < 0) missing++;
        if (!foundInCheckR[sl]) missingInCheck++;
      }

      const buildResult = () => {
        const out = [];
        out.missing = missing;
        const roomOf = (px, py, pz) => {
          const chOwn = Math.cosh(SELF(pz));
          let bestCh = Infinity;
          const n3 = ptCount * 3;
          for (let j = 0; j < n3; j += 3) {
            const ch = pz * _jwPtBuf[j + 2] - px * _jwPtBuf[j] - py * _jwPtBuf[j + 1];
            if (ch > chOwn && ch < bestCh) bestCh = ch;
          }
          return bestCh < Infinity ? Math.acosh(Math.max(1, bestCh)) : Infinity;
        };
        for (let sl = 0; sl < nSlots; sl++) {
          const tIdx = bestTileIdx[sl];
          if (tIdx < 0) continue;
          const s = slots[sl], it = bestItem[sl];
          const off = tIdx * 9;
          const Mc = [_jwMc[off], _jwMc[off + 1], _jwMc[off + 2], _jwMc[off + 3], _jwMc[off + 4], _jwMc[off + 5], _jwMc[off + 6], _jwMc[off + 7], _jwMc[off + 8]];
          const F = mul(Mc, it.F);
          if (s.kind === 'cone') {
            out.push({ kind: 'cone', order: s.order, B: mul(F, s.cf), fi: s.fi, room: roomOf(bestPx[sl], bestPy[sl], bestZ[sl]) });
          } else if (s.kind === 'cusp') {
            out.push({ kind: 'cusp', order: Infinity, B: F, fi: s.fi });
          } else if (s.kind === 'port' || s.kind === 'round') {
            out.push({ kind: s.kind, B: F, fi: s.fi, len: s.len, room: it.room });
          } else if (s.kind === 'corner') {
            const ideal = !!bestIdeal[sl];
            const rec = { kind: ideal ? 'ideal-corner' : 'corner', order: ideal ? Infinity : s.ord, B: F, fi: s.fi, room: ideal ? Infinity : roomOf(bestPx[sl], bestPy[sl], bestZ[sl]) };
            if (s.sub !== undefined) rec.sub = s.sub;
            out.push(rec);
          } else {
            out.push({ kind: s.kind, B: F, fi: s.fi, len: s.len, side: s.side });
          }
        }
        return out;
      };

      return { missing, missingInCheck, buildResult };
    } finally {
      for (const ts of [tileSeen, seenP, seenK, seenC, seenR, seenE]) releaseJetTileSet(ts);
    }
  };

  if (hasPointFeat) {
    // Almost every surface finds all features within R=3.0 and then steps to R=4.4 for roomOf;
    // check R=4.4 directly while proving R=3.0 coverage in the same single walk!
    const r1 = collectAt(SCENE_REACH[1], SCENE_REACH[0]);
    if (r1.missing === 0 && r1.missingInCheck === 0) return r1.buildResult();
    if (r1.missing === 0) {
      // Rare: all found at 4.4, check if 3.0 actually missed any (if so, step to 5.8)
      let anyBeyond3 = false;
      const z3 = Math.cosh(SCENE_REACH[0]);
      for (let sl = 0; sl < nSlots; sl++) {
        if (!foundInCheckR[sl] && slots[sl].kind === 'cone' && bestZ[sl] > z3) { anyBeyond3 = true; break; }
      }
      if (!anyBeyond3) {
        const r0 = collectAt(SCENE_REACH[0]);
        if (r0.missing === 0) return collectAt(SCENE_REACH[1]).buildResult();
      }
      return collectAt(SCENE_REACH[2]).buildResult();
    }
    // Missing at 4.4 too -> continue from k = 2 (5.8, 7.2)
    for (let k = 2; k < SCENE_REACH.length; k++) {
      const rk = collectAt(SCENE_REACH[k]);
      if (rk.missing === 0) {
        if (k + 1 < SCENE_REACH.length) return collectAt(SCENE_REACH[k + 1]).buildResult();
        return rk.buildResult();
      }
      if (k === SCENE_REACH.length - 1) return rk.buildResult();
    }
  }

  let last = null;
  for (let k = 0; k < SCENE_REACH.length; k++) {
    last = collectAt(SCENE_REACH[k]);
    if (last.missing === 0) return last.buildResult();
  }
  return last ? last.buildResult() : Object.assign([], { missing: nSlots });
}

/** The picture's frame of every feature that carries a jet: [{ kind, order, B, fi, len? }]. */
export function jetAnchors(model, sc) {
  const K = model.kind, out = [];
  if (K === 'B' || !sc) return out;
  const height = K === 'H' ? (c) => c.p[2] : K === 'E' ? (c) => Math.hypot(c.p[0], c.p[1]) : (c) => -c.p[2];
  // (the copy nearest the picture's middle: every copy would do, and this one is the best conditioned)
  const nearest = (list, ok) => { let best = null, hb = Infinity; for (const c of list || []) { if (!ok(c)) continue; const h = height(c); if (h < hb) { hb = h; best = c; } } return best; };
  const eq = (a, b) => String(a) === String(b);
  // Self-distance floor SELF(p2) filters out coincident tile-corner copies of the same point.
  const roomOf = K === 'H'
    ? (p) => {
      const p0 = p[0], p1 = p[1], p2 = p[2], chOwn = Math.cosh(SELF(p2));
      let bestCh = Infinity;
      for (const list of [sc.cones, sc.corners]) {
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const q = list[i];
          if (q.ideal) continue;
          const qp = q.p, ch = p2 * qp[2] - p0 * qp[0] - p1 * qp[1];
          if (ch > chOwn && ch < bestCh) bestCh = ch;
        }
      }
      return bestCh < Infinity ? Math.acosh(Math.max(1, bestCh)) : Infinity;
    }
    : K === 'E'
    ? (p) => {
      let best = Infinity;
      for (const q of sc.cones || []) {
        if (q.ideal) continue;
        const d = Math.hypot(p[0] - q.p[0], p[1] - q.p[1]);
        if (d > 1e-5 && d < best) best = d;
      }
      return best;
    }
    : (p) => {
      const cosOwn = Math.cos(1e-5);
      let bestDot = -Infinity;
      for (const q of sc.cones || []) {
        if (q.ideal) continue;
        const dp = clamp(p[0] * q.p[0] + p[1] * q.p[1] + p[2] * q.p[2], -1, 1);
        if (dp < cosOwn && dp > bestDot) bestDot = dp;
      }
      return bestDot > -Infinity ? Math.acos(bestDot) : Infinity;
    };
  out.missing = 0;
  if (K === 'H') {
    const st = model.st, feats = featuresOf(model);
    const take = (c, a) => { if (c) out.push(a(c)); else out.missing++; };
    for (const x of feats) {
      const e = x.end || {};
      if (x.kind === 'cone') {
        take(nearest(sc.cones, (q) => q.f === e.f), (c) => ({ kind: 'cone', order: x.order, B: st.elementary ? c.T : mul(c.T, cornerFrame(model.geo, e.f)), fi: x.i, room: roomOf(c.p) }));
      } else if (x.kind === 'cusp') {
        take(nearest(sc.cusps, (q) => q.f === e.f), (c) => ({ kind: 'cusp', order: Infinity, B: c.F, fi: x.i }));
      } else if (x.kind === 'port') {
        // (a handle is two ports and two jets, laid from the frame of its first side into each half of the body so
        // adjacent handles' streams meet and swirl across the separating cuff rather than circling isolated waists)
        const cut = st.cuts && st.cuts[e.c];
        take(nearest(sc.rows, (q) => eq(q.c, e.c) && q.s === 0), (r) => {
          let room = Infinity;
          if (cut && model.geo && model.geo.hex) {
            const L = cut.len || 2;
            for (let y = 0; y < st.pants.length; y++) {
              const idx = st.pants[y].findIndex((pe) => pe.c === e.c && pe.s === 0);
              if (idx >= 0) { room = handleRoom(model.geo.hex[y], model.geo.hex[y].end[idx], 0.16 * L); break; }
            }
          }
          return { kind: e.s === 0 ? 'port' : 'round', B: r.F, fi: x.i, len: cut ? cut.len : 0, room };
        });
      } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
        const cut = st.cuts && st.cuts[e.c];
        take(nearest(sc.edges, (q) => eq(q.c, e.c) && (e.s === undefined || q.s === undefined || q.s === e.s)), (r) => ({ kind: x.kind, B: r.F, fi: x.i, len: cut ? cut.len : 0, side: e.s }));
      } else if (x.kind === 'crown') {
        (x.corners || []).forEach((k, j) => {
          take(nearest(sc.corners, (q) => q.k === k), (c) => ({ kind: c.ideal ? 'ideal-corner' : 'corner', order: c.ideal ? Infinity : (x.orders && x.orders[j]) || 2, B: c.T, fi: x.i, sub: j, room: c.ideal ? Infinity : roomOf(c.p) }));
        });
      } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
        take(nearest(sc.corners, (q) => q.k === e.k), (c) => ({ kind: c.ideal ? 'ideal-corner' : 'corner', order: c.ideal ? Infinity : x.order, B: c.T, fi: x.i, room: c.ideal ? Infinity : roomOf(c.p) }));
      }
    }
    return out;
  }
  // (the plane and the sphere: the scene lists the point features as `cones`, the line features as `rims`, and
  // their `f` is the feature's own number)
  const seenP = new Set(), seenR = new Set(), orders = (model.st && model.st.orders) || [];
  const points = [], lines = [];
  const ro = K === 'E' && sc.rosette ? sc.rosette : null;
  for (const c of sc.cones || []) if (!seenP.has(c.f)) { seenP.add(c.f); points.push(c.f); }
  for (const c of sc.rims || []) if (!seenR.has(c.f)) { seenR.add(c.f); lines.push(c.f); }
  for (const f of points) {
    const c = nearest(sc.cones, (q) => q.f === f);
    // (the plain plane, •: its one point is the picture's own and no point of the group. The dot's jets are all it has.)
    if (ro && c.port) continue;
    const order = c.order || orders[f] || 1;
    // (the flat 2222 of flat.js lists a cone point with its tile's frame: its own frame is at the point)
    const B = K === 'E' && !model.euclid ? [1, 0, c.p[0], 0, 1, c.p[1], 0, 0, 1] : c.T;
    out.push({ kind: c.corner ? 'corner' : c.port || !(order >= 2) ? 'free' : 'cone', order, B, fi: f, room: roomOf(c.p) });
  }
  for (const f of lines) {
    const c = nearest(sc.rims, (q) => q.f === f);
    // (on the sphere the scene's frame of a line stands at the line's pole, the line being its equator: the frame
    // on the line itself, heading along it with that pole to its left, is this one)
    out.push({ kind: c.kind === 'cross' ? 'cross' : c.kind === 'end' ? 'end' : 'mirror', B: K === 'S' ? mul(c.T, [0, 0, 1, 1, 0, 0, 0, 1, 0]) : c.T, fi: f });
  }
  if (ro) {
    // (a rosette's dot: it stands nowhere in the plane, so its frame is the kept point's, with the model's own axes)
    const end = featuresOf(model).find((x) => x.kind === 'end'), c = 0.5 * ROSETTE_CELL;
    if (end) out.push({ kind: 'dot', order: Infinity, B: mul(model.st.view, [1, 0, c, 0, 1, c, 0, 0, 1]), fi: end.i, n: ro.n || 1, mirror: !!ro.mirror });
  }
  out.sort((a, b) => a.fi - b.fi);
  return out;
}

function toEuclidUV(domain, p) {
  const [ia, ib, ic, id] = domain.inv;
  return [ia * p[0] + ib * p[1], (domain.frieze ? 0.5 : 0) + ic * p[0] + id * p[1]];
}

function euclidSymDist(domain, ua, ub, s) {
  let du = s.M[0] * ua[0] + s.M[1] * ua[1] + s.t[0] - ub[0];
  let dv = s.M[2] * ua[0] + s.M[3] * ua[1] + s.t[1] - ub[1];
  if (!domain.rosette) du -= Math.round(du);
  if (!domain.frieze && !domain.rosette) dv -= Math.round(dv);
  return Math.hypot(du * domain.e1[0] + dv * domain.e2[0], du * domain.e1[1] + dv * domain.e2[1]);
}

/** Whether two points of the domain's own plane are the group's images of one another. */
function sameOrbit(domain, a, b) {
  if (domain.kind === 'H') {
    const fa = foldPoint(domain, a).q, fb = foldPoint(domain, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1]) < 2e-5 * (1 + fa[2]);
  }
  if (domain.kind === 'S') {
    const fa = foldSpherePoint(domain, a).q, fb = foldSpherePoint(domain, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1], fa[2] - fb[2]) < 2e-5;
  }
  const ua = toEuclidUV(domain, a), ub = toEuclidUV(domain, b);
  return (domain.syms || []).some((s) => euclidSymDist(domain, ua, ub, s) < 2e-5);
}

/** Whether x lies in a mirror-flipped image of the home fundamental domain. */
function mirrored(domain, x) {
  if (domain.kind === 'H') return !!foldPoint(domain, x).flip;
  if (domain.kind === 'S') return !!foldSpherePoint(domain, x).flip;
  const ua = toEuclidUV(domain, x), c = domain.uv0 || [0.5, 0.5];
  let best = Infinity, flip = false;
  for (const s of domain.syms || []) {
    const d = euclidSymDist(domain, ua, c, s);
    if (d < best - 1e-9) { best = d; flip = (s.det !== undefined ? s.det : s.M[0] * s.M[3] - s.M[1] * s.M[2]) < 0; }
  }
  return flip;
}

/** Whether p is fixed by a non-identity plane symmetry (lies on a mirror or rotation center). */
function fixedBySymmetry(domain, p) {
  if (domain.kind !== 'E' || !domain.syms) return false;
  const u = toEuclidUV(domain, p);
  let n = 0;
  for (const s of domain.syms) if (euclidSymDist(domain, u, u, s) < 2e-5) n++;
  return n > 1;
}

/**
 * The frame of every feature that carries a jet, as the picture has it (jetAnchors), and the motion that takes the
 * picture to the fluid's own ground.
 */
function anchorsIn(model, domain, sc = null) {
  const K = domain.kind;
  let anchors = null;
  if (sc) anchors = jetAnchors(model, sc);
  else if (K !== 'H') anchors = jetAnchors(model, featureScene(model, 3.2, { cache: false }));
  else if (model.st && model.st.elementary) {
    for (const reach of SCENE_REACH) {
      anchors = jetAnchors(model, featureScene(model, reach, { cache: false }));
      if (!anchors.missing) break;
    }
  } else {
    anchors = hyperbolicAnchors(model);
  }
  const P2D = K === 'H' ? picToDomMatrix(model, domain).M : K === 'E' ? invE(model.st.view) : transpose(model.st.view || I3);
  return { anchors, P2D };
}

function mapFeatureFrames(model, domain, sc, frame) {
  if (!model || !domain || model.kind === 'B') return [];
  const { anchors, P2D } = anchorsIn(model, domain, sc);
  const out = [];
  for (const a of anchors || []) {
    const D = mul(P2D, a.B);
    if (D.every(Number.isFinite)) out.push(frame(a, D));
  }
  return out;
}

/** Feature identity, position and heading, without computing line periods for Waves. */
export function featureFrames(model, domain, sc = null) {
  return mapFeatureFrames(model, domain, sc, ({ kind, fi, sub, order }, D) => ({ kind, fi, sub, order, D }));
}

/**
 * Every feature's own frame on the fluid's ground, for a print that sets out from the features themselves
 * (waves.js): [{ kind, fi, order, sub, D, len, side, whole }].
 *   D      the frame (its columns: heading, left, place). A point's stands on the point. A line's (a mirror, a
 *          crosscap, a cuff, the waist of a handle, the edge of a frieze) stands on the line and heads along it,
 *          with the surface to its left. A cusp's stands on its horocycle of length 1 and heads along it, the cusp
 *          to its right.
 *   whole  a line's length before it closes on itself: where a point beside it comes back to itself (0 where it
 *          does not, or is not known)
 */
export function jetFrames(model, domain, sc = null) {
  const K = domain?.kind, step = STEP[K];
  const lined = (k) => k === 'mirror' || k === 'cross' || k === 'funnel' || k === 'halfFunnel' || k === 'port' || k === 'round' || k === 'end';
  // (a point beside the line: `along` it from the frame's origin, then `off` to its left)
  const beside = (F, along, off) => apply(mul(F, mul(step(along), mul(rot(Math.PI / 2), step(off)))), [0, 0, 1]);
  return mapFeatureFrames(model, domain, sc, (a, D) => {
    let whole = 0;
    if (lined(a.kind)) {
      // (the line's own length where the surface says it; on a flat surface the shortest translation along it; on
      // a sphere a great circle. A crosscap's glide brings a point back to its own side after twice its length,
      // and a mirror that a half turn stands on after half.)
      let base = a.len > 0 ? a.len : 0;
      if (K === 'S') base = TAU;
      else if (K === 'E' && !(base > 0)) {
        const tx = D[0], ty = D[3], tl = Math.hypot(tx, ty) || 1;
        let best = Infinity;
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
          if (!i && !j) continue;
          const vx = i * domain.e1[0] + j * domain.e2[0], vy = i * domain.e1[1] + j * domain.e2[1], l = Math.hypot(vx, vy);
          if (Math.abs(vx * ty - vy * tx) / tl < 1e-6 * (1 + l) && l < best) best = l;
        }
        base = best < Infinity ? best : 0;
      }
      // (a hyperbolic surface says how long each of its lines is, and that is where a point beside it comes back:
      // asked of the plane instead, far out where places are not known so well, the answer came out double at
      // one Length of a slider and the line's comb leapt)
      if (K === 'H' && base > 0) whole = base;
      else if (base > 0) {
        const off = K === 'S' ? 0.05 : Math.min(0.08, 0.05 * base), home = beside(D, 0, off);
        // (a great circle that a turn of the sphere slides along itself closes after a part of its round)
        const tries = K === 'S' ? Array.from({ length: 12 }, (_, i) => TAU / (12 - i)) : [0.5, 1, 2].map((k) => k * base);
        // (where none of them is found to close it, far out in the plane where places are not known so well, the
        // line's own length stands)
        whole = tries.find((w) => sameOrbit(domain, home, beside(D, w, off))) || (K === 'S' ? TAU : base);
      }
    }
    return { kind: a.kind, fi: a.fi, order: a.order, sub: a.sub || 0, D, len: a.len || 0, side: a.side, whole };
  });
}

/**
 * The nozzles of a surface, as frames in the plane the fluid's domain is drawn in (before folding): each
 * { kind, fi, J, sway, tilt, gain } with J the frame (origin where the ink enters, x axis the way it blows).
 */
export function jetNozzles(model, domain, sc = null, tc = null) {
  if (!model || !domain || model.kind === 'B') return [];
  const K = domain.kind, step = STEP[K], sn = SINE[K], asn = ASINE[K];
  const { anchors, P2D } = anchorsIn(model, domain, sc);
  const isLine = (a) => a.kind === 'mirror' || a.kind === 'cross';
  const bodiless = K === 'H' && ((model.st && !!model.st.elementary) || !(bodyArea(model) > 0.01));
  const onLine = (a) => (!isLine(a) ? 1 : anchors.length === 1 ? Math.max(1, Math.round(TUNE.few)) : anchors.length === 2 && K === 'H' && a.len > 0 ? 2 : 1);
  const twice = (a) => ((a.kind === 'cusp' || a.kind === 'ideal-corner') && TUNE.cusp === 'both') || ((a.kind === 'funnel' || a.kind === 'halfFunnel') && TUNE.out && !bodiless && K === 'H');
  const count = anchors.reduce((n, a) => n + (a.kind === 'free' ? (K === 'S' ? 4 : 2) : twice(a) ? 2 : onLine(a)), 0);
  const flare = K !== 'H' ? 0 : anchors.reduce((s, a) => s + ((a.kind === 'funnel' || a.kind === 'halfFunnel') && a.len > 0 ? (a.kind === 'halfFunnel' ? 0.5 : 1) * a.len * Math.sinh(TUNE.flare) : 0), 0);
  const r0 = jetBase(model, domain, count, flare) * TUNE.wide, out = [];
  const at = (F, rho, phi) => apply(mul(F, mul(rot(phi), step(rho))), [0, 0, 1]);
  const polar = (F, rho, phi, tilt = 0) => mul(F, mul(rot(phi), mul(step(rho), rot(tilt))));
  const beside = (F, along, off, tilt = 0) => mul(F, mul(step(along), mul(rot(off >= 0 ? Math.PI / 2 : -Math.PI / 2), mul(step(Math.abs(off)), rot(tilt)))));
  for (const a of anchors) {
    const D = mul(P2D, a.B);
    if (!D.every(Number.isFinite)) continue;
    const r = K === 'H' ? Math.min(2.2 * r0, Math.max(r0, 1.3 * cellAt(domain, toDisc(foldPoint(domain, [D[2], D[5], D[8]]).q)))) : r0;
    const push = (J, more) => out.push({ kind: a.kind, fi: a.fi, order: a.order, part: (a.kind === 'corner' || a.kind === 'ideal-corner') && a.sub ? a.sub : 0, J, radius: r, base: r0, sway: 0.45, gain: 1, ...more });
    const well = TUNE.well > 0 ? [{ J: D, radius: TUNE.well * r }] : [];
    const slim = (n) => r * clamp(TUNE.share / Math.max(1, n), TUNE.thin, 1);
    // Keep nozzle >= APART * rj from nearest copy (narrow down to THIN * r if tight) so fluid returns between copies.
    const fit = (half, from = r) => {
      const cap = sn(Math.min(0.42 * (a.room || Infinity), K === 'S' ? 1.2 : 2.2));
      let rj = from, sh = (TUNE.apart * sn(rj)) / (2 * half);
      if (sh > cap) { rj = Math.max(TUNE.thin * r, Math.min(rj, (cap * 2 * half) / TUNE.apart)); sh = Math.min(cap, (TUNE.apart * sn(rj)) / (2 * half)); }
      return { rj, rho: asn(Math.max(sh, 1.2 * sn(rj))) };
    };
    const deepWells = (F, width = 1) => {
      if (!(TUNE.well > 0)) return [];
      const d0 = Math.max(0.5, Math.log(width / Math.max(1e-6, TUNE.brim * r))), R = TUNE.bore, n = Math.max(0, Math.round(TUNE.deep));
      return Array.from({ length: n }, (_, k) => ({ J: mul(F, step(d0 + R * (1 + 1.5 * k))), radius: R, deep: k === n - 1 ? 2 : 1, tone: k % 2 }));
    };
    if (a.kind === 'cone') {
      const n = a.order, { rj, rho } = fit(Math.sin(Math.PI / n), slim(n));
      // Offset nozzle angle from mirror / midpoint axes by feature index to avoid false reflection symmetry.
      const phi = TUNE.spin ? (Math.PI / n) * ((a.fi % 2 ? 0.75 : 0.25) + 0.2 * (wrap01(0.37 + 0.618034 * a.fi) - 0.5)) : 0;
      push(polar(D, rho, phi, TUNE.tilt), { radius: rj, sway: 0.4, turn: 1, wells: well });
    } else if (a.kind === 'corner') {
      const n = a.order, w = Math.PI / n, probe = Math.max(2.5 * r, 0.02);
      const onMirror = sameOrbit(domain, at(D, probe, 0.31 * w), at(D, probe, -0.31 * w));
      const lo = onMirror ? 0 : -w / 2, lean = clamp(TUNE.lean, 0.12, 0.5);
      let turned = mirrored(domain, at(D, probe, lo + w / 2)) !== (det3(D) < 0);
      // Avoid collapsing mirrored jets onto order-2 spherical 90-deg corners (fixes 2*2 / 3*2 saddle pinch).
      let effLean = K === 'S' && n === 2 ? Math.max(lean, 0.44) : lean;
      // Under an assignment (Time + Color, `tc`: the surface's own piece, and the value of each of its copies). A
      // corner's nozzle leans to one of its wedge's two mirrors, so that the jet and its image in that mirror run
      // side by side as one plume. Where that mirror costs a part of the period, the two halves of the plume take
      // turns, and the eye cannot tell them: every corner of the surface then looks like every other at every
      // moment, as if the mirror cost nothing. (His note of Fri 11 Dec 2026, 18:08, of 3∗3 with half a period on
      // its mirror: "the blue jets are correctly offset but the orange jets are not". The picture had the law, to 3
      // of 255 where two moments half a period apart differ by 38; the corner's six jets stood in three pairs.)
      // Where it moves every colour on, the plume is of two colours. So the nozzle leans to a mirror that costs such
      // a plume nothing, if its wedge has one, and stands in the middle of the wedge if both cost: the jets round
      // the corner that are of two kinds are then a wedge apart or more, and take turns in plain sight.
      if (tc) {
        const near = 0.5 * fit(Math.sin((1 - effLean) * w), slim(n)).rho, own = tcLocate(tc, at(D, near, lo + w / 2)).vi;
        // (what the mirror between this wedge and the next one costs a plume along it: the next copy's value, as
        // this copy sees it. A colour that the mirror keeps costs nothing: such a plume is given it, tcNozzles.)
        // (and a mirror that turns time round costs too: the plume's two halves would run opposite ways in time)
        const costs = (ang) => { const v = tc.vals[tc.mul[tc.inv[own] * tc.N + tcLocate(tc, at(D, near, ang)).vi]]; return !!v.r || v.t !== 0 || !v.p.some((x, c) => x === c); };
        const costsLo = costs(lo - w / 2), costsHi = costs(lo + 1.5 * w);
        if (costsLo && costsHi) effLean = 0.5;
        else if (costsLo) turned = true;
        else if (costsHi) turned = false;
      }
      const { rj, rho } = fit(Math.sin((1 - effLean) * w), slim(n));
      push(polar(D, rho, lo + (turned ? 1 - effLean : effLean) * w, (turned ? -1 : 1) * (effLean < 0.5 ? TUNE.slant : 0)), { radius: rj, sway: Math.min(0.55, 0.42 * w + 0.12), gain: 1, wells: well, wedge: [lo, w] });
    } else if (a.kind === 'cusp' && K === 'H') {
      if (TUNE.cusp !== 'out') {
        const d = clamp(TUNE.depth, 0, Math.max(0, -Math.log(Math.min(1, TUNE.apart * r))));
        push(mul(D, mul(rot(-Math.PI / 2), mul(step(d), rot(TUNE.pitch)))), { sway: 0.45, gain: 1.1, up: 1, wells: deepWells(mul(D, rot(-Math.PI / 2))) });
      }
      if (TUNE.cusp !== 'in') {
        const h = Math.max(0.12, Math.log(Math.max(1, 3.2 * r)));
        push(mul(D, mul(horo(0.5), mul(rot(Math.PI / 2), mul(step(h), rot(0.35))))), { sway: 0.45, sub: 1 });
      }
    } else if (a.kind === 'ideal-corner' && K === 'H') {
      const h = Math.max(0, Math.log(Math.max(1, 2 * TUNE.apart * r)));
      if (TUNE.cusp !== 'out') push(mul(D, mul(horo(0.25), mul(rot(Math.PI / 2), mul(step(h), rot(Math.PI))))), { sway: 0.3, up: 1, wells: deepWells(mul(D, mul(horo(0.25), rot(-Math.PI / 2))), 0.5) });
      if (TUNE.cusp !== 'in') push(mul(D, mul(horo(0.25), mul(rot(Math.PI / 2), step(h + Math.max(0.3, 5 * r))))), { sway: 0.3, gain: 0.85, sub: 1 });
    } else if (a.kind === 'port' || a.kind === 'round') {
      const L = a.len || 2;
      const room = Number.isFinite(a.room) ? a.room : 1.5;
      if (a.kind === 'port') push(beside(D, 0.14 * L, clamp(0.54 * room, 0.22, 0.82), 0.35), { sway: 0.45, gain: 1.25 });
      else push(beside(D, 0.20 * L, -clamp(0.46 * room, 0.20, 0.70), 0.42), { sway: 0.45, gain: 1.25 });
    } else if (a.kind === 'mirror' || a.kind === 'cross') {
      const n = onLine(a);
      if (n > 1) {
        const off = 1.6 * r, home = at(beside(D, 0, off, 0), 0, 0);
        const whole = K === 'S' ? TAU : [0.5, 1, 2].map((k) => k * (a.len || 2)).find((w) => sameOrbit(domain, home, at(beside(D, w, off, 0), 0, 0))) || a.len || 2;
        for (let k = 0; k < n; k++) out.push({ kind: a.kind, fi: a.fi + k, order: a.order, J: beside(D, (whole * k) / n, off, 0.55), radius: r, base: r0, sway: 0.5, gain: 1 });
      } else push(beside(D, 0, 1.3 * r, 0), { sway: a.kind === 'mirror' ? 0.75 : 0.55 });
    } else if (a.kind === 'funnel' && bodiless) {
      // Pure funnels (e.g. 22f): place jet quarter-cuff past first cone point so choice doesn't flip under sliders.
      const on = anchors.filter((b) => b.kind === 'cone').map((b) => { const E = mul(P2D, b.B); return coordOn(D, [E[2], E[5], E[8]]); }).filter(Number.isFinite);
      const cuff = a.len > 0 ? a.len : on.length >= 2 ? 2 * Math.abs(on[1] - on[0]) : 2.4;
      const mid = on.length >= 2 ? on[0] + 0.25 * cuff : a.side ? 0.5 * (a.len || 2.4) : 0;
      push(beside(D, mid, 1.5 * r, -(Math.PI / 2 - clamp(TUNE.splay, 0, 1.2))), { sway: 0.35 });
    } else if (a.kind === 'funnel') {
      push(beside(D, 0, 0.5 * r, 0.4), { sway: 0.45 });
      if (twice(a)) push(beside(D, 0.5 * (a.len || 2.4), -0.5 * r, -0.4), { sway: 0.45, sub: 1, up: 1 });
    } else if (a.kind === 'halfFunnel') {
      push(beside(D, 0.25 * (a.len || 2.4), 0.5 * r, 0), { sway: 0.5, gain: 0.85 });
      if (twice(a)) push(beside(D, 0.25 * (a.len || 2.4), -1.2 * r, -0.3), { sway: 0.5, gain: 0.85, sub: 1, up: 1 });
    } else if (a.kind === 'dot') {
      const n = a.n || 1, ring = ROSETTE_RING, plain = (rho, phi, tilt, more) => push(polar(D, rho, phi, tilt), { sway: 0.4, gain: 1, ...more });
      if (a.mirror && n >= 2) {
        const Dc = mul(D, rot(Math.PI / 2)), w = Math.PI / n, lean = clamp(TUNE.lean, 0.12, 0.5), probe = Math.max(2.5 * r, 0.02);
        const turned = mirrored(domain, at(Dc, probe, w / 2)) !== (det3(Dc) < 0);
        push(polar(Dc, ring, (turned ? lean : 1 - lean) * w, Math.PI + (turned ? 1 : -1) * 0.3), { sway: Math.min(0.5, 0.42 * w + 0.12), gain: 1 });
      } else if (a.mirror) {
        plain(ring, Math.PI / 2 + 0.2, Math.PI + 0.25, { sway: 0.45 });
        plain(0.9 * ring, -Math.PI / 2 - 0.27, Math.PI - 0.35, { sway: 0.45, sub: 1 });
      } else if (n >= 2) {
        const turn = (2 * Math.PI) / n;
        plain(ring, 0.62 * turn, Math.PI + 0.8, {});
        if (n === 2) plain(0.82 * ring, 0.17 * turn, Math.PI + 0.65, { sub: 1 });
      } else {
        const three = [[1.0, 1.31, 0.62], [1.1, 3.32, 0.7], [0.92, 5.76, 0.55]];
        three.forEach(([rho, phi, past], k) => out.push({ kind: 'dot', fi: a.fi + k, order: a.order, part: 0, J: polar(D, rho * ring, phi, Math.PI - past), radius: r, base: r0, sway: 0.5, gain: 1 }));
      }
    } else if (a.kind === 'end') {
      const J = beside(D, 0, 2.2 * r, 0.3);
      push(fixedBySymmetry(domain, [J[2], J[5]]) ? beside(D, 0.5 * TUNE.apart * r, 2.2 * r, 0.3) : J, { sway: 0.5 });
    } else if (a.kind === 'free') {
      const n = K === 'S' ? 4 : 2, TET = Math.acos(1 / Math.sqrt(3));
      for (let k = 0; k < n; k++) {
        const J = K === 'S' ? polar(D, k % 2 ? Math.PI - TET : TET, 0.4 + (Math.PI * k) / 2, k % 2 ? Math.PI + 1.2 : 1.2) : polar(D, 0.42 * Math.sqrt(domain.area || 2), 0.4 + Math.PI * k, 1.75);
        out.push({ kind: 'free', fi: a.fi + k, order: 1, J, radius: r, base: r0, sway: 0.5, gain: 1 });
      }
    }
  }
  return out;
}

/**
 * The jets of a surface, ready to emit: each nozzle folded into the fluid's domain, with the copies the engine
 * needs for its two basis directions (ahead, and to the frame's own left).
 */
export function buildJets(model, domain, sc = null) {
  if (!model || !domain || model.kind === 'B') return { kind: domain ? domain.kind : 'B', key: '', radius: 0, jets: [], wells: [] };
  const K = domain.kind, jets = [];
  // (which of a nozzle's copies are places of their own. A domain that is not exact, as that of oooo, hands the
  // nozzle itself back several times, a thousandth of its radius apart: five jets in one, and five times the push.)
  // (the nearest to the nozzle first, so that of the nozzle's own copies the exact one is the one kept)
  const distinctCopies = (copies, key, isHyp, lim, at) => {
    const n = copies.length, at0 = at[0], at1 = at[1], at2 = at[2];
    const order = new Array(n);
    const keyVal = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      order[i] = i;
      const v = copies[i][key];
      keyVal[i] = isHyp ? (at2 * v[2] - at0 * v[0] - at1 * v[1]) : (at0 * v[0] + at1 * v[1] + at2 * v[2]);
    }
    order.sort((x, y) => isHyp ? (keyVal[x] - keyVal[y]) : (keyVal[y] - keyVal[x]));
    const keep = [];
    for (let oi = 0; oi < n; oi++) {
      const ci = copies[order[oi]], vi = ci[key];
      const v0 = vi[0], v1 = vi[1], v2 = vi[2];
      let dup = false;
      for (let j = 0; j < keep.length; j++) {
        const vk = keep[j][key];
        const ip = isHyp ? (v2 * vk[2] - v0 * vk[0] - v1 * vk[1]) : (v0 * vk[0] + v1 * vk[1] + v2 * vk[2]);
        if (isHyp ? (ip < lim) : (ip > lim)) { dup = true; break; }
      }
      if (!dup) keep.push(ci);
    }
    return keep;
  };
  const distinctH = (copies, r, at) => distinctCopies(copies, 'q', true, Math.cosh(0.5 * r), at);
  const distinctS = (copies, r, at) => distinctCopies(copies, 'p', false, Math.cos(0.5 * r), at);
  // (a colouring or a timing is on: the nozzles are those of the surface's own piece, each laid once in every copy
  // of it that the fluid's piece holds)
  const tc = domain.tc || null;
  const sources = jetNozzles(model, tc ? tc.base : domain, sc, tc);
  // A cone or mirror corner needs its own orbit. Apply the ordinary source
  // budget per piece, before copying. Coincident wells merge after colouring.
  // Free flows need space for at least one complete orbit. Otherwise the
  // emission loop could stop partway through the copies of its first jet.
  const centres = tc && sources.some(s => s.kind === 'corner' || s.kind === 'cone');
  const maxJets = !tc ? MAX_JETS : Math.max(TC_MAX_JETS, (centres ? MAX_JETS : 1) * tc.N);
  const maxWells = !tc ? MAX_WELLS : centres ? Math.max(TC_MAX_WELLS, MAX_WELLS * tc.N) : TC_MAX_WELLS;
  const nozzles = tc ? tcNozzles(tc, sources, domain.mid, maxJets) : sources;
  const lost = [];
  const sym = K === 'H' && domain.colorSym ? domain.colorSym : null;
  const coded = (copies) => {
    if (sym) for (const c of copies) c.c = permCode(foldPoint(domain, c.q).colorPerm);
    return copies;
  };
  // Wells sit at point features / cusp tips where advection carries zero net ink onto the point itself.
  const wellAt = (wl) => {
    const J = wl.J, R = wl.radius;
    if (!(R > 0) || !(Number.isFinite(J[2]) && Number.isFinite(J[5]) && Number.isFinite(J[8]))) return null;
    if (K === 'H') {
      const q = foldPoint(domain, [J[2], J[5], J[8]]).q, z = toDisc(q);
      if (!(z[0] * z[0] + z[1] * z[1] < 0.9955)) return null;
      // Drop shallow wells where grid cells exceed wellCoarse * R (avoids slider hopping); keep deep cusp wells.
      // (not under a colouring: there every copy of a well stays, or the copies would not be one another's images)
      if (!wl.deep && !tc && cellAt(domain, z) > TUNE.wellCoarse * R) return null;
      const cs = nearbySplatCopies(domain, q, [0, 0], R, MAX_SPLAT_COPIES);
      // Deep cusp wells need tiny dedup threshold so parabolic copies across the Dirichlet wall stay paired.
      const dedupR = wl.deep ? 2e-3 : R;
      return { radius: R, deep: wl.deep || 0, tone: wl.tone || 0, copies: coded(distinctH(cs, dedupR, q).map((c) => ({ q: c.q, v: [0, 0] }))) };
    }
    if (K === 'E') {
      const [ia, ib, ic, id] = domain.inv, x = J[2], y = J[5];
      return { radius: R, deep: 0, uv: [wrap01(ia * x + ib * y), domain.frieze ? clamp(0.5 + ic * x + id * y, 0.02, 0.98) : wrap01(ic * x + id * y)] };
    }
    const p = [J[2], J[5], J[8]], cs = nearbySplatCopiesS(domain, p, [0, 0, 0], R, MAX_SPLAT_COPIES), home = cs.length ? cs[0].p : p;
    return { radius: R, deep: 0, copies: distinctS(cs, R, home).map((c) => ({ p: c.p, v: [0, 0, 0] })) };
  };
  // (a well belongs to its feature, not to the feature's jet: a feature out by the rim, whose jet a stand-in has
  // taken over, keeps its wells where it is)
  const keyOf = (o) => `${o.kind}:${o.fi}:${o.part || 0}`, wells = [];
  for (let ni = 0; ni < nozzles.length && jets.length < maxJets; ni++) {
    const nz = nozzles[ni], J = nz.J, r = nz.radius, i = jets.length;
    if (!J.every(Number.isFinite)) continue;
    const base = { index: i, kind: nz.kind, fi: nz.fi, order: nz.order, part: nz.part || 0, sway: nz.sway, gain: nz.gain, turn: nz.turn || 0, radius: r, base: nz.base || r, sub: nz.sub || 0, up: nz.up || 0 };
    if (tc) { base.tcv = nz.tcv; base.src = nz.src; base.tcc = nz.tcc; base.tct = nz.tct || 0; base.tcr = nz.tcr || 0; }
    if (K === 'H') {
      const f = foldPoint(domain, [J[2], J[5], J[8]]), q = f.q, z = toDisc(q);
      // (under a colouring a copy out where the grid is coarse stays too: its jet is blurred there, and it is there)
      if (!(z[0] * z[0] + z[1] * z[1] < 0.985) || (!tc && cellAt(domain, z) > TUNE.coarse * (nz.base || r))) { lost.push(nz); continue; }
      const tb = tangentBasis(z), t = apply(f.M, [J[0], J[3], J[6]]), l = apply(f.M, [J[1], J[4], J[7]]);
      const ahead = [mdot(t, tb.e1), mdot(t, tb.e2)], left = [mdot(l, tb.e1), mdot(l, tb.e2)];
      jets.push({ ...base, q, ahead, left, copies: coded(distinctH(nearbySplatCopies2(domain, q, ahead, left, r, MAX_SPLAT_COPIES), r, q)) });
    } else if (K === 'E') {
      const [ia, ib, ic, id] = domain.inv, x = J[2], y = J[5], vRaw = domain.frieze ? 0.5 + ic * x + id * y : wrap01(ic * x + id * y);
      const na = Math.hypot(J[0], J[3]) || 1, nl = Math.hypot(J[1], J[4]) || 1;
      jets.push({ ...base, uv: [wrap01(ia * x + ib * y), domain.frieze ? clamp(vRaw, 0.14, 0.86) : vRaw], ahead: [J[0] / na, J[3] / na], left: [J[1] / nl, J[4] / nl] });
    } else {
      const p = [J[2], J[5], J[8]], rawCopies = nearbySplatCopiesS2(domain, p, [J[0], J[3], J[6]], [J[1], J[4], J[7]], r, MAX_SPLAT_COPIES);
      const home = rawCopies.length ? rawCopies[0].p : p;
      jets.push({ ...base, p: home, copies: distinctS(rawCopies, r, home) });
    }
  }
  // A surface of many handles: its tile runs out to the rim of the disc, where the fluid's grid cannot carry a
  // stream. A feature that stands out there lends its colour to a jet nearer the middle: on a ring round the
  // middle of the fluid's domain, well inside it, each as far from the others as the ring allows, blowing round.
  if (K === 'H' && !tc && lost.length && domain.walls && domain.walls.length) {
    const inr = 0.5 * Math.acosh(Math.max(1, domain.walls[0].w[2])), rho = clamp(0.62 * inr, 0.25, 1.2), step = STEP.H;
    const placed = jets.map((j) => j.q), N = 24;
    const far = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
    for (const nz of lost) {
      if (jets.length >= Math.min(MAX_JETS, 8)) break;
      let best = null, bd = -1, slot = 0;
      for (let k = 0; k < N; k++) {
        const F = mul(rot((TAU * k) / N), mul(step(rho), rot(Math.PI / 2 - 0.45))), q = [F[2], F[5], F[8]];
        let d = Infinity; for (const o of placed) d = Math.min(d, far(q, o));
        if (d > bd + 1e-9) { bd = d; best = F; slot = k; }
      }
      if (!best || !(bd > 4 * (nz.base || nz.radius))) break;
      const q = [best[2], best[5], best[8]], z = toDisc(q), r = nz.base || nz.radius;
      const tb = tangentBasis(z), t = [best[0], best[3], best[6]], l = [best[1], best[4], best[7]];
      const ahead = [mdot(t, tb.e1), mdot(t, tb.e2)], left = [mdot(l, tb.e1), mdot(l, tb.e2)];
      const rawCopies = nearbySplatCopies2(domain, q, ahead, left, r, MAX_SPLAT_COPIES);
      placed.push(q);
      jets.push({ index: jets.length, kind: nz.kind, fi: nz.fi, order: nz.order, part: nz.part || 0, sway: 0.45, gain: 1, turn: 0, radius: r, base: r, sub: 0, up: 0, moved: 1, slot, q, ahead, left, copies: distinctH(rawCopies, r, q) });
    }
  }
  // Normalize default-view screen turbulence speed across spheres, wallpapers, friezes, and hyperbolic
  // orbifolds relative to the wallpaper baseline (2222: base=0.056 at scaleE=R/2.35).
  // On S, scale by the hemisphere-to-disc area ratio (1/sqrt(2)) with sqrt-radius scaling (exp=0.5) so
  // low-order spheres (1, x, *, 22, 2*, *22, 33) keep constant nozzle acceleration u^2/(2r) instead of stalling,
  // without blowing up high-order spheres (532, *532).
  // Rosettes keep their own calibrated open-plane reach so streams still light all four corners of the 2.88 plane.
  if (!(K === 'E' && domain.rosette)) {
    const screenScale = K === 'S' ? Math.SQRT1_2 : K === 'E' ? 1 / 2.35 : 0.5;
    const refProd = 0.056 / 2.35;
    const exp = K === 'S' ? 0.5 : 0.82;
    for (const j of jets) {
      const prod = (j.base || j.radius) * screenScale;
      if (prod > 1e-6) {
        const norm = clamp(Math.pow(refProd / prod, exp), 0.28, j.up ? 1.0 : 1.85);
        if (Math.abs(norm - 1) >= 1e-3) j.gain *= norm;
      }
    }
  }
  // (the colours: a feature's own, in the order the page colours its features. The second jet of a cusp keeps its
  // first one's, and so does a jet that stands in for a feature out by the rim; jets that share a feature
  // otherwise, as the corners of one crown, take the next colours free.)
  // (under a colouring the copies of one nozzle are one jet many times over: they share its ink)
  const used = new Set(), own = new Map(), ofSrc = new Map();
  for (const j of jets) {
    if (tc && ofSrc.has(j.src)) { j.ink = ofSrc.get(j.src); continue; }
    if ((j.sub || j.moved) && own.has(j.fi)) { j.ink = own.get(j.fi); if (tc) ofSrc.set(j.src, j.ink); continue; }
    let c = ((j.fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length;
    for (let s = 0; s < JET_INKS.length && used.has(c); s++) c = (c + 1) % JET_INKS.length;
    used.add(c);
    own.set(j.fi, c);
    j.ink = c;
    if (tc) ofSrc.set(j.src, c);
  }
  // (the name a jet keeps from one laying to the next, carryJets: its feature, which corner of a crown, which of
  // the feature's jets it is, for a stand-in its place on the ring, and under a colouring which copy it is)
  const told = new Map();
  for (const j of jets) {
    const stem = `${j.kind}:${j.fi}:${j.part ? 'c' + j.part : ''}${j.sub ? 's' : ''}${j.moved ? 'm' + j.slot : ''}${tc ? '@' + j.tcv : ''}`, n = told.get(stem) || 0;
    told.set(stem, n + 1);
    j.name = `${stem}:${n}`;
  }
  // (under a colouring a nozzle's wells are taken in every copy or in none)
  let wellsOk = true;
  for (const nz of nozzles) {
    const list = nz.wells || [];
    if (tc && nz.tcv === 0) wellsOk = wells.length + tc.N * list.length <= maxWells;
    if (tc && !wellsOk) continue;
    for (const wl of list) {
      if (wells.length >= maxWells) break;
      const w = wellAt(wl);
      if (w && (w.uv || (w.copies && w.copies.length))) wells.push({ ...w, key: keyOf(nz), fi: nz.fi, ...(tc ? { tcv: nz.tcv, src: nz.src, tcc: nz.tcc, tct: nz.tct || 0, tcr: nz.tcr || 0 } : null) });
    }
  }
  // (a well's ink is its feature's: that of the feature's first jet, or of the jet that stands in for it)
  const inkOf = new Map(), toldW = new Map();
  for (const j of jets) if (!inkOf.has(keyOf(j))) inkOf.set(keyOf(j), j.ink);
  wells.forEach((w, i) => {
    const n = toldW.get(w.key) || 0;
    toldW.set(w.key, n + 1);
    w.index = i;
    w.name = `well:${w.key}:${n}`;
    w.ink = inkOf.has(w.key) ? inkOf.get(w.key) : own.has(w.fi) ? own.get(w.fi) : ((w.fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length;
  });
  // A colour symmetry (color-sym.js; his notes of Wed 9 Dec 2026): the three inks are slots that the walls permute,
  // and a jet's own is one that the wall it runs beside keeps, so that the jet and its mirror image, side by side
  // along that wall, are one plume of one colour. `hue` is then the ink the jet is drawn in, in place of its own of
  // JET_INKS, and `cslot` its slot.
  if (sym && sym.inks) {
    const first = new Map();
    jets.forEach((j, i) => { if (!first.has(keyOf(j))) first.set(keyOf(j), i); });
    const slots = slotsFor(domain, jets, wells.map((w) => ({ copies: w.copies, radius: w.radius, of: first.has(w.key) ? first.get(w.key) : -1 })));
    jets.forEach((j, i) => { j.cslot = slots.jets[i]; j.beside = slots.walls[i]; j.hue = sym.inks[j.cslot]; });
    wells.forEach((w, i) => { w.cslot = slots.wells[i]; w.hue = sym.inks[w.cslot]; });
  }
  // A colouring and a timing ("Time + Color", tc-kernel.js): the copy of the value v gives its ink at the time, and
  // where there are colours in the colour, that the value says. `tph`: how far behind the home copy it runs, as a
  // part of the period; `hue`: the ink of its colour, in place of its feature's own.
  // `tback`: its round runs backwards. A value may turn time round (a space-time crystal's symmetry): the copy then
  // does at the time t what the home copy does at −(t − τ T/m), and so do its nozzles: their flash, their sway and
  // the bands of their tones come in the home copy's order turned round. What a nozzle does is laid on the fluid as
  // a push and as ink, and both stand as they are under a film run backwards, so the push is the home copy's own,
  // carried over. The ink that the fluid then carries off does not run backwards: the fluid is not a film. The law
  // holds of what drives the fluid (as the paper has it of a driven crystal's potential), and the Clocks show it whole.
  // (The nozzle's own time at home, `tct` and `tcr`, is a motion of the period's circle too, taken over from the last
  //  piece under a slider: the copy's time is the value's motion after the nozzle's.)
  if (tc) {
    // (colours that no generator moves are no colouring: the jets keep their features' own inks, as under a timing alone)
    const colored = tc.n > 1 && tc.vals.some((v) => v.p.some((x, c) => x !== c));
    for (const o of [...jets, ...wells]) {
      const v = tc.vals[o.tcv], sv = v.r ? -1 : 1;
      o.tph = ((((v.t + sv * (o.tct || 0)) % tc.m) + tc.m) % tc.m) / tc.m;
      o.tback = !!v.r !== !!o.tcr;
      o.tfwd = !v.r;       // (its copy's own time runs forwards: under a film run backwards, only such a copy lays ink)
      if (colored) { o.tccNow = tcColorOf(tc, o.tcv, o.tcc); o.hue = tcInk(tc.n, o.tccNow); }
    }
    // A cone or mirror corner can be fixed in space but shifted in time.
    // Keep one physical site and all its distinct arrival times. mixedTc on
    // the site groups presets as before. On each arrival it means that the
    // *same instant* has conflicting colours, not that later flashes change hue.
    // A copy whose time runs backwards arrives there too, with its round turned
    // round: `phases` are the arrivals that run forwards, `phasesBack` the others.
    const pulseOf = ({ tph, tback, tfwd, tcv, tccNow, hue, ink, fi, tone, mixedTc }) =>
      ({ tph, tback: !!tback, tfwd: !!tfwd, tcv, tccNow, hue, ink, fi, tone, mixedTc });
    const keptWells = [];
    const wellSamePlace = (a, b) => {
      if (Math.abs(a.radius - b.radius) > 1e-6) return false;
      const tol = 0.25 * a.radius;
      if (K === 'H') {
        const qa = a.copies[0]?.q, qb = b.copies[0]?.q;
        return !!(qa && qb && Math.acosh(Math.max(1, qa[2] * qb[2] - qa[0] * qb[0] - qa[1] * qb[1])) < tol);
      }
      if (K === 'S') {
        const pa = a.copies[0]?.p, pb = b.copies[0]?.p;
        return !!(pa && pb && Math.acos(Math.max(-1, Math.min(1, pa[0] * pb[0] + pa[1] * pb[1] + pa[2] * pb[2]))) < tol);
      }
      if (a.uv && b.uv) {
        const syms = domain.syms && domain.syms.length ? domain.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
        return syms.some((s) => euclidSymDist(domain, a.uv, b.uv, s) < tol);
      }
      return false;
    };
    for (const w of wells) {
      const prev = keptWells.find((o) => o.key === w.key && wellSamePlace(o, w));
      if (prev) {
        if (!prev.phases && (prev.tph !== w.tph || !prev.tback !== !w.tback)) prev.phases = [pulseOf(prev)];
        if (prev.phases) {
          const pulse = prev.phases.find(p => p.tph === w.tph && p.tback === !!w.tback);
          if (!pulse) prev.phases.push(pulseOf(w));
          else {
            if (colored && pulse.tccNow !== w.tccNow) pulse.mixedTc = true;
            if (w.tfwd) pulse.tfwd = true;
          }
        } else if (w.tfwd) prev.tfwd = true;
        if (colored && prev.tccNow !== w.tccNow) prev.mixedTc = true;
      } else {
        keptWells.push(w);
      }
    }
    keptWells.forEach((w, i) => {
      w.index = i;
      if (!w.phases) return;
      const back = w.phases.filter(p => p.tback).sort((a, b) => a.tph - b.tph);
      if (back.length) { w.phasesBack = back; w.phases = w.phases.filter(p => !p.tback); }
      if (w.phases.length) w.phases.sort((a, b) => a.tph - b.tph); else delete w.phases;
    });
    // A film run backwards (fluid-turn-gl.js): the fluid is one that runs forwards, and what a copy does whose time
    // is turned round is the film's to show, the rounds that arrive at a shared site among it. So under a shown film
    // a site lays the arrivals of the copies that run forwards alone: `fwdOnly` is the site with those (null: it has
    // none, and lays nothing). A site of one arrival says the same by its own `tfwd`.
    if (tc.vals.some((v) => v.r)) {
      for (const w of keptWells) {
        if (!w.phases && !w.phasesBack) continue;
        const a = (w.phases || []).filter((p) => p.tfwd), b = (w.phasesBack || []).filter((p) => p.tfwd);
        w.fwdOnly = a.length || b.length ? { src: w.src, ...(a.length ? { phases: a } : {}), ...(b.length ? { phasesBack: b } : {}) } : null;
      }
    }
    tc.jetPacketsPerStep = jets.length + keptWells.length;
    const coverage = { sources: sources.length, copies: tc.N, expected: sources.length * tc.N, placed: jets.length };
    return { kind: K, key: domain.key || '', radius: jetRadius(tc.base), jets, wells: keptWells, tc: { period: tc.period, n: tc.n, m: tc.m, N: tc.N, text: tc.text, coverage } };
  }
  return { kind: K, key: domain.key || '', radius: jetRadius(domain), jets, wells };
}

/** How far apart two frames stand (a nozzle's place and heading): { pos, dir }, their own points and a point `s` ahead of each. */
function frameGap(kind, F, G, s) {
  const gap = (a, b) => (kind === 'H' ? Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
    : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
      : Math.hypot(a[0] - b[0], a[1] - b[1]));
  const ahead = (M) => {
    if (kind === 'E') { const l = Math.hypot(M[0], M[3]) || 1; return [M[2] + (s * M[0]) / l, M[5] + (s * M[3]) / l, 1]; }
    const c = kind === 'H' ? Math.cosh(s) : Math.cos(s), sn = kind === 'H' ? Math.sinh(s) : Math.sin(s);
    return [sn * M[0] + c * M[2], sn * M[3] + c * M[5], sn * M[6] + c * M[8]];
  };
  return { pos: gap([F[2], F[5], F[8]], [G[2], G[5], G[8]]), dir: gap(ahead(F), ahead(G)) };
}

/**
 * The colour and the time a nozzle had on the last piece of surface, for the piece that is that one reshaped
 * (tc.prev, tc-kernel.js): { c, t } or null where the last piece had no such nozzle there. The nozzle's home frame
 * J0 is laid over the last piece; the copy of that piece it comes into is found, and there the last piece's own
 * nozzle of the same feature that stands in the same place with the same heading. A nozzle on a point where copies
 * meet (a cone point, a corner) stands in several copies at once: the walk goes on round the point, from copy to
 * copy, to the one where the headings agree.
 */
function carriedLabel(tc, key, J0, radius) {
  const pv = tc.prev, old = pv && pv.tc;
  if (!old || !old.laid || !old.laid.length) return null;
  const cands = old.laid.filter((c) => c.key === key);
  if (!cands.length) return null;
  const kind = tc.kind, s = kind === 'E' ? Math.max(1e-9, 0.5 * radius) : 0.3, tol = 0.7 * tcDepth(old), N = old.N;
  const Y = mul(pv.A, J0), loc = tcLocate(old, [Y[2], Y[5], Y[8]]);
  let best = null, frontier = [{ F: mul(loc.f, Y), vi: loc.vi }];
  const seen = new Set(), sig = (F) => [F[2], F[5], F[0], F[3]].map((x) => Math.round(x * 2000)).join(',');
  seen.add(sig(frontier[0].F));
  for (let depth = 0; depth <= 8 && frontier.length; depth++) {
    const next = [];
    for (const st of frontier) {
      for (const c of cands) {
        const g = frameGap(kind, st.F, c.J, s);
        if (g.pos <= tol && (!best || g.pos + g.dir < best.score)) best = { score: g.pos + g.dir, c, vi: st.vi };
      }
      if (depth === 8) continue;
      for (const wl of old.walls) {
        const F2 = mul(wl.gInv, st.F);
        if (!cands.some((c) => frameGap(kind, F2, c.J, s).pos <= tol)) continue;
        const k = sig(F2);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ F: F2, vi: old.mul[st.vi * N + wl.vi] });
      }
    }
    frontier = next;
  }
  if (!best) return null;
  // (the copy's value after the nozzle's own time there: tc-group.js, valMul)
  const v = old.vals[best.vi], m = old.m;
  return { c: v.p[best.c.tcc % v.p.length], t: (((v.t + (v.r ? -1 : 1) * (best.c.tct || 0)) % m) + m) % m, r: !!v.r !== !!best.c.tcr ? 1 : 0 };
}

/**
 * The nozzles of the surface's own piece, each laid once in every copy of it ("Time + Color"): whole sets of copies
 * only, as many nozzles as the budget has room for. Each copy knows its value (`tcv`), the nozzle it is a copy of
 * (`src`), and the colour number and the part of the period its nozzle has at home (`tcc`, `tct`; `tcr`: its round
 * runs backwards there, which a nozzle taken over from a copy that turned time round does). The home ones
 * are written on the piece's own account (`tc.laid`), for the next piece to take over (carriedLabel). `mid`: from the
 * frame of the surface's own piece to the frame of the fluid's, where that has one of its own (fluid-domain.js).
 */
function tcNozzles(tc, nozzles, mid, budget) {
  const N = tc.N, most = Math.max(1, Math.floor(budget / N)), out = [], laid = [];
  let src = 0;
  for (const nz of nozzles) {
    if (src >= most) break;
    const J = nz.J;
    if (!J.every(Number.isFinite)) continue;
    const moves = tcMoves(tc, [J[2], J[5], J[8]]), J0 = mul(moves[0].M, J);
    // (the colour at home: the first one; but a jet that runs beside a mirror takes one that the mirror keeps, where
    // there is one, so that the jet and its image across the mirror are one plume of one colour)
    let tcc = 0, tct = 0, tcr = 0;
    if (tc.n > 1) {
      const mr = tcMirrorBeside(tc, [J0[2], J0[5], J0[8]]);
      if (mr && (nz.kind === 'corner' || nz.kind === 'mirror' || mr.dist < 2 * nz.radius)) {
        const p = tc.vals[mr.vi].p;
        if (p[0] !== 0) { const kept = p.findIndex((x, c) => x === c); if (kept >= 0) tcc = kept; }
      }
    }
    // (the piece is the last one reshaped by a slider: the nozzle keeps the colour and the time it had there)
    const key = `${nz.kind}:${nz.fi}:${nz.part || 0}:${nz.sub || 0}`;
    const was = tc.prev ? carriedLabel(tc, key, J0, nz.radius) : null;
    if (was) { tcc = was.c; tct = was.t; tcr = was.r || 0; }
    laid.push({ key, J: J0, tcc, tct, tcr });
    for (const mv of moves) {
      const M = mid ? mul(mid, mv.M) : mv.M;
      out.push({ ...nz, J: mul(M, J), wells: (nz.wells || []).map((wl) => ({ ...wl, J: mul(M, wl.J) })), tcv: mv.vi, src, tcc, tct, tcr });
    }
    src++;
  }
  tc.laid = laid;
  return out;
}

/** The ink a jet or a well is drawn in: its own of JET_INKS, or under a colour symmetry the ink of its slot (buildJets). */
export const inkOfJet = (jet) => jet.hue || JET_INKS[jet.ink % JET_INKS.length];

/** How long a jet that has just appeared takes to come up to its full push, and how fast a nozzle's width follows a change (seconds). */
export const FADE_SEC = 0.8, WIDTH_SEC = 0.35;

/**
 * A new laying of the jets takes over from the one before. A slider moved, so the fluid's domain was built anew and
 * the jets with it: a jet that was streaming goes on at the strength and the width it had, and one that was not
 * there (the print has just opened; a feature came in from the rim, or went out to it and a stand-in took its
 * place) starts from nothing and comes up over FADE_SEC. Nothing of the jets changes at a stroke.
 */
export function carryJets(prev, next) {
  if (!next || !next.jets) return next;
  const old = new Map();
  if (prev && prev.jets && prev.kind === next.kind) for (const j of prev.jets) old.set(j.name, j);
  for (const j of next.jets) {
    const o = old.get(j.name);
    j.live = o ? (o.live === undefined ? 1 : o.live) : 0;
    j.wide = o ? (o.wide === undefined ? o.radius : o.wide) : j.radius;
  }
  const oldW = new Map();
  if (prev && prev.wells && prev.kind === next.kind) for (const w of prev.wells) oldW.set(w.name, w);
  for (const w of next.wells || []) { const o = oldW.get(w.name); w.live = o ? (o.live === undefined ? 1 : o.live) : 0; }
  if (prev && prev.tick) next.tick = prev.tick;
  return next;
}

/** `dt` seconds of that: the jets that are coming up come up, and a width that changed follows. */
export function easeJets(set, dt) {
  if (!set || !set.jets || !(dt > 0)) return set;
  const k = 1 - Math.exp(-dt / WIDTH_SEC);
  for (const j of set.jets) {
    if (j.live !== undefined && j.live < 1) j.live = Math.min(1, j.live + dt / FADE_SEC);
    if (j.wide !== undefined && j.wide !== j.radius) {
      j.wide += (j.radius - j.wide) * k;
      if (Math.abs(j.wide - j.radius) < 1e-3 * j.radius) j.wide = j.radius;
    }
  }
  for (const w of set.wells || []) if (w.live !== undefined && w.live < 1) w.live = Math.min(1, w.live + dt / FADE_SEC);
  return set;
}

/** How long the waves of a jet's push and of its sway are (seconds). */
const WAVE_SEC = 5.3, SWAY_SEC = 7.9;

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (x) => x * x * (3 - 2 * x);

/** How long a well's ink takes to go from one tone of its colour to the other and back (seconds). */
export const WELL_SEC = 11;

// At a simultaneous colour conflict a neutral is invariant under every
// permutation. Keep the two tone levels of the palette for Fill and daylight.
const grayTone = key => Array(3).fill(JET_INKS.reduce((s, ink) => s + ink[key][0] + ink[key][1] + ink[key][2], 0) / (3 * JET_INKS.length));
const neutralWellInk = { a: grayTone('a'), b: grayTone('b') };
const wellInk = w => w.mixedTc ? neutralWellInk : inkOfJet(w);

/** The colour of a well at the time t: its feature's ink, drifting slowly between its two tones (a well that changed tone with the bands would blink). `period`: under a timing, the one period everything keeps (seconds). */
export function wellColor(jet, t, period = 0) {
  const ink = wellInk(jet);
  return mix3(ink.a, ink.b, 0.5 + (jet.tone ? -0.5 : 0.5) * Math.sin((TAU * t) / (period > 0 ? period : WELL_SEC + 0.7 * (jet.fi || 0)) + 1.3 * (jet.fi || 0)));
}

/** The colour a jet's ink has at the time t (seconds). */
export function jetColor(jet, t) {
  const ink = inkOfJet(jet);
  // two tones in turn, with a soft edge between the bands
  const ph = (t / TUNE.band + 0.37 * jet.index) % 2, tri = ph < 1 ? ph : 2 - ph;
  return mix3(ink.a, ink.b, smooth(clamp((tri - 0.3) / 0.4, 0, 1)));
}

/**
 * The flashes of the `glow` look. A jet flashes once in FLASH_SEC seconds, and a little more by its number, so that no
 * two keep step; the golden section sets them apart at the start. A flash comes up in FLASH_UP of that time and dies
 * away with FLASH_DOWN of it for its time constant. A well gives ink for WELL_ON of its own round (WELL_FLASH_SEC).
 */
export const FLASH_SEC = 4.6, FLASH_UP = 0.07, FLASH_DOWN = 0.2, WELL_FLASH_SEC = 6.2, WELL_ON = 0.16;
const GOLD = 0.6180339887498949, frac = (x) => x - Math.floor(x);
/** A flash, by how far through its round the jet is (0 to 1): 0 between two flashes, 1 at the peak. */
const flashAt = (ph) => (ph < FLASH_UP ? smooth(ph / FLASH_UP) : Math.exp(-(ph - FLASH_UP) / FLASH_DOWN));
/** How far into its flash the jet of number k is at the time t (seconds): 0 between two flashes, 1 at the peak. */
export function jetFlash(k, t) {
  return flashAt(frac(t / (FLASH_SEC + 0.43 * (k % 5)) + GOLD * k));
}
/**
 * Out-of-sync dark-ink contrast phase in [0, 1] for jet `k` at time `t`.
 * Cycles black and non-black fluid in balanced proportions (ph in [0.46, 0.94],
 * integral 0.44; avoiding sub-texel stereo edge clipping on S while clearing H/E ponds).
 */
export function jetDarkMix(k, t) {
  return darkAt(frac(t / (FLASH_SEC + 0.43 * (k % 5)) + GOLD * k));
}
/** The same, by how far through its round the jet is (0 to 1). */
function darkAt(ph) {
  if (ph <= 0.46 || ph >= 0.94) return 0;
  if (ph < 0.50) return smooth((ph - 0.46) / 0.04);
  if (ph > 0.90) return smooth((0.94 - ph) / 0.04);
  return 1;
}

/**
 * The jets' time under a colouring or a timing ("Time + Color"). Everything a jet does in time (its flash, its sway,
 * its push, the bands of its two tones) keeps ONE period there, so that the whole of the jets comes round, and the
 * copy of the value v does at the time t what the home copy did a part τ(v) of the period before. A jet's own place
 * in the round is its nozzle's, the same in every copy. `back`: the copy's round runs backwards (its value turns
 * time round): its own time is then that time counted the other way.
 *   { ph (how far through the round, 0 to 1), a (the same as an angle), tl (its own time, seconds) }
 */
export function tcClock(period, tph, t, back = false) {
  const x = t - (tph || 0) * period, tl = back ? -x : x, ph = frac(tl / period);
  return { ph, a: TAU * ph, tl };
}
/** A well throws sparks for this part of the time it gives ink (the first, while the ink is at its hottest). */
export const SPARK_WELL_ON = 0.35;
/** How many things can throw sparks at once (fluid-gl.js keeps a colour and a push for each): the jets, then the wells. */
export const SPARK_EMITTERS = 40;
/** The colour of a spark of this ink: nearly white on a dark ground; on a light one the ink's own deeper tone, whole (a drop of it). */
export function sparkTint(ink) {
  if (TUNE.sparkDay > 0) return [ink.a[0], ink.a[1], ink.a[2]];
  const w = clamp(TUNE.sparkWhite, 0, 1), c = ink.b;
  return [c[0] + (1 - c[0]) * w, c[1] + (1 - c[1]) * w, c[2] + (1 - c[2]) * w];
}
/** Where in its round the well of number i is at the time t: it gives ink while this is under WELL_ON. */
export const wellPhase = (i, t) => frac(t / (WELL_FLASH_SEC + 0.37 * (i % 7)) + GOLD * i + 0.31);

// Fit a full bright/dark cycle between successive arrivals at a shared
// site. Each flash starts at its requested time, while the total duty and
// packet budget stay those of one well. The last interval wraps through 0.
//
// Arrivals whose time runs backwards (`phasesBack`) are the same rounds read
// the other way: each ends at its requested time, and its cycle is fitted
// between it and the arrival before. Where a site has both, the round that is
// nearer its own beginning has the site, and the other one comes back as
// `other`: at the moment a mirror of time stands on, the two are as far in.
function sharedWellClock(w, period, t) {
  const lead = GOLD * (w.src || 0) + 0.31;
  let fwd = null, back = null;
  if (w.phases) {
    const a = w.phases;
    // Give identical boundary samples the same side of a flash even when
    // subtracting a third of a period rounds in opposite directions.
    const now = frac(t / period + lead + 1e-12);
    let i = a.length - 1;
    while (i > 0 && a[i].tph > now) i--;
    if (now < a[i].tph) i = a.length - 1;
    const pulse = a[i], next = a[(i + 1) % a.length];
    const ph = frac(now - pulse.tph) / (frac(next.tph - pulse.tph) || 1);
    fwd = { pulse, next, ph, tl: (ph - lead) * period, other: null };
  }
  if (w.phasesBack) {
    const a = w.phasesBack, n = a.length;
    // (a round run backwards is at frac(its offset − t/T + lead): it ends where this, less the lead, comes to its offset)
    const now = frac(t / period - lead - 1e-12);
    let i = 0;
    while (i < n - 1 && a[i].tph < now) i++;
    if (a[i].tph < now) i = 0;
    const pulse = a[i], next = a[(i + n - 1) % n];
    const ph = frac(pulse.tph - now) / (frac(pulse.tph - next.tph) || 1);
    back = { pulse, next, ph, tl: (ph - lead) * period, other: null };
  }
  if (!fwd || !back) return fwd || back;
  const first = fwd.ph <= back.ph ? fwd : back;
  first.other = first === fwd ? back : fwd;
  return first;
}

const mixTo = (c, target, w) => { c[0] += (target[0] - c[0]) * w; c[1] += (target[1] - c[1]) * w; c[2] += (target[2] - c[2]) * w; };
const mixWhite = (c, w) => { c[0] += (1 - c[0]) * w; c[1] += (1 - c[1]) * w; c[2] += (1 - c[2]) * w; };
const DARK_PLUME_INK = [0, 0, 0];

/**
 * Emitted jet/well packets for one simulation frame. `turned`: a film run backwards is shown (fluid-turn-gl.js), so a
 * site that copies reach from both ways of time lays the arrivals of those that run forwards alone (the loop leaves
 * out the jets of the others: the first packets are the jets', one each, in their order).
 */
export function jetPackets(set, t, dt = 1 / 60, speed = TUNE.speed, turned = false) {
  if (!set || !set.jets || !(set.jets.length || (set.wells && set.wells.length))) return [];
  const jets = set.jets, nj = jets.length, kind = set.kind;
  const out = new Array(nj), step = clamp(dt, 1 / 240, 1 / 20);
  const every = Math.max(1, Math.round(TUNE.every)), tick = (set.tick = ((set.tick || 0) + 1) % 1048576);
  const upMin = TUNE.up, swayTune = TUNE.sway, inkTune = TUNE.ink;
  const invBand = 1 / TUNE.band, tauT = TAU * t, invSway26 = 1 / (2.6 * SWAY_SEC);
  const flashing = TUNE.flash > 0, hot = flashing ? clamp(TUNE.hot, 0, 1) : 0;
  const sparking = flashing && !(TUNE.sparkOff > 0);
  const sparkRate = sparking ? Math.max(0, TUNE.sparks) : 0, sparkWell = sparking ? Math.max(0, TUNE.sparkWell) : 0;
  // (a colouring or a timing is on: one period for everything, and each copy its own part of it behind: tcClock)
  const tcT = set.tc && set.tc.period > 0 ? set.tc.period : 0, tcBands = tcT > 0 ? 2 * Math.max(1, Math.round(tcT / (2 * TUNE.band))) : 0;
  const wellSlot0 = Math.max(MAX_JETS, nj), sparkSlots = SPARK_EMITTERS - 4;
  // Sparks have a fixed pool independent of dye. Never light only part of an orbit.
  const jetSparkSlots = set.tc ? sparkSlots - sparkSlots % set.tc.N : sparkSlots;
  // The colour of a jet's ink where its bands, its flash and its dark part stand: its two tones in turn with a soft
  // edge between them, drawn to black through the dark part of its round and to white in its flash.
  const darkOf = (dark) => ((flashing && hot > 0 && TUNE.darkPlume > 0) ? clamp(TUNE.darkPlume, 0, 1) * dark : 0);
  const shade = (ink, ph, fl, darkMix) => {
    const tri = ph < 1 ? ph : 2 - ph, color = mix3(ink.a, ink.b, smooth(clamp((tri - 0.3) / 0.4, 0, 1)));
    if (darkMix > 0) mixTo(color, DARK_PLUME_INK, darkMix);
    else if (hot > 0 && fl > 0) mixWhite(color, hot * fl * fl);
    return color;
  };
  // The colour it had a step before. A window lays a stream's ink in the colour of the moment the fluid left the
  // nozzle, between the two (zStreamInk of fluid-zoom-core.js): a ramp of colour laid whole at every step is a stair.
  // (Not asked on the sphere, whose window lays the soft spot.)
  const shadeWas = (j, k, ink) => {
    const tt = t - step;
    if (tcT > 0) {
      const s = j.src || 0, ck = tcClock(tcT, j.tph, tt), fph = frac(ck.ph + GOLD * s);
      return shade(ink, frac(0.5 * (tcBands * ck.ph + 0.37 * s)) * 2, flashing ? flashAt(fph) : 0, darkOf(flashing ? darkAt(fph) : 0));
    }
    return shade(ink, (tt * invBand + 0.37 * k) % 2, flashing ? jetFlash(k, tt) : 0, darkOf(flashing ? jetDarkMix(k, tt) : 0));
  };
  for (let ji = 0; ji < nj; ji++) {
    const j = jets[ji];
    const k = j.index, r = j.wide === undefined ? j.radius : j.wide, live = j.live === undefined ? 1 : smooth(clamp(j.live, 0, 1));
    const u0 = speed * (j.base || r);
    const u = (j.up && upMin > u0 ? upMin : u0) * j.gain;
    let fl, wave, ang, ph, dark;
    if (tcT > 0) {
      const s = j.src || 0, ck = tcClock(tcT, j.tph, t, j.tback), fph = frac(ck.ph + GOLD * s);
      fl = flashing ? flashAt(fph) : 0;
      dark = flashing ? darkAt(fph) : 0;
      wave = flashing ? 0.58 + 1.05 * fl + 0.18 * dark : 0.78 + 0.22 * Math.sin(ck.a + 1.7 * s);
      ang = swayTune * j.sway * Math.sin(ck.a + 2.4 * s) + (j.turn ? 0.25 * j.turn * Math.sin(2 * ck.a + s) : 0);
      ph = frac(0.5 * (tcBands * ck.ph + 0.37 * s)) * 2;
    } else {
      fl = flashing ? jetFlash(k, t) : 0;
      dark = flashing ? jetDarkMix(k, t) : 0;
      wave = flashing ? 0.58 + 1.05 * fl + 0.18 * dark : 0.78 + 0.22 * Math.sin(tauT / (WAVE_SEC + 0.61 * k) + 1.7 * k);
      ang = swayTune * j.sway * Math.sin(tauT / (SWAY_SEC + 0.83 * k) + 2.4 * k) + (j.turn ? 0.25 * j.turn * Math.sin(tauT * invSway26 + k) : 0);
      ph = (t * invBand + 0.37 * k) % 2;
    }
    const push = ((u * u) / (2 * r)) * step * wave * live;
    const ca = push * Math.cos(ang), sa = push * Math.sin(ang);
    const ink = inkOfJet(j);
    const darkMix = darkOf(dark);
    const color = shade(ink, ph, fl, darkMix), colorWas = kind === 'S' ? null : shadeWas(j, k, ink);
    const dyeRadius = inkTune * r * (0.34 + 0.66 * live) * (flashing ? (darkMix > 0 ? 0.84 + 0.26 * darkMix : 0.8 + 0.45 * fl) : 1);
    if (kind === 'E') {
      out[ji] = { kind: 'E', uv: j.uv, v: [ca * j.ahead[0] + sa * j.left[0], ca * j.ahead[1] + sa * j.left[1]], color, colorWas, radius: r, dyeRadius, stream: true };
    } else {
      const jc = j.copies, nc = jc.length, copies = new Array(nc), isH = kind === 'H';
      for (let ci = 0; ci < nc; ci++) {
        const c = jc[ci], vx = ca * c.a[0] + sa * c.l[0], vy = ca * c.a[1] + sa * c.l[1];
        copies[ci] = isH
          ? (c.c !== undefined ? { q: c.q, v: [vx, vy], c: c.c } : { q: c.q, v: [vx, vy] })
          : { p: c.p, v: [vx, vy, ca * c.a[2] + sa * c.l[2]] };
      }
      // (the sphere's window keeps its soft spot: STREAM_INK's note, fluid-zoom-core.js, has what a ribbon did there)
      out[ji] = isH ? { kind: 'H', copies, color, colorWas, radius: r, dyeRadius, stream: true } : { kind: 'S', splats: copies, copies, color, radius: r, dyeRadius };
    }
    if (sparkRate > 0 && kind !== 'S' && fl > 0.15 && live > 0.5 && ji < jetSparkSlots) {
      const n = Math.floor((j.sparkAcc = (j.sparkAcc || 0) + sparkRate * fl * fl * step));
      if (n > 0) {
        j.sparkAcc -= n;
        Object.assign(out[ji], { sparks: n, sparkFrom: ji, sparkKick: TUNE.sparkKick * u, sparkSpread: TUNE.sparkSpread, sparkRho: 0.9 * r, sparkSize: TUNE.sparkSize * (j.base || r), sparkTint: sparkTint(ink) });
      }
    }
  }
  for (const wl of set.wells || []) {
    if ((tick + 3 * wl.index) % every) continue;
    let site = wl;
    if (turned) {
      if (wl.fwdOnly !== undefined) { if (!wl.fwdOnly) continue; site = wl.fwdOnly; } else if (wl.tfwd === false) continue;
    }
    const live = wl.live === undefined ? 1 : smooth(clamp(wl.live, 0, 1));
    const shared = tcT > 0 && (site.phases || site.phasesBack) ? sharedWellClock(site, tcT, t) : null;
    const pulse = shared ? shared.pulse : wl;
    const wck = shared || (tcT > 0 ? tcClock(tcT, wl.tph, t, wl.tback) : null);
    const wph = !flashing ? 0 : shared ? shared.ph : wck ? frac(wck.ph + GOLD * (wl.src || 0) + 0.31) : wellPhase(wl.index, t);
    const darkWell = flashing && hot > 0 && TUNE.darkPlume > 0 && !wl.deep && wph >= 0.46 && wph < 0.88;
    const brightWell = !flashing || (wph < WELL_ON && !(hot > 0 && pulse.mixedTc));
    if (!(live > 0) || !(brightWell || darkWell)) continue;
    const R = wl.radius * (0.2 + 0.8 * live);
    const color = darkWell ? DARK_PLUME_INK.slice() : (wck ? wellColor(pulse, wck.tl, tcT) : wellColor(wl, t));
    // Fill is continuous, so carry the colour to the next pulse without a jump.
    if (!flashing && shared && wellInk(pulse) !== wellInk(shared.next)) mixTo(color, wellColor(shared.next, shared.tl, tcT), smooth(shared.ph));
    // (a site that rounds reach from both ways of time: in Fill it has the two rounds' colours in equal parts, which
    // is the one colour that is the same read either way, and that does not jump where one round hands over to the other)
    if (!flashing && shared && shared.other) {
      const o = shared.other, c2 = wellColor(o.pulse, o.tl, tcT);
      if (wellInk(o.pulse) !== wellInk(o.next)) mixTo(c2, wellColor(o.next, o.tl, tcT), smooth(o.ph));
      mixTo(color, c2, 0.5);
    }
    if (!darkWell && hot > 0) mixWhite(color, hot * (wl.deep > 0 ? 0.25 : 1) * 0.9 * (1 - wph / WELL_ON));
    const pkt = set.kind === 'E'
      ? { kind: 'E', uv: wl.uv, v: [0, 0], color, radius: R, dyeRadius: R, inkOnly: true }
      : set.kind === 'H'
        ? { kind: 'H', copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true, deep: wl.deep || 0 }
        : { kind: 'S', splats: wl.copies, copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true };
    if (!darkWell && sparkWell > 0 && set.kind !== 'S' && !wl.deep && live > 0.5 && wph < SPARK_WELL_ON * WELL_ON && wellSlot0 + wl.index < sparkSlots) {
      const n = Math.floor((wl.sparkAcc = (wl.sparkAcc || 0) + sparkWell * step * every));
      if (n > 0) {
        wl.sparkAcc -= n;
        Object.assign(pkt, { sparks: n, sparkFrom: wellSlot0 + wl.index, sparkRadial: 1, sparkKick: TUNE.sparkWellKick * wl.radius, sparkRho: 0.5 * wl.radius, sparkSize: (TUNE.sparkSize * wl.radius) / Math.max(0.5, TUNE.well), sparkTint: sparkTint(wellInk(pulse)) });
      }
    }
    out.push(pkt);
  }
  return out;
}
