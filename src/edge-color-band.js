// edge-color-band.js — Principle 10 visual meter for n-1214-204632:
// Detects a band of swapped/inverted colours along a flat picture's motion-leading edge
// (e.g. when a 2D plane motion-blur shutter wraps off-edge taps by an uncoloured lattice vector
// onto a colour-swapped copy). Compares continuous foreground strokes across the outer edge band
// against the same strokes just inside the exposure depth, controlled by a multi-phase interior
// sweep spanning a full wallpaper/frieze phase so normal interior neighbour smear at fast motion
// never triggers false positives. Pure analysis + optional async WebGL2 PBO strip probe.

const MAX_SPAN = 1024;
const PROBE_INTERVAL_MS = 450;
const PROBE_TIMEOUT_MS = 240;
const INTERIOR_PHASE_SPAN_CSS = 104;
const INTERIOR_PHASE_STEP_CSS = 4;
const NOTHING = { fgCssPx: 0, flipCssPx: 0, flipShare: 0 };

const dprOf = (dpr) => (Number.isFinite(dpr) && dpr > 0 ? dpr : 1);
const isLevel = (edge) => edge === 'bottom' || edge === 'top';
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Where the pixel `i` along an edge and `off + d` in from it stands in the `w x h` bytes. */
function inFrom(edge, w, h, flipY) {
  if (edge === 'left') return (i, d, off) => [off + d, i];
  if (!isLevel(edge)) return (i, d, off) => [w - 1 - off - d, i];
  return (edge === 'bottom') === !!flipY ? (i, d, off) => [i, off + d] : (i, d, off) => [i, h - 1 - off - d];
}

function medianOf(arr, fallback) {
  if (!arr.length) return fallback;
  arr.sort((a, b) => a - b);
  return arr[arr.length >> 1];
}

function estimateGround(bytes, count) {
  const bR = [], bG = [], bB = [];
  const step = Math.max(1, Math.floor(count / 512));
  for (let p = 0; p < count; p += step) {
    const o = p * 4;
    if (bytes[o + 3] < 128) continue;
    const r = bytes[o] / 255, g = bytes[o + 1] / 255, b = bytes[o + 2] / 255;
    if (Math.max(r, g, b) - Math.min(r, g, b) < 0.09) {
      bR.push(r); bG.push(g); bB.push(b);
    }
  }
  return [medianOf(bR, 0.075), medianOf(bG, 0.075), medianOf(bB, 0.09)];
}

function scanDepthNeeded(dpr, bandCssPx) {
  const safeDpr = dprOf(dpr);
  const band = Number.isFinite(bandCssPx) && bandCssPx > 0 ? bandCssPx : 8;
  const outerEnd = Math.max(2, Math.round(Math.min(5, Math.max(2, 0.45 * band)) * safeDpr));
  const innerStart = Math.max(outerEnd + 2, Math.round((band + 2) * safeDpr));
  const innerEnd = innerStart + Math.max(4, Math.round(5.5 * safeDpr));
  return { safeDpr, outerEnd, innerStart, innerEnd };
}

/** One look across the picture `pic` (`{ bytes, w, h, bg, dpr, bandCssPx }`): `span` pixels along, from `off` in. */
function scanAxis(pic, getXY, span, depthAvail, off = 0) {
  const { bytes, w, h, bg } = pic, { safeDpr, outerEnd, innerStart, innerEnd: needEnd } = scanDepthNeeded(pic.dpr, pic.bandCssPx);
  const innerEnd = Math.min(depthAvail, needEnd);
  if (!(innerEnd > innerStart) || !(span > 0)) return NOTHING;
  let fgCols = 0, flipCols = 0;
  for (let i = 0; i < span; i++) {
    let rO = 0, gO = 0, bO = 0, nO = 0;
    let rI = 0, gI = 0, bI = 0, nI = 0;
    let minBridge = 1;
    for (let d = 0; d < innerEnd; d++) {
      const [x, y] = getXY(i, d, off);
      if (x < 0 || x >= w || y < 0 || y >= h) { minBridge = 0; break; }
      const o = (y * w + x) * 4;
      const a = bytes[o + 3];
      if (a < 128) { minBridge = 0; break; }
      const r = bytes[o] / 255, g = bytes[o + 1] / 255, b = bytes[o + 2] / 255;
      const fg = Math.max(Math.abs(r - bg[0]), Math.abs(g - bg[1]), Math.abs(b - bg[2]));
      if (d <= innerStart && fg < minBridge) minBridge = fg;
      if (d < outerEnd) { rO += r; gO += g; bO += b; nO++; }
      else if (d >= innerStart) { rI += r; gI += g; bI += b; nI++; }
    }
    if (!nO || !nI || minBridge < 0.08) continue;
    rO /= nO; gO /= nO; bO /= nO;
    rI /= nI; gI /= nI; bI /= nI;
    const fgO = Math.max(Math.abs(rO - bg[0]), Math.abs(gO - bg[1]), Math.abs(bO - bg[2]));
    const fgI = Math.max(Math.abs(rI - bg[0]), Math.abs(gI - bg[1]), Math.abs(bI - bg[2]));
    if (fgO < 0.14 || fgI < 0.14) continue;
    const rgO = rO - gO, ybO = 0.5 * (rO + gO) - bO, chrO = Math.hypot(rgO, ybO);
    const rgI = rI - gI, ybI = 0.5 * (rI + gI) - bI, chrI = Math.hypot(rgI, ybI);
    if (chrO < 0.10 || chrI < 0.10) continue;
    fgCols++;
    const cosHue = (rgO * rgI + ybO * ybI) / (chrO * chrI);
    const rgbDist = Math.hypot(rO - rI, gO - gI, bO - bI);
    if (cosHue < 0.72 && rgbDist >= 0.18) flipCols++;
  }
  return {
    fgCssPx: +(fgCols / safeDpr).toFixed(1),
    flipCssPx: +(flipCols / safeDpr).toFixed(1),
    flipShare: fgCols > 0 ? +(flipCols / fgCols).toFixed(3) : 0,
  };
}

/**
 * Sweep interior slices across all available phase offsets so a periodic wallpaper/frieze colour
 * transition (e.g. adjacent opposite-colour scrolls smeared together at high speed) is measured at
 * its peak interior phase, eliminating phase-mismatch false positives against the canvas edge.
 */
function maxInteriorScan(pic, getXY, span, availDepth) {
  const { safeDpr, innerEnd } = scanDepthNeeded(pic.dpr, pic.bandCssPx);
  const sliceDepth = Math.min(availDepth, innerEnd);
  if (!(sliceDepth > 0) || !(span > 0)) return NOTHING;
  const extra = Math.max(0, availDepth - sliceDepth);
  const step = Math.max(2, Math.round(INTERIOR_PHASE_STEP_CSS * safeDpr));
  let best = NOTHING;
  const look = (off) => {
    const s = scanAxis(pic, getXY, span, sliceDepth, off);
    if (s.flipCssPx > best.flipCssPx || (s.flipCssPx === best.flipCssPx && s.flipShare > best.flipShare)) best = s;
  };
  for (let off = 0; off <= extra; off += step) look(off);
  if (extra > 0 && extra % step !== 0) look(extra);
  return best;
}

function summarizeEdge(edge, edgeStats, midStats) {
  const excessCssPx = +Math.max(0, edgeStats.flipCssPx - midStats.flipCssPx).toFixed(1);
  const detected = excessCssPx >= 8
    && edgeStats.flipShare >= 0.18
    && edgeStats.flipCssPx >= 2 * midStats.flipCssPx + 4;
  return {
    edge,
    fgCssPx: edgeStats.fgCssPx,
    flipCssPx: edgeStats.flipCssPx,
    midFlipCssPx: midStats.flipCssPx,
    excessCssPx,
    flipShare: edgeStats.flipShare,
    detected,
  };
}

/**
 * Evaluate one edge strip (`edgeBytes`, `w x h`) against an interior control block (`midBytes`,
 * `midW x midH`, defaulting to `w x h`). When `midBytes` is deeper than `edgeBytes` along the scan
 * axis, sweeps all interior phases to suppress normal neighbour-smear transitions.
 * When `flipY` is true (WebGL `readPixels` bottom-up order), row 0 is the bottom edge;
 * when `flipY` is false (2D canvas / PNG top-down order), row 0 is the top edge.
 */
export function detectEdgeStripPair(edgeBytes, midBytes, w, h, {
  edge = 'bottom', dpr = 1, bandCssPx = 8, flipY = true, midW = w, midH = h,
} = {}) {
  const horiz = isLevel(edge);
  const hasMid = !!(midBytes && midBytes.length >= midW * midH * 4 && midW > 0 && midH > 0);
  const bg = hasMid ? estimateGround(midBytes, midW * midH) : estimateGround(edgeBytes, w * h);
  const edgeStats = scanAxis({ bytes: edgeBytes, w, h, bg, dpr, bandCssPx }, inFrom(edge, w, h, flipY), horiz ? w : h, horiz ? h : w);
  const midStats = !hasMid ? NOTHING : maxInteriorScan(
    { bytes: midBytes, w: midW, h: midH, bg, dpr, bandCssPx }, inFrom(edge, midW, midH, flipY), horiz ? midW : midH, horiz ? midH : midW);
  return summarizeEdge(edge, edgeStats, midStats);
}

/**
 * Full-frame edge colour-band detector across all four edges (`bottom`, `top`, `left`, `right`)
 * against multi-phase interior control sweeps. Pure: takes RGBA bytes of a `(w, h)` frame.
 */
export function detectEdgeColorBand(rgba, w, h, { dpr = 1, bandCssPx = 8, flipY = false } = {}) {
  if (!rgba || rgba.length < w * h * 4 || w < 16 || h < 16) {
    return { detected: false, worstEdge: null, excessCssPx: 0, flipCssPx: 0, midFlipCssPx: 0, flipShare: 0, edges: {} };
  }
  const pic = { bytes: rgba, w, h, bg: estimateGround(rgba, w * h), dpr, bandCssPx };
  const maxDepth = Math.floor(Math.min(w, h) / 3);
  const { safeDpr, innerEnd } = scanDepthNeeded(dpr, bandCssPx);
  const phaseSpan = Math.round(INTERIOR_PHASE_SPAN_CSS * safeDpr);
  // The middle of a side `size` long, swept both ways: what the two edges across it are held against.
  const middle = (size, span, at) => {
    const avail = Math.min(Math.floor(size / 2), innerEnd + phaseSpan), from = Math.max(0, (size - avail) >> 1);
    const there = maxInteriorScan(pic, (i, d, off) => at(from + off + d, i), span, avail);
    const back = maxInteriorScan(pic, (i, d, off) => at(from + avail - 1 - off - d, i), span, avail);
    return there.flipCssPx >= back.flipCssPx ? there : back;
  };
  const midH = middle(h, w, (y, i) => [i, y]), midV = middle(w, h, (x, i) => [x, i]), edges = {};
  for (const edge of ['bottom', 'top', 'left', 'right']) {
    const horiz = isLevel(edge);
    edges[edge] = summarizeEdge(edge, scanAxis(pic, inFrom(edge, w, h, flipY), horiz ? w : h, maxDepth), horiz ? midH : midV);
  }
  let best = edges.bottom;
  for (const k of ['top', 'left', 'right']) {
    if (edges[k].excessCssPx > best.excessCssPx) best = edges[k];
  }
  return {
    detected: best.detected,
    worstEdge: best.excessCssPx > 0 ? best.edge : null,
    excessCssPx: best.excessCssPx,
    flipCssPx: best.flipCssPx,
    midFlipCssPx: best.midFlipCssPx,
    flipShare: best.flipShare,
    edges,
  };
}

/**
 * Leading edge of a plane shutter exposure from SE(2) translation velocity `(vxCss, vyCss)` (Y-up CSS px/s).
 * The swapped band sits along the edge the pattern moves toward (bottom for dir=270 / vy<0, top for dir=90 / vy>0,
 * right for dir=0 / vx>0, left for dir=180 / vx<0).
 */
export function leadingEdgeOfMotion(vxCss, vyCss) {
  if (Math.abs(vxCss) >= Math.abs(vyCss)) return vxCss >= 0 ? 'right' : 'left';
  return vyCss >= 0 ? 'top' : 'bottom';
}

/**
 * Non-blocking WebGL2 PBO + fenceSync probe that reads the motion-leading edge strip and a multi-phase
 * interior control block from the active `chain-gl` canvas during blurred flat motion.
 */
export function createEdgeBandProbe() {
  let busy = false;
  let last = -Infinity;
  const ready = (t) => !busy && t - last >= PROBE_INTERVAL_MS;

  function sample(t, glCanvas, { edge = 'bottom', dpr = 1, bandCssPx = 8, valid = () => true, done = () => {} } = {}) {
    if (!ready(t) || !glCanvas) return false;
    const w = glCanvas.width | 0, h = glCanvas.height | 0;
    if (w < 32 || h < 32) return false;
    const gl = typeof glCanvas.getContext === 'function' ? glCanvas.getContext('webgl2') : null;
    if (!gl || !gl.fenceSync || !gl.getBufferSubData || gl.isContextLost()) return false;

    const safeDpr = dprOf(dpr);
    const horiz = isLevel(edge);
    const axisDim = horiz ? h : w;
    const stripDepth = Math.min(64, Math.floor(axisDim / 4), Math.max(12, Math.round((bandCssPx + 9) * safeDpr)));
    const midDepth = Math.min(Math.floor(axisDim / 2), stripDepth + Math.round(INTERIOR_PHASE_SPAN_CSS * safeDpr));
    const sw = horiz ? Math.min(w, MAX_SPAN) : stripDepth;
    const sh = horiz ? stripDepth : Math.min(h, MAX_SPAN);
    const mw = horiz ? sw : midDepth;
    const mh = horiz ? midDepth : sh;
    const sx0 = horiz ? ((w - sw) >> 1) : (edge === 'left' ? 0 : w - stripDepth);
    const sy0 = horiz ? (edge === 'bottom' ? 0 : h - stripDepth) : ((h - sh) >> 1);
    const midX = horiz ? sx0 : ((w - midDepth) >> 1);
    const midY = horiz ? ((h - midDepth) >> 1) : sy0;
    const edgeByteLen = sw * sh * 4;
    const midByteLen = mw * mh * 4;
    if (!(edgeByteLen > 0) || !(midByteLen > 0)) return false;

    const pbo = gl.createBuffer();
    if (!pbo) return false;
    last = t;
    const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const prevPbo = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    let fence = null;
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, edgeByteLen + midByteLen, gl.STREAM_READ);
      gl.readPixels(sx0, sy0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.readPixels(midX, midY, mw, mh, gl.RGBA, gl.UNSIGNED_BYTE, edgeByteLen);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    } catch {
      fence = null;
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, prevPbo);
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
    }
    if (!fence) { gl.deleteBuffer(pbo); return false; }

    busy = true;
    const started = nowMs();
    const release = () => { gl.deleteSync(fence); gl.deleteBuffer(pbo); };
    const pollNext = () => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(poll);
      else { busy = false; release(); }
    };
    const poll = () => {
      const now = nowMs();
      const alive = !gl.isContextLost() && valid() && w === glCanvas.width && h === glCanvas.height;
      const status = alive && now - started <= PROBE_TIMEOUT_MS ? gl.clientWaitSync(fence, 0, 0) : null;
      if (status === gl.TIMEOUT_EXPIRED) { pollNext(); return; }
      busy = false;
      try {
        if (status !== gl.ALREADY_SIGNALED && status !== gl.CONDITION_SATISFIED) return;
        const buf = new Uint8Array(edgeByteLen + midByteLen);
        const curPbo = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
        try { gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, buf); } finally { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, curPbo); }
        const edgeSlice = buf.subarray(0, edgeByteLen);
        const midSlice = buf.subarray(edgeByteLen, edgeByteLen + midByteLen);
        const res = detectEdgeStripPair(edgeSlice, midSlice, sw, sh, {
          edge, dpr: safeDpr, bandCssPx, flipY: true, midW: mw, midH: mh,
        });
        if (res.detected) done(res);
      } finally { release(); }
    };
    pollNext();
    return true;
  }

  return { ready, sample };
}
