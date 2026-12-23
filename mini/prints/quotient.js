// The cell in sectors, light and deep in turn, as far as its symmetries go, and in a
// hue for each piece that the surface is cut into.
import { TAU, apply, azimuth, compose, dot, flip, inv, mul, near, range, rotation, sum } from '../math.js';
import { colorsGLSL } from '../palette.js';

const light = ['#4A89B8', '#44A08C', '#D99445', '#C46B6B', '#8869B0', '#7AA36B'];
const deep = ['#1F5580', '#1D6B5B', '#A35E18', '#873A3A', '#543A78', '#486C3B'];

// A symmetry fixing the cell center and permuting the side pairings by
// conjugation extends the group. Try both ways of sending the
// first neighboring center to every neighbor. In the local frame these
// are just rotations and reflections of the tangent plane.
function extension(maps, bearings) {
  const symmetries = (hand) =>
    bearings
      .map((a) => a - hand * bearings[0])
      .filter((turn) => {
        const r = mul(rotation(turn), flip(1, hand));
        const back = inv(r);
        return maps.every((m) => {
          const image = compose(r, m, back);
          return maps.some((g) => near(g, image, 1e-6));
        });
      });
  const turns = symmetries(1);
  const flips = symmetries(-1);
  const count = 2 * flips.length || turns.length;
  return count > 1 && range(count).map((i) => (flips[0] ?? 0) / 2 + (i * TAU) / count);
}

// The observer need not stand at a center of symmetry. A mirror chamber
// can use its own center. Solve the three equal wall distances for a
// triangle, including one with ideal corners, or take the vertex centroid.
function mirrorFrame({ G, local, walls, vertices }) {
  const q =
    walls.length === 3
      ? apply(inv(walls.flatMap((w) => w.normal)), [-1, -1, -1])
      : vertices.reduce(sum, [0, 0, 0]);
  if (G.curvature < 0 && !(G.form(q, q) < 0)) return local;
  const c = G.norm(q);
  return walls.every((w) => dot(w.normal, c) < -1e-9) ? G.inverse(G.lift(c)) : local;
}

// For an asymmetric chamber keep the geometric fan distinct from a true
// quotient. Its rays meet each side at its corner and geodesic midpoint.
function subdivision(scene) {
  const { G, walls } = scene;
  const mirrored = walls.length >= 3 && walls.every((w) => w.what.type === 'mirror');
  const local = mirrored ? mirrorFrame(scene) : scene.local;
  const world = inv(local);
  const maps = walls.map((w) => compose(local, w.inward, world));
  const bearings = maps.map((m) => azimuth([m[2], m[5]]));
  // A scalene mirror triangle already is a chamber. Only subdivide
  // mirror triangles when a symmetry of the triangle itself permits it.
  const exact = extension(maps, bearings) || (mirrored && walls.length === 3 && []);
  const directions =
    exact ||
    walls.flatMap(({ from, to }, i) =>
      from && to ? [from, G.mix(from, to, 0.5)].map((p) => azimuth(apply(local, p))) : bearings[i],
    );
  const rays = directions.sort((a, b) => a - b).flatMap((a, i) => [Math.cos(a), Math.sin(a), i]);
  return { fan: walls.length > 0 && !exact, local, rays };
}

export default {
  id: 'quotient',
  name: 'Quotient',
  nameFor: (scene) => (subdivision(scene).fan ? 'Quotient · fan' : 'Quotient'),
  uniforms(scene) {
    const { local, rays } = subdivision(scene);
    // The cuts of a hyperbolic surface, or half the height of the strips of a flat one.
    const { flatHalf = 0, cuts: trace } = scene;
    const { homeHue = 0, cuts = [] } = trace?.() ?? {};
    if (cuts.length > 2 * Math.max(3, scene.walls.length))
      throw Error('Too many Quotient cuts for one cell.');
    return {
      fanAxes: local.slice(0, 6),
      fanRays: rays,
      rayCount: rays.length / 3,
      flatHalf,
      homeHue,
      cutPlanes: cuts.flat(),
      cutCount: cuts.length,
    };
  },
  glsl: `
    uniform vec3 fanAxes[2], fanRays[2 * MAX_WALLS];
    uniform vec4 cutPlanes[2 * MAX_WALLS];
    uniform int homeHue, cutCount, rayCount;
    uniform float flatHalf;
    ${colorsGLSL('lightTone', light)}
    ${colorsGLSL('deepTone', deep)}

    vec3 paint(Sample s) {
      float side = s.hand, edge = s.edge;
      int hue = homeHue;
      if (wallCount == 0) {
        // Bare sphere: 48 octahedral chambers.
        vec3 p = s.p;
        vec3 a = abs(p), b = a - a.yzx;
        side = sign(p.x*p.y*p.z*b.x*b.y*b.z);
        edge = min(min(a.x, a.y), a.z);
        edge = min(edge, .7071 * min(min(abs(b.x), abs(b.y)), abs(b.z))) / inradius;
      } else if (rayCount > 0) {
        // The closest ray separates two sectors. Use its perpendicular
        // distance for the outline, so the tips meet exactly.
        vec2 q = vec2(dot(fanAxes[0], s.p), dot(fanAxes[1], s.p));
        vec3 ray = fanRays[0];
        for (int i = 1; i < rayCount; i++) {
          if (dot(fanRays[i].xy - ray.xy, q) > 0.) ray = fanRays[i];
        }
        float h = dot(vec2(-ray.y, ray.x), q);
        float sector = mod(ray.z - step(h, 0.), float(rayCount));
        side *= 1. - 2. * mod(sector, 2.);
        edge = min(edge, edgeDistance(abs(h)) / inradius);
      }
      // The three flat decompositions alternate strips centered on y=0.
      if (flatHalf>0.) {
        float d = flatHalf - abs(mod(s.p.y+2.*flatHalf,4.*flatHalf)-2.*flatHalf);
        hue = d<0. ? 1 : 0;
        edge = min(edge,abs(d)/inradius);
      }
      for (int i = 0; i < cutCount; i++) {
        float d = dot(cutPlanes[i].xyz,s.p);
        if (d>0.) hue = int(cutPlanes[i].w);
        edge = min(edge,edgeDistance(abs(d))/inradius);
      }
      float aa = max(1e-5, s.pixel);
      float shade = .5 + .5 * side * smoothstep(0., .65 * aa, edge);
      vec3 color = mix(deepTone[hue], lightTone[hue], shade);
      float line = min(1., .018 / aa) * (1. - smoothstep(0., aa, edge));
      return color * (1. - .48 * line);
    }
  `,
};
