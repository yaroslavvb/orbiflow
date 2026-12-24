// What the model of eye.js says of a side, for the motion that is set.
import { aim } from './aim.js';
import { edgeOf, ghostsOf } from './eye.js';
import { steady, wheel } from './motion.js';
import { shapeOf } from './shutter.js';

/** How many refreshes a picture of a side stands, on a screen of so many a second. */
export const standsFor = ({ rate }, hz) => Math.max(1, Math.round(hz / rate));
/** Pictures a second that the screen can show of those that a side asks for. */
export const rateOf = (shutter, hz) => hz / standsFor(shutter, hz);

/** The shutter of a side for a steady motion, with the numbers that a rule by the speed comes to. */
export function settle(state, side, hz, look, curve) {
  const rate = rateOf(state[side], hz);
  const now = steady(state, look).map((x) => x / rate);
  const dot = state.kind === 'spin' ? [0, (wheel * look.rim) / look.unit] : [0, 0];
  return { ...aim(state[side], { now, dot, moves: state.dot === 'moves', curve }, look), rate };
}

// The ghosts for an eye that goes with the dot, and for one that rests. On a wheel they are those of the worst place on
// the line from rim to rim through the dot.
const worst = (kind, places, ghosts) =>
  kind === 'spin' ? Math.max(...Array.from({ length: places }, (_, i) => ghosts(((2 * i) / (places - 1) - 1) / wheel))) : ghosts(1);
function ghosts(kind, shutter, moves, places) {
  const { step, rate } = shutter;
  const at = { guess: moves ? step : 0, dot: step, rate };
  return {
    tracked: worst(kind, places, (x) => ghostsOf(shutter, { ...at, step: x * step, eye: step })),
    still: worst(kind, 2, (x) => ghostsOf(shutter, { ...at, step: x * step })),
  };
}

export function predict(state, side, hz, look, curve) {
  const shutter = settle(state, side, hz, look, curve);
  const { rate, step, blur } = shutter;
  const moves = state.dot === 'moves';
  return { rate, step, blur, edge: edgeOf(shutter, { step, guess: moves ? step : 0 }), ...ghosts(state.kind, shutter, moves, 13) };
}

/** The steps at which the least blur is worked out, in pixels. In between it goes along. */
const steps = [3, 6, 12, 24, 48, 96, 192];
/**
 * For each step the least blur that keeps the ghosts under the line, whether the eye follows or not. A shutter that
 * counts on an eye that follows is let off for one that does not.
 */
export function* least(state, side, hz) {
  const moves = state.dot === 'moves';
  const shutter = { ...state[side], follow: moves ? state[side].follow : 0, rate: rateOf(state[side], hz) };
  const most = (step, blur) => {
    const { tracked, still } = ghosts(state.kind, { ...shutter, ...shapeOf(blur), step }, moves, 9);
    return moves ? Math.max(tracked, shutter.follow ? 0 : still) : still;
  };
  const curve = [];
  for (const step of steps) {
    let [low, high] = most(step, 0) > state.most ? [0, 2] : [0, 0];
    while (high - low > 0.03) {
      yield; // it takes some hundredths of a second, and pictures come in between
      const middle = (low + high) / 2;
      if (most(step, middle) > state.most) low = middle;
      else high = middle;
    }
    curve.push([step, high]);
  }
  return curve;
}
/** The ghosts that a pair of eyes let pass, by what they chose: points [step, blur] for eyes that rest. */
export function lineOf(points, state, side, hz) {
  const shutter = { ...state[side], follow: 0, rate: rateOf(state[side], hz) };
  const all = points.map(([step, blur]) => ghosts(state.kind, { ...shutter, ...shapeOf(blur), step }, false, 9).still);
  return all.sort((a, b) => a - b)[all.length >> 1];
}
