// strip-level.js — a flat strip lies level, its own line in the middle of the pane, and a hand and Play slide it along that line alone. But a tap on a mark of 22∞, 2∗∞ or ∗22∞ turns it half round, and for a second or three it does not lie so.
//
// Whatever came in that time, a drag, a scroll, a pinch, +, Play, Space, a tap on another mark, had the strip leap to the height of a level one at a stroke, by as much as half the window. And then nobody laid it level: it stood up to 85 degrees aslant, and the address had it so
// too. Found in a pass over the page, Wed 30 Dec 2026 (Hub #664). Now it is taken from where it is and goes level by itself, as evenly as such a turn comes to its own end: back to where it lay, or on to where it was going, whichever is nearer. The mark that was tapped stays
// where it is meanwhile, but for what a hand or Play slides the strip along; and what a hand has hold of stays under it along the strip, as in every slide of one.
//
//   halfTurnOf(V, p)   the half turn that a tap on the mark at p begins, as the view V has the strip: { p, total }, about which place and how far. From aslant it is as much less, or more, and ends level too
//   createStripLevel({ page, parts })   → { isOn(), step(ms, hand) }: is it aslant with nobody turning it; and a frame of its way to level (pattern-gestures.js, D.step), under a `hand`, a word that is another one for each hold, or under none

import { isFrieze } from './euclid-chart.js';
import { isStripLevel, stripLean, stripLevel } from './euclidean.js';
import { apply3, clamp, invIso, smooth, wrapPi } from './gl-math.js';
import { PLAY } from './play-numbers.js';

const { PI } = Math;
/** The way to level takes the time that a half turn there takes for as much of it (play-start.js, playAt), a unit of height counted as a radian: no less than this, ms, and no more than any turn. */
const LEAST_MS = 300;
/** Whether it goes back or on is told by where it would come to a stand if it were braked over this part of such a turn's time. */
const BRAKES = 0.125;
/** How long the strip runs on along its line as a hand lets go of it on the way, ms. */
const RUNS = 100;
/** What is left of a way, a part u of its time later, if that was `far` as it set out and grew by v a ms just then. */
const leftOf = ([far, v], dur, u) => far * (1 - smooth(u)) + v * dur * u * (1 - u) ** 2;

export function halfTurnOf(V, [x, y]) {
  // (a mark that stands off the middle line comes to it on the way: the turn is about a place half as far off it)
  const total = PI - stripLean(V);
  return { p: [x + (y / 2) / Math.tan(total / 2), y / 2], total };
}

export function createStripLevel({ page, parts }) {
  // turn: how fast the turn of a mark went in its last picture, radians a ms, and about which place;  way: { along, the place of the strip's line that is led, by how far along that it is, goes, how far round and how far up that has to go as it sets out, and how fast each grows, left, what is left of the two, dur and ms, how long the way takes and has taken, across, how fast it runs across just now, hand and held, the hold and the place of the strip that this has }
  let turn = null, way = null;
  // (while the page itself takes the picture along, back to where it lay before a hand on Unfold's open tile, that has a way of its own: page-open-hand.js. And a picture that the shape on the Surface wears is drawn from a place of its own,
  // aslant or not: taken for the strip's own it was one in motion, the sharp one was asked for after it, and the Surface of 22∞ drew them by turns without end, 30 a second, in a print that stands. Thu 31 Dec 2026, before it was live)
  const isAslant = () => { const m = page.view.m; return isFrieze(m) && !isStripLevel(m.st.view) && !parts.disc.carried() && !parts.loop?.torusPrint?.isAway; };
  const tapped = () => { const q = parts.play?.getPlay(); return q?.kind === 'turn' ? q : null; };
  const placeOf = (V, along) => [V[0] * along + V[2], V[3] * along + V[5]];
  function begin(V) {
    const lean = stripLean(V), { v = 0, p = [0, 0] } = turn ?? {}, along = (p[0] - V[2]) * V[0] + (p[1] - V[5]) * V[3], [x, y] = placeOf(V, along);
    const half = Math.min(PLAY.MS[3], PLAY.MS[0] + PLAY.MS[1] + PLAY.MS[2] * PI * Math.abs(x)), stands = v * BRAKES * half, round = [-lean, PI - lean, -PI - lean].reduce((a, b) => (Math.abs(b - stands) < Math.abs(a - stands) ? b : a));
    // (the place that is led is the mark itself, which stood still; but in a turn that began aslant it went, and it goes on as it did)
    return { along, goes: [[round, -v], [-y, v * (p[0] - x)]], left: [round, -y], dur: clamp((half * (Math.abs(round) + Math.abs(y))) / PI, LEAST_MS, PLAY.MS[3]), ms: 0, across: v * (p[1] - y) };
  }
  function step(ms, hand) {
    if (!isAslant()) { turn = way = null; return false; }
    const { st } = page.view.m, V = st.view, at = Math.atan2(V[3], V[0]), tap = tapped();
    if (tap) { turn = { at, p: tap.p, v: turn && ms > 0 ? wrapPi(at - turn.at) / ms : 0 }; way = null; return false; }
    way ??= begin(V); turn = null;
    way.ms += ms;
    const { disc } = parts, u = Math.min(1, way.ms / way.dur), was = way.left, left = way.left = way.goes.map((g) => leftOf(g, way.dur, u)), a = was[0] - left[0], c = Math.cos(a), s = Math.sin(a);
    if (hand !== way.hand) { const h = hand && disc.hand(), z = h && disc.toPoint(h.x, h.y)?.z; way.hand = hand; way.held = z ? apply3(invIso('E', V), [z[0], z[1], 1]) : null; }
    const [x, y] = placeOf(V, way.along), sx = x - c * x + s * y, q = way.held && apply3(V, way.held), dies = Math.exp(-ms / RUNS);
    const over = q ? q[0] - c * q[0] + s * q[1] - sx : way.across * RUNS * (1 - dies);
    way.across = q && ms > 0 ? over / ms : way.across * dies;
    parts.camera.carryBy([c, -s, sx + over, s, c, -left[1] - s * x - c * y, 0, 0, 1]);
    if (u < 1) return true;
    st.view = stripLevel(st.view); way = null;
    return false;
  }
  return { isOn: () => isAslant() && !tapped(), step };
}
