import { section, errors, ok, openBare, rest } from '../harness.mjs';

// The zoom of the hyperbolic plane has no end since Fri 18 Dec 2026 (43d294f6): past 16 times a camera of its own takes over by the
// rim, and another inside. Until Tue 22 Dec the picture jumped where the one took over from the other, and in the band and on Klein's
// disc at every notch; the way out leapt back to views kept on the way in, wherever the pointer had gone since; two fingers on a
// trackpad moved a picture by the rim thirteen times as far as they went, and the other way; and another chart chosen out of a deep view
// of Klein's disc threw the view away. test/hyp-deep-zoom.test.js and test/deep-zoom-way.test.js have the camera by itself. Here a wheel,
// a mouse and a trackpad go over *642, and its corners are held to where the hand puts them. (In the half-plane a wheel moves the plane
// and zooms nothing. Klein's inner camera draws the plane's own shapes, which Klein's disc flattens: away from the pointer its picture still changes as that one takes
// over. docs/reports/fixes-that-wait/found-while-simplifying.md, fs-39.)
section('a deep zoom keeps what is under the pointer there, in to 600 times over one place and out over another, in the disc, on Klein\'s disc and in the band; a mouse and two fingers then move the picture as far as they go; and another chart opens on what stood in the middle', async () => {
  const err0 = errors.length, [W, H] = [760, 620];
  for (const [chart, next] of [['disc', 'klein'], ['band', 'disc'], ['klein', 'disc']]) {
    const { ctx, page: P } = await openBare({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }, `k=*642&chart=${chart}&print=chain&marks=1&full=1`);
    await rest(P);
    const at = await P.evaluate(() => {
      const o = window.orbiflow, b = document.getElementById('c2').getBoundingClientRect(), x = 0.3 * b.width, y = 0.56 * b.height, own = () => o.scene().corners.filter((c) => !c.ideal);
      window.__corners = () => own().map((c) => o.disc.toScreen(c.p)).filter(Boolean);
      // (of the middle of the picture: how far, in the plane's own measure, its nearest corners are)
      window.__middle = () => { const p = o.disc.toPoint(b.width / 2, b.height / 2).p, ds = own().map((c) => Math.acosh(Math.max(1, c.p[2] * p[2] - c.p[0] * p[0] - c.p[1] * p[1]))).sort((q, r) => q - r); return ds.filter((d, i) => !i || d - ds[i - 1] > 1e-4).slice(0, 3); };
      // (the wheel's own place, whole px of the page: the picture grows about that)
      window.addEventListener('wheel', (e) => { window.__at = [e.clientX - b.left, e.clientY - b.top]; }, { capture: true, passive: true });
      window.__now = () => { const d = o.disc.deep(); return { z: o.state().zoom, mode: d ? d.mode : 0, marks: window.__corners().filter(([u, v]) => u > -400 && v > -400 && u < b.width + 400 && v < b.height + 400) }; };
      const m = window.__corners().sort((p, q) => Math.hypot(p[0] - x, p[1] - y) - Math.hypot(q[0] - x, q[1] - y))[0];
      return { px: Math.round(b.left + m[0]), py: Math.round(b.top + m[1]) };
    });
    const now = () => P.evaluate(() => window.__now());
    let was = await now(), worst = 0, where = 0, held = 0, most = 0;
    const cameras = new Set();
    /** Of the corners that were to come into the picture, by `to`: the one that is farthest from there now. */
    const missed = (is, to) => {
      const off = was.marks.map(to).filter(([x, y]) => x > 0 && y > 0 && x < W && y < H).map(([x, y]) => Math.min(...is.marks.map((m) => Math.hypot(m[0] - x, m[1] - y)), 9999));
      return { n: off.length, far: Math.max(0, ...off) };
    };
    const turn = async (dy) => {
      // (Control, so that it is a zoom about the pointer whatever the page takes the wheel for)
      await P.keyboard.down('Control'); for (let k = 0; k < 2; k++) await P.mouse.wheel(0, dy); await P.keyboard.up('Control');
      await P.waitForTimeout(30); await rest(P);
      const is = await now(), [ax, ay] = await P.evaluate(() => window.__at), s = is.z / was.z;
      if (was.mode && is.mode && !(chart === 'klein' && was.mode !== is.mode)) {
        const { n, far } = missed(is, ([x, y]) => [ax + s * (x - ax), ay + s * (y - ay)]);
        held += n; if (far > worst) { worst = far; where = is.z; }
      }
      if (is.mode) cameras.add(is.mode);
      most = Math.max(most, is.z); was = is;
      return is.z;
    };
    await P.mouse.move(at.px, at.py);
    for (let i = 0; i < 40 && await turn(-240) < 600; i++) { /* in */ }
    await P.mouse.move(at.px + 170, at.py - 90);
    for (let i = 0; i < 40 && await turn(240) > 34; i++) { /* and out */ }
    ok(most >= 600 && cameras.size === 2 && held >= (chart === 'klein' ? 7 : 9) && worst < 3, `${chart}: every corner goes straight away from the pointer and back to it, to ${most.toFixed(0)} times`, `(at most ${worst.toFixed(1)} px off, at ${where.toFixed(0)} times; ${held} held to, cameras ${[...cameras].join(', ')})`);
    // a mouse that holds the picture, and two fingers on a trackpad
    await P.mouse.down(); for (let i = 1; i <= 8; i++) { await P.mouse.move(at.px + 170 - 10 * i, at.py - 90 + 6 * i); await P.waitForTimeout(16); }
    await P.waitForTimeout(400); await P.mouse.up(); await rest(P);
    let is = await now(), drag = missed(is, ([x, y]) => [x - 80, y + 48]); was = is;
    for (let i = 0; i < 12; i++) { await P.mouse.wheel(-3.5, 2.5); await P.waitForTimeout(16); }
    await rest(P);
    is = await now(); const swipe = missed(is, ([x, y]) => [x + 42, y - 30]); was = is;
    ok(is.mode && drag.n && swipe.n && drag.far < 2 && swipe.far < 3, `${chart} at ${is.z.toFixed(0)} times: the picture goes as far as a mouse that holds it, and as two fingers on a trackpad`, `(${drag.far.toFixed(1)} px off after 93 by the mouse, ${swipe.far.toFixed(1)} after 52 by the fingers; camera ${is.mode})`);
    for (let i = 0; i < 40 && await turn(-240) < 250; i++) { /* in once more */ }
    const here = await P.evaluate(() => window.__middle());
    await P.evaluate((c) => window.orbiflow.setChart(c), next); await rest(P);
    const then = await P.evaluate(() => ({ d: window.__middle(), z: window.orbiflow.state().zoom, chart: window.orbiflow.state().chart }));
    ok(then.chart === next && then.z <= 16.001 && here.length === 3 && here.every((d, i) => Math.abs(d - then.d[i]) < 0.02), `${chart} at ${was.z.toFixed(0)} times, then ${next}: it opens on what stood in the middle`, `(${here.map((d) => d.toFixed(3)).join(', ')} from its nearest corners, then ${then.d.map((d) => d.toFixed(3)).join(', ')}, at ${then.z.toFixed(1)} times)`);
    await ctx.close();
  }
  ok(errors.length === err0, 'nothing in the console', errors.slice(err0, err0 + 1).join(''));
}, 30);
