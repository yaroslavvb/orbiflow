// What an eye makes of a moving picture, by a model. Nobody's eye was asked.
//
// A screen holds each picture until the next. Take one wave of the pattern, u cycles a pixel along the motion, on a
// pattern that goes `step` pixels a picture, before an eye that goes `eye` pixels in the same time. The wave passes
// phi = u step times a picture. What reaches the retina is the true motion and, beside it, one image for every whole
// number k ≠ 0. That image turns (u (step − eye) − k) times a picture there, and its strength is that of the shutter
// times sinc(phi − k), the hold of the screen. So
//   · before an eye that rests, a wave with phi near k stands still or crawls. Those are the ghosts.
//   · before an eye that follows a slide, every image flickers at the picture rate or faster, and is hardly seen. What
//     is left is the true wave, less sinc(phi): the hold drags each picture one step across the retina, whatever is
//     drawn.
//   · on a wheel an eye can follow one place only, and the others leave ghosts by their way past it.
// The weights are those of Orbiflow's own meter (src/ghost-model.js), and for an eye at rest so are the numbers.
import { EDGE_FROM, EDGE_LIGHT, GHOST_FROM, PRINT_EDGES, csf, sinc } from '../src/ghost-model.js';
import { gainOf, openOf } from './shutter.js';

const pixelsPerDegree = 45; // CSS pixels to a degree, at arm's length from a laptop or a tablet
/**
 * Pixels a second beyond which few eyes keep up with a dot, on a slide of `way` pixels or round a circle of so many.
 * That is 60 degrees a second (Leist and others 1987), one turn a second (Soechting and others 2010), and an eye needs
 * a third of a second to get there, so a dot that is gone after .6 is lost too.
 */
export const tooFast = (kind, way) => Math.min(60 * pixelsPerDegree, way / (kind === 'spin' ? 1 : 0.6));

const edges = (u) => Math.exp(-((Math.PI * u) ** 2)) / (EDGE_FROM * EDGE_FROM + u * u) ** 1.5;

/**
 * The ghosts in just-noticeable differences, where the pattern goes `step` pixels a picture and the eye `eye` pixels
 * the same way. The shutter takes the eye for one that goes `guess` pixels, and has a length, soft ends and so on. It
 * is crisp for the way of the `dot`.
 */
export function ghostsOf(shutter, { step, eye = 0, guess = 0, dot = step, rate }) {
  const { length, soft, follow, gap, layer, crisp } = shutter;
  const past = step - eye; // over the retina
  if (!(Math.abs(past) > 0.01)) return 0;
  const way = step - follow * guess; // what the smear goes over
  const open = openOf(length, gap, Math.abs(way));
  const { d, weights } = seen(step, past, rate);
  let sum = 0;
  weights.forEach((weight, i) => {
    const u = GHOST_FROM / Math.abs(past) + (i + 0.5) * d;
    const kept = (layer + (1 - layer) * gainOf(u * way, open, soft)) * (1 + crisp * (1 - sinc(u * dot)));
    sum += weight * kept * kept;
  });
  return PRINT_EDGES.jets * Math.sqrt(EDGE_LIGHT * sum * d);
}

// How much an eye sees of each wave that a picture without any blur would show wrong. It takes most of the work and does
// not depend on the shutter, so it is kept.
const known = new Map();
function seen(step, past, rate) {
  const key = [step, past, rate].map((x) => x.toFixed(2)).join();
  if (known.has(key)) return known.get(key);
  const [size, top] = [Math.abs(past), Math.min(0.5, 60 / pixelsPerDegree)];
  const d = 1 / 16 / Math.min(1024, Math.max(size, Math.abs(step))); // as fine as Orbiflow's meter
  const weights = [];
  for (let u = GHOST_FROM / size + d / 2; u < top; u += d) {
    let light = 0;
    for (const k of images(u * step, u * past)) light += (sinc(u * step - k) * csf(u * pixelsPerDegree, (u * past - k) * rate)) ** 2;
    weights.push(edges(u) * light);
  }
  if (known.size > 1500) known.clear();
  known.set(key, { d, weights });
  return { d, weights };
}
// The images that can matter are those that the hold keeps and those that stand on the retina.
function images(phi, past) {
  const near = [phi, past].flatMap((x) => [-1, 0, 1].map((n) => Math.round(x) + n));
  return new Set(near.filter((k) => k !== 0));
}

/**
 * A border between the dark and an ink as it lies on the retina of an eye that follows it: its light from one side to
 * the other, at n places over `width` pixels. The hold of the screen is in it, one step of the eye.
 */
export function borderOf({ length, soft, follow, gap, layer, crisp }, { step, eye = step, guess = step }, n = 1201) {
  const hold = Math.abs(eye);
  const way = Math.abs(step - follow * guess);
  const long = openOf(length, gap, way) * way;
  const width = 2.2 * (hold * (1 + (crisp > 0)) + long * (1 + soft)) + 4;
  const d = width / (n - 1);
  const sharp = Float64Array.from({ length: n }, (_, i) => Math.max(0, Math.min(1, i - (n - 1) / 2 + 0.5)));
  let shown = mean(mean(sharp, long / d), (soft * long) / d).map((x, i) => x * (1 - layer) + sharp[i] * layer);
  if (crisp) {
    const lost = mean(shown, hold / d);
    shown = shown.map((x, i) => Math.max(0, x + crisp * (x - lost[i]))); // a screen has nothing darker than the dark
  }
  return { width, light: mean(shown, hold / d) };
}
// The mean over a box of w places round each, with what lies outside as it is at the end.
function mean(f, w) {
  if (w < 1e-6) return f;
  const sum = new Float64Array(f.length + 1);
  for (let i = 0; i < f.length; i++) sum[i + 1] = sum[i] + f[i];
  const last = f.length;
  const upTo = (x) => {
    if (x <= 0) return x * f[0];
    if (x >= last) return sum[last] + (x - last) * f[last - 1];
    const i = Math.floor(x);
    return sum[i] + (x - i) * f[i];
  };
  return f.map((_, i) => (upTo(i + 0.5 + w / 2) - upTo(i + 0.5 - w / 2)) / w);
}

/** How wide that border is from a tenth to nine tenths of the way, in pixels. */
export function edgeOf(shutter, motion) {
  const { width, light } = borderOf(shutter, motion);
  const middle = (light.length - 1) / 2;
  const to = (level, step) => {
    let i = middle;
    while (step * (light[i] - level) < 0 && light[i + step] !== undefined) i += step;
    const over = (light[i] - level) / (light[i] - light[i - step] || 1);
    return i - step * (i === middle ? 0 : over);
  };
  return ((to(0.9, 1) - to(0.1, -1)) * width) / (light.length - 1);
}
