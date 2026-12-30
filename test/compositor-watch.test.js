// compositor-watch.test.js — the helper on a Mac reads how much of a core that Mac's own compositor has, and tells the pages that listen (tools/frame-truth/compositor.mjs). His note of
// Tue 29 Dec 2026, 13:14: "there are some hitches, and it's recorded in the telemetry". The page was in time; another program kept the compositor at 85 % of a core, and nothing said so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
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

const HELPER = new URL('../tools/frame-truth/', import.meta.url).pathname, PANEL = '{"id":7,"name":"Panel","x":0,"y":0,"w":1728,"h":1117,"hz":60,"main":true}';
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
const until = async (is, what) => { for (let i = 0; i < 400; i++) { if (await is()) return; await pause(50); } assert.fail('it never came: ' + what); };
/** A counter for the helper to start: what it answers to `ask`, and else its `start` and a beat four times a second. */
const standIn = (ask, answer, start, beat) => `#!/bin/sh\nif [ "$1" = ${ask} ]; then echo '${answer}'; exit; fi\necho '${start}'\nwhile :; do echo '${beat}'; sleep 0.25; done\n`;
/** The helper itself on a port of its own, in a folder where stand-ins take the place of its two counters, which would lay squares on this Mac's screen and look at it. */
async function helper(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'present-live-')), log = path.join(dir, 'said.jsonl');
  for (const f of ['present-live.mjs', 'compositor.mjs']) fs.copyFileSync(path.join(HELPER, f), path.join(dir, f));
  for (const [name, ...words] of [
    ['present-times', '--displays', `{"displays":[${PANEL}]}`, '{"t":"start","onDisplay":true,"refreshMs":16.7}', '{"t":"beat","nowMs":1000,"ready":true,"presenting":true}'],
    ['picture-watch', '--may', '{"may":true}', '{"t":"start"}', '{"t":"beat","nowMs":1000,"ready":true,"flow":true}'],
  ]) { fs.writeFileSync(path.join(dir, name + '.swift'), ''); fs.writeFileSync(path.join(dir, name), standIn(...words), { mode: 0o755 }); }
  const free = http.createServer();
  await new Promise((done) => { free.listen(0, '127.0.0.1', done); });
  const { port } = free.address(), at = `http://127.0.0.1:${port}`;
  await new Promise((done) => { free.close(done); });
  const child = spawn(process.execPath, [path.join(dir, 'present-live.mjs'), '--port', String(port), '--picture', '--quiet', '--log', log], { stdio: 'ignore' });
  t.after(async () => { const over = new Promise((done) => { child.once('close', done); }); if (child.exitCode === null && child.kill()) await over; fs.rmSync(dir, { recursive: true, force: true }); });
  const pages = () => fetch(at + '/status').then((r) => r.json(), () => ({})).then((s) => s.pages);
  await until(async () => await pages() === 0, 'the helper');
  return {
    pages,
    /** How many words of the Mac it has had to tell, to whomever. */
    told: () => fs.readFileSync(log, 'utf8').split('\n').filter((row) => row.includes('"t":"mac"')).length,
    /** A page that listens, and all that it hears. */
    async page(query = '') {
      const heard = [], line = new AbortController(), { body } = await fetch(`${at}/events${query}`, { signal: line.signal });
      (async () => { let rest = ''; for await (const some of body) { const rows = (rest + Buffer.from(some)).split('\n\n'); rest = rows.pop(); heard.push(...rows.map((row) => JSON.parse(row.slice(6)))); } })().catch(() => {});
      return { heard, macs: () => heard.filter((m) => m.t === 'mac'), leave: () => line.abort() };
    },
  };
}

test('the helper tells every page that listens, whoever looks at its picture, and looks no more once the last has gone', { skip: process.platform !== 'darwin', timeout: 90000 }, async (t) => {
  const { page, pages, told } = await helper(t);
  // (on his laptop the helper looks at the picture of each page, so not one of them goes by the squares)
  const seen = await page('?x=600&y=400&w=320&h=200&every=1');
  await until(() => seen.macs().length > 0, 'a word for the page whose own picture is looked at');
  const other = await page(), before = seen.macs().length;
  await until(() => other.macs().length > 0 && seen.macs().length > before, 'a word for both');
  assert.ok(seen.heard.some((m) => m.t === 'beat' && m.by === 'picture') && other.heard.some((m) => m.t === 'beat' && !m.by), 'one goes by its picture, and one by the squares');
  assert.deepEqual(other.macs()[0], seen.macs()[before], 'the same word');
  for (const m of [...seen.macs(), ...other.macs()]) {
    assert.deepEqual(Object.keys(m), ['t', 'compositor'], 'and nothing else about the Mac');
    assert.ok(m.compositor >= 0 && m.compositor < 10, String(m.compositor));
  }
  seen.leave(); other.leave();
  await until(async () => await pages() === 0, 'the end of both pages');
  const last = told();
  await pause(2600);
  assert.equal(told(), last, 'nobody listens');
});
