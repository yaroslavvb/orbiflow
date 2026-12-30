// clocks-fold-gl.js — the Clocks and the Scrolls of a hyperbolic surface, worked out at every pixel.
//
// His notes of Sat 19 Dec 2026. 13:05, *238 on the band, on the laptop: "rotating. I see significant skips when I'm
// rotating in the band view". 14:42, 3333 there, on the iPad: "scrolling in the band mode is extremely slow".
//
// The copies of a hyperbolic pattern crowd without end towards the rim, and on the band towards two rims as long as the
// picture. Until then they were walked from the one under the middle, the first 2400 of them, laid out and sent to the card as
// triangles at every frame that moved, and the mirrors with them as 130 000 stretches of line. Here nothing is walked, as on
// the flat charts' ball (clocks-ball-gl.js). A pixel is a point of the plane. It is folded home into the piece, over the wall it is
// farthest beyond, until it lies within (domain-gl.js draws the Voronoi so); the walls it went over say which kind of copy it was
// in; and there it reads the one scroll of the piece, baked once in its own frame, and how far it lies from the piece's mirrors.
//
// What is drawn of a copy goes by its size on the screen as the other two painters have it (clocks.js: clockBody, clockEdge; the
// dots of clocks-layout.js), taken at the scroll's own place, so that a copy is one size all over. The same painter draws the picture
// that stands (createFoldStage, a canvas of its own) and the one that moves (drawFold, into the pane's shutter): one picture.
//
// A radial view (radial-chart.js) has two scales at a place, one along the radius and one across it, and a far copy is pressed in it to a
// thin one. The size that a scroll goes by is the lesser there, for what is told apart is told apart across it: from CLOCK_WHOLE px on it
// stands whole, pressed as the view has it, and below it goes over into a dot, pressed the same way. He put that view into the short list
// himself (Sun 20 Dec 2026, 11:24: "I think the log radial disk should replace the client disk"), and until Sun 27 Dec the Clocks and the
// Scrolls had none of the four: taking one of them threw him back into Poincaré's disc.

import { apply3, invIso, mul3 } from './tc-group.js';
import { tcLocate } from './tc-kernel.js';
import { CLOCK_DOT, CLOCK_WHOLE, CLOCK_EDGE, CLOCK_EDGED, clockRimColor, clockRimRing, outFrom, roomAt } from './clocks.js';
import { BAKE_HALF, KIND_WIDE, SCROLL_LAID_GLSL, bakeStep, edgeAt, fillScrollTextures, inksOf, packKinds, tellFronts } from './clocks-ball-gl.js';
import { bandPoint, radialSeen, unproject } from './chart.js';
import { SCREEN_TO_Q_GLSL, DOMAIN_MAX_FOLD_STEPS } from './domain-gl-shaders.js';
import { RADIAL_GLSL, RADIAL_PIXEL_GLSL, bindRadialUniform, goesByLine, radialPlaceAt, radialR } from './radial-chart.js';
import { isStripGeom, stripOfPx, stripPoint } from './strip-chart.js';
import { holeRadius, isRingGeom, ringOfPx } from './ring-chart.js';
import { kindOn, wayOn } from './ring-copies.js';
import { packDomainWalls } from './domain-bake.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL } from './hyp-deep-zoom.js';
import { WALL_UBO_GLSL, worstWallGLSL } from './fluid-shaders-common.js';
import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { GLSL_HEAD, QUAD_VS, SHUTTER_LIGHT_GLSL, bindTex2D, createGlBuffer, setTexParams, sizeCanvas } from './gl-utils.js';
import { askBack, noteUse, openContext } from './rooms.js';
import { onSmallPicture, painterAhead, programsAhead } from './programs-ahead.js';
import { loop } from './loop.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
import { crowdedAt, markMost, mirrorInk4, mirrorPen } from './marks.js';
import { mdot, tx } from './hyp.js';
import { isGeoStale } from './tree.js';
import { createGpuFenceTracker, fenceMetrics } from './gpu-monitor.js';
import { handOn } from './play-swipe.js';

/** The least size drawn, css px of reach, and the size from which a dot is at its full strength (clocks-walk.js, clocks-layout.js). */
export const FOLD_LEAST = 0.5, FOLD_DOT_FULL = 1.7;
/** How many places the merged ring of the disc's rim is told at (clocks.js, clockRimRing). */
const RING_STOPS = 12;

export const FOLD_FS = `${GLSL_HEAD}${WALL_UBO_GLSL}${DEEP_H_UNIFORMS_GLSL}${DEEP_H_FUNCS_GLSL}
uniform int uChart;              // 0: the disc, 1: the half-plane, 2: Klein's, 4: the band, 5: a radial view (which: uRadial)
uniform vec4 uUhp;               // (the rim's height, the unit's px, and the half-plane's turn)
uniform vec2 uCenter, uSize, uInvPxScale;      // css px, y down; the picture's size; css px to one of the target's
uniform float uRpx, uDpr;
uniform highp sampler2D uSeeds;  // the picture in cells, uSeedN of them: the way into the piece from the middle of each, and the kind of copy there (seedsOf)
uniform ivec2 uSeedN;
uniform int uWallCount, uN;
uniform float uInradiusCosh;
uniform highp usampler2D uTimes;  // the kind that a kind becomes over a wall (the assignment's table)
uniform vec3 uSizeBy;            // what the chart's scale at a place goes by, as a vector of the picture's frame (sizeVector)
uniform vec3 uAt, uAlong, uAcross;             // the scroll's place in the piece, and its two directions
uniform float uReach, uGrow;     // its reach; and how much larger than a pixel's own the scale at its scroll's place may be
uniform vec4 uGround;            // the ground, and 1 where it is laid under the picture; 0 where what is there is to be seen between
uniform float uFaint;            // how strong a scroll's own ink is laid on the ground where it is empty (clocks.js, CLOCK_FAINT)
uniform vec3 uTint;              // the ink of the outlines
uniform float uLineA;            // the outline's strength
uniform vec2 uBack;              // the exposure's beginning and end, in steps back from now
uniform vec4 uMirror;            // the mirrors' ink and its strength; 0 where the pane draws them, or nobody
uniform vec3 uMirrorLaw;         // half their width, css px; how near two of them stand where they are gone (marks.js, crowdedAt); and half of how wide one is at the most on the surface, the plane's unit (lineRoom)
uniform vec2 uAllLines;          // a unit of so few px and less has mirrors too close to be told apart; and how much of the plane they cover there
uniform float uLinesApart;       // a radial view: how far apart the mirrors stand where they do so the most, in the plane's unit; 0 elsewhere (linesOut)
uniform highp sampler2D uTips;   // where a mirror runs to a cusp, two to a wall: the ideal point, and 1
uniform vec3 uRingInk;
uniform vec2 uRing[${RING_STOPS}];             // the merged rim: a radius and how much of it there is
uniform int uRingN;
out vec4 o;
${SHUTTER_LIGHT_GLSL}${SCROLL_LAID_GLSL}${SCREEN_TO_Q_GLSL}${RADIAL_GLSL}${RADIAL_PIXEL_GLSL}
${worstWallGLSL('worstWall', 'uWallCount')}
float form(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }
/** css px to the plane's unit where the vector of the scale (uSizeBy, folded with the pixel) has this product with the place. */
float unitBy(float s) {
  if (uChart == 4) return uUhp.y * inversesqrt(1.0 + s * s);
  if (uChart == 1) return uUhp.y / max(1e-9, -s);
  if (uChart == 5) { vec2 both = radialPlace(s).xy; return uRpx * min(both.x, both.y); }
  float z = max(1.0, -s);
  return uChart == 2 ? uRpx / (z * sqrt(z)) : uRpx / (1.0 + z);
}
/** How far apart two places stand on the screen, css px: their products with that vector, and the cosine of the way between them less 1. */
float apart(float s, float t, float h) {
  if (uChart != 2) return sqrt(2.0 * h * unitBy(s) * unitBy(t));
  float a = 1.0 / max(1.0, -s), b = 1.0 / max(1.0, -t);
  return uRpx * sqrt(max(0.0, 2.0 * h * a * b - (a - b) * (a - b)));
}
/**
 * How much of a pixel the dot in the scroll's place covers, where the scroll has this size: half its reach across at least, and round.
 * In a view of two scales it is pressed as the scroll is: d has how far the pixel stands from the place along the first of its ways
 * (radialPlace: the radius, or straight off the strip's line) and across it, each against half the reach as that way has it.
 */
float dotOn(float s, float t, float h, float size) {
  if (uChart != 5) return clamp(0.5 + ((size > 1.2 ? 0.5 * size : 0.6) - apart(s, t, h)) * uDpr, 0.0, 1.0);
  vec4 a = radialPlace(s), b = radialPlace(t);
  float lean = sinh(0.5 * (a.w - b.w));
  vec2 half_ = max(vec2(0.6), 0.5 * uReach * uRpx * b.xy), d = uRpx * vec2(a.z - b.z, sqrt(max(0.0, 2.0 * a.y * b.y * (h - 2.0 * lean * lean)))) / half_;
  float n = length(d), by = length(d / half_);
  return clamp(0.5 + (by > 1e-6 ? (1.0 - n) * n / by : half_.y) * uDpr, 0.0, 1.0);
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float beyond = uChart == 1 ? pos.y - uUhp.x : uChart == 4 ? abs(uSize.y > uSize.x ? pos.x - uCenter.x : pos.y - uCenter.y) - 1.57079632679 * uUhp.y : length(pos - uCenter) - uRpx;
  if (isRing()) beyond = max(beyond, uRadial.w * uRpx - length(pos - uCenter));      // (it has a hole)
  vec4 c = vec4(uGround.rgb, 1.0) * uGround.a;
  if (uRingN > 0) {
    float r = beyond + uRpx, w = 0.0;
    for (int i = 0; i + 1 < uRingN; i++) if (r >= uRing[i].x) w = mix(uRing[i].y, uRing[i + 1].y, clamp((r - uRing[i].x) / max(1e-4, uRing[i + 1].x - uRing[i].x), 0.0, 1.0));
    lay(c, uRingInk, w * clamp(0.5 - (beyond - 1.0) * uDpr, 0.0, 1.0));
  }
  // (a radial view ends at its rim where the plane goes on, and cuts what lies there: how much of the pixel is inside)
  float inside = uChart == 5 ? clamp(0.5 - beyond * uDpr, 0.0, 1.0) : beyond > 0.0 ? 0.0 : 1.0;
  vec4 outside = c;
  if (inside <= 0.0) { o = c; return; }
  ivec2 cell = ivec2(clamp(pos / uSize, vec2(0.0), vec2(0.999)) * vec2(uSeedN));
  vec3 qPic, vx, vy;
  // (a pixel of the geodesic strip, and of a tube's ring, is told from the place of its line under the cell's middle, where its way home starts: seedsOf. The ring is turned till that place stands at its top: up, the way out to it, is upright then)
  vec2 from = uCenter, mid = (vec2(cell) + 0.5) * uSize / vec2(uSeedN), up = vec2(0.0, 1.0);
  if (isStrip()) from = uRadial.w > 0.5 ? vec2(from.x, mid.y) : vec2(mid.x, from.y);
  vec2 k = vec2(pos.x - from.x, from.y - pos.y) / uRpx, way = vec2(mid.x - uCenter.x, uCenter.y - mid.y);
  if (isRing() && dot(way, way) > 1e-6) { up = normalize(way); k = vec2(k.x * up.y - k.y * up.x, dot(k, up)); }
  if (uChart == 5) radialPixel(k, uRpx, qPic, vx, vy);
  else screenToQPicWithDeriv(pos, uChart, uUhp, uCenter, uRpx, qPic, vx, vy);
  if (isRing()) { vec3 right = vx; vx = up.y * vx - up.x * vy; vy = up.x * right + up.y * vy; }
  // (a pixel by the rim, whose copy is too small to draw, is not folded: it is the ground, or nothing but mirrors)
  float mine = form(qPic, uSizeBy), unit = unitBy(mine);
  // (toward the rim of the disc the mirrors crowd in its last few px, and are the gray of one line there. A radial view has a tenth of its
  // radius for that, a pale ring 40 px wide on his laptop: its mirrors go out where they crowd, as they do up a cusp)
  float gone = uMirrorLaw.y, linesOut = uLinesApart > 0.0 ? clamp((uLinesApart * unit / gone - 1.0) / 2.2, 0.0, 1.0) : 1.0;
  if (uReach * uGrow * unit < ${FOLD_LEAST.toFixed(2)} && (uMirror.a <= 0.0 || unit <= uAllLines.x || linesOut <= 0.0)) { lay(c, uMirror.rgb, uMirror.a * linesOut * uAllLines.y); o = inside < 1.0 ? mix(outside, c, inside) : c; return; }
  vec4 m0 = texelFetch(uSeeds, ivec2(3 * cell.x, cell.y), 0);
  mat3 M = mat3(m0.xyz, texelFetch(uSeeds, ivec2(3 * cell.x + 1, cell.y), 0).xyz, texelFetch(uSeeds, ivec2(3 * cell.x + 2, cell.y), 0).xyz);
  vec3 q = M * qPic, by = M * uSizeBy;
  q.z = sqrt(1.0 + dot(q.xy, q.xy));
  // how far the place goes for one pixel of the target: as far every way in the charts that keep angles, and in Klein's disc and a
  // radial view as these two say, to the right and down
  bool pressed = uChart == 2 || uChart == 5;
  float px = 1.0 / (unit * uDpr);
  if (pressed) { vx = (M * vx) * uInvPxScale.x; vy = (M * vy) * uInvPxScale.y; }
  int kind = int(m0.w + 0.5);
  bool home = false;
  for (int step = 0; step < ${DOMAIN_MAX_FOLD_STEPS}; step++) {
    int best = q.z <= uInradiusCosh ? -1 : worstWall(q);
    if (best < 0) { home = true; break; }
    vec4 g0 = uWallInv0[best];
    mat3 g = mat3(g0.xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
    q.xy = (g * q).xy; q.z = sqrt(1.0 + dot(q.xy, q.xy));
    by = g * by;
    if (pressed) { vx = g * vx; vy = g * vy; }
    if (uN > 1) kind = int(texelFetch(uTimes, ivec2(int(g0.w + 0.5), kind), 0).r);
  }
  // how large this copy's scroll is drawn: by the chart's scale at the scroll's own place
  float its = form(uAt, by), size = uReach * unitBy(its);
  if (home && size > ${FOLD_LEAST.toFixed(2)}) {
    // the place as the scroll's own frame has it, straight out from its middle, and how far a pixel goes there
    float A = form(q, uAlong), B = form(q, uAcross), s2 = A * A + B * B, s = sqrt(s2);
    float f = s > 1e-3 ? asinh(s) / s : 1.0 - s2 / 6.0;
    vec2 e = s > 1e-9 ? vec2(A, -B) / s : vec2(1.0, 0.0), p = (f * s / uReach) * e;
    // (outward by all of a pixel, and round the middle by as much less as the circles there are longer than a flat plane's)
    vec2 ux = (px / uReach) * e, uy = (f * px / uReach) * vec2(-e.y, e.x);
    if (pressed) {
      float bend = s > 3e-2 ? (inversesqrt(1.0 + s2) - f) / s2 : -1.0 / 3.0 + 0.3 * s2;
      vec2 dA = vec2(form(vx, uAlong), form(vy, uAlong)), dB = vec2(form(vx, uAcross), form(vy, uAcross)), df = bend * (A * dA + B * dB);
      ux = vec2(f * dA.x + A * df.x, -(f * dB.x + B * df.x)) / uReach; uy = vec2(f * dA.y + A * df.y, -(f * dB.y + B * df.y)) / uReach;
    }
    float body = clamp((size - ${CLOCK_DOT.toFixed(2)}) / ${(CLOCK_WHOLE - CLOCK_DOT).toFixed(2)}, 0.0, 1.0);
    layScroll(c, uGround.rgb, uFaint, vec4(uTint, uLineA), p, ux, uy, kind, body, clamp((size - ${CLOCK_EDGE.toFixed(2)}) / ${(CLOCK_EDGED - CLOCK_EDGE).toFixed(2)}, 0.0, 1.0), uDpr, uBack);
    if (body < 1.0) {
      // (a round dot in the scroll's place, half its reach across at least; what is left of it as the scroll comes)
      float there = dotOn(mine, its, s2 / (1.0 + sqrt(1.0 + s2)), size) * (1.0 - body) * min(1.0, (size - ${FOLD_LEAST.toFixed(2)}) / ${(FOLD_DOT_FULL - FOLD_LEAST).toFixed(2)});
      // (in the ink of both its parts, by how much there is of each: clocks.js, clockMeanInk)
      float part = texelFetch(uKind, ivec2(4, kind), 0).z, much = mix(uFaint, 1.0, part);
      if (there > 0.0) lay(c, mix(texelFetch(uKind, ivec2(5, kind), 0).rgb, texelFetch(uKind, ivec2(0, kind), 0).rgb, part / much), there * much);
    }
  }
  if (uMirror.a > 0.0) {
    // (of: how large a copy is here, in a radial view the mean of what it is along the radius and across it, as the marks have it: marks.js, screenScaleAt. Not asked where a line has no end to its room, on a surface that is all funnel)
    bool isHeld = uMirrorLaw.z < 1e5;
    float of = unit; if (isHeld && uChart == 5) { vec2 both = radialPlace(mine).xy; of = uRpx * sqrt(both.x * both.y); }
    float line = home ? 0.0 : uAllLines.y, half_ = (isHeld ? min(uMirrorLaw.x, uMirrorLaw.z * of) : uMirrorLaw.x) * uDpr;
    // (the mirrors: a line where the nearest is within half its width, and that is no more than so much of a copy. All of them are one ink laid once, as the canvas strokes
    // them. A place the folding did not get home has the mean of them)
    for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
      if (i >= uWallCount || line >= 1.0 || !home) break;
      if (!(uWallInv1[i].w > 0.0)) continue;
      vec3 w = uWallW[i].xyz - vec3(0.0, 0.0, 1.0);
      float gap = -form(q, w), wide = pressed ? length(vec2(form(vx, w), form(vy, w))) : px * sqrt(2.0 * w.z + gap * gap), off = gap / max(1e-12, wide), here = clamp(min(0.5, half_ - off) + min(0.5, half_ + off), 0.0, 1.0);
      if (here <= line) continue;
      // (towards a cusp the lines crowd, and go out where they stand from three px to one apart, if there is the room for it on
      // the screen: disc-paint-2d.js, paintCrownMirrors)
      float left = 1.0;
      for (int j = 0; j < 2; j++) {
        vec4 tip = texelFetch(uTips, ivec2(j, i), 0);
        // (how large the cusp's own disc is there, half of what it takes of the radius: chart.js, projectIdeal)
        if (tip.w > 0.5) { float far = max(1e-9, abs(form(tip.xyz, by))), room = uChart == 5 ? 0.5 * uRpx * max(0.0, 1.0 - radialR(log(max(1.0, far)))) : (uChart == 1 || uChart == 4 ? uUhp.y : uRpx) / far; left = min(left, max(clamp((-0.5 * unit * form(q, tip.xyz) / gone - 1.0) / 2.2, 0.0, 1.0), clamp(2.0 - 0.35 * sqrt(12.8 * room / gone), 0.0, 1.0))); }
      }
      line = max(line, here * left);
    }
    lay(c, uMirror.rgb, uMirror.a * linesOut * line);
  }
  o = inside < 1.0 ? mix(outside, c, inside) : c;
}`;

// ---------------------------------------------------------------------------------------------------------------
/** Whether a piece with these walls can be folded in a picture with the chart geometry `G` (chart.js): a chart that is told below, and no deep camera, whose places a card's numbers cannot tell apart. */
export const canFoldPiece = ({ kind, walls }, G) => !!(kind === 'H' && walls && walls.length && walls.length <= MAX_FLUID_WALLS && G && !G.deep
  && (G.chartId === DISC_ID || G.chartId === UHP_ID || G.chartId === KLEIN_ID || G.chartId === BAND_ID || G.chartId === RADIAL_ID));
/** … and the scrolls of this set (clocks.js, buildClocks) with it; a kind of copy is a byte in the table, and the most there can be are 192 (tc-kernel.js, CLOCK_MAX_INDEX). */
export const canFold = (set, G) => !!(set && set.r > 0 && set.N < 256 && canFoldPiece(set, G));

/** What the scale of a chart goes by, as a vector of the picture's model: its product with a place says how many px a unit has there (unitBy). */
export const sizeVector = (G) => (G.chartId === BAND_ID || goesByLine(G) ? [0, 1, 0] : G.chartId === UHP_ID ? [G.sinA, G.cosA, 1] : [0, 0, 1]);
/** css px to the plane's unit where that product is s. */
function unitBy(G, s) {
  if (G.chartId === BAND_ID) return G.S / Math.sqrt(1 + s * s);
  if (G.chartId === UHP_ID) return G.S / Math.max(1e-9, -s);
  if (G.chartId === RADIAL_ID) { const [first, across] = radialPlaceAt(G, s); return G.Rpx * Math.min(first, across); }
  const z = Math.max(1, -s);
  return G.chartId === KLEIN_ID ? G.Rpx / z ** 1.5 : G.Rpx / (1 + z);
}
/** How far, px, all of the numbers of the point p come to in the picture: a card's last digit there is so much of it. */
function reachOfNumbers(G, p) {
  if (G.chartId === KLEIN_ID) return G.Rpx;
  const s = mdot(p, sizeVector(G));
  if (G.chartId !== RADIAL_ID) return p[2] * unitBy(G, s);
  const [first, across] = radialPlaceAt(G, s);
  return p[2] * G.Rpx * Math.max(first, across);
}
/**
 * The way home from the middle of each cell of the picture, of some SEED_PX css px a side, so that a pixel has but the last steps of its own to
 * go: { nx, ny, at: for each cell three fours, the columns of the matrix that takes the picture's points into the piece, and with the first of
 * them the kind of copy there }. `T`: the picture into the piece's frame, unfolded.
 * The card's numbers have seven places, and what they lose in a far cell's matrix is as many pixels as the cell is far (cosh) and the
 * picture large: so a cell's way is taken from as far out as costs a fiftieth of a pixel, and a pixel goes the rest by itself.
 * The geodesic strip goes on along its line, and how far a point goes for a pixel is lost to those seven places ten units along it, which his wide frame shows at half its size: there the scrolls had a fringe of noise, and two units on they were a gray cloud. So there a
 * cell's way starts at the place of the line that is under its middle (underCell), and every cell is as near then as the one in the middle of the picture. And so on a tube's ring, which
 * has up to twenty-eight of them on either side: there not even the page has the digits for a cell's way home, and it is told from the place as many whole repeats nearer by, with what those do to its colors (ring-copies.js, kindOn).
 */
function seedsOf(set, G, T, W, H) {
  const nx = Math.min(32, Math.max(3, Math.round(W / SEED_PX))), ny = Math.min(32, Math.max(3, Math.round(H / SEED_PX))), at = new Float32Array(12 * nx * ny), o = [0, 0, 1], byLine = goesByLine(G), ring = isRingGeom(G) ? G : null, way = ring && set.N > 1 ? wayOn(set, invIso('H', T), ring.len) : 1;
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k += 12) {
    const x = ((i + 0.5) * W) / nx, y = ((j + 0.5) * H) / ny; if (ring && isBesideRing(ring, x, y, W / nx + H / ny)) continue;
    const along = byLine ? alongUnder(G, x, y) : 0, on = ring ? Math.round(along / ring.len) : 0, from = byLine ? mul3(T, tx(on ? along - on * ring.len : along)) : T, p = byLine ? underCell(G, x, y, along) : pointToward(G, x, y), far = Math.max(1.5, 1.3e5 / reachOfNumbers(G, p));
    if (p[2] > far) { const s = Math.sqrt((far * far - 1) / (p[2] * p[2] - 1)); o[0] = s * p[0]; o[1] = s * p[1]; o[2] = far; } else { o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; }
    const loc = tcLocate(set.tc, apply3(from, o)), M = mul3(loc.f, from);
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) at[k + 4 * c + r] = M[3 * r + c];
    at[k + 3] = kindOn(set, way * on, loc.vi);
  }
  return { nx, ny, at };
}
/** Is nothing of a tube's ring in a cell so large about the place (x, y)? */
const isBesideRing = (G, x, y, size) => { const far = Math.hypot(x - G.cx, y - G.cy); return far > G.Rpx + size || far < holeRadius(G) - size; };
const SEED_PX = 64;
/** How far along its line the place (x, y) of the geodesic strip lies, or of a tube's ring; and the point there, told from the place of that line that is `along` it. (Of the ring, in its hole or beside its rim, the last one there is that way.) */
const alongUnder = (G, x, y) => (isRingGeom(G) ? ringOfPx(G, x, y) : stripOfPx(G, x, y))[0];
function underCell(G, x, y, along) {
  if (isStripGeom(G)) { const [s, d] = stripOfPx(G, x, y); return stripPoint(s - along, d); }
  const [s, high] = ringOfPx(G, x, y), by = s - along, round = 2 * G.half;
  return bandPoint(by - round * Math.round(by / round), Math.max(-1.5707, Math.min(1.5707, high)));
}
/** The point of the plane under a place of the picture, or, of one that lies off it, a point inside towards it. */
function pointToward(G, x, y) {
  const u = unproject(G, x, y);
  if (u) return u.p;
  if (G.chartId === UHP_ID) return unproject(G, x, G.y0 - 0.02 * G.S).p;
  if (G.chartId === BAND_ID) return (G.upright ? unproject(G, G.cx + Math.sign(x - G.cx) * 1.5 * G.S, y) : unproject(G, x, G.cy + Math.sign(y - G.cy) * 1.5 * G.S)).p;
  // (the soft disc's hand ends long before its rim: radialSeen)
  const s = ((G.chartId === RADIAL_ID ? radialR(G.rk, G.ra, 0.98 * radialSeen(G)) : 0.98) * G.Rpx) / Math.hypot(x - G.cx, y - G.cy);
  return unproject(G, G.cx + s * (x - G.cx), G.cy + s * (y - G.cy)).p;
}

/**
 * What the painter is told of a set of scrolls (clocks.js, buildClocks), worked out once for it: its walls as the card has them,
 * each with its kind and what makes of it a mirror; the table of the kinds; and where its mirrors run to a cusp.
 */
export function foldOf(set) {
  if (set._fold) return set._fold;
  const { walls, N, mul } = set, at = walls.map((wl) => {
    const g = wl.g, flip = g[0] * (g[4] * g[8] - g[5] * g[7]) - g[1] * (g[3] * g[8] - g[5] * g[6]) + g[2] * (g[3] * g[7] - g[4] * g[6]) < 0;
    return { w: wl.w, gInv: wl.gInv, flip, colorSwap: wl.vi };
  });
  const { buf, wallCount, inradiusCosh } = packDomainWalls({ walls: at }), stride = 4 * MAX_FLUID_WALLS, times = new Uint8Array(N * N);
  for (let v = 0; v < N; v++) for (let w = 0; w < N; w++) times[v * N + w] = mul[v * N + w];
  // (two of its mirrors that meet at the plane's edge meet at a cusp; the ideal point is as long as the horocycle of length 1 has it)
  const mirror = at.map((_, i) => i < wallCount && buf[2 * stride + 4 * i + 3] > 0), tips = new Float32Array(8 * Math.max(1, wallCount));
  const normal = (i) => { const w = at[i].w, l = Math.sqrt(2 * (w[2] - 1)); return [w[0] / l, w[1] / l, (w[2] - 1) / l]; };
  for (let i = 0; i < wallCount; i++) for (let j = 0, put = 0; mirror[i] && j < wallCount && put < 2; j++) {
    if (j === i || !mirror[j]) continue;
    const a = normal(i), b = normal(j), ab = mdot(a, b);
    if (Math.abs(ab + 1) > 1e-5 && Math.abs(ab - 1) > 1e-5) continue;
    // (the null direction the two lines share: Minkowski's cross product of a and b, or, where that is nought, their difference)
    const X = [a[0] - Math.sign(ab) * b[0], a[1] - Math.sign(ab) * b[1], a[2] - Math.sign(ab) * b[2]], z = Math.abs(X[2]);
    if (!(z > 1e-9)) continue;
    const s = tipLength(X, a, b) / (X[2] < 0 ? -1 : 1);
    tips.set([X[0] * s, X[1] * s, X[2] * s, 1], 4 * (2 * i + put++));
  }
  // (a piece with mirrors for all its walls: they are not to be told apart where its inner circle is a pixel across)
  const inner = mirror.length && mirror.every(Boolean) ? Math.max(1e-6, innerRadius(set, tips)) : Infinity;
  return (set._fold = { buf, wallCount, inradiusCosh, times, tips, mirrors: mirror.some(Boolean), inner, linesApart: mirror.some(Boolean) ? 2 * mirrorRoom(set, at.filter((_, i) => mirror[i])) : 0 });
}
/** The most room that a place of the piece about its scroll has from the nearest of these walls, its mirrors. */
function mirrorRoom(set, mirrors) {
  let most = 0;
  const [a, b] = set.fr;
  for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
    const x = outFrom('H', set.q, [a, b], (i / 6) * set.room, (j / 6) * set.room);
    if (roomAt('H', set.p0, set.walls, x) >= 0) most = Math.max(most, roomAt('H', set.p0, mirrors, x));
  }
  return most;
}
/** The most room a place of the piece has from its nearest mirror; for ever where one runs to a cusp, whose lines go out. */
function innerRadius(set, tips) {
  for (let i = 3; i < tips.length; i += 4) if (tips[i] > 0) return Infinity;
  let most = 0;
  const [a, b] = set.fr;
  for (let i = -24; i <= 24; i++) for (let j = -24; j <= 24; j++) most = Math.max(most, roomAt('H', set.p0, set.walls, outFrom('H', set.q, [a, b], (i / 12) * set.room, (j / 12) * set.room)));
  return most;
}
/**
 * How long the ideal point X is to be, that a line to that cusp and the next of its lines stand -<P, X> / 2 apart at the place P (pattern.js,
 * spreadOf): X shared by the two lines of unit normals a and b, whose mirrors one after the other are the slide round the cusp.
 */
function tipLength(X, a, b) {
  // (a place on the first line, and where the two mirrors carry it: as far along the horocycle as the two slides are)
  const foot = Math.sqrt(1 + a[2] * a[2]), P = [(a[2] * a[0]) / foot, (a[2] * a[1]) / foot, foot], over = (p, n) => { const k = 2 * mdot(p, n); return [p[0] - k * n[0], p[1] - k * n[1], p[2] - k * n[2]]; };
  const Q = over(over(P, a), b), d = 2 * Math.sinh(0.5 * Math.acosh(Math.max(1, -mdot(P, Q)))), h = Math.abs(mdot(P, X));
  return h > 1e-12 ? d / h : 0;
}

const PROGRAM = [[QUAD_VS, FOLD_FS, { wall: true, label: 'clocks-fold-gl' }]];
/**
 * The painter of one of the page's WebGL2 contexts; null while its program is being made, false where that context cannot have it. It is
 * begun as it is first asked for, in the turns between pictures (programs-ahead.js); until it is there the scrolls are laid as they were
 * before. `told()` is called once it is there, and when the context is lost with it: what stood by it is to be drawn by the others.
 */
export const foldPainter = painterAhead({
  specs: PROGRAM, before: bakeStep, make: (gl, [P]) => createFoldPainter(gl, P),
  rehearse: [(painter, gl) => onSmallPicture(gl, (dst) => painter.draw(dst, 2, 2, BLANK, true))],
});
/** (P: the program, as programs-ahead.js hands it on. For the tests too, which run the shader's text by what it is told here: test/_fold-card.js) */
export function createFoldPainter(gl, P) {
  const tex = (min, mag) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); setTexParams(gl, gl.TEXTURE_2D, min, mag, gl.CLAMP_TO_EDGE); return t; };
  const vao = gl.createVertexArray(), walls = createGlBuffer(gl, gl.UNIFORM_BUFFER, 64 * MAX_FLUID_WALLS, gl.DYNAMIC_DRAW);
  const near = () => tex(gl.NEAREST, gl.NEAREST), scroll = tex(gl.LINEAR, gl.LINEAR), spine = tex(gl.LINEAR, gl.LINEAR), kinds = near(), times = near(), tips = near(), seeds = near();
  fillScrollTextures(gl, scroll, spine);
  gl.bindTexture(gl.TEXTURE_2D, null);
  let told = null, kBuf = null;
  const ring = new Float32Array(2 * RING_STOPS), sizes = new Map();
  /** A table of numbers into the texture `t`, w by h; made anew only where it has another size. */
  function table(t, w, h, data, how = gl.RGBA32F, form = gl.RGBA, type = gl.FLOAT) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, type === gl.FLOAT ? 4 : 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    bindTex2D(gl, t, 0);
    if (sizes.get(t) === w + h * 4096) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, form, type, data);
    else { gl.texImage2D(gl.TEXTURE_2D, 0, how, w, h, 0, form, type, data); sizes.set(t, w + h * 4096); }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }
  /** The set's walls, and the table of its kinds, on the card. */
  function tellSet(set) {
    const F = foldOf(set);
    if (told === set) return F;
    told = set;
    gl.bindBuffer(gl.UNIFORM_BUFFER, walls); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, F.buf); gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    table(times, set.N, set.N, F.times, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE);
    table(tips, 2, Math.max(1, F.wallCount), F.tips);
    return F;
  }
  /** One picture `pic` (foldPicture) into the target `dst`, w by h of its pixels. `backed`: with the ground under it; else for what is there to be seen between. */
  function draw(dst, w, h, pic, backed) {
    const { set, G, dark, cls, still, bg, expo, over } = pic, F = tellSet(set), u = P.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // (over a picture that is there already: the lines' ink is given as so much of it. The scrolls on their ground cover all of
    // it, and go the same way: then both are one pipeline to the driver, and the first draw of the one is the other's too)
    if (dst) { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.useProgram(P.prog); gl.bindVertexArray(vao); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, walls);
    kBuf = packKinds(cls, still, kBuf);
    const { nx, ny, at } = pic.seeds;
    table(seeds, 3 * nx, ny, at); table(kinds, KIND_WIDE, cls.length, kBuf);
    gl.uniform1i(u.uKind, 0); gl.uniform1i(u.uScroll, bindTex2D(gl, scroll, 1)); gl.uniform1i(u.uSpine, bindTex2D(gl, spine, 2)); gl.uniform1i(u.uTimes, bindTex2D(gl, times, 3));
    gl.uniform1i(u.uChart, G.chartId); gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA); gl.uniform2f(u.uCenter, G.cx, G.cy);
    gl.uniform2f(u.uSize, pic.W, pic.H); gl.uniform2f(u.uInvPxScale, pic.W / w, pic.H / h); gl.uniform1f(u.uRpx, G.Rpx); gl.uniform1f(u.uDpr, w / pic.W);
    if (u.uDeepAxis) gl.uniform4f(u.uDeepAxis, 0, 0, 0, 0);
    bindRadialUniform(gl, u, G);
    gl.uniform1i(u.uSeeds, bindTex2D(gl, seeds, 5)); gl.uniform2i(u.uSeedN, nx, ny);
    gl.uniform1i(u.uWallCount, F.wallCount); gl.uniform1f(u.uInradiusCosh, F.inradiusCosh);
    gl.uniform1i(u.uN, set.N); gl.uniform3fv(u.uSizeBy, sizeVector(G));
    gl.uniform3fv(u.uAt, set.q); gl.uniform3fv(u.uAlong, set.fr[0]); gl.uniform3fv(u.uAcross, set.fr[1]);
    gl.uniform1f(u.uReach, over ? 0 : set.r); gl.uniform1f(u.uGrow, Math.exp((G.chartId === KLEIN_ID ? 1.5 : isRingGeom(G) ? 1 + G.rn : 1) * set.r));
    gl.uniform4f(u.uGround, bg[0] / 255, bg[1] / 255, bg[2] / 255, backed ? 1 : 0); gl.uniform2f(u.uBack, tellFronts(gl, u, pic), 0);
    const { faint, tint: [red, green, blue, much] } = inksOf(dark);
    gl.uniform1f(u.uFaint, faint); gl.uniform3f(u.uTint, red, green, blue); gl.uniform1f(u.uLineA, much);
    const ink = pic.mirrors && F.mirrors ? mirrorInk4(dark, true) : null;
    gl.uniform4f(u.uMirror, ink ? ink[0] : 0, ink ? ink[1] : 0, ink ? ink[2] : 0, ink ? ink[3] : 0); const most = markMost(pic.W, pic.H), half = 0.5 * mirrorPen(true, most), isRadial = G.chartId === RADIAL_ID, crowds = isRadial && !goesByLine(G);      // (the strip has no rim that they could crowd to, and the one mirror of a tube is the ring's waist)
    // (a triangle's mirrors, so wide of the plane's own measure, leave the middle of it bare: as much as its inner circle, that much smaller, is of the whole one)
    const room = Math.min(1e6, pic.lineRoom || 1e6) / 2, bare = Math.max(0, 1 - Math.min(room, half / Math.max(1e-6, 0.55 / F.inner)) / F.inner);
    gl.uniform3f(u.uMirrorLaw, half, crowdedAt(most).lo, room);
    gl.uniform2f(u.uAllLines, isRadial ? 0 : 0.55 / F.inner, 1 - bare * bare); gl.uniform1f(u.uLinesApart, crowds ? F.linesApart : 0); gl.uniform1i(u.uTips, bindTex2D(gl, tips, 4));
    const stops = pic.ring ? pic.ring.stops : null, rgb = stops && clockRimColor(cls, dark, bg, set.cover, pic.ring.least), nRing = rgb ? Math.min(RING_STOPS, stops.length) : 0;
    for (let i = 0; i < nRing; i++) { ring[2 * i] = stops[i].r; ring[2 * i + 1] = stops[i].w; }
    gl.uniform1i(u.uRingN, nRing); gl.uniform2fv(u.uRing, ring);
    if (nRing) gl.uniform3f(u.uRingInk, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }
  return { draw };
}

/**
 * A picture for the painter, or null where it cannot be folded.
 *   set       the scrolls (clocks.js, buildClocks); G: the chart's geometry (disc.hypGeom()); T: the picture into the piece's frame
 *   W, H      its size, css px; dark, bg: the theme and the ground's three bytes; still: the Scrolls
 *   cls, expo what each kind of copy shows (kindsAt), and how far the fronts go in the exposure (clocks-exposure.js)
 *   closed    the surface has no open end: the far copies merge into a ring at a round rim
 *   mirrors   the mirrors' lines are this painter's to draw; lineRoom: and so wide at the most on the surface (marks.js, lineRoom)
 */
export function foldPicture({ set, G, T, W, H, dark, bg, still, cls, expo, closed, mirrors, lineRoom = Infinity, finer = 1 }) {
  if (!canFold(set, G) || !bg) return null;
  if (finer > 1) { G = { ...G, cx: G.cx / finer, cy: G.cy / finer, Rpx: G.Rpx / finer }; W /= finer; H /= finer; }
  const view = G.chartId === RADIAL_ID ? G : null, round = !!view || G.chartId === DISC_ID || G.chartId === KLEIN_ID;
  const ring = closed && round && set.cover > 0 ? clockRimRing({ cx: G.cx, cy: G.cy, Rpx: G.Rpx, klein: G.chartId === KLEIN_ID, view }, set.r, FOLD_LEAST, FOLD_DOT_FULL, W, H) : null;
  return { set, G, W, H, dark, bg, still, cls, expo, lineRoom, mirrors: !!mirrors, over: false, seeds: seedsOf(set, G, T, W, H), ring };
}
/** … and of its mirrors' lines alone, to lie over a print that draws its own copies (draw-view.js). */
export function foldLines({ set, G, T, W, H, dark, lineRoom }) {
  const pic = foldPicture({ set, G, T, W, H, dark, lineRoom, bg: NO_GROUND, still: true, cls: NO_KINDS, expo: null, closed: false, mirrors: true });
  if (pic) pic.over = true;
  return pic;
}
const NO_GROUND = [0, 0, 0], NO_KINDS = [{ back: false, part: 0, ink: [0, 0, 0], f0: 0, span: 0 }];
/** A picture two pixels wide, of a piece without walls: for a painter's first draw. */
const BLANK = {
  set: { walls: [], N: 1, mul: [0], q: [0, 0, 1], fr: [[1, 0, 0], [0, 1, 0]], r: 1, cover: 0 }, G: { chartId: DISC_ID, cx: 1, cy: 1, Rpx: 1, y0: 0, S: 1, cosA: 1, sinA: 0 },
  W: 2, H: 2, dark: false, bg: NO_GROUND, still: true, cls: NO_KINDS, expo: null, mirrors: false, over: false, seeds: { nx: 1, ny: 1, at: new Float32Array(12) }, ring: null,
};

/**
 * What the shader finds under the place (x, y) of the picture, css px, worked out here (for the tests): { home (the folding came to its end), kind, size
 * (the reach of that copy's scroll, css px; in a view of two scales the way that it is the shorter), at (the place in the scroll's own frame, its reach as 1), way
 * (how far that scroll's place stands from it, css px; `pressed`: along the first of its ways and across it, in a view of two scales), inside }; null off the plane.
 */
export function foldAt(pic, x, y) {
  const { set, G, seeds } = pic, F = foldOf(set), u = unproject(G, x, y);
  if (!u) return null;
  const part = (at, n) => Math.floor(Math.min(0.999, Math.max(0, at)) * n), i = part(x / pic.W, seeds.nx), j = part(y / pic.H, seeds.ny), cell = 12 * (seeds.nx * j + i), S = 4 * MAX_FLUID_WALLS;
  const p = goesByLine(G) ? underCell(G, x, y, alongUnder(G, ((i + 0.5) * pic.W) / seeds.nx, ((j + 0.5) * pic.H) / seeds.ny)) : u.p;
  const by3 = (at, i, v) => [0, 1, 2].map((r) => at[i + r] * v[0] + at[i + 4 + r] * v[1] + at[i + 8 + r] * v[2]), onto = (v, i) => [0, 1, 2].map((r) => F.buf[S + 4 * i + r] * v[0] + F.buf[2 * S + 4 * i + r] * v[1] + F.buf[3 * S + 4 * i + r] * v[2]);
  let q = by3(seeds.at, cell, p), by = by3(seeds.at, cell, sizeVector(G)), kind = seeds.at[cell + 3], home = false;
  q[2] = Math.sqrt(1 + q[0] * q[0] + q[1] * q[1]);
  for (let step = 0; step < DOMAIN_MAX_FOLD_STEPS && !home; step++) {
    let best = -1, least = q[2] * (1 - 1e-5);
    for (let i = 0; i < F.wallCount && q[2] > F.inradiusCosh; i++) { const zn = -mdot(q, F.buf.subarray(4 * i, 4 * i + 3)); if (zn < least) { least = zn; best = i; } }
    if (best < 0) { home = true; break; }
    const [a, b] = onto(q, best);
    q = [a, b, Math.sqrt(1 + a * a + b * b)]; by = onto(by, best); kind = F.times[kind * set.N + Math.round(F.buf[S + 4 * best + 3])];
  }
  const zOf = (s) => Math.max(1, -s), unit = (s) => unitBy(G, s);
  const its = mdot(set.q, by), mine = mdot(u.p, sizeVector(G)), A = mdot(q, set.fr[0]), B = mdot(q, set.fr[1]), sh = Math.hypot(A, B), f = sh > 1e-6 ? Math.asinh(sh) / sh : 1, at = [(f * A) / set.r, (-f * B) / set.r];
  const h = (sh * sh) / (1 + Math.sqrt(1 + sh * sh)), a = 1 / zOf(mine), b = 1 / zOf(its), pressed = G.chartId === RADIAL_ID ? pressedWay(G, mine, its, h) : null;
  const way = pressed ? Math.hypot(...pressed) : G.chartId === KLEIN_ID ? G.Rpx * Math.sqrt(Math.max(0, 2 * h * a * b - (a - b) ** 2)) : Math.sqrt(2 * h * unit(mine) * unit(its));
  return { home, kind, size: set.r * unit(its), at, way, pressed, inside: home && Math.hypot(...at) < BAKE_HALF && edgeAt(at[0], at[1]) < 0 };
}
/** In a view of two scales: how far apart two places stand along the first of its ways and across it, css px; mine and its: the products that its scales go by there, h: the cosh of the way between them less 1. */
function pressedWay(G, mine, its, h) {
  const a = radialPlaceAt(G, mine), b = radialPlaceAt(G, its), lean = 2 * Math.sinh(0.5 * (a[3] - b[3])) ** 2;
  return [G.Rpx * (a[2] - b[2]), G.Rpx * Math.sqrt(Math.max(0, 2 * a[1] * b[1] * (h - lean)))];
}

/** The picture `pic` (foldPicture) into the target `dst` of the context `gl`, on its ground (`backed`), or over what is there. false: that context cannot, or cannot yet. */
export function drawFold(gl, dst, w, h, pic, backed = !!pic && !pic.over) {
  const p = pic && foldPainter(gl);
  return !!p && p.draw(dst, w, h, pic, backed);
}

/**
 * The canvas that the picture stands on: `under`, the print's own; this one is laid right over it and shown only while it has the picture.
 *   draw(pic, dpr, show)   true if the picture was drawn there; `show` false: the canvas stays as it was, hidden or not, for canvas() to be read
 *   takes(deps)            whether the surface that is up is this painter's, here and in the pane's shutter: both have its program by now, and no
 *                          hand was down when they came to have it. `deps`: the view's own (createClocksView)
 *   hide(), isShown(), canvas(), getGpuMetrics()
 * The stage's own ground is seen between the scrolls, as on the canvas under it. `redraw()`: asks the page for its picture anew, once a
 * program is there that was not when it was asked for. `lines`: the canvas has the mirrors' lines alone (foldLines), over a drawing.
 * `isForPress()`: a press may be about to bring its print, under a picture that moves (page-copies.js).
 */
export function createFoldStage(under, redraw = null, lines = false, isForPress = () => false) {
  let cv = null, g = null, painter = null, shown = false, up = false, fence = null, frames = 0;
  // (the context too: in the print's first picture it stood 13 ms in the way, and up to 190. No first draw while the pattern
  // moves, unless this print may be the next: this canvas has the picture that stands, and the driver would have held those that move to build what they do not use)
  const made = programsAhead({
    context: open, specs: PROGRAM,
    furnish: ([P]) => [bakeStep, () => { painter = createFoldPainter(g, P); }, () => { if (!loop.isActive() || isForPress()) painter.draw(null, 2, 2, BLANK, false); }],
  });
  const here = () => { noteUse(g); return made.ask(redraw) && painter; };
  /** Both are let go of (rooms.js): the next picture opens others. */
  function letGo() { cv.remove(); cv = g = painter = fence = null; shown = up = false; made.forget(); }
  function open() {
    if (g) return askBack(g);
    if (typeof document === 'undefined' || !under || !under.parentElement) return null;
    cv = document.createElement('canvas');
    cv.className = lines ? 'clocks clocks-lines' : 'clocks clocks-fold'; cv.setAttribute('aria-hidden', 'true'); cv.hidden = true;
    // (a canvas has the size of the print's own before it has a context: from then on another size is a question to the card, and the first picture here stood for it, behind the first draws. Of a print that nobody has pressed yet it stays small)
    if (!under.hidden) { cv.width = under.width; cv.height = under.height; }
    // (kept between pictures: the page's probe of what is shown looks when it has time. An iPad takes the contexts of a page that was put away: when it has this one again, the picture is this painter's again)
    g = openContext(cv, lines ? 'draw mirrors' : 'clocks fold', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true }, {
      isUsed: () => shown, letGo, again: redraw,
      lost() { shown = false; cv.hidden = true; fence.onContextLost(); made.forget(); },
      back() { fence.reinit(g); made.forget(); },
    });
    if (!g) return null;
    // (the lines lie over the print's other canvases, whichever of them comes first: over Draw's own stands the chip's picture of it)
    let last = under;
    while (lines && last.nextElementSibling?.classList.contains('clocks')) last = last.nextElementSibling;
    under.parentElement.insertBefore(cv, last.nextSibling);
    fence = createGpuFenceTracker(g);
    return g;
  }
  return {
    draw(pic, dpr, show = true) {
      const at = pic && here();
      if (!at) return false;
      const w = Math.round(pic.W * dpr), h = Math.round(pic.H * dpr);
      if (!(w > 2 && h > 2)) return false;
      fence.poll(); sizeCanvas(cv, w, h);
      at.draw(null, w, h, pic, false);
      fence.push(); frames++;
      if (show && !shown) { cv.hidden = false; shown = true; }
      return true;
    },
    takes(deps) {
      const m = deps.getModel(), disc = deps.getDisc();
      if (!m || m.kind !== 'H' || !disc || typeof disc.hypGeom !== 'function' || isGeoStale(m) || !canFoldPiece(deps.getBase() || NO_PIECE, disc.hypGeom())) return (up = false);
      // (each of the two contexts makes a program of its own, both begun at once)
      const both = this.prepare(disc);
      // (the older painter is not left while a hand is down, or its swipe plays out: the two differ by the rim, and in a hand's motion nothing changes but by it)
      return (up = both && (up || !handOn(disc)));
    },
    /** Whether both programs are there. The first to ask has them made, be it before the print that draws with them is chosen. */
    prepare(disc) {
      const mine = here(), pane = disc.getChainGL?.()?.peekGL?.();
      return !!pane && !!foldPainter(pane, redraw) && !!mine;
    },
    /** Whether the card made both on an earlier visit. */
    isMet: () => made.isMet() && foldPainter.isMet(),
    hide() { if (cv && shown) { cv.hidden = true; shown = false; } },
    isShown: () => shown,
    canvas: () => cv,
    getGpuMetrics() {
      if (!shown) return null;
      const m = fenceMetrics('clocks-fold-gl', fence, frames);
      m.fboPasses = m.drawCalls = 1; m.renderW = cv.width; m.renderH = cv.height;
      return m;
    },
  };
}
const NO_PIECE = { kind: '', walls: null };
