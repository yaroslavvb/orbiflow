// plan-draw.js — the plan of a frame of the Draw print: what it decides by the chart it stands in.
//
// A plan module, as src/plan-pattern.js is (test/plan-rules.test.js holds every src/plan-*.js to purity): it imports
// nothing, and touches no canvas, no GL, no DOM and no clock. src/draw-view.js gathers what the pane knows, asks, and
// carries the answer out; it holds no condition that asks which chart it is in. His words, Sun 13 Dec 2026: "The 706
// places to decide how to draw frame is too much. It needs to be centralized." Draw came to main after that count was
// taken, and adds no place to it.
//
// The answers were the Clocks' own, and the Clocks (src/clocks-view.js) ask for them here too: Draw walks the pattern's
// copies as the Clocks walk them, and hands its moving frame to the same two shutters.

/**
 * What a walk of the pattern's copies turns on beyond the pane's view: the name of the one field of the pane that
 * moves the picture of this chart without moving the view (the half-plane's angle, the turn of Riemann's sphere of a
 * flat pattern, the strip's place along its band), or '' where the view says all there is. The walk is kept between
 * frames and made anew when that field changes.
 *   f.kind         'H' | 'E' | 'S', the geometry
 *   f.chart        the hyperbolic chart (the pane's `chart`)
 *   f.euclidChart  the flat chart (the pane's `euclidChart`)
 */
export function planDrawWalk(f) {
  if (f.kind === 'H') return f.chart === 'uhp' ? 'uhpAngle' : '';
  if (f.kind === 'E') return f.euclidChart === 'riemann' || f.euclidChart === 'inverted' ? 'riemannView' : '';
  return '';
}

/**
 * How the sphere's own shutter (src/clocks-shutter-gl.js) exposes a chart of the sphere under a turn.
 *   slides  a turn slides the picture as a whole (Peirce's square): the exposure is along that slide, not round an axis
 *   mode    the shutter's own number for the chart: 0 the globe, 1 the stereographic plane, 2 Peirce's square, 3 the
 *           projective disc, 4 the equal-area disc
 *   turned  the same for the ball itself turned on a sheet that slides (two fingers there): 6. 0: such a turn is the mode's own
 *   span    which length of the picture a turn of one radian travels: 'R' the ball's radius, 'halfR' half of it, 'S'
 *           the chart's scale
 *   globe   the chart is the ball itself (the shutter is rehearsed for it apart)
 */
export function planDrawSphereShutter(chart) {
  if (chart === 'peirce' || chart === 'lee' || chart === 'mercator') return PEIRCE;
  if (chart === 'globe') return GLOBE;
  if (chart === 'projdisc') return PROJDISC;
  if (chart === 'lambert') return LAMBERT;
  return STEREO;
}

/**
 * Whether the chart has a place where all of a pattern that fills the plane runs together: Riemann's sphere, whose pole is the plane's
 * infinity. The copies are smaller than a pixel round it, and Draw lays what it has there in one (src/draw-pole.js; his note of
 * Thu 17 Dec 2026, 09:08: "there's still a big black hole in the middle"). A strip and a rosette leave most of the plane bare.
 *   f.kind, f.euclidChart  as above
 *   f.fills                the pattern fills the plane: it is of no strip, and no rosette
 */
export function planDrawPole(f) {
  return f.kind === 'E' && (f.euclidChart === 'riemann' || f.euclidChart === 'inverted') && f.fills;
}

const PEIRCE = Object.freeze({ slides: true, mode: 2, turned: 6, span: 'S', globe: false });
const GLOBE = Object.freeze({ slides: false, mode: 0, turned: 0, span: 'R', globe: true });
const PROJDISC = Object.freeze({ slides: false, mode: 3, turned: 0, span: 'halfR', globe: false });
const LAMBERT = Object.freeze({ slides: false, mode: 4, turned: 0, span: 'halfR', globe: false });
const STEREO = Object.freeze({ slides: false, mode: 1, turned: 0, span: 'S', globe: false });
