// blur3.js — 3D figure motion-blur shutter (K-moment accumulation + hull motion gather).
// Draws K camera moments through the exposure (at full size for K=1, or in small FBOs for K>=2, whose size
// is the card's: plan-surface.js), then gathers them along screen-space motion vectors rendered by HULL_VS/HULL_FS.

import { GLSL_HEAD, QUAD_VS, SRGB_GLSL, bindTex2D, setTexParams } from './gl-utils.js';
import { momentSize } from './plan-surface.js';
import { exposureWeights } from './exposure.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';

const DMAX = 1024;      // max encoded motion displacement (16-bit signed: 1/32 px resolution)
export const MOST = 6;  // max moments per exposure
export const MAX_TAPS = 32; // max gather taps per moment, of several
export const FINE_TAPS = 64; // and of one moment that is drawn as fine as the canvas

/**
 * How many reads one picture as fine as the canvas is smeared with along `far` canvas px of its way, on a screen with `dense` of them to a CSS pixel: 0.8 CSS px apart, and where the way is
 * long as far apart as the moments of every shutter of the page (exposure-spacing.js). 0: it is longer than that, and takes several moments.
 */
export function fineTaps(far, dense) {
  const px = far / dense;
  return px > TAP_PITCH_PX * FINE_TAPS ? 0 : Math.max(12, Math.min(FINE_TAPS, Math.ceil(px / 0.8)));
}

/** How many half-steps cover one K-th moment's hull without chord sagitta leaving its silhouette outside waySmall. */
export function momentHullParts(K, angleRad) {
  return K > 0 && angleRad / K > 0.05 ? 2 : 1;
}

/** How many local hull segments cover a K-moment camera turn without chord sagitta leaving tips outside wayFbo. */
export function hullSegmentCount(K, angleRad, usePosePrev = false) {
  if (usePosePrev || !(K > 1)) return 1;
  if (!(angleRad > 0.05)) return K;
  return Math.max(K, Math.min(2 * K, Math.ceil(angleRad / 0.05)));
}

/** Gather taps needed to sample one K-th segment of `sum` without aliasing between adjacent moments. */
export function gatherTapCount(baseTaps, travelPx, K, small, srcW, dstW) {
  const base = Math.max(4, Math.min(MAX_TAPS, baseTaps | 0));
  if (!small || !(K >= 2) || !(travelPx > 0) || !(dstW > 0)) return base;
  const segTexels = (travelPx / K) * (Math.max(1, srcW) / dstW);
  return Math.max(base, Math.min(MAX_TAPS, Math.ceil(segTexels * 1.25)));
}

/** Is a K-th of the way more pixels of a moment's picture, srcW wide, than the gather has taps for? They would then be seen one by one. */
export const tooSwift = (travelPx, K, srcW, dstW) => (travelPx / Math.max(1, K)) * (srcW / Math.max(1, dstW)) * 1.25 > MAX_TAPS;

const HULL_VS = `${GLSL_HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=4) in vec3 aPrevPos;
uniform mat4 uVP; uniform mat4 uVPs; uniform vec4 uBall; uniform vec4 uPrevBall; uniform float uBack; uniform vec3 uRight; uniform vec3 uUp; uniform vec2 uHalf; uniform float uStepScale; uniform float uOut;
out vec2 vD;
void main() {
  vec3 n = uBall.w > 0.0 ? aPos : aNrm, world = uBall.w > 0.0 ? uBall.xyz + uBall.w * aPos : aPos;
  // (uBack: so many of the way that it came by itself since the picture before; 0: the eye alone has moved)
  vec3 prevWorld = uBack > 0.0 ? mix(world, uBall.w > 0.0 ? uPrevBall.xyz + uPrevBall.w * aPos : aPrevPos, uBack) : world;
  vec4 a = uVP * vec4(world, 1.0), b = uVPs * vec4(prevWorld, 1.0);
  vD = (a.xy / a.w - b.xy / b.w) * uHalf * uStepScale;
  // Trailing surface side stretches back to prevWorld so the gather covers swept ground
  // (uOut: the normal points out of the figure, 1, or into it, -1. 0: these are the four corners of what a stretch of a sheet's border sweeps, and the normal's place has at which end of its way each is, 1 where it
  // was and -1 where it is)
  gl_Position = (uOut == 0.0 ? aNrm.x > 0.0 : uOut * dot(vec2(dot(n, uRight), dot(n, uUp)), vD) < 0.0) ? b : a;
}`;
/** A way of so many px, as the ink that the gather reads it from. */
export const WAY_GLSL = `
vec4 wayInk(vec2 d) {
  vec2 u = floor(clamp(d / ${DMAX}.0, -1.0, 1.0) * 32767.0 + 32768.5), hi = floor(u / 256.0), lo = u - hi * 256.0;
  return vec4(hi.x, lo.x, hi.y, lo.y) / 255.0;
}`;
const HULL_FS = `${GLSL_HEAD}in vec2 vD; out vec4 o;${WAY_GLSL}
void main() { o = wayInk(vD); }`;
/** The program that draws the ways of a figure's meshes, each point's from where the eye uVPs saw it to where uVP does. */
export const WAYS_PROGRAM = [HULL_VS, HULL_FS];
/** No way gone, as that ink: 32768 in each pair of bytes. */
export const NO_WAY = [128 / 255, 0, 128 / 255, 0];
/** The way at a pixel of the picture, from the small drawing of the ways (uSmall: so much smaller it is). */
export const WAY_ROUND_GLSL = `uniform highp sampler2D uWay; uniform vec2 uSmall;
vec2 wayAt(ivec2 p) {
  vec4 t = texelFetch(uWay, p, 0);
  vec2 u = floor(t.xz * 255.0 + 0.5) * 256.0 + floor(t.yw * 255.0 + 0.5);
  return (u - 32768.0) * (${DMAX}.0 / 32767.0);
}
// The longest way among the four points of the small drawing round this pixel: so the figure's own soft edge, a
// pixel beyond where its small drawing ends, is smeared with it.
vec2 wayRound(vec2 px) {
  ivec2 top = textureSize(uWay, 0) - 1, p0 = ivec2(floor(px * uSmall - 0.5));
  vec2 d = vec2(0.0);
  for (int k = 0; k < 4; k++) {
    vec2 di = wayAt(clamp(p0 + ivec2(k & 1, k >> 1), ivec2(0), top));
    if (dot(di, di) > dot(d, d)) d = di;
  }
  return d;
}`;
const FULL_VS = QUAD_VS;
/**
 * What is added up is the light that is seen: that of a moment's picture as it lies over the page's ground. Behind the canvas is that ground, and the browser lays the canvas over it in the screen's own
 * numbers. Until Thu 24 Dec 2026 the light of the canvas alone was added up, with how much of a pixel it had covered, and the ground was mixed into that as numbers: where a red rim passed over the bare
 * ground it was too dark by 40 to 50 of 255 at the outer end of its smear (found by the check of a drag beside the light of 72 sharp pictures).
 *   seen(t)        a pixel of the canvas (premultiplied, the screen's numbers) -> the light there over the ground, and how much of it the canvas covers
 *   asCanvas(s)    that light -> the pixel of the canvas that shows it, over the ground. What did not move is again what it was, a soft edge and an end that fades among it
 */
const SEEN = `uniform vec3 uGround;
vec4 seen(vec4 t) { return vec4(srgbToLin(t.rgb + (1.0 - t.a) * uGround), t.a); }
vec4 asCanvas(vec4 s) {
  float a = clamp(s.a, 0.0, 1.0);
  if (a <= 1e-4) return vec4(0.0);
  return vec4(clamp(linToSrgb(s.rgb) - (1.0 - a) * uGround, 0.0, 1.0), a);
}`;
const ADD_FS = `${GLSL_HEAD}uniform highp sampler2D uSrc; uniform float uMuch; out vec4 o;
${SRGB_GLSL}
${SEEN}
void main() { o = uMuch * seen(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0)); }`;
const PRESENT_FS = `${GLSL_HEAD}uniform highp sampler2D uSrc; uniform vec2 uInv; out vec4 o;
${SRGB_GLSL}
${SEEN}
void main() { o = asCanvas(texture(uSrc, gl_FragCoord.xy * uInv)); }`;
// uTap: what each read weighs, the latest first; uMuch: what they all weigh together.
// (and what a gather is told besides, and says: that of a globe that one sees into has the same, globe-shutter.js)
export const GATHER_HEAD = `${GLSL_HEAD}uniform highp sampler2D uSrc;
uniform vec2 uInv; uniform vec2 uSpan; uniform int uTaps; uniform float uTap[${FINE_TAPS}]; uniform float uMuch; uniform int uLinear; uniform int uEncode;
out vec4 o;
${SRGB_GLSL}
${SEEN}
${WAY_ROUND_GLSL}`;
const GATHER_FS = `${GATHER_HEAD}
void main() {
  vec2 px = gl_FragCoord.xy, d = wayRound(px);
  if (dot(d, d) < 0.0025) {
    vec4 t = texture(uSrc, px * uInv);
    // (what did not move in a picture of one moment is that picture, and goes through no light)
    if (uLinear == 0 && uEncode == 1) { o = t; return; }
    vec4 s = uMuch * (uLinear == 1 ? t : seen(t));
    o = uEncode == 1 ? asCanvas(s) : s;
    return;
  }
  vec4 lin = vec4(0.0);
  float n = float(uTaps);
  for (int i = 0; i < ${FINE_TAPS}; i++) {
    if (i >= uTaps) break;
    vec4 t = texture(uSrc, (px + mix(uSpan.x, uSpan.y, (float(i) + 0.5) / n) * d) * uInv);
    lin += uTap[i] * (uLinear == 1 ? t : seen(t));
  }
  o = uEncode == 1 ? asCanvas(lin) : lin;
}`;

/**
 * Frames first. const G = createGuard(); after every frame that follows a smeared one, by the clock:
 *   G.heed({ K, small }, late, apart)   that smeared frame had K moments (small: drawn small); the frame after it
 *                                       came late (a refresh or more was passed over) or on time, `apart` frames of
 *                                       the grid after it (1 on time; 2 where none is given for a late one)
 * When `late` of the last `watch` such frames came late (five of sixty: more than one in twelve), less is drawn from
 * then on:
 *   G.large   is the picture that a moment is drawn in as large as the card is given (plan-surface.js; the frame before says
 *             of itself that it was: large)? No, once those frames have come late: then as small as every card had it, and
 *             only when that is late too is any moment taken away
 *   G.most    the most moments for one exposure: one fewer than the late frames had, down to 1
 *   G.fine    is a slow turn's one moment drawn as fine as the canvas? (no, once those frames have come late)
 * A frame late now and then (the machine was busy) changes nothing. What was taken away is tried again, a step at
 * a time: a moment more when `calm` frames with as many moments as are allowed now have come on time, the fine
 * drawing when `calm` slow turns drawn small have. A try that fails (the frames at the level it went up to come late)
 * puts the next one twice as far off, 64 times `calm` at the most: a card that cannot keep up is asked ever more
 * rarely, and one that was only busy for a while gets all of it back, a step every `calm` frames.
 *
 * Frames can be late for reasons that are none of the shutter's: a browser that holds a page to half its rate (WebKit,
 * a frame of another origin that has not been tapped), a machine busy with something else. Then taking moments away
 * brings no frame nearer to its time. So when the cheapest frame there is (one moment, drawn small) comes late too,
 * and the frames are no closer together than they were when the first moment was taken away (`SAME` of that or
 * more), all that was taken since is given back, and the guard looks away (`G.away` frames, `calm` at first, twice
 * as long each time it happens again) or until `watch` frames in a row have come on time. A card for which even one
 * moment is too much shows the other thing, frames closer together with less drawn, and stays at one moment.
 *
 * G.reset() gives all back at once (the canvas has another size, or the page sets the shutter anew), and G.reset(n)
 * sets the most moments to n (1 to MOST) as well.
 */
const SAME = 0.8;
export function createGuard(watch = 60, late = 5, calm = 300) {
  const G = { cap: MOST, most: MOST, fine: true, large: true, away: 0 };
  const ring = { fine: [], small: [] }, good = { fine: 0, small: 0, large: 0 }, wait = { fine: calm, small: calm, large: calm };
  // tried: the level the last try went up to (so many moments; the fine drawing; the large picture), until it has held or failed
  const tried = { fine: false, small: 0, large: false };
  // fall: what was allowed when less was first drawn, and how far apart the frames came then; over when the frames
  // are on time again. onTime: frames on time in a row. lookAgain: for how long the guard looks away the next time.
  let fall = null, onTime = 0, lookAgain = calm;
  G.heed = (was, isLate, apart = isLate ? 2 : 1) => {
    onTime = isLate ? 0 : onTime + 1;
    if (G.away > 0) {
      if (onTime >= watch) { G.away = 0; lookAgain = calm; } else G.away--;
      return;
    }
    if (onTime >= watch) fall = null;
    const kind = was.small ? 'small' : 'fine', r = ring[kind];
    r.push({ k: isLate ? Math.max(1, was.K) : 0, apart }); if (r.length > watch) r.shift();
    const lateOnes = r.filter((e) => e.k > 0);
    if (lateOnes.length >= late) {
      const mean = r.reduce((s, e) => s + e.apart, 0) / r.length;
      if (was.small && G.most <= 1) {
        // (the cheapest frame there is comes late too. No nearer to its time than the frames were with everything
        // drawn? Then the moments are not what makes them late: all of it back, and look away for a while)
        if (fall && mean >= SAME * fall.mean) {
          G.most = fall.most; G.fine = fall.fine; G.large = fall.large;
          resetGuardState(true);
          G.away = lookAgain; lookAgain = Math.min(2 * lookAgain, 64 * calm);
        } else r.length = 0;
        return;
      }
      if (!fall) fall = { most: G.most, fine: G.fine, large: G.large, mean };
      if (was.small && was.large && G.large) {
        if (tried.large) wait.large = Math.min(2 * wait.large, 64 * calm);
        tried.large = false;
        G.large = false;
      } else if (was.small) {
        const at = Math.min(G.most, Math.max(...lateOnes.map((e) => e.k)));
        if (tried.small && at >= tried.small) wait.small = Math.min(2 * wait.small, 64 * calm);
        tried.small = 0;
        G.most = Math.max(1, at - 1);
      } else {
        if (tried.fine) wait.fine = Math.min(2 * wait.fine, 64 * calm);
        tried.fine = false;
        G.fine = false;
      }
      r.length = 0; good[kind] = good.large = 0;
      return;
    }
    if (isLate) return;
    if (!was.small) {
      // (the fine drawing, given back, has held for `wait` frames: its count begins anew)
      if (tried.fine && ++good.fine >= wait.fine) { tried.fine = false; wait.fine = calm; good.fine = 0; }
      return;
    }
    // (on time, and drawn small: with all the moments allowed now, it counts towards one more; a slow turn drawn
    // small because the fine drawing came late counts towards the fine drawing)
    if (was.K >= G.most && ++good.small >= wait.small) {
      good.small = 0;
      if (G.most < G.cap) { G.most++; tried.small = G.most; r.length = 0; }
      else { tried.small = 0; wait.small = calm; }                         // (all of it is back and has held)
    }
    // (and the large picture last of all, once every moment is back)
    if (!G.large && G.most >= G.cap && ++good.large >= wait.large) { G.large = tried.large = true; good.large = 0; r.length = 0; }
    else if (tried.large && was.large && ++good.large >= wait.large) { tried.large = false; wait.large = calm; good.large = 0; }
    if (!G.fine && was.K === 1 && ++good.fine >= wait.fine) { G.fine = true; tried.fine = true; good.fine = 0; ring.fine.length = 0; }
  };
  const resetGuardState = (keepAway = false) => {
    ring.fine.length = ring.small.length = 0; good.fine = good.small = good.large = 0;
    wait.fine = wait.small = wait.large = calm; tried.fine = tried.large = false; tried.small = 0;
    fall = null; onTime = 0;
    if (!keepAway) { G.away = 0; lookAgain = calm; }
  };
  G.reset = (n = G.cap) => {
    G.cap = G.most = Math.max(1, Math.min(MOST, Math.round(n))); G.fine = G.large = true;
    resetGuardState(false);
  };
  return G;
}

/**
 * const B = createBlur3(gl, compile, { card });      compile(vs, fs) -> { p, u } (gl3.js); card: the graphics card's class
 *   B.ok                    false where it cannot be made (the figure is then drawn sharp, as before)
 *   B.small                 can a moment be drawn small? B.many: and several of them added up?
 *   B.ask()                 what has to be asked of the card is asked now, of frames of a few pixels: nothing is asked of the first smear
 *   B.size(w, h, cw, ch)    the canvas is w by h px (cw by ch CSS px): what is needed for that is made now, not at
 *                           the first swipe
 *   B.pick(large)           the picture that a moment is drawn small in: as large as the card is given (plan-surface.js), or
 *                           the one that every card has. Both are there. B.mw, B.mh: its size; B.large: is it the larger;
 *                           B.widest: how wide that one is
 *   B.shape(K, taps, soft)  an exposure is begun: K moments, so many reads of each along its way, and how much of a step its
 *                           soft end is (exposure.js). What each read weighs is reckoned here
 *   one moment, as fine as the canvas:   the caller draws the frame to the canvas, then B.take()
 *   moments drawn small:                 for each of the K: B.begin(), the caller draws the frame, B.end(k, K)
 *   B.hull(cam, VPs, back)  the small drawing of the ways is begun (cam: the eye now, VPs: the eye when the shutter
 *                           opened; back: so many of its own last steps a figure that moves by itself is taken back meanwhile); after it the
 *                           caller draws every surface with B.prog (uBall, then its mesh)
 *   B.gather(K, small, spanDiv, behind, by)  the smear is made, onto the canvas, of the K moments (small: were they drawn small? behind: the one
 *                           moment is the picture of now, and not that of the exposure's middle; by: with this program, { p, u, look(src, w, h), tell() }, and not with the gather's own: globe-shutter.js)
 *   B.ground                the colour of what is behind the canvas on the page, three numbers of 0 to 1: the caller says it
 */
export const BLUR3_PROGRAM_SPECS = [
  WAYS_PROGRAM,
  [FULL_VS, GATHER_FS],
  [FULL_VS, ADD_FS],
  [FULL_VS, PRESENT_FS],
];

export function createBlur3(gl, compile, opts = {}) {
  const perfHooks = opts && opts.perf ? opts.perf : null;
  const count = (name) => { if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount(name, 1); };
  const deferPrograms = !!(opts && opts.deferPrograms);
  const B = { ok: false, small: false, many: false, perMoment: false, large: false, prog: null, w: 0, h: 0, mw: 0, mh: 0, widest: 0, ground: [0, 0, 0] };
  let gather = null, adder = null, present = null;
  let progsAttached = false, capsInited = false, syncFailed = false;
  let fine = false, samples = 0, tri = null;
  function ensureCaps() {
    if (capsInited) return;
    capsInited = true;
    fine = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    samples = Math.max(0, Math.min(4, gl.getParameter(gl.MAX_SAMPLES) | 0));
    tri = gl.createVertexArray();
  }
  function bindProgramUnits([hullP, gatherP, adderP, presentP]) {
    ensureCaps();
    B.prog = hullP;
    gather = gatherP;
    adder = adderP;
    present = presentP;
    gl.useProgram(adder.p); gl.uniform1i(adder.u.uSrc, 0);
    gl.useProgram(present.p); gl.uniform1i(present.u.uSrc, 0);
    gl.useProgram(gather.p); gl.uniform1i(gather.u.uSrc, 0); gl.uniform1i(gather.u.uWay, 1);
    gl.useProgram(null);
    progsAttached = true;
  }
  function ensureSyncInit() {
    if (progsAttached) return true;
    if (syncFailed || deferPrograms) return false;
    try {
      bindProgramUnits(BLUR3_PROGRAM_SPECS.map(([vs, fs]) => compile(vs, fs)));
      return true;
    } catch (e) {
      syncFailed = true;
      B.error = String(e.message || e);
      return false;
    }
  }
  B.attachPrograms = (progs) => {
    if (!Array.isArray(progs) || progs.length < 4 || !progs[0] || !progs[1] || !progs[2] || !progs[3]) return false;
    try {
      bindProgramUnits(progs);
      if (B.w > 0 && B.h > 0) {
        const w = B.w, h = B.h, cw = cw0, ch = ch0;
        B.w = 0; B.h = 0;
        B.size(w, h, cw, ch);
      }
      return true;
    } catch (e) {
      B.error = String(e.message || e);
      return false;
    }
  };
  let textures = [], buffers = [], frames = [], cw0 = 0, ch0 = 0, sw = 0, sh = 0;
  let shot = null, way = null, wayFbo = null, waySmall = null, waySmallFbo = null, msFbo = null, little = null, littleFbo = null, sum = null, sumFbo = null;
  let least = null, largest = null;
  const frameOk = {};       // can this card draw into the frame of that name? Asked of each once
  const tex = (w, h, filter, format = gl.RGBA8) => {
    const t = gl.createTexture(); textures.push(t);
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    setTexParams(gl, gl.TEXTURE_2D, filter, filter, gl.CLAMP_TO_EDGE);
    return t;
  };
  /** A framebuffer of a texture (colour), or of renderbuffers with `ms` samples to a pixel (colour, if no texture is given; depth, if asked for). null where this card cannot draw into it. */
  const frame = (name, w, h, texture, depth, ms = 0) => {
    if (frameOk[name] === false) return null;
    const f = gl.createFramebuffer(); frames.push(f);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const store = (format) => { const r = gl.createRenderbuffer(); buffers.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (ms > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, format, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h); return r; };
    if (texture) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    else gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, store(gl.RGBA8));
    if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, store(gl.DEPTH_COMPONENT24));
    if (frameOk[name] === undefined) frameOk[name] = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    return frameOk[name] ? f : null;
  };
  const unbind = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); };
  const letGo = () => {
    for (const t of textures) gl.deleteTexture(t);
    for (const f of frames) gl.deleteFramebuffer(f);
    for (const r of buffers) gl.deleteRenderbuffer(r);
    textures = []; frames = []; buffers = [];
  };
  B.ask = () => {
    ensureCaps();
    frame('way', 4, 4, tex(4, 4, gl.NEAREST), true);
    frame('ms', 4, 4, null, true, samples);
    frame('little', 4, 4, tex(4, 4, gl.NEAREST), false);
    if (fine && frame('sum', 4, 4, tex(4, 4, gl.NEAREST, gl.RGBA16F), false)) frame('waySmall', 4, 4, tex(4, 4, gl.NEAREST), true);
    letGo(); unbind();
  };
  /** draw() into a frame of the kind that moments are drawn in, or (sums) added up in, of a few pixels: for the first draw with a program there (gl3.js, "what the stage is made of, and when"). */
  B.first = (draw, sums = false) => {
    const had = [textures, buffers, frames];
    textures = []; buffers = []; frames = [];
    // (a card draws nothing into a picture that is read in the same draw, and says so as an error: the program reads what is bound, and that was the sum itself. Found Mon 28 Dec 2026)
    if (sums ? fine && frame('sum', 4, 4, tex(4, 4, gl.NEAREST, gl.RGBA16F), false) : frame('ms', 4, 4, null, true, samples)) { gl.bindTexture(gl.TEXTURE_2D, null); draw(); }
    letGo(); unbind();
    [textures, buffers, frames] = had;
  };
  /** What moments of mw by mh px are drawn in, made one sample a pixel in, and added up in. */
  const momentSet = ([mw, mh]) => {
    const s = { mw, mh, little: tex(mw, mh, gl.LINEAR), msFbo: null, littleFbo: null, sum: null, sumFbo: null, waySmall: null, waySmallFbo: null };
    if (B.ok) s.msFbo = frame('ms', mw, mh, null, true, samples);
    if (s.msFbo) s.littleFbo = frame('little', mw, mh, s.little, false);
    if (fine && s.littleFbo) {
      s.sum = tex(mw, mh, gl.LINEAR, gl.RGBA16F);
      s.sumFbo = frame('sum', mw, mh, s.sum, false);
      if (s.sumFbo) {
        s.waySmall = tex(mw, mh, gl.NEAREST);
        s.waySmallFbo = frame('waySmall', mw, mh, s.waySmall, true);
      }
    }
    return s;
  };
  B.pick = (large) => {
    const s = (large && largest) || least;
    if (!s) return;
    ({ mw: B.mw, mh: B.mh, little, msFbo, littleFbo, sum, sumFbo, waySmall, waySmallFbo } = s);
    B.large = s === largest;
    B.small = !!littleFbo; B.many = !!sumFbo; B.perMoment = !!(sumFbo && waySmallFbo);
  };
  B.size = (w, h, cw = w, ch = h) => {
    cw = Math.round(cw); ch = Math.round(ch);
    if (!progsAttached && !deferPrograms) ensureSyncInit();
    if (!progsAttached) { B.w = w; B.h = h; cw0 = cw; ch0 = ch; B.ok = false; return; }
    if (w === B.w && h === B.h && cw === cw0 && ch === ch0) return;
    letGo();
    B.w = w; B.h = h; cw0 = cw; ch0 = ch;
    sw = Math.max(1, Math.ceil(w / 2)); sh = Math.max(1, Math.ceil(h / 2));
    shot = tex(w, h, gl.LINEAR); way = tex(sw, sh, gl.NEAREST);
    wayFbo = frame('way', sw, sh, way, true);
    B.ok = !!wayFbo;
    const most = momentSize(opts?.card, w, h, cw, ch), all = momentSize('', w, h, cw, ch);
    least = momentSet(all);
    largest = most[0] > all[0] ? momentSet(most) : null;
    B.widest = most[0];
    B.pick(true);
    unbind();
  };
  B.take = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, shot);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, B.w, B.h);
    gl.bindTexture(gl.TEXTURE_2D, null);
  };
  B.begin = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo); gl.viewport(0, 0, B.mw, B.mh); };
  B.resolve = () => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, littleFbo);
    gl.blitFramebuffer(0, 0, B.mw, B.mh, 0, 0, B.mw, B.mh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  };
  /**
   * How the k-th moment goes into the sum: the first is laid down as it is, the rest on top. The blend is asked for
   * each time: the moment drawn just before may have had one of its own. Asked for once, at the second moment, it was
   * lost to the fading ends of ∗∞∞∞ at the third, which then took the place of the sum: on a fast turn the figure was
   * a sixth as bright as at rest.
   */
  const blendMoment = (k) => {
    gl.disable(gl.DEPTH_TEST);
    if (k > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.disable(gl.BLEND);
  };
  // What every read of an exposure weighs: the page's own shape for it (exposure.js), for K moments of so many reads each, the latest first.
  const weights = new Float32Array(MOST * MAX_TAPS), alike = new Float32Array(MAX_TAPS);
  let reads = 1, moments = 1;
  /** So many moments and reads an exposure is made with, and how long its soft end is, in steps. */
  B.shape = (K, taps, soft) => {
    moments = K; reads = Math.max(4, Math.min(K > 1 ? MAX_TAPS : FINE_TAPS, taps | 0));
    exposureWeights(K * reads, soft, 1, weights);
  };
  /** Of the k-th moment, the earliest first. */
  const ofMoment = (k) => weights.subarray((moments - 1 - k) * reads, (moments - k) * reads);
  const total = (list) => { let s = 0; for (const w of list) s += w; return s; };
  B.end = (k, K) => {
    // (the samples of each pixel made one)
    B.resolve();
    if (K >= 2) {
      // (B.begin already set viewport to B.mw x B.mh)
      gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo);
      blendMoment(k);
      gl.bindTexture(gl.TEXTURE_2D, little);
      gl.useProgram(adder.p); gl.bindVertexArray(tri); gl.uniform3fv(adder.u.uGround, B.ground); gl.uniform1f(adder.u.uMuch, total(ofMoment(k)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      count('fboPasses');
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  };
  /** The ways are drawn there next, and nothing is as yet. */
  const noWays = (fbo, w, h) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(...NO_WAY); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  };
  const hullInto = (fbo, w, h, halfX, halfY, cam, VPs, back, clear, stepScale) => {
    const u = B.prog.u;
    if (clear) {
      noWays(fbo, w, h);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.useProgram(B.prog.p);
      gl.uniform2f(u.uHalf, halfX, halfY);
      count('fboPasses');
    }
    gl.uniformMatrix4fv(u.uVP, false, cam.VP); gl.uniformMatrix4fv(u.uVPs, false, VPs);
    gl.uniform1f(u.uBack, back);
    gl.uniform4f(u.uPrevBall, 0, 0, 0, 0);
    gl.uniform3fv(u.uRight, cam.r); gl.uniform3fv(u.uUp, cam.u); gl.uniform1f(u.uOut, 1);
    if (u.uStepScale) gl.uniform1f(u.uStepScale, stepScale);
  };
  B.hull = (cam, VPs, back = 0, clear = true, stepScale = 1) => hullInto(wayFbo, sw, sh, B.w / 2, B.h / 2, cam, VPs, back, clear, stepScale);
  B.hullSmall = (cam, VPs, clear = true, stepScale = 1) => hullInto(waySmallFbo, B.mw, B.mh, B.mw / 2, B.mh / 2, cam, VPs, 0, clear, stepScale);
  /** The ways of a picture that lies flat, which ways(halfW, halfH) draws for each pixel of it (last-picture.js): no figure has a hull there. None: a gather of its own knows them, and what is drawn after this has others (small: in the drawing for one moment). */
  B.flat = (ways, small) => {
    if (small) noWays(waySmallFbo, B.mw, B.mh); else noWays(wayFbo, sw, sh);
    ways?.(B.w / 2, B.h / 2);
    count('fboPasses');
  };
  /** The picture `src` smeared along the ways `ways`, and nothing left bound. */
  const drawGather = (ways, src, counted) => {
    bindTex2D(gl, ways, 1);
    bindTex2D(gl, src, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    count(counted);
    gl.bindVertexArray(null); gl.bindTexture(gl.TEXTURE_2D, null);
    bindTex2D(gl, null, 1); gl.activeTexture(gl.TEXTURE0);
  };
  const tapsBy = (u, list, linear, encode) => {
    gl.uniform1i(u.uTaps, reads); gl.uniform1fv(u.uTap, list); gl.uniform1f(u.uMuch, total(list));
    gl.uniform1i(u.uLinear, +linear); gl.uniform1i(u.uEncode, +encode); gl.uniform3fv(u.uGround, B.ground);
  };
  B.gatherMoment = (k, by = gather) => {
    const { p, u } = by;
    by.look?.(little, B.mw, B.mh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo);
    gl.viewport(0, 0, B.mw, B.mh);
    blendMoment(k);
    gl.useProgram(p); by.tell?.(); gl.bindVertexArray(tri);
    gl.uniform2f(u.uInv, 1 / B.mw, 1 / B.mh); gl.uniform2f(u.uSmall, 1, 1);
    gl.uniform2f(u.uSpan, -0.5, 0.5);
    tapsBy(u, ofMoment(k), false, false);
    drawGather(waySmall, little, 'fboPasses');
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  };
  B.present = () => {
    const u = present.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, B.w, B.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(present.p); gl.bindVertexArray(tri);
    gl.uniform2f(u.uInv, 1 / B.w, 1 / B.h); gl.uniform3fv(u.uGround, B.ground);
    bindTex2D(gl, sum, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    count('blurPasses');
    gl.bindVertexArray(null); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.DEPTH_TEST);
  };
  B.gather = (K, small, spanDiv = K, behind = false, by = gather) => {
    const { p, u } = by, src = !small ? shot : K < 2 ? little : sum;
    by.look?.(src, small ? B.mw : B.w, small ? B.mh : B.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, B.w, B.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(p); by.tell?.(); gl.bindVertexArray(tri);
    gl.uniform2f(u.uInv, 1 / B.w, 1 / B.h); gl.uniform2f(u.uSmall, sw / B.w, sh / B.h);
    // (each of the K moments stands in the middle of its own K-th of the exposure: half a gap to either side;
    // when segmented hulls already encode one K-th step per segment, spanDiv is 1. behind: the one moment is that of now,
    // and all that is smeared lies behind it)
    if (behind) gl.uniform2f(u.uSpan, 0, 1); else gl.uniform2f(u.uSpan, -0.5 / spanDiv, 0.5 / spanDiv);
    // (several moments went into the sum by what each weighs: B.end. Between two of them the reads are alike)
    tapsBy(u, K >= 2 ? alike.subarray(0, reads).fill(1 / reads) : ofMoment(0), small && K >= 2, true);
    drawGather(way, src, 'blurPasses');
    gl.enable(gl.DEPTH_TEST);
  };
  return B;
}
