import { gpu } from '../docs/orbiflow-minimal-slow/gpu.js';
import { chartShader } from './charts.js';
import { marks, markings } from './marks.js';
import { budgets } from './budget.js';

const samples = Math.max(...budgets.map(b => b.samples));

// Everything visible at one instant, including marks and the chart edge.
// A field receives a point in its tile, never screen or device coordinates.
const sample = `
  struct Sample {
    vec3 tile, p;
    vec2 xy, uv;
    float time, phase, offset, direction, pixel, edge, parity, hue;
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

  vec3 hueShift(vec3 c, float turns) {
    vec3 k = vec3(.577350269);
    float a = TAU * turns;
    return clamp(c*cos(a) + cross(k,c)*sin(a) + k*dot(k,c)*(1.-cos(a)),0.,1.);
  }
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
    s.hue = fract(copy.x);
    s.offset = copy.y; s.direction = copy.z;
    s.time = copy.z*clockTime + 6.*copy.y;
    s.phase = fract(s.time/6.);
    vec3 color = hueShift(paint(s), s.hue);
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
export function renderer(canvas) {
  let simulation, material, picture, draw, previous = {};
  function configure(state, budget) {
    const { scene, print, chart, tc } = state;
    const field = state.prints.find(p => p.id === print);
    const reset = previous.scene !== scene || previous.print !== print ||
      (field.create && previous.tc !== tc);
    if (!reset && previous.chart === chart && previous.tc === tc) return;
    const next = gpu(canvas);
    const pool = reset ? gpu(canvas) : simulation;
    try {
      const run = reset ? field.create?.(pool,scene,budget,tc) : material;
      const view = state.charts.find(c => c.id === chart);
      const code = [scene.glsl, chartShader(view), sample, field.glsl, marks, exposure].join('\n');
      const pass = next.pass(code, { ...scene.uniforms(tc), ...field.setup?.(scene), ...markings(scene,next) });
      picture?.dispose();
      if (reset) simulation?.dispose();
      picture = next;
      simulation = pool;
      material = run;
      draw = pass;
      previous = { scene, print, chart, tc };
    } catch (error) {
      next.dispose();
      if (reset) pool.dispose();
      throw error;
    }
  }
  function frame({ views, size }, state, dt, time, budget) {
    const textures = material?.advance(dt,time,state);
    const highlight = state.scene.generators[state.preview]?.wall ?? -1;
    draw(null, {
      ...textures, size, count:views.length, clockTime:time,
      dpr:Math.min(devicePixelRatio, budget.dpr), showMarks:+state.marks, highlight,
      camera: views.map(v=>v.matrix), lens:views.flatMap(v=>[...v.center,v.radius]),
      copies: views.flatMap(v=>v.copy),
    });
  }
  return { configure, frame, dispose() { picture?.dispose(); simulation?.dispose(); } };
}
