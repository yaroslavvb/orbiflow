// double-copies.js — the tiling of an unfolded surface with handles, in its domain's own disc (handle-domain.js): which motions carry
// the tile onto its neighbours, and the copies they make. Unfold's tile supplies the cuts and their order. Pattern supplies the
// actual metric.
import { I3, inv, matDiff, mul, mulAll } from './hyp.js';
import { glue } from './pants.js';
import { coshGap } from './tile-walk.js';
import { TileSet } from './tile-set.js';
import { planPhases, progress } from './unfold-copies.js';
import { classify, translationAlong } from './vendor/folding/hyperbolic/h2.js';

// The outermost band is filled by the live Pattern at the handoff. Keep
// products near the disc and reject a far slide before cancellation can
// turn a round trip into another, spurious copy at the centre.
const MAX_COPIES = 193, MAX_HEIGHT = 16384, REACH = Math.cosh(5);
function isReliableHandleMove(g) {
  return g[8] >= 1 && g[8] <= MAX_HEIGHT && matDiff(mul(g, inv(g)), I3) < 1e-3;
}

/** The sides of the open tile by pairs: { key, step, motion }, the step across a side, there and back, a key for each closed curve. */
export function pairsOf(each) {
  const pairs = [];
  each((key, g) => {
    if (!isReliableHandleMove(g)) return;
    for (const step of [g, inv(g)]) {
      const motion = classify(step);
      if (motion.kind === 'translation' && motion.length > 0) pairs.push({ key, step, motion });
    }
  });
  return pairs;
}

/** Shared BFS handle-copy builder & phase interpolator (double-copies.js and triple-domain.js). */
export function buildHandleCopies(model, domain, pairs, maxCopies = MAX_COPIES) {
  const { frames } = domain, { geo } = model;
  const pieces = frames.flatMap((row, i) => row.map((F) => ({ H: geo.hc[i], C: mul(F, geo.C[i]) })));
  const seen = new TileSet(), pending = [];
  const copies = [{ g: I3, depth: 0 }];
  seen.addXYZ(0, 0, 0, 0, 1);
  function expand(parent) {
    for (let pair = 0; pair < pairs.length; pair++) {
      const g = mul(parent.g, pairs[pair].step);
      if (!isReliableHandleMove(g) || !seen.addXYZ(0, 0, g[2], g[5], g[8], Math.max(1e-5, TileSet.slack(g[8])))) continue;
      // A large tile can reach well inside the disc with its centre almost
      // on the rim. Rank by the nearest of its hexagons instead.
      let gap = Infinity;
      for (const { H, C } of pieces) gap = Math.min(gap, coshGap(H, mul(g, C)));
      if (gap <= REACH) pending.push({ g, gap, parent, pair, depth: parent.depth + 1 });
    }
  }
  expand(copies[0]);
  copies.push(...pending.splice(0)); // first neighbours in seam order
  for (let i = 1; i < copies.length; i++) expand(copies[i]);
  while (pending.length && copies.length < maxCopies) {
    let next = 0;
    for (let i = 1; i < pending.length; i++) if (pending[i].gap < pending[next].gap) next = i;
    const [copy] = pending.splice(next, 1);
    copies.push(copy);
    expand(copy);
  }
  // (how near the middle a tile that is not among them comes: up to there they cover the disc)
  const beyond = pending.reduce((m, c) => Math.min(m, c.gap), REACH);
  // Grow by rings after choosing the copies. A parent is always at rest
  // before its children start, including when the slider runs backwards.
  copies.sort((a, b) => a.depth - b.depth);
  copies.forEach((c, i) => { c.index = i; });
  const { T } = planPhases(copies, pairs);
  function at(index, tileProgress) {
    const c = copies[index];
    if (!c) return null;
    if (!index || tileProgress >= 1) return c.g;
    if (!(tileProgress > 0)) return null;
    const s = progress(c, tileProgress * T);
    if (!s) return null;
    if (s === 1) return c.g;
    const { base, dir, normal, length } = pairs[c.pair].motion;
    return mul(c.parent.g, translationAlong(base, dir, normal, s * length));
  }
  /** How far from the middle the copies at rest cover the disc when the share t of them is made (hyperbolic). */
  const cover = (t) => Math.acosh(copies.reduce((m, c) => (c.index && c.t1 > t * T ? Math.min(m, c.gap) : m), beyond));
  return { count: copies.length, at, cover };
}

/** How the sides of oo's open tile are paired. */
export function doublePairs(model, domain) {
  const { frames } = domain, { st, geo } = model;
  return pairsOf((add) => {
    // The first mouth of pants i is end i, glued to end i+1. Front and
    // back run in opposite directions along the same cuff.
    const cuff = (i, piece) => {
      const H = geo.hex[i], F = frames[i][piece], tw = st.cuts[st.pants[i][i].c].tw;
      add('cuff' + i, mulAll(F, glue(H, i, H, i + 1, piece ? -tw : tw), inv(F)));
    };
    // A seam goes from the opposite sheet into the reflected hexagon.
    const seam = (key, i, k) => add(key, mulAll(frames[i][0], geo.hex[i].refl[k], inv(frames[i][1])));
    // The first cuff spans both sheets across the hinge. Each outer seam
    // spans both pants. Count these joined sides once, as in firstCopies.
    cuff(0, 0);
    seam('inner', 1, 0);
    cuff(1, 0); cuff(1, 1);
    seam('outer', 0, 0); seam('outer', 0, 1);
  });
}

/** at(i, t) returns a row-major Lorentz matrix or null until the copy
 * leaves its parent. Resting transforms are shared and read-only. */
export const createDoubleCopies = (model, domain, pairs = doublePairs(model, domain)) => buildHandleCopies(model, domain, pairs, MAX_COPIES);
