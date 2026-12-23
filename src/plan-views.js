// plan-views.js — the plan of a view: which prints a radial view of the hyperbolic plane draws, and by which painter.
//
// His ask, Sat 19 Dec 2026: "I want to experiment with views which make it easier to visualize orbifolds, with the
// central tile taking excessive space, such as oooooo ... Give me an option to select some of those." The view's card
// offers four radial views (radial-chart.js). A print is drawn in one by a painter that lays its picture out through
// the view's own projection, and two painters do:
//   'fluid'     the fluid's display pass turns every pixel into a point of the plane (fluid-shaders-parts-h.js,
//               screenToQPic), so the Jets and the Fluid are drawn in any view;
//   'strands'   the painter of the still picture lays every vertex out through one projection (chain-gl-shaders.js,
//               proj), and the marks' lines, a funnel's tint and a cusp's disc by the view's profile (radialStrip,
//               radialWay), at rest and through the shutter; without WebGL the 2D canvas draws the lines (chart.js,
//               radialCurve). In a radial view the folding painter stands aside for it (disc.js, canUseDomainGL):
//               that one reads a cell's atlas through the disc's own map.
// The other prints lay their shapes out by the chart in painters of their own (the Scrolls and the Clocks on their
// layer, Draw's strokes, the Weave, the Kagome and the Ripples in shaders of their own) and have no radial view yet.
// Under them the page shows a radial view gray in the view's card, takes none from a link, and goes back to
// Poincaré's disc when one of them is chosen (page-charts.js, page-print.js and page-load.js).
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
  pants: 'strands',
});

/** The painter that draws this print in a radial view: '' for a name the table does not hold. */
export const radialPainter = (print) => (radialViewDraws(print) ? RADIAL_PAINTER[print] : '');
/** Does a radial view draw this print? (A name the table does not hold, or no name at all: no.) */
export const radialViewDraws = (print) => typeof print === 'string' && Object.prototype.hasOwnProperty.call(RADIAL_PAINTER, print);
