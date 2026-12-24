// Find the cell and the features of a hyperbolic surface. It is glued from pairs of
// pants, and every signature has its usual cuts between them.
import { TAU, flip, mul, rotation } from '../math.js';
import { featuresOf, views } from './hyperbolic/frames.js';
import { basepoint, dirichlet, loops } from './hyperbolic/group.js';
import { assemble } from './hyperbolic/pieces.js';
import { planFor } from './hyperbolic/plan.js';
import { H, slide } from './hyperbolic/plane.js';
import { strip, tilesOf } from './hyperbolic/tiles.js';

// An open tube has no pair of pants. Treat it as one piece, glued to itself by motions
// along its axis. With a single funnel stand off the axis to avoid fixed points.
function tube(sig) {
  const mirror = flip(1, -1);
  const length = 2.4;
  const ways = { ff: [slide(length)], fx: [mul(slide(length / 2), mirror)], 'f*': [slide(length), mirror] };
  const marks = { ff: ['funnel', 'funnel'], fx: ['cross'], 'f*': ['mirror'] };
  const map = slide(sig === 'ff' ? 0 : -0.27, TAU / 4);
  const piece = { id: 0, ends: [], center: H.origin };
  piece[1] = ways[sig].map((step) => ({ piece, hand: 1, map: step }));
  const back = mul(map, rotation(TAU / 2));
  const features = marks[sig].map((kind, i) => ({ kind, length, frame: i ? back : map }));
  return { pieces: [piece], base: { piece, hand: 1, map }, features };
}

export function hyperbolic(signature) {
  const plan = planFor(signature);
  const given = plan.tube ? tube(plan.sig) : { pieces: assemble(plan) };
  const { pieces, base = basepoint(pieces) } = given;
  const faces = dirichlet(loops(base, plan.doubled));
  return {
    center: H.origin,
    faces,
    features: given.features ?? featuresOf(plan, pieces, base, faces),
    ...views(plan, pieces, base, faces),
    tiles: plan.tube ? strip(base.map, plan.cross ? 0.6 : 1.2) : tilesOf(pieces, base),
  };
}
