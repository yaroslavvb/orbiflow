// fluid-domain.js — the fluid's piece of surface, for the Fluid, the Jets and the prints that walk it: the exact Dirichlet
// piece round one point on every surface that has a geometry, and under "Time + Color" the copied piece. Each kind of
// surface has a file of its own beside this one. Pure ES module (zero DOM/WebGL).

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { I3, mul, inv } from './hyp.js';
import { norm3 } from './gl-math.js';
import { geometry, keyOf, stepOf, star238cWallSwapsFromMats, applyColorSwap } from './tree.js';
import { wayTo } from './tile-locate.js';
import { sphereGroup } from './sphere.js';
import { scrollIsometry } from './scroll-frame.js';
import { tcPlan, tcApplies } from './tc-kernel.js';
import { tcSetInfo, tcInfo, tcUid } from './tc-store.js';
import { tcSigOf, domainShapeKey } from './fluid-domain-key.js';
import { flatDomain, euclidGinv } from './fluid-domain-flat.js';
import { hyperbolicDomain } from './fluid-domain-hyp.js';
import { kernelDomainH } from './fluid-domain-kernel.js';
import { nowMs } from './browser.js';

export { MAX_FLUID_WALLS, star238cWallSwapsFromMats, applyColorSwap };
export { tcSigOf, tcKeySuffix, tcAddressText, domainShapeKey, shapeOfKey } from './fluid-domain-key.js';
export { ROSETTE_RIM, ROSETTE_FADE, ROSETTE_SYMS } from './fluid-domain-flat.js';
export { MAX_FLUID_CUSPS } from './fluid-domain-cusps.js';
export { foldPoint, foldSpherePoint } from './fluid-domain-fold.js';
export { picToDomMatrix, picToDomBefore, picToDomBeforeExact } from './fluid-domain-frame.js';
export { MAX_SPLAT_COPIES, nearbySplatCopiesS, tangentBasis, pushforwardVel, nearbySplatCopiesS2, nearbySplatCopies, nearbySplatCopies2 } from './fluid-domain-copies.js';
export { brushTargetPx, FLAT_PEN, flatTileInradius, viewSplatRadius, viewScale, strokeSplats, strokeEcho, strokeEchoes, starterSplats } from './fluid-domain-splats.js';
export { unimodularLatticeRemap, tcLatticeRemap } from './fluid-domain-remap.js';

// (an assignment that the fluid could not take on a piece of surface: on the same surface reshaped it is tried again
// only now and then, so that a slider does not wait for a piece that will not be made)
let tcRefused = null, tcRetryMs = 350;
/** How long a refused assignment waits before it is tried on the surface reshaped (ms; 0: every time, as the tests want it). */
export const tcSetRetryMs = (ms) => { tcRetryMs = Math.max(0, Number(ms) || 0); };

/**
 * How the surface's pairs of pants stand in the picture, and which they are: with these an assignment is followed
 * from the last piece of surface to this one while a slider reshapes it (tc-kernel.js). Null off the hyperbolic plane.
 * `shape` is the surface as it is now, to be kept with its piece; and `asIn(shape, y, G)` the motion G of the pattern, told
 * in the frame of the pair of pants y, as it was in such a shape: the tiles that it leads over have names of their own.
 */
function tcLinkOf(model) {
  if (!(model && model.kind === 'H' && model.st)) return null;
  const { st } = model;
  if (st.elementary || !Array.isArray(st.pants)) return { st };
  const geo = model.geo || geometry(st), { hex, sides, C, Ci } = geo, { pants } = st;
  return {
    st, frames: geo.M, pantsKey: pants.map((pp) => pp.map(keyOf).join(',')).join(';'),
    // (what a step from tile to tile goes by: tree.js, stepOf. The cuts are the state's own, and a slider changes them)
    shape: { st: { pants, cuts: Object.fromEntries(Object.entries(st.cuts).map(([id, c]) => [id, { ...c }])) }, hex, sides, C, Ci },
    asIn(shape, y, G) {
      const way = wayTo(geo, y, G);
      let M = I3, at = { y, par: 0 };
      if (way) for (const via of way) { at = stepOf(shape, at.y, at.par, via); M = mul(M, at.M); }
      return way && at.y === y ? M : null;
    },
  };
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

/**
 * The fluid's piece of surface. Where a colouring or a timing is on for this surface ("Time + Color": tc-store.js),
 * the piece is that of the symmetries that cost nothing, as many copies of the surface's own piece as the assignment
 * has values, and it carries `tc`: what the jets and the view need to lay each copy in its colour and at its time
 * (tc-kernel.js). Where the assignment cannot be met, the surface's own piece is given and tcInfo() says why.
 */
export function buildFluidDomain(model) {
  const base = buildBaseDomain(model);
  if (!base) return base;
  const sig = tcSigOf(model);
  base.tcSig = sig;
  if (!tcApplies(sig)) return base;
  const uid = tcUid();
  const refuse = (problem) => { tcSetInfo({ sig, problem, index: 1 }); tcRefused = { sig, uid, key: base.key, at: nowMs() }; return base; };
  if (tcRefused && tcRefused.sig === sig && tcRefused.uid === uid && tcRefused.key !== base.key && nowMs() - tcRefused.at < tcRetryMs) return base;
  if (model.st && model.st.colorSym) return refuse('This surface has a colouring of its own.');
  const link = tcLinkOf(model);
  let plan;
  try { plan = tcPlan(base, sig, link); } catch { return refuse('The offsets could not be worked out on this surface.'); }
  if (!plan) { if (tcInfo().sig === sig && tcInfo().problem) tcRefused = { sig, uid, key: base.key, at: nowMs() }; return base; }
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

/** The surface's own piece, round its own point (or a print's: `forScrolls`, `frame`); null only for the bad orbifolds, and for a rosette that the engine has not the symmetries for. */
function buildBaseDomain(model, forScrolls = false, frame = null) {
  if (!model || model.kind === 'B') return null;
  const key = domainShapeKey(model);
  if (model.kind === 'S') return sphereDomain(model.st, key);
  return model.kind === 'E' ? flatDomain(model, key, forScrolls, frame) : hyperbolicDomain(model, key, frame);
}

/** A sphere has no walls: the fluid lives on all of it, and `group` holds its symmetries. */
function sphereDomain(st, key) {
  const sg = sphereGroup(st);
  const group = (sg.group || []).map((g) => (g && g.M ? g.M.slice() : g.slice()));
  const p0 = norm3(sg.p0 || [0.35, 0.25, 0.9]);
  if (!group.length) return null;
  const splatRadius = Math.max(0.035, Math.min(0.22, 0.22 * Math.sqrt(4 / Math.max(1, group.length))));
  return { kind: 'S', key, group, p0, splatRadius };
}
