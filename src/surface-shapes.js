// surface-shapes.js: the known drawings of a surface, each as charts (pure: no page, no GL).
//
// His ask, Sat 12 Dec 2026, 21:33: "a button in the surface view which links to other surfaces, which, if it's a famous
// surface ... tries to give me a choice among other known representations. So for instance, the strange surface, that
// twice-holed torus, it should give me a surface visualization from Conway's book ... And for the X orbifold, the
// projective plane, it should use the [Boy's] surface there." And Sun 13 Dec, 08:44: "additional surface views and then
// keep filling them out."
//
// Only shapes are written down here: where the paper is. Which surface a drawing is a drawing of (how many handles,
// cross-caps and rims it has) is counted on its welded mesh (surface-mesh.js, kindOf), never typed in:
// test/surface-views.test.js holds every drawing to the surface it is listed under (surface-views.js).
//
// A drawing: { id, closed, sides, charts(), front, eye, seams }
//   closed    a closed surface: it has no rim, and is seen from its outside alone. So it is drawn in the one colour of
//             the figure's outside, and where it passes through itself a red line says so (surface-mesh.js,
//             crossingsOf; `seams`, where the lines are known exactly).
//   sides     2: a sheet with two sides. One with rims is drawn in the figure's two colours, its outside and its
//             inside. 1: a one-sided sheet has no two colours to keep apart, and is drawn in one, as the figure's own
//             Möbius band is. (Typed in, and held to what is counted: the test.)
//   charts()  [{ f(u, v) -> [x, y, z], u: [from, to], v: [from, to], n: [cells along u, cells along v],
//                wrapU, wrapV   the chart closes on itself that way: f(to, v) = f(from, v)
//                pole0          the whole line v = from is one point
//                across1        the line v = to is glued to itself by half a turn of u: f(u + half, to) = f(u, to),
//                               the rim of a cross-cap (n[0] even)
//                left(u, v)     how much of the sheet is left to see there (1 all): an end that runs on for ever fades
//                turnU          u closes on itself with v turned over: f(to, v) = f(from, PI - v), a Klein bottle's
//                               tube (v from 0 round to 2 PI, n[1] even) }]
//             World units; +z is up. A chart is defined a little beyond its patch as well (the normals are taken from it).
//   ends      its rims are no edges but where an end that runs on for ever is cut off: no red rail
//   front     +1: chart 0 shows the figure's outside where du x dv points (a two-sided drawing with rims)
//   eye       { az, el }, degrees: where it is best seen from, in its own axes: el above the plane of x and y, az
//             round z from the side of -y towards +x. The stage's eye has its own home, so the mesh is turned to
//             show this side to it (surface-mesh.js): Reset view comes back to it, and an address's eye means the same.
//   lines     lines that lie on the sheet, the edges of its tiles or its circles: () => [{ closed, points }], in its own axes
//   fair      how often its creases are smoothed (surface-mesh.js, smoothed): for a sheet put together from flat pieces

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, mod } from './gl-math.js';
import { TORUS } from './torus-shape.js';
import { BALLS } from './surface-shapes-balls.js';
import { SOLIDS } from './surface-shapes-solids.js';
import { POLYHEDRA } from './surface-shapes-polyhedra.js';
import { TORI } from './surface-shapes-tori.js';
import { EVERYDAY } from './surface-shapes-everyday.js';
import { PAPER } from './surface-shapes-paper.js';
import { ONE_SIDED } from './surface-shapes-onesided.js';
import { ENDS } from './surface-shapes-ends.js';
import { TUNNELS } from './surface-shapes-tunnels.js';
import { PERIODIC } from './surface-shapes-periodic.js';

const TAU = 2 * Math.PI, DEG = Math.PI / 180;
/** 0 to 1 with no speed and no turn at either end (a strip's half twist begins and ends flat). */
const smoother = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * x * (x * (6 * x - 15) + 10); };
const NO_SEAMS = () => [];

// ---------------------------------------------------------------------------------------------------------------
// The projective plane.

// Boy's surface, as Bryant and Kusner gave it (Kusner, "Conformal geometry and complete minimal surfaces", 1987): the
// unit disc of the complex plane, each point of its rim one with the point opposite, laid in space with no pinch
// point. It passes through itself along three loops that meet in one point, on its axis of three-fold symmetry. Here
// the axis is z, the point of the three loops is below and the smooth cap (the disc's middle) on top.
const SQRT5 = Math.sqrt(5), BOY_SCALE = 0.58, BOY_LIFT = 0.56;
function boyAt(th, r) {
  const x = r * Math.cos(th), y = r * Math.sin(th);
  // powers of w = x + iy
  const x2 = x * x - y * y, y2 = 2 * x * y, x3 = x2 * x - y2 * y, y3 = x2 * y + y2 * x, x4 = x2 * x2 - y2 * y2, y4 = 2 * x2 * y2, x6 = x3 * x3 - y3 * y3, y6 = 2 * x3 * y3;
  const dr = x6 + SQRT5 * x3 - 1, di = y6 + SQRT5 * y3, dd = dr * dr + di * di || 1e-300;
  // (a / d for a = w (1 - w^4), w (1 + w^4), 1 + w^6)
  const ar = x - (x * x4 - y * y4), ai = y - (x * y4 + y * x4), br = x + (x * x4 - y * y4), bi = y + (x * y4 + y * x4), cr = 1 + x6, ci = y6;
  const g1 = -1.5 * ((ai * dr - ar * di) / dd), g2 = -1.5 * ((br * dr + bi * di) / dd), g3 = (ci * dr - cr * di) / dd - 0.5;
  const g = g1 * g1 + g2 * g2 + g3 * g3 || 1e-300;
  return [(BOY_SCALE * g1) / g, (BOY_SCALE * g2) / g, -(BOY_SCALE * g3) / g - BOY_LIFT];
}
// The disc's lines of one angle lie five times as far apart on the surface's three lobes as between them. So the
// chart turns as it goes out, and more of its lines run over the lobes (BOY_LOBE: where they lie farthest apart).
// On the rim it does not turn: there each line is glued to the one opposite.
const BOY_LOBE = 100 * DEG, BOY_TURN = 0.5;
const boyChart = (t, r) => boyAt(t - ((BOY_TURN * (1 - r ** 8)) / 3) * Math.sin(3 * (t - BOY_LOBE)), r);
function boy() {
  return [{ name: 'disc', f: boyChart, u: [0, TAU], v: [0, 1], n: [192, 64], wrapU: true, pole0: true, across1: true }];
}

// The Roman surface (Steiner, 1844): the sphere's point (x, y, z) sent to (yz, xz, xy), which opposite points share.
// Three lines of it lie along the axes, each ending in two pinch points, and meet in the middle. The chart is half the
// sphere, round the direction (1, 1, 1): the middle of one of its four lobes, away from every line.
const ROMAN_SCALE = 1.1, ROMAN_UP = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)], ROMAN_E1 = [1 / Math.sqrt(2), -1 / Math.sqrt(2), 0], ROMAN_E2 = [1 / Math.sqrt(6), 1 / Math.sqrt(6), -2 / Math.sqrt(6)];
function romanAt(al, ps) {
  const c = Math.cos(ps), s = Math.sin(ps), ca = Math.cos(al), sa = Math.sin(al);
  const x = c * ROMAN_UP[0] + s * (ca * ROMAN_E1[0] + sa * ROMAN_E2[0]), y = c * ROMAN_UP[1] + s * (ca * ROMAN_E1[1] + sa * ROMAN_E2[1]), z = c * ROMAN_UP[2] + s * (ca * ROMAN_E1[2] + sa * ROMAN_E2[2]);
  return [2 * ROMAN_SCALE * y * z, 2 * ROMAN_SCALE * x * z, 2 * ROMAN_SCALE * x * y];
}
function roman() {
  return [{ name: 'half sphere', f: romanAt, u: [0, TAU], v: [0, Math.PI / 2], n: [168, 56], wrapU: true, pole0: true, across1: true }];
}
/** Its three lines, exactly: along each axis, from one pinch point to the other. */
const romanSeams = () => [0, 1, 2].map((k) => ({ closed: false, points: [-1, -0.5, 0, 0.5, 1].map((t) => { const p = [0, 0, 0]; p[k] = t * ROMAN_SCALE; return p; }) }));

// ---------------------------------------------------------------------------------------------------------------
// The seven surfaces of "The Symmetries of Things", pp. 104-106, as his page Classification of Surfaces draws them
// (its examples/surfaces.js: the same numbers, so that the two pages show the same paper).

// Disc.
const diskAt = (th, r) => [r * Math.cos(th), r * Math.sin(th), 0];
function disk() { return [{ name: 'disc', f: diskAt, u: [0, TAU], v: [0, 1], n: [96, 10], wrapU: true, pole0: true }]; }

// Annulus, as the book draws it: a short wide band, like a ring for a finger.
const BAND_R = 1, BAND_W = 0.3;
function annulus() { return [{ name: 'band', f: (u, w) => [BAND_R * Math.cos(u), BAND_R * Math.sin(u), w], u: [0, TAU], v: [-BAND_W, BAND_W], n: [120, 8], wrapU: true }]; }

// Möbius band: the same ring as the annulus, with a half twist on its left. Going once round turns the band's cross
// direction over, so f(u + 2 pi, w) = f(u, -w): the chart closes on itself reversed, and its two ends are its seam.
const TWIST_FROM = 95 * DEG, TWIST_SPAN = 170 * DEG, BAND_FROM = -112.5 * DEG;
function mobius() {
  const f = (u, w) => {
    const x = u - TWIST_FROM, k = Math.floor(x / TAU), th = Math.PI / 2 + Math.PI * (k + smoother((x - k * TAU) / TWIST_SPAN));
    const d = BAND_R + w * Math.cos(th);
    return [d * Math.cos(u), d * Math.sin(u), w * Math.sin(th)];
  };
  return [{ name: 'band', f, u: [BAND_FROM, BAND_FROM + TAU], v: [-BAND_W, BAND_W], n: [160, 8] }];
}

// Klein bottle, the classic one (Felix Klein, Über Riemanns Theorie der algebraischen Funktionen und ihrer Integrale, 1882):
// a tube of circles. Station k says where a circle's centre is (x, z in the plane of the picture) and its radius; a cubic
// B-spline goes by the stations, and rounds what they say. Up the belly (0-3), over the shoulder into the neck (4-6), round
// (7-9), in through the side (10-12), down the middle (13-15), and round the lip (16-17) back to station 0, where the tube
// arrives from the inside: its circles have turned by half a turn on the way, so f(t + n, v) = f(t, pi - v).
// (Until Mon 28 Dec 2026 a spline ran through fourteen stations: the shoulder had a dent, and the loop of the neck a corner.)
const KLEIN = [
  [0, -0.02, 0.62], [0, 0.3, 0.72], [0, 0.68, 0.72], [0, 1.08, 0.56], [0, 1.45, 0.36], [0.05, 1.82, 0.23], [0.22, 2.16, 0.19], [0.55, 2.34, 0.185], [0.9, 2.2, 0.185],
  [1.08, 1.85, 0.185], [1.04, 1.45, 0.185], [0.82, 1.1, 0.185], [0.5, 0.86, 0.19], [0.22, 0.62, 0.2], [0.06, 0.34, 0.225], [0, 0.08, 0.28], [0, -0.14, 0.38], [0, -0.2, 0.52],
];
function kleinChart() {
  const n = KLEIN.length, st = (k) => KLEIN[mod(k, n)];
  // the direction each circle faces, as an angle in the picture plane: along the centre line, except on the lip,
  // where the centre only dips and comes back while the circle keeps facing down and grows
  const dir = [];
  for (let k = 0; k < n; k++) {
    let a = k >= 15 ? -Math.PI / 2 : Math.atan2(st(k + 1)[1] - st(k - 1)[1], st(k + 1)[0] - st(k - 1)[0]);
    if (k > 0) while (a - dir[k - 1] > Math.PI) a -= TAU;
    if (k > 0) while (a - dir[k - 1] < -Math.PI) a += TAU;
    dir.push(a);
  }
  const ang = (k) => dir[mod(k, n)] - Math.PI * Math.floor(k / n);        // half a turn less per lap
  const spline = (p0, p1, p2, p3, u) => { const v = 1 - u; return (v * v * v * p0 + (3 * u * u * u - 6 * u * u + 4) * p1 + (3 * v * v * v - 6 * v * v + 4) * p2 + u * u * u * p3) / 6; };
  const f = (t, v) => {
    const k = Math.floor(t), u = t - k, a = st(k - 1), b = st(k), c = st(k + 1), d = st(k + 2);
    const x = spline(a[0], b[0], c[0], d[0], u), z = spline(a[1], b[1], c[1], d[1], u), rad = spline(a[2], b[2], c[2], d[2], u), al = spline(ang(k - 1), ang(k), ang(k + 1), ang(k + 2), u);
    const p = rad * Math.cos(v), q = rad * Math.sin(v);                    // the circle: p along its in-plane normal, q toward the eye
    return [x + p * Math.sin(al), -q, z - p * Math.cos(al)];
  };
  return { f, n };
}
function klein() {
  const { f, n } = kleinChart();
  return [{ name: 'tube', f, u: [0, n], v: [0, TAU], n: [n * 10, 48], wrapV: true, turnU: true }];
}

// "This strange-looking surface" (p. 106): an oval with two holes side by side, and a half twist in the strip of
// paper between them. Laid flat it would be an oval with two round holes; the twist joins their rims into one
// figure-eight. Charts: the oval round both holes (six pieces, cut straight across the strip's two ends), the strip.
const OVAL = [1.3, 0.97], LOBE = { c: 0.47, p: 0.33, q: 0.42, cut: 55 * DEG }, OVAL_BETA = 21 * DEG, PER_PIECE = 16;
function punched() {
  const { c, p, q, cut } = LOBE, xc = c - p * Math.cos(cut), yc = q * Math.sin(cut);
  const right = (ph) => [c + p * Math.cos(ph), q * Math.sin(ph), 0], left = (ph) => [-c + p * Math.cos(ph), q * Math.sin(ph), 0];
  const along = (g, from, to) => (u) => g(from + (to - from) * u), line = (P, Q) => (u) => mix(P, Q, u);
  const inner = [
    along(right, 0, Math.PI - cut), line([xc, yc, 0], [-xc, yc, 0]), along(left, cut, Math.PI),
    along(left, Math.PI, TAU - cut), line([-xc, -yc, 0], [xc, -yc, 0]), along(right, Math.PI + cut, TAU),
  ];
  const outerAt = [0, 90 * DEG - OVAL_BETA, 90 * DEG + OVAL_BETA, Math.PI, 270 * DEG - OVAL_BETA, 270 * DEG + OVAL_BETA, TAU];
  const oval = (b, t) => {
    const bb = mod(b, 6), k = Math.min(5, Math.floor(bb)), u = bb - k, th = outerAt[k] + (outerAt[k + 1] - outerAt[k]) * u;
    return mix(inner[k](u), [OVAL[0] * Math.cos(th), OVAL[1] * Math.sin(th), 0], t);
  };
  const strip = (w, s) => {
    const y = (2 * s - 1) * yc, half = c - p * Math.sqrt(Math.max(0, 1 - (y * y) / (q * q))), th = Math.PI * smoother(s);
    return [w * half * Math.cos(th), y, w * half * Math.sin(th)];
  };
  return [
    { name: 'oval', f: oval, u: [0, 6], v: [0, 1], n: [6 * PER_PIECE, 8], wrapU: true },
    { name: 'strip', f: strip, u: [-1, 1], v: [0, 1], n: [PER_PIECE, 28] },
  ];
}

// "The following strange surface" (p. 104): a round sheet with three holes, and a half twist in each of the three
// strips of paper between neighbouring holes, all three twisted the same way. A hole is an oval bent round the
// centre: at the angle spread * sin(tau) from its axis, at the distance mid + deep * cos(tau). Charts: the outside
// (six pieces: across a strip's outer end, round the outside of a hole, ...), the middle (six slices: a strip's inner
// end, the inside of a hole, ...), and the three strips.
const HOLES = { mid: 0.5, deep: 0.25, spread: 46 * DEG, inner: 140 * DEG }, STRIP_AT = [30 * DEG, 150 * DEG, 270 * DEG];
// A strip's outer end is cut where its two sides (the rims of the two holes beside it) are farthest out along the
// strip, plus a hair: any further round the holes and the strip's chart would fold back over itself.
HOLES.outer = (() => {
  const out = (tau) => (HOLES.mid + HOLES.deep * Math.cos(tau)) * Math.cos(60 * DEG - HOLES.spread * Math.sin(tau));
  let best = 90 * DEG;
  for (let tau = 90 * DEG; tau > 0; tau -= 0.05 * DEG) if (out(tau) > out(best)) best = tau;
  return best + 3 * DEG;
})();
function strange() {
  const H = HOLES, polar = (r, a) => [r * Math.cos(a), r * Math.sin(a), 0];
  const hole = (axis, tau) => polar(H.mid + H.deep * Math.cos(tau), axis + H.spread * Math.sin(tau));
  // one strip end as [across the strip (u = 0 .. 1, a straight cut), round the next hole (u = 0 .. 1)]
  const pieces = (tau, outside) => STRIP_AT.flatMap((at) => {
    const A = hole(at - 60 * DEG, tau), B = hole(at + 60 * DEG, -tau);
    return [(u) => mix(A, B, u), outside ? (u) => hole(at + 60 * DEG, -tau + 2 * tau * u) : (u) => hole(at + 60 * DEG, TAU - tau - (TAU - 2 * tau) * u)];
  });
  const rimOut = pieces(H.outer, true), rimIn = pieces(H.inner, false);
  const piece = (rim, b) => { const bb = mod(b, 6), k = Math.min(5, Math.floor(bb)); return rim[k](bb - k); };
  const outside = (b, t) => { const p = piece(rimOut, b), a = Math.atan2(p[1], p[0]); return mix(p, [Math.cos(a), Math.sin(a), 0], t); };
  const middle = (b, t) => { const p = piece(rimIn, b); return [p[0] * t, p[1] * t, 0]; };
  const strip = (at) => (s, w) => {
    const tau = H.inner + (H.outer - H.inner) * s, rho = H.mid + H.deep * Math.cos(tau), off = 60 * DEG - H.spread * Math.sin(tau);
    const r = rho * Math.cos(off), h = w * rho * Math.sin(off), th = Math.PI * smoother(s), c = Math.cos(at), sn = Math.sin(at);
    return [r * c - h * Math.cos(th) * sn, r * sn + h * Math.cos(th) * c, h * Math.sin(th)];
  };
  return [
    { name: 'outside', f: outside, u: [0, 6], v: [0, 1], n: [6 * PER_PIECE, 6], wrapU: true },
    { name: 'middle', f: middle, u: [0, 6], v: [0, 1], n: [6 * PER_PIECE, 6], wrapU: true, pole0: true },
    ...STRIP_AT.map((at, m) => ({ name: 'strip ' + (m + 1), f: strip(at), u: [0, 1], v: [-1, 1], n: [28, PER_PIECE] })),
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// Additional immersions & historical surface models.

// Classic pinched cross-cap of RP^2: two Whitney-umbrella pinches joined by one red seam, tilted off-axis so the crease sits cleanly across pixels.
const CROSSCAP_C = Math.cos(0.35), CROSSCAP_S = Math.sin(0.35);
const crosscapRot = ([x, y, z]) => [x * CROSSCAP_C + z * CROSSCAP_S, y, -x * CROSSCAP_S + z * CROSSCAP_C];
function crosscap() {
  const f = (u, v) => crosscapRot([0.75 * Math.cos(u) * Math.sin(2 * v), 0.75 * Math.sin(u) * Math.sin(2 * v), Math.cos(v) ** 2 - Math.cos(u) ** 2 * Math.sin(v) ** 2]);
  return [{ name: 'half sphere', f, u: [0, TAU], v: [0, Math.PI / 2], n: [120, 48], wrapU: true, pole0: true, across1: true }];
}
const crosscapSeams = () => [{ closed: false, points: [0, 0.25, 0.5, 0.75, 1].map((t) => crosscapRot([0, 0, -t])) }];

// Figure-8 Klein bottle immersion: a figure-eight loop swept round a circle of radius 2 with a half twist, crossing itself along that circle.
const FIG8_R = 2.0;
function fig8() {
  const f = (u, w) => {
    const v = w - Math.PI / 2, c = Math.cos(u / 2), s = Math.sin(u / 2);
    const rad = FIG8_R + c * Math.sin(v) - s * Math.sin(2 * v);
    return [rad * Math.cos(u), rad * Math.sin(u), s * Math.sin(v) + c * Math.sin(2 * v)];
  };
  return [{ name: 'figure-8', f, u: [0, TAU], v: [0, TAU], n: [160, 64], wrapV: true, turnU: true }];
}
const fig8Seams = () => [{ closed: true, points: Array.from({ length: 120 }, (_, i) => { const a = (TAU * i) / 120; return [FIG8_R * Math.cos(a), FIG8_R * Math.sin(a), 0]; }) }];

// Trefoil-knotted torus (as on the historical-surfaces page).
function knotted() {
  const f = (u, v) => {
    const c = [Math.sin(u) + 2 * Math.sin(2 * u), Math.cos(u) - 2 * Math.cos(2 * u), -Math.sin(3 * u)];
    const t = norm([Math.cos(u) + 4 * Math.cos(2 * u), -Math.sin(u) + 4 * Math.sin(2 * u), -3 * Math.cos(3 * u)]);
    const s = norm(cross(t, [0, 0, 1])), up = cross(s, t), r = 0.62, cv = r * Math.cos(v), sv = r * Math.sin(v);
    return [c[0] + s[0] * cv + up[0] * sv, c[1] + s[1] * cv + up[1] * sv, c[2] + s[2] * cv + up[2] * sv];
  };
  return [{ name: 'knotted', f, u: [0, TAU], v: [0, TAU], n: [240, 48], wrapU: true, wrapV: true }];
}

// Clifford's torus: the flat torus |z| = |w| of the 3-sphere (William Kingdon Clifford, 1873), turned there by a and seen in space from
// a pole: one of Dupin's cyclides. Twelve circles run each way, as far apart as they are in the 3-sphere: a square net on a flat sheet.
// The view from the pole keeps the angles and not the lengths, so they are squares of every size here, which is what one sees of its
// being flat. (Without them it is an egg with a dent, as it stood until Mon 28 Dec 2026.)
const CLIFFORD = 0.22, C_C = Math.cos(CLIFFORD), C_S = Math.sin(CLIFFORD);
function cliffordAt(u, v) {
  const s = Math.SQRT1_2, q1 = s * Math.cos(u), q4 = s * Math.sin(v), d = 1 - (q1 * C_S + q4 * C_C);
  return [(q1 * C_C - q4 * C_S) / d, (s * Math.sin(u)) / d, (s * Math.cos(v)) / d];
}
// (on the side that the pole is near a step is up to five times as long: the chart's rows and columns lie closer there)
const nearU = (p) => p - 0.25 * Math.sin(p), nearV = (q) => q + 0.5 * Math.cos(q);
function clifford() { return [{ name: 'clifford', f: (p, q) => cliffordAt(nearU(p), nearV(q)), u: [0, TAU], v: [0, TAU], n: [132, 108], wrapU: true, wrapV: true }]; }
function cliffordNet() {
  const on = (at) => ({ closed: true, points: Array.from({ length: 200 }, (_, j) => at((TAU * j) / 200)) });
  return Array.from({ length: 12 }, (_, i) => (TAU * i) / 12).flatMap((x) => [on((y) => cliffordAt(x, nearV(y))), on((y) => cliffordAt(nearU(y), x))]);
}

// Halpern–Weaver Sudanese Möbius band in S^3 stereographically projected to R^3, with a circular boundary edge.
function sudanese() {
  const S = Math.SQRT1_2;
  const f = (u, v) => {
    const x1 = Math.sin(v) * Math.cos(u), x2 = Math.sin(v) * Math.sin(u);
    const x3 = Math.cos(v) * Math.cos(u / 2), x4 = Math.cos(v) * Math.sin(u / 2);
    const d = 1 - (-S * x1 + S * x3);
    return [(S * x1 + S * x3) / d, x2 / d, x4 / d];
  };
  return [{ name: 'band', f, u: [0, TAU], v: [0, Math.PI], n: [140, 48] }];
}

// ---------------------------------------------------------------------------------------------------------------

/** The drawings, by id. (front: -1 where chart 0 runs counter-clockwise and then outward, so that du x dv points down:
 *  the flat sheets show the figure's outside on top.) */
export const SHAPES = {
  boy: { id: 'boy', closed: true, sides: 1, charts: boy, front: 1, eye: { az: 90, el: -50 } },
  roman: { id: 'roman', closed: true, sides: 1, charts: roman, front: 1, eye: { az: -30, el: 28 }, seams: romanSeams },
  crosscap: { id: 'crosscap', closed: true, sides: 1, charts: crosscap, front: 1, eye: { az: 14, el: -18 }, seams: crosscapSeams },
  bottle: { id: 'bottle', closed: true, sides: 1, charts: klein, front: 1, eye: { az: 30, el: 12 } },
  fig8: { id: 'fig8', closed: true, sides: 1, charts: fig8, front: 1, eye: { az: 25, el: 34 }, seams: fig8Seams },
  torus: TORUS,
  knotted: { id: 'knotted', closed: true, sides: 2, charts: knotted, front: 1, eye: { az: -20, el: 48 }, seams: NO_SEAMS },
  clifford: { id: 'clifford', closed: true, sides: 2, charts: clifford, front: 1, eye: { az: -20, el: 55 }, seams: NO_SEAMS, lines: cliffordNet },
  sudanese: { id: 'sudanese', closed: false, sides: 1, charts: sudanese, front: 1, eye: { az: -35, el: 28 } },
  disk: { id: 'disk', closed: false, sides: 2, charts: disk, front: -1, eye: { az: -14, el: 52 } },
  annulus: { id: 'annulus', closed: false, sides: 2, charts: annulus, front: 1, eye: { az: -16, el: 30 } },
  mobius: { id: 'mobius', closed: false, sides: 1, charts: mobius, front: 1, eye: { az: -50, el: 35 } },
  eight: { id: 'eight', closed: false, sides: 1, charts: punched, front: -1, eye: { az: -8, el: 58 }, fair: 14 },
  strange: { id: 'strange', closed: false, sides: 2, charts: strange, front: -1, eye: { az: -10, el: 58 }, fair: 14 },
  ...BALLS,      // spheres with curved skins
  ...SOLIDS,     // solids, each with the turns and mirrors of one group
  ...POLYHEDRA,  // stars and tunnels with flat faces, and the regular solids
  ...TORI,       // famous tori
  ...EVERYDAY,   // mugs, pretzels and trousers
  ...PAPER,      // folded from flat paper, and balls with seams
  ...ONE_SIDED,  // sheets with one side
  ...ENDS,       // minimal surfaces and horns that run on for ever
  ...TUNNELS,    // the same with tunnels
  ...PERIODIC,   // three that fill space
};
