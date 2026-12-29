// stepped-page.mjs — The page on a clock of its own: every frame is a sixtieth of a second later than the last (or as
// much later as `ms` says, for a screen that draws fewer pictures), however busy the machine is. Two pages led by the same hand then go through the same frames, and their pictures can be laid
// side by side; and what a frame makes (programs, framebuffers, draws) and takes (script, the graphics card) can be
// counted frame by frame. For the checks (tools/check.mjs) and for the measure by passes (tools/perf/frame-passes.mjs).
//
//   const ctx = await browser.newContext(contextOf(device));
//   await ctx.addInitScript(steppedInit, { card: 'Apple GPU', ipad: true, alike: true });
//   const page = await ctx.newPage(); await page.goto(url);
//   await page.evaluate(() => window.__step.frames(120));          // two seconds at rest
//   const a = await pictureOf(page, { hand: true });               // one frame on, and the picture it shows

/**
 * Given to a browser context before the page's own scripts (addInitScript).
 *   card    what the graphics card says it is (the page picks its class by it), or '' for the machine's own
 *   ipad    the browser says it is an iPad: five fingers, the platform, the pointer is the context's
 *   alike   two pages must do the same in the same frame: no program is ready "some frames later", nothing is timed
 *   ms      how much later each frame is than the last, in milliseconds: a sixtieth of a second, or a slower screen's
 *           (window.__step.ms, which a page may also set before its first frame)
 */
export function steppedInit({ card = '', ipad = false, alike = true, ms = 1000 / 60 } = {}) {
  const real = performance.now.bind(performance), P = WebGL2RenderingContext.prototype, RawChannel = window.MessageChannel;
  const S = (window.__step = { real, task: 0, ms, gls: [], sources: new WeakMap(), programs: 0, framebuffers: 0, draws: 0, sizes: [], onDraw: null });
  if (card) {
    const get = P.getParameter;
    P.getParameter = function (p) { return p === 0x9246 ? card : p === 0x9245 ? card.split(' ')[0] + ' Inc.' : get.call(this, p); };
  }
  if (ipad) {
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { configurable: true, get: () => 5 });
    Object.defineProperty(Navigator.prototype, 'platform', { configurable: true, get: () => 'iPad' });
  }
  // (nothing of a run like this is reported)
  const post = window.fetch;
  window.fetch = (u, o) => (/workers\.dev/.test(String((u && u.url) || u)) ? Promise.resolve(new Response('{}')) : post(u, o));
  navigator.sendBeacon = () => true;

  if (alike) {
    const ext = P.getExtension;
    P.getExtension = function (n) { return /parallel_shader|timer_query/.test(n) ? null : ext.call(this, n); };
    P.clientWaitSync = function () { return this.ALREADY_SIGNALED; };
    P.getSyncParameter = function () { return this.SIGNALED; };
  }
  const sources = new WeakMap(), over = (name, f) => { const was = P[name]; P[name] = function (...a) { return f.call(this, was, a); }; };
  over('shaderSource', function (was, a) { sources.set(a[0], a[1]); return was.apply(this, a); });
  over('attachShader', function (was, a) { S.sources.set(a[0], [...(S.sources.get(a[0]) || []), sources.get(a[1]) || '']); return was.apply(this, a); });
  over('linkProgram', function (was, a) { S.programs++; return was.apply(this, a); });
  over('createFramebuffer', function (was, a) { S.framebuffers++; return was.apply(this, a); });
  S.rawDraw = P.drawArrays;
  over('drawArrays', function (was, a) { S.draws++; S.sizes.push(a[2]); if (S.onDraw) S.onDraw(this, a); else was.apply(this, a); });
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) { const c = context.call(this, kind, ...a); if (c && kind === 'webgl2' && !S.gls.includes(c)) S.gls.push(c); return c; };

  // the page's own tasks (a channel's message, the scheduler's) are its script, and are timed as such
  const timed = (f) => function (...a) { const t0 = real(); try { return f.apply(this, a); } finally { S.task += real() - t0; } };
  const heard = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  window.MessageChannel = function () {
    const ch = new RawChannel(), port = ch.port1;
    Object.defineProperty(port, 'onmessage', { configurable: true, get: () => heard.get.call(port), set: (f) => heard.set.call(port, typeof f === 'function' ? timed(f) : f) });
    return ch;
  };
  if (window.scheduler && window.scheduler.postTask) { const was = window.scheduler.postTask.bind(window.scheduler); window.scheduler.postTask = (f, o) => was(timed(f), o); }

  let now = 0, next = 1, frames = [];
  const timers = new Map(), started = new Map(), epoch = Date.UTC(2026, 11, 12);
  performance.now = () => now;
  Date.now = () => epoch + now;
  // (the frame's own time, by which the Clocks' colour goes, and the time that an event says it was made at)
  if (window.AnimationTimeline) Object.defineProperty(AnimationTimeline.prototype, 'currentTime', { configurable: true, get: () => now });
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => now });
  window.requestAnimationFrame = (f) => { frames.push({ id: next, f }); return next++; };
  window.cancelAnimationFrame = (id) => { frames = frames.filter((x) => x.id !== id); };
  window.setTimeout = (f, ms, ...a) => { timers.set(next, { at: now + Math.max(0, Number(ms) || 0), f, a }); return next++; };
  window.setInterval = (f, ms, ...a) => { const every = Math.max(1, Number(ms) || 0); timers.set(next, { at: now + every, f, a, every }); return next++; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  if (window.requestIdleCallback) { window.requestIdleCallback = (f) => window.setTimeout(() => f({ didTimeout: false, timeRemaining: () => 8 }), 1); window.cancelIdleCallback = window.clearTimeout; }
  const run = (f, ...a) => { try { if (typeof f === 'function') f(...a); } catch (e) { console.error(String((e && e.stack) || e)); } };
  const advance = (ms) => {
    const end = now + ms;
    for (let guard = 0; guard < 10000; guard++) {
      let id = null, t = null;
      for (const [k, v] of timers) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
      if (!t) break;
      if (t.every) t.at += t.every; else timers.delete(id);
      now = Math.max(now, Math.min(end, t.at));
      run(t.f, ...t.a);
    }
    now = end;
    const due = frames;
    frames = [];
    for (const x of due) run(x.f, now);
    for (const a of document.getAnimations ? document.getAnimations() : []) {
      if (!started.has(a)) started.set(a, now);
      try { a.pause(); a.currentTime = now - started.get(a); } catch { /* one that cannot be held */ }
    }
  };
  const mine = new RawChannel(), one = new Uint8Array(4);
  let waiting = null;
  mine.port1.onmessage = () => { const f = waiting; waiting = null; if (f) f(); };
  const tasksDone = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  /** Until the card has drawn all it was given. (Chrome's finish() does not wait; a pixel read back does.) */
  const drawn = () => { for (const gl of S.gls) if (!gl.isContextLost()) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); };

  /** One frame. `before` (the hand's event) goes first. What it made, and what it took in ms. */
  S.frame = async (before = null) => {
    S.task = 0; S.sizes = [];
    const was = [S.programs, S.framebuffers, S.draws], a = real();
    if (before) before();
    advance(S.ms);
    const script = real() - a;
    await tasksDone(); await tasksDone();
    const b = real();
    drawn();
    return { script: script + S.task, gpu: real() - b, programs: S.programs - was[0], framebuffers: S.framebuffers - was[1], draws: S.draws - was[2], sizes: S.sizes };
  };
  S.frames = async (n, each = null) => { const out = []; for (let i = 0; i < n; i++) out.push(await S.frame(each ? () => each(i) : null)); return out; };
  /** On until what a motion is drawn with is there. (The page makes it by itself once the Jets have drawn for a second, so call this after 60 frames: src/fluid-gl-compile.js, bringOwed. Two pages alike take as many frames for it.) */
  S.made = async (most = 240) => { for (let i = 0; i < most && window.orbiflow?.fluid?.().owed > 0; i++) await S.frame(); };

  // ---- the hand
  S.pointer = (type, x, y) => {
    const el = document.getElementById('c2'), r = el.getBoundingClientRect(), up = type === 'pointerup';
    el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width * x, clientY: r.top + r.height * y,
      pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: up ? 0 : 1, pressure: up ? 0 : 0.5,
    }));
  };
  /** One drag that is held: to and fro over `span` of the picture's width in `period` frames, never lifted. */
  S.sway = ({ period = 48, span = 0.42 } = {}) => {
    let i = 0;
    return () => {
      const u = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / period);
      S.pointer(i++ ? 'pointermove' : 'pointerdown', 0.5 + span * (u - 0.5), 0.55 + 0.05 * Math.sin((Math.PI * i) / period));
    };
  };
  /** Strokes as a hand makes them: fourteen frames across, lifted for four, and back. */
  S.strokes = ({ len = 14, gap = 4, span = 0.42 } = {}) => {
    let i = 0;
    return () => {
      const k = Math.floor(i / (len + gap)), j = i++ % (len + gap), dir = k % 2 ? -1 : 1, u = Math.min(1, j / (len - 1));
      if (j <= len) S.pointer(j === 0 ? 'pointerdown' : j < len ? 'pointermove' : 'pointerup', 0.5 + dir * span * (u - 0.5), 0.55 + 0.06 * Math.sin(3.1 * u + k));
    };
  };

  /** One frame with the picture that it shows, read straight after the draw that made it (a canvas keeps nothing once it is shown). */
  const look = async (before) => {
    let got = null;
    S.onDraw = (gl, a) => {
      S.rawDraw.apply(gl, a);
      if (gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) !== null || !(gl.canvas.closest && gl.canvas.closest('#stage2'))) return;
      const w = gl.canvas.width, h = gl.canvas.height;
      if (!got || got.px.length !== w * h * 4) got = { px: new Uint8Array(w * h * 4) };
      got.w = w; got.h = h;
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, got.px);
    };
    const frame = await S.frame(before);
    S.onDraw = null;
    return got && { ...got, frame };
  };
  S.read = async (before = null) => {
    const got = await look(before);
    if (!got) return null;
    let s = '';
    for (let i = 0; i < got.px.length; i += 32768) s += String.fromCharCode.apply(null, got.px.subarray(i, i + 32768));
    return { w: got.w, h: got.h, frame: got.frame, data: btoa(s) };
  };
  /** One frame, and how sharp the picture is that it shows (sharpnessOf, worked out here: the picture need not leave the page). */
  S.sharp = async (before = null) => {
    const g = await look(before);
    if (!g) return 0;
    let sum = 0, n = 0;
    for (let y = 0; y < g.h; y += 2) for (let x = 0, i = 4 * y * g.w + 1; x < g.w - 1; x++, i += 4) { sum += Math.abs(g.px[i] - g.px[i + 4]); n++; }
    return sum / n;
  };
}

/** One frame on, with the hand that was put in window.__step.hand or with none, and the picture it shows: { w, h, px, frame }, rows from the foot up. */
export async function pictureOf(page, { hand = false } = {}) {
  const g = await page.evaluate((hand) => window.__step.read(hand ? window.__step.hand : null), hand);
  return g && { w: g.w, h: g.h, frame: g.frame, px: Buffer.from(g.data, 'base64') };
}

/** How far two pictures are apart: the mean over the pixels of their largest channel's difference, in levels of 255, and the part of the pixels more than 24 levels apart. */
export function picturesApart(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h) return { mean: Infinity, far: 1 };
  let sum = 0, far = 0;
  for (let i = 0; i < a.px.length; i += 4) {
    const d = Math.max(Math.abs(a.px[i] - b.px[i]), Math.abs(a.px[i + 1] - b.px[i + 1]), Math.abs(a.px[i + 2] - b.px[i + 2]));
    sum += d;
    if (d > 24) far++;
  }
  return { mean: (4 * sum) / a.px.length, far: (4 * far) / a.px.length };
}

/** How sharp a picture is: the mean difference of two pixels side by side, in levels of green. */
export function sharpnessOf(g) {
  let sum = 0, n = 0;
  for (let y = 0; y < g.h; y += 2) for (let x = 0, i = 4 * y * g.w + 1; x < g.w - 1; x++, i += 4) { sum += Math.abs(g.px[i] - g.px[i + 4]); n++; }
  return sum / n;
}
