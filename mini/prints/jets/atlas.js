// The sheets of a fluid. Each has a page for every clock that a copy of the cell can have, and a
// sheet of ink has them for every shift of the inks too. A page shows the cell as such a copy
// does. A wall crossing changes the page in the boundary stencil exactly as it does in the final
// picture.
import { gcd } from '../../math.js';
import { pageGLSL } from './page.js';

// A touch screen goes with a smaller graphics card.
export const touch = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
const most = touch ? 1280 : 2048; // texels across a sheet of ink, or up
// The texels of the ink are squares. As many up as across would be up to 2.6 times too many on a
// long page. A page has an even number, for a shader takes its slopes from two by two of them.
function squares({ span }, side, size) {
  const texels = span.map((w) => Math.min(most, (size * w) / Math.max(...span)));
  return texels.map((n, i) => 2 * side[i] * Math.round(n / side[0] / 2));
}

// The clocks that the copies of a cell can have. The delays of those that run forwards are whole
// ticks, and those of the others whole ticks from the first of them. Such a tick can span several of
// the m ticks of the assignment.
export function clocksOf({ m, time, rev }) {
  const turned = rev.includes(1);
  const first = time[rev.indexOf(1)] ?? 0;
  const divisions = m / time.reduce((n, t, i) => gcd(n, t - rev[i] * first), m);
  return { m, turned, first, divisions, phases: turned ? 2 * divisions : divisions };
}

// The pages that run backwards come after those that run forwards.
export const atlasGLSL = `${pageGLSL}
  uniform vec2 side; // the pages in a row and the rows
  uniform float divisions, phases; // the clocks that run forwards, and all of them
  uniform float first; // the delay on the first page that runs backwards
  uniform int planes;  // the pages for one clock, one for each shift of the inks
  vec2 page(float id, vec2 side) { return vec2(mod(id,side.x),floor(id/side.x)); }
  float pageId(vec2 p) { return dot(floor(p*side),vec2(1.,side.x)); }
  // Read the clock (a delay in periods, a direction) and the shift of a page.
  vec2 clockAt(vec2 p) {
    float id = mod(pageId(p),phases), back = step(divisions,id);
    return vec2(mod(id,divisions)/divisions + back*first, 1.-2.*back);
  }
  int shiftAt(vec2 p) { return int(pageId(p)/phases); }
  vec2 address(vec2 p, vec2 clock, int shift) {
    float back = step(clock.y,0.), id = wrap((clock.x-back*first)*divisions,divisions);
    return (page(id + back*divisions + phases*float(shift),side) + clamp(p,.001,.999)) / side;
  }
  // The page that shows at another moment what this one shows now. Its clock is ahead, or
  // runs the other way.
  vec2 pageAt(vec2 p, float ahead, float way, int shift) {
    vec2 clock = clockAt(p);
    return address(fract(p*side),vec2(clock.x+clock.y*ahead,clock.y*way),shift);
  }`;

// Bake the neighbor lookup of the pages once: the address where a point is at home, and
// the direction that the x axis turns to on the way. A conformal map needs no more than that
// and its handedness, which doubles the vector. A point without a home has zeros.
const seams = `
  void main() {
    vec2 z = fromPage(fract(uv*side));
    // Three pages take two rows of two, and one place is left over.
    bool lost = pageId(uv) >= phases*float(planes);
    // The rectangular grid can extend past infinity for cusped pieces.
    // Keep those texels out of every pressure and transport stencil.
    lost = lost || curvature < 0. && dot(z,z) > 3.8;
    // Nothing looks far beyond a wall either, and half of a page can lie there.
    vec3 p = lift(z);
    for (int i = 0; i < WALLS; i++) lost = lost || dot(walls[i],p) > .05*(span.x+span.y)*conformal(z);
    if (lost) { result = vec4(0.); return; }
    // The derivative of stereographic projection in the x direction.
    vec3 dx = world*(vec3(1.,0.,0.)-curvature*z.x*vec3(.5*z,1.)*conformal(z));
    vec4 frame = stand(p), way = here;
    vec2 hit = project(fold(frame,way));
    vec4 copy = act(vec4(0.,clockAt(uv),1.),way);
    vec3 v = local*matrixOf(frame,way.w)*vec3(within(p,dx),0.);
    vec2 t = normalize(v.xy-.5*hit*v.z), off = abs(toPage(hit)-.5);
    // A home off the page, or one that rounding has lost, counts as none.
    if (!(max(off.x,off.y) < .5 && dot(t,t) < 2.)) { result = vec4(0.); return; }
    // On the far side of a wall the inks are shifted on. The flow has one page for all of them.
    int shift = planes==1 ? 0 : shifted(shiftAt(uv),copy.x);
    result = vec4(address(toPage(hit),copy.yz,shift),t*(copy.w<0.?2.:1.));
  }`;

// What the functions of a fluid can use beside the pages and the scene.
const texels = `
  uniform sampler2D lookup;
  uniform vec2 dx, dy, flowSide; // the steps to the next texels, the side of the flow
  vec4 read(sampler2D field, vec2 p) { return textureLod(field,p,0.); }
  // The flow at a given time is the same under all inks.
  vec2 flowUV(vec2 p) {
    if (planes==1) return p;
    return (page(mod(pageId(p),phases),flowSide)+fract(p*side))/flowSide;
  }
  // The place of p in the disc, and that of a q near it, also where the way leaves the page of p.
  vec2 spotOf(vec2 p) { return fromPage(fract(p*side)); }
  vec2 spotFrom(vec2 p, vec2 q) { return spotOf(p)+(q-p)*side*span; }
  // How long a short way on the page is on the surface, and the sides of a texel in the disc.
  float scale(vec2 p) { return conformal(spotOf(p)); }
  vec2 texel() { return (dx+dy)*side*span; }
  // Take a point to its home, if it has one. The lookup knows that of the middle of its
  // texel, and the point lies there as it does here, but for the turn that a velocity
  // takes too.
  bool home(inout vec2 p, out mat2 turn) {
    vec2 n = vec2(textureSize(lookup,0)), middle = (floor(p*n)+.5)/n, size = side*span;
    vec4 seam = read(lookup,middle);
    float hand = length(seam.zw);
    turn = mat2(1.);
    if (hand < .5) return false;
    vec2 t = seam.zw/hand;
    turn = mat2(t,vec2(-t.y,t.x)*(hand>1.5?-1.:1.));
    p = seam.xy+turn*((p-middle)*size)*scale(middle)/(scale(seam.xy)*size);
    return true;
  }`;

// Evaluate an expression at the point p where a texel is at home. A vec2 counts as a
// velocity. It is turned back to the frame of the texel. A vec3 is a velocity, which is kept
// as the flux that it has there, and a pressure. A vec4 is ink, or a list.
const evaluate = (expression) => `
  vec4 pack(vec2 v, mat2 turn) { return vec4(v*turn,0.,0.); }
  vec4 pack(vec3 v, mat2 turn) { return vec4(scale(uv)*(v.xy*turn),v.z,0.); }
  vec4 pack(vec4 ink, mat2 turn) { return ink; }
  void main() {
    vec2 p = uv;
    mat2 turn;
    result = home(p,turn) ? pack(${expression},turn) : vec4(0.);
  }`;

// The sheets of a fluid, and the passes that fill them with expressions of p that call its functions.
export function atlas(gpu, scene, { m, first, divisions, phases }, functions, constants) {
  // The pages in a row and the rows, as nearly square as they allow.
  function sideOf(planes) {
    const columns = Math.ceil(Math.sqrt(phases * planes));
    return [columns, Math.ceil((phases * planes) / columns)];
  }
  // What all sheets have in common: where a page lies on the surface, and the clocks of the pages.
  const { world, low, span } = scene;
  const common = { world, low, span, divisions, phases, first: first / m, flowSide: sideOf(1) };
  const code = scene.glsl + atlasGLSL;
  const bake = gpu.pass(code + seams, constants);

  // What makes sheets with the pages for so many shifts. Their lookup has so many texels to a page,
  // across and up, and so has a sheet that is not told a size. An address rounded to half floats
  // would act like a steady current.
  function sheetsOf(planes, across, up = across) {
    const side = sideOf(planes);
    const lookup = gpu.field(side[0] * across, side[1] * up, { format: 'RGBA32F' });
    const pages = { ...common, side, planes, lookup };
    bake(lookup, pages);
    return ({ size, ...options } = {}, old) => {
      const [width, height] = size ? squares(scene, side, size) : [lookup.width, lookup.height];
      const layout = { ...pages, dx: [1 / width, 0], dy: [0, 1 / height] };
      return { ...gpu.field(width, height, options, old), layout };
    };
  }
  // A pass that fills a sheet with an expression of p.
  function pass(expression) {
    const fill = gpu.pass(code + texels + functions + evaluate(expression), constants);
    return (target, inputs) => fill(target, { ...inputs, ...target.layout });
  }
  return { sideOf, sheetsOf, pass };
}
