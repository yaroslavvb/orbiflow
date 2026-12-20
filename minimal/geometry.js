// All points are homogeneous triples. Only this table knows how the metric
// changes the conformal coordinate used by the simulation and its scale.
import { geometry, I3, mul, apply, det, inv } from '../src/vendor/sym/geom.js';
export { I3, mul, apply, det, inv };
export const dot = ([a,b,c],[x,y,z]) => a*x + b*y + c*z;
export const compose = (...args) => args.reduce(mul);
export const rotation = a => [Math.cos(a),-Math.sin(a),0, Math.sin(a),Math.cos(a),0, 0,0,1];
const metrics = {
  H: { k: -1, radius: 'asinh(r)', gap: 'acosh(max(1., a.z*b.z-dot(a.xy,b.xy)))', edge: 'asinh(d)' },
  E: { k:  0, radius: 'r', gap: 'length(a.xy-b.xy)', edge: 'd' },
  S: { k:  1, radius: 'atan(r,p.z)', gap: 'acos(clamp(dot(a,b),-1.,1.))', edge: 'asin(clamp(d,-1.,1.))' },
};

// As the camera changes its representative tile, carry the phase and
// orientation across the same walls. Never discard a generator's offsets.
export function rebase(scene, tc, pose) {
  let { matrix, copy } = pose;
  const { G, walls } = scene;
  for (let n = 0; n < 96; n++) {
    const p = apply(matrix, G.origin);
    let hit = -1, worst = 1e-7;
    walls.forEach(({normal}, i) => {
      const d = dot(p, normal);
      if (d > worst) { hit = i; worst = d; }
    });
    if (hit < 0) break;
    const w = tc.walls[hit], sign = w.reverse ? -1 : 1;
    copy = [(copy[0] + w.color/tc.n) % 1, sign*(copy[1] - w.time/tc.m) % 1,
      sign*copy[2], copy[3]*Math.sign(det(walls[hit].matrix))];
    matrix = mul(walls[hit].matrix, matrix);
  }
  return { ...pose, matrix: G.fix(matrix), copy };
}

export function kernel(surface) {
  const { kind, center, vertices, walls, inradius } = surface;
  const G = geometry(kind), { k, radius, gap, edge } = metrics[kind];
  const local = G.translate(center, G.origin), world = inv(local);
  const project = p => {
    const [x,y,z] = apply(local,p);
    const f = k ? 2 / Math.max(1e-6, 1+z) : 1;
    return [f*x,f*y];
  };
  const corners = vertices.map(project);
  const outer = 2.8 * inradius;
  const bounds = [0,1].map(i => {
    const a = corners.map(v => v[i]).filter(Number.isFinite);
    return a.length > 1 && Math.max(...a)-Math.min(...a) > inradius ?
      [Math.min(-inradius,...a), Math.max(inradius,...a)] : [-outer,outer];
  });
  const span = bounds.map(([a,b]) => (b-a)*1.12);
  const low = bounds.map(([a,b],i) => (b+a-span[i])/2);
  const glsl = `
    const float PI = 3.14159265359, TAU = 2.*PI;
    const float curvature = ${k}.0;
    const int MAX_WALLS = ${Math.max(walls.length,3)};
    uniform int wallCount;
    uniform vec3 center, walls[MAX_WALLS];
    uniform mat3 local, world, crossWall[MAX_WALLS];
    uniform float cellScale;
    uniform vec2 low, span;
    float distanceTo(vec3 a, vec3 b) { return ${gap}; }
    float edgeDistance(float d) { return ${edge}; }
    vec2 tangent(vec3 p) {
      float r = length(p.xy);
      return p.xy * (${radius} / (max(1e-7,r)*cellScale));
    }
    vec3 localPoint(vec2 xy) {
      float d = length(xy)*cellScale;
      vec2 u = xy / max(1e-7,length(xy));
      if (curvature < 0.) return world * vec3(u*sinh(d), cosh(d));
      if (curvature > 0.) return world * vec3(u*sin(d), cos(d));
      return world * vec3(xy*cellScale,1.);
    }
    float conformal(vec2 z) { return 1./max(1e-4,1.+curvature*dot(z,z)*.25); }
    vec3 lift(vec2 z) {
      float f = conformal(z);
      return world * vec3(z*f,2.*f-1.);
    }
    vec2 project(vec3 q) {
      vec3 p = local*q;
      return 2.*p.xy / max(1e-5,1.+p.z);
    }
    vec2 disc(vec2 uv) { return low + uv*span; }
    vec2 grid(vec2 z) { return (z-low)/span; }

    // Fold a point and retain the group word's action on colour and time.
    uniform vec4 shifts[MAX_WALLS];
    vec3 fold(vec3 p, inout vec4 copy, out int face, out float edge, out mat3 transform) {
      transform = mat3(1);
      for (int step = 0; step < 96; ++step) {
        edge = 1e5; face = -1;
        for (int i=0; i<wallCount; ++i) {
          float d = -dot(walls[i],p);
          if (d < edge) { edge = d; face = i; }
        }
        if (edge >= -1e-6) break;
        mat3 M = crossWall[face];
        p = M*p;
        transform = M*transform;
        vec4 act = shifts[face];
        copy = vec4(copy.xy + act.xy, copy.zw)*vec4(1.,act.z,act.zw);
      }
      return p;
    }`;
  return { ...surface, G, glsl, project, local, world, low, span,
    uniforms(tc) {
      return { center, local, world, cellScale:inradius, low, span,
        wallCount:walls.length, walls:walls.length ? walls.flatMap(w=>w.normal) : [0,0,0],
        crossWall:walls.length ? walls.map(w=>w.matrix) : [I3],
        shifts:walls.length ? tc.walls.flatMap((v,i)=>[v.color/tc.n,-v.time/tc.m,v.reverse?-1:1,Math.sign(det(walls[i].matrix))]) : [0,0,1,1] };
    } };
}
