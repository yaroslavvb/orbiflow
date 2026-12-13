// lib/score.mjs: the verdict rules on the attended rate, the builds each device ran, trends and regressions like
// against like, main's health, the re-check queue, the fix queue and history, on synthetic data; and the sample
// fixture, which must equal what score() makes of its own inputs (a golden file: regenerate it after an intended
// change with JERK_UPDATE_FIXTURES=1 node --test test/score.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  score, fixQueue, rollHistory, fixQueueMarkdown, median, fmtRate, fmtPct, fmtHours, fmtMs, noteState, labDevKey, labMode, unseen,
  settings, lagOf, lagWords, withUse, leftRunningWords, costChange, costChanges, recheckCounts, isDetectorNote, whenText, targetWords,
  HISTORY_DAYS, requestsIndex, requestFor, githubSlug, ghostTargetOf, labNeeds, play4xPanel, isRequest, GHOST_TARGETS, nightRuns, nightFirstStart,
} from '../lib/score.mjs';
import { addDays } from '../lib/day.mjs';
import { DEVICES } from '../../lib/devices.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Public config only, never ~/.config; with the stage-two targets (coverage lens 5.4), so this file holds whether or
// not config.json carries them yet.
const V2_TARGETS = {
  m5: { greenPer1k: 0, redPer1k: 2, why: 'the top machine: any skip at all is a problem (his words, 11 Dec 2026)' },
  mini: { greenPer1k: 1, redPer1k: 5, why: 'a desktop M4: next to the M5' },
  ipad: { greenPer1k: 2, redPer1k: 5, why: 'from real use: its best builds ran at 1.4 to 1.8 per 1000 (coverage lens 5.4, 11 Dec 2026)' },
  pixel10: { greenPer1k: 10, redPer1k: 15, why: 'from real use: its best build ran at 9.2 per 1000; 5 once 10 is met (coverage lens 5.4, 11 Dec 2026)' },
  pixel9: { greenPer1k: 5, redPer1k: 8, why: 'from real use: its best builds ran at 4.8 to 5.7 per 1000 (coverage lens 5.4, 11 Dec 2026)' },
};
const base = JSON.parse(readFileSync(join(ROOT, 'config.json'), 'utf8'));
const config = { ...base, devices: base.devices.map((d) => ({ ...d, target: V2_TARGETS[d.key] ?? d.target })) };
// every link the dashboard writes for an Orbiflow episode is on Orbiflow's own address (his 15:32 note, 11 Dec 2026)
const PAGE_URL = base.app.pages.orbiflow.pageUrl;
const SUMMARY_PATH = join(ROOT, 'fixtures/summary-sample.json');
const HISTORY_PATH = join(ROOT, 'fixtures/history-sample.json');
const sample = JSON.parse(readFileSync(SUMMARY_PATH, 'utf8'));
const sampleHistory = JSON.parse(readFileSync(HISTORY_PATH, 'utf8'));

// the laptop's size as orbiflow's table of his screens has it (never a literal: orbiflow AGENTS.md, "Check at his screens")
const LAPTOP = DEVICES.find((d) => d.id === 'laptop');
const LAPTOP_SIZE = `${LAPTOP.viewport.width}x${LAPTOP.viewport.height}`;
const DATE = '2026-12-10';
const NOW = Date.parse('2026-12-11T13:58:00.000Z');
const r2 = (x) => Math.round(x * 100) / 100;
// A DeviceAgg as telemetry.mjs gives it in stage two: the day's rate is the attended rate.
const live = (per1k, frames = 50000, extra = {}) => {
  const skips = Math.round((per1k * frames) / 1000);
  return {
    label: 'synthetic', episodes: 100, frames, skips, per1k, pops: 0, popsPer1k: 0, smoothPct: 90, worstViews: [], culprits: {}, hosts: {}, builds: {},
    attended: { episodes: 60, frames, skips, per1k }, unattended: { episodes: 40, frames: 0, skips: 0, per1k: null }, basis: 'handover', buildsBySkips: [],
    ...extra,
  };
};
// The same in stage one's shape: every episode together, no attended split.
const liveV1 = (per1k, frames = 50000, extra = {}) => ({
  label: 'synthetic', episodes: 100, frames, skips: Math.round((per1k * frames) / 1000), per1k, pops: 0, popsPer1k: 0,
  smoothPct: 90, worstViews: [], culprits: {}, hosts: {}, builds: {}, ...extra,
});
const note = (o = {}) => ({
  id: 'n-test', ts: Date.parse('2026-12-10T20:00:00.000Z'), pt: '2026-12-10 12:00', text: 'synthetic note',
  category: 'jerk', symptoms: [], devKey: 'm5', view: '3333 · jets · disc', build: 'abc1234', episodes: [11, 12],
  caught: 'yes', why: 'synthetic why', ...o,
});
const labOf = (target, frames, skips, extra = {}) => ({
  target, machine: target, ranAt: '2026-12-11T13:40:00.000Z', build: 'lab0001', reached: true, why: '',
  scenarios: [{ id: 'disc-3333-chain-fling', view: '3333 · chain · disc', act: 'fling', frames, skips, costP50Ms: 4, costP95Ms: 8, pops: 0, errors: [], note: '' }],
  ...extra,
});
const RESOLVED = {
  head0001: { onMain: true, known: true, commitsBehind: 0, hoursBehind: 0, subject: 'head' },
  near0001: { onMain: true, known: true, commitsBehind: 3, hoursBehind: 1.5, subject: 'near' },
  old00001: { onMain: true, known: true, commitsBehind: 12, hoursBehind: 7.25, subject: 'old' },
  wip00001: { onMain: false, known: true, state: 'off-main', commitsBehind: 20, hoursBehind: 12, subject: 'wip: an experiment' },
  reb00001: { onMain: false, known: true, state: 'rebased', rebasedAs: 'ffff1111aaaa', commitsBehind: 5, hoursBehind: 3, subject: 'rebased' },
  gone0001: { onMain: false, known: false, state: 'unknown', commitsBehind: null, hoursBehind: null, subject: null },
};
function run({ devices = {}, notes = [], labs = [], history = null, views = [], cfg = config, ...v2 } = {}) {
  return score({ date: DATE, agg: { date: DATE, episodes: 10, builds: { abc1234: 10 }, devices, views, excluded: {} }, notes, labs, history, config: cfg, now: NOW, ...v2 });
}
// History days before DATE: days(k, fn) gives k days ending the day before DATE, fn(i) → the day's devices/views. Each
// is the headline page's (`page`, as historyEntry writes it): v2's days, of the old page, have none (review F5).
function daysBefore(k, fn) {
  return { days: Array.from({ length: k }, (_, i) => ({ date: addDays(DATE, i - k), page: 'orbiflow', notes: { count: 0, missed: 0 }, ...fn(i) })) };
}
const bb = (rows) => rows.map(([build, frames, skips]) => ({ build, episodes: 10, frames, skips, per1k: r2((1000 * skips) / frames) }));

// ---------- helpers ----------

test('median and the number formats he reads', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
  assert.equal(fmtRate(0), '0');
  assert.equal(fmtRate(0.002), '0.002');
  assert.equal(fmtRate(1.38), '1.4');
  assert.equal(fmtRate(42.81), '42.8'); // one decimal, as the headline quotes it
  assert.equal(fmtRate(130.4), '130');
  assert.equal(fmtRate(null), '–');
  assert.equal(fmtPct(0.7596), '76 %');
  assert.equal(fmtPct(0.004), '<1 %');
  assert.equal(fmtPct(0), '0 %');
  assert.equal(fmtHours(34.6), '34.6 h');
  assert.equal(fmtHours(0.2), '12 min');
  assert.equal(fmtHours(null), null);
  assert.equal(fmtMs(7.35), '7.4');
  assert.equal(whenText(Date.parse('2026-12-10T19:47:31Z'), config), 'Thu 10 Dec 11:47');
  assert.equal(whenText('2026-12-08 10:15', config), 'Tue 8 Dec 10:15');
  assert.equal(targetWords({ greenPer1k: 0 }), 'no skips at all');
  assert.equal(targetWords({ greenPer1k: 1 }), 'at most 1 skip per 1000 frames');
  assert.equal(targetWords({ greenPer1k: 10 }), 'at most 10 skips per 1000 frames');
});

test('noteState: jerk and visual notes are missed, other kinds are not measured; a "meter missed it" note is a detector note', () => {
  assert.equal(noteState(note({ caught: 'no' })), 'missed');
  assert.equal(noteState(note({ category: 'visual', caught: 'no' })), 'missed');
  assert.equal(noteState(note({ category: 'ui', caught: 'no' })), 'not-measured');
  assert.equal(noteState(note({ caught: 'yes' })), 'caught');
  assert.equal(noteState(note({ caught: 'partly' })), 'partly');
  assert.equal(noteState(note({ caught: 'no-telemetry' })), 'no-telemetry');
  assert.equal(isDetectorNote(note({ caught: 'no', symptoms: ['missed-by-meter'] })), true);
  assert.equal(isDetectorNote(note({ caught: 'partly', symptoms: ['meter-missed-some'] })), true);
  assert.equal(isDetectorNote(note({ category: 'ui', symptoms: ['missed-by-meter'] })), false); // no instrument looks for those
  assert.equal(isDetectorNote(note({ caught: 'no' })), false);
});

test('labDevKey maps a lab target to its device; labMode: the mini nightly, the M5 and Pixel 9 in a window, the iPad and Pixel 10 on demand', () => {
  assert.equal(labDevKey({ target: 'm5' }, config), 'm5');
  assert.equal(labDevKey({ target: 'm5-safari' }, config), 'm5');
  assert.equal(labDevKey({ target: 'x', devKey: 'ipad' }, config), 'ipad');
  assert.equal(labDevKey({ target: 'nowhere' }, config), null);
  assert.deepEqual(config.devices.map((d) => labMode(d.key, config)), ['window', 'nightly', 'demand', 'demand', 'window']);
  const cfg = { ...config, devices: config.devices.map((d) => (d.key === 'ipad' ? { ...d, labMode: 'window' } : d)) };
  assert.equal(labMode('ipad', cfg), 'window');
});

// ---------- verdicts on the attended rate ----------

test('the score is the attended rate; what was only left running is said apart and not scored', () => {
  const s = run({ devices: { m5: live(0.5, 40000, { unattended: { episodes: 300, frames: 2000000, skips: 2200, per1k: 1.1, ms: 34.6 * 3.6e6 } }) } }).devices.m5;
  assert.equal(s.source, 'live');
  assert.equal(s.scope, 'attended');
  assert.equal(s.per1k, 0.5);
  assert.equal(s.frames, 40000);
  assert.equal(s.verdict, 'amber');
  assert.match(s.why, /^Amber: 0\.5 skips per 1000 frames while you used it, above the target of 0/);
  assert.equal(leftRunningWords(s.unattended), 'left running: 1.1 per 1000 over 34.6 h, not in the score');
  // without a duration it counts frames
  assert.equal(leftRunningWords({ frames: 12000, skips: 12, per1k: 1 }), 'left running: 1.0 per 1000 over 12,000 frames, not in the score');
  assert.equal(leftRunningWords({ frames: 0 }), null);
  // only left running: no score, and the reason says so
  const only = run({ devices: { m5: live(0, 0, { attended: { episodes: 0, frames: 0, skips: 0, per1k: null }, unattended: { episodes: 9, frames: 90000, skips: 99, per1k: 1.1, ms: 2 * 3.6e6 } }) } }).devices.m5;
  assert.equal(only.verdict, 'gray');
  assert.equal(only.source, null);
  assert.match(only.why, /^No data: you did not use it by hand today \(it was only left running: 1\.1 per 1000 over 2\.0 h, which is not scored\)/);
});

test('a day counted before the attended split (stage one) is still scored, every episode together', () => {
  const s = run({ devices: { m5: liveV1(1.5) } }).devices.m5;
  assert.equal(s.source, 'live');
  assert.equal(s.scope, 'all');
  assert.equal(s.per1k, 1.5);
  assert.equal(s.unattended, null);
  assert.equal(s.basis, null);
  assert.match(s.why, /^Amber: 1\.5 skips per 1000 frames, above the target/); // no "while you used it"
});

test('the count basis: at hand-over or as shown on screen, from the telemetry', () => {
  const s = run({ devices: { m5: live(0), pixel9: live(3, 50000, { basis: 'shown' }), pixel10: live(3, 50000, { basis: 'bogus' }) } });
  assert.equal(s.devices.m5.basis, 'handover');
  assert.equal(s.devices.pixel9.basis, 'shown');
  assert.equal(s.devices.pixel10.basis, null);
  assert.equal(s.devices.mini.basis, null);
});

test('gray: no telemetry and no lab skip count, with the reason in words for each lab mode', () => {
  const s = run();
  for (const d of Object.values(s.devices)) assert.equal(d.verdict, 'gray');
  assert.match(s.devices.m5.why, /^No data: Orbiflow sent no telemetry from it today and the lab did not run for it\.$/);
  assert.match(s.devices.ipad.why, /the lab does not run on it at night: no lock check that fails closed exists yet\.$/);
  assert.match(s.devices.pixel10.why, /the lab runs on it on demand only\.$/);
  const t = run({ labs: [{ target: 'pixel9', reached: false, why: 'screen off: the lab never wakes a phone', scenarios: [] }] });
  assert.equal(t.devices.pixel9.verdict, 'gray');
  assert.match(t.devices.pixel9.why, /could not reach it \(screen off: the lab never wakes a phone\)/);
  assert.equal(t.devices.pixel9.lab.reached, false);
});

test('the lab: a window lab scores a device with no telemetry; the mini\'s headless night measures cost only, never skips', () => {
  const s = run({ labs: [labOf('m5', 1000, 0), labOf('mini', 1000, 3)] });
  assert.equal(s.devices.m5.verdict, 'green');
  assert.equal(s.devices.m5.source, 'lab');
  assert.equal(s.devices.m5.per1k, 0);
  assert.match(s.devices.m5.why, /in the lab \(no telemetry of your use today\)/);
  assert.equal(s.devices.mini.verdict, 'gray'); // a headless skip count is noise
  assert.equal(s.devices.mini.source, null);
  assert.deepEqual(s.devices.mini.labCost, { p50: 4, p95: 8, traces: 1 });
  assert.match(s.devices.mini.why, /the lab measures its cost per frame, not skips \(4\.0 ms a frame, median of 1 trace\)/);
  // live wins over the lab
  const both = run({ labs: [labOf('m5', 1000, 0)], devices: { m5: live(0.5) } });
  assert.equal(both.devices.m5.source, 'live');
  assert.equal(both.devices.m5.verdict, 'amber');
  // a lab marked headless or cost-only never scores, whatever its target
  assert.equal(run({ labs: [labOf('m5', 1000, 0, { costOnly: true })] }).devices.m5.verdict, 'gray');
  assert.equal(run({ labs: [labOf('pixel9', 1000, 0, { headless: true })] }).devices.pixel9.verdict, 'gray');
  assert.equal(run({ labs: [labOf('m5', 0, 0)] }).devices.m5.verdict, 'gray'); // reached, nothing measured
});

test('green, amber and red by the numbers, against each device\'s own target, at the edges', () => {
  const v = (key, per1k) => run({ devices: { [key]: live(per1k) } }).devices[key].verdict;
  assert.equal(v('m5', 0), 'green');
  assert.match(run({ devices: { m5: live(0) } }).devices.m5.why, /no skips in 50,000 frames while you used it/);
  assert.equal(v('m5', 0.02), 'amber'); // the M5: any skip at all
  assert.equal(v('m5', 2), 'amber'); // at the red line, not over it
  assert.equal(v('m5', 2.5), 'red');
  assert.equal(v('ipad', 2), 'green');
  assert.equal(v('ipad', 2.1), 'amber');
  assert.equal(v('ipad', 5.5), 'red');
  assert.equal(v('pixel9', 5), 'green');
  assert.equal(v('pixel9', 5.3), 'amber');
  assert.equal(v('pixel9', 8.1), 'red');
  assert.equal(v('pixel10', 10), 'green');
  assert.equal(v('pixel10', 14), 'amber');
  assert.equal(v('pixel10', 42.8), 'red');
  assert.match(run({ devices: { pixel10: live(42.8) } }).devices.pixel10.why, /42\.8 skips per 1000 frames while you used it, over the red line of 15/);
  // the targets come from config
  const strict = { ...config, devices: config.devices.map((d) => (d.key === 'pixel10' ? { ...d, target: { greenPer1k: 3, redPer1k: 15 } } : d)) };
  assert.equal(run({ devices: { pixel10: live(10) }, cfg: strict }).devices.pixel10.verdict, 'amber');
});

test('a missed jerk note makes the device red, a caught one keeps it from green; several notes are counted', () => {
  const missed = run({ devices: { m5: live(0) }, notes: [note({ caught: 'no' })] }).devices.m5;
  assert.equal(missed.verdict, 'red');
  assert.match(missed.why, /your note at 12:00 says it jerked and the instruments missed it/);
  assert.match(missed.why, /alone would be green/);
  const caught = run({ devices: { m5: live(0) }, notes: [note({ caught: 'yes' })] }).devices.m5;
  assert.equal(caught.verdict, 'amber');
  assert.match(caught.why, /the instruments caught it/);
  const two = run({ devices: { pixel9: live(5.3) }, notes: [note({ id: 'a', devKey: 'pixel9', caught: 'yes' }), note({ id: 'b', devKey: 'pixel9', caught: 'no-telemetry', episodes: [], pt: '2026-12-10 19:22' })] }).devices.pixel9;
  assert.match(two.why, /your notes at 12:00 and 19:22 say it jerked \(1 caught, 1 with no telemetry\)/);
  // A visual note, or a note about another device, does not move the verdict.
  assert.equal(run({ devices: { m5: live(0) }, notes: [note({ category: 'visual', caught: 'no' })] }).devices.m5.verdict, 'green');
  assert.equal(run({ devices: { m5: live(0) }, notes: [note({ devKey: 'ipad', caught: 'no' })] }).devices.m5.verdict, 'green');
});

test('notes summary, the detector count and blind spots', () => {
  const s = run({
    devices: { m5: live(0) },
    notes: [note({ id: 'a', caught: 'no', symptoms: ['missed-by-meter'] }), note({ id: 'b', category: 'visual', caught: 'no-telemetry', episodes: [] }),
      note({ id: 'c', category: 'ui', caught: 'no' }), note({ id: 'd', caught: 'yes' })],
  });
  assert.equal(s.notes.count, 4);
  assert.deepEqual(s.notes.caught, { yes: 1, partly: 0, no: 2, 'no-telemetry': 1 });
  assert.equal(s.notes.missed, 1); // the ui note is not measured, not missed
  assert.equal(s.notes.detector, 1);
  assert.deepEqual(s.notes.byCategory, { jerk: 2, visual: 1, ui: 1 });
  assert.deepEqual(s.blindSpots.map((b) => [b.noteId, b.kind]), [['a', 'missed'], ['b', 'no-telemetry']]);
  assert.equal(run({ notes: { date: DATE, notes: [note()] } }).notes.count, 1); // the notes file's shape
});

// ---------- builds ----------

test('lagOf and lagWords: on main, stale, rebased, not on main, unknown; nothing when not resolved', () => {
  assert.deepEqual(lagOf('near0001', RESOLVED), { onMain: true, known: true, rebasedAs: null, offMain: false, commitsBehind: 3, pageCommitsBehind: null, hoursBehind: 1.5, subject: 'near', stale: false, repoName: null });
  assert.equal(lagOf('old00001', RESOLVED).stale, true); // more than 2 hours behind
  assert.equal(lagOf('old00001', RESOLVED, { staleHours: 8 }).stale, false);
  assert.equal(lagOf('wip00001', RESOLVED).offMain, true);
  assert.equal(lagOf('reb00001', RESOLVED).offMain, false); // main holds its change
  assert.equal(lagOf('reb00001', RESOLVED).stale, true);
  assert.equal(lagOf('nothing', RESOLVED).onMain, null);
  assert.equal(lagOf('near0001', null).stale, null);
  assert.equal(lagOf('near0001@20261207-1705', RESOLVED).commitsBehind, 3); // an older builder's id finds its entry
  assert.equal(lagWords(lagOf('head0001', RESOLVED)), "main's head");
  assert.equal(lagWords(lagOf('old00001', RESOLVED)), '12 commits / 7.3 h behind main');
  assert.equal(lagWords(lagOf('wip00001', RESOLVED)), 'not on main');
  assert.equal(lagWords(lagOf('gone0001', RESOLVED)), 'not on main (not in the repository)');
  assert.equal(lagWords(lagOf('reb00001', RESOLVED)), 'rebased onto main as ffff111, 5 commits / 3.0 h behind main');
  assert.equal(lagWords(lagOf('nothing', RESOLVED)), null);
  // another page's build (its own repository, config.app.pages) is judged against its own main, and says whose
  const orb = { o1: { id: 'o1', known: true, onMain: true, commitsBehind: 0, hoursBehind: 0, repoName: 'Orbiflow' },
    o2: { id: 'o2', known: true, onMain: true, commitsBehind: 2, hoursBehind: 1.2, repoName: 'Orbiflow' },
    o3: { id: 'o3', known: true, onMain: false, commitsBehind: 4, hoursBehind: 3, repoName: 'Orbiflow' },
    o4: { id: 'o4', known: true, onMain: false, rebasedAs: 'abcdef0123', commitsBehind: 0, hoursBehind: 0, repoName: 'Orbiflow' } };
  assert.equal(lagOf('o2', orb).repoName, 'Orbiflow');
  assert.equal(lagOf('near0001', RESOLVED).repoName, null);
  assert.equal(lagWords(lagOf('o1', orb)), "Orbiflow's head");
  assert.equal(lagWords(lagOf('o2', orb)), 'Orbiflow, 2 commits / 1.2 h behind its main');
  assert.equal(lagWords(lagOf('o3', orb)), 'Orbiflow, not on its main');
  assert.equal(lagWords(lagOf('o4', orb)), 'Orbiflow, rebased onto its main as abcdef0, nothing behind its main');
  assert.equal(lagOf('o2', orb, { staleHours: 1 }).stale, true);
});

test('with the in-use table, stale is judged when he used the build: rows, shares, notes and their words', () => {
  const useLag = (commitsBehind, hoursBehind, newest = 'head0001') => ({ commitsBehind, pageCommitsBehind: null, hoursBehind, newest, stale: hoursBehind > 2 });
  const inUse = {
    staleHours: 2,
    timeline: { '': [{ ts: Date.parse('2026-12-05T17:00:00Z'), build: 'old00001' }, { ts: Date.parse('2026-12-05T20:00:00Z'), build: 'head0001' }] },
    pairs: { old00001: { head0001: useLag(12, 7.25) } },
    devices: { m5: { frames: 160000, staleFrames: 16000, judgedFrames: 160000, stale: 0.1 } },
    rows: { m5: { old00001: { lastTs: Date.parse('2026-12-05T18:00:00Z'), lag: useLag(0, 0, 'old00001') }, wip00001: { lastTs: 1, lag: useLag(3, 4) } } },
  };
  const devices = { m5: live(2.6, 160000, { buildsBySkips: bb([['near0001', 90000, 72], ['wip00001', 40000, 316], ['old00001', 30000, 28]]) }) };
  const n1 = note({ id: 'early', ts: Date.parse('2026-12-05T18:30:00Z'), build: 'old00001' });
  const n2 = note({ id: 'late', ts: Date.parse('2026-12-05T21:00:00Z'), build: 'old00001' });
  const s = run({ devices, builds: RESOLVED, inUse, notes: [n1, n2] });
  const rows = Object.fromEntries(s.devices.m5.buildsBySkips.map((r) => [r.build, r]));
  assert.equal(rows.old00001.stale, false); // the newest live build when it last ran (12 commits behind main's head at the end)
  assert.equal(rows.old00001.ref, 'newest');
  assert.equal(rows.wip00001.offMain, true); // not on main stays not on main
  assert.equal(rows.wip00001.ref, undefined);
  assert.equal(rows.near0001.ref, undefined); // not measured: lagOf's answer
  assert.equal(s.builds.stale.m5, 0.1); // each episode at its own time
  assert.equal(s.builds.staleRef, 'newest');
  // the early note was spoken when old00001 was the newest live build; the late one after head0001 went live
  assert.deepEqual(s.builds.staleNotes.map((x) => x.noteId), ['late']);
  const items = Object.fromEntries(s.notes.items.map((n) => [n.id, n]));
  assert.equal(items.early.useLag.commitsBehind, 0);
  assert.equal(items.late.useLag.commitsBehind, 12);
  assert.equal(lagWords(withUse(lagOf('old00001', RESOLVED), items.late.useLag)), '12 commits / 7.3 h behind the newest build then');
  assert.equal(lagWords({ ref: 'newest', commitsBehind: 5, pageCommitsBehind: 2, hoursBehind: 3 }), '2 page commits / 3.0 h behind the newest build then');
  assert.equal(lagWords({ ref: 'newest', commitsBehind: 5, pageCommitsBehind: 0, hoursBehind: 0 }), 'the newest page then');
  assert.equal(lagWords(withUse(lagOf('old00001', RESOLVED), items.early.useLag)), 'the newest build then');
  // without the table, the end-of-day reading stands
  const plain = run({ devices, builds: RESOLVED, notes: [n1, n2] });
  assert.equal(plain.builds.staleRef, 'main');
  assert.deepEqual(plain.builds.staleNotes.map((x) => x.noteId), ['early', 'late']);
  assert.equal(plain.notes.items[0].useLag, undefined);
});

test('builds per device: most counted skips first, marked against main; one off-main build with most skips is said, with main\'s rate', () => {
  const s = run({
    devices: { m5: live(2.6, 160000, { buildsBySkips: bb([['near0001', 90000, 72], ['wip00001', 40000, 316], ['old00001', 30000, 28]]) }) },
    builds: RESOLVED,
  });
  const d = s.devices.m5;
  assert.deepEqual(d.buildsBySkips.map((b) => [b.build, b.skips, b.onMain, b.stale]), [['wip00001', 316, false, false], ['near0001', 72, true, false], ['old00001', 28, true, true]]);
  assert.deepEqual(d.offMain, { build: 'wip00001', skips: 316, frames: 40000, per1k: 7.9, share: 0.76, totalSkips: 416, known: true, subject: 'wip: an experiment',
    mainFrames: 120000, mainSkips: 100, mainPer1k: 0.83 });
  assert.equal(s.builds.stale.m5, 0.188);
  assert.equal(s.builds.offMain.m5, 0.25);
  assert.equal(s.builds.stale.pixel9, null); // no use today
  // an off-main build with half of the skips or less is not singled out; a rebased build is main's code
  const half = run({ devices: { m5: live(1, 100000, { buildsBySkips: bb([['wip00001', 50000, 50], ['near0001', 50000, 50]]) }) }, builds: RESOLVED });
  assert.equal(half.devices.m5.offMain, null);
  const reb = run({ devices: { m5: live(1, 100000, { buildsBySkips: bb([['reb00001', 90000, 90], ['near0001', 10000, 10]]) }) }, builds: RESOLVED });
  assert.equal(reb.devices.m5.offMain, null);
  assert.equal(reb.builds.offMain.m5, 0);
  assert.equal(reb.builds.stale.m5, 0.9);
  // stage one's buildStats still work; nothing resolved: no marks, no shares
  const v1 = run({ devices: { m5: liveV1(1, 100000, { buildStats: { a: { episodes: 1, frames: 10, skips: 1 }, b: { episodes: 2, frames: 99990, skips: 99 } } }) } });
  assert.deepEqual(v1.devices.m5.buildsBySkips.map((b) => [b.build, b.onMain]), [['b', null], ['a', null]]);
  assert.equal(v1.builds.resolved, null);
  assert.equal(v1.builds.stale.m5, null);
  assert.equal(v1.devices.m5.offMain, null);
});

test('notes spoken on stale or off-main builds', () => {
  const s = run({
    devices: { m5: live(0) }, builds: RESOLVED,
    notes: [note({ id: 'a', build: 'near0001' }), note({ id: 'b', build: 'old00001' }), note({ id: 'c', build: 'wip00001' }), note({ id: 'd', build: 'reb00001' }), note({ id: 'e', build: null })],
  });
  assert.deepEqual(s.builds.staleNotes.map((x) => [x.noteId, x.build, x.stale, x.offMain]), [['b', 'old00001', true, false], ['c', 'wip00001', false, true], ['d', 'reb00001', true, false]]);
  assert.deepEqual(run({ devices: { m5: live(0) }, notes: [note({ build: 'old00001' })] }).builds.staleNotes, []); // not resolved: none claimed
});

// ---------- trend and regressions ----------

test('trend: median of the 7 days before, like against like (source, attended or every episode, count basis)', () => {
  const dev = (per1k, o = {}) => ({ per1k, frames: 5000, verdict: 'amber', source: 'live', basis: 'handover', scope: 'attended', ...o });
  const h = daysBefore(9, (i) => ({ devices: { m5: dev([9, 9, 1, 2, 3, 4, 5, 6, 7][i]) } }));
  h.days.push({ date: DATE, devices: { m5: dev(100) } }); // today: ignored
  h.days[5].devices.m5.source = 'lab'; // a lab day is not compared with a live day
  h.days[6].devices.m5.scope = 'all'; // nor a day counted before the attended split
  h.days[7].devices.m5.basis = 'shown'; // nor a count as shown with a count at hand-over
  const t = run({ devices: { m5: live(1.5) }, history: h }).devices.m5.trend;
  // the 7 days before are i = 2..8: 1, 2, 3, (4 lab), (5 all), (6 shown), 7 -> median of 1, 2, 3, 7 = 2.5
  assert.deepEqual(t, { median7: 2.5, delta: -1, days: 4 });
  // stage one's history (basis live|lab, no scope) reads as every episode: compared with a stage-one day today
  const old = daysBefore(3, () => ({ devices: { m5: { per1k: 4, frames: 5000, verdict: 'amber', basis: 'live' } } }));
  assert.deepEqual(run({ devices: { m5: liveV1(1) }, history: old }).devices.m5.trend, { median7: 4, delta: -3, days: 3 });
  assert.deepEqual(run({ devices: { m5: live(1) }, history: old }).devices.m5.trend, { median7: null, delta: null, days: 0 });
  assert.deepEqual(run({ devices: { m5: live(1) } }).devices.m5.trend, { median7: null, delta: null, days: 0 });
  // a device with no rate today still has the median of its own kind of day
  const gray = run({ devices: { ipad: live(1) }, history: daysBefore(3, () => ({ devices: { m5: dev(2) } })) }).devices.m5;
  assert.deepEqual(gray.trend, { median7: 2, delta: null, days: 3 });
  // a day of under a minute of watched drawing (score.trendMinFrames, 3600 frames) is left out of the median, and of a
  // regression's: 40 per 1000 over 952 frames would weigh as much as a day of hours
  const tiny = daysBefore(4, (i) => ({ scope: 'attended', devices: { m5: dev([2, 40, 3, 40][i], { frames: [5000, 952, 5000, 952][i] }) } }));
  assert.deepEqual(run({ devices: { m5: live(1) }, history: tiny }).devices.m5.trend, { median7: 2.5, delta: -1.5, days: 2 });
  const lower = { ...config, score: { ...(config.score ?? {}), trendMinFrames: 600 } };
  assert.deepEqual(run({ devices: { m5: live(1) }, history: tiny, cfg: lower }).devices.m5.trend, { median7: 21.5, delta: -20.5, days: 4 });
});

test('history records the window and excludes five-minute days from one-minute comparisons', () => {
  const sample = { per1k: 0.5, frames: 5000, verdict: 'amber', source: 'live', basis: 'handover', scope: 'attended' };
  const history = daysBefore(5, () => ({ scope: 'attended', devices: { m5: sample }, views: { v1: { m5: sample } } }));
  const agg = { attendedWindowMs: 60000, devices: { m5: live(3) }, views: [{ view: 'v1', perDevice: { m5: { per1k: 3, frames: 5000 } } }] };
  const s = run({ agg, history });
  assert.deepEqual(s.devices.m5.trend, { median7: null, delta: null, days: 0 });
  assert.deepEqual(s.regressions, []);
  assert.equal(rollHistory(history, s).days.at(-1).attendedWindowMs, 60000);
  const matching = { days: history.days.map((d) => ({ ...d, attendedWindowMs: 60000 })) };
  const next = run({ agg, history: matching });
  assert.deepEqual(next.devices.m5.trend, { median7: 0.5, delta: 2.5, days: 5 });
  assert.deepEqual(next.regressions.map((r) => r.view), [null, 'v1']);
});

test('regressions: per device and per view, like against like, only when clearly worse and above the target', () => {
  const dv = (per1k) => ({ per1k, frames: 50000, verdict: 'amber', source: 'live', basis: 'handover', scope: 'attended' });
  const flat = (v, n = 5) => daysBefore(n, () => ({ scope: 'attended', devices: { m5: dv(v), ipad: dv(0.5) } }));
  const s = run({ devices: { m5: live(1.5), ipad: live(1.8) }, history: flat(0.2) });
  assert.deepEqual(s.regressions.map((r) => [r.devKey, r.view, r.from, r.to, r.days]), [['m5', null, 0.2, 1.5, 5]]);
  assert.match(s.regressions[0].why, /1\.5 skips per 1000 frames today against a median of 0\.2 on 5 of the 7 days before/);
  assert.equal(run({ devices: { m5: live(1.5) }, history: flat(0.2, 2) }).regressions.length, 0); // too few days
  assert.equal(run({ devices: { m5: live(1.8) }, history: flat(1.0) }).regressions.length, 0); // rise under 1
  assert.equal(run({ devices: { m5: live(1.5, 300) }, history: flat(0.2) }).regressions.length, 0); // too few frames today
  assert.equal(run({ devices: { m5: liveV1(1.5) }, history: flat(0.2) }).regressions.length, 0); // every episode against attended days

  const views = [{ view: 'v1', frames: 5000, perDevice: { m5: { episodes: 9, frames: 5000, skips: 15, per1k: 3, pops: 0, popsPer1k: 0, url: 'k=v1' } } }];
  const hv = daysBefore(3, () => ({ scope: 'attended', devices: {}, views: { v1: { m5: { per1k: 0.5, frames: 4000 } } } }));
  const v = run({ devices: { m5: live(0.3) }, views, history: hv });
  assert.deepEqual(v.regressions.map((r) => [r.devKey, r.view, r.from, r.to, r.url]), [['m5', 'v1', 0.5, 3, 'k=v1']]);
  const allDays = daysBefore(3, () => ({ devices: {}, views: { v1: { m5: { per1k: 0.5, frames: 4000 } } } })); // stage-one days
  assert.equal(run({ devices: { m5: live(0.3) }, views, history: allDays }).regressions.length, 0);
  const few = daysBefore(3, () => ({ scope: 'attended', devices: {}, views: { v1: { m5: { per1k: 0.5, frames: 400 } } } }));
  assert.equal(run({ devices: { m5: live(0.3) }, views, history: few }).regressions.length, 0);
});

// ---------- main's health, the lab against yesterday, the re-check queue, copies and cells ----------

test("main's health: failing checks from the mini's lab against the night before, new failures and fixed ones by name", () => {
  const names = (a, b) => Array.from({ length: b - a }, (_, i) => `check ${a + i}`);
  const mini = (checks) => ({ target: 'mini', machine: 'M4 mini', reached: true, build: 'head0001', ranAt: '2026-12-11T11:20:00.000Z', why: '', headless: true, scenarios: [], checks, night: '2026-12-11' });
  const hist = daysBefore(2, (i) => ({ main: { failing: [40, 52][i], total: 1460, build: null, names: i === 1 ? names(0, 52) : undefined } }));
  const head = { sha: 'c81f0a2'.padEnd(40, '0'), commitTs: Date.parse('2026-12-11T09:20:00Z') };
  const s = run({ labs: [mini({ failing: 84, total: 1460, failingNames: [...names(0, 50), ...names(52, 86)], prevFailing: 52 })], history: hist, head });
  assert.deepEqual({ ...s.main, newFailures: s.main.newFailures.length, fixed: s.main.fixed, failingNames: s.main.failingNames.length }, {
    head: { sha: head.sha, short: 'c81f0a2', commitTs: head.commitTs, subject: null },
    failing: 84, total: 1460, prevFailing: 52, prevDate: null, change: 32, newFailures: 34, fixed: ['check 50', 'check 51'], failingNames: 84,
    build: 'head0001', ranAt: '2026-12-11T11:20:00.000Z', machine: 'M4 mini', measured: true, why: null, ratchet: null,
  });
  assert.deepEqual(s.main.newFailures.slice(0, 2), ['check 52', 'check 53']);
  // the night before from history when the lab does not say; its names as a list from the lab
  const h2 = run({ labs: [mini({ failing: 50, total: 1460, failingNames: names(0, 50) })], history: hist });
  assert.deepEqual([h2.main.prevFailing, h2.main.prevDate, h2.main.change, h2.main.newFailures.length, h2.main.fixed.length], [52, '2026-12-09', -2, 0, 2]);
  const h3 = run({ labs: [mini({ failing: 2, failingNames: ['x', 'y'], prevFailing: ['x', 'z'] })] });
  assert.deepEqual([h3.main.prevFailing, h3.main.newFailures, h3.main.fixed], [2, ['y'], ['z']]);
  // not measured: said why
  assert.equal(run().main.measured, false);
  assert.equal(run().main.why, "the mini's lab did not run");
  assert.equal(run().main.head, null);
  assert.match(run({ labs: [{ target: 'mini', reached: false, why: 'ssh timed out', scenarios: [] }] }).main.why, /could not be reached \(ssh timed out\)/);
  assert.equal(run({ labs: [mini(undefined)] }).main.why, "the mini's lab ran but reported no checks");
  assert.equal(run({ labs: [mini({ failing: null, why: 'load 9.4 on the mini at the start' })] }).main.why,
    "the mini's lab ran, but its checks gave no count: load 9.4 on the mini at the start");
});

test("main's health: the ratchet's own verdict beside the count, new failures against the baseline; a run not finished judges nothing", () => {
  const mini = (checks) => ({ target: 'mini', machine: 'M4 mini', reached: true, build: 'head0001', ranAt: '2026-12-11T08:20:00.000Z', scenarios: [], checks, night: '2026-12-11' });
  const fresh = [{ section: 'open funnels', what: 'the funnel opens on a tap' }];
  const r = run({ labs: [mini({ failing: 3, total: 900, failingNames: ['a', 'b', 'c'], ratchet: { ran: true, complete: true, whole: true, sectionsRan: 151,
    sectionsListed: 151, total: 900, failed: 3, freshCount: 1, fresh, known: 2, mendedCount: 4, goneCount: 0, flakyOnce: [{ section: 's', what: 'w' }],
    baseline: { count: 6, at: '2026-12-11', build: 'b201417' }, why: null } })] }).main.ratchet;
  assert.deepEqual(r, { ran: true, complete: true, whole: true, sectionsRan: 151, sectionsListed: 151, total: 900, failed: 3, freshCount: 1, fresh, known: 2,
    mendedCount: 4, goneCount: 0, flakyOnce: 1, baseline: { count: 6, at: '2026-12-11', build: 'b201417' }, partialFresh: null, why: null });
  // not finished: nothing judged, what it had found kept apart; not run: why
  const cut = run({ labs: [mini({ failing: null, why: 'stopped', ratchet: { ran: true, complete: false, whole: null, freshCount: null, partialFresh: 2, why: 'the whole run of the checks ran past its 25 min and was stopped: nothing is judged' } })] }).main;
  assert.deepEqual([cut.measured, cut.ratchet.freshCount, cut.ratchet.partialFresh], [false, null, 2]);
  assert.deepEqual(run({ labs: [{ ...mini(undefined), ratchet: { ran: false, why: 'load 9.1 when the ratchet was to start' } }] }).main.ratchet, { ran: false, why: 'load 9.1 when the ratchet was to start' });
});

test("main's health, trends and the lab's costs: v2's lab of the old page and v2's history days are never Orbiflow's (review F1, F5)", () => {
  // a v2-shaped lab-mini.json, as copied into the day folder at the cutover: checks, but no `night`, a build of the old page
  const v2 = { target: 'mini', machine: 'M4 mini', reached: true, build: '0716fa7', ranAt: '2026-12-11T23:14:03.000Z', headless: true,
    scenarios: [{ id: 't1', costP50Ms: 7.5, costP95Ms: 9 }], checks: { failing: 96, total: 2246, failingNames: ['old check'] } };
  const s = run({ labs: [v2] });
  assert.equal(s.main.measured, false);
  assert.equal(s.main.failing, null);
  assert.equal(s.main.why, "Orbiflow's ratchet has not run yet; the last whole run of checks on record is the old page's");
  // v2's history days (no `page`) are the old page's: no trend, no regression, no prior count, no costs beside them
  const v2days = { days: daysBefore(5, () => ({ main: { failing: 96, total: 2246, build: '0716fa7', names: ['old check'] },
    devices: { m5: { per1k: 0.2, frames: 50000, verdict: 'green', source: 'live', basis: 'handover', scope: 'attended' } },
    labs: { mini: { build: '0716fa7', costs: { t1: { p50: 7.5, p95: 9 } } } } })).days.map(({ page, ...d }) => d) };
  const t = run({ devices: { m5: live(1.5) }, labs: [{ ...labOf('mini', 180, null), night: '2026-12-11', checks: { failing: 3, total: 900, failingNames: ['a', 'b', 'c'] } }], history: v2days });
  assert.deepEqual(t.devices.m5.trend, { median7: null, delta: null, days: 0 });
  assert.equal(t.regressions.length, 0);
  assert.deepEqual([t.main.failing, t.main.prevFailing, t.main.newFailures], [3, null, null]);
  assert.deepEqual(t.labPrev, {});
  assert.deepEqual(t.headlinePage, { key: 'orbiflow', name: 'Orbiflow', split: 'page', began: '2026-12-11' });
  // ... with no run of Orbiflow's own, the old page's count in history is said as the old page's
  assert.equal(run({ history: v2days }).main.why, "Orbiflow's ratchet has not run yet; the last whole run of checks on record is the old page's");
  // one page alone (no second page to tell apart): history days without a page still count
  const one = { ...config, app: { name: 'Orbiflow', split: 'page', pages: { orbiflow: base.app.pages.orbiflow } } };
  assert.equal(run({ devices: { m5: live(1.5) }, history: v2days, cfg: one }).devices.m5.trend.days, 5);
});

test("notes after the store's reach: counted apart, no unknown-device item, and the tile says where the store stops (review F2)", () => {
  const { toMs } = { toMs: Date.parse('2026-12-11T11:00:00.000Z') }; // 03:00 Pacific on 11 Dec, the day's end
  const reach = toMs - 9 * 3600_000 - 12 * 60_000; // 17:48 on 10 Dec
  const late = note({ id: 'n-late', devKey: null, view: null, caught: 'no', afterReach: true, symptoms: ['missed-by-meter'], meterMissedClaim: true, detectorBug: true,
    why: "he says the meter did not show it: a detector bug; after the store's reach (17:48): not judged yet" });
  const quiet = note({ id: 'n-quiet', devKey: null, view: null, caught: 'no-telemetry', afterReach: true, why: "after the store's reach (17:48): not judged yet" });
  const named = note({ id: 'n-named', devKey: 'ipad', view: null, caught: 'no', afterReach: true, symptoms: ['missed-by-meter'], meterMissedClaim: true, detectorBug: true });
  const s = run({ notes: [late, quiet, named], reach });
  assert.equal(noteState(quiet), 'not-yet');
  assert.deepEqual([s.notes.afterReach, s.notes.storeStops], [3, '17:48']);
  assert.ok(s.blindSpots.every((b) => !['n-late', 'n-quiet'].includes(b.noteId)));
  const q = fixQueue(s, config);
  assert.ok(!q.some((f) => f.noteIds.includes('n-late')), 'no "Unknown device" item from a note after the reach');
  assert.ok(q.some((f) => f.noteIds.includes('n-named') && f.devKey === 'ipad'), 'his words name the device: the item stands');
  assert.ok(!q.some((f) => /^Unknown device/.test(f.title)));
  assert.match(s.devices.m5.why, /^No data: nothing from it in the store, which stops at 17:48 and the lab did not run for it\./);
  const u = unseen(s, config);
  assert.deepEqual([u.afterReach, u.storeStops, u.notes.map((n) => n.id)], [3, '17:48', []]);
  // the whole day held: as before
  assert.match(run({ reach: toMs + 60_000 }).devices.m5.why, /^No data: Orbiflow sent no telemetry from it today/);
});

test('labPrev: each lab\'s costs on the latest day before that kept them; costChange within 5 % is the same', () => {
  const hist = daysBefore(3, (i) => (i === 2 ? {} : { labs: { mini: { build: 'b', costs: { t1: { p50: 5 + i, p95: 9 } } } } }));
  const s = run({ labs: [labOf('mini', 180, null)], history: hist });
  assert.deepEqual(s.labPrev, { mini: { date: '2026-12-08', build: 'b', costs: { t1: { p50: 6, p95: 9 } } } });
  assert.deepEqual(costChange(6.2, 5.1), { word: 'slower', ratio: 0.216, deltaMs: 1.1 });
  assert.equal(costChange(6.0, 6.1).word, 'same');
  assert.equal(costChange(8.1, 8.9).word, 'faster');
  assert.equal(costChange(null, 5), null);
  const lab = { reached: true, scenarios: [{ id: 'a', costP50Ms: 6.2 }, { id: 'b', costP50Ms: 6 }, { id: 'c', costP50Ms: 8.1 }, { id: 'd', costP50Ms: 9 }] };
  assert.deepEqual(costChanges(lab, { costs: { a: { p50: 5.1 }, b: { p50: 6.1 }, c: { p50: 8.9 } } }), { slower: 1, faster: 1, same: 1, compared: 3 });
});

test('the re-check queue: waiting first, then reopened, then re-seen, each in the order recheck.mjs gave; counts; not computed is null', () => {
  const r = (noteId, status) => ({ noteId, status, noteTs: 1, text: 't', devKey: 'm5', view: 'v · jets', sig: 'v', print: 'jets', fixCommit: 'abc', link: 'k=v' });
  const s = run({ recheck: [r('a', 're-seen'), r('b', 'waiting'), r('c', 'reopened'), r('d', 'waiting'), null] });
  assert.deepEqual(s.recheck.map((x) => x.noteId), ['b', 'd', 'c', 'a']);
  assert.deepEqual(recheckCounts(s.recheck), { waiting: 2, 're-seen': 1, reopened: 1 });
  assert.equal(run().recheck, null);
  assert.deepEqual(run({ recheck: [] }).recheck, []);
});

test('live copies and cells pass through; an input not computed is null and named in what it could not see', () => {
  const copy = { where: 'pages', url: 'https://example.test/p.html', build: 'near0001', buildTs: '2026-12-11T07:41:00.000Z', onMain: true, behindMain: 3, error: null };
  const cell = { cell: 'flat · jets · plane · drag', cls: 'flat', sig: '4*2', devices: { m5: { frames: 100, skips: 1, per1k: 10 } }, notes: [], cleanNights: 0 };
  const s = run({ live: [copy, null], cells: [cell] });
  assert.deepEqual(s.live, [copy]);
  assert.deepEqual(s.cells, [cell]);
  const none = run();
  assert.equal(none.live, null);
  assert.equal(none.cells, null);
  assert.equal(none.builds.resolved, null);
  assert.deepEqual(unseen(none, config).missing, ['the re-check queue', 'the live copies', 'which builds are on main', 'the cells', "main's head"]);
  assert.deepEqual(unseen(run({ live: [], cells: [], recheck: [], builds: RESOLVED, head: { sha: 'a'.repeat(40) } }), config).missing, []);
});

// ---------- fix queue ----------

test('fix queue: detector notes, missed notes, red views, regressions, amber views; one item per device and view', () => {
  const wv = (view, frames, per1k) => ({ view, frames, skips: Math.round((per1k * frames) / 1000), per1k, url: `k=${view}` });
  const s = run({
    devices: {
      m5: live(1, 90000, { worstViews: [wv('A', 9000, 2.0)] }),
      ipad: live(12, 90000, { worstViews: [wv('B', 8000, 15)] }),
      pixel10: live(20, 90000, { worstViews: [wv('C', 7000, 30), wv('E', 500, 40)], basis: 'shown' }),
    },
    notes: [
      note({ id: 'nv', category: 'visual', caught: 'no', devKey: 'm5', view: 'D', ts: Date.parse('2026-12-10T18:00:00Z'), pt: '2026-12-10 10:00' }),
      note({ id: 'nj', category: 'jerk', caught: 'no', devKey: 'pixel10', view: 'E', ts: Date.parse('2026-12-10T19:00:00Z'), pt: '2026-12-10 11:00' }),
      note({ id: 'nd', category: 'visual', caught: 'no', devKey: 'pixel9', view: 'F', symptoms: ['missed-by-meter'], ts: Date.parse('2026-12-10T21:00:00Z'), pt: '2026-12-10 13:00' }),
    ],
    history: daysBefore(3, () => ({ scope: 'attended', devices: {}, views: { A: { m5: { per1k: 0.2, frames: 9000 } } } })),
    views: [
      { view: 'A', frames: 9000, perDevice: { m5: { episodes: 5, frames: 9000, skips: 18, per1k: 2.0, pops: 1, popsPer1k: 0.1, url: 'k=A' } } },
      { view: 'D', frames: 3000, perDevice: { m5: { episodes: 3, frames: 3000, skips: 0, per1k: 0, pops: 0, popsPer1k: 0, url: 'k=D' } } },
      { view: 'E', frames: 500, perDevice: { pixel10: { episodes: 2, frames: 500, skips: 20, per1k: 40, pops: 0, popsPer1k: 0, url: 'k=E' } } },
      { view: 'F', frames: 2000, perDevice: { pixel9: { episodes: 2, frames: 2000, skips: 0, per1k: 0, pops: 0, popsPer1k: 0, url: 'k=F' } } },
    ],
  });
  assert.equal(s.devices.pixel10.verdict, 'red');
  assert.deepEqual(s.fixQueue.map((f) => [f.rank, f.kind, f.devKey, f.view, f.also]), [
    [1, 'detector', 'pixel9', 'F', []], // he said the meter missed it,
    [2, 'missed-note', 'pixel10', 'E', []], // then the jerk note the instruments missed,
    [3, 'missed-note', 'm5', 'D', []], // then the visual one,
    [4, 'red-view', 'ipad', 'B', []], // red devices in config order (E had too few frames to be the worst view),
    [5, 'red-view', 'pixel10', 'C', []],
    [6, 'regression', 'm5', 'A', ['amber-view']], // the regression, joined by the amber device's worst view
  ]);
  assert.deepEqual(fixQueue(s, { ...config, score: { fixQueueMax: 2 } }).map((f) => f.rank), [1, 2]);
  for (const f of s.fixQueue) {
    assert.match(f.prompt, /^The original complaint$/m);
    assert.match(f.prompt, /his rule: a fix always links the original complaint/);
    assert.match(f.prompt, /run_remote --host mini -- node tools\/repro-episode\.mjs/); // Orbiflow's tools, at its root, on the mini
    assert.ok(f.prompt.includes(`${PAGE_URL}#k=${f.view}`), `fix ${f.rank} names its page address`);
    assert.match(f.prompt, /^- In a worktree of your own of github\.com\/yaroslavvb\/orbiflow .*Read AGENTS\.md and DESIGN_PRINCIPLES\.md/m);
    assert.match(f.prompt, /node tools\/ratchet\.mjs --filter '</);
    assert.match(f.prompt, /a Checks: line .* and an Answers: line/);
    assert.ok(f.evidence.length > 0);
  }
  // the detector item: the outside counter on the Pixel 9, the instrument's sources, and the brief's words
  const det = s.fixQueue[0].prompt;
  assert.match(det, /^Make the instrument see a visual fault .* a voice note says the meter missed: the Pixel 9 Pro XL, view F\. This is a detector item/);
  assert.match(det, /SurfaceFlinger's own record of the Pixel 9 Pro XL's screen, read by the lab's on-demand run \(node tools\/jerk-daily\/run\.mjs --now --device pixel9 --hash 'k=F'\), holds the page's count against Android's own count of the frames shown, but only when he asks for that run in his own message\. Without his word, the count from outside the page waits on it \(orbiflow QUEUE\.md, decision 2/);
  assert.match(det, /src\/vsync\.js.*src\/skip-log\.js.*src\/fidelity\.js and src\/page-fidelity\.js/);
  assert.match(det, /Never make a meter less sensitive/);
  assert.match(det, /Verify: the page's count and the outside count agree on a fresh run of this view; give both numbers before and after/);
  assert.match(det, /Cite the note this answers in the commit body \(its Answers: line\).*\n {3}Note nd, Thu 10 Dec 13:00, Pixel 9: "synthetic note" https:\/\/yaroslavvb\.github\.io\/orbiflow\/#k=F/);
  assert.match(det, /This repository is public/);
  // the original complaint names the note: day, time, device, build, his words, the page address
  assert.match(s.fixQueue[1].prompt, /- His note of Thu 10 Dec 11:00, on the Pixel 10 Pro XL, build abc1234: "synthetic note" \(note nj\)\. His view: https:\/\/\S+#k=E/);
  // the device lines (DESIGN-v3 §10): the iPad replayed at its size on the mini, saying it is Chromium; a phone through
  // the lab only when his own message asks for it, else replayed at its size on the mini (safety review, finding 1); the
  // laptop headless on the mini only, at its size
  assert.match(s.fixQueue[3].prompt, /no run on the M4 iPad Pro itself .*: ~\/git0\/flush-util\/run_remote --host mini -- node tools\/jerk-daily\/lab\/play4x\.mjs --device ipad-chrome --hash 'k=B'\. That is Chromium at the iPad's size/);
  assert.match(s.fixQueue[4].prompt, /on the Pixel 10 Pro XL itself only when he asks for it in his own message: the lab's on-demand run \(node tools\/jerk-daily\/run\.mjs --now --device pixel10 --hash 'k=C', which keeps every gate and refuses while he is using any of his devices;.*\)\. Without his word, replay the address at the phone's size, headless on the mini: /);
  assert.match(s.fixQueue[4].prompt, /run_remote --host mini -- node tools\/jerk-daily\/lab\/play4x\.mjs --device pixel-10 --hash 'k=C'/);
  assert.match(s.fixQueue[5].prompt, new RegExp(`headless on the mini only, never on the M5 Max laptop itself: ~/git0/flush-util/run_remote --host mini -- node tools/perf/eval-fleet\\.mjs --filter 'A' --vp ${LAPTOP_SIZE} \\(the laptop's size in tools/lib/devices\\.mjs\\)`));
  assert.match(s.fixQueue[3].prompt, /No note of his names this view: the complaint is this entry of "Orbiflow: the state of jerk, daily" \(Thu 10 Dec 2026, fix 4\)/);
  assert.match(s.fixQueue[3].prompt, /Cite the complaint in the commit body/);
  for (const f of s.fixQueue) {
    // every device of the five: the on-demand run only on his word, never "the one way"
    assert.match(f.prompt, /Rules for his devices.*Never run a tool on his devices yourself, and never the lab's on-demand run \(run\.mjs --now\) unless his own message asks for it\./);
    assert.ok(!/the one way/.test(f.prompt), f.prompt);
    for (const m of f.prompt.matchAll(/run\.mjs --now --device/g)) {
      const before = f.prompt.slice(Math.max(0, m.index - 260), m.index);
      assert.match(before, /(?:only when he asks for it in his own message|read by the lab's on-demand run \(node )/, `the on-demand run without his word, in fix ${f.rank}`);
    }
  }
});

test('detector items on the laptop and the iPad name their outside counter, or say there is none yet', () => {
  const m5 = run({ devices: { m5: live(0) }, notes: [note({ id: 'nm', caught: 'no', symptoms: ['missed-by-meter'], view: 'A' })] }).fixQueue[0].prompt;
  assert.match(m5, /The M5 Max laptop has no counter outside the page that a session may run from this prompt: say so in your reply, and do not call the instrument fixed on the page's word alone\./);
  const ipad = run({ devices: { ipad: live(0) }, notes: [note({ id: 'ni', devKey: 'ipad', caught: 'partly', symptoms: ['meter-missed-some'], view: 'B' })] }).fixQueue[0];
  assert.equal(ipad.kind, 'detector');
  assert.match(ipad.prompt, /The M4 iPad Pro has no counter outside the page that a session may run from this prompt: say so in your reply/);
});

test('an earlier note about the same device and view (the re-check queue) is named as the original complaint', () => {
  const wv = { view: 'B · pebbles · disc', frames: 8000, skips: 120, per1k: 15, url: 'k=B' };
  const rc = { noteId: 'n-old', noteTs: Date.parse('2026-12-08T18:15:00Z'), text: 'the pebbles flash white', devKey: 'ipad', view: 'B · pebbles', sig: 'B', print: 'pebbles',
    fixCommit: '5e1f0b27', fixTs: 1, liveTs: Date.parse('2026-12-10T02:05:00Z'), status: 'reopened', reSeenTs: null, link: 'https://example.test/p.html#k=B&print=pebbles' };
  const other = { ...rc, noteId: 'n-other', devKey: 'm5' };
  const s = run({ devices: { ipad: live(12, 90000, { worstViews: [wv] }) }, recheck: [rc, other] });
  const f = s.fixQueue[0];
  assert.deepEqual(f.earlierNoteIds, ['n-old']);
  assert.ok(f.evidence.includes('An earlier note about this view, Tue 8 Dec 10:15: "the pebbles flash white" (note n-old). Its fix 5e1f0b27 has been live since Wed 9 Dec 18:05; a later note named the view again.'));
  assert.match(f.prompt, /- His earlier note of Tue 8 Dec 10:15 about this view: "the pebbles flash white" \(note n-old; its fix 5e1f0b27 is live, and a later note named the view again\)\. His view: https:\/\/example\.test\/p\.html#k=B&print=pebbles/);
  assert.match(f.prompt, /\n {3}Note n-old, Tue 8 Dec 10:15: "the pebbles flash white" https:\/\/example\.test\/p\.html#k=B&print=pebbles/);
});

// ---------- the fix queue's prompts point at orbiflow, and keep his device rules (DESIGN-v3 §10) ----------

// What no prompt may name: tools that drive his devices outside the lab's gates (bench-*, sync-android with its wake
// keys and his Chrome profile, the old page's frame-truth that opens a window on his screen, a headed browser), and a
// command at the root of the disk.
const FORBIDDEN = ['bench-ios', 'bench-safari', 'bench-android', '--headed', '--safari', 'sync-vs-screen', 'sync-android', 'node /'];
function assertSafePrompt(p, what) {
  for (const bad of FORBIDDEN) assert.ok(!p.includes(bad), `${what}: names ${bad}\n${p}`);
  for (const m of p.matchAll(/\bnode\s+(\S+)/g)) assert.ok(m[1].startsWith('tools/'), `${what}: every node command starts "node tools/": ${m[0]}`);
}
// A day with one item per device class: a detector note on each phone, a missed note on the iPad, the laptop red,
// a note from a device outside the five.
function everyClass() {
  const wv = (view) => ({ view, frames: 9000, skips: 900, per1k: 100, url: `k=${view}` });
  return run({
    devices: { m5: live(30, 90000, { worstViews: [wv('L')] }), mini: live(20, 90000, { worstViews: [wv('M')] }), ipad: live(1, 90000), pixel9: live(1, 90000), pixel10: live(1, 90000) },
    notes: [
      note({ id: 'n9', category: 'visual', caught: 'no', devKey: 'pixel9', view: 'P9', url: 'k=P9&rate=4', symptoms: ['ghosting', 'missed-by-meter'], ts: Date.parse('2026-12-10T21:00:00Z'), pt: '2026-12-10 13:00' }),
      note({ id: 'n10', category: 'jerk', caught: 'no', devKey: 'pixel10', view: 'P10', url: 'k=P10', ts: Date.parse('2026-12-10T21:10:00Z'), pt: '2026-12-10 13:10' }),
      note({ id: 'ni', category: 'jerk', caught: 'no', devKey: 'ipad', view: 'I', url: 'k=I', ts: Date.parse('2026-12-10T21:20:00Z'), pt: '2026-12-10 13:20' }),
      note({ id: 'no', category: 'jerk', caught: 'no', devKey: 'other', view: 'O', ts: Date.parse('2026-12-10T21:30:00Z'), pt: '2026-12-10 13:30' }),
    ],
  });
}

test('no prompt names a tool that drives his devices outside the lab, and every node command starts "node tools/"', () => {
  const s = everyClass();
  assert.deepEqual(s.fixQueue.map((f) => f.devKey).sort(), ['ipad', 'm5', 'mini', 'other', 'pixel10', 'pixel9']);
  for (const f of [...s.fixQueue, ...sample.fixQueue]) assertSafePrompt(f.prompt, `fix ${f.rank} (${f.devKey})`);
  const by = Object.fromEntries(s.fixQueue.map((f) => [f.devKey, f.prompt]));
  // a phone: through the lab's on-demand run, or replayed at its size on the mini
  assert.ok(by.pixel10.includes("node tools/jerk-daily/run.mjs --now --device pixel10 --hash 'k=P10'"), by.pixel10);
  assert.ok(by.pixel10.includes("run_remote --host mini -- node tools/jerk-daily/lab/play4x.mjs --device pixel-10 --hash 'k=P10'"));
  assert.ok(by.pixel9.includes("node tools/jerk-daily/run.mjs --now --device pixel9 --hash 'k=P9&rate=4'"), 'the detector item counts from outside through the lab');
  const p9 = run({ devices: { pixel9: live(30, 90000, { worstViews: [{ view: 'Q', frames: 9000, skips: 900, per1k: 100, url: 'k=Q' }] }) } }).fixQueue[0].prompt;
  assert.ok(p9.includes("run.mjs --now --device pixel9 --hash 'k=Q'") && p9.includes("play4x.mjs --device pixel-9 --hash 'k=Q'"), p9);
  // the iPad: no run on it; replayed at its size on the mini, and said to be Chromium
  assert.match(by.ipad, /no run on the M4 iPad Pro itself/);
  assert.ok(by.ipad.includes("--device ipad-chrome --hash 'k=I'") && by.ipad.includes('Chromium'));
  // the laptop and the mini: on the mini only, at the laptop's size from orbiflow's table
  for (const k of ['m5', 'mini']) {
    assert.ok(by[k].includes(`run_remote --host mini -- node tools/perf/eval-fleet.mjs --filter 'L'`.replace("'L'", `'${k === 'm5' ? 'L' : 'M'}'`)), k);
    assert.ok(by[k].includes(`--vp ${LAPTOP_SIZE}`), k);
    for (const m of by[k].matchAll(/node tools\/(?:perf\/eval-fleet|jerk-daily\/lab\/play4x|repro-episode)\.mjs/g)) {
      assert.ok(by[k].slice(Math.max(0, m.index - 40), m.index).endsWith('run_remote --host mini -- '), `${k}: ${m[0]} runs on the mini`);
    }
  }
  assert.match(by.mini, /which has no size for the mini's screen/);
  // a device outside the five: no device line of his, no rules about his devices
  assert.match(by.other, /names no device of the five/);
});

test("a fix-queue item: the note's time and words, its REQUESTS.md entry or the instruction to write one, the block, Orbiflow's address, the device lines", () => {
  const block = '## Thu 10 Dec 2026, 13:00, spoken\n\n> synthetic ghosts on the phone\n\n**Telemetry**, 12:56 to 13:05 (2 episodes):\n\n- nearest to the note: episode 41 … His view: https://yaroslavvb.github.io/orbiflow/#k=P9 . Replay: `node tools/repro-episode.mjs 41`';
  const requests = '# Requests\n\n## Thu 10 Dec 2026, 13:00, spoken: synthetic ghosts on the phone\n\nHis words.\n\n## Thu 10 Dec 2026, 13:20 to 13:22, spoken: the iPad, twice\n\n## Thu 10 Dec 2026, typed in a session: something\n';
  const day = (o = {}) => run({
    devices: { pixel9: live(1, 90000), ipad: live(1, 90000) },
    notes: [
      note({ id: 'n9', category: 'visual', caught: 'no', devKey: 'pixel9', view: 'P9', url: 'k=P9', text: 'synthetic ghosts on the phone', telemetry: block, ts: Date.parse('2026-12-10T21:00:00Z'), pt: '2026-12-10 13:00' }),
      note({ id: 'ni', category: 'jerk', caught: 'no', devKey: 'ipad', view: 'I', url: 'k=I', text: 'synthetic jerk on the tablet', ts: Date.parse('2026-12-10T21:21:00Z'), pt: '2026-12-10 13:21' }),
      note({ id: 'nx', category: 'jerk', caught: 'no', devKey: 'pixel9', view: 'X', url: 'k=X', text: 'synthetic, not recorded', ts: Date.parse('2026-12-10T22:00:00Z'), pt: '2026-12-10 14:00' }),
    ],
    ...o,
  });
  const s = day({ requests });
  const by = Object.fromEntries(s.fixQueue.map((f) => [f.noteIds[0], f.prompt]));
  const p = by.n9;
  // the note first, with his words and time
  assert.ok(p.indexOf('The original complaint') < p.indexOf('Where\n'), 'the complaint comes before where and what');
  assert.match(p, /- His note of Thu 10 Dec 13:00, on the Pixel 9 Pro XL, build abc1234: "synthetic ghosts on the phone" \(note n9\)\. His view: https:\/\/yaroslavvb\.github\.io\/orbiflow\/#k=P9/);
  // its entry in REQUESTS.md, by its anchor on GitHub
  assert.ok(p.includes('Its entry in REQUESTS.md: "## Thu 10 Dec 2026, 13:00, spoken: synthetic ghosts on the phone" https://github.com/yaroslavvb/orbiflow/blob/main/REQUESTS.md#thu-10-dec-2026-1300-spoken-synthetic-ghosts-on-the-phone'), p);
  // the block, indented whole (fix-queue.md fences the prompt), and the collector's own record named, never read here
  assert.ok(p.includes(block.split('\n').map((l) => (l ? `    ${l}` : l)).join('\n')), 'the block itself');
  assert.match(p, /node tools\/notes-telemetry\.mjs --at "2026-12-10 13:00" once/);
  assert.match(p, /Performance work begins and ends in the telemetry/);
  // a note inside an entry's range finds it; a note with no entry is told to write one first
  assert.match(by.ni, /Its entry in REQUESTS\.md: "## Thu 10 Dec 2026, 13:20 to 13:22, spoken: the iPad, twice"/);
  assert.match(by.nx, /It is not in REQUESTS\.md: record it there with its telemetry block first \(AGENTS\.md: record each ask of his, and link every note with its telemetry before you act on it\), under "## <day>, 14:00, spoken: <a few of his words>"/);
  // with no REQUESTS.md read today, it says so
  assert.match(day().fixQueue.find((f) => f.noteIds[0] === 'nx').prompt, /It is not in REQUESTS\.md as far as this queue could read: record it there/);
  for (const f of s.fixQueue) assertSafePrompt(f.prompt, f.noteIds[0]);
});

test('requestsIndex: REQUESTS.md headings by the time he spoke, with GitHub\'s anchors; requestFor finds a note\'s', () => {
  const idx = requestsIndex('## Fri 11 Dec 2026, 15:32, spoken: the telemetry links to the old page\n## Fri 11 Dec 2026, 15:13 to 15:16, spoken: ghosts on the iPad\n## Fri 11 Dec 2026, typed in a session: a list\n## Notes\n## Fri 11 Dec 2026, 15:32, spoken: the telemetry links to the old page\n');
  assert.deepEqual(idx.map((e) => [e.date, e.hm, e.rangeTo, e.spoken, e.slug]), [
    ['2026-12-11', '15:32', null, true, 'fri-11-dec-2026-1532-spoken-the-telemetry-links-to-the-old-page'],
    ['2026-12-11', '15:13', '15:16', true, 'fri-11-dec-2026-1513-to-1516-spoken-ghosts-on-the-ipad'],
    ['2026-12-11', null, null, false, 'fri-11-dec-2026-typed-in-a-session-a-list'],
    ['2026-12-11', '15:32', null, true, 'fri-11-dec-2026-1532-spoken-the-telemetry-links-to-the-old-page-1'],
  ]);
  assert.equal(githubSlug('Fri 11 Dec 2026, 16:12, spoken: a daily thing — overnight'), 'fri-11-dec-2026-1612-spoken-a-daily-thing--overnight');
  assert.equal(requestFor({ pt: '2026-12-11 15:33' }, idx, config)?.hm, '15:32', 'a minute either side');
  assert.equal(requestFor({ pt: '2026-12-11 15:15' }, idx, config)?.rangeTo, '15:16', 'inside a range');
  assert.equal(requestFor({ pt: '2026-12-11 15:40' }, idx, config), null);
  assert.equal(requestFor({ pt: '2026-12-10 15:32' }, idx, config), null, 'another day');
});

test('ghosts beside skips: each device against its ghost target, each view cell with its ghosts', () => {
  assert.deepEqual(ghostTargetOf(config, 'm5'), { greenPer1k: GHOST_TARGETS.m5[0], redPer1k: GHOST_TARGETS.m5[1] });
  assert.deepEqual(ghostTargetOf(config, 'pixel9'), { greenPer1k: 5, redPer1k: 20 });
  assert.deepEqual(ghostTargetOf({ devices: [{ key: 'm5', ghostTarget: [1, 3] }] }, 'm5'), { greenPer1k: 1, redPer1k: 3 }, 'his setting comes first');
  const ghosts = {
    devices: { m5: { episodes: 9, frames: 9000, read: 8000, ghostFrames: 40, per1k: 5, grade: 'moderate', gradedShare: 0.2 }, ipad: { episodes: 3, frames: 3000, read: 0, ghostFrames: 0, per1k: null, grade: null, gradedShare: 0 } },
    views: { A: { m5: { episodes: 2, frames: 2000, read: 2000, ghostFrames: 2, per1k: 1, grade: 'mild', gradedShare: 0 } } },
  };
  const s = run({ devices: { m5: live(1), ipad: live(1) }, views: [{ view: 'A', frames: 2000, perDevice: { m5: { episodes: 2, frames: 2000, skips: 2, per1k: 1, url: 'k=A' } } }], ghosts });
  assert.equal(s.devices.m5.ghosts.per1k, 5);
  assert.equal(s.devices.m5.ghosts.verdict, 'red', 'the M5 is red above 2 ghost frames per 1000');
  assert.equal(s.devices.ipad.ghosts.verdict, 'gray', 'no rate: gray, never zero');
  assert.equal(s.devices.pixel9.ghosts, null);
  assert.equal(s.views[0].perDevice.m5.ghost.per1k, 1);
  assert.equal(s.views[0].perDevice.m5.ghost.verdict, 'amber', 'on the M5 anything above 0 is amber, up to 2');
  assert.equal(s.views[0].perDevice.m5.skips, 2, 'the skips stay');
  assert.equal(run({ devices: { m5: live(1) } }).devices.m5.ghosts, undefined, 'no ghosts given: none made up');
});

test('a request for a test is counted apart: neither caught nor missed, never in the fix queue', () => {
  const req = note({ id: 'nr', category: 'feature', caught: 'no', symptoms: ['ghosting', 'asks-for-a-test'], request: true });
  assert.ok(isRequest(req));
  assert.equal(noteState(req), 'request');
  const s = run({ devices: { m5: live(0) }, notes: [req] });
  assert.equal(s.notes.requests, 1);
  assert.equal(s.notes.missed, 0);
  assert.deepEqual(s.fixQueue, []);
});

test('labNeeds: each refusal in words, with what he could set; the approved commit and the attended run first', () => {
  const no = (why, code) => ({ target: 'x', reached: false, why, ...(code ? { code } : {}) });
  assert.deepEqual(labNeeds(no('the device code differs from the approved commit 1a2b3c4: not run until you approve it'), 'm5'),
    { state: 'approve', words: 'needs your word: approve the lab', set: "your word on the lab's commit: node tools/jerk-daily/run.mjs --approve-lab prints what you would approve, and writes it with --yes" });
  // lib/night.mjs's own words for the approved commit and the attended run (a refusal there is words only)
  assert.equal(labNeeds(no('no approved lab commit (labApproved in ~/.config/jerk-daily.json): no device runs until you approve one (node tools/jerk-daily/run.mjs --approve-lab prints what you would approve)'), 'pixel9').state, 'approve');
  assert.equal(labNeeds(no('the approved commit 1a2b3c4 is not in this checkout: not run until it is fetched, or you approve one it has'), 'm5').state, 'approve');
  assert.equal(labNeeds(no('not yet tried with you there: its first run is on demand, with you there (run.mjs --now --device m5 --attended)'), 'm5').state, 'attended');
  const d10 = labNeeds(no("Chrome on it made no browser context of the run's own at its attended run: your decision 10 (approvals.pixel9OwnProfile in the private file); refused until then"), 'pixel9');
  assert.equal(d10.state, 'decision-10', 'his decision, not another attended run');
  assert.match(d10.set, /approvals\.pixel9OwnProfile: true/);
  const att = labNeeds(no('not yet tried with you there'), 'pixel9');
  assert.equal(att.words, 'needs one attended first run');
  assert.match(att.set, /node tools\/jerk-daily\/run\.mjs --now --device pixel9 --attended runs at smoke size, leaving the device untouched for its idle time \(10 minutes\)/);
  assert.equal(labNeeds(no('x', 'attended'), 'm5').state, 'attended', 'a code the night wrote');
  assert.deepEqual(labNeeds(no('no serial in the private file'), 'pixel10').state, 'not-attached');
  assert.match(labNeeds(no('advertising wireless debugging but not attached'), 'pixel10').set, /Wireless debugging on and pair it with the laptop/);
  assert.deepEqual(labNeeds(no('the lid is shut'), 'm5'), { state: 'lid', words: 'lid shut', set: "leave the laptop's lid open on the charger" });
  assert.deepEqual(labNeeds(no('the laptop did not answer'), 'pixel9'), { state: 'lid', words: 'the laptop did not answer (lid shut?)', set: "leave the laptop's lid open on the charger" });
  assert.match(labNeeds(no('no serial in the private file'), 'pixel9').set, /devices\.pixel9\.adbSerial/);
  assert.match(labNeeds(no('the display was asleep'), 'm5').set, /Turn display off on power adapter when inactive: Never/);
  assert.match(labNeeds(no('an Orbiflow page is open and sending on it'), 'pixel9').set, /a tab other than Orbiflow in front/);
  assert.match(labNeeds(no('locked'), 'pixel9').set, /on the charger, unlocked, with Chrome in front and Wireless debugging on/);
  assert.equal(labNeeds(no('stopped: another tool was using it'), 'pixel9').set, null, 'not his to set');
  // no round ran at all: the Intel's jobs, never the device in use (its "asleep" is the Intel's)
  const jobs = labNeeds(no('no night round ran (the jobs did not run: the Intel asleep, or not installed)'), 'm5');
  assert.equal(jobs.state, 'jobs');
  assert.match(jobs.set, /launchd\/install\.sh, then with --load\), and the Intel awake on its charger from 01:00 to 05:30/);
  assert.equal(labNeeds(no('no night round ran (the jobs did not run: the Intel asleep, or not installed)'), 'pixel9').state, 'jobs');
  // no lab file at all: the iPad is off at night, the Pixel 10 on demand
  assert.match(labNeeds(null, 'ipad').words, /^not run at night: no lock check that fails closed exists yet/);
  assert.match(labNeeds(null, 'ipad').set, /Auto-Lock: Never/);
  assert.equal(labNeeds(null, 'pixel10', 'demand').words, 'on demand only; nights if you set labs.pixel10');
  assert.equal(labNeeds({ reached: true }, 'm5'), null);
  assert.equal(labNeeds(no('load above 8'), 'mini').set, null, 'he can set nothing on the mini');
});

test('play4xPanel: named cells first with the note\'s time, then the most used, then the rotation; a device not reached keeps its words', () => {
  const cell = (id, source, o = {}) => ({ cell: id, view: id.replace(/\|/g, ' · '), source, frames: 1200, ghostFrames: 30, pops: 2, skips: 3, shutterCoveredPct: 100, costP50Ms: 6.5, ...o });
  const night = {
    key: '2026-12-11',
    labs: {
      m5: { target: 'm5', reached: true, ranAt: '2026-12-11T09:20:00Z', cells: [cell('433|clocks|uhp', 'named', { named: { time: '15:15', noteId: 'n1' } }), cell('2223|jets|disc', 'used', { rank: 1 })] },
      pixel9: { target: 'pixel9', reached: false, why: 'locked' },
      mini: { target: 'mini', reached: true, headless: true, cells: [cell('2223|jets|disc', 'used', { rank: 1 }), cell('632|ripples|plane', 'rotation'), cell('433|clocks|uhp', 'named', { named: { time: '15:15' } })],
        clocksSweep: { line: '25 of 27 cases as they should be', fails: ['FAIL 433 clocks uhp ×4: every frame a ghost', 'FAIL 2223 clocks disc: 3 pops'] } },
    },
  };
  const p = play4xPanel(night, config);
  assert.deepEqual(p.columns.map((c) => [c.key, c.reached]), [['m5', true], ['pixel9', false], ['pixel10', false], ['mini', true]]);
  assert.deepEqual(p.rows.map((r) => [r.key, r.source]), [['433|clocks|uhp', 'named'], ['2223|jets|disc', 'used'], ['632|ripples|plane', 'rotation']]);
  assert.equal(p.rows[0].named.time, '15:15');
  assert.deepEqual(p.rows[0].cells.m5, { frames: 1200, ghostFrames: 30, ghostPer1k: 25, pops: 2, skips: 3, shutterPct: 100, msPerFrame: 6.5, grade: null, status: null, errors: [] });
  assert.equal(p.rows[0].cells.mini.skips, null, 'no skips from the mini: its display is not his');
  assert.equal(p.columns[1].why, 'locked');
  assert.match(p.columns[1].needs.set, /unlocked/);
  assert.equal(p.columns[2].needs.words, 'on demand only; nights if you set labs.pixel10');
  assert.deepEqual(p.sweep, { line: '25 of 27 cases as they should be', fails: ['FAIL 433 clocks uhp ×4: every frame a ghost', 'FAIL 2223 clocks disc: 3 pops'], ran: true });
  assert.equal(play4xPanel(null, config), null);
  assert.equal(run({ night }).play4x.rows.length, 3, 'score() carries it');
});

test('play4xPanel: two of his notes on one cell (two views of the same class, print, chart and pace) keep a row each, lined up by note on every machine', () => {
  const key = 'hyperbolic · jets · klein · play@4';
  const named = (view, noteId, time, o = {}) => ({ cell: key, view, source: 'named', named: { time, noteId, devKey: 'ipad' }, frames: 150, pops: 0, ...o });
  const night = {
    key: '2026-12-11',
    labs: {
      m5: { target: 'm5', reached: true, cells: [named('3∗4 · jets · klein', 'n-a', '14:43', { ghostFrames: 0 }), named('2223 · jets · klein', 'n-b', '16:02', { ghostFrames: 90 })] },
      mini: { target: 'mini', reached: true, headless: true,
        cells: [named('2223 · jets · klein', 'n-b', '16:02', { ghostFrames: 148 }), named('3∗4 · jets · klein', 'n-a', '14:43', { ghostFrames: 3 })] },
      // a scenario that names no note lines up by its cell, as before
      pixel9: { target: 'pixel9', reached: true, cells: [{ cell: key, view: '3∗4 · jets · klein', source: 'named', frames: 100, ghostFrames: 1, pops: 0 }] },
    },
  };
  const p = play4xPanel(night, config);
  assert.deepEqual(p.rows.map((r) => [r.view, r.named.time]), [['3∗4 · jets · klein', '14:43'], ['2223 · jets · klein', '16:02']]);
  assert.deepEqual(p.rows.map((r) => r.key), [key, key], 'both keep the cell as their key');
  assert.deepEqual(p.rows.map((r) => [r.cells.m5.ghostFrames, r.cells.mini.ghostFrames]), [[0, 3], [90, 148]], 'never added together across notes');
  assert.equal(p.rows[0].cells.pixel9.ghostFrames, 1);
  assert.equal(p.rows[1].cells.pixel9, undefined);
});

test('play4xPanel as run.mjs feeds it: night.json beside the day\'s lab files; Play scenarios only; one cell\'s two addresses added', () => {
  // night.json (lib/night.mjs): no labs of its own, the approval, the self-test and the windows
  const nightJson = { key: '2026-12-11', rounds: [], devices: { m5: { status: 'ran', window: { from: Date.parse('2026-12-11T09:16:00Z'), to: Date.parse('2026-12-11T09:27:00Z') } } },
    approval: { ok: true, short: '1a2b3c4', words: "main's device code has changed since the approved 1a2b3c4: the night ran 1a2b3c4 (1 file)" },
    selftest: { ok: true, at: '2026-12-11T09:15:00Z' }, ended: null, firstLabStartAt: Date.parse('2026-12-11T08:40:00Z'),
    mini: { reached: true, window: { from: Date.parse('2026-12-11T08:40:00Z'), to: Date.parse('2026-12-11T09:10:00Z') } } };
  // the M5's lab file: two Play scenarios of one cell (its plain address and his own), an ambient one, a refusal elsewhere
  const play = (id, o) => ({ id, cell: '433|clocks|uhp|play@4', view: '433 · clocks · uhp', act: 'play', hash: 'k=433&rate=4&play=1', frames: 1200, skips: 1, pops: 0, ghostFrames: 12, shutterCoveredPct: 100, costP50Ms: 6, ghostGrade: 'mild', ...o });
  const labs = [
    { target: 'm5', reached: true, ranAt: '2026-12-11T09:16:00Z', scenarios: [play('c1-canonical'), play('c1-real', { frames: 600, ghostFrames: 30, skips: 2, shutterCoveredPct: 70, costP50Ms: 9, ghostGrade: 'severe' }),
      { id: 'c2-ambient', view: '3333 · jets · disc', act: 'ambient', frames: 1800, skips: 0, pops: 0 }] },
    { target: 'pixel9', reached: false, why: 'not yet tried with you there: its first run is on demand, with you there (run.mjs --now --device pixel9 --attended)', refused: true, scenarios: [] },
    { target: 'mini', reached: true, cells: [], scenarios: [{ id: 'disc-3333-jets-ambient', kind: 'cost', costP50Ms: 6.2 }],
      clocksSweep: { ran: false, line: null, fails: [], why: 'clocks-sweep ran past its 12 min and was stopped after 20 cases' } },
  ];
  const s = run({ labs, night: nightJson });
  const p = s.play4x;
  assert.deepEqual(p.rows.map((r) => r.key), ['433|clocks|uhp|play@4'], 'the ambient scenario and the cost trace are no Play cells');
  assert.deepEqual(p.rows[0].cells.m5, { frames: 1800, ghostFrames: 42, ghostPer1k: 23.33, pops: 0, skips: 3, shutterPct: 90, msPerFrame: 7, grade: 'severe', status: null, errors: [] });
  assert.deepEqual(p.columns.map((c) => [c.key, c.reached, c.cells]), [['m5', true, 2], ['pixel9', false, 0], ['pixel10', false, 0], ['mini', true, 0]]);
  assert.equal(p.columns[1].needs.words, 'needs one attended first run');
  assert.equal(p.key, '2026-12-11');
  assert.deepEqual(p.approval, { ok: true, short: '1a2b3c4', why: null, moved: "main's device code has changed since the approved 1a2b3c4: the night ran 1a2b3c4 (1 file)" });
  assert.deepEqual(p.selftest, { ok: true, at: '2026-12-11T09:15:00Z', fail: null });
  assert.deepEqual(p.sweep, { line: null, fails: [], ran: false, why: 'clocks-sweep ran past its 12 min and was stopped after 20 cases' });
  // the runs for the leak check come from night.json's windows, and its first lab start
  assert.deepEqual(nightRuns(nightJson, config).map((r) => r.devKey), ['m5', 'mini']);
  assert.equal(nightFirstStart(nightJson, config), Date.parse('2026-12-11T08:40:00Z'));
  // no night and no lab: no panel; the day's labs alone: a panel that says what each machine did
  assert.equal(run({}).play4x, null);
  assert.equal(run({ labs: labs.slice(1, 2) }).play4x.columns[1].needs.state, 'attended');
});

test('a fix item lists the builds most skips first and says when one off-main build holds most of them', () => {
  const wv = { view: 'A', frames: 9000, skips: 90, per1k: 10, url: 'k=A' };
  const s = run({
    devices: { m5: live(2.6, 160000, { worstViews: [wv], buildsBySkips: bb([['near0001', 90000, 72], ['wip00001', 40000, 316], ['old00001', 30000, 28]]) }) },
    builds: RESOLVED,
  });
  const f = s.fixQueue[0];
  assert.equal(f.build, 'wip00001');
  assert.ok(f.evidence.includes('Builds the M5 Max laptop ran today, most counted skips first: wip00001, not on main: 316 skips in 40,000 frames (7.9 per 1000); near0001: 72 skips in 90,000 frames (0.8 per 1000); old00001, 12 commits / 7.3 h behind main: 28 skips in 30,000 frames (0.9 per 1000).'));
  assert.ok(f.evidence.some((e) => e.startsWith('One build that is not on main, wip00001 ("wip: an experiment"), holds 76 % of the M5 Max laptop\'s counted skips today; on main\'s builds it ran at 0.8 skips per 1000 frames')));
  assert.match(f.prompt, /Most of the M5 Max laptop's skips today are on wip00001, a build that is not on main: first check that main has the problem\./);
});

test('the sample prompt holds the device, the view, its address, the evidence and the note', () => {
  const f = sample.fixQueue[0];
  assert.equal(f.kind, 'detector');
  const n = sample.notes.items.find((x) => x.id === f.noteIds[0]);
  const cell = sample.views.find((v) => v.view === f.view).perDevice[f.devKey];
  for (const want of [
    'Pixel 10 Pro XL', `View: ${f.view}`, `${PAGE_URL}#${cell.url}`, '48391, 48392, 48394', 'build 7c41e2a',
    n.text, 'repro-episode.mjs 48392', `(note ${n.id})`, 'notes-telemetry.mjs --at "2026-12-10 11:47"', "SurfaceFlinger's own record of the Pixel 10 Pro XL's screen",
    `Note ${n.id}, Thu 10 Dec 11:47, Pixel 10: "${n.text}"`,
  ]) assert.ok(f.prompt.includes(want), `prompt has ${want}`);
  assert.equal(f.address, `${PAGE_URL}#${cell.url}`);
  assert.equal(f.evidence.filter((e) => e.startsWith('In this view')).length, 1); // said once
});

test('fixQueueMarkdown lists every item with its prompt', () => {
  const md = fixQueueMarkdown(sample);
  assert.match(md, /^# Fix queue, Thu 10 Dec 2026/);
  for (const f of sample.fixQueue) {
    assert.ok(md.includes(`## ${f.rank}. ${f.title}`));
    assert.ok(md.includes(f.prompt));
  }
  assert.match(fixQueueMarkdown({ date: DATE, fixQueue: [] }), /Nothing to fix today/);
});

// ---------- history ----------

test('rollHistory: one entry a date with source, scope and basis; main\'s names, the lab\'s costs and the queue\'s counts; the newest 60', () => {
  const mini = { target: 'mini', reached: true, build: 'h', headless: true, scenarios: [{ id: 't1', costP50Ms: 6.2, costP95Ms: 11 }, { id: 't2', costP50Ms: null }],
    checks: { failing: 2, total: 10, failingNames: ['x', 'y'] }, night: '2026-12-11' };
  const s = run({ devices: { m5: live(1.2, 40000) }, notes: [note({ caught: 'no' })], labs: [mini], recheck: [{ noteId: 'a', status: 'waiting' }] });
  const h1 = rollHistory(null, s);
  assert.equal(h1.days.length, 1);
  const d = h1.days[0];
  assert.deepEqual(d.devices.m5, { per1k: 1.2, frames: 40000, verdict: 'red', source: 'live', basis: 'handover', scope: 'attended' });
  assert.deepEqual(d.devices.pixel9, { per1k: null, frames: 0, verdict: 'gray', source: null, basis: null, scope: null });
  assert.equal(d.scope, 'attended');
  assert.deepEqual(d.notes, { count: 1, missed: 1 });
  assert.deepEqual([d.page, d.split], ['orbiflow', 'page']);
  assert.deepEqual(d.main, { failing: 2, total: 10, build: 'h', page: 'orbiflow', names: ['x', 'y'] });
  assert.deepEqual(d.labs, { mini: { build: 'h', page: 'orbiflow', costs: { t1: { p50: 6.2, p95: 11 } } } });
  assert.deepEqual(d.recheck, { waiting: 1, 're-seen': 0, reopened: 0 });
  const again = rollHistory(h1, { ...s, devices: { ...s.devices, m5: { ...s.devices.m5, per1k: 0.4 } } });
  assert.equal(again.days.length, 1);
  assert.equal(again.days[0].devices.m5.per1k, 0.4);
  assert.equal(h1.days[0].devices.m5.per1k, 1.2); // not mutated
  const long = { days: Array.from({ length: 70 }, (_, i) => ({ date: addDays(DATE, -70 + i), devices: {}, notes: { count: 0, missed: 0 } })).reverse() };
  const rolled = rollHistory(long, s);
  assert.equal(rolled.days.length, HISTORY_DAYS);
  assert.equal(rolled.days.at(-1).date, DATE);
  assert.ok(rolled.days.every((x, i) => i === 0 || rolled.days[i - 1].date < x.date));
  assert.equal(long.days.length, 70);
  // a day without the stage-two inputs keeps only what it has
  const bare = rollHistory(null, run({ devices: { m5: liveV1(1) } })).days[0];
  assert.equal(bare.scope, 'all');
  assert.equal(bare.main, undefined);
  assert.equal(bare.labs, undefined);
  assert.equal(bare.recheck, undefined);
});

// ---------- the sample fixture ----------

function inputsFrom(summary) {
  const devices = {};
  for (const [k, d] of Object.entries(summary.devices)) if (d.live) devices[k] = d.live;
  const builds = Object.fromEntries(summary.builds.live.map((b, i) => [b, summary.builds.live.length - i]));
  // the other pages' rows (agg.pages.rows), from each device's pageRows (lib/score.mjs otherPageRows)
  const rows = {};
  for (const [k, d] of Object.entries(summary.devices)) {
    for (const { key, name, short, recentTs, ...dev } of d.pageRows ?? []) {
      const row = (rows[key] ??= { name, short, devices: {} });
      if (Object.keys(dev).length) row.devices[k] = dev;
      if (recentTs != null) (row.recent ??= {})[k] = recentTs;
    }
  }
  const pages = summary.pages ? { ...summary.pages, rows } : undefined;
  return {
    date: summary.date,
    agg: { date: summary.date, episodes: summary.episodes, builds, devices, views: summary.views, excluded: summary.excluded, ...(pages ? { pages } : {}) },
    notes: summary.notes.items,
    labs: summary.labs,
    builds: summary.builds.resolved,
    head: summary.main.head,
    live: summary.live,
    recheck: summary.recheck,
    cells: summary.cells,
    // DESIGN-v3: the ghosts (ghostSummary's shape, from each device's and each view cell's), last night's panel (laid out
    // already), the leak check and REQUESTS.md's index pass back as they are
    ghosts: ghostsFrom(summary),
    night: summary.play4x ?? null,
    leak: summary.leak ?? null,
    requests: summary.requests ?? null,
  };
}
function ghostsFrom(summary) {
  const strip = ({ target, verdict, ...g }) => g;
  const devices = {}, views = {};
  for (const [k, d] of Object.entries(summary.devices)) if (d.ghosts) devices[k] = strip(d.ghosts);
  for (const v of summary.views ?? []) for (const [k, c] of Object.entries(v.perDevice ?? {})) if (c?.ghost) (views[v.view] ??= {})[k] = strip(c.ghost);
  return Object.keys(devices).length || Object.keys(views).length ? { devices, views } : null;
}

test('byHost: the attended use by host passes through to the summary; a day without it has null', () => {
  assert.ok(sample.devices.pixel10.live, 'the sample keeps the Pixel 10\'s DeviceAgg');
  const agg = JSON.parse(JSON.stringify({ date: sample.date, devices: { pixel10: sample.devices.pixel10.live } }));
  agg.devices.pixel10.byHost = {
    pages: { episodes: 2, frames: 900, skips: 9, per1k: 10, topBuild: { build: 'aaaaaaa', share: 1 } },
    spacesheep: { episodes: 1, frames: 700, skips: 21, per1k: 30, topBuild: { build: 'bbbbbbb', share: 1 } },
    other: { episodes: 0, frames: 0, skips: 0, per1k: null, topBuild: null },
    sameBuild: [],
  };
  const s = score({ date: sample.date, agg, notes: [], labs: [], history: { days: [] }, config, now: Date.parse(sample.generatedAt) });
  assert.deepEqual(s.devices.pixel10.byHost.spacesheep, { episodes: 1, frames: 700, skips: 21, per1k: 30, ms: null, topBuild: { build: 'bbbbbbb', share: 1 } });
  assert.deepEqual(s.devices.pixel10.byHost.sameBuild, []);
  assert.equal(s.devices.pixel10.byHost.other.per1k, null);
  assert.equal(s.devices.m5.byHost, null);
});

test('the sample is what score() makes of its own inputs', () => {
  const again = JSON.parse(JSON.stringify(score({ ...inputsFrom(sample), history: sampleHistory, config, now: Date.parse(sample.generatedAt) })));
  if (process.env.JERK_UPDATE_FIXTURES === '1') {
    writeFileSync(SUMMARY_PATH, `${JSON.stringify(again, null, 1)}\n`);
    const before = { days: sampleHistory.days.filter((d) => d.date !== again.date) };
    writeFileSync(HISTORY_PATH, `${JSON.stringify(rollHistory(before, again), null, 1)}\n`);
    return;
  }
  assert.deepEqual(again, sample, 'score() changed: if intended, run JERK_UPDATE_FIXTURES=1 node --test test/score.test.mjs');
  const before = { days: sampleHistory.days.filter((d) => d.date !== sample.date) };
  assert.deepEqual(JSON.parse(JSON.stringify(rollHistory(before, sample))), sampleHistory);
});

test('the sample has the mix the page must show', () => {
  const verdicts = Object.fromEntries(Object.entries(sample.devices).map(([k, d]) => [k, [d.verdict, d.per1k]]));
  assert.deepEqual(verdicts, { m5: ['red', 2.6], mini: ['gray', null], ipad: ['red', 5.5], pixel10: ['red', 42.81], pixel9: ['amber', 5.3] });
  assert.deepEqual(Object.keys(sample.devices), config.devices.map((d) => d.key));
  assert.deepEqual(Object.fromEntries(Object.entries(sample.devices).map(([k, d]) => [k, d.basis])), { m5: 'handover', mini: null, ipad: 'handover', pixel10: 'shown', pixel9: 'shown' });
  assert.equal(sample.devices.m5.offMain.build, 'fb3a91d');
  assert.equal(sample.devices.pixel10.offMain, null); // its unknown build holds 40 % of the skips, not most
  assert.equal(sample.views.length, 8);
  assert.equal(sample.notes.count, 8);
  assert.equal(sample.notes.missed, 2);
  assert.equal(sample.notes.detector, 1);
  assert.equal(sample.notes.requests, 1, 'a request for a test, in the shape of the 16:12 note');
  // DESIGN-v3: ghosts on four devices (the Pixel 9's top line never read), last night's Play at 4x with a device not
  // reached, the leak check, and REQUESTS.md with an entry for the detector note
  assert.deepEqual(Object.fromEntries(Object.entries(sample.devices).map(([k, d]) => [k, d.ghosts?.verdict ?? null])), { m5: 'amber', mini: null, ipad: 'red', pixel10: 'green', pixel9: 'gray' });
  assert.deepEqual(sample.play4x.columns.map((c) => [c.key, c.reached]), [['m5', true], ['pixel9', false], ['pixel10', false], ['mini', true]]);
  assert.deepEqual(sample.play4x.rows.map((r) => r.source), ['named', 'used', 'used', 'rotation', 'rotation', 'rotation']);
  assert.deepEqual(sample.play4x.columns.map((c) => c.cells), [3, 0, 0, 6]);
  assert.equal(sample.play4x.approval.moved, "main's device code has changed since the approved 1a2b3c4: the night ran 1a2b3c4 (2 files)");
  assert.equal(sample.leak.ok, true);
  assert.ok(sample.fixQueue[0].prompt.includes('REQUESTS.md#thu-10-dec-2026-1147-spoken-the-half-plane-jets-stutter-on-the-phone'));
  assert.deepEqual(sample.fixQueue.map((f) => f.kind), ['detector', 'missed-note', 'red-view', 'red-view', 'regression', 'amber-view']);
  assert.equal(sample.regressions.length, 1);
  assert.deepEqual(recheckCounts(sample.recheck), { waiting: 5, 're-seen': 1, reopened: 1 });
  assert.deepEqual([sample.main.failing, sample.main.prevFailing, sample.main.newFailures.length, sample.main.fixed.length], [84, 52, 34, 2]);
  assert.equal(sample.live.length, 2);
  assert.equal(sample.cells.length, 6);
  assert.deepEqual(sample.builds.staleNotes.map((x) => x.noteId), ['n-1210-091204', 'n-1210-163002', 'n-1210-230512']);
  assert.equal(sampleHistory.days.length, 14);
  assert.equal(sampleHistory.days.at(-1).date, sample.date);
  for (const d of sampleHistory.days) assert.deepEqual(Object.keys(d.devices).sort(), config.devices.map((x) => x.key).sort());
  assert.ok(settings(config).minFrames === config.views.minFrames);
});

test('the sample is synthetic: no session ids, serials, private hosts or addresses', () => {
  const text = readFileSync(SUMMARY_PATH, 'utf8') + readFileSync(HISTORY_PATH, 'utf8');
  assert.doesNotMatch(text, /ses_[0-9a-f]{6,}|dev_[0-9a-f]{6,}/);
  assert.doesNotMatch(text, /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  assert.doesNotMatch(text, /\.local\b|\.ts\.net\b|tailscale|@[a-z0-9.-]+\.(com|org|net|dev)\b/i);
});

test('unseen: devices not scored from his use, notes without telemetry, labs not reached or on demand, what was set aside', () => {
  const u = unseen(sample, config);
  assert.deepEqual(u.devices.map((d) => d.devKey), ['mini']);
  assert.match(u.devices[0].why, /the lab measures its cost per frame, not skips/);
  assert.deepEqual(u.notes.map((n) => n.id), ['n-1210-192245']);
  assert.deepEqual(u.labs.map((l) => [l.devKey, l.why]), [
    ['ipad', 'not run at night: no lock check that fails closed exists yet, and a run would have to open a browser on it'],
    ['pixel10', 'on demand only; nights if you set labs.pixel10'],
    ['pixel9', 'screen off since 05:10: the lab never wakes a phone'],
  ]);
  assert.deepEqual(u.excluded.map((x) => [x.key, x.skips, x.episodes]), [['hiding', 142, 37], ['asleep', 18, 21]]);
  assert.equal(u.excluded[0].why, sample.excluded.hiding.label);
  assert.deepEqual(u.missing, []);
  const bare = unseen({ ...sample, excluded: { local: { episodes: 3, skips: 5 }, asleep: { episodes: 0, skips: 0 } } }, config);
  assert.deepEqual(bare.excluded.map((x) => [x.key, x.why]), [['local', 'local']]);
});

test('worst view: the most counted skips among the views above the target, as telemetry.mjs orders them', () => {
  const wv = (view, frames, skips) => ({ view, frames, skips, per1k: Math.round((100000 * skips) / frames) / 100, url: `k=${view}` });
  const s = run({
    devices: {
      // P has the highest rate but few skips; Q cost the most skips; R is within the Pixel 10's target of 10.
      pixel10: live(20, 90000, { worstViews: [wv('R', 90000, 200), wv('Q', 40000, 480), wv('P', 2000, 60)] }),
      // The iPad's most skips are in S, within its target of 2: T, above it, is the place to start.
      ipad: live(3, 90000, { worstViews: [wv('S', 90000, 150), wv('T', 5000, 15)] }),
    },
  });
  assert.equal(s.devices.pixel10.verdict, 'red');
  assert.equal(s.devices.ipad.verdict, 'amber');
  assert.deepEqual(s.fixQueue.map((f) => [f.kind, f.devKey, f.view]), [['red-view', 'pixel10', 'Q'], ['amber-view', 'ipad', 'T']]);
});

test('a note about the same device and view joins the item it answers; a device red by a note alone says the note once', () => {
  const s = run({
    devices: {
      m5: live(1, 90000, { worstViews: [{ view: 'A', frames: 9000, skips: 18, per1k: 2, url: 'k=A' }] }),
      pixel9: live(0.5, 20000),
    },
    views: [
      { view: 'A', frames: 9000, perDevice: { m5: { episodes: 5, frames: 9000, skips: 18, per1k: 2, pops: 0, popsPer1k: 0, url: 'k=A' } } },
      { view: 'G', frames: 20000, perDevice: { pixel9: { episodes: 9, frames: 20000, skips: 10, per1k: 0.5, pops: 0, popsPer1k: 0, url: 'k=G' } } },
    ],
    notes: [
      note({ id: 'ny', devKey: 'm5', view: 'A', caught: 'yes', episodes: [21, 22, 23], why: 'nine counted skips around it' }),
      note({ id: 'nm', devKey: 'pixel9', view: 'G', caught: 'no', episodes: [31, 32], why: 'nothing counted around it', ts: Date.parse('2026-12-10T21:00:00Z'), pt: '2026-12-10 13:00' }),
    ],
  });
  assert.deepEqual(s.fixQueue.map((f) => [f.kind, f.also, f.devKey, f.view, f.noteIds]), [
    ['missed-note', ['red-view'], 'pixel9', 'G', ['nm']],
    ['amber-view', [], 'm5', 'A', ['ny']],
  ]);
  const [red, amber] = s.fixQueue;
  assert.equal(red.evidence.filter((e) => /^Why the instruments missed it: nothing counted around it$/.test(e)).length, 1);
  assert.ok(!red.evidence.some((e) => e.startsWith('What the instruments saw')));
  assert.ok(amber.evidence.includes('What the instruments saw: nine counted skips around it'));
  assert.deepEqual(amber.episodes, [21, 22, 23]);
  assert.match(amber.prompt, /repro-episode\.mjs 22 replays that episode/);
  assert.match(amber.prompt, /\n {3}Note ny, Thu 10 Dec 12:00, M5: "synthetic note" https:\/\/\S+#k=A/);
  assert.match(amber.prompt, /node tools\/notes-telemetry\.mjs --at "2026-12-10 12:00" once/);
});

test('the iPad line runs nothing on the iPad, whatever browser he used there; a note on another device says so', () => {
  const wv = { view: 'B', frames: 8000, skips: 120, per1k: 15, url: 'k=B' };
  for (const seenAs of [{ 'iPad · Safari 27.2 · GPU': 4, 'iPad · Chrome 158 · GPU': 30 }, { 'iPad · Safari 27.2 · GPU': 40 }]) {
    const p = run({ devices: { ipad: live(12, 90000, { worstViews: [wv], seenAs }) } }).fixQueue[0].prompt;
    assert.match(p, /--device ipad-chrome --hash 'k=B'/);
    assert.match(p, /Chromium at the iPad's size: it shows how the page is laid out and moves there, and tells nothing of WebKit's drawing or timing/);
  }
  const other = run({ notes: [note({ id: 'no', devKey: 'other', caught: 'no', view: 'D' })] });
  const f = other.fixQueue[0];
  assert.equal(f.kind, 'missed-note');
  assert.match(f.title, /^Another device: the jerk you noticed at 12:00 in D/);
  assert.match(f.prompt, /Device: a device outside the five\./);
  assert.match(f.prompt, /names no device of the five/);
  assert.doesNotMatch(f.prompt, /Rules for his devices/);
});
