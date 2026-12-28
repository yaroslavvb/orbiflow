// draw-beside.js — for a check: one moment of Draw laid by the canvas and by the graphics chip, and how far apart the two
// pictures are.

import { layGround } from './print-canvas.js';
import { shaderCompile } from './shader-compile.js';
import { closeContext, openContext } from './rooms.js';

/** How far apart two pictures of w by h pixels are, four bytes a pixel each, k pixels to a css pixel: { mean, most, over, block } (drawBeside says what they are). */
function gapOf(A, B, w, h, k) {
  const bw = Math.ceil(w / 8), bh = Math.ceil(h / 8), sa = new Float64Array(3 * bw * bh), sb = new Float64Array(3 * bw * bh), cnt = new Uint16Array(bw * bh);
  let sum = 0, over = 0, most = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x), j = (y >> 3) * bw + (x >> 3);
    const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
    sum += d; if (d > 32) over++; if (d > most) most = d;
    sa[3 * j] += A[i]; sa[3 * j + 1] += A[i + 1]; sa[3 * j + 2] += A[i + 2];
    sb[3 * j] += B[i]; sb[3 * j + 1] += B[i + 1]; sb[3 * j + 2] += B[i + 2];
    cnt[j]++;
  }
  let bMost = 0, bSum = 0, at = 0;
  for (let j = 0; j < bw * bh; j++) {
    const n = cnt[j] || 1, d = Math.max(Math.abs(sa[3 * j] - sb[3 * j]), Math.abs(sa[3 * j + 1] - sb[3 * j + 1]), Math.abs(sa[3 * j + 2] - sb[3 * j + 2])) / n;
    bSum += d; if (d > bMost) { bMost = d; at = j; }
  }
  return { mean: sum / (w * h), most, over: over / (w * h), block: { most: bMost, mean: bSum / (bw * bh), at: [8 * (at % bw) / k, 8 * Math.floor(at / bw) / k] } };
}

/**
 * For a check: this moment's frame laid by the canvas and by the chip, side by side, and how far apart the two
 * pictures are. { ok, why, w, h, mean (of the largest difference of a pixel's three colours, of 255), over (the
 * share of the pixels where that is more than 32), block (the same for the means of blocks of 8 by 8 pixels: the
 * largest, and their mean), mesh } and, with `pictures`, the two as PNG addresses.
 *
 * `state`, and the parts of the view it is asked of (createDrawView): prepare, time, canvas, groundBehind, cutAtRim, pole, tiles, meshFrame.
 * `o`: { dt (how long the frame before lasted, seconds), pictures }.
 *
 * The chip's picture is laid in a context of its own, whose painters are made in turns of their own once a picture asks for
 * them (programs-ahead.js): so a promise, of the first moment at which there is nothing left to make.
 */
export async function drawBeside(state, view, o) {
  const gl = openContext(document.createElement('canvas'), 'draw beside', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
  try {
    for (let tries = 0; ; tries++) {
      const out = sideBySide(state, view, o, gl);
      if (tries > 4 || !out.mesh?.making) return out;
      await shaderCompile.whenIdle();
    }
  } finally { closeContext(gl); }
}
function sideBySide(state, { prepare, time, canvas, groundBehind, cutAtRim, pole, tiles, meshFrame }, o, gl) {
  const shown = state.last;           // (the record of the frame on the screen: it comes back whatever is laid here)
  const pr = prepare();
  if (!pr) { state.last = shown; return { ok: false, why: 'nothing to draw' }; }
  const k = canvas.width / Math.max(1, pr.W), w = Math.max(2, Math.round(pr.W * k)), h = Math.max(2, Math.round(pr.H * k));
  const keep = { ...state.last }, km = state.lastMesh, kt = state.lastTiles, t = time(), dt = o.dt >= 0 ? o.dt : 1 / 60;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.setTransform(k, 0, 0, k, 0, 0);
  layGround(g, groundBehind(pr.dark), pr);
  cutAtRim(g, pr);
  pole.paintInto(g, pr, t, dt);
  tiles.paintFrame(g, pr, t, dt);
  const { last, lastTiles } = state, byCanvas = { ms: last.ms - keep.ms, tiles: !!(lastTiles && lastTiles.on), madeMs: lastTiles && lastTiles.madeMs, madeIn: tiles.gl.counts().madeIn };
  state.last = { ...keep };
  if (gl) { gl.canvas.width = w; gl.canvas.height = h; }
  let out;
  try {
    const laid = !!gl && meshFrame(gl, null, w, h, true, pr, t, dt);
    const mesh = { ...state.lastMesh };
    if (!laid) out = { ok: false, why: gl ? state.lastMesh.why : 'no WebGL 2', w, h, mesh, byCanvas };
    else {
      const A = g.getImageData(0, 0, w, h).data, B = new Uint8Array(4 * w * h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, B);
      out = { ok: true, why: '', w, h, ...gapOf(A, B, w, h, k), mesh, byCanvas };
      if (o.pictures) {
        const c2 = document.createElement('canvas');
        c2.width = w; c2.height = h;
        const im = new ImageData(new Uint8ClampedArray(B.buffer), w, h);
        c2.getContext('2d').putImageData(im, 0, 0);
        out.canvas = cv.toDataURL('image/png'); out.chip = c2.toDataURL('image/png');
      }
    }
  } finally {
    state.last = shown; state.lastMesh = km; state.lastTiles = kt;
  }
  return out;
}
