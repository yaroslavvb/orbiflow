// play-iso.js — a generator of the surface and the picture it is seen in. The group is the one Time + Color works in: it
// stands on a domain of its own (fluid-domain.js), and P = picToDomMatrix(m, base) carries the picture there.
//
//   getTcBase(m)          that domain and its group, { base, grp }; both null where the surface has none
//   getLitBase(m)         the same for what is lit, also where the surface has more symmetries than the fluid has room for
//   toPicIso(m, P, M)     an isometry of the domain as the picture shows it
//   toDomIso(m, P, M)     and back
//   seenIso(m, P, M)      what an isometry of the domain is in the picture: its type, its axis or centre, its length (tc-group.js, describeIso)
//   namerOf(m, base, grp) what names the group's elements (gen-names.js); by the places alone where the domain does not serve
//   genSetsOf(base)       the sets of generators Time + Color offers for the domain; none where they cannot be told

import { inv, tidyFar, mul } from './hyp.js';
import { encode } from './model.js';
import { baseFluidDomain, domainShapeKey, scrollLayoutDomain, shapeOfKey } from './fluid-domain.js';
import { tcGenSets, tcGroup } from './tc-kernel.js';
import { describeIso, invIso, mul3 } from './tc-group.js';
import { createGenNamer } from './gen-names.js';

export function toPicIso(m, P, M) {
  if (!P || !M) return null;
  if (m.kind === 'H') { const Mi = inv(P.M); return tidyFar(mul(Mi, mul(M, P.M))); }
  if (m.kind === 'E') { const V = invIso('E', P.Vi); return mul3(V, mul3(M, P.Vi)); }
  if (m.kind === 'S') { const Vi = invIso('S', P.view); return mul3(P.view, mul3(M, Vi)); }
  return null;
}

export function toDomIso(m, P, M) {
  if (!P || !M) return null;
  if (m.kind === 'H') return tidyFar(mul(P.M, mul(M, inv(P.M))));
  if (m.kind === 'E') return mul3(P.Vi, mul3(M, invIso('E', P.Vi)));
  if (m.kind === 'S') return mul3(invIso('S', P.view), mul3(M, P.view));
  return null;
}

export function seenIso(m, P, M) {
  const Mpic = toPicIso(m, P, M);
  return Mpic ? describeIso(m.kind, Mpic) : null;
}

export function namerOf(m, base, grp) {
  try { return createGenNamer(m, base, grp ? grp.p0 : null); } catch { return createGenNamer(m, null); }
}

export function genSetsOf(base) {
  try { return tcGenSets(base) || []; } catch { return []; }
}

/** `pageBase()`: the piece whose generators Time + Color's card lists, or null. Play takes that one where it is this shape's (until 23 Dec 2026 it built its own: 12 ms of ∗237's first list, on an Intel Mac). */
export function createPlayIso(pageBase = () => null) {
  let tcMemo = { key: '', base: null, grp: null };

  const pieceOf = (m) => { const b = pageBase(); return b && shapeOfKey(b.key) === shapeOfKey(domainShapeKey(m)) ? b : baseFluidDomain(m); };

  function getTcBase(m, customBase = null) {
    if (customBase) {
      let grp;
      try { grp = tcGroup(customBase); } catch { grp = null; }
      return { base: customBase, grp };
    }
    if (!m || m.kind === 'B') return { base: null, grp: null };
    const key = encode(m);
    if (tcMemo.key !== key) {
      let base, grp;
      try { base = pieceOf(m); grp = base ? tcGroup(base) : null; } catch { base = null; grp = null; }
      tcMemo = { key, base, grp };
    }
    return tcMemo;
  }

  let litMemo = { key: '', base: null, grp: null };
  /**
   * A rosette of more than twelve turns and mirrors has no piece for the fluid, and none for Time + Color. What is lit of it is told on the one that the Scrolls have (fluid-domain.js, scrollLayoutDomain). Its list and Play's line there are what they are without a group. (Until Thu 31 Dec 2026 ∗7•, 13• and
   * all of more lit nothing)
   */
  function getLitBase(m, customBase = null) {
    const its = getTcBase(m, customBase);
    if (its.base || !m?.st?.rosette) return its;
    const key = encode(m);
    if (litMemo.key !== key) { const base = scrollLayoutDomain(m); litMemo = { key, base, grp: base && tcGroup(base) }; }
    return litMemo;
  }

  return { getTcBase, getLitBase };
}
