// What every shader knows of a surface: how to fold a point into its cell and to
// measure there.
import { PERIOD } from '../clock.js';
import { copyGLSL } from '../copies.js';
import { foldGLSL } from '../fold.js';
import { room } from '../math.js';

// How a shader measures the distance of p from the pole, the distance to a
// wall and the gap between two points. The CPU uses G.dist, which stays
// accurate for short chords.
const measures = {
  S: { radius: 'atan(r,p.z)', edge: 'asin(clamp(d,-1.,1.))', gap: 'acos(clamp(dot(a,b),-1.,1.))' },
  E: { radius: 'r', edge: 'd', gap: 'length(a.xy-b.xy)' },
  H: { radius: 'asinh(r)', edge: 'asinh(d)', gap: 'acosh(max(1., a.z*b.z-dot(a.xy,b.xy)))' },
};

export function shaderOf({ G, walls, tiles, inradius, local }) {
  const { radius, gap, edge } = measures[G.kind];
  // A card writes out a loop whose length it knows, and folds a pixel home a third faster. Up to five
  // walls more, all zeros, which nothing lies beyond, let most surfaces share their programs.
  const spare = Array(room(walls.length, 6) - walls.length).fill([0, 0, 0]);
  const normals = [...walls.map((w) => w.normal), ...spare];
  const glsl = `
    ${copyGLSL}
    const float PI = 3.14159265359, TAU = 2.*PI, PERIOD = ${PERIOD.toFixed(1)};
    const float curvature = ${G.curvature}.0;
    const int WALLS = ${normals.length}, TILES = ${room(tiles.list.length, 2)};
    uniform vec3 walls[WALLS];
    uniform vec4 inward[WALLS], shifts[WALLS]; // what each does to a frame and to a copy
    uniform mat3 local;
    uniform float inradius;

    // The distance between two points, and to a wall that lies d away as the
    // model measures it. The tangent plane at the center is in cell inradii.
    float distanceTo(vec3 a, vec3 b) { return ${gap}; }
    float edgeDistance(float d) { return ${edge}; }
    vec2 tangent(vec3 p) {
      float r = length(p.xy);
      return p.xy * (${radius} / (max(1e-7,r)*inradius));
    }
    ${foldGLSL}`;
  const uniforms = (tc) => ({
    local,
    inradius,
    paletteSize: tc.n,
    walls: normals.flat(),
    inward: walls.flatMap((w) => G.spinor(w.inward)),
    shifts: tc.shifts.flat(),
  });
  return { glsl, normals, uniforms };
}
