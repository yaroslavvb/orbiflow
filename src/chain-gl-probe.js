// chain-gl-probe.js — the small copy of the picture that the page judges itself by: the frame just drawn on the chain
// renderer's canvas (chain-gl.js) is shrunk on the GPU, copied into a buffer, and read there once a fence says it has
// come, so that no frame waits for it. disc.js asks for a copy (kickGlProbe) and collects it (pollGlProbe).

import { rimRects } from './disc-rim-gap.js';
import { createGlBuffer, createColorTex, attachTex2D, safeDel } from './gl-utils.js';

// A 32-square grid aliases the repeating lines of fast Voronoi into
// apparent changes in thickness (442, episode 13133). Read the existing
// 64-square stage for that print, keeping the ordinary 32-square probe
// and the same detector thresholds for all the others.
const PROBE_SIZE = 32, LINE_PROBE_SIZE = 64;
const PROBE_MIP_SIZES = [256, 128, LINE_PROBE_SIZE];
const PROBE_BYTES = LINE_PROBE_SIZE * LINE_PROBE_SIZE * 4;
const probeSize = meta => meta?.source === 'chain' ? LINE_PROBE_SIZE : PROBE_SIZE;

/**
 * The probe of one canvas.
 *   canvas, getGl()          what is read, and its context (null until there is one)
 *   isReady(), isActive()    whether the context stands, with its programs; whether the canvas is shown
 */
export function createPixelProbe({ canvas, getGl, isReady, isActive }) {
  const probeMipTex = PROBE_MIP_SIZES.map(() => null);
  const probeMipFbo = PROBE_MIP_SIZES.map(() => null);
  let probeFbo = null, probeTex = null;
  const probePbos = [null, null], probeSyncs = [null, null];
  const probePending = [false, false], probeMeta = [null, null], probeSeq = [0, 0];
  let nextProbeSeq = 1, probeWriteSlot = 0, probeFailed = false, drewDefaultFboThisFrame = false;
  const lineBufs = [new Uint8Array(PROBE_BYTES), new Uint8Array(PROBE_BYTES)];
  const probeBufs = lineBufs.map(buf => buf.subarray(0, PROBE_SIZE * PROBE_SIZE * 4));
  // The normal 32-square view fills one quarter of the existing line
  // buffer. Two close-ups of the moving rim fit in the next quarter.
  const rimBufs = lineBufs.map(buf => buf.subarray(0, 2 * PROBE_SIZE * PROBE_SIZE * 4));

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
    for (let i = 0; i < 2; i++) {
      safeDel(gl, 'deleteSync', probeSyncs[i]);
      safeDel(gl, 'deleteBuffer', probePbos[i]);
      probePbos[i] = null;
    }
  }

  function resetPixelProbe() {
    const gl = getGl();
    drewDefaultFboThisFrame = false;
    for (let i = 0; i < 2; i++) {
      safeDel(gl, 'deleteSync', probeSyncs[i]);
      probeSyncs[i] = null; probePending[i] = false; probeMeta[i] = null; probeSeq[i] = 0;
      probePbos[i] = null;
    }
    for (let i = 0; i < PROBE_MIP_SIZES.length; i++) probeMipTex[i] = probeMipFbo[i] = null;
    probeFbo = probeTex = null;
    probeWriteSlot = 0;
    probeFailed = false;
  }

  function makeProbeTarget(gl, size) {
    const tex = createColorTex(gl, size, size);
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) { safeDel(gl, 'deleteTexture', tex); safeDel(gl, 'deleteFramebuffer', fbo); return null; }
    attachTex2D(gl, fbo, tex);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      safeDel(gl, 'deleteFramebuffer', fbo);
      safeDel(gl, 'deleteTexture', tex);
      return null;
    }
    return { tex, fbo };
  }

  function ensurePixelProbe() {
    const gl = getGl();
    if (probeFailed || !gl || !isReady()) return false;
    if (probeFbo && probeTex && probePbos[0] && probePbos[1]) return true;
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
      const usage = gl.STREAM_COPY || gl.STREAM_READ;
      const p0 = createGlBuffer(gl, gl.PIXEL_PACK_BUFFER, PROBE_BYTES, usage);
      const p1 = createGlBuffer(gl, gl.PIXEL_PACK_BUFFER, PROBE_BYTES, usage);
      if (!fin || !p0 || !p1) {
        if (fin) { safeDel(gl, 'deleteFramebuffer', fin.fbo); safeDel(gl, 'deleteTexture', fin.tex); }
        safeDel(gl, 'deleteBuffer', p0); safeDel(gl, 'deleteBuffer', p1);
        disposePixelProbe();
        probeFailed = true;
        return false;
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      probeTex = fin.tex; probeFbo = fin.fbo; probePbos[0] = p0; probePbos[1] = p1;
      return true;
    } catch {
      disposePixelProbe();
      probeFailed = true;
      return false;
    }
  }

  function kickPixelProbe(meta = null) {
    if (!isReady() || !isActive() || probeFailed || !drewDefaultFboThisFrame) return false;
    const gl = getGl(), w = canvas.width, h = canvas.height;
    const size = probeSize(meta);
    if (!(w >= size && h >= size) || !ensurePixelProbe()) return false;
    const slot = probeWriteSlot;
    if (probePending[slot]) return false;
    try {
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
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      if (meta?.rimRegion && size === PROBE_SIZE) {
        // Reuse the completed downsample target, buffer and fence.
        // Stack the opposite arcs with their outsides first.
        const a = rimRects(meta.rimRegion, w, h);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.blitFramebuffer(a.x, h - a.y, a.x + a.w, h - a.y - a.h, 0, 0, 32, 16, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.blitFramebuffer(a.x, a.y, a.x + a.w, a.y + a.h, 0, 16, 32, 32, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target);
        gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, probeBufs[slot].length);
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      probeSyncs[slot] = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (meta && meta.flush === true && typeof gl.flush === 'function') gl.flush();
      probeMeta[slot] = meta;
      probeSeq[slot] = nextProbeSeq++;
      probePending[slot] = true;
      probeWriteSlot = 1 - slot;
      return true;
    } catch {
      try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
      try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); } catch {}
      probeFailed = true;
      return false;
    }
  }

  const hasPixelProbePending = () => Boolean(probePending[0] || probePending[1]);

  function pollPixelProbe() {
    const gl = getGl();
    if (!isReady() || !gl || probeFailed) {
      return { buf: null, w: PROBE_SIZE, h: PROBE_SIZE, pending: false, meta: null, results: [] };
    }
    const results = [], order = probeSeq[0] <= probeSeq[1] ? [0, 1] : [1, 0];
    for (const slot of order) {
      if (!probePending[slot] || !probeSyncs[slot]) continue;
      const st = gl.clientWaitSync(probeSyncs[slot], 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) continue;
      gl.deleteSync(probeSyncs[slot]);
      probeSyncs[slot] = null; probePending[slot] = false;
      const slotMeta = probeMeta[slot];
      probeMeta[slot] = null; probeSeq[slot] = 0;
      if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED) {
        try {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
          const size = probeSize(slotMeta), buf = size === LINE_PROBE_SIZE ? lineBufs[slot] : probeBufs[slot];
          const withRim = slotMeta?.rimRegion && size === PROBE_SIZE;
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, withRim ? rimBufs[slot] : buf);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          const result = { buf, w: size, h: size, meta: slotMeta };
          if (withRim) result.rim = rimBufs[slot].slice(buf.length);
          results.push(result);
        } catch {
          try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
        }
      }
    }
    const last = results.length > 0 ? results[results.length - 1] : null;
    return {
      buf: last ? last.buf : null, w: last?.w || PROBE_SIZE, h: last?.h || PROBE_SIZE,
      pending: hasPixelProbePending(),
      meta: last ? last.meta : null, results,
    };
  }

  return {
    ensurePixelProbe, kickPixelProbe, pollPixelProbe, hasPixelProbePending, resetPixelProbe,
    markDefaultFboDrawn: () => { drewDefaultFboThisFrame = true; },
    clearDefaultFboDrawn: () => { drewDefaultFboThisFrame = false; },
  };
}
