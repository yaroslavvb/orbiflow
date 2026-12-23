// The generators on the picture, as in the full app. A turn wears the mark of
// its order at its center, a lens, a triangle, a square and so on. Any other
// motion is the line of its wall.
export default {
  uniforms({ walls, generators, group }) {
    // A wall has the number of its generator, also where it is a copy of one, as
    // in the word b a b⁻¹. Other mirrors and turns show too, with −1. The rest is 0.
    const undoes = (a, b) => a === -b || (a === b && generators[Math.abs(a) - 1].what.order === 2);
    const core = (word) => (word.length > 2 && undoes(word[0], word.at(-1)) ? core(word.slice(1, -1)) : word);
    const numbers = walls.map(({ what }, i) => {
      const [letter, ...rest] = core(group.wallWords[i]);
      if (!rest.length) return Math.abs(letter);
      return ['mirror', 'turn'].includes(what.type) ? -1 : 0;
    });
    const centers = walls.flatMap(({ what }) =>
      what.type === 'turn' ? [...what.center, what.order] : [0, 0, 0, 0],
    );
    return { numbers, centers };
  },
  glsl: `
    uniform float numbers[MAX_WALLS];
    uniform vec4 centers[MAX_WALLS]; // of a turn, with its order
    uniform int show, highlight; // 1 to show them all, the number of the one lit or 0

    // How far q lies outside the mark of a turn, with a corner on the x axis.
    float outside(vec2 q, float order, float size) {
      if (order == 2.) return length(vec2(q.x,abs(q.y)+1.05*size)) - 1.45*size;
      float wedge = PI/order, a = abs(mod(atan(q.y,q.x)+wedge,2.*wedge)-wedge);
      return length(q)*cos(wedge-a) - size*cos(wedge);
    }
    vec3 mark(Sample s, vec3 color) {
      if (show == 0 && highlight == 0) return color;
      // Differentiate before folding, so neighbors on opposite sides of a seam
      // agree on the width and the place of a mark in CSS pixels.
      vec3 dx = dpr * s.transform * dFdx(s.seen), dy = dpr * s.transform * dFdy(s.seen);
      float room = 1. / max(1e-5, s.pixel * dpr), strength = 0.;
      vec3 ink = vec3(0.);
      for (int i = 0; i < wallCount; i++) {
        vec3 normal = walls[i];
        vec4 center = centers[i];
        bool turn = center.w > 0., lit = highlight > 0 && numbers[i] == float(highlight);
        // The two walls at the center of a turn share its mark.
        if ((turn && i != s.wall) || (!lit && (show == 0 || numbers[i] == 0.))) continue;
        vec2 slope = vec2(dot(normal, dx), dot(normal, dy));
        float steep = max(1e-8, length(slope)), d = abs(dot(normal, s.p)) / steep - (lit ? 1.3 : .65);
        if (turn) {
          // Resolve the offset from the center along the wall and across it. The
          // wall goes away from the center. On a sphere a turn has two of them.
          if (curvature > 0.) center.xyz *= sign(dot(s.p, center.xyz));
          vec3 delta = s.p - center.xyz, n = cross(dx, dy);
          vec2 q = vec2(dot(delta, cross(dy, n)), dot(delta, cross(n, dx))) / max(1e-25, dot(n, n));
          q = vec2(abs(q.x*slope.y - q.y*slope.x), dot(q, slope)) / steep;
          d = outside(q, center.w, min(lit ? 8.5 : 5.6, .35*room));
        }
        float band = 1. - smoothstep(-.55, .55, d * dpr);
        band = lit ? max(band, .4 * exp(-.065 * d * d)) : turn ? .8 * band : .54 * band;
        if (band <= strength) continue;
        strength = band;
        ink = lit ? vec3(1.,.84,.25) : turn || shifts[i].w < 0. ? vec3(.82,.87,.91) : vec3(.58,.89,.88);
      }
      return mix(color, ink, strength * smoothstep(1., 7., room));
    }
  `,
};
