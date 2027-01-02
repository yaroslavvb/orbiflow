// triskele.js — the print that the page calls Triskele: blue arms that wind out of ivory eyes and meet by threes, and an
// orange leaf turning between each pair of eyes. His word of Sat 2 Jan 2027, "Build Triskele scroll", of the patterns that were
// drawn for wallpaper and carried to other surfaces (pattern-transfer/, after Montag, Reinhardt and Richter-Gebert, arXiv 2507.07569).
//
// Drawn for 632, every arm is a logarithmic spiral about an eye, and one that is carried to an eye with another number of arms
// by a map that keeps angles, w = z^(6/n), is a logarithmic spiral again. So no map of the whole surface has to be found here,
// as the study did: each eye lays its own piece of the pattern, and needs to know its neighbors alone.
//
//   the eyes      stand on special points of the surface, and where it has few on the middles of its hexagons (wheels.js, badgesOf).
//                 All of them, but where a surface has one shape alone: there those about which the arms are nearest to six;
//   a cell        is all that is nearer to one eye than to any other. An arm runs to each of its corners, a leaf over each of its
//                 sides. Two cells see a side between them alike, so what one of them lays goes on in the other one;
//   the hand      of a copy is which way its arms wind. An eye on a mirror has its own mirror image, and its arms are straight.
//
// Where four eyes lie on a circle a side of the cells has no length. As it gets short its leaf gets thin and its two arms close
// up, and in the end they lie on each other. So nothing leaps when a Length is slid through such a shape (`roundOf`).

import { apply, inv, posOf } from './hyp.js';
import { FUNNEL, getSceneMeta, playableNearH } from './pattern.js';
import { tilesAroundPoint } from './tile-walk.js';
import { HORN, curveFill, shapeKey } from './hyp-pieces.js';
import { badgesOf } from './wheels.js';
import { featuresOf } from './model.js';

/** The arms, the leaves and the eyes. The same by day and by night, and in a mirror image, for its arms say what it is. (The eyes were golden first, and the yellow that marks a chosen point was not seen on them.) */
export const TRISKELE_INKS = Object.freeze({ arm: '#3D74B8', leaf: '#DF7233', eye: '#EFE6CF' });

// ---- the pattern in the plane, where eyes are 1 apart, an eye stands at 0 and the next one at (1, 0)

const WIND = 1.1, FAR = 1 / Math.sqrt(3), SIXTH = Math.PI / 3, EYE = 0.085, LAP = 0.006;
/** How far inside an arm of the eye at 0 a place is, less how wide that is there; k: how the arms wind. */
function toArms(x, y, k) {
  const r = Math.max(Math.hypot(x, y), 1e-4), n = 1 / Math.sqrt(1 + k * k), b = k * Math.log(r / FAR), t = (v) => Math.min(1, Math.max(0, v)), step = (v) => v * v * (3 - 2 * v);
  let a = Math.atan2(y, x) - SIXTH / 2 - b;
  a -= SIXTH * Math.floor(a / SIXTH + 0.5);
  const past = r > 0.45 ? Math.max(0, n * (r - FAR + k * r * (a + b))) : 0;
  return Math.hypot(n * r * a, past) - (0.04 + 0.022 * step(t((FAR - r) / (FAR - 0.36)))) * step(t(r / 0.3));
}
/** ... and of any eye, with the three that meet at a corner run into one. */
function depth(x, y, k) {
  const s = 0.016;
  let sum = 0;
  for (const [u, v] of [[0, 0], [1, 0], [0.5, 1.5 * FAR], [0.5, -1.5 * FAR]]) sum += Math.exp(-toArms(x - u, y - v, k) / s);
  return -s * Math.log(sum);
}
/** How far outside the cell of the eye at 0 a place is, near the side towards (1, 0) and the two beside that. */
const outside = (x, y) => Math.max(x, 0.5 * x + 1.5 * FAR * Math.abs(y)) - 0.5;
/** The first angle from a on, to one side, at which a place at r is no longer in the piece that `is` tells. */
function edgeOf(is, r, a, way) {
  let in_ = a, out = null;
  for (let t = 0.02; t < 1.4; t += 0.02) { if (is(r * Math.cos(a + way * t), r * Math.sin(a + way * t))) in_ = a + way * t; else { out = a + way * t; break; } }
  if (out === null) return in_;
  for (let i = 0; i < 24; i++) { const m = (in_ + out) / 2; if (is(r * Math.cos(m), r * Math.sin(m))) in_ = m; else out = m; }
  return in_;
}
const shapes = {};
/**
 * What an eye lays of an arm and of a leaf, in the plane: an outline each, as [[log of the distance from the eye, the angle], ...],
 * with the corner that the arm runs to, or the middle of the side that the leaf lies over, at the angle 0. The half of the leaf
 * beyond the side is the next eye's.
 */
function shapesOf(k) {
  if (shapes[k]) return shapes[k];
  const put = (r, a) => [Math.log(r / FAR), a];
  /** Out along both of its edges from the radius `from`, for as long as its middle line is in it. (The radii close in on the far end, where the outline turns.) */
  const trace = (is, middle, from, to) => {
    const sides = [[], []];
    for (let i = 0; i <= 26; i++) {
      const r = from + (to - from) * (1 - (1 - i / 26) ** 1.5), a = middle(r);
      if (!is(r * Math.cos(a), r * Math.sin(a))) { if (sides[0].length) break; continue; }
      [1, -1].forEach((way, s) => sides[s].push(put(r, edgeOf(is, r, a, way))));
    }
    return sides;
  };
  const arms = trace((x, y) => depth(x, y, k) < 0.004 && outside(x, y) < LAP, (r) => SIXTH / 2 + k * Math.log(r / FAR), EYE * 0.8, FAR + 0.012), tip = put(FAR * (1 + 2 * LAP), SIXTH / 2), arm = [...arms[0], tip, ...arms[1].reverse()].map(([l, a]) => [l, a - SIXTH / 2]);
  // (a leaf ends on the side of the cell. Past where its middle comes to that, each of its edges goes on by itself as far as the side)
  const X = 0.5 + LAP, free = (x, y) => depth(x, y, k) > 0.036, sides = trace((x, y) => free(x, y) && x < X, (r) => k * Math.log(r / FAR), 0.1, X - 0.002), end = [1, -1].map((way) => { let in_ = 0, out = FAR / 2; for (let i = 0; i < 30; i++) { const m = (in_ + out) / 2; if (free(X, way * m)) in_ = m; else out = m; } return in_; });
  [1, -1].forEach((way, s) => {
    const last = Math.hypot(X, end[s]);
    for (let i = 1; i < 5; i++) { const r = X + (last - X) * (i / 6), a = Math.acos(X / r); if (free(r * Math.cos(a), way * r * Math.sin(a))) sides[s].push(put(r, edgeOf(free, r, way * a, way))); }
  });
  const shore = Array.from({ length: 7 }, (_, i) => { const y = end[0] - ((end[0] + end[1]) * i) / 6; return put(Math.hypot(X, y), Math.atan2(y, X)); });
  const leaf = [...sides[0], ...shore, ...sides[1].reverse()];
  return (shapes[k] = { arm, leaf });
}
/** Where the side of the plane's own cell is, at an angle from the middle of that side: the log of its distance. */
const plainSide = (a) => Math.log(0.5 / (Math.cos(a - SIXTH * Math.round(a / SIXTH)) * FAR));

// ---- a cell of the surface

const form = { H: (p, q) => p[0] * q[0] + p[1] * q[1] - p[2] * q[2], S: (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] };
const TAU = 2 * Math.PI;
/** A place so far off, in a map about the origin that keeps angles, and at an angle. */
const placeAt = {
  E: (R, a) => [R * Math.cos(a), R * Math.sin(a), 1],
  H: (R, a) => { const k = 1 / Math.max(1e-9, 1 - R * R); return [2 * k * R * Math.cos(a), 2 * k * R * Math.sin(a), k * (1 + R * R)]; },
  S: (R, a) => { const k = 1 / (1 + R * R); return [2 * k * R * Math.cos(a), 2 * k * R * Math.sin(a), k * (1 - R * R)]; },
};
/** From the map in which lines are straight to the one that keeps angles: for a distance from the middle. */
const bow = { E: (q) => q, H: (q) => q / (1 + Math.sqrt(Math.max(0, 1 - q * q))), S: (q) => q / (1 + Math.sqrt(1 + q * q)) };

/**
 * The cell of an eye at the origin. others: where the next ones are, a cusp's as a place on the light cone.
 * { corners: their angles, places: where they are, side(a): how far off its side is at an angle } },
 * or null where it runs out for ever; with `ways`, for the hyperbolic plane, the ways that it does: { open: [places so far off on each] }.
 */
export function cellOf(kind, others, ways = false) {
  const most = kind === 'H' ? 0.99999 : 60;
  let poly = [[2, 2], [-2, 2], [-2, -2], [2, -2]].map((p) => ({ p: p.map((x) => x * most), line: null }));
  for (const q of others) {
    // the places as near to q as to the origin, as u x + v y = w where lines are straight
    const [u, v, w] = kind === 'E' ? [q[0], q[1], (q[0] ** 2 + q[1] ** 2) / 2] : kind === 'H' ? [q[0], q[1], q[2] - 1] : [q[0], q[1], 1 - q[2]];
    const off = poly.map(({ p }) => u * p[0] + v * p[1] - w), next = [];
    if (!off.some((d) => d > 1e-12)) continue;
    poly.forEach((a, i) => {
      const j = (i + 1) % poly.length, d = off[i], e = off[j], cut = () => a.p.map((x, n) => x + ((poly[j].p[n] - x) * d) / (d - e));
      if (d <= 1e-12) next.push(a);
      if (d <= 1e-12 && e > 1e-12) next.push({ p: cut(), line: [u, v, w] });
      if (d > 1e-12 && e <= 1e-12) next.push({ p: cut(), line: a.line });
    });
    poly = next;
  }
  const out = poly.length < 3 ? poly : poly.filter(({ p, line }) => !line || Math.hypot(...p) > most);
  if (out.length || poly.length < 3) return ways && out.length ? { open: out.map(({ p }) => { const a = Math.atan2(p[1], p[0]); return (d) => [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]; }) } : null;
  // (two corners that are one but for the last digits are one. Their order would be anybody's guess)
  const size = Math.max(...poly.map(({ p }) => Math.hypot(...p)));
  const corners = poly.filter(({ p }, i) => { const q = poly[(i + 1) % poly.length].p; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6 * size; }).map(({ p }) => Math.atan2(p[1], p[0])).sort((a, b) => a - b), lines = poly.map(({ line }) => line);
  return {
    corners, places: poly.map(({ p: [x, y] }) => (kind === 'H' ? [x, y, 1].map((v) => v / Math.sqrt(Math.max(1e-12, 1 - x * x - y * y))) : [x, y, 1])),
    side(a) {
      const c = Math.cos(a), s = Math.sin(a);
      let most = 0;
      for (const [u, v, w] of lines) most = Math.max(most, (u * c + v * s) / w);
      return bow[kind](1 / most);
    },
  };
}

/**
 * How the arms leave an eye: evenly, but for those that run to two corners next to each other, which close up as the side between
 * them gets short beside the usual one (the mean of all sides, each by its length, so that one of no length has no say). corners: where they are on the way round, of the length `all`.
 * { count: how many arms that is, a part of one where two close up, unit: the way from one to the next, real(i), sum[i]: how many arms come before this one,
 *   full[i]: how much of a leaf the side from i has, place(s) }
 */
function roundOf(corners, all) {
  const n = corners.length, at = (i) => ((i % n) + n) % n, real = (i) => corners[at(i)] + all * Math.floor(i / n);
  const gap = corners.map((_, i) => real(i + 1) - real(i)), usual = gap.reduce((a, g) => a + g * g, 0) / all, full = gap.map((g) => { const v = Math.min(1, Math.max(0, g) / (0.4 * usual)); return v * v * (3 - 2 * v); });
  const count = full.reduce((a, b) => a + b, 0), unit = all / count, sum = [0];
  full.forEach((w, i) => sum.push(sum[i] + w));
  let mean = 0;
  corners.forEach((c, i) => { mean += ((c - unit * sum[i]) * (full[i] + full[at(i - 1)])) / (2 * count); });
  /** Of a place s arms round from the first corner: where the arms leave the eye there, where that is on the side of the cell, and which part of the way between two corners. */
  function place(s) {
    const turns = Math.floor(s / count), r = s - turns * count;
    let j = 0;
    while (j + 1 < n && r >= sum[j + 1]) j++;
    const f = full[j] > 0 ? Math.min(1, (r - sum[j]) / full[j]) : 0;
    return [mean + unit * s, real(j + turns * n) + f * gap[j], f];
  }
  return { n, count, unit, full, real, sum, place };
}
/** Where a place on the way round lies: after which corner, and how far on from it to the next one. */
function between(real, n, a) { let j = 0; while (a < real(j)) j--; while (j < 9 * n && a >= real(j + 1)) j++; const g = real(j + 1) - real(j); return [j, g > 0 ? (a - real(j)) / g : 0]; }
/**
 * The pattern's outlines about an eye, as [how far from the eye, which way], the first as its log in a plane where the sides of the
 * cell are at sides(way) and as they are in the plane's own cell at plain(part of a side).
 */
function outlinesOf(round, k, thin, sides, power) {
  const { n, full, real, sum, place } = round, plain = (f) => plainSide((f - 0.5) * SIXTH), { arm, leaf } = shapesOf(k);
  let base = 0;
  for (let i = 0; i < 48; i++) { const a = real(0) + ((real(n) - real(0)) * i) / 48, [, f] = between(real, n, a); base += (sides(a) - thin * plain(f)) / 48; }
  // Far in the arms go round evenly. On their way out they turn to where the corners are, and the plane's cell becomes this one:
  // where that is much nearer than elsewhere it comes on by and by, for a step outwards must never lead inwards.
  // (s: how far round, in arms, and `to`: the place on the side that it belongs to. Far in an arm has wound on past the next one, and does not go by a side so far off)
  const go = (l, s, to) => {
    const [a0] = place(s), [, a1, f] = place(to), edge = plain(f), off = sides(a1) - thin * edge - base, on = Math.min(0, l - edge);
    return [thin * l + base + off * Math.exp(on * Math.min(power, off < 0 ? (0.4 * thin) / -off : power)), a0 + (a1 - a0) * Math.exp(on * power / 2)];
  };
  const arms = [], leaves = [];
  for (let i = 0; i < n; i++) {
    const before = full[(i + n - 1) % n];
    if (full[i] > 1e-5) leaves.push(leaf.map(([l, a]) => go(l, sum[i] + full[i] / 2 + (k * l + (a - k * l) * full[i]) / SIXTH, sum[i] + full[i] * Math.min(1 - 1e-9, Math.max(0, 0.5 + a / SIXTH)))));
    arms.push(arm.map(([l, a]) => { const t = Math.min(1, Math.max(-1, a / SIXTH)); return go(l, sum[i] + a / SIXTH, sum[i] + t * (1 - 1e-9) * (t < 0 ? before : full[i])); }));
  }
  return { arms, leaves, eye: thin * Math.log(EYE / FAR) + base };
}

/** The pieces of an eye with a cell about it. */
function aboutPoint(kind, { corners, side }, at, k) {
  const round = roundOf(corners, TAU), { arms, leaves, eye } = outlinesOf(round, k, 6 / round.count, (a) => Math.log(side(a)), 3);
  // (past the side by as little as it is meant to be: near the rim of the hyperbolic plane's map a hair of that map is a long way)
  const within = (R, a) => { const S = side(a); return kind === 'H' && R > S ? S + (1 - S * S) * Math.min(0.01, R / S - 1) : R; };
  const lay = (outline, ink) => strandOf(outline.map(([l, a]) => apply(at, placeAt[kind](within(Math.exp(l), a), a))), ink), N = 20;
  return [...leaves.map((o) => lay(o, TRISKELE_INKS.leaf)), ...arms.map((o) => lay(o, TRISKELE_INKS.arm)), lay(Array.from({ length: N }, (_, i) => [eye, (TAU * i) / N]), TRISKELE_INKS.eye)];
}
/** An outline as a filled strand: run against the clock, as the mesh makers want it. */
function strandOf(points, ink) {
  let h = 0, top = 1, area = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], k = 1 / ((1 + p[2]) * (1 + q[2]));
    h = Math.max(h, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); top = Math.max(top, p[2]); area += (p[0] * q[1] - q[0] * p[1]) * k;
  });
  if (area < 0) points.reverse();
  return Object.assign(points, { open: false, look: 'fill', light: 'cut', color: ink, flipColor: ink, h, top });
}

/**
 * One turn of a cusp, in the frame whose horocycle of length 1 is at the height 1 of the half-plane. deep: how far down the cusp's say
 * goes beside that of a point, 1 or more where a point stands high up in it. Or the ways on which no neighbor ends it: { open }.
 */
function aboutCusp(others, k, deep) {
  // The side of the cell is the highest of some half circles. Each stands about the foot of a neighbor.
  const rounds = others.map((q) => {
    const ideal = Math.abs(form.H(q, q)) < 1e-6 * q[2] * q[2], x = q[0] / (q[1] + q[2]), y = 1 / (q[1] + q[2]);
    return { x, r2: deep * 2 * y - (ideal ? 0 : y * y) };
  }).filter((c) => c.r2 > 1e-9);
  const foot = (x) => (d) => { const y = Math.exp(-d); return [x / y, (1 - x * x - y * y) / (2 * y), (1 + x * x + y * y) / (2 * y)]; };
  if (!rounds.length) return { open: [foot(0.01), foot(0.49)] };
  const high = (x) => rounds.reduce((most, c) => Math.max(most, c.r2 - (x - c.x) ** 2), 0), who = (x) => rounds.reduce((best, c) => (c.r2 - (x - c.x) ** 2 > best.r2 - (x - best.x) ** 2 + 1e-9 ? c : best));
  const corners = [];
  const M = 720;
  for (let i = 0; i < M; i++) {
    const a = who(i / M - 0.4871), b = who((i + 1) / M - 0.4871);
    if (a === b || Math.abs(a.x - b.x) < 1e-7) continue;
    corners.push((b.x * b.x - a.x * a.x - b.r2 + a.r2) / (2 * (b.x - a.x)));
  }
  const bare = corners.length ? corners.filter((x) => !(high(x) > 1e-6)) : [0.49];
  if (bare.length) return { open: bare.map(foot) };
  // (up is out of the cell here and towards the eye, so a height is the log of a distance with its sign turned)
  const round = roundOf(corners, 1), side = (x) => -Math.sqrt(high(x - Math.floor(x + 0.5))), { arms, leaves, eye } = outlinesOf(round, k, round.unit / SIXTH, side, 3);
  const pt = ([x, y]) => { const q = x * x + y * y; return [x / y, (1 - q) / (2 * y), (1 + q) / (2 * y)]; }, lay = (outline, ink) => strandOf(outline.map(([l, x]) => pt([x, Math.max(1e-3, -l)])), ink);
  // (one turn of the horocycle, up as far as anybody looks, and a hair wider than it is)
  const low = -eye, wide = 0.502, side_ = (x, from, to) => ({ len: 2, at: (v) => pt([x, low * Math.exp(HORN * (from + (to - from) * v))]) }), along = (y, from, to) => ({ len: 2, at: (v) => pt([from + (to - from) * v, y]) });
  const top = curveFill([along(low, wide, -wide), side_(-wide, 0, 1), along(low * Math.exp(HORN), -wide, wide), side_(wide, 1, 0)], TRISKELE_INKS.eye);
  return Object.assign([...leaves.map((o) => lay(o, TRISKELE_INKS.leaf)), ...arms.map((o) => lay(o, TRISKELE_INKS.arm)), Object.assign(top, { light: 'cut', top: 50 })], { places: corners.map((x) => pt([x, Math.sqrt(high(x))])) });
}

// ---- which points are eyes, and what stands about each

const isIdeal = (b) => b.kind === 'cusp' || b.kind === 'horn', onMirror = (b) => b.kind === 'corner' || b.kind === 'horn';
const undo = (kind, T) => {
  if (kind === 'H') return inv(T);
  const [a, b, x, c, d, y, e, f, g] = T;
  if (kind === 'S') return [a, c, e, b, d, f, x, y, g];
  const D = a * d - b * c;
  return [d / D, -b / D, (b * y - d * x) / D, -c / D, a / D, (c * x - a * y) / D, 0, 0, 1];
};
/** How many tiles a walk may take. (Where a surface is long and thin its cells are too.) */
const MOST_TILES = 2500;
/** Every copy of an eye near the place p of the model: [which badge, where]. A cusp's as a place on the light cone, whose horocycle has the length 1. */
function around(model, badges, p, far) {
  if (badges.copies) return badges.copies.map((c) => [c.n, c.p]);
  const got = playableNearH(model, p, far, MOST_TILES);
  if (!got) return null;
  const out = [], by = new Map(badges.map((b, i) => [b.key, i]));
  for (const c of got.cones) if (by.has('f' + c.f)) out.push([by.get('f' + c.f), c.p]);
  for (const c of got.corners) if (by.has('k' + c.k)) out.push([by.get('k' + c.k), c.p]);
  for (const c of got.ideal) out.push([by.get('f' + c.f), c.X]);
  for (const c of got.tips) out.push([by.get('k' + c.k), c.X]);
  const { geo, st } = model;
  if (badges.some((b) => b.tile) || geo.open) {
    const tiles = tilesAroundPoint(geo, p, far + 0.35, MOST_TILES);
    if (!tiles) return null;
    // (a funnel has no eyes. The pattern ends at its cuff, as if the eye's own mirror image stood beyond it: the number -1)
    const meta = geo._sceneMeta || getSceneMeta(geo, st);
    for (const t of geo.open ? tiles : []) for (const e of meta[t.y].activeEnds) if (e.kind === FUNNEL) {
      const n = apply(t.M, e.n), d = 2 * form.H(p, n);
      if (Math.abs(d) > 1e-6) out.push([-1, p.map((x, i) => x - d * n[i])]);
    }
    badges.forEach((b, i) => { if (b.tile) for (const t of tiles) if (t.y === b.tile.y && t.par === b.tile.par) out.push([i, apply(t.M, b.tile.c)]); });
  }
  return out;
}
/**
 * A cell where the eyes do not end one. In a strip they stand in a row or two, which lie along x, and a cell is as wide as it is long. A rosette has
 * one eye, and arms so many that it has five at least. On a ball with two eyes, at its poles, both have the equator for a side, and
 * their arms come to the same places of it.
 */
function endedCell(model, badges, eyes, i, back) {
  const { kind } = model, b = badges[i], is = new Set(eyes), others = (badges.copies || []).filter((c) => is.has(c.n)).map((c) => apply(back, c.p)), next = others.filter((q) => (kind === 'S' ? 1 - q[2] : Math.hypot(q[0], q[1])) > 1e-5);
  const even = (m, from, R) => ({ corners: Array.from({ length: m }, (_, j) => from + (TAU * j) / m), far: R, side: () => R }), atLeast = (n) => n * Math.ceil(5 / n);
  if (kind === 'E') {
    if (!next.length) return model.st.rosette ? even(atLeast(b.order), 0, 1.5) : null;
    // (as if the strip lay in a plane full of them, as far apart as its eyes are along it, or ∗•'s two in a plane of squares)
    const s = next.reduce((least, q) => Math.min(least, Math.hypot(q[0], q[1])), Infinity), p = posOf(b.home), beside = (x, y) => apply(back, [p[0] + x, p[1] + y, 1]);
    return cellOf('E', [...next, beside(0, s), beside(0, -s), ...(model.st.rosette ? [beside(s, 0), beside(-s, 0)] : [])]);
  }
  if (!next.every((q) => q[2] < -1 + 1e-6)) return null;
  // (a turn that also changes the poles goes half as far as one that does not)
  const home = badges[eyes[0]].home, from = apply(back, [home[0], home[3], home[6]]), crossed = /x/.test(model.st.key || model.st.sig || ''), lone = !next.length && b.order === 1 && !crossed && !/\*/.test(model.st.key || model.st.sig || '');
  return lone ? null : even(crossed ? 2 * b.order * Math.ceil(3 / b.order) : atLeast(b.order), Math.atan2(from[1], from[0]), 1);
}
/** The cell of each eye, where the badges of the numbers `eyes` are eyes: as pieces ready to lay, or what they are like. */
function cellsOf(model, badges, eyes, lay) {
  const { kind } = model, is = new Set(eyes), out = [], deep = new Map();
  // (a cone point can stand so high up in a cusp that the horocycle of length 1 is below it: then the cusp begins above that)
  for (const i of eyes) if (isIdeal(badges[i])) {
    const { home } = badges[i], back = inv(home), near = around(model, badges, posOf(home), 1.6) || [];
    deep.set(i, near.reduce((m, [n, q]) => { if (n < 0 || !is.has(n) || isIdeal(badges[n])) return m; const c = apply(back, q); return Math.max(m, 0.8 / (c[1] + c[2])); }, 1));
  }
  for (const i of eyes) {
    const b = badges[i], back = undo(kind, b.home), p = posOf(b.home);
    const k = onMirror(b) ? 0 : WIND, seen = (near) => near.filter(([n]) => n < 0 || is.has(n)).map(([n, q]) => { const c = apply(back, q), d = deep.get(n); return d > 1 ? c.map((x) => d * x) : c; }), off = (q) => (kind === 'S' ? 1 - q[2] : Math.hypot(q[0], q[1]));
    const built = (others) => (isIdeal(b) ? aboutCusp(others.filter((q) => q[1] + q[2] > 1e-6 * q[2]), k, deep.get(i)) : cellOf(kind, others.filter((q) => off(q) > 1e-5), kind === 'H' && !badges.copies));
    let cell = null, others = [];
    if (kind !== 'H' || badges.copies) cell = built(seen(around(model, badges, p, 9)));
    else {
      // So many neighbors that they close it. Then it is right if no eye is nearer to one of its corners than its own is, and where one is, that
      // one cuts it. (A disc about the eye that held all who can have a say would be twice as wide, with the square of the copies in it.)
      const turns = isIdeal(b) || onMirror(b) ? 1 : b.order, valueOf = (c) => (isIdeal(b) ? deep.get(i) * (c[1] + c[2]) : c[2]);
      // (the same one in all its turns about the eye, or along a cusp in the turns next to it)
      const turned = (q) => (isIdeal(b)
        ? [-2, -1, 0, 1, 2].map((s) => { const up = q[1] + q[2], low = q[2] - q[1] + 2 * s * q[0] + s * s * up; return [q[0] + s * up, (up - low) / 2, (up + low) / 2]; })
        : Array.from({ length: turns }, (_, i) => { const a = (TAU * i) / turns, x = Math.cos(a), y = Math.sin(a); return [x * q[0] - y * q[1], y * q[0] + x * q[1], q[2]]; }));
      /** Who is nearer to the place c than the eye is: the next ones to cut its cell, in all its turns. */
      const cutters = (c) => {
        const own = valueOf(c), before = others.length;
        for (const q of seen(around(model, badges, apply(b.home, c), Math.acosh(Math.max(1, own)) + 1e-3) || [])) {
          if (-form.H(c, q) >= own * (1 - 1e-7)) continue;
          for (const o of turned(q)) if (!others.some((x) => Math.hypot(o[0] - x[0], o[1] - x[1], o[2] - x[2]) < 1e-6 * o[2])) others.push(o);
        }
        return others.length > before;
      };
      others = seen(around(model, badges, p, 1) || []);
      for (let round = 0; round < 40; round++) {
        cell = built(others);
        if (!cell) break;
        if (cell.open) {
          // (out that way until somebody is met)
          const met = cell.open.filter((way) => { for (const d of [0.7, 1.4, 2.1, 2.8, 3.5, 4.2, 5, 5.8]) if (cutters(way(d))) return true; return false; });
          if (!met.length) { cell = null; break; }
        } else if (!cell.places.slice(0, Math.ceil(cell.places.length / turns) + (turns > 1 ? 1 : 0)).filter(cutters).length) break;
      }
      if (cell?.open) cell = null;
    }
    if (cell && lay && !isIdeal(b)) cell = aboutPoint(kind, cell, b.at, k);
    if (!cell && kind !== 'H') { const got = endedCell(model, badges, eyes, i, back); if (got) cell = lay ? aboutPoint(kind, got, b.at, k) : got; }
    if (!cell) return null;
    out.push(cell);
  }
  return out;
}
/**
 * Which badges of a surface are its eyes. Where it has one shape alone, those with which the number of arms is nearest to six
 * everywhere, and few of them. Where it has Lengths, all of them in the hyperbolic plane, and the first in the flat one, whose copies
 * are a lattice: so that no slide and no shape that came first has a say in it. null: their cells run out for ever.
 */
const chosen = new Map();
function eyesOf(model, badges, word) {
  const { kind, st } = model, all = badges.map((_, i) => i), rigid = kind === 'S' || (kind === 'E' ? !badges.some((b) => b.order === 1) && badges.some((b) => b.order > 2) && !st.frieze : badges.length === 3 && !Object.keys(st.cuts || {}).length);
  if (!rigid) { const eyes = kind === 'E' && !st.frieze ? [0] : all; return cellsOf(model, badges, eyes, false) ? eyes : null; }
  if (chosen.has(word)) return chosen.get(word);
  const must = all.filter((i) => isIdeal(badges[i])), may = all.filter((i) => !isIdeal(badges[i]));
  let best = null, least = Infinity;
  for (let m = 0; m < 1 << may.length; m++) {
    const eyes = [...must, ...may.filter((_, i) => (m >> i) & 1)].sort((a, b) => a - b), cells = eyes.length ? cellsOf(model, badges, eyes, false) : null;
    if (!cells) continue;
    const cost = Math.sqrt(cells.reduce((s, c) => s + (c.corners ? Math.log(c.corners.length / 6) ** 2 : 0.2), 0) / cells.length) + 0.2 * eyes.length
      // (as many arms would meet at a point of a high order that is none)
      + 0.5 * may.reduce((s, i) => s + (eyes.includes(i) ? 0 : Math.max(0, Math.log(badges[i].order / 3))), 0);
    if (cost < least - 1e-9) [best, least] = [eyes, cost];
  }
  chosen.set(word, best);
  return best;
}

const keyOf = ({ kind, st }) => (kind === 'H' ? 'H' + shapeKey(st) : [kind, st.key, st.len, st.tw, st.n, (st.pair || []).join(''), (st.other || []).join('')].join(':'));
/** A surface of one shape, by what its points are. */
const wordOf = ({ kind, st }, badges) => (kind === 'H' ? 'H' + badges.map((b) => b.key + b.kind + b.order).join('/') : kind + st.key + ':' + (st.n || ''));
function made(model) {
  const key = keyOf(model);
  if (model._triskele?.key === key) return model._triskele;
  const badges = badgesOf(model), eyes = badges.length ? eyesOf(model, badges, wordOf(model, badges)) : null;
  return (model._triskele = { key, badges, eyes, entries: null });
}
/** Has a surface cells all over, for the pattern to stand in? One that runs out for ever has none. */
export const hasTriskele = (model) => !!model && model.kind !== 'B' && !!made(model).eyes;

/** An entry for each feature, as prints.js has them: an array (flat, round), or by the feature's key. */
export function triskeleOf(model) {
  if (!model || model.kind === 'B') return [];
  const got = made(model);
  if (got.entries) return got.entries;
  const byKey = new Map(), cells = got.eyes && cellsOf(model, got.badges, got.eyes, true);
  cells?.forEach((strands, i) => {
    const b = got.badges[got.eyes[i]], list = byKey.get(b.key) || byKey.set(b.key, Object.assign([], { reach: 0 })).get(b.key);
    for (const s of strands) { s.reach = model.kind === 'H' ? Math.acosh(Math.max(1, Math.min(s.top, 50))) : model.kind === 'E' ? Math.max(...s.map((p) => Math.hypot(p[0], p[1]))) : Math.max(...s.map((p) => Math.acos(Math.max(-1, Math.min(1, p[2]))))); list.push(s); list.reach = Math.max(list.reach, s.reach); }
  });
  const entryAt = (key) => { const list = byKey.get(key) || []; return Object.assign(list, { strands: true, reach: list.reach || 0 }); }, feats = featuresOf(model);
  if (model.kind === 'H') {
    got.entries = {};
    for (const x of feats) got.entries[x.key] = entryAt(model.st.elementary ? x.i : x.key);
    for (const key of byKey.keys()) if (typeof key === 'string') got.entries[key] = entryAt(key);
  } else got.entries = feats.map((x) => entryAt(x.i));
  return got.entries;
}
