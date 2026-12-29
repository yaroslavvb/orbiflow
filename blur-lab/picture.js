// From the ink to the screen: the fluid, one sharp picture of it as light, and a shutter over that picture.
//
// A shutter reads the sharp picture along the way that the pattern came. A point that stood at this pixel a while ago
// has gone on since, and is now somewhere else in the same picture. So one drawing serves every moment. It is wider than
// the window by as far as these ways lead out of it.
//
// Each side is exposed onto its part of a board when it gets a picture. The board goes to the screen at every refresh,
// with the dots on it, which are never blurred.
import { compute } from '../mini/compute.js';
import jets from '../mini/prints/jets.js';
import { gpu } from '../mini/render/gpu.js';
import { bleedOf } from './aim.js';
import { wayOf } from './flow.js';
import { momentsFor } from './shutter.js';

const most = 16; // taps in a pass. A long smear takes two passes, and has up to 256 moments.
const spots = 7; // dots to look at
const widest = 2.5; // the sharp picture is not more than this times the window

// The lens is in CSS pixels, y down. In the conformal picture it has its center at the origin, and there the plane
// has half the usual scale. A spot is a place in a texture, which goes beyond the window by its bleed.
const lensGLSL = `
  uniform vec2 size, bleed;
  uniform vec3 lens;
  uniform float dpr;
  const float HALF = curvature < 0. ? 1. : .5;
  vec2 pixelAt(vec2 spot) { return vec2(spot.x,1.-spot.y)*(size+2.*bleed)-bleed-lens.xy; }
  vec2 through(vec2 spot) { return pixelAt(spot)*vec2(1.,-1.)/lens.z*HALF; }
  // The view stands in one copy of the cell.
  uniform vec4 camera, copy;
  vec4 stood(vec2 w) { return after(camera,copy.w,vec4(1.,0.,w)/sqrt(max(1e-6,1.+curvature*dot(w,w)))); }`;

// Two sides meet along a line through the middle, or along a ring round it. The seam has the normal of the line or the
// radius of the ring in pixels, and on which side of it this one is: -1, 1 or 0 for all of the picture.
const seamGLSL = `
  uniform vec4 seam;
  bool beyond(vec2 at, float slack) { return seam.w*(seam.z > 0. ? length(at)-seam.z : dot(at,seam.xy)) < -slack; }`;

// Eight bits would show a long smear in bands.
const inkGLSL = `
  vec4 inked(vec3 light) {
    float grain = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    return vec4(colorOf(clamp(light,0.,1.))+(grain-.5)/255.,1.);
  }`;

const sharpGLSL = `
  struct Sample { vec3 p; vec2 xy, uv, clock; float phase, shift, hand, pixel; };
  uniform int lines, wallCount;
  PRINT
  // The walls in gray, two pixels wide. Near a rim they thin out before they run together.
  vec3 wall(Sample s) {
    float w = min(1.1*dpr,.09/s.pixel), edge = 1e5;
    for (int i = 0; i < wallCount; i++) edge = min(edge,-dot(walls[i],s.p));
    return vec3(.78*(1.-smoothstep(w-.6,w+.6,edgeDistance(edge)/(inradius*s.pixel)))*min(1.,w));
  }
  void main() {
    vec2 w = through(uv);
    float cover = 1.;
    if (curvature < 0.) {
      cover = clamp((1.-length(w))*lens.z*dpr,0.,1.);
      if (cover == 0.) { result = vec4(0.); return; }
    }
    vec4 frame = stood(w), way = here;
    Sample s;
    s.p = fold(frame,way);
    vec4 there = act(copy,way);
    s.pixel = 2.*HALF/(lens.z*dpr*(1.+curvature*dot(w,w))*inradius);
    s.xy = tangent(local*s.p);
    s.uv = toPage(project(s.p));
    s.shift = there.x; s.clock = there.yz; s.hand = there.w; s.phase = 0.;
    result = vec4(cover*lightOf(lines == 1 ? wall(s) : paint(s)),cover);
  }`;

// The exact way of a place is worked out at eight moments, four over one step and four over the next. In between it is a
// cubic, a tenth of a pixel off at the most. So a tap costs little more than the look at the picture.
const shutterGLSL = `
  ${seamGLSL}
  ${inkGLSL}
  uniform sampler2D sharp, light;  // the picture, and the same after a first pass
  uniform vec4 way[16];            // where a place is now that stood here at each of the moments, as a, b and c, d
  uniform float first;             // the first of them, in steps ago
  uniform float stretch, soft;     // how long the smear is in steps, and how much of a step its ends fade
  uniform float centre;            // where it begins, as a part of its length
  uniform float gap, layer, slack;
  uniform int taps, last, cut;
  uniform vec2 around;             // the bleed of the pictures

  vec2 to(int i, vec2 w) {
    vec2 low = times(way[2*i+1].xy,w)+way[2*i+1].zw;
    return times(times(way[2*i].xy,w)+way[2*i].zw,bar(low))/dot(low,low);
  }
  // A cubic over x from -1 to 1 through four places.
  mat4x2 cubic(int i, vec2 w) {
    vec2 p = to(i,w), q = to(i+1,w), r = to(i+2,w), s = to(i+3,w);
    vec2 a = p+s, b = q+r, c = s-p, d = r-q;
    return mat4x2(9.*b-a,27.*d-c,9.*(a-b),9.*c-27.*d)/16.;
  }
  mat4x2 near, far;
  vec2 place(float t) {
    float x = 2.*(t-first)-1.;
    if (x < 1.) return near*vec4(1.,x,x*x,x*x*x);
    x -= 2.;
    return far*vec4(1.,x,x*x,x*x*x);
  }
  vec3 smear(float from, float open, vec3 still) {
    float skip = open/float(taps), fade = max(1e-6,open*soft/(1.+soft));
    vec4 sum = vec4(0.);
    vec2 before = place(from-.5*skip);
    for (int i = 0; i < taps; i++) {
      float t = (float(i)+.5)*skip, share = min(1.,min(t,open-t)/fade);
      vec2 spot = place(from+t);
      if (cut == 1) {
        // Some ways go beyond all that is drawn, and there the rest has to do. A tap that comes near the edge counts
        // less and less, or its neighbors would show as a comb there.
        vec2 left = min(spot,1.-spot)/max(abs(spot-before),1e-5);
        share *= clamp(min(left.x,left.y),0.,1.);
      }
      sum += share*textureLod(light,spot,0.); // beyond the rim of the disc a texel has nothing, and counts for nothing
      before = spot;
    }
    return sum.a > 1e-3 ? sum.rgb/sum.a : still;
  }
  // From the conformal picture to places in a texture.
  mat4x2 onto(mat4x2 m) {
    vec2 all = size+2.*around, scale = lens.z/HALF/all, at = (lens.xy+around)/all;
    m = mat4x2(m[0]*scale,m[1]*scale,m[2]*scale,m[3]*scale);
    m[0] += vec2(at.x,1.-at.y);
    return m;
  }

  void main() {
    if (beyond(pixelAt(uv),slack)) discard;
    vec2 w = through(uv);
    // The rim of the disc stands still, also where the smear goes by the way past an eye.
    float cover = curvature < 0. ? clamp((1.-length(w))*lens.z*dpr,0.,1.) : 1.;
    if (cover == 0.) { result = vec4(0.,0.,0.,last); return; }
    near = cubic(0,w);
    far = cubic(4,w);
    // The way over one step, in pixels, says how long this place is exposed.
    float pace = 2.*length(near[1]+near[3])*lens.z/HALF;
    float open = stretch*max(0.,1.-gap/max(pace,1e-3)), reach = open*pace*dpr, from = centre*open;
    near = onto(near);
    far = onto(far);
    vec4 now = textureLod(sharp,place(0.),0.);
    vec3 still = now.rgb/max(now.a,1e-3), mean = still;
    if (reach > .2) mean = mix(still,smear(from,open,still),smoothstep(.2,1.2,reach));
    mean = cover*mix(mean,still,layer);
    result = last == 1 ? inked(mean) : vec4(mean,cover);
  }`;

// The mean of a picture over a straight way across it, in parts of its size. Nothing comes from beyond its edge.
const alongGLSL = `
  uniform sampler2D light;
  uniform vec4 way;
  uniform int taps;
  vec4 along() {
    vec4 sum = vec4(0.);
    for (int i = 0; i < taps; i++) {
      vec2 at = uv+mix(way.xy,way.zw,(float(i)+.5)/float(taps));
      if (at == clamp(at,0.,1.)) sum += vec4(textureLod(light,at,0.).rgb,1.);
    }
    return sum/float(taps);
  }`;
// While a picture stands an eye that follows goes on, and smears it. Put in beforehand what that will take.
const crispGLSL = `
  ${alongGLSL}
  ${seamGLSL}
  ${inkGLSL}
  uniform vec2 size;
  uniform vec3 lens;
  uniform float crisp;
  uniform int last;
  void main() {
    if (beyond(vec2(uv.x,1.-uv.y)*size-lens.xy,0.)) discard;
    vec3 mean = textureLod(light,uv,0.).rgb;
    vec4 left = along();
    // Of the brightness alone. Each color for itself would get rims of other colors.
    const vec3 seen = vec3(.2126,.7152,.0722);
    float bright = dot(mean,seen);
    float more = bright+crisp*(bright-dot(left.rgb,seen)/max(left.a,.01));
    mean *= max(0.,more)/max(bright,1e-5);
    result = last == 1 ? inked(mean) : vec4(min(mean,1.),1.);
  }`;
const addGLSL = `
  ${alongGLSL}
  ${seamGLSL}
  uniform vec2 size;
  uniform vec3 lens;
  uniform float share;
  void main() {
    if (beyond(vec2(uv.x,1.-uv.y)*size-lens.xy,0.)) discard;
    result = along()*share;
  }`;
const developGLSL = `
  ${inkGLSL}
  uniform sampler2D light;
  // Next to an edge of the window the eye has gone past it while the pictures stood, and the rest has to do.
  void main() { vec4 sum = texture(light,uv); result = inked(sum.rgb/max(sum.a,1e-3)); }`;
const presentGLSL = `
  uniform sampler2D board;
  uniform vec2 size;
  uniform vec3 dots[${spots}];
  void main() {
    vec3 color = texelFetch(board,ivec2(gl_FragCoord.xy),0).rgb;
    vec2 pixel = vec2(uv.x,1.-uv.y)*size;
    for (int i = 0; i < ${spots}; i++) {
      float d = distance(pixel,dots[i].xy);
      if (d < 9.) color = mix(color,vec3(smoothstep(6.,5.,d)),smoothstep(8.5,7.5,d)*dots[i].z);
    }
    result = vec4(color,1.);
  }`;

export function painter(canvas) {
  const view = gpu(canvas);
  const { gl } = view;
  const run = compute();
  const [crispen, collect, develop, put] = [crispGLSL, addGLSL, developGLSL, presentGLSL].map((code) => view.pass(code, {}));
  view.build();
  let shown; // the surface, its fluid and the passes made for it
  let ink;
  let sheets = {};
  let bleed = [0, 0]; // how far the sharp picture goes beyond the window, in device pixels
  let cut = false; // whether some ways go further than that

  /** Take up a surface. Its fluid starts anew. */
  function show(scene, tc) {
    const [memory, passes] = [gpu(canvas), gpu(canvas)];
    try {
      const constants = { ...scene.uniforms(tc), ...jets.uniforms(scene, tc), wallCount: scene.walls.length };
      const looking = scene.glsl + lensGLSL;
      const next = {
        ...{ scene, memory, passes },
        fluid: jets.create(memory, scene, run, tc),
        sharp: passes.pass(looking + sharpGLSL.replace('PRINT', jets.glsl), constants),
        shutter: passes.pass(looking + shutterGLSL, constants),
      };
      memory.build();
      passes.build();
      shown?.memory.dispose();
      shown?.passes.dispose();
      shown = next;
      ink = null;
    } catch (error) {
      memory.dispose();
      passes.dispose();
      throw error;
    }
  }

  /** Take up another size, which empties the canvas. The answer is whether it was one. */
  function resize(size, dpr) {
    const [width, height] = size.map((n) => Math.round(n * dpr));
    if (canvas.width === width && canvas.height === height) return false;
    [canvas.width, canvas.height] = [width, height];
    for (const field of Object.values(sheets)) field.release();
    [sheets, bleed] = [{}, [0, 0]];
    return true;
  }
  const sheet = (name, format = 'SRGB8_ALPHA8') => (sheets[name] ??= view.field(canvas.width, canvas.height, { format }));
  const wide = (name) => (sheets[name] ??= view.field(canvas.width + 2 * bleed[0], canvas.height + 2 * bleed[1], { format: 'SRGB8_ALPHA8' }));

  /** Let the ink go on for so many seconds. */
  function flow(delta, { lens, dpr }) {
    ink = shown.fluid({ delta, view: { paused: false }, nozzle: 0.2, scale: (lens[2] * dpr) / (shown.scene.G.curvature ? 2 : 1) });
  }
  const looking = ({ size, dpr, lens, pose }) => ({ size, dpr, lens, camera: shown.scene.G.spinor(pose.matrix), copy: pose.copy });
  const inPixels = (size) => [(bleed[0] * size[0]) / canvas.width, (bleed[1] * size[1]) / canvas.height];

  /** Draw the sharp picture of a view, and as much around it as these shutters will read. */
  function sharp(look, lines, shutters) {
    const { grid, solved, ...held } = ink;
    const full = [canvas.width, canvas.height];
    const wants = shutters.map((how) => bleedOf(how, look));
    let need = full.map((n, i) => (n / look.size[i]) * Math.max(...wants.map((want) => want[i])));
    const isLarge = (bleed) => bleed.reduce((area, n, i) => area * (1 + (2 * n) / full[i]), 1) > widest;
    cut = isLarge(need);
    while (isLarge(need)) need = need.map((n) => 0.95 * n);
    if (need.some((n, i) => n > bleed[i])) {
      // It gets no smaller again if it need not, for a hand is now fast and now slow.
      const both = need.map((n, i) => Math.max(n, bleed[i]));
      bleed = (isLarge(both) ? need : both).map((n) => 64 * Math.ceil(n / 64));
      for (const name of ['sharp', 'spread']) {
        sheets[name]?.release();
        delete sheets[name];
      }
    }
    // Only what is needed is drawn, unless it is too little.
    need = cut ? bleed : need.map(Math.ceil);
    gl.scissor(bleed[0] - need[0], bleed[1] - need[1], full[0] + 2 * need[0], full[1] + 2 * need[1]);
    within(() => shown.sharp(wide('sharp'), { ...held, ...looking(look), bleed: inPixels(look.size), lines: +lines }));
  }
  function within(draw) {
    gl.enable(gl.SCISSOR_TEST);
    draw();
    gl.disable(gl.SCISSOR_TEST);
  }

  // The ways to eight moments, four over one step and four over the next.
  const eight = (came, first) => [0, 1].flatMap((step) => [0, 1, 2, 3].flatMap((i) => came(first + step + i / 3)));

  /** Expose it onto the board, or into light for a retina. `how` is a shutter as aim.js sets it. */
  function expose(look, how, { seam, light }) {
    const { ahead, stretch, soft, gap, layer, crisp, reach, whole, eye } = how;
    const taps = Math.min(most, how.moments);
    const inner = Math.min(most, Math.ceil(how.moments / taps));
    const around = inPixels(look.size);
    const values = { ...looking(look), gap, seam, around, cut: +cut, sharp: wide('sharp') };
    // The first pass spreads the light of each place over the gap between two taps of the second.
    if (inner > 1)
      within(() =>
        shown.shutter(wide('spread'), {
          ...{ ...values, light: values.sharp, bleed: around, taps: inner, last: 0, layer: 0, slack: reach + whole / 2 + 2 },
          ...{ way: eight((t) => wayOf(how.along, t), -1), first: -1, centre: -0.5, stretch: stretch / taps, soft: 0 },
        }),
      );
    const place = light ? sheet('shown') : sheet('board', 'RGBA8');
    const edge = crisp ? Math.hypot(...eye) + 2 : 0;
    shown.shutter(crisp ? sheet('smeared', 'RGBA16F') : place, {
      ...{ ...values, light: inner > 1 ? wide('spread') : values.sharp, bleed: [0, 0], taps, layer, slack: edge },
      ...{ way: eight(how.came, ahead ? -1 : 0), first: ahead ? -1 : 0, centre: how.centre, stretch, soft },
      last: +(!light && !crisp),
    });
    if (!crisp) return;
    const [x, y] = [eye[0] / look.size[0] / 2, eye[1] / look.size[1] / 2];
    // A smeared picture needs fewer moments than a sharp one.
    const n = Math.min(64, momentsFor(stretch < 1 || layer || gap ? edge : edge / 4));
    crispen(place, { light: sheets.smeared, way: [-x, y, x, -y], taps: n, crisp, seam, size: look.size, lens: look.lens, last: +!light });
  }
  /** Put the board on the screen, with dots at [x, y, strength]. */
  function present({ size }, dots) {
    const all = Array.from({ length: spots }, (_, i) => dots[i] ?? [-99, -99, 0]);
    put(null, { board: sheet('board', 'RGBA8'), size, dots: all.flat() });
  }

  // ---- what an eye adds up

  function clear() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet('sum', 'RGBA16F').buffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  /** Add the picture that has just been exposed into light, while the eye goes from one place to another in pixels. */
  function add({ size, lens }, from, to, share, seam) {
    const spot = ([x, y]) => [x / size[0], -y / size[1]];
    const taps = Math.min(200, momentsFor(Math.hypot(to[0] - from[0], to[1] - from[1])));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    collect(sheets.sum, { light: sheet('shown'), way: [...spot(from), ...spot(to)], taps, share, seam, size, lens });
    gl.disable(gl.BLEND);
  }
  const sum = () => develop(sheet('board', 'RGBA8'), { light: sheets.sum });

  return { gl, show, resize, flow, sharp, expose, present, clear, add, sum };
}
