// play-iso.js — a generator of the surface and the picture it is seen in. The group is the one Time + Color works in: it
// stands on a domain of its own (fluid-domain.js), and P = picToDomMatrix(m, base) carries the picture there.
//
//   getTcBase(m)          that domain and its group, { base, grp }; both null where the surface has none
//   toPicIso(m, P, M)     an isometry of the domain as the picture shows it
//   toDomIso(m, P, M)     and back

import { inv, tidy, mul } from './hyp.js';
import { encode } from './model.js';
import { baseFluidDomain } from './fluid-domain.js';
import { tcGroup } from './tc-kernel.js';
import { invIso, mul3 } from './tc-group.js';

export function toPicIso(m, P, M) {
  if (!P || !M) return null;
  if (m.kind === 'H') { const Mi = inv(P.M); return tidy(mul(Mi, mul(M, P.M))); }
  if (m.kind === 'E') { const V = invIso('E', P.Vi); return mul3(V, mul3(M, P.Vi)); }
  if (m.kind === 'S') { const Vi = invIso('S', P.view); return mul3(P.view, mul3(M, Vi)); }
  return null;
}

export function toDomIso(m, P, M) {
  if (!P || !M) return null;
  if (m.kind === 'H') return tidy(mul(P.M, mul(M, inv(P.M))));
  if (m.kind === 'E') return mul3(P.Vi, mul3(M, invIso('E', P.Vi)));
  if (m.kind === 'S') return mul3(invIso('S', P.view), mul3(M, P.view));
  return null;
}

export function createPlayIso() {
  let tcMemo = { key: '', base: null, grp: null };

  function getTcBase(m, customBase = null) {
    if (customBase) {
      let grp = null;
      try { grp = tcGroup(customBase); } catch { grp = null; }
      return { base: customBase, grp };
    }
    if (!m || m.kind === 'B') return { base: null, grp: null };
    const key = encode(m);
    if (tcMemo.key !== key) {
      let base = null, grp = null;
      try { base = baseFluidDomain(m); grp = base ? tcGroup(base) : null; } catch { base = null; grp = null; }
      tcMemo = { key, base, grp };
    }
    return tcMemo;
  }

  return { getTcBase };
}
