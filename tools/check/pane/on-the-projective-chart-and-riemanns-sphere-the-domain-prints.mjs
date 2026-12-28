import { section, ok, errors } from '../harness.mjs';
import { exposureWeights } from '../../../src/exposure.js';
import { stepped } from '../helpers/stepped.mjs';

// ---- On the projective chart and on Riemann's sphere, a flat pattern's prints that the domain painter draws (the
// Voronoi, the Drops, the Pebbles) go through a shutter, as on the plane. His notes of Mon 14 Dec 2026, 20:48 to 21:06,
// on 442's Drops on Riemann's sphere under Play at x16, from his Pixel 10 Pro XL (n-1214-204840): "ghosting, which is
// actually reported correctly. This needs to be blurred much better"; "the Riemann sphere rotations … the motion blur is
// not there". Two things had kept it off. The domain painter's shutter served the plane chart alone (domain-gl.js), and
// on Riemann's sphere Play's slide and the hand turn the sphere's view, which the frame's motion left out (page-motion.js,
// buildFrameMotion). The shutter there is e-chart-motion.js's map, in FLOW_ECHART_FS. The Weave is drawn on these
// charts by the pane on a canvas, with no shutter yet (disc.js): it is not in this list.
section('on the projective chart and Riemann\'s sphere, the prints the domain painter draws go through a shutter under Play and the hand', async () => {
  const err0 = errors.length;
  // (the page frame by frame, its tier held. `hand`: a finger's drag across the picture at that many CSS px a frame, in
  // place of Play; the meter is read over its last 30 frames, once the drag's own filter has come up to pace)
  const run = async (hash, chart, device, hand = 0) => {
    const { ctx, page } = await stepped(hash, device);
    const r = await page.evaluate(async ({ chart, hand }) => {
      const O = window.orbiflow, S = window.__step;
      O.perf.tier(0);
      if (O.state().chart !== chart) { O.setChart(chart); await S.frames(10); }
      let lift = null;
      if (hand) {
        const pane = document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2');
        const b = pane.getBoundingClientRect(), y = b.top + b.height * 0.5;
        let x = b.left + b.width * 0.1;
        const at = (type, down) => pane.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
        await S.frame(() => at('pointerdown', 1));
        for (let i = 0; i < 12; i++) { x += hand; await S.frame(() => at('pointermove', 1)); }
        O.fidelity.reset();
        for (let i = 0; i < 30; i++) { x += hand; await S.frame(() => at('pointermove', 1)); }
        lift = () => S.frame(() => at('pointerup', 0));
      } else {
        if (!O.play()) { document.getElementById('go2').click(); await S.frames(2); }
        await S.frames(30); O.fidelity.reset(); await S.frames(60);
      }
      const g = O.fidelity.get().ghost, s = O.state();
      const out = { chart: s.chart, print: s.print, playing: !!O.play(), covered: g.shutterCoveredPct, moving: g.movingFrames, grade: g.grade, max: g.maxScore, step: g.stepPx };
      if (lift) await lift();
      return out;
    }, { chart, hand });
    await ctx.close();
    return r;
  };

  // -- the class: his two surfaces, the three prints, both charts, Play at x16 at the Pixel 10's size
  const bad = [], said = [];
  for (const sig of ['442', '333']) {
    for (const chart of ['proj', 'riemann']) {
      for (const print of ['chain', 'drops', 'pebbles']) {
        const r = await run(`k=${sig}&print=${print}&marks=0&rate=16&play=1`, chart, 'pixel-10');
        const line = `${sig} ${r.print} on ${r.chart}: ${r.covered}% of ${r.moving} moving frames under the shutter, ghost ${r.grade} (${Number(r.max).toFixed(2)}), ${Math.round(r.step)} px a step`;
        said.push(line);
        if (!(r.chart === chart && r.print === print && r.moving >= 50 && r.covered >= 99 && (r.grade === 'none' || r.grade === 'mild'))) bad.push(line);
      }
    }
  }
  ok(bad.length === 0 && said.length === 12, '442 and 333, the Voronoi, the Drops and the Pebbles, on the projective chart and on Riemann\'s sphere under Play at x16: every moving frame goes through the shutter and the ghost reads none or mild', bad.length ? bad.join('; ') : said.join('; '));

  // -- the hand: a finger's drag over 442's Drops, on both charts. On Riemann's sphere the drag turns the sphere, as
  //    Play's slide does there; on the projective chart it slides the plane
  const badH = [], saidH = [];
  for (const chart of ['proj', 'riemann']) {
    const r = await run('k=442&print=drops&marks=0', chart, 'pixel-10', 8);
    const line = `on ${r.chart}: ${r.covered}% of ${r.moving} moving frames under the shutter, ghost ${r.grade} (${Number(r.max).toFixed(2)}), ${Math.round(r.step)} px a step, Play ${r.playing ? 'on' : 'off'}`;
    saidH.push(line);
    if (!(r.chart === chart && !r.playing && r.moving >= 25 && r.covered >= 99 && (r.grade === 'none' || r.grade === 'mild'))) badH.push(line);
  }
  ok(badH.length === 0 && saidH.length === 2, '442\'s Drops under a finger\'s drag of 8 px a frame, on the projective chart and on Riemann\'s sphere: every moving frame goes through the shutter and the ghost reads none or mild', badH.length ? badH.join('; ') : saidH.join('; '));

  // -- his view: 442's Drops on Riemann's sphere at zoom 5, on his phone's screen: the moving frame is the light of the
  //    sharp ones along its way, two steps with a soft end. (Until Sun 27 Dec 2026 it was held to the light of its own pose
  //    alone. That goes where a smear runs over several drops, as at the 121 px a frame that x16 was. Since Tue 15 Dec,
  //    n-1214-204449, x16 is 27 px, less than half of a drop here, and what stands in the middle of this picture now is
  //    itself 13 % darker than what came through it)
  const { ctx, page } = await stepped('k=442&print=drops&marks=0&rate=16&play=1', 'pixel-10');
  const his = await page.evaluate(async (shares) => {
    const O = window.orbiflow, S = window.__step, K = window.__ink, D = O.disc, st = () => O.model().st;
    const mul = (A, B) => A.map((_, n) => { const i = (n / 3) | 0, j = n % 3; return A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; }), back = (A) => [0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => A[i]);
    /** The turn that takes the ball from A to B, `u` of it. */
    const part = (A, B, u) => { const R = mul(B, back(A)), v = [R[7] - R[5], R[2] - R[6], R[3] - R[1]], s = 0.5 * Math.hypot(...v), a = u * Math.atan2(s, 0.5 * (R[0] + R[4] + R[8] - 1)), [x, y, z] = v.map((q) => (s > 1e-12 ? q / (2 * s) : 0)), c = Math.cos(a), n = Math.sin(a), t = 1 - c; return [c + x * x * t, x * y * t - z * n, x * z * t + y * n, y * x * t + z * n, c + y * y * t, y * z * t - x * n, z * x * t - y * n, z * y * t + x * n, c + z * z * t]; };
    const pose = () => ({ V: st().view.slice(), R: D.riemannView.slice() });
    O.perf.tier(0); O.setChart('riemann'); await S.frames(10); O.setZoom(5.07, true); await S.frames(20);
    if (!O.play()) { document.getElementById('go2').click(); await S.frames(2); }
    await S.frames(30); O.fidelity.reset(); await S.frames(58);
    const two = pose(); await S.frame(); const one = pose(); await S.frame();
    const now = pose(), shown = K.grab(), ghost = O.fidelity.get().ghost, zoom = O.state().zoom, path = D.renderPath(), steps = D.blurInfo().blurSteps;
    // (Play is let go, and the picture put where it stood x steps ago, sharp. Riemann's sphere stands as the page says it with every picture, so it is put into the page's words; and a zoom a hair larger or smaller has it drawn anew)
    document.getElementById('go2').click(); O.motion.set({ shutter: 0 }); await S.frames(40);
    let ball = null; const draw = D.draw; D.draw = (o) => draw.call(D, ball && o.riemannView !== undefined ? { ...o, riemannView: ball } : o);
    const sharpAt = async (x, i) => {
      const [a, b, u] = x <= 1 ? [one, now, x] : [two, one, x - 1];
      b.V.forEach((v, k) => { st().view[k] = v + (a.V[k] - v) * u; }); ball = mul(back(part(a.R, b.R, u)), b.R);
      O.setZoom(zoom * (i % 2 ? 1 : 1 + 1e-7), true); await S.frames(2); return K.grab();
    };
    const mean = new Float64Array(shown.o.length);
    for (let i = 0; i < shares.length; i++) { const G = await sharpAt((2 * (i + 0.5)) / shares.length, i); for (let q = 0; q < mean.length; q++) mean[q] += shares[i] * G.o[q]; }
    const sharp = await sharpAt(0, shares.length), { w, h } = shown;
    // (at the window's edge a picture has nothing of what comes in there)
    const off = (P) => { let e = 0, n = 0, l = 0, l0 = 0; for (let y = 24; y < h - 24; y++) for (let x = 24; x < w - 24; x++) for (let c = 0, q = 3 * (y * w + x); c < 3; c++, q++) { e += (P.o[q] - mean[q]) ** 2; l += P.o[q]; l0 += mean[q]; n++; } return { off: 100 * Math.sqrt(e / n), light: 100 * (l / l0 - 1) }; };
    return { zoom, path, steps, covered: ghost.shutterCoveredPct, moving: ghost.movingFrames, grade: ghost.grade, step: ghost.stepPx, shown: off(shown), sharp: off(sharp) };
  }, Array.from(exposureWeights(24, 1)));
  await ctx.close();
  ok(his.covered >= 99 && his.moving >= 50 && his.path === 'domain-gl' && his.steps === 2 && his.shown.off < 0.25 * his.sharp.off && Math.abs(his.shown.light) < 2,
    'his view (442\'s Drops on Riemann\'s sphere at zoom 5, x16, the Pixel 10): the moving frame is the light of the sharp pictures along its way, four times as near to it as its own pose drawn sharp, and has as much of it',
    `zoom ${Number(his.zoom).toFixed(2)}, ${his.covered}% of ${his.moving} moving frames under the shutter, by ${his.path}, ${Math.round(his.step)} px a step, open for ${his.steps} of them; ${his.shown.off.toFixed(2)}% of white from the mean of 24 sharp ones and ${his.shown.light.toFixed(2)}% of its light, where the pose drawn sharp is ${his.sharp.off.toFixed(2)}% from it and ${his.sharp.light.toFixed(2)}% of its light; ghost ${his.grade}`);

  ok(errors.length === err0, 'nothing thrown', errors.slice(err0).join('; '));
});
