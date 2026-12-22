import { pacing } from './timing.js';
import { account } from './skips.js';
import { input } from './input.js';
import { decode, encode, update } from './view.js';
import { camera } from './camera.js';
import { renderer } from './render.js';
import { shell } from './ui/shell.js';
import { compute } from './compute.js';
import { sampling } from './shutter.js';
import { frame } from './frame.js';
import { telemetry } from './telemetry.js';
import { prints } from './patterns.js';

const canvas = document.querySelector('canvas');
const state = {};
const pacer = pacing();
const run = compute();
const sampler = sampling();
const monitor = telemetry(__BUILD__);
const display = renderer(canvas, run);
const meter = account(false, (picture) => {
  monitor.record(picture);
  sampler.observe(picture);
  ui.report(picture);
});
const eye = camera(canvas, state, mark);
const hand = input(canvas, state, eye, reset);

// Whatever happens to the view names the next frame and outdates the link.
let action = '',
  hash = '';
function mark(event) {
  action = event;
  hash = '';
}
const link = () => (hash ||= encode(state, eye.pose()));

// The address follows the view. An address that could not be opened stays
// for the user to correct, until they choose something else.
let saved = 0,
  complaint = '';
function save(now = performance.now()) {
  if (complaint || location.hash === link()) return;
  history.replaceState(null, '', link());
  saved = now;
}

// Replace the view only when its surface, constraints and shader all work.
function adopt(patch) {
  const next = update(state, patch, prints);
  // Building another picture takes a while, and is no skip.
  if (display.configure(next)) meter.rest();
  const { scene, chart, tc } = state;
  Object.assign(state, next);
  const assigned = tc?.shifts !== next.tc.shifts;
  const projected = chart !== next.chart || 'chartParam' in patch;
  if (assigned || projected || 'dir' in patch || 'playing' in patch) hand.stop();
  if (scene !== next.scene) eye.reset(false, patch);
  else if (assigned) {
    // A new assignment starts in its identity copy at the current camera.
    const { matrix, pan } = eye.pose();
    eye.reset(true, { frame: matrix, pan });
  } else if (projected) eye.reproject();
  mark(Object.keys(patch)[0]);
}
// Open the address, or keep the last view and return what was wrong. A first
// visit tries the same surface without the finer settings, then the landing.
function open() {
  const requested = decode(location.hash, location.search);
  try {
    adopt(requested);
    return '';
  } catch ({ message }) {
    if (!state.scene)
      try {
        adopt({ ...requested, tc: '', dir: null, chart: null, pose: null, playing: false });
      } catch {
        adopt(decode(''));
      }
    return `${message} Showing ${state.scene.sig} with its current settings. The incoming link is unchanged.`;
  }
}
function show() {
  ui.sync(complaint);
  save();
}

// What the controls can ask for.
function change(patch) {
  adopt(patch);
  complaint = '';
  show();
}
function reset(keepZoom) {
  hand.stop();
  eye.reset(keepZoom, { frame: state.place?.frame, dir: state.dir });
  save();
}
function follow(dir) {
  change({ dir, centerId: null });
  if (state.path.bearing == null) reset(!!dir);
}
function preview(generator) {
  state.preview = generator;
}

complaint = open();
const ui = shell({ state, eye, hand, change, reset, follow, preview });
show();
window.addEventListener('hashchange', () => {
  complaint = open();
  if (complaint) ui.error(complaint);
  else show();
});
// Settle the account before the episode ends, whichever comes first.
function leave(reason) {
  save();
  meter.rest();
  monitor.close(reason);
}
window.addEventListener('pagehide', () => leave('pagehide'));
document.addEventListener('visibilitychange', () => {
  pacer.rest();
  hand.stop();
  eye.clear();
  leave('hidden');
});
new ResizeObserver(eye.resize).observe(canvas);

let id = 0,
  time = 0,
  picture;
function tick(now) {
  requestAnimationFrame(tick);
  const beat = pacer.step(now);
  display.look(beat.refresh);
  if (beat.draw && !document.hidden) draw(now, beat);
  meter.handed(beat, performance.now() - now);
}
function draw(now, beat) {
  const start = performance.now(),
    delta = state.paused ? 0 : beat.dt;
  time += delta;
  const navigating = hand.step(start, beat.dt);
  const shot = eye.expose(start, beat.dt, sampler.choose(run, state.shutter), navigating);
  if (now - saved >= 220) save(now);
  picture = frame(state, shot, {
    id: ++id,
    now,
    beat,
    delta,
    time,
    zoom: eye.pose().zoom,
    hash: link(),
    action: action || (state.playing ? 'play' : 'ambient'),
  });
  action = '';
  display.draw(picture);
  picture.cpuMs = performance.now() - start;
  meter.picture(picture);
}
requestAnimationFrame(tick);
window.minimal = { frame: () => picture, episodes: monitor.episodes, link, change };
