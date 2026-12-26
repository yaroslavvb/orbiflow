// plane-sublattice.js — Exact colour- and time-preserving translation sublattice for flat (wallpaper & frieze)
// motion-blur wrapping (n-1214-204632).
//
// When a flat print that takes Time + Color (Scrolls, Clocks, motifs, Jets) is blurred by FLOW_PLANE_FAST_FS or
// FLOW_ECHART_FS, off-edge shutter taps wrap by the motion lattice. Wrapping by the uncoloured lattice (fm.v1, fm.v2)
// shifts an off-edge tap onto a copy with a different colour or clock phase, producing a swapped-colour band along the
// leading edge of the frame. The exact periodic wrap lattice is the kernel sublattice of translations whose colour
// permutation and time offset are both identity, and which do not turn time round, computed purely without mutating
// tc-kernel's carry-over state.

import { buildPlaneLattice } from './vendor/motion/motion-60hz.js';
import { inksCopies, takesTc } from './print-kinds.js';
import { baseFluidDomain, domainShapeKey, shapeOfKey, tcSigOf } from './fluid-domain.js';
import { tcGet, tcEffective, tcImages, tcText } from './tc-store.js';
import { tcGroup, tcGens, tcCheck, tcWallWords, valuedWalls, tablesOf, powersOf, slideValue, tcApplies, tcLocate, tcSaidOn, CLOCK_MAX_INDEX } from './tc-kernel.js';
import { imageOf } from './tc-group.js';

/**
 * Pure computation of the colour+time-preserving translation sublattice on a flat non-rosette base domain `base`
 * under an active Time+Color assignment `assignment`.
 * Returns `{ e1, e2, index, frieze }` in `base`'s plane coordinates (`e2` is null for friezes), or `null` if the
 * assignment does not apply or does not fit the group.
 */
export function computeFlatTcSublattice(base, assignment) {
  if (!base || base.kind !== 'E' || base.rosette || !base.e1) return null;
  if (!assignment || !assignment.sig) return null;
  const a = tcEffective(assignment);
  if (a.n <= 1 && a.m <= 1) {
    return { e1: base.e1.slice(), e2: base.frieze ? null : base.e2.slice(), index: 1, frieze: !!base.frieze };
  }
  const grp = tcGroup(base);
  if (!grp || grp.kind !== 'E') return null;
  const gens = tcGens(base, a.set);
  if (!gens) return null;
  const k = gens.length;
  const len = Math.max(a.col.length, a.time.length, (a.rev || []).length, a.generic ? a.perms.length : 0);
  if (len > k) return null;
  const images = tcImages(a, k);
  const m = a.m;
  const ok = tcCheck(base, a.set, images, m);
  if (!ok || !ok.ok) return null;
  const Q = imageOf(images, m, CLOCK_MAX_INDEX);
  if (!Q) return null;

  const N = Q.list.length, { mul, inv } = tablesOf(Q, m);
  const words = tcWallWords(base);
  if (!words || !words.every(Boolean)) return null;
  const p0 = grp.p0;
  const walls = valuedWalls(grp, base, words, ok.std, Q, m);
  if (walls.some((wl) => wl.vi === undefined)) return null;

  const tcLite = { kind: 'E', p0, scale: grp.scale, N, mul, inv, walls };
  const e1 = base.e1, e2 = base.e2, frieze = !!base.frieze;
  const va = tcLocate(tcLite, [p0[0] + e1[0], p0[1] + e1[1]]).vi;
  const vb = frieze ? 0 : tcLocate(tcLite, [p0[0] + e2[0], p0[1] + e2[1]]).vi;
  const pa = powersOf(va, N, mul);
  const pb = powersOf(vb, N, mul);
  const oa = pa.length, ob = pb.length;

  if (frieze) {
    return { e1: [oa * e1[0], oa * e1[1]], e2: null, index: oa, frieze: true };
  }
  if (oa === 1 && ob === 1) {
    return { e1: e1.slice(), e2: e2.slice(), index: 1, frieze: false };
  }

  // Exact Hermite normal form basis of ker(phi | Z*e1 + Z*e2):
  // H1 = (oa, 0), H2 = (a0, b) with minimal positive b in [1..ob] and a0 in [0..oa-1].
  const valOfSlide = slideValue(mul, N, pa, pb);
  let bMin = ob, aMin = 0;
  outer: for (let b = 1; b <= ob; b++) {
    for (let a0 = 0; a0 < oa; a0++) {
      if (valOfSlide(a0, b) === 0) {
        bMin = b;
        aMin = a0;
        break outer;
      }
    }
  }
  const h1 = [oa * e1[0], oa * e1[1]];
  const h2 = [aMin * e1[0] + bMin * e2[0], aMin * e1[1] + bMin * e2[1]];
  const red = buildPlaneLattice(h1, h2);
  const index = oa * bMin;
  return red.mode === 2
    ? { e1: red.e1, e2: red.e2, index, frieze: false }
    : { e1: h1, e2: h2, index, frieze: false };
}

let memoKey = '';
let memoSaid = null;
let memoVecs = null;

/**
 * Plane-coordinate translation basis `[lv1, lv2]` for wrapping off-edge flat motion-blur taps, and for the donut to wear (torus-print.js, torusCell).
 * Falls back to `[fm.v1, fm.v2]` when no Time+Color assignment is active or the print ignores Time+Color.
 * The Pebbles of the plain torus have four colours of their own, by whether the row and the column of a copy are odd (prints.js, cosetColors): theirs is twice as long both ways.
 * Memoized by intrinsic surface shape + active assignment text so 60 Hz frames incur zero allocation/recompute.
 */
export function planeSublatticeVectors(model, fm, printKind) {
  const fallback = [fm ? fm.v1 : null, fm && fm.v1 ? fm.v2 : null];
  if (!model || model.kind !== 'E' || !fm || fm.rosette || !fm.v1) return fallback;
  if (inksCopies(printKind) && fm.key === 'o') return fallback.map((v) => [2 * v[0], 2 * v[1]]);
  if (!takesTc(printKind) || (model.st && model.st.colorSym)) return fallback;
  const sig = tcSigOf(model);
  if (!tcApplies(sig)) return fallback;
  const a = tcGet(), shape = domainShapeKey(model);
  // (the piece that the offsets are said on: since a Cut of 2222 the Scrolls, the Clocks and Draw have another than the surface's own, scroll-frame.js)
  const on = tcSaidOn(sig), said = on && shapeOfKey(on.key) === shapeOfKey(shape) ? on : null;
  const key = `${shape}|${a.set}|${a.generic ? 1 : 0}|${tcText(a)}`;
  if (key === memoKey && said === memoSaid && memoVecs) return memoVecs;
  const base = said || baseFluidDomain(model);
  const sub = base ? computeFlatTcSublattice(base, a) : null;
  const vecs = sub && sub.e1 ? [sub.e1, sub.frieze ? null : sub.e2] : fallback;
  memoKey = key;
  memoSaid = said;
  memoVecs = vecs;
  return vecs;
}

export function resetPlaneSublatticeMemo() {
  memoKey = '';
  memoSaid = null;
  memoVecs = null;
}
