// plan-views.js — the plan of a view: which prints a radial view of the hyperbolic plane draws, and by which painter.
//
// His ask, Sat 19 Dec 2026: "I want to experiment with views which make it easier to visualize orbifolds, with the
// central tile taking excessive space, such as oooooo ... Give me an option to select some of those." The list of views
// has four radial ones (radial-chart.js). A print is drawn in one by a painter that lays its picture out through
// the view's own projection, and seven painters do:
//   'fluid'     the fluid's display pass turns every pixel into a point of the plane (fluid-shaders-parts-h.js,
//               screenToQPic), so the Jets and the Fluid are drawn in any view;
//   'strands'   the painter of the still picture lays every vertex out through one projection (chain-gl-shaders.js,
//               proj), and the marks' lines, a funnel's tint and a cusp's disc by the view's profile (radialStrip,
//               radialWay), at rest and through the shutter; without WebGL the 2D canvas draws the lines (chart.js,
//               radialCurve). In a radial view the folding painter stands aside for it (disc.js, canUseDomainGL):
//               that one reads a cell's atlas through the disc's own map;
//   'scrolls'   the painter of the Clocks and the Scrolls turns every pixel into its point too, and folds that home
//               (clocks-fold-gl.js, radialPixel); without WebGL the scrolls are laid copy by copy through the chart's
//               carrier (chart-carrier.js). Since Sun 27 Dec 2026: both are of his short list of prints (Tue 22 Dec,
//               11:56), and the log-radial disc of his short list of views (Sun 20 Dec, 11:24);
//   'woven'     a band of the Weave is a strip between the two curves beside its line, as the view has them, and a
//               pixel of it knows how far its edge is (chain-gl-shaders.js, WEAVE_VS and WEAVE_FS); the cells of the
//               Kagome are laid through chart.js (kagome-geom.js); without WebGL a band is its outline (chart.js,
//               radialBand). Since the same day;
//   'waves'     the Ripples' shader takes a pixel to its point as the Jets' does (waves-gl.js), and so does its shutter;
//   'fields'    and so do the Waves' (fields-gl.js), by the same lines: both take them from pixel-place.js. Since they came, Wed 30 Dec 2026;
//   'strokes'   Draw's strokes and tiles go through the chart's carrier, each stroke as wide as the view has it straight
//               across it (draw-ink.js), and what lies past the rim is cut, on the canvas and by the chip (draw-view.js,
//               draw-chip.js).
// Since that Sunday (27 Dec) every print has one. Under one that comes without, the page shows a radial view gray in the view's
// card, takes none from a link, and goes back to Poincaré's disc when it is chosen (page-charts.js, page-print.js and
// page-load.js): so it was with six of them, and three times it threw him out of the log-radial disc.
//
// Which print it is, is asked here and nowhere in the page (test/by-case.test.js): a print that gains a radial pass
// gets its line in this table, and test/plan-views.test.js says what the line must come with.
//
// This file imports nothing, and touches no canvas, no GL, no DOM and no clock.

/** The prints a radial view draws, each with the painter that draws it there. */
export const RADIAL_PAINTER = Object.freeze({
  jets: 'fluid',
  fluid: 'fluid',
  chain: 'strands',
  commas: 'strands',
  pinwheels: 'strands',
  drops: 'strands',
  pebbles: 'strands',
  rings: 'strands',
  ripples: 'strands',
  quotient: 'strands',
  wheels: 'strands',
  checker: 'strands',
  triskele: 'strands',
  pants: 'strands',
  scrolls: 'scrolls',
  clocks: 'scrolls',
  weave: 'woven',
  kagome: 'woven',
  waves: 'waves',
  fields: 'fields',
  draw: 'strokes',
});

/** The painter that draws this print in a radial view: '' for a name the table does not hold. */
export const radialPainter = (print) => (radialViewDraws(print) ? RADIAL_PAINTER[print] : '');
/** Does a radial view draw this print? (A name the table does not hold, or no name at all: no.) */
export const radialViewDraws = (print) => typeof print === 'string' && Object.prototype.hasOwnProperty.call(RADIAL_PAINTER, print);
/**
 * And may the Surface wear it from one, where its sheet goes far out (torus-print.js, ownCell)? What is as wide as the surface has it is right there: the fluid's ink, the strands, and the Waves, which are read off a
 * field on the surface (by the px goes what of them is finer than one). Not what is told by the px, the
 * scrolls' outlines and the Ripples' crests: the figure draws a pressed picture out again, and at the far ends of a handle they would be several times as wide one way as the other. They are worn from Poincaré's disc, as
 * they were before they had a radial view; and so are the Weave and Draw.
 */
export const radialWorn = (print) => ['fluid', 'strands', 'fields'].includes(radialPainter(print));
