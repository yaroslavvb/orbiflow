// A link says what is on the screen. It names the print, the chart and the path by id,
// and leaves out usual settings. A chosen place is not in it, only where the camera is.
import { charts, zoomRange } from '../charts.js';
import { PERIOD } from '../clock.js';
import { unshifted } from '../fold.js';
import { landing } from '../landing.js';
import { inReach, quaternionOf, turnOf } from '../math.js';
import { byWalls } from '../time-color.js';

export const usual = { tc: '', dir: null, play: 0, paused: 0, marks: 0, rate: 1, nozzle: 0.8, time: 1.5 };

// The first value of a repeated key counts.
const read = (text) => Object.fromEntries([...new URLSearchParams(text.replace(/^#/, ''))].reverse());
const numbers = (text = '') => text.split('_').map(Number);
const words = (list, digits = 10) => list.map((x) => +x.toFixed(digits)).join('_');
const within = (x, [low, high]) => +x >= low && +x <= high;

// Zoom, pan and matrix, then the four numbers of the copy.
function readCamera(text) {
  const [zoom, x, y, ...rest] = numbers(text);
  const matrix = rest.slice(0, 9);
  const copy = rest.slice(9);
  const [shift, delay, ...signs] = copy;
  const valid =
    within(zoom, zoomRange) &&
    inReach([x, y, ...matrix, delay]) &&
    Math.abs(shift) <= 1 && // a hair less than one is written as one
    signs.length === 2 &&
    signs.every((v) => Math.abs(v) === 1);
  return valid ? { zoom, pan: [x, y], matrix, copy } : undefined;
}
// The v of a link from the full app: some numbers, and f for a view from behind.
const readView = (v) => v && { numbers: numbers(v.replace(/_f$/, '')), turned: v.endsWith('_f') };
// How the ball of a chart is turned, for both apps.
const ballOf = ({ chart }, pose) => chart.ball && words(quaternionOf(pose.ball));

export function decode(hash) {
  const link = { ...usual, ...read(hash) };
  const { k, tc, chart, dir, rate, nozzle, time, z } = link;
  const pan = numbers(link.pan);
  const way = numbers(link.way);
  const pose = readCamera(link.camera);
  // How far the picture was panned says nothing without the chart that it was panned in.
  if (pose && chart && !charts.some((c) => c.id === chart)) pose.pan = [0, 0];
  // We do not have every ball of the full app, and what is in the middle of another one is another place.
  const seen = !link.ball || charts.some((c) => c.ball && c.id === chart);
  return {
    // A link names a surface, or opens the landing.
    ...(k == null ? { sig: landing.sig, tc: landing.tc } : { sig: k, tc }),
    print: link.print,
    chart,
    dir,
    playing: link.play === '1',
    paused: link.paused === '1',
    marks: link.marks === '1',
    rate,
    nozzle,
    time: within(time, [0, 1e9]) ? time % PERIOD : usual.time, // that of a start has Clocks half full
    // Where the camera is to stand, in our own words or in those of the full app. With no zoom it is that of the start.
    camera: {
      pose,
      v: readView(link.v),
      // By how much the inks and the clock are shifted on the tile that this is told from, and an r where time runs back.
      copy: link.copy?.match(/^(\d)[\d.]*_(\d+)(r?)$/),
      zoom: seen && within(z, zoomRange) ? +z : undefined,
      pan: seen && pan.length === 2 && pan.every((x) => within(x, [-256, 256])) ? pan : undefined,
      ball: turnOf(numbers(link.ball)),
      way: way.length === 3 && Math.abs(Math.hypot(...way) - 1) < 1e-3 ? way : undefined,
    },
  };
}

export function encode(state, pose) {
  const { scene, print, chart, tc, dir, way, playing, paused, marks, rate, nozzle, time } = state;
  const link = {
    k: scene.sig,
    print: print.id,
    chart: chart.id,
    tc: tc.token,
    dir,
    way: way && words(way),
    play: +playing,
    paused: +paused,
    marks: +marks,
    rate,
    nozzle,
    time: paused && print.id === 'clocks' ? +time.toFixed(2) : usual.time, // only these stop at a moment
    camera: pose && words([pose.zoom, ...pose.pan, ...pose.matrix, ...pose.copy]),
    ball: pose && ballOf(state, pose),
  };
  const said = new URLSearchParams(Object.entries(link).filter(([key, value]) => value !== usual[key]));
  // Spacesheep keeps a view in its own address bar, but not one with a star in it.
  return '#' + String(said).replaceAll('*', '%2A');
}

// The full app stands one folder up on GitHub Pages, and has a space of its own
// beside this one on Spacesheep.
export const fullApp = ({ href, hostname, pathname }) =>
  /\/orbiflow-mini\//.test(pathname)
    ? new URL('../', href).href
    : /spacesheep\./.test(hostname)
      ? 'https://spacesheep.dev/@yaroslavvb/orbiflow'
      : 'https://yaroslavvb.github.io/orbiflow/';
// The same view there, for a pose as in full.js. It has the place as a saved view, and no word for how its tile is shifted.
export function fullLink(state, pose, here) {
  const link = new URLSearchParams(encode(state).slice(1));
  const v = state.scene.viewOf(unshifted(state.scene, state.tc, pose));
  // What is usual there may change before it does here, over most prints it has the marks on, and some surfaces open
  // with the scissors, whose card takes the picture aside.
  if (state.print.id === 'jets') link.set('nozzle', state.nozzle);
  if (state.tc.token && state.scene.cost > 2) link.set('tc', byWalls(state.scene, state.tc)); // a tube lists alike
  link.set('marks', +state.marks);
  link.set('dec', 0);
  if (v) {
    link.set('v', words([...v.numbers, ...(pose.slide ?? [])]) + (v.turned ? '_f' : ''));
    link.set('z', +pose.zoom.toFixed(6));
    if (pose.pan.some((x) => Math.abs(x) > 5e-4)) link.set('pan', words(pose.pan, 4));
    if (state.chart.ball) link.set('ball', ballOf(state, pose));
  }
  return fullApp(here) + '#' + link;
}
