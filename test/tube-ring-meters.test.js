// tube-ring-meters.test.js — what the page's own meters are told of the conformal ring of a tube (src/ring-chart.js): how far a step took the picture, by which a ghost and a pop are told from a turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, unproject } from '../src/chart.js';
import { cornerFrom } from '../src/chart-common.js';
import { computeCameraFidelityMotion, transportChartPoints } from '../src/fidelity-math.js';
import { setRingRound } from '../src/ring-chart.js';
import { tx } from '../src/hyp.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';

/** His screens, a zoom, how far the ring stands from the pane's middle, in the pane's own size, and the Length of the surface. */
const LOOKS = [[[1427, 963], 1, [0, 0], 2.4], [[443, 771], 1, [0, 0], 0.8], [[1427, 963], 3, [0.1, 0.7], 2.4], [[443, 771], 2, [0.6, 0], 5], [[1427, 963], 1, [0, 0], 7]];

// (told by where the plane's middle goes, as on a disc, a drag of 8 px a picture was a leap by the radius of the waist, and its first picture was counted for a ghost)
test('a step along the waist is told as a turn of the picture about its own middle, by as much and as far as its places go', () => {
  let n = 0;
  for (const [[W, H], zoom, [right, down], len] of LOOKS) {
    setRingRound(len); const aside = [right * W, down * H], G = chartGeom('ring', W, H, 0, zoom, W, ...aside);
    for (const px of [4, 25, -60]) {
      const by = px / G.S, step = { kind: 'H', chart: 'ring', W, H, Rpx: G.Rpx, zoom, prevZoom: zoom, frameAccH: so21StepToPSU(tx(by)), aside, prevAside: aside }, told = computeCameraFidelityMotion(step), what = `${W} by ${H} at ${zoom}, a Length of ${len}, ${px} px of the waist`;
      assert.ok(Math.abs(told.rotRad + G.rn * by) < 1e-9 && Math.hypot(...told.shiftUv) === 0 && Math.hypot(...told.wentUv) === 0 && told.warpZoom === 1, `${what}: ${JSON.stringify(told)}`);
      const points = []; for (let k = 0; k < 60; k++) { const u = ((k * 0.61803) % 1) * 0.98 + 0.01, v = ((k * 0.41421) % 1) * 0.98 + 0.01; if (unproject(G, u * W, (1 - v) * H)) points.push({ u, v }); }
      const c = Math.cos(told.rotRad), s = Math.sin(told.rotRad), went = transportChartPoints({ ...step, points }); let far = 0;
      points.forEach(({ u, v }, i) => {
        const x = u * W - G.cx, y = G.cy - (1 - v) * H, to = [G.cx + c * x - s * y, G.cy - s * x - c * y]; if (!went[i]) return;
        n++; far = Math.max(far, Math.hypot(to[0] - u * W, to[1] - (1 - v) * H));
        assert.ok(Math.hypot(went[i].u * W - to[0], (1 - went[i].v) * H - to[1]) < 0.02, `${what}: ${u * W}, ${(1 - v) * H} goes to ${went[i].u * W}, ${(1 - went[i].v) * H}, and by the turn to ${to}`);
      });
      const most = Math.abs(told.rotRad) * Math.min(G.Rpx, cornerFrom(G.cx, G.cy, W, H)); assert.ok(far > 0 && told.flowPx >= far && Math.abs(told.flowPx - most) < 1e-9, `${what}: ${told.flowPx} px, and a place goes ${far}`);
    }
  }
  assert.ok(n > 300, `${n} places`);
});
test.after(() => setRingRound(2.4));
