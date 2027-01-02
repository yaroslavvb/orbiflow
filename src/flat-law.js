// flat-law.js — the Quotient and the Pants of a flat surface as a law: which colour each point of the plane has, asked of
// the point and not of the pieces.
//
// His note of Tue 22 Dec 2026, 12:10, at ∗632 on Riemann's sphere: "the Riemann sphere doesn't go all the way to infinity;
// there's a big hole in there. So I think I solved it already with Clocks. So I need to solve it for the regular quotient
// visualization." Until then these two were painted there piece by piece on a canvas, and a list of pieces ends somewhere:
// 270 px from the plane's infinity, in a ragged rim, after a fifth of a second a frame. His word for the Clocks was a
// "custom solution" (Sat 12 Dec 2026, 21:57), and this is theirs for the prints that are fills.
//
// Every border in these two prints is a whole straight line of the plane: the mirrors of the bigger group (kaleido.js),
// the cuts between two pairs of pants and the lines through the cone points along them (pants-flat.js). Lines that are
// parallel stand at equal steps. So the whole picture is said by a few families of lines, eight at most, and a point's colour
// by how many lines of each lie between it and a place that is known. The painter (domain-gl.js) does that at every
// pixel: the borders are sharp at any zoom, no piece comes or goes, a slider makes nothing anew, and where a pixel
// holds many pieces it is given their light in its share of each, so that infinity is the prints' own mean.
//
//   flatLawOf(model, print, cut)  the law of 'quotient', 'pants' or 'checker' on a flat surface with a lattice, or null
//   LAW_MOST                      how many families a law has at most
//
// A LAW is
//   fams   [{ k: [kx, ky], c, flips, line, sheared }]: the lines of a family lie where t = kx x + ky y + c is a whole number
//          (x, y: the model's plane). Going over one, `flips` changes: 'tone' (light and deep), 'hue' (the pair of pants)
//          or null. `line`: what is drawn along it: 'thin' (the pieces' sides, a mirror), 'cut' or null.
//   shear  null, or { off: [even, odd], step }: the family marked `sheared` is laid anew in every row between two cuts (a
//          pillow's Twist slides the rows along each other): from its t goes off[r mod 2] + floor(r / 2) step, r the
//          row's number, the whole part of the hue family's t.
//   tones  [[light, deep], [light, deep]]: the colours of the two pairs of pants, #rrggbb. A surface that nothing cuts in
//          two has the first alone.
//   lines  { thin, cut }: { rib, wmax, look, inks: [of the first pair of pants, of the second] } or null.

import { hasWholeTile, kaleidoLaw } from './kaleido.js';
import { fillsPlane } from './print-kinds.js';
import { pantsLawFlat } from './pants-flat.js';
import { CHECKER_INKS, QUOTIENT_PALETTE } from './quotient-palette.js';

export const LAW_MOST = 8;

const kept = new WeakMap();

/** The law of a print of fills on a flat surface that has a lattice, kept with the model while its shape is the same; null for any other print or surface. */
export function flatLawOf(model, print, cut = null) {
  if (!model || model.kind !== 'E' || !model.st || model.st.frieze || model.st.rosette) return null;
  if (!fillsPlane(print)) return null;
  const st = model.st, key = [print, print === 'pants' ? cut || 'own' : '', st.key || '2222', st.len, st.tw || 0, (st.pair || []).join(''), (st.other || []).join('')].join('|');
  const had = kept.get(model);
  if (had && had.key === key) return had.law;
  let law = null;
  try { law = print === 'quotient' ? kaleidoLaw(model, QUOTIENT_PALETTE) : print === 'checker' ? (hasWholeTile(model) ? kaleidoLaw(model, [CHECKER_INKS], true) : null) : pantsLawFlat(model, cut || 'own'); } catch { law = null; }
  if (law && law.fams.length > LAW_MOST) law = null;
  kept.set(model, { key, law });
  return law;
}
