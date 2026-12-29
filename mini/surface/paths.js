// The ways that Play can follow on a surface. Each turns, slides or runs along a
// horocycle in a frame of its own, and its motion is told there. The same frame recenters
// the camera, even after the user pans.
import { PERIOD } from '../clock.js';
import { ORIGIN, TAU, apply, compose, horo, rotation } from '../math.js';
import { axisFrame, describeIso, keeps } from '../motions.js';
import { motionName, motionTitle, numbered } from '../names.js';

// A mirror goes from the highest corner on it to the next one of that kind, as the ways of the dial do. A rim without
// a corner goes once round, from its jet to the next, and on a ball round the whole of that, as Spin does. The frame
// stands on it and looks along. Up a cusp there may be no two of a kind. Then go twice the length of the wall, or as
// far as the cell is wide.
function lapOf({ G, places, radius, walls }, mirror, frame) {
  const centers = places.filter((p) => (p.order ?? 0) < Infinity && keeps(mirror, p));
  const highest = centers.toSorted((a, b) => (b.order ?? 0) - (a.order ?? 0))[0];
  if (G.curvature > 0 && !highest?.order) return TAU;
  const seen = (highest?.copies() ?? []).map((p) => apply(G.inverse(frame), p));
  const on = seen.filter(([, y, z]) => Math.abs(y) < 1e-5 * Math.max(1, z));
  const at = on.map((p) => Math.sign(p[0]) * G.dist(ORIGIN, p));
  if (G.curvature > 0) at.push(...at.flatMap((x) => [x - TAU, x + TAU])); // it comes round
  const lap = Math.min(...at.filter((x) => x > 1e-6)) - Math.max(...at.filter((x) => x <= 1e-6));
  if (lap < Infinity) return lap;
  const { from, to } = walls[mirror.wall];
  return 2 * (from?.ideal || to?.ideal ? 2 * radius : from && to ? G.dist(from, to) : radius);
}

export function pathsOf(scene) {
  const { kind, sig, figure, G, generators, opening, places, world } = scene;
  // A strip only goes along, and a rosette round. The picture goes to the left, and the view against it.
  const go = { strip: G.slide, rosette: (x) => rotation(-x) }[figure];
  if (go)
    return ['Left', 'Right'].map((name, i) => {
      const motion = (seconds) => go(((i ? -2 : 2) * seconds) / PERIOD);
      return { id: i ? 'cw' : 'ccw', name, frame: opening, motion };
    });
  const list = [];
  // A path goes so far in one period of the clock. Unasked the view goes along it. Who chooses it has the picture go
  // along, or turn counterclockwise, but not on a bent mirror or glide, and not round a cusp or a funnel. All this is
  // as in the full app.
  function add(id, name, frame, step, distance, generator, place) {
    const unasked = (seconds) => step((distance * seconds) / PERIOD);
    const other = kind !== 'E' && (/mirror|glide|horo/.test(id) || (id === 'slide' && sig.includes('f')));
    const motion = other ? unasked : (seconds) => unasked(-seconds);
    list.push({ id, name, frame, motion, unasked, generator, place });
  }

  // Round every cone, corner and cusp. How far round a cusp, its generator tells.
  for (const place of places) {
    const { order, frame, generator } = place;
    if (!order) continue;
    const own = generators[generator];
    const far = own ? Math.abs(compose(G.inverse(frame), own.matrix, frame)[2]) : 1;
    const name = motionTitle({ type: 'turn', center: place, order });
    if (order === Infinity) add('horo', motionName('limit').label, frame, horo, far, generator, place);
    else add('orbit.' + order, name, frame, rotation, TAU / order, generator, place);
  }
  // Then the other generators. A turn has its cone by now, and a limit its cusp.
  generators.forEach((g, i) => {
    const { type, center, angle, length } = g.what;
    if (['turn', 'limit'].includes(type)) return;
    const name = motionName(type).label + ' ' + g.name;
    if (center) return add('turn', name, G.lift(center), rotation, angle, i); // that of a rotoreflection
    const id = type === 'slide' && sig.includes('o') ? 'handle' : type;
    const frame = axisFrame(scene, g);
    let lap; // told when somebody goes that way
    add(id, name, frame, (part) => G.slide(part * (lap ??= length ?? lapOf(scene, g, frame))), 1, i);
  });
  // The product of a hyperbolic triangle's three mirrors is a glide.
  if (kind === 'H' && generators.length === 3 && generators.every((g) => g.what.type === 'mirror')) {
    const matrix = compose(...generators.map((g) => g.matrix));
    const what = describeIso(G, matrix);
    add('glide', motionName('glide').label, axisFrame(scene, { matrix, what }), G.slide, 2 * what.length);
  }
  add('spin', 'Spin', world, rotation, TAU);
  // Paths that share an id get a number after it.
  return numbered(list, 'id', (path, i) => ({
    ...path,
    id: path.id + '.' + i,
    name: /^(orbit|horo)/.test(path.id) ? path.name + ' #' + (i + 1) : path.name,
  }));
}
