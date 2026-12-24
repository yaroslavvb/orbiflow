// The state of the viewer holds every choice as the thing itself, a print, a chart, a
// path or a place, out of the lists that the surface offers. A patch names them by
// id. update makes the next state of it, or fails and leaves this one alone.
import { charts, tune } from '../charts.js';
import { PERIOD, roundRate } from '../clock.js';
import { TAU, apply, clamp } from '../math.js';
import { prints } from '../prints.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';

const find = (list, id) => list.find((item) => item.id === id);

// A new surface brings its own choices. Any path or place chosen on the
// last one is forgotten.
const offers = (scene) => ({
  scene,
  dir: null,
  placeId: null,
  charts: charts.filter((c) => c.kind === scene.kind && [undefined, scene.opposite].includes(c.opposite)),
  prints: prints.map((p) => (p.nameFor ? { ...p, name: p.nameFor(scene) } : p)),
});

// A dial angle is measured in the viewer's frame, after any pan or turn. Go that way as fast
// as along the path that Play takes unasked, where that one leads anywhere.
function bearing(scene, degrees) {
  const { G, radius } = scene;
  const [start, end] = [0, 1e-3].map((t) => apply(pathOf({ scene }).motion(t), G.origin));
  const speed = 1e3 * G.dist(start, end) || (4 * radius) / PERIOD;
  return { bearing: degrees, motion: (seconds) => G.slide(speed * seconds, (degrees * TAU) / 360) };
}
// A mirror triangle opens on a corner. Its glide moves through the pattern
// even when the first orbit would just turn about the center.
function pathOf({ scene, dir }) {
  const { paths } = scene;
  if (dir == null) return find(paths, 'glide') ?? paths[0];
  return find(paths, dir) ?? (/^\d{1,3}$/.test(dir) && dir < 360 ? bearing(scene, +dir) : null);
}

// What an assignment does at each wall, whichever generators describe it.
const effect = ({ n, m, shifts }) => String([n, m, shifts]);

export function update(old, patch) {
  // Where the camera is to stand is no part of the state.
  const { sig, tc, chartParam, print, chart, pose, zoom, pan, v, ...settings } = {
    print: old.print?.id,
    chart: old.chart?.id,
    ...patch,
  };
  const fresh = sig != null && offers(surface(sig));
  const next = { ...old, ...fresh, ...settings, preview: -1 };
  next.dir ||= null;
  next.rate = roundRate(next.rate);
  next.shutter = clamp(+next.shutter, 0, 100);
  next.path = pathOf(next);
  next.place = find(next.scene.places, next.placeId);
  // The two discs that hold a ball stand in for each other.
  const twin = { projdisc: 'lambert', lambert: 'projdisc' }[chart];
  next.chart =
    find(next.charts, chart) ?? find(next.charts, twin) ?? (fresh && !patch.chart && next.charts[0]);
  next.print = find(next.prints, print);
  if (!next.path) throw Error('No such trajectory on this surface.');
  if (!next.chart) throw Error('View unavailable on this geometry.');
  if (!next.print) throw Error('Unknown pattern.');
  // Only a deliberate setting of a chart follows the user to the next surface.
  const { id } = next.chart;
  next.chart = tune(next.chart, next.scene, chartParam ?? next.tuned?.[id]);
  next.tuned = { ...next.tuned, [id]: next.chart.setting?.chosen };
  if (fresh || tc != null) next.tc = assign(next.scene, tc ?? '');
  // Another generating set can say the same at every wall. The camera and the
  // fluid start again with a new list of shifts, so keep the old one.
  if (!fresh && effect(next.tc) === effect(old.tc)) next.tc.shifts = old.tc.shifts;
  return next;
}
