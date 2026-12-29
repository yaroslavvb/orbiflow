// nozzle.js — how large the Jets' nozzles are, on one scale with Orbiflow Mini: at 1 a jet is a large soft ball of ink, as the page opens, and at 0.2 it comes from the
// very small nozzle that Mini opens with. It is the width of the ink alone. The flow is the same at any size.
//
// His word, typed Mon 28 Dec 2026, about 16:54, after Mini had got the small nozzle: "Can you make this a parameter to Jets, which appears on long press? I want to
// experiment with it. Identify the relevant parameter which lets me get the old view and the new view". An address says `nozzle=` only where the slider stands elsewhere
// than here.
export const JETS_NOZZLE = 1;
/** The slider's ends and its step. */
export const NOZZLE_LEAST = 0.1, NOZZLE_MOST = 1, NOZZLE_STEP = 0.05;

/** The size that `v` means, on a step of the slider; what is no size means the one that the page opens with. */
export function nozzleOf(v) {
  const n = typeof v === 'string' && !v.trim() ? NaN : Number(v ?? NaN);
  return Number.isFinite(n) ? Math.min(NOZZLE_MOST, Math.max(NOZZLE_LEAST, Math.round(n / NOZZLE_STEP) / Math.round(1 / NOZZLE_STEP))) : JETS_NOZZLE;
}
