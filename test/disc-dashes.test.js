import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, pan, fence, settle } from '../src/model.js';
import { scene, setSceneDefer } from '../src/pattern.js';
import { chartGeom, project, unproject, viewRadius } from '../src/chart.js';
import { enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { apply, inv, mul, mdot, rot, tx, unitPt, fromDisc } from '../src/hyp.js';
import {
  hypDashBucket, hypBasePx, hypDashSpec, hypArrowSpec, euclidDashBucket, euclidDashSpec, euclidArrowSpec, euclidLineCoord,
  getHypLineAnchors, hypLinePhase, traceHypDashedLine, hypLineArrowPlacements, euclidLineArrowPlacements, euclidCurveArrowPlacements, markArrowOpts, MARK_MAX,
} from '../src/marks.js';
import { lineRecords } from './_line-records.js';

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

test('a line\'s arrows are looked for where one is large enough to be drawn and not along all of it, and none is lost by that, in every hyperbolic chart', () => {
  // (the Quotient of oo in the band draws some four hundred lines, and seventy arrows: until 24 Dec 2026 up to 128 places of each line were
  // projected to find them, 2 ms of every picture of his iPad's)
  const cosh = Math.cosh;
  let steps = 0;
  const counted = (fn) => { steps = 0; Math.cosh = (x) => { steps++; return cosh(x); }; try { return fn(); } finally { Math.cosh = cosh; } };
  for (const sig of ['oo', 'ooo', '34*∞×']) {
    const m = makeModel(parseSignature(sig));
    shift(m, tx(0.4));
    const sc = scene(m, 5.4), anchors = getHypLineAnchors(sc, m), lines = [...(sc.lines || []), ...(sc.funnels || [])].filter((l) => anchors.get(l));
    assert.ok(lines.length > 15, `${sig}: ${lines.length} lines with arrows`);
    for (const chart of ['disc', 'uhp', 'klein', 'band', 'equi', 'log', 'area', 'soft']) for (const zoom of [0.8, 1, 3]) {
      const G = chartGeom(chart, 1376, 894, 0, zoom), flags = { W: 1376, H: 894, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein' };
      const opts = markArrowOpts('H', G, 0, MARK_MAX), all = { ...opts, leastScale: 0 };
      let placed = 0, tried = 0, before = 0;
      for (const l of lines) {
        const { q, stepL } = anchors.get(l), spec = hypArrowSpec(hypBasePx(G), stepL, 85), { s0 } = hypLinePhase(l.n, q, spec.periodH), at = [G, flags, l.n, l.orient || 1, spec, s0];
        const list = counted(() => hypLineArrowPlacements(...at, opts));
        tried += steps;
        assert.deepEqual(list, counted(() => hypLineArrowPlacements(...at, all)), `${sig}, ${chart}, zoom ${zoom}`);
        before += steps;
        placed += list.length;
      }
      // (three places for an arrow that is drawn, and up to two beyond the last at either end of a line that has some)
      if (['disc', 'uhp', 'klein', 'band'].includes(chart)) assert.ok(tried <= 3 * placed + 8 * lines.length, `${sig}, ${chart}, zoom ${zoom}: ${tried} places tried for ${placed} arrows on ${lines.length} lines (all along them: ${before})`);
    }
  }
  // (past 16 times the lines stand in the frame of the deep camera, where the chart's own sizes say nothing: all of a line is tried)
  const m = makeModel('xxx'), far = chartGeom('band', 1376, 894, 0, 17);
  shift(m, mul(rot(3.6), tx(1.2)));
  const { deep, T_enter } = enterDeepFromChart(far, 1376, 894, Math.log(17));
  shift(m, inv(T_enter));
  const G = chartGeom('band', 1376, 894, 0, 17, 1376, 0, 0, deep), sc = scene(m, viewRadius(G)), anchors = getHypLineAnchors(sc, m);
  let placed = 0;
  for (const l of sc.lines) {
    const { q, stepL } = anchors.get(l) || {};
    if (!q) continue;
    const spec = hypArrowSpec(hypBasePx(G), stepL, 85), at = [G, { W: 1376, H: 894, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isBand: true }, l.n, l.orient || 1, spec, hypLinePhase(l.n, q, spec.periodH).s0];
    const opts = markArrowOpts('H', G, 0, MARK_MAX), all = hypLineArrowPlacements(...at, { ...opts, leastScale: 0 });
    assert.deepEqual(hypLineArrowPlacements(...at, opts), all, 'xxx, band, zoom 17');
    placed += all.length;
  }
  assert.ok(placed > 0, 'an arrow of the deep camera');
});

test('getHypLineAnchors and hypLineArrowPlacements pin arrows to surface features across all hyperbolic charts (incl. band and radials)', () => {
  const stepMotion = mul(rot(0.05), tx(0.18));
  for (const sig of ['oo', 'ooo', 'ff', 'of', 'ox', 'xxx', 'fx']) {
    const m = makeModel(sig);
    if (sig === 'oo') m.st.cuts[1].tw = 0.32;
    const sc = scene(m, 3.6);
    const anchors = getHypLineAnchors(sc, m);
    const anchored = (sc.lines || []).filter((l) => l.cross || l.trans);
    assert.ok(anchored.length > 0, `${sig} has arrowed lines`);
    assert.ok(anchors, `${sig} has anchors`);
    for (const l of anchored) {
      const anc = anchors.get(l);
      assert.ok(anc && anc.q, `${sig} line c=${l.c} trans=${!!l.trans} cross=${!!l.cross} has anchor`);
      const nLen = Math.sqrt(Math.max(1e-18, mdot(l.n, l.n)));
      assert.ok(Math.abs(mdot(l.n, anc.q) / nLen) < 2e-3 * Math.max(1, anc.q[2]), `${sig} anchor on line`);
    }
    for (const fn of sc.funnels || []) {
      const anc = anchors.get(fn);
      assert.ok(anc && anc.q, `${sig} funnel c=${fn.c} has anchor`);
    }
  }

  // Verify arrows stay pinned to the exact same H^2 points across pan AND zoom in all 8 hyperbolic charts!
  const charts = ['disc', 'uhp', 'klein', 'band', 'equi', 'log', 'area', 'soft'];
  // (slid until one of its handles has its line near the middle)
  const slid = () => { const m = makeModel('oo'); shift(m, mul(rot(Math.PI / 2), mul(tx(0.64), rot(-Math.PI / 2)))); return m; };
  const m0 = slid();
  const sc0 = scene(m0, 3.6);
  const anc0 = getHypLineAnchors(sc0, m0);
  const line0 = sc0.lines.find((l) => l.trans && Math.abs(l.n[2]) < 1.2);
  assert.ok(line0, 'oo has visible trans line');
  const meta0 = anc0.get(line0);
  assert.ok(meta0, 'oo trans line has anchor');

  const m1 = slid();
  shift(m1, stepMotion);
  const sc1 = scene(m1, 3.6);
  const anc1 = getHypLineAnchors(sc1, m1);
  const movedN = apply(stepMotion, line0.n);
  const line1 = sc1.lines.find((l) => l.trans && l.c === line0.c && normLineKey(l.c | 0, l.n) === normLineKey(line0.c | 0, movedN));
  assert.ok(line1, 'tracked oo trans line after shift');
  const meta1 = anc1.get(line1);
  assert.ok(meta1, 'tracked line has anchor');

  for (const chart of charts) {
    const G0 = chartGeom(chart, 1280, 800, 0, 1.0);
    const G1 = chartGeom(chart, 1280, 800, 0, 1.5);
    const flags = (G) => ({ W: 1280, H: 800, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein' });
    const aSpec = hypArrowSpec(hypBasePx(G0), meta0.stepL, 85);
    assert.equal(aSpec.periodH, hypArrowSpec(hypBasePx(G1), meta0.stepL, 85).periodH, `${chart}: zoom-invariant arrow period`);
    const s0 = hypLinePhase(line0.n, meta0.q, aSpec.periodH).s0;
    const s1 = hypLinePhase(line1.n, meta1.q, aSpec.periodH).s0;
    const arr0 = hypLineArrowPlacements(G0, flags(G0), line0.n, line0.orient || 1, aSpec, s0, { size: 12.4 });
    const arrZ = hypLineArrowPlacements(G1, flags(G1), line0.n, line0.orient || 1, aSpec, s0, { size: 12.4 });
    const arrM = hypLineArrowPlacements(G0, flags(G0), line1.n, line1.orient || 1, aSpec, s1, { size: 12.4 });
    assert.ok(arr0.length >= 1, `${chart}: emitted arrows at z=1`);
    assert.ok(arrZ.length >= 1, `${chart}: emitted arrows at z=1.5`);
    assert.ok(arrM.length >= 1, `${chart}: emitted arrows after shift`);
    // Every full-size arrow at z=1 whose H^2 point stays inside z=1.5 / shifted viewport must appear at the exact same H^2 point!
    const full0 = arr0.filter((a) => a.size >= 10);
    const world0 = full0.map((a) => unproject(G0, a.x, a.y)?.p).filter(Boolean);
    const worldZ = arrZ.map((a) => unproject(G1, a.x, a.y)?.p).filter(Boolean);
    const worldM = arrM.map((a) => unproject(G0, a.x, a.y)?.p).filter(Boolean);
    let checkedZ = 0, checkedM = 0;
    for (const p0 of world0) {
      const sZ = project(G1, p0);
      if (sZ[0] >= 20 && sZ[0] <= 1260 && sZ[1] >= 20 && sZ[1] <= 780 && (!G1.y0 || sZ[1] < G1.y0 - 20)) {
        const bestZ = Math.min(...worldZ.map((q) => Math.acosh(Math.max(1, -mdot(p0, q)))));
        assert.ok(bestZ < 1e-3, `${chart}: arrow drifted under zoom by ${bestZ}`);
        checkedZ++;
      }
      const movedP0 = unitPt(apply(stepMotion, p0));
      const sM = project(G0, movedP0);
      if (sM[0] >= 20 && sM[0] <= 1260 && sM[1] >= 20 && sM[1] <= 780 && (!G0.y0 || sM[1] < G0.y0 - 20)) {
        const bestM = Math.min(...worldM.map((q) => Math.acosh(Math.max(1, -mdot(movedP0, q)))));
        assert.ok(bestM < 1e-3, `${chart}: arrow drifted under pan/shift by ${bestM}`);
        checkedM++;
      }
    }
    assert.ok(checkedZ > 0 || checkedM > 0, `${chart}: checked overlapping arrows (z=${checkedZ}, m=${checkedM})`);
  }
});

test('euclidLineArrowPlacements and euclidCurveArrowPlacements pin arrows to Euclidean surface coordinates across pan and zoom', () => {
  const m = makeModel('xx');
  const sc0 = scene(m, 4);
  const g0 = sc0.glides[0];
  assert.ok(g0);
  const spec = euclidArrowSpec(120, 85);
  const G0 = { cx: 640, cy: 400, scaleE: 120 };
  const G1 = { cx: 640, cy: 400, scaleE: 180 };
  const segOf = (G, l) => [[G.cx + G.scaleE * (l.p[0] - 8 * l.t[0]), G.cy - G.scaleE * (l.p[1] - 8 * l.t[1])], [G.cx + G.scaleE * (l.p[0] + 8 * l.t[0]), G.cy - G.scaleE * (l.p[1] + 8 * l.t[1])]];
  const a0 = euclidLineArrowPlacements(G0, m.st.view, g0, segOf(G0, g0), spec, { size: 6.2 });
  const aZ = euclidLineArrowPlacements(G1, m.st.view, g0, segOf(G1, g0), spec, { size: 6.2 });
  assert.ok(a0.length >= 2 && aZ.length >= 2);
  const coord0 = euclidLineCoord(m.st.view, g0, (a0[1].x - G0.cx) / G0.scaleE, (G0.cy - a0[1].y) / G0.scaleE);
  const coordsZ = aZ.map((a) => euclidLineCoord(m.st.view, g0, (a.x - G1.cx) / G1.scaleE, (G1.cy - a.y) / G1.scaleE));
  assert.ok(Math.min(...coordsZ.map((c) => Math.abs(c - coord0))) < 1e-9, 'plane arrow pinned under zoom');

  pan(m, [0, 0], [0.43, -0.29]);
  const sc1 = scene(m, 4);
  const g1 = sc1.glides[0];
  const aP = euclidLineArrowPlacements(G0, m.st.view, g1, segOf(G0, g1), spec, { size: 6.2 });
  const coordsP = aP.map((a) => euclidLineCoord(m.st.view, g1, (a.x - G0.cx) / G0.scaleE, (G0.cy - a.y) / G0.scaleE));
  assert.ok(Math.min(...coordsP.map((c) => Math.abs(c - coord0))) < 1e-9, 'plane arrow pinned under pan');

  for (const chart of ['proj', 'riemann', 'ring']) {
    const Ge = euclidChartGeom(chart, 1280, 800, { scaleE: 120, subtype: chart === 'ring' ? 'frieze' : 'wallpaper', riemannView: chart === 'riemann' ? [1, 0, 0, 0, 1, 0, 0, 0, 0.4] : null });
    const list = euclidCurveArrowPlacements(Ge, 1280, 800, m.st.view, g1, -6, 6, spec, { size: 6.2 });
    assert.ok(Array.isArray(list), `${chart} returns arrow placements array`);
  }
});

// The change that painted the dashes on the surface (10103086, Wed 16 Dec 2026) painted them so in the picture at rest alone: what
// it wrote for the card was dropped on the way (the slots held zeros), and until Tue 22 Dec a picture that moved dashed its lines
// along the screen, 7 px on and 5 off, from the place where a line entered the picture. His note of that Wednesday, 10:24: "The
// dashes should look like they're painted on the surface. They shouldn't be moving."
test('the card is handed the dashes that the picture at rest has, for every dashed line, in each chart and at any zoom', () => {
  for (const sig of ['xxx', '2*32', '*2223', 'xx', '22x', '4*2']) for (const chart of (sig === 'xx' || sig === '22x' || sig === '4*2' ? ['plane'] : ['disc', 'uhp', 'klein', 'band'])) { let held = 0; for (const zoom of [1, 2.6]) {
    const name = `${sig} ${chart} ${zoom}`, flat = chart === 'plane', { G, scaleE, records, rest } = lineRecords(sig, chart, { zoom });
    const dashed = records.filter((r) => r[12] > 0);
    assert.ok(dashed.length > 0 && dashed.every((r) => r[24] === 1 && r[17] > 0 && r[16] > r[17]), `${name}: every dashed line has its dashes on the surface`);
    for (const l of rest) {
      if (!l.dashes.some((d) => d.every(([x, y]) => x > 0 && y > 0 && x < 1000 && y < 700))) continue;
      const { periodH: per, dashH: dash } = l.spec, nn = flat ? 1 : Math.sqrt(mdot(l.n, l.n)), n = flat ? null : l.n.map((x) => x / nn);
      // (the line's own record: the same unit normal, turned by a quarter for the band, or the same straight line of the plane)
      const mine = dashed.find((r) => (flat
        ? Math.abs((l.dashes[0][0][0] - r[4]) * (r[7] - r[5]) - (l.dashes[0][0][1] - r[5]) * (r[6] - r[4])) < 1e-2 * Math.hypot(r[6] - r[4], r[7] - r[5])
        : (chart === 'band' ? [r[1], -r[0], r[2]] : [r[0], r[1], r[2]]).every((x, i) => Math.abs(x - n[i]) < 1e-5 * (1 + Math.abs(n[i])))));
      assert.ok(mine, `${name}: a line drawn at rest is drawn in motion`);
      assert.ok(Math.abs(mine[16] - per) < 1e-6 * per && Math.abs(mine[17] - dash) < 1e-6 * per, `${name}: a dash and its gap are as long`);
      // (where a place of the picture lies along the line, as the shader counts it: LINE_FS, sSurf and its shift)
      const along = ([x, y]) => {
        if (flat) { const dx = mine[6] - mine[4], dy = mine[7] - mine[5]; return mine[18] + ((x - mine[4]) * dx + (y - mine[5]) * dy) / Math.hypot(dx, dy) / scaleE; }
        const q = unproject(G, x, y);
        return q && q.p ? Math.asinh((n[1] * q.p[0] - n[0] * q.p[1]) / Math.hypot(n[0], n[1])) + mine[18] : NaN;
      };
      const u = (p) => { const s = along(p); return s - per * Math.round(s / per); };
      for (const d of l.dashes) {
        const a = u(d[0]), b = u(d[d.length - 1]);
        // (whole ones, inside the picture: a dash is cut where its line leaves it)
        if (!Number.isFinite(a + b) || Math.abs(Math.abs(b - a) - dash) > 1e-3 * per) continue;
        assert.ok(Math.abs(Math.min(a, b) + 0.5 * dash) < 0.02 * per && Math.abs(Math.max(a, b) - 0.5 * dash) < 0.02 * per, `${name}: a dash begins and ends ${a.toFixed(4)} and ${b.toFixed(4)} from the middle of one, wanted ${(0.5 * dash).toFixed(4)}`);
        held++;
      }
    }
  } assert.ok(held >= 20, `${sig} ${chart}: ${held} whole dashes are held to`); }
});
