// fluid-sphere-turn.js — time that runs backwards on the ball ("Time + Color" with a time reversal; fluid-turn-gl.js): the page that the film's
// pictures are of (tc-turn.js, "The page"), and what of it touches the ball's own cubes. A picture for the ring is taken of the flow; the
// wind is a cube of its own; and the film's two inks meet on the cube that the ink's step keeps for itself. Nothing of the film's ink goes into
// the fluid's.

import { sphereChartPace } from './fluid-sphere-shaders.js';
import { turnOnBall } from './fluid-turn-shaders.js';
import { turnPage } from './tc-turn.js';
import { toColMajor3, mul3 } from './gl-math.js';

/** `ball`: what the engine's parts share (fluid-sphere-gl.js); `moveInk(was, now)`: what lies on the one double cube of ink goes over to the other, whatever their sides. */
export function createSphereTurn(gl, ball, { formats, targets, folds, setPassState, moveInk }) {
  const flowW = () => formats.mrtWidth(), inkW = () => formats.dyeMrtWidth(flowW());
  // (the page, for a window's shader too: its frame by columns, its two half sides; and the frame of the partners' places)
  const page = { cols: new Float32Array(9), half: [0, 0], B: null, edges: [] }, partners = new Float32Array(9);
  let pageOf = '';
  let wind = null;                                         // (a cube of the film's own)

  const setPage = (u) => { gl.uniformMatrix3fv(u.uPage, false, page.cols); gl.uniform2f(u.uHalf, page.half[0], page.half[1]); };
  const setPace = (u) => gl.uniform1f(u.uPace, sphereChartPace(ball.chart));
  /** The cube `was` where it has that side, or another in its place. */
  function cubeOf(was, res, fmt) {
    if (was && was.res === res) return was;
    targets.deleteCube(was);
    return targets.createCubeFbo(res, fmt);
  }
  function letGo() { targets.deleteCube(wind); wind = ball.wind = null; }

  /** A pass over every face of `cube` by the program `p`, which reads `own` (unit 0) and brings a texel home by `table` (units 8 and 9); `bind(u)`: the rest, on the units 1 to 7. */
  function pass(p, cube, own, table, w, bind) {
    const { u } = p;
    setPassState();
    gl.useProgram(p.prog);
    gl.uniform1i(u.uOwn, own.attach(0));
    folds.bindState(u, 9, 8, cube.res, !!table);
    gl.uniform1i(u.uUseFold, table ? 1 : 0);
    setPage(u);
    bind(u);
    targets.blitCube(cube, p, w, table, 9);
  }

  return {
    page, setPage, letGo,
    /** Whether a texel can be told its home at all (a card that draws in bytes cannot). */
    canFold: folds.bringsHome,
    /** The names of the programs that a film needs here, by the faces that a pass takes on this card. */
    programs: () => turnOnBall(flowW(), inkW()),
    /** The page of the piece that the ball has, for nozzles of that radius at those places. It is worked out for a new piece alone. */
    fitPage(turn, domain, nozzle, mouths) {
      const of = `${turn.key}|${domain.key}|${nozzle.toFixed(5)}|${mouths}`;
      if (of === pageOf) return;
      const { B, half, edges } = turnPage(domain.group, turn, nozzle, mouths);
      toColMajor3(B, page.cols); toColMajor3(mul3(turn.G, B), partners);
      page.half = half; page.B = B; page.edges = edges; pageOf = of;
    },
    /** How many cells a side a picture of the flow has, to be as fine as the ball's own. */
    flowSide: () => 64 * Math.ceil(2 * Math.sqrt(page.half[0] * page.half[1]) * ball.simRes / 64),
    /** What the film's pictures are taken of, the ink and the flow; and what their program is told (`aim`): they stand at the partners' places. */
    source: () => ({ ink: ball.dyeCube.read, vel: ball.velCube.read, aim(u, ofInk) { setPage(u); gl.uniformMatrix3fv(u.uFrom, false, partners); setPace(u); gl.uniform1i(u.uInk, ofInk ? 1 : 0); } }),

    /** The wind, by the program `p`: the flow with what the film brings (`bind`). */
    wind(p, bind) {
      const w = flowW();
      try { wind = cubeOf(wind, ball.simRes, formats.vecFmt); } catch { return null; }
      pass(p, wind, ball.velCube.read, folds.simTable(w), w, (u) => { setPace(u); bind(u); });
      return wind;
    },
    /** What a hand draws while there is a film (fluid-turn-gl.js, strokesOf), on a double cube as the ink's own is, empty or with what lies on `was`, one of another side; or null. */
    strokes(was = null) {
      let two = null; const side = ball.dyeRes;
      try { two = targets.createDoubleCubeFbo(side, formats.vecFmt, true); } catch { return null; }
      if (was) { setPassState(); moveInk(was, two); }
      return Object.assign(two, { side, texels: 12 * side * side, wipe() { targets.clearCubes([two.read]); }, free() { targets.deleteCube(two.read); targets.deleteCube(two.write); } });
    },
    inkSide: () => ball.dyeRes,
    /**
     * How many texels a layer of the film's wants along the page and up: for the cube that is shown four to three of its own, whose texel is a right angle by its side (a step on the page is √2 of itself in angle); and under a window, where a radian takes `px` pixels of the screen, one to a pixel, if
     * that is more. (His view of 432 of Sun 27 Dec 2026, at 4.6 times in Peirce's square, had 3.3 pixels to a texel for some hours of the day after, and steps along every edge)
     */
    texelsShown: (px = 0) => page.half.map((h) => Math.max((4 / 3) * ((4 * Math.SQRT2 * h) / Math.PI) * ball.dyeRes, 2 * Math.SQRT2 * h * px)),
    /** How many texels the ink's cube has to a radian. */
    fine: () => (2 * ball.dyeRes) / Math.PI,
    /** What the shown cube is made of besides the film: another number, and another cube is to be made. */
    stands: () => ball.inkTurn,
    /** The film's two inks where they meet: the cube of that picture, good until the next step. */
    show(p, bind) {
      const w = inkW();
      pass(p, ball.dyeTmpCube, ball.dyeCube.read, folds.dyeTable(w), w, bind);
      return ball.dyeTmpCube;
    },
    /** The same as the fluid's own ink. */
    takeInk(p, bind) { const w = inkW(), { dyeCube } = ball; pass(p, dyeCube.write, dyeCube.read, folds.dyeTable(w), w, bind); dyeCube.swap(); ball.inkTurn++; },
    /** What the cubes of the film's own take. */
    bytes: () => (wind ? 6 * 8 * wind.res * wind.res : 0),
  };
}
