// band-line.js — which line of a surface the band (chart.js) is laid on, and how the picture is brought to it.
//
// His note of Sat 12 Dec 2026, 22:03, on `of`: "Maybe there is a surface uniquely suited for OF, symmetry". A funnel's
// symmetry is the going round it, a slide along its waist. With the waist for the band's middle line that slide is a slide
// of the whole sheet: the picture is a frieze, the funnel's empty side above its waist and the pattern below.
//
// The line, the first of these that the surface has:
//   funnel   the waist of an open funnel (of a half-funnel: the line its two mirrors stand on)
//   cut      the waist of its shortest cut that closes up
//   mirror   a mirror along which the pattern repeats within MIRROR_MOST, the one with the shortest repeat
//   loop     the line of its shortest closed loop
//   middle   no loop at all (a cone or a cusp, and one funnel): the line across the middle of the picture
// Everything is told in the coordinates of the picture as it stands: { kind, n (the line, its normal to the side that is to
// be up), len (the repeat along it; 0: none), off (how far from the middle) }.

import { I3, ORIGIN, apply, dist, footOn, frameAt, frameToward, inv, mcross, mdot, mul, mulAll, neg, rot, toOrigin, turnAbout, tx, unitPt } from './hyp.js';
import { closedLines, funnelAt, funnelled, isFunnel, isHalfFunnel, stepOf } from './tree.js';
import { stepsTo, wayTo } from './tile-locate.js';
import { rootTile } from './tile-walk.js';
import { axisOf } from './weave.js';
import { scene } from './pattern.js';
import { settle, shift } from './model.js';
import { combine3, wrapTurn } from './gl-math.js';

/** Two lines this near are one (the larger of the differences of their normals, for lines near the middle). */
const SAME = 1e-4;
/** The longest repeat of a mirror that is taken: a square picture, a phone's, shows pi of the strip, and a whole repeat is to be in sight (a mirror of *552 repeats after 5.9, its shortest loop after 1.5). */
const MIRROR_MOST = 3.1;
const offOf = (n) => Math.abs(Math.asinh(n[2]));
const sameLine = (a, b) => {
  const most = SAME * (1 + Math.abs(a[2])), is = (way) => Math.abs(a[2] - way * b[2]) < most && Math.abs(a[0] - way * b[0]) < most && Math.abs(a[1] - way * b[1]) < most;
  return is(1) || is(-1);
};
/** Is the plane just beyond the line, on the side its normal shows, an open funnel? */
const opens = (geo, n) => !!funnelAt(geo, unitPt(combine3(Math.cosh(0.08), footOn(ORIGIN, n), Math.sinh(0.08), n)));

/** The lines of the surface that a shorter look finds, then a longer one: 237 has a few hundred copies of its piece in 3.4 and five thousand in 5.5. */
const REACH = [2.4, 3.4, 4.4, 5.5, 7];
/** How far from its own middle the surface's piece goes, where it is one piece (a triangle's, its double's); more than any look for the rest. */
const cellOf = (geo) => (geo.hc && geo.hc.length === 1 ? geo.hc[0].radius : 9);
/** How far a look must go for every loop of the length len that passes the piece. */
const reachFor = (geo, len) => 2 * Math.asinh(Math.sinh(len / 2) * Math.cosh(Math.min(4, cellOf(geo) + 0.1)));

/** The mirrors near the middle of the picture, as lines. */
function wallsOf(near) {
  const out = [];
  for (const s of near.segs || []) {
    const a = s.a || s[0], b = s.b || s[1];
    if (!a || !b || !(dist(a, b) > 1e-6)) continue;
    const t = mcross(a, b), q = mdot(t, t);
    if (q > 1e-18) { const k = 1 / Math.sqrt(q); out.push([t[0] * k, t[1] * k, t[2] * k]); }
  }
  for (const l of near.lines || []) if (l.mirror) out.push(l.n);
  return out;
}

/**
 * The surface's lines of the first kind it has, near the middle of the picture; all of one length, but for funnels'. Their
 * `loops`: every closed line the look has found, of any kind.
 */
export function bandLines(model) {
  const { st, geo } = model;
  if (st.elementary) {
    const n = apply(st.view, [0, 1, 0]), up = n[1] < 0 ? neg(n) : n;
    const only = [{ kind: 'funnel', n: up, len: st.cuts[1].len, off: offOf(up) }];
    return Object.assign(only, { loops: only });
  }
  const open = funnelled(st), cutIds = Object.keys(st.cuts).filter((c) => !isFunnel(st, c) && !isHalfFunnel(st, c));
  const mirrored = !!st.mirrorDouble || (st.B || 0) > 0 || (st.corners || []).length > 0;
  // (an address rounds a surface's lengths to five places: loops that are as long as each other are told so for all that)
  const shortest = (list) => { const least = Math.min(...list.map((l) => l.len)); return list.filter((l) => l.len < least + 2e-4 * (1 + least)); };
  const least = (list) => (list.length ? Math.min(...list.map((l) => l.len)) : Infinity);
  let near = null, walls = null, loops = [];
  const pick = () => {
    if (open) {
      const out = [];
      for (const l of loops) { const a = opens(geo, l.n), b = opens(geo, neg(l.n)); if (a || b) out.push({ kind: 'funnel', ...l, n: a ? l.n : neg(l.n), both: a && b }); }
      return out;
    }
    if (cutIds.length) return loops.filter((l) => near.lines.some((q) => q.c !== undefined && cutIds.includes(String(q.c)) && sameLine(q.n, l.n))).map((l) => ({ kind: 'cut', ...l }));
    if (mirrored) return loops.filter((l) => l.len <= MIRROR_MOST && walls.some((w) => sameLine(w, l.n))).map((l) => ({ kind: 'mirror', ...l }));
    return loops.map((l) => ({ kind: 'loop', ...l }));
  };
  const look = (reach) => {
    loops = closedLines(geo, reach).map((l) => ({ n: l.n, len: l.len, off: offOf(l.n) }));
    if (!open && (cutIds.length || mirrored) && !near) { near = scene(model, cutIds.length ? 3.6 : 2.6, { cache: false }); walls = wallsOf(near); }
    return pick();
  };
  let got = [], went = 0;
  for (const reach of REACH) {
    if (reach === 7 && !open && loops.length) break;                 // (only for a surface that shows no loop nearer)
    got = look(reach); went = reach;
    if (got.length) break;
  }
  const told = (list) => Object.assign(list, { loops });
  if (!got.length) return told(shortest(loops).map((l) => ({ kind: 'loop', ...l })).filter((l) => Number.isFinite(l.len)));
  // (a longer look may find a shorter loop, whose nearest copy lies to the side)
  const full = Math.min(5.5, reachFor(geo, least(got)));
  if (full > went + 1e-9) got = look(full);
  return told(open ? got : shortest(got));
}

/** The line that lies level and nearest the middle of the picture: one of the surface's kind, or else any closed line; null where there is none. */
function levelLine(model, tol = 2e-4) {
  const found = bandLines(model);
  for (const list of [found, found.loops || []]) {
    let best = null;
    for (const l of list) if (Math.abs(l.n[0]) <= tol * Math.hypot(1, l.n[2]) && (!best || l.off < best.off)) best = l;
    if (best) return best;
  }
  return null;
}

/** The line the band is opened on: the nearest to the middle of the picture as it stands, or a line across the middle. */
export function bandLineOf(model) {
  // (the nearest; of two as near, the one that is the more level as the picture stands, then the one above: no toss)
  const score = (l) => [l.off, Math.abs(l.n[0]) / Math.hypot(l.n[0], l.n[1]), -l.n[1], -l.n[0]];
  let best = null, at = null;
  for (const l of bandLines(model)) { const s = score(l); let k = 0; while (at && k < 3 && Math.abs(s[k] - at[k]) < 1e-3) k++; if (!best || s[k] < at[k]) { best = l; at = s; } }
  return best || { kind: 'middle', n: [0, 1, 0], len: 0, off: 0 };
}

/** The motion that lays the line level, `depth` under the middle of the picture, the foot of the middle's perpendicular in its middle. */
export function layLevel(n, depth = 0) {
  const foot = footOn(ORIGIN, n), along = mcross(n, foot);          // (walked so that n is to its left: up)
  const F = frameAt(foot, along), c = Math.cosh(depth), s = Math.sinh(depth);
  return mul([1, 0, 0, 0, c, -s, 0, -s, c], inv(F));
}

/**
 * The motion that stands the picture on the band: its line in the middle, level, the open side up. A line with no open side,
 * or with two (22f, whose waist runs through both its cone points), has two ways up: the one that turns the picture less is
 * taken. null: it stands so already.
 */
export function toBandView(model) {
  const l = bandLineOf(model);
  let S = layLevel(l.n);
  if (l.kind !== 'funnel' || l.both || model.st.elementary) { const T = layLevel(neg(l.n)); if (turnIn(T) < turnIn(S) - 1e-9) S = T; }
  const still = Math.max(...S.map((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0))));
  return still < 1e-9 ? null : S;
}
/** What stood a surface on the band last, by its geometry, which is made anew with a length or a twist: Reload asks again at every press, from the same view of home, and on ∗239 the looking takes 18 ms. */
const stood = new WeakMap();
/** Stand a model that nothing is drawn from yet on the band (page-load.js, as a surface opens; page-places.js, centre); the motion made, or null. */
export function standOnBand(model) {
  if (!model || model.kind !== 'H') return null;
  const from = [model.st.root, ...model.st.view], was = stood.get(model.geo);
  const S = was && was.from.every((x, i) => x === from[i]) ? was.S : toBandView(model);
  stood.set(model.geo, { from, S });
  if (!S) return null;
  shift(model, S);
  if (!model.st.elementary && apply(model.geo.M[model.st.root], model.geo.hex[model.st.root].centre)[2] >= Math.cosh(2.2)) settle(model);
  return S;
}
const turnIn = (M) => Math.abs(Math.atan2(M[3] - M[1], M[0] + M[4]));
/** The line n with that side up which turns the picture the less as it is laid level. */
export const nearerWayUp = (n) => (turnIn(layLevel(neg(n))) < turnIn(layLevel(n)) - 1e-9 ? neg(n) : n);
/** The one closed line of a surface that is all funnel (chart.js, isAllFunnel), as it lies in the picture, by its normal: to the last digit that the tile has. */
function waistOf({ st, geo }) {
  if (st.elementary) return apply(st.view, [0, 1, 0]);
  const { y, M } = rootTile(geo), side = geo.hex[y].end.find(({ kind }) => kind === 'cuff');
  return side && apply(M, side.n);
}
/** The repeat of such a surface along that line, in the plane's unit: its one cut's Length, on 22f twice the way between its two points of order two. */
export const waistLength = ({ st }) => Object.values(st.cuts)[0].len;
/** So near level a line lies that is level but for the digits that a way along it has cost, and what goes by it is held to. */
const ALL_BUT_LEVEL = 1e-3;
/**
 * A slide of such a surface by `t` along its line, for the geodesic strip, whose own line that is: with it the line is laid level again, to the last digit. What it is off by grows e times as large with every unit of the way: 22f, whose picture is told by its
 * tiles, had its line lean by half a degree after 33 units, and after two more it was out of the picture. (One that stands otherwise, in the midst of a turn that Play makes about a point of the line, stays as it stands.)
 */
export function slideLevel(model, t) {
  const S = tx(t), n = waistOf(model), at = n && apply(S, n);
  return at && Math.abs(at[0]) + Math.abs(at[2]) < ALL_BUT_LEVEL ? mul(layLevel(nearerWayUp(at)), S) : S;
}
/**
 * The part f of the way to the line n lying level across the middle of the picture, as a cut's target goes there: the foot
 * of the middle's perpendicular comes to the middle, and the picture turns about the middle as it comes. All of it at 1.
 */
export function layPart(n, f) {
  const S = layLevel(n);
  if (f >= 1) return S;
  const foot = footOn(ORIGIN, n), d = dist(ORIGIN, foot), F = d > 1e-9 ? frameToward(ORIGIN, foot) : frameAt(ORIGIN, [1, 0, 0]);
  const slide = (t) => mul(mul(F, tx(-t)), inv(F)), T = mul(S, inv(slide(d)));   // (T: what is left to do once the foot is in the middle, a turn about it)
  return mul(rot(f * Math.atan2(T[3], T[0])), slide(f * d));
}

/**
 * The line that the picture is upright by, the one that lies level under the middle or over it (levelLine): { depth, n }, how far the middle stands above it (a minus: below), and its normal, up. Where none does the strip's own middle line serves: 0, and null.
 */
export function bandStandsBy(model) {
  const l = levelLine(model), up = l ? Math.sign(l.n[1] || 1) : 1, d = l ? -Math.asinh(l.n[2]) * up : 0;
  return { depth: Math.abs(d) < 1e-6 ? 0 : d, n: l && (up < 0 ? neg(l.n) : l.n) };
}
export const bandDepthOf = (model) => bandStandsBy(model).depth;

/** So far beside where it should lie, by its normal and as a part of that, a line is still the one that a hand slides along. */
const STILL = 1e-3;
/** So many tiles are kept of a line's way: a closed one comes by some ten at one height. */
const TILES = 400;
/**
 * The line that the band's picture stands by, held to the pattern's own while a hand slides that along. Such a slide leaves the line level but for the last digit, and what it is off by grows e times as large with every unit of the way: after 34 units, 9,200 px of two fingers on a trackpad, the line of 22f leaned by a
 * degree, and after forty the picture lay on its side (until Wed 30 Dec 2026, on every surface that is told by its tiles). But the line is closed: after its length the picture is told from the tile that it was told from before, and there the line lies as it lay. So its place is kept for each tile that it comes to, and
 * whenever the picture stands on one of those again the line is brought back to that, by less than one can see. Nothing is looked for. So it is the same for every kind of line, and wherever a hand has slid the picture up or down since: the line that it stands by may be far below the window by then, and what is level in the
 * picture goes by it all the same.
 *   is(model, n)         the picture stands by the line with that normal, as the pattern has it
 *   back(model, depth)   the motion that brings it back to where it belongs, level and so far under the middle; null: it lies there, or is on this tile for the first time
 */
export function createLineKept() {
  let geo = null, places = new Map(), many = 0;
  // (a tube has one tile, laid along its line by whole lengths: its line is the middle of that)
  const tileOf = ({ st, geo: { M } }) => (st.elementary ? st.view : M[st.root]), OWN = [[0, 1, 0]];
  const forget = (model) => { geo = model.geo; places = new Map(); many = 0; };
  const keep = (model, n) => { const { root } = model.st; if (++many > TILES) { places = new Map(); many = 1; } places.set(root, [...(places.get(root) ?? []), apply(inv(tileOf(model)), n)]); };
  const is = (model, n) => { forget(model); if (n) keep(model, n); };
  function back(model, depth) {
    if (geo !== model.geo) forget(model);
    const M = tileOf(model), want = [0, Math.cosh(depth), -Math.sinh(depth)], off = (n) => Math.max(...want.map((v, i) => Math.abs(n[i] - v)));
    // (a half turn about a point of it takes the line onto itself, the other side up)
    const near = (model.st.elementary ? OWN : places.get(model.st.root) ?? []).flatMap((at) => { const n = apply(M, at); return [n, neg(n)]; }).find((n) => off(n) < STILL * want[1]);
    if (!near) { keep(model, want); return null; }
    return off(near) > 1e-13 * want[1] ? layLevel(near, depth) : null;
  }
  return { is, back };
}

/** Play on the band goes along the line the picture stands by while it lies this near the middle. */
const PLAY_NEAR = 0.9;
/**
 * What Play slides the band's sheet along: { F (a frame on the line, its heading to the left, as the pattern goes), Fi, len }.
 * The line of the surface that lies level nearest the middle, where one is within PLAY_NEAR: after its repeat the picture is
 * as it was. Farther down in the pattern a slide along it would turn what is in the middle round: there the whole sheet goes
 * level along the strip's own middle line, and nothing repeats (len 0).
 */
export function bandPlayLine(model) {
  const l = levelLine(model), best = l && l.off <= PLAY_NEAR ? l : null;
  const n = best ? best.n : [0, 1, 0], foot = footOn(ORIGIN, n), t = mcross(foot, n), s = t[0] > 0 ? -1 : 1;
  const F = frameAt(foot, [s * t[0], s * t[1], s * t[2]]);
  return { F, Fi: inv(F), len: best ? best.len : 0 };
}

/**
 * On the geodesic strip that line is the strip's own, level through the middle wherever a hand has slid the surface, and on a tube's ring it is the waist, level at the top: the frame on it whose heading is F's way.
 * (Told by what the hand has made, as elsewhere, it is off by e times as much with every unit of the way: three throws in a row along the line, forty units, and Play tipped 22f's picture over.)
 */
export function stripPlayLine(F) { const G = frameAt(ORIGIN, [F[0] < 0 ? -1 : 1, 0, 0]); return { F: G, Fi: inv(G), d: 0 }; }

// The line as it is seen from the place in the middle of the pane, `at`: `way`, the direction in which its nearest point lies, radians, and `far`, how far off that is (less than 0: the other way). A line is level where its way is
// across the strip.

/**
 * Which line of the surface the picture stands by, the one that is seen so from `at`. A cut's, a mirror's or a funnel's is the side of a tile: { steps, those to that tile from the one that the picture is told from (tree.js, stepOf);
 * end, which of its three ends the line is; sign, 1 or -1, by which its normal shows away from `at`; cut, whose line it is }. Any other is a loop's: { round, the steps once round it, sign }. null: no closed line lies so. It is asked
 * before a slider changes the surface, for by those steps the line is known whatever the slider makes of it, and however far it goes at once.
 */
export function levelLineIs({ geo }, at, way, far) {
  const A = toOrigin(at), c = Math.cos(way), s = Math.sin(way), goal = apply(inv(A), [Math.sinh(far) * c, Math.sinh(far) * s, Math.cosh(far)]);
  /** That sign of a line which lies so, by its normal in the picture; 0 for another line. */
  const liesSo = (n) => { const [a, b, d] = apply(A, n), along = a * c + b * s, sign = along < 0 ? -1 : 1; return Math.abs(b * c - a * s) > 1e-3 * Math.abs(along) || Math.abs(Math.asinh(sign * d) - far) > 1e-3 ? 0 : sign; };
  let line = null;
  const steps = stepsTo(geo, rootTile(geo), goal, ({ y, M }) => {
    for (const [end, { kind, n }] of geo.hex[y].end.entries()) {
      const sign = kind === 'cuff' && liesSo(apply(M, n));
      if (!sign) continue;
      line = { end, sign, cut: String(geo.st.pants[y][end].c) };
      return [];
    }
    return null;
  }, 200);
  return steps ? { steps, ...line } : loopThere(geo, liesSo);
}
/**
 * A surface that he cuts on the band stands there by the loop that it was opened on, and in four of ten cuts that is not the new cut's line. (Not held, it has the picture of 3333 lean by 14 degrees at a Length of 1 more and by 45 at
 * a quarter of a Twist, and Play finds no line there after whose repeat the picture is as it was. Found Mon 28 Dec 2026)
 */
function loopThere(geo, liesSo) {
  const { y, M } = rootTile(geo);
  for (const reach of REACH.slice(2)) for (const { n, len } of closedLines(geo, reach)) {
    if (!liesSo(n)) continue;
    const foot = footOn(ORIGIN, n), F = frameAt(foot, mcross(n, foot)), round = wayTo(geo, y, mulAll(inv(M), F, tx(len), inv(F), M)), it = round && loopLine(geo, round), sign = it && liesSo(it);
    return sign ? { round, sign } : null;
  }
  return null;
}
/** The line of the loop that these steps go round, by its normal in the picture. (From middle to middle: the origin of a long tile's own frame lies far off it) */
function loopLine(geo, round) {
  const { y, M } = rootTile(geo);
  let t = { y, par: 0, Mc: I3 };
  for (const via of round) { const next = stepOf(geo, t.y, t.par, via); t = { ...next, Mc: mul(t.Mc, next.Mc) }; }
  const axis = axisOf(t.Mc);
  return axis && apply(mul(M, geo.C[y]), axis.n);
}
/** The line of a tile's side, the same way. */
function sideLine(geo, steps, end) {
  let t = rootTile(geo);
  for (const via of steps) { const { y, par, M } = stepOf(geo, t.y, t.par, via); t = { y, par, M: mul(t.M, M) }; }
  return apply(t.M, geo.hex[t.y].end[end].n);
}
/**
 * The surface has changed under the picture (a slider), and what stood in the middle stands there still (slider-hold.js): { S, the turn about `at` that has that line lie the same way again, or null where it does; far, how far off
 * it is now }. So the line stays level. One that runs through the middle stays there while its length grows, and one that lies off it comes nearer or goes away. (Until Sun 27 Dec 2026 the line was held as far off as it was, and what
 * stood in the middle went up or down for it.)
 */
export function heldLevel({ geo }, { steps, end, round, sign }, at, way) {
  const [a, b, d] = apply(toOrigin(at), round ? loopLine(geo, round) : sideLine(geo, steps, end)), turn = wrapTurn(way - Math.atan2(sign * b, sign * a));
  return { S: Math.abs(turn) > 1e-12 ? turnAbout(at, turn) : null, far: Math.asinh(sign * d) };
}
