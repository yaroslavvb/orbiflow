import { gpu } from './gpu.js';
import { chartShader } from './charts.js';
import { marks, markings } from './marks.js';
import { maxSamples as samples } from './shutter.js';
import { TC_PERIOD } from './navigation/config.js';

const period = TC_PERIOD.toFixed(1);

// Everything visible at one instant, including marks and the chart edge.
// A field receives a point in its tile, never screen or device coordinates.
const sample = `
  struct Sample {
    vec3 tile, p;
    vec2 xy, uv;
    float time, phase, offset, direction, pixel, edge, parity, ink;
    int wall;
    mat3 transform;
  };
  uniform int showMarks, highlight;
  uniform float clockTime;
  uniform vec2 size;
  uniform int count;
  uniform mat3 camera[${samples}];
  uniform vec3 lens[${samples}];
  uniform vec4 copies[${samples}];

  int colorIndex(Sample s, int base) { return colorIndex(s.ink,base); }
`;

const exposure = `
  vec3 shade(vec2 xy, int i) {
    vec2 z = (xy-lens[i].xy)*vec2(1.,-1.)/lens[i].z;
    float rim = boundary(z)*lens[i].z;
    if (rim < 0.) return vec3(0.);
    Sample s;
    vec3 q = projectScreen(z);
    vec3 dx = dFdx(q), dy = dFdy(q);
    float step2 = dot(dx.xy,dx.xy)+dot(dy.xy,dy.xy)+curvature*(dx.z*dx.z+dy.z*dy.z);
    s.pixel = sqrt(max(1e-12,step2*.5))/cellScale;
    s.tile = camera[i]*q;
    vec4 copy = copies[i];
    s.p = fold(s.tile,copy,s.wall,s.edge,s.transform);
    s.edge = edgeDistance(s.edge)/cellScale;
    s.parity = copy.w;
    s.xy = tangent(local*s.p);
    s.uv = grid(project(s.p));
    s.ink = copy.x;
    s.offset = copy.y; s.direction = copy.z;
    s.time = copy.z*clockTime + ${period}*copy.y;
    s.phase = fract(s.time/${period});
    vec3 color = paint(s);
    if (showMarks > 0 || highlight >= 0) color = mark(s,color);
    return mix(vec3(.32,.38,.37),color,smoothstep(.25,1.45,rim));
  }
  void main() {
    vec2 xy = vec2(uv.x,1.-uv.y)*size;
    vec3 light = vec3(0.);
    for (int i=0;i<count;i++) {
      vec3 c = shade(xy,i);
      light += c*c;
    }
    result = vec4(sqrt(light/float(count)),1.);
  }`;

// A chart change replaces only the display shader. A different time
// assignment changes the neighbours in the fluid atlas.
export function renderer(canvas, run) {
  let simulation,
    material,
    picture,
    draw,
    previous = {};
  function configure(state) {
    const { scene, field, print, chart, tc } = state;
    const reset =
      previous.scene !== scene || previous.print !== print || (field.create && previous.shifts !== tc.shifts);
    if (!reset && previous.chart === chart && previous.shifts === tc.shifts) return;
    const next = gpu(canvas);
    const pool = reset ? gpu(canvas) : simulation;
    try {
      const nextMaterial = reset ? field.create?.(pool, scene, run, tc) : material;
      const code = [scene.glsl, chartShader(state.projection), sample, field.glsl, marks, exposure].join(
        '\n',
      );
      const pass = next.pass(code, {
        ...scene.uniforms(tc),
        ...field.setup?.(scene, tc),
        ...markings(scene, next),
      });
      picture?.dispose();
      if (reset) simulation?.dispose();
      picture = next;
      simulation = pool;
      material = nextMaterial;
      draw = pass;
      previous = { scene, print, chart, shifts: tc.shifts };
    } catch (error) {
      next.dispose();
      if (reset) pool.dispose();
      throw error;
    }
  }
  function submit(frame) {
    const { views, size, exposure, time, layers } = frame;
    const { show = 0, highlight = -1 } = layers[1] ?? {};
    const textures = material?.advance(frame);
    const dpr = run('display', { size, ratio: devicePixelRatio }, (w) => Math.min(w.ratio, 2.5));
    draw(null, {
      ...textures,
      ...frame.uniforms,
      size,
      count: exposure.samples,
      clockTime: time,
      dpr,
      showMarks: show,
      highlight,
      camera: views.map((v) => v.matrix),
      lens: views.flatMap((v) => [...v.center, v.radius]),
      copies: views.flatMap((v) => v.copy),
    });
    const { drawingBufferWidth: renderW, drawingBufferHeight: renderH } = picture.gl;
    frame.gpu = { ...material?.grid, renderW, renderH };
  }
  return {
    configure,
    draw: submit,
    dispose() {
      picture?.dispose();
      simulation?.dispose();
    },
  };
}
