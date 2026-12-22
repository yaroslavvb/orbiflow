import { PERIOD } from '../clock.js';
import { touch } from '../compute.js';
import { clamp, range } from '../math.js';

// An incompressible fluid on the orbifold. Its source is GLSL with a function
// inject(p,ink), and the uniforms that this function and the display read.
// One of them, planes, is the number of pages of ink in each phase of the
// clock, one for all inks or one each.

// Every phase of the clock and every ink has a page in one square atlas.
// A wall crossing changes the page in the boundary stencil exactly as it
// does in the final picture.
export const atlas = `
  uniform float side, divisions, phases;
  uniform int planes;
  vec2 page(float id, float width) { return vec2(mod(id,width),floor(id/width)); }
  float pageId(vec2 p) { return dot(floor(p*side),vec2(1.,side)); }
  // Read the clock (an offset in periods, a direction) and the ink of a page.
  vec2 clockAt(vec2 p) {
    float id = mod(pageId(p),phases);
    return vec2(mod(id,divisions)/divisions, id<divisions ? 1. : -1.);
  }
  int inkAt(vec2 p) { return int(pageId(p)/phases); }
  vec2 address(vec2 p, vec2 clock, int ink) {
    float id = mod(round(clock.x*divisions),divisions) + (clock.y < 0. ? divisions : 0.);
    return (page(id + phases*float(ink),side) + clamp(p,.001,.999)) / side;
  }`;

// Bake the neighbor lookup of a sheet once. A conformal map needs one unit vector
// and a handedness bit to bring velocity back through an arbitrary word.
const seams = `
  void main() {
    vec2 z = disc(fract(uv*side));
    // The rectangular grid can extend past infinity for cusped pieces.
    // Keep those texels out of every pressure and transport stencil.
    if (curvature < 0. && dot(z,z) > 3.8) { result = vec4(0.); return; }
    vec4 copy = vec4(0.,clockAt(uv),1.);
    mat3 M; float edge; int wall;
    vec2 hit = project(fold(lift(z),copy,wall,edge,M));
    // The derivative of stereographic projection in the x direction.
    vec3 v = local*M*world*(vec3(1.,0.,0.)-curvature*z.x*vec3(.5*z,1.)*conformal(z));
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
  uniform vec2 dx, dy, aspect;
  uniform float dt, retain, flowSide, pull;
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
  vec2 drift(vec2 p) { return dt*flow(p)/(scale(p)*span*side); }
  // Where a point goes in a step, by the flow in the middle of its way. A
  // straight step would leave ribs in the ink of a fast stream.
  vec2 ride(vec2 p, float way) { return p+way*drift(p+.5*way*drift(p)); }
  vec4 carry(vec2 p) { return textureLod(dye,ride(p,-1.),0.); }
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
    vec4 error = textureLod(dye,p,0.)-textureLod(prediction,ride(p,1.),0.);
    ivec2 n = textureSize(dye,0);
    ivec2 q = clamp(ivec2(floor(ride(p,-1.)*vec2(n)-.5)),ivec2(0),n-2);
    vec4 a = texelFetch(dye,q,0), b = texelFetch(dye,q+ivec2(1,0),0);
    vec4 c = texelFetch(dye,q+ivec2(0,1),0), e = texelFetch(dye,q+ivec2(1),0);
    return exp(-.27*dt)*clamp(textureLod(prediction,p,0.)+.5*error,
      min(min(a,b),min(c,e)), max(max(a,b),max(c,e)));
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
function inkSize({ side, pixels, present }) {
  const least = side > 1 ? 1024 : 640,
    most = touch ? 1280 : 2048;
  const fit = (texels) =>
    [640, 800, 1024, 1280, 1600, 2048].find((size) => size >= clamp(texels, least, most));
  const size = clamp(present, fit(side * pixels), fit(1.25 * side * pixels));
  return size - (size % side);
}

const dt = 1 / 60;
export function fluid(gpu, scene, run, tc, source) {
  const { planes } = source.uniforms;
  const divisions = tc.time.some(Boolean) ? tc.m : 1,
    phases = divisions * (tc.rev.some(Boolean) ? 2 : 1);
  const side = Math.ceil(Math.sqrt(phases)),
    inkSide = Math.ceil(Math.sqrt(phases * planes));
  const simRes = run('grid', { scene, side }, flowSize),
    width = (scene.span[0] + scene.span[1]) / 2;
  const constants = {
    ...scene.uniforms(tc),
    ...source.uniforms,
    flowSide: side,
    dx: [1 / simRes, 0],
    dy: [0, 1 / simRes],
    aspect: scene.span.map((w) => width / w),
  };
  const code = scene.glsl + atlas;
  const bake = gpu.pass(code + seams, constants);
  // The fields of one atlas share its layout and its neighbor lookup.
  function sheet(size, side, planes) {
    const layout = { side, planes, divisions, phases, lookup: gpu.field(size, { lookup: true }) };
    bake(layout.lookup, layout);
    return (options) => ({ ...gpu.field(size, options), layout });
  }
  // Fill a field with an expression of p. Each expression compiles once.
  const passes = {};
  function write(target, expression, inputs) {
    passes[expression] ??= gpu.pass(code + stencils + source.glsl + evaluate(expression), constants);
    passes[expression](target, { ...inputs, ...target.layout });
  }

  const flowField = sheet(simRes, side, 1);
  const velocity = flowField(),
    scalar = flowField(),
    forced = flowField();
  let pressure = flowField(),
    work = flowField();
  // A new sheet of ink takes over what the last one holds. The pass that
  // carries ink copies it, in no time, so a zoom compiles nothing.
  let ink;
  function follow(pixels) {
    const old = ink,
      present = old?.dye.size ?? 0,
      size = run('sheet', { scene, side: inkSide, pixels, present }, inkSize);
    if (size === present) return;
    const inkField = sheet(size, inkSide, planes);
    ink = { dye: inkField({ mipmaps: true }), painted: inkField(), predicted: inkField() };
    if (!old) return;
    write(ink.dye, 'carry(p)', { velocity, dye: old.dye, dt: 0 });
    gpu.filter(ink.dye);
    for (const field of [old.dye.layout.lookup, ...Object.values(old)]) field.release();
  }

  let steps = 0;
  // On a clock of several ticks keep the flows of the last tick, about ten a
  // second. A whole number of turns fills a period, to bring each back on time.
  const flows = range(divisions > 1 ? Math.round((10 * PERIOD) / divisions) : 0).map(() => flowField());
  let turn = -1;
  function hold() {
    const now = Math.floor((steps * flows.length * divisions) / (60 * PERIOD));
    if (now === turn) return;
    turn = now;
    const past = flows[turn % flows.length];
    write(work, 'hold(p)', { velocity, past, pull: turn > flows.length ? 0.25 : 0 });
    for (const field of [velocity, past]) write(field, 'flow(p)', { velocity: work });
  }

  function step() {
    steps++;
    const fields = { write, velocity, forced, scalar, ...ink, seconds: steps * dt, dt },
      half = { ...fields, dt: dt / 2 };
    // A narrow stream leaves its nozzle in less than a step. Move the flow
    // in two halves, and the ink once with what they lead to.
    stream(half);
    stream(half);
    if (flows.length) hold();
    run('ink', fields, ({ dye, painted, predicted, seconds, dt }) => {
      write(painted, 'inject(p,true)', { velocity, dye, seconds, dt });
      write(predicted, 'carry(p)', { velocity, dye: painted, dt });
      write(dye, 'correct(p)', { velocity, dye: painted, prediction: predicted, dt });
    });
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
      write(velocity, 'exp(-.846*dt)*flow(p-drift(p))', { velocity: flow, dt }),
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

  // Take the first step at once. A shader that does not compile then leaves
  // the last view alone, and none has to compile in the middle of a motion.
  follow(0);
  step();
  gpu.filter(ink.dye);
  let owed;
  return {
    advance({ delta, view: { paused }, scale }) {
      // On a paused launch run for 1.2 seconds more. A single injection on a
      // cold grid would freeze a few isolated dots.
      owed ??= paused ? 1.2 / dt : 0;
      owed += delta / dt;
      // A sheet gains nothing from the zoom while the fluid stands still.
      if (!paused || owed > 1) follow(scale * Math.max(...scene.span));
      // Give a picture the steps that its own time is worth, and settle the
      // rest when it adds up. A browser rounds its times, and counting each of
      // them out would stop the fluid in one picture and double it in the next.
      const usual = Math.round(delta / dt),
        count = Math.abs(owed - usual) < 0.75 ? usual : Math.min(4, Math.round(owed));
      owed -= count;
      for (let i = 0; i < count; i++) step();
      if (count) gpu.filter(ink.dye);
      const { dye } = ink;
      return { ...source.uniforms, ...dye.layout, dye, grid: { simRes, dyeRes: dye.size } };
    },
  };
}
