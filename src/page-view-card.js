// page-view-card.js — the card of the view, which the views' key opens as it is held (view-pop.js): what it shows of the
// page, and what its keys do. Its zoom is the + and − keys' and its turn the wheel's, about the picture's middle and
// through its shutter (pattern-gestures.js, D.zoomBy and D.turnBy); its places are Reload's.

import { CHARTS_OFFERED, CHARTS_MORE, isRadialChart } from './chart.js';
import { isFrieze } from './euclid-chart.js';
import { specialPointsOf } from './centre-pop.js';
import { RADIAL_RANGE, RADIAL_SNAP, radialParam, radialStartNow } from './radial-chart.js';
import { installViewPop } from './page-pops.js';
import { PAT_ZOOM_MAX } from './page-ask.js';

export function installViewCard({
  page, ask, $, viewsUI, whyNotView, setChart, setChartParam, disc, figureAlone, shown2, keptPlace, placeChosen, wayHome,
  lightPlace, touch, closePopups, pageFidelity,
}) {
  const { isKind, hasPattern, onBand, patZoomMin, patZoomMax, activeEuclidChart } = ask;
  return installViewPop({
    $,
    // (on a hyperbolic surface the card has the radial views beside the list's: his ask of Sat 19 Dec 2026, "Give me an
    //  option to select some of those". Unfold's own two, the disc and Klein's disc, stay as they are.)
    views: () => {
      const v = viewsUI.viewsNow();
      // (each view keeps its place in the card whichever is in front: the list's own, then the four radial ones in
      //  their order. The list has the radial one in front as its last line; here it stands among the four.)
      const ids = v.family === 'H' ? [...CHARTS_OFFERED, ...CHARTS_MORE, ...(v.now === 'uhp' ? ['uhp'] : [])] : v.ids;
      return { ...v, ids, picOf: (id) => viewsUI.viewPic(v.family, id), whyNot: whyNotView };
    },
    setView: (id) => setChart(id),
    // (the slider ends at 8, where a flat and a round picture's zoom ends; a hyperbolic one goes on under a wheel)
    zoom: () => (hasPattern() ? { z: page.view.patZoom, min: patZoomMin(), max: Math.min(patZoomMax(), PAT_ZOOM_MAX) } : null),
    zoomBy: (d) => { if (disc.zoomBy) disc.zoomBy(d); },
    // (a radial view's own number, its reach or the soft disc's pull: radial-chart.js)
    param: () => {
      const chart = page.view.chartKind;
      if (!isKind('H') || !isRadialChart(chart)) return null;
      const { name, min, max } = RADIAL_RANGE[chart];
      return { name, v: radialParam(chart), min, max, own: radialStartNow(chart), snap: RADIAL_SNAP };
    },
    setParam: (v) => setChartParam(v),
    // (as turnPattern has it: a band and a frieze's strip lie level, and a frieze turns only as a ring or on the ball)
    canTurn: () => hasPattern() && !disc.lockY && !onBand() && !(isKind('E') && isFrieze(page.view.m) && activeEuclidChart() !== 'ring' && activeEuclidChart() !== 'riemann'),
    // (the card's wheel counts clockwise on the screen, as the hand goes round it; the pane's own turn counts the other way)
    turnBy: (a) => { if (disc.turnBy) disc.turnBy(-a); },
    places: () => (!figureAlone() && hasPattern() ? specialPointsOf(page.view.m) : []),
    kept: () => keptPlace()?.id ?? null,
    goPlace: placeChosen,
    // (home itself: a place that Reload was keeping is put down first)
    goHome: () => { page.choice.centreAt = null; wayHome(); touch(); },
    lightPlace,
    shown: () => shown2() && !figureAlone(),
    closeOthers: () => closePopups('view'),
    onChange: (open) => { pageFidelity.getSkipLog()?.recordEvent('view-card', { to: open ? 'open' : 'close' }); },
  });
}
