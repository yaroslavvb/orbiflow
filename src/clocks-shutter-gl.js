// clocks-shutter-gl.js — the Clocks through a shutter on the sphere (clocks-view.js draws the picture).
//
// The pane blurs a picture drawn in two dimensions as the hyperbolic plane or the flat plane moves (disc.js,
// chain-gl.js), and the Clocks go through that with the marks. It has no such blur for the sphere, whose own prints
// are drawn another way. So here is one for the Clocks alone, for the three ways a sphere's picture moves:
//   the globe turning           a place of the picture is a point of the sphere; where that point's pattern stood
//   the stereographic chart     a little earlier and a little later is the same point turned back and on, and the
//      turning                  picture there is what the eye had at this place then
//   Peirce's square sliding     the whole picture slides: the same picture a little to either side
// The picture is taken at the frame's own moment and averaged over the way the picture came since the frame before:
// from where each place's pattern stood then to where it stands now, and nothing ahead of that (the page has not
// been there). The average is of light, not of the stored values: a bright scroll smeared over dark ground keeps
// its light, as a thing that moves before the eye does. (Until Sat 12 Dec 2026 the window lay half before the
// frame's moment and half after it, and the stored values were averaged as they stood: at Play x16 the scrolls
// lost a quarter of their light, tools/perf/motion-naturalness.mjs, view clocks16.) A part of the turn during
// which a place's point was on the far side of the globe has no picture, and is left out of the average.
//
// A fast frame's exposure has a soft end (exposure.js): it goes on behind the step for `soft` of a step more, and
// its light rises over that length at the near end and falls over it at the far one (the even step averaged once
// more over that part of itself; a tent of two steps at 1). The moments then stand over the whole length, each
// weighed by the light the exposure has there. An even step turns a thin hand into a flat ribbon with two hard
// ends, and the ends are what an eye at rest sees of a picture too fast to follow (ghost-model.js).
//
// The ball turned on one of its sheets (Peirce's square, Lee's triangle, Mercator's strip) is the fourth way, with a program of its own (SHEET_FRAG).
// Until Sat 26 Dec 2026 it had no exposure: where a point of the ball goes on a sheet is an elliptic integral, and this pass did not have it. Two
// fingers that turned *532 there left every scroll and every line as sharp as at rest.

import { warmClockMesh } from './clocks-mesh-gl.js';
import { createGpuFenceTracker, fenceMetrics } from './gpu-monitor.js';
import { GLSL_HEAD, QUAD_VS, SHUTTER_LIGHT_GLSL, SRGB_GLSL, setTexParams, attachTex2D, clearTarget, sizeCanvas } from './gl-utils.js';
import { markMost, mirrorPen } from './marks.js';
import { askBack, noteUse, openContext } from './rooms.js';
import { onSmallPicture, programsAhead } from './programs-ahead.js';
import { RING_BAND_HALF, SOFT_SPAN_PX, ringOuterRadius, softEnd } from './exposure.js';
import { cornerFrom } from './chart-common.js';
import { PEIRCE_GLSL, SHEET_GLSL, SHEET_FROM_GLSL, isSheetChart } from './sphere-chart.js';

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = vec2(0.5 * (aPos.x + 1.0), 0.5 * (1.0 - aPos.y)); gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;      // the picture, css pixels
uniform vec3 uGeom;      // the chart's middle, and its scale (the globe's radius; the stereographic chart's unit; ring's outer radius)
uniform int uMode;       // 0 the globe, 1 the stereographic chart, 2 a slide, 3 projective disc, 4 equal-area disc, 5 conformal ring
uniform vec3 uAxis;      // the turn's axis
uniform float uAngle;    // the turn over this pass's whole exposure (radians): the step and its soft end, or one short exposure
uniform vec2 uSlide;     // the slide over that time (css pixels)
uniform float uGrown;    // the logarithm of what a zoom made the picture larger by over that time, about the chart's middle
uniform float uGrownAll; // the same over the whole exposure, in the pass of a short one too
uniform float uPast;     // how far the ink of what was drawn stands over the edge of a round chart, css pixels
uniform sampler2D uSharp; // the picture itself, for the pass that collects a zoom's short exposures
uniform float uTaps;
uniform int uPass;       // 0 direct, 1 short exposure, 2 collect the short exposures
uniform vec2 uPixels;    // native backing pixels
uniform float uSoft;     // the exposure's soft end, in steps (0: the even step); a short exposure has none
uniform float uLit;      // 1: the picture that is read is kept as light, 0: as the screen has it (WebGL1)
uniform float uLift;     // the marks' layer: what shows through it is taken to this power (copyLift)
uniform vec4 uUsed;      // how much of the marks' texture they take up, across and down, and the middle of the last of its points that they do
varying vec2 vUv;
// the exposure's light at u steps back from the frame's own moment: it rises over uSoft, holds to 1, falls to 1 + uSoft
float shutW(float u) { return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0; }
vec3 turned(vec3 p, float a) { float c = cos(a), s = sin(a); return p * c + cross(uAxis, p) * s + uAxis * dot(uAxis, p) * (1.0 - c); }
// (light for the average, and back: exact inverse cubic pair from gl-utils.js so dark ground and tones round-trip to the last bit across 1-pass and 2-pass turns; n-1212-194952)
${SHUTTER_LIGHT_GLSL}
// (kept as light, what the card reads between four of its pixels is the mean of their light. Until Thu 24 Dec 2026 it was the mean of what
// the screen has: half a thin line's edge is stored as half and is a fifth of its light, so a drawing on the stereographic chart had 7 %
// less light as a hand turned it than at rest, on Lambert's 3, on Lee's and Peirce's 2, and all of it back as the hand let go)
${SRGB_GLSL}
vec4 light(vec4 c) { return uLit > 0.5 ? c : vec4(lightIn(c.rgb), c.a); }
vec4 stored(vec4 c) { return uLit < 0.5 ? vec4(clamp(lightOut(c.rgb), 0.0, 1.0), c.a) : uPass == 1 ? c : vec4(linToSrgb(c.rgb), c.a); }
// the ball's point at a place of its chart (g: from the middle, up, in the chart's scale), and the place of such a point, css pixels
vec3 lifted(vec2 g, float g2) { return uMode == 0 ? vec3(g, sqrt(max(0.0, 1.0 - g2))) : uMode == 4 ? vec3(2.0 * sqrt(max(0.0, 1.0 - g2)) * g, 1.0 - 2.0 * g2) : vec3(2.0 * g, 1.0 - g2) / (1.0 + g2); }
vec2 laid(vec3 w) { return uGeom.xy + uGeom.z * vec2(w.x, -w.y) / (uMode == 0 ? 1.0 : uMode == 4 ? sqrt(max(1e-4, 2.0 * (1.0 + w.z))) : max(0.02, 1.0 + w.z)); }
// Does this place collect the short exposures? They are kept at half the screen's points, and a zoom leaves the place under the hand where it is:
// where a place goes no farther than a few pixels, it takes its moments of the picture itself.
bool gathers;
vec4 read(vec2 uv) { return light(uPass == 2 && !gathers ? texture2D(uSharp, uv) : texture2D(uTex, uv)); }
void gather(float way) { gathers = uPass == 2 && (uGrown == 0.0 || way > 6.0); }
// Past the edge of a round chart there is ink where a line ends by the edge: its round end. A line is laid up to its last point before the edge (draw-ink.js), so that most
// stop a little short of it, and a third of them reaches it, the less the farther out. What stood at the edge then may have gone in since and is whole there: it counts for as
// much as its end did, and the ground for the rest. (far: how far out the place was, in the ball's radii)
vec4 ground;
vec4 ended(vec4 c, vec2 o, float far) {
  if (far <= 1.0 || length(o - uGeom.xy) >= uGeom.z) return c;
  float left = max(0.0, 1.0 - (far - 1.0) * uGeom.z / max(uPast, 1e-3));
  return mix(ground, c, left * left / 3.0);
}
void main() {
  // Draw the transparent layer once into the mesh texture. Texture row
  // zero is the top of the canvas and the bottom row of the framebuffer.
  if (uMode == -1) {
    vec4 c = texture2D(uTex, min(vec2(vUv.x, 1.0 - vUv.y) * uUsed.xy, uUsed.zw));
    gl_FragColor = c.a > 0.0 ? c * ((1.0 - pow(1.0 - min(c.a, 1.0), uLift)) / c.a) : c;
    return;
  }
  // The picture put into light, in a texture of the same orientation that keeps it so.
  if (uMode == -3) { gl_FragColor = vec4(srgbToLin(texture2D(uTex, vec2(vUv.x, 1.0 - vUv.y)).rgb), 1.0); return; }
  // Sharp WebGL2 mesh copy for unblurred motion frames (keeps the GL layer active without 2D fallback).
  if (uMode == -2) { gl_FragColor = texture2D(uTex, vUv); return; }
  // Texture row zero is the top of the picture. A short exposure is drawn
  // into another texture, so its output must have that same orientation.
  vec2 uv = uPass == 1 ? vec2(vUv.x, 1.0 - vUv.y) : vUv;
  vec2 s = uv * uSize;
  vec4 acc = vec4(0.0);
  float n = 0.0;
  if (uMode == 2) {
    // (beside a zoom a place goes as far as it lies from the one that stands, and has moments by that)
    float taps = uTaps, way = uGrown == 0.0 ? 0.0 : length((s - uGeom.xy) * (exp(uGrown) - 1.0) + uSlide) * (uPass == 2 ? 1.0 : 1.0 + uSoft);
    gather(way);
    if (uGrown != 0.0 && !gathers) taps = clamp(ceil(way / 0.75), 1.0, uPass == 2 ? 8.0 : uTaps);
    for (int j = 0; j < 96; j++) {
      if (float(j) >= taps) break;
      float u = (1.0 + uSoft) * (float(j) + 0.5) / taps, wt = shutW(u);
      if (gathers) u = float(j) / taps;
      else if (uPass == 2) u /= 1.0 + uSoft;
      // (a zoom beside the slide: the two are one motion about the place under the hand)
      vec2 at = uGrown == 0.0 ? s + u * uSlide : mix(uGeom.xy, s, exp(uGrown * u)) + uSlide * (exp(uGrown * u) - 1.0) / (exp(uGrown) - 1.0);
      acc += wt * read(at / uSize);
      n += wt;
    }
    gl_FragColor = stored(acc / max(n, 1e-5));
    gl_FragColor.a = 1.0;
    return;
  }
  if (uMode == 5) {
    vec2 d = s - uGeom.xy;
    float r = length(d);
    float here = abs(uAngle) * r;
    if (r < 1.5 || (uPass == 0 && here < 0.5)) {
      gl_FragColor = stored(light(texture2D(uTex, uv)));
      gl_FragColor.a = 1.0;
      return;
    }
    float taps = uPass == 0 ? clamp(ceil(here / 0.75), 4.0, uTaps) : uTaps;
    float dA = uAngle / taps;
    float du = (1.0 + uSoft) / taps;
    float cStep = cos(dA), sStep = sin(dA);
    float c0 = cos(0.5 * dA), s0 = sin(0.5 * dA);
    vec2 w = uPass == 2 ? d : vec2(d.x * c0 - d.y * s0, d.x * s0 + d.y * c0);
    for (int j = 0; j < 128; j++) {
      if (float(j) >= taps) break;
      vec2 o = uGeom.xy + w;
      if (o.x >= 0.0 && o.x <= uSize.x && o.y >= 0.0 && o.y <= uSize.y) {
        vec4 sampleLight;
        if (uPass == 2) {
          sampleLight = light(texture2D(uTex, o / uSize));
        } else {
          vec2 pixel = o * (uPixels / uSize) - 0.5;
          vec2 at = floor(pixel) + 0.5 + smoothstep(vec2(0.1), vec2(0.9), fract(pixel));
          sampleLight = light(texture2D(uTex, at / uPixels));
        }
        float wt = shutW((float(j) + 0.5) * du);
        float weight = wt * (uPass == 2 ? sampleLight.a : 1.0);
        acc += weight * sampleLight;
        n += weight;
      }
      w = vec2(w.x * cStep - w.y * sStep, w.x * sStep + w.y * cStep);
    }
    gl_FragColor = stored(n > 1e-5 ? acc / n : light(texture2D(uTex, uv)));
    gl_FragColor.a = uPass == 1 ? (n > 1e-5 ? n / taps : 1.0) : 1.0;
    return;
  }
  vec2 q = (s - uGeom.xy) / uGeom.z;
  q.y = -q.y;
  float r2 = dot(q, q), over = 1.0;
  vec3 p;
  if ((uMode == 0 || uMode == 3 || uMode == 4) && r2 >= 1.0) {
    // (past the edge there is the ground, and near it what a line that he drew goes over it by, half of its width: that goes round with the edge, and is told
    // from the edge's own place. Until Sat 26 Dec 2026 it stood there sharp, as beads round a ball that turned. And where a zoom has drawn the edge in, the ball had the place before.
    // The equal-area disc's edge is all one point of the ball, and a turn carries what is there far off at once: under a turn alone its ink is left as it is.
    // And where a zoom draws the edge out the ball had these places not at all: of its soft edge they have a moment, and the ground for the rest. Left as they are they were a row of bright points round it, once the outline went with the zoom)
    over = sqrt(r2);
    if ((over * exp(min(0.0, uGrownAll)) - 1.0) * uGeom.z > (uGrownAll > 0.0 ? max(uPast, 2.5) : uMode == 4 && uGrownAll == 0.0 ? 0.0 : uPast)) { gl_FragColor = stored(light(texture2D(uTex, uv))); return; }
    q /= 1.0001 * over;
    r2 = dot(q, q);
    ground = light(texture2D(uTex, clamp(step(2.0 * uGeom.xy, uSize), 1.0 / uSize, 1.0 - 1.0 / uSize)));   // (of the picture's corners the one farthest from the ball)
  }
  p = lifted(q, r2);
  // (as many moments as leave under a pixel between one and the next at this place: the picture moves the faster
  // the farther the place is from the turn's axis, and in the stereographic chart the farther out it lies)
  float scaleAtP = uMode == 0 ? uGeom.z
    : uMode == 4 ? 0.5 * uGeom.z
    : uGeom.z / max(uMode == 3 ? 0.05 : 0.02, 1.0 + p.z);
  vec3 velocity = cross(uAxis, p);
  float speed = length(velocity);
  if (uMode == 0) speed = min(speed, length(velocity.xy) + speed * uAngle);
  float here = uAngle * speed * scaleAtP;
  // (a zoom and the turn beside it cancel at the place under the hand: the way of both, as far as the place at its end is on the ball)
  if (uGrown != 0.0) {
    vec2 g = q * exp(uGrown);
    float g2 = dot(g, g);
    here = uMode != 1 && g2 >= 1.0 ? here + abs(uGrown) * length(s - uGeom.xy) : length(laid(turned(lifted(g, g2), uAngle)) - s);
  }
  gather(here);
  float taps = gathers ? uTaps : clamp(ceil(here / 0.75), uPass == 1 ? 1.0 : 4.0, uPass == 2 ? 8.0 : uTaps);
  float dA = uAngle / taps;
  // (a moment's place in the exposure, in steps back from the frame's own: the middle of its part; collected short
  // exposures are the stairs under the same shape)
  float du = (1.0 + uSoft) / taps;
  float cStep = cos(dA), sStep = sin(dA), oneMc = 1.0 - cStep;
  // (from the frame's own moment back to the frame before: step w incrementally so zero trig executes inside the loop)
  vec3 w = gathers ? p : turned(p, 0.5 * dA);
  for (int j = 0; j < 96; j++) {
    if (float(j) >= taps) break;
    vec2 o;
    float wt = shutW((float(j) + 0.5) * du), gain = uGeom.z * over, far = over;
    // (a hand zooms first and turns the ball then, so back in time a place is made larger and then turned. Past the rim there was the ground)
    if (uGrown != 0.0) {
      float part = (float(j) + (gathers ? 0.0 : 0.5)) / taps, grew = exp(uGrown * part);
      vec2 g = q * grew;
      if (over > 1.0) far = over * grew;
      float g2 = dot(g, g);
      if (uMode != 1 && g2 >= 1.0) { acc += wt * read((uGeom.xy + gain * vec2(g.x, -g.y)) / uSize); n += wt; continue; }
      w = turned(lifted(g, g2), uAngle * part);
    }
    if (uMode == 0) {
      if (w.z >= 0.0) {
        o = uGeom.xy + gain * vec2(w.x, -w.y);
        vec4 sampleLight;
        if (uPass == 2) {
          sampleLight = read(o / uSize);
        } else {
          // The source edges have already had pixel coverage applied (4x MSAA
          // or canvas). Narrow the linear sampler's second tent at each texel
          // centre, leaving the weights positive, symmetric and summing to one.
          vec2 pixel = o * (uPixels / uSize) - 0.5;
          vec2 at = floor(pixel) + 0.5 + smoothstep(vec2(0.1), vec2(0.9), fract(pixel));
          sampleLight = light(texture2D(uTex, at / uPixels));
        }
        float weight = wt * (gathers ? sampleLight.a : 1.0);
        acc += weight * ended(sampleLight, o, far);
        n += weight;
      }
    } else if (uMode == 3) {
      vec3 wa = w.z < 0.0 ? -w : w;
      o = uGeom.xy + (gain / (1.0 + wa.z)) * vec2(wa.x, -wa.y);
      acc += wt * ended(read(o / uSize), o, far);
      n += wt;
    } else if (uMode == 4) {
      if (w.z >= -0.995) {
        float den = sqrt(max(1e-4, 2.0 * (1.0 + w.z)));
        o = uGeom.xy + (gain / den) * vec2(w.x, -w.y);
        vec4 sampleLight = read(o / uSize);
        float weight = wt * (gathers ? sampleLight.a : 1.0);
        acc += weight * ended(sampleLight, o, far);
        n += weight;
      }
    } else if (w.z >= -0.98) {
      o = uGeom.xy + (gain / (1.0 + w.z)) * vec2(w.x, -w.y);
      vec4 sampleLight = read(o / uSize);
      float weight = wt * (gathers ? sampleLight.a : 1.0);
      acc += weight * sampleLight;
      n += weight;
    }
    w = w * cStep + cross(uAxis, w) * sStep + uAxis * (dot(uAxis, w) * oneMc);
  }
  gl_FragColor = stored(n > 1e-5 ? acc / n : read(uv));
  // A short exposure straddling the limb contributes only its visible part.
  gl_FragColor.a = uPass == 1 ? n / taps : 1.0;
}`;

// The ball turned on a sheet that covers the plane with it. A place of the picture is a point of the ball; turned back it is where the place's pattern
// stood, and the picture has it where the sheet shows that point (sphere-chart.js, sheetFrom), the slide and the zoom of the same step taken back first, as the
// pane's own pass for such a ball has them (sphere-gl-shaders.js, sheetTaps). A sheet shows each point over and over: a moment is read at the place of it
// that is nearest to the pixel, or where that is off the picture at the one nearest to its middle. The passes are the other program's: 0 straight to
// the screen, 1 a short exposure, 2 the short exposures collected; the turn, the slide and the zoom are over the pass's whole exposure.
export const SHEET_FRAG = `${GLSL_HEAD}precision highp sampler2D;
uniform sampler2D uTex;    // the picture as light, or the short exposures of it
uniform sampler2D uSharp;  // the picture as light, for the pass that collects
uniform int uChart;        // 2 Peirce's square, 5 Lee's triangle, 6 Mercator's strip
uniform vec2 uPan;         // the sheet's slide, in its unit
uniform vec2 uSize;        // the picture, css pixels
uniform vec2 uDstInv;
uniform vec3 uGeom;        // the chart's middle, css pixels, and the pixels to its unit
uniform vec3 uAxis;
uniform float uAngle;
uniform vec2 uSlide;       // css pixels
uniform float uGrown;      // the logarithm of what a zoom made the picture larger by
uniform float uTaps;
uniform int uPass;
uniform float uSoft;
out vec4 o;
${SRGB_GLSL}
${PEIRCE_GLSL}
${SHEET_GLSL}
${SHEET_FROM_GLSL}
float shutW(float u) { return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0; }
vec3 turned(vec3 p, float a) { float c = cos(a), s = sin(a); return p * c + cross(uAxis, p) * s + uAxis * dot(uAxis, p) * (1.0 - c); }
vec3 onBall(vec2 Z) { return uChart == 2 ? peirceToS2(Z) : sheetToS2(uChart, Z); }
// (how far a unit of the plane reaches on the ball)
float reachAt(vec3 p) { return uChart == 2 ? 1.41421356 * pow(max(1e-4, dot(p.yz, p.yz) * dot(p.xz, p.xz)), 0.25) : sheetReach(uChart, p); }
// a place of the plane, from the chart's middle, as a part of the picture; and the other way
vec2 inPicture(vec2 z) { return (uGeom.xy + uGeom.z * vec2(z.x, -z.y)) / uSize; }
vec2 inPlane(vec2 at) { return (at * uSize - uGeom.xy) * vec2(1.0, -1.0) / uGeom.z; }
bool isOff(vec2 at) { return any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0))); }
void main() {
  // (row nought of a texture is the top of the picture)
  vec2 at = gl_FragCoord.xy * uDstInv, z0 = inPlane(vec2(at.x, uPass == 1 ? at.y : 1.0 - at.y)), slide = uSlide * vec2(1.0, -1.0) / uGeom.z;
  vec3 p0 = onBall(z0 - uPan), acc = vec3(0.0);
  bool slides = uGrown != 0.0 || dot(uSlide, uSlide) > 0.0;
  float grown = exp(uGrown) - 1.0, n = 0.0;
  float way = uGeom.z * (length(z0 * grown + slide) + abs(uAngle) * length(cross(uAxis, p0)) / reachAt(p0));
  // (the place that a turn goes about stands still and is looked at: the moments of a place that goes no farther than a few pixels are of the picture itself, for the short exposures are kept at half the screen's points)
  bool gathers = uPass == 2 && way > 6.0;
  float taps = gathers ? uTaps : clamp(ceil(way / 0.75), 1.0, uPass == 2 ? 8.0 : uTaps);
  for (int j = 0; j < 96; j++) {
    if (float(j) >= taps) break;
    float u = (float(j) + (gathers ? 0.0 : 0.5)) / taps, w = shutW((1.0 + uSoft) * (float(j) + 0.5) / taps), more = exp(uGrown * u) - 1.0;
    vec2 z = z0 + z0 * more + slide * (uGrown != 0.0 ? more / grown : u);
    vec2 Z = sheetFrom(uChart, turned(slides ? onBall(z - uPan) : p0, uAngle * u)), to = inPicture(sheetNear(uChart, Z, z0 - uPan) + uPan);
    if (isOff(to)) { vec2 there = inPicture(sheetNear(uChart, Z, inPlane(vec2(0.5)) - uPan) + uPan); if (!isOff(there)) to = there; }
    acc += w * (uPass == 2 && !gathers ? texture(uSharp, to) : texture(uTex, to)).rgb;
    n += w;
  }
  acc /= max(n, 1e-5);
  o = vec4(uPass == 1 ? acc : linToSrgb(acc), 1.0);
}`;

// A long sweep uses the group law of a turn. A short exposure of A moments
// over 1/B of a frame, sampled B times starting at 0, has the same sample
// times (j*A + i + 1/2)/(A*B) as one long trailing exposure.
//
// With a soft end the collected short exposures are the stairs under the exposure's shape (a trapezoid; a tent of
// two steps at `soft` 1), each weighed by the shape's height at its middle. Twelve stairs over a tent leave what
// a true tent leaves (read on the globe's own shutter, sphere-gl.js: 3.8 jnd against 3.8, where an even step left
// 18), so a soft exposure is cut into up to twelve.
export function globeExposure(taps, soft = 0) {
  // Keep even the longest requested exposure within 96 moments (8 x 12, or 12 x 8 under a soft end).
  const groups = soft > 0 ? Math.min(12, Math.floor(Math.sqrt(taps * (1 + soft)))) : Math.min(8, Math.floor(Math.sqrt(taps)));
  return { groups, inner: Math.ceil(taps / groups) };
}

// Bounded upload region + motion-blurred resolution for the transparent sphere overlay (marks/names).
// On a full-bleed retina laptop (3410x2164 = 7.38 MP), uploading the entire 2D canvas to WebGL2 every frame
// stalls WebKit CoreGraphics readback for ~17 ms (dropping Scrolls/Clocks with marks=1 to 30 fps; n-1212-195231).
// Circular sphere charts (globe=0, projdisc=3, lambert=4) clip all overlay ink to (cx, cy, R),
// and shutter frames are motion-blurred over >= 1.5 CSS px (>= 3 device px), so downsampling > 1.2 MP HiDPI
// overlays to 1x CSS pixels cuts upload bandwidth 4-8x while leaving rest frames at native 2x DPR.
export function overlayUploadBounds(mode, W, H, w, h, geom) {
  const scaleX = w / Math.max(1, W), scaleY = h / Math.max(1, H);
  let x0 = 0, y0 = 0, x1 = w, y1 = h;
  if ((mode === 0 || mode === 3 || mode === 4) && geom && geom[2] > 0) {
    const pad = 8;
    const cx0 = Math.max(0, Math.floor(geom[0] - geom[2] - pad));
    const cy0 = Math.max(0, Math.floor(geom[1] - geom[2] - pad));
    const cx1 = Math.min(Math.ceil(W), Math.ceil(geom[0] + geom[2] + pad));
    const cy1 = Math.min(Math.ceil(H), Math.ceil(geom[1] + geom[2] + pad));
    x0 = Math.max(0, Math.min(w, Math.round(cx0 * scaleX)));
    y0 = Math.max(0, Math.min(h, Math.round(cy0 * scaleY)));
    x1 = Math.max(x0, Math.min(w, Math.round(cx1 * scaleX)));
    y1 = Math.max(y0, Math.min(h, Math.round(cy1 * scaleY)));
  }
  const sw = x1 - x0, sh = y1 - y0;
  if (sw < 2 || sh < 2) return null;
  const downsample = sw * sh > 1_200_000 && (scaleX > 1.05 || scaleY > 1.05);
  const tw = downsample ? Math.max(2, Math.round(sw / Math.max(1, scaleX))) : sw;
  const th = downsample ? Math.max(2, Math.round(sh / Math.max(1, scaleY))) : sh;
  const full = x0 === 0 && y0 === 0 && sw === w && sh === h && tw === w && th === h;
  return { x0, y0, sw, sh, tw, th, full };
}

/**
 * How large the canvas and the texture are that the marks are brought over in, `need` px across and down in this picture (`was`: in the one before) and `most` at the most: as they are, `have`, while the marks go in and leave not too much of them empty, for all
 * of the canvas is sent to the card. Under a zoom every picture of a ball has another size, and until Tue 29 Dec 2026 both were made anew for each, 280 MB in 24 pictures on his laptop. So they are made a third longer than a ball needs that grows; and where
 * the size stays (`stood`: so many pictures already) as long as it needs.
 */
export function overlayRoom(have, need, was, most, stood) {
  const [w, h] = have, [nw, nh] = need, over = (w * h) / (nw * nh), grows = nw * nh > was[0] * was[1];
  if (nw <= w && nh <= h && over <= (stood > 1 ? 1.02 : grows ? 1.8 : 1.5)) return have;
  return w && grows && !stood ? need.map((n, i) => Math.min(most[i], 16 * Math.ceil(n / 12))) : need;
}

/**
 * In a copy of the marks at a pixel to a CSS pixel the pixels at a line's edge have a part of its ink, and over a dark ground a
 * part of the stored value is less than that part of the light: the marks of a ball that turned had 0.65 to 0.8 of the light
 * that they have at rest, their lines 1.1 px wide. So what shows through the copy is taken to this power by night, the less the
 * wider the lines are of a picture whose largest mark is `most` px (marks.js, mirrorPen): 1.3 for those, 1.15 to 1.1 since they
 * are twice as wide and more, Mon 28 Dec 2026, for by 1.3 they had a quarter more light in motion than at rest. On Peirce's
 * square the marks have a tenth more than elsewhere: they stand on #c2 as a tile that was brought down once already. Over a
 * light ground the two are alike.
 */
export const copyLift = (most) => 1 + 0.33 / mirrorPen(true, most);

/**
 * `under`: the Clocks' own canvas; the shutter's canvas is laid right over it, and shown only while a blurred
 * picture is on it. `ready()`: it can draw now, and could not before.
 *   prepare(mesh, chart)   whether it can draw, and nothing is being made of what lays its picture (`mesh`: that painter, of
 *     programs-ahead.js's painterAhead). The first to ask has all of it made, its context too, in the turns between pictures:
 *     in the first picture of a sphere that turned they held it 65 ms, and up to 290. Where the ball lies on a sheet (`chart`) the
 *     program for its turn there comes after them
 *   isRefused()     there is no card to draw it, or that has refused it: nothing is coming
 *   turnsOnSheet()  whether that one is there
 *   blur({ src, W, H, mode, geom: [cx, cy, scale], axis, angle, slide, grown, sheet, taps, soft })   true if the picture was drawn
 *     (`sheet`: { chart, pan }, the sheet that the ball is turned on, by its number, and how far that has been slid. `past`: how far ink
 *     stands over the edge of a round chart, px. `soft`: the exposure's
 *     soft end, in steps; `taps` are laid over the whole of it. With `paintMesh` in place of a painted
 *     `src`: `overlay`, the canvas of the marks, and `dark`, the theme it is seen in)
 *   hide()                                                                       the canvas put away
 *   isShown()
 *   makings()   how often it was made: with another context nothing of what was rehearsed before is there
 */
export function createClocksShutter(under, ready = null) {
  let cv = null, gl = null, prog = null, tex = null, loc = null, shown = false;
  let fence = null, frameSeq = 0, makings = 0;
  let overlayTex = null, overlayTexW = 0, overlayTexH = 0, overlayCv = null, overlayCtx = null, room = [0, 0], needed = [0, 0], stood = 0;   // (room, needed, stood: overlayRoom)
  let target = null, texW = 0, texH = 0;                  // (the source's own picture, `tex`, and its size)
  let lit = null, short = null, passes = 1, moments = 0;       // (the picture as light, and the short exposures: lightTarget)
  let layer = null;                                      // (the painter that lays its picture: begun once there is a context for it)
  let onSheet = null, isForSheet = false;                // (the program for a ball turned on a sheet, { prog, u }; and whether one was in front: it is begun once there is a context for it, too)
  const made = programsAhead({
    context: open, specs: [[VERT, FRAG, { label: 'clocks-shutter' }]],
    furnish: ([P]) => [() => furnish(P), firstDraw, intoPicture(firstDraw, true), intoPicture(overPicture), () => { layer?.(gl, ready); if (isForSheet && gl.createVertexArray) madeForSheets.ask(ready); }],
  });
  const madeForSheets = programsAhead({
    context: () => gl, specs: [[QUAD_VS, SHEET_FRAG, { label: 'clocks-shutter-sheet' }]],
    furnish: ([P]) => { onSheet = P; const draw = () => { gl.useProgram(P.prog); gl.uniform1i(P.u.uSharp, 0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.viewport(0, 0, 2, 2); gl.drawArrays(gl.TRIANGLES, 0, 3); }; return [draw, intoPicture(draw, true)]; },
  });
  const canDraw = () => { noteUse(gl); return !!made.ask(ready); }, isRefused = () => made.ask(ready) === false;
  const turnsOnSheet = () => canDraw() && !!gl.createVertexArray && !!madeForSheets.ask(ready);
  const prepare = (mesh = null, chart = '') => { layer = mesh || layer; if (isSheetChart(chart)) { isForSheet = true; turnsOnSheet(); } return canDraw() && (!mesh || mesh(gl, ready) !== null); };
  const anew = () => { made.forget(); madeForSheets.forget(); };
  const nothing = () => { shown = false; target = lit = short = overlayTex = onSheet = null; anew(); };
  /** The canvas and its context are let go of (rooms.js): the next picture opens others. */
  function letGo() { nothing(); cv.remove(); cv = gl = prog = tex = loc = fence = null; }
  function open() {
    if (gl) return askBack(gl);
    if (typeof document === 'undefined' || !under || !under.parentElement) return null;
    cv = document.createElement('canvas');
    cv.className = 'clocks clocks-gl';
    cv.setAttribute('aria-hidden', 'true');
    cv.hidden = true;
    under.parentElement.insertBefore(cv, under.nextSibling);
    // (the picture is kept between frames: the page's own probe of what is shown looks at this canvas when it has time to. Where the context is taken, as an iPad does with a page that was put away, the turning
    // sphere is sharp until it is given back)
    const options = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true };
    gl = openContext(cv, `${under.id === 'drawing' ? 'draw' : 'clocks'} shutter`, options, {
      isUsed: () => shown, letGo, again: ready, lost() { nothing(); cv.hidden = true; fence.onContextLost(); }, back() { fence.reinit(gl); anew(); },
    }) || cv.getContext('webgl', options);
    if (!gl) { cv.remove(); return null; }
    fence = createGpuFenceTracker(gl);
    return gl;
  }
  function furnish(P) {
    makings++;
    prog = P.prog; loc = P.u;
    const at = gl.getAttribLocation(prog, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    texW = texH = 1;
  }
  // (its first draws, two pixels wide and a turn to each: on the hidden canvas, into a picture kept as light, and as the marks go over one)
  function firstDraw() {
    gl.useProgram(prog); gl.uniform1i(loc.uTex, 0); gl.uniform1i(loc.uMode, -2);
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.viewport(0, 0, 2, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function overPicture() {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    firstDraw();
    gl.disable(gl.BLEND);
  }
  const intoPicture = (draw, srgb = false) => () => { if (gl.createVertexArray) onSmallPicture(gl, draw, 2, srgb); };
  const DEFAULT_AXIS = [0, 0, 1];
  const hide = () => { if (cv && shown) { cv.hidden = true; shown = false; } };
  // (no target here is asked whether it is complete: every WebGL2 can draw into this kind, and the browser keeps the answer
  // until all it was told before is done. That was up to 19 ms of the first picture)
  function sizeTo(w, h, mesh = false) {
    if (!(w >= 2 && h >= 2) || !canDraw()) return false;
    sizeCanvas(cv, w, h);
    if (mesh) {
      if (!gl.createVertexArray) return false;
      if (!target || texW !== w || texH !== h) {
        if (!target) target = gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        attachTex2D(gl, target, tex);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        texW = w; texH = h;
      }
    }
    return true;
  }
  /** The picture `t` ({ tex, fbo, w, h }; null: a new one) at w x h, kept as light: the card writes and reads light in it. null in WebGL1, which has none. */
  function lightTarget(t, w, h) {
    if (!gl.createVertexArray) return null;
    if (t && t.w === w && t.h === h) return t;
    const { tex: into, fbo } = t || { tex: gl.createTexture(), fbo: gl.createFramebuffer() };
    if (!into || !fbo) return null;
    gl.bindTexture(gl.TEXTURE_2D, into);
    setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    attachTex2D(gl, fbo, into);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return { tex: into, fbo, w, h };
  }
  /** The picture in the source laid once more, as light, and read from there. false in WebGL1: it is read as the screen has it. */
  function layAsLight(w, h) {
    lit = lightTarget(lit, w, h);
    if (!lit) return false;
    clearTarget(gl, lit.fbo, w, h);
    gl.uniform1i(loc.uMode, -3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, lit.tex);
    return true;
  }
  function shortSize(w, h, W, H) {
    if (w * h > 1_200_000 && W > 2 && H > 2 && w > W * 1.2) {
      return [Math.max(2, Math.round(W)), Math.max(2, Math.round(H))];
    }
    return [w, h];
  }
  /** The canvas at the size of the picture `o`, the mesh laid in the source where the picture is one, the program and the source bound. */
  function begin(o) {
    const w = o.src.width, h = o.src.height;
    if (!sizeTo(w, h, !!o.paintMesh)) return false;
    if (fence) fence.poll();
    if (o.paintMesh && !o.paintMesh(gl, target, w, h, true)) return false;
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return true;
  }
  /** The picture is on the canvas, drawn in so many passes from so many moments. */
  function end(inPasses, ofMoments) {
    if (fence) fence.push();
    frameSeq += 1;
    passes = inPasses;
    moments = ofMoments;
    if (!shown) { cv.hidden = false; shown = true; }
    return true;
  }
  /** The marks and the names, a canvas of their own, laid over the mesh in the source (w x h). false where the card did not take them. */
  function layOverlay(o, w, h) {
    const bounds = overlayUploadBounds(o.mode, o.W, o.H, w, h, o.geom);
    if (!bounds) return true;
    let srcOv = o.overlay, ovW = o.overlay.width || w, ovH = o.overlay.height || h;
    let vx = 0, vy = 0, vw = w, vh = h, usedW = ovW, usedH = ovH;
    if (!bounds.full && typeof o.overlay.tagName === 'string' && typeof document !== 'undefined') {
      if (!overlayCv) {
        overlayCv = document.createElement('canvas');
        overlayCtx = overlayCv && typeof overlayCv.getContext === 'function' ? overlayCv.getContext('2d') : null;
      }
      if (overlayCtx && typeof overlayCtx.drawImage === 'function') {
        const { tw, th, sw, sh } = bounds;
        stood = tw === needed[0] && th === needed[1] ? stood + 1 : 0;
        room = overlayRoom(room, [tw, th], needed, [Math.ceil((w * tw) / sw), Math.ceil((h * th) / sh)], stood); needed = [tw, th];
        sizeCanvas(overlayCv, ...room);
        // (and all of the canvas beside them is emptied by it)
        overlayCtx.globalCompositeOperation = 'copy';
        overlayCtx.drawImage(o.overlay, bounds.x0, bounds.y0, sw, sh, 0, 0, tw, th);
        srcOv = overlayCv; [ovW, ovH] = room; usedW = tw; usedH = th;
        vx = bounds.x0; vy = bounds.y0; vw = bounds.sw; vh = bounds.sh;
      }
    }
    if (!overlayTex) {
      overlayTex = gl.createTexture();
      if (!overlayTex) return false;
      gl.bindTexture(gl.TEXTURE_2D, overlayTex);
      setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
      overlayTexW = overlayTexH = 0;
    } else gl.bindTexture(gl.TEXTURE_2D, overlayTex);
    try {
      if (typeof gl.texSubImage2D === 'function' && overlayTexW === ovW && overlayTexH === ovH) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, srcOv);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcOv);
        overlayTexW = ovW; overlayTexH = ovH;
      }
    } catch { return false; }
    const part = vx !== 0 || vy !== 0 || vw !== w || vh !== h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    if (part) gl.viewport(vx, vy, vw, vh);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1i(loc.uMode, -1);
    gl.uniform4f(loc.uUsed, usedW / ovW, usedH / ovH, (usedW - 0.5) / ovW, (usedH - 0.5) / ovH);
    gl.uniform1f(loc.uLift, o.dark && usedW < vw ? copyLift(markMost(o.W, o.H)) : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (part) gl.viewport(0, 0, w, h);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return true;
  }
  function blur(o) {
    if (!o || !o.src || !(o.W > 2) || !(o.H > 2) || (o.sheet && !turnsOnSheet()) || !begin(o)) return false;
    const w = o.src.width, h = o.src.height;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (o.paintMesh && o.overlay && !layOverlay(o, w, h)) return false;
    if (!o.paintMesh) {
      // (a picture of the size of the one before goes where that stood: on a phone, whose scrolls come from a canvas, each of a motion had a texture of its own, 62 MB in 24 pictures)
      try { if (texW === w && texH === h) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, o.src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.src); } catch { return false; }
      texW = w; texH = h;
    }
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1f(loc.uLit, layAsLight(w, h) ? 1 : 0);
    if (o.sheet && !lit) return false;
    // (`at`: the uniforms of the program that draws the passes)
    const at = o.sheet ? onSheet.u : loc;
    if (o.sheet) {
      gl.useProgram(onSheet.prog);
      gl.uniform1i(at.uTex, 0);
      gl.uniform1i(at.uChart, o.sheet.chart);
      gl.uniform2f(at.uPan, o.sheet.pan[0], o.sheet.pan[1]);
    } else {
      gl.uniform2f(at.uPixels, w, h);
      gl.uniform1i(at.uMode, o.mode);
    }
    gl.uniform2f(at.uSize, o.W, o.H);
    gl.uniform3f(at.uGeom, o.geom[0], o.geom[1], o.geom[2]);
    const ax = o.axis || DEFAULT_AXIS;
    gl.uniform3f(at.uAxis, ax[0], ax[1], ax[2]);
    const sx = o.slide ? o.slide[0] : 0, sy = o.slide ? o.slide[1] : 0;
    const maxCap = o.mode === 5 ? 128 : 96;
    const taps = Math.max(1, Math.min(maxCap, Math.round(o.taps || 8)));
    // (the moments stand over the whole exposure: the step and, behind it, its soft end)
    // (a zoom of next to nothing is none: the shader divides by exp(uGrown) - 1, which is 0 on a card for a millionth)
    const soft = o.soft > 0 ? Math.min(1, o.soft) : 0, reach = (o.angle || 0) * (1 + soft), zoomed = Math.abs(o.grown) > 1e-4 ? o.grown : 0, grown = zoomed * (1 + soft);
    if (!o.sheet) { gl.uniform1f(at.uGrownAll, grown); gl.uniform1f(at.uPast, o.past || 0); }
    // (the slide's share in a pass that is `part` steps long)
    const share = (part) => (zoomed ? Math.expm1(zoomed * part) / Math.expm1(zoomed) : part);
    const [sw, sh] = shortSize(w, h, o.W, o.H);
    // (the short exposures are kept at half the screen's points, where a turn blurs all of the picture. A zoom has a place that stands, and that is looked at)
    const long = (o.mode !== 5 || !(soft > 0)) && taps >= (zoomed ? 48 : 16), looks = zoomed || o.sheet;
    if (long && lit) { short = lightTarget(short, sw, sh); gl.bindTexture(gl.TEXTURE_2D, lit.tex); }
    const split = long && short ? globeExposure(taps, soft) : null;
    if (split) {
      clearTarget(gl, short.fbo, sw, sh);
      if (o.sheet) gl.uniform2f(at.uDstInv, 1 / sw, 1 / sh);
      gl.uniform1i(at.uPass, 1);
      gl.uniform1f(at.uSoft, 0);
      gl.uniform1f(at.uAngle, reach / split.groups);
      gl.uniform1f(at.uGrown, grown / split.groups);
      const short1 = share((1 + soft) / split.groups);
      gl.uniform2f(at.uSlide, sx * short1, sy * short1);
      // (on a sheet every place has moments by its own way, and there is no end to that toward a knot: with as many as the program has there are no lines side by side there, and elsewhere it takes what it took)
      gl.uniform1f(at.uTaps, o.sheet ? maxCap : split.inner);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (looks) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lit ? lit.tex : tex); gl.activeTexture(gl.TEXTURE0); }
      gl.bindTexture(gl.TEXTURE_2D, short.tex);
    }
    // (each sampler has its own unit, in every pass: two of one unit would be one)
    gl.uniform1i(at.uSharp, split && looks ? 1 : 0);
    // (each of these passes paints its picture whole, and clears it first all the same: the card would else fetch what was there,
    // a fifth of a millisecond a picture at the iPad's size on an M4)
    clearTarget(gl, null, w, h);
    if (o.sheet) gl.uniform2f(at.uDstInv, 1 / w, 1 / h);
    gl.uniform1i(at.uPass, split ? 2 : 0);
    gl.uniform1f(at.uSoft, soft);
    gl.uniform1f(at.uAngle, reach);
    // (a slide alone, in one pass, is told by the step, and its moments go on past that. Every other pass is told all of its way)
    const byStep = o.mode === 2 && !split;
    gl.uniform1f(at.uGrown, byStep ? zoomed : grown);
    gl.uniform2f(at.uSlide, byStep ? sx : sx * share(1 + soft), byStep ? sy : sy * share(1 + soft));
    gl.uniform1f(at.uTaps, split ? split.groups : o.sheet ? maxCap : taps);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // (and lets go of its second texture: the next picture is laid into that one, and a card refuses to draw into what a sampler points at, whether the pass reads it or not. The pane went black)
    gl.uniform1i(at.uSharp, 0);
    return end(split ? 2 : 1, split ? split.groups * split.inner : taps);
  }
  function getGpuMetrics() {
    if (!shown || !gl || !fence) return null;
    const m = fenceMetrics('clocks-shutter-gl', fence, frameSeq);
    m.fboPasses = m.drawCalls = passes; m.totalCompiles = m.compiles = 1; m.shutTaps = moments;
    m.renderW = cv.width; m.renderH = cv.height;
    return m;
  }
  function present(o) {
    if (!o || !o.src || !o.paintMesh || !(o.W > 2) || !(o.H > 2) || !begin(o)) return false;
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1i(loc.uMode, -2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return end(1, 0);
  }
  function warm(w, h, mesh, globe = false, W = 0, H = 0) {
    if (shown || !sizeTo(w, h, mesh)) return false;
    lit = lightTarget(lit, w, h);
    if (globe) { const [sw, sh] = shortSize(w, h, W, H); short = lightTarget(short, sw, sh); }   // (where a mesh is laid, rehearse() makes it)
    const laid = !mesh || warmClockMesh(gl, target, w, h);
    gl.flush?.();                                        // (and sent, as the steps of programs-ahead.js are)
    return laid;
  }
  /** The moving picture once, onto the shutter's own source, while nothing of it shows, with the picture as light and the short exposures beside it. */
  function rehearse(w, h, paintMesh, globe = false, W = 0, H = 0) {
    const [sw, sh] = shortSize(w, h, W, H);
    if (shown || !sizeTo(w, h, true)) return false;
    lit = lightTarget(lit, w, h); short = lightTarget(short, sw, sh);
    if (!short || !paintMesh(gl, target, w, h)) return false;
    if (typeof gl.scissor === 'function' && gl.SCISSOR_TEST !== undefined) {
      // Compile and execute FRAG's GPU pipeline during idle turn 3 (cv stays hidden) so first motion never stalls.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, lit.tex);
      gl.uniform1i(loc.uTex, 0);
      gl.uniform1f(loc.uLit, 1);
      gl.uniform2f(loc.uSize, w, h);
      gl.uniform2f(loc.uPixels, w, h);
      gl.uniform3f(loc.uGeom, 0.5 * w, 0.5 * h, 0.4 * Math.min(w, h));
      gl.uniform1i(loc.uMode, globe ? 0 : 3);
      gl.uniform3f(loc.uAxis, 0, 0, 1);
      gl.uniform2f(loc.uSlide, 0, 0);
      gl.uniform1i(loc.uPass, 0);
      gl.uniform1f(loc.uSoft, 0);
      gl.uniform1f(loc.uAngle, 0.01);
      gl.uniform1f(loc.uGrown, 0);
      gl.uniform1f(loc.uTaps, 6);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
    gl.flush?.();
    return true;
  }
  return { prepare, isRefused, turnsOnSheet, blur, present, warm, rehearse, hide, getGpuMetrics, passes: () => passes, moments: () => moments, makings: () => makings, isShown: () => shown, canvas: () => cv };
}

/**
 * Pure conformal-ring shutter exposure plan (`uMode == 5`):
 *   - measures travel at the outer frieze band (`ringOuterRadius`, never empty viewport corners)
 *   - ramps smoothly from 1.5 to 3.0 CSS px
 *   - adds trailing trapezoid `soft` above `softSizes(spanPx).from`, bounded by `prevStepPx`
 *   - chooses up to 128 radius-adaptive taps (`<= 0.90 CSS px` spacing even on 112 px flicks).
 */
export function planRingShutter({
  dTh = 0,
  ringMid = 0,
  ringKappa = 0,
  W = 0,
  H = 0,
  cx = W * 0.5,
  cy = H * 0.5,
  shutter = 2,
  prevStepPx = Infinity,
  stripHalf = RING_BAND_HALF,
  maxTaps = 128,
} = {}) {
  const corner = W > 0 && H > 0 ? cornerFrom(cx, cy, W, H) : Infinity;
  const outerR = ringOuterRadius(ringMid, ringKappa, stripHalf, corner);
  const ang = Number.isFinite(dTh) ? dTh : 0;
  const rawStepPx = Math.abs(ang) * outerR;
  if (!(rawStepPx >= 1.5) || !(shutter > 0)) return null;
  const scale = Math.min(1, shutter);
  const ramp = Math.min(1, (rawStepPx - 1.5) / 1.5);
  const stepPx = rawStepPx * scale * ramp;
  const angle = ang * scale * ramp;
  const spanPxScreen = W > 0 && H > 0 ? Math.min(W, H) : SOFT_SPAN_PX;
  const soft = softEnd(stepPx, shutter, prevStepPx, spanPxScreen);
  const spanPx = stepPx * (1 + soft);
  const cap = Math.max(6, Math.min(128, Math.round(maxTaps || 128)));
  const taps = Math.max(6, Math.min(cap, Math.ceil(spanPx / 0.75)));
  return {
    W,
    H,
    mode: 5,
    geom: [cx, cy, outerR],
    angle,
    soft,
    taps,
    stepPx,
    spanPx,
  };
}
