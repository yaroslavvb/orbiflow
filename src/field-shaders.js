// field-shaders.js — the Waves on the card, as text: what is read off the state for the picture, and the picture, in which every pixel is folded home and told from the surface's own piece by what its copy costs
// (field-piece.js has the law, field-equations.js the steps, field-look.js the light).

import { FIELD_LOOK_GLSL, NET_GLSL } from './field-look.js';
import { KIND_GLSL } from './field-equations.js';
import { GLSL_HEAD } from './gl-utils.js';
import { PIXEL_UNIFORMS, PLACE } from './pixel-place.js';
import { MAX_FLUID_WALLS as MAX_WALLS } from './domain-capacity.js';
import { WALL_FOURS } from './field-piece.js';

/** So many inks a picture has at the most, four to a row of the table of the copies. */
export const FIELD_INKS = 8;
/** And so many fields at the most: of eight colors two each, or of four each four (fields.js, eachOf). */
export const FIELDS = 16;

// ---- what the picture reads: the state in half the digits, which every card reads softly between its texels

/** Of the state how much it is, and how much it changes a texel, across and up: a card tells a slope for two pixels by two, and a gem that is lit by such has steps. */
const SOFT_FS = `${GLSL_HEAD}uniform highp sampler2D uState;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oSlope;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), most = textureSize(uState, 0) - 1;
  o = texelFetch(uState, p, 0);
  vec2 x = texelFetch(uState, min(p + ivec2(1, 0), most), 0).xy - texelFetch(uState, max(p - ivec2(1, 0), ivec2(0)), 0).xy, y = texelFetch(uState, min(p + ivec2(0, 1), most), 0).xy - texelFetch(uState, max(p - ivec2(0, 1), ivec2(0)), 0).xy;
  oSlope = 0.5 * vec4(x, y);
}`;

/**
 * Of the Pool's water four things, one from another. POWER: how strong the waves of a place are, all of its colors together, and whether it is the piece's: the last level of its smaller copies has the mean, over the piece as the chart has it. (By the
 * surface's own measure a funnel counted for nearly all of it, and there the water lies still: in the middle of 222f it stood four times as high as on other surfaces, and its light was a few white blots.) CREST: its
 * height, over that mean, the waves of both ways together, and its crests flatter than its slopes, by which the nets of light have cells (by FLAT, and low water half as much again as it is at the most: at twice as much every node was a bright knot). (Where a family has two waters each goes by its own mean, and the second is turned until it is up as the first
 * goes down: POWER has the squares of both as well, whose mean says how much of a water stands, and in which phase. By their stirs alone, half a beat apart, they rose together on many surfaces, and the whole picture of oo brightened and dimmed with
 * every beat. Half of an angle can be either of two: the cut lies where no surface that was looked at has it. Where time turns round the phase is the mirrors' own, and the water is left as it is.) (And without a beat water that goes up and down all at
 * once, as that of ∗237 does where its mirrors swap two colors, is flat twice in a round, and the whole picture went out with it. What of it is a quarter of a round behind is raised there until it is up by LEAST of the rest as that goes through nothing, by
 * MOST times at the most: uNum[3], fields.js, squaresOf.) BEND: how it bends, in the surface's own measure, with a wave's as the unit: along the chart's two
 * axes, and between them. (By the slope of the chart's unit: a flat piece's has none.)
 */
const WATER_GLSL = `${GLSL_HEAD}uniform highp sampler2D uMap, uState, uPins;
uniform vec4 uGrid;
uniform ivec3 uTiles;
uniform int uBacks, uWaters;
uniform float uWaves;
vec2 turned(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
int waterOf(int tile) { return uWaters > 1 ? tile % uTiles.y * uWaters / uTiles.y : 0; }
// (of a color, and of the second of two sides the tiles after all of the first's: the light of either is a net of its own)
vec2 heightOf(ivec2 t, int tile) {
  int first = tile % uTiles.y + tile / uTiles.y * uBacks * uTiles.y;
  vec2 b = texelFetch(uState, t + ivec2(first * uTiles.x, 0), 0).xy;
  if (uBacks > 1) { vec2 c = texelFetch(uState, t + ivec2((first + uTiles.y) * uTiles.x, 0), 0).xy; b += vec2(c.x, -c.y); }
  return b;
}
`;
const POWER_FS = `${WATER_GLSL}
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oSquares;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  // (its sides are powers of two, and the grid lies in a corner of it: field-gl.js, twosOf)
  float own = t.x < uTiles.x && t.y < textureSize(uMap, 0).y && texelFetch(uMap, t, 0).w > 0.5 ? 1.0 : 0.0;
  vec4 all = vec4(0.0), squares = vec4(0.0);
  int many = uTiles.y * uTiles.z / uBacks;
  float each = float(uWaters) / float(many);
  for (int c = 0; c < 16; c++) { if (c >= many || own < 0.5) break; vec2 b = heightOf(t, c); if (waterOf(c) < 1) { all.x += dot(b, b); squares.xy += turned(b, b); } else { all.z += dot(b, b); squares.zw += turned(b, b); } }
  o = vec4(each * all.x, own, each * all.z, 1.0);
  oSquares = each * squares;
}`;
const CREST_FS = `${WATER_GLSL}
uniform sampler2D uPower, uSquares;
uniform vec4 uNum[4];
const float CUT = 2.44, FLAT = 0.25, LEAST = 0.7, MOST = 4.0;
out vec4 o;
// (the water b, of which so much stands, q: the mean of the squares beside that of how high it is, in all copies together. Its two parts, in step with what stands and a quarter of a round behind, and as strong together as before)
vec2 evened(vec2 b, vec2 q) {
  q = turned(uNum[3].xy, q) + turned(uNum[3].zw, vec2(q.x, -q.y));
  float stands = min(0.999, length(q)), up = clamp(LEAST * sqrt((1.0 + stands) / (1.0 - stands)), 1.0, MOST), a = 0.5 * atan(q.y, stands > 0.0 ? q.x : 1.0);
  vec2 way = vec2(cos(a), sin(a)), two = vec2(dot(way, b), up * (way.x * b.y - way.y * b.x)) * sqrt(2.0 / (1.0 + stands + (1.0 - stands) * up * up));
  return turned(way, two);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int tile = p.x / uTiles.x, water = waterOf(tile);
  vec2 b = heightOf(ivec2(p.x % uTiles.x, p.y), tile);
  vec3 mean = textureLod(uPower, vec2(0.5), 16.0).xyz;
  b /= sqrt(max(1e-12, 0.5 * (water < 1 ? mean.x : mean.z) / max(1e-9, mean.y)));
  vec4 q = textureLod(uSquares, vec2(0.5), 16.0);
  b = evened(b, q.xy / max(1e-12, mean.x));
  if (water > 0 && uBacks < 2) {
    vec2 twice = -turned(q.xy, vec2(q.z, -q.w));
    float a = atan(twice.y, dot(twice, twice) > 0.0 ? twice.x : 1.0);
    if (a > CUT) a -= 6.28318530718;
    b = turned(b, vec2(cos(0.5 * a), sin(0.5 * a)));
  }
  o = vec4(b * pow(0.5 * dot(b, b) + FLAT, -0.3), 0.0, 1.0);
}`;
const BEND_FS = `${WATER_GLSL}
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oSlope;
float unitAt(ivec2 t) { vec2 z = uGrid.xy + (vec2(t) + 0.5) * uGrid.z; return uGrid.w == 0.0 ? 1.0 : 2.0 / max(1e-3, 1.0 + uGrid.w * dot(z, z)); }
vec2 at(ivec2 p) { return texelFetch(uState, clamp(p, ivec2(0), textureSize(uState, 0) - 1), 0).xy; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), t = ivec2(p.x % uTiles.x, p.y);
  const ivec2 E = ivec2(1, 0), N = ivec2(0, 1), D = ivec2(1, 1), U = ivec2(1, -1);
  vec2 c = at(p), e = at(p + E), w = at(p - E), n = at(p + N), s = at(p - N), ne = at(p + D), sw = at(p - D), se = at(p + U), nw = at(p - U);
  vec2 x = 0.5 * (e - w), y = 0.5 * (n - s), xx = (10.0 * (e - 2.0 * c + w) + (ne - 2.0 * n + nw) + (se - 2.0 * s + sw)) / 12.0, yy = (10.0 * (n - 2.0 * c + s) + (ne - 2.0 * e + se) + (nw - 2.0 * w + sw)) / 12.0, xy = 0.25 * (ne - nw - se + sw);
  float unit = unitAt(t), k = 1.0 / (6.28318530718 * uWaves * unit * uGrid.z), l = dot(c, c);
  // (which way it stands, and how whole the nets of a family are there. About a place that always stands still the crests go round, and every such place was a knot of bright dots in all the colors. There they go out, and nowhere else: the nearer the phase is
  // to going round within a seventh of a wave. By how low the water is they went out between the crests as well, and 2222 was a board of cells)
  vec2 j = k * vec2(c.x * x.y - c.y * x.x, c.x * y.y - c.y * y.x), way = c * l / sqrt((l * l + 0.49 * dot(j, j) + 1e-9) * max(1e-9, l));
  vec2 g = -uGrid.w * unit * uGrid.z * (uGrid.xy + (vec2(t) + 0.5) * uGrid.z);
  // (down a cusp and a funnel the light goes out with the waves: field-start.js, stirOf)
  k *= k * (1.0 - texelFetch(uPins, t, 0).w);
  o = k * vec4(xx - g.x * x + g.y * y, yy + g.x * x - g.y * y);
  oSlope = vec4(k * (xy - g.y * x - g.x * y), way);
}`;
/**
 * SPREAD: how far the light of all the nets together is spread, at home and over four moments of a round: the square of what they add, what they gather and what they take away; the last level of its smaller copies has the means (field-look.js, strengthOf).
 * uLit: which tiles there are, a bit for each, and after how many beats a color is back. And for every texel how far the waves are let out there (field-start.js, stirOf), which the picture reads softly: down a cusp they are gone well before their light is.
 */
const SPREAD_FS = `${GLSL_HEAD}uniform highp sampler2D uMap, uState, uOther, uPins;
uniform ivec3 uTiles;
uniform ivec2 uLit;
uniform vec2 uExtra;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oRest;
${NET_GLSL}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  float is = t.x < uTiles.x && t.y < textureSize(uMap, 0).y ? texelFetch(uMap, t, 0).w : -1.0;
  // (a cusp and a funnel go on beyond the grid, and no wave does)
  float left = is < 0.0 ? 0.0 : 1.0 - texelFetch(uPins, t, 0).w;
  left *= left; oRest = vec4(1.0 - left * left);
  o = vec4(0.0);
  if (is < 0.5) return;
  for (int m = 0; m < 4; m++) {
    vec2 k = 0.70710678 * vec2(m == 0 || m == 3 ? 1.0 : -1.0, m < 2 ? 1.0 : -1.0), two = vec2(0.0);
    for (int c = 0; c < 16; c++) {
      if (c * uTiles.x >= textureSize(uState, 0).x) break;
      if (((uLit.x >> c) & 1) < 1) continue;
      vec4 a = texelFetch(uState, t + ivec2(c * uTiles.x, 0), 0), e = texelFetch(uOther, t + ivec2(c * uTiles.x, 0), 0);
      bool isCrest = uLit.y > 2;
      vec2 up = isCrest ? e.zw : vec2(k.x, -k.y);
      vec3 bend = bendOf(a, e, up), late = bendOf(a, e, vec2(up.y, -up.x));
      float phase = isCrest ? phaseOf(k, e.zw) : 0.0;
      for (int b = 0; b < 8; b++) {
        if (b >= uLit.y) break;
        vec2 high = upOf(b, phase, float(uLit.y)), lens = lensOf(high.x * bend + high.y * late);
        float z = addsOf((1.0 + SUN * SUN) * inversesqrt(lens.x * lens.x + SUN * SUN * (lens.y + SUN * SUN)) - 1.0);
        two += vec2(max(0.0, z), max(0.0, -z));
      }
    }
    o += 0.25 * vec4((two.x - two.y) * (two.x - two.y), two, 1.0);
  }
}`;

/** The state on another grid, after the piece has changed under a slider: at each place of the chart what stood there. uFrom: the grid that it is on, as uGrid has it. uWide: how wide a tile is on the new one and on that. */
const MOVE_FS = `${GLSL_HEAD}uniform highp sampler2D uState;
uniform vec4 uGrid, uFrom;
uniform ivec2 uWide;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), t = ivec2(p.x % uWide.x, p.y), shift = ivec2((p.x / uWide.x) * uWide.y, 0), most = ivec2(uWide.y, textureSize(uState, 0).y) - 2;
  vec2 at = (uGrid.xy + (vec2(t) + 0.5) * uGrid.z - uFrom.xy) / uFrom.z - 0.5;
  ivec2 i = clamp(ivec2(floor(at)), ivec2(0), most);
  vec2 f = clamp(at - vec2(i), 0.0, 1.0);
  i += shift;
  o = mix(mix(texelFetch(uState, i, 0), texelFetch(uState, i + ivec2(1, 0), 0), f.x), mix(texelFetch(uState, i + ivec2(0, 1), 0), texelFetch(uState, i + ivec2(1, 1), 0), f.x), f.y);
}`;

/** The programs beside the steps, by name. */
export const READ_FS = { soft: SOFT_FS, power: POWER_FS, crest: CREST_FS, bend: BEND_FS, spread: SPREAD_FS, move: MOVE_FS };

// ---- the picture

/**
 * What a picture is told of the field (fields.js, pictureOf), and how a place of the piece reads it: by a cubic that is smooth to its second slope, in four looks, from the tile of a picture that has several side by side. uField and uSlope: the two
 * pictures above. uTimes: the kind that a kind becomes over a wall, and in two rows more the kinds of a flat surface's slides. uCells: how many texels a tile has either way; uAcross: how many tiles there are. uPhase: the cosine and
 * the sine of the film's phase. uInks: how many inks the picture has, and uTone: each as the look takes it. uFamilies: how many fields there are for them, after how many beats a color is back where time by itself moves the colors on, by how many
 * colors a beat does (field-piece.js, familiesOf; as many as there are inks, 1 and 0: it moves none), and how many of the fields are of one water (as many as there are, where a family has not several: fields.js, watersOf). Such a field is read once,
 * and lit for each color of its family, as many beats later: uBeats has the turn of so many, and by how many colors they move them on.
 * uFields: the fields that there are, uMany of them, one after another: which tile each has, which ink the first color of its family is, and 1 for one of the copies whose time runs back. uUsed says the same with a bit for each tile.
 *
 * No list here is written at a place that the picture tells, and for no field is a whole number divided by another. How many fields a pixel has, and where each of them goes, the numbers of the law say, and no compiler knows those: so a card keeps such a list
 * in its slow memory, and takes some thirty steps for such a division. With both, with a walk over sixteen places for two fields, and with what is the same at every pixel worked out at each, the Crystal took twice as long (on an M4, Fri 1 Jan 2027,
 * his "fix so that things are faster, reduce skips": at 120 Hz his iPad's card was now and then through with a picture of it two frames late).
 */
const FIELD_HEAD = `${GLSL_HEAD}${PIXEL_UNIFORMS}
uniform sampler2D uField, uSlope;
uniform highp sampler2D uKinds, uTimes;
uniform vec4 uGrid;
uniform vec2 uCells, uPhase;
uniform float uAcross, uWave;            // (uWave: how long a wave is, in the surface's measure)
uniform int uFrom, uKindCount, uLook, uInks, uWays, uUsed, uMany;      // (uWays: how many fields a family has, side by side: 1 or 2, for the copies whose time runs on and for the others, and as many again where there are two sides)
uniform ivec3 uFields[${FIELDS}];
uniform ivec4 uFamilies;
uniform vec3 uBeats[${FIELD_INKS}];
uniform vec3 uTone[${FIELD_INKS}];
out vec4 o;
vec2 by(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
// (a number of a field as a copy has it that is so much later, \`turn\`, and turned over where the field runs back there, as one of the other way does at home)
${KIND_GLSL}bool runsBack(ivec3 field, vec4 kind) { return (field.z > 0) != turnsBack(kind); }
vec2 turned(vec2 b, vec2 turn, bool isBack) { return by(turn, vec2(b.x, isBack ? -b.y : b.y)); }
// (where the four looks of a soft read go, in the texels of the first tile, and how much each of them counts: the same for every field of a pixel. Handed on from one function to the next: kept outside of them it was no quicker than worked out again)
void softly(vec2 p, out vec4 at, out vec4 part) {
  vec2 i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f, g = 1.0 - f;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w0 = g * g * g / 6.0, w2 = 1.0 - w0 - w1 - w3, a = w0 + w1, b = w2 + w3;
  at = vec4(i - 0.5 + w1 / a, i + 1.5 + w3 / b);
  part = vec4(a.x, b.x, a.x, b.x) * vec4(a.y, a.y, b.y, b.y);
}
vec4 softAt(sampler2D t, vec4 at, vec4 part, int tile) {
  at.xz += float(tile) * uCells.x;
  at /= vec4(uCells.x * uAcross, uCells.y, uCells.x * uAcross, uCells.y);
  return part.x * textureLod(t, at.xy, 0.0) + part.y * textureLod(t, at.zy, 0.0) + part.z * textureLod(t, at.xw, 0.0) + part.w * textureLod(t, at.zw, 0.0);
}
int timesOf(int kind, int by) { return uKindCount < 2 ? 0 : int(texelFetch(uTimes, ivec2(by, kind), 0).r + 0.5); }
// (a kind so many beats later; and which ink the piece's color that comes so many beats after a field's first is in a copy of that kind: kindRows, field-piece.js. The first color of a family and what the beats add are never more than there are)
vec4 later(vec4 kind, int beat) { return vec4(by(uBeats[beat].xy, kind.xy), kind.zw); }
int inkOf(int first, int beat, vec4 kind) { return (int(kind.w) >> (3 * (first + int(uBeats[beat].z)))) & 7; }
`;

/**
 * The place home, over the walls of a flat surface's piece or a ball's, the one that it is farthest beyond first; `kind`: which copy that was. (A hyperbolic piece has the fluid's own step.)
 * The places are told from the piece's own point.
 */
const HOME_GLSL = `
vec3 homeOf(vec3 x, inout int kind) {
  // (between two mirrors of an order of a hundred the far side is a hundred of them away)
  for (int step = 0; step < 128; step++) {
    int best = farthest(x, 1e-6);
    if (best < 0) break;
    x = uWallInv0[best].xyz * x.x + uWallInv1[best].xyz * x.y + uWallInv2[best].xyz * x.z;
    kind = timesOf(kind, int(uWallInv1[best].w + 0.5));
  }
  return x;
}
`;
const WALLS_GLSL = `layout(std140) uniform WallBlock {
  vec4 uWallW[${MAX_WALLS}];
  vec4 uWallInv0[${MAX_WALLS}];
  vec4 uWallInv1[${MAX_WALLS}];
  vec4 uWallInv2[${MAX_WALLS}];
};
uniform int uWallCount;
`;
/** The wall that the place x is farthest beyond, by more than `most`, the first of those that are as far; -1: none. Four at a time (field-piece.js, wallFours): one after another they were half of the way home on the plane, and of a surface with many handles more. */
const FOURS_GLSL = `layout(std140) uniform FourBlock { vec4 uWallX[${WALL_FOURS}]; vec4 uWallY[${WALL_FOURS}]; vec4 uWallZ[${WALL_FOURS}]; };
int farthest(vec3 x, float most) {
  int best = -1;
  for (int i = 0; i < ${WALL_FOURS}; i++) {
    if (4 * i >= uWallCount) break;
    vec4 d = x.x * uWallX[i] + x.y * uWallY[i] + x.z * uWallZ[i];
    vec2 two = max(d.xy, d.zw);
    float far = max(two.x, two.y);
    if (far > most) { most = far; best = 4 * i + (d.x == far ? 0 : d.y == far ? 1 : d.z == far ? 2 : 3); }
  }
  return best;
}
`;
/** The picture's color at the place z of the piece, in a copy of that kind: read, turned as the copy has it and as the film stands, and lit. `upp`: the surface's measure of one pixel there. */
const SHOW_GLSL = `
${FIELD_LOOK_GLSL}
vec4 shown(vec2 z, int kind, float upp, float cov, float soft, float light) {
  vec2 p = (z - uGrid.xy) / uGrid.z - 0.5;
  float texel = uGrid.z * (uGrid.w == 0.0 ? 1.0 : 2.0 / max(1e-3, 1.0 + uGrid.w * dot(z, z)));      // (how wide a texel is on the surface)
  // (k: how late the copy is, with the film's phase; and the rest of its row)
  vec4 k = texelFetch(uKinds, ivec2(5, kind), 0), at, part;
  k.xy = by(uPhase, k.xy);
  softly(p, at, part);
  // (many: how much of the piece a pixel has. rest: how far the Pool's waves are let out at z, if they are anywhere. That is one tone, and a pixel that lies in it whole, by the chart's own measure, has that: else there is a pale band at the rim of a funnel.
  // Its place is told from z: told from p, a card rounds p otherwise, and every picture of the other looks had a pixel that differed by the last step)
  float many = upp / uPiece, rest = 0.0;
  if (uLook == 4 && uMean.y > 0.5) { rest = textureLod(uRest, (z - uGrid.xy) / (uGrid.z * vec2(textureSize(uRest, 0))), 0.0).x; many *= mix(1.0, min(1.0, 1.0 + uGrid.w * dot(z, z)), rest); }
  vec3 col = uLook == 0 ? ringsAt(at, part, k, upp, texel) : uLook == 1 ? gemsAt(at, part, k, upp, texel) : uLook == 2 ? stormAt(at, part, k, texel) : uLook == 3 ? statesAt(at, part, k) : netsAt(at, part, kind, k, rest);
  // (where many copies fall on a pixel they are one tone, whatever each has there: without it the far ones were noise by a rim and toward a point at infinity)
  col = mix(col, uEven, smoothstep(0.18, 0.6, many));
  return vec4(clamp(col, 0.0, 1.0) * mix(1.0, light, uDark > 0.5 ? 1.0 : 0.6) * cov * soft + (uDark > 0.5 ? 0.0 : 1.0) * vec3(0.953, 0.980, 0.973) * cov * (1.0 - soft), cov);
}
`;

export const FIELD_FS = {
  H: FIELD_HEAD + PLACE.H.told + FOURS_GLSL + SHOW_GLSL + `
void main() {
${PLACE.H.at}  int kind = uFrom;
  for (int step = 0; step < 96; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = farthest(q, 1e-5 * q.z);
    if (best < 0) break;
    q = overWall(q, best);
    kind = timesOf(kind, int(uWallInv1[best].w + 0.5));
  }
  o = shown(q.xy / (1.0 + q.z), kind, upp, cov, soft, 1.0);
}`,
  E: FIELD_HEAD + WALLS_GLSL + FOURS_GLSL + PLACE.E.told + HOME_GLSL + `uniform vec2 uMiddle, uAxes;               // (the piece's own point, and how its frame is turned: field-piece.js, at and turn)
uniform vec3 uRim;                       // (a rosette's: its middle, from the piece's own point, and how far out it goes; 0: none)
uniform ivec2 uRound;                    // (after how many of its slides a kind comes round, either way; 0: there are none)
// (the kind of n slides that way: their rows stand under the walls')
int slidesOf(float n, int round_, int row) { float r = max(1.0, float(round_)); return int(texelFetch(uTimes, ivec2(int(n - r * floor((n + 0.5) / r)), uKindCount + row), 0).r + 0.5); }
` + SHOW_GLSL + `
void main() {
${PLACE.E.at}  float upp = wallpaperUpp > 0.0 ? wallpaperUpp : 1.0 / max(1e-4, scale * uDpr);
  vec3 x = vec3(xm - uMiddle, 1.0);
  int kind = 0;
  if (uRim.z > 0.0) { float out_ = length(x.xy - uRim.xy) - uRim.z; cov *= smoothstep(0.0, -0.12 * uRim.z, out_); if (cov <= 0.002) discard; }
  if (uRound.x > 0) {
    vec2 n = floor(vec2(uInv.x * x.x + uInv.y * x.y, uRound.y > 0 ? uInv.z * x.x + uInv.w * x.y : 0.0) + 0.5);
    x.xy -= n.x * uE1 + n.y * uE2;
    if (uKindCount > 1) kind = timesOf(slidesOf(n.x, uRound.x, 0), slidesOf(n.y, uRound.y, 1));
  }
  x.xy = by(uAxes, x.xy);
  x = homeOf(x, kind);
  o = shown(x.xy, kind, upp, cov, soft, globe * far);
}`,
  S: FIELD_HEAD + WALLS_GLSL + FOURS_GLSL + PLACE.S.told + HOME_GLSL + SHOW_GLSL + `uniform mat3 uIntoPiece;
void main() {
${PLACE.S.at}  int kind = 0;
  vec3 x = homeOf(normalize(uIntoPiece * (uPicToDom * pScreen)), kind);
  o = shown(x.xy / (1.0 + x.z), kind, upp, cov, soft, globe);
}`,
};
