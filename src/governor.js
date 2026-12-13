// governor.js — adaptive reduced-quality tier governor for low-tier mobile GPUs and sustained GPU drops.
// Zero per-frame allocations in `sample()` (500 ms throttled sampling, preallocated 6-bucket ring).

import { defineFlag, flag, onFlagsChange } from './flags.js';
import { setKnob, setKnobs, knobDefs } from './knobs.js';

defineFlag('perf.governor', true, {
  desc: 'Adaptive reduced-quality tier governor for low-tier mobile GPUs and sustained GPU drops',
});

const APPLE_M_RE = /Apple M\d/i;
const APPLE_GPU_RE = /^Apple GPU$/i;
const DESKTOP_IGPU_RE = /Intel.*(?:UHD|HD|Iris)|Mesa Intel|SwiftShader|llvmpipe/i;
const MOBILE_LOW_RE = /Mali-G78\b|Mali-G7[0-7]\b|Mali-G6\d\b|Mali-G5\d\b|Adreno.* [56]\d\d\b|PowerVR Rogue/i;
const POWERVR_D_RE = /PowerVR D-Series/i;

export const GOVERNOR_CONSTANTS = Object.freeze({
  SAMPLE_INTERVAL_MS: 500,
  WINDOW_BUCKETS: 6,
  GRACE_MS: 1000,
  TRANSITION_SUPPRESS_MS: 1500,
  STALE_GAP_MS: 3000,
  MIN_WINDOW_FRAMES: 60,
  MIN_WINDOW_GPU_SKIPS: 4,
  WARMUP_MIN_FRAMES: 20,
  WARMUP_MIN_GPU_SKIPS: 3,
  STEP_DOWN_SHOWN_RATE: 0.06,
  STEP_DOWN_HANDOVER_RATE: 0.15,
  STEP_DOWN_IGPU_RATE: 0.06,
  STEP_DOWN_CLOCK_RATE: 0.06,
  EXTREME_GPU_SKIP_RATE: 0.18,
  STEP_UP_MAX_RATE: 0.008,
  STEP_UP_CALM_FRAMES: 900,
  COOLDOWN_DROP1_MS: 20000,
  COOLDOWN_DROP2_MS: 60000,
  LATCH_DROPS: 2,
  REST_RECOVER_MS: 4000,
  THRASH_GUARD_WINDOW_MS: 6500,
});

const defaultNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

function readLocationPart(part) {
  try {
    if (typeof location !== 'undefined' && location && typeof location[part] === 'string') return location[part];
  } catch { /* plain Node or restricted context */ }
  return '';
}

function readMaxTexSize(gl) {
  if (gl && typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined) {
    try { return Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; } catch { /* ignore */ }
  }
  return 0;
}

/** Detect coarse/phone/high-res-tablet device characteristics matching fluid-gl.js. Safe in plain Node. */
export function detectGovernorDevice(win, gl) {
  const w = win !== undefined ? win : (typeof window !== 'undefined' ? window : undefined);
  const nav = w?.navigator || (typeof navigator !== 'undefined' ? navigator : null);
  const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
  const maxTouchPoints = Number.isFinite(nav?.maxTouchPoints) ? Number(nav.maxTouchPoints) : 0;
  const ipadOs = /\biPad\b/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const coarse = !!(w && typeof w.matchMedia === 'function' && w.matchMedia('(pointer: coarse)').matches);
  const minScreen = typeof screen !== 'undefined' ? Math.min(screen.width || 9999, screen.height || 9999) : 9999;
  const minViewport = w ? Math.min(w.innerWidth || 9999, w.innerHeight || 9999) : 9999;
  const isPhone = minScreen <= 500 || (coarse && !ipadOs && minViewport <= 500);
  const isTouch = coarse || isPhone || ipadOs;
  const dpr = (w && Number(w.devicePixelRatio)) || 1;
  const maxTextureSize = readMaxTexSize(gl);
  const highResTablet = !isPhone && isTouch && (ipadOs || (minScreen >= 820 && dpr >= 2) || maxTextureSize >= 16384);
  return { isPhone, isTouch, maxTextureSize, highResTablet };
}

/** Parse `?tier=auto|0|1|2` from `search` and `hash` (hash overrides search, matching flags.js/knobs.js). */
export function parseTierConfig(search = readLocationPart('search'), hash = readLocationPart('hash')) {
  const out = { mode: 'auto', tier: null, explicit: false };
  const applyRaw = (raw) => {
    if (raw == null) return;
    const s = String(raw).trim().toLowerCase();
    if (s === 'auto') {
      out.mode = 'auto'; out.tier = null; out.explicit = true;
    } else if (s === '0' || s === '1' || s === '2') {
      out.mode = 'manual'; out.tier = Number(s); out.explicit = true;
    }
  };
  for (const [raw, prefix] of [[search, /^\?/], [hash, /^#/]]) {
    const str = String(raw || '').replace(prefix, '');
    if (str) for (const v of new URLSearchParams(str).getAll('tier')) applyRaw(v);
  }
  return out;
}

/** Read `UNMASKED_RENDERER_WEBGL` (falling back to `RENDERER`) from an existing WebGL context without creating one. */
export function readGlRenderer(gl) {
  if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return '';
  try {
    const ext = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    const queries = [
      ext && ext.UNMASKED_RENDERER_WEBGL !== undefined ? ext.UNMASKED_RENDERER_WEBGL : null,
      gl.RENDERER !== undefined ? gl.RENDERER : null,
    ];
    if (typeof gl.getParameter === 'function') {
      for (const q of queries) {
        if (q === null) continue;
        const r = gl.getParameter(q);
        if (typeof r === 'string' && r.trim()) return r.trim();
      }
    }
  } catch { /* restricted or lost context */ }
  return '';
}

const gpuProfile = (gpuClass, startTier, floorTier, maxTier, extremeMaxTier, nonFluidMaxTier, lockDrsTier0, locked) =>
  ({ gpuClass, startTier, floorTier, maxTier, extremeMaxTier, nonFluidMaxTier, lockDrsTier0, locked });

/** Pure GPU classification: desktop_high | desktop_igpu | mobile_low | tablet_high | mobile_mid. */
export function classifyGpu(renderer = '', device = {}) {
  const r = typeof renderer === 'string' ? renderer.trim() : '';
  const isPhone = !!device?.isPhone;
  const isTouch = !!(device?.isTouch || device?.isPhone);
  const maxTextureSize = Number(device?.maxTextureSize) || 0;
  const highResTablet = !!(device?.highResTablet || maxTextureSize >= 16384);

  if (APPLE_M_RE.test(r)) return gpuProfile('desktop_high', 0, 0, 0, 0, 0, true, true);
  if (!isPhone && DESKTOP_IGPU_RE.test(r)) return gpuProfile('desktop_igpu', 1, 1, 2, 2, 2, false, false);
  if (!isTouch) return gpuProfile('desktop_high', 0, 0, 0, 0, 0, true, true);
  if (MOBILE_LOW_RE.test(r)) return gpuProfile('mobile_low', 2, 2, 2, 2, 2, false, true);
  if (POWERVR_D_RE.test(r)) return gpuProfile('mobile_mid', 1, 1, 2, 2, 1, false, false);
  if (!isPhone && APPLE_GPU_RE.test(r) && highResTablet) return gpuProfile('tablet_high', 0, 0, 1, 2, 1, true, false);
  const cap = isPhone ? 2 : 1;
  return gpuProfile('mobile_mid', 0, 0, cap, 2, cap, false, false);
}

/** Return the hardware-validated knob preset for Tier 0 (`full`), Tier 1 (`balanced`), or Tier 2 (`smooth`). */
export function tierPreset(tier, { baseIters = 14, isPhone = false } = {}) {
  const iters0 = Number.isFinite(baseIters) && baseIters > 0 ? baseIters : (isPhone ? 10 : 14);
  if (tier === 2 || tier === 1) {
    const t2 = tier === 2;
    return {
      'fluid.pressureIters': t2 ? 5 : 6,
      'fluid.dyeAdvect': 'semilag',
      'fluid.shutterTaps': 4,
      'fluid.stepRate': 1,
      'fluid.drsScale': 1,
      'fluid.displayFilter': t2 ? 'bilinear' : 'catmull',
      'fluid.cuspCadence': t2 ? 'zoom' : 'half',
      // (fewer taps, in two passes as at tier 0: 8 and 9 of them lay 72 moments at equal distances over the step, 6
      // and 7 lay 42. One pass laid 8 or 6: that many copies of the picture, in the middle of the scroll that the
      // quality dropped in. His note of Fri 11 Dec 2026, 17:57: "When the quality setting drops, and the meter flags
      // ghosting, well, this should be fixed")
      'chain.blurPasses': 2,
      'chain.blurTaps': t2 ? 6 : 8,
      'gl3.meshLod': 'coarse',
    };
  }
  return {
    'fluid.pressureIters': iters0,
    'fluid.dyeAdvect': 'maccormack',
    'fluid.shutterTaps': 8,
    'fluid.stepRate': 1,
    'fluid.drsScale': 1,
    'fluid.displayFilter': 'catmull',
    'fluid.cuspCadence': 'auto',
    'chain.blurPasses': 2,
    'chain.blurTaps': 12,
    'gl3.meshLod': 'full',
  };
}

const INITIAL_AUTO_REASONS = {
  desktop_high: 'gpu-desktop-high',
  desktop_igpu: 'gpu-desktop-igpu',
  mobile_low: 'gpu-mobile-low',
};

function parseLiveTierArg(next) {
  if (next === 0 || next === 1 || next === 2) return { ok: true, mode: 'manual', tier: next };
  if (typeof next === 'string') {
    const s = next.trim().toLowerCase();
    if (s === 'auto') return { ok: true, mode: 'auto', tier: null };
    if (s === '0' || s === '1' || s === '2') return { ok: true, mode: 'manual', tier: Number(s) };
  }
  return { ok: false };
}

/** Create the adaptive reduced-quality tier governor instance. */
export function createGovernor(opts = {}) {
  const C = GOVERNOR_CONSTANTS;
  const nowFn = typeof opts.now === 'function' ? opts.now : defaultNow;
  const getGl = typeof opts.getGl === 'function' ? opts.getGl : null;
  const onTierChange = typeof opts.onTierChange === 'function' ? opts.onTierChange : null;
  const knobsApi = {
    setKnob: typeof opts.knobs?.setKnob === 'function' ? opts.knobs.setKnob : setKnob,
    setKnobs: typeof opts.knobs?.setKnobs === 'function' ? opts.knobs.setKnobs : setKnobs,
    knobDefs: typeof opts.knobs?.knobDefs === 'function' ? opts.knobs.knobDefs : knobDefs,
  };

  const detected = (opts.isPhone === undefined || opts.isTouch === undefined)
    ? detectGovernorDevice()
    : { isPhone: !!opts.isPhone, isTouch: !!opts.isTouch, maxTextureSize: 0, highResTablet: false };
  const isPhone = opts.isPhone !== undefined ? !!opts.isPhone : detected.isPhone;
  const isTouch = opts.isTouch !== undefined ? (!!opts.isTouch || isPhone) : (detected.isTouch || isPhone);
  let maxTextureSize = Number.isFinite(opts.maxTextureSize) ? Number(opts.maxTextureSize) : (detected.maxTextureSize || 0);
  let highResTablet = opts.highResTablet !== undefined ? !!opts.highResTablet : !!detected.highResTablet;
  let touchActive = false;
  const effectiveIsTouch = () => isTouch || touchActive;
  const deviceCtx = () => ({ isPhone, isTouch: effectiveIsTouch(), maxTextureSize, highResTablet });

  const resolveBaseIters = () => {
    if (Number.isFinite(opts.baseIters) && opts.baseIters > 0) return opts.baseIters;
    try {
      const def = knobsApi.knobDefs()?.['fluid.pressureIters']?.def;
      if (Number.isFinite(def)) return def;
    } catch { /* fallback */ }
    return isPhone ? 10 : 14;
  };

  let renderer = typeof opts.renderer === 'string' ? opts.renderer.trim() : '';
  let glProbed = typeof opts.renderer === 'string' || !getGl;
  const probeGlContext = () => {
    const gl = getGl();
    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return false;
    renderer = readGlRenderer(gl);
    if (!maxTextureSize) maxTextureSize = readMaxTexSize(gl);
    glProbed = true;
    return true;
  };
  if (!glProbed) probeGlContext();

  let gpuInfo = classifyGpu(renderer, deviceCtx());
  const urlCfg = parseTierConfig(
    opts.search !== undefined ? opts.search : readLocationPart('search'),
    opts.hash !== undefined ? opts.hash : readLocationPart('hash'),
  );

  let tier = 0, mode = 'auto', reason = 'init', transitions = 0, dropCount = 0;
  let latched = false, cooldownUntil = 0, recentGpuSkipPct = 0;

  // Preallocated 6-bucket sliding window (zero per-frame allocations)
  const CAP = C.WINDOW_BUCKETS;
  const bFrames = new Int32Array(CAP);
  const bDenom = new Int32Array(CAP);
  const bSkips = new Int32Array(CAP);
  const bGpuSkips = new Int32Array(CAP);
  const bClockSkips = new Int32Array(CAP);
  let ringHead = 0, ringCount = 0, calmFrames = 0;

  let baselineSynced = true;
  let prevFrames = 0, prevShown = 0, prevSkips = 0, prevInTimeSkips = 0, prevGpuShownSkips = 0, prevClockSkips = 0;
  let prevBy = '', lastSampleAt = -Infinity, graceUntil = -Infinity, suppressUntil = -Infinity;

  const hardWorkloads = new Map();
  let curWorkloadKey = '';
  let lastMotionAt = -Infinity, lastCalmRecoveryAt = -Infinity, suppressLearnedUntil = -Infinity;
  let motionFlipWindowStart = -Infinity, motionFlipCount = 0;
  const recentAutoTransitions = [];
  let anticipatedDuringMotion = false, motionOnlyDrop = false;

  function pruneAutoTransitions(ts) {
    const cutoff = ts - C.THRASH_GUARD_WINDOW_MS;
    while (recentAutoTransitions.length > 0 && recentAutoTransitions[0] < cutoff) {
      recentAutoTransitions.shift();
    }
    return recentAutoTransitions.length;
  }

  function noteAutoTransition(ts) {
    if (!Number.isFinite(ts)) return;
    pruneAutoTransitions(ts);
    recentAutoTransitions.push(ts);
  }

  function clearRing() {
    ringHead = 0; ringCount = 0;
    bFrames.fill(0); bDenom.fill(0); bSkips.fill(0); bGpuSkips.fill(0); bClockSkips.fill(0);
  }

  function resetRingState({ resetPct = false, unsync = false } = {}) {
    clearRing();
    calmFrames = 0;
    if (resetPct) recentGpuSkipPct = 0;
    if (unsync) { baselineSynced = false; lastSampleAt = -Infinity; }
  }

  function saveBaseline(frames, shown, skips, inTime, gpuShown, clockSkips, by, ts) {
    prevFrames = frames; prevShown = shown; prevSkips = skips;
    prevInTimeSkips = inTime; prevGpuShownSkips = gpuShown; prevClockSkips = clockSkips;
    prevBy = by; lastSampleAt = ts;
  }

  function recordWorkloadTier() {
    if (!curWorkloadKey) return;
    const prevLearned = hardWorkloads.get(curWorkloadKey) || 0;
    const nextLearned = Math.min(tier, Math.min(1, gpuInfo.maxTier));
    if (nextLearned > prevLearned) hardWorkloads.set(curWorkloadKey, nextLearned);
  }

  function bumpMotionFlip(ts, countOnExpire) {
    if (motionFlipWindowStart <= -Infinity || ts - motionFlipWindowStart > 30000) {
      motionFlipWindowStart = ts;
      motionFlipCount = countOnExpire;
    } else {
      motionFlipCount += 1;
    }
  }

  function applyKnobsForTier(targetTier) {
    const preset = tierPreset(targetTier, { baseIters: resolveBaseIters(), isPhone });
    let defs = null;
    try { defs = knobsApi.knobDefs(); } catch { defs = null; }
    const patch = {};
    for (const [name, val] of Object.entries(preset)) {
      if (name === 'fluid.cuspCadence' && defs && !Object.prototype.hasOwnProperty.call(defs, name)) continue;
      patch[name] = val;
    }
    try {
      knobsApi.setKnobs(patch);
    } catch {
      for (const [name, val] of Object.entries(patch)) {
        try { knobsApi.setKnob(name, val); } catch { /* ignore unknown knob */ }
      }
    }
  }

  function resolveAutoState(autoReason = null) {
    if (flag('perf.governor') !== true) return { tier: 0, mode: 'locked', reason: 'flag-disabled' };
    return {
      tier: gpuInfo.startTier,
      mode: gpuInfo.locked ? 'locked' : 'auto',
      reason: autoReason || INITIAL_AUTO_REASONS[gpuInfo.gpuClass] || 'init',
    };
  }

  if (urlCfg.mode === 'manual' && urlCfg.tier !== null) {
    tier = urlCfg.tier; mode = 'manual'; reason = 'url-tier';
    applyKnobsForTier(tier);
  } else {
    ({ tier, mode, reason } = resolveAutoState());
    if (tier !== 0 || urlCfg.explicit) applyKnobsForTier(tier);
  }

  function maybeProbeGl() {
    if (glProbed || !getGl || !probeGlContext()) return false;
    const nextInfo = classifyGpu(renderer, deviceCtx());
    const changedClass = nextInfo.gpuClass !== gpuInfo.gpuClass || nextInfo.maxTier !== gpuInfo.maxTier;
    gpuInfo = nextInfo;
    if (changedClass && mode !== 'manual' && transitions === 0) {
      const prevTier = tier;
      ({ tier, mode, reason } = resolveAutoState());
      if (tier !== prevTier) {
        applyKnobsForTier(tier);
        onTierChange?.(snapshot());
      }
    }
    return true;
  }

  function snapshot() {
    maybeProbeGl();
    const learnedMotionTier = curWorkloadKey && hardWorkloads.has(curWorkloadKey) ? hardWorkloads.get(curWorkloadKey) : 0;
    return {
      tier, mode, gpuClass: gpuInfo.gpuClass, renderer, reason,
      floorTier: gpuInfo.floorTier, maxTier: gpuInfo.maxTier, recentGpuSkipPct,
      transitions, latched, learnedMotionTier, motionAnticipated: anticipatedDuringMotion,
      touchActive, isTouch: effectiveIsTouch(),
    };
  }

  function setTier(next) {
    maybeProbeGl();
    const parsed = parseLiveTierArg(next);
    if (!parsed.ok) return snapshot();

    const prevTier = tier;
    resetRingState({ resetPct: true });
    motionOnlyDrop = false;

    if (parsed.mode === 'manual') {
      mode = 'manual'; tier = parsed.tier; reason = 'manual';
    } else {
      dropCount = 0; latched = false; cooldownUntil = 0; suppressUntil = -Infinity;
      hardWorkloads.clear(); lastCalmRecoveryAt = -Infinity; suppressLearnedUntil = -Infinity;
      motionFlipWindowStart = -Infinity; motionFlipCount = 0; anticipatedDuringMotion = false;
      recentAutoTransitions.length = 0;
      const autoReason = (gpuInfo.gpuClass === 'mobile_mid' || gpuInfo.gpuClass === 'desktop_igpu') ? 'auto-reset' : null;
      ({ tier, mode, reason } = resolveAutoState(autoReason));
    }
    applyKnobsForTier(tier);
    if (tier !== prevTier) {
      transitions++;
      onTierChange?.(snapshot());
    }
    return snapshot();
  }

  function resetWindow(t = nowFn()) {
    const ts = Number.isFinite(t) ? t : nowFn();
    resetRingState({ resetPct: true, unsync: true });
    graceUntil = Math.max(graceUntil, ts + C.GRACE_MS);
  }

  /** Suppress motion/skip downgrades for `ms` (default 1500 ms) across zoom/orbifold/chart transitions. */
  function suppressMotionAdaptation(ms = C.TRANSITION_SUPPRESS_MS, t = nowFn()) {
    const ts = Number.isFinite(t) ? t : nowFn();
    const dur = Number.isFinite(ms) && ms > 0 ? ms : 0;
    suppressUntil = Math.max(suppressUntil, ts + dur);
    resetRingState({ resetPct: true, unsync: true });
  }

  function sample(t, syncMon, { isFluid = true } = {}) {
    if (!glProbed) maybeProbeGl();
    if (mode === 'manual' || mode === 'locked' || flag('perf.governor') !== true || !syncMon) return false;

    const ts = Number.isFinite(t) ? t : nowFn();
    if (ts < graceUntil || ts < suppressUntil) return false;
    if (baselineSynced && lastSampleAt > -Infinity && ts - lastSampleAt < C.SAMPLE_INTERVAL_MS) return false;

    const st = typeof syncMon.stats === 'function' ? syncMon.stats() : syncMon;
    if (!st) return false;

    const curFrames = st.frames | 0;
    const curShown = st.shown | 0;
    const curSkips = st.skips | 0;
    const curInTime = st.inTimeSkips | 0;
    const curGpuShown = Number.isFinite(st.gpuShownSkips) ? (st.gpuShownSkips | 0) : curInTime;
    const curClockSkips = Number.isFinite(st.clockSkips)
      ? (st.clockSkips | 0)
      : (st.causes && Number.isFinite(st.causes.clock) ? (st.causes.clock | 0) : 0);
    const curBy = typeof st.by === 'string' ? st.by : '';

    if (!baselineSynced) {
      saveBaseline(curFrames, curShown, curSkips, curInTime, curGpuShown, curClockSkips, curBy, ts);
      baselineSynced = true;
      return false;
    }

    // Handle syncMon.reset() cleanly without negative deltas.
    if (curFrames < prevFrames || curSkips < prevSkips || curShown < prevShown || curClockSkips < prevClockSkips) {
      saveBaseline(curFrames, curShown, curSkips, curInTime, curGpuShown, curClockSkips, curBy, ts);
      resetRingState();
      return false;
    }

    if ((prevBy && curBy && curBy !== prevBy) || (lastSampleAt > -Infinity && ts - lastSampleAt > C.STALE_GAP_MS)) {
      clearRing();
    }

    const dFrames = curFrames - prevFrames;
    const dShown = curShown - prevShown;
    const dSkips = curSkips - prevSkips;
    // vsync.js can decrement gpuShownSkips by 1 when a late/heavy witness merges into an existing skip.
    const dGpuShownSkips = curGpuShown > prevGpuShownSkips ? curGpuShown - prevGpuShownSkips : 0;
    const dClockSkips = curClockSkips > prevClockSkips ? curClockSkips - prevClockSkips : 0;

    saveBaseline(curFrames, curShown, curSkips, curInTime, curGpuShown, curClockSkips, curBy, ts);
    if (dFrames <= 0 && dShown <= 0) return false;

    const byShown = curBy === 'shown';
    const byHandover = curBy === 'handover';
    const touchNow = effectiveIsTouch();
    const isDesktopIgpu = gpuInfo.gpuClass === 'desktop_igpu';
    const allowClock = !byShown && (touchNow || isDesktopIgpu);
    const bucketDenom = byShown ? Math.max(dShown, dFrames) : dFrames;
    const bucketClockSkips = allowClock ? dClockSkips : 0;
    const bucketGpuSkips = byShown
      ? dGpuShownSkips
      : ((touchNow || isDesktopIgpu) ? (byHandover ? Math.max(dSkips, dClockSkips) : dClockSkips) : 0);

    bFrames[ringHead] = dFrames;
    bDenom[ringHead] = bucketDenom;
    bSkips[ringHead] = dSkips;
    bGpuSkips[ringHead] = bucketGpuSkips;
    bClockSkips[ringHead] = bucketClockSkips;
    ringHead = (ringHead + 1) % CAP;
    if (ringCount < CAP) ringCount++;

    let winFrames = 0, winDenom = 0, winGpuSkips = 0, winClockSkips = 0;
    for (let i = 0; i < ringCount; i++) {
      winFrames += bFrames[i];
      winDenom += bDenom[i];
      winGpuSkips += bGpuSkips[i];
      winClockSkips += bClockSkips[i];
    }

    const canTrigger = byShown || ((touchNow || isDesktopIgpu) && (byHandover || winClockSkips > 0));
    const gpuSkipRate = canTrigger && winDenom > 0 ? winGpuSkips / winDenom : 0;
    const clockSkipRate = allowClock && winDenom > 0 ? winClockSkips / winDenom : 0;
    recentGpuSkipPct = Math.round(Math.max(gpuSkipRate, clockSkipRate) * 10000) / 100;

    const stepDownThresh = byShown ? C.STEP_DOWN_SHOWN_RATE : (isDesktopIgpu ? C.STEP_DOWN_IGPU_RATE : C.STEP_DOWN_HANDOVER_RATE);
    const baseMaxTier = gpuSkipRate >= C.EXTREME_GPU_SKIP_RATE ? gpuInfo.extremeMaxTier : gpuInfo.maxTier;
    const effMaxTier = !isFluid && Number.isFinite(gpuInfo.nonFluidMaxTier) ? Math.min(baseMaxTier, gpuInfo.nonFluidMaxTier) : baseMaxTier;
    const minWindowSkips = winFrames < C.MIN_WINDOW_FRAMES ? C.WARMUP_MIN_GPU_SKIPS : C.MIN_WINDOW_GPU_SKIPS;
    const gpuTriggered = winGpuSkips >= minWindowSkips && gpuSkipRate >= stepDownThresh;
    const clockTriggered = allowClock && winClockSkips >= minWindowSkips && clockSkipRate >= C.STEP_DOWN_CLOCK_RATE;

    // Fast Step-Down (includes early warmup tripwire at 20-59 frames / >= 3 skips)
    if (canTrigger && tier < effMaxTier && winFrames >= C.WARMUP_MIN_FRAMES && (gpuTriggered || clockTriggered)) {
      const nextTier = tier + 1;
      const extreme = nextTier > gpuInfo.maxTier;
      tier = nextTier;
      motionOnlyDrop = false;
      transitions++;
      dropCount = extreme ? Math.max(dropCount + 1, C.LATCH_DROPS) : (dropCount + 1);
      cooldownUntil = ts + (dropCount >= C.LATCH_DROPS ? C.COOLDOWN_DROP2_MS : C.COOLDOWN_DROP1_MS);
      if (dropCount >= C.LATCH_DROPS) latched = true;
      reason = extreme ? 'gpu-skips-extreme' : (byShown ? 'gpu-skips' : (clockTriggered && !gpuTriggered ? 'clock-skips' : 'handover-skips'));
      recordWorkloadTier();
      noteAutoTransition(ts);
      resetRingState();
      applyKnobsForTier(tier);
      onTierChange?.(snapshot());
      return true;
    }

    // Track continuous calm motion for Slow Step-Up
    if (tier > gpuInfo.floorTier) {
      calmFrames = gpuSkipRate < C.STEP_UP_MAX_RATE ? calmFrames + dFrames : 0;
      if (!latched && ts >= cooldownUntil && calmFrames >= C.STEP_UP_CALM_FRAMES && gpuSkipRate < C.STEP_UP_MAX_RATE && pruneAutoTransitions(ts) < 2) {
        tier -= 1;
        transitions++;
        reason = 'calm-recovery';
        lastCalmRecoveryAt = ts;
        suppressLearnedUntil = Math.max(suppressLearnedUntil, ts + 8000);
        if (tier <= gpuInfo.floorTier && curWorkloadKey) hardWorkloads.delete(curWorkloadKey);
        noteAutoTransition(ts);
        resetRingState();
        applyKnobsForTier(tier);
        onTierChange?.(snapshot());
        return true;
      }
    } else {
      calmFrames = 0;
    }
    return false;
  }

  const unsubFlags = onFlagsChange((changed) => {
    if (!changed || !Object.prototype.hasOwnProperty.call(changed, 'perf.governor') || mode === 'manual') return;
    const prevTier = tier;
    resetRingState({ resetPct: true });
    motionOnlyDrop = false;
    ({ tier, mode, reason } = resolveAutoState());
    applyKnobsForTier(tier);
    if (tier !== prevTier) {
      transitions++;
      onTierChange?.(snapshot());
    }
  });

  /** Inform the governor of active motion; proactively engages learned/predicted tier on mobile_mid/desktop_igpu. */
  function noteMotion(t = nowFn(), ctx = {}) {
    if (!glProbed) maybeProbeGl();
    const ts = Number.isFinite(t) ? t : nowFn();
    lastMotionAt = ts;
    if (typeof ctx?.workloadKey === 'string' && ctx.workloadKey !== curWorkloadKey) {
      curWorkloadKey = ctx.workloadKey;
      motionFlipWindowStart = ts;
      motionFlipCount = 0;
      suppressLearnedUntil = -Infinity;
    }
    if (mode === 'manual' || mode === 'locked' || flag('perf.governor') !== true || ts < suppressUntil) return false;

    const hardHint = !!ctx?.hardMotion;
    const isSteadyPlay = !!ctx?.playing;
    if (ts < suppressLearnedUntil && !hardHint) return false;
    if (isSteadyPlay && lastCalmRecoveryAt > -Infinity && ts - lastCalmRecoveryAt < 10000 && !hardHint) return false;
    if (motionFlipWindowStart <= -Infinity || ts - motionFlipWindowStart > 30000) {
      motionFlipWindowStart = ts;
      motionFlipCount = 0;
    }
    if (isSteadyPlay && motionFlipCount >= 6) return false;

    const maxTierNow = (ctx?.isFluid === false && Number.isFinite(gpuInfo.nonFluidMaxTier))
      ? Math.min(gpuInfo.maxTier, gpuInfo.nonFluidMaxTier) : gpuInfo.maxTier;
    const learned = curWorkloadKey && hardWorkloads.has(curWorkloadKey) ? hardWorkloads.get(curWorkloadKey) : 0;
    const predicted = (hardHint && (isPhone || effectiveIsTouch() || gpuInfo.gpuClass === 'desktop_igpu'))
      ? Math.min(maxTierNow, Math.max(1, ctx.hardTier || 1)) : 0;
    const wantTier = Math.min(maxTierNow, Math.max(learned, predicted));
    if (wantTier > tier) {
      if (tier === gpuInfo.floorTier && dropCount === 0) motionOnlyDrop = true;
      tier = wantTier;
      anticipatedDuringMotion = true;
      transitions++;
      motionFlipCount++;
      noteAutoTransition(ts);
      reason = learned >= predicted && learned > 0 ? 'motion-learned' : 'motion-anticipate';
      resetRingState();
      applyKnobsForTier(tier);
      onTierChange?.(snapshot());
      return true;
    }
    return false;
  }

  /** Restore `floorTier` after `REST_RECOVER_MS` (4000 ms, or 12000 ms after repeated flips) of rest. */
  function noteRest(t = nowFn(), { force = false } = {}) {
    if (!glProbed) maybeProbeGl();
    if (mode === 'manual' || mode === 'locked' || flag('perf.governor') !== true || tier <= gpuInfo.floorTier) return false;
    const ts = Number.isFinite(t) ? t : nowFn();
    if (!force && (latched || (!motionOnlyDrop && ts < cooldownUntil))) return false;
    if (!force && pruneAutoTransitions(ts) >= 2) return false;
    const reqRestMs = motionFlipCount >= 2 ? Math.max(C.REST_RECOVER_MS, 12000) : C.REST_RECOVER_MS;
    if (!force && lastMotionAt > -Infinity && ts - lastMotionAt < reqRestMs) return false;

    recordWorkloadTier();
    tier = gpuInfo.floorTier;
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    transitions++;
    bumpMotionFlip(ts, 1);
    noteAutoTransition(ts);
    reason = 'rest-recovery';
    resetRingState();
    applyKnobsForTier(tier);
    onTierChange?.(snapshot());
    return true;
  }

  /** Clear transient 2-drop latch/cooldown and return to floorTier when switching prints or orbifolds. */
  function resetForSwitch() {
    dropCount = 0; latched = false; cooldownUntil = 0;
    anticipatedDuringMotion = false; motionOnlyDrop = false;
    recentAutoTransitions.length = 0;
    resetRingState({ resetPct: true });
    if (mode !== 'auto' || flag('perf.governor') !== true || tier <= gpuInfo.floorTier) return false;
    tier = gpuInfo.floorTier;
    transitions++;
    reason = 'switch-reset';
    applyKnobsForTier(tier);
    onTierChange?.(snapshot());
    return true;
  }

  function applyClassTransition(nextInfo, nextReason) {
    const changedClass = nextInfo.gpuClass !== gpuInfo.gpuClass || nextInfo.maxTier !== gpuInfo.maxTier;
    const prevTier = tier, prevMode = mode;
    gpuInfo = nextInfo;
    if (!changedClass || mode === 'manual' || flag('perf.governor') !== true) return { changedClass, changedState: false };
    ({ tier, mode, reason } = resolveAutoState(nextReason));
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    recentAutoTransitions.length = 0;
    resetRingState();
    if (tier !== prevTier) {
      transitions++;
      applyKnobsForTier(tier);
    }
    const changedState = tier !== prevTier || mode !== prevMode;
    if (onTierChange && changedState) onTierChange(snapshot());
    return { changedClass, changedState };
  }

  /** Re-classify GPU once WebGL initializes (or renderer changes) and update auto tier/knobs. */
  function reclassify(nextRenderer, patch = null) {
    let nextStr = typeof nextRenderer === 'string' ? nextRenderer.trim() : '';
    if (!nextStr && nextRenderer && typeof nextRenderer === 'object') {
      nextStr = readGlRenderer(nextRenderer);
      if (!maxTextureSize) maxTextureSize = readMaxTexSize(nextRenderer);
    }
    if (patch && Number.isFinite(patch.maxTextureSize) && patch.maxTextureSize > 0) maxTextureSize = patch.maxTextureSize;
    if (patch && patch.highResTablet !== undefined) highResTablet = !!patch.highResTablet;
    if (!nextStr) return false;
    renderer = nextStr;
    glProbed = true;
    const prevClass = gpuInfo.gpuClass;
    const nextInfo = classifyGpu(renderer, deviceCtx());
    const { changedClass } = applyClassTransition(nextInfo, nextInfo.gpuClass !== prevClass ? 'reclassify' : null);
    return (mode === 'manual' || flag('perf.governor') !== true) ? changedClass : (changedClass ? true : false);
  }

  /** Inform the governor when physical touch drag/pinch is active (`true`) or ended (`false`). */
  function noteTouchActive(active) {
    const nextTouch = !!active;
    if (nextTouch === touchActive) return false;
    touchActive = nextTouch;
    if (!glProbed) maybeProbeGl();
    const { changedState } = applyClassTransition(classifyGpu(renderer, deviceCtx()), nextTouch ? 'touch-active' : null);
    return changedState;
  }

  return {
    snapshot, reclassify, setTier, sample, noteMotion, noteRest, noteTouchActive,
    resetWindow, resetForSwitch, suppressMotionAdaptation, dispose: () => unsubFlags(),
    get tier() { return tier; },
    get mode() { return mode; },
  };
}
