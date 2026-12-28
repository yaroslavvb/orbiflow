// fluid-sphere-turn.js — time that runs backwards on the ball ("Time + Color" with a time reversal; fluid-turn-gl.js): the page that the film's
// pictures are of (tc-turn.js, "The page"), and what of it touches the ball's own cubes. A picture for the ring is taken of the flow and of the ink; the
// wind is a cube of its own; and the film's ink meets the fluid's on the cube that the ink's step keeps for itself. Nothing of the film's ink goes into
// the fluid's.

import { sphereChartPace } from './fluid-sphere-shaders.js';
import { turnOnBall } from './fluid-turn-shaders.js';
import { turnPage } from './tc-turn.js';
import { toColMajor3, mul3 } from './gl-math.js';

/** `ball`: what the engine's parts share (fluid-sphere-gl.js); `finestInk()`: the finest side that the ink's faces ever have on this device. */
export function createSphereTurn(gl, ball, { formats, targets, folds, setPassState, finestInk }) {
  const flowW = () => formats.mrtWidth(), inkW = () => formats.dyeMrtWidth(flowW());
  // (the page, for a window's shader too: its frame by columns, its two half sides; and the frame of the partners' places)
  const page = { cols: new Float32Array(9), half: [0, 0], B: null }, partners = new Float32Array(9);
  let pageOf = '';
  let wind = null;                                         // (a cube of the film's own)

  const setPage = (u) => { gl.uniformMatrix3fv(u.uPage, false, page.cols); gl.uniform2f(u.uHalf, page.half[0], page.half[1]); };
  const setPace = (u) => gl.uniform1f(u.uPace, sphereChartPace(ball.chart));
  /** How many cells a side the page has, to be as fine as a cube whose faces have `face` texels. */
  const pageSide = (face) => 64 * Math.ceil(2 * Math.sqrt(page.half[0] * page.half[1]) * face / 64);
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
    /** The page of the piece that the ball has, for nozzles of that radius. It is worked out for a new piece alone. */
    fitPage(turn, domain, nozzle) {
      const of = `${turn.key}|${domain.key}|${nozzle.toFixed(5)}`;
      if (of === pageOf) return;
      const { B, half } = turnPage(domain.group, turn, nozzle);
      toColMajor3(B, page.cols); toColMajor3(mul3(turn.G, B), partners);
      page.half = half; page.B = B; pageOf = of;
    },
    /** The page's side for the pictures of the ink and of the flow. The ink's is of the finest faces there are: a film may begin at a chart or a level that has coarser ones, and outlives it. */
    sides: () => ({ ink: pageSide(finestInk()), flow: pageSide(ball.simRes) }),
    /** How many cells a side a face of the fluid's own ink has. */
    inkSide: () => ball.dyeRes,
    /** What the film's pictures are taken of, the ink and the flow; and what their program is told (`aim`): they stand at the partners' places. */
    source: () => ({ ink: ball.dyeCube.read, vel: ball.velCube.read, aim(u, ofInk) { setPage(u); gl.uniformMatrix3fv(u.uFrom, false, partners); setPace(u); gl.uniform1i(u.uInk, ofInk ? 1 : 0); } }),

    /** The wind, by the program `p`: the flow with what the film brings (`bind`). */
    wind(p, bind) {
      const w = flowW();
      try { wind = cubeOf(wind, ball.simRes, formats.vecFmt); } catch { return null; }
      pass(p, wind, ball.velCube.read, folds.simTable(w), w, (u) => { setPace(u); bind(u); });
      return wind;
    },
    /** What the shown cube is made of besides the film: another number, and another cube is to be made. */
    stands: () => ball.inkTurn,
    /** The ink where it meets the film's: the cube of that picture, good until the next step. */
    show(p, bind) {
      const w = inkW();
      pass(p, ball.dyeTmpCube, ball.dyeCube.read, folds.dyeTable(w), w, bind);
      return ball.dyeTmpCube;
    },
    /** What the cubes of the film's own take. */
    bytes: () => (wind ? 6 * 8 * wind.res * wind.res : 0),
  };
}
