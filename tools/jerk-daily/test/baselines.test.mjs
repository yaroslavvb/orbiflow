// Tests for lib/baselines.mjs, on episodes made here (the slim shape of lib/telemetry.mjs; every number invented).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, dayBounds } from '../lib/day.mjs';
import { countedSkips, viewKey } from '../lib/telemetry.mjs';
import {
  motionOf, computeBaselines, caughtJerk, barFor, MOTIONS, ACT_MOTION, JERK_ANOMALIES, STANDOUT, MIN_N, BASELINE_MIN_FRAMES,
} from '../lib/baselines.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const config = loadConfig(join(ROOT, 'config.json'), join(ROOT, 'fixtures', 'no-such-private-config.json'));
const T0 = dayBounds('2026-12-10', config).fromMs + 6 * 3600000; // 09:00 his time

const DEVS = {
  m5: { dev: 'macOS 26 · Chrome 158 · M5 Max', by: 'handover' },
  ipad: { dev: 'iPad · Chrome 158 · GPU', by: 'handover' },
  pixel10: { dev: 'Pixel 10 Pro XL · Chrome 158 · PowerVR D-Series DXT-48-1536', by: 'shown' },
  other: { dev: 'Windows 19 · Chrome 158 · GPU', by: 'handover' },
};
let autoId = 1;
function mk(o = {}) {
  const devKey = o.devKey ?? 'm5';
  const act = o.act ?? 'drag';
  const ep = {
    id: o.id ?? autoId++, ts: T0 + Math.round((o.min ?? 0) * 60000), dur: o.dur ?? 10000,
    dev: DEVS[devKey]?.dev ?? devKey, devId: `dev_fixture_${devKey}`, devKey, vp: '',
    app: 'cut', host: o.host ?? 'github-pages', build: 'b1d0a11', sig: o.sig ?? '3333', print: 'jets', chart: 'disc', view: '',
    act, acts: o.acts ?? (act ? [act] : []), frames: o.frames ?? 1000, skips: o.skips ?? 0, counted: 0, pops: 0, popKinds: {},
    by: o.by ?? DEVS[devKey]?.by ?? 'handover', skipBy: {}, causes: {}, anom: o.anom ?? [], reason: o.reason ?? 'burst',
    focused: true, framed: false, hidden: !!o.hidden, sleep: !!o.sleep, tailSkips: o.tailSkips ?? 0,
    sess: o.sess ?? `s_${devKey}`, playing: !!o.playing, url: '',
  };
  if (o.attended !== undefined) ep.attended = o.attended;
  ep.view = viewKey(ep);
  ep.counted = countedSkips(ep, config).counted;
  return ep;
}
// n attended episodes of one motion with k = 0..n-1 skips per 1000 frames: rates 0, 1, ..., n-1
const ladder = (n, o = {}) => Array.from({ length: n }, (_, k) => mk({ ...o, skips: k, frames: 1000, attended: true, min: (o.min ?? 0) + k }));

// ---------------------------------------------------------------------------------------------------------------
// motionOf

test('motionOf: the coverage lens\'s action families, by the main act', () => {
  const m = (act, extra = {}) => motionOf({ act, frames: 600, ...extra });
  assert.deepEqual(['drag', 'turn'].map((a) => m(a)), ['drag', 'drag']);
  assert.deepEqual(['play', 'play-gen'].map((a) => m(a)), ['play', 'play']);
  assert.equal(m('ambient'), 'ambient');
  assert.deepEqual(['wheel', 'zoom'].map((a) => m(a)), ['wheel', 'wheel']);
  assert.equal(m('zoom-pinch'), 'pinch');
  assert.deepEqual(['print-menu', 'catalog', 'tab', 'view', 'centre', 'marks'].map((a) => m(a)), Array(6).fill('switch'));
  assert.deepEqual(['surface-drag', 'surface-turn'].map((a) => m(a)), ['surface', 'surface']);
  assert.equal(m('paint'), 'paint');
  assert.deepEqual(['slide', 'visc', 'multiscale'].map((a) => m(a)), ['slider', 'slider', 'slider']);
  assert.deepEqual(['unfold', 'zip', 'book-step', 'decompose'].map((a) => m(a)), Array(4).fill('unfold'));
  assert.deepEqual(['tab-return', 'tab-return-reload', 'idle-wake', 'idle-sleep', 'load', 'fullscreen', 'info', 'views-note', 'dead-click']
    .map((a) => m(a)), Array(9).fill('lifecycle'));
  assert.equal(m(''), 'ambient', 'no act, but it drew');
  assert.equal(m('', { frames: 0 }), 'lifecycle', 'no act and nothing drawn');
  assert.equal(m('', { playing: true }), 'play', 'an older build\'s Play');
  assert.equal(m('a-control-added-later'), 'switch');
  assert.equal(motionOf({ primaryAction: 'zoom-pinch' }), 'pinch', 'a raw row');
  assert.equal(motionOf(null), 'lifecycle');
  for (const v of Object.values(ACT_MOTION)) assert.ok(MOTIONS.includes(v), `${v} is a motion`);
  assert.equal(MOTIONS.length, 11);
});

// ---------------------------------------------------------------------------------------------------------------
// computeBaselines

test('computeBaselines: p50 and p75 of single attended episodes\' counted rates, per device and motion, and over all', () => {
  const eps = [
    ...ladder(20, { act: 'drag' }), // rates 0..19
    ...ladder(4, { act: 'zoom', min: 100 }).map((e, i) => ({ ...e, skips: 10 * (i + 1), counted: 10 * (i + 1) })), // 10, 20, 30, 40
  ];
  const b = computeBaselines(eps, config);
  assert.deepEqual(Object.keys(b), ['m5']);
  assert.deepEqual(b.m5.drag, { p50: 10, p75: 15, n: 20, basis: 'handover' }, 'the values at floor(0.5·n) and floor(0.75·n), as the perf lens');
  assert.deepEqual(b.m5.wheel, { p50: 30, p75: 40, n: 4, basis: 'handover' });
  assert.deepEqual(b.m5.all, { p50: 11, p75: 17, n: 24, basis: 'handover' }, '0–9, 10, 10, 11–19, 20, 30, 40');
  assert.equal(BASELINE_MIN_FRAMES, 100);
});

test('computeBaselines leaves out the unattended, short episodes, episodes set apart whole, and other people\'s devices', () => {
  const eps = [
    ...ladder(10, { act: 'drag' }),
    mk({ act: 'play', skips: 90, frames: 1000, attended: false }), // left playing
    mk({ act: 'drag', skips: 9, frames: 90, attended: true }), // under 100 frames
    mk({ act: 'drag', skips: 50, frames: 1000, attended: true, sleep: true }), // asleep
    mk({ act: 'drag', skips: 50, frames: 1000, attended: true, host: 'local' }), // a lab run
    mk({ act: 'drag', skips: 50, frames: 1000, attended: true, devKey: 'other' }),
  ];
  const b = computeBaselines(eps, config);
  assert.deepEqual(Object.keys(b), ['m5']);
  assert.deepEqual(b.m5.drag, { p50: 5, p75: 7, n: 10, basis: 'handover' });
  assert.equal(b.m5.play, undefined);
  // counted skips: the last second before hiding is set apart
  const hid = computeBaselines([mk({ act: 'drag', skips: 10, tailSkips: 4, hidden: true, reason: 'hidden', frames: 1000, attended: true })], config);
  assert.equal(hid.m5.drag.p50, 6);
});

test('computeBaselines annotates who was watching when the episodes do not say, on copies', () => {
  const eps = [mk({ id: 1, act: 'drag', skips: 4, frames: 1000, min: 0 }), mk({ id: 2, act: 'play', skips: 8, frames: 1000, min: 0.5 }),
    mk({ id: 3, act: 'play', skips: 30, frames: 1000, min: 30 })];
  const b = computeBaselines(eps, config);
  assert.deepEqual(b.m5.all, { p50: 8, p75: 8, n: 2, basis: 'handover' }, 'the drag and the Play half a minute after it; not the Play half an hour on');
  assert.equal(eps[0].attended, undefined, 'its input untouched');
  const given = computeBaselines(eps.map((e) => ({ ...e, attended: true })), config);
  assert.equal(given.m5.all.n, 3, 'flags it is given are kept');
  assert.deepEqual(computeBaselines([], config), {});
  assert.deepEqual(computeBaselines(null), {});
});

test('computeBaselines keeps one basis per device: the newest episode\'s', () => {
  const eps = [
    ...ladder(12, { devKey: 'pixel10', act: 'drag', by: 'handover', min: 0 }).map((e) => ({ ...e, skips: e.skips + 50, counted: e.counted + 50 })),
    ...ladder(10, { devKey: 'pixel10', act: 'drag', by: 'shown', min: 60 }),
  ];
  const b = computeBaselines(eps, config);
  assert.deepEqual(b.pixel10.drag, { p50: 5, p75: 7, n: 10, basis: 'shown' }, 'the older handover episodes left out');
});

// ---------------------------------------------------------------------------------------------------------------
// barFor

test('barFor: the motion\'s p75 when it has MIN_N episodes, else the device\'s over all, never under 10; a basis mismatch gets the floor', () => {
  const b = { m5: { drag: { p50: 8, p75: 14, n: 30, basis: 'handover' }, pinch: { p50: 30, p75: 60, n: 3, basis: 'handover' },
    play: { p50: 1, p75: 3, n: 40, basis: 'handover' }, all: { p50: 6, p75: 12.5, n: 80, basis: 'handover' } } };
  assert.deepEqual(barFor(b, 'm5', 'drag', 'handover'), { bar: 14, from: 'motion', p75: 14, n: 30 });
  assert.deepEqual(barFor(b, 'm5', 'pinch', 'handover'), { bar: 12.5, from: 'all', p75: 12.5, n: 80 }, `fewer than ${MIN_N} pinches`);
  assert.deepEqual(barFor(b, 'm5', 'play', 'handover'), { bar: 10, from: 'motion', p75: 3, n: 40 });
  assert.deepEqual(barFor(b, 'm5', 'paint', 'handover'), { bar: 12.5, from: 'all', p75: 12.5, n: 80 });
  assert.deepEqual(barFor(b, 'm5', 'drag', 'shown'), { bar: 10, from: 'floor', p75: null, n: 0 });
  assert.deepEqual(barFor(b, 'ipad', 'drag', 'handover'), { bar: 10, from: 'floor', p75: null, n: 0 });
  assert.deepEqual(barFor(null, 'm5', 'drag'), { bar: 10, from: 'floor', p75: null, n: 0 });
  assert.equal(MIN_N, 10);
});

// ---------------------------------------------------------------------------------------------------------------
// caughtJerk

const BL = { m5: { drag: { p50: 6, p75: 12, n: 40, basis: 'handover' }, play: { p50: 1, p75: 2, n: 30, basis: 'handover' },
  all: { p50: 4, p75: 9, n: 90, basis: 'handover' } } };

test('caughtJerk: a jerk-type anomaly is caught; a visual one is not', () => {
  const r = caughtJerk([mk({ act: 'wheel', skips: 0, anom: ['wheel-cadence-jerk', 'severe-ghosting'] }), mk({ skips: 1 })], 'm5', BL, { config });
  assert.equal(r.caught, 'yes');
  assert.equal(r.rule, 'anomaly');
  assert.deepEqual(r.anomalies, ['wheel-cadence-jerk']);
  assert.match(r.why, /^a wheel-cadence-jerk in 3333 · jets · disc at 09:00$/);
  const visual = caughtJerk([mk({ skips: 0, anom: ['severe-ghosting', 'center-pixelated'] })], 'm5', BL);
  assert.deepEqual([visual.caught, visual.rule], ['no', 'none']);
  for (const k of ['wheel-cadence-jerk', 'drag-cadence-jerk', 'motion-cadence-jerk', 'cold-start-hitch', 'view-switch-stall', 'tab-return', 'tab-return-reload']) {
    assert.ok(JERK_ANOMALIES.has(k), k);
  }
  assert.equal(JERK_ANOMALIES.size, 7);
});

test('caughtJerk: an episode stands out with >= 3 counted skips in >= 60 frames at max(10, the motion\'s p75)', () => {
  const yes = caughtJerk([mk({ id: 41, skips: 3, frames: 200 }), mk({ id: 42, skips: 1, frames: 900 })], 'm5', BL, { config });
  assert.deepEqual([yes.caught, yes.rule, yes.standout, yes.bar], ['yes', 'standout', [41], 12]);
  assert.match(yes.why, /^3 skips in 200 frames of drag \(15 per 1000\) in 3333 · jets · disc at 09:00, over the device's usual 12 per 1000 for drag \(its 75th percentile, 40 episodes\)$/);
  assert.deepEqual([yes.episodes, yes.frames, yes.skips, yes.per1k], [2, 1100, 4, 3.64]);
  const under = caughtJerk([mk({ skips: 5, frames: 450 })], 'm5', BL); // 11.1: over the floor, under the drag p75 of 12
  assert.deepEqual([under.caught, under.rule], ['partly', 'background']);
  assert.match(under.why, /^5 skips in 450 frames \(11\.1 per 1000\), none over the device's usual 12 per 1000 for drag/);
  const play = caughtJerk([mk({ act: 'play', skips: 3, frames: 280 })], 'm5', BL); // 10.7 against max(10, 2)
  assert.equal(play.caught, 'yes');
  assert.match(play.why, /over the floor of 10 per 1000 \(the device's 75th percentile for play is 2\)/);
  assert.equal(caughtJerk([mk({ skips: 2, frames: 60 })], 'm5', BL).caught, 'partly', 'two skips are not enough');
  assert.equal(caughtJerk([mk({ skips: 3, frames: 50 })], 'm5', BL).caught, 'partly', 'nor 50 frames');
  assert.equal(caughtJerk([mk({ skips: 3, frames: 400 })], 'm5', BL).caught, 'partly', '7.5 is under the floor of 10');
  const pinch = caughtJerk([mk({ act: 'zoom-pinch', skips: 3, frames: 320 })], 'm5', BL); // 9.4 against the device's all (9) → floor 10
  assert.equal(pinch.caught, 'partly');
  assert.deepEqual(STANDOUT, { minSkips: 3, minFrames: 60, floorPer1k: 10 });
});

test('caughtJerk: counted skips only; no skip at all is no; no episode is no', () => {
  const tail = caughtJerk([mk({ skips: 5, tailSkips: 3, hidden: true, reason: 'hidden', frames: 100 })], 'm5', BL);
  assert.deepEqual([tail.caught, tail.skips], ['partly', 2], 'the switch away is not the jerk');
  const none = caughtJerk([mk({ skips: 0, frames: 3000 })], 'm5', BL);
  assert.deepEqual([none.caught, none.rule, none.why], ['no', 'none', '0 skips in 3,000 frames and no jerk anomaly']);
  const empty = caughtJerk([], 'm5', BL);
  assert.deepEqual([empty.caught, empty.rule, empty.why], ['no', 'no-episodes', 'no episode in the window']);
  assert.equal(caughtJerk(null, 'm5', BL).caught, 'no');
});

test('caughtJerk: no baseline (or another basis) is judged against the floor of 10', () => {
  const r = caughtJerk([mk({ devKey: 'ipad', skips: 3, frames: 250 })], 'ipad', BL);
  assert.equal(r.caught, 'yes');
  assert.match(r.why, /over the floor of 10 per 1000 \(no baseline for drag on this device\)/);
  const shown = caughtJerk([mk({ skips: 3, frames: 250, by: 'shown' })], 'm5', { m5: { drag: { p50: 10, p75: 30, n: 40, basis: 'handover' } } });
  assert.equal(shown.caught, 'yes', '12 per 1000 on shown is not held to a handover p75 of 30');
});

test('caughtJerk with slow: an episode of 2 s or more under 50 frames a second, his hand on it or Play running', () => {
  const slowEp = mk({ act: 'drag', skips: 0, frames: 120, dur: 3000 }); // 40 fps
  assert.equal(caughtJerk([slowEp], 'm5', BL).caught, 'no');
  const r = caughtJerk([slowEp], 'm5', BL, { slow: true, config });
  assert.deepEqual([r.caught, r.rule], ['yes', 'slow']);
  assert.match(r.why, /drawn at 40 frames a second over 3 s at 09:00$/);
  assert.equal(caughtJerk([mk({ act: 'ambient', skips: 0, frames: 120, dur: 3000 })], 'm5', BL, { slow: true }).caught, 'no', 'the flow left on');
  assert.equal(caughtJerk([mk({ act: 'play', skips: 0, frames: 120, dur: 3000, playing: true })], 'm5', BL, { slow: true }).caught, 'yes');
  assert.equal(caughtJerk([mk({ act: 'drag', skips: 0, frames: 120, dur: 1500 })], 'm5', BL, { slow: true }).caught, 'no', 'under 2 s');
});
