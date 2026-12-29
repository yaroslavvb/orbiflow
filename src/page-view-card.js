// page-view-card.js — the card of the view, which the views' key opens as it is held (view-pop.js): what it shows of the
// page, and what its keys do. Its zoom is the + and − keys' and its turn the wheel's, about the picture's middle and
// through its shutter (pattern-gestures.js, D.zoomBy and D.turnBy); its places are Reload's.

import { asBall } from './chart-kinds.js';
import { CHARTS_MORE, chartsOffered, isRadialChart, ZOOM_MAX } from './chart.js';
import { isFrieze } from './euclid-chart.js';
import { sphereChartsFor, sphereSubtype } from './sphere-chart.js';
import { specialPointsOf } from './centre-pop.js';
import { RADIAL_RANGE, RADIAL_SNAP, radialParam, radialStartNow } from './radial-chart.js';
import { installViewPop } from './page-pops.js';

/** The largest zoom that the card's slider has. */
const SLIDER_MOST = 1000;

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
      const ids = v.family === 'H' ? [...chartsOffered(page.view.m), ...CHARTS_MORE, ...(v.now === 'uhp' ? ['uhp'] : [])]
        : isKind('S') ? sphereChartsFor(sphereSubtype(page.view.m) || 'noncentro') : v.ids;
      return { ...v, ids, picOf: (id) => parts.views.viewPic(v.family, id), whyNot: parts.charts.whyNotView };
    },
    setView: (id) => parts.charts.setChart(id),
    // (the slider goes from the chart's one end to the other, and stands still as the picture moves. `end`: how far in the place in the middle
    //  of the picture lets one go, which on Riemann's sphere is another with every step of the ball; or how far in it stands already, taken there
    //  by a pointer. A hyperbolic picture goes on past the slider's 8 under a wheel alone, and Riemann's sphere past its 1,000: with all of
    //  its ten thousand million the zooms that he uses would stand in the first fifth of the slider)
    zoom: () => {
      if (!hasPattern()) return null;
      const z = page.view.patZoom, max = isKind('H') ? ZOOM_MAX : Math.min(SLIDER_MOST, patZoomMax());
      return { z, min: patZoomMin(), max, end: isKind('E') ? Math.max(parts.camera.zoomEnd(), z) : max };
    },
    zoomBy: (d) => disc.zoomBy(d, undefined, undefined, 'asked'),
    // (a radial view's own number, its reach or the soft disc's pull: radial-chart.js)
    param: () => {
      const chart = page.view.chartKind;
      if (!isKind('H') || !isRadialChart(chart)) return null;
      const { name, min, max } = RADIAL_RANGE[chart];
      return { name, v: radialParam(chart), min, max, own: radialStartNow(chart), snap: RADIAL_SNAP };
    },
    setParam: (v) => parts.charts.setChartParam(v),
    // (as turnPattern has it: a band and a frieze's strip lie level, and a frieze turns only as a ring or on the ball)
    canTurn: () => hasPattern() && !disc.lockY && !onBand() && !(isKind('E') && isFrieze(page.view.m) && activeEuclidChart() !== 'ring' && !asBall(activeEuclidChart())),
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
