// chart-kinds.js — the questions about a chart that go by its name and are asked in more than one file, each written once, as
// print-kinds.js has them of a print. A name tells its geometry: no two geometries share one, but for the conformal ring, which a
// strip of the flat plane has (euclid-chart.js) and a tube of the hyperbolic one (ring-chart.js). Whoever goes by that name alone asks
// for the kind of the surface as well. Which charts a surface has is in chart.js (the hyperbolic plane's), euclid-chart.js and
// sphere-chart.js; their numbers are chart-ids.js.

import { isRadialChart } from './radial-chart.js';
import { isStripChart } from './strip-chart.js';
import { isRingChart } from './ring-chart.js';

/** Is it one of the ball's sheets, the maps that cover the plane with the ball over and over and that a hand slides:
 *  Peirce's square, Lee's triangle, Mercator's strip? (By its name or its number; sphere-chart.js has what each is.) */
export { isSheetChart } from './sphere-chart.js';

/** Is a flat surface's plane shown as Riemann's sphere, by the ball's painters: the ball itself, and the inverted plane, which is the part round infinity of one so large that it is flat (euclid-chart.js, FLAT_BALL)? */
export const asBall = (chart) => chart === 'riemann' || chart === 'inverted';
/** Is the rim of this chart straight, and the picture full of the plane from side to side: the half-plane, the band? */
export const straightRim = (chart) => chart === 'uhp' || chart === 'band';
/** Is it one of the two views of the hyperbolic plane that are made for a tube alone (chart.js, isAllFunnel), and lie along its waist: the geodesic strip and the ring? */
export const isOfTubes = (chart) => isStripChart(chart) || isRingChart(chart);
/** Does the picture lie level by a line of the surface: the band, the geodesic strip, and, at its top, the ring? A hand slides it and turns nothing there, and Play goes along that line. (Asked of the hyperbolic plane's charts) */
export const liesLevel = (chart) => chart === 'band' || isOfTubes(chart);
/** Does Unfold lay a surface out in this one: the two discs, the globe, the plane? A Pattern in any other comes up at the end round what lies there (torus-print.js, endOf). */
export const unfoldsOnto = (chart) => ['disc', 'klein', 'globe', 'plane'].includes(chart);
/** Is it one of the two charts that lay the sphere out flat in a disc, the projective one and Lambert's? */
export const flatSphereDisc = (chart) => chart === 'projdisc' || chart === 'lambert';
/** … or its globe: a chart of the sphere whose picture ends at a circle. */
export const isSphereDiscChart = (chart) => chart === 'globe' || flatSphereDisc(chart);
/**
 * Does the picture end at a circle? On the hyperbolic plane's discs it does, on the flat plane as Riemann's sphere and
 * as a disc, and on the sphere's three. (A deep view of the hyperbolic plane has no rim: its caller asks for that.)
 */
export const roundRim = (kind, chart) => (kind === 'H' ? chart === 'disc' || chart === 'klein' || isRadialChart(chart) || isRingChart(chart)
  : kind === 'S' ? isSphereDiscChart(chart) : kind === 'E' && (asBall(chart) || chart === 'proj'));
