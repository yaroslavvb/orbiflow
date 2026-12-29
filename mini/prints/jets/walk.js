// How the ink of a place is found: by a walk from there along the winds, back to a sheet of ink
// that was kept, or ahead to one where time turns round. What the jets have laid on the way is as
// sharp as new.
import { young } from '../../clock.js';
import { mod, range } from '../../math.js';

// The stretches of time in a walk, at most, and the winds of both walks. That of now is in the
// middle.
export const reach = 5;
const names = range(2 * reach + 1).map((i) => 'wind' + i);

// A walk from p to a sheet, into the past for way 1 and into the future for way -1. It takes a
// step for each stretch of time, or two where that leads past more than a texel of the flow. Near
// a nozzle the flow turns sharply, and a fast one takes eight. All of them end at parts of the
// stretch that stay the same as it goes by. With steps that change from picture to picture the
// mouth of a jet would flicker.
// The last wind tells where the middle of the next step is.
const walk = (name, way, sheet, lengths) => `
  uniform sampler2D ${sheet};
  uniform float ${lengths}[${reach + 1}]; // the seconds to go in each wind
  vec2 ${name}Wind(int i, vec2 p) {
    p = flowUV(p);
    ${range(reach + 1)
      .map((i) => `if (i == ${i}) return read(wind${reach - way * i},p).xy;`)
      .join('\n    ')}
    return vec2(0.);
  }
  // The clocks of the pages of that sheet are ahead, or have a constant sum with ours.
  vec4 ${name}(vec2 p, float clock) {
    const float way = ${way}.;
    vec4 ink = vec4(0.);
    float faded = 1., trip = 0., time = seconds;
    vec2 v = ${name}Wind(${lengths}[0]>0.?0:1,p);
    mat2 turn;
    for (int i = 0; i < ${reach + 1}; i++) {
      if (${lengths}[i] <= 0.) continue;
      vec2 far = drift(v,p,${lengths}[i])*vec2(textureSize(lookup,0));
      for (float left = ${lengths}[i], part; left > 0.; left -= part) {
        // The jets beside the way of the next 60th of a second.
        vec4 list = listAt(p-drift(v,p,way/120.));
        float size = swift(list,v) ? 1./240. : dot(far,far) > 1. ? 1./60. : left;
        part = left-size*max(0.,ceil(left/size-.2)-1.);
        vec2 middle = p-drift(v,p,.5*way*part);
        v = ${name}Wind(i,middle);
        vec2 from = p-drift(v,middle,way*part);
        faded *= exp(-FADE*part);
        trip += length((from-p)*vec2(textureSize(${sheet},0)));
        if (list.x > 0.) ink = over(ink,lay(list,p,from,way,time,part,faded));
        p = from;
        time -= way*part;
        home(p,turn);
        v = turn*v;
      }
    }
    return over(ink,faded*pressed(${sheet},pageAt(p,clock,way,inkAt(p)),trip));
  }`;

export const walkGLSL = `
  uniform sampler2D ${names};
  const float FADE = .18; // what the ink loses by the second
  // The cubic of Catmull and Rom leaves an edge as steep as it was. The corners of its
  // sixteen texels weigh next to nothing, so five looks do.
  vec4 sharp(sampler2D sheet, vec2 p) {
    vec2 n = vec2(textureSize(sheet,0)), f = fract(p*n-.5), at = p-f/n;
    vec2 a = f*(-.5+f*(1.-.5*f)), b = f*f*(.5*f-.5), m = 1.-a-b, x = f*(.5+f*(2.-1.5*f))/m;
    vec4 ink = m.x*m.y*read(sheet,at+x/n)
      + m.y*(a.x*read(sheet,at+vec2(-1.,x.y)/n) + b.x*read(sheet,at+vec2(2.,x.y)/n))
      + m.x*(a.y*read(sheet,at+vec2(x.x,-1.)/n) + b.y*read(sheet,at+vec2(x.x,2.)/n));
    return clamp(ink/(1.-(a.x+b.x)*(a.y+b.y)),0.,1.);
  }
  // Where the flow has pressed ink together several texels of the sheet come into one. Take the mean
  // of as many looks, or a thread would break into dots. The trips of two neighbors differ by as much
  // then. If not, there is a wall between them. Beside a texel without a home a slope can be anything,
  // so there are never more than a dozen looks.
  vec4 pressed(sampler2D sheet, vec2 p, float trip) {
    vec2 n = vec2(textureSize(sheet,0)), x = dFdx(p), y = dFdy(p);
    vec2 across = length(x*n) > length(y*n) ? x : y;
    float texels = length(across*n);
    float most = 1.5*max(1.,n.x*dx.x)+1.5*fwidth(trip); // a sheet on film can be the finer one
    float looks = texels > most ? 1. : clamp(ceil(texels-.2),1.,12.);
    vec4 ink = vec4(0.);
    for (float i = .5; i < looks; i++) ink += sharp(sheet,p+(i/looks-.5)*across)/looks;
    return ink;
  }
  ${walk('laid', 1, 'kept', 'past')}
  ${walk('coming', -1, 'later', 'future')}`;

// The winds that these walks read, on a ring. The solver leaves those of the flow there, and the
// others come from the film when they are needed.
export function windsOf({ pass, flowSheet, film, stretch }) {
  const ring = names.map(() => flowSheet({ format: 'RG16F' }));
  const holds = []; // the stretch that each of them is of
  const replay = film && pass('blown(p)+caught(p)');
  // The sheet for the wind of a stretch.
  function next(i) {
    holds[mod(i, ring.length)] = i;
    return ring[mod(i, ring.length)];
  }
  // What the walks of a moment read: the winds about it, and the seconds to go in each, back to
  // the moment of one sheet of ink and ahead to that of another.
  function around(now, from, to = now) {
    const here = Math.ceil(now) - 1; // the stretch that has just begun is not known yet
    const within = (a, b, i) => stretch * Math.max(0, Math.min(b, i + 1) - Math.max(a, i));
    const ways = range(reach + 1);
    const past = ways.map((n) => within(from, now, here - n));
    const future = ways.map((n) => within(now, to, here + n));
    const inputs = { seconds: young(now * stretch), past, future };
    names.forEach((name, n) => {
      const i = here + n - reach;
      if (within(from, to, i) && holds[mod(i, ring.length)] !== i) replay(next(i), film.windOf(i));
      inputs[name] = ring[mod(i, ring.length)];
    });
    return inputs;
  }
  return { next, around };
}
