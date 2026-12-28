// fluid-sphere-hand.js — "Time + Color" on the ball: the hand that draws the flow towards the film that has the assignment's law
// (fluid-hold-gl.js). Made when a sphere's assignment first asks for it.

import { createSphereHoldGL, HOLD_VEL_S_SPEC } from './fluid-hold-gl.js';
import { buildFaceShader } from './fluid-sphere-shaders.js';
import { QUAD_VS, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, compileProgramWithUniforms, isLinked } from './gl-utils.js';
import { drawFirst, turnsOf } from './first-draw.js';
import { theLinks } from './card-programs.js';

const holdOf = (d) => (d && d.tc && d.tc.hold && d.tc.hold.kind === 'S' && d.tc.hold.list && d.tc.hold.list.length ? d.tc.hold : null);

/** What a pass over `w` faces of the flow draws into. */
const facesOf = (fmt, w) => Array(w).fill(fmt);
/** The hand's program for passes of `w` faces, for the batch of an async engine (fluid-sphere-programs.js, `beside`): of a piece that opens with an offset. */
export const handPrograms = (d, fmt, w) => (holdOf(d) ? [{ spec: [QUAD_VS, buildFaceShader(HOLD_VEL_S_SPEC, w)], into: facesOf(fmt, w) }] : []);

/** `ball`: what the engine's parts share (fluid-sphere-gl.js); `fmt`: the format of the flow; `vao`: the engine's; `mayBegin`: whether a program may be begun in this frame. */
export function createSphereHand(gl, ball, { parallelExt, asyncCompile, mayBegin, vao, targets, folds, fmt }) {
  let hand = null;
  // (its program: null while the card is still making it, so that no frame waits for it. In the page it is linked at idle, and drawn
  //  with for the first time (first-draw.js) once a step asks for it; a card that does not say when it is linked is given it then, and one
  //  that links in its line, whose pictures would all wait for that: card-programs.js)
  let staged = null, asked = false;
  function compile(fs, w) {
    if (!parallelExt && !asyncCompile) return compileProgramWithUniforms(gl, QUAD_VS, fs);
    if (!parallelExt && !asked) return null;
    if (!staged || staged.src !== fs) {
      if (!(asked || theLinks.mayBeAhead(QUAD_VS, fs)) || !mayBegin()) return null;
      if (staged) cleanupStagedPrograms(gl, [staged.st]);
      staged = { src: fs, st: stageProgramSpec(gl, [QUAD_VS, fs]), made: null };
      return null;
    }
    const one = staged;
    if (!one.made) {
      if (parallelExt && !isLinked(gl, one.st)) return null;
      staged = null;
      one.made = finalizeStagedProgram(gl, one.st);
      if (!asyncCompile) return one.made;
      staged = one;
    }
    if (!asked) return null;
    if (!one.drawn) {
      one.drawn = true;
      turnsOf(gl).add({ weight: fs.length, running: true, draw: () => drawFirst(gl, vao, one.made, { into: facesOf(fmt, w) }) });
    }
    if (turnsOf(gl).busy()) return null;
    staged = null;
    return one.made;
  }
  const theHand = () => hand || (hand = createSphereHoldGL({
    gl, compile, createCube: (res, f) => targets.createCubeFbo(res, f), deleteCube: targets.deleteCube, blitCube: targets.blitCube,
  }));

  return {
    /**
     * The flow is drawn towards what it was a part of the period ago, carried by each generator
     * that costs something, and then given the piece's own symmetries again. True while it draws: the eddies
     * of noise go with the hand (told a strength of 0, the fluid is alone again, eddies and all).
     */
    pull(dt, mrtW, clock, rate) {
      const hold = holdOf(ball.domain);
      if (!hold && !hand) return false;
      const h = theHand();
      if (Number.isFinite(clock)) h.setClock(clock);
      h.setRate(rate === undefined ? null : rate);
      asked = true;
      if (h.step({ hold, dt, velCube: ball.velCube, simRes: ball.simRes, fmt, mrtW })) folds.syncVel(mrtW);
      asked = false;
      return !!hold && h.getRate() > 0;
    },
    warm: (mrtW) => theHand().warm(mrtW),
    /** Its program for passes of `mrtW` faces, made already (null: the card would not have it). */
    give: (mrtW, p) => theHand().give(mrtW, p),
    stats: () => (hand ? hand.stats() : null),
    destroy() {
      if (hand) { hand.dispose(); hand = null; }
      if (staged) { cleanupStagedPrograms(gl, [staged.st]); staged = null; }
    },
  };
}
