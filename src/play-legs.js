// play-legs.js — the legs of a way of Play, each from one place to the next one like it, and in what time Play goes there: so that
// the print is there as it was here.
//
// His note of Sun 27 Dec 2026, 20:27, of ∗642's Jets: "If I go at speed one and I select the dot to go to the next six center, the
// time to get to it at speed one should be exactly one period … when I have the flower blooming, I want every time I switch, it
// switches from one to another, and they both bloom in the center of the screen".
//
//   createPlayLegs(…) → { paceOf, leastOf, sincePlace, afterPlace, keepStep, forget, freeFar }
//     paceOf(line, rate)   the pace at which the way is gone along here, at so many times speed 1, and that a part of it; 0 where it has no next place. The legs are kept with the line, `legs`:
//                        list       those of one round, in their order: { way, time }, the way in the slide's own units, the time in seconds at speed 1; null: it has none
//                        k, left    which of them the picture is on, and how much of its way is left
//                        every      how often the print is in bloom at such a place, seconds
//                        bloom      a time of the print's own clock at which it is so at the end of this leg; NaN: nothing opens there
//                        tempo      how fast it is gone along at each place of them (play-tempo.js)
//     leastOf(line)    the pace that a dot of a ball's dial goes at the least where it has no legs, at speed 1 and a zoom of 1; 0: it goes by the pixels alone
//     sincePlace(q, p) how long ago the slide of a plane or of a hyperbolic surface left a place, or how long until it is at one, less than 0, whichever is nearer: { secs, isIt }, seconds at speed 1, and is that place the point p of the picture? null: it goes from no place to another
//     afterPlace(line, secs, rate, gone)   where a slide along the line is so long after it left its place: { far, rest }, how far on from there (less than 0: before it), and how long until the next one comes; null: the line leads to none. gone: how far on the picture stands
//     keepStep(q, …)   the pace of a slide that goes, frame by frame: so that it is at each place as the print is in bloom there
//     forget(q)        its legs are looked for anew: a hand has moved the picture, it goes along another way, the print is another one
//     freeFar(line)    the same line with no legs, to be gone along by the pixels, where it lies far beside the middle
//   alongLine(m, line)   a picture of its own that goes along a hyperbolic way
//
// The places are the points of one kind that the way leads over, all of them in the whole of its length: those of the point in the
// middle, or of the one of the highest order; and along a ball's way from center to center those that it names (play-ball.js). Any symmetry of the surface may lead from one to the next, a mirror too: on ∗732 a
// mirror meets a seven twice in its length. Where it leads over none, they are those that it leads past, on the one side, and each is
// in bloom as it passes the middle; and where there is none near it either, the leg is the way's own length. A turn's leg is the
// angle after which the picture is itself, and it takes one period whatever the turn costs in time: so he had asked for it on 16 Dec, and so Orbiflow Mini has it.
//
// The time is a period of the print (where time by itself moves the colours one round of it, for a flower opens with each: a beat), by its own account of when it is in bloom at each of the two places (page-tact.js), and so
// with the offset between them that "Time + Color" gives them: half a period, where the next flower opens half a period after this
// one, and between a half and one and a half whatever it is. (Where the way leads over the places at two distances by turns, as at a
// mirror's corner of odd order, Play goes the longer way faster: "the time to get to it … should be exactly one period".) A dot that
// leads far takes some whole periods more, so that Play does not race, and so does a leg that is more than twice as long as another.
//
// At another speed each leg takes its part of that time, to within a picture (play-tempo.js). The print has a clock of its own, which no speed changes. So where all flowers open together one is open in the middle at each place at a half and a third of the speed,
// at each second one at 2 and at each fourth at 4: Play finds its step at every speed at which the two come round together (stepsOf). Until Wed 30 Dec 2026 it did so at 1 and below alone.
//
// The points of the compass on a ball's dial lead over its centers by chance alone, and by the pixels they went once round in the same time whatever was on it, 27 s in his window. That is about right where centers like each other stand 63 to 110 degrees
// apart. On a ball with one axis, or none, nothing like the place in the middle comes before the back, or before the whole round: there the pixels were 2.2 and 4.4 times slower than the rule, and than Spin and the mirrors at the same speed.
// His note of Mon 28 Dec 2026, 13:42, of one bare sphere at speed 4, five seconds after he had gone from Spin to a dot: "it's very slow". So a dot goes no slower there than the rule asks (leastWay); the page's own line, by his word of 14 Dec, goes
// as many pixels a second on every surface.

import { apply, mul, tx, ORIGIN } from './hyp.js';
import { apply3, clamp, combine3, cross3, dot3, mod, norm3, rodrigues, wrapPi } from './gl-math.js';
import { sheetCopies, sheetOf } from './sphere-chart.js';
import { rosetteMiddle } from './euclid-rosette.js';
import { tcPlaceOf } from './fluid-domain.js';
import { refresh, settle, shift } from './model.js';
import { tcLocate, tcStandAgain, tcStanding } from './tc-kernel.js';
import { TC_PERIOD } from './tc-store.js';
import { PLAY_RISE_MS } from './play.js';
import { motionOf } from './play-ride.js';
import { pointsIn, stepsAlong } from './play-way-near.js';
import { placeOver } from './play-ball.js';
import { lineAt, tooFar } from './play-keep.js';
import { tempoAt, tempoOf, wayLeft } from './play-tempo.js';

const TURN = 2 * Math.PI;
/** A way that passes this near a point, in the surface's units, leads over it, and this near past it; and a point this near the middle, some five pixels, stands in it. */
const NEAR = 0.15, PAST = 1, MIDDLE = 0.03;
/** Two places are as far beside the way as each other, and a leg is no leg, within this. */
const SAME = 1e-4;
/** A hyperbolic way is looked over from stands so far apart, and so far about each: what lies within PAST of it between two of them is seen from the one or the other. */
const LOOK = 2, SIGHT = 1.55;
/** A dot of the dial goes to the next place in a period up to one and a half times so many units a second, some 350 px in his window, and where that is farther in as many whole ones as keep it under that. */
const FAST = 1.1;
/** So many times as fast as on the slowest of its legs it may go on another, before that takes a period more: twice, with the half that a time is rounded by. */
const EVEN = 4 / 3;
/** This far beside a point one copy of the pattern lies and no other: it is asked for its time. */
const BESIDE = 0.004;
/** So much faster or slower than its own pace, at the most, a slide goes until it is in step: at the second place, whatever moment it set out at; and where a way takes half a period, as in his view of 27 Dec, at the third, or at the worst the fifth. */
const PULL = 1 / 3;
/** ms in which it goes over to another pace. */
const EASE = 700;
/** Seconds at the least over which it finds its step: one leg at speed 1, and at 8 some four. (In one of those alone it would lurch) */
const STRETCH = 3;
/** So many places on it is looked for whether the print and Play come round together: at 16, by thirds of the period, they do after 48. */
const ROUND = 48;

const least = (list, of) => list.reduce((best, x) => (best === null || of(x) < of(best) ? x : best), null);

/** Where the points of a flat or a round picture stand by a way: p → [{ at, off }…], how far the picture goes until p is in the middle, and how far beside it it is then. (A sheet shows a point of the ball over and over. `G`: its geometry. And a ball may still be led over to the way.) */
function byWay(m, line, G) {
  const flat = (x, y) => ({ at: -(x * line.t[0] + y * line.t[1]), off: x * line.t[1] - y * line.t[0] });
  if (m.kind === 'E') return (p) => [flat(p[0], p[1])];
  if (line.pan) {
    const copies = sheetCopies(G, line.len), { fromBall } = sheetOf(G.chartId);
    return (p) => { const [x, y] = fromBall(p); return copies.map(({ s, u, v }) => flat(s * x + u + G.ox, s * y + v + G.oy)); };
  }
  const a = line.axis, middle = placeOver(line), up = dot3(middle, a), from = norm3(combine3(1, middle, -up, a)), side = cross3(a, from);
  return (p) => [{ at: wrapPi(-Math.atan2(dot3(p, side), dot3(p, from))), off: Math.asin(clamp(dot3(p, a), -1, 1)) - Math.asin(clamp(up, -1, 1)) }];
}

/** Where the point p of a flat picture is seen in a mirror that stands along the way: the way's glide takes it there, and on. (`p` of the way: a point of its axis. It has none where that goes through the middle.) */
function acrossWay({ t: [ux, uy], p: axis }, p) {
  const [ax, ay] = axis || ORIGIN, off = 2 * ((p[1] - ay) * ux - (p[0] - ax) * uy);
  return [p[0] + off * uy, p[1] - off * ux, 1];
}

/**
 * A picture of its own that goes along a hyperbolic way: its line level through the middle, and there at first the foot of the page's own middle on it. → to(s): the picture once it is `s` on from there. (A picture as wide as a way is long holds
 * thousands of points, and the farther one is, the fewer digits say where: so a way is looked over from place to place.) Where the picture is still led over to the line (play-onto.js) it is looked over from where that is to come to.
 */
export function alongLine(m, { Fi, over }) {
  const { view, colorPerm } = m.st, o = apply(Fi, ORIGIN), own = refresh({ kind: 'H', st: { ...m.st, view: view.slice(), ...(colorPerm && { colorPerm: colorPerm.slice() }) } }), go = (S) => { shift(own, S); settle(own); };
  tcStandAgain(own.st, tcStanding(m.st));
  go(mul(tx((over?.along ?? 0) - Math.atanh(o[0] / o[2])), Fi));
  let at = 0;
  return (s) => { while (Math.abs(s - at) > 1e-9) { const by = clamp(s - at, -LOOK, LOOK); go(tx(by)); at += by; } return own; };
}

/** Where the point p of the picture is once that has gone `s` of the way (not on a sheet, whose picture is no motion of the ball, nor on a hyperbolic line: alongLine). */
function gone(m, line, s, p) {
  if (m.kind === 'H') return apply(motionOf(line, s), p);
  if (m.kind === 'S') return apply3(rodrigues(line.axis[0] * s, line.axis[1] * s, line.axis[2] * s), p);
  const about = line.orbit ? line.orbitAt : line.spin ? rosetteMiddle(m.st.view) : null;
  if (!about) return [p[0] + s * line.t[0], p[1] + s * line.t[1], 1];
  const a = s * (line.sense || 1), c = Math.cos(a), n = Math.sin(a), x = p[0] - about[0], y = p[1] - about[1];
  return [about[0] + c * x - n * y, about[1] + n * x + c * y, 1];
}

/** A point close beside p, on no line of the pattern. */
function beside(m, p) {
  const x = p[0] + 0.8 * BESIDE, y = p[1] + 0.6 * BESIDE;
  return m.kind === 'H' ? [x, y, Math.hypot(1, x, y)] : m.kind === 'S' ? norm3([x, y, p[2] + 0.3 * BESIDE]) : [x, y, 1];
}

/** Is the way a turn, about a point or about the picture's own middle, by a part of a round after which the picture is itself? Then no place comes to where another one was. */
const isTurn = ({ horo, orbit, spin, axis, len }) => !!(horo || orbit || spin) || (!!axis && (len < TURN - SAME || Math.hypot(axis[0], axis[1]) < SAME));

/** The time from one place to the next, in periods: the offset `late` between the two and whole ones, from a half under `want` to a half over it, and no less than a half. (A half is a half, whatever its last digit says.) */
const timeOf = (late, want) => late + Math.ceil(Math.max(want, 1) - late - 0.5 - 1e-6);

const waysOf = (on) => on.map(({ d }, i) => d - (i ? on[i - 1].d : 0));
/**
 * The legs, by when the print is in bloom at each of the places `on`: each in a period, and in what the place that it leads to is late. most: the pace, in units a second, over which that is made up by whole periods (Infinity for a generator
 * of the surface: it is gone through once in a period, his note of 16 Dec). So it is too where one would be more than twice as fast as the slowest: Play would lurch from place to place, and end each short one before it has slowed down.
 * isTurned: no time puts the places in step, or the way is a turn, and it is a period.
 */
function legsBy(on, times, every, most, isTurned) {
  const ways = waysOf(on), late = ways.map((_, i) => (isTurned ? 0 : mod((times[i + 1] - times[i]) / every + 1e-9, 1) - 1e-9)), slowest = Math.min(...ways.map((way, i) => way / timeOf(late[i], 1)));
  return ways.map((way, i) => ({ way, time: every * timeOf(late[i], way / Math.min(every * most, EVEN * slowest)) }));
}
/**
 * A leg that is late by a half or a third has as little for its way, and may be more than twice as fast as the slowest for all that. It takes a period more: on ∗332 the far way from three to three, once round its back, 9 s for 3 (since Tue 29 Dec 2026, on balls alone);
 * on ∗552 with halves the far one of 4.19, on 335 with thirds a far one, and on ∗335 with halves a near one, whose neighbor has 9 s itself (Wed 30 Dec 2026). No other way of the catalogue has legs so unlike.
 */
function slowDown(legs, every) {
  const slow = Math.min(...legs.map(({ way, time }) => way / time));
  return legs.map(({ way, time }) => ({ way, time: way / time > 2 * slow + SAME ? time + every : time }));
}

export function createPlayLegs({ deps, state, onBall, getTcBase }) {
  /** Is it a flat surface, on Riemann's sphere? (The page keeps the chart of the last flat one while another kind is up: until Mon 28 Dec 2026 one look at a wallpaper there took the legs from every ball and every hyperbolic surface after it, and their flowers were out of step.) */
  const isFlatOnBall = (m) => m?.kind === 'E' && onBall();
  const inMiddle = (c) => Math.hypot(c.at, c.off) < MIDDLE;
  /** The point whose likes are the places of the way: the one that stands in the middle, or of those that it leads over the one of the highest order, the nearest. (His view of 27 Dec stood 0.10 from a 2-center: he speaks of the 6-centers.) */
  const markOf = (points) => least(points.filter(inMiddle), (c) => Math.hypot(c.at, c.off)) || least(points, (c) => Math.abs(c.off) + 1e-3 * Math.abs(c.at) - c.order);

  /** The points that the way leads over, or past, in the whole of its length: { p, at, off, order, id, f, k }. */
  function pointsBy(m, line, G) {
    if (m.kind !== 'H') { const stands = byWay(m, line, G); return pointsIn(m, line.len + 1, deps.orderAt).flatMap((c) => stands(c.p).filter(({ off }) => Math.abs(off) < PAST).map((x) => ({ ...c, ...x }))); }
    // (as far behind the middle as ahead: so the nearest of each is found, and none is more than half the length off)
    const out = [], half = line.len / 2;
    for (const sense of [1, -1]) for (let to = alongLine(m, line), s = sense < 0 ? LOOK : 0; s - LOOK / 2 < half; s += LOOK) for (const c of pointsIn(to(sense * s), SIGHT, deps.orderAt)) {
      const x = Math.atanh(c.p[0] / c.p[2]), at = sense * s - x, off = Math.asinh(c.p[1]);
      if (x > -LOOK / 2 && x <= LOOK / 2 && Math.abs(off) < PAST && Math.abs(at) < half + SAME) out.push({ ...c, at, off });
    }
    return out;
  }

  /** The places that come after it, as far as `whole`, where it comes again itself: { d, p }, d how far on. (After the way's length everything comes again.) */
  function likesOf({ len }, points, mark, whole) {
    const on = points.filter((c) => c.id === mark.id && Math.abs(c.off - mark.off) < SAME).map((c) => ({ p: c.p, d: mod(c.at - mark.at, len) })).filter(({ d }) => d > SAME && d < whole - SAME);
    return on.sort((a, b) => a.d - b.d).filter(({ d }, i) => !i || d - on[i - 1].d > SAME);
  }

  /** The place that is counted from, `mark`, and those that come after it, the last of them itself again. (Most pictures of the plane open with no center in the middle: the way leads past them.) */
  function placesOn(m, line, G) {
    const points = pointsBy(m, line, G).filter(({ id }) => !line.kin || id === line.kin), over = markOf(points.filter(({ off }) => Math.abs(off) < NEAR)), near = over || markOf(points), whole = roundOf(m, line, over);
    // (on a hyperbolic way it is the one behind the middle, so that none of its places is farther from here than the way is long)
    const mark = m.kind === 'H' && near?.at > SAME ? { ...near, at: near.at - line.len } : near;
    // (past the middle of the ball two of a kind go as far beside it as each other by chance too: those that it is turned past count for nothing there)
    return { mark, on: [...(over || (mark && m.kind !== 'S') ? likesOf(line, points, mark, whole.d) : []), { ...whole, p: mark?.p }] };
  }

  /**
   * How far the way goes until the pattern lies as it lay, or as it is seen in a mirror along the way: { d, isGlide }. A hyperbolic line says it itself; so does a flat one that leads over a point. Else it is the least of the flat
   * group's own: along the axis of the glide that the path names, or from the middle.
   */
  function roundOf(m, line, mark) {
    const { len, genLen } = line, isNamed = genLen > 0;
    if (m.kind === 'H') return isNamed && Math.abs(2 * genLen - len) < SAME ? { d: genLen, isGlide: true } : { d: len };
    const steps = m.kind === 'E' && (isNamed || !mark) ? stepsAlong(m, getTcBase(m), line).filter(({ isGlide }) => isGlide || !isNamed) : [];
    return least(steps, ({ d }) => d) ?? { d: isNamed ? genLen : len, isGlide: isNamed };
  }

  /** What the assignment `tc` says of the copy that stands at one spot of the screen, close beside the point, as each of the `stops` has come there; after a glide, at that spot in the mirror. */
  function valuesAt(m, line, tc, mark, stops) {
    const valueAt = (own, y) => tc.vals[tcLocate(tc, tcPlaceOf(own, tc, y)).vi];
    if (m.kind === 'H' && line.F && !isTurn(line)) {
      // (which copy the picture stands on is told for good to the first who asks: before one of its own is gone from there)
      tcPlaceOf(m, tc, ORIGIN);
      const to = alongLine(m, line), { at = 0, off = 0 } = mark ?? {}, [x, y, z] = beside(m, [0, Math.sinh(off), Math.cosh(off)]);
      return stops.map(({ d, isGlide }) => valueAt(to(at + d), [x, isGlide ? -y : y, z]));
    }
    const from = beside(m, mark ? mark.p : ORIGIN);
    return stops.map(({ d, p, isGlide }) => valueAt(m, line.pan ? beside(m, p) : gone(m, line, -d, isGlide ? acrossWay(line, from) : from)));
  }

  /** After how much of a turn the picture is itself: as the way says it; and the ball's, which is turned about what faces the eye, by the point there. */
  const partOf = (m, { len }) => (m.kind === 'S' && len > TURN - SAME ? TURN / (pointsIn(m, 2, deps.orderAt).find(({ p }) => Math.hypot(p[0], p[1]) < SAME && p[2] > 0)?.order ?? 1) : len);

  /** A plane as it lies once it has been led over to the way (play-onto.js): of the rows of centers the one that is to come through the middle need not be the nearest. (A line of the disc is told by itself, wherever it lies) */
  function asLed(m, over) {
    if (!over?.aside) return m;
    const st = { ...m.st, view: m.st.view.map((v, i) => v + (i === 2 ? over.aside[0] : i === 5 ? over.aside[1] : 0)) };
    tcStandAgain(st, tcStanding(m.st));
    return { ...m, st };
  }

  /** The legs of a way from where the picture stands (paceOf's), or null where it has no next place. */
  function legsOf(line) {
    const m = asLed(deps.page.view.m, line.over), G = line.pan ? deps.getDisc()?.paintView?.()?.sphereGeom : null;
    if (!m || m.kind === 'B' || isFlatOnBall(m) || !(line.len > 0) || (line.pan && !G)) return null;
    const { mark, on } = isTurn(line) ? { mark: null, on: [{ d: partOf(m, line) }] } : placesOn(m, line, G), whole = on[on.length - 1].d;
    // (once round, and nothing has come again on the way: no symmetry of the surface has a part in it. And whichever way the globe is turned, half a round brings the point that stood behind: an angle that leads to no nearer one lies along no line. Nor does one on a sheet that leads by no point.
    //  How fast a dot goes there: leastWay. The nearest may be behind: along a mirror of ∗332 a three has the next like it 110 degrees off on the one side and 250 on the other)
    const isNamed = typeof state.path.dir === 'string', goesRound = (m.kind === 'S' && !line.pan) || line.spin;
    if (goesRound ? Math.min(...waysOf(on)) > (isNamed ? TURN : TURN / 2) - SAME : line.pan && !mark) return null;
    const tact = deps.getTact?.() ?? null, tc = tact?.tc ?? null, stops = [{ d: 0, p: mark?.p }, ...on];
    const values = tc ? valuesAt(m, line, tc, mark, stops) : stops.map(() => null), blooms = values.map((v) => (mark && tact?.bloomAt(mark, v)) || null);
    const every = blooms[0]?.every ?? tc?.period ?? TC_PERIOD, times = blooms.map((b, i) => (b ? b.at : values[i] ? (every * (tact.beats ?? 1) * values[i].t) / tc.m : 0));
    // (time runs the other way at the next place: none puts the two in step, and Play goes from one to the other in a period. And so does a turn)
    const isTurned = isTurn(line) || values.some((v) => !!v?.r !== !!values[0]?.r), list = slowDown(legsBy(on, times, every, isNamed ? Infinity : FAST, isTurned), every);
    // (the point may be ahead of the middle: the picture is then on the round before)
    const past = mark && !(Math.abs(mark.at) < SAME) ? -mark.at : 0, rounds = Math.floor(past / whole), round = list.reduce((sum, x) => sum + x.time, 0);
    let k = 0, left = list[0].way - (past - rounds * whole);
    while (left < SAME && k < list.length - 1) left += list[++k].way;
    return { list, k, left, every, id: mark?.id ?? null, bloom: blooms[0] && !isTurned ? times[k + 1] + rounds * round : NaN };
  }

  /**
   * How far a dot of a ball's dial goes in a period at the least, where it leads to no place like the one that it leaves; 0 on any other surface. It is as far as two centers of the highest order that are alike stand apart. Where the ball has no two, the picture
   * is itself again after the whole round, or after a part of it about a center; and on × each place is like the one at the back. (On a sheet it is a lap, in as many periods as it takes on the balls whose dots have legs there.)
   */
  function leastWay({ axis, pan, len }) {
    const m = deps.page.view.m;
    if (isFlatOnBall(m)) return axis && deps.isRosette(m) ? TURN : 0;        // (a rosette on Riemann's sphere has one axis, and its two ends are not alike)
    if (m?.kind !== 'S' || !(len > 0)) return 0;                             // (a swipe over a sheet of the ball leads off every line)
    if (pan) return (len * TC_PERIOD) / legsBy([{ d: len }], [0, 0], TC_PERIOD, FAST, false)[0].time;
    const points = pointsIn(m, len, deps.orderAt), high = Math.max(...points.map(({ order }) => order)), kin = points.filter(({ order }) => order === high);
    const apart = kin.flatMap((a, i) => kin.slice(i + 1).filter(({ id }) => id === a.id).map(({ p }) => Math.acos(clamp(dot3(a.p, p), -1, 1))));
    const about = points.find(({ p }) => Math.hypot(...cross3(p, axis)) < MIDDLE)?.order ?? 1, isBackAlike = !kin.length && m.st.group.some(({ M }) => M[0] + M[4] + M[8] < SAME - 3);
    return Math.min(TURN / (isBackAlike ? 2 : about), ...apart);
  }

  const forget = (q) => { if (q && !q.legs?.isFree) q.legs = null; };
  /**
   * The line of a ride that has gone along it by the pixels, or of an address, for one that sets out on it now: by the pixels too where it lies farther aside than a hand may carry it. Play is bent into such a one where it keeps clear of a cusp or a funnel. No place comes near the middle there, and in step
   * the picture goes faster the farther aside it lies, by the hyperbolic cosine: on o∞∞ after two drags 3.5 times as fast as it had gone.
   */
  const freeFar = (line) => ({ ...line, legs: line.F && tooFar(lineAt(line.F, line.Fi).d) ? { list: null, least: 0, isFree: true } : null });
  /** The legs of a line or of a slide, kept with it, and what the print was by which they were told (tactMark); where it has none, the least pace (leastOf's). */
  const kept = (line) => (line.legs ??= Object.assign(legsOf(line) ?? { list: null, least: leastWay(line) / TC_PERIOD }, { mark: deps.tactMark?.() ?? null }));
  /** Where the line is on its leg, with so much of the way of that left: how fast it goes there, and how long it takes for the rest, both at speed 1 (play-tempo.js). The tempo of its legs is worked out once for each speed. */
  const standOf = (L, left, rate) => { if (L.tempo?.rate !== rate) L.tempo = { rate, ...tempoOf(L.list, rate) }; return tempoAt(L.tempo, L.k, left); };
  /** How far a slide goes until the point p of the picture is in the middle, or beside it: what is left of a way over to its line (play-onto.js) takes some of that. */
  function wayTo({ F, Fi, t, over }, p) {
    if (!F) { const [x, y] = over?.aside ?? [0, 0]; return -(p[0] + x) * t[0] - (p[1] + y) * t[1]; }
    const at = apply(Fi, p), middle = apply(Fi, ORIGIN);
    return Math.atanh(middle[0] / middle[2]) - Math.atanh(at[0] / at[2]) - (over?.along ?? 0);
  }
  function sincePlace(q, p) {
    const L = q?.legs;
    // (nor since a hand has moved the picture along its way: how much of that is left is told anew once it lets go)
    if (!L?.list || L.end === undefined || L.isOld || !(q.F || q.t)) return null;
    const { way, time } = L.list[L.k], left = L.end - q.done, { rest } = standOf(L, left, L.rate), to = wayTo(q, p), isAt = (x) => Math.abs(to - x) < MIDDLE;
    const isPast = isAt(left - way) || (!isAt(left) && way - left < left);
    return { secs: isPast ? time - rest : -rest, isIt: isAt(isPast ? left - way : left) };
  }
  function standsAfter(list, secs, rate) {
    const n = list.length, isAfter = secs >= 0;
    let k = isAfter ? 0 : n - 1, from = isAfter ? 0 : -list[k].way, rest = isAfter ? list[0].time - secs : -secs;
    for (; rest < 0; rest += list[k].time) { from += list[k].way; k = (k + 1) % n; }
    for (; rest > list[k].time; from -= list[k].way) { rest -= list[k].time; k = (k + n - 1) % n; }
    return { far: from + list[k].way - wayLeft(tempoOf(list, rate), k, rest), rest };
  }
  /**
   * Where more than one round of the print has gone by since then, as on a leg of some periods or at a slow pace, it may as well have left the place at any of its beats since, and is in step by each: at the one from which the picture has the least to go. (By the first alone a dot pressed on 337 as Play had
   * gone half of a leg of eighteen seconds threw the picture on by 8.3 units in three, up to 31 px from one picture to the next)
   */
  function afterPlace(line, secs, rate, gone = 0) {
    const { list, every } = kept(line), round = every * rate, late = (k) => Math.sign(secs) * (Math.abs(secs) - k * round);
    return list && least(Array.from({ length: 1 + Math.floor(Math.abs(secs) / round) }, (_, k) => standsAfter(list, late(k), rate)), ({ far }) => Math.abs(far - gone));
  }
  const paceOf = (line, rate = 1) => { const L = kept(line); return L.list ? standOf(L, L.end === undefined ? L.left : L.end - line.done, rate).pace : 0; };

  /**
   * How long after the bloom at the end of this leg Play may come there and be in step all the same, in rounds of the print: then that is in bloom as it comes to one of the places after it. At speed 1 it is so at each of them, and there is one such time, 0. At 4 it is at every
   * fourth, and there are four; of more the ones at which it is so most often. None where the print and Play never come round together, as at 1.17 with one leg of a period, or not in ROUND places.
   */
  function stepsOf({ list, k, every }, rate) {
    const steps = [], isAt = (x) => (y) => Math.abs(x - y) < 1e-6, n = list.length;
    // (after so many legs their times come again: after one on ∗22(13), whose round has thirteen legs of one time)
    let again = 1; while (again < n && list.some(({ time }, i) => Math.abs(time - list[(i + again) % n].time) > SAME)) again++;
    for (let i = 0, sum = 0; i <= ROUND; i++) {
      const step = mod((sum * (1 - 1 / rate)) / every + 1e-7, 1) - 1e-7;
      if (i && i % again === 0 && Math.abs(step) < 1e-6) { const often = steps.map((x) => steps.filter(isAt(x)).length), most = Math.max(...often); return steps.filter((_, j) => often[j] === most); }
      steps.push(step); sum += list[(k + 1 + i) % n].time;
    }
    return [];
  }

  /**
   * It is on the leg that ends at `end` of its way, and is to be there in step with the print, or where the legs are short at the end of one after it: `due`, by the print's clock, and `far`, how long the legs between the two take. NaN where it cannot be in step, and goes at its own pace.
   */
  function aim(q, L, end, rate) {
    const { now } = deps.getTact?.() ?? {}, { list, every, bloom } = L;
    if (Number.isFinite(now)) L.now = now;
    Object.assign(L, { end, rate, far: 0, due: NaN, isSet: false });
    for (let on = L.k; L.far + list[L.k].time / rate < STRETCH - SAME;) { on = (on + 1) % list.length; L.far += list[on].time / rate; }
    const own = (L.now + standOf(L, end - q.done, rate).rest / rate + (q.rise < PLAY_RISE_MS ? PLAY_RISE_MS / 2000 : 0) - bloom) / every;
    if (!Number.isFinite(now + own)) return;
    // (of its blooms the one that it is in step with the sooner: going slower it gains more on a leg than going faster)
    const dues = stepsOf(L, rate).flatMap((step) => { const next = step + Math.ceil(own - step), late = next - own; return [{ at: next, cost: late * (1 - PULL) }, { at: next - 1, cost: (1 - late) * (1 + PULL) }]; });
    if (dues.length) L.due = bloom + every * least(dues, ({ cost }) => cost).at + L.far;
  }
  /** It has come to the end of its leg, and is on the next one. */
  function nextLeg(q, L, rate) {
    const { list } = L, was = L.end;
    L.k = (L.k + 1) % list.length; L.bloom += list[L.k].time; L.end += list[L.k].way;
    if (rate === L.rate && L.far > SAME) L.far -= list[L.k].time / rate; else aim(q, L, was + list[L.k].way, rate);
  }

  /**
   * The pace of the slide q in a frame of `dt` ms, at `rate` times speed 1; `byPixels`, where its way has no legs. In step it is the tempo's own. Out of step, as after a start, a hand or another speed, it is
   * faster or slower than that by a factor, PULL at the most, until the slide comes to each place as the print is in bloom there: the time that the way takes over the time that is left. `share`: what of the pace is left far in, where it is in step with nothing.
   */
  function keepStep(q, dt, free, rate, share, byPixels) {
    // (a hand is at the picture, or the slide goes over to another line: the legs are told from where that ends. On a ball the least pace is, too: a swipe turns that about another axis. Elsewhere a way that had none goes on by the pixels, off a dot on no line of the hyperbolic
    //  plane too, whichever line a flick brings it on: to tell its legs there took one picture in ten 70 ms, and Play went on 1.8 times as fast)
    if (!free) { if (q.legs && (q.legs.list || deps.page.view.m?.kind === 'S')) q.legs.isOld = true; if (!q.legs || q.legs.list) return q.v; }
    else if (q.legs && (q.legs.isOld || q.legs.mark !== (deps.tactMark?.() ?? null))) forget(q);
    const L = kept(q);
    if (!L.list) {
      // (a swipe has turned it off its line, say: it goes over to that pace by and by, and what the zoom does to it is done at once)
      const own = byPixels();
      L.more = (L.more ?? q.v / own - 1) * (1 - Math.min(1, dt / EASE));
      return Math.abs(L.more) > 1e-3 ? own * (1 + L.more) : own;
    }
    if (rate !== L.rate) L.times = undefined;
    if (L.end === undefined) { L.now = 0; aim(q, L, q.done + L.left, rate); }
    else if (q.done >= L.end) nextLeg(q, L, rate);
    else if (rate !== L.rate) aim(q, L, L.end, rate);
    const { pace, rest } = standOf(L, L.end - q.done, rate), own = rate * pace, part = share(), left = part < 1 ? NaN : L.due - L.now;
    L.now += dt / 1000;
    // (`times`: so many times as fast as the tempo has it. Told anew, or at another speed, it is what the slide has at that moment, and goes on from there)
    L.times ??= q.v / own;
    if (L.isSet && part === 1) return own * L.times;
    // (where it meets nothing it sets out at its own pace, whatever it had before it stood; and in the last moments of a leg the way and the time that are left are too short to tell one by)
    if (q.rise <= dt && Number.isNaN(L.due)) return own * (L.times = part);
    if (left > 0 && left < Math.min(EASE / 1000, L.list[L.k].time / rate / 3)) return own * L.times;
    const met = (rest / rate + L.far) / left, to = left > 0 ? clamp(met, 1 - PULL, 1 + PULL) : part, near = Math.abs(to / L.times - 1) < 1e-4;
    L.isSet = near && to === met && !(q.rise < PLAY_RISE_MS);
    L.times = near ? (L.isSet ? to : L.times) : L.times + (to - L.times) * Math.min(1, dt / EASE);
    return own * L.times;
  }

  return { paceOf, leastOf: (line) => kept(line).least ?? 0, sincePlace, afterPlace, keepStep, forget, freeFar };
}
