// page-meter.js — Top-bar sync/fidelity/latency meter & readback/probe scheduling extracted from page.js.

import { setFramesAhead, framesAhead, isFrameHandoverPending } from './ahead.js';
import { usesScrollLayout } from './motifs.js';
import { loop, later } from './loop.js';
import { perf } from './perf.js';
import { protoStats as sceneStats } from './pattern.js';
import { QUALITY_MARKS, COUNT_DIGITS, countParts, placeLine } from './meter-line.js';
import { createSkipMeterAudit } from './skip-meter-audit.js';
import { createLooker } from './canvas-probe.js';
import { createDiscRimTracker, paintRim, rimRegion } from './disc-rim-gap.js';
import { createLatencyMeter, fmtFps, fmtMs } from './latency.js';
import { createSyncMonitor, createPresentationProbe, syncMark, syncTitle, pageTimingOnly, screenRateNote, parseSyncConfig, STEADY_SLOW_SHARE } from './vsync.js';
import { createScreenLink } from './screen.js';
import { createFidelityTracker, discMaskFor, fidelityMark, fidelityTitle } from './fidelity.js';
import { OWNER_DEVICE_IDS, SKIP_LOG_DEVICE_ID_KEY, readParam, gpuTimerMs } from './skip-log-format.js';

export { OWNER_DEVICE_IDS };
export const TOPLINE_KEY = 'orbiflow-topline';
const OWNER_DEVICE_ID_SET = new Set(OWNER_DEVICE_IDS);
const TOPLINE_PARAMS = ['debug', 'topline', 'meter'];

export function parseToplineParam(search = '', hash = '') {
  const parseVal = (raw) => {
    if (raw === null || raw === undefined) return null;
    const v = String(raw).trim().toLowerCase();
    if (v === '1' || v === 'true' || v === 'on' || v === 'yes') return true;
    if (v === '0' || v === 'false' || v === 'off' || v === 'no') return false;
    return null;
  };
  for (const name of TOPLINE_PARAMS) {
    const q = parseVal(readParam(name, search, ''));
    if (q !== null) return q;
  }
  for (const name of TOPLINE_PARAMS) {
    const h = parseVal(readParam(name, '', hash));
    if (h !== null) return h;
  }
  return null;
}

export function isLocalDevHost(host = '', protocol = '') {
  const p = String(protocol || '').trim().toLowerCase();
  if (p === 'file:') return true;
  const raw = String(host || '').trim().toLowerCase();
  if (!raw) return false;
  if (raw === 'file:' || raw.startsWith('file://')) return true;
  const h = raw.startsWith('[') ? raw.replace(/\]:\d+$/, ']') : raw.replace(/:\d+$/, '');
  return h === 'localhost'
    || h === '127.0.0.1'
    || h === '[::1]'
    || h === '::1'
    || h.endsWith('.ts.net');
}

export function resolveToplineDefault({
  search = '',
  hash = '',
  deviceId = '',
  host = '',
  protocol = '',
  stored = null,
} = {}) {
  const urlPref = parseToplineParam(search, hash);
  if (urlPref !== null) return urlPref;
  if (stored === '0') return false;
  if (stored === '1') return true;
  const id = typeof deviceId === 'string' ? deviceId.trim() : '';
  if (id && OWNER_DEVICE_ID_SET.has(id)) return true;
  return isLocalDevHost(host, protocol);
}

const APPLE_KEYS = /Mac|iPhone|iPad|iPod/.test((typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || '');
const TOPLINE_HINT = ` ${APPLE_KEYS ? '\u2318D' : 'Ctrl+D'} puts this line away, and brings it back.`;
const FPS_W = 412, FPS_H = 16, SCOPE_ROOM = 330;
const METER_INTERVAL_MS = 150, METER_MAX_AGE_MS = 250;
const QUALITY_NAMES = ['high', 'medium', 'low'];
const FIDELITY_POLL_MIN_MS = 120;
const FIDELITY_IDLE_POLL_MIN_MS = 1000;
const FIDELITY_IDLE_NONFLUID_PROBE_MS = 1500;
const SCREEN_KEY = 'orbiflow-sync-screen';
const SYNC_ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');

export const QUALITY_TRANSITION_KINDS = new Set([
  'tier-change', 'child-drop', 'child-init', 'dye-res', 'render-res',
  'drs-snap', 'res-snap', 'lod-switch', 'render-path-switch', 'quality-switch', 'bloom-levels', 'octave',
]);

export function createPageMeter(deps) {
  const { rootEl, fpsBtn, fpsHideBtn, fpsCanvas } = deps;
  const latencyMeter = createLatencyMeter({ capacity: 300 });
  const fpsCtx = fpsCanvas && fpsCanvas.getContext ? fpsCanvas.getContext('2d') : null;

  const locSearch = deps.search !== undefined ? deps.search : (typeof location !== 'undefined' ? (location.search || '') : '');
  const locHash = deps.hash !== undefined ? deps.hash : (typeof location !== 'undefined' ? (location.hash || '') : '');
  const locHost = deps.host !== undefined ? deps.host : (typeof location !== 'undefined' ? (location.hostname || location.host || '') : '');
  const locProto = deps.protocol !== undefined ? deps.protocol : (typeof location !== 'undefined' ? (location.protocol || '') : '');
  let storedTopline = null, storedDeviceId = '';
  try {
    storedTopline = localStorage.getItem(TOPLINE_KEY) ?? localStorage.getItem('fn-topline');
    storedDeviceId = localStorage.getItem(SKIP_LOG_DEVICE_ID_KEY) || '';
  } catch { /* nothing kept */ }
  const deviceIdNow = deps.deviceId !== undefined ? deps.deviceId : storedDeviceId;
  const defaultToplineOn = resolveToplineDefault({ deviceId: deviceIdNow, host: locHost, protocol: locProto, stored: null });
  const initialToplineOn = resolveToplineDefault({ search: locSearch, hash: locHash, deviceId: deviceIdNow, host: locHost, protocol: locProto, stored: storedTopline });

  let toplineOff = !initialToplineOn;
  const skipMeter = createSkipMeterAudit(() => {
    if (!fpsCtx) return 'unavailable';
    if (toplineOff) return 'off';
    if (typeof document !== 'undefined' && document.hidden) return 'hidden';
    if (rootEl?.classList?.contains?.('full') && rootEl.dataset?.fullSeen !== '1') return 'fullscreen';
    return 'on';
  });
  // (metaDirty from the start: the note is written at the first hover or focus, with what the mark counts and how the
  // screen itself can be watched; until then it is the template's short one)
  let fpsDpr = 1, fpsW = FPS_W, lastMeterRefresh = 0, lastMeterKey = '', metaDirty = true, fpsTabW = 0, meterMinPx = 11;
  let meterFit = { px: 11, showGrade: true, slots: true };      // (how the line was last set: its size, whether the word of the sharpness stands in it, and whether the counts have their slots)
  let meterPal = { ink: '#1a1a1f', muted: '#62615a', faint: '#8a8a93', warn: '#c2500a', bad: '#c82333', ok: '#1f8a4c', screen: '#1d6fd8' };
  let qualityNow = null;
  const qualityName = (q = qualityNow) => (q && QUALITY_NAMES[q.tier] ? QUALITY_NAMES[q.tier] : '');
  let tcReading = '';

  function setTcDiscrepancy(report) {
    const error = report?.error;
    const next = report?.warming ? '…'
      : Number.isFinite(error) && error >= 0 && error <= 255 ? error.toFixed(1) : '';
    if (next === tcReading) return;
    const changedState = !next || !tcReading || next === '…' || tcReading === '…';
    tcReading = next;
    metaDirty = true;
    if (fpsCtx && !toplineOff) schedulePaintLatency(changedState || !loop.isActive());
  }

  const syncCfg = parseSyncConfig(typeof location !== 'undefined' ? location.search : '', typeof location !== 'undefined' ? location.hash : '');
  let syncProbeOn = syncCfg.probe || (SYNC_ANDROID && !syncCfg.noprobe);      // (the browser is asked when each frame was shown)
  let syncTrust = syncCfg.shown || SYNC_ANDROID;                              // (and what it says is the count, not a word beside it)
  setFramesAhead(syncCfg.ahead);        // (each frame is drawn straight after the last was handed over: ahead.js)

  const syncMon = createSyncMonitor({
    absSlowShare: STEADY_SLOW_SHARE,
    onColdStartHitch: (ev) => {
      if (!ev || ev.updated) return;
      const print = deps.getPrint();
      fidelity.recordAnomaly('cold-start-hitch', {
        t: ev.at,
        severity: 'high',
        cause: ev.cause || 'cold-start',
        source: print ? print.kind : '',
        ...(Number.isFinite(ev.workMs) ? { workMs: +ev.workMs.toFixed(1) } : {}),
        ...(Number.isFinite(ev.clockMs) ? { clockMs: +ev.clockMs.toFixed(1) } : {}),
        ...(Number.isFinite(ev.handedMs) ? { handedMs: +ev.handedMs.toFixed(1) } : {}),
      });
    },
    onFreezeStall: (ev) => {
      if (!ev || !(ev.dt > 0)) return;
      latencyMeter.recordStall(ev.dt);
      const print = deps.getPrint();
      fidelity.recordAnomaly(ev.kind || 'freeze-stall', {
        t: ev.at,
        severity: 'high',
        dtMs: Math.round(ev.dt),
        source: print ? print.kind : '',
      });
    },
    onLateStart: (t, startMs, handedMs, limit) => {
      // Keep the whole count in the sync monitor. Sample the timing of
      // individual late starts so a recording can be matched to the burst.
      fidelity.recordAnomaly('webkit-late-start', {
        t, ms: +startMs.toFixed(2), handedMs: +handedMs.toFixed(2),
        score: +(startMs + handedMs).toFixed(2), thresh: +limit.toFixed(2),
        source: deps.getPrint?.()?.kind || '', cooldownMs: 250,
      });
    },
    onShownGap: (ev) => {
      if (!ev) return;
      const print = deps.getPrint();
      fidelity.recordAnomaly('shown-gap', {
        t: ev.at,
        severity: 'medium',
        missedFrames: Math.max(0, Math.round(ev.missedFrames || 0)),
        ...(Number.isFinite(ev.dP) ? { dP: Math.round(ev.dP) } : {}),
        source: print ? print.kind : '',
      });
    },
  });
  const fidelity = createFidelityTracker({
    spatialStats: true,
    onPop: () => {
      metaDirty = true;
      schedulePaintLatency(true);
      const skipLog = deps.getSkipLog();
      if (skipLog) skipLog.onPopsChanged();
    },
    onAnomaly: () => {
      metaDirty = true;
      schedulePaintLatency(true);
      const skipLog = deps.getSkipLog();
      if (skipLog && typeof skipLog.onAnomalyChanged === 'function') skipLog.onAnomalyChanged();
    },
  });
  fidelity.suppress(1000);

  let fidelityGlAttached = false;
  let fidelityReadbackTimer = 0;
  let fidelityReadbackTimerDelay = 0;
  let lastFidelityPollAt = 0;
  let lastNonFluidProbeAt = 0;
  let lastSurfaceProbeAt = 0;
  let wantNonFluidProbe = false;
  let lastGlErrCheckAt = -1e9;
  // A painter can leave and return while its last completed query stays
  // in the snapshot. Each painter owns a timer and a separate fence ring.
  const gpuCursors = new Map();
  let viewSwitchStartAt = typeof performance !== 'undefined' ? performance.now() : 0;
  let viewSwitchPending = false;
  // (the picture is looked at without holding the page: canvas-probe.js. Such a look is there some frames after its picture, the
  // disc's own probe one frame after, and the meter compares each with the one before: a change of painter shows between two
  // pictures. So looks are handed on in the order of their pictures. One that is there too soon waits for those before it, for
  // none longer than LOOK_WAITS_MS; a change of view empties the line)
  const looker = deps.looker || createLooker({ onFailure: () => triggerImmediateProbe() }), LOOK_WAITS_MS = 250, line = [];
  /** A place in the line for the picture of now: here(f), once its pixels are there, and f() when its turn has come. */
  function inTurn() {
    const own = { at: performance.now(), give: null }, generation = fidelity.canvasGeneration();
    line.push(own);
    return (f) => {
      if (!line.includes(own)) return;
      own.give = () => { if (generation === fidelity.canvasGeneration()) f(); };
      while (line.length && (line[0].give || performance.now() - line[0].at > LOOK_WAITS_MS)) line.shift().give?.();
    };
  }
  let probe2dCtx = null;
  const discRim = createDiscRimTracker();
  let lastRimRef = -Infinity, lastRimRead = -Infinity;
  let probe2dMidCanvas = null;
  let probe2dMidCtx = null;
  let pending2dProbeCtx = null;
  let pendingSurfaceProbeCtx = null;
  const timers = { p2d: 0, p3d: 0, gl: 0, post: 0 };

  function clearProbeTimer(key) {
    if (timers[key]) { clearTimeout(timers[key]); timers[key] = 0; }
  }
  function armProbeTimer(key, delayMs, fn) {
    if (typeof setTimeout !== 'function') return;
    clearProbeTimer(key);
    const id = setTimeout(() => { timers[key] = 0; fn(); }, delayMs);
    if (id && typeof id.unref === 'function') id.unref();
    timers[key] = id;
  }
  function makeProbeCanvas(size, willReadFrequently = true) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined);
    if (ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
    return { canvas: c, ctx };
  }
  function dropHidden2dProbes() {
    if (deps.isShown2()) return false;
    pending2dProbeCtx = null;
    clearProbeTimer('p2d');
    clearProbeTimer('gl');
    return true;
  }

  let syncSerial = -1, syncSerialT = 0, syncDrew2 = -1, syncDrew3 = -1, syncDrew3T = 0, syncRebuildsSeen = 0, syncFade = 0, syncSkipsSeen = 0, syncLostSeen = -Infinity, perfSkipsSeen = 0, syncLag = 0, syncLagT = 0;
  let overlapTime = -1, priorDraw, priorDrain, frameDrawOverlap, frameDrainOverlap;
  let pendingLatencyForce = false;
  let hzPaint = 0;

  function markViewSwitch() {
    line.length = 0;
    pending2dProbeCtx = null;
    clearProbeTimer('p2d');
    if (deps.getFrameDrawCount() > 0) {
      viewSwitchStartAt = performance.now();
      viewSwitchPending = true;
    }
    wantNonFluidProbe = true;
    armProbeTimer('post', 465, () => {
      wantNonFluidProbe = true;
      if (!loop.isActive() && !deps.fluidy() && deps.isShown2()) {
        const disc = deps.getDisc();
        if (!(disc && disc.isGlActive && disc.isGlActive())) maybeScheduleNonFluidProbe({ rest0: true });
      }
    });
  }

  function checkViewSwitch() {
    if (!viewSwitchPending) return;
    const swMs = performance.now() - viewSwitchStartAt;
    viewSwitchPending = false;
    const skipLog = deps.getSkipLog();
    if (skipLog && typeof skipLog.recordViewSwitchMs === 'function') skipLog.recordViewSwitchMs(swMs);
    if (swMs >= 150) {
      const print = deps.getPrint();
      fidelity.recordAnomaly('view-switch-stall', { ms: +swMs.toFixed(1), source: print ? print.kind : '' });
    }
  }

  function sampleCanvasAndSyncMeter(rgbaBytes, w, h, opts) {
    const popsBefore = fidelity.pops();
    const gradeBefore = fidelity.grade();
    fidelity.sampleCanvasPixels(rgbaBytes, w, h, opts);
    const popsAfter = fidelity.pops();
    if (popsAfter !== popsBefore || fidelity.grade() !== gradeBefore) {
      metaDirty = true;
      schedulePaintLatency(true);
    }
    if (popsAfter > popsBefore) {
      const skipLog = deps.getSkipLog();
      if (skipLog) skipLog.onPopsChanged();
    }
  }

  let probe3dCtx = null;

  function clearSurfaceProbe() {
    line.length = 0;
    pendingSurfaceProbeCtx = null;
    clearProbeTimer('p3d');
  }
  const isSurfaceGuestNow = () => (typeof deps.isSurfaceGuestActive === 'function' ? !!deps.isSurfaceGuestActive() : false);

  function runNonFluidProbe() {
    if (loop.isInTick() || deps.isInTick() || isFrameHandoverPending()) return false;
    const now = performance.now();
    if (pendingSurfaceProbeCtx && probe3dCtx) {
      const ctx3d = pendingSurfaceProbeCtx;
      clearSurfaceProbe();
      if (isSurfaceGuestNow()) return false;
      try {
        const img3 = probe3dCtx.getImageData(0, 0, 32, 32);
        lastSurfaceProbeAt = now;
        sampleCanvasAndSyncMeter(img3.data, 32, 32, { source: 'surface', isHyperbolicDisc: false, flipY: false, ...ctx3d });
        return true;
      } catch { /* ignore */ }
    }
    if (dropHidden2dProbes()) return false;
    const fluid = deps.getFluid();
    const isWavesNow = !!(deps.fluidy() && fluid && fluid.isWaves && fluid.isWaves());
    if (deps.fluidy() && !isWavesNow && fluid.hasDomain() && fluid.isActive() && deps.isShown2()) return false;
    const m = deps.getModel(), disc = deps.getDisc(), print = deps.getPrint();
    const source = print ? print.kind : '';
    const isHypDisc = Boolean(m && m.kind === 'H' && deps.activeChart() === 'disc');
    const glActive = !!(disc.isGlActive && disc.isGlActive());
    const glPending = !!(disc.hasGlProbePending && disc.hasGlProbePending());
    if (glPending || glActive) {
      const glProbe = disc.pollGlProbe ? disc.pollGlProbe() : null;
      const items = glProbe && Array.isArray(glProbe.results) && glProbe.results.length > 0
        ? glProbe.results
        : (glProbe && glProbe.buf ? [glProbe] : null);
      if (items) {
        clearProbeTimer('gl');
        lastNonFluidProbeAt = now;
        inTurn()(() => {
          for (const item of items) {
            if (!item || !item.buf) continue;
            if (item.rim && isHypDisc && source === item.meta?.source &&
                fidelity.canvasGeneration() === item.meta?.rimRegion?.generation) {
              const gap = discRim.measure(item.rim, item.meta.rimRegion, item.meta.t);
              if (gap) fidelity.recordAnomaly('disc-rim-gap', { ...gap, t: item.meta.t,
                source, drsScale: item.meta.drsScale, cooldownMs: 2000 });
            }
            sampleCanvasAndSyncMeter(item.buf, item.w, item.h, {
              source, isHyperbolicDisc: isHypDisc, flipY: true, ...(item.meta || {}),
            });
          }
        });
        return true;
      }
      if (glActive || !pending2dProbeCtx) return false;
    }
    if (!pending2dProbeCtx) return false;
    const ctx2d = pending2dProbeCtx;
    pending2dProbeCtx = null;
    clearProbeTimer('p2d');
    if (ctx2d.generation !== fidelity.canvasGeneration() || (ctx2d.source && ctx2d.source !== source)) {
      wantNonFluidProbe = true;
      return false;
    }
    const c2El = deps.getC2El();
    const wavesEl = isWavesNow && c2El?.parentElement?.querySelector ? c2El.parentElement.querySelector('canvas.waves-gl') : null;
    // (the Clocks have a canvas of their own under the marks, clocks-view.js: the probe looks at it as it looks at the Ripples')
    const clocksHost = !wavesEl && usesScrollLayout(source) ? c2El?.parentElement : null;
    const clocksEl = clocksHost?.querySelector ? clocksHost.querySelector('canvas.clocks:not(.clocks-gl):not([hidden])') : null;
    // The spherical shutter or WebGL ball owns the whole pane (alpha:false). Neither the
    // cleared Clocks canvas nor its CSS backdrop contributes pixels below it.
    const shutter = clocksHost?.querySelector ? clocksHost.querySelector('canvas.clocks-gl:not([hidden])') : null;
    const underEl = wavesEl || shutter || clocksEl;
    const baseEl = (underEl && underEl.width >= 32 && underEl.height >= 32) ? underEl : c2El;
    if (baseEl && baseEl.width >= 32 && baseEl.height >= 32 && typeof document !== 'undefined') {
      const drawLayer = (g, layerEl) => {
        if (!layerEl || !(layerEl.width >= 2) || !(layerEl.height >= 2)) return;
        if (layerEl.width > 256 || layerEl.height > 256) {
          if (!probe2dMidCanvas) ({ canvas: probe2dMidCanvas, ctx: probe2dMidCtx } = makeProbeCanvas(128, false));
          if (probe2dMidCtx) {
            probe2dMidCtx.clearRect(0, 0, 128, 128);
            probe2dMidCtx.drawImage(layerEl, 0, 0, 128, 128);
            g.drawImage(probe2dMidCanvas, 0, 0, 32, 32);
          } else {
            g.drawImage(layerEl, 0, 0, 32, 32);
          }
        } else {
          g.drawImage(layerEl, 0, 0, 32, 32);
        }
      };
      let rimGround;
      const paint = (g) => {
        g.clearRect(0, 0, 32, 32);
        // (the Clocks stand on the stage's own ground, and go through the pane's shutter on it: the probe sees them on it too)
        if (clocksEl && !shutter && clocksEl.parentElement && typeof getComputedStyle === 'function') {
          for (let el = clocksEl.parentElement; el; el = el.parentElement) {
            const b = getComputedStyle(el).backgroundColor;
            if (b && b !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(b)) { rimGround = b; g.fillStyle = b; g.fillRect(0, 0, 32, 32); break; }
          }
        }
        drawLayer(g, baseEl);
        if (baseEl !== c2El && c2El && c2El.width >= 32 && c2El.height >= 32) drawLayer(g, c2El);
      };
      const meta = { source, isHyperbolicDisc: isHypDisc, flipY: false, ...ctx2d }, here = inTurn();
      const got = (pixels) => here(() => {
        if (deps.isShown2() && source === deps.getPrint()?.kind) sampleCanvasAndSyncMeter(pixels, 32, 32, meta);
      });
      const glUnder = Boolean((shutter && baseEl === shutter) || (wavesEl && baseEl === wavesEl));
      const over = (baseEl !== c2El && c2El && c2El.width >= 32 && c2El.height >= 32)
        ? (g) => { g.clearRect(0, 0, 32, 32); drawLayer(g, c2El); }
        : null;
      try {
        if ((glUnder && looker.lookAt(baseEl, null, got, over)) || looker.look(paint, got)) {
          if (rimGround && isHypDisc && !ctx2d.moving && !ctx2d.zooming && !ctx2d.sliding && clocksEl && !shutter) {
            // The initial, settled look has no camera movement metadata.
            // Recover its radius from the disc's cached geometry.
            const radius = disc.Rpx?.(), box = !ctx2d.discMask && disc.rect?.();
            const mask = ctx2d.discMask || (box && discMaskFor(radius, box.width, box.height, 1, disc.fitW?.()));
            const region = rimRegion(mask, radius, ctx2d.generation, source);
            if (region && (!discRim.ready(region, now) || now - lastRimRef >= 4000)) {
              // A second, infrequent asynchronous look. Never force a read
              // or change the timing of the ordinary fidelity measurement.
              try {
                looker.look(g => paintRim(g, region, rimGround, baseEl, c2El), bytes => {
                  if (region.generation === fidelity.canvasGeneration()) discRim.reference(bytes, region, now);
                });
                lastRimRef = now;
              } catch { /* unavailable */ }
            }
          }
          lastNonFluidProbeAt = now;
          return true;
        }
        if (!probe2dCtx) ({ ctx: probe2dCtx } = makeProbeCanvas(32, true));
        if (probe2dCtx) {
          paint(probe2dCtx);
          const img = probe2dCtx.getImageData(0, 0, 32, 32);
          lastNonFluidProbeAt = now;
          got(img.data);
          return true;
        }
      } catch { /* ignore tainted/empty canvas */ }
      here(() => {});
    }
    return false;
  }

  const runNonFluidProbeTask = () => runNonFluidProbe();

  const isMobileDevice = () => (typeof deps.getIsMobile === 'function' ? !!deps.getIsMobile() : SYNC_ANDROID);
  const isSteadyIdle = () => (typeof deps.isFidelitySteadyIdle === 'function' ? !!deps.isFidelitySteadyIdle() : false);

  function maybeScheduleNonFluidProbe(ctx = {}) {
    if (!deps.isShown2()) return false;
    const disc = deps.getDisc();
    const nowMs = performance.now();
    const probeMinMs = ctx.moving
      ? (isMobileDevice() ? 500 : 90)
      : ((isMobileDevice() && isSteadyIdle()) ? FIDELITY_IDLE_NONFLUID_PROBE_MS : 480);
    const triggerNow = Boolean(
      wantNonFluidProbe || ctx.force || ctx.renderPathChanged || ctx.motionOnset || ctx.restSnap
      || ctx.blurChanged || ctx.drsChanged || ctx.lodChanged || ctx.zoomSettled || ctx.causeHint
    );
    if (triggerNow || nowMs - lastNonFluidProbeAt >= probeMinMs) {
      const probeMeta = {
        source: ctx.source || '', renderPath: ctx.renderPath || '',
        renderPathChanged: !!ctx.renderPathChanged, motionOnset: !!ctx.motionOnset,
        restSnap: !!ctx.restSnap, blurChanged: !!ctx.blurChanged, drsChanged: !!ctx.drsChanged,
        lodChanged: !!ctx.lodChanged, zoomSettled: !!ctx.zoomSettled,
        causeHint: ctx.causeHint ? String(ctx.causeHint) : '',
        moving: !!ctx.moving, blurActive: !!ctx.blurActive,
        drsScale: Number.isFinite(ctx.drsScale) ? ctx.drsScale : 1.0,
        ...(Number.isFinite(ctx.ppt) ? { ppt: ctx.ppt } : {}),
        discMask: ctx.discMask || null, isHyperbolicDisc: !!ctx.isHyperbolicDisc,
        isUhPlane: !!ctx.isUhPlane, isCircularOrRosette: !!ctx.isCircularOrRosette,
        stepPx: Number.isFinite(ctx.stepPx) ? ctx.stepPx : 0,
        zooming: !!ctx.zooming, sliding: !!ctx.sliding, lateFrame: !!ctx.lateFrame,
        flush: !loop.isActive(), t: Number.isFinite(ctx.t) ? ctx.t : nowMs,
      };
      wantNonFluidProbe = false;
      if (disc.isGlActive && disc.isGlActive() && disc.kickGlProbe) {
        if (usesScrollLayout(ctx.source) && ctx.isHyperbolicDisc && ctx.moving && !ctx.zooming &&
            !ctx.sliding && ctx.renderPath === '2d-blur' && nowMs - lastRimRead >= 240) {
          const region = rimRegion(ctx.discMask, disc.Rpx?.(), fidelity.canvasGeneration(), ctx.source);
          if (region && discRim.ready(region, nowMs)) {
            probeMeta.rimRegion = region;
            lastRimRead = nowMs;
          }
        }
        disc.kickGlProbe(probeMeta);
        if (typeof disc.clearGlFrameDrawn === 'function') disc.clearGlFrameDrawn();
        later('fidelity.canvasProbe', runNonFluidProbeTask, 1.5);
        if ((triggerNow || !loop.isActive()) && disc.hasGlProbePending && disc.hasGlProbePending()) {
          armProbeTimer('gl', 32, () => { if (disc.hasGlProbePending && disc.hasGlProbePending()) runNonFluidProbe(); });
        }
      } else {
        probeMeta.generation = fidelity.canvasGeneration();
        if (pending2dProbeCtx?.generation === probeMeta.generation && pending2dProbeCtx.source === probeMeta.source) {
          for (const k of ['renderPathChanged', 'motionOnset', 'restSnap', 'blurChanged', 'drsChanged', 'lodChanged', 'zoomSettled', 'lateFrame']) {
            probeMeta[k] = probeMeta[k] || !!pending2dProbeCtx[k];
          }
          if (!probeMeta.causeHint && pending2dProbeCtx.causeHint) probeMeta.causeHint = pending2dProbeCtx.causeHint;
        }
        pending2dProbeCtx = probeMeta;
        later('fidelity.canvasProbe', runNonFluidProbeTask, 1.5);
        if (triggerNow || !loop.isActive()) {
          armProbeTimer('p2d', 32, () => { if (pending2dProbeCtx) runNonFluidProbe(); });
        }
      }
    } else if (disc.hasGlProbePending && disc.hasGlProbePending()) {
      later('fidelity.canvasProbe', runNonFluidProbeTask, 1.5);
    }
  }

  function maybeScheduleSurfaceProbe(ctx = {}) {
    if (deps.isShown2() || (typeof deps.isShown3 === 'function' && !deps.isShown3())) return false;
    if (isSurfaceGuestNow()) {
      clearSurfaceProbe();
      return false;
    }
    if (!ctx.drawn) return false;
    const nowMs = performance.now();
    const minGap = ctx.moving ? 180 : 480;
    if (!wantNonFluidProbe && !ctx.force && nowMs - lastSurfaceProbeAt < minGap) return false;
    const c3El = typeof deps.getC3El === 'function' ? deps.getC3El() : null;
    if (!c3El || c3El.width < 32 || c3El.height < 32 || typeof document === 'undefined') return false;
    const dark = typeof deps.isDark === 'function' && deps.isDark();
    const paint = (g) => { g.fillStyle = dark ? '#172220' : '#f3faf8'; g.fillRect(0, 0, 32, 32); g.drawImage(c3El, 0, 0, 32, 32); };
    const meta = { source: 'surface', moving: !!ctx.moving, t: Number.isFinite(ctx.t) ? ctx.t : nowMs };
    const here = inTurn(), got = (pixels) => here(() => {
      if (deps.isShown2() || (typeof deps.isShown3 === 'function' && !deps.isShown3()) || isSurfaceGuestNow()) return;
      sampleCanvasAndSyncMeter(pixels, 32, 32, { isHyperbolicDisc: false, flipY: false, ...meta });
    });
    let asked = false;
    try {
      asked = looker.lookAt(c3El, dark ? [23, 34, 32] : [243, 250, 248], got) || looker.look(paint, got);
      if (!asked) {
        if (!probe3dCtx) ({ ctx: probe3dCtx } = makeProbeCanvas(32, true));
        if (!probe3dCtx) return false;
        paint(probe3dCtx);
      }
    } catch { return false; }
    wantNonFluidProbe = false;
    lastSurfaceProbeAt = nowMs;
    if (asked) return true;
    pendingSurfaceProbeCtx = meta;
    later('fidelity.canvasProbe', runNonFluidProbeTask, 1.5);
    armProbeTimer('p3d', 32, () => { if (pendingSurfaceProbeCtx) runNonFluidProbe(); });
    return true;
  }

  function triggerImmediateProbe() {
    wantNonFluidProbe = true;
    if (deps.isShown2()) {
      const fluid = deps.getFluid();
      if (deps.fluidy() && fluid && fluid.hasDomain && fluid.hasDomain() && fluid.isActive && fluid.isActive()) {
        if (fidelity.hasPendingReadback()) scheduleFidelityReadback(true);
      } else if (!loop.isActive()) {
        const m = deps.getModel(), print = deps.getPrint(), chartNow = deps.activeChart();
        maybeScheduleNonFluidProbe({
          source: print ? print.kind : '',
          moving: false,
          isHyperbolicDisc: Boolean(m && m.kind === 'H' && chartNow === 'disc'),
          isUhPlane: Boolean(m && m.kind === 'H' && chartNow === 'uhp'),
        });
      }
    } else if (typeof deps.isShown3 === 'function' && deps.isShown3()) {
      if (!isSurfaceGuestNow() && typeof deps.requestSurfaceRedraw === 'function') deps.requestSurfaceRedraw();
    }
  }

  const glErrorCheckTask = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
    if (loop.isActive() || (typeof deps.isMoving === 'function' && deps.isMoving())) return false;
    const shown2 = typeof deps.isShown2 === 'function' ? !!deps.isShown2() : true;
    const shown3 = typeof deps.isShown3 === 'function' ? !!deps.isShown3() : false;
    if (!shown2 && !shown3) return false;
    const fluid = shown2 ? deps.getFluid() : null;
    const ctxGl = fluid && typeof fluid.getGlContext === 'function' ? fluid.getGlContext() : null;
    const contexts = [];
    const g2 = shown2 ? ((ctxGl && ctxGl.gl) || (fluid && fluid.gl && fluid.gl.gl) || deps.getChainGl() || null) : null;
    const g3 = shown3 ? (deps.getStage?.()?.gl || null) : null;
    if (g2) contexts.push(g2);
    if (g3 && g3 !== g2) contexts.push(g3);
    if (!contexts.length) return;
    for (const g of contexts) {
      if (typeof g.isContextLost === 'function' && g.isContextLost()) continue;
      try {
        const err = g.getError();
        if (err && err !== g.NO_ERROR) {
          const print = deps.getPrint();
          fidelity.recordAnomaly('gl-error', { code: err, source: g === g3 && g3 !== g2 ? 'gl3' : (print ? print.kind : '') });
        }
      } catch { /* ignore */ }
    }
  };

  let glErrRestTimer = 0;
  function scheduleGlErrorCheck(now, { atRest = false } = {}) {
    if (!atRest && (loop.isActive() || (typeof deps.isMoving === 'function' && deps.isMoving()))) return;
    if (now - lastGlErrCheckAt < 10000) return;
    lastGlErrCheckAt = now;
    if (atRest && loop.isActive()) {
      if (!glErrRestTimer) {
        glErrRestTimer = setTimeout(() => { glErrRestTimer = 0; glErrorCheckTask(); }, 32);
        if (glErrRestTimer && typeof glErrRestTimer.unref === 'function') glErrRestTimer.unref();
      }
      return;
    }
    later('fidelity.glErr', glErrorCheckTask, 0.5);
  }

  function noteGpuMetrics(gm, now = performance.now()) {
    if (!gm || typeof gm !== 'object') return false;
    // A fallback snapshot can have the same name without a monitor.
    if (!Number.isFinite(gm.gpuSampleSeq) && !Number.isFinite(gm.gpuFenceSeq)) return false;
    const src = String(gm.source || '');
    let cur = gpuCursors.get(src);
    if (!cur) {
      cur = { generation: null, fenceGen: null, sample: 0, timer: null, fence: 0, frame: 0, wait: { seq: 0, counted: false } };
      gpuCursors.set(src, cur);
    }
    const gen = gm.gpuGeneration ?? null;
    const fenceGen = gm.gpuFenceGen ?? gm.gpuFenceGeneration ?? gen;
    // A recreated painter can start again at generation zero. Only the
    // synchronous frame counter can establish a restart in that case.
    const restarted = Number.isFinite(gm.gpuFrameSeq) && gm.gpuFrameSeq < cur.frame;
    if (Number.isFinite(gm.gpuFrameSeq)) cur.frame = gm.gpuFrameSeq;
    if (!cur.timer || restarted || gen !== cur.generation || (gen === null && gm.gpuSampleSeq < cur.sample)) {
      cur.sample = 0;
      cur.timer = { frame: 0, queryId: 0, overrunRun: 0 };
    }
    if (restarted || fenceGen !== cur.fenceGen || (fenceGen === null && gm.gpuFenceSeq < cur.fence)) {
      cur.fence = 0;
      cur.wait.seq = 0;
    }
    cur.generation = gen;
    cur.fenceGen = fenceGen;
    const scr = screenHz();
    const drawHz = Math.max(20, (scr.paceHz || 60) / Math.max(1, scr.every || 1));
    const budgetMs = 1000 / drawHz;
    let added = false;
    if (Number.isFinite(gm.gpuSampleSeq) && gm.gpuSampleSeq > cur.sample) {
      cur.sample = gm.gpuSampleSeq;
      const ms = gpuTimerMs(gm);
      // A result for an older draw advances the episode log but leaves
      // the live timer showing the same draw. Never charge that draw twice.
      const frame = gm.gpuSampleFrame;
      if (ms !== undefined && (!(frame > 0) || frame > cur.timer.frame)) {
        if (frame > 0) cur.timer.frame = frame;
        // The latest of several results may have skipped a fast reading.
        // Issued queries are consecutive even when draws are sampled sparsely.
        const id = gm.gpuSampleQueryId;
        if (id > 0 && id !== cur.timer.queryId + 1) cur.timer.overrunRun = 0;
        cur.timer.queryId = id || 0;
        if (gm.gpuSampleOverWall || ms === 0) cur.timer.overrunRun = 0;
        else if (syncMon.noteGpuOverrun(now, ms, budgetMs, cur.timer, gm.gpuSampleIssuedAt)) added = true;
      }
    }
    if (Number.isFinite(gm.gpuFenceSeq) && gm.gpuFenceSeq > cur.fence) {
      cur.fence = gm.gpuFenceSeq;
      // Submitting another picture does not mean the oldest outstanding
      // picture has changed. Keep one record per painter, not per poll.
      const seq = gm.gpuOldestFenceSeq;
      const pending = Number.isSafeInteger(seq) && seq > 0 ? cur.wait : null;
      if (pending && pending.seq !== seq) { pending.seq = seq; pending.counted = false; }
      if (syncMon.noteGpuQueue(now, gm.gpuInFlight, gm.gpuQueueMs, Math.max(16.67, budgetMs), pending)) added = true;
    }
    if (added) syncChanged();
    return added;
  }

  function clearFidelityReadbackTimer() {
    if (fidelityReadbackTimer) {
      clearTimeout(fidelityReadbackTimer);
      fidelityReadbackTimer = 0;
      fidelityReadbackTimerDelay = 0;
    }
  }

  function ensureFidelityGlAttached(fluid) {
    if (!fidelityGlAttached) {
      const ctxGl = fluid.getGlContext();
      if (ctxGl && ctxGl.gl) {
        fidelityGlAttached = fidelity.attachGL(ctxGl.gl, ctxGl.emptyVao);
        if (typeof deps.onGlReady === 'function') deps.onGlReady(ctxGl.gl);
      }
    }
  }

  function runFidelityReadback(flushStale = false) {
    if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return false;
    if (loop.isInTick() || deps.isInTick() || isFrameHandoverPending()) return false;
    const now = performance.now();
    const gradeBefore = fidelity.grade();
    // A short gesture can stop before the batch fills. Let a quiet batch
    // submit asynchronously even on a poll that cannot force a GL flush.
    const res = fidelity.pollReadback(now, { flush: flushStale, flushStale: true });
    lastFidelityPollAt = now;
    const gradeChanged = fidelity.grade() !== gradeBefore;
    if (res.popsDelta > 0 || gradeChanged) {
      metaDirty = true;
      schedulePaintLatency(true);
      if (res.popsDelta > 0) {
        const skipLog = deps.getSkipLog();
        if (skipLog) skipLog.onPopsChanged();
      }
    }
    if (res.pending) scheduleFidelityReadback(false);
    return true;
  }

  function scheduleFidelityReadback(urgent = false) {
    if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return;
    const now = performance.now();
    const throttleIdleMobile = !urgent && isMobileDevice() && isSteadyIdle();
    const pollMinMs = throttleIdleMobile ? FIDELITY_IDLE_POLL_MIN_MS : FIDELITY_POLL_MIN_MS;
    if (loop.isActive()) {
      if (urgent || now - lastFidelityPollAt >= pollMinMs) {
        later('fidelity.readback', () => {
          const minGap = (!urgent && isMobileDevice() && isSteadyIdle()) ? FIDELITY_IDLE_POLL_MIN_MS : FIDELITY_POLL_MIN_MS;
          if (!urgent && performance.now() - lastFidelityPollAt < minGap) return;
          runFidelityReadback(false);
        }, 2.0);
      }
    }
    const wantDelay = throttleIdleMobile ? (loop.isActive() ? FIDELITY_IDLE_POLL_MIN_MS : 240) : (loop.isActive() ? 180 : 16);
    if (fidelityReadbackTimer) {
      if (wantDelay >= fidelityReadbackTimerDelay) return;
      clearTimeout(fidelityReadbackTimer);
      fidelityReadbackTimer = 0;
    }
    fidelityReadbackTimerDelay = wantDelay;
    fidelityReadbackTimer = setTimeout(() => {
      fidelityReadbackTimer = 0;
      fidelityReadbackTimerDelay = 0;
      if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return;
      if (loop.isInTick() || deps.isInTick() || isFrameHandoverPending()) {
        scheduleFidelityReadback(urgent);
        return;
      }
      if (loop.isActive()) {
        // A true result means we polled. Returning it to later() would
        // request another slice even though this timer owns the retry.
        later('fidelity.readback', () => { runFidelityReadback(false); }, 2.0);
        scheduleFidelityReadback(false);
        return;
      }
      runFidelityReadback(true);
    }, wantDelay);
  }

  // A long busy run still coalesces its repaints. The first skip after a
  // quiet stretch gets through on the handover that counted it, even if a
  // routine fps refresh just painted the old count.
  let lastSkipAt = performance.now(), isolatedSkip = false, paintedSkips = 0;
  const paintLatencyTask = () => {
    // The loop can stop between queueing this task and running it. In that
    // case there is no next frame to refresh the last count of a burst.
    const f = pendingLatencyForce || isolatedSkip || (paintedSkips !== syncSkipsSeen && !loop.isActive());
    pendingLatencyForce = false;
    paintLatency(f);
    isolatedSkip = false;
  };

  function schedulePaintLatency(force = false) {
    if (force) pendingLatencyForce = true;
    later('meter.paint', paintLatencyTask);
  }

  function syncChanged() {
    const skips = syncMon.skips(), lostAt = syncMon.lostAt(), more = skips !== syncSkipsSeen;
    metaDirty = true;
    if (more || lostAt !== syncLostSeen) {
      const at = performance.now();
      if (syncSkipsSeen === 0 || at - lastSkipAt >= METER_MAX_AGE_MS) isolatedSkip = true;
      lastSkipAt = at;
      if (more) skipMeter.changed(syncSkipsSeen, skips, at);
      syncSkipsSeen = skips; syncLostSeen = lostAt;
      const skipLog = deps.getSkipLog();
      if (more && skipLog) skipLog.onSkipsChanged();
      schedulePaintLatency(more && (!loop.isActive() || at - lastMeterRefresh >= METER_INTERVAL_MS));
      clearTimeout(syncFade);
      syncFade = setTimeout(() => schedulePaintLatency(true), 1600);      // (the mark goes from red to amber, and at rest the rate goes back to what it is with nothing missing)
    } else schedulePaintLatency(false);
  }

  // A frame has one presentation tag, but either or both panes can draw in it.
  // Keep their origins separately. A pane-less receipt would match any gesture.
  const syncDrawSerial = new Int32Array(64).fill(-1);
  const patternDrawPerf = new Float64Array(64), surfaceDrawPerf = new Float64Array(64);
  const receipts = new Uint8Array(64), HANDED = 1, SHOWN = 2;

  function notePaneStage(log, pane, frameDrawnPerfT, at, stage) {
    if (!(at >= frameDrawnPerfT)) return; // absent pane (NaN) or a timestamp before its draw
    if (stage === HANDED) log.noteFrameHanded?.({ pane, handoffPerfT: at, frameDrawnPerfT });
    else log.noteFrameShown?.({ pane, shownPerfT: at, frameDrawnPerfT });
  }

  function noteFrameStage(sn, at, stage) {
    const i = sn & 63;
    if (!(sn >= 0) || syncDrawSerial[i] !== sn || (receipts[i] & stage) || !Number.isFinite(at)) return;
    if (!(at >= patternDrawPerf[i] || at >= surfaceDrawPerf[i])) return;
    receipts[i] |= stage;
    const log = deps.getSkipLog();
    if (!log) return;
    notePaneStage(log, 'pattern', patternDrawPerf[i], at, stage);
    notePaneStage(log, 'surface', surfaceDrawPerf[i], at, stage);
  }

  function acceptShown(n, at) { noteFrameStage(n, at, SHOWN); }
  const syncProbe = createPresentationProbe((n, at) => {
    if (!syncProbeOn) return;
    if (syncMon.presented(n, at, acceptShown)) syncChanged();
  });      // (a time that comes back after it was switched off is let go)
  if (syncProbe) syncProbe.set(syncProbeOn);
  /** Are the browser's times the count? Where it can be asked, is asked, and its times are trusted. */
  const syncByShown = () => !!syncProbe && syncProbeOn && syncTrust;
  syncMon.setTrust(syncByShown());

  const screenLink = createScreenLink({
    onHeld: (t, n, how, hz) => { const counted = syncMon.screen(t, n, how, hz); if (counted) syncChanged(); return counted; },
    onChange: () => { metaDirty = true; paintLatency(true); syncLatencyMeta(); },
  });
  // The opt-in WebKit lab stamps the actual submitted serial. An independent
  // animation callback would keep counting while the page had stopped.
  const strip = typeof window !== 'undefined' && window.location?.hostname === '127.0.0.1'
    && window.navigator?.webdriver ? window.__orbiflowStrip : null;
  if (strip) strip.missed = serial => {
    if (!syncMon.missedSerial(serial)) return false;
    syncChanged();
    return true;
  };

  /** The monitor's numbers, with what the helper says of the screen beside them (what the mark and its note are made from). */
  function syncStats() {
    const st = syncMon.stats();
    // Configuration at flush explains missing timestamps. It cannot
    // establish whether any two eligible reports actually arrived.
    st.stood.probe = !syncProbe ? 'unavailable' : !syncProbeOn ? 'off' : syncTrust ? 'counted' : 'diagnostic';
    st.screen = screenLink.stats();
    if (strip?.watching()) st.screen = { state: 'watching', asked: true, strip: true };
    return st;
  }

  /** Listen to the helper, or stop; `keep` writes it down for this browser's next visit (never for a helper at an address of its own: the checks'). */
  function setScreenWatch(on, { keep = true, url = null } = {}) {
    const ok = screenLink.set(on, url);
    if (ok && keep && !url) { try { if (on) localStorage.setItem(SCREEN_KEY, '1'); else localStorage.removeItem(SCREEN_KEY); } catch { /* a page that may keep nothing still listens */ } }
    return ok;
  }

  function initScreenWatch() {
    let kept = false;
    try { kept = localStorage.getItem(SCREEN_KEY) === '1' || localStorage.getItem('fn-sync-screen') === '1'; } catch { /* nothing kept */ }
    if (syncCfg.screen !== null) setScreenWatch(syncCfg.screen);
    else if (kept) setScreenWatch(true, { keep: false });
  }

  /** What the page was doing in the frame just drawn, for a frame that took long (vsync.js keeps it with the frame). */
  function frameNote() {
    const parts = [];
    if (frameDrawOverlap !== undefined) {
      parts.push(`overlap with prior draw ${frameDrawOverlap.toFixed(1)} ms, queue ${frameDrainOverlap.toFixed(1)} ms`);
    }
    if (syncLagT === syncSerialT && syncLag >= 1.5) parts.push(`its script began ${syncLag.toFixed(1)} ms late`);
    if (sceneStats.fullRebuilds > syncRebuildsSeen) parts.push(`the tiles were walked afresh${sceneStats.lastRebuildWhy ? ` (${sceneStats.lastRebuildWhy})` : ''}`);
    // Attribute top-2 perf.js stages for this frame (works for Fluid/Jets, sliders, both(), and steady crawls).
    const rec = perf.ring(1)[0];
    let addedPerf = 0;
    if (rec && rec.stages && rec.tRaf === syncSerialT) {
      let top1Name = '', top1Ms = 0, top2Name = '', top2Ms = 0;
      for (const [k, v] of Object.entries(rec.stages)) {
        if (!(v >= 0.5)) continue;
        if (v > top1Ms) { top2Name = top1Name; top2Ms = top1Ms; top1Name = k; top1Ms = v; }
        else if (v > top2Ms) { top2Name = k; top2Ms = v; }
      }
      if (top1Name) { parts.push(`${top1Name} ${top1Ms.toFixed(1)} ms`); addedPerf++; }
      if (top2Name) { parts.push(`${top2Name} ${top2Ms.toFixed(1)} ms`); addedPerf++; }
    }
    if (!addedPerf) {
      const times = deps.getTimes();
      const add = (name, ms) => { if (ms >= 1) parts.push(`${name} ${ms.toFixed(1)} ms`); };
      if (times && syncDrew2 === syncSerial) { add('scene', times.scene); add('paint', times.paint); add('weave', times.weave); add('collars', times.collars); }
      if (times && syncDrew3 === syncSerial && times.gl3) for (const [k, v] of Object.entries(times.gl3)) if (typeof v === 'number') add(`surface ${k}`, v);
    }
    return parts.join(', ');
  }

  // (frames drawn ahead, frame clock, and post-frame end clock are owned by loop.js)
  loop.configure({
    perf,
    onHandoverEvent: (t, late, rafLagMs, drawMs, drainMs) => {
      overlapTime = t;
      priorDraw = drawMs;
      priorDrain = drainMs;
      // ahead.js reports the next beat before running its draws. An older
      // beat cannot belong to the current serial, even if its callback is late.
      if (t > syncSerialT && late >= 0) noteFrameStage(syncSerial, t + late, HANDED);
      if (syncMon.handed(t, late, rafLagMs)) syncChanged();
    },
    onClockEvent: (t, restedMs) => { if (syncMon.clock(t, restedMs)) { metaDirty = true; clearTimeout(hzPaint); hzPaint = setTimeout(() => schedulePaintLatency(true), 200); } },
    onFrameEnd: (n, at, drawT, start, end) => {
      if (syncMon.ended(n, at, frameNote, drawT, start, end)) syncChanged();
      syncRebuildsSeen = sceneStats.fullRebuilds;
      // At 120 Hz the meter waits for a beat with no draw. During slow Play every
      // callback can need a draw, so that beat may never come. After timing the
      // frame, service just the overdue meter. Keep expensive probes deferred.
      if (!toplineOff && (isolatedSkip || at - lastMeterRefresh >= METER_MAX_AGE_MS) &&
          !isFrameHandoverPending() && loop.cancelLater('meter.paint')) paintLatencyTask();
    },
  });

  function sizeLatencyCanvas() {
    if (!fpsCanvas || !fpsCtx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const nextW = Math.max(120, Math.min(FPS_W, Math.round(fpsCanvas.clientWidth || FPS_W)));       // (as wide as the line it stands in lets it be)
    if (nextW !== fpsW) meterMinPx = 11;
    fpsW = nextW;
    const pw = Math.round(fpsW * dpr), ph = Math.round(FPS_H * dpr);
    if (fpsCanvas.width !== pw || fpsCanvas.height !== ph) {
      fpsCanvas.width = pw;
      fpsCanvas.height = ph;
    }
    fpsDpr = dpr;
    paintLatency(true);
  }

  const paceOpts = { hz: 60, div: 1 };

  /**
   * The screen's refresh rate as the page has it: the beat of the browser's frame clock, measured while the page moves
   * (vsync.js, clock()). Before anything has moved (`sure` false) it is what the pattern's pacer made of the clock when
   * the page opened or came back into view (its probe of 14 frames). `paceHz` and `every`: the rate the pacer of the
   * last frame went by, and every how-manyth refresh it drew (the note says so where the two rates differ).
   */
  function screenHz() {
    let pace = { hz: 60, div: 1 };
    const motionPacer = deps.getMotionPacer();
    if (motionPacer) {
      try { pace = { hz: motionPacer.hz() || 60, div: motionPacer.div() || 1 }; } catch (e) { /* (the pacer is made further down: not yet) */ }
    }
    const c = syncMon.clockHz(), drawn = syncSerial >= 0;
    if (c > 0) return { hz: c, sure: true, paceHz: drawn ? paceOpts.hz : pace.hz, every: drawn ? paceOpts.div : pace.div };
    return { hz: pace.hz, sure: false, paceHz: pace.hz, every: pace.div };
  }

  /**
   * What the meter's line says: the rate, the screen's Hertz, then the sync mark's dot and count (vsync.js). The rate
   * and the count are one account (skip-account.js): what the rate has less than 60, the last second has in skips.
   * `text` is the line as it is read; a count of 0 stands there too, so that the counter is seen to be there.
   */
  function meterFace(now = performance.now()) {
    const st = latencyMeter.stats(), synced = syncStats();
    const rate = st.n === 0 ? 0 : syncMon.fpsLine(now), full = synced.fpsFull;
    const fps = fmtFps(rate);
    const fpsUnit = synced.frames && pageTimingOnly(synced) ? 'fps*' : 'fps';
    const late = synced.measuresLateStarts ? String(synced.webkitBegunLate) : '';
    const fpsTone = st.n === 0 ? 'faint' : rate < 0.45 * full ? 'bad' : rate < 0.85 * full ? 'warn' : 'ink';
    const sm = syncMark(synced, now);
    // Drop ' (page)' from the status bar (his notes of Sun 13 Dec 2026, 14:04 & Mon 14 Dec, 09:04: "page in
    // parentheses. That's unnecessary"). Keep ' (screen off)' only when screen misses were already recorded and
    // display observation stopped.
    const scope = !pageTimingOnly(synced) ? '' : synced.screenSkips > 0 ? ' (screen off)'
      : synced.measuresLateStarts ? ' · screen ?' : '';
    const skips = sm.skips || '0 skips', skipTone = sm.skips ? sm.skipTone : st.n === 0 ? 'faint' : 'muted';
    const scr = screenHz(), hz = String(Math.round(scr.hz)), hzTone = scr.sure ? 'muted' : 'faint';
    const fidSt = fidelity.get();
    const fm = fidelityMark(fidSt, now);
    const pops = fm.popsText, popTone = st.n === 0 && fidSt.pops === 0 ? 'faint' : fm.popTone;
    const grade = fm.grade, gradeTone = st.n === 0 && fm.grade === 'sharp' ? 'faint' : fm.gradeTone;
    const ghost = fm.ghostText || '', ghostTone = ghost ? fm.ghostTone : 'muted';
    const quality = qualityName(), qualityTone = qualityNow && qualityNow.tier > 0 ? 'ink' : 'muted';
    return {
      fps, fpsUnit, fpsTone, late, hz, hzTone, screenHz: scr.hz, skips, skipTone, scope, screens: sm.skips ? sm.screens : '', sm,
      pops, popTone, grade, gradeTone,
      ghostFrames: fm.ghostFrames, ghost, ghostTone,
      ghostGrade: fm.ghostGrade, ghostScore: fm.ghostScore, ghostMax: fm.ghostMax, lastGhostAt: fm.lastGhostAt,
      quality, qualityTone, tcReading,
      text: `${fps} ${fpsUnit} · ${hz} Hz · ${skips}${scope}${sm.skips && sm.screens ? `, ${sm.screens}` : ''}${late ? ` · ${late} late` : ''} · ${pops} · ${grade}${ghost ? ` · ${ghost}` : ''}${tcReading ? ` · TC ${tcReading}` : ''}${quality ? ` · ${QUALITY_MARKS[quality] || quality}` : ''}`,
    };
  }

  function paintLatency(force = false, now = performance.now(), as = null) {
    if (!fpsCtx) return;
    if (!force && now - lastMeterRefresh < METER_INTERVAL_MS) return;
    // (`as`: a check paints the line once as it would stand with other parts in it, fn.meterAs)
    let f = meterFace(performance.now());
    if (as) f = { ...f, ...as, sm: { ...f.sm, ...(as.sm || {}) } };
    const sm = f.sm;
    const key = `${f.fps}|${f.fpsUnit}|${f.late}|${f.fpsTone}|${f.hz}|${f.hzTone}|${f.skips}|${f.scope}|${f.skipTone}|${f.screens}|${f.pops}|${f.popTone}|${f.grade}|${f.gradeTone}|${f.ghost || ''}|${f.ghostTone || ''}|${f.tcReading}|${f.quality}|${deps.isDark() ? 1 : 0}|${fpsDpr}|${fpsW}|${as ? '' : meterMinPx}|${sm.dot}|${sm.solid ? 1 : 0}|${sm.ring ? 1 : 0}`;
    // An early update for one loss mustn't postpone the next regular
    // refresh if more losses follow on a busy screen.
    if (!isolatedSkip || now - lastMeterRefresh >= METER_INTERVAL_MS) lastMeterRefresh = now;
    if (!as) paintedSkips = syncSkipsSeen;
    if (!force && key === lastMeterKey) return;
    lastMeterKey = key;

    const ctx = fpsCtx;
    ctx.setTransform(fpsDpr, 0, 0, fpsDpr, 0, 0);
    ctx.clearRect(0, 0, fpsW, FPS_H);
    ctx.textBaseline = 'middle';
    const y = FPS_H * 0.5 + 0.5;
    // what stands in the line: the sync mark's dot (in a ring while the screen itself is watched), the rate, the
    // screen's Hertz, the count of skips, how many of them were the screen's own, visual pops, sharpness grade, and quality; words (0) and numbers (1)
    const mu = meterPal.muted, LEAD = 3, AFTER = sm.ring ? 12.5 : 11;      // (the ring takes a little room of its own)
    // Nothing in the line slides when a number in it changes its length (his note of Sun 6 Dec 2026, 15:54: "the top
    // line which gives the hertz and frames per second, um, I don't want it to jerk when it switches from sixty to one
    // hundred and twenty hertz, so pad it properly so that they don't slide around"). The rate and the Hertz each
    // stand in a slot three digits wide, set to its right (a fourth member: so many digits), so 60 or 120, 9.5 or 59,
    // what stands after them keeps its place. A count of one takes the room of its plural ("1 skip", "2 skips"), and
    // the word of the sharpness the room of the widest of its three (a fourth member: the words). The counts of
    // skips and of pops have slots as well, three digits each, the number at the right of its slot and its word
    // after it, so a count that grows moves nothing that stands after it until it passes 999 (his note of that day,
    // 18:29: "if the skips increases, I don't want this to affect the text after. So pre-allocate some space").
    // (meter-line.js: placeLine, countParts)
    const [skipN, skipWord] = countParts(f.skips), [popN, popWord] = countParts(f.pops), popPaint = meterPal[f.popTone || 'muted'];
    const ghostParts = f.ghost ? countParts(f.ghost) : null, ghostPaint = meterPal[f.ghostTone || 'warn'];
    /** The line's parts: with the word of the sharpness or without it, the counts in their slots or as wide as they are. */
    const partsOf = (withGrade, withSlots, compact = false) => {
      const digits = withSlots ? COUNT_DIGITS : 0;
      const rateDigits = withSlots ? 3 : 0;
      // At phone widths, and on the card over a wide picture, reserve the same gaps at zero and at 999.
      // Use hair spaces around the dots before giving up a number slot. Both go by the width alone,
      // so that nothing in the line moves when a count or a word in it changes.
      const separator = compact ? '·' : !sm.ring && !f.screens && fpsW < 380 ? '\u200a·\u200a' : ' · ';
      const list = [[f.fps, 1, meterPal[f.fpsTone], rateDigits], [' ' + f.fpsUnit, 0, mu], [separator, 0, mu], [f.hz, 1, meterPal[f.hzTone], rateDigits], [' Hz', 0, mu], [separator, 0, mu], [skipN, 1, meterPal[f.skipTone], digits], [skipWord, 1, meterPal[f.skipTone]]];
      if (f.scope && !sm.ring && (fpsW >= SCOPE_ROOM || f.scope.includes('?'))) list.push([f.scope, 0, mu]);
      if (f.screens) list.push([', ', 0, mu], [f.screens, 0, meterPal.screen]);
      if (f.late) list.push([separator, 0, mu], [f.late, 1, Number(f.late) ? meterPal.warn : mu, digits], [' late', 0, mu]);
      list.push([separator, 0, mu], [popN, 1, popPaint, digits], [popWord, 1, popPaint]);
      if (withGrade) list.push([separator, 0, mu], [f.grade, 0, meterPal[f.gradeTone || 'muted'], withSlots ? ['sharp', 'soft', 'blurry'] : 0]);
      if (ghostParts) {
        if (ghostParts[1]) list.push([separator, 0, mu], [ghostParts[0], 1, ghostPaint, digits], [ghostParts[1], 1, ghostPaint]);
        else list.push([separator, 0, mu], [f.ghost, 0, ghostPaint]);
      }
      // Keep the same room for the first comparison and for values up to 255.0.
      if (f.tcReading) list.push([separator, 0, mu], ['TC ', 0, mu], [f.tcReading, 1, f.tcReading === '…' ? mu : meterPal.ink, 5]);
      if (f.quality) list.push([separator, 0, mu], [QUALITY_MARKS[f.quality] || f.quality, 1, meterPal[f.qualityTone]]);
      return list;
    };
    const fontOf = (kind, px) => (kind ? `650 ${px}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` : `500 ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`);
    // Fit each candidate once and draw from its measured positions. On an iPad the
    // full line fits, so no second measurement of the same text is needed.
    const fit = (list, px) => placeLine(list, (text, kind) => {
      ctx.font = fontOf(kind, px);
      return ctx.measureText(text).width;
    }, (LEAD + AFTER) * px / 11);
    // (on a screen narrower than the line: when healthy (0 pops & sharp), the default "sharp" is left out; then the
    // counts give up the room kept for them and are as wide as they are; then tight dots; and only then the line is
    // set smaller, never cut off. Until Sun 6 Dec 2026 the word "quality" stood in it, and went first. A phone 360 px
    // wide has room for the whole line with its slots; it is the count of the screen's own skips, where the screen
    // itself is watched, that makes a line too long for it.)
    const room = 0.96 * fpsW;
    let showGrade = true, slots = true, px = 11;
    let segs = partsOf(true, true), line = fit(segs, px);
    if (f.grade === 'sharp' && f.pops === '0 pops' && line.width > room) {
      showGrade = false;
      segs = partsOf(false, true);
      line = fit(segs, px);
    }
    if (line.width > room) {
      slots = false;
      segs = partsOf(showGrade, false);
      line = fit(segs, px);
    }
    if (line.width > room && !sm.ring && !f.screens) {
      segs = partsOf(showGrade, false, true);
      line = fit(segs, px);
    }
    while (px > 7 && line.width > room) {
      px -= 0.5;
      line = fit(segs, px);
    }
    // Keep the live status line's script size steady while zooming in and out (his note of Sun 13 Dec 2026, 14:46):
    // once a narrow viewport shrinks px, hold that size until the meter resets or resizes rather than bouncing.
    if (!as) {
      if (px > meterMinPx) { px = meterMinPx; line = fit(segs, px); }
      else meterMinPx = px;
    }
    meterFit = { px, showGrade, slots };
    const k = px / 11, dotX = (LEAD + 3.5) * k;
    ctx.beginPath();
    if (sm.solid) { ctx.fillStyle = meterPal[sm.dot]; ctx.arc(dotX, y - 0.5, 3.3 * k, 0, 2 * Math.PI); ctx.fill(); }
    else { ctx.strokeStyle = meterPal[sm.dot]; ctx.lineWidth = 1.4 * k; ctx.arc(dotX, y - 0.5, 2.7 * k, 0, 2 * Math.PI); ctx.stroke(); } // hollow by the frame clock alone
    if (sm.ring) { ctx.beginPath(); ctx.strokeStyle = meterPal.screen; ctx.lineWidth = 1.1 * k; ctx.arc(dotX, y - 0.5, 5.7 * k, 0, 2 * Math.PI); ctx.stroke(); }
    for (let i = 0; i < segs.length; i++) {
      const g = segs[i];
      ctx.font = fontOf(g[1], px);
      ctx.fillStyle = g[2];
      ctx.fillText(g[0], line.at[i].x, y);
    }
    if (!as && skipMeter.submitted(Number(skipN), performance.now())) deps.getSkipLog()?.onSkipMeterSubmitted?.();
    // (the line stays at the top of the screen over whatever the page scrolls under it: the ground behind it is only
    // as wide as what is written, page.css; avoid style invalidation mid-motion unless width grows > 4 px)
    const tab = Math.min(fpsW, Math.ceil(line.width) + 10);
    if (fpsBtn && (fpsTabW === 0 || tab > fpsTabW + 4 || (force && fpsTabW - tab > 16))) {
      fpsTabW = tab;
      fpsBtn.style.setProperty('--fps-tab', `${tab}px`);
      if (fpsBtn.parentElement && fpsBtn.parentElement.style) fpsBtn.parentElement.style.setProperty('--fps-tab', `${tab}px`);
    }
  }

  /** What the note says of the level of detail: which, and who chose it. */
  function qualityNote() {
    let q = qualityNow;
    const governor = deps.getGovernor();
    if (governor) {
      try { q = governor.snapshot(); } catch (e) { /* (the governor is made further down: not yet) */ }
    }
    if (!q || !qualityName(q)) return '';
    const who = q.mode === 'manual' ? 'held there by the address (tier=)' : q.mode === 'locked' ? 'this device draws everything in full' : 'the page lowers the detail by itself while frames come late, and raises it again';
    return ` Quality: ${qualityName(q)} (level ${q.tier + 1} of 3; ${who}); the line says ${QUALITY_MARKS[qualityName(q)]}.`;
  }

  function syncLatencyMeta() {
    if (!fpsBtn) return;
    const st = latencyMeter.stats(), synced = syncStats();
    const tcNote = !tcReading ? '' : tcReading === '…'
      ? ' Time + Color (TC) is waiting for comparable samples at the requested time shifts.'
      : ` Time + Color (TC) discrepancy is about ${tcReading} on a 0–255 scale. It estimates the mean absolute difference in compressed dye RGB after the expected time and color shifts. Lower means closer.`;
    const syncTxt = syncTitle(synced, { ahead: framesAhead() }) + qualityNote() + tcNote + ' ' + fidelityTitle(fidelity.get());
    // (the Hertz in the line: the screen's rate by the frame clock, and how the page's pacer stands to it)
    const scr = screenHz();
    const scopeNote = pageTimingOnly(synced)
      ? (typeof screen !== 'undefined' && screen.isExtended ? 'Page timing only. Multiple displays are connected. ' : 'Page timing only. ')
      : '';
    const screenTxt = screenRateNote(scr.hz, { paceHz: scr.paceHz, every: scr.every, phone: SYNC_ANDROID });
    if (st.n === 0) {
      fpsBtn.title = `${scopeNote}Frames a second while the pattern or the surface moves, then the screen's refresh rate, then the skips. ${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`;
      fpsBtn.setAttribute('aria-label', `${scopeNote}Frames a second: nothing has moved yet. ${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`);
      return;
    }
    // ("came late", not "skips": the note has one count of skips, the sync mark's. This one is the frame clock's part of
    // it within the last frames timed, and stays 0 for a picture handed over late in a frame that came on time.)
    const detail = st.drawGaps
      ? `${st.drawGaps} draw gap${st.drawGaps === 1 ? '' : 's'} longer than two target intervals in the last ${st.n} intervals. Gaps alone cannot confirm a display skip. `
      : '';
    const msg = `${fmtFps(synced.fpsLine)} frames a second over the last ${synced.fpsFrames} frames of motion (pattern & surface): ${Math.round(synced.fpsFull)} less the pictures left out in that time. ${scopeNote}Of the last ${st.n} (${st.skips} of them came late): worst ${fmtFps(st.worstFps)} fps (${fmtMs(st.worstMs)}), 1% ${fmtFps(st.p99Fps)} fps (${fmtMs(st.p99Ms)}), 5% ${fmtFps(st.p95Fps)} fps (${fmtMs(st.p95Ms)}), median ${fmtFps(st.medianFps)} fps (${fmtMs(st.medianMs)}). ${detail}${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`;
    fpsBtn.title = msg;
    fpsBtn.setAttribute('aria-label', msg);
  }

  function recordFrame(stream, t, pace = null) {
    if (!Number.isFinite(t) || t <= 0) return; // syncMon.frame would return the previous serial
    const src = pace || deps.getMotionPacer().snapshot();
    paceOpts.hz = src.hz;
    paceOpts.div = src.div;
    const sn = syncMon.frame(stream, t, src.hz, src.div);
    if (syncMon.skips() !== syncSkipsSeen || syncMon.lostAt() !== syncLostSeen) syncChanged();      // (a skip that waited for the browser's word and got none is counted with this frame)
    const i = sn & 63;
    if (sn !== syncSerial) {            // (the first of the page's streams to draw in this animation frame)
      syncSerial = sn;
      syncSerialT = t;
      // A paced callback may arrive before this draw's end is reported.
      frameDrawOverlap = t === overlapTime ? priorDraw : undefined;
      frameDrainOverlap = t === overlapTime ? priorDrain : undefined;
      syncDrawSerial[i] = sn;
      patternDrawPerf[i] = surfaceDrawPerf[i] = NaN;
      receipts[i] = 0;
      if (syncProbe) syncProbe.mark(sn);
      if (strip) strip.mark(sn);
      loop.armFrameEnd(sn);
    }
    if (stream === 'surface') {
      if (syncDrew3 !== sn) surfaceDrawPerf[i] = performance.now();
      syncDrew3 = sn; syncDrew3T = t;
    } else {
      if (stream === 'pattern' && syncDrew2 !== sn) patternDrawPerf[i] = performance.now();
      syncDrew2 = sn;
    }
    const r = latencyMeter.frame(stream, t, paceOpts);
    if (r.dt > 0) {
      metaDirty = true;
      if (r.newWorst || t - lastMeterRefresh >= METER_INTERVAL_MS) schedulePaintLatency(r.newWorst);
    }
  }

  function noteDragCadenceFrame(t, opts = {}) {
    if (syncMon.noteDragFrame(t, opts)) {
      syncChanged();
      return true;
    }
    return false;
  }

  function endStreak(stream) {
    if (!stream || stream === 'pattern') deps.onEndPatternStreak();
    latencyMeter.breakStreak(stream);
    syncMon.rest(stream);
    const skipLog = deps.getSkipLog();
    if (skipLog) skipLog.onMotionEnd();
    if (metaDirty) {
      paintLatency(true);
      syncLatencyMeta();
      metaDirty = false;
    }
    scheduleGlErrorCheck(performance.now(), { atRest: true });
  }

  function setTopline(on, keep = true) {
    if (toplineOff !== !on) skipMeter.cancelPending();
    toplineOff = !on;
    rootEl.classList.toggle('no-topline', toplineOff);
    if (keep) {
      try {
        if (toplineOff) localStorage.setItem(TOPLINE_KEY, '0');
        else if (defaultToplineOn) localStorage.removeItem(TOPLINE_KEY);
        else localStorage.setItem(TOPLINE_KEY, '1');
      } catch { /* nothing kept */ }
    }
    if (!toplineOff) { sizeLatencyCanvas(); metaDirty = true; }
    // (the pictures stand a line higher or lower: the main one is fitted to the window anew)
    deps.fitMain();
    return !toplineOff;
  }

  function resetSyncMeters({ notifySkipLog = false, clearProbes = false, resetLatency = false, resetPerf = false, clearGpu = false } = {}) {
    if (notifySkipLog) {
      const skipLog = deps.getSkipLog();
      if (skipLog) skipLog.onSyncReset();
    }
    if (clearProbes) {
      for (const k of ['p2d', 'p3d', 'gl', 'post']) clearProbeTimer(k);
      pending2dProbeCtx = null;
      pendingSurfaceProbeCtx = null;
    }
    if (resetLatency) latencyMeter.reset();
    syncDrawSerial.fill(-1);
    syncMon.reset();
    skipMeter.reset();
    fidelity.reset();
    screenLink.reset();
    if (resetPerf) perf.reset();
    syncSkipsSeen = 0;
    syncLostSeen = -Infinity;
    lastSkipAt = performance.now(); isolatedSkip = false;
    perfSkipsSeen = 0;
    if (clearGpu) gpuCursors.clear();
    meterMinPx = 11;
    metaDirty = false;
    paintLatency(true);
    syncLatencyMeta();
  }

  if (fpsBtn) {
    rootEl.classList.toggle('no-topline', toplineOff);
    if (typeof window !== 'undefined') {
      // (D alone too, since his note of Fri 11 Dec 2026, 21:51: "Pressing D on iPad and other keyboards should
      //  enable the debug mode, which shows the skips and ghosts". Not while a field has the keyboard; with Cmd or
      //  Ctrl it was there before, and is kept: an iPad's browser takes that chord for its bookmarks.)
      const typing = (el) => !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));
      window.addEventListener('keydown', (ev) => {
        if (ev.code !== 'KeyD' && ev.key !== 'd' && ev.key !== 'D') return;
        const chord = !ev.altKey && !ev.shiftKey && (APPLE_KEYS ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey);
        const alone = !ev.altKey && !ev.metaKey && !ev.ctrlKey && !typing(document.activeElement);
        if (!chord && !alone) return;
        ev.preventDefault();                                                   // (no bookmark)
        if (!ev.repeat) setTopline(toplineOff);
      });
    }
    fpsBtn.addEventListener('click', () => resetSyncMeters({ notifySkipLog: true, resetLatency: true }));
    fpsBtn.addEventListener('pointerenter', () => { if (metaDirty) { syncLatencyMeta(); metaDirty = false; } });
    fpsBtn.addEventListener('focus', () => { if (metaDirty) { syncLatencyMeta(); metaDirty = false; } });
    const hideBtn = fpsHideBtn || (fpsBtn.parentElement && typeof fpsBtn.parentElement.querySelector === 'function' ? fpsBtn.parentElement.querySelector('#fps-hide') : null);
    if (hideBtn) {
      hideBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setTopline(false, true);
      });
    }
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', () => {
    skipMeter.cancelPending();
    syncDrawSerial.fill(-1);
    syncMon.away();
  });

  // (the line's Hertz stands on that probe until something moves: written once it is done, and once more for a slow start)
  const paintAfterProbe = () => { for (const ms of [450, 1500]) setTimeout(() => { metaDirty = true; paintLatency(true); }, ms); };

  function applyTheme(dark) {
    meterPal = dark
      ? { ink: '#ececf0', muted: '#9a9aa6', faint: '#6e6e7a', warn: '#f08a4b', bad: '#f46b6b', ok: '#5fd08a', screen: '#6aa9ff' }
      : { ink: '#1a1a1f', muted: '#62615a', faint: '#8a8a93', warn: '#c2500a', bad: '#c82333', ok: '#1f8a4c', screen: '#1d6fd8' };
    if (syncProbe) {            // (the mark that asks when a frame was shown is drawn one step from the page's own colour)
      let bg = null;
      try { for (const el of [document.body, rootEl]) { const c = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(getComputedStyle(el).backgroundColor || ''); if (c && c[4] !== '0') { bg = c; break; } } } catch { bg = null; }
      if (bg) syncProbe.tint(Number(bg[1]), Number(bg[2]), Number(bg[3])); else syncProbe.tint(dark ? 16 : 250, dark ? 16 : 250, dark ? 18 : 248);
    }
    paintLatency(true);
  }

  function noteFrameLag(lag, t) {
    syncLag = lag;
    syncLagT = t;
  }

  function fillEndSkipInfo(endInfo) {
    const curSkips = syncMon.skips();
    if (curSkips !== perfSkipsSeen) {
      perfSkipsSeen = curSkips;
      const lastEv = syncMon.lastEvent();
      endInfo.skip = true;
      endInfo.lateKind = lastEv ? lastEv.kinds.join('+') : 'late';
      endInfo.cause = lastEv ? lastEv.cause : '';
    } else {
      endInfo.skip = false;
      endInfo.lateKind = '';
      endInfo.cause = '';
    }
  }

  function resetReproMetrics() {
    resetSyncMeters({ clearProbes: true, resetLatency: true, resetPerf: true, clearGpu: true });
  }

  function latencyApi() {
    return {
      get: () => latencyMeter.stats(),
      reset: () => { latencyMeter.reset(); metaDirty = false; paintLatency(true); syncLatencyMeta(); },
    };
  }

  function syncApi() {
    return {
      get: () => {
        const st = syncStats();
        return {
          ...st,
          ahead: framesAhead(),
          probe: syncProbeOn,
          byShown: syncByShown(),
          canSee: !!syncProbe,
          screenHz: screenHz().hz,
          paceHz: screenHz().paceHz,
          mark: { ...syncMark(st, performance.now()), face: meterFace().text, hz: meterFace().hz },
        };
      },
      reset: () => resetSyncMeters({ notifySkipLog: true, clearGpu: true }),
      /* (for a check: the line painted once as it would stand with these parts in it, for instance { skips: '16 skips',
         screens: "1 the screen's", sm: { ring: true } }, a count of the screen's own skips being what makes it longest;
         says how it was set. The next paint of the line as it is takes it away.) */
      paintAs: (as = {}) => { paintLatency(true, performance.now(), as); return { px: meterFit.px, showGrade: meterFit.showGrade, slots: meterFit.slots }; },
      skips: () => syncMon.skips(),
      /* (the screen's Hertz as the line has it, and the rate the pacer of the last frame went by; cheap: for a tool that asks ten times a second) */
      hz: () => ({ clock: syncMon.clockHz(), pace: syncSerial >= 0 ? paceOpts.hz : 0 }),
      /* (the frames after number `since`, each [number, frame time, due after the one before, the browser's time for it, handed over after]: for tools/sync-android.mjs) */
      frames: (since = -1) => syncMon.trace(since),
      set: (cfg = {}) => {
        let changed = false;
        if (cfg.ahead !== undefined) { setFramesAhead(!!cfg.ahead); changed = true; }
        if (cfg.probe !== undefined) { syncProbeOn = !!cfg.probe; if (syncProbe) syncProbe.set(syncProbeOn); changed = true; }
        /* (trust: the browser's times are the count, as in Chrome on Android) */
        if (cfg.trust !== undefined) { syncTrust = !!cfg.trust; changed = true; }
        if (changed) { syncDrawSerial.fill(-1); syncMon.setTrust(syncByShown()); syncMon.reset(); skipMeter.reset(); syncSkipsSeen = 0; syncLostSeen = -Infinity; perfSkipsSeen = 0; paintLatency(true); syncLatencyMeta(); }
        /* (screen: true or false, or a helper's own port or address on this computer, which is not kept) */
        if (cfg.screen !== undefined) setScreenWatch(!!cfg.screen, { url: typeof cfg.screen === 'string' || typeof cfg.screen === 'number' ? cfg.screen : null, keep: cfg.keep !== false });
        return { ahead: framesAhead(), probe: syncProbeOn, byShown: syncByShown(), canSee: !!syncProbe, screen: screenLink.stats().asked };
      },
    };
  }

  function fidelityApi() {
    return {
      get: () => fidelity.get(),
      mark: (now = performance.now()) => fidelityMark(fidelity.get(), now),
      reset: () => { fidelity.reset(); metaDirty = true; paintLatency(true); syncLatencyMeta(); },
      suppress: (ms = 350, opts) => fidelity.suppress(ms, opts),
      injectPop: (d = {}) => { fidelity.injectPop(d); metaDirty = true; paintLatency(true); syncLatencyMeta(); return fidelity.get(); },
      noteTransition: (k, d = {}) => fidelity.noteTransition(k, d),
      sampleCanvasPixels: (rgba, w, h, opts = {}) => fidelity.sampleCanvasPixels(rgba, w, h, opts),
    };
  }

  return {
    latencyMeter,
    syncMon,
    fidelity,
    looker,
    inTurn,
    screenLink,
    markViewSwitch,
    checkViewSwitch,
    runNonFluidProbe,
    maybeScheduleNonFluidProbe,
    maybeScheduleSurfaceProbe,
    clearSurfaceProbe,
    triggerImmediateProbe,
    scheduleGlErrorCheck,
    noteGpuMetrics,
    clearFidelityReadbackTimer,
    ensureFidelityGlAttached,
    runFidelityReadback,
    scheduleFidelityReadback,
    schedulePaintLatency,
    sizeLatencyCanvas,
    screenHz,
    setTcDiscrepancy,
    meterFace,
    getSkipMeter: () => skipMeter.snapshot(syncMon.skips(), performance.now()),
    resetSkipMeterWindow: skipMeter.resetWindow,
    paintLatency,
    qualityNote,
    syncLatencyMeta,
    recordFrame,
    /** When a picture was last drawn, by either pane or by one of them. */
    lastFrameAt: (stream) => (stream === 'surface' ? syncDrew3T : syncSerialT),
    noteDragCadenceFrame,
    endStreak,
    setTopline,
    syncStats,
    setScreenWatch,
    initScreenWatch,
    paintAfterProbe,
    applyTheme,
    noteFrameLag,
    fillEndSkipInfo,
    resetReproMetrics,
    latencyApi,
    syncApi,
    fidelityApi,
    qualityName,
    getQualityNow: () => qualityNow,
    setQualityNow: (q) => { qualityNow = q; },
    markMetaDirty: () => { metaDirty = true; },
    requestNonFluidProbe: () => { wantNonFluidProbe = true; },
    getMeterFit: () => ({ px: meterFit.px, showGrade: meterFit.showGrade, slots: meterFit.slots }),
    isToplineOff: () => toplineOff,
  };
}
