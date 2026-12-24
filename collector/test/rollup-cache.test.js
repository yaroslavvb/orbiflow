import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { parseQueryFilters } from '../src/stats-episodes.js';
import { querySummaryFromDb } from '../src/sql-queries.js';

const BLOCK = 12 * 3600_000;
const today = Date.UTC(2026, 11, 15);
const now = today + BLOCK / 2;
const start = now - 14 * BLOCK;
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(schema);
  const insert = sqlite.prepare(`INSERT INTO episodes (
    ts, received_at, session_id, device_id, device_name, app, build_id, sig, print, chart,
    primary_action, actions_json, frames, skips, fps, hz, blank_frames, diagnostics_json
  ) VALUES (?, ?, ?, ?, 'sample', 'orbiflow', ?, ?, 'jets', 'disk',
    'wheel', '["wheel","drag"]', 50, ?, ?, ?, ?, ?)`);
  function add(ts, i = 0) {
    return insert.run(ts, now, 's' + i % 5, 'd' + i % 3, 'b' + i % 7,
      ['*642', 'o', '23x', '**'][i % 4], i % 4, 57.5 + i % 3, i % 2 ? 120 : 60, i % 5,
      JSON.stringify({ metricVersion: 1 + i % 2, webkitBegunLate: i % 3, ...(i % 7 > 4 && { popRule: 2 }), gpuMetrics: {
        gpuMsP50: 1.25, gpuMsP95: i % 8, gpuQueueMsMax: i % 6, simRes: 512, renderW: 800,
      } })).lastInsertRowid;
  }
  const trace = { busy: false };
  function prepare(sql, args = []) {
    function run(method) {
      const before = performance.now();
      const rows = sqlite.prepare(sql)[method](...args);
      const ms = performance.now() - before;
      trace.sqlMs += ms;
      if (sql.includes('WITH base AS MATERIALIZED') && sql.includes('AS gm_p50_sum')) {
        trace.intervals.push(args);
        trace.decoded += rows.reduce((n, row) => n + row.episodes, 0);
        trace.rollupMs += ms;
      }
      if (sql.includes('WITH ranges(lo, hi)')) {
        trace.plans.push(sqlite.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(r => r.detail));
      }
      return rows;
    }
    return {
      bind: (...values) => prepare(sql, values),
      async all() { return { results: run('all') }; },
      async first() {
        if (trace.busy && sql.includes('FROM cache_snapshots')) throw new Error('D1 DB is overloaded');
        return run('get');
      },
      async run() { return run('run'); },
    };
  }
  async function summary(cacheRollups, time = now, search = '') {
    const filters = parseQueryFilters(new URLSearchParams(search), { now: time });
    Object.assign(trace, { intervals: [], plans: [], decoded: 0, rollupMs: 0, sqlMs: 0 });
    const heap = process.memoryUsage().heapUsed;
    const before = performance.now();
    const result = await querySummaryFromDb({ prepare }, filters, { cacheRollups });
    const total = performance.now() - before;
    trace.stats = { decoded: trace.decoded, rollupMs: trace.rollupMs.toFixed(1),
      nonSqlMs: (total - trace.sqlMs).toFixed(1), heapDeltaKiB: Math.round((process.memoryUsage().heapUsed - heap) / 1024) };
    return result;
  }
  return { sqlite, add, summary, trace };
}

test('cold and warm rollups match the whole week including boundaries, future clocks and repeated groups', async t => {
  const { sqlite, add, summary, trace } = fixture(t);
  add(start - 1);
  add(start);
  for (let block = 1; block <= 13; block++) {
    for (let i = 0; i < 84; i++) add(today - block * BLOCK + i, i);
  }
  add(today - 1);
  add(today);
  add(now + BLOCK);
  const expected = await summary(false);
  const direct = trace.stats;
  assert.equal(expected.kpis.totalEpisodes, 13 * 84 + 4);
  assert.equal(expected.kpis.popRule, 'mixed', 'two builds of seven count pops by the new rule');
  assert.deepEqual(await summary(true), expected);
  const cold = trace.stats;
  assert.equal(trace.decoded, expected.kpis.totalEpisodes);
  assert.equal(trace.plans.length, 1);
  assert.ok(trace.plans[0].some(p => p.includes('COVERING INDEX idx_episodes_ts')));
  assert.ok(!trace.plans[0].some(p => /TEMP B-TREE|SCAN episodes/.test(p)));
  const { n, bytes } = sqlite.prepare('SELECT COUNT(*) AS n, SUM(length(body)) AS bytes FROM cache_snapshots').get();
  assert.equal(n, 13);
  assert.deepEqual(await summary(true), expected);
  assert.equal(trace.decoded, 3);
  assert.deepEqual(trace.intervals, [[start, today - 13 * BLOCK], [today]]);
  t.diagnostic(JSON.stringify({ direct, cold, warm: trace.stats, snapshotBytes: bytes }));
  // Exact block boundary, then a moving partial window.
  for (const time of [today + BLOCK, today + BLOCK + 1]) {
    const fresh = await summary(false, time);
    assert.deepEqual(await summary(true, time), fresh);
  }
});

test('late insert, deletion, and replacement with unchanged count each refresh only the affected block', async t => {
  const { sqlite, add, summary, trace } = fixture(t);
  const lo = today - 2 * BLOCK;
  const oldest = add(lo);
  add(today - BLOCK);
  await summary(true);
  const second = add(lo + 1, 3);
  async function check() {
    const expected = await summary(false);
    assert.deepEqual(await summary(true), expected);
    assert.deepEqual(trace.intervals, [[lo, lo + BLOCK], [today]]);
    assert.deepEqual(await summary(true), expected);
    assert.deepEqual(trace.intervals, [[today]]);
  }
  await check();
  const remove = sqlite.prepare('DELETE FROM episodes WHERE id = ?');
  remove.run(oldest);
  await check();
  remove.run(second);
  add(lo + 2, 2);
  await check();
});

test('corrupt, expired or missing snapshots recompute, while D1 overload stops further reads', async t => {
  const { sqlite, add, summary, trace } = fixture(t);
  add(today - 1);
  const expected = await summary(false);
  await summary(true);
  for (const statement of [
    "UPDATE cache_snapshots SET body = 'broken'",
    "UPDATE cache_snapshots SET body = replace(body, '*642', 'other')",
    'UPDATE cache_snapshots SET expires_at = 0',
    'DELETE FROM cache_snapshots',
  ]) {
    sqlite.exec(statement);
    assert.deepEqual(await summary(true), expected);
    assert.deepEqual(trace.intervals, [[today - BLOCK, today], [today]]);
  }
  trace.busy = true;
  await assert.rejects(summary(true), /overloaded/);
  assert.deepEqual(trace.intervals, []);
  trace.busy = false;
  sqlite.exec('DROP TABLE cache_snapshots');
  assert.deepEqual(await summary(true), expected);
});

test('only the opt-in unfiltered rolling week uses snapshots', async t => {
  const { add, summary, trace } = fixture(t);
  add(today - 1);
  for (const search of ['', 'sig=*642', 'window=24h', 'window=all', 'device=d0',
    'buildId=b0', 'app=orbiflow', 'bucketFrom=' + (start - 1), 'bucketTo=' + now]) {
    const expected = await summary(false, now, search);
    assert.equal(trace.plans.length, 0);
    if (search) {
      assert.deepEqual(await summary(true, now, search), expected);
      assert.equal(trace.plans.length, 0);
      assert.equal(trace.intervals.length, 1);
    }
  }
});
