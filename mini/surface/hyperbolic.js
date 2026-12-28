// Find the cell and the features of a hyperbolic surface. It is glued from pairs of
// pants, and every signature has its usual cuts between them.
import { ORIGIN, TAU, flip, mul, rotation } from '../math.js';
import { featuresOf, views } from './hyperbolic/frames.js';
import { basepoint, descend, dirichlet, loops } from './hyperbolic/group.js';
import { assemble, placements } from './hyperbolic/pieces.js';
import { planFor } from './hyperbolic/plan.js';
import { H, slide } from './hyperbolic/plane.js';
import { tilesOf } from './hyperbolic/tiles.js';
import { column } from './tiles.js';

// An open tube has no pair of pants. Treat it as one piece, glued to itself by motions
// along its axis. With a single funnel stand off the axis to avoid fixed points.
function tube(sig) {
  const mirror = flip(1, -1);
  const length = 2.4;
  const ways = { ff: [slide(length)], fx: [mul(slide(length / 2), mirror)], 'f*': [slide(length), mirror] };
  const kinds = { ff: ['funnel', 'funnel'], fx: ['cross'], 'f*': ['mirror'] };
  const map = slide(sig === 'ff' ? 0 : -0.27, TAU / 4);
  const piece = { ends: [], center: ORIGIN };
  piece[1] = ways[sig].map((step) => ({ piece, hand: 1, map: step }));
  const back = mul(map, rotation(TAU / 2));
  const features = kinds[sig].map((kind, i) => ({ kind, length, frame: i ? back : map }));
  const tiles = column(H, map, sig === 'fx' ? length / 4 : length / 2); // a glide goes half as far
  return { pieces: [piece], base: { piece, hand: 1, map }, features, tiles };
}

export function hyperbolic(signature) {
  const plan = planFor(signature);
  const given = plan.tube ? tube(plan.sig) : { pieces: assemble(plan) };
  const { pieces, base = basepoint(pieces) } = given;
  const faces = dirichlet(loops(base, plan.doubled));
  // Where the pieces lie around the cell, and a frame of one of them folded home.
  const poses = placements(base.piece, base.map);
  const at = (piece, frame) => descend(mul(poses.get(piece), frame), faces);
  return {
    center: ORIGIN,
    faces,
    features: given.features ?? featuresOf(plan, pieces, at),
    tiles: given.tiles ?? tilesOf(pieces, base),
    ...views(plan, pieces, poses, at),
  };
}
