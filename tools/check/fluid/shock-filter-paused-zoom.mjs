import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

const USER_PAUSED_HASH = 'k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.8101262198_0.4036101738_1.9005417554&z=13.913&pan=0.4449776_-1.920818&rate=4&dir=mirror.0&paused=1';

section('shock filter sharpens paused zoomed Jets across geometries with zero live overhead', async () => {
  const err0 = errors.length;

  // 1. Exact user URL in dark and light themes: compare the edges ON vs OFF, and verify light ground.
  const { ctx, page } = await stepped(USER_PAUSED_HASH, 'laptop');
  const sharper = (on, off) => on.p999 > 1.2 * off.p999 && on.half < 0.9 * off.half && on.p95 <= 1.02 * off.p95;
  try {
    const res = await page.evaluate(async () => {
      const app = window.orbiflow, K = window.__ink;
      await window.__step.made();               // (whoever waits for programs turns the clock meanwhile: at rest more are made ahead)

      // (`p999`: how steep the steepest thousandth of the picture is; `p95`: how even all but its edges are; `half`: in how few pixels, of a thousand, half of all
      //  its steps stand, for that is what the filter does: it brings the steps of an edge together. How many of the pixels are an edge is the picture's own. His view
      //  had many threads and has two plumes with one long side since the plain fluid of Sat 26 Dec 2026, and the steepest two hundredth, by which this went, is past it)
      function edgeGradStats(img) {
        const { w, h, o } = img;
        const grads = [];
        let maxGrad = 0, sum = 0;
        for (let y = 2; y < h - 2; y++) {
          for (let x = 2; x < w - 2; x++) {
            const p = (y * w + x) * 3;
            const px = (y * w + x + 1) * 3;
            const py = ((y + 1) * w + x) * 3;
            const dx = Math.hypot(o[px] - o[p], o[px + 1] - o[p + 1], o[px + 2] - o[p + 2]);
            const dy = Math.hypot(o[py] - o[p], o[py + 1] - o[p + 1], o[py + 2] - o[p + 2]);
            const g = Math.hypot(dx, dy);
            grads.push(g); sum += g;
            if (g > maxGrad) maxGrad = g;
          }
        }
        grads.sort((a, b) => a - b);
        const p999 = grads[Math.floor(0.999 * (grads.length - 1))] || 0;
        const p95 = grads[Math.floor(0.95 * (grads.length - 1))] || 0;
        let n = 0;
        for (let run = 0; n < grads.length && run < sum / 2; n++) run += grads[grads.length - 1 - n];
        return { p95, p999, maxGrad, half: (1000 * n) / grads.length };
      }

      const flOn = app.fluid();
      app.shot();
      const darkOn = edgeGradStats(K.grab(1));

      app.flags.set({ 'fluid.shockFilter': false });
      app.shot();
      const flOff = app.fluid();
      const darkOff = edgeGradStats(K.grab(1));

      app.flags.reset();
      app.setTheme('light');
      app.shot();
      const lightFl = app.fluid();
      const lightImg = K.grab(1);
      const lightOn = edgeGradStats(lightImg);

      // Measure bare-ground corner luminance / color to ensure #f3faf8 is not shifted or darkened.
      let cornerR = 0, cornerG = 0, cornerB = 0, cornerN = 0;
      for (let y = 4; y < 24; y++) {
        for (let x = 4; x < 24; x++) {
          const i = (y * lightImg.w + x) * 3;
          const lin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * (c ** (1 / 2.4)) - 0.055);
          cornerR += lin(lightImg.o[i]);
          cornerG += lin(lightImg.o[i + 1]);
          cornerB += lin(lightImg.o[i + 2]);
          cornerN++;
        }
      }
      app.flags.set({ 'fluid.shockFilter': false });
      app.shot();
      const lightOff = edgeGradStats(K.grab(1));

      return {
        flOn: { shockActive: flOn.shockActive, shockStrength: flOn.shockStrength },
        flOff: { shockActive: flOff.shockActive, shockStrength: flOff.shockStrength },
        lightFl: { shockActive: lightFl.shockActive, shockStrength: lightFl.shockStrength },
        darkOn,
        darkOff,
        lightOn,
        lightOff,
        lightCorner: [cornerR / cornerN, cornerG / cornerN, cornerB / cornerN],
      };
    });
    const detail = JSON.stringify(res);
    ok(res.flOn.shockActive && res.flOn.shockStrength > 0.9, 'shock filter active at full strength on paused zoomed Jets', detail);
    ok(!res.flOff.shockActive && res.flOff.shockStrength === 0, 'shockFilter flag cleanly disables filter', detail);
    ok(sharper(res.darkOn, res.darkOff), 'shock filter strictly sharpens dark-mode edges while keeping interiors smooth', detail);
    ok(res.lightFl.shockActive && sharper(res.lightOn, res.lightOff), 'shock filter strictly sharpens light-mode edges while keeping interiors smooth', detail);
    ok(
      Math.abs(res.lightCorner[0] - 0.953) < 0.03
      && Math.abs(res.lightCorner[1] - 0.980) < 0.03
      && Math.abs(res.lightCorner[2] - 0.973) < 0.03,
      'light-mode #f3faf8 ground is preserved',
      detail,
    );
  } finally { await ctx.close(); }

  // 2. Principle 0 sweep across Euclidean (2222) and Spherical (*532), plus live 1x / 13.9x zero-overhead checks.
  const { ctx: eCtx, page: ePage } = await stepped('k=2222&print=jets&z=8&paused=1', 'laptop');
  try {
    const eRes = await ePage.evaluate(async () => {
      const app = window.orbiflow, K = window.__ink;
      await window.__step.made();
      app.shot();
      const fl = app.fluid();
      const img = K.grab(0.25);
      let ink = 0;
      for (let i = 0; i < img.o.length; i += 3) {
        if (Math.max(img.o[i], img.o[i + 1], img.o[i + 2]) > 0.03) ink++;
      }
      return { shockActive: fl.shockActive, shockStrength: fl.shockStrength, inkFrac: ink / (img.w * img.h) };
    });
    ok(eRes.shockActive && eRes.shockStrength > 0.9 && eRes.inkFrac > 0.02, 'Euclidean paused zoomed Jets activates shock filter with real ink', JSON.stringify(eRes));
  } finally { await eCtx.close(); }

  const { ctx: sCtx, page: sPage } = await stepped('k=*532&print=jets&z=6&paused=1', 'laptop');
  try {
    const sRes = await sPage.evaluate(async () => {
      const app = window.orbiflow, K = window.__ink;
      await window.__step.made();
      app.shot();
      const fl = app.fluid();
      const img = K.grab(0.25);
      let ink = 0;
      for (let i = 0; i < img.o.length; i += 3) {
        if (Math.max(img.o[i], img.o[i + 1], img.o[i + 2]) > 0.03) ink++;
      }
      return { shockActive: fl.shockActive, shockStrength: fl.shockStrength, inkFrac: ink / (img.w * img.h) };
    });
    ok(sRes.shockActive && sRes.shockStrength > 0.9 && sRes.inkFrac > 0.02, 'Spherical paused zoomed Jets activates shock filter with real ink', JSON.stringify(sRes));
  } finally { await sCtx.close(); }

  // 3. Zero live overhead when live zoom child is active or zoom = 1.
  const { ctx: lCtx, page: lPage } = await stepped('k=*642&p=k0-k1-k2&print=jets&z=1', 'laptop');
  try {
    const lRes = await lPage.evaluate(async () => {
      const app = window.orbiflow, S = window.__step;
      await window.__step.made();
      const at1 = { shockActive: app.fluid().shockActive, ppt: app.fidelity.get().ppt };
      app.setZoom(13.913, true);
      for (let i = 0; i < 90 && !(app.fluid().hypZoomActive && app.fidelity.get().centerPpt <= 1.65); i++) {
        await S.frame();
      }
      await S.frames(5);
      const at13 = {
        shockActive: app.fluid().shockActive,
        hypZoomActive: app.fluid().hypZoomActive,
        centerPpt: app.fidelity.get().centerPpt,
      };
      return { at1, at13 };
    });
    const detail = JSON.stringify(lRes);
    ok(!lRes.at1.shockActive, 'live z=1 view runs zero shock passes', detail);
    ok(!lRes.at13.shockActive && lRes.at13.hypZoomActive, 'live z=13.913 view with active hypZoomGL runs zero shock passes', detail);
  } finally { await lCtx.close(); }

  ok(errors.length === err0, 'no page errors during shock filter checks', errors.slice(err0).join('; '));
});
