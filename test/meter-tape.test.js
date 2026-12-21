// meter-tape.test.js — the meters' tape (tools/meter-tape.mjs, tools/lib/meter-tape.mjs) held to what it is for: a tape
// that a replay gives back without a difference, where the meters are as they were; that names, at its first call, the
// place where meters that were spoiled part from it; that holds every episode whole, those the logger's own timers make
// too; that sees, replayed as WebKit through two trees, a spoiling of WebKit's own rule that the browser's replay cannot
// see; that is one file, byte for byte, however often it is recorded; a replay that names each changed file the host
// runs, which it never runs itself (the meters' own files among them: what the host runs of them is named, file by
// file); and a --spoil that replays a spoiling against the tapes that run its code, names the code none runs, takes an
// earlier run's verdicts from their lines, and, where a process of its own ends early, gives no spoiling twice and does
// not go on for ever.
//
// Its host here is the page's own (src/page-fidelity.js, createPageFidelity) on stand-ins, driven by a script in Node
// (recordScripted): what a browser adds (golden frames' cells, the GL pipe, the hand's events) is the tool's to record,
// and its own runs say so (the lane's reports). Seven spoilings, of each kind of meter and of the logger: a share of a
// frame's time in src/vsync.js, a grade of the ghosting in src/fidelity.js, a rounding of the episode's numbers in
// src/skip-log-format.js, and in src/skip-log.js a timer's argument, a field from the wrong clock, a field of an episode
// the logger's own timer makes, and a count since the episode before not moved on. Each is set beside a recording of
// the spoiled tree itself: the replay must name the same first call as the two recordings part at.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from '../tools/lib/meter-tape.mjs';
import { keep, back, text } from '../tools/lib/meter-tape-shims/meter-tape-kept.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true }); });

/** A copy of this tree's src/ in a folder of its own (removed when the tests end), with one text changed (or none). */
function copyOf(t, spoil = null) {
  const dir = T.tmpDir('test');
  made.push(dir);
  fs.cpSync(SRC, path.join(dir, 'src'), { recursive: true });
  if (spoil) {
    const file = path.join(dir, 'src', spoil.file), was = fs.readFileSync(file, 'utf8');
    assert.ok(was.includes(spoil.was), `${spoil.file} has "${spoil.was}" (the spoiling's text: mend the test if the file was changed)`);
    fs.writeFileSync(file, was.replace(spoil.was, spoil.is));
  }
  return dir;
}

/** The scripted host recorded in a shimmed copy: the tape, read back from its file. */
async function recorded(t, spoil = null) {
  const dir = copyOf(t, spoil);
  T.installShims(dir);
  const file = path.join(dir, 'scripted.tape.gz');
  T.writeTape(file, await T.recordScripted(dir));
  return { file, tape: T.readTape(file) };
}

let cleanOnce = null;
const clean = (t) => (cleanOnce ||= recorded(t));

test('a value is kept as the tape keeps it and made again: -0, NaN, typed arrays, maps, hidden functions, references', () => {
  const look = { ref: (v) => (v === REF ? 5 : undefined), fn: (v) => (typeof v === 'function' ? 3 : undefined), door: () => undefined };
  const REF = { el: true };
  const card = { gpuMs: 4.5, $: 'dollar' };
  Object.defineProperty(card, '_readSamplesSince', { value: () => [], enumerable: false });
  const v = { a: -0, b: NaN, c: Infinity, d: undefined, e: new Uint8ClampedArray([1, 2, 255]), f: new Float32Array([0.1, -2]), g: new Map([['x', 1]]), h: new Set([2]), r: REF, card, list: [1, 'two', null] };
  const k = keep(v, look);
  assert.equal(JSON.parse(JSON.stringify(k)).card.$h._readSamplesSince.$, 'f', 'a hidden function is kept, as a function of the inside');
  const REF2 = { the: 'ref' }, FN3 = () => [];
  const made = back(JSON.parse(JSON.stringify(k)), { ref: (i) => (i === 5 ? REF2 : null), fn: (i) => (i === 3 ? FN3 : null), door: () => null });
  assert.ok(Object.is(made.a, -0) && Number.isNaN(made.b) && made.c === Infinity && made.d === undefined && 'd' in made);
  assert.deepEqual([...made.e], [1, 2, 255]); assert.ok(made.e instanceof Uint8ClampedArray);
  assert.deepEqual([...made.f], [...new Float32Array([0.1, -2])]);
  assert.deepEqual([...made.g], [['x', 1]]); assert.deepEqual([...made.h], [2]);
  assert.equal(made.r, REF2); assert.equal(made.card.$, 'dollar'); assert.equal(made.card._readSamplesSince, FN3);
  assert.ok(!Object.keys(made.card).includes('_readSamplesSince'), 'and made again hidden');
  assert.equal(text(keep(made, { ref: (x) => (x === REF2 ? 5 : undefined), fn: (x) => (x === FN3 ? 3 : undefined), door: () => undefined })), text(k), 'kept again, the same');
});

test('a copy is shimmed: the doors renamed, their shims beside them, one line before the first of the logger\'s files and the meters\' own', (t) => {
  const dir = copyOf(t);
  const done = T.installShims(dir);
  assert.deepEqual(done.slice().sort(), ['fidelity-gl.js', 'fidelity.js', 'latency.js', 'skip-log.js', 'vsync.js']);
  const src = path.join(dir, 'src'), read = (f) => fs.readFileSync(path.join(src, f), 'utf8');
  for (const f of ['vsync', 'fidelity', 'latency', 'skip-log', 'fidelity-gl']) {
    assert.equal(read(`${f}.real.js`).split('\n').length, fs.readFileSync(path.join(SRC, `${f}.js`), 'utf8').split('\n').length, `${f}.real.js has as many lines as src/${f}.js`);
    assert.match(read(`${f}.js`), new RegExp(`from '\\./${f}\\.real\\.js'`));
  }
  for (const f of ['skip-log.real.js', 'skip-log-capture.js', 'telemetry-transport.js', 'skip-log-format.js']) assert.ok(read(f).startsWith(T.mathLine('./meter-tape-math.js') + T.envLine('./meter-tape-env.js')), `${f} begins with the Math's line and the env's`);
  assert.ok(done.inside.includes('ghost-model.js') && done.inside.includes('vsync.real.js'), 'the meters\' own files are found by their imports');
  for (const f of done.inside) {
    const theirs = fs.readFileSync(path.join(SRC, f.replace('.real.js', '.js')), 'utf8'), ours = read(f);
    assert.ok(ours.endsWith(theirs), `${f}: nothing of it but its first line's beginning is changed`);
    assert.equal(ours.split('\n').length, theirs.split('\n').length, `${f}: no line moves`);
  }
  assert.throws(() => T.installShims(dir), /shimmed once/);
});

test('a scripted host\'s tape holds the four doors\' calls, the logger\'s questions and timers, and its episodes whole', async (t) => {
  const { tape } = await clean(t);
  const n = T.countTape(tape);
  assert.ok(n.top > 3000 && n.byDoor.sync > 1000 && n.byDoor.fid > 1000 && n.byDoor.lat > 100 && n.byDoor.log > 200, `the tape holds the four doors' calls: ${JSON.stringify(n.byDoor)}`);
  assert.ok(tape.top.some(e => e.w === 'fid.sampleGhosting' && e.r.grade === 'mild' && !e.r.counted &&
    e.r.score >= 0.15 && e.r.score < 0.25), 'the unexposed pan reaches the mild grade tested by the spoiled replay');
  const flushes = tape.top.filter((e) => e.w === 'log.flush');
  assert.equal(flushes.length, 2);
  assert.ok(flushes.every((e) => e.r && e.r.episodeId && Number.isFinite(e.r.skips) && e.r.device && Array.isArray(e.r.skipEvents)), 'two episodes, each whole on the tape');
  // (and every episode the logger made, those its own timers flushed too: they cross no door of their own)
  const listed = tape.top.filter((e) => e.w === 'log.list');
  assert.equal(listed.length, 1);
  assert.deepEqual(listed[0].r.map((ep) => ep.reason), ['visit', 'marker', 'burst', 'marker'], 'the visit\'s and the burst one, made by the logger\'s timers, beside the two asked for');
  assert.deepEqual(listed[0].r.filter((ep) => ep.reason === 'marker').map((ep) => ep.episodeId), flushes.map((e) => e.r.episodeId));
  const all = [...T.entriesOf(tape.top)].map(([, e]) => e);
  assert.ok(all.some((e) => e.k === 'in' && e.f !== undefined && /setTimeout/.test(tape.foot.fnNames[e.f])), 'a timer of the logger fired, as an entry of its own');
  assert.ok(all.some((e) => e.k === 'out' && /getView/.test((tape.foot.names[e.i] || {}).as || '')), 'the logger asked the page what it shows');
  assert.equal(tape.foot.open, 0); assert.equal(tape.foot.orphans, 0);
});

test('a scripted host replays with no difference: every answer, question, callback, timer and episode', async (t) => {
  const { tape } = await clean(t);
  const r = await T.replay(tape, SRC);
  assert.equal(r.first, null, `the first difference: ${JSON.stringify(r.first)}`);
  assert.equal(r.done, r.top);
  assert.ok(r.compared > 4000, `${r.compared} answers and arguments compared`);
  assert.ok(r.end.skips > 0 && r.end.pops > 0 && r.end.ghostFrames > 0, `the replayed meters counted skips, pops and ghosts: ${JSON.stringify(r.end)}`);
});

test('two recordings of one build are one tape, byte for byte', async (t) => {
  const one = await clean(t), two = await recorded(t);
  assert.ok(fs.readFileSync(one.file).equals(fs.readFileSync(two.file)), 'the two files are one');
  assert.equal(T.compareTapes(one.tape, two.tape), null, 'and entry for entry');
});

test('a spoiling of the WebKit rule is not seen by the browser\'s replay, and is by a replay as WebKit through both trees', async (t) => {
  const { tape } = await clean(t);
  const spoil = { file: 'rhythm.js', was: 'const FOLLOW = 0.02;', is: 'const FOLLOW = 0.03;' };
  const src = path.join(copyOf(t, spoil), 'src');
  const strict = await T.replay(tape, src);
  assert.equal(strict.first, null, 'the stepped clock gives every beat on its refresh, as Chrome does: FOLLOW is not reached by its rule');
  const a = await T.replay(tape, SRC, { webkit: true }), again = await T.replay(tape, SRC, { webkit: true }), b = await T.replay(tape, src, { webkit: true });
  assert.ok(a.first === null && b.first === null && a.otherAnswers > 0, `as WebKit, answers that are not the browser's: ${a.otherAnswers}`);
  assert.equal(T.compareLogs(a.log, again.log), null, 'one tree twice as WebKit: one log');
  const d = T.compareLogs(a.log, b.log);
  assert.ok(d, 'the tree and the spoiled rule as WebKit: two logs');
  assert.match(d.was, /^≠ sync\./, `the first line that parts is an answer of the sync monitor: ${d.was}`);
});

// (each is first told where the tape holds its trace: `told`, what the replay's first difference says. The first three
// at an answer of the inside; the fourth at an ARGUMENT the inside hands the page, so that a replay which stops
// comparing those is seen, the review of Mon 14 Dec 2026, T1; the fifth at an episode's field taken from the page's
// clock where it was the wall clock's, which only a tape whose wall clock is in whole milliseconds holds, S6a)
const SPOILINGS = [
  { name: 'a late handover\'s share of a frame (src/vsync.js, LATE_SHARE 0.32 into 0.6)', file: 'vsync.js', was: 'const LATE_SHARE = 0.32;', is: 'const LATE_SHARE = 0.6;', told: /^the answer of sync\.\w+\(…\), at \w/ },
  { name: 'the ghosting\'s mild grade (src/meter-words.js, 0.15 into 0.25)', file: 'meter-words.js', was: "score >= 0.15 ? 'mild' : 'none'", is: "score >= 0.25 ? 'mild' : 'none'", told: /^the answer of fid\.sampleGhosting\(…\), at grade$/ },
  { name: 'the episode\'s rounding to a tenth (src/skip-log-format.js, round1 to hundredths)', file: 'skip-log-format.js', was: 'export const round1 = (v) => (Number.isFinite(v) ? +v.toFixed(1) : 0);', is: 'export const round1 = (v) => (Number.isFinite(v) ? +v.toFixed(2) : 0);', told: /^the answer of log\.flush\(…\), at \w/ },
  { name: 'the logger\'s idle timer, 4000 ms into 4001 (src/skip-log.js): told at the argument it hands setTimeout', file: 'skip-log.js', was: "(host === 'spacesheep' ? 3500 : 4000)", is: "(host === 'spacesheep' ? 3500 : 4001)", told: /^the arguments of setTimeout\(…\) asked, at \[1\]$/ },
  { name: 'an episode\'s duration from the page\'s clock, not the wall clock (src/skip-log.js, durationMs)', file: 'skip-log.js', was: 'const durationMsNow = Math.max(0, Math.round(tNow - episodeStartMs));', is: 'const durationMsNow = Math.max(0, Math.round(perfNow() - episodeStartPerfMs));', told: /^the answer of log\.flush\(…\), at durationMs$/ },
  // (the sixth and seventh, the second look's must 2: an episode the logger's own timer flushes crosses no door but the
  // stored list, which keeps a few of its fields, so it is on the tape only through list(); and a count "since the
  // episode before" not moved on at a flush is seen only where the episode before had some)
  { name: 'the visit episode\'s face, a field the stored list leaves out (src/skip-log.js, markFace): told by list()', file: 'skip-log.js', was: '      markFace,\n', is: "      markFace: reason === 'visit' ? `${markFace}~` : markFace,\n", told: /^the answer of log\.list\(…\), at \[0\]\.markFace$/ },
  { name: 'the skips since the episode before, not moved on at a flush (src/skip-log.js, lastReportedSkips)', file: 'skip-log.js', was: '    lastReportedSkips = totalSkips;\n', is: '    lastReportedSkips = Math.min(lastReportedSkips, totalSkips);\n', told: /^the answer of log\.(flush|list)\(…\), at (\[\d\]\.)?(skips|cursorRange\.sync\.fromSkips)$/ },
];

for (const spoil of SPOILINGS) {
  test(`a spoiled replay is named at its first call: ${spoil.name}`, async (t) => {
    const { tape } = await clean(t);
    const r = await T.replay(tape, path.join(copyOf(t, spoil), 'src'));
    assert.ok(r.first, 'the replay through the spoiled meters finds a difference');
    // (where the spoiled tree itself, recorded, first parts from the tape: the call the replay must name)
    const spoiled = await recorded(t, spoil);
    const d = T.compareTapes(tape, spoiled.tape, { heads: false });
    assert.ok(d && Array.isArray(d.at), `the spoiled tree's own recording parts from the tape: ${JSON.stringify(d)}`);
    assert.equal(r.first.at[0], d.at[0], `the replay names the entry of the top at which the recordings part (${d.entry}: ${d.what}); it named ${r.first.entry}: ${r.first.what}`);
    assert.equal(r.first.path[0], T.describe(tape.top[d.at[0]], tape.foot));
    // (and says what parts, down to the key: a value cut at its head would show two texts still alike)
    assert.match(r.first.what, spoil.told, `the replay's first difference: ${r.first.what} (the tape ${r.first.was}, the replay ${r.first.is})`);
    assert.notEqual(r.first.was, r.first.is);
  });
}

test('the wall clock is the recording\'s: whole milliseconds where the head says so, and a replay that keeps another parts', async (t) => {
  const { tape } = await clean(t);
  assert.equal(tape.head.wall, 'ms');
  assert.ok(tape.head.machine && tape.head.machine.os && tape.head.machine.cpu, 'the head names the machine');
  const flush = tape.top.find((e) => e.w === 'log.flush');
  assert.ok(Number.isInteger(flush.r.ts) && Number.isInteger(flush.r.episodeStartTs), `an episode's times are whole milliseconds: ${flush.r.ts}`);
  const { wall, ...head } = tape.head;
  const r = await T.replay({ ...tape, head }, SRC);
  assert.ok(r.first, 'the same tape replayed with the page\'s clock as its wall clock parts from it');
  assert.equal(T.wallOf({ day: 1000 })(0.75), 1000.75, 'a tape of the first tool: the page\'s clock');
  assert.equal(T.wallOf({ day: 1000, wall: 'ms' })(0.75), 1000, 'a tape that says so: whole milliseconds');
});

test('what the host runs of the meters\' own files is named, file by file, and --replay holds only the rest', () => {
  // (--replay runs what the doors' makers make; the host imports more of the same files, and a change there lived 195 of
  // 195 tapes: the second look of Mon 14 Dec 2026, N9a and N9b)
  const { inside, reach } = T.hostReach(SRC);
  const by = (file, name) => [...((reach.get(file) || new Map()).get(name) || [])];
  assert.ok(inside.has('vsync.js') && inside.has('rhythm.js') && inside.has('fidelity-math.js') && inside.has('skip-log-capture.js'), 'the meters\' own files');
  assert.ok(by('vsync.js', 'createFrameEndClock').includes('loop.js'), 'the frame-end clock (vsync.js), the host\'s: loop.js');
  assert.ok(by('vsync.js', 'defaultSlowScreens').some((w) => /the tape's door/.test(w)), 'what the tape\'s door reads before the monitor is made');
  for (const d of T.DOORS.filter((x) => !x.outside)) assert.equal(by(d.file, d.factory).length, 0, `${d.factory}: a door's maker is the tape's, not the host's`);
  assert.ok(by('fidelity-math.js', 'computeCameraFidelityMotion').includes('page-fidelity.js'), 'the camera\'s motion: taken from fidelity.js, made in fidelity-math.js');
  assert.ok(by('fidelity-math.js', 'STATS_FS').includes('fidelity-gl.js'), 'the GL pipe\'s shaders: the outside is the host\'s');
  assert.ok(by('rhythm.js', 'createRhythm').includes('through vendor/motion/motion-60hz.js'), 'the rhythm, run by the pacer: a file of the meters\' own the host runs');
  assert.ok(by('rhythm.js', 'begunLate').includes('canvas-probe.js'));
  assert.ok(by('latency.js', 'fmtFps').includes('page-meter.js') && by('skip-log-format.js', 'readParam').includes('page-meter.js'));
  assert.deepEqual([...reach.get('skip-log.js').keys()], ['DEFAULT_TELEMETRY_ENDPOINT'], 'of skip-log.js the host takes only a name it passes on');
  assert.ok(!reach.has('skip-log-capture.js'), 'so what skip-log.js imports is not the host\'s through it');
  const { held, host } = T.heldByReplay(['src/vsync.js', 'src/fidelity-math.js', 'src/rhythm.js', 'src/skip-log-capture.js', 'src/page-fidelity.js', 'data/prints.json'], [T.hostReach(SRC)]);
  assert.deepEqual(held, ['src/skip-log-capture.js']);
  assert.deepEqual(host.map(([f]) => f), ['src/vsync.js', 'src/fidelity-math.js', 'src/rhythm.js', 'src/page-fidelity.js', 'data/prints.json']);
  assert.match(host[0][1], /^the meters' own, and the host's too: .*createFrameEndClock \(loop\.js\)/);
  assert.equal(host[3][1], 'the host\'s own');
  assert.deepEqual(T.importsOf("import a, { b as c, d } from './x.js';\nexport { e as f } from './y.js';\nexport * from './z.js';\nimport './w.js';\nconst m = import('./v.js');"),
    [{ spec: './x.js', names: ['b', 'd', 'default'] }, { spec: './w.js', names: [''] }, { spec: './v.js', names: ['*'] }, { spec: './z.js', names: ['*'], re: [['*', '*']] }, { spec: './y.js', names: ['e'], re: [['e', 'f']] }]);
});

test('the replay names, through a git tree, a changed file of the meters\' own that the host runs, and passes one it holds', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const { tape } = await clean(t);
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
  delete env.NODE_TEST_CONTEXT;
  const tree = copyOf(t), git = (...a) => spawnSync('git', ['-C', tree, '-c', 'user.name=meter-tape', '-c', 'user.email=meter-tape@localhost', '-c', 'commit.gpgsign=false', ...a], { env, encoding: 'utf8' });
  assert.equal(git('init', '-q').status, 0);
  assert.equal(git('add', 'src').status, 0);
  assert.equal(git('commit', '-q', '-m', 'base').status, 0);
  const base = git('rev-parse', 'HEAD').stdout.trim();
  const tapes = T.tmpDir('test-note');
  made.push(tapes);
  T.writeTape(path.join(tapes, 'scripted.tape.gz'), { head: tape.head, lines: tape.lines, foot: tape.foot });
  fs.writeFileSync(path.join(tapes, '_tapes.json'), JSON.stringify({ commit: base }));
  const replay = () => spawnSync(process.execPath, [path.join(ROOT, 'tools', 'meter-tape.mjs'), '--replay', tapes, '--src', tree], { env, encoding: 'utf8', timeout: 120000 });
  // (N9b of the second look: the frame-end clock, which loop.js runs, reads a frame's end 1 ms late: no tape of the
  // meters sees it, the scripted one neither)
  const file = path.join(tree, 'src', 'vsync.js'), was = fs.readFileSync(file, 'utf8');
  assert.ok(was.includes('const t = performance.now(), s = cur;'), 'createFrameEndClock reads the clock so (mend the test if vsync.js was changed)');
  fs.writeFileSync(file, was.replace('const t = performance.now(), s = cur;', 'const t = performance.now() + 1, s = cur;'));
  const r = replay();
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /1 of 1 the same/);
  const note = r.stdout.split('\n').filter((l) => /^NOTE: 1 file that differs from [0-9a-f]{7}/.test(l));
  assert.equal(note.length, 2, `the NOTE at the replay's top and foot:\n${r.stdout}`);
  assert.match(r.stdout, /\n {4}src\/vsync\.js \(the meters' own, and the host's too: .*createFrameEndClock \(loop\.js\)/);
  // (a file the host runs nothing of: the replay holds it, and says so without a NOTE)
  fs.writeFileSync(file, was);
  const capture = path.join(tree, 'src', 'skip-log-capture.js');
  fs.appendFileSync(capture, '\n// (a line more)\n');
  const r2 = replay();
  assert.equal(r2.status, 0, `${r2.stdout}\n${r2.stderr}`);
  assert.ok(!/NOTE/.test(r2.stdout), r2.stdout);
  assert.match(r2.stdout, /note: 1 file of the meters' own that the host does not run differs from [0-9a-f]{7}: src\/skip-log-capture\.js; this replay holds it/);
  // (and a tree that is no git tree of its own: the replay cannot tell, and says so rather than nothing)
  const loose = copyOf(t);
  const r3 = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'meter-tape.mjs'), '--replay', tapes, '--src', loose], { env, encoding: 'utf8', timeout: 120000 });
  assert.equal(r3.status, 0, `${r3.stdout}\n${r3.stderr}`);
  assert.match(r3.stdout, /note: whether this tree differs from the tapes' commit in a file the host runs cannot be told here \(.* is not a git tree of its own\)/);
});

/** A tape like `tape` with its foot (or head, or one entry) changed by `edit`, as a new object. */
const edited = (tape, edit) => { const c = JSON.parse(JSON.stringify({ head: tape.head, foot: tape.foot, top: tape.top })); edit(c); return c; };

test('--compare: a difference of the foot\'s Math books alone is a note, and any other is named by its key down to the value', async (t) => {
  const { tape } = await clean(t);
  // (the inside asked Math of other arguments as its modules were made, and every answer is the same: 791c7f8 against
  // 5aa81b8 on the mini, Mon 14 Dec 2026, mathAsked in 39 of 39 cells)
  const books = edited(tape, (c) => {
    c.foot.mathAsked = { ...c.foot.mathAsked, sin: (c.foot.mathAsked.sin || 0) + 15, cos: (c.foot.mathAsked.cos || 0) + 15 };
    c.foot.math = { ...c.foot.math, sin: [...(c.foot.math.sin || []), ['0.5', 1]] };
    c.foot.mathEngine = 'node 26.6.0, V8 14.6.202.34-node.26';
  });
  const notes = [];
  assert.equal(T.compareTapes(tape, books, { notes }), null, 'no difference of the cell');
  assert.deepEqual(notes.map((n) => n.key).sort(), ['math', 'mathAsked', 'mathEngine']);
  assert.match(notes.find((n) => n.key === 'mathAsked').what, /sin \d+ against \d+/);
  // (a difference of the foot that is not the books: named by its key and the place where the two part)
  const ref = Object.keys(tape.foot.names)[3];
  const names = edited(tape, (c) => { c.foot.names[ref].as = `${c.foot.names[ref].as}.other`; });
  const d = T.compareTapes(tape, names);
  assert.ok(d && d.at === 'foot', JSON.stringify(d));
  assert.equal(d.what, `the foot's names, at ${ref}.as`);
  assert.ok(d.is.endsWith('.other"') && !d.was.endsWith('.other"'), `${d.was} | ${d.is}`);
  // (an entry's answer that parts deep inside: its key, and the two values there)
  const at = tape.top.findIndex((e) => e.w === 'log.flush');
  const deep = edited(tape, (c) => { c.top[at].r.skips += 1; });
  const e = T.compareTapes(tape, deep);
  assert.deepEqual([e.at, e.what, e.was, e.is], [[at], 'the answer, at skips', String(tape.top[at].r.skips), String(tape.top[at].r.skips + 1)]);
  // (a long text that parts far in is shown where it parts, not cut at its head)
  const a = { k: 'out', i: 1, a: [`${'x'.repeat(400)}A`] }, b = { k: 'out', i: 1, a: [`${'x'.repeat(400)}B`] };
  const f = T.compareTapes({ head: {}, top: [a], foot: {} }, { head: {}, top: [b], foot: {} });
  assert.equal(f.what, 'the arguments, at [0]');
  assert.ok(/A"$/.test(f.was) && /B"$/.test(f.is) && f.was.includes('from letter'), `${f.was} | ${f.is}`);
});

test('--compare refuses two machines or two browsers (exit 2), and sets one machine\'s recordings beside each other', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const { tape } = await clean(t);
  const h = tape.head;
  assert.equal(T.apartMachines(h, h), null);
  assert.match(T.apartMachines(h, { ...h, browser: 'Chrome 158.0.8127.108' }), /two browsers/);
  assert.match(T.apartMachines(h, { ...h, machine: { ...h.machine, gpu: 'another card' } }), /two machines \(gpu: /);
  const { machine, ...old } = h;
  assert.match(T.apartMachines(old, h), /^A does not say which machine/);
  assert.equal(T.apartMachines(old, old), null, 'two tapes of the first tool: their browsers alone say');
  const dirs = {};
  const put = (name, tp) => { const dir = dirs[name] = T.tmpDir(`test-${name}`); made.push(dir); T.writeTape(path.join(dir, 'scripted.tape.gz'), { head: tp.head, lines: tp.top.map((x) => JSON.stringify(x)), foot: tp.foot }); };
  put('base', tape);
  put('books', edited(tape, (c) => { c.foot.mathAsked = { ...c.foot.mathAsked, sin: (c.foot.mathAsked.sin || 0) + 15 }; }));
  put('other', edited(tape, (c) => { c.head.machine = { ...c.head.machine, gpu: 'another card' }; }));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const cmp = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'tools', 'meter-tape.mjs'), '--compare', ...args], { env, encoding: 'utf8', timeout: 60000 });
  const same = cmp(dirs.base, dirs.books);
  assert.equal(same.status, 0, `${same.stdout}\n${same.stderr}`);
  assert.match(same.stdout, /same scripted {2}entry for entry; note, the tool's books of the browser's Math alone differ .*mathAsked/);
  assert.match(same.stdout, /The same\. \(1 cell with a note/);
  const no = cmp(dirs.base, dirs.other);
  assert.equal(no.status, 2, `${no.stdout}\n${no.stderr}`);
  assert.match(no.stderr, /refuses: scripted: they were recorded on two machines/);
  const any = cmp(dirs.base, dirs.other, '--any-machine');
  assert.equal(any.status, 1, `${any.stdout}\n${any.stderr}`);
  assert.match(any.stdout, /DIFF scripted {2}in the head: the head's machine, at gpu/);
});

test('--spoil: each spoiling replayed against the tapes that run its code, and those no tape runs named so', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const { tape } = await clean(t);
  const dir = T.tmpDir('test-spoil');
  made.push(dir);
  T.writeTape(path.join(dir, 'scripted.tape.gz'), { head: tape.head, lines: tape.lines, foot: tape.foot });
  const out = path.join(dir, 'verdicts.json'), env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'meter-tape.mjs'), '--spoil', dir, '--src', ROOT, '--files', 'skip-log-format.js',
    '--only', 'classifyHost: === -> !== #1', '--only', "classifyHost: 'github-pages' -> 'github-pages~' #1", '--only', 'round1: 1 -> 2 #1', '--jobs', '1', '--out', out], { env, encoding: 'utf8', timeout: 600000 });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const v = JSON.parse(fs.readFileSync(out, 'utf8')).verdicts, by = Object.fromEntries(v.map((x) => [x.id, x]));
  assert.equal(v.length, 3);
  assert.equal(by['round1: 1 -> 2 #1'].result, 'caught', 'the episode\'s tenths as hundredths: the tape tells it');
  assert.equal(by['round1: 1 -> 2 #1'].entry, 'log.flush(…)', 'at the first episode');
  assert.equal(by["classifyHost: 'github-pages' -> 'github-pages~' #1"].result, 'never run', 'the host is no GitHub page in Node: no tape runs that line');
  assert.ok(['caught', 'lived'].includes(by['classifyHost: === -> !== #1'].result) && by['classifyHost: === -> !== #1'].runs === 1, 'the host\'s test is run, by the one tape');
  assert.match(r.stdout, /3 spoilings, \d+ caught/);
  const lines = fs.readFileSync(`${out}.lines`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => `${l.file} ${l.id} ${l.result}`).sort(), v.filter((x) => x.result !== 'never run').map((x) => `${x.file} ${x.id} ${x.result}`).sort(), 'each verdict given is on the lines, with its file and id');
  // (an earlier run's lines: what they give is taken, and nothing is replayed again)
  const out2 = path.join(dir, 'again.json');
  const r2 = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'meter-tape.mjs'), '--spoil', dir, '--src', ROOT, '--files', 'skip-log-format.js',
    '--only', 'classifyHost: === -> !== #1', '--only', "classifyHost: 'github-pages' -> 'github-pages~' #1", '--only', 'round1: 1 -> 2 #1', '--jobs', '1', '--out', out2, '--resume', `${out}.lines`], { env, encoding: 'utf8', timeout: 600000 });
  assert.equal(r2.status, 0, `${r2.stdout}\n${r2.stderr}`);
  assert.match(r2.stdout, /2 given in .*; 0 to replay/);
  assert.deepEqual(JSON.parse(fs.readFileSync(out2, 'utf8')).verdicts, v, 'the same verdicts');
  assert.equal(fs.existsSync(`${out2}.lines`), false, 'no replay, no new line');
});

/** --spoil by its command, against the scripted tape, the meters of the tree at `root`: { r: the process, out }. */
async function spoilRun(t, root, only, ms) {
  const { spawnSync } = await import('node:child_process');
  const { tape } = await clean(t);
  const dir = T.tmpDir('test-spoil');
  made.push(dir);
  T.writeTape(path.join(dir, 'scripted.tape.gz'), { head: tape.head, lines: tape.lines, foot: tape.foot });
  const out = path.join(dir, 'verdicts.json'), env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'meter-tape.mjs'), '--spoil', dir, '--src', root, '--files', 'skip-log-format.js',
    ...only.flatMap((w) => ['--only', w]), '--jobs', '1', '--out', out], { env, encoding: 'utf8', timeout: ms });
  return { r, out };
}

const TWO = ['round1: 1 -> 2 #1', 'classifyHost: === -> !== #1'];

test('--spoil: a process that ends in a replay gives that spoiling its verdict, crashed, and the rest go on', async (t) => {
  // (meters that end the process replaying them, when it is one of --spoil's: the clean replays, in the command's own, run)
  const root = copyOf(t);
  fs.appendFileSync(path.join(root, 'src', 'vsync.js'), "\nif (globalThis.process && process.argv.includes('--spoil-worker')) { process.stderr.write(`given ${process.execArgv.join(' ')}\\n`); process.exit(7); }\n");
  const { r, out } = await spoilRun(t, root, TWO, 150000);
  assert.equal(r.status, 0, `${r.error || ''}\n${r.stdout}\n${r.stderr}`);
  const v = JSON.parse(fs.readFileSync(out, 'utf8')).verdicts;
  assert.deepEqual(v.map((x) => x.result), ['crashed', 'crashed'], 'each spoiling its verdict once, and not given again to a process that ends the same way');
  assert.match(v[0].what, /exit 7\): given --max-old-space-size=\d+/, 'with the process\'s last word: it was given a limit of its heap (a spoiling that runs away with memory ends it there, not the run)');
  assert.equal(fs.readFileSync(`${out}.lines`, 'utf8').trim().split('\n').length, 2, 'each verdict on the lines as it came');
  assert.match(r.stdout, /2 crashed \(told, as the caught are\)/);
});

test('--spoil: processes that end before their first replay, three running, stop the run (the machine, not a spoiling)', async (t) => {
  if (process.getuid && process.getuid() === 0) { t.skip('root reads a file of mode 000'); return; }
  const root = copyOf(t), locked = path.join(root, 'src', 'zz-locked.txt');   // (a tree no process of --spoil's can copy)
  fs.writeFileSync(locked, 'x');
  fs.chmodSync(locked, 0o000);
  const { r } = await spoilRun(t, root, TWO, 150000);
  assert.equal(r.status, 2, `${r.error || ''}\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stderr, /--spoil stopped: three processes running ended before their first replay/);
});
