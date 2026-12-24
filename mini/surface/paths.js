// The ways that Play can follow on a surface. Each turns, slides or runs along a
// horocycle in a frame of its own, and its motion is told there. The same frame recenters
// the camera, even after the user pans.
import { PERIOD } from '../clock.js';
import { TAU, apply, azimuth, compose, dot, horo, inv, rotation, sum, times } from '../math.js';
import { describeIso, fixes } from '../motions.js';
import { motionName, motionTitle, numbered } from '../names.js';
import { pointOf } from './places.js';

// Stand on the axis where it is nearest to the center of the cell, and look along it.
// Every parallel to the axis of a flat slide is another axis.
export function axisFrame({ G, center }, { matrix, what: { type, axis, flip } }) {
  if (type === 'mirror') return G.frame(G.mix(center, apply(matrix, center), 0.5), center, -TAU / 4);
  const across = times(-dot(axis, center), G.dual(axis));
  const foot = G.curvature || flip ? G.norm(sum(center, across)) : center;
  return G.frame(foot, apply(matrix, foot));
}

export function pathsOf(scene) {
  const { kind, sig, G, generators, places, radius, walls, world } = scene;
  const list = [];
  // A path goes so far in one period of the clock.
  function add(id, name, frame, step, distance, generator, place) {
    const motion = (seconds) => step((distance * seconds) / PERIOD);
    list.push({ id, name, frame, center: apply(frame, G.origin), motion, generator, place });
  }

  // An axis can be approached from either pole. Measure a complete generator
  // step in this frame so its direction matches the generator.
  const measure = (frame, { matrix }) => compose(inv(frame), matrix, frame);
  for (const place of places) {
    const { kind: type, order, frame } = place;
    if (type !== 'cone' && type !== 'corner') continue;
    // The generator of a place may turn about another copy of it.
    const own = generators[place.generator];
    const step = own && fixes(own.matrix, pointOf(frame, order)) && measure(frame, own);
    const generator = step ? place.generator : undefined;
    if (order === Infinity) add('horo', motionName('limit').label, frame, horo, step ? step[2] : 1, generator, place);
    else {
      const angle = step ? azimuth([step[0], step[3]]) : TAU / order;
      const name = motionTitle({ type: 'turn', center: place, order });
      add('orbit.' + order, name, frame, rotation, angle, generator, place);
    }
  }
  generators.forEach((g, i) => {
    if (list.some((p) => p.generator === i)) return;
    const { type, center, angle, length, at } = g.what;
    const name = motionName(type).label + ' ' + g.name;
    if (center) add('turn', name, G.lift(center), rotation, angle, i);
    else if (at) {
      const frame = G.frame(scene.center, at, TAU / 4);
      add('horo', name, frame, horo, measure(frame, g)[2], i);
    } else {
      const id = type === 'slide' && sig.includes('o') ? 'handle' : type;
      // Go twice the length of a mirror. One that runs up a cusp has none. Go along it
      // as fast as along a bearing.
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
