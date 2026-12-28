// surface-shapes-handles.js: surfaces with two handles and more, as they are known from books, museums and the sculptor's yard.
//
// Until Mon 28 Dec 2026 each was tubes put on hubs (surface-shapes.js, graphCharts), and every joint was a lump. Here a surface is
// where one smooth function is zero (Lawson's, the tubes, the tanglecube, Clebsch's cubic, the wheel), or is made of flat faces
// (Leonardo's open solids, Menger's sponge, Mizhaev's polyhedron), or of the pieces of sheet it is welded from (the Rulpidon).
//
// Two of them carry a tiling by heptagons, three to a corner: Klein's surface has 24, Macbeath's 72. They are regular in the
// hyperbolic plane and nowhere in space. How they come to lie on the sheet stands at the end, under "Heptagons".

import { add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len, mix3 as mix, mul3, apply3, transpose3, axisTurn } from './gl-math.js';
import { levelMesh } from './surface-level.js';
import { solidMesh } from './surface-solid.js';

const { PI, SQRT1_2, SQRT2, abs, acos, acosh, asin, asinh, atan2, atanh, ceil, cos, exp, floor, hypot, log, max, min, round, sin, sinh, sqrt, tanh } = Math, TAU = 2 * PI;
const NO_SEAMS = () => [], cube = (r) => [[-r, -r, -r], [r, r, r]], times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
/** What is asked for twice, and worked out once. */
const once = (f) => { let got; return () => (got ??= f()); };

// ---------------------------------------------------------------------------------------------------------------
// By one equation.

// Lawson's surface of genus 2 (H. Blaine Lawson, Complete minimal surfaces in S^3, Annals of Mathematics 92, 1970): a soap film with no
// edge in the 3-sphere, two great spheres that cross at right angles, their common circle opened by three tunnels. It is seen in space
// from a point of the 3-sphere half way between the two. With z = a + ib and w = u + iv in the two planes of 4-space it is
// Re z^2 (1 - 0.15 |w|^2) = 0.26 Im w^3, within 0.0004 of the film of least area (that was solved for on a grid, and this fitted to it).
// The frame that the film hangs in, six great circles, lies on both exactly. Here they are circles too, three on each sphere, and they
// are drawn: they cut it into the twelve pieces that Lawson carried from one to the next by half turns. (w is turned by 24 degrees, for
// the sake of the eye: one tunnel shows its hole, and the next is seen from the side.)
const lawson = (x, y, z) => {
  const r = x * x + y * y + z * z, d = 1 / (1 + r), a = (r - 1) * d, b = 2 * x * d, u = 2 * y * d, v = 2 * z * d, uu = u * u, vv = v * v;
  return (a * a - b * b) * (1 - 0.15013 * (uu + vv)) - 0.08178 * v * (3 * uu - vv) + 0.25169 * u * (uu - 3 * vv);
};
const lawsonCircles = () => [1, -1].flatMap((s) => [2, 7, 12].map((j) => ({ closed: true, points: times(90, (i) => { const t = (TAU * i) / 90, r = SQRT2 * sin(t); return [s + SQRT2 * cos(t), r * cos((j * PI) / 15), r * sin((j * PI) / 15)]; }) })));

// The tanglecube, x^4 - 5x^2 + y^4 - 5y^2 + z^4 - 5z^2 + 11.8 = 0, one of Goursat's quartics with the symmetry of a cube (1887).
// Hirzebruch wished to see it; Cassidy Curtis, a freshman of Banchoff's, drew the whole family of its levels by hand (Thomas Banchoff,
// The best homework ever?, Brown Alumni Monthly, 1996).
const tangle = (x, y, z) => { const a = x * x, b = y * y, c = z * z; return a * (a - 5) + b * (b - 5) + c * (c - 5) + 11.8; };

// Clebsch's cubic, x0 + ... + x4 = 0 and x0^3 + ... + x4^3 = 0 (Alfred Clebsch, 1871), with its 27 straight lines, all of them real: lifted
// from projective space to the 3-sphere, where each line is a great circle, and seen from a corner of the simplex that the five x_i
// belong to. The fifteen lines x_i + x_j = 0 = x_k + x_l are drawn, circles here; the other twelve would crowd them.
const K = sqrt(5) / 4, SIMPLEX = [[K, K, K, -0.25], [K, -K, -K, -0.25], [-K, K, -K, -0.25], [-K, -K, K, -0.25], [0, 0, 0, 1]];
const clebsch = (x, y, z) => {
  const r = x * x + y * y + z * z, d = 1 / (r + 1), h = (r - 1) * d, k = 2 * K * d, q = h / 4, a = k * (x + y + z) - q, b = k * (x - y - z) - q, c = k * (y - x - z) - q, e = k * (z - x - y) - q;
  return h * h * h + a * a * a + b * b * b + c * c * c + e * e * e;
};
const clebschCircles = () => times(5, (m) => { const [a, b, c, d] = SIMPLEX.filter((_, i) => i !== m); return [[a, b, c, d], [a, c, b, d], [a, d, b, c]]; }).flat().map(([a, b, c, d]) => {
  const [U, V] = [[a, b], [c, d]].map(([p, q]) => { const s = p.map((x, i) => x - q[i]), l = hypot(...s); return s.map((x) => x / l); });
  return { closed: true, points: times(120, (i) => { const t = (TAU * i) / 120, p = U.map((x, j) => cos(t) * x + sin(t) * V[j]); return mul(p, 1 / (1 - p[3])); }) };
});

// ---------------------------------------------------------------------------------------------------------------
// Tubes round strands, each strand a chain of circular arcs.

/** The arc that leaves p in the direction t and ends in q: its centre m, its radius R, from there e to its own middle and f along it, the cosine c and the sine s of half its angle. out: its direction in q. */
function arc(p, t, q) {
  const d = sub(q, p), a = dot(d, t), n = sub(d, mul(t, a)), h = len(n), u = mul(n, 1 / h), R = dot(d, d) / (2 * h), w = atan2(h, a), c = cos(w), s = sin(w);
  return { m: add(p, mul(u, R)), R, e: sub(mul(t, s), mul(u, c)), f: add(mul(t, c), mul(u, s)), c, s, out: add(mul(t, cos(2 * w)), mul(u, sin(2 * w))) };
}
/** An arc moved by g, a map of space that keeps lengths and the origin. */
const moved = ({ m, R, e, f, c, s }, g) => ({ m: g(m), R, e: g(e), f: g(f), c, s });

/**
 * The function whose zero is the surface at the distance r from the strands, inside a box. Where one strand is near it is that strand's round tube. Where several are they run together, the more gently the larger
 * soft(x, y, z) is, but only in the crotch between them. (The usual smooth minimum adds to a joint all round, and gave each corner of the knotted Y a knob.)
 */
function tubes(strands, r, soft, box) {
  const step = 0.1, lo = box[0].map((x) => x - step), N = box[1].map((x, k) => ceil((x - lo[k]) / step) + 1), arcs = strands.flat(), of = strands.flatMap((s, i) => s.map(() => i)), n = strands.length;
  const A = Float64Array.from(arcs.flatMap(({ m, e, f, R, c, s }) => [...m, ...e, ...f, R, R * c, R * s])), D = new Float64Array(n), E = new Float64Array(n), G = new Float64Array(3 * n), near = [];
  // which arcs can have a say, for each cell of a coarse lattice (with a cell to spare on every side: levelMesh looks a little beyond its box)
  const far = (o, x, y, z) => {
    const px = x - A[o], py = y - A[o + 1], pz = z - A[o + 2], u = px * A[o + 3] + py * A[o + 4] + pz * A[o + 5], v = abs(px * A[o + 6] + py * A[o + 7] + pz * A[o + 8]), l = sqrt(u * u + v * v), ww = px * px + py * py + pz * pz - l * l;
    return sqrt(max(0, ww + (u * A[o + 9] >= l * A[o + 10] ? (l - A[o + 9]) ** 2 : (u - A[o + 10]) ** 2 + (v - A[o + 11]) ** 2)));
  };
  for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) {
    const at = [lo[0] + (i + 0.5) * step, lo[1] + (j + 0.5) * step, lo[2] + (k + 0.5) * step], d = arcs.map((_, a) => far(12 * a, ...at)), most = min(...d) + 1.74 * step + 7.5 * soft(...at), L = [];
    for (let a = 0; a < d.length; a++) if (d[a] < most) L.push(a);
    near.push(L);
  }
  return (x, y, z) => {
    const L = near[(floor((z - lo[2]) / step) * N[1] + floor((y - lo[1]) / step)) * N[0] + floor((x - lo[0]) / step)];
    let m = 0, least = Infinity, next = Infinity;
    // how near each strand is: D its square, G the way from its nearest point, and E how far beyond the strand's end one stands
    for (let i = 0; i < L.length; m++) {
      const s = of[L[i]];
      let best = Infinity;
      for (; i < L.length && of[L[i]] === s; i++) {
        const o = 12 * L[i], px = x - A[o], py = y - A[o + 1], pz = z - A[o + 2], u = px * A[o + 3] + py * A[o + 4] + pz * A[o + 5], v = px * A[o + 6] + py * A[o + 7] + pz * A[o + 8], q = A[o + 9] / (sqrt(u * u + v * v) + 1e-12), on = u * q >= A[o + 10];
        const cu = on ? u * q : A[o + 10], cv = on ? v * q : v < 0 ? -A[o + 11] : A[o + 11], qx = px - cu * A[o + 3] - cv * A[o + 6], qy = py - cu * A[o + 4] - cv * A[o + 7], qz = pz - cu * A[o + 5] - cv * A[o + 8], d = qx * qx + qy * qy + qz * qz;
        if (d < best) { best = d; D[m] = d; E[m] = on ? 0 : (abs(v) * A[o + 10] - u * A[o + 11]) / A[o + 9]; G[3 * m] = qx; G[3 * m + 1] = qy; G[3 * m + 2] = qz; }
      }
      if (best < least) { next = least; least = best; } else if (best < next) next = best;
    }
    least = sqrt(least);
    const k = soft(x, y, z), reach = 7 * k;
    if (sqrt(next) - least >= reach) return least - r;
    // each strand's say falls off with its distance, about as an exponential does, and is nothing from `reach` on; and it falls off beyond the strand's end, where another strand goes on (else that one had a dent there).
    // all, two: the sums of the says and of their squares; (a, b, c): the way that they pull, all together
    let all = 0, two = 0, more = 0, a = 0, b = 0, c = 0;
    for (let i = 0; i < m; i++) {
      const d = sqrt(D[i]), t = 1 - (d - least) / reach, o = min(1, E[i] / r);
      if (!(t > 0)) continue;
      const u = t * t * t, w = u * u * t * (1 - o) * (1 - o) * (1 + 2 * o), g = w / (d + 1e-12);
      all += w; two += w * w; more += w * (d - least); a += g * G[3 * i]; b += g * G[3 * i + 1]; c += g * G[3 * i + 2];
    }
    // (they fill what lies between them as far as more than one has a say, and as they pull from different sides)
    return least + more / all - 1.5 * k * (1 - two / (all * all)) * (1 - (a * a + b * b + c * c) / (all * all)) - r;
  };
}

// The knotted Y: two corners and three strands between them, knotted, though any two of the strands make a ring that is not (Shin'ichi
// Kinoshita, On elementary ideals of polyhedra in the 3-sphere, 1972). The space outside has a hyperbolic geometry in which this surface
// bends nowhere (William Thurston, Three-dimensional geometry and topology, example 3.3.12). A strand is a straight piece through its
// middle and, to either side, half a circle and a sixth of one: about the shortest such chain for its thickness, so that the tube nearly
// fills it. It has the turns of 223 and no mirror: its mirror image is another knot.
const Y_TOP = [0, 0, 0.746], Y = (() => {
  const t = [0, SQRT1_2, -SQRT1_2], turn = [-0.161, 0.735, 0.571], a = arc([0.347, 0.101, -0.101], t, turn), b = arc(turn, a.out, Y_TOP), far = 1e4, flip = ([x, y, z]) => [x, -y, -z];
  const strand = [{ m: [0.347 - far, 0, 0], R: far, e: [1, 0, 0], f: t, c: sqrt(1 - (0.143 / far) ** 2), s: 0.143 / far }, a, b, moved(a, flip), moved(b, flip)];
  return times(3, (k) => { const T = axisTurn(0, 0, 1, (TAU * k) / 3); return strand.map((x) => moved(x, (p) => apply3(T, p))); });
})();
const Y_BOX = [[-1.2, -1.2, -1.03], [1.2, 1.2, 1.03]], ySoft = (x, y, z) => { const h = abs(z) - Y_TOP[2], d = 1 + 3 * (x * x + y * y + h * h); return 0.03 + 0.11 / (d * d * d); };

// Handcuffs: two linked rings and the chain between them, a double torus that comes apart: slide one foot of the chain along the
// ring. A program that only made the surface repel itself found the way unaided (Yu, Brakensiek, Schumacher and Crane, Repulsive
// surfaces, 2021; drawn after their figure 1). A half turn about the upright axis swaps the rings.
const CUFFS = (() => {
  const a = (40 * PI) / 180, ring = (s) => [{ m: [0.55 * s, 0, 0], R: 1, e: [s, 0, 0], f: [0, s * sin(a), cos(a)], c: -1, s: 0 }], foot = [-0.8, 0, -2.2], x = arc([-1.55, 0, 0], norm([0.12, 0, -1]), foot);
  return [ring(-1), ring(1), [x, arc(foot, x.out, [0.8, 0, -2.2]), moved(x, ([p, q, r]) => [-p, q, r])]];
})(), CUFFS_BOX = [[-1.85, -1.1, -2.9], [1.85, 1.1, 1.05]];

// ---------------------------------------------------------------------------------------------------------------
// Of bent sheet.

// The Rulpidon (Ulysse Lacoste, 2018; the emblem of the Maison Poincaré in Paris): what two round bars of one thickness that cross have
// in common, bored through along both (Sylvie Benzoni-Gavage, The Rulpidon and 9-color maps, Bridges 2023). It has four mouths and yet
// three holes. The bore is two thirds of the bar, as in the steel one in the yard of the Institut Henri Poincaré. Its sheet is bent as
// the cylinders are and in no other way. Here are its pieces, and between them its edges, rounded by a ball of radius e: each catches
// the light. (One equation for it all left the edges as rough as its lattice.)
function rulpidon({ bore = 0.66, e = 0.035, n = 96 } = {}) {
  const pos = [], nrm = [], tri = [], weld = [], seen = new Map(), R = 1 - e, r = bore + e, lerp = (a, b, t) => a + (b - a) * t;
  /** A piece in all four quarters: rows and columns of [place, light]. Each triangle is laid so that its outside is where the light is. */
  const piece = (rows, cols, at) => times(4, (q) => {
    const base = weld.length, c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q], turn = ([x, y, z]) => [c * x - s * y, s * x + c * y, z];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const [p, m] = at(i / rows, j / cols).map(turn), k = p.map((x) => round(x * 1e5)).join(); if (!seen.has(k)) seen.set(k, weld.length); weld.push(seen.get(k)); pos.push(...p); nrm.push(...m); }
    const P = (v) => pos.slice(3 * v, 3 * v + 3), put = (a, b, d) => { if (weld[a] !== weld[b] && weld[b] !== weld[d] && weld[d] !== weld[a]) tri.push(...(dot(cross(sub(P(b), P(a)), sub(P(d), P(a))), nrm.slice(3 * a, 3 * a + 3)) > 0 ? [a, b, d] : [a, d, b])); };
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = base + i * (cols + 1) + j; put(a, a + 1, a + cols + 2); put(a, a + cols + 2, a + cols + 1); }
  });
  /** An edge about the point p, a part t of the way from the light a to the light b. */
  const edge = (p, a, b, t) => { const w = acos(min(1, dot(a, b))), m = w < 1e-6 ? a : mul(add(mul(a, sin((1 - t) * w)), mul(b, sin(t * w))), 1 / sin(w)); return [add(p, mul(m, e)), m]; };
  const about = (j) => TAU * j - PI / 2, mouth = (t) => [sqrt(R * R - (r * sin(t)) ** 2), r * cos(t), r * sin(t)], inward = ([, y, z]) => [0, -y / r, -z / r];
  // the bar, from the mouth out to the next bar; round the edge of the mouth; and the bore, from there in to the other bore
  piece(8, n, (s, j) => { const t = about(j), a = lerp(asin((r / R) * sin(t)), asin(sin(t)), s), m = [cos(a), 0, sin(a)]; return [[m[0], lerp(r, R, s) * cos(t), m[2]], m]; });
  piece(3, n, (s, j) => { const p = mouth(about(j)); return edge(p, [p[0] / R, 0, p[2] / R], inward(p), s); });
  piece(5, n, (s, j) => { const p = mouth(about(j)), m = inward(p); return [add([lerp(p[0], abs(p[1]), s), p[1], p[2]], mul(m, e)), m]; });
  // where bar meets bar, and bore bore
  for (const [l, o] of [[R, 1], [r, -1]]) piece(3, n / 2, (s, j) => { const c = cos(PI * j - PI / 2), w = sin(PI * j - PI / 2); return edge([l * c, l * c, l * w], [o * c, 0, o * w], [0, o * c, o * w], s); });
  return { pos, nrm, tri, weld };
}

// ---------------------------------------------------------------------------------------------------------------
// Of flat faces.

/** The faces of a convex solid, from its corners: each plane through three of them that has no corner beyond it. */
function hull(V) {
  const out = new Map();
  for (const a of V) for (const b of V) for (const c of V) {
    const w = cross(sub(b, a), sub(c, a)), n = norm(w), h = dot(n, a), on = V.filter((p) => dot(n, p) > h - 1e-9), key = on.map((p) => V.indexOf(p)).join();
    if (len(w) < 1e-9 || out.has(key) || V.some((p) => dot(n, p) > h + 1e-9)) continue;
    const m = mul(on.reduce(add), 1 / on.length), x = norm(sub(on[0], m)), y = cross(n, x), at = (p) => atan2(dot(sub(p, m), y), dot(sub(p, m), x));
    out.set(key, { n, h, ring: on.sort((p, q) => at(p) - at(q)) });
  }
  return [...out.values()];
}
// Leonardo's open solids, drawn for Luca Pacioli's Divina proportione (printed in Venice, 1509): each solid twice, "solidus" and
// "vacuus", the second with a window in every face. The walls of a window stand square to the face and go in by d, to where the faces
// moved in by d would meet: so each beam has four flat faces. There is one hole less than the solid has faces: 3 in the tetrahedron, 4
// in the prism (his tall "columna", cut short), 5 in the cube, 7 in the octahedron.
function vacuus(V, d) {
  const F = hull(V), deep = new Map(V.map((v) => {
    const [a, b, c] = F.filter((f) => f.ring.includes(v)), s = add(add(mul(cross(b.n, c.n), a.h - d), mul(cross(c.n, a.n), b.h - d)), mul(cross(a.n, b.n), c.h - d));
    return [v, mul(s, 1 / dot(a.n, cross(b.n, c.n)))];
  }));
  return F.flatMap(({ n, ring }) => ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length], p = deep.get(a), q = deep.get(b), s = add(p, mul(n, d)), t = add(q, mul(n, d)); return [[a, b, t, s], [s, t, q, p]]; }));
}
const triangle = (r, z) => times(3, (k) => [r * sin((TAU * k) / 3), r * cos((TAU * k) / 3), z]), unit = (a, s) => [0, 1, 2].map((k) => (k === a ? s : 0));
const TETRA = [[-1, -1, -1], [-1, 1, 1], [1, -1, 1], [1, 1, -1]], PRISM = [...triangle(0.95, -1.2), ...triangle(0.95, 1.2)], CUBE = times(8, (q) => [q & 1, q & 2, q & 4].map((x) => (x ? 1 : -1))), OCTA = times(6, (q) => unit(q >> 1, q & 1 ? 1.5 : -1.5));

// The first stage of Menger's sponge (Karl Menger, 1926): a cube of 27 less the middle one and the six in the middles of the faces.
// Every face is a frame of four pieces about its hole, cut from corner to corner, and every hole has four walls, one small cube deep.
// The cuts between the small cubes are drawn.
const menger = () => [0, 1, 2].flatMap((a) => [1, -1].flatMap((s) => times(4, (q) => {
  const c = [1, 0, -1, 0][q], w = [0, 1, 0, -1][q], P = (u, v, h) => { const p = []; p[a] = s * h; p[(a + 1) % 3] = s * (c * u - w * v); p[(a + 2) % 3] = w * u + c * v; return p; };
  return [[P(1.5, -1.5, 1.5), P(1.5, 1.5, 1.5), P(0.5, 0.5, 1.5), P(0.5, -0.5, 1.5)], [P(0.5, -0.5, 1.5), P(0.5, 0.5, 1.5), P(0.5, 0.5, 0.5), P(0.5, -0.5, 0.5)]];
}).flat()));
const mengerCuts = () => [0, 1, 2].flatMap((a) => [1, 2].flatMap((b) => times(8, (q) => ({ closed: false, points: [0.5, 1.49].map((h) => { const p = []; p[a] = q & 1 ? 1.5 : -1.5; p[(a + b) % 3] = q & 2 ? 0.5 : -0.5; p[(a + 3 - b) % 3] = q & 4 ? h : -h; return p; }) }))));

// Eight flat faces, any two of which share an edge (Ruslan Mizhaev, 2020; these corners from his Integer realization of an equivelar
// octahedron of genus 3, 2026). The tetrahedron has four such faces, Szilassi's polyhedron seven. Six corners and two faces of nine
// sides are written down: a quarter turn with a reflection, (x, y, z) -> (y, -x, -z), makes all 24 of them and all 8. The edges are
// drawn: which face meets which is what it is about.
const NINE = [[12, 7, 15, 22, 20, 16, 8, 0, 4], [1, 5, 14, 21, 17, 2, 10, 8, 16]], eight = once(() => {
  const V = [[-72, 84, 18], [-36, 112, 102], [0, 300, 234], [-84, 48, -18], [9, 147, 207], [-18, 126, 144]].flatMap(([x, y, z]) => [[x, y, z], [y, -x, -z], [-x, -y, z], [-y, x, -z]]);
  return NINE.flatMap((ring) => times(4, (k) => { const r = ring.map((i) => V[(i & ~3) | ((i + k) & 3)]); return k & 1 ? r : r.reverse(); }));
});
/** The edges of a solid as lines that run outside of it, `by` off: over an edge square between its two faces, at a corner all in one place. (On the edge itself a line came through the thin corners to the other side.) */
function wires(faces, by) {
  const light = faces.map((r) => norm(r.map((p, i) => cross(p, r[(i + 1) % r.length])).reduce(add))), off = (p, L) => add(p, mul(norm(L.reduce(add)), by)), corner = (p) => off(p, light.filter((_, f) => faces[f].includes(p)));
  return faces.flatMap((r, f) => r.flatMap((a, i) => {
    const b = r[(i + 1) % r.length], g = faces.findIndex((q) => q.some((p, j) => p === b && q[(j + 1) % q.length] === a)), t = by / gap(a, b), over = [light[f], light[g]];
    return f < g ? [{ closed: false, points: [corner(a), off(mix(a, b, t), over), off(mix(b, a, t), over), corner(b)] }] : [];
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Heptagons.
//
// A piece of the surface that its turns carry everywhere is laid flat in the hyperbolic plane, its sides paired there as the tiling has
// it, so that every point is the middle of its neighbours: the harmonic map, one to one (Schoen and Yau, On univalent harmonic maps
// between surfaces, 1978) and as smooth as there is. Then the tiling's edges are walked in the plane, and each step is looked up on the
// surface.
//
// The plane is the upper half plane, its places [x, y]. (The hyperboloid's coordinates grow as the exponential of the distance, and
// their squares did not hold: ten steps out the walk was lost.) Its turns are matrices [a, b, c, d] of determinant 1. A turn is also a
// place with a direction: where it takes the point i, and the way up from there.

const by = (g, h) => [g[0] * h[0] + g[1] * h[2], g[0] * h[1] + g[1] * h[3], g[2] * h[0] + g[3] * h[2], g[2] * h[1] + g[3] * h[3]], un = ([a, b, c, d]) => [d, -b, -c, a];
const go = ([a, b, c, d], [x, y]) => { const u = c * x + d, v = c * y, l = u * u + v * v; return [((a * x + b) * u + a * y * v) / l, y / l]; }, spot = (g) => go(g, [0, 1]);
const ahead = (l) => [exp(l / 2), 0, 0, exp(-l / 2)], left = (w) => [cos(w / 2), -sin(w / 2), sin(w / 2), cos(w / 2)], about = (g, w) => by(by(g, left(w)), un(g));
/** The place a part t of the way from p to q. */
const part = ([x0, y0], q, t) => { const x = (q[0] - x0) / y0, y = q[1] / y0, w = t / y, p = 1 - t + w, s = 1 - t + w * (x * x + y * y); return [x0 + (y0 * w * x) / p, (y0 * sqrt(p * s - w * w * x * x)) / p]; };

// The tiling {7, 3}: half an edge of it, and how far the middle of an edge is from that of its heptagon. walk('052'): in the first
// heptagon to the edge 0 and over it, in the next to the fifth edge on from there and over it, in the third to the second edge on; there
// one stands, in the middle of the edge, looking out.
const HALF = acosh(cos(PI / 7) / sin(PI / 3)), IN = acosh(0.5 / sin(PI / 7)), OVER = about(ahead(IN), PI);
const walk = (w) => by([...w].map((k) => left((TAU * k) / 7)).reduce((g, h) => by(by(g, OVER), h)), ahead(IN));

// Two turns that belong together, one of the plane and one of space.
const STAY = [left(0), [1, 0, 0, 0, 1, 0, 0, 0, 1]], then = (s, t) => [by(s[0], t[0]), mul3(s[1], t[1])], undone = ([g, G]) => [un(g), transpose3(G)];
const gap = (p, q) => len(sub(p, q)), quad = (P, a, b) => mix(mix(P[0], P[1], b), mix(P[2], P[3], b), a);

/**
 * Lay a piece flat. X[i][k]: its points, in rows of m. side(i) takes the left end of row i to its right end, which is column m and not in X. foot folds the last row shut about its middle: what lies beyond it
 * at k is its picture of what lies before it at m - k. So does head the first row; without a head that is one point. pins: the places that are known, [[i, k, place], ...], among them some down the left
 * side, in order, from row 0 to the last.
 */
function flat({ X, side, head, foot, pins }) {
  const n = X.length - 1, m = X[0].length, U = new Float64Array(2 * m * (n + 1)), known = new Set(pins.map(([i, k]) => i * m + k));
  /** From beyond the piece a step back toward it: [row, column, the turns it is seen by from there, a, b]; for a point of the piece nothing. (a, b): the cell that one looks from, for a corner of the piece has neighbours by two ways. */
  const back = (i, k, a, b) => {
    if (k < 0) return [i, k + m, undone(side(a)), a, b + m];
    if (k >= m) return [i, k - m, side(a), a, b - m];
    if (i >= 0 && i <= n) return null;
    if (i !== i) throw new Error('surface-shapes-handles: the walk is lost');
    const t = i < 0 ? head : foot, c = i < 0 ? 0 : 2 * n;
    return [c - i, m - k, b > m / 2 ? undone(t) : t, c - a, m - b];
  };
  const find = (i, k, a, b) => { let t = STAY; for (let s; (s = back(i, k, a, b)); [i, k, , a, b] = s) t = then(t, s[2]); return [i * m + k, t]; };
  const place = (i, k, a, b) => { const [v, t] = find(i, k, a, b); return go(t[0], [U[2 * v], U[2 * v + 1]]); }, space = (i, k, a, b) => { const [v, t] = find(i, k, a, b); return apply3(t[1], X[floor(v / m)][v % m]); };
  // to begin with: down the left side straight from pin to pin, and from there straight across
  const down = pins.filter(([, k]) => !k);
  for (let i = 0; i <= n; i++) {
    const j = max(1, down.findIndex(([q]) => q >= i)), [a, , p] = down[j - 1], [b, , q] = down[j], l = part(p, q, (i - a) / (b - a)), r = go(side(i)[0], l);
    for (let k = 0; k < m; k++) U.set(part(l, r, k / m), 2 * (i * m + k));
  }
  for (const [i, k, p] of pins) U.set(p, 2 * (i * m + k));
  // how strongly a point is held by each of its neighbours: by the angles that face their side in the two triangles beside it
  const ties = new Map(), tie = ([i, k], q, h, a, b) => {
    if (i < 0 || i > n || k < 0 || k >= m || known.has(i * m + k) || (!i && !head)) return;
    const [v, [t]] = find(...q, a, b), L = ties.get(i * m + k) || [], e = L.find((o) => o.v === v && o.t.every((x, j) => abs(x - t[j]) < 1e-6));
    if (e) e.h += h; else L.push({ v, h, t });
    ties.set(i * m + k, L);
  };
  for (let i = head ? -1 : 0; i <= n; i++) for (let k = -1; k < m; k++) {
    const a = i + 0.5, b = k + 0.5, Q = [[i, k], [i, k + 1], [i + 1, k + 1], [i + 1, k]], P = Q.map(([p, q]) => space(p, q, a, b)), d = gap(P[0], P[2]) < gap(P[1], P[3]) ? 0 : 1;
    for (const T of [[d, d + 1, d + 2], [d + 2, (d + 3) % 4, d]]) for (let e = 0; e < 3; e++) {
      const x = T[e], y = T[(e + 1) % 3], z = T[(e + 2) % 3], u = sub(P[x], P[z]), v = sub(P[y], P[z]), h = max(0, dot(u, v) / (len(cross(u, v)) + 1e-9));
      tie(Q[x], Q[y], h, a, b); tie(Q[y], Q[x], h, a, b);
    }
  }
  // each to the middle of its neighbours, over and over: the middle of the matrices [[xx + yy, x], [x, 1]] / y that stand for them, as they look from the point itself
  for (let t = 0, off = 1; t < 1500 && off > 1e-6; t++) {
    off = 0;
    for (const [v, L] of ties) {
      const x0 = U[2 * v], y0 = U[2 * v + 1];
      let p = 0, q = 0, s = 0;
      for (const { v: w, h, t: [a, b, c, d] } of L) { const x1 = U[2 * w], y1 = U[2 * w + 1], u = c * x1 + d, r = c * y1, l = u * u + r * r, x = (((a * x1 + b) * u + a * y1 * r) / l - x0) / y0, y = y1 / l / y0, g = h / y; p += g; q += g * x; s += g * (x * x + y * y); }
      const x = q / p, y = sqrt(p * s - q * q) / p, far = abs(x) + abs(y - 1), more = t > 20 && far < 0.2 ? 1.8 : 1;                                // (somewhat beyond the middle: that is quicker)
      off = max(off, far); U[2 * v] = x0 + y0 * more * x; U[2 * v + 1] = y0 * (1 + more * (y - 1));
    }
  }
  return { n, m, back, place, space };
}

/**
 * All edges of the tiling on the surface, each a line of points on the sheet, `step` apart: from the middle of one edge, at the point (i, k) of the piece and along g, and on at every corner to either side until no
 * edge is new. onto(p): the point of the sheet at p. gens: turns of space that make all others.
 */
function edges({ n, m, back, place, space }, { i, k, g }, onto, gens, step) {
  const G = [STAY[1]], lines = [], cell = (f, i, k) => [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => f(i + a, k + b, i + 0.5, k + 0.5));
  for (const s of G) for (const t of gens) { const u = mul3(t, s); if (!G.some((x) => x.every((v, j) => abs(v - u[j]) < 1e-6))) G.push(u); }
  /** w = { g, i, k, t }: a place and a direction of the plane, near which point of the piece that is, and by which turns the piece is seen there. Brings (i, k) to it by Newton's steps, over the sides of the piece where they lead. */
  const seek = (w) => {
    for (let r = 0; ; r++) {
      for (let s; (s = back(w.i, w.k, w.i, w.k));) w = { g: by(un(s[2][0]), w.g), i: s[0], k: s[1], t: then(w.t, s[2]) };
      const i = min(n - 1, floor(w.i)), k = floor(w.k), a = w.i - i, b = w.k - k, h = un(w.g);
      if (r > 60 || w.done) return { ...w, x: apply3(w.t[1], onto(quad(cell(space, i, k), a, b))) };
      // the cell's corners as they look from the place that is sought, which is i there: for each its matrix, as half the trace and the two numbers that tell how far off it is
      const M = cell(place, i, k).map((p) => { const [x, y] = go(h, p), q = (x * x + y * y) / y; return [(q + 1 / y) / 2, x / y, (q - 1 / y) / 2]; }), z = quad(M, a, b), A = mix(sub(M[2], M[0]), sub(M[3], M[1]), b), B = mix(sub(M[1], M[0]), sub(M[3], M[2]), a);
      const p = z[1] / z[0], q = z[2] / z[0], ax = A[1] - p * A[0], ay = A[2] - q * A[0], bx = B[1] - p * B[0], bz = B[2] - q * B[0], d = (ax * bz - ay * bx) / z[0] || 1e-30, di = (q * bx - p * bz) / d, dk = (p * ay - q * ax) / d, f = min(1, 0.6 / max(abs(di), abs(dk), 1e-30));
      w = { ...w, i: w.i + f * di, k: w.k + f * dk, done: abs(di) + abs(dk) < 1e-8 };
    }
  };
  /** From w half an edge on: the points on the way, none farther from the last than a third of a step, and where it ends. */
  const run = (w) => {
    const pts = [];
    for (let r = HALF, h = 0.03; r > 1e-9;) {
      h = min(h, r);
      const u = seek({ ...w, g: by(w.g, ahead(h)), done: false }), far = (3 * gap(u.x, w.x)) / step;
      if (far > 1 && h > 1e-4) { h *= max(0.3, 0.9 / far); continue; }
      pts.push(u.x); w = u; r -= h; h *= min(1.6, 0.9 / (far + 1e-9));
    }
    return [pts, w];
  };
  /** The same line at even steps, and calm: each point toward the middle of its neighbours and most of the way back (Taubin, 1995), six times over. */
  const even = (P) => {
    const L = [0];
    for (let j = 1; j < P.length; j++) L.push(L[j - 1] + gap(P[j], P[j - 1]));
    const all = L.at(-1), N = max(2, ceil(all / step));
    let Q = times(N + 1, (q) => { const s = (all * q) / N, j = max(1, L.findIndex((l) => l >= s - 1e-12)); return mix(P[j - 1], P[j], (s - L[j - 1]) / (L[j] - L[j - 1] || 1)); });
    for (let t = 0; t < 12; t++) Q = Q.map((p, q) => (q && q < N ? mix(p, mix(Q[q - 1], Q[q + 1], 0.5), t & 1 ? -0.52 : 0.5) : p));
    return Q.map((p, q) => (q && q < N ? onto(p) : p));
  };
  const from = (w, ways) => ways.map((a) => ({ ...w, g: by(w.g, left(a)) })), queue = from(run(seek({ g, i, k, t: STAY }))[1], [PI, PI / 3, -PI / 3]);
  for (const w of queue) {
    const [P, c] = run(w), at = G.map((T) => apply3(T, c.x));
    if (lines.some((l) => at.some((p) => gap(p, l.mid) < 0.01))) continue;
    const [Q, end] = run(c), points = even([w.x, ...P, ...Q]);
    // (an edge that some half turn carries to itself has only half as many places)
    lines.push({ mid: c.x, all: G.filter((_, j) => !at.slice(0, j).some((p) => gap(p, at[j]) < 0.01)).map((T) => ({ closed: false, points: points.map((p) => apply3(T, p)) })) });
    queue.push(...from(end, [PI / 3, -PI / 3]));
  }
  return lines.flatMap((l) => l.all);
}
/** Onto f = 0, along its slope. */
const settled = (f) => ([x, y, z]) => {
  const e = 1e-5;
  for (let t = 0; t < 5; t++) { const v = f(x, y, z), a = (f(x + e, y, z) - v) / e, b = (f(x, y + e, z) - v) / e, c = (f(x, y, z + e) - v) / e, g = a * a + b * b + c * c || 1, s = (-v / g) * min(1, (0.05 * sqrt(g)) / (abs(v) || 1)); x += s * a; y += s * b; z += s * c; }
  return [x, y, z];
};
/** How far it is from p in the direction d to where f is no longer negative. */
const reach = (f, p, d) => { let lo = 0, hi = 0.01; const at = (t) => f(p[0] + t * d[0], p[1] + t * d[1], p[2] + t * d[2]); while (at(hi) < 0) { lo = hi; hi += 0.01; } for (let q = 0; q < 40; q++) { const t = (lo + hi) / 2; if (at(t) < 0) lo = t; else hi = t; } return hi; };
const HALF_X = [1, 0, 0, 0, -1, 0, 0, 0, -1];                                  // half a turn about the x axis

// The Eightfold Way: Klein's surface, 24 heptagons and 168 turns, the most that three holes allow (Felix Klein, 1879), as Helaman
// Ferguson carved it in marble (Berkeley, 1993; William Thurston's introduction to it is in Silvio Levy's book of the same name, 1998): the
// round frame of a tetrahedron, which shows 12 of the turns. A zigzag of eight edges runs round each arm, left, right, left, right, and
// back: hence the name. Three eighths of a turn lie between one end of an arm and the other. (With one eighth there are 24 heptagons as
// well, and 24 turns in all: another surface. Carlo Séquin warns of it, Patterns on the genus-3 Klein quartic, Bridges 2006.)
// The frame is one more of Goursat's quartics, fitted by eye.
const klein = (x, y, z) => { const a = x * x, b = y * y, c = z * z, r = a + b + c; return 1 + r * (1.7 * r - 2.15) - 0.8 * (a * a + b * b + c * c) - 4.6 * x * y * z; };
const kleinHeptagons = once(() => {
  const n = 14, m = 48, q = sqrt(1 / 6), corner = mul([1, 1, 1], sqrt(1 / 3)), middle = [1, 0, 0];
  // the piece: from the forked line where three arms part, round one arm to its waist, half way to the next corner. In space: rays from the arm's middle line, square to it at the waist
  const X = times(n + 1, (i) => times(m, (k) => {
    const t = i / n, w = (TAU * k) / m, c = cos(w), s = sin(w), a = add(mul(corner, c), mul(s > 0 ? [q, -2 * q, q] : [q, q, -2 * q], abs(s))), b = [c, -s * SQRT1_2, s * SQRT1_2], d = norm(mix(a, b, t * t * (3 - 2 * t))), p = mul(norm(mix(corner, middle, t)), 1.06);
    return add(p, mul(d, reach(klein, p, d)));
  }));
  // in the plane: the axis of the zigzag is the way up from i, a step the way along it from the middle of one edge to the middle of the next. O and I: the corners of the tiling in the middle of where the arms part, outside and inside
  const step = 2 * asinh(sinh(HALF) * sin(PI / 3)), beside = (s) => by(by(ahead(s * step), left(PI / 2)), ahead(atanh(tanh(HALF) / 2) + 2 * HALF)), O = beside(-1.5), I = beside(2.5), round8 = ahead(8 * step), waist = ahead(4 * step);
  const third = [0, 1, 0, 0, 0, 1, 1, 0, 0], F = flat({ X, side: () => [round8, STAY[1]], head: [by(about(O, TAU / 3), un(round8)), third], foot: [about(waist, PI), HALF_X], pins: [[0, 0, spot(O)], [n, 0, [0, 1]], [0, m / 2, spot(I)], [n, m / 2, spot(waist)]] });
  return edges(F, { i: n, k: 0, g: left(acos(tanh(step / 2) / tanh(HALF))) }, settled(klein), [third, HALF_X], 0.06);
});

// Macbeath's surface, 72 heptagons and 504 turns, the most that seven holes allow, and the next after Klein's that has so many (Robert
// Fricke, 1899; Murray Macbeath, On a curve of genus 7, 1965). What it looks like was asked for long, and Jarke van Wijk's program drew it first
// (Visualization of regular maps: the chase continues, 2014): a disc with seven holes, the heptagons sweeping out from the one in the middle,
// over the rim and back below. It shows 14 of the turns.
//
// The disc is a round plate blown up. h is the height of a soap film over the plate, pushed up evenly and held down at two points in each hole
// (each term is 0 along the rim: Green's function of a disc), and z^2 = 2.8 h / (1 + 25 h). So the walls of a hole are as round as the rim, and the
// middle is no dome. The holes are long toward the middle, as in van Wijk's picture.
const HOLE = 0.58, HELD = [0.49 ** 7, 0.67 ** 7];
const film = (x, y) => {
  const a = x * x - y * y, b = 2 * x * y, c = a * x - b * y, d = a * y + b * x, e = c * c - d * d, g = 2 * c * d, X = e * x - g * y, Y = e * y + g * x;                                     // (X + iY: the seventh power of x + iy)
  const p = X - HELD[0], q = X - HELD[1], u = 1 - HELD[0] * X, v = 1 - HELD[1] * X, s = HELD[0] * Y, t = HELD[1] * Y;
  return 0.25 * (1 - x * x - y * y) + 0.01275 * log(((p * p + Y * Y) * (q * q + Y * Y) + 1e-30) / ((u * u + s * s) * (v * v + t * t)));
};
const swell = (h) => (h > 0 ? (2.8 * h) / (1 + 25 * h) : 2.8 * h), wheel = (x, y, z) => z * z - swell(film(x, y));
const macbeathHeptagons = once(() => {
  const T = TAU / 7, m = 24, hole = [HOLE, 0, 0], rim = (w) => { const d = [cos(w), sin(w), 0]; return add(hole, mul(d, reach(film, hole, d))); }, inner = rim(PI)[0], outer = rim(0)[0];
  // the piece: a seventh of the upper side, between the rays through two holes. Its left side goes out along the ray, round the hole and out again. For each row where it begins there, and the direction it sets out in, from the ray's
  const rows = [...times(8, (i) => [[inner * sin((PI * i) / 16), 0], PI / 2 + (PI / 4) * (i / 8) ** 3]), ...times(13, (i) => [rim(PI * (1 - i / 12)), (3 * PI) / 4 - (PI * i) / 24]), ...times(6, (i) => { const t = (1 + cos((PI * (i + 1)) / 6)) / 2; return [[1 - (1 - outer) * t, 0], PI / 2 - (PI / 4) * t ** 3]; })];
  const n = rows.length - 1, X = rows.map(([[x, y], w], i) => {
    const r = hypot(x, y), a = atan2(y, x), p = [x, y, 0], q = [r * cos(T - a), r * sin(T - a), 0], l = 1.05 * gap(p, q), u = [l * cos(w), l * sin(w), 0], v = [-l * cos(T - w), -l * sin(T - w), 0];
    return times(m, (k) => {
      const t = (0.55 * k) / m + 0.225 * (1 - cos((PI * k) / m)), s = 1 - t;
      if (i === n) return [cos(T * t), sin(T * t), 0];
      const c = add(add(mul(p, s * s * (1 + 2 * t)), mul(q, t * t * (3 - 2 * t))), add(mul(u, t * s * s), mul(v, -t * t * s)));
      return [c[0], c[1], k || i < 8 || i > 20 ? sqrt(max(0, swell(film(c[0], c[1])))) : 0];
    });
  });
  // in the plane: the middle of the disc is that of a heptagon, and C, B and A, where the ray enters the hole, leaves it and ends at the rim, are middles of edges. Which ones? For each three that the group of 504 allows
  // the heptagons lie on the disc in another way. Of all within reach this one stretches them least (the energy of the map), and it looks as van Wijk's picture does
  const [P, C, B, A] = ['033', '03455', '052', '333'].map(walk), M = by(P, ahead(IN)), R = axisTurn(0, 0, 1, T), RH = mul3(R, HALF_X), g0 = about(M, T), g1 = by(g0, about(C, PI)), g2 = by(g1, about(B, PI)), g3 = by(g2, about(A, PI));
  const F = flat({ X, side: (i) => (i <= 8 ? [g0, R] : i <= 20 ? [g1, RH] : [g2, R]), foot: [g3, RH], pins: [[0, 0, spot(M)], [8, 0, spot(C)], [20, 0, spot(B)], [n, 0, spot(A)], [n, m / 2, [g3[0] / g3[2], 1 / abs(g3[2])]]] });
  return edges(F, { i: 8, k: 0, g: by(C, left(PI / 2)) }, settled(wheel), [R, HALF_X], 0.045);
});

// ---------------------------------------------------------------------------------------------------------------

/** A closed surface with two sides that passes through itself nowhere. */
const S = (id, eye, mesh, more) => ({ id, closed: true, sides: 2, front: 1, eye, seams: NO_SEAMS, mesh, ...more });
const solid = (id, eye, faces, round, more) => S(id, eye, () => solidMesh(faces(), { round }), more);

export const HANDLES = {
  lawson: S('lawson', { az: -24, el: 27 }, (k) => levelMesh({ f: lawson, box: [[-2.65, -2.3, -2.3], [2.65, 2.3, 2.3]], cells: 52 * k }), { lines: lawsonCircles }),
  knotted_wye: S('knotted_wye', { az: 0, el: 72 }, (k) => levelMesh({ f: tubes(Y, 0.185, ySoft, Y_BOX), box: Y_BOX, cells: 22 + 24 * k, rounds: 3 })),
  handcuffs: S('handcuffs', { az: 15, el: 10 }, (k) => levelMesh({ f: tubes(CUFFS, 0.22, () => 0.1, CUFFS_BOX), box: CUFFS_BOX, cells: 24 + 40 * k, rounds: 3 })),
  eightfold_way: S('eightfold_way', { az: 20, el: 20 }, (k) => levelMesh({ f: klein, box: cube(1.6), cells: 54 * k }), { lines: kleinHeptagons }),
  rulpidon: S('rulpidon', { az: 64, el: 8 }, (k) => rulpidon({ n: 96 * k })),
  mizhaev: solid('mizhaev', { az: 28, el: 18 }, eight, 0.6, { lines: () => wires(eight(), 3.6) }),
  leonardo_tetra: solid('leonardo_tetra', { az: 57, el: -27 }, () => vacuus(TETRA, 0.22), 0.022),
  leonardo_prism: solid('leonardo_prism', { az: 44, el: 20 }, () => vacuus(PRISM, 0.2), 0.018),
  leonardo_cube: solid('leonardo_cube', { az: 25, el: 20 }, () => vacuus(CUBE, 0.28), 0.025),
  leonardo_octa: solid('leonardo_octa', { az: 20, el: 18 }, () => vacuus(OCTA, 0.3), 0.022),
  tanglecube: S('tanglecube', { az: 25, el: 22 }, (k) => levelMesh({ f: tangle, box: cube(2.6), cells: 44 * k })),
  menger: solid('menger', { az: 14, el: 11 }, menger, 0.04, { lines: mengerCuts }),
  clebsch: S('clebsch', { az: -20, el: 35 }, (k) => levelMesh({ f: clebsch, box: cube(3), cells: 28 + 24 * k }), { lines: clebschCircles }),
  seven_wheel: S('seven_wheel', { az: -13, el: 58 }, (k) => levelMesh({ f: wheel, box: [[-1.04, -1.04, -0.3], [1.04, 1.04, 0.3]], cells: 20 + 40 * k }), { lines: macbeathHeptagons }),
};
