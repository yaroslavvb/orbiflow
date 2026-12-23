// The textures of a fluid. Each is a sheet with a page for every clock that a copy of
// the cell can have, and for every ink. A wall crossing changes the page in the
// boundary stencil exactly as it does in the final picture.
import { gcd } from '../../math.js';

// A touch screen goes with a smaller graphics card.
export const touch = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
export const most = touch ? 1280 : 2048; // texels across a sheet of ink

// The pages that run backwards come after those that run forwards.
export const atlasGLSL = `
  uniform vec2 side; // the pages in a row and the rows
  uniform float divisions, phases; // the clocks that run forwards, and all of them
  uniform float first; // the delay on the first page that runs backwards
  uniform int planes;  // the pages of ink for one clock
  vec2 page(float id, vec2 side) { return vec2(mod(id,side.x),floor(id/side.x)); }
  float pageId(vec2 p) { return dot(floor(p*side),vec2(1.,side.x)); }
  // Read the clock (a delay in periods, a direction) and the ink of a page.
  vec2 clockAt(vec2 p) {
    float id = mod(pageId(p),phases), back = step(divisions,id);
    return vec2(mod(id,divisions)/divisions + back*first, 1.-2.*back);
  }
  int inkAt(vec2 p) { return int(pageId(p)/phases); }
  vec2 address(vec2 p, vec2 clock, int ink) {
    float back = step(clock.y,0.), id = wrap((clock.x-back*first)*divisions,divisions);
    return (page(id + back*divisions + phases*float(ink),side) + clamp(p,.001,.999)) / side;
  }`;

// Bake the neighbor lookup of a sheet once: the address where a texel is at home,
// and a unit vector that brings a velocity back from there. A conformal map needs no
// more than that and its handedness, which doubles the vector. A texel without a
// home has zeros.
const seams = `
  void main() {
    vec2 z = fromPage(fract(uv*side));
    // The rectangular grid can extend past infinity for cusped pieces.
    // Keep those texels out of every pressure and transport stencil.
    if (curvature < 0. && dot(z,z) > 3.8) { result = vec4(0.); return; }
    // The derivative of stereographic projection in the x direction.
    vec3 p = lift(z), dx = world*(vec3(1.,0.,0.)-curvature*z.x*vec3(.5*z,1.)*conformal(z));
    vec4 frame = stand(p), way = here; float edge; int wall;
    vec2 hit = project(fold(frame,way,wall,edge));
    vec4 copy = act(vec4(0.,clockAt(uv),1.),way);
    vec3 v = local*along(frame,within(p,dx)*vec2(1.,way.w));
    vec2 t = normalize(v.xy-.5*hit*v.z), off = abs(toPage(hit)-.5);
    // A home off the page, or one that rounding has lost, counts as none.
    if (!(max(off.x,off.y) < .5 && dot(t,t) < 2.)) { result = vec4(0.); return; }
    // Which home ink flows into this page on the far side of the wall?
    int ink = planes==1 ? 0 : shifted(inkAt(uv),-copy.x);
    result = vec4(address(toPage(hit),copy.yz,ink),t*(copy.w<0.?2.:1.));
  }`;

// What the functions of a fluid can use beside the pages and the scene.
const texels = `
  uniform sampler2D lookup;
  uniform vec2 dx, dy, flowSide; // the steps to the next texels, the side of the flow
  vec4 read(sampler2D field, vec2 p) { return textureLod(field,p,0.); }
  // All inks at a given time share one velocity field.
  vec2 flowUV(vec2 p) {
    if (planes==1) return p;
    return (page(mod(pageId(p),phases),flowSide)+fract(p*side))/flowSide;
  }`;

// Evaluate an expression at the point p where a texel is at home. A vec2 counts as a
// velocity, and is turned back to the frame of the texel. Other values are scalars. An
// expression can use sign, -1 where that home is seen in a mirror, as a curl has to.
const evaluate = (expression) => `
  vec4 pack(vec2 v, mat2 back) { return vec4(back*v,0.,0.); }
  vec4 pack(float s, mat2 back) { return vec4(s); }
  vec4 pack(vec4 ink, mat2 back) { return ink; }
  void main() {
    vec4 warp = texelFetch(lookup,ivec2(gl_FragCoord.xy),0);
    if (dot(warp.zw,warp.zw) < .25) { result = vec4(0.); return; }
    vec2 p = warp.xy, t = normalize(warp.zw);
    float sign = length(warp.zw)>1.5 ? -1. : 1.;
    mat2 back = transpose(mat2(t,vec2(-t.y,t.x)*sign));
    result = pack(${expression},back);
  }`;

// The sheets of a fluid, and the passes that fill them with expressions of p that
// call its functions. The constant planes is the number of pages of ink for one clock.
export function atlas(gpu, scene, { m, time, rev }, functions, constants) {
  // The delays of the copies that run forwards are whole ticks, and those of the others
  // whole ticks from the first of them. Such a tick can span several of the m ticks of
  // the assignment.
  const turned = rev.includes(1);
  const first = time[rev.indexOf(1)] ?? 0;
  const divisions = m / time.reduce((n, t, i) => gcd(n, t - rev[i] * first), m);
  const phases = turned ? 2 * divisions : divisions;
  // The pages in a row and the rows, as nearly square as they allow.
  function sideOf(planes) {
    const columns = Math.ceil(Math.sqrt(phases * planes));
    return [columns, Math.ceil((phases * planes) / columns)];
  }
  const code = scene.glsl + atlasGLSL;
  const values = { ...constants, flowSide: sideOf(1) };
  const bake = gpu.pass(code + seams, values);

  // The fields of one sheet share its layout and its neighbor lookup. An address
  // rounded to half floats would act like a steady current.
  function sheet(size, planes, format) {
    const side = sideOf(planes);
    const height = (size / side[0]) * side[1];
    const lookup = gpu.field(size, height, { format: 'RGBA32F' });
    const steps = { dx: [1 / size, 0], dy: [0, 1 / height] };
    const layout = { ...steps, side, planes, divisions, phases, first: first / m, lookup };
    bake(lookup, layout);
    return (mipmaps) => ({ ...gpu.field(size, height, { format, mipmaps }), layout });
  }
  // Fill a field with an expression of p. Each expression compiles once.
  const passes = {};
  function write(target, expression, inputs) {
    passes[expression] ??= gpu.pass(code + texels + functions + evaluate(expression), values);
    passes[expression](target, { ...inputs, ...target.layout });
  }
  return { turned, first, divisions, phases, planes: constants.planes, sideOf, sheet, write };
}
