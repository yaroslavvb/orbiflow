// turn-hand.js — the hand that turns the picture about its middle: Shift, or Cmd, with a drag (pattern-gestures.js has it, on every chart that a hand can turn).
//
// His notes: Sat 19 Dec 2026, 12:59, "If I do shift-drag, it should rotate the circle, and it should snap to points of interest"; Tue 22 Dec, 17:24, "maybe a command drag will
// rotate around a center. and also add snapping". The stops are where the pattern stands upright (turn-stops.js).
//
// The picture goes round with the pointer. Near a stop it is drawn to it, stands there while a slow hand goes on for a little way, and comes after it again. How far it stands from such a hand goes by where that is alone, and evenly, so
// it never leaps. (Until Sun 27 Dec 2026 it did, by as much as 4.5 degrees: 31 px at 400 px from the middle.) A hand that goes by the stops fast feels nothing of them, and one that comes to rest near a stop has the picture glide into it.
// There is no run: as the hand lets go the picture stays where that has it.

import { clamp, smoothstep, wrapTurn } from './gl-math.js';
import { pressHolds } from './wheel-route.js';

const DEG = Math.PI / 180;
/** So near to a stop, radians, the picture is drawn to it, and so near it stands there: 13 px of the hand's own way on either side, 250 px from the middle. (No two stops are nearer than 15 degrees to one another: turn-stops.js) */
export const PULLS = 7 * DEG, HOLDS = 3 * DEG;
/** The stops of a pattern that has nothing to go by, from where the hand began. */
export const FIXED_STOPS = Object.freeze([0, 45, 60, 90, 120, 135, 180, 225, 240, 270, 300, 315].map((d) => Object.freeze({ by: wrapTurn(d * DEG), of: null })));
/** A hand that turns no faster than this feels all of a stop, and one that turns faster than that nothing, radians in an ms; over how long its pace is taken, and how long a stop takes to get hold of a picture or to let go of it, ms. */
const SLOW = 40 * DEG / 1000, FAST = 120 * DEG / 1000, PACE_TAU = 60, GRIP_MS = 120;
/** How long a step of the hand takes to come through, ms: as in a drag that slides the picture (pattern-gestures.js, DRAG_TAU); and the sign of a stop to come and to go (turn-sign.js). */
const HAND_TAU = 22, GLOW_TAU = 50;
/** What is left of it when it is less than this is made at once, radians; and the circle about the middle, px, inside of which a hand turns the picture no faster than on it (wentRound), or of a small picture such a part of its radius. */
const REST = 1e-5, HOLE = 48, OF_IT = 1 / 6;

/** Does this press ask for a turn: a finger, a pencil or the main button, with Shift or Cmd held and neither Control nor Alt? */
export const asksForTurn = (ev) => !!ev && !ev.ctrlKey && !ev.altKey && (pressHolds(ev, 'shift') || pressHolds(ev, 'meta')) && !(ev.pointerType === 'mouse' && ev.button !== 0);

/**
 * How far round a middle a hand goes, radians, as a clock goes, that is drawn straight from one place to another, [x, y], px from there. Out of a circle of `hole` px that is the angle between the two, and what it holds stays under it. Inside of it the hand turns
 * the picture no faster than on the circle itself, and the less the nearer to the middle it passes; and what it has under it as it comes out is what it holds from there on. (By the angle alone a hand that went by 9 px beside the middle, 12 px a picture, whipped the
 * picture round by 45 degrees in one, and one that went through it by 96. Until Fri 1 Jan 2027)
 */
export function wentRound([x0, y0], [x1, y1], hole) {
  const dx = x1 - x0, dy = y1 - y0, far = x0 * x0 + y0 * y0, long = dx * dx + dy * dy, goes = x0 * dx + y0 * dy, past = x0 * dy - y0 * dx;
  if (!(long > 0)) return 0;
  // (from which part of the way to which it is in the circle)
  const cuts = goes * goes - long * (far - hole * hole), half = cuts > 0 ? Math.sqrt(cuts) : 0, enters = cuts > 0 ? clamp((-goes - half) / long, 0, 1) : 1, leaves = cuts > 0 ? clamp((half - goes) / long, 0, 1) : 1, rest = 1 - leaves;
  return Math.atan2(enters * past, far + enters * goes) + (leaves > enters ? (past * (leaves - enters)) / (hole * hole) : 0) + Math.atan2(rest * past, far + 2 * leaves * goes + leaves * leaves * long + rest * (goes + leaves * long));
}

/** How far from a stop the picture stands, radians, when the hand is `d` from it: at the stop up to HOLDS, with the hand from PULLS on, and evenly between the two, where it comes to the hand's own pace. */
export function drawnTo(d) {
  const part = (Math.abs(d) - HOLDS) / (PULLS - HOLDS);
  if (part >= 1) return d;
  return part <= 0 ? 0 : Math.sign(d) * PULLS * part * part * (3 - 2 * part - (1 - HOLDS / PULLS) * (1 - part));
}
/** The stop nearest to a turn, and how far past it that is, radians. */
function nearestStop(turn, stops) {
  let stop = null, d = Infinity;
  for (const s of stops) { const off = wrapTurn(turn - s.by); if (Math.abs(off) < Math.abs(d)) { stop = s; d = off; } }
  return { stop, d };
}

/** The hand of one pane. Its places are px of the pane, its turns radians, anticlockwise on the screen. */
export function createTurnHand() {
  let id = null, mid = [0, 0], spot = [0, 0];
  let hand = 0, seen = 0, shown = 0;          // how far round the hand is; how much of that has come through; and how far round the picture is
  let want = 0, pace = 0, grip = 0;           // how much further a stop would have the picture; how fast the hand goes; and how much of the stop is felt
  let ask = () => null, stops = null, from = 0;   // whom the stops are asked of, what they are, and how far round the picture was when they were asked for
  let near = null, glow = 0, lit = 0;             // the stop that the picture is at or near, how strongly that is shown, and how strongly it is to be
  const about = (hole) => (x0, y0, x1, y1) => wentRound([x0 - mid[0], y0 - mid[1]], [x1 - mid[0], y1 - mid[1]], hole);
  let goesRound = null;                           // how far round the hand goes from px to px, as a clock goes. (A ring has a hole of its own, in which a hand holds nothing: hand-chart.js, roundBy)
  const drop = () => { id = null; hand = seen = shown = want = pace = grip = from = glow = lit = 0; stops = near = null; };
  // (a hand begins, and goes on by other stops, as one that is too fast to feel them: a picture that stands a degree beside one glides there with the next steps, and does not leap)
  const asks = () => { hand += shown - seen; seen = from = shown; want = grip = 0; pace = FAST; stops = ask(); if (!stops?.length) { stops = FIXED_STOPS; from = 0; } };
  const H = {
    held: () => id !== null,
    has: (ev) => id !== null && ev.pointerId === id,
    /** Has the picture still some of its way to go, or the sign? */
    moving: () => hand !== seen || shown !== seen + want || glow !== lit,
    /** Where the pointer is, and what the picture is turned about. */
    at: () => spot, middle: () => mid,
    /** r: the picture's radius, px.  turnStops(): the stops from how the picture stands now (turn-stops.js); none: the fixed ones. They are asked for as the hand comes down, where the picture stands still as yet: for a surface new to the page it takes some ms. */
    take(ev, place, middle, r, turnStops, roundBy = null) { drop(); id = ev.pointerId; mid = middle; spot = place; ask = turnStops; goesRound = roundBy ?? about(Math.min(HOLE, OF_IT * r)); asks(); },
    goes(place) { hand -= goesRound(...spot, ...place); spot = place; },
    lifts() { id = null; lit = 0; },
    drop,
    /** Something else has moved the picture: the stops are asked for again as the hand goes on. */
    anew() { stops = near = null; glow = lit = 0; },
    /** One frame, dt ms long. → how far the picture is to turn */
    play(dt) {
      if (!H.moving()) return 0;
      if (!stops) asks();
      const was = seen;
      seen += (hand - seen) * (1 - Math.exp(-dt / HAND_TAU));
      if (Math.abs(hand - seen) < REST) seen = hand;
      pace += (Math.abs(seen - was) / dt - pace) * (1 - Math.exp(-dt / PACE_TAU));
      const { stop, d } = nearestStop(seen - from, stops), feels = 1 - smoothstep(SLOW, FAST, pace), stood = shown;
      want = drawnTo(d) - d; grip += clamp(feels - grip, -dt / GRIP_MS, dt / GRIP_MS);
      shown = seen + grip * want;
      // (what stands upright is shown while the hand is down, as strongly as the stop has hold of the picture)
      near = stop; lit = id !== null && stop.of ? grip * (1 - smoothstep(HOLDS, PULLS, Math.abs(d))) : 0;
      glow += (lit - glow) * (1 - Math.exp(-dt / GLOW_TAU));
      if (Math.abs(lit - glow) < 0.01) glow = lit;
      return shown - stood;
    },
    /** What stands upright, to be shown (turn-sign.js): { of, by, glow }, the stop's own thing, how far the picture has turned since the stops were asked for, and how strongly it is shown; null: nothing does. */
    sign: () => (glow > 0 && stops && near?.of ? { of: near.of, by: shown - from, glow } : null),
    /** For the checks: how far round the hand is, and the picture, and where the stops are from how that stood as the hand came. */
    state: () => (id === null && !H.moving() ? null : { held: id !== null, hand, turned: shown, stops: (stops || []).map(({ by }) => wrapTurn(by + from)) }),
  };
  return H;
}
