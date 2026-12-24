// page-view-card.js — the card of the view, which the views' key opens as it is held (view-pop.js): what it shows of the
// page, and what its keys do. Its zoom is the + and − keys' and its turn the wheel's, about the picture's middle and
// through its shutter (pattern-gestures.js, D.zoomBy and D.turnBy); its places are Reload's.

import { CHARTS_OFFERED, CHARTS_MORE, isRadialChart } from './chart.js';
import { isFrieze } from './euclid-chart.js';
import { sphereChartsFor, sphereSubtype } from './sphere-chart.js';
import { specialPointsOf } from './centre-pop.js';
import { RADIAL_RANGE, RADIAL_SNAP, radialParam, radialStartNow } from './radial-chart.js';
import { installViewPop } from './page-pops.js';
import { PAT_ZOOM_MAX } from './page-ask.js';

export function installViewCard({ page, ask, parts, dom: { $ } }) {
  const { disc } = parts;
  const { isKind, hasPattern, onBand, patZoomMin, patZoomMax, activeEuclidChart } = ask;
  return installViewPop({
    $,
    // (on a hyperbolic surface the card has the radial views beside the list's: his ask of Sat 19 Dec 2026, "Give me an
    //  option to select some of those". Unfold's own two, the disc and Klein's disc, stay as they are.)
    views: () => {
      const v = parts.views.viewsNow();
      // (each view keeps its place in the card whichever is in front: the list's own, then the four radial ones in
      //  their order. The list has the radial one in front as its last line; here it stands among the four.)
      // (a ball's card has the equal-area disc and Lee's triangle beside the list's: sphere-chart.js, SPHERE_CHARTS_MORE)
      const ids = v.family === 'H' ? [...CHARTS_OFFERED, ...CHARTS_MORE, ...(v.now === 'uhp' ? ['uhp'] : [])]
        : isKind('S') ? sphereChartsFor(sphereSubtype(page.view.m) || 'noncentro') : v.ids;
      return { ...v, ids, picOf: (id) => parts.views.viewPic(v.family, id), whyNot: parts.charts.whyNotView };
    },
    setView: (id) => parts.charts.setChart(id),
    // (the slider ends at 8, where a flat and a round picture's zoom ends; a hyperbolic one goes on under a wheel)
    zoom: () => (hasPattern() ? { z: page.view.patZoom, min: patZoomMin(), max: Math.min(patZoomMax(), PAT_ZOOM_MAX) } : null),
    zoomBy: (d) => disc.zoomBy(d),
    // (a radial view's own number, its reach or the soft disc's pull: radial-chart.js)
    param: () => {
      const chart = page.view.chartKind;
      if (!isKind('H') || !isRadialChart(chart)) return null;
      const { name, min, max } = RADIAL_RANGE[chart];
      return { name, v: radialParam(chart), min, max, own: radialStartNow(chart), snap: RADIAL_SNAP };
    },
    setParam: (v) => parts.charts.setChartParam(v),
    // (as turnPattern has it: a band and a frieze's strip lie level, and a frieze turns only as a ring or on the ball)
    canTurn: () => hasPattern() && !disc.lockY && !onBand() && !(isKind('E') && isFrieze(page.view.m) && activeEuclidChart() !== 'ring' && activeEuclidChart() !== 'riemann'),
    // (the card's wheel counts clockwise on the screen, as the hand goes round it; the pane's own turn counts the other way)
    turnBy: (a) => disc.turnBy(-a),
    places: () => (!parts.layout.figureAlone() && hasPattern() ? specialPointsOf(page.view.m) : []),
    kept: () => parts.places.keptPlace()?.id ?? null,
    goPlace: parts.places.placeChosen,
    // (home itself: a place that Reload was keeping is put down first)
    goHome: () => { page.choice.centreAt = null; parts.places.wayHome(); parts.url.touch(); },
    lightPlace: parts.places.lightPlace,
    shown: () => parts.layout.shown2() && !parts.layout.figureAlone(),
    closeOthers: () => parts.popups.closePopups('view'),
    onChange: (open) => { parts.meters.getSkipLog()?.recordEvent('view-card', { to: open ? 'open' : 'close' }); },
  });
}
