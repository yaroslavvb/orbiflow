// two-taps.js — two taps on one place bring the picture nearer there, twice as large, as on a map: which two taps are one, how much nearer, and the way. One for every pane that shows the surface: the Pattern, and what
// Unfold has laid open (pattern-gestures.js), the Surface's figure (gl3.js), and the patch of Zip it up (vendor/zipper/render3d-hand.js).
//
// His note of Mon 28 Dec 2026, 18:19: "Double tap in the view should zoom in, so implement the zoom-in in the mobile view … maybe the double-click also. I should be able to, like, double-tap and zoom into the pattern."
// Until then a mouse's double click took the picture home, and two taps of a finger did nothing of their own.
//
// No tap waits to learn whether another comes: the first does at once what a tap does there, and it is the second that is told apart, as it lifts, and takes that back. It is told by the pointers and not by the browser's own event for it, which
// a finger brings about in some browsers alone, and never where a page keeps the first touch to itself.

import { smooth } from './gl-math.js';

/** What a reader of the screen hears of it, in the words for each pane. */
export const TWICE_SAYS = 'Two taps on one place bring it nearer there.';

/** So much nearer, in logarithm: twice as large. */
export const NEARER = Math.LN2;
/** The way takes so long, ms; and a third of that where little motion is asked for. */
export const WAY_MS = 300;
/** Where a picture can come no nearer it gives way by so much, in logarithm, and comes back: no tap is dead. */
export const GIVES = 0.07;

/**
 * How long after the first tap's lift the second may lift, ms, and how far from it, px. A finger's and a pencil's are what the patch of Zip it up has had from the first, and about what Android and iOS allow. Two clicks of a mouse have
 * the time that macOS and Windows give them where nobody has set another, and no more way than a click may go by itself.
 */
const FINGER = Object.freeze({ within: 380, apart: 36 }), MOUSE = Object.freeze({ within: 500, apart: 5 });
/** A press that is held longer than this, ms, is none of the two. */
const LONGEST = 320;

/** The taps of one pane. */
export function createTaps() {
  let first = null;
  return {
    /** A tap ends: { type, x, y, at, held }, the pointer's kind, its place in the window, when it lifted and how long it was down, ms. → is it the second of two on one place? */
    isSecond(tap) {
      const was = first, { within, apart } = tap.type === 'mouse' ? MOUSE : FINGER;
      first = tap.held <= LONGEST ? tap : null;
      if (!was || !first || was.type !== tap.type || !(tap.at - was.at <= within) || Math.hypot(tap.x - was.x, tap.y - was.y) > apart) return false;
      first = null;
      return true;
    },
    /** A hand has done something else since: a drag, a pinch. */
    forget() { first = null; },
  };
}

/** The way nearer, played out frame by frame: it sets off softly and comes to rest softly. One that is asked for while another is under way goes on from there, for the two are made together. */
export function createApproach(isCalm = false) {
  const long = isCalm ? WAY_MS / 3 : WAY_MS;
  let ways = [];
  const made = ({ by, ms, returns }) => by * (returns ? Math.sin(Math.PI * Math.min(1, ms / long)) ** 2 : smooth(ms / long));
  return {
    isOn: () => ways.length > 0,
    add(by = NEARER) { ways.push({ by, ms: 0, returns: false }); },
    /** The picture is at its end: it gives way, and comes back to it. */
    give() { ways = [{ by: -GIVES, ms: 0, returns: true }]; },
    clear() { ways = []; },
    /** What is still to come, in logarithm. */
    left: () => ways.reduce((sum, way) => sum + (way.returns ? 0 : way.by) - made(way), 0),
    /** A frame of dt ms. → how much nearer the picture comes in it */
    step(dt) {
      let by = 0;
      for (const way of ways) { const was = made(way); way.ms += dt; by += made(way) - was; }
      ways = ways.filter(({ ms }) => ms < long);
      return by;
    },
  };
}
