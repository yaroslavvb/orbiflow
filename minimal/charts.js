// Coordinates are measured in picture radii, with positive y pointing up.
// A chart provides both directions for the camera and its forward GLSL map.
import { clamp } from './navigation/config.js';
import { toSphere, fromSphere, peirceGLSL } from './navigation/peirce.js';

const norm = (p) => Math.hypot(...p);
const along = (p, r) => {
  const scale = r / (norm(p) || 1);
  return p.map((x) => x * scale);
};
const discEdge = { edge: (p) => 1 - norm(p), edgeGLSL: '1.-length(z)' };
const infinite = { edge: () => 1, edgeGLSL: '1.' };
const halfPi = Math.PI / 2;

function disc(id, name, distance, radius, formula, parameter) {
  return {
    id,
    name,
    kind: 'H',
    ...discEdge,
    parameter,
    toModel(p, a = parameter?.start) {
      const d = distance(Math.min(0.99997, norm(p)), a);
      return [...along(p, Math.sinh(d)), Math.cosh(d)];
    },
    fromModel: ([x, y], a = parameter?.start) => along([x, y], radius(Math.asinh(Math.hypot(x, y)), a)),
    prelude: parameter ? 'uniform vec4 uRadial;' : '',
    glsl: `float r = min(length(z),.99997);
      float d = ${formula};
      return vec3(z*sinh(d)/max(length(z),1e-7),cosh(d));`,
  };
}

// The area of a hyperbolic ball of radius d is 2π(cosh(d) − 1).
// Show 2½ such radii in the distance charts, twelve tiles in equal area,
// and one such radius at 55% of the distance to the rim in the soft disc.
const stretch = (_, d) => 2.5 * d;
function reach(index, max, start, normalizer, initial = stretch) {
  return { index, min: 2, max, start, normalizer, initial, name: 'Reach' };
}
const radial = [
  disc(
    'equi',
    'Equidistant disc',
    (r, a) => r * a,
    (d, a) => d / a,
    'r*uRadial.y',
    reach(0, 9, 6, (a) => 1 / a),
  ),
  disc(
    'log',
    'Log-radial disc',
    (r, a) => Math.expm1(r * Math.log1p(a)),
    (d, a) => Math.log1p(d) / Math.log1p(a),
    'exp(r/uRadial.z)-1.',
    reach(1, 12, 8, (a) => 1 / Math.log1p(a)),
  ),
  disc(
    'area',
    'Equal-area disc',
    (r, a) => 2 * Math.asinh(r * Math.sinh(a / 2)),
    (d, a) => Math.sinh(d / 2) / Math.sinh(a / 2),
    '2.*asinh(r/uRadial.z)',
    reach(
      2,
      8,
      5,
      (a) => 1 / Math.sinh(a / 2),
      (area) => Math.acosh(1 + (6 * area) / Math.PI),
    ),
  ),
  disc(
    'soft',
    'Soft disc',
    (r, a) => 2 * a * Math.atanh(r),
    (d, a) => Math.tanh(d / (2 * a)),
    '2.*uRadial.y*atanh(r)',
    {
      index: 3,
      name: 'Pull',
      min: 1,
      max: 4,
      start: 2.5,
      normalizer: (a) => 0.5 / a,
      initial: (_, d) => Math.max(1.5, d / (2 * Math.atanh(0.55))),
    },
  ),
];

export function configureChart(state, requested) {
  const { chart, scene, projection } = state;
  const options = projection.parameter;
  state.chartParameter = null;
  if (!options) return;
  const { index, name, min, max, start, initial, normalizer } = options;
  const tileRadius = Math.acosh(1 + scene.area / (2 * Math.PI));
  const choice = scene.area > 0 ? initial(scene.area, tileRadius) : start;
  const own = clamp(Math.round(choice * 20) / 20, min, max);
  const raw = requested ?? state.chartParams?.[chart];
  const value = raw !== '' && Number.isFinite(+raw) ? clamp(+raw, min, max) : own;
  // Keep only deliberate overrides as we move between surfaces.
  state.chartParams = { ...state.chartParams };
  if (Math.abs(value - own) < 1e-9) delete state.chartParams[chart];
  else state.chartParams[chart] = value;
  // Bound the hand's pivot near infinity, not the rendered picture. Every
  // visible radius still maps to its own distance in the shader.
  const rim = chart === 'soft' ? Math.tanh(7.6 / (2 * value)) : 1;
  state.chartParameter = {
    name,
    min,
    max,
    start,
    own,
    value,
    zoom: [0.35, 8],
    inset: 1 - 0.999 * rim,
    uniforms: { uRadial: [index, value, normalizer(value), 0] },
  };
}

const band = {
  id: 'band',
  name: 'Band',
  kind: 'H',
  edge: ([, y]) => 1 - Math.abs(y),
  edgeGLSL: '1.-abs(z.y)',
  toModel([x, y]) {
    const u = halfPi * x,
      v = halfPi * clamp(y, -0.9999, 0.9999);
    return [Math.sinh(u) / Math.cos(v), Math.tan(v), Math.cosh(u) / Math.cos(v)];
  },
  fromModel: ([x, y]) => [Math.asinh(x / Math.hypot(1, y)) / halfPi, Math.atan(y) / halfPi],
  glsl: `vec2 a = z*PI*.5;
    return vec3(sinh(a.x),sin(a.y),cosh(a.x))/max(.0001,cos(a.y));`,
};
const halfPlane = {
  id: 'uhp',
  name: 'Upper half-plane',
  kind: 'H',
  edge: ([, y]) => 1 + y,
  edgeGLSL: '1.+z.y',
  toModel([x, y]) {
    const v = Math.max(0.0001, 1 + y),
      q = (x * x + v * v + 1) / (2 * v);
    return [x / v, q - 1 / v, q];
  },
  fromModel: ([x, y, t]) => [x / (t - y), 1 / (t - y) - 1],
  glsl: `float v = max(.0001,z.y+1.), q = (z.x*z.x+v*v+1.)/(2.*v);
    return vec3(z.x/v,q-1./v,q);`,
};

export const charts = [
  disc(
    'disc',
    'Poincaré disc',
    (r) => 2 * Math.atanh(r),
    (d) => Math.tanh(d / 2),
    '2.*atanh(r)',
  ),
  disc('klein', 'Klein disc', Math.atanh, Math.tanh, 'atanh(r)'),
  band,
  ...radial,
  halfPlane,
  {
    id: 'plane',
    name: 'Plane',
    kind: 'E',
    ...infinite,
    toModel: (z) => [...z, 1],
    fromModel: (p) => p.slice(0, 2),
    glsl: 'return vec3(z,1.);',
  },
  {
    id: 'globe',
    name: 'Globe',
    kind: 'S',
    ...discEdge,
    toModel: (z) => [...z, Math.sqrt(Math.max(0, 1 - norm(z) ** 2))],
    fromModel: (p) => (p[2] >= 0 ? p.slice(0, 2) : null),
    glsl: 'return vec3(z,sqrt(max(0.,1.-dot(z,z))));',
  },
  {
    id: 'peirce',
    name: 'Peirce quincuncial',
    kind: 'S',
    ...infinite,
    toModel: toSphere,
    fromModel: fromSphere,
    prelude: peirceGLSL,
    glsl: 'return squareSphere(z);',
  },
  {
    id: 'stereo',
    name: 'Stereographic',
    kind: 'S',
    ...infinite,
    toModel: ([x, y]) => {
      const k = 2 / (1 + x * x + y * y);
      return [k * x, k * y, k - 1];
    },
    fromModel: ([x, y, t]) => [x / (1 + t), y / (1 + t)],
    glsl: 'float k = 2./(1.+dot(z,z)); return vec3(k*z,k-1.);',
  },
];

export function chartShader(chart) {
  return `${chart.prelude || ''}
    float boundary(vec2 z) { return ${chart.edgeGLSL}; }
    vec3 projectScreen(vec2 z) { ${chart.glsl} }`;
}
