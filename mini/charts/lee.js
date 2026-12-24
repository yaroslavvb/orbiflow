// Lee's map from the plane to the sphere, and back. Lay the sphere on a regular tetrahedron
// and unfold that. A triangle as high as the view holds all of it, and half turns about the
// corners of the faces, the knots, repeat it all over the plane. In the middle of the view is
// the middle of an edge.
//
// On one face the map is s(t) with s′² = 1 − s³, for complex numbers from its middle. The
// knots are at the cube roots of 1 times A. The other faces are half turns of the first.
import { backGLSL } from './peirce.js';
import { dot, range } from '../math.js';

const A = 1.4021821053254543; // the integral of ds / √(1 − s³) from 0 to 1
const wide = Math.sqrt(3) * A; // a face, and how high it is
const high = 1.5 * A;
const [p, q] = [Math.sqrt(1 / 3), Math.sqrt(2 / 3)];

// s = Σ aₙ t³ⁿ⁺¹, from s″ = −3/2 s². At a knot each term is an eighth of the last.
const series = [1];
for (const n of range(12).slice(1)) {
  const square = series.reduce((sum, a, i) => sum + a * series[n - 1 - i], 0);
  series.push((-1.5 * square) / (3 * n * (3 * n + 1)));
}
const slopes = series.map((a, n) => (3 * n + 1) * a);
const product = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const cube = (t) => product(t, product(t, t));
function polynomial(list, x) {
  return list.reduceRight(
    (sum, a) => {
      const [u, v] = product(sum, x);
      return [u + a, v];
    },
    [0, 0],
  );
}

// The half turns of the sphere that take the first face to itself and the three others, and
// where the middle of each face is.
const halfTurns = [
  ([x, y, z]) => [x, y, z],
  ([x, y, z]) => [-x, -y, z],
  ([x, y, z]) => [-y, -x, -z],
  ([x, y, z]) => [y, x, -z],
];
const middles = halfTurns.map((turn) => turn([0, -q, p]));

export function toSphere([x, y]) {
  const b = y + 1;
  const a = (x * high) / wide - b / 2;
  const [i, j] = [Math.floor(a), Math.floor(b)];
  // Half a turn about a knot brings a face that points up to one that points down.
  const up = a - i + b - j < 1;
  const across = a + b / 2 - (up ? i + (j + 1) / 2 : i + 1 + j / 2);
  const t = [(y - (up ? j - 2 / 3 : j - 1 / 3)) * -high, across * wide];
  const home = up ? t.map((v) => -v) : t;
  const [u, v] = product(home, polynomial(series, cube(home)));
  const m = (u * u + v * v) / 2;
  const [X, Y, Z] = [Math.SQRT2 * v, -Math.SQRT2 * u, 1 - m].map((w) => w / (1 + m));
  const face = Math.abs((up ? i : i + 1) % 2) + 2 * Math.abs((up ? j + 1 : j) % 2);
  return halfTurns[face]([X, p * Y - q * Z, q * Y + p * Z]);
}

// The place in the triangle in the middle. Newton's method undoes the series.
export function fromSphere(point) {
  const depths = middles.map((m) => dot(m, point));
  const face = depths.indexOf(Math.max(...depths));
  const [x, y, z] = halfTurns[face](point);
  const k = Math.SQRT2 / (1 - q * y + p * z);
  const s = [-(p * y + q * z) * k, x * k];
  let t = s.map((v) => v * (1 + 0.4 * Math.max(0, cube(s)[0])));
  for (let i = 0; i < 8; i++) {
    const c = cube(t);
    const [u, v] = product(t, polynomial(series, c)).map((w, n) => w - s[n]);
    const [d, e] = polynomial(slopes, c);
    const size = d * d + e * e;
    if (size > 1e-12) t = product([u, v], [d / size, -e / size]).map((w, n) => t[n] - w);
  }
  const [u, v] = [t[1] / high, -t[0] / high];
  if (!face) return [u, v - 1 / 3];
  return [[0, 0, 1, -1][face] * (wide / high / 2) - u, (face === 1 ? 1 / 3 : -2 / 3) - v];
}

export const leeGLSL = `
    vec2 c = vec2(z.x*${high / wide}-.5*(z.y+1.),z.y+1.), n = floor(c), f = c-n;
    float up = f.x+f.y < 1. ? 1. : -1.;
    vec2 t = up*vec2((z.y-n.y+(up > 0. ? 2./3. : 1./3.))*${high},
      (n.x-c.x+.5*(n.y-c.y)+(up > 0. ? .5 : 1.))*${wide});
    vec2 cube = times(t,times(t,t)), s = vec2(0.);
    ${series
      .toReversed()
      .map((a) => `s = times(s,cube)+vec2(${a.toExponential()},0.);`)
      .join('\n    ')}
    s = times(s,t);
    float m = .5*dot(s,s);
    vec3 w = vec3(sqrt(2.)*s.y,-sqrt(2.)*s.x,1.-m)/(1.+m);
    w = vec3(w.x,${p}*w.y-${q}*w.z,${q}*w.y+${p}*w.z);
    vec2 odd = mod(n+(up > 0. ? vec2(0.,1.) : vec2(1.,0.)),2.);
    if (odd.y < .5) return odd.x < .5 ? w : vec3(-w.xy,w.z);
    return odd.x < .5 ? vec3(-w.yx,-w.z) : vec3(w.yx,-w.z);`;

export const leeBackGLSL = backGLSL(`
    float row = floor(z.y+1.5);
    vec2 fold = vec2((floor(z.x*${high / wide}-.5*row+.5)+.5*row)*${wide / high},row-1.);`);
