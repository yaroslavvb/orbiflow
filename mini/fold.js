// Fold a point into the cell, wall by wall. The camera does it in doubles and every
// pixel in the floats of a shader.
import { act } from './copies.js';
import { apply, dot, mul } from './math.js';

// Each fold crosses the most violated wall, breaking ties by index. Round a corner of
// order 99 that can take 99 of them. Float shaders need a wider tolerance at a mirror than
// doubles do.
const limits = { steps: 100, cpu: 1e-7, gpu: 1e-6 };

// Bring a pose home, or rather one point of its frame.
export function fold({ G, walls }, tc, pose, point = G.origin) {
  let { matrix, copy } = pose;
  for (let step = 0; step < limits.steps; step++) {
    const p = apply(matrix, point);
    const depths = walls.map((w) => dot(w.normal, p));
    const wall = depths.indexOf(Math.max(...depths));
    if (!(depths[wall] > limits.cpu)) break;
    matrix = mul(walls[wall].inward, matrix);
    if (tc) copy = act(copy, tc.shifts[wall]);
  }
  return { ...pose, matrix: G.fix(matrix), copy };
}
export const homeOf = (cell, frame, point) => fold(cell, null, { matrix: frame }, point).matrix;

// The same as a function of a shader, by the walls and motions named. The
// picture folds by the walls as its camera sees them, so that rounding stays
// small where the eye is, however far the camera stands from the middle.
export const foldGLSL = (name, walls, inward) => `
    vec3 ${name}(vec3 p, inout Way way, out int wall, out float edge) {
      p = way.map*p;
      for (int step = 0; step < ${limits.steps}; step++) {
        edge = 1e5; wall = -1;
        for (int i = 0; i < wallCount; i++) {
          float d = -dot(${walls}[i],p);
          if (d < edge) { edge = d; wall = i; }
        }
        if (edge >= -${limits.gpu}) break;
        p = ${inward}[wall]*p;
        way = Way(${inward}[wall]*way.map,act(way.copy,shifts[wall]));
      }
      return p;
    }`;
