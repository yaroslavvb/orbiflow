#!/usr/bin/env node
import { interactionFromEpisodes } from '../src/interaction.js';
import { pick } from '../../tools/lib/devices.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.join(here, '..', 'public', 'index.html');
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || os.tmpdir();
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
const WRITE_KEY = 'dashboard-test-write-key-7d';
const keysSeen = [];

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
      pops: 1,
      totalPops: 1,
      popReadbacks: 24,
      maxPopScore: 0.28,
      simPpt: 3.4,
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
      ],
      anomalyCount: 9,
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
      markFace: '56 fps · 120 Hz · 7 skips · 1 pop',
      tierEvents: [
        { tRelMs: 1380, kind: 'tier', fromTier: 1, toTier: 2, reason: 'gpu-skip', drsScale: 0.75 },
      ],
      popEvents: [
        { tRelMs: 1410, kind: 'tier-change', score: 0.28, thresh: 0.14, dL: 0.06, dHF: 0.18, dFine: 0.24, speedPx: 14.2, ppt: 2.12 },
      ],
      nearMissPops: [
        { tRelMs: 2800, kind: 'quality-switch', score: 0.11, thresh: 0.12, dL: 0.03, dHF: 0.05, dFine: 0.08, speedPx: 9.0, ppt: 1.95, reason: 'below-threshold' },
      ],
      diagnostics: {
        longTaskCount: 1,
        maxLongTaskMs: 18.4,
        jsErrors: 1,
        jsErrorMsgs: ['TypeError: cannot read x @page.js:123'],
        pacerDiv: 2,
        drawHz: 60,
        firstInteractionMs: 64.2,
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
        prevView: { sig: 'ff', print: 'domain', chart: 'uhp', mainTab: 'pattern', zoom: 1.5, reason: 'sig' },
        zoomRange: { start: 1.0, min: 1.0, max: 2.4, end: 2.1 },
        play: { kind: 'go', v: 0.14, dirDeg: -42.5, kept: 3, anew: 1, avoiding: true, laps: 2, ledTurn: 0.42 },
        lastPaint: { strokes: 2, radius: 22.5, seen: '#0080ff', ink: '#ff0080' },
        surface: { nonFiniteVerts: 0, zeroAreaTris: 2, maxCuffGap: 0.064, glErr: 0 },
        skipBreakdown: { cpuJs: 2, shaderCompile: 0, fboAlloc: 1, gpuBackpressure: 4, inputCadence: 1, displayExternal: 0 },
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
      skipBreakdown: { cpuJs: 2, shaderCompile: 0, fboAlloc: 1, gpuBackpressure: 4, inputCadence: 1, displayExternal: 0 },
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
      causes: { 'shown-held': 5, 'shown-lost': 2 },
      slowNotes: ['fluid-advect 11.2ms', 'texSubImage 4.1ms'],
      topStages: [
        { name: 'fluid-advect', ms: 11.2 },
        { name: 'sphere-shade', ms: 4.8 },
        { name: 'tex-upload', ms: 2.3 },
        { name: 'commit', ms: 1.1 },
      ],
      skipEvents: [
        { tRelMs: 1420, kinds: ['shown-held'], handedMs: 6.4, shownMs: 19.8, clockMs: 16.7, refreshes: 2, cause: 'shown-held', phase: 'play', jsMs: 2.1, stage: 'fluid.advect', gpuMs: 14.2, fboPasses: 44, compiled: false, resChanged: false, tier: 2 },
        { tRelMs: 3180, kinds: ['shown-lost'], handedMs: 14.6, shownMs: 22.8, clockMs: 33.4, refreshes: 2, cause: 'shown-lost', phase: 'drag', jsMs: 11.4, stage: 'fluid.step', gpuMs: 9.8, fboPasses: 38, compiled: false, resChanged: true, tier: 2 },
      ],
      trace: [
        { op: 'catalog', t: 300, dt: 0, kind: 'swipe', from: 'friezes', to: 'wallpapers', bag: 'wallpapers', dir: 1, v: 640, ms: 210 },
        { op: 'catalog', t: 540, dt: 248, kind: 'glide-done', frames: 9, actualMs: 248.4, half1MaxDtMs: 16.9, half2MaxDtMs: 64.2, half2Frames: 2, blurChanges: 2, dearTripped: true, timedOut: false },
        { op: 'drag', t: 900, dt: 480, x0: 0.42, y0: 0.51, x1: 0.68, y1: 0.34, flick: true },
        { op: 'paint', t: 1500, dt: 180, x0: 0.2, y0: 0.3, x1: 0.6, y1: 0.5, ptr: 'touch', brushPx: 22.5, ink: '#ff0080' },
        { op: 'play', t: 2600, dt: 0, to: 'on', v: 0.14, dirDeg: -42.5 },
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
    const skipBreakdown = { cpuJs: 0, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 0, inputCadence: 0, displayExternal: 0 };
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
        dayUtc: '2026-12-08',
        resetsAtUtc: new Date(Date.now() + 8 * 3600_000).toISOString(),
        updatedAt: Date.now(),
        limits: {
          rowsReadDaily: 5_000_000,
          rowsWrittenDaily: 100_000,
          workerReqsDaily: 100_000,
          storageBytes: 5 * 1024 * 1024 * 1024,
        },
        today: {
          rowsRead: 142_500,
          rowsWritten: 3_400,
          workerReqs: 1_280,
          d1Queries: 420,
          dbSizeBytes: 27_053_260,
        },
        pct: {
          rowsRead: 2.85,
          rowsWritten: 3.4,
          workerReqs: 1.28,
          storage: 0.5,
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
      }));
      return;
    }

    if (req.method === 'GET' && u.pathname === '/api/swipes/corpus') {
      const list = store.filterEpisodes(u.searchParams);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        summary: { totalSwipes: list.length ? 2 : 0 },
        archetypes: [],
        combos: list.length ? [{
          sig: '*432', kind: 'S', print: 'jets', chart: 'globe', swipes: 1, flicks: 1, skips: 2, pops: 0,
          dominantDir: 'vert', medianDtMs: 82, medianDist: 0.34, medianVMean: 4.15,
          sampleSwipe: { episodeId: 101 },
        }] : [],
      }));
      return;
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
      res.end(JSON.stringify({ total: list.length, limit: 100, offset: 0, episodes: list }));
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
      res.end('# Fenchel-Nielsen Perf Brief\nTotal Skips: 9 across 4 episodes.\n');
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

  const { chromium } = await import(PLAYWRIGHT);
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

    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    // 1. Verify KPIs, Cloudflare quota strip, Operations Log default view, IP/Location column, and Device dropdown
    await page.waitForFunction(() => document.getElementById('kpi-skips')?.textContent?.trim() === '9');
    assert.ok((await page.textContent('#last-ingested')).includes('Last ingested'), 'Header must display Last ingested freshness indicator');
    assert.ok(requests.some((r) => r.path === '/api/summary' && /[?&]_live=1(&|$)/.test(r.query)), 'Initial dashboard load must pass _live=1');
    assert.ok((await page.textContent('#cf-quota-strip')).includes('142.5k / 5M'));
    assert.ok((await page.textContent('#cf-quota-strip')).includes('3.4k / 100k'));
    assert.ok((await page.textContent('#cf-quota-strip')).includes('1.28k / 100k'));
    assert.ok((await page.textContent('#cf-quota-strip')).includes('25.8 MB / 5 GB'));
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
        if (profile.id === phone.id || profile.id === laptop.id) {
          await use.screenshot({ path: path.join(SCREENSHOT_DIR, `during-use-${profile.id}-${theme}.png`) });
        }
      }
    }
    await page.setViewportSize(laptop.viewport);
    await page.click('#theme-btn');
    assert.equal(await page.textContent('#kpi-pops'), '1');
    assert.equal(await page.textContent('#kpi-quality'), '1 shifts');
    assert.equal(await page.textContent('#kpi-ops'), '4');
    const opsSubText = await page.textContent('#kpi-ops-sub');
    assert.ok(opsSubText.includes('2@60Hz') && opsSubText.includes('1@120Hz') && opsSubText.includes('1@other'), `KPI ops sub must show 60/120/other Hz split: ${opsSubText}`);
    assert.ok((await page.textContent('#kpi-ghost')).includes('0.78 (severe)'));
    assert.equal(await page.textContent('#kpi-anomalies'), '9');
    assert.ok((await page.textContent('#kpi-swipes')).includes('2 (2 fl)'));
    assert.ok((await page.textContent('#kpi-delay')).includes('33.4 ms'));
    assert.ok((await page.textContent('#kpi-devices')).includes('3 dev'));

    // Verify Operations Log drawHz · dN sublines, amber badge for anomalous 144Hz/72 drawHz, and wheel+drag cadence-jerk count
    const opsTableText = await page.textContent('#tab-panel-operations');
    assert.ok(opsTableText.includes('draw 60 · d2'), 'Operations Log must show drawHz · dN subline');
    assert.ok(opsTableText.includes('144 Hz') && opsTableText.includes('draw 72 · d2'), 'Operations Log must show anomalous 144Hz / draw 72 · d2');
    assert.ok((await page.locator('#tab-panel-operations .badge-warn', { hasText: 'draw 72 · d2' }).count()) >= 1, 'Non-60 drawHz must render amber warning badge');
    assert.ok(opsTableText.includes('2 cadence-jerk'), 'Operations Log must count wheel-cadence-jerk alongside drag-cadence-jerk');

    // Verify Skip Root-Cause Breakdown panel renders all 6 causes
    assert.equal(await page.textContent('#skip-breakdown-total'), '8 classified');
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
    assert.ok(hotspotsText.includes('2 cadence-jerk'), 'Hotspots must count wheel-cadence-jerk alongside drag-cadence-jerk');

    await page.click('[data-tab="swipes"]');
    await page.waitForSelector('#tab-panel-swipes table');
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
    assert.ok(breakdownsText.includes('Portland, OR, US'), 'By Device breakdown must display last location');
    assert.ok(breakdownsText.includes('23.93.89.85'), 'By Device breakdown must display last IP');

    // Switch back to Operations Log
    await page.click('[data-tab="operations"]');
    await page.waitForSelector('#tab-panel-operations table');

    // 4. Open Episode Inspector for episode #101 (*432 jets globe on Pixel 9 Pro XL)
    await page.click('[data-inspect-id="101"]');
    await page.waitForSelector('#inspector-backdrop.open #repro-gh-link');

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
    assert.ok((await page.textContent('#inspector-body')).includes('Empirical Image Quality & Visual Anomalies'));
    assert.ok((await page.textContent('#inspector-body')).includes('ANOMALY (white-swath'));
    assert.ok((await page.textContent('#inspector-body')).includes('ANOMALY (drag-cadence-jerk'));
    assert.ok((await page.textContent('#inspector-body')).includes('GPU Metrics & Skip Root-Cause'));
    assert.ok((await page.textContent('#inspector-body')).includes('44 / 68'));
    assert.ok((await page.textContent('#inspector-body')).includes('phase=play'));
    assert.ok((await page.textContent('#inspector-subtitle')).includes('testbuild@20261207'));
    assert.ok((await page.textContent('#inspector-subtitle')).includes('Portland, OR, US'), 'Inspector subtitle must display approx location');
    assert.ok((await page.textContent('#inspector-subtitle')).includes('23.93.89.85'), 'Inspector subtitle must display client IP');
    assert.ok((await page.textContent('#inspector-body')).includes('IP: 23.93.89.85 (Portland, OR, US)'), 'Inspector device metadata must display client IP & location');
    const vcText = await page.textContent('#inspector-voice-context');
    assert.ok(vcText.includes('tab=pattern'), 'Voice-note context must display mainTab');
    assert.ok(vcText.includes('unfocused') && vcText.includes('idle-sleep'), 'Voice-note context must display unfocused and idle-sleep state');
    assert.ok(vcText.includes('light'), 'Voice-note context must display theme');
    assert.ok(vcText.includes('Catalog (wallpapers)'), 'Voice-note context must display open catalog bag');
    assert.ok(vcText.includes('ff · domain · uhp'), 'Voice-note context must display prevView');
    assert.ok(vcText.includes('1.00 → [1.00..2.40] → 2.10'), 'Voice-note context must display zoomRange');
    assert.ok(vcText.includes('dir=-42.5°'), 'Voice-note context must display play.dirDeg');
    assert.ok(vcText.includes('64.2 ms'), 'Voice-note context must display firstInteractionMs');
    assert.ok(vcText.includes('185.0 ms'), 'Voice-note context must display tabReturnMs');
    assert.ok(vcText.includes('zeroTris=2') && vcText.includes('cuffGap=0.064'), 'Voice-note context must display diagnostics.surface');
    assert.ok(vcText.includes('#ff0080'), 'Voice-note context must display lastPaint ink');
    assert.ok(vcText.includes('TypeError: cannot read x @page.js:123'), 'Voice-note context must display JS error message');
    const inspBodyText = await page.textContent('#inspector-body');
    assert.ok(inspBodyText.includes('FPS / Draw / Screen Hz') && inspBodyText.includes('56.2 / 60 @ 120 Hz · div2'), 'Inspector must display FPS / Draw / Screen Hz');
    assert.ok(inspBodyText.includes('GPU Queue Max / In-Flight (chain-gl)') && inspBodyText.includes('72.9 ms / 3f'), 'Inspector must display GPU Queue Max / In-Flight');
    assert.ok(inspBodyText.includes('friezes → wallpapers'), 'Timeline must display catalog swipe');
    assert.ok(inspBodyText.includes('glide-done') && inspBodyText.includes('9 fr') && inspBodyText.includes('actual=248.4ms') && inspBodyText.includes('h1/h2 maxDt=16.9/64.2ms') && inspBodyText.includes('dearTripped'), 'Timeline must display catalog glide-done details');
    assert.ok(inspBodyText.includes('routed=zoom') && inspBodyText.includes('1stFr=42.5ms') && inspBodyText.includes('6 ev') && inspBodyText.includes('maxGap=51.0ms'), 'Timeline must display wheel firstFrameMs/events/maxGapMs');
    assert.ok(inspBodyText.includes('dir=-42.5°'), 'Timeline must display play dirDeg');
    for (const [cls, label] of [
      ['.badge-flicker', 'drs-flicker'],
      ['.badge-hitch', 'cold-start-hitch'],
      ['.badge-reload', 'tab-return-reload'],
      ['.badge-render-bug', 'comma-screen-fill'],
      ['.badge-render-bug', 'border-stray-ink'],
      ['.badge-cadence', 'wheel-cadence-jerk'],
      ['.badge-nav', 'play-dir-flip'],
    ]) {
      assert.ok((await page.locator(`#inspector-body ${cls}`, { hasText: label }).count()) >= 1, `Inspector must style ${label} with ${cls}`);
    }

    const inspectorShot = path.join(SCREENSHOT_DIR, 'dashboard-inspector.png');
    await page.screenshot({ path: inspectorShot, fullPage: false });

    await page.click('#inspector-close-btn');
    await page.waitForFunction(() => !document.getElementById('inspector-backdrop').classList.contains('open'));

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
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '1');
    await page.click('[data-scope="issues"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '2');
    await page.click('[data-only-skips="0"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');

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
    const ep101Ts = await page.evaluate(() => Date.now() - 4 * 60_000);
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
    await page.click('#inspector-close-btn');
    await page.click('#app-pills [data-app="cut"]');
    await page.waitForFunction(() => document.getElementById('kpi-ops')?.textContent?.trim() === '4');
    await page.click('[data-inspect-id="101"]');
    await page.waitForSelector('#inspector-backdrop.open #repro-gh-link');
    assert.equal(await page.getAttribute('#copy-cli-repro-btn', 'data-cli'), 'node standalone/fenchel-nielsen/tools/repro-episode.mjs 101');
    await page.click('#inspector-close-btn');
    await page.click('#app-pills [data-app="all"]');
    // (the count is 4 under "Fenchel–Nielsen" too, so wait on the pill itself, which is painted with the answer)
    await page.waitForFunction(() => document.querySelector('#app-pills [data-app="all"]')?.dataset.active === 'true');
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
