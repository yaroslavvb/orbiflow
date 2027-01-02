// fluid-gl-context.js — the engine's GL context: made when the print is first shown, with what this card can keep and how; lost, and
// come back.

import { classifyGpu, readGlRenderer } from './governor.js';
import { deviceView } from './device-profile.js';
import { probeFormat, createGlBuffer } from './gl-utils.js';
import { askBack, openContext } from './rooms.js';
import { turnsOf } from './first-draw.js';
import { NO_FRAME } from './fluid-gl-record.js';

export function installContext(ctx) {
  const { canvas } = ctx;
  let initTried = false;

  /** The class of this card, under the detector's two flags: the engine goes by it unless its maker gave it one. */
  function readCard(gl) {
    const maxTextureSize = typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined
      ? (Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0)
      : 0;
    ctx.glMaxTextureSize = maxTextureSize;
    const rendererNow = readGlRenderer(gl) || '';
    if (rendererNow) ctx.glRenderer = rendererNow;
    ctx.devGl = deviceView(ctx.devHead, classifyGpu(rendererNow, { ...ctx.detected, maxTextureSize }).gpuClass);
    if (!ctx.classGiven) ctx.dev = ctx.devGl;
  }

  /** What the fields, the fold's tables and the cached uv are kept in: the finest the card can draw into. */
  function chooseFormats(gl) {
    const can = (internal, format, type, filter) => probeFormat(gl, internal, format, type, filter);
    const rgba16f = can(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const rg16f = rgba16f && can(gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR);
    const r16f = rgba16f && can(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
    const rgba32fNearest = can(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    const rg32fNearest = gl.RG32F ? can(gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST) : false;
    const rgba16fNearest = rgba16f || can(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
    ctx.srgbFboCap = can(gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);

    const fmt = (internal, format, type, filter) => ({ internal, format, type, filter });
    const bytes = (filter) => fmt(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, filter);
    const halves = (filter) => fmt(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, filter);
    const floats = () => fmt(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    ctx.dyeFmt = rgba16f ? halves(gl.LINEAR) : bytes(gl.LINEAR);
    ctx.velFmt = rg16f ? fmt(gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR) : ctx.dyeFmt;
    ctx.scalarFmt = r16f ? fmt(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR) : ctx.velFmt;
    ctx.lutFmt = rgba32fNearest ? floats() : rgba16fNearest ? halves(gl.NEAREST) : bytes(gl.NEAREST);
    ctx.displayUvCuspFmt = rgba32fNearest ? floats() : null;
    ctx.displayUvFmt = rg32fNearest ? fmt(gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST) : (rgba32fNearest ? floats() : null);
    // (the ink's table of the fold, for a piece without colours of its own: foldDye in fluid-shaders-common.js)
    ctx.foldDyeFmt = rgba32fNearest && rg32fNearest ? ctx.displayUvFmt : ctx.lutFmt;
    ctx.simIsFloat = rgba16f;
    ctx.simFormatName = rgba16f ? (rg16f && r16f ? 'R16F/RG16F/RGBA16F' : 'RGBA16F') : 'RGBA8';
    ctx.rgba32fNearestCap = rgba32fNearest;
  }

  /** Nothing of another context is held: what was made on it, and what was put off. (`all`: nor the programs and grids in use, for a new one.) */
  function forgetContext(all) {
    if (all) {
      ctx.forgetPrograms();
      ctx.farLost();
      ctx.slideLost();
      ctx.filmLost();
      ctx.veil.lost();
      ctx.curShutScale = ctx.leastShutScale = 1.0;
      ctx.activeMovingTouch = false;
      ctx.gpuHotCoolFrames = 0;
      ctx.lastCuspCadence = 'auto';
      ctx.lastFlowTaps = null;
    }
    ctx.forgetChildren();
    ctx.clearLastViews();
    ctx.clearPendingPrograms();
    ctx.lastSceneTex = null;
    ctx.forgetPictures(all);
    ctx.losePaper(true);
    ctx.gpuHot = false;
  }

  function initResources() {
    const gl = ctx.gl = openContext(canvas, 'fluid', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    }, { isUsed: () => ctx.activeWant || ctx.isKept(), isDear: true, lost, back });
    if (!gl) return false;
    readCard(gl);
    ctx.parallelExt = gl.getExtension('KHR_parallel_shader_compile');
    ctx.hasParallelCompile = !!(ctx.parallelExt && typeof ctx.parallelExt.COMPLETION_STATUS_KHR === 'number');
    ctx.gpuMonitor.reinit(gl);
    chooseFormats(gl);
    ctx.resources2DReady = false;
    ctx.sparks.resetOnInit();
    forgetContext(true);
    if (ctx.holdOff) turnsOf(gl).holdWhile(ctx.holdOff);

    // (the walls of a hyperbolic piece have slot 0, the splats of a batch slot 1; a step's ink has 2, fluid-gl-ink.js)
    ctx.emptyVao = gl.createVertexArray();
    ctx.wallUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, ctx.wallBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ctx.wallUbo);
    ctx.splatUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, ctx.splatUboBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, ctx.splatUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    ctx.resetPrevRenderInfo();
    ctx.wrapFromTheFirst();
    ctx.setVp(0, 0);
    ctx.ready = true;
    ctx.sizeAhead();
    if (ctx.perfHooks && typeof ctx.perfHooks.registerGl === 'function') ctx.perfHooks.registerGl('fluid', gl);
    if (ctx.onGlChange) ctx.onGlChange(gl);
    return true;
  }

  function ensureGL() {
    // (on a context that is lost nothing can be made: what is asked for meanwhile is made when it comes back, below)
    if (ctx.lost) { askBack(ctx.gl); return false; }
    if (ctx.ready) return true;
    if (initTried) return false;
    initTried = true;
    try {
      return initResources();
    } catch {
      ctx.ready = false;
      return false;
    }
  }

  function lost() {
    ctx.dyeEpoch++;
    // (nor has any of it rested that could be made new: a ball has no cube left to draw that into. fluid-gl-film.js, renewInk)
    ctx.forgetOldInk();
    ctx.lost = true;
    ctx.ready = false;
    ctx.resources2DReady = false;
    ctx.active = false;
    forgetContext(false);
    ctx.cuspState.visValid = false;
    ctx.cuspState.warmupFrames = 0;
    ctx.gpuHotCoolFrames = 0;
    ctx.gpuMonitor.onContextLost();
    ctx.resetPrevRenderInfo();
    ctx.sparks.onContextLost();
    canvas.style.visibility = 'hidden';
    if (ctx.perfHooks && typeof ctx.perfHooks.unregisterGl === 'function') ctx.perfHooks.unregisterGl('fluid');
    if (ctx.onGlChange) ctx.onGlChange(null);
  }
  function back() {
    ctx.lost = false;
    initTried = false;
    if (ctx.activeWant && ensureGL()) {
      ctx.active = true;
      canvas.style.visibility = '';
      if (ctx.currentDomain) {
        const d = ctx.currentDomain;
        ctx.currentDomain = null;
        ctx.setDomain(d, { preserve: false, jetGrid: ctx.jetGrid });
      }
      if (ctx.lastRenderArgs) ctx.render(ctx.lastRenderArgs);
    }
  }

  /** Show the engine's canvas, over the page's own, or put it away. */
  function setVisible(on) {
    ctx.activeWant = !!on;
    if (ctx.activeWant && !ensureGL()) return;
    ctx.active = ctx.activeWant;
    ctx.restartDrs();
    // (called up again it holds a picture of long ago: it stays hidden until its next one, fluid-gl-frame.js, however often it is called)
    if (!ctx.active || !ctx.renderCount) canvas.style.visibility = ctx.active ? '' : 'hidden';
    if (ctx.active) ctx.setPendingDomain();
  }

  /** Is it to be shown, and its context on the way back? (Whoever waits for its picture asks for the context with that: the browser may have had none to give the time before.) */
  const isComing = () => ctx.activeWant && ctx.lost && !askBack(ctx.gl);

  Object.assign(ctx, {
    resetPrevRenderInfo() { Object.assign(ctx.prevRenderInfo, NO_FRAME); },
    setVisible, isComing,
  });
}
