// The shutter of a side, set for the way that the pattern came: how fast each place went past the eye, and how long the
// smear has to be for that. The live picture and the numbers in the panel both come from here.
import { exp, goes, joined, move, past, speedAt, undo, wayOf } from './flow.js';
import { momentsFor, openOf, shapeOf, blurOf } from './shutter.js';

/**
 * `now` and `before` are the generators of the last two steps, and `dot` is where the eye is, in the conformal picture.
 * `moves` says whether it goes with the pattern there, and `curve` how much blur is enough by the step.
 *
 * In a steady motion the picture is made `ahead`, for the middle of the time that it will stand. Then pictures that
 * stand for different times have their middles at the same place. Where a hand leads nobody knows what comes, and the
 * smear ends where the pattern is now.
 */
export function aim(shutter, { now, before = now, dot, moves, curve, ahead = false }, look) {
  const { k, unit, size } = look;
  const border = borderOf(look);
  const farthest = (flow) => {
    const way = wayOf(flow);
    return Math.max(...border.map((w) => distance(goes(way, w), w) * unit));
  };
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
  // Where a place is now that stood here t steps ago, past the eye. What is made ahead is half a step on by then.
  const half = wayOf(past(k, now), -0.5);
  const came = (t) => {
    if (ahead) return joined(half, wayOf(flows[0], t));
    return t > 1 ? joined(wayOf(flows[0]), wayOf(flows[1], t - 1)) : wayOf(flows[0], t);
  };
  return {
    ...shutter,
    ...{ step, blur, length, soft, follow, reach, moments: momentsFor(reach) },
    // The smear is `stretch` steps long, and begins at `centre` of that.
    ...{ ahead, whole, came, now: flows[0], stretch: length * (1 + soft), centre: ahead ? -0.5 : 0 },
    eye: [speeds[0][0] * unit, -speeds[0][1] * unit], // the way of the dot in pixels, y down
  };
}
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);

/** How far a place is beyond the window, across and down, in pixels. */
const beyond = ({ lens, unit, size }, [x, y]) =>
  [lens[0] + x * unit, lens[1] - y * unit].map((p, i) => Math.max(-p, p - size[i]));

/**
 * Places along the border of what is seen. A motion pulls and turns the picture and never tears it, so the fastest place
 * is one of these, and so is the one that goes furthest out. The plane stays flat, and there the four corners are enough.
 */
function borderOf(look) {
  const { k, unit, lens, size } = look;
  const n = k ? 8 : 1;
  const edges = Array.from({ length: n }, (_, i) => i / n)
    .flatMap((t) => [[t, 0], [1, t], [1 - t, 1], [0, 1 - t]]) // prettier-ignore
    .map(([x, y]) => [(x * size[0] - lens[0]) / unit, (lens[1] - y * size[1]) / unit]);
  if (!k) return edges;
  // Nothing is outside of the rim of the disc, and next to it the picture is black.
  const rim = Array.from({ length: 32 }, (_, i) => [0, -Math.PI / 2].map((turn) => 0.98 * Math.cos((i * Math.PI) / 16 + turn)));
  return [...edges.filter((w) => Math.hypot(...w) < 0.98), ...rim.filter((w) => Math.max(...beyond(look, w)) <= 0)];
}

/** How far a smear reads beyond the window, across and down, in pixels. Printers call that the bleed. */
export function bleedOf({ came, stretch, centre }, look) {
  const border = borderOf(look);
  // Moments all along the smear, and a little before and after it for the first pass and the arcs.
  const moments = Array.from({ length: 13 }, (_, i) => stretch * (centre + (1.1 * i) / 12 - 0.05));
  const all = moments.map(came).flatMap((way) => border.map((w) => beyond(look, goes(way, w))));
  return [0, 1].map((i) => 2 + Math.max(0, ...all.map((out) => out[i])));
}
