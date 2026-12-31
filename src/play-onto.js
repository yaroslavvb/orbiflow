// play-onto.js — on the disc and on a plane: a dot of Play's dial that is pressed as no center stands in the middle leads the picture over, by and by, to where it would be by now had it left the nearest one there at the beat, by that dot.
//
// His word of Wed 30 Dec 2026, typed, to the question whether the full app should do so as Orbiflow Mini does: "yes to both". (And of Sun 27 Dec, 20:27: "I want every time I switch, it switches from one to another, and they both bloom in the center of the screen".) Until then the dial there was about the
// lines that pass near the middle, and Play followed such a line as it lay: a dot pressed half a second after a flower had gone by had the next ones go by beside the middle too, by up to 0.84 of a unit. On a ball the picture is led over since the day before: play-ball.js.
//
//   centerHere(m, id, orderAt)      the center that the dial is about: the nearest to the middle, or of the kind `id` the nearest, as pointsIn names it (play-way-near.js); null: none is near
//   asCentered(m, { p })            H: a picture of its own in which that stands in the middle, brought there the shortest way: { m, T }, T the motion
//   ontoLine(line, there, id)       H: a line of that picture as it lies in the page's own, with `over`, where it is to come to lie
//   ontoRow({ t, len }, { p, id })  E: the way t, through that center
//   ontoMiddle(F)                   H: the way over of a line that a hand has moved aside, straight back to the middle
//   inTime(line, then, rate)        the same line, with so much of its way in `over` as keeps the time; `over` null where nothing is left to go over
//   coastOf(q, kind)                the way that a slide goes, as it is about to take another
//   stepOnto(q, by, ms, rate)       H: a frame of the way over, `by` along the line by Play's own pace, and so much of the rest: { S, F, isThere }, the picture's motion, where the line lies after it, and is that the end?
//   whereItIs(over, len)            H: at the end of the way: the same picture told to the last digit by the centered one, { view, root }, and its lap from there, { alts, at } (play-laps.js, lapFrom)
//   asideOnto(q, by, ms, rate)      E: how far the picture goes in it beside its own step, [x, y]. The last frame takes `over` from the ride
//
// `over` of a line and of a ride, what is left of the way: H { to, along, own, gone }, the frame of its line at the end; how far along that besides; the centered picture, and how far on from that along the line this one is. E { aside, gone }, [x, y], what is along the way too. Both: until, in how many seconds the next center is to come; ms, ago, how long it takes and has taken; coast, the way that the picture went until the press, which dies away as the slide gathers its pace on the new one: so it bends, and turns no corner (as in Mini: mini/play/pace.js).

import { PLAY_RISE_MS, approachFraction, approachTime, slideTime } from './play.js';
import { I3, ORIGIN, frameAt, inv, leftOf, mul, slideOn, tx } from './hyp.js';
import { wrapPi } from './gl-math.js';
import { refresh, settle, shift } from './model.js';
import { headingAt, lineAt, refoot } from './play-keep.js';
import { pointsIn } from './play-way-near.js';
import { lapAlts } from './play-laps.js';
import { motionNow } from './play-lead.js';
import { expmSO21 } from './play-blend.js';

/** A center is looked for as far from the middle as this: near by first, for the picture holds five times as many as far as the second. */
const REACH = { H: [1.6, 3.2], E: [2.5, 6] };
/** The longest that a way over takes, ms, as Mini's does (mini/play.js), and, that the next center may come through the middle, the shortest for one unit of it. And what a unit of the plane counts for, which is as many pixels as this part of one in the middle of the disc. */
const MOST = 3000, LEAST = 950, FLAT = 0.6;
/** Units a second that it goes at the most at speed 1 (approachTime, play.js), or as fast as Play itself does. */
const SPEED = 0.75;
/** So much of its pace the picture gives up at the most, to wait for a beat. */
const WAIT = 0.27;
/** The line lies where it is to lie: nobody sees less. */
const THERE = 1e-6;

const offMiddle = (m, p) => (m.kind === 'H' ? Math.acosh(Math.max(1, p[2])) : Math.hypot(p[0], p[1]));

export function centerHere(m, id, orderAt) {
  for (const R of REACH[m.kind]) {
    const near = pointsIn(m, R, orderAt).filter((c) => !id || c.id === id).map((c) => ({ ...c, off: offMiddle(m, c.p) })).filter(({ off }) => off < R);
    if (near.length) return near.reduce((best, c) => (c.off < best.off - THERE || (c.off < best.off + THERE && c.order > best.order) ? c : best));
  }
  return null;
}

export function asCentered(m, { p }) {
  const { view, colorPerm } = m.st, own = refresh({ kind: 'H', st: { ...m.st, view: view.slice(), ...(colorPerm && { colorPerm: colorPerm.slice() }) } }), far = offMiddle(m, p), h = Math.hypot(p[0], p[1]) || 1, F = frameAt(ORIGIN, [-p[0] / h, -p[1] / h, 0]), by = (d) => slideOn(F, inv(F), d), steps = far > 1e-9 ? Math.ceil(far) : 0, S = by(far / steps);
  walk(own, S, steps);
  return { m: own, T: steps ? by(far) : I3 };
}
/** So many steps S of a picture, each a unit at the most, and it is told by the tile in its middle after each: at once two units cost three digits and four of them eight, and a line of eighteen units has e to the eighteenth times as much at its end, where the picture is to be itself again. */
function walk(m, S, steps) { for (let i = 0; i < steps; i++) { shift(m, S); settle(m); } }

export function ontoLine(line, { m, T }, id) {
  const to = refoot(line.F).F, lies = mul(inv(T), to), { F, Fi } = refoot(lies);
  // (a dot may stand for a line that goes by beside the center: then the way is that of the centers that it leads over, as it is where that one stands in the middle: play-legs.js)
  return { ...line, F, Fi, kin: lineAt(to).d < 1e-4 ? id : null, over: { to, along: 0, own: m, gone: -lineAt(lies).s } };
}

export const ontoMiddle = (F) => (lineAt(F).d < THERE ? null : { to: footOf(0, poleOf(F).a), along: 0, own: null, gone: 0 });

export function ontoRow(line, { p: [x, y], id }) {
  const { t: [ux, uy] } = line, gone = x * ux + y * uy;
  return { ...line, kin: id, over: { aside: [gone * ux - x, gone * uy - y], gone } };
}

/** The line of a frame by its pole: h, how far it is from the middle, on the one side or the other; a, which way from there. And the frame at its foot. */
const poleOf = (F) => { const n = leftOf(F); return { h: Math.asinh(n[2]), a: Math.atan2(n[1], n[0]) }; };
const footOf = (h, a) => frameAt([Math.sinh(h) * Math.cos(a), Math.sinh(h) * Math.sin(a), Math.cosh(h)], [Math.sin(a), -Math.cos(a), 0]);
/** How far a line goes from where it lies to its end, h, and how far it turns, a. */
const between = (F, to) => { const from = poleOf(F), end = poleOf(to); return { from, h: end.h - from.h, a: wrapPi(end.a - from.a) }; };
/** How long the picture takes for so much of a way over, ms: no less than the way before takes to die away. */
const timeOf = (far, turn, rate, until = Infinity) => Math.max(PLAY_RISE_MS, LEAST * Math.cbrt(Math.hypot(far, 0.5 * turn)), Math.min(MOST, approachTime({ h: far, turn, ms: 0 }, rate), 1000 * until));

/**
 * then: how far on from that center it would be by now, `far` (less than 0: it is still on its way there), and for how many seconds at speed 1 the next one is, `rest` (play-legs.js, afterPlace); isIt: Play went by way of that center itself; pace: its own along the line, units a second. Null: it goes from no beat to another,
 * and is led over the shortest way. (Where it only went past the center, on its way from another to a third, it comes to the next one at the next beat; or if that would have it go back it waits as long as it can without standing, and the pace makes up for the rest: play-legs.js, keepStep)
 */
export function inTime(line, then = null, rate = 1) {
  const { over, t } = line, { h, a } = over.to ? between(line.F, over.to) : { h: Math.hypot(...over.aside), a: 0 }, to = then ? then.far - over.gone : 0, least = then && !then.isIt ? (-WAIT * then.pace * timeOf(h, a, rate)) / 1000 : -Infinity, by = Math.max(to, least);
  if (Math.hypot(h, a, by) < THERE) return { ...line, over: null };
  return { ...line, over: { ...over, ...(over.to ? { along: by } : { aside: over.aside.map((v, i) => v + by * t[i]) }), until: then && by === to ? then.rest / rate : Infinity } };
}

/** The way that the slide q goes as it is about to take another, for `over.coast`: how far in a ms, E [x, y]; H a motion, as its logarithm (play-lead.js). Null: it stands. */
export const coastOf = (q, kind) => (kind === 'H' ? motionNow(q) : q.lastS && q.lastMs > 0 ? q.lastS.map((v) => v / q.lastMs) : null);

/** A way over begins: how long it takes. far, turn: what there is to go; and the bend costs as much as the way before and the new one, `was` and `is`, [x, y] of the middle in a ms, differ in half the time in which the one dies away. */
function begin(o, far, turn, rate, was, is) {
  const bend = was ? (Math.hypot(was[0] - is[0], was[1] - is[1]) * PLAY_RISE_MS) / 2 : 0, own = (1000 * Math.hypot(...is)) / SPEED;
  Object.assign(o, { ms: timeOf(far + bend, turn, Math.max(rate, own * own), o.until), ago: 0, until: Infinity });
}
/** A frame of it. part: what of its rest falls into this, and the last takes all; while the way before dies away, share: how much of the slide's own step is made, and more: by how many ms of the way before the picture goes on. */
function frameOf(o, ms) {
  const from = o.ago, to = o.ago = from + ms, was = approachFraction(from / o.ms), now = approachFraction(to / o.ms), share = o.coast && from < PLAY_RISE_MS ? (slideTime(to) - slideTime(from)) / ms : 1;
  return { part: now < 1 ? (now - was) / (1 - was) : 1, share, more: ms * (1 - share) };
}

export function stepOnto(q, by, ms, rate) {
  const o = q.over;
  if (!o.ms) { const { h, a } = between(q.F, o.to); begin(o, Math.hypot(h, o.along), a, rate, o.coast && [o.coast[2], o.coast[5]], headingAt(q.F, q.Fi).map((v) => (v * by) / ms)); }
  const { part, share, more } = frameOf(o, ms), C = more ? expmSO21(o.coast.map((v) => v * more)) : I3, G = mul(C, q.F), { F, Fi, d } = refoot(G), { from, h, a } = between(F, o.to);
  // (the way before has moved the line too, and slid the picture along it. And the farther the middle is from the line, the faster it goes with a slide along that: so its own slide is held back by as much, and so is what there is to go along the line besides: on 3333 a dot pressed half way
  // between two centers at speed 4 took the picture by 121 px from one frame to the next, and takes it by 76 so. What the picture lacks for all that it has on the rest of the way)
  const far = Math.cosh(d), slid = -lineAt(G).s, own = (by * share) / far, rest = o.along + by - own - slid, gain = part < 1 ? (rest * part) / far : rest, on = own + gain, end = part < 1 ? footOf(from.h + part * h, from.a + part * a) : o.to;
  o.along = rest - gain; o.gone += slid + on;
  return { S: mul(end, mul(tx(on), mul(Fi, C))), F: end, isThere: !(part < 1) };
}

/** (What the way over has cost the picture in digits, over some units of the line or over twice its length, would keep it from finding itself again at the end of a lap. After a whole length it is itself, so it is no more than half of one from the centered one) */
export function whereItIs({ to, own, gone }, len) {
  const m = refresh({ kind: 'H', st: { ...own.st, view: own.st.view.slice() } }), at = gone - len * Math.round(gone / len), steps = Math.ceil(Math.abs(at));
  walk(m, slideOn(to, inv(to), at / steps), steps);
  return { view: m.st.view, root: m.st.root, lap: { alts: lapAlts(own), at } };
}

export function asideOnto(q, by, ms, rate) {
  const o = q.over;
  if (!o.ms) begin(o, FLAT * Math.hypot(...o.aside), 0, rate, o.coast?.map((v) => FLAT * v), q.t.map((v) => (FLAT * v * by) / ms));
  // (of the way before so much is gone, and of the slide's own step so much held back: the rest of the way over has it)
  const { part, share, more } = frameOf(o, ms), step = q.t.map((v, i) => { const now = (o.coast?.[i] ?? 0) * more - v * by * (1 - share); return now + (o.aside[i] - now) * part; });
  o.aside = o.aside.map((v, i) => v - step[i]);
  if (!(part < 1)) q.over = null;
  return step;
}
