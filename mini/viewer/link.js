// A link says what is on the screen. It names the print, the chart and the path by id,
// and leaves out usual settings. A chosen place is not in it, only where the camera is.
import { charts, zoomRange } from '../charts.js';
import { landing } from '../landing.js';

const usual = { tc: '', dir: null, play: 0, paused: 0, marks: 0, rate: 1, shutter: 100 };

// The first value of a repeated key counts.
const read = (text) => Object.fromEntries([...new URLSearchParams(text.replace(/^#/, ''))].reverse());
const numbers = (text = '') => text.split('_').map(Number);
const words = (list, digits = 10) => list.map((x) => +x.toFixed(digits)).join('_');
const within = (x, [low, high]) => +x >= low && +x <= high;
// The reach or pull of a chart has a key of its own name.
const settingKey = (chart) => chart?.setting?.name.toLowerCase();

// Zoom, pan and matrix, then the four numbers of the copy.
function readCamera(text) {
  const [zoom, x, y, ...rest] = numbers(text);
  const matrix = rest.slice(0, 9);
  const copy = rest.slice(9);
  const [shift, delay, ...signs] = copy;
  const valid =
    within(zoom, zoomRange) &&
    [x, y, ...matrix, delay].every((v) => Math.abs(v) <= 1e4) &&
    Math.abs(shift) < 1 &&
    signs.length === 2 &&
    signs.every((v) => Math.abs(v) === 1);
  return valid ? { zoom, pan: [x, y], matrix, copy } : undefined;
}
// The v of a link from the full app: some numbers, and f for a view from behind.
const readView = (v) => v && { numbers: numbers(v.replace(/_f$/, '')), turned: v.endsWith('_f') };

export function decode(hash, search = '') {
  // The page's own query may set the shutter for a link that does not.
  const link = { ...usual, shutter: read(search).shutter ?? usual.shutter, ...read(hash) };
  // The full app can turn Riemann's ball. Its z and pan are about another place then than here.
  const { k, tc, chart, dir, rate, shutter, z, ball } = link;
  const pan = numbers(link.pan);
  return {
    // A link names a surface, or opens the landing.
    ...(k == null ? { sig: landing.sig, tc: landing.tc } : { sig: k, tc }),
    print: link.print || 'jets',
    chart,
    tuned: {},
    chartParam: link[settingKey(charts.find((c) => c.id === chart))],
    dir,
    playing: link.play === '1',
    paused: link.paused === '1',
    marks: link.marks === '1',
    rate,
    shutter,
    v: readView(link.v),
    zoom: !ball && within(z, zoomRange) ? +z : undefined,
    pan: !ball && pan.length === 2 && pan.every((x) => within(x, [-256, 256])) ? pan : undefined,
    pose: readCamera(link.camera),
  };
}

export function encode(state, pose) {
  const { scene, print, chart, tc, dir, playing, paused, marks, rate, shutter } = state;
  const chosen = chart.setting?.chosen;
  const link = {
    k: scene.sig,
    print: print.id,
    chart: chart.id,
    [settingKey(chart)]: chosen && +chosen.toFixed(2),
    tc: tc.token,
    dir,
    play: +playing,
    paused: +paused,
    marks: +marks,
    rate,
    shutter,
    camera: pose && words([pose.zoom, ...pose.pan, ...pose.matrix, ...pose.copy]),
  };
  const said = new URLSearchParams(Object.entries(link).filter(([key, value]) => value !== usual[key]));
  // Spacesheep keeps a view in its own address bar, but not one with a star in it.
  return '#' + String(said).replaceAll('*', '%2A');
}

// The full app stands one folder up on GitHub Pages, and has a space of its own
// beside this one on Spacesheep.
const fullApp = ({ href, hostname, pathname }) =>
  /\/orbiflow-mini\//.test(pathname)
    ? new URL('../', href).href
    : /spacesheep\./.test(hostname)
      ? 'https://spacesheep.dev/@yaroslavvb/orbiflow'
      : 'https://yaroslavvb.github.io/orbiflow/';
// The same view there. It keeps the place as a saved view and has no shutter.
export function fullLink(state, pose, here) {
  const link = new URLSearchParams(encode(state).slice(1));
  link.delete('shutter');
  // A full app of before 25 Dec 2026 lists the slides of an exact square the other way round.
  if (state.scene.sig === 'o') link.set('e', '1.41421_0');
  const v = state.scene.viewOf?.(pose.matrix);
  if (v) {
    link.set('v', words(v.numbers) + (v.turned ? '_f' : ''));
    if (Math.abs(pose.zoom - 1) > 5e-4) link.set('z', +pose.zoom.toFixed(3));
    if (pose.pan.some((x) => Math.abs(x) > 5e-4)) link.set('pan', words(pose.pan, 4));
  }
  return fullApp(here) + '#' + link;
}
