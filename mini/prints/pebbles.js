// Stones that lie close together. A point belongs to the nearest one.
import { apply, times, unit } from '../math.js';
import { COLORS, colorsGLSL } from '../palette.js';

// Put stones at the corners. On a torus several corners can be the same
// point, so carry each stone along the side pairings to every copy of its
// site. Add the center and half-periods when there are too few stones.
function sitesOf({ G, kind, world, center, walls, vertices }) {
  const sites = [];
  const at = (p) => sites.find((s) => G.dist(s.p, p) < 1e-5);
  const add = (p) => at(p) || sites.push({ p, stone: {}, hand: 1 });
  function spread({ p, stone, hand }) {
    for (const { inward, what } of walls) {
      const mate = at(apply(inward, p));
      if (!mate || mate.stone === stone) continue;
      Object.assign(mate, { stone, hand: what.flip ? -hand : hand });
      spread(mate);
    }
  }
  if (kind === 'S' && walls.length < 3) {
    add(center);
    for (const r of [1.1, 2.05])
      for (let i = r > 2 ? 0.5 : 0; i < 6; i++) add(apply(world, G.polar(r, (i * Math.PI) / 3)));
    add(times(-1, center));
    return sites;
  }
  vertices.forEach(add);
  sites.forEach(spread);
  if (new Set(sites.map((s) => s.stone)).size < 3) {
    add(center);
    for (const { inward } of walls) add(G.mix(center, apply(inward, center), 0.5));
    sites.forEach(spread);
  }
  return sites;
}

// Match each feature to its point in the folded cell. Number unmatched
// sites afterwards, so rotating the polygon's first vertex preserves hues.
function uniforms(scene) {
  const { G, walls, features } = scene;
  const sites = sitesOf(scene);
  const split = [];
  let next = 0;
  for (const feature of features) {
    const p = apply(feature.home, G.origin);
    const stone = sites.find((s) => G.dist(p, s.p) < 1e-4)?.stone;
    if (!stone || stone.front != null) continue;
    stone.front = feature.number;
    next = Math.max(next, feature.number + 1);
    // An adjacent reflected copy of a cone gets a distinct ink. A point
    // on a mirror stays one stone across the join.
    const meetsCopy = ({ inward, what }) => {
      const q = apply(inward, p);
      const d = G.dist(p, q) / 2;
      if (!what.flip || d < 1e-5 || (G.curvature > 0 && d >= Math.PI / 2)) return false;
      const middle = G.mix(p, q, 0.5);
      return sites.every((s) => G.dist(middle, s.p) >= d - 1e-5);
    };
    if (feature.kind === 'cone' && walls.some(meetsCopy)) split.push(stone);
  }
  for (const { stone } of sites) stone.front ??= next++;
  for (const stone of split) stone.back = next++;
  const n = COLORS.length;
  const stones = sites.flatMap(({ p, hand, stone: { front, back = front } }) => {
    // An ideal corner is infinitely far. The null covector of its direction
    // measures the distance to a horocycle instead.
    const site = p.ideal ? [...unit(p.slice(0, 2)), -1] : p;
    const [ink, reflected] = hand > 0 ? [front, back] : [back, front];
    return [...site, (ink % n) + n * (reflected % n)];
  });
  return { stones, stoneCount: sites.length };
}

export default {
  id: 'pebbles',
  name: 'Pebbles',
  uniforms,
  glsl: `
    ${colorsGLSL('stoneInk', COLORS)}
    uniform vec4 stones[max(14, 2 * MAX_WALLS + 1)];
    uniform int stoneCount;

    vec3 paint(Sample s) {
      float first = 1e6, second = 1e6, third = 1e6;
      int ink = 0;
      for (int i = 0; i < stoneCount; i++) {
        vec3 site = stones[i].xyz;
        float d = curvature < 0. && site.z < 0.
          ? 2. + log(max(1e-6, -dot(s.p, site))) / inradius
          : distanceTo(s.p, site) / inradius;
        if (d < first) {
          third = second; second = first; first = d;
          ink = int(stones[i].w);
        } else if (d < second) {
          third = second; second = d;
        } else third = min(third, d);
      }
      // Reach 85% of the way to the bisector. Round the shoulder where
      // the next two neighbors are about equally close.
      float size = clamp(first + second, 1e-5, 4.);
      float gap = .5 * (second - first) - .075 * size;
      gap -= .08 * size * (1. - smoothstep(0., .4 * size, third - second));
      float aa = max(1e-5, s.pixel);
      float rim = min(.023, aa);
      int slot = s.hand>0. ? ink%${COLORS.length} : ink/${COLORS.length};
      vec3 color = stoneInk[slot] * mix(.35, 1., smoothstep(0., rim + .5*aa, gap));
      return mix(paper, color, smoothstep(-.5*aa, .5*aa, gap));
    }
  `,
};
