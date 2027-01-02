// fluid-domain.js — the fluid's piece of surface, for the Fluid, the Jets and the prints that walk it: the exact Dirichlet
// piece round one point on every surface that has a geometry, and under "Time + Color" the copied piece. Each kind of
// surface has a file of its own beside this one. Pure ES module (zero DOM/WebGL).

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { apply, mul, inv } from './hyp.js';
import { norm3, transpose3 } from './gl-math.js';
import { centreView, cloneState, geometry, homeRoot, keyOf, opensAmid, star238cWallSwapsFromMats, applyColorSwap } from './tree.js';
import { sphereGroup } from './sphere.js';
import { scrollIsometry } from './scroll-frame.js';
import { tcPlan, tcApplies, tcOfWalls, tcReshaped, tcTextOn, tcToldFrom, tcViewInto } from './tc-kernel.js';
import { tcSetInfo, tcInfo, tcParse, tcUid } from './tc-store.js';
import { ABOUT, tcSigOf, domainShapeKey } from './fluid-domain-key.js';
import { flatDomain, euclidGinv } from './fluid-domain-flat.js';
import { homeOfPiece, hyperbolicDomain } from './fluid-domain-hyp.js';
import { kernelDomainH } from './fluid-domain-kernel.js';
import { picToDomMatrix } from './fluid-domain-frame.js';
import { nowMs } from './browser.js';

export { MAX_FLUID_WALLS, star238cWallSwapsFromMats, applyColorSwap };
export { ABOUT, tcSigOf, tcKeySuffix, tcAddressText, domainShapeKey, shapeOfKey } from './fluid-domain-key.js';
export { ROSETTE_RIM, ROSETTE_FADE, ROSETTE_SYMS } from './fluid-domain-flat.js';
export { MAX_FLUID_CUSPS } from './fluid-domain-cusps.js';
export { foldPoint, foldSpherePoint } from './fluid-domain-fold.js';
export { picToDomMatrix, picToDomBefore, picToDomBeforeExact } from './fluid-domain-frame.js';
export { MAX_SPLAT_COPIES, nearbySplatCopiesS, tangentBasis, pushforwardVel, nearbySplatCopiesS2, nearbySplatCopies, nearbySplatCopies2 } from './fluid-domain-copies.js';
export { brushTargetPx, FLAT_PEN, flatTileInradius, viewSplatRadius, viewScale, strokeSplats, strokeEcho, strokeEchoes, starterSplats } from './fluid-domain-splats.js';
export { unimodularLatticeRemap, tcLatticeRemap, cutRemap } from './fluid-domain-remap.js';

// (an assignment that the fluid could not take on a piece of surface: on the same surface reshaped it is tried again
// only now and then, so that a slider does not wait for a piece that will not be made)
let tcRefused = null, tcRetryMs = 350;
/** How long a refused assignment waits before it is tried on the surface reshaped (ms; 0: every time, as the tests want it). */
export const tcSetRetryMs = (ms) => { tcRetryMs = Math.max(0, Number(ms) || 0); };

/**
 * How the surface's pairs of pants stand in the picture, and which they are: with these an assignment is followed
 * from the last piece of surface to this one while a slider reshapes it (tc-kernel.js). Of 2222: how it was told before a
 * Cut (tcToldFrom). Null for every other flat surface and for a ball.
 * `shape` is the surface as it is now, to be kept with its piece: what a step from tile to tile goes by there (tree.js, stepOf),
 * and the length of a tube's turn.
 */
function tcLinkOf(model) {
  if (model?.kind === 'E' && !model.euclid) return { st: model.st, told: tcToldFrom(model.st), pantsKey: '' };
  if (!(model && model.kind === 'H' && model.st)) return null;
  const { st } = model, geo = model.geo || geometry(st), { hex, sides, C, Ci } = geo, { pants } = st;
  if (st.elementary || !Array.isArray(pants)) return { st, geo, shape: { turn: geo.len } };
  return {
    st, geo, frames: geo.M, pantsKey: pants.map((pp) => pp.map(keyOf).join(',')).join(';'),
    // (the cuts are the state's own, and a slider changes them)
    shape: { st: { pants, cuts: Object.fromEntries(Object.entries(st.cuts).map(([id, c]) => [id, { ...c }])) }, hex, sides, C, Ci },
  };
}

/**
 * The assignment's plan on the surface's own piece `base`, for a print that needs no fluid (clocks.js): { tc, … } of
 * tc-kernel.js's tcPlan, or null where none is on or it cannot be met (tcInfo() then says why). `waits`: also while a
 * print is up that takes none, and the assignment waits for the next one that does.
 */
export function tcPlanOn(model, base, waits = false) {
  if (!model || !base || base.tc) return null;
  const sig = tcSigOf(model);
  if (!tcApplies(sig, waits)) return null;
  if (model.st && model.st.colorSym) { tcSetInfo({ sig, problem: 'This surface has a coloring of its own.', index: 1 }); return null; }
  try { return tcPlan(base, sig, tcLinkOf(model), true); } catch { tcSetInfo({ sig, problem: 'The offsets could not be worked out on this surface.', index: 1 }); return null; }
}

/** Does the piece of a surface stand where Orbiflow Mini has its cell? Of those with more than six handles' area a few have another middle here (fluid-domain-hyp.js, homePants), `ooooooo` among them: no assignment goes from one app to the other there. */
const standsAsInMini = ({ kind, st, geo }) => kind !== 'H' || !!st.elementary || homeOfPiece(st, geo) === homeOfPiece(st, geo, { compact: false });
/** What the plan `tc` does, in words for Orbiflow Mini, on its surface in the shape of `model`, and the copy that the view stands on: { text, copy } (tc-kernel.js, tcTextOn). No text where that cannot have it. */
export const tcTextIn = (tc, model) => (standsAsInMini(model) ? tcTextOn(tc, baseFluidDomain(model), tcLinkOf(model)) : { text: '', copy: '' });
/** What the view of `model` stands on is told by the surface as its sliders have it now (tc-kernel.js, tcReshaped). */
export function tcToldReshaped(model) {
  const own = baseFluidDomain(model);
  tcReshaped(tcLinkOf(model), ({ frame }) => (frame ? scrollLayoutDomain(model, frame, own) : own));
}
/** The assignment that an address has for the surface, Orbiflow Mini's own words for one among them (tcOfWalls), or null. */
export const tcAsked = (model, text) => (text.startsWith('w_') ? (standsAsInMini(model) ? tcOfWalls(baseFluidDomain(model), text) : null) : tcParse(text));

/**
 * The picture carried into the frame of the surface's own piece, not folded into the piece (hyperbolic surfaces):
 * for a print that keeps count of the copies itself (clocks-view.js, through tcViewInto).
 */
export function picToPieceRaw(model, base) {
  if (!model || !base || base.kind !== 'H' || !base.C0) return null;
  const geo = model.geo || geometry(model.st);
  return mul(base.C0, inv(geo.M[base.domPants]));
}

/** Where the point y of the picture lies in the frame in which the plan `tc` knows its copies (tc-kernel.js, tcLocate): in the very copy that the view shows there. */
export function tcPlaceOf(model, tc, y) {
  if (model.kind === 'H') return apply(tcViewInto(tc, picToPieceRaw(model, tc.base), model.st), y);
  const { Vi, view } = picToDomMatrix(model, tc.base);
  return apply(Vi || transpose3(view), y);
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
  // (2222: how it is told, by which the ink is carried over a Cut, fluid-domain-remap.js)
  if (base.gaussU) base.told = tcToldFrom(model.st);
  if (!tcApplies(sig)) return base;
  const uid = tcUid();
  const refuse = (problem) => { tcSetInfo({ sig, problem, index: 1 }); tcRefused = { sig, uid, key: base.key, at: nowMs() }; return base; };
  if (tcRefused && tcRefused.sig === sig && tcRefused.uid === uid && tcRefused.key !== base.key && nowMs() - tcRefused.at < tcRetryMs) return base;
  if (model.st && model.st.colorSym) return refuse('This surface has a coloring of its own.');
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
  return typeof out === 'string' ? refuse(out) : Object.assign(out, { shape: base.shape });
}

/**
 * The surface's own piece about another of its places: `C0` takes the hexagon of the piece's home pair of pants there (coat-place.js, for a closed figure that is read off the copies nearest that place). It is the same surface, with other walls, and the fluid
 * goes over from the one to the other by one motion. `own`: the surface's own piece, which has the say in how the print looks: how large a brush is, and which nozzles there are and how wide (jets.js; given where it is there already); `mid`: the motion from that
 * one's frame to this one's, and `midInv` back. Null where there is none.
 */
export function pieceAbout(model, C0, own = baseFluidDomain(model)) {
  if (own?.kind !== 'H' || own.len !== undefined) return null;
  const at = hyperbolicDomain(model, own.key + ABOUT, null, C0);
  // (each has a grid for the four cusps that are nearest to its middle, and the ink of the others is its own. Of five the two would have another four, and a horn lost its ink from one picture to the next)
  if (!at || at.cusps.length !== own.cusps.length || own.cusps.some(({ key }) => at.cusps.every((c) => c.key !== key))) return null;
  const mid = mul(C0, own.C0inv);
  return { ...at, own, mid, midInv: inv(mid), splatRadius: own.splatRadius, _inradius: own._inradius, tcSig: tcSigOf(model) };
}

/**
 * The place that a surface opens on, as pieceAbout takes it, where the fluid's piece is to lie about it for the Pattern; null: about its own middle. So it is on those of three pairs of pants and more that open on the middle of them all
 * (tree.js, centreView): all of such a piece is in sight there as large as anywhere, and a window of finer ink can cover no part of it that would be enough. Left about its own middle the piece of oooo had 3.2 px of the laptop's screen to a
 * cell at the worst, and has 1.9. (Of two pairs such a window covers the half that needs it: oo has 1.0 with one, and would have 1.6.) It stays where it is on the surface as a slider makes another shape of that
 */
const opening = new WeakMap();
export function placeAsItOpens({ kind, st }) {
  if (kind !== 'H' || !opensAmid(st) || st.pants.length < 3) return null;
  if (!opening.has(st.pants)) { const home = cloneState(st); home.root = homeRoot(home); const geo = geometry(centreView(home)); opening.set(st.pants, geo.M[homeOfPiece(home, geo)].slice()); }
  return opening.get(st.pants);
}

/** The surface's own piece for the fluid, whatever colouring or timing is on (the dialog reads the generators off it). */
export const baseFluidDomain = (model) => { const base = buildBaseDomain(model); if (base) base.tcSig = tcSigOf(model); return base; };

// Static Scrolls walks copies on the CPU. A rosette can have more wedges
// than the fluid shader has slots, without changing the shader's limit.
export function scrollLayoutDomain(model, frame = null, original = null) {
  const base = buildBaseDomain(model, true, frame);
  if (base && frame && model.kind === 'H') {
    base.original = original || baseFluidDomain(model);
    if (base.original) Object.assign(base, { change: scrollIsometry(frame), frame });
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
