#!/usr/bin/env node
import { checkDetectorFilters } from './dashboard-detectors.js';
import { checkOverload } from './dashboard-overload.js';
import { checkCadence } from './dashboard-cadence.js';
import { checkPopCounts } from './dashboard-pops.js';
import { interactionFromEpisodes } from '../src/interaction.js';
import { pick } from '../../tools/lib/devices.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.join(here, '..', 'public', 'index.html');
const CHROME = resolveChromeBin();
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || os.tmpdir();
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
const WRITE_KEY = 'dashboard-test-write-key-7d';
const keysSeen = [];

function popCausesOf(list, counts = {}) {
  for (const ep of list) {
    for (const { kind } of (ep.popEvents || [])) counts[kind] = (counts[kind] || 0) + 1;
  }
  return counts;
}

function makeMockStore() {
  const now = Date.now();
  const h = 3600 * 1000;

  const devices = new Map([
    ['dev_pixel9', {
      deviceId: 'dev_pixel9',
      alias: '',
      autoName: 'Pixel 9 Pro XL (Android 17)',
      deviceClass: 'phone',
      os: 'Android 17',
      browser: 'Chrome 158',
      gpu: 'Mali-G715 Immortalis MC10',
      vp: '412x915',
      dpr: 3.1,
      lastIp: '23.93.89.85',
      lastLocation: 'Portland, OR, US',
      firstSeen: now - 3 * h,
      lastSeen: now - 300_000,
    }],
    ['dev_m5max', {
      deviceId: 'dev_m5max',
      alias: 'Yaroslav M5 Safari',
      autoName: 'MacBook Pro M5 Max (Safari)',
      deviceClass: 'desktop',
      os: 'macOS 26.6',
      browser: 'Safari 26.6',
      gpu: 'Apple M5 Max GPU',
      vp: '1512x982',
      dpr: 2,
      lastIp: '198.51.100.22',
      lastLocation: 'Seattle, WA, US',
      firstSeen: now - 6 * h,
      lastSeen: now - 600_000,
    }],
    ['dev_ipadm1', {
      deviceId: 'dev_ipadm1',
      alias: '',
      autoName: 'iPad Pro M1 (WebKit)',
      deviceClass: 'tablet',
      os: 'iPadOS 26.2',
      browser: 'Safari WebKit',
      gpu: 'Apple M1 GPU',
      vp: '1024x1366',
      dpr: 2,
      lastIp: '2001:db8::9',
      lastLocation: 'San Francisco, CA, US',
      firstSeen: now - 5 * h,
      lastSeen: now - 1200_000,
    }],
  ]);

  let episodes = [
    {
      id: 101,
      ts: now - 4 * 60_000,
      receivedAt: now - 3.9 * 60_000,
      durationMs: 6400,
      sessionId: 'ses_pixel_1',
      deviceId: 'dev_pixel9',
      deviceName: 'Pixel 9 Pro XL',
      deviceClass: 'phone',
      os: 'Android 17',
      browser: 'Chrome 158',
      gpu: 'Mali-G715 Immortalis MC10',
      vp: '412x915',
      dpr: 3.1,
      clientIp: '23.93.89.85',
      clientLocation: 'Portland, OR, US',
      host: 'spacesheep',
      origin: 'https://spacesheep.dev',
      app: 'cut',
      reason: 'motion-end',
      sig: '*432',
      kind: '2d',
      print: 'jets',
      chart: 'globe',
      mode: 'toy',
      jetsLook: 'swirl',
      zoom: 1.4,
      tier: 2,
      toy: true,
      decomposing: false,
      playing: false,
      startUrlHash: '#k=*432&print=jets&chart=globe',
      urlHash: '#k=*432&print=jets&chart=globe',
      frames: 380,
      skips: 7,
      totalSkips: 7,
      pops: 8,
      totalPops: 8,
      popReadbacks: 24,
      maxPopScore: 52,
      simPpt: 3.4,
      fidelity: { dyeFootprintCssPx: 1.32, peakDyeFootprintCssPx: 2.112 },
      ghostMax: 0.78,
      ghostGrade: 'severe',
      ghostStepPx: 12.4,
      ghostCopies: 3.4,
      mprtBlurPx: 12.4,
      scrollVelPx: 744,
      shutterCoveredPct: 0,
      imgSharpness: 1.15,
      centerSharpness: 0.03,
      edgeSharpness: 0.08,
      centerBlurRatio: 0.375,
      lumaMean: 0.52,
      lumaStd: 0.22,
      flatFrac: 0.32,
      whiteFrac: 0.31,
      blackFrac: 0.05,
      seamScore: 0.04,
      blankFrames: 0,
      viewSwitchMs: 140,
      anomalies: [
        { tRelMs: 1300, kind: 'white-swath', severity: 'medium', whiteFrac: 0.31, flatFrac: 0.48 },
        { tRelMs: 1850, kind: 'drs-flicker', severity: 'medium', snapCount: 6, windowMs: 1800 },
        { tRelMs: 2100, kind: 'drag-cadence-jerk', severity: 'medium', cv: 1.05, zeroFrac: 0.38, maxStepPx: 19.2, meanStepPx: 6.4, streak: 11 },
        { tRelMs: 2250, kind: 'wheel-cadence-jerk', severity: 'medium', cv: 0.91, maxStepPx: 21.0, meanStepPx: 5.5, kinMode: 'wheel' },
        { tRelMs: 2400, kind: 'cold-start-hitch', severity: 'high', workMs: 64.2, clockMs: 58.1, handedMs: 26.0 },
        { tRelMs: 2550, kind: 'tab-return-reload', severity: 'high', tabReturnMs: 185.0 },
        { tRelMs: 2700, kind: 'comma-screen-fill', severity: 'high', maxSpanFrac: 0.92 },
        { tRelMs: 2850, kind: 'border-stray-ink', severity: 'medium', borderFgFrac: 0.13, flatFrac: 0.76 },
        { tRelMs: 3000, kind: 'play-dir-flip', severity: 'medium', prevDirDeg: 137.5, nextDirDeg: -42.5, deltaDeg: 180 },
        { tRelMs: 3100, kind: 'viewport-clip', severity: 'high', source: 'stage', pane: 'pattern', edge: 'bottom', direction: 'overflow', offsetPx: 52, bottomPx: 52, topPx: -52 },
        { tRelMs: 3100, kind: 'local-figure-pop', severity: 'medium', source: 'scrolls', lost: 2, gained: 0, px: 7.5 },
        { tRelMs: 3200, kind: 'zoom-cadence-jerk', severity: 'medium', mode: 'zoom', maxStepPx: 25.2 },
        { tRelMs: 3260, kind: 'feature-label-jump', severity: 'medium', px: 215, copies: 2, meanStepPx: 3.5, channel: 'label' },
        { tRelMs: 3320, kind: 'cut-band-jagged', severity: 'medium', bandErrorPx: 2.8, bandsChecked: 4, bandsJagged: 2 },
        { tRelMs: 3500, kind: 'surface-faceting', severity: 'medium', handleErrorPx: 2.75, handleSegments: 12 },
        { tRelMs: 3560, kind: 'surface-alias-risk', severity: 'medium', aliasTeeth: 6, aliasPeriodPx: 7.5, aliasContrast: 68 },
        { tRelMs: 3640, kind: 'disc-rim-gap', severity: 'high', source: 'clocks',
          gapPx: 3.25, restGapPx: 0.5, arcFraction: 0.625, samples: 64, drsScale: 0.75 },
        { tRelMs: 3880, kind: 'pan-drift', severity: 'medium', source: 'wheel',
          driftPx: 5, dxPx: -3, dyPx: 4, samples: 4 },
      ],
      anomalyCount: 37,
      tierMin: 1,
      tierMax: 2,
      tierChanges: 1,
      fidGrade: 'soft',
      fidWorstGrade: 'soft',
      fidPpt: 1.95,
      fidWorstPpt: 2.12,
      simRes: 256,
      dyeRes: 512,
      drsScale: 0.75,
      canvasPx: '824x1830',
      displayFilter: 'bilinear',
      bloomLevels: 3,
      buildId: 'testbuild@20261207',
      markFace: '56 fps · 120 Hz · 7 skips · 8 pops',
      tierEvents: [
        { tRelMs: 1380, kind: 'tier', fromTier: 1, toTier: 2, reason: 'gpu-skip', drsScale: 0.75 },
      ],
      popEvents: [
        { tRelMs: 1410, kind: 'tier-change', score: 0.28, thresh: 0.14, dL: 0.06, dHF: 0.18, dFine: 0.24, speedPx: 14.2, ppt: 2.12 },
        { tRelMs: 3100, kind: 'local-figure-pop', score: 7.5, thresh: 4 },
        // The first pane's anomaly wrapped. Do not merge its pop with the second pane's alert.
        { tRelMs: 3100, kind: 'viewport-clip', source: 'canvas', pane: 'surface', edge: 'top', offsetPx: 24, direction: 'gap', topPx: -24 },
        { tRelMs: 3100, kind: 'viewport-clip', score: 52, thresh: 4, pane: 'pattern', source: 'stage', edge: 'bottom', direction: 'overflow' },
        { tRelMs: 3200, kind: 'cadence-jerk-pop', mode: 'zoom', score: 2.7 },
        { tRelMs: 3260, kind: 'feature-label-jump', score: 215, thresh: 64 },
        { tRelMs: 3395, kind: 'clocks-copies', copies: 1, score: 0.3 },
        { tRelMs: 3400, kind: 'scrolls-copies', copies: 4, gained: 3, lost: 1, px: 10.5, score: 0.5 },
      ],
      nearMissPops: [
        { tRelMs: 2800, kind: 'quality-switch', score: 0.11, thresh: 0.12, dL: 0.03, dHF: 0.05, dFine: 0.08, speedPx: 9.0, ppt: 1.95, reason: 'below-threshold' },
      ],
      diagnostics: {
        visiblePanes: 'both', patternViewportFits: 3, surfaceViewportFits: 0,
        skipMeter: { account: 7, canvas: 5, mode: 'on', writes: 2, maxWaitMs: 142.4, pendingMs: 61, carriedWaitMs: 151 },
        playBoundary: { atMs: 640, before: 6, total: 7 },
        cutBands: { checked: 3, jagged: 1, handleEnds: 2, jaggedEnds: 1, maxPx: 0.37, selection: '01' },
        surfaceAliasQueued: 4, surfaceAliasChecks: 2, surfaceAliasRisks: 1,
        copyChecks: 0, unalignedChecks: 0, layoutChecks: 9, figureChecks: 173,
        panDrift: { v: 1, samples: 12, wheelSamples: 8, skipped: 3, flagged: 1,
          maxErrorPx: 5, maxDxPx: -3, maxDyPx: 4 },
        longTaskCount: 1,
        maxLongTaskMs: 88.4,
        loadContext: { v: 1, logicalCores: 8, memoryGiB: 8, cpuStatus: 'observed', cpuPeak: 'serious',
          cpuLast: 'fair', cpuUpdates: 2, cpuAgeMs: 440, lagSamples: 6, lagLate: 2, lagMaxMs: 128.5,
          longTaskSupported: true, longTaskTotalMs: 88.4, compositor: 0.86, compositorMax: 0.92 },
        jsErrors: 1,
        jsErrorMsgs: ['TypeError: cannot read x @page.js:123'],
        pacerDiv: 2,
        drawHz: 60,
        firstInteractionMs: 64.2,
        firstDraw: { inputToHandoffMs: 70, inputToShownMs: null },
        inputToHandoffMs: 88.2, inputToShownMs: 137,
        cameraResponse: { kind: 'wheel-zoom', actualMs: 92, ms: 7 },
        tabReturnMs: 185.0,
        govMode: 'auto',
        govGpuClass: 'mid',
        ui: {
          mainTab: 'pattern',
          theme: 'light',
          framed: true,
          marksOn: true,
          visc: 0.65,
          fluidMode: 'paint',
          quality: 'High',
          cssPx: '412x780',
          catalogOpen: true,
          catalogCat: 'wallpapers',
          focused: false,
          idleSleep: true,
        },
        prevView: { sig: 'ff', print: 'domain', chart: 'uhp', mainTab: 'pattern', visiblePanes: 'mixed', zoom: 1.5, reason: 'sig' },
        zoomRange: { start: 1.0, min: 1.0, max: 2.4, end: 2.1 },
        play: { kind: 'go', v: 0.14, dirDeg: -42.5, kept: 3, anew: 1, avoiding: true, laps: 2, ledTurn: 0.42 },
        lastPaint: { strokes: 2, radius: 22.5, seen: '#0080ff', ink: '#ff0080' },
        surface: { nonFiniteVerts: 0, zeroAreaTris: 2, maxCuffGap: 0.064, glErr: 0 },
        skipBreakdown: { cpuJs: 2, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 4, inputCadence: 1, displayExternal: 0 },
        gpuMetrics: {
          source: 'chain-gl',
          gpuMsP50: 7.4, gpuMsP95: 14.2, gpuMsMax: 16.8, gpuQueueMsMax: 72.9, gpuInFlightMax: 3, fboPassesMax: 44, drawCallsMax: 68,
          simRes: 256, dyeRes: 512, childActive: true, childRes: 256, cuspCount: 2, bloomLevels: 3,
          shutTaps: 6, compilesInEpisode: 0, fboAllocsInEpisode: 1, renderW: 824, renderH: 1830,
        },
      },
      ui: {
        mainTab: 'pattern',
        theme: 'light',
        framed: true,
        marksOn: true,
        visc: 0.65,
        fluidMode: 'paint',
        quality: 'High',
        cssPx: '412x780',
        catalogOpen: true,
        catalogCat: 'wallpapers',
        focused: false,
        idleSleep: true,
      },
      skipBreakdown: { cpuJs: 2, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 4, inputCadence: 1, displayExternal: 0 },
      gpuMetrics: {
        source: 'chain-gl',
        gpuMsP50: 7.4, gpuMsP95: 14.2, gpuMsMax: 16.8, gpuQueueMsMax: 72.9, gpuInFlightMax: 3, fboPassesMax: 44, drawCallsMax: 68,
        simRes: 256, dyeRes: 512, childActive: true, childRes: 256, cuspCount: 2, bloomLevels: 3,
        shutTaps: 6, compilesInEpisode: 0, fboAllocsInEpisode: 1, renderW: 824, renderH: 1830,
      },
      by: 'shown',
      fps: 56.2,
      hz: 120,
      drawHz: 60,
      pacerDiv: 2,
      slowFrames: 9,
      handoverUsualMs: 2.8,
      handoverMaxMs: 14.6,
      maxHandoverMs: 14.6,
      frameWorkUsualMs: 5.1,
      frameWorkMaxMs: 19.4,
      intervalP50Ms: 8.3,
      intervalP95Ms: 16.8,
      intervalP99Ms: 24.9,
      intervalWorstMs: 33.4,
      shownLatencyMs: 9.2,
      maxShownLateMs: 22.8,
      maxDelayMs: 33.4,
      primaryAction: 'drag',
      actions: ['drag', 'flick', 'zoom'],
      causes: { 'shown-held': 3, 'shown-lost': 2, clock: 2 },
      slowNotes: ['fluid-advect 11.2ms', 'texSubImage 4.1ms'],
      topStages: [
        { name: 'fluid-advect', ms: 11.2 },
        { name: 'sphere-shade', ms: 4.8 },
        { name: 'tex-upload', ms: 2.3 },
        { name: 'commit', ms: 1.1 },
      ],
      skipEvents: [
        { tRelMs: 850, n: 2, kinds: ['late'], clockMs: 26, primaryCause: 'clock', cause: 'frame clock',
          clockTiming: { tRelMs: 875, drawGapMs: 26, beatMs: 16.67, every: 2, callback: 'paced', betweenMs: 8.4, prevWorkMs: 3, startLagMs: 0 } },
        { tRelMs: 1420, kinds: ['shown-held'], handedMs: 6.4, rafLagMs: 1.2, shownMs: 19.8, clockMs: 16.7, refreshes: 2, cause: 'shown-held', phase: 'play', jsMs: 2.1, stage: 'fluid.advect', gpuMs: 14.2, fboPasses: 44, compiled: false, resChanged: false, tier: 2 },
        { tRelMs: 3180, kinds: ['shown-lost'], handedMs: 14.6, shownMs: 22.8, clockMs: 33.4, refreshes: 2, cause: 'shown-lost', phase: 'drag', jsMs: 11.4, stage: 'fluid.step', gpuMs: 9.8, fboPasses: 38, compiled: false, resChanged: true, tier: 2 },
      ],
      trace: [
        { op: 'catalog', t: 300, dt: 0, kind: 'swipe', from: 'friezes', to: 'wallpapers', bag: 'wallpapers', dir: 1, v: 640, ms: 210 },
        { op: 'catalog', t: 540, dt: 248, kind: 'glide-done', frames: 9, actualMs: 248.4, half1MaxDtMs: 16.9, half2MaxDtMs: 64.2, half2Frames: 2, blurChanges: 2, dearTripped: true, timedOut: false },
        { op: 'drag', t: 900, dt: 480, x0: 0.42, y0: 0.51, x1: 0.68, y1: 0.34, flick: true },
        { op: 'paint', t: 1500, dt: 180, x0: 0.2, y0: 0.3, x1: 0.6, y1: 0.5, ptr: 'touch', brushPx: 22.5, ink: '#ff0080' },
        { op: 'play', t: 2600, dt: 0, to: 'on', v: 0.14, dirDeg: -42.5 },
        { op: 'pointer-motion', t: 3600, dt: 110, kind: 'drag', target: 'pattern',
          ptr: 'mouse', events: 6, ms: 0, actualMs: 17.5 },
        { op: 'wheel', t: 3740, dt: 120, dx: -6, dy: 4, events: 6,
          wheelPath: [[0, -4, 0], [60, -2, 2], [120, 0, 2]], wheelTruncated: true },
        { op: 'zoom-pinch', t: 3890, dt: 30, touchPair: 7, from: 1, to: 2 },
        { op: 'drag', t: 3880, dt: 45, ptr: 'touch', touchPair: 7, touchSlot: 1, cancelled: true,
          touchPath: [[0, 0.7, 0.45], [45, 0.92, 0.5]] },
        { op: 'drag', t: 3870, dt: 80, ptr: 'touch', touchPair: 7, touchSlot: 0, ms: 0, actualMs: 16.25,
          touchPath: [[0, 0.3, 0.45], [37, 0.21, 0.48], [80, 0.1, 0.5]] },
        { op: 'drag', t: 4000, dt: 88, ptr: 'touch', touchPair: 8, touchSlot: 0 },
        { op: 'wheel', t: 4110, dt: 699, events: 42, dx: -53, dy: -7684, ms: 7, actualMs: 59,
          maxGapMs: 60, gapAtMs: 361, gapEventMs: 16, gapDispatchMs: 45,
          firstEventDrawMs: 7, firstDrawLastEventMs: 0, lastEventDrawMs: 12.5 },
        { op: 'zoom', t: 4900, dt: 10, events: 2, dx: 0, dy: 18, firstFrameMs: null,
          firstEventDrawMs: null, lastEventDrawMs: null, firstDrawMissingReason: 'no-draw-before-flush' },
        { op: 'zoom', t: 2950, dt: 220, dx: 0, dy: -140, x: 0.5, y: 0.5, kind: 'mouse', routed: 'zoom', from: 1.0, to: 2.1, firstFrameMs: 42.5, events: 6, maxGapMs: 51.0 },
      ],
      reproSteps: [
        'Open #k=*432&print=jets&chart=globe on spacesheep',
        'Drag pattern from (0.42, 0.51) to (0.68, 0.34) with flick',
        'Zoom in at center (-140px)',
      ],
    },
    {
      id: 102,
      gpuMetrics: { timerSupported: false, gpuTimerSamples: 0, gpuMsP50: null, gpuMsP95: null, gpuMsMax: null,
        gpuQueueMsMax: 80, gpuInFlightMax: 3 },
      ts: now - 14 * 60_000,
      receivedAt: now - 13.9 * 60_000,
      durationMs: 8200,
      sessionId: 'ses_m5_1',
      deviceId: 'dev_m5max',
      deviceName: 'MacBook Pro M5 Max',
      deviceClass: 'desktop',
      os: 'macOS 26.6',
      browser: 'Safari 26.6',
      gpu: 'Apple M5 Max GPU',
      vp: '1512x982',
      dpr: 2,
      host: 'github-pages',
      origin: 'https://yaroslavvb.github.io',
      app: 'cut',
      reason: 'periodic',
      sig: '*432',
      kind: '2d',
      print: 'kagome',
      chart: 'disc',
      mode: 'standard',
      jetsLook: '',
      zoom: 1.0,
      tier: 1,
      toy: false,
      decomposing: false,
      playing: true,
      startUrlHash: 'k=*432&print=kagome&chart=disc',
      urlHash: 'k=*432&print=kagome&chart=disc',
      frames: 492,
      fidGrade: 'sharp',
      skips: 0,
      anomalyCount: 1,
      anomalies: [{ tRelMs: 2100, kind: 'visual-stall', severity: 'high', mode: 'play', durationMs: 67, heldFrames: 4, meanStepPx: 2.5 }],
      totalSkips: 0,
      by: 'handover',
      fps: 60.0,
      hz: 60,
      drawHz: 60,
      pacerDiv: 1,
      slowFrames: 0,
      handoverUsualMs: 0.9,
      handoverMaxMs: 2.1,
      maxHandoverMs: 2.1,
      frameWorkUsualMs: 2.2,
      frameWorkMaxMs: 3.9,
      intervalP50Ms: 16.6,
      intervalP95Ms: 16.8,
      intervalP99Ms: 17.0,
      intervalWorstMs: 17.2,
      shownLatencyMs: 0,
      maxShownLateMs: 0,
      maxDelayMs: 3.9,
      primaryAction: 'play',
      actions: ['play', 'slide'],
      causes: {},
      slowNotes: [],
      topStages: [
        { name: 'kagome-gl', ms: 1.8 },
        { name: 'disc-draw', ms: 1.1 },
      ],
      skipEvents: [],
      trace: [
        { op: 'slide', t: 1100, dt: 600, cutId: 'c1', param: 'length', from: 1.1, to: 1.65 },
      ],
      reproSteps: [
        'Open #k=*432&print=kagome&chart=disc on github-pages',
        'Play animation and slide cut c1 length 1.1 -> 1.65',
      ],
    },
    {
      id: 103,
      gpuMetrics: { timerSupported: true, gpuTimerSamples: 0, gpuMsP50: null, gpuMsP95: null, gpuMsMax: null,
        fboPassesMax: 2 },
      skipBreakdown: { unknown: 2 },
      diagnostics: { panDrift: { v: 1, samples: 0, wheelSamples: 0, skipped: 3, flagged: 0 } },
      ts: now - 38 * 60_000,
      receivedAt: now - 37.9 * 60_000,
      durationMs: 5100,
      sessionId: 'ses_ipad_1',
      deviceId: 'dev_ipadm1',
      deviceName: 'iPad Pro M1',
      deviceClass: 'tablet',
      os: 'iPadOS 26.2',
      browser: 'Safari WebKit',
      gpu: 'Apple M1 GPU',
      vp: '1024x1366',
      dpr: 2,
      host: 'spacesheep',
      origin: 'https://spacesheep.dev',
      app: 'cut',
      reason: 'view-change',
      sig: '2*2',
      kind: '2d',
      print: 'ripples',
      chart: 'globe',
      mode: 'standard',
      jetsLook: '',
      zoom: 1.2,
      tier: 1,
      toy: false,
      decomposing: true,
      playing: false,
      startUrlHash: '#k=2*2&print=ripples&chart=globe',
      urlHash: '#k=2*2&print=ripples&chart=globe',
      frames: 306,
      fidGrade: 'sharp', fidWorstGrade: 'blurry',
      skips: 2,
      totalSkips: 2,
      by: 'handover',
      fps: 58.7,
      hz: 144,
      drawHz: 72,
      pacerDiv: 2,
      slowFrames: 3,
      handoverUsualMs: 1.8,
      handoverMaxMs: 9.4,
      maxHandoverMs: 9.4,
      frameWorkUsualMs: 4.1,
      frameWorkMaxMs: 11.2,
      intervalP50Ms: 16.7,
      intervalP95Ms: 17.5,
      intervalP99Ms: 21.3,
      intervalWorstMs: 24.5,
      shownLatencyMs: 0,
      maxShownLateMs: 0,
      maxDelayMs: 24.5,
      primaryAction: 'surface-drag',
      actions: ['surface-drag', 'decompose'],
      causes: { handover: 2 },
      slowNotes: ['ripples-gl 6.4ms'],
      topStages: [
        { name: 'ripples-gl', ms: 6.4 },
        { name: 'surface-mesh', ms: 3.1 },
      ],
      skipEvents: [
        { tRelMs: 2100, kinds: ['handover'], handedMs: 9.4, shownMs: 0, clockMs: 16.8, refreshes: 1, cause: 'handover' },
      ],
      trace: [
        { op: 'surface-drag', t: 1850, dt: 410, x0: 0.25, y0: 0.4, x1: 0.55, y1: 0.6 },
      ],
      reproSteps: [
        'Open #k=2*2&print=ripples&chart=globe',
        'Drag 3D surface from (0.25, 0.40) to (0.55, 0.60)',
      ],
    },
    {
      id: 104,
      gpuMetrics: { timerSupported: true, gpuTimerSamples: 1, gpuMsP50: 0, gpuMsP95: 0, gpuMsMax: 0 },
      ts: now - 95 * 60_000,
      receivedAt: now - 94.9 * 60_000,
      durationMs: 7000,
      sessionId: 'ses_pixel_1',
      deviceId: 'dev_pixel9',
      deviceName: 'Pixel 9 Pro XL',
      deviceClass: 'phone',
      os: 'Android 17',
      browser: 'Chrome 158',
      gpu: 'Mali-G715 Immortalis MC10',
      vp: '412x915',
      dpr: 3.1,
      host: 'local',
      origin: 'http://localhost:8080',
      app: 'cut',
      reason: 'motion-end',
      sig: '333',
      kind: '2d',
      print: 'pebbles',
      chart: 'disc',
      mode: 'standard',
      jetsLook: '',
      zoom: 1.0,
      tier: 0,
      toy: false,
      decomposing: false,
      playing: true,
      startUrlHash: '#k=333&print=pebbles&chart=disc',
      urlHash: '#k=333&print=pebbles&chart=disc',
      frames: 420,
      skips: 0,
      totalSkips: 0,
      by: 'shown',
      fps: 60.0,
      hz: 60,
      drawHz: 60,
      pacerDiv: 1,
      slowFrames: 0,
      handoverUsualMs: 1.2,
      handoverMaxMs: 3.1,
      maxHandoverMs: 3.1,
      frameWorkUsualMs: 3.0,
      frameWorkMaxMs: 4.4,
      intervalP50Ms: 16.6,
      intervalP95Ms: 16.8,
      intervalP99Ms: 17.1,
      intervalWorstMs: 17.3,
      shownLatencyMs: 3.2,
      maxShownLateMs: 4.1,
      maxDelayMs: 4.4,
      primaryAction: 'play',
      actions: ['play'],
      causes: {},
      slowNotes: [],
      topStages: [{ name: 'pebbles-gl', ms: 2.6 }],
      skipEvents: [],
      trace: [],
      reproSteps: ['Open #k=333&print=pebbles&chart=disc and press Play'],
    },
  ];

  // Orbiflow is a page of its own since Fri 11 Dec 2026 (app 'orbiflow'). Its one episode here is answered only to
  // a request for that page, so that the counts the checks above read for "all" stay as they were; and it comes
  // without reproUrls, so that the dashboard has to make the links itself, from the page of the episode.
  const orbiflowEpisodes = [{
    ...episodes[3],
    id: 105,
    diagnostics: { panDrift: { v: 1, samples: 6, wheelSamples: 0, skipped: 0, flagged: 0,
      maxErrorPx: 0, maxDxPx: 0, maxDyPx: 0 } },
    ts: now - 50 * 60_000,
    receivedAt: now - 49.9 * 60_000,
    host: 'spacesheep',
    origin: 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app',
    app: 'orbiflow',
    sig: '3333',
    print: 'jets',
    chart: 'disc',
    startUrlHash: 'k=3333&print=jets',
    urlHash: 'k=3333&print=jets',
    reproSteps: ['Open Orbiflow at #k=3333&print=jets'],
  }];

  function deviceLabel(devId) {
    const d = devices.get(devId);
    if (!d) return devId;
    return d.alias || d.autoName || devId;
  }

  function enrichEpisode(ep) {
    const label = deviceLabel(ep.deviceId);
    const cleanHash = String(ep.startUrlHash || '').replace(/^#/, '');
    if (ep.app === 'orbiflow') return { ...ep, deviceLabel: label };
    return {
      ...ep,
      deviceLabel: label,
      reproUrls: {
        githubPages: `https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#${cleanHash}&repro=${ep.id}`,
        spacesheep: `https://spacesheep.dev/@yaroslavvb/fenchel-nielsen#${cleanHash.replace(/\*/g, '%2A')}&repro=${ep.id}`,
      },
    };
  }

  function filterEpisodes(qs) {
    const win = qs.get('window') || '7d';
    const winMs = { '1h': h, '24h': 24 * h, '7d': 7 * 24 * h, '30d': 30 * 24 * h }[win] || null;
    const minTs = winMs ? now - winMs : 0;
    const dev = qs.get('device') || '';
    const host = qs.get('host') || 'all';
    const app = qs.get('app') || 'all';
    const sig = (qs.get('sig') || '').toLowerCase();
    const print = qs.get('print') || '';
    const action = qs.get('action') || '';
    const buildId = qs.get('buildId') || '';
    const hzParam = (qs.get('hz') || '').toLowerCase();
    const onlySkips = qs.get('onlySkips') === '1';
    const onlyPops = qs.get('onlyPops') === '1';
    const onlyTierChanges = qs.get('onlyTierChanges') === '1';
    const onlyBlurry = qs.get('onlyBlurry') === '1';
    const onlyGhosting = qs.get('onlyGhosting') === '1';
    const anomalyKind = qs.get('anomalyKind');
    const popKind = qs.get('popKind');
    const onlyAnomalies = qs.get('onlyAnomalies') === '1';
    const onlyIssues = qs.get('onlyIssues') === '1';
    const bucketFrom = qs.get('bucketFrom') ? Number(qs.get('bucketFrom')) : null;
    const bucketTo = qs.get('bucketTo') ? Number(qs.get('bucketTo')) : null;
    const aroundRaw = qs.get('around');
    const aroundTs = aroundRaw ? (/^\d{10,14}$/.test(aroundRaw) ? Number(aroundRaw) : Date.parse(aroundRaw)) : null;
    const aroundPadMs = (Number(qs.get('padSec')) || 120) * 1000;
    const session = qs.get('session') || '';
    const sortParam = (qs.get('sort') || 'ts').toLowerCase();

    const filtered = (app === 'orbiflow' ? orbiflowEpisodes : episodes).filter((ep) => {
      if (app !== 'all' && (ep.app || 'cut') !== app) return false;
      if (aroundTs !== null && Number.isFinite(aroundTs)) {
        const epStart = ep.episodeStartTs || Math.max(0, ep.ts - (ep.durationMs || 0));
        if (ep.ts < aroundTs - aroundPadMs || epStart > aroundTs + aroundPadMs) return false;
      } else if (minTs && ep.ts < minTs) {
        return false;
      }
      if (dev && ep.deviceId !== dev) return false;
      if (host !== 'all' && ep.host !== host) return false;
      if (sig && !ep.sig.toLowerCase().includes(sig)) return false;
      if (print && ep.print !== print) return false;
      if (action && ep.primaryAction !== action && !(ep.actions || []).includes(action)) return false;
      if (buildId && (ep.buildId || '') !== buildId) return false;
      const epHz = Number(ep.hz ?? 60);
      if (hzParam === '60' && !(epHz >= 50 && epHz <= 70)) return false;
      if (hzParam === '120' && !(epHz >= 110 && epHz <= 130)) return false;
      if (hzParam === 'other' && !(epHz > 0 && !(epHz >= 50 && epHz <= 70) && !(epHz >= 110 && epHz <= 130))) return false;
      if (hzParam && hzParam !== '60' && hzParam !== '120' && hzParam !== 'other' && /^\d+$/.test(hzParam) && epHz !== Number(hzParam)) return false;
      if (onlySkips && !(ep.skips > 0)) return false;
      if (onlyPops && !((ep.pops || 0) > 0)) return false;
      if (onlyTierChanges && !((ep.tierChanges || 0) > 0)) return false;
      if (onlyBlurry && !['soft', 'blurry'].includes(ep.fidWorstGrade || ep.fidGrade || '')) return false;
      if (onlyGhosting && !((ep.ghostMax || 0) >= 0.40)) return false;
      if (anomalyKind && !ep.anomalies?.some(an => an.kind === anomalyKind)) return false;
      if (popKind && !ep.popEvents?.some(pop => pop.kind === popKind)) return false;
      if (onlyAnomalies && !((ep.anomalyCount || 0) > 0 || (ep.blankFrames || 0) > 0)) return false;
      if (onlyIssues && !(ep.skips > 0 || (ep.pops || 0) > 0 || (ep.tierChanges || 0) > 0 || ['soft', 'blurry'].includes(ep.fidWorstGrade || ep.fidGrade || '') || (ep.ghostMax || 0) >= 0.40 || (ep.anomalyCount || 0) > 0 || (ep.blankFrames || 0) > 0)) return false;
      if (bucketFrom !== null && ep.ts < bucketFrom) return false;
      if (bucketTo !== null && ep.ts > bucketTo) return false;
      if (session && ep.sessionId !== session) return false;
      return true;
    }).map(enrichEpisode);
    if (sortParam === 'pops') filtered.sort((a, b) => (b.pops || 0) - (a.pops || 0) || b.ts - a.ts);
    else if (sortParam === 'ghost') filtered.sort((a, b) => (b.ghostMax || 0) - (a.ghostMax || 0) || b.ts - a.ts);
    else if (sortParam === 'anomalies') filtered.sort((a, b) => (b.anomalyCount || 0) - (a.anomalyCount || 0) || b.ts - a.ts);
    return filtered;
  }

  function buildSummary(qs) {
    const list = filterEpisodes(qs);
    const totalEpisodes = list.length;
    const skippedEpisodes = list.filter((e) => e.skips > 0).length;
    const smoothEpisodes = totalEpisodes - skippedEpisodes;
    const hz60Episodes = list.filter((e) => e.hz >= 50 && e.hz <= 70).length;
    const hz120Episodes = list.filter((e) => e.hz >= 110 && e.hz <= 130).length;
    const hzOtherEpisodes = list.filter((e) => e.hz > 0 && !(e.hz >= 50 && e.hz <= 70) && !(e.hz >= 110 && e.hz <= 130)).length;
    const totalSkips = list.reduce((a, e) => a + e.skips, 0);
    const totalPops = list.reduce((a, e) => a + (e.pops || 0), 0);
    const poppedEpisodes = list.filter((e) => (e.pops || 0) > 0).length;
    const totalTierChanges = list.reduce((a, e) => a + (e.tierChanges || 0), 0);
    const tierChangedEpisodes = list.filter((e) => (e.tierChanges || 0) > 0).length;
    const softEpisodes = list.filter((e) => (e.fidWorstGrade || e.fidGrade) === 'soft').length;
    const blurryEpisodes = list.filter((e) => (e.fidWorstGrade || e.fidGrade) === 'blurry').length;
    const ghostedEpisodes = list.filter((e) => (e.ghostMax || 0) >= 0.40).length;
    const severeGhostEpisodes = list.filter((e) => (e.ghostMax || 0) >= 0.70).length;
    const anomalyEpisodes = list.filter((e) => (e.anomalyCount || 0) > 0 || (e.blankFrames || 0) > 0).length;
    const totalAnomalies = list.reduce((a, e) => a + (e.anomalyCount || 0), 0);
    const skipBreakdown = { cpuJs: 0, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 0, inputCadence: 0, displayExternal: 0, unknown: 0 };
    const byBuildMap = new Map();
    const gpuHotspots = [];
    for (const ep of list) {
      const sb = ep.skipBreakdown || ep.diagnostics?.skipBreakdown;
      if (sb) {
        for (const k of Object.keys(skipBreakdown)) skipBreakdown[k] += Number(sb[k] || 0);
      }
      const bk = ep.buildId || 'untagged';
      if (!byBuildMap.has(bk)) {
        byBuildMap.set(bk, { buildId: bk, episodes: 0, skips: 0, pops: 0, frames: 0, skipRatePer1kFrames: 0, popRatePer1kFrames: 0, gpuMsP95Max: 0, maxDelayMs: 0, lastTs: 0 });
      }
      const bg = byBuildMap.get(bk);
      bg.episodes += 1;
      bg.skips += ep.skips;
      bg.pops += ep.pops || 0;
      bg.frames += ep.frames;
      bg.skipRatePer1kFrames = bg.frames > 0 ? (bg.skips / bg.frames) * 1000 : 0;
      bg.popRatePer1kFrames = bg.frames > 0 ? (bg.pops / bg.frames) * 1000 : 0;
      bg.maxDelayMs = Math.max(bg.maxDelayMs, ep.maxDelayMs);
      bg.lastTs = Math.max(bg.lastTs, ep.ts);
      if (ep.gpuMetrics) {
        bg.gpuMsP95Max = Math.max(bg.gpuMsP95Max, ep.gpuMetrics.gpuMsP95 || 0);
        gpuHotspots.push({
          deviceId: ep.deviceId, deviceLabel: ep.deviceLabel, sig: ep.sig, print: ep.print, chart: ep.chart,
          gpuMsP95: ep.gpuMetrics.gpuMsP95, gpuMsMax: ep.gpuMetrics.gpuMsMax,
          gpuQueueMsMax: ep.gpuMetrics.gpuQueueMsMax, gpuInFlightMax: ep.gpuMetrics.gpuInFlightMax,
          fboPassesMax: ep.gpuMetrics.fboPassesMax, drawCallsMax: ep.gpuMetrics.drawCallsMax,
          compiles: ep.gpuMetrics.compilesInEpisode || 0, fboAllocs: ep.gpuMetrics.fboAllocsInEpisode || 0,
          sampleEpisodeId: ep.id,
        });
      }
    }
    const availMap = new Map();
    for (const ep of episodes) {
      if (!ep.buildId) continue;
      if (!availMap.has(ep.buildId)) availMap.set(ep.buildId, { buildId: ep.buildId, episodes: 0, skips: 0, pops: 0, lastTs: 0 });
      const ab = availMap.get(ep.buildId);
      ab.episodes += 1; ab.skips += ep.skips; ab.pops += ep.pops || 0; ab.lastTs = Math.max(ab.lastTs, ep.ts);
    }
    const totalBlankFrames = list.reduce((a, e) => a + (e.blankFrames || 0), 0);
    const maxGhostScore = Math.max(0, ...list.map((e) => e.ghostMax || 0));
    const maxGhostStepPx = Math.max(0, ...list.map((e) => e.ghostStepPx || 0));
    const anomalyKinds = {};
    for (const e of list) {
      for (const an of e.anomalies || []) {
        if (an && an.kind) anomalyKinds[an.kind] = (anomalyKinds[an.kind] || 0) + 1;
      }
    }
    const totalPopReadbacks = list.reduce((a, e) => a + (e.popReadbacks || 0), 0);
    const maxPopScore = Math.max(0, ...list.map((e) => e.maxPopScore || 0));
    const ppts = list.map((e) => e.fidWorstPpt || e.fidPpt || 0).filter((v) => v > 0);
    const worstPpt = ppts.length ? Math.max(...ppts) : null;
    const totalFrames = list.reduce((a, e) => a + e.frames, 0);
    const skipRatePer1kFrames = totalFrames > 0 ? (totalSkips / totalFrames) * 1000 : 0;
    const worstHandoverMs = Math.max(0, ...list.map((e) => e.handoverMaxMs));
    const worstFrameWorkMs = Math.max(0, ...list.map((e) => e.frameWorkMaxMs));
    const worstIntervalMs = Math.max(0, ...list.map((e) => e.intervalWorstMs));
    const worstShownLateMs = Math.max(0, ...list.map((e) => e.maxShownLateMs));

    const bucketSize = 30 * 60_000;
    const startBucket = Math.floor((now - 2 * h) / bucketSize) * bucketSize;
    const timeline = [];
    for (let i = 0; i < 5; i++) {
      const bTs = startBucket + i * bucketSize;
      const bEnd = bTs + bucketSize;
      const inB = list.filter((e) => e.ts >= bTs && e.ts < bEnd);
      timeline.push({
        bucketTs: bTs,
        bucketEndTs: bEnd,
        episodes: inB.length,
        skippedEpisodes: inB.filter((e) => e.skips > 0).length,
        smoothEpisodes: inB.filter((e) => e.skips === 0).length,
        skips: inB.reduce((a, e) => a + e.skips, 0),
        pops: inB.reduce((a, e) => a + (e.pops || 0), 0),
        tierChanges: inB.reduce((a, e) => a + (e.tierChanges || 0), 0),
        anomalies: inB.reduce((a, e) => a + (e.anomalyCount || 0), 0),
        blankFrames: inB.reduce((a, e) => a + (e.blankFrames || 0), 0),
        ghostedEpisodes: inB.filter((e) => (e.ghostMax || 0) >= 0.40).length,
        maxPopScore: Math.max(0, ...inB.map((e) => e.maxPopScore || 0)),
        maxGhostScore: Math.max(0, ...inB.map((e) => e.ghostMax || 0)),
        frames: inB.reduce((a, e) => a + e.frames, 0),
        maxDelayMs: Math.max(0, ...inB.map((e) => e.maxDelayMs)),
        maxHandoverMs: Math.max(0, ...inB.map((e) => e.handoverMaxMs)),
        maxWorkMs: Math.max(0, ...inB.map((e) => e.frameWorkMaxMs)),
        maxIntervalMs: Math.max(0, ...inB.map((e) => e.intervalWorstMs)),
        maxShownLateMs: Math.max(0, ...inB.map((e) => e.maxShownLateMs)),
      });
    }

    const byComboMap = new Map();
    const byActionMap = new Map();
    const byPrintMap = new Map();
    const byOrbMap = new Map();
    const byHzMap = new Map();
    const sesMap = new Map();

    for (const ep of list) {
      const cKey = `${ep.sig}|${ep.print}|${ep.chart}|${ep.deviceId}`;
      if (!byComboMap.has(cKey)) {
        byComboMap.set(cKey, {
          key: cKey, sig: ep.sig, kind: ep.kind, print: ep.print, chart: ep.chart, mode: ep.mode,
          primaryAction: ep.primaryAction, deviceId: ep.deviceId, deviceLabel: ep.deviceLabel, deviceClass: ep.deviceClass,
          episodes: 0, skippedEpisodes: 0, smoothEpisodes: 0, skips: 0, pops: 0, tierChanges: 0, maxPopScore: 0, worstPpt: null, frames: 0,
          skipRatePer1kFrames: 0, avgFps: ep.fps, avgHz: ep.hz || 60, avgDrawHz: ep.drawHz || 60, maxPacerDiv: ep.pacerDiv || 1,
          maxHandoverMs: 0, maxWorkMs: 0, maxIntervalMs: 0, maxShownLateMs: 0, maxDelayMs: 0,
          gpuMsP95: ep.gpuMetrics?.gpuMsP95 || 0, fboPassesMax: ep.gpuMetrics?.fboPassesMax || 0, drawCallsMax: ep.gpuMetrics?.drawCallsMax || 0,
          topStages: ep.topStages, causes: ep.causes, slowNotes: ep.slowNotes, lastTs: ep.ts,
          anomalyKinds: (ep.anomalies || []).reduce((acc, a) => { if (a?.kind) acc[a.kind] = (acc[a.kind] || 0) + 1; return acc; }, {}),
          sampleEpisodeId: ep.id, sampleStartHash: ep.startUrlHash, sampleHost: ep.host, sampleApp: ep.app, reproUrls: ep.reproUrls,
        });
      }
      const cg = byComboMap.get(cKey);
      cg.episodes++;
      if (ep.skips > 0) cg.skippedEpisodes++; else cg.smoothEpisodes++;
      cg.skips += ep.skips;
      cg.pops += ep.pops || 0;
      cg.popCauses = popCausesOf([ep], cg.popCauses);
      cg.tierChanges += ep.tierChanges || 0;
      cg.maxPopScore = Math.max(cg.maxPopScore, ep.maxPopScore || 0);
      if (ep.fidWorstPpt) cg.worstPpt = Math.max(cg.worstPpt || 0, ep.fidWorstPpt);
      cg.frames += ep.frames;
      cg.skipRatePer1kFrames = cg.frames > 0 ? (cg.skips / cg.frames) * 1000 : 0;
      cg.maxHandoverMs = Math.max(cg.maxHandoverMs, ep.handoverMaxMs);
      cg.maxWorkMs = Math.max(cg.maxWorkMs, ep.frameWorkMaxMs);
      cg.maxIntervalMs = Math.max(cg.maxIntervalMs, ep.intervalWorstMs);
      cg.maxShownLateMs = Math.max(cg.maxShownLateMs, ep.maxShownLateMs);
      cg.maxDelayMs = Math.max(cg.maxDelayMs, ep.maxDelayMs);

      const addGroup = (map, key, extra) => {
        if (!map.has(key)) {
          map.set(key, { ...extra, episodes: 0, skips: 0, frames: 0, skipRatePer1kFrames: 0, maxDelayMs: 0, maxHandoverMs: 0, maxWorkMs: 0, maxShownLateMs: 0 });
        }
        const g = map.get(key);
        g.episodes++;
        g.skips += ep.skips;
        g.frames += ep.frames;
        g.skipRatePer1kFrames = g.frames > 0 ? (g.skips / g.frames) * 1000 : 0;
        g.maxDelayMs = Math.max(g.maxDelayMs, ep.maxDelayMs);
        g.maxHandoverMs = Math.max(g.maxHandoverMs, ep.handoverMaxMs);
        g.maxWorkMs = Math.max(g.maxWorkMs, ep.frameWorkMaxMs);
        g.maxShownLateMs = Math.max(g.maxShownLateMs, ep.maxShownLateMs);
      };

      addGroup(byActionMap, ep.primaryAction, { action: ep.primaryAction });
      addGroup(byPrintMap, ep.print, { print: ep.print });
      addGroup(byOrbMap, ep.sig, { sig: ep.sig, kind: ep.kind });

      const epHz = Number(ep.hz || 60);
      const epDiv = Number(ep.pacerDiv || 1);
      const epDrawHz = Number(ep.drawHz || 60);
      const hzBucket = (epHz >= 50 && epHz <= 70)
        ? '60 Hz'
        : (epHz >= 110 && epHz <= 130 ? (epDiv >= 2 ? `120 Hz (div${epDiv})` : '120 Hz (div1)') : 'Other Hz');
      if (!byHzMap.has(hzBucket)) {
        byHzMap.set(hzBucket, {
          hzBucket, episodes: 0, skips: 0, frames: 0, skipRatePer1kFrames: 0,
          fpsSum: 0, drawHzSum: 0, hzSum: 0, maxPacerDiv: 0, avgFps: 0, avgHz: 0, avgDrawHz: 0,
          maxDelayMs: 0, maxHandoverMs: 0, maxWorkMs: 0, maxShownLateMs: 0,
        });
      }
      const hg = byHzMap.get(hzBucket);
      hg.episodes++;
      hg.skips += ep.skips;
      hg.frames += ep.frames;
      hg.skipRatePer1kFrames = hg.frames > 0 ? (hg.skips / hg.frames) * 1000 : 0;
      hg.fpsSum += ep.fps;
      hg.hzSum += epHz;
      hg.drawHzSum += epDrawHz;
      hg.avgFps = hg.fpsSum / hg.episodes;
      hg.avgHz = hg.hzSum / hg.episodes;
      hg.avgDrawHz = hg.drawHzSum / hg.episodes;
      hg.maxPacerDiv = Math.max(hg.maxPacerDiv, epDiv);
      hg.maxDelayMs = Math.max(hg.maxDelayMs, ep.maxDelayMs);
      hg.maxHandoverMs = Math.max(hg.maxHandoverMs, ep.handoverMaxMs);
      hg.maxWorkMs = Math.max(hg.maxWorkMs, ep.frameWorkMaxMs);
      hg.maxShownLateMs = Math.max(hg.maxShownLateMs, ep.maxShownLateMs);

      if (!sesMap.has(ep.sessionId)) {
        sesMap.set(ep.sessionId, {
          sessionId: ep.sessionId, deviceId: ep.deviceId, deviceLabel: ep.deviceLabel, deviceClass: ep.deviceClass,
          host: ep.host, app: ep.app, startTs: ep.ts, endTs: ep.ts + ep.durationMs, durationMs: ep.durationMs,
          episodes: 0, skippedEpisodes: 0, skips: 0, frames: 0, maxDelayMs: 0, steps: [],
        });
      }
      const sg = sesMap.get(ep.sessionId);
      sg.startTs = Math.min(sg.startTs, ep.ts);
      sg.endTs = Math.max(sg.endTs, ep.ts + ep.durationMs);
      sg.durationMs = sg.endTs - sg.startTs;
      sg.episodes++;
      if (ep.skips > 0) sg.skippedEpisodes++;
      sg.skips += ep.skips;
      sg.frames += ep.frames;
      sg.maxDelayMs = Math.max(sg.maxDelayMs, ep.maxDelayMs);
      sg.steps.push({ episodeId: ep.id, ts: ep.ts, sig: ep.sig, print: ep.print, chart: ep.chart, primaryAction: ep.primaryAction, skips: ep.skips, frames: ep.frames, maxDelayMs: ep.maxDelayMs });
    }

    const devicesArr = [...devices.values()].map((d) => {
      const devEps = episodes.filter((e) => e.deviceId === d.deviceId);
      return {
        ...d,
        deviceLabel: deviceLabel(d.deviceId),
        episodes: devEps.length,
        totalEpisodes: devEps.length,
        totalSkips: devEps.reduce((a, e) => a + e.skips, 0),
        skips: devEps.reduce((a, e) => a + e.skips, 0),
      };
    });

    return {
      window: qs.get('window') || '7d',
      kpis: {
        interaction: interactionFromEpisodes(list),
        webkitBegunLate: list.some(e => e.id === 101) ? 2 : null,
        cpuPressure: {
          observedEpisodes: list.filter(e => e.id === 101).length, unknownEpisodes: list.filter(e => e.id !== 101).length,
          confoundedEpisodes: list.filter(e => e.id === 101).length, confoundedSkips: list.find(e => e.id === 101)?.skips || 0,
        },
        totalEpisodes,
        skippedEpisodes,
        smoothEpisodes,
        hz60Episodes,
        hz120Episodes,
        hzOtherEpisodes,
        poppedEpisodes,
        tierChangedEpisodes,
        softEpisodes,
        blurryEpisodes,
        ghostedEpisodes,
        severeGhostEpisodes,
        anomalyEpisodes,
        totalSkips,
        totalPops,
        totalTierChanges,
        totalPopReadbacks,
        totalAnomalies,
        totalBlankFrames,
        maxPopScore,
        maxGhostScore,
        maxGhostStepPx,
        anomalyKinds,
        popCauses: popCausesOf(list),
        skipBreakdown,
        worstPpt,
        totalFrames,
        skipRatePer1kFrames,
        skippedPct: totalEpisodes > 0 ? (skippedEpisodes / totalEpisodes) * 100 : 0,
        worstHandoverMs,
        worstFrameWorkMs,
        worstIntervalMs,
        worstShownLateMs,
        worstDelayMs: Math.max(worstHandoverMs, worstFrameWorkMs, worstIntervalMs, worstShownLateMs),
        activeDevices: new Set(list.map((e) => e.deviceId)).size,
        activeSessions: sesMap.size,
      },
      timeline,
      skipBreakdown,
      gpuHotspots,
      byBuildId: [...byBuildMap.values()],
      availableBuilds: [...availMap.values()],
      byCombo: [...byComboMap.values()].sort((a, b) => b.skips - a.skips || b.maxDelayMs - a.maxDelayMs),
      byAction: [...byActionMap.values()].sort((a, b) => b.skips - a.skips),
      byPrint: [...byPrintMap.values()].sort((a, b) => b.skips - a.skips),
      byOrbifold: [...byOrbMap.values()].sort((a, b) => b.skips - a.skips),
      byHz: [...byHzMap.values()].sort((a, b) => b.skips - a.skips || b.episodes - a.episodes),
      devices: devicesArr,
      sessions: [...sesMap.values()],
      cfUsage: {
        plan: 'paid',
        limitsMonthly: { rowsRead: 25_000_000_000, rowsWritten: 50_000_000, workerReqs: 10_000_000 },
        dayUtc: '2026-12-08',
        resetsAtUtc: new Date(Date.now() + 8 * 3600_000).toISOString(),
        updatedAt: Date.now(),
        limits: {
          rowsReadDaily: 833_333_333,
          rowsWrittenDaily: 1_666_667,
          workerReqsDaily: 333_333,
          storageBytes: 10 * 1024 ** 3,
        },
        today: {
          rowsRead: 142_500,
          rowsWritten: 3_400,
          workerReqs: 1_280,
          d1Queries: 420,
          dbSizeBytes: 27_053_260,
        },
        pct: {
          rowsRead: 0.02,
          rowsWritten: 0.2,
          workerReqs: 0.38,
          storage: 0.25,
        },
      },
    };
  }

  return {
    devices,
    getEpisodes: () => episodes,
    getOrbiflowEpisodes: () => orbiflowEpisodes,
    filterEpisodes,
    buildSummary,
    enrichEpisode,
    deleteEpisodes(devId) {
      if (devId) episodes = episodes.filter((e) => e.deviceId !== devId);
      else episodes = [];
    },
  };
}

async function checkEpisodeLinks(page, baseUrl, store, requests, phone) {
  const go = query => page.goto(baseUrl + '/?' + query, { waitUntil: 'domcontentloaded' });
  const open = '#inspector-backdrop.open';
  const trace = open + ' #repro-gh-link';
  const around = String(store.getOrbiflowEpisodes()[0].ts);
  // The selected recording need not be on the first page of the filtered list.
  const filters = { app: 'orbiflow', buildId: 'abcdef1', around, padSec: '45' };
  await page.setViewportSize(phone.viewport);
  const start = requests.length;
  await go(new URLSearchParams({ ...filters, episode: '105' }));
  await page.waitForSelector(trace);
  assert.match(await page.textContent('#inspector-title'), /^Episode #105 · 3333 · jets$/);
  assert.equal(await page.getAttribute('#copy-cli-repro-btn', 'data-cli'), 'node tools/repro-episode.mjs 105');
  const query = new URLSearchParams(requests.slice(start).find(r => r.path === '/api/episodes').query);
  for (const [key, value] of Object.entries(filters)) assert.equal(query.get(key), value);
  assert.equal(query.has('episode'), false);
  assert.equal(requests.slice(start).filter(r => r.path === '/api/episodes/105').length, 1);

  const beforeInvalid = requests.length;
  for (const invalid of ['', '0', '-1', '10.5', '1e2', '9007199254740992', '101&episode=105']) {
    await go('episode=' + invalid);
    await page.waitForSelector('[data-inspect-id="101"]');
    assert.equal(await page.locator(open).count(), 0, invalid);
  }
  assert.ok(!requests.slice(beforeInvalid).some(r => r.path.startsWith('/api/episodes/')));

  // A different trace must never stand in for an unavailable recording.
  await page.route('**/api/episodes/999', r => r.fulfill({ json: { id: 101 } }), { times: 1 });
  await go('episode=999');
  await page.waitForSelector(open + ' .sev-crit');
  assert.match(await page.textContent('#inspector-body'), /Failed to load episode #999/);

  // Hold a linked response until the reader has closed it and selected a row.
  let release;
  const delay = new Promise(resolve => { release = resolve; });
  await page.route('**/api/episodes/105', async route => { await delay; await route.continue(); }, { times: 1 });
  await go('episode=105');
  await page.click('#inspector-close-btn');
  await page.click('[data-inspect-id="101"]');
  await page.waitForSelector(trace);
  release();
  await page.waitForLoadState('networkidle');
  assert.match(await page.textContent('#inspector-title'), /^Episode #101 ·/);
}

async function run() {
  const html = fs.readFileSync(htmlPath, 'utf8');
  // Verify self-contained single HTML: no external CDN <script src=...> or <link rel=stylesheet href=https://...>
  assert.ok(!/<script[^>]+src=["']https?:\/\//i.test(html), 'public/index.html must not load external scripts');
  assert.ok(!/<link[^>]+href=["']https?:\/\//i.test(html), 'public/index.html must not load external stylesheets');
  assert.ok(html.includes('https://fn-telemetry.mathornament.workers.dev'), 'must include default workers.dev API fallback');

  const store = makeMockStore();
  const requests = [];

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url || '/', `http://${req.headers.host}`);
    requests.push({ method: req.method, path: u.pathname, query: u.search });

    if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && u.pathname === '/api/summary') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(store.buildSummary(u.searchParams)));
      return;
    }

    if (req.method === 'GET' && u.pathname === '/api/swipes') {
      const list = store.filterEpisodes(u.searchParams);
      const swipes = list.length ? [
        {
          id: 1,
          episodeId: 101,
          ts: Date.now() - 240_000,
          sig: '*432',
          kind: 'S',
          print: 'jets',
          chart: 'globe',
          dir: 'vert',
          flick: true,
          ptr: 'touch',
          dtMs: 82,
          coastMs: 390,
          dist: 0.34,
          straightness: 0.96,
          vMean: 4.15,
          vRelease: 2.9,
          vPeakPx: 2150,
          skips: 2,
          pops: 0,
          handedMaxMs: 5.8,
          surrogate: true,
        },
        {
          id: 2,
          episodeId: 101,
          ts: Date.now() - 220_000,
          sig: '3333',
          kind: 'H',
          print: 'jets',
          chart: 'disc',
          dir: 'diag',
          flick: true,
          ptr: 'touch',
          dtMs: 96,
          coastMs: 410,
          dist: 0.28,
          straightness: 0.93,
          vMean: 2.92,
          vRelease: 2.1,
          vPeakPx: 1620,
          skips: 0,
          pops: 0,
          handedMaxMs: 1.9,
          surrogate: true,
        },
      ] : [];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        total: swipes.length,
        totalSwipes: swipes.length,
        flicks: swipes.length,
        drags: 0,
        touchSwipes: swipes.length,
        mouseSwipes: 0,
        surrogateSwipes: swipes.length,
        totalSkips: list.length ? 2 : 0,
        totalPops: 0,
        quantiles: {
          dtMs: { p25: 82, p50: 89, p75: 96, p90: 96, max: 96 },
          dist: { p25: 0.28, p50: 0.31, p75: 0.34, p90: 0.34, max: 0.34 },
          vMean: { p25: 2.92, p50: 3.54, p75: 4.15, p90: 4.15, max: 4.15 },
          vRelease: { p25: 2.1, p50: 2.5, p75: 2.9, p90: 2.9, max: 2.9 },
          vPeakPx: { p25: 1620, p50: 1885, p75: 2150, p90: 2150, max: 2150 },
          coastMs: { p25: 390, p50: 400, p75: 410, p90: 410, max: 410 },
          handedMaxMs: { p25: 1.9, p50: 3.85, p75: 5.8, p90: 5.8, max: 5.8 },
        },
        byDir: {
          vert: { count: 1, pct: 50, skips: 2 },
          diag: { count: 1, pct: 50, skips: 0 },
          horiz: { count: 0, pct: 0, skips: 0 },
        },
        byCombo: [],
        swipes,
        ...(u.searchParams.get('includeCorpus') === '1' && { corpus: mockCorpus(list) }),
      }));
      return;
    }

    if (req.method === 'GET' && u.pathname === '/api/swipes/corpus') {
      const list = store.filterEpisodes(u.searchParams);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(mockCorpus(list)));
      return;
    }
    function mockCorpus(list) {
      return {
        summary: { totalSwipes: list.length ? 2 : 0 },
        archetypes: [],
        combos: list.length ? [{
          sig: '*432', kind: 'S', print: 'jets', chart: 'globe', swipes: 1, flicks: 1, skips: 2, pops: 0,
          dominantDir: 'vert', medianDtMs: 82, medianDist: 0.34, medianVMean: 4.15,
          sampleSwipe: { episodeId: 101 },
        }] : [],
      };
    }

    if (req.method === 'GET' && u.pathname === '/api/episodes') {
      const list = store.filterEpisodes(u.searchParams);
      const sort = u.searchParams.get('sort') || 'ts';
      if (sort === 'skips') list.sort((a, b) => b.skips - a.skips);
      else if (sort === 'pops') list.sort((a, b) => (b.pops || 0) - (a.pops || 0));
      else if (sort === 'popscore') list.sort((a, b) => (b.maxPopScore || 0) - (a.maxPopScore || 0));
      else if (sort === 'tierchanges') list.sort((a, b) => (b.tierChanges || 0) - (a.tierChanges || 0));
      else if (sort === 'delay') list.sort((a, b) => b.maxDelayMs - a.maxDelayMs);
      else list.sort((a, b) => b.ts - a.ts);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const episodes = u.searchParams.get('compact') === '1'
        ? list.map(({ diagnostics: d, popEvents, ...ep }) => ({ ...ep, ui: d?.ui, loadContext: d?.loadContext, panDrift: d?.panDrift,
          popCauses: popCausesOf([{ popEvents }]), transportTrim: d?.transportTrim,
          // Mirror rowToEpisode's flat compact fields. It retains the final
          // zoom, plus a change flag on Jets and Fluid, without the range.
          ...(['jets', 'fluid'].includes(ep.print) && d?.zoomRange && d.zoomRange.min !== d.zoomRange.max
            ? { jetsZoomChanged: true } : {}),
          skipMeter: d?.skipMeter, playBoundary: d?.playBoundary, cutBands: d?.cutBands,
          surfaceAliasQueued: d?.surfaceAliasQueued, surfaceAliasChecks: d?.surfaceAliasChecks,
          surfaceAliasRisks: d?.surfaceAliasRisks, firstInteractionMs: d?.firstInteractionMs,
          firstDraw: d?.firstDraw, inputToHandoffMs: d?.inputToHandoffMs, inputToShownMs: d?.inputToShownMs,
          cameraResponse: d?.cameraResponse,
          copyChecks: d?.copyChecks, unalignedChecks: d?.unalignedChecks,
          layoutChecks: d?.layoutChecks, figureChecks: d?.figureChecks,
          visiblePanes: d?.visiblePanes, patternViewportFits: d?.patternViewportFits, surfaceViewportFits: d?.surfaceViewportFits,
          longTasks: d?.longTaskCount, maxLongTaskMs: d?.maxLongTaskMs }))
        : list;
      res.end(JSON.stringify({ total: list.length, limit: 100, offset: 0, episodes }));
      return;
    }

    const epMatch = u.pathname.match(/^\/api\/episodes\/(\d+)$/);
    if (req.method === 'GET' && epMatch) {
      const id = Number(epMatch[1]);
      const ep = [...store.getEpisodes(), ...store.getOrbiflowEpisodes()].find((e) => e.id === id);
      if (!ep) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'not found' }));
        return;
      }
      if (u.searchParams.get('format') === 'md') {
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
        res.end(`# Episode #${id} Repro\n- Sig: ${ep.sig}\n- Print: ${ep.print}\n- Skips: ${ep.skips}\n`);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(store.enrichEpisode(ep)));
      return;
    }

    if (req.method === 'GET' && u.pathname === '/api/export') {
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
      const title = u.searchParams.get('app') === 'cut'
        ? '# Fenchel–Nielsen Telemetry Perf Brief'
        : '# Orbiflow Telemetry Perf Brief';
      res.end(`${title}\nTotal Skips: 9 across 4 episodes.\n`);
      return;
    }

    const devMatch = u.pathname.match(/^\/api\/devices\/([^/]+)$/);
    // (deleting records and renaming a device take the key, as the Worker has it)
    if (req.method === 'DELETE' || req.method === 'PATCH') {
      const key = req.headers['x-telemetry-key'] || '';
      keysSeen.push(`${req.method} ${key || 'none'}`);
      if (key !== WRITE_KEY) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, needsKey: true, error: key ? 'that is not the key' : 'a key is needed to delete records or rename a device' }));
        return;
      }
    }
    if (req.method === 'PATCH' && devMatch) {
      let body = '';
      for await (const chunk of req) body += chunk;
      const parsed = JSON.parse(body || '{}');
      const devId = decodeURIComponent(devMatch[1]);
      const d = store.devices.get(devId);
      if (!d) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false }));
        return;
      }
      d.alias = String(parsed.alias || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, deviceId: devId, alias: d.alias }));
      return;
    }

    if (req.method === 'DELETE' && u.pathname === '/api/episodes') {
      assert.equal(u.searchParams.get('confirm'), '1', 'DELETE must require confirm=1');
      store.deleteEpisodes(u.searchParams.get('device') || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false }));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const [laptop, phone] = pick('laptop,pixel-9');
    const context = await browser.newContext({ viewport: laptop.viewport });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    if (process.argv.includes('--overload') || !process.argv.some(s => ['--quota', '--cadence', '--episode'].includes(s))) {
      await checkOverload({ context, baseUrl, phone, laptop, screenshotDir: SCREENSHOT_DIR });
      console.log('PASS: overload recovery, partial results, single-flight filters and lazy swipe analysis');
      if (process.argv.includes('--overload')) return;
      await checkPopCounts({ context, baseUrl, phone, laptop, screenshotDir: SCREENSHOT_DIR });
      console.log('PASS: the old count of pops and the new one are told apart');
    }
    if (!process.argv.includes('--quota') && !process.argv.includes('--cadence')) {
      await checkEpisodeLinks(page, baseUrl, store, requests, phone);
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(consoleErrors, []);
      console.log('PASS: direct episode links, filters, invalid IDs and late replies');
      if (process.argv.includes('--episode')) return;
      await page.setViewportSize(laptop.viewport);
    }
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    const quota = page.locator('#cf-quota-strip');
    await page.waitForSelector('#cf-quota-items [data-quota="rowsRead"]');
    assert.equal(await quota.getAttribute('aria-label'), 'Cloudflare Paid usage');
    assert.doesNotMatch(await quota.innerHTML(), /free[ -](limits|tier|plan)/i);
    const usage = await quota.textContent();
    for (const expected of ['Cloudflare Paid', 'Daily targets', '142.5k / 833.3M', '3.4k / 1.67M',
      '1.28k / 333.3k', '25.8 MB / 10 GB', '25B included per month', '50M included per month',
      '10M included per month', 'Database capacity']) assert.ok(usage.includes(expected), expected);
    if (process.argv.includes('--quota')) {
      for (const device of [laptop, phone]) {
        await page.setViewportSize(device.viewport);
        await quota.screenshot({ path: path.join(SCREENSHOT_DIR, 'quota-' + device.id + '.png') });
        assert.ok(await quota.evaluate(el => [el, ...el.querySelectorAll('.cf-quota-item, .cf-quota-val')]
          .every(item => item.scrollWidth <= item.clientWidth + 1)), device.id + ' usage fits');
      }
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(consoleErrors, []);
      console.log('PASS: paid plan, daily targets, monthly amounts and storage fit laptop and phone');
      return;
    }
    await checkCadence({ page, phone, laptop, screenshotDir: SCREENSHOT_DIR });
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(pageErrors, []);
    if (process.argv.includes('--cadence')) {
      console.log(`PASS: frame timing on ${phone.id} and ${laptop.id}. Screenshots in ${SCREENSHOT_DIR}`);
      return;
    }
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    // 1. Verify KPIs, Cloudflare quota strip, Operations Log default view, IP/Location column, and Device dropdown
    await page.waitForFunction(() => document.getElementById('kpi-skips')?.textContent?.trim() === '9');
    assert.equal(await page.title(), 'Orbiflow Operations & Skip Telemetry');
    assert.equal((await page.textContent('header.topbar h1')).trim(), 'Orbiflow Operations & Skip Telemetry');
    assert.equal((await page.textContent('#app-pills [data-app="orbiflow"]')).trim(), 'Orbiflow');
    assert.equal((await page.textContent('#app-pills [data-app="cut"]')).trim(), 'Fenchel–Nielsen');
    assert.ok((await page.textContent('#last-ingested')).includes('Last ingested'), 'Header must display Last ingested freshness indicator');
    assert.ok(requests.some((r) => r.path === '/api/summary' && /[?&]_live=1(&|$)/.test(r.query)), 'Initial dashboard load must pass _live=1');
    assert.equal(await page.locator('#devices-drawer').count(), 0, 'Devices pill drawer must be removed');
    assert.equal(await page.locator('#filter-device').isVisible(), true, 'Device dropdown must be visible above the table');
    assert.equal(await page.getAttribute('[data-tab="operations"]', 'aria-selected'), 'true', 'Operations Log must be the default tab');
    assert.equal(await page.locator('#tab-panel-operations').isVisible(), true, 'Operations Log panel must be visible by default');
    assert.equal(await page.locator('#tab-panel-operations tbody tr').count(), 4);
    assert.ok((await page.textContent('#tab-panel-operations thead')).includes('IP / Location'), 'Operations table must have IP / Location column');
    assert.ok((await page.textContent('#tab-panel-operations')).includes('Portland, OR, US'), 'Operations table must display approx location');
    assert.ok((await page.textContent('#tab-panel-operations')).includes('23.93.89.85'), 'Operations table must display client IP');

    assert.equal(await page.textContent('#during-skips'), '2.51'); // Play with a slide counts, Play alone does not.
    assert.equal(await page.textContent('#during-blur'), '50.0%');
    assert.match(await page.textContent('#during-rule'), /2 of 4 episodes.+60 seconds/);
    assert.match(await page.textContent('#during-blur-sub'), /1 blurry .+ out of 2 graded/);
    for (const profile of pick('all')) {
      await page.setViewportSize(profile.viewport);
      for (const theme of ['dark', 'light']) {
        if (await page.getAttribute('html', 'data-theme') !== theme) await page.click('#theme-btn');
        const use = page.locator('#during-use');
        assert.ok(await use.evaluate(el => el.scrollWidth <= el.clientWidth), `During use fits ${profile.id} · ${theme}`);
        assert.ok(await page.locator('#kpi-anomalies-sub').evaluate(el => el.scrollWidth <= el.clientWidth),
          `Visual labels fit ${profile.id} · ${theme}`);
        assert.ok(await page.locator('header.topbar').evaluate(el => el.scrollWidth <= el.clientWidth),
          `Topbar fits ${profile.id} · ${theme}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          `Page fits ${profile.id} · ${theme}`);
        if (profile.id === phone.id || profile.id === laptop.id) {
          await use.screenshot({ path: path.join(SCREENSHOT_DIR, `during-use-${profile.id}-${theme}.png`) });
        }
      }
    }
    await page.setViewportSize(laptop.viewport);
    await page.click('#theme-btn');
    assert.equal(await page.textContent('#kpi-pops'), '8');
    assert.match(await page.textContent('#kpi-pops-sub'), /also appear under anomalies/);
    assert.equal(await page.textContent('#kpi-quality'), '1 shifts');
    assert.equal(await page.textContent('#kpi-ops'), '4');
    const opsSubText = await page.textContent('#kpi-ops-sub');
    assert.ok(opsSubText.includes('2@60Hz') && opsSubText.includes('1@120Hz') && opsSubText.includes('1@other'), `KPI ops sub must show 60/120/other Hz split: ${opsSubText}`);
    assert.ok((await page.textContent('#kpi-ghost')).includes('0.78 (severe)'));
    assert.equal(await page.textContent('#kpi-anomalies'), '38');
    const anomalySummary = await page.textContent('#kpi-anomalies-sub');
    assert.match(anomalySummary, /19 samples by detector/);
    for (const label of ['1 Play freeze', '1 Faceted handle', '1 Surface aliasing risk', '1 Disc rim gap', '1 Pan drift', '1 Jagged cut band', '1 Label jump', '1 Viewport offset', '1 Figure pop', '1 Zoom jerk']) {
      assert.ok(anomalySummary.includes(label), `Overview omits ${label}`);
    }
    assert.equal(await page.textContent('#kpi-swipes'), '—');
    assert.ok(await page.isVisible('#load-swipes'));
    assert.ok((await page.textContent('#kpi-delay')).includes('33.4 ms'));
    assert.ok((await page.textContent('#kpi-devices')).includes('3 dev'));

    // Verify Operations Log drawHz · dN sublines, amber badge for anomalous 144Hz/72 drawHz, and a freeze with no skips.
    const opsTableText = await page.textContent('#tab-panel-operations');
    assert.ok(opsTableText.includes('draw 60 · d2'), 'Operations Log must show drawHz · dN subline');
    assert.ok(opsTableText.includes('144 Hz') && opsTableText.includes('draw 72 · d2'), 'Operations Log must show anomalous 144Hz / draw 72 · d2');
    assert.ok((await page.locator('#tab-panel-operations .badge-warn', { hasText: 'draw 72 · d2' }).count()) >= 1, 'Non-60 drawHz must render amber warning badge');
    const stallRow = await page.textContent('#tab-panel-operations tr[data-inspect-id="102"]');
    assert.ok(stallRow.includes('0 skips') && stallRow.includes('1 Play freeze') && !stallRow.includes('smooth'));

    // Include skips whose causes are unknown in the denominator.
    assert.equal(await page.textContent('#skip-breakdown-total'), '9 skips');
    assert.match(await page.textContent('[data-root-cause="unknown"]'), /2\s+\(22%\)/);
    assert.match(await page.textContent('[data-root-cause="gpuBackpressure"]'), /4\s+\(44%\)/);
    assert.ok((await page.textContent('[data-root-cause="gpuBackpressure"]')).includes('4'));
    assert.ok((await page.textContent('[data-root-cause="cpuJs"]')).includes('2'));
    assert.ok((await page.textContent('[data-root-cause="inputCadence"]')).includes('1'));

    // 2. Verify timeline rendered buckets & delay path
    const bucketCount = await page.locator('#timeline-svg .timeline-bucket').count();
    assert.ok(bucketCount >= 5, 'timeline should render buckets');
    assert.ok((await page.locator('#timeline-svg path').count()) >= 1, 'timeline should render delay polyline');

    // Capture full-window desktop screenshot (Operations Log default tab active)
    const desktopShot = path.join(SCREENSHOT_DIR, 'dashboard-desktop.png');
    await page.screenshot({ path: desktopShot, fullPage: true });

    // 3. Switch all 5 tabs
    await page.click('[data-tab="hotspots"]');
    await page.waitForSelector('#tab-panel-hotspots table');
    assert.ok((await page.textContent('#tab-panel-hotspots thead')).includes('FPS / Hz'), 'Hotspots header must show FPS / Hz');
    const hotspotsText = await page.textContent('#tab-panel-hotspots');
    assert.ok(hotspotsText.includes('/ 120 Hz') && hotspotsText.includes('draw 60 · d2'), 'Hotspots must show Hz and drawHz subline');
    for (const section of [opsTableText, hotspotsText]) {
      for (const label of ['3 cadence-jerk (1 zoom)', '1 Play freeze', '1 Faceted handle', '1 Surface aliasing risk', '1 Disc rim gap', '1 Pan drift', '1 Jagged cut band', '1 Label jump', '1 Viewport offset', '1 Figure pop']) {
        assert.ok(section.includes(label), `Log and hotspots must show ${label}`);
      }
    }

    await page.click('[data-tab="swipes"]');
    await page.waitForSelector('#tab-panel-swipes table');
    assert.ok((await page.textContent('#kpi-swipes')).includes('2 (2 fl)'));
    assert.ok((await page.textContent('#tab-panel-swipes')).includes('Swipe Kinematics Quantiles'));
    assert.ok((await page.textContent('#tab-panel-swipes')).includes('Top Real Swipe Corpus Hotspots'));

    await page.click('[data-tab="sessions"]');
    await page.waitForSelector('#tab-panel-sessions .session-card');
    assert.equal(await page.locator('#tab-panel-sessions .session-card').count(), 3);

    await page.click('[data-tab="breakdowns"]');
    await page.waitForSelector('#tab-panel-breakdowns .breakdowns-grid');
    assert.equal(await page.locator('#tab-panel-breakdowns table').count(), 7);
    const breakdownsText = await page.textContent('#tab-panel-breakdowns');
    assert.ok(breakdownsText.includes('By Display Hz & Pacer'), 'Breakdowns must render By Display Hz & Pacer table');
    assert.ok(breakdownsText.includes('120 Hz (div2)') && breakdownsText.includes('60 Hz') && breakdownsText.includes('Other Hz'), 'By Display Hz table must show 60/120/Other buckets');
    assert.ok(breakdownsText.includes('By Build SHA'));
    assert.ok(breakdownsText.includes('Top GPU Hotspots'));
    const hotspot = id => page.locator(`#tab-panel-breakdowns tr[data-inspect-id="${id}"]`);
    assert.match(await hotspot(102).textContent(), /Unmeasured.*q 80\.0 ms \(3f\)/s);
    assert.match(await hotspot(104).textContent(), /0\.0 \/ 0\.0 ms/);
    await hotspot(104).click();
    assert.equal(await page.textContent('#inspector-gpu-timing'), '0.0 / 0.0 / 0.0 ms');
    await page.click('#inspector-close-btn');
    assert.ok(breakdownsText.includes('Portland, OR, US'), 'By Device breakdown must display last location');
    assert.ok(breakdownsText.includes('23.93.89.85'), 'By Device breakdown must display last IP');

    // Switch back to Operations Log
    await page.click('[data-tab="operations"]');
    await page.waitForSelector('#tab-panel-operations table');

    assert.match(await page.textContent('#kpi-pressure'), /1 observed.*3 unknown.*7 skips/);
    assert.match(await page.textContent('#tab-panel-operations tr[data-inspect-id="101"]'), /CPU serious/);
    // 4. Open Episode Inspector for episode #101 (*432 jets globe on Pixel 9 Pro XL)
    await page.click('[data-inspect-id="101"]');
    await page.waitForSelector('#inspector-backdrop.open #repro-gh-link');
    assert.match(await page.textContent('#inspector-backdrop'), /Sphere dye · CSS px\/texel \(last \/ peak\)\s*1\.32 \/ 2\.11/);

    const ghHref = await page.getAttribute('#repro-gh-link', 'href');
    const ssHref = await page.getAttribute('#repro-ss-link', 'href');
    assert.equal(
      ghHref,
      'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#k=*432&print=jets&chart=globe&repro=101'
    );
    assert.equal(
      ssHref,
      'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen#k=%2A432&print=jets&chart=globe&repro=101'
    );
    assert.ok((await page.textContent('#inspector-body')).includes('fluid-advect'));
    assert.ok((await page.textContent('#inspector-body')).includes('SKIP (shown-lost)'));
    assert.ok((await page.textContent('#inspector-body')).includes('VISUAL POP (tier-change)'));
    assert.ok((await page.textContent('#inspector-body')).includes('NEAR-MISS POP (quality-switch)'));
    assert.ok((await page.textContent('#inspector-body')).includes('QUALITY SHIFT (tier)'));
    assert.ok((await page.textContent('#inspector-body')).includes('Scroll Ghosting (Watson Window of Visibility)'));
    assert.ok((await page.textContent('#inspector-body')).includes('Image quality & detector events'));
    assert.ok((await page.textContent('#inspector-body')).includes('ANOMALY (white-swath'));
    assert.ok((await page.textContent('#inspector-body')).includes('ANOMALY (drag-cadence-jerk'));
    const inspector = await page.textContent('#inspector-body');
    assert.match(inspector, /GPU metrics and skip attribution/);
    assert.match(inspector, /A gap alone cannot identify device load/);
    assert.match(inspector, /1\.2 ms to animation callback, 5\.2 ms from callback to handover/);
    assert.equal(inspector.split(' ms to animation callback').length, 2);
    assert.match(inspector, /2 skips in this run.*target 16\.67 ms.*gap ended at \+875 ms.*callback 8\.4 ms after prior draw \(pacer deferred work\).*estimated start lag 0 ms/s);
    assert.ok((await page.textContent('#inspector-body')).includes('44 / 68'));
    assert.ok((await page.textContent('#inspector-body')).includes('phase=play'));
    assert.ok((await page.textContent('#inspector-subtitle')).includes('testbuild@20261207'));
    assert.ok((await page.textContent('#inspector-subtitle')).includes('Portland, OR, US'), 'Inspector subtitle must display approx location');
    assert.ok((await page.textContent('#inspector-subtitle')).includes('23.93.89.85'), 'Inspector subtitle must display client IP');
    assert.ok((await page.textContent('#inspector-body')).includes('IP: 23.93.89.85 (Portland, OR, US)'), 'Inspector device metadata must display client IP & location');
    const panText = await page.textContent('#inspector-pan');
    assert.match(panText, /12 measured · 8 wheel/);
    assert.match(panText, /3 excluded · 1 alert/);
    assert.match(panText, /5 CSS px.*Δx -3 · Δy \+4/s);
    assert.match(await page.textContent('#inspector-body'), /3 path samples \(combined\)/);
    assert.match(await page.textContent('#inspector-body'), /totals only/);
    const loadText = await page.textContent('#inspector-load');
    assert.match(loadText, /High CPU pressure during this episode/);
    assert.match(loadText, /All skips remain in the totals/);
    assert.match(loadText, /8 logical cores.*8 GiB memory/);
    assert.match(loadText, /serious peak.*fair last/);
    assert.match(loadText, /2 of 6 late.*128.5 ms max/);
    assert.match(loadText, /1 measured.*88.4 ms total/);
    assert.match(loadText, /The Mac’s compositor.*86 % of a core.*92 at the most/s);
    assert.doesNotMatch(await page.textContent('#inspector-body'), /Full trace unavailable/);
    const vcText = await page.textContent('#inspector-voice-context');
    assert.ok(vcText.includes('tab=pattern'), 'Voice-note context must display mainTab');
    assert.ok(vcText.includes('unfocused') && vcText.includes('idle-sleep'), 'Voice-note context must display unfocused and idle-sleep state');
    assert.ok(vcText.includes('light'), 'Voice-note context must display theme');
    assert.ok(vcText.includes('Catalog (wallpapers)'), 'Voice-note context must display open catalog bag');
    assert.ok(vcText.includes('ff · domain · uhp'), 'Voice-note context must display prevView');
    assert.match(vcText, /Both panes visible.*tab=pattern when saved/s);
    assert.match(vcText, /ff · domain · uhp · Panes changed during recording/);
    assert.ok(vcText.includes('1.00 → [1.00..2.40] → 2.10'), 'Voice-note context must display zoomRange');
    assert.ok(vcText.includes('dir=-42.5°'), 'Voice-note context must display play.dirDeg');
    assert.ok(vcText.includes('64.2 ms'), 'Voice-note context must display firstInteractionMs');
    assert.match(vcText, /Handoff · first 70 ms · longest recorded 88.2 ms/);
    assert.match(vcText, /Browser presentation · first unknown · longest recorded 137 ms/);
    assert.match(vcText, /Wheel zoom from an earlier recording · 92 ms including 7 ms to dispatch/);
    assert.ok(vcText.includes('185.0 ms'), 'Voice-note context must display tabReturnMs');
    assert.ok(vcText.includes('zeroTris=2') && vcText.includes('cuffGap=0.064'), 'Voice-note context must display diagnostics.surface');
    assert.ok(vcText.includes('#ff0080'), 'Voice-note context must display lastPaint ink');
    assert.ok(vcText.includes('TypeError: cannot read x @page.js:123'), 'Voice-note context must display JS error message');
    const inspBodyText = await page.textContent('#inspector-body');
    assert.ok(inspBodyText.includes('FPS / Draw / Screen Hz') && inspBodyText.includes('56.2 / 60 @ 120 Hz · div2'), 'Inspector must display FPS / Draw / Screen Hz');
    assert.ok(inspBodyText.includes('GPU Queue Max / In-Flight (chain-gl)') && inspBodyText.includes('72.9 ms / 3f'), 'Inspector must display GPU Queue Max / In-Flight');
    assert.ok(inspBodyText.includes('friezes → wallpapers'), 'Timeline must display catalog swipe');
    assert.ok(inspBodyText.includes('glide-done') && inspBodyText.includes('9 fr') && inspBodyText.includes('actual=248.4ms') && inspBodyText.includes('h1/h2 maxDt=16.9/64.2ms') && inspBodyText.includes('dearTripped'), 'Timeline must display catalog glide-done details');
    assert.ok(inspBodyText.includes('routed=zoom') && inspBodyText.includes('first dispatch to draw 42.5 ms') && inspBodyText.includes('6 ev') && inspBodyText.includes('maxGap=51.0ms'), 'Timeline must display wheel firstFrameMs/events/maxGapMs');
    assert.match(inspBodyText, /no-draw-before-flush · final draw unmeasured/);
    assert.doesNotMatch(inspBodyText, /first dispatch to draw (?:null|0(?:\.0)?) ms/);
    assert.ok(inspBodyText.includes('dir=-42.5°'), 'Timeline must display play dirDeg');
    for (const [cls, label] of [
      ['.badge-flicker', 'drs-flicker'],
      ['.badge-hitch', 'cold-start-hitch'],
      ['.badge-reload', 'tab-return-reload'],
      ['.badge-render-bug', 'comma-screen-fill'],
      ['.badge-render-bug', 'border-stray-ink'],
      ['.badge-cadence', 'wheel-cadence-jerk'],
      ['.badge-cadence', 'zoom-cadence-jerk'],
      ['.badge-render-bug', 'feature-label-jump'],
      ['.badge-warn', 'surface-alias-risk'],
      ['.badge-warn', 'surface-faceting'],
      ['.badge-render-bug', 'disc-rim-gap'],
      ['.badge-warn', 'cut-band-jagged'],
      ['.badge-render-bug', 'viewport-clip'],
      ['.badge-render-bug', 'local-figure-pop'],
      ['.badge-nav', 'play-dir-flip'],
      ['.badge-nav', 'pan-drift'],
    ]) {
      assert.ok((await page.locator(`#inspector-body ${cls}`, { hasText: label }).count()) >= 1, `Inspector must style ${label} with ${cls}`);
    }

    const rows = await page.locator('#inspector-body .trace-item').allTextContents();
    assert.equal(rows.filter(r => r.includes('VISUAL POP + ANOMALY')).length, 4);
    assert.ok(rows.some(r => r.includes('VISUAL POP (clocks-copies)') && r.includes('Clocks · 1 changed copy') && !r.includes('appeared')));
    assert.ok((await page.locator('body').innerText()).includes('copy comparisons=0 (0 unaligned)'));
    assert.ok((await page.locator('body').innerText()).includes('layout pairs=9, figure checks=173'));
    assert.ok(rows.some(r => r.includes('VISUAL POP (scrolls-copies)') && r.includes('Scrolls · 4 changed copies · 3 appeared, 1 disappeared · largest 10.5 CSS px')));
    for (const [kind, fields] of [
      ['feature-label-jump', ['215 px', 'channel=label', 'copies=2']],
      ['cut-band-jagged', ['2 of 4 bands jagged', 'band error 2.8 CSS px']],
      ['surface-faceting', ['handle error 2.75 CSS px', '12 segments']],
      ['surface-alias-risk', ['6 repeated teeth', 'period 7.5 CSS px', 'aliasContrast=68']],
      ['pan-drift', ['Pan drift', 'anchor error 5 CSS px', 'Δx -3 CSS px', 'Δy +4 CSS px', 'source=wheel', '4 matching steps']],
      ['disc-rim-gap', ['Disc rim gap', 'motion gap 3.25 CSS px', 'at rest 0.5 CSS px', '62.5% of sampled rim',
        '64 samples', 'render scale 0.75×', 'source=clocks', 'high']],
      ['viewport-clip', ['offset 52 CSS px', 'source=stage', 'pane=pattern', 'edge=bottom', 'thresh=4']],
      ['local-figure-pop', ['7.5 px', 'source=scrolls', 'lost=2', 'gained=0', 'thresh=4']],
      ['zoom-cadence-jerk', ['maxStepPx=25.2', 'score=2.7', 'cadence-jerk-pop']],
    ]) {
      const events = rows.filter(r => r.includes(kind));
      assert.equal(events.length, kind === 'viewport-clip' ? 2 : 1);
      assert.ok(events.some(row => fields.every(field => row.includes(field))), `Missing ${kind} evidence ${fields.join(' ')}`);
    }
    assert.match(inspector, /confirmed viewport fits · Pattern 3 · Surface 0/);
    assert.match(inspector, /Total since reset 7\s*Canvas 5\s*Pending 61 ms\s*2 updates · Longest wait 142.4 ms/);
    assert.match(inspector, /Update from an earlier recording submitted after 151 ms total/);
    assert.match(inspector, /First Play start · \+640 ms\s*6 before\s*1 at or after/);
    assert.match(inspector, /Jagged inner joins\s*1\/3 sampled joins\s*1\/2 handle ends\s*Peak 0.37 CSS px\s*Sampled s=01/);
    assert.match(inspector, /upper outline · 2\/4 crops read · 1 with aliasing risk/);
    const clips = rows.filter(r => r.includes('viewport-clip'));
    assert.ok(clips.some(r => r.includes('top gap 24 CSS px') && r.includes('source=canvas') && !r.includes('bottom overflow')));
    assert.ok(clips.some(r => r.includes('top gap 52 CSS px') && r.includes('bottom overflow 52 CSS px') && r.includes('pane=pattern')));
    const inspectorShot = path.join(SCREENSHOT_DIR, 'dashboard-inspector.png');
    await page.screenshot({ path: inspectorShot, fullPage: false });
    for (const profile of [phone, laptop]) {
      await page.setViewportSize(profile.viewport);
      const pan = page.locator('#inspector-pan');
      const event = page.locator('#inspector-body .trace-item', { hasText: 'pan-drift' });
      for (const panel of [pan, event]) assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth), `Pan measurement fits ${profile.id}`);
      await pan.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-pan-${profile.id}.png`) });
      await event.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-pan-event-${profile.id}.png`) });
      const pointer = page.locator('#inspector-body .trace-item', { hasText: 'pointer-motion' });
      const clock = page.locator('#inspector-body .trace-item', { hasText: 'pacer deferred work' });
      const offset = page.locator('#inspector-body .trace-item', { hasText: 'bottom overflow 52 CSS px' });
      const outline = page.locator('#inspector-body .metric-mini', { hasText: 'upper outline · 2/4 crops read' });
      const counter = page.locator('#inspector-counter');
      const boundary = page.locator('#inspector-play-skips');
      const joins = page.locator('#inspector-cut-bands');
      const spacing = page.locator('#inspector-body .metric-mini', { hasText: 'Sphere dye' });
      assert.ok(await spacing.evaluate(el => el.scrollWidth <= el.clientWidth), `Sphere dye fits ${profile.id}`);
      await spacing.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-dye-${profile.id}.png`) });
      assert.ok(await joins.evaluate(el => el.scrollWidth <= el.clientWidth), `Cut band readings fit ${profile.id}`);
      await joins.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-cut-bands-${profile.id}.png`) });
      assert.ok(await boundary.evaluate(el => el.scrollWidth <= el.clientWidth), `Play skip timing fits ${profile.id}`);
      await boundary.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-play-skips-${profile.id}.png`) });
      assert.ok(await counter.evaluate(el => el.scrollWidth <= el.clientWidth), `Counter fits ${profile.id}`);
      await counter.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-counter-${profile.id}.png`) });
      assert.ok(await outline.evaluate(el => el.scrollWidth <= el.clientWidth), `Surface readings fit ${profile.id}`);
      await outline.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-alias-${profile.id}.png`) });
      assert.ok(await offset.evaluate(el => el.scrollWidth <= el.clientWidth), `Viewport evidence fits ${profile.id}`);
      await offset.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-offset-${profile.id}.png`) });
      assert.ok(await clock.evaluate(el => el.scrollWidth <= el.clientWidth), `Clock evidence fits ${profile.id}`);
      await clock.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-clock-${profile.id}.png`) });
      assert.match(await pointer.textContent(), /dt=110ms.*mouse drag on pattern · 6 moves · first move to dispatch 0 ms · first move to camera submission 17.5 ms · partial gesture, no replay/s);
      assert.ok(await pointer.evaluate(el => el.scrollWidth <= el.clientWidth), `Pointer observation fits ${profile.id}`);
      const wheel = page.locator('#inspector-body .trace-item', { hasText: 'first event to dispatch' });
      assert.match(await wheel.textContent(), /at \+361 ms into gesture · browser events 16 ms apart · later event waited 45 ms/);
      assert.match(await wheel.textContent(), /first event to dispatch 7 ms · first event to camera submission 59 ms · first dispatch to draw 7 ms · latest dispatch to first draw 0 ms · final dispatch to draw 12\.5 ms/);
      assert.ok(await wheel.evaluate(el => el.scrollWidth <= el.clientWidth), `Wheel times fit ${profile.id}`);
      const contacts = page.locator('#inspector-body .trace-item', { hasText: 'Touch pair' });
      const rows = await contacts.allTextContents();
      assert.equal(rows.length, 4);
      assert.match(rows[0], /Touch pair 7 · finger 1 · 3 path samples · first move to dispatch 0 ms · first move to camera submission 16\.25 ms/);
      assert.match(rows[1], /Touch pair 7 · finger 2 · 2 path samples · cancelled/);
      assert.match(rows[2], /Touch pair 7 · zoom summary · 1 → 2/);
      assert.match(rows[3], /Touch pair 8 · finger 1 · missing path · 1\/2 contacts recorded · incomplete pair, no replay/);
      assert.ok(await contacts.evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth)),
        `Paired touch evidence fits ${profile.id}`);
      await pointer.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-pointer-${profile.id}.png`) });
      const rim = page.locator('#inspector-body .trace-item', { hasText: 'disc-rim-gap' });
      assert.ok(await rim.evaluate(el => el.scrollWidth <= el.clientWidth), `Disc gap fits ${profile.id}`);
      await rim.screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-rim-${profile.id}.png`) });
      const pairs = page.locator('#inspector-body .trace-item', { hasText: 'VISUAL POP + ANOMALY' });
      assert.ok(await pairs.evaluateAll(items => items.length === 4 && items.every(el => el.scrollWidth <= el.clientWidth)),
        `Paired events fit ${profile.id}`);
      await pairs.first().screenshot({ path: path.join(SCREENSHOT_DIR, `dashboard-pair-${profile.id}.png`) });
    }

    await page.click('#inspector-close-btn');
    await page.waitForFunction(() => !document.getElementById('inspector-backdrop').classList.contains('open'));

    await page.click('#tab-panel-operations tr[data-inspect-id="102"]');
    const freeze = page.locator('#inspector-body .trace-item', { hasText: 'visual-stall' });
    await freeze.waitFor();
    assert.match(await page.textContent('#inspector-load'), /CPU pressure unknown/);
    assert.doesNotMatch(await page.textContent('#inspector-load'), /compositor/);
    assert.equal(await page.textContent('#inspector-gpu-timing'), 'GPU timer unsupported');
    assert.match(await page.textContent('#inspector-body'), /80\.0 ms \/ 3f/);
    assert.match(await page.textContent('#inspector-pan'), /Unknown.*no pan coverage/);
    assert.match(await page.textContent('#inspector-badge'), /0 skips/);
    assert.match(await freeze.textContent(), /Play freeze.*frame callbacks continued.*67 ms.*4 held frames/s);
    await page.click('#inspector-close-btn');
    await page.click('#tab-panel-operations tr[data-inspect-id="103"]');
    await page.waitForSelector('#inspector-pan');
    assert.match(await page.textContent('#inspector-pan'), /0 measured.*3 excluded.*Unavailable/s);
    assert.equal(await page.textContent('#inspector-gpu-timing'), 'No GPU timer samples');
    await page.click('#inspector-close-btn');
    // 5. Verify Scope filters (Only Skips, Only Pops, Tier Changed, Issues)
    await page.click('[data-only-skips="1"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '2');
    await page.click('[data-scope="pops"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.click('[data-scope="tiers"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.click('[data-scope="ghost"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.click('[data-scope="anomalies"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '2');
    await page.click('[data-scope="issues"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '3');
    await page.click('[data-only-skips="0"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');

    await checkDetectorFilters({ page, requests, phone, laptop, screenshotDir: SCREENSHOT_DIR });

    // 5b. Verify Build SHA filter & Hz filter (#filter-hz) + active clear chips
    await page.selectOption('#filter-build', 'testbuild@20261207');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.waitForSelector('[data-clear-chip="buildId"]');
    await page.click('[data-clear-chip="buildId"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');

    await page.selectOption('#filter-hz', '60');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '2');
    await page.waitForSelector('[data-clear-chip="hz"]');
    assert.ok((await page.textContent('#active-chips')).includes('Hz: 60 Hz'));
    await page.selectOption('#filter-hz', '120');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.selectOption('#filter-hz', 'other');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.click('[data-clear-chip="hz"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');

    // 5c. Verify "At time" (#filter-around) voice-note timestamp overlap lookup + clear chip
    // On a busy machine the earlier checks can outlast the lookup window.
    const ep101Ts = store.getEpisodes().find(e => e.id === 101).ts;
    await page.fill('#filter-around', String(ep101Ts));
    await page.press('#filter-around', 'Enter');
    await page.waitForSelector('[data-clear-chip="around"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.click('[data-clear-chip="around"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');

    // Verify new sort options in Operations tab
    await page.click('[data-tab="operations"]');
    assert.ok((await page.textContent('#tab-panel-operations')).includes('cadence-jerk'));
    assert.ok((await page.textContent('#tab-panel-operations')).includes('14.2ms · 44p'));
    assert.ok((await page.textContent('#tab-panel-operations')).includes('q 73ms (3f) · chain-gl'));
    assert.ok((await page.textContent('#tab-panel-operations')).includes('unfocused') && (await page.textContent('#tab-panel-operations')).includes('idle-sleep'));
    await page.selectOption('#ops-sort', 'pops');
    await page.waitForFunction(() => document.querySelector('#tab-panel-operations tbody tr')?.dataset?.inspectId === '101');
    await page.selectOption('#ops-sort', 'ghost');
    await page.waitForFunction(() => document.querySelector('#tab-panel-operations tbody tr')?.dataset?.inspectId === '101');
    await page.selectOption('#ops-sort', 'anomalies');
    await page.waitForFunction(() => document.querySelector('#tab-panel-operations tbody tr')?.dataset?.inspectId === '101');
    await page.selectOption('#ops-sort', 'ts');

    // 6. Verify Device dropdown filter above table, clear chip, and inline rename PATCH in Breakdowns
    await page.selectOption('#filter-device', 'dev_pixel9');
    await page.waitForFunction(() => document.getElementById('kpi-skips')?.textContent?.trim() === '7');
    assert.equal(await page.textContent('#during-skips'), '—', 'a sleeping page and unattended Play have no sample');
    assert.equal(await page.textContent('#during-blur'), '—');
    await page.waitForSelector('[data-clear-chip="device"]');

    await page.click('[data-tab="breakdowns"]');
    await page.click('[data-rename-device="dev_pixel9"]');
    await page.fill('.rename-input', 'Yaroslav Pixel 9 XL');
    await page.click('[data-rename-form="dev_pixel9"] button[type="submit"]');
    // the first rename asks for the key; a wrong one is said to be wrong and asked for again
    await page.waitForSelector('#key-modal.open');
    await page.fill('#key-input', 'not-the-key');
    await page.click('#key-ok-btn');
    await page.waitForFunction(() => /not the key/i.test(document.getElementById('key-modal-desc').textContent) && document.getElementById('key-modal').classList.contains('open'));
    await page.fill('#key-input', WRITE_KEY);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.body.innerText.includes('Yaroslav Pixel 9 XL'));
    assert.equal(await page.locator('#key-modal.open').count(), 0, 'the dialog closes with the right key');
    assert.deepEqual(keysSeen, ['PATCH none', 'PATCH not-the-key', `PATCH ${WRITE_KEY}`]);
    consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((t) => !/status of 401/.test(t)));
    assert.ok(requests.some((r) => r.method === 'PATCH' && r.path === '/api/devices/dev_pixel9'));

    // Clear device filter via chip
    await page.click('[data-clear-chip="device"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');
    await page.click('[data-tab="operations"]');

    // 7. Verify Timeline bucket slice click & Clear slice
    await page.locator('#timeline-svg .timeline-bucket').first().click();
    await page.waitForSelector('[data-clear-chip="slice"]');
    await page.click('[data-clear-chip="slice"]');
    await page.waitForFunction(() => !document.querySelector('[data-clear-chip="slice"]'));

    // 8. Verify Session card click filters Operations Log
    await page.click('[data-tab="sessions"]');
    await page.click('[data-session-id="ses_pixel_1"]');
    await page.waitForSelector('[data-clear-chip="session"]');
    await page.waitForSelector('#tab-panel-operations tbody tr');
    assert.equal(await page.locator('#tab-panel-operations tbody tr').count(), 2);
    await page.click('[data-clear-chip="session"]');
    await page.waitForFunction(() => document.querySelectorAll('#tab-panel-operations tbody tr').length === 4);

    // 9. Verify Copy Perf Brief, Copy Agent URL, and Theme toggle
    await page.click('#copy-brief-btn');
    await page.waitForFunction(() => document.getElementById('toast')?.textContent?.includes('Perf Brief copied'));
    assert.ok(requests.some((r) => r.path === '/api/export'), 'expected GET /api/export request');
    await page.click('#copy-agent-url-btn');
    await page.waitForFunction(() => document.getElementById('toast')?.textContent?.includes('Agent URL copied'));
    await page.click('#theme-btn');
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
    await page.click('#theme-btn');
    assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');

    // 9b. The filter by page: Orbiflow alone, with its own links and its own replay command; then all again
    await page.click('[data-tab="operations"]');
    await page.click('#app-pills [data-app="orbiflow"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    assert.ok(requests.some((r) => r.path === '/api/episodes' && /[?&]app=orbiflow(&|$)/.test(r.query) && /[?&]_live=1(&|$)/.test(r.query)), 'expected GET /api/episodes?...app=orbiflow&_live=1');
    assert.equal(await page.getAttribute('#app-pills [data-app="orbiflow"]', 'data-active'), 'true');
    assert.equal(await page.locator('#tab-panel-operations tbody tr').count(), 1);
    await page.click('[data-inspect-id="105"]');
    await page.waitForSelector('#inspector-backdrop.open #repro-gh-link');
    assert.equal(await page.getAttribute('#repro-gh-link', 'href'), 'https://yaroslavvb.github.io/orbiflow/#k=3333&print=jets&repro=105');
    assert.equal(await page.getAttribute('#repro-ss-link', 'href'), 'https://spacesheep.dev/@yaroslavvb/orbiflow#k=3333&print=jets&repro=105');
    assert.equal(await page.getAttribute('#copy-cli-repro-btn', 'data-cli'), 'node tools/repro-episode.mjs 105');
    assert.match(await page.textContent('#inspector-pan'), /6 measured.*0 alerts.*0 CSS px/s);
    await page.click('#inspector-close-btn');
    await page.click('#app-pills [data-app="cut"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');
    await page.click('[data-inspect-id="101"]');
    await page.waitForSelector('#inspector-backdrop.open #repro-gh-link');
    assert.equal(await page.getAttribute('#copy-cli-repro-btn', 'data-cli'), 'node standalone/fenchel-nielsen/tools/repro-episode.mjs 101');
    await page.click('#inspector-close-btn');
    await page.click('#app-pills [data-app="all"]');
    // The pill updates immediately. Wait for the selected window's own summary.
    await page.waitForFunction(() => document.querySelector('#app-pills [data-app="all"]')?.dataset.active === 'true'
      && document.getElementById('conn-pill').dataset.state === 'live');
    assert.equal(await page.getAttribute('#app-pills [data-app="orbiflow"]', 'data-active'), 'false');
    assert.equal((await page.textContent('#kpi-ops')).trim(), '4');

    // 10. Mobile check: zero horizontal overflow across tabs + screenshot
    await page.setViewportSize(phone.viewport);
    for (const tabName of ['operations', 'breakdowns', 'hotspots']) {
      await page.click(`[data-tab="${tabName}"]`);
      await page.waitForTimeout(80);
      const mobileOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(
        mobileOverflow.scrollWidth <= mobileOverflow.innerWidth,
        `Mobile horizontal overflow on ${tabName} tab: scrollWidth=${mobileOverflow.scrollWidth} > innerWidth=${mobileOverflow.innerWidth}`
      );
    }
    const mobileShot = path.join(SCREENSHOT_DIR, 'dashboard-mobile.png');
    await page.screenshot({ path: mobileShot, fullPage: true });

    // Exercise the compact fallback with and without evidence of a zoom change.
    await page.click('[data-tab="operations"]');
    async function openCompact(id) {
      await page.route('**/api/episodes/' + id, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{' }), { times: 1 });
      await page.click(`#tab-panel-operations tr[data-inspect-id="${id}"]`);
      await page.waitForSelector('#inspector-backdrop.open #inspector-load');
      assert.match(await page.textContent('#inspector-body'), /Full trace unavailable/);
      assert.doesNotMatch(await page.textContent('#inspector-voice-context'), /steady/i);
    }
    async function captureCompact(selector, name) {
      const panel = page.locator(selector);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth), name);
      await panel.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
    }
    await openCompact(102);
    assert.match(await page.textContent('#inspector-voice-context'), /Range unknown · final 1\.00×/);
    assert.equal(await page.textContent('#inspector-gpu-timing'), 'GPU timer unsupported');
    assert.match(await page.textContent('#inspector-gpu'), /80\.0 ms \/ 3f/);
    await captureCompact('#inspector-gpu', 'dashboard-gpu-mobile.png');
    await page.click('#inspector-close-btn');

    await openCompact(101);
    const compactContext = await page.textContent('#inspector-voice-context');
    for (const reading of ['upper outline · 2/4 crops read · 1 with aliasing risk', 'copy comparisons=0 (0 unaligned)',
      'Both panes visible', 'layout pairs=9, figure checks=173', 'confirmed viewport fits · Pattern 3 · Surface 0',
      'Zoom changed · final 1.40×', '64.2 ms', 'Pending 61 ms', '6 before', '1/3 sampled joins',
      'Handoff · first 70 ms · longest recorded 88.2 ms',
      'Wheel zoom from an earlier recording · 92 ms including 7 ms to dispatch',
      'Browser presentation · first unknown · longest recorded 137 ms']) {
      assert.ok(compactContext.includes(reading), reading);
    }
    await captureCompact('#inspector-voice-context', 'dashboard-compact-mobile.png');
    await captureCompact('#inspector-input-delays', 'input-delays-mobile.png');
    await captureCompact('#inspector-camera-response', 'camera-response-mobile.png');
    assert.match(await page.textContent('#inspector-body'), /Clocks copy change/);
    assert.equal(await page.textContent('#inspector-load'), loadText);
    assert.equal(await page.textContent('#inspector-pan'), panText);
    assert.match(await page.textContent('#inspector-body'), /motion gap 3.25 CSS px.*at rest 0.5 CSS px/);
    await captureCompact('#inspector-load', 'dashboard-load-mobile.png');
    await page.click('#inspector-close-btn');

    // 11. Verify ?hz= and ?api= query parameter wiring on boot
    await page.goto(`${baseUrl}/?hz=120&api=${encodeURIComponent(baseUrl)}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.waitForSelector('[data-clear-chip="hz"]');
    assert.equal(await page.locator('#filter-hz').inputValue(), '120');
    assert.ok((await page.textContent('#api-label')).includes(baseUrl), 'expected ?api= override in #api-label');
    await page.click('[data-clear-chip="hz"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');

    // 12. Verify Clear Data modal & DELETE /api/episodes?confirm=1
    // (a browser that has no key and gives none deletes nothing; this browser has kept the key of the rename)
    const key = await page.evaluate(() => localStorage.getItem('fn.telemetry.writeKey'));
    assert.equal(key, WRITE_KEY, 'the browser keeps the key that was right');
    await page.evaluate(() => localStorage.removeItem('fn.telemetry.writeKey'));
    await page.click('#clear-data-btn');
    await page.waitForSelector('#clear-modal.open');
    await page.click('#clear-confirm-btn');
    await page.waitForSelector('#key-modal.open');
    await page.click('#key-cancel-btn');
    await page.waitForFunction(() => /Clear failed/.test(document.getElementById('toast')?.textContent || ''));
    assert.equal(await page.evaluate(() => document.getElementById('kpi-ops')?.textContent?.trim()), '4', 'nothing was deleted without the key');
    await page.evaluate((k) => localStorage.setItem('fn.telemetry.writeKey', k), key);
    consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((t) => !/status of 401/.test(t)));
    await page.click('#clear-confirm-btn');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '0');
    assert.equal(await page.locator('#key-modal.open').count(), 0, 'a browser that has the key is not asked');
    assert.ok(requests.some((r) => r.method === 'DELETE' && r.path === '/api/episodes'));

    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join('; ')}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join('; ')}`);

    console.log('PASS: all dashboard checks passed (0 console errors, 0 page errors, mobile scrollWidth <= innerWidth)');
    console.log(`Screenshot: ${desktopShot} | Desktop ${laptop.viewport.width}x${laptop.viewport.height} telemetry dashboard`);
    console.log(`Screenshot: ${inspectorShot} | Desktop ${laptop.viewport.width}x${laptop.viewport.height} episode inspector with GH & Spacesheep repro links`);
    console.log(`Screenshot: ${mobileShot} | Mobile ${phone.viewport.width}x${phone.viewport.height} responsive telemetry dashboard`);
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
