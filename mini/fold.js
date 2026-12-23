import { TAU, apply, azimuth, dot, mul, range } from './math.js';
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
export const wallActions = (scene, { walls, generic, n, m }) =>
  walls.map(({ perm, time, reverse }, i) => [
    generic ? pack(perm) : perm[0] / n,
    (reverse ? time : -time) / m,
    reverse ? -1 : 1,
    scene.walls[i].what.flip ? -1 : 1,
  ]);

// Walking through A then B shows A(B(ink)). The clock transforms in
// the opposite direction, from the viewer's time to the tile's time.
const colorActions = `
  uniform int paletteSize, noncyclic;
  // The remainder of a whole number. It is taken half way to the next one, for
  // some cards give mod(-21.,7.) as 7.
  float wrap(float x, float n) { return floor(mod(x+.5,n)); }
  int colorIndex(float code, int base) {
    if (noncyclic == 1) return code == 0. ? base : (int(code) >> (3*base)) & 7;
    float n = float(paletteSize);
    return int(wrap(float(base)+code*n,n));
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

// The fold of a point into the cell, by the walls and crossings named. The
// picture folds by the same walls seen from its camera, so that rounding stays
// small where the eye is, however far the camera stands from the middle.
export const folding = (name, walls, cross) => `
    vec3 ${name}(vec3 p, inout Way way, out int wall, out float edge) {
      p = way.map*p;
      for (int step = 0; step < ${fold.limit}; step++) {
        edge = 1e5; wall = -1;
        for (int i = 0; i < wallCount; i++) {
          float d = -dot(${walls}[i],p);
          if (d < edge) { edge = d; wall = i; }
        }
        if (edge >= -${fold.gpu}) break;
        p = ${cross}[wall]*p;
        way = Way(${cross}[wall]*way.map,act(way.word,shifts[wall]));
      }
      return p;
    }`;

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
      copy = [combined, (sign * copy[1] + time) % 1, sign * copy[2], hand * copy[3]];
    }
  }
  return { ...pose, matrix: G.fix(matrix), copy };
}

export function kernel(surface) {
  const { G, center, vertices, walls, inradius, local, world } = surface;
  const { radius, gap, edge } = measures[G.kind];
  function project(p) {
    const [x, y, z] = apply(local, p),
      f = 2 / Math.max(1e-6, 1 + z);
    return [f * x, f * y];
  }
  // The page of a texture holds the whole cell, with a margin of six percent.
  // Look out from the center in many directions, and at every corner, for the
  // nearest wall or the rim. Only the far side of a bare sphere is left out.
  const rim = { H: 1.95, E: Infinity, S: 4.5 }[G.kind];
  function outlook(angle) {
    const ahead = apply(world, [Math.cos(angle), Math.sin(angle), 0]);
    const reach = walls.map(({ normal }) => {
      const depth = -dot(normal, center),
        slope = dot(normal, ahead),
        root = Math.sqrt(slope * slope + G.sgn * depth * depth);
      return slope + root > 0 ? (2 * depth) / (slope + root) : Infinity;
    });
    const r = Math.min(rim, ...reach);
    return [r * Math.cos(angle), r * Math.sin(angle)];
  }
  const corners = vertices.map((v) => azimuth(apply(local, v)));
  const outline = [...range(64).map((i) => (i * TAU) / 64), ...corners].map(outlook);
  const bounds = [0, 1].map((i) => {
    const a = outline.map((p) => p[i]);
    return [Math.min(...a), Math.max(...a)];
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

    // What a wall does to the ink, the clock and the hand of a copy, or to
    // what the walls before it have done.
    uniform vec4 shifts[MAX_WALLS];
    vec4 act(vec4 copy, vec4 w) { return vec4(crossColor(copy.x,w.x),copy.y*w.z+w.y,copy.zw*w.zw); }

    // A way leads from the tile of a point into the cell, and word is what the
    // walls on it do. Fold on from the end of the way so far.
    struct Way { mat3 map; vec4 word; };
    const Way here = Way(mat3(1.),vec4(0.,0.,1.,1.));
    ${folding('fold', 'walls', 'crossWall')}`;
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
