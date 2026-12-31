// The charts of the hyperbolic plane: two discs and a band.
import { apply, clamp, compose, mix, spaces } from '../math.js';
import { atRadius, discEdge, length } from './edges.js';

// A radial chart has a law for the distance d shown at radius r. Give d(r) and r(d), each here and in GLSL.
const radial = ([distance, distanceGLSL], [radius, radiusGLSL]) => ({
  kind: 'H',
  ...discEdge,
  toModel(p) {
    const d = distance(Math.min(0.99997, length(p)));
    return [...atRadius(p, Math.sinh(d)), Math.cosh(d)];
  },
  fromModel: ([x, y]) => atRadius([x, y], radius(Math.asinh(Math.hypot(x, y)))),
  glsl: `float r = min(length(z),.99997);
    float d = ${distanceGLSL};
    return vec3(z*sinh(d)/max(length(z),1e-7),cosh(d));`,
  backGLSL: `float d = asinh(length(p.xy));
    return p.xy*(${radiusGLSL})/max(1e-7,length(p.xy));`,
});
// The rim of the log-radial disc is 2½ times as far as that of a ball with the area of one cell, which is
// 2π(cosh d − 1) = 2π(cost − 2), in twentieths as in the full app. An open tube costs 2 and has no such ball.
function logarithmic({ cost }) {
  const setting = Math.log1p(cost > 2 ? clamp(Math.round(50 * Math.acosh(cost - 1)) / 20, 2, 12) : 8);
  return {
    ...radial(
      [(r) => Math.expm1(r * setting), 'exp(r*setting)-1.'],
      [(d) => Math.log1p(d) / setting, 'log(1.+d)/setting'],
    ),
    zoom: [0.35, 8],
    uniforms: { setting },
  };
}

const quarter = Math.PI / 2;
function banded([x, y], most) {
  const u = quarter * x;
  const v = quarter * clamp(y, -most, most);
  return [Math.sinh(u) / Math.cos(v), Math.tan(v), Math.cosh(u) / Math.cos(v)];
}

export default [
  {
    id: 'disc',
    name: 'Poincaré disc',
    ...radial([(r) => 2 * Math.atanh(r), '2.*atanh(r)'], [(d) => Math.tanh(d / 2), 'tanh(.5*d)']),
  },
  { id: 'log', name: 'Log-radial disc', kind: 'H', centered: true, on: logarithmic },
  {
    id: 'band',
    name: 'Band',
    kind: 'H',
    level: true,
    // A link can show a tube as small as the full app has it on two charts of its own.
    on: ({ cost }) => ({ zoom: [cost > 2 ? 1 : 0.3, 128] }),
    edge: ([x, y]) => Math.min(1 - Math.abs(y), 7 - Math.abs(x)), // farther along a card has no digits left
    edgeGLSL: 'min(1.-abs(z.y),7.-abs(z.x))',
    toModel: (z) => banded(z, 0.9999),
    fromModel: ([x, y]) => [Math.asinh(x / Math.hypot(1, y)) / quarter, Math.atan(y) / quarter],
    glsl: `vec2 a = z*PI*.5;
      return vec3(sinh(a.x),sin(a.y),cosh(a.x))/max(.0001,cos(a.y));`,
    backGLSL: 'return vec2(arsinh(p.x/length(vec2(1.,p.y))),atan(p.y))*2./PI;',
    // The picture stands level by one line of the model, and keeps how deep that is under
    // the middle. Then how it stands depends on where it is, not on the way there. Go along
    // the line, and up or down from it. By the edge a small step would be a very long way.
    slide(a, b, { depth: from }) {
      const up = (d) => spaces.H.slide(d, quarter);
      const p = apply(up(from), banded(a, 0.955));
      const q = banded(b, 0.955);
      const off = Math.hypot(1, q[0]);
      const to = Math.asinh(p[1] / off) - Math.asinh(q[1] / off);
      const foot = ([x, , t]) => Math.atanh(x / t);
      const run = foot(p) - foot(apply(up(to), q));
      const motion = (t) => compose(up(-from), spaces.H.slide(t * run), up(mix(from, to, t)));
      return { motion, depth: clamp(to, -8, 8) }; // further off numbers fail, so another line has to do
    },
  },
];
