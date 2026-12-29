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

import { norm3 as norm } from './gl-math.js';
import { levelMesh } from './surface-level.js';

const { PI, acos, cos, floor, max, min, sin, sqrt } = Math, TAU = 2 * PI, NO_SEAMS = () => [], times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// n = m = 3: three houses and three utilities. The film is Re z^3 (1 - c) + Re w^3 (1 + c) = 0 with c = 0.0992 (|z|^2 - |w|^2), to within
// 0.0001 (the number for which its mean curvature is least). The utility in the middle is w = 1, and w = -1 is all round. The two sides
// are alike in the 3-sphere, not here: what swaps them, for 333x and *3333, is no motion of space. The frame is drawn: it cuts the sheet
// into 18 copies of *3333.
const film33 = (x, y, z) => {
  const r = min(4, x * x + y * y + z * z), s = sqrt(1 - r / 4), a = s * x, b = s * y, c = 1 - r / 2, d = s * z, k = 0.09916 * (2 * (a * a + b * b) - 1);
  return (k - 1) * a * (a * a - 3 * b * b) - (k + 1) * c * (c * c - 3 * d * d);
};
/**
 * The sheet cut into triangles on another map, and carried over: what is 2t / sqrt(1 + t^2) from the middle here is t / sqrt(1 + 0.3 t^2) from it there. (Lambert presses flat what is far out, and the lips of the windows are
 * sharp by that: triangles of one size left them ragged.)
 */
function carried(f, box, cells) {
  const grow = (r) => 2 / sqrt(1 + 0.7 * min(1 / 0.3, r)), e = 1e-4, mesh = levelMesh({ f: (x, y, z) => { const k = grow(x * x + y * y + z * z); return f(k * x, k * y, k * z); }, box, cells }), { pos, nrm } = mesh;
  for (let i = 0; i < pos.length; i += 3) {
    const k = grow(pos[i] ** 2 + pos[i + 1] ** 2 + pos[i + 2] ** 2), [x, y, z] = [0, 1, 2].map((j) => (pos[i + j] *= k));
    norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]).forEach((v, j) => { nrm[i + j] = v; });
  }
  return mesh;
}
const frame33 = () => times(9, (i) => {
  const a = (PI * ((i % 3) + 0.5)) / 3, b = (PI * (floor(i / 3) + 0.5)) / 3;
  return { closed: true, points: times(150, (j) => { const t = (TAU * j) / 150, c = cos(t), d = sin(t), k = sqrt(2 / (1 - d * cos(b))); return [k * c * cos(a), k * c * sin(a), k * d * sin(b)]; }) };
});

// m = 2: a lantern. The two utilities are its floor and its roof, the houses its n pillars; w = -i is in the middle, and w = i all round.
// The film is Re w^2 + p Re z^n = 0 with p = A + B |w|^2 + C |w|^4, to within 0.0006 (three numbers, found as above). Its windows are low.
// So the 3-sphere is drawn out three times across the ring that they stand in: (z, w) goes to (z, 3w), and that back to length 1. It is a
// linear map of 4-space, so great circles stay great circles, and the motions of the film stay motions. p is then what `pipes` gives.
const pipes = (n, A, B, C) => (ww) => { const l = 1 / (1 - (8 / 9) * ww), t = (l * ww) / 9; return 9 * l ** (n / 2 - 1) * (A + t * (B + t * C)); };
const FIVE = pipes(5, 0.088149, -0.134822, 0.1113), SIX = pipes(6, 0.059017, -0.149989, 0.170662);
const lantern = (n, p) => (x, y, z) => {
  const r = min(4, x * x + y * y + z * z), s = sqrt(1 - r / 4), h = r / 2 - 1, e = s * z;
  let a = 1, b = 0;                                                         // (z^n = a + ib)
  for (let i = 0; i < n; i++) { const c = s * (a * x - b * y); b = s * (a * y + b * x); a = c; }
  return h * h - e * e - p(e * e + h * h) * a;
};
/**
 * The lines in which the mirrors meet the sheet. The mirrors are the upright planes through the pillars and through the windows, the level plane, and a sphere, which takes the inside of the lantern to its outside. Five pillars:
 * all the lines, and they cut the sheet into 40 copies of *2225. Six: those of the pillars' planes and the sphere (all: false), which are the mirrors of *3*; they leave 12 annuli, each made of two copies.
 */
const mirrors = (n, p, all) => () => {
  const P = (ww) => p(ww) * (1 - ww) ** (n / 2), out = [];
  let w0 = 0, top = 1;                                                      // |w|^2 half way up a pillar, and at the crown of a window
  for (let i = 0; i < 50; i++) { const q = (w0 + top) / 2; if (P(q) > q) w0 = q; else top = q; }
  /** The point where z has the angle t, and w = e + ih. */
  const at = (t, e, h) => { const k = sqrt(2 / (1 - h)), d = k * sqrt(max(0, 1 - e * e - h * h)); return [d * cos(t), d * sin(t), k * e]; };
  for (let j = 0; j < 2 * n; j++) {
    const t = (PI * j) / n, pillar = !(j & 1), put = pillar ? at : (t, a, b) => at(t, b, a);
    // from the floor to the roof, on either side of a pillar; or round the sill of a window, and round its crown
    if (all || pillar) for (const side of [1, -1]) out.push({ closed: false, points: times(61, (i) => { const u = (PI * (i - 30)) / 60, q = w0 + (1 - w0) * sin(u) ** 2, d = P(q); return put(t, (u < 0 ? -1 : 1) * sqrt(max(0, q - d) / 2), side * sqrt((q + d) / 2)); }) });
    // a belt round a pillar; or the ring of a window
    if (all || !pillar) out.push({ closed: true, points: times(80, (i) => { const u = (TAU * i) / 80, c = cos(u), s = sin(u), q = w0 * s * s; return put(t + ((c < 0 ? -1 : 1) * acos(min(1, q / P(q)))) / n, 0, (s < 0 ? -1 : 1) * sqrt(q)); }) });
  }
  return out;
};

const cube = (r) => [[-r, -r, -r], [r, r, r]];
/** A closed surface with two sides that passes through itself nowhere. */
const S = (id, eye, mesh, lines) => ({ id, closed: true, sides: 2, front: 1, eye, seams: NO_SEAMS, mesh, lines });

export const LAWSON = {
  lawson_k33: S('lawson_k33', { az: -75, el: 13 }, (k) => carried(film33, [[-1.5, -1.5, -1.7], [1.5, 1.5, 1.7]], 50 * k), frame33),
  lawson_41: S('lawson_41', { az: -71, el: 20 }, (k) => levelMesh({ f: lantern(5, FIVE), box: cube(1.98), cells: 46 * k }), mirrors(5, FIVE, true)),
  lawson_51: S('lawson_51', { az: -63, el: 19 }, (k) => levelMesh({ f: lantern(6, SIX), box: cube(1.98), cells: 46 * k }), mirrors(6, SIX, false)),
};
