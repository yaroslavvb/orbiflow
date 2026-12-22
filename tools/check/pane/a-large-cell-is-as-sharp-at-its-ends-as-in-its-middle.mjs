import { section, ok, open, rest } from '../harness.mjs';

// ---- "The Voronoi diagram is super pixelated right now in the middle" (Sat 12 Dec 2026, 17:49, on seventeen 2s; the view
// here is the one of his picture). The folding painter draws one cell's picture, a disc about the cell's own middle, and a
// large cell's far ends are tiny in it: there a sixteenth of one of its pixels stood for one of the screen's, so in the
// middle of the iPad the bands were blocks. The other painter draws such a surface always (domain-bake.js, farTexels).
// Measured: of each step of light in the middle of the picture, the part that two neighbouring pixels do not make. His view
// 0.63 before and 0.34 since; three of the other largest cells, and 237, whose cell is small, beside them.
section('a large cell is as sharp at its ends as in its middle: seventeen 2s at his view, at rest and in motion', async () => {
  const softness = (pg) => pg.evaluate(() => {
    const s = window.orbiflow.shot(), d = s.data, w = s.w, h = d.length / 4 / w, L = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) L[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2];
    let n = 0, sum = 0; const R = 0.22 * Math.min(w, h);
    for (let y = 4; y < h - 4; y++) for (let x = 8; x < w - 8; x++) {
      if (Math.hypot(x - w / 2, y - h / 2) > R) continue;
      const o = y * w + x, all = Math.abs(L[o + 3] - L[o - 3]); if (all < 24) continue;
      let big = 0; for (let k = -3; k < 3; k++) big = Math.max(big, Math.abs(L[o + k + 1] - L[o + k]));
      n++; sum += 1 - Math.min(1, big / all);
    }
    return { n, soft: sum / Math.max(1, n) };
  });
  const his = 'k=22222222222222222&p=f0-f1-c1.c1-f2-c2.f3-f4-c3.c2-c3-c4.f5-f6-c5.c5-f7-c6.f8-f9-c7.c7-f10-c8.c6-c8-c9.f11-f12-c10.c10-f13-c11.f14-f15-c12.c12-f16-c13.c11-c13-c14.c4-c9-c14&c=3.42749_0_0/5.32696_0_0/3.42749_0_0/7.15_0_0/3.42749_0_0/5.32696_0_0/3.42749_0_0/5.32696_0_0/7.63296_0_0/3.42749_0_0/5.32696_0_0/3.42749_0_0/5.32696_0_0/7.63296_0_0&print=chain&marks=0&v=14_0.5798946975_1.6817122167_-1.5897613113&eye=0.756_-0.16_1_0.478';
  for (const [name, hash] of [['seventeen 2s at the view of his picture', his], ['twelve 2s', 'k=222222222222&print=chain&marks=0'], ['ooo', 'k=ooo&print=chain&marks=0'], ['237', 'k=237&print=chain&marks=0']]) {
    const { ctx: sc, page: P } = await open({ viewport: { width: 620, height: 700 }, deviceScaleFactor: 2 }, hash, true, true);
    await rest(P); await P.waitForTimeout(400);
    const still = await softness(P);
    await P.evaluate(async () => { const c = document.getElementById('c2'), q = c.getBoundingClientRect(); for (let i = 0; i < 8; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaX: i % 2 ? -2 : 2, deltaY: 0, clientX: q.left + q.width / 2, clientY: q.top + q.height / 2, bubbles: true, cancelable: true })); await new Promise((k) => requestAnimationFrame(k)); } });
    const going = await softness(P);
    ok(still.n > 2000 && going.n > 2000 && still.soft < 0.52 && going.soft < 0.52, `${name}: the bands in the middle of the picture have sharp edges, at rest and in motion`, `(soft ${still.soft.toFixed(2)} at rest, ${going.soft.toFixed(2)} in motion)`);
    await sc.close();
  }
}, 4);
