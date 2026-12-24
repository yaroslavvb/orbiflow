// Where the pattern is, and how it came there.
//
// It goes by itself, straight on or round the middle, or by the hand. Either way it is one motion of the whole
// picture from refresh to refresh. Each side takes these up from its last picture to its next, so one that draws every
// second refresh gets steps twice as long.
import { identity } from '../mini/copies.js';
import { fold } from '../mini/fold.js';
import { mul } from '../mini/math.js';
import { after, log, matrixOf, still, undo } from './flow.js';

const none = [0, 0, 0];

export function motion(count) {
  let scene, tc, pose, k;
  const paths = Array.from({ length: count }, () => ({ way: still, now: none, before: none }));

  /** Stand on a frame of a surface, at rest. */
  function stand(nextScene, nextTc, frame) {
    [scene, tc] = [nextScene, nextTc];
    k = scene.G.curvature;
    pose = fold(scene, tc, { matrix: frame, copy: identity.with(3, scene.G.hand(frame)) });
    rest();
  }
  /** Forget the way here. */
  function rest() {
    for (const path of paths) Object.assign(path, { way: still, now: none, before: none });
  }
  /** The view after a motion of the picture, from where it is or was. */
  const seen = (way, from = pose) => fold(scene, tc, { ...from, matrix: mul(from.matrix, matrixOf(k, undo(way))) });
  /** Put the picture elsewhere. Nobody sees it go there. */
  const shift = (way) => (pose = seen(way));
  /** Let it go by a motion. */
  function go(way) {
    shift(way);
    for (const path of paths) path.way = after(k, way, path.way);
  }
  /** A picture for one side: how the pattern came since its last one, and before that. */
  function take(i) {
    const path = paths[i];
    path.before = path.now;
    path.now = log(k, path.way);
    path.way = still;
    return { now: path.now, before: path.before };
  }
  return { stand, rest, go, shift, take, seen, pose: () => pose };
}

/** How far from the hub the dot goes round, as a part of the way to the rim. */
export const wheel = 0.6;

/** The generator of a steady motion for a second. The dot goes `speed` pixels, along the angle or round the middle. */
export function steady({ kind, speed, angle }, { rim, unit }) {
  const turn = (angle * Math.PI) / 180;
  if (kind === 'spin') return [((isBack(angle) ? 1 : -1) * speed) / (wheel * rim) / 2, 0, 0];
  return [0, (speed / unit) * Math.cos(turn), (speed / unit) * Math.sin(turn)];
}
/** Whether a wheel goes the other way round, as at an angle of 180. */
export const isBack = (angle) => Math.cos((angle * Math.PI) / 180) < -0.01;
