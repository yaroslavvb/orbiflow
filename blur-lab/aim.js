// The shutter of a side, set for the way that the pattern came: how fast each place went past the eye, and how long the
// smear has to be for that. The live picture and the numbers in the panel both come from here.
import { goes, move, past, exp, speedAt, undo, wayOf } from './flow.js';
import { momentsFor, openOf, shapeOf, blurOf } from './shutter.js';

/**
 * `now` and `before` are the generators of the last two steps, and `dot` is where the eye is, in the conformal picture.
 * `moves` says whether it goes with the pattern there, and `curve` how much blur is enough by the step.
 *
 * In a steady motion the picture is made `ahead`, for the middle of the time that it will stand. Then pictures that
 * stand for different times have their middles at the same place. Where a hand leads nobody knows what comes, and the
 * smear ends where the pattern is now.
 */
export function aim(shutter, { now, before = now, dot, moves, curve, ahead = false }, { k, unit, lens, size, rim }) {
  const farthest = (flow) => {
    const way = wayOf(flow);
    return Math.max(...far.map((w) => distance(goes(way, w), w) * unit));
  };
  // The fastest places are the corners of the window, or the rim of the disc.
  const far = k
    ? Array.from({ length: 12 }, (_, i) => [0.96 * Math.cos((i * Math.PI) / 6), 0.96 * Math.sin((i * Math.PI) / 6)])
    : [0, 1, 2, 3].map((i) => [((i & 1) * size[0] - lens[0]) / unit, (lens[1] - (i >> 1) * size[1]) / unit]);
  const eye = ahead ? move(k, exp(k, now, 0.5), dot) : dot;
  const speeds = [speedAt(k, now, eye), speedAt(k, before, move(k, undo(exp(k, now)), dot))];
  const [whole, last] = [now, before].map((X) => farthest(past(k, X)));
  const step = Math.hypot(...speeds[0]) * unit;
  const blur = blurOf(shutter, { step, fast: whole, before: last, side: Math.min(...size), curve });
  const { length, soft } = shapeOf(blur);
  // Orbiflow's rule goes by how fast the picture is. The smear itself goes by the way past the eye.
  const follow = moves ? shutter.follow : 0;
  const flows = [now, before].map((X, i) => past(k, X, speeds[i].map((x) => follow * x)));
  const fast = follow ? Math.max(...flows.map(farthest)) : Math.max(whole, soft && last);
  const reach = openOf(length, shutter.gap, fast) * (1 + soft) * fast;
  return {
    ...shutter,
    ...{ step, blur, length, soft, follow, reach, moments: momentsFor(reach) },
    ...{ ahead, whole, own: past(k, now), now: flows[0], before: flows[1] },
    eye: [speeds[0][0] * unit, -speeds[0][1] * unit], // the way of the dot in pixels, y down
  };
}
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
