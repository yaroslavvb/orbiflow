// scenes.js — the scenes of the figures, in the engine's own numbers (engine.js): lengths in units of half the distance from a mirror to the next but one, times in seconds.
const heading = (angle) => ({ dx: Math.cos(angle), dy: Math.sin(angle) });

/** Orbiflow's own friction where time runs backwards: what a motion loses in a second (src/jet-look.js, turnedVelFade; src/fluid-quality.js at the page's viscosity). */
export const FRICTION = -60 * Math.log(1 - 1.75 * (1 - 0.986));
export const GRID = Object.freeze({ nx: 128, ny: 80, w: 2 });

/** One jet and its image in the mirror: the figure that all others start from. */
export const jetOf = ({ x = -0.5, y = -0.2, angle = 0.5, r = 0.07, speed = 3.4, at = 0.25, blow = 0.65 } = {}) => ({ x, y, ...heading(angle), r, speed, at, blow });
export const small = (jet = {}, more = {}) => ({ grid: GRID, T: 3, N: 180, tau: 0, friction: FRICTION, viscosity: 3e-4, rounds: 6, jets: [jetOf(jet)], ...more });

/**
 * Orbiflow's own jets on ∗∞∞, read from the app (src/jets.js, buildJets, for k=*ii with tc=t2.r0.r0): where the three that blow stand, which way they head, how wide they are and when each flashes in the
 * period of 6 s. Between its flashes a jet goes on with a third of its force, and without ink (in the app the ink is black then: src/jet-packets.js, jetPacket).
 */
export const three = (coarse = globalThis.matchMedia?.('(pointer: coarse)').matches) => {
  const r = 0.056, one = (x, y, dx, dy, at) => ({ x, y, dx, dy, r, speed: 2, at, blow: 1.4, rise: 0.35, base: 0.3 });
  return { grid: coarse ? { nx: 64, ny: 96, w: 2 } : { nx: 128, ny: 192, w: 2 }, T: 6, N: coarse ? 180 : 240, tau: 0, friction: FRICTION, viscosity: 2e-4, rounds: 5,
    jets: [one(-0.0728, 0, -1, 0, 0), one(-0.5, 0.8768, -0.2955, -0.9553, 2.29), one(-0.5, -0.8768, -0.2955, 0.9553, 4.58)] };
};
