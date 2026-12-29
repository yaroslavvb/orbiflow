// The ways that Play can follow on a surface. Each turns, slides or runs along a
// horocycle in a frame of its own, and its motion is told there. The same frame recenters
// the camera, even after the user pans. A path has
//   id         for links
//   name       that of its place or its generator
//   what       kind of motion it is, as motions.js tells it
//   frame      where it begins. A view that stands there looks along it
//   motion     (seconds) => how far it goes in its frame, and unasked, the same when nobody chose it
//   place      the one that it goes round
//   generator  the number of the one that it follows
// One that an angle tells has a motion and, in place of a frame, its `bearing`: where it takes the picture on the screen,
// however the view stands. A strip has both. One that leads from a center to the next has the `angle` of its dot on the
// dial, see play/ways.js. The line of a plane that nobody chose is marked `toLeft`, for it takes the picture there.
import { PERIOD } from '../clock.js';
import { ORIGIN, TAU, apply, compose, horo, leastBy, rotation, velocityOf } from '../math.js';
import { axisFrame, describeIso, keeps } from '../motions.js';
import { motionName, numbered, plain } from '../names.js';

// A mirror goes from the highest corner on it to the next one of that kind, as the ways of the dial do. A rim without
// a corner goes once round, from its jet to the next, and on a ball round the whole of that, as Spin does. The frame
// stands on it and looks along. Up a cusp there may be no two of a kind. Then go twice the length of the wall, or as
// far as the cell is wide.
function lapOf({ G, places, radius, walls }, mirror, frame) {
  const centers = places.filter((p) => (p.order ?? 0) < Infinity && keeps(mirror, p));
  const highest = leastBy(centers, (p) => -(p.order ?? 0));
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
    return ['Left', 'Right'].map((word, i) => {
      const motion = (seconds) => go(((i ? -2 : 2) * seconds) / PERIOD);
      const bearing = figure === 'strip' ? [180, 0][i] : undefined; // for it always lies level
      return { id: i ? 'cw' : 'ccw', name: plain(word), frame: opening, bearing, motion };
    });
  const list = [];
  // `along` leads so many periods of the clock along a path. Unasked the view goes that way. Who chooses it has the
  // picture go along, or turn counterclockwise, but not on a bent mirror or glide, and not round a cusp or a funnel.
  // All this is as in the full app.
  function add(id, frame, along, more) {
    const unasked = (seconds) => along(seconds / PERIOD);
    const other = kind !== 'E' && (/mirror|glide|horo/.test(id) || (id === 'slide' && sig.includes('f')));
    const motion = other ? unasked : (seconds) => unasked(-seconds);
    list.push({ id, frame, motion, unasked, ...more });
  }

  // Round every cone, corner and cusp. How far round a cusp, its generator tells.
  for (const place of places) {
    const { name, order, frame, generator } = place;
    if (!order) continue;
    const cusp = order === Infinity;
    const more = { name, what: { type: cusp ? 'limit' : 'turn', order }, place, generator };
    const own = generators[generator];
    const far = own ? Math.abs(compose(G.inverse(frame), own.matrix, frame)[2]) : 1;
    if (cusp) add('horo', frame, (n) => horo(n * far), more);
    else add('orbit.' + order, frame, (n) => rotation((n * TAU) / order), more);
  }
  // Then the other generators. A turn has its cone by now, and a limit its cusp.
  generators.forEach((g, generator) => {
    const { name, what } = g;
    const { type, center, angle, length } = what;
    if (['turn', 'limit'].includes(type)) return;
    const more = { name, what, generator };
    if (center) return add('turn', G.lift(center), (n) => rotation(n * angle), more); // that of a rotoreflection
    const id = type === 'slide' && sig.includes('o') ? 'handle' : type;
    const frame = axisFrame(scene, g);
    let lap; // told when somebody goes that way
    add(id, frame, (n) => G.slide(n * (lap ??= length ?? lapOf(scene, g, frame))), more);
  });
  // The product of a hyperbolic triangle's three mirrors is a glide.
  if (kind === 'H' && generators.length === 3 && generators.every((g) => g.what.type === 'mirror')) {
    const matrix = compose(...generators.map((g) => g.matrix));
    const what = describeIso(G, matrix);
    const more = { name: motionName('glide'), what };
    add('glide', axisFrame(scene, { matrix, what }), (n) => G.slide(2 * n * what.length), more);
  }
  add('spin', world, (n) => rotation(n * TAU), { name: plain('Spin') });
  // Paths that share an id get a number after it.
  return numbered(list, 'id', (path, i) => ({ ...path, id: path.id + '.' + i }));
}

// The full app says `mirror` where there are some, and means the first.
const named = ({ paths }, id) => paths.find((path) => path.id === id || path.id === id + '.0');
// The first path of a surface is its glide, if it has one. In a mirror triangle any other would just turn about the center.
function first(scene) {
  const path = named(scene, 'glide') ?? scene.paths[0];
  return { ...path, motion: path.unasked ?? path.motion };
}
// An angle tells where the picture goes, as in the full app, and the view goes against it. It is measured in the
// viewer's frame, after any pan or turn. Go as fast as along the first path, where that leads anywhere.
function bearing(scene, degrees) {
  const { G, radius } = scene;
  const [x, y] = velocityOf(first(scene).motion);
  const speed = Math.hypot(x, y) || (4 * radius) / PERIOD;
  return { bearing: degrees, motion: (seconds) => G.slide(-speed * seconds, (degrees * TAU) / 360) };
}
// The path that a direction tells, by its name or by an angle. Without one a plane slides along the shortest slide of
// its lattice, as in the full app, and the ball over it rolls so. That line turns with the plane. The other surfaces go
// along their first path.
export function pathFor(scene, dir) {
  const { paths, figure, shortest, opening } = scene;
  if (dir == null && (shortest == null || figure)) return first(scene);
  if (dir == null) return { frame: opening, motion: bearing(scene, shortest).motion, toLeft: true };
  // A strip or a rosette has two ways. The full app also says them in degrees, or by a motion to the right.
  if (figure) return named(scene, dir) ?? paths[Math.cos((dir * TAU) / 360) < 0 ? 0 : 1];
  return named(scene, dir) ?? (/^\d{1,3}$/.test(dir) && dir < 360 ? bearing(scene, +dir) : null);
}
