import { chartShader } from './charts.js';
import { folding } from './geometry.js';
import { apply, mul, transpose } from './math.js';
import { gpu } from './render/gpu.js';
import signs from './render/marks.js';
import smear from './render/smear.js';
import { stopwatch } from './render/stopwatch.js';
import { maxSamples } from './shutter.js';

// What a pattern or a mark may know about one point of the picture. It
// receives a point in its tile, never screen or device coordinates.
const sample = `
  struct Sample {
    vec3 tile, p;      // the point before and after folding into the cell
    vec2 xy, uv;       // p in the tangent plane at the center, p in a texture
    vec2 clock;        // time offset of this copy in periods, its direction
    float phase;       // its own clock, modulo one
    float pixel, edge; // footprint and distance to a wall, in cell inradii
    float parity, ink; // handedness and action on colors
    int wall;          // the nearest wall
    mat3 transform;    // from tile to p
  };
  const vec3 paper = vec3(19.,19.,23.) / 255.;`;

// Everything visible at one instant, including marks and the chart edge.
// The picture is the mean light of the instants in one exposure. An instant
// has a camera and a lens, the copy the camera stands in, a share of the light
// and a time. From one to the next a point hardly moves in its tile, so each
// folds on from the way that the last one took. Rounding grows along a way, so
// a far point folds from the start.
//
// The cameras and the walls are given as the first camera sees them, and eye
// takes that view back to the cell. A camera far out in a long cell would
// otherwise fold in numbers of thousands, and in the eight digits of the card
// the walls near the eye give each pixel a copy at random.
const picture = `
  uniform vec2 size;
  uniform int count;
  uniform mat3 eye, camera[${maxSamples}], nearCross[MAX_WALLS];
  uniform vec3 nearWalls[MAX_WALLS];
  uniform vec3 lens[${maxSamples}];
  uniform vec4 copies[${maxSamples}];
  uniform vec2 instants[${maxSamples}];
  uniform int more; // another pass follows, and takes light
  ${folding('foldNear', 'nearWalls', 'nearCross')}
  Way way = here;
  vec3 shade(vec2 xy, int i) {
    vec2 z = (xy-lens[i].xy)*vec2(1.,-1.)/lens[i].z;
    vec3 q = projectScreen(z), dx = dFdx(q), dy = dFdy(q);
    float rim = boundary(z)*lens[i].z;
    if (rim < 0.) return vec3(0.);
    Sample s;
    float step2 = dot(dx.xy,dx.xy)+dot(dy.xy,dy.xy)+curvature*(dx.z*dx.z+dy.z*dy.z);
    s.pixel = sqrt(max(1e-12,step2*.5))/cellScale;
    s.tile = camera[i]*q;
    if (s.tile.z > 20.) way = here;
    s.p = eye*foldNear(s.tile,way,s.wall,s.edge);
    s.tile = eye*s.tile;
    s.transform = eye*way.map;
    vec4 copy = act(copies[i],way.word);
    s.edge = edgeDistance(s.edge)/cellScale;
    s.xy = tangent(local*s.p);
    s.uv = grid(project(s.p));
    s.ink = copy.x; s.clock = copy.yz; s.parity = copy.w;
    s.phase = fract((copy.z*instants[i].y + PERIOD*copy.y)/PERIOD);
    return min(1.,rim*dpr)*mix(vec3(.32,.38,.37),mark(s,paint(s)),smoothstep(.25,1.45,rim));
  }
  void main() {
    vec2 xy = vec2(uv.x,1.-uv.y)*size;
    vec4 light = vec4(0.);
    for (int i = 0; i < count; i++) light += instants[i].x*vec4(lightOf(shade(xy,i)),1.);
    light /= light.a;
    result = more == 1 ? light : vec4(colorOf(light.rgb),1.);
  }`;

// The cameras and the walls as the first camera sees them, worked out in
// doubles.
function seen({ G, walls }, views) {
  const eye = views[0].matrix,
    back = G.inverse(eye);
  return {
    eye,
    camera: views.map((v) => mul(back, v.matrix)),
    nearWalls: walls.flatMap((w) => apply(transpose(eye), w.normal)),
    nearCross: walls.map((w) => mul(back, mul(w.matrix, eye))),
  };
}

export function renderer(canvas, run) {
  const watch = stopwatch(gpu(canvas).gl);
  let current = {};
  // A chart change replaces only the display shader. Another assignment of
  // colors or times changes the neighbors in the atlas and restarts the fluid.
  function configure({ scene, field, projection, tc }) {
    const inputs = { scene, field, projection, shifts: tc.shifts };
    const changed = (...keys) => keys.some((k) => inputs[k] !== current[k]);
    if (!changed('scene', 'field', 'projection', 'shifts')) return;
    const restart = changed('scene', 'field') || (field.create && changed('shifts'));
    const display = gpu(canvas),
      memory = restart ? gpu(canvas) : current.memory;
    let next;
    try {
      next = {
        ...inputs,
        display,
        memory,
        simulation: restart ? field.create?.(memory, scene, run, tc) : current.simulation,
        pass: display.pass(
          [scene.glsl, chartShader(projection), sample, field.glsl, signs.glsl, picture].join('\n'),
          { ...scene.uniforms(tc), ...field.setup?.(scene, tc), ...signs.setup(scene, display) },
        ),
        smear: display.pass([scene.glsl, chartShader(projection), smear].join('\n')),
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
  // Run the simulation and draw the picture. The record gets the work of the
  // graphics card, which is known later.
  function draw(frame) {
    frame.work = watch.time(() => paint(frame));
  }
  function paint(frame) {
    const { views, size, time, delta, marks, smear } = frame;
    const { display, simulation } = current;
    const dpr = run('display', { size, ratio: devicePixelRatio }, (w) => Math.min(w.ratio, 2.5));
    const { grid, solved, ...textures } = simulation?.advance({ ...frame, scale: dpr * frame.scale }) ?? {};
    const [width, height] = size.map((n) => Math.round(n * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    // A second pass closes the gaps with taps of a pixel and a half, or more
    // where a gap is very long.
    const taps = Math.min(40, Math.ceil(((smear?.pixels ?? 0) * dpr) / 1.5)),
      light = taps > 1 ? display.sheet(width, height) : null;
    current.pass(light, {
      ...textures,
      ...frame.uniforms,
      ...marks,
      size,
      dpr,
      count: views.length,
      more: light ? 1 : 0,
      ...seen(current.scene, views),
      lens: views.flatMap((v) => [...v.center, v.radius]),
      copies: views.flatMap((v) => v.copy),
      instants: views.flatMap((v) => [v.light, time - v.ago * delta]),
    });
    if (light) current.smear(null, { ...frame.uniforms, ...smear, light, size, taps });
    const { drawingBufferWidth: renderW, drawingBufferHeight: renderH } = display.gl;
    Object.assign(frame, { solved, gpu: { ...grid, renderW, renderH } });
  }
  return { configure, draw, look: watch.look };
}
