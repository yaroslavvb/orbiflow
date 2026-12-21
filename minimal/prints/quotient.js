import { apply, compose, dot, I3, inv } from '../geometry.js';
import { rgb } from '../palette.js';

const QUOTIENT_PALETTE = [
  ['#4A89B8', '#1F5580'],
  ['#44A08C', '#1D6B5B'],
  ['#D99445', '#A35E18'],
  ['#C46B6B', '#873A3A'],
  ['#8869B0', '#543A78'],
  ['#7AA36B', '#486C3B'],
];
const [light, deep] = [0, 1].map((tone) =>
  QUOTIENT_PALETTE.map((pair) => 'vec3(' + rgb(pair[tone]).join(',') + ')').join(','),
);
const tau = 2 * Math.PI;
const angle = ([x, y]) => Math.atan2(y, x);
const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6);

// A symmetry fixing the cell centre and permuting the side pairings by
// conjugation extends the group. Try both ways of sending the
// first neighbouring centre to every neighbour. In the local frame these
// are just rotations and reflections of the tangent plane.
function extension(maps) {
  const directions = maps.map((m) => Math.atan2(m[5], m[2]));
  const axes = [];
  let turns = 0;
  for (const sign of [1, -1])
    for (const dir of directions) {
      const t = dir - sign * directions[0],
        c = Math.cos(t),
        s = Math.sin(t);
      const r = [c, -sign * s, 0, s, sign * c, 0, 0, 0, 1];
      const reverse = inv(r);
      if (
        !maps.every((m) => {
          const image = compose(r, m, reverse);
          return maps.some((g) => same(g, image));
        })
      )
        continue;
      if (sign < 0) axes.push(t / 2);
      else turns++;
    }
  const count = axes.length ? 2 * axes.length : turns;
  return count > 1 && Array.from({ length: count }, (_, i) => (axes[0] ?? 0) + (i * tau) / count);
}

// The camera's point need not be a centre of symmetry. A mirror chamber
// can use its own centre. Solve the three equal wall distances for a
// triangle, including one with ideal corners, or take the vertex centroid.
function mirrorFrame({ G, local, walls, vertices }) {
  const q =
    walls.length === 3
      ? apply(inv(walls.flatMap((w) => w.normal)), [-1, -1, -1])
      : vertices.reduce((a, p) => a.map((x, i) => x + p[i]), [0, 0, 0]);
  if (G.kind === 'H' && !(G.form(q, q) < 0)) return local;
  const c = G.norm(q);
  return walls.every((w) => dot(w.normal, c) < 0) ? G.translate(c, G.origin) : local;
}

// For an asymmetric chamber keep the geometric fan distinct from a true
// quotient. Its rays meet each side at its corner and geodesic midpoint.
function subdivision(scene) {
  const { G: g, walls } = scene;
  const mirrors =
    walls.length >= 3 &&
    walls.every(({ matrix: m }) => Math.abs(m[0] + m[4] + m[8] - 1) < 1e-6 && same(compose(m, m), I3));
  const local = mirrors ? mirrorFrame(scene) : scene.local,
    world = inv(local);
  const maps = walls.map((w) => compose(local, w.matrix, world));
  // A scalene mirror triangle already is a chamber. Only subdivide
  // mirror triangles when a symmetry of the triangle itself permits it.
  const exact = extension(maps) || (mirrors && walls.length === 3 ? [] : null);
  const bearings =
    exact ||
    walls.flatMap(({ from, to }, i) => {
      if (from && to) return [from, g.mix(from, to, 0.5)].map((p) => angle(apply(local, p)));
      const m = maps[i];
      return [Math.atan2(m[5], m[2])];
    });
  const rays = bearings.sort((a, b) => a - b).flatMap((a, i) => [Math.cos(a), Math.sin(a), i]);
  return { fan: walls.length > 0 && !exact, local, rays };
}

// Only the surface compiler needs to know how the cut plan was built.
function pieceColors({ model, walls }) {
  const { homeHue = 0, cuts = [] } = model.quotient?.() ?? {};
  if (cuts.length > 2 * Math.max(3, walls.length)) throw Error('Too many Quotient cuts for one cell.');
  return {
    flatHalf: model.flatHalf || 0,
    homeHue,
    cutCount: cuts.length,
    cutPlanes: cuts.length ? cuts.flat() : [0, 0, 0, 0],
  };
}

export default {
  id: 'quotient',
  name: 'Quotient',
  nameFor: (scene) => (subdivision(scene).fan ? 'Quotient · fan' : 'Quotient'),
  setup(scene) {
    const { local, rays } = subdivision(scene);
    return {
      fanAxes: local.slice(0, 6),
      fanRays: rays.length ? rays : [0, 0, 0],
      rayCount: rays.length / 3,
      ...pieceColors(scene),
    };
  },
  glsl: `
    uniform vec3 fanAxes[2], fanRays[2 * MAX_WALLS];
    uniform vec4 cutPlanes[2 * MAX_WALLS];
    uniform int homeHue, cutCount;
    uniform float flatHalf;
    const vec3 lightTone[6] = vec3[6](${light});
    const vec3 deepTone[6] = vec3[6](${deep});
    uniform float rayCount;

    vec3 paint(Sample s) {
      vec2 q = vec2(dot(fanAxes[0], s.p), dot(fanAxes[1], s.p));
      float side, edge;
      int hue = homeHue;
      if (wallCount == 0) {
        // Bare sphere: 48 octahedral chambers.
        vec3 p = s.p;
        vec3 a = abs(p), b = a - a.yzx;
        side = sign(p.x*p.y*p.z*b.x*b.y*b.z);
        edge = min(min(a.x, a.y), a.z);
        edge = min(edge, .7071 * min(min(abs(b.x), abs(b.y)), abs(b.z))) / cellScale;
      } else if (rayCount == 0.) {
        side = s.parity;
        edge = s.edge;
      } else {
        // The closest ray separates two sectors. Use its perpendicular
        // distance for the outline, so the tips meet without mesh cracks.
        vec3 ray = fanRays[0];
        for (int i = 1; i < int(rayCount); i++) {
          if (dot(fanRays[i].xy - ray.xy, q) > 0.) ray = fanRays[i];
        }
        float h = dot(vec2(-ray.y, ray.x), q);
        float sector = mod(ray.z - step(h, 0.), rayCount);
        side = s.parity * (1. - 2. * mod(sector, 2.));
        edge = min(s.edge, edgeDistance(abs(h)) / cellScale);
      }
      // The three flat decompositions alternate strips centred on y=0.
      if (flatHalf>0.) {
        float d = flatHalf - abs(mod(s.p.y+2.*flatHalf,4.*flatHalf)-2.*flatHalf);
        hue = d<0. ? 1 : 0;
        edge = min(edge,abs(d)/cellScale);
      }
      for (int i=0; i<cutCount; ++i) {
        float d = dot(cutPlanes[i].xyz,s.p);
        if (d>0.) hue = int(cutPlanes[i].w);
        edge = min(edge,edgeDistance(abs(d))/cellScale);
      }
      float aa = max(1e-5, s.pixel);
      float shade = .5 + .5 * side * smoothstep(0., .65 * aa, edge);
      vec3 color = mix(deepTone[hue], lightTone[hue], shade);
      float line = min(1., .018 / aa) * (1. - smoothstep(0., aa, edge));
      return color * (1. - .48 * line);
    }
  `,
};
