// lost-pictures-saved.test.js — what the line counts is what the database is sent. His word, typed Mon 28 Dec 2026: "I want to make sure that all the skips are properly reflected in the telemetry
// displayed in the status line (and saved to database)". Six recordings of his laptop go through the page's monitor and its logger, and Mini's account and report.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createSyncMonitor } from '../src/vsync.js';
import { createSkipLogger } from '../src/skip-log.js';
import { account } from '../mini/meter/skips.js';

const T = 1000 / 60, { runs } = JSON.parse(fs.readFileSync(new URL('./fixtures/m5-lost-pictures.json', import.meta.url)));
/** The refreshes at which a picture stood too long, [first, how many], and the refresh after the last. */
function holdsOf(text) {
  const holds = []; let at = 40;
  for (const n of [...text].map(Number)) { if (n > 1) holds.push([at + 1, n - 1]); at += n; }
  return { holds, end: at + 30, lost: holds.reduce((a, [, n]) => a + n, 0) };
}

for (const [name, text] of Object.entries(runs)) test(`${name}: the reports of a visit have every picture that was lost, in the full app`, () => {
  const { holds, end, lost } = holdsOf(text), mon = createSyncMonitor({ targetHz: 60 }), sent = [];
  let clock = 1000;
  const real = performance.now;
  performance.now = () => clock;
  try {
    const kept = new Map(), log = createSkipLogger({
      storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) },
      now: () => clock, hostname: 'yaroslavvb.github.io', protocol: 'https:', origin: 'https://yaroslavvb.github.io', webdriver: false, search: '', hash: '', defaultEndpoint: 'https://collector.test/api/ingest',
      flushDelayMs: 0, attachLifecycle: false, getDeviceClass: () => 'desktop_high', getGpuRenderer: () => 'GPU',
      getSync: () => mon.stats(), getSyncCursor: () => mon.cursor(), getSyncWindowMax: (since, opts) => mon.windowMax(since, opts),
      getView: () => ({ sig: '2*2', kind: 'S', print: 'jets', chart: 'stereo', zoom: 1, tier: 0, playing: false, url: '#k=2*2&print=jets' }),
      send: () => true,
    });
    const seal = (why) => { const r = log.flush(why); if (r) sent.push(JSON.parse(JSON.stringify(r))); };
    log.onViewChange('init'); log.recordAction('wheel');
    for (let i = 0, h = 0; i < end; i++) {
      clock = 1000 + i * T;
      let more = false;
      for (; h < holds.length && holds[h][0] + 5 <= i; h++) more = mon.pictureStood(1000 + (holds[h][0] + 2) * T, holds[h][1], 60) || more;
      mon.ended(mon.frame('pattern', clock, 60, 1), clock + 2);
      if (more) log.onSkipsChanged();
      log.tick();
      if (i % 700 === 699) seal('periodic');
    }
    seal('pagehide'); log.close();
    if (process.env.LOOK) console.log(name, sent.map((e) => [e.reason, e.frames, e.skips, e.lostPictures, e.causes, e.hitches, e.diagnostics?.hitches, e.lostRefreshes]));
    const sum = (f) => sent.reduce((a, e) => a + (f(e) || 0), 0);
    assert.ok(sent.length > 1 || end < 700, `${sent.length} reports`);
    assert.equal(mon.stats().skips, lost);
    assert.deepEqual([sum((e) => e.skips), Math.round(sum((e) => e.lostPictures)), sum((e) => e.causes?.screen), sum((e) => e.hitches ?? e.diagnostics?.hitches)], [lost, lost, lost, lost]);
  } finally { performance.now = real; }
});

test('and in Orbiflow Mini', () => {
  for (const [name, text] of Object.entries(runs)) {
    const { holds, end, lost } = holdsOf(text), said = [], m = account(true, (f) => said.push(f), 0.32);
    for (let i = 0, h = 0; i < end; i++) {
      for (; h < holds.length && holds[h][0] + 6 <= i; h++) for (let k = 0; k < holds[h][1]; k++) m.missed((holds[h][0] + k) * T, 1, true);
      m.drawn({ now: i * T, beat: { refresh: i, div: 1, hz: 60, drawHz: 60, nominalMs: T }, active: true, work: { answered: true, start: i * T, done: i * T + 5 } });
    }
    m.rest();
    assert.deepEqual([said.at(-1).skips, said.reduce((a, p) => a + p.begun, 0), Math.round(said.reduce((a, p) => a + p.lost, 0))], [lost, lost, lost], name);      // (the line, and what a report sums: mini/meter/telemetry.js, summary)
  }
});
