// meter/telemetry.js and meter/delivery.js. What a visit reports, and who may send it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { github, record, space, tick, visit } from './kit.js';

for (const hz of [60, 120])
  test('one timing account at ' + hz + ' Hz', () => {
    const log = visit(github);
    // The first pictures of a motion are in no count.
    for (const [id, n] of [0, 2, 3, 4, 5, 6].entries()) log.record(record(id, n * tick, hz));
    const gap = log.record(record(6, 8 * tick, hz));
    const next = record(7, 9 * tick, hz);
    next.view.print = 'clocks';
    log.record(next);
    log.close();
    assert.deepEqual([gap.lost, gap.skips, gap.fps, gap.cause], [1, 1, 59, 'clock']);
    assert.deepEqual([next.lost, next.skips, next.fps], [0, 1, 59]);
    assert.deepEqual(
      log.episodes().map((e) => [e.print, e.frames, e.skips, e.totalSkips, e.lostPictures]),
      [
        ['jets', 7, 1, 1, 1],
        ['clocks', 1, 0, 1, 0],
      ],
    );
  });

test('no skip while hidden or idle, and history stays bounded across scene changes', () => {
  const log = visit('http://localhost/');
  // A slow hand leaves one picture still, and the motion goes on.
  const move = (from, frames = 9) => {
    for (let n = 0; n < frames; n++) log.record({ ...record(n, from + n * tick), active: n !== 5 });
  };
  const rest = (from, frames) =>
    Array.from({ length: frames }, (_, n) => log.record({ ...record(n, from + n * tick), active: false }));
  move(0);
  const idle = rest(9 * tick, 60);
  move(69 * tick);
  assert.deepEqual(
    [4, 5, 59].map((n) => idle[n].fps),
    [60, null, null],
  );
  // Five seconds of rest end an episode, and it is sent there.
  rest(78 * tick, 310);
  move(400 * tick);
  log.close('hidden');
  assert.deepEqual(
    log.episodes().map((e) => [e.frames, e.reason, e.skips]),
    [
      [16, 'idle', 0],
      [8, 'hidden', 0],
    ],
  );
  for (let n = 0; n < 44; n++) {
    const f = record(n + 40, 30000 + n * tick);
    f.view.chart = n % 2 ? 'disc' : 'uhp';
    log.record(f);
  }
  log.close();
  assert.ok(log.episodes().every((e) => e.skips === 0 && e.totalSkips === 0));
  assert.equal(log.episodes().length, 40);
  assert.equal(log.wire.length, 0);
});

test('only real visits on the two published pages can send', () => {
  for (const [url, opts] of [
    [github, { webdriver: true }],
    [github, { userAgent: 'Mozilla/5.0 (Macintosh) HeadlessChrome/158.0 Safari/537.36' }],
    [github, { process: globalThis.process }],
    [space, { disabled: true }],
    [github + '#k=*642&repro=7'],
    [space + '?lab=budget'],
    [github + '?skiplog=off'],
    [github + '?skiplog=https://example.com/'],
    ['https://yaroslavvb.github.io/orbiflow/'],
    ['https://other.spacesheep.app/'],
    ['http://localhost/?skiplog=on'],
  ]) {
    const log = visit(url, opts);
    log.record(record(1, 0));
    log.close();
    assert.equal(log.wire.length, 0, url);
  }
  const log = visit(github);
  log.env.location.hash = '#repro=7';
  log.env.dispatchEvent(new Event('hashchange'));
  log.env.location.hash = '#k=*642';
  log.record(record(1, 0));
  log.close();
  assert.equal(log.wire.length, 0);
});

test('the iPad app reports under a host of its own', () => {
  const log = visit('orbiflow-mini://app/?hz=120#k=*642');
  log.record(record(1, 0));
  log.close();
  assert.equal(log.wire.length, 1);
  const { app, host, producer } = log.episodes()[0];
  assert.deepEqual([app, host, producer], ['orbiflow-mini', 'ipad-app', 'human']);
  const test = visit('orbiflow-mini://app/?hz=120#k=*642&lab=1');
  test.record(record(1, 0));
  test.close();
  assert.equal(test.wire.length, 0);
});

test('a report says each thing once', () => {
  const log = visit(github);
  for (let i = 0; i < 30; i++) log.record(record(i, 1000 + i * tick));
  log.close('test');
  const [episode] = log.episodes();
  const said = Object.values(episode).filter((value) => value === episode.urlHash);
  assert.equal(said.length, 2, 'the address at the start and at the end');
});

test('another grid or fineness seals the old episode, and each reports its sizes', () => {
  const log = visit(github);
  log.record(record(1, 0));
  const slow = record(2, tick);
  // A browser without a timer says that it has none.
  delete slow.work.ms;
  log.record(slow);
  const next = record(3, 2 * tick);
  delete next.work.ms;
  next.gpu = { ...next.gpu, simRes: 226, dyeRes: 904 };
  log.record(next);
  log.record({ ...record(4, 3 * tick), gpu: next.gpu, fineness: 0.7 });
  log.close();
  assert.deepEqual(
    log
      .episodes()
      .map(({ frames, drsScale, gpuMetrics: g }) => [
        frames,
        drsScale,
        g.simRes,
        g.dyeRes,
        g.shutTaps,
        g.timerSupported,
      ]),
    [
      [2, 1, 160, 640, 1, true],
      [1, 1, 226, 904, 1, false],
      [1, 0.7, 226, 904, 1, true],
    ],
  );
});

test('a report that cannot be delivered is sent again, later each time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answered = () => new Promise(setImmediate);
  const log = visit(github, { status: (n) => (n < 3 ? 503 : 200) });
  log.record(record(1, 0));
  log.close();
  for (const [wait, sent] of [
    [0, 1],
    [2999, 1],
    [1, 2],
    [5999, 2],
    [1, 3],
    [60000, 3],
  ]) {
    t.mock.timers.tick(wait);
    await answered();
    assert.equal(log.wire.length, sent);
  }
  assert.deepEqual(new Set(log.wire).size, 1);
});
