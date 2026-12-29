import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyGpu,
  detectGovernorDevice,
  parseTierConfig,
  readGlRenderer,
  tierPreset,
  createGovernor,
  GOVERNOR_CONSTANTS,
} from '../src/governor.js';
import { resolveBlurPlan } from '../src/chain-gl-geom.js';
import { flag, setFlags, resetFlags, flagDefs } from '../src/flags.js';
import {
  defineKnob,
  knob,
  setKnobs,
  forceKnobs,
  clearForcedKnobs,
  knobDefs,
} from '../src/knobs.js';

function withLocation(loc, fn) {
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'location');
  const prev = globalThis.location;
  if (loc === undefined) delete globalThis.location;
  else globalThis.location = loc;
  try {
    return fn();
  } finally {
    if (had) globalThis.location = prev;
    else delete globalThis.location;
  }
}

function registerStandardKnobs({ baseIters = 14, includeCusp = true } = {}) {
  clearForcedKnobs();
  defineKnob('fluid.pressureIters', [14, 10, 8, 6, 5, 4], baseIters);
  defineKnob('fluid.dyeAdvect', ['maccormack', 'semilag'], 'maccormack');
  defineKnob('fluid.displayFilter', ['catmull', 'bilinear'], 'catmull');
  defineKnob('fluid.shutterTaps', [8, 6, 4, 2, 0], 8);
  defineKnob('fluid.stepRate', [1, 2], 1);
  defineKnob('fluid.drsScale', [1, 0.85, 0.75, 0.62, 0.5], 1);
  if (includeCusp) defineKnob('fluid.cuspCadence', ['auto', 'half', 'zoom', 'off'], 'auto');
  defineKnob('chain.blurPasses', [2, 1], 2);
  defineKnob('chain.blurTaps', [12, 8, 6], 12);
  defineKnob('gl3.meshLod', ['full', 'coarse'], 'full');
  setKnobs({
    'fluid.pressureIters': null,
    'fluid.dyeAdvect': null,
    'fluid.displayFilter': null,
    'fluid.shutterTaps': null,
    'fluid.stepRate': null,
    'fluid.drsScale': null,
    ...(includeCusp ? { 'fluid.cuspCadence': null } : null),
    'chain.blurPasses': null,
    'chain.blurTaps': null,
    'gl3.meshLod': null,
  });
}

function makeMockSync(initial = {}) {
  const st = {
    frames: 0,
    shown: 0,
    skips: 0,
    inTimeSkips: 0,
    by: 'shown',
    ...initial,
  };
  let statsCalls = 0;
  return {
    state: st,
    get statsCalls() { return statsCalls; },
    add({ frames = 0, shown = frames, skips = 0, inTimeSkips = 0, by } = {}) {
      st.frames += frames;
      st.shown += shown;
      st.skips += skips;
      st.inTimeSkips += inTimeSkips;
      if (by !== undefined) st.by = by;
    },
    reset() {
      st.frames = 0;
      st.shown = 0;
      st.skips = 0;
      st.inTimeSkips = 0;
    },
    stats() {
      statsCalls++;
      return { ...st };
    },
  };
}

// ---- Flag registration

test('governor.js: registers perf.governor flag enabled by default', () => {
  resetFlags();
  assert.equal(flag('perf.governor'), true);
  const def = flagDefs()['perf.governor'];
  assert.ok(def);
  assert.equal(def.def, true);
  assert.equal(def.type, 'boolean');
  assert.match(def.desc, /governor/i);
});

// ---- GPU classification

test('classifyGpu: desktop Macs and discrete non-touch desktops lock to desktop_high Tier 0', () => {
  const cases = [
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)', { isPhone: false, isTouch: false }],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', { isPhone: false, isTouch: false }],
    ['Apple M4', { isPhone: true, isTouch: true }], // Apple M-series stays desktop_high even under touch emulation
    ['Apple GPU', { isPhone: false, isTouch: false }], // desktop Safari
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11 vs_5_0 ps_5_0, D3D11)', { isPhone: false, isTouch: false }],
    ['ANGLE (ARM, Mali-G78, OpenGL ES 3.2)', { isPhone: false, isTouch: false }], // non-touch desktop never degrades
    ['', { isPhone: false, isTouch: false }],
  ];
  for (const [renderer, dev] of cases) {
    const c = classifyGpu(renderer, dev);
    assert.equal(c.gpuClass, 'desktop_high', `expected desktop_high for ${renderer}`);
    assert.equal(c.startTier, 0);
    assert.equal(c.floorTier, 0);
    assert.equal(c.maxTier, 0);
    assert.equal(c.locked, true);
  }
});

test('classifyGpu: Intel/Mesa/SwiftShader/llvmpipe desktop iGPUs classify as adaptive desktop_igpu', () => {
  const igpus = [
    'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Intel(R) HD Graphics 620',
    'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Mesa Intel(R) UHD Graphics 770 (ADL-S GT1)',
    'Google SwiftShader',
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
  ];
  for (const renderer of igpus) {
    const c = classifyGpu(renderer, { isPhone: false, isTouch: false });
    assert.equal(c.gpuClass, 'desktop_igpu', `expected desktop_igpu for ${renderer}`);
    assert.equal(c.startTier, 1);
    assert.equal(c.floorTier, 1);
    assert.equal(c.maxTier, 2);
    assert.equal(c.extremeMaxTier, 2);
    assert.equal(c.locked, false);
  }
});

test('classifyGpu: Pixel 6 Mali-G78 and legacy mobile GPUs start cleanly in mobile_low Tier 2', () => {
  const lowGpus = [
    'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)',
    'Mali-G78',
    'Mali-G78 MP20',
    'ANGLE (ARM, Mali-G77, OpenGL ES 3.2)',
    'Mali-G76 MP12',
    'Mali-G72 MP18',
    'Mali-G68 MC4',
    'Mali-G57 MC2',
    'Mali-G52',
    'ANGLE (Qualcomm, Adreno (TM) 650, OpenGL ES 3.2)',
    'Adreno (TM) 640',
    'Adreno (TM) 540',
    'ANGLE (Imagination Technologies, PowerVR Rogue GE8320, OpenGL ES 3.2)',
    'PowerVR Rogue GM9446',
  ];
  for (const renderer of lowGpus) {
    const c = classifyGpu(renderer, { isPhone: true, isTouch: true });
    assert.equal(c.gpuClass, 'mobile_low', `expected mobile_low for ${renderer}`);
    assert.equal(c.startTier, 2);
    assert.equal(c.floorTier, 2);
    assert.equal(c.maxTier, 2);
    assert.equal(c.locked, true);
  }
});

test('classifyGpu: Pixel 9 Mali-G715, Pixel 10 PowerVR DXT, Adreno 7xx/8xx, iPhone & iPad M4 classify as mobile_mid', () => {
  const midPhones = [
    'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
    'ANGLE (ARM, Mali-G710, OpenGL ES 3.2)',
    'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',
    'PowerVR DXT',
    'ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)',
    'Adreno (TM) 750',
    'Adreno (TM) 830',
    'Apple GPU',
    '',
  ];
  for (const renderer of midPhones) {
    const c = classifyGpu(renderer, { isPhone: true, isTouch: true });
    assert.equal(c.gpuClass, 'mobile_mid', `expected mobile_mid for ${renderer}`);
    assert.equal(c.startTier, 0);
    assert.equal(c.floorTier, 0);
    assert.equal(c.maxTier, 2);
    assert.equal(c.extremeMaxTier, 2);
    assert.equal(c.locked, false);
  }

  // iPad M4 (Safari/WKWebView masks renderer to "Apple GPU", touch tablet with !isPhone)
  const ipad = classifyGpu('Apple GPU', { isPhone: false, isTouch: true });
  assert.equal(ipad.gpuClass, 'mobile_mid');
  assert.equal(ipad.startTier, 0);
  assert.equal(ipad.floorTier, 0);
  assert.equal(ipad.maxTier, 1);
  assert.equal(ipad.extremeMaxTier, 2);
  assert.equal(ipad.locked, false);
});

// ---- URL ?tier= parsing

test('parseTierConfig: parses search & hash ?tier=auto|0|1|2|3 with hash precedence and ignores bogus values', () => {
  assert.deepEqual(parseTierConfig('', ''), { mode: 'auto', tier: null, explicit: false });
  assert.deepEqual(parseTierConfig('?tier=0', ''), { mode: 'manual', tier: 0, explicit: true });
  assert.deepEqual(parseTierConfig('?tier=1', ''), { mode: 'manual', tier: 1, explicit: true });
  assert.deepEqual(parseTierConfig('?tier=2', ''), { mode: 'manual', tier: 2, explicit: true });
  assert.deepEqual(parseTierConfig('?tier=3', ''), { mode: 'manual', tier: 3, explicit: true });
  assert.deepEqual(parseTierConfig('?tier=AUTO', ''), { mode: 'auto', tier: null, explicit: true });

  // Hash overrides search
  assert.deepEqual(parseTierConfig('?tier=1', '#k=3333&tier=2'), { mode: 'manual', tier: 2, explicit: true });
  assert.deepEqual(parseTierConfig('?tier=2', '#k=3333&tier=auto'), { mode: 'auto', tier: null, explicit: true });

  // Invalid values ignored safely
  assert.deepEqual(parseTierConfig('?tier=9', ''), { mode: 'auto', tier: null, explicit: false });
  assert.deepEqual(parseTierConfig('?tier=-1', ''), { mode: 'auto', tier: null, explicit: false });
  assert.deepEqual(parseTierConfig('?tier=ultra', ''), { mode: 'auto', tier: null, explicit: false });
  assert.deepEqual(parseTierConfig('?tier=2', '#k=3333&tier=invalid'), { mode: 'manual', tier: 2, explicit: true });

  // Reads global location when omitted
  withLocation({ search: '?tier=2', hash: '#k=23i' }, () => {
    assert.deepEqual(parseTierConfig(), { mode: 'manual', tier: 2, explicit: true });
  });
});

// ---- Tier presets & ?q= precedence

test('tierPreset & ?q= precedence: exact hardware-validated presets (stepRate=1, drsScale=1) and ?q= wins', () => {
  const p0d = tierPreset(0, { baseIters: 14, isPhone: false });
  const p0p = tierPreset(0, { baseIters: 10, isPhone: true });
  const p1 = tierPreset(1);
  const p2 = tierPreset(2);

  assert.equal(p0d['fluid.pressureIters'], 14);
  assert.equal(p0p['fluid.pressureIters'], 10);
  assert.equal(p0d['fluid.dyeAdvect'], 'maccormack');
  assert.equal(p0d['fluid.shutterTaps'], 8);
  assert.equal(p0d['fluid.stepRate'], 1);
  assert.equal(p0d['fluid.drsScale'], 1);
  assert.equal(p0d['fluid.displayFilter'], 'catmull');
  assert.equal(p0d['fluid.cuspCadence'], 'auto');
  assert.equal(p0d['chain.blurPasses'], 2);
  assert.equal(p0d['chain.blurTaps'], 12);
  assert.equal(p0d['gl3.meshLod'], 'full');

  assert.equal(p1['fluid.pressureIters'], 6);
  assert.equal(p1['fluid.dyeAdvect'], 'semilag');
  assert.equal(p1['fluid.shutterTaps'], 4);
  assert.equal(p1['fluid.stepRate'], 1);
  assert.equal(p1['fluid.drsScale'], 1);
  assert.equal(p1['fluid.displayFilter'], 'catmull');
  assert.equal(p1['fluid.cuspCadence'], 'half');
  assert.equal(p1['chain.blurPasses'], 2, 'the smaller budget of taps is two passes too');
  assert.equal(p1['chain.blurTaps'], 8);
  assert.equal(p1['gl3.meshLod'], 'coarse');

  assert.equal(p2['fluid.pressureIters'], 5);
  assert.equal(p2['fluid.dyeAdvect'], 'semilag');
  assert.equal(p2['fluid.shutterTaps'], 4);
  assert.equal(p2['fluid.stepRate'], 1);
  assert.equal(p2['fluid.drsScale'], 1);
  assert.equal(p2['fluid.displayFilter'], 'bilinear');
  assert.equal(p2['fluid.cuspCadence'], 'zoom');
  assert.equal(p2['chain.blurPasses'], 2);
  assert.equal(p2['chain.blurTaps'], 6);
  assert.equal(p2['gl3.meshLod'], 'coarse');

  // Level 3, which a small card that stays late is given: level 2, and .62 of the fluid's picture each way
  assert.deepEqual(tierPreset(3), { ...p2, 'fluid.drsScale': 0.62 });

  // Verify ?tier=2&q=fluid.pressureIters:10 lets ?q= win while applying all other Tier 2 knobs
  withLocation({ search: '?tier=2&q=fluid.pressureIters:10', hash: '' }, () => {
    resetFlags();
    registerStandardKnobs({ baseIters: 14, includeCusp: true });
    const gov = createGovernor({
      renderer: 'ANGLE (Apple, Apple M4, Unspecified Version)',
      isPhone: false,
      isTouch: false,
    });
    try {
      const snap = gov.snapshot();
      assert.equal(snap.tier, 2);
      assert.equal(snap.mode, 'manual');
      assert.equal(snap.reason, 'url-tier');
      assert.equal(knob('fluid.pressureIters'), 10, '?q= forced override must win over Tier 2');
      assert.equal(knobDefs()['fluid.pressureIters'].active, 5, 'governor wrote Tier 2 active value underneath forced override');
      assert.equal(knob('fluid.dyeAdvect'), 'semilag');
      assert.equal(knob('fluid.shutterTaps'), 4);
      assert.equal(knob('fluid.stepRate'), 1);
      assert.equal(knob('fluid.drsScale'), 1);
      assert.equal(knob('fluid.displayFilter'), 'bilinear');
      assert.equal(knob('fluid.cuspCadence'), 'zoom');
      assert.equal(knob('chain.blurPasses'), 2);
      assert.equal(knob('chain.blurTaps'), 6);
      assert.equal(knob('gl3.meshLod'), 'coarse');

      // Clearing forced override reveals Tier 2's active value (5)
      clearForcedKnobs(['fluid.pressureIters']);
      assert.equal(knob('fluid.pressureIters'), 5);
    } finally {
      gov.dispose();
      clearForcedKnobs();
    }
  });
});

test('governor.js: skips unregistered fluid.cuspCadence safely without throwing', () => {
  resetFlags();
  const applied = [];
  const customKnobs = {
    knobDefs: () => ({ 'fluid.pressureIters': { def: 10 }, 'fluid.dyeAdvect': { def: 'maccormack' } }),
    setKnobs: (patch) => { applied.push({ ...patch }); },
    setKnob: () => {},
  };
  const gov = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
    knobs: customKnobs,
  });
  try {
    assert.equal(gov.snapshot().tier, 2);
    assert.equal(applied.length, 1);
    assert.equal('fluid.cuspCadence' in applied[0], false, 'unregistered fluid.cuspCadence should be skipped');
    assert.equal(applied[0]['fluid.displayFilter'], 'bilinear');
  } finally {
    gov.dispose();
  }
});

// ---- GL renderer helper & lazy probe

test('readGlRenderer & lazy GL probing: reads UNMASKED_RENDERER_WEBGL once without creating contexts', () => {
  const UNMASKED = 0x9246;
  let extCalls = 0;
  let paramCalls = 0;
  const fakeGl = {
    RENDERER: 0x1f01,
    isContextLost: () => false,
    getExtension: (name) => {
      extCalls++;
      return name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: UNMASKED } : null;
    },
    getParameter: (p) => {
      paramCalls++;
      return p === UNMASKED ? 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)' : 'WebKit WebGL';
    },
  };
  assert.equal(readGlRenderer(fakeGl), 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)');
  assert.equal(readGlRenderer({ RENDERER: 0x1f01, getParameter: () => 'Apple GPU' }), 'Apple GPU');
  assert.equal(readGlRenderer({ isContextLost: () => true, getParameter: () => 'Mali-G78' }), '');
  assert.equal(readGlRenderer(null), '');

  // Lazy probe: starts with null GL, discovers Mali-G78 once GL becomes available, and never re-queries GL
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  extCalls = 0;
  paramCalls = 0;
  let liveGl = null;
  const gov = createGovernor({
    getGl: () => liveGl,
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
  });
  try {
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.snapshot().gpuClass, 'mobile_mid');
    assert.equal(extCalls, 0);

    // GL comes online as Pixel 6 Mali-G78 -> upgrades classification to mobile_low Tier 2 immediately
    liveGl = fakeGl;
    const snap = gov.snapshot();
    assert.equal(snap.gpuClass, 'mobile_low');
    assert.equal(snap.renderer, 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)');
    assert.equal(snap.tier, 2);
    assert.equal(snap.mode, 'locked');
    assert.equal(snap.transitions, 0);
    assert.equal(knob('fluid.cuspCadence'), 'zoom');
    assert.equal(extCalls, 1);

    // Subsequent snapshots/samples do not re-query GL extension
    gov.snapshot();
    gov.sample(1000, makeMockSync());
    assert.equal(extCalls, 1);
    assert.equal(paramCalls, 1);
  } finally {
    gov.dispose();
  }
});

// ---- Desktop zero-degradation lock & Pixel 6 mobile_low lock

test('desktop_high: locked at Tier 0 even under 50% GPU skips; manual tier(2) + tier("auto") switches cleanly', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 14 });
  const gov = createGovernor({
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)',
    isPhone: false,
    isTouch: false,
    search: '',
    hash: '',
  });
  try {
    const s0 = gov.snapshot();
    assert.equal(s0.tier, 0);
    assert.equal(s0.mode, 'locked');
    assert.equal(s0.gpuClass, 'desktop_high');
    assert.equal(s0.floorTier, 0);
    assert.equal(s0.maxTier, 0);
    assert.equal(s0.transitions, 0);

    const sync = makeMockSync({ by: 'shown' });
    for (let i = 1; i <= 20; i++) {
      sync.add({ frames: 30, shown: 30, skips: 15, inTimeSkips: 15 });
      assert.equal(gov.sample(i * 500, sync), false);
    }
    // (until Mon 28 Dec 2026 a locked desk of Apple's did not even read its meter. Now it does, for a card that is late gets a softer
    // picture there too, src/governor-softer.js: but late frames are no word of the card's, and the level stays whatever they say)
    assert.equal(sync.statsCalls, 20);
    assert.deepEqual([gov.snapshot().tier, gov.snapshot().softer, gov.snapshot().size], [0, 0, 1]);
    assert.equal(knob('fluid.pressureIters'), 14);

    // Explicit manual switch works even on desktop
    const s2 = gov.setTier(2);
    assert.equal(s2.tier, 2);
    assert.equal(s2.mode, 'manual');
    assert.equal(s2.transitions, 1);
    assert.equal(knob('fluid.displayFilter'), 'bilinear');
    assert.equal(knob('fluid.cuspCadence'), 'zoom');

    // Back to 'auto' restores locked desktop Tier 0
    const sa = gov.setTier('auto');
    assert.equal(sa.tier, 0);
    assert.equal(sa.mode, 'locked');
    assert.equal(sa.transitions, 2);
    assert.equal(knob('fluid.pressureIters'), 14);
    assert.equal(knob('fluid.displayFilter'), 'catmull');
    assert.equal(knob('fluid.cuspCadence'), 'auto');
  } finally {
    gov.dispose();
  }
});

test('mobile_low (Pixel 6 Mali-G78): starts immediately at Tier 2, never thrashes, respects perf.governor flag toggle', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  const gov = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
  });
  try {
    const s0 = gov.snapshot();
    assert.equal(s0.tier, 2);
    assert.equal(s0.mode, 'locked');
    assert.equal(s0.gpuClass, 'mobile_low');
    assert.equal(s0.floorTier, 2);
    assert.equal(s0.maxTier, 2);
    assert.equal(s0.transitions, 0);
    assert.equal(knob('fluid.pressureIters'), 5);
    assert.equal(knob('fluid.displayFilter'), 'bilinear');
    assert.equal(knob('fluid.cuspCadence'), 'zoom');
    assert.equal(knob('chain.blurTaps'), 6);

    // 2000 calm frames do not step up from floorTier = 2
    const sync = makeMockSync({ by: 'shown' });
    for (let i = 1; i <= 70; i++) {
      sync.add({ frames: 30, shown: 30, skips: 0, inTimeSkips: 0 });
      gov.sample(i * 500, sync);
    }
    assert.equal(gov.snapshot().tier, 2);
    assert.equal(gov.snapshot().transitions, 0);

    // Disabling perf.governor flag reverts to Tier 0 for clean A/B benchmarking
    setFlags({ 'perf.governor': false });
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.snapshot().reason, 'flag-disabled');
    assert.equal(knob('fluid.pressureIters'), 10);
    assert.equal(knob('fluid.cuspCadence'), 'auto');

    // Re-enabling restores Tier 2
    setFlags({ 'perf.governor': true });
    assert.equal(gov.snapshot().tier, 2);
    assert.equal(knob('fluid.pressureIters'), 5);
    assert.equal(knob('fluid.cuspCadence'), 'zoom');
  } finally {
    gov.dispose();
    resetFlags();
  }
});

// ---- Reactive step-down, 500 ms throttling, cooldown, slow step-up, and 2-drop latch

test('mobile_mid (Android by=shown): 500ms sampling throttle, fast step-down, 20s cooldown, slow step-up, and 2-drop latch', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  const gov = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
  });
  try {
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.snapshot().mode, 'auto');

    const sync = makeMockSync({ by: 'shown' });

    // 1. 500 ms throttle: 29 calls inside 500 ms only read syncMon.stats() once
    sync.add({ frames: 1, shown: 1 });
    gov.sample(1000, sync);
    assert.equal(sync.statsCalls, 1);
    for (let t = 1016; t < 1499; t += 16) {
      sync.add({ frames: 1, shown: 1 });
      gov.sample(t, sync);
    }
    assert.equal(sync.statsCalls, 1, 'must throttle syncMon.stats() to at most once every 500 ms');

    // 2. CPU-only skips (inTimeSkips = 0) on Android must NOT trigger GPU tier drop
    let t = 1500;
    for (let i = 0; i < 6; i++) {
      sync.add({ frames: 30, shown: 30, skips: 8, inTimeSkips: 0 });
      gov.sample(t, sync);
      t += 500;
    }
    assert.equal(gov.snapshot().tier, 0, 'CPU-only skips with inTimeSkips=0 must not downgrade GPU tier');
    assert.equal(gov.snapshot().recentGpuSkipPct, 0);

    // 3. Below threshold (< 6% GPU skips) or < 4 skips does not trigger
    for (let i = 0; i < 6; i++) {
      sync.add({ frames: 30, shown: 30, skips: i < 3 ? 1 : 0, inTimeSkips: i < 3 ? 1 : 0 }); // 3/180 = 1.67%
      gov.sample(t, sync);
      t += 500;
    }
    assert.equal(gov.snapshot().tier, 0);

    // 4. Sustained >= 6% GPU skips over >= 60 frames and >= 4 inTimeSkips -> Fast Step-Down (0 -> 1)
    sync.add({ frames: 30, shown: 30, skips: 2, inTimeSkips: 2 });
    assert.equal(gov.sample(t, sync), false, 'bucket 1: 30 frames / 2 skips not yet enough');
    t += 500;
    sync.add({ frames: 30, shown: 30, skips: 2, inTimeSkips: 2 }); // cumulative recent 6 buckets has 60+ frames, 4+ skips?
    // Wait: previous buckets had 180 frames with 0 skips -> clear window first by running 6 fresh buckets of 30f + 3 skips
    t += 500;
    let dropped = false;
    let drop1At = 0;
    for (let i = 0; i < 6 && !dropped; i++) {
      sync.add({ frames: 30, shown: 30, skips: 3, inTimeSkips: 3 }); // 10%
      if (gov.sample(t, sync)) { dropped = true; drop1At = t; }
      t += 500;
    }
    assert.equal(dropped, true, 'should fast step-down on sustained 10% GPU skips');
    assert.equal(gov.snapshot().tier, 1);
    assert.equal(gov.snapshot().transitions, 1);
    assert.equal(gov.snapshot().reason, 'gpu-skips');
    assert.equal(gov.snapshot().latched, false);
    assert.equal(knob('fluid.pressureIters'), 6);
    assert.equal(knob('fluid.cuspCadence'), 'half');
    assert.equal(knob('fluid.displayFilter'), 'catmull');

    // 5. Calm motion: 900 frames in 15 s (< 20 s cooldown) must NOT step up yet!
    for (let i = 0; i < 30; i++) { // 30 * 30 = 900 frames, 15.0 s elapsed
      sync.add({ frames: 30, shown: 30, skips: 0, inTimeSkips: 0 });
      assert.equal(gov.sample(t, sync), false, 'cooldown (20 s) must hold Tier 1 at 15 s');
      t += 500;
    }
    assert.ok(t - 500 < drop1At + GOVERNOR_CONSTANTS.COOLDOWN_DROP1_MS);
    assert.equal(gov.snapshot().tier, 1);

    // Continue calm motion past 20 s cooldown -> Slow Step-Up (1 -> 0)!
    let steppedUp = false;
    while (t <= drop1At + GOVERNOR_CONSTANTS.COOLDOWN_DROP1_MS + 1000 && !steppedUp) {
      sync.add({ frames: 30, shown: 30, skips: 0, inTimeSkips: 0 });
      if (gov.sample(t, sync)) steppedUp = true;
      t += 500;
    }
    assert.equal(steppedUp, true, 'should slow step-up after 20 s cooldown + >= 900 calm frames');
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.snapshot().transitions, 2);
    assert.equal(gov.snapshot().reason, 'calm-recovery');
    assert.equal(knob('fluid.pressureIters'), 10);
    assert.equal(knob('fluid.cuspCadence'), 'auto');

    // 6. Second drop (0 -> 1 again): sets 60 s cooldown AND latches so it NEVER ping-pongs!
    let dropped2 = false;
    for (let i = 0; i < 6 && !dropped2; i++) {
      sync.add({ frames: 30, shown: 30, skips: 3, inTimeSkips: 3 });
      if (gov.sample(t, sync)) dropped2 = true;
      t += 500;
    }
    assert.equal(dropped2, true);
    assert.equal(gov.snapshot().tier, 1);
    assert.equal(gov.snapshot().transitions, 3);
    assert.equal(gov.snapshot().latched, true, '2nd drop must latch governor against ping-pong');

    // 120 seconds (7200 calm frames!) must NEVER step back up once latched
    for (let i = 0; i < 240; i++) {
      sync.add({ frames: 30, shown: 30, skips: 0, inTimeSkips: 0 });
      assert.equal(gov.sample(t, sync), false);
      t += 500;
    }
    assert.equal(gov.snapshot().tier, 1, 'latched governor must never ping-pong back up');

    // 7. Even while latched at Tier 1, further sustained GPU drops can still step DOWN (1 -> 2)
    let droppedTo2 = false;
    for (let i = 0; i < 6 && !droppedTo2; i++) {
      sync.add({ frames: 30, shown: 30, skips: 4, inTimeSkips: 4 });
      if (gov.sample(t, sync)) droppedTo2 = true;
      t += 500;
    }
    assert.equal(droppedTo2, true, 'latched Tier 1 must still allow stepping down to Tier 2');
    assert.equal(gov.snapshot().tier, 2);
    assert.equal(knob('fluid.displayFilter'), 'bilinear');
    assert.equal(knob('fluid.cuspCadence'), 'zoom');

    // 8. Explicit setTier('auto') resets latch and returns to startTier (0)
    const resetSnap = gov.setTier('auto');
    assert.equal(resetSnap.tier, 0);
    assert.equal(resetSnap.mode, 'auto');
    assert.equal(resetSnap.latched, false);
  } finally {
    gov.dispose();
  }
});

// ---- iPad / iOS handover threshold (15%) & tablet maxTier=1 unless extreme >= 18%

test('mobile_mid (iPad Apple GPU, by=handover): ignores < 15% jitter, caps at Tier 1 for 16%, allows Tier 2 at >= 18%', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 14 });
  const gov = createGovernor({
    renderer: 'Apple GPU',
    isPhone: false,
    isTouch: true,
    search: '',
    hash: '',
  });
  try {
    assert.equal(gov.snapshot().maxTier, 1);
    const sync = makeMockSync({ by: 'handover' });
    let t = 500;

    // 10% handover skips (< 15% threshold): iPad E-core wake jitter must NOT downgrade
    for (let i = 0; i < 6; i++) {
      sync.add({ frames: 30, shown: 0, skips: 3, inTimeSkips: 0 });
      assert.equal(gov.sample(t, sync), false);
      t += 500;
    }
    assert.equal(gov.snapshot().tier, 0, 'iPad must ignore < 15% handover skips');

    // 16.7% handover skips (5/30 >= 15%, < 18%): steps down 0 -> 1
    let dropped1 = false;
    for (let i = 0; i < 6 && !dropped1; i++) {
      sync.add({ frames: 30, shown: 0, skips: 5, inTimeSkips: 0 });
      if (gov.sample(t, sync)) dropped1 = true;
      t += 500;
    }
    assert.equal(dropped1, true);
    assert.equal(gov.snapshot().tier, 1);
    assert.equal(gov.snapshot().reason, 'handover-skips');

    // At Tier 1, 16.7% (< 18% extreme) stays capped at tablet maxTier = 1
    for (let i = 0; i < 6; i++) {
      sync.add({ frames: 30, shown: 0, skips: 5, inTimeSkips: 0 });
      assert.equal(gov.sample(t, sync), false);
      t += 500;
    }
    assert.equal(gov.snapshot().tier, 1, 'non-extreme 16.7% skips must stay at iPad maxTier = 1');

    // Extreme 23.3% (7/30 >= 18%): allows stepping past maxTier=1 to Tier 2
    let droppedExtreme = false;
    for (let i = 0; i < 6 && !droppedExtreme; i++) {
      sync.add({ frames: 30, shown: 0, skips: 7, inTimeSkips: 0 });
      if (gov.sample(t, sync)) droppedExtreme = true;
      t += 500;
    }
    assert.equal(droppedExtreme, true);
    assert.equal(gov.snapshot().tier, 2);
    assert.equal(gov.snapshot().reason, 'gpu-skips-extreme');
  } finally {
    gov.dispose();
  }
});

// ---- resetWindow 1.0 s grace period & counter reset handling

test('resetWindow: ignores first 1.0 s after orbifold/print/chart switch and handles syncMon.reset() cleanly', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  let clock = 5000;
  const gov = createGovernor({
    renderer: 'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
    now: () => clock,
  });
  try {
    const sync = makeMockSync({ by: 'shown' });

    // Switch orbifold at t = 5000 -> 1.0 s grace period [5000, 6000)
    gov.resetWindow(5000);

    // Massive shader-compile burst during grace period: 60 frames, 30 GPU skips!
    sync.add({ frames: 30, shown: 30, skips: 15, inTimeSkips: 15 });
    assert.equal(gov.sample(5500, sync), false);
    sync.add({ frames: 30, shown: 30, skips: 15, inTimeSkips: 15 });
    assert.equal(gov.sample(5999, sync), false);
    assert.equal(gov.snapshot().tier, 0, 'grace period skips must be ignored');

    // At t = 6000 (grace ends): establishes clean baseline, absorbing grace-period counts
    assert.equal(gov.sample(6000, sync), false);
    assert.equal(gov.snapshot().tier, 0);

    // Clean frames after grace -> 0% recentGpuSkipPct, zero leaked grace skips
    sync.add({ frames: 30, shown: 30, skips: 0, inTimeSkips: 0 });
    assert.equal(gov.sample(6500, sync), false);
    sync.add({ frames: 30, shown: 30, skips: 0, inTimeSkips: 0 });
    assert.equal(gov.sample(7000, sync), false);
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.snapshot().recentGpuSkipPct, 0);

    // syncMon.reset() (counters drop back to 0) handled cleanly without negative deltas or crashes
    sync.reset();
    assert.equal(gov.sample(7500, sync), false);
    assert.equal(gov.snapshot().tier, 0);

    // vsync.js inTimeSkips decrement-by-1 merge handled cleanly (clamped to 0)
    sync.add({ frames: 30, shown: 30, skips: 2, inTimeSkips: 2 });
    gov.sample(8000, sync);
    sync.state.frames += 30;
    sync.state.shown += 30;
    sync.state.inTimeSkips -= 1; // late witness merged into prior skip
    assert.equal(gov.sample(8500, sync), false);
    assert.ok(gov.snapshot().recentGpuSkipPct >= 0);

    // Sustained post-grace GPU skips DO trigger step-down
    let dropped = false;
    let t = 9000;
    for (let i = 0; i < 6 && !dropped; i++) {
      sync.add({ frames: 30, shown: 30, skips: 3, inTimeSkips: 3 });
      if (gov.sample(t, sync)) dropped = true;
      t += 500;
    }
    assert.equal(dropped, true);
    assert.equal(gov.snapshot().tier, 1);
  } finally {
    gov.dispose();
  }
});

test('mobile_mid: by=clock never triggers reactive step-down; invalid setTier args are ignored safely', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  const gov = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
  });
  try {
    const sync = makeMockSync({ by: 'clock' });
    for (let i = 1; i <= 10; i++) {
      sync.add({ frames: 30, shown: 0, skips: 15, inTimeSkips: 0 });
      assert.equal(gov.sample(i * 500, sync), false);
    }
    assert.equal(gov.snapshot().tier, 0);

    assert.equal(gov.setTier(99).tier, 0);
    assert.equal(gov.setTier(-1).tier, 0);
    assert.equal(gov.setTier('bogus').tier, 0);
    assert.equal(gov.setTier(null).tier, 0);
    assert.equal(gov.setTier('2').tier, 2);
    assert.equal(gov.setTier('0').tier, 0);
  } finally {
    gov.dispose();
  }
});

test('mobile_mid adaptive governor: anticipates hard UHP motion, recovers to High quality at rest, and remembers learned workloads', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  const events = [];
  const gov = createGovernor({
    renderer: 'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
    onTierChange: (snap) => events.push({ tier: snap.tier, reason: snap.reason }),
  });
  try {
    assert.equal(gov.snapshot().tier, 0);

    // 1. Hard UHP diagonal scroll on *552 proactively drops before skips accumulate
    assert.equal(gov.noteMotion(1000, { workloadKey: '*552|uhp|chain', hardMotion: true }), true);
    assert.equal(gov.snapshot().tier, 1);
    assert.equal(gov.snapshot().reason, 'motion-anticipate');
    assert.equal(knob('chain.blurTaps'), 8);

    // 2. Too early for rest recovery (< REST_RECOVER_MS) -> stays at Tier 1
    assert.equal(gov.noteRest(1300), false);
    assert.equal(gov.snapshot().tier, 1);

    // 3. After REST_RECOVER_MS of rest -> cleanly recovers to crisp High quality (Tier 0)
    assert.equal(gov.noteRest(1000 + GOVERNOR_CONSTANTS.REST_RECOVER_MS + 50), true);
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.snapshot().reason, 'rest-recovery');
    assert.equal(knob('chain.blurTaps'), 12);
    // (the rest does not make the view a hard one: no frame of it was late. Until Mon 28 Dec 2026 it did, and every later gesture began
    // at level 1, the slowest too: docs/reports/fixes-that-wait/quality-controllers.md, qc-9)
    assert.equal(gov.snapshot().learnedMotionTier, 0);

    // 4. A slow motion of that view stays at Tier 0, and a hard one has Tier 1 again;
    //    Anti-thrash (motionFlipCount >= 2 after 1st cycle): holds Tier 1 across short rests until 12000 ms rest, then recovers cleanly.
    const tRec1 = 1000 + GOVERNOR_CONSTANTS.REST_RECOVER_MS + 50;
    const tMot2 = tRec1 + 500;
    assert.equal(gov.noteMotion(tRec1 + 200, { workloadKey: '*552|uhp|chain', hardMotion: false }), false);
    assert.equal(gov.noteMotion(tMot2, { workloadKey: '*552|uhp|chain', hardMotion: true }), true);
    assert.equal(gov.snapshot().tier, 1);
    assert.equal(gov.snapshot().reason, 'motion-anticipate');

    // Short rest (< 12000 ms) holds Tier 1 to avoid tier-change flicker across swipes; >= 12000 ms recovers to Tier 0.
    assert.equal(gov.noteRest(tMot2 + GOVERNOR_CONSTANTS.REST_RECOVER_MS + 50), false);
    assert.equal(gov.snapshot().tier, 1);
    const tRec2 = tMot2 + 12100;
    assert.equal(gov.noteRest(tRec2), true);
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.noteMotion(tRec2 + 500, { workloadKey: '3333|disc|chain', hardMotion: false }), false);
    assert.equal(gov.snapshot().tier, 0);
  } finally {
    gov.dispose();
  }
});

test('a rest that is asked for until it is due brings the level back, and says when to ask', () => {
  const PIXEL9 = 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', on = (more = {}) => { resetFlags(); registerStandardKnobs(); return createGovernor({ renderer: PIXEL9, isPhone: true, isTouch: true, search: '', hash: '', ...more }); };
  /** A rest from `from` on, asked for as the page asks (page-lod.js): 0.68 s after the motion, and then when it is due. The second at which the level is back, and how often it took to ask. */
  const back = (gov, from, runs = false) => {
    for (let t = from + 680, n = 1; n < 9; n++) {
      if (gov.noteRest(t, { runs })) return [(t - from) / 1000, n];
      const due = gov.restDueIn(t, { runs });
      if (due === Infinity) return null;
      t += due + 20;
    }
    return 'never';
  };
  const hard = on();
  assert.equal(hard.restDueIn(0), Infinity, 'where it stands as it should there is nothing to ask for');
  hard.noteMotion(1000, { workloadKey: 'a', hardMotion: true });
  assert.deepEqual(back(hard, 1000), [4.02, 2]);
  assert.equal(hard.restDueIn(9000), Infinity);
  // (up and down twice within half a minute: twelve seconds)
  hard.noteMotion(6000, { workloadKey: 'a', hardMotion: true });
  assert.deepEqual(back(hard, 6000), [12.02, 2]);
  hard.dispose();
  // after late frames it has its own wait of 20 s as well; and a print that goes on by itself has no rest: its calm pictures bring it back
  const late = on(), sync = makeMockSync({ by: 'shown' });
  late.noteMotion(500, { workloadKey: 'a', hardMotion: false });
  sync.add({ frames: 30, shown: 30, skips: 3, inTimeSkips: 3 });
  assert.equal(late.sample(500, sync), true);
  assert.equal(late.restDueIn(1180, { runs: true }), Infinity);
  assert.equal(late.noteRest(30000, { runs: true }), false);
  assert.deepEqual(back(late, 500), [20.02, 2]);
  late.dispose();
  // held by hand, or latched by two drops: never
  const held = on({ search: '?tier=1' });
  assert.equal(held.restDueIn(9e5), Infinity);
  held.dispose();
  const latched = on(), twice = makeMockSync({ by: 'shown' });
  for (const t of [500, 1000]) { twice.add({ frames: 30, shown: 30, skips: 6, inTimeSkips: 6 }); latched.sample(t, twice); }
  assert.deepEqual([latched.tier, latched.snapshot().latched, latched.restDueIn(9e5)], [2, true, Infinity]);
  latched.dispose();
});

test('an iPad is given no level on speed alone, and one that it has from late frames is learned of the view', () => {
  resetFlags();
  registerStandardKnobs();
  const ipad = createGovernor({ renderer: 'Apple GPU', isPhone: false, isTouch: true, highResTablet: true, search: '', hash: '' });
  try {
    for (const isFluid of [true, false]) for (const chart of ['uhp', 'band', 'klein']) {
      assert.equal(ipad.noteMotion(1000, { workloadKey: `3333|${chart}`, hardMotion: true, hardTier: 2, isFluid }), false, `${chart}, fluid ${isFluid}`);
    }
    assert.equal(ipad.tier, 0);
    const sync = makeMockSync({ by: 'handover' });
    ipad.noteMotion(2000, { workloadKey: 'a', hardMotion: false });
    for (let t = 2000; t <= 4000 && !ipad.tier; t += 500) { sync.add({ frames: 30, shown: 0, skips: 6, inTimeSkips: 0 }); ipad.sample(t, sync); }
    assert.deepEqual([ipad.tier, ipad.snapshot().learnedMotionTier], [1, 1]);
    ipad.noteRest(9000, { force: true });
    assert.equal(ipad.noteMotion(19000, { workloadKey: 'a', hardMotion: false }), true);
    assert.equal(ipad.snapshot().reason, 'motion-learned');
  } finally {
    ipad.dispose();
  }
});

test('adaptive noteMotion / noteRest never alters locked desktop_high, mobile_low, or manual ?tier= modes', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 14 });
  const desk = createGovernor({
    renderer: 'ANGLE (Apple, Apple M5, Unspecified Version)',
    isPhone: false,
    isTouch: false,
    search: '',
    hash: '',
  });
  const low = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
  });
  const manual = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '?tier=1',
    hash: '',
  });
  try {
    assert.equal(desk.noteMotion(1000, { workloadKey: '*552|uhp|chain', hardMotion: true }), false);
    assert.equal(desk.snapshot().tier, 0);
    assert.equal(low.noteRest(5000, { force: true }), false);
    assert.equal(low.snapshot().tier, 2);
    assert.equal(manual.noteRest(5000, { force: true }), false);
    assert.equal(manual.snapshot().tier, 1);
  } finally {
    desk.dispose();
    low.dispose();
    manual.dispose();
  }
});

test('governor.noteTouchActive: safely activates touch scaling on ambiguous tablets/phones without penalizing desktop mouse/trackpad', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 14 });

  // 1. Ambiguous iPad (Apple GPU, initial heuristic reported isTouch=false because keyboard/trackpad attached)
  const ipad = createGovernor({
    renderer: 'Apple GPU',
    isPhone: false,
    isTouch: false,
    search: '',
    hash: '',
  });
  // 2. Desktop Apple M5 (even if touch event fires, Apple M-series stays desktop_high locked)
  const m5 = createGovernor({
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)',
    isPhone: false,
    isTouch: false,
    search: '',
    hash: '',
  });
  // 3. Desktop RTX 4090 with mouse/trackpad (noteTouchActive never called -> stays desktop_high locked)
  const desktop = createGovernor({
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11, D3D11)',
    isPhone: false,
    isTouch: false,
    search: '',
    hash: '',
  });
  // 4. Ambiguous Mali-G78 Android tablet with initial isTouch=false
  const maliTab = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)',
    isPhone: false,
    isTouch: false,
    search: '',
    hash: '',
  });

  try {
    assert.equal(ipad.snapshot().gpuClass, 'desktop_high');
    assert.equal(ipad.snapshot().mode, 'locked');
    assert.equal(ipad.snapshot().touchActive, false);

    // Physical touch drag begins on ambiguous iPad -> unlocks mobile_mid auto mode (maxTier=1)
    assert.equal(ipad.noteTouchActive(true), true);
    assert.equal(ipad.snapshot().gpuClass, 'mobile_mid');
    assert.equal(ipad.snapshot().mode, 'auto');
    assert.equal(ipad.snapshot().maxTier, 1);
    assert.equal(ipad.snapshot().touchActive, true);
    assert.equal(ipad.snapshot().isTouch, true);

    // Hard touch motion on tablet now proactively engages Tier 1 (Balanced)
    assert.equal(ipad.noteMotion(1000, { workloadKey: '*552|uhp|chain', hardMotion: true }), true);
    assert.equal(ipad.snapshot().tier, 1);
    assert.equal(knob('chain.blurTaps'), 8);

    // Handover skips are counted while touch is active on ambiguous tablet
    const sync = makeMockSync({ by: 'handover' });
    ipad.noteRest(2000, { force: true });
    assert.equal(ipad.snapshot().tier, 0);
    let dropped = false;
    for (let i = 1; i <= 6 && !dropped; i++) {
      sync.add({ frames: 30, shown: 0, skips: 5, inTimeSkips: 0 });
      if (ipad.sample(2500 + i * 500, sync)) dropped = true;
    }
    assert.equal(dropped, true);
    assert.equal(ipad.snapshot().tier, 1);

    // Ending touch on initial !isTouch device returns cleanly to desktop_high Tier 0
    assert.equal(ipad.noteTouchActive(false), true);
    assert.equal(ipad.snapshot().gpuClass, 'desktop_high');
    assert.equal(ipad.snapshot().tier, 0);
    assert.equal(ipad.snapshot().mode, 'locked');

    // Apple M5 desktop stays locked at Tier 0 even if noteTouchActive(true) is called
    assert.equal(m5.noteTouchActive(true), false);
    assert.equal(m5.snapshot().gpuClass, 'desktop_high');
    assert.equal(m5.snapshot().mode, 'locked');
    assert.equal(m5.snapshot().tier, 0);

    // Desktop RTX 4090 with mouse/trackpad stays locked at Tier 0
    assert.equal(desktop.noteTouchActive(false), false);
    assert.equal(desktop.snapshot().gpuClass, 'desktop_high');
    assert.equal(desktop.snapshot().tier, 0);

    // Ambiguous Mali-G78 immediately shifts to mobile_low Tier 2 when touch activates
    assert.equal(maliTab.noteTouchActive(true), true);
    assert.equal(maliTab.snapshot().gpuClass, 'mobile_low');
    assert.equal(maliTab.snapshot().tier, 2);
    assert.equal(knob('fluid.displayFilter'), 'bilinear');
  } finally {
    ipad.dispose();
    m5.dispose();
    desktop.dispose();
    maliTab.dispose();
  }
});

test('desktop_igpu (Windows Intel UHD 630), iPad WebKit clockSkips, and suppressMotionAdaptation(1500) (*537 guard)', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 14 });

  // 1. Windows Intel UHD 630 starts cleanly at Tier 1 (floorTier=1) and uses the fast 20-frame warmup tripwire -> Tier 2
  const intelManual0 = createGovernor({
    renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    isPhone: false,
    isTouch: false,
    search: '?tier=0',
    hash: '',
  });
  // 2. iPad WebKit with clockSkips (25-34 ms clock gaps with hw < 2 ms) adapts when clockSkips >= 6%
  const ipad = createGovernor({
    renderer: 'Apple GPU',
    isPhone: false,
    isTouch: true,
    search: '',
    hash: '',
  });
  try {
    assert.equal(intelManual0.snapshot().tier, 0);
    assert.equal(intelManual0.snapshot().mode, 'manual');
    assert.equal(intelManual0.snapshot().reason, 'url-tier');
    assert.equal(knob('fluid.pressureIters'), 14);

    const intelFresh = createGovernor({
      renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      isPhone: false,
      isTouch: false,
      search: '',
      hash: '',
    });
    try {
      assert.equal(intelFresh.snapshot().gpuClass, 'desktop_igpu');
      assert.equal(intelFresh.snapshot().mode, 'auto');
      assert.equal(intelFresh.snapshot().tier, 1);
      assert.equal(intelFresh.snapshot().floorTier, 1);
      assert.equal(intelFresh.snapshot().reason, 'gpu-desktop-igpu');
      assert.equal(knob('fluid.pressureIters'), 6);
      assert.equal(knob('fluid.cuspCadence'), 'half');
      assert.equal(knob('fluid.displayFilter'), 'catmull');

      // Early warmup tripwire: 20 frames with >= 3 handover skips drops 1 -> 2 immediately (no 60-frame bleed)
      const syncIntel = makeMockSync({ by: 'handover', clockSkips: 0 });
      syncIntel.add({ frames: 20, shown: 0, skips: 3, inTimeSkips: 0 });
      assert.equal(intelFresh.sample(500, syncIntel), true, 'Intel UHD 630 early warmup tripwire must step 1 -> 2 in 20 frames');
      assert.equal(intelFresh.snapshot().tier, 2);
      assert.equal(intelFresh.snapshot().reason, 'handover-skips');
      assert.equal(knob('fluid.pressureIters'), 5);
      assert.equal(knob('fluid.displayFilter'), 'bilinear');

      // Calm recovery / noteRest must never step Intel back up to Tier 0 (floored at Tier 1)
      let t = 1000;
      for (let i = 0; i < 80; i++) {
        syncIntel.add({ frames: 30, shown: 0, skips: 0, inTimeSkips: 0 });
        intelFresh.sample(t, syncIntel);
        t += 500;
      }
      assert.equal(intelFresh.snapshot().tier, 1, 'Intel calm recovery stops at floorTier = 1');
      assert.equal(intelFresh.noteRest(t + 1000, { force: true }), false, 'noteRest never drops below floorTier = 1');
      assert.equal(intelFresh.snapshot().tier, 1);
    } finally {
      intelFresh.dispose();
    }

    // iPad WebKit clock gaps (>= 6% clockSkips with by='handover') trigger Tier 1 with reason='clock-skips'
    const syncIpad = {
      st: { frames: 0, shown: 0, skips: 0, inTimeSkips: 0, clockSkips: 0, by: 'handover' },
      add(f, sk, ck) { this.st.frames += f; this.st.skips += sk; this.st.clockSkips += ck; },
      stats() { return { ...this.st }; },
    };
    let tIpad = 500;
    let droppedIpad = false;
    for (let i = 0; i < 6 && !droppedIpad; i++) {
      syncIpad.add(30, 3, 3); // 10% clockSkips (< 15% handover threshold, >= 6% clock threshold)
      if (ipad.sample(tIpad, syncIpad)) droppedIpad = true;
      tIpad += 500;
    }
    assert.equal(droppedIpad, true, 'iPad WebKit clock gaps must trigger Tier 1 adaptation');
    assert.equal(ipad.snapshot().tier, 1);
    assert.equal(ipad.snapshot().reason, 'clock-skips');

    // 3. suppressMotionAdaptation(1500) prevents false Tier 1/2 drop when zooming into *537
    const tablet537 = createGovernor({
      renderer: 'Apple GPU',
      isPhone: false,
      isTouch: true,
      search: '',
      hash: '',
    });
    try {
      const sync537 = {
        st: { frames: 0, shown: 0, skips: 0, inTimeSkips: 0, clockSkips: 0, by: 'handover' },
        add(f, sk, ck) { this.st.frames += f; this.st.skips += sk; this.st.clockSkips += ck; },
        stats() { return { ...this.st }; },
      };
      tablet537.suppressMotionAdaptation(1500, 10000);
      assert.equal(tablet537.noteMotion(10500, { workloadKey: '*537|disc|jets', hardMotion: true }), false);
      for (let ts = 10500; ts < 11500; ts += 500) {
        sync537.add(30, 6, 6);
        assert.equal(tablet537.sample(ts, sync537), false, 'skips during 1500ms transition grace must be ignored');
      }
      assert.equal(tablet537.snapshot().tier, 0);
      // At 11500 (grace ends): establishes clean baseline, so calm post-zoom frames keep Tier 0!
      sync537.add(30, 0, 0);
      assert.equal(tablet537.sample(11500, sync537), false);
      sync537.add(30, 0, 0);
      assert.equal(tablet537.sample(12000, sync537), false);
      assert.equal(tablet537.snapshot().tier, 0);
    } finally {
      tablet537.dispose();
    }
  } finally {
    intelManual0.dispose();
    ipad.dispose();
  }
});

test('mobile_mid early warmup gate: PowerVR DXT / Mali-G715 step down in 20-30 active frames on >= 3 shown skips while preserving ?tier=0', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });

  for (const renderer of [
    'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',
    'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
  ]) {
    const gov = createGovernor({
      renderer,
      isPhone: true,
      isTouch: true,
      search: '',
      hash: '',
    });
    const manual0 = createGovernor({
      renderer,
      isPhone: true,
      isTouch: true,
      search: '?tier=0',
      hash: '',
    });
    try {
      assert.equal(gov.snapshot().tier, 0);
      assert.equal(manual0.snapshot().tier, 0);
      assert.equal(manual0.snapshot().mode, 'manual');

      // 25 active frames with 3 shown-held/shown-lost skips (12% >= 6%) -> immediate Tier 1 step-down
      const sync = makeMockSync({ by: 'shown' });
      sync.add({ frames: 25, shown: 25, skips: 3, inTimeSkips: 3 });
      assert.equal(gov.sample(500, sync), true, `${renderer} must step down in 25 frames on >= 3 shown skips`);
      assert.equal(gov.snapshot().tier, 1);
      assert.equal(gov.snapshot().reason, 'gpu-skips');
      assert.equal(manual0.sample(500, sync), false);
      assert.equal(manual0.snapshot().tier, 0);
    } finally {
      gov.dispose();
      manual0.dispose();
    }
  }
});

test('mobile_mid anti-ping-pong: reactive drops respect cooldownUntil & latch on noteRest(), and hardWorkloads caps learned tier at 1', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });

  for (const renderer of [
    'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',
    'ANGLE (Google Inc. (Imagination Technologies), ANGLE (Imagination Technologies Vulkan 1.4.317 (PowerVR C-Series CXTP-48-1536)))',
    'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
  ]) {
    const gov = createGovernor({
      renderer,
      isPhone: true,
      isTouch: true,
      search: '',
      hash: '',
    });
    try {
      const sync = makeMockSync({ by: 'shown' });
      // 1. Reactive gpu-skips drop 0 -> 1 on *432|globe|jets at t=500
      gov.noteMotion(500, { workloadKey: '*432|globe|jets', hardMotion: false });
      sync.add({ frames: 30, shown: 30, skips: 3, inTimeSkips: 3 });
      assert.equal(gov.sample(500, sync), true);
      assert.equal(gov.snapshot().tier, 1);
      assert.equal(gov.snapshot().reason, 'gpu-skips');
      assert.equal(gov.snapshot().latched, false);

      // Brief rest 650ms later is STILL inside 20s cooldownUntil -> noteRest() must NOT ping-pong back to Tier 0!
      assert.equal(gov.noteRest(1300), false, `${renderer}: noteRest inside reactive cooldown must not ping-pong to Tier 0`);
      assert.equal(gov.snapshot().tier, 1);

      // Past 20s cooldown (or calm recovery), simulate second reactive drop -> Tier 2 & latched = true
      let dropped2 = false;
      let t = 2000;
      for (let i = 0; i < 6 && !dropped2; i++) {
        sync.add({ frames: 30, shown: 30, skips: 4, inTimeSkips: 4 });
        if (gov.sample(t, sync)) dropped2 = true;
        t += 500;
      }
      assert.equal(dropped2, true);
      assert.equal(gov.snapshot().tier, 2);
      assert.equal(gov.snapshot().latched, true);

      // Even 120 seconds of rest later, latched governor must NEVER unlatch via noteRest()!
      gov.noteMotion(t + 100, { workloadKey: '*432|globe|jets', hardMotion: false });
      assert.equal(gov.noteRest(t + 120000), false, `${renderer}: noteRest must never un-latch a 2-drop latched governor`);
      assert.equal(gov.snapshot().tier, 2);

      // Learned motion tier is capped at Tier 1 (never 0->2 bilinear snap) after auto reset + clean drop-to-1 + rest
      gov.setTier('auto');
      assert.equal(gov.snapshot().tier, 0);
      assert.equal(gov.snapshot().learnedMotionTier, 0);

      // Learn Tier 2 workload via force rest recovery check -> hardWorkloads caps at Tier 1
      gov.noteMotion(150000, { workloadKey: '*432|globe|jets', hardMotion: false });
      sync.add({ frames: 30, shown: 30, skips: 3, inTimeSkips: 3 });
      assert.equal(gov.sample(150500, sync), true); // tier 1
      sync.add({ frames: 30, shown: 30, skips: 4, inTimeSkips: 4 });
      assert.equal(gov.sample(151000, sync), true); // tier 2
      assert.equal(gov.snapshot().tier, 2);
      assert.equal(gov.snapshot().learnedMotionTier, 1, 'reactive Tier 2 drop caps learnedMotionTier at 1');

      // Even forced rest keeps learnedMotionTier capped at 1 so next motion never jumps 0 -> 2
      assert.equal(gov.noteRest(152000, { force: true }), true);
      assert.equal(gov.snapshot().tier, 0);
      assert.equal(gov.noteMotion(153000, { workloadKey: '*432|globe|jets', hardMotion: true }), true);
      assert.equal(gov.snapshot().tier, 1, 'motion-learned must cap at Tier 1 and never snap 0 -> 2');
    } finally {
      gov.dispose();
    }
  }
});

test('governor.reclassify updates desktop_high -> desktop_igpu on late WebGL init and prevents steady Play ping-pong', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 14 });
  const gov = createGovernor({
    renderer: '',
    isPhone: false,
    isTouch: false,
    search: '',
    hash: '',
  });
  try {
    assert.equal(gov.snapshot().gpuClass, 'desktop_high');
    assert.equal(gov.reclassify('ANGLE (Intel, Intel(R) UHD Graphics 630, Direct3D11 vs_5_0 ps_5_0)'), true);
    const snap = gov.snapshot();
    assert.equal(snap.gpuClass, 'desktop_igpu');
    assert.equal(snap.mode, 'auto');
    assert.equal(snap.maxTier, 2);
  } finally {
    gov.dispose();
  }

  // Steady Play on PowerVR DXT 4*2 must not ping-pong 22 times after calm-recovery
  registerStandardKnobs({ baseIters: 10 });
  let tierChanges = 0;
  const pGov = createGovernor({
    renderer: 'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
    onTierChange: () => { tierChanges++; },
  });
  try {
    let frames = 0;
    let shown = 0;
    let skips = 0;
    let inTimeSkips = 0;
    const sync = { stats: () => ({ frames, shown, skips, inTimeSkips, by: 'shown' }) };

    // 1. Reactive drop 0 -> 1
    pGov.noteMotion(500, { workloadKey: '4*2|disc|jets', hardMotion: false });
    frames += 30; shown += 30; skips += 3; inTimeSkips += 3;
    assert.equal(pGov.sample(500, sync), true);
    assert.equal(pGov.snapshot().tier, 1);

    // 2. Calm recovery 1 -> 0 after cooldown + 1200 calm frames clears hardWorkloads & prevents instant re-drop on Play
    let ts = 25000;
    for (let i = 0; i < 45; i++) {
      pGov.noteMotion(ts, { workloadKey: '4*2|disc|jets', hardMotion: false });
      frames += 30; shown += 30;
      pGov.sample(ts, sync);
      ts += 500;
    }
    assert.equal(pGov.snapshot().tier, 0, 'calm Play recovers back to Tier 0');
    assert.equal(pGov.noteMotion(ts + 100, { workloadKey: '4*2|disc|jets', hardMotion: false }), false, 'does not bounce right back down after calm-recovery during Play');
    assert.ok(tierChanges <= 4, `bounded transitions during steady Play (got ${tierChanges})`);
  } finally {
    pGov.dispose();
  }
});

test('A1: M-series iPad (Apple GPU + highResTablet/16384) classifies as tablet_high with nonFluidMaxTier=1, latches on extreme, and resetForSwitch unlatches', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  const c = classifyGpu('Apple GPU', { isPhone: false, isTouch: true, highResTablet: true, maxTextureSize: 16384 });
  assert.equal(c.gpuClass, 'tablet_high');
  assert.equal(c.startTier, 0);
  assert.equal(c.floorTier, 0);
  assert.equal(c.maxTier, 1);
  assert.equal(c.nonFluidMaxTier, 1);
  assert.equal(c.lockDrsTier0, true);

  const gov = createGovernor({
    renderer: 'Apple GPU',
    isPhone: false,
    isTouch: true,
    highResTablet: true,
    maxTextureSize: 16384,
    search: '',
    hash: '',
  });
  try {
    let frames = 0;
    let skips = 0;
    const sync = { stats: () => ({ frames, shown: frames, skips, inTimeSkips: skips, by: 'handover' }) };
    // Non-fluid prints (e.g. pebbles at 19.85%) step down at most to Tier 1 on tablet_high (never Tier 2)
    frames += 70; skips += 15;
    assert.equal(gov.sample(1000, sync, { isFluid: false }), true);
    assert.equal(gov.snapshot().tier, 1);
    frames += 70; skips += 20;
    assert.equal(gov.sample(25000, sync, { isFluid: false }), false);
    assert.equal(gov.snapshot().tier, 1);
    // Extreme GPU skips on fluid push Tier 1 -> 2 and latch immediately to stop Tier 1<->2 bounce
    frames += 70; skips += 20;
    assert.equal(gov.sample(26000, sync, { isFluid: true }), true);
    assert.equal(gov.snapshot().tier, 2);
    assert.equal(gov.snapshot().reason, 'gpu-skips-extreme');
    assert.equal(gov.snapshot().latched, true);
    // Switching print/orbifold clears latch and restores floorTier 0
    assert.equal(gov.resetForSwitch(), true);
    assert.equal(gov.snapshot().tier, 0);
    assert.equal(gov.snapshot().latched, false);
  } finally {
    gov.dispose();
  }
});

test('S17: iPadOS Safari with Magic Keyboard (coarse=false, Macintosh UA, maxTouchPoints>1) detects tablet_high', () => {
  const dev = detectGovernorDevice({
    matchMedia: () => ({ matches: false }),
    innerWidth: 1366,
    innerHeight: 950,
    devicePixelRatio: 2,
    navigator: {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      maxTouchPoints: 5,
    },
  });
  assert.equal(dev.isPhone, false);
  assert.equal(dev.isTouch, true);
  assert.equal(dev.highResTablet, true);
  assert.equal(classifyGpu('Apple GPU', dev).gpuClass, 'tablet_high');
});

test('gpuShownSkips triggers Android mobile_mid step-down even when inTimeSkips=0', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  const gov = createGovernor({
    renderer: 'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',
    isPhone: true,
    isTouch: true,
    search: '',
    hash: '',
  });
  try {
    let frames = 0;
    let skips = 0;
    let gpuShownSkips = 0;
    const sync = { stats: () => ({ frames, shown: frames, skips, inTimeSkips: 0, gpuShownSkips, by: 'shown' }) };
    assert.equal(gov.sample(500, sync, { isFluid: true }), false);
    frames += 30; skips += 4; gpuShownSkips += 4;
    assert.equal(gov.sample(1600, sync, { isFluid: true }), true, 'gpuShownSkips steps down Tier 0 -> 1 even when handover was also delayed');
    assert.equal(gov.snapshot().tier, 1);
  } finally {
    gov.dispose();
  }
});

test('PowerVR D-Series (Pixel 10 Pro XL) classifies as balanced mobile_mid Tier 1 preserving catmull/sparks, and THRASH_GUARD prevents <=6.5s 4-transition ping-pong', () => {
  resetFlags();
  registerStandardKnobs({ baseIters: 10 });
  const pxl = classifyGpu('ANGLE (Google Inc. (Imagination Technologies), ANGLE (Imagination Technologies Vulkan 1.4.317 (PowerVR D-Series DXT-48-1536)))', {
    isPhone: true, isTouch: true,
  });
  assert.equal(pxl.gpuClass, 'mobile_mid');
  assert.equal(pxl.startTier, 1);
  assert.equal(pxl.floorTier, 1);
  assert.equal(pxl.maxTier, 2);
  assert.equal(pxl.extremeMaxTier, 2);
  assert.equal(pxl.nonFluidMaxTier, 1);
  assert.equal(pxl.locked, false);

  const govPxl = createGovernor({
    renderer: 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)',
    isPhone: true, isTouch: true, search: '', hash: '',
  });
  try {
    const snap = govPxl.snapshot();
    assert.equal(snap.gpuClass, 'mobile_mid');
    assert.equal(snap.tier, 1);
    assert.equal(knob('fluid.displayFilter'), 'catmull');
    assert.ok(knob('fluid.pressureIters') >= 5, 'PowerVR D-Series preserves >= 5 pressureIters');
    assert.equal(govPxl.noteMotion(1000, { workloadKey: '2222|plane|jets', hardMotion: true }), false, 'motion stays at balanced Tier 1');
    assert.equal(govPxl.snapshot().tier, 1);
  } finally {
    govPxl.dispose();
  }

  // Anti-thrash guard on mobile_mid: after 2 automatic transitions inside 6.5s, noteRest refuses to bounce back up until window ages out
  let changes = 0;
  const govMid = createGovernor({
    renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
    isPhone: true, isTouch: true, search: '', hash: '',
    onTierChange: () => { changes++; },
  });
  try {
    assert.equal(govMid.noteMotion(1000, { workloadKey: '*552|uhp|jets', hardMotion: true }), true);
    assert.equal(govMid.noteRest(5050), true);
    assert.equal(govMid.noteMotion(5550, { workloadKey: '*552|uhp|jets', hardMotion: true }), true);
    assert.equal(changes, 3);
    assert.equal(govMid.noteRest(10000), false, 'held inside THRASH_GUARD_WINDOW_MS even past 4s');
    assert.equal(govMid.snapshot().tier, 1);
  } finally {
    govMid.dispose();
  }
});

// "When the quality setting drops, and the meter flags ghosting, well, this should be fixed" (Fri 11 Dec 2026, 17:57)
test('the shutter of every tier lays even moments no further apart than a faint line is wide, so a drop of the quality leaves no row of copies', () => {
  const frameT = 1 / 60;
  for (const tier of [0, 1, 2, 3]) {
    const p = tierPreset(tier);
    for (const isTouch of [false, true]) {
      for (const px of [3, 8, 16, 24, 40, 60, 80]) {
        const plan = resolveBlurPlan({ kind: 'H', frameT, open: 2 * frameT, step: frameT, shutter: 1, tent: true, taps: 12 }, 2 * px, {
          kTaps: p['chain.blurTaps'], kPasses: p['chain.blurPasses'], adaptive: true, allowTent: true, isTouch, prevStepPx: px,
        });
        const apart = plan.stepPx / plan.effective, name = `tier ${tier}${isTouch ? ', a touch screen' : ''}, ${px} px a frame`;
        assert.equal(plan.passes, 2, name);
        assert.equal(plan.jitter, false, `${name}: no moment is moved about`);
        assert.ok(apart <= 2, `${name}: its moments are ${apart.toFixed(2)} px apart`);
      }
    }
  }
});

// ---- A card that stays late at the last level of its class (src/plan-late.js; his ask of Wed 23 Dec 2026 about the pictures lost)

const CARDS = Object.freeze({
  uhd600: { renderer: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL 4.6)', isPhone: false, isTouch: false },
  hdFirefox: { renderer: 'Intel(R) HD Graphics, or similar', isPhone: false, isTouch: false },
  maliG78: { renderer: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)', isPhone: true, isTouch: true },
  adreno650Firefox: { renderer: 'Adreno (TM) 650, or similar', isPhone: true, isTouch: true },
  maliG615Tablet: { renderer: 'ANGLE (ARM, Mali-G615, OpenGL ES 3.2)', isPhone: false, isTouch: true },
  arc140T: { renderer: 'ANGLE (Intel, Intel(R) Arc(TM) 140T GPU (32GB) (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)', isPhone: false, isTouch: false },
  arcFirefox: { renderer: 'ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11 vs_5_0 ps_5_0), or similar', isPhone: false, isTouch: false },
  geforceFirefox: { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar', isPhone: false, isTouch: false },
  // (his own: the laptop in two browsers, an iPad, the two Pixels)
  m5Chrome: { renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', isPhone: false, isTouch: false },
  m5Safari: { renderer: 'Apple GPU', isPhone: false, isTouch: false },
  ipad: { renderer: 'Apple GPU', isPhone: false, isTouch: true, highResTablet: true },
  pixel9: { renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', isPhone: true, isTouch: true },
  pixel10: { renderer: 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)', isPhone: true, isTouch: true },
});
/** The share of its pictures that a card loses which takes `ms` for one: the UHD 600's of the telemetry, near enough (a quarter at 15 ms, half at 22, three of four at 50). */
const lostAt = (ms) => Math.max(0, 1 - 11.3 / ms);

/**
 * A governor on a device whose card takes ms(level) for a picture, and minutes of motion under it, a look at the meter every half second.
 *   run(seconds)   goes on for so long, and gives the moves of the level in it: [the second, the level, the reason]
 *   rest(seconds)  draws nothing for so long
 * `tells`: the browser has a timer of the card (Firefox and WebKit have none), and the painter in sight asks it (`canTell`: or could). `by`: the meter's word. `held`: pictures lost whatever the
 * card takes, as a share: a clock held at 30 Hz loses half of them (`load`: the same in a record, for a share that changes on the way).
 */
function moving(device, ms, { tells = true, canTell = tells, by = 'shown', held = 0, load = { held }, isFluid = true, search = '' } = {}) {
  resetFlags();
  registerStandardKnobs();
  const st = { frames: 0, shown: 0, skips: 0, gpuShownSkips: 0, clockSkips: 0, lost: 0, by }, moves = [];
  let second = 0, reads = 0;
  const gov = createGovernor({ ...device, search, hash: '', onTierChange: (s) => moves.push([second, s.tier, s.reason]) });
  return {
    gov, moves,
    get reads() { return reads; },
    rest(seconds) { second += seconds; },
    /** The page is out of sight, or in sight again. */
    turned() { gov.resetWindow(1000 * second); },
    /** A new print: src/print-apply.js. */
    newPrint() { gov.resetForSwitch(); gov.resetWindow(1000 * second); gov.suppressMotionAdaptation(1500, 1000 * second); },
    run(seconds) {
      const from = moves.length;
      for (const end = second + seconds; second < end;) {
        second += 0.5;
        const card = ms(gov.tier), lost = Math.round(30 * Math.max(load.held, lostAt(card))), drawn = 30 - lost;
        // (late frames side by side are one run of the older count, which is why it says little of a card that is always late)
        const runs = lost ? Math.max(1, Math.min(lost, Math.round(drawn / 5))) : 0;
        st.frames += drawn; st.lost += lost; st.skips += runs; st.clockSkips += runs;
        if (by === 'shown') { st.shown += drawn; st.gpuShownSkips += runs; }
        gov.noteMotion(1000 * second, { workloadKey: 'a', hardMotion: true, isFluid });
        gov.sample(1000 * second, { stats: () => { reads++; return { ...st, cardMs: tells ? card : 0, canTell }; } }, { isFluid });
      }
      return moves.slice(from);
    },
  };
}
const levelsOf = (moves) => moves.map((m) => m[1]);

test('a small card that stays late at the last level of its class is given level 3, once the others have been tried, with a timer and without', () => {
  for (const [who, device, opts, start] of [
    ['a UHD 600', CARDS.uhd600, {}, 1],
    ['an HD Graphics in Firefox', CARDS.hdFirefox, { tells: false, by: 'clock' }, 1],
    ['a Mali-G78, which its class locks at level 2', CARDS.maliG78, {}, 2],
    ['an Adreno 650 in Firefox, locked there too', CARDS.adreno650Firefox, { tells: false, by: 'clock' }, 2],
    ['a tablet with a Mali-G615, whose class ends at level 1', CARDS.maliG615Tablet, {}, 0],
  ]) {
    // (levels 1 and 2 cost such a card the same; level 3 less than half)
    const m = moving(device, (level) => [60, 55, 55, 24][level], opts);
    assert.equal(m.gov.tier, start, who);
    const first = m.run(20);
    assert.deepEqual(levelsOf(first), [1, 2, 3].slice(start), `${who}: one level after the other: ${JSON.stringify(first)}`);
    assert.ok(first.at(-1)[0] <= 12 && first.at(-1)[2] === 'card-late', `${who}: ${JSON.stringify(first)}`);
    assert.equal(knob('fluid.drsScale'), 0.62, who);
    // still late, and no more to give: it stays there, for ten minutes and without a move
    assert.deepEqual(m.run(600), [], who);
    m.gov.dispose();
  }
  // four pictures a second are not enough for the ordinary rule, whose window wants twenty frames
  for (const opts of [{}, { tells: false, by: 'clock' }]) {
    const m = moving(CARDS.uhd600, (level) => [400, 260, 250, 110][level], opts);
    assert.deepEqual(levelsOf(m.run(20)), [2, 3], JSON.stringify([opts, m.moves]));
    m.gov.dispose();
  }
});

test('a print that is no fluid goes no lower than its class has for such prints, and under a finger level 3 has nothing for it', () => {
  for (const [device, isFluid, want] of [[CARDS.maliG78, false, 2], [CARDS.maliG78, true, 3], [CARDS.maliG615Tablet, false, 1], [CARDS.maliG615Tablet, true, 3], [CARDS.uhd600, false, 3], [CARDS.uhd600, true, 3]]) {
    const m = moving(device, () => 50, { isFluid });
    m.run(60);
    assert.equal(m.gov.tier, want, `${device.renderer}, ${isFluid ? 'a fluid' : 'no fluid'}`);
    m.gov.dispose();
  }
});

test('a card that has caught up at level 3 stays there, and gets level 2 back when it has room for it, or once in ever longer whiles where it does not tell', () => {
  // 25 ms at level 2, 11 at level 3: on time there, and with no room
  let m = moving(CARDS.uhd600, (level) => [60, 26, 25, 11][level]);
  assert.deepEqual(levelsOf(m.run(20)), [2, 3]);
  assert.deepEqual(m.run(600), []);
  m.gov.dispose();
  // a print that costs it little comes: level 2 again, not before twenty seconds of level 3, and there it stays
  let ms = [60, 26, 25, 11];
  m = moving(CARDS.uhd600, (level) => ms[level]);
  const at = m.run(20).at(-1)[0];
  ms = [12, 8, 7, 3];
  const back = m.run(300);
  assert.deepEqual(back[0].slice(1), [2, 'calm-recovery']);
  assert.ok(back[0][0] - at >= 20 && back[0][0] - at <= 40, JSON.stringify([at, back]));
  assert.ok(m.gov.tier <= 2 && back.every(([, level]) => level < 3), JSON.stringify(back));
  m.gov.dispose();
  // without a timer it can only be tried: each time it is late again, and stays at level 3 for twice as long
  m = moving(CARDS.hdFirefox, (level) => [60, 26, 25, 11][level], { tells: false, by: 'clock' });
  const moves = m.run(1200), given = moves.filter((x) => x[1] === 3).map((x) => x[0]), taken = moves.filter((x) => x[2] === 'calm-recovery').map((x) => x[0]);
  taken.forEach((t, i) => assert.ok(t - given[i] >= 20 * 2 ** i, `${i}: ${JSON.stringify(moves)}`));
  assert.ok(given.length >= 3 && given.length <= 7, `in twenty minutes: ${JSON.stringify(moves)}`);
  m.gov.dispose();
});

test('late pictures that are not the card\'s bring no level 3, or not for long', () => {
  // the card tells that it is quick: whatever is lost, it is not the picture's size
  for (const held of [0.2, 0.5, 0.8]) {
    const m = moving(CARDS.uhd600, () => 8, { held });
    assert.ok(m.run(300).every(([, level]) => level < 3), `${held} lost at 8 ms`);
    m.gov.dispose();
  }
  // it does not tell, and the clock is held at 30 Hz: half the pictures are lost at any level. The trial is over after four seconds,
  // and the next one comes later each time
  const m = moving(CARDS.hdFirefox, () => 5, { tells: false, by: 'clock', held: 0.5 });
  const moves = m.run(1200), tried = moves.filter((x) => x[1] === 3), undone = moves.filter((x) => x[2] === 'card-not-late');
  assert.ok(tried.length >= 2 && tried.length <= 7 && undone.length === tried.length, JSON.stringify(moves));
  tried.forEach((x, i) => assert.equal(undone[i][0] - x[0], 4, JSON.stringify(moves)));
  tried.slice(1).forEach((x, i) => assert.ok(x[0] - tried[i][0] >= 20 * 2 ** i, JSON.stringify(moves)));
  m.gov.dispose();
});

test('a desk that its card\'s name locks at level 0 gets the levels of an integrated card when the card itself is plainly late', () => {
  // an Arc in a laptop: 51 ms and more for the pixels of a large window
  let m = moving(CARDS.arc140T, (level) => [52, 24, 23, 10][level]);
  assert.deepEqual([m.gov.tier, m.gov.mode, m.gov.snapshot().gpuClass], [0, 'locked', 'desktop_high']);
  const moves = m.run(30);
  assert.deepEqual(moves[0].slice(1), [1, 'card-late']);
  assert.ok(moves[0][0] <= 5, JSON.stringify(moves));
  assert.deepEqual(levelsOf(moves), [1, 2, 3], 'and from there on it is a small card like any other');
  // (and as soon: levels 1 and 2 cost it the same, and in the telemetry the one who had such a card was gone after 19 s)
  assert.ok(moves[2][0] - moves[0][0] <= 5, JSON.stringify(moves));
  assert.deepEqual([m.gov.mode, m.gov.snapshot().gpuClass], ['auto', 'desktop_igpu']);
  assert.deepEqual(m.run(600), []);
  m.gov.dispose();
  // one that is late at level 0 alone stops at level 1, and has the lock back when it has room for all of it
  let ms = [40, 9, 9, 4];
  m = moving(CARDS.arc140T, (level) => ms[level]);
  assert.deepEqual(levelsOf(m.run(60)), [1]);
  ms = [9, 2, 2, 1];
  const back = m.run(60);
  assert.deepEqual([back.length, back[0].slice(1), m.gov.mode, m.gov.snapshot().gpuClass], [1, [0, 'calm-recovery'], 'locked', 'desktop_high']);
  m.gov.dispose();
  // a strong card in a busy machine keeps the lock: it tells that it is quick
  m = moving(CARDS.arc140T, () => 4, { held: 0.6 });
  assert.deepEqual(m.run(600), []);
  m.gov.dispose();
  // one that does not tell: a fifth of its pictures lost is no evidence, most of them is; and where the smaller picture is no less late,
  // it has the whole one back
  m = moving(CARDS.geforceFirefox, () => 5, { tells: false, by: 'clock', held: 0.2 });
  assert.deepEqual(m.run(600), []);
  m.gov.dispose();
  m = moving(CARDS.geforceFirefox, (level) => [60, 10, 10, 5][level], { tells: false, by: 'clock' });
  const kept = m.run(600), let1 = kept.filter((x) => x[1] === 1).map((x) => x[0]), back0 = kept.filter((x) => x[1] === 0).map((x) => x[0]);
  assert.ok(kept.every(([, level]) => level < 2) && let1.length >= 3 && let1.length <= 6, `level 0 is tried again, in ever longer whiles: ${JSON.stringify(kept)}`);
  back0.forEach((t, i) => assert.ok(t - let1[i] >= 20 * 2 ** i, JSON.stringify(kept)));
  m.gov.dispose();
  // (one that is still late with it goes on to level 3 when the trial of the first step is over)
  m = moving(CARDS.geforceFirefox, (level) => [90, 40, 40, 11][level], { tells: false, by: 'clock' });
  assert.deepEqual(levelsOf(m.run(18)), [1, 2, 3], JSON.stringify(m.moves));
  m.gov.dispose();
  m = moving(CARDS.geforceFirefox, () => 5, { tells: false, by: 'clock', held: 0.5 });
  const tried = m.run(600);
  assert.ok(tried.length >= 2 && tried.length <= 12, JSON.stringify(tried));
  assert.deepEqual(tried.filter((x) => x[1] === 0).map((x) => x[2]), tried.filter((x) => x[2] === 'card-late' && x[1] === 1).map(() => 'card-not-late'), JSON.stringify(tried));
  assert.equal(m.gov.tier, 0);
  m.gov.dispose();
});

test('a strong desk in Firefox that something else held up for a few seconds has its lock back, also where a new print came in between', () => {
  for (const [secs, isSwitched] of [[2, false], [3, false], [4, false], [6, false], [3, true], [6, true]]) {
    const busy = { held: 0.7 }, m = moving(CARDS.geforceFirefox, () => 3, { tells: false, by: 'clock', load: busy });
    const said = `${secs} s${isSwitched ? ', and a new print' : ''}`;
    assert.equal(m.run(secs)[0][1], 1, said);
    busy.held = 0;
    if (isSwitched) m.gov.resetForSwitch();
    m.run(60);
    assert.deepEqual([m.gov.tier, m.gov.mode, m.gov.snapshot().gpuClass], [0, 'locked', 'desktop_high'], `${said}: ${JSON.stringify(m.moves)}`);
    assert.deepEqual(m.run(600), [], said);
    m.gov.dispose();
  }
});

test('what was late while a trial had to wait, or before the page was out of sight, is not held against a card that has been on time since', () => {
  for (const [who, card] of [['a strong desk', CARDS.geforceFirefox], ['an integrated card', CARDS.hdFirefox]]) {
    // half of the pictures are lost at any level: the trial is over after four seconds. It goes on for eleven seconds more, and is over
    const load = { held: 0.5 }, m = moving(card, () => 5, { tells: false, by: 'clock', load });
    while (!m.moves.some((x) => x[2] === 'card-not-late')) { assert.ok(m.moves.length < 9, who); m.run(0.5); }
    m.run(11);
    load.held = 0;
    assert.deepEqual(m.run(60).filter((x) => x[2] === 'card-late'), [], `${who}: ${JSON.stringify(m.moves)}`);
    m.gov.dispose();
  }
  // a second and a half before the tab is left for ten minutes, and half a second after: not two seconds of a card that stays late
  const load = { held: 0.8 }, m = moving(CARDS.geforceFirefox, () => 5, { tells: false, by: 'clock', load });
  m.run(1.5); m.turned(); m.rest(600); m.turned();
  load.held = 0; m.run(1);
  load.held = 0.8; m.run(0.5);
  assert.deepEqual(m.moves, []);
  m.gov.dispose();
});

test('a strong desk has its lock back after a new print in the middle of a trial', () => {
  // (a clock held at 30 Hz: the trial would have shown that it is not the card)
  const m = moving(CARDS.geforceFirefox, () => 5, { tells: false, by: 'clock', held: 0.5 });
  while (!m.moves.length) m.run(0.5);
  m.run(1); m.newPrint();
  assert.deepEqual([m.gov.tier, m.gov.mode, m.gov.snapshot().gpuClass], [0, 'locked', 'desktop_high'], JSON.stringify(m.moves));
  m.gov.dispose();
});

test('a desk that was let go and is in time at level 2 alone stays there after two visits: its level does not go up and down under a print', () => {
  // ("I don't want to have these sharp transitions between qualities while I'm looking at the picture", his note of Mon 7 Dec 2026)
  for (const [who, card, tells] of [['an Arc in Firefox', CARDS.arcFirefox, false], ['an Arc 140T in Chrome', CARDS.arc140T, true]]) for (const table of [[60, 14, 10, 5], [60, 16, 11, 5], [60, 13, 9, 5]]) {
    let ms = table;
    const m = moving(card, (level) => ms[level], { tells, by: tells ? 'shown' : 'clock' });
    m.run(600);
    assert.ok(m.moves.length <= 4 && m.gov.tier === 2, `${who}, ${table}: ${m.moves.length} moves in ten minutes, ${JSON.stringify(m.moves.slice(0, 9))}`);
    // the next print begins anew, and one that costs the card little gives it back its lock
    ms = [2.2, 1, 1, 1];
    m.newPrint(); m.run(120);
    assert.deepEqual([m.gov.tier, m.gov.mode], [0, 'locked'], `${who}, ${table}: ${JSON.stringify(m.moves)}`);
    m.gov.dispose();
  }
});

test('a strong desk keeps its lock in Chrome where the painter in sight does not ask the card for its time', () => {
  // (the Clocks, the Ripples, a figure alone: two and a half seconds of something else in the machine let such a desk go)
  const load = { held: 0.5 }, m = moving(CARDS.arc140T, () => 4, { tells: false, canTell: true, by: 'handover', load });
  m.run(10);
  assert.deepEqual(m.moves, []);
  m.gov.dispose();
});

test('his own devices get no other level past their class, however many pictures they lose; and the laptop none at all', () => {
  // (what they get where the card itself is late: test/governor-softer.test.js. Lost pictures alone are no word of the card's)
  for (const name of ['m5Chrome', 'm5Safari', 'ipad', 'pixel9', 'pixel10']) for (const tells of [true, false]) {
    const m = moving(CARDS[name], () => 60, { tells, by: name === 'ipad' || name === 'm5Safari' ? 'handover' : 'shown' });
    const moves = m.run(600);
    assert.ok(moves.every(([, level, why]) => level <= 2 && why !== 'card-late'), `${name}: ${JSON.stringify(moves)}`);
    assert.equal(m.gov.snapshot().softer, 0, name);
    if (/^m5/.test(name)) assert.deepEqual([moves.length, m.gov.tier, m.gov.mode], [0, 0, 'locked'], name);
    m.gov.dispose();
  }
});

test('a new print or surface gives a card at level 3 the level above, and it shows in less time whether that is too much again; a level held by hand stays', () => {
  const m = moving(CARDS.uhd600, (level) => [60, 26, 25, 11][level]);
  const first = m.run(20), at2 = first.find((x) => x[1] === 2)[0], at3 = first.find((x) => x[1] === 3)[0];
  assert.equal(m.gov.resetForSwitch(), true);
  assert.deepEqual([m.gov.tier, m.gov.mode, m.gov.snapshot().reason], [2, 'auto', 'switch-reset']);
  const again = m.run(20);
  assert.deepEqual(levelsOf(again), [3], JSON.stringify(again));
  assert.ok(again[0][0] - 20 < at3 - at2, JSON.stringify([first, again]));
  m.gov.dispose();
  // (and as the page asks for it, print-apply.js: a window begun again and a second and a half of peace come with the new print)
  for (const [card, tells] of [[CARDS.uhd600, true], [CARDS.hdFirefox, false]]) {
    const late = moving(card, (level) => [110, 55, 55, 21][level], { tells, by: tells ? 'shown' : 'clock' });
    late.run(120); late.newPrint();
    assert.equal(late.gov.tier, 2);
    assert.deepEqual(late.run(2.5).map(([at, level]) => [at, level]), [[122.5, 3]], JSON.stringify(late.moves));
    late.gov.dispose();
  }
  // (the last level of its class, that is: a card that its class locks at level 2 is locked there as before, and a tablet's ends at 1)
  for (const [device, tier, mode] of [[CARDS.maliG78, 2, 'locked'], [CARDS.maliG615Tablet, 1, 'auto']]) {
    const low = moving(device, (level) => [60, 26, 25, 11][level]);
    assert.equal(low.run(20).at(-1)[1], 3);
    low.gov.resetForSwitch();
    assert.deepEqual([low.gov.tier, low.gov.mode], [tier, mode]);
    low.gov.dispose();
  }
  for (const tier of [0, 1, 2, 3]) {
    const held = moving(CARDS.uhd600, () => 60, { search: `?tier=${tier}` });
    held.run(120);
    held.gov.resetForSwitch();
    assert.deepEqual([held.gov.tier, held.gov.mode, held.moves.length], [tier, 'manual', 0]);
    held.gov.dispose();
  }
});
