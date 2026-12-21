import { geometry, I3, dot, mul, apply, handedness, inv, invIso, rotation } from './math.js';
export * from './math.js';

// CPU distances use G.dist, which measures short chords accurately.
// Each curvature supplies its corresponding shader expressions here.
const metrics = {
  H: {
    G: geometry('H'),
    radius: 'asinh(r)',
    edge: 'asinh(d)',
    gap: 'acosh(max(1., a.z*b.z-dot(a.xy,b.xy)))',
  },
  E: { G: geometry('E'), radius: 'r', edge: 'd', gap: 'length(a.xy-b.xy)' },
  S: {
    G: geometry('S'),
    radius: 'atan(r,p.z)',
    edge: 'asin(clamp(d,-1.,1.))',
    gap: 'acos(clamp(dot(a,b),-1.,1.))',
  },
};

// A wall bisects the segment to a neighbouring centre. Its normal is a
// covector, so an ordinary dot product works in all three geometries.
export function wall(kind, center, outward) {
  const { G } = metrics[kind],
    k = G.sgn;
  const p = apply(outward, center);
  const [x, y, z] = p.map((v, i) => v - center[i]);
  const offset = k ? k * z : -(x * (center[0] + x / 2) + y * (center[1] + y / 2));
  const d = G.dist(center, p) / 2,
    length = 2 * G.polar(d, 0)[0];
  if (!(length > 0)) throw Error('Cannot separate the neighbouring tiles.');
  return { normal: [x / length, y / length, offset / length], distance: d, matrix: invIso(kind, outward) };
}

// Stand on the axis nearest the centre of the tile, looking along it.
export function axisFrame({ G, center, world }, { matrix, what }) {
  const q = apply(matrix, center);
  if (what.type === 'mirror') {
    // The pole of a hemisphere has no preferred foot on the equator.
    const p =
      G.sgn > 0 && G.dist(center, q) > Math.PI - 1e-8 ? apply(world, [1, 0, 0]) : G.mix(center, q, 0.5);
    return mul(G.frame(p, center), rotation(-Math.PI / 2));
  }
  const { axis, dir } = what;
  const p =
    G.sgn === 0
      ? G.mix(center, [q[0] - dir[0], q[1] - dir[1], 1], 0.5)
      : G.norm(center.map((v, i) => v - G.form(center, axis) * axis[i]));
  return G.frame(p, apply(matrix, p));
}

// A cyclic shift is measured in turns. An arbitrary permutation occupies
// at most 8 three-bit entries, exactly representable in a highp float.
// Zero means identity in both encodings, including the initial camera.
export const pack = (perm) => perm.reduce((bits, v, i) => bits | (v << (3 * i)), 0);
export const colorAt = (bits, i) => (bits ? (bits >> (3 * i)) & 7 : i);
export function wallActions(scene, walls, n, m, generic) {
  return walls.map(({ color, perm, time, reverse }, i) => [
    generic ? pack(perm) : color / n,
    -time / m,
    reverse ? -1 : 1,
    handedness(scene.kind, scene.walls[i].matrix),
  ]);
}

// Walking through A then B shows A(B(ink)). The clock transforms in
// the opposite direction, from the viewer's time to the tile's time.
const colorActions = `
  precision highp int;
  uniform int paletteSize, noncyclic;
  int colorIndex(float code, int base) {
    if (noncyclic == 1) return code == 0. ? base : (int(code) >> (3*base)) & 7;
    return int(mod(float(base) + round(code * float(paletteSize)),float(paletteSize)));
  }
  float crossColor(float outer, float inner) {
    if (noncyclic == 0) return outer+inner;
    if (outer == 0.) return inner;
    int code = 0;
    for(int i=0;i<paletteSize;i++)
      code |= colorIndex(outer,colorIndex(inner,i)) << (3*i);
    return float(code);
  }`;

// Each fold crosses the most violated wall, breaking ties by index.
// Float shaders need a wider tolerance at a mirror than doubles do.
const fold = { limit: 96, cpu: 1e-7, gpu: 1e-6 };
export function rebase({ G, walls }, tc, pose) {
  let { matrix, copy } = pose;
  for (let step = 0; step < fold.limit; ++step) {
    const p = apply(matrix, G.origin);
    let face = -1,
      edge = Infinity;
    for (let i = 0; i < walls.length; ++i) {
      const d = -dot(walls[i].normal, p);
      if (d < edge) {
        edge = d;
        face = i;
      }
    }
    if (edge >= -fold.cpu) break;
    matrix = mul(walls[face].matrix, matrix);
    if (tc) {
      const [color, time, sign, hand] = tc.shifts[face];
      const combined = tc.generic
        ? pack(tc.walls[face].perm.map((i) => colorAt(copy[0], i)))
        : (copy[0] + color) % 1;
      copy = [combined, (sign * (copy[1] + time)) % 1, sign * copy[2], hand * copy[3]];
    }
  }
  return { ...pose, matrix: G.fix(matrix), copy };
}

export function kernel(surface) {
  const { kind, center, vertices, walls, inradius } = surface;
  const { G, radius, gap, edge } = metrics[kind],
    k = G.sgn;
  const local = G.translate(center, G.origin),
    world = inv(local);
  const project = (p) => {
    const [x, y, z] = apply(local, p);
    const f = k ? 2 / Math.max(1e-6, 1 + z) : 1;
    return [f * x, f * y];
  };
  const corners = vertices.map(project);
  const outer = 2.8 * inradius;
  const bounds = [0, 1].map((i) => {
    const a = corners.map((v) => v[i]).filter(Number.isFinite);
    return a.length > 1 && Math.max(...a) - Math.min(...a) > inradius
      ? [Math.min(-inradius, ...a), Math.max(inradius, ...a)]
      : [-outer, outer];
  });
  const span = bounds.map(([a, b]) => (b - a) * 1.12);
  const low = bounds.map(([a, b], i) => (b + a - span[i]) / 2);
  const glsl = `
    ${colorActions}
    const float PI = 3.14159265359, TAU = 2.*PI;
    const float curvature = ${k}.0;
    const int MAX_WALLS = ${Math.max(walls.length, 3)};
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
      for (int step=0; step<${fold.limit}; ++step) {
        edge = 1e5; face = -1;
        for (int i=0; i<wallCount; ++i) {
          float d = -dot(walls[i],p);
          if (d < edge) { edge = d; face = i; }
        }
        if (edge >= -${fold.gpu}) break;
        mat3 M = crossWall[face];
        p = M*p;
        transform = M*transform;
        vec4 act = shifts[face];
        copy = vec4(crossColor(copy.x,act.x), (copy.y+act.y)*act.z, copy.zw*act.zw);
      }
      return p;
    }`;
  return {
    ...surface,
    G,
    glsl,
    project,
    local,
    world,
    low,
    span,
    uniforms(tc) {
      return {
        center,
        local,
        world,
        cellScale: inradius,
        low,
        span,
        paletteSize: tc.n,
        noncyclic: tc.generic ? 1 : 0,
        wallCount: walls.length,
        walls: walls.length ? walls.flatMap((w) => w.normal) : [0, 0, 0],
        crossWall: walls.length ? walls.map((w) => w.matrix) : [I3],
        shifts: walls.length ? tc.shifts.flat() : [0, 0, 1, 1],
      };
    },
  };
}
