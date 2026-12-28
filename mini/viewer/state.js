// The state of the viewer holds every choice as the thing itself, a print, a chart, a
// path or a place, out of the lists that the surface offers. A patch names them by
// id. update makes the next state of it, or fails and leaves this one alone.
import { charts, tune } from '../charts.js';
import { PERIOD, roundRate } from '../clock.js';
import { identity } from '../copies.js';
import { fold } from '../fold.js';
import { ORIGIN, TAU, mul, placeOf, range } from '../math.js';
import { prints } from '../prints.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';

const find = (list, id) => list.find((item) => item.id === id);

// A new surface brings its own choices. Any path or place chosen on the
// last one is forgotten.
function offers(scene) {
  const kind = scene.figure ?? scene.kind;
  const own = charts.filter((c) => c.kind === kind && [undefined, scene.opposite].includes(c.opposite));
  return { scene, dir: null, placeId: null, charts: own };
}

// A ring holds about eight periods of a strip, so many that the inks and the clock meet too.
function periodsOf(scene, tc) {
  const next = { matrix: mul(scene.G.slide(2), scene.world), copy: identity };
  const [shift, delay, way] = fold(scene, tc, next).copy;
  const whole = (x) => Math.abs(x - Math.round(x)) < 1e-6;
  const n = range(100).find((n) => n && whole(n * shift) && whole(way > 0 ? n * delay : n / 2));
  return n * Math.max(1, Math.round(8 / n));
}

// A dial angle is measured in the viewer's frame, after any pan or turn. Go that way as fast
// as along the path that Play takes unasked, where that one leads anywhere.
function bearing(scene, degrees) {
  const { G, radius } = scene;
  const speed = 1e3 * G.dist(ORIGIN, placeOf(pathOf({ scene }).motion(1e-3))) || (4 * radius) / PERIOD;
  return { bearing: degrees, motion: (seconds) => G.slide(speed * seconds, (degrees * TAU) / 360) };
}
// A mirror triangle opens on a corner. Its glide moves through the pattern
// even when the first orbit would just turn about the center.
function pathOf({ scene, dir }) {
  const { paths } = scene;
  if (dir == null) return find(paths, 'glide') ?? paths[0];
  // A strip or a rosette has two ways. The full app also says them in degrees, or by a motion to the right.
  if (scene.figure) return find(paths, dir) ?? paths[Math.cos((dir * TAU) / 360) < 0 ? 0 : 1];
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
  next.shutter = next.shutter >= 0 && next.shutter <= 100 ? +next.shutter : 100;
  next.path = patch.path ?? (fresh || 'dir' in patch ? pathOf(next) : old.path);
  next.place = find(next.scene.places, next.placeId);
  // The two discs that hold a ball stand in for each other. The full app calls a strip a plane.
  const twin = { projdisc: 'lambert', lambert: 'projdisc', plane: 'strip' }[chart];
  next.chart = find(next.charts, chart) ?? find(next.charts, twin) ?? (!patch.chart && next.charts[0]);
  next.print = find(prints, print);
  if (!next.path) throw Error('No such trajectory on this surface.');
  if (next.dir) next.dir = next.path.id ?? next.dir;
  if (!next.chart) throw Error('View unavailable on this geometry.');
  if (!next.print) throw Error('Unknown pattern.');
  if (fresh || tc != null) next.tc = assign(next.scene, tc ?? '');
  // Another generating set can say the same at every wall. The camera and the
  // fluid start again with a new list of shifts, so keep the old one.
  if (!fresh && effect(next.tc) === effect(old.tc)) next.tc.shifts = old.tc.shifts;
  // Only a deliberate setting of a chart follows the user to the next surface.
  const { id } = next.chart;
  next.chart = tune(next.chart, next.scene, chartParam ?? next.tuned?.[id]);
  next.tuned = { ...next.tuned, [id]: next.chart.setting?.chosen };
  if (id === 'ring') next.chart = { ...next.chart, ...next.chart.at(periodsOf(next.scene, next.tc)) };
  return next;
}
