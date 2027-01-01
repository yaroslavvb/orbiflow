import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { createWorkerHandler } from '../src/worker.js';
import { createSkipLogger } from '../../src/skip-log.js';
import { createFidelityTracker } from '../../src/fidelity.js';
import { createJetMotion, PICTURE_BYTES, PICTURE_COUNT } from '../../src/jet-motion.js';
import { aggregate, slim } from '../../tools/jerk-daily/lib/telemetry.mjs';
import { wheelEvidence } from '../../tools/jerk-daily/lib/wheel.mjs';
import { buildSummary, buildSwipeCorpus, buildSwipesReport } from '../src/stats.js';
import { COMPACT_EPISODE_SELECT } from '../src/stats-episodes.js';
import { sanitizeGeneratorMarks, sanitizeGhostShutter } from '../src/stats-ingest.js';
import { sanitizeJetMotion } from '../src/jet-motion.js';
import { querySummaryFromDb, querySwipesFromDb } from '../src/sql-queries.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');

/** Tiny async D1-compatible adapter backed by Node's built-in node:sqlite DatabaseSync. */
function createD1Adapter(sqliteDb) {
  const wrapStmt = (sql, bound = []) => ({
    bind(...args) {
      return wrapStmt(
        sql,
        args.map((v) => (v === undefined ? null : v))
      );
    },
    async run() {
      const info = sqliteDb.prepare(sql).run(...bound);
      return {
        success: true,
        meta: {
          last_row_id: Number(info.lastInsertRowid || 0),
          changes: Number(info.changes || 0),
        },
      };
    },
    async first(col) {
      const stmt = sqliteDb.prepare(sql);
      if (typeof stmt.columns === 'function') {
        const colCount = stmt.columns().length;
        if (colCount > 100) {
          throw new Error(`D1 SQLITE_LIMIT_COLUMN exceeded: ${colCount} columns (> 100) in ${sql.slice(0, 120)}`);
        }
      }
      const row = stmt.get(...bound);
      if (!row) return null;
      return col ? row[col] : { ...row };
    },
    async all() {
      const stmt = sqliteDb.prepare(sql);
      if (typeof stmt.columns === 'function') {
        const colCount = stmt.columns().length;
        if (colCount > 100) {
          throw new Error(`D1 SQLITE_LIMIT_COLUMN exceeded: ${colCount} columns (> 100) in ${sql.slice(0, 120)}`);
        }
      }
      const rows = stmt.all(...bound);
      return {
        success: true,
        results: rows.map((r) => ({ ...r })),
      };
    },
  });

  return {
    prepare(sql) {
      assert.ok(Buffer.byteLength(sql) <= 100000, 'D1 statement length ' + Buffer.byteLength(sql));
      return wrapStmt(sql);
    },
    async batch(stmts) {
      sqliteDb.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) {
          out.push(await s.run());
        }
        sqliteDb.exec('COMMIT');
        return out;
      } catch (err) {
        sqliteDb.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql) {
      sqliteDb.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
}

// (deleting records and renaming a device take a key: a test that does either sends it, unless it says keyed: false)
const TEST_WRITE_KEY = 'unit-test-write-key-40c1';
const TEST_WRITE_KEY_SHA256 = createHash('sha256').update(TEST_WRITE_KEY).digest('hex');

function makeTestEnv(fixedNow = 1796600000000, extraEnv = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const DB = createD1Adapter(sqlite);
  const worker = createWorkerHandler({ now: () => fixedNow });
  const env = { DB, ...extraEnv };
  return { sqlite, DB, worker, env, now: fixedNow };
}

async function callApi(worker, env, pathAndQuery, { keyed = true, ...init } = {}) {
  const req = new Request(`https://fn-telemetry.test${pathAndQuery}`, init);
  if (keyed && /^(DELETE|PATCH)$/.test(req.method)) {
    req.headers.set('X-Telemetry-Key', TEST_WRITE_KEY);
    return worker.fetch(req, { WRITE_KEY_SHA256: TEST_WRITE_KEY_SHA256, ...env });
  }
  return worker.fetch(req, env);
}

const visitor = (now, i) => JSON.stringify({
  app: 'orbiflow', deviceId: 'visitor-' + i, sessionId: 'tab-' + i, sealId: 'seal-' + i,
  ts: now, reason: 'burst', sig: '222222', kind: 'H', chart: 'uhp', print: 'chain',
  frames: 17, pops: 1, skips: 2, durationMs: 290, primaryAction: 'drag',
  swipes: [{ op: 'drag', target: 'pattern', t: 5, dt: 90, x0: 0.1, y0: 0.25, x1: 0.6, y1: 0.7, dist: 0.7 }],
});

test('one producer and seven skips survive a real logger body, the compact API and the daily report', async () => {
  const { worker, env, now } = makeTestEnv();
  const sync = { frames: 0, skips: 0, clockHz: 60, events: [] };
  const sent = [];
  const logger = createSkipLogger({
    hostname: 'yaroslavvb.github.io', defaultEndpoint: 'https://fn-telemetry.test/api/ingest',
    now: () => now - 1000, attachLifecycle: false, flushDelayMs: 0, batchDelayMs: 0,
    getView: () => ({ sig: '442', kind: 'E', chart: 'plane', print: 'scrolls' }),
    getSync: () => sync, getSyncWindowMax: () => ({ skips: 7, causeCounts: { gpu: 1, clock: 2 } }),
    send: (_, body) => sent.push(body),
  });
  try {
    logger.recordAction('wheel');
    sync.frames = 72;
    sync.skips = 7;
    logger.flush('manual');
  } finally { logger.close(); }
  assert.equal(sent.length, 1);
  const response = await callApi(worker, env, '/api/ingest', { method: 'POST', body: sent[0] });
  assert.equal((await response.json()).inserted, 1);
  const [row] = (await (await callApi(worker, env, '/api/episodes?compact=1')).json()).episodes;
  const config = { app: { split: 'one' } };
  const ep = slim(row, config);
  const day = aggregate([ep], config).devices[ep.devKey];
  assert.equal(ep.producer, 'human');
  assert.equal(day.skips, 7);
  assert.equal(day.causes.unknown, 4);
  const wire = JSON.parse(sent[0]);
  for (const parts of [wire.causes, wire.diagnostics.skipBreakdown, row.causes, row.skipBreakdown, day.causes, day.culprits]) {
    assert.equal(Object.values(parts).reduce((a, b) => a + b, 0), 7);
  }
});

test('producer validation rejects machine traffic before any episode, swipe or geography is saved', async () => {
  const { sqlite, worker, env, now } = makeTestEnv();
  const human = { ...JSON.parse(visitor(now, 1)), producer: 'human' };
  const legacy = JSON.parse(visitor(now - 1000, 2));
  for (const path of ['/api/ingest', '/log']) {
    for (const body of [
      { ...human, producer: 'agent' }, { ...human, producer: 'lab' }, { ...human, producer: 'other' },
      { ...human, diagnostics: { producer: 'agent' } },
      { producer: 'lab', episodes: [legacy] },
      { episodes: [human, { ...legacy, producer: 'agent' }] },
    ]) {
      const request = new Request('https://fn-telemetry.test' + path, {
        method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': '198.51.100.10' },
      });
      Object.defineProperty(request, 'cf', { value: { city: 'Seattle', regionCode: 'WA', country: 'US' } });
      const response = await worker.fetch(request, env);
      assert.equal(response.status, 400);
      assert.match((await response.json()).error, /producer/);
    }
  }
  for (const table of ['episodes', 'swipes', 'ip_geo']) {
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0, table);
  }
  const res = await callApi(worker, env, '/log', { method: 'POST', body: JSON.stringify({ episodes: [human, legacy] }) });
  const { ids } = await res.json();
  assert.equal(ids.length, 2);
  const read = async url => (await callApi(worker, env, url)).json();
  for (const url of ['/api/episodes?compact=1', '/api/export', '/agent.json']) {
    const data = await read(url);
    const rows = data.episodes || data.recentSkippedEpisodes;
    assert.equal(rows.find(ep => ep.id === ids[0]).producer, 'human', url);
    assert.equal(rows.find(ep => ep.id === ids[1]).producer, undefined, url);
  }
  assert.equal((await read('/api/episodes/' + ids[0])).diagnostics.producer, 'human');
  assert.equal((await read('/api/episodes/' + ids[1])).producer, undefined);
});

test('ingest pressure: 100 simultaneous visitors wait and retry without losing their episodes or swipes', async () => {
  const { sqlite, DB, now } = makeTestEnv();
  let clock = now;
  const worker = createWorkerHandler({ now: () => clock });
  // One in-memory SQLite writer, like one D1 database. All 100 HTTP
  // calls enter the Worker concurrently. Only its SQL batches queue here.
  let sql = Promise.resolve(), batches = 0;
  const env = { DB: { ...DB, batch(stmts) {
    batches++;
    return sql = sql.then(() => DB.batch(stmts));
  } } };
  const submit = body => callApi(worker, env, '/api/ingest', { method: 'POST', body });
  const bodies = Array.from({ length: 100 }, (_, i) => visitor(now, i));
  const results = await Promise.all(bodies.map(submit));
  assert.equal(results.filter(r => r.status === 200).length, 16);
  assert.equal(batches, 16, 'one transaction per admitted visitor, including the swipe');
  const retry = [];
  for (const [i, res] of results.entries()) {
    if (res.ok) continue;
    assert.equal(res.status, 429);
    assert.match(res.headers.get('access-control-expose-headers'), /Retry-After/i);
    const delay = Number(res.headers.get('retry-after'));
    assert.ok(delay >= 30 && delay <= 45);
    retry.push([delay, bodies[i]]);
  }
  assert.equal(retry.length, 84);
  while (retry.length) {
    retry.sort((a, b) => a[0] - b[0]);
    const delay = retry[0][0];
    const due = [];
    while (retry[0]?.[0] === delay) due.push(retry.shift()[1]);
    clock = now + delay * 1000;
    const responses = await Promise.all(due.map(submit));
    for (const [i, response] of responses.entries()) {
      if (response.status === 429) {
        assert.ok(delay < 6 * 45);
        retry.push([delay + Number(response.headers.get('retry-after')), due[i]]);
      } else {
        assert.equal((await response.json()).inserted, 1);
      }
    }
  }
  assert.equal((await (await submit(bodies[0])).json()).deduplicated, 1);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM episodes').get().n, 100);
  assert.equal(sqlite.prepare('SELECT COUNT(DISTINCT device_id) AS n FROM swipes').get().n, 100);
});

test('ingest pressure: failure writing gestures rolls back the sealed report and its device totals', async () => {
  const { sqlite, env, now } = makeTestEnv();
  let clock = now;
  const worker = createWorkerHandler({ now: () => clock });
  const data = JSON.parse(visitor(now, 1));
  data.swipes.push({ ...data.swipes[0], t: 124, dt: 54 });
  const post = () => callApi(worker, env, '/log', { method: 'POST', body: JSON.stringify(data) });
  sqlite.exec("CREATE TRIGGER busy BEFORE INSERT ON swipes BEGIN SELECT RAISE(ABORT, 'D1 DB is overloaded'); END;");
  assert.equal((await post()).status, 503);
  for (const table of ['episodes', 'devices', 'swipes']) {
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 0, table);
  }
  sqlite.exec('DROP TRIGGER busy');
  clock += 60000;
  const result = await (await post()).json();
  assert.equal(result.inserted, 1);
  assert.equal(result.swipesInserted, 2);
  const again = await (await post()).json();
  assert.equal(again.deduplicated, 1);
  assert.equal(again.swipesInserted, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM swipes WHERE episode_id = ?').get(result.ids[0]).n, 2);
});

test('ingest pressure: soft daily pace uses the accounting write on both routes and resets at UTC midnight', async () => {
  for (const [requests, writes, expected] of [[0, 0, null], [270000, 0, '30'], [0, 1600000, '60']]) {
    let clock = Date.UTC(2026, 11, 14, 23, 58);
    const { sqlite, env } = makeTestEnv(clock);
    sqlite.prepare('INSERT INTO daily_usage(day_utc, worker_reqs, rows_written, updated_at) VALUES (?, ?, ?, ?)')
      .run('2026-12-14', requests, writes, clock);
    const worker = createWorkerHandler({ now: () => clock });
    const submit = (path, id) => callApi(worker, env, path, { method: 'POST', body: visitor(clock, id) });
    for (const [id, path] of ['/api/ingest', '/log'].entries()) {
      const res = await submit(path, id);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).inserted, 1);
      assert.equal(res.headers.get('retry-after'), expected);
      assert.match(res.headers.get('access-control-expose-headers'), /Retry-After/i);
    }
    clock += 125000;
    assert.equal((await submit('/api/ingest', 3)).headers.get('retry-after'), null);
  }
});

test('ingest pressure: D1 overload pauses other posts before writes, then accepts the original seal', async () => {
  const { DB, now, sqlite } = makeTestEnv();
  let clock = now, calls = 0;
  const worker = createWorkerHandler({ now: () => clock });
  const env = { DB: { ...DB, async batch(stmts) {
    if (++calls === 1) throw new Error('D1_ERROR: D1 DB is overloaded.');
    return DB.batch(stmts);
  } } };
  const post = () => callApi(worker, env, '/log', { method: 'POST', body: visitor(now, 2) });
  const response = await post();
  assert.equal(response.status, 503);
  assert.equal((await post()).status, 503);
  assert.equal(calls, 1);
  clock += 1000 * Number(response.headers.get('retry-after'));
  assert.equal((await (await post()).json()).inserted, 1);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM swipes').get().n, 1);
});

test('OPTIONS preflight and CORS headers on all responses', async () => {
  const { worker, env } = makeTestEnv();
  const optRes = await callApi(worker, env, '/api/ingest', { method: 'OPTIONS' });
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('access-control-allow-origin'), '*');
  assert.equal(
    optRes.headers.get('access-control-allow-methods'),
    'GET, POST, PATCH, DELETE, OPTIONS'
  );
  assert.equal(optRes.headers.get('access-control-allow-headers'), 'Content-Type, X-Telemetry-Key');

  const healthRes = await callApi(worker, env, '/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('access-control-allow-origin'), '*');
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.db, 'ok');
  assert.equal(health.schemaVersion, 6);
  assert.equal(health.episodes, 0);
  assert.equal(health.swipes, 0);
  assert.equal(health.pops, 0);
  assert.equal(health.anomalies, 0);
  assert.equal(health.severeGhostOps, 0);
  assert.equal(health.devices, 0);
  assert.equal(health.now, 1796600000000);
  assert.equal(health.cfUsage.plan, 'paid');
  assert.equal(health.cfUsage.dayUtc, '2026-12-06');
  assert.equal(health.cfUsage.limits.rowsReadDaily, 833_333_333);
  assert.equal(health.cfUsage.limits.rowsWrittenDaily, 1_666_667);
  assert.equal(health.cfUsage.limits.workerReqsDaily, 333_333);
  assert.equal(health.cfUsage.limits.storageBytes, 10 * 1024 * 1024 * 1024);
  assert.equal(health.cfUsage.limitsMonthly.rowsRead, 25_000_000_000);
  assert.equal(health.cfUsage.limitsMonthly.rowsWritten, 50_000_000);
  assert.equal(health.cfUsage.limitsMonthly.workerReqs, 10_000_000);
});

test('POST /api/ingest and /log validation and size limits', async () => {
  const { worker, env } = makeTestEnv();

  // Empty / invalid JSON / non-object / missing skips / negative skips & frames
  const badCases = [
    ['', 'empty body'],
    ['{bad json', 'invalid JSON'],
    ['[]', 'array root'],
    ['123', 'primitive root'],
    [JSON.stringify({}), 'missing skips'],
    [JSON.stringify({ sig: '*432', frames: 60 }), 'missing skips with frames'],
    [JSON.stringify({ skips: -1, frames: 60 }), 'negative skips'],
    [JSON.stringify({ skips: 0, frames: -5 }), 'negative frames'],
    [JSON.stringify({ skips: 'abc' }), 'non-numeric skips'],
    [JSON.stringify({ episodes: 'nope' }), 'non-array episodes'],
    [JSON.stringify({ episodes: [] }), 'empty episodes array'],
    [JSON.stringify({ episodes: [{ skips: 0 }, { skips: -2 }] }), 'negative in batch'],
  ];

  for (const [body, label] of badCases) {
    const res = await callApi(worker, env, '/api/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body,
    });
    assert.equal(res.status, 400, `Expected 400 for ${label}`);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const json = await res.json();
    assert.equal(json.ok, false);
  }

  // > 64 KB rejected with 413
  const bigBody = JSON.stringify({ skips: 0, frames: 10, sig: 'x'.repeat(65 * 1024) });
  const bigRes = await callApi(worker, env, '/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: bigBody,
  });
  assert.equal(bigRes.status, 413);
  assert.equal(bigRes.headers.get('access-control-allow-origin'), '*');
});

test('Ingest smooth & skipped episodes, legacy mappings, device auto-naming, and alias preservation', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  // 1. Legacy POST /log via text/plain with maxHandoverMs & url (with leading #)
  const legacyPayload = {
    ts: now - 120_000,
    reason: 'burst',
    sig: '*432',
    kind: 'K',
    print: 'jets',
    chart: 'globe',
    mode: 'fluid',
    jetsLook: 'pastel',
    zoom: 1.5,
    tier: 2,
    toy: true,
    url: '#k=*432&print=jets&chart=globe&toy=1',
    durationMs: 2400,
    skips: 3,
    totalSkips: 3,
    by: 'handover',
    fps: 57.5,
    hz: 60,
    slowFrames: 4,
    maxHandoverMs: 14.8,
    causes: { handover: 3 },
    actions: ['drag', 'zoom'],
    device: {
      deviceClass: 'tablet',
      touch: true,
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      dpr: 2,
      vp: '1024x1366',
      gpu: 'Apple GPU',
    },
  };

  const res1 = await callApi(worker, env, '/log', {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=UTF-8',
      Origin: 'https://yaroslavvb.github.io',
    },
    body: JSON.stringify(legacyPayload),
  });
  assert.equal(res1.status, 200);
  const j1 = await res1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.inserted, 1);
  assert.deepEqual(j1.ids, [1]);

  // 2. Smooth 0-skip + skipped batch via /api/ingest with explicit deviceId & trace
  const batchPayload = {
    episodes: [
      {
        ts: now - 60_000,
        sessionId: 'ses_pixel_1',
        deviceId: 'dev_pixel9',
        host: 'spacesheep.dev',
        app: 'cut',
        reason: 'idle',
        sig: '3333',
        kind: 'O',
        print: 'chainmail',
        chart: 'disc',
        startUrlHash: 'k=3333&print=chainmail&chart=disc',
        frames: 240,
        skips: 0,
        totalSkips: 0,
        by: 'shown',
        fps: 60,
        hz: 120,
        handoverUsualMs: 1.1,
        handoverMaxMs: 2.3,
        frameWorkUsualMs: 2.1,
        frameWorkMaxMs: 3.4,
        intervalP50Ms: 16.6,
        intervalP95Ms: 16.9,
        intervalP99Ms: 17.2,
        intervalWorstMs: 17.5,
        shownLatencyMs: 2.0,
        maxShownLateMs: 3.1,
        actions: ['play'],
        device: {
          deviceClass: 'phone',
          touch: true,
          model: 'Pixel 9 Pro XL',
          platform: 'Android',
          platformVersion: '17',
          ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
          dpr: 3,
          vp: '412x915',
          gpu: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
        },
      },
      {
        ts: now - 30_000,
        sessionId: 'ses_pixel_1',
        deviceId: 'dev_pixel9',
        origin: 'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen',
        app: 'cut',
        reason: 'burst',
        sig: '*432',
        kind: 'K',
        print: 'jets',
        chart: 'globe',
        mode: 'fluid',
        startUrlHash: 'k=*432&print=jets&chart=globe',
        frames: 180,
        skips: 5,
        totalSkips: 5,
        by: 'shown',
        fps: 52.4,
        hz: 120,
        slowFrames: 6,
        handoverUsualMs: 2.2,
        handoverMaxMs: 6.4,
        frameWorkUsualMs: 5.5,
        frameWorkMaxMs: 11.2,
        intervalP95Ms: 24.8,
        intervalWorstMs: 33.4,
        shownLatencyMs: 8.1,
        maxShownLateMs: 19.7,
        primaryAction: 'drag',
        actions: ['drag', 'slide'],
        causes: { 'shown-held': 4, 'shown-lost': 1 },
        slowNotes: ['fluidStep', 'texSubImage2D'],
        topStages: [
          { name: 'fluidStep', ms: 7.4 },
          { name: 'sphereDraw', ms: 3.1 },
        ],
        skipEvents: [
          { tRelMs: 420, kinds: ['shown-held'], handedMs: 5.2, shownMs: 19.7, clockMs: 33.4, refreshes: 2, cause: 'shown-held' },
        ],
        trace: [
          { op: 'drag', t: 100, dt: 320, x0: 0.4, y0: 0.5, x1: 0.7, y1: 0.3, flick: true, ptr: 'touch' },
          { op: 'slide', t: 500, dt: 200, cutId: 'c1', param: 'length', from: 1.2, to: 2.1 },
        ],
        device: {
          deviceClass: 'phone',
          touch: true,
          model: 'Pixel 9 Pro XL',
          platform: 'Android',
          platformVersion: '17',
          ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
          dpr: 3,
          vp: '412x915',
          gpu: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
        },
      },
    ],
  };

  const res2 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batchPayload),
  });
  assert.equal(res2.status, 200);
  const j2 = await res2.json();
  assert.equal(j2.ok, true);
  assert.equal(j2.inserted, 2);
  assert.deepEqual(j2.ids, [2, 3]);

  // Rename Pixel device via PATCH /api/devices/:deviceId
  const patchRes = await callApi(worker, env, '/api/devices/dev_pixel9', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alias: 'Yaroslav Pixel 9' }),
  });
  assert.equal(patchRes.status, 200);
  assert.deepEqual(await patchRes.json(), {
    ok: true,
    deviceId: 'dev_pixel9',
    alias: 'Yaroslav Pixel 9',
  });

  // Ingest another episode for dev_pixel9 and confirm alias is preserved!
  const res3 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ts: now - 10_000,
      deviceId: 'dev_pixel9',
      sessionId: 'ses_pixel_1',
      host: 'localhost:8080',
      app: 'simple',
      sig: '2222',
      print: 'commas',
      chart: 'disc',
      frames: 120,
      skips: 0,
      actions: ['zoom'],
    }),
  });
  assert.equal(res3.status, 200);

  // Verify episode #3 details & reproUrls (* -> %2A on Spacesheep)
  const ep3Res = await callApi(worker, env, '/api/episodes/3');
  assert.equal(ep3Res.status, 200);
  const ep3 = await ep3Res.json();
  assert.equal(ep3.id, 3);
  assert.equal(ep3.deviceLabel, 'Yaroslav Pixel 9');
  assert.equal(ep3.os, 'Android 17');
  assert.equal(ep3.browser, 'Chrome');
  assert.equal(ep3.host, 'spacesheep');
  assert.equal(ep3.startUrlHash, 'k=*432&print=jets&chart=globe');
  assert.equal(
    ep3.reproUrls.githubPages,
    'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#k=*432&print=jets&chart=globe&repro=3'
  );
  assert.equal(
    ep3.reproUrls.spacesheep,
    'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen#k=%2A432&print=jets&chart=globe&repro=3'
  );
  assert.ok(Array.isArray(ep3.reproSteps) && ep3.reproSteps.length >= 4);
  assert.equal(ep3.trace.length, 2);
  assert.equal(ep3.topStages[0].name, 'fluidStep');

  // Verify ?format=md on episode #3
  const mdRes = await callApi(worker, env, '/api/episodes/3?format=md');
  assert.equal(mdRes.status, 200);
  assert.match(mdRes.headers.get('content-type'), /text\/markdown/);
  const mdText = await mdRes.text();
  assert.match(mdText, /# Episode #3/);
  assert.match(mdText, /repro-episode\.mjs 3/);
  assert.match(mdText, /k=%2A432&print=jets&chart=globe&repro=3/);
  assert.match(mdText, /fluidStep/);

  // Clear alias back to autoName
  const clearAliasRes = await callApi(worker, env, '/api/devices/dev_pixel9', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alias: '' }),
  });
  assert.equal(clearAliasRes.status, 200);
  assert.deepEqual(await clearAliasRes.json(), {
    ok: true,
    deviceId: 'dev_pixel9',
    alias: '',
  });
  const ep3AfterClear = await (await callApi(worker, env, '/api/episodes/3')).json();
  assert.match(ep3AfterClear.deviceLabel, /Pixel 9 Pro XL/);

  // Verify episode #4 (app: 'simple') uses fenchel-nielsen-simple.html
  const ep4 = await (await callApi(worker, env, '/api/episodes/4')).json();
  assert.equal(ep4.app, 'simple');
  assert.match(ep4.reproUrls.githubPages, /fenchel-nielsen-simple\.html#repro=4$/);

  // Verify legacy episode #1 got auto-named as iPadOS Safari & host github-pages
  const ep1Res = await callApi(worker, env, '/api/episodes/1');
  const ep1 = await ep1Res.json();
  assert.equal(ep1.host, 'github-pages');
  assert.equal(ep1.handoverMaxMs, 14.8);
  assert.equal(ep1.os, 'iPadOS');
  assert.equal(ep1.browser, 'Safari');
  assert.match(ep1.deviceLabel, /iPadOS/);
});

test('GET /api/summary, /api/episodes, /reports, and /api/export filtering & aggregation', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 10 * 24 * 3600 * 1000, // 10 days ago (outside 7d window)
          deviceId: 'dev_old',
          sessionId: 'ses_old',
          host: 'github-pages',
          sig: '3333',
          print: 'commas',
          chart: 'disc',
          frames: 300,
          skips: 1,
          handoverMaxMs: 9.2,
          actions: ['drag'],
        },
        {
          ts: now - 20 * 60 * 1000, // 20m ago
          deviceId: 'dev_m5',
          sessionId: 'ses_m5',
          host: 'local',
          app: 'cut',
          sig: '*432',
          kind: 'K',
          print: 'jets',
          chart: 'globe',
          frames: 600,
          skips: 0,
          fps: 60,
          hz: 60,
          handoverMaxMs: 2.1,
          frameWorkMaxMs: 3.3,
          intervalWorstMs: 17.0,
          actions: ['play'],
          device: { deviceClass: 'desktop', os: 'macOS', browser: 'Safari', gpu: 'Apple M5 Max' },
        },
        {
          ts: now - 5 * 60 * 1000, // 5m ago
          deviceId: 'dev_m5',
          sessionId: 'ses_m5',
          host: 'github-pages',
          app: 'cut',
          sig: '*432',
          kind: 'K',
          print: 'jets',
          chart: 'globe',
          frames: 120,
          skips: 4,
          fps: 55,
          hz: 60,
          handoverMaxMs: 18.4,
          frameWorkMaxMs: 12.1,
          intervalWorstMs: 33.6,
          actions: ['drag', 'zoom'],
          causes: { handover: 4 },
          topStages: [{ name: 'jetsDraw', ms: 9.8 }],
          device: { deviceClass: 'desktop', os: 'macOS', browser: 'Safari', gpu: 'Apple M5 Max' },
        },
      ],
    }),
  });

  // Default 7d summary excludes 10-day-old episode
  const sumRes = await callApi(worker, env, '/api/summary?window=7d');
  assert.equal(sumRes.status, 200);
  const sum = await sumRes.json();
  assert.equal(sum.window, '7d');
  assert.equal(sum.kpis.totalEpisodes, 2);
  assert.equal(sum.kpis.skippedEpisodes, 1);
  assert.equal(sum.kpis.smoothEpisodes, 1);
  assert.equal(sum.kpis.totalSkips, 4);
  assert.equal(sum.kpis.totalFrames, 720);
  assert.equal(sum.kpis.worstHandoverMs, 18.4);
  assert.equal(sum.kpis.worstFrameWorkMs, 12.1);
  assert.equal(sum.kpis.worstIntervalMs, 33.6);
  assert.equal(sum.kpis.activeDevices, 1);
  assert.equal(sum.kpis.activeSessions, 1);

  const tlEpisodes = sum.timeline.reduce((a, b) => a + b.episodes, 0);
  const tlSkips = sum.timeline.reduce((a, b) => a + b.skips, 0);
  assert.equal(tlEpisodes, 2);
  assert.equal(tlSkips, 4);
  assert.ok(sum.byCombo.length >= 1);
  assert.ok(sum.byAction.some((a) => a.action === 'zoom' && a.skips === 4));
  assert.ok(sum.byPrint.some((p) => p.print === 'jets' && p.skips === 4));
  assert.ok(sum.byOrbifold.some((o) => o.sig === '*432' && o.skips === 4));
  assert.equal(sum.sessions.length, 1);
  assert.equal(sum.sessions[0].steps.length, 2);

  // window=all includes all 3 episodes
  const allSum = await (await callApi(worker, env, '/api/summary?window=all')).json();
  assert.equal(allSum.kpis.totalEpisodes, 3);
  assert.equal(allSum.kpis.totalSkips, 5);

  // Filtering by device keeps all devices in summary.devices for UI pills
  const devFiltered = await (await callApi(worker, env, '/api/summary?window=all&device=dev_m5')).json();
  assert.equal(devFiltered.kpis.totalEpisodes, 2);
  assert.equal(devFiltered.devices.length, 2);

  // Action filter matches non-primary action 'zoom'
  const epActionRes = await (await callApi(worker, env, '/api/episodes?action=zoom&onlySkips=1')).json();
  assert.equal(epActionRes.total, 1);
  assert.equal(epActionRes.episodes[0].skips, 4);

  // Sort by delay and check legacy /reports
  const reportsRes = await (await callApi(worker, env, '/reports?sort=delay&limit=2')).json();
  assert.equal(reportsRes.total, 3);
  assert.equal(reportsRes.totalSkips, 5);
  assert.equal(reportsRes.recent.length, 2);
  assert.equal(reportsRes.recent[0].intervalWorstMs, 33.6);
  assert.ok(Array.isArray(reportsRes.byView));

  // Bucket filter
  const bFrom = now - 10 * 60 * 1000;
  const bTo = now;
  const bucketRes = await (
    await callApi(worker, env, `/api/episodes?bucketFrom=${bFrom}&bucketTo=${bTo}`)
  ).json();
  assert.equal(bucketRes.total, 1);
  assert.equal(bucketRes.episodes[0].skips, 4);

  // Exports: csv, md, json
  const csvRes = await callApi(worker, env, '/api/export?format=csv&window=all');
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);
  const csvText = await csvRes.text();
  assert.match(csvText, /,drag\|zoom,/);
  assert.match(csvText, /,github-pages,cut,/);

  const mdExport = await callApi(worker, env, '/api/export?format=md&window=all');
  assert.equal(mdExport.status, 200);
  assert.match(mdExport.headers.get('content-type'), /text\/markdown/);
  const mdExportText = await mdExport.text();
  assert.match(mdExportText, /# Orbiflow Telemetry Perf Brief/);
  assert.match(mdExportText, /\*432/);
  const cutExportText = await (await callApi(worker, env, '/api/export?format=md&window=all&app=cut')).text();
  assert.match(cutExportText, /# Fenchel–Nielsen Telemetry Perf Brief/);
});

test('DELETE /api/episodes requires confirm=1, removes orphans, and updates device counts', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        { ts: now - 5000, deviceId: 'dev_a', deviceName: 'Alpha', skips: 2, frames: 60 },
        { ts: now - 1000, deviceId: 'dev_a', deviceName: 'Alpha', skips: 3, frames: 60 },
        { ts: now - 2000, deviceId: 'dev_b', deviceName: 'Beta', skips: 1, frames: 60 },
      ],
    }),
  });

  // Missing confirm=1 -> 400
  const unconfirmed = await callApi(worker, env, '/api/episodes', { method: 'DELETE' });
  assert.equal(unconfirmed.status, 400);

  // Delete single episode #1
  const delOne = await callApi(worker, env, '/api/episodes?confirm=1&id=1', { method: 'DELETE' });
  assert.equal(delOne.status, 200);
  assert.deepEqual(await delOne.json(), { ok: true, deleted: 1, orphanedDevicesRemoved: 0 });

  const sumAfterOne = await (await callApi(worker, env, '/api/summary')).json();
  const devA = sumAfterOne.devices.find((d) => d.deviceId === 'dev_a');
  assert.equal(devA.totalEpisodes, 1);
  assert.equal(devA.totalSkips, 3);

  // Delete by deviceName='Beta' -> removes dev_b orphan
  const delBeta = await callApi(worker, env, '/api/episodes?confirm=1&deviceName=Beta', { method: 'DELETE' });
  assert.equal(delBeta.status, 200);
  assert.deepEqual(await delBeta.json(), { ok: true, deleted: 1, orphanedDevicesRemoved: 1 });

  const healthMid = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(healthMid.episodes, 1);
  assert.equal(healthMid.devices, 1);

  // Delete all remaining
  const delAll = await callApi(worker, env, '/api/episodes?confirm=1', { method: 'DELETE' });
  assert.deepEqual(await delAll.json(), { ok: true, deleted: 1, orphanedDevicesRemoved: 1 });

  const healthEnd = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(healthEnd.episodes, 0);
  assert.equal(healthEnd.devices, 0);
});

test('PATCH /api/devices/:id and GET /api/episodes/:id error cases + ASSETS fallback', async () => {
  const { worker, env } = makeTestEnv(1796600000000, {
    ASSETS: {
      async fetch(req) {
        return new Response(`asset:${new URL(req.url).pathname}`, { status: 200 });
      },
    },
  });

  // Unknown episode / device
  assert.equal((await callApi(worker, env, '/api/episodes/abc')).status, 400);
  assert.equal((await callApi(worker, env, '/api/episodes/999')).status, 404);
  assert.equal(
    (
      await callApi(worker, env, '/api/devices/missing', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alias: 'Test' }),
      })
    ).status,
    404
  );

  // Non-API static path delegates to env.ASSETS
  const staticAssetRes = await callApi(worker, env, '/robots.txt');
  assert.equal(staticAssetRes.status, 200);
  assert.equal(await staticAssetRes.text(), 'asset:/robots.txt');

  // Dashboard path '/' is gated until unlocked (401 without cookie or known owner IP)
  const gatedRes = await callApi(worker, env, '/');
  assert.equal(gatedRes.status, 401);

  // Without ASSETS, non-API path returns 404 JSON
  const { worker: noAssetWorker, env: noAssetEnv } = makeTestEnv();
  const notFoundRes = await callApi(noAssetWorker, noAssetEnv, '/unknown');
  assert.equal(notFoundRes.status, 404);
  assert.equal((await notFoundRes.json()).ok, false);
});

test('GET /agent.json, /agent.md, /llms.txt, and /api/agent machine-readable optimization endpoints', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 30_000,
          deviceId: 'dev_pixel10',
          deviceName: 'Pixel 10 Pro XL',
          host: 'github-pages',
          app: 'cut',
          sig: '3333',
          kind: 'H',
          print: 'jets',
          chart: 'disc',
          mode: 'pan',
          startUrlHash: '#k=3333&print=jets',
          frames: 240,
          skips: 11,
          fps: 52.4,
          hz: 120,
          handoverMaxMs: 22.1,
          frameWorkMaxMs: 31.4,
          intervalWorstMs: 41.7,
          maxShownLateMs: 35.0,
          actions: ['drag'],
          causes: { 'shown-held': 9, handover: 2 },
          topStages: [{ name: 'fluid.advect', ms: 18.2 }],
          skipEvents: [{ tRelMs: 900, kinds: ['held'], shownMs: 35.0, cause: 'fluid.advect 18.2 ms' }],
          trace: [{ op: 'drag', t: 200, dt: 400, x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5 }],
        },
        {
          ts: now - 20_000,
          deviceId: 'dev_ipad_m1',
          deviceName: 'iPad Pro M1',
          host: 'spacesheep',
          app: 'cut',
          sig: '*432',
          kind: 'S',
          print: 'kagome',
          chart: 'globe',
          mode: 'pan',
          startUrlHash: '#k=*432&print=kagome',
          frames: 180,
          skips: 0,
          fps: 60,
          hz: 120,
          actions: ['play'],
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);

  // /agent.json
  const agentRes = await callApi(worker, env, '/agent.json');
  assert.equal(agentRes.status, 200);
  assert.equal(agentRes.headers.get('access-control-allow-origin'), '*');
  assert.equal(agentRes.headers.get('cache-control'), 'no-store');
  assert.match(agentRes.headers.get('content-type'), /application\/json/);

  const rep = await agentRes.json();
  assert.equal(rep.schemaVersion, '4.0');
  assert.equal(rep.service.endpoints.agentJson, 'https://fn-telemetry.test/agent.json');
  assert.ok(rep.service.metricDefinitions.handoverMaxMs);
  assert.equal(rep.kpis.totalEpisodes, 2);
  assert.equal(rep.kpis.skippedEpisodes, 1);
  assert.equal(rep.kpis.smoothEpisodes, 1);
  assert.equal(rep.kpis.totalSkips, 11);
  assert.equal(rep.devices.length, 2);
  assert.ok(rep.breakdowns.byPrint.length >= 2);
  assert.equal(rep.hotspots[0].sig, '3333');
  assert.equal(rep.hotspots[0].skips, 11);
  assert.ok(rep.hotspots[0].repro.githubPagesUrl.includes('repro=1'));
  assert.equal(rep.worstEpisodes.length, 1);
  assert.equal(rep.worstEpisodes[0].id, 1);
  assert.equal(rep.worstEpisodes[0].trace.length, 1);
  assert.equal(rep.worstEpisodes[0].skipEvents.length, 1);
  assert.ok(rep.worstEpisodes[0].reproSteps.length >= 1);
  assert.equal(rep.recentSkippedEpisodes.length, 1);

  // ?deviceMatch=Pixel&top=5 substring filter
  const pixRes = await callApi(worker, env, '/agent.json?deviceMatch=Pixel&top=5');
  assert.equal(pixRes.status, 200);
  const pixRep = await pixRes.json();
  assert.equal(pixRep.filters.deviceMatch, 'Pixel');
  assert.equal(pixRep.filters.top, 5);
  assert.equal(pixRep.kpis.totalEpisodes, 1);
  assert.equal(pixRep.kpis.totalSkips, 11);
  assert.equal(pixRep.worstEpisodes[0].device.label, 'Pixel 10 Pro XL');

  // /agent.md, /llms.txt, /api/agent?format=md
  for (const mdPath of ['/agent.md', '/llms.txt', '/api/agent?format=md']) {
    const mdRes = await callApi(worker, env, mdPath);
    assert.equal(mdRes.status, 200);
    assert.match(mdRes.headers.get('content-type'), /text\/markdown/);
    assert.equal(mdRes.headers.get('cache-control'), 'no-store');
    const txt = await mdRes.text();
    assert.match(txt, /# Orbiflow Agent Performance Report/);
    assert.match(txt, /Pixel 10 Pro XL/);
    assert.match(txt, /repro-episode\.mjs 1/);
  }
});

test('v2 troubleshooting metrics: pops, nearMissPops, tierEvents, filters, sorts, exports, and v1->v2 migration', async () => {
  const MIGRATION_SQL = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', '001_troubleshooting_metrics.sql'),
    'utf8'
  );
  const { worker, env, now } = makeTestEnv();

  // Episode 1: smooth 0 skips, 2 pops, 1 tier shift, sharp->soft
  const r1 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 30_000,
      durationMs: 4200,
      sessionId: 'ses_v2_a',
      buildId: 'abc1234@20261207-0900',
      markFace: '60 fps · 120 Hz · 0 skips',
      sig: '*432',
      kind: 'H',
      print: 'jets',
      chart: 'uhp',
      mode: 'toy',
      tier: 1,
      tierMin: 0,
      tierMax: 1,
      tierChanges: 1,
      tierEvents: [
        { tRelMs: 1100, kind: 'tier', fromTier: 0, toTier: 1, reason: 'auto-step-down', drsScale: 0.75 },
      ],
      frames: 240,
      skips: 0,
      pops: 2,
      totalPops: 2,
      popReadbacks: 18,
      maxPopScore: 0.34,
      fidGrade: 'soft',
      fidWorstGrade: 'soft',
      fidPpt: 1.92,
      fidWorstPpt: 2.15,
      simRes: 256,
      dyeRes: 512,
      drsScale: 0.75,
      canvasPx: '1280x960',
      displayFilter: 'bilinear',
      bloomLevels: 3,
      popEvents: [
        { tRelMs: 1140, kind: 'tier-change', score: 0.34, thresh: 0.14, dL: 0.08, dHF: 0.19, dFine: 0.27, speedPx: 12.4, ppt: 2.15 },
      ],
      nearMissPops: [
        { tRelMs: 2500, kind: 'quality-switch', score: 0.11, thresh: 0.12, dL: 0.02, dHF: 0.06, dFine: 0.09, speedPx: 8.1, ppt: 1.92, reason: 'below-threshold' },
      ],
      diagnostics: { longTaskCount: 1, longTaskMaxMs: 24.5, errorCount: 0, pacer: { paceHz: 60, div: 2 } },
      device: { deviceId: 'dev_ipad_v2', os: 'iPadOS', browser: 'Chrome', vp: '1024x1366', dpr: 2 },
    }),
  });
  assert.equal(r1.status, 200);

  // Episode 2: skips only, blurry, 0 pops, 0 tier shifts
  const r2 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 10_000,
      durationMs: 2100,
      sessionId: 'ses_v2_a',
      sig: '3333',
      kind: 'H',
      print: 'kagome',
      chart: 'disc',
      tier: 2,
      frames: 120,
      skips: 4,
      pops: 0,
      maxPopScore: 0.09,
      fidGrade: 'blurry',
      fidWorstGrade: 'blurry',
      fidPpt: 3.1,
      fidWorstPpt: 3.4,
      device: { deviceId: 'dev_ipad_v2', os: 'iPadOS', browser: 'Chrome', vp: '1024x1366', dpr: 2 },
    }),
  });
  assert.equal(r2.status, 200);

  const health = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(health.schemaVersion, 6);
  assert.equal(health.episodes, 2);
  assert.equal(health.pops, 2);

  const sum = await (await callApi(worker, env, '/api/summary')).json();
  assert.equal(sum.kpis.totalPops, 2);
  assert.equal(sum.kpis.poppedEpisodes, 1);
  assert.equal(sum.kpis.totalTierChanges, 1);
  assert.equal(sum.kpis.tierChangedEpisodes, 1);
  assert.equal(sum.kpis.softEpisodes, 1);
  assert.equal(sum.kpis.blurryEpisodes, 1);
  assert.equal(sum.kpis.totalPopReadbacks, 18);
  assert.equal(sum.kpis.maxPopScore, 0.34);

  // Filters
  const onlyPops = await (await callApi(worker, env, '/api/episodes?onlyPops=1')).json();
  assert.equal(onlyPops.total, 1);
  assert.equal(onlyPops.episodes[0].buildId, 'abc1234@20261207-0900');
  assert.equal(onlyPops.episodes[0].nearMissPops.length, 1);
  assert.equal(onlyPops.episodes[0].tierEvents.length, 1);

  const onlyTiers = await (await callApi(worker, env, '/api/episodes?onlyTierChanges=1')).json();
  assert.equal(onlyTiers.total, 1);
  assert.equal(onlyTiers.episodes[0].tierChanges, 1);

  const onlyBlurry = await (await callApi(worker, env, '/api/episodes?onlyBlurry=1')).json();
  assert.equal(onlyBlurry.total, 2);

  const onlyIssues = await (await callApi(worker, env, '/api/episodes?onlyIssues=1')).json();
  assert.equal(onlyIssues.total, 2);

  // Sorts
  const byPops = await (await callApi(worker, env, '/api/episodes?sort=pops')).json();
  assert.equal(byPops.episodes[0].pops, 2);
  const byPopScore = await (await callApi(worker, env, '/api/episodes?sort=popscore')).json();
  assert.equal(byPopScore.episodes[0].maxPopScore, 0.34);
  const byTierChanges = await (await callApi(worker, env, '/api/episodes?sort=tierchanges')).json();
  assert.equal(byTierChanges.episodes[0].tierChanges, 1);

  // CSV + Markdown export + /agent.md
  const csvTxt = await (await callApi(worker, env, '/api/export?format=csv')).text();
  assert.match(csvTxt, /buildId/);
  assert.match(csvTxt, /maxPopScore/);
  assert.match(csvTxt, /abc1234@20261207-0900/);
  const mdTxt = await (await callApi(worker, env, '/api/export?format=md')).text();
  assert.match(mdTxt, /# Orbiflow Telemetry Perf Brief/);
  const agentMdTxt = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMdTxt, /Pops & Quality/);

  // Migration on legacy v1 schema (exact HEAD schema.sql before migration 001)
  const v1Sqlite = new DatabaseSync(':memory:');
  v1Sqlite.exec(`
    CREATE TABLE devices (
      device_id TEXT PRIMARY KEY,
      alias TEXT,
      auto_name TEXT,
      device_class TEXT,
      os TEXT,
      browser TEXT,
      gpu TEXT,
      vp TEXT,
      dpr REAL,
      first_seen INTEGER,
      last_seen INTEGER,
      episode_count INTEGER DEFAULT 0,
      total_skips INTEGER DEFAULT 0
    );
    CREATE TABLE episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      received_at INTEGER NOT NULL,
      duration_ms INTEGER DEFAULT 0,
      session_id TEXT,
      device_id TEXT,
      device_name TEXT,
      host TEXT,
      origin TEXT,
      app TEXT,
      reason TEXT,
      sig TEXT,
      kind TEXT,
      print TEXT,
      chart TEXT,
      mode TEXT,
      jets_look TEXT,
      zoom REAL DEFAULT 1,
      tier INTEGER DEFAULT 0,
      toy INTEGER DEFAULT 0,
      decomposing INTEGER DEFAULT 0,
      playing INTEGER DEFAULT 0,
      start_url_hash TEXT,
      url_hash TEXT,
      frames INTEGER DEFAULT 0,
      skips INTEGER DEFAULT 0,
      total_skips INTEGER DEFAULT 0,
      by_method TEXT,
      fps REAL DEFAULT 0,
      hz INTEGER DEFAULT 60,
      slow_frames INTEGER DEFAULT 0,
      handover_usual_ms REAL DEFAULT 0,
      handover_max_ms REAL DEFAULT 0,
      frame_work_usual_ms REAL DEFAULT 0,
      frame_work_max_ms REAL DEFAULT 0,
      interval_p50_ms REAL DEFAULT 0,
      interval_p95_ms REAL DEFAULT 0,
      interval_p99_ms REAL DEFAULT 0,
      interval_worst_ms REAL DEFAULT 0,
      shown_latency_ms REAL DEFAULT 0,
      max_shown_late_ms REAL DEFAULT 0,
      primary_action TEXT,
      actions_json TEXT,
      causes_json TEXT,
      slow_notes_json TEXT,
      top_stages_json TEXT,
      skip_events_json TEXT,
      trace_json TEXT,
      device_json TEXT
    );
  `);
  v1Sqlite.exec(MIGRATION_SQL);
  const MIGRATION_002_SQL = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', '002_ghosting_and_anomalies.sql'),
    'utf8'
  );
  v1Sqlite.exec(MIGRATION_002_SQL);
  const MIGRATION_005_SQL = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', '005_ip_and_usage.sql'),
    'utf8'
  );
  v1Sqlite.exec(MIGRATION_005_SQL);
  const migEnv = { DB: createD1Adapter(v1Sqlite) };
  const migWorker = createWorkerHandler({ now: () => now });
  const migPost = await callApi(migWorker, migEnv, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      skips: 0,
      pops: 1,
      frames: 60,
      fidWorstGrade: 'soft',
      buildId: 'mig-test',
      ghostMax: 0.85,
      ghostGrade: 'severe',
      ghostStepPx: 11.2,
      ghostCopies: 3.3,
      mprtBlurPx: 11.2,
      scrollVelPx: 672,
      shutterCoveredPct: 0,
      imgSharpness: 1.05,
      centerSharpness: 0.03,
      edgeSharpness: 0.09,
      centerBlurRatio: 0.33,
      lumaMean: 0.45,
      lumaStd: 0.21,
      flatFrac: 0.22,
      whiteFrac: 0.04,
      blackFrac: 0.06,
      seamScore: 0.01,
      blankFrames: 1,
      viewSwitchMs: 165,
      anomalies: [
        { tRelMs: 1200, kind: 'severe-ghosting', severity: 'medium', ghostMax: 0.85, stepPx: 11.2 },
      ],
    }),
  });
  assert.equal(migPost.status, 200);
  const migHealth = await (await callApi(migWorker, migEnv, '/api/health')).json();
  assert.equal(migHealth.schemaVersion, 6);
  assert.equal(migHealth.pops, 1);
  assert.equal(migHealth.anomalies, 1);
  assert.equal(migHealth.severeGhostOps, 1);
});

test('v3 ghosting, spatial quality, visual anomalies roundtrip, filters, sorts, and exports', async () => {
  const { worker, env, now } = makeTestEnv();

  // Ep A: severe scroll ghosting + center-pixelated + white-swath + simPpt
  const rA = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 25_000,
      durationMs: 3200,
      sig: '*432',
      kind: 'S',
      print: 'jets',
      chart: 'globe',
      frames: 180,
      skips: 0,
      pops: 0,
      fidGrade: 'sharp',
      fidWorstGrade: 'sharp',
      fidPpt: 1.15,
      fidWorstPpt: 1.28,
      fidelity: { grade: 'sharp', worstGrade: 'sharp', ppt: 1.15, worstPpt: 1.28, simPpt: 3.45,
        dyeFootprintCssPx: 1.28, peakDyeFootprintCssPx: 1.39 },
      ghostMax: 0.94,
      ghostGrade: 'severe',
      ghostStepPx: 13.5,
      ghostCopies: 3.6,
      mprtBlurPx: 13.5,
      scrollVelPx: 810,
      shutterCoveredPct: 12,
      imgSharpness: 1.22,
      centerSharpness: 0.025,
      edgeSharpness: 0.088,
      centerBlurRatio: 0.28,
      lumaMean: 0.56,
      lumaStd: 0.24,
      flatFrac: 0.31,
      whiteFrac: 0.29,
      blackFrac: 0.04,
      seamScore: 0.19,
      blankFrames: 0,
      viewSwitchMs: 175,
      anomalies: [
        { tRelMs: 420, kind: 'center-pixelated', severity: 'medium', centerBlurRatio: 0.28, simPpt: 3.45 },
        { tRelMs: 910, kind: 'severe-ghosting', severity: 'medium', ghostMax: 0.94, stepPx: 13.5 },
      ],
      device: { deviceId: 'dev_m5_v3', os: 'macOS', browser: 'Chrome', vp: '1512x982', dpr: 2 },
    }),
  });
  assert.equal(rA.status, 200);

  // Ep B: smooth non-fluid with mild ghosting & 0 anomalies
  const rB = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 10_000,
      durationMs: 1500,
      sig: 'o',
      kind: 'E',
      print: 'chain',
      chart: 'plane',
      frames: 90,
      skips: 0,
      pops: 0,
      fidGrade: 'sharp',
      fidWorstGrade: 'sharp',
      ghostMax: 0.12,
      ghostGrade: 'none',
      ghostStepPx: 1.4,
      ghostCopies: 1,
      device: { deviceId: 'dev_m5_v3', os: 'macOS', browser: 'Chrome', vp: '1512x982', dpr: 2 },
    }),
  });
  assert.equal(rB.status, 200);

  const byGhost = await (await callApi(worker, env, '/api/episodes?onlyGhosting=1&sort=ghost')).json();
  assert.equal(byGhost.total, 1);
  const ep = byGhost.episodes[0];
  assert.equal(ep.ghostMax, 0.94);
  assert.equal(ep.ghostGrade, 'severe');
  assert.equal(ep.ghostStepPx, 13.5);
  assert.equal(ep.ghostCopies, 3.6);
  assert.equal(ep.mprtBlurPx, 13.5);
  assert.equal(ep.scrollVelPx, 810);
  assert.equal(ep.shutterCoveredPct, 12);
  assert.equal(ep.simPpt, 3.45);
  assert.equal(ep.fidelity.dyeFootprintCssPx, 1.28);
  assert.equal(ep.fidelity.peakDyeFootprintCssPx, 1.39);
  assert.equal(ep.centerBlurRatio, 0.28);
  assert.equal(ep.seamScore, 0.19);
  assert.equal(ep.viewSwitchMs, 175);
  assert.equal(ep.anomalyCount, 2);
  assert.equal(ep.anomalies.length, 2);

  const byAnom = await (await callApi(worker, env, '/api/episodes?onlyAnomalies=1&sort=anomalies')).json();
  assert.equal(byAnom.total, 1);
  assert.equal(byAnom.episodes[0].sig, '*432');

  const onlyIssues = await (await callApi(worker, env, '/api/episodes?onlyIssues=1')).json();
  assert.equal(onlyIssues.total, 1);

  const sum = await (await callApi(worker, env, '/api/summary')).json();
  assert.equal(sum.kpis.ghostedEpisodes, 1);
  assert.equal(sum.kpis.severeGhostEpisodes, 1);
  assert.equal(sum.kpis.anomalyEpisodes, 1);
  assert.equal(sum.kpis.totalAnomalies, 2);
  assert.equal(sum.kpis.maxGhostScore, 0.94);
  assert.equal(sum.kpis.worstCenterBlurRatio, 0.28);
  assert.equal(sum.kpis.anomalyKinds['center-pixelated'], 1);

  const agentRep = await (await callApi(worker, env, '/agent.json')).json();
  assert.equal(agentRep.schemaVersion, '4.0');
  assert.ok(agentRep.service.metricDefinitions.ghostMax);
  assert.ok(agentRep.service.metricDefinitions.anomalyCount);
  assert.equal(agentRep.worstGhostEpisodes.length, 1);
  assert.equal(agentRep.recentAnomalyEpisodes.length, 1);

  const agentMd = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMd, /Ghosting & Anomalies/);

  const csv = await (await callApi(worker, env, '/api/export?format=csv')).text();
  assert.match(csv, /ghostMax,ghostGrade,ghostStepPx,ghostCopies,imgSharpness,centerBlurRatio,blankFrames,viewSwitchMs,anomalyCount/);
});

test('Schema v4: per-swipe ingest, legacy trace backfill idempotency, /api/swipes, /api/swipes/corpus, and cascade delete', async () => {
  const now = 1796600000000;
  const { sqlite, worker, env } = makeTestEnv(now);
  const backfillSql = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', '003_backfill_swipes.sql'),
    'utf8'
  );

  // 1. Ingest v4 episode with structured swipes[]
  const ingestV4 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 5000,
      episodeStartTs: now - 7000,
      durationMs: 2000,
      sig: '*∞∞∞',
      kind: 'H',
      print: 'jets',
      chart: 'disc',
      frames: 120,
      skips: 2,
      pops: 0,
      device: { deviceId: 'dev_pixel10', os: 'Android 17', browser: 'Chrome', deviceClass: 'phone', touch: true },
      swipes: [
        {
          op: 'drag',
          target: 'pattern',
          t: 200,
          dt: 85,
          coastMs: 420,
          x0: 0.5,
          y0: 0.75,
          x1: 0.52,
          y1: 0.35,
          dist: 0.4,
          pathLen: 0.42,
          straightness: 0.952,
          angleDeg: 273,
          dir: 'vert',
          flick: true,
          ptr: 'touch',
          fingers: 1,
          vMean: 4.706,
          vRelease: 3.1,
          vPeakPx: 2400,
          stepMaxPx: 42,
          frames: 30,
          skips: 2,
          pops: 0,
          tierChanges: 1,
          ghostMax: 0.35,
          firstFrameMs: 2.1,
          handedMaxMs: 7.4,
          surrogate: true,
        },
        {
          op: 'drag',
          target: 'pattern',
          t: 900,
          dt: 110,
          coastMs: 250,
          x0: 0.2,
          y0: 0.6,
          x1: 0.55,
          y1: 0.58,
          flick: false,
          ptr: 'mouse',
          fingers: 1,
          frames: 18,
          skips: 0,
          pops: 1,
          handedMaxMs: 3.2,
          surrogate: false,
        },
      ],
    }),
  });
  assert.equal(ingestV4.status, 200);
  const v4Json = await ingestV4.json();
  assert.equal(v4Json.inserted, 1);
  assert.equal(v4Json.swipesInserted, 2);

  // 2. Legacy episode with trace_json only inserted straight into SQLite to verify backfill SQL + idempotency
  const legacyRes = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 12000,
      episodeStartTs: now - 13500,
      durationMs: 1500,
      sig: '3333',
      kind: 'H',
      print: 'jets',
      chart: 'disc',
      frames: 60,
      skips: 1,
      device: { deviceId: 'dev_pixel10', os: 'Android 17', browser: 'Chrome', deviceClass: 'phone' },
      trace: [
        { op: 'drag', t: 100, dt: 95, x0: 0.4, y0: 0.7, x1: 0.6, y1: 0.3, flick: true, ptr: 'touch' },
      ],
    }),
  });
  assert.equal(legacyRes.status, 200);
  const legacyJson = await legacyRes.json();
  // Live legacy ingest already extracted 1 backfilled swipe!
  assert.equal(legacyJson.swipesInserted, 1);

  // Insert one raw historical SQLite row bypassing /api/ingest, then run backfill SQL twice for idempotency.
  sqlite.prepare(`
    INSERT INTO episodes (
      ts, received_at, episode_start_ts, duration_ms, device_id, sig, kind, print, chart, frames, skips, pops, trace_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    now - 20000,
    now - 20000,
    now - 21000,
    1000,
    'dev_pixel10',
    '*432',
    'S',
    'jets',
    'globe',
    45,
    3,
    1,
    JSON.stringify([{ op: 'drag', t: 150, dt: 90, x0: 0.3, y0: 0.8, x1: 0.3, y1: 0.4, flick: true, ptr: 'touch' }])
  );
  sqlite.exec(backfillSql);
  sqlite.exec(backfillSql); // second run must be an exact no-op
  const rowCnt = sqlite.prepare('SELECT COUNT(*) AS cnt FROM swipes').get();
  assert.equal(Number(rowCnt.cnt), 4);

  // 3. Verify /api/health, /api/swipes filters/quantiles, /api/swipes/corpus, /agent.json, /agent.md
  const health = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(health.schemaVersion, 6);
  assert.equal(health.swipes, 4);

  const swRes = await (await callApi(worker, env, '/api/swipes?dir=vert&flick=1')).json();
  assert.equal(swRes.total, 3);
  assert.equal(swRes.flicks, 3);
  assert.equal(swRes.surrogateSwipes, 1);
  assert.equal(swRes.totalSkips, 6);
  assert.ok(swRes.quantiles.dtMs.p50 >= 85 && swRes.quantiles.dtMs.p50 <= 90);
  assert.ok(swRes.swipes[0].ts <= now - 5000, 'swipe ts should not exceed episode end ts');

  const corpus = await (await callApi(worker, env, '/api/swipes/corpus')).json();
  assert.equal(corpus.summary.totalSwipes, 4);
  assert.equal(corpus.summary.flickCount, 3);
  assert.ok(corpus.archetypes.length >= 2);
  assert.ok(corpus.combos.some((c) => c.sig === '*432' && c.skips === 3));

  const agentRep = await (await callApi(worker, env, '/agent.json')).json();
  assert.equal(agentRep.swipesSummary.totalSwipes, 4);
  assert.equal(agentRep.swipeCorpus.summary.totalSwipes, 4);
  const agentMd = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMd, /## Swipes & Corpus/);

  // 4. DELETE /api/episodes?confirm=1 removes orphaned swipes too
  const delRes = await callApi(worker, env, '/api/episodes?confirm=1&device=dev_pixel10', { method: 'DELETE' });
  assert.equal(delRes.status, 200);
  const afterDel = await (await callApi(worker, env, '/api/swipes')).json();
  assert.equal(afterDel.total, 0);
});

test('buildId filtering, skipBreakdown, gpuHotspots, byBuildId comparisons, and drag-cadence-jerk roundtrip', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 40_000,
          buildId: '111aaaa',
          deviceId: 'dev_pixel10',
          deviceName: 'Pixel 10 Pro XL',
          sig: '*432',
          kind: 'S',
          print: 'jets',
          chart: 'globe',
          frames: 200,
          skips: 5,
          pops: 2,
          actions: ['drag'],
          skipEvents: [
            {
              tRelMs: 320,
              kinds: ['held'],
              shownMs: 12.4,
              refreshes: 2,
              cause: 'shown-held',
              phase: 'play',
              jsMs: 2.1,
              stage: 'fluid.advect',
              gpuMs: 14.8,
              fboPasses: 48,
              compiled: false,
              resChanged: false,
              tier: 1,
            },
          ],
          anomalies: [
            { tRelMs: 500, kind: 'drag-cadence-jerk', severity: 'medium', cv: 1.08, zeroFrac: 0.4, maxStepPx: 20, meanStepPx: 7.5, streak: 11 },
          ],
          diagnostics: {
            skipBreakdown: {
              cpuJs: 1,
              shaderCompile: 0,
              fboAlloc: 0,
              gpuBackpressure: 3,
              inputCadence: 1,
              displayExternal: 0,
            },
          },
          gpuMetrics: {
            gpuMsP50: 8.2,
            gpuMsP95: 14.8,
            gpuMsMax: 17.5,
            fboPassesMax: 48,
            drawCallsMax: 72,
            simRes: 192,
            dyeRes: 512,
            childActive: true,
            childRes: 256,
            cuspCount: 2,
            bloomLevels: 3,
            shutTaps: 6,
            compilesInEpisode: 0,
            fboAllocsInEpisode: 1,
            renderW: 1280,
            renderH: 960,
          },
        },
        {
          ts: now - 10_000,
          buildId: '222bbbb',
          deviceId: 'dev_m5',
          deviceName: 'Mac M5',
          sig: '3333',
          kind: 'H',
          print: 'kagome',
          chart: 'disc',
          frames: 300,
          skips: 1,
          pops: 0,
          actions: ['play'],
          diagnostics: {
            skipBreakdown: {
              cpuJs: 0,
              shaderCompile: 1,
              fboAlloc: 0,
              gpuBackpressure: 0,
              inputCadence: 0,
              displayExternal: 0,
            },
          },
          gpuMetrics: {
            gpuMsP50: 2.0,
            gpuMsP95: 3.4,
            gpuMsMax: 4.1,
            fboPassesMax: 12,
            drawCallsMax: 18,
            simRes: 0,
            dyeRes: 0,
            childActive: false,
            childRes: 0,
            cuspCount: 0,
            bloomLevels: 0,
            shutTaps: 0,
            compilesInEpisode: 1,
            fboAllocsInEpisode: 0,
            renderW: 1512,
            renderH: 982,
          },
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);

  // Unfiltered summary aggregates both builds
  const sumAll = await (await callApi(worker, env, '/api/summary')).json();
  assert.deepEqual(sumAll.skipBreakdown, {
    cpuJs: 1,
    shaderCompile: 1,
    fboAlloc: 0,
    gpuBackpressure: 3,
    inputCadence: 1,
    displayExternal: 0,
  });
  assert.equal(sumAll.byBuildId.length, 2);
  assert.equal(sumAll.availableBuilds.length, 2);
  assert.equal(sumAll.gpuHotspots.length, 2);
  assert.equal(sumAll.gpuHotspots[0].sig, '*432');
  assert.equal(sumAll.gpuHotspots[0].gpuMsP95, 14.8);
  assert.equal(sumAll.gpuHotspots[0].fboPassesMax, 48);

  // ?buildId=111aaaa filters summary, episodes, and agent, while keeping availableBuilds
  const sumB1 = await (await callApi(worker, env, '/api/summary?buildId=111aaaa')).json();
  assert.equal(sumB1.kpis.totalEpisodes, 1);
  assert.equal(sumB1.kpis.totalSkips, 5);
  assert.equal(sumB1.kpis.totalPops, 2);
  assert.equal(sumB1.skipBreakdown.gpuBackpressure, 3);
  assert.equal(sumB1.skipBreakdown.shaderCompile, 0);
  assert.equal(sumB1.byBuildId.length, 1);
  assert.equal(sumB1.availableBuilds.length, 2);

  const epB1 = await (await callApi(worker, env, '/api/episodes?buildId=111aaaa')).json();
  assert.equal(epB1.total, 1);
  assert.equal(epB1.episodes[0].buildId, '111aaaa');
  assert.equal(epB1.episodes[0].skipEvents[0].phase, 'play');
  assert.equal(epB1.episodes[0].skipEvents[0].gpuMs, 14.8);
  assert.equal(epB1.episodes[0].skipEvents[0].fboPasses, 48);
  assert.equal(epB1.episodes[0].gpuMetrics.gpuMsP95, 14.8);
  assert.equal(epB1.episodes[0].anomalies[0].kind, 'drag-cadence-jerk');
  assert.equal(epB1.episodes[0].anomalies[0].cv, 1.08);
  assert.equal(epB1.episodes[0].anomalies[0].streak, 11);

  const agentB1 = await (await callApi(worker, env, '/api/agent?buildId=111aaaa')).json();
  assert.equal(agentB1.filters.buildId, '111aaaa');
  assert.equal(agentB1.kpis.totalEpisodes, 1);
  assert.equal(agentB1.skipBreakdown.gpuBackpressure, 3);
  assert.equal(agentB1.gpuHotspots[0].fboPassesMax, 48);
  assert.equal(agentB1.byBuildId[0].buildId, '111aaaa');
  assert.equal(agentB1.byBuildId[0].pops, 2);

  const agentMd = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMd, /Skip Breakdown:/);
  assert.match(agentMd, /## By Build SHA/);
  assert.match(agentMd, /## Top GPU Hotspots/);
});

test('?days=2 filters /api/agent and /api/summary cleanly while hydrating trace and skipEvents on sampled episodes', async () => {
  const { worker, env, now } = makeTestEnv(1796600000000);
  const oldTs = now - 3 * 86400000;
  const recentTs = now - 6 * 3600000;

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'sess-days',
      deviceId: 'dev-days',
      buildId: 'daysbuild',
      episodes: [
        {
          ts: oldTs,
          durationMs: 1000,
          sig: '2222',
          print: 'jets',
          chart: 'flat',
          frames: 60,
          skips: 2,
          fps: 58,
          hz: 60,
        },
        {
          ts: recentTs,
          durationMs: 1200,
          sig: '*642',
          print: 'jets',
          chart: 'disc',
          frames: 72,
          skips: 3,
          fps: 56,
          hz: 60,
          skipEvents: [{ tRelMs: 120, kinds: ['gpu'], refreshes: 1, gpuMs: 19.4 }],
          trace: [
            { op: 'drag', t: 100, dt: 200, x0: 0.4, y0: 0.5, x1: 0.7, y1: 0.4, ptr: 'touch' },
            { op: 'play', t: 400, dt: 500 },
          ],
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);

  const sum2d = await (await callApi(worker, env, '/api/summary?days=2')).json();
  assert.equal(sum2d.window, '2d');
  assert.equal(sum2d.kpis.totalEpisodes, 1);
  assert.equal(sum2d.kpis.totalSkips, 3);

  const agent2d = await (await callApi(worker, env, '/api/agent?days=2')).json();
  assert.equal(agent2d.filters.window, '2d');
  assert.equal(agent2d.kpis.totalEpisodes, 1);
  assert.equal(agent2d.worstEpisodes.length, 1);
  assert.equal(agent2d.worstEpisodes[0].view.sig, '*642');
  assert.equal(agent2d.worstEpisodes[0].skipEvents.length, 1);
  assert.equal(agent2d.worstEpisodes[0].skipEvents[0].kinds[0], 'gpu');
  assert.equal(agent2d.worstEpisodes[0].trace.length, 2);
});

test('SQL pushdown matches JS reference aggregation across summary, swipes, corpus, compact episodes, and coalescing', async () => {
  const now = 1796600000000;
  const { sqlite, worker, env } = makeTestEnv(now);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 3600_000,
          sessionId: 'ses_p1',
          deviceId: 'dev_px',
          deviceName: 'Pixel 10',
          host: 'github-pages',
          app: 'cut',
          buildId: 'sha_a',
          sig: '3333',
          kind: 'H',
          print: 'jets',
          chart: 'disc',
          mode: 'pan',
          frames: 180,
          skips: 4,
          pops: 2,
          popReadbacks: 12,
          maxPopScore: 0.42,
          tierChanges: 1,
          fidGrade: 'soft',
          fidWorstGrade: 'blurry',
          fidPpt: 2.1,
          fidWorstPpt: 2.9,
          ghostMax: 0.78,
          ghostGrade: 'severe',
          ghostStepPx: 14.2,
          edgeSharpness: 0.08,
          centerBlurRatio: 0.41,
          blankFrames: 1,
          fps: 54.5,
          hz: 120,
          handoverMaxMs: 12.4,
          frameWorkMaxMs: 18.2,
          intervalWorstMs: 33.4,
          maxShownLateMs: 24.5,
          actions: ['drag', 'zoom'],
          causes: { 'shown-held': 3, screen: 1 },
          slowNotes: ['fluid.render 9.1 ms', 'script late 4.2 ms'],
          topStages: [{ name: 'fluid.render', ms: 9.1 }, { name: 'fluid.advect', ms: 4.2 }],
          popEvents: [{ tRelMs: 300, kind: 'visual-jump', score: 0.42 }],
          anomalies: [{ tRelMs: 400, kind: 'drag-cadence-jerk', severity: 'medium', cv: 1.1 }],
          skipEvents: [{ tRelMs: 200, kinds: ['held'], shownMs: 24.5 }],
          trace: [{ op: 'drag', t: 50, dt: 120, x0: 0.3, y0: 0.7, x1: 0.6, y1: 0.3, flick: true, ptr: 'touch' }],
          diagnostics: {
            gpuMetrics: { gpuMsP50: 6.5, gpuMsP95: 13.4, gpuMsMax: 16.2, fboPassesMax: 36, drawCallsMax: 52, simRes: 192, dyeRes: 512, compilesInEpisode: 1, fboAllocsInEpisode: 2, renderW: 900, renderH: 1600 },
          },
          swipes: [
            { op: 'drag', target: 'pattern', t: 50, dt: 80, coastMs: 350, x0: 0.3, y0: 0.7, x1: 0.6, y1: 0.3, dist: 0.5, pathLen: 0.52, straightness: 0.96, angleDeg: 307, dir: 'diag', flick: true, ptr: 'touch', vMean: 6.25, vRelease: 4.1, vPeakPx: 2200, stepMaxPx: 38, frames: 25, skips: 2, pops: 1, ghostMax: 0.5, firstFrameMs: 1.8, handedMaxMs: 8.2, surrogate: true },
            { op: 'drag', target: 'pattern', t: 600, dt: 140, coastMs: 200, x0: 0.5, y0: 0.8, x1: 0.5, y1: 0.4, dist: 0.4, pathLen: 0.41, straightness: 0.98, angleDeg: 270, dir: 'vert', flick: true, ptr: 'touch', vMean: 2.86, vRelease: 2.1, vPeakPx: 1500, stepMaxPx: 24, frames: 20, skips: 1, pops: 0, ghostMax: 0.2, firstFrameMs: 2.4, handedMaxMs: 4.1, surrogate: false },
          ],
        },
        {
          ts: now - 1800_000,
          sessionId: 'ses_p1',
          deviceId: 'dev_px',
          deviceName: 'Pixel 10',
          host: 'github-pages',
          app: 'cut',
          buildId: 'sha_b',
          sig: '*432',
          kind: 'S',
          print: 'kagome',
          chart: 'globe',
          frames: 240,
          skips: 0,
          fps: 60,
          hz: 120,
          actions: [],
          playing: true,
          diagnostics: {
            skipBreakdown: { cpuJs: 2, shaderCompile: 1, fboAlloc: 0, gpuBackpressure: 3, inputCadence: 0, displayExternal: 1 },
          },
          swipes: [
            { op: 'drag', target: 'surface', t: 100, dt: 220, coastMs: 0, x0: 0.2, y0: 0.5, x1: 0.7, y1: 0.5, dist: 0.5, pathLen: 0.5, straightness: 1, angleDeg: 0, dir: 'horiz', flick: false, ptr: 'mouse', vMean: 2.27, vRelease: 0.5, vPeakPx: 900, stepMaxPx: 14, frames: 15, skips: 0, pops: 0, ghostMax: 0.1, firstFrameMs: 1.2, handedMaxMs: 1.5, surrogate: false },
          ],
        },
        {
          ts: now - 600_000,
          sessionId: 'ses_m5',
          deviceId: 'dev_m5',
          deviceName: 'Mac M5',
          host: 'spacesheep',
          app: 'cut',
          buildId: 'sha_b',
          sig: '3333',
          kind: 'H',
          print: 'jets',
          chart: 'disc',
          frames: 300,
          skips: 1,
          fps: 59.8,
          hz: 60,
          handoverMaxMs: 6.8,
          actions: ['play'],
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);

  // Compare SQL-backed /api/summary against JS reference buildSummary
  const epRows = sqlite.prepare('SELECT * FROM episodes ORDER BY ts ASC, id ASC').all();
  const devRows = sqlite.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all();
  const swRows = sqlite.prepare('SELECT * FROM swipes ORDER BY ts DESC, id DESC').all();

  const refSummary = buildSummary({
    window: '7d',
    windowStartTs: now - 7 * 86400000,
    windowEndTs: now,
    episodeRows: epRows,
    noDeviceEpisodeRows: epRows,
    noBuildEpisodeRows: epRows,
    deviceRows: devRows,
  });

  // Concurrent coalesced GETs all succeed with exact parity
  const [sRes1, sRes2] = await Promise.all([
    callApi(worker, env, '/api/summary?window=7d'),
    callApi(worker, env, '/api/summary?window=7d'),
  ]);
  assert.equal(sRes1.status, 200);
  assert.equal(sRes2.status, 200);
  const sqlSummary = await sRes1.json();
  const sqlSummary2 = await sRes2.json();
  assert.deepEqual(sqlSummary, sqlSummary2);

  assert.deepEqual(sqlSummary.kpis, refSummary.kpis);
  assert.deepEqual(sqlSummary.skipBreakdown, refSummary.skipBreakdown);
  assert.deepEqual(sqlSummary.byBuildId, refSummary.byBuildId);
  assert.deepEqual(sqlSummary.availableBuilds, refSummary.availableBuilds);
  assert.deepEqual(sqlSummary.gpuHotspots, refSummary.gpuHotspots);
  assert.deepEqual(sqlSummary.timeline, refSummary.timeline);
  assert.deepEqual(sqlSummary.byAction, refSummary.byAction);
  assert.deepEqual(sqlSummary.byPrint, refSummary.byPrint);
  assert.deepEqual(sqlSummary.byOrbifold, refSummary.byOrbifold);
  assert.deepEqual(sqlSummary.byHz, refSummary.byHz);
  assert.deepEqual(sqlSummary.devices, refSummary.devices);
  assert.deepEqual(sqlSummary.sessions, refSummary.sessions);
  assert.equal(sqlSummary.byCombo.length, refSummary.byCombo.length);
  for (let i = 0; i < refSummary.byCombo.length; i++) {
    assert.deepEqual(sqlSummary.byCombo[i], refSummary.byCombo[i]);
  }

  // Compare SQL-backed /api/swipes & /api/swipes/corpus against JS references (including ?sort=vpeak)
  const refSwipes = buildSwipesReport(swRows, devRows, { limit: 50 });
  const refCorpus = buildSwipeCorpus(swRows, devRows, { maxTemplates: 12, maxCombos: 10 });
  const sqlSwipes = await (await callApi(worker, env, '/api/swipes?window=7d&sort=vpeak')).json();
  const sqlCorpus = await (await callApi(worker, env, '/api/swipes/corpus?window=7d')).json();
  assert.deepEqual(sqlSwipes.quantiles, refSwipes.quantiles);
  assert.deepEqual(sqlSwipes.byDir, refSwipes.byDir);
  assert.deepEqual(sqlSwipes.byPtr, refSwipes.byPtr);
  assert.deepEqual(sqlSwipes.byTarget, refSwipes.byTarget);
  assert.deepEqual(sqlCorpus.summary, refCorpus.summary);
  const sortArch = (arr) => [...arr].sort((a, b) => b.count - a.count || `${a.ptr}|${a.dir}|${a.flick}`.localeCompare(`${b.ptr}|${b.dir}|${b.flick}`));
  assert.deepEqual(sortArch(sqlCorpus.archetypes), sortArch(refCorpus.archetypes));

  // Verify ?compact=1 omits heavy detail blobs while keeping dashboard fields
  const compactRes = await (await callApi(worker, env, '/api/episodes?compact=1&limit=10')).json();
  assert.equal(compactRes.total, 3);
  const pxEp = compactRes.episodes.find((e) => e.deviceId === 'dev_px' && e.skips === 4);
  assert.ok(pxEp);
  assert.equal(pxEp.gpuMetrics.gpuMsP95, 13.4);
  assert.equal(pxEp.anomalies.length, 1);
  assert.equal(pxEp.skipEvents, undefined);
  assert.equal(pxEp.trace, undefined);
  assert.equal(pxEp.fidelity, undefined);
});

test('During use counts input and the next minute on that page, preserving all frames and grades elsewhere', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const start = now - 12 * 3600000;
  const row = (ms, extra = {}) => ({
    ts: start + ms, deviceId: 'fixture_phone', sessionId: 'fixture_session', app: 'orbiflow',
    sig: 'iif', print: 'jets', chart: 'disc', host: 'github-pages', frames: 100, skips: 1,
    actions: ['ambient'], ...extra,
  });
  const episodes = [
    row(-1, { fidGrade: 'blurry' }), // nothing reaches back before the pan
    row(0, { actions: ['pan'], skips: 19, frames: 162, fidGrade: 'sharp', fidWorstGrade: 'blurry' }),
    row(10, { deviceId: 'fixture_laptop' }), row(20, { app: 'cut' }), row(30, { sessionId: 'other' }),
    row(40, { diagnostics: { ui: { focused: false } } }),
    row(50, { diagnostics: { ui: { idleSleep: true } } }),
    row(60, { frames: 0, skips: 0, fidGrade: 'blurry' }),
    row(70, { diagnostics: { ui: { focused: false, framed: true } }, fidGrade: 'soft' }),
    row(80, { diagnostics: { ui: { focused: false } }, reason: 'pagehide' }),
    row(59999, { actions: ['play'], fidGrade: 'sharp' }),
    row(60000, { actions: ['play'], fidGrade: 'blurry' }),
    row(90000, { actions: ['play', 'zoom'], fidGrade: 'sharp' }),
    row(140000, { actions: ['play-gen'] }),
    row(8 * 3600000, { actions: ['play'], skips: 900, frames: 90000, fidGrade: 'blurry' }),
  ];
  const res = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes: [...episodes].reverse() }) });
  assert.ok(res.ok);
  const { kpis } = await (await callApi(worker, env, '/api/summary')).json();
  assert.deepEqual(kpis.interaction, {
    windowMs: 60000, episodes: 7, skips: 24, frames: 662, skipRatePer1kFrames: 36.25,
    gradedEpisodes: 4, softEpisodes: 1, blurryEpisodes: 1, blurryPct: 25,
  });
  assert.equal(kpis.totalEpisodes, episodes.length);
  assert.equal(kpis.totalSkips, episodes.reduce((a, ep) => a + ep.skips, 0));
  assert.equal(kpis.totalFrames, episodes.reduce((a, ep) => a + ep.frames, 0));
  const rows = sqlite.prepare('SELECT * FROM episodes ORDER BY ts DESC').all();
  assert.deepEqual(kpis.interaction, buildSummary({ episodeRows: rows, window: '7d', windowStartTs: start - 1, windowEndTs: now }).kpis.interaction);
  assert.deepEqual(kpis.interaction, (await (await callApi(worker, env, '/agent.json')).json()).kpis.interaction);
  assert.match(await (await callApi(worker, env, '/agent.md')).text(), /During use.+36.25 skips.+1 blurry.+4 graded/);

  const onlyOtherDevice = await (await callApi(worker, env, '/api/summary?device=fixture_laptop')).json();
  assert.equal(onlyOtherDevice.kpis.totalEpisodes, 1);
  assert.equal(onlyOtherDevice.kpis.interaction.skipRatePer1kFrames, null);
  assert.equal(onlyOtherDevice.kpis.interaction.blurryPct, null);
  const cropped = await (await callApi(worker, env, '/api/summary?bucketFrom=' + (start + 70) + '&bucketTo=' + (start + 60000))).json();
  assert.equal(cropped.kpis.interaction.episodes, 0, 'input outside the filters cannot qualify episodes');
  const { episodes: exported } = await (await callApi(worker, env, '/api/export?format=json')).json();
  assert.equal(exported.find((ep) => ep.ts === start + 80).fidGradeReported, false, 'no measured grade in this row');
  sqlite.close();
});

test('3,000-episode + 3,000-swipe scale test: zero truncation and sub-10ms Worker JS CPU per request', async () => {
  const now = 1796600000000;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);

  // Populate 3,000 episodes and 3,000 swipes with realistic multi-KB JSON blobs
  sqlite.exec('BEGIN');
  const insDev = sqlite.prepare(`
    INSERT INTO devices (device_id, auto_name, device_class, os, browser, gpu, vp, dpr, first_seen, last_seen, episode_count, total_skips, total_pops)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (let d = 0; d < 10; d++) {
    insDev.run(`dev_${d}`, `Device ${d}`, d < 5 ? 'mobile_mid' : 'desktop', 'Android 17', 'Chrome 158', 'Mali-G715', '448x875', 2.25, now - 86400000, now, 300, 300, 30);
  }
  const bigSkipEvents = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({
    tRelMs: i * 100, kinds: ['shown-held'], shownMs: 18.5, clockMs: 33.3, cause: 'shown-held', stage: 'fluid.render',
  })));
  const bigTrace = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({
    op: 'drag', t: i * 200, dt: 90, x0: 0.3, y0: 0.7, x1: 0.6, y1: 0.3, flick: true, ptr: 'touch',
  })));
  const insEp = sqlite.prepare(`
    INSERT INTO episodes (
      ts, received_at, episode_start_ts, duration_ms, session_id, device_id, device_name,
      host, app, build_id, reason, sig, kind, print, chart, mode,
      frames, skips, pops, tier_changes, max_pop_score, fid_grade, fid_worst_grade,
      fps, hz, handover_max_ms, frame_work_max_ms, interval_worst_ms, max_shown_late_ms,
      primary_action, actions_json, causes_json, slow_notes_json, top_stages_json,
      skip_events_json, pop_events_json, diagnostics_json, trace_json, device_json,
      ghost_max, anomaly_count, anomalies_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insSw = sqlite.prepare(`
    INSERT INTO swipes (
      episode_id, ts, device_id, sig, kind, print, chart, mode, op, target,
      dt_ms, coast_ms, x0, y0, x1, y1, dist, path_len, straightness, angle_deg, dir,
      flick, ptr, fingers, v_mean, v_release, v_peak_px, step_max_px, frames, skips, pops, handed_max_ms, surrogate
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'drag', 'pattern', ?, ?, 0.4, 0.7, 0.5, 0.3, ?, ?, 0.95, 270, ?, ?, 'touch', 1, ?, ?, ?, ?, 30, ?, 0, ?, 1)
  `);
  const sigs = ['3333', '*432', '24∞', '*237', '2222', '*642'];
  const prints = ['jets', 'kagome', 'chain', 'pebbles'];
  const charts = ['disc', 'uhp', 'globe'];
  const dirs = ['vert', 'diag', 'horiz'];
  for (let i = 0; i < 3000; i++) {
    const ts = now - (3000 - i) * 10000;
    const skips = i % 3 === 0 ? 3 : 0;
    const pops = i % 10 === 0 ? 1 : 0;
    const diag = i % 5 === 0
      ? JSON.stringify({ skipBreakdown: { cpuJs: 1, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 2, inputCadence: 0, displayExternal: 0 }, gpuMetrics: { gpuMsP50: 5.1, gpuMsP95: 11.2, gpuMsMax: 14.5, fboPassesMax: 27, drawCallsMax: 44 } })
      : '{}';
    const info = insEp.run(
      ts, ts, ts - 1500, 1500, `ses_${i % 40}`, `dev_${i % 10}`, `Device ${i % 10}`,
      'github-pages', 'cut', i < 1500 ? 'build_old' : 'build_new', 'burst',
      sigs[i % sigs.length], 'H', prints[i % prints.length], charts[i % charts.length], 'pan',
      120, skips, pops, i % 15 === 0 ? 1 : 0, pops ? 0.31 : 0.05, 'sharp', i % 7 === 0 ? 'blurry' : 'sharp',
      59.2, 120, 4.1 + (i % 9), 6.2 + (i % 7), 16.7 + (skips ? 16.7 : 0), skips ? 14.2 : 1.1,
      i % 2 === 0 ? 'drag' : 'play', i % 2 === 0 ? '["drag"]' : '["play"]',
      skips ? '{"shown-held":3}' : '{}', skips ? '["fluid.render 4.1 ms"]' : '[]',
      '[{"name":"fluid.render","ms":4.1},{"name":"fluid.advect","ms":2.3}]',
      bigSkipEvents, pops ? '[{"kind":"visual-jump","score":0.31}]' : '[]', diag, bigTrace,
      '{"os":"Android 17","browser":"Chrome 158","gpu":"Mali-G715"}',
      i % 12 === 0 ? 0.82 : 0.1, i % 20 === 0 ? 1 : 0,
      i % 20 === 0 ? '[{"kind":"severe-ghosting"}]' : '[]'
    );
    insSw.run(
      Number(info.lastInsertRowid), ts, `dev_${i % 10}`, sigs[i % sigs.length], 'H', prints[i % prints.length], charts[i % charts.length], 'pan',
      70 + (i % 180), 300 + (i % 500), 0.15 + (i % 40) * 0.01, 0.16 + (i % 40) * 0.01,
      dirs[i % 3], i % 3 === 0 ? 0 : 1, 1.2 + (i % 20) * 0.2, 0.9 + (i % 15) * 0.15,
      1200 + (i % 1500), 18 + (i % 25), skips ? 1 : 0, 2.5 + (i % 12)
    );
  }
  sqlite.exec('COMMIT');

  // Instrument D1 adapter to separate SQLite time (runs remotely in D1) from Worker JS time
  // (Both by what the thread itself has worked, where Node tells it: a machine with other work to do holds a request up for as long as it likes. Until Sun 27 Dec 2026 it was
  // the clock, and of questions that wait beside each other each had the whole wait taken off: a summary took 60 to 90 ms less than nothing, whatever the worker did)
  const worked = process.threadCpuUsage ? () => { const t = process.threadCpuUsage(); return (t.user + t.system) / 1000; } : () => performance.now();
  let sqlMs = 0;
  const timed = (ask) => { const t0 = worked(), r = ask(); sqlMs += worked() - t0; return r; };
  const baseDb = createD1Adapter(sqlite);
  const timedDb = {
    prepare(sql) {
      const wrap = (stmt) => ({
        bind(...args) { return wrap(stmt.bind(...args)); },
        run: () => timed(() => stmt.run()), first: (col) => timed(() => stmt.first(col)), all: () => timed(() => stmt.all()),
      });
      return wrap(baseDb.prepare(sql));
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };
  const worker = createWorkerHandler({ now: () => now });
  const env = { DB: timedDb };

  // Warmup once so V8 JIT compiles hot functions
  await callApi(worker, env, '/api/summary?window=7d');

  // (the least of as many calls as it takes, five at the most: the work is the same in each)
  const measureJs = async (endpoint, most) => {
    let jsMs = Infinity, res = null, body = '';
    for (let i = 0; i < 5 && jsMs >= most; i++) {
      sqlMs = 0;
      const t0 = worked();
      res = await callApi(worker, env, endpoint);
      body = await res.text();
      jsMs = Math.min(jsMs, worked() - t0 - sqlMs);
    }
    return { status: res.status, jsMs, bytes: body.length, json: JSON.parse(body) };
  };

  const sum = await measureJs('/api/summary?window=7d', 15);
  assert.equal(sum.status, 200);
  assert.equal(sum.json.kpis.totalEpisodes, 3000, 'must aggregate all 3,000 rows without truncation');
  assert.equal(sum.json.kpis.totalSkips, 3000);
  assert.ok(sum.json.byCombo.length <= 100);
  assert.ok(sum.bytes < 300_000, `summary payload should stay compact (got ${sum.bytes} bytes)`);
  assert.ok(sum.jsMs < 15, `summary JS time should stay tiny (got ${sum.jsMs.toFixed(2)} ms)`);

  const eps = await measureJs('/api/episodes?window=7d&limit=100&compact=1', 10);
  assert.equal(eps.status, 200);
  assert.equal(eps.json.total, 3000);
  assert.equal(eps.json.episodes.length, 100);
  assert.ok(eps.bytes < 200_000, `compact episodes payload should stay small (got ${eps.bytes} bytes)`);
  assert.ok(eps.jsMs < 10, `compact episodes JS time should stay tiny (got ${eps.jsMs.toFixed(2)} ms)`);

  const sw = await measureJs('/api/swipes?window=7d&limit=50', 10);
  assert.equal(sw.status, 200);
  assert.equal(sw.json.total, 3000);
  assert.equal(sw.json.totalSwipes, 3000);
  assert.ok(sw.jsMs < 10, `swipes JS time should stay tiny (got ${sw.jsMs.toFixed(2)} ms)`);

  const corp = await measureJs('/api/swipes/corpus?window=7d', 10);
  assert.equal(corp.status, 200);
  assert.equal(corp.json.summary.totalSwipes, 3000);
  assert.ok(corp.jsMs < 10, `swipe corpus JS time should stay tiny (got ${corp.jsMs.toFixed(2)} ms)`);

  const ag = await measureJs('/agent.json?window=7d', 15);
  assert.equal(ag.status, 200);
  assert.equal(ag.json.kpis.totalEpisodes, 3000);
  assert.equal(ag.json.swipesSummary.totalSwipes, 3000);
  assert.ok(ag.jsMs < 15, `agent.json JS time should stay tiny (got ${ag.jsMs.toFixed(2)} ms)`);
});

test('TTL cache serves repeat GETs cleanly, invalidates on PATCH/DELETE, and serves stale snapshot on D1 overload', async () => {
  let fakeNow = 1796600000000;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const baseDb = createD1Adapter(sqlite);
  let failReads = false;
  let readQueries = 0;
  const flakyDb = {
    prepare(sql) {
      const wrap = (stmt) => ({
        bind(...args) { return wrap(stmt.bind(...args)); },
        async run() { return stmt.run(); },
        async first(col) {
          if (failReads && /^\s*(WITH|SELECT)/i.test(sql)) throw new Error('D1_ERROR: D1 DB is overloaded.');
          readQueries++;
          return stmt.first(col);
        },
        async all() {
          if (failReads && /^\s*(WITH|SELECT)/i.test(sql)) throw new Error('D1_ERROR: D1 DB is overloaded.');
          readQueries++;
          return stmt.all();
        },
      });
      return wrap(baseDb.prepare(sql));
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };
  const worker = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 25000 });
  const env = { DB: flakyDb };

  await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({ ts: fakeNow - 1000, deviceId: 'dev_c', deviceName: 'Orig', skips: 2, frames: 60 }),
  });

  // First GET populates cache
  readQueries = 0;
  const r1 = await callApi(worker, env, '/api/summary?window=7d');
  assert.equal(r1.status, 200);
  assert.ok(readQueries > 0);
  const j1 = await r1.json();
  assert.equal(j1.kpis.totalEpisodes, 1);

  // Repeat GET within TTL hits cache with 0 DB reads
  readQueries = 0;
  const r2 = await callApi(worker, env, '/api/summary?window=7d');
  assert.equal(r2.status, 200);
  assert.equal(readQueries, 0);

  // PATCH invalidates cache immediately
  await callApi(worker, env, '/api/devices/dev_c', {
    method: 'PATCH',
    body: JSON.stringify({ alias: 'Renamed Dev' }),
  });
  const r3 = await callApi(worker, env, '/api/summary?window=7d');
  assert.equal(r3.status, 200);
  const j3 = await r3.json();
  assert.equal(j3.devices[0].deviceLabel, 'Renamed Dev');

  // After TTL expires, if D1 throws overload, worker serves stale snapshot with X-Telemetry-Stale: 1
  fakeNow += 30000;
  failReads = true;
  const rStale = await callApi(worker, env, '/api/summary?window=7d');
  assert.equal(rStale.status, 200);
  assert.equal(rStale.headers.get('x-telemetry-stale'), '1');
  const jStale = await rStale.json();
  assert.equal(jStale.devices[0].deviceLabel, 'Renamed Dev');
});

test('Chunked IN (...) queries handle >= 150 IDs with <= 90 bind parameters per query across /api/agent, querySummaryFromDb, and querySwipesFromDb', async () => {
  const now = 1796600000000;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);

  // Seed 180 disjoint episodes across 4 buckets (45 skipped, 45 popped, 45 ghosted, 45 anomaly)
  // plus 180 distinct sessions and 180 distinct swipe combos so every dynamic IN (...) sees >= 150 IDs.
  sqlite.exec('BEGIN');
  sqlite.prepare(`
    INSERT INTO devices (device_id, auto_name, device_class, os, browser, gpu, vp, dpr, first_seen, last_seen, episode_count, total_skips, total_pops)
    VALUES ('dev_many', 'Mac M5', 'desktop', 'macOS 15', 'Chrome 158', 'Apple M5', '1512x982', 2, ?, ?, 180, 90, 45)
  `).run(now - 86400000, now);

  const insEp = sqlite.prepare(`
    INSERT INTO episodes (
      ts, received_at, episode_start_ts, duration_ms, session_id, device_id, device_name,
      host, app, build_id, reason, sig, kind, print, chart, mode,
      frames, skips, pops, tier_changes, max_pop_score, fid_grade, fid_worst_grade,
      fps, hz, handover_max_ms, frame_work_max_ms, interval_worst_ms, max_shown_late_ms,
      primary_action, actions_json, causes_json, slow_notes_json, top_stages_json,
      skip_events_json, pop_events_json, diagnostics_json, trace_json, device_json,
      ghost_max, anomaly_count, anomalies_json
    ) VALUES (?, ?, ?, 1200, ?, 'dev_many', 'Mac M5', 'spacesheep', 'cut', 'sha_many', 'burst', ?, 'S', 'jets', 'globe', 'play',
      120, ?, ?, 0, ?, 'sharp', 'sharp', 58.0, 60, 8.5, 9.0, 22.0, 10.0,
      'play', '["play"]', '{}', '[]', '[]', '[]', '[]', '{}', '[]', '{}', ?, ?, ?)
  `);
  const insSw = sqlite.prepare(`
    INSERT INTO swipes (
      episode_id, ts, device_id, sig, kind, print, chart, mode, op, target,
      dt_ms, coast_ms, x0, y0, x1, y1, dist, path_len, straightness, angle_deg, dir,
      flick, ptr, fingers, v_mean, v_release, v_peak_px, step_max_px, frames, skips, pops, handed_max_ms, surrogate
    ) VALUES (?, ?, 'dev_many', ?, 'S', 'jets', 'globe', ?, 'drag', 'pattern',
      110, 200, 0.3, 0.5, 0.6, 0.5, 0.3, 0.3, 0.99, 0, 'horiz',
      1, 'mouse', 1, 2.5, 1.5, 1100, 18, 20, 1, 0, 3.0, 0)
  `);

  for (let i = 0; i < 180; i++) {
    const ts = now - (180 - i) * 60000;
    const sig = `sig_${i}`;
    const bucket = Math.floor(i / 45);
    const skips = bucket === 0 ? 2 : 0;
    const pops = bucket === 1 ? 1 : 0;
    const popScore = bucket === 1 ? 0.35 : 0;
    const ghostMax = bucket === 2 ? 0.75 : 0.1;
    const anomCnt = bucket === 3 ? 1 : 0;
    const anomJson = bucket === 3 ? '[{"kind":"center-pixelated"}]' : '[]';
    const info = insEp.run(ts, ts, ts - 1200, `ses_many_${i}`, sig, skips, pops, popScore, ghostMax, anomCnt, anomJson);
    insSw.run(Number(info.lastInsertRowid), ts, sig, `mode_${i}`);
  }
  sqlite.exec('COMMIT');

  let maxBindParams = 0;
  let bindCalls = 0;
  const baseDb = createD1Adapter(sqlite);
  const guardedDb = {
    prepare(sql) {
      const wrap = (stmt) => ({
        bind(...args) {
          bindCalls += 1;
          if (args.length > maxBindParams) maxBindParams = args.length;
          assert.ok(
            args.length <= 90,
            `Expected <= 90 bind parameters for D1 safety, got ${args.length} in SQL: ${sql.slice(0, 120)}`
          );
          return wrap(stmt.bind(...args));
        },
        run: () => stmt.run(),
        first: (col) => stmt.first(col),
        all: () => stmt.all(),
      });
      return wrap(baseDb.prepare(sql));
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };

  const worker = createWorkerHandler({ now: () => now });
  const env = { DB: guardedDb };

  // 1. /api/agent?days=2&top=45&recent=45 fetches 4 disjoint buckets of 45 (180 unique episode IDs >= 150)
  const agentRes = await callApi(worker, env, '/api/agent?days=2&top=45&recent=45');
  assert.equal(agentRes.status, 200);
  const agentJson = await agentRes.json();
  assert.equal(agentJson.kpis.totalEpisodes, 180);
  assert.equal(agentJson.worstEpisodes.length, 45);
  assert.equal(agentJson.worstPoppedEpisodes.length, 45);
  assert.equal(agentJson.worstGhostEpisodes.length, 45);
  assert.equal(agentJson.recentAnomalyEpisodes.length, 45);
  assert.equal(agentJson.recentIssueEpisodes.length, 45);

  // 2. querySummaryFromDb with 180 sessions chunks session_id IN (...)
  const sumRes = await querySummaryFromDb(
    guardedDb,
    { whereSql: 'WHERE ts >= ?', whereParams: [now - 2 * 86400000] },
    { sessionLimit: 180, includeSessions: true, includeTimeline: false, includeDevices: false, includeAvailableBuilds: false }
  );
  assert.equal(sumRes.sessions.length, 180);
  assert.ok(sumRes.sessions.every((s) => Array.isArray(s.steps) && s.steps.length === 1));

  // 3. querySwipesFromDb hydrates combo sample swipes cleanly via chunked swipes WHERE id IN (...)
  const swRes = await querySwipesFromDb(
    guardedDb,
    { whereSql: 'WHERE ts >= ?', whereParams: [now - 2 * 86400000], limit: 1, offset: 0 },
    { includePage: true, includeRecent: false, includeArchetypes: false, maxCombos: 25 }
  );
  assert.ok(swRes.report.byCombo.length >= 15);
  assert.ok(swRes.report.byCombo.every((c) => c.sampleSwipe && c.sampleSwipe.id > 0));

  assert.ok(bindCalls > 0);
  assert.ok(maxBindParams <= 90, `maxBindParams=${maxBindParams} must stay <= 90`);
});

test('serveCachedGet caches /api/health & /api/agent and serves stale snapshot on D1 daily limit errors', async () => {
  let fakeNow = 1_700_000_000_000;
  let healthCalls = 0;
  let failDailyLimit = false;
  const db = {
    prepare(sql) {
      return {
        bind() { return this; },
        async run() { return { meta: { changes: 0 } }; },
        async first() {
          if (failDailyLimit) throw new Error('D1_ERROR: exceeded daily row read limit');
          if (sql.includes('COUNT(*)')) {
            healthCalls += 1;
            return { n: 7 };
          }
          return null;
        },
        async all() {
          if (failDailyLimit) throw new Error('D1_ERROR: exceeded daily row read limit');
          return { results: [] };
        },
      };
    },
    async batch() { return []; },
  };
  const worker = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 120000 });
  const env = { DB: db };

  const h1 = await callApi(worker, env, '/api/health');
  assert.equal(h1.status, 200);
  assert.match(h1.headers.get('cache-control') || '', /max-age=120/);
  const callsAfterFirst = healthCalls;
  assert.ok(callsAfterFirst >= 1);
  const h2 = await callApi(worker, env, '/api/health');
  assert.equal(h2.status, 200);
  assert.equal(healthCalls, callsAfterFirst, 'second /api/health within TTL hits memCache');

  const a1 = await callApi(worker, env, '/agent.json');
  assert.equal(a1.status, 200);
  assert.match(a1.headers.get('cache-control') || '', /max-age=60/);

  fakeNow += 125000;
  failDailyLimit = true;
  const hStale = await callApi(worker, env, '/api/health');
  assert.equal(hStale.status, 200);
  assert.equal(hStale.headers.get('x-telemetry-stale'), '1');
});

test('D1 cache_snapshots serves cross-isolate reads in 1 PK lookup, extends when unchanged, and invalidates on PATCH/DELETE', async () => {
  let fakeNow = 1_796_700_000_000;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const baseDb = createD1Adapter(sqlite);
  let heavyEpisodeScans = 0;
  const trackedDb = {
    prepare(sql) {
      const wrap = (stmt) => ({
        bind(...args) { return wrap(stmt.bind(...args)); },
        run: () => stmt.run(),
        first(col) {
          if (/FROM\s+episodes\b/i.test(sql) && !/SELECT\s+COALESCE\(\(SELECT\s+MAX\(id\)/i.test(sql)) {
            heavyEpisodeScans++;
          }
          return stmt.first(col);
        },
        all() {
          if (/FROM\s+episodes\b/i.test(sql)) heavyEpisodeScans++;
          return stmt.all();
        },
      });
      return wrap(baseDb.prepare(sql));
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };
  const env = { DB: trackedDb };

  // Two distinct Worker isolates simulating two different Cloudflare PoPs (e.g. SJC and LAX)
  const workerSjc = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });
  const workerLax = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });

  await callApi(workerSjc, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({ ts: fakeNow - 1000, deviceId: 'dev_pop', deviceName: 'M5 Max', skips: 3, frames: 120, sig: '3333', print: 'jets', chart: 'disc' }),
  });

  // 1. SJC computes summary and writes D1 snapshot
  heavyEpisodeScans = 0;
  const r1 = await callApi(workerSjc, env, '/api/summary?window=7d');
  assert.equal(r1.status, 200);
  assert.ok(heavyEpisodeScans > 0, 'cold miss runs summary queries');
  const j1 = await r1.json();
  assert.equal(j1.kpis.totalEpisodes, 1);

  // 2. LAX (separate isolate, empty memCache!) hits D1 cache_snapshots with ZERO episode table scans!
  heavyEpisodeScans = 0;
  const r2 = await callApi(workerLax, env, '/api/summary?window=7d');
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('x-telemetry-cache'), 'd1-snapshot');
  assert.equal(heavyEpisodeScans, 0, 'cross-PoP hit must not re-scan episodes table');
  assert.deepEqual(await r2.json(), j1);

  // 3. Even after 10 minutes (> 5m TTL), if no new episodes arrived, data_version unchanged -> still D1 snapshot hit!
  fakeNow += 10 * 60 * 1000;
  const workerEwr = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });
  heavyEpisodeScans = 0;
  const r3 = await callApi(workerEwr, env, '/api/summary?window=7d');
  assert.equal(r3.status, 200);
  assert.equal(r3.headers.get('x-telemetry-cache'), 'd1-snapshot');
  assert.equal(heavyEpisodeScans, 0, 'unchanged data_version extends D1 snapshot freshness');

  // 4. After a new episode arrives AND TTL is expired, snapshot recomputes cleanly
  await callApi(workerEwr, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({ ts: fakeNow - 500, deviceId: 'dev_pop', deviceName: 'M5 Max', skips: 1, frames: 60, sig: '3333', print: 'jets', chart: 'disc' }),
  });
  const workerSfo = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });
  heavyEpisodeScans = 0;
  const r4 = await callApi(workerSfo, env, '/api/summary?window=7d');
  assert.equal(r4.status, 200);
  assert.ok(heavyEpisodeScans > 0, 'changed data_version after TTL recomputes');
  const j4 = await r4.json();
  assert.equal(j4.kpis.totalEpisodes, 2);

  // 5. PATCH clears D1 cache_snapshots so another isolate immediately sees updated alias
  await callApi(workerSfo, env, '/api/devices/dev_pop', {
    method: 'PATCH',
    body: JSON.stringify({ alias: 'Renamed M5' }),
  });
  const workerIad = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });
  const r5 = await callApi(workerIad, env, '/api/summary?window=7d');
  const j5 = await r5.json();
  assert.equal(j5.devices[0].deviceLabel, 'Renamed M5');
});

test('/api/swipes?includeCorpus=1 combines swipes + corpus and handleIngest coalesces batch device upserts & dedupes anomaly spam', async () => {
  let fakeNow = 1_796_700_000_000;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const baseDb = createD1Adapter(sqlite);
  let deviceUpsertCount = 0;
  const countedDb = {
    prepare(sql) {
      const stmt = baseDb.prepare(sql);
      if (/INSERT\s+INTO\s+devices\b/i.test(sql)) {
        const origBind = stmt.bind.bind(stmt);
        return {
          bind(...args) {
            deviceUpsertCount++;
            return origBind(...args);
          },
          run: () => stmt.run(),
          first: (col) => stmt.first(col),
          all: () => stmt.all(),
        };
      }
      return stmt;
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };
  const worker = createWorkerHandler({ now: () => fakeNow, burstDedupeMs: 45000 });
  const env = { DB: countedDb };

  // 1. Batch of 3 episodes from the same device -> only 1 device upsert!
  deviceUpsertCount = 0;
  const batchRes = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      episodes: [
        {
          ts: fakeNow - 20000, deviceId: 'dev_b', sessionId: 'ses_b', sig: '22∞', print: 'jets', chart: 'ring',
          reason: 'idle', frames: 120, skips: 2, pops: 1,
          swipes: [{ op: 'drag', target: 'pattern', t: 10, dt: 90, x0: 0.3, y0: 0.7, x1: 0.6, y1: 0.3, dist: 0.5, dir: 'diag', flick: true, ptr: 'touch', vMean: 5.5, vRelease: 3.1, vPeakPx: 1800, stepMaxPx: 25, frames: 20, skips: 1, pops: 0 }],
        },
        {
          ts: fakeNow - 10000, deviceId: 'dev_b', sessionId: 'ses_b', sig: '22∞', print: 'jets', chart: 'ring',
          reason: 'idle', frames: 120, skips: 3, pops: 0,
        },
        {
          ts: fakeNow - 5000, deviceId: 'dev_b', sessionId: 'ses_b', sig: '22∞', print: 'jets', chart: 'ring',
          reason: 'hidden', frames: 0, skips: 0, pops: 0, // empty 0-frame hidden heartbeat -> dropped!
        },
      ],
    }),
  });
  assert.equal(batchRes.status, 200);
  const bj = await batchRes.json();
  assert.equal(bj.inserted, 2);
  assert.equal(bj.droppedEmpty, 1);
  assert.equal(deviceUpsertCount, 1, 'same-device batch must issue only 1 device upsert');

  const devRow = sqlite.prepare('SELECT episode_count, total_skips, total_pops FROM devices WHERE device_id = ?').get('dev_b');
  assert.equal(devRow.episode_count, 2);
  assert.equal(devRow.total_skips, 5);
  assert.equal(devRow.total_pops, 1);

  // 2. Repeated identical anomaly-only burst (0 skips, 0 pops) within 45s is deduplicated
  const anomBurst = {
    ts: fakeNow, deviceId: 'dev_b', sessionId: 'ses_b', sig: '22∞', print: 'jets', chart: 'ring',
    reason: 'burst', frames: 288, skips: 0, pops: 0, anomalyCount: 3,
    anomalies: [{ kind: 'center-pixelated', severity: 'medium' }],
  };
  const a1 = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify(anomBurst) })).json();
  assert.equal(a1.inserted, 1);

  fakeNow += 5000;
  const a2 = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ ...anomBurst, ts: fakeNow }) })).json();
  assert.equal(a2.inserted, 0);
  assert.equal(a2.deduplicated, 1);

  // After 45s window passes, it is accepted again
  fakeNow += 46000;
  const a3 = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ ...anomBurst, ts: fakeNow }) })).json();
  assert.equal(a3.inserted, 1);

  // 3. /api/swipes?includeCorpus=1 returns both swipes report and corpus matching /api/swipes/corpus
  const comb = await (await callApi(worker, env, '/api/swipes?window=7d&limit=50&includeCorpus=1')).json();
  const corp = await (await callApi(worker, env, '/api/swipes/corpus?window=7d')).json();
  assert.equal(comb.totalSwipes, 1);
  assert.ok(comb.corpus, 'includeCorpus=1 must attach corpus');
  assert.deepEqual(comb.corpus.summary, corp.summary);
  assert.deepEqual(comb.corpus.archetypes, corp.archetypes);
  assert.deepEqual(comb.corpus.combos, corp.combos);
});

test('Schema v5: records client IP from Cloudflare/proxy headers and surfaces across API, agent, and CSV export', async () => {
  const { worker, env, sqlite } = makeTestEnv();

  // 1. Ingest with CF-Connecting-IP
  const r1 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.42', 'X-Forwarded-For': '198.51.100.9, 10.0.0.1' },
    body: JSON.stringify({
      deviceId: 'dev_ip_1',
      sessionId: 'ses_ip_1',
      sig: '*432',
      print: 'jets',
      chart: 'poincare',
      frames: 120,
      skips: 2,
      device: { deviceId: 'dev_ip_1', os: 'macOS', browser: 'Chrome', vp: '1440x900', dpr: 2 },
    }),
  });
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.equal(j1.inserted, 1);

  // 2. Fallback to X-Forwarded-For first hop when CF-Connecting-IP absent
  const r2 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'X-Forwarded-For': '2001:db8::7, 10.0.0.2' },
    body: JSON.stringify({
      deviceId: 'dev_ip_2',
      sessionId: 'ses_ip_2',
      sig: '22∞',
      print: 'jets',
      chart: 'ring',
      frames: 90,
      skips: 0,
      device: { deviceId: 'dev_ip_2', os: 'Android', browser: 'Chrome', vp: '412x915', dpr: 3 },
    }),
  });
  assert.equal(r2.status, 200);

  // 3. Subsequent ingest for dev_ip_1 with no IP header preserves devices.last_ip
  const r3 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      deviceId: 'dev_ip_1',
      sessionId: 'ses_ip_1',
      sig: '*432',
      print: 'jets',
      chart: 'poincare',
      frames: 60,
      skips: 0,
    }),
  });
  assert.equal(r3.status, 200);

  // Verify DB rows directly
  const dev1 = sqlite.prepare('SELECT last_ip FROM devices WHERE device_id = ?').get('dev_ip_1');
  const dev2 = sqlite.prepare('SELECT last_ip FROM devices WHERE device_id = ?').get('dev_ip_2');
  assert.equal(dev1.last_ip, '203.0.113.42');
  assert.equal(dev2.last_ip, '2001:db8::7');

  // Verify /api/summary, /api/episodes (compact & full), /api/episodes/:id, /agent.json, /api/export CSV
  const sum = await (await callApi(worker, env, '/api/summary?window=7d')).json();
  const sumDev1 = sum.devices.find((d) => d.deviceId === 'dev_ip_1');
  const sumDev2 = sum.devices.find((d) => d.deviceId === 'dev_ip_2');
  assert.equal(sumDev1.lastIp, '203.0.113.42');
  assert.equal(sumDev2.lastIp, '2001:db8::7');

  const compactEps = await (await callApi(worker, env, '/api/episodes?window=7d&compact=1')).json();
  const ep1Compact = compactEps.episodes.find((e) => e.id === j1.ids[0]);
  const ep3Compact = compactEps.episodes.find((e) => e.id === (j1.ids[0] + 2));
  assert.equal(ep1Compact.clientIp, '203.0.113.42');
  assert.equal(ep3Compact.clientIp, '');

  const ep1Full = await (await callApi(worker, env, `/api/episodes/${j1.ids[0]}`)).json();
  assert.equal(ep1Full.clientIp, '203.0.113.42');
  assert.equal(ep1Full.device.ip, '203.0.113.42');

  const agent = await (await callApi(worker, env, '/agent.json?window=7d')).json();
  const agentDev1 = agent.devices.find((d) => d.deviceId === 'dev_ip_1');
  assert.equal(agentDev1.lastIp, '203.0.113.42');

  const csv = await (await callApi(worker, env, '/api/export?format=csv&window=7d')).text();
  const [headerLine, ...dataLines] = csv.trim().split('\n');
  assert.ok(headerLine.endsWith(',clientIp,clientLocation'), `CSV header should end with clientIp,clientLocation: ${headerLine}`);
  assert.ok(dataLines.some((l) => l.endsWith(',203.0.113.42,')));
  assert.ok(dataLines.some((l) => l.endsWith(',2001:db8::7,')));
});

test('Schema v5: metered Cloudflare D1 usage accumulates meta.rows_read/rows_written/size_after into /api/usage & /api/summary', async () => {
  let fakeNow = Date.UTC(2026, 11, 8, 14, 0, 0); // 2026-12-08T14:00:00Z
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const baseDb = createD1Adapter(sqlite);

  // Wrap baseDb to emulate Cloudflare D1 `.raw()` + `meta` telemetry (`rows_read`, `rows_written`, `size_after`).
  const wrapStmtWithMeta = (stmt, sql) => {
    const isWrite = /^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql);
    const metaFor = (rowsLen = 0) => ({
      rows_read: isWrite ? 2 : Math.max(1000, rowsLen * 10),
      rows_written: isWrite ? 15 : 0,
      size_after: 26_214_400, // 25 MiB
    });
    const obj = {
      bind(...args) { return wrapStmtWithMeta(stmt.bind(...args), sql); },
      async run() {
        const res = await stmt.run();
        return { ...res, meta: metaFor(0) };
      },
      async all() {
        const res = await stmt.all();
        return { ...res, meta: metaFor(res.results?.length || 0) };
      },
      async first(col) { return stmt.first(col); },
      async raw() { return []; }, // signals real D1 statement so wrapMeteredDb routes first() through all()
    };
    obj._inner = stmt;
    return obj;
  };
  const meteredMockDb = {
    prepare(sql) { return wrapStmtWithMeta(baseDb.prepare(sql), sql); },
    async batch(stmts) {
      const results = [];
      for (const s of stmts) {
        results.push(await s.run());
      }
      return results;
    },
    exec: baseDb.exec,
  };

  const worker = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 0 });
  const env = { DB: meteredMockDb };

  // Ingest 1 episode (2 batch writes: device + episode = 30 rows written)
  const ing = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '198.51.100.55' },
    body: JSON.stringify({
      deviceId: 'dev_meter',
      sessionId: 'ses_meter',
      sig: '*432',
      print: 'jets',
      chart: 'poincare',
      frames: 120,
      skips: 1,
    }),
  });
  assert.equal(ing.status, 200);

  // Query summary (triggers multiple D1 SELECTs)
  const sum = await (await callApi(worker, env, '/api/summary?window=7d')).json();
  assert.ok(sum.cfUsage, '/api/summary must include cfUsage');
  assert.equal(sum.cfUsage.dayUtc, '2026-12-08');
  assert.equal(sum.cfUsage.resetsAtUtc, '2026-12-09T00:00:00.000Z');
  assert.ok(sum.cfUsage.today.rowsRead >= 5000, `expected >= 5000 rowsRead, got ${sum.cfUsage.today.rowsRead}`);
  assert.ok(sum.cfUsage.today.rowsWritten >= 30, `expected >= 30 rowsWritten, got ${sum.cfUsage.today.rowsWritten}`);
  assert.equal(sum.cfUsage.today.workerReqs, 2);
  assert.equal(sum.cfUsage.today.dbSizeBytes, 26_214_400);
  assert.ok(sum.cfUsage.pct.rowsRead > 0);
  assert.ok(sum.cfUsage.pct.rowsWritten > 0);
  assert.ok(sum.cfUsage.pct.storage > 0);

  // /api/usage returns the persisted daily_usage totals even from a fresh Worker isolate
  const worker2 = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 0 });
  const usage = await (await callApi(worker2, env, '/api/usage')).json();
  assert.equal(usage.dayUtc, '2026-12-08');
  assert.ok(usage.today.rowsWritten >= 30);
  assert.equal(usage.today.dbSizeBytes, 26_214_400);

  // Advancing past UTC midnight rolls over cleanly to the next UTC day
  fakeNow = Date.UTC(2026, 11, 9, 0, 5, 0);
  const nextDayUsage = await (await callApi(worker2, env, '/api/usage')).json();
  assert.equal(nextDayUsage.dayUtc, '2026-12-09');
  assert.equal(nextDayUsage.resetsAtUtc, '2026-12-10T00:00:00.000Z');
  assert.equal(nextDayUsage.today.rowsRead, 0);
  assert.equal(nextDayUsage.today.rowsWritten, 0);
  assert.equal(nextDayUsage.today.workerReqs, 1);

  // Verify migration 005_ip_and_usage.sql applies cleanly onto a pre-v5 DB
  const legacyDb = new DatabaseSync(':memory:');
  legacyDb.exec(`
    CREATE TABLE devices (device_id TEXT PRIMARY KEY, auto_name TEXT);
    CREATE TABLE episodes (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER);
  `);
  const mig005 = fs.readFileSync(path.join(__dirname, '..', 'migrations', '005_ip_and_usage.sql'), 'utf8');
  legacyDb.exec(mig005);
  const devCols = legacyDb.prepare('PRAGMA table_info(devices)').all().map((r) => r.name);
  const usageCols = legacyDb.prepare('PRAGMA table_info(daily_usage)').all().map((r) => r.name);
  assert.ok(devCols.includes('last_ip'));
  assert.ok(usageCols.includes('rows_read') && usageCols.includes('db_size_bytes'));
  // Ensure fresh schema stays within Cloudflare D1's 100-column-per-table limit
  const fullEpCols = sqlite.prepare('PRAGMA table_info(episodes)').all();
  assert.ok(fullEpCols.length <= 100, `episodes table has ${fullEpCols.length} columns (Cloudflare D1 limit is 100)`);
});

test('Schema v6: approximate IP geolocation caches by /24 and /48 subnet prefix across Cloudflare cf, fallback API, and isolates', async () => {
  const now = Date.UTC(2026, 11, 8, 20, 0, 0);
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const env = { DB: createD1Adapter(sqlite) };

  const lookupCalls = [];
  const mockGeoLookup = async (ip) => {
    lookupCalls.push(ip);
    if (ip.startsWith('23.93.89.')) {
      return { location: 'Portland, OR, US', city: 'Portland', region: 'OR', country: 'US' };
    }
    if (ip.startsWith('2606:4700:4700:')) {
      return { location: 'San Francisco, CA, US', city: 'San Francisco', region: 'CA', country: 'US' };
    }
    return null;
  };

  const worker1 = createWorkerHandler({ now: () => now, geoLookupFn: mockGeoLookup });

  // 1. Ingest with Cloudflare request.cf geo populates ip_geo for the /24 with ZERO fallback API lookups
  const cfReq = new Request('https://fn-telemetry.test/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.12' },
    body: JSON.stringify({
      deviceId: 'dev_cf_geo',
      sessionId: 'ses_cf_geo',
      sig: '*432',
      print: 'jets',
      chart: 'poincare',
      frames: 120,
      skips: 1,
    }),
  });
  Object.defineProperty(cfReq, 'cf', {
    value: { city: 'Seattle', regionCode: 'WA', region: 'Washington', country: 'US' },
  });
  const rCf = await worker1.fetch(cfReq, env, null);
  assert.equal(rCf.status, 200);
  assert.equal(lookupCalls.length, 0, 'Cloudflare request.cf must avoid calling external geo lookup');

  // Another IP in the SAME /24 subnet reuses the cached approximate location without calling geoLookupFn
  const rSameSubnet = await callApi(worker1, env, '/api/ingest', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '198.51.100.99' },
    body: JSON.stringify({
      deviceId: 'dev_cf_geo_2',
      sessionId: 'ses_cf_geo_2',
      sig: '*432',
      print: 'jets',
      chart: 'poincare',
      frames: 60,
      skips: 0,
    }),
  });
  assert.equal(rSameSubnet.status, 200);

  // 2. Two distinct IPs in an uncached /24 (23.93.89.85 & 23.93.89.140) + an IPv6 /48 + private IP
  for (const [devId, ip] of [
    ['dev_pdx_a', '23.93.89.85'],
    ['dev_pdx_b', '23.93.89.140'],
    ['dev_v6', '2606:4700:4700::1111'],
    ['dev_lan', '192.168.1.42'],
  ]) {
    const r = await callApi(worker1, env, '/api/ingest', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': ip },
      body: JSON.stringify({
        deviceId: devId,
        sessionId: `ses_${devId}`,
        sig: '22∞',
        print: 'jets',
        chart: 'ring',
        frames: 60,
        skips: 0,
      }),
    });
    assert.equal(r.status, 200);
  }

  // First read triggers fallback geoLookupFn ONCE for 23.93.89.0/24 and ONCE for 2606:4700:4700::/48 (never for private or cf-cached /24)
  const eps1 = await (await callApi(worker1, env, '/api/episodes?window=7d&compact=1')).json();
  assert.equal(lookupCalls.length, 2, `expected 2 prefix lookups, got ${JSON.stringify(lookupCalls)}`);

  const byDev = new Map(eps1.episodes.map((e) => [e.deviceId, e]));
  assert.equal(byDev.get('dev_cf_geo').clientLocation, 'Seattle, WA, US');
  assert.equal(byDev.get('dev_cf_geo_2').clientLocation, 'Seattle, WA, US');
  assert.equal(byDev.get('dev_pdx_a').clientLocation, 'Portland, OR, US');
  assert.equal(byDev.get('dev_pdx_b').clientLocation, 'Portland, OR, US');
  assert.equal(byDev.get('dev_v6').clientLocation, 'San Francisco, CA, US');
  assert.equal(byDev.get('dev_lan').clientLocation, 'Local');

  // 3. A brand-new Worker isolate reads cached locations from D1 ip_geo with ZERO external API lookups
  const worker2 = createWorkerHandler({ now: () => now, geoLookupFn: mockGeoLookup });
  const sum2 = await (await callApi(worker2, env, '/api/summary?window=7d')).json();
  assert.equal(lookupCalls.length, 2, 'second isolate must reuse D1 ip_geo cache with 0 new API calls');
  const sumDevMap = new Map(sum2.devices.map((d) => [d.deviceId, d]));
  assert.equal(sumDevMap.get('dev_cf_geo').lastLocation, 'Seattle, WA, US');
  assert.equal(sumDevMap.get('dev_pdx_a').lastLocation, 'Portland, OR, US');
  assert.equal(sumDevMap.get('dev_pdx_b').lastLocation, 'Portland, OR, US');
  assert.equal(sumDevMap.get('dev_v6').lastLocation, 'San Francisco, CA, US');
  assert.equal(sumDevMap.get('dev_lan').lastLocation, 'Local');

  // CSV export includes clientLocation
  const csv = await (await callApi(worker2, env, '/api/export?format=csv&window=7d')).text();
  assert.ok(csv.includes('Portland, OR, US') && csv.includes('Seattle, WA, US'));

  // Verify migration 006_ip_geo.sql creates ip_geo cleanly
  const legacyDb = new DatabaseSync(':memory:');
  const mig006 = fs.readFileSync(path.join(__dirname, '..', 'migrations', '006_ip_geo.sql'), 'utf8');
  legacyDb.exec(mig006);
  const geoCols = legacyDb.prepare('PRAGMA table_info(ip_geo)').all().map((r) => r.name);
  assert.ok(geoCols.includes('ip_prefix') && geoCols.includes('location'));
});

test('Wheel/zoom swipes, trace ghostMax, moderate-ghosting anomalies, and SQL pushdown parity', async () => {
  const now = 1796600000000;
  const { sqlite, worker, env } = makeTestEnv(now);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 1000,
      episodeStartTs: now - 2500,
      durationMs: 1500,
      sig: '**',
      kind: 'E',
      print: 'jets',
      chart: 'plane',
      frames: 6,
      skips: 0,
      pops: 0,
      ghostMax: 0.62,
      ghostGrade: 'moderate',
      ghostStepPx: 9.4,
      ghostCopies: 2.8,
      anomalyCount: 1,
      anomalies: [
        { tRelMs: 120, kind: 'moderate-ghosting', severity: 'medium', ghostMax: 0.62, stepPx: 9.4 },
      ],
      trace: [
        { op: 'wheel', t: 100, dt: 180, dx: 0, dy: -240, x: 0.5, y: 0.5, ghostMax: 0.62 },
      ],
      swipes: [
        {
          op: 'wheel',
          target: 'pattern',
          t: 100,
          dt: 180,
          coastMs: 0,
          x0: 0.5,
          y0: 0.5,
          x1: 0.5,
          y1: 0.5,
          dist: 0.25,
          pathLen: 0.25,
          straightness: 1,
          angleDeg: 270,
          dir: 'vert',
          flick: false,
          ptr: 'wheel',
          fingers: 1,
          vMean: 1.389,
          vRelease: 0,
          vPeakPx: 1333,
          stepMaxPx: 24,
          frames: 6,
          skips: 0,
          pops: 0,
          tierChanges: 0,
          ghostMax: 0.62,
          handedMaxMs: 1.2,
          surrogate: false,
        },
        {
          op: 'zoom',
          target: 'pattern',
          t: 500,
          dt: 140,
          coastMs: 0,
          x0: 0.5,
          y0: 0.5,
          x1: 0.5,
          y1: 0.5,
          dist: 0.12,
          pathLen: 0.12,
          straightness: 1,
          angleDeg: 90,
          dir: 'vert',
          flick: false,
          ptr: 'wheel',
          fingers: 2,
          vMean: 0.857,
          vRelease: 0,
          vPeakPx: 800,
          stepMaxPx: 18,
          frames: 4,
          skips: 0,
          pops: 0,
          tierChanges: 0,
          ghostMax: 0.85,
          handedMaxMs: 1.0,
          surrogate: false,
        },
      ],
      device: { deviceId: 'dev_m5', os: 'macOS 15.2', browser: 'Chrome', deviceClass: 'desktop' },
    }),
  });
  assert.equal(ingest.status, 200);
  const ingJson = await ingest.json();
  assert.equal(ingJson.inserted, 1);
  assert.equal(ingJson.swipesInserted, 2);

  // Verify trace ghostMax preserved on episode detail
  const epRes = await (await callApi(worker, env, `/api/episodes/${ingJson.ids[0]}`)).json();
  assert.equal(epRes.trace[0].op, 'wheel');
  assert.equal(epRes.trace[0].ghostMax, 0.62);

  // Verify /api/swipes preserves op='wheel'/'zoom', ptr='wheel', sort=ghost, onlyGhosting=1, and SQL/JS parity
  const swGhost = await (await callApi(worker, env, '/api/swipes?onlyGhosting=1&sort=ghost&includeCorpus=1')).json();
  assert.equal(swGhost.totalSwipes, 2);
  assert.equal(swGhost.wheelSwipes, 2);
  assert.equal(swGhost.ghostedSwipes, 2);
  assert.equal(swGhost.swipes[0].op, 'zoom');
  assert.equal(swGhost.swipes[0].ptr, 'wheel');
  assert.equal(swGhost.swipes[0].ghostMax, 0.85);
  assert.equal(swGhost.swipes[1].op, 'wheel');
  assert.equal(swGhost.swipes[1].ghostMax, 0.62);
  assert.equal(swGhost.byPtr.wheel.count, 2);
  assert.equal(swGhost.byCombo[0].ghostMax, 0.85);
  assert.equal(swGhost.corpus.combos[0].ghostMax, 0.85);

  const swRows = sqlite.prepare('SELECT * FROM swipes ORDER BY ts DESC, id DESC').all();
  const devRows = sqlite.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all();
  const refSwipes = buildSwipesReport(swRows, devRows, { limit: 50 });
  assert.equal(refSwipes.wheelSwipes, 2);
  assert.equal(refSwipes.ghostedSwipes, 2);
});

test('voice-note context (ui, prevView, zoomRange, play, lastPaint, jsErrorMsgs, enriched trace, static visit) and ?around= overlap lookup', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);
  const oldEpisodeStart = now - 12 * 86400_000; // 12 days ago (outside default 7d window!)
  const oldEpisodeEnd = oldEpisodeStart + 180_000; // 3-minute episode spanning [oldStart, oldStart+180s]
  const voiceNoteTs = oldEpisodeStart + 90_000; // voice note right in the middle of the episode

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          // 0-frame static visit breadcrumb (must NOT be dropped!)
          ts: now - 60_000,
          episodeStartTs: now - 62_000,
          durationMs: 2000,
          sessionId: 'ses_vn',
          deviceId: 'dev_vn',
          host: 'spacesheep',
          app: 'cut',
          reason: 'visit',
          sig: 'O',
          kind: 'E',
          print: 'domain',
          chart: 'plane',
          mode: 'pattern',
          frames: 0,
          skips: 0,
          diagnostics: {
            ui: { mainTab: 'surface', theme: 'light', framed: true, marksOn: false, visc: 0.72, catalogOpen: true, catalogCat: 'friezes' },
            prevView: { sig: 'ff', print: 'domain', chart: 'uhp', mainTab: 'pattern', zoom: 1.5, reason: 'sig' },
          },
        },
        {
          // Rich historical episode spanning voiceNoteTs
          ts: oldEpisodeEnd,
          episodeStartTs: oldEpisodeStart,
          durationMs: 180_000,
          sessionId: 'ses_old',
          deviceId: 'dev_vn',
          host: 'github-pages',
          app: 'cut',
          reason: 'view',
          sig: '2*2',
          kind: 'S',
          print: 'jets',
          chart: 'globe',
          mode: 'paint',
          frames: 120,
          skips: 3,
          causes: { 'GPU 27.8 ms': 1, 'GPU 35.9 ms': 2 },
          actions: ['catalog', 'wheel', 'paint'],
          trace: [
            { op: 'catalog', t: 100, dt: 0, kind: 'swipe', from: 'friezes', to: 'wallpapers', bag: 'wallpapers', dir: 1, v: 640, ms: 210 },
            { op: 'tab', t: 200, dt: 0, from: 'pattern', to: 'surface' },
            { op: 'wheel', t: 300, dt: 80, dx: 0, dy: -120, x: 0.5, y: 0.5, kind: 'mouse', routed: 'zoom', deltaMode: 1, from: 1.0, to: 2.2 },
            { op: 'paint', t: 500, dt: 150, x0: 0.2, y0: 0.2, x1: 0.7, y1: 0.6, ptr: 'touch', brushPx: 22.5, ink: '#ff0080' },
          ],
          diagnostics: {
            jsErrors: 1,
            jsErrorMsgs: ['TypeError: cannot read x @page.js:123'],
            ui: { mainTab: 'pattern', theme: 'dark', marksOn: true, visc: 0.35, fluidMode: 'paint', quality: 'High', cssPx: '390x600' },
            prevView: { sig: '*432', print: 'jets', chart: 'globe', mainTab: 'pattern', zoom: 1, reason: 'sig' },
            zoomRange: { start: 1, min: 1, max: 2.2, end: 2.2 },
            play: { kind: 'go', v: 0.14, kept: 4, anew: 1, avoiding: true, laps: 2, ledTurn: 0.42 },
            lastPaint: { strokes: 3, radius: 22.5, force: 0.6, speed: 240, seen: '#0080ff', ink: '#ff0080' },
          },
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);
  const ingJson = await ingest.json();
  assert.equal(ingJson.inserted, 2, 'visit breadcrumb and rich episode must both be stored');

  // Compact list exposes lightweight ui context
  const compactRes = await (await callApi(worker, env, '/api/episodes?window=all&compact=1')).json();
  assert.equal(compactRes.total, 2);
  const visitEp = compactRes.episodes.find((e) => e.reason === 'visit');
  assert.ok(visitEp);
  assert.equal(visitEp.ui.mainTab, 'surface');
  assert.equal(visitEp.ui.theme, 'light');
  assert.equal(visitEp.ui.framed, true);
  assert.equal(visitEp.ui.catalogCat, 'friezes');

  // Detail endpoint preserves full voice-note diagnostics, collapsed GPU cause, and enriched trace
  const richId = ingJson.ids[1];
  const detail = await (await callApi(worker, env, `/api/episodes/${richId}`)).json();
  assert.deepEqual(detail.causes, { gpu: 3 });
  assert.equal(detail.diagnostics.ui.fluidMode, 'paint');
  assert.equal(detail.diagnostics.prevView.sig, '*432');
  assert.deepEqual(detail.diagnostics.zoomRange, { start: 1, min: 1, max: 2.2, end: 2.2 });
  assert.equal(detail.diagnostics.play.avoiding, true);
  assert.equal(detail.diagnostics.play.ledTurn, 0.42);
  assert.equal(detail.diagnostics.lastPaint.ink, '#ff0080');
  assert.deepEqual(detail.diagnostics.jsErrorMsgs, ['TypeError: cannot read x @page.js:123']);
  assert.equal(detail.trace[0].kind, 'swipe');
  assert.equal(detail.trace[0].from, 'friezes');
  assert.equal(detail.trace[0].to, 'wallpapers');
  assert.equal(detail.trace[1].from, 'pattern');
  assert.equal(detail.trace[1].to, 'surface');
  assert.equal(detail.trace[2].kind, 'mouse');
  assert.equal(detail.trace[2].routed, 'zoom');
  assert.equal(detail.trace[2].from, 1);
  assert.equal(detail.trace[2].to, 2.2);
  assert.equal(detail.trace[3].brushPx, 22.5);
  assert.equal(detail.trace[3].ink, '#ff0080');

  // Markdown export includes voice-note triage lines
  const md = await (await callApi(worker, env, `/api/episodes/${richId}?format=md`)).text();
  assert.match(md, /UI Context:/);
  assert.match(md, /Came From:/);
  assert.match(md, /Zoom Range:/);
  assert.match(md, /Last Paint:/);
  assert.match(md, /JS Errors:/);

  // ?around= lookup finds the 12-day-old overlapping episode even without ?window=all!
  const aroundIso = new Date(voiceNoteTs).toISOString();
  const aroundRes = await (await callApi(worker, env, `/api/episodes?around=${encodeURIComponent(aroundIso)}&padSec=30`)).json();
  assert.equal(aroundRes.total, 1);
  assert.equal(aroundRes.episodes[0].id, richId);

  // ?around= with epoch ms on /api/summary also matches only the overlapping episode
  const aroundSum = await (await callApi(worker, env, `/api/summary?around=${voiceNoteTs}&padSec=30`)).json();
  assert.equal(aroundSum.kpis.totalEpisodes, 1);
  assert.equal(aroundSum.kpis.totalSkips, 3);
});

test('T1.2 Hz/drawHz/pacerDiv, T1.5 wheel/motion cadence-jerk, and T1.7-T1.9 ingest/Markdown/SQL-JS parity', async () => {
  const now = 1796600000000;
  const { sqlite, worker, env } = makeTestEnv(now);

  // Confirm ZERO new columns were added to D1 episodes table (<= 100 limit)
  const epCols = sqlite.prepare('PRAGMA table_info(episodes)').all();
  assert.ok(epCols.length <= 100, `episodes table must stay <= 100 cols, got ${epCols.length}`);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          // 120 Hz div=2 with wheel/motion cadence-jerk (no explicit skipBreakdown) + T1.7-T1.9 fields
          ts: now - 5000,
          sessionId: 'ses_hz1',
          deviceId: 'dev_ipad',
          deviceName: 'iPad Pro M5',
          host: 'spacesheep',
          app: 'cut',
          sig: '433',
          kind: 'H',
          print: 'chain',
          chart: 'disc',
          frames: 240,
          skips: 3,
          fps: 59.5,
          hz: 120,
          drawHz: 60,
          pacerDiv: 2,
          handoverMaxMs: 6.2,
          actions: ['wheel', 'play', 'catalog'],
          anomalies: [
            { tRelMs: 120, kind: 'wheel-cadence-jerk', severity: 'medium', cv: 0.92, maxStepPx: 22.4, meanStepPx: 5.1, kinMode: 'wheel' },
            { tRelMs: 240, kind: 'motion-cadence-jerk', severity: 'medium', cv: 0.85, maxStepPx: 18.0, meanStepPx: 4.8, kinMode: 'coast' },
            { tRelMs: 360, kind: 'drs-flicker', severity: 'medium', snapCount: 6, windowMs: 1800 },
            { tRelMs: 480, kind: 'cold-start-hitch', severity: 'high', workMs: 61.5, clockMs: 59.2, handedMs: 28.4 },
            { tRelMs: 600, kind: 'tab-return-reload', severity: 'high', tabReturnMs: 215.8 },
            { tRelMs: 720, kind: 'comma-screen-fill', severity: 'high', maxSpanFrac: 0.94 },
            { tRelMs: 840, kind: 'border-stray-ink', severity: 'medium', borderFgFrac: 0.142, flatFrac: 0.78 },
            { tRelMs: 960, kind: 'play-dir-flip', severity: 'medium', prevDirDeg: 44.6, nextDirDeg: -135.4, deltaDeg: 180 },
          ],
          trace: [
            {
              op: 'catalog', t: 100, dt: 240, kind: 'glide-done',
              frames: 9, actualMs: 242.5, half1MaxDtMs: 17.2, half2MaxDtMs: 68.4,
              half2Frames: 2, blurChanges: 3, dearTripped: true, timedOut: false,
            },
            {
              op: 'wheel', t: 400, dt: 160, dx: 0, dy: -180, x: 0.5, y: 0.5,
              kind: 'mouse', routed: 'pan', firstFrameMs: 48.2, events: 7, maxGapMs: 54.6,
            },
            { op: 'play', t: 700, dt: 0, to: 'on', v: 0.16, dirDeg: -135.4 },
          ],
          diagnostics: {
            firstInteractionMs: 62.4,
            tabReturnMs: 215.8,
            play: { kind: 'go', v: 0.16, dirDeg: -135.4, kept: 2, anew: 1 },
            surface: { nonFiniteVerts: 0, zeroAreaTris: 3, maxCuffGap: 0.082, glErr: 1282 },
          },
        },
        {
          // 120 Hz native div=1
          ts: now - 4000,
          sessionId: 'ses_hz1',
          deviceId: 'dev_ipad',
          deviceName: 'iPad Pro M5',
          host: 'spacesheep',
          app: 'cut',
          sig: '433',
          kind: 'H',
          print: 'chain',
          chart: 'disc',
          frames: 360,
          skips: 1,
          fps: 118.2,
          hz: 120,
          drawHz: 120,
          pacerDiv: 1,
          actions: ['drag'],
        },
        {
          // 60 Hz display
          ts: now - 3000,
          sessionId: 'ses_hz2',
          deviceId: 'dev_dell',
          deviceName: 'M5 Max Dell',
          host: 'github-pages',
          app: 'cut',
          sig: '*432',
          kind: 'S',
          print: 'kagome',
          chart: 'globe',
          frames: 300,
          skips: 0,
          fps: 60.0,
          hz: 60,
          drawHz: 60,
          pacerDiv: 1,
          actions: ['play'],
        },
        {
          // Other Hz: 144 Hz snapped -> drawHz=72, div=2
          ts: now - 2000,
          sessionId: 'ses_hz3',
          deviceId: 'dev_ipad',
          deviceName: 'iPad Pro M5',
          host: 'spacesheep',
          app: 'cut',
          sig: '433',
          kind: 'H',
          print: 'chain',
          chart: 'disc',
          frames: 180,
          skips: 12,
          fps: 58.1,
          hz: 144,
          drawHz: 72,
          pacerDiv: 2,
          actions: ['drag'],
        },
        {
          // Other Hz: 90 Hz exact numeric test
          ts: now - 1000,
          sessionId: 'ses_hz4',
          deviceId: 'dev_phone90',
          deviceName: 'Pixel 90Hz',
          host: 'github-pages',
          app: 'cut',
          sig: '333',
          kind: 'E',
          print: 'pebbles',
          chart: 'plane',
          frames: 180,
          skips: 2,
          fps: 45.0,
          hz: 90,
          drawHz: 45,
          pacerDiv: 2,
          actions: ['drag'],
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);
  const ingJson = await ingest.json();
  assert.equal(ingJson.inserted, 5);

  // 1. Verify full SQL/JS parity on /api/summary (including byHz, hz KPIs, avgHz/avgDrawHz/maxPacerDiv, inputCadence)
  const epRows = sqlite.prepare('SELECT * FROM episodes ORDER BY ts ASC, id ASC').all();
  const devRows = sqlite.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all();
  const refSummary = buildSummary({
    window: '7d',
    windowStartTs: now - 7 * 86400000,
    windowEndTs: now,
    episodeRows: epRows,
    noDeviceEpisodeRows: epRows,
    noBuildEpisodeRows: epRows,
    deviceRows: devRows,
  });
  const sqlSummary = await (await callApi(worker, env, '/api/summary?window=7d')).json();

  assert.deepEqual(sqlSummary.kpis, refSummary.kpis);
  assert.deepEqual(sqlSummary.skipBreakdown, refSummary.skipBreakdown);
  assert.deepEqual(sqlSummary.byHz, refSummary.byHz);
  assert.deepEqual(sqlSummary.byCombo, refSummary.byCombo);
  assert.deepEqual(sqlSummary.byAction, refSummary.byAction);
  assert.deepEqual(sqlSummary.byPrint, refSummary.byPrint);
  assert.deepEqual(sqlSummary.byOrbifold, refSummary.byOrbifold);
  assert.deepEqual(sqlSummary.devices, refSummary.devices);

  // The two cadence observations remain separate from the three skips.
  assert.equal(sqlSummary.kpis.hz60Episodes, 1);
  assert.equal(sqlSummary.kpis.hz120Episodes, 2);
  assert.equal(sqlSummary.kpis.hzOtherEpisodes, 2);
  assert.equal(sqlSummary.skipBreakdown.inputCadence, 0);
  assert.equal(Object.values(sqlSummary.skipBreakdown).reduce((a, b) => a + b), sqlSummary.kpis.totalSkips);

  // byHz rollup buckets
  const byHzMap = new Map(sqlSummary.byHz.map((h) => [h.hzBucket, h]));
  assert.equal(byHzMap.get('60 Hz')?.episodes, 1);
  assert.equal(byHzMap.get('60 Hz')?.avgDrawHz, 60);
  assert.equal(byHzMap.get('120 Hz (div2)')?.episodes, 1);
  assert.equal(byHzMap.get('120 Hz (div2)')?.avgDrawHz, 60);
  assert.equal(byHzMap.get('120 Hz (div2)')?.skips, 3);
  assert.equal(byHzMap.get('120 Hz (div1)')?.episodes, 1);
  assert.equal(byHzMap.get('120 Hz (div1)')?.avgDrawHz, 120);
  assert.equal(byHzMap.get('120 Hz (div1)')?.avgFps, 118.2);
  assert.equal(byHzMap.get('Other Hz')?.episodes, 2);
  assert.equal(byHzMap.get('Other Hz')?.skips, 14);
  assert.equal(byHzMap.get('Other Hz')?.avgDrawHz, 58.5);

  // Hotspots (byCombo) includes avgHz, avgDrawHz, maxPacerDiv
  const ipadDragCombo = sqlSummary.byCombo.find((c) => c.deviceId === 'dev_ipad' && c.primaryAction === 'drag');
  assert.ok(ipadDragCombo);
  assert.equal(ipadDragCombo.avgHz, 132);
  assert.equal(ipadDragCombo.avgDrawHz, 96);
  assert.equal(ipadDragCombo.maxPacerDiv, 2);

  // 2. Verify ?hz= filtering (60, 120, other, exact 90 & 144) on /api/episodes, /api/summary, and /agent.json
  const eps60 = await (await callApi(worker, env, '/api/episodes?hz=60')).json();
  assert.equal(eps60.total, 1);
  assert.equal(eps60.episodes[0].hz, 60);

  const eps120 = await (await callApi(worker, env, '/api/episodes?hz=120')).json();
  assert.equal(eps120.total, 2);
  assert.ok(eps120.episodes.every((e) => e.hz === 120));

  const epsOther = await (await callApi(worker, env, '/api/episodes?hz=other')).json();
  assert.equal(epsOther.total, 2);
  assert.deepEqual(epsOther.episodes.map((e) => e.hz).sort((a, b) => a - b), [90, 144]);

  const eps90 = await (await callApi(worker, env, '/api/episodes?hz=90')).json();
  assert.equal(eps90.total, 1);
  assert.equal(eps90.episodes[0].hz, 90);
  assert.equal(eps90.episodes[0].drawHz, 45);
  assert.equal(eps90.episodes[0].pacerDiv, 2);

  const sum144 = await (await callApi(worker, env, '/api/summary?hz=144')).json();
  assert.equal(sum144.kpis.totalEpisodes, 1);
  assert.equal(sum144.kpis.hzOtherEpisodes, 1);
  assert.equal(sum144.kpis.totalSkips, 12);

  const agent120 = await (await callApi(worker, env, '/agent.json?hz=120')).json();
  assert.equal(agent120.filters.hz, '120');
  assert.equal(agent120.kpis.hz120Episodes, 2);
  assert.ok(agent120.breakdowns.byHz.length === 2);
  assert.equal(agent120.hotspots[0].avgHz, 120);

  // 3. Verify T1.7-T1.9 diagnostics, trace, and anomalies sanitization on detail endpoint & Markdown export
  const richEpId = ingJson.ids[0];
  const det = await (await callApi(worker, env, `/api/episodes/${richEpId}`)).json();
  assert.equal(det.drawHz, 60);
  assert.equal(det.pacerDiv, 2);
  assert.equal(det.diagnostics.firstInteractionMs, 62.4);
  assert.equal(det.diagnostics.tabReturnMs, 215.8);
  assert.equal(det.diagnostics.play.dirDeg, -135.4);
  assert.deepEqual(det.diagnostics.surface, { nonFiniteVerts: 0, zeroAreaTris: 3, maxCuffGap: 0.082, glErr: 1282 });

  // Trace T1.5 / T1.9 fields
  assert.equal(det.trace[0].kind, 'glide-done');
  assert.equal(det.trace[0].frames, 9);
  assert.equal(det.trace[0].actualMs, 242.5);
  assert.equal(det.trace[0].half1MaxDtMs, 17.2);
  assert.equal(det.trace[0].half2MaxDtMs, 68.4);
  assert.equal(det.trace[0].half2Frames, 2);
  assert.equal(det.trace[0].blurChanges, 3);
  assert.equal(det.trace[0].dearTripped, true);
  assert.equal(det.trace[0].timedOut, false);
  assert.equal(det.trace[1].firstFrameMs, 48.2);
  assert.equal(det.trace[1].events, 7);
  assert.equal(det.trace[1].maxGapMs, 54.6);
  assert.equal(det.trace[2].dirDeg, -135.4);

  // Anomalies T1.4 / T1.5 / T1.7-T1.9 fields
  const anByKind = new Map(det.anomalies.map((a) => [a.kind, a]));
  assert.equal(anByKind.get('drs-flicker').snapCount, 6);
  assert.equal(anByKind.get('cold-start-hitch').workMs, 61.5);
  assert.equal(anByKind.get('cold-start-hitch').clockMs, 59.2);
  assert.equal(anByKind.get('cold-start-hitch').handedMs, 28.4);
  assert.equal(anByKind.get('tab-return-reload').tabReturnMs, 215.8);
  assert.equal(anByKind.get('comma-screen-fill').maxSpanFrac, 0.94);
  assert.equal(anByKind.get('border-stray-ink').borderFgFrac, 0.142);
  assert.equal(anByKind.get('play-dir-flip').prevDirDeg, 44.6);
  assert.equal(anByKind.get('play-dir-flip').nextDirDeg, -135.4);
  assert.equal(anByKind.get('play-dir-flip').deltaDeg, 180);

  // Markdown export includes drawHz/div + new voice-context fields
  const md = await (await callApi(worker, env, `/api/episodes/${richEpId}?format=md`)).text();
  assert.match(md, /59\.5 fps \/ 60 drawHz @ 120 Hz \(div2/);
  assert.match(md, /First Interaction:.*62\.4 ms/);
  assert.match(md, /Tab Return:.*215\.8 ms/);
  assert.match(md, /Surface 3D Mesh:.*zeroAreaTris=3.*maxCuffGap=0\.082/);
  assert.match(md, /dirDeg=-135\.4/);

  // CSV export includes drawHz & pacerDiv while preserving clientIp,clientLocation suffix
  const csv = await (await callApi(worker, env, '/api/export?format=csv')).text();
  const [hdr] = csv.trim().split('\n');
  assert.ok(hdr.includes(',hz,drawHz,pacerDiv,'));
  assert.ok(hdr.endsWith(',clientIp,clientLocation'));
});

test('GPU hotspots open the episode behind the larger of queue delay and p95, preserving measured zero', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const queued = gpuQueueMsMax => ({ timerSupported: false, gpuTimerSamples: 0, gpuQueueMsMax, gpuInFlightMax: 3 });
  const timed = (gpuMsP95, gpuQueueMsMax = 0) => ({ timerSupported: true, gpuTimerSamples: 1,
    gpuMsP50: gpuMsP95, gpuMsP95, gpuMsMax: gpuMsP95, gpuQueueMsMax });
  const episode = (sig, age, gpuMetrics, action = 'drag') => ({
    ts: now - age * 1000, deviceId: 'gpu-test', deviceName: 'Test device', app: 'orbiflow',
    host: 'github-pages', sig, print: 'jets', chart: 'disc', buildId: 'build-' + sig,
    frames: 60, skips: 0, durationMs: 1000, actions: [action], primaryAction: action,
    diagnostics: { gpuMetrics },
  });
  const episodes = [
    episode('642', 18, queued(80)), episode('642', 16, queued(1)),
    // Different actions split the SQL grouping, but share a hotspot.
    episode('332', 14, queued(60)), episode('332', 12, timed(12), 'wheel'),
    episode('532', 10, timed(45)), episode('532', 8, queued(30)),
    episode('442', 6, timed(0)),
    // A supported timer without any results cannot supply this episode's duration.
    episode('442', 4, { ...timed(99, 5), gpuTimerSamples: 0 }),
    episode('3333', 2, timed(20)), episode('3333', 2, timed(0, 20)),
  ];
  const res = await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  });
  const { ids } = await res.json();
  assert.equal(ids.length, episodes.length);
  const sql = await (await callApi(worker, env, '/api/summary?window=24h')).json();
  const ref = buildSummary({
    window: '24h', windowStartTs: now - 86400_000, windowEndTs: now,
    episodeRows: sqlite.prepare('SELECT * FROM episodes ORDER BY ts DESC, id DESC').all(),
    deviceRows: sqlite.prepare('SELECT * FROM devices').all(),
  });
  assert.deepEqual(sql.gpuHotspots, ref.gpuHotspots);
  assert.deepEqual(sql.gpuHotspots.map(h => [h.sig, h.sampleEpisodeId, h.gpuMsP50, h.gpuMsP95, h.gpuMsMax, h.gpuQueueMsMax]), [
    ['642', ids[0], null, null, null, 80],
    ['332', ids[2], 12, 12, 12, 60],
    ['532', ids[4], 45, 45, 45, 30],
    ['3333', ids[9], 10, 20, 20, 20],
    ['442', ids[7], 0, 0, 0, 5],
  ]);
  for (const summary of [sql, ref]) {
    for (const [sig, expected] of [['642', null], ['442', 0]]) {
      assert.equal(summary.byCombo.find(c => c.sig === sig).gpuMsP95, expected);
      assert.equal(summary.byBuildId.find(b => b.buildId === 'build-' + sig).gpuMsP95Max, expected);
    }
  }
  const md = await (await callApi(worker, env, '/agent.md?window=24h')).text();
  assert.match(md, /Unmeasured \(q=80ms\/3f\)/);
  assert.match(md, /0 \/ 0 ms \(q=5ms/);
  const brief = async i => (await callApi(worker, env, '/api/episodes/' + ids[i] + '?format=md')).text();
  assert.match(await brief(0), /timer unsupported.*queueMax=80 ms/);
  assert.match(await brief(6), /gpuMs p50=0 \/ p95=0 \/ max=0 ms/);
  assert.match(await brief(7), /no timer samples.*queueMax=5 ms/);
});

test('gpuOverWallResults survives ingestion alongside the raw timer and independent queue readings', async () => {
  const { worker, env, now } = makeTestEnv();
  const gpuMetrics = { gpuTimerSamples: 8, gpuOverWallResults: 2, gpuMsMax: 35.6, gpuQueueMsMax: 4.4 };
  const episode = JSON.parse(visitor(now, 1));
  const res = await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ ...episode, diagnostics: { gpuMetrics } }),
  });
  const { ids } = await res.json();
  const detail = await (await callApi(worker, env, '/api/episodes/' + ids[0])).json();
  assert.equal(detail.skips, episode.skips);
  for (const [key, value] of Object.entries(gpuMetrics)) {
    assert.equal(detail.gpuMetrics[key], value, key);
    assert.equal(detail.diagnostics.gpuMetrics[key], value, key);
  }
});

test('gpuOverWallResults preserves zero, bounds counts and omits unavailable readings', async () => {
  const { worker, env, now } = makeTestEnv();
  const cases = [[0, 0], [200000, 100000], [undefined], [null], [true], ['bad']];
  const episodes = cases.map(([gpuOverWallResults], i) => ({
    ...JSON.parse(visitor(now - i, i)), gpuMetrics: { gpuOverWallResults },
  }));
  const res = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) });
  const { ids } = await res.json();
  assert.equal(ids.length, cases.length);
  for (const [i, id] of ids.entries()) {
    const detail = await (await callApi(worker, env, '/api/episodes/' + id)).json();
    assert.equal(detail.gpuMetrics.gpuOverWallResults, cases[i][1]);
  }
});

test('gpuQueueMsMax, gpuInFlightMax, gpuMetrics.source, and ui focus/hidden/idleSleep preserve SQL/JS parity and surface in reports', async () => {
  const now = 1796700000000;
  const { sqlite, worker, env } = makeTestEnv(now);

  const epCols = sqlite.prepare('PRAGMA table_info(episodes)').all();
  assert.ok(epCols.length <= 100, `episodes table must stay <= 100 cols, got ${epCols.length}`);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 5000,
          sessionId: 'ses_bg_1',
          deviceId: 'dev_m5',
          deviceName: 'MacBook Pro M5 Max',
          host: 'spacesheep',
          app: 'cut',
          sig: '24infty',
          kind: 'H',
          print: 'pebbles',
          chart: 'disc',
          mode: 'play',
          playing: true,
          frames: 360,
          skips: 18,
          fps: 55,
          hz: 60,
          primaryAction: 'play',
          actions: ['play'],
          causes: { gpu: 12, late: 2 },
          diagnostics: {
            ui: { mainTab: 'pattern', theme: 'dark', focused: false, hidden: false, idleSleep: true },
            gpuMetrics: {
              source: 'chain-gl',
              gpuMsP50: 1.2,
              gpuMsP95: 1.8,
              gpuMsMax: 2.5,
              gpuQueueMsMax: 72.9,
              gpuInFlightMax: 3,
              fboPassesMax: 2,
              drawCallsMax: 3,
              renderW: 1596,
              renderH: 1326,
            },
          },
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);
  const { ids } = await ingest.json();
  const epId = ids[0];

  const sqlSum = await (await callApi(worker, env, '/api/summary?window=24h')).json();
  const refSum = await (await callApi(worker, env, '/api/summary?window=24h&useSql=0')).json();
  assert.deepEqual(sqlSum.byCombo, refSum.byCombo);
  assert.deepEqual(sqlSum.gpuHotspots, refSum.gpuHotspots);
  assert.equal(sqlSum.byCombo[0].gpuQueueMsMax, 72.9);
  assert.equal(sqlSum.byCombo[0].gpuInFlightMax, 3);
  assert.equal(sqlSum.gpuHotspots[0].gpuQueueMsMax, 72.9);
  assert.equal(sqlSum.gpuHotspots[0].gpuInFlightMax, 3);

  const det = await (await callApi(worker, env, `/api/episodes/${epId}`)).json();
  assert.equal(det.gpuMetrics.source, 'chain-gl');
  assert.equal(det.gpuMetrics.gpuQueueMsMax, 72.9);
  assert.equal(det.gpuMetrics.gpuInFlightMax, 3);
  assert.equal(det.ui.focused, false);
  assert.equal(det.ui.idleSleep, true);

  const epMd = await (await callApi(worker, env, `/api/episodes/${epId}?format=md`)).text();
  assert.match(epMd, /source=`chain-gl`/);
  assert.match(epMd, /queueMax=72\.9 ms \(3f\)/);
  assert.match(epMd, /focused=`false`/);
  assert.match(epMd, /idleSleep=`true`/);

  const agentMd = await (await callApi(worker, env, '/agent.md?window=24h')).text();
  assert.match(agentMd, /\(q=72\.9ms\/3f\)/);
  assert.match(agentMd, /\[unfocused,idle-sleep\]/);
});

test('what a count of skips rests on, and the tree a build was made from, are kept with the episode; an older build has neither', async () => {
  const now = 1796700000000;
  const { worker, env } = makeTestEnv(now);
  const ep = { ts: now - 5000, sessionId: 'ses_account', deviceId: 'dev_account', host: 'github-pages', app: 'orbiflow', sig: '3333', kind: 'H', print: 'jets', chart: 'uhp', frames: 842, hz: 120, fps: 52.3, primaryAction: 'drag', actions: ['drag'] };
  const account = { skipRule: 2, skipRuns: 17, lostPictures: 41.5, fpsMotion: 57.2, stood: { hz: 120, by: [0, 2, 758, 79, 3], ms: 14731 } };
  const res = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes: [
      { ...ep, skips: 42, ...account, buildId: 'abc1234@dirty', buildTs: '2026-12-12T21:05:07.000Z', buildMark: 'dirty.unpushed', skipEvents: [{ tRelMs: 100, cause: 'late', clockMs: 25, refreshes: 1, kinds: ['late'], n: 3, lost: 2.5 }, { tRelMs: 300, cause: 'late', clockMs: 25, refreshes: 1 }] },
      { ...ep, ts: now - 4000, skips: 17, buildId: 'abc0000', stood: 'no table', skipRule: 2 },
    ] }),
  });
  assert.equal(res.status, 200);
  const { ids } = await res.json(), read = async (id) => (await callApi(worker, env, `/api/episodes/${id}`)).json();
  const a = await read(ids[0]), b = await read(ids[1]);
  assert.equal(a.skips, 42);
  for (const [k, v] of Object.entries(account)) assert.deepEqual(a.diagnostics[k], v, k);
  assert.deepEqual([a.buildId, a.diagnostics.buildTs, a.diagnostics.buildMark], ['abc1234@dirty', '2026-12-12T21:05:07.000Z', 'dirty.unpushed']);
  assert.deepEqual(a.skipEvents.map((e) => [e.n, e.lost]), [[3, 2.5], [undefined, undefined]]);
  for (const k of [...Object.keys(account), 'buildTs', 'buildMark']) assert.ok(!(k in b.diagnostics), k);
});

test('the pictures that no count of skips holds, and the time that a picture has, are kept with the episode; an older build has neither', async () => {
  const now = 1798000000000;
  const { worker, env } = makeTestEnv(now);
  const ep = { sessionId: 'ses_uncounted', deviceId: 'dev_uncounted', host: 'github-pages', app: 'orbiflow', sig: '3333', kind: 'H', print: 'jets', chart: 'uhp', frames: 356, skips: 0, hz: 100, fps: 50 };
  const account = { skipRule: 2, skipRuns: 0, lostPictures: 0, fpsMotion: 50, stood: { hz: 100, by: [0, 0, 356, 0, 0], ms: 7120 } };
  const uncounted = { onsetPictures: 2.5, freezePictures: 119, coveredPictures: 52.01, pictureMs: 20 };
  const res = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes: [
      { ...ep, ts: now - 5000, ...account, ...uncounted },
      { ...ep, ts: now - 4000, ...account },
      { ...ep, ts: now - 3000, ...uncounted },                          // (a page that sends no table of how long each picture stood)
      { ...ep, ts: now - 2000, ...account, onsetPictures: -3, freezePictures: 'many', coveredPictures: 1e12, pictureMs: 0 },
    ] }),
  });
  assert.equal(res.status, 200);
  const { ids } = await res.json(), kept = [];
  for (const id of ids) {
    const { skips, diagnostics } = await (await callApi(worker, env, `/api/episodes/${id}`)).json();
    assert.equal(skips, 0, 'they are in no count of skips');
    kept.push(Object.fromEntries(Object.keys(uncounted).filter((k) => k in diagnostics).map((k) => [k, diagnostics[k]])));
  }
  assert.deepEqual(kept, [uncounted, {}, uncounted, { onsetPictures: 0, coveredPictures: 1000000 }]);
});

// Since Thu 24 Dec 2026 the page's meter counts a pop by another rule, many times fewer for the same picture. The collector dropped the
// field that says so, and an old count stood beside a new one as if they were one unit.
const popsOf = (now, i, extra) => ({
  ts: now - 60000 + i * 1000, sessionId: 'ses_pops', deviceId: 'dev_pops', host: 'github-pages', app: 'orbiflow',
  sig: '3333', kind: 'H', print: 'jets', chart: 'disc', primaryAction: 'drag', frames: 1000, skips: 0, pops: 0, ...extra,
});
const postEpisodes = async (worker, env, episodes) => (await (await callApi(worker, env, '/api/ingest', {
  method: 'POST', body: JSON.stringify({ episodes }),
})).json()).ids;

test('the rule by which pops were counted stays with the episode, in every answer that tells its pops', async () => {
  const { worker, env, now } = makeTestEnv();
  const popEvents = [{ kind: 'luma-pop', score: 2, tRelMs: 40 }];
  const sent = [{ popRule: 2 }, {}, { popRule: 3 }, { diagnostics: { popRule: 2 } }, { popRule: 'many' }, { popRule: 0 }, { popRule: 1e6 }];
  const told = [2, undefined, 3, 2, undefined, 1, 99];
  const ids = await postEpisodes(worker, env, sent.map((x, i) => popsOf(now, i, { pops: 1, popEvents, buildId: 'abc000' + i, ...x })));
  const read = async (path) => (await callApi(worker, env, path)).json();
  const rules = (rows, get) => ids.map((id) => get(rows.find((e) => e.id === id)));
  const single = [];
  for (const id of ids) single.push(await read('/api/episodes/' + id));
  assert.deepEqual(single.map((e) => e.popRule), told, 'the single episode');
  assert.deepEqual(single.map((e) => e.diagnostics.popRule), told, 'its diagnostics, which the tracker reads');
  assert.deepEqual(rules((await read('/api/episodes?compact=1')).episodes, (e) => e.popRule), told, 'the compact list');
  assert.deepEqual(rules((await read('/api/episodes')).episodes, (e) => e.popRule), told, 'the full list');
  assert.deepEqual(rules((await read('/api/export')).episodes, (e) => e.popRule), told, 'the export');
  const agent = await read('/agent.json');
  for (const list of ['worstPoppedEpisodes', 'recentPoppedEpisodes', 'recentIssueEpisodes']) {
    assert.deepEqual(rules(agent[list], (e) => e.metrics.popRule), told, list);
  }
  const [head, ...rows] = (await (await callApi(worker, env, '/api/export?format=csv')).text()).trim().split('\n').map((l) => l.split(','));
  const at = head.indexOf('popRule');
  assert.deepEqual(ids.map((id) => rows.find((r) => r[0] === String(id))[at]), ['2', '1', '3', '2', '1', '1', '99'], 'the table spells the first rule out');
  const md = async (id) => (await callApi(worker, env, `/api/episodes/${id}?format=md`)).text();
  assert.match(await md(ids[0]), /Visual Pops:\*\* \*\*1\*\* \(rule 2, /);
  assert.match(await md(ids[1]), /Visual Pops:\*\* \*\*1\*\* \(rule 1, /);
});

test('the rule by which px to a texel were told stays with the episode, in every answer that tells its sharpness', async () => {
  const { worker, env, now } = makeTestEnv();
  const sent = [{ pptRule: 2 }, {}, { diagnostics: { pptRule: 2 } }, { pptRule: 'edges' }], told = [2, undefined, 2, undefined];
  const ids = await postEpisodes(worker, env, sent.map((x, i) => popsOf(now, i, { skips: 1, fidGrade: 'soft', fidWorstGrade: 'soft', fidPpt: 2, fidWorstPpt: 2.2, ...x })));
  const read = async (path) => (await callApi(worker, env, path)).json(), rules = (rows, get) => ids.map((id) => get(rows.find((e) => e.id === id)));
  for (const [i, id] of ids.entries()) { const e = await read('/api/episodes/' + id); assert.deepEqual([e.fidPpt, e.pptRule, e.diagnostics.pptRule], [2, told[i], told[i]], 'the single episode'); }
  for (const path of ['/api/episodes?compact=1', '/api/episodes', '/api/export']) assert.deepEqual(rules((await read(path)).episodes, (e) => e.pptRule), told, path);
  const agent = await read('/agent.json');
  assert.deepEqual(rules(agent.recentIssueEpisodes, (e) => e.metrics.pptRule), told, 'the lists for agents');
  assert.match(agent.service.metricDefinitions.pptRule, /never compare/i);
});

test("the page's own meter, its logger, the collector and the daily tracker call the rule of the pops by one name", async () => {
  const { worker, env, now } = makeTestEnv();
  const fidelity = createFidelityTracker({ nowFn: () => 5000 }), sync = { frames: 0, skips: 0, clockHz: 60, events: [] }, sent = [];
  const logger = createSkipLogger({
    hostname: 'yaroslavvb.github.io', defaultEndpoint: 'https://fn-telemetry.test/api/ingest',
    now: () => now - 1000, attachLifecycle: false, flushDelayMs: 0, batchDelayMs: 0,
    getView: () => ({ sig: '442', kind: 'E', chart: 'plane', print: 'weave' }), getSync: () => sync,
    getFidelity: () => fidelity.get({ episode: true }), send: (_, body) => sent.push(body),
  });
  try {
    logger.recordAction('wheel');
    sync.frames = 72;
    fidelity.injectPop({ kind: 'luma-pop' });
    logger.flush('manual');
  } finally { logger.close(); }
  await callApi(worker, env, '/api/ingest', { method: 'POST', body: sent[0] });
  const read = async (path) => (await (await callApi(worker, env, path)).json()).episodes[0];
  for (const path of ['/api/episodes?compact=1', '/api/export']) {
    const ep = slim(await read(path), { app: { split: 'one' } });
    assert.deepEqual([ep.pops, ep.popRule], [1, fidelity.get().popRule], path);
  }
  assert.equal(fidelity.get().popRule, 4);
});

test('a selection that holds both counts of pops says so, and gives each rule its own numbers', async () => {
  const { sqlite, worker, env, now } = makeTestEnv();
  const swipes = [{ op: 'drag', target: 'pattern', t: 5, dt: 90, x0: 0.1, y0: 0.25, x1: 0.6, y1: 0.7, dist: 0.7, pops: 1 }];
  await postEpisodes(worker, env, [
    popsOf(now, 0, { buildId: '0ld0ld0', pops: 40, swipes }), popsOf(now, 1, { buildId: '0ld0ld0', print: 'weave' }),
    popsOf(now, 2, { buildId: 'ne3ne3e', popRule: 2, pops: 3, frames: 3000, swipes }), popsOf(now, 3, { buildId: 'ne3ne3e', popRule: 2, print: 'kagome' }),
    popsOf(now, 4, { app: 'orbiflow-mini', buildId: 'a1a1a1a', print: 'drops' }),   // (it counts no pops, and has no rule)
  ]);
  const read = async (path) => (await callApi(worker, env, path)).json();
  const sum = await read('/api/summary');
  assert.deepEqual([sum.kpis.popRule, sum.kpis.totalPops], ['mixed', 43]);
  assert.deepEqual(sum.kpis.popRules, {
    1: { episodes: 2, frames: 2000, pops: 40, popRatePer1kFrames: 20, firstTs: now - 60000, lastTs: now - 59000 },
    2: { episodes: 2, frames: 4000, pops: 3, popRatePer1kFrames: 0.75, firstTs: now - 58000, lastTs: now - 57000 },
  });
  const rules = (rows, name) => Object.fromEntries(rows.map((r) => [r[name], r.popRule]));
  assert.deepEqual(rules(sum.byBuildId, 'buildId'), { '0ld0ld0': 1, ne3ne3e: 2, a1a1a1a: null }, 'a build has one rule');
  assert.deepEqual(rules(sum.byPrint, 'print'), { jets: 'mixed', weave: 1, kagome: 2, drops: null });
  assert.deepEqual([sum.byHz[0].popRule, sum.byAction[0].popRule, sum.devices[0].popRule], ['mixed', 'mixed', 'mixed']);
  assert.deepEqual(rules(sum.byCombo, 'print'), { jets: 'mixed', weave: 1, kagome: 2, drops: null });
  assert.equal(sum.byCombo[0].print, 'jets', 'the rank of the views goes on');
  // The twin in JavaScript, which the exports use.
  const js = buildSummary({ window: '7d', windowStartTs: now - 7 * 86400000, windowEndTs: now,
    episodeRows: sqlite.prepare('SELECT * FROM episodes ORDER BY ts, id').all(), deviceRows: sqlite.prepare('SELECT * FROM devices').all() });
  assert.deepEqual(sum.kpis, js.kpis);
  for (const k of ['byBuildId', 'byPrint', 'byHz', 'byAction', 'byCombo', 'devices']) assert.deepEqual(sum[k], js[k], k);

  const corpus = await read('/api/swipes?includeCorpus=1');
  assert.deepEqual([corpus.totalPops, corpus.popRule, corpus.byCombo[0].popRule, corpus.corpus.combos[0].popRule], [2, 'mixed', 'mixed', 'mixed']);
  assert.deepEqual(corpus.swipes.map((s) => s.popRule), [2, 1]);

  const agent = await read('/agent.json');
  assert.deepEqual([agent.kpis.popRule, agent.kpis.popRules[2].pops, agent.hotspots[0].popRule], ['mixed', 3, 'mixed']);
  assert.match(agent.service.metricDefinitions.popRule, /never compare/i);
  const md = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(md, /\*\*3 pops\*\* by rule 2 in 4000 frames and \*\*40 pops\*\* by rule 1 in 2000 frames/);
  assert.doesNotMatch(md, /43 pops/);
  assert.match(md, /Two counts of pops\./);
  assert.match(md, /\| 43 \(both rules\) \|/);
  assert.match(md, /\| `0ld0ld0` \| 2 \| 0 \| 0 \| 40 \| 20 \| rule 1 \|/);
  assert.match(md, /\| `ne3ne3e` \| 2 \| 0 \| 0 \| 3 \| 0\.75 \| rule 2 \|/);
  assert.match(md, /\| `a1a1a1a` \| 1 \| 0 \| 0 \| 0 \| 0 \| not counted \|/);
  assert.match(await (await callApi(worker, env, '/api/export?format=md')).text(), /\*\*3 pops\*\* by rule 2 in 4000 frames and \*\*40 pops\*\* by rule 1/);

  // One build, or a later window, has one count, and says which. A rule that nobody has heard of yet is one more.
  const one = await read('/api/summary?buildId=ne3ne3e');
  assert.deepEqual([one.kpis.popRule, Object.keys(one.kpis.popRules)], [2, ['2']]);
  assert.match(await (await callApi(worker, env, '/agent.md?buildId=ne3ne3e')).text(), /\*\*3 pops\*\* by rule 2 \(/);
  assert.doesNotMatch(await (await callApi(worker, env, '/agent.md?buildId=ne3ne3e')).text(), /Two counts of pops/);
  assert.deepEqual([(await read('/api/summary?buildId=none')).kpis.popRule], [null]);
  await postEpisodes(worker, env, [popsOf(now, 5, { buildId: 'n3xtn3x', popRule: 3, pops: 1, print: 'commas' })]);
  assert.deepEqual((await read('/api/summary?window=30d')).kpis.popRules[3], { episodes: 1, frames: 1000, pops: 1, popRatePer1kFrames: 1, firstTs: now - 55000, lastTs: now - 55000 });
  // Where both rules are in the window, each view of the report's table says its own.
  assert.match(await (await callApi(worker, env, '/agent.md?window=30d')).text(), /· commas · .*\| 1 \(rule 3\) \|/);
  // With one device asked for, its totals have the rule. The rows of the devices were not asked for theirs, and claim none.
  const mine = await read('/api/summary?device=dev_pops');
  assert.deepEqual([mine.kpis.popRule, mine.devices[0].pops, 'popRule' in mine.devices[0]], ['mixed', 44, false]);
});

test('Orbiflow is a page of its own: app orbiflow, and links and replay commands to its own addresses', async () => {
  // His words, Fri 11 Dec 2026, of the collector: "the telemetry links to the old [Fenchel] Nielsen page that should
  // be linking to the OrbiFlow page"; and then: "Yes, the report Orbiflow has a page of its own, so the collector
  // can link to it." Orbiflow sends app 'orbiflow' from GitHub Pages and from its Spacesheep space. Its builds of
  // the first day still said 'cut': from its own space those are told by the space's origin.
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);
  const ORBI_SPACE = 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app';
  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        { ts: now - 50_000, deviceId: 'dev_ipad', deviceName: 'iPad', host: 'github-pages', origin: 'https://yaroslavvb.github.io', app: 'orbiflow', buildId: 'aaaaaaa', sig: '*432', kind: 'S', print: 'jets', chart: 'globe', startUrlHash: 'k=*432&print=jets&chart=globe', frames: 600, skips: 7, actions: ['drag'] },
        { ts: now - 40_000, deviceId: 'dev_ipad', deviceName: 'iPad', host: 'spacesheep', origin: ORBI_SPACE, app: 'orbiflow', buildId: 'aaaaaaa', sig: '3333', kind: 'H', print: 'jets', chart: 'disc', startUrlHash: 'k=3333&print=jets', frames: 600, skips: 3, actions: ['play'] },
        { ts: now - 30_000, deviceId: 'dev_ipad', deviceName: 'iPad', host: 'spacesheep', origin: ORBI_SPACE, app: 'cut', buildId: '0fd3d57', sig: '532', kind: 'S', print: 'clocks', chart: 'globe', startUrlHash: 'k=532&print=clocks', frames: 81, skips: 1, actions: ['surface-turn'] },
        { ts: now - 20_000, deviceId: 'dev_m5', deviceName: 'M5', host: 'github-pages', origin: 'https://yaroslavvb.github.io', app: 'cut', buildId: '691cf00', sig: '3333', kind: 'H', print: 'jets', chart: 'disc', startUrlHash: 'k=3333&print=jets', frames: 600, skips: 5, actions: ['drag'] },
        { ts: now - 10_000, deviceId: 'dev_m5', deviceName: 'M5', host: 'spacesheep', origin: 'https://ed8be094-a3d5-4f9f-80bc-f90277f18d64.spacesheep.app', app: 'cut', buildId: '691cf00', sig: '2222', kind: 'E', print: 'chain', chart: 'plane', startUrlHash: 'k=2222&print=chain', frames: 100, skips: 2, actions: ['drag'] },
      ],
    }),
  });
  assert.equal(ingest.status, 200);
  const ep = async (id) => (await callApi(worker, env, `/api/episodes/${id}`)).json();
  const [e1, e2, e3, e4, e5] = [await ep(1), await ep(2), await ep(3), await ep(4), await ep(5)];

  // 1 and 2: Orbiflow, by its own word, from either host
  assert.deepEqual([e1.app, e1.page, e1.host], ['orbiflow', 'orbiflow', 'github-pages']);
  assert.equal(e1.reproUrls.githubPages, 'https://yaroslavvb.github.io/orbiflow/#k=*432&print=jets&chart=globe&repro=1');
  assert.equal(e1.reproUrls.spacesheep, 'https://spacesheep.dev/@yaroslavvb/orbiflow#k=%2A432&print=jets&chart=globe&repro=1');
  assert.deepEqual([e2.app, e2.page, e2.host], ['orbiflow', 'orbiflow', 'spacesheep']);
  assert.equal(e2.reproUrls.spacesheep, 'https://spacesheep.dev/@yaroslavvb/orbiflow#k=3333&print=jets&repro=2');
  // 3: Orbiflow by its space, though it said 'cut'
  assert.deepEqual([e3.app, e3.page], ['cut', 'orbiflow']);
  assert.equal(e3.reproUrls.githubPages, 'https://yaroslavvb.github.io/orbiflow/#k=532&print=clocks&repro=3');
  // 4 and 5: the Fenchel–Nielsen page keeps its own addresses, from GitHub Pages and from its own space
  assert.deepEqual([e4.app, e4.page], ['cut', 'cut']);
  assert.equal(e4.reproUrls.githubPages, 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#k=3333&print=jets&repro=4');
  assert.equal(e4.reproUrls.spacesheep, 'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen#k=3333&print=jets&repro=4');
  assert.deepEqual([e5.app, e5.page], ['cut', 'cut']);

  // an episode's brief names the command and the repository of its page
  const md1 = await (await callApi(worker, env, '/api/episodes/1?format=md')).text();
  assert.match(md1, /`node tools\/repro-episode\.mjs 1` \(in yaroslavvb\/orbiflow\)/);
  assert.match(md1, /Open Orbiflow \(https:\/\/yaroslavvb\.github\.io\/orbiflow\/\)/);
  assert.match(md1, /https:\/\/spacesheep\.dev\/@yaroslavvb\/orbiflow#/);
  const md4 = await (await callApi(worker, env, '/api/episodes/4?format=md')).text();
  assert.match(md4, /`node standalone\/fenchel-nielsen\/tools\/repro-episode\.mjs 4` \(in yaroslavvb\/animated-groups-fable\)/);
  assert.match(md4, /Open fenchel-nielsen-cut\.html/);

  // the list can be asked for one page, and compact rows say their page
  const only = await (await callApi(worker, env, '/api/episodes?app=orbiflow')).json();
  assert.deepEqual(only.episodes.map((x) => x.id).sort((a, b) => a - b), [1, 2]);
  const compact = await (await callApi(worker, env, '/api/episodes?compact=1')).json();
  assert.deepEqual(compact.episodes.map((x) => [x.id, x.page]).sort((a, b) => a[0] - b[0]),
    [[1, 'orbiflow'], [2, 'orbiflow'], [3, 'orbiflow'], [4, 'cut'], [5, 'cut']]);

  // The agent's report: both pages' addresses, each episode's command in its own repository
  const agent = await (await callApi(worker, env, '/agent.json')).json();
  assert.equal(agent.service.targetUrls.orbiflowGithubPages, 'https://yaroslavvb.github.io/orbiflow/');
  assert.equal(agent.service.targetUrls.orbiflowSpacesheep, 'https://spacesheep.dev/@yaroslavvb/orbiflow');
  assert.equal(agent.service.targetUrls.githubPages, 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html');
  const byId = new Map();
  for (const x of [...(agent.worstEpisodes || []), ...(agent.recentSkippedEpisodes || [])]) byId.set(x.id, x);
  assert.equal(byId.get(1).repro.cli, 'node tools/repro-episode.mjs 1');
  assert.equal(byId.get(1).repro.repo, 'yaroslavvb/orbiflow');
  assert.equal(byId.get(3).repro.cli, 'node tools/repro-episode.mjs 3');
  assert.equal(byId.get(4).repro.cli, 'node standalone/fenchel-nielsen/tools/repro-episode.mjs 4');
  assert.equal(byId.get(4).repro.repo, 'yaroslavvb/animated-groups-fable');
  const hot = (agent.hotspots || []).find((h) => h.sig === '*432');
  assert.ok(hot && hot.repro, 'the Orbiflow hotspot has a repro');
  assert.equal(hot.repro.cli, `node tools/repro-episode.mjs ${hot.sampleEpisodeId}`);
  assert.match(hot.repro.githubPagesUrl, /^https:\/\/yaroslavvb\.github\.io\/orbiflow\/#/);
  const one = await (await callApi(worker, env, '/agent.json?app=orbiflow')).json();
  assert.ok((one.hotspots || []).every((h) => /^node tools\/repro-episode\.mjs \d+$/.test(h.repro.cli)), 'app=orbiflow leaves Orbiflow alone');
  assert.ok((one.hotspots || []).length >= 1);

  const md = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(md, /`node tools\/repro-episode\.mjs 1`/);
  assert.match(md, /`node standalone\/fenchel-nielsen\/tools\/repro-episode\.mjs 4`/);
  assert.match(md, /is run in the Orbiflow repository/);
  assert.match(md, /\?app=orbiflow/);
});

test('Orbiflow Mini is one page under the name it had until 22 Dec 2026 and the one it has', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);
  const row = (ago, app) => ({ ts: now - ago, deviceId: 'dev_m5', deviceName: 'M5', host: 'github-pages', origin: 'https://yaroslavvb.github.io', app, buildId: 'aaaaaaa', sig: '*642', kind: 'H', print: 'jets', chart: 'disc', startUrlHash: 'k=*642&print=jets', frames: 600, skips: 2, actions: ['pan'] });
  const sent = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes: [row(30_000, 'orbiflow-minimal-slow'), row(20_000, 'orbiflow-mini'), row(10_000, 'orbiflow')] }),
  });
  assert.equal(sent.status, 200);
  const ask = async (path) => (await callApi(worker, env, path)).json();
  const { episodes } = await ask('/api/episodes?app=orbiflow-mini');
  assert.deepEqual(episodes.map((e) => [e.id, e.page]).sort((a, b) => a[0] - b[0]), [[1, 'orbiflow-mini'], [2, 'orbiflow-mini']]);
  for (const { id } of episodes) {
    const e = await ask(`/api/episodes/${id}`);
    assert.equal(e.reproUrls.githubPages, `https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=*642&print=jets&repro=${id}`);
    assert.equal(e.reproUrls.spacesheep, `https://spacesheep.dev/@yaroslavvb/orbiflow-mini#k=%2A642&print=jets&repro=${id}`);
  }
  assert.equal((await ask('/api/summary?app=orbiflow-mini')).kpis.totalEpisodes, 2);
  assert.deepEqual((await ask('/api/episodes?app=orbiflow')).episodes.map((e) => e.id), [3]);
});

test('Live dashboard freshness (_live=1) immediately sees new Spacesheep/Orbiflow ingests while keeping D1 scans at 0 when unchanged', async () => {
  let fakeNow = 1_797_050_000_000;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const baseDb = createD1Adapter(sqlite);
  let heavyEpisodeScans = 0;
  const trackedDb = {
    prepare(sql) {
      const wrap = (stmt) => ({
        bind(...args) { return wrap(stmt.bind(...args)); },
        run: () => stmt.run(),
        first(col) {
          if (
            /FROM\s+episodes\b/i.test(sql)
            && !/SELECT\s+COALESCE\(\(SELECT\s+MAX\(id\)/i.test(sql)
            && !/ORDER\s+BY\s+id\s+DESC\s+LIMIT\s+1/i.test(sql)
          ) {
            heavyEpisodeScans++;
          }
          return stmt.first(col);
        },
        all() {
          if (/FROM\s+episodes\b/i.test(sql)) heavyEpisodeScans++;
          return stmt.all();
        },
      });
      return wrap(baseDb.prepare(sql));
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };
  const env = { DB: trackedDb };

  // Two distinct PoP isolates: isolateA ingests, isolateB serves dashboard
  const isolateA = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });
  const isolateB = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });

  // 1. Initial dashboard load with 0 episodes
  const r0 = await callApi(isolateB, env, '/api/summary?window=7d&host=spacesheep&app=orbiflow&_live=1');
  assert.equal(r0.status, 200);
  assert.equal(r0.headers.get('cache-control'), 'no-store');
  const j0 = await r0.json();
  assert.equal(j0.kpis.totalEpisodes, 0);

  // 2. Repeat _live=1 load with unchanged data_version -> 0 heavy episode scans
  heavyEpisodeScans = 0;
  const r1 = await callApi(isolateB, env, '/api/summary?window=7d&host=spacesheep&app=orbiflow&_live=1');
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('cache-control'), 'no-store');
  assert.equal(heavyEpisodeScans, 0, 'unchanged data_version must reuse memCache without scanning episodes');

  // 3. Pixel 10 Pro XL + iPad Chrome ingest Orbiflow on Spacesheep into isolateA (different isolate!)
  fakeNow += 2000;
  const ing = await callApi(isolateA, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app' },
    body: JSON.stringify({
      episodes: [
        {
          ts: fakeNow - 500,
          deviceId: 'dev_pixel10_ss',
          deviceName: 'Pixel 10 Pro XL',
          host: 'spacesheep',
          app: 'orbiflow',
          sig: '4*2',
          print: 'jets',
          chart: 'plane',
          frames: 120,
          skips: 4,
        },
        {
          ts: fakeNow - 200,
          deviceId: 'dev_917677e46a194b1f',
          deviceName: 'iPad · Chrome 159',
          host: 'spacesheep',
          app: 'orbiflow',
          sig: '532',
          print: 'clocks',
          chart: 'globe',
          frames: 180,
          skips: 1,
        },
      ],
    }),
  });
  assert.equal(ing.status, 200);

  // 4. Immediately (only 2s later!) /api/episodes?_live=1 sees BOTH new Spacesheep/Orbiflow episodes;
  // after summary's 5s anti-overload cooldown, /api/summary?_live=1 recomputes cleanly too (well inside 5m TTL!).
  const ep2 = await (await callApi(isolateB, env, '/api/episodes?window=7d&host=spacesheep&app=orbiflow&compact=1&_live=1')).json();
  assert.equal(ep2.total, 2);
  assert.deepEqual(ep2.episodes.map((e) => e.deviceId).sort(), ['dev_917677e46a194b1f', 'dev_pixel10_ss']);

  fakeNow += 4000;
  heavyEpisodeScans = 0;
  const r2 = await callApi(isolateB, env, '/api/summary?window=7d&host=spacesheep&app=orbiflow&_live=1');
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('cache-control'), 'no-store');
  assert.ok(heavyEpisodeScans > 0, 'changed data_version must recompute immediately after short cooldown');
  const j2 = await r2.json();
  assert.equal(j2.kpis.totalEpisodes, 2);
  assert.equal(j2.lastIngestedAt, fakeNow - 4000);

  // 5. Also verify cross-PoP non-_live D1 snapshot invalidates immediately when data_version changes!
  const isolateC = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });
  const r3 = await callApi(isolateC, env, '/api/summary?window=7d&host=spacesheep&app=orbiflow');
  assert.equal(r3.status, 200);
  assert.equal(r3.headers.get('x-telemetry-cache'), 'd1-snapshot');
  assert.equal((await r3.json()).kpis.totalEpisodes, 2);

  fakeNow += 6000;
  await callApi(isolateA, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: fakeNow - 100,
      deviceId: 'dev_pixel10_ss',
      host: 'spacesheep',
      app: 'orbiflow',
      sig: '*642',
      print: 'jets',
      chart: 'disc',
      frames: 60,
      skips: 2,
    }),
  });
  const isolateD = createWorkerHandler({ now: () => fakeNow, cacheTtlMs: 300000 });
  const r4 = await callApi(isolateD, env, '/api/summary?window=7d&host=spacesheep&app=orbiflow');
  assert.equal((await r4.json()).kpis.totalEpisodes, 3, 'changed data_version must not serve stale D1 snapshot within TTL');
});

test('Deleting records and renaming a device take the key: nothing else opens them, and nothing else asks for it', async () => {
  const { sqlite, worker, env, now } = makeTestEnv(1_797_100_000_000, {
    DASHBOARD_PASS_SHA256: createHash('sha256').update('unit-test-gate-token-92').digest('hex'),
    ASSETS: { async fetch() { return new Response('<html>dashboard</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }); } },
  });
  const locked = { ...env, WRITE_KEY_SHA256: TEST_WRITE_KEY_SHA256 };
  for (const [k, deviceId] of [['a', 'dev_917677e46a194b1f'], ['b', 'dev_other']]) {
    const r = await callApi(worker, locked, '/api/ingest', {
      method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.42' },
      body: JSON.stringify({ ts: now - 1000, deviceId, host: 'github-pages', app: 'orbiflow', sig: '532', print: 'clocks', frames: 100, skips: 1, sessionId: `s_${k}` }),
    });
    assert.equal(r.status, 200, 'a page reports with no key, as it did');
  }
  const held = () => ({
    episodes: sqlite.prepare('SELECT COUNT(*) AS n FROM episodes').get().n,
    aliases: sqlite.prepare('SELECT COUNT(*) AS n FROM devices WHERE alias IS NOT NULL').get().n,
  });
  assert.deepEqual(held(), { episodes: 2, aliases: 0 });

  // none of these is the key: nothing; a wrong one; the hash that is in the Worker's settings; the dashboard's
  // password; the dashboard's cookie, whether the password or a known device brought it
  const pass = await callApi(worker, locked, '/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'unit-test-gate-token-92' }) });
  const byPass = (pass.headers.get('set-cookie') || '').split(';')[0];
  const front = await callApi(worker, locked, '/', { headers: { 'CF-Connecting-IP': '198.51.100.42' } });
  const byDevice = (front.headers.get('set-cookie') || '').split(';')[0];
  assert.match(byPass, /^fn_dash_auth=./);
  assert.match(byDevice, /^fn_dash_auth=./);
  const notTheKey = [
    {}, { 'X-Telemetry-Key': 'wrong' }, { 'X-Telemetry-Key': TEST_WRITE_KEY_SHA256 }, { 'X-Telemetry-Key': `${TEST_WRITE_KEY} x` },
    { 'X-Telemetry-Key': 'unit-test-gate-token-92' }, { Authorization: 'Bearer wrong' }, { Authorization: `Basic ${TEST_WRITE_KEY}` },
    { Cookie: byPass }, { Cookie: byDevice, 'CF-Connecting-IP': '198.51.100.42' },
  ];
  const writes = [
    ['DELETE', '/api/episodes?confirm=1'], ['DELETE', '/api/episodes?confirm=1&id=1'], ['DELETE', '/api/episodes'],
    ['PATCH', '/api/devices/dev_other'], ['PATCH', '/api/devices/dev_missing'],
  ];
  const bodyOf = (method) => (method === 'PATCH' ? { body: JSON.stringify({ alias: 'mine' }) } : {});
  for (const headers of notTheKey) {
    for (const [method, where] of writes) {
      const r = await callApi(worker, locked, where, { keyed: false, method, headers: { 'Content-Type': 'application/json', ...headers }, ...bodyOf(method) });
      const said = await r.json();
      assert.equal(r.status, 401, `${method} ${where} with ${JSON.stringify(Object.keys(headers))}`);
      assert.equal(said.needsKey, true);
      assert.equal(JSON.stringify(said).includes(TEST_WRITE_KEY_SHA256), false, 'the refusal does not say what the key hashes to');
    }
  }
  // with no key set in the Worker's settings (or one that is no SHA-256) nothing opens them, the right key neither
  for (const unset of [env, { ...env, WRITE_KEY_SHA256: '' }, { ...env, WRITE_KEY_SHA256: 'abc' }]) {
    for (const [method, where] of writes) {
      const r = await callApi(worker, unset, where, { keyed: false, method, headers: { 'Content-Type': 'application/json', 'X-Telemetry-Key': TEST_WRITE_KEY }, ...bodyOf(method) });
      assert.equal(r.status, 401);
      assert.match((await r.json()).error, /no key has been set/);
    }
  }
  assert.deepEqual(held(), { episodes: 2, aliases: 0 }, 'nothing was deleted and nothing renamed');

  // reading takes no key, as it did (his word, 11 Dec 2026: the API keeps answering)
  for (const where of ['/api/health', '/api/episodes', '/api/summary?window=all', '/agent.json?window=all', '/agent.md?window=all', '/api/export?format=json']) {
    assert.equal((await callApi(worker, locked, where)).status, 200, where);
  }

  // with the key, either way of sending it
  const renamed = await callApi(worker, locked, '/api/devices/dev_other', { keyed: false, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Telemetry-Key': TEST_WRITE_KEY }, body: JSON.stringify({ alias: 'Other' }) });
  assert.equal(renamed.status, 200);
  assert.deepEqual(held(), { episodes: 2, aliases: 1 });
  const one = await callApi(worker, locked, '/api/episodes?confirm=1&id=1', { keyed: false, method: 'DELETE', headers: { Authorization: `Bearer ${TEST_WRITE_KEY}` } });
  assert.equal(one.status, 200);
  assert.deepEqual(held(), { episodes: 1, aliases: 1 });
});

test('Dashboard gate: recognizes OWNER_DEVICE_IDS by D1 last_ip, unlocks via password cookie, and keeps APIs open', async () => {
  const now = 1_797_050_000_000;
  const crypto = await import('node:crypto');
  const testPass = 'unit-test-gate-token-91';
  const testPassSha = crypto.createHash('sha256').update(testPass).digest('hex');

  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const DB = createD1Adapter(sqlite);
  const worker1 = createWorkerHandler({ now: () => now });
  const worker2 = createWorkerHandler({ now: () => now });
  const env = {
    DB,
    DASHBOARD_PASS_SHA256: testPassSha,
    ASSETS: {
      async fetch(req) {
        return new Response(`<html>dashboard:${new URL(req.url).pathname}</html>`, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  };

  // 1. Unrecognized visitor on '/' and '/index.html' gets 401 password gate
  for (const p of ['/', '/index.html']) {
    const r = await callApi(worker1, env, p, { headers: { 'CF-Connecting-IP': '203.0.113.10' } });
    assert.equal(r.status, 401);
    assert.match(r.headers.get('content-type') || '', /text\/html/);
    assert.match(r.headers.get('cache-control') || '', /no-store/);
    const html = await r.text();
    assert.match(html, /type="password"/);
    assert.ok(!html.includes(testPass), 'gate HTML must never expose password');
  }

  // 2. Wrong password returns 401 and sets no cookie
  const badAuth = await callApi(worker1, env, '/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password' }),
  });
  assert.equal(badAuth.status, 401);
  assert.equal(badAuth.headers.get('set-cookie'), null);

  // 3. Valid password returns 200 + HttpOnly; Secure; SameSite=Lax cookie that unlocks across isolates
  const okAuth = await callApi(worker1, env, '/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: testPass }),
  });
  assert.equal(okAuth.status, 200);
  const setCookie = okAuth.headers.get('set-cookie') || '';
  assert.match(setCookie, /^fn_dash_auth=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);
  const cookiePair = setCookie.split(';')[0];

  const unlockedRes = await callApi(worker2, env, '/', {
    headers: { Cookie: cookiePair, 'CF-Connecting-IP': '203.0.113.99' },
  });
  assert.equal(unlockedRes.status, 200);
  assert.equal(await unlockedRes.text(), '<html>dashboard:/</html>');
  assert.match(unlockedRes.headers.get('cache-control') || '', /no-store/);

  // 4. Known OWNER_DEVICE_IDS device ingests from IP -> that IP automatically unlocks '/' across isolates
  const ownerIng = await callApi(worker1, env, '/api/ingest', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '198.51.100.42', Origin: 'https://yaroslavvb.github.io' },
    body: JSON.stringify({
      ts: now - 1000,
      deviceId: 'dev_917677e46a194b1f',
      host: 'github-pages',
      app: 'orbiflow',
      sig: '532',
      print: 'clocks',
      chart: 'globe',
      frames: 120,
      skips: 0,
    }),
  });
  assert.equal(ownerIng.status, 200);

  // Separate isolate (worker2) recognizes 198.51.100.42 via D1 devices.last_ip lookup
  const ownerDash = await callApi(worker2, env, '/', {
    headers: { 'CF-Connecting-IP': '198.51.100.42' },
  });
  assert.equal(ownerDash.status, 200);
  assert.equal(await ownerDash.text(), '<html>dashboard:/</html>');
  assert.match(ownerDash.headers.get('set-cookie') || '', /^fn_dash_auth=/);

  // 4b. Newer owner device ID (e.g. Pixel 10 Pro XL on cellular IP) also auto-unlocks '/'
  const pixel10Ing = await callApi(worker1, env, '/api/ingest', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '198.51.100.77', Origin: 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app' },
    body: JSON.stringify({
      ts: now - 800,
      deviceId: 'dev_7b892b797c7b4252',
      host: 'spacesheep',
      app: 'orbiflow',
      sig: '4*2',
      print: 'jets',
      chart: 'plane',
      frames: 90,
      skips: 1,
    }),
  });
  assert.equal(pixel10Ing.status, 200);
  const pixel10Dash = await callApi(worker2, env, '/', {
    headers: { 'CF-Connecting-IP': '198.51.100.77' },
  });
  assert.equal(pixel10Dash.status, 200);

  // 5. Non-owner device IP does NOT unlock '/'
  const strangerIng = await callApi(worker1, env, '/api/ingest', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.55' },
    body: JSON.stringify({
      ts: now - 500,
      deviceId: 'dev_stranger_123',
      frames: 60,
      skips: 0,
    }),
  });
  assert.equal(strangerIng.status, 200);
  const strangerDash = await callApi(worker2, env, '/', {
    headers: { 'CF-Connecting-IP': '203.0.113.55' },
  });
  assert.equal(strangerDash.status, 401);

  // 6. CLI / agent / ingest endpoints remain open without cookies
  for (const ep of ['/api/health', '/api/summary', '/api/episodes?app=orbiflow', '/agent.json', '/agent.md']) {
    const r = await callApi(worker2, env, ep, { headers: { 'CF-Connecting-IP': '203.0.113.55' } });
    assert.equal(r.status, 200, `Endpoint ${ep} must stay open for CLI/agent tools`);
  }
});

test('A question has one bound on each side of ts, and answers what a reading of every row answers', async () => {
  const now = 1_797_110_000_000;
  const H = 3600_000;
  const { sqlite, worker, env } = makeTestEnv(now);
  // an episode every 30 minutes for nine days (under the 500 a page may hold), some of them long (one spans 30 h, as a tab left open does)
  const ins = sqlite.prepare('INSERT INTO episodes (ts, received_at, episode_start_ts, duration_ms, build_id, sig, skips, frames) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const rows = [];
  for (let i = 0; i < 432; i++) {
    const ts = now - i * 30 * 60_000 - 1;
    const dur = i % 97 === 0 ? 30 * H : 45_000;
    rows.push({ ts, start: i % 3 ? ts - dur : 0, dur, build: i % 50 === 0 ? 'abc1234' : 'def5678' });
    const r = rows[rows.length - 1];
    ins.run(r.ts, r.ts, r.start, r.dur, r.build, '3333', 0, 10);
  }
  const { parseQueryFilters, tightestRange } = await import('../src/stats-episodes.js');
  const { parseSwipeFilters } = await import('../src/stats-swipes.js');
  const bounds = (sql) => [(sql.match(/\bts >= \?/g) || []).length, (sql.match(/\bts < \?/g) || []).length];

  const at = now - 50 * H;
  let asked = 0;
  for (const win of ['', 'window=1h', 'window=24h', 'window=7d', 'window=30d', 'window=all', 'days=3']) {
    for (const bucket of ['', `bucketFrom=${at}`, `bucketTo=${at + H}`, `bucketFrom=${at}&bucketTo=${at + H}`, `bucketFrom=${now - 8.5 * 24 * H}&bucketTo=${at}`]) {
      for (const around of ['', `around=${at + 20 * 60_000}&padSec=600`]) {
        const qs = [win, bucket, around].filter(Boolean).join('&');
        const f = parseQueryFilters(new URLSearchParams(qs), { now });
        const [lo, hi] = bounds(f.whereSql);
        assert.ok(lo <= 1 && hi <= 1, `${qs}: ${f.whereSql}`);
        const s = bounds(parseSwipeFilters(new URLSearchParams(qs), { now }).whereSql);
        assert.ok(s[0] <= 1 && s[1] <= 1, `swipes ${qs}`);
        const want = rows.filter((r) => (f.windowStartTs === null || r.ts >= f.windowStartTs)
          && (f.bucketFrom === null || r.ts >= f.bucketFrom) && (f.bucketTo === null || r.ts < f.bucketTo)
          && (f.aroundFrom === null || (r.ts >= f.aroundFrom && (r.start || r.ts - r.dur) <= f.aroundTo)));
        const got = await (await callApi(worker, env, `/api/episodes?limit=500&compact=1&${qs}`)).json();
        assert.deepEqual(got.episodes.map((e) => e.ts), want.map((r) => r.ts), qs || '(no words)');
        assert.equal(got.total, want.length, `${qs}: total`);
        asked++;
      }
    }
  }
  assert.equal(asked, 70);
  assert.deepEqual(tightestRange([null, 5, 9, undefined, NaN], [null]), { from: 9, to: null });
  assert.deepEqual(tightestRange([], [7, 3]), { from: null, to: 3 });

  // a build's episodes come from an index of their own, in the order asked
  const f = parseQueryFilters(new URLSearchParams('window=30d&buildId=abc1234'), { now });
  const plan = sqlite.prepare(`EXPLAIN QUERY PLAN SELECT * FROM episodes ${f.whereSql} ORDER BY ${f.sortSql} LIMIT 50`).all(...f.whereParams).map((r) => r.detail);
  assert.match(plan[0], /idx_episodes_build_ts \(build_id=\? AND ts>\?\)/);
  assert.equal(plan.length, 1, `no sort of its own: ${plan}`);
});

test('The list counts the rows of the window only when its page does not say how many there are', async () => {
  const now = 1_797_110_000_000;
  const { sqlite, DB } = makeTestEnv(now);
  const ins = sqlite.prepare('INSERT INTO episodes (ts, received_at, duration_ms, sig, skips, frames) VALUES (?, ?, ?, ?, ?, ?)');
  for (let i = 0; i < 25; i++) ins.run(now - 1000 * (i + 1), now, 900, i < 10 ? '3333' : '532', 0, 10);
  let counts = 0;
  const spy = { ...DB, prepare: (sql) => { if (/SELECT COUNT\(\*\)/.test(sql)) counts++; return DB.prepare(sql); } };
  const worker = createWorkerHandler({ now: () => now });
  const ask = async (qs) => { counts = 0; const j = await (await callApi(worker, { DB: spy }, `/api/episodes?${qs}`)).json(); return [j.episodes.length, j.total, counts]; };
  assert.deepEqual(await ask('limit=50'), [25, 25, 0], 'a short page');
  assert.deepEqual(await ask('limit=50&sig=3333'), [10, 10, 0], 'a short page of one view');
  assert.deepEqual(await ask('limit=50&sig=none'), [0, 0, 0], 'nothing found');
  assert.deepEqual(await ask('limit=10'), [10, 25, 1], 'a full page');
  assert.deepEqual(await ask('limit=25'), [25, 25, 1], 'a page that is exactly full');
  assert.deepEqual(await ask('limit=10&offset=20'), [5, 25, 0], 'the last page');
  assert.deepEqual(await ask('limit=10&offset=40'), [0, 25, 1], 'a page past the end');
});

test('The kept count is the count: episodes added late and out of order, the window moving on, a deletion', async () => {
  const { countRows } = await import('../src/kept-count.js');
  const { parseQueryFilters } = await import('../src/stats-episodes.js');
  const { parseSwipeFilters } = await import('../src/stats-swipes.js');
  const H = 3600_000;
  let now = 1_797_110_000_000, seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const { sqlite, DB } = makeTestEnv(now);
  const ins = sqlite.prepare('INSERT INTO episodes (ts, received_at, duration_ms, sig, app, build_id, skips, frames) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const swipe = sqlite.prepare('INSERT INTO swipes (episode_id, ts, sig, flick) VALUES (?, ?, ?, ?)');
  // (as an ingest does: most arrive as they end, some up to an hour late, and one in forty a day late)
  const add = (n) => {
    for (let i = 0; i < n; i++) {
      const late = rnd() < 0.025 ? 24 * H * rnd() : rnd() < 0.2 ? H * rnd() : 20_000 * rnd();
      const r = rnd();
      const ts = Math.round(now - late);
      const id = ins.run(ts, now, 900, r < 0.4 ? '3333' : '532', rnd() < 0.7 ? 'orbiflow' : 'cut', r < 0.1 ? 'aaa1111' : 'bbb2222', r < 0.3 ? 2 : 0, 10).lastInsertRowid;
      if (rnd() < 0.8) swipe.run(id, ts, r < 0.4 ? '3333' : '532', rnd() < 0.5 ? 1 : 0);
    }
  };
  for (let k = 0; k < 200; k++) { add(2); now += H; }
  let whole = 0, carried = 0;
  const spy = { ...DB, prepare: (sql) => {
    if (/AS added/.test(sql)) carried++; else if (/SELECT COUNT\(\*\)/.test(sql)) whole++;
    return DB.prepare(sql);
  } };
  const questions = ['', 'window=24h', 'window=all', 'app=orbiflow', 'app=orbiflow&sig=3333&onlySkips=1', 'window=24h&buildId=aaa1111', 'hz=60&app=cut',
    'swipes?', 'swipes?window=24h&sig=3333', 'swipes?flick=1'];
  const check = async (question, what) => {
    const table = question.startsWith('swipes?') ? 'swipes' : 'episodes', qs = question.replace('swipes?', '');
    const f = (table === 'swipes' ? parseSwipeFilters : parseQueryFilters)(new URLSearchParams(qs), { now });
    const want = sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} ${f.whereSql}`).get(...f.whereParams).n;
    assert.equal(await countRows(spy, table, f, now), want, `${question || '(the week)'} ${what}`);
    return want;
  };
  let seen = 0;
  for (let k = 0; k < 300; k++) {
    now += Math.round(rnd() * 20 * 60_000);
    if (rnd() < 0.7) add(1 + Math.floor(3 * rnd()));
    for (const qs of questions) if (rnd() < 0.6) seen += (await check(qs, `step ${k}`)) > 0 ? 1 : 0;
  }
  assert.ok(seen > 1000, `${seen} counts above nothing`);
  // (50 hours went by: each question was counted from the rows about once a day, and carried the rest of the time)
  assert.ok(whole <= questions.length * 4 && carried > 1000, `${whole} whole, ${carried} carried`);

  // a deletion takes rows out from under a kept count: the route empties the cache, and the next one is whole
  const worker = createWorkerHandler({ now: () => now });
  const gone = await callApi(worker, { DB }, '/api/episodes?buildId=aaa1111&window=all&confirm=1', { method: 'DELETE' });
  assert.equal(gone.status, 200);
  whole = 0;
  for (const qs of questions) await check(qs, 'after a deletion');
  assert.equal(whole, questions.length);
});

test('rollupSql single-parse JSONB handles metric versions, blankFramesMode, skipBreakdown fallbacks, gpuMetrics, and malformed JSON', async () => {
  const now = 1_797_110_000_000;
  const { sqlite, worker, env } = makeTestEnv(now);
  const ins = sqlite.prepare(`
    INSERT INTO episodes (
      ts, received_at, duration_ms, session_id, device_id, device_name, app, build_id,
      sig, print, chart, mode, primary_action, frames, skips, blank_frames, anomaly_count,
      causes_json, anomalies_json, diagnostics_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  // 1. v1 legacy blank_frames + anomalies_json cadence-jerk + causes_json screen fallback + gpuMetrics
  ins.run(
    now - 5000, now, 1000, 's1', 'dev1', 'Pixel 9', 'orbiflow', 'bld1',
    '3333', 'jets', 'plane', 'pattern', 'drag', 100, 4, 7, 0,
    JSON.stringify({ screen: 3 }),
    JSON.stringify([{ kind: 'drag-cadence-jerk' }, { kind: 'wheel-cadence-jerk' }]),
    JSON.stringify({ gpuMetrics: { gpuMsP95: 14.5, gpuMsMax: 22.0, gpuMsP50: 8.0, fboPassesMax: 12, simRes: 192, dyeRes: 512, childActive: true } })
  );
  // 2. v2 metricVersion with blankFramesMode='window-delta' + explicit skipBreakdown object
  ins.run(
    now - 4000, now, 1000, 's1', 'dev1', 'Pixel 9', 'orbiflow', 'bld2',
    '3333', 'jets', 'plane', 'pattern', 'drag', 120, 2, 5, 0,
    JSON.stringify({ screen: 9 }),
    JSON.stringify([{ kind: 'motion-cadence-jerk' }]),
    JSON.stringify({
      metricVersion: 2,
      blankFramesMode: 'window-delta',
      skipBreakdown: { cpuJs: 2, shaderCompile: 1, fboAlloc: 1, gpuBackpressure: 4, inputCadence: 5, displayExternal: 6 },
      gpuMetrics: { gpuMsP95: 9.0, gpuMsMax: 15.0, fboPassesMax: 6, simRes: 128, dyeRes: 256, childActive: false },
    })
  );
  // 3. v1 blankFramesMode='window-delta' (no metricVersion)
  ins.run(
    now - 3000, now, 1000, 's2', 'dev1', 'Pixel 9', 'orbiflow', 'bld1',
    '532', 'chains', 'globe', 'surface', 'drag', 60, 0, 3, 0,
    '{}', '[]',
    JSON.stringify({ blankFramesMode: 'window-delta' })
  );
  // 4. Malformed diagnostics_json must not throw
  ins.run(
    now - 2000, now, 1000, 's3', 'dev1', 'Pixel 9', 'orbiflow', 'bld1',
    '532', 'chains', 'globe', 'surface', 'drag', 50, 1, 2, 1,
    '{}', '[]',
    '{bad json'
  );

  const res = await callApi(worker, env, '/api/summary?window=7d');
  assert.equal(res.status, 200);
  const sum = await res.json();
  assert.equal(sum.kpis.totalEpisodes, 4);
  assert.equal(sum.kpis.totalBlankFrames, 8, 'only delta/v2 blank_frames (5 + 3) count toward totalBlankFrames');
  assert.equal(sum.kpis.legacyBlankFrameRows, 2, 'v1 legacy + malformed row with blank_frames > 0');
  assert.equal(sum.kpis.legacyBlankFramesRawSum, 9, '7 + 2');
  assert.equal(sum.kpis.legacyBlankFramesMax, 7);
  assert.equal(sum.kpis.anomalyEpisodes, 3, '2 delta-blank episodes + 1 direct anomaly episode');
  // The old rows claim 24 causes for seven skips. Only the three explicit
  // screen charges survive. The contradictory v2 attribution covers none.
  assert.equal(sum.kpis.totalSkips, 7);
  assert.deepEqual(sum.skipBreakdown, {
    cpuJs: 0, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 0, inputCadence: 0, displayExternal: 3, unknown: 4,
  });
  const old = sqlite.prepare('SELECT * FROM episodes ORDER BY id').all();
  assert.deepEqual(buildSummary({ window: '7d', windowStartTs: now - 7 * 86400000, windowEndTs: now,
    episodeRows: old, deviceRows: [] }).skipBreakdown, sum.skipBreakdown);
  for (const path of ['/api/episodes', '/api/episodes?compact=1']) {
    const { episodes } = await (await callApi(worker, env, path)).json();
    const row = i => episodes.find(e => e.id === old[i].id).skipBreakdown;
    assert.equal(row(0).displayExternal, 3);
    assert.equal(row(0).unknown, 1);
    assert.equal(row(1).unknown, 2);
    assert.equal(row(1).inputCadence, 0);
    assert.equal(row(3).unknown, 1);
  }
  const bld1 = sum.byBuildId.find((b) => b.buildId === 'bld1');
  assert.equal(bld1.gpuMsP95Max, 14.5);
  assert.equal(bld1.fboPassesMax, 12);
  assert.equal(sum.gpuHotspots.length, 1);
  assert.equal(sum.gpuHotspots[0].episodes, 2);
  assert.equal(sum.gpuHotspots[0].gpuMsP95, 14.5);
  assert.equal(sum.gpuHotspots[0].childActive, true);
});

test('serveCachedGet does not amplify D1 overload with a second retry when no stale snapshot exists', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const baseDb = createD1Adapter(sqlite);
  let rollupAttempts = 0;
  const overloadedDb = {
    prepare(sql) {
      const stmt = baseDb.prepare(sql);
      return {
        bind(...args) { return this._wrap(stmt.bind(...args)); },
        _wrap(bound) {
          return {
            async run() { return bound.run(); },
            async first(col) { return bound.first(col); },
            async all() {
              if (/WITH base AS/i.test(sql)) {
                rollupAttempts += 1;
                throw new Error('D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.');
              }
              return bound.all();
            },
          };
        },
        async run() { return stmt.run(); },
        async first(col) { return stmt.first(col); },
        async all() {
          if (/WITH base AS/i.test(sql)) {
            rollupAttempts += 1;
            throw new Error('D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.');
          }
          return stmt.all();
        },
      };
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };
  const worker = createWorkerHandler({ cacheTtlMs: 15000 });
  const res = await callApi(worker, { DB: overloadedDb }, '/api/summary?window=7d');
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Retry-After'), '15');
  for (const query of ['window=7d&_fresh=1', 'window=24h&_live=1']) {
    const again = await callApi(worker, { DB: overloadedDb }, '/api/summary?' + query);
    assert.equal(again.status, 503);
  }
  const body = await res.json();
  assert.match(body.error, /overloaded/i);
  assert.equal(rollupAttempts, 1, 'must fail fast without retrying inside the 10s overload window');
});

test('D1 pressure on version lookup serves a marked snapshot even on fresh loads and recovers without a second scan', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const db = createD1Adapter(sqlite);
  let now = 1796600000000;
  const handler = () => createWorkerHandler({ now: () => now, cacheTtlMs: 15000 });
  const endpoint = '/api/summary?window=7d';
  const initial = await callApi(handler(), { DB: db }, endpoint);
  assert.equal(initial.status, 200);
  const original = await initial.json();
  now += 30000;
  let busy = true, reads = 0;
  const env = { DB: { ...db, prepare(sql) {
    if (/SELECT MAX\(id\) FROM episodes/i.test(sql) && busy) {
      reads++;
      throw new Error('D1_ERROR: D1 DB is overloaded.');
    }
    if (busy && /WITH base AS/i.test(sql)) assert.fail('no scan during pressure');
    return db.prepare(sql);
  } } };
  const worker = handler();
  for (const arg of ['&_fresh=1', '&_live=1']) {
    const fallback = await callApi(worker, env, endpoint + arg);
    assert.equal(fallback.status, 200);
    assert.equal(fallback.headers.get('X-Telemetry-Stale'), '1');
    assert.equal(fallback.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await fallback.json(), original);
  }
  assert.equal(reads, 1);
  now += 16000;
  busy = false;
  const recovered = await callApi(worker, env, endpoint + '&_fresh=1');
  assert.equal(recovered.status, 200);
  assert.equal(recovered.headers.get('X-Telemetry-Stale'), null);
  assert.equal((await recovered.json()).windowEndTs, now);
});

test('serveCachedGet coalesces concurrent cold heavy misses via plain-data single-flight', async () => {
  const now = Date.now();
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  sqlite.prepare('INSERT INTO episodes (ts, received_at, duration_ms, sig, skips, frames) VALUES (?, ?, ?, ?, ?, ?)')
    .run(now - 5000, now, 900, '3333', 2, 60);
  const baseDb = createD1Adapter(sqlite);
  let rollupRuns = 0;
  const slowDb = {
    prepare(sql) {
      const wrap = (stmt) => ({
        bind(...args) { return wrap(stmt.bind(...args)); },
        async run() { return stmt.run(); },
        async first(col) { return stmt.first(col); },
        async all() {
          if (/WITH base AS/i.test(sql)) {
            rollupRuns += 1;
            await new Promise((r) => setTimeout(r, 120));
          }
          return stmt.all();
        },
      });
      return wrap(baseDb.prepare(sql));
    },
    batch: baseDb.batch,
    exec: baseDb.exec,
  };
  const worker = createWorkerHandler({ cacheTtlMs: 15000 });
  const [r1, r2] = await Promise.all([
    callApi(worker, { DB: slowDb }, '/api/summary?window=7d&_live=1'),
    (async () => {
      await new Promise((r) => setTimeout(r, 15));
      return callApi(worker, { DB: slowDb }, '/api/summary?window=7d&_live=1');
    })(),
  ]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(rollupRuns, 1, 'concurrent cold misses on the same key must execute rollupSql only once');
  assert.equal(r2.headers.get('x-telemetry-cache'), 'single-flight');
  const [j1, j2] = await Promise.all([r1.json(), r2.json()]);
  assert.equal(j1.kpis.totalEpisodes, 1);
  assert.equal(j2.kpis.totalEpisodes, 1);
});

test('Shared additive schema: paid-plan /api/usage, nullable GPU timerSupported, skipBreakdown.unknown, compact extraction, zero-skip slowness surfacing, and Orbiflow titles', async () => {
  const now = 1797268000000;
  const { worker, env, sqlite } = makeTestEnv(now);

  // 0. Guard COMPACT_EPISODE_SELECT against Cloudflare D1's hard 100-column result-set limit
  const compactCols = sqlite.prepare(`SELECT ${COMPACT_EPISODE_SELECT} FROM episodes LIMIT 1`).columns();
  assert.ok(compactCols.length <= 100, `COMPACT_EPISODE_SELECT has ${compactCols.length} columns (D1 limit is 100)`);

  // 1. Paid-plan /api/usage exposes plan='paid', monthly limits, and backward-compatible daily pace limits
  const usageRes = await callApi(worker, env, '/api/usage');
  assert.equal(usageRes.status, 200);
  const usage = await usageRes.json();
  assert.equal(usage.plan, 'paid');
  assert.equal(usage.limits.rowsReadDaily, 833_333_333);
  assert.equal(usage.limits.rowsWrittenDaily, 1_666_667);
  assert.equal(usage.limits.workerReqsDaily, 333_333);
  assert.equal(usage.limits.storageBytes, 10 * 1024 * 1024 * 1024);
  assert.equal(usage.limits.rowsReadMonthly, 25_000_000_000);
  assert.equal(usage.limitsMonthly.rowsRead, 25_000_000_000);
  assert.equal(usage.limitsMonthly.rowsWritten, 50_000_000);
  assert.equal(usage.limitsMonthly.workerReqs, 10_000_000);

  // 2. Ingest:
  //   epA: 0 skips, slow/stalled episode on Pixel 10 (timerSupported=false -> nullable GPU ms, min1sFps < 45, maxStallMs >= 250, onsetSkips > 0, webkitBegunLate > 0, gpuQueueMsMax >= 30, slowFrames >= 15)
  //   epB: skipped episode with skipBreakdown.unknown > 0 and timerSupported=true
  //   epC: truly clean 0-skip smooth episode (must NOT match onlyIssues or recentSlowEpisodes)
  const ingestRes = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 30_000,
          durationMs: 4000,
          sessionId: 'ses_slow_a',
          deviceId: 'dev_pixel10_slow',
          deviceName: 'Pixel 10 Pro XL',
          host: 'github-pages',
          app: 'orbiflow',
          buildId: 'aaa9999',
          sig: 'o',
          kind: 'E',
          print: 'clocks',
          chart: 'proj',
          frames: 180,
          skips: 0,
          fps: 42.5,
          hz: 120,
          drawHz: 60,
          pacerDiv: 2,
          slowFrames: 22,
          intervalP95Ms: 26.4,
          intervalWorstMs: 58.2,
          frameWorkMaxMs: 44.5,
          primaryAction: 'drag',
          actions: ['drag'],
          skipRule: 2,
          skipRuns: 0,
          lostPictures: 0,
          fpsMotion: 41.8,
          stood: { hz: 120, by: [0, 10, 150, 18, 2], ms: 3980 },
          diagnostics: {
            min1sFps: 31.4,
            verySlowFrames: 5,
            stallCount: 2,
            maxStallMs: 312.5,
            onsetSkips: 3,
            onsetWorstMs: 49.25,
            webkitBegunLate: 4, hitches: 4,
            longTasks: 2,
            maxLongTaskMs: 88.5,
            firstInteractionMs: 74.2,
            firstDraw: { inputToHandoffMs: 12.4, inputToShownMs: 29.8 },
            gpuMetrics: {
              source: 'chain-gl',
              timerSupported: false,
              gpuTimerSamples: 0,
              gpuMsP50: null,
              gpuMsP95: null,
              gpuMsMax: null,
              gpuQueueMsMax: 35.6,
              gpuInFlightMax: 3,
              fboPassesMax: 4,
              drawCallsMax: 6,
              renderW: 843,
              renderH: 843,
            },
          },
        },
        {
          ts: now - 20_000,
          durationMs: 3000,
          sessionId: 'ses_slow_b',
          deviceId: 'dev_mac_timer',
          deviceName: 'Mac M5',
          host: 'github-pages',
          app: 'orbiflow',
          buildId: 'aaa9999',
          sig: '3333',
          kind: 'H',
          print: 'jets',
          chart: 'disc',
          frames: 180,
          skips: 4,
          fps: 58.0,
          hz: 60,
          primaryAction: 'drag',
          actions: ['drag'],
          diagnostics: {
            skipBreakdown: { cpuJs: 1, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 1, inputCadence: 0, displayExternal: 0, unknown: 2 },
            gpuMetrics: {
              source: 'fluid-gl',
              timerSupported: true,
              gpuTimerSamples: 60,
              gpuMsP50: 4.5,
              gpuMsP95: 9.2,
              gpuMsMax: 12.8,
              gpuQueueMsMax: 8.1,
              gpuInFlightMax: 1,
              fboPassesMax: 24,
              drawCallsMax: 30,
              renderW: 1200,
              renderH: 1200,
            },
          },
        },
        {
          ts: now - 10_000,
          durationMs: 2000,
          sessionId: 'ses_clean_c',
          deviceId: 'dev_clean',
          deviceName: 'iPad M4',
          host: 'github-pages',
          app: 'orbiflow',
          buildId: 'aaa9999',
          sig: '23∞',
          kind: 'H',
          print: 'pebbles',
          chart: 'disc',
          frames: 120,
          skips: 0,
          fps: 60,
          hz: 120,
          drawHz: 60,
          pacerDiv: 2,
          slowFrames: 0,
          intervalWorstMs: 18.2,
          frameWorkMaxMs: 6.4,
          primaryAction: 'drag',
          actions: ['drag'],
          diagnostics: {
            min1sFps: 59.8,
            verySlowFrames: 0,
            stallCount: 0,
            maxStallMs: 0,
            onsetSkips: 0,
            webkitBegunLate: 0,
          },
        },
      ],
    }),
  });
  assert.equal(ingestRes.status, 200);
  const { ids } = await ingestRes.json();
  const [idSlow, idSkip, idClean] = ids;

  // 3. Verify nullable GPU timerSupported & additive metrics on BOTH full detail and compact list
  const detSlow = await (await callApi(worker, env, `/api/episodes/${idSlow}`)).json();
  assert.equal(detSlow.gpuMetrics.timerSupported, false);
  assert.equal(detSlow.gpuMetrics.gpuTimerSamples, 0);
  assert.strictEqual(detSlow.gpuMetrics.gpuMsP50, null);
  assert.strictEqual(detSlow.gpuMetrics.gpuMsP95, null);
  assert.strictEqual(detSlow.gpuMetrics.gpuMsMax, null);
  assert.equal(detSlow.gpuMetrics.gpuQueueMsMax, 35.6);
  assert.equal(detSlow.gpuMetrics.gpuInFlightMax, 3);
  assert.equal(detSlow.fpsMotion, 41.8);
  assert.equal(detSlow.min1sFps, 31.4);
  assert.equal(detSlow.lostPictures, 0);
  assert.equal(detSlow.skipRuns, 0);
  assert.deepEqual(detSlow.stood, { hz: 120, by: [0, 10, 150, 18, 2], ms: 3980 });
  assert.equal(detSlow.verySlowFrames, 5);
  assert.equal(detSlow.stallCount, 2);
  assert.equal(detSlow.maxStallMs, 312.5);
  assert.equal(detSlow.onsetSkips, 3);
  assert.equal(detSlow.onsetWorstMs, 49.25);
  assert.equal(detSlow.webkitBegunLate, 4);
  assert.equal(detSlow.hitches, 4);
  assert.equal(detSlow.longTasks, 2);
  assert.equal(detSlow.maxLongTaskMs, 88.5);
  assert.equal(detSlow.firstInteractionMs, 74.2);
  assert.equal(detSlow.inputToHandoffMs, 12.4);
  assert.equal(detSlow.inputToShownMs, 29.8);

  const compactRes = await (await callApi(worker, env, '/api/episodes?compact=1&app=orbiflow')).json();
  const cSlow = compactRes.episodes.find((e) => e.id === idSlow);
  assert.ok(cSlow, 'slow episode returned in compact mode');
  assert.equal(cSlow.gpuMetrics.timerSupported, false);
  assert.strictEqual(cSlow.gpuMetrics.gpuMsP50, null);
  assert.strictEqual(cSlow.gpuMetrics.gpuMsP95, null);
  assert.strictEqual(cSlow.gpuMetrics.gpuMsMax, null);
  assert.equal(cSlow.fpsMotion, 41.8);
  assert.equal(cSlow.min1sFps, 31.4);
  assert.equal(cSlow.verySlowFrames, 5);
  assert.equal(cSlow.stallCount, 2);
  assert.equal(cSlow.maxStallMs, 312.5);
  assert.equal(cSlow.onsetSkips, 3);
  assert.equal(cSlow.onsetWorstMs, 49.25);
  assert.equal(cSlow.webkitBegunLate, 4);
  assert.equal(cSlow.hitches, 4);
  assert.equal(cSlow.longTasks, 2);
  assert.equal(cSlow.maxLongTaskMs, 88.5);
  assert.equal(cSlow.firstInteractionMs, 74.2);
  assert.equal(cSlow.inputToHandoffMs, 12.4);
  assert.equal(cSlow.inputToShownMs, 29.8);
  assert.deepEqual(cSlow.stood, { hz: 120, by: [0, 10, 150, 18, 2], ms: 3980 });

  const cSkip = compactRes.episodes.find((e) => e.id === idSkip);
  assert.equal(cSkip.skipBreakdown.unknown, 2);
  assert.equal(cSkip.gpuMetrics.timerSupported, true);
  assert.equal(cSkip.gpuMetrics.gpuMsP50, 4.5);

  const mdSlow = await (await callApi(worker, env, `/api/episodes/${idSlow}?format=md`)).text();
  assert.match(mdSlow, /gpuMs=n\/a \(timer unsupported\)/);
  assert.match(mdSlow, /min1sFps=31\.4/);
  assert.match(mdSlow, /stalls=2 \(max 312\.5 ms\)/);
  assert.match(mdSlow, /onsetSkips=3/);
  assert.match(mdSlow, /webkitBegunLate=4/);

  // 4. onlyIssues=1 surfaces epSlow (0 skips!) and epSkip, and excludes epClean
  const issues = await (await callApi(worker, env, '/api/episodes?onlyIssues=1&app=orbiflow')).json();
  assert.deepEqual(issues.episodes.map((e) => e.id).sort((a, b) => a - b), [idSlow, idSkip]);

  // 5. Real SQL (querySummaryFromDb) vs JS (buildSummary) parity includes skipBreakdown.unknown and slowEpisodes
  const sqlSum = await (await callApi(worker, env, '/api/summary?window=7d&app=orbiflow')).json();
  const winStart = now - 7 * 86400_000;
  const epRows = sqlite.prepare("SELECT * FROM episodes WHERE ts >= ? AND LOWER(TRIM(COALESCE(app, ''))) = 'orbiflow'").all(winStart);
  const devRows = sqlite.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all();
  const refSum = buildSummary({
    window: '7d',
    windowStartTs: winStart,
    windowEndTs: now,
    episodeRows: epRows,
    deviceRows: devRows,
  });
  assert.deepEqual(sqlSum.kpis, refSum.kpis);
  assert.deepEqual(sqlSum.skipBreakdown, refSum.skipBreakdown);
  assert.deepEqual(sqlSum.byCombo, refSum.byCombo);
  assert.deepEqual(sqlSum.byBuildId, refSum.byBuildId);
  assert.deepEqual(sqlSum.timeline, refSum.timeline);
  assert.equal(sqlSum.skipBreakdown.unknown, 2);
  assert.equal(sqlSum.kpis.slowEpisodes, 1);

  // 6. /agent.json and /agent.md surface zero-skip slow episodes & use Orbiflow titles by default (and Fenchel–Nielsen only for app=cut/simple)
  const agentJson = await (await callApi(worker, env, '/agent.json?app=orbiflow')).json();
  assert.equal(agentJson.service.name, 'Orbiflow Operations & Skip Telemetry');
  const defaultAgentJson = await (await callApi(worker, env, '/agent.json')).json();
  assert.equal(defaultAgentJson.service.name, 'Orbiflow Operations & Skip Telemetry');
  const cutAgentJson = await (await callApi(worker, env, '/agent.json?app=cut')).json();
  assert.equal(cutAgentJson.service.name, 'Fenchel-Nielsen Operations & Skip Telemetry');
  assert.equal(agentJson.kpis.slowEpisodes, 1);
  assert.equal(agentJson.skipBreakdown.unknown, 2);
  assert.ok(agentJson.recentIssueEpisodes.some((e) => e.id === idSlow));
  assert.ok(!agentJson.recentIssueEpisodes.some((e) => e.id === idClean));
  assert.deepEqual(agentJson.recentSlowEpisodes.map((e) => e.id), [idSlow]);
  assert.equal(agentJson.recentSlowEpisodes[0].metrics.min1sFps, 31.4);
  assert.equal(agentJson.recentSlowEpisodes[0].metrics.maxStallMs, 312.5);
  assert.equal(agentJson.hotspots[0].sig, '3333');
  assert.equal(agentJson.hotspots[1].sig, 'o', 'zero-skip slow combo ranked ahead of clean smooth combo');
  assert.equal(agentJson.hotspots[1].slowEpisodes, 1);

  const agentMd = await (await callApi(worker, env, '/agent.md?app=orbiflow')).text();
  assert.match(agentMd, /^# Orbiflow Agent Performance Report/);
  assert.match(await (await callApi(worker, env, '/agent.md')).text(), /^# Orbiflow Agent Performance Report/);
  assert.match(await (await callApi(worker, env, '/agent.md?app=cut')).text(), /^# Fenchel–Nielsen Agent Performance Report/);
  assert.match(agentMd, /1 slow\/stalled/);
  assert.match(agentMd, /unknown=2/);
  assert.match(agentMd, /## Recent Slow \/ Stalled Episodes \(0 skips\)/);
  assert.match(agentMd, new RegExp(`\\*\\*#${idSlow}\\*\\*.*min1s=31\\.4fps.*maxStall=312\\.5ms.*onsetSkips=3.*webkitLate=4`));

  const expMd = await (await callApi(worker, env, '/api/export?format=md&app=orbiflow')).text();
  assert.match(expMd, /^# Orbiflow Telemetry Perf Brief/);
  assert.match(await (await callApi(worker, env, '/api/export?format=md')).text(), /^# Orbiflow Telemetry Perf Brief/);
  assert.match(await (await callApi(worker, env, '/api/export?format=md&app=cut')).text(), /^# Fenchel–Nielsen Telemetry Perf Brief/);
  assert.match(await (await callApi(worker, env, '/api/export?format=md&app=simple')).text(), /^# Fenchel–Nielsen Telemetry Perf Brief/);
});

test('handover split accepts zero and only measured callback lags within the handover', async () => {
  const now = 1797000000000, { worker, env } = makeTestEnv(now);
  const skipEvents = [0, 2.346, 8, undefined, null, -1, 9, '2', false, 0].map((rafLagMs, i) => ({
    tRelMs: 100 + i * 100, primaryCause: 'handover', n: 1, lost: 1, handedMs: i === 9 ? 0 : 8, rafLagMs,
  }));
  const ep = { ts: now - 1000, host: 'github-pages', app: 'orbiflow', buildId: '06002d6', sig: '*642', kind: 'H',
    print: 'jets', chart: 'disc', primaryAction: 'wheel', deviceId: 'test', frames: 439, durationMs: 7564,
    by: 'handover', skips: skipEvents.length, causes: { handover: skipEvents.length }, skipEvents };
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes: [ep] }) })).json();
  const saved = await (await callApi(worker, env, '/api/episodes/' + ids[0])).json();
  assert.deepEqual(saved.skipEvents.map(e => e.rafLagMs), [0, 2.35, 8, ...Array(7).fill(undefined)]);
});

test('clock samples retain only measured timing, with no invented callback or load for older skips', async () => {
  const now = 1797000000000, { worker, env } = makeTestEnv(now);
  const base = { drawGapMs: 33.336, beatMs: 16.666, every: 2 };
  const timings = [
    { ...base, tRelMs: 105, callback: 'paced', betweenMs: 8.335, prevWorkMs: 2, startLagMs: 0, extra: 'discard' },
    { ...base, callback: 'still', betweenMs: 16.7 },
    { ...base, callback: 'undrawn', betweenMs: 8.3 },
    { ...base, callback: 'none' }, undefined, { ...base, callback: 'paced', betweenMs: 45, startLagMs: false },
    { ...base, callback: 'none', betweenMs: 9 }, { ...base, every: false }, { ...base, callback: '<bad>' },
  ];
  const skipEvents = timings.map((clockTiming, i) => ({ tRelMs: 100 + i * 100, primaryCause: 'clock', n: 1, lost: 1,
    clockMs: i === 1 ? 16.64 : 33.34, clockTiming }));
  const ep = { ts: now - 1000, host: 'github-pages', app: 'orbiflow', buildId: '06002d6', sig: '*642', kind: 'H',
    print: 'jets', chart: 'disc', primaryAction: 'drag', deviceId: 'test', frames: 439, durationMs: 7564,
    by: 'clock', skips: timings.length, causes: { clock: timings.length }, skipBreakdown: { unknown: timings.length }, skipEvents };
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes: [ep] }) })).json();
  const url = '/api/episodes/' + ids[0];
  const saved = await (await callApi(worker, env, url)).json();
  const samples = saved.skipEvents.map(e => e.clockTiming);
  assert.deepEqual(samples[0], { tRelMs: 105, drawGapMs: 33.34, beatMs: 16.67, every: 2,
    callback: 'paced', betweenMs: 8.34, prevWorkMs: 2, startLagMs: 0 });
  assert.deepEqual(samples.slice(1).map(t => t?.callback), ['still', 'undrawn', 'none', undefined, undefined, undefined, undefined, undefined]);
  assert.equal(samples[4], undefined);
  assert.equal(samples[5].startLagMs, undefined);
  assert.equal(samples[7], undefined);
  assert.equal(saved.skipBreakdown.unknown, timings.length);
  const md = await (await callApi(worker, env, url + '?format=md')).text();
  assert.match(md, /A gap alone cannot identify device load/);
  assert.match(md, /paced at \+8.34 ms \| 2 \| 0 \|/);
  assert.match(md, /none observed/);
  assert.match(md, /unrecorded/);
  assert.doesNotMatch(md, /<bad>/);
});

test('skipBreakdown conserves each episode before grouping and leaves ambiguous skips unknown', async () => {
  const { now, worker, env, sqlite } = makeTestEnv();
  const zero = { cpuJs: 0, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 0, inputCadence: 0, displayExternal: 0 };
  const cases = [
    [4, { cpuJs: 1, gpuBackpressure: 2, inputCadence: 1 }, { cpuJs: 1, gpuBackpressure: 2, inputCadence: 1 }],
    [4, { cpuJs: 1, unknown: 1 }, { cpuJs: 1, unknown: 3 }],
    [2, { gpuBackpressure: 2, unknown: 2 }, { unknown: 2 }],
    [3, { inputCadence: 2, cpuJs: 2 }, { unknown: 3 }],
    [1, undefined, { unknown: 1 }],
    [0, { inputCadence: 1 }, {}],
    [3, { shaderCompile: 1, fboAlloc: -1, cpuJs: true, gpuBackpressure: 0.4 }, { shaderCompile: 1, unknown: 2 }],
  ];
  const episodes = cases.map(([skips, skipBreakdown], i) => ({
    ts: now - 1000 * (i + 1), app: 'orbiflow', buildId: 'aabbccd', deviceId: 'fixture',
    sig: '3333', print: 'jets', chart: 'disc', frames: 60, skips, primaryAction: 'drag',
    anomalies: [{ kind: 'drag-cadence-jerk' }], diagnostics: { skipBreakdown },
  }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  assert.equal(ids.length, cases.length);
  const raw = sqlite.prepare('SELECT * FROM episodes ORDER BY id').all();
  const get = async path => (await callApi(worker, env, path)).json();
  const compact = (await get('/api/episodes?compact=1')).episodes;
  for (const [i, id] of ids.entries()) {
    const expected = { ...zero, ...cases[i][2] };
    const detail = await get('/api/episodes/' + id);
    assert.deepEqual(JSON.parse(raw[i].diagnostics_json).skipBreakdown, expected);
    assert.deepEqual(detail.skipBreakdown, expected);
    assert.deepEqual(detail.diagnostics.skipBreakdown, expected);
    assert.deepEqual(compact.find(e => e.id === id)?.skipBreakdown, expected);
  }
  const totals = { ...zero, cpuJs: 2, shaderCompile: 1, gpuBackpressure: 2, inputCadence: 1, unknown: 11 };
  const reference = buildSummary({ window: '7d', windowStartTs: now - 7 * 86400000,
    windowEndTs: now, episodeRows: raw, deviceRows: [] });
  const summary = await get('/api/summary?window=7d');
  assert.deepEqual(reference.skipBreakdown, totals);
  assert.deepEqual(summary.skipBreakdown, totals);
  assert.deepEqual(summary.byBuildId[0].skipBreakdown, totals);
  assert.deepEqual(summary.byCombo[0].skipBreakdown, totals);
  assert.equal(Object.values(totals).reduce((a, b) => a + b), summary.kpis.totalSkips);
});

test('primary causes and causeCounts each conserve skips on ingest, older rows, compact output and reports', async () => {
  const cases = [
    [5, { gpu: 2, clock: 1, unknown: 1 }, { clock: 2 }, { gpu: 2, clock: 1, unknown: 2 }, { clock: 2, unknown: 3 }],
    [3, { screen: 1, gpu: 3 }, { work: 4 }, { unknown: 3 }, { unknown: 3 }],
    [2, { screen: 1 }, { unknown: 1 }, { screen: 1, unknown: 1 }, { unknown: 2 }],
    [1, { unknown: 1 }, { gpu: 1 }, { unknown: 1 }, { gpu: 1 }],
    [0, { gpu: 5 }, { gpu: 5 }, {}, {}],
    [4, {}, {}, { unknown: 4 }, { unknown: 4 }],
  ];
  for (const legacy of [false, true]) {
    const { now, worker, env, sqlite } = makeTestEnv();
    const episodes = cases.map(([skips, causes, causeCounts], i) => ({
      ts: now - 1000 * (i + 1), app: 'orbiflow', deviceId: 'test', sig: '3333', print: 'jets',
      chart: 'disc', primaryAction: 'drag', frames: 60, skips, causes, causeCounts,
    }));
    const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
    assert.equal(ids.length, cases.length);
    if (legacy) {
      const write = sqlite.prepare('UPDATE episodes SET causes_json = ?, diagnostics_json = ? WHERE id = ?');
      episodes.forEach((e, i) => write.run(i === 5 ? '{bad' : JSON.stringify(e.causes),
        JSON.stringify({ causeCounts: e.causeCounts }), ids[i]));
    }
    const raw = sqlite.prepare('SELECT * FROM episodes ORDER BY id').all();
    const get = async path => (await callApi(worker, env, path)).json();
    const compact = (await get('/api/episodes?compact=1')).episodes;
    for (const [i, id] of ids.entries()) {
      const [, , , causes, counts] = cases[i];
      if (!legacy) {
        assert.deepEqual(JSON.parse(raw[i].causes_json), causes);
        assert.deepEqual(JSON.parse(raw[i].diagnostics_json).causeCounts, counts);
      }
      const detail = await get('/api/episodes/' + id);
      for (const ep of [detail, compact.find(e => e.id === id)]) {
        assert.deepEqual(ep.causes, causes);
        assert.deepEqual(ep.causeCounts, counts);
      }
      assert.deepEqual(detail.diagnostics.causeCounts, counts);
    }
    const expected = { gpu: 2, clock: 1, screen: 1, unknown: 11 };
    const reference = buildSummary({ window: '7d', windowStartTs: now - 7 * 86400000,
      windowEndTs: now, episodeRows: raw, deviceRows: [] });
    const summary = await get('/api/summary?window=7d');
    assert.deepEqual(reference.byCombo[0].causes, expected);
    assert.deepEqual(summary.byCombo[0].causes, expected);
    assert.equal(summary.skipBreakdown.displayExternal, 1);
    assert.deepEqual((await get('/reports')).byView[0].causes, expected);
  }
});

test('GPU attribution needs two complete counts and no presentation evidence on every read', async () => {
  const now = 1797316314543;
  const { worker, env } = makeTestEnv(now);
  // M5 Chrome 18881. A steady submission grid can coexist with a large
  // GPU count. Neither is evidence that the viewer saw all 51 skips.
  const base = { host: 'github-pages', app: 'orbiflow', buildId: 'e887fc9', sig: '*248', kind: 'H',
    print: 'jets', chart: 'uhp', primaryAction: 'play', deviceId: 'test', frames: 303, durationMs: 5049,
    by: 'handover', skips: 51, causes: { gpu: 51 }, skipBreakdown: { gpuBackpressure: 51 },
    stood: { hz: 120, by: [0, 0, 303, 0, 0], ms: 5050 },
    diagnostics: { loadContext: { v: 1, cpuStatus: 'observed', cpuPeak: 'nominal' } } };
  const variants = [
    {}, { stood: undefined, diagnostics: { loadContext: { v: 1, cpuStatus: 'observed', cpuPeak: 'serious' } } },
    { sig: '248', frames: 246, primaryAction: 'wheel', skips: 18, causes: { gpu: 17, handover: 1 },
      skipEvents: [
        { gpuMs: null, gpuMsSource: 'frame', gpuQueueMs: 40.761, fboAlloc: true },
        { gpuMs: 29.421, gpuMsSource: 'event', gpuQueueMs: 31, fboAlloc: false, resChanged: true },
        { gpuMs: 0, gpuMsSource: 'frame' }, { gpuMs: '3.41', gpuMsSource: 'snapshot' },
        { gpuMs: 4, gpuMsSource: 'unknown', gpuQueueMs: -1, fboAlloc: 'false' },
        { gpuMs: ' ', gpuQueueMs: false }, { gpuMs: [], gpuQueueMs: {} },
      ],
      skipBreakdown: { gpuBackpressure: 17, cpuJs: 1 }, stood: { hz: 120, by: [1, 0, 244, 0, 1], ms: 4100 } },
    { causes: { gpu: 50, 'shown-held': 1 }, skipBreakdown: { gpuBackpressure: 50, cpuJs: 1 } },
    { by: 'shown' }, { by: '' }, { causes: { gpu: 50, clock: 1 } }, { causes: undefined },
    { skipBreakdown: { gpuBackpressure: 50, unknown: 1 } }, { skipBreakdown: { gpuBackpressure: 51, cpuJs: 1 } },
    { causes: { gpu: 50, clock: 1 }, skipBreakdown: { gpuBackpressure: 50 } },
    { causes: { gpu: 50 }, skipBreakdown: { gpuBackpressure: 50, cpuJs: 1 } },
    { shownLatencyMs: 8 }, { maxShownLateMs: 7 }, { inputToShownMs: 10 },
    { diagnostics: { inputToShownMs: null, firstDraw: { inputToShownMs: 0 } } },
    { diagnostics: { inputToShownMs: 12, firstDraw: { inputToShownMs: null } } },
    { stood: { ...base.stood, presentation: { pairs: 300, ms: 5025, held: 1, lost: 0 } } },
    { skips: 0, causes: { gpu: 0 }, skipBreakdown: { gpuBackpressure: 0 } },
  ];
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST',
    body: JSON.stringify({ episodes: variants.map((v, i) => ({ ...base, ...v, ts: now - 1000 * (i + 1) })) }) })).json();
  assert.equal(ids.length, variants.length);
  const get = async path => (await callApi(worker, env, path)).json();
  const checkTimings = ep => assert.deepEqual(ep.skipEvents.map(e => [e.gpuMs, e.gpuMsSource, e.gpuQueueMs]), [
    [undefined, undefined, 40.76], [29.42, 'event', 31], [0, 'frame', undefined], [3.41, 'snapshot', undefined],
    [4, undefined, undefined], [undefined, undefined, undefined], [undefined, undefined, undefined],
  ]);
  const detail = await get('/api/episodes/' + ids[2]);
  checkTimings(detail);
  assert.deepEqual(detail.skipEvents.slice(0, 5).map(e => e.fboAlloc), [true, false, undefined, undefined, undefined]);
  assert.equal(detail.skipEvents[1].resChanged, true);
  for (const path of ['/api/episodes', '/api/episodes?compact=1']) {
    const rows = (await get(path)).episodes;
    assert.deepEqual(rows.filter(r => r.gpuAttributedOnly).map(r => r.id), ids.slice(0, 2), path);
    if (path.includes('compact')) assert.equal(rows[2].skipEvents?.length || 0, 0);
    else checkTimings(rows[2]);
    assert.deepEqual(rows.filter(r => r.gpuEstimatedSkips).map(r => r.gpuEstimatedSkips), [51, 51, 17], path);
    assert.equal(rows[2].skips, 18);
    assert.equal(rows[0].skips, 51);
    assert.equal(rows[1].loadContext.cpuPeak, 'serious');
  }
  const brief = await get('/agent.json?app=orbiflow');
  assert.equal(brief.recentSkippedEpisodes.find(r => r.id === ids[2]).gpuEstimatedSkips, 17);
  checkTimings(brief.recentSkippedEpisodes.find(r => r.id === ids[2]));
  assert.match(await (await callApi(worker, env, '/api/episodes/' + ids[2] + '?format=md')).text(),
    /17 of 18 attributed to GPU work/);
  assert.deepEqual(brief.recentSkippedEpisodes.filter(r => r.gpuAttributedOnly).map(r => r.id), ids.slice(0, 2));
  for (const path of ['/api/episodes/' + ids[0] + '?format=md', '/agent.md?app=orbiflow', '/api/export?format=md&app=orbiflow']) {
    const md = await (await callApi(worker, env, path)).text();
    assert.match(md, /GPU estimate, visible skips unconfirmed/, path);
    assert.match(md, /51 skips/, path);
    if (path.startsWith('/agent')) {
      assert.equal(md.match(/GPU estimate/g).length, 2);
      assert.match(md, /17 of 18 attributed to GPU work/);
      assert.match(md, /GPU estimate.*high CPU pressure/);
    }
  }
});

test('Pixel presentation evidence retains each half skip, bounded times and coverage on every read', async () => {
  const now = 1797268500000;
  const { worker, env } = makeTestEnv(now);
  const base = {
    host: 'github-pages', app: 'orbiflow', buildId: 'bbb1111', sig: '442', kind: 'E', print: 'scrolls', chart: 'plane',
    deviceId: 'dev_play', deviceName: 'Pixel 10 Pro XL', frames: 224, fps: 59.7, hz: 60, by: 'shown',
    primaryAction: 'play', actions: ['play'], skips: 0, skipRuns: 1, lostPictures: 0.5,
  };
  const samples = Array.from({ length: 14 }, (_, i) => ({ tRelMs: 50 + i * 250, kind: 'held', dtMs: 25, dueMs: 16.67 }));
  const presentation = { latency: { samples: 64, medianMs: 46.5 }, pairs: 218, ms: 3632, held: 14, lost: 1, gaps: 1, missing: 2, pending: 3, maxHeldMs: 25, samples,
    spacing: { intervals: 13, within1s: 12, maxMs: 1100 } };
  const grid = { hz: 120, by: [3, 10, 198, 11, 1], ms: 3692 };
  const ing = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes: [
    { ...base, ts: now - 4000, skips: 8, lostPictures: 7.5, skipRuns: 11, stood: grid },
    { ...base, ts: now - 3000, skips: 8, stood: { ...grid, presentation } },
    { ...base, ts: now - 2000, stood: { ...grid, presentation: { ...presentation, held: 1, lost: 0, latency: { samples: 65, medianMs: 80 },
      samples: [null, { kind: 'no' }, { ...samples[0], extra: 'omit' }, samples[1]] } } },
    { ...base, ts: now - 1000, fpsMotion: null, stood: { hz: 120, by: [0, 0, 0, 0, 0], ms: 0,
      presentation: { pairs: 0, held: 10, lost: 10, missing: 3, gaps: 1, samples } } },
  ] }) });
  assert.equal(ing.status, 200);
  const { ids } = await ing.json();
  const read = async url => (await callApi(worker, env, url)).json();
  const compact = (await read('/api/episodes?compact=1')).episodes;
  const expected = { ...presentation, samples: samples.slice(0, 12) };
  assert.deepEqual((await read('/api/episodes/' + ids[1])).stood.presentation, expected);
  assert.deepEqual(compact.find(e => e.id === ids[1]).stood.presentation, expected);
  assert.deepEqual(compact.find(e => e.id === ids[2]).stood.presentation.samples, [samples[0]]);
  assert.equal(compact.find(e => e.id === ids[2]).stood.presentation.latency, undefined);
  assert.equal(compact.find(e => e.id === ids[2]).stood.presentation.spacing, undefined);
  const empty = compact.find(e => e.id === ids[3]);
  assert.equal(empty.fpsMotion, undefined);
  assert.deepEqual([empty.stood.presentation.held, empty.stood.presentation.lost], [0, 0]);
  assert.deepEqual((await read('/api/episodes?onlyIssues=1')).episodes.map(e => e.id), [ids[2], ids[1], ids[0]]);
  const brief = await read('/agent.json?app=orbiflow');
  assert.deepEqual(brief.recentSlowEpisodes.map(e => e.id), [ids[2]]);
  const md = async id => (await callApi(worker, env, '/api/episodes/' + id + '?format=md')).text();
  assert.match(await md(ids[0]), /3\/10\/198\/11\/1, 7.5 pictures lost in 11 runs/);
  assert.match(await md(ids[1]), /\+2800 ms held 25\/16.67 ms/);
  assert.match(await md(ids[1]), /12\/13 intervals between events within 1 s during continuous timing, longest 1100 ms/);
  const agentMd = await (await callApi(worker, env, '/agent.md?app=orbiflow')).text();
  assert.match(agentMd, /1 held, 0 lost in 218 timed browser pairs/);
  assert.match(agentMd, /3\/10\/198\/11\/1, 7.5 pictures lost in 11 runs/);
});

test('Zero-skip slowness triggers each independently match onlyIssues, recentSlowEpisodes, and SQL/JS summary parity', async () => {
  const now = 1797268500000;
  const { worker, env, sqlite } = makeTestEnv(now);
  const base = {
    host: 'github-pages', app: 'orbiflow', buildId: 'bbb1111', sig: '3333', kind: 'H', print: 'chain', chart: 'disc',
    deviceId: 'dev_sweep', deviceName: 'Pixel 10 Pro XL', frames: 120, skips: 0, fps: 60, hz: 60, primaryAction: 'drag', actions: ['drag'],
  };
  const cases = [
    ['min1sFps<45', { diagnostics: { min1sFps: 44.9 } }],
    ['intervalWorstMs>=45', { intervalWorstMs: 45 }],
    ['frameWorkMaxMs>=40', { frameWorkMaxMs: 40 }],
    ['maxStallMs>=250', { diagnostics: { maxStallMs: 250 } }],
    ['webkitBegunLate>0', { diagnostics: { webkitBegunLate: 1 } }],
    ['onsetSkips>0', { diagnostics: { onsetSkips: 1 } }],
    ['gpuQueueMsMax>=30', { diagnostics: { gpuMetrics: { timerSupported: false, gpuMsP50: null, gpuMsP95: null, gpuMsMax: null, gpuQueueMsMax: 30 } } }],
    ['slowFrames>=15', { slowFrames: 15 }],
    ['held even if no new skip', { stood: { by: [0, 0, 119, 1, 0], ms: 2000, hz: 120, presentation: { pairs: 120, held: 1, ms: 2000 } } }],
    ['shown together', { stood: { by: [1, 0, 119, 0, 0], ms: 1983, hz: 120, presentation: { pairs: 120, lost: 1, ms: 1983 } } }],
  ];
  const episodes = [
    ...cases.map(([, patch], i) => ({ ...base, ts: now - (cases.length + 2 - i) * 1000, sig: `case_${i}`, ...patch })),
    // Control clean episode right below every threshold
    {
      ...base, ts: now - 1000, sig: 'clean_ctrl', slowFrames: 14, intervalWorstMs: 44.9, frameWorkMaxMs: 39.9,
      diagnostics: { min1sFps: 45, maxStallMs: 249.9, webkitBegunLate: 0, onsetSkips: 0, gpuMetrics: { timerSupported: false, gpuMsP50: null, gpuMsP95: null, gpuMsMax: null, gpuQueueMsMax: 29.9 } },
    },
  ];
  const ing = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) });
  assert.equal(ing.status, 200);
  const { ids } = await ing.json();
  const expectedSlowIds = ids.slice(0, cases.length);
  const cleanId = ids[cases.length];

  const onlyIssues = await (await callApi(worker, env, '/api/episodes?onlyIssues=1&app=orbiflow')).json();
  assert.deepEqual(onlyIssues.episodes.map((e) => e.id).sort((a, b) => a - b), expectedSlowIds);
  assert.ok(!onlyIssues.episodes.some((e) => e.id === cleanId), 'control below every threshold must not match onlyIssues');

  const sqlSum = await (await callApi(worker, env, '/api/summary?window=7d&app=orbiflow')).json();
  const winStart = now - 7 * 86400_000;
  const epRows = sqlite.prepare("SELECT * FROM episodes WHERE ts >= ? AND LOWER(TRIM(COALESCE(app, ''))) = 'orbiflow'").all(winStart);
  const devRows = sqlite.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all();
  const refSum = buildSummary({
    window: '7d',
    windowStartTs: winStart,
    windowEndTs: now,
    episodeRows: epRows,
    deviceRows: devRows,
  });
  assert.equal(sqlSum.kpis.slowEpisodes, cases.length);
  assert.deepEqual(sqlSum.kpis, refSum.kpis);
  assert.deepEqual(sqlSum.byCombo, refSum.byCombo);
  assert.deepEqual(sqlSum.devices, refSum.devices);
  assert.deepEqual(sqlSum.timeline, refSum.timeline);

  // Also test ?device= path (exercises noDeviceSql slowEpisodes)
  const devSum = await (await callApi(worker, env, '/api/summary?window=7d&app=orbiflow&device=dev_sweep')).json();
  assert.equal(devSum.devices[0].slowEpisodes, cases.length);

  const agent = await (await callApi(worker, env, '/agent.json?app=orbiflow&recent=20')).json();
  assert.deepEqual(agent.recentSlowEpisodes.map((e) => e.id).sort((a, b) => a - b), expectedSlowIds);
});

test('Late WebKit starts survive summary filters without changing the skip count', async () => {
  const { worker, env, sqlite, now } = makeTestEnv();
  const base = { deviceId: 'safari-clock', app: 'orbiflow', sig: '*532', print: 'chain', chart: 'globe',
    hz: 60, frames: 59, primaryAction: 'play', fps: 60, skips: 0 };
  const episodes = [
    { diagnostics: { webkitBegunLate: 2 }, webkitBegunLate: 2 },
    { webkitBegunLate: 1, skips: 1 },
    { sig: '532', webkitBegunLate: 0 },
    { sig: '222', deviceId: 'legacy-clock' },
  ].map((patch, i) => ({ ...base, ...patch, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  const get = async path => (await callApi(worker, env, path)).json();
  const summary = await get('/api/summary');
  const ref = buildSummary({ window: '7d', windowStartTs: now - 7 * 86400000, windowEndTs: now,
    episodeRows: sqlite.prepare('SELECT * FROM episodes').all(), deviceRows: sqlite.prepare('SELECT * FROM devices').all() });
  assert.equal(summary.kpis.webkitBegunLate, 3);
  assert.equal(summary.kpis.totalSkips, 1);
  assert.equal(summary.kpis.slowEpisodes, 2);
  for (const k of ['kpis', 'byCombo', 'devices']) assert.deepEqual(summary[k], ref[k], k);
  assert.equal((await get('/api/summary?sig=532')).kpis.webkitBegunLate, 0);
  assert.equal((await get('/api/summary?sig=222')).kpis.webkitBegunLate, null);
  const scoped = await get('/api/summary?device=safari-clock');
  assert.equal(scoped.devices.find(d => d.deviceId === 'safari-clock').webkitBegunLate, 3);
  assert.equal(scoped.byCombo.find(c => c.sig === '*532').webkitBegunLate, 3);
  const issues = (await get('/api/episodes?onlyIssues=1&compact=1')).episodes;
  assert.deepEqual(issues.map(e => [e.id, e.skips, e.webkitBegunLate]), [[ids[0], 0, 2], [ids[1], 1, 1]]);
  assert.equal((await get('/agent.json')).kpis.webkitBegunLate, 3);
  assert.match(await (await callApi(worker, env, '/agent.md')).text(), /Late WebKit starts.*3 reported/);
});

test('Long draw gaps use the draw clock, preserve zero skips and agree across SQL and JS reports', async () => {
  const { worker, env, sqlite, now } = makeTestEnv();
  const base = { deviceId: 'gap-test', app: 'orbiflow', sig: '*432', print: 'clocks', chart: 'globe',
    hz: 120, pacerDiv: 2, drawHz: 60, frames: 648, intervalWorstMs: 42, slowFrames: 2, skips: 0 };
  const gap = { kind: 'draw-gap', severity: 'low', source: 'surface', tRelMs: 66,
    durationMs: 42, score: 42, thresh: 33.333 };
  const cases = [
    // iPad Chrome #14943 and #14950, then Safari #14953 with a separate startup observation.
    { frames: 519, intervalWorstMs: 50.4 }, {},
    { frames: 573, intervalWorstMs: 50, slowFrames: 4, hz: 60, pacerDiv: 1,
      anomalies: [{ kind: 'cold-start-hitch', tRelMs: 50 }] },
    { frames: 2, durationMs: 42, verySlowFrames: 1, anomalies: [gap] },
    { frames: 1, drawHz: null, intervalWorstMs: 0, slowFrames: 0, diagnostics: { verySlowFrames: 1 } },
    { skips: 1, verySlowFrames: null },
    { intervalWorstMs: 45, verySlowFrames: 0 }, // independent trigger
    { verySlowFrames: 0 }, { diagnostics: { verySlowFrames: 0 } },
    { drawHz: undefined }, { drawHz: 0 }, { slowFrames: 0 }, { frames: 0, verySlowFrames: 1 },
    { intervalWorstMs: 40, drawHz: 50 }, { intervalWorstMs: 25 }, // exactly two periods, then display-only
  ];
  const episodes = cases.map((patch, i) => ({ ...base, ...patch, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, cases.length);
  const get = async path => (await callApi(worker, env, path)).json();
  for (const compact of [0, 1]) {
    const rows = (await get('/api/episodes?compact=' + compact)).episodes;
    assert.deepEqual(rows.filter(ep => ep.longDrawGap).map(ep => ep.id), ids.slice(0, 6));
    assert.equal(rows.find(ep => ep.id === ids[9]).drawHz, null);
    assert.deepEqual(rows.find(ep => ep.id === ids[3]).anomalies, [gap]);
  }
  assert.deepEqual((await get('/api/episodes?onlyIssues=1')).episodes.map(ep => ep.id), ids.slice(0, 7));
  assert.deepEqual((await get('/api/episodes?anomalyKind=draw-gap')).episodes.map(ep => ep.id), [ids[3]]);
  const summary = await get('/api/summary');
  const ref = buildSummary({ window: '7d', windowStartTs: now - 7 * 86400000, windowEndTs: now,
    episodeRows: sqlite.prepare('SELECT * FROM episodes').all(), deviceRows: sqlite.prepare('SELECT * FROM devices').all() });
  assert.equal(summary.kpis.slowEpisodes, 7);
  assert.equal(summary.kpis.longDrawGapEpisodes, 6);
  assert.equal(summary.kpis.totalSkips, 1);
  for (const k of ['kpis', 'byCombo', 'devices']) assert.deepEqual(summary[k], ref[k], k);
  assert.equal((await get('/api/summary?device=gap-test')).devices[0].longDrawGapEpisodes, 6);
  const report = await get('/agent.json?recent=20');
  assert.deepEqual(report.recentSlowEpisodes.map(ep => ep.id), [...ids.slice(0, 5), ids[6]]);
  assert.deepEqual(report.recentIssueEpisodes.map(ep => ep.id), ids.slice(0, 7));
  assert.equal(report.recentSlowEpisodes[1].metrics.longDrawGap, true);
  assert.equal(report.recentSlowEpisodes[2].anomalies[0].kind, 'cold-start-hitch');
  const md = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(md, /0 skips\/648f.*long draw gap \(inferred\).*iWorst=42ms.*slowFrames=2/);
  assert.match(md, /0 skips\/2f.*long draw gap \(verySlowFrames=1\)/);
});

test('device load context follows the episode through compact, detail and bulk reads without erasing skips', async () => {
  const now = 1796700000000;
  const { worker, env } = makeTestEnv(now);
  const base = { sessionId: 'load', deviceId: 'load_browser', app: 'orbiflow', sig: '3333', print: 'jets',
    kind: 'H', chart: 'disc', frames: 100, hz: 60, fps: 60, primaryAction: 'drag' };
  const load = { v: 1, logicalCores: 8, memoryGiB: 0.5, cpuStatus: 'observed', cpuPeak: 'serious',
    cpuLast: 'fair', cpuAgeMs: 110, cpuUpdates: 2, lagSamples: 7, lagLate: 2, lagMaxMs: 96.1,
    longTaskSupported: true, longTaskTotalMs: 112.5 };
  const extra = 'unrequested-device-identity';
  const readings = [
    { ...load, machine: extra, processes: [extra] },
    { ...load, cpuUpdates: 0, cpuPeak: 'critical', cpuLast: 'critical' },
    { ...load, cpuPeak: 'fair', cpuLast: 'nominal', lagMaxMs: 1000 },
    { ...load, cpuStatus: 'stale', cpuUpdates: 0 },
    { ...load, cpuStatus: 'unsupported', cpuUpdates: 0, logicalCores: -1, memoryGiB: 'bad',
      lagSamples: 0, lagMaxMs: 500, longTaskSupported: false },
    { ...load, cpuPeak: extra },
    { ...load, v: 9 },
    undefined,
  ];
  const result = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes: readings.map((loadContext, i) => ({
      ...base, skips: i + 1, ts: now - 5000 + i, diagnostics: { loadContext, longTasks: 2, maxLongTaskMs: 61.2 },
    })) }),
  });
  assert.equal(result.status, 200);
  const { ids } = await result.json();
  const json = async path => (await callApi(worker, env, path)).json();
  const all = await json('/api/episodes'), compact = await json('/api/episodes?compact=1');
  const bulk = await json('/api/export?format=json');
  for (const i of readings.keys()) {
    const detail = await json('/api/episodes/' + ids[i]);
    const entry = detail.diagnostics.loadContext;
    assert.equal(detail.skips, i + 1);
    assert.deepEqual(detail.loadContext, entry);
    for (const list of [all, compact, bulk]) {
      const ep = list.episodes.find(e => e.id === ids[i]);
      assert.deepEqual(ep.loadContext, entry);
      if (list !== compact) assert.deepEqual(ep.diagnostics.loadContext, entry);
      assert.equal(ep.longTasks, 2);
      assert.equal(ep.maxLongTaskMs, 61.2);
    }
    assert.ok(!JSON.stringify(detail).includes(extra));
    if (i === 0) assert.deepEqual(entry, load);
    if (i === 3 || i === 4) {
      assert.equal(entry.cpuStatus, readings[i].cpuStatus);
      assert.equal(entry.cpuPeak, undefined);
      assert.equal(entry.cpuLast, undefined);
    }
    if (i === 4) {
      assert.equal(entry.logicalCores, undefined);
      assert.equal(entry.memoryGiB, undefined);
      assert.equal(entry.lagMaxMs, undefined);
      assert.equal(entry.lagLate, 0);
      assert.equal(entry.longTaskTotalMs, undefined);
      assert.equal(entry.longTaskSupported, false);
    }
    if (i >= 5) assert.equal(entry, undefined);
  }
  const expected = { observedEpisodes: 3, unknownEpisodes: 5, confoundedEpisodes: 2, confoundedSkips: 3 };
  for (const { kpis } of [await json('/api/summary'), await json('/api/summary?useSql=0'), await json('/agent.json'), bulk.summary]) {
    assert.deepEqual(kpis.cpuPressure, expected);
    assert.equal(kpis.totalSkips, 36);
  }
  const csv = await (await callApi(worker, env, '/api/export?format=csv')).text();
  assert.match(csv, /,logicalCores,memoryGiB,cpuStatus,cpuPeak,cpuLast,/);
  assert.ok(csv.includes(',8,0.5,observed,serious,fair,110,2,7,96.1,2,true,112.5,'));
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.match(md, /High CPU pressure during this episode/);
  assert.match(md, /cpuPeak=serious/);
  assert.match(await (await callApi(worker, env, '/api/export?format=md')).text(), /3 skips already in totals/);
});

// His note of Tue 29 Dec 2026, 13:14: "there are some hitches, and it's recorded in the telemetry". The page was in time, and that Mac's
// own compositor had 85 % of a core. Where the helper of tools/frame-truth told of it, the reports say whose the skips are.
test('how busy a Mac\'s compositor was follows the episode, and the reports count the skips that fell under a busy one', async () => {
  const now = 1798578900000;
  const { worker, env } = makeTestEnv(now);
  const base = { sessionId: 'mac', deviceId: 'mac_browser', app: 'orbiflow', sig: '44', print: 'quotient', kind: 'S', chart: 'globe',
    frames: 300, hz: 60, fps: 57, primaryAction: 'play' };
  const nominal = { v: 1, logicalCores: 18, cpuStatus: 'observed', cpuPeak: 'nominal', cpuLast: 'nominal' };
  const cases = [      // [the Mac's word, all skips, those of them the screen's, what is kept of the word]
    [{ compositor: 0.86, compositorMax: 0.92 }, 19, 19, { compositor: 0.86, compositorMax: 0.92 }],
    [{ compositor: 0.6, compositorMax: 0.6 }, 5, 2, { compositor: 0.6, compositorMax: 0.6 }],
    [{ compositor: 0.31, compositorMax: 0.8 }, 4, 4, { compositor: 0.31, compositorMax: 0.8 }],
    [{ compositor: 0.7049, compositorMax: 0.2 }, 0, 0, { compositor: 0.7, compositorMax: 0.7 }],      // (the highest is no less than the mean)
    [{}, 7, 3, {}],
    [{ compositor: '0.9', compositorMax: 0.9 }, 1, 1, {}],
    [{ compositor: -1 }, 1, 1, {}],
    [{ compositor: 400, compositorMax: 400 }, 1, 1, {}],
    [{ compositor: 0.5, compositorMax: 'another program' }, 1, 1, { compositor: 0.5 }],
  ];
  const sent = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes: cases.map(([word, skips, screen], i) => ({
      ...base, skips, ts: now - 5000 + i, causes: { screen, handover: skips - screen },
      diagnostics: { loadContext: { ...nominal, ...word }, skipBreakdown: { displayExternal: screen, unknown: skips - screen } },
    })) }),
  });
  assert.equal(sent.status, 200);
  const { ids } = await sent.json();
  const get = async path => callApi(worker, env, path);
  const json = async path => (await get(path)).json(), text = async path => (await get(path)).text();
  const lists = [await json('/api/episodes'), await json('/api/episodes?compact=1'), await json('/api/export?format=json')];
  for (const [i, [, skips, , kept]] of cases.entries()) {
    const detail = await json('/api/episodes/' + ids[i]);
    assert.deepEqual(detail.diagnostics.loadContext, { ...nominal, ...kept });
    for (const { episodes } of lists) {
      const ep = episodes.find(e => e.id === ids[i]);
      assert.deepEqual([ep.loadContext, ep.skips], [{ ...nominal, ...kept }, skips]);
    }
  }
  const expected = { toldEpisodes: 4, busyEpisodes: 2, busySkips: 24, busyScreenSkips: 21 };      // (of those with skips)
  for (const { kpis } of [await json('/api/summary'), await json('/api/summary?useSql=0'), await json('/agent.json'), await json('/agent.json?useSql=0'), lists[2].summary]) {
    assert.deepEqual(kpis.macCompositor, expected);
    assert.equal(kpis.totalSkips, 39);
  }
  const line = /- \*\*CPU pressure\*\* · .*\n- \*\*The Mac's compositor\*\* · told in 4 episodes with skips\. 2 had it at 60 % of a core or more and contain 24 skips already in totals\. Of these 21 are the screen's own: the page had handed the picture over in time, and a busy Mac left it out\.\n/;
  const md = await text('/agent.md?recent=20');
  assert.match(md, line);
  assert.match(await text('/agent.md?useSql=0'), line);
  assert.match(await text('/api/export?format=md'), line);
  // each episode in the list of those that skipped says it, with the share, busy or at ease
  assert.match(md, new RegExp(`#${ids[0]}\\*\\*.*19 skips\\*\\*/300f.*\\[19 of 19 skips are the screen's own, the Mac's compositor at 86 % of a core \\(92 at the most\\)\\]`));
  assert.match(md, new RegExp(`#${ids[2]}\\*\\*.*\\[4 of 4 skips are the screen's own, the Mac's compositor at 31 % of a core \\(80 at the most\\)\\]`));
  assert.doesNotMatch(md.split('\n').find(row => row.startsWith(`- **#${ids[4]}**`)), /compositor|the screen's own/);
  const one = async i => text('/api/episodes/' + ids[i] + '?format=md');
  assert.match(await one(0), /- \*\*How busy the Mac was\*\* · 19 of 19 skips are the screen's own, the Mac's compositor at 86 % of a core \(92 at the most\)\. That is busy: such a Mac leaves out/);
  assert.match(await one(2), /- \*\*How busy the Mac was\*\* · 4 of 4 skips are the screen's own, the Mac's compositor at 31 % of a core \(80 at the most\)\.\n/);
  assert.match(await one(3), /- \*\*How busy the Mac was\*\* · the Mac's compositor at 70 % of a core\. That is busy/);
  // (the browser measured none of that, and its own line does not say so)
  assert.match(await one(0), /- \*\*Browser measurements\*\* · v=1, cpuStatus=observed, logicalCores=18, cpuPeak=nominal, cpuLast=nominal\n/);
  assert.doesNotMatch(await one(4), /compositor|How busy/);
  const csv = (await text('/api/export?format=csv')).split('\n'), column = csv[0].split(',').indexOf('compositor');
  assert.equal(csv[0].split(',')[column + 1], 'compositorMax');
  const cells = id => csv.find(row => row.startsWith(id + ',')).split(',').slice(-(csv[0].split(',').length - column)).slice(0, 2);
  assert.deepEqual([cells(ids[0]), cells(ids[4])], [['0.86', '0.92'], ['', '']]);
  // a window in which every Mac was at ease, and one in which nobody told
  const eased = await makeTestEnv(now), send = (list) => callApi(eased.worker, eased.env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes: list }) });
  const mdOf = async () => (await callApi(eased.worker, eased.env, '/agent.md?_fresh=' + Math.random())).text();
  await send([{ ...base, skips: 7, ts: now - 900 }]);
  assert.doesNotMatch(await mdOf(), /compositor/);
  await send([{ ...base, skips: 1, ts: now - 800, diagnostics: { loadContext: { ...nominal, compositor: 0.3, compositorMax: 0.3 } } }]);
  assert.match(await mdOf(), /- \*\*The Mac's compositor\*\* · told in 1 episode with skips, under 60 % of a core in each\.\n/);
});

test('external machine load flags M5 scheduler-lag and Safari/Firefox timer-lag without hiding visual faults', async () => {
  const now = 1796750000000;
  const { worker, env } = makeTestEnv(now);
  const mkEp = (idx, overrides = {}) => ({
    sessionId: 'ml-' + idx,
    deviceId: overrides.deviceId || 'm5-chrome',
    app: 'orbiflow',
    sig: overrides.sig || ('100' + idx),
    print: overrides.print || 'jets',
    kind: 'H',
    chart: 'disc',
    frames: 120,
    hz: 120,
    fps: 110,
    primaryAction: 'drag',
    ts: now - 10000 + idx * 100,
    ...overrides,
  });

  const episodes = [
    // 0: M5 Chrome nominal PressureObserver + explicit client schedLag
    mkEp(0, {
      deviceId: 'm5-chrome', sig: '1000', print: 'jets', skips: 4,
      diagnostics: {
        longTasks: 0, maxLongTaskMs: 0,
        loadContext: {
          v: 1, logicalCores: 18, cpuStatus: 'observed', cpuPeak: 'nominal', cpuLast: 'nominal',
          cpuAgeMs: 400, cpuUpdates: 2, lagSamples: 12, lagLate: 0, lagLate16: 1, lagMaxMs: 18.4,
          schedLagCount: 2, schedLagMaxMs: 24.5, longTaskSupported: true, longTaskTotalMs: 0,
        },
      },
    }),
    // 1: Historical Dec-16 M5 Chrome episode (nominal pressure, rafLagMs in skipEvents + slowNotes)
    mkEp(1, {
      deviceId: 'm5-chrome', sig: '1001', print: 'modular', skips: 3,
      skipEvents: [{ t: 100, dt: 41.2, maxDt: 41.2, rafLagMs: 19.2, jsMs: 2.1, gpuMs: 1.5, gpuQueueMs: 0 }],
      slowNotes: ['overlap with prior draw 0.0 ms, queue 0.0 ms, its script began 24.6 ms late'],
      diagnostics: {
        longTasks: 0, maxLongTaskMs: 0,
        loadContext: {
          v: 1, logicalCores: 18, cpuStatus: 'observed', cpuPeak: 'nominal', cpuLast: 'nominal',
          cpuAgeMs: 500, cpuUpdates: 1, lagSamples: 5, lagLate: 0, lagMaxMs: 4.2,
          longTaskSupported: true, longTaskTotalMs: 0,
        },
      },
    }),
    // 2: Safari unsupported PressureObserver + unexplained >16ms timer lag
    mkEp(2, {
      deviceId: 'safari-mac', sig: '1002', print: 'hyperbolic', skips: 5,
      diagnostics: {
        longTasks: 0, maxLongTaskMs: 0,
        loadContext: {
          v: 1, logicalCores: 8, cpuStatus: 'unsupported', cpuUpdates: 0,
          lagSamples: 20, lagLate: 0, lagLate16: 3, lagMaxMs: 31.4,
          longTaskSupported: false,
        },
      },
    }),
    // 3: Clean unloaded baseline (should rank at top of optimization hotspots)
    mkEp(3, {
      deviceId: 'm5-chrome', sig: '1003', print: 'punctured_torus', skips: 2,
      diagnostics: {
        longTasks: 0, maxLongTaskMs: 0,
        loadContext: {
          v: 1, logicalCores: 18, cpuStatus: 'observed', cpuPeak: 'nominal', cpuLast: 'nominal',
          cpuAgeMs: 300, cpuUpdates: 2, lagSamples: 20, lagLate: 0, lagLate16: 0, lagMaxMs: 4.1,
          longTaskSupported: true, longTaskTotalMs: 0,
        },
      },
    }),
    // 4: Machine-loaded Firefox WITH pops (Principle 10: MUST remain in optimization hotspots!)
    mkEp(4, {
      deviceId: 'firefox-mac', sig: '1004', print: 'schottky', skips: 4, pops: 2,
      diagnostics: {
        longTasks: 0, maxLongTaskMs: 0,
        loadContext: {
          v: 1, logicalCores: 12, cpuStatus: 'stale', cpuUpdates: 0,
          lagSamples: 16, lagLate: 2, lagLate16: 4, lagMaxMs: 68.2,
          longTaskSupported: false,
        },
      },
    }),
    // 5: App's own heavy JS stall (longTask + high jsMs, zero rafLag) -> NOT external machine load
    mkEp(5, {
      deviceId: 'm5-chrome', sig: '1005', print: 'kleinian', skips: 1,
      diagnostics: {
        longTasks: 1, maxLongTaskMs: 140,
        loadContext: {
          v: 1, logicalCores: 18, cpuStatus: 'observed', cpuPeak: 'nominal', cpuLast: 'nominal',
          cpuAgeMs: 200, cpuUpdates: 2, lagSamples: 10, lagLate: 1, lagMaxMs: 92.0,
          longTaskSupported: true, longTaskTotalMs: 140,
        },
        skipEvents: [{ t: 300, dt: 150, maxDt: 150, rafLagMs: 0, jsMs: 141, gpuMs: 1 }],
      },
    }),
  ];

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes }),
  });
  assert.equal(ingest.status, 200);
  const { ids } = await ingest.json();

  const json = async path => (await callApi(worker, env, path)).json();
  // Verify summary SQL vs JS parity holds strictly
  const sqlSummary = await json('/api/summary');
  const refSummary = await json('/api/summary?useSql=0');
  assert.deepEqual(sqlSummary.kpis, refSummary.kpis);
  assert.deepEqual(sqlSummary.byCombo, refSummary.byCombo);

  // Verify loadContext sanitization keeps lagLate16, schedLagCount, schedLagMaxMs
  const ep0 = await json('/api/episodes/' + ids[0]);
  assert.equal(ep0.loadContext.lagLate16, 1);
  assert.equal(ep0.loadContext.schedLagCount, 2);
  assert.equal(ep0.loadContext.schedLagMaxMs, 24.5);

  // Verify both /agent.json (SQL) and /agent.json?useSql=0 match on hotspot separation & machineLoad
  for (const agentPath of ['/agent.json?recent=20', '/agent.json?useSql=0&recent=20']) {
    const rep = await json(agentPath);
    assert.equal(rep.kpis.machineLoad.loadedEpisodes, 4, agentPath);
    assert.equal(rep.kpis.machineLoad.loadedSkips, 16, agentPath);
    assert.equal(rep.kpis.machineLoad.schedulerLagEpisodes, 2, agentPath);
    assert.equal(rep.kpis.machineLoad.timerLagEpisodes, 2, agentPath);

    const optPrints = rep.hotspots.map(h => h.print);
    assert.ok(optPrints.includes('punctured_torus'), 'unloaded baseline in hotspots');
    assert.ok(optPrints.includes('kleinian'), 'own JS stall stays in hotspots');
    assert.ok(optPrints.includes('schottky'), 'Principle 10: loaded combo with pops MUST stay in hotspots');
    assert.ok(!optPrints.includes('jets'), 'loaded-only jets skipped from hotspots');
    assert.ok(!optPrints.includes('modular'), 'loaded-only modular skipped from hotspots');
    assert.ok(!optPrints.includes('hyperbolic'), 'loaded-only hyperbolic skipped from hotspots');

    const loadedPrints = rep.loadedHotspots.map(h => h.print);
    assert.deepEqual(new Set(loadedPrints), new Set(['jets', 'modular', 'hyperbolic']), agentPath);
    for (const h of rep.loadedHotspots) assert.equal(h.machineLoaded, true);

    const slow0 = rep.recentSkippedEpisodes.find(e => e.id === ids[0]);
    const slow1 = rep.recentSkippedEpisodes.find(e => e.id === ids[1]);
    const slow2 = rep.recentSkippedEpisodes.find(e => e.id === ids[2]);
    const slow5 = rep.recentSkippedEpisodes.find(e => e.id === ids[5]);
    assert.equal(slow0.machineLoaded, true);
    assert.deepEqual(slow0.machineLoadReasons, ['scheduler-lag']);
    assert.equal(slow1.machineLoaded, true);
    assert.deepEqual(slow1.machineLoadReasons, ['scheduler-lag']);
    assert.equal(slow2.machineLoaded, true);
    assert.deepEqual(slow2.machineLoadReasons, ['timer-lag']);
    assert.equal(slow5.machineLoaded, undefined);
  }

  // Verify Markdown agent brief & episode detail (markdownOnly omits skip_events_json, so legacy ep1 stays counted in JSON/export)
  const agentMd = await (await callApi(worker, env, '/agent.md?recent=20')).text();
  assert.match(agentMd, /\*\*Machine load\*\* · [34] machine-loaded episode\(s\) \(1[36] skips:/);
  assert.match(agentMd, /## Machine-Loaded Hotspots \(Skipped from Optimization\)/);
  assert.match(agentMd, /punctured_torus[\s\S]*## Machine-Loaded Hotspots/);
  assert.match(agentMd, /schottky.*firefox-mac \[timer-lag\]/);
  assert.match(agentMd, /machine-loaded \(scheduler-lag\)/);
  assert.match(agentMd, /machine-loaded \(timer-lag\)/);

  const ep0Md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.match(ep0Md, /Machine load detected during this episode.*scheduler-lag/);
  assert.match(ep0Md, /schedLagCount=2/);
  assert.match(ep0Md, /schedLagMaxMs=24\.5/);

  const ep2Md = await (await callApi(worker, env, '/api/episodes/' + ids[2] + '?format=md')).text();
  assert.match(ep2Md, /Machine load detected during this episode.*timer-lag/);

  const exportMd = await (await callApi(worker, env, '/api/export?format=md')).text();
  assert.match(exportMd, /\*\*Machine load\*\* · 4 machine-loaded episode\(s\) \(16 skips:/);
  assert.match(exportMd, /## Machine-Loaded Hotspots \(Skipped from Optimization\)/);
});

test('disc-rim-gap preserves the Clocks rim measurement on compact and detail reads', async () => {
  const now = 1796700000000;
  const { worker, env } = makeTestEnv(now);
  const base = { tRelMs: 470, kind: 'disc-rim-gap', severity: 'high', source: 'clocks' };
  const measured = { ...base, gapPx: 3.25, restGapPx: 0.5, arcFraction: 0.625, samples: 64, drsScale: 0.75 };
  const response = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ts: now - 500, app: 'orbiflow', deviceId: 'rim-browser', sig: '*642', print: 'clocks',
      kind: 'H', chart: 'disc', frames: 60, skips: 0, primaryAction: 'drag',
      anomalies: [
        { ...measured, pixels: [12, 34, 56] },
        { ...base, arcFraction: 3, gapPx: -4, restGapPx: 0, drsScale: 22, samples: 11.8 },
        { ...base, arcFraction: -1, gapPx: null, restGapPx: '', drsScale: false, samples: {} },
      ],
    }),
  });
  assert.equal(response.status, 200);
  const { ids } = await response.json();
  const compact = await (await callApi(worker, env, '/api/episodes?compact=1&onlyAnomalies=1')).json();
  const detail = await (await callApi(worker, env, '/api/episodes/' + ids[0])).json();
  assert.equal(compact.episodes.length, 1);
  for (const ep of [compact.episodes[0], detail]) {
    assert.equal(ep.anomalyCount, 3);
    assert.equal(ep.pops, 0);
    assert.deepEqual(ep.anomalies, [
      measured,
      { ...base, arcFraction: 1, gapPx: 0, restGapPx: 0, drsScale: 4, samples: 12 },
      { ...base, arcFraction: 0 },
    ]);
  }
});

test('Jets motion keeps solver, zoom and matched dye time separate across compact, detail and export reads', async () => {
  const { worker, env, now } = makeTestEnv();
  const base = { app: 'orbiflow', deviceId: 'jets-browser', sessionId: 'jets', sig: 'x', print: 'jets',
    kind: 'S', chart: 'projdisc', frames: 342, durationMs: 5600, primaryAction: 'wheel' };
  const partial = { v: 1, solver: 'sphere', frames: 120, wallMs: 2000,
    clockFrames: 60, clockMs: 1000, simMs: 250, steps: 128,
    childFrames: 30, childClockMs: 400, childSimMs: 200, childSteps: 30,
    fixedFrames: 22, pairs: 3, unmatchedPairs: 2, observedMs: 250, travelPx: 5, patches: 36 };
  const zero = { ...partial, solver: 'flat', simMs: 0, steps: 0, travelPx: 0,
    childFrames: 0, childClockMs: 0, childSimMs: 0, childSteps: 0 };
  const missing = { ...zero, solver: 'hyperbolic', clockFrames: 0, clockMs: 0,
    pairs: 0, observedMs: 0, patches: 0, unmatchedPairs: 4 };
  const mixed = { ...partial, solver: 'mixed', childClockMs: 0, childSimMs: 0, travelPx: 1 };
  Object.assign(partial, { minShortPx: 400, maxShortPx: 800, travelPct: 1, dyeReads: 10, dyeRequests: 12 });
  Object.assign(zero, { minShortPx: 512, maxShortPx: 512, travelPct: 0, dyeReads: 10, dyeRequests: 10 });
  Object.assign(missing, { dyeReads: 8, dyeRequests: 10 });
  const reports = [partial, zero, missing, mixed, undefined, { ...partial, v: 2 },
    { ...partial, solver: 'other' }, { ...partial, clockMs: 2200 }, { ...partial, steps: -1 },
    { ...partial, fixedFrames: 3 }, { ...partial, travelPx: null }, { ...partial, simMs: '0' },
    { ...partial, pairs: 1.5 }, { ...partial, observedMs: undefined }];
  const reply = await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes: reports.map((m, i) => ({
      ...base, ts: now - 1000 * (i + 1), skips: i === 0 ? 5 : 0,
      trace: [{ op: 'tc', from: 'c2.1_t2.1', to: '' }, { op: 'tc', to: 't2.1'.repeat(15) }],
      jetsLook: 'glow',
      diagnostics: { jetMotion: m && { ...m, extra: 'discard' },
        zoomRange: { start: 1, min: 1, max: i ? 1 : 2, end: 1 } },
    })) }),
  });
  assert.equal(reply.status, 200);
  const { ids } = await reply.json();
  assert.equal(ids.length, reports.length);
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  const compact = (await read('/api/episodes?compact=1')).episodes;
  const exported = (await read('/api/export')).episodes;
  for (const [i, id] of ids.entries()) {
    const expected = i < 4 ? reports[i] : undefined;
    const detail = await read('/api/episodes/' + id);
    assert.deepEqual(detail.diagnostics.jetMotion, expected);
    assert.equal(detail.trace[0].from, 'c2.1_t2.1');
    assert.equal(detail.trace[0].to, '');
    assert.equal(detail.trace[1].to, undefined);
    for (const ep of [detail, compact.find(e => e.id === id), exported.find(e => e.id === id)]) {
      assert.deepEqual(ep.jetMotion, expected);
      assert.equal(slim(ep, {}).jetsZoomChanged, i === 0 ? true : undefined);
      assert.equal(slim(ep, {}).jetsLook, 'glow');
      assert.equal(ep.skips, i === 0 ? 5 : 0);
      assert.equal(ep.anomalyCount, 0);
    }
  }
  const markdown = i => text('/api/episodes/' + ids[i] + '?format=md');
  assert.match(await markdown(0), /0\.25 simulated s\/s .*zoom solver 0\.5 simulated s\/s .*fixed-camera dye 20 CSS px\/s .*3 pairs over 250 ms, 2 unmatched/);
  assert.match(await markdown(1), /0 simulated s\/s .*fixed-camera dye 0 CSS px\/s/);
  assert.match(await markdown(0), /4% of the pane’s short edge per second \(400–800 CSS px\).*10\/12 dye reads/);
  assert.match(await markdown(1), /0% of the pane’s short edge/);
  assert.doesNotMatch(await markdown(2), /short edge per second/);
  assert.match(await markdown(2), /unmeasured .*fixed-camera dye unmeasured/);
  assert.match(await markdown(3), /zoom solver unmeasured/);
  assert.doesNotMatch(await markdown(4), /Jets motion/);
  const csv = await text('/api/export?format=csv');
  assert.match(csv, /jetMotion\.clockMs/);
  assert.match(csv, /jetMotion\.travelPct/);
  assert.match(csv, /jetMotion\.dyeReads/);
  assert.match(csv, /,1,sphere,120,60,128,/);
  assert.deepEqual((await read('/agent.json')).recentSkippedEpisodes[0].diagnostics.jetMotion, partial);
  for (const path of ['/agent.md', '/api/export?format=md']) {
    const report = await text(path);
    assert.match(report, /## Jets motion/);
    assert.equal(report.match(/fixed-camera dye 20 CSS px\/s/g)?.length, 1);
  }
});

test('Jets motion surfaces a quarter-rate scene in recent issues even with zero frame skips', async () => {
  const { worker, env, now } = makeTestEnv();
  let elapsed = 0;
  const sent = [], sync = { frames: 0, skips: 0, clockHz: 60, events: [] };
  const fid = createFidelityTracker({ nowFn: () => elapsed });
  const jetMotion = createJetMotion({ emit: fid.recordAnomaly });
  const logger = createSkipLogger({
    now: () => now - 1000 + elapsed, perfNow: () => elapsed, attachLifecycle: false,
    hostname: 'yaroslavvb.github.io', defaultEndpoint: 'https://fn-telemetry.test/api/ingest',
    getView: () => ({ sig: '222', kind: 'S', chart: 'globe', print: 'jets', zoom: 2.4 }),
    getSync: () => sync, getFidelity: () => fid.get(), jetMotion,
    send: (_, body) => sent.push(body),
  });
  try {
    const pixels = new Uint8Array(PICTURE_BYTES * PICTURE_COUNT);
    for (let i = 0; i < PICTURE_COUNT; i++) {
      elapsed = i * 1000 / 60;
      sync.frames++;
      jetMotion.frame(elapsed, 'sphere', true, 800, 600, true);
      const req = jetMotion.picture(elapsed, true, 800, 600);
      pixels[PICTURE_BYTES * i + 4] = 100 + Math.floor(i / 4);
      if (i + 1 === PICTURE_COUNT) req.receive(pixels);
    }
    logger.flush('manual');
  } finally { logger.close(); }
  assert.equal(sent.length, 1);
  const response = await callApi(worker, env, '/api/ingest', { method: 'POST', body: sent[0] });
  assert.equal((await response.json()).inserted, 1);
  const report = await (await callApi(worker, env, '/agent.json')).json();
  assert.equal(report.kpis.totalSkips, 0);
  const [row] = report.recentIssueEpisodes;
  assert.equal(row.diagnostics.jetMotion.pictureHeld, 6);
  assert.equal(row.diagnostics.jetMotion.picturePairs, 8);
  const [event] = row.anomalies;
  assert.equal(event.kind, 'sampled-scene-repeat');
  assert.equal(event.zeroFrac, 0.75);
  assert.equal(event.streak, 3);
  assert.equal(slim(row, {}).jetMotion.pictureHeld, 6);
});

test('Jets motion keeps adjacent scene samples separate from solver, dye and display timing', async () => {
  const { worker, env, now } = makeTestEnv();
  const base = { v: 1, solver: 'flat', frames: 120, wallMs: 2000,
    clockFrames: 60, clockMs: 1000, simMs: 250, steps: 128,
    childFrames: 0, childClockMs: 0, childSimMs: 0, childSteps: 0,
    fixedFrames: 22, pairs: 3, unmatchedPairs: 2, observedMs: 250, travelPx: 5, patches: 36 };
  const picture = { picturePairs: 60, pictureHeld: 12, pictureMaxRun: 4, pictureUnclear: 7,
    pictureFixedPairs: 15, pictureFixedHeld: 10, pictureMs: 1000, pictureFixedMs: 250 };
  const measured = { ...base, ...picture };
  const fixed = { ...measured, pictureFixedPairs: 24, pictureFixedMs: 400 };
  const pulse = { ...fixed, pictureDeltaRuns: 1, pictureDeltaMedian: 0.25, pictureDeltaPeak: 2 };
  assert.deepEqual(sanitizeJetMotion(pulse), pulse);
  for (const patch of [{ pictureDeltaPeak: 256 }, { pictureDeltaMedian: 0 },
    { pictureDeltaPeak: 0.1 }, { pictureDeltaRuns: 2 }, { pictureDeltaMedian: undefined }]) {
    assert.deepEqual(sanitizeJetMotion({ ...pulse, ...patch }), fixed);
  }
  for (const field of Object.keys(picture)) {
    assert.deepEqual(sanitizeJetMotion({ ...measured, [field]: undefined }), base, field);
  }
  for (const invalid of [
    { picturePairs: 1.5 }, { pictureUnclear: -1 }, { pictureUnclear: 61 }, { pictureHeld: 61 },
    { pictureMaxRun: 0 }, { pictureMaxRun: 13 }, { pictureMs: 0 }, { pictureMs: 2001 },
    { pictureFixedHeld: 13 }, { pictureFixedPairs: 9 }, { pictureFixedMs: '250' },
    { pictureFixedMs: 0 }, { pictureFixedMs: 1001 }, { pictureFixedPairs: 59 },
    { pictureFixedPairs: 60, pictureFixedHeld: 12 }, { pictureFixedPairs: 0, pictureFixedHeld: 0 },
  ]) assert.deepEqual(sanitizeJetMotion({ ...measured, ...invalid }), base, JSON.stringify(invalid));
  const unclear = { ...base, picturePairs: 0, pictureHeld: 0, pictureMaxRun: 0, pictureUnclear: 3,
    pictureFixedPairs: 0, pictureFixedHeld: 0, pictureMs: 0, pictureFixedMs: 0 };
  const held = { ...unclear, picturePairs: 3, pictureHeld: 3, pictureMaxRun: 3, pictureMs: 50 };
  const tcInk = { samples: 10, pairs: 640, error: 6, peak: 10, moving: 384, moveError: 8,
    stillError: 3, delayed: 320, delayError: 7, maxLag: 3 };
  const observed = { ...base, tcInk };
  const reports = [{ ...measured, pictureMs: 1000.0001, pictureFixedMs: 249.9999 }, unclear, held,
    { ...measured, pictureHeld: -1 }, pulse, { ...base, tcInk: { ...tcInk, bytes: [1, 2, 3] } }];
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes: reports.map((jetMotion, i) => ({
      app: 'orbiflow', deviceId: 'jets-browser', ts: now - 1000 * (i + 1), print: 'jets', sig: 'x',
      chart: 'projdisc', frames: 120, skips: i ? 0 : 1, diagnostics: { jetMotion },
      ...(jetMotion === pulse ? { anomalies: [{ kind: 'sampled-scene-pulse', severity: 'low', score: 8, thresh: 4 }] } : {}),
    })) }),
  })).json();
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  const compact = (await read('/api/episodes?compact=1')).episodes;
  for (const [i, expected] of [measured, unclear, held, base, pulse, observed].entries()) {
    assert.deepEqual(compact.find(ep => ep.id === ids[i]).jetMotion, expected);
    assert.deepEqual((await read('/api/episodes/' + ids[i])).diagnostics.jetMotion, expected);
  }
  assert.deepEqual((await read('/agent.json')).recentSkippedEpisodes[0].diagnostics.jetMotion, measured);
  const csv = await text('/api/export?format=csv');
  for (const field of Object.keys(picture)) assert.ok(csv.includes('jetMotion.' + field));
  assert.match(csv, /,60,12,4,7,15,10,1000,250,/);
  const markdown = i => text('/api/episodes/' + ids[i] + '?format=md');
  for (const brief of [await markdown(0), await text('/agent.md'), await text('/api/export?format=md')]) {
    assert.match(brief, /sampled scene before bloom 48 changes\/s \(12\/60 held over 1000 ms\), longest hold 4 intervals, 7 unclear/);
    assert.match(brief, /fixed-camera subset 20 changes\/s \(10\/15 held over 250 ms\)/);
  }
  assert.match(await markdown(1), /sampled scene before bloom unmeasured, 3 unclear/);
  assert.match(await markdown(2), /sampled scene before bloom 0 changes\/s .*fixed-camera subset unmeasured/);
  assert.match(await markdown(3), /rendered scene unmeasured/);
  assert.match(await markdown(4), /fixed-camera change 0.25 median, 2 peak RGB levels per draw/);
  assert.match(await markdown(5), /Time \+ Color · approximate dye error 6\/255.*turning 8.*stationary camera 3.*delayed subset 7/);
  assert.match(csv, /jetMotion\.tcInk\.samples,jetMotion\.tcInk\.pairs/);
  assert.match(csv, /,10,640,6,10,384,8,3,320,7,3,/);
  const issue = (await read('/agent.json')).recentIssueEpisodes.find(e => e.id === ids[4]);
  assert.equal(issue.metrics.skips, 0);
  assert.equal(issue.anomalies[0].score, 8);
  assert.equal(issue.diagnostics.jetMotion.pictureDeltaRuns, 1);
});

test('Jets motion preserves bright ridge samples, including measured zeros and missing events', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const base = { v: 1, solver: 'flat', frames: 120, wallMs: 2000, clockFrames: 60, clockMs: 1000, simMs: 250, steps: 128,
    childFrames: 0, childClockMs: 0, childSimMs: 0, childSteps: 0,
    fixedFrames: 22, pairs: 3, unmatchedPairs: 2, observedMs: 250, travelPx: 5, patches: 36 };
  const measured = { patches: 9, ridges: 0, peak: 4 };
  const one = { patches: 9, ridges: 1, peak: 8 };
  const warning = { patches: 18, ridges: 2, peak: 25 };
  const alert = { tRelMs: 500, kind: 'sampled-scene-fringe', severity: 'low', source: 'scene', score: 25, thresh: 8 };
  const episodes = [measured, one, { ...warning, pixels: [1, 2] }, warning, { ...warning, peak: 7 }, undefined, undefined]
    .map((fringe, i) => ({ app: 'orbiflow', deviceId: 'jets-test', ts: now - 1000 * (i + 1), print: 'jets', sig: '442',
      chart: 'plane', frames: 120, skips: 0, pops: 0, diagnostics: { jetMotion: { ...base, fringe } },
      ...(i === 2 && { anomalies: [alert] }) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  // Bypass ingestion to verify historical diagnostics in the SQL filter.
  sqlite.prepare('UPDATE episodes SET diagnostics_json=? WHERE id=?').run(
    JSON.stringify({ jetMotion: { ...base, fringe: { ...warning, patches: 10 } } }), ids[6]);
  const expected = [measured, one, warning, warning, undefined, undefined, undefined];
  for (const compact of [0, 1]) {
    const { episodes: rows } = await read('/api/episodes?compact=' + compact);
    assert.deepEqual(rows.map(e => (compact ? e : e.diagnostics).jetMotion.fringe), expected);
    assert.ok(rows.every(e => e.jetMotion.patches === 36 && !e.skips && !e.pops));
    assert.deepEqual((await read('/api/episodes?onlyIssues=1&compact=' + compact)).episodes.map(e => e.id), ids.slice(2, 4));
  }
  assert.deepEqual((await read('/api/episodes?anomalyKind=sampled-scene-fringe')).episodes.map(e => e.id), [ids[2]]);
  const agent = await read('/agent.json');
  assert.deepEqual(agent.recentVisualEpisodes.map(e => e.id), [ids[3]]);
  assert.deepEqual(agent.recentAnomalyEpisodes[0].diagnostics.jetMotion.fringe, warning);
  assert.deepEqual(agent.recentAnomalyEpisodes[0].anomalies, [alert]);
  assert.equal(agent.kpis.anomalyKinds['sampled-scene-fringe'], 1);
  assert.match(await text('/api/export?format=csv'), /jetMotion\.fringe\.patches,jetMotion\.fringe\.ridges,jetMotion\.fringe\.peak/);
  for (const route of ['/agent.md', '/api/export?format=md', '/api/episodes/' + ids[2] + '?format=md']) {
    assert.match(await text(route), /Bright two-pixel ridges before bloom · 2\/18 patches · peak contrast 25\/255/);
  }
});

test('Jets motion preserves wide contours independently of bright ridges and issue ranking', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const motion = { v: 1, solver: 'flat', frames: 120, wallMs: 2000, clockFrames: 60, clockMs: 1000, simMs: 250,
    steps: 128, childFrames: 0, childClockMs: 0, childSimMs: 0, childSteps: 0,
    fixedFrames: 22, pairs: 3, unmatchedPairs: 2, observedMs: 250, travelPx: 5, patches: 36 };
  const zero = { profiles: 16, matched: 0, longestSpanPx: 0 };
  const wide = { profiles: 32, matched: 4, longestSpanPx: 24 };
  const fringe = { patches: 18, ridges: 2, peak: 25 };
  const episodes = [zero, { ...wide, pixels: [1, 2] }, wide, { ...wide, matched: 2 }, undefined, undefined]
    .map((bands, i) => ({ app: 'orbiflow', deviceId: 'jets-test', ts: now - 1000 * (i + 1), print: 'jets',
      sig: '**', chart: 'plane', frames: 120, skips: 0, pops: 0,
      diagnostics: { jetMotion: { ...motion, bands, ...(i === 2 && { fringe }) } } }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  const stored = sqlite.prepare('SELECT diagnostics_json FROM episodes WHERE id=?').get(ids[1]);
  assert.deepEqual(JSON.parse(stored.diagnostics_json).jetMotion.bands, wide);
  // Even a malformed historical row must leave the rest of the motion readable.
  sqlite.prepare('UPDATE episodes SET diagnostics_json=? WHERE id=?').run(
    JSON.stringify({ jetMotion: { ...motion, bands: { ...wide, profiles: 17 } } }), ids[5]);
  for (const compact of [0, 1]) {
    const { episodes: rows } = await read('/api/episodes?compact=' + compact);
    assert.deepEqual(rows.map(e => (compact ? e : e.diagnostics).jetMotion.bands),
      [zero, wide, wide, undefined, undefined, undefined]);
    assert.deepEqual(rows[2].jetMotion.fringe, fringe);
    assert.ok(rows.every(e => e.jetMotion.steps === 128 && !e.skips && !e.pops && !e.anomalyCount));
    assert.deepEqual((await read('/api/episodes?onlyIssues=1&compact=' + compact)).episodes.map(e => e.id), [ids[2]]);
  }
  const agent = await read('/agent.json');
  assert.deepEqual(agent.recentVisualEpisodes.map(e => e.id), [ids[2]]);
  const csv = await text('/api/export?format=csv');
  assert.match(csv, /jetMotion\.bands\.profiles,jetMotion\.bands\.matched,jetMotion\.bands\.longestSpanPx/);
  assert.match(csv, /,16,0,0,/);
  assert.match(csv, /,18,2,25,32,4,24,/);
  const expected = 'Wide contours before bloom · 4/32 profiles · longest aligned span 24 scene px';
  for (const route of ['/agent.md', '/api/export?format=md', '/api/episodes/' + ids[1] + '?format=md']) {
    assert.ok((await text(route)).includes(expected), route);
  }
});

// Dark Glow disc interiors, in motion and at rest, with and without
// retained alerts. Missing or contradictory samples cannot signal a fault.
test('Jets motion preserves ground coverage separately from the retained warning', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const motion = { v: 1, solver: 'hyperbolic', frames: 320, wallMs: 5300, clockFrames: 319, clockMs: 5300,
    simMs: 5300, steps: 319, childFrames: 0, childClockMs: 0, childSimMs: 0, childSteps: 0,
    fixedFrames: 192, pairs: 3, unmatchedPairs: 0, observedMs: 300, travelPx: 3, patches: 46 };
  const measured = { bursts: 3, raised: 0, moving: 0, raisedMoving: 0, peak: 13 };
  const single = { ...measured, raised: 1, peak: 28 };
  const warning = { bursts: 5, raised: 3, moving: 2, raisedMoving: 1, peak: 31 };
  const kind = 'sampled-scene-raised-ground';
  const alert = { tRelMs: 2150, kind, severity: 'low', source: 'scene', score: 2, thresh: 2 };
  const episodes = [measured, single, { ...warning, pixels: [1, 2] }, warning, { ...warning, peak: 20 }, undefined, undefined]
    .map((ground, i) => ({ app: 'orbiflow', deviceId: 'jets-test', ts: now - 1000 * (i + 1), print: 'jets',
      sig: '3333', chart: 'disc', frames: 320, skips: 0, pops: 0, diagnostics: { jetMotion: { ...motion, ground } },
      ...(i === 2 && { anomalies: [alert] }) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  // A legacy row cannot have more raised still bursts than still bursts.
  sqlite.prepare('UPDATE episodes SET diagnostics_json=? WHERE id=?').run(
    JSON.stringify({ jetMotion: { ...motion, ground: { ...warning, moving: 4 } } }), ids[6]);
  for (const compact of [0, 1]) {
    const { episodes: rows } = await read('/api/episodes?compact=' + compact);
    assert.deepEqual(rows.map(e => (compact ? e : e.diagnostics).jetMotion.ground),
      [measured, single, warning, warning, undefined, undefined, undefined]);
    assert.ok(rows.every(e => e.jetMotion.steps === 319 && !e.skips && !e.pops));
    assert.deepEqual((await read('/api/episodes?onlyIssues=1&compact=' + compact)).episodes.map(e => e.id), ids.slice(2, 4));
  }
  assert.deepEqual((await read('/api/episodes?anomalyKind=' + kind)).episodes.map(e => e.id), [ids[2]]);
  const agent = await read('/agent.json');
  assert.deepEqual(agent.recentVisualEpisodes.map(e => e.id), [ids[3]]);
  assert.deepEqual(agent.recentAnomalyEpisodes[0].anomalies, [alert]);
  assert.equal(agent.kpis.anomalyKinds[kind], 1);
  const csv = await text('/api/export?format=csv');
  assert.match(csv, /jetMotion\.ground\.bursts,jetMotion\.ground\.raised,jetMotion\.ground\.moving,jetMotion\.ground\.raisedMoving,jetMotion\.ground\.peak/);
  assert.match(csv, /,5,3,2,1,31,/);
  for (const route of ['/agent.md', '/api/export?format=md', '/api/episodes/' + ids[2] + '?format=md']) {
    assert.match(await text(route), /brighter ground in 3\/5 bursts before bloom \(1\/2 with camera motion, 2\/3 without camera motion\).*31\/255/);
  }
});

test('pan-drift distinguishes measured, excluded and unknown coverage on compact, detail and report reads', async () => {
  const now = 1796700000000;
  const { worker, env } = makeTestEnv(now);
  const base = { app: 'orbiflow', deviceId: 'pan-browser', sessionId: 'pan', sig: '*732', print: 'jets',
    kind: 'H', chart: 'disc', frames: 90, skips: 0, primaryAction: 'wheel', actions: ['wheel', 'drag'] };
  const clean = { v: 1, samples: 12, wheelSamples: 8, flagged: 0, skipped: 0, maxErrorPx: 0, maxDxPx: 0, maxDyPx: 0 };
  const peak = { ...clean, flagged: 2, skipped: 3, maxErrorPx: 5, maxDxPx: -3, maxDyPx: 4 };
  const alerts = [
    { tRelMs: 81, kind: 'pan-drift', severity: 'medium', source: 'wheel', driftPx: 5, dxPx: -3, dyPx: 4, samples: 4 },
    { tRelMs: 716, kind: 'pan-drift', severity: 'high', source: 'drag', driftPx: 2.5, dxPx: 1.5, dyPx: -2, samples: 2 },
  ];
  const reports = [peak, clean, { ...clean, samples: 0, wheelSamples: 0, skipped: 7 }, undefined,
    { ...clean, v: 2 }, { ...clean, samples: -2 }];
  const reply = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes: reports.map((panDrift, i) => ({
      ...base, ts: now - 8000 + 1000 * i, diagnostics: { panDrift: panDrift && { ...panDrift, extra: 'drop' } },
      anomalies: i === 0 ? alerts.map(a => ({ ...a, extra: 'drop' })) : [],
    })) }),
  });
  assert.equal(reply.status, 200);
  const { ids } = await reply.json();
  const read = async path => (await callApi(worker, env, path)).json();
  const compact = await read('/api/episodes?compact=1');
  assert.equal(compact.total, reports.length);
  for (const [index, id] of ids.entries()) {
    const row = compact.episodes.find(ep => ep.id === id);
    const full = await read('/api/episodes/' + id);
    const expected = index < 3 ? reports[index] : undefined;
    assert.deepEqual(full.diagnostics.panDrift, expected);
    for (const ep of [row, full]) {
      assert.deepEqual(ep.panDrift, expected);
      assert.deepEqual(ep.anomalies, index === 0 ? alerts : []);
      assert.equal(ep.skips, 0);
      assert.equal(ep.pops, 0);
    }
  }
  assert.equal((await read('/api/episodes?compact=1&onlyAnomalies=1')).total, 1);
  for (const summary of [await read('/api/summary'), await read('/api/summary?useSql=0')]) {
    assert.equal(summary.kpis.anomalyKinds['pan-drift'], 2);
    assert.equal(summary.byCombo[0].anomalyKinds['pan-drift'], 2);
    assert.equal(summary.kpis.totalSkips, 0);
  }
  const agent = await read('/agent.json');
  assert.deepEqual(agent.recentAnomalyEpisodes[0].diagnostics.panDrift, peak);
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.match(md, /12 measured steps \(8 wheel\), 3 excluded, 2 alerts/);
  assert.match(md, /Peak projection error 5 CSS px \(Δx -3, Δy 4\)/);
});

test('wheel and zoom summaries identify legacy totals without treating a single tick as missing', async () => {
  const { worker, env, now } = makeTestEnv();
  const trace = ['wheel', 'zoom'].flatMap(op => [1, 42].map(events =>
    ({ op, t: 300, dt: events === 1 ? 0 : 699, events, dx: -53, dy: -7684 })));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST',
    body: JSON.stringify({ ts: now, app: 'orbiflow', deviceId: 'legacy', frames: 744, skips: 16, trace }),
  })).json();
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.equal(md.match(/42 ev, totals only/g)?.length, 2);
  assert.doesNotMatch(md, /1 ev, totals only/);
});

test('wheel and zoom keep the largest dispatch gap with only its own valid, relative event timing', async () => {
  const { worker, env, now } = makeTestEnv();
  const trace = ['wheel', 'zoom'].flatMap(op => {
    const batch = { op, events: 298, dt: 5063, t: 7701, maxGapMs: 60, gapAtMs: 2444, gapEventMs: 16, gapDispatchMs: 45 };
    return [batch, { ...batch, gapEventMs: 61, gapDispatchMs: 0 },
      { ...batch, gapDispatchMs: 1 }, { ...batch, gapDispatchMs: null }, { ...batch, gapEventMs: '16' },
      { ...batch, gapAtMs: 5064 }, { ...batch, events: 1 }];
  });
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST',
    body: JSON.stringify({ ts: now, app: 'orbiflow', deviceId: 'wheel', frames: 763, skips: 5, trace }),
  })).json();
  const url = '/api/episodes/' + ids[0];
  const { trace: saved } = await (await callApi(worker, env, url)).json();
  for (const op of ['wheel', 'zoom']) {
    const [queued, immediate, ...invalid] = saved.filter(s => s.op === op);
    assert.deepEqual([queued.gapAtMs, queued.gapEventMs, queued.gapDispatchMs], [2444, 16, 45]);
    assert.equal(immediate.gapDispatchMs, 0);
    for (const step of invalid) {
      assert.equal(step.gapEventMs, undefined);
      assert.equal(step.gapDispatchMs, undefined);
    }
    assert.ok(invalid.slice(-2).every(s => s.gapAtMs === undefined));
  }
  const md = await (await callApi(worker, env, url + '?format=md')).text();
  assert.equal(md.match(/browser events 16 ms apart, later event waited 45 ms/g)?.length, 2);
});

test('wheel and zoom preserve first and final draw timing, including zero, missing and invalid samples', async () => {
  const { worker, env, now } = makeTestEnv();
  const trace = ['wheel', 'zoom'].flatMap(op => [
    { op, events: 298, dt: 5063, maxGapMs: 60, ms: 7, actualMs: 59, firstFrameMs: 7,
      firstEventDrawMs: 7, firstDrawLastEventMs: 0, lastEventDrawMs: 12.5, firstDrawMissingReason: 'no-draw-before-flush' },
    { op, events: 2, firstEventDrawMs: 0, lastEventDrawMs: null },
    { op, firstEventDrawMs: null, firstFrameMs: null, firstDrawMissingReason: 'backgrounded-before-draw' },
    { op, firstFrameMs: null, firstDrawMissingReason: 'no-draw-before-flush' },
    { op, firstFrameMs: null, firstDrawMissingReason: 'discard-me', firstEventDrawMs: false, lastEventDrawMs: -1, firstDrawLastEventMs: '1' },
  ]);
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST',
    body: JSON.stringify({ ts: now, app: 'orbiflow', deviceId: 'wheel', frames: 763, skips: 5, trace }),
  })).json();
  const url = '/api/episodes/' + ids[0];
  const { trace: saved } = await (await callApi(worker, env, url)).json();
  for (const op of ['wheel', 'zoom']) {
    const [full, late, hidden, early, invalid] = saved.filter(s => s.op === op);
    assert.deepEqual([full.ms, full.actualMs, full.firstEventDrawMs, full.firstDrawLastEventMs, full.lastEventDrawMs], [7, 59, 7, 0, 12.5]);
    assert.equal(full.firstDrawMissingReason, undefined);
    assert.equal(late.firstEventDrawMs, 0);
    assert.equal(late.lastEventDrawMs, null);
    assert.equal(hidden.firstEventDrawMs, null);
    assert.equal(hidden.firstDrawMissingReason, 'backgrounded-before-draw');
    assert.equal(early.firstDrawMissingReason, 'no-draw-before-flush');
    for (const k of ['firstDrawMissingReason', 'lastEventDrawMs', 'firstDrawLastEventMs', 'firstEventDrawMs']) assert.equal(invalid[k], undefined);
  }
  const md = await (await callApi(worker, env, url + '?format=md')).text();
  assert.equal(md.match(/first event to dispatch 7 ms, first event to camera submission 59 ms, first dispatch to draw 7 ms, latest dispatch to first draw 0 ms, final dispatch to draw 12\.5 ms/g)?.length, 2);
  assert.match(md, /first dispatch to draw 0 ms, final draw unmeasured/);
  assert.match(md, /first draw unmeasured/);
  assert.doesNotMatch(md, /null ?ms|discard-me/);
});

test('pan-drift wheel and zoom paths retain ordered signed deltas and totals or fall back to the step', async () => {
  const now = 1796700000000;
  const { worker, env } = makeTestEnv(now);
  const send = async (trace, ts) => {
    const res = await callApi(worker, env, '/api/ingest', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ts, app: 'orbiflow', deviceId: 'path-browser', sig: '*732', print: 'jets', kind: 'H',
        chart: 'disc', frames: 90, skips: 0, primaryAction: 'wheel', trace }),
    });
    assert.equal(res.status, 200);
    const { ids } = await res.json();
    return (await (await callApi(worker, env, '/api/episodes/' + ids[0])).json()).trace;
  };
  const full = { op: 'wheel', t: 300, dt: 32, events: 4, dx: -2, dy: 3, deltaMode: 1,
    wheelPath: [[0, 2, 0], [10, 0.25, 2], [10, -0.25, 1], [32, -4, 0]] };
  const folded = { ...full, op: 'zoom', events: 6, wheelTruncated: true };
  const omitted = { ...full, wheelPath: undefined, wheelTruncated: true };
  const malformed = [
    { ...full, wheelPath: [[0, -2, 3], [32, 0, 0]] },
    { ...full, wheelPath: [[0, 2, 0], [17, 0, 2], [10, 0, 1], [32, -4, 0]] },
    { ...full, wheelPath: [[0, 2, 0], [10, 0, 2], [10, 0, 1], [31, -4, 0]] },
    { ...full, wheelPath: [[0, 2, 0], [10, '0', 2], [10, 0, 1], [32, -4, 0]] },
    { ...full, events: 3 }, { ...full, dy: 10 }, { ...full, op: 'drag' },
    { ...full, wheelTruncated: true }, { ...full, wheelTruncated: 'false' }, { ...full, wheelPath: Array(65).fill([0, 0, 0]) },
  ];
  const [a, b, c, ...rest] = await send([full, folded, omitted, ...malformed], now - 1000);
  assert.deepEqual(a, full);
  assert.deepEqual(b, folded);
  assert.equal(c.wheelTruncated, true);
  assert.equal(c.wheelPath, undefined);
  assert.equal(rest.length, malformed.length);
  for (const step of rest) {
    assert.equal(step.wheelPath, undefined);
    assert.equal(step.wheelTruncated, undefined);
    assert.equal(step.dx, -2);
  }
  const long = { ...full, dt: 63, events: 64, dx: 0, dy: 64, wheelPath: Array.from({ length: 64 }, (_, i) => [i, 0, 1]) };
  const limited = await send(Array(4).fill(long), now - 2000);
  assert.equal(limited.filter(t => t.wheelPath).length, 3);
  assert.equal(limited[3].wheelTruncated, true);
  const bursts = [134, 27, 22].map(n => ({ ...full, dt: n - 1, events: n, dx: 0, dy: n,
    wheelPath: Array.from({ length: n }, (_, i) => [i, 0, 1]) }));
  assert.deepEqual(await send(bursts, now - 3000), bursts);
});

test('paired touch traces preserve one timed gesture in the episode, reader and export, without raw pointer IDs', async () => {
  const { worker, env, now } = makeTestEnv();
  const left = { op: 'drag', ptr: 'touch', t: 100, dt: 80, touchPair: 7, touchSlot: 0, ms: 0, actualMs: 16.25,
    x0: 0.3, y0: 0.45, x1: 0.1, y1: 0.5, touchPath: [[0, 0.3, 0.45], [37, 0.21, 0.48], [80, 0.1, 0.5]] };
  const right = { op: 'drag', ptr: 'touch', target: 'pattern', t: 120, dt: 45, touchPair: 7, touchSlot: 1,
    x0: 0.7, y0: 0.45, x1: 0.92, y1: 0.5, touchPath: [[0, 0.7, 0.45], [45, 0.92, 0.5]], cancelled: true };
  const zoom = { op: 'zoom-pinch', t: 132, dt: 30, touchPair: 7, from: 1, to: 2, x: 0.5, y: 0.5 };
  const trace = [
    { ...zoom, touchSlot: 0, touchPath: left.touchPath, cancelled: true },
    { ...right, pointerId: 98765, id: 'private', note: 'private', tiltX: 45 },
    { ...left, pressure: 1, label: 'private', deviceId: 'private' },
  ];
  const response = await callApi(worker, env, '/api/ingest', { method: 'POST',
    body: JSON.stringify({ ts: now - 1000, deviceId: 'touch-test', app: 'orbiflow', sig: '*238',
      chart: 'disc', print: 'jets', frames: 60, skips: 1, primaryAction: 'drag', trace }) });
  assert.equal(response.status, 200);
  const { ids: [id] } = await response.json();
  const read = async path => (await callApi(worker, env, path)).json();
  const ep = await read('/api/episodes/' + id);
  assert.deepEqual(ep.trace, [zoom, right, left]);
  assert.equal((await read('/api/swipes')).total, 0);
  assert.deepEqual((await read('/api/export?format=json')).episodes[0].trace, ep.trace);
  const steps = ep.reproSteps.filter(s => s.includes('Touch pair'));
  assert.equal(steps.length, 1);
  assert.match(steps[0], /Touch pair 7.*finger 1.*3 path samples.*dispatch 0 ms.*camera submission 16\.25 ms.*finger 2.*2 path samples, cancelled.*zoom-pinch summary/);
  assert.doesNotMatch(ep.reproSteps.join(' '), /Drag pattern|incomplete pair|private/);
  const brief = await (await callApi(worker, env, '/api/episodes/' + id + '?format=md')).text();
  assert.ok(brief.includes(steps[0]));
  const agent = await read('/agent.json');
  assert.match(agent.service.metricDefinitions['trace.touchPath'], /cancellation/);
  assert.deepEqual(agent.recentSkippedEpisodes[0].trace, ep.trace);
});

test('paired touch paths require two overlapping complete contacts and share the 224 point episode limit', async () => {
  const { worker, env, now } = makeTestEnv();
  const contact = (touchPair, touchSlot, n = 3) => ({
    op: 'drag', ptr: 'touch', touchPair, touchSlot, t: 10, dt: n - 1,
    touchPath: Array.from({ length: n }, (_, i) => [i, touchSlot, 0.5]),
  });
  let ts = now;
  const send = async trace => {
    const res = await callApi(worker, env, '/api/ingest', { method: 'POST',
      body: JSON.stringify({ ts: ts -= 1000, deviceId: 'touch-test', app: 'orbiflow',
        sig: '238', chart: 'disc', print: 'jets', frames: 60, skips: 0, primaryAction: 'turn', trace }) });
    assert.equal(res.status, 200, res.ok ? '' : await res.clone().text());
    const { ids: [id] } = await res.json();
    return (await callApi(worker, env, '/api/episodes/' + id)).json();
  };
  const malformed = [
    { touchPath: [[0, 0, 0], [1, 0, 0]] }, { touchPath: [[0, 0, 0], [2, 1, 1, 99]] },
    { touchPath: [[0, 0, 0], [2, 0, 1], [1, 0, 0], [2, 0, 0]] },
    { touchPath: [[0, 0, 0], [2, 1.1, 1]] }, { touchPath: [[0, 0, 0], [2, '1', 1]] },
    { touchPath: undefined }, { t: '10' }, { t: 12 }, { touchSlot: 0 }, { touchSlot: 3 },
  ];
  const pairs = malformed.flatMap((bad, i) => [contact(i + 1, 0), { ...contact(i + 1, 1), ...bad }]);
  const partial = await send([...pairs, contact(55, 1)]);
  assert.ok(partial.trace.every(s => s.touchPair && !s.touchPath));
  assert.equal(partial.trace.at(-2).touchSlot, undefined);
  assert.match(partial.reproSteps.join(' '), /Touch pair 55.*missing path.*1\/2 contacts recorded.*incomplete pair, no replay/);
  const invalid = await send([{ ptr: 'pen' }, { target: 'surface' }, { op: 'paint' }, { touchPair: 0 },
    { touchPair: '1' }, { touchPair: 1.1 }, { touchPair: 1000001 }].map(bad => ({ ...contact(1, 1), ...bad })));
  for (const s of invalid.trace) assert.ok(!('touchPair' in s || 'touchSlot' in s || 'touchPath' in s));
  const over = await send([contact(1, 0, 110), contact(1, 1, 110), contact(2, 0), contact(2, 1),
    contact(1000000, 0, 2), contact(1000000, 1, 2)]);
  assert.deepEqual(over.trace.map(s => s.touchPath?.length), [110, 110, undefined, undefined, 2, 2]);
  assert.deepEqual(over.trace.map(s => s.touchPair), [1, 1, 2, 2, 1000000, 1000000]);
});

test('compact SQLite episodes retain final-second skip counts without exposing skip events', async () => {
  const { worker, env, now } = makeTestEnv();
  // A legacy entry is one skip regardless of refresh count. New entries
  // carry a charge n, distinct from lost time and the number of refreshes.
  const events = [
    { tRelMs: 1999, n: 2, lost: 2 },
    { tRelMs: 2000, n: 3, lost: 2.75, refreshes: 8, cause: 'full-event-only' },
    { tRelMs: 2400, n: 0, lost: 0.1 },
    { tRelMs: 3000, refreshes: 9 },
    { tRelMs: 3001, n: 2, lost: 2 },
  ];
  const cases = [
    [{ reason: 'hidden' }, 4],
    [{ reason: 'pagehide', diagnostics: { ui: { focused: false } } }, 4],
    [{ reason: 'manual', diagnostics: { ui: { hidden: true } } }, 4],
    [{ reason: 'manual', diagnostics: { ui: { focused: false } } }, 0],
    [{ reason: 'pagehide', durationMs: 400, skipEvents: [{ tRelMs: 0, n: 2, lost: 1.5 }] }, 2],
    [{ reason: 'hidden', durationMs: 0, skipEvents: [{ tRelMs: 0 }] }, 0],
    [{ reason: 'hidden', skipEvents: [{ tRelMs: 3001 }, { tRelMs: 1999 }] }, 0],
    [{ reason: 'pagehide', skipEvents: [] }, 0],
    [{ reason: 'pagehide', durationMs: 700, skipEvents: [
      { clockMs: 18, primaryCause: 'clock' }, { tRelMs: -1 }, { tRelMs: ' ' }, { tRelMs: false },
      { tRelMs: 'bad' }, { tRelMs: null }, { t: '0' },
    ] }, 1],
  ];
  const episodes = cases.map(([fields], i) => ({
    app: 'orbiflow', deviceId: 'test-tail', sealId: 'tail-' + i, sig: '442', print: 'scrolls',
    chart: 'plane', kind: 'E', ts: now - 10000 + i * 1000, durationMs: 3000,
    frames: 180, skips: 8, primaryAction: 'drag', skipEvents: events, ...fields,
  }));
  const ingest = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) });
  assert.equal(ingest.status, 200);
  const { ids } = await ingest.json();
  assert.equal(ids.length, cases.length);
  const list = await callApi(worker, env, '/api/episodes?compact=1');
  assert.equal(list.status, 200);
  const compact = new Map((await list.json()).episodes.map(e => [e.id, e]));
  for (const [i, id] of ids.entries()) {
    const full = await (await callApi(worker, env, '/api/episodes/' + id)).json();
    const row = compact.get(id), expected = cases[i][1];
    assert.ok(Array.isArray(full.skipEvents));
    assert.equal(slim(full, {}).tailSkips, expected, 'full ' + i);
    assert.equal(row.tailSkips, expected || undefined, 'compact ' + i);
    assert.equal(slim(row, {}).tailSkips, expected, 'daily compact ' + i);
    assert.equal(row.skips, 8, 'preserve the original total');
    if (full.durationMs === 700) {
      assert.equal(full.skipEvents.length, 7);
      assert.ok(full.skipEvents.slice(0, 6).every(ev => ev.tRelMs === undefined));
      const md = await (await callApi(worker, env, '/api/episodes/' + id + '?format=md')).text();
      assert.match(md, /\| unknown \| - \| 18 \|/);
    }
    assert.equal('skipEvents' in row, false);
    assert.doesNotMatch(JSON.stringify(row), /full-event-only|skip_events_json/);
  }
});

test('compact SQLite episodes retain drag timing and dispatch without traces', async () => {
  const { worker, env, now } = makeTestEnv();
  const drag = { op: 'drag', ptr: 'mouse', t: 10, dt: 200, x0: 0.1234, y0: 0.4, x1: 0.5678, y1: 0.4,
    pointerId: 91733, label: 'full-trace-only' };
  const move = { op: 'pointer-motion', kind: 'drag', target: 'pattern', ptr: 'mouse', events: 4, t: 215, dt: 45 };
  const carried = { ...move, events: 0, dt: 0, actualMs: 84, ms: 0 };
  const cases = [
    // Keep the dispatch delay from the longest response, not the largest delay.
    [[{ ...drag, actualMs: 24, ms: 20 }, { ...move, actualMs: 49.5, ms: 7 }, carried],
      { dragInputs: ['mouse'], dragSubmitMs: { mouse: 49.5 }, dragDispatchMs: { mouse: 7 },
        dragResponseOnlyMs: { mouse: 84 }, dragResponseOnlyDispatchMs: { mouse: 0 } }],
    [[{ ...carried, ptr: 'touch', ms: 4 }], { dragResponseOnlyMs: { touch: 84 }, dragResponseOnlyDispatchMs: { touch: 4 } }],
    [[{ ...drag, cancelled: true, flick: true, actualMs: 88, ms: 35 },
      { ...move, cancelled: true, actualMs: 50, ms: 3 }], {}],
    [[{ ...drag, x1: drag.x0 }], {}],
    [[{ ...drag, ptr: 'pen' }], { dragInputs: ['pen'] }],
    [[{ ...drag, ptr: 'unknown' }, { ...move, kind: 'paint' }, { ...move, kind: 'surface-drag', target: 'surface' }], {}],
    [[{ ...drag, actualMs: 21, ms: 11 }, { ...move, actualMs: 42 }, { ...carried, ms: 85 }],
      { dragInputs: ['mouse'], dragSubmitMs: { mouse: 42 }, dragResponseOnlyMs: { mouse: 84 } }],
    [[{ ...drag, ptr: 'touch', actualMs: 30, ms: 6 }, { ...move, ptr: 'pen', actualMs: 19, ms: 20 }],
      { dragInputs: ['touch', 'pen'], dragSubmitMs: { touch: 30, pen: 19 }, dragDispatchMs: { touch: 6 } }],
  ];
  const episodes = cases.map(([trace], i) => ({
    app: 'orbiflow', deviceId: 'test-compact-drag', sealId: 'drag-' + i, sig: '642', print: 'jets',
    chart: 'disc', kind: 'H', ts: now - 10000 + i * 1000, frames: 90, skips: 0, primaryAction: 'drag', trace,
  }));
  const ingest = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) });
  assert.equal(ingest.status, 200);
  const { ids } = await ingest.json();
  assert.equal(ids.length, cases.length);
  // Both endpoints use rowToEpisode. The compact list also exercises
  // COMPACT_EPISODE_SELECT under the adapter's D1 column limit.
  const list = await callApi(worker, env, '/api/episodes?compact=1');
  assert.equal(list.status, 200);
  const compact = new Map((await list.json()).episodes.map(e => [e.id, e]));
  const fields = ['dragInputs', 'dragSubmitMs', 'dragDispatchMs', 'dragResponseOnlyMs', 'dragResponseOnlyDispatchMs'];
  const pick = e => Object.fromEntries(fields.filter(k => k in e).map(k => [k, e[k]]));
  for (const [i, id] of ids.entries()) {
    const full = await (await callApi(worker, env, '/api/episodes/' + id)).json();
    const row = compact.get(id);
    assert.ok(row);
    assert.deepEqual(pick(slim(full, {})), cases[i][1], 'full ' + i);
    for (const step of full.trace.filter(s => s.cancelled)) assert.ok(!step.flick);
    assert.deepEqual(pick(row), cases[i][1], 'compact ' + i);
    assert.deepEqual(pick(slim(row, {})), cases[i][1], 'daily compact ' + i);
    assert.doesNotMatch(JSON.stringify(row), /"(?:trace|pointerId|ptr|x0|y0|x1|y1|touchPath)":|full-trace-only/);
  }
});

test('compact SQLite episodes keep wheel and zoom timing without paths or coordinates', async () => {
  const { sqlite, worker, env, now } = makeTestEnv();
  // Exercise each selector independently, both panes, and the existing drag
  // slot on a mixed recording. A legacy trace may be malformed JSON.
  const pan = { op: 'wheel', kind: 'pad', routed: 'pan', t: 100, dt: 78, events: 3,
    x: 0.1234, y: 0.5678, dx: 0, dy: 10, wheelPath: [[0, 0, 3], [18, 0, 3], [78, 0, 4]],
    label: 'wheel-trace-only', maxGapMs: 60, gapAtMs: 78, gapEventMs: 16, gapDispatchMs: 45,
    firstEventDrawMs: 7, lastEventDrawMs: 11, ms: 52, actualMs: 59 };
  const zoom = { ...pan, op: 'zoom', routed: 'zoom', t: 300, target: 'surface',
    firstEventDrawMs: 0, gapEventMs: 60, gapDispatchMs: 0 };
  delete zoom.ms;
  delete zoom.actualMs;
  const drag = { op: 'drag', t: 500, dt: 40, x0: 0.2, y0: 0.3, x1: 0.4, y1: 0.5,
    ptr: 'mouse', actualMs: 28, ms: 5 };
  const traces = [[pan], [zoom], [pan, zoom, drag], [{ op: 'other', label: 'wheel' }], []];
  const episodes = traces.map((trace, i) => ({
    app: 'orbiflow', deviceId: 'test-compact-wheel', sealId: 'batch-' + i, sig: '2*32', print: 'jets',
    chart: 'disc', kind: 'H', ts: now - 10000 + i * 1000, durationMs: 1000, frames: 60, skips: 0, trace,
  }));
  const ingest = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) });
  assert.equal(ingest.status, 200);
  const { ids } = await ingest.json();
  assert.equal(ids.length, traces.length);
  sqlite.prepare('UPDATE episodes SET trace_json = ? WHERE id = ?').run('[{"op":"zoom"', ids.at(-1));
  // The adapter enforces the D1 statement size and result column limits.
  const list = await callApi(worker, env, '/api/episodes?compact=1');
  assert.equal(list.status, 200);
  const compact = new Map((await list.json()).episodes.map(e => [e.id, e]));
  for (const [i, id] of ids.entries()) {
    const row = compact.get(id);
    const full = await (await callApi(worker, env, '/api/episodes/' + id)).json();
    assert.deepEqual(row.wheelTiming, wheelEvidence(full).wheelTiming, 'full ' + i);
    assert.deepEqual(slim(row, {}).wheelTiming, row.wheelTiming, 'daily compact ' + i);
    assert.deepEqual(slim(full, {}).wheelTiming, row.wheelTiming, 'daily full ' + i);
    assert.doesNotMatch(JSON.stringify(row), /"(?:trace|wheelPath|dx|dy|x|y|x0|y0|x1|y1|compact_evidence_json|trace_json)":|wheel-trace-only/);
    if (i >= 3) {
      assert.equal(row.wheelTiming, undefined);
      continue;
    }
    assert.ok(full.trace[0].wheelPath, 'path is present on full read');
    assert.equal(row.wheelTiming.length, i === 2 ? 2 : 1);
    for (const step of traces[i].filter(s => s !== drag)) {
      const sample = row.wheelTiming.find(s => s.target === (step.target ?? 'pattern') && s.route === step.routed);
      assert.equal(sample.batches, 1);
      assert.equal(sample.events, 3);
      assert.equal(sample.gap.maxGapMs, 60);
      assert.equal(sample.gap.gapEventMs, step.gapEventMs);
      assert.equal(sample.gap.gapDispatchMs, step.gapDispatchMs);
      assert.equal(sample.draw.firstEventDrawMs, step.firstEventDrawMs);
      if (step === pan) assert.deepEqual([sample.start.ms, sample.start.actualMs], [52, 59]);
    }
    assert.deepEqual(row.dragSubmitMs, i === 2 ? { mouse: 28 } : undefined);
  }
});

test('pointer-motion observations retain report timing without creating replay steps or swipes', async () => {
  const now = 1796700000000;
  const { worker, env } = makeTestEnv(now);
  const movement = { op: 'pointer-motion', t: 250, dt: 4950, kind: 'drag', target: 'pattern',
    ptr: 'mouse', events: 52, ms: 0, actualMs: 17.5 };
  const late = { ...movement, t: 0, dt: 0, events: 0, ms: 2, actualMs: 31 };
  const paint = { op: 'pointer-motion', t: 160, dt: 510, kind: 'paint', target: 'pattern', events: 3, ptr: 'pen' };
  const surface = { ...paint, kind: 'surface-drag', target: 'surface', ptr: 'touch' };
  const unknown = { op: 'pointer-motion', t: 200, dt: 0, events: 1, kind: 'drag', target: 'pattern' };
  const drag = { op: 'drag', t: 310, dt: 480, x0: 0.1, y0: 0.5, x1: 0.7, y1: 0.5, ptr: 'mouse' };
  const reports = [
    { trace: [{ ...movement, pointerId: 35, x0: 0.1, x1: 0.8, label: 'discard' }] },
    { trace: [late, { ...late, actualMs: null }], swipes: [late] },
    { trace: [paint, surface, { ...unknown, ptr: 'other' }, drag] },
  ];
  const response = await callApi(worker, env, '/api/ingest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodes: reports.map((r, i) => ({
      ...r, app: 'orbiflow', deviceId: 'test-pointer', sig: '642', print: 'jets', kind: 'H', chart: 'disc',
      ts: now - 10000 + 1000 * i, frames: 90, skips: 0, primaryAction: 'drag', actions: ['drag'],
    })) }),
  });
  assert.equal(response.status, 200);
  const { ids } = await response.json();
  const load = async path => (await callApi(worker, env, path)).json();
  const [first, second, mixed] = await Promise.all(ids.map(id => load('/api/episodes/' + id)));
  assert.deepEqual(first.trace, [movement]);
  assert.deepEqual(second.trace, [late]);
  assert.deepEqual(mixed.trace, [paint, surface, unknown, drag]);
  for (const ep of [first, second, mixed]) assert.doesNotMatch(ep.reproSteps.join(' '), /pointer-motion|Perform actions/);
  assert.match(mixed.reproSteps.join(' '), /Drag pattern from/);
  const swipes = await load('/api/swipes');
  assert.equal(swipes.total, 1);
  assert.equal(swipes.swipes[0].op, 'drag');
  const md = async id => (await callApi(worker, env, '/api/episodes/' + id + '?format=md')).text();
  assert.match(await md(first.id), /Partial pointer motion.*no replay.*mouse drag.*52 moves over 4950 ms.*dispatch 0 ms.*camera submission 17.5 ms/);
  assert.match(await md(second.id), /0 moves.*camera submission 31 ms/);
  assert.match(await md(mixed.id), /unknown pointer drag on pattern · 1 move over 0 ms/);
});

test('anomaly bursts keep independent gestures and outbox windows, deduplicating only retries and idle repeats', async () => {
  const { now, env } = makeTestEnv();
  const worker = createWorkerHandler({ now: () => now, burstDedupeMs: 45000 });
  const post = async episodes => (await callApi(worker, env, '/api/ingest',
    { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  const base = { ts: now - 5000, deviceId: 'display', sessionId: 'tab', app: 'orbiflow', buildId: 'abcdef0',
    sig: '*732', print: 'jets', chart: 'disc', frames: 90, reason: 'burst', skips: 0,
    anomalies: [{ kind: 'pan-drift', source: 'wheel', driftPx: 3 }] };
  const gesture = { ...base, actions: ['wheel'], primaryAction: 'wheel' };
  const seals = [{ ...gesture, sealId: 'tab_a' }, { ...gesture, sealId: 'tab_b' },
    { ...gesture, ts: now - 3000, sealId: 'tab_c', anomalies: [{ ...base.anomalies[0], driftPx: 19 }] },
    { ...gesture, deviceId: 'other', sealId: 'tab_b' }];
  const batch = await post([...seals, seals[0]]);
  assert.equal(batch.inserted, 4);
  assert.equal(batch.deduplicated, 1);
  // '_' in a seal must be matched literally even if a lookalike is in the database.
  assert.equal((await post([{ ...gesture, sealId: 'tabXa' }])).inserted, 1);
  assert.equal((await post([{ ...gesture, sealId: 'tab%' }])).inserted, 1);
  assert.equal((await post(seals)).deduplicated, 4);
  assert.equal((await post([gesture, { ...gesture, ts: now }])).inserted, 2);
  const stale = { ...base, anomalies: [{ kind: 'viewport-clip', pane: 'cut', edge: 'right', offsetPx: 8 }] };
  const legacy = [stale, { ...stale, ts: now - 61000 }, { ...stale, app: 'cut' }, { ...stale, buildId: 'abcdef1' },
    { ...stale, anomalies: [{ ...stale.anomalies[0], offsetPx: 50 }] }, { ...stale, zoom: 2 }];
  assert.equal((await post(legacy)).inserted, legacy.length);
});

test('concurrent delivery of the same seal counts its device totals, swipes and alerts once', async () => {
  const { now, sqlite, worker, env, DB } = makeTestEnv();
  const original = DB.batch;
  let interleave = true;
  let competing;
  const post = async episodes => (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  const base = { ts: now - 800, deviceId: 'mobile', sessionId: 'one', sealId: 'first',
    frames: 30, skips: 3, pops: 1, sig: '3333', chart: 'disc', print: 'jets',
    anomalies: [{ kind: 'motion-cadence-jerk', mode: 'coast' }],
    swipes: [{ op: 'drag', target: 'pattern', t: 5, dt: 90, x0: 0.1, y0: 0.25, x1: 0.6, y1: 0.7, dist: 0.7 }] };
  // A second request commits after the first has prepared its statements.
  DB.batch = async statements => {
    if (interleave) {
      interleave = false;
      competing = await post([base]);
    }
    return original(statements);
  };
  const mixed = await post([base, { ...base, ts: now, sealId: 'second', skips: 7 }, { ...base, sealId: 'three' }]);
  assert.equal(competing.inserted, 1);
  assert.equal(mixed.inserted, 2);
  assert.equal(mixed.deduplicated, 1);
  assert.equal(mixed.swipesInserted, 2);
  assert.deepEqual(new Set([...competing.ids, ...mixed.ids]).size, 3);
  assert.equal((await post([base])).inserted, 0);
  const d = sqlite.prepare('SELECT * FROM devices WHERE device_id = ?').get('mobile');
  assert.deepEqual([d.episode_count, d.total_skips, d.total_pops, d.first_seen, d.last_seen], [3, 13, 3, now - 800, now]);
  const rows = sqlite.prepare('SELECT e.id, e.anomaly_count, COUNT(s.episode_id) AS n FROM episodes e LEFT JOIN swipes s ON s.episode_id=e.id GROUP BY e.id').all();
  assert.deepEqual(rows.map(e => [e.anomaly_count, e.n]), [[1, 1], [1, 1], [1, 1]]);
});

test('a failed write cannot claim a burst that the browser will retry', async () => {
  const { DB, now, env } = makeTestEnv();
  const worker = createWorkerHandler({ now: () => now, burstDedupeMs: 45000 });
  const post = async env => callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({
    ts: now, deviceId: 'device', sessionId: 'tab', reason: 'burst', frames: 20, skips: 0,
    anomalies: [{ kind: 'surface-faceting', handleErrorPx: 4 }],
  }) });
  assert.equal((await post({ DB: { ...DB, async batch() { throw new Error('temporary failure'); } } })).status, 500);
  assert.equal((await (await post(env)).json()).inserted, 1);
  assert.equal((await (await post(env)).json()).deduplicated, 1);
});

test('window ghost counts and lost detail round trip, including sampled zero and absent legacy readings', async () => {
  const { worker, env, now } = makeTestEnv();
  const cases = [{ ghostFrames: 3, ghostSamples: 10, ghostLostDetail: true }, { ghostFrames: 0, ghostSamples: 8 },
    {}, { ghostFrames: 1, ghostSamples: 2 }, { ghostFrames: 0, ghostSamples: 0 }];
  const episodes = cases.map((fields, i) => ({
    ts: now - i, deviceId: 'test', frames: 20, skips: 0,
    ...(i >= 3 ? { fidelity: fields } : fields),
  }));
  episodes.push({ deviceId: 'test', frames: 20, skips: 0,
    ghostFrames: 'unknown', ghostSamples: null, ghostLostDetail: 'yes', fidelity: { ghost: { ghostFrames: 99 } } });
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, 6);
  const { episodes: stored } = await (await callApi(worker, env, '/api/export?format=json')).json();
  const { episodes: rows } = await (await callApi(worker, env, '/api/episodes?compact=1')).json();
  for (const [i, id] of ids.entries()) {
    const detail = await (await callApi(worker, env, '/api/episodes/' + id)).json();
    const summary = rows.find(e => e.id === id);
    for (const key of ['ghostFrames', 'ghostSamples', 'ghostLostDetail']) {
      assert.equal(summary[key], cases[i]?.[key], 'compact ' + key + ' in row ' + i);
      assert.equal(detail[key], cases[i]?.[key], 'full ' + key + ' in row ' + i);
    }
    for (const ep of [detail, stored.find(e => e.id === id)]) {
      for (const key of ['ghostFrames', 'ghostSamples', 'ghostLostDetail']) {
        assert.equal(ep.fidelity[key], cases[i]?.[key], key + ' in row ' + i);
      }
    }
  }
});

test('generator marks require a complete, bounded subset of episode ghost samples', () => {
  const counts = { samples: 12, drawn: 8, empty: 2, sharp: 4, exposed: 3, ghostFrames: 2 };
  const totals = { ghostSamples: 12, ghostFrames: 2 };
  assert.deepEqual(sanitizeGeneratorMarks({ ...counts, extra: 'discard' }, totals), counts);
  for (const field of Object.keys(counts)) {
    for (const invalid of [undefined, null, false, '0', -1, 0.5, 10000001]) {
      assert.equal(sanitizeGeneratorMarks({ ...counts, [field]: invalid }, totals), null, field + ' = ' + invalid);
    }
  }
  for (const patch of [{ samples: 13 }, { empty: 5 }, { exposed: 5 }, { sharp: 1 }, { ghostFrames: 3 }]) {
    assert.equal(sanitizeGeneratorMarks({ ...counts, ...patch }, totals), null, JSON.stringify(patch));
  }
  const none = { samples: 0, drawn: 0, empty: 0, sharp: 0, exposed: 0, ghostFrames: 0 };
  assert.equal(sanitizeGeneratorMarks(none, totals), null);
  assert.equal(sanitizeGeneratorMarks(counts, { ghostSamples: 12 }), null);
  assert.equal(sanitizeGeneratorMarks(counts, { ghostFrames: 2 }), null);
  const limit = { ...none, samples: 10000000 };
  assert.deepEqual(sanitizeGeneratorMarks(limit, { ghostSamples: limit.samples, ghostFrames: 0 }), limit);
});

test('only measured empty generator commands surface in Issues, even on old rows', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const marks = { samples: 4, drawn: 1, empty: 1, sharp: 0, exposed: 1, ghostFrames: 0 };
  const counters = { ghostFrames: 0, ghostSamples: 4 };
  const readings = [{}, { empty: 0 }, { empty: 4 }, { sharp: 1 }, { ghostFrames: 1 },
    { samples: 5 }, { empty: '1' }, { empty: true }, { empty: -1 }, {}];
  const episodes = readings.map((_, i) => ({ ts: now - i, deviceId: 'generator', skips: 0, frames: i === readings.length - 1 ? 0 : 4 }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  const update = sqlite.prepare('UPDATE episodes SET fidelity_json = ? WHERE id = ?');
  readings.forEach((m, i) => update.run(JSON.stringify({ ...counters, generatorMarks: { ...marks, ...m } }), ids[i]));
  const read = async path => (await callApi(worker, env, path)).json();
  const { episodes: list } = await read('/api/episodes?onlyIssues=1');
  assert.deepEqual(list.map(e => e.id), [ids[0]]);
  const report = await read('/agent.json');
  assert.deepEqual(report.recentIssueEpisodes.map(e => e.id), [ids[0]]);
  assert.deepEqual(report.recentVisualEpisodes.map(e => e.id), [ids[0]]);
  assert.equal(report.recentAnomalyEpisodes.length, 0);
  const md = await (await callApi(worker, env, '/api/export?format=md')).text();
  assert.equal(md.match(/motion samples without generator draw commands/g)?.length, 1);
});

test('generator marks keep sharp, exposed, empty and unknown samples separate across collector reads and reports', async () => {
  const { worker, env, now } = makeTestEnv();
  const marks = { samples: 12, drawn: 8, empty: 2, sharp: 4, exposed: 3, ghostFrames: 2 };
  const empty = { samples: 7, drawn: 0, empty: 7, sharp: 0, exposed: 0, ghostFrames: 0 };
  const cases = [
    { ghostSamples: 20, ghostFrames: 3, generatorMarks: { ...marks, note: 'omit' } },
    { fidelity: { ghostSamples: 7, ghostFrames: 0, generatorMarks: empty } },
    { ghostSamples: 20, ghostFrames: 1, generatorMarks: marks },
    { fidelity: { ghost: { ghostFrames: 3, ghostSamples: 20 }, generatorMarks: marks } },
    { ghostSamples: 20, ghostFrames: 3, diagnostics: { ui: { marksOn: true } },
      anomalies: [{ kind: 'generator-ghosting', source: 'generators' }] },
  ];
  const episodes = cases.map((fields, i) => ({
    ts: now - (i + 1) * 1000, app: 'orbiflow', deviceId: 'test', sig: '*432', print: 'jets',
    chart: 'globe', frames: 32, skips: i === 0 ? 1 : 0, ...fields,
  }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, cases.length);
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  const compact = (await read('/api/episodes?compact=1')).episodes;
  const exported = (await read('/api/export?format=json')).episodes;
  for (const [i, id] of ids.entries()) {
    const expected = [marks, empty][i];
    assert.deepEqual(compact.find(ep => ep.id === id).generatorMarks, expected);
    for (const ep of [await read('/api/episodes/' + id), exported.find(ep => ep.id === id)]) {
      assert.deepEqual(ep.generatorMarks, expected);
      assert.deepEqual(ep.fidelity.generatorMarks, expected);
    }
  }
  const agent = await read('/agent.json');
  assert.deepEqual(agent.recentSkippedEpisodes[0].metrics.generatorMarks, marks);
  const issues = (await read('/api/episodes?onlyIssues=1&compact=1')).episodes;
  assert.deepEqual(issues.find(e => e.id === ids[1])?.generatorMarks, empty);
  assert.ok(!issues.some(e => e.id === ids[2] || e.id === ids[3]));
  assert.deepEqual(agent.recentVisualEpisodes.map(e => e.id), [ids[1]]);
  assert.deepEqual(agent.recentVisualEpisodes[0].metrics.generatorMarks, empty);
  assert.match(await text('/agent.md'), /7 of 7 motion samples without generator draw commands/);
  assert.match(agent.service.metricDefinitions.generatorMarks, /draw commands/);
  for (const path of ['/api/episodes/' + ids[0] + '?format=md', '/agent.md', '/api/export?format=md']) {
    const report = await text(path);
    assert.equal(report.match(/8 with draw commands, 2 without, 2 unknown/g)?.length, 1);
    assert.match(report, /4 sharp over blur, 3 blurred with the picture and 1 without a shutter.*Ghost risk on 2/);
  }
  assert.doesNotMatch(await text('/api/episodes/' + ids[4] + '?format=md'), /Generator marks/);
  const csv = await text('/api/export?format=csv');
  assert.match(csv, /generatorMarks\.samples,generatorMarks\.drawn,generatorMarks\.empty,generatorMarks\.sharp,generatorMarks\.exposed,generatorMarks\.ghostFrames/);
  assert.match(csv, /,12,8,2,4,3,2,/);
  assert.match(csv, /,7,0,7,0,0,0,/);
});

test('shutter counts require one complete window with covered <= moving <= samples', () => {
  for (const bad of [null, undefined, '1', true, 0.5, NaN, Infinity, -1, 10000001]) {
    assert.equal(sanitizeGhostShutter(bad, 0, 10000000), null);
    assert.equal(sanitizeGhostShutter(10, bad, 10), null);
    assert.equal(sanitizeGhostShutter(1, 1, bad), null);
  }
  assert.equal(sanitizeGhostShutter(8, 9, 10), null);
  assert.equal(sanitizeGhostShutter(11, 8, 10), null);
  assert.equal(sanitizeGhostShutter(10000000, 9999999, 10000000).shutterCoveredPct, 99.99999);
  assert.equal(sanitizeGhostShutter(0, 0, 0).shutterCoveredPct, null);
  assert.equal(sanitizeGhostShutter(1, 0, 1).shutterCoveredPct, 0);
  assert.equal(sanitizeGhostShutter(1, 1, 1).shutterCoveredPct, 100);
});

test('ghost alerts retain the flagged exposure while exact shutter counts distinguish one miss, no motion and legacy', async () => {
  const { worker, env, now } = makeTestEnv();
  const sample = { blurSteps: 1.125, blurTaps: 84.5, blurPasses: 2, tentTravel: 102.3, prevTravel: 12.79, leakScore: 0.49 };
  const off = { blurSteps: 0, blurTaps: 0, blurPasses: 0, tentTravel: 0 };
  const anomalies = [
    { kind: 'moderate-ghosting', tRelMs: 19, stepPx: 102, ...sample },
    { kind: 'severe-ghosting', tRelMs: 35, ...off },
    { kind: 'generator-ghosting', tRelMs: 55, blurSteps: 3, blurTaps: 10000000, blurPasses: 6, tentTravel: 10000000 },
    { kind: 'moderate-ghosting', blurSteps: 4, blurTaps: -1, blurPasses: 7, tentTravel: 10000001 },
    { kind: 'severe-ghosting', blurSteps: null, blurTaps: '8', blurPasses: true, tentTravel: [] },
    { kind: 'pan-drift', ...sample },
  ];
  const episodes = [
    { ghostSamples: 230, ghostFrames: 8, ghostMovingFrames: 228, ghostShutterFrames: 227,
      ghostStepPx: 457, shutterCoveredPct: 100, anomalies, skips: 1 },
    { fidelity: { ghostSamples: 2, ghostMovingFrames: 0, ghostShutterFrames: 0 } },
    { ghostSamples: 40, shutterCoveredPct: 100 },
    { ghostSamples: 9, ghostMovingFrames: 8, ghostShutterFrames: 9 },
    { ghostSamples: 9, ghostMovingFrames: 8, fidelity: { ghostShutterFrames: 8 } },
    { fidelity: { ghostSamples: 9, ghostMovingFrames: 8, ghostShutterFrames: 8 } },
  ].map((fields, i) => ({ ts: now - (i + 1) * 1000, app: 'orbiflow', deviceId: 'test',
    sig: '*238', print: 'jets', chart: 'disc', frames: 240, skips: 0, ...fields }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, episodes.length);
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  const compact = (await read('/api/episodes?compact=1')).episodes;
  const full = await read('/api/episodes/' + ids[0]);
  const agent = (await read('/agent.json')).recentSkippedEpisodes[0];
  for (const ep of [compact.find(e => e.id === ids[0]), full, agent]) {
    for (const [i, alert] of ep.anomalies.entries()) {
      for (const k of Object.keys(sample)) assert.equal(alert[k], i < 3 ? anomalies[i][k] : undefined);
    }
  }
  for (const ep of [compact.find(e => e.id === ids[0]), full, full.fidelity, agent.metrics]) {
    assert.equal(ep.ghostMovingFrames, 228);
    assert.equal(ep.ghostShutterFrames, 227);
    assert.equal(ep.shutterCoveredPct, 22700 / 228);
  }
  for (let i = 1; i < ids.length; i++) {
    const detail = await read('/api/episodes/' + ids[i]);
    for (const ep of [compact.find(e => e.id === ids[i]), detail, detail.fidelity]) {
      const expected = i === 1 ? 0 : i === 5 ? 8 : undefined;
      assert.equal(ep.ghostMovingFrames, expected);
      assert.equal(ep.ghostShutterFrames, expected);
      if (i === 1) assert.equal(ep.shutterCoveredPct, null);
    }
  }
  for (const path of ['/api/episodes/' + ids[0] + '?format=md', '/api/export?format=md', '/agent.md']) {
    const report = await text(path);
    assert.match(report, /227\/228 qualifying frames/);
    assert.match(report, /stepPx=102.*blurSteps=1\.125|blurSteps=1\.125.*stepPx=102/);
    assert.match(report, /blurTaps=0.*blurPasses=0.*tentTravel=0/);
  }
  const brief = i => text('/api/episodes/' + ids[i] + '?format=md');
  assert.match(await brief(1), /shutter=no qualifying motion/);
  assert.match(await brief(2), /shutter=unknown/);
  assert.match(await brief(5), /shutter=8\/8 qualifying frames/);
  assert.match(await text('/api/export?format=csv'), /ghostMovingFrames,ghostShutterFrames/);
});

test('brief exits preserve late measurements without turning empty windows or pending work into incidents', async () => {
  const { worker, now, env } = makeTestEnv();
  const timing = presentation => ({ stood: { by: [0, 0, 0, 0, 0], hz: 120, presentation } });
  const meter = { mode: 'on', account: 1, writes: 0 };
  const cut = { checked: 1, jagged: 1, handleEnds: 1, jaggedEnds: 1, maxPx: 1.3 };
  const loadContext = { v: 1, cpuStatus: 'observed', cpuPeak: 'serious' };
  const issues = [
    { diagnostics: { cutBands: cut } },
    { ...timing({ pairs: 1, held: 1 }), diagnostics: { loadContext } },
    timing({ pairs: 1, lost: 1 }),
    { diagnostics: { webkitBegunLate: 1 } },
    { diagnostics: { maxStallMs: 250 } },
    { frameWorkMaxMs: 60 },
  ];
  const measurements = [
    { diagnostics: { cutBands: { ...cut, jagged: 0, jaggedEnds: 0 } } },
    { diagnostics: { skipMeter: { ...meter, carriedWaitMs: 0 } } },
    { diagnostics: { skipMeter: { ...meter, carriedWaitMs: 145 } } },
    timing({ missing: 1, gaps: 1 }),
    { diagnostics: { longTasks: 1 } }, { diagnostics: { jsErrors: 1 } }, { viewSwitchMs: 150 },
  ];
  const empty = [
    {}, { diagnostics: { skipMeter: { ...meter, pendingMs: 45 } } }, timing({ pending: 1 }),
    { diagnostics: { cutBands: { ...cut, checked: 0 }, surfaceAliasQueued: 1, surfaceAliasChecks: 0,
      surfaceAliasRisks: 1, loadContext } }, { diagnostics: { longTasks: 0, maxStallMs: 249 } },
  ];
  for (const reason of ['hidden', 'pagehide']) {
    const episodes = [...issues, ...measurements, ...empty].map((fields, i) => ({
      ts: now - i, deviceId: reason, sig: 'exit' + i, frames: 0, skips: 0, reason, durationMs: 250, ...fields,
    }));
    const result = await (await callApi(worker, env, '/api/ingest', {
      method: 'POST', body: JSON.stringify({ episodes }),
    })).json();
    assert.equal(result.inserted, issues.length + measurements.length, reason);
    assert.equal(result.droppedEmpty, empty.length);
    const read = async path => (await callApi(worker, env, path)).json();
    const list = (await read('/api/episodes?onlyIssues=1&device=' + reason)).episodes;
    assert.deepEqual(list.map(e => e.id), result.ids.slice(0, issues.length));
    assert.ok(list.every(e => !e.skips && !e.pops && !e.anomalyCount));
    const md = await (await callApi(worker, env, '/agent.md')).text();
    assert.ok(md.split('## Recent Slow / Stalled Episodes')[1].split('\n').some(line =>
      line.includes('#' + result.ids[1] + '**') && line.includes('high CPU pressure')));
  }
});

test('hidden and pagehide zero-draw windows carrying a blank probe or ghost evidence are not empty', async () => {
  const { worker, now, env } = makeTestEnv();
  const episodes = ['hidden', 'pagehide'].flatMap(reason =>
    [{ blankFrames: 1, blankProbes: 5, blankFramesMode: 'window-delta' },
      { ghostFrames: 1, ghostSamples: 2 }, { droppedComparisons: 3 }, {}]
      .map(fields => ({ ts: now, reason, deviceId: 'display', frames: 0, skips: 0, ...fields })));
  const result = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(result.inserted, 6);
  assert.equal(result.droppedEmpty, 2);
  const detail = async id => (await callApi(worker, env, '/api/episodes/' + id)).json();
  const blank = await detail(result.ids[0]);
  assert.equal(blank.fidelity.blankProbes, 5);
  assert.equal(blank.blankFrames, 1);
  const gap = await detail(result.ids[2]);
  assert.equal(gap.fidelity.droppedComparisons, 3);
  assert.equal(gap.pops, 0);
  assert.equal(gap.anomalyCount, 0);
  assert.match(await (await callApi(worker, env, '/api/episodes/' + gap.id + '?format=md')).text(), /3 comparisons were lost/);
});

test('detector queries select exact episodes in list, summaries, agent briefs and export, even from cache', async () => {
  const { now, env } = makeTestEnv();
  const worker = createWorkerHandler({ now: () => now, cacheTtlMs: 15000 });
  const read = async path => {
    const res = await callApi(worker, env, path);
    assert.equal(res.status, 200, path + ' ' + (res.ok ? '' : await res.text()));
    return res.json();
  };
  const kinds = ['visual-stall', 'viewport-clip', 'local-figure-pop', 'surface-faceting', 'surface-alias-risk',
    'disc-rim-gap', 'pan-drift', 'cut-band-jagged', 'feature-label-jump', 'zoom-cadence-jerk'];
  const base = { deviceId: 'screen', app: 'orbiflow', sig: '*732', chart: 'disc', print: 'scrolls',
    frames: 100, primaryAction: 'wheel', actions: ['wheel'] };
  const episodes = kinds.map((kind, i) => ({
    ...base, ts: now - 10000 - i, skips: i === 0 ? 1 : 0, anomalies: [{ kind }, { kind }, { kind: 'also-observed' }],
  }));
  episodes.push({ ...base, ts: now - 100, skips: 7, anomalies: [{ kind: 'pan-drift-extra', reason: 'pan-drift' }] });
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, episodes.length);
  for (const [i, kind] of kinds.entries()) {
    const q = '?app=orbiflow&anomalyKind=' + kind;
    const compact = await read('/api/episodes' + q + '&compact=1');
    assert.equal(compact.total, 1, kind);
    assert.equal(compact.episodes[0].id, ids[i]);
    assert.equal(compact.episodes[0].anomalies.length, 3);
    const sum = await read('/api/summary' + q);
    assert.equal(sum.kpis.totalEpisodes, 1);
    assert.equal(sum.byCombo[0].anomalyKinds[kind], 2);
    assert.equal(sum.kpis.anomalyKinds['also-observed'], 1);
    assert.equal(sum.timeline.reduce((s, t) => s + t.episodes, 0), 1);
    const agent = await read('/agent.json' + q);
    assert.equal(agent.kpis.totalEpisodes, 1);
    assert.deepEqual(agent.recentAnomalyEpisodes.map(e => e.id), [ids[i]]);
    const brief = await (await callApi(worker, env, '/agent.md' + q)).text();
    assert.match(brief, /## Recent Anomaly Episodes/);
    const section = brief.split('## Recent Anomaly Episodes')[1].split('\n## ')[0];
    assert.ok(section.includes('#' + ids[i]) && section.includes(kind), kind);
    const out = await read('/api/export' + q + '&format=json');
    assert.equal(out.filters.anomalyKind, kind);
    assert.deepEqual(out.episodes.map(e => e.id), [ids[i]]);
  }
  for (const condition of ['PAN-DRIFT', 'drift', 'pan', 'pan-drift&app=cut', 'pan-drift&device=other',
    'pan-drift&onlySkips=1', 'pan-drift&bucketFrom=' + (now - 500), 'pan-drift%27%20OR%201=1--']) {
    assert.equal((await read('/api/episodes?anomalyKind=' + condition)).total, 0, condition);
  }
  assert.equal((await read('/api/episodes?anomalyKind=visual-stall&device=screen&onlySkips=1')).total, 1);
});

test('episode input peaks survive separately from first draw on full, compact, export and agent reads', async () => {
  const { now, env, sqlite, worker } = makeTestEnv();
  const read = async path => (await callApi(worker, env, path)).json();
  const text = async path => (await callApi(worker, env, path)).text();
  const inputs = [
    { diagnostics: { inputToHandoffMs: 88, inputToShownMs: 137,
      firstDraw: { inputToHandoffMs: 7, inputToShownMs: null } } },
    { diagnostics: { inputToHandoffMs: null, inputToShownMs: 0,
      firstDraw: { inputToHandoffMs: 6, inputToShownMs: 0 } } },
    { inputToHandoverMs: 19, inputToShownMs: 26 },
    { firstDraw: { inputToHandoverMs: 0, inputToShownMs: 10 } },
    { diagnostics: { inputToHandoffMs: 30, firstInteractionToHandoffMs: 4, firstInteractionToShownMs: 8 } },
    { diagnostics: { inputToShownMs: -1, firstDraw: { inputToShownMs: 5 } } },
    {},
    {},
  ];
  const episodes = inputs.map((input, i) => ({
    ts: now - (i + 1) * 1000, app: 'orbiflow', deviceId: 'input-test', sig: '3333',
    chart: 'disc', print: 'jets', skips: 0, frames: 80, ...input,
    ...(i === 0 && { anomalies: [{ kind: 'partial-blank', topBlackFrac: 0.85 }] }),
  }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, inputs.length);
  // Legacy stored row without a top-level field bypasses ingest.
  sqlite.prepare('UPDATE episodes SET diagnostics_json = ? WHERE id = ?')
    .run('{"firstDraw":{"inputToShownMs":32}}', ids[6]);
  const timings = e => [e.inputToHandoffMs, e.inputToShownMs, e.firstDraw?.inputToHandoffMs, e.firstDraw?.inputToShownMs];
  const expected = [
    [88, 137, 7, null], [null, 0, 6, 0], [19, 26, undefined, undefined], [0, 10, 0, 10],
    [30, 8, 4, 8], [undefined, null, undefined, 5], [undefined, 32, undefined, 32],
    [undefined, undefined, undefined, undefined],
  ];
  for (const path of ['/api/episodes', '/api/episodes?compact=1', '/api/export?format=json']) {
    const { episodes: rows } = await read(path);
    const ordered = ids.map(id => rows.find(e => e.id === id));
    assert.deepEqual(ordered.map(timings), expected, path);
    assert.equal(ordered[2].firstDraw, undefined, path);
  }
  const detail = await read('/api/episodes/' + ids[0]);
  assert.deepEqual(timings(detail.diagnostics), expected[0]);
  const agent = (await read('/agent.json?app=orbiflow')).recentAnomalyEpisodes[0];
  assert.deepEqual(timings({ ...agent.metrics, firstDraw: agent.firstDraw }), expected[0]);
  const csv = await text('/api/export?format=csv');
  assert.match(csv, /,inputToHandoffMs,inputToShownMs,firstDraw\.inputToHandoffMs,firstDraw\.inputToShownMs,/);
  assert.match(csv, /,88,137,7,,/);
  assert.match(csv, /,,0,6,0,/);
  for (const path of ['/api/episodes/' + ids[0] + '?format=md', '/agent.md?app=orbiflow', '/api/export?format=md']) {
    assert.match(await text(path), /input to handoff 88 ms, input to shown 137 ms/, path);
  }
});

test('visible panes survive full, compact and export reads independently of the selected tab and drawing', async () => {
  const { now, env, sqlite, worker } = makeTestEnv();
  const read = async path => (await callApi(worker, env, path)).json();
  const states = ['pattern', 'surface', 'both', 'mixed', 'covered', 'unknown'];
  const inputs = [...states, undefined, 'untrusted-pane', null, ['surface']];
  const episodes = inputs.map((visiblePanes, i) => ({
    ts: now - (i + 1) * 1000, deviceId: 'pane-test', app: 'orbiflow', sig: '442', chart: 'plane',
    print: 'scrolls', skips: 0, frames: 60, mode: 'full', reason: 'tab', decomposing: visiblePanes === 'both',
    diagnostics: { visiblePanes, ui: { mainTab: 'surface', full: true },
      ...(i === 0 && { prevView: { visiblePanes: 'surface', surfaceView: 'roman' } }),
      ...(i === 2 && { surfaceView: 'figure' }) },
  }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, inputs.length);
  const stored = sqlite.prepare('SELECT diagnostics_json FROM episodes WHERE id = ?');
  assert.equal(JSON.parse(stored.get(ids[7]).diagnostics_json).visiblePanes, 'unknown');
  // Exercise the SQL projection without another diagnostic key, and
  // validate older data even when it bypassed the current writer.
  const update = sqlite.prepare('UPDATE episodes SET diagnostics_json = ? WHERE id = ?');
  update.run('{"visiblePanes":"mixed"}', ids[3]);
  update.run('{"visiblePanes":"untrusted-pane"}', ids[7]);
  update.run('{"visiblePanes":null}', ids[8]);
  const expected = [...states, undefined, 'unknown', 'unknown', 'unknown'];
  for (const path of ['/api/episodes', '/api/episodes?compact=1', '/api/export?format=json']) {
    const { episodes: rows } = await read(path);
    assert.deepEqual(rows.map(e => e.visiblePanes), expected, path);
    assert.equal(rows[0].ui.mainTab, 'surface');
    assert.equal(rows[2].surfaceView, 'figure');
    assert.equal(rows[2].decomposing, true);
    if (!path.includes('compact')) {
      assert.deepEqual(rows.map(e => e.diagnostics.visiblePanes), expected);
      assert.equal(rows[0].diagnostics.prevView.visiblePanes, 'surface');
    }
  }
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.match(md, /\*\*Visible panes\*\* · pattern/);
});

test('episode viewport and DPR survive a later resize of the same device, with fallback for missing readings', async () => {
  const { now, env, worker } = makeTestEnv();
  const read = async path => (await callApi(worker, env, path)).json();
  const before = { vp: '443x721', dpr: 2.44 }, after = { vp: '1376x894', dpr: 2 };
  const episodes = [before, { dpr: 1 }, { vp: before.vp }, after].map((device, i) => ({
    device, ts: now - (4 - i) * 1000, app: 'orbiflow', deviceId: 'resize-test', sig: '3333',
    print: 'jets', chart: 'disc', skips: 0, frames: 80, diagnostics: { visiblePanes: 'pattern' },
    ...(i === 0 && { anomalies: [{ kind: 'partial-blank', topBlackFrac: 0.85 }] }),
  }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, episodes.length);
  const size = ({ vp, dpr }) => ({ vp, dpr });
  const expected = episodes.map(e => ({ ...after, ...e.device }));
  for (const path of ['/api/episodes', '/api/episodes?compact=1', '/api/export?format=json']) {
    const { episodes: rows } = await read(path);
    const ordered = ids.map(id => rows.find(e => e.id === id));
    assert.deepEqual(ordered.map(size), expected, path);
    if (!path.includes('compact')) assert.deepEqual(ordered.map(e => size(e.device)), expected);
  }
  const detail = await read('/api/episodes/' + ids[0]);
  assert.deepEqual(size(detail.device), before);
  const agent = await read('/agent.json?app=orbiflow');
  assert.deepEqual(size(agent.devices[0]), after);
  assert.deepEqual(size(agent.recentAnomalyEpisodes[0].device), before);
  assert.equal(agent.recentAnomalyEpisodes[0].view.visiblePanes, 'pattern');
  const csv = await (await callApi(worker, env, '/api/export?format=csv')).text();
  assert.match(csv, /,visiblePanes,surfaceView,vp,dpr,/);
  assert.ok(csv.includes(`,pattern,,${before.vp},${before.dpr},`));
  assert.match(await (await callApi(worker, env, '/agent.md?app=orbiflow')).text(), /panes=pattern/);
});

test('a pop without a skip remains in both briefs among newer anomalies, with its own drawing', async () => {
  const { now, env } = makeTestEnv();
  const worker = createWorkerHandler({ now: () => now });
  const base = { deviceId: 'screen', app: 'orbiflow', sig: 'x', chart: 'projdisc', print: 'clocks',
    frames: 80, primaryAction: 'surface-turn', mode: 'surface', skips: 0 };
  const episodes = [{ ...base, ts: now - 20000, diagnostics: { surfaceView: 'boy' },
    popEvents: [{ kind: 'flicker-pop', dL: -0.043, dInk: -0.055, flicker: true }],
    nearMissPops: [{ kind: 'near-miss-only' }] },
    ...Array.from({ length: 12 }, (_, i) => ({ ...base, ts: now - 10 - i,
      anomalies: [{ kind: 'partial-blank', topBlackFrac: 0.85 }], diagnostics: { surfaceView: 'bad?<text>' } }))];
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  const read = async path => (await callApi(worker, env, path)).json();
  const agent = await read('/agent.json?app=orbiflow');
  assert.equal(agent.kpis.totalPops, 1, 'a sample is evidence even without a transmitted counter');
  assert.deepEqual(agent.kpis.popCauses, { 'flicker-pop': 1 });
  assert.deepEqual(agent.recentPoppedEpisodes.map(e => e.id), [ids[0]]);
  assert.equal(agent.recentPoppedEpisodes[0].view.surfaceView, 'boy');
  const compact = await read('/api/episodes?compact=1&app=orbiflow');
  assert.equal(compact.episodes.find(e => e.id === ids[0]).surfaceView, 'boy');
  assert.equal(compact.episodes.find(e => e.id === ids[1]).surfaceView, undefined);
  for (const path of ['/agent.md?app=orbiflow', '/api/export?format=md&app=orbiflow']) {
    const md = await (await callApi(worker, env, path)).text();
    assert.match(md, /## Recent Pop Episodes/);
    assert.ok(md.includes('**#' + ids[0] + '**'));
    assert.match(md, /0 skips\/80f, 1 pop \(rule 1\), 0 anomaly records, drawing=boy/);
    assert.match(md, /dInk=-0\.055/);
    assert.match(md, /topBlackFrac=0\.85/);
    assert.doesNotMatch(md, /near-miss-only|bad\?</);
  }
});

test('compact SQLite viewport evidence survives independent trimming of pop and anomaly samples', async () => {
  const { sqlite, worker, env, now } = makeTestEnv();
  const bottom = { kind: 'viewport-clip', tRelMs: 150, pane: 'pattern', edge: 'bottom', direction: 'overflow',
    source: 'stage', offsetPx: 52, bottomPx: 52, topPx: -52, rightPx: 6 };
  const top = { kind: 'viewport-clip', tRelMs: 150, pane: 'surface', edge: 'top', direction: 'overflow',
    source: 'canvas', offsetPx: 44, topPx: 44, bottomPx: -44 };
  const samples = [
    [[{ ...bottom, x: 12, y: 21, channel: 'pop-only-field' }, { kind: 'local-figure-pop' }], [], 1],
    [[bottom, top], [bottom], 2],
    [[bottom], [bottom, top, { ...bottom, tRelMs: 300 }], 3],
    [[], [top], 1],
    [[{ kind: 'viewport-clip' }], [], 0],
    [[{ kind: 'local-figure-pop' }], [], 0],
    [[], [], 0],
  ];
  const episodes = samples.map(([popEvents, anomalies], i) => ({
    app: 'orbiflow', deviceId: 'test-viewport', sealId: 'clip-' + i, host: 'github-pages',
    sig: 'i*i', chart: 'uhp', print: 'jets', frames: 0, skips: 0, pops: popEvents.length,
    ts: now - 10000 + i * 1000, durationMs: 600, popEvents, anomalies,
  }));
  const ingest = await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) });
  const { ids } = await ingest.json();
  assert.equal(ids.length, samples.length);
  sqlite.prepare('UPDATE episodes SET pop_events_json = ? WHERE id = ?').run('[{"kind":"viewport-clip"', ids.at(-1));
  const list = await callApi(worker, env, '/api/episodes?compact=1');
  assert.equal(list.status, 200);
  const compact = new Map((await list.json()).episodes.map(e => [e.id, e]));
  for (const [i, id] of ids.entries()) {
    const row = compact.get(id);
    const full = await (await callApi(worker, env, '/api/episodes/' + id)).json();
    const clips = slim(row, {}).viewportClips;
    assert.equal(clips?.length ?? 0, samples[i][2], 'count ' + i);
    assert.deepEqual(clips, slim(full, {}).viewportClips, 'full ' + i);
    assert.equal(row.popEvents, undefined);
    assert.doesNotMatch(JSON.stringify(row), /pop-only-field|pop_events_json|compact_evidence_json/);
    if (!i) {
      assert.deepEqual(row.viewportClips, [{ pane: 'pattern', edge: 'bottom', source: 'stage', direction: 'overflow',
        offsetPx: 52, bottomPx: 52, topPx: -52, rightPx: 6 }]);
      assert.deepEqual(row.popCauses, { 'viewport-clip': 1, 'local-figure-pop': 1 });
    }
  }
});

test('pane fits and signed CSS offsets survive HTTP ingest, narrow queries and agent reports', async () => {
  const now = 1797000000000, { worker, env } = makeTestEnv(now);
  const shifted = { tRelMs: 200, kind: 'viewport-clip', pane: 'pattern', source: 'canvas',
    direction: 'overflow', edge: 'bottom', topPx: -52, bottomPx: 52, offsetPx: 52 };
  const episode = { app: 'orbiflow', deviceId: 'viewport-test', ts: now - 500, host: 'github-pages',
    sig: 'i*i', chart: 'uhp', print: 'jets', frames: 42, skips: 0, pops: 1, durationMs: 700,
    diagnostics: { patternViewportFits: 3, surfaceViewportFits: 0,
      surfaceAliasQueued: 5, surfaceAliasChecks: 3, surfaceAliasRisks: 1 }, popEvents: [shifted], anomalies: [shifted] };
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes: [episode, { ...episode, ts: now - 1500,
      diagnostics: { patternViewportFits: false, surfaceViewportFits: -1,
        surfaceAliasQueued: 3, surfaceAliasChecks: 1, surfaceAliasRisks: 2 } }] }),
  })).json();
  const [compact, old] = (await (await callApi(worker, env, '/api/episodes?compact=1')).json()).episodes;
  assert.deepEqual([compact.patternViewportFits, compact.surfaceViewportFits], [3, 0]);
  assert.equal(old.patternViewportFits, undefined);
  assert.equal(old.surfaceViewportFits, undefined);
  assert.deepEqual([compact.surfaceAliasQueued, compact.surfaceAliasChecks, compact.surfaceAliasRisks], [5, 3, 1]);
  assert.equal(old.surfaceAliasQueued, undefined);
  for (const path of ['/api/episodes/' + ids[0] + '?format=md', '/agent.md?app=orbiflow', '/api/export?format=md&app=orbiflow']) {
    const md = await (await callApi(worker, env, path)).text();
    assert.match(md, /[Cc]onfirmed viewport fits.*Pattern 3.*Surface 0/, path);
    assert.match(md, /[Uu]pper outline.*3\/5 crops read · 1 with aliasing risk/, path);
    assert.match(md, /topPx=-52/, path);
    assert.match(md, /bottomPx=52/, path);
    assert.match(md, /direction=overflow/, path);
  }
});

test('a quiet visual issue beats a clean replay of the same view in SQL and exported summaries', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const signals = [
    { diagnostics: { cutBands: { checked: 3, jagged: 2, handleEnds: 2, jaggedEnds: 1, maxPx: 0.37 } } },
    { diagnostics: { surfaceAliasQueued: 4, surfaceAliasChecks: 3, surfaceAliasRisks: 1 } },
    { fidGrade: 'soft', fidWorstGrade: 'sharp' },
    { ghostMax: 0.42 },
    { metricVersion: 2, blankFrames: 1 },
    { ghostFrames: 0, ghostSamples: 2,
      generatorMarks: { samples: 2, drawn: 0, empty: 1, sharp: 0, exposed: 0, ghostFrames: 0 } },
  ];
  const episodes = signals.flatMap((reading, i) => {
    const base = { deviceId: 'fixture', app: 'orbiflow', sig: ['o**', '532', '442', '3333', '222', '432'][i],
      chart: 'disc', print: 'chain', primaryAction: 'drag', frames: 47, skips: 0, pops: 0 };
    return [{ ...base, ...reading, ts: now - 2000 - i }, { ...base, maxShownLateMs: 22, ts: now - 1000 - i }];
  });
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  const sql = await (await callApi(worker, env, '/api/summary?app=orbiflow')).json();
  const js = buildSummary({ window: '7d', windowStartTs: now - 7 * 86400000, windowEndTs: now,
    episodeRows: sqlite.prepare('SELECT * FROM episodes').all(), deviceRows: sqlite.prepare('SELECT * FROM devices').all() });
  for (const summary of [sql, js]) {
    assert.equal(summary.byCombo.length, signals.length);
    assert.equal(summary.kpis.softEpisodes, 1);
    assert.equal(summary.kpis.interaction.gradedEpisodes, 1);
    assert.equal(summary.kpis.interaction.softEpisodes, 1);
    for (const row of summary.byCombo) assert.equal(row.sampleEpisodeId, ids[episodes.findIndex(e => e.sig === row.sig)], row.sig);
  }
});

test('visual measurements survive alert cooldown in Issues, recent replays and both Markdown routes', async () => {
  const { worker, env, now, sqlite } = makeTestEnv();
  const read = async route => {
    const res = await callApi(worker, env, route);
    assert.equal(res.status, 200, route);
    return res.json();
  };
  const base = { deviceId: 'surface-fixture', app: 'orbiflow', sig: 'o**', mode: 'surface',
    chart: 'disc', print: 'chain', primaryAction: 'surface-turn', frames: 47, skips: 0, pops: 0 };
  const cutBands = { checked: 3, jagged: 2, handleEnds: 2, jaggedEnds: 1, maxPx: 0.37 };
  const outline = { surfaceAliasQueued: 4, surfaceAliasChecks: 3, surfaceAliasRisks: 1 };
  const episodes = [
    { diagnostics: { cutBands }, frames: 0 },
    { diagnostics: outline },
    { fidGrade: 'soft', fidWorstGrade: 'sharp' },
    { ghostMax: 0.42 },
    { diagnostics: { cutBands: { ...cutBands, jagged: 0, jaggedEnds: 0 } } },
    { diagnostics: { ...outline, surfaceAliasRisks: 0 } },
    { diagnostics: { ...outline, surfaceAliasChecks: 0 } },
    { diagnostics: { cutBands: { ...cutBands, jagged: -1 } } },
    { ghostMax: 0.39 }, {}, {},
  ].map((fields, i) => ({ ...base, ...fields, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  assert.equal(ids.length, episodes.length);
  // Historical diagnostics without the current ingest checks.
  const update = sqlite.prepare('UPDATE episodes SET diagnostics_json=? WHERE id=?');
  update.run(JSON.stringify({ ...outline, surfaceAliasRisks: 4 }), ids[9]);
  update.run(JSON.stringify({ cutBands: { ...cutBands, jagged: '2' } }), ids[10]);
  for (const compact of [0, 1]) {
    const { episodes: rows } = await read('/api/episodes?onlyIssues=1&compact=' + compact);
    assert.deepEqual(rows.map(ep => ep.id), ids.slice(0, 4));
    assert.ok(rows.every(ep => !ep.anomalyCount && !ep.skips && !ep.pops));
  }
  for (const q of ['onlyAnomalies=1', 'anomalyKind=cut-band-jagged', 'anomalyKind=surface-alias-risk'])
    assert.equal((await read('/api/episodes?' + q)).total, 0, q);
  const agent = await read('/agent.json?app=orbiflow');
  assert.deepEqual(agent.recentIssueEpisodes.map(e => e.id), ids.slice(0, 4));
  assert.deepEqual(agent.recentAnomalyEpisodes, []);
  assert.deepEqual(agent.recentSlowEpisodes, []);
  const { kpis } = await read('/api/summary?onlyIssues=1');
  assert.equal(kpis.totalEpisodes, 4);
  assert.equal(kpis.softEpisodes, 1);
  assert.equal(kpis.totalAnomalies, 0);
  const verify = async route => {
    const md = await (await callApi(worker, env, route)).text();
    const section = md.split('## Visual measurements')[1]?.split('\n## ')[0];
    assert.ok(section, route);
    assert.match(section, /2\/3 checked.*handle ends 1\/2.*0.37 CSS px/);
    assert.match(section, /3\/4 crops read.*1 with aliasing risk/);
    assert.match(section, /soft/);
    assert.match(section, /ghost.*0\.42/i);
    for (const id of ids.slice(0, 4)) assert.ok(section.includes('repro-episode.mjs ' + id));
    assert.doesNotMatch(section, /#(?:5|6|7|8|9|10|11)\b/);
  };
  await verify('/agent.md?app=orbiflow');
  await verify('/api/export?format=md&app=orbiflow');
  const noisy = Array.from({ length: 14 }, (_, i) => ({ ...base, ts: now - 100 - i,
    ...(i === 0 ? { diagnostics: { cutBands } } : {}),
    skips: 1, pops: 1, anomalies: [{ kind: 'visual-stall' }] }));
  await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes: noisy }) });
  await verify('/agent.md?app=orbiflow&print=chain');
  const mixed = await (await callApi(worker, env, '/agent.md?app=orbiflow&onlyPops=1')).text();
  assert.match(mixed, /2\/3 checked/);
  assert.doesNotMatch(mixed, /## Visual measurements/);
  const busy = await read('/agent.json?app=orbiflow&print=chain');
  assert.deepEqual(busy.recentVisualEpisodes.map(e => e.id), ids.slice(0, 4));
  assert.ok(busy.recentIssueEpisodes.every(e => e.metrics.skips > 0));
  await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes: [
    { ...base, ts: now - 30, fidGrade: 'soft' },
  ] }) });
  const brief = await (await callApi(worker, env, '/agent.md?app=orbiflow&recent=1')).text();
  assert.match(brief.split('## Visual measurements')[1]?.split('\n## ')[0] || '', /2\/3 checked/);
  assert.doesNotMatch(await (await callApi(worker, env, '/agent.md?print=jets')).text(), /## Visual measurements/);
});

test('Time + Color tab jumps survive missing events without creating skips, pops or extra detector hits', async () => {
  const { worker, env, sqlite, now } = makeTestEnv();
  const read = async path => (await callApi(worker, env, path)).json();
  const clean = { checked: 1, jumps: 0, maxPx: 1 };
  const shifted = { checked: 2, jumps: 1, maxPx: 33 };
  const alert = { kind: 'tc-tab-jump', tRelMs: 10, severity: 'medium', source: 'tc-tabs', offsetPx: -33, score: 33, thresh: 1 };
  const transportTrim = { v: 1, reason: 'outbox', originalBytes: 78124, traceDropped: 2,
    swipesDropped: 0, anomaliesDropped: 1, popsDropped: 0, skipsDropped: 0 };
  const episodes = [
    // DOM-only measurements must survive a short exit, even without a trace.
    { reason: 'hidden', diagnostics: { tcTabs: { ...clean, extra: 'drop' } } },
    { reason: 'pagehide', diagnostics: { tcTabs: shifted } },
    { primaryAction: 'tc-tab', actions: ['tc-tab'], diagnostics: { tcTabs: shifted }, anomalies: [alert],
      trace: [{ op: 'tc-tab', t: 10, from: 'color', to: 'time' }] },
    { anomalyCount: 1, diagnostics: { tcTabs: shifted, transportTrim } },
    { diagnostics: { tcTabs: { ...clean, checked: 0 } } },
    { diagnostics: { tcTabs: { ...clean, maxPx: 2 } } },
    { diagnostics: { tcTabs: { ...shifted, jumps: 3 } } },
    {}, {},
  ].map((fields, i) => ({ deviceId: 'tabs-test', app: 'orbiflow', sig: '332', chart: 'disc', print: 'jets',
    frames: 0, skips: 0, pops: 0, durationMs: 50, ...fields, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  assert.equal(ids.length, episodes.length);
  // Historical, inconsistent diagnostics must not pass the SQL issue filter.
  const update = sqlite.prepare('UPDATE episodes SET diagnostics_json=? WHERE id=?');
  update.run(JSON.stringify({ tcTabs: { ...shifted, jumps: '1' } }), ids[7]);
  update.run(JSON.stringify({ tcTabs: { ...shifted, maxPx: 1 } }), ids[8]);
  for (const compact of [0, 1]) {
    const { episodes: rows } = await read('/api/episodes?compact=' + compact);
    assert.deepEqual(rows.map(row => (compact ? row : row.diagnostics).tcTabs),
      [clean, shifted, shifted, shifted, ...Array(5).fill(undefined)]);
    assert.ok(rows.every(row => !row.skips && !row.pops));
    assert.deepEqual(rows[2].anomalies, [alert]);
    assert.equal(rows[3].anomalyCount, 1);
    assert.deepEqual(rows[3].anomalies, []);
    const issues = await read('/api/episodes?onlyIssues=1&compact=' + compact);
    assert.deepEqual(issues.episodes.map(row => row.id), ids.slice(1, 4));
  }
  for (const q of ['anomalyKind=tc-tab-jump', 'action=tc-tab']) {
    const { episodes: rows } = await read('/api/episodes?' + q);
    assert.deepEqual(rows.map(row => row.id), [ids[2]]);
    assert.equal(rows[0].trace[0].from, 'color');
    assert.equal(rows[0].trace[0].to, 'time');
  }
  const agent = await read('/agent.json?app=orbiflow');
  assert.deepEqual(agent.recentVisualEpisodes.map(ep => ep.id), [ids[1]]);
  assert.deepEqual(agent.recentVisualEpisodes[0].diagnostics.tcTabs, shifted);
  const detail = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.match(detail, /Time \+ Color tabs · 0 of 1 switch shifted vertically over 1 CSS px · max 1 CSS px/);
  for (const path of ['/agent.md?app=orbiflow', '/api/export?format=md&app=orbiflow']) {
    const md = await (await callApi(worker, env, path)).text();
    assert.match(md, /tc-tab-jump.*offsetPx=-33/);
    assert.match(md, /1 of 2 switches shifted vertically over 1 CSS px · max 33 CSS px.*0 samples retained/);
    assert.match(md.split('## Visual measurements')[1] || '', /Time \+ Color tabs · 1 of 2 switches/);
  }
});

test('cut joins keep measured zeros and handle coverage together in detail, compact and agent reads', async () => {
  const now = 1797000000000, { worker, env } = makeTestEnv(now);
  const clean = { checked: 3, jagged: 0, handleEnds: 2, jaggedEnds: 0, maxPx: 0 };
  const bad = { ...clean, jagged: 2, jaggedEnds: 1, maxPx: 0.37, selection: 'aA' };
  const episodes = [{ ...clean, extra: 'discard' }, bad, { ...clean, selection: '01' },
    ...[null, 'abc', 'a&', 1, ''].map(selection => ({ ...clean, selection })), { ...clean, checked: 0 }, { ...bad, handleEnds: 3 },
    { ...bad, jaggedEnds: 3 }, { ...bad, maxPx: -1 }, { ...bad, jagged: 1.5 }, { ...bad, handleEnds: '2' }, null]
    .map((cutBands, i) => ({ deviceId: 'cut-test', app: 'orbiflow', sig: 'o**', chart: 'disc', print: 'chain',
      mode: 'surface', decomposing: true, frames: 47, skips: 0, pops: 0, diagnostics: { cutBands }, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  assert.equal(ids.length, episodes.length);
  for (const compact of [true, false]) {
    const rows = (await (await callApi(worker, env, '/api/episodes' + (compact ? '?compact=1' : ''))).json()).episodes;
    const values = rows.map(row => (compact ? row : row.diagnostics).cutBands);
    assert.deepEqual(values, [clean, bad, { ...clean, selection: '01' },
      ...Array(5).fill({ ...clean, selection: null }), ...Array(7).fill(undefined)]);
  }
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[1] + '?format=md')).text();
  assert.match(md, /2\/3 checked .*handle ends 1\/2 .*peak 0.37 CSS px.*sampled s=aA/);
});

test('Play split survives compact, full and agent reads only with the correct count and time range', async () => {
  const now = 1797000000000, { worker, env } = makeTestEnv(now);
  const episode = { deviceId: 'play-test', app: 'orbiflow', sig: '2*32', chart: 'disc', print: 'jets',
    frames: 371, skips: 15, durationMs: 6100, pops: 0, primaryAction: 'play' };
  const split = { atMs: 600, before: 3, total: 15 };
  const episodes = [{ extra: 'discard' }, { before: null }, { before: 16 }, { total: 14 }, { atMs: 6200 }, { before: '3' }]
    .map((p, i) => ({ ...episode, diagnostics: { playBoundary: { ...split, ...p } }, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  assert.equal(ids.length, episodes.length);
  for (const compact of [true, false]) {
    const rows = (await (await callApi(worker, env, '/api/episodes' + (compact ? '?compact=1' : ''))).json()).episodes;
    const values = rows.map(row => (compact ? row : row.diagnostics).playBoundary);
    assert.deepEqual(values, [split, { ...split, before: null }, undefined, undefined, undefined, undefined]);
  }
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.match(md, /3 before the first Play start at \+600 ms .*12 at or after/);
});

test('skip meter distinguishes cumulative account, submitted count and episode skips through compact and full queries', async () => {
  const now = 1797000000000, { worker, env } = makeTestEnv(now);
  const meter = { mode: 'on', account: 35, canvas: 33, writes: 3, maxWaitMs: 112.4, pendingMs: 33, carriedWaitMs: 145 };
  const episode = { deviceId: 'counter-test', app: 'orbiflow', sig: '332', chart: 'stereo', print: 'jets',
    frames: 371, skips: 6, totalSkips: 35, pops: 0, primaryAction: 'drag', markFace: '59 fps · 60 Hz · 35 skips' };
  const pending = { mode: 'on', account: 35, canvas: 33, writes: 0, pendingMs: 33, pendingFromEarlier: true };
  const episodes = [{ ...meter, extra: 'discard', pendingFromEarlier: true }, { ...meter, mode: 'off' },
    { ...meter, account: '35' }, null, { ...pending, carriedWaitMs: -1 }]
    .map((skipMeter, i) => ({ ...episode, diagnostics: { skipMeter }, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', { method: 'POST', body: JSON.stringify({ episodes }) })).json();
  assert.equal(ids.length, 5);
  for (const compact of [true, false]) {
    const rows = (await (await callApi(worker, env, '/api/episodes' + (compact ? '?compact=1' : ''))).json()).episodes;
    assert.equal(rows[0].skips, 6);
    const get = i => (compact ? rows[i] : rows[i].diagnostics).skipMeter;
    assert.deepEqual(get(0), meter);
    assert.deepEqual(get(1), { mode: 'off', account: 35, writes: 3, maxWaitMs: 112.4, carriedWaitMs: 145 });
    assert.equal(get(2), undefined);
    assert.equal(get(3), undefined);
    assert.deepEqual(get(4), pending);
  }
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.match(md, /Calculated top bar.*35 skips/);
  assert.match(md, /earlier recording submitted after 145 ms total/);
  assert.match(md, /skip total 35 · canvas 33 · pending 33 ms · 3 counter updates, longest completed wait 112.4 ms/);
});

test('short meter line keeps the last paint and hidden readings through D1 and both episode queries', async () => {
  const { worker, env, sqlite, now } = makeTestEnv();
  // A skip arrived after the last paint. The episode covers only part of
  // the time since the user reset the counters.
  const markFace = '60 fps* · 12 skips · 2 pops · 3 ghosts';
  const ui = { paintedLine: '60 fps* · 11 skips · 2 pops · 3 ghosts', screenHz: 120, pageTimingOnly: true,
    lateStarts: 4, screenSkips: 0, sharpnessGrade: 'sharp', quality: 'high', ghostFrames: 3, toplineOn: true };
  const episode = { ts: now - 1000, deviceId: 'short-meter', app: 'orbiflow', sig: '*642', chart: 'disc', print: 'jets',
    frames: 120, skips: 1, totalSkips: 12, pops: 0, totalPops: 2, ghostFrames: 1, ghostSamples: 120,
    markFace, diagnostics: { ui, webkitBegunLate: 2 } };
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes: [episode] }),
  })).json();
  assert.equal(ids.length, 1);
  const stored = sqlite.prepare('SELECT mark_face, diagnostics_json FROM episodes WHERE id = ?').get(ids[0]);
  assert.equal(stored.mark_face, markFace);
  assert.deepEqual(JSON.parse(stored.diagnostics_json).ui, ui);
  const md = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  assert.ok(md.includes(markFace) && md.includes(ui.paintedLine));
  for (const query of ['/api/episodes', '/api/episodes?compact=1']) {
    const [row] = (await (await callApi(worker, env, query)).json()).episodes;
    assert.equal(row.markFace, markFace, query);
    assert.deepEqual(row.ui, ui, query);
    assert.deepEqual([row.skips, row.totalSkips, row.pops, row.totalPops, row.ghostFrames, row.webkitBegunLate],
      [1, 12, 0, 2, 1, 2], query);
  }
});

test('compact figure coverage keeps layout checks with reused walks and rejects impossible comparisons', async () => {
  const now = 1797000000000, { worker, env } = makeTestEnv(now);
  const episode = { deviceId: 'figure-test', app: 'orbiflow', sig: 'oooo', chart: 'disc', print: 'scrolls',
    frames: 155, skips: 0, pops: 0, primaryAction: 'drag' };
  const examples = [
    { copyChecks: 0, unalignedChecks: 0, layoutChecks: 165, figureChecks: 1730, visibleCopyChecks: 0 },
    { copyChecks: 9, unalignedChecks: 2 }, { layoutChecks: 7, figureChecks: 0 },
    { copyChecks: 1, unalignedChecks: 3, layoutChecks: 0, figureChecks: 2 }, {},
    { copyChecks: 9, unalignedChecks: 2, visibleCopyChecks: 7 },
    { copyChecks: 9, unalignedChecks: 2, visibleCopyChecks: 8 },
    { copyChecks: 3, unalignedChecks: 1, visibleCopyChecks: -1 },
    { copyChecks: 2, unalignedChecks: 1, visibleCopyChecks: 0.5 },
  ];
  const episodes = examples.map((diagnostics, i) => ({ ...episode, diagnostics, ts: now - 1000 * (i + 1) }));
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(ids.length, episodes.length);
  for (const compact of [true, false]) {
    const rows = (await (await callApi(worker, env, '/api/episodes' + (compact ? '?compact=1' : ''))).json()).episodes;
    for (const [i, row] of rows.entries()) {
      const data = compact ? row : row.diagnostics;
      for (const key of Object.keys(examples[0])) {
        const invalid = i === 3 || (key === 'visibleCopyChecks' && i >= 6);
        assert.equal(data[key], invalid ? undefined : examples[i][key], key);
      }
    }
  }
});

test('the last retained pop and coverage survive exact filtering in agent and export briefs', async () => {
  const { now, env } = makeTestEnv();
  const worker = createWorkerHandler({ now: () => now });
  const query = '?popKind=clocks-copies';
  const gain = { kind: 'clocks-copies', source: 'clocks', copies: 1, gained: 1, lost: 0, px: 24.5, tRelMs: 900 };
  const episode = {
    deviceId: 'screen', app: 'orbiflow', sig: '3333', chart: 'disc', print: 'clocks',
    ts: now - 100, frames: 80, skips: 0, pops: 33, primaryAction: 'wheel',
    blankFrames: 1, blankFramesMode: 'window-delta', blankProbes: 7, droppedComparisons: 3,
    diagnostics: { copyChecks: 5, unalignedChecks: 2, visibleCopyChecks: 1 },
    popEvents: [
      ...Array.from({ length: 31 }, (_, i) => ({ kind: 'chroma-pop', tRelMs: i * 20 })),
      gain, { kind: 'past-cap' },
    ],
  };
  const { ids } = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify(episode),
  })).json();
  assert.equal(ids.length, 1);
  const agent = await (await callApi(worker, env, '/agent.json' + query)).json();
  assert.deepEqual(agent.kpis.popCauses, { 'chroma-pop': 31, 'clocks-copies': 1 });
  const [recent] = agent.recentPoppedEpisodes;
  assert.equal(recent.id, ids[0]);
  assert.equal(recent.metrics.pops, 33);
  assert.equal(recent.metrics.blankProbes, 7);
  assert.equal(recent.metrics.droppedComparisons, 3);
  assert.equal(recent.diagnostics.copyChecks, 5);
  assert.equal(recent.diagnostics.unalignedChecks, 2);
  assert.equal(recent.diagnostics.visibleCopyChecks, 1);
  assert.equal(recent.popEvents.length, 32);
  const single = await (await callApi(worker, env, '/api/episodes/' + ids[0] + '?format=md')).text();
  const copy = single.split('\n').find(line => line.includes('clocks-copies') && line.includes('gained=1'));
  assert.match(single, /Aligned comparisons with a visible copy\*\* · 1/);
  assert.ok(copy && copy.includes('lost=0') && copy.includes('px=24.5'));
  for (const [key, value] of Object.entries(gain)) assert.equal(recent.popEvents.at(-1)[key], value, key);
  for (const path of ['/agent.md' + query, '/api/export' + query + '&format=md']) {
    const brief = await (await callApi(worker, env, path)).text();
    const pops = brief.split('## Recent Pop Episodes')[1]?.split('\n## ')[0];
    assert.ok(pops, path);
    assert.match(pops, /32 samples retained/);
    assert.ok(pops.includes('5 copy comparisons (2 unaligned)'));
    assert.ok(pops.includes('aligned comparisons with a visible copy · 1'));
    assert.match(pops, /blankFrames=1, 7 blank probes, 3 comparisons dropped/);
    const line = pops.split('\n').find(s => s.includes('+900ms clocks-copies'));
    assert.ok(line, path);
    for (const field of ['gained=1', 'lost=0', 'px=24.5']) assert.ok(line.includes(field), field);
    assert.doesNotMatch(brief, /past-cap/);
  }
});

test('limited recordings keep original totals and mark partial evidence without inventing swipe rows', async () => {
  const { worker, env, now } = makeTestEnv();
  const marker = { v: 1, reason: 'outbox', originalBytes: 78124, traceDropped: 2, swipesDropped: 4,
    anomaliesDropped: 3, popsDropped: 0, skipsDropped: 0 };
  const capture = { v: 1, reason: 'capture', traceDropped: 2 };
  const episodes = [marker, { ...marker, reason: 'request' }, { ...marker, v: 2 }, { ...marker, traceDropped: -1 }, capture]
    .map((trim, i) => ({
      ts: now - i, deviceId: 'display', app: 'orbiflow', frames: 80, skips: 0, anomalyCount: 4,
      anomalies: [{ kind: 'viewport-clip', edge: 'right' }],
      trace: [{ op: 'drag', x0: 0.2, x1: 0.6, y0: 0.3, y1: 0.5, dt: 224, ptr: 'touch', target: 'pattern' }],
      diagnostics: { transportTrim: { ...trim, extra: 'omit' } },
    }));
  const result = await (await callApi(worker, env, '/api/ingest', {
    method: 'POST', body: JSON.stringify({ episodes }),
  })).json();
  assert.equal(result.inserted, 5);
  assert.equal(result.swipesInserted, 3, 'only rows without omitted swipes can be backfilled');
  const compact = await (await callApi(worker, env, '/api/episodes?compact=1')).json();
  for (const [i, id] of result.ids.entries()) {
    const detail = await (await callApi(worker, env, '/api/episodes/' + id)).json();
    const expected = i === 4 ? capture : i < 2 ? { ...marker, reason: i ? 'request' : 'outbox' } : undefined;
    assert.deepEqual(detail.diagnostics.transportTrim, expected);
    assert.equal(detail.anomalyCount, 4);
    assert.deepEqual(compact.episodes.find(e => e.id === id).transportTrim, expected);
    const md = await (await callApi(worker, env, '/api/episodes/' + id + '?format=md')).text();
    assert.equal(md.includes('Partial recording'), !!expected);
    if (i === 4) assert.match(md, /Omitted trace steps: 2/);
  }
});
