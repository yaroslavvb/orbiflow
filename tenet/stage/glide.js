// glide.js — where the picture still goes when the hand has let it go: the rest of a notch of the wheel, and the run after a
// flick or a pinch. How long and how fast is Orbiflow's own rule (src/release.js, and for the notch src/pattern-gestures.js). No DOM here.
import { CATCH_SPEED, RUN_END, RUN_MIN, RUN_TAU, TWIN_LIFT, TWIN_SLIDES, ZOOM_RUN_TAU, createTwinTracker, flingVelocity, stepCoastingTail, trimTrail, twinReleaseVelocities, twinWindow } from '../../src/release.js';

const STAGE = 52, LEAST = 1e-3, TRAIL = 140; // a notch goes out through three stages of so many milliseconds each; the rest of it that is not worth a picture, as a logarithm; how long the way of the hand is kept
const ALONE = 120;  // after so many milliseconds the finger that stayed is a hand of its own, and may flick

export function createGlide() {
  const two = createTwinTracker();
  let notch = [0, 0, 0], run = null, trail = [], left = null; // `left`: when the first of two fingers has left, and the run that the two leave behind
  const slides = (x, y) => ({ x, y, z: 0, reach: 0 }), zooms = (z, reach) => ({ x: 0, y: 0, z, reach });
  return {
    get on() { return !!run || notch.some(Boolean); }, get runs() { return !!run; },
    /** Whether it still runs so fast that a press can only mean to stop it. */
    get fast() { return !!run && Math.max(Math.hypot(run.x, run.y), Math.abs(run.z) * run.reach) > CATCH_SPEED; },
    stop() { notch = [0, 0, 0]; run = left = null; trail = []; two.reset(); },
    /** Zoom by so much more, as a logarithm. */
    zoom(by) { run = null; notch[0] += by; },
    /** The hand that pulls the picture is here, in points of the page, at a time in milliseconds. */
    hand(x, y, t) { trail.push({ x, y, t, s: t }); trimTrail(trail, t, TRAIL); },
    /** It lets go. The picture runs on when it was fast enough. Of two fingers that leave together the run is that of both. */
    letGo(t) {
      const since = left ? t - left.t : Infinity, v = since > ALONE && flingVelocity(trail, t, { min: RUN_MIN });
      run = since < TWIN_LIFT ? left.run : v ? slides(v.vx, v.vy) : null; trail = []; left = null;
    },
    /** Two fingers hold the picture, at a and at b; the one called `id` has moved. */
    pair(a, b, t, id) { two.mark(...a, ...b, t, id); },
    /** One of the two leaves. They leave a zoom behind, or a slide, or nothing. `reach`: how far it is to a corner, in points.
     *  Returns the point that a zoom leaves where it is: the one that stood still between the fingers. */
    part(t, reach) {
      two.finish();
      const w = twinWindow(two.trail, { now: t }), z = twinReleaseVelocities(two.trail, { now: t, allowSpin: false })?.z;
      const slid = w && w.slid > TWIN_SLIDES * Math.max(w.parted, w.arc) && w.slid > RUN_MIN * w.dt;
      left = { t, run: z ? zooms(z, reach) : slid ? slides(w.sx / w.dt, w.sy / w.dt) : null }; trail = []; two.reset();
      const s = z && w.end.d / w.first.d;
      return z ? [(s * w.first.x - w.end.x) / (s - 1), (s * w.first.y - w.end.y) / (s - 1)] : null;
    },
    /** A pinch on a trackpad lets go: it zooms on at so much a millisecond, as a logarithm. */
    pinched(z, reach) { run = zooms(z, reach); },
    /** The next picture comes `ms` after the last: by how much it zooms, as a logarithm, and how far it slides, in points of the page. */
    step(ms) {
      const go = { zoom: 0, x: 0, y: 0 };
      if (run) {
        const speed = run.z ? Math.abs(run.z) * run.reach : Math.hypot(run.x, run.y), { k, far } = stepCoastingTail(run, speed, ms, run.z ? ZOOM_RUN_TAU : RUN_TAU, 'tail', RUN_END);
        go.zoom = run.z * far; go.x = run.x * far; go.y = run.y * far; run.x *= k; run.y *= k; run.z *= k;
        if (run.tail === 1 || !(speed * k > 0)) run = null;
      }
      if (notch.some(Boolean)) {
        const part = 1 - Math.exp(-ms / STAGE);
        let out = 0;
        notch = notch.map((v) => { const all = v + out; out = all * part; return all - out; });
        go.zoom += out;
        if (notch.reduce((sum, v) => sum + Math.abs(v), 0) < LEAST) { go.zoom += notch[0] + notch[1] + notch[2]; notch = [0, 0, 0]; }
      }
      return go;
    },
  };
}
