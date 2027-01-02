// play-ball.js — on a ball: the ways from a center to the next ones like it, each along a great circle. The dial of Play has a larger dot for each (play-dial.js), and by its angle Play goes along it (play-way-angle.js).
//
// His notes of Sun 27 Dec 2026, of ∗642: "when I center on the six center, my little wheel there, should let me go to the … Should have all the other six centers" (20:23), and "I select the dot to go to the next six center … I want every time I
// switch, it switches from one to another, and they both bloom in the center of the screen" (20:27). Until Tue 29 Dec the dial of a ball had the eight points of the compass alone, which lead over a center by chance.
//
// The dial is about the center that is nearest to the middle. Where that does not stand in the middle a press leads the ball over, by and by, until the way runs through that, as in Orbiflow Mini, and since Wed 30 Dec 2026 on the disc and on a plane too (play-onto.js). Until then the dial
// had the lines there that pass near the middle, along which the centers go by beside it. That would not do for a ball: all the ways of 22n, ∗22n and 2∗n lie on one circle, so they would have no such dot in six of seven turns of it, nor as they open; and each press that comes a moment after
// a flower has gone by would have the next ones pass the middle a little farther off.
//
//   waysHere(m, kin)            those of the center nearest to the middle; of the nearest of the kind `kin`, where one is named
//   wayOfAngle(m, deg, kin)     the one that an angle of the path means; null: straight that way from the middle
//   kinOf(m, q)                 the kind that the dial is about while the slide q goes
//   kinOn(m, axis)              the kind that a turn about that axis leads from center to center of; null: of none
//   headingOf(line)             where the picture goes along a line of the ball, in degrees; null: it only turns about the middle
//   numberOf(q, path, sheet)    the angle that the path has while the slide q goes, in whole degrees; on a sheet of the ball by what that sheet does with a number
//   standNow(m, view)           which ball it is and how it is turned, whatever view shows it: a way that Play was on is known again by that (play-stop.js)
//   apart(a, b)                 how far one angle is from another, in degrees
//   placeOver(line)             the place of the picture that stands in the middle once the ball is led over to the line
//   leadOver(q, ms, rate)       a frame of that: what the ball is turned about for it, and by how much
//
// A way: { kin, axis, angle, over }. kin: the kind of center that it leads from and to, as pointsIn names it (play-way-near.js: 'f0'); axis: what the ball turns about; angle: headingOf; over: { about, by }, the least turn of the ball that brings the
// way to the middle, or null: it runs through that.

import { approachFraction, approachTime } from './play.js';
import { add3, apply3, combine3, cross3, dot3, len3, mod, norm3, rodrigues, scale3, transpose3 } from './gl-math.js';
import { ORIGIN } from './hyp.js';
import { encode } from './model.js';
import { centersSphere, sdist } from './sphere.js';

/** The half of a way to a next center is shorter than this. (A quarter round: to the point at its back every way leads.) */
const HALF = 1.57;
/**
 * An angle of the path means a way that goes no more than so many degrees beside it, as on the hyperbolic disc (play-way-angle.js); and a point of the compass means itself, but where a way has that very number, whose larger dot stands in its place then: Play goes straight by such a
 * point too, and a link that is made on that ride is to go on so. The middle stands on a way that is no farther from it than ON, and in a center no farther than IN.
 */
const OFF = 1.5, OWN = 0.5 + 1e-6, ON = 1e-3, IN = 0.03;

export const apart = (a, b) => Math.abs(mod(a - b + 180, 360) - 180);
/** Does the path's angle `deg`, a whole number, mean a way that goes by `angle`? */
const means = (deg, angle) => apart(angle, deg) <= (deg % 45 ? OFF : OWN);
const isKin = (kin) => ({ f }) => 'f' + f === kin;
const turned = ({ about, by }) => rodrigues(...scale3(about, by));

const nextOnes = new WeakMap();
/** Of all copies of the center `a` the next ones: no other is nearer to the half of the way there, and they are at most four times as far as the nearest. (By the rule of Orbiflow Mini, which has the same dots: test/mini-full.test.js.) */
function nextTo(a, all) {
  if (!nextOnes.has(a)) {
    const kin = all.filter((c) => c.f === a.f && c !== a), most = Math.min(HALF, ...kin.map((c) => 2 * sdist(a.p, c.p)));
    nextOnes.set(a, kin.filter((b) => { const far = sdist(a.p, b.p) / 2, half = norm3(add3(a.p, b.p)); return far < most && kin.every((c) => sdist(half, c.p) > far - 1e-6); }));
  }
  return nextOnes.get(a);
}

/** Of these centers the one nearest to the place e of the ball, the first of equals; null: there is none. */
const nearest = (list, e) => list.reduce((best, c) => (!best || sdist(c.p, e) < sdist(best.p, e) - 1e-6 ? c : best), null);

/** Where the picture goes as the ball turns about an axis. */
const goes = ([x, y]) => (Math.hypot(x, y) < 1e-9 ? null : mod((Math.atan2(-x, y) * 180) / Math.PI, 360));

/** What the ball turns about on its way from the center a over b, as it is turned (V). */
const axisTo = (V, a, b) => norm3(cross3(apply3(V, b.p), apply3(V, a.p)));
/** The way about that axis, which is led over until it lies as `level` says: so its angle is the one that it has then. */
function wayAbout(axis, level, a) {
  const about = cross3(axis, level), far = len3(about);
  return { kin: 'f' + a.f, axis, angle: goes(level), over: far > 1e-12 ? { about: scale3(about, 1 / far), by: Math.atan2(far, dot3(axis, level)) } : null };
}
/** The same way, gone back along. */
const back = (way) => ({ ...way, axis: scale3(way.axis, -1), angle: mod(way.angle + 180, 360) });

export function waysHere(m, kin = null) {
  const { view: V } = m.st, all = centersSphere(m.st), here = nearest(kin ? all.filter(isKin(kin)) : all, V.slice(6));
  if (!here) return [];
  // (as they lie once that center stands in the middle, brought there by the shortest way)
  const [x, y, z] = apply3(V, here.p);
  return nextTo(here, all).map((b) => { const axis = axisTo(V, here, b); return wayAbout(axis, combine3(1, axis, -axis[2] / (1 + z), [x, y, 1 + z]), here); });
}

/**
 * The middle stands on a way already where Play has gone along it: so in an address that was written on the way, or as Play is asked again. That one comes first, whichever center is nearest by then. Of the kinds that have centers on it, it is the one that Play goes by, the one
 * that stands in the middle, one whose next two the middle stands between, or the one of the highest order.
 */
export function wayOfAngle(m, deg, kin = null) {
  const { view: V } = m.st, e = V.slice(6), all = centersSphere(m.st), ux = Math.cos((deg * Math.PI) / 180), uy = Math.sin((deg * Math.PI) / 180);
  const fits = (way) => [way, back(way)].filter(({ angle }) => means(deg, angle));
  const rank = (a, b) => 8 * isKin(kin)(a) + 4 * (sdist(a.p, e) < IN) + 2 * (sdist(a.p, e) + sdist(e, b.p) < sdist(a.p, b.p) + ON) + a.order / 100;
  // (only the centers that lie that way from the middle can have one)
  const ahead = all.filter(({ p }) => { const [x, y] = apply3(V, p); return Math.abs(x * uy - y * ux) < 0.1 * Math.hypot(x, y) + 0.01; });
  const on = ahead.flatMap((a) => nextTo(a, all).flatMap((b) => { const axis = axisTo(V, a, b); return Math.abs(axis[2]) > ON ? [] : fits(wayAbout(axis, norm3([axis[0], axis[1], 0]), a)).map((way) => ({ way, first: rank(a, b) })); }));
  if (on.length) return on.reduce((best, x) => (x.first > best.first ? x : best)).way;
  return waysHere(m, kin).flatMap(fits).sort((a, b) => apart(a.angle, deg) - apart(b.angle, deg))[0] ?? null;
}

/** The kind of the center nearest to the middle, of those that have ways. */
function kinHere({ st }) {
  const all = centersSphere(st), has = new Map();
  for (const c of all) if (!has.has(c.f)) has.set(c.f, nextTo(c, all).length > 0);
  const here = nearest(all.filter(({ f }) => has.get(f)), st.view.slice(6));
  return here && 'f' + here.f;
}
/** While Play goes the dial stays with one kind of center, or its dots would be others at every press, and every second or so. It is that of the way, or along any other the one that was nearest as Play set out, kept with the slide (`about`). At rest it is whichever is nearest: null. */
export const kinOf = (m, q) => (q ? q.kin ?? q.about ?? kinHere(m) : null);

/** (Of two kinds on one circle, as the fives and the threes of ∗532 are, that of the higher order, but for one whose next two the place that comes through the middle stands between: as wayOfAngle has it) */
export function kinOn(m, axis) {
  const { view: V } = m.st, all = centersSphere(m.st), e = norm3(combine3(1, V.slice(6), -axis[2], apply3(transpose3(V), axis)));
  const on = all.flatMap((a) => nextTo(a, all).filter((b) => dot3(axisTo(V, a, b), axis) > 1 - 1e-8).map((b) => ({ kin: 'f' + a.f, first: 2 * (sdist(a.p, e) + sdist(e, b.p) < sdist(a.p, b.p) + ON) + a.order / 100 })));
  return on.length ? on.reduce((best, x) => (x.first > best.first ? x : best)).kin : null;
}

/** On a sheet of the ball it is where the sheet goes; and of a line that the ball is still led over to, where it goes at the end. */
export const headingOf = ({ axis, over, pan, t }) => goes(pan ? [-t[1], t[0]] : over ? apply3(turned(over), axis) : axis);

/**
 * What it was as long as that still means the way that Play goes, and else where Play goes now: whatever a hand has done to that, the dial and an address say it. (His word of Mon 14 Dec 2026: a ball that he turns goes on about the same axis on it. Until Tue 29 Dec the dial had the
 * dot of before lit after that, and an address its number: opened again, or stopped and set going, the ball went another way.)
 */
export function numberOf(q, { dir, rate }, sheet = null) {
  const deg = headingOf(q), now = rate < 0 ? deg + 180 : deg;
  if (typeof dir !== 'number') return deg === null ? dir : Math.round(now) % 360;       // (it had a name, and Play goes there no more)
  // (Mercator's strip has two ways, and each number means one of them: so it keeps the number of the way that the globe had, which goes on by that when he comes back to it)
  const a = (dir * Math.PI) / 180, meant = sheet ? headingOf({ ...sheet.lap(dir, Math.cos(a), Math.sin(a)), pan: true }) : dir;
  return deg === null || (q.kin ? means(dir, now) : apart(now, meant) <= 0.75) ? dir : Math.round(now) % 360;
}

export const standNow = (m, view = m.st.view) => `${encode(m)}|${view.map((v) => Math.round(v * 1e9))}`;

export const placeOver = ({ over }) => (over ? apply3(turned({ about: over.about, by: -over.by }), ORIGIN) : ORIGIN);

/** The ball is led over in the time that the half-plane's line is brought upright in (play.js), from rest to rest, while the slide goes on; its axis goes along. */
export function leadOver(q, ms = 1000 / 60, rate = 1) {
  const o = q.over; o.ms ??= approachTime({ h: o.by, turn: 0, ms: 0 }, rate); o.at ??= 0;
  const was = approachFraction(o.at / o.ms), now = approachFraction((o.at += ms) / o.ms), by = now < 1 ? (o.by * (now - was)) / (1 - was) : o.by, [x, y, z] = apply3(turned({ about: o.about, by }), q.axis);
  o.by -= by;
  q.axis = now < 1 ? [x, y, z] : norm3([x, y, 0]);
  if (!(now < 1)) q.over = null;
  return [o.about, by];
}
