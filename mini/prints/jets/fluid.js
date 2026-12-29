// The fluid of the jets, by steps and by pictures. A step takes the flow on, and every tenth or so
// keeps a sheet of ink. A picture is the ink of now, found from that sheet by the winds since then.
// Where time turns round, a view begins with a solve, which puts the flow and the ink on film. After a
// change of the nozzles the ink of a film is laid anew while the pattern goes on. Large ones can blow from
// other places, and then the flow is solved anew too.
//
// The source is GLSL with functions and the uniforms that they read. nearby(p) lists the jets that
// reach a texel and listAt(p) reads them, push(p,v) gives the flow after their push, lay(list,p,…) the
// ink that they lay, and swift(list,v) says where a walk has to look closely. One uniform, planes,
// is the number of pages of ink for each clock, one for all inks or one each.
// The flow of the landing is solved already, for large nozzles, and comes as an image.
import { PERIOD, pictureHz } from '../../clock.js';
import { atlas, clocksOf } from './atlas.js';
import { farGLSL } from './far.js';
import { develop, filmGLSL, filmOf, periods, stretchesOf } from './film.js';
import { flowGLSL, flowSize, solver } from './flow.js';
import { filmed, flowing, inkGLSL, inkSize } from './ink.js';
import { pressureOf } from './pressure.js';
import { reach, walkGLSL, windsOf } from './walk.js';

// The steps of a launch that is paused, or the page would stand at the round heads with which the
// streams begin. And those of a solve.
const launch = 3 * pictureHz;
const long = periods.ink * PERIOD * pictureHz;
// The oldest sheet of ink on a film is a period older than the last one and has to be whole too. So
// after so many steps all of the ink there is new.
const soak = (periods.ink - periods.flow + 1) * PERIOD * pictureHz;

export function fluid(gpu, scene, run, tc, source, image) {
  const clocks = clocksOf(tc);
  const { turned, phases } = clocks;
  const { planes } = source.uniforms;
  const pressure = pressureOf(scene.span);
  let jets = source.jets(1); // those that blow, unless the nozzles are small
  const constants = { ...scene.uniforms(tc), ...source.uniforms, ...jets, ...pressure.uniforms };
  const code =
    flowGLSL(turned) + pressure.glsl + farGLSL + filmGLSL(turned) + source.glsl + walkGLSL + inkGLSL;
  const { sideOf, sheetsOf, pass } = atlas(gpu, scene, clocks, code, constants);

  const [side] = sideOf(1); // the pages of the flow in a row
  const shape = sideOf(planes); // those of the ink, and the rows
  const simRes = run('grid', { scene, side }, flowSize);
  const flowSheet = sheetsOf(1, simRes / side);
  const inkSheet = planes > 1 ? sheetsOf(planes, simRes / side) : flowSheet;

  // Moments are in stretches of time, and each stretch has one wind. A sheet of ink is kept for as
  // many steps as a walk can go back.
  const period = stretchesOf(tc.m);
  const stretch = PERIOD / period; // in seconds
  const momentOf = (step) => (step * period) / (pictureHz * PERIOD); // whole numbers stay whole
  const lasts = Math.floor(reach / momentOf(1));

  const film = phases > 1 ? filmOf(clocks, period, flowSheet) : null;
  const winds = windsOf({ pass, flowSheet, film, stretch });
  const follow = (pixels, present) => run('sheet', { scene, side: shape[0], pixels, present }, inkSize);
  let size = follow(0, 0); // of the ink on show
  const context = { scene, run, pass, inkSheet, winds };
  const ink = turned ? filmed({ ...context, film, shape, pause: momentOf(lasts) }) : flowing(context, size);
  const solve = () => solver({ scene, run, pass, sheetsOf, flowSheet, film, winds, dt: stretch / 4 });
  let march;
  if (image) develop(film, pass, gpu.load(image));
  else march = solve();
  constants.lists = flowSheet();
  const near = pass('nearby(uv)');
  near(constants.lists);

  let quarters = image ? 4 * film.end() : 0; // of the stretches that are solved
  let behind = 0; // so many stretches the solver is behind the pattern
  let steps = image ? long - soak : 0;
  let until = long; // the step at which all is on film
  let laid = 0; // the last step whose ink was kept. That on a film stops there once it is whole
  let due = 0; // and the one up to which it has to be laid anew
  let ready = 0; // toward its next sheet. A film with shorter ticks has fewer of them, which are larger
  const lay = () => ink.keep(momentOf((laid += lasts)), size);
  function step() {
    steps++;
    if (turned && steps > until) return; // all of it is on film
    while (!film?.known() && quarters < 4 * (momentOf(steps) - behind)) march(quarters++);
    if (steps % lasts === 0) lay();
  }
  // From now on others blow. If they make another flow, a film has to be made of it. Some of the ink is laid
  // once more after that, and so the new picture comes up by degrees.
  function blow(next) {
    if (film && steps && next.flow !== jets.flow) {
      film.again(Math.ceil(quarters / 4));
      behind = momentOf(steps) - quarters / 4;
      until = steps + long;
      due = laid + long + soak / 3;
      march ??= solve();
    }
    jets = next;
    Object.assign(constants, jets);
    near(constants.lists);
  }
  let more = 0; // the steps that a page still goes on after a change while it is paused, for its older ink to go
  let dye; // the sheet on show
  let shown = -1; // and its step
  let owed;
  return function advance({ delta, step: way = 0, view: { paused }, nozzle, scale }) {
    const other = nozzle !== constants.nozzle;
    if (other && turned && laid) {
      due = Math.max(due, laid + soak);
      march ??= solve(); // for its programs take a while to build, and the slider can lead to another flow
    }
    if (!paused || turned) more = 0;
    else more = other && laid ? PERIOD * pictureHz : Math.max(0, more - 1);
    constants.nozzle = nozzle;
    const next = source.jets(nozzle);
    if (next !== jets) blow(next);
    // The pattern stands still during a solve. Its flow takes most of the time, and once that is
    // known the ink of the last periods follows at once.
    if (turned && steps < until) owed = film.known() ? until - steps : 20;
    else owed = (owed ?? (paused ? launch : 0)) + (more ? 1 : delta * pictureHz);
    // The ink on show follows the view, but not under the bar of a solve. Nor does ink that flows
    // while the page is paused, for the sheet that it is kept on gains nothing from the zoom.
    const present = size;
    if (turned ? film.known() : !paused) size = follow(scale * Math.max(...scene.span), present);
    const count = Math.round(owed);
    owed -= count;
    for (let i = 0; i < count; i++) step();
    const wet = turned && steps >= until && laid < due;
    ready = wet ? ready + 120 / pictureHz : 0;
    for (; ready >= clocks.divisions; ready -= clocks.divisions) lay();
    // At 120 steps a second every other one is enough while the picture moves.
    const late = steps - shown > (pictureHz > 60 && way > 2 ? 1 : 0);
    // While another flow is solved the last picture of the one before stands.
    const stands = dye && turned && steps < until && shown <= until - long;
    const anew = !stands && (size !== present || other || wet || late);
    if (anew) {
      // Sheets of another age come up at once, so let such a picture take the place of the last by degrees.
      dye = ink.show(momentOf(steps), size, wet ? 0.2 : 1);
      gpu.mipmap(dye);
      shown = steps;
    }
    const solved = turned ? Math.min(1, 1 - (until - steps) / long) : 1;
    return { ...dye.layout, dye, grid: { simRes, dyeRes: dye.width }, solved, anew, wet };
  };
}
