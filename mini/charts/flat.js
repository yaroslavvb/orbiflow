// The charts of the plane: flat, and on two balls.
import { times } from '../math.js';
import { discEdge, infinite } from './edges.js';
import { lean, stereographic, turning } from './sphere.js';

export const plane = {
  id: 'plane',
  name: 'Flat plane',
  kind: 'E',
  ...infinite,
  fits: true,
  toModel: (z) => [...z, 1],
  fromModel: (p) => p.slice(0, 2),
  glsl: 'return vec3(z,1.);',
  backGLSL: 'return p.xy;',
};
// A plane that lies on a ball. For 2222 a radius of that is so many `units`, and more where the lattice is larger, so
// that a cell of it looks as large on every surface, as in the full app. It holds a cell of the surface for each turn
// about the highest center, and twice as many with a mirror or a glide.
const laid = (units, maps) => (scene) => {
  const turns = Math.max(1, ...scene.features.map((f) => f.order ?? 1));
  const cells = scene.walls.some((w) => w.what.flip) ? 2 * turns : turns;
  const setting = units * Math.sqrt(Math.max(1, cells / 2));
  return { ...maps(setting), uniforms: { setting } };
};

export default [
  plane,
  // The plane seen from a ball that lies on it, straight through its middle. Leave out the
  // last thousandth, where all is infinitely far.
  {
    id: 'proj',
    name: 'Projective disc',
    kind: 'E',
    ...discEdge,
    inset: 0.02,
    far: true,
    on: laid(2.6, (k) => ({
      toModel: ([x, y]) => [...times(k / Math.sqrt(1 - Math.min(0.998, x * x + y * y)), [x, y]), 1],
      fromModel: ([x, y]) => times(1 / Math.hypot(k, x, y), [x, y]),
    })),
    glsl: 'return vec3(setting*z/sqrt(1.-min(.998,dot(z,z))),1.);',
    backGLSL: 'return p.xy/length(vec3(p.xy,setting));',
  },
  // The plane on a ball, by stereographic projection. All its far points are one pole.
  {
    kind: 'E',
    ...turning,
    far: true,
    largest: ([, , , , , , x, y, z]) => (1 + (z > 0 ? 1 : Math.hypot(x, y))) / 2,
    on: laid(2.1, (k) => ({
      toModel: (z, ball = lean) => [...times(k, stereographic.fromModel(turning.toModel(z, ball))), 1],
      fromModel: ([x, y], ball = lean) => turning.fromModel(stereographic.toModel([x / k, y / k]), ball),
      under: (p) => stereographic.toModel(times(1 / k, p)),
    })),
    glsl: `vec3 p = ball*vec3(z,sqrt(max(0.,1.-dot(z,z))));
      return vec3(setting*p.xy/above(p),1.);`,
    backGLSL: `vec2 u = p.xy/setting;
      float k = 2./(1.+dot(u,u));
      vec3 seen = vec3(k*u,k-1.)*ball;
      return seen.z > 0. ? seen.xy : vec2(2.);`,
  },
];
