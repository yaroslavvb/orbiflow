// turn-stops.js — where a turn of the picture about its middle comes to rest: as the pattern stands upright there.
//
// His notes: Sat 19 Dec 2026, 12:59, "If I do shift-drag, it should rotate the circle, and it should snap to points of interest. So if there are
// points of symmetry, it should automatically snap to them"; Tue 22 Dec, 17:24, "snap to prominent points of interest." Until Sun 27 Dec the
// stops stood at fixed angles from where the hand began, which mean nothing to the pattern.
//
// A pattern stands upright by what is in sight round the middle: a point of symmetry, or a cusp, straight above the middle, below it or beside it; a
// mirror that is upright or level where it comes nearest to the middle, or another line of the group's, a glide's, a funnel's cuff; or a row, the line
// through two neighbouring points, cusps or funnels. In the plane, where a line goes the same way everywhere and nothing shows the middle, it is the
// lines alone.
//
//   uprightTurns(kind, sc, at, x, y, seen)   the turns of the picture, from how it stands now, that bring it there: [{ by, of }]
//   ringTurns(sc, kappa)                     the same for a frieze that is bent into a ring
//   onTheBall(sc, S, R)                      the scene of a flat surface as Riemann's sphere has it, for the first of these

import { apply, footOn, mcross, mdot, toOrigin } from './hyp.js';
import { cross3, dot3, squareTo, unit3 } from './tc-group.js';
import { clamp, smoothstep, wrapTurn } from './gl-math.js';

const TAU = 2 * Math.PI, QUARTER = Math.PI / 2;
/** No two stops are nearer to one another, radians: a turn has 24 at the most, and a hand can tell one from the next. */
export const STOPS_APART = TAU / 24;
/**
 * How loudly a thing at the middle says how the pattern stands: a mirror, a point, another line or a row; and what is said less loudly than this part of the loudest is not heard. Straight above and upright are said a little more loudly than beside and
 * level, or round a point of the order 7, where the one comes between the other, neither would be heard (stopsOf).
 */
const MIRROR = 1, POINT = 0.8, LINE = 0.5, ROW = 0.45, BESIDE = 0.95, HEARD = 0.35;
/** One begins to see which way a point lies from the middle at so many px from it, and sees it well at so many. */
const LEAST_PX = 10, CLEAR_PX = 40;
/** So many points about the middle are asked for the rows; and where 8 px are less than this of the model's own units, its numbers no longer say which way a thing lies. */
const ROWS_OF = 12, LEAST_STEP = 1e-9;
/** Two things ask for one turn where theirs part by no more, radians; and are as loud as one another where that parts by no more than this share. */
const SAME = 0.004, AS_LOUD = 1e-6;

/**
 * The three geometries: the motion that brings the place c to the middle of the model's own frame, and what that makes of a line's unit normal; how far from there a place is, and a line; the place of a line that is nearest to c (on Riemann's sphere a line of the plane
 * is a circle, whose plane passes `n[3]` beside the ball's middle); the line through two places, by a normal, and how long that is; and how near a place is to the one half-way between two, m, their sum: the less, the nearer. (Cusps by their horocycles, and funnels by
 * their cuffs' normals, which all point the same way: the same numbers say it of them.)
 */
const GEOMETRY = {
  H: { bring: toOrigin, line: apply, far: (q) => Math.asinh(Math.hypot(q[0], q[1])), off: (n) => Math.asinh(Math.abs(n[2])), foot: footOn, cross: mcross, long: (n) => Math.sqrt(Math.max(0, mdot(n, n))), gap: (p, m) => -mdot(p, m) },
  E: { bring: (c) => [1, 0, -c[0], 0, 1, -c[1], 0, 0, 1], line: (T, n) => [n[0], n[1], n[2] - n[0] * T[2] - n[1] * T[5]], far: (q) => Math.hypot(q[0], q[1]), off: (n) => Math.abs(n[2]), foot: (c, n) => { const h = n[0] * c[0] + n[1] * c[1] + n[2]; return [c[0] - h * n[0], c[1] - h * n[1], 1]; }, cross: cross3, long: (n) => Math.hypot(n[0], n[1]), gap: (p, m) => Math.hypot(p[0] - m[0] / 2, p[1] - m[1] / 2) },
  S: { bring: (c) => { const u = squareTo(c); return [...u, ...cross3(c, u), ...c]; }, line: (T, n) => [...apply(T, n), n[3] || 0], far: (q) => Math.acos(clamp(q[2], -1, 1)), off: (n) => Math.abs(Math.asin(clamp(n[2], -1, 1)) - Math.asin(n[3])), foot: (c, n) => { const k = dot3(c, n), h = n[3] || 0, u = unit3(c.map((v, i) => v - k * n[i])); return u.map((v, i) => Math.sqrt(1 - h * h) * v + h * n[i]); }, cross: cross3, long: (n) => Math.hypot(n[0], n[1], n[2]), gap: (p, m) => -dot3(p, m) },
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
/** The rows: the lines through two of these, [{ v, d }], that no third one lies between, by the circle that has the two for its ends: [n, w, how far the farther one is, the two]. */
function rowsOf(kind, all) {
  const { cross, long, gap } = GEOMETRY[kind], rows = [];
  all.forEach(({ v: a, d }, i) => all.slice(0, i).forEach(({ v: b, d: e }) => {
    const m = a.map((x, k) => x + b[k]), n = cross(a, b), near = gap(a, m);
    if (long(n) > 1e-6 && !all.some(({ v }) => gap(v, m) < near - 1e-9 * Math.max(1, Math.abs(near)))) rows.push([n, ROW, Math.max(d, e), [a, b]]);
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
/** The four turns at which a thing of the bearing a stands straight above the middle, below it or beside it, and how loud each is; or a line upright or level, by its normal. */
const fourOf = (a, w, isLine, { right, up }, of) => [0, 1, 2, 3].map((k) => ({ by: wrapTurn((k & 1 ? up : right) + (k & 2 ? Math.PI : 0) - a), w: !(k & 1) === isLine ? w : BESIDE * w, of }));

/**
 *   kind       the geometry in which the picture turns: 'H', 'E' or 'S'
 *   sc         the scene round its middle (page-scene.js, sceneRound); of a ball with one axis, and of Riemann's sphere, its `pole` too, a place that all of the picture goes by; and of a rosette with no mirror how far it is
 *              `turned` since it opened: it stands upright as it did then, and at every turn of its own
 *   at(x, y)   the place of the model that stands at a place of the pane, null where none does;  x, y: the picture's middle, px
 *   seen(p)    is that place of the model in sight?
 * → [{ by, of }]: the turns, radians, anticlockwise on the screen, from a half turn back to a half turn on; and what stands upright then: `p`, a point; `n`, a line, by its normal; `ends`, a row, by its two points; `X`, a point at
 * infinity. None where there is nothing in sight.
 */
export function uprightTurns(kind, sc, at, x, y, seen = () => true) {
  const { bring, line, far, off, foot, long } = GEOMETRY[kind], c = at(x, y), S = 8, sides = [[S, 0], [-S, 0], [0, -S], [0, S]].map(([dx, dy]) => at(x + dx, y + dy));
  if (!c || !sides.every(Boolean) || !(far(apply(bring(c), sides[0])) > LEAST_STEP)) return [];
  const T = bring(c), to = (p) => apply(T, p), [r, l, t, b] = sides.map(to), screen = { right: Math.atan2(r[1] - l[1], r[0] - l[0]), up: Math.atan2(t[1] - b[1], t[0] - b[0]) }, px = far(r) / S;
  const place = (p) => { const q = to(p); return { a: bearing(q), d: far(q), of: { p } }; }, clear = (d) => smoothstep(LEAST_PX * px, CLEAR_PX * px, d);
  const points = pointsOf(kind, sc).filter(seen).map(place).filter(({ d }) => !(kind === 'S' && d > QUARTER)).sort((a, b) => a.d - b.d);
  // (a point at infinity is as far as its horocycle)
  const ideal = [...(sc.ideal || []), ...(sc.tips || [])].map(({ X }) => { const q = to(X); return { a: bearing(q), d: Math.max(0, Math.log(q[2])), of: { X } }; }).sort((a, b) => a.d - b.d);
  const cuffs = (sc.funnels || []).map(({ n }) => ({ d: off(line(T, n)), of: { n } })).sort((a, b) => a.d - b.d);
  const rows = [points, ideal, cuffs].flatMap((all) => rowsOf(kind, all.slice(0, ROWS_OF).map(({ d, of }) => ({ v: of.p || of.X || of.n, d }))));
  const lines = [...linesOf(kind, sc), ...rows].map(([m, w, d, ends]) => {
    const size = long(m), n = m.map((v) => v / size), q = line(T, n);
    // (a line of the ball that goes round the middle like an equator goes no way there. A row is as far as the farther of its two)
    return size > 1e-9 && Math.hypot(q[0], q[1]) > 1e-6 && seen(foot(c, n)) && { a: bearing(q), d: ends ? d : off(q), w, of: ends ? { ends } : { n } };
  }).filter(Boolean);
  // (how large the pattern is there: how far the second nearest point is, for the nearest may stand almost in the middle, or, with none, the nearest line beside the middle)
  const away = [...points.filter(({ d }) => d > LEAST_PX * px), ...ideal].map(({ d }) => d).sort((a, b) => a - b), unit = away[Math.min(1, away.length - 1)] || Math.min(1, ...lines.map(({ d }) => d).filter((d) => d > LEAST_PX * px)), near = (d) => 1 / (1 + (d / unit) ** 2);
  const asks = lines.flatMap(({ a, d, w, of }) => fourOf(a, w * near(d), true, screen, of));
  if (kind !== 'E') asks.push(...points.flatMap(({ a, d, of }) => fourOf(a, POINT * near(d) * clear(d), false, screen, of)), ...ideal.flatMap(({ a, d, of }) => fourOf(a, POINT * near(d), false, screen, of)));
  if (sc.pole) { const { a, d, of } = place(sc.pole); asks.push(...fourOf(a, MIRROR * clear(d), false, screen, of)); }
  if (sc.turned !== undefined) for (let k = 0; k < sc.rosette.n; k++) asks.push({ by: wrapTurn((TAU * k) / sc.rosette.n - sc.turned), w: MIRROR, of: { p: sc.rosette.at } });
  return stopsOf(asks);
}

/** A frieze that is bent into a ring: its points and the mirrors across it stand round the ring, `kappa` of the strip's units to a radian, and all of them as far from its middle. */
export function ringTurns(sc, kappa) {
  const screen = { right: 0, up: QUARTER }, round = (p) => QUARTER - p[0] / kappa;
  return stopsOf([...(sc.segs || []).flatMap(([a, b]) => fourOf(round(a), MIRROR, false, screen, { ends: [a, b] })), ...pointsOf('E', sc).flatMap((p) => fourOf(round(p), POINT, false, screen, { p }))]);
}

/** The scene of a flat surface as it lies on Riemann's sphere, S the plane's measure there and R the ball's turn (euclid-chart.js): its points on the ball, its lines as circles, and for its pole the plane's infinity, where all of them meet. */
export function onTheBall(sc, S, R) {
  const ball = ([x, y]) => { const l = x * x + y * y + S * S; return apply(R, [(2 * S * x) / l, (2 * S * y) / l, (l - 2 * S * S) / l]); };
  // (the line n·x = h is the circle that the plane (n, h / S)·X = h / S cuts out of the ball)
  const circle = ([n]) => { const l = Math.hypot(n[0], n[1]), h = -n[2] / l / S, k = Math.hypot(1, h); return [...apply(R, [n[0] / l / k, n[1] / l / k, h / k]), h / k]; };
  const lines = linesOf('E', sc).filter(([n]) => Math.hypot(n[0], n[1]) > 1e-9), of = (w) => lines.filter((l) => l[1] === w).map((l) => ({ n: circle(l) }));
  return { key: 'ball', cones: pointsOf('E', sc).map((p) => ({ p: ball(p), order: 2 })), mirrors: of(MIRROR), glides: of(LINE), pole: apply(R, [0, 0, 1]) };
}
