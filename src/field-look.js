// field-look.js — how the Waves' fields become light, for each of their equations (fields.js, `look`), as text for the picture's shader (field-shaders.js).
//
// What a look may go by: A = e^{iωt} B for each color, turned as its copy has it, and how it slopes. The law of "Time + Color" holds of the picture if the look treats every color alike, and if it is an even function of the phase: a
// copy whose time runs backwards has the field turned over, and must show the same film backwards. The Rings' glow trails behind their crest, which is not even; so they are told which way each field runs.
//
// Every color lies on all of the surface, and each adds its light to that of the others, or its ink on a light page (mixed). No look picks one of them for a place: where a mirror changes two they are alike along it, and what picks the
// stronger draws that mirror as a line.
//
// Where time by itself moves the colors on, those of a family are one field, read once and lit once for each of them, as many beats later (field-shaders.js, uFamilies). Then each has a part of the round to itself, so that they take turns at a
// place: a crest is as thin as one that has the round alone, a gem leaves the setting its share, and a tide goes before the next one comes.
//
//   0   Rings: a bright crest for each color, and a glow behind it
//   1   Gems: the Crystal's colors, each a gem lit from the eye, in a gold setting (four colors and more: silver, for amber is an ink then). Where two are alike they are one gem, whose color goes over
//   2   Storm: gold where it is up and blue where it is down, a dark vein between, a pearl at every core; under a law of colors the crests of each
//   3   States: the Quantum's, a wheel of five hues that goes round once a period, or so many inks
//   4   Nets: the light that the Pool's water gathers on its floor, one net for each color, each a tint of the light in one water (POOL). Its lines are broad and low, and a pixel has the mean of the light over itself. How strong the light is goes by
//       how far the water of that surface spreads it, under that law and at that Depth (NET_GLSL), so that there is as much of a picture on every surface. Still water has the tone of it all, and where the waves are let out, as down a cusp, it has that of the open water about it
//
// Where a wave is finer than the pixels the Rings and the Gems go over into their mean, and all of them where the copies are (uEven), so that a rim, a cusp and the point at infinity are one even tone.

/**
 * The Pool's one water, as OKLab has a color (how light, and its hue as two ways out of gray; gl-math.js, labOf): `deep`, where the water spreads its light, and `pale`, where it gathers the most of it; so far from the one to the other still water is,
 * `still`; how strong the hue of a net is beside it, `tint`; and how far the light of all the nets goes either way of still water in the mean, `much`, at the Depth that the page opens with.
 * By night, and by day. It lies between the two: no line is white there, and no hollow black. (His spoken note of Fri 1 Jan 2027, 14:00, when each net had its ink at full strength on near black: "it's looking kind of ugly. The colors are jarring to the eye".)
 */
export const POOL = { dark: { deep: [0.385, -0.045, -0.046], pale: [0.965, -0.068, -0.018], still: 0.2, tint: 0.14, much: 0.4 }, light: { deep: [0.655, -0.055, -0.051], pale: [0.955, -0.021, -0.006], still: 0.3, tint: 0.1, much: 0.5 } };
/** How much the water's own hue weighs beside those of the nets, where there is none of them. A line of light weighs 1 to 3, and there next to nothing of the water's is left: so a line has the hue of its net alone, and every color is as strong as another. */
export const OWN = 0.8;
const vec3 = (v) => `vec3(${v.map((x) => x.toFixed(3)).join(', ')})`;

/**
 * The light on the Pool's floor, for the picture and for the pass that asks how far all of it is spread (field-shaders.js, SPREAD). Still water has 1. Water that bends makes it so many times as wide one way and so many times the other, and the light as
 * much thinner as both together: where that is nothing there is a line. The sun is no point, and every line is soft by its width, SUN: so they are broad and low, and bright only where two of them cross. uExtra.x: how deep the floor lies.
 */
export const NET_GLSL = `
const float SUN = 0.34;
// (how water that is up by \`up\` bends the light, one way, the other and between them; and the lens of that: the two ways together, and the sum of their squares)
vec3 bendOf(vec4 a, vec4 e, vec2 up) { return uExtra.x * vec3(dot(up, a.xy), dot(up, a.zw), dot(up, e.xy)); }
vec2 lensOf(vec3 bend) { float x = 1.0 + bend.x, y = 1.0 + bend.y, z = bend.z * bend.z; return vec2(x * y - z, x * x + y * y + 2.0 * z); }
// (of a family each color has its net from the one water: of two, the one's as it is up and the other's as it is down. Of more each is up in its own beat alone, x: it comes out of still water as the crest comes and goes back into it, and a little beyond,
// for what one of them gathers the others spread. With all of them up for half of the round, as one alone is, they were one net that stood. And the part of the bend that is a quarter of a round off the crest, y, has the beats a quarter of a round before
// it and after: without that the cells in which the water stands as a whole had no light, and 2222 was a board. So for the color \`beat\` beats after the first; \`phase\`: how far of a round from its crest the first is)
vec2 upOf(int beat, float phase, float beats) {
  if (beats < 3.0) return vec2(beat > 0 ? -1.0 : 1.0, 0.0);
  float from = fract(phase - float(beat) / beats + 0.5) - 0.5, off = abs(from);
  vec2 away = smoothstep(0.0, 1.0, vec2(beats, max(beats, 4.0)) * vec2(off, abs(off - 0.25)));
  return vec2(1.0 - (1.0 + 0.6 / (beats - 1.0)) * away.x, from > 0.0 ? 1.0 - away.y : away.y - 1.0);
}
// (an angle of nothing is whatever a card makes of it: no number, on some)
float phaseOf(vec2 k, vec2 c) { vec2 A = vec2(k.x * c.x - k.y * c.y, k.x * c.y + k.y * c.x); return atan(A.y, dot(A, A) > 0.0 ? A.x : 1.0) / 6.28318530718; }
// (so much a net adds that has as much light and one more: less than that where it is broad, and all of it in the lines; and the shade in full)
float addsOf(float u) { return u > 0.0 ? u * u / (u + 1.0) : u; }
`;

export const FIELD_LOOK_GLSL = `
uniform float uGoldless;                 // (1: silver)
uniform vec3 uEven, uMean;               // (the picture in the mean, over all of a period and all of the inks; the Gems' inks in the mean, and of the Pool how soon a net has its tint, x, and whether its waves are let out anywhere, y; and how large the piece is, in the surface's measure)
uniform float uPiece;
uniform vec2 uExtra;                     // (the Pool: how deep its floor lies, and how strong its light is to be. The Quantum: how much there is of its second state; and 0 for the wheel, 1 for inks by the phase, 2 for a field of each ink)
const float TAU = 6.28318530718, PI = 3.14159265359;
vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 fromLight(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
// (how much there is of each ink, of the first four and of the others; and so much more of the one with the number j. Why it is no list: field-shaders.js, FIELD_HEAD)
void give(inout vec4 few, inout vec4 rest, int j, float x) {
  few += x * vec4(j == 0, j == 1, j == 2, j == 3);
  if (uInks > 4) rest += x * vec4(j == 4, j == 5, j == 6, j == 7);
}
// (all of the inks laid over one another; and how much each has beyond six tenths, which is white)
vec3 mixed(vec4 few, vec4 rest) {
  vec3 sum = few.x * uTone[0] + few.y * uTone[1] + few.z * uTone[2] + few.w * uTone[3];
  vec4 high = max(vec4(0.0), few - 0.6);
  if (uInks > 4) { sum += rest.x * uTone[4] + rest.y * uTone[5] + rest.z * uTone[6] + rest.w * uTone[7]; high += max(vec4(0.0), rest - 0.6); }
  vec3 gone = exp(-1.5 * sum);
  return uDark > 0.5 ? vec3(0.030, 0.035, 0.050) * gone + (1.0 - gone) + 0.5 * dot(high, vec4(1.0)) : vec3(0.975, 0.970, 0.955) * gone;
}

// (what is up of a wave w beyond the part of the round that is its own: so much of what it has at its height as \`gap\` says is another's)
float aboveOf(vec2 w, float gap) { return max(0.0, (w.x - gap * length(w)) / (1.0 - gap)); }
vec3 ringsAt(vec4 at, vec4 part, vec4 k, float upp, float texel) {
  vec4 few = vec4(0.0), rest = few;
  float beats = float(uFamilies.y);
  for (int n = 0; n < 16; n++) {
    if (n >= uMany) break;
    ivec3 it = uFields[n];
    bool isBack = runsBack(it, k);
    vec4 s = softAt(uField, at, part, it.x), d = softAt(uSlope, at, part, it.x);
    for (int b = 0; b < 8; b++) {
      if (b >= uFamilies.y) break;
      vec2 A = turned(s.xy, later(k, b).xy, isBack);
      // (phi: the phase, 0 at the crest, and the glow longer after it than before; h: how many rounds of it a pixel has. An angle of nothing is whatever a card makes of it, on an Apple chip no number, and there is nothing where no ring has come yet
      // and at the tip of a cusp: so it is asked a hair beside it)
      float m = dot(A, A), phi = clamp(beats * atan(A.y, A.x + 1e-9), -PI, PI), h = beats * length(vec2(s.x * d.y - s.y * d.x, s.x * d.w - s.y * d.z)) / (m + 1e-3) / TAU * upp / texel;
      phi -= (isBack ? -0.6 : 0.6) * (1.0 - cos(phi));
      give(few, rest, inkOf(it.y, b, k), min(1.0, 1.2 * m) * mix(0.62 * exp(2.6 * (cos(phi) - 1.0)) + 0.5 * exp(40.0 * (cos(phi) - 1.0)), 0.21 / beats, smoothstep(0.25, 0.7, h)));
    }
  }
  // (so many of them cross everywhere: each a little less bright, the more there are. Those of a family never do)
  float less = 1.15 / (1.0 + 0.15 * float(uMany));
  return mixed(less * few, less * rest);
}

const float SET = 0.3;                   // (how far down a family's gem reaches toward the next one's: the setting has two fifths of the round)
vec3 gemsAt(vec4 at, vec4 part, vec4 k, float upp, float texel) {
  // (s: how high a color stands, and g its slope along the chart; the more it does, the more of the gem is its own. A family's one field has a crest for each of its beats: its height goes by so many times the phase, and the color is that of the
  // nearest, which changes in the setting half way between two)
  float much = 0.0, x = 0.0, beats = float(uFamilies.y), wave = uWave / beats, quick = 0.0;
  vec2 way = vec2(0.0);
  vec3 ink = vec3(0.0);
  for (int n = 0; n < 16; n++) {
    if (n >= uMany) break;
    ivec3 it = uFields[n];
    bool isBack = runsBack(it, k);
    vec4 e = softAt(uSlope, at, part, it.x) / texel;
    vec2 A = turned(softAt(uField, at, part, it.x).xy, k.xy, isBack), ax = turned(e.xy, k.xy, isBack), ay = turned(e.zw, k.xy, isBack), g = vec2(ax.x, ay.x);
    float s = A.x, spin = 0.0;
    int beat = 0;
    if (uFamilies.y > 1) {
      float l = max(1e-5, length(A)), phi = atan(A.y, A.x + 1e-9), up = (cos(beats * phi) + SET) / (1.0 + SET);      // (a hair beside nothing, as the Rings)
      vec2 round_ = vec2(A.x * ax.y - A.y * ax.x, A.x * ay.y - A.y * ay.x) / l;
      s = l * up;
      g = up * vec2(dot(A, ax), dot(A, ay)) / l - beats * sin(beats * phi) / (1.0 + SET) * round_;
      spin = min(2.0 / wave, beats * length(round_) / (l * TAU));
      beat = int(mod(floor(beats * phi / TAU + 0.5), beats) + 0.5);
    }
    s *= 1.41421356;
    float w = exp(8.0 * s);
    much += w; x += w * s; way += w * 1.41421356 * g; ink += w * uTone[inkOf(it.y, beat, k)]; quick += w * spin;
  }
  x /= much; ink = fromLight(ink / much);
  // (its slope along the surface, a wave as the measure; fine: how much of a wave a pixel is, or of the way on which the colors go round once, where that is less: where the waves stand they do not, and a gem is as large there as without a beat)
  float slope = length(way) / much, G = slope * wave / TAU, fine = upp * max(1.0 / uWave, quick / much), nz = inversesqrt(1.0 + 1.6 * G * G), d = x / max(1e-5, slope), m = smoothstep(-0.6 * upp, 0.6 * upp, d), u = min(1.0, abs(x)), edge = 0.45 + 0.55 * smoothstep(0.0, 0.035 * wave, abs(d)), flat_ = smoothstep(0.12, 0.35, fine);
  vec3 gem = ink * (0.12 + 0.88 * nz) * (0.38 + 0.62 * u), metal = uGoldless > 0.5 ? vec3(0.62, 0.66, 0.74) : vec3(0.98, 0.72, 0.26);
  float gl = (0.16 + 0.84 * nz) * (0.55 + 0.45 * smoothstep(0.0, uInks > 1 ? 0.5 : 0.8, u)), H = 0.9 * pow(nz, 16.0) * smoothstep(0.3, 0.95, u) * (1.0 - flat_) * mix(0.65, 1.0, m);
  vec3 ground = metal * pow(vec3(gl), vec3(1.0, 1.25, 1.7));
  if (uDark < 0.5) { gem = ink * (0.45 + 0.55 * (0.12 + 0.88 * nz) * (0.38 + 0.62 * u)) + 0.05; ground = vec3(0.95, 0.90, 0.80) * (0.62 + 0.38 * gl); edge = mix(edge, 1.0, 0.35); }
  vec3 col = mix(mix(ground, gem, m) * edge, mix(vec3(1.0, 0.95, 0.8), vec3(1.0), m), H);
  // (and as light as evenTone has the far copies: with a beat there is less of the setting)
  return mix(col, uDark > 0.5 ? (uFamilies.y > 1 ? 1.3 : 1.0) * (0.42 * uMean + 0.2 * ground) : (uFamilies.y > 1 ? 1.08 : 1.0) * (0.6 * uMean + 0.25 * ground), flat_);
}

// (turns: does the field go round a place there? Where it is let go out it is nothing as well, and no pearl)
vec3 twoLights(vec2 A, float turns) {
  float a = A.x, u = abs(a), h = smoothstep(0.55, 1.05, u), bead = turns * exp(-dot(A, A) / (0.13 * 0.13));
  if (uDark > 0.5) return 0.02 + 0.975 * (smoothstep(0.02, 0.75, u) * (a > 0.0 ? mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.97, 0.88), h) : mix(vec3(0.10, 0.30, 0.78), vec3(0.55, 0.82, 1.0), h)) + 0.9 * bead * vec3(1.0, 0.92, 0.80));
  return mix(mix(vec3(0.985), a > 0.0 ? mix(vec3(0.95, 0.62, 0.12), vec3(1.0, 0.86, 0.50), 0.75 * h) : mix(vec3(0.08, 0.32, 0.80), vec3(0.47, 0.74, 0.99), 0.75 * h), smoothstep(0.02, 0.7, u)), vec3(0.12, 0.10, 0.20), 0.85 * bead);
}
// (a color has as many as four fields, where one mirror costs half a period and another turns time round: they have the light of two. At the full light of each, blue and orange were hardly told apart in the white)
float shareOf() { return min(1.0, 2.0 * float(uFamilies.x) / float(uMany)); }
// (of a family so much of the round is a color's own that the next one comes as it goes)
float gapOf() { return uFamilies.y > 2 ? cos(0.6 * TAU / float(uFamilies.y)) : 0.0; }
vec3 stormAt(vec4 at, vec4 part, vec4 k, float texel) {
  float gap = gapOf(), share = shareOf();
  vec4 few = vec4(0.0), rest = few;
  vec3 sum = vec3(0.0);
  for (int n = 0; n < 16; n++) {
    if (n >= uMany) break;
    ivec3 it = uFields[n];
    bool isBack = runsBack(it, k);
    vec2 B = softAt(uField, at, part, it.x).xy;
    if (uInks < 2) {
      vec3 its = twoLights(turned(B, k.xy, isBack), smoothstep(0.03, 0.15, 0.1 * uWave / texel * length(softAt(uSlope, at, part, it.x))));
      // (one alone is as it is)
      if (uWays < 2) return its;
      sum += toLight(its) / float(uWays);
      continue;
    }
    for (int b = 0; b < 8; b++) {
      if (b >= uFamilies.y) break;
      float x = aboveOf(turned(B, later(k, b).xy, isBack), gap);
      give(few, rest, inkOf(it.y, b, k), share * (0.16 * dot(B, B) / float(uFamilies.y) + 0.85 * x * sqrt(x)));
    }
  }
  return uInks > 1 ? mixed(few, rest) : fromLight(sum);
}

// (the wheel of the states, five hues mixed in OKLab: cobalt, violet, coral, straw and sea; and the way to each from its middle)
const vec2 WAYS[5] = vec2[5](vec2(1.0, 0.0), vec2(0.309016994, 0.951056516), vec2(-0.809016994, 0.587785252), vec2(-0.809016994, -0.587785252), vec2(0.309016994, -0.951056516));
const vec3 HUES[5] = vec3[5](vec3(0.4766, -0.0259, -0.2105), vec3(0.5001, 0.0974, -0.1834), vec3(0.6451, 0.1887, 0.0440), vec3(0.8502, 0.0290, 0.1339), vec3(0.6363, -0.0991, -0.0263));
vec3 fromLab(vec3 c) {
  vec3 q = vec3(c.x + 0.3963377774 * c.y + 0.2158037573 * c.z, c.x - 0.1055613458 * c.y - 0.0638541728 * c.z, c.x - 0.0894841775 * c.y - 1.2914855480 * c.z);
  q = q * q * q;
  return max(vec3(0.0), vec3(4.0767416621 * q.x - 3.3077115913 * q.y + 0.2309699292 * q.z, -1.2684380046 * q.x + 2.6097574011 * q.y - 0.3413193965 * q.z, -0.0041960863 * q.x - 0.7034186147 * q.y + 1.7076147010 * q.z));
}
// (a state: the first, and the second, which goes round twice in a period, so that an offset turns it twice as far; a step of the colors turns both by as much)
vec2 stateOf(vec4 f, vec4 k) {
  bool isBack = turnsBack(k);
  return (turned(f.xy, k.xy, isBack) + uExtra.x * turned(f.zw, by(k.xy, k.xy), isBack)) / sqrt(1.0 + uExtra.x * uExtra.x);
}
// (the wheel at the state psi, as light. How far its phase is from a hue's is told by the two ways alone, and by no angle: one and five cosines were a tenth of the picture)
vec3 wheelOf(vec2 psi) {
  float r2 = 1.4 * dot(psi, psi), sum = 0.0, s = 1.0 - exp(-r2);
  vec2 way = psi / max(1e-6, length(psi));
  vec3 lab = vec3(0.0);
  for (int j = 0; j < 5; j++) { float w = exp(2.55 * (dot(way, WAYS[j]) - 1.0)); sum += w; lab += w * HUES[j]; }
  lab /= sum;
  if (uDark > 0.5) { float hi = 0.25 * smoothstep(1.8, 6.0, r2); return 0.004 + s * fromLab(vec3(mix(1.04 * lab.x, 0.97, hi), lab.yz * (1.0 - hi))); }
  return toLight(vec3(0.965, 0.955, 0.935)) * exp(1.15 * s * log(clamp(fromLab(vec3(0.86 * lab.x, lab.yz)), 0.012, 1.0)));
}
vec3 statesAt(vec4 at, vec4 part, vec4 k) {
  if (uExtra.y > 0.5) {
    // (as many tides as there are inks, each up in its own part of the round: turned over, the tides of one ink or two are what they were. Or each ink has a state of its own)
    float n = float(uInks), gap = gapOf(), share = shareOf(), turn = TAU * float(int(k.w) & 7) / n;
    vec4 few = vec4(0.0), rest = few;
    vec2 psi = uExtra.y > 1.5 ? vec2(0.0) : by(vec2(cos(turn), sin(turn)), stateOf(softAt(uField, at, part, 0), k));
    for (int i = 0; i < 16; i++) {
      if (i >= uMany) break;
      ivec3 it = uFields[i];
      if (uExtra.y < 1.5) { float x = max(0.0, dot(psi, vec2(cos(TAU * float(it.y) / n), sin(TAU * float(it.y) / n)))); give(few, rest, it.y, 0.95 * (1.0 - exp(-1.4 * x * x))); continue; }
      vec4 its = softAt(uField, at, part, it.x);
      for (int b = 0; b < 8; b++) { if (b >= uFamilies.y) break; float x = aboveOf(stateOf(its, later(k, b)), gap); give(few, rest, inkOf(it.y, b, k), 0.95 * share * (1.0 - exp(-1.4 * x * x))); }
    }
    return mixed(few, rest);
  }
  // (of two sides the light of both, half of each)
  vec3 light = vec3(0.0);
  for (int c = 0; c < uWays; c++) light += wheelOf(stateOf(softAt(uField, at, part, c), k));
  return fromLight(light / float(uWays));
}

${NET_GLSL}
// (the light of a lens. Over a pixel the two ways together change evenly, and so the mean of the light there has a form of its own: that, over a little more than a pixel, for a line that lies aslant. Told at the pixel's middle, and made dimmer the quicker
// it changes, a line about as thin as a pixel was a row of dots with a fifth of its light)
const float OVER = 0.6;
float gathered(vec2 lens) {
  // (a and b: the two ends of that stretch, in the line's own width, and \`over\` one by half of it. The mean is the difference of two arcs of sinh, which are one logarithm)
  float x = dFdx(lens.x), y = dFdy(lens.x), far = max(4e-4, OVER * OVER * (x * x + y * y)), over = inversesqrt(far), thin = inversesqrt(lens.y + SUN * SUN) / SUN, a = thin * (abs(lens.x) + far * over), b = thin * (abs(lens.x) - far * over);
  return (0.5 + 0.5 * SUN * SUN) * over * log((sqrt(a * a + 1.0) + a) * (sqrt(b * b + 1.0) - b));
}
uniform highp sampler2D uSpread;         // (the Pool: of its last level the squares of all that its nets add, what they add in the mean and what they take away, over the piece and a round, and how much of the picture the piece is)
uniform sampler2D uRest;                 // (and how far its waves are let out, texel by texel, as down a cusp: field-shaders.js, SPREAD)
// (how strong its light is, x, and how much stronger the shade. The strength goes by how far the light is spread from its mean: in place of one for all, by
// which there was a picture in the middle of the catalog, next to nothing where three nets of one water lie a third of a round apart and make up for one another, as on a hemisphere, and little where a beat has one net of many up. And light and shade
// come to nothing in the mean, a little less for what the curve below makes of them: so still water has the tone of the whole picture, and a rim and the far copies lie in it without an edge)
vec2 strengthOf() { vec4 s = textureLod(uSpread, vec2(0.5), 16.0); s /= max(1e-6, s.w); float far = sqrt(max(1e-6, s.x - (s.y - s.z) * (s.y - s.z))); return vec2(uExtra.y / far, (s.y + 0.1 * far) / max(1e-4, s.z)); }
// (what a net adds: so much of its tint, h, nearly all of it in the lines, for between them a tint and the water are mud; and its light)
vec4 netOf(vec2 lens, vec3 tint, vec2 strength) { float u = gathered(lens) - 1.0, z = strength.x * addsOf(u) * (u > 0.0 ? 1.0 : strength.y), q = uMean.x * max(0.0, z), h = q * q * min(0.2, 0.06 * q); return vec4(h * tint.xy, h, z); }
// (and all of them in the one water, mixed as the eye has colors: how light it is by all of their light, as quick either way of still water, and slow to come to an end, so that no light has an edge at its top; and its hue, by theirs beside its own, paler
// the lighter it is)
vec3 pooled(vec4 sum) {
  float still = uDark > 0.5 ? ${POOL.dark.still} : ${POOL.light.still}, rest = 1.0 - still, l = sum.w > 0.0 ? still + rest * sum.w / (sum.w + rest) : still * exp(sum.w / still), d = l - still, left = 1.0 + sum.z * sum.z;
  vec3 lab = mix(uDark > 0.5 ? ${vec3(POOL.dark.deep)} : ${vec3(POOL.light.deep)}, uDark > 0.5 ? ${vec3(POOL.dark.pale)} : ${vec3(POOL.light.pale)}, l);
  return fromLight(fromLab(vec3(lab.x, (${OWN} * lab.yz + left * sum.xy) / (left * (${OWN} + sum.z)) * (1.0 - 0.65 * d * d))));
}
vec3 netsAt(vec4 at, vec4 part, int kind, vec4 k, float rest) {
  // (rest: where the waves are let out the water is as dark as it is between the lines about it, and that is about as far under still water as the light is spread. With the tone of still water the tip of each cusp was a pale coin with a dark ring about it)
  // (in the inks' own order, so that a net goes on over a wall that changes them, and a pixel beside one is told how quickly it changes. One water after another, and of two sides each has nets of its own, and which is which goes over at every wall
  // that turns the surface over. own: how many fields one water has of one side; over: where the other side's begin, and the first one's after them)
  int own = uFamilies.w, all = uFamilies.x * uWays, over = isOver(k) ? uFamilies.x : 0;
  bool isBack = turnsBack(k);
  vec2 strength = strengthOf();
  vec4 sum = vec4(0.0, 0.0, 0.0, -rest * uExtra.y);
  if (uFamilies.y < 2) {
    // (without a beat each ink has a field of its own, and they go one by one: with the lists that a family needs, below, the picture took a third longer. from: which color each ink is here)
    int from = int(texelFetch(uKinds, ivec2(6, kind), 0).r);
    vec2 up = vec2(k.x, isBack ? k.y : -k.y);
    for (int j = 0; j < 8; j++) {
      if (j >= uInks) break;
      for (int side = 0; side < 2; side++) {
        if (side >= uWays) break;
        int c = ((from >> (3 * j)) & 7) + own * side + over;
        if (c >= all) c -= all;
        // (one that is not there is still: how the lens changes has to be asked of every pixel)
        vec2 lens = vec2(1.0, 2.0);
        if (((uUsed >> c) & 1) > 0) lens = lensOf(bendOf(softAt(uField, at, part, c), softAt(uSlope, at, part, c), up));
        sum += netOf(lens, uTone[j], strength);
      }
    }
    return pooled(sum);
  }
  // (and of a family each color has its net from the one water, upOf. On a surface of two sides a color has four nets, of two waters and two sides: with one water it was a board of cells)
  float beats = float(uFamilies.y);
  for (int g = 0; g < 8; g++) {
    if (own * g >= all) break;
    int first = own * g + over;
    if (first >= all) first -= all;
    // (each ink's lens: D and E the first of its two numbers, for the first four inks and the others, P and Q the second)
    vec4 D = vec4(1.0), E = D, P = vec4(2.0), Q = P;
    for (int i = 0; i < 8; i++) {
      if (i >= own) break;
      // (is there such a field?)
      if (((uUsed >> (first + i)) & 1) < 1) continue;
      vec4 a = softAt(uField, at, part, first + i), e = softAt(uSlope, at, part, first + i);
      vec2 up = vec2(k.x, isBack ? k.y : -k.y);
      float phase = 0.0;
      // (e.zw: which way the water itself stands there, and as long as the nets are whole: field-shaders.js, BEND. The light of each color is that of the water at its crest, one and the same for all of them, and \`phase\` says how far of a round from there
      // the first one is. No copy's time runs back where a beat moves more than two colors on)
      if (uFamilies.y > 2) { phase = phaseOf(k.xy, e.zw); up = e.zw; }
      vec3 bend = bendOf(a, e, up), late = uFamilies.y > 2 ? bendOf(a, e, vec2(up.y, -up.x)) : vec3(0.0);
      for (int b = 0; b < 8; b++) {
        if (b >= uFamilies.y) break;
        vec2 high = upOf(b, phase, beats), d = lensOf(high.x * bend + high.y * late);
        int j = inkOf(i, b, k);
        D = vec4(j == 0 ? d.x : D.x, j == 1 ? d.x : D.y, j == 2 ? d.x : D.z, j == 3 ? d.x : D.w);
        P = vec4(j == 0 ? d.y : P.x, j == 1 ? d.y : P.y, j == 2 ? d.y : P.z, j == 3 ? d.y : P.w);
        if (uInks > 4) {
          E = vec4(j == 4 ? d.x : E.x, j == 5 ? d.x : E.y, j == 6 ? d.x : E.z, j == 7 ? d.x : E.w);
          Q = vec4(j == 4 ? d.y : Q.x, j == 5 ? d.y : Q.y, j == 6 ? d.y : Q.z, j == 7 ? d.y : Q.w);
        }
      }
    }
    sum += netOf(vec2(D.x, P.x), uTone[0], strength) + netOf(vec2(D.y, P.y), uTone[1], strength);
    if (uInks > 2) sum += netOf(vec2(D.z, P.z), uTone[2], strength) + netOf(vec2(D.w, P.w), uTone[3], strength);
    if (uInks > 4) sum += netOf(vec2(E.x, Q.x), uTone[4], strength) + netOf(vec2(E.y, Q.y), uTone[5], strength) + netOf(vec2(E.z, Q.z), uTone[6], strength) + netOf(vec2(E.w, Q.w), uTone[7], strength);
  }
  return pooled(sum);
}
`;
