// surface-shapes-lawson.js: three more of Lawson's surfaces of the 3-sphere (H. Blaine Lawson, Complete minimal surfaces in S^3, Annals
// of Mathematics 92, 1970). The one with two handles is in surface-shapes-handles.js.
//
// The 3-sphere is |z|^2 + |w|^2 = 1. Take 2n points evenly round its circle w = 0 and 2m round the circle z = 0, and join each to each: a
// frame of n m great circles, whose meshes have four sides. A soap film in one of them, carried on by half turns about the frame, comes to
// be a closed surface with (n - 1)(m - 1) handles. It parts the 3-sphere into two halves of one shape, and each is a thickened graph: n
// houses on the one circle, m utilities on the other, and a pipe from each to each.
//
// It is laid in space as Lambert laid the globe on paper (1772): a point goes in its own direction from the middle, as far as its chord is
// long. So the whole 3-sphere is a ball of radius 2, and its rim is one point, in the middle of a room of the half outside. (Stereographic
// projection blows up what is near that point: these surfaces were lumps with a small hole.)

import { add3 as add, dot3 as dot, norm3 as norm, scale3 as mul } from './gl-math.js';
import { levelMesh } from './surface-level.js';

const { PI, abs, acos, cos, floor, max, min, sin, sqrt } = Math, TAU = 2 * PI, NO_SEAMS = () => [], times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/**
 * The sheet f = 0 between -a, -b, -c and a, b, c. The level plane is a mirror of all three surfaces: what lies above it is cut into
 * triangles, and its image put below: half the work. (The box goes on below the plane, for a sheet is cut clean only where it goes on.)
 */
function sheet(f, [a, b, c], cells) {
  const { pos, nrm, tri } = levelMesh({ f, box: [[-a, -b, -0.2 * c], [a, b, c]], cells, keep: (x, y, z) => z, rounds: 3 }), n = pos.length / 3, m = tri.length, image = [];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = pos.slice(3 * i, 3 * i + 3), [u, v, w] = nrm.slice(3 * i, 3 * i + 3);
    if (abs(z) < 1e-6) image.push(i); else { image.push(pos.length / 3); pos.push(x, y, -z); nrm.push(u, v, -w); }
  }
  return { pos, nrm, tri: times(2 * m, (i) => (i < m ? tri[i] : image[tri[i - m + [0, 1, -1][i % 3]]])) };
}

// n = m = 3: three houses and three utilities. The film is Re z^3 (1 - c) + Re w^3 (1 + c) = 0 with c = 0.0992 (|z|^2 - |w|^2), to within
// 0.0001 (the number for which its mean curvature is least). The utility in the middle is w = 1, and w = -1 is all round. The two sides
// are alike in the 3-sphere, not here: what swaps them, for 333x and *3333, is no motion of space.
//
// It is cut into triangles on another map: what is 2t / sqrt(1 + t^2) from the middle here is t / sqrt(1 + 0.3 t^2) from it there. (Lambert
// presses flat what is far out, and the lips of the windows are sharp by that: triangles of one size left them ragged.)
const film33 = (x, y, z) => {
  const r = min(1 / 0.3, x * x + y * y + z * z), m = 1 / (1 + 0.7 * r), s = 2 * m * sqrt(1 - 0.3 * r), a = s * x, b = s * y, c = m * (1 - 1.3 * r), d = s * z, k = 0.09916 * (2 * (a * a + b * b) - 1);
  return (k - 1) * a * (a * a - 3 * b * b) - (k + 1) * c * (c * c - 3 * d * d);
};
/** From there to here: a point p goes to 2p / sqrt(1 + 0.7 p.p), and a normal n at p to n + 0.7 (n.p) p. */
function carried(mesh) {
  const { pos, nrm } = mesh;
  for (let i = 0; i < pos.length; i += 3) {
    const p = pos.slice(i, i + 3), n = nrm.slice(i, i + 3), k = 2 / sqrt(1 + 0.7 * dot(p, p)), q = norm(add(n, mul(p, 0.7 * dot(n, p))));
    for (let j = 0; j < 3; j++) { pos[i + j] = k * p[j]; nrm[i + j] = q[j]; }
  }
  return mesh;
}
/** Its frame, drawn: the circles z = cos t e^(ia), w = sin t e^(ib), where a and b are 30, 90 and 150 degrees. They cut the sheet into 18 copies of *3333. */
const frame33 = () => times(9, (i) => {
  const a = (PI * ((i % 3) + 0.5)) / 3, b = (PI * (floor(i / 3) + 0.5)) / 3;
  return { closed: true, points: times(150, (j) => { const t = (TAU * j) / 150, c = cos(t), d = sin(t), k = sqrt(2 / (1 + d * cos(b))); return [k * c * cos(a), k * c * sin(a), k * d * sin(b)]; }) };
});

// m = 2: a lantern. The two utilities are its floor and its roof, the houses its n pillars; w = -i is in the middle, and w = i all round.
// The film is Re w^2 + P(|w|^2) Re z^n = 0, to within 0.0006 (P has three numbers, found as above). Its windows are low. So the 3-sphere is
// drawn out three times across the ring that they stand in: (z, w) goes to (z, 3w), and that back to length 1. It is a linear map of
// 4-space, so great circles stay great circles, and the motions of the film stay motions. The point (z, w) of the drawing is
// (3z, w) / sqrt(m) of the film, with m = 9 - 8 |w|^2.
const FIVE = (t) => 0.088149 + t * (0.1113 * t - 0.134822), SIX = (t) => 0.059017 + t * (0.170662 * t - 0.149989);
const lantern = (n, P) => (x, y, z) => {
  const r = min(4, x * x + y * y + z * z), q = 1 - r / 4, h = r / 2 - 1, e = q * z * z, w = e + h * h, m = 9 - 8 * w, s = 3 * sqrt(q / m);
  let a = 1, b = 0;                                                         // (z^n = a + ib, of the film)
  for (let i = 0; i < n; i++) { const c = s * (a * x - b * y); b = s * (a * y + b * x); a = c; }
  return h * h - e - m * P(w / m) * a;
};
/**
 * The lines in which the mirrors meet the sheet. The mirrors are the upright planes through the pillars and through the windows, the level
 * plane, and a sphere, which takes the inside of the lantern to its outside. Five pillars: all the lines, and they cut the sheet into 40
 * copies of *2225. Six: those of the pillars' planes and the sphere (all: false), which are the mirrors of *3*; they leave 12 annuli, each
 * made of two copies.
 */
const mirrors = (n, P, all) => () => {
  /** (Im w)^2 - (Re w)^2 down the middle of a pillar, where |w|^2 is q; along a window it is the other way round. */
  const D = (q) => { const m = 9 - 8 * q; return m * P(q / m) * ((9 - 9 * q) / m) ** (n / 2); }, out = [];
  let w0 = 0, top = 1;                                                      // |w|^2 half way up a pillar, and at the crown of a window
  for (let i = 0; i < 50; i++) { const q = (w0 + top) / 2; if (D(q) > q) w0 = q; else top = q; }
  /** The point where z has the angle t, and w = e + ih. */
  const at = (t, e, h) => { const k = sqrt(2 / (1 - h)), d = k * sqrt(max(0, 1 - e * e - h * h)); return [d * cos(t), d * sin(t), k * e]; };
  for (let j = 0; j < 2 * n; j++) {
    const t = (PI * j) / n, pillar = !(j & 1), put = pillar ? at : (t, a, b) => at(t, b, a);
    // from the floor to the roof, on either side of a pillar; or round the sill of a window, and round its crown
    if (all || pillar) for (const side of [1, -1]) out.push({ closed: false, points: times(61, (i) => { const u = (PI * (i - 30)) / 60, q = w0 + (1 - w0) * sin(u) ** 2, d = D(q); return put(t, (u < 0 ? -1 : 1) * sqrt(max(0, q - d) / 2), side * sqrt((q + d) / 2)); }) });
    // a belt round a pillar; or the ring of a window
    if (all || !pillar) out.push({ closed: true, points: times(80, (i) => { const u = (TAU * i) / 80, c = cos(u), s = sin(u), q = w0 * s * s; return put(t + ((c < 0 ? -1 : 1) * acos(min(1, q / D(q)))) / n, 0, (s < 0 ? -1 : 1) * sqrt(q)); }) });
  }
  return out;
};

/** A closed surface with two sides that passes through itself nowhere. */
const S = (id, eye, mesh, lines) => ({ id, closed: true, sides: 2, front: 1, eye, seams: NO_SEAMS, mesh, lines });

export const LAWSON = {
  lawson_k33: S('lawson_k33', { az: -70, el: 10 }, (k) => carried(sheet(film33, [1.5, 1.4, 1.7], 46 * k)), frame33),
  lawson_41: S('lawson_41', { az: -71, el: 20 }, (k) => sheet(lantern(5, FIVE), [1.98, 1.98, 1.98], 44 * k), mirrors(5, FIVE, true)),
  lawson_51: S('lawson_51', { az: -33, el: 16 }, (k) => sheet(lantern(6, SIX), [1.98, 1.98, 1.98], 44 * k), mirrors(6, SIX, false)),
};
