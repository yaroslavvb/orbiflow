// fluid-gl-far.js — the far part of the pressure in the engine (fluid-far-gl.js has what it is and why): a fluid has one where what it runs on asks for it
// (`far`: fluid-gl.js, setTuning; the Jets do). Its programs are begun by the first steps that ask, and the fluid goes on without it until they are there.

import { createFarGL } from './fluid-far-gl.js';
import { FAR_ON } from './fluid-far-shaders.js';
import { waitedPrograms } from './fluid-kept-gl.js';

/** A fluid that has run without it gets so much more of it at each step: the flow does not start at it. */
const MORE = 1 / 30;

export function installFar(ctx) {
  const programs = waitedPrograms((name) => ctx.farProgram(name)), refused = new Set();
  let piece = null, of = null, share = 0;                  // (the flat or hyperbolic piece's own; the surface that the fluid is of, and how much of the far part it has)
  const ball = () => (ctx.currentDomain?.kind === 'S' ? ctx.sphereGL?.far || null : null);
  /** The names of its programs on the surface that is up, or null: there is no ball's engine yet. */
  function names() {
    const d = ctx.currentDomain, on = !d ? null : d.kind === 'S' ? ball()?.programs() : FAR_ON[d.kind];
    return on || null;
  }
  /** Whether they are there. Each is asked for, so that the card makes them side by side. */
  function made(on) {
    let all = true;
    for (const name of Object.values(on)) if (!programs.get(name)) all = false;
    return all;
  }

  Object.assign(ctx, {
    /**
     * In a step, after the rounds of the pressure: what its far part takes off the flow beside theirs, { fbo, gain } (on the ball { cube, gain }), or null where there is
     * none: it is not asked for, its programs are still being made, or this card cannot have it.
     */
    farPart() {
      const d = ctx.currentDomain, on = ctx.farOn ? names() : null;
      if (!on || refused.has(d.kind)) return null;
      // (a surface whose first step finds it has all of it at once)
      if (d !== of) { of = d; share = 1; }
      if (!made(on)) {
        if (programs.failed(Object.values(on))) refused.add(d.kind);
        share = 0;
        return null;
      }
      const program = (part) => programs.get(on[part]);
      const out = d.kind === 'S' ? ball().lay(program) : (piece ||= createFarGL({ gl: ctx.gl, createFbo: ctx.createFbo })).lay(ctx, d, program);
      if (!out) { refused.add(d.kind); return null; }
      share = Math.min(1, share + MORE);
      out.gain *= share;
      return out;
    },
    /** The flow is of a fluid that had all of it (a film's: fluid-gl-film.js, giveTurnFilm): the next step has it whole. */
    farWhole() { of = ctx.currentDomain; share = 1; },
    /** Whether the card is still making its programs, all of which are asked for by this; and whether there is none to be had here. */
    farAwaited() { const on = names(); return !on || (!made(on) && !programs.failed(Object.values(on))); },
    farRefused: () => refused.has(ctx.currentDomain?.kind),
    /** How many cells a side its sheet has. */
    farSide: () => (ball() || piece)?.side() || 0,
    /** Another card's context: its programs and pictures are gone. */
    farLost() { piece?.lost(); programs.forget(); refused.clear(); of = null; },
  });
}
