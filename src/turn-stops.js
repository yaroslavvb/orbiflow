// turn-stops.js — where a turn of the picture about its middle comes to rest: as the pattern stands upright there.
//
// His notes: Sat 19 Dec 2026, 12:59, "If I do shift-drag, it should rotate the circle, and it should snap to points of interest. So if there are
// points of symmetry, it should automatically snap to them"; Tue 22 Dec, 17:24, "snap to prominent points of interest." Until Sun 27 Dec the
// stops stood at fixed angles from where the hand began, which mean nothing to the pattern.
//
// A pattern stands upright by what is in sight round the middle: a mirror that is upright or level on the screen (squareOf); a row, the line through
// two neighbouring points of symmetry, cusps or funnels; another line of the group's, a glide's, a funnel's cuff; or a single point or cusp, straight
// above the middle, below it or beside it. In the plane, where a line goes the same way everywhere and nothing shows the middle, it is the lines and
// the rows alone. In the half-plane, which has one place above all others, its infinity at the top, a cusp there says it before the rest (atTop).
//
//   uprightTurns(kind, sc, at, x, y, seen)   the turns of the picture, from how it stands now, that bring it there: [{ by, of }]
//   figureTurns(leans)                       and those of a figure in space (gl3.js) and of the patch of Zip it up (zipview-hand.js)
//   ringTurns(sc, kappa)                     the same for a frieze that is bent into a ring, and tubeTurns(sc, rn) for a tube whose band is (ring-chart.js)
//   onTheBall(sc, c, S, R)                   the scene of a flat surface as Riemann's sphere has it, for the first of these
//   signOf(pic, of, a)                       where what stands upright is in the picture, to be shown (turn-sign.js)

import { apply, footOn, mcross, mdot, toOrigin, turnAbout } from './hyp.js';
import { alongRing, besideWaist } from './ring-chart.js';
import { cross3, dot3, squareTo, unit3 } from './tc-group.js';
import { clamp, rodrigues, smoothstep, wrapTurn } from './gl-math.js';

const TAU = 2 * Math.PI, QUARTER = Math.PI / 2;
/** No two stops are nearer to one another, radians: a turn has 24 at the most, and a hand can tell one from the next. */
export const STOPS_APART = TAU / 24;
/**
 * How loudly a thing at the middle says how the pattern stands: a mirror, a row, another line or a point, for it takes the middle, which has no mark, to see how a point stands; and what is said less loudly than this part of the loudest is not heard.
 * STANDS: to the right of the middle, above it, to the left and below, of which straight above is said the loudest; LIES: a line, upright more loudly than level, and either way round alike. Of two points as far from the middle, one of which comes to stand above it as the other is about to stand beside
 * it, neither would be heard else (ofEquals); and of the many mirrors across a ring the one at its head is named.
 */
const MIRROR = 1, ROW = 0.8, LINE = 0.6, POINT = 0.55, STANDS = [0.95, 1, 0.94, 0.99], LIES = [1, 0.95], HEARD = 0.5;
/** One begins to see which way a point lies from the middle at so many px from it, and sees it well at so many: the middle has no mark. */
const LEAST_PX = 20, CLEAR_PX = 100;
/** A row whose two points are so many px apart is seen half as well as a long one. */
const SHORT_PX = 40;
/** By chords so many px long to either side of the middle it is told which lines stand upright on the screen, where they are no shorter than this, of the model's own units: a shorter one is as good as in the plane. */
const CHORD_PX = 40, LEAST_CHORD = 1e-4;
/** So many points about the middle are asked for the rows; and where 8 px are less than this of the model's own units, its numbers no longer say which way a thing lies. */
const ROWS_OF = 12, LEAST_STEP = 1e-12;
/** Two things ask for one turn where theirs part by no more, radians; and are as loud as one another where that parts by no more than this share. */
const SAME = 0.004, AS_LOUD = 1e-6;

/**
 * The three geometries: the motion that brings the place c to the middle of the model's own frame, and what that makes of a line's unit normal; how far from there a place is, and a line; the place of a line that is nearest to c (on Riemann's sphere a line of the plane
 * is a circle, whose plane passes `n[3]` beside the ball's middle); the line through two places, by a normal, and how long that is; whether p lies between a and b, for it sees them more than a right angle apart: then it is less than 0; the turn
 * of the picture by `a` about c; and the place on a line that is s along it from the one nearest to c.
 */
const GEOMETRY = {
  H: { bring: toOrigin, line: apply, far: (q) => Math.asinh(Math.hypot(q[0], q[1])), off: (n) => Math.asinh(Math.abs(n[2])), foot: footOn, cross: mcross, long: (n) => Math.sqrt(Math.max(0, mdot(n, n))), lies: (p, a, b) => mdot(a, b) + mdot(a, p) * mdot(b, p),
    turn: turnAbout, along: (c, n) => { const f = footOn(c, n), t = mcross(f, n); return (s) => f.map((v, i) => Math.cosh(s) * v + Math.sinh(s) * t[i]); } },
  E: { bring: (c) => [1, 0, -c[0], 0, 1, -c[1], 0, 0, 1], line: (T, n) => [n[0], n[1], n[2] - n[0] * T[2] - n[1] * T[5]], far: (q) => Math.hypot(q[0], q[1]), off: (n) => Math.abs(n[2]), foot: (c, n) => { const h = n[0] * c[0] + n[1] * c[1] + n[2]; return [c[0] - h * n[0], c[1] - h * n[1], 1]; }, cross: cross3, long: (n) => Math.hypot(n[0], n[1]), lies: (p, a, b) => (a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1]),
    turn: ([x, y], a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, x - c * x + s * y, s, c, y - s * x - c * y, 0, 0, 1]; }, along: (c, n) => { const f = GEOMETRY.E.foot(c, n); return (s) => [f[0] - s * n[1], f[1] + s * n[0], 1]; } },
  S: { bring: (c) => { const u = squareTo(c); return [...u, ...cross3(c, u), ...c]; }, line: (T, n) => [...apply(T, n), n[3] || 0], far: (q) => Math.acos(clamp(q[2], -1, 1)), off: (n) => Math.abs(Math.asin(clamp(n[2], -1, 1)) - Math.asin(n[3])), foot: (c, n) => { const k = dot3(c, n), h = n[3] || 0, u = unit3(c.map((v, i) => v - k * n[i])); return u.map((v, i) => Math.sqrt(1 - h * h) * v + h * n[i]); }, cross: cross3, long: (n) => Math.hypot(n[0], n[1], n[2]), lies: (p, a, b) => dot3(a, b) - dot3(a, p) * dot3(b, p),
    turn: (c, a) => rodrigues(a * c[0], a * c[1], a * c[2]), along: (c, n) => { const h = n[3] || 0, u = GEOMETRY.S.foot(c, n).map((v, i) => v - h * n[i]), w = cross3(n, u), r = Math.sqrt(1 - h * h); return (s) => u.map((v, i) => h * n[i] + Math.cos(s / r) * v + Math.sin(s / r) * w[i]); } },
};
/** Which way a place of that frame lies from its middle, or a line's normal goes. */
const bearing = (q) => Math.atan2(q[1], q[0]);

/** The points of symmetry of a scene (pattern.js, scene): its cone points and its mirrors' corners. (A flat scene also has the places of a handle, which are none; and 2222's say no order) */
const pointsOf = (kind, sc) => (kind === 'H' ? [...sc.cones.filter((c) => !c.port), ...(sc.corners || []).filter((c) => !c.ideal)] : sc.cones.filter((c) => (sc.key === undefined ? 2 : c.order) >= 2)).map((c) => c.p);
/** Its lines, each by a normal, and how loud it is: [n, w]. */
function linesOf(kind, sc) {
  const { cross } = GEOMETRY[kind], { lines = [], mirrors = [], glides = [], funnels = [] } = sc, segs = kind === 'S' ? [] : sc.segs || [];
  const by = ({ n, p, t }) => n || cross(p, [p[0] + t[0], p[1] + t[1], 1]);
  return [
    ...[...mirrors, ...lines.filter((l) => l.mirror)].map((l) => [by(l), MIRROR]), ...segs.map(([a, b]) => [cross(a, b), MIRROR]),
    ...[...glides, ...funnels, ...lines.filter((l) => l.cross || l.trans)].map((l) => [by(l), LINE]),
  ];
}
/**
 * The rows: the lines through two of these, [{ d, of }], that no third one lies between: [n, w, how far the farther one is, the two]. A point does that sees the two of them more than a right angle apart. (So the long side of a triangle of the
 * points 2, 4 and 6 is a row as well as the two others, and a mirror that 642 has lost in every row.) A cusp does it, and a funnel, by the same law of Pythagoras, of their horocycles and of their cuffs' normals.
 */
function rowsOf(kind, all) {
  const { cross, long, lies } = GEOMETRY[kind], rows = [], at = all.map(({ of }) => of.p || of.X || of.n), points = !!all[0]?.of.p;
  const between = points ? (v, a, b) => lies(v, a, b) < -1e-9 * (1 + v[2] * v[2]) * (1 + Math.abs(a[2] * b[2])) : (v, a, b) => mdot(a, b) + mdot(b, b) - mdot(v, a) - mdot(v, b) < -1e-9 * (1 + Math.abs(mdot(a, b)));
  all.forEach((one, i) => all.slice(0, i).forEach((two, j) => {
    const n = cross(at[i], at[j]);
    if (long(n) > 1e-6 && !at.some((v, k) => k !== i && k !== j && between(v, at[i], at[j]))) rows.push([n, ROW, Math.max(one.d, two.d), [one.of, two.of]]);
  }));
  return rows;
}

/** Are two turns far enough from one another? */
const apart = (a, b) => Math.abs(wrapTurn(a.by - b.by)) > STOPS_APART - SAME;
/**
 * Which of the turns that things as loud as one another ask for are stops: all of them, or none, so that what is alike all round, as about a point of an order, stays so. Where they come evenly round and are too many, as about a point of the order 30, every so many of
 * them, the one nearest to how the picture stands now among them.
 */
function ofEquals(set) {
  if (set.every((a, i) => set.every((b, k) => k >= i || apart(a, b)))) return set;
  const many = set.length, all = [...set].sort((a, b) => a.by - b.by), first = all.reduce((k, { by }, i) => (Math.abs(by) < Math.abs(all[k].by) ? i : k), 0);
  if (!all.every(({ by }, i) => Math.abs(wrapTurn(all[(i + 1) % many].by - by - TAU / many)) < SAME)) return [];
  let every = 2; while (many % every || (TAU * every) / many < STOPS_APART - SAME) every++;
  return all.filter((_, i) => (i - first) % every === 0);
}
/** What asks for a turn, [{ by, w, of }], and which of the turns are the stops: the loudest first, each far enough from those that are louder. */
function stopsOf(asks) {
  if (!asks.length) return [];
  const turns = [], loudest = Math.max(...asks.map(({ w }) => w));
  for (const ask of asks.filter(({ w }) => w >= HEARD * loudest).sort((a, b) => b.w - a.w)) if (!turns.some((t) => Math.abs(wrapTurn(t.by - ask.by)) < SAME)) turns.push(ask);
  const stops = [];
  for (let i = 0, j; i < turns.length; i = j) {
    for (j = i + 1; j < turns.length && turns[j].w > turns[i].w * (1 - AS_LOUD); j++);
    stops.push(...ofEquals(turns.slice(i, j).filter((t) => stops.every((s) => apart(s, t)))));
  }
  return stops.map(({ by, of }) => ({ by, of }));
}
/** The four turns at which a thing of the bearing a stands straight above the middle, below it or beside it, and how loud each is. */
const fourOf = (a, w, { right, up }, of) => [0, 1, 2, 3].map((k) => ({ by: wrapTurn((k & 1 ? up : right) + (k & 2 ? Math.PI : 0) - a), w: w * STANDS[k], of }));
/** The four at which a line of that normal is upright on the screen or level there, by what tells such lines (squareOf): it goes through that place, or square to that line, one way round or the other. (`z`: its normal's third number, by the length of the other two) */
const fourOfLine = ({ a, z, of }, w, { square }) => square.flatMap((v, i) => [1, -1].map((s) => ({ by: wrapTurn(bearing(v) - a + s * Math.acos(clamp((z * v[2]) / Math.hypot(v[0], v[1]), -1, 1))), w: w * LIES[i], of })));
/**
 * And in the half-plane, for what is no line: a point above the middle or below it, for one that is beside it lies lower there; and a cusp at the top, from which on all lines that go to it are straight and upright. It says so as loudly as a row, and the one that is at
 * the top as the hand comes down as loudly as anything does: so this chart opens, and so every slide leaves it. (Until Sun 27 Dec 2026 a line was told by its normal at the middle. The mirrors leaned then where the picture came to rest, by 27 degrees half a unit from
 * the middle, and of thirty pictures that had been slid it could be turned back to its cusp at the top in ten.)
 */
const atTop = {
  point: ({ a, of }, w, screen) => fourOf(a, w, screen, of).filter((_, k) => k & 1),
  cusp: ({ a, of }, near, { up }) => [[up - a, ROW], [up - a + Math.PI, POINT]].map(([by, w]) => ({ by: wrapTurn(by), w: w * near, of })),
};

/**
 * Which lines stand upright on the screen about (x, y), and which level, as two vectors of the middle's own frame: a line does whose normal is square to that vector. They are what two such lines beside one another have in common: a place, where all of them meet, at the top of
 * the half-plane or out beyond a disc's rim; or a line that all of them are square to. A line is laid from one place to another that is straight above it on the screen, as far below the middle as that is above: so where a chart bends a line, it is upright as it passes the middle.
 * Where the chart's own middle is that of the turn the vectors lie level, and this says no more than the normal's bearing does. But a picture that was brought nearer about another place is turned about the middle of the pane, and there Klein's disc and the plane's disc had mirrors come
 * to rest that leaned by ten to forty degrees.
 */
function squareOf(kind, at, T, x, y, { right, up }) {
  const flat = [up, right].map((a) => [Math.cos(a), Math.sin(a), 0]);
  // (a ball is turned about its own middle, and Riemann's has circles for lines)
  if (kind === 'S') return flat;
  const { cross } = GEOMETRY[kind], S = CHORD_PX, place = (dx, dy) => { const p = at(x + dx, y + dy); return p && apply(T, p); }, chord = (a, b) => { const [p, q] = [place(...a), place(...b)]; return p && q && Math.hypot(p[0] - q[0], p[1] - q[1]) > LEAST_CHORD ? cross(p, q) : null; };
  return [[[[0, S], [0, -S]], [[S, S], [S, -S]]], [[[-S, 0], [S, 0]], [[-S, -S], [S, -S]]]].map(([one, two], i) => {
    const [n, m] = [chord(...one), chord(...two)], v = n && m && cross(n, m);
    // (square by the plane's own measure, in which the third number counts the other way)
    return v && Math.hypot(v[0], v[1]) > 0 ? (kind === 'E' ? [v[0], v[1], -v[2]] : v) : flat[i];
  });
}

/** How the picture lies about (x, y) of the pane: { c, T, px, screen }, the place c that stands there, the motion that brings it to the middle of the model's own frame, how much of the model's length a px has there, and which way the pane's right and up go in that frame, with what tells its upright and level lines (squareOf).
 *  null: no place stands there, or its numbers no longer tell one px from the next. */
function lyingAt(kind, at, x, y) {
  const { bring, far } = GEOMETRY[kind], c = at(x, y), S = 8, sides = [[S, 0], [-S, 0], [0, -S], [0, S]].map(([dx, dy]) => at(x + dx, y + dy));
  if (!c || !sides.every(Boolean)) return null;
  const T = bring(c), [r, l, t, b] = sides.map((p) => apply(T, p)), step = far(r), way = (p, q) => Math.atan2(p[1] - q[1], p[0] - q[0]), screen = { right: way(r, l), up: way(t, b) };
  return step > LEAST_STEP ? { c, T, px: step / S, screen: { ...screen, square: squareOf(kind, at, T, x, y, screen) } } : null;
}
/** What the scene has about its middle, each { a, d, of }, its bearing there and how far it is: { points, ideal, lines }, the nearest points and cusps first; a line has also how loud it is, w. */
function thingsAbout(kind, sc, { T, px }) {
  const { bring, line, far, off, long } = GEOMETRY[kind], nearer = (a, b) => a.d - b.d;
  const points = pointsOf(kind, sc).map((p) => { const q = apply(T, p); return { a: bearing(q), d: far(q), of: { p } }; }).filter(({ d }) => !(kind === 'S' && d > QUARTER)).sort(nearer);
  // (a point at infinity is as far as its horocycle, and a funnel as its cuff)
  const ideal = [...(sc.ideal || []), ...(sc.tips || [])].map(({ X }) => { const q = apply(T, X); return { a: bearing(q), d: Math.max(0, Math.log(q[2])), of: { X } }; }).sort(nearer);
  const cuffs = (sc.funnels || []).map(({ n }) => ({ d: off(line(T, n)), of: { n } })).sort(nearer);
  // (Riemann's sphere brings the plane's rows, which are none of the ball's own: onTheBall)
  const rows = sc.lined?.map(([n, two]) => [n, ROW, Math.max(...two.map(({ p }) => far(apply(T, p)))), two]) ?? [points, ideal, cuffs].flatMap((all) => rowsOf(kind, all.slice(0, ROWS_OF)));
  const seenBy = ([a, b]) => { const l = a.p ? far(apply(bring(a.p), b.p)) / px : 0; return a.p ? l / (l + SHORT_PX) : 1; };
  const lines = [...linesOf(kind, sc), ...rows].map(([m, loud, d, ends]) => {
    const size = long(m), n = m.map((v) => v / size), q = line(T, n), w = ends ? loud * seenBy(ends) : loud;
    // (a line of the ball that goes round the middle like an equator goes no way there. A row is as far as the farther of its two for the most part, and a third of it as its place that is nearest to the middle)
    return size > 1e-9 && Math.hypot(q[0], q[1]) > 1e-6 && { a: bearing(q), d: ends ? (2 * d + off(q)) / 3 : off(q), w, z: q[2] / Math.hypot(q[0], q[1]), of: ends ? { ends } : { n } };
  }).filter(Boolean);
  return { points, ideal, lines };
}
/** The places by which a thing is told to be in sight: a point's own, those of a row's two, and the one of a line that is nearest to the middle c; none of a cusp and a funnel, which are far out by what they are. */
const placesOf = (kind, of, c) => (of.p ? [of.p] : of.n ? [GEOMETRY[kind].foot(c, of.n)] : of.ends?.[0].p ? of.ends.map(({ p }) => p) : []);

/**
 *   kind       the geometry in which the picture turns: 'H', 'E' or 'S'
 *   sc         the scene round its middle (place-target.js, sceneNear); of a ball with one axis, and of Riemann's sphere, its `pole` too, a place that all of the picture goes by; and of a rosette with no mirror how far it is
 *              `turned` since it opened: it stands upright as it did then, and at every turn of its own;  isHalfPlane: it is seen in the half-plane
 *   at(x, y)   the place of the model that stands at a place of the pane, null where none does;  x, y: the picture's middle, px
 *   seen(p)    is that place of the model in sight?  Only what is, as it stands upright, asks for a turn; without it all of it does
 * → [{ by, of }]: the turns, radians, anticlockwise on the screen, from a half turn back to a half turn on; and what stands upright then: `p`, a point; `X`, one at infinity; `n`, a line, by its normal; or `ends`, a row, by the two of
 * them that it goes through. None where there is nothing in sight.
 */
export function uprightTurns(kind, sc, at, x, y, seen = null) {
  const lies = lyingAt(kind, at, x, y);
  if (!lies) return [];
  const { points, ideal, lines } = thingsAbout(kind, sc, lies), { c, T, px, screen } = lies, least = LEAST_PX * px, clear = (d) => smoothstep(least, CLEAR_PX * px, d);
  // (how large the pattern is there: how far the four nearest points are, by their mean, but for one that stands in the middle itself; or, with none, the nearest cusps, or the nearest line beside that)
  const beside = points.filter(({ d }) => d > least), four = (beside.length ? beside : ideal).slice(0, 4), unit = four.reduce((sum, { d }) => sum + d, 0) / four.length || Math.min(1, ...lines.map(({ d }) => d).filter((d) => d > least)), near = (d) => 1 / (1 + (d / unit) ** 2);
  const told = lines.flatMap((l) => fourOfLine(l, l.w * near(l.d), screen));
  if (sc.isHalfPlane) {
    told.push(...points.flatMap((p) => atTop.point(p, POINT * near(p.d) * clear(p.d), screen)), ...ideal.flatMap((p) => atTop.cusp(p, near(p.d), screen)));
    const loudest = Math.max(...told.map(({ w }) => w)); for (const t of told) if (t.of.X && Math.abs(t.by) < SAME) t.w = loudest;
  } else if (kind !== 'E') told.push(...points.flatMap(({ a, d, of }) => fourOf(a, POINT * near(d) * clear(d), screen, of)), ...ideal.flatMap(({ a, d, of }) => fourOf(a, POINT * near(d), screen, of)));
  const asks = seen ? told.filter(({ by, of }) => { const M = GEOMETRY[kind].turn(c, by); return placesOf(kind, of, c).every((p) => seen(apply(M, p))); }) : told;
  // (the ball's pole counts where the chart does not reach it too)
  if (sc.pole) { const q = apply(T, sc.pole); asks.push(...fourOf(bearing(q), MIRROR * clear(GEOMETRY.S.far(q)), screen, { p: sc.pole })); }
  if (sc.turned !== undefined) for (let k = 0; k < sc.rosette.n; k++) asks.push({ by: wrapTurn((TAU * k) / sc.rosette.n - sc.turned), w: MIRROR, of: { p: sc.rosette.at } });
  // (a cusp at the top of the half-plane is out of the picture: what is named, and shown, is the loudest line that stands upright with it, if there is one)
  const withCusp = (by) => asks.reduce((best, t) => (!t.of.X && Math.abs(wrapTurn(t.by - by)) < 1e-6 && !(best?.w >= t.w) ? t : best), null);
  return stopsOf(asks).map(({ by, of }) => ({ by, of: (sc.isHalfPlane && of.X && withCusp(by)?.of) || of }));
}

/** A figure in space rests where it stands upright, and a quarter, a half and three quarters round from there. leans: how far its picture is turned from that now, and from another way of standing so, which is heard where it is far enough from the first. (Nothing is there to be shown: one sees how it stands) */
export const figureTurns = (leans) => stopsOf(leans.flatMap((a, i) => fourOf(QUARTER + a, i ? ROW : MIRROR, { right: 0, up: QUARTER }, null)));

/** A frieze that is bent into a ring: its points and the mirrors across it, `across`, by their two ends, stand round the ring, `kappa` of the strip's units to a radian, and all of them as far from its middle. */
export function ringTurns(sc, kappa) {
  return roundTurns((sc.segs || []).map(([a, b]) => [a[0] / kappa, { across: [a, b] }]), pointsOf('E', sc).map((p) => [p[0] / kappa, { p }]));
}
/** And a tube's (ring-chart.js): by where its points stand along the waist, `rn` radians to a unit. (No mirror crosses that: f∗'s one is the waist itself) */
export const tubeTurns = (sc, rn) => roundTurns([], pointsOf('H', sc).map((p) => [rn * alongRing(p), { p }]));
/** By the angles from the ring's top, as a clock goes, at which its mirrors and its points stand, each with what it is. */
function roundTurns(mirrors, points) {
  const screen = { right: 0, up: QUARTER };
  return stopsOf([...mirrors.flatMap(([a, of]) => fourOf(QUARTER - a, MIRROR, screen, of)), ...points.flatMap(([a, of]) => fourOf(QUARTER - a, POINT, screen, of))]);
}

/** The scene of a flat surface about the place c of the plane as it lies on Riemann's sphere, S the plane's measure there and R the ball's turn (euclid-chart.js; ball-near.js, nearOf): its points on the ball, its lines and its rows (`lined`) as circles, and for its
 *  pole the plane's infinity, where all of them meet. */
export function onTheBall(sc, c, S, R) {
  const ball = ([x, y]) => { const l = x * x + y * y + S * S; return apply(R, [(2 * S * x) / l, (2 * S * y) / l, (2 * S * S - l) / l]); };
  // (the line n·x = h is the circle that the plane (n, -h / S)·X = h / S cuts out of the ball)
  const circle = ([n]) => { const l = Math.hypot(n[0], n[1]), h = -n[2] / l / S, k = Math.hypot(1, h); return [...apply(R, [n[0] / l / k, n[1] / l / k, -h / k]), h / k]; };
  const lines = linesOf('E', sc).filter(([n]) => Math.hypot(n[0], n[1]) > 1e-9), of = (w) => lines.filter((l) => l[1] === w).map((l) => ({ n: circle(l) })), points = pointsOf('E', sc);
  const near = points.map((p) => ({ d: Math.hypot(p[0] - c[0], p[1] - c[1]), of: { p } })).sort((a, b) => a.d - b.d).slice(0, ROWS_OF), lined = rowsOf('E', near).map(([n, , , two]) => [circle([n]), two.map(({ p }) => ({ p: ball(p) }))]);
  return { key: 'ball', lined, cones: points.map((p) => ({ p: ball(p), order: 2 })), mirrors: of(MIRROR), glides: of(LINE), pole: apply(R, [0, 0, -1]) };
}

/** A line is laid out by steps of so many px at the middle of the picture, and so many of them each way at the most; and it ends where it goes on by less than so much, px, at the rim of a disc. */
const STEP_PX = 12, STEPS = 240, ENDS_PX = 0.25;
/**
 * Where the thing `of` of a stop is in the picture once that has turned by `a` since the stops were asked for: { rings, rows }, the places of its points, and its lines, each as a row of places, px.
 *   pic     { kind, c, on(p, near), unit, sees(s) }: the geometry it turns in and the place that it turns about; where a place of the model is drawn (on a sheet that has it over and over, nearest to `near`), null: nowhere; how much of the
 *           model's own length a px has in the middle; and whether a place of the pane is in the pane or hard by it.  kind 'ring': a frieze's, and c its kappa; 'tube': a tube's, and c the turn that a unit makes there
 */
export function signOf({ kind, c, on, unit, sees }, of, a) {
  if (of.ends) { const both = of.ends.map((one) => signOf({ kind, c, on, unit, sees }, one, a)); return { rings: both.flatMap((s) => s.rings), rows: both.flatMap((s) => s.rows) }; }
  const T = kind === 'ring' ? [1, 0, -a * c, 0, 1, 0, 0, 0, 1] : kind === 'tube' ? null : GEOMETRY[kind].turn(c, a);
  // (round a tube's ring by no product of two large numbers: a place twenty units off has its digits so)
  const to = T ? (p) => apply(T, p) : (p) => besideWaist(alongRing(p) - a / c, p[1]), at = (p, near) => { const s = on(to(p), near); return s && sees(s) ? s : null; };
  if (of.across) { const row = of.across.map((p) => at(p)); return { rings: [], rows: row.every(Boolean) ? [row] : [] }; }
  if (!of.n) {
    // (a cusp is where the way there ends: at the rim)
    const [x, y] = of.X ? of.X.map((v) => (v * 1e5) / of.X[2]) : of.p, p = of.X ? [x, y, Math.hypot(1, x, y)] : of.p, s = at(p);
    // (with the picture's own point there, where that is one of the model's: nothing under the rim tells how a cusp came, lit-exposure.js)
    return { rings: s ? [kind === 'H' || kind === 'tube' ? [s[0], s[1], to(p)] : s] : [], rows: [] };
  }
  const way = GEOMETRY[kind].along(c, of.n), half = (dir) => {
    const row = [];
    for (let i = 0; i < STEPS; i++) {
      const last = row[row.length - 1], s = at(way(dir * i * STEP_PX * unit), last);
      if (!s || (last && Math.hypot(s[0] - last[0], s[1] - last[1]) < ENDS_PX)) break;
      row.push(s);
    }
    return row;
  }, row = [...half(-1).reverse(), ...half(1).slice(1)];
  return { rings: [], rows: row.length > 1 ? [row] : [] };
}
