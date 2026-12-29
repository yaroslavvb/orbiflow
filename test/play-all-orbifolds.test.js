import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import { FAMOUS } from '../src/famous-data.js';
import { PLAY_CACHE } from '../src/play-cache-data.js';
import { parseSignature } from '../src/signature.js';
import { makeModel, encode, shift, settle, cuspDepth, CUSP_DEPTH_MAX, funnelDepth, FUNNEL_DEPTH_MAX } from '../src/model.js';
import { createPlayController } from '../src/play-controller.js';
import { defaultUhpAngle } from '../src/chart.js';
import { weave } from '../src/weave.js';
import { ORIGIN, apply, mul, inv, tx } from '../src/hyp.js';
import { computeGoLineFor, viewSignature } from '../tools/build-play-cache.mjs';
import { BY_LINK } from '../tools/jets-list.mjs';

function makeDeps(modelRef, { chartKind = 'disc', sphereChart = 'globe', uhpAngle = 0 } = {}) {
  return {
    ...playState(() => modelRef.m, {
      getChartKind: () => modelRef.chartKind || chartKind,
      getUhpAngle: () => (modelRef.uhpAngle !== undefined ? modelRef.uhpAngle : uhpAngle),
    }),
    getSphereChart: () => modelRef.sphereChart || sphereChart,
    activeEuclidChart: () => 'plane',
    getWeave: () => ({ W: null, at: '' }),
    getWeaveOpts: () => ({ W0: 0.055 }),
    isFluidy: () => false,
    isRosette: (mod) => !!(mod && mod.kind === 'E' && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.kind === 'E' && mod.st && mod.st.frieze),
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({ stop: () => {}, moving: () => false, hasHand: () => false }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB: () => {} }),
    resetGone: () => {},
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt: (f) => {
      const o = modelRef.m?.st?.orders?.[f];
      return o && typeof o.n === 'number' ? o.n : (Number.isFinite(o) ? o : 0);
    },
    playable: () => null,
    moveStep: () => {},
    movePattern: () => {},
    turnPattern: () => {},
    fenceFlat: () => {},
    settleAll: () => settle(modelRef.m),
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => weave(modelRef.m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 }),
  };
}

test('PLAY_CACHE covers all 122 famous orbifolds and what a link alone opens, matches live goLine() within 1e-7, and is handed out with no search', () => {
  assert.ok(Object.keys(PLAY_CACHE).length >= 120, 'PLAY_CACHE must cover all geometric famous orbifolds');

  for (const sig of [...FAMOUS.entries.map((entry) => entry.ascii || entry.id || entry.sig), ...BY_LINK]) {
    const parsed = parseSignature(sig);
    if (!parsed || !parsed.orders) continue;
    const m = makeModel(parsed);
    if (!m || m.kind === 'B') continue;

    const key = encode(m);
    const cachedEntry = PLAY_CACHE[key];
    assert.ok(cachedEntry, `${sig} (${key}) missing from PLAY_CACHE`);
    assert.equal(cachedEntry.v, viewSignature(m), `${sig}: view signature mismatch`);

    const charts = m.kind === 'H' ? ['disc', 'uhp'] : m.kind === 'S' ? ['globe', 'peirce'] : ['plane'];
    for (const ch of charts) {
      const ang = m.kind === 'H' ? defaultUhpAngle(m) : 0;
      const ref = { m, chartKind: ch, sphereChart: ch, uhpAngle: ang };
      const deps = makeDeps(ref);
      let searched = 0;
      for (const name of ['getWeave', 'looseWeave']) { const ask = deps[name]; deps[name] = (...a) => { searched++; return ask(...a); }; }
      const got = createPlayController(deps).goLine();
      // (from the list, and not looked for anew: the geodesics are not asked for, and the numbers are the list's own, which are
      //  rounded. Until 22 Dec 2026 a limit of 5 ms by the wall clock stood here, and a busy machine broke it. Peirce's square has a line of its own)
      assert.equal(searched, 0, `${sig} (${ch}) asks for no geodesics`);
      assert.ok(got && got.len > 0, `${sig} (${ch}) expected valid Play line`);
      const listed = m.kind === 'H' ? cachedEntry[ch] : m.kind === 'S' ? cachedEntry.globe : cachedEntry.plane;
      if (ch !== 'peirce') assert.equal(got.len, listed.len, `${sig} (${ch}) is the list's own`);

      const fresh = computeGoLineFor(makeModel(parsed), ch, ang);
      assert.ok(fresh && fresh.len > 0, `${sig} (${ch}) uncached baseline valid`);
      assert.ok(Math.abs(got.len - fresh.len) < 1e-7, `${sig} (${ch}) len mismatch`);

      if (got.F && fresh.F) {
        for (let i = 0; i < 9; i++) {
          assert.ok(Math.abs(got.F[i] - fresh.F[i]) < 1e-7, `${sig} (${ch}) F[${i}] mismatch`);
        }
      }
      if (got.axis && fresh.axis) {
        for (let i = 0; i < 3; i++) {
          assert.ok(Math.abs(got.axis[i] - fresh.axis[i]) < 1e-7, `${sig} (${ch}) axis[${i}] mismatch`);
        }
      }
      if (got.t && fresh.t) {
        assert.ok(Math.abs(got.t[0] - fresh.t[0]) < 1e-7 && Math.abs(got.t[1] - fresh.t[1]) < 1e-7, `${sig} (${ch}) t mismatch`);
      }
    }
  }
});

// Space belongs to the pattern on every surface with Play. It stops plane Play
// first and then toggles pause/resume on animated prints independently of Play.
test('Space stops Play first, then toggles pause/resume on animated prints independently of Play', () => {
  const kinds = new Set();
  for (const entry of FAMOUS.entries) {
    const m = makeModel(parseSignature(entry.ascii || entry.id || entry.sig));
    if (m.kind === 'B') continue;
    kinds.add(m.kind);
    const events = [], holds = [];
    let animated = false;
    const ctrl = createPlayController({
      ...makeDeps({ m }),
      isAnimatedPrint: () => animated,
      onPrintPause: on => holds.push(on),
      getSkipLog: () => ({ recordEvent: (op, e) => events.push([op, e.to]) }),
    });
    assert.ok(ctrl.goOn(true), entry.sig);
    ctrl.pausePattern();
    assert.equal(ctrl.getPlay(), null, entry.sig);
    ctrl.pausePattern();
    assert.equal(ctrl.isPrintPaused(), false, entry.sig);
    animated = true;
    ctrl.goOn(true);
    ctrl.pausePattern();
    assert.equal(ctrl.getPlay(), null, entry.sig);
    assert.equal(ctrl.isPrintPaused(), false, entry.sig);
    ctrl.pausePattern();
    assert.equal(ctrl.isPrintPaused(), true, entry.sig);
    // Starting/stopping plane Play preserves printPaused; separate toggle or Space resumes it.
    ctrl.goOn(true);
    assert.equal(ctrl.isPrintPaused(), true, entry.sig);
    ctrl.goOn(false);
    assert.equal(ctrl.isPrintPaused(), true, entry.sig);
    ctrl.pausePattern();
    assert.equal(ctrl.isPrintPaused(), false, entry.sig);
    assert.equal(ctrl.getPlay(), null, entry.sig);
    assert.deepEqual(holds, [true, false], entry.sig);
    assert.deepEqual(events, [['play', 'on'], ['play', 'off'], ['play', 'on'], ['play', 'off'],
      ['print-pause', 'on'], ['play', 'on'], ['play', 'off'], ['print-pause', 'off']], entry.sig);
  }
  assert.deepEqual(kinds, new Set(['E', 'S', 'H']));
});

test('Play stays unstuck and within cusp/funnel bounds across all hyperbolic famous orbifolds', () => {
  for (const entry of FAMOUS.entries) {
    const sig = entry.ascii || entry.id || entry.sig;
    const parsed = parseSignature(sig);
    if (!parsed || !parsed.orders) continue;
    const m0 = makeModel(parsed);
    if (!m0 || m0.kind !== 'H') continue;

    for (const ch of ['disc', 'uhp']) {
      const m = makeModel(parsed);
      const ang = defaultUhpAngle(m);
      const line = computeGoLineFor(makeModel(parsed), ch, ang);
      assert.ok(line && line.F && line.len > 0, `${sig} (${ch}) missing Play line`);
      const Fi = inv(line.F);
      const step = 0.03;
      const nSteps = Math.min(80, Math.ceil(line.len / step));
      for (let i = 0; i < nSteps; i++) {
        shift(m, mul(line.F, mul(tx(step), Fi)));
        if (!m.st.elementary) {
          const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
          if (!(c[2] < Math.cosh(2.2))) settle(m);
        }
        assert.ok(m.st.view.every(Number.isFinite), `${sig} (${ch}) view non-finite`);
        assert.ok(cuspDepth(m) <= CUSP_DEPTH_MAX - 0.01, `${sig} (${ch}) hit cusp depth limit`);
        assert.ok(funnelDepth(m) <= FUNNEL_DEPTH_MAX - 0.01, `${sig} (${ch}) hit funnel depth limit`);
      }
    }
  }
});

test('prewarmPlay warms panned hyperbolic states so subsequent goLine() hits in-memory cache', () => {
  const parsed = parseSignature('237');
  const m = makeModel(parsed);
  // Pan away from the initial origin state so PLAY_CACHE does not match vSig
  shift(m, tx(0.18));
  const ref = { m, chartKind: 'uhp', sphereChart: 'globe', uhpAngle: defaultUhpAngle(m) };
  const ctrl = createPlayController(makeDeps(ref));

  assert.equal(ctrl.hasWarmLine(), false, 'panned state starts uncached');
  assert.equal(ctrl.prewarmPlay(), true, 'prewarmPlay computes & caches panned line');
  assert.equal(ctrl.hasWarmLine(), true, 'panned state is now cached');

  const t0 = performance.now();
  const got = ctrl.goLine();
  const dt = performance.now() - t0;
  assert.ok(got && got.F && got.len > 0);
  assert.ok(dt < 1, `prewarmed panned goLine() expected < 1 ms, got ${dt.toFixed(2)} ms`);
});
