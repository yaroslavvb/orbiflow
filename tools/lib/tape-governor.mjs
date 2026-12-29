// tape-governor.mjs — the governor of the levels (src/governor.js createGovernor), told what the page tells it, for the
// GL tape's players (tools/lib/tape-play.mjs, tape-play-clocks.mjs). Without it the governor of a cell heard nothing but
// what a script said once (a level set, a hard motion, a rest), and sample(), where it steps a level down by late frames
// and back up by calm ones, ran in no cell (the tape's review, Sun 13 Dec 2026, F1).
//
// What the page tells it, and from where; a player calls each hook at the same moment of its frame:
//   a load            page-load.js load(): resetForSwitch(), resetWindow(), suppressMotionAdaptation(1500)    atLoad()
//   a zoom step       page-camera.js zoomPattern() and setZoom(): suppressMotionAdaptation(1500)                          zoomStep()
//   a pointer         page-ui-input.js, on the window: a finger down noteTouchActive(true), the last finger up
//                     noteTouchActive(false), a mouse down noteTouchActive(false)                             hand(was, now)
//   a moving frame    page-lod.js, told by the camera's stage before the draw: the lod governor's velEma, the rule of
//                     a hard motion, noteMotion(t, { workloadKey, hardMotion, isFluid }), then scheduleGovRest:
//                     680 ms later, if nothing moves, noteRest(now), and again when that is due (restDueIn)    moved(t, …)
//
// The rule of a hard motion here is a COPY of page-lod.js's (hardMotionOf, below): the tape does not run page-lod.js,
// so a lane that changes the page's rule is seen by no cell, and changes this copy with it. test/gl-tape.test.js sets
// the copy against the page's own text over every input the rule reads, and fails where they part. (The GL tape's
// second look, Sun 13 Dec 2026, G1: the copy read a `cusps` that the players never handed, for they hand the
// surface's `B`, so its clause of a half-plane with a boundary, from a velocity of 0.14, never held.)
//   a still picture   page-loop.js restSnap after a blurred frame: the lod governor starts again from rest   still()
//   every picture     page-fidelity.js afterFrameFidelity: the skip meter counts the picture, then
//                     sample(t, skipRuns, { isFluid })                                                       drawn(t, p, cause)
//
// The skip meter is scripted, as the card's heat is (src/vsync.js runStats is what the page hands sample(): frames,
// shown, skips, clockSkips, inTimeSkips, gpuShownSkips, by). A picture the pacer finds late (p.gap > p.div, not fresh:
// a script's `late` makes one) is a skip of the cause its segment names: 'gpu' (the default: handed over in time and
// shown late, so an in-time skip and a skip the GPU showed late), 'clock' (the browser's frame came late) or 'work' (the
// page's own work was late: a skip and nothing more). `by` is what the cell's meter says, else what the row's browser
// reports: 'shown' where Chrome has Element Timing (not on iOS), 'handover' elsewhere. The inTime and gpuShown counts are
// reported only when `by` is 'shown', as runStats reports them only when it trusts the screen's word.
//
// What it does not mirror: the lod governor's velEma is measured on the hyperbolic plane only (only there does the rule
// of a hard motion read it); its start again from rest is taken at the first still picture after a moving one
// (page-loop.js restSnap needs a blurred last frame, which a moving fluid has); the brush's pointer is not a touch; a
// skip is counted only where the script made a picture late; the page's other calls (a chart or a print changed, a tab,
// a wake: resetWindow and suppressMotionAdaptation again) have no cell.

import { straightRim } from '../../src/chart-kinds.js';

/** What the row's browser would hand the governor as `by` when the screen's word is trusted: Chrome off iOS has it. */
export function meterByOf(dev) {
  const ua = String((dev && dev.ua) || '');
  return /Chrome\//.test(ua) && !/CriOS|iPad|iPhone/.test(ua) ? 'shown' : 'handover';
}

/** A skip meter as src/vsync.js runStats reports one, scripted: count(late, cause) once a picture. */
export function createSkipMeter(by) {
  if (by !== 'shown' && by !== 'handover' && by !== 'clock') throw new Error('tape-governor: a meter is by shown, handover or clock, not ' + by);
  let frames = 0, shown = 0, skips = 0, clockSkips = 0, inTime = 0, gpuShown = 0;
  return {
    by,
    count(late, cause = 'gpu') {
      frames++;
      if (by === 'shown') shown++;
      if (!late) return;
      skips++;
      if (cause === 'clock') clockSkips++;
      else if (cause === 'gpu') { inTime++; gpuShown++; }
      else if (cause !== 'work') throw new Error('tape-governor: a skip is of the gpu, the clock or the work, not ' + cause);
    },
    stats: () => ({
      frames, shown, skips, clockSkips, inTimeSkips: by === 'shown' ? inTime : 0, gpuShownSkips: by === 'shown' ? gpuShown : 0, by,
    }),
  };
}

/**
 * The rule of a hard motion, a copy of src/page-lod.js's (`const hardMotion = (…)`), read with the
 * page's names: `kind` m.kind, `chart` chartKind (the H chart), `isFluid` fluidy(), `B` m.st.B (the surface's count of
 * boundaries, not of its cusps: ∞∞∞ has none, 22∞ one), `velEma` lodGov.velEma.
 */
export function hardMotionOf({ kind, chart, isFluid, B, velEma }) {
  return (
    (kind === 'H' && straightRim(chart) && (velEma >= 0.20 || ((B || 0) > 0 && velEma >= 0.14)))
    || (kind === 'H' && isFluid && chart !== 'disc' && velEma >= 0.28)
  );
}

/** What a player hands moved(), each of them, and nothing else: a copy out of step with its players throws at once. */
export const MOVED_KEYS = Object.freeze(['kind', 'chart', 'deltaH', 'stepSec', 'Rpx', 'B']);

/**
 * The hooks of one cell. `governor`: the cell's createGovernor. `page`: the stand-in page (its clock, timers and marks).
 * `isFluid`: page-ask.js fluidy() (the Fluid, the Jets, the Ripples). `by`: the meter's. `workloadKey`: page-lod.js's key
 * of the surface, chart and print. `genLog`: the played tree's src/vendor/motion/motion-60hz.js genLog.
 */
export function pageGovernor({ governor, page, isFluid, by, workloadKey, genLog }) {
  const meter = createSkipMeter(by);
  let velEma = 0, restTimer = 0, moving = () => false;
  const said = (what, went) => {
    if (went) page.mark(`the governor ${what}: level ${governor.tier}, ${governor.mode}, ${governor.snapshot().reason}`);
    return went;
  };
  return {
    meter,
    /** page-load.js load(), at its start. */
    atLoad() {
      said('is told of a load', governor.resetForSwitch());
      governor.resetWindow();
      governor.suppressMotionAdaptation(1500);
    },
    /** page-camera.js zoomPattern() and setZoom(): each step of a zoom. */
    zoomStep() { governor.suppressMotionAdaptation(1500); },
    /** page-ui-input.js: the pointers that go down and up as one hand gives way to the next. */
    hand(was, now) {
      if (now === 'touch' && was !== 'touch') said('hears a finger down', governor.noteTouchActive(true));
      else if (was === 'touch' && now !== 'touch') said('hears the last finger up', governor.noteTouchActive(false));
      if (now === 'mouse' && was !== 'mouse') said('hears a mouse down', governor.noteTouchActive(false));
    },
    /** What the rest timer asks when it fires: is anything moving (a hand held, Play, a glide)? */
    setMoving(fn) { moving = fn; },
    /**
     * page-lod.js, a frame in which the camera moved (didMove, and a step of time): the lod governor's velEma, the rule
     * of a hard motion, noteMotion, and the rest timer. `kind`: H, E or S; `chart`: the H chart (disc, uhp, band, klein, a radial one);
     * `deltaH`: the frame's hyperbolic step (a PSU spinor), `stepSec` its time; `B`: the surface's m.st.B.
     */
    moved(t, m) {
      const keys = Object.keys(m);
      if (keys.length !== MOVED_KEYS.length || keys.some((k) => !MOVED_KEYS.includes(k))) throw new Error(`tape-governor: moved() takes ${MOVED_KEYS.join(', ')}, and was handed ${keys.join(', ')}`);
      const { kind, chart, deltaH, stepSec, Rpx, B } = m;
      if (kind === 'H' && deltaH && stepSec > 1e-6) {
        const X = genLog(deltaH, stepSec), vMag = Math.hypot(X.br, X.bi);
        const vNorm = Math.min(1.5, Math.max((2 * vMag) / 10, (vMag * Rpx) / 1200));
        velEma = vNorm > velEma ? 0.7 * vNorm + 0.3 * velEma : 0.35 * vNorm + 0.65 * velEma;
      }
      const hardMotion = hardMotionOf({ kind, chart, isFluid, B, velEma });
      said(`is told of a${hardMotion ? ' hard' : ''} motion`, governor.noteMotion(t, { workloadKey, hardMotion, isFluid }));
      // (scheduleGovRest: the page's timer, on the page's clock)
      globalThis.clearTimeout(restTimer);
      restTimer = globalThis.setTimeout(function ask() {
        restTimer = 0;
        if (moving()) return;
        const now = globalThis.performance.now(), went = governor.noteRest(now, { runs: isFluid });
        said('is told of a rest', went);
        // (a governor of before Mon 28 Dec 2026 does not say when)
        const due = went ? Infinity : governor.restDueIn?.(now, { runs: isFluid }) ?? Infinity;
        if (due < Infinity) restTimer = globalThis.setTimeout(ask, due + 20);
      }, 680);
    },
    /** The first still picture after a moving one: the lod governor starts again from rest. */
    still() { velEma = 0; },
    /** After a picture is drawn: the meter counts it, then the governor samples. */
    drawn(t, p, cause) {
      meter.count(!!(p && !p.fresh && p.gap > p.div), cause);
      said('samples the late frames', governor.sample(t, meter, { isFluid }));
    },
  };
}
