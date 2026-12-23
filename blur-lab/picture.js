// From the ink to the screen: the fluid, one sharp picture of it as light, and a shutter over that picture.
//
// A shutter reads the sharp picture along the way that the pattern came. A point that stood at this pixel a while ago
// has gone on since, and is now somewhere else in the same picture. So one drawing serves every moment.
//
// Each side is exposed onto its part of a board when it gets a picture. The board goes to the screen at every refresh,
// with the dots on it, which are never blurred.
import { compute } from '../mini/compute.js';
import jets from '../mini/prints/jets.js';
import { gpu } from '../mini/render/gpu.js';
import { joined, wayOf } from './flow.js';
import { momentsFor } from './shutter.js';

const most = 16; // taps in a pass. A long smear takes two passes, and has up to 256 moments.
const spots = 7; // dots to look at

// The lens is in CSS pixels, y down. In the conformal picture it has its center at the origin, and there the plane
// has half the usual scale. A spot is a place in a texture.
const lensGLSL = `
  uniform vec2 size;
  uniform vec3 lens;
  uniform float dpr;
  const float HALF = curvature < 0. ? 1. : .5;
  vec2 through(vec2 spot) { return (vec2(spot.x,1.-spot.y)*size-lens.xy)*vec2(1.,-1.)/lens.z*HALF; }
  vec2 onto(vec2 w) { vec2 at = (lens.xy+w*vec2(1.,-1.)*lens.z/HALF)/size; return vec2(at.x,1.-at.y); }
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
  struct Sample { vec3 p; vec2 xy, uv, clock; float phase, shift, hand, pixel, edge; };
  uniform int lines;
  PRINT
  // The walls in gray, two pixels wide. Near a rim they thin out before they run together.
  vec3 wall(Sample s) {
    float w = min(1.1*dpr,.09/s.pixel);
    return vec3(.78*(1.-smoothstep(w-.6,w+.6,s.edge/s.pixel))*min(1.,w));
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
    s.p = fold(frame,way,s.edge);
    vec4 there = act(copy,way);
    s.pixel = 2.*HALF/(lens.z*dpr*(1.+curvature*dot(w,w))*inradius);
    s.edge = edgeDistance(s.edge)/inradius;
    s.xy = tangent(local*s.p);
    s.uv = toPage(project(s.p));
    s.shift = there.x; s.clock = there.yz; s.hand = there.w; s.phase = 0.;
    result = vec4(cover*lightOf(lines == 1 ? wall(s) : paint(s)),1.);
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
  uniform int taps, inner, last, alike;
  uniform vec4 home;               // from the cell to the view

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
  vec3 still;
  vec3 smear(sampler2D picture, float from, float open, int n) {
    float skip = open/float(n), fade = max(1e-6,open*soft/(1.+soft));
    vec4 sum = vec4(0.);
    vec2 before = place(from-.5*skip);
    for (int i = 0; i < n; i++) {
      float t = (float(i)+.5)*skip, share = min(1.,min(t,open-t)/fade);
      vec2 spot = place(from+t);
      if (alike == 0) {
        // What comes in from beyond the window is not in the picture, and the rest has to do. A tap that comes near the
        // edge counts less and less, or its neighbors would show as a comb there.
        vec2 left = min(spot,1.-spot)/max(abs(spot-before),1e-5);
        share *= clamp(min(left.x,left.y),0.,1.);
      }
      sum += share*vec4(textureLod(picture,spot,0.).rgb,1.);
      before = spot;
    }
    return sum.a > 1e-3 ? sum.rgb/sum.a : still;
  }
  bool inside(vec2 spot) { vec2 edge = .75/(size*dpr); return spot == clamp(spot,edge,1.-edge); }
  // From the conformal picture to places in a texture.
  mat4x2 onto(mat4x2 m) {
    vec2 scale = lens.z/HALF/size;
    return mat4x2(onto(m[0]),m[1]*scale,m[2]*scale,m[3]*scale);
  }

  void main() {
    if (beyond(vec2(uv.x,1.-uv.y)*size-lens.xy,slack)) discard;
    vec2 w = through(uv);
    near = cubic(0,w);
    far = cubic(4,w);
    // The way over one step, in pixels, says how long this place is exposed.
    float pace = 2.*length(near[1]+near[3])*lens.z/HALF;
    float open = stretch*max(0.,1.-gap/max(pace,1e-3)), reach = open*pace*dpr, from = centre*open;
    vec2 middle = place(from+.5*open);
    mat4x2 one = near, two = far;
    near = onto(near);
    far = onto(far);
    still = textureLod(sharp,onto(middle),0.).rgb;
    vec3 mean = still;
    if (reach > .2) {
      if (alike == 0 || inside(onto(middle)) && inside(place(from)) && inside(place(from+open))) mean = smear(light,from,open,taps);
      else {
        // A way that leaves the screen has a twin in the copy of the cell round the middle of the view, and
        // the whole of it is read there. What the first pass did there goes another way, so do that here too.
        vec4 fresh = here, twin = stood(middle);
        float edge;
        fold(twin,fresh,edge);
        twin = after(home,copy.w,twin);
        twin /= length(twin.xy);
        vec2 turn = times(twin.xy,twin.xy), flip = vec2(1.,fresh.w < 0. ? -1. : 1.);
        for (int i = 0; i < 4; i++) {
          vec2 shift = i > 0 ? vec2(0.) : middle, more = i > 0 ? vec2(0.) : times(twin.zw,twin.xy);
          near[i] = times(turn,(one[i]-shift)*flip)+more;
          far[i] = times(turn,(two[i]-shift)*flip)+more;
        }
        near = onto(near);
        far = onto(far);
        mean = smear(sharp,from,open,taps*inner);
      }
      mean = mix(still,mean,smoothstep(.2,1.2,reach));
    }
    mean = mix(mean,still,layer);
    result = last == 1 ? inked(mean) : vec4(mean,1.);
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
    vec4 lost = along();
    mean = max(vec3(0.),mean+crisp*(mean-lost.rgb/max(lost.a,.01)));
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
  // Some of the pictures do not reach what is near an edge of the window. A sum of the others would show steps there.
  void main() { vec4 sum = texture(light,uv); result = inked(sum.a > .985 ? sum.rgb/sum.a : vec3(0.)); }`;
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
  let shown; // the surface, its fluid and the passes made for it
  let ink;
  let sheets = {};

  /** Take up a surface. Its fluid starts anew. */
  function show(scene, tc) {
    const [memory, passes] = [gpu(canvas), gpu(canvas)];
    try {
      const constants = { ...scene.uniforms(tc), ...jets.uniforms(scene, tc) };
      const looking = scene.glsl + lensGLSL;
      const next = {
        ...{ scene, memory, passes },
        // On the plane any copy of the cell can stand for another, unless they differ in color or time.
        alike: !scene.G.curvature && tc.n * tc.m === 1,
        fluid: jets.create(memory, scene, run, tc),
        sharp: passes.pass(looking + sharpGLSL.replace('PRINT', jets.glsl), constants),
        shutter: passes.pass(looking + shutterGLSL, constants),
      };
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

  function resize(size, dpr) {
    const [width, height] = size.map((n) => Math.round(n * dpr));
    if (canvas.width === width && canvas.height === height) return;
    [canvas.width, canvas.height] = [width, height];
    for (const field of Object.values(sheets)) field.release();
    sheets = {};
  }
  const sheet = (name, format = 'SRGB8_ALPHA8') => (sheets[name] ??= view.field(canvas.width, canvas.height, { format }));

  /** Let the ink go on for so many seconds. */
  function flow(delta, { lens, dpr }) {
    ink = shown.fluid.advance({ delta, view: { paused: false }, scale: (lens[2] * dpr) / (shown.scene.G.curvature ? 2 : 1) });
  }
  const looking = ({ size, dpr, lens, pose }) => ({ size, dpr, lens, camera: shown.scene.G.spinor(pose.matrix), copy: pose.copy });

  /** Draw the sharp picture of a view. */
  function sharp(look, lines) {
    const { grid, solved, ...held } = ink;
    shown.sharp(sheet('sharp'), { ...held, ...looking(look), lines: +lines });
  }

  // Where a place is now that stood here at each of eight moments, past an eye. `lead` is how many steps before now the
  // eye was here: none, or half a step after it in a picture made ahead.
  const thirds = [0, 1 / 3, 2 / 3, 1];
  function moments({ own, now, before }, round, lead = 0) {
    const back = wayOf(own, lead);
    const steps = round
      ? [-1, 0].map((from) => thirds.map((t) => joined(back, wayOf(now, from + t))))
      : [thirds.map((t) => wayOf(now, t)), thirds.map((t) => joined(wayOf(now), wayOf(before, t)))];
    return steps.flat(2);
  }

  /** Expose it onto the board, or into light for a retina. `how` is a shutter as aim.js sets it. */
  function expose(look, how, { seam, light }) {
    const { ahead, length, soft, gap, layer, crisp, reach, whole, eye } = how;
    const { G } = shown.scene;
    const taps = Math.min(most, how.moments);
    const inner = Math.min(most, Math.ceil(how.moments / taps));
    const stretch = length * (1 + soft);
    const values = {
      ...looking(look),
      ...{ gap, seam, inner, sharp: sheet('sharp'), home: G.spinor(G.inverse(look.pose.matrix)) },
      alike: +shown.alike,
    };
    // The first pass spreads the light of each place over the gap between two taps of the second.
    if (inner > 1)
      shown.shutter(sheet('spread'), {
        ...{ ...values, light: values.sharp, taps: inner, inner: 1, last: 0, layer: 0, slack: reach + whole / 2 + 2 },
        ...{ way: moments(how, true), first: -1, centre: -0.5, stretch: stretch / taps, soft: 0 },
      });
    const place = light ? sheet('shown') : sheet('board', 'RGBA8');
    const edge = crisp ? Math.hypot(...eye) + 2 : 0;
    shown.shutter(crisp ? sheet('smeared', 'RGBA16F') : place, {
      ...{ ...values, light: inner > 1 ? sheet('spread') : values.sharp, taps, layer, slack: edge, last: +(!light && !crisp) },
      ...{ way: moments(how, ahead, -0.5), first: ahead ? -1 : 0, centre: ahead ? -0.5 : 0, stretch, soft },
    });
    if (!crisp) return;
    const [x, y] = [eye[0] / look.size[0] / 2, eye[1] / look.size[1] / 2];
    // A smeared picture needs fewer moments than a sharp one.
    const n = Math.min(64, momentsFor(length < 1 || layer || gap ? edge : edge / 4));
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
