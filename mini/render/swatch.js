// The small copies in the picture of a flat pattern. On a ball all far points of the plane are in sight.
// There a copy gets smaller than a pixel, and it is too many walls away to go home over them one by one. So
// a point first goes home by whole repeats of the pattern, and what is small is read from a swatch. That is a
// picture of the plane, one repeat of it, kept as light and in all sizes. So what is small has the mean light
// of what is there, and around the farthest point all is even.
import { times } from '../math.js';

// The size of a swatch, and the lens for its picture. It has two dozen texels to the inradius of a cell or more,
// but not where many inks and clocks make a repeat long. Sides that halve to the end keep the mean of all.
export function layout(repeat, inradius) {
  const [width, height] = repeat.map((d) => 2 ** Math.min(11, Math.ceil(Math.log2((24 * d) / inradius))));
  const fine = height / repeat[1]; // texels to a unit
  return { width, height, size: times(fine, repeat), lens: [0, height, fine] };
}

export const swatchGLSL = `
  uniform sampler2D swatch;
  uniform vec2 repeat; // how much of the plane it shows
  // Where a frame stands on the swatch. Bring the frame home by whole repeats.
  vec2 comeHome(inout vec4 frame) {
    vec2 p = (base*placeOf(frame)).xy;
    frame.zw -= .5*times(bar(frame.xy),repeat*floor(p/repeat+.5));
    return p*vec2(1.,tile.w)/repeat;
  }
  // Go over to the swatch while a pixel gets from one to two of its texels large.
  vec3 paintSmall(Sample s, vec2 at) {
    vec2 texels = vec2(textureSize(swatch,0))/repeat;
    float level = log2(s.pixel*inradius*sqrt(texels.x*texels.y));
    vec3 color = level < 1. ? paint(s) : vec3(0.);
    if (level <= 0.) return color;
    return mix(color,colorOf(textureLod(swatch,at,min(level,16.)).rgb),min(1.,level));
  }`;
