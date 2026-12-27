// _eye.js — an eye on a figure, as the stage has one (gl3.js, matrices), for the tests that draw one with no stage.
import { axesOf, qmul, rollQ, viewOf } from '../src/turn.js';
import { HOME_EYE } from '../src/round-plate.js';

/** An eye `dist` from the figure's middle that looks at it in a square pane, near the page's own first view: turned by `roll` in the picture, and the figure moved by `by`, of half the pane; and gone `round` it by so much. */
export function eyeAt(roll = 0, by = [0, 0], dist = 9, round = 0) {
  const q = qmul(rollQ(roll), viewOf(HOME_EYE.az + 0.3 + round, HOME_EYE.el + 0.2)), { r, u, e } = axesOf(q), ft = 1 / Math.tan(0.25), near = dist - 7, far = dist + 11;
  const V = [[r[0], u[0], e[0], 0], [r[1], u[1], e[1], 0], [r[2], u[2], e[2], 0], [0, 0, -dist, 1]], P = [[ft, 0, 0, 0], [0, ft, 0, 0], [-by[0], -by[1], (far + near) / (near - far), -1], [0, 0, (2 * far * near) / (near - far), 0]];
  const VP = V.flatMap((c) => [0, 1, 2, 3].map((row) => c.reduce((s, v, k) => s + v * P[k][row], 0)));
  return { VP: Float32Array.from(VP), P: Float32Array.from(P.flat()), q, r, u, e, f: e.map((v) => -v), eye: e.map((v) => v * dist), tg: [0, 0, 0], dist };
}
