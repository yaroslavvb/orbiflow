// place-hand.js — the hand that moves a whole picture in its pane: Alt (Option) with a drag, or three fingers. One hand for
// every pane that shows a figure: the Pattern (pattern-gestures.js), the Surface and Unfold (gl3.js), Zip it up (zipview-hand.js).
//
// His note of Sat 26 Dec 2026, 21:34, of Riemann's sphere, which a zoom about the pointer had left nearly a radius beside the
// middle: "I should have an option, maybe like holding Alt, where I can pan the whole picture. So in Riemann's sphere, it's set in
// the wrong location, so I want to be able to Alt, Drag, to move it to a better place." An ordinary drag turns the surface under the
// pointer. This one leaves the surface as it lies, and the picture of it goes with the hand px for px, its outline too.
//
// It has no run: what is put down stays where it was put.

import { LOOSENS, playedPart } from './release.js';
import { pressHolds } from './wheel-route.js';

/** What a reader of the screen hears of it, in the words for each pane. */
export const PLACE_SAYS = 'With Alt held, or with three fingers, a drag moves the whole picture in its pane.';

/** How long a step of the hand takes to come through, ms: a mouse's in one stage and a finger's in two, as in a drag that turns the surface (pattern-gestures.js, DRAG_TAU and WHEEL_TAU). */
const MOUSE_TAU = 22, TOUCH_TAU = 24;
/** What is left of a step when it is less than this is made at once, px. */
const REST_PX = 0.05;
/** So much of a disc or a ball stays in its pane, px: no hand takes it out of sight. What has no such side keeps its middle there: a figure in space, a patch, a strip, a rosette. */
export const IN_SIGHT = 48;

/** Where a picture's middle c may stand in a pane that ends at `ends`, [width, height]: there, or, where that is more than `out` px beside the pane, as near to it as is just so far out. */
export function keptInSight(c, out, ends) {
  const near = c.map((v, i) => Math.min(ends[i], Math.max(0, v))), off = Math.hypot(c[0] - near[0], c[1] - near[1]), most = Math.max(0, out);
  return off > most ? c.map((v, i) => near[i] + ((v - near[i]) * most) / off) : c;
}

/** Is Alt held at this event of a pointer, and neither Control nor Cmd? */
export const holdsAlt = (ev) => pressHolds(ev, 'alt') && !ev.ctrlKey && !ev.metaKey;

/** Does this press ask for the whole picture: a finger, a pencil or the main button, with Alt held? */
export const asksForPlace = (ev) => holdsAlt(ev) && !(ev.pointerType === 'mouse' && ev.button !== 0);

/**
 * The measure in which a picture's place is told, px: how far its middle stands from where it would, right and down, in the radius that a disc
 * has at zoom 1 in a pane `wide` by `high` (disc.js, RpxBase). A link has it so in a window of another size too.
 */
export const placeUnit = (wide, high) => 0.47 * Math.min(wide, high);
/**
 * The same in px, for a figure whose middle would stand at `mid` in what is clear of the pane, `wide` by `high`. The pane itself goes on to `ends`, beneath the panel, and the middle stays in it: how far a figure
 * reaches within the round frame that it is fitted into is not known here, and with some of that frame in the pane most of them can be wholly out of it. (out: but it may stand so far beside it, where a zoom about a place of the figure
 * itself has taken it there, for that place is in sight: two-taps.js)
 */
export const placePx = (place, share, mid, [wide, high], ends = [wide, high], out = 0) => {
  if (!(share > 0) || !(place[0] || place[1])) return [0, 0];
  const unit = placeUnit(wide, high) * share;
  return keptInSight(mid.map((v, i) => v + place[i] * unit), out, ends).map((v, i) => v - mid[i]);
};

/** The hand of one pane. Its places are px of the window. */
export function createPlaceHand() {
  const hands = new Map();                    // the pointers that hold the picture, each where it was last
  let soft = false;
  let far = [0, 0], left = [0, 0];            // what the picture has still to go: a finger's way comes through both, a mouse's through the second alone
  let over = [0, 0];                          // what it was asked to go and could not, at the edge of the pane: made first when the hand comes back
  let spot = [0, 0];                          // the place of the window that the picture is held at, as it stands
  let loose = [1, 1];                         // across and down, how much of what they hold back in full those two do (release.js, playedPart)
  const rest = () => Math.abs(far[0]) + Math.abs(far[1]) + Math.abs(left[0]) + Math.abs(left[1]);
  const drop = () => { far = [0, 0]; left = [0, 0]; over = [0, 0]; };
  /** The hand is all of its pointers: their middle, less what is still to go. */
  const anchor = () => {
    const n = hands.size;
    if (n) spot = [0, 1].map((i) => [...hands.values()].reduce((sum, at) => sum + at[i], 0) / n - far[i] - left[i]);
  };
  const H = {
    held: () => hands.size > 0,
    has: (ev) => hands.has(ev.pointerId),
    /** Is it at work: held, or with some of its way still to go? */
    on: () => hands.size > 0 || rest() > 0,
    moving: () => rest() > 0,
    /** Where it holds the picture: px of the window. */
    at: () => spot.slice(),
    /** One pointer more is on the picture. goes: how much of their way, across and down, it goes already with two fingers that a third has come to. */
    take(ev, goes = [0, 0]) {
      if (!hands.size) { drop(); soft = ev.pointerType !== 'mouse'; loose = goes.map((v) => 1 - v); }
      hands.set(ev.pointerId, [ev.clientX, ev.clientY]);
      anchor();
    },
    /** One of them moves: the picture goes as their middle does. */
    goes(ev) {
      const at = hands.get(ev.pointerId), to = [ev.clientX, ev.clientY], by = soft ? far : left;
      for (const i of [0, 1]) { by[i] += (to[i] - at[i]) / hands.size; at[i] = to[i]; }
    },
    /** One lets go. What the picture has still to go it goes, and no farther. */
    lifts(ev) { hands.delete(ev.pointerId); anchor(); },
    letGo() { hands.clear(); drop(); },
    drop,
    /** One frame, dt ms long: move(dx, dy, x, y) takes the picture along from the place (x, y) that it is held at, and says how far it went where that was not all. */
    play(dt, move) {
      if (!(rest() > 0)) return false;
      const at = spot, step = [0, 0];
      for (const i of [0, 1]) {
        const part = playedPart(dt, soft ? TOUCH_TAU : MOUSE_TAU, loose[i]), comes = far[i] * part;
        loose[i] = Math.min(1, loose[i] + dt / LOOSENS);
        far[i] -= comes; left[i] += comes;
        step[i] = left[i] * part; left[i] -= step[i];
      }
      if (rest() < REST_PX) { for (const i of [0, 1]) step[i] += far[i] + left[i]; far = [0, 0]; left = [0, 0]; }
      const go = step.map((v, i) => v + over[i]), made = move(go[0], go[1], at[0], at[1]) || go;
      over = go.map((v, i) => v - made[i]);
      spot = at.map((v, i) => v + step[i]);
      if (!hands.size && !(rest() > 0)) over = [0, 0];
      return rest() > 0;
    },
  };
  return H;
}
