// Ink that stays sharp. Ink that goes from sheet to sheet at every step gets softer each
// time, and its thin threads are lost. So one sheet is kept for a sixth of a second, with
// the winds since then. The ink of now is found by a walk back to that sheet, and what the
// jets have laid on the way is as sharp as new. Where time turns round, the ink that is
// going to be caught is found by a walk ahead.
import { clamp, mod, range } from '../../math.js';
import { most, touch } from './atlas.js';
import { periods } from './film.js';

// The stretches of time in a walk, at most, and the winds of both walks. That of now is in
// the middle.
export const reach = 5;
export const winds = range(2 * reach + 1).map((i) => 'wind' + i);

// A walk from p to a sheet, into the past for way 1 and into the future for way -1. It takes a
// step for each stretch of time, or two where that leads past more than a texel of the flow.
// They meet in the middle of the stretch, whatever part of it has gone by. With steps that
// change from picture to picture the mouth of a jet would flicker.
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
    float shows = 1., time = seconds;
    vec2 v = ${name}Wind(${lengths}[0]>0.?0:1,p);
    mat2 turn;
    for (int i = 0; i < ${reach + 1}; i++) {
      if (${lengths}[i] <= 0.) continue;
      vec2 far = drift(v,p,${lengths}[i])*vec2(textureSize(lookup,0));
      for (float left = ${lengths}[i], part; left > 0.; left -= part) {
        part = left > .018 && dot(far,far) > 1. ? left-1./60. : left;
        vec2 middle = p-drift(v,p,.5*way*part);
        v = ${name}Wind(i,middle);
        shows *= exp(-FADE*part);
        ink += lay(middle,way,time-.5*way*part,part,shows);
        p -= drift(v,middle,way*part);
        time -= way*part;
        home(p,turn);
        v = turn*v;
      }
    }
    return ink+shows*pressed(${sheet},pageAt(p,clock,way,inkAt(p)));
  }`;

export const inkGLSL = `
  uniform sampler2D ${winds};
  uniform vec2 clocks; // for the two walks
  uniform float dawn; // how much of the ink to come shows yet
  const float FADE = .27; // what the ink loses by the second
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
  // Where the flow has pressed ink together several texels of the sheet come into one. Take
  // the mean of three places along them there, or the edges would have stairs.
  vec4 pressed(sampler2D sheet, vec2 p) {
    vec2 n = vec2(textureSize(sheet,0)), x = dFdx(p), y = dFdy(p);
    vec2 across = length(x*n) > length(y*n) ? x : y;
    float texels = length(across*n);
    vec4 ink = sharp(sheet,p);
    if (texels < 1.2 || texels > 8.) return ink;
    return (ink+sharp(sheet,p-across/3.)+sharp(sheet,p+across/3.))/3.;
  }
  ${walk('laid', 1, 'kept', 'past')}
  ${walk('coming', -1, 'later', 'future')}
  // Two inks never share a place. Ink fades with its age, so the stronger one is nearer in
  // time to its own jet, and has the place. The one that is stronger round about has a start,
  // or old threads of the two would cross like those of a cloth.
  // A small sheet has the squares of both, spread twice. It comes from the same program, for two
  // of that size would take long to build.
  uniform sampler2D strong;
  uniform int small;
  vec4 spread(vec2 p) {
    vec2 a = 1.5*(dx+dy), b = 1.5*(dx-dy);
    return .25*(read(strong,p+a)+read(strong,p-a)+read(strong,p+b)+read(strong,p-b));
  }
  vec4 meet(vec2 p) {
    vec4 ink = laid(p,clocks.x), other = dawn*coming(p,clocks.y);
    if (small == 1) return vec4(ink.a*ink.a,other.a*other.a,0.,1.);
    vec2 about = sqrt(read(strong,p).xy);
    float lead = ink.a-other.a+2.*(about.x-about.y), soft = clamp(fwidth(lead),.03,.15);
    return mix(other,ink,smoothstep(-soft,soft,lead));
  }`;

// Ink that flows on. Each picture is drawn from the sheet that is kept, and one takes its place
// before the walk gets too long.
export function flowing({ scene, run, write, sheet, around, beat }) {
  let dye, kept;
  let since = 0;
  function draw(now) {
    const fields = { scene, write, dye, kept, ...around(now, since) };
    run('ink', fields, ({ write, dye, ...inputs }) => write(dye, 'laid(p,0.)', inputs));
  }
  return {
    *renew(size) {
      const next = sheet(size, { mipmaps: true });
      yield;
      const other = sheet(size, { mipmaps: true });
      // Nothing is kept at first, but its shader is there before the first pinch.
      write(other, 'sharp(kept,p)', { kept: kept ?? next });
      for (const field of [dye, kept]) field?.release();
      [dye, kept] = [next, other];
    },
    // Give the sheet when it is a new one.
    step(now) {
      if (now + beat - since <= reach) return;
      draw(now);
      [dye, kept, since] = [kept, dye, now];
      return kept;
    },
    show(now) {
      if (now === since) return kept;
      draw(now);
      return dye;
    },
    release: () => [dye, kept].forEach((field) => field.release()),
  };
}

// Ink on film. While a view is solved every sheet that is kept goes on a reel, which holds a
// tick of the clock in 40 million texels, or 12 on a touch screen. From then on a picture is
// two walks, back to one of them and ahead to the one that has the ink of the mirrored moment.
export function filmed({ film, period, shape: [columns, rows], ...context }) {
  const { scene, run, write, sheet, around, beat } = context;
  const pause = beat * Math.floor(reach / beat);
  const count = Math.ceil(film.tick / pause);
  const texels = Math.min(most, Math.sqrt(((touch ? 12e6 : 40e6) / count) * (columns / rows)));
  const size = 2 * columns * Math.floor(texels / columns / 2);
  // Eight bits do for a look, but they would never let the last of an ink fade.
  const field = () => sheet(size, { format: 'SRGB8_ALPHA8' });
  const reel = range(count).map((i) => ({ field: field(), time: (i + 1 - count) * pause }));
  const ink = flowing(context);
  for (const making = ink.renew(size); !making.next().done;);
  const [strong, spare] = range(2).map(() => sheet(64 * columns, { format: 'RG16F' }));
  let dye;
  // The newest sheet from which a walk leads to a moment, on whatever tick: how long the way
  // is, and how far the clocks of its pages are ahead. No way is less than the least.
  function last(moment, least) {
    const wayFrom = ({ time }) => mod(moment - time, film.tick);
    const shot = reel.findLast((shot) => wayFrom(shot) >= least && wayFrom(shot) < reach + 1e-6);
    const way = wayFrom(shot);
    return { field: shot.field, way, ahead: film.ahead(Math.round((moment - way - shot.time) / film.tick)) };
  }
  return {
    *renew(size) {
      dye?.release();
      dye = sheet(size, { mipmaps: true });
    },
    step(now) {
      if (now > periods.ink * period) return;
      const kept = ink.step(now);
      if (kept) {
        reel.push({ ...reel.shift(), time: now });
        write(reel.at(-1).field, 'read(kept,p)', { kept });
      }
      if (now === periods.ink * period) ink.release();
    },
    show(now) {
      // Without a least way ahead a picture would now and then be a copy of two sheets, and softer.
      const [kept, later] = [last(now, 0), last(film.mirror - now, 1e-6)];
      const fields = { scene, write, dye, kept: kept.field, later: later.field };
      const clocks = [kept.ahead, film.sum(later.ahead)];
      // The film has the mirrored moment for good after a tick. Then its ink fades in.
      const dawn = clamp((4 * now) / film.tick - 4, 0, 1);
      const inputs = { ...fields, clocks, dawn, ...around(now, now - kept.way, now + later.way) };
      run('ink', inputs, ({ write, dye, ...inputs }) => {
        write(strong, 'meet(p)', { ...inputs, strong: spare, small: 1 });
        write(spare, 'spread(p)', { strong });
        write(strong, 'spread(p)', { strong: spare });
        write(dye, 'meet(p)', { ...inputs, strong, small: 0 });
      });
      return dye;
    },
  };
}
