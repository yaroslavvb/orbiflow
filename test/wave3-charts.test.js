import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewsUI } from '../src/page-views.js';
import { buildUnfoldHyp, mapUnfoldHyp, tilingOfHyp, mapTilingHyp, tilingLinesHyp, frameOverPatternHyp } from '../src/unfold-hyp.js';
import { frameFor } from '../src/unfold-eye.js';
import { isRadialChart, resetRadialParams } from '../src/radial-chart.js';
import { followShare, exposureGhost, GHOST_COUNT_JND, printEdges } from '../src/ghost-model.js';
import { decode } from '../src/model.js';
import { FAMOUS_SHAPES } from '../src/famous-shapes.js';
import { subtilingOf } from '../src/subtiling.js';
import { partsOf } from '../src/hyp-pieces.js';
import { apply, I3, dist, unitPt } from '../src/hyp.js';
import { withPage } from './support/page-of.js';

const finiteArr = (a) => {
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
  return true;
};

test('n-1219-125537: page-views H_unf offers the same pattern charts including log and band', () => {
  for (const [now, wantIds] of [
    ['disc', ['disc', 'log', 'band']],
    ['log', ['disc', 'log', 'band']],
    ['band', ['disc', 'log', 'band']],
    ['klein', ['disc', 'log', 'band', 'klein']],
    ['equi', ['disc', 'log', 'band', 'equi']],
    ['area', ['disc', 'log', 'band', 'area']],
    ['soft', ['disc', 'log', 'band', 'soft']],
    ['uhp', ['disc', 'log', 'band', 'uhp']],
  ]) {
    const ui = createViewsUI(withPage({
      stage2: { dataset: {} },
      getModel: () => ({ kind: 'H' }),
      getChartKind: () => now,
      isUnfoldOpen: () => true,
    }));
    const v = ui.viewsNow();
    assert.equal(v.family, 'H_unf');
    assert.equal(v.now, now);
    assert.deepEqual(v.ids, wantIds, `chart=${now}`);
    for (const id of v.ids) assert.ok(v.nameOf(id), `name for ${id}`);
  }
});

test('n-1219-125537: buildUnfoldHyp/mapTilingHyp/tilingLinesHyp stay finite and match chart geometry across H charts', () => {
  resetRadialParams();
  const charts = ['disc', 'log', 'band', 'klein', 'equi', 'area', 'soft', 'uhp'];
  const keys = ['h:2.3.7', 'h:*2.3.7', 'h:2.3.i', 'h:2.3f'];
  const frameIn = (_p, pos, n, k) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 3 * n; i += 3) {
      x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]);
      y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]);
      z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]);
    }
    const cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1), cz = 0.5 * (z0 + z1);
    return { c: [cx, cy, cz], r: Math.max(0.1, k * Math.hypot(x1 - cx, y1 - cy, z1 - cz)) };
  };
  for (const key of keys) {
    const discSc = buildUnfoldHyp(key, { chart: 'disc' });
    mapUnfoldHyp(discSc, 1);
    const closedDiscPos = Float32Array.from(discSc.pos);
    for (const chart of charts) {
      const sc = buildUnfoldHyp(key, { chart });
      assert.ok(sc, `${key}/${chart}`);
      assert.equal(sc.hyp.chart, chart, `${key}/${chart}: scene remembers chart`);
      // Closed 3D surface at t=1 is untouched (for non-klein charts)
      mapUnfoldHyp(sc, 1);
      assert.equal(sc.nonFinite, 0, `${key}/${chart} t=1 nonFinite`);
      assert.ok(finiteArr(sc.pos), `${key}/${chart} t=1 finite`);
      if (chart !== 'klein') {
        let maxDiff = 0;
        for (let i = 0; i < sc.pos.length; i++) maxDiff = Math.max(maxDiff, Math.abs(sc.pos[i] - closedDiscPos[i]));
        assert.ok(maxDiff < 1e-6, `${key}/${chart} t=1 preserves 3D shape (${maxDiff})`);
      }
      // Mid-fold and flat tile
      mapUnfoldHyp(sc, 0.5);
      assert.ok(finiteArr(sc.pos), `${key}/${chart} t=0.5 finite`);
      mapUnfoldHyp(sc, 0);
      assert.ok(finiteArr(sc.pos), `${key}/${chart} t=0 finite`);
      // Pattern tiling & outlines
      const T = tilingOfHyp(sc);
      assert.ok(T.copies.length >= 10, `${key}/${chart}: copies`);
      mapTilingHyp(sc, 1);
      assert.ok(finiteArr(T.pos), `${key}/${chart} tiling finite`);
      if (chart === 'band') {
        for (let i = 1; i < T.pos.length; i += 3) assert.ok(Math.abs(T.pos[i]) <= 1.05, `${key}/band |y|<=1.05`);
      } else if (isRadialChart(chart) && chart !== 'soft') {
        for (let i = 0; i < T.pos.length; i += 3) {
          assert.ok(Math.hypot(T.pos[i], T.pos[i + 1]) <= 1.05, `${key}/${chart} r<=1.05`);
        }
      }
      const lines = tilingLinesHyp(sc, 1, 1, { ink: [0.1, 0.1, 0.1], copy: [0.5, 0.5, 0.5], seams: [[0.8, 0.2, 0.2]] });
      assert.ok(lines.length > 5, `${key}/${chart}: lines`);
      for (const l of lines) assert.ok(finiteArr(l.points), `${key}/${chart}: line finite`);
      if (chart === 'band') {
        // Horizontal band borders at y = +1 and y = -1
        assert.ok(lines[0].points[1] === 1 && lines[1].points[1] === -1, `${key}/band horizontal rim lines`);
      }
      const place = { toWorld: (p) => p, toFold: (p) => p, sc: 1, home: { c: [0, 0, 0], r: 1 } };
      const f = frameOverPatternHyp(sc, place, 1.1, 1, frameIn);
      assert.ok(f && finiteArr(f.c) && f.r > 0, `${key}/${chart}: finite framing (${JSON.stringify(f)})`);
      assert.ok(frameFor(place, sc.pos, sc.n, 1.1).r > 0, `${key}/${chart}: frameFor`);
    }
  }
});

test('n-1219-162710: rotational motion disables straight-line pursuit cancellation in ghost model', () => {
  // At 20 px/frame on a 60 Hz 800 px display, straight-line followShare hides ~55% of ghosting.
  const straightFollow = followShare(20, { hz: 60, spanPx: 800, ppd: 45, rotShare: 0 });
  assert.ok(straightFollow > 0.5, `straight follow=${straightFollow}`);
  assert.equal(followShare(20, { hz: 60, spanPx: 800, ppd: 45, rotShare: 1 }), 0);
  const half = followShare(20, { hz: 60, spanPx: 800, ppd: 45, rotShare: 0.5 });
  assert.ok(Math.abs(half - 0.5 * straightFollow) < 1e-12);
  // Existing rotShare=0 default unchanged
  const defG = exposureGhost({ stepPx: 30, steps: 1, ppd: 45, hz: 60, spanPx: 800, contrast: printEdges('chain') });
  const rotG = exposureGhost({ stepPx: 30, steps: 1, ppd: 45, hz: 60, spanPx: 800, contrast: printEdges('chain'), rotShare: 1 });
  assert.equal(defG.rest, rotG.rest);
  assert.ok(rotG.jnd > defG.jnd, `rotational jnd (${rotG.jnd.toFixed(2)}) > straight-pan jnd (${defG.jnd.toFixed(2)})`);
  assert.ok(rotG.jnd >= GHOST_COUNT_JND && rotG.score >= 0.40, `rotational ghosting counted (${rotG.jnd.toFixed(2)} jnd, score ${rotG.score.toFixed(3)})`);
});

test('famous-shapes: Bolza and Klein include edge lines along every hexagon seam', () => {
  for (const sh of FAMOUS_SHAPES) {
    const m = decode(sh.address);
    const out = subtilingOf(m);
    assert.ok(out.byPar, sh.id);
    for (let y = 0; y < m.st.pants.length; y++) {
      const H = m.geo.hex[y], Ci = m.geo.Ci[y] || I3;
      const entry = out[y];
      const edges = entry.filter((s) => s.look === 'edge');
      const { seams } = partsOf(H);
      for (const [a0, b0] of seams) {
        const a = apply(Ci, a0), b = apply(Ci, b0), mid = unitPt([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        const hit = edges.some((ln) => {
          const lm = unitPt([ln[0][0] + ln[ln.length - 1][0], ln[0][1] + ln[ln.length - 1][1], ln[0][2] + ln[ln.length - 1][2]]);
          return dist(mid, lm) < 0.02 || (dist(a, ln[0]) < 0.02 && dist(b, ln[ln.length - 1]) < 0.02) || (dist(a, ln[ln.length - 1]) < 0.02 && dist(b, ln[0]) < 0.02);
        });
        assert.ok(hit, `${sh.id} hex[${y}] seam covered by look:'edge' line`);
      }
    }
  }
});
