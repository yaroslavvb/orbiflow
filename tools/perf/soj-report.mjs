#!/usr/bin/env node
// soj-report.mjs — Reusable, publication-grade, privacy-gated HTML builder for "The State of Jerk" (Orbiflow).
//
// Consumes:
//   - 1+ `orbiflow-soj-eval/v1` (or raw runner) device JSON files (`--device <file.json>`)
//   - Optional structured edition metadata JSON (`--meta <edN-meta.json>` or `--notes <json>`) containing
//     historicalEvolution, ed5Baselines, milestonesSinceEd5, telemetrySnapshot, and fixQueue
//   - Optional prior-edition HTML (`--prev-html <prev.html>`) to auto-extract compact history from `#report-data`
//   - Optional cached telemetry markdown (`--telemetry-md <snapshot.md>`) when `telemetrySnapshot` is omitted
//
// Mandatory Privacy Gate: runs privacy.mjs `assertCleanForPublish()` BEFORE writing `--out` (and `--data-out`).
// Refuses to write if any serial, UDID, LAN/tailnet IP, `.local`/`.ts.net` host, `/Users/` path, email,
// personal device name, or `~/.config/jerk-daily.json` secret is present — never printing matched values.
//
// Usage:
//   node tools/perf/soj-report.mjs --edition 6 --meta ed6-meta.json \
//        --device ipad-m1.json --device mini.json --device pixel9-offline.json \
//        [--prev-html prev.html] [--telemetry-md telemetry.md] \
//        --out state-of-jerk-ed6.html [--data-out ed6-data.json] [--compact]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanForPublish, scrubObject, scrubText } from './privacy.mjs';
import {
  detectRunnerFormat,
  effectiveDeviceStatus,
  normalizeToSojEval,
  summarizeSojEval,
} from './soj-schema.mjs';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const escJsonForScript = (obj) => JSON.stringify(obj)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026');

const fmt = (v, digits = 1) => (Number.isFinite(v) ? v.toFixed(digits) : '—');
const fmtInt = (v) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '—');

/** Extract compact historical summary + prior scenario lookup from an earlier State of Jerk HTML (`#report-data`). */
export function extractPrevEditionSummary(prevHtmlText) {
  const html = String(prevHtmlText || '');
  const m = /<script[^>]*id=["']report-data["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!m) return null;
  try {
    const raw = JSON.parse(m[1]);
    const desktops = Array.isArray(raw.desktops) ? raw.desktops : [];
    const devices = Array.isArray(raw.devices) ? raw.devices : [];
    const prevRowsById = {};
    for (const row of (raw.rows || [])) {
      if (!row || !row.id) continue;
      const cells = {};
      for (const [devId, c] of Object.entries(row.cells || {})) {
        if (!c || typeof c !== 'object') continue;
        cells[devId] = {
          skips: c.skips ?? null,
          frames: c.frames ?? null,
          skipPct: c.skipPct ?? null,
          pops: c.pops ?? null,
          fidGrade: c.fidGrade ?? null,
        };
      }
      prevRowsById[row.id] = cells;
    }
    const history = [];
    for (const d of desktops) {
      history.push({
        id: d.id,
        label: d.short || d.id,
        ed1: d.ed1 ? { cases: d.ed1.totalCases, zeroSkip: d.ed1.zeroSkipCases, skips: d.ed1.totalSkips, frames: d.ed1.totalFrames, skipPct: d.ed1.skipPct } : null,
        ed3: d.ed3 ? { cases: d.ed3.cases, zeroSkip: d.ed3.zeroSkip, skips: d.ed3.skips, frames: d.ed3.frames, skipPct: d.ed3.skipPct } : null,
        ed4: d.ed4 ? { cases: d.ed4.cases, zeroSkip: d.ed4.zeroSkip, skips: d.ed4.skips, frames: d.ed4.frames, skipPct: d.ed4.skipPct } : null,
        ed5: (d.ed5_61 || d.ed5_42) ? {
          cases: (d.ed5_61 || d.ed5_42).cases,
          zeroSkip: (d.ed5_61 || d.ed5_42).zeroSkip,
          skips: (d.ed5_61 || d.ed5_42).skips,
          frames: (d.ed5_61 || d.ed5_42).frames,
          skipPct: (d.ed5_61 || d.ed5_42).skipPct,
        } : null,
      });
    }
    for (const d of devices) {
      if (history.some((h) => h.id === d.id)) continue;
      history.push({ id: d.id, label: d.label || d.id, prev: d.totals || null });
    }
    return scrubObject({
      edition: raw.edition ?? null,
      commit: raw.commit ?? raw.build?.buildId ?? null,
      generatedAt: raw.generatedAt ?? null,
      history,
      prevRowsById,
    });
  } catch {
    return null;
  }
}

/** Parse a compact cached telemetry markdown file into safe scrubbed sections/tables without hitting the API. */
export function parseTelemetryMarkdown(mdText) {
  const text = scrubText(String(mdText || '')).trim();
  if (!text) return null;
  const lines = text.split(/\r?\n/);
  const bullets = [];
  const tables = [];
  let curTable = null;
  let heading = 'Cached Production Telemetry';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^#{1,3}\s+/.test(line)) {
      if (curTable) { tables.push(curTable); curTable = null; }
      heading = line.replace(/^#{1,3}\s+/, '').trim();
      continue;
    }
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (!curTable) curTable = { title: heading, headers: cells, rows: [] };
      else curTable.rows.push(cells);
      continue;
    }
    if (curTable) { tables.push(curTable); curTable = null; }
    if (/^[-*]\s+/.test(line) && bullets.length < 16) {
      bullets.push(line.replace(/^[-*]\s+/, '').trim());
    }
  }
  if (curTable) tables.push(curTable);
  return { bullets, tables: tables.slice(0, 6) };
}

function skipTone(skipPct, pops = 0, ghosts = 0, grade = null, errors = 0) {
  if (errors > 0) return 'tone-hot';
  if ((skipPct ?? 0) >= 3 || (pops ?? 0) >= 3 || grade === 'blurry' || (ghosts ?? 0) >= 20) return 'tone-hot';
  if ((skipPct ?? 0) > 0 || (pops ?? 0) > 0 || (ghosts ?? 0) > 0 || grade === 'soft') return 'tone-warn';
  return 'tone-good';
}

function deltaBadge(curPct, prevPct) {
  if (!Number.isFinite(curPct) || !Number.isFinite(prevPct)) return '';
  const diff = curPct - prevPct;
  if (Math.abs(diff) < 0.05) return '<span class="delta delta-flat">±0</span>';
  if (diff < 0) return `<span class="delta delta-good">${diff.toFixed(1)}%</span>`;
  return `<span class="delta delta-bad">+${diff.toFixed(1)}%</span>`;
}

function renderEvolutionChart(groups) {
  if (!Array.isArray(groups) || !groups.length) return '';
  const allPcts = groups.flatMap((g) => (g.bars || []).map((b) => Number(b.pct) || 0));
  const maxPct = Math.max(15, ...allPcts);
  const scale = (p) => Math.min(100, Math.max(1.5, (Math.sqrt(Math.max(0, p)) / Math.sqrt(maxPct)) * 100));

  const groupHtml = groups.map((g) => {
    const barsHtml = (g.bars || []).map((b) => {
      const pct = Number(b.pct) || 0;
      const w = scale(pct).toFixed(1);
      const tone = b.tone === 'now' ? 'bar-now' : (b.tone === 'muted' ? 'bar-muted' : 'bar-hist');
      return `<div class="evo-row">
        <div class="evo-lbl">${esc(b.label)}</div>
        <div class="evo-track"><div class="evo-fill ${tone}" style="width:${w}%"></div></div>
        <div class="evo-val"><strong>${pct.toFixed(2)}%</strong>${b.note ? ` <span class="muted">${esc(b.note)}</span>` : ''}</div>
      </div>`;
    }).join('\n');
    return `<div class="evo-group">
      <div class="evo-head">${esc(g.group)}</div>
      ${barsHtml}
    </div>`;
  }).join('\n');

  return `<section class="panel" id="sec-evolution">
    <h2>Cross-Device Skip-Rate Evolution (√-Scaled)</h2>
    <p class="sub">Square-root horizontal scale makes sub-1% physical iPad improvements readable alongside 10–15% historical baselines. Muted bars mark Ed. 5 reference targets not re-run in this edition or offline telemetry continuity.</p>
    <div class="legend">
      <span><i class="dot" style="background:var(--accent)"></i>This Edition</span>
      <span><i class="dot" style="background:#94a3b8"></i>Prior Editions</span>
      <span><i class="dot" style="background:#cbd5e1"></i>Reference / Offline Telemetry</span>
    </div>
    <div class="evo-grid">${groupHtml}</div>
  </section>`;
}

function renderIpadSection(doc, baselines) {
  const rows = doc.scenarios || [];
  const safariCore = rows.filter((r) => r.suite === 'safari-core');
  const chromeCore = rows.filter((r) => r.suite === 'chrome-core');
  const hotspots = rows.filter((r) => r.suite !== 'safari-core' && r.suite !== 'chrome-core');

  const coreIds = [...new Set([...safariCore.map((r) => r.id), ...chromeCore.map((r) => r.id)])];
  const sById = new Map(safariCore.map((r) => [r.id, r]));
  const cById = new Map(chromeCore.map((r) => [r.id, r]));
  const ed5S = baselines?.safari?.cases || {};
  const ed5C = baselines?.chrome?.cases || {};
  const voiceRef = baselines?.safariVoiceRef || {};

  const renderCell = (r, prev) => {
    if (!r) return '<td class="hm-cell tone-na">—</td>';
    const cls = skipTone(r.skipPct, r.pops, r.ghostFrames, r.fidGrade, r.errors?.length || 0);
    const sub = [];
    if (prev && Number.isFinite(prev.skipPct)) sub.push(`Ed.5 ${prev.skipPct.toFixed(2)}%`);
    if (r.pops) sub.push(`${r.pops}p`);
    if (r.ghostFrames) sub.push(`${r.ghostFrames}g`);
    if (r.fidGrade && r.fidGrade !== 'sharp') sub.push(r.fidGrade);
    if (r.hoMaxMs != null) sub.push(`ho ${fmt(r.hoP50Ms, 0)}/${fmt(r.hoMaxMs, 0)}ms`);
    if (r.jsP95Ms != null) sub.push(`scr ${fmt(r.jsP50Ms, 0)}/${fmt(r.jsP95Ms, 0)}ms`);
    return `<td class="hm-cell ${cls}">
      <div class="hm-main">${r.skips}/${r.frames} (${fmt(r.skipPct, 2)}%) ${prev ? deltaBadge(r.skipPct, prev.skipPct) : ''}</div>
      ${sub.length ? `<div class="hm-sub">${esc(sub.join(' · '))}</div>` : ''}
    </td>`;
  };

  const coreRowsHtml = coreIds.map((id) => {
    const s = sById.get(id);
    const c = cById.get(id);
    const sample = s || c;
    return `<tr>
      <td class="sc-name"><code>${esc(id)}</code><div class="sc-lbl">${esc(sample.label || '')}</div></td>
      ${renderCell(s, ed5S[id])}
      ${renderCell(c, ed5C[id])}
    </tr>`;
  }).join('\n');

  const hotRowsHtml = hotspots.map((r) => {
    const prev = voiceRef[r.id];
    const cls = skipTone(r.skipPct, r.pops, r.ghostFrames, r.fidGrade, r.errors?.length || 0);
    return `<tr>
      <td class="sc-name"><code>${esc(r.id)}</code><div class="sc-lbl">${esc(r.label || '')} <span class="badge">${esc(r.suite)}</span></div></td>
      <td class="hm-cell ${cls}"><strong>${r.skips}/${r.frames} (${fmt(r.skipPct, 2)}%)</strong> ${prev ? deltaBadge(r.skipPct, prev.skipPct) : ''}${prev ? `<div class="hm-sub">Ed.5 ${prev.skipPct.toFixed(2)}%</div>` : ''}</td>
      <td class="num">${r.pops ?? 0}</td>
      <td class="num">${r.ghostFrames ? `<strong>${r.ghostFrames}</strong> (max ${fmt(r.ghostMax, 2)})` : '0'}</td>
      <td>${esc(r.fidGrade || 'sharp')}</td>
      <td class="num">${r.hoP50Ms != null ? `${fmt(r.hoP50Ms, 1)} / ${fmt(r.hoMaxMs, 1)} ms` : '—'}</td>
      <td class="num">${r.jsP50Ms != null ? `${fmt(r.jsP50Ms, 1)} / ${fmt(r.jsP95Ms, 1)} / ${fmt(r.jsMaxMs, 1)} ms` : '—'}</td>
    </tr>`;
  }).join('\n');

  const sSum = doc.suites?.['safari-core'];
  const cSum = doc.suites?.['chrome-core'];
  const summaryLine = [
    sSum ? `Safari Core 12: ${sSum.zeroSkip}/${sSum.cases} zero-skip, ${sSum.skips}/${sSum.frames} (${sSum.skipPct}%${baselines?.safari?.summary ? `, was ${baselines.safari.summary.skipPct}%` : ''})` : '',
    cSum ? `Chrome Core 12: ${cSum.zeroSkip}/${cSum.cases} zero-skip, ${cSum.skips}/${cSum.frames} (${cSum.skipPct}%${baselines?.chrome?.summary ? `, was ${baselines.chrome.summary.skipPct}%` : ''})` : '',
  ].filter(Boolean).join(' · ');

  return `<section class="panel" id="sec-ipad">
    <h2>1. Physical ${esc(doc.device.label)} Deep-Dive</h2>
    <p class="sub">${esc(summaryLine || doc.device.caveat || '')}</p>
    ${coreIds.length ? `
    <h3>Core 12 Cohort — Safari vs. Chrome (with Ed. 5 Deltas)</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Scenario</th>
            <th style="text-align:center">iPadOS Safari 18.5</th>
            <th style="text-align:center">iPadOS Chrome (WebKit)</th>
          </tr>
        </thead>
        <tbody>${coreRowsHtml}</tbody>
      </table>
    </div>` : ''}
    ${hotspots.length ? `
    <h3>Hotspot, 4× Play Ghosting &amp; Predicated-Sphere Sweep (${hotspots.length} cases)</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Scenario</th>
            <th style="text-align:center">Skips / Frames (%)</th>
            <th class="num">Pops</th>
            <th class="num">Ghost Frames</th>
            <th>Grade</th>
            <th class="num">Handover p50 / max</th>
            <th class="num">Script p50 / p95 / max</th>
          </tr>
        </thead>
        <tbody>${hotRowsHtml}</tbody>
      </table>
    </div>` : ''}
    ${doc.notes?.length ? `<ul class="note-list">${doc.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function renderMiniSection(doc, baselines) {
  const rows = doc.scenarios || [];
  const fleetRows = rows.filter((r) => r.suite.startsWith('eval-fleet'));
  const steppedRows = rows.filter((r) => r.suite.startsWith('stepped'));
  const play4xRows = rows.filter((r) => r.suite.startsWith('play4x'));
  const ed5Rows = baselines?.rows || {};
  const fleetSuites = [...new Set(fleetRows.map((r) => r.suite))];

  const suiteRollupHtml = Object.entries(doc.suites || {}).map(([name, s]) => {
    const zs = s.zeroSkip != null ? `${s.zeroSkip}/${s.cases}` : '—';
    const sk = s.skips != null ? `${s.skips}/${fmtInt(s.frames)} (${s.skipPct}%)` : `— (${fmtInt(s.frames)}f)`;
    const pops = s.pops != null ? `${s.pops}${s.zeroPop != null ? ` (${s.zeroPop}/${s.cases} clean)` : ''}` : '—';
    const grades = (s.sharp || s.soft || s.blurry) ? `${s.sharp} / ${s.soft} / ${s.blurry}` : '—';
    return `<tr>
      <td><code>${esc(name)}</code></td>
      <td class="muted">${esc(s.browser || s.runner || '')}</td>
      <td class="num">${s.cases}</td>
      <td class="num">${zs}</td>
      <td class="num">${sk}</td>
      <td class="num">${pops}</td>
      <td class="num">${grades}</td>
      <td class="num">${s.errors ?? 0}</td>
    </tr>`;
  }).join('\n');

  const fleetRowsHtml = fleetRows.map((r) => {
    const prev = ed5Rows[r.id];
    const flagged = (r.skips || 0) > 0 || (r.pops || 0) > 0 || (r.ghostFrames || 0) > 0 || r.fidGrade === 'blurry' || (r.errors?.length || 0) > 0;
    const cls = skipTone(r.skipPct, r.pops, r.ghostFrames, r.fidGrade, r.errors?.length || 0);
    return `<tr class="mini-row" data-suite="${esc(r.suite)}" data-flag="${flagged ? '1' : '0'}">
      <td class="sc-name"><code>${esc(r.id)}</code><div class="sc-lbl">${esc(r.label || '')} <span class="badge">${esc(r.suite.replace(/^eval-fleet-/, ''))}</span></div></td>
      <td class="hm-cell ${cls}">
        <div class="hm-main">${r.skips}/${r.frames} (${fmt(r.skipPct, 2)}%) ${prev ? deltaBadge(r.skipPct, prev.skipPct) : ''}</div>
        ${prev ? `<div class="hm-sub">Ed.5 ${prev.skipPct.toFixed(2)}%</div>` : ''}
      </td>
      <td class="num">${r.pops ?? 0}</td>
      <td class="num">${r.ghostFrames ? `<strong>${r.ghostFrames}</strong> (${fmt(r.ghostMax, 2)})` : '0'}</td>
      <td>${esc(r.fidGrade || '—')}${r.fidPpt != null ? ` <span class="muted">(${fmt(r.fidPpt, 2)})</span>` : ''}</td>
      <td class="num">${r.hoP50Ms != null ? `${fmt(r.hoP50Ms, 1)} / ${fmt(r.hoMaxMs, 1)} ms` : '—'}</td>
    </tr>`;
  }).join('\n');

  const steppedRowsHtml = steppedRows.map((r) => {
    const over = (r.gpuP95Ms || 0) > 16.67;
    const stagesStr = (r.topStages || []).slice(0, 3).map((s) => `${s.name}:${fmt(s.p95Ms, 1)}ms`).join(', ');
    return `<tr>
      <td class="sc-name"><code>${esc(r.id)}</code><div class="sc-lbl">${esc(r.label || '')}</div></td>
      <td class="num">${fmt(r.jsP50Ms, 2)} / <strong>${fmt(r.jsP95Ms, 2)}</strong> / ${fmt(r.jsMaxMs, 1)} ms</td>
      <td class="num ${over ? 'tone-warn' : 'tone-good'}">${fmt(r.gpuP50Ms, 1)} / <strong>${fmt(r.gpuP95Ms, 1)} ms</strong></td>
      <td class="num">${fmt(r.worstMs, 1)} ms</td>
      <td class="muted" style="font-size:0.78rem">${esc(stagesStr || '—')}</td>
    </tr>`;
  }).join('\n');

  const play4xRowsHtml = play4xRows.map((r) => {
    const cls = (r.ghostFrames || 0) > 0 ? 'tone-hot' : 'tone-good';
    return `<tr>
      <td class="sc-name"><code>${esc(r.id)}</code><div class="sc-lbl">${esc(r.label || '')}</div></td>
      <td class="hm-cell ${cls}"><strong>${r.ghostFrames ?? 0}</strong> / ${r.frames} (${esc(r.ghostGrade || 'none')}${r.ghostMax != null ? `, max ${fmt(r.ghostMax, 2)}` : ''})</td>
      <td class="num">${r.pops ?? 0}</td>
      <td class="num">${r.jsP50Ms != null ? `${fmt(r.jsP50Ms, 2)} / ${fmt(r.jsP95Ms, 2)} ms` : '—'}</td>
      <td class="muted" style="font-size:0.78rem">${esc(r.syncFace || '')}</td>
    </tr>`;
  }).join('\n');

  return `<section class="panel" id="sec-mini">
    <h2>2. ${esc(doc.device.label)} (Headless Metal + Stepped Cost)</h2>
    ${doc.device.caveat ? `<div class="caveat-box"><strong>Honest Confounds:</strong> ${esc(doc.device.caveat)}</div>` : ''}
    ${doc.blankRaf ? `<p class="sub">Blank rAF probe: <strong>${doc.blankRaf.hz} Hz</strong> (lag p50 <strong>${doc.blankRaf.lag?.p50} ms</strong>, p95 ${doc.blankRaf.lag?.p95} ms, max ${doc.blankRaf.lag?.max} ms${baselines?.blankRafP50 ? `; Ed. 5 blank rAF lag was ${baselines.blankRafP50} ms` : ''}).</p>` : ''}
    <h3>Suite Rollup</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Suite</th>
            <th>Mode</th>
            <th class="num">Cases</th>
            <th class="num">Zero-Skip</th>
            <th class="num">Skips / Frames (%)</th>
            <th class="num">Pops</th>
            <th class="num">Sharp/Soft/Blurry</th>
            <th class="num">Errs</th>
          </tr>
        </thead>
        <tbody>${suiteRollupHtml}</tbody>
      </table>
    </div>
    ${fleetRows.length ? `
    <h3>Interactive Real-Time Fleet Matrix (${fleetRows.length} cases · with Ed. 5 Deltas)</h3>
    <div class="toolbar">
      <input id="mini-q" type="search" placeholder="Filter M4 mini scenarios (id, label, suite)..." aria-label="Filter M4 mini scenarios">
      <select id="mini-suite" aria-label="Filter M4 mini suite">
        <option value="all">All fleet suites (${fleetSuites.length})</option>
        ${fleetSuites.map((s) => `<option value="${esc(s)}">${esc(s.replace(/^eval-fleet-/, ''))}</option>`).join('')}
      </select>
      <button id="mini-flag" type="button" aria-pressed="false">Only flagged (skips/pops/ghosts/blurry)</button>
      <span id="mini-count" class="filter-count" aria-live="polite">Showing ${fleetRows.length} / ${fleetRows.length}</span>
    </div>
    <div class="tbl-wrap">
      <table id="mini-tbl">
        <thead>
          <tr>
            <th>Scenario</th>
            <th style="text-align:center">Skips / Frames (%)</th>
            <th class="num">Pops</th>
            <th class="num">Ghosts</th>
            <th>Sharpness</th>
            <th class="num">Handover p50 / max</th>
          </tr>
        </thead>
        <tbody>${fleetRowsHtml}</tbody>
      </table>
    </div>` : ''}
    ${steppedRows.length ? (() => {
      const jsVals = steppedRows.map((r) => r.jsP95Ms).filter(Number.isFinite);
      const maxJs = jsVals.length ? Math.max(...jsVals) : null;
      const jsNote = maxJs != null ? `CPU script p95 stays ≤ ${fmt(maxJs, 2)} ms across all ${steppedRows.length} trace(s).` : `${steppedRows.length} stepped trace(s) measured.`;
      const gpuNote = doc.device.confounded
        ? ' Metal GPU p95 times reflect confounded/contended host capture and represent upper bounds.'
        : ' Metal GPU p95 times reflect end-of-frame GPU sync under virtual 60 Hz pacing.';
      return `
    <h3>Stepped 1/60 s Virtual-Clock CPU + Metal GPU Cost (${steppedRows.length} Core Traces)</h3>
    <p class="sub">${esc(jsNote + gpuNote)}</p>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Trace</th>
            <th class="num">CPU Script p50 / p95 / max</th>
            <th class="num">Metal GPU p50 / p95</th>
            <th class="num">Worst Frame</th>
            <th>Top Stages (p95)</th>
          </tr>
        </thead>
        <tbody>${steppedRowsHtml}</tbody>
      </table>
    </div>`;
    })() : ''}
    ${play4xRows.length ? `
    <h3>Predicated Spherical Charts (<code>projdisc</code> / <code>lambert</code>) &amp; 4× Play Ghosting Spot-Check</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Scenario</th>
            <th style="text-align:center">Ghost Frames</th>
            <th class="num">Pops</th>
            <th class="num">Script p50 / p95</th>
            <th>Meter / Shutter Note</th>
          </tr>
        </thead>
        <tbody>${play4xRowsHtml}</tbody>
      </table>
    </div>` : ''}
    ${doc.notes?.length ? `<ul class="note-list">${doc.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function renderPixelSection(doc, baselines) {
  const status = effectiveDeviceStatus(doc);
  const isOffline = status !== 'ok';
  if (isOffline) {
    return `<section class="panel" id="sec-pixel9">
      <h2>3. ${esc(doc.device.label)} — <span class="pill warn" style="vertical-align:middle">${esc(status.toUpperCase())} AT RUN TIME</span></h2>
      <div class="caveat-box"><strong>Status (${esc(status)}):</strong> ${esc(doc.device.caveat || 'Physical device unreachable during this evaluation run.')}</div>
      ${doc.notes?.length ? `<ul class="note-list">${doc.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      <p class="sub">This report template automatically expands into full SurfaceFlinger + CDP tables when a live <code>pixel9.json</code> replaces the offline stub.</p>
    </section>`;
  }
  const rows = doc.scenarios || [];
  const sfRows = rows.filter((r) => /surfaceflinger|sync-android|^sf/i.test(r.suite) || r.sfHeld != null || r.sfLost != null);
  const sfSet = new Set(sfRows);
  const cdpRows = rows.filter((r) => !sfSet.has(r));
  const ed5Cases = {
    ...(baselines?.syncAndroid?.cases || {}),
    ...(baselines?.benchAndroid?.cases || {}),
    ...(baselines?.surfaceFlinger || {}),
    ...(baselines?.cdp || {}),
    ...(baselines?.cases || {}),
  };

  const suiteRollupHtml = Object.entries(doc.suites || {}).map(([name, s]) => `<tr>
    <td><code>${esc(name)}</code></td>
    <td class="muted">${esc(s.browser || s.runner || '')}</td>
    <td class="num">${s.cases}</td>
    <td class="num">${s.zeroSkip != null ? `${s.zeroSkip}/${s.cases}` : '—'}</td>
    <td class="num">${s.skips != null ? `${s.skips}/${fmtInt(s.frames)} (${s.skipPct}%)` : '—'}</td>
    <td class="num">${s.pops ?? '—'}</td>
    <td class="num">${s.errors ?? 0}</td>
  </tr>`).join('\n');

  const renderRow = (r, showSf) => {
    const prev = ed5Cases[r.id] || ed5Cases[String(r.id || '').replace(/^(?:sf|sync)-/, '')];
    const cls = skipTone(r.skipPct, r.pops, r.ghostFrames, r.fidGrade, r.errors?.length || 0);
    return `<tr>
      <td class="sc-name"><code>${esc(r.id)}</code><div class="sc-lbl">${esc(r.label || '')} <span class="badge">${esc(r.suite)}</span></div></td>
      <td class="hm-cell ${cls}">
        <div class="hm-main">${r.skips}/${r.frames} (${fmt(r.skipPct, 2)}%) ${prev ? deltaBadge(r.skipPct, prev.skipPct) : ''}</div>
        ${prev && Number.isFinite(prev.skipPct) ? `<div class="hm-sub">Ed.5 ${prev.skipPct.toFixed(2)}%</div>` : ''}
      </td>
      ${showSf ? `<td class="num">${r.sfHeld != null || r.sfLost != null ? `${r.sfHeld ?? 0} / ${r.sfLost ?? 0}` : '—'}</td>` : `<td class="num">${r.p99Fps != null ? `${fmt(r.p99Fps, 1)} fps` : '—'}</td>`}
      <td class="num">${r.pops ?? '—'}</td>
      <td class="num">${r.ghostFrames ?? '—'}</td>
      <td class="num">${r.jsP50Ms != null ? `${fmt(r.jsP50Ms, 1)} / ${fmt(r.jsP95Ms ?? r.jsMaxMs, 1)} ms` : (r.hoMaxMs != null ? `ho ${fmt(r.hoP50Ms, 1)}/${fmt(r.hoMaxMs, 1)} ms` : '—')}</td>
    </tr>`;
  };

  return `<section class="panel" id="sec-pixel9">
    <h2>3. Physical ${esc(doc.device.label)} Deep-Dive</h2>
    ${doc.device.caveat ? `<div class="caveat-box">${esc(doc.device.caveat)}</div>` : ''}
    ${suiteRollupHtml ? `
    <h3>Suite Rollup</h3>
    <div class="tbl-wrap"><table><thead><tr><th>Suite</th><th>Runner / Mode</th><th class="num">Cases</th><th class="num">Zero-Skip</th><th class="num">Skips / Frames (%)</th><th class="num">Pops</th><th class="num">Errs</th></tr></thead><tbody>${suiteRollupHtml}</tbody></table></div>` : ''}
    ${sfRows.length ? `
    <h3>SurfaceFlinger-Verified Runs (${sfRows.length} cases)</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr><th>Scenario</th><th style="text-align:center">Skips / Frames (%)</th><th class="num">SF Held / Lost</th><th class="num">Pops</th><th class="num">Ghosts</th><th class="num">Timing</th></tr>
        </thead>
        <tbody>${sfRows.map((r) => renderRow(r, true)).join('\n')}</tbody>
      </table>
    </div>` : ''}
    ${cdpRows.length ? `
    <h3>CDP Benchmark Runs (${cdpRows.length} cases)</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr><th>Scenario</th><th style="text-align:center">Skips / Frames (%)</th><th class="num">1% p99 FPS</th><th class="num">Pops</th><th class="num">Ghosts</th><th class="num">JS p50 / p95</th></tr>
        </thead>
        <tbody>${cdpRows.map((r) => renderRow(r, false)).join('\n')}</tbody>
      </table>
    </div>` : ''}
    ${doc.notes?.length ? `<ul class="note-list">${doc.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function renderTelemetrySnapshotSection(snap, prevCommit, curBuildId, milestones) {
  let html = '';
  if (Array.isArray(milestones) && milestones.length) {
    html += `<section class="panel" id="sec-milestones">
      <h2>4a. What Shipped Since Prior Edition (${esc(prevCommit || 'prev')} → ${esc(curBuildId)})</h2>
      <div class="ms-grid">
        ${milestones.map((m) => `<div class="ms-card">
          <div class="ms-head"><code>${esc(m.commit || m.sha || '')}</code><strong>${esc(m.title)}</strong></div>
          <p>${esc(m.summary || m.detail || '')}</p>
        </div>`).join('\n')}
      </div>
    </section>`;
  }

  if (!snap) return html;
  const t = snap.totals || {};
  const sb = snap.skipBreakdown || {};
  const anoms = Array.isArray(snap.anomaliesTop) ? snap.anomaliesTop : [];
  const builds = Array.isArray(snap.builds) ? snap.builds : [];
  const devs = Array.isArray(snap.devices) ? snap.devices : [];
  const hotspots = Array.isArray(snap.hotspots) ? snap.hotspots : [];

  const rawWindow = String(snap.window || 'recent').replace(/^app=orbiflow\s*/i, '').replace(/^\((.*)\)$/, '$1').trim() || 'recent';
  html += `<section class="panel" id="sec-telemetry">
    <h2>4b. Live Production Telemetry (<code>app=orbiflow</code> · ${esc(rawWindow)})</h2>
    <p class="sub">Cached collector snapshot (${esc(snap.capturedAtUtc || '')}; zero live API fetches during report build; visitor IPs/locations omitted).</p>
    <div class="kpi-strip">
      <div class="kpi-box"><span class="k-lbl">Episodes</span><strong>${fmtInt(t.ops)}</strong><small class="muted">${fmtInt(t.smoothOps)} smooth · ${fmtInt(t.skippedOps)} skipped</small></div>
      <div class="kpi-box"><span class="k-lbl">Skip Rate / 1k</span><strong>${fmt(t.skipPer1k, 2)}</strong><small class="muted">${fmtInt(t.skips)} / ${fmtInt(t.frames)} frames</small></div>
      <div class="kpi-box"><span class="k-lbl">Pops</span><strong>${fmtInt(t.pops)}</strong><small class="muted">across live sessions</small></div>
      <div class="kpi-box"><span class="k-lbl">Anomalies / Max Ghost</span><strong>${fmtInt(t.anomalies)}</strong><small class="muted">maxGhost ${fmt(t.maxGhost, 2)}</small></div>
    </div>
    ${Object.keys(sb).length ? `<div class="meta-row" style="margin:12px 0">
      <span class="pill">Skip causes:</span>
      ${Object.entries(sb).map(([k, v]) => `<span class="pill">${esc(k)}: <strong>${fmtInt(v)}</strong></span>`).join('')}
    </div>` : ''}
    ${anoms.length ? `<div class="meta-row" style="margin:0 0 14px">
      <span class="pill">Top anomalies:</span>
      ${anoms.slice(0, 8).map((a) => `<span class="pill warn">${esc(a.kind)}: <strong>${fmtInt(a.count)}</strong></span>`).join('')}
    </div>` : ''}
    ${builds.length ? `
    <h3>Progression by Build SHA</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr><th>Build SHA</th><th class="num">Ops</th><th class="num">Skips</th><th class="num">Skips / 1k</th><th class="num">Pops</th><th class="num">Pops / 1k</th><th class="num">GPU p95</th><th class="num">Max Delay</th></tr>
        </thead>
        <tbody>
          ${builds.map((b) => `<tr>
            <td><code>${esc(b.sha)}</code></td>
            <td class="num">${fmtInt(b.ops)}</td>
            <td class="num">${fmtInt(b.skips)}</td>
            <td class="num ${b.ratePer1k >= 50 ? 'tone-hot' : b.ratePer1k >= 15 ? 'tone-warn' : 'tone-good'}"><strong>${fmt(b.ratePer1k, 2)}</strong></td>
            <td class="num">${fmtInt(b.pops)}</td>
            <td class="num">${fmt(b.popPer1k, 2)}</td>
            <td class="num">${b.gpuP95Ms != null ? `${fmt(b.gpuP95Ms, 2)} ms` : '—'}</td>
            <td class="num">${b.maxDelayMs != null ? `${fmt(b.maxDelayMs, 1)} ms` : '—'}</td>
          </tr>`).join('\n')}
        </tbody>
      </table>
    </div>` : ''}
    ${devs.length ? `
    <h3>Live Telemetry by Device</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr><th>Device Profile</th><th>Class</th><th class="num">Ops (Skipped)</th><th class="num">Skips</th><th class="num">Skips / 1k</th><th class="num">Worst Delay</th></tr>
        </thead>
        <tbody>
          ${devs.map((d) => `<tr>
            <td><strong>${esc(d.device)}</strong></td>
            <td class="muted">${esc(d.cls || '')}</td>
            <td class="num">${fmtInt(d.ops)} (${fmtInt(d.skippedOps)})</td>
            <td class="num">${fmtInt(d.skips)}</td>
            <td class="num ${d.ratePer1k >= 50 ? 'tone-hot' : d.ratePer1k >= 10 ? 'tone-warn' : 'tone-good'}"><strong>${fmt(d.ratePer1k, 2)}</strong></td>
            <td class="num">${d.worstDelayMs != null ? `${fmt(d.worstDelayMs, 1)} ms` : '—'}</td>
          </tr>`).join('\n')}
        </tbody>
      </table>
    </div>` : ''}
    ${hotspots.length ? `
    <h3>Top Production Hotspots</h3>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr><th>View</th><th>Action</th><th>Device</th><th class="num">Skips</th><th class="num">Skips / 1k</th><th>Replay Command</th></tr>
        </thead>
        <tbody>
          ${hotspots.map((h) => `<tr>
            <td><code>${esc(h.view)}</code></td>
            <td>${esc(h.action)}</td>
            <td>${esc(h.device)}</td>
            <td class="num">${fmtInt(h.skips)}</td>
            <td class="num tone-hot"><strong>${fmt(h.ratePer1k, 2)}</strong></td>
            <td><code>${esc(h.repro || '')}</code></td>
          </tr>`).join('\n')}
        </tbody>
      </table>
    </div>` : ''}
  </section>`;

  return html;
}

function renderFixQueueSection(fixQueue) {
  if (!Array.isArray(fixQueue) || !fixQueue.length) return '';
  return `<section class="panel" id="sec-queue">
    <h2>5. Prioritized Fix Queue (P0 / P1 / P2)</h2>
    <div class="fq-grid">
      ${fixQueue.map((item) => {
        const prio = String(item.priority || 'P1');
        const cls = /^P0/i.test(prio) ? 'hot' : /^P1/i.test(prio) ? 'warn' : 'good';
        return `<article class="fq-card">
          <div class="fq-head">
            <span class="pill ${cls}">${esc(prio)}</span>
            ${item.tag ? `<span class="badge">${esc(item.tag)}</span>` : ''}
          </div>
          <h3>${esc(item.title)}</h3>
          ${item.impact ? `<p><strong>Impact:</strong> ${esc(item.impact)}</p>` : ''}
          ${item.action || item.detail ? `<p><strong>Action:</strong> ${esc(item.action || item.detail)}</p>` : ''}
        </article>`;
      }).join('\n')}
    </div>
  </section>`;
}

/** Build the unified State-of-Jerk Edition HTML + compact embedded `#report-data`, gated by privacy.mjs. */
export function renderStateOfJerkHtml({
  edition = null,
  date = new Date().toISOString().slice(0, 10),
  title = '',
  subtitle = '',
  devices = [],
  prevEdition = null,
  telemetry = null,
  notes = null,
  privacyOpts = {},
} = {}) {
  const meta = notes && typeof notes === 'object' ? scrubObject(notes, privacyOpts) : {};
  const normalizedDevices = (devices || []).map((d, idx) => {
    const fmtKind = detectRunnerFormat(d);
    if (fmtKind === 'soj-eval') {
      const scrubbed = scrubObject(d, privacyOpts);
      scrubbed.device = { ...(scrubbed.device || {}), status: effectiveDeviceStatus(scrubbed) };
      return scrubbed;
    }
    return normalizeToSojEval(d, {
      device: { id: `device-${idx + 1}`, label: d?.deviceLabel || d?.meta?.label || `Device ${idx + 1}` },
      privacyOpts,
    });
  });

  const summaries = normalizedDevices.map((d) => summarizeSojEval(d, { top: 8 }));
  const devBuild = normalizedDevices.find((d) => d.build?.buildId)?.build || {};
  const buildInfo = {
    buildId: meta.build?.buildId || devBuild.buildId || 'unknown',
    repoCommit: meta.build?.repoCommit || devBuild.repoCommit || '',
    artifactCommit: meta.build?.artifactCommit || devBuild.artifactCommit || '',
    htmlSha256: meta.build?.htmlSha256 || devBuild.htmlSha256 || '',
  };
  const resolvedEdition = Number.isFinite(edition) && edition > 0
    ? edition
    : (meta.edition || (prevEdition?.edition ? prevEdition.edition + 1 : 6));
  const dateLabel = meta.dateLabel || date;
  const pageTitle = title || meta.title || `Orbiflow · The State of Jerk — Edition ${resolvedEdition} (${dateLabel})`;
  const leadText = subtitle || meta.subtitle || meta.lead
    || `Cross-device Orbiflow smoothness, latency, fidelity, and GPU/CPU frame-budget evaluation on build ${buildInfo.buildId}.`;

  const totalScenarios = normalizedDevices.reduce((s, d) => s + (d.scenarios?.length || 0), 0);
  const totalErrors = summaries.reduce((s, x) => s + (x.totals.errors || 0), 0);

  // Classify specialized device sections vs generic cross-device fallback
  const ipadDoc = normalizedDevices.find((d) => /ipad/i.test(d.device.id) || /ipad/i.test(d.device.label));
  const miniDoc = normalizedDevices.find((d) => /mini|desktop|m4|m5/i.test(d.device.id) && d !== ipadDoc);
  const pixelDoc = normalizedDevices.find((d) => /pixel|android/i.test(d.device.id) || /pixel|android/i.test(d.device.label));
  const specializedSet = new Set([ipadDoc, miniDoc, pixelDoc].filter(Boolean));
  const genericDocs = normalizedDevices.filter((d) => !specializedSet.has(d));

  // Build union rows for #report-data (and generic cross-device matrix when needed)
  const rowMap = new Map();
  for (const doc of normalizedDevices) {
    const devId = doc.device.id;
    for (const sc of (doc.scenarios || [])) {
      const rowKey = `${sc.suite}::${sc.id}`;
      if (!rowMap.has(rowKey)) {
        rowMap.set(rowKey, { id: sc.id, suite: sc.suite, label: sc.label || sc.id, hash: sc.hash || '', cells: {} });
      }
      rowMap.get(rowKey).cells[devId] = sc;
    }
  }
  const unionRows = [...rowMap.values()];

  const reportData = scrubObject({
    schema: 'orbiflow-soj-report/v1',
    edition: resolvedEdition,
    date: dateLabel,
    generatedAt: new Date().toISOString(),
    build: buildInfo,
    previousEdition: meta.previousEdition || (prevEdition ? { edition: prevEdition.edition, commit: prevEdition.commit } : null),
    devices: summaries.map((s) => ({
      id: s.device.id,
      label: s.device.label,
      platform: s.device.platform,
      browser: s.device.browser,
      status: s.device.status,
      confounded: s.device.confounded,
      caveat: s.device.caveat,
      blankRaf: s.blankRaf,
      totals: s.totals,
      suites: s.suites,
      hotspots: s.hotspots,
    })),
    rows: unionRows.map((r) => ({
      id: r.id,
      suite: r.suite,
      label: r.label,
      hash: r.hash,
      cells: Object.fromEntries(Object.entries(r.cells).map(([devId, c]) => [devId, {
        ok: c.ok,
        frames: c.frames,
        skips: c.skips,
        skipPct: c.skipPct,
        pops: c.pops,
        fidGrade: c.fidGrade,
        ghostFrames: c.ghostFrames,
        hoP50Ms: c.hoP50Ms,
        hoMaxMs: c.hoMaxMs,
        jsP50Ms: c.jsP50Ms,
        jsP95Ms: c.jsP95Ms,
        gpuP50Ms: c.gpuP50Ms,
        gpuP95Ms: c.gpuP95Ms,
        p99Fps: c.p99Fps ?? null,
        errors: c.errors,
      }])),
    })),
  }, privacyOpts);

  // Executive device scorecards
  const cardsHtml = summaries.map((s) => {
    const t = s.totals;
    const devStatus = String(s.device?.status || (t.cases > 0 ? 'ok' : 'unavailable'));
    const isUnavailable = devStatus !== 'ok';
    const hasSkips = t.skipMeasuredCases > 0;
    // Prefer real-input SurfaceFlinger rate for Android hero pill so synthetic CDP slow-drag cadence does not dominate
    const realSf = s.suites?.['sync-android-real-input'];
    const allSf = s.suites?.['sync-android'];
    const heroSkipPct = realSf && Number.isFinite(realSf.skipPct) ? realSf.skipPct : t.skipPct;
    const pillClass = isUnavailable ? 'warn'
      : (t.errors > 0 || (heroSkipPct ?? 0) > 5.0) ? 'hot'
      : ((heroSkipPct ?? 0) >= 1.0) ? 'warn' : 'good';
    const pillText = isUnavailable
      ? devStatus.toUpperCase()
      : (realSf && Number.isFinite(realSf.skipPct)
        ? `${fmt(realSf.skipPct, 2)}% real-input${allSf ? ` · ${allSf.cases}/${allSf.cases} SF` : ''}`
        : (hasSkips ? `${t.zeroSkip}/${t.skipMeasuredCases} zero-skip · ${t.skipPct}%` : `${t.cases} cases · ${t.errors} err`));
    return `<article class="card${isUnavailable ? ' card-muted' : ''}">
      <div class="card-head">
        <h3>${esc(s.device.label)}</h3>
        <span class="pill ${pillClass}">${esc(pillText)}</span>
      </div>
      <div class="meta-small">${esc([s.device.platform, s.device.browser].filter(Boolean).join(' · '))}</div>
      ${s.device.confounded ? `<div class="meta-small"><span class="pill warn" style="font-size:0.72rem;padding:1px 7px">Confounded / Caveated</span></div>` : ''}
      ${isUnavailable
        ? `<p class="muted" style="margin:8px 0 0;font-size:0.86rem">${esc(s.device.caveat || 'Unavailable during run; see section below.')}</p>`
        : `<div class="kpi-grid">
          <div><span class="k-lbl">${realSf ? `Real-Input SF (${realSf.cases})` : 'Skips / Frames'}</span><strong>${realSf ? `${realSf.skips}/${fmtInt(realSf.frames)} (${fmt(realSf.skipPct, 2)}%)` : (hasSkips ? `${fmtInt(t.skips)} / ${fmtInt(t.frames)}` : '—')}</strong></div>
          <div><span class="k-lbl">Pops / Ghosts</span><strong>${t.pops ?? '—'} / ${fmtInt(t.ghostFrames)}</strong></div>
          <div><span class="k-lbl">Sharp / Soft / Blurry</span><strong>${t.sharp} / ${t.soft} / ${t.blurry}</strong></div>
          <div><span class="k-lbl">Max JS / GPU p95</span><strong>${t.maxJsP95Ms != null ? `${fmt(t.maxJsP95Ms)} ms` : '—'} / ${t.maxGpuP95Ms != null ? `${fmt(t.maxGpuP95Ms)} ms` : '—'}</strong></div>
        </div>`}
    </article>`;
  }).join('\n');

  // Honest Caveats banner collecting all device caveats + offline targets
  const caveatItems = normalizedDevices
    .filter((d) => d.device.confounded || effectiveDeviceStatus(d) !== 'ok')
    .map((d) => `<li><strong>${esc(d.device.label)}:</strong> ${esc(d.device.caveat || effectiveDeviceStatus(d))}</li>`);
  const caveatsHtml = caveatItems.length
    ? `<div class="caveat-box" style="margin-bottom:20px"><strong>Honest Evaluation Caveats:</strong><ul style="margin:6px 0 0;padding-left:20px">${caveatItems.join('')}</ul></div>`
    : '';

  // Generic cross-device matrix when additional/non-specialized devices are provided (or no meta)
  let genericMatrixHtml = '';
  if (genericDocs.length || (!ipadDoc && !miniDoc && !pixelDoc && unionRows.length)) {
    const cols = genericDocs.length ? genericDocs : normalizedDevices;
    const suitesList = [...new Set(unionRows.map((r) => r.suite))];
    const gRows = unionRows.map((r) => {
      const cells = cols.map((d) => {
        const c = r.cells[d.device.id];
        if (!c) return '<td class="hm-cell tone-na">—</td>';
        const cls = skipTone(c.skipPct, c.pops, c.ghostFrames, c.fidGrade, c.errors?.length || 0);
        const main = c.skips != null ? `${c.skips}/${c.frames} (${fmt(c.skipPct, 1)}%)` : `${fmt((c.jsP95Ms || 0) + (c.gpuP95Ms || 0), 1)} ms`;
        return `<td class="hm-cell ${cls}"><div class="hm-main">${esc(main)}</div></td>`;
      }).join('');
      return `<tr><td class="sc-name"><code>${esc(r.id)}</code><div class="sc-lbl">${esc(r.label)} <span class="badge">${esc(r.suite)}</span></div></td>${cells}</tr>`;
    }).join('\n');
    genericMatrixHtml = `<section class="panel">
      <h2>Scenario Matrix (${unionRows.length} rows across ${suitesList.length} suite(s))</h2>
      <div class="tbl-wrap"><table><thead><tr><th>Scenario</th>${cols.map((d) => `<th style="text-align:center">${esc(d.device.label)}</th>`).join('')}</tr></thead><tbody>${gRows}</tbody></table></div>
    </section>`;
  }

  // Fallback markdown telemetry if structured telemetrySnapshot is not in meta
  let fallbackTelemetryHtml = '';
  if (!meta.telemetrySnapshot && telemetry && (telemetry.bullets?.length || telemetry.tables?.length)) {
    fallbackTelemetryHtml = `<section class="panel">
      <h2>Live Production Telemetry (Cached Snapshot)</h2>
      ${telemetry.bullets?.length ? `<ul>${telemetry.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
      ${(telemetry.tables || []).map((tb) => `<h3>${esc(tb.title)}</h3><div class="tbl-wrap"><table><thead><tr>${tb.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${tb.rows.slice(0, 20).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('\n')}
    </section>`;
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle)}</title>
<style>
  :root {
    --bg: #ffffff; --card: #f7f8fa; --ink: #18191e; --muted: #4b515c; --line: #e2e5ea;
    --accent: #2b4acb; --accent-soft: #eef2ff;
    --good: #0f766e; --good-soft: #e6f4f1;
    --warn: #9a5800; --warn-soft: #fef6e4;
    --hot: #b42318; --hot-soft: #fef2f2;
    --na-bg: #f1f5f9; --na-fg: #64748b;
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--ink); }
  body { font: 15.5px/1.55 var(--sans); -webkit-text-size-adjust: 100%; overflow-x: clip; }
  .shell { max-width: 1220px; margin: 0 auto; padding: 24px clamp(14px, 3.6vw, 32px) 72px; }
  .eyebrow { font-size: 0.78rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; }
  h1 { font-size: clamp(1.5rem, 3.1vw, 2.2rem); line-height: 1.18; letter-spacing: -0.02em; margin: 0 0 10px; }
  h2 { font-size: clamp(1.15rem, 2.1vw, 1.44rem); line-height: 1.25; margin: 0 0 10px; letter-spacing: -0.015em; }
  h3 { font-size: 1rem; margin: 18px 0 8px; }
  .lead { font-size: 1.02rem; color: var(--muted); max-width: 82ch; margin: 0 0 14px; }
  .sub { font-size: 0.88rem; color: var(--muted); margin: 0 0 12px; }
  .meta-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 18px; }
  .pill { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; background: var(--card); border: 1px solid var(--line); font-size: 0.8rem; font-weight: 600; color: var(--ink); }
  .pill.good { background: var(--good-soft); border-color: #bfe4dc; color: var(--good); }
  .pill.warn { background: var(--warn-soft); border-color: #f3dba4; color: var(--warn); }
  .pill.hot { background: var(--hot-soft); border-color: #f5c2c0; color: var(--hot); }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 14px; margin-bottom: 18px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 16px; }
  .card-muted { opacity: 0.9; border-style: dashed; }
  .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
  .card-head h3 { margin: 0; font-size: 1.02rem; }
  .meta-small { font-size: 0.82rem; color: var(--muted); margin-bottom: 4px; }
  .caveat-box { font-size: 0.88rem; color: var(--warn); background: var(--warn-soft); border: 1px solid #f3dba4; border-radius: 10px; padding: 12px 14px; margin: 0 0 14px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: 10px; }
  .kpi-grid > div, .kpi-box { background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; }
  .kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin: 12px 0; }
  .kpi-box strong { display: block; font-size: 1.2rem; font-variant-numeric: tabular-nums; }
  .k-lbl { display: block; font-size: 0.72rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.03em; }
  .kpi-grid strong { font-size: 0.92rem; font-variant-numeric: tabular-nums; }
  .panel { background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin-bottom: 20px; }
  .legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 0.82rem; color: var(--muted); margin-bottom: 12px; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .dot { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
  .evo-grid { display: grid; gap: 14px; }
  .evo-group { border-top: 1px solid var(--line); padding-top: 10px; }
  .evo-group:first-child { border-top: 0; padding-top: 0; }
  .evo-head { font-weight: 650; font-size: 0.9rem; margin-bottom: 6px; }
  .evo-row { display: grid; grid-template-columns: minmax(150px, 195px) minmax(110px, 1fr) minmax(220px, 285px); gap: 10px; align-items: center; margin: 4px 0; font-size: 0.82rem; }
  .evo-lbl { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .evo-track { height: 12px; background: var(--card); border-radius: 999px; overflow: hidden; border: 1px solid var(--line); }
  .evo-fill { height: 100%; border-radius: 999px; }
  .bar-now { background: var(--accent); }
  .bar-hist { background: #94a3b8; }
  .bar-muted { background: #cbd5e1; }
  .evo-val { font-variant-numeric: tabular-nums; white-space: normal; overflow-wrap: anywhere; line-height: 1.3; }
  .toc { display: flex; flex-wrap: wrap; gap: 6px 10px; margin: 0 0 18px; padding: 10px 12px; background: var(--card); border: 1px solid var(--line); border-radius: 10px; font-size: 0.82rem; }
  .toc a { color: var(--accent); text-decoration: none; font-weight: 600; }
  .toc a:hover { text-decoration: underline; }
  .filter-count { display: inline-flex; align-items: center; font-size: 0.82rem; color: var(--muted); font-variant-numeric: tabular-nums; padding: 0 4px; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
  .toolbar input, .toolbar select, .toolbar button { min-height: 40px; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); font: inherit; color: var(--ink); }
  .toolbar button { cursor: pointer; font-weight: 600; }
  .toolbar button[aria-pressed="true"], .toolbar button.active { background: var(--ink); color: #fff; border-color: var(--ink); }
  .tbl-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
  th, td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
  th { background: var(--card); font-weight: 650; white-space: nowrap; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sc-name code { font-family: var(--mono); font-size: 0.81rem; font-weight: 600; }
  .sc-lbl { font-size: 0.77rem; color: var(--muted); }
  .badge { display: inline-block; padding: 1px 6px; border-radius: 5px; background: var(--accent-soft); color: var(--accent); font-size: 0.72rem; font-weight: 600; }
  .muted { color: var(--muted); }
  .hm-cell { text-align: center; min-width: 128px; border-left: 1px solid #fff; }
  .hm-main { font-weight: 700; font-size: 0.84rem; font-variant-numeric: tabular-nums; }
  .hm-sub { font-size: 0.73rem; opacity: 0.9; font-variant-numeric: tabular-nums; }
  .delta { display: inline-block; font-size: 0.72rem; font-weight: 700; padding: 0 4px; border-radius: 4px; margin-left: 3px; }
  .delta-good { background: rgba(15, 118, 110, 0.14); color: var(--good); }
  .delta-bad { background: rgba(180, 35, 24, 0.14); color: var(--hot); }
  .delta-flat { background: rgba(75, 81, 92, 0.1); color: var(--muted); }
  .tone-good { background: var(--good-soft); color: var(--good); }
  .tone-warn { background: var(--warn-soft); color: var(--warn); }
  .tone-hot { background: var(--hot-soft); color: var(--hot); }
  .tone-na { background: var(--na-bg); color: var(--na-fg); }
  .note-list { margin: 12px 0 0; padding-left: 20px; font-size: 0.86rem; color: var(--muted); }
  .note-list li { margin: 4px 0; }
  .ms-grid, .fq-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
  .ms-card, .fq-card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 14px; font-size: 0.87rem; }
  .ms-head, .fq-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 6px; }
  .ms-card p, .fq-card p { margin: 6px 0 0; color: var(--muted); }
  .fq-card h3 { margin: 4px 0 6px; font-size: 0.96rem; }
  code { font-family: var(--mono); font-size: 0.86em; }
  @media (max-width: 680px) {
    .cards, .ms-grid, .fq-grid { grid-template-columns: 1fr; }
    .evo-row { grid-template-columns: 1fr; gap: 4px; }
    .evo-val { white-space: normal; }
    .toolbar input, .toolbar select, .toolbar button { width: 100%; }
  }
</style>
</head>
<body>
<div class="shell">
  <header>
    <div class="eyebrow">Orbiflow Performance Report · Edition ${esc(resolvedEdition)} · ${esc(dateLabel)}</div>
    <h1>${esc(pageTitle)}</h1>
    <p class="lead">${esc(leadText)}</p>
    <div class="meta-row">
      <span class="pill">Build <code>${esc(buildInfo.buildId)}</code></span>
      ${buildInfo.repoCommit ? `<span class="pill">Repo <code>${esc(buildInfo.repoCommit)}</code></span>` : ''}
      ${buildInfo.artifactCommit ? `<span class="pill">Artifact <code>${esc(buildInfo.artifactCommit)}</code></span>` : ''}
      ${meta.previousEdition?.commit ? `<span class="pill">Prev Ed.${esc(meta.previousEdition.edition)}: <code>${esc(meta.previousEdition.commit)}</code></span>` : ''}
      <span class="pill">${normalizedDevices.length} target(s) · ${totalScenarios} scenario run(s)</span>
      <span class="pill ${totalErrors === 0 ? 'good' : 'hot'}">${totalErrors === 0 ? 'Zero-Error Gate: PASS' : `${totalErrors} error(s)`}</span>
      <span class="pill good">Telemetry OFF (staged local build)</span>
      <a class="pill" href="https://yaroslavvb.github.io/orbiflow/" target="_blank" rel="noopener">App (GitHub Pages) ↗</a>
      <a class="pill" href="https://spacesheep.dev/@yaroslavvb/orbiflow" target="_blank" rel="noopener">App (Spacesheep) ↗</a>
    </div>
    <nav class="toc" aria-label="Report sections">
      ${Array.isArray(meta.historicalEvolution) && meta.historicalEvolution.length ? '<a href="#sec-evolution">Evolution Chart</a>' : ''}
      ${ipadDoc ? '<a href="#sec-ipad">1. M1 iPad Pro</a>' : ''}
      ${miniDoc ? '<a href="#sec-mini">2. M4 Mac mini</a>' : ''}
      ${pixelDoc ? '<a href="#sec-pixel9">3. Pixel 9 Pro XL</a>' : ''}
      ${Array.isArray(meta.milestonesSinceEd5 || meta.milestones) && (meta.milestonesSinceEd5 || meta.milestones).length ? '<a href="#sec-milestones">4a. Milestones</a>' : ''}
      ${meta.telemetrySnapshot ? '<a href="#sec-telemetry">4b. Live Telemetry</a>' : ''}
      ${Array.isArray(meta.fixQueue) && meta.fixQueue.length ? '<a href="#sec-queue">5. Fix Queue</a>' : ''}
    </nav>
  </header>

  <section class="cards">${cardsHtml}</section>
  ${caveatsHtml}
  ${renderEvolutionChart(meta.historicalEvolution)}
  ${ipadDoc ? renderIpadSection(ipadDoc, meta.ed5Baselines?.ipadM1) : ''}
  ${miniDoc ? renderMiniSection(miniDoc, meta.ed5Baselines?.m4Mini) : ''}
  ${pixelDoc ? renderPixelSection(pixelDoc, meta.ed5Baselines?.pixel9) : ''}
  ${genericMatrixHtml}
  ${renderTelemetrySnapshotSection(meta.telemetrySnapshot, meta.previousEdition?.commit || prevEdition?.commit, buildInfo.buildId, meta.milestonesSinceEd5 || meta.milestones)}
  ${fallbackTelemetryHtml}
  ${renderFixQueueSection(meta.fixQueue)}
</div>
<script id="report-data" type="application/json">${escJsonForScript(reportData)}</script>
<script>
(() => {
  const qEl = document.getElementById('mini-q');
  const sEl = document.getElementById('mini-suite');
  const fEl = document.getElementById('mini-flag');
  const cEl = document.getElementById('mini-count');
  if (!qEl || !sEl || !fEl) return;
  const rows = [...document.querySelectorAll('#mini-tbl tbody tr.mini-row')];
  let onlyFlagged = false;
  function apply() {
    const q = (qEl.value || '').trim().toLowerCase();
    const s = sEl.value;
    let shown = 0;
    for (const r of rows) {
      const ok = (s === 'all' || r.dataset.suite === s)
        && (!onlyFlagged || r.dataset.flag === '1')
        && (!q || r.textContent.toLowerCase().includes(q));
      r.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }
    if (cEl) cEl.textContent = 'Showing ' + shown + ' / ' + rows.length;
  }
  qEl.addEventListener('input', apply);
  sEl.addEventListener('change', apply);
  fEl.addEventListener('click', () => {
    onlyFlagged = !onlyFlagged;
    fEl.setAttribute('aria-pressed', String(onlyFlagged));
    fEl.classList.toggle('active', onlyFlagged);
    apply();
  });
})();
</script>
</body>
</html>`;

  // Mandatory privacy gate BEFORE returning or writing a single byte
  assertCleanForPublish(html, { label: `state-of-jerk-ed${resolvedEdition}.html`, ...privacyOpts });

  return {
    html,
    reportData,
    edition: resolvedEdition,
    buildId: buildInfo.buildId,
    deviceCount: normalizedDevices.length,
    rowCount: unionRows.length,
  };
}

function parseCli(argv) {
  const opt = {
    edition: null,
    date: new Date().toISOString().slice(0, 10),
    title: '',
    subtitle: '',
    devices: [],
    prevHtml: null,
    telemetryMd: null,
    notes: null,
    out: null,
    dataOut: null,
    compact: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opt.help = true;
    else if (a === '--compact') opt.compact = true;
    else if (a === '--edition' && argv[i + 1]) opt.edition = Number(argv[++i]);
    else if (a === '--date' && argv[i + 1]) opt.date = argv[++i];
    else if (a === '--title' && argv[i + 1]) opt.title = argv[++i];
    else if (a === '--subtitle' && argv[i + 1]) opt.subtitle = argv[++i];
    else if ((a === '--device' || a === '--in') && argv[i + 1]) opt.devices.push(argv[++i]);
    else if (a === '--prev-html' && argv[i + 1]) opt.prevHtml = argv[++i];
    else if (a === '--telemetry-md' && argv[i + 1]) opt.telemetryMd = argv[++i];
    else if ((a === '--notes' || a === '--meta') && argv[i + 1]) opt.notes = argv[++i];
    else if (a === '--out' && argv[i + 1]) opt.out = argv[++i];
    else if (a === '--data-out' && argv[i + 1]) opt.dataOut = argv[++i];
    else throw new Error(`Unknown option: ${a}`);
  }
  return opt;
}

export function runRenderCli(argv) {
  const opt = parseCli(argv);
  if (opt.help) {
    console.log(
      'Usage: node tools/perf/soj-report.mjs --device <file.json> [--device ...] --out <report.html>\n'
      + '       [--edition <N>] [--meta <edN-meta.json>] [--date YYYY-MM-DD] [--title "..."]\n'
      + '       [--prev-html <prev.html>] [--telemetry-md <snapshot.md>] [--data-out <data.json>] [--compact]',
    );
    return { ok: true, help: true };
  }
  if (!opt.devices.length) throw new Error('Provide at least one --device <json> input');
  if (!opt.out) throw new Error('Missing required --out <html-path>');

  const loadedDevices = opt.devices.map((p) => JSON.parse(fs.readFileSync(path.resolve(p), 'utf8')));
  const prevEdition = opt.prevHtml && fs.existsSync(path.resolve(opt.prevHtml))
    ? extractPrevEditionSummary(fs.readFileSync(path.resolve(opt.prevHtml), 'utf8'))
    : null;
  const telemetry = opt.telemetryMd && fs.existsSync(path.resolve(opt.telemetryMd))
    ? parseTelemetryMarkdown(fs.readFileSync(path.resolve(opt.telemetryMd), 'utf8'))
    : null;
  const notes = opt.notes && fs.existsSync(path.resolve(opt.notes))
    ? JSON.parse(fs.readFileSync(path.resolve(opt.notes), 'utf8'))
    : null;

  const rendered = renderStateOfJerkHtml({
    edition: opt.edition,
    date: opt.date,
    title: opt.title,
    subtitle: opt.subtitle,
    devices: loadedDevices,
    prevEdition,
    telemetry,
    notes,
  });

  const outAbs = path.resolve(opt.out);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(outAbs, rendered.html, 'utf8');

  if (opt.dataOut) {
    const dataStr = JSON.stringify(rendered.reportData, null, 2);
    assertCleanForPublish(dataStr, { label: opt.dataOut });
    const dataAbs = path.resolve(opt.dataOut);
    fs.mkdirSync(path.dirname(dataAbs), { recursive: true });
    fs.writeFileSync(dataAbs, dataStr, 'utf8');
  }

  const summary = {
    ok: true,
    edition: rendered.edition,
    buildId: rendered.buildId,
    devices: rendered.deviceCount,
    rows: rendered.rowCount,
    bytes: Buffer.byteLength(rendered.html, 'utf8'),
    leakCheck: 'clean',
    out: opt.out,
  };
  if (opt.compact) {
    console.log(JSON.stringify(summary));
  } else {
    console.log(`Rendered State of Jerk Ed. ${rendered.edition} (build ${rendered.buildId}, ${rendered.deviceCount} devices, ${rendered.rowCount} rows, ${summary.bytes} bytes, privacy gate: CLEAN) -> ${opt.out}`);
  }
  return summary;
}

const isMain = (() => {
  try {
    return !!(process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    runRenderCli(process.argv.slice(2));
  } catch (err) {
    console.error(err?.message || String(err));
    process.exit(err?.code === 'ORBIFLOW_PRIVACY_LEAK' ? 2 : 1);
  }
}
