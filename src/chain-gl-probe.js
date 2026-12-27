// chain-gl-probe.js — the small copy of the picture that the page judges itself by: the frame just drawn on the chain
// renderer's canvas (chain-gl.js) is shrunk on the GPU, copied into a buffer, and read there once a fence says it has
// come, so that no frame waits for it. disc.js asks for a copy (kickGlProbe) and collects it (pollGlProbe).
//
// Since Thu 24 Dec 2026 the meter looks at pictures that come one after the other (fidelity.js), and what a look costs is for
// the most part its fence and the reading back, not the picture made small. So such looks stand one behind the other in one
// buffer, behind one fence (canvas-probe.js does the same with the canvases that this painter does not draw).

import { rimRects } from './disc-rim-gap.js';
import { createGlBuffer, createColorTex, attachTex2D, safeDel } from './gl-utils.js';

// A 32-square grid aliases the repeating lines of fast Voronoi into
// apparent changes in thickness (442, episode 13133). Read the existing
// 64-square stage for that print, keeping the ordinary 32-square probe
// and the same detector thresholds for all the others.
const PROBE_SIZE = 32, LINE_PROBE_SIZE = 64;
const PROBE_MIP_SIZES = [256, 128, LINE_PROBE_SIZE];
const probeSize = meta => meta?.source === 'chain' ? LINE_PROBE_SIZE : PROBE_SIZE;
// A strip of looks: sixteen places of 32 by 32 px, for eight looks of that size and the close-ups of the rim beside them, or for
// four at 64. None waits longer than STRIP_MS for the others, nor is the card asked for a strip before READ_MS are over: each
// question makes the page wait for what the card's process is at, and by then one is enough.
const PLACE = PROBE_SIZE * PROBE_SIZE * 4, STRIP_BYTES = 16 * PLACE, STRIP_LOOKS = 8, STRIPS = 3, STRIP_MS = 100, READ_MS = 40;

/**
 * The probe of one canvas.
 *   canvas, getGl()          what is read, and its context (null until there is one)
 *   isReady(), isActive()    whether the context stands, with its programs; whether the canvas is shown
 */
export function createPixelProbe({ canvas, getGl, isReady, isActive }) {
  const probeMipTex = PROBE_MIP_SIZES.map(() => null);
  const probeMipFbo = PROBE_MIP_SIZES.map(() => null);
  let probeFbo = null, probeTex = null, probeFailed = false, drewDefaultFboThisFrame = false;
  // Each strip: its buffer on the card, its bytes here, and its looks: { at, bytes, size, meta, rim }. It is free, open (the looks
  // of now go in) or waits for the card.
  const strips = Array.from({ length: STRIPS }, () => ({ pbo: null, bytes: new Uint8Array(STRIP_BYTES), looks: [], used: 0, at: 0, sync: null }));
  let free = strips.slice(), open = null, waiting = [];

  function disposePixelProbe() {
    const gl = getGl();
    for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
      safeDel(gl, 'deleteFramebuffer', probeMipFbo[i]);
      safeDel(gl, 'deleteTexture', probeMipTex[i]);
      probeMipFbo[i] = probeMipTex[i] = null;
    }
    safeDel(gl, 'deleteFramebuffer', probeFbo);
    safeDel(gl, 'deleteTexture', probeTex);
    probeFbo = probeTex = null;
    for (const strip of strips) {
      safeDel(gl, 'deleteSync', strip.sync);
      safeDel(gl, 'deleteBuffer', strip.pbo);
      strip.pbo = strip.sync = null;
    }
  }

  function resetPixelProbe() {
    const gl = getGl();
    drewDefaultFboThisFrame = false;
    for (const strip of strips) {
      safeDel(gl, 'deleteSync', strip.sync);
      strip.pbo = strip.sync = null;
    }
    free = strips.slice(); open = null; waiting = [];
    for (let i = 0; i < PROBE_MIP_SIZES.length; i++) probeMipTex[i] = probeMipFbo[i] = null;
    probeFbo = probeTex = null;
    probeFailed = false;
  }

  function makeProbeTarget(gl, size) {
    const tex = createColorTex(gl, size, size);
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) { safeDel(gl, 'deleteTexture', tex); safeDel(gl, 'deleteFramebuffer', fbo); return null; }
    // (every card draws into RGBA8: asked whether it does, it answers when it is through with all it was told, and the frame waited)
    attachTex2D(gl, fbo, tex);
    return { tex, fbo };
  }

  function ensurePixelProbe() {
    const gl = getGl();
    if (probeFailed || !gl || !isReady()) return false;
    if (probeFbo && probeTex && strips.every(strip => strip.pbo)) return true;
    if (typeof gl.blitFramebuffer !== 'function' || typeof gl.fenceSync !== 'function'
      || typeof gl.clientWaitSync !== 'function' || typeof gl.getBufferSubData !== 'function'
      || !gl.PIXEL_PACK_BUFFER || !gl.READ_FRAMEBUFFER || !gl.DRAW_FRAMEBUFFER || !gl.SYNC_GPU_COMMANDS_COMPLETE) {
      probeFailed = true;
      return false;
    }
    try {
      for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
        const mip = makeProbeTarget(gl, PROBE_MIP_SIZES[i]);
        if (!mip) { disposePixelProbe(); probeFailed = true; return false; }
        probeMipTex[i] = mip.tex;
        probeMipFbo[i] = mip.fbo;
      }
      const fin = makeProbeTarget(gl, PROBE_SIZE);
      if (fin) { probeTex = fin.tex; probeFbo = fin.fbo; }
      for (const strip of strips) strip.pbo = createGlBuffer(gl, gl.PIXEL_PACK_BUFFER, STRIP_BYTES, gl.STREAM_COPY || gl.STREAM_READ);
      if (!fin || !strips.every(strip => strip.pbo)) {
        disposePixelProbe();
        probeFailed = true;
        return false;
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
    } catch {
      disposePixelProbe();
      probeFailed = true;
      return false;
    }
  }

  /** No other look goes into the open strip: from here on it waits for the card. */
  function closeStrip() {
    if (!open) return;
    const gl = getGl();
    open.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    open.at = performance.now();
    waiting.push(open);
    open = null;
  }

  /**
   * Take a look at the picture that was just drawn. `meta` comes back with its pixels. The looks of a picture that moves go
   * into one strip, until it is full or meta.last says that the next picture is not looked at.
   */
  function kickPixelProbe(meta = null) {
    if (!isReady() || !isActive() || probeFailed || !drewDefaultFboThisFrame) return false;
    const gl = getGl(), w = canvas.width, h = canvas.height;
    const size = probeSize(meta), bytes = size * size * 4, withRim = Boolean(meta?.rimRegion) && size === PROBE_SIZE;
    if (!(w >= size && h >= size) || !ensurePixelProbe()) return false;
    try {
      if (open && open.used + bytes + (withRim ? PLACE : 0) > STRIP_BYTES) closeStrip();
      if (!open) {
        open = free.shift() || null;
        if (!open) return false;      // (the card is far behind: this look is let go)
        open.looks = []; open.used = 0; open.at = performance.now();
      }
      let readFbo = null, rw = w, rh = h;
      for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
        const sz = PROBE_MIP_SIZES[i];
        if (sz === size) break;
        if (rw > sz || rh > sz) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFbo);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, probeMipFbo[i]);
          gl.blitFramebuffer(0, 0, rw, rh, 0, 0, sz, sz, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          if (readFbo === null) drewDefaultFboThisFrame = false;
          readFbo = probeMipFbo[i];
          rw = rh = sz;
        }
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFbo);
      const target = size === LINE_PROBE_SIZE ? probeMipFbo[probeMipFbo.length - 1] : probeFbo;
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(0, 0, rw, rh, 0, 0, size, size, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      if (readFbo === null) drewDefaultFboThisFrame = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, open.pbo);
      const look = { size, meta, at: open.used, rim: 0 };
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, look.at);
      open.used += bytes;
      if (withRim) {
        // Reuse the completed downsample target, buffer and fence.
        // Stack the opposite arcs with their outsides first.
        const a = rimRects(meta.rimRegion, w, h);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.blitFramebuffer(a.x, h - a.y, a.x + a.w, h - a.y - a.h, 0, 0, 32, 16, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.blitFramebuffer(a.x, h - a.foot - a.h, a.x + a.w, h - a.foot, 0, 16, 32, 32, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target);
        look.rim = open.used;
        gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, look.rim);
        open.used += PLACE;
      }
      open.looks.push(look);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!meta?.moving || meta.last || open.looks.length === STRIP_LOOKS) closeStrip();
      if (meta && meta.flush === true && typeof gl.flush === 'function') gl.flush();
      return true;
    } catch {
      try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
      try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); } catch {}
      probeFailed = true;
      return false;
    }
  }

  const hasPixelProbePending = () => Boolean(open || waiting.length);

  /** The looks whose pixels have come, in the order of their pictures: { buf, w, h, meta, rim }. A strip's bytes stand until it is read again. */
  function pollPixelProbe() {
    const gl = getGl(), results = [];
    if (!isReady() || !gl || probeFailed) return { pending: false, results };
    const now = performance.now();
    if (open && now - open.at >= STRIP_MS) closeStrip();
    while (waiting.length && now - waiting[0].at >= READ_MS) {
      const strip = waiting[0], st = gl.clientWaitSync(strip.sync, 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) break;
      waiting.shift(); free.push(strip);
      gl.deleteSync(strip.sync);
      strip.sync = null;
      if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED) continue;
      try {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, strip.pbo);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, strip.bytes.subarray(0, strip.used));
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        for (const { size, meta, at, rim } of strip.looks) {
          const result = { buf: strip.bytes.subarray(at, at + size * size * 4), w: size, h: size, meta };
          if (rim) result.rim = strip.bytes.slice(rim, rim + PLACE);
          results.push(result);
        }
      } catch {
        try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
      }
    }
    return { pending: hasPixelProbePending(), results };
  }

  return {
    ensurePixelProbe, kickPixelProbe, pollPixelProbe, hasPixelProbePending, resetPixelProbe,
    markDefaultFboDrawn: () => { drewDefaultFboThisFrame = true; },
    clearDefaultFboDrawn: () => { drewDefaultFboThisFrame = false; },
  };
}
