// The ways for the dial of Play. They lead from a center in the middle of the view to the next ones of its
// kind, so that Play goes from flower to flower. See lapse in course.js for how long that takes.
import { PERIOD } from '../clock.js';
import { apply, azimuth, bearingOf, degrees, mul, placeOf, times } from '../math.js';

const centersOf = ({ places }) => places.filter((p) => p.order < Infinity);
// The nearest of some, or the first of those that are equally near.
const nearest = (list, far) => list.reduce((a, b) => (far(b) < far(a) - 1e-6 ? b : a), list[0]);

// Of all copies of a center the next ones have no other nearer to the half of the way there, and are at most four
// times as far as the nearest. To the opposite point of a sphere every way leads.
const known = new WeakMap();
function nextTo(G, here, all) {
  if (known.has(here)) return known.get(here);
  const kin = all.filter((p) => p !== here);
  const most = Math.min(...kin.map((p) => 2 * G.dist(here, p)), G.curvature > 0 ? 1.57 : Infinity);
  const next = kin.filter((p) => {
    const half = G.mix(here, p, 0.5);
    const far = G.dist(half, p);
    return far < most && kin.every((q) => G.dist(half, q) > far - 1e-6);
  });
  known.set(here, next);
  return next;
}

// Those of one kind of center, from the one that is nearest to the middle. Each has the angle at which the picture
// goes, and is a path that begins there. Also tell how far aside of its line the view stands.
export function waysOf({ G }, { matrix }, place) {
  const eye = placeOf(matrix);
  const here = nearest(place.copies(), (p) => G.dist(eye, p));
  const frame = mul(G.translate(eye, here), matrix);
  const [x, y] = apply(G.inverse(frame), eye);
  return nextTo(G, here, place.copies()).map((p) => {
    const there = apply(G.inverse(frame), p);
    const angle = azimuth(there);
    const motion = (seconds) => G.slide((G.dist(here, p) * seconds) / PERIOD, angle);
    const aside = Math.abs(x * Math.sin(angle) - y * Math.cos(angle));
    return { angle: degrees(bearingOf(times(-1, there)) + 1e-6), frame, motion, place, aside };
  });
}

// The dial is about the center that is nearest to the middle. While Play goes on it stays with the one where the
// view was sent, or that the path is about, or with the highest.
export function dialOf({ scene, place, path, playing }, pose) {
  const all = centersOf(scene);
  const chosen = playing && [place, path.place].find((p) => all.includes(p));
  const eye = placeOf(pose.matrix);
  const far = ({ copies }) => Math.min(...copies().map((p) => scene.G.dist(eye, p)));
  const center = chosen || nearest(all, playing ? (p) => -p.order : far);
  return center ? waysOf(scene, pose, center) : [];
}
// A link tells a way by its angle alone. It is that of any center, and the view stands on its line.
export function wayAt({ scene, path: { bearing } }, pose) {
  const centers = bearing == null ? [] : centersOf(scene);
  const all = centers.flatMap((place) => waysOf(scene, pose, place));
  return all.find(({ angle, aside }) => angle === bearing && aside < 1e-3);
}
