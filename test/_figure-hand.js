// _figure-hand.js — a hand on a figure that it turns, the Surface's (gl3.js) or the patch of Zip it up (zipview-hand.js), in Node: what each of the two is asked alike.
// `make()` gives a figure to hold: say(type, id, [x, y], more) an event, wait(ms) so long within the frame, frame() the next one, q() how it is turned (a quaternion), end() when it is over.
import assert from 'node:assert/strict';

export const FRAME = 1000 / 60;
/** How far it is from one to the other, degrees. */
export const turned = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)))) * 180) / Math.PI;
/** Degrees that a figure turns for a px of the hand (turn.js, SPIN_TURN). */
const PER_PX = (0.008 * 180) / Math.PI;

/** A hand goes 16 px a frame and lets go, the last move `at` ms and the lift `up` ms into the frame: the figure turns on evenly, no double step and no rest. */
export function throwsEvenly(make, types) {
  for (const pointerType of types) for (const [when, at, up] of [['late in it', 15, 15.5], ['early in it', 1, 2], ['in the next', 15, FRAME + 2]]) {
    const R = make(), steps = [], more = { pointerType };
    try {
      let x = 200, q = R.q();
      const frame = () => { R.frame(); const now = R.q(); steps.push(turned(q, now)); q = now; }, move = () => { R.wait(at); x += 16; R.say('pointermove', 1, [x, 300], more); };
      R.say('pointerdown', 1, [x, 300], more); R.frame();
      for (let i = 0; i < 12; i++) { move(); frame(); }
      move();
      if (up < FRAME) R.wait(up - at); else { frame(); R.wait(up - FRAME); }
      R.say('pointerup', 1, [x, 300], more);
      for (let i = 0; i < 4; i++) frame();
      const last = steps.slice(9), pace = 16 * PER_PX;
      assert.ok(Math.max(...last) < 1.02 * pace && Math.min(...last) > 0.8 * pace, `${pointerType}, let go ${when}: ${last.map((s) => s.toFixed(2)).join(' ')} for ${pace.toFixed(2)} a frame`);
    } finally { R.end(); }
  }
}

/** A pinch that has come to rest; one finger lifts, and the other slips by some px as it lifts too: the figure turns by those px, whichever stayed. One that goes on first throws it as one finger does. */
export function slipsAlone(make) {
  for (const first of [1, 2]) for (const slip of [0, 1, 4]) for (const later of [100, 500]) {
    const R = make();
    try {
      let e = 60;
      const at = (id) => [400 + (id === 1 ? -e : e), 300];
      R.say('pointerdown', 1, at(1)); R.wait(30); R.say('pointerdown', 2, at(2)); R.frame();
      for (let i = 0; i < 12; i++) { e *= 1.03; R.say('pointermove', 1, at(1)); R.say('pointermove', 2, at(2)); R.frame(); }
      for (let i = 0; i < 30; i++) R.frame();
      const q = R.q(), left = 3 - first, p = at(left);
      R.say('pointerup', first, at(first)); R.frame(); R.wait(later);
      if (slip) { p[0] += slip; R.say('pointermove', left, p); }
      R.say('pointerup', left, p);
      for (let i = 0; i < 160; i++) R.frame();
      assert.ok(Math.abs(turned(q, R.q()) - slip * PER_PX) < 0.02, `finger ${first} lifts first, the other slips by ${slip} px ${later} ms later: turned by ${turned(q, R.q()).toFixed(2)} degrees`);
    } finally { R.end(); }
  }
  const far = [1, 2].map((first) => {
    const R = make();
    try {
      R.say('pointerdown', 1, [340, 300]); R.wait(30); R.say('pointerdown', 2, [460, 300]); R.frame(); R.say('pointermove', 1, [330, 300]); R.say('pointermove', 2, [470, 300]); for (let i = 0; i < 30; i++) R.frame();
      const left = 3 - first, p = left === 1 ? [330, 300] : [470, 300], q = R.q();
      R.say('pointerup', first, first === 1 ? [330, 300] : [470, 300]); R.frame();
      for (let i = 0; i < 8; i++) { R.wait(9); p[1] += 10; R.say('pointermove', left, p); R.frame(); }
      R.wait(9); R.say('pointerup', left, p); for (let i = 0; i < 12; i++) R.frame();
      return turned(q, R.q());
    } finally { R.end(); }
  });
  assert.ok(far.every((d) => d > 80 * PER_PX + 15), `the finger that stays has gone 80 px and throws: ${far.map((d) => d.toFixed(1))} degrees twelve frames after it`);
}
