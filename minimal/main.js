import { catalog } from './catalog.js';
import { createMotionPacer } from './timing.js';
import { input } from './input.js';
import { decode, encode, update } from './view.js';
import { camera } from './camera.js';
import { renderer } from './render.js';
import { shell } from './shell.js';
import { compute } from './compute.js';
import { sampling } from './shutter.js';
import { frame } from './frame.js';
import { telemetry } from './telemetry.js';
import { prints } from './patterns.js';

const canvas = document.querySelector('canvas');
const state = {};
const pacer = createMotionPacer();
const run = compute();
const taps = sampling(matchMedia('(pointer:coarse)').matches);
const monitor = telemetry(__BUILD__);
const display = renderer(canvas, run);
let last = 0,
  id = 0,
  time = 0,
  action = '',
  dirty = true,
  ui;
const eye = camera(canvas, state, mark);
const hand = input(canvas, state, eye, reset);
let lastAddress = 0,
  hash = '',
  preserveAddress = false;

function mark(event) {
  dirty = true;
  action = event;
}
function save(now, immediate = false) {
  if (dirty) {
    hash = encode(state, eye.pose());
    dirty = false;
  }
  if (!preserveAddress && location.hash !== hash && (immediate || now - lastAddress >= 220)) {
    history.replaceState(null, '', hash);
    lastAddress = now;
  }
}
function change(patch) {
  const next = update(state, patch, prints);
  display.configure(next);
  preserveAddress = false;
  const reset = state.scene !== next.scene;
  const reproject = state.chart !== next.chart || 'chartParam' in patch;
  const switched = state.tc?.shifts !== next.tc.shifts;
  if (reset || switched || reproject || 'dir' in patch || 'playing' in patch) hand.stop();
  Object.assign(state, next);
  if (reset) eye.reset(false, patch);
  else if (switched) {
    // A new assignment starts in its identity copy at the current camera.
    const { matrix: frame, pan } = eye.pose();
    eye.reset(true, { frame, pan });
  } else if (reproject) eye.reproject();
  mark(Object.keys(patch)[0]);
  ui?.error('');
  ui?.sync();
  save(performance.now(), true);
}
function reset() {
  hand.stop();
  const frame = state.places.find((p) => p.id === state.centerId)?.frame;
  eye.reset(false, { frame, dir: state.dir });
  save(performance.now(), true);
}
function focus(dir) {
  change({ dir, centerId: null });
  if (state.path.bearing == null) eye.reset(!!dir, { dir });
  save(performance.now(), true);
}
function open() {
  const requested = decode(location.hash, location.search);
  const address = location.href;
  try {
    change(requested);
  } catch (error) {
    if (!state.scene) {
      try {
        change({ ...requested, tc: '', dir: null, chart: null, pose: null, playing: false });
      } catch {
        change(decode(''));
      }
    }
    // Keep a rejected link available to the user. Drawing a fallback
    // must never destroy an assignment that could not be interpreted.
    preserveAddress = true;
    if (location.href !== address) history.replaceState(null, '', address);
    return (
      error.message +
      ' Showing ' +
      state.scene.sig +
      ' with its current settings. The incoming link is unchanged.'
    );
  }
  return '';
}

const message = open();
ui = shell({
  state,
  eye,
  hand,
  change,
  reset,
  focus,
  catalog,
  preview(i) {
    state.preview = i;
  },
});
ui.error(message);
window.addEventListener('keydown', (event) => {
  if (
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.repeat ||
    event.target.closest?.('button,input,select,textarea,[contenteditable]')
  )
    return;
  if (event.code === 'KeyG') change({ marks: !state.marks });
  if (event.code === 'KeyR') reset();
  if (event.code === 'Space') {
    event.preventDefault();
    change({ paused: !state.paused });
  }
});
window.addEventListener('hashchange', () => ui.error(open()));
new ResizeObserver(eye.resize).observe(canvas);
document.addEventListener('visibilitychange', () => {
  last = 0;
  hand.stop();
  eye.clear();
  pacer.resetCadence();
});
window.addEventListener('pagehide', (event) => {
  save(performance.now(), true);
  if (!event.persisted) monitor.close();
});

function tick(now) {
  requestAnimationFrame(tick);
  const beat = pacer.step(now);
  if (!beat.draw || document.hidden) return;
  const start = performance.now(),
    dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
  last = now;
  const delta = state.paused ? 0 : dt;
  time += delta;
  const navigating = hand.step(start, dt);
  const camera = eye.expose(start, dt, taps.choose(run, state.shutter), navigating);
  save(now);
  const picture = frame(state, camera, {
    id: ++id,
    now,
    beat,
    delta,
    time,
    zoom: eye.pose().zoom,
    hash,
    action: action || (state.playing ? 'play' : 'ambient'),
  });
  action = '';
  display.draw(picture);
  picture.cpuMs = performance.now() - start;
  monitor.record(picture);
  ui.report(picture);
  taps.observe(picture);
}
window.minimal = {
  frame: monitor.latest,
  episodes: monitor.episodes,
  link: () => encode(state, eye.pose()),
  change,
};
requestAnimationFrame(tick);
