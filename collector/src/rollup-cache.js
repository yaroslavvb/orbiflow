// The week on the dashboard slides every refresh, but almost all of its
// diagnostics have already been decoded. Keep just the SQL aggregates for
// complete UTC half-days. At most 14 are eligible for the current window.
import { readD1Snapshot, writeD1Snapshot } from './kept-count.js';

const BLOCK = 12 * 3600_000;
const WEEK = 14 * BLOCK;
const BOUNDED = 'WHERE ts >= ? AND ts < ?';
export const ROLLUP_GROUP = [
  'sig', 'print', 'chart', 'mode', 'primary_action', 'device_id', 'build_id', 'actions_key', 'hz_bucket', 'metric_version', 'pop_rule',
];

function defaultWeek(f) {
  return f.window === '7d' && f.whereSql === 'WHERE ts >= ?'
    && f.whereParams?.length === 1 && f.whereParams[0] === f.windowStartTs
    && f.bucketFrom == null && f.bucketTo == null && f.aroundTs == null
    && Number.isSafeInteger(f.windowStartTs) && f.windowStartTs >= 0
    && f.windowEndTs - f.windowStartTs === WEEK;
}

// COUNT and MAX(id) come from the (ts, rowid) index alone. One statement,
// one range scan per block, no temp sort. The first range may be partial.
// Use a VALUES table to stay below D1's five-way UNION limit.
async function versions(db, start, today) {
  const args = [];
  const parts = [];
  for (let hi = today; hi > start; hi -= BLOCK) {
    parts.push('(?, ?)');
    args.push(Math.max(hi - BLOCK, start), hi);
  }
  const { results } = await db.prepare(`
    WITH ranges(lo, hi) AS (VALUES ${parts.join(', ')})
    SELECT lo, hi, (SELECT json_array(COUNT(*), MAX(id)) FROM episodes
                    WHERE ts >= lo AND ts < hi) AS counts FROM ranges
  `).bind(...args).all();
  if (results?.length !== parts.length) throw new Error('Incomplete episode counts for rollups');
  return results;
}

async function digest(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

function compact(rows) {
  const keys = [...ROLLUP_GROUP, ...Object.keys(rows[0]).filter(k => !ROLLUP_GROUP.includes(k))];
  return [keys, rows.map(r => keys.map(k => r[k]))];
}

async function unpack(snapshot, version, now, count) {
  if (!snapshot || !(snapshot.expires_at > now) || typeof snapshot.data_version !== 'string'
      || !snapshot.data_version.startsWith(version)
      || snapshot.data_version !== version + await digest(snapshot.body)) return null;
  try {
    const [keys, rows] = JSON.parse(snapshot.body);
    if (!Array.isArray(keys) || !Array.isArray(rows) || !ROLLUP_GROUP.every((k, i) => keys[i] === k)) return null;
    const episodes = keys.indexOf('episodes');
    let n = 0;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== keys.length || !Number.isInteger(row[episodes])) return null;
      n += row[episodes];
    }
    return n === count ? [keys, rows] : null;
  } catch {
    return null;
  }
}

// Keep the SQL GROUP BY order for ties in the summary. Each slot already
// merges counts, sums, extrema and packed samples across multiple groups.
function compareGroups(a, b) {
  for (let i = 0; i < ROLLUP_GROUP.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

// Hold one array per group and expand only the row currently being merged.
function* orderedRows(blocks) {
  const groups = [];
  for (const [keys, rows] of blocks) {
    for (const values of rows) groups.push({ keys, values });
  }
  groups.sort((a, b) => compareGroups(a.values, b.values));
  for (const { keys, values } of groups) {
    const row = {};
    for (let i = 0; i < keys.length; i++) row[keys[i]] = values[i];
    yield row;
  }
}

export async function queryRollupRows(db, filters, sql, enabled) {
  async function query(predicate, params) {
    return (await db.prepare(sql(predicate)).bind(...params).all()).results || [];
  }
  if (!enabled || !defaultWeek(filters)) return query(filters.whereSql || '', filters.whereParams || []);

  const now = filters.windowEndTs;
  const today = Math.floor(now / BLOCK) * BLOCK;
  const blocks = [];
  // A change to any aggregate or selected column also invalidates its rows.
  const revision = await digest(sql(BOUNDED));
  // Run misses serially. A cold dashboard must not fan out 14 expensive reads.
  for (const { lo, hi, counts } of await versions(db, filters.windowStartTs, today)) {
    const [n, top] = JSON.parse(counts);
    if (!n) continue;
    const complete = hi - lo === BLOCK;
    const key = `summary-rollup:v1:${lo}`;
    const version = `${revision}:${lo}:${n}:${top}:`;
    if (complete) {
      const hit = await unpack(await readD1Snapshot(db, key, true), version, now, n);
      if (hit) {
        blocks.push(hit);
        continue;
      }
    }
    const rows = await query(BOUNDED, [lo, hi]);
    if (!rows.length) continue;
    const packed = compact(rows);
    blocks.push(packed);
    // A late insert between the index scan and aggregate changes the count.
    if (complete && rows.reduce((sum, row) => sum + row.episodes, 0) === n) {
      const body = JSON.stringify(packed);
      await writeD1Snapshot(db, key, body, 'application/json', now, lo + WEEK + BLOCK,
        version + await digest(body), 7200_000);
    }
  }
  // Preserve the original open-ended predicate, including clocks ahead of ours.
  const tail = await query(filters.whereSql, [today]);
  if (tail.length) blocks.push(compact(tail));
  return orderedRows(blocks);
}
