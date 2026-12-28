// What is on the screen, and the only ways to change it. The controls, the hand, the
// address and the console all come through here.
import { camera } from './camera.js';
import { PERIOD } from './clock.js';
import { input } from './input.js';
import { degrees, shortest } from './math.js';
import { decode, encode, fullLink } from './viewer/link.js';
import { pictureOf } from './viewer/picture.js';
import { update } from './viewer/state.js';

// The display gets every new state. Call changed when the controls have to catch up.
export function viewer(canvas, display, changed) {
  const state = {};
  let action = ''; // the last thing that happened, for the next picture to tell
  const eye = camera(canvas, state, (what) => (action = what));
  const hand = input(canvas, state, eye, { reset, aim });
  const link = () => encode(state, eye.pose());

  // The address follows once the view has come to rest, after a hand as after a slider. The
  // browser redraws its own bar for each new address, which would show in a moving picture. An
  // address that could not be opened stays for the user to correct, until they
  // choose something else.
  let moved = Infinity; // when the view last did, until the address has followed it
  let complaint = '';
  function save() {
    if (complaint || location.hash === link()) return;
    try {
      history.replaceState(null, '', link());
    } catch {
      /* Safari takes a hundred of them in ten seconds. The next rest is soon enough. */
    }
  }

  // Replace the view only when its surface, constraints and shader all work.
  function adopt(patch) {
    const next = update(state, patch);
    display.configure(next);
    const { scene, chart, tc } = state;
    Object.assign(state, next);
    const assigned = tc?.shifts !== next.tc.shifts;
    const refit = chart?.id !== next.chart.id || 'chartParam' in patch;
    if (assigned || refit || patch.playing) hand.stop();
    if (scene !== next.scene) eye.reset(patch);
    else if (assigned) {
      // The camera stays where it is, now in the copy that has no shift and no delay.
      const { matrix, zoom, pan, course } = eye.pose();
      eye.reset({ frame: matrix, zoom, pan, course });
    } else if (refit) eye.refit(chart);
    // The telemetry calls the action by the first key of the patch.
    action = Object.keys(patch)[0];
  }
  // Open the address, or keep the last view and tell what was wrong. A first visit
  // tries the same surface without the finer settings, then the landing.
  function open() {
    const requested = decode(location.hash, location.search);
    complaint = '';
    try {
      adopt(requested);
      const way = state.path.bearing != null && eye.wayAt(state.path.bearing);
      if (way) eye.join(way, way);
    } catch ({ message }) {
      if (!state.scene)
        try {
          adopt({ ...requested, tc: '', dir: null, chart: null, pose: null, playing: false });
        } catch {
          adopt(decode(''));
        }
      complaint = `${message} Showing ${state.scene.sig} with its current settings. The incoming link is unchanged.`;
    }
  }
  const show = () => changed(complaint);

  // What the controls can ask for.
  function change(patch) {
    adopt(patch);
    complaint = '';
    show();
  }
  function reset(zoom) {
    hand.stop();
    eye.reset({ frame: state.place?.frame, dir: state.dir, zoom });
  }
  // An angle can be that of a way from a center to the next one of its kind. Play brings the view onto that. To a
  // motion with a name it goes at once.
  function follow(dir) {
    const way = eye.ways().find(({ angle }) => String(angle) === dir);
    if (way) eye.join(way);
    change({ dir, placeId: null, path: way });
    if (!way && state.path.frame && !state.scene.figure) reset(dir && eye.pose().zoom);
  }
  // A flick aims Play, unless that only turns the picture. A strip or a rosette has two ways.
  function aim(angle) {
    const { chart, scene } = state;
    if (chart.along) follow(Math.abs(angle) > 90 ? 'cw' : 'ccw');
    else if (!scene.figure && Math.abs(shortest(angle - (eye.bearing() ?? angle))) > 6)
      change({ dir: String(degrees(angle)), placeId: null });
  }
  function lookAt(placeId) {
    change({ placeId });
    reset();
  }
  function preview(generator) {
    state.preview = generator;
  }

  // One step of everything that moves, by the refreshes of the screen. The moment
  // at which the browser gets round to calling us would shake it.
  let id = 0;
  let time = 0;
  function step(now, beat) {
    const delta = state.paused ? 0 : beat.dt;
    time = (time + delta) % PERIOD; // every copy has come round by then
    const chosen = action; // since the last picture, and not by Play
    const navigating = hand.step(beat.at, beat.dt);
    const shot = eye.expose(beat.dt, navigating);
    if (chosen || navigating) moved = now;
    else if (now - moved > 220) {
      save();
      moved = Infinity;
    }
    const { zoom } = eye.pose();
    const what = action || (state.playing ? 'play' : 'ambient');
    return pictureOf(state, shot, { id: ++id, now, beat, delta, time, zoom, hash: link(), action: what });
  }
  // The account has the picture, and with it the action.
  function told() {
    action = '';
  }

  const fullAddress = () => fullLink(state, eye.pose(), location);
  const controls = { state, eye, hand, change, reset, follow, lookAt, preview, fullAddress };
  return { ...controls, link, save, open, show, step, told };
}
