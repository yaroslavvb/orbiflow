// strip-bend.js — how far across its pattern a strip's figure shows: the way across is told the longer, the farther out it is (skin-open.js has why). Pure.
//
//   bendFor(k)             how much a way that is `1 / k` times as long as the figure's own has to bend so that it begins as it is
//   endAt(far, period)     the part of the way out, on a figure that is `far` from its mirror or its middle to its end and `period` round, at which the pattern of the strip has its own end, half a period out (end-spots.js)

import { FRIEZE_STRIP_SCALE } from './euclid-rosette.js';

/** The way across may bend so much: at 2 the print is six times as narrow at the figure's end as it would be on its middle line, and drawn out by a half there on ∞∞. */
const BEND = 2;
/** The c for which c / sinh c is k: how much a way of `1 / k` times its own length has to bend that it begins as it is. */
export function bendFor(k) {
  if (k >= 1) return 0;
  let lo = 0, hi = BEND;
  if (hi / Math.sinh(hi) >= k) return hi;
  for (let i = 0; i < 40; i++) { const c = (lo + hi) / 2; if (c / Math.sinh(c) > k) lo = c; else hi = c; }
  return lo;
}
export function endAt(far, period) { const c = bendFor(far / (FRIEZE_STRIP_SCALE * period)), part = 0.5 / FRIEZE_STRIP_SCALE; return c > 1e-6 ? Math.asinh(part * Math.sinh(c)) / c : part; }
