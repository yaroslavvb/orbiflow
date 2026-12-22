import { section, ok, errors } from '../harness.mjs';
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
  // (the page frame by frame: the same address and steps give the same pose at the same frame, so a run with the
  // shutter off, orbiflow.motion.set({ shutter: 0 }), gives the frame's own pose standing sharp. The tier is held,
  // so that both draw at one size.)
  // (`hand`: a finger's drag across the picture at that many CSS px a frame, in place of Play; the meter is read over
  // its last 30 frames, once the drag's own filter has come up to pace)
  const run = async (hash, chart, device, { zoom = 0, shutter = true, hand = 0 } = {}) => {
    const { ctx, page } = await stepped(hash, device);
    const r = await page.evaluate(async ({ chart, zoom, shutter, hand }) => {
      const O = window.orbiflow, S = window.__step, K = window.__ink;
      O.perf.tier(0);
      if (!shutter) O.motion.set({ shutter: 0 });
      if (O.state().chart !== chart) { O.setChart(chart); await S.frames(10); }
      if (zoom) { O.setZoom(zoom, true); await S.frames(20); }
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
      const g = O.fidelity.get().ghost, s = O.state(), P = K.grab();
      // the light of a box in the middle, and how much it changes from one pixel to the next across and down, squared
      // (an edge that a shutter spreads over n pixels changes by as much in all but by 1/n as much squared; an edge
      // that lies along the motion stays as sharp as it was, so each way is told apart)
      const { w, h, o } = P, x0 = Math.round(0.2 * w), x1 = Math.round(0.8 * w), y0 = Math.round(0.25 * h), y1 = Math.round(0.75 * h);
      let light = 0, ex = 0, ey = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const q = 3 * (y * w + x);
        for (let c = 0; c < 3; c++) { light += o[q + c]; ex += (o[q + 3 + c] - o[q + c]) ** 2; ey += (o[q + 3 * w + c] - o[q + c]) ** 2; }
        n++;
      }
      const out = {
        chart: s.chart, print: s.print, zoom: s.zoom, playing: !!O.play(), covered: g.shutterCoveredPct, moving: g.movingFrames, ghosts: g.ghostFrames,
        grade: g.grade, max: g.maxScore, step: g.stepPx, path: O.disc.renderPath(), light: light / (3 * n), ex: ex / (3 * n), ey: ey / (3 * n),
      };
      if (lift) await lift();
      return out;
    }, { chart, zoom, shutter, hand });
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
    const r = await run('k=442&print=drops&marks=0', chart, 'pixel-10', { hand: 8 });
    const line = `on ${r.chart}: ${r.covered}% of ${r.moving} moving frames under the shutter, ghost ${r.grade} (${Number(r.max).toFixed(2)}), ${Math.round(r.step)} px a step, Play ${r.playing ? 'on' : 'off'}`;
    saidH.push(line);
    if (!(r.chart === chart && !r.playing && r.moving >= 25 && r.covered >= 99 && (r.grade === 'none' || r.grade === 'mild'))) badH.push(line);
  }
  ok(badH.length === 0 && saidH.length === 2, '442\'s Drops under a finger\'s drag of 8 px a frame, on the projective chart and on Riemann\'s sphere: every moving frame goes through the shutter and the ghost reads none or mild', badH.length ? badH.join('; ') : saidH.join('; '));

  // -- his view: 442's Drops on Riemann's sphere at zoom 5, on his phone's screen. The frame keeps its light and is
  //    smoother than the same pose standing still
  const hisAt = 'k=442&print=drops&marks=0&rate=16&play=1';
  const his = await run(hisAt, 'riemann', 'pixel-10', { zoom: 5.07 }), bare = await run(hisAt, 'riemann', 'pixel-10', { zoom: 5.07, shutter: false });
  const lightOff = his.light / Math.max(1e-6, bare.light) - 1;
  // (Play's slide moves this view up the screen, 120 CSS px a frame: the Drops are smeared along the screen's height,
  // and the sides of a drop, which run along the motion, keep their edges but for their slant)
  const across = his.ex / Math.max(1e-12, bare.ex), along = his.ey / Math.max(1e-12, bare.ey);
  ok(his.covered >= 99 && his.moving >= 50 && his.path === 'domain-gl' && bare.moving >= 50 && Math.abs(lightOff) < 0.02 && along < 0.75 && along < across - 0.1,
    'his view (442\'s Drops on Riemann\'s sphere at zoom 5, x16, the Pixel 10): the moving frame keeps the light of its own pose drawn sharp, and along the motion, up the screen, changes from pixel to pixel by under three quarters as much, squared, and by less than across',
    `zoom ${Number(his.zoom).toFixed(2)}, ${his.covered}% of ${his.moving} moving frames under the shutter, by ${his.path}; light ${(100 * lightOff).toFixed(2)}% from the sharp pose's, ${(100 * across).toFixed(0)}% of its change across and ${(100 * along).toFixed(0)}% of its change along, squared; ghost ${his.grade} (${Number(his.max).toFixed(2)}), ${Math.round(his.step)} px a step; with the shutter off ${bare.grade} (${Number(bare.max).toFixed(2)})`);

  ok(errors.length === err0, 'nothing thrown', errors.slice(err0).join('; '));
});
