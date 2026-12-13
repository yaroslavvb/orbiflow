import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { createWorkerHandler } from '../src/worker.js';
import { buildSummary, buildSwipeCorpus, buildSwipesReport } from '../src/stats.js';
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
      const row = sqliteDb.prepare(sql).get(...bound);
      if (!row) return null;
      return col ? row[col] : { ...row };
    },
    async all() {
      const rows = sqliteDb.prepare(sql).all(...bound);
      return {
        success: true,
        results: rows.map((r) => ({ ...r })),
      };
    },
  });

  return {
    prepare(sql) {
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
  assert.equal(health.cfUsage.dayUtc, '2026-12-06');
  assert.equal(health.cfUsage.limits.rowsReadDaily, 5_000_000);
  assert.equal(health.cfUsage.limits.rowsWrittenDaily, 100_000);
  assert.equal(health.cfUsage.limits.workerReqsDaily, 100_000);
  assert.equal(health.cfUsage.limits.storageBytes, 5 * 1024 * 1024 * 1024);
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
  assert.match(mdExportText, /Fenchel–Nielsen Telemetry Perf Brief/);
  assert.match(mdExportText, /\*432/);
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
    assert.match(txt, /# Fenchel–Nielsen Agent Performance Report/);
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
  assert.match(mdTxt, /# Fenchel–Nielsen Telemetry Perf Brief/);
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
      fidelity: { grade: 'sharp', worstGrade: 'sharp', ppt: 1.15, worstPpt: 1.28, simPpt: 3.45 },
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
          skips: 4,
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
  assert.equal(sumB1.kpis.totalSkips, 4);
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
  let sqlMs = 0;
  const baseDb = createD1Adapter(sqlite);
  const timedDb = {
    prepare(sql) {
      const wrap = (stmt) => ({
        bind(...args) { return wrap(stmt.bind(...args)); },
        async run() { const t0 = performance.now(); const r = await stmt.run(); sqlMs += performance.now() - t0; return r; },
        async first(col) { const t0 = performance.now(); const r = await stmt.first(col); sqlMs += performance.now() - t0; return r; },
        async all() { const t0 = performance.now(); const r = await stmt.all(); sqlMs += performance.now() - t0; return r; },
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

  const measureJs = async (endpoint) => {
    sqlMs = 0;
    const t0 = performance.now();
    const res = await callApi(worker, env, endpoint);
    const body = await res.text();
    const totalMs = performance.now() - t0;
    return { status: res.status, jsMs: totalMs - sqlMs, sqlMs, bytes: body.length, json: endpoint.endsWith('.md') ? null : JSON.parse(body) };
  };

  const sum = await measureJs('/api/summary?window=7d');
  assert.equal(sum.status, 200);
  assert.equal(sum.json.kpis.totalEpisodes, 3000, 'must aggregate all 3,000 rows without truncation');
  assert.equal(sum.json.kpis.totalSkips, 3000);
  assert.ok(sum.json.byCombo.length <= 100);
  assert.ok(sum.bytes < 300_000, `summary payload should stay compact (got ${sum.bytes} bytes)`);
  assert.ok(sum.jsMs < 15, `summary JS time should stay tiny (got ${sum.jsMs.toFixed(2)} ms)`);

  const eps = await measureJs('/api/episodes?window=7d&limit=100&compact=1');
  assert.equal(eps.status, 200);
  assert.equal(eps.json.total, 3000);
  assert.equal(eps.json.episodes.length, 100);
  assert.ok(eps.bytes < 200_000, `compact episodes payload should stay small (got ${eps.bytes} bytes)`);
  assert.ok(eps.jsMs < 10, `compact episodes JS time should stay tiny (got ${eps.jsMs.toFixed(2)} ms)`);

  const sw = await measureJs('/api/swipes?window=7d&limit=50');
  assert.equal(sw.status, 200);
  assert.equal(sw.json.total, 3000);
  assert.equal(sw.json.totalSwipes, 3000);
  assert.ok(sw.jsMs < 10, `swipes JS time should stay tiny (got ${sw.jsMs.toFixed(2)} ms)`);

  const corp = await measureJs('/api/swipes/corpus?window=7d');
  assert.equal(corp.status, 200);
  assert.equal(corp.json.summary.totalSwipes, 3000);
  assert.ok(corp.jsMs < 10, `swipe corpus JS time should stay tiny (got ${corp.jsMs.toFixed(2)} ms)`);

  const ag = await measureJs('/agent.json?window=7d');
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
          skips: 2,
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
  assert.equal(aroundSum.kpis.totalSkips, 2);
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

  // KPIs Hz counts & T1.5 cadence-jerk fallback counting (wheel + motion = 2)
  assert.equal(sqlSummary.kpis.hz60Episodes, 1);
  assert.equal(sqlSummary.kpis.hz120Episodes, 2);
  assert.equal(sqlSummary.kpis.hzOtherEpisodes, 2);
  assert.equal(sqlSummary.skipBreakdown.inputCadence, 2);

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
