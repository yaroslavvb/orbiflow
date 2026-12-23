import test from 'node:test';
import assert from 'node:assert/strict';
import { account } from '../mini/meter/skips.js';
import { telemetry } from '../mini/meter/telemetry.js';
import { transport as createTelemetryTransport } from '../mini/meter/delivery.js';
import { SKIP_LOG_MAX_ENTRIES, SKIP_LOG_DISABLED_KEY } from '../src/skip-log-format.js';
import { normalizeIngestPayload } from '../collector/src/stats-ingest.js';
import { buildReproUrls, reproCliFor, rowToEpisode } from '../collector/src/stats-episodes.js';

const app = 'orbiflow-mini';
const github = 'https://yaroslavvb.github.io/orbiflow/' + app + '/';
const space = 'https://7af71966-39c9-4879-b3ff-f2dc1d227d9d.spacesheep.app/';
const tick = 1000 / 60;
function frame(id, now, hz = 60) {
  return {
    id, now, active: true, action: 'pan',
    beat: { nominalMs: 1000 / hz, hz, div: hz / 60, drawHz: 60, refresh: Math.round(now * hz / 1000) },
    gpu: { simRes: 160, dyeRes: 640, renderW: 800, renderH: 600 }, cpuMs: 4,
    work: { ms: 9, done: now + 9 }, step: 8, exposure: { samples: 2, pixels: 8 },
    view: { sig: '*642', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, hash: 'k=*642&print=jets' },
  };
}

// Exercise the production encoder and collector decoder with an in-memory wire.
function open(url, { webdriver = false, enabled = true, disabled = false } = {}) {
  const env = Object.assign(new EventTarget(), {
    location: new URL(url), document: new EventTarget(), navigator: { webdriver },
  });
  if (disabled) env.localStorage = { getItem: key => key === SKIP_LOG_DISABLED_KEY ? '1' : null };
  const wire = [];
  const transport = opts => createTelemetryTransport({
    ...opts, customSend: (_, body) => wire.push(body),
  });
  const log = telemetry('12345678', { enabled, env, transport });
  // The account judges each picture and passes it on, as on the page. The
  // graphics card answers for one when the next is drawn.
  const screen = account(false, log.record);
  let last;
  function record(frame, ms = 0.5) {
    if (last) last.work.answered = true;
    screen.picture(last = frame);
    screen.handed(frame.beat, ms);
    return frame;
  }
  const close = reason => (screen.rest(), log.close(reason));
  return { ...log, record, close, wire, env };
}

for (const hz of [60, 120]) test('One timing account at ' + hz + ' Hz', () => {
  const log = open(github);
  // The first pictures of a motion are in no count.
  for (const [id, n] of [0, 2, 3, 4, 5, 6].entries()) log.record(frame(id, n * tick, hz));
  const gap = log.record(frame(6, 8 * tick, hz));
  const next = frame(7, 9 * tick, hz);
  next.view.print = 'clocks';
  log.record(next);
  log.close();
  assert.deepEqual([gap.lost, gap.skips, gap.fps, gap.cause], [1, 1, 59, 'clock']);
  assert.deepEqual([next.lost, next.skips, next.fps], [0, 1, 59]);
  assert.deepEqual(log.episodes().map(e => [e.print, e.frames, e.skips, e.totalSkips, e.lostPictures]), [
    ['jets', 7, 1, 1, 1], ['clocks', 1, 0, 1, 0],
  ]);
});

test('No skip while hidden or idle, and history stays bounded across scene changes', () => {
  const log = open('http://localhost/');
  // A slow hand leaves one picture still, and the motion goes on.
  const move = (from, frames = 9) => {
    for (let n = 0; n < frames; n++) log.record({ ...frame(n, from + n * tick), active: n !== 5 });
  };
  const rest = (from, frames) => Array.from({ length: frames },
    (_, n) => log.record({ ...frame(n, from + n * tick), active: false }));
  move(0);
  const idle = rest(9 * tick, 60);
  move(69 * tick);
  assert.deepEqual([4, 5, 59].map(n => idle[n].fps), [60, null, null]);
  // Five seconds of rest end an episode, and it is sent there.
  rest(78 * tick, 310);
  move(400 * tick);
  log.close('hidden');
  assert.deepEqual(log.episodes().map(e => [e.frames, e.reason, e.skips]), [[16, 'idle', 0], [8, 'hidden', 0]]);
  for (let n = 0; n < SKIP_LOG_MAX_ENTRIES + 4; n++) {
    const f = frame(n + 40, 30000 + n * tick);
    f.view.chart = n % 2 ? 'disc' : 'uhp';
    log.record(f);
  }
  log.close();
  assert.ok(log.episodes().every(e => e.skips === 0 && e.totalSkips === 0));
  assert.equal(log.episodes().length, SKIP_LOG_MAX_ENTRIES);
  assert.equal(log.wire.length, 0);
});

test('Only real visits on the two published pages can send', () => {
  for (const [url, opts] of [
    [github, { webdriver: true }], [space, { enabled: false }], [space, { disabled: true }],
    [github + '#k=*642&repro=7'], [space + '?lab=budget'], [github + '?skiplog=off'],
    [github + '?skiplog=https://example.com/'], ['https://yaroslavvb.github.io/orbiflow/'],
    ['https://other.spacesheep.app/'], ['http://localhost/?skiplog=on'],
  ]) {
    const log = open(url, opts);
    log.record(frame(1, 0));
    log.close();
    assert.equal(log.wire.length, 0, url);
  }
  const log = open(github);
  log.env.location.hash = '#repro=7';
  log.env.dispatchEvent(new Event('hashchange'));
  log.env.location.hash = '#k=*642';
  log.record(frame(1, 0));
  log.close();
  assert.equal(log.wire.length, 0);
});

test('The collector opens Orbiflow Mini for its tag and keeps the other viewer addresses', () => {
  for (const [url, host] of [[github, 'github-pages'], [space, 'spacesheep']]) {
    const log = open(url);
    for (let n = 0; n < 60; n++) log.record(frame(n + 1, (n + (n > 40)) * tick), 0.5 + n / 60);
    log.close();
    assert.equal(log.wire.length, 1);
    const result = normalizeIngestPayload(log.wire[0]);
    assert.ok(result.ok, result.error);
    const ep = rowToEpisode({ ...result.items[0].episode, id: 7 });
    assert.deepEqual([ep.page, ep.host, ep.skips, ep.frames], [app, host, 1, 60]);
    assert.deepEqual([ep.gpuMetrics.simRes, ep.gpuMetrics.dyeRes, ep.gpuMetrics.renderW,
      ep.gpuMetrics.renderH, ep.gpuMetrics.shutTaps], [160, 640, 800, 600, 2]);
    // The collector keeps a zero for whatever is missing, and a reader would
    // take it for a good result. So every number of motion has to be there.
    const near = (key, value, from = ep) => assert.ok(Math.abs(from[key] - value) < 0.05, key + ' ' + from[key]);
    for (const [key, value] of Object.entries({
      intervalP50Ms: tick, intervalP95Ms: tick, intervalWorstMs: 2 * tick, handoverUsualMs: 0.98, handoverMaxMs: 1.48,
      frameWorkUsualMs: 4, frameWorkMaxMs: 4, ghostStepPx: 8, mprtBlurPx: 8, scrollVelPx: 480,
    })) near(key, value);
    for (const key of ['gpuMsP50', 'gpuMsP95', 'gpuMsMax']) near(key, 9, ep.gpuMetrics);
    assert.equal(ep.reproUrls.githubPages, github + '#k=*642&print=jets&repro=7');
    assert.equal(ep.reproUrls.spacesheep, 'https://spacesheep.dev/@yaroslavvb/' + app + '#k=%2A642&print=jets&repro=7');
    assert.equal(reproCliFor(ep.page, ep.id), '');
  }
  // At 120 Hz a picture can be late by half its time. The causes still have to
  // add up to whole skips, or the collector drops them.
  const log = open(github);
  for (let n = 0; n < 60; n++) {
    const now = n * tick, ms = n % 20 === 10 ? 20 : 9;
    log.record({ ...frame(n + 1, now, 120), work: { ms, done: now + ms } });
  }
  log.close();
  const ep = rowToEpisode({ ...normalizeIngestPayload(log.wire[0]).items[0].episode, id: 8 });
  assert.deepEqual([ep.skips, ep.causes, ep.lostPictures], [2, { gpu: 2 }, 1.5]);
  assert.equal(buildReproUrls({ app: 'orbiflow' }).githubPages, 'https://yaroslavvb.github.io/orbiflow/');
  assert.match(buildReproUrls({ app: 'cut' }).githubPages, /fenchel-nielsen-cut/);
});

test('grid changes seal the old episode and report actual sizes and maximum samples', () => {
  const log = open(github);
  log.record(frame(1,0));
  const slow = frame(2,tick);
  slow.exposure = { samples:1, pixels:0 };
  // A browser without a timer says that it has none.
  delete slow.work.ms;
  log.record(slow);
  const next = frame(3,2*tick);
  delete next.work.ms;
  next.gpu = { ...next.gpu, simRes:226, dyeRes:904 };
  log.record(next);
  log.close();
  assert.deepEqual(log.episodes().map(({ frames, gpuMetrics:g })=>[frames,g.simRes,g.dyeRes,g.shutTaps,g.timerSupported]),
    [[2,160,640,2,true],[1,226,904,2,false]]);
});
