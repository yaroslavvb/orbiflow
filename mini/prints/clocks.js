// A scroll in every cell fills and drains once in a period, and so tells the time and
// the ink of its copy. In the tangent plane its straight stem feeds a tapered
// Archimedean spiral of 1.15 revolutions.
import { blend } from '../math.js';
import { INKS, palette } from '../palette.js';

export default {
  id: 'clocks',
  name: 'Clocks',
  animated: true,
  uniforms: (scene, { n }) => ({
    clockInks: palette(n).flatMap(({ deep, light }) => blend(deep, light, 0.7)),
  }),
  glsl: `
    uniform vec3 clockInks[${INKS.length}];
    vec3 paint(Sample s) {
      vec3 ink = clockInks[shifted(0,s.shift)];
      vec2 p = s.xy * vec2(1.4, -1.4) + vec2(.183, .136);
      float pixel = max(1e-5, 1.4 * s.pixel);

      // Pick the nearest winding by radius. A projection onto its tangent
      // corrects the angle and rounds both ends.
      float end = 1.15 * TAU, slope = .81 * .74 / end;
      float a = atan(-p.x, p.y + 1e-9);
      float winding = round(((.81 - length(p)) / slope - a) / TAU);
      float t = clamp(a + winding * TAU, 0., end);
      vec2 axis = vec2(-sin(t), cos(t));
      float r = .81 - slope * t;
      vec2 velocity = vec2(-axis.y, axis.x) * r - axis * slope;
      float dt = dot(p - r * axis, velocity) / dot(velocity, velocity);
      t = clamp(t + dt, 0., end);
      r = .81 - slope * t;
      vec2 delta = p - r * vec2(-sin(t), cos(t));
      float d = length(delta);

      // Approximate spiral arc length by integrating r + slope²/(2r). From the foot
      // of the stem to the tip it is 4.792, and 5.115 with both round ends.
      float along = 1.05 + .5 * (t * (.81 + r) + slope * log(.81 / r));
      if (t == end) along += dot(delta, normalize(velocity));
      float stem = length(p - vec2(clamp(p.x, 0., 1.05), .81));
      if (stem < d) { d = stem; along = 1.05 - p.x; }
      d -= .19 * (1. - .3 * clamp(2. * along / 4.792 - 1., 0., 1.));

      // A single wipe fills from the foot, then drains in the same direction.
      float u = (along + .19) / 5.115;
      float front = 2. * fract(s.phase + .25) - u; // half full on a paused start
      // The front moves on in an exposure, and is as soft as that way is long.
      float fill = smoothstep(-.5, .5, min(front, 1. - front) * 5.115 / (pixel + 10.23 * open));
      vec3 band = mix(mix(paper, vec3(1), .1), ink, fill);
      float rim = 1. - smoothstep(0., pixel, abs(d));
      vec3 color = mix(paper, band, 1. - smoothstep(-.5, .5, d / pixel));
      return mix(color, vec3(1), .42 * rim * (1. - smoothstep(.05, .25, pixel)));
    }
  `,
};
