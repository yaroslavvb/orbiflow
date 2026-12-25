// What every shader knows of a surface: how to fold a point into its cell and to
// measure there, and the page of a texture that holds the cell.
import { PERIOD } from '../clock.js';
import { copyGLSL } from '../copies.js';
import { foldGLSL } from '../fold.js';
import { I3, TAU, apply, azimuth, dot, range, room } from '../math.js';

// How a shader measures the distance of p from the pole, the distance to a
// wall and the gap between two points. The CPU uses G.dist, which stays
// accurate for short chords.
const measures = {
  S: { radius: 'atan(r,p.z)', edge: 'asin(clamp(d,-1.,1.))', gap: 'acos(clamp(dot(a,b),-1.,1.))' },
  E: { radius: 'r', edge: 'd', gap: 'length(a.xy-b.xy)' },
  H: { radius: 'asinh(r)', edge: 'asinh(d)', gap: 'acosh(max(1., a.z*b.z-dot(a.xy,b.xy)))' },
};

// The page holds the whole cell, with a margin of six percent. Look out from the
// center in many directions, and at every corner, for the nearest wall or the
// rim. Only the far side of a bare sphere is left out.
function pageOf({ G, center, vertices, walls, local, world }) {
  const rim = { H: 1.95, E: Infinity, S: 4.5 }[G.kind];
  function outlook(angle) {
    const ahead = apply(world, [Math.cos(angle), Math.sin(angle), 0]);
    const reach = walls.map(({ normal }) => {
      const depth = -dot(normal, center);
      const slope = dot(normal, ahead);
      const root = Math.sqrt(slope * slope + G.curvature * depth * depth);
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
  return { low, span };
}

export function shaderOf(scene) {
  const { G, walls, inradius, local, world } = scene;
  const { radius, gap, edge } = measures[G.kind];
  const { low, span } = pageOf(scene);
  function project(p) {
    const [x, y, z] = apply(local, p);
    const f = 2 / Math.max(1e-6, 1 + z);
    return [f * x, f * y];
  }
  // A card writes out a loop whose length it knows, and folds a pixel home a third faster. Up to five
  // walls more, all zeros, which nothing lies beyond, let most surfaces share their programs.
  const spare = { normal: [0, 0, 0], inward: I3 };
  const sides = [...walls, ...Array(room(walls.length, 6) - walls.length).fill(spare)];
  const glsl = `
    ${copyGLSL}
    const float PI = 3.14159265359, TAU = 2.*PI, PERIOD = ${PERIOD.toFixed(1)};
    const float curvature = ${G.curvature}.0;
    const int WALLS = ${sides.length}, TILES = ${room(scene.tiles.list.length, 2)};
    uniform vec3 walls[WALLS];
    uniform vec4 inward[WALLS], shifts[WALLS]; // what each does to a frame and to a copy
    uniform mat3 local, world;
    uniform float inradius;
    uniform vec2 low, span;

    // The distance between two points, and to a wall that lies d away as the
    // model measures it. The tangent plane at the center is in cell inradii.
    float distanceTo(vec3 a, vec3 b) { return ${gap}; }
    float edgeDistance(float d) { return ${edge}; }
    vec2 tangent(vec3 p) {
      float r = length(p.xy);
      return p.xy * (${radius} / (max(1e-7,r)*inradius));
    }

    // A point of the cell has three names: p on the model, z in the conformal
    // disc about the center and uv on the page of a texture. A short way at z
    // is conformal(z) times as long on the model.
    //   p = lift(z), z = project(p), z = fromPage(uv), uv = toPage(z)
    float conformal(vec2 z) { return 1./max(1e-4,1.+curvature*dot(z,z)*.25); }
    vec3 lift(vec2 z) {
      float f = conformal(z);
      return world * vec3(z*f,2.*f-1.);
    }
    vec2 project(vec3 q) {
      vec3 p = local*q;
      return 2.*p.xy / max(1e-5,1.+p.z);
    }
    vec2 fromPage(vec2 uv) { return low + uv*span; }
    vec2 toPage(vec2 z) { return (z-low)/span; }
    ${foldGLSL}`;
  const uniforms = (tc) => ({
    local,
    world,
    inradius,
    low,
    span,
    paletteSize: tc.n,
    walls: sides.flatMap((w) => w.normal),
    inward: walls.flatMap((w) => G.spinor(w.inward)),
    shifts: tc.shifts.flat(),
  });
  return { glsl, sides, project, low, span, uniforms };
}
