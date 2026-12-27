// ink.js — the ink's side of the lab's programs: the mouths, what they lay on the fluid that goes by, the walk back to them, and the meeting of two inks.

import { BALL, WIND } from './glsl.js';

// uMouth: where each mouth of a jet that blows stands, and which row of uInks it has. The first uJets of them are the jets' own; the others are the
// springs in the surface's points, which lay their ink within a sharp rim and more slowly.
export const MOUTHS = (n) => `
const int MOUTHS = ${n};
uniform vec4 uMouth[${n}];
uniform int uJets;`;

/**
 * An ink on its way: its light (already faded, and as much of it as covers the place), and its claim to the place, which goes down as it ages. Both are
 * carried with the fluid, so whatever is made of them is as smooth as the flow.
 */
export const INK = (n) => MOUTHS(n) + `
uniform sampler2D uInks;                 // (a row for each ink, a column for each moment of the period: its colour, and how wide the mouth lays it: 0, not now)
uniform float uPeriod, uFade;            // (seconds; what is left of an ink after a second)
uniform int uParts;                      // (looks at the ink in a hop that goes by a mouth)
const float YOUNG = 0.6065;              // (what is left of a claim after a second: half of it goes in 1.4)
float strength(vec3 c) { return min(1.0, 4.0 * max(c.r, max(c.g, c.b))); }
// The mouths within reach of the way from a to b, four at the most.
int close(vec3 a, vec3 b, out ivec4 which) {
  vec3 mid = 0.5 * (a + b), e = b - a; float r = 0.13 + 0.55 * length(e); int k = 0; which = ivec4(-1);
  for (int i = 0; i < MOUTHS && k < 4; i++) { vec3 q = mid - uMouth[i].xyz; if (dot(q, q) < r * r) which[k++] = i; }
  return k;
}
// What is laid on the fluid on its way from b (at the time tb) to a (at ta, later), the younger over the older. va, vb: the wind at the two ends.
// ink: rgb its light, a its claim; free: how much of the place is still bare; old: seconds from ta to the moment that is shown.
void lay(vec3 a, vec3 b, float ta, float tb, vec3 va, vec3 vb, float old, inout vec4 ink, inout float free) {
  ivec4 which; int n = close(a, b, which); if (n == 0) return;
  float h = ta - tb, ds = h / float(uParts), rows = float(textureSize(uInks, 0).y);
  for (int i = 0; i < uParts; i++) {
    float f = (float(i) + 0.5) / float(uParts), g = 1.0 - f, t = ta - f * h;
    // (the way between the two ends is a cubic that leaves and arrives with the wind)
    vec3 p = normalize(g * g * (1.0 + 2.0 * f) * a - g * g * f * h * va + f * f * (1.0 + 2.0 * g) * b + f * f * g * h * vb), sum = vec3(0.0); float all = 0.0;
    for (int j = 0; j < n; j++) {
      vec4 m = uMouth[which[j]], c = textureLod(uInks, vec2(fract(t), (m.w + 0.5) / rows), 0.0); if (c.a < 0.004) continue;
      vec3 e = p - m.xyz; float x = dot(e, e) / (c.a * c.a);
      x = uPeriod * ds * (which[j] < uJets ? 90.0 * exp(-x) : 8.4 * (1.0 - smoothstep(0.42, 1.0, x)));
      sum += x * c.rgb; all += x;
    }
    if (all < 1e-5) continue;
    float take = free * (1.0 - exp(-all)), age = old + (ta - t) * uPeriod; vec3 c = sum / all;
    ink += take * vec4(pow(uFade, age) * c, pow(YOUNG, age) * strength(c)); free -= take;
  }
}`;

/** The whole walk, hop by hop, for a sheet and for a picture that stands. */
export const TRACE = `
uniform sampler2DArray uHops;            // (for each eighth of a second: how far back the fluid of a place comes from, and how near a mouth it came by)
uniform float uHopN, uLife;              // (hops in a period; how long an ink is followed, seconds)
vec4 traceFrom(vec3 a, float n, float old, vec4 ink, float free) {
  float hop = 1.0 / uHopN, sec = hop * uPeriod; int most = int(ceil(uLife / sec)); vec3 b;
  for (int i = 0; i < most; i++) {
    if (free < 0.01) break;
    float ta = (n - float(i)) * hop, gone = old + float(i) * sec; vec4 h = textureLod(uHops, vec3(atlasOf(a), mod(n - float(i), uHopN)), 0.0);
    b = normalize(a + h.xyz);
    if (h.w < 0.14) { vec4 was = ink; lay(a, b, ta, ta - hop, windAt(a, ta), windAt(b, ta - hop), gone, ink, free); ink = was + (ink - was) * smoothstep(uLife, uLife - 2.0, gone); }
    a = b;
  }
  return ink;
}
vec4 inkTraced(vec3 d, float t) {
  float hop = 1.0 / uHopN, n = floor(t * uHopN + 1e-4), part = max(0.0, t - n * hop), free = 1.0; vec4 ink = vec4(0.0); vec3 a = d;
  if (part > 1e-5) { vec3 m = stride(d, t, -0.5 * part), b = stride(m, t - 0.5 * part, -0.5 * part); lay(a, b, t, t - part, windAt(a, t), windAt(b, t - part), 0.0, ink, free); a = b; }
  return traceFrom(a, n, part * uPeriod, ink, free);
}`;

// The sheets. A sheet is the ink at a whole hop, on that piece of the ball which all others are copies of at no cost: the side of a cube that lies about the axis z, in
// equal angles. The half turns about the axes and the third turns that change the axes round bring every place there.
export const SHEET = `
const float RIM = 1.04;                  // (it goes a little past the side's edges)
vec3 home(vec3 d) { vec3 e = abs(d); if (e.x > e.z && e.x >= e.y) d = d.yzx; else if (e.y > e.z) d = d.zxy; return d.z < 0.0 ? vec3(d.x, -d.yz) : d; }
vec2 sheetOf(vec3 d) { return 0.5 + 0.5 / RIM * atan(d.xy / d.z) * 1.27323954473516; }
vec3 sheetDir(vec2 uv) { return normalize(vec3(tan((2.0 * uv - 1.0) * RIM * 0.785398163397448), 1.0)); }`;

/** The ink at any moment, by one short walk to the last sheet; what is new since then is laid on the way. */
export const FROM_SHEET = SHEET + `
vec4 cubic(sampler2D s, vec2 x) {
  float n = float(textureSize(s, 0).x); vec2 p = x * n - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2, w = w1 + w2, a = (i - 0.5) / n, m = (i + 0.5 + w2 / w) / n, b = (i + 2.5) / n;
  float l = w0.x * w.y, r = w3.x * w.y, d = w.x * w0.y, u = w.x * w3.y, c = w.x * w.y;
  return max(vec4(0.0), (textureLod(s, m, 0.0) * c + textureLod(s, vec2(a.x, m.y), 0.0) * l + textureLod(s, vec2(b.x, m.y), 0.0) * r + textureLod(s, vec2(m.x, a.y), 0.0) * d + textureLod(s, vec2(m.x, b.y), 0.0) * u) / (c + l + r + d + u));
}
// part: how far past the sheet's moment t is, in periods
vec4 inkFrom(sampler2D sheet, vec3 d, float t, float part) {
  float free = 1.0, sec = part * uPeriod; vec4 ink = vec4(0.0); vec3 a = d;
  if (part > 1e-5) { vec3 m = stride(d, t, -0.5 * part), b = stride(m, t - 0.5 * part, -0.5 * part); lay(a, b, t, t - part, windAt(a, t), windAt(b, t - part), 0.0, ink, free); a = b; }
  return ink + free * cubic(sheet, sheetOf(home(a))) * vec2(pow(uFade, sec), pow(YOUNG, sec)).xxxy;
}`;

/** What will be caught at a place is what stands at its partner's place at the mirrored moment: a quarter turn about z turns time round, about nought. */
export const PARTNER = `
vec3 partner(vec3 d) { return vec3(d.y, -d.x, d.z); }`;

/** No two inks are in one place. It is the one's whose claim is the stronger. */
export const MEET = `
uniform float uSoft;
vec3 meet(vec4 a, vec4 b) { float s = a.a + b.a; return s < 1e-5 ? a.rgb + b.rgb : mix(b.rgb, a.rgb, smoothstep(0.5 - uSoft, 0.5 + uSoft, a.a / s)); }
// (the light of an ink as Orbiflow has it)
vec3 lit(vec3 c) { return c * (1.0 + 0.18 * smoothstep(0.15, 0.75, dot(c, vec3(0.299, 0.587, 0.114)))); }`;
export { BALL, WIND };
