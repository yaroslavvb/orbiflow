// A chart maps the picture, in view radii with y pointing up, to the model. It has
//   id, name   for links, for the list and for its icon in ui/icons.js
//   kind       the geometry that it shows, S, E or H, or the strip of a frieze up to its rims, or a rosette
//   toModel    the map, and glsl, the same as the body of a function of z in a shader
//   fromModel  the way back, to tell how far a picture goes, and backGLSL, the same as the
//              body of a function of p in a shader, or a place outside the edge for a point
//              out of sight. It can start from z, which is not far away and shows q
//   edge       the distance to its rim, negative outside, and edgeGLSL, the same
//   zoom       the limits of its zoom, inside zoomRange
//   round      an end at a circle. It stands beside the toolbar and not under it
// A drag moves the model straight from one point to another. A chart can also have
//   slide      its own motion of the model for a drag from a to b. It can keep a depth
//   along      how far a drag from a to b goes along the only way that there is, and less within r of the middle
//   go         the motion of the model for so far along that way
//   pans       a drag moves the picture and not the model, up and down at most so far
//   fits       a zoom at the start that shows a few cells, where others show a whole ball
//   ball       the space and the map of a ball that the model lies on. A hand turns that ball, and the model
//              stays where it is on it. The maps above get the turn as well, or else take that of the start
//   under      the point of that ball where a point of a plane lies. Play rolls such a ball too
//   centered   a drag and a turn by its middle, wherever the hand is
//   level      no turning
//   inset      how far inside its edge the pivot of a drag has to stay
//   opposite   surfaces only with a symmetry to the opposite point
//   middle     a place to tell its scale by, where that is not its center
//   largest    how large the largest copies in sight are for a turn of its ball, beside those of the whole ball
//   far        points that are too many walls away to go home over them one by one
//   swatch     for copies as small as you like, a flat chart and how much of that the pattern repeats
//   on         (scene, tc) => what of it depends on the surface, such as its map and its uniforms
// A surface opens in the first chart of its kind.
import * as peirce from './charts/peirce.js';
import { identity } from './copies.js';
import { fold } from './fold.js';
import { I3, apply, clamp, compose, mix, mul, range, rotation, spaces, times, transpose } from './math.js';

// The zooms that a link can hold, and a chart without an end.
export const zoomRange = [0.18, 128];
const quarter = Math.PI / 2;
const length = (p) => Math.hypot(...p);
const along = (p, r) => times(r / (length(p) || 1), p);
const discEdge = { round: true, zoom: [0.35, 128], edge: (p) => 1 - length(p), edgeGLSL: '1.-length(z)' };
const infinite = { zoom: zoomRange, edge: () => 1, edgeGLSL: '1.' };

const wide = 2.35; // radians of the ball in Mercator's map, or units of a strip, to a view radius
const stereographic = {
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
const turning = {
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

// A radial chart has a law for the distance d shown at radius r. Give d(r) and r(d), each here and in GLSL.
const radial = ([distance, distanceGLSL], [radius, radiusGLSL]) => ({
  kind: 'H',
  ...discEdge,
  toModel(p) {
    const d = distance(Math.min(0.99997, length(p)));
    return [...along(p, Math.sinh(d)), Math.cosh(d)];
  },
  fromModel: ([x, y]) => along([x, y], radius(Math.asinh(Math.hypot(x, y)))),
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

// A strip only goes along, and a rosette round. A hand can take hold of either from anywhere, and takes it so
// far to the right, or through such an angle clockwise, when it goes from a to b.
const oneWay = (along, go) => ({ along, go, slide: (a, b, r) => (t) => go(-t * along(a, b, r)) });
const straight = ([x], [u]) => u - x;
const round = ([x, y], [u, v], r) => Math.atan2(y * u - x * v, Math.max(x * u + y * v, r * r));
// What a step to a copy of the cell does to that, and after how many of them its ink and its clock are the same again.
const taken = (scene, tc, step) => fold(scene, tc, { matrix: mul(step, scene.world), copy: identity }).copy;
function meeting(scene, tc, step) {
  const [shift, delay, way] = taken(scene, tc, step);
  const whole = (x) => Math.abs(x - Math.round(x)) < 1e-6;
  return range(100).find((n) => n && whole(n * shift) && whole(way > 0 ? n * delay : n / 2));
}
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
    ...oneWay(round, (angle) => spaces.E.slide(k * angle)),
  };
}

const plane = {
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
const laid = (units, maps) => (scene, tc) => {
  const turns = Math.max(1, ...scene.features.map((f) => f.order ?? 1));
  const cells = scene.walls.some((w) => w.what.flip) ? 2 * turns : turns;
  const setting = units * Math.sqrt(Math.max(1, cells / 2));
  const repeat = scene.repeat.map((d, i) => d * meeting(scene, tc, spaces.E.slide(d, i * quarter)));
  // Two steps at once never turn time round, so any number of them only adds to the shift and the delay.
  const steps = times(2, scene.repeat);
  const drift = steps.flatMap((d, i) => taken(scene, tc, spaces.E.slide(d, i * quarter)).slice(0, 2));
  const uniforms = { setting, steps, drift };
  return { ...maps(setting), uniforms, far: true, swatch: { chart: { ...plane, far: true }, repeat } };
};

// Translations of the hyperbolic plane across and up the picture.
const across = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
const up = (d) => [1, 0, 0, 0, Math.cosh(d), Math.sinh(d), 0, Math.sinh(d), Math.cosh(d)];

function banded([x, y], most) {
  const u = quarter * x;
  const v = quarter * clamp(y, -most, most);
  return [Math.sinh(u) / Math.cos(v), Math.tan(v), Math.cosh(u) / Math.cos(v)];
}

export const charts = [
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
    slide(a, b, _, stand) {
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
  plane,
  // The plane seen from a ball that lies on it, straight through its middle. Leave out the
  // last thousandth, where all is infinitely far.
  {
    id: 'proj',
    name: 'Projective disc',
    kind: 'E',
    ...discEdge,
    inset: 0.02,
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
  {
    id: 'strip',
    name: 'Flat strip',
    kind: 'strip',
    ...oneWay(straight, (x) => spaces.E.slide(wide * x)),
    level: true,
    zoom: zoomRange,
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
    ...oneWay(round, (angle) => rotation(-angle)),
  },
  { ...turning, kind: 'rosette' },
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

export const chartGLSL = ({ kind, edgeGLSL, glsl, backGLSL, ball }) => `
  const vec3 border = vec3(${kind === 'strip' ? '0.' : '.32,.38,.37'}); // a strip has no line at its rims
  uniform float setting; // a scale of the chart that depends on the surface
  uniform mat3 ball; // how the ball under the model is turned
  const bool onBall = ${!!ball};
  // A card can lose the asinh of a large negative number.
  float arsinh(float x) { return sign(x)*asinh(abs(x)); }
  float chartEdge(vec2 z) { return ${edgeGLSL}; }
  vec3 toModel(vec2 z, mat3 ball) { ${glsl} }
  vec2 fromModel(vec3 p, vec2 z, vec3 q) { ${backGLSL} }`;
