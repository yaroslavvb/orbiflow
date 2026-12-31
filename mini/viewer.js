// What is on the screen, and the only ways to change it. The controls, the hand, the
// address and the console all come through here.
import { camera } from './camera.js';
import { PERIOD } from './clock.js';
import { inFull, poseIn } from './full.js';
import { input } from './input.js';
import { angleBetween, bearingOf, degrees } from './math.js';
import { player } from './play.js';
import { decode, encode, fullApp, fullLink } from './viewer/link.js';
import { pictureOf } from './viewer/picture.js';
import { update } from './viewer/state.js';

// The display gets every new state and every picture. Call changed when the controls have to catch up.
export function viewer(canvas, display, changed) {
  const state = {};
  // The last thing that happened, for the next picture to tell. Play goes on in every picture, so it does not take
  // the word from a choice.
  let action = 'ambient';
  function tell(what) {
    if (what !== 'play' || action === 'ambient') action = what;
  }
  const eye = camera(canvas, state, tell);
  const play = player(state, eye);
  const hand = input(canvas, state, eye, { reset, aim });
  const said = (pose) => ({ ...state, dir: play.dirNow(), way: play.wayNow(pose) });
  const link = () => encode(said(), eye.pose());
  // The full app may have what is missing here, so it gets a link that was refused as it is.
  function fullAddress(pose = eye.unpanned()) {
    if (complaint) return fullApp(location) + location.hash;
    return fullLink(said(pose), inFull(eye.room(), state, pose), location);
  }

  // The address follows once the view has come to rest, after a hand as after a choice. The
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

  // Put the view down somewhere. Play begins anew from there.
  function stand(where) {
    eye.reset(where);
    play.begin();
  }

  // Replace the view only when its surface, constraints and shader all work.
  function adopt(patch) {
    const next = update(state, patch);
    display.configure(next);
    const { scene, chart, tc, path } = state;
    Object.assign(state, next);
    const assigned = tc !== next.tc;
    const refit = chart?.id !== next.chart.id;
    if (assigned || refit || patch.playing) hand.stop();
    if (scene !== next.scene || patch.camera) stand(poseIn(eye.room(), state, patch.camera));
    else {
      if (refit) eye.refit(chart);
      // The camera stays where it is, now in the copy that has no shift and no delay, and Play goes on.
      const { copy, ...rest } = eye.pose();
      if (assigned) eye.reset(rest);
    }
    if (path !== next.path) play.take();
    // The line that nobody chose takes the picture to the left whenever Play starts, however a hand has turned it.
    else if (patch.playing && next.path.toLeft) play.setOut();
    // The telemetry calls the action by the first key of the patch.
    action = Object.keys(patch)[0];
  }
  // Open the address, or at least its surface, and tell what was wrong. A symbol that is none
  // leaves the last view, or on a first visit the landing.
  function open() {
    const requested = decode(location.hash);
    complaint = '';
    try {
      const { way } = requested.camera;
      adopt(requested);
      state.path = play.wayHere() ?? state.path;
      // After a flick the full app goes along no copy of its path, and then we go straight that way.
      if (!play.take(way) && way) adopt({ dir: String(degrees(bearingOf(way))) });
    } catch ({ message }) {
      try {
        adopt({ ...requested, tc: '' });
      } catch {
        if (!state.scene) adopt(decode(''));
      }
      complaint = `${message} Showing ${state.scene.sig} with its current settings. The incoming link is unchanged.`;
    }
    return complaint;
  }

  // What the controls can ask for.
  function change(patch) {
    adopt(patch);
    complaint = '';
    changed();
  }
  function reset(zoom) {
    hand.stop();
    stand({ zoom });
  }
  // An angle can be that of a way from a center to the next one of its kind. Play brings the view onto that. To a
  // motion with a name it goes at once.
  function follow(dir) {
    const way = play.ways().find(({ angle }) => String(angle) === dir);
    if (way) play.join(way); // while the state has the old path, for the view may stand on that
    change({ dir, placeId: null, path: way });
    if (!way && state.path.frame && !state.scene.figure) reset(dir ? eye.pose().zoom : undefined);
  }
  // A flick aims Play, unless that only turns the picture. What goes only two ways takes the nearer one.
  function aim(angle) {
    if (state.scene.figure || angleBetween(angle, play.bearing() ?? angle) > 6)
      change({ dir: String(degrees(angle)), placeId: null });
  }
  function preview(generator) {
    state.preview = generator;
  }

  // Draw one step of everything that moves, by the refreshes of the screen. The moment
  // at which the browser gets round to calling us would shake it.
  let id = 0;
  function step(now, beat) {
    const delta = state.paused ? 0 : beat.dt;
    const time = (state.time = (state.time + delta) % PERIOD); // every copy has come round by then
    const chosen = action !== 'ambient'; // since the last picture, and not by Play
    const navigating = hand.step(beat.at, beat.dt);
    play.step(beat.dt, navigating);
    const shot = eye.expose();
    if (chosen || navigating) moved = now;
    else if (now - moved > 220) {
      moved = Infinity;
      save();
    }
    const { zoom } = eye.pose();
    const picture = pictureOf(state, shot, { id: ++id, now, beat, delta, time, zoom, hash: link(), action });
    display.draw(picture);
    // The pictures of a solve do not count, so the first one after it tells of the action too.
    if (!(picture.solved < 1)) action = 'ambient';
    return picture;
  }

  return { state, eye, play, hand, link, fullAddress, save, open, change, reset, follow, preview, step };
}
