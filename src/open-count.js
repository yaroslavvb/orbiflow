// open-count.js — what there is to be seen of a surface that the stage opens (open-unfold.js), told in numbers: for unfold.state(), which the checks read, and for the words of a screen
// reader. Each is counted when it is asked for. Pure: no DOM, no GL.
//
//   countOf(shape, t, tile)   of the shape that the stage has, at this place of the way (journey.js: t shut, and the share tile of the pattern made)
//        sides, mirrors       how many sides the open tile has, and how many of them are mirrors
//        points, triangles    of its mesh
//        copies, shown        how many tiles there will be, and how many are out by now: the first tile is one of them, and none is before the copies come
//        layers, layer        in how many turns they come, and which one is the last to have set off
//        bad                  how many points of the mesh, or copies, have no place now
//        cross                of the red line where the sheet passes through itself (open-crossing.js, told)
//        outlines             of the lines between the copies (open-edges.js): { of, n, far, near, whole, capped }
//             of, n           all the sides of all the copies, and how many of those are drawn by now
//             far, near       in a disc, whose radius is 1: how far out they go on the side where they go farthest, and on the one where they go least far. (0 on the plane and on the globe)
//             whole           every copy has all of its sides drawn. (Where the tile itself runs out to the rim only the first few have)
//             capped          the copies end where they do because no more were made, and not because the picture ends

import { AWAY } from './open-edges.js';
import { LANDS } from './printed-unfold.js';
import { mul } from './three-planes.js';

/** Round the disc in so many parts, each of which has its own farthest edge. */
const PARTS = 36;
const lost = (list) => { let bad = 0; for (const v of list) if (!Number.isFinite(v)) bad++; return bad; };

export function countOf(shape, t, tile) {
  const { kappa = 0, edges, uv, mesh } = shape, full = tile >= LANDS[kappa], made = full ? 1 : tile / LANDS[kappa], { steps = [] } = shape.copies;
  const plan = (full && shape.whole?.()) || shape.copies;
  let stand = null;
  /** The copies that are out, each with the motion that it stands by. (Those of the plane go by the share of all the way) */
  const out = () => { if (!stand) { stand = []; for (let i = 0; i < plan.count; i++) { const M = !i || tile > 0 ? plan.at(i, kappa || full ? made : tile) : null; if (M) stand.push([i, M]); } } return stand; };
  return {
    sides: edges.sides, mirrors: edges.mirrors, points: uv.length / 2, copies: plan.count, layers: steps.length,
    get triangles() { return mesh.at(t).tri.length / 3; },
    get shown() { return tile > 0 ? out().length : 0; },
    get layer() { return tile > 0 ? steps.filter(({ t0 }) => t0 < made).length : 0; },
    get cross() { return (tile > 0 ? null : shape.crossing?.told(t)) ?? { lines: 0, length: 0, alpha: 0, at: [] }; },
    get bad() { const { pos, norm } = mesh.at(t); return lost(pos) + lost(norm) + out().filter(([, M]) => lost(M)).length; },
    get outlines() {
      // (at the end those of a small tile are a net of their own: open-copies.js)
      const net = (full && shape.net?.()) || null, drawn = net ? Array.from({ length: net.count }, (_, i) => mul(net.by, net.at(i))) : out().filter(([i]) => i > 0 && (shape.runsOut ? AWAY[plan.depth(i)] ?? 0 : 1) > 0).map(([, M]) => M);
      const reach = new Float64Array(PARTS), of = net ? net.count : plan.count - 1;
      if (kappa > 0 && drawn.length) {
        const V = shape.camera(tile), { pole = 1 } = shape, { flat, uv: places = uv } = edges, ends = [...new Set(flat.ends.filter((_, i) => !flat.past?.[i >> 1]))].map((k) => { const x = places[2 * k], y = places[2 * k + 1], r = x * x + y * y; return [2 * x, 2 * y, 1 + r, 1 - r]; });
        for (const M of drawn) for (const [x, y, z, w] of ends) {
          if (!(w > 1e-9)) continue;                                            // (a point of the rim itself is not reached)
          const a = M[0] * x + M[1] * y + M[2] * z, b = M[3] * x + M[4] * y + M[5] * z, c = M[6] * x + M[7] * y + M[8] * z;
          const p = V[0] * a + V[1] * b + V[2] * c, q = V[3] * a + V[4] * b + V[5] * c, s = V[6] * a + V[7] * b + V[8] * c + pole * w, k = Math.floor((PARTS * (Math.atan2(q, p) / Math.PI + 1)) / 2) % PARTS;
          reach[k] = Math.max(reach[k], Math.hypot(p, q) / s);
        }
      }
      return { of: of * edges.sides, n: drawn.length * edges.sides, far: Math.max(...reach), near: Math.min(...reach), whole: !shape.runsOut && (!!net || out().length === plan.count), capped: !!(net ?? plan).capped };
    },
  };
}
