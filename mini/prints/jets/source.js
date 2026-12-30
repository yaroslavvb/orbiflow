// What the jets do: when each blows, how hard and where to, and in which ink.
import { AGE } from '../../clock.js';
import { room } from '../../math.js';
import { INKS, palette } from '../../palette.js';
import { imagesOf, nozzles } from './nozzles.js';
import { streamGLSL } from './stream.js';

// The features take the inks in turn, in the order of their list. A symmetry shifts
// these inks and never gives a whole cell one of them. Without one, or with a timing
// alone, there are all eight to take.
const colored = (tc) => tc.shifts.some(([shift]) => shift);
const inksOf = (tc) => (colored(tc) ? palette(tc.n) : INKS);

// Each jet blows from a place of its own, on a clock of its own. There a nozzle gives its ink, or beside a mirror
// nearer to that, as stream.js says. A round starts with a flash, in which it blows harder.
const jetsGLSL = (jets, copies) => `
  uniform vec3 tones[${2 * INKS.length}]; // the two of each ink
  // A jet has a radius, a push, a sway and a slower sway. Its slot is the place of its ink in the
  // palette, and its rhythm the number that sets its clock. A copy of it has a place with a direction,
  // the four numbers of copies.js and the jet that owns it.
  uniform vec4 jets[${jets}], places[${copies}], copies[${copies}];
  uniform vec3 mirrors[${jets}]; // the one beside each jet, as a line that it sees, in its radii. None begins with 0, 0
  uniform int slots[${jets}], rhythms[${jets}], owners[${copies}], copyCount;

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

  // The way from a jet to a place of the disc, in its radii.
  vec2 wayTo(vec2 z, int i) {
    vec2 at = places[i].xy, m = vec2(1.,0.)+.25*curvature*times(bar(at),z);
    return times(z-at,bar(m))/(dot(m,m)*jets[owners[i]].x);
  }
  // The same as it sees that, when it does not sway.
  vec2 seenFrom(int i, vec2 z) { return times(wayTo(z,i),bar(places[i].zw)); }
  // Where a jet looks at a time of its clock. Its image across a wall looks there as in a mirror.
  vec2 aheadOf(int i, float time) {
    vec4 jet = jets[owners[i]];
    float k = float(rhythms[owners[i]]);
    float angle = jet.z*sin(TAU*rounds(time,7.9+.83*k)+2.4*k) + jet.w*sin(TAU*rounds(time,20.5)+k);
    return times(places[i].zw,vec2(cos(angle),copies[i].w*sin(angle)));
  }
  // How long a texel at p is in these radii.
  float grain(vec2 p, int i) { return length(texel())*scale(p)/jets[owners[i]].x; }

  // The copies of jets that reach a texel of the flow, by number from 1. Beyond 2.7 radii nothing is
  // seen of one, and on the surfaces of the catalog no more than four are so near. In a wide cell that
  // somebody types some texels have more, up to seven on ∗7777, and leave out the first.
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

  // The flow after the push of the jets that blow.
  vec2 push(vec2 p, vec2 v) {
    vec2 xy = spotOf(p), clock = clockAt(p);
    vec4 list = listAt(p);
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1, id = owners[i];
      if (copies[i].z*clock.y < 0.) continue;
      float time = timeOf(copies[i],clock,seconds), x = progress(id,time);
      float strength = smoothstep(0.,.3,seconds)*jets[id].y*(.67+1.05*flash(x));
      vec2 off = wayTo(xy,i);
      v += dt*strength*exp(-dot(off,off))*times(along(places[i].xy,xy),aheadOf(i,time));
    }
    return v;
  }

  ${streamGLSL}`;

// All of it as GLSL and its uniforms.
export function sourceOf(scene, tc) {
  const inks = inksOf(tc);
  const jets = nozzles(scene, tc);
  const copies = jets.flatMap((jet, owner) => imagesOf(scene, tc, jet).map((copy) => ({ ...copy, owner })));
  const uniforms = {
    tones: inks.flatMap(({ deep, light }) => [...deep, ...light]),
    paletteSize: inks.length, // eight without a symmetry, where a palette would have one
    planes: colored(tc) ? tc.n : 1,
    jets: jets.flatMap(({ radius, push, sway, wander }) => [radius, push, sway, wander]),
    mirrors: jets.flatMap(({ mirror }) => mirror),
    rhythms: jets.map((jet) => jet.rhythm),
    usual: jets[0].usual,
    slots: jets.map(({ feature, own }) => (scene.features.indexOf(feature) + own) % inks.length),
    places: copies.flatMap((c) => c.place),
    copies: copies.flatMap((c) => c.copy),
    owners: copies.map((c) => c.owner),
    copyCount: copies.length,
  };
  return { glsl: jetsGLSL(room(jets.length, 12), room(copies.length, 24)), uniforms };
}
