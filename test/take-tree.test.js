// take-tree.test.js — the tapes take a commit's tree without a pipe (the board's lane tools-tar-pipe, Mon 14 Dec 2026).
//
// tools/plan-tape.mjs (checkoutBase, under --base and --head) and tools/lib/page-tape.mjs (takeTree, under --against
// and --head) take a commit's src/ and package.json out of git with `git archive` into a scratch folder of their own.
// They handed the archive's bytes to `tar -x` on its stdin (execFileSync's `input`), and under load that failed now and
// then with "spawnSync tar EPIPE": test/page-tape.test.js's 'older commits' in the ninth landing's unit suite on the mini
// (a load of 40) and in a builder's on the M5, while 120 tries at a load of 40 did not fail. The likely cause: bsdtar
// stops reading at the archive's end marker, and a part of the zeros git archive pads its last record with, written
// after it stopped, meets a closed pipe. Now each writes the archive to a file in its scratch folder and runs
// `tar -x -f`, as tools/pane-tape.mjs does.
//
// Here the race is made certain. A stand-in `tar`, put first on PATH, reads one block of its stdin and exits 0, so a
// tool that hands it the archive through a pipe meets a closed one every time (the first test sees that on the old form
// itself); given the archive as a file, it is the system's own tar. It reads the archive's name as bsdtar does (-f X,
// -xf X, -xfX, --file X, --file=X, and the old style, xf X), and takes `-` for what it is, stdin: so a tool that keeps
// the pipe by naming stdin as the archive meets it closed too (the review of tools-tar-pipe, its should). Through it
// each tool must take the commit's tree whole and leave nothing behind, and a tar that fails must leave nothing behind
// either. Each call of the stand-in is written down, so that a tool that never reached it cannot pass here by proving
// nothing. The scratch folders are made under a TMPDIR of the test's own, so that what a tool leaves is seen, beside
// nobody else's runs; and a TMPDIR named relative to the folder a tool is run in, outside the repository, is a TMPDIR
// like any other (the same review's note: git, run in the repository, took such a folder for the repository's).
//
// The selector (tools/lib/test-graph.mjs) reads what this file lists from the names in each listing's argument: every
// folder listed here is reached through `TMPDIR` or a temporary folder made here, never through the tree taken out
// (whose name leads back to REPO, which the selector would take for the whole tree), so that this file runs only for
// the tools it reaches, not for every change.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { takeTree } from '../tools/lib/page-tape.mjs';
import { pickCells } from '../tools/lib/tape-cells.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAN_TAPE = path.join(REPO, 'tools', 'plan-tape.mjs');
const gone = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const git = (...args) => execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();

/** The system's own tar: the first on PATH. */
function systemTar() {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const f = path.join(dir, 'tar');
    try { fs.accessSync(f, fs.constants.X_OK); if (fs.statSync(f).isFile()) return f; } catch { /* not here */ }
  }
  throw new Error('no tar on PATH');
}

/**
 * A folder of the test's own: `bin/tar`, the stand-in (given an archive by name, the system's tar; given none, or `-`,
 * one block of its stdin read and exit 0; with TAKE_TREE_TAR_FAILS set, exit 2 at once), `calls.log`, a line for each
 * call, and `TMPDIR`, the folder the tools are run with as their TMPDIR. `env` is the environment that puts the
 * stand-in first.
 */
function standIn() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'take-tree-test-'));
  const bin = path.join(home, 'bin'), tmp = path.join(home, 'tmp'), log = path.join(home, 'calls.log');
  fs.mkdirSync(bin);
  fs.mkdirSync(tmp);
  const real = systemTar();
  for (const p of [real, log]) assert.ok(!p.includes("'"), `a path the stand-in quotes holds a quote: ${p}`);
  fs.writeFileSync(path.join(bin, 'tar'), [
    '#!/bin/sh',
    `printf '%s\\n' "$*" >> '${log}'`,
    'if [ -n "$TAKE_TREE_TAR_FAILS" ]; then exit 2; fi',
    '# the archive the call names, as bsdtar reads it: none, or -, is stdin',
    'file= next= n=0',
    'for a in "$@"; do',
    '  n=$((n + 1))',
    '  if [ -n "$next" ]; then file=$a; next=; continue; fi',
    '  case "$a" in',
    '    --file=*) file=${a#--file=} ;;',
    '    --file) next=1 ;;',
    '    --*) ;;',
    '    -*f) next=1 ;;',
    '    -*f*) file=${a#*f} ;;',
    '    -*) ;;',
    '    *f*) if [ "$n" = 1 ]; then next=1; fi ;;',
    '  esac',
    'done',
    `if [ -n "$file" ] && [ "$file" != - ]; then exec '${real}' "$@"; fi`,
    'dd bs=512 count=1 of=/dev/null 2>/dev/null',
    'exit 0',
    '',
  ].join('\n'), { mode: 0o755 });
  const env = { ...process.env, PATH: bin + path.delimiter + (process.env.PATH || ''), TMPDIR: tmp };
  delete env.TAKE_TREE_TAR_FAILS;
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  return { home, TMPDIR: tmp, env, calls };
}

/** `fn()` with these variables of the environment set in this process (os.tmpdir() and a child's PATH read them). */
function withEnv(vars, fn) {
  const was = new Map(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { return fn(); } finally { for (const [k, v] of was) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}

/** `fn()` with this process standing in `dir` (a relative TMPDIR is named from there). */
function withCwd(dir, fn) {
  const was = process.cwd();
  process.chdir(dir);
  try { return fn(); } finally { process.chdir(was); }
}

/** That `dir` holds the commit's src/ and package.json and nothing else: every path, and each file's blob id. */
function assertSameAsCommit(dir, rev, parts = ['src', 'package.json']) {
  const want = new Map();
  for (const entry of git('ls-tree', '-r', '-z', rev, '--', ...parts).split('\0').filter(Boolean)) {
    const [meta, file] = entry.split('\t');
    const [mode, type, id] = meta.split(' ');
    assert.equal(type, 'blob', `${file}: a ${type} in the commit's tree`);
    want.set(file, { mode, id });
  }
  assert.ok(want.size > 100, `the commit's src/ holds ${want.size} files`);
  const algo = [...want.values()][0].id.length === 64 ? 'sha256' : 'sha1';
  const have = new Map();
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const sub = rel ? `${rel}/${e.name}` : e.name, f = path.join(dir, sub);
      if (e.isDirectory()) { walk(sub); continue; }
      const st = fs.lstatSync(f);
      const body = st.isSymbolicLink() ? Buffer.from(fs.readlinkSync(f)) : fs.readFileSync(f);
      const mode = st.isSymbolicLink() ? '120000' : (st.mode & 0o100) ? '100755' : '100644';
      have.set(sub, { mode, id: crypto.createHash(algo).update(`blob ${body.length}\0`).update(body).digest('hex') });
    }
  };
  walk('');
  assert.deepEqual([...have.keys()].sort(), [...want.keys()].sort(), 'the tree taken out holds the commit\'s files, and nothing else');
  for (const [file, w] of want) assert.deepEqual(have.get(file), w, `${file}: as the commit holds it`);
}

test('the stand-in tar: an archive handed to its stdin meets a closed pipe (EPIPE) every time, stdin named as the archive (-f -) too; named as a file, it is the system\'s tar', () => {
  const s = standIn();
  try {
    const archive = execFileSync('git', ['-C', REPO, 'archive', '--format=tar', 'HEAD', 'src', 'package.json'], { maxBuffer: 1 << 30 });
    assert.ok(archive.length > 1 << 20, `the archive (${archive.length} bytes) is larger than any pipe's buffer`);
    const piped = (form) => {
      const out = fs.mkdtempSync(path.join(s.TMPDIR, 'pipe-'));
      assert.throws(() => execFileSync('tar', [...form, '-C', out], { input: archive, env: s.env }), (e) => e.code === 'EPIPE' && /spawnSync tar EPIPE/.test(e.message), form.join(' '));
      gone(out);
    };
    // the old form of both tools, as they made it: three times, three EPIPEs
    for (let i = 0; i < 3; i++) piped(['-x']);
    // a form that keeps the pipe by naming stdin as the archive, each way bsdtar reads a name
    const STDIN = [['-x', '-f', '-'], ['-xf', '-'], ['-xf-'], ['-x', '--file', '-'], ['-x', '--file=-'], ['xf', '-']];
    for (const form of STDIN) piped(form);
    // and the archive named as a file, each way: the system's tar, the tree whole
    const file = path.join(s.TMPDIR, 'src.tar');
    fs.writeFileSync(file, archive);
    const FILE = [['-x', '-f', file], ['-xf', file], ['-xf' + file], ['-x', '--file', file], ['-x', '--file=' + file], ['xf', file]];
    for (const form of FILE) {
      const whole = fs.mkdtempSync(path.join(s.TMPDIR, 'file-'));
      execFileSync('tar', [...form, '-C', whole], { env: s.env });
      assertSameAsCommit(whole, 'HEAD');
      gone(whole);
    }
    assert.equal(s.calls().length, 3 + STDIN.length + FILE.length);
  } finally { gone(s.home); }
});

test('takeTree (tools/lib/page-tape.mjs): a commit\'s tree, whole, through a tar that stops reading its stdin early; its scratch folder holds nothing else, and nothing is left when tar fails', () => {
  const s = standIn();
  try {
    const t = withEnv({ PATH: s.env.PATH, TMPDIR: s.TMPDIR }, () => takeTree(REPO, 'HEAD'));
    assert.ok(s.calls().length >= 1, 'the stand-in was the tar the tool ran (else this test proves nothing)');
    assert.equal(t.full, git('rev-parse', 'HEAD'));
    const left = fs.readdirSync(s.TMPDIR);
    assert.deepEqual(left, [path.basename(t.dir)], 'a folder of its own under the TMPDIR, and nothing else beside it');
    assert.equal(path.join(s.TMPDIR, left[0]), t.dir);
    assertSameAsCommit(path.join(s.TMPDIR, left[0]), t.full, ['src', 'package.json', 'collector/src']);      // (src/ reads a few files of the collector's)
    gone(t.dir);
    // a tar that fails: the error is the caller's, and the scratch folder goes with it
    const before = s.calls().length;
    assert.throws(() => withEnv({ PATH: s.env.PATH, TMPDIR: s.TMPDIR, TAKE_TREE_TAR_FAILS: '1' }, () => takeTree(REPO, 'HEAD')));
    assert.ok(s.calls().length > before, 'the failing stand-in was reached');
    assert.deepEqual(fs.readdirSync(s.TMPDIR), [], 'nothing left behind');
  } finally { gone(s.home); }
});

test('plan-tape --base HEAD --head HEAD: both trees taken through a tar that stops reading its stdin early, a cell played alike on each, nothing left behind; a tar that fails is exit 2, with nothing left', () => {
  const s = standIn();
  // (one cell, quick to play: the Clocks' first of the quick set, or the set's first)
  const cell = pickCells('quick', 'clocks')[0] || pickCells('quick')[0];
  assert.ok(cell, 'a quick cell');
  const run = (env) => spawnSync(process.execPath, [PLAN_TAPE, '--base', 'HEAD', '--head', 'HEAD', '--cells', cell.id, '--quiet'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  try {
    let r = run(s.env);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const m = /^(\d+) cells against HEAD: (\d+) the same, 0 differ/m.exec(r.stdout);
    assert.ok(m && Number(m[1]) >= 1 && m[1] === m[2], r.stdout + r.stderr);
    assert.ok(s.calls().length >= 1, 'the stand-in was the tar the tool ran (else this test proves nothing)');
    assert.deepEqual(fs.readdirSync(s.TMPDIR), [], 'both trees removed at the end');
    // a tar that fails: exit 2, said, and the tree's folder removed
    const before = s.calls().length;
    r = run({ ...s.env, TAKE_TREE_TAR_FAILS: '1' });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /^plan-tape: the tree of HEAD could not be taken out: /m);
    assert.ok(s.calls().length > before, 'the failing stand-in was reached');
    assert.deepEqual(fs.readdirSync(s.TMPDIR), [], 'nothing left behind');
  } finally { gone(s.home); }
});

test('a relative TMPDIR, from a folder outside the repository: takeTree takes the tree whole into it by its full path, and plan-tape plays a cell and leaves nothing (the review of tools-tar-pipe, its note)', () => {
  const s = standIn();
  // (one cell, quick to play, as above)
  const cell = pickCells('quick', 'clocks')[0] || pickCells('quick')[0];
  try {
    // the TMPDIR is `tmp`, named from the stand-in's folder, where this process stands: s.TMPDIR itself
    const t = withEnv({ PATH: s.env.PATH, TMPDIR: 'tmp' }, () => withCwd(s.home, () => takeTree(REPO, 'HEAD')));
    assert.ok(s.calls().length >= 1, 'the stand-in was the tar the tool ran (else this test proves nothing)');
    assert.ok(path.isAbsolute(t.dir), `the tree's folder by its full path: ${t.dir}`);
    const left = fs.readdirSync(s.TMPDIR);
    assert.deepEqual(left, [path.basename(t.dir)], 'a folder of its own under the relative TMPDIR, and nothing else beside it');
    assert.equal(fs.realpathSync(t.dir), fs.realpathSync(path.join(s.TMPDIR, left[0])));
    assertSameAsCommit(path.join(s.TMPDIR, left[0]), t.full, ['src', 'package.json', 'collector/src']);      // (src/ reads a few files of the collector's)
    gone(t.dir);
    const before = s.calls().length;
    const r = spawnSync(process.execPath, [PLAN_TAPE, '--base', 'HEAD', '--head', 'HEAD', '--cells', cell.id, '--quiet'], { cwd: s.home, env: { ...s.env, TMPDIR: 'tmp' }, encoding: 'utf8', maxBuffer: 1 << 26 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^(\d+) cells against HEAD: \1 the same, 0 differ/m);
    assert.ok(s.calls().length > before, 'plan-tape ran the stand-in');
    assert.deepEqual(fs.readdirSync(s.TMPDIR), [], 'both trees removed at the end');
  } finally { gone(s.home); }
});
