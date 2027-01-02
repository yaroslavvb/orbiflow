// fluid-slide-shaders.js — the pictures of a piece of surface as a slider has it now, made from those of the piece of the shape that the ink is still on: the map of slide-map.js worked out by the card, for each pixel from the numbers of
// the hexagon that it lies in, and what is there read once.

import { GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, clampVelGLSL } from './fluid-shaders-common.js';
import { pieceWasGLSL } from './fluid-shaders-fold.js';
import { buildSampleCrispGLSL, OVER_CRISP } from './fluid-zoom-shaders.js';
import { MOST_SIDES, COLLAR, CUSP, FUNNEL } from './slide-map.js';

/** The corners and the tiles lie in a picture of so many texels a row (fluid-slide-gl.js, pack): a corner is a texel, a tile five of them. */
export const PLACES_WIDE = 256, TILE_TEXELS = 5;

/**
 * A corner of what is laid over a tile (coverOf), in the frame of the hexagon's middle; and for the tile where it stands (a motion, by its columns), where its like stood in the shape that was, and which side of it is up, vWay: 1 the front, -1 the back. `place`: a
 * function that says where a place of the plane stands on the picture that is drawn, 0 to 1 either way. (uWhole: a tube, whose one tile is the plane, is laid over all of the picture.) They are read from a picture and not from buffers: so
 * the first draw ahead of the picture (first-draw.js) is the very one that the card is to have made.
 */
const slideVS = (head, place) => GLSL_HDR + `
uniform highp sampler2D uPlaces;
uniform int uCover;                      // (where the corners of this kind of tile begin)
uniform int uTiles;                      // (and its tiles)
uniform int uWhole;
flat out mat3 vHome;                     // (from the plane into the frame of the tile's middle: the way back of a motion is its transpose between two turns of the time axis)
flat out mat3 vStood;
flat out float vWay;
${head}
vec4 placeAt(int i) { return texelFetch(uPlaces, ivec2(i % ${PLACES_WIDE}, i / ${PLACES_WIDE}), 0); }
void main() {
  int t = uTiles + ${TILE_TEXELS} * gl_InstanceID;
  vec4 a = placeAt(t), b = placeAt(t + 1), c = placeAt(t + 2), d = placeAt(t + 3), e = placeAt(t + 4);
  mat3 stands = mat3(a.xyz, vec3(a.w, b.xy), vec3(b.zw, c.x));
  vHome = mat3(vec3(a.x, a.w, -b.z), vec3(a.y, b.x, -b.w), vec3(-a.z, -b.y, c.x));
  vStood = mat3(c.yzw, d.xyz, vec3(d.w, e.xy));
  vWay = e.z;
  vec2 at = uWhole != 0 ? vec2(float((gl_VertexID & 1) << 1), float(gl_VertexID & 2)) : ${place}(stands * placeAt(uCover + gl_VertexID).xyz);
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

/** So far over its sides a tile has its places still: a card's numbers leave no gap between two then. */
const OVER_SIDE = 2e-3;
/** The hexagon that a tile is of (slide-map.js, hexOf), and the map of a place `p` in its middle's frame, on the front (way 1) or the back (-1), into the hexagon that was. isBeside: the place is another tile's. */
export const SLIDE_MAP_GLSL = `
uniform int uSides;                      // (0: a tube, which has none)
uniform int uRigid;                      // (the hexagon is the same in both shapes, or has nothing in it)
uniform vec4 uLine[${MOST_SIDES}];                  // a side's line, the hexagon on its positive side; and the sine of the angle at its first corner
uniform vec4 uCorner[${MOST_SIDES}];                // that corner in the hexagon that was; and how many times as long the side was
uniform vec3 uSide[${MOST_SIDES}];                  // cosh and sinh of how long the side is, and how long it was
uniform vec4 uEnd[3];                    // of each of its ends: what it asks, the number of its side, by, wide
uniform mat3 uEndTo[3];
uniform mat3 uEndFrom[3];
float slideDot(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }
// (a card's own asinh has no digit left far to the left)
float slideArsinh(float x) { float a = abs(x); return sign(x) * log(a + sqrt(a * a + 1.0)); }
int endSide(int i) { return int(uEnd[i].y + (uEnd[i].y < 0.0 ? -0.5 : 0.5)); }
// (a hexagon with nothing in it, 22f's, is laid a hair over its waist too, as every tile is over its sides (isBeside), and has the ink there by what lies beyond alone: it is drawn along the waist on either side of that alike. Taken as the hexagon's own, which does
//  not change, a row of texels along the waist had the ink of up to a tenth of a unit from there: a dashed line through the plumes wherever no window of finer ink hid it, Wed 30 Dec 2026. In one that is the same in both shapes the two ways are one)
bool isPast(int i, vec3 p) { int k = endSide(i); return uEnd[i].x > ${COLLAR}.5 && (k < 0 || slideDot(p, uLine[k].xyz) < (uRigid != 0 ? ${2 * OVER_SIDE} : 1e-6)); }
bool isBeside(vec3 p) {
  for (int k = 0; k < ${MOST_SIDES}; k++) {
    if (k >= uSides) break;
    if (slideDot(p, uLine[k].xyz) >= -${OVER_SIDE}) continue;
    bool goesOn = false;
    for (int i = 0; i < 3; i++) if (uEnd[i].x > ${COLLAR}.5 && endSide(i) == k) goesOn = true;
    if (!goesOn) return true;
  }
  return false;
}
vec3 slideInside(vec3 p) {
  float l[${MOST_SIDES}], w[${MOST_SIDES}], total = 0.0;
  for (int k = 0; k < ${MOST_SIDES}; k++) { if (k >= uSides) break; l[k] = max(1e-9, slideDot(p, uLine[k].xyz)); }
  for (int k = 0; k < ${MOST_SIDES}; k++) { if (k >= uSides) break; w[k] = uLine[k].w / (l[k] * l[k > 0 ? k - 1 : uSides - 1]); total += w[k]; }
  for (int k = 0; k < ${MOST_SIDES}; k++) { if (k >= uSides) break; w[k] /= total; }
  for (int k = 0; k < ${MOST_SIDES}; k++) {
    if (k >= uSides) break;
    int q = k + 1 < uSides ? k + 1 : 0;
    float x = w[k], y = w[q], t = min(1.0 - 1e-6, y * uSide[k].y / (x + y * uSide[k].x)), s = uCorner[k].w * 0.5 * log((1.0 + t) / (1.0 - t));
    float A = sinh(uSide[k].z - s), B = sinh(s), more = (x + y) * (y * A - x * B) / (A + B);
    w[k] += more; w[q] -= more;
  }
  vec3 at = vec3(0.0);
  for (int k = 0; k < ${MOST_SIDES}; k++) { if (k >= uSides) break; at += w[k] * uCorner[k].xyz; }
  return at * inversesqrt(max(1e-12, -slideDot(at, at)));
}
vec3 slideOnto(vec3 p, float way) {
  for (int i = 0; i < 3; i++) {
    if (!isPast(i, p)) continue;
    if (uEnd[i].x < ${CUSP}.5) return uEndTo[i] * p;
    vec3 q = uEndFrom[i] * p;
    float c = sqrt(1.0 + q.y * q.y), x = uEnd[i].z * slideArsinh(q.x / c);
    return uEndTo[i] * vec3(sinh(x) * c, q.y, cosh(x) * c);
  }
  vec3 at = uRigid != 0 ? p : slideInside(p);
  for (int i = 0; i < 3; i++) {
    if (int(uEnd[i].x + 0.5) != ${COLLAR}) continue;
    vec3 q = uEndFrom[i] * at;
    float r = abs(slideArsinh(q.y)) / uEnd[i].w, r2 = r * r;
    if (r >= 1.0) continue;
    float s = way * uEnd[i].z * (1.0 - 1.25 * r + 0.25 * r2 * r2 * r), ch = cosh(s), sh = sinh(s);
    at = uEndTo[i] * vec3(ch * q.x + sh * q.z, q.y, sh * q.x + ch * q.z);
  }
  return at;
}`;
if (FUNNEL !== CUSP + 1) throw new Error('fluid-slide-shaders: the ends of a hexagon are told by their numbers');

/** The tile's place that is under this pixel, `p`, and where it was, `q`, in the frame of the piece before. */
const HERE_GLSL = `
flat in mat3 vHome;
flat in mat3 vStood;
flat in float vWay;
vec3 onSheetOfOne(vec3 p) { return vec3(p.xy, sqrt(1.0 + dot(p.xy, p.xy))); }`;
const FROM_GLSL = (at) => `
  vec3 p = onSheetOfOne(vHome * ${at}), q = onSheetOfOne(vStood * slideOnto(p, vWay));`;

/** What stands on the picture of a piece, by its box of the disc: a place of the plane, 0 to 1 either way. */
const ON_PIECE_GLSL = `
uniform vec2 uNewDomCenter;
uniform vec2 uNewDomHalf;
vec2 onPiece(vec3 p) { return (p.xy / (1.0 + p.z) - uNewDomCenter) / (2.0 * uNewDomHalf) + 0.5; }`;

/**
 * The ink, or (uAsk 1) the flow, of the piece before, on the pictures of the piece that a slider makes of it (REMAP_FS has the same for a piece that lies over the last one by one motion). The flow goes with the ink: what it carries on the one
 * surface to a place it carries on the other to that one's like. So a vector goes over by the map's own slopes. Or (uAsk 2) where the place was, on the disc of the piece before: by such a picture whoever stands on a piece goes over to the next
 * (REMAP_SPARKS_GLSL).
 */
const SLIDE_VS = slideVS(ON_PIECE_GLSL, 'onPiece');
export const SLIDE_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform vec2 uNewDomCenter;
uniform vec2 uNewDomHalf;
uniform vec3 uNewSquare;                 // (the square of the sheet that is made: its corner and its side, in texels. fluid-sheets.js)
uniform int uAsk;
out vec4 o;` + HYP_MINKOWSKI_GLSL + pieceWasGLSL(true) + SLIDE_MAP_GLSL + HERE_GLSL + `
void main() {
  vec2 z = uNewDomCenter + ((gl_FragCoord.xy - uNewSquare.xy) / uNewSquare.z * 2.0 - 1.0) * uNewDomHalf;
  float r2 = dot(z, z);
  if (r2 >= 0.996) z *= inversesqrt(r2) * sqrt(0.996);` + FROM_GLSL('fromDisc(z)') + `
  vec3 dx = dFdx(q), dy = dFdy(q);
  if (isBeside(p)) discard;
  if (uAsk == 0) { o = inkWas(q); return; }
  if (uAsk == 2) { o = vec4(toDisc(q), 0.0, 1.0); return; }
  mat3 home = mat3(1.0);
  float flip = 1.0;
  vec2 v = flowWas(q, home, flip), at = toDisc(q);
  // (dx and dy are the ways of a texel on the other surface, and here it is so long)
  vec2 unit = max(1e-5, 1.0 - dot(z, z)) * uNewSquare.z / (4.0 * uNewDomHalf);
  vec3 a = home * dx * unit.x, b = home * dy * unit.y, e1 = e1Vec(at), e2 = e2Vec(at);
  mat2 J = mat2(mdot(a, e1), mdot(a, e2), mdot(b, e1), mdot(b, e2));
  float d = J[0].x * J[1].y - J[1].x * J[0].y;
  v = abs(d) > 1e-3 ? vec2(J[1].y * v.x - J[1].x * v.y, J[0].x * v.y - J[0].y * v.x) / d : vec2(0.0);
` + clampVelGLSL('v') + `
  o = vec4(v, 0.0, 1.0);
}`;

/**
 * The same for the window of finer ink (fluid-hyp-zoom-gl.js), which lies on the picture and not on the piece: its own ink where the place was in it (uOwn, as it lay on the shape that was), and else the piece's. (The three charts that a window lies on, as
 * HYP_COMMON_GLSL has them, for a place of the plane in the window's frame.)
 */
const WINDOW_CHARTS_GLSL = `
uniform int uWinMode;
uniform vec2 uWinCenter;
uniform vec2 uWinHalf;
vec2 toWindow(vec3 p) {
  if (uWinMode == 0) return p.xy / (1.0 + p.z);
  if (uWinMode == 1) return vec2(p.x, 1.0) / max(1e-6, p.y > 0.0 ? (1.0 + p.x * p.x) / max(1e-6, p.z + p.y) : p.z - p.y);
  float x = p.x / sqrt(1.0 + p.y * p.y), a = abs(x);
  return vec2(sign(x) * log(a + sqrt(a * a + 1.0)), atan(p.y));
}
vec2 onWindow(vec3 p) { return 0.5 * ((toWindow(p) - uWinCenter) / uWinHalf + 1.0); }`;
const SLIDE_WINDOW_VS = slideVS(WINDOW_CHARTS_GLSL, 'onWindow');
export const SLIDE_WINDOW_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform sampler2D uOwn;
uniform vec2 uWinSize;                   // (its picture's, in texels)
uniform mat3 uToWin;                     // (from the frame of the piece before into the window's)
out vec4 o;` + HYP_MINKOWSKI_GLSL + pieceWasGLSL(true) + SLIDE_MAP_GLSL + HERE_GLSL + WINDOW_CHARTS_GLSL + buildSampleCrispGLSL({ fnName: 'ownInk', resType: 'vec2' }) + `
vec3 fromWindow(vec2 w) {
  if (uWinMode == 0) return fromDisc(w);
  if (uWinMode == 1) { float v = max(1e-4, w.y), r = dot(vec2(w.x, v), vec2(w.x, v)); return vec3(w.x, 0.5 * (r - 1.0), 0.5 * (r + 1.0)) / v; }
  return vec3(sinh(w.x), sin(w.y), cosh(w.x)) / max(1e-3, cos(w.y));
}
void main() {
  vec2 w = uWinCenter + (gl_FragCoord.xy / uWinSize * 2.0 - 1.0) * uWinHalf;
  // (in the corners of a wide window there is no plane: nothing of them is ever shown)
  if (uWinMode == 0 && dot(w, w) > 1.02) discard;` + FROM_GLSL('fromWindow(w)') + `
  if (isBeside(p)) discard;
  vec2 was = toWindow(onSheetOfOne(uToWin * q));
  vec2 uv = 0.5 * ((was - uWinCenter) / uWinHalf + 1.0), rim = 1.5 / uWinSize;
  o = all(greaterThan(uv, rim)) && all(lessThan(uv, 1.0 - rim)) ? ownInk(uOwn, uv, uWinSize, ${OVER_CRISP}) : inkWas(q);
}`;

/** Its programs by their names (fluid-gl-compile.js). */
export const SLIDE_PROGRAMS = {
  over: [SLIDE_VS, SLIDE_FS, { wall: true, into: 'dye vel' }],
  window: [SLIDE_WINDOW_VS, SLIDE_WINDOW_FS, { wall: true, into: 'dye' }],
};
