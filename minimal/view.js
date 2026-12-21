import { colorAt, kernel } from './geometry.js';
import { normPath } from './navigation/config.js';
import { charts, configureChart } from './charts.js';
import { bearing, paths } from './paths.js';
import { surface } from './surface.js';
import { solve } from './symmetry.js';

const landing = { sig: '*642', tc: 'c2.0.0.1_t2.0.0.1' };
const number = (x, low, high) => Number.isFinite(+x) && +x >= low && +x <= high;
export function decode(hash, search = '') {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const shutter = q.get('shutter') ?? new URLSearchParams(search).get('shutter') ?? 60;
  const settings = q.has('k') ? { sig: q.get('k'), tc: q.get('tc') || '' } : landing;
  const input = {
    ...settings,
    p: q.get('p'),
    c: q.get('c'),
    e: q.get('e'),
    print: q.get('print') || 'jets',
    chart: q.get('chart'),
    dir: q.get('dir'),
    v: q.get('v'),
    playing: q.get('play') === '1',
    paused: q.get('paused') === '1',
    marks: q.get('marks') === '1',
    rate: normPath({ rate: q.get('rate') }).rate,
    chartParams: {},
    chartParam: q.get(q.get('chart') === 'soft' ? 'pull' : 'reach'),
    shutter: number(shutter, 0, 100) ? +shutter : 60,
  };
  const pose = q.get('camera')?.split('_').map(Number);
  const pan = q.get('pan')?.split('_').map(Number);
  if (number(q.get('z'), 0.18, 128)) input.zoom = +q.get('z');
  if (pan?.length === 2 && pan.every((x) => number(x, -256, 256))) input.pan = pan;
  if (
    pose?.length === 16 &&
    pose.every(Number.isFinite) &&
    number(pose[0], 0.18, 128) &&
    pose.every((x, i) => (i === 12 ? Math.abs(x) < 2 ** 24 : Math.abs(x) <= 1e4)) &&
    Math.abs(pose[14]) === 1 &&
    Math.abs(pose[15]) === 1
  ) {
    input.pose = { zoom: pose[0], pan: pose.slice(1, 3), matrix: pose.slice(3, 12), copy: pose.slice(12) };
  }
  return input;
}

export function encode(state, pose) {
  const { sig, ...parameters } = state.scene.spec;
  const q = new URLSearchParams({ k: sig, ...parameters, print: state.print, chart: state.chart });
  const add = (key, value) => q.set(key, String(value));
  const parameter = state.chartParams?.[state.chart];
  if (parameter != null) add(state.chart === 'soft' ? 'pull' : 'reach', +parameter.toFixed(2));
  if (state.tc.token) add('tc', state.tc.token);
  if (state.dir) add('dir', state.dir);
  if (state.playing) add('play', 1);
  if (state.paused) add('paused', 1);
  if (state.marks) add('marks', 1);
  if (state.rate !== 1) add('rate', state.rate);
  if (state.shutter !== 60) add('shutter', state.shutter);
  if (pose)
    add(
      'camera',
      [pose.zoom, ...pose.pan, ...pose.matrix, ...pose.copy].map((x) => +x.toFixed(10)).join('_'),
    );
  return '#' + q;
}

// Construct a candidate first. Failed signatures, cuts or constraints leave
// the last good state, solver and link untouched.
export function update(old, patch, fields) {
  // A future cut editor can submit just the changed parameters. Recheck
  // the same generator assignments against the reconstructed surface.
  if (patch.sig == null && ['p', 'c', 'e'].some((k) => k in patch)) {
    patch = { ...old.scene.spec, tc: old.tc.token, dir: old.dir, ...patch };
  }
  const { sig, p, c, e, pose, zoom, pan, v, tc, chartParam, ...settings } = patch;
  const scene = sig != null ? kernel(surface({ sig, p, c, e })) : old.scene;
  const next = { ...old, ...settings, scene, preview: -1 };
  if (scene !== old.scene) {
    next.paths = paths(scene);
    // A mirror triangle opens on a corner. Its glide moves through the
    // pattern even when the first orbit would just turn about the centre.
    next.defaultPath = next.paths.find((p) => p.id === 'glide') ?? next.paths[0];
    next.places = scene.namer.places.flatMap((place) => {
      const path = next.paths.find((p) => p.place === place);
      const frame = path?.frame ?? place.frame ?? scene.features.find((f) => f.fi === place.f)?.D;
      return frame ? [{ ...place, frame, generator: path?.generator ?? place.generator }] : [];
    });
    next.charts = charts.filter((c) => c.kind === scene.kind);
    next.prints = fields.map((f) => (f.nameFor ? { ...f, name: f.nameFor(scene) } : f));
    next.dir = patch.dir || null;
    next.centerId = null;
    next.playing = patch.playing ?? old.playing ?? false;
    if (!patch.chart && !next.charts.some((c) => c.id === next.chart)) next.chart = next.charts[0].id;
  }
  next.path = next.dir == null ? next.defaultPath : next.paths.find((p) => p.id === next.dir);
  if (!next.path && /^\d{1,3}$/.test(next.dir) && +next.dir < 360) next.path = bearing(scene, +next.dir);
  next.projection = next.charts.find((c) => c.id === next.chart);
  next.field = next.prints.find((f) => f.id === next.print);
  if (next.dir && !next.path) throw Error('No such trajectory on this surface.');
  if (!next.projection) throw Error('View unavailable on this geometry.');
  configureChart(next, chartParam);
  if (!next.field) throw Error('Unknown pattern.');
  next.tc = tc != null || scene !== old.scene ? solve(scene, tc ?? '') : old.tc;
  // Editing the generator basis can change the token while leaving every
  // wall unchanged. Keep the existing camera copy and fluid in that case.
  const a = old.tc,
    b = next.tc;
  if (
    scene === old.scene &&
    a !== b &&
    a.n === b.n &&
    a.m === b.m &&
    a.generic === b.generic &&
    b.shifts.every((row, i) => row.every((x, j) => x === a.shifts[i][j]))
  )
    b.shifts = a.shifts;
  if (pose) {
    const code = pose.copy[0],
      { generic, n } = next.tc;
    const valid = generic
      ? Number.isInteger(code) &&
        code >= 0 &&
        Array.from({ length: n }, (_, i) => colorAt(code, i))
          .sort()
          .every((x, i) => x === i)
      : Math.abs(code) < 1;
    if (!valid) throw Error('Invalid camera color assignment.');
  }
  return next;
}
