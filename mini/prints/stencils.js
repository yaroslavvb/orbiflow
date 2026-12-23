// What one texel of the fluid does. The fields of the fluid are atlases, and
// fluid.js fills them with expressions of a point p that call these functions.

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
export const seams = `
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
export const stencils = `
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
  uniform sampler2D inkBefore, inkAfter, flowBefore, flowAfter, depth, nozzles;
  uniform vec2 gaps; // from that moment to the two shots, in seconds
  uniform float sum, share, shown; // how much of the later shot that moment has
  vec2 partner(vec2 p, int ink) {
    vec2 clock = clockAt(p);
    return address(fract(p*side),vec2(clock.x+clock.y*sum,-clock.y),ink);
  }
  // The wind changes from shot to shot, and a fast jet would have two heads if
  // each went by its own. Take the wind that blows at x of the way between them.
  vec2 drift(vec2 p, float x, float seconds) {
    return mix(drift(flowBefore,p,seconds),drift(flowAfter,p,seconds),x);
  }
  // How deep a place lies in a nozzle.
  float nozzle(vec2 p) { return textureLod(nozzles,flowUV(p),0.).r; }
  // Where the ink at p is in the shot at that end, and the nozzles on the way.
  vec3 trace(vec2 p, float end, float gap) {
    vec2 at = floor(p*side), to = p+drift(p+.5*drift(p,share,gap),.5*(share+end),gap);
    to = (at+clamp(to*side-at,.002,.998))/side;
    float met = 0.;
    for (float i = .25; i <= 1.; i += .25) met = max(met,nozzle(mix(p,to,i)));
    return vec3(to,met);
  }
  // A nozzle on one of the two ways has laid ink there since, or will. Then only
  // the shot at the end of the other way is right. In a nozzle the film stands.
  vec4 filmAt(vec2 p) {
    p = partner(p,inkAt(p));
    vec3 from = trace(p,0.,gaps.x), to = trace(p,1.,gaps.y);
    float stands = smoothstep(.4,.9,nozzle(p)), one = smoothstep(.05,.4,abs(from.z-to.z));
    vec4 before = textureLod(inkBefore,mix(from.xy,p,stands),0.), after = textureLod(inkAfter,mix(to.xy,p,stands),0.);
    return mix(before,after,mix(share,step(to.z,from.z),one*(1.-stands)));
  }
  // Behind a mirror that turns time the fluid itself goes as the film does,
  // backwards. So a jet that blows at it meets its own image and goes on, and
  // strews no ink there. Give the change that this takes.
  vec2 behind(vec2 p) {
    vec2 q = partner(p,0), film = mix(textureLod(flowBefore,q,0.).xy,textureLod(flowAfter,q,0.).xy,share);
    return smoothstep(0.,.2,-textureLod(depth,flowUV(p),0.).r)*(-film-flow(p));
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
export const evaluate = (expression) => `
  void main() {
    vec4 warp = texelFetch(lookup,ivec2(gl_FragCoord.xy),0);
    if (dot(warp.zw,warp.zw) < .25) { result = vec4(0.); return; }
    vec2 p = warp.xy, t = normalize(warp.zw);
    float sign = length(warp.zw)>1.5 ? -1. : 1.;
    mat2 back = transpose(mat2(t,vec2(-t.y,t.x)*sign));
    result = pack(${expression},back);
  }`;
