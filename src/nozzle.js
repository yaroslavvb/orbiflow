// nozzle.js — how large the Jets' nozzles are, on one scale with Orbiflow Mini: at 1 a jet is a large soft ball of ink, and at 0.2 it comes from a very small nozzle. It is the
// width of the ink alone, and beside a mirror how near to that it is laid and how long the nozzle is there (inkPlaces and inkLongs of jet-packets.js); black ink, in the dark half of a beat, is laid wider (BLACK_WIDE there). The flow is the same at any size.
//
// His word, typed Mon 28 Dec 2026, about 16:54, after Mini had got the small nozzle: "Can you make this a parameter to Jets, which appears on long press? I want to
// experiment with it. Identify the relevant parameter which lets me get the old view and the new view". The page opened with 1 then and Mini with 0.2, until he had tried
// them. Typed Tue 29 Dec 2026, about 11:06: "make the 0.8 nozzle size the default for mini and full". An address says `nozzle=` only where the slider stands elsewhere than
// here, and Mini has the same number in mini/viewer/link.js.
export const JETS_NOZZLE = 0.8;
/** The slider's ends and its step. */
export const NOZZLE_LEAST = 0.1, NOZZLE_MOST = 1, NOZZLE_STEP = 0.05;
/**
 * How far from a mirror a nozzle of that size lays its ink, as a part of how far off it blows, which is where one of the full size lays it: as much nearer as it is narrower, and a little more. For nearer to the mirror the
 * fluid is faster, and a stream so much thinner. With the first alone every stem at the corners of order 7 of ∗732 had a dark line down its middle on his laptop, from 6 times on, and none at the full size.
 */
export const nearMirror = (size) => size * (1 - 0.25 * (1 - size));

/** The size that `v` means, on a step of the slider; what is no size means the one that the page opens with. */
export function nozzleOf(v) {
  const n = typeof v === 'string' && !v.trim() ? NaN : Number(v ?? NaN);
  return Number.isFinite(n) ? Math.min(NOZZLE_MOST, Math.max(NOZZLE_LEAST, Math.round(n / NOZZLE_STEP) / Math.round(1 / NOZZLE_STEP))) : JETS_NOZZLE;
}
