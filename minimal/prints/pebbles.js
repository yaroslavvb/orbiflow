import { COLORS } from '../../src/signature.js';
import { apply } from '../geometry.js';

const inks = COLORS.slice(0, 8).map(hex =>
  'vec3(' + hex.slice(1).match(/../g).map(x => parseInt(x, 16)).join(',') + ')/255.');

// Put stones at the corners. On a torus several corners can be the same
// point, so give every identified corner the same colour. Add the centre
// and half-periods when there are too few distinct sites.
function setup({ G: g, world, kind, center, walls, vertices }) {
  const sites = [], colors = [];
  const near = (p, q) => g.dist(p, q) < 1e-5;
  function add(p) {
    if (sites.some(q => near(p, q))) return;
    sites.push(p);
    colors.push(colors.length);
  }
  function identify() {
    for (const { matrix } of walls) sites.forEach((p, i) => {
      const mate = apply(matrix, p);
      const j = sites.findIndex(q => near(q, mate));
      if (j >= 0 && colors[i] !== colors[j]) {
        const old = colors[j];
        for (let k = 0; k < colors.length; k++) if (colors[k] === old) colors[k] = colors[i];
      }
    });
  }
  if (kind === 'S' && walls.length < 3) {
    add(center);
    for (const r of [1.1, 2.05]) for (let i = 0; i < 6; i++) {
      add(apply(world, g.polar(r, (i + (r > 2 ? .5 : 0)) * Math.PI / 3)));
    }
    add(center.map(x => -x));
  } else {
    vertices.forEach(add);
    identify();
    if (new Set(colors).size < 3) {
      add(center);
      for (const { matrix } of walls) add(g.mix(center, apply(matrix, center), .5));
      identify();
    }
  }
  const palette = [...new Set(colors)];
  // Where the clipping rim separates two walls, use the direction of
  // the ideal corner. Its null covector gives distance to a horocycle.
  const stones = sites.flatMap((p, i) => {
    if (kind === 'H' && vertices.includes(p) && !walls.some(w => w.to === p)) {
      const r = Math.hypot(p[0], p[1]);
      p = [p[0] / r, p[1] / r, -1];
    }
    return [...p, palette.indexOf(colors[i]) % inks.length];
  });
  return { stones, stoneCount: sites.length };
}

export default {
  id: 'pebbles', name: 'Pebbles', setup,
  glsl: `
    const vec3 stoneInk[8] = vec3[8](${inks.join(',')});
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
      vec3 color = stoneInk[ink] * mix(.35, 1., smoothstep(0., rim + .5*aa, gap));
      return mix(vec3(.0745, .0745, .0902), color, smoothstep(-.5*aa, .5*aa, gap));
    }
  `,
};
