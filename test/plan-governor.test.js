// The proof of lane Q (the governor): every lever of ../src/plan-governor.js against its old lines
// (./legacy/plan-governor.mjs), which are git's at df5c945. The steps: the head of tools/lib/plan-proof.mjs.
// What that proof does not see (whether src/governor.js hands each lever what the old lines read, at the moment they
// read it, and uses the answer as they did): the engine's twin at the foot of this file, the GL tape
// (tools/plan-tape.mjs), golden frames, and the governor's own unit tests, test/governor.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as plan from '../src/plan-governor.js';
import * as legacy from './legacy/plan-governor.mjs';
import { proveLevers, freeOf, repoOf, hasCommit, seeded } from '../tools/lib/plan-proof.mjs';
import { createGovernor } from '../src/governor.js';
import { setFlags, resetFlags } from '../src/flags.js';

// The old lines read the class as gpuInfo.gpuClass, a field of the profile classifyGpu gave. Where they read the class
// alone of it, the cell's profile is a record of the view's class.
const withProfileClass = (dev, s) => ({ ...freeOf(dev, s), gpuInfo: { gpuClass: dev.gpuClass } });
// And they read the touch as effectiveIsTouch(), the governor's touch with a touch that lasts: the view's touch flag.
const withTouchCall = (dev, s) => ({ ...withProfileClass(dev, s), effectiveIsTouch: () => dev.isTouch });

// The spoilings of the plan that change nothing (node tools/plan-mutate.mjs src/plan-governor.js), each by its id,
// with the reason.
export const CHANGES_NOTHING = {
  // tierPreset's default phone flag: levelLevers hands it the view's, which is a boolean in every view; and no other
  // caller leaves the flag out with a base that is no positive number (test/governor.test.js asks tierPreset(1),
  // tierPreset(2) and tierPreset(tier) with the default base, 14, which is positive and so decides alone).
  'tierPreset: false -> true #1': 'the default isPhone = false is never taken: levelLevers hands tierPreset dev.isPhone, a boolean in every view, and where the default is taken (a caller that gives no flag) the base 14 is positive and decides alone',
  // anticipatedTier: the hint's fallback stands under Math.max(1, …) (the lever's `odd` says so).
  'anticipatedTier: 1 -> 0 #2': 'the fallback of `ctx.hardTier || 1` stands under Math.max(1, …): a hint that is missing, 0 or NaN falls back to 0 or to 1, and Math.max gives 1 either way; a hint that is truthy is taken as it is by both',
};

// levelLevers has a fourth level since Wed 23 Dec 2026 (his ask of that day about the pictures lost: src/plan-late.js
// says who is ever given it). The old lines knew three and gave 3 what they give 0; it is level 2 now, with a smaller
// picture of the fluid. Levels 0 to 2 stay under the old lines, which are untouched.
const levelLeversUpdated = (cell) => (cell.tier === 3 ? { ...legacy.levelLevers({ ...cell, tier: 2 }), 'fluid.drsScale': 0.62 } : legacy.levelLevers(cell));
// An iPad gets no level on speed alone since Mon 28 Dec 2026 (src/plan-governor.js, anticipatedTier, says why): there the old lines are
// asked as if the page had called no motion hard. Every other class stays under them.
const anticipatedTierUpdated = (cell) => legacy.anticipatedTier(cell.gpuInfo.gpuClass === 'tablet_high' ? { ...cell, hardHint: false } : cell);

proveLevers(test, {
  plan,
  legacy: { ...legacy, levelLevers: levelLeversUpdated, anticipatedTier: anticipatedTierUpdated },
  planFile: new URL('../src/plan-governor.js', import.meta.url),
  legacyFile: new URL('./legacy/plan-governor.mjs', import.meta.url),
  free: {
    reasons: withProfileClass,
    releaseReason: withProfileClass,
    skipEvidence: withTouchCall,
    anticipatedTier: withTouchCall,
  },
});

// ---- the engine's twin ---------------------------------------------------------------------------------------------
//
// The proof above holds each lever to its old lines; it does not see the engine that calls them. And the governor's
// own unit tests do not see all of that: on a scratch copy of this lane's tree, src/governor.js with the base of the
// pressure solver's turns left out of levelLevers' record, the caller's reason left out of reasons', the release's
// reason left out, the other phone flag handed to baseIters, or its view not made again after its class changed,
// passes test/governor.test.js (the lane's report, S/reports/lever-governor.build.md, "Spoilings of the engine"). So
// here the governor as it stood when this lane began (ENGINE_BASE, read from git) and the governor as it stands are made
// alike on a list of devices and told the same things, in a seeded walk of the calls the page makes: a sample of a
// scripted skip meter under each of its three words (the reset of its counts too), a motion with and without a hard
// hint, a print that is no fluid, a rest, a touch, a card that answers late, a level held and let go, a switch, the
// flag; and his own devices once more, with most of their pictures lost. At every step the two answer alike: what the
// call returns (or how it throws), the level and the mode, every patch of knobs and every call of onTierChange in
// order, and every seventh step the whole snapshot. Skipped, and said, where git has no ENGINE_BASE (a scratch copy of
// the tree, PLAN_PROOF_NO_GIT).

/** The commit this lane began at: the governor before any lever left it. */
const ENGINE_BASE = '7f98e7a';
const TWIN_SEED = 20261213, TWIN_STEPS = 700;

/**
 * What was changed on purpose since, made in the old text too, so that all the rest is still held to it: [the old lines, the new].
 * Mon 28 Dec 2026: an iPad gets no level on speed alone, and a rest does not make a view a hard one (docs/reports/fixes-that-wait/
 * quality-controllers.md, qc-2 and qc-9; test/governor.test.js holds both).
 */
const CHANGED_SINCE = [
  ['const predicted = (hardHint && (isPhone', "const predicted = (hardHint && gpuInfo.gpuClass !== 'tablet_high' && (isPhone"],
  ['\n    recordWorkloadTier();\n    tier = gpuInfo.floorTier;\n', '\n    tier = gpuInfo.floorTier;\n'],
];
/** What a snapshot says that it did not then: how soft the picture of a late card is (src/governor-softer.js), which is not at all here, where the meter has no word of the card's. */
const asThen = ({ softer, size, ...snap }) => { assert.ok(!softer && !(size < 1)); return snap; };

/** The governor of ENGINE_BASE, loaded beside today's modules: { module } or { why } where it cannot be. */
async function governorOfEngineBase() {
  if (process.env.PLAN_PROOF_NO_GIT) return { why: 'PLAN_PROOF_NO_GIT is set' };
  const repo = repoOf(fileURLToPath(import.meta.url));
  if (!repo || !hasCommit(repo, ENGINE_BASE)) return { why: `git has no commit ${ENGINE_BASE} here` };
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
  const r = spawnSync('git', ['-C', repo, 'show', `${ENGINE_BASE}:src/governor.js`], { encoding: 'utf8', env, maxBuffer: 1 << 24 });
  if (r.status !== 0) return { why: `git show ${ENGINE_BASE}:src/governor.js failed` };
  // (its imports made absolute: the two share today's flags, knobs and device profile, so one flag rules both)
  let text = r.stdout.replace(/from '\.\/([\w.-]+\.js)'/g, (_, name) => `from '${new URL(`../src/${name}`, import.meta.url).href}'`);
  for (const [was, now] of CHANGED_SINCE) { assert.equal(text.split(was).length, 2, `the old governor has it once: ${was}`); text = text.replace(was, () => now); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-governor-engine-base-'));
  try {
    const file = path.join(dir, 'governor.mjs');
    fs.writeFileSync(file, text);
    return { module: await import(pathToFileURL(file).href) };
  } catch (e) {
    return { why: `the governor of ${ENGINE_BASE} does not load beside today's modules: ${e.message}` };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const TWIN_CARDS = Object.freeze({
  m4: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)',
  nvidia: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11 vs_5_0 ps_5_0, D3D11)',
  igpu: 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)',
  maliLow: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)',
  maliMid: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
  powerVrD: 'PowerVR D-Series DXT-48-1536',
  appleGpu: 'Apple GPU',
});
// The devices: what createGovernor is given (beside the knobs, the clock and onTierChange). `late`: no card at first, and
// a context that names this card from step `lateAt` on (the late probe: at step 2 before any level changed, at step 40
// after). `noDef`: the knobs say no base of the pressure solver's turns (so the fallback by the phone flag is taken
// where no base is given). `noCusp`: no cadence knob.
const TWIN_DEVICES = [
  { id: 'desk, Apple M4', opts: { renderer: TWIN_CARDS.m4, isPhone: false, isTouch: false } },
  { id: 'desk, a card of its own', opts: { renderer: TWIN_CARDS.nvidia, isPhone: false, isTouch: false } },
  { id: 'desk, an integrated card, base 12', opts: { renderer: TWIN_CARDS.igpu, isPhone: false, isTouch: false, baseIters: 12 } },
  { id: 'desk, an integrated card that answers late', opts: { isPhone: false, isTouch: false }, late: TWIN_CARDS.igpu, lateAt: 2 },
  { id: 'desk, an integrated card that answers later', opts: { isPhone: false, isTouch: false }, late: TWIN_CARDS.igpu, lateAt: 40 },
  { id: 'desk, a card that answers late, no base anywhere', opts: { isPhone: false, isTouch: false }, late: TWIN_CARDS.nvidia, lateAt: 2, noDef: true },
  { id: 'desk, an integrated card, no cadence knob', opts: { renderer: TWIN_CARDS.igpu, isPhone: false, isTouch: false }, noCusp: true },
  { id: 'tablet, iPad', opts: { renderer: TWIN_CARDS.appleGpu, isPhone: false, isTouch: true, highResTablet: true } },
  { id: 'tablet, Mali, base 12', opts: { renderer: TWIN_CARDS.maliMid, isPhone: false, isTouch: true, baseIters: 12 } },
  { id: 'tablet, Mali, no base anywhere', opts: { renderer: TWIN_CARDS.maliMid, isPhone: false, isTouch: true }, noDef: true },
  { id: 'phone, Mali-G715', opts: { renderer: TWIN_CARDS.maliMid, isPhone: true, isTouch: true } },
  { id: 'phone, Mali-G715, base 12', opts: { renderer: TWIN_CARDS.maliMid, isPhone: true, isTouch: true, baseIters: 12 } },
  { id: 'phone, Mali-G715, no base anywhere', opts: { renderer: TWIN_CARDS.maliMid, isPhone: true, isTouch: true }, noDef: true },
  { id: 'phone, Mali-G78', opts: { renderer: TWIN_CARDS.maliLow, isPhone: true, isTouch: true } },
  { id: 'phone, PowerVR D, base 12', opts: { renderer: TWIN_CARDS.powerVrD, isPhone: true, isTouch: true, baseIters: 12 } },
  { id: 'phone, PowerVR D that answers late', opts: { isPhone: true, isTouch: true }, late: TWIN_CARDS.powerVrD, lateAt: 2 },
  { id: 'phone, a level held in the address', opts: { renderer: TWIN_CARDS.maliMid, isPhone: true, isTouch: true, search: '?tier=2' } },
  // His own (`his`): the laptop in Chrome and in Safari, the iPads, the two Pixels. A card that stays late is given something past its
  // class since Wed 23 Dec 2026 (src/plan-late.js), and theirs a softer picture since Mon 28 Dec, by the card's own word alone: here their
  // meter has none of it. It says that most of their pictures are lost and that the card takes long, and they get what the governor gave
  // them before
  { id: 'his laptop, Chrome', his: true, opts: { renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', isPhone: false, isTouch: false } },
  { id: 'his laptop, Safari', his: true, opts: { renderer: TWIN_CARDS.appleGpu, isPhone: false, isTouch: false } },
  { id: 'his iPads', his: true, opts: { renderer: TWIN_CARDS.appleGpu, isPhone: false, isTouch: true, highResTablet: true } },
  { id: 'his Pixel 9', his: true, opts: { renderer: TWIN_CARDS.maliMid, isPhone: true, isTouch: true } },
  { id: 'his Pixel 10', his: true, opts: { renderer: TWIN_CARDS.powerVrD, isPhone: true, isTouch: true } },
];

/** A WebGL context that names a card, and nothing more: what the governor's probe asks of one. */
const glNaming = (renderer) => ({
  RENDERER: 0x1f01, MAX_TEXTURE_SIZE: 0x0d33,
  isContextLost: () => false,
  getExtension: (name) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null),
  getParameter: (q) => (q === 0x9246 ? renderer : (q === 0x0d33 ? 16384 : null)),
});

/** One governor of a device, with its own log of what it asked of the knobs and told onTierChange. */
function twinOf(create, device, clock, cardReady) {
  const log = [];
  const knobs = {
    knobDefs: () => ({
      ...(device.noDef ? null : { 'fluid.pressureIters': { def: 11 } }),
      ...(device.noCusp ? null : { 'fluid.cuspCadence': { def: 'auto' } }),
    }),
    setKnobs: (patch) => { log.push(['knobs', { ...patch }]); },
    setKnob: (name, value) => { log.push(['knob', name, value]); },
  };
  const gov = create({
    search: '', hash: '', ...device.opts, knobs, now: () => clock.t,
    ...(device.late ? { getGl: () => (cardReady() ? glNaming(device.late) : null) } : null),
    onTierChange: (snap) => { log.push(['tierChange', asThen(snap)]); },
  });
  return { gov, log };
}

const outcomeOf = (fn) => { try { const value = fn(); return { value: value?.gpuClass ? asThen(value) : value }; } catch (e) { return { error: `${e.constructor.name}: ${e.message}` }; } };

test('the engine\'s twin: src/governor.js answers as it did before the levers left it, over a seeded walk of the page\'s calls', async (t) => {
  const engineBase = await governorOfEngineBase();
  if (!engineBase.module) { t.skip(`THE ENGINE'S TWIN WAS NOT RUN: ${engineBase.why}`); return; }
  const before = engineBase.module.createGovernor;
  const seen = new Map(), reasons = new Set();
  let steps = 0, patches = 0;
  resetFlags();
  try {
    TWIN_DEVICES.forEach((device, di) => {
      const rnd = seeded(TWIN_SEED + di), pick = (xs) => xs[Math.floor(rnd() * xs.length)];
      const clock = { t: 1000 };
      let ready = false;
      const a = twinOf(before, device, clock, () => ready), b = twinOf(createGovernor, device, clock, () => ready);
      const stats = { frames: 0, shown: 0, skips: 0, inTimeSkips: 0, gpuShownSkips: 0, clockSkips: 0, by: pick(['shown', 'handover', 'clock']) };
      let logged = 0, lost = 0;
      try {
        // (as made: the level the device starts at, and what it asked of the knobs to get there)
        assert.deepEqual(b.log, a.log, `${device.id}, as made: the knobs patched`);
        logged = a.log.length;
        const made = a.gov.snapshot();
        assert.deepEqual(asThen(b.gov.snapshot()), made, `${device.id}, as made: the snapshot`);
        reasons.add(made.reason);
        for (let step = 0; step < TWIN_STEPS; step++) {
          // (every other stretch of 150 steps is calm, so that the calm step up is reached: the level let go, then one
          // sample with a tenth of its frames late, which steps it down once, then calm samples half a second apart)
          const calm = Math.floor(step / 150) % 2 === 1, k = step % 150;
          clock.t += calm ? 500 + Math.floor(rnd() * 300) : (rnd() < 0.1 ? 3000 + Math.floor(rnd() * 20000) : 100 + Math.floor(rnd() * 600));
          if (device.late && step === device.lateAt) ready = true;
          const r = calm ? (k === 0 ? 0.88 : 0) : rnd(), ts = clock.t;
          let name, call;
          if (r < 0.45) {
            const frames = calm ? 30 : Math.floor(rnd() * 40);
            stats.frames += frames;
            stats.shown += calm || rnd() < 0.7 ? frames : Math.floor(rnd() * 60);
            const late = calm ? (k === 1 ? 3 : 0) : Math.floor(rnd() * 8);
            stats.skips += calm ? late : Math.floor(rnd() * 12);
            stats.clockSkips += calm ? late : (rnd() < 0.5 ? 0 : Math.floor(rnd() * 8));
            stats.inTimeSkips += late;
            stats.gpuShownSkips += calm || rnd() < 0.8 ? late : 0;
            if (!calm && rnd() < 0.05) stats.by = pick(['shown', 'handover', 'clock']);
            if (!calm && rnd() < 0.02) Object.assign(stats, { frames: 0, shown: 0, skips: 0, inTimeSkips: 0, gpuShownSkips: 0, clockSkips: 0 });
            const said = { ...stats }, isFluid = rnd() < 0.6;
            name = `sample ${said.by} ${isFluid ? 'fluid' : 'no fluid'}`;
            if (device.his) Object.assign(said, { lost: lost += Math.floor(rnd() * 60), cardMs: pick([0, 0, 9, 30, 90]) });
            // (a level that the class locks was never looked at. Since Wed 23 Dec 2026 it is, where something lies past the class for a
            // card that stays late, src/plan-late.js, and on his own devices since Mon 28 Dec: so a locked governor is handed no meter
            // here, and test/governor.test.js and test/governor-softer.test.js have what it makes of one)
            call = (g) => g.sample(ts, g.mode === 'locked' ? null : said, { isFluid });
          } else if (r < 0.7) {
            const ctx = rnd() < 0.03 ? null : {
              workloadKey: pick(['a', 'b', 'c']), hardMotion: rnd() < 0.5, isFluid: pick([true, false, false, undefined]), playing: rnd() < 0.3,
              ...(rnd() < 0.5 ? { hardTier: pick([0, 1, 2, 2, 3]) } : null),
            };
            name = `noteMotion ${JSON.stringify(ctx)}`;
            call = (g) => g.noteMotion(ts, ctx);
          } else if (r < 0.8) {
            const force = rnd() < 0.1;
            name = `noteRest${force ? ' force' : ''}`;
            call = (g) => g.noteRest(ts, force ? { force: true } : undefined);
          } else if (r < 0.86) {
            const on = rnd() < 0.5;
            name = `noteTouchActive ${on}`;
            call = (g) => g.noteTouchActive(on);
          } else if (r < 0.9) {
            const v = calm ? 'auto' : pick([0, 1, 2, 'auto', 'auto', 'x']);
            name = `setTier ${v}`;
            call = (g) => g.setTier(v);
          } else if (r < 0.92) {
            const card = device.his ? device.opts.renderer : pick(Object.values(TWIN_CARDS));
            name = `reclassify ${card}`;
            call = (g) => g.reclassify(card);
          } else if (r < 0.95) {
            name = 'resetForSwitch';
            call = (g) => g.resetForSwitch();
          } else if (r < 0.97) {
            const ms = pick([0, 1200, 1500]);
            name = `suppressMotionAdaptation ${ms}`;
            call = (g) => g.suppressMotionAdaptation(ms, ts);
          } else if (r < 0.985) {
            name = 'resetWindow';
            call = (g) => g.resetWindow(ts);
          } else {
            const on = rnd() < 0.5;
            name = `flag ${on}`;
            call = null;
            setFlags({ 'perf.governor': on });
          }
          const where = `${device.id}, step ${step} (${name})`;
          if (call) assert.deepEqual(outcomeOf(() => call(b.gov)), outcomeOf(() => call(a.gov)), `${where}: what the call gives`);
          assert.deepEqual([b.gov.tier, b.gov.mode], [a.gov.tier, a.gov.mode], `${where}: the level and the mode`);
          assert.deepEqual(b.log.slice(logged), a.log.slice(logged), `${where}: the knobs patched and onTierChange told`);
          assert.equal(b.log.length, a.log.length, `${where}: as many patches and changes`);
          for (const [what] of a.log.slice(logged)) if (what !== 'tierChange') patches++;
          logged = a.log.length;
          if (step % 7 === 6) {
            const snap = a.gov.snapshot();
            assert.deepEqual(asThen(b.gov.snapshot()), snap, `${where}: the snapshot`);
            reasons.add(snap.reason);
          }
          seen.set(name.split(' ')[0], (seen.get(name.split(' ')[0]) || 0) + 1);
          steps++;
        }
        const last = a.gov.snapshot();
        assert.deepEqual(asThen(b.gov.snapshot()), last, `${device.id}: the last snapshot`);
        reasons.add(last.reason);
        for (const [, snap] of a.log.filter(([what]) => what === 'tierChange')) reasons.add(snap.reason);
      } finally {
        a.gov.dispose();
        b.gov.dispose();
        resetFlags();
      }
    });
  } finally {
    resetFlags();
  }
  t.diagnostic(`${TWIN_DEVICES.length} devices, ${steps} steps (seed ${TWIN_SEED}): ${[...seen].map(([k, n]) => `${k} ${n}`).join(', ')}; ${patches} patches of knobs; the reasons seen: ${[...reasons].sort().join(', ')}`);
});
