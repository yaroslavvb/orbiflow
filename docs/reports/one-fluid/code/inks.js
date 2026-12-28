// inks.js — what each jet lays at every moment of its loop: the colour of its ink, how much of it, and how wide.
import { strength } from './engine.js';
import { shade, wideness } from './orbiflow-jets.js';

/** The inks of the small example, each in two tones: orange for what was blown, blue for what will be caught. (Told apart by every eye, and by their light.) */
export const ORANGE = [[0.98, 0.33, 0.04], [1, 0.66, 0.2]], BLUE = [[0.05, 0.4, 1], [0.34, 0.8, 1]];
export const INKS = (j, way) => (way > 0 ? ORANGE : BLUE);

/** How long a band of one tone and then the other is in the small example (seconds). */
const BAND = 0.34;
/** The jet's ink at the time t of its own loop, in the two tones: [red, green, blue, how much is laid, how wide]. */
export function inkOf(jet, t, T, [deep, light]) {
  if (jet.number !== undefined) return [...shade(jet.number, t, T, deep, light), 1, wideness(jet.number, t, T)];
  // (two tones in turn, and a hot beginning)
  const age = (((t - jet.at) % T) + T) % T, tone = 0.5 + 0.5 * Math.cos(2 * Math.PI * age / BAND), hot = 0.4 * Math.exp(-age / 0.1);
  return [...deep.map((a, c) => { const x = a + (light[c] - a) * tone; return x + (1 - x) * hot; }), strength(jet, t, T), 1];
}
