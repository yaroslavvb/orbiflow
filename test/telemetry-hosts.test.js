// What tools/telemetry-hosts.mjs judges (his words, Fri 11 Dec 2026: "Make sure that, for both SpaceSheep and
// regular GitHub, the telemetry is being logged"), without a browser: the episodes in a posted body, and the
// verdict on what one live address posted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOSTS, APP, episodesIn, episodesOfBody, verdict, visitPublishedBuild } from '../tools/lib/telemetry-hosts.mjs';

const GH = HOSTS.find((t) => t.host === 'github-pages'), SS = HOSTS.find((t) => t.host === 'spacesheep');
const ep = (t, over = {}) => ({ app: APP, host: t.host, origin: t.origin, buildId: '161e072', reason: 'visit', primaryAction: 'ambient', ...over });
const good = (t) => ({
  state: { build: '161e072', endpoint: 'https://fn-telemetry.mathornament.workers.dev/api/ingest', webdriver: false, origin: t.origin, search: '', hash: '#k=3333&print=jets' },
  episodes: [ep(t), ep(t, { reason: 'burst', primaryAction: 'drag' })], asked: false, beside: '161e072',
});
const fails = (lines) => lines.filter((l) => !l.ok).map((l) => l.what);

const oldPage = () => ({ state: { build: 'c9ab11c' }, skippedBuild: true, errors: [], episodes: [] });
function fakeClock(waitMs) {
  let t = 0;
  return { now: () => t, sleep: async ms => { t += ms; }, waitMs };
}
test('each host reopens stale HTML and judges only the new visit with the same update deadline', async () => {
  for (const t of HOSTS) {
    const clock = fakeClock(330000), deadlines = [];
    const fresh = good(t);
    const result = await visitPublishedBuild(async deadline => {
      deadlines.push(deadline);
      return deadlines.length <= 2 ? oldPage() : fresh;
    }, '161e072', clock);
    assert.deepEqual(deadlines, [330000, 330000, 330000]);
    assert.equal(clock.now(), 15000);
    assert.equal(result, fresh);
    assert.deepEqual(fails(verdict(t, result, { build: '161e072' })), []);
    assert.ok(fails(verdict(t, { ...result, beside: 'c9ab11c' }, { build: '161e072' })).length);
  }
});

test('stale HTML at the deadline fails on its build without blaming untested telemetry', async () => {
  const clock = fakeClock(16000), visits = [];
  const seen = await visitPublishedBuild(async () => { visits.push(clock.now()); return oldPage(); }, '161e072', clock);
  assert.deepEqual(visits, [0, 5000, 15000, 16000]);
  assert.deepEqual(fails(verdict(GH, seen, { build: '161e072' })), ['the page shows build 161e072 (it shows c9ab11c)']);
});

test('any build, a missing stamp, a page error or a real telemetry failure gets just one visit', async () => {
  for (const [build, seen] of [
    ['', good(GH)], ['161e072', { state: null }], ['161e072', { state: { build: '' } }],
    ['161e072', { ...oldPage(), errors: ['bad load'] }], ['161e072', { ...good(SS), episodes: [] }],
  ]) {
    let calls = 0;
    const result = await visitPublishedBuild(async () => { calls++; return seen; }, build, fakeClock(330000));
    assert.equal(calls, 1);
    assert.equal(result, seen);
    if (build) assert.ok(fails(verdict(GH, result, { build })).length);
  }
});

test('a measured drag can report zero error, while a visit, wheel or excluded step cannot stand in for it', () => {
  for (const t of HOSTS) {
    const s = good(t);
    const check = () => fails(verdict(t, s, { requirePan: true })).length;
    const pan = { v: 1, samples: 12, wheelSamples: 0, maxErrorPx: 0 };
    s.episodes[0].diagnostics = { panDrift: pan };
    assert.equal(check(), 1);
    for (const changes of [{ samples: 0, skipped: 12 }, { wheelSamples: 12 }, { maxErrorPx: null }]) {
      s.episodes[1].diagnostics = { panDrift: { ...pan, ...changes } };
      assert.equal(check(), 1);
    }
    s.episodes[1].diagnostics = { panDrift: pan };
    assert.equal(check(), 0);
  }
});

test('the page\'s two hosts are the ones its logger knows', () => {
  assert.deepEqual(HOSTS.map((t) => t.host), ['github-pages', 'spacesheep']);
  assert.equal(new URL(GH.url).origin, GH.origin);
  assert.match(SS.origin, /^https:\/\/[0-9a-f-]{36}\.spacesheep\.app$/);
});

test('the episodes of a posted body: one episode, a batch, and a body that is not JSON', () => {
  assert.equal(episodesIn(ep(GH)).length, 1);
  assert.equal(episodesOfBody(JSON.stringify({ episodes: [ep(GH), ep(GH, { reason: 'burst' })] })).length, 2);
  assert.deepEqual(episodesOfBody('not json'), []);
  assert.deepEqual(episodesOfBody(''), []);
  // an episode's own fields are not searched for more episodes
  assert.equal(episodesIn({ episodes: [{ ...ep(GH), prevView: { app: 'x', host: 'y' } }] }).length, 1);
});

test('a host that reports as Orbiflow passes every line, on both hosts', () => {
  for (const t of HOSTS) {
    const lines = verdict(t, good(t), { build: '161e072' });
    assert.deepEqual(fails(lines), [], t.host);
    assert.ok(lines.length >= 7, t.host);
  }
});

test('each way of not reporting is named', () => {
  const t = SS;
  // the name of the page it came from
  assert.match(fails(verdict(t, { ...good(t), episodes: [ep(t, { app: 'cut', primaryAction: 'drag' })] }, { build: '161e072' })).join('\n'), /each says app orbiflow \(found cut\)/);
  // another host's name, another origin
  const other = fails(verdict(t, { ...good(t), episodes: [ep(GH, { primaryAction: 'drag' })] }, { build: '161e072' })).join('\n');
  assert.match(other, /each says host spacesheep \(found github-pages\)/);
  assert.match(other, /each says origin .*spacesheep\.app \(found https:\/\/yaroslavvb\.github\.io\)/);
  // an older build still served
  const old = fails(verdict(t, { ...good(t), state: { ...good(t).state, build: 'c9ab11c' } }, { build: '161e072' })).join('\n');
  assert.match(old, /the page shows build 161e072 \(it shows c9ab11c\)/);
  // nothing by itself
  assert.match(fails(verdict(t, { ...good(t), asked: true }, {})).join('\n'), /but only when asked/);
  assert.match(fails(verdict(t, { ...good(t), episodes: [] }, {})).join('\n'), /it posted nothing/);
  // asked for in the address, or a browser that still says it is driven: nothing is proved
  assert.equal(fails(verdict(t, { ...good(t), state: { ...good(t).state, hash: '#k=3333&skiplog=on' } }, {})).length, 1);
  assert.match(fails(verdict(t, { ...good(t), state: { ...good(t).state, webdriver: true } }, {})).join('\n'), /nothing is proved/);
  // no stroke among the episodes
  assert.match(fails(verdict(t, { ...good(t), episodes: [ep(t)] }, {})).join('\n'), /a stroke over the picture/);
  // the small file beside the page left behind by the publish, or one from before the build's stamp was in it: no old tab is told
  assert.match(fails(verdict(t, { ...good(t), beside: 'c9ab11c' }, {})).join('\n'), /left open on an older build is told of this one \(.*names build c9ab11c\)/);
  assert.match(fails(verdict(t, { ...good(t), beside: '' }, {})).join('\n'), /names no build/);
  // the page never came up
  assert.deepEqual(fails(verdict(t, { state: null, episodes: [], asked: false }, {})), [`the page never came up at ${t.url}`]);
});

test('both hosts can report no spatial read without substituting a stale image', () => {
  for (const t of HOSTS) {
    const sample = good(t);
    const check = () => fails(verdict(t, sample, { requireImage: true }));
    assert.match(check().join(' '), /missing/);
    for (const e of sample.episodes) e.imageSamples = 0;
    assert.deepEqual(check(), []);
    const first = sample.episodes[0];
    Object.assign(first, { imageSamples: 1, imageSource: 'gpu', imgSharpness: 0, centerSharpness: 0,
      edgeSharpness: 0, centerBlurRatio: 1, lumaMean: 0, lumaStd: 0, flatFrac: 1,
      whiteFrac: 0, blackFrac: 1, seamScore: 0 });
    assert.deepEqual(check(), []);
    delete first.seamScore;
    assert.match(check().join(' '), /missing/);
  }
});

test('both hosts report the skip total since reset and allow a pending or hidden bar', () => {
  for (const t of HOSTS) {
    const sample = good(t);
    const check = () => fails(verdict(t, sample, { requireCounter: true }));
    assert.match(check().join(' '), /missing/);
    for (const e of sample.episodes) {
      e.skips = 1;
      e.totalSkips = 13;
      e.markFace = '59 fps* · 13 skips · 1 pop';
      e.diagnostics = { skipMeter: { mode: 'on', account: 13, canvas: 12, writes: 0, pendingMs: 55 },
        ui: { paintedLine: '60 fps* · 12 skips · 1 pop', pageTimingOnly: true, screenHz: 120, sharpnessGrade: 'sharp' } };
    }
    assert.deepEqual(check(), []);
    const { skipMeter: m, ui } = sample.episodes[0].diagnostics;
    const ep = sample.episodes[0], old = ep.markFace;
    ep.markFace = '59 fps* · 3 hitches · 1 pop';
    Object.assign(ui, { hitches: 3, paintedHitches: 2, paintedLine: '60 fps* · 2 hitches · 1 pop' });
    assert.deepEqual(check(), []);
    ui.paintedLine = ep.markFace;
    assert.ok(check().length, 'a delayed paint has its own hitch reading');
    ep.markFace = old;
    delete ui.hitches;
    delete ui.paintedHitches;
    ui.paintedLine = sample.episodes[0].markFace;
    assert.ok(check().length, 'a pending reading cannot substitute for the last paint');
    delete ui.paintedLine;
    assert.ok(check().length);
    delete m.canvas;
    assert.ok(check().length);
    m.mode = 'off';
    assert.deepEqual(check(), []);
    m.account = 1;
    assert.ok(check().length);
  }
});

test('both hosts include context on every episode even without CPU access', () => {
  for (const t of HOSTS) {
    const sample = good(t);
    const check = () => fails(verdict(t, sample, { requireLoad: true }));
    const make = extra => ({ loadContext: { v: 1, lagSamples: 0, lagLate: 0, longTaskSupported: false, ...extra } });
    sample.episodes[0].diagnostics = make({ cpuStatus: 'blocked' });
    assert.match(check().join(' '), /missing/);
    sample.episodes[1].diagnostics = make({ cpuStatus: 'observed', cpuPeak: 'critical' });
    assert.deepEqual(check(), []);
    sample.episodes[1].diagnostics.loadContext.cpuPeak = 'invalid';
    assert.match(check().join(' '), /missing/);
    sample.episodes[1].diagnostics = make({ cpuStatus: 'unsupported' });
    assert.deepEqual(check(), []);
    delete sample.episodes[1].diagnostics.loadContext.lagSamples;
    assert.match(check().join(' '), /load context/);
  }
});

test('with no build named, the build is not judged', () => {
  const lines = verdict(GH, { ...good(GH), state: { ...good(GH).state, build: 'whatever' }, beside: 'whatever', episodes: [ep(GH, { buildId: 'whatever', primaryAction: 'drag' })] }, {});
  assert.deepEqual(fails(lines), []);
  assert.ok(!lines.some((l) => /(shows|says) build/.test(l.what)));
});

test('browser timing coverage is explicit on both hosts, including an unavailable clock', () => {
  for (const t of HOSTS) {
    const sample = good(t);
    const check = () => fails(verdict(t, sample, { requireProbe: true }));
    assert.match(check().join(' '), /missing/);
    for (const e of sample.episodes) e.stood = { probe: 'unavailable' };
    assert.deepEqual(check(), []);
    sample.episodes[0].stood.probe = 'unknown mode';
    assert.match(check().join(' '), /missing/);
  }
});
