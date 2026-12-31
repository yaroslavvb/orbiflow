// strand-rails.js — the red rail of a mirror beside a strand of the weave, and not over it. Pure: no DOM, no WebGL.
//
// A strand that runs on a mirror has one half of its width on the closed shape, all along the rim, and the rail lies over the rim by as much as it is thick. In the Weave ∗332, ∗222, 3∗2, ∗22 and ∗ were bare black
// for that, beside a Pattern with a coloured band along every mirror (found Wed 30 Dec 2026). So the rail stands off the sheet there, by its own half: its near side touches the edge, and what the sheet has of the strand is
// all to be seen. As a strand narrows to nothing under a Length the rail comes back over the edge. Along a mirror on which no strand runs, and in every other print, it lies where it always has.
//
//   strandsOnRims(sheet, strands)      { word, much(edge) }: how far off its edge the rail is, 0 to 1, along each edge of a sheet's border; null where it is off none. word: another one says that a rail is to lie another way
//        sheet      { kappa, home, uv, tri }: of a closed figure (printed-unfold.js, body-figure.js), or of one that opens (open-unfold.js)
//        strands    { W, along(x, y), much(k) }: the weave in the picture, which class of it runs through two places of the pattern, and how much of its full width that has (page-weave.js, strandsWorn)
//   besideStrands({ points, closed }, { pos, tri }, on)   the points of a line that runs along the rims of a closed figure, moved so. pos: the points of its sheet, where the line is told; on: what strandsOnRims says
//   outOfOpen(lines, { pos, tri }, on) and of one that opens, whose lines are points of its mesh (open-rims.js): how far out each goes, in halves of the rail; null for a line that stays
//   REACHES                            so far from the edge there is anything of such a rail, in halves of it (gl3.js, standsOut)

import { RAIL } from './drawing-lines.js';
import { add3 as add, dot3 as dot, mix3, norm3 as unit, scale3 as scale, smooth, smoothstep, sub3 as sub } from './gl-math.js';
import { PLANES, apply, sameView } from './three-planes.js';

/**
 * The middle of the rail is so far out beside a strand, in its own halves, and no farther where two sides meet: as near as the flat sides of its tube are (gl3-mesh.js, extrudeCurve: it has eight), so that it touches the sheet wherever it is seen from. Where it
 * stood off by its whole half, and by 1.3 of them at a corner, where the tube is no thicker than elsewhere, the ground was seen between the two: by day white slivers beside the corners of ∗2222, ∗332, ∗632 and ∗442, five px of his laptop's wide
 * and sixty long, and hairs of it along ∗× (Thu 31 Dec 2026, before it was live)
 */
const OFF = Math.cos(Math.PI / 8);
export const REACHES = OFF + 1;
/**
 * Where a side with a strand goes on nearly straight into one that has none, as at the two corners on the upper rim of ∗22∗, the rail comes back over the edge by and by, over so much of the whole line: at a stroke it stepped aside there like a rail that is
 * broken. Of a corner that is a sharp one, by the cosine of its turn, there is none of that: there the one rail ends beyond the end of the other.
 */
const EASES = 0.05, NONE = 0.3, ALL = 0.7;
/** All the way out it is as soon as the strand has so much of its full width: on ∗333 and ∗632 there are some that never have more than a fifth. */
const WIDE = 0.15;
/** A place of the pattern is on a line that it is no farther from. */
const ON = 1e-3;
/** A point of a rail is on an edge of the sheet that it is so near to, in the figure's own radius: the rail is a little rounder than the sheet. */
const CLOSE = 0.005;
/** And one that it is so near to, squared, it lies on. */
const SAME = 1e-12;

const at3 = (pos, i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];

const borders = new WeakMap();
/**
 * The border of a sheet, told by its triangles, once for each: its edges, { a, b }, and those at each point. (A point inside has each of its neighbours in two of its triangles, so that the numbers of all of them make 0 where they are
 * taken together bit by bit. Of the edges between two points where they do not, those of one triangle alone are the border)
 */
function borderOf(tri) {
  if (borders.has(tri)) return borders.get(tri);
  const left = new Int32Array(tri.reduce((n, i) => Math.max(n, i + 1), 0)), once = new Map(), at = new Map();
  for (let j = 0; j < tri.length; j += 3) { const a = tri[j], b = tri[j + 1], c = tri[j + 2]; left[a] ^= b ^ c; left[b] ^= c ^ a; left[c] ^= a ^ b; }
  for (let j = 0; j < tri.length; j++) {
    const a = tri[j], b = tri[j % 3 === 2 ? j - 2 : j + 1], word = a < b ? `${a} ${b}` : `${b} ${a}`;
    if (left[a] && left[b]) once.set(word, once.has(word) ? null : { a, b, inner: null });
  }
  const edges = [...once.values()].filter(Boolean);
  for (const e of edges) for (const i of [e.a, e.b]) if (at.has(i)) at.get(i).push(e); else at.set(i, [e]);
  const made = { edges, at };
  borders.set(tri, made);
  return made;
}

/**
 * Which line of the pattern each edge of the border lies on, and which class of the weave runs along that. (All of one side lies on one line, and is asked for once. And a sheet of the same triangles has the same sides: under a slider that
 * leaves it those, as the strip of ∗∗ under its Length, they are found once, and then looked at by the first edge of each and the last)
 */
function linesOfBorder({ kappa, home, uv, tri }, along) {
  const { lift, line, off } = PLANES[kappa], place = (i) => apply(home, lift(uv[2 * i], uv[2 * i + 1])), border = borderOf(tri), isOn = (n, x) => Math.abs(off(n, x)) < ON;
  const told = ({ first, last }) => { const x = place(first.a), y = place(first.b), n = line(x, y); return { n, k: along(x, y), holds: isOn(n, place(last.a)) && isOn(n, place(last.b)) }; };
  if (border.sides) { const lines = border.sides.list.map(told); if (lines.every(({ holds }) => holds)) return { lines, lineOf: border.sides.lineOf }; }
  const lines = [], list = [], lineOf = new Map();
  for (const e of border.edges) {
    const x = place(e.a), y = place(e.b);
    let j = lines.findIndex(({ n }) => isOn(n, x) && isOn(n, y));
    if (j < 0) { j = lines.push({ n: line(x, y), k: along(x, y) }) - 1; list.push({ first: e }); }
    list[j].last = e; lineOf.set(e, j);
  }
  border.sides = { list, lineOf };
  return { lines, lineOf };
}

const told = new WeakMap();                                                  // by the sheet's places in the pattern
export function strandsOnRims(sheet, { W, along, much }) {
  const { uv, home } = sheet;
  let its = told.get(uv);
  if (its?.W !== W || !sameView(its.home, home)) told.set(uv, its = { W, home, ...linesOfBorder(sheet, along) });
  // (in tenths of the way: the figure's lines are laid anew for each)
  const off = its.lines.map(({ k }) => (k < 0 ? 0 : Math.round(10 * Math.min(1, much(k) / WIDE)) / 10));
  return off.some((v) => v > 0) ? { word: off.join(), much: (e) => off[its.lineOf.get(e)] } : null;
}

/** So much of v as is square to t. */
const square = (v, t) => { const long = dot(t, t); return long > 0 ? sub(v, scale(t, dot(v, t) / long)) : v; };
/** From the points of the sheet that are listed to the middle of an edge, on the whole, and square to it. */
function wayFrom({ a, b }, pos, inner) {
  const A = at3(pos, a), B = at3(pos, b), p = mix3(A, B, 0.5), v = [0, 0, 0];
  for (const i of inner) for (let k = 0; k < 3; k++) v[k] += (p[k] - pos[3 * i + k]) / inner.length;
  return square(v, sub(B, A));
}
/**
 * The points of the sheet about an edge of its border, told once: by them the way out of the sheet is told, and they are so many that they say it. (The triangle at the edge does not. A rim that has been made round has rows of them that are as
 * thin as nothing, and lie on either side)
 */
function innerOf(e, long, pos) {
  const [x, y, z] = mix3(at3(pos, e.a), at3(pos, e.b), 0.5), n = pos.length;
  for (let far = 3 * long, tries = 0; tries < 6; far *= 1.6, tries++) {
    const list = [], most = far * far;
    for (let j = 0; j < n; j += 3) { const u = pos[j] - x, v = pos[j + 1] - y, w = pos[j + 2] - z; if (u * u + v * v + w * w < most) list.push(j / 3); }
    if (Math.hypot(...wayFrom(e, pos, list)) > 0.12 * far) return list;
  }
  return [e.a, e.b];
}

/** Where two stretches of a line meet, the one p off along its way a, and the other q along b: the place that is so far from both, or as near to that as the thickness of the rail lets it be. */
function meeting(a, p, b, q) {
  const c = dot(a, b), s = Math.max(1e-6, 1 - c * c), most = Math.max(p, q);
  const out = c > 0.99 ? scale(add(a, b), (p + q) / 4) : add(scale(a, (p - c * q) / s), scale(b, (q - c * p) / s)), long = Math.hypot(...out);
  return long > most ? scale(out, most / long) : out;
}
/** How far out each point of a line goes, in halves of the rail. edges: the edge of the border that each stretch of it runs along, from one point to the next; null: none, and it goes as the stretches beside it do */
function outward(points, edges, border, pos, much) {
  const n = points.length, closed = edges.length === n, sides = [];
  edges.forEach((e, k) => { if (e) { const t = sub(points[(k + 1) % n], points[k]); sides.push({ k, e, t, long: Math.hypot(...t), off: OFF * much(e), way: null }); } });
  const long = (border.long ??= border.edges.reduce((sum, { a, b }) => sum + Math.hypot(...sub(at3(pos, b), at3(pos, a))), 0) / border.edges.length);
  // (the sheet is asked for the way out at the ends of each side, and between them no oftener than it can say another: from the one to the next it goes over by and by)
  const ends = (a, b) => !a || !b || a.off !== b.off || dot(a.t, b.t) < 0.9 * a.long * b.long;
  let since = 0, asked = null;
  sides.forEach((s, j) => {
    since += s.long;
    if (!s.off || !(ends(sides[j - 1], s) || ends(s, sides[j + 1]) || since > 4 * long)) return;
    s.way = unit(wayFrom(s.e, pos, s.e.inner ??= innerOf(s.e, long, pos)));
    let done = 0;
    for (let i = asked; asked !== null && ++i < j;) { done += sides[i].long; if (sides[i].off) sides[i].way = mix3(sides[asked].way, s.way, done / since); }
    asked = j; since = 0;
  });
  for (const s of sides) s.way = s.off ? unit(square(s.way, s.t)) : [0, 0, 0];
  const offAt = eased(points, sides, closed), m = sides.length;
  let j = 0;
  return points.map((_, i) => { while (j < m && sides[j].k < i) j++; const a = sides[j - 1] ?? sides[closed ? m - 1 : 0], b = sides[j] ?? sides[closed ? 0 : m - 1]; return meeting(a.way, offAt(a, i), b.way, offAt(b, i)); });
}
/** How far off a side has its rail at the i-th point of the line: less beside a corner behind which that goes on nearly straight and has less (EASES). */
function eased(points, sides, closed) {
  if (sides.every(({ off }) => off === sides[0].off)) return ({ off }) => off;
  const n = points.length, at = [0], joints = [];
  for (let i = 1; i <= n; i++) at.push(at[i - 1] + Math.hypot(...sub(points[i % n], points[i - 1])));
  sides.forEach((b, j) => {
    const a = sides[j - 1] ?? (closed ? sides.at(-1) : b);
    if (a.off === b.off || (a.k + 1) % n !== b.k) return;
    const much = smoothstep(NONE, ALL, dot(a.t, b.t) / (a.long * b.long || 1));
    if (much) joints.push({ at: at[b.k], low: Math.min(a.off, b.off), much });
  });
  if (!joints.length) return ({ off }) => off;
  const whole = at[closed ? n : n - 1], far = (i, x) => { const d = Math.abs(at[i] - x); return (closed ? Math.min(d, whole - d) : d) / (EASES * whole); };
  return ({ off }, i) => joints.reduce((least, { at: x, low, much }) => (low < off ? Math.min(least, off - much * (off - low) * (1 - smooth(far(i, x)))) : least), off);
}

/**
 * The edge of the border that the stretch from p to q of a line runs along: on along it from the one where the last stretch was, and among all of them where that does not lead there. null: none does, as along the seam of a cross-cap; where
 * a line stands still, for two of its parts were joined there; and where the sheet has a step in its rim. (No edge that runs across it, as where the sheet was cut: those lie as near at the place where they begin)
 */
function edgeAlong({ edges, at }, pos, p, q, from) {
  const [tx, ty, tz] = sub(q, p), tt = tx * tx + ty * ty + tz * tz, [mx, my, mz] = mix3(p, q, 0.5);
  let edge = null, least = RAIL * RAIL;
  const tryAll = (list) => {
    const had = edge;
    for (const e of list) {
      // (none is any nearer than one that it lies on. It is asked of a thousand of them in a picture of a slider, and by numbers alone, with no list made for any)
      if (least < SAME) break;
      const a = 3 * e.a, b = 3 * e.b, vx = pos[b] - pos[a], vy = pos[b + 1] - pos[a + 1], vz = pos[b + 2] - pos[a + 2], wx = mx - pos[a], wy = my - pos[a + 1], wz = mz - pos[a + 2], long = vx * vx + vy * vy + vz * vz;
      if (!((vx * tx + vy * ty + vz * tz) ** 2 > 0.5 * long * tt)) continue;
      const s = Math.max(0, Math.min(1, (vx * wx + vy * wy + vz * wz) / long)), far = (wx - s * vx) ** 2 + (wy - s * vy) ** 2 + (wz - s * vz) ** 2;
      if (far < least) { least = far; edge = e; }
    }
    return edge !== had;
  };
  if (from && tryAll([from])) while (tryAll([...at.get(edge.a), ...at.get(edge.b)]));
  if (least > CLOSE * CLOSE) tryAll(edges);
  return edge;
}

const moved = new WeakMap();                                                 // by the line's points: a painted figure has the same ones at every Length
export function besideStrands({ points, closed }, { pos, tri }, on) {
  const had = moved.get(points);
  if (had?.word === on.word && had.tri === tri) return had.to;
  const border = borderOf(tri), n = points.length;
  let last = null;
  const edges = Array.from({ length: closed ? n : n - 1 }, (_, k) => { const e = edgeAlong(border, pos, points[k], points[(k + 1) % n], last); last = e ?? last; return e; });
  const out = edges.some((e) => e && on.much(e)) && outward(points, edges, border, pos, on.much), to = out ? points.map((p, i) => add(p, scale(out[i], RAIL))) : points;
  moved.set(points, { word: on.word, tri, to });
  return to;
}

export function outOfOpen(lines, { pos, tri }, { much }) {
  const border = borderOf(tri);
  return lines.map(({ points, closed }) => {
    const n = points.length, edges = Array.from({ length: closed ? n : n - 1 }, (_, k) => { const b = points[(k + 1) % n]; return border.at.get(points[k])?.find((e) => e.a === b || e.b === b) ?? null; });
    return edges.some((e) => e && much(e)) ? outward(points.map((i) => at3(pos, i)), edges, border, pos, much) : null;
  });
}
