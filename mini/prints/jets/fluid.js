// The fluid of the jets, by steps and by pictures. A step takes the flow on, and every tenth or so
// keeps a sheet of ink. A picture is the ink of now, found from that sheet by the winds since then.
//
// Where time turns round, a view begins with a solve. That puts the flow and the ink on film, and from
// then on a picture is found there and a step has nothing to do. The flow does not know how large the
// nozzles are. After a change of their size older ink flows away by itself, and on film it is all laid anew.
import { pictureHz } from '../../clock.js';
import { flowOf } from '../../landing.js';
import { atlas } from './atlas.js';
import { farGLSL } from './far.js';
import { filmGLSL, filmOf } from './film.js';
import { flowGLSL, flowSize, solver } from './flow.js';
import { develop, imageGLSL } from './image.js';
import { filmed, flowing, inkGLSL, inkSize } from './ink.js';
import { withPage } from './page.js';
import { pressureOf } from './pressure.js';
import { sourceOf } from './source.js';
import { clocksOf, periods, stepsIn } from './time.js';
import { walkGLSL, windsOf } from './walk.js';

// The steps of a launch that is paused, or the page would stand at the round heads with which the
// streams begin. And those after which a film is whole.
const launch = stepsIn(1 / 2);
const whole = stepsIn(periods.ink);
// The oldest sheet of ink on a film is a period older than the last one, and has to be new too. So after
// so many steps all of them are.
const renewal = stepsIn(periods.ink - periods.flow + 1);

export function fluid(gpu, surface, tc) {
  const scene = withPage(surface);
  const { span } = scene;
  const clocks = clocksOf(tc);
  const { turned, stretch, momentOf, lasts } = clocks;
  const source = sourceOf(scene, tc);
  const { planes } = source.uniforms; // of ink for each clock
  const pressure = pressureOf(span);
  // What all passes are given. The size of the nozzles changes in it from picture to picture.
  const given = { ...scene.uniforms(tc), ...source.uniforms, ...pressure.uniforms };
  const moving = flowGLSL(turned) + pressure.glsl + farGLSL + filmGLSL(turned) + imageGLSL;
  const code = moving + source.glsl + walkGLSL + inkGLSL;
  const { sideOf, sheetsOf, pass } = atlas(gpu, scene, clocks, code, given);

  const [side] = sideOf(1); // the pages of the flow in a row
  const shape = sideOf(planes); // those of the ink, and the rows
  const simRes = flowSize(scene, side);
  const flowSheet = sheetsOf(1, simRes / side);
  // By a corner so far out that the page had to grow for it, a texel of the flow is three radii of a jet long.
  // There the ink looks up its homes twice as finely.
  const fine = scene.kind === 'H' && scene.limit > 3.8 ? 2 : 1;
  const inkSheet = planes * fine > 1 ? sheetsOf(planes, (fine * simRes) / side) : flowSheet;

  const film = turned ? filmOf(clocks, flowSheet) : null;
  const winds = windsOf({ pass, flowSheet, film, stretch });
  let size = inkSize(shape[0], 0, 0); // of the ink on show
  const context = { pass, inkSheet, winds };
  const ink = turned ? filmed({ ...context, clocks, span, shape }) : flowing(context, size);
  const image = flowOf(scene, tc); // the flow of the landing is solved already
  let solve = () => {};
  if (image) develop(film, pass, gpu.load(image));
  else solve = solver({ span, pass, sheetsOf, flowSheet, film, winds, dt: stretch / 4 });
  given.lists = flowSheet();
  pass('nearby(uv)')(given.lists);

  let steps = image ? whole - renewal : 0; // that the pattern has gone
  let owed = 0; // and the part of one that it still has to go
  let laid = 0; // the step of the last sheet of ink that was kept
  const lay = () => ink.keep(momentOf((laid += lasts)), size);
  function step() {
    steps++;
    if (film && steps > whole) return;
    solve(momentOf(steps));
    if (steps % lasts === 0) lay();
  }
  function goOn(by) {
    for (owed += by; owed >= 0.5; owed--) step();
  }

  // Go on to a picture where time only runs forwards. A page that is paused takes some steps too, at its
  // launch, and after a change of the nozzles until their older ink has gone.
  let rest = 0; // that it still takes
  function flowOn({ delta, paused, older }) {
    if (paused && !steps) return goOn(launch);
    if (!paused) rest = 0;
    else if (older) rest = stepsIn(1);
    if (!rest) return goOn(delta * pictureHz);
    rest--;
    goOn(1);
  }
  // Go on to a picture on film. The pattern stands still during a solve. The flow takes most of that
  // time, and once it is known the ink of the last periods follows at once. After a change of the nozzles
  // the pattern goes on, and some ink is laid anew beside each picture. The answer is whether some was.
  let due = 0; // the step at which all of it is new
  let ready = 0; // toward its next sheet. A film with shorter ticks has fewer of them, which are larger
  function playFilm({ delta, older }) {
    if (older) due = laid + renewal;
    if (steps < whole) goOn(film.known() ? whole - steps : 20);
    else goOn(delta * pictureHz);
    const wet = steps >= whole && laid < due;
    ready = wet ? ready + 120 / pictureHz : 0;
    for (; ready >= clocks.divisions; ready -= clocks.divisions) lay();
    return wet;
  }

  let dye; // the sheet on show
  let shown = -Infinity; // and its step
  return function advance({ delta, step: way = 0, paused, nozzle, scale }) {
    given.nozzle ??= nozzle;
    const older = nozzle !== given.nozzle; // whether the ink that is there came from nozzles of another size
    given.nozzle = nozzle;
    // The ink on show follows the view, but not under the bar of a solve. Nor does ink that flows
    // while the page is paused, for the sheet that it is kept on gains nothing from the zoom.
    const present = size;
    if (film ? film.known() : !paused) size = inkSize(shape[0], scale * Math.max(...span), present);
    let wet = false; // whether ink was laid anew beside this picture
    if (film) wet = playFilm({ delta, older });
    else flowOn({ delta, paused, older });
    // At 120 steps a second every other one is enough while the picture moves.
    const late = steps - shown > (pictureHz > 60 && way > 2 ? 1 : 0);
    const anew = size !== present || older || wet || late;
    if (anew) {
      // Sheets of another age come up at once, so let such a picture take the place of the last by degrees.
      dye = ink.show(momentOf(steps), size, wet ? 0.2 : 1);
      gpu.mipmap(dye);
      shown = steps;
    }
    const uniforms = { ...dye.layout, dye };
    const solved = film ? Math.min(1, steps / whole) : 1;
    return { uniforms, grid: { simRes, dyeRes: dye.width }, solved, anew };
  };
}
