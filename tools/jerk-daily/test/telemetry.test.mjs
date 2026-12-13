// Tests for lib/telemetry.mjs, offline: the export is served by a fake fetch that answers the way the worker does
// (bucketFrom is ts >= ?, bucketTo is ts < ?, sort=ts is newest first), from the synthetic fixture or from episodes
// made here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, dayBounds } from '../lib/day.mjs';
import {
  fetchDay, fetchJson, exportUrl, nextUpper, pageSizeOf, exportHeaders, slim, deviceKey, viewKey, countedSkips, aggregate,
  summarizeExcluded, perDayFile, toJsonl, fromJsonl, normalizeCauseKey, HIDING_TAIL_MS, EXCLUDED_WHY, EXPORT_MAX_LIMIT,
  annotateAttended, basisOf, watched, hasHand, isHandAct, NOT_HAND, ATTENDED_WINDOW_MS, sessionKey, sessionKeyOf,
  otherWindowStats, attendedPart, hostClass, HOSTS, drawingMs, LONG_SPAN_MS,
} from '../lib/telemetry.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
// The repository's config, without the private file in ~/.config. The scoring mechanics here are the same for any page,
// so every episode is the headline page's (app.split 'one'); the split by page is test/pages.test.mjs's.
const loaded = loadConfig(join(ROOT, 'config.json'), join(ROOT, 'fixtures', 'no-such-private-config.json'));
const config = { ...loaded, app: { ...loaded.app, split: 'one' } };
const fixture = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'telemetry-sample.json'), 'utf8'));
const DATE = '2026-12-10';
const rawById = (id) => fixture.episodes.find((e) => e.id === id);
const slims = () => fixture.episodes.map((e) => slim(e, config)).sort((a, b) => a.ts - b.ts);
const withPageSize = (n) => ({ ...config, telemetry: { ...config.telemetry, pageSize: n } });

// ---------------------------------------------------------------------------------------------------------------
// A fake export, as the worker answers it: rows with bucketFrom <= ts < bucketTo, newest first (ts DESC, id DESC),
// `limit` of them after `offset` (which no caller may send). It can be told to ignore the buckets or bucketTo alone,
// to answer oldest first, or to play a script of failures first.

function fakeExport(rows, { ignoreBuckets = false, ignoreTo = false, ascending = false, script = [] } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, headers: init.headers || {} });
    const step = script.shift();
    if (step) {
      if (step.throw) throw step.throw;
      if (step.status) {
        return { status: step.status, ok: false, statusText: step.statusText || '', text: async () => step.body || '',
          headers: { get: (k) => (step.headers || {})[k.toLowerCase()] ?? null } };
      }
      if (step.raw !== undefined) return { status: 200, ok: true, text: async () => step.raw, headers: { get: () => null } };
    }
    const p = new URL(url).searchParams;
    const from = p.has('bucketFrom') ? Number(p.get('bucketFrom')) : -Infinity;
    const to = p.has('bucketTo') && !ignoreTo ? Number(p.get('bucketTo')) : Infinity;
    let list = [...rows()];
    if (!ignoreBuckets) list = list.filter((e) => e.ts >= from && e.ts < to);
    list.sort((a, b) => (ascending ? (a.ts - b.ts) || (a.id - b.id) : (b.ts - a.ts) || (b.id - a.id)));
    const limit = Number(p.get('limit')) || 100, offset = Number(p.get('offset')) || 0;
    const page = list.slice(offset, offset + limit);
    return { status: 200, ok: true, text: async () => JSON.stringify({ exportedAt: 0, total: page.length, episodes: page }), headers: { get: () => null } };
  };
  return { fetchImpl, calls };
}
const noWait = () => { const waits = []; return { waits, sleepImpl: async (ms) => { waits.push(ms); } }; };
const paramsOf = (url) => Object.fromEntries(new URL(url).searchParams);
const tsNewestFirst = fixture.episodes.map((e) => e.ts).sort((a, b) => b - a);

// ---------------------------------------------------------------------------------------------------------------
// exportUrl, nextUpper, fetchJson

test('exportUrl asks for one page with from <= ts < to, newest first, and never an offset', () => {
  assert.equal(exportUrl('https://t.example/', { from: 10, to: 20, limit: 50 }),
    'https://t.example/api/export?format=json&window=all&sort=ts&bucketFrom=10&bucketTo=20&limit=50');
  assert.equal(exportUrl('https://t.example', { to: 20 }), 'https://t.example/api/export?format=json&window=all&sort=ts&bucketTo=20&limit=1000');
  assert.equal(exportUrl('https://t.example', {}), 'https://t.example/api/export?format=json&window=all&sort=ts&limit=1000');
  assert.match(exportUrl('https://t.example', { limit: 5000 }), /limit=1000$/, 'the worker serves at most 1000 a page');
  assert.match(exportUrl('https://t.example', { limit: 0 }), /limit=1$/);
  assert.doesNotMatch(exportUrl('https://t.example', { from: 1, to: 2, limit: 3 }), /offset/);
  assert.equal(EXPORT_MAX_LIMIT, 1000);
});

test('nextUpper: below the last row, so its ms is asked again; refuses oldest-first pages and paging that stalls', () => {
  assert.equal(nextUpper([{ ts: 30 }, { ts: 20 }, { ts: 20 }, { ts: 10 }], 100), 11);
  assert.equal(nextUpper([{ ts: 30 }, { ts: 'x' }, { ts: 10 }]), 11, 'a row without a time is passed over');
  assert.throws(() => nextUpper([{ ts: 10 }, { ts: 30 }], 100), /newest first/);
  assert.throws(() => nextUpper([{ ts: 50 }, { ts: 50 }], 51), /does not advance/, 'a whole page in one ms');
  assert.throws(() => nextUpper([{ ts: 50 }], 40), /does not advance/, 'the worker ignored bucketTo');
  assert.throws(() => nextUpper([{}], 40), /without timestamps/);
});

test('pageSizeOf stays within the worker\'s page; exportHeaders carry the user agent', () => {
  assert.equal(pageSizeOf(withPageSize(5000)), 1000);
  assert.equal(pageSizeOf(withPageSize(10)), 10);
  assert.equal(pageSizeOf({}), 1000);
  assert.deepEqual(exportHeaders(config), { Accept: 'application/json', 'User-Agent': config.telemetry.userAgent });
  assert.deepEqual(exportHeaders({}), { Accept: 'application/json' });
});

test('fetchJson returns the body, and throws a 404 at once with its status', async () => {
  const ok = fakeExport(() => [], { script: [{ raw: '{"a":1}' }] });
  assert.deepEqual(await fetchJson('https://t.example/api/usage', { fetchImpl: ok.fetchImpl, sleepImpl: noWait().sleepImpl }), { a: 1 });
  const missing = fakeExport(() => [], { script: [{ status: 404, statusText: 'Not Found', body: 'no route' }] });
  await assert.rejects(fetchJson('https://t.example/api/usage', { fetchImpl: missing.fetchImpl, sleepImpl: noWait().sleepImpl }),
    (err) => err.status === 404 && /404/.test(err.message) && /api\/usage/.test(err.message));
  assert.equal(missing.calls.length, 1);
});

// ---------------------------------------------------------------------------------------------------------------
// fetchDay

test('fetchDay pages the export down by bucketTo until a short page, never by offset, oldest first', async () => {
  const { fetchImpl, calls } = fakeExport(() => fixture.episodes);
  const got = await fetchDay({ date: DATE, config: withPageSize(10), fetchImpl, sleepImpl: noWait().sleepImpl });
  assert.equal(got.length, 28);
  const { fromMs, toMs } = dayBounds(DATE, config);
  // 28 rows, all at different times: rows 1–10, then 10–19 (each page asks again for the ms of the last one's oldest
  // row), 19–28 (full), then 28 alone (short: done).
  assert.deepEqual(calls.map((c) => Number(paramsOf(c.url).bucketTo)), [toMs, tsNewestFirst[9] + 1, tsNewestFirst[18] + 1, tsNewestFirst[27] + 1]);
  for (const c of calls) {
    const u = new URL(c.url);
    assert.equal(u.origin + u.pathname, `${config.telemetry.base}/api/export`);
    const p = paramsOf(c.url);
    assert.deepEqual(Object.keys(p), ['format', 'window', 'sort', 'bucketFrom', 'bucketTo', 'limit'], 'no offset');
    assert.deepEqual([p.format, p.window, p.sort, p.bucketFrom, p.limit], ['json', 'all', 'ts', String(fromMs), '10']);
    assert.equal(c.headers['User-Agent'], config.telemetry.userAgent);
  }
  for (let i = 1; i < got.length; i++) assert.ok(got[i - 1].ts <= got[i].ts, 'sorted by ts ascending');
  assert.equal(new Set(got.map((e) => e.id)).size, 28);
});

test('fetchDay never asks for more than the worker serves in a page', async () => {
  const { fetchImpl, calls } = fakeExport(() => fixture.episodes);
  await fetchDay({ date: DATE, config: withPageSize(5000), fetchImpl, sleepImpl: noWait().sleepImpl });
  assert.equal(paramsOf(calls[0].url).limit, '1000');
  assert.equal(calls.length, 1);
});

test('fetchDay keeps every row that shares a page\'s last ms, each once', async () => {
  const { fromMs } = dayBounds(DATE, config);
  const at = (id, min) => ({ ...fixture.episodes[0], id, ts: fromMs + min * 60000 });
  // newest first: 9, 8, 7, then three rows in one ms (ids 4–6), then 3, 2, 1. Pages of 4 end inside the three.
  const rows = [at(1, 10), at(2, 20), at(3, 30), at(4, 40), at(5, 40), at(6, 40), at(7, 70), at(8, 80), at(9, 90)];
  const { fetchImpl, calls } = fakeExport(() => rows);
  const got = await fetchDay({ date: DATE, config: withPageSize(4), fetchImpl, sleepImpl: noWait().sleepImpl });
  assert.deepEqual(got.map((e) => e.id), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(calls.length, 3, '9 8 7 6 | 6 5 4 3 | 3 2 1');
});

test('fetchDay: rows arriving while it pages do not move the pages (an offset would repeat rows)', async () => {
  let rows = [...fixture.episodes];
  const newest = Math.max(...rows.map((e) => e.ts));
  const late = [1, 2, 3].map((k) => ({ ...fixture.episodes[0], id: 990000 + k, ts: newest + k * 1000 }));
  const { fetchImpl } = fakeExport(() => rows);
  let served = 0, n = 0;
  const wrapped = async (url, init) => {
    const res = await fetchImpl(url, init);
    const body = await res.text();
    served += JSON.parse(body).episodes.length;
    if (n++ === 0) rows = [...late, ...rows];
    return { ...res, text: async () => body };
  };
  const got = await fetchDay({ date: DATE, config: withPageSize(10), fetchImpl: wrapped, sleepImpl: noWait().sleepImpl });
  assert.equal(served, 31, 'four pages: 10, 10, 10, 1 (each repeats the row of the last one\'s ms)');
  assert.equal(got.length, 28, 'the late rows are newer than the first page: the next run has them');
  assert.deepEqual(new Set(got.map((e) => e.id)), new Set(fixture.episodes.map((e) => e.id)), 'none of the day\'s rows missed');
});

test('fetchDay drops rows outside his day when the server does not filter them', async () => {
  const { fromMs, toMs } = dayBounds(DATE, config);
  const before = { ...fixture.episodes[0], id: 1, ts: fromMs - 1 }, after = { ...fixture.episodes[0], id: 2, ts: toMs };
  const edge = { ...fixture.episodes[0], id: 3, ts: fromMs };
  const { fetchImpl } = fakeExport(() => [...fixture.episodes, before, after, edge], { ignoreBuckets: true });
  const got = await fetchDay({ date: DATE, config: withPageSize(50), fetchImpl, sleepImpl: noWait().sleepImpl });
  const ids = new Set(got.map((e) => e.id));
  assert.equal(got.length, 29);
  assert.ok(ids.has(3) && !ids.has(1) && !ids.has(2), '03:00 belongs to the day, 03:00 next morning does not');
});

test('fetchDay retries network errors, 5xx and an unreadable body with backoff, then succeeds', async () => {
  const { waits, sleepImpl } = noWait();
  const { fetchImpl, calls } = fakeExport(() => fixture.episodes, {
    script: [{ throw: new TypeError('fetch failed') }, { status: 503, statusText: 'Service Unavailable' }, { raw: '<html>oops' }],
  });
  const got = await fetchDay({ date: DATE, config: withPageSize(50), fetchImpl, sleepImpl });
  assert.equal(got.length, 28);
  assert.equal(calls.length, 4);
  assert.deepEqual(waits, [2000, 6000, 18000]);
});

test('fetchDay throws with the status on a 4xx, at once', async () => {
  const { fetchImpl, calls } = fakeExport(() => [], { script: [{ status: 403, statusText: 'Forbidden', body: 'error code: 1010' }] });
  await assert.rejects(
    fetchDay({ date: DATE, config, fetchImpl, sleepImpl: noWait().sleepImpl }),
    (err) => err.status === 403 && /403/.test(err.message) && /1010/.test(err.message) && /api\/export/.test(err.message),
  );
  assert.equal(calls.length, 1, 'no retry on 4xx');
});

test('fetchDay gives up after 3 retries on 5xx and says the status', async () => {
  const { waits, sleepImpl } = noWait();
  const script = Array.from({ length: 4 }, () => ({ status: 500, statusText: 'Internal Server Error' }));
  const { fetchImpl, calls } = fakeExport(() => [], { script });
  await assert.rejects(fetchDay({ date: DATE, config, fetchImpl, sleepImpl }), (err) => err.status === 500 && /after 4 attempts/.test(err.message) && /500/.test(err.message));
  assert.equal(calls.length, 4);
  assert.deepEqual(waits, [2000, 6000, 18000]);
});

test('fetchDay waits as long as a 429 asks (up to a minute) and retries it', async () => {
  const { waits, sleepImpl } = noWait();
  const { fetchImpl } = fakeExport(() => fixture.episodes, { script: [{ status: 429, headers: { 'retry-after': '30' } }] });
  const got = await fetchDay({ date: DATE, config: withPageSize(50), fetchImpl, sleepImpl });
  assert.equal(got.length, 28);
  assert.deepEqual(waits, [30000]);
});

test('fetchDay treats a fetch that returns nothing as a failure to retry', async () => {
  const { waits, sleepImpl } = noWait();
  let n = 0;
  const fetchImpl = async () => (n++ === 0 ? undefined : { status: 200, ok: true, text: async () => JSON.stringify({ episodes: [] }) });
  assert.deepEqual(await fetchDay({ date: DATE, config, fetchImpl, sleepImpl }), []);
  assert.deepEqual(waits, [2000]);
});

test('fetchDay refuses an answer without episodes, paging that does not advance, and an oldest-first answer', async () => {
  const bad = fakeExport(() => [], { script: [{ raw: JSON.stringify({ error: 'nope' }) }] });
  await assert.rejects(fetchDay({ date: DATE, config, fetchImpl: bad.fetchImpl, sleepImpl: noWait().sleepImpl }), /without an episodes list/);
  const stuck = fakeExport(() => fixture.episodes, { ignoreTo: true });
  await assert.rejects(fetchDay({ date: DATE, config: withPageSize(10), fetchImpl: stuck.fetchImpl, sleepImpl: noWait().sleepImpl }), /does not advance/);
  const { fromMs } = dayBounds(DATE, config);
  const oneMs = Array.from({ length: 10 }, (_, i) => ({ ...fixture.episodes[0], id: 1 + i, ts: fromMs + 1000 }));
  const crowd = fakeExport(() => oneMs);
  await assert.rejects(fetchDay({ date: DATE, config: withPageSize(10), fetchImpl: crowd.fetchImpl, sleepImpl: noWait().sleepImpl }), /does not advance/);
  const asc = fakeExport(() => fixture.episodes, { ascending: true });
  await assert.rejects(fetchDay({ date: DATE, config: withPageSize(10), fetchImpl: asc.fetchImpl, sleepImpl: noWait().sleepImpl }), /newest first/);
  await assert.rejects(fetchDay({ date: '12/10/2026', config, fetchImpl: bad.fetchImpl }), /YYYY-MM-DD/);
});

// ---------------------------------------------------------------------------------------------------------------
// deviceKey and viewKey

test('deviceKey tags his five devices by label and viewport, everything else as other', () => {
  const k = (dev, vp) => deviceKey({ deviceLabel: dev, vp }, config);
  assert.equal(k('macOS 26 · Chrome 158 · M5 Max', '1705x1082'), 'm5');
  assert.equal(k('macOS 27 · Chrome 158 · M4', '1440x900'), 'mini');
  assert.equal(k('macOS 27 · Chrome 158 · M4 Pro', '1440x900'), 'other', 'the mini rule is anchored at the end');
  assert.equal(k('iPad · Chrome 158 · GPU', '1376x894'), 'ipad');
  assert.equal(k('iPad · Chrome 158 · GPU', '1376x836'), 'ipad');
  assert.equal(k('iPad · Safari 27.2 · GPU', '1376x900'), 'ipad');
  assert.equal(k('iPad · Chrome 158 · GPU', '1032x1290'), 'ipad', 'portrait');
  assert.equal(k('iPad · Safari 26.1 · GPU', '1366x950'), 'other', 'an older iPad reports 1366');
  assert.equal(k('iPad · Chrome 158 · GPU', '1024x704'), 'other', 'or 1024');
  assert.equal(k('iPad · Chrome 158 · GPU', ''), 'other', 'no viewport, no iPad Pro');
  assert.equal(k('Pixel 10 Pro XL · Chrome 158 · PowerVR D-Series DXT-48-1536', '443x771'), 'pixel10');
  assert.equal(k('Pixel 9 Pro XL · Chrome 158 · Mali-G715', '448x875'), 'pixel9');
  // other people's machines of the same families, seen in the export of 6–11 Dec 2026, are not his devices
  assert.equal(k('macOS 26 · Chrome 158 · M5', '1117x758'), 'other', 'a plain M5 is not the M5 Max');
  assert.equal(k('macOS 27 · Chromium 159 · M5 Pro', '2350x1356'), 'other', 'nor an M5 Pro');
  assert.equal(k('Pixel 10 Pro · Chromium 158 · PowerVR D-Series DXT-48-1536', '411x780'), 'other', 'a Pixel 10 Pro is not his Pro XL');
  assert.equal(k('Pixel 9 Pro · Chromium 158 · Mali-G715', '426x812'), 'other', 'nor a Pixel 9 Pro');
  assert.equal(k('Pixel 8 Pro · Chromium 158 · Mali-G715', '448x875'), 'other', 'the same viewport on another phone');
  assert.equal(k('Windows 19 · Chrome 158 · NVIDIA GeForce RTX 5080', '1920x945'), 'other');
  assert.equal(k('', '1705x1082'), 'other');
  assert.equal(deviceKey({}, config), 'other');
});

test('deviceKey: the first matching device wins, an alias does not hide the automatic name, slim input works', () => {
  const cfg = { devices: [
    { key: 'big', match: { dev: 'Tab', vpAny: [1376] } },
    { key: 'anyTab', match: { dev: 'Tab' } },
    { key: 'never', match: { dev: 'Tab' } },
  ] };
  assert.equal(deviceKey({ deviceLabel: 'Tab X', vp: '1376x800' }, cfg), 'big');
  assert.equal(deviceKey({ deviceLabel: 'Tab X', vp: '800x600' }, cfg), 'anyTab');
  assert.equal(deviceKey({ deviceLabel: 'My laptop', deviceName: 'macOS 26 · Chrome 158 · M5 Max', vp: '1705x1082' }, config), 'm5');
  assert.equal(deviceKey({ deviceLabel: 'My laptop', device: { autoName: 'macOS 26 · Chrome 158 · M5 Max' } }, config), 'm5');
  assert.equal(deviceKey({ dev: 'iPad · Chrome 158 · GPU', vp: '1376x894' }, config), 'ipad');
  assert.equal(deviceKey({ deviceLabel: 'anything' }, {}), 'other', 'no devices configured');
});

test('viewKey joins sig, print and chart, leaving out what is missing', () => {
  assert.equal(viewKey({ sig: '23∞', print: 'chain', chart: 'disc' }), '23∞ · chain · disc');
  assert.equal(viewKey({ sig: '23∞', chart: 'disc' }), '23∞ · disc');
  assert.equal(viewKey({ sig: '', print: 'jets', chart: null }), 'jets');
  assert.equal(viewKey({}), '');
});

// ---------------------------------------------------------------------------------------------------------------
// slim

test('slim keeps the contract\'s fields and the evidence countedSkips and annotateAttended read', () => {
  const s = slim(rawById(900102), config); // the M5 burst on 3333 with three skips
  for (const k of ['id', 'ts', 'pt', 'dur', 'dev', 'devId', 'devKey', 'app', 'host', 'build', 'sig', 'print', 'chart', 'view', 'zoom',
    'mode', 'act', 'acts', 'frames', 'skips', 'counted', 'pops', 'popKinds', 'by', 'hz', 'drawHz', 'skipBy', 'causes', 'hoMax',
    'delayMax', 'fid', 'ghost', 'ghostGrade', 'anom', 'reason', 'focused', 'url', 'vp', 'hidden', 'sleep', 'tailSkips',
    'sess', 'framed', 'playing']) {
    assert.ok(k in s, `slim has ${k}`);
  }
  assert.equal(s.pt, '2026-12-10 08:41');
  assert.equal(s.devKey, 'm5');
  assert.equal(s.view, '3333 · jets · disc');
  assert.deepEqual([s.frames, s.skips, s.counted], [912, 3, 3]);
  assert.deepEqual(s.causes, { gpu: 2, handover: 1 });
  assert.deepEqual(s.skipBy, { gpuBackpressure: 2, cpuJs: 1 }, 'zero entries left out');
  assert.deepEqual(s.popKinds, { 'visual-jump': 1 });
  assert.equal(s.focused, true);
  assert.equal(s.url, 'k=3333&p=01a.a23&c=2.5_0_0&print=jets&z=1.05');
  assert.equal(s.ghostGrade, 'mild');
  assert.equal(typeof s.hoMax, 'number');
  assert.deepEqual([s.framed, s.playing], [false, false]);
  assert.doesNotThrow(() => JSON.stringify(s));
});

test('slim: a session key in place of the session id; framed and playing', () => {
  const s = slim(rawById(900102), config);
  assert.match(s.sess, /^s[0-9a-f]{12}$/);
  assert.equal(s.sess, sessionKeyOf('ses_fixture_m5'));
  assert.equal(slim(rawById(900103), config).sess, s.sess, 'one page session, one key');
  assert.notEqual(slim(rawById(900113), config).sess, s.sess);
  assert.doesNotMatch(JSON.stringify(slims()), /ses_fixture/, 'no session id in a slim episode');
  assert.equal(slim({ ...rawById(900102), sess: 'skept' }, config).sess, 'skept', 'a slim episode slimmed again keeps its key');
  assert.equal(slim(rawById(900108), config).framed, true, 'inside spacesheep\'s frame');
  assert.equal(slim(rawById(900103), config).playing, true);
  assert.equal(slim({}, config).sess, '');
});

test('slim: old cause texts are put in the page\'s words; worst sharpness; unknown focus is null', () => {
  const p = slim(rawById(900105), config); // a flush on a print change, cause sent as "GPU 23.4 ms"
  assert.deepEqual(p.causes, { gpu: 1 });
  assert.equal(p.url, 'k=24i&p=01a&c=1.2_0_0&print=jets&ch=uhp', 'the address of the view being left, not the new print');
  const ipad = slim(rawById(900115), config);
  assert.equal(ipad.fid, 'soft', 'fidWorstGrade over fidGrade');
  assert.equal(slim({ fidGradeReported: false, fidWorstGrade: 'sharp' }, config).fid, '', 'ignore the legacy JSON default');
  assert.deepEqual(ipad.anom, ['severe-ghosting']);
  assert.deepEqual(ipad.popKinds, { 'flicker-pop': 1, 'visual-jump': 1 });
  assert.equal(slim(rawById(900106), config).focused, null, 'a build that sent no ui');
  assert.equal(normalizeCauseKey('GPU 22.6 ms'), 'gpu');
  assert.equal(normalizeCauseKey('the picture came late'), 'shown-held');
  assert.equal(normalizeCauseKey('handed over 9.1 ms after the frame\'s time'), 'handover');
  assert.equal(normalizeCauseKey('something new'), 'something new');
});

test('slim counts the skips of the last second before the page was hidden or closed', () => {
  const hid = slim(rawById(900107), config); // M5, hidden after 7 s: skips at 2.1 s and 6.65 s
  assert.equal(hid.hidden, true);
  assert.equal(hid.focused, false);
  assert.equal(hid.tailSkips, 1);
  assert.equal(hid.counted, 1);
  const closed = slim(rawById(900117), config); // iPad, closed after 4 s: skips at 3.2, 3.6, 3.9 s
  assert.equal(closed.tailSkips, 3);
  assert.equal(closed.counted, 0);
  const burst = slim(rawById(900102), config);
  assert.equal(burst.tailSkips, 0, 'only an episode that ended hidden or closed has a tail');
  assert.equal(HIDING_TAIL_MS, 1000);
});

// ---------------------------------------------------------------------------------------------------------------
// countedSkips

test('countedSkips: everything the page counted, focused or not, except the listed reasons', () => {
  const base = { app: 'cut', host: 'github-pages', skips: 5, frames: 600, reason: 'burst', focused: true };
  assert.deepEqual(countedSkips(base, config), { counted: 5, apart: {}, whole: null });
  assert.equal(countedSkips({ ...base, focused: false }, config).counted, 5, 'unfocused counts');
  assert.equal(countedSkips({ ...base, focused: null, by: 'clock' }, config).counted, 5, 'the frame clock alone counts');
  assert.equal(countedSkips({ ...base, causes: { screen: 2 } }, config).counted, 5, 'the display\'s own count');
  assert.deepEqual(countedSkips({ ...base, app: 'simple' }, config), { counted: 0, apart: { 'other-app': 5 }, whole: 'other-app' });
  assert.equal(countedSkips({ ...base, app: 'simple' }).counted, 5, 'no config: no app rule');
  assert.equal(countedSkips({ ...base, host: 'local' }, config).whole, 'local');
  assert.equal(countedSkips({ ...base, sleep: true }, config).whole, 'asleep');
  assert.equal(countedSkips({ ...base, reason: 'idle-sleep' }, config).whole, 'asleep', 'an older line without `sleep`');
  assert.deepEqual(countedSkips({ ...base, reason: 'hidden', hidden: true, tailSkips: 2 }, config), { counted: 3, apart: { hiding: 2 }, whole: null });
  assert.deepEqual(countedSkips({ ...base, skips: 1, tailSkips: 4 }, config), { counted: 0, apart: { hiding: 1 }, whole: null }, 'never more than its skips');
  assert.deepEqual(countedSkips({ ...base, skips: 0, sleep: true }, config), { counted: 0, apart: { asleep: 0 }, whole: 'asleep' });
  assert.deepEqual(countedSkips({}, config), { counted: 0, apart: {}, whole: null });
  for (const why of ['other-app', 'local', 'asleep', 'hiding']) assert.ok(EXCLUDED_WHY[why], `words for ${why}`);
});

// ---------------------------------------------------------------------------------------------------------------
// Attended and unattended, on episodes made here (slim shape; 09:00 on the fixture's day, his time)

const T0 = dayBounds(DATE, config).fromMs + 6 * 3600000;
let autoId = 1;
function mk(o = {}) {
  const act = o.act ?? '';
  const ep = {
    id: o.id ?? autoId++, ts: T0 + Math.round((o.min ?? 0) * 60000), dur: o.dur ?? 10000,
    dev: o.dev ?? 'macOS 26 · Chrome 158 · M5 Max', devId: o.devId ?? 'dev_fixture_m5', devKey: o.devKey ?? 'm5', vp: '',
    app: 'cut', host: o.host ?? 'github-pages', build: o.build ?? 'b1d0a11',
    sig: o.sig ?? '3333', print: o.print ?? 'jets', chart: o.chart ?? 'disc', view: '',
    act, acts: o.acts ?? (act ? [act] : []),
    frames: o.frames ?? 600, skips: o.skips ?? 0, counted: 0, pops: 0, popKinds: {},
    by: o.by ?? 'handover', skipBy: {}, causes: {}, anom: o.anom ?? [], reason: o.reason ?? 'burst',
    focused: o.focused === undefined ? true : o.focused, framed: !!o.framed, hidden: !!o.hidden, sleep: false, tailSkips: 0,
    sess: o.sess ?? 'sA', playing: !!o.playing, url: o.url ?? '',
  };
  if (o.attended !== undefined) ep.attended = o.attended;
  ep.view = viewKey(ep);
  ep.counted = countedSkips(ep, config).counted;
  return ep;
}
const flags = (eps) => Object.fromEntries(eps.map((e) => [e.id, e.attended]));

test('annotateAttended: a hand action keeps its page session attended for under a minute', () => {
  const eps = [
    mk({ id: 1, min: 0, act: 'drag' }),
    mk({ id: 2, min: 0.5, act: 'play' }),
    mk({ id: 3, min: 59 / 60, act: 'ambient' }), // 59 seconds after the drag's flush: still attended
    mk({ id: 4, min: 1, act: 'ambient' }), // one second more: not
    mk({ id: 5, min: 0.25, act: 'ambient', sess: 'sB' }), // another window of the page: its own session, no hand of its own
    mk({ id: 6, min: 9, act: 'zoom' }),
    mk({ id: 7, min: 9.5, act: '' }),
  ];
  const out = annotateAttended(eps, config);
  assert.equal(out, eps, 'the same array, the same objects');
  assert.deepEqual(eps.map((e) => [e.id, e.hand, e.attended]),
    [[1, true, true], [2, false, true], [3, false, true], [4, false, false], [5, false, false], [6, true, true], [7, false, true]]);
  assert.equal(ATTENDED_WINDOW_MS, 60000);
});

test('annotateAttended: order does not matter, a later hand action does not reach back; windowMs', () => {
  const make = () => [mk({ id: 1, min: 0, act: 'ambient' }), mk({ id: 2, min: 1, act: 'drag' }), mk({ id: 3, min: 1.5, act: 'play' })];
  const inOrder = annotateAttended(make());
  const reversed = annotateAttended(make().reverse());
  assert.deepEqual(flags(inOrder), { 1: false, 2: true, 3: true });
  assert.deepEqual(flags(reversed), flags(inOrder));
  assert.deepEqual(flags(annotateAttended(make(), null, { windowMs: 20000 })), { 1: false, 2: true, 3: false });
  assert.deepEqual(annotateAttended([]), []);
  assert.deepEqual(annotateAttended(null), []);
});

test('annotateAttended: a session\'s hand action carries across 03:00 when the minutes before the day are passed too', () => {
  const { fromMs } = dayBounds(DATE, config);
  const before = { ...mk({ id: 1, act: 'drag' }), ts: fromMs - 20000 };
  const after = { ...mk({ id: 2, act: 'ambient' }), ts: fromMs + 20000 };
  const day = annotateAttended([before, after]).filter((e) => e.ts >= fromMs);
  assert.deepEqual(flags(day), { 2: true });
  const agg = aggregate(day, config, { date: DATE });
  assert.equal(agg.devices.m5.attended.episodes, 1, 'aggregate keeps the flags it is given');
  assert.equal(aggregate([{ ...after }].map(({ attended, hand, ...e }) => e), config, { date: DATE }).devices.m5.attended.episodes, 0,
    'annotated alone, the 03:00:20 episode has no hand action before it');
});

test('hand actions: in the episode\'s act or its acts list; the page\'s own acts are not', () => {
  for (const act of NOT_HAND) assert.equal(isHandAct(act), false, `${JSON.stringify(act)} is not a hand action`);
  for (const act of ['drag', 'turn', 'surface-drag', 'surface-turn', 'zoom', 'zoom-pinch', 'wheel', 'paint', 'slide', 'visc',
    'multiscale', 'unfold', 'zip', 'book-step', 'decompose', 'print-menu', 'catalog', 'tab', 'centre', 'marks', 'info',
    'fullscreen', 'views-note', 'dead-click', 'an-act-added-later']) {
    assert.equal(isHandAct(act), true, `${act} is a hand action`);
  }
  assert.equal(isHandAct(undefined), false);
  assert.equal(isHandAct(' drag '), true);
  assert.equal(hasHand({ act: 'play', acts: ['play', 'drag'] }), true, 'a drag during Play');
  assert.equal(hasHand({ act: 'ambient', acts: ['ambient', 'print-menu'] }), true);
  assert.equal(hasHand({ act: 'play', acts: ['play'] }), false);
  assert.equal(hasHand({}), false);
  const eps = annotateAttended([mk({ id: 1, act: 'play', acts: ['play', 'drag'] }), mk({ id: 2, min: 0.1, act: 'play' })]);
  assert.deepEqual(eps.map((e) => [e.hand, e.attended]), [[true, true], [false, true]]);
});

test('watched: an unfocused page counts when framed in spacesheep or flushed on its way out', () => {
  assert.equal(watched({ focused: true }), true);
  assert.equal(watched({ focused: null }), true, 'a build that sent no ui');
  assert.equal(watched({}), true);
  assert.equal(watched({ focused: false }), false, 'drawing while another window had the focus');
  assert.equal(watched({ focused: false, framed: true }), true);
  assert.equal(watched({ focused: false, hidden: true }), true);
  assert.equal(watched({ focused: false, reason: 'pagehide' }), true);
  assert.equal(watched({ focused: false, reason: 'hidden' }), true);
  const eps = annotateAttended([
    mk({ id: 1, min: 0, act: 'drag', focused: false }),
    mk({ id: 2, min: 0.1, act: 'ambient', focused: false, framed: true }),
    mk({ id: 3, min: 0.2, act: 'ambient', focused: false, hidden: true, reason: 'hidden' }),
    mk({ id: 4, min: 0.3, act: 'ambient', focused: false }),
    mk({ id: 5, min: 0.4, act: 'ambient', focused: null }),
  ]);
  assert.deepEqual(flags(eps), { 1: false, 2: true, 3: true, 4: false, 5: true }, 'the unfocused drag still opens the window');
});

test('sessionKey groups by the session key, else the raw id, else the device; sessionKeyOf hides the id', () => {
  const k = sessionKeyOf('ses_fixture_m5_a');
  assert.match(k, /^s[0-9a-f]{12}$/);
  assert.equal(sessionKeyOf('ses_fixture_m5_a'), k);
  assert.notEqual(sessionKeyOf('ses_fixture_m5_b'), k);
  assert.ok(!k.includes('fixture'));
  assert.equal(sessionKeyOf(''), '');
  assert.equal(sessionKeyOf(null), '');
  assert.equal(sessionKey({ sess: 'sX', sessionId: 'raw' }), 'sX');
  assert.equal(sessionKey({ sessionId: 'raw' }), 'raw');
  assert.equal(sessionKey({ devId: 'dev_fixture_1', devKey: 'm5' }), 'dev:dev_fixture_1');
  assert.equal(sessionKey({ devKey: 'm5' }), 'dev:m5');
  // episodes without a session on one device share a window
  const eps = annotateAttended([{ ...mk({ id: 1, act: 'drag' }), sess: '' }, { ...mk({ id: 2, min: 0.1 }), sess: '' }]);
  assert.deepEqual(flags(eps), { 1: true, 2: true });
});

test('basisOf: shown when the browser said what reached the screen, else handover (the frame clock with it)', () => {
  assert.equal(basisOf({ by: 'shown' }), 'shown');
  assert.equal(basisOf({ by: 'SHOWN' }), 'shown');
  assert.equal(basisOf({ by: 'handover' }), 'handover');
  assert.equal(basisOf({ by: 'clock' }), 'handover');
  assert.equal(basisOf({}), 'handover');
  assert.equal(basisOf(null), 'handover');
});

// ---------------------------------------------------------------------------------------------------------------
// aggregate, on episodes made here

test('aggregate: the score is the attended rate; unattended apart; allPer1k has everything counted', () => {
  const eps = [
    mk({ id: 1, min: 0, act: 'drag', frames: 1000, skips: 10 }),
    mk({ id: 2, min: 0.5, act: 'play', frames: 1000, skips: 0 }),
    mk({ id: 3, min: 30, act: 'play', frames: 8000, skips: 4 }), // left playing
  ];
  const d = aggregate(eps, config, { date: DATE }).devices.m5;
  assert.equal(d.per1k, 5);
  assert.deepEqual(d.attended, { episodes: 2, frames: 2000, skips: 10, per1k: 5 });
  assert.deepEqual(d.unattended, { episodes: 1, frames: 8000, skips: 4, per1k: 0.5 });
  assert.deepEqual([d.episodes, d.frames, d.skips, d.allPer1k], [3, 10000, 14, 1.4]);
  assert.equal(d.basis, 'handover');
  assert.equal(d.otherBasis, null);
  assert.equal(d.smoothPct, 50, 'one of the two attended episodes drew without a counted skip');
  assert.deepEqual(d.attendedSplit, {
    hand: { episodes: 1, frames: 1000, skips: 10, per1k: 10 }, play: { episodes: 1, frames: 1000, skips: 0, per1k: 0 },
    other: { episodes: 0, frames: 0, skips: 0, per1k: null },
  }, 'under his hand apart from Play');
  assert.equal(eps[0].attended, undefined, 'aggregate annotates copies, not its input');
});

test('the same session id cannot carry activity across devices or pages, or count sleep', () => {
  const eps = [
    mk({ id: 1, act: 'pan' }),
    mk({ id: 2, min: 0.25, devId: 'other-fixture' }),
    { ...mk({ id: 3, min: 0.25 }), app: 'orbiflow' },
    { ...mk({ id: 4, min: 0.25 }), sleep: true },
  ];
  assert.deepEqual(flags(annotateAttended(eps)), { 1: true, 2: false, 3: false, 4: false });
});

test('during use only, count blur by drawn episodes with a grade and on the scored basis', () => {
  const eps = [
    { ...mk({ act: 'pan', frames: 162, skips: 19 }), fid: 'blurry' },
    { ...mk({ min: 0.25, act: 'play' }), fid: 'soft' },
    { ...mk({ min: 0.5 }), fid: 'sharp' },
    { ...mk({ min: 0.6 }), fid: 'unknown' },
    { ...mk({ min: 0.7, frames: 0 }), fid: 'blurry' },
    { ...mk({ min: 0.75, by: 'shown', frames: 2 }), fid: 'blurry' },
    { ...mk({ min: 1, act: 'play', frames: 10000 }), fid: 'blurry' },
  ];
  const d = aggregate(eps, config, { date: DATE }).devices.m5;
  assert.deepEqual(d.attendedQuality, { gradedEpisodes: 3, blurryEpisodes: 1, softEpisodes: 1 });
  assert.equal(d.unattended.frames, 10000);
});

test('attendedPart: under his hand, Play, or the rest', () => {
  assert.equal(attendedPart({ act: 'drag' }), 'hand');
  assert.equal(attendedPart({ act: 'play', acts: ['play', 'zoom'] }), 'hand', 'a zoom during Play');
  assert.equal(attendedPart({ act: 'play' }), 'play');
  assert.equal(attendedPart({ act: 'play-gen' }), 'play');
  assert.equal(attendedPart({ act: '', playing: true }), 'play');
  assert.equal(attendedPart({ act: 'ambient' }), 'other');
  assert.equal(attendedPart({ act: 'tab-return' }), 'other');
  assert.equal(attendedPart({ act: 'drag', hand: false }), 'other', 'annotateAttended\'s own `hand` wins');
});

test('aggregate: one basis per rate, the one with the most attended frames; the other reported apart', () => {
  const px = { devKey: 'pixel10', dev: 'Pixel 10 Pro XL · Chrome 158 · PowerVR D-Series DXT-48-1536', devId: 'dev_fixture_p10', sess: 'sP' };
  const eps = [
    mk({ ...px, id: 1, min: 0, act: 'drag', by: 'shown', frames: 2000, skips: 30 }),
    mk({ ...px, id: 2, min: 1, act: 'drag', by: 'handover', frames: 1000, skips: 2 }),
    mk({ ...px, id: 3, min: 60, act: 'play', by: 'handover', frames: 5000, skips: 5 }),
  ];
  const d = aggregate(eps, config, { date: DATE }).devices.pixel10;
  assert.equal(d.basis, 'shown', 'more frames on handover, but fewer attended');
  assert.equal(d.per1k, 15);
  assert.deepEqual(d.attended, { episodes: 1, frames: 2000, skips: 30, per1k: 15 });
  assert.deepEqual(d.unattended, { episodes: 0, frames: 0, skips: 0, per1k: null });
  assert.deepEqual(d.otherBasis, {
    basis: 'handover', episodes: 2, frames: 6000, skips: 7, per1k: 1.17,
    attended: { episodes: 1, frames: 1000, skips: 2, per1k: 2 }, unattended: { episodes: 1, frames: 5000, skips: 5, per1k: 1 },
  });
  assert.deepEqual([d.skips, d.allPer1k], [37, 4.63], 'everything counted, both bases');
  assert.deepEqual(d.worstViews.map((v) => [v.view, v.frames, v.skips]), [['3333 · jets · disc', 2000, 30]], 'views on the basis only');
  const tie = aggregate([mk({ id: 1, act: 'drag', by: 'shown' }), mk({ id: 2, min: 1, act: 'drag', by: 'handover' })], config, { date: DATE });
  assert.equal(tie.devices.m5.basis, 'handover', 'a tie goes to handover');
});

test('aggregate: buildsBySkips, the most counted skips first, over the attended episodes', () => {
  const eps = [
    mk({ id: 1, min: 0, act: 'drag', build: 'bbbbbbb', frames: 1000, skips: 2 }),
    mk({ id: 2, min: 1, act: 'drag', build: 'aaaaaaa', frames: 3000, skips: 9 }),
    mk({ id: 3, min: 2, act: 'drag', build: 'ccccccc', frames: 500, skips: 2 }),
    mk({ id: 4, min: 3, act: 'drag', build: 'ddddddd', frames: 800, skips: 0 }),
    mk({ id: 5, min: 40, act: 'play', build: 'eeeeeee', frames: 9000, skips: 50 }), // unattended
  ];
  const d = aggregate(eps, config, { date: DATE }).devices.m5;
  assert.deepEqual(d.buildsBySkips.map((b) => [b.build, b.skips, b.frames]),
    [['aaaaaaa', 9, 3000], ['bbbbbbb', 2, 1000], ['ccccccc', 2, 500], ['ddddddd', 0, 800]]);
  assert.deepEqual(d.buildsBySkips[0], { build: 'aaaaaaa', episodes: 1, frames: 3000, skips: 9, per1k: 3 });
  assert.equal(d.buildStats.eeeeeee.skips, 50, 'buildStats keeps everything counted');
});

test('hostClass: GitHub Pages, spacesheep or other, from the page\'s host field or an address', () => {
  assert.deepEqual(HOSTS, ['pages', 'spacesheep', 'other']);
  assert.equal(hostClass({ host: 'github-pages' }), 'pages');
  assert.equal(hostClass({ host: 'spacesheep' }), 'spacesheep');
  assert.equal(hostClass({ host: 'local' }), 'other');
  assert.equal(hostClass({}), 'other');
  assert.equal(hostClass({ host: 'someone.github.io' }), 'pages');
  assert.equal(hostClass({ host: '', pageUrl: 'https://someone.github.io/repo/page.html#k=3333' }), 'pages');
  assert.equal(hostClass({ pageUrl: 'https://spacesheep.dev/@someone/a-page' }), 'spacesheep');
  assert.equal(hostClass({ origin: 'https://abc123.spacesheep.app' }), 'spacesheep');
  assert.equal(hostClass({ host: 'notgithub.io.example.com' }), 'other');
  assert.equal(hostClass({ host: 'spacesheep.dev.example.com' }), 'other');
});

test('aggregate: byHost parts the attended episodes by the copy that drew them; the score stays over both', () => {
  const eps = [
    mk({ id: 1, min: 0, act: 'drag', host: 'github-pages', frames: 3000, skips: 3 }),
    mk({ id: 2, min: 1, act: 'drag', host: 'spacesheep', frames: 1000, skips: 20, sess: 'sB' }),
    mk({ id: 3, min: 2, act: 'drag', host: 'a-mirror', frames: 500, skips: 0, sess: 'sC' }),
    mk({ id: 5, min: 3, act: 'drag', host: 'local', frames: 700, skips: 7, sess: 'sE' }),   // a lab run: set apart, in no host
    mk({ id: 4, min: 40, act: 'play', host: 'spacesheep', frames: 9000, skips: 90, sess: 'sD' }), // unattended
  ];
  const d = aggregate(eps, config, { date: DATE }).devices.m5;
  assert.deepEqual(Object.keys(d.byHost), ['pages', 'spacesheep', 'other', 'sameBuild']);
  assert.deepEqual(d.byHost.pages, { episodes: 1, frames: 3000, skips: 3, per1k: 1, topBuild: { build: 'b1d0a11', share: 1 } });
  assert.deepEqual(d.byHost.spacesheep, { episodes: 1, frames: 1000, skips: 20, per1k: 20, topBuild: { build: 'b1d0a11', share: 1 } });
  assert.deepEqual(d.byHost.sameBuild, [{ build: 'b1d0a11', pages: { frames: 3000, skips: 3, per1k: 1 }, spacesheep: { frames: 1000, skips: 20, per1k: 20 } }],
    'the same build on both hosts, each with 600 frames or more: the hosts compared alone');
  assert.equal(d.byHost.other.frames, 500);
  assert.equal(d.attended.frames, 4500, 'the halves add up to the attended episodes');
  assert.equal(d.per1k, 5.11, 'the score is over both hosts: 23 skips in 4,500 attended frames');
  const none = aggregate([mk({ id: 9, min: 40, act: 'play', frames: 600, skips: 1 })], config, { date: DATE }).devices.m5;
  assert.deepEqual(none.byHost.pages, { episodes: 0, frames: 0, skips: 0, per1k: null, topBuild: null }, 'seen only unattended: empty halves');
  assert.deepEqual(none.byHost.sameBuild, []);
});

test('aggregate: byHost says which build each host mostly ran, and compares a build only where both hosts drew 600 frames of it', () => {
  const eps = [
    mk({ id: 1, min: 0, act: 'drag', host: 'github-pages', build: 'aaaaaaa', frames: 2000, skips: 20 }),
    mk({ id: 2, min: 1, act: 'drag', host: 'github-pages', build: 'bbbbbbb', frames: 700, skips: 7 }),
    mk({ id: 3, min: 2, act: 'drag', host: 'spacesheep', build: 'ccccccc', frames: 3000, skips: 240, sess: 'sB' }),
    mk({ id: 4, min: 3, act: 'drag', host: 'spacesheep', build: 'bbbbbbb', frames: 500, skips: 20, sess: 'sB' }),
  ];
  const b = aggregate(eps, config, { date: DATE }).devices.m5.byHost;
  assert.deepEqual(b.pages.topBuild, { build: 'aaaaaaa', share: 0.741 });
  assert.deepEqual(b.spacesheep.topBuild, { build: 'ccccccc', share: 0.857 });
  assert.deepEqual(b.sameBuild, [], 'bbbbbbb drew 500 frames on spacesheep: under 600, not compared');
  const low = aggregate(eps, { ...config, hostSplit: { minFrames: 400 } }, { date: DATE }).devices.m5.byHost;
  assert.deepEqual(low.sameBuild.map((x) => [x.build, x.pages.per1k, x.spacesheep.per1k]), [['bbbbbbb', 10, 40]], 'config.hostSplit.minFrames sets the floor');
});

test('aggregate: otherWindow, the frames drawn while another window of the page drew', () => {
  const eps = [
    mk({ id: 1, min: 1, dur: 60000, act: 'drag', frames: 3600, skips: 36, sess: 'sA' }), // 09:00:00–09:01:00
    mk({ id: 2, min: 1.5, dur: 60000, act: 'ambient', focused: false, frames: 3000, skips: 3, sess: 'sB' }), // 09:00:30–09:01:30
    mk({ id: 3, min: 6, dur: 60000, act: 'drag', frames: 3600, skips: 0, sess: 'sA' }), // 09:05–09:06, alone
    mk({ id: 4, min: 5.75, dur: 30000, act: 'ambient', frames: 300, skips: 0, sess: 'sM', devKey: 'mini', dev: 'macOS 27 · Chrome 158 · M4' }),
  ];
  const agg = aggregate(eps, config, { date: DATE });
  assert.deepEqual(agg.devices.m5.otherWindow, {
    share: 0.647, frames: 10200, framesWith: 6600, skipsWith: 39, per1kWith: 5.91, per1kAlone: 0,
    attended: { share: 0.5, frames: 7200, framesWith: 3600, skipsWith: 36, per1kWith: 10, per1kAlone: 0 },
  });
  assert.equal(agg.devices.mini.otherWindow.share, 0, 'another device\'s window is not another window of this one');
  const spans = [
    { start: 0, end: 10, sess: 'a', frames: 100, skips: 1, att: true, basis: 'handover' },
    { start: 5, end: 15, sess: 'a', frames: 100, skips: 1, att: true, basis: 'handover' },
    { start: 15, end: 20, sess: 'b', frames: 100, skips: 1, att: true, basis: 'handover' },
  ];
  assert.equal(otherWindowStats(spans, 'handover').share, 0, 'one session overlapping itself, and spans that only touch');
  const two = otherWindowStats([...spans, { start: 12, end: 18, sess: 'c', frames: 100, skips: 4, att: false, basis: 'shown' }], 'handover');
  assert.deepEqual([two.share, two.framesWith, two.frames], [0.667, 200, 300], 'marked by another basis\'s window, counted on its own');
  assert.equal(otherWindowStats([], 'handover').share, null);
});

test('drawingMs: a long episode that drew under a frame a second counts its frames at 60 a second', () => {
  assert.equal(LONG_SPAN_MS, 600000);
  assert.equal(drawingMs({ dur: 60000, frames: 10 }), 60000, 'short: its dur, however few its frames');
  assert.equal(drawingMs({ dur: 3_600_000, frames: 7200 }), 3_600_000, 'long and drawing two frames a second: its dur');
  assert.equal(drawingMs({ dur: 64_152_000, frames: 292 }), (292 * 1000) / 60, '17.8 h for 292 frames: 4.9 s of drawing');
  assert.equal(drawingMs({ dur: 0, frames: 30 }), 0);
  assert.equal(drawingMs({ frames: 30 }), 0);
  assert.equal(drawingMs({ dur: 700_000, frames: 0 }), 0);
});

test('aggregate: an episode left hidden for hours spans its drawing time, in the time left running and in otherWindow', () => {
  const eps = [
    mk({ id: 1, min: 0, dur: 60000, act: 'drag', frames: 3600, skips: 36, sess: 'sA' }),                       // 08:59–09:00
    // flushed at 12:00 after 3 h: 298 frames, so 5 s of drawing (11:59:55–12:00), not 09:00–12:00
    mk({ id: 2, min: 180, dur: 3 * 3_600_000, act: 'ambient', focused: false, frames: 298, skips: 2, sess: 'sB' }),
    mk({ id: 3, min: 60, dur: 60000, act: 'drag', frames: 3600, skips: 0, sess: 'sA' }),                        // 09:59–10:00, alone
  ];
  const agg = aggregate(eps, config, { date: DATE });
  assert.equal(agg.devices.m5.otherWindow.share, 0, 'the 3-hour wall-clock span would overlap episode 3');
  assert.equal(agg.devices.m5.unattendedMs, Math.round((298 * 1000) / 60), 'left running for 5 s, not 3 h');
});

test('aggregate: a device seen only unattended has no score, and its views are not ranked', () => {
  const eps = [mk({ id: 1, act: 'play', frames: 5000, skips: 10, devKey: 'pixel9', dev: 'Pixel 9 Pro XL · Chrome 158 · Mali-G715', by: 'shown', sess: 'sQ' })];
  const agg = aggregate(eps, config, { date: DATE });
  const d = agg.devices.pixel9;
  assert.deepEqual([d.per1k, d.allPer1k, d.smoothPct, d.basis], [null, 2, null, 'shown']);
  assert.deepEqual(d.worstViews, []);
  assert.deepEqual(d.buildsBySkips, []);
  assert.deepEqual(agg.views, []);
  assert.deepEqual(agg.totals.unattended, { episodes: 1, frames: 5000, skips: 10 });
});

// ---------------------------------------------------------------------------------------------------------------
// aggregate, on the fixture's day

test('aggregate: the day\'s totals and what was left out, with reasons', () => {
  const agg = aggregate(slims(), config, { date: DATE });
  assert.equal(agg.date, DATE);
  assert.equal(agg.episodes, 28);
  assert.equal(agg.attendedWindowMs, 60000);
  assert.deepEqual(agg.totals, {
    episodes: 28, frames: 31158, skips: 72, counted: 60, apart: 12,
    attended: { episodes: 4, frames: 3912, skips: 27 }, unattended: { episodes: 21, frames: 22926, skips: 33 },
  });
  assert.deepEqual(agg.builds, { b1d0a11: 23, b1d0a07: 2 });
  assert.deepEqual(Object.keys(agg.excluded).sort(), ['asleep', 'hiding', 'local', 'other-app']);
  assert.deepEqual(
    Object.fromEntries(Object.entries(agg.excluded).map(([k, x]) => [k, [x.episodes, x.frames, x.skips, x.devices]])),
    { hiding: [3, 0, 6, { m5: 1, ipad: 3, pixel10: 2 }], asleep: [1, 3600, 1, { m5: 1 }], local: [1, 600, 4, { m5: 4 }], 'other-app': [1, 120, 1, { m5: 1 }] },
  );
  for (const [why, x] of Object.entries(agg.excluded)) assert.equal(x.label, EXCLUDED_WHY[why]);
  const skipsIn = Object.values(agg.devices).reduce((s, d) => s + d.skips, 0);
  assert.equal(skipsIn, agg.totals.counted, 'device skips are the counted ones');
  assert.equal(skipsIn + Object.values(agg.excluded).reduce((s, x) => s + x.skips, 0), agg.totals.skips, 'nothing silently dropped');
  const halves = Object.values(agg.devices).reduce((s, d) => s + d.attended.skips + d.unattended.skips + (d.otherBasis?.skips || 0), 0);
  assert.equal(halves, agg.totals.counted, 'attended and unattended add up to the counted skips');
  assert.equal(aggregate(slims(), config).date, DATE, 'the date most episodes fall in, 01:30 next morning included');
});

test('aggregate: per device, the attended rate, its halves, smooth share, worst views, builds, culprits', () => {
  const { devices } = aggregate(slims(), config, { date: DATE });
  assert.deepEqual(Object.keys(devices), ['m5', 'mini', 'ipad', 'pixel10', 'pixel9', 'other'], 'config order, then other');
  const m5 = devices.m5;
  assert.equal(m5.label, 'M5 Max laptop');
  // attended: the 08:41 and 08:44 drags. Play two minutes after the first is now outside the window.
  assert.deepEqual([m5.episodes, m5.frames, m5.skips, m5.allSkips, m5.per1k, m5.allPer1k], [9, 10658, 6, 7, 2.48, 0.56]);
  assert.deepEqual(m5.attended, { episodes: 2, frames: 1612, skips: 4, per1k: 2.48 });
  assert.deepEqual(m5.unattended, { episodes: 7, frames: 9046, skips: 2, per1k: 0.22 });
  assert.deepEqual([m5.basis, m5.otherBasis], ['handover', null]);
  assert.deepEqual([m5.pops, m5.popsPer1k, m5.smoothPct], [1, 0.09, 0]);
  assert.deepEqual(m5.culprits, { cpuJs: 2, gpuBackpressure: 3, inputCadence: 1 }, 'a cadence anomaly without a skip is not a culprit');
  assert.deepEqual(m5.causes, { gpu: 3, handover: 2, 'drag-cadence': 1 });
  assert.deepEqual(m5.apart, { hiding: 1 });
  assert.deepEqual(m5.worstViews.map((v) => [v.view, v.frames, v.skips, v.per1k]), [['3333 · jets · disc', 1612, 4, 2.48]]);
  assert.equal(m5.worstViews[0].url, 'k=3333&p=01a.a23&c=2.5_0_0&print=jets&z=1.05');
  assert.deepEqual(m5.buildsBySkips, [{ build: 'b1d0a11', episodes: 2, frames: 1612, skips: 4, per1k: 2.48 }]);
  assert.deepEqual(m5.otherWindow.share, 0);
  assert.deepEqual(m5.hosts, { 'github-pages': 8, spacesheep: 1 });
  assert.deepEqual(m5.builds, { b1d0a11: 8, b1d0a07: 1 });
  assert.deepEqual(m5.buildStats.b1d0a07, { episodes: 1, frames: 840, skips: 0, per1k: 0 });
  assert.equal(m5.firstSeen, '2026-12-10 08:41');
  assert.equal(m5.lastSeen, '2026-12-11 01:30');
  assert.equal(m5.lastBuild, 'b1d0a11');
  const ipad = devices.ipad;
  assert.deepEqual([ipad.episodes, ipad.frames, ipad.skips, ipad.per1k, ipad.allPer1k, ipad.smoothPct], [5, 6130, 15, 6, 2.45, 0]);
  assert.deepEqual(ipad.attended, { episodes: 1, frames: 1500, skips: 9, per1k: 6 });
  assert.deepEqual(ipad.culprits, { cpuJs: 3, gpuBackpressure: 8, unattributed: 4 });
  assert.deepEqual(ipad.seenAs, { 'iPad · Chrome 158 · GPU': 4, 'iPad · Safari 27.2 · GPU': 1 });
  const p10 = devices.pixel10;
  assert.deepEqual([p10.skips, p10.per1k, p10.allPer1k, p10.basis, p10.apart], [23, 17.5, 7.85, 'shown', { hiding: 2 }]);
  assert.deepEqual(p10.unattended, { episodes: 3, frames: 2130, skips: 9, per1k: 4.23 });
  const p9 = devices.pixel9;
  assert.deepEqual([p9.skips, p9.per1k, p9.allPer1k, p9.basis], [6, null, 1.6, 'shown'], 'Play only: no score');
  assert.deepEqual(p9.unattended, { episodes: 3, frames: 3750, skips: 6, per1k: 1.6 });
  assert.deepEqual([devices.mini.skips, devices.mini.per1k, devices.mini.allPer1k], [1, null, 0.73]);
  assert.equal(devices.other.label, 'Other devices');
  for (const d of Object.values(devices)) {
    assert.equal(Object.values(d.culprits).reduce((s, n) => s + n, 0), d.skips, `${d.label}: culprits add up to the skips`);
    assert.equal(Object.values(d.causes).reduce((s, n) => s + n, 0), d.skips, `${d.label}: causes add up to the skips`);
  }
});

test('aggregate: views by attended frames on his devices, each needing minFrames on one of them, top N', () => {
  const agg = aggregate(slims(), config, { date: DATE });
  assert.deepEqual(agg.views.map((v) => [v.view, v.frames]), [
    ['3333 · jets · disc', 1612], ['4*2 · jets · plane', 1500], ['22∞ · jets · ring', 800],
  ], 'views drawn only unwatched (the flow left on, Play alone) are not ranked');
  const v = agg.views[0];
  assert.deepEqual(Object.keys(v.perDevice), ['m5']);
  assert.deepEqual(v.perDevice.m5, {
    episodes: 2, frames: 1612, skips: 4, per1k: 2.48, pops: 1, popsPer1k: 0.62, url: 'k=3333&p=01a.a23&c=2.5_0_0&print=jets&z=1.05',
    basis: 'handover', unattended: { episodes: 4, frames: 6536, skips: 0, per1k: 0 },
  });
  assert.equal(agg.views[2].perDevice.pixel10.basis, 'shown');
  const two = aggregate(slims(), { ...config, views: { minFrames: 600, top: 2 } }, { date: DATE });
  assert.deepEqual(two.views.map((x) => x.view), ['3333 · jets · disc', '4*2 · jets · plane']);
  const strict = aggregate(slims(), { ...config, views: { minFrames: 1500, top: 24 } }, { date: DATE });
  assert.deepEqual(strict.views.map((x) => x.view), ['3333 · jets · disc', '4*2 · jets · plane']);
});

test('aggregate: a device with no episode is absent; no frames gives null rates; empty input', () => {
  const only = slims().filter((s) => s.devKey === 'pixel9');
  const agg = aggregate(only, config, { date: DATE });
  assert.deepEqual(Object.keys(agg.devices), ['pixel9']);
  const zero = aggregate([{ ...only[0], frames: 0, skips: 0, counted: 0 }], config, { date: DATE });
  assert.equal(zero.devices.pixel9.per1k, null);
  assert.equal(zero.devices.pixel9.allPer1k, null);
  assert.equal(zero.devices.pixel9.smoothPct, null);
  const empty = aggregate([], config, { date: DATE });
  assert.deepEqual([empty.episodes, empty.devices, empty.views, empty.excluded, empty.builds], [0, {}, [], {}, {}]);
  assert.equal(aggregate([], config).date, null);
});

test('aggregate gives the same answer from telemetry.jsonl read back, annotated or not', () => {
  const s = slims();
  const back = fromJsonl(toJsonl(s));
  assert.deepEqual(back, s);
  assert.deepEqual(aggregate(back, config, { date: DATE }), aggregate(s, config, { date: DATE }));
  const annotated = annotateAttended(slims(), config);
  assert.deepEqual(aggregate(fromJsonl(toJsonl(annotated)), config, { date: DATE }), aggregate(s, config, { date: DATE }));
  assert.equal(toJsonl([]), '');
  assert.equal(toJsonl(s).split('\n').length, s.length + 1);
});

// ---------------------------------------------------------------------------------------------------------------
// Words and paths

test('summarizeExcluded: one sentence per reason, the most skips first', () => {
  const lines = summarizeExcluded(aggregate(slims(), config, { date: DATE }).excluded, config);
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^Not counted: 6 skips in 3 episodes \(M5 1, iPad 3, Pixel 10 2\): the last second before the page was hidden or closed/);
  assert.match(lines[1], /^Not counted: 4 skips in 1 episode, 600 frames \(M5 4\): a local copy/);
  assert.match(lines[2], /3,600 frames \(M5 1\): the page had put itself to sleep/);
  assert.match(lines[3], /another app/);
  assert.deepEqual(summarizeExcluded({}), []);
  assert.deepEqual(summarizeExcluded(null), []);
  assert.match(summarizeExcluded({ hiding: { episodes: 1, frames: 0, skips: 1, devices: { m5: 1 } } })[0], /\(m5 1\)/, 'keys without config');
});

test('perDayFile is days/<date>/telemetry.jsonl under the data folder', () => {
  assert.equal(perDayFile(DATE, { dataDir: '/data/jd' }), join('/data/jd', 'days', DATE, 'telemetry.jsonl'));
  assert.equal(perDayFile(DATE, config), join(config.dataDir, 'days', DATE, 'telemetry.jsonl'));
  assert.ok(!perDayFile(DATE, { data: '~/x' }).startsWith('~'), '~ expanded');
});

test('the fixture is synthetic', () => {
  const text = readFileSync(join(ROOT, 'fixtures', 'telemetry-sample.json'), 'utf8');
  assert.doesNotMatch(text, /clientIp|clientLocation|\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b(?!:8934)/, 'no addresses besides the loopback lab port');
  for (const e of fixture.episodes) {
    assert.match(e.deviceId, /^dev_fixture_/);
    assert.match(e.sessionId, /^ses_fixture_/);
  }
});
