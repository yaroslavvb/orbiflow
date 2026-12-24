// What is on the screen, and the only ways to change it. The controls, the hand, the
// address and the console all come through here.
import { camera } from './camera.js';
import { PERIOD } from './clock.js';
import { input } from './input.js';
import { degrees, shortest } from './math.js';
import { decode, encode, fullLink } from './viewer/link.js';
import { pictureOf } from './viewer/picture.js';
import { update } from './viewer/state.js';

// The display gets every new state. Call rebuilt when it has built new shaders for one,
// and changed when the controls have to catch up.
export function viewer(canvas, display, { rebuilt, changed }) {
  const state = {};
  const eye = camera(canvas, state, happened);
  const hand = input(canvas, state, eye, { reset, aim });

  // The last thing that happened is the action of the next picture.
  let action = '';
  function happened(event) {
    action = event;
  }
  const link = () => encode(state, eye.pose());

  // The address follows the view once it comes to rest, here and after a slider. The browser
  // redraws its own bar for each new address, which would show in a moving picture. An
  // address that could not be opened stays for the user to correct, until they
  // choose something else.
  let moved = 0;
  let stale; // whether the address is behind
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
    if (display.configure(next)) rebuilt();
    const { scene, chart, tc } = state;
    Object.assign(state, next);
    const assigned = tc?.shifts !== next.tc.shifts;
    const refit = chart?.id !== next.chart.id || 'chartParam' in patch;
    if (assigned || refit || patch.playing) hand.stop();
    if (scene !== next.scene) eye.reset(patch);
    else if (assigned) {
      // The camera stays where it is, now in the copy that has no shift and no delay.
      const { matrix, zoom, pan } = eye.pose();
      eye.reset({ frame: matrix, zoom, pan });
    } else if (refit) eye.refit(chart);
    // The telemetry calls the action by the first key of the patch.
    happened(Object.keys(patch)[0]);
  }
  // Open the address, or keep the last view and tell what was wrong. A first visit
  // tries the same surface without the finer settings, then the landing.
  function open() {
    const requested = decode(location.hash, location.search);
    complaint = '';
    try {
      adopt(requested);
    } catch ({ message }) {
      if (!state.scene)
        try {
          adopt({ ...requested, tc: '', dir: null, chart: null, pose: null, playing: false });
        } catch {
          adopt(decode(''));
        }
      complaint = `${message} Showing ${state.scene.sig} with its current settings. The incoming link is unchanged.`;
    }
    return complaint;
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
    save();
  }
  function follow(dir) {
    change({ dir, placeId: null });
    if (state.path.bearing == null) reset(dir && eye.pose().zoom);
  }
  // A flick aims Play, unless that only turns the picture.
  function aim(angle) {
    if (Math.abs(shortest(angle - (eye.bearing() ?? angle))) > 6) follow(String(degrees(angle)));
  }
  function lookAt(placeId) {
    change({ placeId });
    reset();
    show();
  }
  function preview(generator) {
    state.preview = generator;
  }

  // One step of everything that moves, by the refreshes of the screen. The moment
  // at which the browser gets round to calling us would shake it.
  let id = 0;
  let time = 0;
  function step(now, beat, choose) {
    const delta = state.paused ? 0 : beat.dt;
    time = (time + delta) % PERIOD; // every copy has come round by then
    const chosen = action; // since the last picture, and not by Play
    const navigating = hand.step(beat.at, beat.dt);
    const instants = delta && state.print.instants;
    const shot = eye.expose(beat.dt, choose, { navigating, instants });
    if (chosen || navigating) [moved, stale] = [now, true];
    else if (stale && now - moved > 220) {
      save();
      stale = false;
    }
    return pictureOf(state, shot, {
      id: ++id,
      now,
      beat,
      delta,
      time,
      zoom: eye.pose().zoom,
      hash: link(),
      action: action || (state.playing ? 'play' : 'ambient'),
    });
  }
  // The account has the picture, and with it the action.
  function told() {
    action = '';
  }

  const fullAddress = () => fullLink(state, eye.pose(), location);
  const controls = { state, eye, hand, change, reset, follow, lookAt, preview, fullAddress };
  return { ...controls, link, save, open, show, step, told };
}
