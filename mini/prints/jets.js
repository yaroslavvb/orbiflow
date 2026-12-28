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

// Each jet has a flat nozzle, a slit that hangs over the fluid across its stream. A sheet of ink
// comes down from it, bends and lands on a line. What flows over that line takes the ink along, so
// a ribbon begins with a straight edge, as wide as the slit. Every jet goes round on a clock of its
// own. It flashes white, and for almost half of the round its ink is black.
const jetsGLSL = (jets, copies) => `
  ${tonesGLSL}
  // A jet has a radius, a push, a sway and a slower sway. Its slot is the place of its
  // ink in the palette, and its rhythm the number that sets its clock. A copy of it has
  // a place with a direction, the four numbers of copies.js and the jet that owns it.
  uniform vec4 jets[${jets}], places[${copies}], copies[${copies}];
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
  float black(float x) { return smoothstep(.475,.48,x) - smoothstep(.92,.925,x); }

  // The way from a jet to a place, in its radii.
  vec2 wayTo(vec2 p, int i) {
    vec2 z = fromPage(fract(p*side)), at = places[i].xy, m = vec2(1.,0.)+.25*curvature*times(bar(at),z);
    return times(z-at,bar(m))/(dot(m,m)*jets[owners[i]].x);
  }
  // Where a jet looks at a time of its clock, and how such a way goes ahead and aside from there. A
  // jet and its image see the same from both sides of a wall.
  vec2 aheadOf(int i, float time) {
    vec4 jet = jets[owners[i]];
    float k = float(rhythms[owners[i]]);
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
      if (length(wayTo(p,i)) < 2.7+.5*grain(p,i)) list = vec4(float(i+1),list.xyz);
    return list;
  }
  uniform sampler2D lists; // of each texel
  vec4 listAt(vec2 p) { return texelFetch(lists,ivec2(flowUV(p)*vec2(textureSize(lists,0))),0); }

  // The flow after the push of the jets that blow. It is as wide as the slit.
  vec2 push(vec2 p, vec2 v) {
    vec2 xy = fromPage(fract(p*side)), clock = clockAt(p);
    vec4 list = listAt(p);
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1, id = owners[i];
      if (copies[i].z*clock.y < 0.) continue;
      float time = timeOf(copies[i],clock,seconds), x = progress(id,time);
      float strength = smoothstep(0.,.8,seconds)*jets[id].y*(.58+1.05*flash(x)+.18*black(x));
      vec2 off = seen(wayTo(p,i),i,time)*vec2(1.,.8);
      off.y *= off.y;
      v += dt*strength*exp(-dot(off,off))*times(along(places[i].xy,xy),aheadOf(i,time));
    }
    return v;
  }

  // The color of a sheet that lands at a time, so far across it, from -1 to 1. It is an arch between
  // its rims and sways as it falls. A lamp stands beside it, so one side has the light tone and the
  // other the deep one, with a white gleam between. Fine lines run along it from the lip of the slit,
  // as far as the texels can show them.
  const float WIDTH = 1.2; // of half a sheet, in radii
  vec3 sheet(vec2 p, int i, float time, float across) {
    int id = owners[i];
    float k = float(rhythms[id]), light = flash(progress(id,time));
    vec3 fine = vec3(17.,29.,43.), blur = fine*grain(p,i)/WIDTH;
    float lean = 1.4*across+.5-.9*sin(TAU*rounds(time,2.)+2.*k)
      + .25*dot(sin(fine*across+vec3(3.,5.,7.)*k),exp(-.5*blur*blur));
    float lit = cos(lean), tone = smoothstep(-.5,.95,lit);
    float white = .7*pow(max(0.,lit),18.)+.35*light*light*(.35+.65*tone);
    vec3 color = (1.-.3*smoothstep(.5,-.6,lit))*mix(vec3(1.-tone,tone,0.),vec3(0.,0.,1.),white);
    if (planes == 1) return tonesOf(slots[id])*color;
    // On the pages of the other inks it lays black, to cover them too.
    return shifted(slots[id],copies[i].x) == inkAt(p) ? color : vec3(0.);
  }
  float inside(float across, float soft) { return 1.-smoothstep(1.-soft,1.+soft,abs(across)); }

  // The ink that the jets of one kind lay on what came from q to p in dt seconds, as far as it
  // shows, and how much still shows of what is below. Where there are two kinds a black sheet lays
  // none and takes away what is there, or it would cut into the ink of the others.
  vec4 lay(vec2 p, vec2 q, float way, float seconds, float dt, inout float shows) {
    vec2 clock = clockAt(p);
    vec4 laid = vec4(0.), list = listAt(.5*(p+q));
    float all = 0., cover = 0.;
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1;
      if (way*copies[i].z*clock.y < 0.) continue;
      // The line is a radius ahead of the slit, where the stream has its full speed. Few places are
      // less than a step beyond it.
      vec2 a = wayTo(p,i), b = wayTo(q,i);
      float soft = grain(p,i), went = distance(a,b);
      if (min(length(a),length(b)) > 1.6+3.*soft+.5*went) continue;
      float now = timeOf(copies[i],clock,seconds), then = timeOf(copies[i],clock,seconds-way*dt);
      a = seen(a,i,now);
      if (a.x < 1.-soft || a.x > 1.1+3.*soft+went) continue;
      b = seen(b,i,then);
      // What is beyond the line now and was not three texels beyond it before has crossed it. So two
      // steps have some in common, and no gap is between them. When it crossed, and how far across.
      float over = smoothstep(1.-soft,1.+soft,a.x)*(1.-smoothstep(1.+soft,1.+3.*soft,b.x));
      float part = clamp((a.x-1.)/max(a.x-b.x,1e-6),0.,1.5);
      float time = mix(now,then,part), across = mix(a.y,b.y,part)/WIDTH;
      over *= inside(across,soft/WIDTH);
      if (over <= 0.) continue;
      // Where a sheet meets its image each has its own side of the wall.
      float weight = over*exp(-9.*across*across), light = 1.-black(progress(owners[i],time));
      laid += weight*vec4(light*sheet(p,i,time,across),phases>divisions ? light : 1.);
      all += weight;
      cover = max(cover,over);
    }
    cover *= shows;
    shows -= cover;
    return cover*laid/max(all,1e-9);
  }
  // What still hangs in the air, over the ink of a picture. A sheet comes down upright and bends into
  // the plane along a quarter of a circle, two radii wide. The light is above, so it is dark where it
  // is upright. What is higher lands later.
  uniform float air;
  vec4 aloft(vec2 p, vec4 ink) {
    vec2 clock = clockAt(p);
    vec4 hangs = vec4(0.), list = listAt(p);
    float nearest = 2.;
    for (int n = 0; n < 4 && air*list[n] > 0.; n++) {
      int i = int(list[n])-1;
      float time = timeOf(copies[i],clock,seconds), soft = grain(p,i);
      vec2 at = seen(wayTo(p,i),i,time);
      float up = clamp(.5-.5*at.x,0.,1.), across = at.y/WIDTH;
      // It reaches a texel over the line, or the soft edge of the ink there would show.
      at.x -= soft;
      if (abs(at.x) > 1.+soft || abs(across) > nearest) continue;
      nearest = abs(across);
      time += .025*up;
      hangs = inside(at.x,soft)*inside(across,soft/WIDTH)*(1.-black(progress(owners[i],time)))
        * vec4(sqrt(1.-up*up)*sheet(p,i,time,across),1.);
    }
    return ink*(1.-hangs.a)+hangs;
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
    vec3 paint(Sample s) {
      // The far side of a bare sphere is not on the page. The ink fades before it.
      float seen = 1.-smoothstep(3.9,5.,length(fromPage(s.uv)));
      // Derivatives of atlas addresses jump at seams. Pick the mip level
      // from the continuous area a screen pixel covers before folding.
      float width = inradius*s.pixel / conformal(fromPage(s.uv));
      vec2 texels = vec2(textureSize(dye,0))/(side*span);
      float lod = log2(max(1.,width*sqrt(texels.x*texels.y)));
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
