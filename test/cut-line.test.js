// The dashed line between the two points that are chosen for a cut (src/disc-paint-2d.js, paintPreview): where it begins and where it ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { chartGeom, project } from '../src/chart.js';
import { featuresOf, makeModel, parseSignature, preview } from '../src/model.js';
import { swapGlobals } from './_dom.js';

const W = 900, H = 600, INK = '#22222a', SCALE = 180;

/** The first line that is stroked in the page's ink, as the places it goes through. */
function lineOf(m, chart, pv, G) {
  let own = [], line = null;
  const ctx = new Proxy({ canvas: { width: W, height: H } }, {
    get: (o, k) => (k in o ? o[k] : k === 'beginPath' ? () => { own = []; } : k === 'moveTo' || k === 'lineTo' ? (x, y) => { own.push([x, y]); } : k === 'stroke' ? () => { if (o.strokeStyle === INK) line ??= own; } : () => {}),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  const page = swapGlobals({ Path2D: class { moveTo() {} lineTo() {} arc() {} }, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } });
  try {
    createDiscPaint2D(null).paintOverlay(ctx, {
      o: { kind: m.kind, model: m, preview: { a: pv.a, b: pv.b, ok: true } }, G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: SCALE, chart, isUhp: chart === 'uhp', isKlein: chart === 'klein', isBand: chart === 'band', isDisc: chart === 'disc',
      dark: false, ink: INK, sc: { cones: [], lines: [] }, selC: new Set(), markStats: { n: {}, big: {}, dots: 0 },
    }, new Map());
  } finally { page.restore(); }
  return line;
}

test('the dashed line between two chosen points begins on the one and ends on the other, in every chart and on the flat plane', () => {
  // (on 2222 it was laid by the disc's scale and lay 21 px beside both of them: found Fri 25 Dec 2026)
  for (const [sig, charts] of [['3333', ['disc', 'uhp', 'klein', 'band']], ['2222', ['disc']]]) for (const chart of charts) {
    const m = makeModel(parseSignature(sig)), G = chartGeom(chart, W, H, 0, 1), [x, , y] = featuresOf(m).map((q) => q.end), pv = preview(m, x, y), line = lineOf(m, chart, pv, G);
    const at = (q) => (m.kind === 'E' ? [G.cx + SCALE * q[0], G.cy - SCALE * q[1]] : project(G, q)), off = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    assert.ok(line?.length > 1, `${sig}, ${chart}: there is a line`);
    assert.ok(off(line[0], at(pv.a)) < 1e-6 && off(line.at(-1), at(pv.b)) < 1e-6, `${sig}, ${chart}: from ${line[0]} to ${line.at(-1)}, and the points stand at ${at(pv.a)} and ${at(pv.b)}`);
  }
});
