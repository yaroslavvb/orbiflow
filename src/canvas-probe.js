// canvas-probe.js — 32 px of the picture for the meter, read without holding the page.
//
// The meter (fidelity.js) looks at what is on the screen several times a second. To read a canvas the page has to wait
// until the graphics card has drawn all that was asked of it: 16 to 36 ms at his iPad's size (WebKit on an M4, Sun 13 Dec
// 2026, with the Surface turned and the Ripples moved), which is a picture's whole time, five times a second. So the meter
// made the skips that it counted. Here the page hands the picture over and goes on, and the pixels come some frames later.
// Which way costs the page nothing is not the same in every browser (its own thread's time, for one look):
//
//                                    read at once   to a worker   left with the card   the card's own copy
//   Chromium, Android's too          4 to 26 ms     0.2 ms        2 to 10 ms           0 to 0.1 ms
//   WebKit, of 2D canvases           3 to 16 ms     3 to 10 ms    0 to 4 ms            (not a WebGL picture)
//   WebKit, of a WebGL canvas        14 to 50 ms    10 to 25 ms   2 to 31 ms           0 to 1 ms
//
// In WebKit a picture that is handed to a worker waits for the card as it is handed over, and a WebGL canvas that is drawn
// onto a 2D one waits as it is drawn. The card pays 1.8 ms for its own copy of the Surface, which is antialiased and has to be copied
// as large as it is, and 0.3 for one that is not: that is drawn small at once (M4 mini, 1600 px, Thu 24 Dec 2026, either browser).
// Until that day Chromium had the Surface drawn on a 2D canvas for the worker, at 3.8.
//
// Since then the meter looks at pictures that come one after the other (fidelity.js), and what a look costs is for the most part
// the handing over and the reading, not the picture made small. So such looks stand one above the other on a strip, and go as
// one: `last` says that no other follows, and a full strip goes by itself.

import { cardIsBusy } from './first-draw.js';
import { errorOf } from './gl-utils.js';
import { theLine } from './card-line.js';
import { begunLate } from './rhythm.js';

const SIZE = 32, FIRST = 256, FINE = 4, BYTES = SIZE * SIZE * 4;      // (a picture is drawn FIRST px large, and by halves from there)
const BEATS = 3, PATIENCE_MS = 45;      // a picture left with the card is read in the third frame after, and no sooner than this: by then it is long done (read in the next frame it still cost a ms or two)
const MOST = 4;                         // strips on their way
/** What a look asks of the card waits until that is free, and no longer than so many ms: no picture is another for it, and without looks the meter sees nothing. */
const ASK_MS = 1000;
/** The looks of one strip. */
export const STRIP = 8;

const SOURCE = `
  const ctx = new OffscreenCanvas(${SIZE}, ${SIZE * STRIP}).getContext('2d', { willReadFrequently: true });
  ctx.globalCompositeOperation = 'copy';
  const q = [];
  let timer = 0;
  function drain() {
    timer = 0;
    const now = performance.now();
    while (q.length && q[0].due <= now) {
      const { image, n } = q.shift();
      try { ctx.drawImage(image, 0, 0); } finally { image.close(); }
      const pixels = ctx.getImageData(0, 0, ${SIZE}, ${SIZE} * n).data;
      postMessage(pixels, [pixels.buffer]);
    }
    if (q.length) timer = setTimeout(drain, Math.max(1, Math.ceil(q[0].due - performance.now())));
  }
  onmessage = ({ data: { image, n } }) => {
    q.push({ image, n, due: performance.now() + ${PATIENCE_MS} });
    if (!timer) timer = setTimeout(drain, ${PATIENCE_MS});
  };
`;

/**
 * The pictures are drawn on `ctx` (32 by 32 px each, one under the other), and read(done, n) hands the first n over:
 * done(pixels) when a worker has read them. false: they were not handed over, and are still on the canvas. onFailure(): the
 * worker has died, with what it had.
 */
export function createProbeReader(onFailure) {
  if (typeof OffscreenCanvas !== 'function' || typeof Worker !== 'function') return null;
  try {
    const canvas = new OffscreenCanvas(SIZE, SIZE * STRIP);
    if (typeof canvas.transferToImageBitmap !== 'function') return null;
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    const url = URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' }));
    let worker;
    try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }

    // One ordered channel. Keep the frame's metadata on this side. Fall
    // back to another way if a worker dies or cannot keep up.
    const pending = [];
    const stop = () => {
      if (!worker) return;
      worker.terminate();
      worker = null;
      pending.length = 0;
    };
    worker.onmessage = ({ data }) => pending.shift()?.(data);
    worker.onerror = worker.onmessageerror = () => { stop(); onFailure(); };
    function read(done, n = 1) {
      if (!worker) return false;
      if (pending.length >= MOST) { stop(); return false; }
      let image;
      try {
        image = canvas.transferToImageBitmap();
        worker.postMessage({ image, n }, [image]);
        pending.push(done);
        return true;
      } catch {
        stop();
        // transferToImageBitmap clears the source. Restore it if posting
        // failed so that the next way reads this very frame.
        if (image) { ctx.drawImage(image, 0, 0); image.close(); }
        return false;
      }
    }
    return { canvas, ctx, read };
  } catch { return null; } // e.g. a frame with workers disabled
}

/** tick() once a frame, as long as it says that something is waiting. */
function beats(tick) {
  let asked = false;
  const ask = () => { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; if (tick()) ask(); }); };
  return ask;
}
const clock = () => performance.now();

/**
 * The same with no worker: the small pictures stay with the card, and are read some frames later, before that frame
 * draws. Never more than one strip in a frame. They are drawn FINE times as fine each way, and the means are taken here: a
 * card that draws 2752 px on 32 picks single pixels, where WebKit's own software had given the mean.
 */
export function createPatientReader() {
  if (typeof document === 'undefined' || typeof requestAnimationFrame !== 'function') return null;
  const px = SIZE * FINE;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = px; c.height = px * STRIP;
    return c.getContext('2d', { willReadFrequently: false });
  };
  const ctx = make();
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.scale(FINE, FINE);      // (who paints on it paints on 32 by 32)
  const spare = [], waiting = [];
  const ask = beats(() => {
    for (const w of waiting) w.beats++;
    const w = waiting[0];
    if (w && w.beats >= BEATS && clock() - w.at >= PATIENCE_MS) {
      waiting.shift();
      let pixels = null;
      try { pixels = w.ctx.getImageData(0, 0, px, px * w.n).data; } catch { /* a canvas that may not be read */ }
      spare.push(w.ctx);
      if (pixels) {
        const all = new Uint8ClampedArray(BYTES * w.n), own = pixels.length / w.n;
        for (let k = 0; k < w.n; k++) all.set(shrink(pixels.subarray(k * own, (k + 1) * own), px, px, { straight: true }), k * BYTES);
        w.done(all);
      }
    }
    return waiting.length > 0;
  });
  function read(done, n = 1) {
    // (where no frames come, as in a page that is out of sight, the oldest look gives way)
    if (waiting.length >= MOST) spare.push(waiting.shift().ctx);
    const own = spare.pop() || make();
    if (!own) return false;
    own.globalCompositeOperation = 'copy';
    own.drawImage(ctx.canvas, 0, 0);
    waiting.push({ ctx: own, done, n, beats: 0, at: clock() });
    ask();
    return true;
  }
  return { canvas: ctx.canvas, ctx, read };
}

/**
 * f(g, layer): the canvas `layer` on the 32 by 32 units of the 2D context `g`, by halves from 256 px down. A browser that is asked
 * for 32 px out of 1600 at one go picks single pixels, Chrome with its best smoothing too: of the Commas' thin lines each pixel of
 * the look was 22 of 255 from what it covers, and another one in the next picture, which the meter took for a change of the
 * picture. By halves it is 1.5 (measured of every print, Thu 24 Dec 2026), and it costs the card no more.
 */
export function createShrinker() {
  const halves = new Map();
  return (g, layer) => {
    if (!layer || !(layer.width >= 2) || !(layer.height >= 2)) return;
    for (let size = FIRST; size > (g.canvas?.width || SIZE); size /= 2) {
      if (layer.width <= size && layer.height <= size) continue;
      let half = halves.get(size);
      if (!half) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        ctx.globalCompositeOperation = 'copy'; ctx.imageSmoothingQuality = 'low';
        halves.set(size, half = { canvas, ctx });
      }
      half.ctx.drawImage(layer, 0, 0, size, size);
      layer = half.canvas;
    }
    const kept = g.imageSmoothingQuality;
    g.imageSmoothingQuality = 'low';
    g.drawImage(layer, 0, 0, SIZE, SIZE);
    g.imageSmoothingQuality = kept;
  };
}

/**
 * `size` by `size` px of w by h, each the mean of what it covers, as a 2D canvas says it: its colour not darkened by what is
 * missing of it, or on the colour `ground` [r, g, b] with nothing missing. The bytes are WebGL's: rows from the foot, and
 * each colour already times its alpha. `straight`: they are a 2D canvas' own.
 */
export function shrink(bytes, w, h, { ground = null, size = SIZE, straight = false } = {}) {
  const out = new Uint8ClampedArray(size * size * 4), kx = w / size, ky = h / size;
  for (let y = 0; y < size; y++) {
    const y0 = y * ky, y1 = y0 + ky;
    for (let x = 0; x < size; x++) {
      const x0 = x * kx, x1 = x0 + kx;
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let j = Math.floor(y0); j < y1 && j < h; j++) {
        const wy = Math.min(y1, j + 1) - Math.max(y0, j), row = (straight ? j : h - 1 - j) * w;
        for (let i = Math.floor(x0); i < x1 && i < w; i++) {
          const o = (row + i) * 4, k = wy * (Math.min(x1, i + 1) - Math.max(x0, i)), c = straight ? k * bytes[o + 3] / 255 : k;
          r += c * bytes[o]; g += c * bytes[o + 1]; b += c * bytes[o + 2]; a += k * bytes[o + 3]; n += k;
        }
      }
      const o = (y * size + x) * 4, there = n > 0 ? a / n / 255 : 0, k = ground ? 1 / n : there > 0 ? 1 / (n * there) : 0, gone = 1 - there;
      out[o] = r * k + (ground ? gone * ground[0] : 0); out[o + 1] = g * k + (ground ? gone * ground[1] : 0); out[o + 2] = b * k + (ground ? gone * ground[2] : 0);
      out[o + 3] = ground ? 255 : 255 * there;
    }
  }
  return out;
}

/**
 * look(done, ground, last): what the WebGL canvas of `gl` shows in this very frame (after it, it may be gone), made small by
 * the card: a copy of the picture, its mips, and the least of them that still has 32 px each way read into a buffer, one look
 * after the other; behind the last of a strip, a fence. done(pixels) some frames later. false: this card cannot, and another
 * way is wanted. close(): no other look follows. What the canvas' own painter has bound stays bound, and nothing else of its
 * state is touched.
 */
export function createCardLook(gl) {
  if (!gl || typeof gl.fenceSync !== 'function' || typeof gl.getBufferSubData !== 'function' || typeof requestAnimationFrame !== 'function') return null;
  const { alpha = true, antialias = true } = gl.getContextAttributes && gl.getContextAttributes() || {};
  let tex = null, fbo = null, into = null, whole = true, W = 0, H = 0, tw = 0, th = 0, w = 0, h = 0, off = false, open = null;
  const waiting = [], spare = [];
  const keeping = (f) => {
    const [t, r, d, p] = [gl.TEXTURE_BINDING_2D, gl.READ_FRAMEBUFFER_BINDING, gl.DRAW_FRAMEBUFFER_BINDING, gl.PIXEL_PACK_BUFFER_BINDING].map((k) => gl.getParameter(k));
    try { return f(); } finally { gl.bindTexture(gl.TEXTURE_2D, t); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p); }
  };
  // (a card that is taken away takes all this with it; given back, it begins again)
  const forget = () => { waiting.length = spare.length = 0; open = tex = fbo = into = null; };
  if (gl.canvas && gl.canvas.addEventListener) gl.canvas.addEventListener('webglcontextlost', forget);
  const stop = () => {
    off = true;
    for (const s of [...waiting, ...spare, ...(open ? [open] : [])]) { if (s.fence) gl.deleteSync(s.fence); gl.deleteBuffer(s.buffer); }
    waiting.length = spare.length = 0; open = null;
    if (tex) gl.deleteTexture(tex);
    if (fbo) gl.deleteFramebuffer(fbo);
    if (into) gl.deleteFramebuffer(into);
    tex = fbo = into = null;
  };
  const ask = beats(() => {
    if (off) return false;
    if (gl.isContextLost()) { forget(); return false; }
    for (const s of waiting) s.beats++;
    const s = waiting[0];
    if (!s || s.beats < BEATS || (cardIsBusy() && s.beats < 120)) return waiting.length > 0;   // (at a program's first draw: the page would stand until that is through)
    const is = gl.clientWaitSync(s.fence, 0, 0);
    if (is === gl.TIMEOUT_EXPIRED && s.beats < 120) return true;
    waiting.shift(); gl.deleteSync(s.fence); s.fence = null; spare.push(s);
    if (is === gl.ALREADY_SIGNALED || is === gl.CONDITION_SATISFIED) {
      const own = s.w * s.h * 4, bytes = new Uint8Array(own * s.looks.length);
      keeping(() => { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes); });
      s.looks.forEach(({ done, ground }, k) => done(shrink(bytes.subarray(k * own, (k + 1) * own), s.w, s.h, { ground })));
    }
    return waiting.length > 0;
  });
  function close() {
    if (!open) return;
    open.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); open.beats = 0;
    waiting.push(open);
    open = null;
    ask();
  }
  // (isTried: a look has been taken into the texture of now, and whether the card refused it has been asked for)
  let isTried = true;
  function refuses() { if (!off && !gl.isContextLost() && errorOf(gl) !== gl.NO_ERROR) stop(); }
  /** The texture for a picture of cw by ch px: as large as that where it is antialiased, for WebGL gives such a one in no other size, or else FIRST px whatever its size. */
  const textureFor = (cw, ch) => (antialias || Math.min(cw, ch) < FIRST ? { all: true, a: cw, b: ch } : { all: false, a: FIRST, b: FIRST });
  function fit({ all, a, b }) {
    whole = all; tw = a; th = b;
    const level = Math.floor(Math.log2(Math.min(tw, th) / SIZE));
    if (tex) gl.deleteTexture(tex);
    w = Math.max(1, tw >> level); h = Math.max(1, th >> level);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, level + 1, alpha ? gl.RGBA8 : gl.RGB8, tw, th);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    const attach = (target, own, at) => {
      gl.bindFramebuffer(target, own);
      gl.framebufferTexture2D(target, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, at);
      return own;
    };
    fbo = attach(gl.READ_FRAMEBUFFER, fbo || gl.createFramebuffer(), level);
    if (!whole) into = attach(gl.DRAW_FRAMEBUFFER, into || gl.createFramebuffer(), 0);
  }
  const isFitting = ({ a, b }) => !!tex && tw === a && th === b;
  /**
   * The texture for the picture as large as it is now, behind what others have left wrong on this context: what is wrong from there on is wrong with a look. Both are for a quiet moment (card-line.js, whenFree): a question in the middle of a picture stands
   * for all that the card was given before it, and a texture that is left for the look after this one is made in a hand's stroke. (As the next picture began it stood for the rest of the last one, where the card was late: the second picture of the Surface after a press of
   * its tab, 7 to 12 ms on his laptop, until Thu 31 Dec 2026)
   */
  function ready() {
    if (off || gl.isContextLost()) return;
    const cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight, its = textureFor(cw, ch);
    if (!(Math.min(cw, ch) >= SIZE) || isFitting(its)) return;
    while (!gl.isContextLost() && errorOf(gl) !== gl.NO_ERROR) { /* what others left */ }
    close();
    keeping(() => fit(its));
    isTried = false;
  }
  return {
    close,
    look(done, ground = null, last = true) {
      if (off) return false;
      if (gl.isContextLost()) { forget(); return false; }
      const cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
      if (!(Math.min(cw, ch) >= SIZE)) return false;
      const its = textureFor(cw, ch);
      if (cardIsBusy()) return true;                         // (at a program's first draw: this look is let go)
      if (!isFitting(its)) theLine.whenFree(ready, ASK_MS);
      if (!isFitting(its)) return true;                      // (it is ready some pictures on, and this look is let go)
      if (!open && waiting.length >= MOST) return true;      // (the card is far behind: so is this one)
      keeping(() => {
        W = cw; H = ch;
        if (!open) {
          open = spare.find((x) => x.w === w && x.h === h) || { buffer: null, w, h };
          if (open.buffer) spare.splice(spare.indexOf(open), 1);
          open.looks = [];
        }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        if (whole) gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
        else {                     // (the painters of these leave no scissors on: a blit would keep to them)
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, into);
          gl.blitFramebuffer(0, 0, W, H, 0, 0, FIRST, FIRST, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
        if (!open.buffer) { open.buffer = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, open.buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4 * STRIP, gl.STREAM_READ); }
        else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, open.buffer);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, open.looks.length * w * h * 4);
        open.looks.push({ done, ground });
      });
      // (once for each size. A card that refused a step would show the meter a black picture)
      if (!isTried) { isTried = true; theLine.whenFree(refuses, ASK_MS); if (off) return false; }
      for (let i = spare.length - 1; i >= 0; i--) if (spare[i].w !== w || spare[i].h !== h) gl.deleteBuffer(spare.splice(i, 1)[0].buffer);
      if (last || open.looks.length === STRIP) close();
      return true;
    },
  };
}

/** One small picture laid over another, both as a 2D canvas says them. */
export function laid(over, under) {
  const out = new Uint8ClampedArray(under.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = over[i + 3] / 255, b = (1 - a) * under[i + 3] / 255, c = a + b;
    for (let k = 0; k < 3; k++) out[i + k] = c > 0 ? (a * over[i + k] + b * under[i + k]) / c : 0;
    out[i + 3] = 255 * c;
  }
  return out;
}

/**
 * How this browser is looked at.
 *   look(paint, done, last)                paint(ctx) draws the picture on 32 by 32 px, and done(pixels) has them some frames later
 *   lookAt(canvas, ground, done, over, last)   the same of one WebGL canvas, in the frame that drew it, on a ground [r, g, b] or on
 *                                          none, with what over(ctx) paints above it
 *   close()                                no other look follows: what waits for one goes now
 *   dear                                   a look at a 2D canvas holds the page for more than a ms
 * Either says false where nobody can wait for the card: read it yourself then. `last`: no look at the next picture follows this one.
 */
export function createLooker({ onFailure = () => {}, webkit = begunLate() } = {}) {
  let reader, left = webkit ? [createPatientReader] : [() => createProbeReader(() => { reader = undefined; strip = null; onFailure(); }), createPatientReader];
  const next = () => { while (!reader && left.length) reader = left.shift()(); return reader || null; };
  const cards = new WeakMap();
  // The looks that the reader's canvas holds and the card whose buffer is being filled: neither is handed over yet.
  let strip = null, filling = null;
  function handOver() {
    if (!strip) return;
    const dones = strip, got = (pixels) => dones.forEach((done, k) => done(pixels.slice(k * BYTES, (k + 1) * BYTES)));
    strip = null;
    for (let r = reader; r && !r.read(got, dones.length);) {
      reader = undefined;      // (a worker that cannot keep up, or is gone: the next way, with the same pictures)
      const other = next();
      other?.ctx.drawImage(r.canvas, 0, 0, SIZE, SIZE * STRIP);
      r = other;
    }
  }
  function look(paint, done, last = true) {
    const r = next();
    if (!r) return false;
    strip ||= [];
    r.ctx.save(); r.ctx.translate(0, SIZE * strip.length);
    try { paint(r.ctx); } finally { r.ctx.restore(); }
    strip.push(done);
    if (last || strip.length === STRIP) handOver();
    return true;
  }
  function lookAt(canvas, ground, done, over = null, last = true) {
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    if (!cards.has(canvas)) cards.set(canvas, createCardLook(canvas.getContext('webgl2')));
    const card = cards.get(canvas);
    if (filling !== card) filling?.close();
    filling = card;
    if (!card) return false;
    if (!over) return card.look(done, ground, last);
    // (two looks at one frame, each there in its own time)
    let above = null, below = null;
    const both = () => { if (above && below) done(laid(above, below)); };
    return card.look((p) => { below = p; both(); }, ground, last) && look(over, (p) => { above = p; both(); }, last);
  }
  return { look, lookAt, dear: webkit, close() { handOver(); filling?.close(); } };
}
