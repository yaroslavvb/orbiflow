import { jetPalette } from '../palette.js';
import { fluid } from './jets/fluid.js';
import { copiesOf, nozzles } from './jets/nozzles.js';
import { atlas } from './jets/stencils.js';

// A jet mixes the two tones of its ink with white. A single atlas page
// holds the mixture. With a page for each ink, the display mixes them.
const inks = `
  uniform vec3 inkA[8], inkB[8];
  mat3 tones(int ink) { return mat3(inkA[ink],inkB[ink],vec3(1.)); }`;

// Each jet goes round on a clock of its own. It flashes white, streams in
// bands of its two tones and lays black ink for almost half of the round.
const injection = (jets, copies) => `
  ${inks}
  // The radius and push of a jet, its sway and a slower one. Where a copy
  // stands and looks, and how the walls on the way act on ink, clock and side.
  uniform vec4 jets[${jets}], places[${copies}], actions[${copies}];
  uniform int slots[${jets}], rhythms[${jets}], owners[${copies}];
  uniform float seconds;

  // The rounds of so many seconds in a time given in periods. With a symmetry
  // in time a whole number of them fills the period.
  float rounds(float time, float length) {
    float n = PERIOD/length;
    return time*(phases>1. ? max(1.,round(n)) : n);
  }
  // Turn one direction by another.
  vec2 turn(vec2 a, vec2 b) { return mat2(a,-a.y,a.x)*b; }
  vec4 inject(vec2 p, vec4 value, bool ink) {
    vec2 xy = disc(fract(p*side)), clock = clockAt(p);
    float now = clock.y*seconds/PERIOD + clock.x, live = smoothstep(0.,.8,seconds);
    vec4 laid = vec4(0.);
    for (int i = 0; i < ${copies}; i++) {
      int id = owners[i];
      vec4 jet = jets[id], action = actions[i];
      // This measure of distance and the heading below are the same for a jet
      // and its image, seen from both sides of a wall.
      vec2 at = places[i].xy, delta = xy-at;
      float d2 = dot(delta,delta)*scale(p)*conformal(at);
      // A copy that runs backwards shows a film. Its own jets do not blow, but
      // swallow the ink that comes to them.
      bool drain = action.z*clock.y < 0.;
      if (d2 > 20.*jet.x*jet.x || (drain && !ink)) continue;
      float k = float(rhythms[id]), time = action.z*now + action.y;
      // Inks take turns on a common clock, or the whole picture would beat from
      // one to the other.
      float share = phases>1. ? float(slots[id])/float(planes) : 0.;
      float x = fract(rounds(time,4.6+.43*mod(k,5.)) + .618034*k + share);
      float light = x < .07 ? smoothstep(0.,.07,x) : exp((.07-x)/.2);
      float dark = smoothstep(.46,.5,x) - smoothstep(.9,.94,x);
      if (!ink) {
        float angle = jet.z*sin(TAU*rounds(time,7.9+.83*k)+2.4*k) + jet.w*sin(TAU*rounds(time,20.5)+k);
        vec2 way = normalize(vec2(1.,0.)+.25*curvature*turn(vec2(at.x,-at.y),xy));
        vec2 ahead = turn(turn(way,way),turn(places[i].zw,vec2(cos(angle),action.w*sin(angle))));
        value.xy += dt*live*jet.y*(.58+1.05*light+.18*dark)*exp(-d2/(jet.x*jet.x))*ahead;
        continue;
      }
      float tone = 1.-smoothstep(.3,.7,abs(mod(2.*rounds(time,1.1)+.37*k,2.)-1.));
      vec3 color = mix(vec3(1.-tone,tone,0.),vec3(0.,0.,1.),.6*light*light)*(1.-dark);
      // On the pages of the other inks it lays black, to cover them too.
      if (planes == 1) color = tones(slots[id])*color;
      else if (colorIndex(action.x,slots[id]) != inkAt(p)) color = vec3(0.);
      float size = jet.x*(.34+.66*live)*(.8+.45*light+.28*dark);
      // A flat spot with a clean edge. A light is laid slowly.
      float spot = (jet.y>0. ? 90. : 8.)*dt*exp(-pow(d2/(1.7*size*size),2.));
      if (drain) value *= exp(-spot);
      else laid += spot*vec4(color,1.);
    }
    // What several copies lay on one spot mixes by weight and then covers
    // the old ink. So a jet and its image agree on the wall between them.
    return laid.a > 0. ? mix(value,vec4(laid.rgb/laid.a,1.),1.-exp(-laid.a)) : value;
  }`;

function sources(scene, tc) {
  const jets = nozzles(scene, tc),
    copies = jets.flatMap((jet, owner) => copiesOf(scene, tc, jet).map((copy) => ({ ...copy, owner })));
  const uniforms = {
    ...jetPalette(scene, tc, jets),
    jets: jets.flatMap(({ radius, push, sway, wander }) => [radius, push, sway, wander]),
    places: copies.flatMap((c) => c.place),
    actions: copies.flatMap((c) => c.action),
    rhythms: jets.map((j) => j.rhythm),
    owners: copies.map((c) => c.owner),
  };
  return { glsl: injection(jets.length, copies.length), uniforms };
}

export default {
  id: 'jets',
  name: 'Jets',
  animated: true,
  create: (gpu, scene, run, tc) => fluid(gpu, scene, run, tc, sources(scene, tc)),
  glsl: `
    ${atlas}
    ${inks}
    uniform sampler2D dye;
    // Ink over black, a bright one a little brighter. It is cut at one only
    // after that, or an ink would change its hue as it fades.
    vec3 lamp(vec4 layer) {
      vec3 ink = layer.rgb/max(layer.a,.001);
      return layer.rgb*(1.+.18*smoothstep(.15,.75,dot(ink,vec3(.30,.59,.11))));
    }
    vec3 paint(Sample s) {
      // The far side of a bare sphere is not on the page.
      if (s.uv != clamp(s.uv,0.,1.)) return vec3(0.);
      // Derivatives of atlas addresses jump at seams. Pick the mip level
      // from the continuous area a screen pixel covers before folding.
      float width = cellScale*s.pixel / conformal(disc(s.uv));
      float lod = log2(max(1.,width*float(textureSize(dye,0).x)/(side.x*sqrt(span.x*span.y))));
      // Every page holds the same amount. Add their colors and keep one amount.
      vec4 sharp = vec4(0.), soft = vec4(0.);
      for (int i = 0; i < planes; i++) {
        vec2 p = address(s.uv,s.clock,i);
        mat4 pigment = planes==1 ? mat4(1.) : mat4(tones(colorIndex(s.ink,i)));
        sharp = vec4(sharp.rgb,0.) + pigment*textureLod(dye,p,lod);
        soft = vec4(soft.rgb,0.) + pigment*textureLod(dye,p,lod+2.);
      }
      // Only bright ink glows.
      vec3 glow = min(vec3(1.),lamp(soft));
      return min(vec3(1.),lamp(sharp)+.3*glow*max(0.,max(glow.r,max(glow.g,glow.b))-.15));
    }`,
};
