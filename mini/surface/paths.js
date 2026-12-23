import { PERIOD } from '../clock.js';
import { TAU, apply, azimuth, compose, dot, horo, inv, mul, rotation, sum, times } from '../math.js';
import { describeIso } from '../motions.js';
import { fixes, numbered, pointOf } from '../names.js';

// A dial angle is measured in the viewer's frame, after any pan or turn.
export const bearing = ({ G, scale }, degrees) => ({
  bearing: degrees,
  motion: (seconds) => G.lift(G.polar((4 * scale * seconds) / PERIOD, (degrees * TAU) / 360)),
});

// Stand on the axis nearest the center of the tile, looking along it. Every
// parallel to the axis of a flat slide is another axis.
function axisFrame({ G, center }, { matrix, what: { type, axis, flip } }) {
  if (type === 'mirror') return G.frame(G.mix(center, apply(matrix, center), 0.5), center, -TAU / 4);
  const toward = [axis[0], axis[1], G.sgn * axis[2]];
  const foot = G.sgn || flip ? G.norm(sum(center, times(-dot(axis, center), toward))) : center;
  return G.frame(foot, apply(matrix, foot));
}

// A named path turns, slides or follows a horocycle in a frame of its own.
// The same frame recenters the camera, even after the user pans.
export function paths(scene) {
  const { kind, sig, G, generators, local, places, scale, walls, world } = scene;
  const list = [];
  function add(id, name, frame, step, distance, generator, place) {
    const back = inv(frame);
    const motion = (seconds) => compose(frame, step((distance * seconds) / PERIOD), back);
    list.push({ id, name, frame, center: apply(frame, G.origin), motion, generator, place });
  }

  // An axis can be approached from either pole. Measure a complete generator
  // step in this frame so its direction matches the solver.
  const measure = (frame, { matrix }) => compose(inv(frame), matrix, frame);
  for (const place of places) {
    const { kind: type, order, frame } = place;
    if (type !== 'cone' && type !== 'corner') continue;
    // The generator of a place may turn about another copy of it.
    const own = generators[place.generator],
      step = own && fixes(own, pointOf(frame, order)) && measure(frame, own),
      generator = step ? place.generator : undefined;
    if (order === Infinity) add('horo', 'Horocycle', frame, horo, step ? step[2] : 1, generator, place);
    else {
      const angle = step ? azimuth([step[0], step[3]]) : TAU / order;
      add('orbit.' + order, 'Orbit ' + order, frame, rotation, angle, generator, place);
    }
  }
  generators.forEach((g, i) => {
    if (list.some((p) => p.generator === i)) return;
    const { type, center, angle, axis, length, at } = g.what;
    if (center) add('turn', 'Turn ' + g.name, G.lift(center), rotation, angle, i);
    else if (at) {
      const frame = mul(world, rotation(azimuth(apply(local, at)) + TAU / 4));
      add('horo', 'Horocycle ' + g.name, frame, horo, measure(frame, g)[2], i);
    } else {
      const id = type === 'slide' && sig.includes('o') ? 'handle' : type,
        name = id[0].toUpperCase() + id.slice(1) + ' ' + g.name;
      const { from, to } = walls[g.wall];
      const span = from && to ? G.dist(from, to) : scale;
      add(id, name, axisFrame(scene, g), G.slide, length ?? 2 * Math.min(span, 4 * scale), i);
    }
  });
  // The product of a hyperbolic triangle's three mirrors is a glide.
  if (kind === 'H' && generators.length === 3 && generators.every((g) => g.what.type === 'mirror')) {
    const matrix = compose(...generators.map((g) => g.matrix)),
      what = describeIso(G, matrix);
    add('glide', 'Glide', axisFrame(scene, { matrix, what }), G.slide, 2 * what.length);
  }
  add('spin', 'Spin', world, rotation, TAU);
  // Address repeated features by their index within their own family.
  return numbered(list, 'id', (path, i) => ({
    ...path,
    id: path.id + '.' + i,
    name: /^(orbit|horo)/.test(path.id) ? path.name + ' #' + (i + 1) : path.name,
  }));
}
