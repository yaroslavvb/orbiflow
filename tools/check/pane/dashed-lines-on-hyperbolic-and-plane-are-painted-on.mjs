import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, browser, errors, ok, waitFrames, base } from '../harness.mjs';

section('his notes of Wed 16 Dec 2026: dashed generator lines stay painted on hyperbolic/Euclidean surfaces and scroll fast', async () => {
  const err0 = errors.length;
  const [ipad] = pickDevices('ipad-chrome');

  const installSpy = async (ctx) => {
    await ctx.addInitScript(() => {
      const OrigPath2D = window.Path2D;
      class TrackedPath2D extends OrigPath2D {
        constructor(...a) {
          super(...a);
          this.__subs = [];
          this.__cur = null;
        }
        moveTo(x, y) {
          super.moveTo(x, y);
          this.__cur = [[x, y]];
          this.__subs.push(this.__cur);
        }
        lineTo(x, y) {
          super.lineTo(x, y);
          if (!this.__cur) { this.__cur = [[x, y]]; this.__subs.push(this.__cur); }
          else this.__cur.push([x, y]);
        }
        closePath() {
          super.closePath();
          this.__cur = null;
        }
      }
      window.Path2D = TrackedPath2D;
      window.__discDashSpy = { on: false, nonEmptyDashCalls: [], buttStrokes: [], rim: null };
      const proto = CanvasRenderingContext2D.prototype;
      const origSetLineDash = proto.setLineDash;
      const origStroke = proto.stroke;
      const origArc = proto.arc;
      proto.arc = function arc(x, y, r, a0, a1, ccw) {
        if (window.__discDashSpy.on && this.canvas?.id === 'c2' && r > 80 && Math.abs(Math.abs(a1 - a0) - 2 * Math.PI) < 0.02) {
          const rect = this.canvas.getBoundingClientRect();
          const dpr = (rect && rect.width > 0) ? (this.canvas.width / rect.width) : (window.devicePixelRatio || 1);
          const m = this.getTransform();
          window.__discDashSpy.rim = { cx: (m.a * x + m.c * y + m.e) / dpr, cy: (m.b * x + m.d * y + m.f) / dpr, r: (r * Math.hypot(m.a, m.b)) / dpr };
        }
        return origArc.call(this, x, y, r, a0, a1, ccw);
      };
      proto.setLineDash = function setLineDash(arr) {
        if (window.__discDashSpy.on && arr && arr.length > 0) {
          const id = this.canvas ? this.canvas.id : '';
          if (!id || id === 'c2') window.__discDashSpy.nonEmptyDashCalls.push({ id, dash: Array.from(arr) });
        }
        return origSetLineDash.call(this, arr);
      };
      proto.stroke = function stroke(path) {
        if (window.__discDashSpy.on && path && path.__subs && path.__subs.length > 0 && this.lineCap === 'butt') {
          const id = this.canvas ? this.canvas.id : '';
          if (id === 'c2' || id === '') {
            const c2 = document.getElementById('c2');
            const rect = c2 ? c2.getBoundingClientRect() : null;
            const dpr = (c2 && rect && rect.width > 0) ? (c2.width / rect.width) : (window.devicePixelRatio || 1);
            const m = this.getTransform();
            const subs = path.__subs.filter((s) => s.length <= 3).map((s) => s.map(([x, y]) => [
              (m.a * x + m.c * y + m.e) / dpr,
              (m.b * x + m.d * y + m.f) / dpr,
            ]));
            const st = window.orbiflow?.state ? window.orbiflow.state() : null;
            const mdl = window.orbiflow?.model ? window.orbiflow.model() : null;
            window.__discDashSpy.buttStrokes.push({
              subCount: path.__subs.length,
              subs,
              W: rect ? rect.width : 0,
              H: rect ? rect.height : 0,
              zoom: st ? st.zoom : 1,
              rim: window.__discDashSpy.rim,
              view: mdl?.st?.view ? mdl.st.view.slice() : null,
            });
          }
        }
        return origStroke.apply(this, arguments);
      };
    });
  };

  const ctx = await browser.newContext(contextOf(ipad));
  await installSpy(ctx);
  const page = await ctx.newPage();

  // 1. Check Canvas2D at rest emits 0 non-empty setLineDash calls and paints butt-capped dash segments across H charts & E plane
  for (const [label, hash] of [
    ['*2223 disc', '#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&marks=1&dec=0'],
    ['*2223 uhp', '#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&chart=uhp&print=jets&marks=1&dec=0'],
    ['*2223 klein', '#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&chart=klein&print=jets&marks=1&dec=0'],
    ['*2223 band', '#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&chart=band&print=jets&marks=1&dec=0'],
    ['2*32 disc', '#k=2*32&print=jets&marks=1&dec=0'],
    ['xx plane', '#k=xx&print=jets&marks=1&dec=0'],
  ]) {
    await page.goto('about:blank');
    await page.goto(base + hash);
    await page.waitForFunction(() => window.orbiflow?.state().marksOn);
    await waitFrames(page, 2);
    await page.evaluate(() => {
      window.__discDashSpy.nonEmptyDashCalls = [];
      window.__discDashSpy.buttStrokes = [];
      window.__discDashSpy.on = true;
      window.orbiflow.setMarks(false);
      window.orbiflow.setMarks(true);
    });
    await waitFrames(page, 3);
    const spy = await page.evaluate(() => {
      window.__discDashSpy.on = false;
      return {
        nonEmpty: window.__discDashSpy.nonEmptyDashCalls.slice(),
        strokes: window.__discDashSpy.buttStrokes.slice(),
      };
    });
    ok(spy.nonEmpty.length === 0, `${label}: expected 0 non-empty setLineDash calls, got ${JSON.stringify(spy.nonEmpty)}`);
    const totalSubs = spy.strokes.reduce((acc, s) => acc + s.subCount, 0);
    ok(totalSubs >= 8, `${label}: expected >= 8 butt-capped surface dash subpaths, got ${totalSubs}`);
  }

  // 2. Verify zoom preserves hyperbolic surface dash positions on *2223 disc (H^2 coordinates match pre/post zoom)
  await page.goto('about:blank');
  await page.goto(base + '#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&marks=1&dec=0');
  await page.waitForFunction(() => window.orbiflow?.state().marksOn);
  await waitFrames(page, 3);
  await page.evaluate(() => { window.__discDashSpy.buttStrokes = []; window.__discDashSpy.rim = null; window.__discDashSpy.on = true; window.orbiflow.setZoom(1.0); });
  await waitFrames(page, 2);
  const z1 = await page.evaluate(() => {
    const s = window.__discDashSpy.buttStrokes.slice();
    const rim = window.__discDashSpy.rim;
    window.__discDashSpy.buttStrokes = [];
    window.__discDashSpy.rim = null;
    window.orbiflow.setZoom(1.6);
    return { s, rim };
  });
  await waitFrames(page, 2);
  const z2 = await page.evaluate(() => {
    window.__discDashSpy.on = false;
    return { s: window.__discDashSpy.buttStrokes.slice(), rim: window.__discDashSpy.rim };
  });
  const toH2 = (pt, W, H, zoom, rim) => {
    const cx = rim ? rim.cx : 0.5 * W, cy = rim ? rim.cy : 0.5 * H;
    const rpx = rim ? rim.r : Math.max(10, (0.94 * Math.min(W, H)) / 2) * zoom;
    const ux = (pt[0] - cx) / rpx, uy = (cy - pt[1]) / rpx;
    const r2 = ux * ux + uy * uy;
    if (r2 >= 0.98) return null;
    const k = 1 / (1 - r2);
    return [2 * ux * k, 2 * uy * k, (1 + r2) * k];
  };
  const pts1 = z1.s.flatMap((s) => s.subs.map((p) => toH2(p[0], s.W, s.H, s.zoom, z1.rim))).filter((p) => p && p[2] < 2.0);
  const pts2 = z2.s.flatMap((s) => s.subs.map((p) => toH2(p[0], s.W, s.H, s.zoom, z2.rim))).filter((p) => p && p[2] < 2.2);
  ok(pts1.length > 0 && pts2.length > 0, `zoom surface dash comparison got ${pts1.length} and ${pts2.length} near-origin dashes`);
  let maxDrift = 0;
  for (const p of pts1) {
    let best = Infinity;
    for (const q of pts2) {
      const b = p[2] * q[2] - p[0] * q[0] - p[1] * q[1];
      const d = Math.acosh(Math.max(1, b));
      if (d < best) best = d;
    }
    if (best > maxDrift) maxDrift = best;
  }
  ok(maxDrift < 0.025, `*2223 disc surface dash drifted by ${maxDrift.toFixed(4)} hyp units across zoom 1.0 -> 1.6`);

  // 3. Verify fluid scrolling with marks=1 exposes generators without ghosts across *2223, *23∞, and xx
  for (const [label, hash] of [
    ['*2223 scroll', '#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&marks=1&v=1_1.0766487834_0.1507965494_-0.3516877309&dec=0&rate=2.46&dir=mirror'],
    ['*23∞ scroll', '#k=*23%E2%88%9E&print=jets&marks=1'],
    ['xx scroll', '#k=xx&print=jets&marks=1'],
  ]) {
    await page.goto('about:blank');
    await page.goto(base + hash);
    await page.waitForFunction(() => window.orbiflow?.state().marksOn);
    await waitFrames(page, 2);
    const box = await page.locator('#c2').boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.evaluate(() => { window.orbiflow.skipLog.flush('manual'); });
    for (let i = 0; i < 16; i++) {
      await page.mouse.wheel(24, -48);
      await waitFrames(page, 1);
    }
    const log = await page.evaluate(() => window.orbiflow.skipLog.flush('manual'));
    const gm = log?.generatorMarks;
    ok(gm && gm.exposed > 0, `${label}: expected exposed > 0, got ${JSON.stringify(gm)}`);
    ok(!gm.ghostFrames, `${label}: expected 0 ghostFrames, got ${gm?.ghostFrames}`);
  }

  ok(errors.length === err0, `unexpected page errors: ${errors.slice(err0).join('; ')}`);
  await ctx.close();
});
