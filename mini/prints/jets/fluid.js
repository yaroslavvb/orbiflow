// The fluid of the jets, by steps and by pictures. A step takes the flow on, and every tenth or so
// keeps a sheet of ink. A picture is the ink of now, found from that sheet by the winds since then.
// Where time turns round, a view begins with a solve, which puts the flow and the ink on film.
//
// The source is GLSL with three functions and the uniforms that they read. nearby(p) lists the jets
// that reach a texel, push(p,v) gives the flow after their push, and lay(p,…) the ink that they lay.
// One uniform, planes, is the number of pages of ink for each clock, one for all inks or one each.
// The flow of the landing is solved already, and comes as an image.
import { PERIOD, pictureHz } from '../../clock.js';
import { atlas, clocksOf } from './atlas.js';
import { farGLSL } from './far.js';
import { develop, filmGLSL, filmOf, periods, stretchesOf } from './film.js';
import { flowGLSL, flowSize, solver } from './flow.js';
import { filmed, flowing, inkGLSL, inkSize } from './ink.js';
import { pressureOf } from './pressure.js';
import { reach, walkGLSL, windsOf } from './walk.js';

// The steps of a launch that is paused, or a single injection on a cold grid would freeze a few
// isolated dots. And those of a solve.
const launch = 1.2 * pictureHz;
const solve = periods.ink * PERIOD * pictureHz;

export function fluid(gpu, scene, run, tc, source, image) {
  const clocks = clocksOf(tc);
  const { turned, phases } = clocks;
  const { planes } = source.uniforms;
  const pressure = pressureOf(scene.span);
  const constants = { ...scene.uniforms(tc), ...source.uniforms, ...pressure.uniforms };
  const flow = flowGLSL + pressure.glsl + farGLSL + filmGLSL(turned);
  const code = flow + source.glsl + walkGLSL + inkGLSL;
  const { sideOf, sheetsOf, pass } = atlas(gpu, scene, clocks, code, constants);

  // A sheet of the flow has a page for each clock, and one of the ink may have one for each ink too.
  const [side] = sideOf(1);
  const shape = sideOf(planes);
  const simRes = run('grid', { scene, side }, flowSize);
  const flowSheet = sheetsOf(1, simRes / side);
  const inkSheet = planes > 1 ? sheetsOf(planes, simRes / side) : flowSheet;

  // Moments are in stretches of time, and each stretch has one wind. A sheet of ink is kept for as
  // many steps as a walk can go back.
  const period = stretchesOf(tc.m);
  const stretch = PERIOD / period; // in seconds
  const momentOf = (step) => (step * period) / (pictureHz * PERIOD); // whole numbers stay whole
  const lasts = Math.floor(reach / momentOf(1));

  const film = phases > 1 ? filmOf(clocks, flowSheet) : null;
  const winds = windsOf({ pass, flowSheet, film, stretch });
  const follow = (pixels, present) => run('sheet', { scene, side: shape[0], pixels, present }, inkSize);
  let size = follow(0, 0); // of the ink on show
  const context = { scene, run, pass, inkSheet, winds };
  const ink = turned ? filmed({ ...context, film, shape, pause: momentOf(lasts) }) : flowing(context, size);
  let march;
  if (image) develop(film, pass, gpu.load(image));
  else march = solver({ scene, run, pass, sheetsOf, flowSheet, film, winds, stretch });
  // The jets near a texel never change.
  constants.lists = flowSheet();
  pass('nearby(uv)')(constants.lists);

  let quarters = 0;
  let steps = image ? periods.flow * PERIOD * pictureHz : 0;
  function step() {
    steps++;
    if (turned && steps > solve) return; // all of it is on film
    while (!film?.known() && quarters < 4 * momentOf(steps)) march(quarters++);
    if (steps % lasts === 0) ink.keep(momentOf(steps), size);
    if (turned && steps === solve) ink.release();
  }
  let dye; // the sheet on show
  let shown = -1; // and its step
  function show() {
    dye = ink.show(momentOf(steps), size);
    gpu.mipmap(dye);
    shown = steps;
  }

  let owed;
  return {
    advance({ delta, step: way = 0, view: { paused }, scale }) {
      // The pattern stands still during a solve. Its flow takes most of the time, and once that is
      // known the ink of the last periods follows at once.
      if (turned && steps < solve) owed = film.known() ? solve - steps : 20;
      else owed = (owed ?? (paused ? launch : 0)) + delta * pictureHz;
      // The ink on show follows the view, but not under the bar of a solve. Nor does ink that flows
      // while the page is paused, for the sheet that it is kept on gains nothing from the zoom.
      const present = size;
      if (turned ? film.known() : !paused) size = follow(scale * Math.max(...scene.span), present);
      const count = Math.round(owed);
      owed -= count;
      for (let i = 0; i < count; i++) step();
      // At 120 steps a second every other one is enough while the picture moves.
      const anew = size !== present || steps - shown > (pictureHz > 60 && way > 2 ? 1 : 0);
      if (anew) show();
      const solved = turned ? Math.min(1, steps / solve) : 1;
      return { ...dye.layout, dye, grid: { simRes, dyeRes: dye.width }, solved, anew };
    },
  };
}
