// Jets of ink from every feature of the surface, in a fluid that carries them away.
import { AGE } from '../clock.js';
import { flowOf } from '../landing.js';
import { room } from '../math.js';
import { INKS, palette } from '../palette.js';
import { atlasGLSL } from './jets/atlas.js';
import { fluid } from './jets/fluid.js';
import { copiesOf, nozzles } from './jets/nozzles.js';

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

// Each jet goes round on a clock of its own. It flashes white, streams in
// bands of its two tones and lays black ink for almost half of the round.
const jetsGLSL = (jets, copies) => `
  ${tonesGLSL}
  // A jet has a radius, a push, a sway and a slower sway. Its slot is the place of its
  // ink in the palette, and its rhythm the number that sets its clock. A copy of it has
  // a place with a direction, the four numbers of copies.js and the jet that owns it.
  uniform vec4 jets[${jets}], places[${copies}], copies[${copies}];
  uniform int slots[${jets}], rhythms[${jets}], owners[${copies}], copyCount;

  // The square of the distance from p to a place. This measure and the heading
  // below are the same for a jet and its image, seen from both sides of a wall.
  float square(vec2 p, vec2 at) {
    vec2 delta = fromPage(fract(p*side))-at;
    return dot(delta,delta)*scale(p)*conformal(at);
  }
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
    float k = float(rhythms[id]), wait = phases>1. ? float(slots[id])/float(planes) : 0.;
    return fract(rounds(time,4.6+.43*mod(k,5.)) + .618034*k + wait);
  }
  float flash(float x) { return x < .07 ? smoothstep(0.,.07,x) : exp((.07-x)/.2); }
  float black(float x) { return smoothstep(.46,.5,x) - smoothstep(.9,.94,x); }
  float waking(float seconds) { return smoothstep(0.,.8,seconds); }

  // The copies of jets that reach a texel of the flow, by number from 1. Beyond 2.7 radii
  // nothing is seen of one, and no more than four are so near, up to an order of 35.
  vec4 nearby(vec2 p) {
    vec4 list = vec4(0.);
    for (int i = 0; i < copyCount; i++) {
      float reach = 2.7*jets[owners[i]].x+.5*length(texel())*scale(p);
      if (square(p,places[i].xy) < reach*reach) list = vec4(float(i+1),list.xyz);
    }
    return list;
  }
  uniform sampler2D lists; // of each texel
  vec4 listAt(vec2 p) { return texelFetch(lists,ivec2(flowUV(p)*vec2(textureSize(lists,0))),0); }

  // The flow after the push of the jets that blow.
  vec2 push(vec2 p, vec2 v) {
    vec2 xy = fromPage(fract(p*side)), clock = clockAt(p);
    vec4 list = listAt(p);
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1, id = owners[i];
      vec4 jet = jets[id], place = places[i], copy = copies[i];
      if (copy.z*clock.y < 0.) continue;
      float k = float(rhythms[id]), time = timeOf(copy,clock,seconds), x = progress(id,time);
      float angle = jet.z*sin(TAU*rounds(time,7.9+.83*k)+2.4*k) + jet.w*sin(TAU*rounds(time,20.5)+k);
      vec2 ahead = times(along(place.xy,xy),times(place.zw,vec2(cos(angle),copy.w*sin(angle))));
      float strength = waking(seconds)*jet.y*(.58+1.05*flash(x)+.18*black(x));
      v += dt*strength*exp(-square(p,place.xy)/(jet.x*jet.x))*ahead;
    }
    return v;
  }
  // The ink that the jets of one kind lay at p, as far as it shows, and how much still
  // shows of what is below. The jets of the other kind swallow the ink that comes to them.
  // A dark jet lays black ink. Where there are two kinds it lays none and wipes its spot, or
  // the black would cut into the ink of the others.
  vec4 lay(vec2 p, float way, float seconds, float dt, inout float shows) {
    vec2 clock = clockAt(p);
    vec4 laid = vec4(0.), list = listAt(p);
    float left = 1., spots = 0.;
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1, id = owners[i];
      vec4 jet = jets[id], copy = copies[i];
      float k = float(rhythms[id]), time = timeOf(copy,clock,seconds), x = progress(id,time);
      float light = flash(x), dark = black(x);
      float tone = 1.-smoothstep(.3,.7,abs(mod(2.*rounds(time,1.1)+.37*k,2.)-1.));
      vec3 color = mix(vec3(1.-tone,tone,0.),vec3(0.,0.,1.),.6*light*light)*(1.-dark);
      // On the pages of the other inks it lays black, to cover them too.
      if (planes == 1) color = tonesOf(slots[id])*color;
      else if (shifted(slots[id],copy.x) != inkAt(p)) color = vec3(0.);
      float size = jet.x*(.34+.66*waking(seconds))*(.8+.45*light+.28*dark);
      // A flat spot with a clean edge. A jet without a push is laid slowly.
      float spot = (jet.y>0. ? 90. : 8.)*dt*exp(-pow(square(p,places[i].xy)/(1.7*size*size),2.));
      if (way*copy.z*clock.y < 0.) { left *= exp(-spot); continue; }
      laid += spot*vec4(color,phases>divisions ? 1.-dark : 1.);
      spots += spot;
    }
    // What several copies lay on one spot mixes by weight and then covers
    // the old ink. So a jet and its image agree on the wall between them.
    float cover = 1.-exp(-spots);
    vec4 ink = shows*cover*laid/max(spots,1e-9);
    shows *= left*(1.-cover);
    return ink;
  }`;

function sourceOf(scene, tc) {
  const jets = nozzles(scene, tc);
  const copies = jets.flatMap((jet, owner) => copiesOf(scene, tc, jet).map((copy) => ({ ...copy, owner })));
  const uniforms = {
    ...tonesOf(tc),
    planes: colored(tc) ? tc.n : 1,
    jets: jets.flatMap(({ radius, push, sway, wander }) => [radius, push, sway, wander]),
    slots: jets.map(({ feature, own }) => (scene.features.indexOf(feature) + own) % inksOf(tc).length),
    rhythms: jets.map((j) => j.rhythm),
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
    // Ink over black, a bright one a little brighter. It is cut at one only
    // after that, or an ink would change its hue as it fades.
    vec3 lamp(vec4 layer) {
      vec3 ink = layer.rgb/max(layer.a,.001);
      return layer.rgb*(1.+.18*smoothstep(.15,.75,dot(ink,vec3(.30,.59,.11))));
    }
    vec3 paint(Sample s) {
      // The far side of a bare sphere is not on the page. The ink fades before it.
      float seen = 1.-smoothstep(3.9,5.,length(fromPage(s.uv)));
      // Derivatives of atlas addresses jump at seams. Pick the mip level
      // from the continuous area a screen pixel covers before folding.
      float width = inradius*s.pixel / conformal(fromPage(s.uv));
      vec2 texels = vec2(textureSize(dye,0))/(side*span);
      float lod = log2(max(1.,width*sqrt(texels.x*texels.y)));
      // Every page holds the same amount. Add their colors and keep one amount.
      vec4 sharp = vec4(0.), soft = vec4(0.);
      for (int i = 0; i < planes; i++) {
        vec2 p = address(s.uv,s.clock,i);
        mat4 pigment = planes==1 ? mat4(1.) : mat4(tonesOf(shifted(i,s.shift)));
        sharp = vec4(sharp.rgb,0.) + pigment*textureLod(dye,p,lod);
        soft = vec4(soft.rgb,0.) + pigment*textureLod(dye,p,lod+2.);
      }
      // Only bright ink glows.
      vec3 glow = min(vec3(1.),lamp(soft));
      return seen*min(vec3(1.),lamp(sharp)+.3*glow*max(0.,max(glow.r,max(glow.g,glow.b))-.15));
    }`,
};
