// canvas-probe.js — 32 px of the picture for the meter, read without holding the page.
//
// The meter (fidelity.js) looks at what is on the screen several times a second. To read a canvas the page has to wait
// until the graphics card has drawn all that was asked of it: 16 to 36 ms at his iPad's size (WebKit on an M4, Sun 13 Dec
// 2026, with the Surface turned and the Ripples moved), which is a picture's whole time, five times a second. So the meter
// made the skips that it counted. Here the page hands the picture over and goes on, and the pixels come some frames later.
// Which way costs the page nothing is not the same in every browser (its own thread's time, for one look):
//
//                                    read at once   to a worker   left with the card   the card's own copy
//   Chromium, Android's too          4 to 26 ms     0.2 ms        2 to 10 ms           1 to 37 ms
//   WebKit, of 2D canvases           3 to 16 ms     3 to 10 ms    0 to 4 ms            (not a WebGL picture)
//   WebKit, of a WebGL canvas        14 to 50 ms    10 to 25 ms   2 to 31 ms           0 to 1 ms
//
// In WebKit a picture that is handed to a worker waits for the card as it is handed over, and a WebGL canvas that is drawn
// onto a 2D one waits as it is drawn. The card pays 1 ms for its own copy, and 2.3 where the canvas is antialiased (the
// Surface); to draw the same picture on a 2D canvas took 4 to 5, after the frame was done.

import { cardIsBusy } from './first-draw.js';
import { begunLate } from './rhythm.js';

const SIZE = 32, FINE = 4;
const BEATS = 3, PATIENCE_MS = 45;      // a picture left with the card is read in the third frame after, and no sooner than this: by then it is long done (read in the next frame it still cost a ms or two)
const MOST = 4;                         // looks on their way

const SOURCE = `
  const ctx = new OffscreenCanvas(${SIZE}, ${SIZE}).getContext('2d', { willReadFrequently: true });
  ctx.globalCompositeOperation = 'copy';
  const q = [];
  let timer = 0;
  function drain() {
    timer = 0;
    const now = performance.now();
    while (q.length && q[0].due <= now) {
      const { image } = q.shift();
      try { ctx.drawImage(image, 0, 0); } finally { image.close(); }
      const pixels = ctx.getImageData(0, 0, ${SIZE}, ${SIZE}).data;
      postMessage(pixels, [pixels.buffer]);
    }
    if (q.length) timer = setTimeout(drain, Math.max(1, Math.ceil(q[0].due - performance.now())));
  }
  onmessage = ({ data: image }) => {
    q.push({ image, due: performance.now() + ${PATIENCE_MS} });
    if (!timer) timer = setTimeout(drain, ${PATIENCE_MS});
  };
`;

/**
 * The picture is drawn on `ctx` (32 by 32 px), and read(done) hands it over: done(pixels) when a worker has read it.
 * false: it was not handed over, and is still on the canvas. onFailure(): the worker has died, with what it had.
 */
export function createProbeReader(onFailure) {
  if (typeof OffscreenCanvas !== 'function' || typeof Worker !== 'function') return null;
  try {
    const canvas = new OffscreenCanvas(SIZE, SIZE);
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
    function read(done) {
      if (!worker) return false;
      if (pending.length >= MOST) { stop(); return false; }
      let image;
      try {
        image = canvas.transferToImageBitmap();
        worker.postMessage(image, [image]);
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
 * The same with no worker: the small picture stays with the card, and is read some frames later, before that frame
 * draws. Never more than one in a frame. It is drawn FINE times as fine each way, and the means are taken here: a card
 * that draws 2752 px on 32 picks single pixels, where WebKit's own software had given the mean.
 */
export function createPatientReader() {
  if (typeof document === 'undefined' || typeof requestAnimationFrame !== 'function') return null;
  const px = SIZE * FINE;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = px;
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
      try { pixels = w.ctx.getImageData(0, 0, px, px).data; } catch { /* a canvas that may not be read */ }
      spare.push(w.ctx);
      if (pixels) w.done(shrink(pixels, px, px, { straight: true }));
    }
    return waiting.length > 0;
  });
  function read(done) {
    // (where no frames come, as in a page that is out of sight, the oldest look gives way)
    if (waiting.length >= MOST) spare.push(waiting.shift().ctx);
    const own = spare.pop() || make();
    if (!own) return false;
    own.globalCompositeOperation = 'copy';
    own.drawImage(ctx.canvas, 0, 0);
    waiting.push({ ctx: own, done, beats: 0, at: clock() });
    ask();
    return true;
  }
  return { canvas: ctx.canvas, ctx, read };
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
 * look(done, ground): what the WebGL canvas of `gl` shows in this very frame (after it, it may be gone), made small by the
 * card: a copy of the picture, its mips, and the least of them that still has 32 px each way read into a buffer behind a
 * fence. done(pixels) some frames later. false: this card cannot, and another way is wanted. What the canvas' own painter
 * has bound stays bound, and nothing else of its state is touched.
 */
export function createCardLook(gl) {
  if (!gl || typeof gl.fenceSync !== 'function' || typeof gl.getBufferSubData !== 'function' || typeof requestAnimationFrame !== 'function') return null;
  const alpha = (gl.getContextAttributes && gl.getContextAttributes() || {}).alpha !== false;
  let tex = null, fbo = null, W = 0, H = 0, w = 0, h = 0, off = false;
  const waiting = [], spare = [];
  const keeping = (f) => {
    const t = gl.getParameter(gl.TEXTURE_BINDING_2D), r = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), p = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    try { return f(); } finally { gl.bindTexture(gl.TEXTURE_2D, t); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p); }
  };
  // (a card that is taken away takes all this with it; given back, it begins again)
  const forget = () => { waiting.length = spare.length = 0; tex = fbo = null; W = H = 0; };
  if (gl.canvas && gl.canvas.addEventListener) gl.canvas.addEventListener('webglcontextlost', forget);
  const stop = () => {
    off = true;
    for (const s of [...waiting, ...spare]) { if (s.fence) gl.deleteSync(s.fence); gl.deleteBuffer(s.buffer); }
    waiting.length = spare.length = 0;
    if (tex) gl.deleteTexture(tex);
    if (fbo) gl.deleteFramebuffer(fbo);
    tex = fbo = null;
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
      const bytes = new Uint8Array(s.w * s.h * 4);
      keeping(() => { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes); });
      s.done(shrink(bytes, s.w, s.h, { ground: s.ground }));
    }
    return waiting.length > 0;
  });
  /** The texture for a picture of cw by ch px. */
  function fit(cw, ch) {
    const level = Math.floor(Math.log2(Math.min(cw, ch) / SIZE));
    if (tex) gl.deleteTexture(tex);
    W = cw; H = ch; w = Math.max(1, W >> level); h = Math.max(1, H >> level);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, level + 1, alpha ? gl.RGBA8 : gl.RGB8, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    fbo = fbo || gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, level);
  }
  return {
    look(done, ground = null) {
      if (off) return false;
      if (gl.isContextLost()) { forget(); return false; }
      const cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
      if (!(Math.min(cw, ch) >= SIZE)) return false;
      if (waiting.length >= MOST || cardIsBusy()) return true;      // (the card is far behind, or at a program's first draw: this look is let go)
      let fresh = false;
      keeping(() => {
        if (!tex || W !== cw || H !== ch) { fresh = true; while (gl.getError() !== gl.NO_ERROR && !gl.isContextLost()) { /* what others left */ } fit(cw, ch); }
        const s = spare.find((x) => x.w === w && x.h === h) || { buffer: null, w, h };
        if (s.buffer) spare.splice(spare.indexOf(s), 1);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
        if (!s.buffer) { s.buffer = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ); }
        else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.buffer);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
        s.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); s.done = done; s.ground = ground; s.beats = 0;
        waiting.push(s);
      });
      // (asked once for each size, for the answer makes the page wait: a card that refused a step would show the meter a black picture)
      if (fresh && gl.getError() !== gl.NO_ERROR) { stop(); return false; }
      for (let i = spare.length - 1; i >= 0; i--) if (spare[i].w !== w || spare[i].h !== h) gl.deleteBuffer(spare.splice(i, 1)[0].buffer);
      ask();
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
 *   look(paint, done)                paint(ctx) draws the picture on 32 by 32 px, and done(pixels) has them some frames later
 *   lookAt(canvas, ground, done, over)   the same of one WebGL canvas, in the frame that drew it, on a ground [r, g, b] or on
 *                                    none, with what over(ctx) paints above it (WebKit; false in any other browser)
 * Either says false where nobody can wait for the card: read it yourself then.
 */
export function createLooker({ onFailure = () => {}, webkit = begunLate() } = {}) {
  let reader, left = webkit ? [createPatientReader] : [() => createProbeReader(() => { reader = undefined; onFailure(); }), createPatientReader];
  const next = () => { while (!reader && left.length) reader = left.shift()(); return reader || null; };
  const cards = new WeakMap();
  function look(paint, done) {
    for (let r = next(); r; r = next()) {
      paint(r.ctx);
      if (r.read(done)) return true;
      reader = undefined;      // (a worker that cannot keep up, or is gone: the next way, with the same frame)
    }
    return false;
  }
  function lookAt(canvas, ground, done, over = null) {
    if (!webkit || !canvas || typeof canvas.getContext !== 'function') return false;
    if (!cards.has(canvas)) cards.set(canvas, createCardLook(canvas.getContext('webgl2')));
    const card = cards.get(canvas);
    if (!card) return false;
    if (!over) return card.look(done, ground);
    // (two looks at one frame, each there in its own time)
    let above = null, below = null;
    const both = () => { if (above && below) done(laid(above, below)); };
    return card.look((p) => { below = p; both(); }, ground) && look(over, (p) => { above = p; both(); });
  }
  return { look, lookAt };
}
