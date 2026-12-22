// page-play-exposure.js — Play's exposure, let go over a few draws when Play stops.
//
//   keepPlayExposure(t, blurNow)    after a frame: the motion that Play's picture was exposed to
//   easePlayExposure(t, m, hand)    in a frame after Play has stopped: that motion again, shorter each time

import { rampedMotion } from './chain-gl-geom.js';

export function createPagePlayExposure({ page, still, shown2, disc, playCtrl, activeChart, fstate, last }) {
  // A paused view stays fixed. For Voronoi, shorten the last actual
  // exposure over a few draws instead of sharpening every line at once.
  let playExposure = null;

  function keepPlayExposure(t, blurNow) {
    if (!blurNow) playExposure = null;
    else if (!still && shown2() && playCtrl.getPlay()?.kind === 'go' && page.print.kind === 'chain' && fstate.motion) {
      playExposure = { model: page.view.m, chart: activeChart(), motion: fstate.motion, t };
    }
  }

  function easePlayExposure(t, m, { swiping, gliding, playing }) {
    if (!playExposure || playing) return;
    const age = (t - playExposure.t) / 100;
    if (age > 0 && age < 1 && fstate.restSnap && last.blurred && !swiping && !gliding &&
        !disc.hasHand() && !fstate.hadSlide && !fstate.hadPhase && shown2() && page.print.kind === 'chain' &&
        playExposure.model === m && playExposure.chart === activeChart()) {
      fstate.motion = rampedMotion(playExposure.motion, (1 - age) ** 2 * (1 + 2 * age));
    } else playExposure = null;
  }

  return { keepPlayExposure, easePlayExposure };
}
