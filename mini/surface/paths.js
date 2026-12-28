// The ways that Play can follow on a surface. Each turns, slides or runs along a
// horocycle in a frame of its own, and its motion is told there. The same frame recenters
// the camera, even after the user pans.
import { PERIOD } from '../clock.js';
import { TAU, azimuth, compose, horo, rotation } from '../math.js';
import { axisFrame, describeIso } from '../motions.js';
import { motionName, motionTitle, numbered } from '../names.js';

export function pathsOf(scene) {
  const { kind, sig, figure, G, center, generators, opening, places, radius, walls, world } = scene;
  // A strip only goes along, and a rosette round. The picture goes to the left, and the view against it.
  const go = { strip: G.slide, rosette: (x) => rotation(-x) }[figure];
  if (go)
    return ['Left', 'Right'].map((name, i) => {
      const motion = (seconds) => go(((i ? -2 : 2) * seconds) / PERIOD);
      return { id: i ? 'cw' : 'ccw', name, frame: opening, bearing: 180 * i, motion };
    });
  const list = [];
  // A path goes so far in one period of the clock.
  function add(id, name, frame, step, distance, generator, place) {
    const motion = (seconds) => step((distance * seconds) / PERIOD);
    list.push({ id, name, frame, motion, generator, place });
  }

  // An axis can be approached from either pole. Measure a complete generator
  // step in this frame so its direction matches the generator.
  const measure = (frame, { matrix }) => compose(G.inverse(frame), matrix, frame);
  for (const place of places) {
    const { order, frame } = place;
    if (!order) continue;
    const own = generators[place.generator];
    const step = own && measure(frame, own);
    const generator = own && place.generator;
    if (order === Infinity)
      add('horo', motionName('limit').label, frame, horo, step ? step[2] : 1, generator, place);
    else {
      const angle = step ? azimuth([step[0], step[3]]) : TAU / order;
      const name = motionTitle({ type: 'turn', center: place, order });
      add('orbit.' + order, name, frame, rotation, angle, generator, place);
    }
  }
  generators.forEach((g, i) => {
    if (list.some((p) => p.generator === i)) return;
    const { type, angle, length, at } = g.what;
    const name = motionName(type).label + ' ' + g.name;
    if (g.what.center) add('turn', name, G.lift(g.what.center), rotation, angle, i);
    else if (at) {
      const frame = G.frame(center, at, TAU / 4);
      add('horo', name, frame, horo, measure(frame, g)[2], i);
    } else {
      const id = type === 'slide' && sig.includes('o') ? 'handle' : type;
      // Go twice the length of a mirror. One that runs up a cusp has none.
      const { from, to } = walls[g.wall];
      const span = from?.ideal || to?.ideal ? 2 * radius : from && to ? G.dist(from, to) : radius;
      add(id, name, axisFrame(scene, g), G.slide, length ?? 2 * Math.min(span, 4 * radius), i);
    }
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
