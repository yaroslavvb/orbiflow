import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import {
  makeModel,
  applyView,
  parseSignature,
  encode,
  shift,
  settle,
  cuspDepth,
  funnelDepth,
  CUSP_DEPTH_MAX,
  CUSP_DEPTH_MAX_UHP,
  FUNNEL_DEPTH_MAX,
  fence,
  placed,
  featuresOf,
} from '../src/model.js';
import { PEIRCE_PERIOD } from '../src/sphere-chart.js';
import { ORIGIN, apply, mul, inv, rot, tx, tidy, partStep, frameAt, dist, horoDist } from '../src/hyp.js';
import { scene } from '../src/pattern.js';
import { weave, cuspReach } from '../src/weave.js';
import { WEAVE } from '../src/page-scene.js';
import { looseWeave } from '../src/page-weave.js';
import { UPRIGHT } from '../src/play-line.js';
import { createPlayMotion } from '../src/play-motion.js';
import { stepSphere } from '../src/sphere.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { CHARTS, defaultUhpAngle } from '../src/chart.js';
import { FAMOUS } from '../src/famous-data.js';
import { installPathPop } from '../src/page-pops.js';
import { createSkipLogger } from '../src/skip-log.js';
import { annotateAttended, hasHand } from '../tools/jerk-daily/lib/interaction.mjs';
import { createPlayController } from '../src/play-controller.js';
import { lapAlts, orthonormalize3 } from '../src/play-laps.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { PLAY } from '../src/play-numbers.js';
import { verticalPeriodAtOrigin } from '../src/play-own-line.js';

function makeControllerFor(sig, overrides = {}) {
  let m = makeModel(parseSignature(sig));
  let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let chartKind = overrides.chartKind || 'disc';
  let sphereChart = overrides.sphereChart || 'globe';
  const moves = [];
  const turns = [];
  const sight = { shown: true, covered: false, cutting: false, still: false, events: [] };
  const ctrl = createPlayController({
    ...playState(() => m, {
      getChartKind: () => chartKind,
      isDecomposing: () => sight.cutting,
      getGone: () => gone,
    }),
    getSphereChart: () => sphereChart,
    getWeave: () => null,
    getWeaveOpts: () => ({ W0: 0.055 }),
    isFluidy: () => !!overrides.fluidy,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    activeEuclidChart: () => overrides.euclidChart || 'plane',
    isShown2: () => sight.shown,
    isCovered: () => sight.covered,
    isStill: () => sight.still,
    getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; },
    resetHome: () => {},
    getSkipLog: () => ({ recordEvent: (name, d) => sight.events.push([name, d.to]), recordAction() {} }),
    getGoBtn: () => null,
    orderAt: (f) => (m.st && m.st.orders && m.st.orders[f]) || 0,
    playable: () => null,
    moveStep: (step) => {
      gone = [1, 0, 0, 0, 1, 0, 0, 0, 2];
      moves.push(step);
    },
    movePattern: (from, to) => { moves.push({ from, to }); },
    turnPattern: (p, by, free, own, rotation) => {
      if (overrides.rotate && m.kind === 'S') stepSphere(m.st, p[0] * by, p[1] * by, p[2] * by, rotation);
      turns.push({ p, by });
    },
    deferPlay: overrides.deferPlay,
    fenceFlat: () => false,
    settleAll: () => {},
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
    ctrl,
    getModel: () => m,
    moves,
    turns,
    setChartKind: (c) => { chartKind = c; },
    setSphereChart: (c) => { sphereChart = c; },
    setModel: (s) => { m = makeModel(parseSignature(s)); },
    /** A hand slides the hyperbolic plane by S (page-camera.js, moveStep). */
    slides: (S) => { shift(m, S); gone = mul(S, gone); ctrl.ride(S); },
    sight,
  };
}

test('Play prepares steady steps in spare time and rejects them on a change of heading, speed or cadence', () => {
  for (const [sig, opts] of [
    ['*532', { rotate: true }], ['*432', { rotate: true }], ['*432', { sphereChart: 'peirce' }],
    ['442', {}], ['*ii', { euclidChart: 'ring' }], ['237', {}], ['*642', { chartKind: 'klein' }],
  ]) {
    const tasks = [], a = makeControllerFor(sig, { ...opts, deferPlay: (fn) => tasks.push(fn) });
    const b = makeControllerFor(sig, opts);
    a.ctrl.goOn(true); b.ctrl.goOn(true);
    let t = 0;
    for (let i = 0; i < 230; i++) {
      const dt = i < 125 ? 1000 / 60 : 1000 / 120;
      t += dt;
      if (i === 72 || i === 160) {
        const path = i === 72 ? { rate: 4, dir: 45 } : { rate: -2, dir: 225 };
        for (const r of [a, b]) r.ctrl.setPath(path);
      }
      if (i === 155 && opts.rotate) for (const r of [a, b]) stepSphere(r.getModel().st, 0.4, -0.1, 0.2);
      // Delay the preparation. The display must never wait on it.
      if (i % 4 === 3) while (tasks.length) tasks.shift()();
      assert.ok(a.ctrl.stepPlay(t, dt) && b.ctrl.stepPlay(t, dt), sig);
      assert.equal(a.ctrl.playSummary().done, b.ctrl.playSummary().done, sig);
      assert.deepEqual(a.getModel().st.view, b.getModel().st.view, sig);
    }
    assert.deepEqual(a.turns, b.turns, sig);
    assert.equal(a.moves.length, b.moves.length, sig);
    a.moves.forEach((move, i) => {
      if (move.psu) assert.deepEqual(move.psu, so21StepToPSU(move.S), sig);
      if (move.S) assert.deepEqual(move.S, b.moves[i].S, sig);
      else assert.deepEqual(move, b.moves[i], sig);
    });
    assert.ok(a.ctrl.playSummary().prepared > 190, sig);
    assert.equal(b.ctrl.playSummary().prepared, 0);
    a.ctrl.stopPlay();
    while (tasks.length) tasks.shift()();
    assert.equal(a.ctrl.getPlay(), null, sig);
  }
});

test('work left over by a stop cannot advance a restarted Play or round up a last partial step', () => {
  for (const sig of ['237', '442', '*532']) {
    const tasks = [], rig = makeControllerFor(sig, { rotate: true, deferPlay: (fn) => tasks.push(fn) });
    const dt = 1000 / 60, c = rig.ctrl;
    c.goOn(true);
    c.stepPlay(0, dt);
    const old = c.getPlay();
    assert.equal(tasks.length, 1);
    c.stopPlay();
    c.goOn(true, 0.07031);
    tasks.shift()();
    assert.equal(old.plan, undefined);
    const q = c.getPlay();
    assert.equal(q.done, 0);
    for (let i = 1; i < 100 && c.getPlay(); i++) {
      c.stepPlay(i * dt, dt);
      while (tasks.length) tasks.shift()();
    }
    assert.equal(c.getPlay(), null, sig);
    assert.equal(q.done, q.until, sig);
    assert.ok(q.prepared > 0);
  }
});

test('orthonormalize3 restores exact SO(3) orthogonality and unit determinant', () => {
  const V = [1.02, 0.03, -0.01, -0.02, 0.99, 0.04, 0.01, -0.03, 1.01];
  orthonormalize3(V);
  const dot01 = V[0] * V[3] + V[1] * V[4] + V[2] * V[5];
  const dot02 = V[0] * V[6] + V[1] * V[7] + V[2] * V[8];
  assert.ok(Math.abs(dot01) < 1e-12);
  assert.ok(Math.abs(dot02) < 1e-12);
  assert.ok(Math.abs(Math.hypot(V[0], V[1], V[2]) - 1) < 1e-12);
  assert.ok(Math.abs(Math.hypot(V[6], V[7], V[8]) - 1) < 1e-12);
});

test('verticalPeriodAtOrigin and lapAlts operate cleanly on hyperbolic *237 and 3333', () => {
  const m = makeModel(parseSignature('*237'));
  const len = verticalPeriodAtOrigin(m, 0);
  assert.ok(Number.isFinite(len) && len >= 0);
  const alts = lapAlts(m);
  assert.ok(alts.length >= 1);
  assert.equal(alts[0].root, m.st.root);
});

test('Peirce goLine returns horizontal pan line with 4K period and preserves view under stepPlay', () => {
  const { ctrl, moves } = makeControllerFor('532', { sphereChart: 'peirce' });
  const line = ctrl.goLine();
  assert.ok(line && line.pan === true && Array.isArray(line.t) && line.len > 7);
  assert.equal(ctrl.goOn(true), true);
  assert.equal(ctrl.stepPlay(100, 16.67), true);
  assert.equal(moves.length, 1);
  assert.ok(moves[0].to[0] < 0);
  ctrl.stopPlay();
  assert.equal(ctrl.getPlay(), null);
});

test('handOnPlay keeps continuous go play alive and marks H resync while stopping one-shot turns', () => {
  const { ctrl } = makeControllerFor('3333');
  assert.equal(ctrl.goOn(true), true);
  ctrl.handOnPlay();
  const pl = ctrl.getPlay();
  assert.ok(pl && pl.kind === 'go' && pl.resync === true);
  ctrl.stopPlay();
});

// Principle 5, a choice is sticky: "if I start the play animation, that control should be sticky" (Fri 4 Dec 2026,
// 18:04), "the play should continue playing even if I interact with it" (Sun 6 Dec 2026, 18:40). Until Sat 12 Dec 2026
// the first frame drawn without the pattern stopped it: a look at the Surface and back, and it was off.
const KINDS = ['3333', '23i', '∗237', '632', 'o', '∗442', '∗∞∞', '∞∞', '5.', '532', '∗225', '1'];
test(`Play waits while the pattern is out of sight and goes on from where it stood, on the same line, at the same pace (${KINDS.length} surfaces, two ways to hide it)`, () => {
  for (const sig of KINDS) {
    for (const hide of ['shown', 'covered']) {
      const { ctrl, moves, turns, sight } = makeControllerFor(sig), away = (on) => { if (hide === 'shown') sight.shown = !on; else sight.covered = on; ctrl.sightChanged(); };
      const t0 = 1000, ms = 1000 / 60, steps = () => moves.length + turns.length;
      assert.equal(ctrl.goOn(true, Infinity, 0.9), true, sig);
      for (let i = 0; i < 24; i++) ctrl.stepPlay(t0 + i * ms, ms);             // (past the third of a second in which it takes up its pace)
      const was = ctrl.getPlay(), at = { done: was.done, v: was.v, F: was.F, t: was.t, axis: was.axis }, n = steps();
      assert.ok(at.done > 0 && ctrl.isOn() && !ctrl.isWaiting());
      away(true);
      assert.equal(ctrl.getPlay(), null, `${sig}: nothing goes while it waits`);
      assert.equal(ctrl.isOn() && ctrl.isWaiting(), true, `${sig}: and Play is on`);
      for (let i = 0; i < 40; i++) assert.equal(ctrl.stepPlay(t0 + 300 + i * ms, ms), false);
      assert.equal(steps(), n, `${sig}: the pattern stands still`);
      away(false);
      const now = ctrl.getPlay();
      assert.equal(now, was, `${sig}: the same slide`);
      assert.deepEqual({ done: now.done, v: now.v, F: now.F, t: now.t, axis: now.axis }, at, `${sig}: from the same place, at the same pace`);
      assert.equal(ctrl.isWaiting(), false);
      ctrl.stepPlay(t0 + 4000, ms);
      const first = ctrl.getPlay().done - at.done;
      assert.ok(first > 0 && first < at.v / 60, `${sig}: it starts again from rest, with no jump over the time it waited (${first})`);
      for (let i = 1; i < 24; i++) ctrl.stepPlay(t0 + 4000 + i * ms, ms);
      const near = ctrl.getPlay().done;
      ctrl.stepPlay(t0 + 4000 + 24 * ms, ms);
      assert.ok(Math.abs(ctrl.getPlay().done - near - at.v / 60) < 1e-6, `${sig}: and has its pace again within four tenths of a second (${ctrl.getPlay().done - near})`);
      // (the record of the presses knows one press and no stop)
      assert.deepEqual(sight.events.filter((e) => e[0] === 'play'), [['play', 'on']], sig);
    }
  }
});

test('Play that waited while a hand slid the plane, on what Unfold has laid open, takes a line of the pattern as it stands by then; and the one that it had where none did', () => {
  // (the line of its way is told in the picture. A slide of it while Play waits is told to nobody, and it went on along what was no line of the pattern any more)
  const S = mul(tx(0.9), rot(0.8)), normal = (F) => [F[1], F[4], F[7]], one = (a, b) => [1, -1].some((s) => a.every((v, i) => Math.abs(v - s * b[i]) < 1e-6 * (1 + Math.abs(v)))), ms = 1000 / 60;
  for (const sig of ['3333', '2223', 'oo', '333x']) for (const slid of [true, false]) {
    const { ctrl, sight, slides } = makeControllerFor(sig), says = `${sig}${slid ? ', slid' : ''}`;
    ctrl.goOn(true, Infinity, 0.9);
    for (let i = 0; i < 24; i++) ctrl.stepPlay(1000 + i * ms, ms);
    const was = ctrl.getPlay(), F = was.F.slice(), { v } = was;
    sight.shown = false; ctrl.sightChanged();
    assert.equal(ctrl.isWaiting(), true);
    if (slid) slides(S);
    sight.shown = true; ctrl.sightChanged();
    const q = ctrl.getPlay();
    assert.equal(q, was, `${says}: the same slide goes on`);
    ctrl.stepPlay(3000, ms);
    if (!slid) { assert.ok(one(normal(q.F), normal(F)) && !q.anew, says); continue; }
    // (it is one of the pattern's lines, near the middle, and not the old one where that lay on the screen)
    const goes = q.blend ? q.blend.F1 : q.F, line = ctrl.goLine();
    assert.ok(q.anew > 0 && one(normal(goes), normal(line.F)), `${says}: it goes along ${normal(goes).map((x) => x.toFixed(3))}, and the pattern's own line is ${normal(line.F).map((x) => x.toFixed(3))}`);
    assert.ok(!one(normal(goes), normal(F)), says); assert.equal(q.v, v, `${says}: at its pace`);
  }
  // (in the half-plane too, where a line is taken by being brought upright)
  const { ctrl, sight, slides, setChartKind } = makeControllerFor('3333', { chartKind: 'uhp' });
  setChartKind('uhp'); ctrl.goOn(true); for (let i = 0; i < 24; i++) ctrl.stepPlay(1000 + i * ms, ms);
  sight.shown = false; ctrl.sightChanged(); slides(S); sight.shown = true; ctrl.sightChanged(); ctrl.stepPlay(3000, ms);
  assert.ok(ctrl.getPlay().anew > 0);
});

test('a frame drawn without the pattern sets Play aside too; pressed while it waits, Play is off and stays off; and the next press takes its line up again', () => {
  const { ctrl, sight } = makeControllerFor('3333');
  ctrl.goOn(true);
  for (let i = 0; i < 5; i++) ctrl.stepPlay(1000 + i * 16.67, 16.67);
  const F = ctrl.getPlay().F.slice();
  sight.shown = false;
  assert.equal(ctrl.stepPlay(1100, 16.67), false);
  assert.ok(ctrl.isWaiting() && ctrl.isOn());
  assert.equal(ctrl.goOn(), false);                                         // (the key, pressed)
  assert.ok(!ctrl.isOn() && !ctrl.isWaiting() && ctrl.getPlay() === null);
  assert.deepEqual(sight.events.map((e) => e.join(' ')), ['play on', 'play off']);
  sight.shown = true;
  ctrl.sightChanged();
  assert.ok(!ctrl.isOn() && ctrl.getPlay() === null, 'the pattern back in front does not start it');
  assert.equal(ctrl.goOn(), true);
  assert.ok(ctrl.getPlay().F.every((x, i) => Math.abs(x - F[i]) < 1e-9), 'the line it stopped on');
});

test('another surface, another chart or an address meanwhile: Play goes on there, at the pace it was asked for, once the pattern is in sight', () => {
  const rig = makeControllerFor('3333'), { ctrl, sight } = rig;
  ctrl.goOn(true, 12, 1.8);
  for (let i = 0; i < 5; i++) ctrl.stepPlay(1000 + i * 16.67, 16.67);
  for (const sig of ['632', '235', '3333']) {                                // (the slide that went on, and then one that never began)
    sight.shown = false; ctrl.sightChanged();
    const ask = ctrl.asked();
    assert.deepEqual(ask, { until: 12, speed: 1.8 });
    ctrl.clearPlay();                                                       // (as the page puts another surface up)
    rig.setModel(sig);
    assert.equal(ctrl.takeUp(ask), false);
    assert.ok(ctrl.isWaiting() && ctrl.isOn() && ctrl.getPlay() === null);
    assert.deepEqual(ctrl.asked(), ask);
    sight.shown = true; ctrl.sightChanged();
    const q = ctrl.getPlay();
    assert.ok(q && q.kind === 'go' && q.done === 0 && q.v === 1.8 && q.until === 12 && !ctrl.isWaiting(), sig);
    ctrl.stepPlay(2000, 16.67);
  }
  // (a bad orbifold between two surfaces has no pattern to slide: it waits there too)
  const ask = ctrl.asked();
  ctrl.clearPlay(); rig.setModel('23');
  assert.equal(ctrl.takeUp(ask), false);
  assert.ok(ctrl.isWaiting());
  const ask2 = ctrl.asked();
  ctrl.clearPlay(); rig.setModel('433');
  assert.equal(ctrl.takeUp(ask2), true);
  assert.equal(ctrl.getPlay().v, 1.8);
});

test('nothing waits where Play cannot go: a reader who asks for less motion, the scissors on', () => {
  for (const why of ['still', 'cutting']) {
    const { ctrl, sight } = makeControllerFor('632');
    sight[why] = true;
    sight.shown = false;
    assert.equal(ctrl.takeUp({}), false);
    assert.ok(!ctrl.isOn() && !ctrl.isWaiting(), why);
  }
  // (and the scissors stop a slide that goes, as they always have)
  const { ctrl, sight } = makeControllerFor('3333');
  ctrl.goOn(true);
  sight.cutting = true;
  assert.equal(ctrl.stepPlay(1000, 16.67), false);
  assert.ok(!ctrl.isOn());
});

test('carryPlay rotates flat Euclidean direction vector when pattern rotates', () => {
  const { ctrl, getModel } = makeControllerFor('2222');
  const q = { kind: 'go', t: [1, 0], pan: false, spin: false, viewWas: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  getModel().st.view = [0, -1, 0, 1, 0, 0, 0, 0, 1];
  ctrl.carryPlay(q);
  assert.ok(Math.abs(q.t[0]) < 1e-12 && Math.abs(q.t[1] - 1) < 1e-12);
});

test('a frieze\'s ring turns at half the pace its numbers gave (his note of Sun 6 Dec 2026, 22:19, at 2∗∞: "make it rotate twice as slow"); the strip, a wallpaper and a rosette are as they were', () => {
  const kappa = 8 / Math.PI;                                                // (a step of Play in the ring is an angle: its length over kappa)
  assert.equal(PLAY.RING, 0.5);
  for (const sig of ['2*i', '22i', 'ii', '*ii', 'i*', 'ix', '*22i']) {
    const { ctrl: ring, getModel } = makeControllerFor(sig, { euclidChart: 'ring' });
    assert.ok(getModel().st.frieze, `${sig} is a frieze`);
    assert.ok(Math.abs(ring.goSpeed() / kappa - PLAY.V / 2) < 1e-12, `${sig} in its ring: half of V radians a second`);
    const { ctrl: ink } = makeControllerFor(sig, { euclidChart: 'ring', fluidy: true });
    assert.ok(Math.abs(ink.goSpeed() / kappa - PLAY.V) < 1e-12, `${sig} in its ring, in the Jets: V radians a second, where it was twice that`);
    const { ctrl: strip } = makeControllerFor(sig, { euclidChart: 'plane' });
    assert.ok(Math.abs(strip.goSpeed() - PLAY.V) < 1e-12, `${sig} in its strip: as it was`);
    const { ctrl: stripInk } = makeControllerFor(sig, { euclidChart: 'plane', fluidy: true });
    assert.ok(Math.abs(stripInk.goSpeed() - PLAY.V * PLAY.INK_FLAT) < 1e-12, `${sig} in its strip, in the Jets: as it was`);
  }
  // (a rosette turns by V radians a second in every print: the ring in the Jets now turns as fast)
  const { ctrl: ros, getModel: rosModel } = makeControllerFor('5.', { fluidy: true });
  assert.ok(rosModel().st.rosette, '5. is a rosette');
  assert.ok(Math.abs(ros.goSpeed() - PLAY.V) < 1e-12);
  // (a wallpaper is no frieze: a chart named ring changes nothing there)
  const { ctrl: wall } = makeControllerFor('2222', { euclidChart: 'ring' });
  assert.ok(Math.abs(wall.goSpeed() - PLAY.V) < 1e-12);
});

test('goSpeed scales Peirce fluidy and flat ink prints per PLAY constants', () => {
  assert.equal(PLAY.INK_FLAT, 2);
  const { ctrl: cPeirce } = makeControllerFor('532', { sphereChart: 'peirce', fluidy: true });
  assert.ok(Math.abs(cPeirce.goSpeed() - PLAY.V * 1.6) < 1e-12);
  const { ctrl: cFlat } = makeControllerFor('2222', { fluidy: true });
  assert.ok(Math.abs(cFlat.goSpeed() - PLAY.V * PLAY.INK_FLAT) < 1e-12);
});

function makePageRig(sig, { chartKind = 'disc', euclidChart = 'plane', weaveOverride = null, onPlayDirFlip = null, skipLog = null, angle = 0, playable = () => null, animated = false } = {}) {
  const m = makeModel(parseSignature(sig));
  let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let hand = false;
  let ctrl = null;
  let lastS = null;
  const standing = () => {
    if (m.kind !== 'H' || m.st.elementary) return true;
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (c[2] < Math.cosh(2.2)) return true;
    settle(m);
    return placed(m);
  };
  const moveStep = (step, halved = 0) => {
    const St = step.S;
    if (m.kind !== 'H') return;
    const was = { view: m.st.view.slice(), root: m.st.root, gone, depth: cuspDepth(m), fdepth: funnelDepth(m) };
    const back = () => {
      m.st.view = was.view;
      m.st.root = was.root;
      gone = was.gone;
      if (m.geo) { m.geo._expectedView = was.view.slice(); m.geo._expectedRoot = was.root; }
    };
    shift(m, St);
    gone = tidy(mul(St, gone));
    const cuspCap = step.allowExcursion || chartKind === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
    const funnelCap = step.allowExcursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
    if (!standing()) {
      back();
    } else if (cuspDepth(m) > Math.max(cuspCap, was.depth) + 1e-9 || funnelDepth(m) > Math.max(funnelCap, was.fdepth) + 1e-9) {
      back();
      if (halved < 3 && step.F) {
        moveStep(partStep(step, step.d / 2), halved + 1);
      }
    } else {
      lastS = St;
      ctrl.ride(St);
    }
  };
  ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => chartKind, getUhpAngle: () => angle, getGone: () => gone }),
    getSphereChart: () => 'globe',
    getWeave: () => (weaveOverride ? weaveOverride(m) : null),
    getWeaveOpts: () => WEAVE,
    isFluidy: () => false,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    activeEuclidChart: () => euclidChart,
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; },
    resetHome: () => {},
    getSkipLog: () => skipLog,
    isAnimatedPrint: () => animated,
    getGoBtn: () => null,
    orderAt: (f) => (m.st && m.st.orders && m.st.orders[f]) || 0,
    playable,
    moveStep,
    movePattern: () => {},
    turnPattern: () => {},
    fenceFlat: () => false,
    settleAll: () => settle(m),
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
    ...(onPlayDirFlip ? { onPlayDirFlip } : {}),
  });
  return {
    m,
    ctrl,
    moveStep,
    setHand: (v) => { hand = v; },
    popLastS: () => { const s = lastS; lastS = null; return s; },
  };
}

// n-1207-100009. The same 'play' tag represents a press and every later
// heartbeat. Exercise the control, actual episode logger and shared classifier.
function playEpisodes(t, sig, chart, opts = {}) {
  let now = 100_000, frames = 0, rig;
  const skipLog = createSkipLogger({
    now: () => now, perfNow: () => now, attachLifecycle: false, idleFlushDelayMs: 0,
    send: () => {}, getSync: () => ({ frames, skips: 0 }),
    getView: () => ({ sig, kind: rig?.m.kind, chart, print: 'jets', playing: rig?.ctrl.getPlay()?.kind === 'go' }),
  });
  t.after(() => skipLog.close());
  rig = makePageRig(sig, { chartKind: chart, skipLog, ...opts });
  skipLog.onViewChange('init');
  const button = new EventTarget(), { ctrl } = rig;
  installPathPop({ $: id => id === 'go2' ? button : null, playCtrl: ctrl, hush() {} });
  const episodes = [];
  function read(ms = 500) {
    now += ms; frames += 30;
    const ep = skipLog.flush('manual');
    assert.ok(ep, sig);
    const row = { id: episodes.length, ts: ep.ts, act: ep.primaryAction, acts: ep.actions };
    episodes.push(row);
    assert.equal(ep.primaryAction, ep.actions[0], sig);
    assert.ok(!ep.trace.some(step => step.op === 'play-control'), 'input metadata is not a replay command');
    return row;
  }
  return { ctrl, skipLog, press: () => button.dispatchEvent(new Event('click')), episodes, read };
}

test('Play and Pause count as input once, unlike automatic starts, stops and continued Play', t => {
  for (const [sig, chart] of [['iif', 'disc'], ['3333', 'uhp'], ['442', 'plane'], ['532', 'globe']]) {
    const { ctrl, press, read, episodes } = playEpisodes(t, sig, chart);
    assert.equal(ctrl.goOn(true), true, sig);
    assert.deepEqual(read().acts, ['play'], 'link or automatic restart');
    ctrl.goOn(false);
    assert.equal(hasHand(read()), false);
    press();
    const started = read(13_000); // even after recentActions has expired
    assert.equal(started.act, 'play', sig);
    assert.equal(hasHand(started), true, sig);
    assert.deepEqual(read(59_999).acts, ['play']);
    assert.deepEqual(read(1).acts, ['play']);
    press();
    const paused = read();
    assert.equal(paused.act, 'play');
    assert.equal(hasHand(paused), true);
    annotateAttended(episodes);
    assert.deepEqual(episodes.map(ep => ep.attended), [false, false, true, true, false, true], sig);
    ctrl.goOn(true);
    assert.equal(hasHand(read()), false);
    ctrl.pausePattern();
    assert.equal(hasHand(read()), true, 'Space pauses the ride');
    ctrl.pausePattern();
    assert.equal(hasHand(read()), false, 'no further action on a still print');
  }
});

test('generator tap, Space to stop the turn, and Space to pause/resume animation each qualify independently', t => {
  const hit = { kind: 'turn', p: [0, 0, 1], total: Math.PI, swing: 0 };
  for (const pointerType of ['touch', 'pen', 'mouse']) {
    const { ctrl, skipLog, read } = playEpisodes(t, '532', 'globe', { playable: p => p && hit, animated: true });
    const canvas = new EventTarget();
    skipLog.attachGestureCapture({ patternEl: canvas });
    const send = type => canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, pointerType, clientX: 0, clientY: 0 }));
    assert.equal(ctrl.playAt(null, 1), false);
    assert.equal(hasHand(read()), false);
    send('pointerdown'); send('pointerup');
    assert.ok(ctrl.playAt(hit.p, 1));
    const tap = read();
    assert.equal(tap.act, 'play-gen');
    assert.ok(tap.acts.includes('drag'), pointerType);
    assert.equal(hasHand(tap), true);
    ctrl.pausePattern();
    assert.equal(hasHand(read()), true, 'Space stops the generator');
    ctrl.pausePattern();
    assert.equal(ctrl.isPrintPaused(), true);
    assert.equal(read().act, 'print-pause');
    ctrl.pausePattern();
    assert.equal(ctrl.isPrintPaused(), false, 'next Space resumes the paused animation');
    assert.equal(read().act, 'print-pause');
  }
});

test('togglePrintPaused and #anim-pause sync stay independent of plane Play across prints and decomposing', () => {
  const attrs = {};
  const animBtn = {
    hidden: true,
    title: '',
    setAttribute(k, v) { attrs[k] = v; },
    getAttribute(k) { return attrs[k]; },
  };
  let m = makeModel(parseSignature('3333'));
  let animated = true;
  let shown = true;
  let decomposing = false;
  const holds = [];
  const events = [];
  let addrCalls = 0;
  const ctrl = createPlayController({
    ...playState(() => m, {
      getChartKind: () => 'disc',
      isDecomposing: () => decomposing,
    }),
    getSphereChart: () => 'globe',
    getWeave: () => null,
    getWeaveOpts: () => ({ W0: 0.055 }),
    isFluidy: () => true,
    isRosette: () => false,
    isFrieze: () => false,
    activeEuclidChart: () => 'plane',
    isShown2: () => shown,
    isCovered: () => false,
    isStill: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => {},
    resetHome: () => {},
    getSkipLog: () => ({ recordEvent: (op, d) => events.push([op, d.to]), recordAction() {}, recordPlayControl() {} }),
    getGoBtn: () => null,
    getAnimPauseBtn: () => animBtn,
    isAnimatedPrint: () => animated,
    onPrintPause: (on) => holds.push(on),
    orderAt: () => 3,
    playable: () => null,
    moveStep: () => {},
    movePattern: () => {},
    turnPattern: () => {},
    fenceFlat: () => false,
    settleAll: () => {},
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => { addrCalls++; },
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => ({ classes: [], lmin: 0 }),
  });

  ctrl.syncAnimPause();
  assert.equal(animBtn.hidden, false);
  assert.equal(attrs['aria-pressed'], 'false');
  assert.equal(attrs['aria-label'], 'Pause animation');

  // Toggle while plane is moving: plane keeps moving, print pauses and resumes independently.
  assert.equal(ctrl.goOn(true), true);
  assert.equal(ctrl.togglePrintPaused(), true);
  assert.equal(ctrl.isPrintPaused(), true);
  assert.ok(ctrl.getPlay() && ctrl.getPlay().kind === 'go', 'pausing print does not stop plane Play');
  assert.equal(attrs['aria-pressed'], 'true');
  assert.equal(attrs['aria-label'], 'Resume animation');

  // Stopping and restarting plane Play preserves printPaused state.
  ctrl.goOn(false);
  assert.equal(ctrl.isPrintPaused(), true);
  assert.equal(ctrl.goOn(true), true);
  assert.equal(ctrl.isPrintPaused(), true, 'starting plane Play does not override printPaused');

  // Space stops plane Play first, then resumes paused print on next press without starting plane Play.
  ctrl.pausePattern();
  assert.equal(ctrl.getPlay(), null);
  assert.equal(ctrl.isPrintPaused(), true);
  ctrl.pausePattern();
  assert.equal(ctrl.getPlay(), null);
  assert.equal(ctrl.isPrintPaused(), false);
  assert.equal(attrs['aria-pressed'], 'false');

  // Still works when decomposing is on (pattern visible beside cuts panel).
  decomposing = true;
  assert.equal(ctrl.togglePrintPaused(), true);
  assert.equal(ctrl.isPrintPaused(), true);
  ctrl.pausePattern();
  assert.equal(ctrl.isPrintPaused(), false);
  decomposing = false;

  // Hidden and unavailable on static prints and bad orbifolds.
  animated = false;
  ctrl.syncAnimPause();
  assert.equal(animBtn.hidden, true);
  assert.equal(ctrl.togglePrintPaused(), false);

  animated = true;
  m = makeModel(parseSignature('23'));
  ctrl.syncAnimPause();
  assert.equal(animBtn.hidden, true);
  assert.equal(ctrl.togglePrintPaused(), false);

  assert.deepEqual(holds, [true, false, true, false]);
  assert.ok(addrCalls >= 4);
  assert.deepEqual(
    events.filter(([op]) => op === 'print-pause'),
    [['print-pause', 'on'], ['print-pause', 'off'], ['print-pause', 'on'], ['print-pause', 'off']],
  );
});

test('Play motion catches a sideways reversal even when the cadence and stride never change', () => {
  const m = createPlayMotion('start', 1);
  m.sample(20, true, tx(0.02));
  m.sample(20, true, tx(0.02));
  m.sample(20, true, tx(-0.02));
  assert.ok(Math.abs(m.summary().maxSide - 1) < 1e-8);
  assert.ok(Math.abs(m.summary().maxAccel - 100) < 1e-8);
  assert.ok(Math.abs(m.summary().maxJerk - 5000) < 1e-8);
  const steady = createPlayMotion('hand', 1, Math.PI / 2, { x: -1 });
  for (const dt of [17, 8, 24, 10]) steady.sample(dt, false, tx(-dt / 1000));
  assert.ok(steady.summary().maxSide < 1e-12 && steady.summary().maxJerk < 1e-8);
});

const uhpStarts = ['0_-0.458851268_2.4039744378_-1.1364214931', '0_1.3780400638_2.0027815196_-1.1368390351'];
test('24∞ half-plane Play measures the approach, the join and the next approach after a hand', () => {
  for (const view of uhpStarts) {
    const log = [];
    const rig = makePageRig('24i', { chartKind: 'uhp', skipLog: { recordEvent() {}, recordPlayMotion: (detail) => log.push(detail) } });
    assert.ok(applyView(rig.m, view));
    rig.ctrl.goOn();
    let peak = 0;
    for (let i = 0; i < 600; i++) {
      if (i === 250) {
        rig.setHand(true); rig.ctrl.handOnPlay(); rig.moveStep({ S: tx(0.42) }); rig.popLastS();
      }
      if (i === 256) rig.setHand(false);
      assert.ok(rig.ctrl.stepPlay(i * 1000 / 60, 1000 / 60));
      const S = rig.popLastS();
      if (i < 250) {
        const r = Math.hypot(S[2], S[5]);
        peak = Math.max(peak, 60 * Math.abs(S[2]) * Math.asinh(r) / r);
      }
    }
    assert.deepEqual(log.map(s => s.kind), ['start', 'hand']);
    assert.deepEqual(log[1], rig.ctrl.playSummary().motion);
    assert.ok(Math.abs(log[0].maxSide - peak) < 1e-8);
    // Before the change these peaked at 2.745 and 1.739 sideways and 877 and 756 units/s³.
    assert.ok(peak > 0 && log.every(s => s.maxSide < 0.85 && s.maxAccel < 3 && s.maxJerk < 25), JSON.stringify(log));
    assert.ok(rig.ctrl.getPlay().lap && cuspDepth(rig.m) < UPRIGHT.DEEP);
  }
});

test('a hand during an approach steers out of the old plan, then takes a fresh line even on a very short drag', () => {
  for (const view of uhpStarts) for (const hold of [0, 5, 26]) {
    const rig = makePageRig('24i', { chartKind: 'uhp' });
    assert.ok(applyView(rig.m, view));
    rig.ctrl.goOn();
    const q = rig.ctrl.getPlay(), dt = 1000 / 60, touch = Math.round(q.lead.ms * 0.42 / dt);
    const meter = createPlayMotion('start', q.v);
    for (let i = 0; i < 450; i++) {
      if (i === touch) rig.setHand(true);
      if (i >= touch && i <= touch + hold) {
        rig.ctrl.handOnPlay();
        rig.moveStep({ S: tx(-0.2 / (hold + 1)) });
        rig.popLastS();
        assert.ok(!q.lead && q.resync);
      }
      if (i === touch + hold) rig.setHand(false);
      assert.ok(rig.ctrl.stepPlay(i * dt, dt) && !q.blocked);
      meter.sample(dt, !!q.lead, rig.popLastS());
    }
    assert.ok(q.lap && !q.lead && q.anew === 1);
    assert.ok(meter.summary().maxJerk < 65, JSON.stringify(meter.summary()));
  }
});

test('every Play slide, spin and turn eases from the current picture to the requested pace, even at uneven frame intervals', () => {
  for (const entry of FAMOUS.entries) {
    const sig = entry.ascii || entry.id || entry.sig, m = makeModel(parseSignature(sig));
    if (m.kind === 'B') continue;
    for (const chartKind of m.kind === 'H' ? CHARTS : ['disc']) {
      const { ctrl } = makePageRig(sig, { chartKind, angle: defaultUhpAngle(m) });
      ctrl.goOn(true);
      const q = ctrl.getPlay(), msg = sig + ' ' + chartKind;
      let t = 0;
      while (q.lead && t < 12000) {
        t += 1000 / 60;
        assert.ok(ctrl.stepPlay(t, 1000 / 60) && q.done === 0, msg);
      }
      assert.ok(!q.lead, msg);
      let last = 0;
      for (let i = 0; i < 36; i++) {
        const dt = [1000 / 120, 21, 11, 1000 / 60, 24][i % 5], before = q.done;
        t += dt;
        assert.ok(ctrl.stepPlay(t, dt), msg);
        const speed = (q.done - before) * 1000 / dt / q.v;
        assert.ok(speed > 0 && speed >= last - 1e-9 && speed <= 1 + 1e-9, msg);
        if (!i) assert.ok(speed < 0.01, msg);
        last = speed;
      }
      assert.ok(Math.abs(last - 1) < 1e-9, msg);
    }
  }
});

test('a high half-plane cusp descends first and rejoins a circuit, from either side or head-on', () => {
  for (const sig of ['23i', '2ii', 'iii', '24i', '25i', '*23i']) for (const side of [-0.3, 0, 0.3]) for (const rate of [1, 4]) {
    const angle = defaultUhpAngle(makeModel(parseSignature(sig)));
    const { ctrl, m } = makePageRig(sig, { chartKind: 'uhp', angle });
    const F = frameAt(ORIGIN, [-Math.sin(angle), -Math.cos(angle), 0]);
    for (let k = 0; k < 16; k++) { shift(m, mul(F, mul(tx(0.25), inv(F)))); settle(m); }
    shift(m, tx(side)); settle(m);
    const depth = cuspDepth(m), msg = sig + ' ' + side + ' ×' + rate;
    ctrl.setPath({ rate }); ctrl.goOn(true);
    const q = ctrl.getPlay();
    assert.ok(depth > CUSP_DEPTH_MAX && q.descent, msg);
    let t = 0;
    for (let i = 0; i < 1400 && (!q.len || q.lead || q.measuring); i++) {
      const dt = [1000 / 120, 11, 21, 1000 / 60, 24][i % 5];
      t += dt;
      assert.ok(ctrl.stepPlay(t, dt) && !q.blocked && cuspDepth(m) <= depth + 1e-8, msg);
    }
    const s = ctrl.playSummary().motion;
    assert.ok(q.lap && !q.lead && !q.measuring && cuspDepth(m) < UPRIGHT.DEEP, msg);
    assert.ok(s.kind === 'descent' && s.maxSide < 1.2 && s.maxJerk < 90, msg + JSON.stringify(s));
  }
});

test('goLine Disc & Klein filters candidate closed geodesics by cuspReach <= UPRIGHT.DEEP and falls back only when none qualify', () => {
  // Build a wider weave on 24i containing both deep (reach > 1.5) and safe (reach <= 1.5) classes
  const m0 = makeModel(parseSignature('24i'));
  shift(m0, mul(rot(Math.PI / 2), mul(tx(-1.9), rot(-Math.PI / 2))));
  settle(m0);
  const wide = weave(m0, null, { W0: 0.055, simple: false, CUT: 3.5, FADE0: 3.4 });
  const reach = cuspReach(m0, wide);
  const deepIdx = [];
  const safeIdx = [];
  for (let k = 0; k < wide.classes.length; k++) {
    if (reach[k] > UPRIGHT.DEEP) deepIdx.push(k);
    else safeIdx.push(k);
  }
  assert.ok(deepIdx.length > 0 && safeIdx.length > 0, '24i wider weave has both deep and safe classes');

  // Force shortest class to appear deep while keeping a longer class safe: goLine must pick the safe class
  const shortestSafeK = safeIdx.reduce((a, b) => (wide.classes[a].len <= wide.classes[b].len ? a : b));
  const shortestSafeLen = wide.classes[shortestSafeK].glide ? 2 * wide.classes[shortestSafeK].len : wide.classes[shortestSafeK].len;
  // Build a synthetic weave whose shortest class has reach > 1.5 by dropping classes shorter than deepIdx[0]
  // except keeping deepIdx[0] (shortest) and safe classes longer than deepIdx[0]
  const deepK = deepIdx[0];
  const deepLen = wide.classes[deepK].glide ? 2 * wide.classes[deepK].len : wide.classes[deepK].len;
  const filteredWeave = (mod) => {
    const at = encode(mod);
    const keepSafeK = safeIdx.find((k) => {
      const len = wide.classes[k].glide ? 2 * wide.classes[k].len : wide.classes[k].len;
      return len > deepLen + 0.05;
    });
    assert.ok(keepSafeK !== undefined);
    // Keep all classes in W but drop lines shorter than deepK by setting huge len on shorter ones
    const patched = {
      ...wide,
      classes: wide.classes.map((c, k) => {
        if (k === deepK) return c;
        const len = c.glide ? 2 * c.len : c.len;
        if (len < deepLen + 0.05 && reach[k] <= UPRIGHT.DEEP) return { ...c, len: 99, glide: false };
        return c;
      }),
    };
    return { W: patched, at };
  };

  for (const ch of ['disc', 'klein']) {
    const rig = makePageRig('24i', { chartKind: ch, weaveOverride: filteredWeave });
    shift(rig.m, mul(rot(Math.PI / 2), mul(tx(-1.9), rot(-Math.PI / 2))));
    settle(rig.m);
    const picked = rig.ctrl.goLine({ uncached: true });
    assert.ok(picked && picked.F && picked.len > 0, `${ch}: goLine returned valid line`);
    assert.ok(picked.len > deepLen + 1e-4, `${ch}: goLine skipped deep class (${deepLen.toFixed(3)}) and picked safe (${picked.len.toFixed(3)})`);
  }

  // When NO line passes UPRIGHT.DEEP, goLine falls back cleanly rather than returning null.
  const fbRig = makePageRig('24i', { chartKind: 'disc', weaveOverride: (mod) => ({ W: wide, at: encode(mod) }) });
  shift(fbRig.m, mul(rot(Math.PI / 2), mul(tx(-1.9), rot(-Math.PI / 2))));
  settle(fbRig.m);
  const savedDeep = UPRIGHT.DEEP;
  let fb = null;
  try {
    UPRIGHT.DEEP = -10;
    fb = fbRig.ctrl.goLine({ uncached: true });
  } finally {
    UPRIGHT.DEEP = savedDeep;
  }
  assert.ok(fb && fb.F && Math.abs(fb.len - Math.min(deepLen, shortestSafeLen)) < 1e-4, 'fallback picks shortest available geodesic when none pass DEEP');
});

test('24i Disc & Klein proactively avoid cusp without blocked stops, sideways snaps, or speed surges', () => {
  for (const ch of ['disc', 'klein']) {
    // 1. Starting Play already deep near cusp (dy = 2.2, cuspDepth ~ 1.85)
    {
      const rig = makePageRig('24i', { chartKind: ch });
      shift(rig.m, mul(rot(Math.PI / 2), mul(tx(-2.2), rot(-Math.PI / 2))));
      settle(rig.m);
      assert.equal(rig.ctrl.goOn(true), true);
      let t = 0;
      let maxD = cuspDepth(rig.m);
      let maxStep = 0;
      let maxJumpDeg = 0;
      let prevDx = 0;
      let prevDy = 0;
      for (let i = 0; i < 240; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
        const q = rig.ctrl.getPlay();
        assert.equal(q.blocked, 0);
        const d = cuspDepth(rig.m);
        if (d > maxD) maxD = d;
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (sl > maxStep) maxStep = sl;
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
      assert.ok(maxD < CUSP_DEPTH_MAX, `${ch} 24i deep start stayed below CUSP_DEPTH_MAX (${maxD.toFixed(3)})`);
      assert.ok(maxStep < 0.015, `${ch} 24i deep start avoided speed surge (${maxStep.toFixed(4)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 24i deep start stayed smooth (${maxJumpDeg.toFixed(2)} deg)`);
    }

    // 2. Deliberately aiming Play into 24i cusp triggers proactive smooth lookahead avoidance before 2.0
    {
      const rig = makePageRig('24i', { chartKind: ch });
      assert.equal(rig.ctrl.goOn(true), true);
      const q = rig.ctrl.getPlay();
      const Fup = frameAt(ORIGIN, [0, 1, 0]);
      const Fdn = frameAt(ORIGIN, [0, -1, 0]);
      const d0 = cuspDepth(rig.m);
      shift(rig.m, mul(Fup, mul(tx(0.1), inv(Fup))));
      const dUp = cuspDepth(rig.m);
      shift(rig.m, mul(Fup, mul(tx(-0.1), inv(Fup))));
      const Faim = dUp > d0 ? Fup : Fdn;
      q.F = Faim;
      q.Fi = inv(Faim);
      q.lap = null;

      let t = 0;
      let maxD = cuspDepth(rig.m);
      let sawAvoid = false;
      let maxJumpDeg = 0;
      let prevDx = 0;
      let prevDy = 0;
      for (let i = 0; i < 240; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
        const cur = rig.ctrl.getPlay();
        assert.equal(cur.blocked, 0);
        if (cur.blend) sawAvoid = true;
        const d = cuspDepth(rig.m);
        if (d > maxD) maxD = d;
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
      assert.equal(sawAvoid, true, `${ch} 24i aim-cusp activated smooth blend avoidance`);
      assert.ok(maxD < CUSP_DEPTH_MAX - 0.1, `${ch} 24i aim-cusp turned away well before limit (${maxD.toFixed(3)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 24i aim-cusp turned smoothly (${maxJumpDeg.toFixed(2)} deg/frame)`);
    }

    // 3. User dragging into 24i cusp adjusts Play smoothly on release with blocked === 0
    {
      const rig = makePageRig('24i', { chartKind: ch });
      assert.equal(rig.ctrl.goOn(true), true);
      let t = 0;
      for (let i = 0; i < 15; i++) { t += 16.67; rig.ctrl.stepPlay(t, 16.67); }
      rig.setHand(true);
      for (let i = 0; i < 24; i++) {
        const sc = scene(rig.m, 3.6, { cache: false });
        const nearest = (sc.ideal || []).slice().sort((a, b) => a.X[2] - b.X[2])[0];
        const a = Math.atan2(nearest.X[1], nearest.X[0]);
        const Fdrag = rot(a + Math.PI);
        rig.ctrl.handOnPlay();
        rig.moveStep({ S: mul(Fdrag, mul(tx(0.08), inv(Fdrag))), F: Fdrag, d: 0.04 });
        t += 16.67;
        rig.ctrl.stepPlay(t, 16.67);
      }
      rig.setHand(false);
      let maxJumpDeg = 0;
      let maxStep = 0;
      let prevDx = 0;
      let prevDy = 0;
      for (let i = 0; i < 240; i++) {
        rig.popLastS();
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
        const cur = rig.ctrl.getPlay();
        assert.equal(cur.blocked, 0);
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (sl > maxStep) maxStep = sl;
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
      assert.ok(maxStep < 0.015, `${ch} 24i post-drag step stayed controlled (${maxStep.toFixed(4)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 24i post-drag heading stayed smooth (${maxJumpDeg.toFixed(2)} deg/frame)`);
    }
  }
});

test('25i Play (Disc, Klein, UHP) and 2*i / 2*ii / 22*i Klein Play stay unstuck with smooth cusp avoidance', () => {
  // 25i across Disc, Klein, UHP after dragging toward a cusp
  for (const ch of ['disc', 'klein', 'uhp']) {
    const rig = makePageRig('25i', { chartKind: ch });
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    for (let i = 0; i < 20; i++) { t += 16.67; assert.equal(rig.ctrl.stepPlay(t, 16.67), true); }
    rig.setHand(true);
    for (let i = 0; i < 24; i++) {
      const sc = scene(rig.m, 3.6, { cache: false });
      const nearest = (sc.ideal || []).slice().sort((a, b) => a.X[2] - b.X[2])[0];
      const a = Math.atan2(nearest.X[1], nearest.X[0]);
      const Fdrag = rot(a + Math.PI);
      rig.ctrl.handOnPlay();
      rig.moveStep({ S: mul(Fdrag, mul(tx(0.08), inv(Fdrag))), F: Fdrag, d: 0.04 });
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
    }
    rig.setHand(false);
    let maxStep = 0;
    let maxJumpDeg = 0;
    let prevDx = 0;
    let prevDy = 0;
    for (let i = 0; i < 240; i++) {
      rig.popLastS();
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      const q = rig.ctrl.getPlay();
      assert.equal(q.blocked, 0);
      if (ch !== 'uhp') {
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (sl > maxStep) maxStep = sl;
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
    }
    if (ch !== 'uhp') {
      assert.ok(maxStep < 0.015, `${ch} 25i step stayed smooth (${maxStep.toFixed(4)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 25i heading stayed smooth (${maxJumpDeg.toFixed(2)} deg/frame)`);
    }
  }

  // 2*i (frieze) even with chartKind 'klein' plays cleanly
  {
    const rig = makePageRig('2*i', { chartKind: 'klein' });
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    for (let i = 0; i < 60; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      assert.equal(rig.ctrl.getPlay().blocked, 0);
    }
  }

  // Hyperbolic cusped mirror orbifolds 2*ii and 22*i in Klein mode (including aim-cusp & drag)
  for (const sig of ['2*ii', '22*i']) {
    const rig = makePageRig(sig, { chartKind: 'klein' });
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    for (let i = 0; i < 120; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      assert.equal(rig.ctrl.getPlay().blocked, 0);
      assert.ok(cuspDepth(rig.m) < CUSP_DEPTH_MAX);
    }
    rig.setHand(true);
    for (let i = 0; i < 16; i++) {
      const sc = scene(rig.m, 3.6, { cache: false });
      const nearest = (sc.ideal || []).slice().sort((a, b) => a.X[2] - b.X[2])[0];
      if (!nearest) break;
      const a = Math.atan2(nearest.X[1], nearest.X[0]);
      const Fdrag = rot(a + Math.PI);
      rig.ctrl.handOnPlay();
      rig.moveStep({ S: mul(Fdrag, mul(tx(0.08), inv(Fdrag))), F: Fdrag, d: 0.04 });
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
    }
    rig.setHand(false);
    for (let i = 0; i < 120; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      assert.equal(rig.ctrl.getPlay().blocked, 0);
      assert.ok(cuspDepth(rig.m) < CUSP_DEPTH_MAX);
    }
  }
});

test('C2: hyperbolic Stop -> Play without drag preserves live heading across symmetrical reflections (e.g. 433)', () => {
  const { ctrl } = makeControllerFor('433');
  assert.equal(ctrl.goOn(true), true);
  let t = 0;
  for (let i = 0; i < 45; i++) {
    t += 16.67;
    assert.equal(ctrl.stepPlay(t, 16.67), true);
  }
  const beforeStop = ctrl.playSummary();
  assert.ok(beforeStop && Number.isFinite(beforeStop.dirDeg));
  ctrl.stopPlay();
  assert.equal(ctrl.goOn(true), true);
  const afterResume = ctrl.playSummary();
  assert.ok(afterResume && Number.isFinite(afterResume.dirDeg));
  const diff = Math.abs(((afterResume.dirDeg - beforeStop.dirDeg + 540) % 360) - 180);
  assert.ok(diff < 5, `resumed Play heading ${afterResume.dirDeg} must match pre-stop heading ${beforeStop.dirDeg} (diff=${diff})`);
});

test('Play pressed, stopped and pressed again goes the way it went, where the stop tells the picture from another tile (433, ∗433)', () => {
  // His note of Tue 8 Dec 2026, 13:35, on 433: "Every time I press play and stop, it starts scrolling in a different
  // direction". The page settles the picture when Play stops: it is then told from the tile under the middle, other
  // numbers for the same picture. The line Play stopped on was kept with the numbers of before that, and was let go
  // as soon as the two differed. On this rig the stop settles as the page's does (the rig of 'C2' above never moves).
  for (const sig of ['433', '*433']) {
    const rig = makePageRig(sig);
    const dirs = [];
    let t = 0, retold = 0;
    for (let k = 0; k < 5; k++) {
      assert.equal(rig.ctrl.goOn(true), true, `${sig}: press ${k + 1}`);
      const set = rig.ctrl.playSummary().dirDeg;
      assert.ok(Number.isFinite(set), `${sig}: a heading at press ${k + 1}`);
      dirs.push(set);
      for (let i = 0; i < 110; i++) { t += 16.67; assert.equal(rig.ctrl.stepPlay(t, 16.67), true); }
      const root = rig.m.st.root, view = rig.m.st.view.slice();
      rig.ctrl.stopPlay();
      if (rig.m.st.root !== root || rig.m.st.view.some((v, i) => Math.abs(v - view[i]) > 1e-9)) retold++;
    }
    // (the premise: at some stop the picture was told anew; else this test says nothing)
    assert.ok(retold >= 1, `${sig}: no stop told the picture from another tile (${retold})`);
    const spread = Math.max(...dirs.map((d) => Math.abs(((d - dirs[0] + 540) % 360) - 180)));
    assert.ok(spread < 1, `${sig}: the headings of five presses ${dirs.join(', ')} (${retold} of the stops told the picture anew)`);
    // The line Play goes on is a closed line of the picture as it stands: one whole length on, the picture is the one
    // it was (told by the same tile and the same numbers, once settled). So after the stops, where the line of
    // before is taken up; and so after the page has moved the picture between a stop and a press by a step that is
    // no hand's: the line of the stop is then no line of this picture, and Play has to look anew.
    const lap = (what) => {
      assert.equal(rig.ctrl.goOn(true), true, `${sig}, ${what}: a press`);
      const len = rig.ctrl.getPlay().len;
      rig.ctrl.stopPlay();
      const was = { root: rig.m.st.root, view: rig.m.st.view.slice() };
      assert.equal(rig.ctrl.goOn(true, len), true, `${sig}, ${what}: a press for one length`);
      let n = 0;
      while (rig.ctrl.getPlay() && n++ < 20000) { t += 16.67; rig.ctrl.stepPlay(t, 16.67); }
      const off = Math.max(...was.view.map((v, i) => Math.abs(v - rig.m.st.view[i])));
      assert.ok(len > 0.5 && !rig.ctrl.getPlay() && rig.m.st.root === was.root && off < 1e-6,
        `${sig}, ${what}: one length of Play's line (${len.toFixed(4)}) on, the picture is not the one it was (told from tile ${rig.m.st.root}, it was ${was.root}; its numbers ${off.toExponential(1)} off; ${n} steps)`);
    };
    lap('after five stops');
    const co = Math.cos(0.65), si = Math.sin(0.65);
    rig.moveStep({ S: [co, -si, 0, si, co, 0, 0, 0, 1] });
    lap('after the page turned the picture between a stop and a press');
    // a hand on the picture between a stop and a press: the line is let go, and Play looks for its line anew
    rig.ctrl.handOnPlay();
    assert.equal(rig.ctrl.goOn(true), true);
    assert.ok(Number.isFinite(rig.ctrl.playSummary().dirDeg), `${sig}: a heading after a hand`);
    rig.ctrl.stopPlay();
  }
});

test('at a pace of its card, and the other way, Play pressed again goes the way it went; a pace set between two presses or while the slide goes keeps the line, and the other way turns the slide round on that line (433)', () => {
  // The same note (Tue 8 Dec 2026, 13:35), at the paces of the card under the Play key held (his note of Wed 9 Dec
  // 2026, 13:41, took them to sixteen times). Until Wed 9 Dec the line of a stop was taken up only at the page's own
  // pace, and any change of the path let it go, also under a slide that went on: at four times, or after the slider
  // had been touched, 433 set out a new way at each press.
  const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const run = (rig, clock, n = 110) => { for (let i = 0; i < n; i++) { clock.t += 16.67; assert.equal(rig.ctrl.stepPlay(clock.t, 16.67), true); } };
  const heading = (rig) => computePlayDirDeg(rig.ctrl.getPlay(), 'H');
  /** Stop, and whether the stop told the picture anew. */
  const stop = (rig) => { const root = rig.m.st.root, view = rig.m.st.view.slice(); rig.ctrl.stopPlay(); return rig.m.st.root !== root || rig.m.st.view.some((v, i) => Math.abs(v - view[i]) > 1e-9); };
  /** One whole length of the line Play is on: the picture is then the one it was. */
  const lap = (rig, clock, what) => {
    assert.equal(rig.ctrl.goOn(true), true, `${what}: a press`);
    const len = rig.ctrl.getPlay().len;
    rig.ctrl.stopPlay();
    const was = { root: rig.m.st.root, view: rig.m.st.view.slice() };
    assert.equal(rig.ctrl.goOn(true, len), true, `${what}: a press for one length`);
    let n = 0;
    while (rig.ctrl.getPlay() && n++ < 20000) { clock.t += 16.67; rig.ctrl.stepPlay(clock.t, 16.67); }
    const off = Math.max(...was.view.map((v, i) => Math.abs(v - rig.m.st.view[i])));
    assert.ok(len > 0.5 && !rig.ctrl.getPlay() && rig.m.st.root === was.root && off < 1e-6,
      `${what}: one length of Play's line (${len.toFixed(4)}) on, the picture is not the one it was (told from tile ${rig.m.st.root}, it was ${was.root}; its numbers ${off.toExponential(1)} off; ${n} steps)`);
  };

  // (1) five presses at a pace that is not the page's own, and the other way
  for (const rate of [4, 0.25, -1, -16]) {
    const rig = makePageRig('433'), clock = { t: 0 }, dirs = [];
    rig.ctrl.setPath({ rate, dir: null }, true);
    let retold = 0;
    for (let k = 0; k < 5; k++) {
      assert.equal(rig.ctrl.goOn(true), true, `rate ${rate}: press ${k + 1}`);
      dirs.push(heading(rig));
      run(rig, clock, Math.abs(rate) < 1 ? 440 : Math.abs(rate) > 4 ? 30 : 110);
      if (stop(rig)) retold++;
    }
    assert.ok(retold >= 1, `rate ${rate}: no stop told the picture from another tile`);
    const spread = Math.max(...dirs.map((d) => apart(d, dirs[0])));
    assert.ok(dirs.every(Number.isFinite) && spread < 1, `433 at ${rate} times the page's pace: the headings of five presses ${dirs.join(', ')} (${retold} of the stops told the picture anew)`);
    lap(rig, clock, `433 at ${rate} times`);
  }

  // (2) the path set between a stop and a press: a pace keeps the line; the other way is the same line, turned round
  {
    const flips = [];
    const rig = makePageRig('433', { onPlayDirFlip: (d) => flips.push(d) }), clock = { t: 0 };
    assert.equal(rig.ctrl.goOn(true), true);
    const h0 = heading(rig);
    run(rig, clock);
    assert.ok(stop(rig), 'the premise: the stop told the picture from another tile');
    rig.ctrl.setPath({ rate: 4, dir: null }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const h1 = heading(rig);
    run(rig, clock, 30);
    stop(rig);
    rig.ctrl.setPath({ rate: -4, dir: null }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const h2 = heading(rig);
    run(rig, clock, 30);
    stop(rig);
    rig.ctrl.setPath({ rate: 1, dir: null }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const h3 = heading(rig);
    rig.ctrl.stopPlay();
    assert.ok(apart(h1, h0) < 1 && apart(h2, h0 + 180) < 1 && apart(h3, h0) < 1,
      `433, the path set between presses: at the page's pace ${h0}, then at four times ${h1} (the same), then the other way ${h2} (a half turn from it), then the page's own again ${h3} (as at first)`);
    // (the page's record of Play's headings, which the telemetry sends as "play-dir-flip": a way the visitor has
    // changed himself is no flip)
    assert.equal(flips.length, 0, `433: the visitor's own "the other way" was recorded as ${flips.length} flips of Play's heading (${flips.map((d) => d.deltaDeg).join(', ')})`);
    lap(rig, clock, '433, after the path was set between presses');
  }

  // (4) the record of Play's headings is not blind across a stop that tells the picture anew. Where the line of a
  // stop is lost with nothing having moved the picture (here: taken away, as a page that forgets it would), Play
  // looks anew, and on 433 it sets out another way; the record then says so. Until Wed 9 Dec 2026 the record kept
  // the picture's numbers of before the stop settled them, found other numbers at the press, took the picture for
  // moved and said nothing: this fault never showed in it.
  {
    const flips = [];
    const rig = makePageRig('433', { onPlayDirFlip: (d) => flips.push(d) }), clock = { t: 0 };
    const turns = [];
    let retold = 0;
    for (let k = 0; k < 4; k++) {
      assert.equal(rig.ctrl.goOn(true), true);
      const h = heading(rig);
      run(rig, clock);
      if (stop(rig)) retold++;
      rig.ctrl.clearPlay();                                                  // (the line of the stop is gone; the picture stands as it stood)
      assert.equal(rig.ctrl.goOn(true), true);
      turns.push(apart(heading(rig), h));
      rig.ctrl.stopPlay();
      rig.ctrl.clearPlay();
    }
    const big = turns.filter((d) => d > 20).length;
    // (the premise: without the line of the stop, 433 does set out another way; if a later change makes the search
    // itself come out the same from every tile, this case says nothing any more and wants another surface)
    assert.ok(retold >= 1 && big >= 1, `433: the premise: the search set out another way at none of four presses (turns ${turns.map((d) => d.toFixed(1)).join(', ')}; ${retold} stops told the picture anew)`);
    assert.equal(flips.length, big, `433: ${big} presses set out another way with nothing between (turns ${turns.map((d) => d.toFixed(1)).join(', ')}), and the record of headings holds ${flips.length} flips`);
  }

  // (5) in the half-plane a slide is not turned round (play-path.js, pathCan: its slide is the chart's own, up an
  // upright line), and neither is the line of a stop: a path that says "the other way" leaves it as it is, and the
  // press after it goes on at once, with no turn of the picture to head the line up again
  {
    const rig = makePageRig('433', { chartKind: 'uhp' }), clock = { t: 0 };
    assert.equal(rig.ctrl.goOn(true), true);
    let n = 0;
    while (rig.ctrl.getPlay() && rig.ctrl.getPlay().lead && n++ < 2000) { clock.t += 16.67; rig.ctrl.stepPlay(clock.t, 16.67); }
    run(rig, clock, 60);
    const h0 = heading(rig);
    stop(rig);
    rig.ctrl.setPath({ rate: -1, dir: null }, true);
    assert.equal(rig.ctrl.goOn(true), true);
    const q = rig.ctrl.getPlay(), h1 = heading(rig);
    assert.ok(Number.isFinite(h0) && !q.lead && apart(h1, h0) < 1,
      `433 in the half-plane, "the other way" set between a stop and a press: it went ${h0}, now ${h1}${q.lead ? `, after a turn of the picture (${q.lead.ms} ms)` : ''}`);
    // (and under the slide that goes on: the path's sense set back and forth leaves the slide going up its line)
    run(rig, clock, 10);
    rig.ctrl.setPath({ rate: 1, dir: null }, true);
    run(rig, clock, 10);
    const h2 = heading(rig);
    rig.ctrl.setPath({ rate: -2, dir: null }, true);
    run(rig, clock, 10);
    const h3 = heading(rig);
    assert.ok(apart(h2, h0) < 1 && apart(h3, h0) < 1 && !rig.ctrl.getPlay().lead,
      `433 in the half-plane, the path's sense set under a slide that goes on: it went ${h0}, then ${h2}, then ${h3}`);
    rig.ctrl.stopPlay();
  }

  // (3) the path set while the slide goes on, on a line taken up from a stop: a pace keeps the line and changes the
  // pace; the other way turns the slide round on that line
  {
    const rig = makePageRig('433'), clock = { t: 0 };
    assert.equal(rig.ctrl.goOn(true), true);
    run(rig, clock);
    assert.ok(stop(rig), 'the premise: the stop told the picture from another tile');
    assert.equal(rig.ctrl.goOn(true), true);
    run(rig, clock, 20);
    const h0 = heading(rig), v0 = rig.ctrl.getPlay().v;
    rig.ctrl.setPath({ rate: 2, dir: null }, true);
    run(rig, clock, 20);
    const h1 = heading(rig), v1 = rig.ctrl.getPlay().v;
    rig.ctrl.setPath({ rate: -2, dir: null }, true);
    run(rig, clock, 20);
    const h2 = heading(rig), v2 = rig.ctrl.getPlay().v;
    assert.ok(apart(h1, h0) < 1 && apart(h2, h0 + 180) < 1 && Math.abs(v1 / v0 - 2) < 1e-9 && Math.abs(v2 / v0 - 2) < 1e-9,
      `433, the path set under a slide that goes on: it went ${h0}; at twice the pace ${h1} (the same; ${(v1 / v0).toFixed(3)} times as fast); the other way ${h2} (a half turn from it; ${(v2 / v0).toFixed(3)} times as fast)`);
    // The slide turned round goes on past two lengths of its line, and at every step the picture moves by Play's own
    // step and by nothing else: the cone points near the middle are those of the step before, moved by that step.
    // (The lap that was running when the slide was turned ends a whole length from where it began, which the
    // slide, going back, never reaches: a lap kept would set the picture there.)
    const near = () => scene(rig.m, 3.2, { cache: false }).cones.filter((c) => !c.port && c.p[2] < Math.cosh(2.6)).map((c) => [c.f, c.p[0], c.p[1], c.p[2]]);
    const len = rig.ctrl.getPlay().len, steps = Math.ceil((2.3 * len) / (rig.ctrl.getPlay().v * 0.01667));
    let worst = 0, seen = 0, at = -1, laps0 = rig.ctrl.getPlay().laps;
    rig.popLastS();
    for (let i = 0; i < steps; i++) {
      const before = near();
      clock.t += 16.67;
      assert.equal(rig.ctrl.stepPlay(clock.t, 16.67), true);
      const S = rig.popLastS();
      assert.ok(S, `433: a step of Play at step ${i}`);
      const after = near();
      for (const q of after) {
        if (q[3] > Math.cosh(1.4)) continue;
        let best = Infinity;
        for (const p of before) {
          if (p[0] !== q[0]) continue;
          const x = apply(S, [p[1], p[2], p[3]]);
          best = Math.min(best, Math.hypot(x[0] - q[1], x[1] - q[2], x[2] - q[3]));
        }
        seen++;
        if (best > worst) { worst = best; at = i; }
      }
    }
    assert.ok(seen > steps && rig.ctrl.getPlay().laps > laps0 && worst < 1e-6,
      `433, a slide turned round and gone on for ${steps} steps (2.3 lengths; ${rig.ctrl.getPlay().laps - laps0} laps told anew): the picture left the way of Play's own steps by ${worst.toExponential(1)} at step ${at} (${seen} cone points followed)`);
    stop(rig);
    lap(rig, clock, '433, after the path was set under a slide');
  }
});

test('Peirce Play pans smoothly sideways across all spherical orbifolds without stalling', () => {
  for (const sig of ['*225', '532', '*432', '222', '*332', '2*3', '55', '5x']) {
    const m = makeModel(parseSignature(sig));
    const pans = [];
    let t = 0;
    const ctrl = createPlayController({
      ...playState(() => m),
      getSphereChart: () => 'peirce',
      getWeave: () => null,
      getWeaveOpts: () => WEAVE,
      isFluidy: () => false,
      isRosette: () => false,
      isFrieze: () => false,
      activeEuclidChart: () => 'plane',
      isShown2: () => true,
      isStill: () => false,
      getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false }),
      getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
      resetGone: () => {},
      resetHome: () => {},
      getSkipLog: () => null,
      getGoBtn: () => null,
      orderAt: (f) => (m.st && m.st.orders && m.st.orders[f]) || 0,
      playable: () => null,
      moveStep: () => {},
      movePattern: (from, to) => pans.push({ from, to }),
      turnPattern: () => {},
      fenceFlat: () => false,
      settleAll: () => settle(m),
      panePush: () => {},
      refreshPreview: () => {},
      fluidMarkDirty: () => {},
      markDirty2: () => {},
      request: () => {},
      address: () => {},
      clearGlide: () => {},
      unslide: () => {},
      finishMoves: () => {},
    });
    const line = ctrl.goLine();
    assert.ok(line && line.pan && line.len === PEIRCE_PERIOD, `${sig} peirce goLine uses PEIRCE_PERIOD pan`);
    assert.equal(ctrl.goOn(true), true, `${sig} peirce goOn starts`);
    for (let i = 0; i < 20; i++) {
      t += 16.67;
      assert.equal(ctrl.stepPlay(t, 16.67), true, `${sig} peirce step ${i} stays active`);
    }
    assert.equal(pans.length, 20, `${sig} peirce emitted 20 pan steps`);
    assert.ok(pans.every((p) => p.to[0] < p.from[0] && Math.abs(p.to[1] - p.from[1]) < 1e-12), `${sig} peirce pans purely horizontally`);
    ctrl.stopPlay();
  }
});

test('UHP high-altitude cusp class (depth > 8.5 up to 12): stays placed, Play descends without stalling, and switching to Disc fences back to <= CUSP_DEPTH_MAX', () => {
  for (const sig of ['24i', '23i', '*iii', '*23i']) {
    const rig = makePageRig(sig, { chartKind: 'uhp' });
    // Scroll high up into the cusp past the old 8.5 ceiling (around depth ~10.5)
    const climb = frameAt(ORIGIN, [0, -1, 0]);
    for (let i = 0; i < 22; i++) {
      const S = mul(mul(climb, tx(0.5)), inv(climb));
      shift(rig.m, S);
      settle(rig.m);
    }
    fence(rig.m, 2.35, 2.35, CUSP_DEPTH_MAX_UHP);
    settle(rig.m);
    const dStart = cuspDepth(rig.m);
    assert.equal(placed(rig.m), true, `${sig} stays placed at high UHP depth=${dStart}`);
    assert.ok(dStart > 8.5 && dStart <= CUSP_DEPTH_MAX_UHP + 1e-6, `${sig} reached high UHP altitude ${dStart} (> 8.5, <= ${CUSP_DEPTH_MAX_UHP})`);

    // Play at high UHP altitude must not stall or climb past ceiling
    assert.equal(rig.ctrl.goOn(true), true, `${sig} UHP goOn starts at depth=${dStart}`);
    let t = 0;
    for (let i = 0; i < 30; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} UHP high-y Play step ${i} did not stall`);
      assert.equal(placed(rig.m), true, `${sig} UHP high-y Play step ${i} remains placed`);
    }
    const dAfterPlay = cuspDepth(rig.m);
    assert.ok(dAfterPlay <= dStart + 0.05 && dAfterPlay <= CUSP_DEPTH_MAX_UHP + 1e-6, `${sig} UHP Play kept depth bounded (${dStart.toFixed(2)} -> ${dAfterPlay.toFixed(2)})`);
    rig.ctrl.stopPlay();

    // Switching from high UHP y -> Disc fences back within disc CUSP_DEPTH_MAX cleanly
    for (let k = 0; k < 3; k++) {
      if (!fence(rig.m, 2.35, 2.35, CUSP_DEPTH_MAX)) break;
      settle(rig.m);
    }
    const dDisc = cuspDepth(rig.m);
    assert.equal(placed(rig.m), true, `${sig} placed after UHP -> Disc fence`);
    assert.ok(dDisc <= CUSP_DEPTH_MAX + 1e-4, `${sig} fenced down to Disc depth ${dDisc.toFixed(3)} <= ${CUSP_DEPTH_MAX}`);
  }
});

test('horizon generator clicks complete full symmetry turns without reversing across cusped and funnelled orbifolds (n-1213-110010)', () => {
  for (const sig of ['23i', '*23i', '24i', '33i', 'fii', '22f', '23f', '222f']) {
    const rig = makePageRig(sig, { chartKind: 'disc' });
    const feats = featuresOf(rig.m);
    const isMD = !!rig.m.st.mirrorDouble, nF = feats.length;
    const orderAt = (f) => (f < nF ? (feats[f] && (feats[f].kind === 'cone' || feats[f].kind === 'corner') && Number.isFinite(feats[f].order) ? feats[f].order : 0) : (!isMD && Number.isFinite((rig.m.st.corners || [])[f - nF]) ? rig.m.st.corners[f - nF] : 0));
    const sc = scene(rig.m, 4.5);
    const cones = sc.cones.slice();
    for (const c of sc.corners || []) {
      if (c.ideal) continue;
      cones.push({ f: isMD ? feats.find((x) => x.key === 'k' + c.k)?.i ?? nF + c.k : nF + c.k, p: c.p, port: true, corner: true });
    }
    const candidates = [];
    for (const c of cones) {
      if (c.port && !c.corner) continue;
      const n = orderAt(c.f);
      if (!(n >= 2)) continue;
      const far = Math.sinh(dist(ORIGIN, c.p)), total = (2 * Math.PI) / n;
      if (total * far <= PLAY.SWING_MAX && dist(ORIGIN, c.p) > 1.3) candidates.push({ kind: 'turn', p: c.p, total, swing: total * far, d: 0 });
    }
    for (const c of sc.ideal || []) {
      if (c.tip || c.X[2] > PLAY.SWING_MAX) continue;
      if (c.X[2] >= 9) candidates.push({ kind: 'round', X: c.X.slice(), total: 1, swing: c.X[2], d: 0 });
    }
    assert.ok(candidates.length > 0, `${sig} has outer/horizon generators to test`);
    for (const cand of candidates.slice(0, 6)) {
      const r2 = makePageRig(sig, { chartKind: 'disc', playable: () => cand });
      const cd0 = cuspDepth(r2.m), fd0 = funnelDepth(r2.m);
      assert.equal(r2.ctrl.playAt(ORIGIN, 1), true, `${sig} playAt starts for ${cand.kind}`);
      let t = 0, sawBack = false, steps = 0;
      while (r2.ctrl.getPlay() && steps < 400) {
        t += 16.67;
        r2.ctrl.stepPlay(t, 16.67);
        const p = r2.ctrl.playSummary();
        if (p && p.back) sawBack = true;
        steps++;
      }
      assert.equal(sawBack, false, `${sig} ${cand.kind} (swing=${cand.swing.toFixed(1)}) did not reverse`);
      assert.equal(r2.ctrl.getPlay(), null, `${sig} ${cand.kind} completed within ${steps} steps`);
      settle(r2.m);
      if (Number.isFinite(cd0)) assert.ok(Math.abs(cuspDepth(r2.m) - cd0) < 1e-4, `${sig} cuspDepth returned to start`);
      if (Number.isFinite(fd0)) assert.ok(Math.abs(funnelDepth(r2.m) - fd0) < 1e-4, `${sig} funnelDepth returned to start`);
    }
  }
});

test('mr-09: stopping Play by hand updates control state immediately while deferring settle, fenceFlat, panePush, preview, and URL sync to next frame', () => {
  const m = makeModel(parseSignature('442'));
  let inTick = false, dirty = 0, reqs = 0, settled = 0, fenced = 0, pushed = 0, previewed = 0, addrs = 0, deferAddrs = 0;
  let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const goBtn = { classList: { toggle() {} }, setAttribute() {}, title: '' };
  const ps = playState(() => m, {
    getChartKind: () => 'disc',
    isDecomposing: () => false,
    getGone: () => gone,
  });
  ps.hand = { slideUntil: 0, get inTick() { return inTick; } };
  const ctrl = createPlayController({
    ...ps,
    page: { ...ps.page, hand: ps.hand },
    deferStop: true,
    deferAddress: () => { deferAddrs++; },
    getSphereChart: () => 'globe', getUhpAngle: () => 0,
    getWeave: () => null, getWeaveOpts: () => WEAVE,
    isFluidy: () => false, isRosette: () => false, isFrieze: () => false, isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({ stop() {}, moving: () => false, hasHand: () => false, scaleE: 1, Rpx: () => 200 }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; }, resetHome() {},
    getGoBtn: () => goBtn,
    getSkipLog: () => null,
    orderAt: () => 2, playable: () => null,
    moveStep() { gone = gone.slice(); }, movePattern() {}, turnPattern() {},
    fenceFlat: () => { fenced++; }, settleAll: () => { settled++; }, panePush: () => { pushed++; },
    refreshPreview: () => { previewed++; }, fluidMarkDirty() {}, markDirty2: () => { dirty++; },
    request: () => { reqs++; }, address: () => { addrs++; }, clearGlide() {}, unslide() {}, finishMoves() {}, looseWeave() {},
  });

  assert.equal(ctrl.goOn(true), true);
  inTick = true;
  ctrl.stepPlay(1000, 16.67);
  ctrl.stepPlay(1016.67, 16.67);
  inTick = false;
  const baseline = { settled, fenced, pushed, previewed, addrs, deferAddrs };

  // User presses Space / #go2 (`inTick === false`) -> Play stops and retiles immediately; heavy panePush, preview, and URL sync are deferred
  ctrl.pausePattern();
  assert.equal(ctrl.getPlay(), null);
  assert.equal(ctrl.isOn(), false);
  assert.equal(settled, baseline.settled + 1, 'settleAll keeps root/view settled immediately on stop');
  assert.equal(fenced, baseline.fenced + 1, 'fenceFlat keeps flat cell fenced immediately on stop');
  assert.equal(pushed, baseline.pushed, 'panePush deferred off input handler');
  assert.equal(previewed, baseline.previewed, 'refreshPreview deferred off input handler');
  assert.equal(addrs, baseline.addrs, 'sync address deferred off input handler');
  assert.equal(deferAddrs, baseline.deferAddrs, 'deferAddress waits until frame turn');
  assert.ok(dirty > 0 && reqs > 0, 'schedules next frame to finish stop');

  // Next loop frame (`inTick === true`) runs stepPlay -> flushes pending panePush, preview & queues deferred URL update
  inTick = true;
  assert.equal(ctrl.stepPlay(1033.34, 16.67), false);
  inTick = false;
  assert.equal(pushed, baseline.pushed + 1, 'panePush(false) flushed on frame turn');
  assert.equal(previewed, baseline.previewed + 1);
  assert.equal(deferAddrs, baseline.deferAddrs + 1);

  // Restarting Play BEFORE stepPlay fires -> flushPendingStop runs synchronously before goOn starts
  assert.equal(ctrl.goOn(true), true);
  inTick = true; ctrl.stepPlay(1050, 16.67); inTick = false;
  const pBefore = pushed;
  ctrl.toggleByHand();
  assert.equal(pushed, pBefore);
  assert.equal(ctrl.goOn(true), true);
  assert.equal(pushed, pBefore + 1, 'restarting Play immediately flushes pending stop');
});
