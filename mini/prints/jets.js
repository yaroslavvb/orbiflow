// Jets of ink from every feature of the surface, in a fluid that carries them away.
import { AGE } from '../clock.js';
import { flowOf } from '../landing.js';
import { room } from '../math.js';
import { INKS, palette } from '../palette.js';
import { atlasGLSL } from './jets/atlas.js';
import { fluid } from './jets/fluid.js';
import { copiesOf, nozzles } from './jets/nozzles.js';
import { ribbonGLSL } from './jets/ribbon.js';

// The features take the inks in turn, in the order of their list. A symmetry shifts
// these inks and never gives a whole cell one of them. Without one, or with a timing
// alone, there are all eight to take.
const colored = (tc) => tc.shifts.some(([shift]) => shift);
const inksOf = (tc) => (colored(tc) ? palette(tc.n) : INKS);
const tonesOf = (tc) => ({ tones: inksOf(tc).flatMap(({ deep, light }) => [...deep, ...light]) });
// A jet mixes the two tones of its ink with white. A single atlas page
// holds the mixture. With a page for each ink, the display mixes them.
const tonesGLSL = `
  uniform vec3 tones[${2 * INKS.length}];
  mat3 tonesOf(int ink) { return mat3(tones[2*ink],tones[2*ink+1],vec3(1.)); }`;

// Each jet has a flat nozzle, a slit that hangs over the fluid across its stream. A sheet of ink
// comes down from it, bends and lands on a line. What flows over that line takes the ink along, so
// a ribbon begins with a straight edge, as wide as the slit. Every jet goes round on a clock of its
// own. It starts with a flash, and for almost half of the round it has no ink and only pushes.
const jetsGLSL = (jets, copies) => `
  ${tonesGLSL}
  // A jet has a radius, a push, a sway and a slower sway. Its slot is the place of its
  // ink in the palette, and its number sets its clock. A copy of it has a place with a
  // direction, the four numbers of copies.js and the jet that owns it.
  uniform vec4 jets[${jets}], places[${copies}], copies[${copies}];
  uniform int slots[${jets}], owners[${copies}], copyCount;

  // The clock of a copy in periods, on a page with this clock.
  float timeOf(vec4 copy, vec2 clock, float seconds) {
    return copy.z*(clock.y*seconds/PERIOD + clock.x) + copy.y;
  }
  // The rounds of so many seconds in a time given in periods. With a symmetry in
  // time a whole number of them fills the period, or else an age.
  float rounds(float time, float length) {
    float n = PERIOD/length;
    return time*(phases>1. ? max(1.,round(n)) : round(n*${AGE}.)/${AGE}.);
  }
  // Where a jet is in its round. Inks take turns on a common clock, or the
  // whole picture would beat from one to the other.
  float progress(int id, float time) {
    float k = float(id), wait = phases>1. ? float(slots[id])/float(planes) : 0.;
    return fract(rounds(time,4.6+.43*mod(k,5.)) + .618034*k + wait);
  }
  float flash(float x) { return x < .07 ? smoothstep(0.,.07,x) : exp((.07-x)/.2); }
  float inked(float x) { return 1.-smoothstep(.479,.48,x)+smoothstep(.92,.921,x); }

  // How wide half of a slit is, and how far behind its jet it hangs, in radii. That hides the eddies
  // behind a jet, and one beside a mirror hangs over it.
  const float HALF = 1.2, SLIT = 1.6;
  // The way from a jet to a place of the disc, in its radii.
  vec2 wayTo(vec2 z, int i) {
    vec2 at = places[i].xy, m = vec2(1.,0.)+.25*curvature*times(bar(at),z);
    return times(z-at,bar(m))/(dot(m,m)*jets[owners[i]].x);
  }
  // Where a jet looks at a time of its clock, and how such a way goes ahead and aside from there. A
  // jet and its image see the same from both sides of a wall.
  vec2 aheadOf(int i, float time) {
    vec4 jet = jets[owners[i]];
    float k = float(owners[i]);
    float angle = jet.z*sin(TAU*rounds(time,7.9+.83*k)+2.4*k) + jet.w*sin(TAU*rounds(time,20.5)+k);
    return times(places[i].zw,vec2(cos(angle),copies[i].w*sin(angle)));
  }
  vec2 seen(vec2 way, int i, float time) { return times(way,bar(aheadOf(i,time)))*vec2(1.,copies[i].w); }
  // How long a texel at p is in these radii.
  float grain(vec2 p, int i) { return length(texel())*scale(p)/jets[owners[i]].x; }

  // The copies of jets that reach a texel of the flow, by number from 1. Beyond 2.7 radii
  // nothing is seen of one, and no more than four are so near, up to an order of 35.
  vec4 nearby(vec2 p) {
    vec4 list = vec4(0.);
    for (int i = 0; i < copyCount; i++)
      if (length(wayTo(spotOf(p),i)) < 2.7+.5*grain(p,i)) list = vec4(float(i+1),list.xyz);
    return list;
  }
  uniform sampler2D lists; // of each texel
  vec4 listAt(vec2 p) { return texelFetch(lists,ivec2(flowUV(p)*vec2(textureSize(lists,0))),0); }

  // Whether the flow goes a quarter of a radius in a 60th of a second near one of these jets.
  bool swift(vec4 list, vec2 v) { return list.x > 0. && length(v) > 15.*jets[owners[int(list.x)-1]].x; }

  // The flow after the push of the jets that blow, all along their slits.
  vec2 push(vec2 p, vec2 v) {
    vec2 xy = spotOf(p), clock = clockAt(p);
    vec4 list = listAt(p);
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1, id = owners[i];
      if (copies[i].z*clock.y < 0.) continue;
      float time = timeOf(copies[i],clock,seconds), x = progress(id,time);
      float strength = smoothstep(0.,.3,seconds)*jets[id].y*(.76+1.05*flash(x)-.18*inked(x));
      vec2 off = seen(wayTo(xy,i),i,time);
      v += dt*strength*exp(-off.x*off.x-pow(abs(off.y)/HALF,4.))*times(along(places[i].xy,xy),aheadOf(i,time));
    }
    return v;
  }

  ${ribbonGLSL}`;

function sourceOf(scene, tc) {
  const jets = nozzles(scene, tc);
  const copies = jets.flatMap((jet, owner) => copiesOf(scene, tc, jet).map((copy) => ({ ...copy, owner })));
  const uniforms = {
    ...tonesOf(tc),
    planes: colored(tc) ? tc.n : 1,
    jets: jets.flatMap(({ radius, push, sway, wander }) => [radius, push, sway, wander]),
    slots: jets.map(({ feature, own }) => (scene.features.indexOf(feature) + own) % inksOf(tc).length),
    places: copies.flatMap((c) => c.place),
    copies: copies.flatMap((c) => c.copy),
    owners: copies.map((c) => c.owner),
    copyCount: copies.length,
  };
  return { glsl: jetsGLSL(room(jets.length, 12), room(copies.length, 24)), uniforms };
}

export default {
  id: 'jets',
  name: 'Jets',
  animated: true,
  create: (gpu, scene, run, tc) => fluid(gpu, scene, run, tc, sourceOf(scene, tc), flowOf(scene, tc)),
  uniforms: (scene, tc) => tonesOf(tc),
  glsl: `
    ${atlasGLSL}
    ${tonesGLSL}
    uniform sampler2D dye;
    vec3 paint(Sample s) {
      // The far side of a bare sphere is not on the page. The ink fades before it.
      float seen = 1.-smoothstep(3.9,5.,length(fromPage(s.uv)));
      // Derivatives of atlas addresses jump at seams. Pick the mip level
      // from the continuous area a screen pixel covers before folding.
      // In small copies take a softer one, or thin ribbons would twinkle.
      float width = inradius*s.pixel / conformal(fromPage(s.uv));
      vec2 texels = vec2(textureSize(dye,0))/(side*span);
      float lod = log2(max(1.,width*sqrt(texels.x*texels.y)));
      lod += min(.25,lod);
      // Every page holds the same amount. Add their colors and keep one amount.
      vec4 sum = vec4(0.);
      for (int i = 0; i < planes; i++) {
        mat4 pigment = planes==1 ? mat4(1.) : mat4(tonesOf(shifted(i,s.shift)));
        sum = vec4(sum.rgb,0.) + pigment*textureLod(dye,address(s.uv,s.clock,i),lod);
      }
      // Ink over black, a bright one a little brighter. It is cut at one only
      // after that, or an ink would change its hue as it fades.
      float bright = dot(sum.rgb,vec3(.30,.59,.11))/max(sum.a,.001);
      return seen*min(vec3(1.),sum.rgb*(1.+.3*smoothstep(.15,.75,bright)));
    }`,
};
