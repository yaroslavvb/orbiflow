// page-ask.js — what the page can be asked about itself: the questions that its state answers (page-state.js), each
// worked out afresh when it is asked. Nothing here changes anything.
//   createPageAsk(page, { fluidHasPiece, paneSize }) → the questions: page.js hands them to every part as `ask`
//   isFixedCut(cut), across(pieces, i, end): of a cut and of the pieces alone

import { cutsOf, piecesOf } from './model.js';
import { keyOf } from './tree.js';
import { chartZoomMin, chartZoomMax, isRadialChart, ZOOM_MIN, ZOOM_MAX } from './chart.js';
import { openingZ, sphereSubtype, sphereZoomEnds } from './sphere-chart.js';
import { euclidSubtype, euclidZoomMax, isRosette } from './euclid-chart.js';
import { ROSETTE_ZOOM_MIN, rosetteLocked } from './euclid-rosette.js';
import { radialViewDraws } from './plan-views.js';
import { liesLevel } from './chart-kinds.js';
import { figureStyle, isStrands, isFlow, isWoven } from './print-kinds.js';

/** A cut that came with the surface (a handle's waist, a mirror, a crown's neck): its card has no Join. */
export const isFixedCut = (c) => !!(c && (c.o !== undefined || c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.arc !== undefined || c.halfFunnel !== undefined || c.elementary || c.twoCrown || c.fixed));
/** The piece on the other side of the end `e` of piece i (by its place among the pieces; -1 for none). */
export const across = (ps, i, e) => (e.s !== undefined ? -1 : ps.findIndex((q, k) => k !== i && (q.ends || []).some((x) => x.c === e.c && x.s === undefined)));

/** (paneSize: () → { width, height } of the Pattern's pane, also while the Surface stands in it: what a map of a ball opens with goes by that, sphere-chart.js) */
export function createPageAsk(page, { fluidHasPiece, paneSize }) {
  // ── the print ──
  const styleOf = () => figureStyle(page.print.kind);
  const strandy = () => isStrands(page.print.kind);
  const fluidy = () => isFlow(page.print.kind);
  const woven = () => isWoven(page.print.kind);
  /** The Surface wears the print, and its pattern is painted for that and not shown by itself. */
  const paintingTorus = () => page.print.torusMode === 'paint';
  // The prints that open without the group's marks, each with when it does. The Jets and the Waves come out of the very places that have one, where the fluid has a piece of the surface for them (the Ripples, in the same seat, have the
  // marks). And the Pants open as the Jets do: a handle's waist is one of the layer's own cuts, and its mark is a second line of another colour along it, on some of the cuts and not on the others.
  const opensBare = { jets: fluidHasPiece, fields: fluidHasPiece, pants: () => true };
  const marksDefault = () => !opensBare[page.print.kind]?.();
  const marksOn = () => (page.choice.marksHis === null ? marksDefault() : page.choice.marksHis);

  // ── the view ──
  /** Whether a surface is up, and of the geometry `kind`: 'H', 'E', 'S', or 'B' for a bad orbifold. */
  const isKind = (kind) => !!page.view.m && page.view.m.kind === kind;
  /** … and one that has a pattern: any but a bad orbifold. */
  const hasPattern = () => !!page.view.m && page.view.m.kind !== 'B';
  /** (the fourth round chart is the projective disc on a surface with a centre of symmetry, and the equal-area disc on one without) */
  const activeSphereChart = () => {
    const sub = isKind('S') ? sphereSubtype(page.view.m) : null;
    if (sub === 'centro' && page.view.sphereChart === 'lambert') return 'projdisc';
    if (sub === 'noncentro' && page.view.sphereChart === 'projdisc') return 'lambert';
    return page.view.sphereChart;
  };
  const activeEuclidChart = () => { const sub = euclidSubtype(page.view.m); return sub === 'rosette' ? page.view.rosetteChart : sub === 'frieze' ? page.view.friezeChart : page.view.wallpaperChart; };
  const activeChart = () => (isKind('S') ? activeSphereChart() : isKind('E') ? activeEuclidChart() : page.view.chartKind);
  /** On the band, or on the geodesic strip: the picture lies level by a line of the surface. */
  const onBand = () => isKind('H') && liesLevel(page.view.chartKind);
  // (as the pattern is painted: while the Surface wears the print, on the plain round or flat chart and with no marks)
  const renderChart = () => paintingTorus() ? ({ H: 'disc', S: 'projdisc' }[page.view.m.kind] || 'plane') : activeChart();
  const renderSphereChart = () => paintingTorus() ? 'projdisc' : activeSphereChart();
  const renderFlatChart = () => paintingTorus() ? 'plane' : activeEuclidChart();
  const renderMarks = () => !paintingTorus() && marksOn();
  /** Whether `chart` is a radial view that does not draw the print that is up: which do is the plan's to say (plan-views.js, radialViewDraws). */
  const radialRefused = (chart) => isKind('H') && isRadialChart(chart) && !radialViewDraws(page.print.kind);
  /**
   * The least and the most that the pattern is magnified in the chart it is in, and a number brought between the two. (Where a hand's own zoom of a flat pattern ends goes by the place it zooms about: page-camera.js, zoomEnd.)
   * ball: the chart whose ends a ball has, where that is another one: what Unfold has laid open of it is a globe, whichever map he has the Pattern on
   */
  const ballZoomEnds = (ball) => (isKind('S') ? sphereZoomEnds(ball ?? activeSphereChart()) : [ZOOM_MIN, ZOOM_MAX]);
  const patZoomMin = (ball) => (isRosette(page.view.m) ? Math.max(ZOOM_MIN, ROSETTE_ZOOM_MIN) : isKind('H') ? Math.max(ZOOM_MIN, chartZoomMin(page.view.chartKind)) : ballZoomEnds(ball)[0]);
  const patZoomMax = (ball) => (isKind('H') ? chartZoomMax(page.view.chartKind) : isKind('E') ? euclidZoomMax(activeEuclidChart(), euclidSubtype(page.view.m)) : ballZoomEnds(ball)[1]);
  const clampPatZoom = (z, ball) => (Number.isFinite(z) && z > 0 ? Math.max(patZoomMin(ball), Math.min(patZoomMax(ball), z)) : 1);
  /** A zoom, the one in hand or z, as an address and the telemetry tell it: that of a ball's map by the size at which it opened until Wed 30 Dec 2026 (sphere-chart.js, openingZ). */
  const zoomTold = (z = page.view.patZoom) => z * (isKind('S') ? openingZ(activeSphereChart(), paneSize) : 1);
  /** A rosette that a hand turns about its middle and does not slide (euclid-rosette.js, rosetteLocked). */
  const lockedRosette = () => isRosette(page.view.m) && activeEuclidChart() === 'plane' && rosetteLocked(page.view.m.st.rosette);

  // ── the surface and its cuts ──
  /** The surface as the figure is built of it (figure-layout.js). */
  const viewOf = () => ({ orders: page.view.m.st.orders, pieces: piecesOf(page.view.m), cuts: cutsOf(page.view.m) });
  /** A cut's number, as the cards count them, and a feature's name or a cut's. */
  const cutNo = (id) => { const i = cutsOf(page.view.m).findIndex((c) => c.id === id); return i < 0 ? '' : String(i + 1); };
  const isFeat = (e) => page.view.featAt.has(keyOf(e));
  const label = (e) => (isFeat(e) ? page.view.featAt.get(keyOf(e)).name : 'cut ' + cutNo(e.c));

  return {
    styleOf, strandy, fluidy, woven, paintingTorus, marksDefault, marksOn,
    isKind, hasPattern, activeSphereChart, activeEuclidChart, activeChart, onBand, renderChart, renderFlatChart, renderSphereChart, renderMarks, radialRefused, patZoomMin, patZoomMax, clampPatZoom, zoomTold, lockedRosette, paneSize,
    viewOf, cutNo, isFeat, label,
  };
}
