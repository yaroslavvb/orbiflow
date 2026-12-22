// An incompressible fluid on the orbifold. Its source is GLSL with a function
// inject(p,ink), and the uniforms that this function and the display read.
// One of them, planes, is the number of inks with a page of their own.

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

// Bake the neighbor lookup once. A conformal map needs one unit vector
// and a handedness bit to bring velocity back through an arbitrary word.
const seams = `
  void main() {
    vec2 z = disc(fract(uv*side));
    // The rectangular grid can extend past infinity for cusped pieces.
    // Keep those texels out of every pressure and transport stencil.
    if (curvature < 0. && dot(z,z) > 3.94) { result = vec4(0.); return; }
    vec4 copy = vec4(0.,clockAt(uv),1.);
    mat3 M; float edge; int wall;
    vec2 hit = project(fold(lift(z),copy,wall,edge,M));
    // The derivative of stereographic projection in the x direction.
    vec3 v = local*M*world*(vec3(1.,0.,0.)-curvature*z.x*vec3(.5*z,1.)*conformal(z));
    vec2 t = normalize(v.xy-.5*hit*v.z);
    // Which home ink flows into this slot on the far side of the wall?
    int slot = 0;
    for (int i = 0; i < planes; i++) if (colorIndex(copy.x,i)==inkAt(uv)) slot = i;
    result = vec4(address(grid(hit),copy.yz,slot),t*(copy.w<0.?2.:1.));
  }`;

// Local velocity is measured in an orthonormal frame. In conformal
// coordinates its flux carries one factor of the metric scale. The
// pressure Poisson equation therefore uses an ordinary flat stencil.
const stencils = `
  uniform sampler2D velocity, pressure, curl, divergence, prediction, dye, lookup;
  uniform vec2 dx, dy, aspect;
  uniform float dt, retain, flowSide;
  // All pigments at a given time share one velocity field.
  vec2 flowUV(vec2 p) {
    if (planes==1) return p;
    return (page(mod(pageId(p),phases),flowSide)+fract(p*side))/flowSide;
  }
  vec2 flow(vec2 p) { return textureLod(velocity,flowUV(p),0.).xy; }
  float scale(vec2 p) { return conformal(disc(fract(p*side))); }
  vec2 flux(vec2 p) { return scale(p)*flow(p); }
  mat2 slope(vec2 p) { return mat2(flux(p+dx)-flux(p-dx),flux(p+dy)-flux(p-dy)); }
  vec2 drift(vec2 p) { return dt*flow(p)/(scale(p)*span*side); }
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
    return mix(flow(p),mean,.073)+3.75*dt*curlAt(p)*tangent;
  }
  float pressureAt(vec2 p) { return textureLod(pressure,p,0.).r; }
  float jacobi(vec2 p) {
    vec2 w = aspect*aspect;
    vec2 sums = vec2(pressureAt(p+dx)+pressureAt(p-dx),pressureAt(p+dy)+pressureAt(p-dy));
    return (retain*dot(w,sums)-textureLod(divergence,p,0.).r)/(2.*(w.x+w.y));
  }
  vec2 subtractGradient(vec2 p) {
    vec2 gradient = .5*aspect*vec2(pressureAt(p+dx)-pressureAt(p-dx),pressureAt(p+dy)-pressureAt(p-dy));
    return flow(p)-gradient/scale(p);
  }
  // Bounded MacCormack transport. Reversing the prediction estimates
  // diffusion. Limit the correction to the original interpolation square.
  vec4 correct(vec2 p) {
    vec2 d = drift(p);
    vec4 error = textureLod(dye,p,0.)-textureLod(prediction,p+d,0.);
    ivec2 n = textureSize(dye,0);
    ivec2 q = clamp(ivec2(floor((p-d)*vec2(n)-.5)),ivec2(0),n-2);
    vec4 a = texelFetch(dye,q,0), b = texelFetch(dye,q+ivec2(1,0),0);
    vec4 c = texelFetch(dye,q+ivec2(0,1),0), e = texelFetch(dye,q+ivec2(1),0);
    return .9955*clamp(textureLod(prediction,p,0.)+.5*error,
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

// Pick the grid only on allocation. Each subsequent pass may choose a
// different algorithm without discarding the live velocity or dye.
function resolution({ side, inkSide }) {
  const width = (n, s) => Math.floor(Math.min(1280, n * Math.sqrt(s)) / s) * s;
  return { simRes: width(160, side), dyeRes: width(640, inkSide) };
}

const dt = 1 / 60;
export function fluid(gpu, scene, run, tc, source) {
  const { planes } = source.uniforms;
  const divisions = tc.time.some(Boolean) ? tc.m : 1,
    phases = divisions * (tc.rev.some(Boolean) ? 2 : 1);
  const side = Math.ceil(Math.sqrt(phases)),
    inkSide = Math.ceil(Math.sqrt(phases * planes));
  const { simRes, dyeRes } = run('grid', { scene, side, inkSide, divisions }, resolution);
  const width = (scene.span[0] + scene.span[1]) / 2;
  const constants = {
    ...scene.uniforms(tc),
    ...source.uniforms,
    dt,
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
  const flowField = sheet(simRes, side, 1),
    inkField = sheet(dyeRes, inkSide, planes);
  const velocity = flowField(),
    scalar = flowField(),
    forced = flowField();
  let pressure = flowField(),
    work = flowField();
  const dye = inkField({ mipmaps: true }),
    predicted = inkField(),
    painted = inkField();

  // Fill a field with an expression of p. Each expression compiles once.
  const passes = {};
  function write(target, expression, inputs) {
    passes[expression] ??= gpu.pass(code + stencils + source.glsl + evaluate(expression), constants);
    passes[expression](target, { ...inputs, ...target.layout });
  }
  const fields = { write, velocity, dye, forced, painted, scalar, predicted };
  function step(seconds) {
    run('force', { ...fields, seconds }, ({ seconds }) => {
      const inputs = { velocity, dye, seconds };
      write(forced, 'inject(p,false).xy', inputs);
      write(painted, 'inject(p,true)', inputs);
    });
    run('stir', fields, () => {
      write(scalar, 'sign*spin(p)', { velocity: forced });
      write(velocity, 'stir(p)', { velocity: forced, curl: scalar });
    });
    [pressure, work] = run('pressure', { ...fields, pressure, scratch: work, iterations: 14 }, project);
    run('advect', { ...fields, flow: work }, ({ flow }) => {
      write(velocity, '.986*flow(p-drift(p))', { velocity: flow });
      write(predicted, 'textureLod(dye,p-drift(p),0.)', { velocity, dye: painted });
      write(dye, 'correct(p)', { velocity, dye: painted, prediction: predicted });
    });
  }
  function project({ pressure, scratch, iterations }) {
    write(scalar, 'spread(p)', { velocity });
    for (let i = 0; i < iterations; i++) {
      write(scratch, 'jacobi(p)', { pressure, divergence: scalar, retain: i === 0 ? 0.8 : 1 });
      [pressure, scratch] = [scratch, pressure];
    }
    write(scratch, 'subtractGradient(p)', { velocity, pressure });
    return [pressure, scratch];
  }
  let pending;
  return {
    grid: { simRes, dyeRes },
    advance({ delta, time, view: { paused } }) {
      // On a paused launch, show a developed field at this instant. A
      // single injection on a cold grid would freeze a few isolated dots.
      pending ??= paused ? 36 * dt : dt;
      pending += Math.min(0.05, delta);
      if (pending >= dt) {
        while (pending >= dt) {
          pending -= dt;
          step(time - pending);
        }
        gpu.filter(dye);
      }
      return { ...source.uniforms, ...dye.layout, dye };
    },
  };
}
