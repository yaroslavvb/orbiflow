#!/usr/bin/env node
// report-gen.mjs — Self-contained Before/After HTML performance report generator for Fenchel–Nielsen.
//
// Usage:
//   node tools/perf/report-gen.mjs \
//     --m5 <after.json> [--m5-mobile <json>] [--m5-120 <json>] \
//     [--ipad <json>] [--ipad-chrome <json>] [--pixel9 <json>] [--pixel6 <json>] \
//     [--before-m5 <json>] [--before-m5-mobile <json>] [--before-m5-120 <json>] \
//     [--before-ipad <json>] [--before-ipad-chrome <json>] [--before-pixel9 <json>] [--before-pixel6 <json>] \
//     [--notes <json>] --out <html-path>

import fs from 'node:fs';
import path from 'node:path';
import { CATEGORIES, HIQ_COMPLAINTS, ALL_SCENARIOS } from './scenarios.mjs';
import { assertCleanForPublish, scrubText } from './privacy.mjs';

function parseArgs(argv) {
  const opt = {
    m5: null, m5Mobile: null, m5120: null, ipad: null, ipadChrome: null, pixel9: null, pixel6: null,
    beforeM5: null, beforeM5Mobile: null, beforeM5120: null, beforeIpad: null, beforeIpadChrome: null, beforePixel9: null, beforePixel6: null,
    notes: null,
    out: null,
    extra: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : null;
    if (k === 'm5') opt.m5 = v;
    else if (k === 'm5-mobile') opt.m5Mobile = v;
    else if (k === 'm5-120') opt.m5120 = v;
    else if (k === 'ipad') opt.ipad = v;
    else if (k === 'ipad-chrome') opt.ipadChrome = v;
    else if (k === 'pixel9') opt.pixel9 = v;
    else if (k === 'pixel6') opt.pixel6 = v;
    else if (k === 'before-m5') opt.beforeM5 = v;
    else if (k === 'before-m5-mobile') opt.beforeM5Mobile = v;
    else if (k === 'before-m5-120') opt.beforeM5120 = v;
    else if (k === 'before-ipad') opt.beforeIpad = v;
    else if (k === 'before-ipad-chrome') opt.beforeIpadChrome = v;
    else if (k === 'before-pixel9') opt.beforePixel9 = v;
    else if (k === 'before-pixel6') opt.beforePixel6 = v;
    else if (k === 'notes') opt.notes = v;
    else if (k === 'out') opt.out = v;
    else if (k === 'extra' && v) opt.extra.push(v);
  }
  if (!opt.out) {
    throw new Error('Missing required --out <html-path>');
  }
  return opt;
}

function loadDataset(filePath, fallbackLabel, beforeFilePath = null) {
  if (!filePath) return null;
  const abs = path.resolve(filePath);
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const meta = raw.meta || {};
  const byId = new Map();
  for (const s of raw.scenarios || []) byId.set(s.id, s);

  let before = null;
  if (beforeFilePath && fs.existsSync(path.resolve(beforeFilePath))) {
    const bRaw = JSON.parse(fs.readFileSync(path.resolve(beforeFilePath), 'utf8'));
    const bById = new Map();
    for (const s of bRaw.scenarios || []) bById.set(s.id, s);
    before = {
      meta: bRaw.meta || {},
      scenarios: bRaw.scenarios || [],
      byId: bById,
      sourcePath: beforeFilePath,
    };
  }

  return {
    key: fallbackLabel,
    label: meta.label || fallbackLabel,
    meta,
    scenarios: raw.scenarios || [],
    byId,
    before,
    sourcePath: filePath,
  };
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtNum = (v, digits = 1) => (Number.isFinite(v) && v > 0 ? v.toFixed(digits) : '—');
const fmtInt = (v) => (Number.isFinite(v) ? String(Math.round(v)) : '—');

function fpsTone(fps, targetHz = 60) {
  if (!(fps > 0)) return 'tone-na';
  const ratio = fps / Math.max(60, targetHz);
  if (ratio >= 0.96 || fps >= 58) return 'tone-good';
  if (fps >= 45) return 'tone-warn';
  if (fps >= 30) return 'tone-poor';
  return 'tone-bad';
}

function targetFpsFor(dsMeta, sc) {
  if (sc && sc.rate === 'native' && sc.hz > 60) return sc.hz;
  if (dsMeta && dsMeta.mode === 'headless-120') return sc && sc.hz ? sc.hz : 120;
  return 60;
}

function buildScenarioList(datasets) {
  const seen = new Set();
  const ordered = [];
  for (const sc of ALL_SCENARIOS) {
    if (datasets.some((d) => d.byId.has(sc.id))) {
      seen.add(sc.id);
      ordered.push(sc);
    }
  }
  for (const d of datasets) {
    for (const sc of d.scenarios) {
      if (!seen.has(sc.id)) {
        seen.add(sc.id);
        ordered.push(sc);
      }
    }
  }
  return ordered;
}

function summarizeRun(scenarios, meta) {
  const valid = (scenarios || []).filter((s) => !s.error && s.p99Fps > 0);
  const atTarget = valid.filter((s) => s.p99Fps >= Math.min(58, targetFpsFor(meta, s) * 0.95));
  const totalSkips = valid.reduce((a, s) => a + (s.skips || 0), 0);
  const totalSamples = valid.reduce((a, s) => a + (s.nSamples || 0), 0);
  const sortedP99 = valid.map((s) => s.p99Fps).sort((a, b) => a - b);
  const worstSc = valid.slice().sort((a, b) => a.p99Fps - b.p99Fps)[0] || null;
  const medJs = valid.map((s) => s.jsP50Ms || 0).sort((a, b) => a - b);
  return {
    total: (scenarios || []).length,
    ok: valid.length,
    errors: (scenarios || []).length - valid.length,
    atTarget: atTarget.length,
    minP99Fps: sortedP99.length ? sortedP99[0] : 0,
    medP99Fps: sortedP99.length ? sortedP99[Math.floor(sortedP99.length / 2)] : 0,
    totalSkips,
    totalSamples,
    skipPct: totalSamples ? (100 * totalSkips) / totalSamples : 0,
    worstSc,
    medJsMs: medJs.length ? medJs[Math.floor(medJs.length / 2)] : 0,
  };
}

function fmtSignedDelta(delta, digits = 1, unit = '') {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.05) return '';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(digits)}${unit}`;
}

function renderSpotlightSvg(datasets) {
  const spotlightIds = [
    'uhp-23i-chain-fling',
    'uhp-22stari-chain-fling',
    'len-3333-short-pattern',
    'twist-3333-pattern-chain',
    'twist-3333-pattern-commas',
    'twist-3333-surface',
    'twist-oo-both-or-surf',
    'len-222f-surface',
    'disc-2222-chain-fling',
    'disc-3333-ripples-fling',
    'disc-3333-kagome-fling',
    'disc-3333-fluid-draw',
    'action-zip-oo',
  ];
  const withBefore = datasets.filter((d) => d.before);
  const focusDs = datasets.find((d) => d.key === 'ipad-safari' && d.before)
    || withBefore[0]
    || datasets.find((d) => d.key === 'ipad-safari')
    || datasets[0];
  if (!focusDs) return '';

  const rows = spotlightIds.map((id) => {
    const a = focusDs.byId.get(id);
    const b = focusDs.before ? focusDs.before.byId.get(id) : null;
    if (!a || a.error) return null;
    return { id, after: a.p99Fps, before: b && !b.error ? b.p99Fps : null, skipA: a.skipPct, skipB: b && !b.error ? b.skipPct : null };
  }).filter(Boolean);

  if (!rows.length) return '';

  const W = 760, rowH = 30, padL = 210, padR = 96, padT = 26, padB = 18;
  const barW = W - padL - padR;
  const H = padT + rows.length * rowH + padB;
  const maxFps = 60;

  const bars = rows.map((r, i) => {
    const y = padT + i * rowH;
    const wA = Math.min(barW, Math.max(2, (r.after / maxFps) * barW));
    const wB = r.before != null ? Math.min(barW, Math.max(2, (r.before / maxFps) * barW)) : 0;
    const dFps = r.before != null ? r.after - r.before : 0;
    const txt = r.before != null
      ? `${r.before.toFixed(0)} → ${r.after.toFixed(0)} fps${dFps >= 1 ? ` (+${dFps.toFixed(0)})` : ''}`
      : `${r.after.toFixed(1)} fps`;
    return `
      <text x="${padL - 8}" y="${y + 18}" text-anchor="end" font-size="11.5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="#334155">${esc(r.id)}</text>
      <rect x="${padL}" y="${y + 5}" width="${barW}" height="18" rx="4" fill="#f1f5f9"/>
      ${r.before != null ? `<rect x="${padL}" y="${y + 5}" width="${wB.toFixed(1)}" height="8" rx="3" fill="#cbd5e1"/>` : ''}
      <rect x="${padL}" y="${r.before != null ? y + 14 : y + 7}" width="${wA.toFixed(1)}" height="${r.before != null ? 9 : 14}" rx="3" fill="${r.after >= 58 ? '#0f766e' : r.after >= 45 ? '#d97706' : '#dc2626'}"/>
      <text x="${padL + barW + 8}" y="${y + 18}" font-size="11.5" font-weight="600" fill="#0f172a">${esc(txt)}</text>
    `;
  }).join('\n');

  const gridLines = [20, 30, 40, 60].map((v) => {
    const x = padL + (v / maxFps) * barW;
    return `<line x1="${x.toFixed(1)}" y1="${padT - 4}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="#cbd5e1" stroke-dasharray="${v === 60 ? '0' : '3,3'}"/>
            <text x="${x.toFixed(1)}" y="15" text-anchor="middle" font-size="10.5" fill="#64748b">${v}</text>`;
  }).join('');

  return `
    <div class="chart-wrap">
      <div class="legend" style="margin-bottom:8px;">
        <strong>Primary bottleneck comparison (${esc(focusDs.label)} · 1% p99 FPS):</strong>
        <span><i class="dot" style="background:#cbd5e1"></i>Before (73fc59de)</span>
        <span><i class="dot" style="background:#0f766e"></i>After (≥ 58 fps)</span>
        <span><i class="dot" style="background:#d97706"></i>After (45–57 fps)</span>
        <span><i class="dot" style="background:#dc2626"></i>After (&lt; 45 fps)</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Before versus After 1% FPS on primary bottleneck scenarios (${esc(focusDs.label)})" style="max-width:860px;height:auto;display:block;">
        ${gridLines}
        ${bars}
      </svg>
    </div>`;
}

function renderReport({ datasets, notes, generatedAt, reproCommand }) {
  const scenarios = buildScenarioList(datasets);
  const hasBefore = datasets.some((d) => !!d.before);

  const summaryCards = datasets.map((ds) => {
    const st = summarizeRun(ds.scenarios, ds.meta);
    const bst = ds.before ? summarizeRun(ds.before.scenarios, ds.before.meta) : null;
    const m = ds.meta || {};
    const hw = m.model || m.cpu || m.runner || '';
    const vp = m.innerWidth && m.innerHeight ? `${m.innerWidth}×${m.innerHeight}@${m.dpr || 1}x` : (m.viewport || '');
    const modeNote = m.activeMode?.fps ? `${Math.round(m.activeMode.fps)} Hz display` : (m.mode || (ds.meta?.browser ? `${ds.meta.browser}` : ''));
    const gpu = m.gpu ? String(m.gpu).replace(/ANGLE \((.*)\)/, '$1') : '';
    const worstStr = st.worstSc ? `${st.worstSc.id} (${fmtNum(st.worstSc.p99Fps)} fps)` : '—';
    const bWorstStr = bst && bst.worstSc ? `Before min: ${bst.worstSc.id} (${fmtNum(bst.worstSc.p99Fps)} fps)` : '';

    const passDelta = bst ? st.atTarget - bst.atTarget : 0;
    const passPill = bst
      ? `${st.atTarget}/${st.ok} ≥ 58 fps (was ${bst.atTarget}/${bst.ok}${passDelta ? `, ${passDelta > 0 ? '+' : ''}${passDelta}` : ''})`
      : `${st.atTarget}/${st.ok} ≥ 58 fps`;

    const minStr = bst
      ? `<span class="muted" style="font-weight:500">${fmtNum(bst.minP99Fps)} → </span><strong class="${fpsTone(st.minP99Fps)}">${fmtNum(st.minP99Fps)}</strong>`
      : `<strong class="${fpsTone(st.minP99Fps)}">${fmtNum(st.minP99Fps)}</strong>`;
    const skipStr = bst
      ? `<strong>${st.skipPct.toFixed(1)}%</strong> <span class="muted" style="font-size:11.5px">(was ${bst.skipPct.toFixed(1)}%)</span>`
      : `<strong>${st.totalSkips} (${st.skipPct.toFixed(1)}%)</strong>`;
    const jsStr = bst
      ? `<strong>${fmtNum(st.medJsMs, 2)} ms</strong> <span class="muted" style="font-size:11.5px">(was ${fmtNum(bst.medJsMs, 2)})</span>`
      : `<strong>${fmtNum(st.medJsMs, 2)} ms</strong>`;

    return `
      <div class="card">
        <div class="card-head">
          <h3>${esc(ds.label)}</h3>
          <span class="pill">${esc(passPill)}</span>
        </div>
        <div class="meta-line">${esc([hw, vp, modeNote].filter(Boolean).join(' · '))}</div>
        ${gpu ? `<div class="meta-line muted">${esc(gpu)}</div>` : ''}
        <div class="kpi-grid">
          <div><span class="k-lbl">Min 1% FPS</span>${minStr}</div>
          <div><span class="k-lbl">Med 1% FPS</span><strong>${fmtNum(st.medP99Fps)}</strong></div>
          <div><span class="k-lbl">Skip Rate</span>${skipStr}</div>
          <div><span class="k-lbl">Med JS/frame</span>${jsStr}</div>
        </div>
        <div class="meta-line worst-line">Worst now: <code>${esc(worstStr)}</code></div>
        ${bWorstStr ? `<div class="meta-line muted worst-line">${esc(bWorstStr)}</div>` : ''}
      </div>`;
  }).join('\n');

  const spotlightSvg = renderSpotlightSvg(datasets);

  // Heatmap table grouped by category
  const catOrder = new Map(CATEGORIES.map((c, i) => [c.id, i]));
  const grouped = new Map();
  for (const sc of scenarios) {
    const k = sc.catId || 'other';
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k).push(sc);
  }
  const sortedCats = [...grouped.keys()].sort((a, b) => (catOrder.get(a) ?? 99) - (catOrder.get(b) ?? 99));

  const heatmapRows = sortedCats.map((catId) => {
    const catMeta = CATEGORIES.find((c) => c.id === catId) || { name: catId, about: '' };
    const list = grouped.get(catId);
    const headerRow = `<tr class="cat-row" data-cat="${esc(catId)}"><td colspan="${2 + datasets.length}"><strong>${esc(catMeta.name)}</strong> <span class="muted">${esc(catMeta.about)}</span></td></tr>`;
    const bodyRows = list.map((sc) => {
      const sample = datasets.map((d) => d.byId.get(sc.id)).find(Boolean) || sc;
      const backend = sample.backend || '—';
      let minAfterFps = Infinity;
      const cells = datasets.map((ds) => {
        const r = ds.byId.get(sc.id);
        const br = ds.before ? ds.before.byId.get(sc.id) : null;
        if (!r) return '<td class="hm-cell tone-na">—</td>';
        if (r.error) return `<td class="hm-cell tone-bad" title="${esc(r.error)}">ERR</td>`;
        minAfterFps = Math.min(minAfterFps, r.p99Fps);
        const cls = fpsTone(r.p99Fps, targetFpsFor(ds.meta, r));
        let deltaHtml = '';
        let beforeNote = '';
        if (br && !br.error && br.p99Fps > 0) {
          const dFps = r.p99Fps - br.p99Fps;
          beforeNote = ` | Before: ${br.p99Fps} fps, w=${br.worstFps}, ${br.skipPct}% sk, js=${br.jsP50Ms}/${br.jsMaxMs}ms`;
          if (Math.abs(dFps) >= 1) {
            const dCls = dFps > 0 ? 'delta-up' : 'delta-dn';
            deltaHtml = ` <span class="delta ${dCls}">${dFps > 0 ? '+' : ''}${dFps.toFixed(0)}</span>`;
          } else if (br.skipPct - r.skipPct >= 2) {
            deltaHtml = ` <span class="delta delta-up">-${(br.skipPct - r.skipPct).toFixed(0)}%sk</span>`;
          }
        }
        const title = `${ds.label} · ${sc.id}: After=${r.p99Fps} fps, w=${r.worstFps}, ${r.skipPct}% sk, js=${r.jsP50Ms}/${r.jsMaxMs}ms${beforeNote}`;
        return `<td class="hm-cell ${cls}" title="${esc(title)}" data-fps="${r.p99Fps}">
          <div class="hm-main">${fmtNum(r.p99Fps, 1)}${deltaHtml}</div>
          <div class="hm-sub">${br && !br.error ? `was ${fmtNum(br.p99Fps, 0)} · ` : ''}w ${fmtNum(r.worstFps, 1)} · ${r.skipPct.toFixed(1)}%</div>
        </td>`;
      }).join('');
      return `<tr class="sc-row" data-cat="${esc(catId)}" data-id="${esc(sc.id)}" data-slow="${minAfterFps < 58 ? '1' : '0'}">
        <td class="sc-name">
          <code>${esc(sc.id)}</code>
          <div class="sc-lbl">${esc(sc.label || '')}</div>
        </td>
        <td class="sc-be"><span class="badge">${esc(backend)}</span></td>
        ${cells}
      </tr>`;
    }).join('\n');
    return headerRow + '\n' + bodyRows;
  }).join('\n');

  // Hi-Q complaint correlation rows (extended with UHP discovery)
  const hiqList = [
    ...HIQ_COMPLAINTS,
    {
      complaint: '23∞ & 22*∞ Upper Half-Plane slowness (discovered on iPad Safari)',
      scenarios: ['uhp-23i-chain-fling', 'uhp-22stari-chain-fling', 'uhp-333star-commas-fling'],
      hypothesis: 'R=6.6..7.4 UHP radius building 2,083 cones/frame (20.8ms scene()) + full-screen FUNNEL_VS quads; fixed via chart-aware UHP frustum/scale culling + tight FUNNEL_VS',
    },
  ];

  const hiqRows = hiqList.map((item) => {
    const devCells = datasets.map((ds) => {
      const matches = item.scenarios.map((id) => ds.byId.get(id)).filter((r) => r && !r.error);
      if (!matches.length) return '<td class="hm-cell tone-na">—</td>';
      const minR = matches.slice().sort((a, b) => a.p99Fps - b.p99Fps)[0];
      const br = ds.before ? ds.before.byId.get(minR.id) : null;
      const bMatches = ds.before ? item.scenarios.map((id) => ds.before.byId.get(id)).filter((r) => r && !r.error) : [];
      const bMinR = bMatches.length ? bMatches.slice().sort((a, b) => a.p99Fps - b.p99Fps)[0] : null;
      const cls = fpsTone(minR.p99Fps, targetFpsFor(ds.meta, minR));
      const beforeLine = bMinR ? `was ${fmtNum(bMinR.p99Fps, 0)} (${bMinR.skipPct.toFixed(0)}% sk) → ` : '';
      return `<td class="hm-cell ${cls}">
        <div class="hm-main">${beforeLine}${fmtNum(minR.p99Fps, 1)} fps</div>
        <div class="hm-sub">${esc(minR.id.replace(/-(chain|commas)-fling$/, ''))} · ${minR.skipPct.toFixed(1)}% sk</div>
      </td>`;
    }).join('');
    return `<tr>
      <td><strong>${esc(item.complaint)}</strong><div class="muted">${item.scenarios.map((s) => `<code>${esc(s)}</code>`).join(' ')}</div></td>
      ${devCells}
      <td class="hyp">${esc(item.hypothesis)}</td>
    </tr>`;
  }).join('\n');

  // Subsystem bottleneck breakdown
  const primaryDs = datasets[0];
  const bottleneckRows = datasets.flatMap((ds) =>
    ds.scenarios
      .filter((s) => !s.error)
      .map((s) => ({ ds, s }))
  )
    .sort((a, b) => (b.s.jsP95Ms - a.s.jsP95Ms) || (a.s.p99Fps - b.s.p99Fps))
    .slice(0, 40)
    .map(({ ds, s }) => {
      const sub = s.subsystems || {};
      const parts = [
        ['scene', sub.scene?.p95 || 0, '#2563eb'],
        ['paint', sub.paint?.p95 || 0, '#0ea5e9'],
        ['collars', sub.collars?.p95 || 0, '#8b5cf6'],
        ['weave', sub.weave?.p95 || 0, '#ec4899'],
        ['build', sub.build?.p95 || 0, '#f59e0b'],
        ['gl3Mesh', sub.gl3Mesh?.p95 || 0, '#10b981'],
        ['gl3Draw', sub.gl3Draw?.p95 || 0, '#14b8a6'],
        ['gl3Label', sub.gl3Label?.p95 || 0, '#84cc16'],
      ];
      const totalSub = parts.reduce((acc, p) => acc + p[1], 0) || 1;
      const bar = parts
        .filter(([, v]) => v > 0.05)
        .map(([k, v, col]) => `<span style="width:${((100 * v) / Math.max(totalSub, s.jsP95Ms || 1)).toFixed(1)}%;background:${col}" title="${k}: p95=${v.toFixed(2)}ms"></span>`)
        .join('');
      return `<tr>
        <td><span class="badge">${esc(ds.label)}</span></td>
        <td><code>${esc(s.id)}</code></td>
        <td>${esc(s.backend)}</td>
        <td class="${fpsTone(s.p99Fps, targetFpsFor(ds.meta, s))} num">${fmtNum(s.p99Fps)}</td>
        <td class="num">${fmtNum(s.jsP50Ms, 2)} / ${fmtNum(s.jsP95Ms, 2)} / ${fmtNum(s.jsMaxMs, 2)}</td>
        <td class="num">${fmtNum(sub.scene?.p95 || 0, 2)}</td>
        <td class="num">${fmtNum(sub.paint?.p95 || 0, 2)}</td>
        <td class="num">${fmtNum(sub.collars?.p95 || 0, 2)}</td>
        <td class="num">${fmtNum((sub.gl3Mesh?.p95 || 0) + (sub.gl3Draw?.p95 || 0), 2)}</td>
        <td class="num">${fmtInt(sub.cones?.max || 0)}</td>
        <td class="bar-cell"><div class="stack-bar">${bar}</div></td>
      </tr>`;
    }).join('\n');

  const rawRows = datasets.flatMap((ds) =>
    ds.scenarios.map((s) => {
      if (s.error) {
        return `<tr><td>${esc(ds.label)}</td><td><code>${esc(s.id)}</code></td><td colspan="10" class="tone-bad">ERROR: ${esc(s.error)}</td></tr>`;
      }
      const br = ds.before ? ds.before.byId.get(s.id) : null;
      const beforeCol = br && !br.error ? `${fmtNum(br.p99Fps, 0)} (${br.skipPct.toFixed(1)}%)` : '—';
      const gfx = s.gfxinfo ? `${s.gfxinfo.jankyFrames}/${s.gfxinfo.totalFrames} (${s.gfxinfo.p99Ms}ms)` : '—';
      const lt = s.longtasks ? `${s.longtasks.count} (${fmtNum(s.longtasks.maxMs, 1)}ms)` : '—';
      return `<tr>
        <td>${esc(ds.label)}</td>
        <td><code>${esc(s.id)}</code></td>
        <td>${esc(s.backend)}</td>
        <td class="num">${s.hz}/${s.div}</td>
        ${hasBefore ? `<td class="num muted">${beforeCol}</td>` : ''}
        <td class="num ${fpsTone(s.p99Fps, targetFpsFor(ds.meta, s))}">${fmtNum(s.p99Fps)}</td>
        <td class="num">${fmtNum(s.worstFps)}</td>
        <td class="num">${fmtNum(s.medianFps)}</td>
        <td class="num">${fmtNum(s.p99Ms, 1)} / ${fmtNum(s.worstMs, 1)}</td>
        <td class="num">${s.skips}/${s.nSamples} (${s.skipPct.toFixed(1)}%)</td>
        <td class="num">${fmtNum(s.rafP99Fps)} / ${fmtNum(s.rafWorstMs, 1)}ms</td>
        <td class="num">${lt}</td>
        <td class="num">${esc(gfx)}</td>
      </tr>`;
    })
  ).join('\n');

  const notesHtml = notes
    ? `<section class="panel">
        <h2>Engineering &amp; Measurement Notes</h2>
        ${Array.isArray(notes) ? `<ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : `<pre>${esc(JSON.stringify(notes, null, 2))}</pre>`}
      </section>`
    : '';

  const reproList = datasets
    .map((ds) => scrubText(ds.meta?.command || `node tools/perf/bench-${ds.meta?.runner === 'bench-ios' ? 'ios' : ds.meta?.runner === 'bench-android' ? 'android' : 'desktop'}.mjs ... # ${ds.label}`))
    .concat([scrubText(reproCommand)]);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Orbiflow 4-Device Performance Evaluation${hasBefore ? ' (Before vs. After)' : ''}</title>
<style>
  :root {
    --bg: #ffffff; --surface: #f8fafc; --ink: #0f172a; --muted: #475569; --line: #e2e8f0;
    --accent: #0f766e; --good-bg: #dcfce7; --good-fg: #166534;
    --warn-bg: #fef3c7; --warn-fg: #92400e; --poor-bg: #ffedd5; --poor-fg: #9a3412;
    --bad-bg: #fee2e2; --bad-fg: #991b1b; --na-bg: #f1f5f9; --na-fg: #64748b;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--ink); }
  .wrap { max-width: 1440px; margin: 0 auto; padding: 24px 20px 56px; }
  header { margin-bottom: 20px; border-bottom: 1px solid var(--line); padding-bottom: 14px; }
  h1 { margin: 0 0 6px; font-size: clamp(21px, 3vw, 28px); letter-spacing: -0.02em; }
  h2 { margin: 0 0 12px; font-size: 18px; letter-spacing: -0.01em; }
  .sub { color: var(--muted); font-size: 13.5px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 14px; }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; flex-wrap: wrap; }
  .card-head h3 { margin: 0; font-size: 16px; }
  .pill { font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: #ccfbf1; color: #115e59; }
  .meta-line { font-size: 12px; margin-bottom: 4px; }
  .muted { color: var(--muted); }
  .kpi-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin: 10px 0 8px; }
  .kpi-grid > div { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; padding: 6px 8px; }
  .k-lbl { display: block; font-size: 11px; color: var(--muted); }
  .kpi-grid strong { font-size: 14.5px; }
  .worst-line { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .panel { background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 16px; margin-bottom: 20px; }
  .chart-wrap { overflow-x: auto; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
  .toolbar input, .toolbar select, .toolbar button {
    min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); font: inherit; color: var(--ink);
  }
  .toolbar button { cursor: pointer; font-weight: 600; }
  .toolbar button[aria-pressed="true"] { background: var(--ink); color: #fff; border-color: var(--ink); }
  .tbl-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 7px 9px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
  th { position: sticky; top: 0; background: var(--surface); font-weight: 650; white-space: nowrap; z-index: 1; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .cat-row td { background: var(--surface); font-size: 13px; padding-top: 12px; }
  .sc-name code { font-size: 12.5px; font-weight: 600; }
  .sc-lbl { font-size: 11.5px; color: var(--muted); }
  .badge { display: inline-block; padding: 2px 6px; border-radius: 5px; background: #e2e8f0; color: #334155; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
  .hm-cell { text-align: center; border-left: 1px solid #fff; min-width: 102px; }
  .hm-main { font-weight: 700; font-size: 13.5px; font-variant-numeric: tabular-nums; }
  .hm-sub { font-size: 11px; opacity: 0.88; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .delta { display: inline-block; font-size: 11px; font-weight: 700; padding: 0 4px; border-radius: 4px; margin-left: 3px; }
  .delta-up { background: rgba(22, 101, 52, 0.14); color: #14532d; }
  .delta-dn { background: rgba(153, 27, 27, 0.14); color: #7f1d1d; }
  .tone-good { background: var(--good-bg); color: var(--good-fg); }
  .tone-warn { background: var(--warn-bg); color: var(--warn-fg); }
  .tone-poor { background: var(--poor-bg); color: var(--poor-fg); }
  .tone-bad { background: var(--bad-bg); color: var(--bad-fg); }
  .tone-na { background: var(--na-bg); color: var(--na-fg); }
  .hyp { max-width: 380px; font-size: 12px; color: #334155; }
  .bar-cell { min-width: 140px; }
  .stack-bar { display: flex; height: 10px; width: 100%; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
  .stack-bar span { display: block; height: 100%; }
  .legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; margin-bottom: 10px; }
  .legend span { display: inline-flex; align-items: center; gap: 4px; }
  .dot { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
  pre.repro { background: #0f172a; color: #e2e8f0; padding: 12px 14px; border-radius: 8px; overflow-x: auto; font-size: 12px; line-height: 1.5; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .arch-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .arch-card { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 12px; font-size: 13px; }
  .arch-card h3 { margin: 0 0 6px; font-size: 14.5px; }
  .arch-card ul { margin: 0; padding-left: 18px; }
  @media (max-width: 640px) {
    .wrap { padding: 14px 12px 40px; }
    .cards, .arch-grid { grid-template-columns: 1fr; }
    .toolbar input, .toolbar select, .toolbar button { width: 100%; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>Orbiflow 4-Device Performance Evaluation${hasBefore ? ' · Before vs. After' : ''}</h1>
    <div class="sub"><time datetime="${esc(generatedAt)}">${esc(generatedAt)}</time> · ${scenarios.length} scenarios across ${datasets.length} device/browser targets · Skip-quantized half-frame 1% (p99) FPS (no-skip = exact 60 fps)</div>
  </header>

  <section class="cards">
    ${summaryCards}
  </section>

  ${spotlightSvg ? `<section class="panel"><h2>Bottleneck Speedups (Before → After 1% FPS)</h2>${spotlightSvg}</section>` : ''}

  <section class="panel">
    <h2>1% FPS Heatmap Across All Devices</h2>
    <div class="toolbar">
      <input id="flt-text" type="search" placeholder="Filter scenario id, signature, print..." aria-label="Filter scenarios by id, signature, or print">
      <select id="flt-cat" aria-label="Filter by category">
        <option value="all">All categories</option>
        ${CATEGORIES.filter((c) => grouped.has(c.id)).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
      </select>
      <button id="flt-slow" type="button" aria-pressed="false">Only &lt; 58 fps</button>
    </div>
    <div class="tbl-wrap">
      <table id="hm-table">
        <thead>
          <tr>
            <th>Scenario</th>
            <th>Backend (${esc(primaryDs?.label || 'ref')})</th>
            ${datasets.map((d) => `<th style="text-align:center">${esc(d.label)}<br><small class="muted">1% fps${d.before ? ' (+Δ)' : ''} · worst · skip%</small></th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${heatmapRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Hi-Q &amp; Field Bottleneck Correlation</h2>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Reported Issue / Finding</th>
            ${datasets.map((d) => `<th style="text-align:center">${esc(d.label)}</th>`).join('')}
            <th>Root Cause &amp; Resolution</th>
          </tr>
        </thead>
        <tbody>
          ${hiqRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Architectural Optimizations Landed</h2>
    <div class="arch-grid">
      <div class="arch-card">
        <h3>Sliders, Tiler, Collars &amp; UHP</h3>
        <ul>
          <li>Skip hidden <code>refresh(m)</code> when Pattern is not visible (<code>geoStale</code>).</li>
          <li>Chart-aware UHP culling cuts 2,083 subpixel cones on <code>23∞</code>/<code>22*∞</code> + <code>rvIsId</code> zero-alloc path.</li>
          <li><code>tilePool</code> matrix recycling in <code>tree.js</code> + ping-pong <code>Float64Array</code> in <code>pattern.js</code> <code>soften()</code>.</li>
          <li><code>cutsOf</code>/<code>cuspDepth</code> caching + DOM layout guards + <code>contain: strict</code> on <code>&lt;output&gt;</code>.</li>
        </ul>
      </div>
      <div class="arch-card">
        <h3>WebGL2 Chain, Overlays &amp; 2222</h3>
        <ul>
          <li>Persistent VAO/VBO strip pool + single <code>instVbo</code>/<code>loInstVbo</code> upload per batch.</li>
          <li>Finite <code>maxExtent</code> culling on open strands + Klein geometric-mean <code>sLod</code> + tight <code>FUNNEL_VS</code> bounds.</li>
          <li>Analytic geodesic SDF shader (<code>LINE_VS</code>/<code>LINE_FS</code>) &amp; ideal cusp dots in <code>sharpFbo</code> before flow blur.</li>
          <li>Full WebGL2 path for Euclidean <code>2222</code> + batched 2D <code>ripples</code>/<code>kagome</code>/<code>weave</code> via <code>projectInto()</code>.</li>
        </ul>
      </div>
      <div class="arch-card">
        <h3>3D Surface, Fluid &amp; Zip View</h3>
        <ul>
          <li><code>icosphere(4)</code> balls + <code>icosphere(3)</code> hull + <code>gl.bufferSubData</code> &amp; zero-alloc <code>revolve()</code>.</li>
          <li>Quantized label transforms + trimmed <code>.fig-label</code> shadow + <code>blur3.js</code> state caching.</li>
          <li><code>fluid-gl.js</code> canvas pixel budget (<code>≤ 1.65M px</code>) &amp; synced velocity passes for iPad 2× DPR.</li>
          <li><code>zipview.js</code> async <code>WeakMap</code> pre-capture + wired into <code>window.orbiflow.latency</code>.</li>
        </ul>
      </div>
    </div>
  </section>

  ${notesHtml}

  <section class="panel">
    <h2>Subsystem Bottleneck Breakdown (Top 40 by JS p95)</h2>
    <div class="legend">
      <span><i class="dot" style="background:#2563eb"></i>scene</span>
      <span><i class="dot" style="background:#0ea5e9"></i>paint</span>
      <span><i class="dot" style="background:#8b5cf6"></i>collars</span>
      <span><i class="dot" style="background:#ec4899"></i>weave</span>
      <span><i class="dot" style="background:#f59e0b"></i>pane build</span>
      <span><i class="dot" style="background:#10b981"></i>gl3 mesh</span>
      <span><i class="dot" style="background:#14b8a6"></i>gl3 draw</span>
      <span><i class="dot" style="background:#84cc16"></i>gl3 labels</span>
    </div>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Target</th>
            <th>Scenario</th>
            <th>Backend</th>
            <th class="num">1% FPS</th>
            <th class="num">JS p50 / p95 / max (ms)</th>
            <th class="num">scene p95</th>
            <th class="num">paint p95</th>
            <th class="num">collars p95</th>
            <th class="num">gl3 p95</th>
            <th class="num">cones max</th>
            <th>Budget share</th>
          </tr>
        </thead>
        <tbody>
          ${bottleneckRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Raw Frame Interval &amp; Skip Statistics</h2>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Target</th>
            <th>Scenario</th>
            <th>Backend</th>
            <th class="num">hz/div</th>
            ${hasBefore ? '<th class="num">Before 1%</th>' : ''}
            <th class="num">1% FPS</th>
            <th class="num">Worst FPS</th>
            <th class="num">Med FPS</th>
            <th class="num">p99 / max (ms)</th>
            <th class="num">Skips (pct)</th>
            <th class="num">rAF 1% / max</th>
            <th class="num">Longtasks</th>
            <th class="num">gfxinfo</th>
          </tr>
        </thead>
        <tbody>
          ${rawRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Reproduction Commands</h2>
    <pre class="repro">${esc(reproList.join('\n'))}</pre>
  </section>
</div>
<script>
(() => {
  const txt = document.getElementById('flt-text');
  const cat = document.getElementById('flt-cat');
  const slowBtn = document.getElementById('flt-slow');
  const rows = [...document.querySelectorAll('#hm-table tbody tr.sc-row')];
  const cats = [...document.querySelectorAll('#hm-table tbody tr.cat-row')];
  let onlySlow = false;
  function apply() {
    const q = (txt.value || '').trim().toLowerCase();
    const c = cat.value;
    const visByCat = new Set();
    for (const r of rows) {
      const okCat = c === 'all' || r.dataset.cat === c;
      const okSlow = !onlySlow || r.dataset.slow === '1';
      const okTxt = !q || r.textContent.toLowerCase().includes(q);
      const show = okCat && okSlow && okTxt;
      r.style.display = show ? '' : 'none';
      if (show) visByCat.add(r.dataset.cat);
    }
    for (const h of cats) h.style.display = visByCat.has(h.dataset.cat) ? '' : 'none';
  }
  txt.addEventListener('input', apply);
  cat.addEventListener('change', apply);
  slowBtn.addEventListener('click', () => {
    onlySlow = !onlySlow;
    slowBtn.setAttribute('aria-pressed', String(onlySlow));
    apply();
  });
})();
</script>
</body>
</html>`;
}

const opt = parseArgs(process.argv.slice(2));
const datasets = [
  loadDataset(opt.m5, 'm5-desktop', opt.beforeM5),
  loadDataset(opt.m5Mobile, 'm5-mobile', opt.beforeM5Mobile),
  loadDataset(opt.m5120, 'm5-120hz', opt.beforeM5120),
  loadDataset(opt.ipad, 'ipad-safari', opt.beforeIpad),
  loadDataset(opt.ipadChrome, 'ipad-chrome', opt.beforeIpadChrome),
  loadDataset(opt.pixel9, 'pixel9', opt.beforePixel9),
  loadDataset(opt.pixel6, 'pixel6', opt.beforePixel6),
  ...opt.extra.map((p, idx) => loadDataset(p, `extra-${idx + 1}`)),
].filter(Boolean);

if (!datasets.length) {
  throw new Error('Provide at least one dataset JSON via --m5, --m5-mobile, --m5-120, --ipad, --ipad-chrome, --pixel9, or --pixel6');
}

const notes = opt.notes ? JSON.parse(fs.readFileSync(path.resolve(opt.notes), 'utf8')) : null;
const reproCommand = `node tools/perf/report-gen.mjs ${process.argv.slice(2).join(' ')}`.trim();
const html = renderReport({
  datasets,
  notes,
  generatedAt: new Date().toISOString(),
  reproCommand,
});

assertCleanForPublish(html, { label: opt.out });
const outPath = path.resolve(opt.out);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html);
console.log(`Generated HTML report (${datasets.length} datasets, privacy gate: CLEAN) at ${opt.out}`);
