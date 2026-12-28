// How a hyperbolic surface is cut into pairs of pants. Each has three ends. An end is a cone
// point, a corner of a mirror or one side of a cut. A cut can bound a port of a handle, a funnel,
// a plain mirror or a crosscap. All that shows on the surface has a name, which is its kind with
// a number, such as cone0. Other cuts have none.
import { range, total } from '../../math.js';

const pointsOf = (kind, orders) =>
  orders.map((order, i) => ({ name: kind + i, kind, order, cusp: order === Infinity }));

// Start with sides that touch a common incircle. Each vertex accounts for two equal arcs
// between adjacent contact points, so one of each makes half a turn. The radius r, with
// x = 1 / cosh r, then gives the length of a cut directly, between the two lines that support it.
function polygonLengths(ends) {
  const arcs = (run, x) => total(run.map((end) => Math.asin(Math.cos(Math.PI / (2 * end.order)) * x)));
  let low = 0;
  let high = 1;
  for (let k = 0; k < 54; k++) {
    const x = (low + high) / 2;
    if (arcs(ends, x) > Math.PI) high = x;
    else low = x;
  }
  return (run) => 4 * Math.acosh(Math.sin(arcs(run, high)) / high);
}

// The parts and the cuts between them, as they are made. Their order, including the
// choice at an odd split, is that of the full app, whose saved views count the pieces.
function workshop() {
  const parts = [];
  const cuts = [];
  function cut(name = '', length = 2.4, twist = 0) {
    cuts.push({ name, kind: name.replace(/\d+$/, ''), cut: { length, twist } });
    return cuts.at(-1);
  }
  // Trade a run of ends for one cut, with a pair of pants at each junction.
  function join(run, split, divide = (n) => n - 1) {
    if (run.length === 1) return run[0];
    const mid = divide(run.length);
    const [a, b] = [run.slice(0, mid), run.slice(mid)].map((part) => join(part, split, divide));
    const whole = split(run);
    parts.push([a, b, whole]);
    return whole;
  }
  // Cut off a few ends one after another. Divide a longer list into thirds
  // around a central triple, then into halves. Give the number of the central one.
  function partition(ends, length, few, halve = Math.ceil) {
    const n = ends.length;
    const row = n <= few;
    const [a, b] = row ? [n - 2, n - 1] : [n / 3, (2 * n) / 3].map(Math.floor);
    const runs = [ends.slice(0, a), ends.slice(a, b), ends.slice(b)];
    const split = (run) => cut('', length(run));
    parts.push(runs.map((run) => join(run, split, row ? undefined : (size) => halve(size / 2))));
    return row ? 0 : parts.length - 1;
  }
  return { parts, cuts, cut, join, partition };
}

export function planFor(signature) {
  const { orders, corners, segments, mirrors, handles, cross, funnels } = signature;
  const units = orders.length + mirrors + handles + cross + funnels;
  // One polygon, or a crown around one other end, is half of its double.
  const doubled = corners.length > 0 && units + handles < 3;
  const { parts, cuts, cut, join, partition } = workshop();
  const cones = pointsOf('cone', orders);
  const turns = pointsOf('corner', corners);
  // The corners along each funnel, which has none, and each mirror.
  const rims = [...Array(funnels).fill([]), ...segments].map((cs) => turns.splice(0, cs.length));
  // A rim without corners is the cut of a funnel or of a plain mirror.
  const names = rims.map((rim, i) => (rim.length ? '' : (i < funnels ? 'funnel' : 'mirror') + i));
  const points = [...cones, ...rims.flat()];
  // The default view starts from the piece numbered root.
  const plan = { ...signature, polygon: units === 1, doubled, parts, root: 0 };

  // Close the corners of a crown with its neck and the reflected neck. The
  // last cut is a quarter turn off the mirror.
  function collar(rim, neck) {
    const split = (run) => cut('', 2.4, run === rim ? 0.25 : 0);
    if (rim.length) parts.push([neck, { ...neck, reflected: true }, join(rim, split)]);
  }
  // Features in a group share a number, and so a color in Pebbles and in the controls.
  // In a larger surface the corners along one mirror do. A handle shows both its ports.
  const alone = (ends) => ends.map((end) => [end]);

  if (units === 1 || units === cones.length) {
    // A polygon, or a sphere of cones, which is two of them back to back.
    plan.root = partition(points, polygonLengths(points), 8);
  } else if (doubled) {
    // The other end is the neck. Two crowns share the neck of the first.
    const neck = cones[0] ?? cut(cross ? 'cross0' : names.find(Boolean));
    rims.forEach((rim) => collar(rim, neck));
    plan.root = parts.findIndex(([, twin]) => twin.reflected);
  } else if (units > 2 || handles) {
    // All others but an open tube, which has no pair of pants.
    const waists = range(handles).map((i) => cut('port' + i, 2));
    const necks = names.map((name) => cut(name));
    const caps = range(cross).map((i) => cut('cross' + i));
    const ports = waists.map((waist) => [waist, { ...waist, kind: 'round' }]);
    // Of only two units, a handle joins the other directly.
    const links = ports.flatMap((pair) => (units === 2 ? pair : join(pair, () => cut('', 3.6))));
    plan.root = partition([...links, ...cones, ...necks, ...caps], () => 3.6, 5, Math.floor);
    rims.forEach((rim, i) => collar(rim, necks[i]));
    const along = rims.map((rim, i) => (rim.length ? rim : [necks[i]]));
    plan.features = [...alone([...cones, ...ports.flat()]), ...along, ...alone(caps)];
  }
  plan.features ??= alone([...points, ...cuts.filter((q) => q.name)]);
  return plan;
}
