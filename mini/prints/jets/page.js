// The page of a sheet of flow or of ink. It is a rectangle of the conformal disc about the center of
// the cell, with the whole cell on it. So a point of the cell has three names here: p on the model, z in
// that disc and uv on the page.
//   p = lift(z), z = project(p), z = fromPage(uv), uv = toPage(z)
import { TAU, apply, azimuth, dot, range } from '../../math.js';

// A surface with its page, as all of the fluid takes it: the low corner of the page and how long its sides
// are, with a margin of six percent. Look out from the center in many directions, and at every corner, for
// the nearest wall or the rim. Only the far side of a bare sphere is left out.
export function withPage(scene) {
  const { G, center, vertices, walls, local, world } = scene;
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
  function project(p) {
    const [x, y, z] = apply(local, p);
    const f = 2 / Math.max(1e-6, 1 + z);
    return [f * x, f * y];
  }
  // Up a cusp and out in a funnel the page ends before infinity. Without a funnel it goes on to a corner that
  // lies farther out. (Beyond that, and out in a funnel, the flow of a very wide cell can run away.)
  const far = vertices.length < walls.length ? [] : vertices.filter((v) => !v.ideal).map(project);
  const limit = Math.max(3.8, ...far.map(([x, y]) => x * x + y * y));
  return { ...scene, low, span, limit, project };
}

// A short way at z is conformal(z) times as long on the model.
export const pageGLSL = `
  uniform mat3 world;
  uniform vec2 low, span;
  uniform float limit; // of the square of z, in the hyperbolic plane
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
  vec2 toPage(vec2 z) { return (z-low)/span; }`;
