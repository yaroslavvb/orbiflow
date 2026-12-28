// scenes.js — the scenes of the figures, in the engine's own numbers (engine.js): lengths in units of half the distance from a mirror to the next but one, times in seconds.
import { orbiflowJets } from './orbiflow-jets.js';

const heading = (angle) => ({ dx: Math.cos(angle), dy: Math.sin(angle) });

/** Orbiflow's own friction where time runs backwards: what a motion loses in a second (src/jet-look.js, turnedVelFade; src/fluid-quality.js at the page's viscosity). */
export const FRICTION = -60 * Math.log(1 - 1.75 * (1 - 0.986));
export const GRID = Object.freeze({ nx: 128, ny: 80, w: 2 });

/** One jet and its image in the mirror: the figure that all others start from. */
export const jetOf = ({ x = -0.5, y = -0.2, angle = 0.5, r = 0.07, speed = 3.4, at = 0.25, blow = 0.65 } = {}) => ({ x, y, ...heading(angle), r, speed, at, blow });
export const small = (jet = {}, more = {}) => ({ grid: GRID, T: 3, N: 180, tau: 0, friction: FRICTION, viscosity: 3e-4, rounds: 6, jets: [jetOf(jet)], ...more });

/** The small example with three times the viscosity, for the run backward: that is what spoils it soonest. */
export const thick = () => small({}, { viscosity: 1e-3 });

/** The small program with Orbiflow's own three jets (orbiflow-jets.js), on a strip as high as Orbiflow's. */
export const three = (coarse = globalThis.matchMedia?.('(pointer: coarse)').matches) => ({
  grid: coarse ? { nx: 64, ny: 96, w: 2 } : { nx: 128, ny: 192, w: 2 }, T: 6, N: coarse ? 180 : 240, tau: 0, friction: FRICTION, viscosity: 2e-4, rounds: 5, jets: orbiflowJets(6),
});
