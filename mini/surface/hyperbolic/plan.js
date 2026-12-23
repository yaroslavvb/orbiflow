// How a hyperbolic surface is cut into pairs of pants. Each has three ends. An end is
// a cone point f0, a mirror corner k0 or a side of a cut. The name of a cut says
// what it bounds. o0 is the waist of a handle, with its ports o0m and o0p, m0 a
// funnel or a plain mirror, h0 half a funnel and x0 a crosscap. Other cuts have
// no name. A t marks the reflected end of a doubled collar.
import { range } from '../../math.js';

const kinds = { o: 'port', m: 'mirror', h: 'halfFunnel', x: 'cross' };
const points = (letter, kind, orders) =>
  orders.map((order, i) => ({ name: letter + i, kind, order, cusp: order === Infinity }));
const sideOf = (end, side, kind = end.kind) => ({ ...end, name: end.name + side, side, kind });
// Lengths have five decimals. In exact ones Quotient would find more symmetries.
const round = (n) => Math.round(n * 1e5) / 1e5;

// Start with sides that touch a common incircle. Each vertex accounts for
// two equal arcs between adjacent contact points. The radius then gives the
// length of a cut directly, between the two lines that support it.
function polygonLengths(orders) {
  const weights = orders.map((m) => Math.cos(Math.PI / (2 * m)));
  const contacts = (x) => weights.reduce((sums, w) => [...sums, sums.at(-1) + 2 * Math.asin(w * x)], [0]);
  let low = 0;
  let high = 1;
  for (let k = 0; k < 54; k++) {
    const x = (low + high) / 2;
    if (contacts(x).at(-1) > 2 * Math.PI) high = x;
    else low = x;
  }
  const angle = contacts(high);
  return (lo, hi) => 4 * Math.acosh(Math.max(1, Math.sin((angle[hi] - angle[lo]) / 2) / high));
}

// The parts and the cuts between them, as they are made. Their order, including the
// choice at an odd split, is that of the full app, whose saved views count the pieces.
function workshop(funnels) {
  const parts = [];
  const cuts = [];
  function cut(name = '', length = 2.4, twist = 0) {
    const open = name[0] === 'm' && name.slice(1) < funnels;
    cuts.push({ name, length: round(length), twist });
    return { name, kind: open ? 'funnel' : kinds[name[0]], cut: cuts.at(-1) };
  }
  // Trade a run of ends for one cut, with a pair of pants at each junction.
  const joiner = (ends, split, divide = (lo, hi) => hi - 1) =>
    function join(lo = 0, hi = ends.length) {
      if (hi - lo === 1) return ends[lo];
      const mid = divide(lo, hi);
      const triple = [join(lo, mid), join(mid, hi), split(lo, hi)];
      parts.push(triple);
      return triple[2];
    };
  // Cut off a few ends one after another. Divide a longer list into thirds
  // around a central triple, then into halves. Give the number of the central one.
  function partition(ends, length, few, halve = Math.ceil) {
    const n = ends.length;
    const row = n <= few;
    const split = (lo, hi) => cut('', length(lo, hi));
    const join = joiner(ends, split, row ? undefined : (lo, hi) => halve((lo + hi) / 2));
    const marks = row ? [0, n - 2, n - 1, n] : [0, n / 3, (2 * n) / 3, n].map(Math.floor);
    parts.push([0, 1, 2].map((i) => join(marks[i], marks[i + 1])));
    return row ? 0 : parts.length - 1;
  }
  return { parts, cuts, cut, joiner, partition };
}

export function planFor(signature) {
  const { orders, corners, segments, mirrors, handles, cross, funnels, halfFunnels } = signature;
  const units = orders.length + mirrors + handles + cross + funnels;
  // One polygon, or a crown around one other end, is half of its double.
  const doubled = halfFunnels > 0 || (corners.length > 0 && units + handles < 3);
  const { parts, cuts, cut, joiner, partition } = workshop(funnels);
  const cones = points('f', 'cone', orders);
  const turns = points('k', 'corner', corners);
  // The corners along each funnel, which has none, and each segment of a mirror.
  const rims = [...Array(funnels).fill([]), ...segments].map((cs) => turns.splice(0, cs.length));
  // The default view starts from the piece numbered root, unless a central
  // plan has it start from the innermost one.
  const plan = { ...signature, rims, doubled, parts, cuts, root: 0 };

  // Close the corners of a crown with its neck and the reflected neck. The
  // last cut is a quarter turn off the mirror.
  function collar(rim, neck) {
    const leg = joiner(rim, (_, hi) => cut('', 2.4, hi === rim.length ? 0.25 : 0));
    if (rim.length) parts.push([neck, sideOf(neck, 't'), leg()]);
  }
  // Features in a group share a number, and so a color in Pebbles and in the controls.
  // In a larger surface the corners along one mirror do. A handle shows both its ports.
  const alone = (ends) => ends.map((end) => [end]);

  if (halfFunnels) {
    if (units !== 1) throw Error('Interrupted mirrors require one polygon.');
    const ends = rims.flatMap((rim, i) => [...rim, cut('h' + i)]);
    partition(ends, () => 2.4, Infinity);
  } else if (units === 1) {
    plan.polygon = true;
    partition(rims[0], polygonLengths(corners), 8);
  } else if (units === cones.length) {
    plan.root = partition(cones, polygonLengths(orders), 8);
  } else if (doubled) {
    // The other end is the neck. Two crowns share the neck of the first.
    const plain = rims.findIndex((rim) => !rim.length);
    const neck = cones[0] ?? cut(cross ? 'x0' : plain < 0 ? '' : 'm' + plain);
    rims.forEach((rim) => collar(rim, neck));
    plan.root = parts.findIndex(([, twin]) => twin.side === 't');
  } else if (units === 2 && !handles) {
    plan.tube = true;
  } else {
    const waists = range(handles).map((i) => cut('o' + i, 2));
    const necks = rims.map((rim, i) => cut(rim.length ? '' : 'm' + i));
    const caps = range(cross).map((i) => cut('x' + i));
    const ports = waists.map((waist) => [sideOf(waist, 'm'), sideOf(waist, 'p', 'round')]);
    // Of only two units, the last handle joins the other directly.
    const links = ports.flatMap((pair, i) =>
      units === 2 && i === handles - 1 ? pair : joiner(pair, () => cut('', 3.6))(),
    );
    plan.root = partition([...links, ...cones, ...necks, ...caps], () => 3.6, 5, Math.floor);
    plan.central = handles && funnels && !cones.length && !corners.length && units <= 5;
    rims.forEach((rim, i) => collar(rim, necks[i]));
    const along = rims.map((rim, i) => (rim.length ? rim : [necks[i]]));
    plan.features = [...alone([...cones, ...ports.flat()]), ...along, ...alone(caps)];
  }
  plan.features ??= alone([...cones, ...rims.flat(), ...cuts.filter((q) => q.name)]);
  return plan;
}
