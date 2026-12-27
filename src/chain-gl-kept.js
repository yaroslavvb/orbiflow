// chain-gl-kept.js — the two pictures before the one in hand, kept for the exposure of a flick.
//
// A moving picture of the hyperbolic plane is averaged from one sharp one, its own: every moment of the exposure is read
// where its place stands now (chain-gl.js, runPlannedBlur). In a flick that is up to two steps away, and there the picture
// may have nothing of what was seen. Past the window, where the half-plane, the strip and a disc that is zoomed into go on:
// what came from there was left out, and the wedges by the window's edges were as sharp as at rest beside a middle that was
// not. And in the last few pixels of a disc, where what is laid tile by tile goes out into the ground: that dark ring,
// five pixels wide at rest, was drawn over the print a step wide. The Jets had the same (his note of Wed 23 Dec 2026, 23:08:
// "the black areas end up being filled with some traces of liquid", fluid-hyp-source.js); these prints had kept it.
// (3333 at 350 px a picture beside the mean of pictures drawn sharp at each moment, Sun 27 Dec 2026: the Quotient too dark by
// up to 11 % of white in the disc, and off by up to 29 % on the half-plane.)
//
// But what was seen then was drawn then: in the picture before this one, and in the one before that. So while the picture goes
// fast those two are kept, half as large, and each moment is read from the newest of the three that has its place: the pattern
// is rigid, and one motion says for all of it where a place stands in another picture. And beyond the last step the exposure
// follows the step before it as that one came.
//
// The first frame of a flick has none before it, and a zoom has another chart in every picture: these are averaged from their
// own picture, as every slower one is.

import { GLSL_HEAD, LAB_APPLY_GLSL } from './gl-utils.js';
import { RADIAL_GLSL, bindRadialUniform } from './radial-chart.js';
import { projectInto } from './chart.js';
import { exposureWeights } from './exposure.js';
import { fadeZ } from './chain-gl-insts.js';
import { genExp4, psuMul4, uhpMob4 } from './chain-gl-geom.js';
import { UHP_ID, BAND_ID } from './chart-ids.js';

/** From how long a step on, css px, a picture is kept and the ones before it are read: there the exposure's soft end is whole, and reaches two steps back. */
export const FLICK_PX = 24;
/** The moments that the first pass lays over the exposure; the second fills what lies between them. (An even number: exposure.js, exposureWeights.) */
export const KEPT_MOMENTS = 16;
/** Within so many css px of the rim what a picture has is not read, where an older one has the place farther in: its tiles are a pixel or two there. */
const RIM_PX = 8;

export const KEPT_FS = `${GLSL_HEAD}uniform sampler2D uSrc;      // this frame's picture, as light
uniform sampler2D uOne;                              // the one before it
uniform sampler2D uTwo;                              // … and the one before that
uniform int uPictures;                               // how many of the three there are; 0: the first is copied as it is
uniform float uSrcFlipY;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform int uChart;
uniform vec3 uRound;                                 // a round chart's middle, or the strip's, css px from the lower left corner; its rim's radius
uniform vec2 uStraight;                              // how high the half-plane's rim lies, and how many px a unit has there and on the strip
uniform float uWhole;                                // how near the rim a picture has the plane whole, css px
uniform vec2 uFadeZ;                                 // from where to where its print goes out toward the rim, by the third coordinate of a place; 0: it does not
uniform vec3 uGround;                                // … and into what
uniform vec4 uGo[${3 * KEPT_MOMENTS}];               // to where the place that a pixel showed at each moment stands in this picture, in the one before it, and in the one before that
uniform float uLight[${KEPT_MOMENTS}];
out vec4 o;
${LAB_APPLY_GLSL}${RADIAL_GLSL}
// (a place is a point of the upper half-plane for the two straight charts, and of the unit disc for the round ones)
bool isStraight() { return uChart == 1 || uChart == 4; }
bool isUpright() { return uCssSize.y > uCssSize.x; }
vec2 moved(vec4 m, vec2 p) {
  if (!isStraight()) return labApply(m, p);
  vec2 below = vec2(m.z * p.x + m.w, m.z * p.y);
  return vec2(dot(vec2(m.x * p.x + m.y, m.x * p.y), below), p.y) / max(1e-20, dot(below, below));
}
bool isPastRim(vec2 css) {
  vec2 from = css - uRound.xy;
  if (uChart == 1) return css.y <= uStraight.x;
  if (uChart == 4) return abs(isUpright() ? from.x : from.y) >= 1.5706 * uStraight.y;
  return length(from) > 1.02 * uRound.z;
}
vec2 placeAt(vec2 css) {
  if (uChart == 1) return (css - vec2(uRound.x, uStraight.x)) / uStraight.y;
  if (uChart == 4) {
    vec2 z = (isUpright() ? vec2(css.y - uRound.y, uRound.x - css.x) : css - uRound.xy) / uStraight.y;
    return exp(z.x) * vec2(-sin(z.y), cos(z.y));
  }
  vec2 k = (css - uRound.xy) / uRound.z;
  k *= min(1.0, 0.999 / max(1e-6, length(k)));
  if (uChart == 5) { vec3 q = radialToQ(k); return q.xy / (1.0 + q.z); }
  return uChart == 2 ? k / (1.0 + sqrt(1.0 - dot(k, k))) : k;
}
// (where a place is drawn, css px, and how far inside of the rim that is: under nought past it, and outside of the window)
vec2 drawnAt(vec2 p, out float inside) {
  vec2 css;
  if (uChart == 1) {
    css = vec2(uRound.x, uStraight.x) + p * uStraight.y;
    inside = p.y * uStraight.y;
  } else if (uChart == 4) {
    vec2 z = vec2(0.5 * log(max(1e-20, dot(p, p))), atan(-p.x, p.y)) * uStraight.y;
    css = uRound.xy + (isUpright() ? vec2(-z.y, z.x) : z);
    inside = 1.5707963 * uStraight.y - abs(z.y);
  } else {
    float s = dot(p, p);
    vec2 k = uChart == 5 ? radialFromQ(vec3(2.0 * p, 1.0 + s) / max(1e-7, 1.0 - s)) : uChart == 2 ? 2.0 * p / (1.0 + s) : p;
    css = uRound.xy + k * uRound.z;
    inside = (1.0 - length(k)) * uRound.z;
  }
  vec2 room = min(css, uCssSize - css);
  if (min(room.x, room.y) < 0.0) inside = -1.0;
  return css;
}
// (how far a print that goes out toward the rim has gone at a place: 1, all of it is the ground)
float goneAt(vec2 p) {
  float s = dot(p, p);
  return uFadeZ.y > 0.0 ? smoothstep(uFadeZ.x, uFadeZ.y, (1.0 + s) / max(1e-7, 1.0 - s)) : 0.0;
}
vec2 ownWay(vec2 uv) { return uSrcFlipY > 0.5 ? vec2(uv.x, 1.0 - uv.y) : uv; }
void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv, css = uv * uCssSize;
  o = texture(uSrc, ownWay(uv));
  if (uPictures == 0 || isPastRim(css)) return;
  vec2 w = placeAt(css);
  float own, inside;
  drawnAt(w, own);
  // (a pixel by the rim itself is read from no farther in than it lies, but where it is known how the print goes out there)
  float enough = uFadeZ.y > 0.0 ? uWhole : min(uWhole, own - 0.01), sum = 0.0;
  vec4 light = vec4(0.0), ground = vec4(uGround, 1.0);
  for (int i = 0; i < ${KEPT_MOMENTS}; i++) {
    vec2 at = vec2(0.0);
    float most = 0.0, gone = 0.0;
    int from = -1;
    for (int k = 0; k < uPictures; k++) {
      vec2 there = moved(uGo[3 * i + k], w), seenAt = drawnAt(there, inside);
      if (inside > most) { most = inside; at = seenAt / uCssSize; gone = goneAt(there); from = k; }
      if (inside >= enough) break;
    }
    if (from < 0) continue;
    vec4 seen = from == 0 ? texture(uSrc, ownWay(at)) : from == 1 ? texture(uOne, at) : texture(uTwo, at);
    // (the print's own light, by as much of it as was there. What goes to the rim whole, a stone at infinity, comes to no more than white)
    light += uLight[i] * clamp(seen - gone * ground, vec4(0.0), vec4(1.0 - gone));
    sum += uLight[i] * (1.0 - gone);
  }
  if (sum > 1e-4) o = mix(light / sum, ground, goneAt(w));
}`;

const at = [0, 0, 0];
/** How near the rim, css px, a picture has the plane whole, whose print goes out from `z` on (fadeZ). */
function wholeTo(G, z) {
  if (!z) return RIM_PX;
  projectInto(G, [Math.sqrt(z[0] * z[0] - 1), 0, z[0]], at);
  return Math.max(RIM_PX, G.Rpx - (at[0] - G.cx));
}

/** Two motions of the half-plane, one after the other: b first. */
const uhpMul4 = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3]];

/**
 * The ways of a frame's exposure, for the shader: `go`, to where the place that a pixel showed at each of the moments stands in the picture of now, in the one
 * before it, and in the one before that (each told from the pixel itself: by way of the first of them, far out by the rim, a card's seven digits are gone); and
 * `light`, what each moment weighs.
 *   G        the chart
 *   motion   the step's: X, its flow a second, and `step`, how many of them it took
 *   plan     the exposure: `span` seconds of that step and `steps` as many (chain-gl-geom.js, resolveBlurPlan); stepPx, how far that is
 *   before   the step before: { X, step, pace }, the last in px a second. Past this step the way is that one's, at this one's pace, so that the moments stand as far apart
 * Gives how long the exposure is, in seconds.
 */
export function layMoments(G, motion, plan, before, { go, light }) {
  const straight = G.chartId === UHP_ID || G.chartId === BAND_ID, by = straight ? uhpMul4 : psuMul4;
  const along = (X, t) => (straight ? uhpMob4(X, t, G.cosA, G.sinA) : genExp4(X, t));
  const { X, step } = motion, steps = plan.steps || 1, reach = plan.span * steps, faster = plan.stepPx / plan.span / before.pace, all = along(X, step), allBefore = along(before.X, -before.step);
  for (let i = 0; i < KEPT_MOMENTS; i++) {
    const t = (i + 0.5) / KEPT_MOMENTS * reach, u = Math.min(before.step, (t - step) * faster);
    const ways = t <= step ? [along(X, t), along(X, t - step), by(allBefore, along(X, t - step))] : [by(all, along(before.X, u)), along(before.X, u), along(before.X, u - before.step)];
    ways.forEach((m, k) => go.set(m, 4 * (3 * i + k)));
  }
  exposureWeights(KEPT_MOMENTS, steps - 1, 1, light);
  return reach;
}

/**
 * o: { gl()             the pane's context
 *      begin            chain-gl.js, beginBlurPass: a pass over the whole of a picture
 *      fit(T, w, h)     a picture kept as light, w x h: T itself, or made anew at another size
 *      programs         programs-ahead.js, of KEPT_FS }
 * What a picture shows (`seen`): { key: a name for all but its pose, G, W, H, and of one that is laid tile by tile sceneR, how far out its tiles go, and
 * ground, as light }.
 */
export function createKeptPictures({ gl: context, begin, fit, programs }) {
  let one = null, two = null, have = 0;                  // the pictures before this one, the newer first, and how many of them are of this flick
  const ways = { go: new Float32Array(12 * KEPT_MOMENTS), light: new Float32Array(KEPT_MOMENTS) };
  const program = () => (programs.ask() || [])[0] || null;
  const nameOf = ({ key, G, W, H }) => [key, W, H, G.chartId, G.cx, G.cy, G.Rpx, G.S, G.y0, G.uhpAngle, G.rk, G.ra].join('|');

  /** Draw with the three pictures into `to`: { fbo, w, h }. What else the program is told is told before. */
  function draw(u, textures) {
    const gl = context();
    [u.uSrc, u.uOne, u.uTwo].forEach((name, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
      gl.uniform1i(name, unit);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const unit of [2, 1, 0]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, null); }
  }
  const beginInto = (p, src, to, { W, H }, flipped) => begin(p, src, to.fbo, to.w, to.h, { gW: W, gH: H, srcFlipY: flipped });

  /**
   * The moments of the frame's exposure into `to`, each from the newest picture that has its place. Gives how long the exposure is, in seconds, for the pass
   * that fills what lies between them; 0 where there is no picture before this one, or no program yet: then nothing is drawn.
   */
  function expose(to, src, flipped, seen, motion, plan) {
    const p = have && one.name === nameOf(seen) ? program() : null;
    if (!p) return 0;
    const gl = context(), { G, H } = seen, reach = layMoments(G, motion, plan, one, ways), z = seen.sceneR > 0 ? fadeZ(G, seen.sceneR) : null;
    const u = beginInto(p, src, to, seen, flipped);
    gl.uniform1i(u.uPictures, 1 + have);
    gl.uniform1i(u.uChart, G.chartId);
    gl.uniform3f(u.uRound, G.cx, H - G.cy, G.Rpx);
    gl.uniform2f(u.uStraight, H - G.y0, G.S);
    bindRadialUniform(gl, u, G);
    gl.uniform1f(u.uWhole, wholeTo(G, z));
    gl.uniform2f(u.uFadeZ, ...(z || [0, 0]));
    gl.uniform3f(u.uGround, ...(z ? seen.ground : [0, 0, 0]));
    gl.uniform4fv(u.uGo, ways.go);
    gl.uniform1fv(u.uLight, ways.light);
    draw(u, [src, one.tex, have > 1 ? two.tex : one.tex]);
    return reach;
  }

  /** This frame's picture stays for the two that come after it, on a screen of w x h. */
  function keep(src, flipped, seen, motion, plan, w, h) {
    const p = program();
    if (!p) { have = 0; return; }
    const gl = context(), name = nameOf(seen), { X, step } = motion, now = fit(two, w >> 1, h >> 1);
    const u = beginInto(p, src, now, seen, flipped);
    gl.uniform1i(u.uPictures, 0);
    draw(u, [src, src, src]);
    have = have && one.name === name ? 2 : 1;
    two = one;
    one = Object.assign(now, { name, X: { k: X.k || 0, br: X.br || 0, bi: X.bi || 0 }, step, pace: plan.stepPx / plan.span });
  }

  return {
    expose, keep,
    /** What comes next does not follow on the pictures that are kept: it rests, or is drawn otherwise. */
    forget() { have = 0; },
    /** At rest, on a screen of w x h: the program begun and room made, for a frame that moves makes nothing. */
    prepare(w, h) { programs.ask(); one = fit(one, w >> 1, h >> 1); two = fit(two, w >> 1, h >> 1); },
    /** The context is gone, and all that stood on it. */
    lost() { one = two = null; have = 0; programs.forget(); },
  };
}
