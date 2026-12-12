// tools/main-check.mjs: main checked whole in a clone of its own, and each new failure named with the commit that
// brought it. The command runs here on a small repository made for the test, with the real ratchet and a stand-in for
// the browser checks that reads its answers from the built page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { firstBad, judgeRun, resultText, byWords } from '../tools/lib/main-check.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('firstBad halves: the first commit at which it fails, in about log2 questions', async () => {
  for (let n = 1; n <= 40; n++) {
    for (let first = 0; first < n; first++) {
      let asked = 0;
      const commits = Array.from({ length: n }, (_, i) => i);
      const r = await firstBad(commits, async (i) => { asked += 1; return i >= first; });
      assert.deepEqual(r.by, [first]);
      assert.equal(r.asked, asked);
      assert.ok(asked <= Math.ceil(Math.log2(n)) + 1, `${asked} questions for ${n} commits`);
    }
  }
});

test('firstBad steps over commits that cannot be judged, and names those it cannot tell apart', async () => {
  const commits = [0, 1, 2, 3, 4, 5, 6, 7];
  const dark = (set, first) => async (i) => (set.has(i) ? null : i >= first);
  assert.deepEqual((await firstBad(commits, dark(new Set([3]), 5))).by, [5]);
  assert.deepEqual((await firstBad(commits, dark(new Set([3, 4]), 5))).by, [3, 4, 5], 'good at 2, bad at 5, nothing between can be judged');
  assert.deepEqual((await firstBad(commits, dark(new Set([0, 1, 2, 3, 4, 5, 6, 7]), 5))).by, commits);
  assert.deepEqual((await firstBad([9], async () => true)).by, [9]);
});

test('judgeRun: what is named is known, what passes alone is by turns, the rest is new; a run cut short is not judged', () => {
  const baseline = { failing: [{ section: 'A', what: 'named' }, { section: 'B', what: 'mended' }] };
  const whole = ['# A', 'FAIL named  (3)', 'FAIL fresh  (4 px)', 'FAIL by turns', '# B', 'ok   mended', 'ok   no error was logged', '3 of 6 checks passed (1.0s, 4 workers)'];
  const text = [...whole, '', '2 new failures in 1 section: run once more, alone', '# A', 'FAIL named', 'FAIL fresh', 'ok   by turns', 'ok   no error was logged', '2 of 4 checks passed (1.0s, 1 workers)',
    'failed once and passed alone (1): not counted; a check that fails by turns is a fault of the check', '  - [A] by turns', '', 'ratchet: 5 checks in 2 sections; 3 fail, 1 of them NEW', 'NEW failures (1): a change may not add one. Mend it, or the change does not ship.', '  - [A] fresh  (4 px)'].join('\n');
  const j = judgeRun(text, baseline);
  assert.equal(j.finished, true);
  assert.deepEqual([j.failed, j.known, j.fresh.map((c) => c.what), j.byTurns.map((c) => c.what), j.mended.map((e) => e.what)], [3, 1, ['fresh'], ['by turns'], ['mended']]);
  assert.equal(judgeRun(whole.slice(0, 5).join('\n'), baseline).finished, false);
});

test('the words: one commit, several that cannot be told apart, or why none is named', () => {
  const c = (short) => ({ sha: short.repeat(6), short, author: 'A', at: '2026-12-12T13:00:00-08:00', subject: `subject of ${short}` });
  assert.match(byWords({ by: [c('abc1234')] }), /^brought by `abc1234` subject of abc1234 \(A, 2026-12-12 13:00\)$/);
  assert.match(byWords({ by: [c('abc1234'), c('def5678')] }), /one of 2 commits that could not be judged apart: `abc1234`, `def5678`/);
  assert.equal(byWords({ by: [], why: 'no earlier result' }), 'no earlier result');
  const text = resultText({ commit: c('abc1234'), at: 'now', on: 'here', parts: [{ name: 'the units', words: '2 tests, 0 fail' }], fresh: [], mended: [], judged: true });
  assert.match(text, /^# Main at abc1234: nothing new fails\n/);
});

// ---------------------------------------------------------------------------------------------------- the command
const CHECK = `// the stand-in for tools/check.mjs: its sections and their checks are the built page's own text
import fs from 'node:fs';
const page = JSON.parse(fs.readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8'));
const a = process.argv.slice(2), filters = a.filter((_, i) => a[i - 1] === '--filter');
const names = Object.keys(page.sections).filter((n) => !filters.length || filters.some((f) => n.includes(f)));
if (a.includes('--list')) { console.log(Object.keys(page.sections).join('\\n')); process.exit(0); }
if (!names.length) { console.error('no section'); process.exit(2); }
let all = 1, bad = 0;
for (const n of names) { console.log('# ' + n); for (const [w, good] of Object.entries(page.sections[n])) { all++; bad += good ? 0 : 1; console.log((good ? 'ok   ' : 'FAIL ') + w + '  (measured)'); } }
console.log('ok   no error was logged');
console.log((all - bad) + ' of ' + all + ' checks passed (0.1s, 1 workers)');
process.exit(bad ? 1 : 0);
`;
const BUILD = `import fs from 'node:fs';
const a = process.argv.slice(2), page = JSON.parse(fs.readFileSync('src/page.json', 'utf8'));
if (page.broken) { console.error('does not build'); process.exit(1); }
fs.mkdirSync('docs', { recursive: true }); fs.writeFileSync(a[a.indexOf('--out') + 1], JSON.stringify(page));
`;
const UNIT = `import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
test('the unit that can break', () => assert.equal(JSON.parse(fs.readFileSync('src/page.json', 'utf8')).unit, true));
test('the unit that holds', () => {});
`;

test('a whole run on a small repository: each new failure is named with its commit; the caller\'s tree is left alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'main-check-'));
  try {
    const repo = path.join(dir, 'repo'), out = path.join(dir, 'out');
    const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
    const git = (...a) => { const r = spawnSync('git', ['-C', repo, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), s); };
    const commit = (subject, page) => { put('src/page.json', `${JSON.stringify(page, null, 1)}\n`); git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', subject); return git('rev-parse', 'HEAD'); };
    fs.mkdirSync(repo);
    git('init', '-q', '-b', 'main');
    put('package.json', '{"type":"module"}\n');
    put('tools/check.mjs', CHECK);
    put('tools/build.mjs', BUILD);
    for (const f of ['tools/ratchet.mjs', 'tools/lib/ratchet.mjs']) put(f, fs.readFileSync(path.join(root, f), 'utf8'));
    put('test/a.test.js', UNIT);
    put('test/check-baseline.json', JSON.stringify({ about: '', recorded: {}, failing: [{ section: 'the first', what: 'named as failing', since: '2026-12-11' }] }));
    const run = (...a) => spawnSync(process.execPath, [path.join(root, 'tools', 'main-check.mjs'), '--repo', repo, '--out', out, '--jobs', '1', ...a], { encoding: 'utf8', env });

    const good = { unit: true, sections: { 'the first': { 'named as failing': false, holds: true }, 'the second': { stands: true } } };
    commit('the start', good);
    const first = run();
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.match(first.stdout, /# Main at \w+: nothing new fails/);
    assert.match(first.stdout, /the units:\*\* 2 tests, 0 fail/);
    assert.match(first.stdout, /the browser checks:\*\* 4 checks in 2 sections, 1 fail: 1 named in test\/check-baseline\.json, 0 new/);
    const again = run('--if-moved');
    assert.equal(again.status, 0);
    assert.match(again.stdout, /main has not moved since/);

    commit('a commit that breaks nothing', good);
    const one = { ...good, sections: { ...good.sections, 'the first': { 'named as failing': false, holds: false } } };
    const broke = commit('a commit that breaks a check', one);
    commit('a commit that does not build', { ...one, broken: true });
    const two = { ...one, unit: false };
    const unit = commit('a commit that breaks a unit', two);
    const added = commit('a commit that adds a check that fails', { ...two, sections: { ...two.sections, 'the third': { 'asks for what is not there': false } } });
    const r = run('--if-moved');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const j = JSON.parse(fs.readFileSync(path.join(out, 'latest.json'), 'utf8'));
    assert.equal(j.commit.sha, added);
    assert.deepEqual(j.fresh.map((f) => [f.part, f.section, f.what, f.by.map((c) => c.sha)]), [
      ['units', 'test/a.test.js', 'the unit that can break', [unit]],
      ['browser', 'the first', 'holds', [broke]],
      ['browser', 'the third', 'asks for what is not there', [added]],
    ]);
    const text = fs.readFileSync(path.join(out, 'latest.md'), 'utf8');
    assert.match(text, /3 new failures/);
    assert.match(text, /brought by `\w+` a commit that breaks a check \(T, /);

    // the next run remembers who brought what still fails, and looks no further
    const next = commit('a commit after it', { ...two, sections: { ...two.sections, 'the third': { 'asks for what is not there': false } } });
    const later = run();
    assert.equal(later.status, 1);
    assert.doesNotMatch(later.stdout, /looking at/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'latest.json'), 'utf8')).fresh.map((f) => f.by.map((c) => c.sha)), [[unit], [broke], [added]]);

    // a part of the run judges its sections alone, and is not the last whole result
    const part = run('--filter', 'the second');
    assert.equal(part.status, 0, part.stdout + part.stderr);
    assert.match(part.stdout, /1 sections?, 0 fail/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'latest.json'), 'utf8')).commit.sha, next);

    assert.equal(git('status', '--porcelain'), '', 'the tree it was called for is as it was');
    assert.equal(fs.existsSync(path.join(repo, 'docs')), false);
    assert.equal(git('worktree', 'list').split('\n').length, 1);
    assert.equal(fs.existsSync(path.join(out, 'lock')), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('--ref: a commit of the caller\'s that is on no server yet is judged, and main\'s last whole result stays main\'s', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'main-check-'));
  try {
    const repo = path.join(dir, 'repo'), out = path.join(dir, 'out'), server = path.join(dir, 'server.git');
    const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
    const git = (...a) => { const r = spawnSync('git', ['-C', repo, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), s); };
    const commit = (subject, page) => { put('src/page.json', `${JSON.stringify(page, null, 1)}\n`); git('add', '-A'); git('commit', '-q', '-m', subject); return git('rev-parse', 'HEAD'); };
    fs.mkdirSync(repo);
    git('init', '-q', '-b', 'main');
    put('package.json', '{"type":"module"}\n'); put('tools/check.mjs', CHECK); put('tools/build.mjs', BUILD); put('test/a.test.js', UNIT);
    for (const f of ['tools/ratchet.mjs', 'tools/lib/ratchet.mjs']) put(f, fs.readFileSync(path.join(root, f), 'utf8'));
    put('test/check-baseline.json', JSON.stringify({ about: '', recorded: {}, failing: [] }));
    const good = { unit: true, sections: { 'the first': { holds: true } } };
    const main = commit('main', good);
    assert.equal(spawnSync('git', ['init', '-q', '--bare', server], { env }).status, 0);
    git('remote', 'add', 'origin', server); git('push', '-q', 'origin', 'main');
    const run = (...a) => spawnSync(process.execPath, [path.join(root, 'tools', 'main-check.mjs'), '--repo', repo, '--out', out, '--jobs', '1', ...a], { encoding: 'utf8', env });
    const latest = () => JSON.parse(fs.readFileSync(path.join(out, 'latest.json'), 'utf8')).commit.sha;
    assert.equal(run().status, 0);
    assert.equal(latest(), main);

    git('checkout', '-q', '-b', 'mine');
    const mine = commit('mine, not pushed', { unit: true, sections: { 'the first': { holds: false } } });
    for (const ref of ['mine', 'HEAD', mine.slice(0, 8)]) {
      const r = run('--ref', ref);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, /main at \w+: mine, not pushed/);
      assert.match(r.stdout, /brought by `\w+` mine, not pushed/);
    }
    assert.equal(latest(), main, 'what was judged before the push is not main\'s');
    assert.equal(run('--ref', 'origin/main').status, 0, 'a name under origin/ is the server\'s');
    const none = run('--ref', 'nothing-of-the-kind');
    assert.equal(none.status, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
