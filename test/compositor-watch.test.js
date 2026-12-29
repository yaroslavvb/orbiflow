// compositor-watch.test.js — the helper on a Mac reads how much of a core that Mac's own compositor has, and tells the pages that listen (tools/frame-truth/compositor.mjs). His note of
// Tue 29 Dec 2026, 13:14: "there are some hitches, and it's recorded in the telemetry". The page was in time; another program kept the compositor at 85 % of a core, and nothing said so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCompositorWatch, secondsOf } from '../tools/frame-truth/compositor.mjs';

const settle = () => new Promise(setImmediate);
const written = (s) => ` ${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}\n`;

/** A Mac by the clock of the test: `mac.pid` its compositor ('' for none), `mac.had` the seconds of a core that it has had. on(ms, share): so long goes by, and that much of a core goes to it. */
function stand(pid = '171') {
  const mac = { pid, had: 103768.08, clock: 0, ran: [], told: [], waits: [] };
  let wake = null;
  const watch = createCompositorWatch((share) => mac.told.push(share), {
    run: async (program, args) => {
      mac.ran.push([program, ...args].join(' '));
      if (program.endsWith('pgrep')) return mac.pid ? mac.pid + '\n' : '';
      return mac.pid && args.at(-1) === mac.pid ? written(mac.had) : '';
    },
    now: () => mac.clock,
    wait: (ms) => new Promise((done) => { mac.waits.push(ms); wake = done; }),
  });
  const on = async (ms, share) => { mac.clock += ms; mac.had += share * ms / 1000; wake?.(); wake = null; await settle(); };
  return { mac, watch, on };
}

test('the processor time as ps writes it on a Mac, and nothing of any other text', () => {
  assert.equal(secondsOf('1729:28.08\n'), 1729 * 60 + 28.08);
  assert.equal(secondsOf('  0:00.07\n'), 0.07);
  for (const text of ['', '\n', '01:02:03\n', '1-01:02:03\n', '12:5.00', 'ps: illegal option', '12:00,50']) assert.equal(secondsOf(text), null, JSON.stringify(text));
});

test('the share of a core since the last look, every two seconds, and one look for one program', async () => {
  const { mac, watch, on } = stand();
  assert.deepEqual(mac.ran, [], 'nothing is run before a page listens');
  watch.listen(true); await settle();
  assert.deepEqual([mac.ran, mac.told, mac.waits], [['/usr/bin/pgrep -x WindowServer', '/bin/ps -o cputime= -p 171'], [], [2000]], 'the first look has nothing to compare with');
  await on(2000, 0.86); await on(2000, 0.3); await on(2600, 0.5); await on(2000, 0); await on(2000, 1.4);
  assert.deepEqual(mac.told, [0.86, 0.3, 0.5, 0, 1.4], 'by the time that really went by, and more than a core where it has more than one');
  assert.equal(mac.ran.filter((r) => r.includes('pgrep')).length, 1);
  assert.deepEqual(new Set(mac.ran), new Set(['/usr/bin/pgrep -x WindowServer', '/bin/ps -o cputime= -p 171']), 'no other program is looked at');
});

test('where it cannot be read nothing is said, and it is looked for again', async () => {
  const none = stand('');
  none.watch.listen(true); await settle();
  await none.on(30000, 1); await none.on(30000, 1);
  assert.deepEqual([none.mac.told, none.mac.waits], [[], [30000, 30000, 30000]]);
  // it ends in the middle, and another one comes up with a time of its own
  const { mac, watch, on } = stand();
  watch.listen(true); await settle();
  await on(2000, 0.4);
  mac.pid = ''; await on(2000, 0.4);
  mac.pid = '482'; mac.had = 1.25; await on(30000, 0);
  assert.deepEqual([mac.told, mac.ran.at(-1)], [[0.4], '/bin/ps -o cputime= -p 482']);
  await on(2000, 0.2);
  assert.deepEqual(mac.told, [0.4, 0.2]);
});

test('it reads for as long as a page listens, one look after the other', async () => {
  const { mac, watch, on } = stand();
  watch.listen(true); await settle();
  let looks = mac.ran.length;
  watch.listen(true); await settle();
  assert.equal(mac.ran.length, looks, 'another page that comes changes nothing');
  await on(2000, 0.5);
  watch.listen(false);
  looks = mac.ran.length;
  await on(2000, 0.9); await on(2000, 0.9);
  assert.deepEqual([mac.told, mac.ran.length], [[0.5], looks]);
  watch.listen(false); watch.listen(true); await settle();
  await on(2000, 0.7);
  assert.deepEqual(mac.told, [0.5, 0.7], 'nothing of the time in which nobody listened');
  assert.equal(mac.ran.length, looks + 2);
});

test('a look that is under way as the last page goes tells nothing', async () => {
  const told = [], answers = [];
  const watch = createCompositorWatch((share) => told.push(share), { run: () => new Promise((done) => answers.push(done)), now: () => 1000 * answers.length, wait: async () => {} });
  watch.listen(true); await settle();
  answers.at(-1)('171\n'); await settle();
  answers.at(-1)('1:00.00\n'); await settle();
  watch.listen(false);
  answers.at(-1)('1:01.00\n'); await settle();
  assert.deepEqual([told, answers.length], [[], 3]);
});

test('on a Mac it finds the compositor and reads it', { skip: process.platform !== 'darwin', timeout: 20000 }, async () => {
  const share = await new Promise((done) => {
    const watch = createCompositorWatch((x) => { watch.listen(false); done(x); }, { wait: () => new Promise((go) => { setTimeout(go, 400); }) });
    watch.listen(true);
  });
  assert.ok(share >= 0 && share < 10, String(share));
});
