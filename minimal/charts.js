// A chart maps the picture, in view radii with y pointing up, to the model.
// The shader repeats the map in GLSL for every pixel. fromModel undoes it, or
// gives null for a point out of sight, to tell how far a picture goes. Edge
// is positive inside the picture. A drag moves the model straight from one
// point to another. A chart can also have
//   slide      its own motion of the model for a drag from a to b
//   pans       a drag that moves the picture and leaves the model alone
//   level      no turning
//   least      the start of its zoom slider, if a smaller zoom shows no more
//   zoom       limits of its own, inside zoomRange
//   parameter  a reach or pull, adjusted in its settings
import { fromSphere, peirceGLSL, toSphere } from './charts/peirce.js';
import { clamp, compose, horo, mix, mul, times, transpose } from './math.js';

// Any zoom a link can hold.
export const zoomRange = [0.18, 128];
const quarter = Math.PI / 2;
const norm = (p) => Math.hypot(...p);
const along = (p, r) => times(r / (norm(p) || 1), p);
const discEdge = { edge: (p) => 1 - norm(p), edgeGLSL: '1.-length(z)' };
const infinite = { edge: () => 1, edgeGLSL: '1.' };

// A radial chart is a law for the distance d shown at radius r, given by
// d(r), r(d) and d(r) once more in GLSL.
const disc = (id, name, [distance, radius, formula], parameter) => ({
  id,
  name,
  kind: 'H',
  ...discEdge,
  ...(parameter && { parameter, zoom: [0.35, 8] }),
  toModel(p, a = parameter?.start) {
    const d = distance(Math.min(0.99997, norm(p)), a);
    return [...along(p, Math.sinh(d)), Math.cosh(d)];
  },
  fromModel: ([x, y], a = parameter?.start) => along([x, y], radius(Math.asinh(Math.hypot(x, y)), a)),
  glsl: `float r = min(length(z),.99997);
    float d = ${formula};
    return vec3(z*sinh(d)/max(length(z),1e-7),cosh(d));`,
});

// The rim shows the distance a, the reach, and r = f(d)/f(a) inside it.
const reach = (id, name, [f, inverse, formula], options) =>
  disc(id, name, [(r, a) => inverse(r * f(a)), (d, a) => f(d) / f(a), formula], {
    name: 'Reach',
    min: 2,
    fit: (tile) => 2.5 * tile,
    normalizer: (a) => 1 / f(a),
    ...options,
  });
const radial = [
  reach('equi', 'Equidistant disc', [(d) => d, (r) => r, 'r*uRadial.y'], { max: 9, start: 6 }),
  reach('log', 'Log-radial disc', [Math.log1p, Math.expm1, 'exp(r/uRadial.z)-1.'], { max: 12, start: 8 }),
  reach(
    'area',
    'Equal-area disc',
    [(d) => Math.sinh(d / 2), (r) => 2 * Math.asinh(r), '2.*asinh(r/uRadial.z)'],
    { max: 8, start: 5, fit: (tile) => Math.acosh(1 + 12 * (Math.cosh(tile) - 1)) },
  ),
  // A pull of 1 is the Poincaré disc, and ½ would be the Klein disc. The rim
  // is infinitely far. Bound the pivot of a drag at distance 7.6, not the
  // picture.
  disc(
    'soft',
    'Soft disc',
    [(r, a) => 2 * a * Math.atanh(r), (d, a) => Math.tanh(d / (2 * a)), '2.*uRadial.y*atanh(r)'],
    {
      name: 'Pull',
      min: 1,
      max: 4,
      start: 2.5,
      fit: (tile) => Math.max(1.5, tile / (2 * Math.atanh(0.55))),
      normalizer: (a) => 0.5 / a,
      rim: (a) => Math.tanh(7.6 / (2 * a)),
    },
  ),
];

// The ball with the area of one tile, 2π(cosh d − 1) = 2π(cost − 2), sets the
// scale of a surface. A chart opens with 2½ such radii in reach, with twelve
// tiles in equal area, or with one radius at 55% of the way to a soft rim. An
// open tube costs exactly 2 and has no such ball. It opens at start.
export function tune(chart, { cost }, asked) {
  const { parameter } = chart;
  if (!parameter) return null;
  const { min, max, start, fit, normalizer, rim = () => 1 } = parameter;
  const opening = cost > 2 ? fit(Math.acosh(cost - 1)) : start,
    own = clamp(Math.round(opening * 20) / 20, min, max);
  const value = asked !== '' && isFinite(asked) ? clamp(+asked, min, max) : own;
  return {
    ...parameter,
    own,
    value,
    // What the user set, unless it is what the surface chooses anyway.
    chosen: Math.abs(value - own) < 1e-9 ? undefined : value,
    inset: 1 - 0.999 * rim(value),
    // The four numbers of the full viewer. This shader reads the middle two.
    uniforms: { uRadial: [radial.indexOf(chart), value, normalizer(value), 0] },
  };
}

// Translations of the hyperbolic plane across and up the picture.
const across = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
const up = (d) => [1, 0, 0, 0, Math.cosh(d), Math.sinh(d), 0, Math.sinh(d), Math.cosh(d)];

export const charts = [
  disc('disc', 'Poincaré disc', [(r) => 2 * Math.atanh(r), (d) => Math.tanh(d / 2), '2.*atanh(r)']),
  disc('klein', 'Klein disc', [Math.atanh, Math.tanh, 'atanh(r)']),
  {
    id: 'band',
    name: 'Band',
    kind: 'H',
    level: true,
    least: 1,
    edge: ([, y]) => 1 - Math.abs(y),
    edgeGLSL: '1.-abs(z.y)',
    toModel([x, y]) {
      const u = quarter * x,
        v = quarter * clamp(y, -0.9999, 0.9999);
      return [Math.sinh(u) / Math.cos(v), Math.tan(v), Math.cosh(u) / Math.cos(v)];
    },
    fromModel: ([x, y]) => [Math.asinh(x / Math.hypot(1, y)) / quarter, Math.atan(y) / quarter],
    glsl: `vec2 a = z*PI*.5;
      return vec3(sinh(a.x),sin(a.y),cosh(a.x))/max(.0001,cos(a.y));`,
    // Horizontal position is distance along the central geodesic. Move to
    // the matching foot, change height there, then move back along the band.
    slide([x, y], [u, v]) {
      const height = (q) => Math.asinh(Math.tan(q * quarter));
      // A coast can carry its pivot far past the screen. At either end of
      // the band a tiny vertical displacement then requires exponentially
      // large, canceling boosts. Move the pivot inward, keeping the slide
      // length, and limit a single frame to six hyperbolic units.
      const run = clamp((x - u) * quarter, -6, 6);
      return (t) => {
        const foot = clamp(mix(x, u, t / 2) * quarter, -3, 3),
          half = (t * run) / 2,
          rise = clamp(height(y) - height(mix(y, v, t)), -6, 6);
        return compose(across(foot + half), up(rise), across(half - foot));
      };
    },
  },
  ...radial,
  {
    id: 'uhp',
    name: 'Upper half-plane',
    kind: 'H',
    least: 1,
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
    // Affine maps of the complex coordinate, z → scale z + shift, fix the
    // point at infinity. Build the inverse so the camera follows the finger.
    slide:
      ([x, y], [u, v]) =>
      (t) => {
        const scale = (1 + y) / (1 + mix(y, v, t)),
          shift = x - scale * mix(x, u, t);
        return mul(transpose(horo(shift)), up(Math.log(scale)));
      },
  },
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
    pans: true,
    ...infinite,
    toModel: toSphere,
    fromModel: fromSphere,
    glsl: peirceGLSL,
  },
  {
    id: 'stereo',
    name: 'Stereographic',
    kind: 'S',
    ...infinite,
    toModel([x, y]) {
      const k = 2 / (1 + x * x + y * y);
      return [k * x, k * y, k - 1];
    },
    fromModel: ([x, y, t]) => [x / (1 + t), y / (1 + t)],
    glsl: 'float k = 2./(1.+dot(z,z)); return vec3(k*z,k-1.);',
  },
];

export const chartShader = ({ edgeGLSL, glsl }) => `
  uniform vec4 uRadial;
  float boundary(vec2 z) { return ${edgeGLSL}; }
  vec3 projectScreen(vec2 z) { ${glsl} }`;
