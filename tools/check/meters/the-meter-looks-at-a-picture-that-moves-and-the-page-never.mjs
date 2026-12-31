import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok } from '../harness.mjs';
import { APPLE } from '../helpers/apple.mjs';
import { onOwnScreen } from '../helpers/on-own-screen.mjs';

// ---- The meter looks at the picture several times a second. Whoever reads a canvas waits until the card has drawn it, 8 to
// 36 ms at his iPad's size (WebKit on the mini, Sun 13 Dec 2026), and the page stands still for it: the meter made skips of
// the kind it counts. src/canvas-probe.js has each browser's way round that. The class: every print under a hand, the
// Clocks, the Waves and the Ripples on each of their canvases, the Surface in its kinds; as Chromium and as WebKit.
section('the meter looks at a picture that moves and the page never waits for it: every print and the Surface, as Chromium and as WebKit', async () => {
  const err0 = errors.length, device = pickDevices('ipad-frame')[0], P = 1000 / 60;
  const VIEWS = [
    ...['clocks', 'fields', 'waves', 'weave', 'chain', 'scrolls', 'drops', 'pinwheels', 'pebbles', 'jets'].map((p) => [`${p}, the disc`, `k=23i&print=${p}&marks=0`, 'c2']),
    ['clocks, the plane', 'k=632&print=clocks&marks=0', 'c2'], ['clocks, the ball', 'k=*2222&e=1.41421&chart=riemann&print=clocks&marks=0&dec=0&ball=0.9985_0.02_0.03_0.04', 'c2'],
    ['scrolls, the ball', 'k=*2222&e=1.41421&chart=riemann&print=scrolls&marks=0&dec=0&ball=0.9985_0.02_0.03_0.04', 'c2'],
    ['clocks, the globe', 'k=532&print=clocks&marks=0', 'c2'],
    ['clocks, the ball, with marks', 'k=*2222&e=1.41421&chart=riemann&print=clocks&marks=1&dec=0&ball=0.9985_0.02_0.03_0.04', 'c2'],
    ['waves, the plane, with marks', 'k=632&print=waves&marks=1', 'c2'], ['waves, the globe', 'k=532&print=waves&marks=0', 'c2'],
    ['fields, the plane, with marks', 'k=632&print=fields&marks=1', 'c2'], ['fields, the globe', 'k=532&print=fields&marks=0', 'c2'],
    ['the Surface of oo', 'k=oo&print=pebbles&tab=surface', 'c3'], ['the Surface of *532', 'k=*532&print=clocks&tab=surface', 'c3'], ['the Surface of 2223', 'k=2223&print=jets&tab=surface', 'c3'],
  ];
  const seen = {};
  for (const [engine, vendor] of [['as Chromium', ''], ['as WebKit', APPLE]]) {
    const bad = [], said = [];
    for (const [name, hash, id] of VIEWS) {
      const { ctx, page } = await onOwnScreen(device, hash, { hz: 60, vendor });
      const r = await page.evaluate(async ({ id, P, webkit }) => {
        const S = window.__screen, F = window.orbiflow.fidelity, W = { frame: 0, here: 0, gl2d: 0, young: [], whole: [], from: F.get().readbacks };
        const G = CanvasRenderingContext2D.prototype, GL = WebGL2RenderingContext.prototype, refresh = S.refresh, draw = G.drawImage, get = G.getImageData, read = GL.readPixels;
        // (which frame the picture on a small canvas is of: one small canvas drawn on another hands it on)
        const of = new WeakMap(), small = (c) => !!c && c.width <= 256 && c.height <= 256;
        const isGlLayer = (c) => !!c && c.tagName === 'CANVAS' && ['clocks-gl', 'fields-gl', 'waves-gl'].some((name) => c.classList?.contains?.(name));
        // (the meter's worker reads a look 45 ms after it came, by the machine's time and not by this screen's. Where the page draws
        // faster than a screen shows, four looks are on their way before one is read, and the meter lets the worker go for good;
        // where it draws slower the answers come too soon, and there are more looks. So the worker goes by this screen too)
        const post = Worker.prototype.postMessage, heard = new Set(), out = [];
        Worker.prototype.postMessage = function (m, ...a) {
          if (m instanceof ImageBitmap) {
            if (!heard.has(this)) {
              const say = this.onmessage;
              heard.add(this);
              this.onmessage = (e) => { const look = out.find((l) => !l.come); if (look) Object.assign(look, { come: true, tell: () => say(e) }); else say(e); };
            }
            out.push({ due: performance.now() + 45, come: false });
          }
          return post.call(this, m, ...a);
        };
        S.refresh = async (...a) => {
          W.frame++;
          const drawn = await refresh(...a);
          while (out.length && out[0].due <= performance.now()) {
            for (let i = 0; i < 400 && !out[0].come; i++) await S.breathe(5);
            out.shift().tell?.();
          }
          return drawn;
        };
        G.drawImage = function (src, ...a) { if (isGlLayer(src) && a.length <= 4) W.gl2d++; if (small(this.canvas)) of.set(this.canvas, small(src) && of.has(src) ? of.get(src) : W.frame); return draw.call(this, src, ...a); };
        G.getImageData = function (...a) { if (of.has(this.canvas)) { W.here++; if (W.frame - of.get(this.canvas) < 3) W.young.push(W.frame - of.get(this.canvas)); } return get.apply(this, a); };
        GL.readPixels = function (x, y, w, h, f, t, to, ...a) { if (typeof to !== 'number' && w * h > 1) W.whole.push(`${w} by ${h}`); return read.call(this, x, y, w, h, f, t, to, ...a); };
        // (a look at the picture at rest that comes once the hand has begun is none of the hand's: they are through first)
        for (let i = 0, still = 0; i < 40 && still < 8; i++) {
          await S.refresh(P, { webkit });
          await S.breathe(4);
          const now = F.get().readbacks;
          still = now === W.from ? still + 1 : 0;
          W.from = now;
        }
        Object.assign(W, { here: 0, gl2d: 0, young: [], whole: [] });
        S.down(id);
        const s = await S.go({ P, ms: 1500, webkit });
        S.up();
        for (let i = 0; i < 10; i++) await S.refresh(P, { webkit });
        Object.assign(G, { drawImage: draw, getImageData: get }); GL.readPixels = read; S.refresh = refresh; Worker.prototype.postMessage = post;
        return { ...W, pictures: s.pictures, errs: s.errs };
      }, { id, P, webkit: !!vendor });
      // (a worker answers in its own time: until none has come for a tenth of a second)
      let looks = 0;
      for (let i = 0, still = 0; i < 60 && still < 3; i++) { const n = (await page.evaluate(() => window.orbiflow.fidelity.get().readbacks)) - r.from; still = n > looks || n < 3 ? 0 : still + 1; looks = n; await page.waitForTimeout(40); }
      said.push(`${name} ${looks}`);
      (seen[name] = seen[name] || []).push(looks);
      const ofItself = vendor ? r.young.length : r.here;
      const gl2dBad = vendor ? r.gl2d : 0;
      if (ofItself || gl2dBad || r.whole.length || looks < 2 || r.pictures < 80 || r.errs.length) bad.push(`${name}: ${looks} looks over ${r.pictures} pictures${ofItself ? `, ${ofItself} read by the page itself${r.young.length ? `, ${Math.min(...r.young)} frames after it was drawn` : ''}` : ''}${gl2dBad ? `, ${gl2dBad} WebGL->2D drawImage` : ''}${r.whole.length ? `, ${r.whole.length} read off the card at once (${r.whole[0]})` : ''}${r.errs.length ? ` (${r.errs[0]})` : ''}`);
      await ctx.close();
    }
    ok(bad.length === 0, `${engine}: ${vendor ? 'no picture is read before the third frame after it, and no WebGL layer is copied to 2D' : 'the page itself reads no picture'}, and the meter has its looks`, bad.length ? `${bad.length} of ${VIEWS.length}: ${bad.join('; ')}` : `(looks in a second and a half: ${said.join(', ')})`);
  }
  // (a step is told from the motion by three pictures one after the other: this iPad has them twice a second at the least. The Jets are
  // compared on the card, each picture with the one before it, and 24 of those go as one. As Chromium the pictures of this check follow
  // each other faster than the card draws them, and the looks that it is behind with are let go)
  const fewer = Object.entries(seen).filter(([name, [, looks]]) => !/jets, the disc/.test(name) && looks < 9).map(([name, [, looks]]) => `${name}: ${looks}`);
  ok(fewer.length === 0, 'as WebKit the meter has three looks one after the other at least twice a second', fewer.join('; ') || `(${Object.keys(seen).length} views)`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
