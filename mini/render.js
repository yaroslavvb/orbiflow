// One record becomes one picture on the canvas. Run the simulation, draw an instant of the
// exposure, or a few, and spread their light over the way of the view.
import { chartGLSL } from './charts.js';
import { pictureHz } from './clock.js';
import { I3, apply, compose, mul, placeOf, transpose } from './math.js';
import { gpu } from './render/gpu.js';
import marks from './render/marks.js';
import smearGLSL from './render/smear.js';
import { stopwatch } from './render/stopwatch.js';
import { counting, maxInstants } from './shutter.js';

// From 3000 pixels a second on, on a dense screen, the passes before the last one draw half as
// many pixels, or a flick would take longer than there is time. The blur is then far longer than
// such a pixel. What they show is as wide as in the whole picture, so nothing gets darker or
// thinner.
const swift = 3000 / pictureHz;
const coarse = 0.7;
// How many pixels of the screen two places on the way of a point may be apart in the end.
// With three a fine comb shows at the rim of a still, but the app needs a pass less now and then.
const close = pictureHz > 60 ? 3 : 2;

// Both passes look through a lens, with a center and a radius in CSS pixels, and
// find the place in the chart that a pixel shows. The last one develops the light, so
// whatever is to lie over the whole picture belongs there.
const lensGLSL = `
  uniform vec2 size;
  vec2 through(vec3 lens) { return (vec2(uv.x,1.-uv.y)*size-lens.xy)*vec2(1.,-1.)/lens.z; }
  vec4 develop(vec3 light) { return vec4(colorOf(light),1.); }`;

// What a print or a mark may know about one point of the picture. A print gets the point
// in the cell, never its place on the screen.
const sampleGLSL = `
  uniform float dpr;
  struct Sample {
    vec3 p;            // the point, folded into the cell
    vec2 xy, uv;       // p in the tangent plane at the center, p on the page of a texture
    vec2 clock;        // the delay of this copy in periods, and the direction of its time
    float phase;       // its own clock, modulo one
    float shift, hand; // of its inks in turns, and the side it shows
    float pixel;       // its footprint, in cell inradii
    // For the marks: the steps from p for a CSS pixel of the screen, the motion that takes
    // the model of the chart to the cell, and the place in the chart with the radius of the view.
    vec3 right, up;
    mat3 view;
    vec3 spot;
  };
  const vec3 paper = vec3(19.,19.,23.) / 255.;`;

// Everything visible at one instant, including marks and the chart edge.
// The picture is the mean light of the instants in one exposure. An instant
// has a camera and a lens, the copy the camera stands in, a share of the light
// and a time.
//
// A float has seven digits, too few for a point far out. So what folds is the frame that
// stands at the pixel. From one instant to the next a point hardly moves in the cell, and
// folds on from there. One that has gone far starts anew, before its rounding grows.
//
// Most prints ask for one instant, and a shader that knows it is faster. On its way to the
// screen that one is not made light and back.
const pictureGLSL = (most) => `
  uniform int count;
  uniform mat3 base; // what the numbers of the walls and the cameras are seen from
  uniform vec4 camera[${most}], copies[${most}];
  uniform vec3 lens[${most}];
  uniform vec2 instants[${most}];
  uniform int more; // another pass follows, and takes light
  uniform float fine; // the size of this picture beside that of the screen
  vec4 frame, way, last = vec4(0.);
  vec3 shade(int i) {
    vec2 z = through(lens[i]);
    vec3 q = toModel(z);
    vec2 right = fine*within(q,dFdx(q)), up = fine*within(q,dFdy(q));
    float rim = chartEdge(z)*lens[i].z;
    if (rim < 0.) return vec3(0.);
    vec4 start = after(camera[i],copies[i].w,stand(q)), gone = after(undo(last),1.,start);
    float far = dot(gone,gone);
    if (far > .5 && far < 3.) frame = after(frame,way.w,gone);
    else { frame = start; way = here; }
    last = start;
    Sample s;
    fold(frame,way);
    vec4 copy = act(copies[i],way);
    mat3 there = base*matrixOf(frame,copy.w);
    s.p = there[2];
    s.right = there*vec3(dpr*right,0.); s.up = there*vec3(dpr*up,0.);
    s.view = there*matrixOf(undo(stand(q)),1.);
    s.spot = vec3(z,lens[i].z);
    s.pixel = sqrt(max(1e-12,.5*(dot(right,right)+dot(up,up))))/inradius;
    s.xy = tangent(local*s.p);
    s.uv = toPage(project(s.p));
    s.shift = copy.x; s.clock = copy.yz; s.hand = copy.w;
    s.phase = fract((copy.z*instants[i].y + PERIOD*copy.y)/PERIOD);
    return min(1.,rim*dpr)*mix(vec3(.32,.38,.37),mark(s,paint(s)),smoothstep(.25,1.45,rim));
  }
  void main() {
    if (${most} == 1) { vec3 color = shade(0); result = vec4(more == 1 ? lightOf(color) : color,1.); return; }
    vec4 light = vec4(0.);
    for (int i = 0; i < count; i++) light += instants[i].x*vec4(lightOf(shade(i)),1.);
    light /= light.a;
    result = more == 1 ? light : develop(light.rgb);
  }`;

// The walls and the cameras as seen from halfway between the middle of the cell and the
// eye, worked out in doubles. Far out in a long cell the numbers stay small at both ends.
function halfway({ G, walls, center }, views) {
  const eye = placeOf(views[0].matrix);
  const base = G.lift(G.mix(center, eye, 0.5));
  const back = G.inverse(base);
  return {
    base,
    camera: views.flatMap((v) => G.spinor(mul(back, v.matrix))),
    walls: walls.flatMap((w) => apply(transpose(base), w.normal)),
    inward: walls.flatMap((w) => G.spinor(compose(back, w.inward, base))),
  };
}

export function renderer(canvas, run, rebuilt) {
  const programs = {}; // all that the page has had built, by their text
  const watch = stopwatch(gpu(canvas).gl);
  let current = {};
  let small; // whether the passes before the last one draw fewer pixels
  // Another chart replaces only the shaders of the display. Another assignment of
  // colors or times changes the neighbors in the atlas and restarts the fluid.
  function configure({ scene, print, chart, tc }) {
    const inputs = { scene, print: print.id, chart: chart.id, shifts: tc.shifts };
    const changed = (...keys) => keys.some((k) => inputs[k] !== current[k]);
    const restart = changed('scene', 'print', 'shifts');
    if (!restart && !changed('chart')) return;
    const display = gpu(canvas, programs);
    const memory = restart ? gpu(canvas, programs) : current.memory;
    const looking = [scene.glsl, chartGLSL(chart), lensGLSL];
    const instants = pictureGLSL(print.instants ? maxInstants : 1);
    const values = { ...scene.uniforms(tc), ...print.uniforms?.(scene, tc), ...marks.uniforms(scene) };
    const code = [...looking, sampleGLSL, print.glsl, marks.glsl(scene), instants];
    let next;
    try {
      next = {
        ...inputs,
        display,
        memory,
        pass: display.pass(code.join('\n'), values),
        smear: display.pass([...looking, smearGLSL].join('\n')),
        simulation: restart ? print.create?.(memory, scene, run, tc) : current.simulation,
      };
      // A shader that fails leaves the last view alone.
      memory.build();
      display.build();
    } catch (error) {
      display.dispose();
      if (restart) memory.dispose();
      throw error;
    }
    current.display?.dispose();
    if (restart) current.memory?.dispose();
    current = next;
    rebuilt();
  }

  // Give what the record cannot know before: how far a solve is, the sizes, and the
  // work of the graphics card, of which more is known later.
  function draw(picture) {
    let drawn;
    const work = watch.time(() => (drawn = paint(picture)));
    return { ...drawn, work };
  }
  function paint(picture) {
    const { views, size, time, delta, smear } = picture;
    const { scene, display, simulation } = current;
    const dpr = run('display', { size, ratio: devicePixelRatio }, (w) => Math.min(w.ratio, 2.5));
    // Not to and fro at every other picture of a hand that goes at about that speed.
    small = dpr > 1 && picture.step > (small ? 0.7 : 1) * swift;
    const fine = small ? coarse : 1;
    const scale = dpr * picture.scale;
    const { grid, solved, anew, ...uniforms } = simulation?.advance({ ...picture, scale }) ?? {};
    const [width, height] = size.map((n) => Math.round(n * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const { drawingBufferWidth: renderW, drawingBufferHeight: renderH } = display.gl;
    const done = { solved, gpu: { ...grid, renderW, renderH } };
    // At rest the picture that is on the screen stays there, and the card can rest too.
    const still = !picture.active && JSON.stringify([views, picture.uniforms, size, dpr]);
    if (still && still === current.still && !anew) return done;
    current.still = still;
    // More passes spread the light over the way, from short steps to long ones.
    const passes = smear(close / dpr);
    const sheets = passes.length ? display.offscreen(fine) : [];
    const show = (target) =>
      current.pass(target, {
        ...uniforms,
        ...picture.uniforms,
        size,
        dpr,
        fine: target ? fine : 1,
        more: target ? 1 : 0,
        count: views.length,
        ...halfway(scene, views),
        lens: views.flatMap((v) => [...v.center, v.radius]),
        copies: views.flatMap((v) => v.copy),
        instants: views.flatMap((v) => [v.light, time - (delta && v.ago)]),
      });
    if (!current.warm) warm(show, picture.uniforms, views[0], size);
    show(sheets[0]);
    passes.forEach((pass, i) => {
      const target = i < passes.length - 1 ? sheets[(i + 1) % 2] : null;
      const more = target ? 1 : 0;
      current.smear(target, { ...picture.uniforms, ...pass, size, light: sheets[i % 2], more });
    });
    return done;
  }
  // A card builds a pass for each kind of target when it first draws there, which can take
  // a tenth of a second. Do that with the first picture and not under the first touch. One
  // pixel does.
  function warm(show, uniforms, { center, radius }, size) {
    const lens = [...center, radius];
    const still = { ...uniforms, size, lens, lenses: lens, turns: I3, places: 1, share: [0, 0, 0, 0] };
    const pixel = { width: 1, height: 1 };
    for (const fine of pictureHz > 60 ? [1, coarse] : [1]) {
      const [one, two] = current.display.offscreen(fine);
      show({ ...one, ...pixel });
      current.smear({ ...two, ...pixel }, { ...still, light: one, more: 1 });
      current.smear(pixel, { ...still, light: two, more: 0 });
    }
    current.warm = true;
  }
  return { configure, draw, choose: counting(run), poll: watch.poll };
}
