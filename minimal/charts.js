// A chart has no knowledge of the surface, gesture, layer or framebuffer.
// Coordinates are in view radii, y up. A negative edge means outside.
import { PEIRCE_GLSL, PEIRCE_K, peirceToS2, s2ToPeirce } from '../src/sphere-chart.js';

const norm = p => Math.hypot(...p);
const along = (p, r) => p.map(v => v * r / (norm(p) || 1));
const discEdge = { edge: p => 1 - norm(p), edgeGLSL: '1. - length(z)' };
const infinite = { edge: () => 1, edgeGLSL: '1.' };
const halfPi = Math.PI / 2;


function radial(id, name, distance, radius, formula) {
  return {
    id, name, kind: 'H', ...discEdge,
    toModel(p) {
      const d = distance(Math.min(0.99997, norm(p)));
      return [...along(p, Math.sinh(d)), Math.cosh(d)];
    },
    fromModel: ([x,y]) => along([x,y], radius(Math.asinh(Math.hypot(x,y)))),
    glsl: `float r = min(length(z), .99997), d = ${formula};
      return vec3(z * sinh(d) / max(length(z), 1e-7), cosh(d));`,
  };
}

const band = {
  id: 'band', name: 'Conformal band', kind: 'H', edge: ([,y]) => 1 - Math.abs(y), edgeGLSL:'1. - abs(z.y)',
  toModel([x,y]) {
    const u = halfPi * x, v = halfPi * Math.max(-.9999, Math.min(.9999,y));
    return [Math.sinh(u) / Math.cos(v), Math.tan(v), Math.cosh(u) / Math.cos(v)];
  },
  fromModel: ([x,y]) => [Math.asinh(x / Math.hypot(1,y)) / halfPi, Math.atan(y) / halfPi],
  glsl: `vec2 a = z * PI * .5;
    return vec3(sinh(a.x), sin(a.y), cosh(a.x)) / max(.0001, cos(a.y));`,
};
const halfPlane = {
  id: 'uhp', name: 'Upper half-plane', kind: 'H', edge: ([,y]) => 1 + y, edgeGLSL:'1. + z.y',
  toModel([x,y]) {
    const v = Math.max(.0001, 1+y), q = (x*x + v*v + 1) / (2*v);
    return [x/v, q-1/v, q];
  },
  fromModel: ([x,y,t]) => [x/(t-y), 1/(t-y)-1],
  glsl: `float v = max(.0001, z.y + 1.), q = (z.x*z.x + v*v + 1.) / (2.*v);
    return vec3(z.x / v, q - 1./v, q);`,
};

export const charts = [
  radial('disc', 'Poincaré disc', r => 2*Math.atanh(r), d => Math.tanh(d/2), '2.*atanh(r)'),
  band,
  radial('log', 'Log-radial', r => Math.expm1(r*Math.log(7)), d => Math.log1p(d)/Math.log(7), 'pow(7.,r)-1.'),
  radial('klein', 'Klein disc', Math.atanh, Math.tanh, 'atanh(r)'),
  halfPlane,
  radial('area', 'Equal area', r => 2*Math.asinh(6*r), d => Math.sinh(d/2)/6, '2.*asinh(6.*r)'),
  radial('equi', 'Equidistant', r => 5*r, d => d/5, '5.*r'),
  radial('soft', 'Soft disc', r => 4*Math.atanh(r), d => Math.tanh(d/4), '4.*atanh(r)'),
  { id: 'plane', name: 'Plane', kind: 'E', ...infinite,
    toModel: z => [...z,1], fromModel: p => p.slice(0,2), glsl: 'return vec3(z,1.);' },
  { id: 'globe', name: 'Globe', kind: 'S', ...discEdge,
    toModel: z => [...z, Math.sqrt(Math.max(0,1-norm(z)**2))],
    fromModel: p => p[2] >= 0 ? p.slice(0,2) : null,
    glsl: 'return vec3(z,sqrt(max(0.,1.-dot(z,z))));' },
  { id: 'peirce', name: 'Peirce quincuncial', kind: 'S', ...infinite,
    toModel: ([x,y]) => peirceToS2(x*PEIRCE_K,y*PEIRCE_K),
    fromModel: p => s2ToPeirce(p).map(v => v/PEIRCE_K),
    prelude: PEIRCE_GLSL, glsl: 'return peirceToS2(z * PEIRCE_K);' },
  { id: 'stereo', name: 'Stereographic', kind: 'S', ...infinite,
    toModel: ([x,y]) => { const k = 2/(1+x*x+y*y); return [k*x,k*y,k-1]; },
    fromModel: ([x,y,t]) => [x/(1+t),y/(1+t)],
    glsl: 'float k = 2./(1.+dot(z,z)); return vec3(k*z,k-1.);' },
];

export function chartShader(chart) {
  return `${chart.prelude || ''}
    float boundary(vec2 z) { return ${chart.edgeGLSL}; }
    vec3 projectScreen(vec2 z) { ${chart.glsl} }`;
}
