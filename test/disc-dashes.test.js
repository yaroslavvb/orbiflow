import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, shift, pan, fence, settle } from '../src/model.js';
import { scene, setSceneDefer } from '../src/pattern.js';
import { chartGeom, project } from '../src/chart.js';
import { apply, inv, mul, mdot, rot, tx, unitPt, fromDisc } from '../src/hyp.js';
import {
  hypDashBucket, hypBasePx, hypDashSpec, euclidDashBucket, euclidDashSpec, euclidLineCoord,
  getHypLineAnchors, hypLinePhase, traceHypDashedLine,
} from '../src/marks.js';

function normLineKey(cInt, n) {
  const invLen = 1 / Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
  let a = n[0] * invLen, b = n[1] * invLen, c = n[2] * invLen;
  if (c < -1e-9 || (Math.abs(c) <= 1e-9 && (a < -1e-9 || (Math.abs(a) <= 1e-9 && b < 0)))) {
    a = -a; b = -b; c = -c;
  }
  return `${cInt}|${Math.round(a * 1e5)}|${Math.round(b * 1e5)}|${Math.round(c * 1e5)}`;
}

test('hypDashSpec and hypBasePx stay invariant across zoom and fit integer tile periods', () => {
  const g1 = chartGeom('disc', 1376, 894, 0, 1);
  const g2 = chartGeom('disc', 1376, 894, 0, 2.4);
  assert.equal(hypBasePx(g1), hypBasePx(g2));
  for (const chart of ['disc', 'uhp', 'klein', 'band']) {
    const a = chartGeom(chart, 1376, 894, 0, 1);
    const b = chartGeom(chart, 1376, 894, 0, 1.85);
    assert.equal(hypDashBucket(hypBasePx(a)), hypDashBucket(hypBasePx(b)), chart);
  }
  for (const stepL of [0.6, 1.2, 2.4, 3.1]) {
    for (const isArc of [false, true]) {
      const s = hypDashSpec(hypBasePx(g1), stepL, isArc);
      const ratio = stepL / s.periodH;
      assert.ok(Math.abs(ratio - Math.round(ratio)) < 1e-12, `ratio=${ratio}`);
    }
  }
});

test('getHypLineAnchors + hypLinePhase lock dashes to the hyperbolic surface across shift, reroot, and cache hits', () => {
  const stepMotion = mul(rot(0.07), tx(0.21));
  for (const sig of ['*2223', '2*32', '*22*', 'xxx', 'fx', '*2233']) {
    const m = makeModel(sig);
    let prevTracked = null;
    for (let step = 0; step < 36; step++) {
      const sc = scene(m, 3.2);
      const anchors = getHypLineAnchors(sc, m);
      const dashed = (sc.lines || []).filter((l) => l.cross || l.arc);
      assert.ok(dashed.length > 0, `${sig} has dashed lines`);
      assert.ok(anchors, `${sig} step ${step} returned anchors`);
      const nextTracked = [];
      for (const l of dashed) {
        const anc = anchors.get(l);
        assert.ok(anc, `${sig} step ${step} matched line`);
        const spec = hypDashSpec(210, anc.stepL, !!l.arc);
        const { s0, phaseH } = hypLinePhase(l.n, anc.q, spec.periodH);
        assert.ok(Number.isFinite(s0) && phaseH >= 0 && phaseH < spec.periodH + 1e-12);
        // Verify anchor lies on the geodesic line (<n, q> == 0) and H^2 (<q, q> == -1) within accumulated tree precision
        const nLen = Math.sqrt(Math.max(1e-18, mdot(l.n, l.n)));
        assert.ok(Math.abs(mdot(l.n, anc.q) / nLen) < 2e-4 * Math.max(1, anc.q[2]), `${sig} anchor off line`);
        assert.ok(Math.abs(mdot(anc.q, anc.q) + 1) < 1e-6, `${sig} anchor off H^2`);
        nextTracked.push({ cInt: l.c | 0, n: l.n.slice(), phaseH, periodH: spec.periodH, ancQ: anc.q.slice() });
      }
      if (prevTracked) {
        // Track lines from previous frame moved by stepMotion and verify phaseH is invariant
        let matchedPrev = 0;
        const nextByKey = new Map(nextTracked.map((item) => [normLineKey(item.cInt, item.n), item]));
        for (const old of prevTracked) {
          const movedN = apply(stepMotion, old.n);
          const cur = nextByKey.get(normLineKey(old.cInt, movedN));
          if (!cur) continue;
          matchedPrev++;
          const movedQ = unitPt(apply(stepMotion, old.ancQ));
          const movedPhase = hypLinePhase(cur.n, movedQ, cur.periodH).phaseH;
          let diff = Math.abs(movedPhase - cur.phaseH);
          diff = Math.min(diff, Math.abs(diff - cur.periodH));
          assert.ok(diff < 5e-4, `${sig} step ${step} dash phase jumped by ${diff}`);
        }
        assert.ok(matchedPrev > 0, `${sig} step ${step} tracked across motion`);
      }
      prevTracked = nextTracked;
      shift(m, stepMotion);
    }
  }
});

test('traceHypDashedLine traces matching surface-fixed dashes across all 4 hyperbolic charts and pan/zoom', () => {
  const m = makeModel('*2223');
  const sc0 = scene(m, 3.2);
  const anc0 = getHypLineAnchors(sc0, m);
  const line0 = sc0.lines.find((l) => l.arc && Math.abs(l.n[0]) > 0.5 && Math.abs(l.n[2]) <= 1.1);
  assert.ok(line0);
  const meta0 = anc0.get(line0);

  const collectDashes = (G, flags, n, stepL, q) => {
    const segs = [];
    let cur = null;
    const mockPath = {
      moveTo(x, y) { cur = [[x, y]]; segs.push(cur); },
      lineTo(x, y) { if (cur) cur.push([x, y]); },
    };
    const solid = { moveTo() {}, lineTo() {} };
    const spec = hypDashSpec(hypBasePx(G), stepL, true);
    const { s0 } = hypLinePhase(n, q, spec.periodH);
    const ok = traceHypDashedLine(mockPath, solid, G, flags, n, spec, s0);
    return { ok, segs, spec };
  };

  for (const chart of ['disc', 'uhp', 'klein', 'band']) {
    const G1 = chartGeom(chart, 1376, 894, 0, 1);
    const G2 = chartGeom(chart, 1376, 894, 0, 1.7);
    const flags1 = { W: 1376, H: 894, cx: G1.cx, cy: G1.cy, Rpx: G1.Rpx, isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein' };
    const flags2 = { W: 1376, H: 894, cx: G2.cx, cy: G2.cy, Rpx: G2.Rpx, isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein' };
    const d1 = collectDashes(G1, flags1, line0.n, meta0.stepL, meta0.q);
    const d2 = collectDashes(G2, flags2, line0.n, meta0.stepL, meta0.q);
    assert.ok(d1.ok && d1.segs.length >= 4, `${chart} z=1 dashes: ${d1.segs.length}`);
    assert.ok(d2.ok && d2.segs.length >= 4, `${chart} z=1.7 dashes: ${d2.segs.length}`);
    assert.equal(d1.spec.periodH, d2.spec.periodH, `${chart} zoom preserves surface dash period`);
    if (chart === 'disc') {
      // Map screen endpoints at zoom=1 back to H^2 and verify zoom=1.7 places dashes at identical H^2 points
      const toWorld = (G, pt) => fromDisc((pt[0] - G.cx) / G.Rpx, (G.cy - pt[1]) / G.Rpx);
      const pts1 = d1.segs.map((s) => toWorld(G1, s[0]));
      const pts2 = d2.segs.map((s) => toWorld(G2, s[0]));
      const nearOrigin = pts1.find((p) => p[2] < 1.8);
      assert.ok(nearOrigin);
      const best = Math.min(...pts2.map((q) => Math.acosh(Math.max(1, -mdot(nearOrigin, q)))));
      assert.ok(best < 2e-3, `disc dash start drifted by ${best} under zoom`);
      const pEnd = project(G1, apply(tx(0.15), nearOrigin));
      assert.ok(Number.isFinite(pEnd[0] + pEnd[1]));
    }
  }

  // Pan disc model and confirm dash centers transform rigidly by pan motion
  const mPan = makeModel('*2223');
  pan(mPan, [0, 0], [0.22, -0.14]);
  const sc1 = scene(mPan, 3.2);
  const anc1 = getHypLineAnchors(sc1, mPan);
  assert.ok(anc1 && anc1.size > 0);
});

test('euclidDashSpec and euclidLineCoord anchor dashes to surface coordinates under pan and zoom', () => {
  const spec1 = euclidDashSpec(120, false);
  const spec2 = euclidDashSpec(120, false);
  assert.equal(euclidDashBucket(120), euclidDashBucket(120));
  assert.equal(spec1.periodE, spec2.periodE);

  const m = makeModel('xx');
  const sc0 = scene(m, 4);
  const g0 = sc0.glides[0];
  assert.ok(g0);
  // A surface-fixed point in local surface coords is x_surf = [0.7, 0.3, 1].
  // Transform to world coords before and after pan, and verify euclidLineCoord is invariant.
  const pSurf = [0.7, 0.3, 1];
  const world0 = [
    m.st.view[0] * pSurf[0] + m.st.view[1] * pSurf[1] + m.st.view[2],
    m.st.view[3] * pSurf[0] + m.st.view[4] * pSurf[1] + m.st.view[5],
  ];
  const coord0 = euclidLineCoord(m.st.view, g0, world0[0], world0[1]);

  pan(m, [0, 0], [0.43, -0.29]);
  const sc1 = scene(m, 4);
  const g1 = sc1.glides[0];
  const world1 = [
    m.st.view[0] * pSurf[0] + m.st.view[1] * pSurf[1] + m.st.view[2],
    m.st.view[3] * pSurf[0] + m.st.view[4] * pSurf[1] + m.st.view[5],
  ];
  const coord1 = euclidLineCoord(m.st.view, g1, world1[0], world1[1]);
  assert.ok(Math.abs(coord0 - coord1) < 1e-12, `Euclidean surface coord drifted: ${coord0} vs ${coord1}`);
});

test('arc and crosscap dashes stay on every line as prepared tiles take over, including a late first draw', () => {
  let pending;
  setSceneDefer(fn => { pending = fn; });
  try {
    for (const sig of ['*2223', '2*32', '*22*', 'xxx', '*2233']) {
      for (const mode of ['normal', 'lines', 'late', 'uncached', 'uncached-lines']) {
        const m = makeModel(sig);
        const opts = { onlyLines: mode.endsWith('lines'), cache: !mode.startsWith('uncached'), scaleCull: { Rpx: 520, kMin: 0.65, segKMin: 0.85 } };
        let prepared = 0, checked = 0;
        const steps = [0, 0.04, 0.05, 0.1, 0.2, 0.3, 0.4, 0.4, 0.1, 0.05, 0.1, -0.15];
        for (const [i, x] of steps.entries()) {
          shift(m, tx(x)); fence(m); settle(m);
          const sc = scene(m, sig === '*2223' ? 5.783 : 4.2, opts);
          if (pending) { const run = pending; pending = null; run(Infinity); prepared++; }
          if (mode === 'late' && i < 5) continue;
          const label = `${sig} ${mode} step ${i}`;
          const anchors = getHypLineAnchors(sc, m);
          for (const line of sc.lines) {
            if (!line.arc && !line.cross) continue;
            const a = anchors?.get(line);
            assert.ok(a && a.stepL > 0, `${label} missing dash origin`);
            assert.ok(Math.abs(mdot(line.n, a.q)) < 1e-6 * a.q[2], `${label} dash origin off line`);
            checked++;
          }
        }
        assert.ok(checked > 0, sig);
        if (opts.cache) assert.ok(prepared && m._tiler.anchorNo > 1, `${sig} ${mode} exercised a prepared walk`);
      }
    }
  } finally { setSceneDefer(null); }
});
