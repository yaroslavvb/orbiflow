// triple-domain.js — ooo as one sheet in the Pattern's disc (handle-domain.js): Unfold's regular right-angled dodecagon and its mirror
// image, and the four pairs of pants in Pattern, one round each hole and one in the middle; its closed mesh and the steps across its sides.
import { inv, mul, mulAll } from './hyp.js';
import { glue } from './pants.js';
import { handleDomain, HINGE_BACK, HINGE_FRONT } from './handle-domain.js';
import { createHandleMesh } from './double-mesh.js';
import { stepsAcross } from './double-steps.js';

/**
 * Standard 4-pants genus-3 decomposition of `ooo`:
 *   pants[0..2] each hold one handle (two paired cuffs + waist to central pants[3]).
 *   pants[3] holds the three waists joining pants[0..2].
 */
export function isStandardTriple(m) {
  if (m?.kind !== 'H' || !m.st || m.st.H !== 3 || m.st.pants?.length !== 4) return false;
  if ((m.st.orders?.length || 0) || (m.st.mirrors?.length || 0) || m.st.cross || m.st.funnels || m.st.halfFunnels) return false;
  const p = m.st.pants;
  // Detect the central pants holding 3 distinct cuts, each paired to a different handle pants.
  let center = -1;
  for (let i = 0; i < 4; i++) {
    const cs = new Set(p[i].map((e) => e.c));
    if (cs.size !== 3) continue;
    const others = [0, 1, 2, 3].filter((j) => j !== i);
    const ok = others.every((j) => {
      const a = p[j];
      return (a[0].c === a[1].c && cs.has(a[2].c)) || (a[1].c === a[2].c && cs.has(a[0].c)) || (a[2].c === a[0].c && cs.has(a[1].c));
    });
    if (ok) { center = i; break; }
  }
  return center === 3 && p[0][0].c === p[0][1].c && p[1][0].c === p[1][1].c && p[2][0].c === p[2][1].c &&
    p[0][2].c === p[3][0].c && p[1][2].c === p[3][1].c && p[2][2].c === p[3][2].c;
}

/**
 * ooo: the handle of each outer pair of pants is at its ends 0 and 1. The hinge is seam 2 of the first, through the middle of the disc, as
 * oo's is: until Tue 22 Dec 2026 the middle pair of pants stood there, and the open tile crumpled on its last way to the pattern.
 */
export const TRIPLE = {
  key: 'h:ooo', handles: [[0, 0, 1], [1, 0, 1], [2, 0, 1]],
  frames({ pants, cuts }, { hex, glueOf }) {
    // (a waist's twist goes to either side of it, by half: the back leaf is glued with it the other way)
    const over = (a, i, b, j, tw) => [glueOf[`${a}:${i}`], tw ? glue(hex[a], i, hex[b], j, -tw) : glueOf[`${a}:${i}`]];
    const step = (F, G) => [mul(F[0], G[0]), mul(F[1], G[1])], outer = [HINGE_FRONT, HINGE_BACK];
    const middle = step(outer, over(0, 2, 3, 0, cuts[pants[0][2].c].tw));
    return [outer, ...[1, 2].map((i) => step(middle, over(3, i, i, 2, cuts[pants[3][i].c].tw))), middle];
  },
};

/** The domain of ooo, or null where its cuts are not the standard ones. */
export const tripleDomain = (model) => (isStandardTriple(model) ? handleDomain(model, TRIPLE) : null);

export const createTripleMesh = (domain) => createHandleMesh(TRIPLE, domain);

/** The motions that carry ooo's open tile onto its neighbours. */
export function tripleSteps(model, domain) {
  const { frames } = domain, { st, geo } = model;
  return stepsAcross((add) => {
    // The first handle's cuff spans both leaves across the hinge. The other two are cut on each leaf, and the holes' edges and the
    // three stretches of the outline are the seams between the leaves.
    const cuff = (i, piece) => {
      const H = geo.hex[i], F = frames[i][piece], tw = st.cuts[st.pants[i][0].c].tw;
      add(mulAll(F, glue(H, 0, H, 1, piece ? -tw : tw), inv(F)));
    };
    const seam = (i, k) => add(mulAll(frames[i][0], geo.hex[i].refl[k], inv(frames[i][1])));
    cuff(0, 0);
    for (const i of [1, 2]) seam(i, 2);
    for (const i of [1, 2]) { cuff(i, 0); cuff(i, 1); }
    for (const k of [0, 1, 2]) seam(3, k);
  });
}
