// A build says what tree it was made from, and an old tab says that it is old (QUEUE.md, item 3: 56 or 57 of 150 of his
// notes were spoken at a build that lacked commits already live elsewhere, and one phone ran builds replaced more than
// an hour before in 59 % of its episodes, from two tabs left open).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createBuildWatch, mountBuildWatch, readStamp, stampOf, isNewer, servedAt, STAMP_FILE, LOOK_EVERY_MS, FIRST_LOOK_MS } from '../src/build-watch.js';
import { isLocalDevHost } from '../src/page-meter.js';
import { createSkipLogger } from '../src/skip-log.js';
import { compactReportForStorage } from '../src/skip-log-format.js';
import { buildNameOf, nameInWords, stampCode } from '../tools/build.mjs';
import { readStamp as readStampDaily } from '../tools/jerk-daily/lib/live.mjs';
import { buildIdOf } from '../tools/jerk-daily/lib/builds.mjs';

const GH = 'https://yaroslavvb.github.io/orbiflow/', SS = 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app/';
const T1 = '2026-12-12T17:36:49.290Z', T2 = '2026-12-12T21:05:07.000Z';
const A = stampOf('aaaaaaa', T1), B = stampOf('bbbbbbb', T2);

// ---------------------------------------------------------------- what a build says of itself

test('the stamp tools/build.mjs writes is read by the page, by the daily tool and by the check after a publish, and it is script', () => {
  for (const mark of ['', 'dirty.behind']) for (const on of ['window', 'self']) {
    const build = mark ? 'd50cb03@dirty.behind' : 'd50cb03', code = stampCode({ build, ts: T1, mark }, on);
    const page = `<!doctype html><style>${'a{}'.repeat(40000)}</style><script>if(typeof window!=="undefined"){${code}}else{}`;
    for (const text of [code, page]) {
      assert.deepEqual(readStamp(text), { build, at: Date.parse(T1) });
      assert.deepEqual(readStampDaily(text), { build, buildTs: T1 });
      assert.equal(/__ORBIFLOW_BUILD__\s*=\s*"([^"]+)"/.exec(text)[1], build);      // (tools/telemetry-hosts.mjs)
    }
    const at = {};
    vm.runInNewContext(code, { [on]: at });
    assert.deepEqual([at.__ORBIFLOW_BUILD__, at.__ORBIFLOW_BUILD_TS__, at.__ORBIFLOW_BUILD_MARK__], [build, T1, mark || undefined]);
    assert.equal(buildIdOf(build), 'd50cb03');                                       // (the tools take the commit before the "@")
  }
  assert.equal(readStamp('no stamp'), null);
  assert.equal(readStamp(''), null);
});

test('a build is marked by the tree it was made from: changes no commit has, main\'s commits to the page that it lacks, a commit that is not there yet', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-mark-')), up = path.join(dir, 'up.git'), repo = path.join(dir, 'repo');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com' };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY)$/.test(k)) delete env[k];
  const git = (...a) => execFileSync('git', a, { cwd: repo, env, encoding: 'utf8' }).trim();
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true }); fs.writeFileSync(path.join(repo, file), text); };
  const commit = (file, text) => { put(file, text); git('add', '-A'); git('commit', '-qm', file); };
  try {
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-q', '--bare', up], { env });
    git('init', '-q', '-b', 'main');
    git('remote', 'add', 'origin', up);
    commit('src/page.js', '1');
    commit('docs/index.html', '1');
    git('push', '-q', 'origin', 'main');
    const says = async () => { const n = await buildNameOf(repo); return [n.build.replace(/^[0-9a-f]{7}/, 'SHA'), n.mark]; };
    assert.deepEqual(await says(), ['SHA', '']);
    assert.match(nameInWords(await buildNameOf(repo)), /^build [0-9a-f]{7}$/);
    // what the build itself writes is no change of anybody's, nor is what it does not read
    put('docs/index.html', '2'); put('src/play-cache-data.js', '2'); put('REQUESTS.md', '2');
    assert.deepEqual(await says(), ['SHA', '']);
    // a file of the page changed, and a new one: the page is in no commit
    put('src/page.js', '2');
    assert.deepEqual(await says(), ['SHA@dirty', 'dirty']);
    put('src/new.js', '1');
    assert.match(nameInWords(await buildNameOf(repo)), /^build [0-9a-f]{7}@dirty; made with 2 changes that no commit has \(src\/page\.js, src\/new\.js\)$/);
    // a release: its commit is made, then it is built, then it is pushed. Its name is its commit
    git('add', '-A'); git('commit', '-qm', 'a change');
    assert.deepEqual(await says(), ['SHA', 'unpushed']);
    assert.match(nameInWords(await buildNameOf(repo)), /^build [0-9a-f]{7}; origin\/main does not have its commit yet$/);
    const mine = git('rev-parse', 'HEAD');
    // others have pushed: a commit of the record takes nothing from the page, one to the page does
    git('checkout', '-q', 'origin/main'); commit('REQUESTS.md', '3'); git('push', '-q', 'origin', 'HEAD:main');
    git('checkout', '-q', mine);
    assert.deepEqual(await says(), ['SHA', 'unpushed']);
    git('checkout', '-q', 'origin/main'); commit('src/other.js', '3'); git('push', '-q', 'origin', 'HEAD:main');
    const theirs = git('rev-parse', 'HEAD');
    git('checkout', '-q', mine);
    assert.deepEqual(await says(), ['SHA@behind', 'behind.unpushed']);
    put('src/page.js', '9');
    assert.deepEqual(await says(), ['SHA@dirty.behind', 'dirty.behind.unpushed']);
    git('checkout', '-q', '--', 'src/page.js');
    // an older commit of main's own lacks them too
    git('checkout', '-q', `${theirs}~1`);
    assert.deepEqual(await says(), ['SHA@behind', 'behind']);
    git('checkout', '-q', theirs);
    assert.deepEqual(await says(), ['SHA', '']);
    // no repository, and a page with no commit yet: a build all the same
    const bare = path.join(dir, 'none'); fs.mkdirSync(bare);
    assert.deepEqual((await buildNameOf(bare)).build, 'dev');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an episode carries the build\'s name with its mark, the time it was made, and what the name does not say', () => {
  const keep = new Map(), storage = { getItem: (k) => keep.get(k) ?? null, setItem: (k, v) => { keep.set(k, String(v)); }, removeItem: (k) => { keep.delete(k); } };
  for (const [build, mark] of [['d50cb03', 'unpushed'], ['d50cb03@dirty.behind', 'dirty.behind.unpushed'], ['d50cb03', '']]) {
    let clock = 1000;
    const log = createSkipLogger({
      storage, now: () => clock, hostname: 'yaroslavvb.github.io', protocol: 'https:', origin: 'https://yaroslavvb.github.io', webdriver: false, search: '', hash: '', flushDelayMs: 0, attachLifecycle: false,
      getSync: () => ({ skips: 0, fps: 60, clockHz: 60, by: 'handover', frames: 200, handoverMs: 0.7, slowFrames: 0, events: [] }), getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
      getBuildId: () => build, getBuildTs: () => T1, getBuildMark: () => mark, send: () => {},
    });
    log.recordAction('drag'); clock += 900;
    const e = log.flush('manual');
    assert.deepEqual([e.buildId, e.buildTs, e.buildMark], [build, T1, mark || undefined]);
    assert.deepEqual([compactReportForStorage(e).buildId, compactReportForStorage(e).buildMark], [build, mark || undefined]);
    log.close();
  }
});

// ---------------------------------------------------------------- when another build is newer, and where it is

test('a newer build is another one made later: never an older one, never the same commit built once more', () => {
  assert.equal(isNewer(B, A), true);
  assert.equal(isNewer(A, B), false);                                              // (an old version put back)
  assert.equal(isNewer(A, A), false);
  assert.equal(isNewer(stampOf('aaaaaaa', T2), A), false);
  assert.equal(isNewer(stampOf('aaaaaaa@dirty', T2), stampOf('aaaaaaa@dirty', T1)), true);
  assert.equal(isNewer(stampOf('bbbbbbb', T1), A), false);
  for (const no of [null, stampOf('bbbbbbb', ''), stampOf('', T2), stampOf('bbbbbbb', 'soon')]) assert.equal(isNewer(no, A), false);
  assert.equal(isNewer(B, null), false);
});

test('the newest page stands at the page\'s own address, and on Spacesheep at the root of the frame\'s', () => {
  const table = [
    [`${GH}#k=3333&print=jets`, GH],
    [`${GH}?coi=1#k=3333`, GH],
    [`${GH}index.html#k=3333`, `${GH}index.html`],
    [`${SS}v/84022441a9de/#k=3333`, SS],
    [`${SS}v/84022441a9de/index.html`, `${SS}index.html`],
    [`${SS}#k=3333`, SS],
    ['https://example.com/v/84022441a9de/', 'https://example.com/v/84022441a9de/'],   // (only Spacesheep's means a version by it)
    ['file:///tmp/orbiflow.html#k=3333', ''],
    ['http://192.168.1.20:8080/index.html', ''],       // (a preview for the phone, on the network at home)
    ['about:blank', ''],
    ['', ''],
  ];
  for (const [href, want] of table) assert.equal(servedAt(href), want, href);
});

// ---------------------------------------------------------------- the watch

/** A page at rest in front, with a clock of its own, and a host that serves `live`; its small file may be another build's. */
function tab({ own = A, at = GH, live = A, beside = undefined } = {}) {
  const w = { t: 0, live, beside, asks: [], read: 0, still: true, shown: true, news: [], timers: new Map(), id: 1, broken: '', onChunk: null };
  const text = (s) => stampCode({ build: s.build, ts: new Date(s.at).toISOString() }, 'window');
  const ask = async (url, { signal } = {}) => {
    w.asks.push([Math.round(w.t), url]);
    if (w.broken === 'never') await new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
    if (w.broken === 'offline') throw new TypeError('Failed to fetch');
    if (w.broken === 'gone') return { ok: false, text: async () => 'Not found' };
    if (url.endsWith(STAMP_FILE)) return { ok: true, text: async () => `${text(w.beside || w.live)}\n// the rest of the file` };
    // the page: 130 kB of it, the stamp, and the rest, which nobody needs
    const bytes = new TextEncoder().encode('x'.repeat(130000) + text(w.live) + 'y'.repeat(3.6e6));
    let from = 0;
    return { ok: true, body: { getReader: () => ({
      read: async () => { if (from >= bytes.length) return { done: true }; const value = bytes.subarray(from, (from += 16384)); w.read += value.length; if (w.onChunk) w.onChunk(); return { done: false, value }; },
      cancel: async () => {},
    }) } };
  };
  w.watch = createBuildWatch({
    own, at, still: () => w.still, shown: () => w.shown, onNew: (s) => w.news.push([Math.round(w.t), s.build]), fetch: ask, now: () => w.t,
    setTimeout: (f, ms) => { w.timers.set(w.id, { at: w.t + ms, f }); return w.id++; }, clearTimeout: (id) => w.timers.delete(id),
  });
  const settle = () => new Promise((r) => setImmediate(r));
  w.run = async (ms) => {
    const end = w.t + ms;
    for (;;) {
      await settle(); await settle();
      let id = 0, next = null;
      for (const [k, v] of w.timers) if (v.at <= end && (!next || v.at < next.at)) { id = k; next = v; }
      if (!next) break;
      w.timers.delete(id); w.t = Math.max(w.t, next.at); next.f();
    }
    w.t = end;
    await settle();
  };
  w.asked = (what) => w.asks.filter(([, url]) => url === (what === 'page' ? at : new URL(STAMP_FILE, at).href)).map(([t]) => t);
  return w;
}

test('once a minute at most, the small file alone while nothing is newer; a newer build is told within the minute, once it stands at the page\'s address', async () => {
  for (const at of [GH, SS]) {
    const w = tab({ at });
    assert.equal(w.watch.start(), true);
    await w.run(10 * 60000);
    const seen = w.asked('beside');
    assert.equal(seen[0], FIRST_LOOK_MS);
    assert.equal(seen.length, 10);
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i] - seen[i - 1] >= LOOK_EVERY_MS, `${seen[i] - seen[i - 1]} ms between two looks`);
    assert.equal(w.asked('page').length, 0);
    // a newer one goes live: the small file first, then the page as far as its stamp
    const live = w.t;
    w.live = B;
    await w.run(60500);
    assert.deepEqual(w.news.map((n) => n[1]), ['bbbbbbb']);
    assert.ok(w.news[0][0] - live <= LOOK_EVERY_MS, `${w.news[0][0] - live} ms after it went live`);
    assert.equal(w.asked('page').length, 1);
    assert.ok(w.read < 170000, `${w.read} bytes of the page read`);
    // and then nothing more is asked
    const n = w.asks.length;
    await w.run(10 * 60000);
    assert.equal(w.asks.length, n);
    assert.equal(w.news.length, 1);
  }
});

test('never on a build newer than the served one, and not while the page\'s own address still serves the old page', async () => {
  // an older version was put back
  const back = tab({ own: B, live: A });
  back.watch.start(); await back.run(5 * 60000);
  assert.deepEqual([back.news.length, back.asked('page').length], [0, 0]);
  // the small file is out before the page: a press would load the old page again
  const early = tab({ beside: B });
  early.watch.start(); await early.run(3 * 60000);
  assert.deepEqual([early.news.length, early.asked('page').length], [0, 3]);
  early.live = B; await early.run(60500);
  assert.equal(early.news.length, 1);
});

test('nothing is asked while something moves, with the tab in the back or asleep; it is asked once that is over', async () => {
  const w = tab({ live: B });
  w.still = false;
  w.watch.start(); await w.run(5 * 60000);
  assert.equal(w.asks.length, 0);
  const stopped = w.t;
  w.still = true; await w.run(3000);
  assert.equal(w.news.length, 1);
  assert.ok(w.news[0][0] - stopped <= 2000);

  const h = tab();
  h.watch.start(); await h.run(10000);
  assert.equal(h.asks.length, 1);
  h.shown = false; h.watch.rest();
  await h.run(60 * 60000);
  assert.equal(h.asks.length, 1);
  h.live = B; h.shown = true; h.watch.back(); await h.run(2000);
  assert.equal(h.news.length, 1);
  // a tab put away and taken out again at once is not asked for twice in a minute
  const q = tab();
  q.watch.start(); await q.run(6000);
  for (let i = 0; i < 10; i++) { q.shown = false; q.watch.rest(); await q.run(500); q.shown = true; q.watch.back(); await q.run(3000); }
  assert.equal(q.asks.length, 1);
});

test('a motion that begins meanwhile ends the look, and the word of a newer build waits until it is over', async () => {
  const w = tab({ live: B });
  w.onChunk = () => { w.still = false; };
  w.watch.start(); await w.run(6000);
  assert.deepEqual([w.news.length, w.asked('page').length], [0, 1]);
  assert.ok(w.read <= 16384, `${w.read} bytes read after the hand went down`);
  w.onChunk = null; await w.run(58000); w.still = true; await w.run(4000);
  assert.equal(w.news.length, 1);
  // it was read to the end as the hand went down: nothing more is asked, and it is told at rest
  const late = tab({ live: B });
  late.onChunk = () => { if (late.read > 130000) late.still = false; };
  late.watch.start(); await late.run(6000);
  assert.equal(late.news.length, 0);
  const n = late.asks.length;
  late.onChunk = null; late.still = true; await late.run(3000);
  assert.deepEqual([late.news.length, late.asks.length], [1, n]);
});

test('a host that does not answer, or has no such file, is asked again a minute later', async () => {
  for (const broken of ['offline', 'gone', 'never']) {
    const w = tab({ live: B });
    w.broken = broken;
    w.watch.start(); await w.run(4 * 60000);
    const t = w.asked('beside');
    assert.ok(t.length >= 3 && t.length <= 4 && w.news.length === 0, `${broken}: ${t.join()}`);
    w.broken = ''; await w.run(90000);
    assert.equal(w.news.length, 1, broken);
  }
});

test('the button: hidden until there is a newer build; a press loads it at the address the page has then', async () => {
  const page = (href, over = {}) => {
    const on = {}, u = new URL(href), did = [];
    const btn = { hidden: true, addEventListener: (k, f) => { btn[k] = f; } };
    const location = { href, search: u.search, hash: u.hash, reload: () => did.push(['reload', location.hash]), replace: (to) => did.push(['replace', to]) };
    const win = { __ORBIFLOW_BUILD__: 'aaaaaaa', __ORBIFLOW_BUILD_TS__: T1, location, document: { visibilityState: 'visible', addEventListener: (k, f) => { on[k] = f; } }, ...over };
    const watch = mountBuildWatch({ btn, win, still: () => true, beforeLeave: () => { location.hash = '#k=3333&v=2_0_0'; } });
    if (watch) watch.stop();                                                        // (its clock is the machine's: the watch is tried above)
    return { btn, did, watch };
  };
  const gh = page(`${GH}#k=3333`);
  assert.equal(gh.btn.hidden, true);
  gh.btn.click();
  assert.deepEqual(gh.did, [['reload', '#k=3333&v=2_0_0']]);
  // (Spacesheep's frame shows one version for good: the newest is at its root)
  const ss = page(`${SS}v/84022441a9de/?x=1#k=3333`);
  ss.btn.click();
  assert.deepEqual(ss.did, [['replace', `${SS}?x=1#k=3333&v=2_0_0`]]);
  // a page with no stamp, from a file, or from a local server asks nobody
  assert.equal(page(`${GH}#k=3333`, { __ORBIFLOW_BUILD_TS__: '' }).watch, null);
  assert.equal(page('file:///tmp/orbiflow.html#k=3333').watch, null);
  const btn = { hidden: true, addEventListener() {} };
  for (const href of ['http://127.0.0.1:8080/index.html', 'http://localhost:4173/', 'https://preview.example.ts.net:8443/docs/index.html', 'file:///tmp/orbiflow.html']) {
    const u = new URL(href), location = { href, host: u.host, protocol: u.protocol };
    assert.equal(mountBuildWatch({ btn, isLocal: isLocalDevHost, still: () => true, win: { __ORBIFLOW_BUILD__: 'aaaaaaa', __ORBIFLOW_BUILD_TS__: T1, location, document: {} } }), null, href);
  }
  // where there is no page at all (the units of page-fidelity.js), there is no watch, and nothing breaks
  assert.equal(mountBuildWatch({ btn: null, still: () => true }), null);
  assert.equal(mountBuildWatch({ btn, still: () => true }), null);
});
