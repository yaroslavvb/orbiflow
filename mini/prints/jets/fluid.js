// The fluid of the jets. Its source is GLSL with three functions and the uniforms that they
// read. nearby(p) lists the jets that reach a texel, push(p,v) gives the flow after their
// push, and lay(p,…) the ink that they lay. One uniform, planes, is the number of pages of
// ink for each clock, one for all inks or one each.
import { PERIOD, pictureHz, young } from '../../clock.js';
import { clamp, mod, range } from '../../math.js';
import { atlas, most, touch } from './atlas.js';
import { coarse, farGLSL } from './far.js';
import { filmGLSL, filmOf, periods, stretchesOf } from './film.js';
import { flowGLSL } from './flow.js';
import { filmed, flowing, inkGLSL, reach, winds } from './ink.js';

// The flow keeps one grid. Its texel is what makes the fluid thick, and a small cell looks best
// in a thick one, on the hyperbolic plane only with a clock. A page has a whole number of texels.
function flowSize({ scene: { kind, cost }, side }) {
  const texels = {
    H: side > 1 && cost < 2.06 ? 113 : 160,
    E: touch ? 224 : 320,
    S: cost > 1.94 ? 96 : 160,
  }[kind];
  return side * Math.floor(Math.min(texels, 480 / side));
}
// The sheet of ink follows the view, with a texel to a pixel up to a limit. It
// gives way to a coarser one only when that is enough by a margin. A page has an even number
// of texels, for a shader takes its slopes from two by two of them.
function inkSize({ side, pixels, present }) {
  const least = side > 1 ? 1024 : 640;
  const fit = (texels) =>
    [640, 800, 1024, 1280, 1600, 2048].find((size) => size >= clamp(texels, least, most));
  const size = clamp(present, fit(side * pixels), fit(1.25 * side * pixels));
  return size - (size % (2 * side));
}

// The steps that a paused launch runs on for, and those of the solve with which a view begins
// where time turns round.
const launch = 1.2 * pictureHz;
const solve = periods.ink * PERIOD * pictureHz;

export function fluid(gpu, scene, run, tc, source) {
  const width = (scene.span[0] + scene.span[1]) / 2;
  const aspect = scene.span.map((w) => width / w);
  const constants = { ...scene.uniforms(tc), ...source.uniforms };
  const code = flowGLSL(aspect) + farGLSL + filmGLSL + source.glsl + inkGLSL;
  const sheets = atlas(gpu, scene, tc, code, constants);
  const { turned, phases, planes, sideOf, pages, write } = sheets;

  const [side] = sideOf(1);
  const shape = sideOf(planes);
  const simRes = run('grid', { scene, side }, flowSize);
  const flowPages = pages(1, simRes / side);
  const inkPages = planes > 1 ? pages(planes, simRes / side) : flowPages;
  const flowField = (format) => sheets.sheet(flowPages, simRes, { format });
  const sheet = (size, options) => sheets.sheet(inkPages, size, options);
  const nearest = flowField();
  write(nearest, 'nearby(uv)');
  let velocity = flowField();
  let spare = flowField();

  // Moments are in stretches of time, and each stretch has one wind. The flow goes on by a
  // quarter of one, for a narrow stream leaves its nozzle in less than a 60th of a second.
  const period = tc.m * stretchesOf(tc.m);
  const stretch = PERIOD / period;
  const film = phases > 1 && filmOf(sheets, tc.m, flowField);
  // The far part of the pressure and what it is made from.
  const farPages = pages(1, ...coarse(scene.span));
  const [surplus, far] = range(2).map(() =>
    sheets.sheet(farPages, farPages.lookup.width, { format: 'RG16F' }),
  );
  function press({ write, velocity, spare, surplus, far }) {
    write(spare, 'press(p)', { velocity });
    write(velocity, 'freed(p)', { velocity: spare });
    write(surplus, 'surplusOf(p)', { velocity });
    write(far, 'farOf(p)', { surplus });
  }
  let quarters = 0;
  function march() {
    const now = Math.floor(quarters / 4);
    const part = quarters++ % 4;
    const seconds = young((quarters * stretch) / 4);
    const fields = { scene, write, velocity, spare, nearest, far, seconds, dt: stretch / 4 };
    run('blow', { ...fields, film: turned && film.mirrorOf(now) }, ({ write, spare, film, ...inputs }) => {
      const wind = film ? 'both' : 'flow';
      const middle = `p-drift(${wind}(p),p,.5*dt)`;
      const next = `push(p,moved(p,${middle},${wind}(${middle}))+fall(p))`;
      write(spare, `vec3(${next},pressure(p))`, { ...inputs, ...film });
    });
    [velocity, spare] = [spare, velocity];
    run('pressure', { scene, write, velocity, spare, surplus, far }, press);
    // The wind of a stretch is the flow in its middle, and until then the last one there is.
    if (film && part === 1) [velocity, spare] = film.take(now, velocity, spare);
    if (!turned && part < 2) blow(now, 'flow(p)', { velocity });
  }

  // The winds of the stretches about now. That of a flow on film is made when it is needed,
  // and while the film still changes, again each time.
  const ring = range(turned ? 2 * reach + 1 : reach + 1).map(() => flowField('RG16F'));
  const holds = [];
  function blow(i, expression, inputs) {
    write(ring[mod(i, ring.length)], expression, inputs);
    holds[mod(i, ring.length)] = i;
  }
  const play = (i) => blow(i, turned ? 'blown(p)+caught(p)' : 'blown(p)', film.windOf(i));
  // What the walks of a moment need: the winds about it, and the seconds to go in each, back
  // to the moment of one sheet of ink and ahead to that of another.
  function around(now, from, to = now) {
    const here = Math.ceil(now) - 1; // the stretch that has just begun is not known yet
    const within = (a, b, i) => stretch * Math.max(0, Math.min(b, i + 1) - Math.max(a, i));
    const ways = range(reach + 1);
    const past = ways.map((n) => within(from, now, here - n));
    const future = ways.map((n) => within(now, to, here + n));
    if (turned && !film.known()) holds.length = 0;
    const inputs = { nearest, seconds: young(now * stretch), past, future };
    ring.forEach((_, n) => {
      const i = here + n - reach;
      const slot = mod(i, ring.length);
      if ((past[reach - n] || future[n - reach]) && holds[slot] !== i) play(i);
      inputs[winds[n]] = ring[slot];
    });
    return inputs;
  }

  // A step takes so much of a stretch.
  const beat = period / (pictureHz * PERIOD);
  const ink = (turned ? filmed : flowing)({ scene, run, write, sheet, around, film, period, shape, beat });
  let steps = 0;
  const now = () => (steps * period) / (pictureHz * PERIOD); // whole numbers stay whole
  function step() {
    steps++;
    while (!(film && film.known()) && quarters < 4 * now()) march();
    ink.step(now());
  }
  // All textures of a new sheet of ink at once would take longer than there is time for a
  // picture, and a pinch would stumble. So every picture makes one. Tell when the sheet is there.
  let size = 0;
  let renewal;
  function follow(pixels) {
    if (!renewal) {
      const present = size;
      size = run('sheet', { scene, side: shape[0], pixels, present }, inkSize);
      if (size === present) return false;
      renewal = ink.renew(size);
    }
    const { done } = renewal.next();
    if (done) renewal = null;
    return done;
  }
  let shown; // the step of the last picture
  let picture;
  function show() {
    picture = ink.show(now());
    gpu.mipmap(picture);
    shown = steps;
  }

  // Take the first step at once, or two at 120 a second. A shader that does not compile then
  // leaves the last view alone, and none has to compile in the middle of a motion. A solve
  // builds two more, under its bar.
  while (!follow(0));
  if (film) play(0);
  while (quarters < 2) step();
  show();
  let owed;
  return {
    advance({ delta, step: way = 0, view: { paused }, scale }) {
      // The pattern stands still during a solve. A paused launch runs on for a while, or a single
      // injection on a cold grid would freeze a few isolated dots.
      const solving = turned && steps < solve;
      const filling = solving && film.known();
      owed = solving ? solve - steps : (owed ?? (paused ? launch : 0)) + delta * pictureHz;
      // The sheet that flowing ink is kept on gains nothing from the zoom while the fluid stands
      // still. A solve, or a page that is a second behind, gets no new one and more steps to a picture.
      const rough = solving || owed > launch;
      const fresh = !rough && (turned || !paused || owed > 1) && follow(scale * Math.max(...scene.span));
      // At the usual rate every picture gets a step.
      const pace = filling ? 120 : solving ? 20 : rough ? 8 : 4;
      const count = Math.min(pace, Math.round(owed));
      const solved = solving ? steps / solve : 1;
      owed -= count;
      for (let i = 0; i < count; i++) step();
      // At 120 steps a second every other one is enough while the picture moves. Once the flow is
      // known a solve only fills the film of the ink, in steps of seconds. The last picture stays
      // for that, and the pattern goes on from the same moment of its period.
      if (!filling && (fresh || steps - shown > (pictureHz > 60 && way > 2 ? 1 : 0))) show();
      return { ...picture.layout, dye: picture, grid: { simRes, dyeRes: picture.width }, solved };
    },
  };
}
