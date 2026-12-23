// page-ask.js — what the page can be asked about itself: the questions that its state answers (page-state.js), each
// worked out afresh when it is asked. Nothing here changes anything.
//   createPageAsk(page, { fluidHasPiece }) → the questions: page.js hands them to every part as `ask`
//   isFixedCut(cut), across(pieces, i, end): of a cut and of the pieces alone

import { cutsOf, piecesOf } from './model.js';
import { keyOf } from './tree.js';
import { chartZoomMin, chartZoomMax, isRadialChart } from './chart.js';
import { sphereSubtype } from './sphere-chart.js';
import { euclidSubtype, isRosette } from './euclid-chart.js';
import { ROSETTE_ZOOM_MIN, rosetteLocked } from './euclid-rosette.js';
import { radialViewDraws } from './plan-views.js';
import { figureStyle, isStrands, isFlow, isWoven } from './print-kinds.js';

const PAT_ZOOM_MIN = 0.35;
/** The most a flat or a round pattern is magnified; the hyperbolic plane's charts have a rule of their own (chart.js, chartZoomMax). */
export const PAT_ZOOM_MAX = 8;
/** … and a frieze on the ring, where the strip closes on itself. */
const RING_ZOOM_MAX = 3.2;

/** A cut that came with the surface (a handle's waist, a mirror, a crown's neck): its card has no Join. */
export const isFixedCut = (c) => !!(c && (c.o !== undefined || c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.arc !== undefined || c.halfFunnel !== undefined || c.elementary || c.twoCrown || c.fixed));
/** The piece on the other side of the end `e` of piece i (by its place among the pieces; -1 for none). */
export const across = (ps, i, e) => (e.s !== undefined ? -1 : ps.findIndex((q, k) => k !== i && (q.ends || []).some((x) => x.c === e.c && x.s === undefined)));

export function createPageAsk(page, { fluidHasPiece }) {
  // ── the print ──
  const styleOf = () => figureStyle(page.print.kind);
  const strandy = () => isStrands(page.print.kind);
  const fluidy = () => isFlow(page.print.kind);
  const woven = () => isWoven(page.print.kind);
  /** The Surface wears the print, and its pattern is painted for that and not shown by itself. */
  const paintingTorus = () => page.print.torusMode === 'paint';
  // (the Pants open without the group's marks, as the Jets do: a handle's waist is one of the layer's own cuts, and its
  // mark is a second line of another colour along it, on some of the cuts and not on the others)
  const marksDefault = () => !((page.print.kind === 'jets' && fluidHasPiece()) || page.print.kind === 'pants');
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
  const onBand = () => isKind('H') && page.view.chartKind === 'band';
  // (as the pattern is painted: while the Surface wears the print, on the plain round or flat chart and with no marks)
  const renderChart = () => paintingTorus() ? ({ H: 'disc', S: 'projdisc' }[page.view.m.kind] || 'plane') : activeChart();
  const renderSphereChart = () => paintingTorus() ? 'projdisc' : activeSphereChart();
  const renderFlatChart = () => paintingTorus() ? 'plane' : activeEuclidChart();
  const renderMarks = () => !paintingTorus() && marksOn();
  /** Whether `chart` is a radial view that does not draw the print that is up: which do is the plan's to say (plan-views.js, radialViewDraws). */
  const radialRefused = (chart) => isKind('H') && isRadialChart(chart) && !radialViewDraws(page.print.kind);
  /** The least and the most that the pattern is magnified, and a number brought between the two. */
  const patZoomMin = () => (isRosette(page.view.m) ? Math.max(PAT_ZOOM_MIN, ROSETTE_ZOOM_MIN) : isKind('H') ? Math.max(PAT_ZOOM_MIN, chartZoomMin(page.view.chartKind)) : PAT_ZOOM_MIN);
  const patZoomMax = (kind = (page.view.m ? page.view.m.kind : 'H')) => (kind === 'H' ? chartZoomMax(page.view.chartKind) : kind === 'E' && activeEuclidChart() === 'ring' ? RING_ZOOM_MAX : PAT_ZOOM_MAX);
  const clampPatZoom = (z, kind) => (Number.isFinite(z) && z > 0 ? Math.max(PAT_ZOOM_MIN, Math.min(patZoomMax(kind), z)) : 1);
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
    isKind, hasPattern, activeSphereChart, activeEuclidChart, activeChart, onBand, renderChart, renderFlatChart, renderSphereChart, renderMarks, radialRefused, patZoomMin, patZoomMax, clampPatZoom, lockedRosette,
    viewOf, cutNo, isFeat, label,
  };
}
