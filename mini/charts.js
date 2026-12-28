// A chart maps the picture, in view radii with y pointing up, to the model. It has
//   id, name   for links, for the list and for its icon in ui/icons.js
//   kind       the geometry that it shows, S, E or H, or the strip of a frieze up to its rims, or a rosette
//   toModel    the map, and glsl, the same as the body of a function of z in a shader
//   fromModel  the way back, or null for a point out of sight, to tell how far a
//              picture goes, and backGLSL, the same as the body of a function of p in a
//              shader, or a place outside the edge. It can start from z, which is not
//              far away and shows q
//   edge       the distance to its rim, negative outside, and edgeGLSL, the same
//   round      an end at a circle. It stands beside the toolbar and not under it
// A drag moves the model straight from one point to another. A chart can also have
//   slide      its own motion of the model for a drag from a to b. It can keep a depth
//   turn       its own motion of the model for a turn of the picture about its middle
//   along      how far a drag from a to b goes along the only way that there is
//   pans       a drag that moves the picture and leaves the model alone
//   tall       how far up and down it pans
//   fits       a zoom at the start that shows a few cells, where others show a whole ball
//   centered   a turn about its middle, wherever the hand is, and in the hyperbolic plane a drag
//   level      no turning
//   inset      how far inside its edge the pivot of a drag has to stay
//   zoom       limits of its own, inside zoomRange
//   setting    a number of its own, whose name is its key in a link. See tune below
//   aside      no place in the menu, only in the card
//   opposite   surfaces only with, or only without, a symmetry to the opposite point
//   middle     a place to tell its scale by, where that is not its center
// A surface opens in the first chart of its geometry.
import * as lee from './charts/lee.js';
import * as peirce from './charts/peirce.js';
import { apply, clamp, compose, horo, mix, mul, rotation, spaces, times, transpose } from './math.js';

// The zooms that a link can hold, and a chart without limits of its own.
export const zoomRange = [0.18, 128];
const quarter = Math.PI / 2;
const length = (p) => Math.hypot(...p);
const along = (p, r) => times(r / (length(p) || 1), p);
const discEdge = { round: true, zoom: [0.35, 128], edge: (p) => 1 - length(p), edgeGLSL: '1.-length(z)' };
const infinite = { edge: () => 1, edgeGLSL: '1.' };

// The ball of the Riemann sphere leans back by 32°, so that its pole of far points is behind.
const [c, s] = [Math.cos, Math.sin].map((f) => f((32 * Math.PI) / 180));
const tilt = [1, 0, 0, 0, c, s, 0, -s, c];
const tiltGLSL = `mat3(${transpose(tilt)})`;
const wide = 2.35; // radians of the ball in Mercator's map, or units of a strip, to a view radius
const stereographic = {
  kind: 'S',
  toModel([x, y]) {
    const k = 2 / (1 + x * x + y * y);
    return [k * x, k * y, k - 1];
  },
  fromModel: ([x, y, t]) => [x / (1 + t), y / (1 + t)],
  glsl: 'float k = 2./(1.+dot(z,z)); return vec3(k*z,k-1.);',
  backGLSL: 'return p.xy/(1.+p.z);',
};
// The half of a ball that faces us.
const globe = {
  kind: 'S',
  ...discEdge,
  toModel: (z) => [...z, Math.sqrt(Math.max(0, 1 - length(z) ** 2))],
  fromModel: (p) => (p[2] >= 0 ? p.slice(0, 2) : null),
  glsl: 'return vec3(z,sqrt(max(0.,1.-dot(z,z))));',
  backGLSL: 'return p.z > 0. ? p.xy : vec2(2.);',
};

// A radial chart has a law for the distance d shown at radius r, given by d(r) and
// r(d), and by the formulas for d and for r in GLSL. Some laws have a number a of their own.
const law = ([distance, radius], a) => ({
  toModel(p) {
    const d = distance(Math.min(0.99997, length(p)), a);
    return [...along(p, Math.sinh(d)), Math.cosh(d)];
  },
  fromModel: ([x, y]) => along([x, y], radius(Math.asinh(Math.hypot(x, y)), a)),
});
const disc = (id, name, [formula, back], more) => ({
  id,
  name,
  kind: 'H',
  aside: !['disc', 'log'].includes(id),
  ...discEdge,
  ...more,
  glsl: `float r = min(length(z),.99997);
    float d = ${formula};
    return vec3(z*sinh(d)/max(length(z),1e-7),cosh(d));`,
  backGLSL: `float d = asinh(length(p.xy));
    return p.xy*(${back})/max(1e-7,length(p.xy));`,
});

// A slider sets such a number, and a link keeps it. The shader reads it with a
// scale that depends on it.
function adjustable(id, name, [distance, radius, ...formulas], { scale = () => 1, ...setting }) {
  const at = (a) => ({ ...law([distance, radius], a), uniforms: { setting: [a, scale(a)] } });
  return disc(id, name, formulas, { setting, at, ...at(setting.start), zoom: [0.35, 8], centered: true });
}
// The rim is infinitely far. A pull of 1 is the Poincaré disc, and of ½ the Klein disc.
const pull = [(r, a) => 2 * a * Math.atanh(r), (d, a) => Math.tanh(d / (2 * a))];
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

// A strip only goes along, and a rosette round. A hand can take hold of either from anywhere, and takes it so
// far to the right, or clockwise, when it goes from a to b.
const oneWay = (kind, along, go) => ({ kind, along, slide: (a, b) => (t) => go(-t * along(a, b)) });
// The angle that it goes about the middle, and less where it passes that.
const round = ([x, y], [u, v]) => Math.atan2(y * u - x * v, Math.max(x * u + y * v, 1 / 16));
// So many periods of a strip closed to a ring, whose middle line has a radius of 0.54.
function ring(periods) {
  const k = periods / Math.PI; // units of the strip to a radian
  const [outer, inner] = [1, -1].map((y) => 0.54 * Math.exp(y / k));
  return {
    uniforms: { setting: [k, 1 / k] },
    edge: (z) => Math.min(outer - length(z), length(z) - inner),
    toModel: ([x, y]) => [k * Math.atan2(x, y), k * Math.log(Math.hypot(x, y) / 0.54), 1],
    fromModel: ([x, y]) => times(0.54 * Math.exp(y / k), [Math.sin(x / k), Math.cos(x / k)]),
    ...oneWay('strip', (a, b) => k * round(a, b), spaces.E.slide),
    turn: (angle) => (t) => spaces.E.slide(-t * k * angle),
  };
}

// Translations of the hyperbolic plane across and up the picture.
const across = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
const up = (d) => [1, 0, 0, 0, Math.cosh(d), Math.sinh(d), 0, Math.sinh(d), Math.cosh(d)];

function banded([x, y], most) {
  const u = quarter * x;
  const v = quarter * clamp(y, -most, most);
  return [Math.sinh(u) / Math.cos(v), Math.tan(v), Math.cosh(u) / Math.cos(v)];
}

export const charts = [
  disc('disc', 'Poincaré disc', ['2.*atanh(r)', 'tanh(.5*d)'], law(pull, 1)),
  reach('log', 'Log-radial disc', [Math.log1p, Math.expm1, 'exp(r/setting.y)-1.', 'log(1.+d)*setting.y'], {
    max: 12,
    start: 8,
  }),
  {
    id: 'band',
    name: 'Band',
    kind: 'H',
    level: true,
    zoom: [1, 128],
    edge: ([, y]) => 1 - Math.abs(y),
    edgeGLSL: '1.-abs(z.y)',
    toModel: (z) => banded(z, 0.9999),
    fromModel: ([x, y]) => [Math.asinh(x / Math.hypot(1, y)) / quarter, Math.atan(y) / quarter],
    glsl: `vec2 a = z*PI*.5;
      return vec3(sinh(a.x),sin(a.y),cosh(a.x))/max(.0001,cos(a.y));`,
    backGLSL: 'return vec2(arsinh(p.x/length(vec2(1.,p.y))),atan(p.y))*2./PI;',
    // The picture stands level by one line of the model, and keeps how deep that is under
    // the middle. Then how it stands depends on where it is, not on the way there. Go along
    // the line, and up or down from it. By the edge a small step would be a very long way.
    slide(a, b, stand) {
      const from = stand.depth;
      const p = apply(up(from), banded(a, 0.955));
      const q = banded(b, 0.955);
      const off = Math.hypot(1, q[0]);
      const to = Math.asinh(p[1] / off) - Math.asinh(q[1] / off);
      stand.depth = clamp(to, -8, 8); // further off numbers fail, so another line has to do
      const foot = ([x, , t]) => Math.atanh(x / t);
      const run = foot(p) - foot(apply(up(to), q));
      return (t) => compose(up(-from), across(t * run), up(mix(from, to, t)));
    },
  },
  disc('klein', 'Klein disc', ['atanh(r)', 'tanh(d)'], law(pull, 0.5)),
  reach('equi', 'Equidistant disc', [(d) => d, (r) => r, 'r*setting.x', 'd*setting.y'], { max: 9, start: 6 }),
  reach(
    'area',
    'Equal-area disc',
    [(d) => Math.sinh(d / 2), (r) => 2 * Math.asinh(r), '2.*asinh(r/setting.y)', 'sinh(.5*d)*setting.y'],
    { max: 8, start: 5, fit: (ball) => Math.acosh(1 + 12 * (Math.cosh(ball) - 1)) },
  ),
  adjustable('soft', 'Soft disc', [...pull, '2.*setting.x*atanh(r)', 'tanh(.5*d/setting.x)'], {
    name: 'Pull',
    min: 1,
    max: 4,
    start: 2.5,
    fit: (ball) => Math.max(1.5, ball / (2 * Math.atanh(0.55))),
  }),
  {
    id: 'uhp',
    name: 'Upper half-plane',
    kind: 'H',
    aside: true,
    zoom: [1, 128],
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
    name: 'Flat plane',
    kind: 'E',
    ...infinite,
    fits: true,
    toModel: (z) => [...z, 1],
    fromModel: (p) => p.slice(0, 2),
    glsl: 'return vec3(z,1.);',
    backGLSL: 'return p.xy;',
  },
  // The plane seen from a ball that lies on it, straight through its middle. Leave out the
  // last thousandth, where cells are too far away for the fold and too small to see.
  {
    id: 'proj',
    name: 'Projective disc',
    kind: 'E',
    ...discEdge,
    inset: 0.02,
    toModel: ([x, y]) => [...times(5.2 / Math.sqrt(1 - Math.min(0.998, x * x + y * y)), [x, y]), 1],
    fromModel: ([x, y]) => times(1 / Math.hypot(5.2, x, y), [x, y]),
    glsl: 'return vec3(5.2*z/sqrt(1.-min(.998,dot(z,z))),1.);',
    backGLSL: 'return p.xy/length(vec3(p.xy,5.2));',
  },
  // The plane on a ball, by stereographic projection from a pole that is tilted out of sight.
  {
    id: 'riemann',
    name: 'Riemann sphere',
    kind: 'E',
    ...discEdge,
    centered: true,
    inset: 0.02,
    toModel: (z) => [...times(4.2, stereographic.fromModel(apply(transpose(tilt), globe.toModel(z)))), 1],
    fromModel: ([x, y]) => globe.fromModel(apply(tilt, stereographic.toModel([x / 4.2, y / 4.2]))),
    glsl: `vec3 p = vec3(z,sqrt(max(0.,1.-dot(z,z))))*${tiltGLSL};
      return vec3(4.2*p.xy/(1.+p.z),1.);`,
    backGLSL: `vec2 u = p.xy/4.2;
      float k = 2./(1.+dot(u,u));
      vec3 seen = ${tiltGLSL}*vec3(k*u,k-1.);
      return seen.z > 0. ? seen.xy : vec2(2.);`,
  },
  {
    id: 'strip',
    name: 'Flat strip',
    ...oneWay('strip', ([x], [u]) => wide * (u - x), spaces.E.slide),
    level: true,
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
    ...discEdge,
    zoom: [0.35, 3.2], // any closer the window can lie in the hole
    middle: [0, 0.54],
    at: ring,
    ...ring(8),
    edgeGLSL: 'min(.54*exp(setting.y)-length(z),length(z)-.54*exp(-setting.y))',
    // The angle leaps at the bottom, and the slopes of the picture with it. There take the one that
    // leaps at the top.
    glsl: `float a = atan(z.x,z.y), b = atan(-z.x,-z.y)+PI;
      return setting.x*vec3(fwidth(a) > fwidth(b)+.1 ? b : a,log(length(z)/.54),setting.y);`,
    backGLSL: 'vec2 a = p.xy*setting.y; return .54*exp(a.y)*vec2(sin(a.x),cos(a.x));',
  },
  // The plane of a rosette, whose far points are the south pole of a ball.
  {
    id: 'plane',
    name: 'Flat plane',
    ...stereographic,
    ...infinite,
    ...oneWay('rosette', round, (x) => rotation(-x)),
    turn: (angle) => (t) => rotation(t * angle),
  },
  { id: 'riemann', name: 'Riemann sphere', ...globe, kind: 'rosette' },
  { id: 'globe', name: '3D globe', ...globe },
  { id: 'stereo', name: 'Stereographic', ...stereographic, ...infinite },
  { id: 'peirce', name: 'Peirce quincuncial', kind: 'S', pans: true, ...infinite, ...peirce },
  {
    id: 'mercator',
    name: 'Mercator',
    kind: 'S',
    pans: true,
    tall: 0.94,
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
    fromModel: ([x, y, t]) => (t >= 0 ? [x / (1 + t), y / (1 + t)] : null),
    backGLSL: 'return p.z > 0. ? p.xy/(1.+p.z) : vec2(2.);',
  },
  {
    id: 'lambert',
    name: 'Equal-area disc',
    kind: 'S',
    aside: true,
    ...discEdge,
    opposite: false,
    toModel([x, y]) {
      const r = Math.min(1, x * x + y * y);
      return [...times(2 * Math.sqrt(1 - r), [x, y]), 1 - 2 * r];
    },
    fromModel: ([x, y, t]) => times(1 / Math.sqrt(Math.max(1e-12, 2 + 2 * t)), [x, y]),
    glsl: 'float r = min(1.,dot(z,z)); return vec3(2.*sqrt(1.-r)*z,1.-2.*r);',
    backGLSL: 'return p.xy/sqrt(max(1e-7,2.+2.*p.z));',
  },
  { id: 'lee', name: 'Lee tetrahedral', kind: 'S', aside: true, pans: true, ...infinite, ...lee },
];

export const chartGLSL = ({ kind, edgeGLSL, glsl, backGLSL }) => `
  const vec3 border = vec3(${kind === 'strip' ? '0.' : '.32,.38,.37'}); // a strip has no line at its rims
  uniform vec2 setting; // the number of the chart, and the scale of its law there
  // A card can lose the asinh of a large negative number.
  float arsinh(float x) { return sign(x)*asinh(abs(x)); }
  float chartEdge(vec2 z) { return ${edgeGLSL}; }
  vec3 toModel(vec2 z) { ${glsl} }
  vec2 fromModel(vec3 p, vec2 z, vec3 q) { ${backGLSL} }`;
