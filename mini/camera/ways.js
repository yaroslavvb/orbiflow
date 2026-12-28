// The ways for the dial of Play. They lead from the center that is nearest to the middle of the view to the
// next ones of its kind. At pace 1 each takes a period, so that a flower which blooms in the middle hands over
// to one that blooms there too.
import { PERIOD } from '../clock.js';
import { apply, azimuth, bearingOf, degrees, mul, placeOf } from '../math.js';

// The next ones are those with no other nearer to the half of the way there. To the opposite point of a sphere
// all ways lead.
function nextTo({ G, centers }, here) {
  const kin = centers().filter((c) => c.place === here.place && c !== here);
  return kin.filter(({ p }) => {
    const half = G.mix(here.p, p, 0.5);
    const far = G.dist(half, p);
    return !(G.curvature > 0 && far > 1.57) && kin.every((c) => G.dist(half, c.p) > far - 1e-6);
  });
}

// Each has an angle on the screen, and is a path that begins at that center. While Play goes on it is one of the
// same kind as before.
export function waysOf({ scene, path, playing }, { matrix }) {
  const { G } = scene;
  const eye = placeOf(matrix);
  const centers = scene.centers().filter((c) => !playing || c.place === (path.place ?? c.place));
  if (!centers.length) return [];
  const off = ({ p }) => G.dist(eye, p);
  const here = centers.reduce((a, b) => (off(b) < off(a) - 1e-6 ? b : a));
  const frame = mul(G.translate(eye, here.p), matrix);
  here.next ??= nextTo(scene, here);
  return here.next.map(({ p }) => {
    const there = apply(G.inverse(frame), p);
    const motion = (seconds) => G.slide((G.dist(here.p, p) * seconds) / PERIOD, azimuth(there));
    return { angle: degrees(bearingOf(there)), frame, motion, place: here.place };
  });
}
