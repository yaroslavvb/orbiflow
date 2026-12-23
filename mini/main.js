import { ahead, handover, pacing } from './timing.js';
import { account } from './meter/skips.js';
import { witness } from './meter/screen.js';
import { input } from './input.js';
import { decode, encode, update } from './viewer/state.js';
import { camera } from './camera.js';
import { renderer } from './render.js';
import { shell } from './ui.js';
import { compute } from './compute.js';
import { sampling } from './shutter.js';
import { frame } from './viewer/picture.js';
import { telemetry } from './meter/telemetry.js';
import { prints } from './prints.js';

const canvas = document.querySelector('canvas');
const state = {};
const pacer = pacing();
const run = compute();
let sampler;
const monitor = telemetry(__BUILD__);
const display = renderer(canvas, run);
const meter = account(ahead, (picture) => {
  monitor.record(picture);
  sampler.observe(picture);
  ui.report(picture);
});
const schedule = handover(draw, meter.handed);
const screen = witness(meter.missed);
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

// The address follows the view once it comes to rest. The browser redraws its
// own bar for each new address, which would show in a moving picture. An
// address that could not be opened stays for the user to correct, until they
// choose something else.
let moved = 0,
  complaint = '';
function save() {
  if (!complaint && location.hash !== link()) history.replaceState(null, '', link());
}

// Replace the view only when its surface, constraints and shader all work.
function adopt(patch) {
  const next = update(state, patch, prints);
  // Building another picture takes a while, and is no skip. The new one can
  // cost more or less.
  if (display.configure(next)) {
    meter.rest();
    sampler = sampling(run);
  }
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
const ui = shell({ state, eye, hand, change, reset, follow, preview, recount });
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
// Count the skips from zero, in an episode of its own.
function recount() {
  leave('reset');
  meter.clear();
}
window.addEventListener('pagehide', () => leave('pagehide'));
document.addEventListener('visibilitychange', () => {
  pacer.rest();
  hand.stop();
  eye.resize(); // and forget the step before
  screen.listen();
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
  schedule(now, beat);
}
// Everything that moves goes by the refreshes of the screen. The moment at
// which the browser gets round to calling us would shake it.
function draw(now, beat) {
  if (document.hidden) return;
  const start = performance.now(),
    delta = state.paused ? 0 : beat.dt;
  time += delta;
  const navigating = hand.step(beat.at, beat.dt),
    instants = delta && state.field.instants;
  const shot = eye.expose(beat.at, beat.dt, sampler.choose, { navigating, instants });
  if (action) moved = now;
  else if (now - moved > 220) save();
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
  display.draw(picture);
  picture.cpuMs = performance.now() - start;
  picture.watched = screen.watched();
  ui.solving(picture.solved);
  // A picture of a solve has many steps to take. One that is late is no skip.
  if (picture.solved < 1) return meter.rest();
  meter.picture(picture);
  action = '';
}
requestAnimationFrame(tick);
window.mini = { frame: () => picture, episodes: monitor.episodes, link, change };
