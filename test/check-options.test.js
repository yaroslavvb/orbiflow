// The runner of the browser suite, tools/check.mjs, refuses an option that it does not have.
//
// Why: it took any `--word` with what stood after it for a setting, and nobody read it: so `--help`, `--sections` or a slip in `--filter` ran the whole suite, hundreds of sections in as many browsers as the machine
// has room for (last on Thu 31 Dec 2026, on the Mac that is to have no browsers of ours at all).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
// (each with --list after it: were it let through, the names would be printed, and no browser opened)
const call = (...args) => spawnSync(process.execPath, ['tools/check.mjs', ...args, '--list'], { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 24 });

test('an option that the browser suite does not have ends the call before anything is built or opened', () => {
  for (const a of ['--help', '--sections', '--flter', '-x', '--jobs=3']) {
    const r = call(a);
    assert.deepEqual([r.status, r.stdout, r.stderr.includes(`no option ${a};`)], [2, '', true], a);
  }
});

test('those that it has are taken, with their values, and a bare word is a filter', () => {
  const all = call();
  assert.equal(all.status, 0); assert.ok(all.stdout.split('\n').length > 400);
  for (const args of [['--jobs', '2'], ['-j', '1'], ['--serve-dir', 'docs'], ['--no-minify', '--timing'], ['--filter', 'the Waves', 'Coupled']]) assert.deepEqual([call(...args).status, call(...args).stdout], [0, all.stdout], args.join(' '));
});
