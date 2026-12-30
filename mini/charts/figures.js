// The charts of what goes only two ways: a strip that slides, and a rosette that turns.
import { meeting } from '../fold.js';
import { rotation, spaces, times } from '../math.js';
import { discEdge, infinite, length } from './edges.js';
import { stereographic, turning } from './sphere.js';

const wide = 2.35; // units of a strip to a view radius

// A strip closed to a ring, whose middle line has a radius of 0.54. It holds about eight periods, so many that
// the inks and the clock meet too.
function ring(scene, tc) {
  const n = meeting(scene, tc, spaces.E.slide(2));
  const k = (n * Math.max(1, Math.round(8 / n))) / Math.PI; // units of the strip to a radian
  const [outer, inner] = [1, -1].map((y) => 0.54 * Math.exp(y / k));
  return {
    uniforms: { setting: k },
    edge: (z) => Math.min(outer - length(z), length(z) - inner),
    toModel: ([x, y]) => [k * Math.atan2(x, y), k * Math.log(Math.hypot(x, y) / 0.54), 1],
    fromModel: ([x, y]) => times(0.54 * Math.exp(y / k), [Math.sin(x / k), Math.cos(x / k)]),
    turns: (angle) => spaces.E.slide(-k * angle),
  };
}

export default [
  {
    id: 'strip',
    name: 'Flat strip',
    kind: 'strip',
    slide: ([x], [u]) => ({ motion: (t) => spaces.E.slide(t * wide * (x - u)) }),
    level: true,
    zoom: infinite.zoom,
    edge: ([, y]) => 1 / wide - Math.abs(y),
    edgeGLSL: `${1 / wide}-abs(z.y)`,
    toModel: ([x, y]) => [wide * x, wide * y, 1],
    fromModel: ([x, y]) => [x / wide, y / wide],
    glsl: `return vec3(${wide}*z,1.);`,
    backGLSL: `return p.xy/${wide};`,
  },
  {
    id: 'ring',
    name: 'Conformal ring',
    kind: 'strip',
    ...discEdge,
    zoom: [0.35, 3.2], // any closer the window can lie in the hole
    middle: [0, 0.54],
    on: ring,
    edgeGLSL: 'min(.54*exp(1./setting)-length(z),length(z)-.54*exp(-1./setting))',
    // The angle leaps at the bottom, and the slopes of the picture with it. There take the one that
    // leaps at the top.
    glsl: `float a = atan(z.x,z.y), b = atan(-z.x,-z.y)+PI;
      return vec3(setting*vec2(fwidth(a) > fwidth(b)+.1 ? b : a,log(length(z)/.54)),1.);`,
    backGLSL: 'vec2 a = p.xy/setting; return .54*exp(a.y)*vec2(sin(a.x),cos(a.x));',
  },
  // The plane of a rosette, whose far points are the south pole of a ball.
  {
    id: 'plane',
    name: 'Flat plane',
    ...stereographic,
    ...infinite,
    kind: 'rosette',
    turns: rotation,
    on: ({ walls }) => ({ round: walls.length > 0 }), // the plane around a mere dot fills the window
  },
  { ...turning, kind: 'rosette' },
];
