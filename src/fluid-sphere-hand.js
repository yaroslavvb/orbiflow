// fluid-sphere-hand.js — "Time + Color" on the ball: the hand that draws the flow towards the film that has the assignment's law
// (fluid-hold-gl.js). Made when a sphere's assignment first asks for it.

import { createSphereHoldGL } from './fluid-hold-gl.js';
import { QUAD_VS, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, compileProgramWithUniforms } from './gl-utils.js';

const holdOf = (d) => (d && d.tc && d.tc.hold && d.tc.hold.kind === 'S' && d.tc.hold.list && d.tc.hold.list.length ? d.tc.hold : null);

/** `ball`: what the engine's parts share (fluid-sphere-gl.js); `fmt`: the format of the flow. */
export function createSphereHand(gl, ball, { parallelExt, targets, folds, fmt }) {
  let hand = null;
  // (its program: null while the card is still making it, so that no frame waits for it)
  let staged = null;
  function compile(fs) {
    if (!parallelExt) return compileProgramWithUniforms(gl, QUAD_VS, fs);
    if (!staged || staged.src !== fs) {
      if (staged) cleanupStagedPrograms(gl, [staged.st]);
      staged = { src: fs, st: stageProgramSpec(gl, [QUAD_VS, fs]) };
      return null;
    }
    if (!gl.getProgramParameter(staged.st.prog, parallelExt.COMPLETION_STATUS_KHR)) return null;
    const { st } = staged;
    staged = null;
    return finalizeStagedProgram(gl, st);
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
      if (h.step({ hold, dt, velCube: ball.velCube, simRes: ball.simRes, fmt, mrtW })) folds.syncVel(mrtW);
      return !!hold && h.getRate() > 0;
    },
    warm: (mrtW) => theHand().warm(mrtW),
    stats: () => (hand ? hand.stats() : null),
    destroy() {
      if (hand) { hand.dispose(); hand = null; }
      if (staged) { cleanupStagedPrograms(gl, [staged.st]); staged = null; }
    },
  };
}
