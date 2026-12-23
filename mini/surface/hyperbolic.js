// Hyperbolic surfaces are glued from pairs of pants. Every signature has its
// usual cuts between them.
import { flip, mul, rotation, TAU } from '../math.js';
import { planFor } from './hyperbolic/plan.js';
import { assemble } from './hyperbolic/pieces.js';
import { H, slide } from './hyperbolic/plane.js';
import { basepoint, dirichlet, loops } from './hyperbolic/group.js';
import { anchors, views } from './hyperbolic/frames.js';
import { cutsOf } from './hyperbolic/cuts.js';

// The three open tubes have no pair of pants. Treat a tube as one piece,
// glued to itself by motions along its axis. With a single funnel stand off
// the axis to avoid fixed points.
function tube({ sig }) {
  const mirror = flip(1, -1),
    length = 2.4;
  const ways = { ff: [slide(length)], fx: [mul(slide(length / 2), mirror)], 'f*': [slide(length), mirror] };
  const marks = { ff: ['funnel', 'funnel'], fx: ['cross'], 'f*': ['mirror'] };
  const map = H.lift(H.polar(sig === 'ff' ? 0 : -0.27, TAU / 4));
  const piece = { id: 0, ends: [], center: H.origin };
  piece[1] = ways[sig].map((step) => ({ piece, hand: 1, map: step }));
  const back = mul(map, rotation(TAU / 2)),
    features = marks[sig].map((kind, i) => ({ kind, length, frame: i ? back : map }));
  return { pieces: [piece], base: { piece, hand: 1, map }, features };
}

export function hyperbolic(signature) {
  const plan = planFor(signature);
  const given = plan.tube ? tube(plan) : { pieces: assemble(plan) };
  const { pieces, base = basepoint(pieces) } = given;
  const faces = dirichlet(loops(base, plan.doubled));
  return {
    center: H.origin,
    faces,
    features: given.features ?? anchors(plan, pieces, base, faces),
    ...views(plan, pieces, base, faces),
    cuts: () => cutsOf(pieces, base, faces),
  };
}
