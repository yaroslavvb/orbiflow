// The fluid of the jets, by steps and by pictures. A step takes the flow on, and every tenth or so
// keeps a sheet of ink. A picture is the ink of now, found from that sheet by the winds since then.
// Where time turns round, a view begins with a solve, which puts the flow and the ink on film. The flow
// does not know how large the nozzles are. So after a change of their size only the ink of a film is laid
// anew, while the pattern goes on.
import { PERIOD, pictureHz } from '../../clock.js';
import { flowOf } from '../../landing.js';
import { atlas, clocksOf } from './atlas.js';
import { farGLSL } from './far.js';
import { filmGLSL, filmOf, periods, stretchesOf } from './film.js';
import { flowGLSL, flowSize, solver } from './flow.js';
import { develop, imageGLSL } from './image.js';
import { filmed, flowing, inkGLSL, inkSize } from './ink.js';
import { withPage } from './page.js';
import { pressureOf } from './pressure.js';
import { sourceOf } from './source.js';
import { reach, walkGLSL, windsOf } from './walk.js';

// The steps of a launch that is paused, or the page would stand at the round heads with which the
// streams begin. And those of a solve.
const launch = 3 * pictureHz;
const long = periods.ink * PERIOD * pictureHz;
// The oldest sheet of ink on a film is a period older than the last one and has to be whole too. So
// after so many steps all of the ink there is new.
const soak = (periods.ink - periods.flow + 1) * PERIOD * pictureHz;

export function fluid(gpu, surface, tc) {
  const scene = withPage(surface);
  const clocks = clocksOf(tc);
  const { turned } = clocks;
  const source = sourceOf(scene, tc);
  const { planes } = source.uniforms; // of ink for each clock
  const pressure = pressureOf(scene.span);
  // What all passes are given. The size of the nozzles changes in it from picture to picture.
  const given = { ...scene.uniforms(tc), ...source.uniforms, ...pressure.uniforms };
  const moving = flowGLSL(turned) + pressure.glsl + farGLSL + filmGLSL(turned) + imageGLSL;
  const code = moving + source.glsl + walkGLSL + inkGLSL;
  const { sideOf, sheetsOf, pass } = atlas(gpu, scene, clocks, code, given);

  const [side] = sideOf(1); // the pages of the flow in a row
  const shape = sideOf(planes); // those of the ink, and the rows
  const simRes = flowSize(scene, side);
  const flowSheet = sheetsOf(1, simRes / side);
  const inkSheet = planes > 1 ? sheetsOf(planes, simRes / side) : flowSheet;

  // Moments are in stretches of time, and each stretch has one wind. A sheet of ink is kept for as
  // many steps as a walk can go back.
  const period = stretchesOf(tc.m);
  const stretch = PERIOD / period; // in seconds
  const momentOf = (step) => (step * period) / (pictureHz * PERIOD); // whole numbers stay whole
  const lasts = Math.floor(reach / momentOf(1));

  const film = turned ? filmOf(clocks, period, flowSheet) : null;
  const winds = windsOf({ pass, flowSheet, film, stretch });
  const follow = (pixels, present) => inkSize(shape[0], pixels, present);
  let size = follow(0, 0); // of the ink on show
  const context = { scene, pass, inkSheet, winds };
  const ink = turned ? filmed({ ...context, film, shape, pause: momentOf(lasts) }) : flowing(context, size);
  const image = flowOf(scene, tc); // the flow of the landing is solved already
  let march;
  if (image) develop(film, pass, gpu.load(image));
  else march = solver({ scene, pass, sheetsOf, flowSheet, film, winds, dt: stretch / 4 });
  given.lists = flowSheet();
  pass('nearby(uv)')(given.lists);

  let quarters = 0; // of the stretches that are solved
  let steps = image ? long - soak : 0;
  let laid = 0; // the last step whose ink was kept. That on a film stops there once it is whole
  let due = 0; // and the one up to which it has to be laid anew
  let ready = 0; // toward its next sheet. A film with shorter ticks has fewer of them, which are larger
  const lay = () => ink.keep(momentOf((laid += lasts)), size);
  function step() {
    steps++;
    if (turned && steps > long) return; // all of it is on film
    while (!film?.known() && quarters < 4 * momentOf(steps)) march(quarters++);
    if (steps % lasts === 0) lay();
  }
  let more = 0; // the steps that a page still goes on after a change while it is paused, for its older ink to go
  let dye; // the sheet on show
  let shown = -1; // and its step
  let owed;
  return function advance({ delta, step: way = 0, paused, nozzle, scale }) {
    const other = nozzle !== given.nozzle;
    if (other && laid) due = laid + soak;
    if (!paused || turned) more = 0;
    else more = other && laid ? PERIOD * pictureHz : Math.max(0, more - 1);
    given.nozzle = nozzle;
    // The pattern stands still during a solve. Its flow takes most of the time, and once that is
    // known the ink of the last periods follows at once.
    if (turned && steps < long) owed = film.known() ? long - steps : 20;
    else owed = (owed ?? (paused ? launch : 0)) + (more ? 1 : delta * pictureHz);
    // The ink on show follows the view, but not under the bar of a solve. Nor does ink that flows
    // while the page is paused, for the sheet that it is kept on gains nothing from the zoom.
    const present = size;
    if (turned ? film.known() : !paused) size = follow(scale * Math.max(...scene.span), present);
    const count = Math.round(owed);
    owed -= count;
    for (let i = 0; i < count; i++) step();
    const wet = turned && steps >= long && laid < due;
    ready = wet ? ready + 120 / pictureHz : 0;
    for (; ready >= clocks.divisions; ready -= clocks.divisions) lay();
    // At 120 steps a second every other one is enough while the picture moves.
    const late = steps - shown > (pictureHz > 60 && way > 2 ? 1 : 0);
    const anew = size !== present || other || wet || late;
    if (anew) {
      // Sheets of another age come up at once, so let such a picture take the place of the last by degrees.
      dye = ink.show(momentOf(steps), size, wet ? 0.2 : 1);
      gpu.mipmap(dye);
      shown = steps;
    }
    const solved = turned ? Math.min(1, steps / long) : 1;
    const uniforms = { ...dye.layout, dye };
    return { uniforms, grid: { simRes, dyeRes: dye.width }, solved, anew, wet };
  };
}
