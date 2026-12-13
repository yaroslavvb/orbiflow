// The gate of his laptop's Safari (tools/perf/laptop-gate.mjs, npm run gate:laptop): what it looks at, how it counts, when
// it fails, and that a run which could not be made never reads as one that passed. The runs themselves need the laptop.
// His note of Sat 12 Dec 2026, 19:52: "I need to have, like, some kind of gate. … My test should make sure on laptop I
// don't drop so low."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FLOOR, GROUNDS, HELD, HIS, IN_EVERY_CHART, MOST, RECORD, beatOf, casesOf, fallsOf, idleSeconds, isLaptop, main, measureOff, middle, noiseOf, numbersOf, only, outOf, parseArgs, ratesOf, runVia, slowerOf, stampOf, verdictOf,
} from '../tools/perf/laptop-gate.mjs';

const F = 1000 / 60;
const even = (n, every = F, from = 0) => Array.from({ length: n }, (_, i) => from + i * every);
/** A motion as the page gives it: the times of its pictures, and what each cost. */
const live = (t, script = 2) => ({ t, script: t.map(() => script), beats: t, page: { skips: 0 }, long: [], calls: [], stages: [] });
const row = (id, n, o = {}) => ({ id, build: 0, round: 1, n: { most: n.fps, per1000: 0, ...n }, err: '', said: [], raw: {}, ...o });
const good = { fps: 60, scriptMs: 1, gpuMs: 1 };
/** What `f` says on the console, and what it gives. */
async function said(f) {
  const lines = [], was = [console.log, console.error];
  console.log = console.error = (...a) => { lines.push(a.join(' ')); };
  try { return { code: await f(), text: lines.join('\n') }; } finally { [console.log, console.error] = was; }
}

test('the rate is counted from the first picture to the last, and a lost one is a picture\'s time, whatever the clock rounds to', () => {
  const at = (t) => { const { fps, lost, per1000 } = ratesOf(t); return [fps, lost, per1000]; };
  assert.deepEqual(at(even(91)), [60, 0, 0]);
  assert.deepEqual(at(even(91).map(Math.round)), [60, 0, 0]);                                      // (Safari tells whole milliseconds)
  assert.deepEqual(at(even(91).map((t, i) => t + (i % 7 === 3 ? 6 : 0))), [60, 0, 0]);             // (frames begun late, and drawn)
  const one = even(91); for (let i = 40; i < 91; i++) one[i] += F;
  assert.deepEqual(at(one), [59.3, 1, 11]);
  const half = even(91); for (let i = 40; i < 91; i++) half[i] += F / 2;
  assert.deepEqual(at(half), [59.7, 0.5, 5.5]);                                                    // (a refresh of 120 Hz)
  assert.deepEqual(at(even(46, 2 * F)), [30, 45, 500]);                                            // (his Scrolls: one in two)
  assert.deepEqual(at([5]), [0, 0, 1000]);                                                         // (nothing drawn is all lost)
  assert.equal(ratesOf(one).longest, 33.3);
});

test('the screen\'s own rate is read from whole milliseconds', () => {
  for (const hz of [60, 120, 144, 75]) {
    const t = even(80, 1000 / hz).map(Math.round);
    if (hz !== 144) assert.equal(Math.round(1000 / beatOf(t)), hz, `${hz} Hz`);                    // (144 Hz reads 7 7 7 7: nearest to 144 all the same)
    else assert.ok(Math.abs(beatOf(t) - 1000 / 144) < 0.2);
  }
});

test('it looks at every print the page lists on the three grounds, at three in every other chart, and at the views of his notes', () => {
  const prints = { S: ['chain', 'jets', 'clocks', 'scrolls'], E: ['jets', 'waves'], H: ['chain', 'clocks', 'pebbles'] };
  const charts = { S: ['globe', 'stereo', 'peirce'], E: ['plane', 'riemann'], H: ['disc', 'uhp'] };
  const cases = casesOf(Object.fromEntries(Object.keys(prints).map((k) => [k, { prints: prints[k], charts: charts[k] }])));
  for (const g of GROUNDS) for (const p of prints[g.kind]) {
    const c = cases.find((x) => x.id === `${p}-${g.sig}`);
    assert.deepEqual(c.motions, ['play', 'drag'], `${p} on ${g.sig}`);
    assert.match(c.hash, /&rate=8$/);                                                              // (played as fast as he plays it)
  }
  for (const g of GROUNDS) for (const c of charts[g.kind].slice(1)) for (const p of IN_EVERY_CHART) assert.equal(cases.some((x) => x.id === `${p}-${g.sig}-${c}`), prints[g.kind].includes(p), `${p} in ${c}`);
  assert.deepEqual(HIS.map((c) => c.note).filter((n, i, l) => l.indexOf(n) === i), ['n-1212-195231', 'n-1212-194413', 'n-1212-194902']);
  for (const c of HIS) assert.ok(cases.some((x) => x.id === c.id && x.hash === c.hash));
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length, 'no name twice');
  assert.deepEqual(only(cases, ['scrolls']).map((c) => c.id), ['note-scrolls-*532', 'note-scrolls-532', 'scrolls-*532']);
  assert.deepEqual(only(cases, ['waves-632', 'jets-∗532']).map((c) => c.id), ['note-jets-*532', 'jets-*532', 'jets-*532-stereo', 'jets-*532-peirce', 'waves-632']);      // (∗ as he writes it)
  assert.equal(only(cases, []).length, cases.length);
});

test('a view is the worst of its motions, and the empty frame\'s own wait is taken off the chip\'s', () => {
  const n = numbersOf(
    { motions: { play: live(even(91)), drag: live(even(46, 2 * F)) } },
    { still: [1, 1, 1], motions: { play: { script: [1, 2, 3], gpu: [2, 3, 4] }, drag: { script: [7, 8, 9], gpu: [0.5, 0.8, 0.9] } } },
  );
  assert.deepEqual([n.fps, n.most, n.per1000, n.scriptMs, n.gpuMs], [30, 60, 500, 8, 2]);
  assert.equal(n.by.drag.gpuMs, 0);
  assert.deepEqual([n.by.play.scriptMs, n.by.play.script95], [2, 3]);
});

test('below his floor it fails and says by how much, and what it was; by less than the machine\'s own noise it does not', () => {
  assert.deepEqual(fallsOf(good), []);
  assert.deepEqual(fallsOf({ fps: 31, scriptMs: 43, gpuMs: 5 }), ['31 pictures a second, 26 under 57', '43 ms of script a picture, 37 over 6']);
  assert.deepEqual(fallsOf({ fps: 31, scriptMs: 1, gpuMs: 1 }, { was: good }), ['31 pictures a second, 26 under 57 (60 in the last good run)']);
  assert.deepEqual(fallsOf({ fps: 60, scriptMs: 1, gpuMs: 9.6 }, { was: good }), ['9.6 ms of the graphics chip a picture, 0.6 over 9 (1 ms in the last good run)']);
  const noise = { fps: 0.5, scriptMs: 0.4, gpuMs: 0.7 };
  assert.deepEqual(fallsOf({ fps: 56.6, scriptMs: 6.3, gpuMs: 9.6 }, { noise }), []);
  assert.equal(fallsOf({ fps: 56.4, scriptMs: 6.5, gpuMs: 9.8 }, { noise }).length, 3);
  assert.match(fallsOf({ ...good, most: MOST + 4 })[0], /^66 pictures a second where sixty are due/);      // (a screen of 120 Hz taken for 144: now one refresh, now two)
  assert.deepEqual(fallsOf({ fps: null, scriptMs: null, gpuMs: 1 }), [], 'a look that was not asked for judges nothing');
});

test('the page\'s own line has to say what was lost: in every view, and in his Voronoi with pictures held back on purpose', () => {
  // (his note of Sat 12 Dec 2026, 19:49: "I'm seeing a lot of skips, but it's not currently being reflected")
  assert.deepEqual([[0, 0], [0.5, 0], [1, 2], [6, 5], [45, 41], [0, 3], [9, 0], [6, 9]].map(([lost, counted]) => outOf(lost, counted)), [0, 0, 0, 0, 0, 2, 7.1, 1.4]);
  const lost = (n) => { const t = even(91); for (let i = 40; i < 91; i++) t[i] += n * F; return t; };
  const told = (n, skips, held) => numbersOf({ motions: { play: { ...live(lost(n)), page: { skips } } } }, null, held);
  assert.deepEqual(fallsOf(told(1, 1)), []);
  assert.deepEqual(fallsOf(told(4, 0)), ["4 pictures were lost and the page's own line says 0 skips"]);
  assert.equal(fallsOf(told(40, 2)).length, 2, 'the rate and the line');
  // held back: the rate is not judged there, and a view in which nothing was held back after all has not tried the meter
  assert.equal(HELD.hash, HIS.find((c) => c.note === 'n-1212-194902').hash); assert.ok(casesOf({}).some((c) => c.id === HELD.id && c.held));
  assert.deepEqual(fallsOf(told(6, 6, HELD.held)), []);
  assert.deepEqual(fallsOf(told(6, 0, HELD.held)), ["6 pictures were lost and the page's own line says 0 skips"]);
  assert.match(fallsOf(told(0, 0, HELD.held))[0], /the meter was not tried/);
  // (in one round of two it was right: it is right)
  assert.deepEqual(verdictOf([row('m', told(6, 0, HELD.held)), row('m', told(6, 6, HELD.held), { round: 2 })], 0).falls, []);
  assert.deepEqual(verdictOf([row('m', told(6, 0, HELD.held)), row('m', told(6, 1, HELD.held), { round: 2 })], 0).falls.map((f) => f.id), ['m']);
});

test('what got slower and still passes is said; a view that fell is tried once more and the better of the two counts', () => {
  assert.deepEqual(slowerOf({ fps: 60, scriptMs: 3.4, gpuMs: 1 }, good), ['3.4 ms of script a picture, 1 in the last good run']);
  assert.deepEqual(slowerOf({ fps: 59.8, scriptMs: 1.3, gpuMs: 1.2 }, good), []);
  assert.deepEqual(slowerOf({ fps: 60, scriptMs: 3.4, gpuMs: 1 }, good, { fps: 0, scriptMs: 1, gpuMs: 1 }), []);      // (within three times the noise)
  assert.deepEqual(slowerOf(good, null), []);
  const bad = { fps: 40, scriptMs: 1, gpuMs: 1 };
  assert.equal(middle([row('a', bad), row('a', good, { again: true })]).fps, 60);
  assert.equal(middle([row('a', bad), row('a', { ...bad, fps: 38 }, { again: true })]).fps, 40);
  assert.deepEqual(verdictOf([row('a', bad), row('a', good, { again: true }), row('b', bad), row('b', bad, { again: true })], 0).falls.map((f) => f.id), ['b']);
});

test('a page that does not open or says an error falls, whatever its numbers; the last build is the one judged', () => {
  const v = verdictOf([row('a', good, { err: 'the page did not open' }), row('b', good, { said: ['TypeError: x'] }), row('c', good), row('c', { ...good, fps: 20 }, { build: 1 })], 0);
  assert.deepEqual(v.falls, [{ id: 'a', why: ['the page did not open'] }, { id: 'b', why: ['it said: TypeError: x'] }]);
  assert.deepEqual(verdictOf([row('c', good), row('c', { ...good, fps: 20 }, { build: 1 })], 1).falls.map((f) => f.id), ['c']);
});

test('the noise is how far two rounds of a view lie apart, and one hiccup does not stand for it', () => {
  assert.equal(noiseOf([row('a', good)]), null);
  const rows = []; for (let i = 0; i < 30; i++) for (const r of [1, 2]) rows.push(row(`v${i}`, { fps: 60 - (r === 2 && i === 3 ? 20 : 0), scriptMs: 1 + (r === 2 ? 0.2 : 0), gpuMs: 1 }, { round: r }));
  const n = noiseOf(rows); assert.ok(n.fps === 0 && Math.abs(n.scriptMs - 0.2) < 0.051 && n.gpuMs === 0, JSON.stringify(n));
});

test('its arguments: a wrong one is refused, and the name of the laptop comes from the caller alone', (t) => {
  const was = process.env.ORBIFLOW_LAPTOP; t.after(() => { if (was === undefined) delete process.env.ORBIFLOW_LAPTOP; else process.env.ORBIFLOW_LAPTOP = was; });
  delete process.env.ORBIFLOW_LAPTOP;
  assert.equal(parseArgs([]).via, '');
  process.env.ORBIFLOW_LAPTOP = 'laptop-1'; assert.equal(parseArgs([]).via, 'laptop-1'); assert.equal(parseArgs(['--via', 'other']).via, 'other');
  const o = parseArgs(['--gate', '--only', 'scrolls,∗532', '--builds', 'a,here', '--rounds', '3', '--window', '1200x800', '--at', '1800,-40', '--view', 'https://x/orbiflow/#k=*532&print=jets']);
  assert.deepEqual([o.words, o.builds, o.rounds, o.window, o.at, o.views], [['scrolls', '∗532'], ['a', 'here'], 3, { width: 1200, height: 800 }, [1800, -40], ['k=*532&print=jets']]);
  for (const bad of [['--widow'], ['--window', 'wide'], ['--at', 'left']]) assert.throws(() => parseArgs(bad));
});

test('what could not be looked at is NOT JUDGED and exits 3, never 0: no laptop, somebody at it', async (t) => {
  const was = process.env.ORBIFLOW_LAPTOP; delete process.env.ORBIFLOW_LAPTOP; t.after(() => { if (was !== undefined) process.env.ORBIFLOW_LAPTOP = was; });
  const page = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gate-')), 'a.html'); fs.writeFileSync(page, '<head></head><script>window.__ORBIFLOW_BUILD__ = "abc1234"</script>');
  t.after(() => fs.rmSync(path.dirname(page), { recursive: true, force: true }));
  assert.equal(stampOf(fs.readFileSync(page, 'utf8')), 'abc1234');
  const none = await said(() => main(['--builds', page], { laptop: () => false, idle: () => Infinity }));
  assert.equal(none.code, 3); assert.match(none.text, /^NOT JUDGED: this is no laptop/); assert.doesNotMatch(none.text, /passed/);
  const busy = await said(() => main(['--builds', page], { laptop: () => true, idle: () => 40 }));
  assert.equal(busy.code, 3); assert.match(busy.text, /^NOT JUDGED: somebody was at this laptop 40 s ago/);
  assert.equal((await said(() => main(['--nothing']))).code, 2);
  assert.equal((await said(() => main(['--builds', '/no/such/page.html']))).code, 2);
  // (what the Mac says of itself)
  assert.equal(idleSeconds(() => '  | "HIDIdleTime" = 90000000000'), 90);
  assert.equal(idleSeconds(() => { throw new Error('no ioreg'); }), Infinity);
  if (process.platform === 'darwin' && process.arch === 'arm64') { assert.equal(isLaptop(() => 'Now drawing from AC Power\n -InternalBattery-0 (id=1) 80%'), true); assert.equal(isLaptop(() => 'Now drawing from AC Power'), false); }
});

test('on a screen that is not plugged in only what a picture costs is judged: no rate is seen, and none is said', async () => {
  // (his second screen, 4619x2598 of picture, Sat 12 Dec 2026, 19:44; the window here is a stand-in)
  const asked = [], open = async (o) => ({ goto: async (u) => { asked.push([o.width, o.height, o.dpr, u.replace(/^.*#/, '')]); }, evaluate: async () => JSON.stringify({ ok: true, still: [1], motions: { play: { script: [1, 2, 9], gpu: [3, 4, 5], stages: [] } }, said: [] }), close: async () => {} });
  const rows = await measureOff({ builds: [{ name: 'a', html: '<head></head>' }, { name: 'b', html: '<head></head>' }], cases: HIS.slice(3), window: { width: 2560, height: 1440 }, rounds: 2, open });
  assert.equal(rows.length, 8); assert.deepEqual(asked[0], [2560, 1440, 2, HIS[3].hash]);
  assert.deepEqual(rows.map((r) => r.build), [0, 1, 0, 1, 1, 0, 1, 0], 'the builds in turn, the other one first in the second round');
  assert.deepEqual([rows[0].n.fps, rows[0].n.scriptMs, rows[0].n.gpuMs], [null, 2, 3]);
  assert.deepEqual(verdictOf(rows, 1).falls, []);
  assert.deepEqual(parseArgs(['--screen', '2560x1440']).screen, { width: 2560, height: 1440 });
});

test('from another machine: the pages, the tool and the record go there, its exit code comes back, its folder goes; no answer is NOT JUDGED', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-via-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // (a stand-in for ssh: the other machine is a folder of this one, and the tool there is not run but said)
  const far = path.join(dir, 'far'), ssh = path.join(dir, 'ssh'); fs.mkdirSync(far);
  const standIn = (code, up = true) => fs.writeFileSync(ssh, `#!/bin/sh
while [ "$1" = "-o" ]; do shift 2; done
echo "$1" >> '${dir}/names'; shift
${up ? '' : 'exit 255'}
cd '${far}' || exit 9
case "$*" in
  *laptop-gate.mjs*) echo "$*" > '${dir}/asked'; D=$(ls -d Library/Caches/orbiflow-gate-*); (cd "$D" && ls -R . > '${dir}/there'); [ ${code} = 0 ] && echo '{"build":"from there"}' > "$D/test/laptop-record.json"; exit ${code};;
  *) exec /bin/sh -c "$*";;
esac
`, { mode: 0o755 });
  const builds = [{ name: 'c0b1dc2', html: '<p>one' }, { name: 'this tree', html: '<p>two' }], record = path.join(dir, 'record.json'), lines = [], say = (l) => lines.push(l);
  standIn(1);
  assert.equal(runVia('laptop-1', ['--via', 'laptop-1', '--builds', 'c0b1dc2,here', '--only', "scrolls,it's", '--record', record], { builds, record, ssh, say }), 1, 'a view fell there: it falls here');
  const asked = fs.readFileSync(path.join(dir, 'asked'), 'utf8'), there = fs.readFileSync(path.join(dir, 'there'), 'utf8');
  assert.match(asked, /'--only' 'scrolls,it'\\''s' '--builds' '0-c0b1dc2.html,1-this-tree.html'/);
  assert.doesNotMatch(asked, /--via|--record/);
  for (const f of ['0-c0b1dc2.html', '1-this-tree.html', 'package.json', 'laptop-gate.mjs', 'bench-safari.mjs', 'perf.js']) assert.ok(there.includes(f), `${f} went there`);
  assert.deepEqual(fs.readdirSync(path.join(far, 'Library/Caches')), [], 'and the folder is gone');
  assert.equal(new Set(fs.readFileSync(path.join(dir, 'names'), 'utf8').trim().split('\n')).size, 1);
  standIn(0);
  assert.equal(runVia('laptop-1', ['--keep'], { builds, record, ssh, say }), 0);
  assert.equal(JSON.parse(fs.readFileSync(record, 'utf8')).build, 'from there', 'a kept run comes home');
  standIn(3);
  assert.equal(runVia('laptop-1', [], { builds, record, ssh, say }), 3);
  standIn(0, false); lines.length = 0;
  assert.equal(runVia('laptop-1', [], { builds, record, ssh, say }), 3);
  assert.match(lines.join('\n'), /NOT JUDGED: the laptop does not answer/);
  assert.equal(runVia('laptop-1; rm x', [], { builds, record, ssh, say }), 2, 'a name is a name');
});

test('the last good run is one: every view over his floor, his own among them', { skip: !fs.existsSync(RECORD) && 'no run is kept yet' }, () => {
  const r = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
  assert.deepEqual(r.floor, FLOOR);
  for (const [id, n] of Object.entries(r.views)) assert.deepEqual(fallsOf(n, { noise: r.noise }), [], id);
  for (const c of HIS) assert.ok(r.views[c.id], c.id);
  assert.ok(Object.keys(r.views).length >= 45, `${Object.keys(r.views).length} views`);
  assert.match(r.build, /^[0-9a-f]{7}$/, 'a build that a commit has');
});
