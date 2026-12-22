// unfold-first-leg.js — the first leg as it plays: how long it takes, how much each picture shows, and the scene on its way from
// the page's figure (unfold-figure.js) to the closed surface. Pure: no DOM, no WebGL.

import { clamp01, frameOf } from './unfold-scene.js';
import { turnAbout } from './unfold-cell.js';
import { smooth } from './vendor/zipper/geo/vec.js';
import { axesOf, qpow } from './turn.js';
import { mapUnfold } from './unfold.js';

/** How long the first leg takes, seconds: a motion; and a fade from one figure to the other, which has less to show. */
export const LEAD_SECONDS = 2.4, FADE_SECONDS = 1.5;
/** The first leg's length for a place (0 with none: the journey is The Folding's, as it was). */
export const leadSecondsOf = (place) => (!place ? 0 : place.kind === 'fade' && !place.sets ? FADE_SECONDS : LEAD_SECONDS);
/** Whether a still kaleidoscope plate starts straight on its painted tile, skipping the plain leftover figure leg (his note of Sat 19 Dec 2026, 13:00, on ∗238). */
export const skipsLead = (scene, place) => !!(scene && scene.fold && scene.fold.still && scene.group && scene.group.fold === 'disc' && place && place.kind === 'plate' && !place.exact);
/** The first leg's length for a scene and place: 0 when skipsLead holds, else leadSecondsOf(place). */
export const leadSecondsFor = (scene, place) => (skipsLead(scene, place) ? 0 : leadSecondsOf(place));

/**
 * How much of each picture shows at w of the first leg, and how the sheet looks:
 *   shape   0 the page's figure, 1 the folded surface (a motion; a stand-in is always 1)
 *   guest   how strong The Folding's picture is;   page   how strong the page's own figure is
 *   tone    how much of the print's second tone shows
 * A motion: the sheet comes up on the figure, which it lies on point for point, and only then moves; the print comes
 * last, when the motifs are no longer stretched. A stand-in: one picture fades into the other, both nearly whole in
 * the middle so that the ground never shows through the two.
 */
export function leadLook(place, w) {
  const x = clamp01(w);
  if (!place) return { shape: 1, guest: 1, page: 0, tone: 1 };
  if (place.kind === 'fade' && !place.sets) return { shape: 1, guest: smooth(x / 0.7), page: 1 - smooth((x - 0.3) / 0.7), tone: 1 };
  // The old plate has a thick mirror rim. Finish handing it over before the pouch
  // starts its turn, so the two rims are never seen going in different directions.
  if (place.carry) return { shape: smooth((x - 0.36) / 0.64), guest: smooth(x / 0.26), page: 1 - smooth((x - 0.1) / 0.26), tone: smooth((x - 0.55) / 0.45) };
  return { shape: smooth((x - 0.22) / 0.78), guest: smooth(x / 0.28), page: 1 - smooth((x - 0.1) / 0.3), tone: smooth((x - 0.55) / 0.45) };
}

/**
 * The first leg at w: the scene's points (its sheet, lines and marks) between the page's figure and the folded
 * surface. For a stand-in it is the folded surface throughout. Fills what mapUnfold fills.
 */
export function mapLead(scene, place, w) {
  if (scene.t !== 1) mapUnfold(scene, 1);                                    // (the lines' looks, the count of bad points: the folded scene's)
  // (the Klein bottle and the Möbius bands: one colour on the page, which has no inside of them to show. The sheet has two
  //  sides, and takes on the second as it goes over; or, where it does not move, ∞×, as the page's figure goes)
  if (place && place.oneSided) scene.twoTone = place.sets ? smooth((leadLook(place, w).shape - 0.1) / 0.6) : smooth((clamp01(w) - 0.35) / 0.65);
  if (!place || !place.sets) return scene;
  if (place.axis) scene.axis = place.axis;
  const s = leadLook(place, w).shape;
  // (the Klein bottle has no line on the page where it will pass through itself)
  if (place.oneSided) scene.axisSeen = smooth((s - 0.92) / 0.08);
  // Interpolate in the moving frame of the pouch. Rotate both shapes into that frame
  // about their common centre, including the rim, seams and markers, before blending.
  const carry = place.carry && s > 0 && s < 1;
  const before = carry && axesOf(qpow(place.carry, s)), after = carry && axesOf(qpow(place.carry, s - 1));
  for (const set of place.sets) {
    const { arr, from, to, spin, axle } = set;
    if (!carry) {
      for (let k = 0; k < arr.length; k++) arr[k] = from[k] + (to[k] - from[k]) * s;
      // (an end that starts turned far round its axle goes round it as it goes over)
      if (spin && s < 1) for (let i = 0; i < spin.length; i++) if (spin[i]) turnAbout(place.axles[axle[i]], spin[i] * (1 - s), arr, 3 * i);
      continue;
    }
    const c = place.cf;
    for (let k = 0; k < arr.length; k += 3) {
      const x = from[k] - c[0], y = from[k + 1] - c[1], z = from[k + 2] - c[2];
      const u = to[k] - c[0], v = to[k + 1] - c[1], h = to[k + 2] - c[2];
      for (let j = 0; j < 3; j++) {
        const p = j === 0 ? before.r : j === 1 ? before.u : before.e;
        const q = j === 0 ? after.r : j === 1 ? after.u : after.e;
        arr[k + j] = c[j] + (1 - s) * (x * p[0] + y * p[1] + z * p[2]) + s * (u * q[0] + v * q[1] + h * q[2]);
      }
    }
  }
  scene.frame = frameOf(scene.pos, scene.n, scene.size);
  return scene;
}
