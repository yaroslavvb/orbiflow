// double-domain.js — oo as one sheet in the Pattern's disc (handle-domain.js): Unfold's regular octagon and its mirror image, and
// the two pairs of pants in Pattern, front and back. They have the same seams but different lengths.
import { apply, fromDisc, inv, mul, toDisc } from './hyp.js';
import { glue } from './pants.js';
import { handleWorld } from './unfold-handle-cell.js';
import { handleDomain, HINGE_BACK, HINGE_FRONT } from './handle-domain.js';

/** oo: the first pair of pants has its handle at the ends 0 and 1, the second at 1 and 2. */
export const DOUBLE = {
  key: 'h:oo', handles: [[0, 0, 1], [1, 1, 2]],
  frames({ pants, cuts }, { hex, glueOf }) {
    const join = cuts[pants[0][2].c].tw, over = glueOf['0:2'];
    return [[HINGE_FRONT, HINGE_BACK], [mul(HINGE_FRONT, over), mul(HINGE_BACK, join ? glue(hex[0], 2, hex[1], 0, -join) : over)]];
  },
};

/** The standard oo decomposition. A different cut can put the two ends of
 * one waist in separate pants, in which case this correspondence doesn't apply. */
export function doubleDomain(model) {
  const { st } = model || {};
  if (model?.kind !== 'H' || st.H !== 2 || st.pants.length !== 2) return null;
  const [a, b] = st.pants;
  if (a[0].c !== a[1].c || b[1].c !== b[2].c || a[2].c !== b[0].c) return null;
  const domain = handleDomain(model, DOUBLE), unplace = inv(handleWorld(DOUBLE.key).A);
  // A point of the open tile, in its own disc, to the domain's: both Poincaré, radius 1 and y up.
  const fromTile = (x, y) => toDisc(domain.point(apply(unplace, fromDisc(-Math.abs(x), y)), x > 0 ? 1 : 0));
  return { ...domain, fromTile };
}
