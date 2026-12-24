

// ---- one account: the frames a second and the skips. His notes: "If it's 59 frames per second, then every [second] I
// expect a skip" (Fri 11 Dec 2026, 21:52: the Clocks of 22x on the iPad, a pace of 4.92); "It's showing 53 frames per
// second, but nothing is skipping" (22:04, the Scrolls of oo); "It's jerky. It's like showing at 50-45 frames per second on
// my Chrome iPad" (Sat 12 Dec, 08:30: a drag of the Jets, one picture in twenty 22.7 ms and more after the one before it,
// 42 pictures missing and 17 skips counted). And of the false alarms: "it's counting a lot of skips, but I just don't see
// them" (Tue 8 Dec, 13:27). What a skip is stands in src/skip-account.js. The class: a screen of 60 Hz and one of 120, the
// page's own 60 pictures a second and the native rate, the time Chrome gives a frame and the time WebKit does; Play, a
// hand on the pattern and on the surface; nothing lost, one picture, seven, pictures of 25 ms, one handed over late; a
// hand that holds still, rest, a tab put away, and Unfold's own rest at its tile.
/**
 * A screen of the check's own, given to a page before it loads (addInitScript): the browser asks the page for a frame
 * when the check says, and the page's clock and timers go by that. So it is known which picture stayed on the screen too
 * long, and a busy machine takes none away of its own. The page's clock goes on a little each time it is looked at, for
 * loops of the page wait for it to. What the GPU says of its own time is this machine's, and is not asked.
 */
export const ownScreen = () => {
  let now = 0, looks = 0, next = 1, rafs = [], drew = false, at = 0, dice = 1, frameT = 0;
  const S = (window.__screen = { errs: [] }), timers = new Map(), epoch = 1796000000000, RawMC = window.MessageChannel, later = window.setTimeout.bind(window);
  // (the machine's own time, for what does not go by this screen: the card, and a worker)
  S.breathe = (ms) => new Promise((r) => { later(r, ms); });
  const spent = () => 0.005 * Math.min(1200, looks);
  performance.now = () => { looks++; return now + spent(); };
  const go = (t) => { now = Math.max(t, now + spent()); looks = 0; };
  Date.now = () => epoch + now;
  try { Object.defineProperty(document.timeline, 'currentTime', { get: () => frameT, configurable: true }); } catch { /* an engine without it */ }
  window.requestAnimationFrame = (cb) => { rafs.push({ id: next, cb }); return next++; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r.id !== id); };
  window.setTimeout = (cb, ms, ...a) => { timers.set(next, { at: now + Math.max(0, Number(ms) || 0), cb, a }); return next++; };
  window.setInterval = (cb, ms, ...a) => { const every = Math.max(1, Number(ms) || 0); timers.set(next, { at: now + every, cb, a, every }); return next++; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  const run = (f, ...a) => { try { if (typeof f === 'function') f(...a); } catch (e) { S.errs.push(String((e && e.stack) || e).slice(0, 300)); } };
  // a picture: something drawn on a canvas in sight (not into a texture, not in a pane that is put away, and not the line at the
  // top). A draw that the page makes ahead, for what the driver builds at a program's first, is none: it lets nothing through
  // (NEVER, src/gl3.js), or goes into one pixel of a corner that is emptied again (src/first-draw.js)
  const inSight = (c) => c.isConnected && c.getClientRects().length > 0;
  const gls = [], ask = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) { const c = ask.call(this, kind, ...a); if (c && /webgl/i.test(String(kind)) && !gls.includes(c)) gls.push(c); return c; };
  const inTexture = new WeakMap(), shut = new WeakMap(), corner = new WeakMap();
  for (const G of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!G) continue;
    const ext = G.prototype.getExtension, bind = G.prototype.bindFramebuffer;
    G.prototype.getExtension = function (name) { return /disjoint_timer_query/.test(String(name)) ? null : ext.call(this, name); };
    G.prototype.bindFramebuffer = function (target, fb) { if (target !== this.READ_FRAMEBUFFER) inTexture.set(this, !!fb); return bind.call(this, target, fb); };
    const depth = G.prototype.depthFunc, cut = G.prototype.scissor;
    G.prototype.depthFunc = function (f) { shut.set(this, f === this.NEVER); return depth.call(this, f); };
    G.prototype.scissor = function (x, y, w, h) { corner.set(this, w * h <= 1); return cut.call(this, x, y, w, h); };
    const isAhead = (gl) => shut.get(gl) || (corner.get(gl) && gl.isEnabled(gl.SCISSOR_TEST));
    for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const f = G.prototype[m];
      if (f) G.prototype[m] = function (...a) { if (!drew && !inTexture.get(this) && !isAhead(this) && inSight(this.canvas)) drew = true; return f.apply(this, a); };
    }
  }
  for (const m of ['fill', 'stroke', 'drawImage', 'putImageData']) {
    const f = CanvasRenderingContext2D.prototype[m];
    CanvasRenderingContext2D.prototype[m] = function (...a) { if (!drew && this.canvas.id !== 'fps-c' && inSight(this.canvas)) drew = true; return f.apply(this, a); };
  }
  const mine = new RawMC(), px = new Uint8Array(4);
  let waiting = null;
  mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  const tasks = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  /** A frame of the browser, `ms` after the one before it; it begins `late` ms after its time, and in WebKit its time is when it begins. */
  S.refresh = async (ms, { late = 0, webkit = false, hand = null } = {}) => {
    at += ms;
    const begin = at + late;
    for (let g = 0; g < 5000; g++) {
      let id = null, t = null;
      for (const [k, v] of timers) if (v.at <= begin && (!t || v.at < t.at)) { id = k; t = v; }
      if (!t) break;
      go(t.at);
      if (t.every) t.at += t.every; else timers.delete(id);
      run(t.cb, ...t.a);
    }
    go(begin);
    drew = false;
    if (hand) run(hand, at);
    const due = rafs; rafs = [];
    frameT = webkit ? begin : at;
    for (const r of due) run(r.cb, frameT);
    await tasks(); await tasks();
    for (const gl of gls) { try { if (!gl.isContextLost()) { gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } } catch { /* a lost context */ } }
    return drew;
  };
  /**
   * On until the page has made everything: the programs and their first draws wait for the card, which goes by the machine's own time and not
   * by this screen, and as each painter's come the picture is drawn once more. A page at rest draws nothing after that, and one whose print flows
   * goes on. (Twice on a busy machine a second's count of pictures was off by one, while that work still fell in it.)
   */
  S.made = async (ms) => {
    for (let i = 0, still = 0, drawn = 0; i < 1200; i++) {
      await S.breathe(8);
      const is = await S.refresh(ms);
      if (window.orbiflow.shaders().active) { still = drawn = 0; continue; }
      if (is) drawn++;
      if (++still < 90) continue;
      if (!drawn || drawn >= 20) return;
      still = drawn = 0;
    }
  };
  /** A hand that goes to and fro over a canvas, 6 px a picture's time; `down` and `up` are its ends, `hold` keeps it where it is. */
  const hand = { on: false, x: 0, y: 0, dir: 1, x0: 0 };
  const point = (type, id, buttons) => { const el = document.getElementById(id); el.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons, isPrimary: true, clientX: hand.x, clientY: hand.y, bubbles: true, cancelable: true })); };
  S.down = (id) => { const r = document.getElementById(id).getBoundingClientRect(); Object.assign(hand, { on: id, x: r.left + r.width / 2, y: r.top + r.height / 2, x0: r.left + r.width / 2, dir: 1, last: at }); point('pointerdown', id, 1); };
  S.up = () => { const id = hand.on; hand.on = false; point('pointerup', id, 0); };
  /**
   * So many ms of the screen: picture k of them stays `stay[k]` refreshes longer than its time, the browser asking for no
   * frame meanwhile, and the frame that takes it begins `late[k]` ms after its time, more than a third of a picture's, so
   * that it misses a refresh; every frame begins up to `jitter` ms late, and each `tardy[0]`-th `tardy[1]` ms. Says what
   * the line reads at the end, how many skips it has more, how many pictures the canvases were given and at which
   * refreshes (`at`), how many pictures' time this screen took away (`lost`), and what S.where(), if there is one, said at
   * each picture (`way`).
   */
  S.go = async ({ P, every = 1, ms = 1000, stay = {}, late = {}, jitter = 0, tardy = null, webkit = false, hold = false }) => {
    const read = () => {
      const { mark: { face, hz }, skips, hitches } = window.orbiflow.sync.get();
      const m = /^(\S+) fps\*? · (\d+) hitch(?:es)? · \d+ pops?\b/.exec(face) || [];
      if (Number(m[2]) !== hitches) throw Error('Hitch count differs from the line: ' + face);
      return { fps: Number(m[1]), hz: Number(hz), skips };
    };
    const was = read(), until = at + ms - P / 2, move = (t) => { hand.x += hand.dir * 0.36 * (t - hand.last); hand.last = t; if (Math.abs(hand.x - hand.x0) > 90) hand.dir = -Math.sign(hand.x - hand.x0); point('pointermove', hand.on, 1); };
    let k = 0, since = 0, gone = 0, beat = 0;
    const seen = [], way = [];
    while (at < until) {
      const held = since + 1 === every && stay[k] ? stay[k] : 0, lag = tardy && beat++ % tardy[0] === tardy[0] - 1 ? tardy[1] : jitter * ((dice = (dice * 48271) % 2147483647) / 2147483647);
      const behind = since === 0 && late[k] ? late[k] : 0;
      gone += held + (behind ? 1 : 0);
      const drawn = await S.refresh((1 + held) * P, { late: Math.max(lag, behind), webkit, hand: hand.on && !hold ? move : null });
      if (hold) hand.last = at;
      if (drawn) { k++; since = 0; seen.push(at); if (S.where) way.push(S.where()); } else since += 1 + held;
    }
    const is = read();
    return { fps: is.fps, hz: is.hz, skips: is.skips - was.skips, pictures: k, at: seen, way, lost: gone / every, every: window.orbiflow.sync.get().every, errs: S.errs.splice(0) };
  };
};
