// An incompressible fluid on the orbifold. Its source is GLSL with two functions and
// the uniforms that they read. push(p,v) gives the flow after the push of the jets,
// and lay(p,ink) the ink after what they lay. One uniform, planes, is the number of
// pages of ink for each clock, one for all inks or one each.
import { young } from '../../clock.js';
import { clamp } from '../../math.js';
import { atlas, most, touch } from './atlas.js';
import { dt, filmGLSL, filmOf, solve } from './film.js';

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
function inkSize({ side, pixels, present }) {
  const least = side > 1 ? 1024 : 640;
  const fit = (texels) =>
    [640, 800, 1024, 1280, 1600, 2048].find((size) => size >= clamp(texels, least, most));
  const size = clamp(present, fit(side * pixels), fit(1.25 * side * pixels));
  return size - (size % side);
}

// Local velocity is measured in an orthonormal frame. In conformal
// coordinates its flux carries one factor of the metric scale. The
// pressure Poisson equation therefore uses an ordinary flat stencil.
const fluidGLSL = `
  uniform sampler2D velocity, pressure, curl, divergence, prediction, dye;
  uniform vec2 aspect;
  uniform float dt, seconds, retain; // a step, the time, the part of the old pressure kept
  // The look of the fluid, by the second: what the flow loses, how much it is
  // smoothed and swirled, and what the ink loses.
  const float DRAG = .846, SMOOTH = 7., SWIRL = 1.9, FADE = .27;
  vec2 flow(vec2 p) { return read(velocity,flowUV(p)).xy; }
  float scale(vec2 p) { return conformal(fromPage(fract(p*side))); }
  vec2 flux(vec2 p) { return scale(p)*flow(p); }
  mat2 slope(vec2 p) { return mat2(flux(p+dx)-flux(p-dx),flux(p+dy)-flux(p-dy)); }
  // How far a wind takes a point in so many seconds, and where it is then by
  // the wind in the middle of its way. A straight step would leave ribs in the
  // ink of a fast stream.
  vec2 drift(sampler2D wind, vec2 p, float seconds) {
    return seconds*read(wind,flowUV(p)).xy/(scale(p)*span*side);
  }
  vec2 ride(vec2 p, float seconds) { return p+drift(velocity,p+.5*drift(velocity,p,seconds),seconds); }
  vec4 carry(vec2 p) { return read(dye,ride(p,-dt)); }
  float curlOf(vec2 p) {
    mat2 d = slope(p);
    return .5*(aspect.x*d[0].y-aspect.y*d[1].x)/(scale(p)*scale(p));
  }
  float divergenceOf(vec2 p) {
    mat2 d = slope(p);
    return .5*(aspect.x*d[0].x+aspect.y*d[1].y);
  }
  float curlAt(vec2 p) { return read(curl,p).r; }
  vec2 stir(vec2 p) {
    vec2 g = aspect*vec2(abs(curlAt(p+dx))-abs(curlAt(p-dx)),abs(curlAt(p+dy))-abs(curlAt(p-dy)));
    vec2 tangent = vec2(g.y,-g.x)/max(length(g),1e-6);
    vec2 mean = .25*(flow(p+dx)+flow(p-dx)+flow(p+dy)+flow(p-dy));
    return mix(flow(p),mean,1.-exp(-SMOOTH*dt))+SWIRL*dt*curlAt(p)*tangent;
  }
  float pressureAt(vec2 p) { return read(pressure,p).r; }
  // A sweep of the pressure after Jacobi, and two of them in one pass.
  float relax(vec2 p, float x, float y) {
    vec2 w = aspect*aspect;
    return (dot(w,vec2(x,y))-read(divergence,p).r)/(2.*(w.x+w.y));
  }
  float sweep(vec2 p) {
    vec2 sums = vec2(pressureAt(p+dx)+pressureAt(p-dx),pressureAt(p+dy)+pressureAt(p-dy));
    return relax(p,retain*sums.x,retain*sums.y);
  }
  float sweeps(vec2 p) { return relax(p,sweep(p+dx)+sweep(p-dx),sweep(p+dy)+sweep(p-dy)); }
  vec2 subtractGradient(vec2 p) {
    vec2 gradient = .5*aspect*vec2(pressureAt(p+dx)-pressureAt(p-dx),pressureAt(p+dy)-pressureAt(p-dy));
    return flow(p)-gradient/scale(p);
  }
  // Bounded MacCormack transport. Reversing the prediction estimates
  // diffusion. Limit the correction to the original interpolation square.
  vec4 correct(vec2 p) {
    vec4 error = read(dye,p)-read(prediction,ride(p,dt));
    ivec2 n = textureSize(dye,0);
    ivec2 q = clamp(ivec2(floor(ride(p,-dt)*vec2(n)-.5)),ivec2(0),n-2);
    vec4 a = texelFetch(dye,q,0), b = texelFetch(dye,q+ivec2(1,0),0);
    vec4 c = texelFetch(dye,q+ivec2(0,1),0), e = texelFetch(dye,q+ivec2(1),0);
    return exp(-FADE*dt)*clamp(read(prediction,p)+.5*error,
      min(min(a,b),min(c,e)), max(max(a,b),max(c,e)));
  }`;

const parts = Math.round(120 * dt); // the flow moves on by a 120th of a second at a time
const launch = 1.2 / dt; // the steps that a paused launch runs on for

export function fluid(gpu, scene, run, tc, source) {
  const width = (scene.span[0] + scene.span[1]) / 2;
  const constants = { ...scene.uniforms(tc), ...source.uniforms, aspect: scene.span.map((w) => width / w) };
  const sheets = atlas(gpu, scene, tc, fluidGLSL + filmGLSL + source.glsl, constants);
  const { turned, phases, planes, sideOf, sheet, write } = sheets;
  const [flowSide] = sideOf(1);
  const [inkSide] = sideOf(planes);

  const simRes = run('grid', { scene, side: flowSide }, flowSize);
  const flowField = sheet(simRes, 1, 'RG16F');
  const velocity = flowField();
  const scalar = flowField();
  const forced = flowField();
  let pressure = flowField();
  let work = flowField();
  const film = phases > 1 && filmOf(scene, tc, sheets, flowField);

  // Ink that is carried in no time is a copy, and needs no shader of its own.
  const copy = (target, dye) => write(target, 'carry(p)', { velocity, dye, dt: 0 });
  // A new sheet of ink takes over what the last one holds. Only the field that is shown
  // needs mip levels. All four textures at once would take longer than there is time for a
  // picture, and a pinch would stumble. So every picture makes one.
  let ink, renewal;
  function* renew(size) {
    const inkField = sheet(size, planes);
    yield;
    const next = { dye: inkField(!turned) };
    yield;
    next.painted = inkField(turned);
    yield;
    next.predicted = inkField();
    if (ink) copy(next.dye, ink.dye);
    for (const field of ink ? [ink.dye.layout.lookup, ...Object.values(ink)] : []) field.release();
    ink = next;
  }
  function follow(pixels) {
    if (!renewal) {
      const present = ink?.dye.width ?? 0;
      const size = run('sheet', { scene, side: inkSide, pixels, present }, inkSize);
      if (size === present) return;
      renewal = renew(size);
    }
    if (renewal.next().done) renewal = null;
  }

  // A stage gets the surface, the fields and write() to fill them, and leaves its work
  // where the next one looks: force in forced, stir and advect in velocity, ink in dye.
  // The pressure gives back the two fields that it got, the new pressure and the flow
  // without its divergence, and may use forced and scalar.
  let steps = 0;
  let inked = 0; // the last step that moved the ink
  function step(hasty) {
    steps++;
    const seconds = young(steps * dt);
    const fields = { scene, write, velocity, forced, scalar, ...ink, seconds, dt };
    const part = { ...fields, dt: dt / parts, film: turned && film.behind(steps) };
    // A narrow stream leaves its nozzle in less than a 60th of a second. Move the flow
    // in two halves then, and the ink once with what they lead to.
    for (let i = 0; i < parts; i++) stream(part);
    // Ink that takes a step of a 120th of a second can wait for the next one.
    if (hasty && parts === 1 && steps - inked < 2) return;
    const since = { ...fields, dt: dt * Math.min(2, steps - inked) };
    inked = steps;
    const filmed = film && film.shoot(steps, velocity, work);
    run('ink', since, ({ dye, painted, predicted, seconds, dt }) => {
      write(painted, 'lay(p,read(dye,p))', { velocity, dye, seconds, dt });
      write(predicted, 'carry(p)', { velocity, dye: painted, dt });
      write(dye, 'correct(p)', { velocity, dye: painted, prediction: predicted, dt });
    });
    if (filmed) copy(filmed, ink.dye);
    return true;
  }
  function stream(fields) {
    run('force', fields, ({ film, seconds, dt }) => {
      const push = 'push(p,flow(p))';
      write(forced, film ? push + '+behind(p)' : push, { ...film, velocity, seconds, dt });
    });
    run('stir', fields, ({ dt }) => {
      write(scalar, 'sign*curlOf(p)', { velocity: forced });
      write(velocity, 'stir(p)', { velocity: forced, curl: scalar, dt });
    });
    [pressure, work] = run('pressure', { ...fields, pressure, scratch: work, iterations: 9 }, project);
    run('advect', { ...fields, flow: work }, ({ flow, dt }) =>
      write(velocity, 'exp(-DRAG*dt)*flow(p-drift(velocity,p,dt))', { velocity: flow, dt }),
    );
  }
  function project({ pressure, scratch, iterations }) {
    write(scalar, 'divergenceOf(p)', { velocity });
    for (let left = iterations; left > 0; left -= 2) {
      const retain = left === iterations ? 0.8 : 1;
      write(scratch, left > 1 ? 'sweeps(p)' : 'sweep(p)', { pressure, divergence: scalar, retain });
      [pressure, scratch] = [scratch, pressure];
    }
    write(scratch, 'subtractGradient(p)', { velocity, pressure });
    return [pressure, scratch];
  }
  // Where time turns round the picture is an exposure of the ink and its film, in
  // a field that the next step paints over.
  function show() {
    const picture = turned ? ink.painted : ink.dye;
    if (turned) film.expose(steps, picture, ink.dye);
    gpu.mipmap(picture);
    return picture;
  }

  // Take the first step at once. A shader that does not compile then leaves
  // the last view alone, and none has to compile in the middle of a motion.
  do follow(0);
  while (renewal);
  step();
  let picture = show();
  let owed;
  return {
    advance({ delta, step: way = 0, view: { paused }, scale }) {
      // Run on after a paused launch. A single injection on a cold grid would
      // freeze a few isolated dots.
      owed = (owed ?? (turned ? solve : paused ? launch : 0)) + delta / dt;
      // A sheet gains nothing from the zoom while the fluid stands still. Most of
      // a solve runs on the smallest one, with more steps to a picture.
      const rough = owed > launch;
      if (!rough && (!paused || owed > 1)) follow(scale * Math.max(...scene.span));
      // At the usual rate every picture gets a step.
      const count = Math.min(rough ? 8 : 4, Math.round(owed));
      const solved = turned && count > 2 ? 1 - owed / solve : 1;
      owed -= count;
      let fresh = false;
      for (let i = 0; i < count; i++) fresh = step(way > 2) || fresh;
      if (fresh || picture.width !== ink.dye.width) picture = show();
      const grid = { simRes, dyeRes: picture.width };
      return { ...picture.layout, dye: picture, grid, solved };
    },
  };
}
