/**
 * The inks, in the order of the page's feature colours (blue, vermilion, green, purple, amber, sky, pink, olive),
 * each as two tones: the jet alternates between them.
 */
export const JET_INKS = [
  { name: 'azure',     a: [0.05, 0.47, 0.95], b: [0.20, 0.78, 1.00] },
  { name: 'vermilion', a: [0.98, 0.30, 0.10], b: [1.00, 0.62, 0.16] },
  { name: 'emerald',   a: [0.00, 0.66, 0.46], b: [0.42, 0.88, 0.50] },
  { name: 'violet',    a: [0.58, 0.20, 0.86], b: [0.90, 0.38, 0.92] },
  { name: 'amber',     a: [1.00, 0.70, 0.05], b: [1.00, 0.88, 0.36] },
  { name: 'cyan',      a: [0.04, 0.72, 0.86], b: [0.46, 0.94, 0.92] },
  { name: 'rose',      a: [0.96, 0.22, 0.50], b: [1.00, 0.56, 0.68] },
  { name: 'lime',      a: [0.52, 0.76, 0.06], b: [0.82, 0.92, 0.30] },
];
/** An ink as a swatch shows it: between its two tones, nearer the second. */
export const swatchOf = ({ a, b }) => [0, 1, 2].map((i) => Math.min(1, 0.35 * a[i] + 0.65 * b[i]));

/**
 * The inks of a colouring of n colours ("Time + Color"), by their numbers in JET_INKS: as far apart round the wheel
 * as n allows, and the first one azure.
 */
const TC_INK_ORDER = {
  1: [0], 2: [0, 1], 3: [0, 1, 2], 4: [0, 6, 4, 2], 5: [0, 3, 6, 4, 2], 6: [0, 3, 6, 1, 4, 2],
  7: [0, 3, 6, 1, 4, 7, 2], 8: [0, 3, 6, 1, 4, 7, 2, 5],
};
/** The ink of the colour number c of a colouring of n colours. */
export const tcInk = (n, c) => { const o = TC_INK_ORDER[Math.max(1, Math.min(8, n))]; return JET_INKS[o[((c % o.length) + o.length) % o.length]]; };

/** The colour a copy's scroll fills with: the Jets' ink of that number, between its two tones. */
export function clockInk(n, c) {
  const k = tcInk(Math.max(2, n), c);
  return [0.3 * k.a[0] + 0.7 * k.b[0], 0.3 * k.a[1] + 0.7 * k.b[1], 0.3 * k.a[2] + 0.7 * k.b[2]].map((x) => Math.min(1, x));
}

/** The hue of a colour (degrees), or null for a gray. */
const hueOf = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!(d > 1e-4)) return null;
  const h = mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (60 * h + 360) % 360;
};
/**
 * An ink of the picture as a copy of another kind shows it ("Time + Color", n colours): the colour number it is
 * nearest to in hue goes where `perm` sends it, and the ink's hue is turned by as much as that takes; how light and
 * how strong it is stay. A gray (the pencil's dark ink, a white spark) has no colour number, and stays.
 *   rgb    the ink, 0 to 1
 *   perm   a thing of the colour c in the stroke's copy is of the colour perm[c] in the other
 */
export function tcRecolour(n, rgb, perm) {
  if (!(n > 1) || !perm || !rgb) return rgb;
  const h = hueOf(rgb[0], rgb[1], rgb[2]);
  if (h === null) return rgb;
  const hues = [];
  let from = -1, least = Infinity;
  for (let c = 0; c < n; c++) {
    const k = tcInk(n, c), hk = hueOf(0.5 * (k.a[0] + k.b[0]), 0.5 * (k.a[1] + k.b[1]), 0.5 * (k.a[2] + k.b[2]));
    hues.push(hk);
    if (hk === null) continue;
    const d = Math.min(Math.abs(hk - h), 360 - Math.abs(hk - h));
    if (d < least) { least = d; from = c; }
  }
  if (from < 0) return rgb;
  const to = perm[from];
  if (to === from || hues[to] === null || hues[to] === undefined) return rgb;
  // (the same colour, its hue turned: lightness and strength kept)
  const mx = Math.max(rgb[0], rgb[1], rgb[2]), mn = Math.min(rgb[0], rgb[1], rgb[2]), d = mx - mn;
  const h2 = ((h + hues[to] - hues[from]) % 360 + 360) % 360, x = h2 / 60, i = Math.floor(x) % 6, f = x - Math.floor(x);
  const p = mn, q = mx - d * f, t = mn + d * f;
  return i === 0 ? [mx, t, p] : i === 1 ? [q, mx, p] : i === 2 ? [p, mx, t] : i === 3 ? [p, q, mx] : i === 4 ? [t, p, mx] : [mx, p, q];
}
