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
import { takesTc } from './print-kinds.js';
import { baseFluidDomain, domainShapeKey, tcSigOf } from './fluid-domain.js';
import { tcGet, tcEffective, tcImages, tcText } from './tc-store.js';
import { tcGroup, tcGens, tcCheck, tcWallWords, valueOfWord, tcApplies, tcLocate, CLOCK_MAX_INDEX } from './tc-kernel.js';
import { apply3, invIso, imageOf, valKey, valMul, valInv } from './tc-group.js';

const mod = (x, m) => ((x % m) + m) % m;

function powTable(v, N, mulTab) {
  const out = [0];
  for (let x = v; x !== 0 && out.length <= N; x = mulTab[x * N + v]) out.push(x);
  return out;
}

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

  const N = Q.list.length;
  const mulTab = new Int16Array(N * N);
  const invTab = new Int16Array(N);
  for (let x = 0; x < N; x++) {
    invTab[x] = Q.index.get(valKey(valInv(Q.list[x], m)));
    for (let y = 0; y < N; y++) {
      mulTab[x * N + y] = Q.index.get(valKey(valMul(Q.list[x], Q.list[y], m)));
    }
  }

  const words = tcWallWords(base);
  if (!words || !words.every(Boolean)) return null;
  const p0 = grp.p0;
  const walls = grp.faces.map((M, i) => ({
    g: M,
    gInv: invIso('E', M),
    w: apply3(M, p0),
    vi: Q.index.get(valKey(valueOfWord(words[i], ok.std, m))),
  }));
  if (walls.some((wl) => wl.vi === undefined)) return null;

  const tcLite = { kind: 'E', p0, scale: grp.scale, N, mul: mulTab, inv: invTab, walls };
  const e1 = base.e1, e2 = base.e2, frieze = !!base.frieze;
  const va = tcLocate(tcLite, [p0[0] + e1[0], p0[1] + e1[1]]).vi;
  const vb = frieze ? 0 : tcLocate(tcLite, [p0[0] + e2[0], p0[1] + e2[1]]).vi;
  const pa = powTable(va, N, mulTab);
  const pb = powTable(vb, N, mulTab);
  const oa = pa.length, ob = pb.length;

  if (frieze) {
    return { e1: [oa * e1[0], oa * e1[1]], e2: null, index: oa, frieze: true };
  }
  if (oa === 1 && ob === 1) {
    return { e1: e1.slice(), e2: e2.slice(), index: 1, frieze: false };
  }

  // Exact Hermite normal form basis of ker(phi | Z*e1 + Z*e2):
  // H1 = (oa, 0), H2 = (a0, b) with minimal positive b in [1..ob] and a0 in [0..oa-1].
  const valOfSlide = (i, j) => mulTab[pa[mod(i, oa)] * N + pb[mod(j, ob)]];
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
let memoVecs = null;

/**
 * Plane-coordinate translation basis `[lv1, lv2]` for wrapping off-edge flat motion-blur taps.
 * Falls back to `[fm.v1, fm.v2]` when no Time+Color assignment is active or the print ignores Time+Color.
 * Memoized by intrinsic surface shape + active assignment text so 60 Hz frames incur zero allocation/recompute.
 */
export function planeSublatticeVectors(model, fm, printKind) {
  const fallback = [fm ? fm.v1 : null, fm && fm.v1 ? fm.v2 : null];
  if (!model || model.kind !== 'E' || !fm || fm.rosette || !fm.v1) return fallback;
  if (!takesTc(printKind) || (model.st && model.st.colorSym)) return fallback;
  const sig = tcSigOf(model);
  if (!tcApplies(sig)) return fallback;
  const a = tcGet();
  const key = `${domainShapeKey(model)}|${a.set}|${a.generic ? 1 : 0}|${tcText(a)}`;
  if (key === memoKey && memoVecs) return memoVecs;
  const base = baseFluidDomain(model);
  const sub = base ? computeFlatTcSublattice(base, a) : null;
  const vecs = sub && sub.e1 ? [sub.e1, sub.frieze ? null : sub.e2] : fallback;
  memoKey = key;
  memoVecs = vecs;
  return vecs;
}

export function resetPlaneSublatticeMemo() {
  memoKey = '';
  memoVecs = null;
}
