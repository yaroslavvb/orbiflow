import test from 'node:test';
import assert from 'node:assert/strict';
import { telemetry } from '../minimal/telemetry.js';
import { transport as createTelemetryTransport } from '../minimal/delivery.js';
import { SKIP_LOG_MAX_ENTRIES, SKIP_LOG_DISABLED_KEY } from '../src/skip-log-format.js';
import { normalizeIngestPayload } from '../collector/src/stats-ingest.js';
import { buildReproUrls, reproCliFor, rowToEpisode } from '../collector/src/stats-episodes.js';

const app = 'orbiflow-minimal-slow';
const github = 'https://yaroslavvb.github.io/orbiflow/' + app + '/';
const space = 'https://7af71966-39c9-4879-b3ff-f2dc1d227d9d.spacesheep.app/';
const tick = 1000 / 60;
function frame(id, now, hz = 60) {
  return {
    id, now, active: true, action: 'pan', beat: { nominalMs: 1000 / hz, hz, div: hz / 60, drawHz: 60 },
    gpu: { simRes: 160, dyeRes: 640, renderW: 800, renderH: 600 }, cpuMs: 4, exposure: { ms: 60, samples: 8 },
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
  return { ...telemetry('12345678', { enabled, env, transport }), wire, env };
}

for (const hz of [60, 120]) test('One timing account at ' + hz + ' Hz', () => {
  const log = open(github);
  log.record(frame(1, 0, hz));
  const normal = log.record(frame(2, tick, hz));
  assert.equal(normal.fps, 60);
  assert.equal(normal.lost, 0);
  const gap = frame(3, 3 * tick, hz);
  assert.equal(log.record(gap), gap);
  assert.equal(log.latest(), gap);
  assert.deepEqual([gap.lost, gap.skips, gap.fps], [1, 1, 59]);
  const next = frame(4, 4 * tick, hz);
  next.view.print = 'clocks';
  assert.equal(log.record(next).lost, 0);
  log.close();
  assert.deepEqual(log.episodes().map(e => [e.print, e.frames, e.skips, e.totalSkips]), [
    ['jets', 3, 1, 1], ['clocks', 1, 0, 1],
  ]);
  assert.equal(log.episodes()[0].lostPictures, 1);
});

test('No skip while hidden or idle, and history stays bounded across scene changes', () => {
  const log = open('http://localhost/');
  log.record(frame(1, 0));
  assert.equal(log.record({ ...frame(2, 6000), active: false }).fps, null);
  log.record(frame(3, 12000));
  const doc = log.env.document;
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  doc.hidden = false;
  for (let n = 0; n < SKIP_LOG_MAX_ENTRIES + 4; n++) {
    const f = frame(n + 4, 30000 + n * tick);
    f.view.chart = n % 2 ? 'disc' : 'uhp';
    assert.equal(log.record(f).skips, 0);
  }
  log.close();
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

test('The collector opens Minimal Slow for its tag and keeps the other viewer addresses', () => {
  for (const [url, host] of [[github, 'github-pages'], [space, 'spacesheep']]) {
    const log = open(url);
    log.record(frame(1, 0));
    log.record(frame(2, 2 * tick));
    log.close();
    assert.equal(log.wire.length, 1);
    const result = normalizeIngestPayload(log.wire[0]);
    assert.ok(result.ok, result.error);
    const ep = rowToEpisode({ ...result.items[0].episode, id: 7 });
    assert.deepEqual([ep.page, ep.host, ep.skips, ep.frames], [app, host, 1, 2]);
    assert.deepEqual([ep.gpuMetrics.simRes, ep.gpuMetrics.dyeRes, ep.gpuMetrics.renderW,
      ep.gpuMetrics.renderH, ep.gpuMetrics.shutTaps], [160, 640, 800, 600, 8]);
    assert.equal(ep.reproUrls.githubPages, github + '#k=*642&print=jets&repro=7');
    assert.equal(ep.reproUrls.spacesheep, 'https://spacesheep.dev/@yaroslavvb/' + app + '#k=%2A642&print=jets&repro=7');
    assert.equal(reproCliFor(ep.page, ep.id), '');
  }
  assert.equal(buildReproUrls({ app: 'orbiflow' }).githubPages, 'https://yaroslavvb.github.io/orbiflow/');
  assert.match(buildReproUrls({ app: 'cut' }).githubPages, /fenchel-nielsen-cut/);
});

test('grid changes seal the old episode and report actual sizes and maximum samples', () => {
  const log = open(github);
  log.record(frame(1,0));
  const idle = frame(2,tick);
  idle.exposure = { ms:0, samples:1 };
  log.record(idle);
  const next = frame(3,2*tick);
  next.gpu = { ...next.gpu, simRes:226, dyeRes:904 };
  log.record(next);
  log.close();
  assert.deepEqual(log.episodes().map(({ frames, gpuMetrics:g })=>[frames,g.simRes,g.dyeRes,g.shutTaps]),
    [[2,160,640,8],[1,226,904,8]]);
});
