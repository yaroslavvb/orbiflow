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
    return {
      entry: G.spinor(entry),
      hues: list.map((tile) => tile.hue),
      sizes: list.map((tile) => tile.sides.length),
      sides: table(24, (tile) => tile.sides.flatMap(beyond)),
      motions: table(24, (tile) => tile.sides.flatMap(over)),
      rays: table(36, (tile) => tile.rays.flat()),
    };
  },
  glsl: `
    uniform vec4 entry, sides[6 * TILES], motions[6 * TILES];
    uniform vec3 rays[12 * TILES];
    uniform int hues[TILES], sizes[TILES]; // of each, and how many sides it has
    ${colorsGLSL('lightTone', light)}
    ${colorsGLSL('deepTone', deep)}
    const vec3 ink = vec3(23.,33.,43.) / 255.;
    // How wide lines are on the surface, and in pixels of the screen at most.
    const vec2 flagLine = vec2(.016,1.6), sideLine = curvature < 0. ? vec2(.028,2.6) : flagLine;
    const vec2 cutLine = vec2(.056,4.2);

    // How much of a pixel a line covers that runs so far away.
    float line(vec2 look, float far, float pixel) {
      float wide = min(look.x/pixel,look.y*dpr);
      return clamp(min(wide,.5*wide-far/pixel+.5),0.,1.);
    }
    vec3 paint(Sample s) {
      float pixel = max(1e-6,s.pixel*inradius), side = s.hand;
      vec4 at = after(entry,1.,stand(s.p));
      vec3 p = placeOf(at);
      // Cross the first side that p lies beyond, and look at all again, until there is none.
      // Then the nearest of the first three is known, and the nearest of the cuts. Each loop
      // counts to a constant, or Apple's compiler makes it many times slower.
      int tile = 0, look = 0;
      float seam = 1e5, cut = 1e5;
      for (int n = 0; n < 100; n++) {
        if (look == sizes[tile]) break;
        vec4 wall = sides[6*tile+look];
        float beyond = dot(wall.xyz,p);
        if (beyond < 1e-6*max(1.,p.z)) {
          if (look < 3) seam = min(seam,-beyond); else cut = min(cut,-beyond);
          look++;
          continue;
        }
        if (wall.w == 0.) return mix(paper,ink,line(cutLine,edgeDistance(beyond),pixel));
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
        seam = cut = 1e5;
      }
      // Where the numbers cannot tell one image from the next, each is narrower than its lines.
      if (look < sizes[tile]) seam = 0.;
      // The ray next to p tells the tone. Light turns to deep across it, and across a seam.
      float nearest = 0., off = 1e5;
      for (int i = 0; i < 12; i++) {
        vec3 ray = rays[12*tile+i];
        if (ray.z == 0.) break;
        float along = dot(ray.xy,p.xy);
        if (along <= nearest) continue;
        nearest = along;
        off = ray.z*(ray.x*p.y-ray.y*p.x);
      }
      float ray = edgeDistance(abs(off));
      seam = edgeDistance(seam);
      float thin = max(line(flagLine,ray,pixel),line(sideLine,seam,pixel));
      int hue = hues[tile];
      float shade = .5+.5*side*sign(off)*min(1.,2.*min(ray,seam)/pixel);
      vec3 color = mix(mix(deepTone[hue],lightTone[hue],shade),.5*deepTone[hue],thin);
      return mix(color,ink,line(cutLine,edgeDistance(cut),pixel));
    }
  `,
};
