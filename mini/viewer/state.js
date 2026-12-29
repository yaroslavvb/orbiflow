// The state of the viewer holds every choice as the thing itself, a print, a chart, a
// path or a place, out of the lists that the surface offers. A patch names them by
// id. update makes the next state of it, or fails and leaves this one alone.
import { charts } from '../charts.js';
import { roundRate } from '../clock.js';
import { clamp } from '../math.js';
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

export function update(old, patch) {
  // Where the camera is to stand is no part of the state.
  const { sig, tc, print, chart, camera, ...settings } = { print: old.print?.id, ...patch };
  const stray = Object.keys(settings).find((word) => old.scene && !(word in old));
  if (stray) throw Error(`Nothing in a view is called ${stray}.`);
  const fresh = sig != null && offers(surface(sig));
  const next = { ...old, ...fresh, ...settings, preview: -1 };
  next.dir ||= null;
  next.rate = roundRate(next.rate);
  next.nozzle = clamp(Math.round(20 * next.nozzle) / 20, 0.1, 1) || usual.nozzle;
  next.place = find(next.scene.places, next.placeId);
  if (fresh || tc != null) next.tc = assign(next.scene, tc ?? '');
  // A print, a chart or a way that is not there gives way to the first. Each kind of surface keeps its chart, also
  // while a name is typed that begins like that of another kind.
  next.print = find(prints, print) ?? prints[0];
  const [{ kind }] = next.charts;
  const shown = find(next.charts, 'chart' in patch ? chart : old.kept?.[kind]) ?? next.charts[0];
  next.kept = { ...old.kept, [kind]: shown.id };
  next.chart = { ...shown, ...shown.on?.(next.scene, next.tc) };
  if (fresh || 'dir' in patch) {
    const { pathOf } = next.scene;
    if (!pathOf(next.dir)) next.dir = null;
    next.path = patch.path ?? pathOf(next.dir);
  }
  if (next.dir) next.dir = next.path.id ?? next.dir; // one of two ways may come in degrees
  return next;
}
