// chain-gl-deep.js — the shutter of a hyperbolic picture past 16 times, where it has a camera of its own (hyp-deep-zoom.js).
//
// The other passes of the pane's shutter carry a pixel by its chart, in the radii of the disc or the units of the strip. Past 16 times those are ten thousand px and more, and a card that counts so far
// has few digits left for one. So until Mon 28 Dec 2026 there was no pass here: Voronoi, the Weave, the Pebbles, the Clocks and all the rest stood sharp there under a slide (2223 at 28 times: 104 ghosts in
// 108 pictures by the page's own count), and under a zoom. His question of Sat 26 Dec 2026: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?"
//
// Here a place is told as that camera tells it, which has all its digits at any depth: by the rim as a point of the camera's own half-plane, in which the middle of the picture stands about as high as 1, and
// far inside, where the plane is a disc of many windows, as so many px from the window's middle. How far a pixel goes is a polynomial through five moments of the exposure, as on Riemann's sphere
// (e-chart-motion.js): each has its motion from the page, and a look at the sharp picture costs four sums. A zoom is one of the screen there, about the place under the hand.
//
// How long a picture is exposed, in how many looks and passes, is not said here: exposure.js and chain-gl-geom.js say it for every picture. And a flick is averaged from the two pictures before it too, by the
// same places (chain-gl-kept.js).

import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL, DEEP_H_PROJECT_GLSL, bindDeepUniforms, deepPixelScale, deepStepPx } from './hyp-deep-zoom.js';
import { WAY_AT, WAY_FIT, WAY_PARTS, zoomGrowth } from './e-chart-motion.js';
import { FLOW_COMMON_HEAD } from './chain-gl-shaders.js';
import { genExp4, uhpMob4 } from './chain-gl-geom.js';
import { tapNoiseGlsl } from './gl-utils.js';
import { psuToSO21 } from './vendor/psu.js';
import { SRGB_LINEAR_GLSL } from './vendor/motion/flow-blur.js';
import { genExp } from './vendor/motion/motion-60hz.js';

/** The radius of the disc that the plane is to the camera far inside, px: the window is a small part about its middle. */
const discPx = (d) => 2 * deepPixelScale(d, 0, 0, 0, 0);

/**
 * The motion exp(tau X) of the plane, told in the camera's own frame, as the shaders take it (deepMoved): by the rim a, b, c and d of w -> (a w + b) / (c w + d), and far inside the cosine less 1 and
 * the sine of its turn, and its slide, px, y up. All of these are small where the motion is, and keep their digits.
 */
export function deepMotion(d, X, tau) {
  if (d.mode !== 2) return uhpMob4(X, tau, 1, 0);
  const [c, s, br, bi] = genExp4(X, tau), n = c * c + s * s, R = discPx(d);
  return [(-2 * s * s) / n, (2 * c * s) / n, (R * (br * c - bi * s)) / n, (R * (br * s + bi * c)) / n];
}
/** Those of the five moments of the exposure from tau0 to tau1 seconds back. */
export function deepWay(d, X, tau0, tau1, out = new Float32Array(4 * WAY_PARTS)) {
  WAY_AT.forEach((s, i) => out.set(deepMotion(d, X, tau0 + s * (tau1 - tau0)), 4 * i));
  return out;
}
/** How far the farthest place of the window goes over `open` seconds of the motion X, CSS px. (By the camera's own middle it cannot be told: by the rim that may lie beside the picture.) */
export const deepTravelPx = (d, W, H, X, open) => deepStepPx(d, W, H, psuToSO21(genExp(X, open))).far;

/** What the shaders are told of the camera, of the chart's geometry G. */
export function bindDeepPlaces(gl, u, G) {
  bindDeepUniforms(gl, u, G);
  gl.uniform1f(u.uBend, G.deep.mode === 2 ? 1 / discPx(G.deep) ** 2 : 0);
}
/**
 * The camera's places, in GLSL: where the picture shows what, what the plane's unit has there, and where a motion takes it. A place on the screen is CSS px from the left top corner. (It asks for uCssSize.)
 * asRim: a place outside of the rim, or on it, stands half a px inside: what is there goes as the rim beside it does.
 */
export const DEEP_PLACES_GLSL = `${DEEP_H_UNIFORMS_GLSL}${DEEP_H_FUNCS_GLSL}${DEEP_H_PROJECT_GLSL}
uniform float uBend;     // far inside: 1 over the square of the radius that the plane's disc has there, px
bool isFarInside() { return int(uDeepAxis.z + 0.5) == 2; }
vec2 asRim(vec2 css) {
  float past = deepDistRimAt(css, uCssSize) + 0.5;
  if (past <= 0.0) return css;
  return css - past * (uDeepAxis.z > 3.5 ? uDeepAxis.xy : normalize(uDeepRim.y * (css - 0.5 * uCssSize) + (1.0 - uDeepRim.y * uDeepRim.x) * uDeepAxis.xy));
}
vec2 deepPlaceAt(vec2 css) {
  if (isFarInside()) return vec2(1.0, -1.0) * (css - 0.5 * uCssSize);
  return deepUvBy(css, uCssSize, max(1.0, uDeepRim.z));
}
vec2 deepShownAt(vec2 p, out float size) {
  if (isFarInside()) { size = 1.0 - uBend * dot(p, p); return 0.5 * uCssSize + vec2(p.x, -p.y); }
  return deepFromUv(p.x, p.y, uCssSize, size);
}
vec2 times(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 over(vec2 a, vec2 b) { return vec2(dot(a, b), a.y * b.x - a.x * b.y) / max(1e-30, dot(b, b)); }
// (how far it goes, far inside: a turn, a slide, and by how much the disc of the plane bends that)
vec2 deepWent(vec4 m, vec2 p) {
  vec2 bent = uBend * times(vec2(m.z, -m.w), vec2(1.0 + m.x, m.y)), k = times(bent, p);
  return over(times(m.xy, p) + m.zw - times(k, p), vec2(1.0, 0.0) + k);
}
vec2 deepMoved(vec4 m, vec2 p) {
  if (isFarInside()) return p + deepWent(m, p);
  vec2 low = vec2(m.z * p.x + m.w, m.z * p.y);
  return vec2(dot(vec2(m.x * p.x + m.y, m.x * p.y), low), p.y) / max(1e-20, dot(low, low));
}`;

const K = Array.from({ length: WAY_PARTS }, (_, i) => i);
/**
 * The pass: the picture uSrc, as light and with nothing where the plane ends, averaged over the way that each pixel came. uWay: deepWay; uSlides: 0 where the plane stood. A zoom beside it (or a hand that
 * takes the whole picture along, which is told as one: exposure.js) is made first, about uPivot, and uGrown says by what share the picture has grown since each of the five moments. The rim goes with it: outside
 * of that the picture has nothing, so that a pixel which it has crossed has as much of the plane as it had for as long as it had it.
 */
export const FLOW_DEEP_FS = `${FLOW_COMMON_HEAD}uniform vec4 uWay[${WAY_PARTS}];
uniform float uGrown[${WAY_PARTS}];
uniform vec2 uPivot;
uniform float uSlides;
uniform float uZooms;
uniform float uGrownAll;    // by how much the zoom of the whole exposure makes larger, less one; 0: there is none
uniform float uFromSharp;   // 1 in the pass that reads the sharp picture itself: its ground goes a few px past the rim (chain-gl-layers.js, drawGroundLayer), and is cut there
uniform float uDpr;
uniform float uTapPhase;
out vec4 o;
${SRGB_LINEAR_GLSL}${DEEP_PLACES_GLSL}
// (how far what stood at css then has come, px: p is its place, and here where that is shown)
vec2 wayTo(vec4 m, float grown, vec2 css, vec2 p, vec2 here) {
  vec2 by = grown * (css - uPivot);
  float size;
  if (uSlides < 0.5) return by;
  if (uZooms > 0.5) { p = deepPlaceAt(asRim(css + by)); here = deepShownAt(p, size); }
  if (isFarInside()) return by + vec2(1.0, -1.0) * deepWent(m, p);
  return by + deepShownAt(deepMoved(m, p), size) - here;
}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv, css = vec2(uv0.x, 1.0 - uv0.y) * uCssSize;
  // (a pixel that no moment has brought to the rim has nothing in it)
  float rim = deepDistRimAt(css, uCssSize), goes = uGrownAll * length(css - uPivot) + 2.0;
  if (rim > goes) { o = vec4(0.0); return; }
  vec2 p = deepPlaceAt(asRim(css));
  float size, part = 1.0 / float(uTaps), ph = uJit.x > 0.5 ? ${tapNoiseGlsl('uJit.y')} : uTapPhase;
  vec2 here = deepShownAt(p, size), ${K.map((i) => `e${i} = wayTo(uWay[${i}], uGrown[${i}], css, p, here)`).join(', ')};
  vec2 ${K.map((k) => `a${k} = ${K.map((i) => `(${WAY_FIT[i][k].toFixed(6)}) * e${i}`).join(' + ')}`).join(',\n    ')};
  // (how far outside of the rim it is read, moment by moment: by the first, the middle and the last)
  vec3 off = vec3(-1e3, 0.0, 0.0);
  if (uFromSharp > 0.5 && rim > -goes) {
    vec3 at = vec3(deepDistRimAt(css + a0, uCssSize), deepDistRimAt(css + a0 + 0.5 * (a1 + 0.5 * (a2 + 0.5 * (a3 + 0.5 * a4))), uCssSize), deepDistRimAt(css + a0 + a1 + a2 + a3 + a4, uCssSize));
    off = vec3(at.x, 4.0 * at.y - 3.0 * at.x - at.z, 2.0 * (at.x + at.z) - 4.0 * at.y);
  }
  vec4 sum = vec4(0.0);
  for (int j = 0; j < uTaps; j++) {
    float s = (float(j) + ph) * part;
    vec2 at = (css + a0 + s * (a1 + s * (a2 + s * (a3 + s * a4)))) / uCssSize;
    sum += clamp(0.5 - (off.x + s * (off.y + s * off.z)) * uDpr, 0.0, 1.0) * sampleLin(clamp(vec2(at.x, 1.0 - at.y), vec2(0.0), vec2(1.0)));
  }
  o = encodeOut(sum * part);
}`;

const way = new Float32Array(4 * WAY_PARTS), grown = new Float32Array(WAY_PARTS);
/** What a pass of it is told besides what every pass is: its span of the motion, from tau0 to tau1, and of the zoom beside that, from z0 to z1 (chain-gl.js, runPlannedBlur); averaged: it reads what an earlier pass has laid; dpr: its px to a css px. */
export function bindDeepWay(gl, u, { G, gW, gH, motion, tau0, tau1, z0 = 0, z1 = 0, zAll = z1, averaged = false, dpr = 1 }) {
  const { X, zoomAbout } = motion, slides = !!X && Math.abs(X.k || 0) + Math.abs(X.br || 0) + Math.abs(X.bi || 0) > 0, zooms = Math.abs(z0) + Math.abs(z1) > 0;
  bindDeepPlaces(gl, u, G);
  gl.uniform1f(u.uSlides, slides ? 1 : 0);
  gl.uniform1f(u.uZooms, zooms ? 1 : 0);
  gl.uniform1f(u.uGrownAll, zooms ? Math.expm1(Math.abs(zAll)) : 0);
  gl.uniform1f(u.uFromSharp, averaged ? 0 : 1);
  gl.uniform1f(u.uDpr, dpr);
  gl.uniform2f(u.uPivot, 0.5 * gW + (zoomAbout ? zoomAbout[0] : 0), 0.5 * gH + (zoomAbout ? zoomAbout[1] : 0));
  gl.uniform1fv(u.uGrown, zoomGrowth(z0, z1, grown));
  if (slides) gl.uniform4fv(u.uWay, deepWay(G.deep, X, tau0, tau1, way));
}
