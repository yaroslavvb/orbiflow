import { chartShader } from './charts.js';
import { gpu } from './render/gpu.js';
import marks from './render/marks.js';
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
// The picture is the mean light of the instants in one exposure.
const picture = `
  uniform float time;
  uniform vec2 size;
  uniform int count;
  uniform mat3 camera[${maxSamples}];
  uniform vec3 lens[${maxSamples}];
  uniform vec4 copies[${maxSamples}];
  vec3 shade(vec2 xy, int i) {
    vec2 z = (xy-lens[i].xy)*vec2(1.,-1.)/lens[i].z;
    vec3 q = projectScreen(z), dx = dFdx(q), dy = dFdy(q);
    float rim = boundary(z)*lens[i].z;
    if (rim < 0.) return vec3(0.);
    Sample s;
    float step2 = dot(dx.xy,dx.xy)+dot(dy.xy,dy.xy)+curvature*(dx.z*dx.z+dy.z*dy.z);
    s.pixel = sqrt(max(1e-12,step2*.5))/cellScale;
    s.tile = camera[i]*q;
    vec4 copy = copies[i];
    s.p = fold(s.tile,copy,s.wall,s.edge,s.transform);
    s.edge = edgeDistance(s.edge)/cellScale;
    s.xy = tangent(local*s.p);
    s.uv = grid(project(s.p));
    s.ink = copy.x; s.clock = copy.yz; s.parity = copy.w;
    s.phase = fract((copy.z*time + PERIOD*copy.y)/PERIOD);
    return min(1.,rim*dpr)*mix(vec3(.32,.38,.37),mark(s,paint(s)),smoothstep(.25,1.45,rim));
  }
  void main() {
    vec2 xy = vec2(uv.x,1.-uv.y)*size;
    vec3 light = vec3(0.);
    for (int i = 0; i < count; i++) {
      vec3 c = shade(xy,i);
      light += c*c;
    }
    result = vec4(sqrt(light/float(count)),1.);
  }`;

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
          [scene.glsl, chartShader(projection), sample, field.glsl, marks.glsl, picture].join('\n'),
          { ...scene.uniforms(tc), ...field.setup?.(scene, tc), ...marks.setup(scene, display) },
        ),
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
    const { views, size, time, exposure, layers } = frame;
    const { display, simulation } = current;
    const dpr = run('display', { size, ratio: devicePixelRatio }, (w) => Math.min(w.ratio, 2.5));
    const { grid, ...textures } = simulation?.advance({ ...frame, scale: dpr * frame.scale }) ?? {};
    const [width, height] = size.map((n) => Math.round(n * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    current.pass(null, {
      ...textures,
      ...frame.uniforms,
      ...layers[1],
      size,
      dpr,
      time,
      count: exposure.samples,
      camera: views.map((v) => v.matrix),
      lens: views.flatMap((v) => [...v.center, v.radius]),
      copies: views.flatMap((v) => v.copy),
    });
    const { drawingBufferWidth: renderW, drawingBufferHeight: renderH } = display.gl;
    frame.gpu = { ...grid, renderW, renderH };
  }
  return { configure, draw, look: watch.look };
}
