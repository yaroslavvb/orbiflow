// Fold a point into the cell, wall by wall. The camera does it in doubles and every
// pixel in the floats of a shader.
import { act, identity } from './copies.js';
import { I3, ORIGIN, apply, dot, isWhole, mul, near, placeOf, range } from './math.js';

// Each fold crosses the most violated wall, breaking ties by index. Round a corner of
// order 99 that can take 99 of them.
const limits = { steps: 100, cpu: 1e-7, gpu: 1e-6 };

// Bring a pose home, or rather one point of its frame. A frame alone begins in the cell itself.
export function fold({ G, walls }, tc, pose, point = ORIGIN) {
  let { matrix, copy = identity } = pose;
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

// The copy to which a step leads from the middle of the cell, and after how many of them its ink and its clock are the
// same again.
export const copyAfter = (scene, tc, step) => fold(scene, tc, { matrix: mul(step, scene.world) }).copy;
export function meeting(scene, tc, step) {
  const [shift, delay, forth] = copyAfter(scene, tc, step);
  return range(100).find((n) => n && isWhole(n * shift) && isWhole(forth > 0 ? n * delay : n / 2));
}
// The same view from a tile of the first copy. Go out over the walls, one tile for each copy, until folding the view
// home from there would give the copy that it has.
export function unshifted({ walls }, tc, { matrix, copy }) {
  const alike = (a, b) => isWhole(a[0] - b[0]) && isWhole(a[1] - b[1]) && a[2] === b[2] && a[3] === b[3];
  const tiles = [{ out: I3, copy: identity }];
  for (const tile of tiles) {
    if (alike(tile.copy, copy)) return mul(tile.out, matrix);
    walls.forEach(({ outward, what }, i) => {
      const next = act(tile.copy, tc.shifts[i]);
      if (what.type !== 'rim' && !tiles.some((t) => alike(t.copy, next)))
        tiles.push({ out: mul(tile.out, outward), copy: next });
    });
  }
  return matrix;
}
// How far beyond the corners of its cell a view stands, up a cusp or out in a funnel. Only
// the hyperbolic plane has these.
export const depthOf = ({ G, center, reach }, matrix) =>
  G.curvature < 0 ? G.dist(center, placeOf(matrix)) - reach : 0;

// The other way round, the copies of a point, each with the motion that leads there and its hand. After the
// point itself come the nearest first, by a measure and up to a limit of it, but no more than 250. Nobody
// sees what lies beyond a rim, so that one turns nothing.
export function copiesOf({ walls }, p, measure, limit) {
  const copies = [{ p, motion: I3, hand: 1, far: measure(p) }];
  for (let i = 0; i < copies.length; i++) {
    const { p, motion, hand } = copies[i];
    for (const { inward, what } of walls) {
      const q = apply(inward, p);
      const far = measure(q);
      const known = (c) => Math.abs(c.far - far) < 1e-4 && near(c.p, q, 1e-5 * Math.max(1, q[2]));
      if (far > limit || copies.some(known)) continue;
      const farther = copies.findIndex((c, j) => j > i && c.far > far);
      const turned = what.flip && what.type !== 'rim' ? -hand : hand;
      const next = { p: q, motion: mul(inward, motion), hand: turned, far };
      copies.splice(farther < 0 ? copies.length : farther, 0, next);
      if (copies.length > 250) copies.pop();
    }
  }
  return copies;
}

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
    // Where a frame stands, and its matrix. That has the place in the last column.
    vec3 placeOf(vec4 m) { return vec3(2.*times(m.xy,m.zw),dot(m.xy,m.xy)-curvature*dot(m.zw,m.zw)); }
    mat3 matrixOf(vec4 m, float hand) {
      vec2 a = times(m.xy,m.xy), b = curvature*times(m.zw,m.zw), c = -2.*curvature*times(bar(m.xy),m.zw);
      return mat3(a-b,c.x,hand*vec3(-a.y-b.y,a.x+b.x,c.y),placeOf(m));
    }
    vec3 fold(inout vec4 frame, inout vec4 copy) {
      vec3 p = placeOf(frame);
      for (int step = 0; step < ${limits.steps}; step++) {
        int wall = 0;
        float edge = 1e5;
        for (int i = 0; i < WALLS; i++) {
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
