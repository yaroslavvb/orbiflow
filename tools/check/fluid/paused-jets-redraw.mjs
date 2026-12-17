import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// Hub #357. Start with a live fine grid. Opening the saved paused link
// alone misses the damage caused by repeatedly shifting that grid. At
// laptop dimensions 1.4x reliably opens it before the scroll.
section('paused Jets redraw the central dye during a long trackpad pan', async () => {
  const err0 = errors.length;
  const { ctx, page } = await stepped('k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=0_-0.3955605518_0.6108864247_1.020709547&z=1.4', 'laptop');
  try {
    const r = await page.evaluate(async () => {
      const app = window.orbiflow, S = window.__step, K = window.__ink;
      // Shader compilation can consume some of the warm-up frames.
      for (let i = 0; i < 150 && app.fluid().stepCount < 149; i++) await S.frame();
      const canvas = document.getElementById('c2'), box = canvas.getBoundingClientRect();
      const { cx, cy, Rpx } = app.paintView();
      let previous;
      function sample() {
        const { w, h, o, k } = K.grab(0.25);
        let count = 0, ink = 0, changed = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          if (Math.hypot(x / k - cx, y / k - cy) > 0.6 * Rpx) continue;
          const i = (y * w + x) * 3;
          if (Math.max(o[i], o[i + 1], o[i + 2]) - Math.min(o[i], o[i + 1], o[i + 2]) > 0.04) ink++;
          if (previous && Math.abs(o[i] - previous[i]) + Math.abs(o[i + 1] - previous[i + 1])
              + Math.abs(o[i + 2] - previous[i + 2]) > 0.1) changed++;
          count++;
        }
        previous = o;
        const { stepCount, hypZoomActive } = app.fluid();
        const { address, zoom, printPaused } = app.state();
        return { stepCount, hypZoomActive, clock: app.jets().clock, zoom, printPaused,
          view: new URLSearchParams(address).get('v'), ink: ink / count, changed: changed / count };
      }
      app.setPrintPaused(true);
      await S.frames(5);
      const start = sample();
      const pan = () => canvas.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, clientX: box.left + cx, clientY: box.top + cy,
        deltaX: -23, deltaY: -47, deltaMode: 0,
      }));
      for (let i = 0; i < 40; i++) await S.frame(pan);
      const moving = sample();
      for (let i = 0; i < 40; i++) await S.frame(pan);
      await S.frames(45);
      const end = sample();
      app.setZoom(2, true);
      await S.frames(30);
      const zoomed = sample();
      const alert = app.fidelity.get().anomalies.some(a => a.kind === 'paused-dye-reprojection');
      app.setPrintPaused(false);
      await S.frames(8);
      return { start, moving, end, zoomed, alert, resumed: app.fluid().stepCount };
    });
    const { start, moving, end, zoomed } = r, detail = JSON.stringify(r);
    ok(start.printPaused && start.hypZoomActive && start.ink > 0.03, 'live fine dye was present before scrolling', detail);
    ok(start.view !== end.view && start.zoom === end.zoom && zoomed.zoom > end.zoom, 'camera pans and zooms while paused', detail);
    ok(moving.changed > 0.03 && zoomed.changed > 0.03, 'the central pixels respond to both gestures', detail);
    ok(end.hypZoomActive && end.ink > 0.03 && !r.alert, 'scroll leaves real color inside the disc', detail);
    ok([moving, end, zoomed].every(s => s.printPaused && s.stepCount === start.stepCount && s.clock === start.clock),
      'pan and zoom preserve the frozen field and clock', detail);
    ok(r.resumed > start.stepCount, 'Play resumes the solver', detail);
  } finally { await ctx.close(); }
  ok(errors.length === err0, 'no page errors during paused navigation', errors.slice(err0).join('; '));
});
