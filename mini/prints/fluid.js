import { PERIOD } from '../clock.js';
import { touch } from '../compute.js';
import { clamp, gcd, mod, range } from '../math.js';
import { atlas, evaluate, seams, stencils } from './stencils.js';

// An incompressible fluid on the orbifold. Its source is GLSL with a function
// inject(p,value,ink), and the uniforms that this function and the display read.
// One of them, planes, is the number of pages of ink in each phase of the
// clock, one for all inks or one each.

// The flow keeps one grid. A small cell looks best on a coarse one, on the
// hyperbolic plane only with a clock. A page has a whole number of texels.
function flowSize({ scene: { kind, cost }, side }) {
  const texels = {
    H: side > 1 && cost < 2.06 ? 113 : 160,
    E: touch ? 224 : 320,
    S: cost > 1.94 ? 96 : 160,
  }[kind];
  return side * Math.floor(Math.min(texels, 480 / side));
}

// The sheet of ink follows the view, with a texel to a pixel up to a limit. It
// gives way to a coarser one only when that is enough by a margin.
const most = touch ? 1280 : 2048;
function inkSize({ side, pixels, present }) {
  const least = side > 1 ? 1024 : 640;
  const fit = (texels) =>
    [640, 800, 1024, 1280, 1600, 2048].find((size) => size >= clamp(texels, least, most));
  const size = clamp(present, fit(side * pixels), fit(1.25 * side * pixels));
  return size - (size % side);
}

// A step in seconds, and three times in steps: the period of the clock, how
// long a paused launch runs on, and how long a flow settles before its film is
// repeated for good. After two periods the first turn of the film would show, so
// let a solve go on past it.
const dt = 1 / 60,
  period = 60 * PERIOD,
  launch = 72,
  solve = 2.2 * period;
export function fluid(gpu, scene, run, tc, source) {
  const { planes } = source.uniforms;
  // A page for each clock that a copy can have. The offsets of the copies that
  // run forwards are whole ticks, and those of the others whole ticks from the
  // first of them.
  const turned = tc.rev.includes(1),
    first = tc.time[tc.rev.indexOf(1)] ?? 0,
    divisions = tc.m / tc.time.reduce((n, t, i) => gcd(n, t - tc.rev[i] * first), tc.m),
    phases = turned ? 2 * divisions : divisions;
  const side = Math.ceil(Math.sqrt(phases)),
    inkSide = Math.ceil(Math.sqrt(phases * planes)),
    inkRows = Math.ceil((phases * planes) / inkSide);
  const simRes = run('grid', { scene, side }, flowSize),
    width = (scene.span[0] + scene.span[1]) / 2;
  const constants = {
    ...scene.uniforms(tc),
    ...source.uniforms,
    flowSide: [side, Math.ceil(phases / side)],
    aspect: scene.span.map((w) => width / w),
  };
  const code = scene.glsl + atlas;
  const bake = gpu.pass(code + seams, constants);
  // The fields of one atlas share its layout and its neighbor lookup. An
  // address rounded to half floats would act like a steady current.
  function sheet(size, side, planes, format) {
    const rows = Math.ceil((phases * planes) / side),
      height = (size / side) * rows,
      lookup = gpu.field(size, height, { format: 'RGBA32F' }),
      steps = { dx: [1 / size, 0], dy: [0, 1 / height] },
      layout = { ...steps, side: [side, rows], planes, divisions, phases, first: first / tc.m, lookup };
    bake(lookup, layout);
    return (mipmaps) => ({ ...gpu.field(size, height, { format, mipmaps }), layout });
  }
  // Fill a field with an expression of p. Each expression compiles once.
  const passes = {};
  function write(target, expression, inputs) {
    passes[expression] ??= gpu.pass(code + stencils + source.glsl + evaluate(expression), constants);
    passes[expression](target, { ...inputs, ...target.layout });
  }

  const flowField = sheet(simRes, side, 1, 'RG16F');
  const velocity = flowField(),
    scalar = flowField(),
    forced = flowField();
  let pressure = flowField(),
    work = flowField();
  // Ink that is carried in no time is a copy, and needs no shader of its own.
  const copy = (target, dye) => write(target, 'carry(p)', { velocity, dye, dt: 0 });
  // A new sheet of ink takes over what the last one holds. Only the field that is
  // shown needs mip levels.
  let ink;
  function follow(pixels) {
    const old = ink,
      present = old?.dye.size ?? 0,
      size = run('sheet', { scene, side: inkSide, pixels, present }, inkSize);
    if (size === present) return;
    const inkField = sheet(size, inkSide, planes);
    ink = { dye: inkField(!turned), painted: inkField(turned), predicted: inkField() };
    if (!old) return;
    copy(ink.dye, old.dye);
    for (const field of [old.dye.layout.lookup, ...Object.values(old)]) field.release();
  }

  let steps = 0,
    taken = -1;
  // With a symmetry in time keep the last tick of the clock on film. A whole
  // number of shots fills it, to bring each back on time. Where time turns round
  // they have the ink too, in at most 40 million texels, or 12 on a touch screen,
  // and two more enclose the moment that is shown.
  const tick = period / divisions,
    perTick = phases > 1 ? Math.round(tick / (turned ? 10 : 6)) : 0,
    perPeriod = perTick * divisions,
    shots = turned ? perTick + 2 : perTick,
    texels = Math.min(most, Math.sqrt(((touch ? 12e6 : 40e6) / shots) * (inkSide / inkRows))),
    reel = turned && sheet(inkSide * Math.floor(texels / inkSide), inkSide, planes, 'SRGB8_ALPHA8'),
    film = range(shots).map(() => ({ flow: flowField(), ink: turned && reel() })),
    shot = (i) => film[mod(i, shots)];
  // The newest shot at a step, and the step of a shot.
  const newest = (step) => Math.floor((step * perPeriod) / period),
    stepOf = (i) => Math.ceil((i * period) / perPeriod);
  // At each shot pull the flow toward that of a tick ago. After a solve take that
  // one as it is, and the picture comes round for good. First the flow has to
  // forget its start from rest, or it would halt at that moment of every period.
  function hold() {
    const next = shot(++taken).flow,
      past = shot(taken - perTick).flow,
      pull = taken <= (turned ? 1.5 : 1) * perTick ? 0 : turned && steps > solve ? 1 : 0.25;
    write(work, 'hold(p)', { velocity, past, pull });
    for (const field of [velocity, next]) write(field, 'flow(p)', { velocity: work });
  }

  function step() {
    steps++;
    const fields = { write, velocity, forced, scalar, ...ink, seconds: steps * dt, dt },
      half = { ...fields, dt: dt / 2, film: mirrored && { ...moment(), depth } };
    // A narrow stream leaves its nozzle in less than a step. Move the flow
    // in two halves, and the ink once with what they lead to.
    stream(half);
    stream(half);
    const due = shots && newest(steps) > taken;
    if (due) hold();
    run('ink', fields, ({ dye, painted, predicted, seconds, dt }) => {
      write(painted, 'inject(p,textureLod(dye,p,0.),true)', { velocity, dye, seconds, dt });
      write(predicted, 'carry(p)', { velocity, dye: painted, dt });
      write(dye, 'correct(p)', { velocity, dye: painted, prediction: predicted, dt });
    });
    if (due && turned) copy(shot(taken).ink, ink.dye);
  }
  function stream(fields) {
    const push = 'inject(p,vec4(flow(p),0.,0.),false).xy';
    run('force', fields, ({ film, seconds, dt }) =>
      write(forced, film ? push + '+behind(p)' : push, { ...film, velocity, seconds, dt }),
    );
    run('stir', fields, ({ dt }) => {
      write(scalar, 'sign*spin(p)', { velocity: forced });
      write(velocity, 'stir(p)', { velocity: forced, curl: scalar, dt });
    });
    [pressure, work] = run('pressure', { ...fields, pressure, scratch: work, iterations: 9 }, project);
    run('advect', { ...fields, flow: work }, ({ flow, dt }) =>
      write(velocity, 'exp(-.846*dt)*flow(p-drift(velocity,p,dt))', { velocity: flow, dt }),
    );
  }
  function project({ pressure, scratch, iterations }) {
    write(scalar, 'spread(p)', { velocity });
    for (let left = iterations; left > 0; left -= 2) {
      const retain = left === iterations ? 0.8 : 1;
      write(scratch, left > 1 ? 'sweeps(p)' : 'sweep(p)', { pressure, divergence: scalar, retain });
      [pressure, scratch] = [scratch, pressure];
    }
    write(scratch, 'subtractGradient(p)', { velocity, pressure });
    return [pressure, scratch];
  }

  // How deep a place lies among copies that run one way. The directions of the
  // pages, 1 and -1, spread into each other like heat, over most of a cell. The
  // center of some cells is very near a wall, so ask the second one as well.
  function depths() {
    const [one, two = one] = scene.walls.map((w) => w.distance).sort((a, b) => a - b),
      reach = 48 * Math.max(one, two / 2),
      field = sheet(64 * side, side, 1),
      still = { retain: 1, divergence: field() };
    let [depth, next] = [field(), field()];
    write(depth, 'clockAt(p).y');
    for (let left = (reach / width) ** 2; left > 0; left--) {
      write(next, 'sweeps(p)', { ...still, pressure: depth });
      [depth, next] = [next, depth];
    }
    return depth;
  }
  const depth = turned && depths(),
    nozzles = turned && flowField(),
    mirrored = turned && scene.walls.every(({ what }, i) => what.type === 'mirror' || !tc.walls[i].reverse);
  // The moment on film that goes with now, which can lie between two steps. The
  // clocks of two copies fix their sum up to whole ticks, so take the latest that
  // lies between two shots. A hair more keeps rounding from taking the one before.
  function moment() {
    const start = (period * first) / tc.m,
      latest = 2 * steps - period / perPeriod,
      sum = start + tick * Math.floor((latest - start) / tick + 1e-9),
      then = sum - steps,
      i = newest(Math.floor(then + 1e-6));
    const [before, after] = [shot(i), shot(i + 1)],
      gaps = [i, i + 1].map((n) => (stepOf(n) - then) * dt);
    return {
      seconds: then * dt,
      sum: mod(sum / period, 1),
      // Until the film is full it would flash. It fades in after that.
      shown: clamp((4 * steps) / period - 4, 0, 1),
      gaps,
      share: gaps[0] / (gaps[0] - gaps[1]),
      inkBefore: before.ink,
      flowBefore: before.flow,
      inkAfter: after.ink,
      flowAfter: after.flow,
    };
  }
  // The ink of the film never goes back into the fluid. It would be filmed again
  // there, and leave one more stripe in every period.
  function show() {
    const picture = turned ? ink.painted : ink.dye;
    if (turned) {
      const film = moment();
      write(nozzles, 'inject(p,vec4(0.),true).a', { ...film, dt: 3 * dt });
      write(picture, 'expose(p)', { ...film, dye: ink.dye, depth, nozzles });
    }
    gpu.filter(picture);
    return picture;
  }

  // Take the first step at once. A shader that does not compile then leaves
  // the last view alone, and none has to compile in the middle of a motion.
  follow(0);
  step();
  let picture = show(),
    owed;
  return {
    advance({ delta, view: { paused }, scale }) {
      // Run on after a paused launch. A single injection on a cold grid would
      // freeze a few isolated dots.
      owed = (owed ?? (turned ? solve : paused ? launch : 0)) + delta / dt;
      // A sheet gains nothing from the zoom while the fluid stands still. Most of
      // a solve runs on the smallest one, with more steps to a picture.
      const rough = owed > launch;
      if (!rough && (!paused || owed > 1)) follow(scale * Math.max(...scene.span));
      // At 60 pictures a second every one gets a step.
      const count = Math.min(rough ? 8 : 4, Math.round(owed)),
        solved = turned && count > 2 ? 1 - owed / solve : 1;
      owed -= count;
      for (let i = 0; i < count; i++) step();
      if (count || picture.size !== ink.dye.size) picture = show();
      const grid = { simRes, dyeRes: picture.size };
      return { ...source.uniforms, ...picture.layout, dye: picture, grid, solved };
    },
  };
}
