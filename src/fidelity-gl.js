// fidelity-gl.js — WebGL2 2-pass downsample/reduce + async 2-slot PBO readback pipeline for fidelity.js.

import { QUAD_VS, DOWNSAMPLE_FS, REDUCE_FS, STATS_FS } from './fidelity-math.js';
import { linkProgram } from './gl-utils.js';

const DS_SIZE = 64;
const BLK_SIZE = 4;
const PBO_BYTES = BLK_SIZE * (BLK_SIZE + 1) * 4; // UHP uses one extra row for changes at the two edges

const safeGetParam = (gl, pname) => { try { return gl.getParameter(pname); } catch { return undefined; } };

function makeTexFbo(gl, size, height = size) {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fbo = gl.createFramebuffer();
  if (!fbo) { gl.deleteTexture(tex); return null; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(fbo); gl.deleteTexture(tex);
    return null;
  }
  return { tex, fbo };
}

function parseShiftUv(shiftUv) {
  if (Array.isArray(shiftUv)) return [Number.isFinite(shiftUv[0]) ? shiftUv[0] : 0, Number.isFinite(shiftUv[1]) ? shiftUv[1] : 0];
  if (shiftUv && typeof shiftUv === 'object') return [Number.isFinite(shiftUv.x) ? shiftUv.x : 0, Number.isFinite(shiftUv.y) ? shiftUv.y : 0];
  return [0, 0];
}

/** Create the WebGL2 PBO readback pipeline controller used by `createFidelityTracker`. */
export function createFidelityGL({
  useSpatialStats = false,
  isQualityHint = () => false,
  getEpoch = () => 0,
  getPpt = () => null,
  onRedBytes = () => {},
  onStatsBytes = () => {},
} = {}) {
  let glCtx = null, failedGl = null, vao = null, ownsVao = false, gpuReady = false;
  let dsProg = null, dsLocSrc = null, dsLocTexel = null;
  let redProg = null, redLocCurr = null, redLocPrev = null, redLocShift = null, redLocZoom = null, redLocDiscMask = null, redLocRot = null, redLocAspect = null;
  let statsProg = null, statsLocCurr = null;
  const dsSlots = [null, null];
  let redTarget = null, statsTarget = null;
  const mkPair = () => ({ pbos: [null, null], syncs: [null, null], pending: [false, false], meta: [null, null], seq: [0, 0], writeSlot: 0 });
  const redQ = mkPair(), statsQ = mkPair();
  let nextPboSeq = 1, redKickCount = 0, dsWriteSlot = 0, prevValid = false, hasMaxBlend = false, lastSampleAt = -Infinity;
  const readBuf = new Uint8Array(PBO_BYTES), statsReadBuf = new Uint8Array(PBO_BYTES);

  const batch = { count: 0, epoch: 0, speedPx: 0, flowPx: 0, zooming: false, moving: false, sliding: false, shuttering: false, hint: '', ppt: null, discMask: null, aspect: 1, isHyperbolicDisc: false, isUhPlane: false };

  function resetBatch(epoch = getEpoch()) {
    batch.count = 0; batch.epoch = epoch; batch.speedPx = 0; batch.flowPx = 0;
    batch.zooming = false; batch.moving = false; batch.sliding = false; batch.shuttering = false;
    batch.hint = ''; batch.ppt = null; batch.discMask = null; batch.aspect = 1; batch.isHyperbolicDisc = false; batch.isUhPlane = false;
  }

  const snapshotBatchMeta = () => ({
    epoch: batch.epoch, speedPx: batch.speedPx, flowPx: batch.flowPx,
    zooming: batch.zooming, moving: batch.moving, sliding: batch.sliding, shuttering: batch.shuttering,
    causeHint: batch.hint || 'visual-jump', ppt: batch.ppt, discMask: batch.discMask,
    aspect: batch.aspect, isHyperbolicDisc: batch.isHyperbolicDisc, isUhPlane: batch.isUhPlane,
  });

  function deleteTarget(g, t) {
    if (!t) return null;
    try { g.deleteFramebuffer(t.fbo); } catch {}
    try { g.deleteTexture(t.tex); } catch {}
    return null;
  }

  function clearPair(g, q) {
    for (let i = 0; i < 2; i++) {
      if (g && q.syncs[i]) { try { g.deleteSync(q.syncs[i]); } catch {} }
      if (g && q.pbos[i]) { try { g.deleteBuffer(q.pbos[i]); } catch {} }
      q.syncs[i] = null; q.pbos[i] = null; q.pending[i] = false; q.meta[i] = null; q.seq[i] = 0;
    }
    q.writeSlot = 0;
  }

  function disposeGL() {
    const g = glCtx;
    clearPair(g, redQ);
    clearPair(g, statsQ);
    if (g) {
      dsSlots[0] = deleteTarget(g, dsSlots[0]);
      dsSlots[1] = deleteTarget(g, dsSlots[1]);
      redTarget = deleteTarget(g, redTarget);
      statsTarget = deleteTarget(g, statsTarget);
      if (dsProg) { try { g.deleteProgram(dsProg); } catch {} dsProg = null; }
      if (redProg) { try { g.deleteProgram(redProg); } catch {} redProg = null; }
      if (statsProg) { try { g.deleteProgram(statsProg); } catch {} statsProg = null; }
      if (ownsVao && vao) { try { g.deleteVertexArray(vao); } catch {} }
    }
    glCtx = null; vao = null; ownsVao = false; gpuReady = false; prevValid = false; hasMaxBlend = false;
    resetBatch();
    dsWriteSlot = 0;
    dsLocSrc = dsLocTexel = redLocCurr = redLocPrev = redLocShift = redLocZoom = redLocDiscMask = redLocRot = redLocAspect = statsLocCurr = null;
  }

  function allocPboPair(g, q) {
    for (let i = 0; i < 2; i++) {
      const buf = g.createBuffer();
      if (!buf) return false;
      q.pbos[i] = buf;
      g.bindBuffer(g.PIXEL_PACK_BUFFER, buf);
      g.bufferData(g.PIXEL_PACK_BUFFER, PBO_BYTES, g.STREAM_COPY || g.STREAM_READ);
      q.pending[i] = false; q.meta[i] = null; q.seq[i] = 0; q.syncs[i] = null;
    }
    return true;
  }

  function attachGL(gl, emptyVao) {
    if (gl && gl === failedGl) { gpuReady = false; return false; }
    if (gl !== failedGl) failedGl = null;
    disposeGL();
    if (!gl || typeof gl.createProgram !== 'function' || typeof gl.createShader !== 'function'
      || typeof gl.createFramebuffer !== 'function' || typeof gl.createTexture !== 'function'
      || typeof gl.createBuffer !== 'function' || typeof gl.fenceSync !== 'function'
      || typeof gl.clientWaitSync !== 'function' || typeof gl.getBufferSubData !== 'function'
      || !gl.PIXEL_PACK_BUFFER || !gl.SYNC_GPU_COMMANDS_COMPLETE
      || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
      gpuReady = false;
      return false;
    }
    const prevFbo = safeGetParam(gl, gl.FRAMEBUFFER_BINDING);
    const prevTex = safeGetParam(gl, gl.TEXTURE_BINDING_2D);
    const prevPbo = safeGetParam(gl, gl.PIXEL_PACK_BUFFER_BINDING);

    glCtx = gl;
    if (emptyVao) { vao = emptyVao; ownsVao = false; }
    else if (typeof gl.createVertexArray === 'function') { vao = gl.createVertexArray(); ownsVao = true; }

    try {
      dsProg = linkProgram(gl, QUAD_VS, DOWNSAMPLE_FS, 'fidelity-ds');
      redProg = linkProgram(gl, QUAD_VS, REDUCE_FS, 'fidelity-red');
      if (useSpatialStats) statsProg = linkProgram(gl, QUAD_VS, STATS_FS, 'fidelity-stats');
      if (!dsProg || !redProg || (useSpatialStats && !statsProg) || !vao) { failedGl = gl; disposeGL(); return false; }
    } catch { failedGl = gl; disposeGL(); return false; }

    dsLocSrc = gl.getUniformLocation(dsProg, 'uSrc'); dsLocTexel = gl.getUniformLocation(dsProg, 'uTexel');
    redLocCurr = gl.getUniformLocation(redProg, 'uCurr'); redLocPrev = gl.getUniformLocation(redProg, 'uPrev');
    redLocShift = gl.getUniformLocation(redProg, 'uShiftUv'); redLocZoom = gl.getUniformLocation(redProg, 'uZoomRatio');
    redLocDiscMask = gl.getUniformLocation(redProg, 'uDiscMask'); redLocRot = gl.getUniformLocation(redProg, 'uRotRad');
    redLocAspect = gl.getUniformLocation(redProg, 'uAspect');
    if (statsProg) statsLocCurr = gl.getUniformLocation(statsProg, 'uCurr');

    dsSlots[0] = makeTexFbo(gl, DS_SIZE); dsSlots[1] = makeTexFbo(gl, DS_SIZE);
    redTarget = makeTexFbo(gl, BLK_SIZE, BLK_SIZE + 1);
    if (statsProg) statsTarget = makeTexFbo(gl, BLK_SIZE);
    if (!dsSlots[0] || !dsSlots[1] || !redTarget || (statsProg && !statsTarget)
      || !allocPboPair(gl, redQ) || (statsProg && !allocPboPair(gl, statsQ))) {
      disposeGL();
      return false;
    }

    gl.bindBuffer(gBufferTarget(gl), prevPbo !== undefined ? prevPbo : null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo !== undefined ? prevFbo : null);
    if (prevTex !== undefined) gl.bindTexture(gl.TEXTURE_2D, prevTex);
    gpuReady = true; prevValid = false; redKickCount = 0;
    hasMaxBlend = typeof gl.blendEquation === 'function' && typeof gl.blendFunc === 'function' && !!gl.MAX && !!gl.ONE;
    batch.count = 0; batch.epoch = getEpoch();
    return true;
  }

  const gBufferTarget = (gl) => gl.PIXEL_PACK_BUFFER;

  function pushPboReadback(g, q, fbo, meta) {
    const slot = q.writeSlot;
    if (q.pending[slot]) return false;
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, q.pbos[slot]);
    g.readPixels(0, 0, BLK_SIZE, q === redQ && meta.isUhPlane ? BLK_SIZE + 1 : BLK_SIZE, g.RGBA, g.UNSIGNED_BYTE, 0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    q.syncs[slot] = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    q.pending[slot] = true;
    q.seq[slot] = nextPboSeq++;
    q.meta[slot] = meta;
    q.writeSlot = 1 - slot;
    return true;
  }

  function submitStatsToPbo(g, currSlotIdx, meta) {
    if (!statsProg || !statsTarget || statsQ.pending[statsQ.writeSlot]) return false;
    const src = dsSlots[currSlotIdx];
    if (!src) return false;
    g.bindFramebuffer(g.FRAMEBUFFER, statsTarget.fbo);
    g.viewport(0, 0, BLK_SIZE, BLK_SIZE);
    g.useProgram(statsProg);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, src.tex);
    if (statsLocCurr !== null) g.uniform1i(statsLocCurr, 0);
    g.bindVertexArray(vao);
    g.drawArrays(g.TRIANGLES, 0, 3);
    return pushPboReadback(g, statsQ, statsTarget.fbo, meta);
  }

  function submitRedToPbo(g, meta, statsCurrIdx = -1, pboOpts = null) {
    if (!pushPboReadback(g, redQ, redTarget.fbo, meta)) return false;
    redKickCount += 1;
    if (statsCurrIdx >= 0 && !(pboOpts && pboOpts.skipStats)) submitStatsToPbo(g, statsCurrIdx, meta);
    if (!(pboOpts && pboOpts.flush === false) && typeof g.flush === 'function') g.flush();
    return true;
  }

  function pollPair(g, q, buf, curEpoch, onBytes) {
    const order = q.seq[0] <= q.seq[1] ? [0, 1] : [1, 0];
    for (const slot of order) {
      if (!q.pending[slot] || !q.syncs[slot]) continue;
      const status = g.clientWaitSync(q.syncs[slot], 0, 0);
      if (status === g.TIMEOUT_EXPIRED) continue;
      g.deleteSync(q.syncs[slot]);
      q.syncs[slot] = null;
      q.pending[slot] = false;
      const meta = q.meta[slot];
      q.meta[slot] = null;
      if (status !== g.ALREADY_SIGNALED && status !== g.CONDITION_SATISFIED) continue;
      g.bindBuffer(g.PIXEL_PACK_BUFFER, q.pbos[slot]);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, buf);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      if (meta && meta.epoch === curEpoch) onBytes(buf, meta);
    }
  }

  function pollPendingPBOs(nowT, ringSlot) {
    if (!gpuReady || !glCtx) return;
    const curEpoch = getEpoch();
    pollPair(glCtx, redQ, readBuf, curEpoch, (b, m) => onRedBytes(b, m, nowT, ringSlot));
    if (statsProg) pollPair(glCtx, statsQ, statsReadBuf, curEpoch, (b, m) => onStatsBytes(b, nowT, m));
  }

  function sampleFrame(srcTex, wPx, hPx, opts, nowT, ringSlot, activeHint) {
    lastSampleAt = nowT;
    const deferReadback = Boolean(opts.deferReadback);
    if (!deferReadback) pollPendingPBOs(nowT, ringSlot);
    if (!gpuReady || !glCtx || !srcTex || !(wPx > 0) || !(hPx > 0)) return;
    const g = glCtx;
    if (typeof g.isContextLost === 'function' && g.isContextLost()) { gpuReady = false; return; }

    g.disable(g.SCISSOR_TEST); g.disable(g.BLEND); g.disable(g.DEPTH_TEST); g.disable(g.CULL_FACE);
    g.bindVertexArray(vao);

    const currIdx = dsWriteSlot, prevIdx = 1 - currIdx;
    const currTarget = dsSlots[currIdx], prevTarget = dsSlots[prevIdx];
    g.bindFramebuffer(g.FRAMEBUFFER, currTarget.fbo);
    g.viewport(0, 0, DS_SIZE, DS_SIZE);
    g.useProgram(dsProg);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, srcTex);
    g.uniform1i(dsLocSrc, 0);
    g.uniform2f(dsLocTexel, 1 / wPx, 1 / hPx);
    g.drawArrays(g.TRIANGLES, 0, 3);

    const curEpoch = getEpoch(), curPpt = getPpt();
    let didMaxBlend = false;
    if (opts.skipCompare) {
      resetBatch(curEpoch);
    } else if (prevValid && (deferReadback || !redQ.pending[redQ.writeSlot])) {
      const [sx, sy] = parseShiftUv(opts.shiftUv);
      const zoomRatio = Number.isFinite(opts.zoomRatio) && opts.zoomRatio > 0.05 && opts.zoomRatio < 20 ? opts.zoomRatio : 1.0;
      const warpZoom = Number.isFinite(opts.warpZoom) && opts.warpZoom > 0.05 && opts.warpZoom < 20 ? opts.warpZoom : zoomRatio;
      const curSpeed = Number.isFinite(opts.speedPx) ? Math.max(0, opts.speedPx) : 0;
      const curFlowPx = Number.isFinite(opts.flowPx) ? Math.max(0, opts.flowPx) : curSpeed;
      const curZooming = Boolean(opts.zooming), curMoving = Boolean(opts.moving), curSliding = Boolean(opts.sliding), curShuttering = Boolean(opts.shuttering);
      const isUhPlane = !!opts.isUhPlane;
      const maxBatchFrames = Number.isFinite(opts.maxBatchFrames) ? Math.max(1, Math.min(32, Math.round(opts.maxBatchFrames))) : 4;
      const pboOpts = { flush: opts.flushReadback ? true : (opts.flushPbo !== false), skipStats: Boolean(opts.skipStats) };

      if (deferReadback && batch.count > 0 && (
        isUhPlane !== batch.isUhPlane || curMoving !== batch.moving || curSliding !== batch.sliding || curShuttering !== batch.shuttering || curZooming !== batch.zooming
        || (Math.abs(curSpeed - batch.speedPx) > 64 && batch.count >= 4) || Boolean(activeHint) || batch.epoch !== curEpoch
      )) {
        if (batch.epoch === curEpoch && !redQ.pending[redQ.writeSlot]) submitRedToPbo(g, snapshotBatchMeta(), prevIdx, pboOpts);
        resetBatch(curEpoch);
      }

      const curDiscMask = Array.isArray(opts.discMask) ? opts.discMask : null;
      const curAspect = Number.isFinite(opts.aspect) && opts.aspect > 0 ? opts.aspect : wPx / Math.max(1, hPx);
      const curIsHypDisc = Boolean(opts.isHyperbolicDisc);
      if (deferReadback) {
        if (hasMaxBlend && batch.count > 0) {
          didMaxBlend = true;
          g.enable(g.BLEND); g.blendEquation(g.MAX); g.blendFunc(g.ONE, g.ONE);
          batch.count += 1;
          batch.speedPx = Math.max(batch.speedPx, curSpeed); batch.flowPx = Math.max(batch.flowPx, curFlowPx);
          batch.zooming ||= curZooming; batch.moving ||= curMoving; batch.sliding ||= curSliding; batch.shuttering ||= curShuttering;
          if (activeHint && (!batch.hint || isQualityHint(activeHint))) batch.hint = activeHint;
        } else {
          batch.count = 1; batch.epoch = curEpoch;
          batch.speedPx = curSpeed; batch.flowPx = curFlowPx;
          batch.zooming = curZooming; batch.moving = curMoving; batch.sliding = curSliding; batch.shuttering = curShuttering;
          batch.hint = activeHint;
        }
        batch.ppt = curPpt; batch.discMask = curDiscMask; batch.aspect = curAspect; batch.isHyperbolicDisc = curIsHypDisc; batch.isUhPlane = isUhPlane;
      }

      g.bindFramebuffer(g.FRAMEBUFFER, redTarget.fbo);
      g.viewport(0, 0, BLK_SIZE, isUhPlane ? BLK_SIZE + 1 : BLK_SIZE);
      g.useProgram(redProg);
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, currTarget.tex); g.uniform1i(redLocCurr, 0);
      g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, prevTarget.tex); g.uniform1i(redLocPrev, 1);
      g.uniform2f(redLocShift, sx, sy); g.uniform1f(redLocZoom, warpZoom);
      if (redLocRot !== null) g.uniform1f(redLocRot, Number.isFinite(opts.rotRad) ? opts.rotRad : 0);
      if (redLocAspect !== null) g.uniform1f(redLocAspect, curAspect);
      if (redLocDiscMask !== null && typeof g.uniform3f === 'function') {
        g.uniform3f(redLocDiscMask,
          curDiscMask && Number.isFinite(curDiscMask[0]) ? curDiscMask[0] : 0,
          curDiscMask && Number.isFinite(curDiscMask[1]) ? curDiscMask[1] : 0,
          curDiscMask && Number.isFinite(curDiscMask[2]) ? curDiscMask[2] : 0);
      }
      g.drawArrays(g.TRIANGLES, 0, 3);

      if (didMaxBlend) {
        g.disable(g.BLEND);
        if (g.FUNC_ADD) g.blendEquation(g.FUNC_ADD);
        if (g.ZERO !== undefined) g.blendFunc(g.ONE, g.ZERO);
      }

      if (!deferReadback) {
        submitRedToPbo(g, {
          epoch: curEpoch, speedPx: curSpeed, flowPx: curFlowPx, zooming: curZooming, moving: curMoving,
          sliding: curSliding, shuttering: curShuttering, causeHint: activeHint || 'visual-jump',
          ppt: curPpt, discMask: curDiscMask, aspect: curAspect, isHyperbolicDisc: curIsHypDisc, isUhPlane,
        }, currIdx);
      } else {
        const shouldKick = !hasMaxBlend || (!opts.deferKick && (batch.count >= maxBatchFrames || Boolean(activeHint))) || Boolean(opts.flushReadback);
        if (shouldKick && !redQ.pending[redQ.writeSlot] && submitRedToPbo(g, snapshotBatchMeta(), currIdx, pboOpts)) {
          resetBatch(curEpoch);
        }
      }
    }

    prevValid = true; dsWriteSlot = prevIdx;
    g.viewport(0, 0, wPx, hPx); g.activeTexture(g.TEXTURE0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null); g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.bindVertexArray(null); g.useProgram(null);
  }

  function pollReadback(t, ringSlot, opts = {}) {
    pollPendingPBOs(t, ringSlot);
    if (gpuReady && glCtx && batch.count > 0 && !redQ.pending[redQ.writeSlot]
      && (opts.flush || (opts.flushStale && t - lastSampleAt >= 32))) {
      const g = glCtx;
      if (!(typeof g.isContextLost === 'function' && g.isContextLost())) {
        if (submitRedToPbo(g, snapshotBatchMeta(), 1 - dsWriteSlot)) resetBatch(getEpoch());
        g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
      }
    }
  }

  return {
    attachGL, detachGL() { failedGl = null; disposeGL(); }, disposeGL, sampleFrame, pollReadback,
    onSuppress(epoch) { prevValid = false; resetBatch(epoch); },
    clearBatch() { resetBatch(getEpoch()); },
    isGpuReady: () => gpuReady,
    getKickCount: () => redKickCount,
    hasPendingReadback: () => Boolean(redQ.pending[0] || redQ.pending[1] || statsQ.pending[0] || statsQ.pending[1] || batch.count > 0),
    hasPendingPbo: () => Boolean(redQ.pending[0] || redQ.pending[1] || statsQ.pending[0] || statsQ.pending[1]),
  };
}
