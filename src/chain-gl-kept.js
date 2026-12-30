// chain-gl-kept.js — the two pictures before the one in hand, kept for the exposure of a flick.
//
// A moving picture of the hyperbolic plane is averaged from one sharp one, its own: every moment of the exposure is read
// where its place stands now (chain-gl.js, runPlannedBlur). In a flick that is up to two steps away, and there the picture
// may have nothing of what was seen. Past the window, where the half-plane, the strip and a disc that is zoomed into go on:
// what came from there was left out, and the wedges by the window's edges were as sharp as at rest beside a middle that was
// not. And in the last few pixels of a disc, where what is laid tile by tile goes out into the ground: that dark ring,
// four pixels wide at rest, was drawn over the print a step wide. The Jets had the same (his note of Wed 23 Dec 2026, 23:08:
// "the black areas end up being filled with some traces of liquid", fluid-hyp-source.js); these prints had kept it.
// (3333 at 350 px a picture beside the mean of pictures drawn sharp at each moment, Sun 27 Dec 2026: the Quotient too dark by
// up to 11 % of white in the disc, and off by up to 29 % on the half-plane.) What is laid by strands, Voronoi, the Pebbles and
// the figures, ends in no such ring since that day: its ground has the print's own light there (chain-gl-rim.js), and such a
// picture is read up to its rim.
//
// But what was seen then was drawn then: in the picture before this one, and in the one before that. So while the picture goes
// fast those two are kept. The exposure's moments fall into this step and the one before it, and each step has two
// pictures, the one that it began with and the one that it ended with. A moment is read from that one of the two which has its place
// about as large as it was seen: the pattern is rigid, and the step's own motion says where a place of the one stands in the other.
// (The Jets draw their one picture as it stood in the middle of the way, and wider than the window. Here that would be the tiles
// walked, and each painter asked, for a moment and a window that nobody sees.)
//
// The passes are those of every exposure, but the other way round: the pictures are first drawn out over the part of the way that
// one moment stands for, by the pass that the shutter has for that chart, and the moments of the whole way are laid by the last.
// (With the long way first a pixel by the window's edge has none of that part from past it, and every one of its moments is drawn
// out over half: a comb of thin lines on the band.) A moment is read where the place stands that it began with, and its picture is
// drawn out from there toward now. In the picture that the step ended with that is the farthest place of its part: where the window
// has it, it has the whole.
//
// That part is drawn in two short passes too, for n + m reads lay n * m taps: on the band a place far from the middle goes six times as
// far as the hand and more, 2,200 px where that goes 350, and in one pass the taps stood 5 px apart there: each was seen in a thin line.
//
// Each picture is drawn out along the step that it is read for, so twice: with the step that it ends, and with the one that it
// begins. On the band each step of a hand is a motion of its own, for the picture stays upright, and a picture that was drawn out
// along the other step was off by a third of white beside the still points of the slide.
//
// The first frame of a flick has none before it and is averaged from its own. A zoom has another chart in every picture, and
// goes as every slower picture does.
//
// All of it is laid with one pixel to each css px, and a pass more brings it to the screen: across its way a flick is a css px softer
// than a slow picture. Its moments stand far from each other, and in up to four pictures: with all the pixels of an iPad's screen that
// was dearer by up to nine ms than the two passes of a slow picture (Mon 28 Dec 2026, on an M4), and is cheaper than those now.
//
// Past 16 times the same is done by the places of the camera that the picture has there (chain-gl-deep.js), by a program of its own.

import { ENCODE_PREMUL_GLSL, GLSL_HEAD, LAB_APPLY_GLSL } from './gl-utils.js';
import { RADIAL_GLSL, RADIAL_UNITS_GLSL, STRIP_SLIDE_GLSL, bindRadialUniform } from './radial-chart.js';
import { exposureWeights } from './exposure.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { fadeZ } from './chain-gl-insts.js';
import { discTravelAt, genExp4, uhpMob4 } from './chain-gl-geom.js';
import { UHP_ID, BAND_ID } from './chart-ids.js';
import { DEEP_PLACES_GLSL, bindDeepPlaces, deepMotion } from './chain-gl-deep.js';

/**
 * From how long a step on, css px, a picture is kept and the ones before it are read: there the exposure's soft end is whole, and reaches two steps back. As
 * the picture's middle goes (stepAtMiddle): the farthest place of the strip goes hundreds of px under a slow hand, and a slow picture has its own pixels, all of them.
 * And down to how short a one, once a flick is on: a hand that goes at about the first pace has steps on either side of it, and each time that it is under it the
 * window's edges would be sharp for three pictures, until there are two before the one in hand again.
 */
export const FLICK_PX = 24, STAYS_PX = 16;
/**
 * How far a step takes the middle of the picture, css px. A disc that is zoomed into by its rim has its own middle out of the window, and that goes ten and thirty times as far as what is seen: there it is the place in the window's middle, or the
 * one nearest to it. (By the disc's own a hand of two px a picture was a flick there, and each of its pictures a css px softer for it. The Weave of 3333 at 10 times, 14 px a picture: 0.95 off its truth in L*, for 0.15 by the shutter of a slow one.)
 */
export function stepAtMiddle(G, { X, step }) {
  const own = 2 * Math.hypot(X.br, X.bi) * step * G.originScale;
  if (G.deep || G.chartId === UHP_ID || G.chartId === BAND_ID) return own;
  const x = (0.5 * G.W - G.cx) / G.Rpx, y = (G.cy - 0.5 * G.H) / G.Rpx, far = Math.hypot(x, y), k = Math.min(1, 0.995 / far);
  // (as fast as it goes there: a long step leads a place round, and the middle of a long one comes less far than it went)
  return far > 0.1 ? 1e3 * discTravelAt(G, genExp4(X, 1e-3 * step), k * x, k * y) : own;
}
/** The moments that are laid over the exposure, each picture drawn out over what lies between two of them. (An even number: exposure.js, exposureWeights.) */
export const KEPT_MOMENTS = 16;

/** The pass, by the places of a kind of picture (`places`: its functions placeAt, drawnAt, moved, outAt, isPastRim and coverAt, and what they are told). */
const keptFs = (places) => `${GLSL_HEAD}uniform sampler2D uSrc;      // this frame's picture, with which its step ended, as light
uniform sampler2D uBegun;                            // the one before it, with which this step began: both drawn out along this step
uniform sampler2D uEnded;                            // that one again, with which the step before ended
uniform sampler2D uBefore;                           // … and the one before that, with which it had begun: both drawn out along that step
uniform int uPictures;                               // how many of the three pictures there are; 0: the first is copied as it is
uniform float uFlip;                                 // … and stands on its head
uniform int uPast;                                   // the first of the moments that fall into the step before
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uShown;                                // onto the canvas, so many of its px to a css px; 0: into a picture of light
uniform vec4 uGo[${2 * KEPT_MOMENTS}];               // to where the place that a pixel showed as each moment began stands in the picture that its step ended with, and in the one that it began with
uniform float uLight[${KEPT_MOMENTS}];
uniform vec2 uFadeZ;                                 // from where to where its print goes out toward the rim, by the third coordinate of a place; 0: it does not
out vec4 o;
${ENCODE_PREMUL_GLSL}${places}
// (how much a place counts as print: 1, but in the ring by a disc's rim in which the print goes out into the ground. How much of the ground is seen there no
// formula says: a pixel of it holds many tiles, laid one over another. So as soon as the print begins to go it counts for little)
float printAt(vec2 p) {
  if (uFadeZ.y <= 0.0) return 1.0;
  float left = 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, outAt(p));
  return left * left * left * left;
}
vec4 exposed(vec2 css, vec4 now) {
  vec2 w = placeAt(css);
  float own, size, sum = 0.0;
  drawnAt(w, own);
  vec4 light = vec4(0.0);
  for (int i = 0; i < ${KEPT_MOMENTS}; i++) {
    // (the newer of the step's two pictures, where it has the place about as large as it was seen, a third larger or a quarter smaller at the most; or else the one
    // that comes nearer to that. What stands far smaller there is mostly its lines, a pixel wide at any size, and dark)
    bool past = i >= uPast;
    vec2 at = vec2(0.0);
    float least = 1e9, part = 0.0;
    int from = -1;
    for (int k = 0; k < 2; k++) {
      if (k + (past ? 2 : 1) > uPictures) break;
      vec2 there = moved(uGo[2 * i + k], w), seenAt = drawnAt(there, size);
      if (size <= 0.0) continue;
      float off = max(size / own, own / size);
      if (off < least) { least = off; at = seenAt / uCssSize; part = uLight[i] * printAt(there); from = k; }
      if (off < 1.32) break;
    }
    if (from < 0) continue;
    light += part * (past ? (from == 0 ? texture(uEnded, at) : texture(uBefore, at)) : from == 0 ? texture(uSrc, at) : texture(uBegun, at));
    sum += part;
  }
  // (and the ring itself stays as it stands now)
  return sum > 1e-4 ? mix(now, light / sum, printAt(w)) : now;
}
void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv, css = uv * uCssSize;
  o = texture(uSrc, uFlip > 0.5 ? vec2(uv.x, 1.0 - uv.y) : uv);
  if (uPictures > 0 && !isPastRim(css)) o = exposed(css, o);
  // (a round chart is cut at its rim as the other shutters cut it)
  if (uShown > 0.0) o = encodePremul(o) * coverAt(css);
}`;

export const KEPT_FS = keptFs(`uniform int uChart;
uniform vec3 uRound;                                 // a round chart's middle, or the strip's, css px from the lower left corner; its rim's radius
uniform vec2 uStraight;                              // how high the half-plane's rim lies, and how many px a unit has there and on the strip
${LAB_APPLY_GLSL}${RADIAL_GLSL}${RADIAL_UNITS_GLSL}${STRIP_SLIDE_GLSL}
// (a place is a point of the upper half-plane for the two straight charts, and of the unit disc for the round ones. On a tube's ring it is the place in the picture, in the rim's radii: that turns about its middle and does nothing
// else, and far round, twenty units on, a card has no digit left of a place in the disc)
bool isStraight() { return uChart == 1 || uChart == 4; }
bool isUpright() { return uCssSize.y > uCssSize.x; }
bool turnsOnly() { return uChart == 5 && isRing(); }
vec2 moved(vec4 m, vec2 p) {
  if (turnsOnly()) return slidOnStrip(m, p);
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
  if (turnsOnly()) return k;
  k *= min(1.0, 0.999 / max(1e-6, length(k)));
  if (uChart == 5) { vec3 q = radialToQ(k); return q.xy / (1.0 + q.z); }
  return uChart == 2 ? k / (1.0 + sqrt(1.0 - dot(k, k))) : k;
}
// (where a place is drawn, css px, and how large: px to the plane's unit, by the measure of chart.js, projectInto, but for a factor that the whole chart has.
// 0: past the rim, or outside of the window)
vec2 drawnAt(vec2 p, out float size) {
  float s = dot(p, p), below = max(1e-7, 1.0 - s);
  vec2 css;
  if (uChart == 1) {
    css = vec2(uRound.x, uStraight.x) + p * uStraight.y;
    size = p.y;
  } else if (uChart == 4) {
    vec2 z = vec2(0.5 * log(max(1e-20, s)), atan(-p.x, p.y)) * uStraight.y;
    css = uRound.xy + (isUpright() ? vec2(-z.y, z.x) : z);
    size = p.y * inversesqrt(max(1e-20, s));
  } else if (turnsOnly()) {
    css = uRound.xy + p * uRound.z;
    size = 1.0;
  } else if (uChart == 5) {
    vec3 q = vec3(2.0 * p, 1.0 + s) / below;
    vec2 k = radialFromQ(q), two = radialUnits(q).xy;
    css = uRound.xy + k * uRound.z;
    size = dot(k, k) < 1.0 ? sqrt(two.x * two.y) : 0.0;
  } else {
    css = uRound.xy + (uChart == 2 ? 2.0 * p / (1.0 + s) : p) * uRound.z;
    size = uChart == 2 ? pow(below / (1.0 + s), 1.5) : below;
  }
  vec2 room = min(css, uCssSize - css);
  if (min(room.x, room.y) < 0.0) size = 0.0;
  return css;
}
float outAt(vec2 p) { float s = dot(p, p); return (1.0 + s) / max(1e-7, 1.0 - s); }
float coverAt(vec2 css) { return isStraight() ? 1.0 : clamp(0.5 - (length(css - uRound.xy) - uRound.z) * max(1.0, uShown), 0.0, 1.0); }`);

/** The same past 16 times, by the camera's own places. */
export const KEPT_DEEP_FS = keptFs(`${DEEP_PLACES_GLSL}
vec2 turned(vec2 css) { return vec2(css.x, uCssSize.y - css.y); }
bool isPastRim(vec2 css) { return deepDistRimAt(turned(css), uCssSize) > 0.5; }
vec2 placeAt(vec2 css) { return deepPlaceAt(asRim(turned(css))); }
vec2 moved(vec4 m, vec2 p) { return deepMoved(m, p); }
vec2 drawnAt(vec2 p, out float size) {
  vec2 css = turned(deepShownAt(p, size)), room = min(css, uCssSize - css);
  if (min(room.x, room.y) < 0.0) size = 0.0;
  return css;
}
float outAt(vec2 p) { float k; deepShownAt(p, k); return 1.0 / max(1e-9, uDeepRim.y * k) - 1.0; }
float coverAt(vec2 css) { return clamp(0.5 - deepDistRimAt(turned(css), uCssSize) * max(1.0, uShown), 0.0, 1.0); }`);

/**
 * The ways of a frame's exposure, for the shader: `go`, to where the place that a pixel showed as each of the moments began stands in the picture that its step ended with,
 * and in the one that it began with; and `light`, what each moment weighs. → the first of the moments that fall into the step before
 *   G        the chart
 *   motion   the step's: X, its flow a second, and `step`, how many of them it took
 *   plan     the exposure: `span` seconds of that step and `steps` as many (chain-gl-geom.js, resolveBlurPlan)
 *   before   the step before: { X, step, part }, `part` the time that one of its moments stood for. Past this step the way is that one's, as it came: a hand that meets a
 *            wall goes a third as far in this step as in that one, and the light of both is in the picture. But its pictures are drawn out over `part`, so no two moments
 *            stand further apart there; and no further than it goes. null: it is not known, and the way goes on as this one came
 */
export function layMoments(G, motion, plan, before, { go, light }) {
  const straight = G.chartId === UHP_ID || G.chartId === BAND_ID, along = (X, t) => (G.deep ? deepMotion(G.deep, X, t) : straight ? uhpMob4(X, t, G.cosA, G.sinA) : genExp4(X, t));
  const steps = plan.steps || 1, reach = plan.span * steps, slower = before && reach > motion.step ? Math.min(1, before.part * KEPT_MOMENTS / reach, before.step / (reach - motion.step)) : 1;
  let past = KEPT_MOMENTS;
  for (let i = KEPT_MOMENTS - 1; i >= 0; i--) {
    const t = (i + 1) / KEPT_MOMENTS * reach, beyond = !!before && t > motion.step * (1 + 1e-9), of = beyond ? before : motion, u = beyond ? (t - motion.step) * slower : t;
    if (beyond) past = i;
    go.set(along(of.X, u), 8 * i);
    go.set(along(of.X, u - of.step), 8 * i + 4);
  }
  exposureWeights(KEPT_MOMENTS, steps - 1, 1, light);
  return past;
}

/** How many taps each of the two passes has that draw a picture out over one moment's part of the way: enough that no two stand further apart than TAP_PITCH_PX where a place goes twice as far as the plan's (chain-gl-geom.js, bandMaxTravelPx: by the ends of the way, at some places of the window). */
export function tapsOut({ stepPx, steps = 1 }) {
  const all = 2 * stepPx * steps / KEPT_MOMENTS / TAP_PITCH_PX, most = (n) => Math.max(2, Math.min(FLOW_MAX_TAPS, Math.ceil(n))), n1 = most(Math.sqrt(all));
  return [n1, most(all / n1)];
}

/** How many px across one of these pictures is, for a canvas of `px` with `dpr` to a css px: one to each, and no more than the canvas has. */
const cssPx = (px, dpr) => Math.max(1, Math.round(px / Math.max(1, dpr)));

/**
 * o: { gl()             the pane's context
 *      begin            chain-gl.js, beginBlurPass: a pass over the whole of a picture
 *      fit(T, w, h)     a picture kept as light, w x h: T itself, or made anew at another size
 *      programs, deepPrograms   programs-ahead.js, of KEPT_FS and, past 16 times, of KEPT_DEEP_FS }
 * What a picture shows (`seen`): { key: a name for all but its pose, G, W, H, and of one that ends in a ring of bare ground by its rim sceneR, how far out its print goes }.
 */
export function createKeptPictures({ gl: context, begin, fit, programs, deepPrograms = programs }) {
  // The last picture as it was drawn, with its step; the two of that step, drawn out along it; room for the two of this step; for what the moments come to, and for what is under way; and how many pictures of this flick there were.
  let last = null, ended = null, before = null, begun = null, drawn = null, laid = null, have = 0, asked = false;
  const ways = { go: new Float32Array(8 * KEPT_MOMENTS), light: new Float32Array(KEPT_MOMENTS) };
  const program = (G) => ((G.deep ? deepPrograms : programs).ask() || [])[0] || null;
  // (past 16 times the chart is the camera's: one that a zoom has moved has other places)
  const nameOf = ({ key, G, W, H }, w, h) => [key, W, H, w, h, G.chartId, ...(G.deep ? [G.deep.mode, G.deep.logZ, G.deep.nx, G.deep.ny, G.deep.h0Px, G.deep.vRefPx] : [G.cx, G.cy, G.Rpx, G.S, G.y0, G.uhpAngle, G.rk, G.ra])].join('|');

  /** Draw with the four pictures into what the program was begun for. What else it is told is told before. */
  function draw(u, textures) {
    const gl = context();
    [u.uSrc, u.uBegun, u.uEnded, u.uBefore].forEach((name, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
      gl.uniform1i(name, unit);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const unit of [3, 2, 1, 0]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, null); }
  }
  function beginInto(src, to, { G, W, H }, shown) {
    const gl = context(), u = begin(program(G), src, to.fbo, to.w, to.h, { gW: W, gH: H });
    gl.uniform1f(u.uShown, shown);
    if (G.deep) bindDeepPlaces(gl, u, G);
    else {
      gl.uniform1i(u.uChart, G.chartId);
      gl.uniform3f(u.uRound, G.cx, H - G.cy, G.Rpx);
    }
    return u;
  }
  /** The picture `src` (`flip`: it stands on its head) as it is, into another, or onto the canvas (`shown`: its px to a css px). */
  function copy(src, flip, to, seen, shown = 0) {
    const gl = context(), u = beginInto(src, to, seen, shown);
    gl.uniform1i(u.uPictures, 0);
    gl.uniform1f(u.uFlip, flip);
    draw(u, [src, src, src, src]);
  }
  const fitAll = (w, h, dpr) => { [last, ended, before, begun, drawn, laid] = [last, ended, before, begun, drawn, laid].map((T) => fit(T, cssPx(w, dpr), cssPx(h, dpr))); };

  /**
   * The exposure of a frame, onto the canvas `to` ({ fbo, w, h }; `dpr`: its px to a css px), from its picture `src` ({ tex, flip: it stands on its head }) and from those before it; and its picture stays for the two that come after it.
   * → { moments: how many there are in it, taps: the most that a pass has }. pass(tex, to, back, taps, phase): the shutter's pass of that chart, so many taps back over so many seconds of this step's way. Only where it is a flick's (isFlick).
   */
  function expose(to, src, seen, motion, plan, dpr, pass) {
    const gl = context(), { G, H } = seen, { X, step } = motion, name = nameOf(seen, to.w, to.h), z = seen.sceneR > 0 ? fadeZ(G, seen.sceneR) : null;
    const part = plan.span * (plan.steps || 1) / KEPT_MOMENTS, [n1, n2] = tapsOut(plan), drawOut = (tex, out) => { pass(tex, laid, part / n2, n1, 0.5); pass(laid.tex, out, part, n2, 0); };
    fitAll(to.w, to.h, dpr);
    if (have && last.name !== name) have = 0;
    const past = layMoments(G, motion, plan, have ? last : null, ways);
    if (have) drawOut(last.tex, begun);
    copy(src.tex, src.flip, last, seen);
    drawOut(last.tex, drawn);
    const u = beginInto(drawn.tex, laid, seen, 0);
    gl.uniform1i(u.uPictures, 1 + have);
    gl.uniform1i(u.uPast, past);
    gl.uniform1f(u.uFlip, 0);
    if (!G.deep) {
      gl.uniform2f(u.uStraight, H - G.y0, G.S);
      bindRadialUniform(gl, u, G);
    }
    gl.uniform2f(u.uFadeZ, ...(z || [0, 0]));
    gl.uniform4fv(u.uGo, ways.go);
    gl.uniform1fv(u.uLight, ways.light);
    draw(u, [drawn.tex, (have ? begun : drawn).tex, (have ? ended : drawn).tex, (have > 1 ? before : drawn).tex]);
    copy(laid.tex, 0, to, seen, dpr);

    [ended, before, drawn, begun] = [drawn, begun, ended, before];
    have = Math.min(2, have + 1);
    Object.assign(last, { name, X: { k: X.k, br: X.br, bi: X.bi }, step, part });
    return { moments: KEPT_MOMENTS * n1 * n2, taps: Math.max(KEPT_MOMENTS, n1, n2) };
  }

  return {
    expose,
    /** Is a picture whose step takes its middle so many css px one of a flick, as the ones before it stand? And is the program there, for a chart of the geometry G. */
    isFlick: (px, G) => px >= (have ? STAYS_PX : FLICK_PX) && !!program(G),
    /** What comes next does not follow on the pictures that are kept: it rests, or is drawn otherwise. */
    forget() { have = 0; },
    /** At rest, on a screen of w x h: the program begun and room made, for a frame that moves makes nothing. */
    prepare(w, h, dpr) { asked = true; programs.ask(); fitAll(w, h, dpr); },
    /** Is that program on its way? */
    isComing: () => asked && programs.ask() === null,
    /** The context is gone, and all that stood on it. */
    lost() { last = ended = before = begun = drawn = laid = null; have = 0; asked = false; programs.forget(); deepPrograms.forget(); },
  };
}
