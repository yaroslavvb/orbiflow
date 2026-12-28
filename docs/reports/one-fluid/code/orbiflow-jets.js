// orbiflow-jets.js — the jets that Orbiflow puts on ∗∞∞ with both mirrors turning time round (k=*ii, tc=t2.r0.r0), read from the app (src/jets.js, buildJets) and told in this page's tile.
// Each does everything in one period: it flashes and dies away, swings from side to side, and for about half of the time its ink is black. The laws are the app's own (src/jet-packets.js).
const TAU = 2 * Math.PI, GOLD = 0.6180339887498949, frac = (x) => x - Math.floor(x), smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

/** Where each of the three that blow stands, which way it heads in the middle of its swing, and how far it swings to either side (radians). */
const PLACES = [{ x: -0.0728, y: 0, angle: Math.PI, sway: 0.75 }, { x: -0.5, y: 0.8768, angle: -1.2708, sway: 0.5 }, { x: -0.5, y: -0.8768, angle: 1.2708, sway: -0.5 }];
/** Their inks, each in two tones: azure, vermilion and emerald (src/ink-palette.js). */
export const JET_INKS = [[[0.05, 0.47, 0.95], [0.2, 0.78, 1]], [[0.98, 0.3, 0.1], [1, 0.62, 0.16]], [[0, 0.66, 0.46], [0.42, 0.88, 0.5]]];

/** How far through its round the jet of this number is. */
const round = (number, t, T) => frac(t / T + GOLD * number);
const flash = (ph) => (ph < 0.07 ? smooth(ph / 0.07) : Math.exp(-(ph - 0.07) / 0.2));
const dark = (ph) => (ph <= 0.46 || ph >= 0.94 ? 0 : ph < 0.5 ? smooth((ph - 0.46) / 0.04) : ph > 0.9 ? smooth((0.94 - ph) / 0.04) : 1);

/** Its ink's colour at the time t: two tones in turn, black through the dark part of its round, and nearly white in the flash. */
export function shade(number, t, T, deep, light) {
  const ph = round(number, t, T), bands = 2 * Math.round(T / 1.1), p = 2 * frac(0.5 * (bands * frac(t / T) + 0.37 * number)), tone = smooth(((p < 1 ? p : 2 - p) - 0.3) / 0.4), hot = 0.6 * flash(ph) ** 2, left = 1 - dark(ph);
  return deep.map((a, c) => { const x = a + (light[c] - a) * tone; return left < 1 ? x * left : x + (1 - x) * hot; });
}
/** How wide its ink is laid, in parts of the jet's radius. */
export const wideness = (number, t, T) => { const ph = round(number, t, T), d = dark(ph); return d > 0 ? 0.84 + 0.26 * d : 0.8 + 0.45 * flash(ph); };

/**
 * The three as jets of the engine. `score`: at so many even moments of the loop, where the jet heads and how hard it pushes. `at` and `blow`: from when on its ink is to be seen, and how long.
 * (The app's x runs the other way: there the piece begins at a mirror and here in the middle between two jets, so that the one that blows stands on the left.)
 */
export const orbiflowJets = (T = 6, moments = 120) => PLACES.map(({ x, y, angle, sway }, number) => {
  const r = 0.056, speed = 28 * r, score = Array.from({ length: moments }, (_, i) => {
    const t = i * T / moments, ph = round(number, t, T), a = angle + sway * Math.sin(TAU * t / T + 2.4 * number);
    return [Math.cos(a), Math.sin(a), (0.58 + 1.05 * flash(ph) + 0.18 * dark(ph)) * speed * speed / (2 * r)].map((v) => +v.toFixed(4));
  });
  return { x, y, dx: Math.cos(angle), dy: Math.sin(angle), r, number, at: T * frac(0.92 - GOLD * number), blow: 0.56 * T, score };
});
