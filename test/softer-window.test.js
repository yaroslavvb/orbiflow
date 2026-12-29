// softer-window.test.js — a picture that a late card has made softer (plan-late.js, SOFTER) is the same picture: it has a window of finer ink over it wherever the whole one has one, and none elsewhere. The windows come and go by how
// many pixels a texel of the ink fills. By its own pixels the window over 3333 on an iPad went as the picture had .9 of its width, and the middle was twice as soft at one stroke (Mon 28 Dec 2026; fluid-display-child.js, gridOfWhole). And over the
// coarser ink of the last step one came on 2222 on Riemann's sphere, zoomed by 1.2, where the whole picture has none: another fluid for the card that was to be spared (Tue 29 Dec; fluid-zoom-gl.js, gainOf).
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { defaultRiemannView, euclidChartGeom } from '../src/euclid-chart.js';
import { softest } from '../src/plan-late.js';

const VIEWS = [['3333', 'disc', 'tablet'], ['3333', 'disc', 'phone'], ['∗642', 'uhp', 'tablet'], ['∗642', 'band', 'desktop'], ['2222', 'riemann', 'tablet'], ['∗632', 'plane', 'desktop'], ['2222', 'plane', 'phone'], ['∗532', 'peirce', 'tablet']];

test('a softer picture has a window of finer ink where the whole one has one, and nowhere else', () => {
  let edges = 0;
  for (const [sig, chart, device] of VIEWS) {
    const model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), flat = piece.kind === 'E', cellScale = model.cellScale || 1, riemannView = chart === 'riemann' ? defaultRiemannView('wallpaper') : null;
    /** Whether a view that is opened at that zoom, so many steps softer, has its window. */
    const hasWindow = (zoom, softer) => {
      const e = flatEngine(device), [W, H] = e.size;
      try {
        e.f.setDomain(piece, { preserve: false, burst: false, chart });
        const of = flat ? { subtype: 'wallpaper', cellScale, riemannView, scaleE: euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom, cellScale, riemannView }).scaleE } : null;
        for (let i = 0; i < 14; i++) { e.f.step(1 / 60); e.f.render({ W, H, dpr: 2, chart, zoom, softer, picToDom: picToDomMatrix(model, piece), dark: true, jets: true, ...of }); }
        const s = e.f.stats(); return !!(s.hypZoomActive || s.zoomActive || s.sphereZoomActive);
      } finally { e.restore(); }
    };
    let was = null;
    for (let zoom = 1; zoom < 6; zoom *= 1.1) {
      // (a phone has no fourth step)
      const [whole, ...softer] = [0, 1, 3, 4].filter((step) => step <= softest({ isPhone: device === 'phone' })).map((step) => hasWindow(zoom, step));
      assert.deepEqual(softer, softer.map(() => whole), `${sig} on a ${device}, ${chart} at ${zoom.toFixed(2)}: the whole picture has ${whole ? 'a' : 'no'} window`);
      if (was !== null && was !== whole) edges++;
      was = whole;
    }
  }
  assert.ok(edges >= 3, `the window came or went ${edges} times, or nothing is tried here`);
});
