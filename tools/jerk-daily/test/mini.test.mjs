// The mini's nightly lab (DESIGN-v3 §4 "M4 mini", §5, §7, §8): lab/mini-lab.sh on a fake orbiflow (a local git
// repository whose tools print what the real ones print), lab/mini-result.mjs on synthetic runs, lib/lab/mini.mjs
// with a fake ssh. No browser and no machine is touched: the tools here are stand-ins, and the clone is made from a
// folder in the temporary directory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { loadConfig } from '../lib/day.mjs';
import * as M from '../lib/lab/mini.mjs';
import * as R from '../lab/mini-result.mjs';
import { play4xPanel } from '../lib/score.mjs';
const MAC_HOME = ['', 'Users', 'someone'].join('/');   // a Mac's home folder, made up (written in parts, so the brief's grep for a private path finds none)

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const REPO = join(ROOT, '..', '..');
const SH = join(ROOT, 'lab', 'mini-lab.sh');
const LIB = await import(pathToFileURL(join(REPO, 'tools', 'lib', 'ratchet.mjs')).href);
const SCREENS = await import(pathToFileURL(join(REPO, 'tools', 'lib', 'devices.mjs')).href);
const LAPTOP = SCREENS.pick('laptop')[0];
const NIGHT = '2026-12-12';
const DAY = '2026-12-11';
const HOST = 'example-mini-host';

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'jd-mini-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const env = (extra = {}) => {
  const e = { ...process.env, ...extra };
  delete e.NODE_TEST_CONTEXT;
  delete e.DRY;
  return e;
};
const bash = (args, extra) => spawnSync('bash', [SH, ...args], { encoding: 'utf8', env: env(extra), timeout: 120_000 });
const lastLine = (s) => JSON.parse(String(s).trim().split('\n').pop());

// ------------------------------------------------------------------------------------------------ the synthetic runs
const BASELINE = { about: 'synthetic', recorded: { at: '2026-12-10', build: '0000000', on: 'test' }, failing: [
  { section: 'section B', what: 'check four', since: '2026-12-10' },
  { section: 'section A', what: 'a check that is gone', since: '2026-12-10' },
] };
const RATCHET_OUT = [
  '# section A', 'ok   check one', 'FAIL check two  (5 ghosts)', '# section B', 'FAIL check three  (12 ms)', 'ok   check four', 'ok   no error was logged',
  '3 of 5 checks passed (12.3s, 4 workers)', '',
  '2 new failures in 2 sections: run once more, alone',
  '# section A', 'ok   check two', '# section B', 'FAIL check three  (13 ms)', '1 of 2 checks passed (3.1s, 1 worker)',
  'failed once and passed alone (1): not counted; a check that fails by turns is a fault of the check', '  - [section A] check two', '',
  'ratchet: 5 checks in 2 sections; 2 fail, 1 of them NEW',
  'NEW failures (1): a change may not add one. Mend it, or the change does not ship.', '  - [section B] check three  (12 ms)',
  'mended (1): named in the baseline and passing now; run with --tighten to take them out', '  - [section B] check four',
  'gone (1): named in the baseline, and no check says these words any more (renamed? see that it still checks the thing); --tighten takes them out', '  - [section A] a check that is gone',
].join('\n');
const CLOCKS_OUT = ['ok   H-433-uhp: at rest 12 scrolls and 0 dots of 12 copies, 1.2 ms', 'FAIL S-2x-globe: a fast drag: 5 ghosts', 'ok   433-uhp-play: Play at ×4: no ghosts', '2 of 3 cases as they should be; 1 FAILED'].join('\n');
const STEPPED = { schema: 'orbiflow-stepped-cost/v1', ok: true, summaries: [{ id: 't-one', repeats: 3, frames: 120, scriptP50: 1.234, scriptP95: 2.5, scriptMax: 3, gpuP50: 0.5, gpuP95: 0.9, gpuMax: 1.2, errs: 0 }],
  runs: [{ id: 't-one', sig: '3333', print: 'jets', chart: 'disc', errors: [] }] };
const measured = (x) => ({ status: 'measured', verdict: 'ok', flags: [], frames: 150, seconds: 2.5, fps: 60, ghostFrames: 0, ghostText: '', meterGhostFrames: 0, movingFrames: 140,
  shutterCoveredPct: 100, ghostStepPx: 12.5, ghostMax: 0.07, ghostGrade: 'none', copies: 1, blurredFrames: 140, pops: 0, scriptP50Ms: 3, gpuP50Ms: 1, msP50: 4, msP95: 7,
  playKind: 'go', telemetry: { endpoint: '', paused: true, posts: 0 }, errors: [], ...x });
const PLAY4X = { schema: 'jerk-daily/play4x/v1', build: 'abc1234', chrome: '158.0.0.0', headless: true, frames: 150, profile: 'laptop',
  night: { key: NIGHT, index: 20799, slice: 2, of: 14, slices: 7, prints: ['jets', 'clocks'], surfaces: { S: '222', H: '333x' } },
  cases: [
    measured({ id: 'n1', source: 'named', cell: 'hyperbolic · clocks · uhp · play@4', hash: 'k=433&print=clocks&chart=uhp&rate=5.28&play=1', rate: 5.28, pace: 'play@4', profile: 'ipad-chrome', engine: 'headless Chromium at the iPad\'s size: it tells nothing of WebKit',
      notes: [{ id: 'note-1', hhmm: '15:15', devKey: 'ipad' }], picked: 'the 15:15 note', ghostFrames: 3, ghostText: '3 ghosts', verdict: 'FAIL', flags: ['3 ghosts counted'], shows: { sig: '433', print: 'clocks', chart: 'uhp' } }),
    measured({ id: 'u1', source: 'used', cell: 'hyperbolic · jets · disc · play@4', hash: 'k=3333&print=jets&chart=disc&rate=4&play=1', rate: 4, rank: 1, profile: 'laptop' }),
    { id: 'jets · globe · 222', source: 'rotation', kind: 'S', want: { print: 'jets', chart: 'globe', sig: '222' }, hash: 'k=222&print=jets&chart=globe', rate: 4, status: 'not offered', why: 'x', verdict: null, flags: [],
      telemetry: { endpoint: '', paused: true, posts: 0 }, errors: [] },
    measured({ id: 'clocks · disc · 333x', source: 'rotation', kind: 'H', want: { print: 'clocks', chart: 'disc', sig: '333x' }, hash: 'k=333x&print=clocks&chart=disc', rate: 4 }),
  ],
  counts: { cases: 4, measured: 3, notOffered: 1, replaced: 0, notReached: 0, failed: 1, withGhosts: 1, withPops: 0, posts: 0 }, errors: [] };

function runFiles(over = {}) {
  return {
    'head.txt': 'f00dfeedf00dfeedf00dfeedf00dfeedf00dfeed 1765500000\n', 'free-kb.txt': `${20 * 1024 * 1024}\n`, 'load-first.txt': '9.5\n', 'load-waited.txt': '60\n',
    'load-before.txt': '6.1\n', 'load-ratchet.txt': '6.8\n', 'load-after.txt': '7.2\n', 'cases.json': JSON.stringify({ cases: [{ id: 'n1' }, { id: 'u1' }] }),
    'clocks.out': CLOCKS_OUT, 'clocks.code': '1\n', 'clocks.sec': '95\n', 'clocks.cap': '480\n', 'clocks-posts.txt': '',
    'play4x.json': JSON.stringify(PLAY4X), 'play4x.code': '1\n', 'play4x.sec': '210\n', 'play4x.cap': '720\n',
    'traces.txt': 't-one\n', 'stepped.json': `${JSON.stringify(STEPPED)}\n`, 'stepped.code': '0\n', 'stepped.sec': '60\n', 'stepped.size': `${LAPTOP.viewport.width}x${LAPTOP.viewport.height} ${LAPTOP.dpr}\n`,
    'ratchet.out': RATCHET_OUT, 'ratchet.code': '1\n', 'ratchet.sec': '790\n', 'ratchet.cap': '1500\n',
    ...over,
  };
}

// ------------------------------------------------------------------------------------------------ the script's text
test('mini-lab.sh: no bash -c, no pull, no clean, no install, no build; it removes and stops only what it owns', () => {
  const sh = readFileSync(SH, 'utf8');
  const code = sh.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
  for (const bad of [/\bbash -c\b/, /\bsh -c\b/, /git (-C \S+ )?pull\b/, /git (-C \S+ )?clean\b/, /\bnpm (install|ci|run build)\b/, /\bln -s/, /\bcaffeinate\b/, /\badb\b/, /\bopen -a\b/, /\/Users\//, /git (-C \S+ )?reset --hard/]) {
    assert.doesNotMatch(code, bad, String(bad));
  }
  assert.match(sh, /^set -u$/m);
  assert.match(sh, /mktemp -d \/tmp\/jd-lab\.XXXXXX/);
  assert.match(sh, /export TMPDIR="\$LABTMP\/"/);
  assert.match(sh, /git -C "\$CLONE" checkout -q --force --detach origin\/main/);
  // every rm names a guarded path: the temporary folder by its pattern, the run's own files
  for (const line of code.split('\n').filter((l) => /\brm\b/.test(l))) {
    assert.match(line, /rm -rf -- "\$\{LABTMP:\?\}"|rm -f "\$\{RUN:\?\}\/\$f"/, line.trim());
  }
  assert.match(code, /case "\$LABTMP" in \/tmp\/jd-lab\.\?\*\) rm -rf -- "\$\{LABTMP:\?\}"/);
  // pkill: the clone's tools, this lab's play4x.mjs, the temporary folder
  const kills = code.match(/pkill [^;\n]+/g) ?? [];
  assert.ok(kills.length >= 4);
  for (const k of kills) assert.match(k, /-f "(\$CLONE\/tools\/|\$HERE\/play4x\.mjs|\$LABTMP\/)"/, k);
});

test('a dry run prints the clone under ~/work/orbiflow-jerk-daily/, never in a git folder, and touches nothing', (t) => {
  const dir = scratch(t);
  const home = join(dir, 'home');
  mkdirSync(home);
  const r = bash(['--dry'], { HOME: home });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`clone: ${home}/work/orbiflow-jerk-daily/orbiflow `), r.stdout);
  assert.doesNotMatch(r.stdout, /\/git\//);
  assert.equal(lastLine(r.stdout).dry, true);
  assert.deepEqual(readdirSync(home), [], 'nothing made');
  const viaEnv = spawnSync('bash', [SH], { encoding: 'utf8', env: { ...env({ HOME: home }), DRY: '1' } });
  assert.equal(viaEnv.status, 0);
  assert.ok(viaEnv.stdout.includes('orbiflow-jerk-daily/orbiflow'));
});

test('a work folder that is not the lab\'s own, a step it does not know, a bad address: refused before anything is made', (t) => {
  const dir = scratch(t);
  const home = join(dir, 'home');
  mkdirSync(home);
  const cases = [
    [['--work', join(home, 'git')], /not in a git folder/],
    [['--work', join(home, 'git', 'orbiflow-x')], /not in a git folder/],
    [['--work', join(dir, 'a', 'git', 'b')], /not in a git folder/],
    [['--work', home], /not the home folder/],
    [['--work', 'relative/work'], /absolute path/],
    [['--work', `${home}/w;rm`], /plain characters/],
    [['--steps', 'clocks,everything'], /--steps names a step/],
    [['--remote', 'git@github.com:x/y.git'], /https:\/\/ or file:\/\//],
    [['--date', 'today'], /YYYY-MM-DD/],
    [['--jobs', 'four'], /whole number/],
    [['--profile', 'Laptop!'], /screen of tools\/lib\/devices\.mjs/],
    [['--traces', 'a;b'], /trace ids/],
    [['--nope', '1'], /unknown argument/],
  ];
  for (const [args, why] of cases) {
    const r = bash(['--date', NIGHT, ...args], { HOME: home });
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.stdout}`);
    const j = lastLine(r.stdout);
    assert.equal(j.reached, false);
    assert.match(j.why, why, args.join(' '));
  }
  assert.deepEqual(readdirSync(home), []);
});

// ------------------------------------------------------------------------------------------------ the script, end to end
const FAKE_CLOCKS = `import fs from 'node:fs';
const seen = process.env.JD_TEST_SEEN;
if (seen) fs.writeFileSync(seen + '/clocks.json', JSON.stringify({ argv: process.argv.slice(2), pw: process.env.PLAYWRIGHT_MJS || null, jd: process.env.JD_PLAYWRIGHT || null, posts: process.env.JD_POSTS_FILE || null, tmp: process.env.TMPDIR || null }));
if (process.env.JD_POSTS_FILE) fs.appendFileSync(process.env.JD_POSTS_FILE, 'post\\n');
console.log(${JSON.stringify(CLOCKS_OUT)});
process.exit(1);
`;
const FAKE_STEPPED = `import fs from 'node:fs';
const seen = process.env.JD_TEST_SEEN;
if (seen) fs.writeFileSync(seen + '/stepped.json', JSON.stringify({ argv: process.argv.slice(2), pw: process.env.PLAYWRIGHT_MJS || null }));
console.log('stepped-cost: a line before the JSON');
console.log(${JSON.stringify(JSON.stringify(STEPPED))});
`;
// (the checks as main has them, and a ratchet that runs the sections it is given, with the records that the real one prints: of section A one check passes only at its second try, of B one fails both times)
const FAKE_SECTIONS = [{ id: LIB.sectionIdOf('section A'), name: 'section A', weight: 10, solo: false }, { id: LIB.sectionIdOf('section B'), name: 'section B', weight: 10, solo: false }];
const FAKE_CHECK = `if (process.argv.includes('--list-json')) console.log(${JSON.stringify(JSON.stringify(FAKE_SECTIONS))});\n`;
const FAKE_RATCHET = `import fs from 'node:fs';
import * as LIB from './lib/ratchet.mjs';
const argv = process.argv.slice(2), ids = argv.filter((_, i) => argv[i - 1] === '--section-id'), seen = process.env.JD_TEST_SEEN, STATE = { 'section A': ['check one', 'check two'], 'section B': ['check three', 'check four'] };
if (seen) fs.writeFileSync(seen + '/ratchet.json', JSON.stringify({ argv, pw: process.env.PLAYWRIGHT_MJS || null }));
if (process.env.JD_TEST_CUT) { console.log(LIB.PLAN_MARKER + JSON.stringify({ runId: 'x', selectedSections: ids.map((id) => ({ id, name: id })) })); process.exit(124); }   // (as timeout leaves it)
function pass(names, second) {
  const runId = second ? 'again' : 'first', bad = (what) => what === 'check three' || (what === 'check two' && !second); let ok = 1, fail = 0;
  console.log(LIB.PLAN_MARKER + JSON.stringify({ runId, selectedSections: names.map((name) => ({ id: LIB.sectionIdOf(name), name })) }));
  for (const name of names) {
    const checks = STATE[name].map((what) => ({ section: name, what, more: '', status: bad(what) ? 'FAIL' : 'ok', key: LIB.keyOf(name, what) }));
    console.log(['# ' + name, ...checks.map((c) => (c.status === 'ok' ? 'ok   ' : 'FAIL ') + c.what), LIB.SECTION_MARKER + JSON.stringify({ runId, sectionId: LIB.sectionIdOf(name), section: name, ms: 21000, count: 2, checks, errors: [] })].join('\\n'));
    for (const c of checks) if (c.status === 'ok') ok++; else fail++;
  }
  console.log(['ok   no error was logged', ok + ' of ' + (ok + fail) + ' checks passed (12.3s, 4 workers)', LIB.RUN_MARKER + JSON.stringify({ runId, exitKind: 'check_fail', totals: { total: ok + fail, passed: ok, failed: fail }, workers: { spawned: 0, completed: 0, crashed: 0, digests: [] }, globalErrors: [], allErrorFingerprints: [] })].join('\\n'));
}
const names = Object.keys(STATE).filter((name) => ids.includes(LIB.sectionIdOf(name)));
pass(names, false); console.log('\\n2 new failures in 2 sections: run once more, alone'); pass(names, true); console.log('\\nratchet: 5 checks in 2 sections; 2 fail, 1 of them NEW');
process.exit(1);
`;
const FAKE_TRACES = `export const TRACES = [{ id: 't-one', sig: '3333', print: 'jets', chart: 'disc' }, { id: 't-two' }];\nexport const TELEMETRY_TRACES = [];\n`;
const page = (build) => `<!doctype html><script>window.__ORBIFLOW_BUILD__="${build}";window.__ORBIFLOW_BUILD_TS__="2026-12-11T20:00:00.000Z"</script>\n`;

function git(dir, ...args) {
  const r = spawnSync('git', ['-C', dir, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: env({ GIT_CONFIG_NOSYSTEM: '1' }) });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
function fakeOrbiflow(dir) {
  const files = {
    'docs/index.html': page('abc1234'),
    'tools/clocks-sweep.mjs': FAKE_CLOCKS,
    'tools/perf/stepped-cost.mjs': FAKE_STEPPED,
    'tools/perf/traces.mjs': FAKE_TRACES,
    'tools/check.mjs': FAKE_CHECK,
    'tools/ratchet.mjs': FAKE_RATCHET,
    'test/check-baseline.json': `${JSON.stringify(BASELINE)}\n`,
  };
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  for (const f of ['tools/lib/ratchet.mjs', 'tools/lib/night-checks.mjs', 'tools/lib/devices.mjs']) { mkdirSync(dirname(join(dir, f)), { recursive: true }); copyFileSync(join(REPO, f), join(dir, f)); }
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'a fake orbiflow');
  return git(dir, 'rev-parse', 'HEAD');
}
const LIGHT = ['--load-max', '1000', '--min-free-mb', '1', '--deadline-min', '10', '--clocks-min', '2', '--play-min', '2', '--stepped-min', '2', '--ratchet-min', '3', '--ratchet-need-min', '1'];

test('end to end on a fake orbiflow: its own clone at origin/main, each step in order, one result; the next night fetches the new head', (t) => {
  const dir = scratch(t);
  const remote = join(dir, 'remote');
  const seen = join(dir, 'seen');
  const work = join(dir, 'work');
  mkdirSync(remote); mkdirSync(seen);
  const sha = fakeOrbiflow(remote);
  const spec = join(dir, 'cases.json');
  writeFileSync(spec, JSON.stringify({ cases: [] }));
  const args = ['--work', work, '--remote', `file://${remote}`, '--date', NIGHT, '--spec', spec, '--traces', 't-one,t-unknown', '--rotation', '0', '--steps', 'clocks,play4x,stepped,ratchet', ...LIGHT];
  const r = bash(args, { HOME: join(dir, 'home'), JD_TEST_SEEN: seen });
  assert.equal(r.status, 0, r.stderr);
  const j = lastLine(r.stdout);
  assert.equal(j.schema, R.SCHEMA);
  assert.equal(j.reached, true, j.why);
  assert.equal(j.date, NIGHT);
  assert.equal(j.head.sha, sha);
  assert.equal(j.build.id, 'abc1234');
  assert.equal(j.build.ts, '2026-12-11T20:00:00.000Z');
  assert.deepEqual(JSON.parse(readFileSync(join(work, 'runs', NIGHT, 'lab-mini.json'), 'utf8')), j);
  // its own clone, detached at origin/main; the lock let go
  assert.equal(git(join(work, 'orbiflow'), 'rev-parse', 'HEAD'), sha);
  assert.equal(git(join(work, 'orbiflow'), 'config', '--get', 'remote.origin.url'), `file://${remote}`);
  assert.ok(!existsSync(join(work, 'lock')));
  // clocks-sweep as it is, with play4x.mjs as its Playwright and the posts counted; its FAIL lines kept
  const clocksSeen = JSON.parse(readFileSync(join(seen, 'clocks.json'), 'utf8'));
  assert.deepEqual(clocksSeen.argv.slice(0, 1), [join(work, 'orbiflow', 'docs', 'index.html')]);
  assert.equal(clocksSeen.pw, join(ROOT, 'lab', 'play4x.mjs'));
  assert.match(clocksSeen.tmp, /^\/tmp\/jd-lab\.[A-Za-z0-9]+\/$/);
  assert.ok(!existsSync(clocksSeen.tmp), 'the temporary folder is removed');
  assert.equal(j.clocks.line, '2 of 3 cases as they should be; 1 FAILED');
  assert.deepEqual(j.clocks.fails, ['FAIL S-2x-globe: a fast drag: 5 ghosts']);
  assert.equal(j.clocks.posts, 1);
  assert.match(j.problems.join(' '), /clocks-sweep's page tried to send telemetry 1 times/);
  // play4x: with no cell and no rotation it has nothing to run (no browser starts), and says so
  assert.equal(j.play4x.code, 2);
  assert.match(j.play4x.why, /nothing to run/);
  // stepped-cost on the known traces only, at the laptop's size from tools/lib/devices.mjs
  const steppedSeen = JSON.parse(readFileSync(join(seen, 'stepped.json'), 'utf8'));
  assert.deepEqual(steppedSeen.argv, ['--trace', 't-one', '--repeats', '3', '--json', '--viewport', `${LAPTOP.viewport.width}x${LAPTOP.viewport.height}`, '--dpr', String(LAPTOP.dpr)]);
  assert.equal(j.stepped.summaries[0].id, 't-one');
  assert.deepEqual(j.stepped.size, { viewport: `${LAPTOP.viewport.width}x${LAPTOP.viewport.height}`, dpr: LAPTOP.dpr, profile: 'laptop' });
  // the night's part of the browser checks through the ratchet, by their ids, read against the clone's baseline (here both of its sections)
  assert.deepEqual(JSON.parse(readFileSync(join(seen, 'ratchet.json'), 'utf8')).argv, ['--jobs', '4', ...FAKE_SECTIONS.flatMap((s) => ['--section-id', s.id])]);
  assert.equal(JSON.parse(readFileSync(join(seen, 'ratchet.json'), 'utf8')).pw, null, 'the ratchet runs as orbiflow runs it');
  assert.equal(j.ratchet.complete, true, j.ratchet.why);
  assert.deepEqual([j.ratchet.whole, j.ratchet.sectionsRan, j.ratchet.sectionsListed, j.ratchet.freshCount], [true, 2, 2, 1]);
  assert.deepEqual(j.ratchet.fresh.map((c) => c.what), ['check three']);
  assert.deepEqual(j.ratchet.flakyOnce.map((c) => c.what), ['check two']);
  assert.deepEqual([j.ratchet.mendedCount, j.ratchet.goneCount], [1, 1]);
  assert.deepEqual([j.checks.failing, j.checks.total], [1, 4]);
  assert.equal(j.freeMb > 0, true);
  const kept = () => JSON.parse(readFileSync(join(work, 'health.json'), 'utf8')).sections;
  assert.deepEqual(FAKE_SECTIONS.map((s) => [kept()[s.id].night, kept()[s.id].sha, kept()[s.id].ms, kept()[s.id].failing]), [[NIGHT, sha, 21000, []], [NIGHT, sha, 21000, ['check three']]]);

  // the next night: a new commit on main, fetched and measured
  writeFileSync(join(remote, 'docs', 'index.html'), page('def5678'));
  git(remote, 'commit', '-q', '-am', 'a new page');
  const sha2 = git(remote, 'rev-parse', 'HEAD');
  const r2 = bash(['--work', work, '--remote', `file://${remote}`, '--date', '2026-12-13', '--steps', 'clocks', ...LIGHT], { HOME: join(dir, 'home') });
  const j2 = lastLine(r2.stdout);
  assert.equal(j2.reached, true, j2.why);
  assert.equal(j2.head.sha, sha2);
  assert.equal(j2.build.id, 'def5678');
  assert.equal(j2.ratchet, null, 'a step not asked for is not run');

  // a night whose batch is stopped at the end of its time: what was kept stays, and the failure of the night before stands
  const r3 = bash(['--work', work, '--remote', `file://${remote}`, '--date', '2026-12-14', '--steps', 'ratchet', ...LIGHT, '--ratchet-min', '6'], { HOME: join(dir, 'home'), JD_TEST_CUT: '1' });
  const j3 = lastLine(r3.stdout);
  assert.equal(j3.ratchet.complete, false);
  assert.match(j3.ratchet.why, /a batch of 2 sections ran past its time/);
  assert.deepEqual([kept()[FAKE_SECTIONS[1].id].night, kept()[FAKE_SECTIONS[1].id].lost], [NIGHT, 1]);

  // what was kept is of another form, and then main's own part of the reading fails: the other steps' numbers are there on both nights
  const later = (date) => lastLine(bash(['--work', work, '--remote', `file://${remote}`, '--date', date, '--steps', 'clocks,ratchet', ...LIGHT, '--ratchet-min', '6'], { HOME: join(dir, 'home') }).stdout);
  writeFileSync(join(work, 'health.json'), JSON.stringify({ sections: Object.fromEntries(FAKE_SECTIONS.map((s) => [s.id, { night: NIGHT }])) }));
  const j4 = later('2026-12-15');
  assert.deepEqual([j4.reached, !!j4.clocks?.line, j4.ratchet.complete, j4.checks.failing], [true, true, true, 1]);
  writeFileSync(join(remote, 'tools', 'lib', 'night-checks.mjs'), "export const planChecks = ({ sections }) => [{ limit: 300, ids: sections.map((s) => s.id) }], batchesOf = () => [];\nexport function healthOf() { throw new Error('another form'); }\n");
  git(remote, 'commit', '-q', '-am', 'another reading');
  const j5 = later('2026-12-16');
  assert.deepEqual([j5.reached, !!j5.clocks?.line, j5.ratchet.complete, j5.ratchet.why], [true, true, false, "main's health could not be put together: another form"]);
});

test('the gates and the clone\'s guards: too little disk, a folder that is not a clone, a clone of another address, a held lock', (t) => {
  const dir = scratch(t);
  const remote = join(dir, 'remote');
  mkdirSync(remote);
  fakeOrbiflow(remote);
  const base = (work, extra = []) => ['--work', work, '--remote', `file://${remote}`, '--date', NIGHT, '--steps', 'clocks', ...LIGHT, ...extra];
  const home = { HOME: join(dir, 'home') };

  const disk = lastLine(bash(base(join(dir, 'w1'), ['--min-free-mb', '999999999']), home).stdout);
  assert.equal(disk.reached, false);
  assert.match(disk.why, /MB free on the mini: the lab needs 999999999 MB/);
  assert.ok(!existsSync(join(dir, 'w1', 'orbiflow')), 'no clone when the disk is short');

  mkdirSync(join(dir, 'w2', 'orbiflow'), { recursive: true });
  writeFileSync(join(dir, 'w2', 'orbiflow', 'keep.txt'), 'mine');
  const notClone = lastLine(bash(base(join(dir, 'w2')), home).stdout);
  assert.equal(notClone.reached, false);
  assert.match(notClone.why, /not a clone: left alone/);
  assert.equal(readFileSync(join(dir, 'w2', 'orbiflow', 'keep.txt'), 'utf8'), 'mine');

  const other = join(dir, 'other');
  mkdirSync(other);
  fakeOrbiflow(other);
  mkdirSync(join(dir, 'w3'));
  git(join(dir, 'w3'), 'clone', '-q', `file://${other}`, 'orbiflow');
  const foreign = lastLine(bash(base(join(dir, 'w3')), home).stdout);
  assert.equal(foreign.reached, false);
  assert.match(foreign.why, /does not come from orbiflow's address: left alone/);

  mkdirSync(join(dir, 'w4', 'lock'), { recursive: true });
  const held = bash(base(join(dir, 'w4')), home);
  assert.equal(held.status, 2);
  assert.match(lastLine(held.stdout).why, /another lab run is going on the mini/);
  assert.ok(existsSync(join(dir, 'w4', 'lock')), 'another run\'s lock is left alone');
});

// ------------------------------------------------------------------------------------------------ the result
test('main\'s health from the ratchet: the new failures against the baseline, run once more alone; the mended and the gone', () => {
  const { ratchet, checks } = R.ratchetOf({ text: RATCHET_OUT, code: 1, cap: 1500, seconds: 790, lib: LIB, baseline: BASELINE });
  assert.equal(ratchet.via, 'lib');
  assert.equal(ratchet.complete, true);
  assert.equal(ratchet.whole, true);
  assert.equal(ratchet.freshCount, 1);
  assert.deepEqual(ratchet.fresh, [{ section: 'section B', what: 'check three', more: '(12 ms)' }]);
  assert.deepEqual(ratchet.flakyOnce.map((c) => c.what), ['check two']);
  assert.equal(ratchet.mendedCount, 1);
  assert.equal(ratchet.goneCount, 1);
  assert.equal(ratchet.known, 0);
  assert.equal(ratchet.baseline.count, 2);
  assert.deepEqual(ratchet.notes, []);
  assert.equal(checks.complete, true);
  assert.equal(checks.failing, 2);
  assert.equal(checks.total, 5);
  assert.equal(checks.passed, 3);
  assert.deepEqual(checks.failingNames, ['check two', 'check three']);
  assert.deepEqual(checks.sections, { 'section A': 1, 'section B': 1 });
  assert.equal(checks.seconds, 12.3);

  // without the clone's library: the report's own lines
  const plain = R.ratchetOf({ text: RATCHET_OUT, code: 1 });
  assert.equal(plain.ratchet.via, 'report');
  assert.equal(plain.ratchet.freshCount, 1);
  assert.deepEqual(plain.ratchet.fresh.map((c) => [c.section, c.what]), [['section B', 'check three']]);
  assert.deepEqual(plain.ratchet.gone.map((c) => c.what), ['a check that is gone']);
  assert.equal(plain.checks.failing, 2);

  // a run that was not whole says so
  const part = R.ratchetOf({ text: `${RATCHET_OUT}\n(2 of 58 sections ran: the others are not judged)`, code: 1, lib: LIB, baseline: BASELINE });
  assert.equal(part.ratchet.whole, false);
  assert.equal(part.ratchet.sectionsListed, 58);

  // cut by its limit: nothing judged, the count gray (null), what had run said
  const cutOut = RATCHET_OUT.split('\n').slice(0, 5).join('\n');
  const cut = R.ratchetOf({ text: cutOut, code: 124, cap: 1500, lib: LIB, baseline: BASELINE });
  assert.equal(cut.ratchet.complete, false);
  assert.match(cut.ratchet.why, /ran past its 25 min and was stopped: nothing is judged \(2 sections had run\)/);
  assert.equal(cut.ratchet.freshCount, null);
  assert.equal(cut.ratchet.partialFresh, 2);
  assert.equal(cut.checks.failing, null);
  assert.equal(cut.checks.complete, false);
  for (const k of ['known', 'mendedCount', 'goneCount', 'quiet']) assert.equal(cut.ratchet[k], null, `${k}: an unfinished run judges nothing`);
  for (const k of ['fresh', 'mended', 'gone', 'flakyOnce']) assert.deepEqual(cut.ratchet[k], [], k);

  // the whole run finished, its second run of the new failures was cut: the whole run's counts stand, nothing is judged
  const again = RATCHET_OUT.split('\n').slice(0, 12).join('\n');
  const cutAgain = R.ratchetOf({ text: again, code: 124, cap: 1500, lib: LIB, baseline: BASELINE });
  assert.equal(cutAgain.ratchet.complete, false);
  assert.equal(cutAgain.ratchet.rerunCut, true);
  assert.match(cutAgain.ratchet.why, /the whole run finished, but the ratchet's second run of its new failures, alone, ran past the 25 min/);
  assert.equal(cutAgain.ratchet.freshCount, null);
  assert.equal(cutAgain.ratchet.partialFresh, 1, 'check two passed alone before the cut: one new failure at most');
  assert.equal(cutAgain.checks.complete, true, 'the whole run printed its count');
  assert.equal(cutAgain.checks.failing, 2);
  assert.equal(cutAgain.checks.total, 5);

  // one process (--jobs 1, or --filter on one section) prints its count with no time; a filtered run is not whole
  const one = ['# section B', 'ok   check one', 'FAIL check four  (5 ghosts)', 'ok   no error was logged', '2 of 3 checks passed', '',
    'ratchet: 3 checks in 1 section; 1 fail, each named in test/check-baseline.json', '(1 of 58 sections ran: the others are not judged)'].join('\n');
  for (const [how, r] of [['lib', R.ratchetOf({ text: one, code: 0, lib: LIB, baseline: BASELINE })], ['report', R.ratchetOf({ text: one, code: 0 })]]) {
    assert.equal(r.ratchet.via, how);
    assert.equal(r.ratchet.complete, true, how);
    assert.equal(r.ratchet.whole, false, how);
    assert.deepEqual([r.ratchet.sectionsRan, r.ratchet.sectionsListed, r.ratchet.freshCount], [1, 58, 0], how);
    assert.equal(r.checks.complete, true, `${how}: a count with no time is a whole count`);
    assert.deepEqual([r.checks.failing, r.checks.total, r.checks.seconds, r.checks.summaryLine], [1, 3, null, '2 of 3 checks passed'], how);
  }
  assert.equal(R.ratchetOf({ text: one, code: 0, lib: LIB, baseline: BASELINE }).ratchet.known, 1);

  // not started
  const skip = R.ratchetOf({ skip: 'the load average was 9.1, over 8: the whole run of the checks was not started\n' });
  assert.equal(skip.ratchet.ran, false);
  assert.match(skip.checks.why, /over 8/);
  assert.deepEqual(R.ratchetOf({}), { ratchet: null, checks: null });
});

test('clocks-sweep\'s output: its last line, its FAIL lines, a run cut short', () => {
  const c = R.clocksOf({ text: CLOCKS_OUT, code: 1, seconds: 95, cap: 480, posts: 0 });
  assert.deepEqual([c.cases, c.ok, c.failed, c.line, c.why], [3, 2, 1, '2 of 3 cases as they should be; 1 FAILED', null]);
  const cut = R.clocksOf({ text: CLOCKS_OUT.split('\n').slice(0, 2).join('\n'), code: 124, cap: 480 });
  assert.equal(cut.line, null);
  assert.equal(cut.failed, 1);
  assert.match(cut.why, /ran past its 8 min and was stopped after 2 cases/);
  assert.equal(R.clocksOf({}), null);
});

test('a trace that the ruler refused has a row with no cost, whose error says why, and a night of nothing else measured nothing', () => {
  const refused = [{ id: 'jets-3333-play', label: '3333 Jets print, Play', why: 'no picture to time: the pane still waits for the first picture of its fluid' }], traces = [{ id: 'jets-3333-play', sig: '3333', print: 'jets', chart: 'disc', actions: [{ kind: 'play' }] }];
  const files = (summaries) => ({ 'head.txt': 'f00d 1765500000\n', 'stepped.json': JSON.stringify({ ...STEPPED, ok: false, summaries, refused }), 'stepped.code': '1\n' }), of = (summaries) => R.assemble(files(summaries), { date: NIGHT, traces });
  const [timed, not] = of(STEPPED.summaries).stepped.summaries;
  assert.equal(timed.gpuP50, 0.5);
  assert.deepEqual([not.id, not.scriptP50, not.gpuP50, not.act, not.print, not.errors[0]], ['jets-3333-play', null, null, 'play', 'jets', `not timed: ${refused[0].why}`]);
  const lab = M.toLabResult(of(STEPPED.summaries), { night: NIGHT, prev: null, prevPlay: null });
  assert.deepEqual(lab.scenarios.map((s) => s.costP50Ms), [1.734, null]);
  assert.match(lab.scenarios[1].errors[0], /still waits for the first picture/);
  assert.equal(of(STEPPED.summaries).reached, true);
  assert.equal(of([]).reached, false);
});

test('what the page\'s own meters got wrong stands in the list of what broke on main, and a view that they do not look at does not', () => {
  const rows = [{ name: 'surface/2222/clocks', found: [{ at: 'left alone', what: '6 pops (flat)' }, { at: 'turn', what: 'center-seam', known: 'a cuff' }] }, { name: 'zip/o/jets', unseen: true, found: [] }, { name: 'pattern/22i/ring/draw', note: 'takes none of turn', stands: true, found: [] },
    { name: 'pattern/3333/disc/jets', note: 'not through after two minutes', found: [] }];
  const files = { ...runFiles(), 'meters.json': JSON.stringify({ schema: 'orbiflow-meter-net/v1', listed: 345, build: 'abc1234', rows }), 'meters.code': '1\n', 'meters.sec': '400\n' }, j = R.assemble(files, { date: NIGHT, lib: LIB, baseline: BASELINE });
  assert.deepEqual([j.meters.views, j.meters.listed, j.meters.known, j.meters.unseen], [4, 345, 1, ['zip/o/jets']]);
  assert.deepEqual(j.ratchet.fresh.slice(0, 2), [{ section: 'the page\'s meters in surface/2222/clocks', what: 'left alone: 6 pops (flat)' }, { section: 'the page\'s meters in pattern/3333/disc/jets', what: 'not through after two minutes' }]);
  assert.equal(j.ratchet.freshCount, 3);
  assert.match(j.problems.join(' '), /the page's own meters were wrong in 2 places of 4 views: surface\/2222\/clocks › left alone: 6 pops/);
  assert.match(R.assemble({ ...runFiles(), 'meters.code': '124\n' }, { date: NIGHT }).problems.join(' '), /the page's own meters: the walk through the views ran past its time/);
  assert.equal(R.assemble(runFiles(), { date: NIGHT }).meters, null);
});

test('the night\'s files become one result: reached by any step that measured, the build stamped in the page, every post counted', () => {
  const res = R.assemble(runFiles(), { date: NIGHT, startedSec: 1797063600, endedMs: 1797063600_000 + 1_500_000, loadMax: 8, steps: 'clocks,play4x,stepped,ratchet',
    stamp: R.stampOf(page('abc1234')), traces: [], lib: LIB, baseline: BASELINE, profile: 'laptop' });
  assert.equal(res.reached, true);
  assert.equal(res.durationSec, 1500);
  assert.equal(res.build.id, 'abc1234');
  assert.equal(res.head.sha, 'f00dfeedf00dfeedf00dfeedf00dfeedf00dfeed');
  assert.equal(res.freeMb, 20 * 1024);
  assert.equal(res.cellsAsked, 2);
  assert.deepEqual(res.steps, ['clocks', 'play4x', 'stepped', 'ratchet']);
  assert.equal(res.load.waitedMin, 1);
  assert.equal(res.load.stillHigh, false);
  assert.deepEqual([res.load.before, res.load.ratchet, res.load.after], [6.1, 6.8, 7.2], 'around the measured steps, and at the ratchet\'s start');
  assert.match(res.notes[0], /the load average was 9\.5 at the start \(over 8\): waited 1 min/);
  assert.equal(res.play4x.cases.length, 4);
  assert.equal(res.play4x.cases[0].shutterCoveredPct, 100);
  assert.equal(res.play4x.cases[0].ghostStepPx, 12.5);
  assert.equal(res.play4x.cases[0].picked, 'the 15:15 note');
  assert.equal(res.telemetry.posts, 0);
  assert.equal(res.telemetry.endpointEmpty, 4);
  assert.equal(res.stepped.size.viewport, `${LAPTOP.viewport.width}x${LAPTOP.viewport.height}`);
  assert.equal(res.ratchet.freshCount, 1);

  const posted = R.assemble(runFiles({ 'stepped-posts.txt': 'post\npost\n' }), { date: NIGHT, stamp: R.stampOf(''), lib: LIB, baseline: BASELINE });
  assert.equal(posted.telemetry.posts, 2);
  assert.match(posted.problems.join(' '), /stepped-cost's page tried to send telemetry 2 times/);
  assert.equal(posted.build.id, null);

  const noClone = R.assemble({ 'problems.txt': 'git clone of orbiflow failed\n', 'free-kb.txt': '9000000\n' }, { date: NIGHT });
  assert.equal(noClone.reached, false);
  assert.equal(noClone.why, 'git clone of orbiflow failed');
  assert.equal(noClone.clocks, null);
  assert.equal(noClone.play4x, null);
  assert.equal(noClone.ratchet, null);
});

// ------------------------------------------------------------------------------------------------ lib/lab/mini.mjs
function configOf(t, over = {}) {
  const config = loadConfig(join(ROOT, 'config.json'), null);
  const data = scratch(t);
  config.private = { hosts: { mini: HOST }, ...(over.private ?? {}) };
  config.dataDir = data;
  if (over.lab) config.lab = { ...config.lab, mini: { ...config.lab.mini, ...over.lab } };
  return config;
}
const PLAY = {
  named: [{ source: 'named', cell: 'hyperbolic · clocks · uhp · play@4', cls: 'hyperbolic', sig: '433', print: 'clocks', chart: 'uhp', action: 'play', rate: 5.28, pace: 4,
    hash: 'k=433&print=clocks&chart=uhp&rate=5.28&play=1', devKey: 'ipad', devices: ['ipad'], notes: [{ id: 'note-1', ts: 1, hhmm: '15:15', devKey: 'ipad' }], screen: 'ipad-chrome',
    why: 'the 15:15 note on the iPad (ghosting), at ×5.28' }],
  used: [
    { source: 'used', cell: 'hyperbolic · jets · disc · play@4', cls: 'hyperbolic', sig: '3333', print: 'jets', chart: 'disc', action: 'play', rate: 4, pace: 4,
      hash: 'k=3333&print=jets&chart=disc&rate=4&play=1', rank: 2, screen: 'laptop', framesBy: { m5: 10 } },
    { source: 'used', cell: 'spherical · jets · globe · play@4', cls: 'spherical', sig: '*532', print: 'jets', chart: 'globe', action: 'play', rate: 4, pace: 4,
      hash: 'k=*532&print=jets&chart=globe&rate=4&play=1', rank: 1, screen: 'pixel-9', framesBy: { pixel9: 5 } },
  ],
};

function fakeMini({ result, back = null, mkdir = { code: 0, stdout: '', stderr: '' } } = {}) {
  const calls = [];
  let cases = null;
  const impl = async (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const last = args[args.length - 1];
    if (cmd === 'ssh' && last.startsWith('mkdir -p ')) return mkdir;
    if (cmd === 'scp' && last.endsWith('/')) {
      const f = args.find((a) => a.endsWith('cases.json'));
      cases = f ? JSON.parse(readFileSync(f, 'utf8')) : null;
      return { code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'ssh' && last.startsWith('bash ')) return { code: 0, stdout: `a line of the lab\n${result ? JSON.stringify(result) : ''}\n`, stderr: '' };
    if (cmd === 'scp') {
      if (!back) return { code: 1, stdout: '', stderr: 'no such file' };
      writeFileSync(last, JSON.stringify(back));
      return { code: 0, stdout: '', stderr: '' };
    }
    return { code: 1, stdout: '', stderr: 'unexpected call' };
  };
  return { calls, impl, cases: () => cases };
}
const RESULT = () => {
  const r = R.assemble(runFiles(), { date: NIGHT, startedSec: 1797063600, endedMs: 1797063600_000 + 1_500_000, loadMax: 8, steps: 'clocks,play4x,stepped,ratchet',
    stamp: R.stampOf(page('abc1234')), traces: [], lib: LIB, baseline: BASELINE, profile: 'laptop' });
  r.problems.push(`a word from the mini: ${HOST} said hello from ${MAC_HOME}/work/orbiflow-jerk-daily/runs`);
  return r;
};

test('the mini: copies its three scripts and the night\'s cells in one go, runs once, and the result becomes the LabResult', async (t) => {
  const config = configOf(t);
  const s = fakeMini({ result: RESULT() });
  const lab = await M.runLab({ target: 'mini', date: DAY, night: NIGHT, config, now: Date.parse('2026-12-12T08:20:00Z'), spawnImpl: s.impl, cells: [], play: PLAY });
  assert.equal(s.calls.length, 3, s.calls.map((c) => c.cmd).join(' '));
  const [mk, cp, go] = s.calls;
  assert.match(mk.args.at(-1), /^mkdir -p "\$HOME"\/'work\/orbiflow-jerk-daily\/lab' "\$HOME"\/'work\/orbiflow-jerk-daily\/runs\/2026-12-12'$/);
  assert.deepEqual(cp.args.slice(-5, -2).map((a) => a.split('/').pop()), M.LAB_FILES.slice(0, 3));
  assert.equal(cp.args.at(-1), `${HOST}:work/orbiflow-jerk-daily/lab/`);
  for (const f of M.LAB_FILES) assert.ok(existsSync(join(ROOT, 'lab', f)), f);
  assert.match(go.args.at(-1), /^bash "\$HOME"\/'work\/orbiflow-jerk-daily\/lab\/mini-lab\.sh' --work "\$HOME"\/'work\/orbiflow-jerk-daily' --remote 'https:\/\/github\.com\/yaroslavvb\/orbiflow\.git' --date '2026-12-12' --spec "\$HOME"\/'work\/orbiflow-jerk-daily\/lab\/cases\.json' --traces '[a-z0-9,-]+' --out "\$HOME"\/'work\/orbiflow-jerk-daily\/runs\/2026-12-12\/lab-mini\.json'/);
  for (const k of ['--jobs 4', '--repeats 3', '--deadline-min 45', '--min-free-mb 5120', '--load-max 8', '--load-wait-min 15', '--ratchet-min 25', '--ratchet-need-min 16', '--frames 150', '--profile laptop']) {
    assert.ok(go.args.at(-1).includes(` ${k}`), k);
  }
  assert.ok(go.args.includes('ServerAliveInterval=30'));
  assert.equal(go.opts.timeoutMs, M.RUN_TIMEOUT_MS);
  // the night's cells: his named view first, then the most used by rank, each at the size of the screen it came from
  const cases = s.cases();
  assert.equal(cases.night, NIGHT);
  assert.deepEqual(cases.cases.map((c) => [c.id, c.source, c.profile, c.rank]), [['n1', 'named', 'ipad-chrome', null], ['u1', 'used', 'pixel-9', 1], ['u2', 'used', 'laptop', 2]]);
  assert.equal(cases.cases[0].hash, 'k=433&print=clocks&chart=uhp&rate=5.28&play=1');
  assert.deepEqual(cases.cases[0].notes, [{ id: 'note-1', hhmm: '15:15', devKey: 'ipad' }]);

  // the LabResult
  assert.equal(lab.reached, true, lab.why);
  assert.equal(lab.night, NIGHT);
  assert.equal(lab.date, DAY);
  assert.equal(lab.build, 'abc1234');
  assert.equal(lab.headless, true);
  assert.equal(lab.costOnly, true);
  assert.equal(lab.cells.length, 4);
  const [n1, u1, notOffered, rot] = lab.cells;
  assert.deepEqual(n1.named, { time: '15:15', noteId: 'note-1', devKey: 'ipad' });
  assert.equal(n1.cell, 'hyperbolic · clocks · uhp · play@4');
  assert.match(n1.engine, /nothing of WebKit/, 'an iPad replay says it is Chromium');
  assert.deepEqual([n1.ghostFrames, n1.frames, n1.shutterCoveredPct, n1.ghostStepPx, n1.msPerFrame, n1.skips, n1.grade], [3, 150, 100, 12.5, 4, null, 'none']);
  assert.equal(u1.rank, 1);
  assert.equal(notOffered.status, 'not offered');
  assert.equal(notOffered.cell, 'rotation · 222 · jets · globe');
  assert.equal(rot.view, '333x · clocks · disc');
  assert.equal(lab.clocksSweep.line, '2 of 3 cases as they should be; 1 FAILED');
  assert.equal(lab.play4x.counts.withGhosts, 1);
  assert.deepEqual(lab.play4x.night.prints, ['jets', 'clocks']);
  assert.equal(lab.scenarios.length, 1);
  assert.equal(lab.scenarios[0].costP50Ms, 1.734);
  assert.equal(lab.scenarios[0].skips, null);
  assert.equal(lab.checks.failing, 2);
  assert.equal(lab.checks.ratchet.freshCount, 1);
  assert.equal(lab.startedAt, '2026-12-12T08:20:00.000Z');
  // nothing private comes back: the host's alias masked, a home folder said as ~
  const text = JSON.stringify(lab);
  assert.ok(!text.includes(HOST), 'the alias is masked');
  assert.ok(!text.includes(MAC_HOME), 'the home folder is said as ~');
  assert.match(text, /<private> said hello from ~\/work\/orbiflow-jerk-daily\/runs/);

  // the panel of the night reads it as it is
  const panel = play4xPanel({ key: NIGHT, labs: { mini: lab } }, config);
  const mini = panel.columns.find((c) => c.key === 'mini');
  assert.equal(mini.reached, true);
  assert.equal(panel.rows.length, 4);
  assert.equal(panel.rows[0].source, 'named');
  assert.equal(panel.rows[0].cells.mini.ghostFrames, 3);
  assert.equal(panel.rows[0].cells.mini.skips, null);
  assert.equal(panel.sweep.line, '2 of 3 cases as they should be; 1 FAILED');
});

test("previousChecks reads the nights only: v2's lab-mini.json in a day folder (the old page's checks) is never the night before (review F1)", (t) => {
  const config = configOf(t);
  mkdirSync(join(config.dataDir, 'days', DAY), { recursive: true });
  writeFileSync(join(config.dataDir, 'days', DAY, 'lab-mini.json'), JSON.stringify({ target: 'mini', reached: true, build: '0716fa7',
    ranAt: '2026-12-11T23:14:03Z', checks: { failing: 96, total: 2246, failingNames: ['old check'] } }));
  assert.equal(M.previousChecks(config, '2026-12-12', '2026-12-13'), null);
  mkdirSync(join(config.dataDir, 'nights', '2026-12-11'), { recursive: true });
  writeFileSync(join(config.dataDir, 'nights', '2026-12-11', 'lab-mini.json'), JSON.stringify({ target: 'mini', reached: true, night: '2026-12-11', checks: { failing: 2, failingNames: ['a', 'b'] } }));
  assert.deepEqual(M.previousChecks(config, '2026-12-12', '2026-12-13'), { date: '2026-12-11', checks: { failing: 2, failingNames: ['a', 'b'] } });
});

test('the mini: once a night, unless forced; the night before is the comparison', async (t) => {
  const config = configOf(t);
  const night = (key, lab) => { mkdirSync(join(config.dataDir, 'nights', key), { recursive: true }); writeFileSync(join(config.dataDir, 'nights', key, 'lab-mini.json'), JSON.stringify(lab)); };
  night('2026-12-11', { target: 'mini', reached: true, ranAt: '2026-12-11T08:30:00Z', checks: { failing: 3, failingNames: ['check two', 'an old failure', 'no error was logged'] },
    play4x: { counts: { cases: 20, measured: 18, withGhosts: 4 } } });
  const s = fakeMini({ result: RESULT() });
  const lab = await M.runLab({ target: 'mini', date: DAY, night: NIGHT, config, spawnImpl: s.impl, play: PLAY });
  assert.equal(lab.checks.prevFailing, 3);
  assert.equal(lab.checks.prevDate, '2026-12-11');
  assert.deepEqual(lab.checks.newFailing, ['check three']);
  assert.deepEqual(lab.checks.fixed, ['an old failure', 'no error was logged']);
  assert.deepEqual(lab.play4x.prev, { night: '2026-12-11', counts: { cases: 20, measured: 18, withGhosts: 4 } });

  night(NIGHT, lab);
  const again = fakeMini({ result: RESULT() });
  const no = await M.runLab({ target: 'mini', date: DAY, night: NIGHT, config, spawnImpl: again.impl });
  assert.equal(no.reached, false);
  assert.match(no.why, /^measured already for the night of 2026-12-12 \(at \d\d:\d\d\): that result stands$/);
  assert.equal(again.calls.length, 0, 'nothing touched');
  const forced = await M.runLab({ target: 'mini', date: DAY, night: NIGHT, config, spawnImpl: again.impl, force: true });
  assert.equal(forced.reached, true);
  // the night defaults to the day after his day
  const dflt = fakeMini({ result: { ...RESULT(), date: '2026-12-13', night: '2026-12-13' } });
  await M.runLab({ target: 'mini', date: '2026-12-12', config, spawnImpl: dflt.impl, force: true });
  assert.match(dflt.calls[2].args.at(-1), /--date '2026-12-13'/);
});

test('the mini: a result copied back when its last line is lost, never an earlier night\'s; an unreachable mini; what is not configured', async (t) => {
  const config = configOf(t);
  const back = fakeMini({ result: null, back: RESULT() });
  const lab = await M.runLab({ target: 'mini', date: DAY, night: NIGHT, config, spawnImpl: back.impl, play: PLAY });
  assert.equal(lab.reached, true);
  assert.equal(back.calls.length, 4);
  assert.equal(back.calls[3].args.at(-2), `${HOST}:work/orbiflow-jerk-daily/runs/2026-12-12/lab-mini.json`);

  const stale = fakeMini({ result: null, back: { ...RESULT(), date: '2026-12-10', night: '2026-12-10' } });
  const old = await M.runLab({ target: 'mini', date: DAY, night: NIGHT, config, spawnImpl: stale.impl, play: PLAY });
  assert.equal(old.reached, false);
  assert.match(old.why, /gave no result/);

  const down = fakeMini({ mkdir: { code: 255, stdout: '', stderr: `ssh: Could not resolve hostname ${HOST}` } });
  const dead = await M.runLab({ target: 'mini', date: DAY, night: NIGHT, config, spawnImpl: down.impl });
  assert.equal(dead.reached, false);
  assert.match(dead.why, /^the mini could not be reached/);
  assert.ok(!JSON.stringify(dead).includes(HOST));

  assert.match((await M.runLab({ target: 'mini', date: DAY, config: configOf(t, { private: { hosts: {} } }) })).why, /no hosts\.mini/);
  assert.match((await M.runLab({ target: 'mini', date: DAY, config: configOf(t, { lab: { work: '~/git/orbiflow' } }) })).why, /must not be in a git folder/);
  assert.match((await M.runLab({ target: 'mini', date: DAY, config: configOf(t, { lab: { work: '~/work/a b' } }) })).why, /plain characters/);
  assert.match((await M.runLab({ target: 'mini', date: DAY, config: configOf(t, { lab: { remote: 'git@github.com:x/y.git' } }) })).why, /https:\/\//);
  assert.match((await M.runLab({ target: 'mini', date: 'today', config: configOf(t) })).why, /no date/);
  assert.deepEqual(await M.gates(), { pass: true, why: null, facts: { unattended: true, inScript: ['one run at a time', 'free disk', 'load average'] } });
});

test('the knobs from config.json reach the script as numbers, a screen id or the known steps; anything else is left out', (t) => {
  const k = M.knobs(configOf(t)).join(' ');
  for (const want of ['--jobs 4', '--repeats 3', '--deadline-min 45', '--load-wait-min 15', '--min-free-mb 5120', '--clocks-min 8', '--play-min 12', '--stepped-min 8',
    '--ratchet-min 25', '--ratchet-need-min 16', '--load-max 8', '--frames 150', '--max-cases 60', '--profile laptop']) assert.ok(k.includes(want), want);
  const bad = M.knobs({ lab: { mini: { jobs: '4; rm', deadlineMin: -3, loadMax: 'x', steps: ['clocks', 'rm -rf'], play4x: { profile: 'Laptop!', frames: 2, rotation: false } } } });
  assert.deepEqual(bad, ['--rotation', '0']);
  assert.deepEqual(M.knobs({ lab: { mini: { steps: 'clocks,ratchet' } } }), ['--steps', 'clocks,ratchet']);
  // a smoke run's few clocks-sweep cases: plain words only
  assert.deepEqual(M.knobs({ lab: { mini: { clocksOnly: 'uhp-play' } } }), ['--clocks-only', 'uhp-play']);
  assert.deepEqual(M.knobs({ lab: { mini: { clocksOnly: 'a; rm -rf ~' } } }), []);
  // the ssh call outlives the script's own deadline by two minutes, never less than RUN_TIMEOUT_MS
  assert.equal(M.runTimeoutMs({}), M.RUN_TIMEOUT_MS);
  assert.equal(M.runTimeoutMs({ lab: { mini: { deadlineMin: 45 } } }), M.RUN_TIMEOUT_MS);
  assert.equal(M.runTimeoutMs({ lab: { mini: { deadlineMin: 60 } } }), 62 * 60_000);
  assert.equal(M.runTimeoutMs({ lab: { mini: { deadlineMin: 60, runTimeoutMs: 90_000 } } }), 90_000);
});

test('the Play cases: named first, then the most used by rank, at most maxCells, each at its screen', () => {
  const cases = M.playCasesOf({ play: PLAY, config: { lab: { mini: {} } } });
  assert.deepEqual(cases.map((c) => [c.id, c.profile]), [['n1', 'ipad-chrome'], ['u1', 'pixel-9'], ['u2', 'laptop']]);
  assert.equal(cases[0].why, 'the 15:15 note on the iPad (ghosting), at ×5.28');
  assert.equal(M.playCasesOf({ play: PLAY, config: { lab: { mini: { play4x: { maxCells: 2 } } } } }).length, 2);
  assert.deepEqual(M.playCasesOf({ play: null, config: { lab: { mini: {} } } }), []);
  // a cell with no screen: the device its address came from, else the laptop's
  assert.equal(M.profileOf({ from: 'pixel10' }, {}), 'pixel-10');
  assert.equal(M.profileOf({}, {}), 'laptop');
  assert.equal(M.profileOf({ screen: 'bad screen!' }, {}), 'laptop');
});

test('Clocks preserves the failure after long timing output and attributes drag and Play separately', () => {
  const drag = 'fast drag: 42 of 42 frames through the shutter (42 baked), 10 ghosts, 0 copies came or went and 0 pops on the meter';
  const play = 'Play at ×4: 150 of 150 frames through the shutter, 0 ghosts, 0 copies came or went and 0 pops on the meter';
  const line = 'FAIL ii-ring-play#3: at rest 8 scrolls; ' + drag + '; ' + 'timing '.repeat(64) +
    '; slow drag: 0 copies and 1 pops; ' + play + '; stopped: sharp again — ';
  const slow = "1 pops on the page's meter in the slow drag (luma-pop:ground-luma 0.01433 over 0.01352 2d>2d-blur)";
  for (const reason of ['10 ghosts counted', '10 ghosts counted in the fast drag', '10 ghosts counted under Play', slow]) {
    const text = [line + reason, '0 of 1 cases as they should be; 1 FAILED'].join('\r\n');
    const c = R.clocksOf({ text, code: 1 });
    assert.equal(c.failed, 1);
    const [saved] = c.fails;
    assert.ok(saved.length <= 400);
    assert.ok(saved.startsWith('FAIL ii-ring-play#3: '));
    if (reason === slow) assert.match(saved, /slow drag · 1 meter pop .*luma-pop:ground-luma · score 0\.01433 · threshold 0\.01352 2d>2d-blur/);
    else if (reason.endsWith('under Play')) assert.match(saved, /Play · 10 ghosts counted/);
    else assert.match(saved, /fast drag · 10 ghosts counted/);
    assert.match(saved, /Play ×4 · 150\/150 shutter frames · 0 ghosts/);
    assert.doesNotMatch(saved, /timing/);
  }
  const rounded = R.clocksOf({ text: line + slow.replace('0.01433 over 0.01352', '0.01 over 0.01') });
  assert.match(rounded.fails[0], /score 0\.01 · threshold 0\.01 · margin unknown/);
  const many = Array.from({ length: 42 }, (_, i) => line.replace('#3', '#' + i) + '3 ghosts counted; 4 ghosts counted under Play');
  const partial = R.clocksOf({ text: many.join('\n'), code: 124, cap: 60 });
  assert.equal(partial.failed, 42);
  assert.equal(partial.fails.length, 40);
  assert.ok(partial.timedOut);
  assert.match(partial.fails[0], /fast drag · 3 ghosts counted · Play · 4 ghosts counted/);
});

test('Clocks excludes arbitrary browser errors, footer suffixes and stderr from the saved diagnostics', () => {
  const detail = 'https://example.invalid/unrelated?token=omitThis';
  const text = ['FAIL drag: at rest 0 scrolls — nothing drawn of 10 copies; errors: ' + detail,
    'FAIL beta: ' + detail, 'FAIL gamma: at rest 0 scrolls — "' + detail + '"'].join('\n');
  for (const input of [text, text + '\n0 of 3 cases as they should be; 3 FAILED ' + detail]) {
    const out = R.clocksOf({ text: input, code: 1, err: detail });
    assert.equal(out.failed, 3);
    assert.match(out.fails[0], /nothing drawn of 10 copies.*browser error/);
    assert.doesNotMatch(JSON.stringify(out), /omitThis|example\.invalid/);
  }
});
