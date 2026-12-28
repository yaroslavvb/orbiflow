// surface-shapes-ends.js: surfaces that run on for ever, each drawn as far out as it is still one clear shape (pure: no page, no GL).
//
// Most are minimal surfaces, films that need no wire: a catenoid, or several that meet. Two have the curvature -1 of the hyperbolic
// plane in space, and the ideal solids have it in hyperbolic space. The last is a curve in the plane of two complex numbers.
// A rim is where one of them is cut off, and no mirror: it gets a thin cord, or the horn fades (`ends`).

import { sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, smoothstep } from './gl-math.js';

const { PI, abs, sin, cos, tan, sinh, cosh, tanh, asin, asinh, atan2, exp, log, pow, sqrt, hypot, min, max, round } = Math, TAU = 2 * PI, DEG = PI / 180;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
/** f of one number, asked once for each. */
const once = (f) => { const known = new Map(); return (t) => { let p = known.get(t); if (!p) known.set(t, (p = f(t))); return p; }; };
/** A chart turned about z. at(t): its outline, [how far out, how high]. */
function spun(name, at, v, n, more) {
  const row = once(at);
  return { name, f: (u, t) => { const p = row(t); return [p[0] * cos(u), p[0] * sin(u), p[1]]; }, u: [0, TAU], v, n, wrapU: true, ...more };
}

// ---------------------------------------------------------------------------------------------------------------
// One end or two.

// Catenoid (Leonhard Euler, 1744): a hanging chain, r = cosh z, turned about its axis. Cut off where z tanh z = 1: a film between
// two rings stands as long as they are less than 0.6627 of their width apart, and these are at that limit (MathWorld, Minimal
// Surface of Revolution, (25)).
const APART = 1.1996786402577;
const catenoid = () => [spun('film', (z) => [cosh(z), z], [-APART, APART], [120, 36])];

// Minding's hourglass (Ferdinand Minding, 1839): of curvature -1, turned about its axis; the band round the waist of a hyperbolic
// cylinder, as far as space has room for it. In the distance s from the waist r = c cosh s; in the slope a of the outline
// r^2 = c^2 + sin^2 a and dz = cos^2 a da / r, and at a = 90 degrees it can go no farther. The waist is as narrow as on the plaster
// that Walther Dyck made in Munich in 1877, and so are the lines: straight ones on the sheet, and all parallel. At the distance t
// along the waist tanh s = A e^-t: they wind towards it for ever.
const WAIST = 0.38;
function neckAt(a) {
  const N = 48, h = a / N;
  let z = 0;
  for (let i = 0; i <= N; i++) { const s = sin(i * h); z += ((i % N ? 2 + 2 * (i % 2) : 1) * (1 - s * s)) / hypot(WAIST, s); }
  return [hypot(WAIST, sin(a)), (z * h) / 3];
}
function neckLines() {
  const on = (a, u) => { const [r, z] = neckAt(a); return [r * cos(u), r * sin(u), z]; };
  const parallel = (side, u) => ({ closed: false, points: range(200, (i) => { const t = 5.3 * (i / 199) ** 2, h = exp(-t) / hypot(1, WAIST); return on(side * asin(min(1, (WAIST * h) / sqrt(1 - h * h))), u + t / WAIST); }) });
  return [{ closed: true, points: range(90, (i) => on(0, (TAU * i) / 90)) }, parallel(1, PI), parallel(-1, 1.5 * PI)];
}

// Enneper's surface (Alfred Enneper, 1864), a plane that is bent and not stretched into n petals, up and down by turns: Weierstrass' f = 1,
// g = z^(n - 1), which is g = z for his own and more petals for the higher orders (Dierkes, Hildebrandt, Sauvigny, Minimal Surfaces, 2010).
// Whatever n is, it is cut off where the sheet has turned by 115 degrees from its middle, a little before two petals touch. Its rows
// are nearer together in the middle: the sheet is so flat there that a long triangle shows as a star.
const enneper = (n) => [{ name: 'disc', u: [0, TAU], v: [0, 1], n: [2 * n * (25 + round(45 / n)), 22], wrapU: true, pole0: true, f: (t, s) => {
  const r = pow(tan(57.5 * DEG * pow(s, 1.9)), 1 / (n - 1)), m = 2 * n - 1, q = pow(r, m) / m;
  return [r * cos(t) - q * cos(m * t), -r * sin(t) - q * sin(m * t), (2 / n) * pow(r, n) * cos(n * t)];
} }];

// Helicoid (Leonhard Euler, 1774; Jean Baptiste Meusnier, 1776): a level line that turns as it climbs. It is a plane, and of all minimal
// surfaces that go on for ever, have no hole and never meet themselves the flat plane is the only other (Meeks and Rosenberg, The uniqueness of
// the helicoid, 2005). Cut out by a ball, two turns high: so its rim is one smooth line, with no corner.
const helicoid = () => [{ name: 'stair', f: (s, a) => { const z = TAU * sin(a), r = s * TAU * cos(a); return [r * cos(z), r * sin(z), z]; }, u: [-1, 1], v: [-PI / 2, PI / 2], n: [28, 220] }];

// Meeks' band (William Meeks, 1981): the first minimal surface with one side and no singular point (MathWorld, Möbius Strip, (15)-(17), with
// r = e^s, by half). (t, s) and (t + pi, -s) are one point. In its middle, s = 0, runs an exact circle.
const meeksAt = (t, s) => { const a = sinh(s), b = cosh(2 * s), c = sinh(3 * s) / 3; return [a * cos(t) + b * cos(2 * t) + c * cos(3 * t), a * sin(t) + b * sin(2 * t) + c * sin(3 * t), 2 * a * sin(t)]; };
const meeks = () => [{ name: 'band', f: (t, s) => meeksAt(t, 0.35 * s), u: [0.3, 0.3 + PI], v: [-1, 1], n: [180, 24] }];

// Plücker's conoid (William Rowan Hamilton, 1830; Julius Plücker, 1868), the cylindroid of Robert Ball's theory of screws: a level line that
// goes up and down twice while it turns once, z = h sin 2t. It has one line for every direction, and they make a Möbius band. Ball had
// it built of wires (Science Museum, 1997-1868): eighteen of them are here, and the stretch of the axis where it passes through itself.
const conoidAt = (t, s) => [1.5 * s * cos(t), 1.5 * s * sin(t), 1.1 * sin(2 * t)];
const conoid = () => [{ name: 'band', f: conoidAt, u: [0.2, 0.2 + PI], v: [-1, 1], n: [180, 22] }];
const conoidLines = () => [{ closed: false, points: [[0, 0, -1.1], [0, 0, 1.1]] }, ...range(18, (i) => ({ closed: false, points: [conoidAt(((i + 0.5) * PI) / 18, -0.99), conoidAt(((i + 0.5) * PI) / 18, 0.99)] }))];

// Pseudosphere (Eugenio Beltrami, 1868): the tractrix turned about its axis, r = 1 / cosh s, z = s - tanh s, of curvature -1; a cusp in its
// true shape. As high for its width as the plaster of 1877 (J. Bacharach, 25 by 18 cm). It ends in a sharp edge, where it lies level:
// there it is rolled under and closed, for the surface below a cusp. (One outline for all of it: the edge taken by itself has no normal.)
const LIP = 0.07, DIP = 18 * DEG, DISH = (1 + LIP * sin(DIP)) / sin(DIP);
function hornAt(v) {
  if (v >= 0) { const s = 0.08 * v; return [1 / cosh(s), s - tanh(s)]; }
  if (v >= -10) { const a = PI / 2 + ((PI - DIP) * v) / 10; return [1 + LIP * cos(a), LIP * sin(a) - LIP]; }
  const a = DIP * (3 + v / 5);
  return [DISH * sin(a), DISH * (cos(DIP) - cos(a)) - LIP * (1 + cos(DIP))];
}
const pseudosphere = () => [spun('horn', hornAt, [-15, 45], [104, 60], { pole0: true, left: (u, v) => smoothstep(45, 32, v) })];

// ---------------------------------------------------------------------------------------------------------------
// Many ends.

// Jorge and Meeks' surfaces with n ends on a ring (1983), and the one with an end at each corner of a tetrahedron (Y. Xu, about 1995), by one
// formula: a sphere less the points v_j, and u on it goes to the sum of (u - (u.v_j) v_j) / (1 - u.v_j) - (n - 1) v_j log(1 - u.v_j). It is
// minimal, half a catenoid grows along each v_j, and u is the sheet's own normal, where the set of the v_j has a rotation about each of them
// (Kato, Umehara and Yamada, An inverse problem of the flux for minimal surfaces, 1997, Theorem 2.4, integrated). Each end has the part of
// the sphere that is nearest to it, and is cut off where that normal is `lean` degrees from its axis: before two trumpets run into each other.
const ring = (n) => range(n, (j) => [cos((TAU * j) / n), sin((TAU * j) / n), 0]);
const TETRA = [[0, 0, 1], [sqrt(8) / 3, 0, -1 / 3], [-sqrt(2) / 3, sqrt(2 / 3), -1 / 3], [-sqrt(2) / 3, -sqrt(2 / 3), -1 / 3]];
function noidAt(V, x, y, z) {
  let X = 0, Y = 0, Z = 0;
  for (let j = 0; j < V.length; j++) {
    const v = V[j], h = x * v[0] + y * v[1] + z * v[2], k = 1 / (1 - h), g = (1 - V.length) * log(1 - h) - h * k;
    X += x * k + v[0] * g; Y += y * k + v[1] * g; Z += z * k + v[2] * g;
  }
  return [X, Y, Z];
}
const noid = (V, lean, nu = 72) => V.map((v, j) => {
  const t0 = tan((lean * DEG) / 2), w = V[(j + 1) % V.length], e = norm(sub(w, mul(v, dot(v, w)))), g = cross(e, v);
  return { name: 'end ' + j, u: [0, TAU], v: [0, 1], n: [nu, 18], wrapU: true, f: (a, s) => {
    const c = cos(a), d = sin(a), x = c * e[0] + d * g[0], y = c * e[1] + d * g[1], z = c * e[2] + d * g[2];
    // (how far it is in this direction to where another end is as near)
    let far = PI;
    for (let k = 0; k < V.length; k++) if (k !== j) far = min(far, atan2(1 - v[0] * V[k][0] - v[1] * V[k][1] - v[2] * V[k][2], x * V[k][0] + y * V[k][1] + z * V[k][2]));
    const t = t0 * pow(tan(far / 2) / t0, s), q = 1 / (1 + t * t), A = (1 - t * t) * q, B = 2 * t * q;
    return noidAt(V, A * v[0] + B * x, A * v[1] + B * y, A * v[2] + B * z);
  } };
});

// Scherk's tower (Heinrich Scherk, 1834): sin z = sinh x sinh y, two walls that cross and never touch, with a window in every storey, turned by a
// right angle from one to the next. It repeats for ever upwards; one storey of each kind, closed up, is a sphere with four punctures. Five
// windows are here, cut out by an egg. Four charts, a wing each, y = asinh(sin z / sinh x) for x > |y|; t counts the storeys, and goes slowly where a
// wing begins at the axis itself. (As a level set its walls had the points, and the windows had corners.)
const TOP = 3.46, storey = (t) => { const k = Math.floor(t), z = PI * (k + sin((PI / 2) * (t - k)) ** 2), n = sin(z), from = asinh(sqrt(abs(n))); return { z, n, from, high: 1 - ((z - PI / 2) / (3 * PI)) ** 2 }; };
const EGG = (2 * storey(TOP).from ** 2) / storey(TOP).high;                   // (the square of its half width: at TOP two wings come to one point of its rim)
function tower() {
  const at = once((t) => {
    const q = storey(t);
    let a = q.from, b = sqrt(EGG * max(0, q.high));
    for (let i = 0, r = b * b; i < 40; i++) { const m = (a + b) / 2; if (m * m + asinh(q.n / sinh(m)) ** 2 < r) a = m; else b = m; }
    return { ...q, to: a };
  });
  const wing = (t, s) => { const { z, n, from, to } = at(t), x = from + (to - from) * s * (0.35 + 0.65 * s); return [x, x ? asinh(n / sinh(x)) : 0, z]; };
  return [([x, y, z]) => [x, y, z], ([x, y, z]) => [-x, -y, z], ([x, y, z]) => [y, x, z], ([x, y, z]) => [-y, -x, z]].flatMap((to) => [
    { name: 'wing', f: (t, s) => to(wing(t, s)), u: [-2, 3], v: [0, 1], n: [80, 12] },
    ...[(w) => TOP + (3 - TOP) * w * w, (w) => 1 - TOP + (TOP - 3) * w * w].map((t) => ({ name: 'end', f: (s, w) => to(wing(t(w), s)), u: [0, 1], v: [0, 1], n: [12, 12], pole0: true })),
  ]);
}

// The regular solids with their corners at infinity in hyperbolic space, seen in Poincaré's ball. Their faces are ideal triangles, joined with no
// shear, three, four or five at a corner: the triangles of Farey's tiling modulo 3, 4 and 5 (R. Schwartz, Congruence Subgroups and Platonic Solids).
// So the skin is hyperbolic everywhere, straight across an edge for whoever lives on it, and has a cusp at each corner; the rotations of the
// solid fold it to the modular surface. One chart to a corner of a face, which is the triangle 0, 1, oo of the half-plane above |z| = 1 and
// |z - 1| = 1: x + iy has the weights x^2 + y^2 - x, 1 - x, x at oo, 0, 1 in Klein's ball.
const PHI = (1 + sqrt(5)) / 2;
const OCTA = [0, 1, 2].flatMap((k) => [1, -1].map((s) => [0, 1, 2].map((i) => (i === k ? s : 0))));
const ICOSA = [1, -1].flatMap((a) => [PHI, -PHI].flatMap((b) => [[0, a, b], [a, b, 0], [b, 0, a]])).map(norm);
function idealAt(a, b, c, x, y) {
  const w = x * x + y * y - x, q = 1 / (w + 1), X = q * (w * a[0] + (1 - x) * b[0] + x * c[0]), Y = q * (w * a[1] + (1 - x) * b[1] + x * c[1]), Z = q * (w * a[2] + (1 - x) * b[2] + x * c[2]), s = 1 / (1 + sqrt(max(0, 1 - X * X - Y * Y - Z * Z)));
  return [s * X, s * Y, s * Z];
}
/** The edge from a to b (x = 0), rounded by a hair as those of the page's other solids: from the point of this face to its mirror image in the next one, by way of the edge. */
function rounded(a, b, c, m, x, y) {
  const q = x * x + y * y, d = (0.07 * q) / (1 + q), t = 0.5 + (0.5 * x) / d, u = 1 - t, E = idealAt(a, b, c, 0, sqrt(q)), P = idealAt(a, b, c, d, sqrt(q - d * d)), k = 2 * u * u * dot(P, m), v = u * u + t * t, w = 2 * u * t;
  return [v * P[0] + w * E[0] - k * m[0], v * P[1] + w * E[1] - k * m[1], v * P[2] + w * E[2] - k * m[2]];
}
function ideal(V, nu, nv) {
  const near = max(...V.slice(1).map((p) => dot(V[0], p))) - 1e-6, joined = (a, b) => a !== b && dot(a, b) > near, charts = [], HIGH = 40;
  for (const a of V) for (const b of V) for (const c of V) {
    if (!joined(a, b) || !joined(b, c) || !joined(c, a) || dot(cross(b, a), c) < 0) continue;
    const mb = norm(cross(a, b)), mc = norm(cross(a, c));
    charts.push({ name: 'corner', u: [0, 1], v: [0, 1], n: [nu, nv], left: () => 1, f: (u, s) => {
      const x = u - (0.75 / TAU) * sin(TAU * u), low = sqrt(1 - min(x * x, (1 - x) * (1 - x))), t = ((1 - s) * (HIGH - low)) / (HIGH + low), y = (low * (1 + t)) / (1 - t), p = x * x + y * y, q = p - 2 * x + 1;
      if (x < (0.07 * p) / (1 + p)) return rounded(a, b, c, mb, x, y);
      return 1 - x < (0.07 * q) / (1 + q) ? rounded(a, c, b, mc, 1 - x, y) : idealAt(a, b, c, x, y);
    } });
  }
  return charts;
}

// Fermat's cubic x^3 + y^3 = 1 in the plane of two complex numbers: a torus less the three points at infinity. As Andrew Hanson draws it (A
// Construction for Computer Visualization of Certain Complex Curves, Notices AMS 41, 1994, (3)): x^3 = cos^2 and y^3 = sin^2 of one complex angle, in nine
// patches, seen from four dimensions as (Re x, Re y, (Im x + Im y) / sqrt 2). It passes through itself in the picture alone. (The rows
// are not spaced alike from both ends of the angle: two patches that cross on the picture's mirror would have points there in common, and be welded.)
const THIRD = TAU / 3;
const fermat = () => range(9, (i) => ({ name: 'patch ' + i, u: [-1, 1], v: [0, 1], n: [24, 20], f: (h, s) => {
  const a = (PI / 2) * s * (1.1 - 0.1 * s), cr = cosh(h) * cos(a), ci = sinh(h) * sin(a), sr = cosh(h) * sin(a), si = -sinh(h) * cos(a);
  const p = pow(hypot(cr, ci), 2 / 3), P = THIRD * (atan2(ci, cr) / PI + (i % 3)), q = pow(hypot(sr, si), 2 / 3), Q = THIRD * (atan2(si, sr) / PI + Math.floor(i / 3));
  return [p * cos(P), q * cos(Q), (p * sin(P) + q * sin(Q)) * Math.SQRT1_2];
} }));

// ---------------------------------------------------------------------------------------------------------------

const open = (id, az, el, charts, more) => ({ id, closed: false, ends: true, sides: 2, charts, front: 1, eye: { az, el }, ...more });
export const ENDS = {
  catenoid: open('catenoid', 20, 20, catenoid),
  minding_neck: open('minding_neck', 20, 14, () => [spun('neck', neckAt, [-PI / 2, PI / 2], [108, 52])], { lines: neckLines }),
  enneper: open('enneper', 22, 48, () => enneper(2)),
  enneper_3: open('enneper_3', 15, 60, () => enneper(3)),
  enneper_4: open('enneper_4', 12, 65, () => enneper(4)),
  enneper_5: open('enneper_5', 10, 65, () => enneper(5)),
  enneper_6: open('enneper_6', 10, 65, () => enneper(6)),
  enneper_7: open('enneper_7', 8, 65, () => enneper(7)),
  enneper_8: open('enneper_8', 8, 65, () => enneper(8)),
  helicoid: open('helicoid', 75, 26, helicoid),
  meeks_band: open('meeks_band', -70, 50, meeks, { sides: 1, lines: () => [{ closed: true, points: range(120, (i) => meeksAt((PI * i) / 120, 0)) }] }),
  cylindroid: open('cylindroid', 0, 25, conoid, { sides: 1, lines: conoidLines }),
  pseudosphere: open('pseudosphere', 20, 18, pseudosphere),
  trinoid: open('trinoid', 28, 24, () => noid(ring(3), 32)),
  tetranoid: open('tetranoid', 20, 20, () => noid(TETRA, 22)),
  noid_4: open('noid_4', 25, 40, () => noid(ring(4), 22)),
  noid_5: open('noid_5', 18, 45, () => noid(ring(5), 18, 64)),
  noid_6: open('noid_6', 15, 48, () => noid(ring(6), 15, 64)),
  scherk_tower: open('scherk_tower', 29, 17, tower, { front: -1 }),
  ideal_tetrahedron: open('ideal_tetrahedron', -110, 5, () => ideal([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(norm), 14, 16)),
  ideal_octahedron: open('ideal_octahedron', 40, 28, () => ideal(OCTA, 14, 16)),
  ideal_icosahedron: open('ideal_icosahedron', 14, 20, () => ideal(ICOSA, 12, 14)),
  fermat_cubic: open('fermat_cubic', 150, 30, fermat, { front: -1 }),
};
