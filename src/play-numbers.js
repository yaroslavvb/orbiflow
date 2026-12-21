// play-numbers.js — PLAY: what a tap reaches, how fast the pattern goes under Play, and how near a cusp its line may come.

import { CUSP_DEPTH_MAX } from './model.js';

export const PLAY = {
  REACH_PX: 26,
  REACH_MIN: 0.12,
  REACH_MAX: 1.3,
  SWING_MAX: 24,
  MS: [520, 420, 110, 3200],
  // Starting Play speed at x1 in screen CSS pixels per second at the middle of the picture (n-1214-204449,
  // Principle 4): normalizes every surface, geometry, chart, zoom, and device to one screen-pixel pace.
  PX_PER_SEC: 100,
  V: 0.45,
  UHP: 0.45,
  // The band's middle line has 1.35 times as many pixels to the unit as the disc's middle: by this part of the pace the
  // sheet goes as many pixels a second there as the disc's middle does.
  BAND: 0.74,
  INK_FLAT: 2,
  // A frieze's ring under Play, as a part of the pace its numbers give. His note of Sun 6 Dec 2026, 22:19, at 2∗∞:
  // "the rotation speed on the rosette is too fast for the two-star infinity ... when I'm rotating automatically,
  // make it rotate twice as slow". The ring turned by V radians a second, and in the Jets by twice that (INK_FLAT):
  // a whole turn in 7 seconds. Now by half of each: in the Jets the ring turns as fast as a rosette does.
  RING: 0.5,
  CUSP_AVOID_DEPTH: CUSP_DEPTH_MAX - 0.35,
  CUSP_HARD_LIMIT: CUSP_DEPTH_MAX - 0.08,
  CUSP_LOOK_HORIZON: 0.55,
  CUSP_LOOK_STEPS: 5,
  CUSP_FAR_LINE: 1.35,
};
