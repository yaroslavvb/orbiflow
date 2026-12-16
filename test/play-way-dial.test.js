import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import { makeModel, parseSignature, featuresOf, shift, pan, settle, refreshView, cuspDepth, CUSP_DEPTH_MAX, CUSP_DEPTH_MAX_UHP, funnelDepth, FUNNEL_DEPTH_MAX, placed, encode } from '../src/model.js';
import { I3, ORIGIN, apply, mul, inv, tidy, turnAbout } from '../src/hyp.js';
import { chartGeom } from '../src/chart.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { stepSphere, panPeirce } from '../src/sphere.js';
import { euclidSubtype, euclidChartGeom, defaultRiemannView, stepRiemannView, spinRiemannView, RING_KAPPA } from '../src/euclid-chart.js';
import { createPlayController } from '../src/play-controller.js';
import { installPathPop } from '../src/page-ui-input.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { PATH } from '../src/play-path.js';

const WEAVE = { W0: 0.055, CUT: 2.2, FADE0: 2.1, simple: true };

function makeRig(sig, { chartKind = 'disc', sphereChart = 'globe', euclidChart = 'plane', W = 1280, H = 860 } = {}) {
  const m = makeModel(parseSignature(sig));
  const sub = euclidSubtype(m) || 'wallpaper';
  let ck = chartKind;
  let sc = sphereChart;
  let ec = euclidChart;
  let gone = I3.slice();
  let riemannView = defaultRiemannView(sub);
  let ringX = 0;

  const feats = featuresOf(m);
  const orderAt = (f) => {
    const x = feats[f];
    if (x && (x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order)) return x.order;
    const q = m.kind === 'H' && !m.st.mirrorDouble ? (m.st.corners || [])[f - feats.length] : NaN;
    return Number.isFinite(q) ? q : 0;
  };

  const paintView = () => {
    if (m.kind === 'H') {
      const G = chartGeom(ck, W, H, 0, 1);
      return { kind: 'H', chart: ck, W, H, zoom: 1, originScale: G.originScale, geom: G, sphereGeom: null, euclidGeom: null };
    }
    if (m.kind === 'S') {
      const Gs = sphereChartGeom(sc, W, H, m.st.peircePan, 1);
      return { kind: 'S', chart: sc, W, H, zoom: 1, originScale: Gs.originScale, geom: null, sphereGeom: Gs, euclidGeom: null };
    }
    const Ge = euclidChartGeom(ec, W, H, { subtype: sub, zoom: 1, riemannView });
    return { kind: 'E', chart: ec, W, H, zoom: 1, originScale: Ge.originScale, scaleE: Ge.scaleE, Rpx: Ge.Rpx, geom: null, sphereGeom: null, euclidGeom: Ge };
  };

  const settleAll = () => {
    if (m.kind !== 'H' || m.st.elementary) return;
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (!(c[2] < Math.cosh(2.2))) settle(m);
  };

  const moveStep = (step) => {
    const S = step && step.S;
    if (!S || !S.every(Number.isFinite)) return false;
    const wasView = m.st.view.slice(), wasRoot = m.st.root, wasGone = gone.slice(), wasDepth = cuspDepth(m), wasFDepth = funnelDepth(m);
    const wasCam = m.geo?.cam?.slice() || null, wasCamPrev = m.geo?.camPrev?.slice() || null, wasCamEpoch = m.geo?.camEpoch || 0;
    const back = () => {
      m.st.view = wasView; m.st.root = wasRoot; gone = wasGone; refreshView(m);
      if (m.geo) { m.geo.cam = wasCam; m.geo.camPrev = wasCamPrev; m.geo.camEpoch = wasCamEpoch; m.geo._expectedView = wasView.slice(); m.geo._expectedRoot = wasRoot; }
    };
    shift(m, S);
    gone = tidy(mul(S, gone));
    if (m.kind === 'H' && !m.st.elementary) {
      const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (!(c[2] < Math.cosh(2.2))) settle(m);
    }
    if (!m.st.view.every(Number.isFinite) || !placed(m)) { back(); return false; }
    const cap = step.allowExcursion || ck === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
    const fcap = step.allowExcursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
    if (cuspDepth(m) > Math.max(cap, wasDepth) + 1e-9 || funnelDepth(m) > Math.max(fcap, wasFDepth) + 1e-9) { back(); return false; }
    ctrl.ride(S);
    return true;
  };

  const ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => ck, getGone: () => gone }),
    getSphereChart: () => sc,
    activeEuclidChart: () => ec,
    getWeave: () => null,
    getWeaveOpts: () => WEAVE,
    isFluidy: () => false,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({
      stop() {},
      hasHand: () => false,
      moving: () => false,
      swipeInfo: () => null,
      euclidGeom: () => (m.kind === 'E' ? paintView().euclidGeom : null),
      paintView,
    }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = I3.slice(); },
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt,
    playable: () => null,
    moveStep,
    movePattern: (from, to) => {
      if (m.kind === 'S') {
        if (sc === 'peirce') panPeirce(m.st, to[0] - from[0], to[1] - from[1]);
        else pan(m, from, to);
      } else if (m.kind === 'E') {
        if (ec === 'riemann') riemannView = stepRiemannView(riemannView, from, to);
        else if (ec === 'ring') {
          const dTh = Math.atan2(Math.sin(to[0] - from[0]), Math.cos(to[0] - from[0]));
          const dWx = RING_KAPPA * dTh;
          ringX += dWx;
          pan(m, [0, 0], [dWx, 0]);
        } else {
          const frieze = !!(m.st && m.st.frieze);
          pan(m, from, frieze ? [to[0], from[1]] : to);
          if (frieze) m.st.view[5] = 0;
        }
      }
    },
    turnPattern: (p, a, free = false, own = false, rotation = null) => {
      if (m.kind === 'S') stepSphere(m.st, p[0] * a, p[1] * a, p[2] * a, rotation);
      else if (m.kind === 'E') {
        if (ec === 'riemann' && !free) riemannView = spinRiemannView(riemannView, a);
        else if (ec === 'ring' && !free) ringX -= RING_KAPPA * a;
        else {
          const c = rotation ? rotation[0] : Math.cos(a), s = rotation ? rotation[1] : Math.sin(a);
          const px = p[0], py = p[1], tx0 = px - c * px + s * py, ty0 = py - s * px - c * py;
          const R = [c, -s, tx0, s, c, ty0, 0, 0, 1];
          const V = m.st.view;
          m.st.view = [
            R[0] * V[0] + R[1] * V[3] + R[2] * V[6], R[0] * V[1] + R[1] * V[4] + R[2] * V[7], R[0] * V[2] + R[1] * V[5] + R[2] * V[8],
            R[3] * V[0] + R[4] * V[3] + R[5] * V[6], R[3] * V[1] + R[4] * V[4] + R[5] * V[7], R[3] * V[2] + R[4] * V[5] + R[5] * V[8],
            0, 0, 1,
          ];
        }
      }
    },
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
    looseWeave: () => ({ classes: [], lmin: 0 }),
  });

  return {
    m,
    ctrl,
    getGone: () => gone.slice(),
    getRiemann: () => riemannView.slice(),
    getRingX: () => ringX,
    setChart: (c) => { ck = c; sc = c; ec = c; },
  };
}

test('n-1206-184125 / n-1214-153525: *2233 in disc, klein, and uhp plays straight down (dir=270) continuously without stalling', () => {
  for (const ch of ['disc', 'klein', 'uhp']) {
    const rig = makeRig('*2233', { chartKind: ch });
    const ticks = rig.ctrl.pathTicks();
    assert.ok(ticks.includes(270) && ticks.includes(90) && ticks.includes(0) && ticks.includes(180), `${ch} offers cardinal directions (${ticks})`);
    assert.equal(rig.ctrl.setPath({ rate: 2, dir: 270 }, true), true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.equal(((s0.dirDeg % 360) + 360) % 360, 270, `${ch}: starts pointing straight down (270)`);
    assert.equal(s0.lead, false, `${ch}: explicit dir=270 skips UHP upright lead`);
    let t = 0;
    for (let i = 0; i < 180; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${ch} frame ${i} steps cleanly`);
    }
    const s1 = rig.ctrl.playSummary();
    assert.ok(s1 && s1.kind === 'go' && s1.done > 1 && s1.blocked === 0 && (((s1.dirDeg % 360) + 360) % 360 === 270), `${ch}: continuous downward Play (${JSON.stringify({ done: s1.done, blocked: s1.blocked, dirDeg: s1.dirDeg })})`);
    rig.ctrl.stopPlay();
  }
});

test('n-1214-161411 / n-1214-221857: 23∞ horocycle glides along infinity endlessly at constant cusp depth across disc, klein, uhp', () => {
  for (const ch of ['disc', 'klein', 'uhp']) {
    const rig = makeRig('23i', { chartKind: ch });
    const ways = rig.ctrl.pathWays();
    assert.ok(ways.some((w) => w.id === 'horo'), `${ch}: 23∞ offers Horocycle`);
    assert.equal(rig.ctrl.setPath({ rate: 4, dir: 'horo' }, true), true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.equal(s0.horo, true, `${ch}: horocycle mode active`);
    const d0 = cuspDepth(rig.m);
    let t = 0;
    for (let i = 0; i < 200; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${ch} horo frame ${i}`);
    }
    const d1 = cuspDepth(rig.m);
    const s1 = rig.ctrl.playSummary();
    assert.ok(s1 && s1.blocked === 0 && s1.done > 2, `${ch}: ran continuously without blocking`);
    assert.ok(Math.abs(d1 - d0) < 1e-3, `${ch}: cusp depth stays invariant along horocycle (${d0.toFixed(4)} -> ${d1.toFixed(4)})`);
    // Negative rate reverses horocycle sense smoothly without resyncing
    const dirBefore = s1.dirDeg;
    rig.ctrl.setPath({ rate: -4, dir: 'horo' }, true);
    const s2 = rig.ctrl.playSummary();
    assert.equal(s2.sense, -1);
    assert.equal(s2.resync, false);
    assert.equal(Math.round(Math.abs(((s2.dirDeg - dirBefore + 540) % 360) - 180)), 180, `${ch}: negative rate reverses horocycle direction`);
    rig.ctrl.stopPlay();
  }
});

test('Principle 0 & 1 sweep: every surface category and chart offers valid non-dead paths and runs continuously', () => {
  const cases = [
    ['*2233', { chartKind: 'disc' }, ['mirror.0', 'mirror.1', 'mirror.2', 'mirror.3', 'cut', 'orbit.3.0', 'orbit.3.1', 'orbit.2.0', 'orbit.2.1']],
    ['*2233', { chartKind: 'uhp' }, ['horo', 'mirror.0', 'orbit.3.0']],
    ['*2223', { chartKind: 'disc' }, ['mirror.0', 'mirror.1', 'mirror.2', 'mirror.3', 'cut', 'orbit.3', 'orbit.2.0', 'orbit.2.1', 'orbit.2.2']],
    ['*642', { chartKind: 'disc' }, ['mirror.0', 'mirror.1', 'mirror.2', 'orbit.6', 'orbit.4', 'orbit.2']],
    ['23*', { chartKind: 'disc' }, ['mirror', 'glide', 'orbit.3', 'orbit.2']],
    ['23i', { chartKind: 'disc' }, ['horo', 'orbit.3', 'orbit.2']],
    ['3333', { chartKind: 'klein' }, ['orbit.3.0', 'orbit.3.1', 'orbit.3.2', 'orbit.3.3']],
    ['2223', { chartKind: 'disc' }, ['orbit.3', 'orbit.2.0', 'orbit.2.1', 'orbit.2.2']],
    ['oo', { chartKind: 'disc' }, ['cut.0', 'cut.1', 'handle.0', 'handle.1', 'handle.2', 'handle.3']],
    ['22f', { chartKind: 'disc' }, ['cut', 'orbit.2.0', 'orbit.2.1']],
    ['442', { euclidChart: 'plane' }, ['orbit.4.0', 'orbit.4.1', 'orbit.2']],
    ['442', { euclidChart: 'riemann' }, ['spin', 'orbit.4.0', 'orbit.4.1', 'orbit.2']],
    ['632', { euclidChart: 'plane' }, ['orbit.6', 'orbit.3', 'orbit.2']],
    ['*632', { euclidChart: 'plane' }, ['mirror.0', 'mirror.1', 'mirror.2', 'orbit.6', 'orbit.3', 'orbit.2']],
    ['4*2', { euclidChart: 'plane' }, ['mirror', 'glide.0', 'glide.1', 'orbit.4', 'orbit.2']],
    ['*532', { sphereChart: 'globe' }, ['orbit.5', 'orbit.3', 'orbit.2', 'mirror.0', 'mirror.1', 'mirror.2', 'spin']],
    ['*532', { sphereChart: 'peirce' }, ['orbit.5', 'orbit.3', 'orbit.2', 'mirror.0', 'mirror.1', 'mirror.2']],
    ['223', { sphereChart: 'lambert' }, ['orbit.3', 'orbit.2.0', 'orbit.2.1', 'spin']],
    ['*', { sphereChart: 'projdisc' }, ['mirror', 'spin']],
    ['6.', { euclidChart: 'plane' }, ['ccw', 'cw']],
    ['6.', { euclidChart: 'riemann' }, ['ccw', 'cw']],
    ['ix', { euclidChart: 'plane' }, ['glide', 'ccw', 'cw']],
    ['2*i', { euclidChart: 'ring' }, ['cw', 'ccw']],
  ];

  for (const [sig, opts, expectedIds] of cases) {
    const rig = makeRig(sig, opts);
    const ways = rig.ctrl.pathWays();
    const ids = ways.map((w) => w.id);
    for (const reqId of expectedIds) {
      assert.ok(ids.includes(reqId), `${sig} (${JSON.stringify(opts)}): has way ${reqId} in [${ids.join(', ')}]`);
    }
    // Exercise every offered named way + a couple of dial ticks
    for (const w of ways) {
      if (w.id === null) continue;
      rig.ctrl.setPath({ rate: 2, dir: w.id }, true);
      assert.equal(rig.ctrl.goOn(true), true, `${sig} way=${w.id}: goOn`);
      let t = 0;
      for (let i = 0; i < 40; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} way=${w.id} frame ${i}`);
      }
      const sum = rig.ctrl.playSummary();
      assert.ok(sum && sum.done > 0 && sum.blocked === 0, `${sig} way=${w.id}: progressed cleanly`);
      rig.ctrl.stopPlay();
    }
    const ticks = rig.ctrl.pathTicks();
    for (const deg of ticks.slice(0, 2)) {
      rig.ctrl.setPath({ rate: 2, dir: deg }, true);
      assert.equal(rig.ctrl.goOn(true), true, `${sig} dir=${deg}: goOn`);
      let t = 0;
      for (let i = 0; i < 30; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} dir=${deg} frame ${i}`);
      }
      rig.ctrl.stopPlay();
    }
  }
});

test('n-1214-221932: pathWays() and pathTicks() adapt to the current chart/view', () => {
  const h = makeRig('*2233', { chartKind: 'disc' });
  const discWays = h.ctrl.pathWays().map((w) => w.id);
  const discTicks = h.ctrl.pathTicks();
  h.setChart('uhp');
  const uhpWays = h.ctrl.pathWays().map((w) => w.id);
  const uhpTicks = h.ctrl.pathTicks();
  assert.ok(!discWays.includes('horo') && uhpWays.includes('horo'), 'UHP adds Horocycle for closed hyperbolic surface');
  assert.deepEqual(uhpTicks, [0, 90, 180, 270]);
  assert.ok(discTicks.length >= 8);

  const r = makeRig('6.', { euclidChart: 'plane' });
  assert.deepEqual(r.ctrl.pathTicks(), []);
  r.setChart('riemann');
  assert.deepEqual(r.ctrl.pathTicks(), [0, 45, 90, 135, 180, 225, 270, 315]);

  const s = makeRig('*532', { sphereChart: 'globe' });
  assert.ok(s.ctrl.pathWays().some((w) => w.id === 'spin'));
  s.setChart('peirce');
  assert.ok(!s.ctrl.pathWays().some((w) => w.id === 'spin'), 'Peirce omits in-plane Spin in favor of pan directions');
});

test('page-address round-trip preserves named dir= trajectories across URL serialization', () => {
  const m = makeModel(parseSignature('23i'));
  for (const dir of [270, 'horo', 'orbit.3', 'mirror']) {
    const hash = fullAddress({
      m,
      viewOf: () => m.st.view,
      fresh: { key: '', v: '', g: '' },
      L: null,
      chartKind: 'disc',
      sphereChart: 'globe',
      activeEuclidChart: 'plane',
      opensIn: () => 'plane',
      print: { kind: 'chain', theta: [] },
      marksOn: true,
      marksDefault: true,
      jetsLook: 'glow',
      jetsViscosity: 0.001,
      tc: '',
      waveInks: 'kind',
      patZoom: 1,
      riemannView: I3,
      stageView: { az: 0, el: 0, zoom: 1, roll: 0 },
      eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
      sv: '',
      unpainted: false,
      sel: [],
      mainTab: 'pattern',
      defaultTabOf: () => 'pattern',
      decomposing: false,
      aboutToken: '',
      toyAsked: false,
      toy: false,
      guestKind: null,
      zipPos: null,
      unfPos: null,
      playPath: { rate: 4, dir },
      isPlayingGo: true,
      printPaused: false,
      printTime: null,
    });
    assert.ok(hash.includes(`dir=${dir}`), `hash carries dir=${dir}: ${hash}`);
    const look = lookOf('#' + hash, m, {
      prints: ['chain', 'jets'],
      eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
      flatChartOf: () => 'plane',
      clampPatZoom: (z) => z,
      defaultTabOf: () => 'pattern',
    });
    assert.deepEqual(look.path, { rate: 4, dir });
    assert.equal(look.go, true);
  }
});

test('Principle 2: mouse, touch, and pen long-press on #go2 open #path-pop identically without misfiring Play', async () => {
  function makeButton() {
    const listeners = new Map();
    const attrs = new Map();
    return {
      hidden: false,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      focus() {},
      dispatch(type, props = {}) {
        let defPrev = false;
        const ev = {
          type,
          button: 0,
          isPrimary: true,
          pointerId: 1,
          pointerType: 'mouse',
          preventDefault() { defPrev = true; },
          get defaultPrevented() { return defPrev; },
          ...props,
        };
        for (const fn of listeners.get(type) || []) fn(ev);
        return ev;
      },
    };
  }

  for (const pointerType of ['mouse', 'touch', 'pen']) {
    const btn = makeButton();
    let playing = false, toggles = 0;
    const { pathPop } = installPathPop({
      $: (id) => (id === 'go2' ? btn : null),
      still: false,
      playCtrl: {
        getPath: () => ({ rate: 1, dir: null }),
        setPath: () => {},
        pathCan: () => ({ rate: true, reverse: true, dir: true }),
        pathTicks: () => [0, 90, 180, 270],
        goLine: () => ({ t: [1, 0], len: 1 }),
        isOn: () => playing,
        getPlay: () => (playing ? { kind: 'go' } : null),
        toggleByHand: () => { toggles++; playing = !playing; },
      },
      fullAddress: () => 'k=*2233',
      framed: false,
      FULL: '',
    });
    // Stub open/isOpen on pathPop since pop DOM element is null in this unit test
    let opened = false;
    pathPop.open = () => { opened = true; };
    pathPop.isOpen = () => opened;

    // Long press: pointerdown -> wait past PATH.hold -> pointerup -> click
    btn.dispatch('pointerdown', { pointerType, pointerId: 7 });
    await new Promise((r) => setTimeout(r, PATH.hold + 40));
    assert.equal(opened, true, `${pointerType}: hold opens popover`);
    btn.dispatch('pointerup', { pointerType, pointerId: 7 });
    const clickEv = btn.dispatch('click', { pointerType });
    assert.equal(clickEv.defaultPrevented, true, `${pointerType}: click after hold is suppressed`);
    assert.equal(toggles, 0, `${pointerType}: long hold does not toggle Play`);

    // Touch contextmenu followed by NO click still leaves next tap working
    if (pointerType === 'touch') {
      opened = false;
      btn.dispatch('pointerdown', { pointerType: 'touch', pointerId: 8 });
      btn.dispatch('contextmenu', { pointerType: 'touch', button: 0 });
      assert.equal(opened, true, 'touch contextmenu opens popover');
      btn.dispatch('pointerup', { pointerType: 'touch', pointerId: 8 });
      await new Promise((r) => setTimeout(r, 70));
      const nextClick = btn.dispatch('click', { pointerType: 'touch' });
      assert.equal(nextClick.defaultPrevented, false, 'next tap after contextmenu without click is NOT dead');
      assert.equal(toggles, 1, 'next tap starts Play cleanly');
    }
  }
});

test('n-1216-095316 / n-1216-102009 / n-1216-110550: *2223, *642, 23*, 3333, 442, 632, *532 switch ways distinctly both stopped and running, and return valid tcOverlay matrices', async () => {
  const { describeIso } = await import('../src/tc-group.js');
  const sigs = [
    ['*2223', { chartKind: 'disc' }, 'H'],
    ['*642', { chartKind: 'disc' }, 'H'],
    ['23*', { chartKind: 'disc' }, 'H'],
    ['3333', { chartKind: 'disc' }, 'H'],
    ['442', { euclidChart: 'plane' }, 'E'],
    ['632', { euclidChart: 'plane' }, 'E'],
    ['*532', { sphereChart: 'globe' }, 'S'],
  ];

  for (const [sig, opts, kind] of sigs) {
    const rig = makeRig(sig, opts);
    const ways = rig.ctrl.pathWays().filter((w) => w.id !== null);
    assert.ok(ways.length >= 3, `${sig} lists multiple generators (${ways.map((w) => w.id).join(', ')})`);

    // Every listed way has a valid generator matrix (except Spin which is view-centered)
    for (const w of ways) {
      if (w.id === 'spin') continue;
      const M = rig.ctrl.wayMatrix(w.id);
      assert.ok(Array.isArray(M) && M.length === 9, `${sig} ${w.id} yields 3x3 matrix for tcOverlay`);
      const desc = describeIso(kind, M);
      assert.notEqual(desc.type, 'identity', `${sig} ${w.id} matrix is non-identity (${desc.type})`);
    }

    // Switching across EVERY generator while Play is running updates the active trajectory immediately without sticking
    assert.equal(rig.ctrl.setPath({ rate: 2, dir: ways[0].id }, true), true);
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    const seenMotion = [];
    for (const w of ways) {
      rig.ctrl.setPath({ rate: 2, dir: w.id }, true);
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} switched running Play to ${w.id}`);
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} second frame in ${w.id}`);
      const s = rig.ctrl.playSummary();
      assert.equal(s.resync, false, `${sig} ${w.id} applied immediately`);
      seenMotion.push({
        id: w.id,
        orbit: s.orbit,
        spin: s.spin,
        p: s.p,
        orbitAt: s.orbitAt,
        axis: s.axis,
        dirDeg: s.dirDeg,
        F: s.F,
      });
    }
    rig.ctrl.stopPlay();

    // Specifically verify *2223 distinguishes Mirror A..D, Cut, Orbit 3, Orbit 2 #1..3
    if (sig === '*2223') {
      const labels = ways.map((w) => w.label);
      for (const need of ['Mirror A', 'Mirror B', 'Mirror C', 'Mirror D', 'Cut', 'Orbit 3', 'Orbit 2 #1', 'Orbit 2 #2', 'Orbit 2 #3']) {
        assert.ok(labels.includes(need), `*2223 includes "${need}" in [${labels.join(', ')}]`);
      }
      const o3 = seenMotion.find((x) => x.id === 'orbit.3');
      const o20 = seenMotion.find((x) => x.id === 'orbit.2.0');
      const o21 = seenMotion.find((x) => x.id === 'orbit.2.1');
      assert.ok(o3.orbit && o20.orbit && o21.orbit, '*2223 Orbit 3 and Orbit 2 #1/#2 all run in orbit mode');
      const distP = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      assert.ok(distP(o3.p, o20.p) > 0.05, 'Orbit 3 and Orbit 2 orbit distinct centers');
      assert.ok(distP(o20.p, o21.p) > 0.05, 'Orbit 2 #1 and Orbit 2 #2 orbit distinct 2-fold centers');
      const mA = seenMotion.find((x) => x.id === 'mirror.0');
      const mB = seenMotion.find((x) => x.id === 'mirror.1');
      const cut = seenMotion.find((x) => x.id === 'cut');
      assert.ok(!mA.orbit && !mB.orbit && !cut.orbit && mA.F && mB.F && cut.F, 'Mirror A, Mirror B, Cut run along geodesics');
      assert.ok(Math.abs(mA.dirDeg - mB.dirDeg) > 5, `Mirror A (${mA.dirDeg}) and Mirror B (${mB.dirDeg}) have distinct directions`);
    }
  }

  // 442 pathDial() produces continuous floating-point tickPoints and continuous orbitDeg while Play is orbiting
  const r442 = makeRig('442', { euclidChart: 'plane' });
  r442.ctrl.setPath({ rate: 2, dir: 'orbit.2' }, true);
  r442.ctrl.goOn(true);
  const d0 = r442.ctrl.pathDial();
  let tt = 0;
  for (let i = 0; i < 30; i++) { tt += 16.67; r442.ctrl.stepPlay(tt, 16.67); }
  const d1 = r442.ctrl.pathDial();
  assert.ok(d1.orbitDeg < d0.orbitDeg - 1, `442 orbitDeg advances smoothly (${d0.orbitDeg.toFixed(2)} -> ${d1.orbitDeg.toFixed(2)})`);
  const a0 = d0.tickPoints.map((p) => p.angle);
  const a1 = d1.tickPoints.map((p) => p.angle);
  assert.ok(a0.length > 0 && a0.some((v, i) => Math.abs(v - a1[i]) > 1), '442 tickPoints angles update continuously');
  r442.ctrl.stopPlay();
});
