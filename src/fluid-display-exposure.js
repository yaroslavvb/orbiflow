// fluid-display-exposure.js — how long a frame of the fluid is exposed, as the shutters of its display are told: the
// step it covers, the soft end behind it, and what each of its moments weighs (exposure.js has the rule).

import { softEnd, exposureWeights } from './exposure.js';

/**
 * How much of the way back to `before` a frame is exposed over, in steps, for a caller that says only how long the
 * shutter stands open: the step itself, from where the picture stood a frame ago to where it stands now, and never
 * beyond it. `open` is two under the default shutter, whose first half is that step; 1.25 and under it is read as the
 * exposure itself. The loop says the part outright (`exposed`, fluid-loop.js fluidShutter; `frame.shutStep` here),
 * because `open` alone cannot: see there.
 */
export const shutterStepOf = (open) => Math.min(1, open > 1.25 ? 0.5 * open : open);
export const frameShutStep = (frame) => (frame.shutStep > 0 ? frame.shutStep : shutterStepOf(frame.shutOpen));

/**
 * The soft end of this frame's exposure, in steps, 0 to 1, by the one rule (exposure.js): `stepPx` is the way the
 * picture goes over the step the frame is exposed over, CSS px, as the branch that draws it measures that way, and is
 * kept as the next frame's step before. Until Sun 13 Dec 2026 the Jets and the Fluid were exposed evenly over the step
 * at any speed. His note of that morning, of the Jets of 3333 on his phone: "I can see ghosting, and it's also reported
 * in the telemetry". Every drag there from 14 px a frame up read as ghosting, 0.52 to 0.54.
 */
export function softEndOf(ctx, frame, stepPx) {
  ctx.stepNowPx = stepPx;
  return frame.shutFrames > 0 ? softEnd(stepPx, frame.shutFrames, frame.stepBeforePx, Math.min(frame.W, frame.H)) : 0;
}

/** Hand the pass that paints the screen the weights of its `taps` moments (mean 1), or none: alike (soft = 0). */
export function bindTapLight(ctx, u, taps, soft) {
  const gl = ctx.gl;
  if (u.uShaped != null) gl.uniform1f(u.uShaped, soft > 0 ? 1.0 : 0.0);
  if (soft > 0 && u.uTapW != null) gl.uniform1fv(u.uTapW, exposureWeights(taps, soft, taps, ctx.flowLightBuf));
}
