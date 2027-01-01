// frames.mjs — a page read frame by frame: a clock that a check turns itself, the light of every cell of the picture,
// and what each frame made and cost. Used by the sections of tools/check.mjs about pops and first gestures.
//
// Why pixels, and not the page's own pop counter: his notes of Fri 11 Dec 2026 (22:04, "the outline of the thing just
// appears and disappears"; 10:14, "I'm scrolling Pebbles at 632, and I … have some jerks") named flickers for which the
// counter reads 0 when they are replayed. And why a clock of its own: a frame here is 1/60 s whatever else the machine
// does, so the same strokes give the same pictures on every run.
//
// The three functions below run in the page. `steppedClock` and `frameInk` go in by addInitScript, before the page's own
// scripts; `frameDrives` after them (it only adds names). Nothing here waits for a person or a real frame.

/**
 * The clock: performance.now, Date.now, requestAnimationFrame, the timers and the CSS animations stand until
 * `__step.frame(act)` moves them on by 1/60 s. It resolves to the milliseconds the page's scripts took, the tasks they
 * left behind them included (ahead.js paints the next frame in one).
 */
export function steppedClock() {
  const real = performance.now.bind(performance), RawChannel = window.MessageChannel, S = (window.__step = { real, gls: [] });
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, o, ...rest) {   // (the card's pictures are kept, to be read)
    const gl = /webgl/i.test(String(kind)), c = getContext.call(this, kind, gl ? { ...(o || {}), preserveDrawingBuffer: true } : o, ...rest);
    if (c && gl && !S.gls.includes(c)) S.gls.push(c);
    return c;
  };
  let after = 0, now = 0, next = 1, rafs = [];
  const timed = (fn, self, args) => { const a = real(); try { return fn.apply(self, args); } finally { after += real() - a; } };
  const port = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  window.MessageChannel = function () {
    const ch = new RawChannel(), p1 = ch.port1;
    Object.defineProperty(p1, 'onmessage', { configurable: true, get: () => port.get.call(p1), set: (fn) => port.set.call(p1, typeof fn === 'function' ? function (...a) { return timed(fn, this, a); } : fn) });
    return ch;
  };
  if (window.scheduler && scheduler.postTask) { const post = scheduler.postTask.bind(scheduler); scheduler.postTask = (fn, o) => post(() => timed(fn, undefined, []), o); }
  const timers = new Map(), anims = new Map(), day = Date.UTC(2026, 11, 12, 18);   // (one day for every run)
  performance.now = () => now; Date.now = () => day + now;
  // (and the time that an event says it was made at, by which the page reckons a hand's pace and whether it stood before it let go. The machine's own went on meanwhile: on an M5, which is through with a picture in 2 ms, a drag of 6 px a picture
  // was a flick, and a hand that had stood for fifty pictures had just stopped, so that what a check looked at next was still on its way. Thu 31 Dec 2026)
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => now });
  window.requestAnimationFrame = (cb) => { const id = next++; rafs.push({ id, cb }); return id; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r.id !== id); };
  window.setTimeout = (cb, ms, ...a) => { const id = next++; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), cb, a }); return id; };
  window.setInterval = (cb, ms, ...a) => { const id = next++, every = Math.max(1, Number(ms) || 0); timers.set(id, { at: now + every, cb, a, every }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestIdleCallback = (cb) => window.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 8 }), 1);
  window.cancelIdleCallback = (id) => window.clearTimeout(id);
  const run = (fn, ...a) => { try { if (typeof fn === 'function') fn(...a); } catch (e) { console.error('stepped clock: ' + ((e && e.stack) || e)); } };
  const advance = (ms) => {
    const end = now + ms;
    for (let guard = 0; guard < 10000; guard++) {
      let id = null, t = null; for (const [k, v] of timers) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
      if (!t) break;
      now = Math.max(now, Math.min(end, t.at)); if (t.every) t.at += t.every; else timers.delete(id);
      run(t.cb, ...t.a);
    }
    now = end; const due = rafs; rafs = []; for (const r of due) run(r.cb, now);
    for (const a of document.getAnimations()) { if (!anims.has(a)) anims.set(a, now); try { a.pause(); a.currentTime = now - anims.get(a); } catch { /* one that has gone */ } }
  };
  const mine = new RawChannel(); let waiting = null; mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  S.tick = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  // (a frame lasts until the card is through with what it was given: on a screen the card has a sixtieth of a second for it, and here the
  // next frame would come at once. What waits for a fence, as the first draws of the page's programs do, src/first-draw.js, one line for
  // all its canvases, then comes after as many frames on every machine)
  const P = WebGL2RenderingContext.prototype, fence = P.fenceSync, fences = [];
  P.fenceSync = function (...a) { const sync = fence.apply(this, a); if (sync) fences.push([this, sync]); return sync; };
  const through = async () => {
    const until = real() + 20000;
    for (const [gl, sync] of fences.splice(0)) while (real() < until && gl.isSync(sync) && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) await S.tick();
  };
  S.now = () => now;
  S.frame = async (act = null) => { after = 0; const a = real(); if (act) act(); advance(1000 / 60); const d = real() - a; await S.tick(); await S.tick(); await through(); return d + after; };
  S.frames = async (n) => { for (let i = 0; i < n; i++) await S.frame(); };
  // (the Jets put on have their picture: what stood before stands until each of their programs has been drawn with, src/fluid-loop.js)
  S.pictured = async () => { const until = real() + 20000; while (real() < until && window.orbiflow.fluid().awaited) await S.frame(); };
  // (a change of address is told by the browser in a task of its own, and a worker answers in one)
  S.breathe = async (n = 20) => { for (let i = 0; i < n; i++) await S.tick(); };
  // (a program is there by the frame after the one it was begun in, as a card has it in the tens of milliseconds that it takes. The
  // page asks for one until it is, src/programs-ahead.js, and here it was as many frames as this machine's own card needed)
  const GL2 = WebGL2RenderingContext.prototype, link = GL2.linkProgram, gone = GL2.deleteProgram, linking = new Map(), frame = S.frame;
  GL2.linkProgram = function (p) { linking.set(p, this); return link.call(this, p); };
  GL2.deleteProgram = function (p) { linking.delete(p); return gone.call(this, p); };
  S.frame = async (act) => {
    const ms = await frame(act), until = real() + 20000;
    for (const [p, gl] of linking) {
      const ext = gl.getExtension('KHR_parallel_shader_compile');
      while (ext && real() < until && linking.has(p) && !gl.isContextLost() && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) await S.tick();
      linking.delete(p);
    }
    return ms;
  };
  // (until nothing is in the making. At rest until nothing has been for more than a second: what one press can bring is made one thing
  // after another, each once nothing has been drawn for a second, src/page-copies.js. In Play nothing is, and it goes no further than it must)
  S.made = async () => {
    const f = () => window.orbiflow;
    // (what a motion is drawn with comes a second after the first picture, one after another: as long as fewer of them are left it goes on. On a flow that is stopped none comes)
    for (let i = 0, still = 0, left = -1; i < 1200 && still < 75; i++) {
      const owed = f()?.fluid?.()?.owed ?? 0;
      if (f()?.shaders?.().active || owed !== left) { still = 0; left = owed; } else if (!owed && f()?.state?.().moving) return; else still++;
      await S.frame();
    }
  };
}

/** The light of the picture: every canvas of the Pattern pane laid on one, in linear light, and two frames compared. */
export function frameInk() {
  const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  let cv = null, cx = null; const K = (window.__ink = {});
  K.grab = (k = 1) => {
    const st = document.getElementById('stage2'), box = st.getBoundingClientRect(), w = Math.round(box.width * k), h = Math.round(box.height * k);
    if (!cv || cv.width !== w || cv.height !== h) { cv = document.createElement('canvas'); cv.width = w; cv.height = h; cx = cv.getContext('2d', { willReadFrequently: true }); }
    cx.globalAlpha = 1; cx.fillStyle = getComputedStyle(document.body).backgroundColor; cx.fillRect(0, 0, w, h);
    // (in the order that the page lays them in: the marks lie over the Clocks' own canvas, which comes after theirs in the document)
    for (const { c, cs } of [...st.querySelectorAll('canvas')].map((c, i) => ({ c, i, cs: getComputedStyle(c) })).sort((a, b) => (Number(a.cs.zIndex) || 0) - (Number(b.cs.zIndex) || 0) || a.i - b.i)) {
      const r = c.getBoundingClientRect(); if (cs.visibility === 'hidden' || cs.display === 'none' || !c.width || !c.height || r.width < 40) continue;
      cx.globalAlpha = Number(cs.opacity) || 0; cx.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k);
    }
    cx.globalAlpha = 1; const d = cx.getImageData(0, 0, w, h).data, o = new Float32Array(3 * w * h);
    for (let p = 0, q = 0; p < d.length; p += 4, q += 3) { o[q] = LIN[d[p]]; o[q + 1] = LIN[d[p + 1]]; o[q + 2] = LIN[d[p + 2]]; }
    return { w, h, k, o };
  };
  K.png = () => cv.toDataURL('image/png');
  /**
   * What is in B that is not A magnified r times about (cX, cY), or turned about there by `turn` radians, as a clock goes, or A moved by (dx, dy): the mean
   * change of light of each cell of 8 px, as a share of white. { max: the worst cell, x, y: where it is, over: how many change by more than 5 % }
   * (Of a picture that grows, not the places by its sides whose exposure comes from beyond them: a shutter reads the picture, and there is none. In a pinch by hundredths these are the last 8 px at the sides of his laptop's pane. On an M5 cells there changed by up to 8 %, all others by 2.8 at the
   * most, Thu 31 Dec 2026)
   */
  K.beyond = (A, B, { r = 1, cX = 0, cY = 0, dx = 0, dy = 0, turn = 0, cell = 8 } = {}) => {
    const { w, h } = B, a = A.o, b = B.o, gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), s = new Float32Array(3 * gw * gh), cnt = new Uint16Array(gw * gh), co = Math.cos(turn), si = Math.sin(turn);
    const comesFrom = (v, c, most) => r <= 1 || (c + (v - c) * r >= 0 && c + (v - c) * r <= most);
    for (let y = 0; y < h; y++) {
      if (!comesFrom(y, cY, h - 1)) continue;
      for (let x = 0; x < w; x++) {
        if (!comesFrom(x, cX, w - 1)) continue;
        const sy = cY + (co * (y - cY) - si * (x - cX)) / r - dy, y0 = Math.floor(sy), fy = sy - y0; if (y0 < 0 || y0 + 1 >= h) continue;
        const sx = cX + (co * (x - cX) + si * (y - cY)) / r - dx, x0 = Math.floor(sx), fx = sx - x0; if (x0 < 0 || x0 + 1 >= w) continue;
        const i = 3 * (y0 * w + x0), j = i + 3 * w, q = 3 * (y * w + x), g = ((y / cell) | 0) * gw + ((x / cell) | 0), p00 = (1 - fx) * (1 - fy), p01 = fx * (1 - fy), p10 = (1 - fx) * fy, p11 = fx * fy;
        for (let c = 0; c < 3; c++) s[3 * g + c] += b[q + c] - (a[i + c] * p00 + a[i + 3 + c] * p01 + a[j + c] * p10 + a[j + 3 + c] * p11);
        cnt[g]++;
      }
    }
    let max = 0, at = 0, over = 0;
    for (let g = 0; g < gw * gh; g++) {
      const gx = g % gw, gy = (g / gw) | 0; if (cnt[g] < 0.6 * cell * cell || !gx || !gy || gx === gw - 1 || gy === gh - 1) continue;   // (a cell half out of the picture, and the picture's own edge, whose last pixel is half the page's ground)
      const v = (Math.abs(s[3 * g]) + Math.abs(s[3 * g + 1]) + Math.abs(s[3 * g + 2])) / (3 * cnt[g]); if (v > max) { max = v; at = g; } if (v > 0.05) over++;
    }
    return { max, x: Math.round((at % gw + 0.5) * cell), y: Math.round((((at / gw) | 0) + 0.5) * cell), over };
  };
  /**
   * A and B as an eye takes them: how far apart the mean colours of each cell are in CIELAB, where 2 is just seen side by
   * side. A faint line on a dark ground is a percent or two of white, and plain to see: the outlines of the pieces came and
   * went at every stop, and `beyond` passed them. { max, x, y, over: the cells more than 4 apart }, `foot` of the height down.
   */
  K.apart = (A, B, { cell = 8, foot = 1 } = {}) => {
    const { w, h } = B, gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), s = new Float64Array(6 * gw * gh), cnt = new Uint16Array(gw * gh);
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p += 3) { const g = ((y / cell) | 0) * gw + ((x / cell) | 0); for (let c = 0; c < 3; c++) { s[6 * g + c] += A.o[p + c]; s[6 * g + 3 + c] += B.o[p + c]; } cnt[g]++; }
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const lab = (i, k) => { const R = s[i] * k, G = s[i + 1] * k, L = s[i + 2] * k, X = f((0.4124 * R + 0.3576 * G + 0.1805 * L) / 0.9505), Y = f(0.2126 * R + 0.7152 * G + 0.0722 * L), Z = f((0.0193 * R + 0.1192 * G + 0.9505 * L) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
    let max = 0, at = 0, over = 0;
    for (let g = 0; g < gw * gh; g++) {
      const gx = g % gw, gy = (g / gw) | 0; if (!gx || !gy || gx === gw - 1 || gy === gh - 1 || (gy + 1) * cell > foot * h) continue;
      const p = lab(6 * g, 1 / cnt[g]), q = lab(6 * g + 3, 1 / cnt[g]), d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (d > max) { max = d; at = g; } if (d > 4) over++;
    }
    return { max, x: Math.round((at % gw + 0.5) * cell), y: Math.round((((at / gw) | 0) + 0.5) * cell), over };
  };
}

/** What the page makes on the card, frame by frame: `__made.take()` gives it and starts the count again. */
export function cardLog() {
  const P = WebGL2RenderingContext.prototype, M = (window.__made = {}), none = () => ({ textures: 0, mb: 0, programs: 0, sent: 0 }); let cur = none();
  const on = (name, see) => { const was = P[name]; P[name] = function (...a) { see.call(this, a); return was.apply(this, a); }; };
  const bytes = (f) => ({ [P.RGBA32F]: 16, [P.RGBA16F]: 8, [P.RG32F]: 8, [P.RG16F]: 4, [P.R32F]: 4, [P.R16F]: 2, [P.R8]: 1 })[f] || 4;
  on('createTexture', () => { cur.textures++; }); on('linkProgram', () => { cur.programs++; });
  on('texImage2D', (a) => { const s = a[5], [w, h] = a.length >= 9 ? [a[3], a[4]] : [(s && s.width) || 0, (s && s.height) || 0]; cur.mb += (w * h * bytes(a[2])) / 1048576; });
  on('texStorage2D', (a) => { cur.mb += (a[3] * a[4] * bytes(a[2]) * (a[1] > 1 ? 4 / 3 : 1)) / 1048576; });
  on('renderbufferStorageMultisample', (a) => { cur.mb += (a[1] * a[3] * a[4] * 4) / 1048576; });
  on('bufferData', (a) => { if (typeof a[1] !== 'number' && a[1]) cur.sent += a[1].byteLength / 1048576; });
  M.take = () => { const c = cur; cur = none(); return c; };
}

/** The hands: a pinch one hundredth a frame, a drag at an even pace, a turn of sixteen frames that gathers speed. */
export function frameDrives() {
  const S = window.__step, K = window.__ink, D = (window.__drive = {}), fn = () => window.orbiflow;
  const pane = () => document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2');
  // (what stays where it is as a zoom grows: the middle of the picture; in the half-plane the point one unit over its rim; and on a tube's ring, which has nothing in its middle, the top of its waist)
  const centre = () => { const c = document.getElementById('c2').getBoundingClientRect(), v = fn().paintView(), g = v && v.geom, s = fn().state(); return s.chart === 'uhp' ? { x: g.cx, y: g.y0 - g.S } : s.chart === 'ring' && s.kind === 'H' ? { x: g.cx, y: g.cy - g.S / g.rn } : { x: v && v.cx !== undefined ? v.cx : c.width / 2, y: v && v.cy !== undefined ? v.cy : c.height / 2 }; };
  const hand = (type, x, y, down) => pane().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
  const pinch = (way) => { const c = document.getElementById('c2'), r = c.getBoundingClientRect(), o = centre(); c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -way, deltaMode: 0, ctrlKey: true, clientX: r.left + o.x, clientY: r.top + Math.min(r.height - 2, Math.max(2, o.y)) })); };
  const worst = (w, d, note) => { w.over += d.over; w.frames++; if (d.max > w.max) Object.assign(w, { max: d.max, x: d.x, y: d.y, ...note() }); return w; };

  /**
   * From one zoom to another by hundredths: the worst change of a cell beyond the zoom itself, and the painters met. The
   * first `skip` frames are not counted: in a large picture the shutter comes on in them, where a pinch begins at once. Nor
   * are the first two in which the zoom moves: how many stand still before them changes from run to run, and in the second the
   * blur finds its length; nor, for as long as it is on its way, the three in which it comes on. (A pinch whose first steps are slow
   * has it on in the fourth frame and not in the first: 5.7 % of white in the sixth, by chance, on every build, where 5 were asked. Mon 28 Dec 2026.)
   */
  D.zoom = async (from, to, rest = 24, skip = 0) => {
    // (a pinch before this one still coasts when the zoom is set: it is set again once that has run out)
    for (let k = 0; k < 2; k++) { fn().setZoom(from, true); await S.frames(rest); }
    const o = centre(), w = { max: 0, over: 0, frames: 0 }, way = to > from ? 1 : -1, painters = new Set(); let moved = 0, shut = 0;
    let A = K.grab(), z = fn().state().zoom, p = fn().disc.renderPath();
    for (let i = 0; i < 600 && (way > 0 ? z < to : z > to); i++) {
      await S.frame(() => pinch(way)); const B = K.grab(), z2 = fn().state().zoom, p2 = fn().disc.renderPath();
      if (z2 === z && i > 8) break;   // (the chart's own end of the zoom)
      if (z2 !== z) moved++;
      shut = fn().disc.blurInfo?.()?.blurActive ? shut + 1 : 0;
      if (i >= skip && (!skip || (moved > 2 && (shut > 3 || i > skip + 8)))) worst(w, K.beyond(A, B, { r: z2 / z, cX: o.x, cY: o.y }), () => ({ at: +z2.toFixed(3), was: p, is: p2 })); painters.add(p2); A = B; z = z2; p = p2;
    }
    return { ...w, end: +z.toFixed(3), painters: [...painters] };
  };

  /** A drag of `pace` px a frame over the plane: the worst change of a cell beyond the shift itself. */
  D.drag = async (frames, pace = 1) => {
    const r = pane().getBoundingClientRect(), y = r.top + r.height * 0.5; let x = r.left + r.width * 0.3; const w = { max: 0, over: 0, frames: 0 };
    await S.frame(() => hand('pointerdown', x, y, 1)); for (let i = 0; i < 12; i++) { x += pace; await S.frame(() => hand('pointermove', x, y, 1)); }
    let A = K.grab();
    for (let i = 0; i < frames; i++) { x += pace; await S.frame(() => hand('pointermove', x, y, 1)); const B = K.grab(); worst(w, K.beyond(A, B, { dx: pace }), () => ({ at: 'drag ' + i })); A = B; }
    await S.frame(() => hand('pointerup', x, y, 0)); await S.frames(40);
    return w;
  };

  /**
   * The end of a drag: the hand stops, stays, and lets go, and the picture stands where it is. What changes from here on
   * is the page's own doing (the painter of motion gives way to the painter of rest): the worst change of a cell in a frame,
   * by `beyond`, and by `apart` (`eye`, the worst; `cells`, the most of them more than 4 apart in one frame).
   */
  D.stop = async (pace = 2, foot = 1) => {
    const r = pane().getBoundingClientRect(), y = r.top + r.height * 0.5; let x = r.left + r.width * 0.4; const w = { max: 0, over: 0, frames: 0, eye: { max: 0 }, cells: 0 };
    await S.frame(() => hand('pointerdown', x, y, 1)); for (let i = 0; i < 14; i++) { x += pace; await S.frame(() => hand('pointermove', x, y, 1)); }
    for (let i = 0; i < 24; i++) await S.frame(() => hand('pointermove', x, y, 1));   // (the pace's last, and the shutter's, gone by now)
    let A = K.grab(), p = fn().disc.renderPath();
    for (let i = 0; i < 40; i++) { await S.frame(i === 12 ? () => hand('pointerup', x, y, 0) : null); const B = K.grab(), p2 = fn().disc.renderPath(), e = K.apart(A, B, { foot }); worst(w, K.beyond(A, B, {}), () => ({ at: i, was: p, is: p2 })); if (e.max > w.eye.max) w.eye = { ...e, at: i }; w.cells = Math.max(w.cells, e.over); A = B; p = p2; }
    return w;
  };

  /** A turn of the pattern as a hand makes one, a frame at a time, 0 to 27: down, sixteen moves that gather speed, up, the glide. */
  let at = null;
  D.turn = (i) => {
    if (i === 0) { const r = pane().getBoundingClientRect(); at = { x: r.left + r.width * 0.42, y: r.top + r.height * 0.55 }; return S.frame(() => hand('pointerdown', at.x, at.y, 1)); }
    if (i > 17) return S.frame();
    if (i === 17) return S.frame(() => hand('pointerup', at.x, at.y, 0));
    const v = 9 * Math.min(1, i / 8) * (1 + 0.35 * Math.sin(0.9 * i)); at.x += v; at.y += 0.35 * v;
    return S.frame(() => hand('pointermove', at.x, at.y, 1));
  };
}

/**
 * One turn, read from outside the page: the scripts' milliseconds of each frame in the thread's own time (what other
 * work on the machine takes is not in them, nor a wait for the card), and what the turn made on the card. `cdp`: a
 * session of the page's, its Performance domain enabled with timeDomain 'threadTicks'.
 */
export async function turnRead(page, cdp) {
  const spent = async () => 1000 * (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value;
  await page.evaluate(() => { window.__made.take(); });
  const ms = []; let was = await spent();
  for (let i = 0; i < 28; i++) { await page.evaluate((i) => window.__drive.turn(i), i); const is = await spent(); ms.push(is - was); was = is; }
  return { ms, ...(await page.evaluate(() => window.__made.take())) };
}
