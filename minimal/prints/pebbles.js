import { apply, handedness, rebase } from '../geometry.js';
import { COLORS, paper, rgb } from '../palette.js';

const inks = COLORS.map((hex) => 'vec3(' + rgb(hex).join(',') + ')');

// Match each feature to its point in the folded cell. Number unmatched
// sites afterwards, so rotating the polygon's first vertex preserves hues.
function siteInks(scene, sites, colors) {
  const { features, G: g, walls } = scene;
  const slot = new Map(),
    flipped = new Map();
  let next = 0;
  for (const [index, { D, fi = index, kind }] of features.entries()) {
    const { matrix } = rebase(scene, null, { matrix: D });
    const p = apply(matrix, g.origin);
    const i = sites.findIndex((q) => g.dist(p, q) < 1e-4);
    if (i < 0 || slot.has(colors[i])) continue;
    slot.set(colors[i], fi);
    next = Math.max(next, fi + 1);
    // An adjacent reflected copy of a cone gets a distinct ink. A point
    // on a mirror stays one stone across the join.
    if (
      kind === 'cone' &&
      walls.some(({ matrix: m }) => {
        if (handedness(scene.kind, m) >= 0) return false;
        const q = apply(m, p),
          d = g.dist(p, q) / 2;
        if (d < 1e-5 || (d >= Math.PI / 2 && scene.kind === 'S')) return false;
        const mid = g.mix(p, q, 0.5);
        return sites.every((r) => g.dist(mid, r) >= d - 1e-5);
      })
    )
      flipped.set(colors[i], 0);
  }
  for (const c of colors) if (!slot.has(c)) slot.set(c, next++);
  for (const c of flipped.keys()) flipped.set(c, next++);
  return colors.map((c) => [slot.get(c), flipped.get(c) ?? slot.get(c)].map((i) => i % inks.length));
}

// Put stones at the corners. On a torus several corners can be the same
// point, so give every identified corner the same colour. Add the centre
// and half-periods when there are too few distinct sites.
function setup(scene) {
  const { G: g, world, kind, center, walls, vertices } = scene;
  const sites = [],
    colors = [],
    handed = [];
  const near = (p, q) => g.dist(p, q) < 1e-5;
  function add(p) {
    if (sites.some((q) => near(p, q))) return;
    sites.push(p);
    colors.push(colors.length);
    handed.push(1);
  }
  function identify() {
    for (const { matrix } of walls)
      sites.forEach((p, i) => {
        const mate = apply(matrix, p);
        const j = sites.findIndex((q) => near(q, mate));
        if (j >= 0 && colors[i] !== colors[j]) {
          const old = colors[j],
            sign = handed[i] * handed[j] * handedness(kind, matrix);
          for (let k = 0; k < colors.length; k++)
            if (colors[k] === old) {
              colors[k] = colors[i];
              handed[k] *= sign;
            }
        }
      });
  }
  if (kind === 'S' && walls.length < 3) {
    add(center);
    for (const r of [1.1, 2.05])
      for (let i = 0; i < 6; i++) {
        add(apply(world, g.polar(r, ((i + (r > 2 ? 0.5 : 0)) * Math.PI) / 3)));
      }
    add(center.map((x) => -x));
  } else {
    vertices.forEach(add);
    identify();
    if (new Set(colors).size < 3) {
      add(center);
      for (const { matrix } of walls) add(g.mix(center, apply(matrix, center), 0.5));
      identify();
    }
  }
  const palette = siteInks(scene, sites, colors);
  // At the ideal boundary use the direction of
  // the ideal corner. Its null covector gives distance to a horocycle.
  const stones = sites.flatMap((p, i) => {
    if (kind === 'H' && p.ideal) {
      const r = Math.hypot(p[0], p[1]);
      p = [p[0] / r, p[1] / r, -1];
    }
    const [front, back] = handed[i] < 0 ? palette[i].reverse() : palette[i];
    return [...p, front + inks.length * back];
  });
  return { stones, stoneCount: sites.length };
}

export default {
  id: 'pebbles',
  name: 'Pebbles',
  setup,
  glsl: `
    const int inkCount = ${inks.length};
    const vec3 stoneInk[inkCount] = vec3[inkCount](${inks.join(',')});
    uniform vec4 stones[max(14, 2 * MAX_WALLS + 1)];
    uniform float stoneCount;

    vec3 paint(Sample s) {
      float first = 1e6, second = 1e6, third = 1e6;
      int ink = 0;
      for (int i = 0; i < int(stoneCount); i++) {
        vec3 site = stones[i].xyz;
        float d = curvature < 0. && site.z < 0.
          ? 2. + log(max(1e-6, -dot(s.p, site))) / cellScale
          : distanceTo(s.p, site) / cellScale;
        if (d < first) {
          third = second; second = first; first = d;
          ink = int(stones[i].w);
        } else if (d < second) {
          third = second; second = d;
        } else third = min(third, d);
      }
      // Reach 85% of the way to the bisector. Round the shoulder where
      // the next two neighbours are about equally close.
      float size = clamp(first + second, 1e-5, 4.);
      float gap = .5 * (second - first) - .075 * size;
      gap -= .08 * size * (1. - smoothstep(0., .4 * size, third - second));
      if (stoneCount == 1.) gap = .85 - first;
      float aa = max(1e-5, s.pixel);
      float rim = min(.023, aa);
      int slot = s.parity>0. ? ink%inkCount : ink/inkCount;
      vec3 color = stoneInk[slot] * mix(.35, 1., smoothstep(0., rim + .5*aa, gap));
      return mix(${paper}, color, smoothstep(-.5*aa, .5*aa, gap));
    }
  `,
};
