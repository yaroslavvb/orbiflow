// fluid-sphere-turn.js — the film run backwards on the ball ("Time + Color" with a time reversal; fluid-turn-gl.js): what of it touches the
// ball's own cubes. The film asks for the flow and the ink to take a picture of, gives the flow of the copies that run backwards,
// and lays its layer over the ink on the cube that the ink's step keeps for itself. Nothing of the film goes into the ink.

import { sphereChartPace } from './fluid-sphere-shaders.js';

/** `ball`: what the engine's parts share (fluid-sphere-gl.js). */
export function createSphereTurn(gl, ball, { formats, targets, folds, setPassState, finestInk }) {
  const flowW = () => formats.mrtWidth(), inkW = () => formats.dyeMrtWidth(formats.mrtWidth());
  /** A pass over every face of `cube` by the program `p`, which reads `own` (unit 0) and brings a texel home by `table`; `bind(u)`: the rest, on units 1 to 7. */
  function pass(p, cube, own, table, w, bind) {
    const { u } = p;
    setPassState();
    gl.useProgram(p.prog);
    gl.uniform1i(u.uOwn, own.attach(0));
    folds.bindState(u, 9, 8, cube.res, !!table);
    gl.uniform1i(u.uUseFold, table ? 1 : 0);
    bind(u);
    targets.blitCube(cube, p, w, table, 9);
  }
  return {
    /** Whether a texel can be told its home at all (a card that draws in bytes cannot). */
    canFold: folds.bringsHome,
    programs: () => [`ballFlow${flowW()}`, `ballShow${inkW()}`],
    /** The side of a face by which the film is sized: the flow's, and the finest the ink has on this device, whatever chart or level a film begins at. */
    sides: () => ({ flow: ball.simRes, ink: finestInk() }),
    /** What the shown cube was made of: another word, another cube is to be made. */
    stands: () => `${ball.dyeRes}|${ball.inkTurn}`,
    pace: () => sphereChartPace(ball.chart),
    attachFlow: (unit) => ball.velCube.read.attach(unit),
    attachInk: (unit) => ball.dyeCube.read.attach(unit),
    /** The flow, written anew. */
    flow(p, bind) { const w = flowW(); pass(p, ball.velCube.write, ball.velCube.read, folds.simTable(w), w, bind); ball.velCube.swap(); },
    /** The ink with the film over it: the cube of that picture, good until the next step. */
    show(p, bind) { const w = inkW(); pass(p, ball.dyeTmpCube, ball.dyeCube.read, folds.dyeTable(w), w, bind); return ball.dyeTmpCube; },
  };
}
