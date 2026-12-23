// Fold a point into the cell, wall by wall. The camera does it in doubles and every
// pixel in the floats of a shader.
import { act } from './copies.js';
import { apply, dot, mul } from './math.js';

// Each fold crosses the most violated wall, breaking ties by index. Round a corner of
// order 99 that can take 99 of them.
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

// A shader folds the frame that stands at a point, and the copy that it came from. All its
// motions are spinors, as math.js calls them.
export const foldGLSL = `
    vec2 times(vec2 a, vec2 b) { return mat2(a,-a.y,a.x)*b; }
    vec2 bar(vec2 a) { return vec2(a.x,-a.y); }
    vec4 undo(vec4 m) { return vec4(m.x,-m.yzw); }
    // The motion m after n. The hand is that of m, −1 when it turns the space over.
    vec4 after(vec4 m, float hand, vec4 n) {
      n.yw *= hand;
      return vec4(times(m.xy,n.xy)-curvature*times(m.zw,bar(n.zw)),times(m.xy,n.zw)+times(m.zw,bar(n.xy)));
    }
    // The frame that comes to p from the pole without a turn, and a direction d there as
    // it measures that. Near the far pole of a sphere 1 + p.z would lose its digits.
    float above(vec3 p) { return max(1e-12,p.z<0. ? dot(p.xy,p.xy)/(1.-p.z) : 1.+p.z); }
    vec4 stand(vec3 p) { return vec4(above(p),0.,p.xy)/sqrt(2.*above(p)); }
    vec2 within(vec3 p, vec3 d) { return d.xy-p.xy*d.z/above(p); }
    // The way back, to the place of a frame and to a direction there.
    vec3 placeOf(vec4 m) { return vec3(2.*times(m.xy,m.zw),dot(m.xy,m.xy)-curvature*dot(m.zw,m.zw)); }
    vec3 along(vec4 m, vec2 d) {
      vec2 a = times(m.xy,d), b = times(m.zw,bar(d));
      return vec3(times(m.xy,a)-curvature*times(m.zw,b),-2.*curvature*dot(a,m.zw));
    }
    vec3 fold(inout vec4 frame, inout vec4 copy, out int wall, out float edge) {
      vec3 p = placeOf(frame);
      for (int step = 0; step < ${limits.steps}; step++) {
        edge = 1e5; wall = -1;
        for (int i = 0; i < wallCount; i++) {
          float d = -dot(walls[i],p);
          if (d < edge) { edge = d; wall = i; }
        }
        if (edge >= -${limits.gpu}*max(1.,p.z)) break;
        frame = after(inward[wall],shifts[wall].w,frame);
        copy = act(copy,shifts[wall]);
        p = placeOf(frame);
      }
      return p;
    }`;
