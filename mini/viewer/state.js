// A link, and the view that it describes. The view holds every choice by its
// id, beside the object which that id stands for on the current surface.
import { charts, tune, zoomRange } from '../charts.js';
import { roundRate } from '../clock.js';
import { colorAt, kernel } from '../fold.js';
import { range } from '../math.js';
import { bearing, paths } from '../surface/paths.js';
import { surface } from '../surface.js';
import { solve } from '../time-color.js';

// A link names a surface, or opens the landing pattern. A setting that it
// leaves out has its usual value.
const landing = { sig: '*642', tc: 'c2.0.0.1_t2.0.0.1' };
const usual = { tc: '', dir: null, play: 0, paused: 0, marks: 0, rate: 1, shutter: 100 };

// The first value of a repeated key counts.
const read = (text) => Object.fromEntries([...new URLSearchParams(text.replace(/^#/, ''))].reverse());
const numbers = (text = '') => text.split('_').map(Number);
const within = (x, [low, high]) => +x >= low && +x <= high;
const find = (list, id) => list.find((item) => item.id === id);
// The reach or pull of a chart has a key of its own name.
const settingOf = (chart) => find(charts, chart)?.parameter?.name.toLowerCase();

// Zoom, pan and matrix, then the copy: an ink, a delay and two signs.
function readCamera(text) {
  const [zoom, x, y, ...rest] = numbers(text);
  const matrix = rest.slice(0, 9),
    copy = rest.slice(9);
  const [ink, delay, ...signs] = copy;
  const valid =
    within(zoom, zoomRange) &&
    [x, y, ...matrix, delay].every((v) => Math.abs(v) <= 1e4) &&
    Math.abs(ink) < 2 ** 24 &&
    signs.length === 2 &&
    signs.every((v) => Math.abs(v) === 1);
  return valid ? { zoom, pan: [x, y], matrix, copy } : undefined;
}

export function decode(hash, search = '') {
  // The page's own query may set the shutter for a link that does not.
  const link = { ...usual, shutter: read(search).shutter ?? usual.shutter, ...read(hash) };
  const { k, tc, p, c, e, v, chart, dir, shutter, z } = link;
  const pan = numbers(link.pan);
  return {
    ...(k == null ? landing : { sig: k, tc }),
    p,
    c,
    e,
    print: link.print || 'jets',
    chart,
    tuned: {},
    chartParam: link[settingOf(chart)],
    dir,
    playing: link.play === '1',
    paused: link.paused === '1',
    marks: link.marks === '1',
    rate: roundRate(link.rate),
    shutter: within(shutter, [0, 100]) ? +shutter : usual.shutter,
    v,
    zoom: within(z, zoomRange) ? +z : undefined,
    pan: pan.length === 2 && pan.every((x) => within(x, [-256, 256])) ? pan : undefined,
    pose: readCamera(link.camera),
  };
}

export function encode(state, pose) {
  const { scene, print, chart, tuned, tc, dir, playing, paused, marks, rate, shutter } = state;
  const { sig, ...parameters } = scene.spec;
  const camera = pose && [pose.zoom, ...pose.pan, ...pose.matrix, ...pose.copy];
  const link = {
    k: sig,
    ...parameters,
    print,
    chart,
    [settingOf(chart)]: tuned?.[chart] && +tuned[chart].toFixed(2),
    tc: tc.token,
    dir,
    play: +playing,
    paused: +paused,
    marks: +marks,
    rate,
    shutter,
    camera: camera?.map((x) => +x.toFixed(10)).join('_'),
  };
  return '#' + new URLSearchParams(Object.entries(link).filter(([key, value]) => value !== usual[key]));
}

// The same view in the full viewer, which keeps the place as a saved view and
// leaves out what only this page has.
const fullOnly = ['camera', 'shutter'];
export function fullLink(state, pose, base) {
  const link = new URLSearchParams(encode(state, pose).slice(1));
  for (const key of fullOnly) link.delete(key);
  const v = pose && state.scene.viewOf?.(pose.matrix);
  if (v) {
    link.set('v', v);
    if (Math.abs(pose.zoom - 1) > 5e-4) link.set('z', +pose.zoom.toFixed(3));
    if (pose.pan.some((x) => Math.abs(x) > 5e-4))
      link.set('pan', pose.pan.map((x) => +x.toFixed(4)).join('_'));
  }
  return base + '#' + link;
}

// A new surface brings its own choices. Any path or place chosen on the
// last one is forgotten.
const offers = (scene, prints) => ({
  scene,
  dir: null,
  centerId: null,
  paths: paths(scene),
  places: scene.places,
  charts: charts.filter((c) => c.kind === scene.kind),
  prints: prints.map((p) => (p.nameFor ? { ...p, name: p.nameFor(scene) } : p)),
});

// A mirror triangle opens on a corner. Its glide moves through the pattern
// even when the first orbit would just turn about the center.
function pathOf({ scene, paths, dir }) {
  if (dir == null) return find(paths, 'glide') ?? paths[0];
  return find(paths, dir) ?? (/^\d{1,3}$/.test(dir) && dir < 360 ? bearing(scene, +dir) : null);
}

// What an assignment does at each wall, whichever generators describe it.
const effect = ({ n, m, generic, shifts }) => String([n, m, generic, shifts]);

// A saved ink is a shift in turns or a packed permutation of the palette.
function validInk({ generic, n }, ink) {
  if (!generic) return Math.abs(ink) < 1;
  const inks = range(n).map((i) => colorAt(ink, i));
  return Number.isInteger(ink) && ink >= 0 && inks.sort().every((x, i) => x === i);
}

// Construct a candidate first. Failed signatures, cuts or constraints leave
// the last good state, solver and link untouched.
export function update(old, patch, prints) {
  // A patch with only parameters keeps the others. Recheck the assignment and
  // the path on the new surface.
  if (patch.sig == null && ['p', 'c', 'e'].some((k) => k in patch))
    patch = { ...old.scene.spec, tc: old.tc.token, dir: old.dir, ...patch };
  const { sig, p, c, e, pose, zoom, pan, v, tc, chartParam, ...settings } = patch;
  const fresh = sig != null && offers(kernel(surface({ sig, p, c, e })), prints);
  const next = { ...old, ...fresh, ...settings, preview: -1 };
  next.dir ||= null;
  next.path = pathOf(next);
  next.place = find(next.places, next.centerId);
  next.projection = find(next.charts, next.chart) ?? (fresh && !patch.chart && next.charts[0]);
  next.field = find(next.prints, next.print);
  if (!next.path) throw Error('No such trajectory on this surface.');
  if (!next.projection) throw Error('View unavailable on this geometry.');
  if (!next.field) throw Error('Unknown pattern.');
  const { id: chart } = next.projection;
  next.chart = chart;
  next.chartParameter = tune(next.projection, next.scene, chartParam ?? next.tuned?.[chart]);
  // Only a deliberate setting follows the user to the next surface.
  next.tuned = { ...next.tuned, [chart]: next.chartParameter?.chosen };
  if (fresh || tc != null) next.tc = solve(next.scene, tc ?? '');
  // Another generating set can say the same at every wall. The camera and the
  // fluid start again with a new list of shifts, so keep the old one.
  if (!fresh && effect(next.tc) === effect(old.tc)) next.tc.shifts = old.tc.shifts;
  if (pose && !validInk(next.tc, pose.copy[0])) throw Error('Invalid camera color assignment.');
  return next;
}
