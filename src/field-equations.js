// field-equations.js — the Waves' equations as the card steps them on the grid over the surface's own piece (field-piece.js, field-gl.js). Each is one that a turn of the phase leaves as it is: so what a field is turned by
// across a wall is what the wall costs in time.
//
// Every color is a field of its own on all of the surface, a tile of one picture beside those of the others, and a wall hands the field of one color over as that of another. The colors pass through one another. So where a
// symmetry changes them they mix, and nothing shows where one copy of the piece ends. (His word of Wed 30 Dec 2026, about 23:10: "I want to prioritize things which avoid getting hard tile bounds. So, for instance, the color
// symmetry: there is a swap of colors, so I don't actually need to see visually recognizable tiles, I want to avoid the visible boundary that defines fundamental domain". Before it a place had one color, and each copy was a tile.)
//
//   PLAIN     complex Ginzburg–Landau:  ∂B/∂s = (1 + iω) B + (1 + ib) D ∇²B − (1 + ic) |B|² B,  held to a value where a source is. Below 1 + bc = 0 no wave of it is stable, and it never comes to rest: the Storm.
//             uNum[0] = (ω, b, c, D), uNum[1] = (how hard a source holds it, how many waves go into the unit of length, 0, 0)
//   CRYSTAL   complex Swift–Hohenberg, a field B_j for each color, and either way, that crowds the others and by the last term takes turns with those of its own way:
//             ∂B_j/∂s = r B_j − (1 + ∇²/q²)² B_j − (|B_j|² + g Σ_{k≠j} |B_k|²) B_j − β (Σ_k B_k²) conj B_j,      q = 2π / wavelength.
//             The fourth derivative is told as two fields that chase one another, τ ∂L/∂s = (1 + ∇²/q²) B − L and ∂B/∂s = r B − (1 + ∇²/q²) L − …: the states that stand are the same, and a step may be as long as the square
//             of a texel, not its fourth power. All its numbers are real: a field turned over obeys it as well, and so it goes downhill to a state that stands, whichever way time runs in a copy.
//             Where a beat moves the colors on, a wall may hand a field over some beats later than its offset says, and the sum of the squares is another one on either side of it. So there it has as many powers as there are beats, b:
//             S = Σ_k |B_k|² u_k^b with u = B / |B|, and the last term is β |B_j| ((2 + b) S u_j^(1−b) + (2 − b) conj S u_j^(1+b)) / 4, by which |S|² goes downhill as it does with two.
//             uNum[0] = (q, r, g, β), uNum[1] = (τ, θ, b, 0)
//   POOL      the water of a pool that is stirred for ever at some places:  u_tt + 2γ u_t + γ² u = c² ∇²u + S e^{iωt}.  At rest u = e^{iωt} B. The state has B in a frame that turns with the waves, now and a step before, so that
//             it comes to stand.
//             uNum[0] = (R, R²), complex: the turn and the loss of a step; uNum[1] = (the square of a step's way over that of a texel, how much of the finest texels goes, the stir's strength, how far a texel beside the piece goes toward its home at a step), uNum[2].x = how hard the water is held to its level, by which
//             an even rise dies away (fields.js, LEVEL)
//
// Where a law turns time round there are two ways, the waves that run out of the copies whose time runs on, F0, and those of the others, F1, tiles of their own; such a wall hands the one over as the other, and the film is
// e^{iωt} F0 and e^{iωt} conj F1 together: rings that run out, and rings that run in, through one another. (One field that is turned over there would be real all along a mirror of that kind: every crest would come to it at once, and
// it was a line again. And the water of the pool would gain by it what it ought to lose.)
//
// And where a mirror costs half a period and nothing else, there are two fields for the sides of the surface, which every wall that turns it over exchanges (field-piece.js, twoSided): one alone would be nothing along that mirror.
//
// And where time by itself moves the colors on, a beat at a time, those that it carries into one another are one field (field-piece.js, familiesOf): the steps have a tile for each family (the Pool one for each of its waters), and the picture reads it once and lights it for each color.
//
// Beside the piece a texel is what it is at home, turned as that copy has it: over some walls straight between four texels, with the rest of the step; else by a pass of its own (WALL), with a cubic.

import { GLSL_HEAD } from './gl-utils.js';

/**
 * What stands at the place `at` (in texels) of the tile that begins at the column `from`, `size` large: by a cubic through four texels either way. Straight between two it lowers every crest that it reads, and the field had a fold
 * along each of its walls: a line of light had a nick there, and a gem in a corner of mirrors a star. (Straight, where the piece is narrow.)
 */
const HOME_GLSL = `
vec4 homeIn(highp sampler2D t, vec2 at, int from, ivec2 size, bool isStraight) {
  ivec2 i = clamp(ivec2(floor(at)), ivec2(1), size - 3);
  vec2 f = clamp(at - vec2(i), 0.0, 1.0), a = f - 1.0, b = f - 2.0, c = f + 1.0, w[4];
  i.x += from;
  if (isStraight) return mix(mix(texelFetch(t, i, 0), texelFetch(t, i + ivec2(1, 0), 0), f.x), mix(texelFetch(t, i + ivec2(0, 1), 0), texelFetch(t, i + ivec2(1, 1), 0), f.x), f.y);
  w[0] = -f * a * b / 6.0; w[1] = 0.5 * c * a * b; w[2] = -0.5 * c * f * b; w[3] = c * f * a / 6.0;
  vec4 v = vec4(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) v += w[x].x * w[y].y * texelFetch(t, i + ivec2(x - 1, y - 1), 0);
  return v;
}
`;

/** Of a kind's row the first four, by its third number: does time run backwards there, and is it turned over? */
export const KIND_GLSL = `bool turnsBack(vec4 k) { return mod(k.z + 0.5, 2.0) > 1.0; }
bool isOver(vec4 k) { return k.z > 1.5; }
`;

/**
 * The grid: uMap has for each texel where its home is, in texels, the number of its copy, and whether it is the piece's own (1), beside it (0; a quarter where it touches the piece, and an eighth more where that is narrow at its home), or nobody's (-1). uGrid: the
 * corner of the first texel in the chart, how wide one is, and the surface's bend, -1, 0 or 1. uTiles: how wide a tile is, how many colors there are, and how many fields each of them has: `uBacks`
 * of them, 1 or 2, by the way that time runs, and that many again where there are two sides.
 * uKinds has a row for each kind of copy, by its number: how late it is, which way its time runs, where each color goes there, and by how much more each is late (field-piece.js, kindRows).
 */
export const GRID_GLSL = `${GLSL_HEAD}uniform highp sampler2D uMap, uState, uOther, uKinds;
uniform vec4 uGrid, uNum[4];
uniform float uDt;
uniform ivec3 uTiles;
uniform int uBacks;
float unitAt(ivec2 t) { vec2 z = uGrid.xy + (vec2(t) + 0.5) * uGrid.z; return uGrid.w == 0.0 ? 1.0 : 2.0 / max(1e-3, 1.0 + uGrid.w * dot(z, z)); }
vec4 nineOf(highp sampler2D t, ivec2 p, vec4 s) {
  const ivec2 E = ivec2(1, 0), N = ivec2(0, 1), D = ivec2(1, 1), U = ivec2(1, -1);
  return 4.0 * (texelFetch(t, p + E, 0) + texelFetch(t, p - E, 0) + texelFetch(t, p + N, 0) + texelFetch(t, p - N, 0)) + texelFetch(t, p + D, 0) + texelFetch(t, p - D, 0) + texelFetch(t, p + U, 0) + texelFetch(t, p - U, 0) - 20.0 * s;
}
vec4 fourOf(highp sampler2D t, ivec2 p, vec4 s) { return texelFetch(t, p + ivec2(1, 0), 0) + texelFetch(t, p - ivec2(1, 0), 0) + texelFetch(t, p + ivec2(0, 1), 0) + texelFetch(t, p - ivec2(0, 1), 0) - 4.0 * s; }
vec2 by(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
${HOME_GLSL}
// (the column of the tile that has at home what the tile \`tile\` has in a copy of that kind, and the kind's own row, as late as that one is there; and a value from there as that copy has it)
${KIND_GLSL}int homeTile(int tile, int kind, out vec4 its) {
  int color = tile % uTiles.y, way = tile / uTiles.y % uBacks, side = tile / uTiles.y / uBacks, from = color;
  vec4 a = texelFetch(uKinds, ivec2(1, kind), 0), b = texelFetch(uKinds, ivec2(2, kind), 0);
  its = texelFetch(uKinds, ivec2(0, kind), 0);
  for (int k = 0; k < 8; k++) { if (k >= uTiles.y) break; if (int((k < 4 ? a[k] : b[k - 4]) + 0.5) == color) from = k; }
  if (uBacks > 1 && turnsBack(its)) way = 1 - way;
  if (uTiles.z > uBacks && isOver(its)) side = 1 - side;
  float late = 6.28318530718 * texelFetch(uKinds, ivec2(3 + from / 4, kind), 0)[from & 3];
  its.xy = by(its.xy, vec2(cos(late), -sin(late)));
  return (from + (way + side * uBacks) * uTiles.y) * uTiles.x;
}
vec2 over(vec2 v, vec4 kind, int tile) {
  if (uBacks > 1) return by(vec2(kind.x, tile / uTiles.y % 2 == 0 ? kind.y : -kind.y), v);
  return by(kind.xy, vec2(v.x, turnsBack(kind) ? -v.y : v.y));
}
`;

/** One step of the plain equation. uPins, a tile for each color too: at each texel the value that a source holds the field to there, and how hard. */
const PLAIN = `${GRID_GLSL}
uniform highp sampler2D uPins;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), t = ivec2(p.x % uTiles.x, p.y);
  vec4 m = texelFetch(uMap, t, 0);
  if (m.w < -0.5) { o = vec4(0.0); return; }
  if (m.w < 0.5) {
    // (a step late, and straight: by a cubic a wave that comes to a mirror had a spur there, for a texel beside one reads itself among the others)
    int kind = int(m.z + 0.5), tile = p.x / uTiles.x;
    vec4 k, h = homeIn(uState, m.xy, homeTile(tile, kind, k), ivec2(uTiles.x, textureSize(uState, 0).y), true);
    o = vec4(over(h.xy, k, tile), 0.0, 0.0);
    return;
  }
  vec4 s = texelFetch(uState, p, 0), pin = texelFetch(uPins, p, 0), n = uNum[0];
  float unit = unitAt(t), few = clamp(5.0 - 1.0 / (unit * uGrid.z * uNum[1].y), 0.0, 4.0);          // (a wave has fewer than five texels there, deep in a cusp or a funnel: the grid cannot tell it, and it is let go out)
  vec2 B = s.xy, L = nineOf(uState, p, s).xy * n.w / (6.0 * uGrid.z * uGrid.z * unit * unit);
  float q = dot(B, B);
  vec2 d = B + n.x * vec2(-B.y, B.x) + L + n.y * vec2(-L.y, L.x) - q * (B + n.z * vec2(-B.y, B.x)) + uNum[1].x * pin.z * (pin.xy - B);
  o = vec4((B + uDt * d) / (1.0 + 0.5 * few * uDt), 0.0, 0.0);
}`;

const BEND_GLSL = `
float bendAt(ivec2 t) { float k = uNum[0].x * unitAt(t) * uGrid.z; return 1.0 / (6.0 * k * k); }
`;
/** The Crystal's two: L and L a little ahead, S, from the field (uState) and themselves (uOther); and the field, from itself (uState) and S (uOther). */
const AHEAD = `${GRID_GLSL}${BEND_GLSL}
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), t = ivec2(p.x % uTiles.x, p.y);
  vec4 was = texelFetch(uOther, p, 0);
  if (texelFetch(uMap, t, 0).w < 0.5) { o = was; return; }
  vec4 B = texelFetch(uState, p, 0);
  float a = uDt / uNum[1].x;
  vec2 l = (was.xy + a * (B.xy + bendAt(t) * nineOf(uState, p, B).xy)) / (1.0 + a);
  o = vec4(l, l + uNum[1].y * (l - was.xy));
}`;
const GROW = `${GRID_GLSL}${BEND_GLSL}
out vec4 o;
// (the way that b points, so many times round)
vec2 round_(vec2 b, int times) { float l = length(b); vec2 u = l > 0.0 ? b / l : vec2(0.0), p = vec2(1.0, 0.0); for (int i = 0; i < 9; i++) { if (i >= times) break; p = by(p, u); } return p; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), t = ivec2(p.x % uTiles.x, p.y);
  vec4 B = texelFetch(uState, p, 0);
  if (texelFetch(uMap, t, 0).w < 0.5) { o = B; return; }
  vec4 S = texelFetch(uOther, p, 0), n = uNum[0];
  float all = 0.0, h = bendAt(t);
  vec2 squares = vec2(0.0);
  int way = p.x / (uTiles.x * uTiles.y), many = int(uNum[1].z + 0.5);
  for (int k = 0; k < 16; k++) { if (k >= uTiles.y * uTiles.z) break; vec2 b = texelFetch(uState, t + ivec2(k * uTiles.x, 0), 0).xy; all += dot(b, b); if (k / uTiles.y == way) squares += many < 3 ? by(b, b) : dot(b, b) * round_(b, many); }
  float m = dot(B.xy, B.xy), few = clamp(5.0 - 15.39 * sqrt(h), 0.0, 4.0);          // (a wave has fewer than five texels there, and no crystal is told by them)
  vec2 back = vec2(B.x, -B.y), turns = many < 3 ? by(squares, back) : 0.25 * sqrt(m) * (float(2 + many) * by(squares, round_(back, many - 1)) + float(2 - many) * by(vec2(squares.x, -squares.y), round_(B.xy, many + 1)));
  vec2 d = (n.y - few - m - n.z * (all - m)) * B.xy - S.zw - h * nineOf(uOther, p, S).zw - n.w * turns;
  o = vec4(B.xy + uDt * d, 0.0, 0.0);
}`;

/** A step of the Pool's water. uPins: the stir, a tile for each color and way, and how much is lost there besides; uDt: how much of the stir is on yet. */
const SWELL = `${GRID_GLSL}
uniform highp sampler2D uPins;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), t = ivec2(p.x % uTiles.x, p.y);
  vec4 s = texelFetch(uState, p, 0), n = uNum[1], pin = texelFetch(uPins, p, 0);
  if (texelFetch(uMap, t, 0).w < 0.2) { o = s; return; }
  float unit = unitAt(t);
  // (below nothing pin.z is how much the water is smoothed there, in a tip, and else how much more it loses: field-start.js, stirOf)
  vec4 calm = (n.y + max(0.0, -pin.z)) * fourOf(uState, p, s);
  vec2 x = (2.0 - uNum[2].x) * s.xy + n.x / (6.0 * unit * unit) * nineOf(uState, p, s).xy + calm.xy + uDt * n.z * pin.xy;
  o = vec4((by(uNum[0].xy, x) - by(uNum[0].zw, s.zw + calm.zw)) / (1.0 + max(0.0, pin.z)), s.xy);
}`;

/**
 * Beside the piece a state (uState) is what it is at home, in the tile of the color that it has there. One that reads itself, close to a mirror, goes half of the way. uNum[1].w: the texels that touch the piece are stepped like its own, and
 * go but so far toward what they are at home: told by that alone they gave the Pool's waves back a little stronger each time, and on half of the surfaces the water rose without end. Less than
 * nothing: all of them go so far, by a cubic everywhere, for a state that is read and not stepped.
 */
const WALL = `${GRID_GLSL}
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), t = ivec2(p.x % uTiles.x, p.y);
  vec4 m = texelFetch(uMap, t, 0), was = texelFetch(uState, p, 0);
  if (m.w > 0.5) { o = was; return; }
  if (m.w < -0.5) { o = vec4(0.0); return; }
  vec4 k;
  int kind = int(m.z + 0.5), tile = p.x / uTiles.x, from = homeTile(tile, kind, k);
  ivec2 i = ivec2(floor(m.xy));
  bool isNarrow = uNum[1].w >= 0.0 && mod(m.w, 0.25) > 0.0625;
  vec4 h = homeIn(uState, m.xy, from, ivec2(uTiles.x, textureSize(uState, 0).y), isNarrow), v = vec4(over(h.xy, k, tile), over(h.zw, k, tile));
  bool isItself = isNarrow || from == tile * uTiles.x && all(greaterThanEqual(t, i)) && all(lessThanEqual(t, i + 1));
  o = uNum[1].w > 0.0 && m.w > 0.2 ? mix(was, v, uNum[1].w) : uNum[1].w < 0.0 ? mix(was, v, -uNum[1].w) : isItself ? mix(was, v, 0.5) : v;
}`;

/** The programs of the steps, by name: `plain` alone, `ahead` and `grow`, or `swell`, and with those `wall`. */
export const STEPS_FS = { plain: PLAIN, ahead: AHEAD, grow: GROW, swell: SWELL, wall: WALL };
