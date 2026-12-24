// Pops have been counted by a new rule since Thu 24 Dec 2026 (popRule 2), many times fewer for the same picture. Nothing here holds
// a count of one rule against one of the other: not a sum, not a usual rate, not a tally. All records are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aggregate, annotateAttended, slim } from '../lib/telemetry.mjs';
import { joinNotes, visualBaselines } from '../lib/notes.mjs';
import { returnMeasurement } from '../lib/return-reading.mjs';
import { fixQueue, POPS_CHANGED, popWords, score } from '../lib/score.mjs';
import { renderPage } from '../lib/page.mjs';
import { visualAlerts } from '../lib/visual-alerts.mjs';
import { dayVerdicts, verdictSummary } from '../lib/verdicts.mjs';
import { verdictTable } from '../lib/verdict-table.mjs';

const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
const MIN = 60_000, ts = Date.parse('2026-12-24T20:00Z'), date = '2026-12-24';
const luma = (n) => Array.from({ length: n }, () => ({ kind: 'luma-pop' }));
const ep = (id, n, extra = {}) => ({ ...slim({ id, ts, app: 'orbiflow', host: 'github-pages', buildId: 'abcdef1', deviceLabel: 'macOS 26 · Chrome 158 · M5 Max',
  dpr: 2, vp: '1841x1474', frames: 2000, durationMs: 5000, skips: 0, sig: '332', print: 'jets', chart: 'disc', primaryAction: 'drag', focused: true,
  pops: n, popEvents: luma(n), ...extra }, config), attended: true });
const NEW = { popRule: 2 };

test('an episode has the rule of its pops from a full record, a compact one and a saved day, and is of rule 1 without', () => {
  for (const raw of [{ popRule: 2 }, { diagnostics: { popRule: 2 } }]) {
    const e = ep(1, 3, raw);
    assert.equal(e.popRule, 2);
    assert.equal(slim(e, config).popRule, 2, 'read again from the saved day');
  }
  for (const raw of [{}, { popRule: 1 }, { popRule: null }]) assert.equal('popRule' in ep(1, 3, raw), false);
  assert.equal(ep(1, 3, { popRule: 3 }).popRule, 3);
});

test('a day that holds both counts says so where it adds them, and the page says once when the count changed', () => {
  const day = (eps) => score({ agg: aggregate(eps, config, { date }), config, history: null });
  const cell = (s) => s.views[0].perDevice.m5;
  const [old, both, now] = [[ep(1, 40)], [ep(1, 40), ep(2, 3, NEW)], [ep(2, 3, NEW), ep(3, 0, NEW)]].map(day);
  assert.deepEqual([old, both, now].map((s) => cell(s).popRule), [undefined, 'mixed', 2]);
  assert.deepEqual([old, both, now].map((s) => s.devices.m5.live.popRule), [undefined, 'mixed', 2]);
  assert.deepEqual([old, both, now].map((s) => popWords(cell(s))), ['40 pops, old count', '43 pops, old and new count', '3 pops']);
  assert.equal(popWords({ pops: 0 }), '0 pops');
  const eps = annotateAttended([ep(1, 40), ep(2, 3, NEW)], config);
  const html = renderPage({ summary: { ...both, visualAlerts: visualAlerts(date, eps, config) }, config });
  assert.match(html, /43 pops, old and new count/);
  assert.match(html, /40 pops, old count/);
  assert.match(html, /· 3 pops ·/);
  assert.equal(html.split(POPS_CHANGED).length, 2, 'in one place');
});

test('a pop is held against the usual rate of its own rule, never of the other', () => {
  // A week as it was, with five false pops in every window, and the first hours of the new count, with none.
  const week = Array.from({ length: 30 }, (_, i) => ep(100 + i, 5, { ts: ts - (i + 40) * 20 * MIN }));
  const since = Array.from({ length: 30 }, (_, i) => ep(200 + i, 0, { ts: ts - (i + 1) * 20 * MIN, ...NEW }));
  const usual = visualBaselines([...week, ...since], config);
  const { pops, 'pops by rule 2': newer, blur } = usual.m5.families;
  assert.deepEqual([pops.n, pops.p75, newer.n, newer.p75], [30, 5, 30, 0]);
  assert.equal(blur.n, 60, 'a family without pops has one usual rate, as before');
  assert.equal(usual.m5.families.clip.n, 60, 'and so has one of the layout, whose pops are counted as they were');

  const say = (rows, vis = usual) => joinNotes([{ id: 'n-1224-120000', ts, text: 'Feedback for Orbiflow. The picture pops when I drag.' }],
    rows, config, { visualBaselines: vis })[0];
  const hit = say([ep(1, 1, NEW)]);
  assert.equal(hit.caught, 'yes', hit.why);
  assert.match(hit.why, /luma-pop ×1 .*more than .*75th percentile of 0/);
  assert.equal(say([ep(1, 5)]).caught, 'partly', 'five by the old rule are the usual five');
  // An old tab beside the new one, in the same minutes: its pops are no evidence for or against the new count.
  const beside = say([ep(1, 1, NEW), ep(2, 40, { ts: ts - MIN })]);
  assert.match(beside.why, /luma-pop ×1 in/);
  assert.doesNotMatch(beside.why, /×4[01]/);
  assert.match(beside.popEvidence[0].others[0].detail, /^luma-pop ×40 · old count/);
  // On the first day the new count has no usual rate yet, and the old one does not stand in for it.
  const first = say([ep(1, 1, NEW)], visualBaselines(week, config));
  assert.equal(first.caught, 'partly');
  assert.match(first.why, /too few windows/);
  // The agent who mends it is told not to set the two side by side.
  const missed = say([ep(1, 0, NEW)]);
  assert.equal(missed.caught, 'no');
  assert.match(fixQueue({ notes: { items: [missed] }, devices: {}, date }, config)[0].prompt, /popRule 2 and pops without it are two different counts/);
});

test('an uneven step of the camera is no pop any more, and answers his note as it did', () => {
  const step = { primaryAction: 'wheel', actions: ['wheel'], anomalyCount: 1, anomalies: [{ kind: 'wheel-cadence-jerk', mode: 'wheel' }] };
  const say = (e) => joinNotes([{ id: 'n-1224-120000', ts, text: 'Feedback for Orbiflow. The picture jumps when I scroll.' }], [e], config)[0].why;
  assert.match(say(ep(1, 1, { ...step, popEvents: [{ kind: 'wheel-jerk-pop', mode: 'wheel' }] })), /^wheel-jerk-pop ×1 in/);
  assert.match(say(ep(1, 0, { ...step, ...NEW })), /^wheel-cadence-jerk in 1 episode in/);
});

test('a later visit by the other count is not set beside the first recording', () => {
  const back = (first, later) => returnMeasurement({ category: 'visual', symptoms: ['pops'] }, first, [later], null).detail;
  assert.equal(back(ep(1, 40), ep(2, 1, NEW)), 'luma-pop ×1 · new count, not to be compared with the first recording');
  assert.equal(back(ep(1, 1, NEW), ep(2, 9)), 'luma-pop ×9 · old count, not to be compared with the first recording');
  assert.equal(back(ep(1, 40), ep(2, 9)), 'luma-pop ×9');
});

test('the meter table keeps the hits and the false alarms of the new count in a row of their own', () => {
  const note = (id, build) => ({ id, ts, text: 'There are no pops here, it is clean.', devKey: 'm5', build, episodeId: Number(id.slice(-1)), viewParts: {} });
  const rows = [...dayVerdicts('2026-12-23', [note('n-1223-120001', 'abcdef1')], [ep(1, 7)], config),
    ...dayVerdicts(date, [note('n-1224-120002', 'abcdef1')], [ep(2, 0, NEW)], config)];
  assert.deepEqual(rows.map((r) => [r.meter, r.outcome, r.popRule]), [['pops', 'false-alarm', undefined], ['pops', 'quiet', 2]]);
  const daily = new Map(['2026-12-23', date].map((d) => [d, { telemetry: true, rows: rows.filter((r) => r.date === d) }]));
  const s = verdictSummary('2026-12-23', date, daily);
  assert.deepEqual(s.groups.map((g) => [g.popRule, g.falseAlarms, g.correctQuiet]), [[undefined, 1, 0], [2, 0, 1]]);
  const html = verdictTable(s);
  assert.match(html, /Pops, new count<br>/);
  assert.ok(html.includes(POPS_CHANGED));
  assert.ok(!verdictTable(verdictSummary('2026-12-23', '2026-12-23', daily)).includes('new count'), 'nothing of it before there is one');
});
