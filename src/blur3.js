// blur3.js — 3D figure motion-blur shutter (K-moment accumulation + hull motion gather).
// Draws K camera moments through the exposure (at full size for K=1, or small <= 800 px CSS-res FBOs
// for K>=2), then gathers them along screen-space motion vectors rendered by HULL_VS/HULL_FS.

import { GLSL_HEAD, QUAD_VS, SRGB_GLSL as GL_SRGB_GLSL } from './gl-utils.js';

const DMAX = 1024;      // max encoded motion displacement (16-bit signed: 1/32 px resolution)
export const MOST = 6;  // max moments per exposure
export const MAX_TAPS = 32; // max gather taps per exposure
const SMALL = 800;      // longest side of offscreen multi-moment FBOs, px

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

const HULL_VS = `${GLSL_HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=4) in vec3 aPrevPos;
uniform mat4 uVP; uniform mat4 uVPs; uniform vec4 uBall; uniform vec4 uPrevBall; uniform int uUsePrev; uniform vec3 uRight; uniform vec3 uUp; uniform vec2 uHalf; uniform float uStepScale;
out vec2 vD;
void main() {
  vec3 n = uBall.w > 0.0 ? aPos : aNrm, world = uBall.w > 0.0 ? uBall.xyz + uBall.w * aPos : aPos;
  vec3 prevWorld = uUsePrev == 0 ? world : (uBall.w > 0.0 ? uPrevBall.xyz + uPrevBall.w * aPos : aPrevPos);
  vec4 a = uVP * vec4(world, 1.0), b = uVPs * vec4(prevWorld, 1.0);
  vD = (a.xy / a.w - b.xy / b.w) * uHalf * uStepScale;
  // Trailing surface side stretches back to prevWorld so the gather covers swept ground
  gl_Position = dot(vec2(dot(n, uRight), dot(n, uUp)), vD) < 0.0 ? b : a;
}`;
const HULL_FS = `${GLSL_HEAD}in vec2 vD; out vec4 o;
void main() {
  vec2 u = floor(clamp(vD / ${DMAX}.0, -1.0, 1.0) * 32767.0 + 32768.5), hi = floor(u / 256.0), lo = u - hi * 256.0;
  o = vec4(hi.x, lo.x, hi.y, lo.y) / 255.0;
}`;
const FULL_VS = QUAD_VS;
const SRGB_GLSL = `${GL_SRGB_GLSL}
vec4 toLinPremul(vec4 t) {
  if (t.a <= 1e-4) return vec4(0.0, 0.0, 0.0, t.a);
  return vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a);
}
vec4 encodePremul(vec4 lin) {
  if (lin.a <= 1e-4) return vec4(0.0);
  float a = clamp(lin.a, 0.0, 1.0);
  return vec4(linToSrgb(clamp(lin.rgb / lin.a, 0.0, 1.0)) * a, a);
}`;
const ADD_FS = `${GLSL_HEAD}uniform highp sampler2D uSrc; out vec4 o;
${SRGB_GLSL}
void main() { o = toLinPremul(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0)); }`;
const PRESENT_FS = `${GLSL_HEAD}uniform highp sampler2D uSrc; uniform vec2 uInv; uniform float uScale; out vec4 o;
${SRGB_GLSL}
void main() { o = encodePremul(texture(uSrc, gl_FragCoord.xy * uInv) * uScale); }`;
const GATHER_FS = `${GLSL_HEAD}uniform highp sampler2D uSrc; uniform highp sampler2D uWay;
uniform vec2 uInv; uniform vec2 uSmall; uniform vec2 uSpan; uniform int uTaps; uniform float uScale; uniform int uLinear; uniform int uEncode;
out vec4 o;
${SRGB_GLSL}
vec2 wayAt(ivec2 p) {
  vec4 t = texelFetch(uWay, p, 0);
  vec2 u = floor(t.xz * 255.0 + 0.5) * 256.0 + floor(t.yw * 255.0 + 0.5);
  return (u - 32768.0) * (${DMAX}.0 / 32767.0);
}
void main() {
  vec2 px = gl_FragCoord.xy;
  // the longest way among the four points of the small drawing round this pixel: so the figure's own soft edge, a
  // pixel beyond where its small drawing ends, is smeared with it
  ivec2 top = textureSize(uWay, 0) - 1, p0 = ivec2(floor(px * uSmall - 0.5));
  vec2 d = vec2(0.0); float best = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 di = wayAt(clamp(p0 + ivec2(k & 1, k >> 1), ivec2(0), top));
    float l = dot(di, di);
    if (l > best) { best = l; d = di; }
  }
  if (best < 0.0025) {
    vec4 t = texture(uSrc, px * uInv);
    if (uEncode == 1) {
      vec4 s = t * uScale;
      o = uLinear == 1 ? encodePremul(s) : s;
    } else {
      o = (uLinear == 1 ? t : toLinPremul(t)) * uScale;
    }
    return;
  }
  vec4 acc = vec4(0.0);
  float n = float(uTaps);
  for (int i = 0; i < ${MAX_TAPS}; i++) {
    if (i >= uTaps) break;
    vec4 t = texture(uSrc, (px + mix(uSpan.x, uSpan.y, (float(i) + 0.5) / n) * d) * uInv);
    acc += uLinear == 1 ? t : toLinPremul(t);
  }
  vec4 lin = acc * (uScale / n);
  o = uEncode == 1 ? encodePremul(lin) : lin;
}`;

/**
 * Frames first. const G = createGuard(); after every frame that follows a smeared one, by the clock:
 *   G.heed({ K, small }, late, apart)   that smeared frame had K moments (small: drawn small); the frame after it
 *                                       came late (a refresh or more was passed over) or on time, `apart` frames of
 *                                       the grid after it (1 on time; 2 where none is given for a late one)
 * When `late` of the last `watch` such frames came late (five of sixty: more than one in twelve), less is drawn from
 * then on:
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
  const G = { cap: MOST, most: MOST, fine: true, away: 0 };
  const ring = { fine: [], small: [] }, good = { fine: 0, small: 0 }, wait = { fine: calm, small: calm };
  // tried: the level the last try went up to (so many moments; the fine drawing), until it has held or failed
  const tried = { fine: false, small: 0 };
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
          G.most = fall.most; G.fine = fall.fine;
          resetGuardState(true);
          G.away = lookAgain; lookAgain = Math.min(2 * lookAgain, 64 * calm);
        } else r.length = 0;
        return;
      }
      if (!fall) fall = { most: G.most, fine: G.fine, mean };
      if (was.small) {
        const at = Math.min(G.most, Math.max(...lateOnes.map((e) => e.k)));
        if (tried.small && at >= tried.small) wait.small = Math.min(2 * wait.small, 64 * calm);
        tried.small = 0;
        G.most = Math.max(1, at - 1);
      } else {
        if (tried.fine) wait.fine = Math.min(2 * wait.fine, 64 * calm);
        tried.fine = false;
        G.fine = false;
      }
      r.length = 0; good[kind] = 0;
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
    if (!G.fine && was.K === 1 && ++good.fine >= wait.fine) { G.fine = true; tried.fine = true; good.fine = 0; ring.fine.length = 0; }
  };
  const resetGuardState = (keepAway = false) => {
    ring.fine.length = ring.small.length = 0; good.fine = good.small = 0;
    wait.fine = wait.small = calm; tried.fine = false; tried.small = 0;
    fall = null; onTime = 0;
    if (!keepAway) { G.away = 0; lookAgain = calm; }
  };
  G.reset = (n = G.cap) => {
    G.cap = G.most = Math.max(1, Math.min(MOST, Math.round(n))); G.fine = true;
    resetGuardState(false);
  };
  return G;
}

/**
 * const B = createBlur3(gl, compile);      compile(vs, fs) -> { p, u } (gl3.js)
 *   B.ok                    false where it cannot be made (the figure is then drawn sharp, as before)
 *   B.small                 can a moment be drawn small? B.many: and several of them added up?
 *   B.size(w, h, cw, ch)    the canvas is w by h px (cw by ch CSS px): what is needed for that is made now, not at
 *                           the first swipe
 *   one moment, as fine as the canvas:   the caller draws the frame to the canvas, then B.take()
 *   moments drawn small:                 for each of the K: B.begin(), the caller draws the frame, B.end(k, K)
 *   B.hull(cam, VPs)        the small drawing of the ways is begun (cam: the eye now, VPs: the eye when the shutter
 *                           opened); after it the caller draws every surface with B.prog (uBall, then its mesh)
 *   B.gather(taps, K, small)  the smear is made, onto the canvas, of the K moments (small: were they drawn small?)
 */
export const BLUR3_PROGRAM_SPECS = [
  [HULL_VS, HULL_FS],
  [FULL_VS, GATHER_FS],
  [FULL_VS, ADD_FS],
  [FULL_VS, PRESENT_FS],
];

export function createBlur3(gl, compile, opts = {}) {
  const perfHooks = opts && opts.perf ? opts.perf : null;
  const deferPrograms = !!(opts && opts.deferPrograms);
  const B = { ok: false, small: false, many: false, perMoment: false, prog: null, w: 0, h: 0, mw: 0, mh: 0 };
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
      bindProgramUnits([
        compile(HULL_VS, HULL_FS),
        compile(FULL_VS, GATHER_FS),
        compile(FULL_VS, ADD_FS),
        compile(FULL_VS, PRESENT_FS),
      ]);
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
  let wayCapOk = null, waySmallCapOk = null, msCapOk = null, littleCapOk = null, sumCapOk = null;
  const tex = (w, h, filter, format = gl.RGBA8) => {
    const t = gl.createTexture(); textures.push(t);
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  /** A framebuffer of a texture (colour), or of renderbuffers with `ms` samples to a pixel (colour, if no texture is given; depth, if asked for). */
  const frame = (w, h, texture, depth, ms = 0, cap = null, setCap = null) => {
    if (cap === false) return null;
    const f = gl.createFramebuffer(); frames.push(f);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const store = (format) => { const r = gl.createRenderbuffer(); buffers.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (ms > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, format, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h); return r; };
    if (texture) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    else gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, store(gl.RGBA8));
    if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, store(gl.DEPTH_COMPONENT24));
    if (cap === true) return f;
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (setCap) setCap(ok);
    return ok ? f : null;
  };
  B.size = (w, h, cw = w, ch = h) => {
    cw = Math.round(cw); ch = Math.round(ch);
    if (!progsAttached && !deferPrograms) ensureSyncInit();
    if (!progsAttached) { B.w = w; B.h = h; cw0 = cw; ch0 = ch; B.ok = false; return; }
    if (w === B.w && h === B.h && cw === cw0 && ch === ch0) return;
    for (const t of textures) gl.deleteTexture(t);
    for (const f of frames) gl.deleteFramebuffer(f);
    for (const r of buffers) gl.deleteRenderbuffer(r);
    textures = []; frames = []; buffers = [];
    B.w = w; B.h = h; cw0 = cw; ch0 = ch;
    sw = Math.max(1, Math.ceil(w / 2)); sh = Math.max(1, Math.ceil(h / 2));
    // (a moment drawn small: a CSS pixel to a pixel, SMALL px at the most, and never finer than the canvas)
    const s = Math.min(1, SMALL / Math.max(1, cw, ch));
    B.mw = Math.max(2, Math.min(w, Math.round(cw * s))); B.mh = Math.max(2, Math.min(h, Math.round(ch * s)));
    shot = tex(w, h, gl.LINEAR); way = tex(sw, sh, gl.NEAREST);
    wayFbo = frame(sw, sh, way, true, 0, wayCapOk, (ok) => { wayCapOk = ok; });
    B.ok = !!wayFbo;
    little = tex(B.mw, B.mh, gl.LINEAR);
    msFbo = B.ok ? frame(B.mw, B.mh, null, true, samples, msCapOk, (ok) => { msCapOk = ok; }) : null;
    littleFbo = msFbo ? frame(B.mw, B.mh, little, false, 0, littleCapOk, (ok) => { littleCapOk = ok; }) : null;
    B.small = !!littleFbo;
    sum = sumFbo = waySmall = waySmallFbo = null;
    if (fine && B.small) {
      sum = tex(B.mw, B.mh, gl.LINEAR, gl.RGBA16F);
      sumFbo = frame(B.mw, B.mh, sum, false, 0, sumCapOk, (ok) => { sumCapOk = ok; });
      if (sumFbo) {
        waySmall = tex(B.mw, B.mh, gl.NEAREST);
        waySmallFbo = frame(B.mw, B.mh, waySmall, true, 0, waySmallCapOk, (ok) => { waySmallCapOk = ok; });
      }
    }
    B.many = !!sumFbo;
    B.perMoment = !!(sumFbo && waySmallFbo);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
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
  B.end = (k, K) => {
    // (the samples of each pixel made one)
    B.resolve();
    if (K >= 2) {
      // (added to the sum: the first laid down as it is, the rest on top; B.begin already set viewport to B.mw x B.mh)
      gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo);
      gl.disable(gl.DEPTH_TEST);
      // (by a blend that is asked for each time: the moment drawn just before may have had one of its own. Asked for once,
      // at the second moment, it was lost to the fading ends of ∗∞∞∞ at the third, which then took the place of the sum:
      // on a fast turn the figure was a sixth as bright as at rest)
      if (k > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, little);
      gl.useProgram(adder.p); gl.bindVertexArray(tri);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  };
  const hullInto = (fbo, w, h, halfX, halfY, cam, VPs, usePrev, clear, stepScale) => {
    const u = B.prog.u;
    if (clear) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
      // (nothing drawn: no way gone. 32768 in each pair of bytes)
      gl.clearColor(128 / 255, 0, 128 / 255, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.useProgram(B.prog.p);
      gl.uniform2f(u.uHalf, halfX, halfY);
      if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
    }
    gl.uniformMatrix4fv(u.uVP, false, cam.VP); gl.uniformMatrix4fv(u.uVPs, false, VPs);
    gl.uniform1i(u.uUsePrev, usePrev ? 1 : 0);
    gl.uniform4f(u.uPrevBall, 0, 0, 0, 0);
    gl.uniform3fv(u.uRight, cam.r); gl.uniform3fv(u.uUp, cam.u);
    if (u.uStepScale) gl.uniform1f(u.uStepScale, stepScale);
  };
  B.hull = (cam, VPs, usePrev = false, clear = true, stepScale = 1) => hullInto(wayFbo, sw, sh, B.w / 2, B.h / 2, cam, VPs, usePrev, clear, stepScale);
  B.hullSmall = (cam, VPs, clear = true, stepScale = 1) => hullInto(waySmallFbo, B.mw, B.mh, B.mw / 2, B.mh / 2, cam, VPs, false, clear, stepScale);
  B.gatherMoment = (taps, k) => {
    const n = Math.max(4, Math.min(MAX_TAPS, taps | 0)), u = gather.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo);
    gl.viewport(0, 0, B.mw, B.mh);
    gl.disable(gl.DEPTH_TEST);
    if (k > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.disable(gl.BLEND);
    gl.useProgram(gather.p); gl.bindVertexArray(tri);
    gl.uniform1i(u.uTaps, n);
    gl.uniform2f(u.uInv, 1 / B.mw, 1 / B.mh); gl.uniform2f(u.uSmall, 1, 1);
    gl.uniform2f(u.uSpan, -0.5, 0.5); gl.uniform1f(u.uScale, 1);
    gl.uniform1i(u.uLinear, 0); gl.uniform1i(u.uEncode, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, waySmall);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, little);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
    gl.bindVertexArray(null); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  };
  B.present = (K) => {
    const u = present.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, B.w, B.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(present.p); gl.bindVertexArray(tri);
    gl.uniform2f(u.uInv, 1 / B.w, 1 / B.h); gl.uniform1f(u.uScale, 1 / K);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sum);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('blurPasses', 1);
    gl.bindVertexArray(null); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.DEPTH_TEST);
  };
  B.gather = (taps, K, small, spanDiv = K) => {
    const n = Math.max(4, Math.min(MAX_TAPS, taps | 0)), u = gather.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, B.w, B.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(gather.p); gl.bindVertexArray(tri);
    gl.uniform1i(u.uTaps, n);
    gl.uniform2f(u.uInv, 1 / B.w, 1 / B.h); gl.uniform2f(u.uSmall, sw / B.w, sh / B.h);
    // (each of the K moments stands in the middle of its own K-th of the exposure: half a gap to either side;
    // when segmented hulls already encode one K-th step per segment, spanDiv is 1)
    gl.uniform2f(u.uSpan, -0.5 / spanDiv, 0.5 / spanDiv); gl.uniform1f(u.uScale, 1 / K);
    gl.uniform1i(u.uLinear, small && K >= 2 ? 1 : 0); gl.uniform1i(u.uEncode, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, way);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, !small ? shot : K < 2 ? little : sum);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('blurPasses', 1);
    gl.bindVertexArray(null); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
  };
  return B;
}
