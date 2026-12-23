// One record becomes one picture on the canvas. Run the simulation, draw the instants
// of the exposure and smear the gaps between them.
import { chartGLSL } from './charts.js';
import { foldGLSL } from './fold.js';
import { apply, mul, transpose } from './math.js';
import { gpu } from './render/gpu.js';
import marks from './render/marks.js';
import smearGLSL from './render/smear.js';
import { stopwatch } from './render/stopwatch.js';
import { maxInstants } from './shutter.js';

// Both passes look through a lens, with a center and a radius in CSS pixels, and
// find the place in the chart that a pixel shows. The last one develops the light, so
// whatever is to lie over the whole picture belongs there.
const lensGLSL = `
  uniform vec2 size;
  vec2 through(vec3 lens) { return (vec2(uv.x,1.-uv.y)*size-lens.xy)*vec2(1.,-1.)/lens.z; }
  vec4 develop(vec3 light) { return vec4(colorOf(light),1.); }`;

// What a print or a mark may know about one point of the picture. It gets the point
// in the cell, never its place on the screen.
const sampleGLSL = `
  uniform float dpr;
  struct Sample {
    vec3 seen, p;      // the point as the first camera sees it, and folded into the cell
    vec2 xy, uv;       // p in the tangent plane at the center, p on the page of a texture
    vec2 clock;        // the delay of this copy in periods, and the direction of its time
    float phase;       // its own clock, modulo one
    float shift, hand; // of its inks in turns, and the side it shows
    float pixel, edge; // footprint and distance to a wall, in cell inradii
    int wall;          // the nearest wall
    mat3 transform;    // from seen to p
  };
  const vec3 paper = vec3(19.,19.,23.) / 255.;`;

// Everything visible at one instant, including marks and the chart edge.
// The picture is the mean light of the instants in one exposure. An instant
// has a camera and a lens, the copy the camera stands in, a share of the light
// and a time. From one to the next a point hardly moves in the cell, so each
// folds on from the way that the last one took. Rounding grows along a way, so
// a far point folds from the start.
//
// The cameras and the walls are given as the first camera sees them, the newest, and
// eye takes that view back to the cell. Far out in a long cell the numbers would
// otherwise run to thousands. A float of the card has seven digits, too few to tell on
// which side of a wall near the eye a pixel lies.
const pictureGLSL = `
  uniform int count;
  uniform mat3 eye, camera[${maxInstants}], seenInward[MAX_WALLS];
  uniform vec3 seenWalls[MAX_WALLS];
  uniform vec3 lens[${maxInstants}];
  uniform vec4 copies[${maxInstants}];
  uniform vec2 instants[${maxInstants}];
  uniform int more; // another pass follows, and takes light
  ${foldGLSL('foldSeen', 'seenWalls', 'seenInward')}
  Way way = here;
  vec3 shade(int i) {
    vec2 z = through(lens[i]);
    vec3 q = toModel(z), dx = dFdx(q), dy = dFdy(q);
    float rim = chartEdge(z)*lens[i].z;
    if (rim < 0.) return vec3(0.);
    Sample s;
    float step2 = dot(dx.xy,dx.xy)+dot(dy.xy,dy.xy)+curvature*(dx.z*dx.z+dy.z*dy.z);
    s.pixel = sqrt(max(1e-12,step2*.5))/inradius;
    s.seen = camera[i]*q;
    if (s.seen.z > 20.) way = here;
    s.p = eye*foldSeen(s.seen,way,s.wall,s.edge);
    s.transform = eye*way.map;
    vec4 copy = act(copies[i],way.copy);
    s.edge = edgeDistance(s.edge)/inradius;
    s.xy = tangent(local*s.p);
    s.uv = toPage(project(s.p));
    s.shift = copy.x; s.clock = copy.yz; s.hand = copy.w;
    s.phase = fract((copy.z*instants[i].y + PERIOD*copy.y)/PERIOD);
    return min(1.,rim*dpr)*mix(vec3(.32,.38,.37),mark(s,paint(s)),smoothstep(.25,1.45,rim));
  }
  void main() {
    vec4 light = vec4(0.);
    for (int i = 0; i < count; i++) light += instants[i].x*vec4(lightOf(shade(i)),1.);
    light /= light.a;
    result = more == 1 ? light : develop(light.rgb);
  }`;

// Those cameras and walls, worked out in doubles.
function seen({ G, walls }, views) {
  const eye = views[0].matrix;
  const back = G.inverse(eye);
  return {
    eye,
    camera: views.map((v) => mul(back, v.matrix)),
    seenWalls: walls.flatMap((w) => apply(transpose(eye), w.normal)),
    seenInward: walls.map((w) => mul(back, mul(w.inward, eye))),
  };
}

export function renderer(canvas, run) {
  const watch = stopwatch(gpu(canvas).gl);
  let current = {};
  // Another chart replaces only the shaders of the display. Another assignment of
  // colors or times changes the neighbors in the atlas and restarts the fluid.
  function configure({ scene, print, chart, tc }) {
    const inputs = { scene, print: print.id, chart: chart.id, shifts: tc.shifts };
    const changed = (...keys) => keys.some((k) => inputs[k] !== current[k]);
    const restart = changed('scene', 'print', 'shifts');
    if (!restart && !changed('chart')) return;
    const display = gpu(canvas);
    const memory = restart ? gpu(canvas) : current.memory;
    const looking = [scene.glsl, chartGLSL(chart), lensGLSL];
    let next;
    try {
      next = {
        ...inputs,
        display,
        memory,
        simulation: restart ? print.create?.(memory, scene, run, tc) : current.simulation,
        pass: display.pass([...looking, sampleGLSL, print.glsl, marks.glsl, pictureGLSL].join('\n'), {
          ...scene.uniforms(tc),
          ...print.uniforms?.(scene, tc),
          ...marks.uniforms(scene),
        }),
        smear: display.pass([...looking, smearGLSL].join('\n')),
      };
    } catch (error) {
      display.dispose();
      if (restart) memory.dispose();
      throw error;
    }
    current.display?.dispose();
    if (restart) current.memory?.dispose();
    current = next;
    return true;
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
    const scale = dpr * picture.scale;
    const { grid, solved, ...uniforms } = simulation?.advance({ ...picture, scale }) ?? {};
    const [width, height] = size.map((n) => Math.round(n * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    // More passes close the gaps, from short steps to long ones, until no two places are
    // more than two pixels apart. The light of two instants can differ. Then let one fade
    // into the other, a gap away, or else let it end where the next begins.
    const steps = [];
    let part = smear?.fades ? 1 / 2 : 1 / 3;
    for (let apart = 1; apart * smear?.pixels * dpr > 2; part /= 3) steps.unshift((apart = part));
    const sheets = steps.length ? display.offscreen(width, height) : [];
    current.pass(sheets[0] ?? null, {
      ...uniforms,
      ...picture.uniforms,
      size,
      dpr,
      count: views.length,
      more: steps.length ? 1 : 0,
      ...seen(scene, views),
      lens: views.flatMap((v) => [...v.center, v.radius]),
      copies: views.flatMap((v) => v.copy),
      instants: views.flatMap((v) => [v.light, time - v.ago * delta]),
    });
    steps.forEach((part, i) => {
      const last = i === steps.length - 1;
      current.smear(last ? null : sheets[(i + 1) % 2], {
        ...picture.uniforms,
        ...smear.over(part),
        size,
        light: sheets[i % 2],
        share: last && smear.fades ? 0.5 : 1,
        more: last ? 0 : 1,
      });
    });
    const { drawingBufferWidth: renderW, drawingBufferHeight: renderH } = display.gl;
    return { solved, gpu: { ...grid, renderW, renderH } };
  }
  return { configure, draw, poll: watch.poll };
}
