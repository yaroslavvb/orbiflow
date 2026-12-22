import { PERIOD } from '../clock.js';
import { touch } from '../compute.js';
import { clamp, gcd, mod, range } from '../math.js';

// An incompressible fluid on the orbifold. Its source is GLSL with a function
// inject(p,ink), and the uniforms that this function and the display read.
// One of them, planes, is the number of pages of ink in each phase of the
// clock, one for all inks or one each.

// Every phase of the clock and every ink has a page in one atlas, as nearly
// square as they allow. A wall crossing changes the page in the boundary stencil
// exactly as it does in the final picture. The pages that run backwards come
// after those that run forwards, and their offsets begin at `first`.
export const atlas = `
  uniform vec2 side; // the pages in a row and the rows
  uniform float divisions, phases, first;
  uniform int planes;
  vec2 page(float id, vec2 side) { return vec2(mod(id,side.x),floor(id/side.x)); }
  float pageId(vec2 p) { return dot(floor(p*side),vec2(1.,side.x)); }
  // Read the clock (an offset in periods, a direction) and the ink of a page.
  vec2 clockAt(vec2 p) {
    float id = mod(pageId(p),phases), back = step(divisions,id);
    return vec2(mod(id,divisions)/divisions + back*first, 1.-2.*back);
  }
  int inkAt(vec2 p) { return int(pageId(p)/phases); }
  vec2 address(vec2 p, vec2 clock, int ink) {
    float back = step(clock.y,0.), id = wrap((clock.x-back*first)*divisions,divisions);
    return (page(id + back*divisions + phases*float(ink),side) + clamp(p,.001,.999)) / side;
  }`;

// Bake the neighbor lookup of a sheet once. A conformal map needs one unit vector
// and a handedness bit to bring velocity back through an arbitrary word.
const seams = `
  void main() {
    vec2 z = disc(fract(uv*side));
    // The rectangular grid can extend past infinity for cusped pieces.
    // Keep those texels out of every pressure and transport stencil.
    if (curvature < 0. && dot(z,z) > 3.8) { result = vec4(0.); return; }
    Way way = here; float edge; int wall;
    vec2 hit = project(fold(lift(z),way,wall,edge));
    vec4 copy = act(vec4(0.,clockAt(uv),1.),way.word);
    // The derivative of stereographic projection in the x direction.
    vec3 v = local*way.map*world*(vec3(1.,0.,0.)-curvature*z.x*vec3(.5*z,1.)*conformal(z));
    vec2 t = normalize(v.xy-.5*hit*v.z), off = abs(grid(hit)-.5);
    // So is a home that lies off the page or that rounding has lost.
    if (!(max(off.x,off.y) < .5 && dot(t,t) < 2.)) { result = vec4(0.); return; }
    // Which home ink flows into this slot on the far side of the wall?
    int slot = 0;
    for (int i = 0; i < planes; i++) if (colorIndex(copy.x,i)==inkAt(uv)) slot = i;
    result = vec4(address(grid(hit),copy.yz,slot),t*(copy.w<0.?2.:1.));
  }`;

// Local velocity is measured in an orthonormal frame. In conformal
// coordinates its flux carries one factor of the metric scale. The
// pressure Poisson equation therefore uses an ordinary flat stencil.
const stencils = `
  uniform sampler2D velocity, pressure, curl, divergence, prediction, dye, lookup, past;
  uniform vec2 dx, dy, aspect, flowSide;
  uniform float dt, retain, pull;
  // All pigments at a given time share one velocity field.
  vec2 flowUV(vec2 p) {
    if (planes==1) return p;
    return (page(mod(pageId(p),phases),flowSide)+fract(p*side))/flowSide;
  }
  vec2 flow(vec2 p) { return textureLod(velocity,flowUV(p),0.).xy; }
  float scale(vec2 p) { return conformal(disc(fract(p*side))); }
  // A page should do what the next page did one tick of the clock ago. Small
  // differences grow in a fluid, so keep pulling it there.
  vec2 hold(vec2 p) {
    vec2 clock = clockAt(p), next = address(fract(p*side),clock+vec2(clock.y/divisions,0.),0);
    return mix(flow(p),textureLod(past,next,0.).xy,pull);
  }
  vec2 flux(vec2 p) { return scale(p)*flow(p); }
  mat2 slope(vec2 p) { return mat2(flux(p+dx)-flux(p-dx),flux(p+dy)-flux(p-dy)); }
  // How far a wind takes a point in so many seconds, and where it is then by
  // the wind in the middle of its way. A straight step would leave ribs in the
  // ink of a fast stream.
  vec2 drift(sampler2D wind, vec2 p, float seconds) {
    return seconds*textureLod(wind,flowUV(p),0.).xy/(scale(p)*span*side);
  }
  vec2 ride(sampler2D wind, vec2 p, float seconds) { return p+drift(wind,p+.5*drift(wind,p,seconds),seconds); }
  vec4 carry(vec2 p) { return textureLod(dye,ride(velocity,p,-dt),0.); }
  float spin(vec2 p) {
    mat2 d = slope(p);
    return .5*(aspect.x*d[0].y-aspect.y*d[1].x)/(scale(p)*scale(p));
  }
  float spread(vec2 p) {
    mat2 d = slope(p);
    return .5*(aspect.x*d[0].x+aspect.y*d[1].y);
  }
  float curlAt(vec2 p) { return textureLod(curl,p,0.).r; }
  vec2 stir(vec2 p) {
    vec2 g = aspect*vec2(abs(curlAt(p+dx))-abs(curlAt(p-dx)),abs(curlAt(p+dy))-abs(curlAt(p-dy)));
    vec2 tangent = vec2(g.y,-g.x)/max(length(g),1e-6);
    vec2 mean = .25*(flow(p+dx)+flow(p-dx)+flow(p+dy)+flow(p-dy));
    return mix(flow(p),mean,1.-exp(-7.*dt))+1.9*dt*curlAt(p)*tangent;
  }
  float pressureAt(vec2 p) { return textureLod(pressure,p,0.).r; }
  // A sweep of the pressure after Jacobi, and two of them in one pass.
  float relax(vec2 p, float x, float y) {
    vec2 w = aspect*aspect;
    return (dot(w,vec2(x,y))-textureLod(divergence,p,0.).r)/(2.*(w.x+w.y));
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
    vec4 error = textureLod(dye,p,0.)-textureLod(prediction,ride(velocity,p,dt),0.);
    ivec2 n = textureSize(dye,0);
    ivec2 q = clamp(ivec2(floor(ride(velocity,p,-dt)*vec2(n)-.5)),ivec2(0),n-2);
    vec4 a = texelFetch(dye,q,0), b = texelFetch(dye,q+ivec2(1,0),0);
    vec4 c = texelFetch(dye,q+ivec2(0,1),0), e = texelFetch(dye,q+ivec2(1),0);
    return exp(-.27*dt)*clamp(textureLod(prediction,p,0.)+.5*error,
      min(min(a,b),min(c,e)), max(max(a,b),max(c,e)));
  }
  // A fluid that loses its motion and its ink cannot run backwards, but a film
  // of it can. The clocks of two copies that run opposite ways have a constant
  // sum. So what one has to show now, the other showed at some moment before,
  // and its page of the film still has it. Carry the shots before and after that
  // moment to it, for a plain mixture would show each thread of ink twice.
  uniform sampler2D inkBefore, inkAfter, flowBefore, flowAfter, depth;
  uniform vec2 gaps; // from that moment to the two shots, in seconds
  uniform float sum, shown;
  vec4 shot(sampler2D ink, sampler2D wind, vec2 p, float gap) {
    vec2 at = floor(p*side);
    return textureLod(ink,(at+clamp(ride(wind,p,gap)*side-at,.002,.998))/side,0.);
  }
  vec4 filmAt(vec2 p) {
    vec2 clock = clockAt(p);
    p = address(fract(p*side),vec2(clock.x+clock.y*sum,-clock.y),inkAt(p));
    vec4 before = shot(inkBefore,flowBefore,p,gaps.x), after = shot(inkAfter,flowAfter,p,gaps.y);
    return mix(before,after,gaps.x/(gaps.x-gaps.y));
  }
  // At a wall that turns time the two sides agree only twice in a period. So
  // each is exposed twice, with its own ink and with that of the other side,
  // which lies below and fades with the depth. On the wall neither is on top.
  vec4 expose(vec2 p) {
    float deep = textureLod(depth,flowUV(p),0.).r, other = 1.-smoothstep(0.,.95,abs(deep));
    vec4 ink = textureLod(dye,p,0.);
    if (deep > .95) return ink;
    vec4 film = shown*filmAt(p);
    return mix(film+other*ink*(1.-film.a),ink+other*film*(1.-ink.a),clamp(.5+3.*deep,0.,1.));
  }
  // Turn a velocity back to the frame of the texel. Other values are scalars.
  vec4 pack(vec2 v, mat2 back) { return vec4(back*v,0.,0.); }
  vec4 pack(float s, mat2 back) { return vec4(s); }
  vec4 pack(vec4 ink, mat2 back) { return ink; }`;

// Evaluate an expression at the point p that a texel stands for.
const evaluate = (expression) => `
  void main() {
    vec4 warp = texelFetch(lookup,ivec2(gl_FragCoord.xy),0);
    if (dot(warp.zw,warp.zw) < .25) { result = vec4(0.); return; }
    vec2 p = warp.xy, t = normalize(warp.zw);
    float sign = length(warp.zw)>1.5 ? -1. : 1.;
    mat2 back = transpose(mat2(t,vec2(-t.y,t.x)*sign));
    result = pack(${expression},back);
  }`;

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
// repeated for good.
const dt = 1 / 60,
  period = 60 * PERIOD,
  launch = 72,
  solve = 2 * period;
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
  // one as it is, and the picture comes round for good.
  function hold() {
    const next = shot(++taken).flow,
      past = shot(taken - perTick).flow,
      pull = taken <= perTick ? 0 : turned && steps > solve ? 1 : 0.25;
    write(work, 'hold(p)', { velocity, past, pull });
    for (const field of [velocity, next]) write(field, 'flow(p)', { velocity: work });
  }

  function step() {
    steps++;
    const fields = { write, velocity, forced, scalar, ...ink, seconds: steps * dt, dt },
      half = { ...fields, dt: dt / 2 };
    // A narrow stream leaves its nozzle in less than a step. Move the flow
    // in two halves, and the ink once with what they lead to.
    stream(half);
    stream(half);
    const due = shots && newest(steps) > taken;
    if (due) hold();
    run('ink', fields, ({ dye, painted, predicted, seconds, dt }) => {
      write(painted, 'inject(p,true)', { velocity, dye, seconds, dt });
      write(predicted, 'carry(p)', { velocity, dye: painted, dt });
      write(dye, 'correct(p)', { velocity, dye: painted, prediction: predicted, dt });
    });
    if (due && turned) copy(shot(taken).ink, ink.dye);
  }
  function stream(fields) {
    run('force', fields, ({ dye, seconds, dt }) =>
      write(forced, 'inject(p,false).xy', { velocity, dye, seconds, dt }),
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
  // pages, 1 and -1, spread into each other like heat, over most of a cell.
  function depths() {
    const field = sheet(64 * side, side, 1),
      still = { retain: 1, divergence: field() };
    let [depth, next] = [field(), field()];
    write(depth, 'clockAt(p).y');
    for (let left = ((48 * scene.inradius) / width) ** 2; left > 0; left--) {
      write(next, 'sweeps(p)', { ...still, pressure: depth });
      [depth, next] = [next, depth];
    }
    return depth;
  }
  const depth = turned && depths();
  // The moment on film that goes with now. The clocks of two copies fix their sum
  // up to whole ticks, so take the latest that lies between two shots. A hair more
  // keeps rounding from taking the one before.
  function moment() {
    const start = (period * first) / tc.m,
      latest = 2 * steps - period / perPeriod,
      sum = start + tick * Math.floor((latest - start) / tick + 1e-9),
      then = Math.round(sum - steps),
      i = newest(then);
    const [before, after] = [shot(i), shot(i + 1)];
    return {
      sum: mod(sum / period, 1),
      // Until the film is full it would flash. It fades in after that.
      shown: clamp((4 * steps) / period - 4, 0, 1),
      gaps: [i, i + 1].map((n) => (stepOf(n) - then) * dt),
      inkBefore: before.ink,
      flowBefore: before.flow,
      inkAfter: after.ink,
      flowAfter: after.flow,
    };
  }
  // The film never goes back into the fluid. It would be filmed again there, and
  // leave one more stripe in every period.
  function show() {
    const picture = turned ? ink.painted : ink.dye;
    if (turned) write(picture, 'expose(p)', { dye: ink.dye, depth, ...moment() });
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
