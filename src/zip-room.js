// zip-room.js — how much room the handles of Zip it up need before the eye. Pure: no DOM.
//
// The eye of the patch stands still from the first ball on (zipview.js, ballFrame), so far off that the cone points and the corners of the mirrors have room, as they stand in any of its pictures (zipspike.js, roomFor). A handle reaches 0.6 of the
// ball's radius out of it, and leans down on the screen, where one looks into its arch: until Wed 30 Dec 2026 the lowest handle of oo, ooo and oof lay behind the strip of keys in the end, on the phone, the iPad and the laptop, and in
// Spacesheep's frame the window's edge cut the left one of oooo.
//
//   handlesOf({ steps })   the handles of a patch as balls before the eye, [x, y, z, r], in every picture that has them, and on the ball's way from each to the next (render3d-camera.js, leastFrame, takes them)

import { handleLine } from './vendor/zipper/geo/features.js';
import { EYE, RIGHT, UP } from './vendor/zipper/geo/layouts.js';
import { dot, rotate, sub } from './vendor/zipper/geo/vec.js';
import { turnTo } from './vendor/zipper/zipper/moves.js';
import { ballLook, ballOf, slots } from './vendor/zipper/zipper/view.js';

/** So many balls lie along the middle of a handle, one at each foot, and so many places of the ball are asked for on its way from one picture to the next, both of them among these. */
const ALONG = 17, ON_THE_WAY = 9;

/** steps: of a patch, as zipview.js has them (stepsOf). */
export function handlesOf({ steps }) {
  const [slot] = slots(1).list, evenly = (n) => Array.from({ length: n }, (_, i) => i / (n - 1));
  return steps.flatMap((s) => {
    const [after] = s.looksAfter;
    if (after.kind !== 'ball' || !after.tubes.length) return [];
    const L = ballOf(slot, 20, after), { axis, angle } = turnTo({ s, slot, look: ballLook(s.looks0[0], s.before.comps[0]) });
    return after.tubes.flatMap(({ a, b }) => {
      const { curve, rt } = handleLine(L, a, b);
      return evenly(ALONG).flatMap((x) => evenly(ON_THE_WAY).map((w) => { const p = rotate(sub(curve.at(x * curve.length).p, slot.center), axis, (w - 1) * angle); return [dot(p, RIGHT), dot(p, UP), dot(p, EYE), rt]; }));
    });
  });
}
