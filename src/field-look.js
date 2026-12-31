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
//   4   Nets: the light that the Pool's water gathers on its floor, one net for each color. Its lines get as thin as the picture lets them, and a pixel has the mean of the light over itself
//
// Where a wave is finer than the pixels the Rings and the Gems go over into their mean, and all of them where the copies are (uEven), so that a rim, a cusp and the point at infinity are one even tone.

export const FIELD_LOOK_GLSL = `
uniform float uGoldless;                 // (1: silver)
uniform vec3 uEven;                      // (the picture in the mean, over all of a period and all of the inks; and how large the piece is, in the surface's measure)
uniform float uPiece;
uniform vec2 uExtra;                     // (the Pool: how deep its floor lies. The Quantum: how much there is of its second state; and 0 for the wheel, 1 for inks by the phase, 2 for a field of each ink)
const float TAU = 6.28318530718, PI = 3.14159265359;
vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 fromLight(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
// (what stands up of a field, or of its slope, at this moment)
float upOf(vec2 b, vec4 k, bool isBack) { return dot(vec2(uPhase.x, -uPhase.y), turned(b, k, isBack)); }
vec3 mixed(float f[8]) {
  vec3 sum = vec3(0.0);
  float high = 0.0;
  for (int j = 0; j < 8; j++) { if (j >= uInks) break; sum += f[j] * (uDark > 0.5 ? uTone[j] : 1.02 - uTone[j]); high += max(0.0, f[j] - 0.6); }
  vec3 gone = exp(-1.5 * sum);
  return uDark > 0.5 ? vec3(0.030, 0.035, 0.050) * gone + (1.0 - gone) + 0.5 * high : vec3(0.975, 0.970, 0.955) * gone;
}

// (what is up of a wave w beyond the part of the round that is its own: so much of what it has at its height as \`gap\` says is another's)
float aboveOf(vec2 w, float gap) { return max(0.0, (w.x - gap * length(w)) / (1.0 - gap)); }
vec3 ringsAt(vec2 p, int kind, vec4 k, float upp, float texel) {
  float f[8], beats = float(uFamilies.y);
  for (int j = 0; j < 8; j++) f[j] = 0.0;
  for (int c = 0; c < 16; c++) {
    if (!isThere(c)) continue;
    bool isBack = runsBack(c, k);
    vec4 s = softAt(uField, p, c), d = softAt(uSlope, p, c);
    for (int b = 0; b < 8; b++) {
      if (b >= uFamilies.y) break;
      vec2 A = by(uPhase, turned(s.xy, later(k, b), isBack));
      // (phi: the phase, 0 at the crest, and the glow longer after it than before; h: how many rounds of it a pixel has)
      float m = dot(A, A), phi = clamp(beats * atan(A.y, A.x), -PI, PI), h = beats * length(vec2(s.x * d.y - s.y * d.x, s.x * d.w - s.y * d.z)) / (m + 1e-3) / TAU * upp / texel;
      phi -= (isBack ? -0.6 : 0.6) * (1.0 - cos(phi));
      f[goesTo(c, b, kind)] += min(1.0, 1.2 * m) * mix(0.62 * exp(2.6 * (cos(phi) - 1.0)) + 0.5 * exp(40.0 * (cos(phi) - 1.0)), 0.21 / beats, smoothstep(0.25, 0.7, h));
    }
  }
  // (so many of them cross everywhere: each a little less bright, the more there are. Those of a family never do)
  float many = 0.0;
  for (int c = 0; c < 16; c++) if (isThere(c)) many += 1.0;
  for (int j = 0; j < 8; j++) f[j] *= 1.15 / (1.0 + 0.15 * many);
  return mixed(f);
}

const float SET = 0.3;                   // (how far down a family's gem reaches toward the next one's: the setting has two fifths of the round)
vec3 gemsAt(vec2 p, int kind, vec4 k, float upp, float texel) {
  // (s: how high a color stands, and g its slope along the chart; the more it does, the more of the gem is its own. A family's one field has a crest for each of its beats: its height goes by so many times the phase, and the color is that of the
  // nearest, which changes in the setting half way between two)
  float much = 0.0, x = 0.0, all = 0.0, beats = float(uFamilies.y), wave = uWave / beats, quick = 0.0;
  vec2 way = vec2(0.0);
  vec3 ink = vec3(0.0), mean = vec3(0.0);
  for (int c = 0; c < 16; c++) {
    if (!isThere(c)) continue;
    bool isBack = runsBack(c, k);
    vec4 e = softAt(uSlope, p, c) / texel;
    vec2 A = by(uPhase, turned(softAt(uField, p, c).xy, k, isBack)), ax = by(uPhase, turned(e.xy, k, isBack)), ay = by(uPhase, turned(e.zw, k, isBack)), g = vec2(ax.x, ay.x);
    float s = A.x, spin = 0.0;
    int beat = 0;
    if (uFamilies.y > 1) {
      float l = max(1e-5, length(A)), phi = atan(A.y, A.x), up = (cos(beats * phi) + SET) / (1.0 + SET);
      vec2 round_ = vec2(A.x * ax.y - A.y * ax.x, A.x * ay.y - A.y * ay.x) / l;
      s = l * up;
      g = up * vec2(dot(A, ax), dot(A, ay)) / l - beats * sin(beats * phi) / (1.0 + SET) * round_;
      spin = min(2.0 / wave, beats * length(round_) / (l * TAU));
      beat = int(mod(floor(beats * phi / TAU + 0.5), beats) + 0.5);
    }
    s *= 1.41421356;
    float w = exp(8.0 * s);
    vec3 own = toLight(uTone[goesTo(c, beat, kind)]);
    much += w; x += w * s; way += w * 1.41421356 * g; ink += w * own; quick += w * spin; mean += own; all += 1.0;
    for (int b = 0; b < 8; b++) { if (b >= uFamilies.y) break; if (b == beat) continue; mean += toLight(uTone[goesTo(c, b, kind)]); all += 1.0; }
  }
  x /= much; ink = fromLight(ink / much); mean = fromLight(mean / all);
  // (its slope along the surface, a wave as the measure; fine: how much of a wave a pixel is, or of the way on which the colors go round once, where that is less: where the waves stand they do not, and a gem is as large there as without a beat)
  float slope = length(way) / much, G = slope * wave / TAU, fine = upp * max(1.0 / uWave, quick / much), nz = inversesqrt(1.0 + 1.6 * G * G), d = x / max(1e-5, slope), m = smoothstep(-0.6 * upp, 0.6 * upp, d), u = min(1.0, abs(x)), edge = 0.45 + 0.55 * smoothstep(0.0, 0.035 * wave, abs(d)), flat_ = smoothstep(0.12, 0.35, fine);
  vec3 gem = ink * (0.12 + 0.88 * nz) * (0.38 + 0.62 * u), metal = uGoldless > 0.5 ? vec3(0.62, 0.66, 0.74) : vec3(0.98, 0.72, 0.26);
  float gl = (0.16 + 0.84 * nz) * (0.55 + 0.45 * smoothstep(0.0, uInks > 1 ? 0.5 : 0.8, u)), H = 0.9 * pow(nz, 16.0) * smoothstep(0.3, 0.95, u) * (1.0 - flat_) * mix(0.65, 1.0, m);
  vec3 ground = metal * pow(vec3(gl), vec3(1.0, 1.25, 1.7));
  if (uDark < 0.5) { gem = ink * (0.45 + 0.55 * (0.12 + 0.88 * nz) * (0.38 + 0.62 * u)) + 0.05; ground = vec3(0.95, 0.90, 0.80) * (0.62 + 0.38 * gl); edge = mix(edge, 1.0, 0.35); }
  vec3 col = mix(mix(ground, gem, m) * edge, mix(vec3(1.0, 0.95, 0.8), vec3(1.0), m), H);
  // (and as light as evenTone has the far copies: with a beat there is less of the setting)
  return mix(col, uDark > 0.5 ? (uFamilies.y > 1 ? 1.3 : 1.0) * (0.42 * mean + 0.2 * ground) : (uFamilies.y > 1 ? 1.08 : 1.0) * (0.6 * mean + 0.25 * ground), flat_);
}

// (turns: does the field go round a place there? Where it is let go out it is nothing as well, and no pearl)
vec3 twoLights(vec2 A, float turns) {
  float a = A.x, u = abs(a), h = smoothstep(0.55, 1.05, u), bead = turns * exp(-dot(A, A) / (0.13 * 0.13));
  if (uDark > 0.5) return 0.02 + 0.975 * (smoothstep(0.02, 0.75, u) * (a > 0.0 ? mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.97, 0.88), h) : mix(vec3(0.10, 0.30, 0.78), vec3(0.55, 0.82, 1.0), h)) + 0.9 * bead * vec3(1.0, 0.92, 0.80));
  return mix(mix(vec3(0.985), a > 0.0 ? mix(vec3(0.95, 0.62, 0.12), vec3(1.0, 0.86, 0.50), 0.75 * h) : mix(vec3(0.08, 0.32, 0.80), vec3(0.47, 0.74, 0.99), 0.75 * h), smoothstep(0.02, 0.7, u)), vec3(0.12, 0.10, 0.20), 0.85 * bead);
}
// (a color has as many as four fields, where one mirror costs half a period and another turns time round: they have the light of two. At the full light of each, blue and orange were hardly told apart in the white)
float shareOf() { float many = 0.0; for (int c = 0; c < 16; c++) if (isThere(c)) many += 1.0; return min(1.0, 2.0 * float(uFamilies.x) / many); }
// (of a family so much of the round is a color's own that the next one comes as it goes)
float gapOf() { return uFamilies.y > 2 ? cos(0.6 * TAU / float(uFamilies.y)) : 0.0; }
vec3 stormAt(vec2 p, int kind, vec4 k, float texel) {
  float f[8], gap = gapOf(), share = shareOf();
  vec3 sum = vec3(0.0);
  for (int j = 0; j < 8; j++) f[j] = 0.0;
  for (int c = 0; c < 16; c++) {
    if (!isThere(c)) continue;
    vec2 B = softAt(uField, p, c).xy;
    if (uInks < 2) { sum += toLight(twoLights(by(uPhase, turned(B, k, runsBack(c, k))), smoothstep(0.03, 0.15, 0.1 * uWave / texel * length(softAt(uSlope, p, c))))) / float(uWays); continue; }
    for (int b = 0; b < 8; b++) {
      if (b >= uFamilies.y) break;
      float x = aboveOf(by(uPhase, turned(B, later(k, b), runsBack(c, k))), gap);
      f[goesTo(c, b, kind)] += share * (0.16 * dot(B, B) / float(uFamilies.y) + 0.85 * x * sqrt(x));
    }
  }
  return uInks > 1 ? mixed(f) : fromLight(sum);
}

// (the wheel of the states, five hues mixed in OKLab: cobalt, violet, coral, straw and sea)
const vec3 HUES[5] = vec3[5](vec3(0.4766, -0.0259, -0.2105), vec3(0.5001, 0.0974, -0.1834), vec3(0.6451, 0.1887, 0.0440), vec3(0.8502, 0.0290, 0.1339), vec3(0.6363, -0.0991, -0.0263));
vec3 fromLab(vec3 c) {
  vec3 q = vec3(c.x + 0.3963377774 * c.y + 0.2158037573 * c.z, c.x - 0.1055613458 * c.y - 0.0638541728 * c.z, c.x - 0.0894841775 * c.y - 1.2914855480 * c.z);
  q = q * q * q;
  return max(vec3(0.0), vec3(4.0767416621 * q.x - 3.3077115913 * q.y + 0.2309699292 * q.z, -1.2684380046 * q.x + 2.6097574011 * q.y - 0.3413193965 * q.z, -0.0041960863 * q.x - 0.7034186147 * q.y + 1.7076147010 * q.z));
}
// (a state: the first, and the second, which goes round twice in a period, so that an offset turns it twice as far; a step of the colors turns both by as much)
vec2 stateOf(vec4 f, vec4 k) {
  vec2 two = by(by(k.xy, k.xy), vec2(f.z, turnsBack(k) ? -f.w : f.w));
  return (by(uPhase, turned(f.xy, k, turnsBack(k))) + uExtra.x * by(by(uPhase, uPhase), two)) / sqrt(1.0 + uExtra.x * uExtra.x);
}
// (the wheel at the state psi, as light)
vec3 wheelOf(vec2 psi) {
  float r2 = 1.4 * dot(psi, psi), ph = atan(psi.y, psi.x), sum = 0.0, s = 1.0 - exp(-r2);
  vec3 lab = vec3(0.0);
  for (int j = 0; j < 5; j++) { float w = exp(2.55 * (cos(ph - TAU * float(j) / 5.0) - 1.0)); sum += w; lab += w * HUES[j]; }
  lab /= sum;
  if (uDark > 0.5) { float hi = 0.25 * smoothstep(1.8, 6.0, r2); return 0.004 + s * fromLab(vec3(mix(1.04 * lab.x, 0.97, hi), lab.yz * (1.0 - hi))); }
  return toLight(vec3(0.965, 0.955, 0.935)) * exp(1.15 * s * log(clamp(fromLab(vec3(0.86 * lab.x, lab.yz)), 0.012, 1.0)));
}
vec3 statesAt(vec2 p, int kind, vec4 k) {
  if (uExtra.y > 0.5) {
    // (as many tides as there are inks, each up in its own part of the round: turned over, the tides of one ink or two are what they were. Or each ink has a state of its own)
    float f[8], n = float(uInks), gap = gapOf(), share = shareOf();
    vec2 psi = uExtra.y > 1.5 ? vec2(0.0) : by(vec2(cos(TAU * k.w), sin(TAU * k.w)), stateOf(softAt(uField, p, 0), k));
    for (int j = 0; j < 8; j++) f[j] = 0.0;
    for (int c = 0; c < 16; c++) {
      if (!isThere(c)) continue;
      if (uExtra.y < 1.5) { float x = max(0.0, dot(psi, vec2(cos(TAU * float(c) / n), sin(TAU * float(c) / n)))); f[c] += 0.95 * (1.0 - exp(-1.4 * x * x)); continue; }
      vec4 its = softAt(uField, p, c);
      for (int b = 0; b < 8; b++) { if (b >= uFamilies.y) break; float x = aboveOf(stateOf(its, later(k, b)), gap); f[goesTo(c, b, kind)] += 0.95 * share * (1.0 - exp(-1.4 * x * x)); }
    }
    return mixed(f);
  }
  // (of two sides the light of both, half of each)
  vec3 light = vec3(0.0);
  for (int c = 0; c < uWays; c++) light += wheelOf(stateOf(softAt(uField, p, c), k));
  return fromLight(light / float(uWays));
}

// (the light where the water spreads it by D: one over the root of D^2 and FINEST^2. Over a pixel D changes evenly, and so the mean of it there has a form of its own: that, over a little more than a pixel, for a line that lies aslant. Told at the
// pixel's middle, and made dimmer the quicker D changes, a line about as thin as a pixel was a row of dots with a fifth of its light)
const float FINEST = 0.14, OVER = 0.6;
float arsh(float x) { return sign(x) * log(abs(x) + sqrt(x * x + 1.0)); }
float gathered(float D) {
  float a = abs(D) / FINEST, w = max(0.02, OVER * length(vec2(dFdx(D), dFdy(D)))) / FINEST;
  return (arsh(a + w) - arsh(a - w)) / (2.0 * FINEST * w);
}
vec3 netsAt(vec2 p, int kind, vec4 k) {
  // (how much the water spreads the light that falls on it, or gathers it: a line where it is nothing. In the inks' own order, so that it goes on over a wall that changes them, and a pixel beside one is told how quickly it changes)
  // (one water after another, and of two sides each has nets of its own, and which is which goes over at every wall that turns the surface over)
  // (and of a family each color has its net from the one water, up for as long as its own beat: with more than two of them the light goes round so much the quicker about each one's crest, and then lies still until it comes again. With all of them
  // up for half of the round, as one alone is, they were one net that stood. On a surface of two sides a color has four nets, of two waters and two sides: they share the light, for at the full light of each the picture was white, and with one
  // water it was a board of cells)
  float f[8], D[8], quick = max(1.0, 0.5 * float(uFamilies.y)), much = uFamilies.y > 1 ? 0.2 / float(uWays) : 0.2;
  int own = uInks / uFamilies.y, waters = uFamilies.x / own;
  bool isBack = turnsBack(k);
  for (int j = 0; j < 8; j++) f[j] = 0.0;
  for (int g = 0; g < 8; g++) {
    if (g >= waters * uWays) break;
    int side = isOver(k) && uWays > 1 ? 1 - g / waters : g / waters;
    for (int j = 0; j < 8; j++) D[j] = 9.0;
    for (int i = 0; i < 8; i++) {
      int c = i + own * (g % waters) + uFamilies.x * side;
      if (i >= own) break;
      if (!isThere(c)) continue;
      vec4 a = softAt(uField, p, c), e = softAt(uSlope, p, c);
      for (int b = 0; b < 8; b++) {
        if (b >= uFamilies.y) break;
        vec2 up = by(uPhase, later(k, b).xy);
        if (uFamilies.y > 2) {
          vec2 A = by(up, vec2(e.z, isBack ? -e.w : e.w));
          // (water that stands is nought, and an angle of nothing is whatever a card makes of it: no number, on some)
          float phi = atan(A.y, dot(A, A) > 0.0 ? A.x : 1.0), on = (clamp(quick * phi, -PI, PI) - phi) * smoothstep(0.0, 0.35, length(A));
          up = by(up, vec2(cos(on), sin(on)));
        }
        if (!isBack) up.y = -up.y;
        float x = uExtra.x * dot(up, a.xy), y = uExtra.x * dot(up, a.zw), z = uExtra.x * dot(up, e.xy);
        D[goesTo(c, b, kind)] = 1.0 + x + y + x * y - z * z;
      }
    }
    for (int j = 0; j < 8; j++) { if (j >= uInks) break; f[j] += much * pow(max(0.0, gathered(D[j]) - 0.7), 1.2); }
  }
  return mixed(f);
}
`;
