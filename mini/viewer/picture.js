// The record of one picture. It goes from hand to hand, and each adds its part:
//   viewer.js    id, now, beat, delta, time and action, its moment and what moved, and the
//                zoom and hash that end up in its view
//   camera.js    pose, where the view was in the middle of the exposure, with the center and the
//                radius of its lens on the screen, home, the motion over the walls that it has just
//                crossed, smear, scale and size, for the shader, step, how many pixels it went, and
//                blur, over how many it is spread
//   here         nozzle, how large those of the Jets are, paused, uniforms, what the shader reads of
//                the state, whether it is active, with something that moves, and view, for a report
//   render.js    gpu, its sizes, fineness, beside that of the screen, solved, how far a solve is,
//                wet, whether ink on film was laid anew beside it, and work, with its start and
//                behind, whether the graphics card was still at the one before. The stopwatch adds busy,
//                the last refresh at which it still ran, answered once it is through, and ms and done where
//                the card has a timer
//   main.js      cpuMs
//   meter.js     watched, whether the screen has a word too
//   skips.js     taken, when the browser had it, ms and ticks, how long the one before
//                stood, lost, cause, idle, begun, skips and fps
import { PERIOD } from '../clock.js';

export function pictureOf(state, shot, { hash, zoom, ...tick }) {
  const { print, scene, marks, chart, paused, playing, nozzle } = state;
  // How far the clock of the pattern goes in an exposure, in periods.
  const open = tick.delta / PERIOD;
  // How many pixels a unit of length has where copies are largest, by which the marks go.
  const unit = shot.scale * (chart.largest?.(shot.pose.ball) ?? 1);
  return {
    ...tick,
    ...shot,
    nozzle,
    paused,
    uniforms: { show: +marks, highlight: state.preview + 1, unit, open },
    active: !!((tick.delta && print.animated) || shot.step),
    view: { sig: scene.sig, kind: scene.kind, print: print.id, chart: chart.id, zoom, hash, playing },
  };
}
