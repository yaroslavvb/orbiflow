// The shutter of a side, set for the way that the pattern came: how fast each place went past the eye, and how long the
// smear has to be for that. The live picture and the numbers in the panel both come from here.
import { exp, goes, joined, move, past, speedAt, wayOf } from './flow.js';
import { blurOf, followOf, momentsFor, openOf, shapeOf } from './shutter.js';

/**
 * `now` and `before` are the generators of the last two steps, and `dot` is where the eye is, in the conformal picture.
 * `moves` says whether it goes with the pattern there, and `curve` has the number that the shutter leaves open.
 *
 * In a steady motion the picture is made `ahead`, for the middle of the time that it will stand. Then pictures that
 * stand for different times have their middles at the same place. One that stands for good has it where the pattern is,
 * with a `lead` of 0. Where a hand leads nobody knows what comes, and the smear ends where the pattern is now.
 */
export function aim(shutter, { now, before = now, dot, moves, curve, ahead = false, lead = 0.5 }, look) {
  const { k, unit, size } = look;
  const steps = [now, before];
  const border = borderOf(look);
  const farthest = (flow) => {
    const way = wayOf(flow);
    return Math.max(...border.map((w) => distance(goes(way, w), w) * unit));
  };
  const on = ahead ? lead : 0; // the picture is made for so many steps from now
  const dotAt = (t) => (t > 1 ? move(k, exp(k, before, 1 - t), dotAt(1)) : move(k, exp(k, now, on - t), dot)); // t steps before that
  const speeds = steps.map((X, i) => speedAt(k, X, dotAt(i)));
  const step = Math.hypot(...speeds[0]) * unit;
  const [whole, last] = steps.map((X) => farthest(past(k, X)));
  const blur = blurOf(shutter, { step, fast: whole, before: last * alike(k, steps, border), side: Math.min(...size), curve });
  const { length, soft } = shapeOf(blur);
  const stretch = length * (1 + soft);
  // Orbiflow's rule goes by how fast the picture is. The smear itself goes by the way past the eye.
  const follow = moves ? followOf(shutter, { step, curve }) : 0;
  const flows = steps.map((X, i) => past(k, X, speeds[i].map((x) => follow * x)));
  const ways = flows.map(farthest);
  const longer = +(soft > 0 && ways[1] > ways[0]);
  const reach = openOf(length, shutter.gap, ways[longer]) * (1 + soft) * ways[longer];
  // Where a place is in the picture that stood here t steps ago, before an eye that has gone on since.
  const [one, two] = steps.map((X) => past(k, X));
  const came = (t) => {
    const way = t > 1 ? joined(wayOf(one, 1 - on), wayOf(two, t - 1)) : wayOf(one, t - on);
    const [from, to] = [dotAt(t), dotAt(0)];
    return joined(way, [1, 0, follow * (from[0] - to[0]), follow * (from[1] - to[1]), 0, 0, 1, 0]);
  };
  return {
    ...shutter,
    ...{ step, blur, length, soft, follow, reach, moments: momentsFor(reach) },
    // The smear is `stretch` steps long, and begins at `centre` of that.
    ...{ ahead, whole, came, stretch, centre: ahead ? -0.5 : 0 },
    // The first of two passes goes along one step alone. By the shorter one it would leave a comb in the other. But when a
    // hand has all but stopped, its last step is most of what is seen, and that must not smear the way of the one before.
    along: flows[ways[0] > 0.1 * ways[1] ? longer : 0],
    eye: [speeds[0][0] * unit, -speeds[0][1] * unit], // the way of the dot in pixels, y down
    away: follow * stretch * Math.max(...speeds.map((v) => Math.hypot(...v))), // the eye goes no further meanwhile
  };
}
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);

/** What part of the step before went the same way as this one, as Orbiflow counts it: 1 straight on, 0 for a way back. */
function alike(k, steps, places) {
  const speeds = steps.map((X) => places.flatMap((w) => speedAt(k, X, w)));
  const product = (p, q) => p.reduce((sum, x, i) => sum + x * q[i], 0);
  const [p, q] = speeds;
  return Math.max(0, product(p, q) / Math.sqrt(product(p, p) * product(q, q)) || 0);
}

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
