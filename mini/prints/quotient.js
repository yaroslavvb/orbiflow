// The surface in its pieces, as the full app paints it: a hue for each pair of pants, cut
// from its middle into flags that are light and deep in turn, with ink along the cuts. A
// surface without cuts shows the triangles of a bigger group that it is a quotient of.
import { colorsGLSL } from '../palette.js';

const light = ['#4A89B8', '#44A08C', '#D99445', '#C46B6B', '#8869B0', '#7AA36B'];
const deep = ['#1F5580', '#1D6B5B', '#A35E18', '#873A3A', '#543A78', '#486C3B'];

export default {
  id: 'quotient',
  name: 'Quotient',
  uniforms({ G, tiles: { entry, list } }) {
    // As many numbers for each tile, with zeros where it has fewer.
    const table = (size, of) => list.flatMap((tile) => Object.assign(Array(size).fill(0), of(tile)));
    // The tile beyond a side by its number from 1 on, with a minus where the motion there
    // turns the plane over, and 0 for none.
    const beyond = ({ line, to, motion }) => [...line, motion ? G.hand(motion) * (to + 1) : 0];
    const over = ({ motion }) => (motion ? G.spinor(motion) : [0, 0, 0, 0]);
    // From a side to the next one: 0 where they meet in a cusp, and else more than a screen has.
    const gap = ({ line }, i, sides) =>
      G.curvature < 0 && Math.abs(G.form(line, sides[(i + 1) % 3].line) + 1) < 1e-4 ? 0 : 1e5;
    return {
      entry: G.spinor(entry),
      hues: list.map((tile) => tile.hue),
      sizes: list.map((tile) => tile.sides.length),
      sides: table(24, (tile) => tile.sides.flatMap(beyond)),
      motions: table(24, (tile) => tile.sides.flatMap(over)),
      rays: table(36, (tile) => tile.rays.flat()),
      gaps: table(3, (tile) => tile.sides.slice(0, 3).map(gap)),
    };
  },
  glsl: `
    uniform vec4 entry, sides[6 * TILES], motions[6 * TILES];
    uniform vec3 rays[12 * TILES], gaps[TILES];
    uniform int hues[TILES], sizes[TILES]; // of each, and how many sides it has
    ${colorsGLSL('lightTone', light)}
    ${colorsGLSL('deepTone', deep)}
    const vec3 ink = vec3(23.,33.,43.) / 255.;
    // How wide lines are on the surface, and in pixels of the screen at most.
    const vec2 flagLine = vec2(.016,1.6), sideLine = curvature < 0. ? vec2(.028,2.6) : flagLine;
    const vec2 cutLine = vec2(.056,4.2);

    // How far away an edge runs, and how long a unit of the surface is there, both in pixels across
    // the edge. Where a ball turns away from us that is not the same as along it.
    vec2 across(vec3 edge, mat3 frame, mat2 steps) {
      vec3 seen = edge*frame;
      vec2 way = seen.xy/max(1e-6,length(seen.xy)); // straight to it
      return vec2(edgeDistance(abs(seen.z)),1.)*dpr/max(1e-9,length(way*steps));
    }
    // How much of a pixel the line on such an edge covers.
    float line(vec2 look, vec2 far) {
      float wide = min(look.x*far.y,look.y*dpr);
      return clamp(min(wide,.5*wide-far.x+.5),0.,1.);
    }
    vec3 paint(Sample s) {
      float side = s.hand;
      mat2 steps = mat2(within(s.p,s.right),within(s.p,s.up));
      vec4 at = after(entry,1.,stand(s.p));
      vec3 p = placeOf(at);
      // Cross the first side that p lies beyond, and look at all again, until there is none.
      // Each loop counts to a constant, or Apple's compiler makes it many times slower.
      int tile = 0, look = 0;
      for (int n = 0; n < 100; n++) {
        if (look == sizes[tile]) break;
        vec4 wall = sides[6*tile+look];
        float beyond = dot(wall.xyz,p);
        if (beyond < 1e-6*max(1.,p.z)) { look++; continue; }
        if (wall.w == 0.) return mix(paper,ink,line(cutLine,across(wall.xyz,matrixOf(at,side*s.hand),steps)));
        vec4 over = motions[6*tile+look];
        // Up a cusp hundreds of mirror images can lie on the way. The motion over two sides that
        // meet there is 1 + m with m m = 0, so n times that is 1 + n m. Take them in one leap.
        for (int i = 1; i < 3; i++) {
          int other = 6*tile+(look+i)%3;
          vec4 both = after(motions[other],-1.,over);
          float wide = -beyond-dot(sides[other].xyz,p); // one image, up here
          if (look < 3 && abs(abs(both.x)-1.) < 1e-5 && wide > 3e-6*p.z)
            at = after(vec4(1.,floor(.5*beyond/wide)*sign(both.x)*both.yzw),1.,at);
        }
        at = after(over,sign(wall.w),at);
        p = placeOf(at);
        side *= sign(wall.w);
        tile = int(abs(wall.w)) - 1;
        look = 0;
      }
      // The nearest of the first three sides, and of the cuts. Two sides that meet in a cusp leave less and
      // less room, and none where the numbers cannot tell one image from the next.
      mat3 frame = matrixOf(at,side*s.hand);
      vec2 seam = vec2(1e5,1.), cut = seam;
      vec3 ways = vec3(0.);
      for (int i = 0; i < 6; i++) {
        if (i == sizes[tile]) break;
        vec2 far = across(sides[6*tile+i].xyz,frame,steps);
        if (i < 3) ways[i] = far.x;
        if (i < 3) { if (far.x < seam.x) seam = far; } else if (far.x < cut.x) cut = far;
      }
      ways += ways.yzx+gaps[tile];
      float room = min(ways.x,min(ways.y,ways.z));
      if (look < sizes[tile]) seam.x = room = 0.;
      // The ray next to p tells the tone. Light turns to deep across it, and across a seam.
      float nearest = 0., off = 1.;
      vec3 next = vec3(0.);
      for (int i = 0; i < 12; i++) {
        vec3 ray = rays[12*tile+i];
        if (ray.z == 0.) break;
        float along = dot(ray.xy,p.xy);
        if (along <= nearest) continue;
        nearest = along;
        next = vec3(-ray.y,ray.x,0.);
        off = ray.z*dot(next,p);
      }
      vec2 ray = nearest > 0. ? across(next,frame,steps) : vec2(1e5,1.);
      // There the lines let go once they cover a third, or they would cover all, and both tones run into one.
      float thin = max(line(flagLine,ray),line(sideLine,seam))*min(1.,room/((nearest > 0. ? 13. : 8.)*dpr));
      int hue = hues[tile];
      float shade = .5+.5*side*sign(off)*min(1.,2.*min(min(ray.x,seam.x),room/8.));
      vec3 color = mix(mix(deepTone[hue],lightTone[hue],shade),.5*deepTone[hue],thin);
      return mix(color,ink,line(cutLine,cut));
    }
  `,
};
