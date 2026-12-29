// The ways that Play can follow on a surface. Each turns, slides or runs along a
// horocycle in a frame of its own, and its motion is told there. The same frame recenters
// the camera, even after the user pans.
import { PERIOD } from '../clock.js';
import { ORIGIN, TAU, apply, azimuth, compose, horo, rotation } from '../math.js';
import { axisFrame, describeIso, keeps } from '../motions.js';
import { motionName, motionTitle, numbered } from '../names.js';

// A mirror goes from the highest corner on it to the next one of that kind, as the ways of the dial do. The frame
// stands on it and looks along. Without two such corners go twice the length of its wall, which up a cusp has none.
function lapOf({ G, places, radius, walls }, mirror, frame) {
  const corners = places.filter((p) => p.order < Infinity && keeps(mirror, p));
  const highest = corners.toSorted((a, b) => b.order - a.order)[0];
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
  // A path goes so far in one period of the clock.
  function add(id, name, frame, step, distance, generator, place) {
    const motion = (seconds) => step((distance * seconds) / PERIOD);
    list.push({ id, name, frame, motion, generator, place });
  }

  // Round every cone, corner and cusp. An axis can be approached from either pole. Measure a complete
  // step of its generator in this frame, so that the direction matches.
  for (const place of places) {
    const { order, frame, generator } = place;
    if (!order) continue;
    const own = generators[generator];
    const step = own && compose(G.inverse(frame), own.matrix, frame);
    if (order === Infinity)
      add('horo', motionName('limit').label, frame, horo, step ? step[2] : 1, generator, place);
    else {
      const angle = step ? azimuth([step[0], step[3]]) : TAU / order;
      const name = motionTitle({ type: 'turn', center: place, order });
      add('orbit.' + order, name, frame, rotation, angle, generator, place);
    }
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
