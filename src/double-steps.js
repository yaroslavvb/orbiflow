// double-steps.js — the motions that carry the open tile of a surface with handles onto its neighbours, in its domain's own disc
// (handle-domain.js). Unfold's tile supplies the cuts and their order. Pattern supplies the actual metric. By them the figure is read
// off the copy of its tile that lies nearest to how the pattern stands (printed-unfold.js, nearestCopy).
import { I3, inv, matDiff, mul, mulAll } from './hyp.js';
import { glue } from './pants.js';
import { classify } from './vendor/folding/hyperbolic/h2.js';

// Reject a far slide before cancellation can turn a round trip into another, spurious copy at the centre.
const MAX_HEIGHT = 16384;
function isReliableHandleMove(g) {
  return g[8] >= 1 && g[8] <= MAX_HEIGHT && matDiff(mul(g, inv(g)), I3) < 1e-3;
}

/** The steps across the sides of an open tile, there and back. each(add): calls add with the motion across one side of every pair. */
export function stepsAcross(each) {
  const steps = [];
  each((g) => {
    if (!isReliableHandleMove(g)) return;
    for (const step of [g, inv(g)]) { const { kind, length } = classify(step); if (kind === 'translation' && length > 0) steps.push(step); }
  });
  return steps;
}

/** ... and those of oo's tile. */
export function doubleSteps(model, domain) {
  const { frames } = domain, { st, geo } = model;
  return stepsAcross((add) => {
    // The first mouth of pants i is end i, glued to end i+1. Front and
    // back run in opposite directions along the same cuff.
    const cuff = (i, piece) => {
      const H = geo.hex[i], F = frames[i][piece], tw = st.cuts[st.pants[i][i].c].tw;
      add(mulAll(F, glue(H, i, H, i + 1, piece ? -tw : tw), inv(F)));
    };
    // A seam goes from the opposite sheet into the reflected hexagon.
    const seam = (i, k) => add(mulAll(frames[i][0], geo.hex[i].refl[k], inv(frames[i][1])));
    // The first cuff spans both sheets across the hinge. Each outer seam
    // spans both pants. Count these joined sides once, as in firstCopies.
    cuff(0, 0);
    seam(1, 0);
    cuff(1, 0); cuff(1, 1);
    seam(0, 0); seam(0, 1);
  });
}
