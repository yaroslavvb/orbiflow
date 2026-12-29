// render3d-exposure.js — the shutter of the 3D pane at work (why and how: "The shutter", at the top of render3d.js): whether
// a frame is exposed and with how many moments, the moments drawn into layers and added up, and what is kept of the
// frame on the canvas for the next. (Its numbers: render3d-shutter.js.)

import { softEnd, exposureWeights } from '../../exposure.js';
import { NO_WAY } from '../../blur3.js';
import {
  EXPOSE_MOST, EXPOSE_LAYERS, EXPOSE_SAMPLES, EXPOSE_WARM_MS, CONTINUE_MS, WHEEL_MS, capFor, momentsFor, cameraBetween,
  screenTravel, exposureJitter, shiftCamera, createExposureGuard,
} from './render3d-shutter.js';
import { makeCamera, qAngle } from './render3d-camera.js';
import { warnOnce } from './render3d-messages.js';

/** Where a camera stands, before it is told. */
const noView = () => ({ q: [0, 0, 0, 1], zl: 0, center: [0, 0, 0], radius: 1, put: [0, 0], lean: [0, 0], upright: 1 });
/** The view `to` made that of `from`. */
function keepView(to, from) {
  for (let i = 0; i < 4; i++) to.q[i] = from.q[i];
  for (let i = 0; i < 3; i++) to.center[i] = from.center[i];
  for (let i = 0; i < 2; i++) { to.put[i] = from.put[i]; to.lean[i] = from.lean[i]; }     // (where a hand has put it in its pane, and two taps)
  to.zl = from.zl; to.radius = from.radius; to.upright = from.upright;
}
/**
 * The frame on the canvas as it was drawn: its camera, the canvas's size, the content, when; since when neither has
 * changed; was it a step of the camera (moved), how long after the step before it (gapMs), was it exposed; its
 * proj * view (pv); the view of the frame before it, and how far its fastest point went from there (step, css px; 0:
 * no motion brought it here). None yet.
 */
export const noShot = () => ({ valid: false, ...noView(), was: noView(), step: 0, w: 0, h: 0, cw: 0, ch: 0, content: -1, swaps: -1, version: -1,
  at: -1e9, since: -1e9, moved: false, gapMs: 0, exposed: false, pv: new Float32Array(16) });
/** A frame's exposure, as it is planned (planFrame says what is what). */
const noPlan = () => ({ n: 0, travel: 0, steps: 0, soft: 0, reads: 1, gap: 0, capped: false, moved: false, why: 'first' });
/** The shutter's state. */
export const newExposure = (shutter) => ({
  on: shutter,                           // true | false | a number of frames | a function giving one of them
  ok: null,                              // can moments be drawn and added up on this context? (null: not tried yet)
  float: false,                          // can it draw into half floats? (without: no more moments than the layers hold, and none is smeared into the next)
  joins: true,                           // can it draw the ways that they are smeared along?
  guard: createExposureGuard(),
  cut: false, move: false, own: false,   // what was said of the camera's change since the frame on the canvas
  moveAt: -1e9, wheelAt: -1e9,           // when a step of the camera was last drawn; when a wheel last turned over the canvas
  plan: noPlan(), peek: noPlan(), told: noPlan(),     // the exposure of the frame that is drawn, of one that is asked about, and of the one on the canvas
  at: noView(), M: makeCamera(), then: makeCamera(),
  frame: new Float32Array(18),           // six points of the frame's sphere, for a scene with no surface
  jitter: new Float32Array(2 * EXPOSE_MOST), weights: new Float32Array(EXPOSE_MOST), much: new Float32Array(EXPOSE_LAYERS),
  back: new Float32Array([1, 1, 1]),     // the ground the canvas is seen on, as 8 bits hold it
  arr: null, depth: null, layers: null,     // the moments' layers, their depth and stencil, one framebuffer per layer
  sum: null, sumFbo: null,               // the sum of the groups of moments before the last, or of all (half floats)
  ways: null, waysFbo: null, waysDepth: null, ww: 0, wh: 0,     // how far what is seen goes from one moment to the next, drawn half as large
  w: 0, h: 0, warm: false, warmNext: false, warmTimer: 0,
  lastAt: -1e9, lastN: 0,                // when the last exposed frame was drawn, and with how many moments
  draws: 0, smears: 0,
});

/** The shutter of one pane (createRenderer's record). */
export function createExposure(pane, { matricesOf, frameMatrices, isAnimating, drawScene, drawHull, signsAt, schedule, drawNow }) {
  const { canvas, gl, style, surf, M, cam, expo, shot, input } = pane;
  const depthAndStencil = [gl.DEPTH_STENCIL_ATTACHMENT];
  /** The page's shutter in frames: 2, open for as long as its rule asks; 0, off. */
  const shutter = () => {
    let v = expo.on;
    if (typeof v === 'function') { try { v = v(); } catch { v = true; } }
    return typeof v === 'number' ? v : v === false ? 0 : 2;
  };
  const shutterOn = () => shutter() > 0;

  /** Can moments be drawn and added up here? (Not yet tried: yes.) */
  const canExpose = () => !!(pane.G && pane.G.addP && pane.G.outP) && expo.ok !== false;

  /** The most moments a frame may be drawn with now: the guard's cap, what the canvas's pixels allow, and what this context can add up. */
  const mostMoments = () => Math.min(expo.guard.most, capFor(canvas.width * canvas.height), expo.float ? EXPOSE_MOST : EXPOSE_LAYERS);
  /** With how many moments the frame planned in P is exposed, and how far apart they stand. */
  const count = (P) => Object.assign(P, momentsFor(P.steps * P.travel, mostMoments(), expo.float && expo.joins));
  /**
   * With how many moments the frame about to be drawn is exposed (P.n; 0: it is drawn sharp, and P.why says why), how
   * far its fastest point goes in it (P.travel, css px), over how many such steps the shutter is open (P.steps, of which the
   * soft end is P.soft: the page's rule, exposure.js), and how far apart its moments stand there (P.gap, P.reads, P.capped: momentsFor);
   * P.moved: the camera is not where the frame on the canvas has it. Changes nothing (blurInfo() asks it too). Wants the matrices
   * of the camera as it stands (updateMatrices).
   */
  function planFrame(now, P) {
    P.n = P.travel = P.steps = P.soft = P.gap = 0; P.reads = 1; P.capped = P.moved = false; P.why = 'still';
    if (!shot.valid) { P.why = 'first'; return P; }
    if (shot.version === pane.camVersion) return P;
    P.moved = true;
    if (shot.w !== canvas.width || shot.h !== canvas.height || shot.cw !== pane.cssW || shot.ch !== pane.cssH) { P.why = 'size'; return P; }
    // (the surface has gone on by a step as well: under a view that is said to be turned, the turn is exposed with the surface as it stands now)
    if (shot.content !== pane.content && !(expo.move && shot.swaps === pane.swaps)) { P.why = 'content'; return P; }
    if (expo.cut) { P.why = 'cut'; return P; }
    // a motion: said to be one, the renderer's own, under a hand or a wheel on this canvas, or going on from one
    const hand = input.pointers.size > 0 || !!input.gesture;
    if (!(expo.move || expo.own || hand || now - expo.wheelAt < WHEEL_MS || (shot.moved && now - shot.at < CONTINUE_MS))) { P.why = 'cut'; return P; }
    // how far the fastest point goes: of the surface's vertices, or, with none of them in sight, of the frame's
    // sphere (its points nearest the eye and farthest from it, and its rim: where a turn, a roll and a zoom go fastest)
    let travel = 0;
    if (surf.m) travel = screenTravel(shot.pv, M.pv, surf.pos, surf.n, Math.max(1, Math.floor(surf.n / EXPOSE_SAMPLES)), pane.cssW, pane.cssH);
    if (!(travel > 0)) {
      const f = expo.frame, r = M.rot, c = cam.center;
      for (let a = 0; a < 3; a++) for (let s = 0; s < 2; s++) {
        const o = 3 * (2 * a + s), k = s ? -cam.radius : cam.radius;
        f[o] = c[0] + k * r[3 * a]; f[o + 1] = c[1] + k * r[3 * a + 1]; f[o + 2] = c[2] + k * r[3 * a + 2];
      }
      travel = screenTravel(shot.pv, M.pv, f, 6, 1, pane.cssW, pane.cssH);
    }
    P.travel = travel;
    const frames = shutter(), open = Math.min(1, frames);        // (a shutter that is set to less than a frame is open for so much of the step)
    if (!(open > 0)) { P.why = 'off'; return P; }
    if (!canExpose()) { P.why = 'none'; return P; }
    P.soft = softEnd(open * travel, frames, shot.step, Math.min(pane.cssW, pane.cssH));
    P.steps = open * (1 + P.soft);
    P.why = count(P).n ? '' : 'short';
    return P;
  }
  /**
   * The view `x` steps ago, one of them being that from the frame on the canvas (shot) to the frame's own (cam): on the way
   * between the two, and before that along the step that brought the picture to where the shot has it, as it came.
   */
  function stepsAgo(x, travel) {
    if (x <= 1) return cameraBetween(shot, cam, 1 - x, expo.at);
    return cameraBetween(shot.was, shot, 1 - ((x - 1) * travel) / shot.step, expo.at);
  }
  /** The frame just drawn is the frame on the canvas: what the next is exposed from, and what blurInfo() tells of. */
  function keepShot(now, plan, W, H) {
    const moments = plan.n, exposed = moments > 0, moved = plan.moved;
    if (exposed) { expo.lastAt = now; expo.lastN = moments; expo.smears++; }
    expo.draws++;
    if (moved || shot.content !== pane.content) shot.since = now;
    if (moved) { shot.gapMs = now - expo.moveAt < CONTINUE_MS ? Math.max(0, now - expo.moveAt) : 1000 / 60; expo.moveAt = now; }
    shot.valid = true;
    shot.step = plan.travel; keepView(shot.was, shot); keepView(shot, cam);
    shot.w = W; shot.h = H; shot.cw = pane.cssW; shot.ch = pane.cssH; shot.content = pane.content; shot.swaps = pane.swaps; shot.version = pane.camVersion;
    shot.at = now; shot.moved = moved; shot.exposed = exposed; shot.pv.set(M.pv);
    Object.assign(expo.told, plan);
    expo.cut = expo.move = expo.own = false;
    if (exposed) { pane.needsDraw = true; schedule(); }       // the still of this view follows it, unless the motion goes on (tick)
    else armWarm();
  }
  /**
   * The ground the canvas is seen on, into expo.back, as 8 bits hold it: the canvas's own (style.background), the
   * first background that is not clear among its ancestors, or white.
   */
  function readGround() {
    let c = style.background;
    if (!c && typeof getComputedStyle === 'function') {
      try {
        for (let el = canvas.parentElement; el && !c; el = el.parentElement) {
          const hit = /^rgba?\(([^)]+)\)/.exec(getComputedStyle(el).backgroundColor || '');
          if (!hit) continue;
          const p = hit[1].split(/[\s,/]+/).filter(Boolean).map(Number);
          if (p.length >= 3 && Number.isFinite(p[0] + p[1] + p[2]) && !(p.length > 3 && p[3] < 0.999)) c = [p[0] / 255, p[1] / 255, p[2] / 255];
        }
      } catch { c = null; }
    }
    if (!c) c = [1, 1, 1];
    for (let i = 0; i < 3; i++) expo.back[i] = Math.round(255 * Math.min(1, Math.max(0, +c[i] || 0))) / 255;
  }
  function dropExposure() {
    for (const fbo of [...(expo.layers || []), expo.sumFbo, expo.waysFbo]) if (fbo) gl.deleteFramebuffer(fbo);
    for (const t of [expo.arr, expo.sum, expo.ways]) if (t) gl.deleteTexture(t);
    for (const r of [expo.depth, expo.waysDepth]) if (r) gl.deleteRenderbuffer(r);
    expo.arr = expo.depth = expo.layers = expo.sum = expo.sumFbo = expo.ways = expo.waysFbo = expo.waysDepth = null; expo.w = expo.h = 0; expo.warm = false;
  }
  /**
   * The shutter's buffers for a canvas of W by H: EXPOSE_LAYERS layers for the moments (8 bits, as the canvas), their
   * depth and stencil, and, where the context can draw into half floats, the sum of them and the ways that they are smeared
   * into one another along. false: they cannot be made here (every frame is then drawn sharp).
   */
  function ensureExposure(W, H) {
    if (!canExpose()) return false;
    if (expo.arr && expo.w === W && expo.h === H) return true;
    dropExposure();
    const made = () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE || gl.isContextLost();
    const flat = (target, by = gl.NEAREST) => {
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, by); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, by);
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    expo.arr = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, expo.arr);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, W, H, EXPOSE_LAYERS); flat(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    expo.depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, expo.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, W, H);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    // The same array and depth storage serve every moment. Keep their
    // attachments fixed so a turn does not revalidate dozens of FBOs.
    let ok = true;
    expo.layers = [];
    for (let layer = 0; layer < EXPOSE_LAYERS; layer++) {
      const fbo = gl.createFramebuffer();
      if (!fbo) { ok = false; break; }
      expo.layers.push(fbo);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, expo.arr, 0, layer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, expo.depth);
      if (!made()) { ok = false; break; }
    }
    /** A picture of w by h pixels, and what draws into it. */
    const drawnInto = (format, w, h, by) => {
      const t = gl.createTexture(), f = gl.createFramebuffer();
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h); flat(gl.TEXTURE_2D, by);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return [t, f];
    };
    if (ok && expo.float) {
      [expo.sum, expo.sumFbo] = drawnInto(gl.RGBA16F, W, H, gl.LINEAR);
      if (!made()) { gl.deleteFramebuffer(expo.sumFbo); gl.deleteTexture(expo.sum); expo.sum = expo.sumFbo = null; expo.float = false; }
    }
    if (ok && expo.float) {
      expo.ww = Math.ceil(W / 2); expo.wh = Math.ceil(H / 2);
      [expo.ways, expo.waysFbo] = drawnInto(gl.RGBA8, expo.ww, expo.wh);
      expo.waysDepth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, expo.waysDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, expo.ww, expo.wh);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, expo.waysDepth);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      expo.joins = made();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    if (!ok) {
      dropExposure(); expo.ok = false;
      warnOnce('render3d: the shutter cannot make its buffers here, every frame is drawn sharp');
      return false;
    }
    expo.w = W; expo.h = H; expo.ok = true;
    return true;
  }
  function bindExposure() {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, expo.arr);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, expo.sum || pane.G.blankTex);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, expo.ways || pane.G.blankTex);
    gl.activeTexture(gl.TEXTURE0);
  }
  function unbindExposure() {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    for (const unit of [gl.TEXTURE2, gl.TEXTURE3]) { gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0);
  }
  /**
   * How far what is seen at a place goes from one moment of the exposure to the next: the sheet, its lines and the signs drawn small
   * along their whole way, a twentieth of a radian at a time, each side of the sheet that lags reaching back to where that piece of
   * the way began (blur3.js, HULL_VS). So the ground is told of it too where they have only passed over it.
   */
  function drawWays({ n, steps, travel }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, expo.waysFbo);
    gl.viewport(0, 0, expo.ww, expo.wh);
    gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND);
    gl.clearColor(...NO_WAY); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const parts = Math.max(1, Math.min(n, Math.ceil((steps * qAngle(shot.q, cam.q)) / 0.05)));
    let now = expo.M, then = expo.then;
    matricesOf(cam, now);
    for (let k = 1; k <= parts; k++, [now, then] = [then, now]) {
      matricesOf(stepsAgo((steps * k) / parts, travel), then);
      drawHull(now, then, parts / n);
      pane.G.signs.ways(pane.G.wayP, pane.signs(), signsAt(then.pv), signsAt(now.pv), pane.cssW, pane.cssH, [canvas.width / 2, canvas.height / 2], parts / n);
    }
  }
  /** One moment: the scene as the camera Mc sees it, over the ground, and the signs on it, into a layer. */
  function drawMoment(Mc, radius, layer) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, expo.layers[layer]);
    drawScene(Mc, radius, expo.back);
    pane.G.signs.night = expo.back[0] < 0.5;
    pane.G.signs.paint(pane.signs(), signsAt(Mc.pv), pane.cssW, pane.cssH);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, depthAndStencil);   // (nothing of them is kept: no GPU need store them)
  }
  /** The first `count` layers, each times what it weighs (expo.much), added to the sum (`first`: the sum begins with them). */
  function addMoments(count, first, W, H) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, expo.sumFbo);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true);
    if (first) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const { addP, triVao } = pane.G, u = addP.u;
    gl.useProgram(addP.prog);
    gl.uniform1i(u.uSrc, 1); gl.uniform1i(u.uCount, count); gl.uniform1fv(u['uMuch[0]'], expo.much); gl.uniform3fv(u.uBack, expo.back);
    gl.bindVertexArray(triVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** The first `count` layers, each times what it weighs, and the sum (of `summed` groups) with them, onto the canvas; reads: more than one, and the sum is read along the ways. */
  function outMoments(count, summed, reads, W, H) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND);
    const { outP, triVao } = pane.G, u = outP.u;
    gl.useProgram(outP.prog);
    gl.uniform1i(u.uSrc, 1); gl.uniform1i(u.uSum, 2); gl.uniform1i(u.uWay, 3); gl.uniform1i(u.uCount, count); gl.uniform1i(u.uSummed, summed);
    gl.uniform1fv(u['uMuch[0]'], expo.much); gl.uniform1i(u.uReads, reads); gl.uniform2f(u.uSmall, expo.ww / W, expo.wh / H); gl.uniform3fv(u.uBack, expo.back);
    gl.bindVertexArray(triVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function afterExposure() {                // the GL state as a still leaves it
    unbindExposure();
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /**
   * The frame as a shutter takes it that has been open for so many steps: n moments, evenly along the way from this view
   * (cam) back through the last frame's (shot), each with its share of the light (exposure.js) and drawn into a layer, the
   * layers added up in linear light and put on the canvas, each smeared into the next where they stand far apart.
   */
  function exposeScene(P, W, H) {
    if (!shot.exposed) readGround();         // (the page's ground, read as a motion begins)
    const { n, steps, soft, travel, reads } = P, jit = exposureJitter(n, expo.jitter), weights = exposureWeights(n, soft, 1, expo.weights), Mc = expo.M;
    if (reads > 1) drawWays(P);
    bindExposure();
    let layer = 0, summed = 0;
    for (let i = 0; i < n; i++) {
      const at = stepsAgo(((i + 0.5) / n) * steps, travel);
      matricesOf(at, Mc);
      shiftCamera(Mc, 2 * jit[2 * i] / W, 2 * jit[2 * i + 1] / H);
      expo.much[layer] = weights[i];
      drawMoment(Mc, at.radius, layer);
      if (++layer === EXPOSE_LAYERS ? i < n - 1 || reads > 1 : i === n - 1 && reads > 1) { addMoments(layer, summed === 0, W, H); summed++; layer = 0; }
    }
    outMoments(layer, summed, reads, W, H);
    afterExposure();
    expo.warm = true;
  }
  /**
   * Before a still is drawn: the shutter's buffers made, and one moment taken through every pass of an exposure (onto
   * the canvas: one pixel, which the still then draws over). So the first frame of a motion waits for no buffer and
   * for no pipeline of the GPU's.
   */
  function warmExposure(W, H) {
    if (expo.warm || !shutterOn() || !ensureExposure(W, H)) return;
    readGround();
    if (expo.sum && expo.joins) drawWays({ n: 1, steps: 0, travel: 0 });
    bindExposure();
    expo.much.fill(1 / EXPOSE_LAYERS);
    for (let layer = EXPOSE_LAYERS - 1; layer >= 0; layer--) drawMoment(M, cam.radius, layer);   // (every layer: a GPU makes each ready at its first use)
    pane.G.signs.first();
    if (expo.sum) addMoments(EXPOSE_LAYERS, true, W, H);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1);
    outMoments(EXPOSE_LAYERS, expo.sum ? 1 : 0, 1, W, H);
    gl.disable(gl.SCISSOR_TEST);
    afterExposure();
    expo.warm = true;
  }
  /**
   * The picture: a still, drawn onto the canvas as ever; or, of a step of the camera, what the page's shutter would have
   * taken of it, with P.n moments or as many as this context can add up (P says so then); P.n is 0 for a still.
   */
  function drawPlanned(P, W, H) {
    if (P.n && !ensureExposure(W, H)) { P.n = 0; P.why = 'none'; }
    if (P.n) exposeScene(count(P), W, H);                // (counted again: what this context can add up is known by now)
    else {
      if (expo.warmNext) { expo.warmNext = false; warmExposure(W, H); }             // (before the still: nothing of it is left on the canvas)
      drawScene(M, cam.radius, null);
    }
  }
  /**
   * After a still: when neither the view nor what is seen has changed for EXPOSE_WARM_MS, it is drawn once more with the
   * shutter made ready before it. (A print that flows over it, as the Jets do, brings pictures all the while: the next of them does it.)
   */
  function armWarm() {
    if (expo.warm || expo.warmTimer || !canExpose() || typeof setTimeout !== 'function' || !shutterOn()) return;
    expo.warmTimer = setTimeout(() => {
      expo.warmTimer = 0;
      if (pane.lost || expo.warm || !pane.G) return;
      const now = performance.now(), rested = now - shot.since > 0.8 * EXPOSE_WARM_MS && !isAnimating();
      expo.warmNext = rested;
      if (rested && now - shot.at > 0.8 * EXPOSE_WARM_MS) drawNow(); else armWarm();
    }, EXPOSE_WARM_MS);
  }

  function setShutter(v) { expo.on = v; expo.guard.reset(); armWarm(); }
  /** The frame on the canvas, or, when the view has moved since, the frame about to be drawn (R.blurInfo, at the top of render3d.js). */
  function blurInfo() {
    let P = expo.told;
    if (shot.valid && shot.version !== pane.camVersion && pane.G && !pane.lost && !pane.inDraw) {   // the frame about to be drawn
      frameMatrices();
      P = planFrame(performance.now(), expo.peek);
    }
    const open = P.n > 0;
    return { ok: canExpose(), on: shutterOn(), blurActive: open, moments: P.n, travel: P.travel, steps: open ? P.steps : 0, reads: P.reads,
      gap: open ? P.gap : 0, capped: open && P.capped, most: mostMoments(), why: P.why, warm: expo.warm, draws: expo.draws, smears: expo.smears };
  }

  return { planFrame, keepShot, drawPlanned, setShutter, blurInfo };
}
