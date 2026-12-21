import { describeIso } from './solver/presentation.js';
import { TC_PERIOD } from './navigation/config.js';
import { apply, axisFrame, compose, handedness, horo, inv, mul, rebase, rotation } from './geometry.js';

// All paths are one of three motions in a local frame. The same frame
// recentres the camera and defines the motion, even after the user pans.
const tau = 2 * Math.PI;
function path(id, name, frame, step, distance, generator) {
  const back = inv(frame);
  const center = [frame[2], frame[5], frame[8]];
  const motion = (seconds) => compose(frame, step((distance * seconds) / TC_PERIOD), back);
  return { id, name, frame, center, motion, generator };
}

export function bearing({ world, G, scale }, degrees) {
  // Dial angles are measured in the viewer's frame, after any pan or turn.
  const way = path(
    String(degrees),
    degrees + '°',
    world,
    (d) => G.translate(G.origin, G.polar(d, (degrees * tau) / 360)),
    4 * scale,
  );
  return { ...way, bearing: degrees };
}

export function paths(scene) {
  const { G, features, generators, world, walls, scale } = scene;
  const slide = (d) => G.translate(G.origin, G.polar(d, 0));
  const list = [];
  const add = (...args) => list.push(path(...args));
  // Place each cone/corner in the home tile. Flipping the heading rather
  // than the normal keeps a cusp on the right of its horocycle.
  for (const { kind, order, D, fi, sub } of features) {
    const cusp = kind === 'cusp' || kind === 'ideal-corner';
    if (!cusp && kind !== 'cone' && kind !== 'corner') continue;
    const { matrix } = rebase(scene, null, { matrix: D });
    const frame = handedness(scene.kind, matrix) < 0 ? mul(matrix, [-1, 0, 0, 0, 1, 0, 0, 0, 1]) : matrix;
    const p = apply(frame, cusp ? [0, -1, 1] : G.origin);
    const index = generators.findIndex(
      (g) =>
        g.what.type === (cusp ? 'limit' : 'turn') &&
        apply(g.matrix, p).every((x, i) => Math.abs(x - p[i]) < 1e-5),
    );
    // An axis can be approached from either pole. Measure a complete
    // generator step in this frame so its direction matches the solver.
    const g = generators[index],
      generator = g ? index : undefined;
    const local = g && compose(inv(frame), g.matrix, frame);
    if (cusp) add('horo', 'Horocycle', frame, horo, local ? local[2] : 1, generator);
    else
      add(
        'orbit.' + order,
        'Orbit ' + order,
        frame,
        rotation,
        local ? Math.atan2(local[3], local[0]) : tau / order,
        generator,
      );
    list.at(-1).place = scene.namer.places.find((p) => (sub == null ? p.f === fi : p.k === sub));
  }
  generators.forEach((g, i) => {
    if (list.some((p) => p.generator === i)) return;
    const { type, centre, length, at } = g.what;
    if (centre) {
      add('turn', 'Turn ' + g.name, G.translate(G.origin, centre), rotation, g.what.angle, i);
    } else if (type === 'limit') {
      const [x, y, z] = apply(scene.local, at);
      const frame = mul(world, rotation(Math.atan2(x / z, -y / z)));
      add('horo', 'Horocycle ' + g.name, frame, horo, compose(inv(frame), g.matrix, frame)[2], i);
    } else if (g.what.axis) {
      const id = type === 'slide' && scene.sig.includes('o') ? 'handle' : type;
      const label = id[0].toUpperCase() + id.slice(1) + ' ' + g.name;
      const { from, to } = walls[g.wall];
      const span = from && to ? G.dist(from, to) : scale;
      add(id, label, axisFrame(scene, g), slide, length || 2 * Math.min(span, 4 * scale), i);
    }
  });
  // Address repeated features by their index within their own family.
  for (const id of new Set(list.map((p) => p.id))) {
    const group = list.filter((p) => p.id === id);
    if (group.length > 1)
      group.forEach((p, i) => {
        p.id += '.' + i;
        if (id.startsWith('orbit.') || id === 'horo') p.name += ' #' + (i + 1);
      });
  }
  // The product of a hyperbolic triangle's three mirrors is a glide.
  if (scene.kind === 'H' && generators.length === 3 && generators.every((g) => g.what.type === 'mirror')) {
    const matrix = compose(...generators.map((g) => g.matrix));
    const what = describeIso('H', matrix);
    if (what.type === 'glide')
      add('glide', 'Glide', axisFrame(scene, { matrix, what }), slide, 2 * what.length);
  }
  add('spin', 'Spin', world, rotation, tau);
  list.push(bearing(scene, 0), bearing(scene, 90));
  return list;
}
