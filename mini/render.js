// One record becomes one picture on the canvas. Run the simulation, draw the instant in the
// middle of the exposure, and spread its light over the way of the view.
import { chartGLSL, plane } from './charts.js';
import { pictureHz } from './clock.js';
import { lensGLSL } from './lens.js';
import { I3, apply, compose, mul, placeOf, transpose } from './math.js';
import { finenessAfter } from './render/fineness.js';
import { gpu } from './render/gpu.js';
import marks from './render/marks.js';
import smearGLSL, { seenElsewhere } from './render/smear.js';
import { stopwatch } from './render/stopwatch.js';
import { homeGLSL, latticeOf, lay, layout, swatchGLSL } from './render/swatch.js';

// From 3000 pixels a second on, on a dense screen, the passes before the last one draw half as
// many pixels, or a flick would take longer than there is time. The blur is then far longer than
// such a pixel. What they show is as wide as in the whole picture, so nothing gets darker or
// thinner.
const swift = 3000 / pictureHz;
const coarse = 0.7;
// How many pixels of the picture two places on the way of a point may be apart in the end.
// With three a fine comb shows at the rim of a still, but the app needs a pass less now and then.
const close = pictureHz > 60 ? 3 : 2;

// Both kinds of pass look through a lens.
const lookGLSL = `${lensGLSL}
  uniform int more; // another pass follows, and takes light`;

// What a print or a mark may know about one point of the picture. A print gets the point
// in the cell, never its place on the screen.
const sampleGLSL = `
  uniform float dpr;
  uniform float open; // how far a clock goes in the exposure, in periods
  struct Sample {
    vec3 p;            // the point, folded into the cell
    vec2 xy, uv;       // p in the tangent plane at the center, p on the page of a texture
    vec2 clock;        // the delay of this copy in periods, and the direction of its time
    float phase;       // its own clock, modulo one
    float shift, hand; // of its inks in turns, and the side it shows
    float pixel;       // its footprint, in cell inradii
    // For the marks: the steps from p for a CSS pixel of the screen, and the motion that
    // takes the model of the chart to the cell.
    vec3 right, up;
    mat3 view;
  };
  const vec3 paper = vec3(19.,19.,23.) / 255.;`;

// Everything visible at one instant, including marks and the chart edge. The view has a camera, a
// lens and the copy that the camera stands in.
//
// A float has seven digits, too few for a point far out. So what folds is the frame that
// stands at the pixel.
const pictureGLSL = ({ far, swatch }) => `
  uniform mat3 base; // what the numbers of the walls and the camera are seen from
  uniform vec4 camera, tile;
  uniform float time;
  uniform float fine; // the size of this pass beside that of the canvas
  ${far ? homeGLSL : ''} ${swatch ? swatchGLSL : ''}
  void main() {
    vec2 z = through();
    vec3 q = toModel(z,ball);
    vec2 right = fine*within(q,dFdx(q)), up = fine*within(q,dFdy(q));
    float rim = chartEdge(z)*lens.z;
    if (rim < 0.) { result = vec4(0.,0.,0.,1.); return; }
    vec4 frame = after(camera,tile.w,stand(q)), copy = tile;
    ${far ? 'comeHome(frame,copy);' : ''}
    Sample s;
    fold(frame,copy);
    mat3 there = base*matrixOf(frame,copy.w);
    s.p = there[2];
    s.right = there*vec3(dpr*right,0.); s.up = there*vec3(dpr*up,0.);
    s.view = there*matrixOf(undo(stand(q)),1.);
    s.pixel = sqrt(max(1e-12,.5*(dot(right,right)+dot(up,up))))/inradius;
    s.xy = tangent(local*s.p);
    s.uv = toPage(project(s.p));
    s.shift = copy.x; s.clock = copy.yz; s.hand = copy.w;
    s.phase = fract(s.clock.x + s.clock.y*time/PERIOD);
    vec3 color = mark(s,${swatch ? 'paintSmall(s,q)' : 'paint(s)'});
    color = min(1.,rim*dpr)*mix(border,color,smoothstep(.25,1.45,rim));
    result = vec4(more == 1 ? lightOf(color) : color,1.);
  }`;

// The walls and the camera as seen from halfway between the middle of the cell and the
// eye, worked out in doubles. Far out in a long cell the numbers stay small at both ends.
function halfway({ G, walls, normals, center }, matrix) {
  const base = G.lift(G.mix(center, placeOf(matrix), 0.5));
  const back = G.inverse(base);
  return {
    base,
    camera: G.spinor(mul(back, matrix)),
    walls: normals.flatMap((n) => apply(transpose(base), n)),
    inward: walls.flatMap((w) => G.spinor(compose(back, w.inward, base))),
  };
}

export function renderer(canvas, rebuilt) {
  const programs = {}; // all that the page has had built, by their text
  const { gl, offscreen, field, mipmap } = gpu(canvas); // of the sheets that serve every view
  const watch = stopwatch(gl);
  let current = {};
  let small; // whether the passes before the last one draw fewer pixels
  let sheet; // the swatch
  // Another chart replaces only the shaders of the display. Another assignment of
  // colors or times changes the neighbors in the atlas and restarts the fluid.
  function configure({ scene, print, chart, tc }) {
    const restart = scene !== current.scene || print !== current.print || tc !== current.tc;
    // A chart is told by its id, for every state has a chart object of its own.
    if (!restart && chart.id === current.chart) return;
    const owner = gpu(canvas, programs);
    const looking = (chart) => scene.glsl + chartGLSL(chart) + lookGLSL;
    const lattice = chart.far && latticeOf(scene, tc);
    const known = { ...scene.uniforms(tc), ...chart.uniforms, ...lattice };
    const values = { ...known, ...print.uniforms?.(scene, tc), ...marks.uniforms(scene) };
    const painting = sampleGLSL + print.glsl + marks.glsl(scene);
    const pass = (chart, swatch) =>
      owner.pass(looking(chart) + painting + pictureGLSL({ far: lattice, swatch }), values);
    try {
      const next = {
        scene,
        print,
        tc,
        chart: chart.id,
        pass: pass(chart, lattice),
        swatch: lattice && { repeat: lattice.repeat, pass: pass(plane) },
        smear: owner.pass(looking(chart) + smearGLSL, known),
        simulation: restart ? print.create?.(owner, scene, tc) : current.simulation,
        memory: restart ? owner : current.memory, // which has the fields of the simulation
        before: [], // the last pictures of this view, of which more is known later
        fineness: 1, // that it has come to
        ground: I3, // where the swatch lies
      };
      // A shader that fails leaves the last view alone.
      owner.build();
      if (restart) current.memory?.dispose();
      current = next;
    } catch (error) {
      owner.dispose();
      throw error;
    }
    rebuilt();
  }

  // Add what the record cannot know before: how far a solve is, the sizes, and the
  // work of the graphics card, of which more is known later. At rest that is the last one's.
  function draw(picture) {
    let drawn;
    const work = watch.time(() => (drawn = paint(picture)));
    picture.work = drawn ? work : current.before.at(-1).work;
    if (drawn) current.before = [...current.before, picture].slice(-3 * pictureHz);
  }
  function paint(picture) {
    const { pose, size, time, smear } = picture;
    const { matrix, copy: tile, ball, center, radius } = pose;
    const lens = [...center, radius];
    const { scene, simulation } = current;
    const fineness = finenessAfter(current.before);
    // Go there by a little at every picture, for the eye sees a leap.
    current.fineness = Math.max(fineness, current.fineness - 0.02);
    const ratio = Math.min(devicePixelRatio, 2.5);
    const dpr = current.fineness * ratio;
    // Not to and fro at every other picture of a hand that goes at about that speed.
    small = ratio > 1 && picture.step > (small ? 0.7 : 1) * swift;
    const fine = small ? coarse : 1;
    const scale = dpr * picture.scale;
    const { grid, solved, anew, wet, ...uniforms } = simulation?.({ ...picture, scale }) ?? {};
    const [width, height] = size.map((n) => Math.round(n * dpr));
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const { drawingBufferWidth: renderW, drawingBufferHeight: renderH } = gl;
    Object.assign(picture, { solved, wet, fineness, gpu: { ...grid, renderW, renderH } });
    // At rest the picture that is on the screen stays there, and the card can rest too. But draw
    // it once a second, for a browser may lose it while the page is out of sight.
    const second = Math.floor(picture.now / 1000);
    const still = !picture.active && JSON.stringify([pose, picture.uniforms, size, dpr, second]);
    if (still && still === current.still && !anew) return false;
    current.still = still;
    // More passes spread the light over the way, from short steps to long ones. The last fills the canvas.
    const passes = smear(close / dpr).map((pass) => seenElsewhere(scene.G, pose, pass));
    const sheets = passes.map((_, i) => offscreen(fine)[i % 2]); // what each of them reads
    // Both programs are offered all of this, and take by name what they read.
    const values = { ...uniforms, ...picture.uniforms, ball, tile, time };
    const all = { ...values, ...halfway(scene, matrix), ...cutSwatch(values, picture), size, dpr, lens };
    const show = (target) => current.pass(target, { ...all, fine: target ? fine : 1, more: target ? 1 : 0 });
    const spread = (target, pass, light) =>
      current.smear(target, { ...all, ...pass, light, more: target?.buffer ? 1 : 0 });
    if (!current.before.length) warm(show, spread, lens);
    show(sheets[0]);
    passes.forEach((pass, i) => spread(sheets[i + 1], pass, sheets[i]));
    return true;
  }
  // The swatch of this moment, for a chart that needs one. The same shader draws it as in the flat chart.
  function cutSwatch(values, { pose, home }) {
    if (!current.swatch) return;
    const { repeat, pass } = current.swatch;
    const { width, height, ...lens } = layout(repeat, current.scene.inradius);
    sheet = field(width, height, { mipmaps: true, repeats: true }, sheet);
    const ground = (current.ground = lay(current.ground, repeat, pose, home));
    const plain = { show: 0, highlight: 0, dpr: 1, fine: 1, more: 1 };
    pass(sheet, { ...values, ...halfway(current.scene, ground), ...plain, ...lens });
    mipmap(sheet);
    return { swatch: sheet, onto: mul(current.scene.G.inverse(ground), pose.matrix) };
  }
  // A card builds a pass for each kind of target when it first draws there, which can take
  // a tenth of a second. Do that with the first picture and not under the first touch. One
  // pixel does. The smaller sheets, for a flick, are made here too.
  function warm(show, spread, lens) {
    const still = { lenses: lens, turns: I3, balls: I3, places: 1, share: [0, 0, 0, 0] };
    const pixel = { width: 1, height: 1 }; // of a sheet, or of the canvas, which has no buffer
    const [[one, two]] = [1, coarse].map(offscreen);
    show({ ...one, ...pixel });
    spread({ ...two, ...pixel }, still, one);
    spread(pixel, still, two);
  }
  return { configure, draw, poll: watch.poll };
}
