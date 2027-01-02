// A surface under a hand, drawn by one or two of Mini's renderers. Everything that moves is Mini's: its camera, its hand
// and its Play. Nothing here counts pictures, and nothing is reported.
import { camera } from '../mini/camera.js';
import { PERIOD } from '../mini/clock.js';
import { fold } from '../mini/fold.js';
import { input } from '../mini/input.js';
import { through } from '../mini/lens.js';
import { ORIGIN, apply, flip, mul } from '../mini/math.js';
import { player } from '../mini/play.js';
import { renderer } from '../mini/render.js';
import { handover, pacing } from '../mini/timing.js';
import { usual } from '../mini/viewer/link.js';
import { pictureOf } from '../mini/viewer/picture.js';
import { update } from '../mini/viewer/state.js';
import { live, patternOf } from './patterns.js';

const settings = () => ({ tc: '', dir: null, playing: false, paused: false, marks: false, rate: 1, nozzle: usual.nozzle, time: 0 });

/** One surface in a canvas, without a hand, for a still. */
export function easel(canvas) {
  const state = {}, display = renderer(canvas, () => {});
  const eye = camera(canvas, state, () => {});
  let id = 0;
  return {
    state, eye, display, canvas,
    // A page may have only so many of these. Let go of the card's memory at once.
    forget: () => canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(),
    show({ sig, print, chart, marks = false, zoom = 1, pose }) {
      const next = update(state, { ...settings(), sig, print, chart, marks });
      display.configure(next);
      Object.assign(state, next);
      eye.resize(0);
      eye.reset(pose ?? {});
      if (zoom !== 1) eye.zoom(zoom);
      this.draw();
    },
    draw() {
      const shot = eye.expose();
      const picture = pictureOf(state, shot, { id: ++id, now: id * 2000, beat: {}, delta: 0, time: 0, zoom: 1, hash: '', action: '' });
      display.draw(picture);
      return picture;
    },
  };
}

/**
 * The lab's two pictures. `first` takes the hand. The second shows the same view under another pattern, or the first one's
 * mirror image. told: called when the view comes to rest.
 */
export function stand(first, second, { told = () => {}, poked = () => false } = {}) {
  const state = {}, A = renderer(first, () => {});
  let B = null, beside = null; // { print } or { mirror: true }
  const eye = camera(first, state, () => {});
  const play = player(state, eye);
  const reset = (zoom) => { hand.stop(); eye.reset({ zoom }); play.begin(); };
  const hand = input(first, state, eye, { reset, aim: () => {} });

  function adopt(patch) {
    const next = update(state, state.scene ? patch : { ...settings(), ...patch });
    A.configure(next);
    const { scene, chart } = state;
    Object.assign(state, next);
    if (scene !== next.scene) { eye.reset({}); play.begin(); }
    else if (chart.id !== next.chart.id) eye.refit(chart);
    if (patch.playing) play.take();
    pair();
  }
  function pair() {
    if (!beside) return;
    B ??= renderer(second, () => {});
    B.configure({ ...state, print: beside.mirror ? state.print : patternOf(beside.print) });
  }
  function compare(what) { beside = what; pair(); }

  /** See the other side: the whole picture in a mirror that stands upright in its middle. */
  function flipped(pose) {
    const M = flip(-1, 1);
    return { ...pose, matrix: mul(pose.matrix, M), copy: pose.copy.with(3, -pose.copy[3]) };
  }
  const mirror = () => eye.reset(flipped(eye.pose()));

  /** The place of the cell that is under a place of the canvas, or nothing beside the picture. */
  function under(spot) {
    const view = eye.view(), z = through(view, spot);
    if (state.chart.edge(z) < 0.01) return null;
    const p = apply(view.matrix, state.chart.toModel(z, view.ball));
    const home = fold(state.scene, null, { matrix: state.scene.G.lift(state.scene.G.norm(p)) }).matrix;
    return apply(home, ORIGIN);
  }

  let id = 0, moved = Infinity, picture, spare;
  function draw(now, beat) {
    if (document.hidden) return;
    const start = performance.now();
    const navigating = hand.step(beat.at, beat.dt);
    play.step(beat.dt, navigating);
    const shot = eye.expose();
    if (navigating || shot.step) moved = now;
    else if (now - moved > 250) { moved = Infinity; told(); }
    picture = pictureOf(state, shot, { id: ++id, now, beat, delta: 0, time: 0, zoom: eye.pose().zoom, hash: '', action: '' });
    A.draw(picture);
    if (beside && second.clientWidth) {
      const pose = beside.mirror ? flipped(picture.pose) : picture.pose;
      B.draw({ ...picture, pose, smear: beside.mirror ? () => [] : picture.smear });
    }
    poked(picture);
    picture.cpuMs = performance.now() - start;
  }
  const pacer = pacing(), schedule = handover(draw, () => {});
  let on = true;
  function tick(now) {
    requestAnimationFrame(tick);
    if (!on) return;
    const beat = pacer.step(now, spare);
    spare = A.poll(beat.refresh) && picture?.cpuMs < 8;
    if (beside) B.poll(beat.refresh);
    schedule(now, beat);
  }
  requestAnimationFrame(tick);
  document.addEventListener('visibilitychange', () => { pacer.rest(); hand.stop(true); });
  new ResizeObserver(() => eye.resize(0)).observe(first);
  return {
    state, eye, adopt, compare, mirror, reset, under, play,
    changed() { live.version++; },
    watch(seen) { if (on !== seen) pacer.rest(); on = seen; },
    period: PERIOD,
  };
}
