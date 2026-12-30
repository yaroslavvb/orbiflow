// jet-look.js — the numbers of the jets: how many there may be, how they stand and stream, and what the fluid runs on under
// each of the two looks.

import { JETS_NOZZLE } from './nozzle.js';
import { JETS_VISCOSITY } from './viscosity.js';

/** Source budgets for one piece, before symmetry copies. (The nozzles between the features have one of their own: jet-between.js.) */
export const MAX_JETS = 12;
export const MAX_WELLS = 24;
/** The total budget of wells for Time + Color flows with no cone or corner sources (of jets: tc-kernel.js, TC_MAX_JETS). */
export const TC_MAX_WELLS = 48;

/** The look, in one place. */
export const TUNE = {
  speed: 28,      // how hard a jet pushes: its stream settles at about this many nozzle radii a second
  apart: 6,       // how far a nozzle stands from its nearest copy, in nozzle radii (round a cone point of order six and more it is farther: coneNozzle)
  thin: 0.45,     // how much narrower a nozzle may be made to fit its feature's room
  tilt: 0.9,      // how far the nozzle of a cone point of order 2 is turned from straight away from the point (radians); of order n, 4/n² of it
  ink: JETS_NOZZLE, // the ink's thread, as a part of the nozzle's width: what the menu calls the nozzle's size (nozzle.js). Under 1 it is laid as many times as fast (inkRate)
  band: 0.55,     // how long one band of a tone lasts (seconds)
  sway: 1,        // how far the jets sway (1: as each kind of feature sets it)
  wide: 1,        // the nozzle's width (1: as the surface's room sets it)
  room: 0.056,    // a nozzle's radius, as a part of the side of the square of surface each jet has to itself
  cusp: 'both',   // a cusp's jets: 'in' (up the cusp), 'out' (into the surface), or 'both'
  pitch: 0.6,     // how far a cusp's jet is turned from straight into the cusp (radians)
  depth: 0.25,    // how far inside its horocycle of length 1 a cusp's nozzle stands
  few: 3,         // a surface of one line and nothing else gets this many jets along it
  up: 1.5,        // a jet that blows up a cusp is at least this fast (the surface's units a second): a cusp is as
                  // deep on a small surface as on a large one
  coarse: 0.6,    // no nozzle where a cell of the flow's grid is wider than this (the surface's units): out at the rim of a large piece a point does not fold to one place any more
  flare: 1.0,     // how far out from its cuff a funnel counts as room for the jets (the surface's units)
  well: 1.5,      // the well of ink on a point feature: its radius, in nozzle radii (0: no wells)
  wellCoarse: 2,  // no well on a point where a cell of the fluid's grid is wider than this many of the well's radii
  every: 1,       // a well gives its ink once in this many frames (1: every frame, with gentle deposition, no 15 Hz strobe)
  share: 3.2,     // the streams of a corner of order n are 1/n of this many nozzles wide each (never wider than one)
  lean: 0.25,     // where in its wedge a corner's nozzle stands: this part of the way from one mirror to the other
  slant: 0.2,     // how far a corner's nozzle is turned from straight out of the corner, into the wedge (radians)
  spin: 1,        // whether a cone point's nozzle stands off the lines that join the point to its neighbours
  deep: 0,        // cusps fade naturally before infinity: zero synthetic deep wells up the cusp
  bore: 0.6,      // how wide each is (the surface's units: a cusp is the same on every surface)
  brim: 6,        // and where the lowest of them begins: where the cusp is this many nozzle radii round
  out: 1,         // whether a funnel has a second jet, out along its flare
  splay: 0.75,    // on a surface that is all funnel: how far the jets are turned from along the core, out into the flare (radians)
  beside: 0.04,   // a nozzle beside a cut (one of a handle's two, on either side of its waist, or one between the features: jet-between.js) stands this part of the cut's length from the seam that arrives there,
  away: 0.3,      // and this part of the room there off the cut
  full: 0.9,      // a place between the features has no nozzle where one of theirs is this near (halves of the picture's radius in its middle: a unit of the hyperbolic plane),
  bare: 1.05,     // and a whole one where none is within this
  each: 1.5,      // a pair of pants with more area than this to each of the features' nozzles in it (3333 has 1.05 to each, oo had 3.14)
  near: 0.45,     // has one at a place that is so much nearer to them too
  twins: 0.8,     // and one that has another place this much nearer still (two nozzles in one: on a long thin neck) has none of its own
  ring: 1.1,      // how far beyond a funnel's cuff the first ring of places stands on its flare, and how far beyond that the second
  ball: 0.85,     // where no slider moves anything a place has a whole nozzle: on a ball where the nearest is farther than this (radians: 222, which is well filled with twelve nozzles in all, has a spot 0.81 from them),
  dot: 1.4,       // round a rosette's point, whose nozzles are twice as wide as others, farther than this, and in a strip and on a wallpaper of one shape farther than `full`
  flash: 0,       // the look: 0 the streams are even (`fill`), 1 they come in flashes (`glow`); setJetLook sets it
  hot: 0.6,       // how white the ink of a flash is at its peak (0: its own colour; the page sets 0 on a light ground)
  sparks: 60,     // in a flash a jet throws off sparks: this many a second at the peak (0: none). The `glow` look only
  sparkKick: 0.9, // how hard they are thrown, as a part of the stream's own speed
  sparkSpread: 1.1, // and how far to either side of the stream (radians)
  sparkWell: 16,  // a well throws this many a second, outwards, while its ink is at its hottest (0: none)
  sparkWellKick: 12, // how hard: this many of the well's radii a second
  sparkSize: 0.19, // a spark's radius, as a part of its nozzle's
  sparkWhite: 0.72, // a spark's colour: this far from its jet's towards white
  sparkDay: 0,    // on a light ground white would not show: the page sets 1 there, and a spark is a drop of its jet's ink
  sparkOff: 0,    // the page sets 1 at its lowest level of quality: none are thrown there (a step is about a fifth dearer with them)
  specks: 5,      // specks afloat in the ink (his note of Sat 5 Dec 2026, 17:22): this many to a unit of the area of the piece of surface the ink is kept on, never more than the engine keeps (0: none)
  speckSize: 0.2, // a speck's radius, as a part of a nozzle's (held between a least and a most, in the surface's units: fluid-feed.js)
  speckLife: 40,  // how long one stays before it comes up at another place (seconds; more or less from one to the next)
  darkPlume: 1, // out-of-sync dark-ink contrast plume strength in the dark half of each cycle (Hi-Q 2026-12-05 15:49)
};
/**
 * What the fluid runs on under the jets (fluid-gl.js, setTuning), for each of the two looks. Under both the flow is plain Navier and Stokes (his word,
 * Sat 26 Dec 2026: "use plain navier stokes everywhere"): no swirl is added to it (`curl`; until then 6, as the smoke of a film has it), and its pressure
 * reaches from cell to cell (`far`: fluid-far-gl.js). `fill`: the ink does not fade, and what a jet has filled stays filled; ground that holds little takes
 * thin ink up to seepCap. `glow`: the ink fades to a third in four seconds (0.9955 a sixtieth of a second), and the seep keeps a dim floor under it.
 */
export const JET_LOOKS = {
  fill: { velFade: 0.992, dyeFade: 1, curl: 0, far: true, viscosity: JETS_VISCOSITY, seep: 0.1, seepCap: 0.7, seepReach: 2 },
  // Repeated seep replenishes even untouched ground. At 10% the
  // neighbours' colour stayed visible long after a flash had faded.
  // Keep the shared base and zoom floor within ~3 display levels of
  // the ground before lighting, without damping the streams themselves.
  glow: { velFade: 0.992, dyeFade: 0.9955, curl: 0, far: true, viscosity: JETS_VISCOSITY, seep: 0.1, seepCap: 0.01, seepReach: 2 },
};
/**
 * What the flow keeps in a sixtieth of a second where time runs backwards (tc-turn.js; at the page's viscosity 1.75 times as much is lost, fluid-quality.js:
 * 1.5 of itself a second). What the jets that catch do is a film of the last period, so the flow has to come round. With the .992 of the looks, .85 a second, which
 * Orbiflow Mini had here too until Mon 28 Dec 2026, it does so on `*442`, `*642`, `*` and `*∞∞∞`, and on `2222`, `o`, `××` and the rosettes never: there the picture went by
 * 25 to 41 of 255 from one period to the next. With this it settles on each of sixteen (an M5's card, Fri 25 Dec 2026). A rosette's plane has no wall that would
 * calm it: 2.1 a second there.
 */
export const turnedVelFade = (domain) => (domain?.rosette ? 0.98 : 0.986);
/** The engine's numbers as they stand (the look that is on; tools may change them: fluid-settings.js, jetsTune). This module opens with `fill`, the look its own tests measure; the page opens with `glow` (fluid-loop.js). */
export const JET_ENGINE = { ...JET_LOOKS.fill };
/** Put a look on: the engine's numbers and the way the jets stream. Gives back the look's name (`glow` unless `fill` is asked). */
export function setJetLook(name) {
  const k = name === 'fill' ? 'fill' : 'glow';
  Object.assign(JET_ENGINE, JET_LOOKS[k]);
  TUNE.flash = k === 'glow' ? 1 : 0;
  return k;
}
/** The look that is on. */
export const jetLook = () => (TUNE.flash > 0 ? 'glow' : 'fill');
