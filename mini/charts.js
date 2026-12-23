// A chart maps the picture, in view radii with y pointing up, to the model. It has
//   id, name   for links, for the list and for its icon in ui/icons.js
//   kind       the geometry that it shows, S, E or H
//   toModel    the map, and glsl, the same as the body of a function of z in a shader
//   fromModel  the way back, or null for a point out of sight, to tell how far a
//              picture goes, and backGLSL, the same as the body of a function of p in a
//              shader, or a place outside the edge. It can start from z, which is not
//              far away and shows q
//   edge       the distance to its rim, negative outside, and edgeGLSL, the same
// A drag moves the model straight from one point to another. A chart can also have
//   slide      its own motion of the model for a drag from a to b
//   pans       a drag that moves the picture and leaves the model alone
//   centered   a turn and a zoom about its middle, wherever the hand is
//   level      no turning
//   inset      how far inside its edge the pivot of a drag has to stay
//   least      the start of its zoom slider, if a smaller zoom shows no more
//   zoom       limits of its own, inside zoomRange
//   setting    a number of its own, whose name is its key in a link. See tune below
// A surface opens in the first chart of its geometry, and the first three are in the menu.
import { fromSphere, peirceBackGLSL, peirceGLSL, toSphere } from './charts/peirce.js';
import { clamp, compose, horo, mix, mul, times, transpose } from './math.js';

// The zooms that a link can hold, and a chart without limits of its own.
export const zoomRange = [0.18, 128];
const quarter = Math.PI / 2;
const length = (p) => Math.hypot(...p);
const along = (p, r) => times(r / (length(p) || 1), p);
const discEdge = { edge: (p) => 1 - length(p), edgeGLSL: '1.-length(z)' };
const infinite = { edge: () => 1, edgeGLSL: '1.' };

// A radial chart has a law for the distance d shown at radius r, given by d(r) and
// r(d), and by the formulas for d and for r in GLSL.
const law = ([distance, radius]) => ({
  toModel(p) {
    const d = distance(Math.min(0.99997, length(p)));
    return [...along(p, Math.sinh(d)), Math.cosh(d)];
  },
  fromModel: ([x, y]) => along([x, y], radius(Math.asinh(Math.hypot(x, y)))),
});
const disc = (id, name, [formula, back], more) => ({
  id,
  name,
  kind: 'H',
  ...discEdge,
  ...more,
  glsl: `float r = min(length(z),.99997);
    float d = ${formula};
    return vec3(z*sinh(d)/max(length(z),1e-7),cosh(d));`,
  backGLSL: `float d = asinh(length(p.xy));
    return p.xy*(${back})/max(1e-7,length(p.xy));`,
});

// Some laws have a number a of their own, that a slider sets and a link keeps. The
// shader reads it with a scale that depends on it.
function adjustable(
  id,
  name,
  [distance, radius, ...formulas],
  { scale = () => 1, rim = () => 1, ...setting },
) {
  const at = (a) => ({
    ...law([(r) => distance(r, a), (d) => radius(d, a)]),
    inset: 1 - 0.999 * rim(a),
    uniforms: { setting: [a, scale(a)] },
  });
  return disc(id, name, formulas, { setting, at, ...at(setting.start), zoom: [0.35, 8], centered: true });
}
// The rim shows the distance a, the reach, and r = f(d)/f(a) inside it.
const reach = (id, name, [f, inverse, ...formulas], options) =>
  adjustable(id, name, [(r, a) => inverse(r * f(a)), (d, a) => f(d) / f(a), ...formulas], {
    name: 'Reach',
    min: 2,
    fit: (ball) => 2.5 * ball,
    scale: (a) => 1 / f(a),
    ...options,
  });

// Put in the number that was asked for, or the one that suits the surface. The ball
// with the area of one cell, 2π(cosh d − 1) = 2π(cost − 2), sets the scale of a
// surface. A chart opens with 2½ such radii in reach, with twelve cells in equal
// area, or with one radius at 55% of the way to a soft rim. An open tube costs
// exactly 2 and has no such ball. It opens at start.
export function tune(chart, { cost }, asked) {
  const { setting, at } = chart;
  if (!setting) return chart;
  const { min, max, start, fit } = setting;
  const opening = cost > 2 ? fit(Math.acosh(cost - 1)) : start;
  const own = clamp(Math.round(opening * 20) / 20, min, max);
  const value = asked !== '' && isFinite(asked) ? clamp(+asked, min, max) : own;
  // What the user set, unless it is what the surface chooses anyway.
  const chosen = Math.abs(value - own) < 1e-9 ? undefined : value;
  return { ...chart, ...at(value), setting: { ...setting, own, value, chosen } };
}

// Translations of the hyperbolic plane across and up the picture.
const across = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
const up = (d) => [1, 0, 0, 0, Math.cosh(d), Math.sinh(d), 0, Math.sinh(d), Math.cosh(d)];

export const charts = [
  disc(
    'disc',
    'Poincaré disc',
    ['2.*atanh(r)', 'tanh(.5*d)'],
    law([(r) => 2 * Math.atanh(r), (d) => Math.tanh(d / 2)]),
  ),
  reach('log', 'Log-radial disc', [Math.log1p, Math.expm1, 'exp(r/setting.y)-1.', 'log(1.+d)*setting.y'], {
    max: 12,
    start: 8,
  }),
  {
    id: 'band',
    name: 'Band',
    kind: 'H',
    level: true,
    least: 1,
    edge: ([, y]) => 1 - Math.abs(y),
    edgeGLSL: '1.-abs(z.y)',
    toModel([x, y]) {
      const u = quarter * x;
      const v = quarter * clamp(y, -0.9999, 0.9999);
      return [Math.sinh(u) / Math.cos(v), Math.tan(v), Math.cosh(u) / Math.cos(v)];
    },
    fromModel: ([x, y]) => [Math.asinh(x / Math.hypot(1, y)) / quarter, Math.atan(y) / quarter],
    glsl: `vec2 a = z*PI*.5;
      return vec3(sinh(a.x),sin(a.y),cosh(a.x))/max(.0001,cos(a.y));`,
    // A card can lose the asinh of a large negative number.
    backGLSL: `float x = p.x/length(vec2(1.,p.y));
      return vec2(sign(x)*asinh(abs(x)),atan(p.y))*2./PI;`,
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
        const foot = clamp(mix(x, u, t / 2) * quarter, -3, 3);
        const half = (t * run) / 2;
        const rise = clamp(height(y) - height(mix(y, v, t)), -6, 6);
        return compose(across(foot + half), up(rise), across(half - foot));
      };
    },
  },
  disc('klein', 'Klein disc', ['atanh(r)', 'tanh(d)'], law([Math.atanh, Math.tanh])),
  reach('equi', 'Equidistant disc', [(d) => d, (r) => r, 'r*setting.x', 'd*setting.y'], { max: 9, start: 6 }),
  reach(
    'area',
    'Equal-area disc',
    [(d) => Math.sinh(d / 2), (r) => 2 * Math.asinh(r), '2.*asinh(r/setting.y)', 'sinh(.5*d)*setting.y'],
    { max: 8, start: 5, fit: (ball) => Math.acosh(1 + 12 * (Math.cosh(ball) - 1)) },
  ),
  // A pull of 1 is the Poincaré disc, and ½ would be the Klein disc. The rim
  // is infinitely far. Bound the pivot of a drag at distance 7.6, not the
  // picture.
  adjustable(
    'soft',
    'Soft disc',
    [
      (r, a) => 2 * a * Math.atanh(r),
      (d, a) => Math.tanh(d / (2 * a)),
      '2.*setting.x*atanh(r)',
      'tanh(.5*d/setting.x)',
    ],
    {
      name: 'Pull',
      min: 1,
      max: 4,
      start: 2.5,
      fit: (ball) => Math.max(1.5, ball / (2 * Math.atanh(0.55))),
      rim: (a) => Math.tanh(7.6 / (2 * a)),
    },
  ),
  {
    id: 'uhp',
    name: 'Upper half-plane',
    kind: 'H',
    least: 1,
    edge: ([, y]) => 1 + y,
    edgeGLSL: '1.+z.y',
    toModel([x, y]) {
      const v = Math.max(0.0001, 1 + y);
      const q = (x * x + v * v + 1) / (2 * v);
      return [x / v, q - 1 / v, q];
    },
    fromModel: ([x, y, t]) => [x / (t - y), 1 / (t - y) - 1],
    glsl: `float v = max(.0001,z.y+1.), q = (z.x*z.x+v*v+1.)/(2.*v);
      return vec3(z.x/v,q-1./v,q);`,
    backGLSL: 'return vec2(p.x,1.)/(p.z-p.y)-vec2(0.,1.);',
    // Affine maps of the complex coordinate, z → scale z + shift, fix the
    // point at infinity. Build the inverse so the camera follows the finger.
    slide:
      ([x, y], [u, v]) =>
      (t) => {
        const scale = (1 + y) / (1 + mix(y, v, t));
        const shift = x - scale * mix(x, u, t);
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
    backGLSL: 'return p.xy;',
  },
  {
    id: 'globe',
    name: '3D globe',
    kind: 'S',
    ...discEdge,
    toModel: (z) => [...z, Math.sqrt(Math.max(0, 1 - length(z) ** 2))],
    fromModel: (p) => (p[2] >= 0 ? p.slice(0, 2) : null),
    glsl: 'return vec3(z,sqrt(max(0.,1.-dot(z,z))));',
    backGLSL: 'return p.z > 0. ? p.xy : vec2(2.);',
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
    backGLSL: 'return p.xy/(1.+p.z);',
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
    backGLSL: peirceBackGLSL,
  },
];

export const chartGLSL = ({ edgeGLSL, glsl, backGLSL }) => `
  uniform vec2 setting; // the number of the chart, and the scale of its law there
  float chartEdge(vec2 z) { return ${edgeGLSL}; }
  vec3 toModel(vec2 z) { ${glsl} }
  vec2 fromModel(vec3 p, vec2 z, vec3 q) { ${backGLSL} }`;
