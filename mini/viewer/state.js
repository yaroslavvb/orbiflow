// The state of the viewer holds every choice as the thing itself, a print, a chart, a
// path or a place, out of the lists that the surface offers. A patch names them by
// id. update makes the next state of it, or fails and leaves this one alone.
import { charts } from '../charts.js';
import { PERIOD, roundRate } from '../clock.js';
import { ORIGIN, TAU, clamp, placeOf } from '../math.js';
import { prints } from '../prints.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';
import { usual } from './link.js';

const find = (list, id) => list.find((item) => item.id === id);

// A new surface brings its own choices. Any path or place chosen on the
// last one is forgotten.
function offers(scene) {
  const kind = scene.figure ?? scene.kind;
  const own = charts.filter((c) => c.kind === kind && (!c.opposite || scene.opposite));
  return { scene, dir: null, placeId: null, charts: own };
}

// The first path of a surface is its glide, if it has one. In a mirror triangle any other would just turn about the center.
function first({ paths }) {
  const path = find(paths, 'glide') ?? paths[0];
  return { ...path, motion: path.unasked ?? path.motion };
}
// A dial angle tells where the picture goes, as in the full app, and the view goes against it. It is measured in the
// viewer's frame, after any pan or turn. Go as fast as along the first path, where that leads anywhere.
function bearing(scene, degrees) {
  const { G, radius } = scene;
  const speed = 1e3 * G.dist(ORIGIN, placeOf(first(scene).motion(1e-3))) || (4 * radius) / PERIOD;
  return { bearing: degrees, motion: (seconds) => G.slide(-speed * seconds, (degrees * TAU) / 360) };
}
// When nobody has chosen a path a plane slides along the shortest slide of its lattice, as in the full app, and the ball
// over it rolls so. The other surfaces go along their first path.
function pathOf({ scene, dir }) {
  const { paths, figure, shortest } = scene;
  if (dir == null) return shortest == null || figure ? first(scene) : bearing(scene, shortest);
  // A strip or a rosette has two ways. The full app also says them in degrees, or by a motion to the right.
  if (figure) return find(paths, dir) ?? paths[Math.cos((dir * TAU) / 360) < 0 ? 0 : 1];
  return find(paths, dir) ?? (/^\d{1,3}$/.test(dir) && dir < 360 ? bearing(scene, +dir) : null);
}

export function update(old, patch) {
  // Where the camera is to stand is no part of the state.
  const { sig, tc, print, chart, pose, zoom, pan, ball, v, ...settings } = {
    print: old.print?.id,
    chart: old.chart?.id,
    ...patch,
  };
  const fresh = sig != null && offers(surface(sig));
  const next = { ...old, ...fresh, ...settings, preview: -1 };
  next.dir ||= null;
  next.rate = roundRate(next.rate);
  next.nozzle = clamp(Math.round(20 * next.nozzle) / 20, 0.1, 1) || usual.nozzle;
  next.place = find(next.scene.places, next.placeId);
  next.print = find(prints, print);
  if (!next.print) throw Error('Unknown pattern.');
  if (fresh || tc != null) next.tc = assign(next.scene, tc ?? '');
  // One that this surface does not have gives way to the first.
  const shown = find(next.charts, chart) ?? next.charts[0];
  next.chart = { ...shown, ...shown.on?.(next.scene, next.tc) };
  next.path = patch.path ?? (fresh || 'dir' in patch ? pathOf(next) : old.path);
  if (!next.path) throw Error('No such trajectory on this surface.');
  if (next.dir) next.dir = next.path.id ?? next.dir; // one of two ways may come in degrees
  return next;
}
