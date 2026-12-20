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

/**
 * The inks of a colouring of n colours ("Time + Color"), by their numbers in JET_INKS: as far apart round the wheel
 * as n allows, and the first one azure.
 */
export const TC_INK_ORDER = {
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
