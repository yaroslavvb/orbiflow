import { parseHexRgb } from '../../../src/gl-math.js';
import { mirrorInk4, themeOf } from '../../../src/marks.js';

/** A mirror's line in the picture, by night (dark) or by day: the ground that it lies on, and what a whole line is there, each as three numbers of 255. */
export function mirrorOn(dark) {
  const [r, g, b, a] = mirrorInk4(dark), ground = parseHexRgb(themeOf(dark).ground).map((v) => 255 * v);
  return { ground, line: [r, g, b].map((v, i) => ground[i] + a * (255 * v - ground[i])) };
}
