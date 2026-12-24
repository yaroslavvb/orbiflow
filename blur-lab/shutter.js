// What one picture shows of the way it came.
//
// A shutter is a handful of numbers. A step is the way from one picture to the next.
//   rate    pictures a second, as far as the screen can
//   blur    the length of the smear in steps. Up to 1 it begins and ends at once, a box. Beyond that its two ends fade,
//           up to a tent at 2. A longer box would be worse both ways. Or a rule that goes by the speed: 'today' is
//           Orbiflow's, and 'least' the least that hides the ghosts.
//   gap     the smear stops so many pixels short of the next copy, and what moves less than that stays sharp
//   follow  how much of the eye's own motion is taken out, 0 to 1. The eye is taken to be on the dot. Or 'most', as
//           much as still hides the ghosts from eyes that rest.
//   crisp   how much is put in again of what the hold of the screen takes from an eye that follows
//   layer   how much of the sharp picture lies over the smear, in the middle of it, 0 to 1
// 'least' and 'most' leave a number open. predict.js works it out for many steps, as a curve of points [step, number].
import { softEnd } from '../src/exposure.js';
import { sinc } from '../src/ghost-model.js';

export const plain = { rate: 120, blur: 1, gap: 0, follow: 0, crisp: 0, layer: 0 };
/** Which number a shutter leaves open, if any. */
export const openIn = ({ blur, follow }) => (blur === 'least' ? 'blur' : follow === 'most' ? 'follow' : null);

/**
 * The blur in steps for a picture whose dot goes `step` pixels and its fastest place `fast`, after `before`, on a screen
 * whose shorter side is `side` pixels.
 */
export function blurOf({ blur }, { step, fast = step, before = fast, side = 864, curve }) {
  if (blur === 'today') return 1 + softEnd(fast, 2, before, side);
  if (blur === 'least') return curve?.length ? along(curve, step) : 1;
  return blur;
}
export const followOf = ({ follow }, { step, curve }) => (follow === 'most' ? (curve?.length ? along(curve, step) : 0) : follow);
/** Between two points a curve goes straight over the logarithm of the step, and beyond the last it stays. */
export function along(points, step) {
  const i = points.findIndex(([x]) => x >= step);
  if (i <= 0) return points.at(i)[1];
  const [[x, a], [y, b]] = points.slice(i - 1, i + 1);
  return a + ((b - a) * Math.log(step / x)) / Math.log(y / x);
}
/** A blur as a box of some length, averaged once more over a part of that, its soft ends. */
export const shapeOf = (blur) => ({ length: Math.min(1, blur), soft: Math.max(0, blur - 1) });

/** How long the shutter is open, in steps, where the picture goes `step` pixels past the eye. */
export const openOf = (length, gap, step) => (step > 0 ? length * Math.max(0, 1 - gap / step) : 0);

/** Moments that lie closer than this, in CSS pixels, run together (GAP_SEEN_PX in src/ghost-model.js is 1.4). */
export const pitch = 1.3;
/** The moments for a smear of so many pixels, an even number. */
export const momentsFor = (reach) => Math.min(256, Math.max(2, 2 * Math.ceil(reach / pitch / 2)));

/** What a smear leaves of a wave that passes `phi` times a step. Its middle keeps the phase. */
export const gainOf = (phi, length, soft) => sinc(length * phi) * sinc(soft * length * phi);
