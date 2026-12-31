// ring-ghosting.test.js — Principle 10 & Principle 0 regression suite for conformal-ring (`chart=ring`) spin ghosting.
// Answers n-1212-181332 (his note of Sat 12 Dec 2026, 18:13: "I'm looking at the Infinity X visualization in the
// conformal ring, and when I'm spinning, I'm seeing significant skipping and ghosting").

import test from 'node:test';
import assert from 'node:assert/strict';
import { DEVICES } from '../tools/lib/devices.mjs';
import { makeModel, parseSignature } from '../src/model.js';
import { euclidChartGeom, RING_KAPPA } from '../src/euclid-chart.js';
import { computeCameraFidelityMotion, computePerceptualGhosting } from '../src/fidelity.js';
import { createPageFidelity } from '../src/page-fidelity.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import {
  RING_BAND_HALF,
  ringOuterRadiusPx,
  ringSpinMotion,
  resolveEffectiveGhostHz,
  hasUnblurredPatternMarks,
} from '../src/ghost-model.js';
import { SOFT_FROM_PX, ringOuterRadius, ringSpinStepPx, ringSoftEnd } from '../src/exposure.js';
import { createClocksShutter, planRingShutter } from '../src/clocks-shutter-gl.js';
import { withPage } from './support/page-of.js';
import { made } from './support/made.js';
import { uniformNamesOf } from './_gl-mock.js';

const FRIEZE_SWEEP = Object.freeze([
  { sig: '∞∞', marks: { cones: 0, lines: 2, segs: 0, glides: 0 } },
  { sig: '∞×', marks: { cones: 0, lines: 0, segs: 0, glides: 1 } },
  { sig: '∞*', marks: { cones: 0, lines: 1, segs: 0, glides: 0 } },
  { sig: '*∞∞', marks: { cones: 0, lines: 2, segs: 0, glides: 0 } },
  { sig: '22∞', marks: { cones: 2, lines: 2, segs: 0, glides: 0 } },
  { sig: '2*∞', marks: { cones: 1, lines: 0, segs: 1, glides: 0 } },
  { sig: '*22∞', marks: { cones: 0, lines: 0, segs: 3, glides: 0 } },
]);

test('computeCameraFidelityMotion measures conformal-ring spin travel at the outer frieze band across all device screens', () => {
  for (const dev of DEVICES) {
    const W = dev.viewport.width, H = dev.viewport.height;
    const Ge = euclidChartGeom('ring', W, H, { subtype: 'frieze', zoom: 1 });
    const outerR = ringOuterRadiusPx(Ge.ringMid, Ge.ringKappa, W, H, Ge.cx, Ge.cy);
    assert.ok(outerR > Ge.ringMid * 1.75, `${dev.id}: outer ring radius ${outerR.toFixed(1)} > 1.75x ringMid ${Ge.ringMid.toFixed(1)}`);

    const dTh = 0.08;
    const cw = computeCameraFidelityMotion({
      kind: 'E',
      chart: 'ring',
      W,
      H,
      euclidSubtype: 'frieze',
      frameAccE: [1, 0, Ge.ringKappa * dTh, 0],
    });
    const ccw = computeCameraFidelityMotion({
      kind: 'E',
      chart: 'ring',
      W,
      H,
      euclidSubtype: 'frieze',
      frameAccE: [1, 0, -Ge.ringKappa * dTh, 0],
    });
    assert.ok(Math.abs(cw.rotRad - (-dTh)) < 1e-12, `${dev.id}: +tx rotates CW (rotRad=${cw.rotRad})`);
    assert.ok(Math.abs(ccw.rotRad - dTh) < 1e-12, `${dev.id}: -tx rotates CCW (rotRad=${ccw.rotRad})`);
    assert.ok(Math.abs(cw.flowPx - dTh * outerR) < 1e-9, `${dev.id}: flowPx=${cw.flowPx} matches outer ring arc ${dTh * outerR}`);
  }
});

test('his ∞× · clocks · ring spin case (Episode 13555 at iPad 936x864 @2x) and all 7 friezes count 12-tap comb ghosting that ringMid missed', () => {
  // Episode 13555 picture size on iPad Chrome: 1872x1728 (CSS 936x864 @ dpr 2).
  const W = 936, H = 864, dpr = 2;
  const Ge = euclidChartGeom('ring', W, H, { subtype: 'frieze', zoom: 1 });

  // Under the 12-tap `keepTwo` (3x4) degraded budget triggered when 2D upload pushed jsEma > 15 ms on iPad:
  // moderate spins (dTh = 0.05..0.072 rad/frame) move the outer scrolls 19.8..28.5 CSS px (1.65..2.37 px comb gap),
  // which old ringMid flowPx (11.0..15.8 px) scored below the 0.40 ghost-counting threshold.
  for (const dTh of [0.050, 0.062, 0.072]) {
    const spin = ringSpinMotion({
      txDelta: Ge.ringKappa * dTh,
      ringMid: Ge.ringMid,
      ringKappa: Ge.ringKappa,
      W,
      H,
      cx: Ge.cx,
      cy: Ge.cy,
    });
    const oldMidGhost = computePerceptualGhosting({
      stepPx: spin.midStepPx,
      dtMs: 1000 / 60,
      drawHz: 60,
      screenHz: 60,
      dpr,
      edgeContrast: 0.85,
      blurActive: true,
      blurTaps: 12,
      blurPasses: 2,
      spanPx: H,
      edges: 0.9,
    });
    const outerGhost = computePerceptualGhosting({
      stepPx: spin.flowPx,
      dtMs: 1000 / 60,
      drawHz: 60,
      screenHz: 60,
      dpr,
      edgeContrast: 0.85,
      blurActive: true,
      blurTaps: 12,
      blurPasses: 2,
      spanPx: H,
      edges: 0.9,
    });
    assert.ok(oldMidGhost.score < 0.40, `dTh=${dTh}: old ringMid step ${spin.midStepPx.toFixed(1)} px missed 0.40 count threshold (${oldMidGhost.score.toFixed(3)})`);
    assert.ok(outerGhost.score >= 0.40, `dTh=${dTh}: outer-ring step ${spin.flowPx.toFixed(1)} px counts comb ghosting (${outerGhost.score.toFixed(3)})`);
  }

  // Peak flick in Episode 13555 (dTh = 0.278 rad/frame -> outer-ring step ~110 CSS px / 220 Retina px):
  // severe under 12-tap comb, and clean (< 0.40, uncounted) under dense two-step tent shutter (blurSteps = 2).
  const peakSpin = ringSpinMotion({
    txDelta: Ge.ringKappa * 0.278,
    ringMid: Ge.ringMid,
    ringKappa: Ge.ringKappa,
    W,
    H,
    cx: Ge.cx,
    cy: Ge.cy,
  });
  const peakComb = computePerceptualGhosting({
    stepPx: peakSpin.flowPx,
    dtMs: 1000 / 60,
    drawHz: 60,
    screenHz: 60,
    dpr,
    edgeContrast: 0.85,
    blurActive: true,
    blurTaps: 12,
    blurPasses: 2,
    spanPx: H,
    edges: 0.9,
  });
  assert.equal(peakComb.grade, 'severe');
  assert.ok(peakComb.score >= 0.90, `peak flick 12-tap comb is severe (${peakComb.score.toFixed(3)})`);

  // Sub-pixel dense two-step tent shutter (blurSteps = 2, <= 0.90 px pitch: 128 or 600 moments) stays below 0.40 count threshold.
  for (const denseTaps of [128, 600]) {
    const dense = computePerceptualGhosting({
      stepPx: peakSpin.flowPx,
      dtMs: 1000 / 60,
      drawHz: 60,
      screenHz: 60,
      dpr,
      edgeContrast: 0.85,
      blurActive: true,
      blurTaps: denseTaps,
      blurPasses: denseTaps > 128 ? 2 : 1,
      blurJitter: false,
      blurSteps: 2,
      spanPx: H,
      edges: 0.9,
    });
    assert.ok(dense.score < 0.40, `dense ${denseTaps}-tap two-step tent shutter at peak flick does not count ghosts (got ${dense.score.toFixed(3)})`);
  }
});

test('Principle 0 sweep: createPageFidelity detects conformal-ring spin ghosting across all 7 friezes, unblurred marks, and skipped refreshes', () => {
  const ipad = DEVICES.find((d) => d.id === 'ipad-chrome') || { viewport: { width: 1376, height: 894 }, dpr: 2 };
  // Stage box at iPad Chrome matches Episode 13555 telemetry (936x864 CSS, 1872x1728 physical).
  const W = 936, H = 864, dpr = ipad.dpr || 2;
  const Rpx = 0.47 * Math.min(W, H);

  for (const entry of FRIEZE_SWEEP) {
    const model = makeModel(parseSignature(entry.sig));
    assert.equal(model.kind, 'E');
    assert.equal(Boolean(model.st?.frieze), true, `${entry.sig} is a frieze`);

    let renderPath = '2d-blur';
    let blurInfoNow = { blurActive: true, blurTaps: 4, effectiveTaps: 12, blurPasses: 2, blurSteps: 1, drewCones: true, marksInTex: true };
    let ownPrint = null;
    let marksOff = false;
    const fstate = {
      didMove: true, zoomChanged: false, hadSlide: false, hadPhase: false,
      restSnap: false, fluidRunning: false, fluidShutNow: false, drewNonFluid2: true, drewSurface3: false,
      fastCollar: false, inLodStill: false,
    };
    const camAcc = createCameraAccumulator();
    let ghostNotified = 0;

    const pf = createPageFidelity(withPage({
      rootEl: { classList: { toggle() {}, add() {} } },
      fpsBtn: null,
      fpsCanvas: null,
      c2El: { width: W * dpr, height: H * dpr },
      c3El: { width: W * dpr, height: H * dpr },
      isDark: () => true,
      getModel: () => model,
      getPrint: () => ({ kind: ownPrint || 'clocks' }),
      getDisc: () => ({
        rect: () => ({ width: W, height: H }),
        Rpx: () => Rpx,
        scaleE: 135,
        cellScale: 1,
        moving: () => true,
        holding: () => true,
        renderPath: () => renderPath,
        lodState: () => ({ reduced: false, scale: 1.0, ppt: 1.0, source: 'full', renderPath }),
        lodInfo: () => ({ drsScale: 1.0, patScale: 1.0 }),
        blurInfo: () => blurInfoNow,
        marksShown: () => ({ off: marksOff, ...entry.marks, ideal: 0 }),
        names: () => [],
        isGlActive: () => true,
      }),
      getFluid: () => ({
        hasDomain: () => !!ownPrint,
        isActive: () => !!ownPrint,
        standsIn: () => !!ownPrint,
        isPainting: () => false,
        isRunning: () => !!ownPrint,
        getGlContext: () => null,
        getSceneTex: () => null,
        getFidelityMetrics: () => null,
        getGpuMetrics: () => null,
        consumeTransitions: () => [],
        getOwnGL: () => ownPrint && {
          canvas: { className: `${ownPrint}-gl`, width: W * dpr, height: H * dpr },
          blurInfo: () => ({ blurActive: true, blurTaps: 182, effectiveTaps: 182, blurPasses: 2, blurSteps: 1, blurJitter: false }),
          stats: () => ({ shutTaps: 182, blurActive: true }),
        },
      }),
      getChainGl: () => null,
      getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, drawHz: 60 }), hz: () => 60, div: () => 1, drawHz: () => 60 }),
      getStage: () => null,
      getPaneBridge: () => ({ on: false, getGl: () => null }),
      getPane: () => null,
      getPlayCtrl: () => ({ getPlay: () => null }),
      getFluidInitStats: () => ({ isMobile: false, isPhone: false, pressureIters: 14 }),
      getFstate: () => fstate,
      getLodGov: () => ({ drsTier: 0, velEma: 0.4, lod: 0, justRestored: false }),
      getGlide: () => null,
      getPendingSlide: () => null,
      getSlideUntil: () => 0,
      getSlideSettleFrames: () => 0,
      decSlideSettleFrames: () => {},
      getFrameDrawCount: () => 20,
      getLastFrameBlurred: () => true,
      getLastWheelAt: () => -1e9,
      isInTick: () => false,
      isShown2: () => true,
      isShown3: () => false,
      fluidy: () => !!ownPrint,
      activeChart: () => 'ring',
      isRosette: () => false,
      getPatZoom: () => 1,
      getUhpAngle: () => 0,
      getRiemannView: () => null,
      getLpPanY: () => 0,
      getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }),
      fitMain: () => {},
      request: () => {},
      telemetryEndpoint: '',
    }));

    // Advance virtual clock past initial 1000 ms view-switch suppression window (anchored to performance.now()).
    let t = performance.now() + 2500;
    const spinFrames = (n, dTh, dtSec = 1 / 60, blurNow = true) => {
      for (let i = 0; i < n; i++) {
        t += dtSec * 1000;
        camAcc.resetFidelity();
        camAcc.addE([1, 0, RING_KAPPA * dTh, 0], true);
        pf.afterFrameFidelity(
          { t, dtSec, pace: { hz: 60, div: 1 } },
          { blurNow, activeDraw: true, camAcc, cameraSnap: {} },
        );
      }
      ghostNotified = pf.fidelity.get().ghost.ghostFrames;
    };

    // 1. The model predicts a comb on this spin (tested above). The same
    // motion with the shutter disabled must still set off the live meter.
    pf.fidelity.reset();
    t += 1200;
    spinFrames(6, 0.068, 1 / 60, true);
    assert.equal(ghostNotified, 0, `${entry.sig}: the 12-tap shutter ran`);
    assert.equal(pf.fidelity.get().ghost.maxScore, 0);
    spinFrames(6, 0.068, 1 / 60, false);
    assert.equal(ghostNotified, 6, `${entry.sig}: every sharp frame counts`);
    assert.ok(pf.fidelity.get().ghost.maxScore >= 0.70);

    // 2. Dense 600-tap two-step tent shutter (blurSteps = 2) with marks inside the shutter texture MUST count 0 ghost frames even at peak flick (dTh = 0.28).
    pf.fidelity.reset();
    t += 1200;
    blurInfoNow = { blurActive: true, blurTaps: 25, effectiveTaps: 600, blurPasses: 2, blurSteps: 2, drewCones: true, drewLines: true, drewSegs: true, drewOverlay: true, marksInTex: true };
    spinFrames(8, 0.28, 1 / 60, true);
    assert.equal(ghostNotified, 0, `${entry.sig} (dense 600-tap two-step tent shutter): expected 0 ghosts, got ${ghostNotified}`);
    assert.ok(pf.fidelity.get().ghost.maxScore < 0.40, `${entry.sig} (dense 600-tap two-step tent shutter): expected score < 0.40, got ${pf.fidelity.get().ghost.maxScore}`);

    // 3. Unshuttered generator marks on cone-free and cone friezes (e.g. ∞× glide line left on #c2 while drewCones is vacuously true) MUST count generator ghosting!
    pf.fidelity.reset();
    t += 1200;
    renderPath = 'chain-gl';
    blurInfoNow = { blurActive: true, blurTaps: 25, effectiveTaps: 600, blurPasses: 2, blurSteps: 2, drewCones: entry.marks.cones === 0, drewLines: false, drewSegs: false, drewOverlay: false };
    spinFrames(5, 0.08, 1 / 60, true);
    assert.ok(ghostNotified >= 3, `${entry.sig} (unblurred marks on ${renderPath}): expected generator ghost frames, got ${ghostNotified}`);

    // 4. A print with a renderer of its own, the Ripples (waves) and the Waves (fields), in chart=ring with visible 2D marks overlay (`marks=1`) counts generator ghosting, and with `marks=0` + 182-tap shutter counts 0 ghosts.
    for (const print of ['waves', 'fields']) {
      pf.fidelity.reset();
      t += 1200;
      ownPrint = print;
      fstate.fluidRunning = true;
      fstate.generatorDraw = 'sharp';
      marksOff = false;
      spinFrames(5, 0.08, 1 / 60, false);
      assert.ok(ghostNotified >= 3, `${entry.sig} (${print} + marks=1): expected generator ghost frames, got ${ghostNotified}`);

      pf.fidelity.reset();
      t += 1200;
      marksOff = true;
      spinFrames(6, 0.28, 1 / 60, false);
      assert.equal(ghostNotified, 0, `${entry.sig} (${print} + marks=0, 182 taps): expected 0 ghosts, got ${ghostNotified}`);
    }

    pf.meter.clearSurfaceProbe();
    pf.meter.clearFidelityReadbackTimer();
  }
});

test('resolveEffectiveGhostHz & hasUnblurredPatternMarks cover skipped-frame persistence and all mark/renderPath combinations', () => {
  assert.equal(resolveEffectiveGhostHz(60, 1000 / 60), 60, 'on-time 60 Hz frame keeps 60 Hz');
  assert.equal(resolveEffectiveGhostHz(120, 1000 / 120), 120, 'on-time 120 Hz frame keeps 120 Hz');
  // Episode 13555 worst skipped interval (51.3 ms while drawHz EMA was 60): effective sample-and-hold persistence drops to ~19.5 Hz.
  const skippedHz = resolveEffectiveGhostHz(60, 51.3);
  assert.ok(Math.abs(skippedHz - (1000 / 51.3)) < 1e-6, `51.3 ms skipped frame drops effective Hz to ${skippedHz}`);
  const onTimeScore = computePerceptualGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, blurActive: false }).score;
  const skippedScore = computePerceptualGhosting({ stepPx: 14, dtMs: 51.3, drawHz: skippedHz, blurActive: false }).score;
  assert.ok(skippedScore > onTimeScore * 1.4, `skipped-frame stroboscopic score ${skippedScore.toFixed(3)} > 1.4x on-time ${onTimeScore.toFixed(3)}`);

  assert.equal(RING_BAND_HALF, 1.5);
  // paintMesh in 2d-blur with marksInTex=false and drewOverlay=false flags unblurred #c2 marks
  assert.equal(
    hasUnblurredPatternMarks({
      isFluid: false,
      blurActive: true,
      renderPath: '2d-blur',
      marksShown: { off: false, cones: 0, lines: 0, segs: 0, glides: 1 },
      marksVisible: true,
      blurInfo: { drewCones: true, marksInTex: false, drewOverlay: false },
    }),
    true,
  );
  // 2d-blur with marks composited into pat2d (marksInTex=true) or WebGL2 marks overlay (drewOverlay=true) does NOT flag false ghosting
  assert.equal(
    hasUnblurredPatternMarks({
      isFluid: false,
      blurActive: true,
      renderPath: '2d-blur',
      marksShown: { off: false, cones: 0, lines: 0, segs: 0, glides: 1 },
      marksVisible: true,
      blurInfo: { drewCones: true, marksInTex: true, drewOverlay: false },
    }),
    false,
  );
});

test('conformal-ring exposure helpers keep Play x4 on plain box1 while sizing fast-spin softEnd to the outer frieze band', () => {
  const W = 936, H = 864;
  const Ge = euclidChartGeom('ring', W, H, { subtype: 'frieze', zoom: 1 });
  const cornerR = Math.hypot(W * 0.5, H * 0.5);
  const outerR = ringOuterRadius(Ge.ringMid, Ge.ringKappa, RING_BAND_HALF, cornerR);
  assert.ok(Math.abs(outerR - ringOuterRadiusPx(Ge.ringMid, Ge.ringKappa, W, H, Ge.cx, Ge.cy)) < 1e-12);

  // Play x4 angular turn (~0.024 rad/frame -> ~9.5 px <= SOFT_FROM_PX = 12 px, whereas corner travel ~15.3 px > 12 px)
  const play4Step = ringSpinStepPx(0.024, Ge.ringMid, Ge.ringKappa, RING_BAND_HALF, cornerR);
  assert.ok(play4Step <= SOFT_FROM_PX, `Play x4 outer-ring step ${play4Step.toFixed(2)} <= ${SOFT_FROM_PX}`);
  assert.equal(ringSoftEnd(0.024, Ge.ringMid, Ge.ringKappa, 2, play4Step, RING_BAND_HALF, cornerR, H), 0, 'Play x4 stays plain box1');

  assert.equal(ringSoftEnd(0.278, Ge.ringMid, Ge.ringKappa, 2, 0, RING_BAND_HALF, cornerR, H), 0, 'first frame after rest has no soft end');
  assert.equal(ringSoftEnd(0.278, Ge.ringMid, Ge.ringKappa, 1, 120, RING_BAND_HALF, cornerR, H), 0, 'mblur=1 stays plain box1');
  assert.equal(ringSoftEnd(0.278, Ge.ringMid, Ge.ringKappa, 2, 120, RING_BAND_HALF, cornerR, H), 1, 'steady fast flick gets full two-step tent');
});

test('clocks-shutter-gl uMode == 5 (conformal ring) implements 2-pass SO(2) split box1 and radius-adaptive trailing trapezoid exposure', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/clocks-shutter-gl.js', import.meta.url), 'utf8');
  assert.ok(src.includes('uMode == 5'), 'shader defines uMode == 5 for conformal ring');
  assert.ok(src.includes('uniform float uSoft;'), 'shader binds uSoft uniform');
  assert.ok(src.includes('w.x * cStep - w.y * sStep') && src.includes('w.x * sStep + w.y * cStep'), 'incremental zero-trig 2D rotation inside loop');

  for (const dev of DEVICES) {
    const W = dev.viewport.width, H = dev.viewport.height;
    const Ge = euclidChartGeom('ring', W, H, { subtype: 'frieze', zoom: 1 });
    assert.equal(planRingShutter({ dTh: 0.001, ringMid: Ge.ringMid, ringKappa: Ge.ringKappa, W, H }), null, `${dev.id}: <1.5 px stays sharp`);

    const fastPlan = planRingShutter({
      dTh: 0.278,
      ringMid: Ge.ringMid,
      ringKappa: Ge.ringKappa,
      W,
      H,
      cx: Ge.cx,
      cy: Ge.cy,
      shutter: 2,
      prevStepPx: 110,
    });
    assert.ok(fastPlan && fastPlan.mode === 5, `${dev.id}: fast spin plans mode 5`);
    assert.ok(fastPlan.taps >= 40 && fastPlan.taps <= 128, `${dev.id}: taps=${fastPlan.taps} within [40, 128]`);
    assert.ok(fastPlan.soft > 0, `${dev.id}: fast steady spin includes trailing soft end`);
  }

  for (const soft of [0, 0.4, 1.0]) {
    const angle = 0.24, r = 400, uTaps = 128;
    const spanSteps = 1 + soft;
    const spanA = angle * spanSteps;
    const taps = Math.max(4, Math.min(uTaps, Math.ceil((Math.abs(spanA) * r) / 0.75)));
    const dA = spanA / taps;
    const cStep = Math.cos(dA), sStep = Math.sin(dA);
    let wx = 0 * Math.cos(0.5 * dA) - (-r) * Math.sin(0.5 * dA);
    let wy = 0 * Math.sin(0.5 * dA) + (-r) * Math.cos(0.5 * dA);
    let wSum = 0, weightedSteps = 0;
    for (let j = 0; j < taps; j++) {
      const angJ = Math.atan2(wx, -wy);
      assert.ok(angJ > 0 && angJ < spanA, `soft=${soft} tap ${j}: angle ${angJ} strictly behind pose in (0, ${spanA})`);
      const u = ((j + 0.5) * spanSteps) / taps;
      const wt = soft > 1e-4 ? Math.max(0, Math.min(1, Math.min(u, spanSteps - u) / soft)) : 1;
      wSum += wt;
      weightedSteps += wt * (angJ / angle);
      const nx = wx * cStep - wy * sStep;
      const ny = wx * sStep + wy * cStep;
      wx = nx; wy = ny;
    }
    const centroidSteps = weightedSteps / wSum;
    assert.ok(Math.abs(centroidSteps - 0.5 * (1 + soft)) < 1e-3, `soft=${soft}: centroid ${centroidSteps.toFixed(4)} matches ${(0.5 * (1 + soft)).toFixed(4)}`);
  }

  const prevDoc = globalThis.document;
  const uniforms = {};
  let meshCalled = 0, drawCount = 0;
  const mockGl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3, ARRAY_BUFFER: 4, STATIC_DRAW: 5, FLOAT: 6,
    TEXTURE_2D: 7, TEXTURE_MIN_FILTER: 8, TEXTURE_MAG_FILTER: 9, TEXTURE_WRAP_S: 10, TEXTURE_WRAP_T: 11,
    LINEAR: 12, CLAMP_TO_EDGE: 13, FRAMEBUFFER: 14, COLOR_ATTACHMENT0: 15, FRAMEBUFFER_COMPLETE: 16,
    RGBA8: 17, RGBA: 18, UNSIGNED_BYTE: 19, TEXTURE0: 20, UNPACK_FLIP_Y_WEBGL: 21, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 22,
    TRIANGLES: 23, ONE: 24, ONE_MINUS_SRC_ALPHA: 25, BLEND: 26,
    createVertexArray: () => ({}),
    createShader: () => ({}),
    shaderSource: (sh, src) => { sh.names = uniformNamesOf(src); },
    compileShader: () => {},
    deleteShader: () => {},
    createProgram: () => ({ names: [] }),
    attachShader: (p, sh) => { p.names.push(...sh.names); },
    bindAttribLocation: () => {},
    linkProgram: () => {},
    ACTIVE_UNIFORMS: 27,
    getProgramParameter: (p, what) => (what === 27 ? p.names.length : true),
    getActiveUniform: (p, i) => ({ name: p.names[i] }),
    getAttribLocation: () => 0,
    texStorage2D: () => {},
    deleteTexture: () => {},
    deleteFramebuffer: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    createTexture: () => ({}),
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    createFramebuffer: () => ({}),
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 16,
    getUniformLocation: (_p, name) => name,
    viewport: () => {},
    useProgram: () => {},
    activeTexture: () => {},
    pixelStorei: () => {},
    enable: () => {},
    disable: () => {},
    clearColor: () => {},
    clear: () => {},
    blendFunc: () => {},
    uniform1i: (k, v) => { uniforms[k] = v; },
    uniform1f: (k, v) => { uniforms[k] = v; },
    uniform2f: (k, x, y) => { uniforms[k] = [x, y]; },
    uniform3f: (k, x, y, z) => { uniforms[k] = [x, y, z]; },
    drawArrays: () => { drawCount++; },
  };
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0, hidden: true, className: '',
      setAttribute() {}, addEventListener() {}, remove() {},
      getContext: (kind) => (kind === 'webgl2' ? mockGl : null),
    }),
  };
  try {
    const under = { width: 1872, height: 1728, nextSibling: null, parentElement: { insertBefore() {} } };
    const shutter = createClocksShutter(under);
    assert.equal(await made(shutter.prepare), true);

    // 1. Plain box1 (soft=0, first frame after rest >= 24 taps) splits into 2 SO(2) group-law passes!
    const boxPlan = planRingShutter({ dTh: 0.0598, ringMid: 219.28, ringKappa: RING_KAPPA, W: 936, H: 864, shutter: 2, prevStepPx: 0 });
    assert.equal(boxPlan.soft, 0);
    assert.ok(boxPlan.taps >= 24);
    assert.equal(shutter.blur({ ...boxPlan, src: under, paintMesh: () => { meshCalled++; return true; } }), true);
    assert.equal(shutter.passes(), 2, 'soft=0 long box1 splits into 2 passes via SO(2) group law');
    assert.ok(shutter.moments() >= boxPlan.taps);

    // 2. Steady fast spin (soft > 0 trapezoid) runs direct weighted pass with up to 128 radius-adaptive taps.
    drawCount = 0;
    const fastPlan = planRingShutter({ dTh: 0.25, ringMid: 219.28, ringKappa: RING_KAPPA, W: 936, H: 864, shutter: 2, prevStepPx: 100 });
    assert.equal(shutter.blur({ ...fastPlan, src: under, paintMesh: (_gl, _fbo, w, h, flip) => { meshCalled++; assert.equal(w, 1872); assert.equal(h, 1728); assert.equal(flip, true); return true; } }), true);
    assert.equal(shutter.passes(), 1);
    assert.equal(drawCount, 2, 'the picture laid as light, and that one pass over it');
    assert.equal(uniforms.uMode, 5);
    assert.equal(uniforms.uTaps, 128);
    assert.ok(uniforms.uSoft > 0.99);
    assert.equal(shutter.isShown(), true);
    shutter.hide();
    assert.equal(shutter.isShown(), false);
  } finally {
    globalThis.document = prevDoc;
  }
});
