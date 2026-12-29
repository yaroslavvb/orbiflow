// surface-shapes-handles.js: surfaces with two handles and more, as they are known from books, museums and the sculptor's yard.
//
// Until Mon 28 Dec 2026 each was tubes put on hubs (surface-shapes.js, graphCharts), and every joint was a lump. Here a surface is
// where one smooth function is zero (Lawson's, the tanglecube, Clebsch's cubic, the wheel), or a net of round tubes (the knotted Y, the
// handcuffs), or is made of flat faces (Leonardo's open solids, Menger's sponge, Mizhaev's polyhedron), or of bent sheet (the Rulpidon).
//
// Two of them carry a tiling by heptagons, three to a corner: Klein's surface has 24, Macbeath's 72. (A third has one face alone, of thirty sides.) They are regular in the
// hyperbolic plane and nowhere in space. How they come to lie on the sheet stands at the end, under "Heptagons".

import { add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len, mix3 as mix, mul3, apply3, transpose3, axisTurn } from './gl-math.js';
import { levelMesh } from './surface-level.js';
import { solidMesh } from './surface-solid.js';

const { PI, SQRT1_2, abs, acos, acosh, asin, asinh, atan2, atanh, ceil, cos, exp, floor, hypot, log, max, min, round, sin, sinh, sqrt, tanh } = Math, TAU = 2 * PI;
const NO_SEAMS = () => [], cube = (r) => [[-r, -r, -r], [r, r, r]], times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
/** What is asked for twice, and worked out once. */
const once = (f) => { let got; return () => (got ??= f()); };
const gap = (p, q) => len(sub(p, q));
/** How far it is from p in the direction d to where f is no longer negative. */
function reach(f, p, d) {
  const at = (t) => f(p[0] + t * d[0], p[1] + t * d[1], p[2] + t * d[2]);
  let lo = 0, hi = 0.05, a = at(lo), b = at(hi);
  while (b < 0) { lo = hi; a = b; hi += 0.05; b = at(hi); }
  // where a straight line from the one side to the other is 0; the side that stays where it was counts for half the next time
  for (let q = 0, side = 0; q < 60 && hi - lo > 1e-12 && b > 1e-13; q++) {
    const t = hi - (b * (hi - lo)) / (b - a), v = at(t);
    if (v < 0) { lo = t; a = v; if (side < 0) b /= 2; side = -1; } else { hi = t; b = v; if (side > 0) a /= 2; side = 1; }
  }
  return hi;
}
/** The slope of f in a place, as long as 1. */
const slope = (f, [x, y, z], e = 1e-5) => norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);

// ---------------------------------------------------------------------------------------------------------------
// By one equation.

// Lawson's surface of genus 2 (H. Blaine Lawson, Complete minimal surfaces in S^3, Annals of Mathematics 92, 1970): a soap film with no
// edge in the 3-sphere, two great spheres that cross at right angles, but with tunnels where they would meet, three each way. With
// z = a + ib and w = c + id in the two planes of 4-space it is Re z^2 (1 - 0.135 |w|^2) = 0.2591 Re w^3, to within 0.0001: the two numbers
// are fitted to the film itself. It is seen in space from the point w = 1, and so two holes stand open side by side: the "button", a shape
// that tiny bags with a skin of fat take under the microscope (Xavier Michalet and David Bensimon, Observation of stable shapes and
// conformal diffusion in genus 2 vesicles, Science 269, 1995). From the point z = 1 it is two lobes held apart by three bars, and none of forty eyes
// saw through two of its windows at once. The six great circles that the film hangs in are not drawn: they crowd the middle.
const lawson = (x, y, z) => {
  const r = x * x + y * y + z * z, k = 1 / (1 + r), a = 2 * x * k, b = 2 * y * k, c = (r - 1) * k, d = 2 * z * k, cc = c * c, dd = d * d;
  return 0.2591 * c * (cc - 3 * dd) - (a * a - b * b) * (1 - 0.135 * (cc + dd));
};
/**
 * levelMesh, its cells finer toward the middle. Seen in space a surface of the 3-sphere has its smallest parts there and its largest far out, and with cells of one size the holes had corners in their rims. So the lattice stands in
 * another space, whose point q is the point q (1 + |q|^2 / 3) of this one. (box: there.)
 */
function finer({ f, ...more }) {
  const mesh = levelMesh({ ...more, f: (x, y, z) => { const s = 1 + (x * x + y * y + z * z) / 3; return f(s * x, s * y, s * z); } }), { pos, nrm } = mesh;
  for (let i = 0; i < pos.length; i += 3) {
    const q = pos.slice(i, i + 3), n = nrm.slice(i, i + 3), r = dot(q, q), p = mul(q, 1 + r / 3), m = norm(sub(n, mul(q, (2 * dot(q, n)) / (3 + 3 * r))));
    for (let k = 0; k < 3; k++) { pos[i + k] = p[k]; nrm[i + k] = m[k]; }
  }
  return mesh;
}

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
  const [U, V] = [[a, b], [c, d]].map(([p, q]) => { const s = p.map((x, i) => x - q[i]), l = hypot(...s); return s.map((x) => x / l); }), top = atan2(V[3], U[3]), h = hypot(U[3], V[3]), g = sqrt((1 - h) / (1 + h));
  // (in even steps along the circle as it is in space: with even steps along the great circle it had corners far out)
  return { closed: true, points: times(120, (i) => { const w = (PI * i) / 120, t = top + 2 * atan2(g * sin(w), cos(w)), p = U.map((x, j) => cos(t) * x + sin(t) * V[j]); return mul(p, 1 / (1 - p[3])); }) };
});

// ---------------------------------------------------------------------------------------------------------------
// Tubes round strands, each strand a chain of circular arcs from one joint to another.

/** The arc that leaves p in the direction t and ends in q: its centre m, its radius R, from there e to its own middle and f along it, and w, half its angle. out: its direction in q. */
function arc(p, t, q) {
  const d = sub(q, p), a = dot(d, t), n = sub(d, mul(t, a)), h = len(n), u = mul(n, 1 / h), R = dot(d, d) / (2 * h), w = atan2(h, a), c = cos(w), s = sin(w);
  return { m: add(p, mul(u, R)), R, e: sub(mul(t, s), mul(u, c)), f: add(mul(t, c), mul(u, s)), w, out: add(mul(t, cos(2 * w)), mul(u, sin(2 * w))) };
}
/** An arc moved by g, a map of space that keeps lengths and the origin; way = -1: and run the other way. */
const moved = ({ m, R, e, f, w }, g, way = 1) => ({ m: g(m), R, e: g(e), f: mul(g(f), way), w });
/** The place at the angle a of an arc, from its middle, and the way that it goes there. */
const along = ({ m, R, e, f }, a) => [add(m, add(mul(e, R * cos(a)), mul(f, R * sin(a)))), sub(mul(f, cos(a)), mul(e, sin(a)))];

/**
 * The function whose zero is the surface at the distance r from three arcs that part in one place: round tubes, and in every fork a fillet, as a ball leaves it that rolls round there and touches the tubes. `ball` is its radius,
 * no larger than r. (A smooth minimum adds to a joint all round: each corner of the knotted Y had a knob.)
 */
function filleted(arcs, r, ball) {
  const A = Float64Array.from(arcs.flatMap(({ m, e, f, R, w }) => [...m, ...e, ...f, R, R * cos(w), R * sin(w)])), B = new Float64Array(3), C = new Float64Array(3), G = new Float64Array(9);
  return (x, y, z) => {
    let least = Infinity, next = Infinity;
    for (let i = 0; i < 3; i++) {
      const o = 12 * i, g = 3 * i, px = x - A[o], py = y - A[o + 1], pz = z - A[o + 2], u = px * A[o + 3] + py * A[o + 4] + pz * A[o + 5], v = px * A[o + 6] + py * A[o + 7] + pz * A[o + 8];
      const q = A[o + 9] / (sqrt(u * u + v * v) + 1e-12), on = u * q >= A[o + 10], cu = on ? u * q : A[o + 10], cv = on ? v * q : v < 0 ? -A[o + 11] : A[o + 11];
      const qx = px - cu * A[o + 3] - cv * A[o + 6], qy = py - cu * A[o + 4] - cv * A[o + 7], qz = pz - cu * A[o + 5] - cv * A[o + 8], d = sqrt(qx * qx + qy * qy + qz * qz) + 1e-12;
      G[g] = qx / d; G[g + 1] = qy / d; G[g + 2] = qz / d; B[i] = ball + r - d;
      if (d < least) { next = least; least = d; } else if (d < next) next = d;
    }
    if (least + next >= 2 * (r + ball)) return least - r;
    // The middle of the ball is `ball` off every tube, and this place is nearer to each, by B. That, and the angles between the ways to the tubes (C: their cosines), tell how far it is from the middle (q: the square):
    // one tube tells it, and two or all three together where the ball touches them. The longest holds.
    let q = (ball + r - least) ** 2;
    for (let i = 1; i < 3; i++) for (let j = 0; j < i; j++) {
      const a = B[i], b = B[j], c = G[3 * i] * G[3 * j] + G[3 * i + 1] * G[3 * j + 1] + G[3 * i + 2] * G[3 * j + 2];
      if (a > b * c && b > a * c) q = max(q, (a * a + b * b - 2 * a * b * c) / (1 - c * c));
      C[i + j - 1] = c;
    }
    const a = B[0], b = B[1], c = B[2], u = C[2], v = C[1], w = C[0], k = 1 + 2 * u * v * w - u * u - v * v - w * w;
    const l = a * (1 - u * u) + b * (u * v - w) + c * (u * w - v), h = a * (u * v - w) + b * (1 - v * v) + c * (v * w - u), t = a * (u * w - v) + b * (v * w - u) + c * (1 - w * w);
    if (k > 1e-9 && l > 0 && h > 0 && t > 0) q = max(q, (a * l + b * h + c * t) / k);
    return ball - sqrt(q);
  };
}

/**
 * Tubes of radius r along strands that part by threes, as one net. Rays go out from every strand, square to it, and by and by into the fork as they come near a joint; where they leave the surface is a point. So the tubes are round
 * and run on through the joints. (Cut from a lattice, tubes so thin had corners in their outlines, and their forks were torn.) k: how fine.
 */
function tubes(strands, r, ball, k) {
  const sides = 12 + 24 * k, half = sides / 2, zone = 1.3 * (r + ball), joints = [], pos = [], nrm = [], tri = [];
  const put = ([p, n]) => { pos.push(...p); nrm.push(...n); return pos.length / 3 - 1; }, square = (v, t) => norm(sub(v, mul(t, dot(v, t))));
  // the two ends of every strand: j, the joint there, and i, which of its three this one is
  const ends = strands.map((chain) => [-1, 1].map((side) => {
    const a = side < 0 ? chain[0] : chain.at(-1), [p, t] = along(a, side * a.w);
    let j = joints.find((q) => gap(q.p, p) < 1e-6);
    if (!j) joints.push(j = { p, arcs: [], ways: [] });
    j.arcs.push(a);
    return { j, i: j.ways.push(mul(t, -side)) - 1 };
  }));
  for (const j of joints) {
    const [a, b, c] = j.ways, f = filleted(j.arcs, r, ball);
    j.n = norm(add(add(cross(a, b), cross(b, c)), cross(c, a)));
    // where the ray from p in the direction d leaves the surface, and the light there. (Its slope over a wide step: on top of a joint three tubes and three fillets begin in one point, and lit by the slope of the point itself it was a star)
    j.ray = (p, d) => { const x = add(p, mul(d, reach(f, p, d))); return [x, slope(f, x, r / 2)]; };
    const top = put(j.ray(j.p, j.n)), low = put(j.ray(j.p, mul(j.n, -1)));
    // the middle of the fork between each end and the next one round n, from the top of the joint down: the ways of its rays, and its points
    j.forks = j.ways.map((t, i) => {
      const h = norm(cross(j.n, sub(t, j.ways[(i + 1) % 3])));
      return times(half + 1, (q) => { const w = (PI * q) / half, d = add(mul(j.n, cos(w)), mul(h, sin(w))); return [d, q === 0 ? top : q === half ? low : put(j.ray(j.p, d))]; });
    });
  }
  /** The first row of a strand, or (way -1) its last: round its end, down the one fork beside it and up the other. */
  const rim = ({ j, i }, way) => times(sides, (q) => { const p = (way * q + sides) % sides; return p <= half ? j.forks[i][p] : j.forks[(i + 2) % 3][sides - p]; });
  strands.forEach((chain, s) => {
    const [A, B] = ends[s], first = rim(A, 1), end = rim(B, -1), whole = chain.reduce((l, { R, w }) => l + 2 * w * R, 0), L = [0];
    /** The place at the length l of the strand, the way that it goes there, and the radius of its bend. */
    const at = (l) => { let i = 0; for (; i < chain.length - 1 && l > 2 * chain[i].w * chain[i].R; i++) l -= 2 * chain[i].w * chain[i].R; return [...along(chain[i], l / chain[i].R - chain[i].w), chain[i].R]; };
    // a row for every r / 2, for every tenth of a radian that the strand bends, and near a joint more
    for (let l = 0; l < whole;) L.push(l += (min(l, whole - l) < zone ? r / 6 : min(r / 2, 0.1 * at(l)[2])) / k);
    const rows = L.map((x) => { const l = (x * whole) / L.at(-1), [p, t] = at(l); return { l, p, t }; });
    // N goes along the strand and does not turn round it. By how much it misses that of the far end is made up all along
    let N = A.j.n;
    for (const row of rows) N = row.N = square(N, row.t);
    const { t: T } = rows.at(-1), Z = square(B.j.n, T), twist = atan2(dot(Z, cross(N, T)), dot(Z, N));
    let last = first.map(([, v]) => v);
    for (const { l, p, t, N } of rows.slice(1)) {
      const M = cross(N, t), near = min(l, whole - l) / zone, [{ j }, ways] = 2 * l < whole ? [A, first] : [B, end];
      const row = times(sides, (q) => {
        if (near < 1e-9) return end[q][1];
        const w = (TAU * q) / sides + (twist * l) / whole, d = add(mul(N, cos(w)), mul(M, sin(w)));
        return put(near < 1 ? j.ray(p, norm(mix(ways[q][0], d, near * near * (3 - 2 * near)))) : [add(p, mul(d, r)), d]);
      });
      for (let q = 0; q < sides; q++) { const o = (q + 1) % sides; tri.push(last[q], row[q], row[o], last[q], row[o], last[o]); }
      last = row;
    }
  });
  return { pos, nrm, tri };
}

// The knotted Y: two corners and three strands between them, knotted, though any two of the strands make a ring that is not (Shin'ichi
// Kinoshita, On elementary ideals of polyhedra in the 3-sphere, 1972). The space outside has a hyperbolic geometry in which this surface
// is totally geodesic (William Thurston, Three-dimensional geometry and topology, example 3.3.12). A strand is a straight piece through
// its middle and, to either side, half a circle and a sixth of one: about the shortest such chain for which they stay as far apart as they do,
// 0.52. The tube is 0.37 thick. It has the turns of 223 and no mirror: its mirror image is another knot.
const WYE = (() => {
  const t = [0, SQRT1_2, -SQRT1_2], turn = [-0.161, 0.735, 0.571], a = arc([0.347, 0.101, -0.101], t, turn), b = arc(turn, a.out, [0, 0, 0.746]), far = 1e4;
  const strand = [...[b, a].map((x) => moved(x, ([x, y, z]) => [x, -y, -z], -1)), { m: [0.347 - far, 0, 0], R: far, e: [1, 0, 0], f: t, w: 0.143 / far }, a, b];
  return times(3, (k) => { const T = axisTurn(0, 0, 1, (TAU * k) / 3); return strand.map((x) => moved(x, (p) => apply3(T, p))); });
})();

// Handcuffs: two linked rings and the chain between them, a double torus that comes apart: slide one foot of a ring down the chain and
// once round the other ring. A program that only made the surface repel itself found the way unaided (Yu, Brakensiek, Schumacher and Crane,
// Repulsive surfaces, 2021; drawn after their figure 1). Each ring leans over by 40 degrees. The chain leaves it square, 60 degrees below
// its outermost point, and hangs from there in two arcs, about the two that bend least. A half turn about the upright axis swaps the rings.
const CUFFS = (() => {
  const lean = (40 * PI) / 180, h = sqrt(0.75), m = [-0.55, 0, 0], out = [-0.5, h * sin(lean), -h * cos(lean)], foot = add(m, out), over = sub(m, out), turn = [-0.66, 0.54, -2.804], swap = ([x, y, z]) => [-x, -y, z];
  const a = arc(foot, cross(norm(cross([1, 0, 0], out)), out), over), ring = [a, arc(over, a.out, foot)], b = arc(foot, out, turn), c = arc(turn, b.out, [0, 0, -3]);
  return [ring, ring.map((x) => moved(x, swap)), [b, c, moved(c, swap, -1), moved(b, swap, -1)]];
})();

// ---------------------------------------------------------------------------------------------------------------
// Of bent sheet.

// The Rulpidon (Ulysse Lacoste, 2018; the emblem of the Maison Poincaré in Paris): what two round bars of one thickness that cross have
// in common, bored through along both (Sylvie Benzoni-Gavage, The Rulpidon and 9-color maps, Bridges 2023). It has four mouths and yet
// three holes. The bore is two thirds of the bar, as near as a photograph of the steel one tells (the paper's own drawing has a half). Its
// sheet is bent as the cylinders are and in no other way. Here are its pieces, and between them its edges, rounded by a ball of radius e:
// each catches the light. (One equation for it all left the edges as rough as its lattice.)
function rulpidon({ bore = 0.66, e = 0.035, n = 96 } = {}) {
  const pos = [], nrm = [], tri = [], weld = [], seen = new Map(), R = 1 - e, r = bore + e, lerp = (a, b, t) => a + (b - a) * t;
  /** A piece in all four quarters: rows and columns of [place, light]. Each triangle is laid so that its outside is where the light is. */
  const piece = (rows, cols, at) => times(4, (q) => {
    const base = weld.length, c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q], turn = ([x, y, z]) => [c * x - s * y, s * x + c * y, z];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const [p, m] = at(i / rows, j / cols).map(turn), k = p.map((x) => round(x * 1e5)).join();
      if (!seen.has(k)) seen.set(k, weld.length);
      weld.push(seen.get(k)); pos.push(...p); nrm.push(...m);
    }
    const P = (v) => pos.slice(3 * v, 3 * v + 3), put = (a, b, d) => {
      if (weld[a] === weld[b] || weld[b] === weld[d] || weld[d] === weld[a]) return;
      tri.push(...(dot(cross(sub(P(b), P(a)), sub(P(d), P(a))), nrm.slice(3 * a, 3 * a + 3)) > 0 ? [a, b, d] : [a, d, b]));
    };
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = base + i * (cols + 1) + j; put(a, a + 1, a + cols + 2); put(a, a + cols + 2, a + cols + 1); }
  });
  /** An edge about the point p, a part t of the way from the light a to the light b. */
  const edge = (p, a, b, t) => { const w = acos(min(1, dot(a, b))), m = w < 1e-6 ? a : mul(add(mul(a, sin((1 - t) * w)), mul(b, sin(t * w))), 1 / sin(w)); return [add(p, mul(m, e)), m]; };
  const turnAt = (j) => TAU * j - PI / 2, mouth = (t) => [sqrt(R * R - (r * sin(t)) ** 2), r * cos(t), r * sin(t)], inward = ([, y, z]) => [0, -y / r, -z / r];
  // the bar, from the mouth out to the next bar; round the edge of the mouth; and the bore, from there in to the other bore
  piece(8, n, (s, j) => { const t = turnAt(j), a = lerp(asin((r / R) * sin(t)), asin(sin(t)), s), m = [cos(a), 0, sin(a)]; return [[m[0], lerp(r, R, s) * cos(t), m[2]], m]; });
  piece(3, n, (s, j) => { const p = mouth(turnAt(j)); return edge(p, [p[0] / R, 0, p[2] / R], inward(p), s); });
  piece(5, n, (s, j) => { const p = mouth(turnAt(j)), m = inward(p); return [add([lerp(p[0], abs(p[1]), s), p[1], p[2]], mul(m, e)), m]; });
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
const TETRA = [[-1, -1, -1], [-1, 1, 1], [1, -1, 1], [1, 1, -1]], PRISM = [...triangle(0.95, -1.2), ...triangle(0.95, 1.2)];
const CUBE = times(8, (q) => [q & 1, q & 2, q & 4].map((x) => (x ? 1 : -1))), OCTA = times(6, (q) => unit(q >> 1, q & 1 ? 1.5 : -1.5));

// The first stage of Menger's sponge (Karl Menger, 1926): a cube of 27 less the middle one and the six in the middles of the faces.
// Every face is a frame of four pieces about its hole, cut from corner to corner, and every hole has four walls, one small cube deep.
// The cuts between the small cubes are drawn, and let in a little.
const menger = once(() => {
  const faces = [], cuts = [];
  for (const a of [0, 1, 2]) for (const s of [1, -1]) for (const [c, w] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    // (looking out along the axis a, to the side s, and turned by a quarter: u and v across the face, h out from the middle of the cube)
    const P = (u, v, h) => { const p = []; p[a] = s * h; p[(a + 1) % 3] = s * (c * u - w * v); p[(a + 2) % 3] = w * u + c * v; return p; };
    faces.push([P(1.5, -1.5, 1.5), P(1.5, 1.5, 1.5), P(0.5, 0.5, 1.5), P(0.5, -0.5, 1.5)], [P(0.5, -0.5, 1.5), P(0.5, 0.5, 1.5), P(0.5, 0.5, 0.5), P(0.5, -0.5, 0.5)]);
    for (const v of [0.5, -0.5]) cuts.push({ closed: false, points: [P(0.5, v, 1.485), P(1.485, v, 1.485)] });
  }
  return { faces, cuts };
});

// Eight flat faces, any two of which share an edge (Ruslan Mizhaev, 2020; these corners from his Integer realization of an equivelar
// octahedron of genus 3, 2026). The tetrahedron has four such faces, Szilassi's polyhedron seven. Six corners and two faces of nine
// sides are written down: a quarter turn with a reflection, (x, y, z) -> (y, -x, -z), makes all 24 of them and all 8. The edges are
// drawn: which face meets which is what it is about.
const NINE = [[12, 7, 15, 22, 20, 16, 8, 0, 4], [1, 5, 14, 21, 17, 2, 10, 8, 16]], eight = once(() => {
  const V = [[-72, 84, 18], [-36, 112, 102], [0, 300, 234], [-84, 48, -18], [9, 147, 207], [-18, 126, 144]].flatMap(([x, y, z]) => [[x, y, z], [y, -x, -z], [-x, -y, z], [-y, x, -z]]);
  return NINE.flatMap((ring) => times(4, (k) => { const r = ring.map((i) => V[(i & ~3) | ((i + k) & 3)]); return k & 1 ? r : r.reverse(); }));
});
/**
 * The edges of a solid as lines. Where an edge leaves a corner close behind the third face there, its line would come through that face, as thick as it is drawn. So the line sets out from a place `clear` behind the corner, and
 * joins its edge where the edge is that far behind the face by itself.
 */
function wires(faces, clear) {
  const outward = faces.map((r) => norm(r.map((p, i) => cross(p, r[(i + 1) % r.length])).reduce(add)));
  /** Does the face c lie over x? (How far its rim turns round the point under x.) */
  const covers = (c, x) => {
    const n = outward[c], r = faces[c], p = sub(x, mul(n, dot(n, sub(x, r[0]))));
    return abs(r.reduce((s, a, i) => { const u = sub(a, p), v = sub(r[(i + 1) % r.length], p); return s + atan2(dot(cross(u, v), n), dot(u, v)); }, 0)) > PI;
  };
  const from = (p, q, two) => {
    const c = faces.findIndex((r) => r.includes(p) && !two.includes(r)), deep = dot(outward[c], sub(p, q));
    return deep > 0 && covers(c, mix(p, q, 0.01)) ? [sub(p, mul(outward[c], clear)), mix(p, q, clear / deep)] : [p];
  };
  return faces.flatMap((r, f) => r.flatMap((a, i) => {
    const b = r[(i + 1) % r.length], two = [r, faces.find((q) => q !== r && q.includes(a) && q.includes(b) && q[(q.indexOf(b) + 1) % q.length] === a)];
    return faces.indexOf(two[1]) < f ? [] : [{ closed: false, points: [...from(a, b, two), ...from(b, a, two).reverse()] }];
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

const mul2 = (g, h) => [g[0] * h[0] + g[1] * h[2], g[0] * h[1] + g[1] * h[3], g[2] * h[0] + g[3] * h[2], g[2] * h[1] + g[3] * h[3]], un = ([a, b, c, d]) => [d, -b, -c, a];
const go = ([a, b, c, d], [x, y]) => { const u = c * x + d, v = c * y, l = u * u + v * v; return [((a * x + b) * u + a * y * v) / l, y / l]; }, spot = (g) => go(g, [0, 1]);
const ahead = (l) => [exp(l / 2), 0, 0, exp(-l / 2)], left = (w) => [cos(w / 2), -sin(w / 2), sin(w / 2), cos(w / 2)], about = (g, w) => mul2(mul2(g, left(w)), un(g));
/** The place a part t of the way from p to q. */
const part = ([x0, y0], q, t) => { const x = (q[0] - x0) / y0, y = q[1] / y0, w = t / y, p = 1 - t + w, s = 1 - t + w * (x * x + y * y); return [x0 + (y0 * w * x) / p, (y0 * sqrt(p * s - w * w * x * x)) / p]; };

// The tiling {7, 3}: half an edge of it, and how far the middle of an edge is from that of its heptagon. walk('052'): in the first
// heptagon to the edge 0 and over it, in the next to the fifth edge on from there and over it, in the third to the second edge on; there
// one stands, in the middle of the edge, looking out.
const HALF = acosh(cos(PI / 7) / sin(PI / 3)), IN = acosh(0.5 / sin(PI / 7)), OVER = about(ahead(IN), PI);
const walk = (w) => mul2([...w].map((k) => left((TAU * k) / 7)).reduce((g, h) => mul2(mul2(g, OVER), h)), ahead(IN));

// Two turns that belong together, one of the plane and one of space.
const STAY = [left(0), [1, 0, 0, 0, 1, 0, 0, 0, 1]], then = (s, t) => [mul2(s[0], t[0]), mul3(s[1], t[1])], undone = ([g, G]) => [un(g), transpose3(G)];
const quad = (P, a, b) => mix(mix(P[0], P[1], b), mix(P[2], P[3], b), a);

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
      for (const { v: w, h, t: [a, b, c, d] } of L) {
        const x1 = U[2 * w], y1 = U[2 * w + 1], u = c * x1 + d, r = c * y1, l = u * u + r * r, x = (((a * x1 + b) * u + a * y1 * r) / l - x0) / y0, y = y1 / l / y0, g = h / y;
        p += g; q += g * x; s += g * (x * x + y * y);
      }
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
      for (let s; (s = back(w.i, w.k, w.i, w.k));) w = { g: mul2(un(s[2][0]), w.g), i: s[0], k: s[1], t: then(w.t, s[2]) };
      const i = min(n - 1, floor(w.i)), k = floor(w.k), a = w.i - i, b = w.k - k, h = un(w.g);
      if (r > 60 || w.done) return { ...w, x: apply3(w.t[1], onto(quad(cell(space, i, k), a, b))) };
      // the cell's corners as they look from the place that is sought, which is i there: for each its matrix, as half the trace and the two numbers that tell how far off it is
      const M = cell(place, i, k).map((p) => { const [x, y] = go(h, p), q = (x * x + y * y) / y; return [(q + 1 / y) / 2, x / y, (q - 1 / y) / 2]; });
      const z = quad(M, a, b), A = mix(sub(M[2], M[0]), sub(M[3], M[1]), b), B = mix(sub(M[1], M[0]), sub(M[3], M[2]), a), p = z[1] / z[0], q = z[2] / z[0];
      const ax = A[1] - p * A[0], ay = A[2] - q * A[0], bx = B[1] - p * B[0], bz = B[2] - q * B[0], d = (ax * bz - ay * bx) / z[0] || 1e-30, di = (q * bx - p * bz) / d, dk = (p * ay - q * ax) / d;
      const f = min(1, 0.6 / max(abs(di), abs(dk), 1e-30));
      w = { ...w, i: w.i + f * di, k: w.k + f * dk, done: abs(di) + abs(dk) < 1e-8 };
    }
  };
  /** From w half an edge on: the points on the way, none farther from the last than half a step, and where it ends. */
  const run = (w) => {
    const pts = [];
    for (let r = HALF, h = 0.03; r > 1e-9;) {
      h = min(h, r);
      const u = seek({ ...w, g: mul2(w.g, ahead(h)), done: false }), far = (2 * gap(u.x, w.x)) / step;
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
  const from = (w, ways) => ways.map((a) => ({ ...w, g: mul2(w.g, left(a)) })), queue = from(run(seek({ g, i, k, t: STAY }))[1], [PI, PI / 3, -PI / 3]);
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
  for (let t = 0; t < 5; t++) {
    const v = f(x, y, z), a = (f(x + e, y, z) - v) / e, b = (f(x, y + e, z) - v) / e, c = (f(x, y, z + e) - v) / e, g = a * a + b * b + c * c || 1, s = (-v / g) * min(1, (0.05 * sqrt(g)) / (abs(v) || 1));
    x += s * a; y += s * b; z += s * c;
  }
  return [x, y, z];
};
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
  // the piece: from the forked line where three arms part, round one arm to its waist, half way to the next corner. In space: rays from the arm's middle line, along the fork there and square to the arm here
  const X = times(n + 1, (i) => times(m, (k) => {
    const t = i / n, w = (TAU * k) / m, c = cos(w), s = sin(w), fork = add(mul(corner, c), mul(s > 0 ? [q, -2 * q, q] : [q, q, -2 * q], abs(s))), square = [c, -s * SQRT1_2, s * SQRT1_2];
    const d = norm(mix(fork, square, t * t * (3 - 2 * t))), p = mul(norm(mix(corner, middle, t)), 1.06);
    return add(p, mul(d, reach(klein, p, d)));
  }));
  // in the plane: the axis of the zigzag is the way up from i, a step the way along it from the middle of one edge to the middle of the next. O and I: the corners of the tiling in the middle of the fork, outside and inside
  const step = 2 * asinh(sinh(HALF) * sin(PI / 3)), beside = (s) => mul2(mul2(ahead(s * step), left(PI / 2)), ahead(atanh(tanh(HALF) / 2) + 2 * HALF)), O = beside(-1.5), I = beside(2.5), once8 = ahead(8 * step), waist = ahead(4 * step);
  const third = [0, 1, 0, 0, 0, 1, 1, 0, 0], F = flat({
    X, side: () => [once8, STAY[1]], head: [mul2(about(O, TAU / 3), un(once8)), third], foot: [about(waist, PI), HALF_X],
    pins: [[0, 0, spot(O)], [n, 0, [0, 1]], [0, m / 2, spot(I)], [n, m / 2, spot(waist)]],
  });
  return edges(F, { i: n, k: 0, g: left(acos(tanh(step / 2) / tanh(HALF))) }, settled(klein), [third, HALF_X], 0.045);
});

// Macbeath's surface, 72 heptagons and 504 turns, the most that seven holes allow, and the next after Klein's that has so many (Robert
// Fricke, 1899; Murray Macbeath, On a curve of genus 7, 1965). Carlo Séquin drew what it could look like, and Jarke van Wijk's program made the first
// digital model of it (Visualization of regular maps: the chase continues, 2014): a disc with seven holes, the heptagons sweeping out from the one in
// the middle, over the rim and back below. It shows 14 of the turns.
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
  const rows = [
    ...times(8, (i) => [[inner * sin((PI * i) / 16), 0], PI / 2 + (PI / 4) * (i / 8) ** 3]),
    ...times(13, (i) => [rim(PI * (1 - i / 12)), (3 * PI) / 4 - (PI * i) / 24]),
    ...times(6, (i) => { const t = (1 + cos((PI * (i + 1)) / 6)) / 2; return [[1 - (1 - outer) * t, 0], PI / 2 - (PI / 4) * t ** 3]; }),
  ];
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
  const [P, C, B, A] = ['033', '03455', '052', '333'].map(walk), M = mul2(P, ahead(IN)), R = axisTurn(0, 0, 1, T), RH = mul3(R, HALF_X);
  const g0 = about(M, T), g1 = mul2(g0, about(C, PI)), g2 = mul2(g1, about(B, PI)), g3 = mul2(g2, about(A, PI));
  const F = flat({
    X, side: (i) => (i <= 8 ? [g0, R] : i <= 20 ? [g1, RH] : [g2, R]), foot: [g3, RH],
    pins: [[0, 0, spot(M)], [8, 0, spot(C)], [20, 0, spot(B)], [n, 0, spot(A)], [n, m / 2, [g3[0] / g3[2], 1 / abs(g3[2])]]],       // (the last: what the half turn g3 leaves where it is)
  });
  return edges(F, { i: 8, k: 0, g: mul2(C, left(PI / 2)) }, settled(wheel), [R, HALF_X], 0.036);
});

// ---------------------------------------------------------------------------------------------------------------
// One thirty-gon.

// Petersen's graph (Julius Petersen, Sur le théorème de Tait, 1898), ten corners and fifteen sides, three to a corner, on a bun with three holes. It is laid so that it leaves one piece: a disc with thirty sides, on
// both sides of every line (test/surface-covers.test.js cuts the bun along the lines and counts). One corner is the middle, and turns by thirds about it carry the lines to themselves. Its three sides are straight; from
// the end of each a line goes down through a hole and on to the outline, as short as it can, and another goes round the next hole to it. On the outline lie the other six corners.
const THIRDS = times(3, (k) => axisTurn(0, 0, 1, (TAU * k) / 3)), BUN_HOLES = THIRDS.map((T) => apply3(T, [0.4763, 0.275, 0]));
/** How far in from a rim, as a share of the bun's height there. */
const swells = (d) => (d > 0 ? tanh(d / 0.135) : d / 0.135);
const bun = (x, y, z) => z * z - 0.0729 * BUN_HOLES.reduce((q, [a, b]) => q * swells(hypot(x - a, y - b) - 0.235), swells(1 - hypot(x, y)));
const PETERSEN = [
  [[0, 0, 0.26], [0, 0.2, 0.26], [0, 0.4, 0.258]],
  [[0, 0.4, 0.258], [0.133, 0.414, 0.235], [0.243, 0.438, 0.16], [0.335, 0.473, 0.065], [0.428, 0.507, -0.029], [0.522, 0.536, -0.123], [0.622, 0.588, -0.197], [0.703, 0.661, -0.13], [0.7278, 0.6858, 0]],
  [[0, 0.4, 0.258], [-0.212, 0.589, 0.249], [-0.457, 0.631, 0.22], [-0.702, 0.501, 0.176], [-0.829, 0.284, 0.193], [-0.899, 0.009, 0.211], [-0.926, -0.235, 0.152], [-0.8829, -0.4695, 0]],
];
/** A smooth line through a few points (Catmull and Rom's), 12 steps from each to the next. */
const through = (P) => [...P.slice(1).flatMap((_, i) => { const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((j) => P[max(0, min(P.length - 1, j))]); return times(12, (m) => { const t = m / 12; return b.map((x, k) => x + (t * (c[k] - a[k] + t * (2 * a[k] - 5 * x + 4 * c[k] - d[k] + t * (3 * (x - c[k]) + d[k] - a[k])))) / 2); }); }), P.at(-1)];
const petersen = once(() => [{ closed: true, points: times(180, (i) => [cos((TAU * i) / 180), sin((TAU * i) / 180), 0]) }, ...THIRDS.flatMap((T) => PETERSEN.map((P) => ({ closed: false, points: through(P).map((p) => apply3(T, settled(bun)(p))) })))]);

// ---------------------------------------------------------------------------------------------------------------

/** A closed surface with two sides that passes through itself nowhere. */
const S = (id, eye, mesh, more) => ({ id, closed: true, sides: 2, front: 1, eye, seams: NO_SEAMS, mesh, ...more });
const solid = (id, eye, faces, round, more) => S(id, eye, () => solidMesh(faces(), { round }), more);

export const HANDLES = {
  lawson: S('lawson', { az: 22, el: 17 }, (k) => finer({ f: lawson, box: [[-2, -1, -1.9], [2, 1, 1.9]], cells: 48 * k })),
  knotted_wye: S('knotted_wye', { az: 0, el: 72 }, (k) => tubes(WYE, 0.185, 0.17, k)),
  handcuffs: S('handcuffs', { az: 15, el: 10 }, (k) => tubes(CUFFS, 0.22, 0.2, k)),
  eightfold_way: S('eightfold_way', { az: 20, el: 20 }, (k) => levelMesh({ f: klein, box: cube(1.6), cells: 54 * k }), { lines: kleinHeptagons }),
  rulpidon: S('rulpidon', { az: 64, el: 8 }, (k) => rulpidon({ n: 96 * k })),
  mizhaev: solid('mizhaev', { az: 20, el: 8 }, eight, 0.1, { lines: () => wires(eight(), 4.3) }),
  leonardo_tetra: solid('leonardo_tetra', { az: 57, el: -27 }, () => vacuus(TETRA, 0.22), 0.022),
  leonardo_prism: solid('leonardo_prism', { az: 44, el: 28 }, () => vacuus(PRISM, 0.2), 0.018),
  leonardo_cube: solid('leonardo_cube', { az: 25, el: 20 }, () => vacuus(CUBE, 0.28), 0.025),
  leonardo_octa: solid('leonardo_octa', { az: 20, el: 18 }, () => vacuus(OCTA, 0.3), 0.022),
  tanglecube: S('tanglecube', { az: 25, el: 22 }, (k) => levelMesh({ f: tangle, box: cube(2.6), cells: 44 * k })),
  menger: solid('menger', { az: 14, el: 14 }, () => menger().faces, 0.04, { lines: () => menger().cuts }),
  clebsch: S('clebsch', { az: 5, el: 48 }, (k) => finer({ f: clebsch, box: cube(1.5), cells: 40 * k }), { lines: clebschCircles }),
  petersen: S('petersen', { az: -78, el: 50 }, (k) => levelMesh({ f: bun, box: [[-1.06, -1.06, -0.34], [1.06, 1.06, 0.34]], cells: 20 + 36 * k }), { lines: petersen }),
  seven_wheel: S('seven_wheel', { az: -13, el: 58 }, (k) => levelMesh({ f: wheel, box: [[-1.04, -1.04, -0.3], [1.04, 1.04, 0.3]], cells: 60 * k }), { lines: macbeathHeptagons }),
};
