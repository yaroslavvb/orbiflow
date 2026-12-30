// The small copies in the picture of a flat pattern. On a ball all far points of the plane are in sight.
// There a copy gets smaller than a pixel, and it is too many walls away to go home over them one by one. So
// a point first goes home by whole steps of the lattice, and what is small is read from a swatch. That is a
// picture of the plane, one repeat of the pattern, kept as light and in all sizes. So what is small has the mean
// light of what is there, and around the farthest point all is even.
import { copyAfter, meeting } from '../fold.js';
import { TAU, flip, mul, placeOf, spaces, times } from '../math.js';

const { E } = spaces;
// One repeat of the pattern with all its inks and clocks. And some steps of the lattice, with what each does to the ink
// and to the clock. Two at once never turn time round, so any number of them only adds to that.
export function latticeOf(scene, tc) {
  const along = (d, i) => E.slide(d, (i * TAU) / 4);
  const repeat = scene.repeat.map((d, i) => d * meeting(scene, tc, along(d, i)));
  const steps = times(2, scene.repeat);
  const drift = steps.flatMap((d, i) => copyAfter(scene, tc, along(d, i)).slice(0, 2));
  return { repeat, steps, drift };
}

// The lens and the size of a swatch, which has two dozen texels or more to the inradius of a cell. Many inks
// and clocks make a repeat long, so no side has more than 1024. Sides that halve to the end keep the mean.
export function layout(repeat, inradius) {
  const [width, height] = repeat.map((d) => 2 ** Math.min(10, Math.ceil(Math.log2((24 * d) / inradius))));
  const fine = height / repeat[1]; // texels to a unit
  return { width, height, size: times(fine, repeat), lens: [0, height, fine] };
}

// Where a swatch lies, as the cell of the view has it. The view goes `home` over a wall, and the swatch stays where it
// was on the pattern, or all that is small would leap there. Whole repeats bring it back to the cell.
export function lay(ground, repeat, { copy }, home) {
  const stays = mul(home, ground);
  const here = E.hand(stays) === copy[3] ? stays : flip(1, copy[3]); // for that is another view
  const far = placeOf(E.inverse(here));
  return mul(here, E.lift([...repeat.map((d, i) => d * Math.round(far[i] / d)), 1]));
}

// Bring a frame home by whole steps of the lattice, and tell the copy that it came from.
export const homeGLSL = `
  uniform vec2 steps; // across and up
  uniform vec4 drift; // what a step of each does to the ink and to the clock
  void comeHome(inout vec4 frame, inout vec4 copy) {
    vec2 p = (base*placeOf(frame)).xy, n = floor(p/steps+.5);
    frame.zw -= .5*times(bar(frame.xy),steps*n);
    copy.xy = fract(copy.xy+n.x*drift.xy+n.y*drift.zw);
  }`;
export const swatchGLSL = `
  uniform sampler2D swatch;
  uniform vec2 repeat; // how much of the plane it shows
  uniform mat3 onto;   // from the model to the swatch
  // Paint a point q of the model. Go over to the swatch while a pixel gets from one to two of its texels large.
  vec3 paintSmall(Sample s, vec3 q) {
    vec2 texels = vec2(textureSize(swatch,0))/repeat, at = (onto*q).xy/repeat;
    vec2 right = fine*dFdx(at), up = fine*dFdy(at);
    float level = log2(s.pixel*inradius*sqrt(texels.x*texels.y));
    vec3 color = level < 1. ? paint(s) : vec3(0.);
    if (level <= 0.) return color;
    return mix(color,colorOf(textureGrad(swatch,at,right,up).rgb),min(1.,level));
  }`;
