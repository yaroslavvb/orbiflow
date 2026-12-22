// fluid-domain.js — the fluid's piece of surface, for the Fluid, the Jets and the prints that walk it: the exact Dirichlet
// piece round one point on every surface that has a geometry, and under "Time + Color" the copied piece. Each kind of
// surface has a file of its own beside this one. Pure ES module (zero DOM/WebGL).

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { FLIP_X, FLIP_Y, ORIGIN, unitPt, mul, mulInto, apply, inv, invInto, det, toOrigin, tidy, tidyInto, tx } from './hyp.js';
import { geometry, TileSet, areaOf, inCollar, keyOf, cusped, star238cWallSwapsFromMats, applyColorSwap } from './tree.js';
import { Seen, acquireSeen, releaseSeen } from './fluid-domain-splats.js';
import { norm3 } from './gl-math.js';
import { scrollIsometry } from './scroll-frame.js';
import { SYM_INKS, inkBasis } from './color-sym.js';
import { tcPlan, tcApplies } from './tc-kernel.js';
import { tcSetInfo, tcInfo, tcUid } from './tc-store.js';
import { AREA, modelOf } from './flat.js';
import { modelOfEuclid, FRIEZE_STRIP_SCALE } from './euclidean.js';
import { sphereGroup } from './sphere.js';
import { buildPlaneLattice } from './vendor/motion/motion-60hz.js';
import { tcSigOf, domainShapeKey } from './fluid-domain-key.js';
import { ROSETTE_RIM, ROSETTE_FADE, ROSETTE_SYMS, rosetteSyms, generateEuclidSyms, pickGenericEuclidUV, wallpaperPoint, euclidGinv } from './fluid-domain-flat.js';
import { kernelDomainH } from './fluid-domain-kernel.js';
import { Z_FAR, o21Err, clipKleinDomain, isCompactExactArea, collectPolyWalls, polyMaxRadii, polyBoundingBox } from './fluid-domain-poly.js';
import { tightenCuspedCoreBox, extractDomainCusps, nearestCusps } from './fluid-domain-cusps.js';
export { tcSigOf, tcKeySuffix, tcAddressText, domainShapeKey } from './fluid-domain-key.js';
export { ROSETTE_RIM, ROSETTE_FADE, ROSETTE_SYMS } from './fluid-domain-flat.js';
export { MAX_FLUID_CUSPS } from './fluid-domain-cusps.js';

export { star238cWallSwapsFromMats, applyColorSwap };
export {
  MAX_SPLAT_COPIES,
  foldPoint,
  picToDomMatrix,
  picToDomBefore,
  picToDomBeforeExact,
  foldSpherePoint,
  nearbySplatCopiesS,
  tangentBasis,
  pushforwardVel,
  nearbySplatCopiesS2,
  nearbySplatCopies,
  nearbySplatCopies2,
  brushTargetPx,
  FLAT_PEN,
  flatTileInradius,
  viewSplatRadius,
  viewScale,
  strokeSplats,
  strokeEcho,
  strokeEchoes,
  starterSplats,
  unimodularLatticeRemap,
  tcLatticeRemap,
} from './fluid-domain-splats.js';

// A long walk can leave a small O(2,1) error on a far tile. Dividing the whole
// position by sqrt(z² - x² - y²) magnifies it enough to split one image into
// several. Keep the spatial column, with length sinh(d), and the directions
// of travel in the two frames. The map is a boost along them, carrying the
// perpendicular direction with the tile's parity.
function tidyDistantInto(out, g, flip) {
  const s = Math.hypot(g[2], g[5]), h = Math.hypot(1, s), t = Math.hypot(g[6], g[7]);
  const u = g[2] / s, v = g[5] / s, a = g[6] / t, b = g[7] / t;
  const k = flip ? -1 : 1;
  out[0] = h * u * a + k * v * b; out[1] = h * u * b - k * v * a; out[2] = g[2];
  out[3] = h * v * a - k * u * b; out[4] = h * v * b + k * u * a; out[5] = g[5];
  out[6] = s * a; out[7] = s * b; out[8] = h;
}

export { MAX_FLUID_WALLS };

const REACHES = [5.4, 6.8, 8.2];

const NUDGE_X = 0.137;
const NUDGE_Y = 0.059;
const NUDGE_FLAT_Y = 0.15;

const mirrorsOf = (st) =>
  Array.from({ length: st.B || 0 }, (_, k) =>
    ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : [])
  );

const _domTileSetPool = [];
function acquireTileSet() {
  const ts = _domTileSetPool.pop();
  if (ts) { ts.clear(); return ts; }
  return new TileSet(1024);
}
function releaseTileSet(ts) {
  if (_domTileSetPool.length < 4) _domTileSetPool.push(ts);
}
// Reusable flat BFS buffers & scratch matrices for buildFluidDomain (zero per-tile allocations)
let _bfsCap = 4096;
let _bfsY = new Int32Array(_bfsCap);
let _bfsPar = new Uint8Array(_bfsCap);
let _bfsFlip = new Uint8Array(_bfsCap);
let _bfsM = new Float64Array(_bfsCap * 9);
function ensureBfsCap(need) {
  if (need <= _bfsCap) return;
  let cap = _bfsCap;
  while (cap < need) cap <<= 1;
  const nY = new Int32Array(cap), nP = new Uint8Array(cap), nF = new Uint8Array(cap), nM = new Float64Array(cap * 9);
  nY.set(_bfsY); nP.set(_bfsPar); nF.set(_bfsFlip); nM.set(_bfsM);
  _bfsCap = cap; _bfsY = nY; _bfsPar = nP; _bfsFlip = nF; _bfsM = nM;
}
const _domMTmp = new Float64Array(9);
const _domGTmp = new Float64Array(9);
const _domG1Tmp = new Float64Array(9);
const _domGTidy = new Float64Array(9);
const _domV3 = new Float64Array(3);

/**
 * Build the exact fundamental domain for any geometric orbifold (H, E, S); returns null ONLY for bad orbifolds ('B').
 */
/** For every pair of pants, how many cuts away its farthest pair of pants is (the pairs joined along their cuts). */
function pantsReach(st) {
  const n = st.pants.length, at = new Map(), out = new Array(n).fill(0);
  st.pants.forEach((pp, y) => { for (const e of pp) if (e && e.c !== undefined) { if (!at.has(e.c)) at.set(e.c, new Set()); at.get(e.c).add(y); } });
  const next = st.pants.map((pp, y) => { const r = new Set(); for (const e of pp) if (e && e.c !== undefined) for (const z of at.get(e.c)) if (z !== y) r.add(z); return [...r]; });
  for (let y = 0; y < n; y++) {
    const d = new Array(n).fill(-1); d[y] = 0;
    const todo = [y];
    for (let i = 0; i < todo.length; i++) for (const z of next[todo[i]]) if (d[z] < 0) { d[z] = d[todo[i]] + 1; todo.push(z); }
    out[y] = Math.max(...d);
  }
  return out;
}

function computeNbCentres(geo) {
  if (geo._domNbCentres) return { nbCentres: geo._domNbCentres, nbFlips: geo._domNbFlips };
  const nbCentres = new Array(geo.nb.length), nbFlips = new Array(geo.nb.length);
  for (let y = 0; y < geo.nb.length; y++) {
    nbCentres[y] = [null, null]; nbFlips[y] = [null, null];
    for (let par = 0; par < 2; par++) {
      const list = geo.nb[y][par], arr = new Float64Array(list.length * 3), fl = new Uint8Array(list.length);
      for (let k = 0; k < list.length; k++) {
        const r = list[k], c0 = geo.hex[r.y].centre, rM = r.M;
        arr[k * 3] = rM[0] * c0[0] + rM[1] * c0[1] + rM[2] * c0[2];
        arr[k * 3 + 1] = rM[3] * c0[0] + rM[4] * c0[1] + rM[5] * c0[2];
        arr[k * 3 + 2] = rM[6] * c0[0] + rM[7] * c0[1] + rM[8] * c0[2];
        fl[k] = det(rM) < 0 ? 1 : 0;
      }
      nbCentres[y][par] = arr; nbFlips[y][par] = fl;
    }
  }
  geo._domNbCentres = nbCentres; geo._domNbFlips = nbFlips;
  return { nbCentres, nbFlips };
}

/**
 * The fluid's piece of surface. Where a colouring or a timing is on for this surface ("Time + Color": tc-store.js),
 * the piece is that of the symmetries that cost nothing, as many copies of the surface's own piece as the assignment
 * has values, and it carries `tc`: what the jets and the view need to lay each copy in its colour and at its time
 * (tc-kernel.js). Where the assignment cannot be met, the surface's own piece is given and tcInfo() says why.
 */
// (an assignment that the fluid could not take on a piece of surface: on the same surface reshaped it is tried again
// only now and then, so that a slider does not wait for a piece that will not be made)
let tcRefused = null, tcRetryMs = 350;
const tcNow = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
/** How long a refused assignment waits before it is tried on the surface reshaped (ms; 0: every time, as the tests want it). */
export const tcSetRetryMs = (ms) => { tcRetryMs = Math.max(0, Number(ms) || 0); };

/**
 * How the surface's pairs of pants stand in the picture, and which they are: with these an assignment is followed
 * from the last piece of surface to this one while a slider reshapes it (tc-kernel.js). Null off the hyperbolic plane.
 */
function tcLinkOf(model) {
  if (!(model && model.kind === 'H' && model.st && !model.st.elementary && Array.isArray(model.st.pants))) return null;
  const geo = model.geo || geometry(model.st);
  return { frames: geo.M, pantsKey: model.st.pants.map((pp) => pp.map(keyOf).join(',')).join(';') };
}

/**
 * The assignment's plan on the surface's own piece `base`, for a print that needs no fluid (clocks.js): { tc, … } of
 * tc-kernel.js's tcPlan, or null where none is on or it cannot be met (tcInfo() then says why).
 */
export function tcPlanOn(model, base) {
  if (!model || !base || base.tc) return null;
  const sig = tcSigOf(model);
  if (!tcApplies(sig)) return null;
  if (model.st && model.st.colorSym) { tcSetInfo({ sig, problem: 'This surface has a colouring of its own.', index: 1 }); return null; }
  try { return tcPlan(base, sig, tcLinkOf(model), true); } catch { tcSetInfo({ sig, problem: 'The offsets could not be worked out on this surface.', index: 1 }); return null; }
}

/**
 * The picture carried into the frame of the surface's own piece, not folded into the piece (hyperbolic surfaces):
 * for a print that keeps count of the copies itself (clocks-view.js, through tcViewInto).
 */
export function picToPieceRaw(model, base) {
  if (!model || !base || base.kind !== 'H' || !base.C0) return null;
  const geo = model.geo || geometry(model.st);
  return mul(base.C0, inv(geo.M[base.domPants]));
}

export function buildFluidDomain(model) {
  const base = buildBaseDomain(model);
  if (!base) return base;
  const sig = tcSigOf(model);
  base.tcSig = sig;
  if (!tcApplies(sig)) return base;
  const uid = tcUid();
  const refuse = (problem) => { tcSetInfo({ sig, problem, index: 1 }); tcRefused = { sig, uid, key: base.key, at: tcNow() }; return base; };
  if (tcRefused && tcRefused.sig === sig && tcRefused.uid === uid && tcRefused.key !== base.key && tcNow() - tcRefused.at < tcRetryMs) return base;
  if (model.st && model.st.colorSym) return refuse('This surface has a colouring of its own.');
  const link = tcLinkOf(model);
  let plan;
  try { plan = tcPlan(base, sig, link); } catch { return refuse('The offsets could not be worked out on this surface.'); }
  if (!plan) { if (tcInfo().sig === sig && tcInfo().problem) tcRefused = { sig, uid, key: base.key, at: tcNow() }; return base; }
  tcRefused = null;
  if (plan.kind === 'S') return plan.domain;
  if (plan.kind === 'E') {
    const d = plan.domain;
    d.Ginv = euclidGinv(d.inv);
    delete d.gaussU; delete d.gaussPair;
    return d;
  }
  const out = kernelDomainH(base, plan);
  if (typeof out === 'string') return refuse(out);
  return out;
}

/** The surface's own piece for the fluid, whatever colouring or timing is on (the dialog reads the generators off it). */
export const baseFluidDomain = (model) => { const base = buildBaseDomain(model); if (base) base.tcSig = tcSigOf(model); return base; };

// Static Scrolls walks copies on the CPU. A rosette can have more wedges
// than the fluid shader has slots, without changing the shader's limit.
export function scrollLayoutDomain(model, frame = null, original = null) {
  const base = buildBaseDomain(model, true, frame);
  if (base && frame && model.kind === 'H') {
    base.original = original || baseFluidDomain(model);
    if (base.original) base.change = scrollIsometry(frame);
  }
  if (base) base.tcSig = tcSigOf(model);
  return base;
}

function buildBaseDomain(model, forScrolls = false, frame = null) {
  if (!model || model.kind === 'B') return null;
  const key = domainShapeKey(model);

  if (model.kind === 'S') {
    const sg = sphereGroup(model.st);
    const group = (sg.group || []).map((g) => (g && g.M ? g.M.slice() : g.slice()));
    const p0 = norm3(sg.p0 || [0.35, 0.25, 0.9]);
    if (!group.length) return null;
    const splatRadius = Math.max(0.035, Math.min(0.22, 0.22 * Math.sqrt(4 / Math.max(1, group.length))));
    return { kind: 'S', key, group, p0, splatRadius };
  }

  if (model.kind === 'E') {
    if (model.euclid) {
      const em = modelOfEuclid(model.st);
      if (em.rosette) {
        const ro = em.rosette, S = ro.cell, order = ro.mirror ? 2 * ro.n : ro.n;
        if (!forScrolls && order > ROSETTE_SYMS) return null;
        const syms = rosetteSyms(ro), inv = [1 / S, 0, 0, 1 / S];
        // (the fluid's own ground: the wedge between the upright mirror and the next one, or a turn / n wide about
        // this direction where there are no mirrors. The point the engine measures from stands in the middle of it.)
        const mid = Math.PI / 2 + (ro.mirror ? Math.PI / (2 * ro.n) : 0), rho = 0.21;
        const splatRadius = (ro.n === 1 && !ro.mirror)
          ? 0.13
          : Math.max(0.09, Math.min(0.16, 0.14 / Math.sqrt(Math.max(1, order * 0.5))));
        return {
          kind: 'E', key, euclidKey: em.key, frieze: false, stripHalf: 0,
          rosette: { n: ro.n, mirror: ro.mirror, cell: S, rim: ROSETTE_RIM, fade: ROSETTE_FADE },
          e1: [S, 0], e2: [0, S], inv, Ginv: [1 / (S * S), 0, 1 / (S * S)],
          area: S * S,
          splatRadius,
          syms,
          uv0: [0.5 + rho * Math.cos(mid), 0.5 + rho * Math.sin(mid)],
          // (the same point for the engine's own measure of the ground, where it does not read its baked table)
          domCenter: [0.5 + rho * Math.cos(mid), 0.5 + rho * Math.sin(mid)],
        };
      }
      const frieze = !!em.frieze;
      const stripHalf = frieze ? FRIEZE_STRIP_SCALE * em.L : 0;
      const e1 = em.v1.slice();
      const e2 = frieze ? [0, 2 * stripHalf] : em.v2.slice();
      const detB = e1[0] * e2[1] - e1[1] * e2[0];
      const invDet = 1 / detB;
      const invLat = [e2[1] * invDet, -e2[0] * invDet, -e1[1] * invDet, e1[0] * invDet];
      const syms = generateEuclidSyms(em.key, em, e1, e2, invLat);
      const area = frieze ? 2 * em.L * stripHalf : em.area;
      return {
        kind: 'E', key, euclidKey: em.key, frieze, stripHalf, e1, e2, inv: invLat,
        Ginv: euclidGinv(invLat),
        area,
        splatRadius: frieze ? 0.14 : Math.max(0.09, Math.min(0.16, 0.14 * Math.sqrt(AREA / Math.max(0.5, area)))),
        syms, uv0: pickGenericEuclidUV(syms, e1, e2, frieze),
        ...(em.key === 'o' ? { tw: model.st.tw, len: model.st.len } : null),
        ...(model.st.dim > 0 ? { pieceUV: wallpaperPoint(em.key, syms) } : {}),
      };
    }

    const fm = modelOf(model.st);
    const lat = buildPlaneLattice(fm.v1, fm.v2);
    const syms = [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 }, { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 }];
    const rawDet = fm.v1[0] * fm.v2[1] - fm.v1[1] * fm.v2[0];
    let gaussU = [1, 0, 0, 1];
    if (Math.abs(rawDet) > 1e-12) {
      // Exact GL_2(Z) matrix relating reduced lattice [e1, e2] to [fm.v1, fm.v2].
      const g00 = Math.round((fm.v2[1] * lat.e1[0] - fm.v2[0] * lat.e1[1]) / rawDet);
      const g10 = Math.round((-fm.v1[1] * lat.e1[0] + fm.v1[0] * lat.e1[1]) / rawDet);
      const g01 = Math.round((fm.v2[1] * lat.e2[0] - fm.v2[0] * lat.e2[1]) / rawDet);
      const g11 = Math.round((-fm.v1[1] * lat.e2[0] + fm.v1[0] * lat.e2[1]) / rawDet);
      if (Math.abs(g00 * g11 - g01 * g10) === 1) gaussU = [g00, g01, g10, g11];
    }
    // A change of the shortest two vectors (including the tie at the
    // square) must not change the home copy, with or without a saved Cut.
    // Keep whole translations: a different copy can have a different time.
    const [u, v] = frame || wallpaperPoint(null, syms);
    const [a, b, c, d] = gaussU, det = a * d - b * c;
    const pieceUV = [(d * u - b * v) / det, (a * v - c * u) / det];
    const uv0 = frame ? pieceUV.map(t => t - Math.floor(t)) : pickGenericEuclidUV(syms, lat.e1, lat.e2, false);
    return {
      kind: 'E', key, frieze: false, stripHalf: 0, e1: lat.e1, e2: lat.e2, inv: lat.inv,
      Ginv: euclidGinv(lat.inv),
      area: AREA, splatRadius: 0.14, syms, uv0, pieceUV,
      ...(frame ? { scrollAngle: frame[2] } : {}),
      tw: model.st.tw, len: model.st.len,
      gaussU, gaussPair: Array.isArray(model.st.pair) ? model.st.pair.join(',') : '',
    };
  }

  const st = model.st;
  const geo = model.geo || geometry(st);

  // Elementary hyperbolic cylinders / tubes (ff, f*, fx)
  if (st.elementary) {
    const elem = st.elementary;
    const L = st.cuts[1].len;
    const p0 = elem === 'ff' ? ORIGIN.slice() : unitPt([0, Math.sinh(0.27), Math.cosh(0.27)]);
    const C0 = toOrigin(p0);
    const C0inv = inv(C0);
    const els = [];
    const seen = new Seen(2e-3);
    seen.add([0, 0, 1], false);
    const takeElem = (G) => {
      const g = tidy(mul(mul(C0, G), C0inv));
      const w = [g[2], g[5], g[8]];
      if (!(w[2] > 1 + 1e-6) || !(w[2] <= Z_FAR) || !Number.isFinite(w[0] + w[1] + w[2])) return;
      const flip = det(g) < 0;
      if (!seen.add(w, flip)) return;
      els.push({ g, w, flip, hops: 0, err: o21Err(g) });
    };
    const span = 6;
    for (let k = -span; k <= span; k++) {
      if (elem === 'ff') {
        if (k !== 0) takeElem(tx(k * L));
      } else if (elem === 'f*') {
        if (k !== 0) takeElem(tx(k * L));
        takeElem(mul(tx(k * L), FLIP_Y));
      } else {
        if (k !== 0) takeElem(k % 2 !== 0 ? mul(tx((k * L) / 2), FLIP_Y) : tx((k * L) / 2));
      }
    }
    const finalPoly = clipKleinDomain(els);
    const trimmed = collectPolyWalls(els, finalPoly, true);
    if (!trimmed) return null;

    const [, rMaxP0] = polyMaxRadii(finalPoly);
    let rMaxP = rMaxP0;
    if (!(rMaxP > 0)) {
      const wZ0 = trimmed[0].w[2];
      const waistP = wZ0 > 1.0001 ? Math.sqrt(Math.max(0, (wZ0 - 1) / (wZ0 + 1))) : 0.72;
      rMaxP = Math.max(0.65, Math.min(0.92, waistP));
    }
    const { domCenter, domHalf } = polyBoundingBox(finalPoly, 0.97, 0.88);
    return {
      kind: 'H', key, domPants: 0, p0, C0, C0inv, walls: trimmed, rMaxP, rBox: 0.97,
      domCenter, domHalf, hasIdeal: true, hasFunnel: true, cusps: [],
      splatRadius: Math.max(0.075, Math.min((rMaxP > 0.70 || trimmed.length >= 16) ? 0.15 : 0.22, 0.115 * Math.sqrt(2.5 / Math.PI))),
    };
  }

  if (!st.pants || !st.pants.length) return null;

  let domPants = -1;
  if (st.mirrorDouble === 'cone-crown') {
    const topIdx = st.pants.findIndex((pp) => pp[1].twin);
    if (topIdx >= 0 && !geo.hex[topIdx].flat) domPants = topIdx;
  }
  if (domPants < 0) {
    // Pick the non-flat, non-collar pants with minimum max-cut eccentricity to minimize rim distortion.
    const far = pantsReach(st);
    let best = Infinity;
    for (let y = 0; y < geo.hex.length; y++) {
      if (!geo.hex[y].flat && !inCollar(st.pants[y]) && far[y] < best) { best = far[y]; domPants = y; }
    }
  }
  if (domPants < 0) domPants = geo.hex.findIndex((_, y) => !inCollar(st.pants[y]));
  if (domPants < 0) domPants = geo.hex.findIndex((h) => !h.flat);
  if (domPants < 0) domPants = 0;

  // Anchor p0 inside hex[domPants], strictly off all symmetry axes and fixed points.
  const H = geo.hex[domPants];
  const c = H.centre;
  const v0 = H.verts[0];
  let p0;
  if (!H.flat) {
    const v1 = H.verts[Math.floor(H.verts.length / 2)];
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]) + NUDGE_Y * (v1[0] - c[0]),
      c[1] + NUDGE_X * (v0[1] - c[1]) + NUDGE_Y * (v1[1] - c[1]),
      c[2] + NUDGE_X * (v0[2] - c[2]) + NUDGE_Y * (v1[2] - c[2]),
    ]);
  } else {
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]),
      c[1] + NUDGE_FLAT_Y,
      c[2] + NUDGE_X * (v0[2] - c[2]),
    ]);
  }

  const C0 = frame ? tidy(mul(scrollIsometry(frame), toOrigin(p0))) : toOrigin(p0);
  const C0inv = inv(C0);
  if (frame) p0 = apply(C0inv, ORIGIN);
  // Stand local walk directly on domPants with p0 at ORIGIN so domain is bit-independent of st.view/st.root.
  // geo.hex and geo.nb are intrinsic (independent of root/view), so start = { y: domPants, par: 0, M: C0 } and M0ci = C0inv.
  const M0ci = C0inv;
  // On a cone-crown or two-border double the top pair of pants has twin ends.
  // Its other copy is the reflection in x = 0, not a change of tile parity.
  // Below it both parities are in the group (the same rule as pane.js).
  const hasTwin = st.mirrorDouble === 'cone-crown' || st.mirrorDouble === 'two-border';
  const domTop = !!(st.pants[domPants] && st.pants[domPants][1] && st.pants[domPants][1].twin);
  const allowBothPar = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel' || (hasTwin && !domTop);
  const topFlip = hasTwin && domTop ? mul(mul(C0, FLIP_X), M0ci) : null;
  const allowFlip = !!(st.B || st.X || st.mirrorDouble);

  const els = [];
  const seen = acquireSeen(2e-3, 1024);
  const tileSeen = acquireTileSet();
  let finalPoly = null;
  let surfArea = areaOf(st.orders, st.H || 0, mirrorsOf(st), st.X || 0, st.halfFunnels || 0);
  // (the surface's own area, where it has one: a funnel has none, and the fluid's piece of it is cut off)
  const ownArea = (st.F || 0) > 0 || (st.halfFunnels || 0) > 0 || !(surfArea > 0) ? null : surfArea;
  // (−2π times its Euler characteristic, which it has with funnels too: kernelDomainH counts copies by it)
  const bend = surfArea;
  const isCompact = !cusped(st) && !(st.F > 0) && !(st.halfFunnels > 0);

  // Reuse module-level scratch buffers for zero-alloc matrix ops inside take & BFS
  const _mTmp = _domMTmp;
  const _gTmp = _domGTmp;
  const _gTidy = _domGTidy;
  const _v3 = _domV3;

  try {
    seen.addXYZ(0, 0, 1, false);

    // Maintain stably sorted index list of `els` across clips to avoid re-sorting already-sorted prefixes.
    let sortedOrder = [];
    let sortedLen = 0;
    let elsDirty = false;
    const getSortedOrder = () => {
      const len = els.length;
      if (sortedLen === len) return sortedOrder;
      if (sortedLen === 0) {
        const arr = new Array(len);
        for (let i = 0; i < len; i++) arr[i] = i;
        arr.sort((a, b) => els[a].w[2] - els[b].w[2]);
        sortedOrder = arr;
        sortedLen = len;
        return sortedOrder;
      }
      const addLen = len - sortedLen;
      const added = new Array(addLen);
      for (let i = 0; i < addLen; i++) added[i] = sortedLen + i;
      added.sort((a, b) => els[a].w[2] - els[b].w[2]);
      const merged = new Array(len);
      let ia = 0, ib = 0, outI = 0;
      while (ia < sortedLen && ib < addLen) {
        if (els[sortedOrder[ia]].w[2] <= els[added[ib]].w[2]) merged[outI++] = sortedOrder[ia++];
        else merged[outI++] = added[ib++];
      }
      while (ia < sortedLen) merged[outI++] = sortedOrder[ia++];
      while (ib < addLen) merged[outI++] = added[ib++];
      sortedOrder = merged;
      sortedLen = len;
      return sortedOrder;
    };

    const takeFromMat = (g, flipKnown, hops = 0, errBound = 0, preErr = -1) => {
      const w0 = g[2], w1 = g[5], w2 = g[8];
      if (!(w2 > 1 + 1e-6) || !(w2 <= Z_FAR) || !Number.isFinite(w0 + w1 + w2)) return false;
      const oe = preErr >= 0 ? preErr : o21Err(g);
      if (!(oe <= (hops === 0 ? 1e-4 * w2 : 1e-7 * w2))) return false;
      const totalErr = errBound > oe ? errBound : oe;
      if (hops > 0 && totalErr > 1e-6) return false;
      if (oe > 1e-6 && w2 > 2) tidyDistantInto(_gTidy, g, flipKnown ?? (det(g) < 0));
      else tidyInto(_gTidy, g);
      const wm0 = _gTidy[2], wm1 = _gTidy[5], wm2 = _gTidy[8];
      const flm = flipKnown !== null ? flipKnown : det(_gTidy) < 0;
      if (!seen.addXYZ(wm0, wm1, wm2, flm)) return false;
      const gm = [_gTidy[0], _gTidy[1], wm0, _gTidy[3], _gTidy[4], wm1, _gTidy[6], _gTidy[7], wm2];
      const wm = [wm0, wm1, wm2];
      els.push({ id: els.length, g: gm, w: wm, flip: flm, hops, err: totalErr, invDone: false });
      elsDirty = true;
      return true;
    };

    const { nbCentres, nbFlips } = computeNbCentres(geo);

    // Fast flat-typed-array tile BFS reusing pooled tileSeen and precomputed nbCentres (preserves exact tilesWithin BFS order)
    const startC = apply(C0, geo.hex[domPants].centre);
    const closedPairs = new Set();
    const mc0 = M0ci[0], mc1 = M0ci[1], mc2 = M0ci[2], mc3 = M0ci[3], mc4 = M0ci[4], mc5 = M0ci[5], mc6 = M0ci[6], mc7 = M0ci[7], mc8 = M0ci[8];

    const processDomTileFlat = (bM, off, par, flipByte) => {
      if (!allowBothPar && par !== 0) return;
      const flip = flipByte !== 0;
      if (flip && !allowFlip) return;
      const a0 = bM[off], a1 = bM[off + 1], a2 = bM[off + 2];
      const a3 = bM[off + 3], a4 = bM[off + 4], a5 = bM[off + 5];
      const a6 = bM[off + 6], a7 = bM[off + 7], a8 = bM[off + 8];
      const g8 = a6 * mc2 + a7 * mc5 + a8 * mc8;
      if (!topFlip) {
        if (!(g8 > 1 + 1e-6) || !(g8 <= Z_FAR)) return;
        const g2 = a0 * mc2 + a1 * mc5 + a2 * mc8;
        const g5 = a3 * mc2 + a4 * mc5 + a5 * mc8;
        if (seen.hasXYZ(g2, g5, g8, flip)) return;
      }
      _gTmp[0] = a0 * mc0 + a1 * mc3 + a2 * mc6; _gTmp[1] = a0 * mc1 + a1 * mc4 + a2 * mc7; _gTmp[2] = a0 * mc2 + a1 * mc5 + a2 * mc8;
      _gTmp[3] = a3 * mc0 + a4 * mc3 + a5 * mc6; _gTmp[4] = a3 * mc1 + a4 * mc4 + a5 * mc7; _gTmp[5] = a3 * mc2 + a4 * mc5 + a5 * mc8;
      _gTmp[6] = a6 * mc0 + a7 * mc3 + a8 * mc6; _gTmp[7] = a6 * mc1 + a7 * mc4 + a8 * mc7; _gTmp[8] = g8;
      const oe = o21Err(_gTmp);
      const eb = 1e-13 * g8;
      takeFromMat(_gTmp, flip, 0, eb > oe ? eb : oe, oe);
      if (topFlip) {
        _domG1Tmp.set(_gTmp);
        mulInto(_gTmp, _domG1Tmp, topFlip);
        const flip2 = det(_gTmp) < 0;
        const oe2 = o21Err(_gTmp);
        const eb2 = 1e-13 * _gTmp[8];
        takeFromMat(_gTmp, flip2, 0, eb2 > oe2 ? eb2 : oe2, oe2);
      }
    };

    let prevSig = null;

    for (let rIdx = 0; rIdx < REACHES.length; rIdx++) {
      const reach = REACHES[rIdx];
      const z = Math.cosh(reach);

      tileSeen.clear();
      _v3[0] = startC[0]; _v3[1] = startC[1]; _v3[2] = startC[2];
      tileSeen.add(domPants, 0, _v3);
      _bfsY[0] = domPants;
      _bfsPar[0] = 0;
      _bfsFlip[0] = 0;
      _bfsM[0] = C0[0]; _bfsM[1] = C0[1]; _bfsM[2] = C0[2];
      _bfsM[3] = C0[3]; _bfsM[4] = C0[4]; _bfsM[5] = C0[5];
      _bfsM[6] = C0[6]; _bfsM[7] = C0[7]; _bfsM[8] = C0[8];
      let qLen = 1;
      if (rIdx === 0 && topFlip) processDomTileFlat(_bfsM, 0, 0, 0);

      for (let q = 0; q < qLen && qLen < 60000; q++) {
        const ty = _bfsY[q], tpar = _bfsPar[q], tfl = _bfsFlip[q];
        const off = q * 9;
        const m0 = _bfsM[off], m1 = _bfsM[off + 1], m2 = _bfsM[off + 2];
        const m3 = _bfsM[off + 3], m4 = _bfsM[off + 4], m5 = _bfsM[off + 5];
        const m6 = _bfsM[off + 6], m7 = _bfsM[off + 7], m8 = _bfsM[off + 8];
        const list = geo.nb[ty][tpar];
        const rcArr = nbCentres[ty][tpar];
        const flArr = nbFlips[ty][tpar];
        for (let k = 0; k < list.length; k++) {
          const rc0 = rcArr[k * 3], rc1 = rcArr[k * 3 + 1], rc2 = rcArr[k * 3 + 2];
          const cz = m6 * rc0 + m7 * rc1 + m8 * rc2;
          if (cz > z) continue;
          const r = list[k];
          _v3[0] = m0 * rc0 + m1 * rc1 + m2 * rc2;
          _v3[1] = m3 * rc0 + m4 * rc1 + m5 * rc2;
          _v3[2] = cz;
          if (!tileSeen.add(r.y, r.par, _v3)) continue;
          if (qLen >= _bfsCap) ensureBfsCap(qLen + 1);
          const nOff = qLen * 9;
          const rM = r.M;
          const b0 = rM[0], b1 = rM[1], b2 = rM[2], b3 = rM[3], b4 = rM[4], b5 = rM[5], b6 = rM[6], b7 = rM[7], b8 = rM[8];
          _bfsM[nOff]     = m0 * b0 + m1 * b3 + m2 * b6; _bfsM[nOff + 1] = m0 * b1 + m1 * b4 + m2 * b7; _bfsM[nOff + 2] = m0 * b2 + m1 * b5 + m2 * b8;
          _bfsM[nOff + 3] = m3 * b0 + m4 * b3 + m5 * b6; _bfsM[nOff + 4] = m3 * b1 + m4 * b4 + m5 * b7; _bfsM[nOff + 5] = m3 * b2 + m4 * b5 + m5 * b8;
          _bfsM[nOff + 6] = m6 * b0 + m7 * b3 + m8 * b6; _bfsM[nOff + 7] = m6 * b1 + m7 * b4 + m8 * b7; _bfsM[nOff + 8] = m6 * b2 + m7 * b5 + m8 * b8;
          const nfl = tfl ^ flArr[k];
          _bfsY[qLen] = r.y;
          _bfsPar[qLen] = r.par;
          _bfsFlip[qLen] = nfl;
          qLen++;
          if (r.y === domPants) processDomTileFlat(_bfsM, nOff, r.par, nfl);
          if (qLen >= 60000) break;
        }
      }

      let closedExact = false;
      if (els.length) {
        const baseNear = [];
        const ord0 = getSortedOrder();
        for (let i = 0; i < ord0.length && baseNear.length < 48; i++) {
          const e = els[ord0[i]];
          if (e.hops === 0) baseNear.push(e);
        }
        for (let round = 0; round < 3; round++) {
          const poly = clipKleinDomain(els, getSortedOrder());
          elsDirty = false;
          if (!poly) break;
          finalPoly = poly;
          if (isCompact && isCompactExactArea(poly, surfArea)) {
            closedExact = true;
            break;
          }
          const ownerSeen = new Set();
          const owners = [];
          for (let i = 0; i < poly.own.length; i++) {
            const q = poly.own[i];
            if (q >= 0 && !ownerSeen.has(q)) {
              ownerSeen.add(q);
              owners.push(els[q]);
            }
          }
          const before = els.length;

          for (let oi = 0; oi < owners.length; oi++) {
            const a = owners[oi];
            if (a.invDone) continue;
            a.invDone = true;
            const ag = a.g;
            if (ag[8] > 1 + 1e-6 && ag[8] <= Z_FAR && !seen.hasXYZ(-ag[6], -ag[7], ag[8], a.flip)) {
              takeFromMat(invInto(_mTmp, ag), a.flip, a.hops, a.err * 2);
            }
          }

          for (let oi = 0; oi < owners.length; oi++) {
            const a = owners[oi];
            if (a.hops > 1) continue;
            const ag = a.g, aid = a.id, aFlip = a.flip, aErr = a.err, aHops1 = a.hops + 1;
            const aBase = aid * 32768;
            const tryProd = (m, n, flipAB) => {
              const g8 = m[6] * n[2] + m[7] * n[5] + m[8] * n[8];
              if (!(g8 > 1 + 1e-5 && g8 <= Z_FAR)) return;
              const prod8 = m[8] * n[8];
              const errG = (prod8 / (g8 > 1 ? g8 : 1)) * (aErr + bRef.err + 1e-13 * prod8);
              if (errG > 1e-6) return;
              const g2 = m[0] * n[2] + m[1] * n[5] + m[2] * n[8];
              const g5 = m[3] * n[2] + m[4] * n[5] + m[5] * n[8];
              if (!seen.hasXYZ(g2, g5, g8, flipAB)) {
                mulInto(_gTmp, m, n);
                takeFromMat(_gTmp, flipAB, aHops1, errG);
              }
            };
            let bRef;
            for (let bi = 0; bi < baseNear.length; bi++) {
              const b = bRef = baseNear[bi];
              const pk = aBase + b.id;
              if (closedPairs.has(pk)) continue;
              closedPairs.add(pk);
              const flipAB = aFlip !== b.flip;
              tryProd(ag, b.g, flipAB);
              tryProd(b.g, ag, flipAB);
            }
          }
          if (els.length === before || els.length > 20000) break;
        }
      }

      if (!closedExact && (elsDirty || !finalPoly)) {
        finalPoly = clipKleinDomain(els, getSortedOrder());
        elsDirty = false;
      }
      if (!finalPoly) continue;
      if (closedExact) break;

      let rimEdges = 0, rimRuns = 0;
      const ownerSet = new Set();
      for (let i = 0; i < finalPoly.own.length; i++) {
        const o = finalPoly.own[i];
        if (o < 0) {
          rimEdges++;
          if (finalPoly.own[i ? i - 1 : finalPoly.own.length - 1] >= 0) rimRuns++;
        } else ownerSet.add(o);
      }
      const ownerSig = [...ownerSet].sort((a, b) => a - b).join(',');

      if (isCompact) {
        if (isCompactExactArea(finalPoly, surfArea)) break;
        if (rimEdges === 0 && prevSig !== null && ownerSig === prevSig) break;
      } else if (
        (ownArea !== null && (st.F || 0) === 0 && reach >= 5.2 && prevSig !== null && ownerSig === prevSig && rimEdges === 0)
        // A short neck can hide the rest of a funnel surface for two successive walks.
        // If the open rim intervals do not match the funnels, take the last walk too.
        || (reach >= 6.8 && prevSig !== null && ownerSig === prevSig && (st.F > 0 ? rimRuns === st.F : rimEdges === 0))
      ) {
        break;
      }

      prevSig = ownerSig;
    }
  } finally {
    releaseSeen(seen);
    releaseTileSet(tileSeen);
  }

  const walls = collectPolyWalls(els, finalPoly, false);
  if (!walls) return null;

  let rimEdges = 0;
  if (finalPoly) {
    for (let i = 0; i < finalPoly.own.length; i++) if (finalPoly.own[i] < 0) rimEdges++;
  }
  const [rMaxKlein, rMaxP] = polyMaxRadii(finalPoly);
  const hasIdeal = rimEdges > 0 || rMaxKlein > 0.9985;
  const rBox = hasIdeal ? 0.97 : Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));
  if ((st.F || 0) > 0 || !(surfArea > 0.2)) surfArea = Math.max(2.5, surfArea);
  const splatRadius = Math.max(0.075, Math.min((rMaxP > 0.70 || walls.length >= 16) ? 0.15 : 0.22, 0.115 * Math.sqrt(surfArea / Math.PI)));
  const { domCenter, domHalf } = polyBoundingBox(finalPoly, rBox, 0.98);

  const areaFinal = ownArea === null ? surfArea : ownArea;
  // Area-equivalent fundamental tile radius (invariant to eccentric Dirichlet seed placement near a single mirror,
  // e.g. 4*3 where min wall distance is 0.0525 even though area=0.524 is 7x larger than *237).
  const rEqInrad = areaFinal > 1e-4 ? 2 * Math.asinh(Math.sqrt(areaFinal / (4 * Math.PI))) : rMaxP;
  const effInradius = !hasIdeal && rMaxP > 0.05 && rMaxP < 0.45
    ? Math.min(rMaxP, rEqInrad * Math.min(1, rEqInrad / 0.26))
    : undefined;

  const domainOut = {
    kind: 'H',
    key,
    domPants,
    p0,
    C0,
    C0inv,
    walls,
    rMaxP,
    rBox,
    domCenter,
    domHalf,
    hasIdeal,
    hasFunnel: (st.F || 0) > 0 || (st.halfFunnels || 0) > 0,
    cusps: [],
    splatRadius,
    area: areaFinal,
    bend,
    ...(effInradius > 0 ? { _inradius: effInradius } : null),
  };

  if (cusped(st)) {
    domainOut.allCusps = extractDomainCusps(st, geo, domPants, C0, domainOut);
    domainOut.cusps = nearestCusps(domainOut.allCusps);
    if (domainOut.cusps.length > 0 && finalPoly && finalPoly.P && finalPoly.P.length >= 3) {
      tightenCuspedCoreBox(domainOut, finalPoly);
    }
  }

  if (st.colorSym === 'star238c' && walls.length === 3) {
    const wallSwaps = star238cWallSwapsFromMats(walls.map((w) => w.g));
    for (let i = 0; i < 3; i++) walls[i].colorSwap = wallSwaps[i];
    // (the three inks the swaps permute, and the matrices by which the fluid's shaders permute them: color-sym.js)
    domainOut.colorSym = { mode: 1, name: 'star238c', wallSwaps, inks: SYM_INKS, basis: inkBasis(SYM_INKS) };
  }

  return domainOut;
}
