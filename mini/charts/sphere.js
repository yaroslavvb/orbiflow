// The charts of a sphere, and the ball that a hand turns, on which others lie.
import { I3, apply, spaces, times, transpose } from '../math.js';
import { discEdge, infinite, length } from './edges.js';
import * as peirce from './peirce.js';

export const stereographic = {
  kind: 'S',
  toModel([x, y]) {
    const k = 2 / (1 + x * x + y * y);
    return [k * x, k * y, k - 1];
  },
  fromModel: ([x, y, t]) => times(1 / Math.max(1e-12, 1 + t), [x, y]),
  glsl: 'float k = 2./(1.+dot(z,z)); return vec3(k*z,k-1.);',
  backGLSL: 'return p.xy/(1.+p.z);',
};
// The half of a ball that faces us.
const globe = {
  kind: 'S',
  ...discEdge,
  toModel: (z) => [...z, Math.sqrt(Math.max(0, 1 - length(z) ** 2))],
  fromModel: (p) => p.slice(0, 2),
  glsl: 'return vec3(z,sqrt(max(0.,1.-dot(z,z))));',
  backGLSL: 'return p.z > 0. ? p.xy : vec2(2.);',
};

// A ball that a hand turns. Like the matrix of a view its turn leads from the picture to the ball.
export const turning = {
  id: 'riemann',
  name: 'Riemann sphere',
  ...discEdge,
  ball: { G: spaces.S, toModel: globe.toModel },
  toModel: (z, ball = I3) => apply(ball, globe.toModel(z)),
  fromModel: (p, ball = I3) => globe.fromModel(apply(transpose(ball), p)),
  glsl: 'return ball*vec3(z,sqrt(max(0.,1.-dot(z,z))));',
  backGLSL: 'p = p*ball; return p.z > 0. ? p.xy : vec2(2.);',
};
// That of a plane leans back by 32° at the start, so that its pole of far points is behind.
const [c, s] = [Math.cos, Math.sin].map((f) => f((32 * Math.PI) / 180));
export const lean = [1, 0, 0, 0, c, -s, 0, s, c];

const wide = 2.35; // radians in Mercator's map to a view radius
export default [
  { id: 'globe', name: '3D globe', ...globe },
  { id: 'stereo', name: 'Stereographic', ...stereographic, ...infinite },
  { id: 'peirce', name: 'Peirce quincuncial', kind: 'S', pans: Infinity, ...infinite, ...peirce },
  {
    id: 'mercator',
    name: 'Mercator',
    kind: 'S',
    pans: 0.94,
    ...infinite,
    toModel([x, y]) {
      const c = 1 / Math.cosh(wide * y);
      return [Math.sin(wide * x) * c, Math.tanh(wide * y), Math.cos(wide * x) * c];
    },
    fromModel: ([x, y, t]) =>
      times(1 / wide, [Math.atan2(x, t), Math.asinh(y / Math.max(1e-9, Math.hypot(x, t)))]),
    glsl: `vec2 a = z*${wide};
      return vec3(sin(a.x),sinh(clamp(a.y,-30.,30.)),cos(a.x))/cosh(clamp(a.y,-30.,30.));`,
    backGLSL: `float x = atan(p.x,p.z);
      x += TAU*floor((z.x*${wide}-x)/TAU+.5);
      return vec2(x,arsinh(p.y/max(1e-9,length(p.xz))))/${wide};`,
  },
  // A symmetry that takes each point to the opposite one makes half of a ball enough.
  {
    id: 'projdisc',
    name: 'Projective disc',
    ...stereographic,
    ...discEdge,
    opposite: true,
    backGLSL: 'return p.z > 0. ? p.xy/(1.+p.z) : vec2(2.);',
  },
];
