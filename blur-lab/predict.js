// What the model of eye.js says of a shutter, for the motion that is set: how wide it draws an edge, and what ghosts it
// leaves. And the other way round, the number that a shutter leaves open.
//
// A wheel has many places to ask for, and one of them takes up to a millisecond. So these are generators, which stop
// after each place, and desk.js runs them between the pictures.
import { aim } from './aim.js';
import { edgeOf, ghostsOf, tooFast } from './eye.js';
import { steady, wheel } from './motion.js';
import { speeds } from './settings.js';
import { along, openIn, shapeOf } from './shutter.js';

/** How many refreshes a picture of a side stands, on a screen of so many a second. */
export const standsFor = ({ rate }, hz) => Math.max(1, Math.round(hz / rate));
/** Pictures a second that the screen can show of those that a side asks for. */
export const rateOf = (shutter, hz) => hz / standsFor(shutter, hz);
/** Those of a screen that is fast enough. The numbers and Eye view can have them on any. */
export const askedOf = (shutter, hz) => (hz < 0.9 * shutter.rate ? shutter.rate : rateOf(shutter, hz));

/** The ghosts that a pair of eyes lets pass at a speed, in just-noticeable differences. `mine` has points [speed, ghosts]. */
export const passes = ({ mine }, speed) => (mine.length ? along(mine, speed) : usual);
export const usual = 8; // where Orbiflow's own meter begins to count (GHOST_COUNT_JND in src/ghost-model.js)
/** What is over the line. What lies on it is not. */
export const strong = (ghosts, line) => ghosts > 1.01 * line;

/**
 * Places of the pattern: what part of the way of the dot each goes, how many pixels it is from the dot, and how large a
 * cell is there. A flat slide takes them all along alike. Some count only for an eye that `rests`, for that looks anywhere.
 */
function placesOf({ kind }, { k, rim, unit, size, cell }) {
  const parts = (n, make) => Array.from({ length: n }, (_, i) => make(i / (n - 1))).flat();
  const at = (pixels) => cell * (k ? 1 - (pixels / unit) ** 2 : 1); // so far from the middle
  const visible = k ? 0.9 * unit : Infinity; // closer to the rim of the disc everything is too small
  // On a wheel those on the line from rim to rim through the dot, and those from the rim out to a corner of the window.
  // Twice as far out is twice as fast.
  if (kind === 'spin') {
    const end = Math.min(1, visible / rim);
    const corner = Math.min(visible, Math.hypot(...size) / 2) / rim;
    const beyond = corner <= 1 ? [] : [1, 2, 3, 4].map((n) => 1 + (n / 4) * (corner - 1)).map((x) => ({ part: x / wheel, size: at(x * rim), rests: true }));
    return [...parts(13, (t) => [end * (2 * t - 1)]).map((x) => ({ part: x / wheel, aside: Math.abs(x - wheel) * rim, size: at(x * rim) })), ...beyond];
  }
  if (!k) return [{ part: 1, aside: 0, size: cell }];
  // On the disc a slide goes slower before and behind the middle, and faster beside it.
  const far = Math.min(visible, Math.hypot(...size) / 2) / unit;
  return parts(5, (t) => [1 - (t * far) ** 2, 1 + (t * far) ** 2].map((part) => ({ part, aside: t * far * unit, size: at(t * far * unit) })));
}
/** What the pictures are made of. */
const printOf = ({ lines }) => (lines ? 'lines' : 'jets');
/** A motion as the sums need it. `moves`: the shutter takes the eye to go with the dot. */
const sceneOf = (state, look) => ({ moves: state.dot === 'moves', print: printOf(state), places: placesOf(state, look) });

/** What an eye that goes with the dot sees at one of these places, or one that rests. */
const seenAt = ({ part, aside, size }, shutter, { moves, print }, step, tracks) =>
  ghostsOf(shutter, { ...{ print, size, dot: step, rate: shutter.rate }, step: part * step, eye: tracks ? step : 0, guess: moves ? step : 0, aside: tracks ? aside : 0 });

const placesFor = ({ places }, tracks) => places.filter(({ rests }) => !(rests && tracks));
function* worst(shutter, scene, step, tracks) {
  let most = 0;
  for (const place of placesFor(scene, tracks)) {
    most = Math.max(most, seenAt(place, shutter, scene, step, tracks));
    yield;
  }
  return most;
}
/** Whether they are over a line somewhere. */
function* over(line, shutter, scene, step, tracks) {
  for (const place of placesFor(scene, tracks)) {
    if (seenAt(place, shutter, scene, step, tracks) > line) return true;
    yield;
  }
  return false;
}

/** The border between a number that will do and one that would be better, and whether anything does. */
function* border(does, better, fails) {
  if (!(yield* fails(better))) return [better, true];
  if (yield* fails(does)) return [does, false];
  while (Math.abs(does - better) > 0.02) {
    const middle = (does + better) / 2;
    if (yield* fails(middle)) better = middle;
    else does = middle;
  }
  return [does, true];
}
/**
 * The number that a shutter leaves open, for a step: the least blur, or the most that can be left out for the eye. Eyes
 * at rest count as far as the shutter does not go by one that tracks, and as far as it does a whole frame costs that eye
 * nothing.
 */
function* solve(shutter, scene, step, line) {
  if (openIn(shutter) === 'follow')
    return yield* border(0, 1, (follow) => over(line, { ...shutter, ...shapeOf(shutter.blur), follow }, scene, step, false));
  return yield* border(2, shutter.follow, function* (blur) {
    const it = { ...shutter, ...shapeOf(blur) };
    if (!scene.moves) return yield* over(line, it, scene, step, false);
    return (yield* over(line, it, scene, step, true)) || (yield* over(line / Math.max(1e-6, 1 - it.follow), it, scene, step, false));
  });
}

/** A shutter as it is at the speed that is set. `curve` has the number that it leaves open. */
export function settle(state, shutter, look, curve) {
  const now = steady(state, look).map((x) => x / shutter.rate);
  const dot = state.kind === 'spin' ? [0, (wheel * look.rim) / look.unit] : [0, 0];
  return aim(shutter, { now, dot, moves: state.dot === 'moves', curve, ahead: true }, look);
}
/**
 * Its numbers there: the edge that an eye which tracks gets in pixels, its ghosts and those of an eye at rest. `point`
 * is what it leaves open, as [step, number, whether that is enough].
 */
export function* judge(state, shutter, look) {
  const scene = sceneOf(state, look);
  const step = state.speed / shutter.rate;
  const point = openIn(shutter) && [step, ...(yield* solve(shutter, scene, step, passes(state, state.speed)))];
  const it = settle(state, shutter, look, point && [point]);
  return {
    ...{ blur: it.blur, follow: it.follow, point },
    edge: edgeOf(it, { step, guess: scene.moves ? step : 0, print: scene.print }),
    tracked: yield* worst(it, scene, step, true),
    still: yield* worst(it, scene, step, false),
  };
}
/** The fastest dot that an eye can keep up with, in pixels a second. A slide goes over all of the window, for the panel can go. */
export function limitOf({ kind, angle }, { size, page = size, rim }) {
  if (kind === 'spin') return tooFast(kind, 2 * Math.PI * wheel * rim);
  if (kind === 'hand') return tooFast(kind, Infinity); // the eye goes with the finger, to and fro
  const turn = (angle * Math.PI) / 180;
  return tooFast(kind, Math.min(page[0] / Math.abs(Math.cos(turn)), page[1] / Math.abs(Math.sin(turn))));
}
/**
 * The sharpest of some answers that has no strong ghosts: for an eye that tracks, and for one that may rest as well. Of
 * those that are as sharp it is the one with the fewest ghosts. Either is its place in the list, or -1.
 */
export function sharpest(answers, line) {
  function best(rests) {
    const good = answers.filter(({ tracked, still }) => !strong(tracked, line) && !(rests && strong(still, line)));
    const edge = Math.min(...good.map((one) => one.edge));
    const count = ({ tracked, still }) => Math.round(tracked) + (rests ? 1 : 0.001) * Math.round(still);
    const [first] = good.filter((one) => one.edge <= 1.01 * edge).sort((p, q) => count(p) - count(q));
    return answers.indexOf(first);
  }
  return { tracked: best(false), still: best(true) };
}
/** The ghosts for an eye on the dot, as Find my numbers asks for it: one that goes with it, or rests in the middle. */
export function* atDot(state, shutter, look) {
  const scene = sceneOf(state, look);
  const [it, step] = [settle(state, shutter, look), state.speed / shutter.rate];
  return scene.moves ? yield* worst(it, scene, step, true) : seenAt({ part: 1, aside: 0, size: look.cell }, it, scene, step, false);
}
/**
 * The line of a pair of eyes, from the blur that they needed at some speeds and the ghosts that this left there. No blur
 * at all, or all of it, only says that the line is higher or lower. So such a speed counts only where they never pressed.
 */
export function lineOf(found, left) {
  const all = found.map(([speed, blur], i) => ({ blur, point: [speed, Math.max(0.1, Math.min(1000, left[i]))] })).sort((p, q) => p.point[1] - q.point[1]);
  const asked = all.filter(({ blur }) => blur > 0 && blur < 2);
  const one = all.findLast(({ blur }) => !blur) ?? all[0]; // the most that they let pass, or the least that was too much
  return (asked.length ? asked : [one]).map(({ point }) => point).sort((p, q) => p[0] - q[0]);
}

// The steps in pixels at which a curve is worked out. The need jumps from nothing to most of a frame between 6 and 12.
const steps = [...Array.from({ length: 17 }, (_, i) => 3 * 2 ** (i / 4)), 68, 96, 136, 192];
/** What a shutter leaves open at any speed: points [step, number, whether it is enough]. */
export function* curveOf(state, shutter, look) {
  const scene = sceneOf(state, look);
  const points = [];
  for (const step of steps) {
    // A bit under the line, for a straight way between two points can lie a bit too low.
    const line = 0.96 * passes(state, step * shutter.rate);
    // Where two in a row have no answer none that is faster has one, unless these eyes let more pass there.
    const last = points.slice(-2);
    const lost = last.length > 1 && last.every(([, , does]) => !does) && line <= 0.96 * passes(state, last[1][0] * shutter.rate);
    points.push([step, ...(lost ? last[1].slice(1) : yield* solve(shutter, scene, step, line))]);
    if (step * shutter.rate > speeds[1]) break;
  }
  return points;
}

/** Run one of these to its end. */
export function finish(sum) {
  for (;;) {
    const { done, value } = sum.next();
    if (done) return value;
  }
}
