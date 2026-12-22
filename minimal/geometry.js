import { apply, dot, mul } from './math.js';
import { PERIOD } from './clock.js';
export * from './math.js';

// How a shader measures the distance of p from the pole, the distance to a
// wall and the gap between two points. The CPU uses G.dist, which stays
// accurate for short chords.
const measures = {
  S: { radius: 'atan(r,p.z)', edge: 'asin(clamp(d,-1.,1.))', gap: 'acos(clamp(dot(a,b),-1.,1.))' },
  E: { radius: 'r', edge: 'd', gap: 'length(a.xy-b.xy)' },
  H: { radius: 'asinh(r)', edge: 'asinh(d)', gap: 'acosh(max(1., a.z*b.z-dot(a.xy,b.xy)))' },
};

// A cyclic shift is measured in turns. An arbitrary permutation occupies
// at most 8 three-bit entries, exactly representable in a highp float.
// Zero means identity in both encodings, including the initial camera.
const pack = (perm) => perm.reduce((bits, v, i) => bits | (v << (3 * i)), 0);
export const colorAt = (bits, i) => (bits ? (bits >> (3 * i)) & 7 : i);
export const wallActions = (scene, walls, n, m) =>
  walls.map(({ color, perm, time, reverse }, i) => [
    perm ? pack(perm) : color / n,
    -time / m,
    reverse ? -1 : 1,
    scene.walls[i].what.flip ? -1 : 1,
  ]);

// Walking through A then B shows A(B(ink)). The clock transforms in
// the opposite direction, from the viewer's time to the tile's time.
const colorActions = `
  uniform int paletteSize, noncyclic;
  int colorIndex(float code, int base) {
    if (noncyclic == 1) return code == 0. ? base : (int(code) >> (3*base)) & 7;
    return int(mod(float(base) + round(code * float(paletteSize)),float(paletteSize)));
  }
  float crossColor(float outer, float inner) {
    if (noncyclic == 0) return outer+inner;
    if (outer == 0.) return inner;
    int code = 0;
    for (int i = 0; i < paletteSize; i++)
      code |= colorIndex(outer,colorIndex(inner,i)) << (3*i);
    return float(code);
  }`;

// Each fold crosses the most violated wall, breaking ties by index.
// Float shaders need a wider tolerance at a mirror than doubles do.
const fold = { limit: 96, cpu: 1e-7, gpu: 1e-6 };
export function rebase({ G, walls }, tc, pose) {
  let { matrix, copy } = pose;
  for (let step = 0; step < fold.limit; ++step) {
    const p = apply(matrix, G.origin),
      depths = walls.map((w) => dot(w.normal, p)),
      wall = depths.indexOf(Math.max(...depths));
    if (!(depths[wall] > fold.cpu)) break;
    matrix = mul(walls[wall].matrix, matrix);
    if (tc) {
      const [color, time, sign, hand] = tc.shifts[wall];
      const combined = tc.generic
        ? pack(tc.walls[wall].perm.map((i) => colorAt(copy[0], i)))
        : (copy[0] + color) % 1;
      copy = [combined, (sign * (copy[1] + time)) % 1, sign * copy[2], hand * copy[3]];
    }
  }
  return { ...pose, matrix: G.fix(matrix), copy };
}

export function kernel(surface) {
  const { G, vertices, walls, inradius, local, world } = surface;
  const { radius, gap, edge } = measures[G.kind];
  function project(p) {
    const [x, y, z] = apply(local, p),
      f = 2 / Math.max(1e-6, 1 + z);
    return [f * x, f * y];
  }
  // A texture covers the corners of the cell with a margin of six percent,
  // or a square about the center when there are too few corners to span it.
  const corners = vertices.map(project);
  const bounds = [0, 1].map((i) => {
    const a = corners.map((v) => v[i]),
      [least, most] = [Math.min(...a), Math.max(...a)];
    return most - least > inradius
      ? [Math.min(-inradius, least), Math.max(inradius, most)]
      : [-2.8 * inradius, 2.8 * inradius];
  });
  const span = bounds.map(([a, b]) => (b - a) * 1.12);
  const low = bounds.map(([a, b], i) => (b + a - span[i]) / 2);
  const glsl = `
    ${colorActions}
    const float PI = 3.14159265359, TAU = 2.*PI, PERIOD = ${PERIOD.toFixed(1)};
    const float curvature = ${G.sgn}.0;
    const int MAX_WALLS = ${Math.max(walls.length, 3)};
    uniform int wallCount;
    uniform vec3 walls[MAX_WALLS];
    uniform mat3 local, world, crossWall[MAX_WALLS];
    uniform float cellScale;
    uniform vec2 low, span;
    float distanceTo(vec3 a, vec3 b) { return ${gap}; }
    float edgeDistance(float d) { return ${edge}; }
    vec2 tangent(vec3 p) {
      float r = length(p.xy);
      return p.xy * (${radius} / (max(1e-7,r)*cellScale));
    }
    float conformal(vec2 z) { return 1./max(1e-4,1.+curvature*dot(z,z)*.25); }
    vec3 lift(vec2 z) {
      float f = conformal(z);
      return world * vec3(z*f,2.*f-1.);
    }
    vec2 project(vec3 q) {
      vec3 p = local*q;
      return 2.*p.xy / max(1e-5,1.+p.z);
    }
    vec2 disc(vec2 uv) { return low + uv*span; }
    vec2 grid(vec2 z) { return (z-low)/span; }

    // Fold a point and retain the group word's action on color and time.
    uniform vec4 shifts[MAX_WALLS];
    vec3 fold(vec3 p, inout vec4 copy, out int wall, out float edge, out mat3 transform) {
      transform = mat3(1);
      for (int step = 0; step < ${fold.limit}; step++) {
        edge = 1e5; wall = -1;
        for (int i = 0; i < wallCount; i++) {
          float d = -dot(walls[i],p);
          if (d < edge) { edge = d; wall = i; }
        }
        if (edge >= -${fold.gpu}) break;
        mat3 M = crossWall[wall];
        p = M*p;
        transform = M*transform;
        vec4 act = shifts[wall];
        copy = vec4(crossColor(copy.x,act.x), (copy.y+act.y)*act.z, copy.zw*act.zw);
      }
      return p;
    }`;
  const uniforms = (tc) => ({
    local,
    world,
    cellScale: inradius,
    low,
    span,
    paletteSize: tc.n,
    noncyclic: tc.generic ? 1 : 0,
    wallCount: walls.length,
    walls: walls.flatMap((w) => w.normal),
    crossWall: walls.map((w) => w.matrix),
    shifts: tc.shifts.flat(),
  });
  return { ...surface, glsl, project, low, span, uniforms };
}
