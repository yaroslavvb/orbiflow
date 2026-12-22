import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import {
  makeModel,
  decode,
  parseSignature,
  featuresOf,
  pan,
  shift,
  settle,
  refresh,
  refreshView,
  cuspDepth,
  funnelDepth,
  CUSP_DEPTH_MAX,
  CUSP_DEPTH_MAX_UHP,
  FUNNEL_DEPTH_MAX,
  placed,
} from '../src/model.js';
import { I3, ORIGIN, apply, mul, inv, tx, side, dist, tidy, frameAt } from '../src/hyp.js';
import { createPlayController } from '../src/play-controller.js';
import { findLocalPatternLine, lockModelToLine, findGeodesicPeriod } from '../src/play-line.js';
import { scene } from '../src/pattern.js';
import { WEAVE } from '../src/page-scene.js';
import { looseWeave } from '../src/page-weave.js';
import { FAMOUS } from '../src/famous-data.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { describeIso } from '../src/tc-group.js';

const makeWeaveOpts = () => WEAVE;

function makeHyperRig(modelOrSig, { chartKind = 'disc' } = {}) {
  let m = typeof modelOrSig === 'string' ? makeModel(parseSignature(modelOrSig)) : modelOrSig;
  let gone = I3.slice();
  const feats = featuresOf(m);
  const orderAt = (f) => {
    const x = feats[f];
    if (x && (x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order)) return x.order;
    const q = m.kind === 'H' && !m.st.mirrorDouble ? (m.st.corners || [])[f - feats.length] : NaN;
    return Number.isFinite(q) ? q : 0;
  };
  const settleAll = () => {
    if (m.kind !== 'H' || m.st.elementary) return;
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (!(c[2] < Math.cosh(2.2))) settle(m);
  };
  const moveStep = (step) => {
    const S = step && step.S;
    if (!S || !S.every(Number.isFinite)) return false;
    const wasView = m.st.view.slice();
    const wasRoot = m.st.root;
    const wasGone = gone.slice();
    const wasDepth = cuspDepth(m);
    const wasFDepth = funnelDepth(m);
    const wasCam = m.geo?.cam?.slice() || null;
    const wasCamPrev = m.geo?.camPrev?.slice() || null;
    const wasCamEpoch = m.geo?.camEpoch || 0;
    const back = () => {
      m.st.view = wasView;
      m.st.root = wasRoot;
      gone = wasGone;
      refreshView(m);
      if (m.geo) {
        m.geo.cam = wasCam;
        m.geo.camPrev = wasCamPrev;
        m.geo.camEpoch = wasCamEpoch;
        m.geo._expectedView = wasView.slice();
        m.geo._expectedRoot = wasRoot;
      }
    };
    shift(m, S);
    gone = tidy(mul(S, gone));
    if (m.kind === 'H' && !m.st.elementary) {
      const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (!(c[2] < Math.cosh(2.2))) settle(m);
    }
    if (!m.st.view.every(Number.isFinite) || !placed(m)) { back(); return false; }
    const cap = step.allowExcursion || chartKind === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
    const fcap = step.allowExcursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
    if (cuspDepth(m) > Math.max(cap, wasDepth) + 1e-9 || funnelDepth(m) > Math.max(fcap, wasFDepth) + 1e-9) {
      back();
      return false;
    }
    ctrl.ride(S);
    return true;
  };
  const ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => chartKind, getGone: () => gone }),
    getSphereChart: () => 'globe',
    activeEuclidChart: () => 'plane',
    getWeave: () => null,
    getWeaveOpts: makeWeaveOpts,
    isFluidy: () => false,
    isRosette: () => false,
    isFrieze: () => false,
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false, swipeInfo: () => null }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = I3.slice(); },
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt,
    playable: () => null,
    moveStep,
    movePattern: () => {},
    turnPattern: () => {},
    fenceFlat: () => false,
    settleAll,
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => looseWeave(m),
  });
  return { get m() { return m; }, ctrl };
}

function stepFrames(ctrl, n, dt = 1000 / 60, onSample = null) {
  let t = 0;
  for (let i = 1; i <= n; i++) {
    t += dt;
    assert.equal(ctrl.stepPlay(t, dt), true, `stepPlay failed at frame ${i}`);
    if (onSample && i % 600 === 0) onSample(i);
  }
}

test('n-1217-120755-1: *642 dir=mirror.0 stays centered on Mirror A over 60 seconds (>100 hyperbolic units)', () => {
  const hash = '#k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.5707963268_1.2909961846_0&rate=4&dir=mirror.0&play=1&paused=1';
  const m = decode(hash);
  assert.ok(m, 'decoded *642 URL model');
  const rig = makeHyperRig(m);
  assert.equal(rig.ctrl.setPath({ rate: 4, dir: 'mirror.0' }, true), true);
  assert.equal(rig.ctrl.goOn(true), true);
  const s0 = rig.ctrl.playSummary();
  assert.ok(Math.abs(s0.len - Math.acosh(5)) < 1e-12, `Mirror A period matches acosh(5): ${s0.len}`);

  const F0 = s0.F.slice();
  const F0i = inv(F0);
  let maxSideDist = 0;
  let maxLineErr = 0;
  stepFrames(rig.ctrl, 3600, 1000 / 60, (f) => {
    const hit = findLocalPatternLine(rig.m, F0, F0i, 'mirror', 1e-3);
    assert.ok(hit, `Mirror A line visible near origin at frame ${f}`);
    const sd = Math.abs(side(ORIGIN, hit.n));
    maxSideDist = Math.max(maxSideDist, sd);
    maxLineErr = Math.max(maxLineErr, hit.err);
    assert.ok(sd < 1e-12, `Mirror A distance at frame ${f} (${sd}) < 1e-12`);
    assert.ok(hit.err < 1e-12, `Mirror A normal error at frame ${f} (${hit.err}) < 1e-12`);
  });
  const s1 = rig.ctrl.playSummary();
  assert.ok(s1.laps >= 39, `completed >= 39 laps in 60s (got ${s1.laps})`);
  assert.ok(s1.lap !== null, 'lap tracker stayed alive');
  assert.ok(maxSideDist < 1e-12 && maxLineErr < 1e-12);
  rig.ctrl.stopPlay();
});

test('lockModelToLine alone holds Mirror A to <1e-12 over 10,000 frames (300 hyperbolic units) without relap', () => {
  const hash = '#k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.5707963268_1.2909961846_0&rate=4&dir=mirror.0&play=1&paused=1';
  const m = decode(hash);
  const F = frameAt(ORIGIN, [0, 1, 0]);
  const Fi = inv(F);
  const S = mul(F, mul(tx(0.03), Fi));
  for (let f = 1; f <= 10000; f++) {
    shift(m, S);
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (!(c[2] < Math.cosh(2.2))) {
      settle(m);
      assert.equal(lockModelToLine(m, F, Fi, 'mirror'), true, `lock at frame ${f}`);
    }
    if (f % 1000 === 0) {
      const hit = findLocalPatternLine(m, F, Fi, 'mirror', 1e-3);
      assert.ok(hit && hit.err < 1e-12 && Math.abs(side(ORIGIN, hit.n)) < 1e-12, `frame ${f}: err=${hit?.err}`);
    }
  }
});

test('Principle 0 & 1 sweep: every compact mirror across all hyperbolic FAMOUS orbifolds stays locked for 2400 frames', () => {
  let checkedMirrors = 0;
  for (const entry of FAMOUS.entries) {
    let m0;
    try { m0 = makeModel(parseSignature(entry.sig)); } catch { continue; }
    if (m0.kind !== 'H' || m0.st.elementary) continue;
    const hasMir = (m0.st.B || 0) > (m0.st.F || 0) || !!m0.st.mirrorDouble;
    if (!hasMir) continue;
    const base = baseFluidDomain(m0);
    const grp = base ? tcGroup(base) : null;
    const stdMir = grp ? grp.std.filter((g) => g.what.type === 'mirror') : [];
    if (!stdMir.length) continue;

    for (let i = 0; i < stdMir.length; i++) {
      const m = makeModel(parseSignature(entry.sig));
      const P = picToDomMatrix(m, base);
      if (!P) continue;
      const w = describeIso('H', tidy(mul(inv(P.M), mul(stdMir[i].M, P.M))));
      if (!w || w.type !== 'mirror') continue;
      const rig = makeHyperRig(m);
      const wayId = stdMir.length === 1 ? 'mirror' : `mirror.${i}`;
      assert.equal(rig.ctrl.setPath({ rate: 4, dir: wayId }, true), true);
      assert.equal(rig.ctrl.goOn(true), true);
      const s0 = rig.ctrl.playSummary();
      if (!(s0.len > 0)) {
        // Open/cusp/funnel mirrors have no closed period; still verify no throw when inspected.
        rig.ctrl.stopPlay();
        continue;
      }
      checkedMirrors++;
      const F0 = s0.F.slice();
      const F0i = inv(F0);
      stepFrames(rig.ctrl, 2400);
      const hit = findLocalPatternLine(rig.m, F0, F0i, 'mirror', 1e-2);
      assert.ok(hit && hit.err < 1e-9, `${entry.sig} ${wayId}: mirror drift err=${hit?.err}`);
      const s1 = rig.ctrl.playSummary();
      assert.ok(s1.laps >= 1, `${entry.sig} ${wayId}: completed laps (${s1.laps})`);
      rig.ctrl.stopPlay();
    }
  }
  assert.ok(checkedMirrors >= 60, `swept >= 60 compact mirrors across FAMOUS (got ${checkedMirrors})`);
});

test('Edge cases: stretched *3333, off-center *642, reversed rate, dir=90, *238c coloring, and open mirrors', () => {
  // 1. Stretched *3333 (cut=7, period ~9.93)
  {
    const m = makeModel('*3333');
    for (const id of Object.keys(m.st.cuts)) m.st.cuts[id].len = 7;
    refresh(m);
    const rig = makeHyperRig(m);
    rig.ctrl.setPath({ rate: 4, dir: 'mirror.0' }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.ok(s0.len > 8, `stretched *3333 mirror period (${s0.len}) > 8`);
    stepFrames(rig.ctrl, 3600);
    const hit = findLocalPatternLine(rig.m, s0.F, inv(s0.F), 'mirror', 1e-2);
    assert.ok(hit && hit.err < 1e-10, `stretched *3333 mirror err=${hit?.err}`);
    assert.ok(rig.ctrl.playSummary().laps >= 8);
    rig.ctrl.stopPlay();
  }

  // 2. Off-center *642 (0.18 away from Mirror A) stays at exact constant distance 0.18
  {
    const m = decode('#k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.5707963268_1.2909961846_0');
    shift(m, tx(0.18));
    settle(m);
    const rig = makeHyperRig(m);
    rig.ctrl.setPath({ rate: 4, dir: 'mirror.0' }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    const hit0 = findLocalPatternLine(rig.m, s0.F, inv(s0.F), 'mirror', 1e-3);
    const d0 = Math.abs(side(ORIGIN, hit0.n));
    assert.ok(Math.abs(d0 - 0.18) < 1e-9, `initial off-center distance=${d0}`);
    stepFrames(rig.ctrl, 3600);
    const hit1 = findLocalPatternLine(rig.m, s0.F, inv(s0.F), 'mirror', 1e-3);
    assert.ok(hit1 && hit1.err < 1e-11);
    assert.ok(Math.abs(Math.abs(side(ORIGIN, hit1.n)) - d0) < 1e-11, 'off-center distance preserved');
    rig.ctrl.stopPlay();
  }

  // 3. Reversed rate = -4 on *642 dir=mirror.0
  {
    const m = decode('#k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.5707963268_1.2909961846_0');
    const rig = makeHyperRig(m);
    rig.ctrl.setPath({ rate: -4, dir: 'mirror.0' }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.ok(Math.abs(s0.len - Math.acosh(5)) < 1e-12);
    stepFrames(rig.ctrl, 3600);
    const hit = findLocalPatternLine(rig.m, s0.F, inv(s0.F), 'mirror', 1e-3);
    assert.ok(hit && hit.err < 1e-12 && Math.abs(side(ORIGIN, hit.n)) < 1e-12);
    rig.ctrl.stopPlay();
  }

  // 4. Canonical dial angle dir=90 on *642 URL snaps to Mirror A
  {
    const m = decode('#k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.5707963268_1.2909961846_0');
    const rig = makeHyperRig(m);
    rig.ctrl.setPath({ rate: 4, dir: 90 }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.ok(Math.abs(s0.len - Math.acosh(5)) < 1e-12, `dir=90 snapped to Mirror A period (${s0.len})`);
    stepFrames(rig.ctrl, 3600);
    const hit = findLocalPatternLine(rig.m, s0.F, inv(s0.F), 'mirror', 1e-3);
    assert.ok(hit && hit.err < 1e-12 && Math.abs(side(ORIGIN, hit.n)) < 1e-12);
    rig.ctrl.stopPlay();
  }

  // 5. *238c 3-coloring preserves valid colorPerm and stays locked
  {
    const rig = makeHyperRig('*238c');
    rig.ctrl.setPath({ rate: 4, dir: 'mirror.0' }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    stepFrames(rig.ctrl, 3600);
    const hit = findLocalPatternLine(rig.m, s0.F, inv(s0.F), 'mirror', 1e-3);
    assert.ok(hit && hit.err < 1e-10);
    assert.deepEqual([...rig.m.st.colorPerm].sort(), [0, 1, 2]);
    rig.ctrl.stopPlay();
  }

  // 6. Cusped / half-funnel open mirrors return period 0 cleanly without throwing
  for (const [sig, dir] of [['*23i', 'mirror.0'], ['22*i', 'mirror'], ['*|*|*', 'mirror.0']]) {
    const rig = makeHyperRig(sig);
    rig.ctrl.setPath({ rate: 4, dir }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.equal(s0.len, 0, `${sig} ${dir}: open/cusped returns 0 period cleanly`);
    rig.ctrl.stopPlay();
  }
});

test('Other hyperbolic Play paths (cut, handle, glide, horo, orbit) and hand-drag keep stability over 3600 frames', () => {
  // cut, handle, glide
  for (const [sig, dir] of [['3333', 'cut'], ['*2223', 'cut'], ['oo', 'handle.0'], ['xxx', 'glide']]) {
    const rig = makeHyperRig(sig);
    rig.ctrl.setPath({ rate: 4, dir }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.ok(s0.len > 0, `${sig} ${dir} has period`);
    stepFrames(rig.ctrl, 3600);
    const s1 = rig.ctrl.playSummary();
    assert.ok(s1.laps >= 10 && s1.lap !== null, `${sig} ${dir}: laps=${s1.laps}`);
    rig.ctrl.stopPlay();
  }

  // horo on 23∞: cusp depth stays constant and relap advances
  {
    const rig = makeHyperRig('23i');
    rig.ctrl.setPath({ rate: 4, dir: 'horo' }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const d0 = cuspDepth(rig.m);
    stepFrames(rig.ctrl, 3600);
    const d1 = cuspDepth(rig.m);
    const s1 = rig.ctrl.playSummary();
    assert.ok(Math.abs(d1 - d0) < 1e-10, `horo depth preserved (${d0} -> ${d1})`);
    assert.ok(s1.laps >= 39, `horo completed laps (${s1.laps})`);
    rig.ctrl.stopPlay();
  }

  // orbit on *642: cone point stays fixed at initial position
  {
    const rig = makeHyperRig('*642');
    rig.ctrl.setPath({ rate: 4, dir: 'orbit.6' }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    const p0 = s0.p.slice();
    stepFrames(rig.ctrl, 3600);
    const sc = scene(rig.m, 4, { cache: false });
    let minD = Infinity;
    for (const c of sc.corners || []) minD = Math.min(minD, dist(c.p, p0));
    assert.ok(minD < 1e-11, `orbit cone point drift (${minD}) < 1e-11`);
    rig.ctrl.stopPlay();
  }

  // Hand drag during *642 dir=mirror.0 Play keeps Mirror A after release
  {
    const m = decode('#k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.5707963268_1.2909961846_0');
    const rig = makeHyperRig(m);
    rig.ctrl.setPath({ rate: 4, dir: 'mirror.0' }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    stepFrames(rig.ctrl, 600);
    rig.ctrl.handOnPlay();
    const dragS = tx(0.12);
    shift(rig.m, dragS);
    rig.ctrl.ride(dragS);
    stepFrames(rig.ctrl, 2400);
    const s1 = rig.ctrl.playSummary();
    const hit = findLocalPatternLine(rig.m, s1.F, inv(s1.F), 'mirror', 1e-3);
    assert.ok(hit && hit.err < 1e-11, `post-drag Mirror A stays locked (err=${hit?.err})`);
    rig.ctrl.stopPlay();
  }
});
