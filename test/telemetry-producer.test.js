import test from 'node:test';
import assert from 'node:assert/strict';
import { createSkipLogger, SKIP_LOG_OUTBOX_KEY, SKIP_LOG_ENDPOINT_KEY, SKIP_LOG_STORAGE_KEY } from '../src/skip-log.js';
import { createReproRunner } from '../src/repro.js';
import { compactReportForStorage } from '../src/skip-log-format.js';

function setup(settings = {}, outbox = []) {
  const endpoint = 'https://collector.test/api/ingest';
  const cache = new Map([[SKIP_LOG_ENDPOINT_KEY, endpoint],
    [SKIP_LOG_OUTBOX_KEY, JSON.stringify(outbox.map(e => JSON.stringify(e)))]]);
  const before = new Map(cache);
  const storage = { getItem: k => cache.get(k) ?? null, setItem: (k, v) => cache.set(k, v), removeItem: k => cache.delete(k) };
  const sent = [];
  const sync = { frames: 0, skips: 0, clockHz: 60, events: [] };
  const logger = createSkipLogger({
    storage, sessionStorage: storage, hostname: 'yaroslavvb.github.io', defaultEndpoint: endpoint,
    attachLifecycle: false, flushDelayMs: 0, batchDelayMs: 0,
    getSync: () => sync, getView: () => ({ sig: '442', kind: 'E', chart: 'plane', print: 'scrolls' }),
    send: (_, body) => sent.push(JSON.parse(body)), ...settings,
  });
  function record(reason = 'pagehide') {
    sync.skips += 7;
    sync.frames += 72;
    return logger.flush(reason);
  }
  return { logger, sent, cache, before, record, sync };
}

test('producer isolates agent and lab windows from saved settings, explicit overrides and retries', () => {
  for (const [producer, settings] of [
    ['agent', { webdriver: true }], ['agent', { search: '?repro=4' }],
    ['agent', { hash: '#k=442&repro=1', search: '?skiplog=on' }],
    ['agent', { webdriver: true, search: '?skiplog=https://collector.test/log' }],
    ['lab', { hash: '#lab=budget', webdriver: true, search: '?skiplog=on' }],
    ['lab', { search: '?lab=budget&device=test' }],
  ]) {
    const { logger, sent, cache, before, record } = setup(settings, [{ skips: 1, producer: 'human' }]);
    try {
      assert.equal(logger.getEndpoint(), '');
      assert.equal(logger.setEndpoint('on'), '');
      assert.equal(logger.setEndpoint('https://collector.test/log'), '');
      assert.equal(logger.getTransportState().outboxCount, 0);
      logger.recordAction('drag');
      const ep = record();
      assert.equal(ep.producer, producer);
      assert.equal(compactReportForStorage(ep).producer, producer);
      assert.equal(logger.retryEpisode(ep), false);
    } finally { logger.close(); }
    assert.deepEqual(sent, []);
    assert.deepEqual(cache, before);
  }
});

// The browsers of the telemetry, 12 to 23 Dec 2026, by their own names. Until Wed 23 Dec 2026 the page asked navigator.webdriver alone,
// and 11,228 of a week's 89,696 lost pictures came from the first two of these.
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)', IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MACHINES = [
  `${MAC} HeadlessChrome/159.0.0.0 Safari/537.36`,
  `${MAC} Claude/19.39161.1 Chrome/156.0.8078.129 Safari/537.36`,
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))',
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 (compatible; Google-Read-Aloud; +https://support.google.com/webmasters/answer/1061943)',
  'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
];
const PEOPLE = [
  `${MAC} Chrome/159.0.0.0 Safari/537.36`,
  `${MAC} Chrome/155.0.0.0 Safari/537.36 OPR/139.0.0.0`,
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0',
  'Mozilla/5.0 (iPad; CPU OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.8154.60 Mobile/15E148 Safari/604.1',
  `${IPHONE} Mobile/23A341 [FBAN/FBIOS;FBAV/500.0.0.0.0;FBBV/123456789;FBDV/iPhone16,1;FBMD/iPhone;FBSN/iOS;FBSV/27.0;FBSS/3;FBCR/;FBID/phone;FBLC/en_US;FBOP/80]`,
  `${IPHONE} Mobile/23A341 Twitter for iPhone/12.1`,
  'Mozilla/5.0 (Linux; Android 16; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0.0.0.0;IABMV/1;]',
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36',
];

test('a browser that a machine drives is told by its own name too: its episodes are the agent\'s, and none is kept or sent', () => {
  for (const [producer, names] of [['agent', MACHINES], ['human', PEOPLE]]) for (const userAgent of names) {
    const { logger, sent, cache, before, record } = setup({ navigator: { userAgent, webdriver: false, maxTouchPoints: 0 } });
    try {
      assert.equal(record().producer, producer, userAgent);
      assert.equal(logger.getEndpoint() !== '', producer === 'human', userAgent);
    } finally { logger.close(); }
    assert.equal(sent.length, producer === 'human' ? 1 : 0, userAgent);
    if (producer === 'agent') assert.deepEqual(cache, before, userAgent);
  }
});

test('human, legacy and contradictory saved entries stay distinct on restore and explicit retry', () => {
  const saved = [{ skips: 1 }, { skips: 2, producer: 'human' }, { skips: 3, producer: 'agent' },
    { skips: 4, producer: 'human', diagnostics: { producer: 'lab' } }];
  const { logger, sent, cache, record } = setup({}, saved);
  try {
    assert.equal(logger.getTransportState().outboxCount, 2);
    const ep = record();
    assert.equal(ep.producer, 'human');
    assert.equal(JSON.parse(cache.get(SKIP_LOG_STORAGE_KEY)).at(-1).producer, 'human');
    assert.equal(logger.retryEpisode(saved[2]), false);
    assert.equal(logger.retryEpisode(saved[3]), false);
    assert.deepEqual(sent.flatMap(e => e.episodes ?? [e]).map(e => e.skips), [1, 2, 7]);
  } finally { logger.close(); }
});

test('a fresh loopback visit leaves a stored destination and its outbox dormant', () => {
  for (const hostname of ['127.0.0.1', 'localhost', '[::1]', '::1']) {
    const { logger, sent, cache, before, record } = setup({ hostname }, [{ skips: 1, producer: 'human' }]);
    try {
      assert.equal(logger.getEndpoint(), '');
      assert.equal(record().skips, 7);
      assert.deepEqual(sent, []);
      for (const key of [SKIP_LOG_OUTBOX_KEY, SKIP_LOG_ENDPOINT_KEY]) assert.equal(cache.get(key), before.get(key));
    } finally { logger.close(); }
  }
  const local = setup({ hostname: 'localhost', search: '?skiplog=/local-only' });
  try { assert.equal(local.logger.getEndpoint(), '/local-only'); }
  finally { local.logger.close(); }
});

test('the wire conserves skipped pictures when a window has incomplete or contradictory labels', () => {
  for (const [causeCounts, expected] of [
    [{ gpu: 1, clock: 2 }, { gpu: 1, clock: 2, unknown: 4 }],
    [{ gpu: 1, clock: 2, unknown: 4 }, { gpu: 1, clock: 2, unknown: 4 }],
    [{ gpu: 8, clock: 2 }, { unknown: 7 }],
  ]) {
    const { logger, record, sent } = setup({ getSyncWindowMax: () => ({ skips: 7, causeCounts }) });
    try {
      record('manual');
      const [ep] = sent;
      assert.equal(ep.producer, 'human');
      assert.deepEqual(ep.causes, expected);
      assert.deepEqual(ep.causeCounts, expected);
      assert.equal(Object.values(ep.diagnostics.skipBreakdown).reduce((a, b) => a + b, 0), ep.skips);
    } finally { logger.close(); }
  }
});

test('starting a replay sends the open human window before pausing a batched transport without storage', () => {
  const { logger, sent, sync } = setup({ batchDelayMs: 5000, storage: null, sessionStorage: null });
  try {
    logger.recordAction('wheel');
    sync.frames += 72;
    sync.skips += 7;
    logger.beginReplay();
    assert.equal(logger.isPaused(), true);
    assert.deepEqual(sent.map(ep => [ep.producer, ep.skips]), [['human', 7]]);
    logger.beginReplay();
    assert.equal(sent.length, 1);
  } finally { logger.close(); }
});

test('an API replay in an ordinary tab preserves the preceding human window and never posts the replay', async () => {
  const { logger, sent, record, cache } = setup();
  try {
    record();
    const runner = createReproRunner({
      skipLog: logger, search: '?skiplog=on', requestAnimationFrame: cb => setTimeout(cb, 0),
    });
    await runner.run({ primaryAction: 'ambient', durationMs: 10 }, { mount: false, keepTelemetry: true, settleAfterMs: 0 });
    assert.equal(logger.isPaused(), true);
    const count = sent.length;
    logger.setPaused(false);
    const ep = record();
    assert.equal(ep.producer, 'agent');
    assert.equal(logger.retryEpisode(ep), false);
    assert.equal(sent.length, count);
    assert.equal(JSON.parse(cache.get(SKIP_LOG_STORAGE_KEY)).at(-1).producer, 'human');
  } finally { logger.close(); }
});

test('a restored local summary cannot race the sealed outbox on retry', () => {
  const full = { producer: 'human', episodeId: 'saved-1', skips: 2,
    diagnostics: { loadContext: { v: 1, cpuStatus: 'unsupported' } }, trace: [{ op: 'play' }] };
  const summary = compactReportForStorage(full);
  const cache = new Map([[SKIP_LOG_STORAGE_KEY, JSON.stringify([summary])],
    [SKIP_LOG_OUTBOX_KEY, JSON.stringify([JSON.stringify(full)])]]);
  const storage = { getItem: k => cache.get(k) ?? null, setItem: (k, v) => cache.set(k, v), removeItem: k => cache.delete(k) };
  const { logger, sent, record } = setup({ storage, sessionStorage: storage });
  try {
    assert.equal(logger.list()[0].episodeId, full.episodeId);
    assert.equal(logger.retryEpisode(full.episodeId), false);
    assert.equal(logger.retryEpisode(logger.list()[0]), false);
    assert.equal(logger.retryEpisode({ ...summary }), false);
    record();
    assert.deepEqual(sent.flatMap(e => e.episodes ?? [e]).filter(e => e.episodeId === full.episodeId), [full]);
  } finally { logger.close(); }
});
