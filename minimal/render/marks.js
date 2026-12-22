import { apply } from '../math.js';

export default {
  // One row of glyphs for this surface. A wall and its mate carry the same
  // letter, so a reflected sample reads the same key as the menu.
  setup({ G, center, walls, generators, group }, gpu) {
    const atlas = document.createElement('canvas');
    atlas.width = 64 * Math.max(1, generators.length);
    atlas.height = 64;
    const ctx = atlas.getContext('2d');
    ctx.font = 'bold 46px system-ui';
    ctx.textAlign = 'center';
    generators.forEach(({ name }, i) => ctx.fillText(name, i * 64 + 32, 44, 54));
    const labels = walls.flatMap(({ outward, from, to }, i) => {
      const [letter, ...rest] = group.wallWords[i],
        p = from && to ? G.mix(from, to, 0.5) : G.mix(center, apply(outward, center), 0.5);
      return [...p, rest.length ? 0 : Math.abs(letter)];
    });
    return { glyphs: gpu.texture(atlas), labels, show: 0, highlight: -1 };
  },
  glsl: `
    uniform sampler2D glyphs;
    uniform vec4 labels[MAX_WALLS];
    uniform float dpr;
    uniform int show, highlight;

    vec3 mark(Sample s, vec3 color) {
      if (show == 0 && highlight < 0) return color;
      // Differentiate before folding, so neighbors on opposite sides of a
      // seam agree on the width and orientation of the mark in screen pixels.
      vec3 dx = s.transform * dFdx(s.tile), dy = s.transform * dFdy(s.tile);
      if (s.wall < 0) return color;
      vec4 label = labels[s.wall];
      if (label.w == 0.) return color;
      bool lit = highlight >= 0 && labels[highlight].w == label.w;
      if (!lit && show == 0) return color;
      float room = 1. / max(1e-5, s.pixel * dpr);
      vec3 normal = walls[s.wall];
      vec2 gradient = vec2(dot(normal, dx), dot(normal, dy));
      float dist = abs(dot(normal, s.p)) / max(1e-8, dpr * length(gradient));
      vec3 line = shifts[s.wall].w < 0. ? vec3(.82,.87,.91) : vec3(.58,.89,.88);
      if (lit) line = vec3(1.,.84,.25);
      float radius = lit ? 1.3 : .65;
      float band = 1. - smoothstep(-.55, .55, (dist - radius) * dpr);
      float halo = exp(-.065 * dist * dist);
      float strength = lit ? mix(.4 * halo, 1., band) : .54 * band;
      color = mix(color, line, strength * smoothstep(1., 7., room));
      if (dist > 12. || room < 16. || (curvature > 0. && dot(s.p,label.xyz) <= 0.)) return color;

      // Resolve the offset from the middle of the wall in the screen basis.
      vec3 delta = s.p - label.xyz;
      vec3 n = cross(dx, dy);
      vec2 q = vec2(dot(delta, cross(dy,n)), dot(delta, cross(n,dx))) /
               max(1e-25, dpr * dot(n,n));
      float r = length(q);
      if (r > 10.) return color;
      vec2 uv = .5 + q * vec2(1., -1.) / 18.;
      uv.x = (label.w - 1. + uv.x) * 64. / float(textureSize(glyphs, 0).x);
      float letter = textureLod(glyphs, uv, 0.).a;
      vec3 badge = mix(vec3(.05,.07,.09), line, max(letter, smoothstep(7.8, 8.8, r)));
      return mix(color, badge, smoothstep(16., 34., room) * (1. - smoothstep(9., 10., r)));
    }
  `,
};
