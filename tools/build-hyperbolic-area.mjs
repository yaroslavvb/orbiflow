#!/usr/bin/env node
// build-hyperbolic-area.mjs — deterministic generator for
// docs/hyperbolic-orbifolds-by-area/{data.json,index.html}.
//
// Reads catalog and non-catalog hyperbolic orbifold JSONs (or falls back to
// existing data.json when rebuilding in-repo without scratch inputs),
// recomputes exact BigInt hyperbolic areas (K = -1), canonical keys, and
// kind classifications via tools/lib/hyperbolic-area-math.mjs, validates every
// entry and WebP tile, sorts strictly ascending by tile area, and
// emits a self-contained, JS-optional editorial HTML page + data.json.
// An entry of the app's catalog that has left that is left out here too.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalKey,
  compareByTileArea,
  exactAreaOf,
  orbifoldKindOf,
} from './lib/hyperbolic-area-math.mjs';
import { FAMOUS } from '../src/famous-data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const OUT_DIR = path.join(REPO_ROOT, 'docs', 'hyperbolic-orbifolds-by-area');
const TILES_DIR = path.join(OUT_DIR, 'tiles');
const DATA_OUT = path.join(OUT_DIR, 'data.json');
const HTML_OUT = path.join(OUT_DIR, 'index.html');

const DEFAULT_CATALOG = '/Users/solid/.gemini/antigravity/brain/078defbd-aeb1-4a26-8417-2cd31c0b1f64/scratch/catalog-hyp.json';
const DEFAULT_NON_CATALOG = '/Users/solid/.gemini/antigravity/brain/078defbd-aeb1-4a26-8417-2cd31c0b1f64/scratch/non-catalog-hyp.json';
const ORBIFLOW_BASE = 'https://yaroslavvb.github.io/orbiflow/';

const KIND_META = Object.freeze({
  triangles: { label: 'Triangles', color: '#1649c4', soft: '#edf3ff', border: '#c5d7fb' },
  cusped: { label: 'Cusped & Modular', color: '#0d8a6a', soft: '#e8f7f2', border: '#b2e3d4' },
  pillows: { label: 'Pillows & Polygons', color: '#c2410c', soft: '#fff1eb', border: '#f7cbb8' },
  closed: { label: 'Closed & Non-orientable', color: '#5b3fa8', soft: '#f3effc', border: '#d6c8f5' },
  funnels: { label: 'Open Funnels', color: '#475569', soft: '#f1f5f9', border: '#cbd5e1' },
});

const KIND_ORDER = ['triangles', 'cusped', 'pillows', 'closed', 'funnels'];

function parseArgs(argv) {
  const opts = { catalog: null, nonCatalog: null, fromData: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--catalog') opts.catalog = argv[++i];
    else if (a === '--non-catalog') opts.nonCatalog = argv[++i];
    else if (a === '--from-data') opts.fromData = argv[++i];
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node tools/build-hyperbolic-area.mjs [--catalog <file> --non-catalog <file>] [--from-data <data.json>]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function loadRawEntries(opts) {
  if (opts.fromData) {
    const d = readJson(opts.fromData);
    return Array.isArray(d) ? d : d.entries;
  }
  const catPath = opts.catalog || DEFAULT_CATALOG;
  const nonPath = opts.nonCatalog || DEFAULT_NON_CATALOG;
  if (fs.existsSync(catPath) && fs.existsSync(nonPath)) {
    const cat = readJson(catPath);
    const non = readJson(nonPath);
    return [...cat, ...non];
  }
  if (!opts.catalog && !opts.nonCatalog && fs.existsSync(DATA_OUT)) {
    console.log(`Scratch inputs not found; rebuilding from ${path.relative(REPO_ROOT, DATA_OUT)}`);
    const d = readJson(DATA_OUT);
    return Array.isArray(d) ? d : d.entries;
  }
  throw new Error(`Input files not found: ${catPath}, ${nonPath}`);
}

function toSafeNumber(v) {
  if (v === null || v === undefined) return null;
  const b = typeof v === 'bigint' ? v : BigInt(v);
  const abs = b < 0n ? -b : b;
  if (abs > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`Area rational component exceeds MAX_SAFE_INTEGER: ${b}`);
  }
  return Number(b);
}

function normalizeUrl(token, extra = '') {
  return `${ORBIFLOW_BASE}#k=${token}${extra}&print=pebbles&marks=1`;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function formatDecimal(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '∞';
  if (val === 0) return '0';
  if (val < 1) return val.toFixed(4);
  if (val < 10) return val.toFixed(3);
  return val.toFixed(2);
}

function formatDimT(dimT) {
  if (dimT === 0) return 'Rigid';
  return `dimT = ${dimT}`;
}

function round(n, digits = 2) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function buildDataset(rawEntries) {
  const seenKeys = new Map();
  const seenIds = new Map();

  const listed = new Set(FAMOUS.entries.map((e) => e.id));
  const normalized = rawEntries.filter((raw) => !raw.inCatalog || listed.has(raw.id)).map((raw) => {
    const parseInput = raw.ascii || raw.sig;
    const areaBig = exactAreaOf(parseInput);
    const key = canonicalKey(parseInput);
    const kind = orbifoldKindOf(parseInput, raw.cat || '', raw.sub || '');

    if (seenKeys.has(key)) {
      throw new Error(`Duplicate canonicalKey "${key}" for "${raw.id}" and "${seenKeys.get(key)}"`);
    }
    seenKeys.set(key, raw.id);

    if (seenIds.has(raw.id)) {
      throw new Error(`Duplicate entry id "${raw.id}"`);
    }
    seenIds.set(raw.id, key);

    const tileRel = `tiles/${raw.id}.webp`;
    const tileAbs = path.join(TILES_DIR, `${raw.id}.webp`);
    if (!fs.existsSync(tileAbs)) {
      throw new Error(`Missing tile WebP: ${tileAbs}`);
    }

    const token = raw.token || raw.ascii;
    const orbiflowUrl = normalizeUrl(token);

    let altUrl;
    let altLabel;
    if (raw.altUrl) {
      if (raw.id === '23i' || raw.altLabel === 'Upper half-plane') {
        altUrl = normalizeUrl(token, '&chart=uhp');
        altLabel = raw.altLabel || 'Upper half-plane';
      } else {
        altUrl = String(raw.altUrl).replace(/print=scrolls/g, 'print=pebbles');
        altLabel = raw.altLabel || 'Alternate view';
      }
    }

    const area = {
      num: toSafeNumber(areaBig.num),
      den: toSafeNumber(areaBig.den),
      piText: areaBig.piText,
      decimal: areaBig.decimal,
      isInfinite: areaBig.isInfinite,
      coreNum: toSafeNumber(areaBig.coreNum),
      coreDen: toSafeNumber(areaBig.coreDen),
      corePiText: areaBig.corePiText,
      coreDecimal: areaBig.coreDecimal,
      chiText: areaBig.chiText,
      costText: areaBig.costText,
      dimT: areaBig.dimT,
    };
    if (areaBig.note) area.note = areaBig.note;

    const entry = {
      id: raw.id,
      sig: raw.sig,
      ascii: raw.ascii,
      token,
      canonicalKey: key,
      name: raw.name,
      aka: Array.isArray(raw.aka) ? raw.aka : [],
      imageName: raw.imageName || raw.name,
      orbifoldKind: kind,
      history: raw.history || '',
      sources: Array.isArray(raw.sources) ? raw.sources : [],
      orbiflowUrl,
      inCatalog: Boolean(raw.inCatalog),
      local: Boolean(raw.local),
      tile: tileRel,
      area,
    };
    if (raw.cat) entry.cat = raw.cat;
    if (raw.sub) entry.sub = raw.sub;
    if (altUrl) {
      entry.altUrl = altUrl;
      entry.altLabel = altLabel;
    }
    const note = raw.note || areaBig.note || '';
    if (note) entry.note = note;

    return entry;
  });

  normalized.sort((a, b) => compareByTileArea(
    { ...a, area: { ...a.area, num: a.area.num === null ? null : BigInt(a.area.num), den: a.area.den === null ? null : BigInt(a.area.den), coreNum: BigInt(a.area.coreNum), coreDen: BigInt(a.area.coreDen) } },
    { ...b, area: { ...b.area, num: b.area.num === null ? null : BigInt(b.area.num), den: b.area.den === null ? null : BigInt(b.area.den), coreNum: BigInt(b.area.coreNum), coreDen: BigInt(b.area.coreDen) } },
  ));

  const finite = normalized.filter((e) => !e.area.isInfinite);
  const infinite = normalized.filter((e) => e.area.isInfinite);

  // Tie counts within each section
  const finiteTieCounts = new Map();
  for (const e of finite) {
    const k = `${e.area.num}/${e.area.den}`;
    finiteTieCounts.set(k, (finiteTieCounts.get(k) || 0) + 1);
  }
  const infTieCounts = new Map();
  for (const e of infinite) {
    const k = `${e.area.coreNum}/${e.area.coreDen}`;
    infTieCounts.set(k, (infTieCounts.get(k) || 0) + 1);
  }

  const minLog = Math.log(finite[0].area.num / finite[0].area.den);
  const maxLog = Math.log(finite[finite.length - 1].area.num / finite[finite.length - 1].area.den);
  const maxCore = infinite.reduce((m, e) => Math.max(m, e.area.coreNum / e.area.coreDen), 0);

  const entries = normalized.map((e, idx) => {
    const isInf = e.area.isInfinite;
    const key = isInf ? `${e.area.coreNum}/${e.area.coreDen}` : `${e.area.num}/${e.area.den}`;
    const tieCount = isInf ? infTieCounts.get(key) : finiteTieCounts.get(key);
    const logPos = isInf
      ? (maxCore > 0 ? round((e.area.coreNum / e.area.coreDen) / maxCore, 4) : 0)
      : round((Math.log(e.area.num / e.area.den) - minLog) / (maxLog - minLog), 4);
    return {
      rank: idx + 1,
      section: isInf ? 'infinite' : 'finite',
      ...e,
      tieCount,
      tieGroup: tieCount > 1 ? (isInf ? e.area.corePiText : e.area.piText) : null,
      logPos,
    };
  });

  const kindCounts = Object.fromEntries(KIND_ORDER.map((k) => [k, 0]));
  for (const e of entries) {
    kindCounts[e.orbifoldKind.kindGroup] = (kindCounts[e.orbifoldKind.kindGroup] || 0) + 1;
  }

  const inCatalogCount = entries.filter((e) => e.inCatalog).length;
  const localCatalogCount = entries.filter((e) => e.inCatalog && e.local).length;
  const notInCatalogCount = entries.length - inCatalogCount;

  const meta = {
    curvature: -1,
    formula: 'A = −2πχ = 2π(cost − 2)',
    total: entries.length,
    finiteCount: finite.length,
    infiniteCount: infinite.length,
    inCatalogCount,
    notInCatalogCount,
    localCatalogCount,
    sharedCatalogCount: inCatalogCount - localCatalogCount,
    print: 'pebbles',
    marks: 1,
    kindCounts,
    smallestFinite: { id: entries[0].id, sig: entries[0].sig, piText: entries[0].area.piText },
    largestFinite: {
      id: entries[finite.length - 1].id,
      sig: entries[finite.length - 1].sig,
      piText: entries[finite.length - 1].area.piText,
    },
    largestCore: {
      id: entries[entries.length - 1].id,
      sig: entries[entries.length - 1].sig,
      corePiText: entries[entries.length - 1].area.corePiText,
    },
  };

  return { meta, entries };
}

/** Deterministic bee-swarm strip plot SVG for the finite-area orbifolds. */
function buildStripPlotSvg(finiteEntries) {
  const W = 1040;
  const H = 224;
  const PAD_L = 44;
  const PAD_R = 44;
  const AXIS_Y = 166;
  const PLOT_W = W - PAD_L - PAD_R;
  const R = 5.4;
  const MIN_DIST = 13.4;

  const landmarks = [
    { label: 'π/42', ratio: 1 / 42 },
    { label: 'π/12', ratio: 1 / 12 },
    { label: 'π/6', ratio: 1 / 6 },
    { label: 'π/3', ratio: 1 / 3 },
    { label: 'π', ratio: 1 },
    { label: '2π', ratio: 2 },
    { label: '4π', ratio: 4 },
    { label: '8π', ratio: 8 },
    { label: '24π', ratio: 24 },
  ];

  const minLog = Math.log(1 / 42);
  const maxLog = Math.log(24);
  const xOf = (ratio) => PAD_L + ((Math.log(ratio) - minLog) / (maxLog - minLog)) * PLOT_W;

  // Deterministic upward bee-swarm packing above axis line for crisp reading
  const placed = [];
  const dots = [];
  for (const e of finiteEntries) {
    const cx = xOf(e.area.num / e.area.den);
    // Start slightly above axis, step upward cleanly avoiding all placed circles
    let cy = AXIS_Y - 18;
    const candidates = [];
    for (let k = 0; k <= 14; k++) candidates.push(AXIS_Y - 18 - k * 12.8);
    for (const tryY of candidates) {
      let ok = true;
      for (const p of placed) {
        const dx = cx - p.x;
        const dy = tryY - p.y;
        if (dx * dx + dy * dy < MIN_DIST * MIN_DIST) {
          ok = false;
          break;
        }
      }
      if (ok) {
        cy = tryY;
        break;
      }
    }
    placed.push({ x: cx, y: cy });
    dots.push({ entry: e, cx: round(cx, 1), cy: round(cy, 1) });
  }

  const gridLines = landmarks.map((t) => {
    const x = round(xOf(t.ratio), 1);
    return [
      `<line x1="${x}" y1="26" x2="${x}" y2="${AXIS_Y}" stroke="#e3e8f2" stroke-width="1" stroke-dasharray="2 3"/>`,
      `<line x1="${x}" y1="${AXIS_Y}" x2="${x}" y2="${AXIS_Y + 7}" stroke="#8c99af" stroke-width="1.2"/>`,
      `<text x="${x}" y="${AXIS_Y + 25}" text-anchor="middle" font-family="var(--mono)" font-size="12" fill="#4f5c72">${escapeHtml(t.label)}</text>`,
    ].join('');
  }).join('\n      ');

  const firstDot = dots[0];
  const lastDot = dots[dots.length - 1];
  const annotations = `
      <g aria-hidden="true">
        <line x1="${firstDot.cx}" y1="${firstDot.cy - 9}" x2="${firstDot.cx}" y2="${firstDot.cy - 34}" stroke="#1649c4" stroke-width="1" opacity="0.6"/>
        <text x="${firstDot.cx}" y="${firstDot.cy - 40}" text-anchor="start" font-family="var(--mono)" font-size="11.5" font-weight="600" fill="#1649c4" style="paint-order:stroke;stroke:#fafbfe;stroke-width:4px">∗237 · Siegel</text>
        <line x1="${lastDot.cx}" y1="${lastDot.cy - 9}" x2="${lastDot.cx}" y2="${lastDot.cy - 34}" stroke="#5b3fa8" stroke-width="1" opacity="0.6"/>
        <text x="${lastDot.cx}" y="${lastDot.cy - 40}" text-anchor="end" font-family="var(--mono)" font-size="11.5" font-weight="600" fill="#5b3fa8" style="paint-order:stroke;stroke:#fafbfe;stroke-width:4px">ooooooo · g = 7</text>
      </g>`;

  const dotEls = dots.map(({ entry: e, cx, cy }) => {
    const km = KIND_META[e.orbifoldKind.kindGroup] || KIND_META.closed;
    const catText = e.inCatalog ? 'In catalog' : 'Not in catalog';
    const label = `#${e.rank} ${e.sig} ${e.name} — ${e.area.piText} (${catText})`;
    const outerRing = !e.inCatalog
      ? `<circle class="dot-halo" cx="${cx}" cy="${cy}" r="${round(R + 2.3, 1)}" fill="none" stroke="#f59e0b" stroke-width="1.4" opacity="0.8"/>`
      : '';
    const circle = e.inCatalog
      ? `<circle class="dot-core" cx="${cx}" cy="${cy}" r="${R}" fill="${km.color}" stroke="#ffffff" stroke-width="1.2"/>`
      : `<circle class="dot-core" cx="${cx}" cy="${cy}" r="${R}" fill="#ffffff" stroke="${km.color}" stroke-width="2.4"/>`;
    return `<a class="plot-dot" href="#${escapeHtml(e.id)}" data-id="${escapeHtml(e.id)}" data-kind="${escapeHtml(e.orbifoldKind.kindGroup)}" data-catalog="${e.inCatalog ? 'in' : 'out'}" aria-label="${escapeHtml(label)}">${outerRing}${circle}<circle class="dot-hit" cx="${cx}" cy="${cy}" r="9" fill="transparent"/></a>`;
  }).join('\n      ');

  return `<svg class="strip-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="Log-scale area strip plot of all ${finiteEntries.length} finite-area hyperbolic orbifolds from π/42 to 24π">
      <rect x="${PAD_L}" y="26" width="${PLOT_W}" height="${AXIS_Y - 26}" fill="#fafbfe" rx="6"/>
      ${gridLines}
      <line x1="${PAD_L}" y1="${AXIS_Y}" x2="${W - PAD_R}" y2="${AXIS_Y}" stroke="#9aa6ba" stroke-width="1.4"/>
      <text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-family="var(--sans)" font-size="11.5" letter-spacing="0.06em" fill="#596579">HYPERBOLIC TILE AREA A (LOG₂ SCALE · K = −1)</text>
      ${annotations}
      <g id="plot-dots">
      ${dotEls}
      </g>
    </svg>`;
}

function renderCard(e, idx) {
  const isInf = e.area.isInfinite;
  const km = KIND_META[e.orbifoldKind.kindGroup] || KIND_META.closed;
  const catBadge = e.inCatalog
    ? `<span class="badge badge-in"${e.local ? ' title="Listed in Orbiflow’s local catalog"' : ''}>In catalog${e.local ? '<span class="local-dot" aria-label=" (local)">·local</span>' : ''}</span>`
    : `<span class="badge badge-out">Not in catalog</span>`;
  const kindBadge = `<span class="badge badge-kind" style="--kc:${km.color};--kb:${km.soft};--kbr:${km.border}">${escapeHtml(e.orbifoldKind.kindLabel)}</span>`;
  const tieBadge = e.tieCount > 1
    ? `<span class="tie-tag" title="Shares exact ${isInf ? 'convex-core ' : ''}area ${escapeHtml(e.tieGroup)} with ${e.tieCount - 1} other orbifold${e.tieCount - 1 === 1 ? '' : 's'}">= ${escapeHtml(e.tieGroup)} (×${e.tieCount})</span>`
    : '';

  const areaMain = isInf ? '∞' : e.area.piText;
  const areaSub = isInf
    ? `Core: ${escapeHtml(e.area.corePiText)}`
    : formatDecimal(e.area.decimal);
  const barPct = isInf
    ? Math.max(e.area.coreNum === 0 ? 0 : 4, Math.round(e.logPos * 100))
    : Math.max(3, Math.round(e.logPos * 100));
  const barLabel = isInf
    ? `Convex-core area ${e.area.corePiText} of 6π`
    : `Log-scale area ${e.area.piText} between π/42 and 24π`;

  const akaLine = e.aka.length
    ? `<p class="aka">Also: ${e.aka.slice(0, 4).map((a) => `<span>${escapeHtml(a)}</span>`).join(' · ')}</p>`
    : '';
  const noteBlock = e.note
    ? `<p class="entry-note"><strong>Note:</strong> ${escapeHtml(e.note)}</p>`
    : '';
  const altLink = e.altUrl
    ? `<a class="secondary" href="${escapeHtml(e.altUrl)}" target="_blank" rel="noopener" aria-label="${escapeHtml(e.name)} in ${escapeHtml(e.altLabel)}">${escapeHtml(e.altLabel)}<svg class="arrow" aria-hidden="true"><use href="#out"/></svg></a>`
    : '';
  const sourcesHtml = e.sources.map((s) => (
    `<a class="source" href="${escapeHtml(s.u)}" target="_blank" rel="noopener" aria-label="Source for ${escapeHtml(e.name)}: ${escapeHtml(s.t)}">${escapeHtml(s.t)}<svg class="arrow" aria-hidden="true"><use href="#out"/></svg></a>`
  )).join('\n            ');

  const imgLoading = idx < 4 ? 'eager' : 'lazy';
  const dimLabel = formatDimT(e.area.dimT);
  const metaParts = [
    `χ = ${escapeHtml(e.area.chiText)}`,
    e.area.costText ? escapeHtml(e.area.costText) : '',
  ].filter(Boolean).join(' · ');

  return `<li id="${escapeHtml(e.id)}" class="entry-row${e.inCatalog ? '' : ' is-outside'}${isInf ? ' is-infinite' : ''}" style="--kind-color:${km.color}" data-id="${escapeHtml(e.id)}" data-catalog="${e.inCatalog ? 'in' : 'out'}" data-kind="${escapeHtml(e.orbifoldKind.kindGroup)}" data-section="${e.section}" data-ss-id="${escapeHtml(e.id)}" data-ss-section="${escapeHtml(e.sig)} ${escapeHtml(e.name)}">
        <div class="rail">
          <div class="rank-line">
            <span class="rank">#${e.rank}</span>
            ${tieBadge}
          </div>
          <div class="area-val${isInf ? ' area-inf' : ''}">${escapeHtml(areaMain)}</div>
          <div class="area-sub">${areaSub}</div>
          <div class="area-bar" role="img" aria-label="${escapeHtml(barLabel)}"><span style="width:${barPct}%"></span></div>
          <div class="rail-meta">${metaParts}</div>
          <div class="moduli-pill${e.area.dimT === 0 ? ' is-rigid' : ''}">${escapeHtml(dimLabel)}</div>
        </div>
        <figure class="thumb-col">
          <button type="button" class="disc-btn" data-zoom="${escapeHtml(e.id)}" aria-label="Enlarge Poincaré disc for ${escapeHtml(e.sig)} ${escapeHtml(e.name)}">
            <span class="disc-frame">
              <img src="${escapeHtml(e.tile)}" alt="${escapeHtml(e.imageName)}" width="320" height="320" loading="${imgLoading}" decoding="async">
            </span>
          </button>
          <figcaption class="img-cap">Image: ${escapeHtml(e.imageName)}</figcaption>
        </figure>
        <article class="content">
          <div class="tags">
            <code class="sig-chip">${escapeHtml(e.sig)}</code>
            ${catBadge}
            ${kindBadge}
          </div>
          <h2>${escapeHtml(e.name)}</h2>
          ${akaLine}
          <p class="history">${escapeHtml(e.history)}</p>
          ${noteBlock}
          <div class="links">
            <a class="primary" href="${escapeHtml(e.orbiflowUrl)}" target="_blank" rel="noopener" aria-label="Open ${escapeHtml(e.sig)} ${escapeHtml(e.name)} in Orbiflow">Open in Orbiflow<svg class="arrow" aria-hidden="true"><use href="#out"/></svg></a>
            ${altLink}
            ${sourcesHtml}
          </div>
        </article>
      </li>`;
}

function renderHtml(data) {
  const { meta, entries } = data;
  const finite = entries.filter((e) => e.section === 'finite');
  const infinite = entries.filter((e) => e.section === 'infinite');
  const stripSvg = buildStripPlotSvg(finite);
  const finiteCards = finite.map((e, i) => renderCard(e, i)).join('\n      ');
  const infiniteCards = infinite.map((e, i) => renderCard(e, finite.length + i)).join('\n      ');

  const kindPills = KIND_ORDER.map((k) => {
    const km = KIND_META[k];
    const n = meta.kindCounts[k] || 0;
    return `<button type="button" class="pill kind-pill" data-kind-filter="${k}" aria-pressed="false" style="--kc:${km.color}"><span class="swatch" aria-hidden="true"></span>${escapeHtml(km.label)} <span class="pill-n">${n}</span></button>`;
  }).join('\n          ');

  const legendItems = ['triangles', 'cusped', 'pillows', 'closed'].map((k) => {
    const km = KIND_META[k];
    return `<span class="leg-item"><span class="leg-dot" style="background:${km.color}"></span>${escapeHtml(km.label)}</span>`;
  }).join('\n          ');

  const embeddedJson = escapeJsonForScript(data);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hyperbolic orbifolds sorted by tile area · Orbiflow</title>
<meta name="description" content="${meta.total} hyperbolic orbifolds ordered by exact Gauss–Bonnet tile area (K = −1), with Poincaré disc pebbles renders, Conway signatures, catalog status, and live Orbiflow links.">
<link rel="canonical" href="https://yaroslavvb.github.io/orbiflow/hyperbolic-orbifolds-by-area/">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='-16 -16 32 32'%3E%3Cg fill='none' stroke='%231b49c2' stroke-width='1.8'%3E%3Cellipse rx='14' ry='6'/%3E%3Cellipse rx='14' ry='6' transform='rotate(60)'/%3E%3Cellipse rx='14' ry='6' transform='rotate(-60)'/%3E%3C/g%3E%3C/svg%3E">
<style>
:root {
  --paper:#fff; --surface:#f7f9fc; --ink:#141e32; --body:#3e4a5d; --quiet:#596579;
  --blue:#1649c4; --wash:#edf3ff; --rule:#d9e0ed; --line:#b8caed;
  --amber-ink:#92400e; --amber-bg:#fef3c7; --amber-border:#f59e0b;
  --serif:"Iowan Old Style", "Palatino Linotype", Georgia, "Times New Roman", serif;
  --sans:"Helvetica Neue", Helvetica, Arial, sans-serif;
  --mono:"SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace;
}
* { box-sizing:border-box }
html { scroll-behavior:smooth }
@media (prefers-reduced-motion:reduce) { html { scroll-behavior:auto } }
body { margin:0; color:var(--ink); background:var(--paper); font:16.5px/1.55 var(--sans); -webkit-text-size-adjust:100% }
h1,h2,h3,p,ol,ul,figure,dl,dd { margin:0 }
a,button,summary { color:inherit; text-decoration:none; cursor:pointer; -webkit-tap-highlight-color:transparent }
button { border:0; padding:0; background:transparent; font:inherit }
a:hover,button:hover { color:var(--blue) }
:focus-visible { outline:3px solid var(--blue); outline-offset:2px; border-radius:4px }
.sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0 }
.wrap { width:min(1180px,92%); margin-inline:auto }
.arrow { width:.95em; height:.95em; flex:none; vertical-align:middle }

/* Header */
header { display:flex; align-items:center; justify-content:space-between; gap:1rem; min-height:64px; border-bottom:1px solid var(--rule) }
.brand { display:inline-flex; align-items:center; gap:9px; min-height:44px; font:600 21px/1.2 var(--sans); letter-spacing:-.045em }
.brand svg { color:var(--blue); width:32px; height:32px; flex:none }
.tools { display:flex; align-items:center; gap:clamp(10px,2.4vw,28px) }
.tools button,.tools a { display:inline-flex; align-items:center; gap:.45em; min-height:44px; font:500 14.5px/1.2 var(--sans); white-space:nowrap }
#key svg { width:18px; height:18px; flex:none }
#key[aria-expanded="true"] { color:var(--blue) }
.app { color:var(--blue); border:1px solid var(--line); border-radius:999px; padding:0 17px; transition:background .15s }
.app:hover { background:var(--wash); text-decoration:none }
.compact-txt { display:none }

/* Collapsible Symbol & Area Key */
#notation { padding:22px 0 26px; border-bottom:1px solid var(--rule); color:var(--body); font-size:15.5px }
#notation[hidden] { display:none }
.key-grid { display:grid; grid-template-columns:1.35fr 1fr; gap:20px 36px; align-items:start }
.key-dl { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:9px 24px }
.key-dl div { display:flex; gap:8px; align-items:baseline; white-space:nowrap }
.key-dl dt { font:600 17px/1.2 var(--mono); color:var(--blue); min-width:1.4em; text-align:center }
.key-formula { background:var(--surface); border:1px solid var(--rule); border-radius:10px; padding:14px 18px }
.key-formula .eq { font:600 17px/1.35 var(--mono); color:var(--ink); margin-bottom:6px }
.key-formula p { font-size:14px; line-height:1.5; color:var(--body) }
.key-foot { margin-top:12px; font-size:14px; color:var(--quiet); max-width:85ch }

/* Hero */
.hero { padding:20px 0 16px }
.eyebrow { display:flex; align-items:center; gap:12px; color:var(--blue); font:500 12px/1.3 var(--mono); letter-spacing:.085em; text-transform:uppercase }
.eyebrow::before { content:""; width:30px; height:1px; background:currentColor }
h1 { font:400 clamp(34px,4.2vw,54px)/1.08 var(--serif); letter-spacing:-.04em; margin:10px 0 10px; text-wrap:balance }
h1 em { font-style:italic; font-weight:400; color:var(--blue) }
.intro { max-width:86ch; color:var(--body); font-size:clamp(15.5px,1.2vw,17px); line-height:1.5; text-wrap:pretty }
.intro code { font:500 .91em var(--mono); color:var(--ink); background:var(--surface); border:1px solid var(--rule); border-radius:5px; padding:1px 5px; white-space:nowrap }

.kpis { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:10px; margin-top:16px }
.kpi { background:var(--surface); border:1px solid var(--rule); border-radius:10px; padding:11px 15px }
.kpi-val { font:400 clamp(24px,2.4vw,30px)/1.12 var(--serif); letter-spacing:-.03em; color:var(--ink) }
.kpi-val.is-mono { font-family:var(--mono); font-size:clamp(21px,2vw,26px); font-weight:600 }
.kpi-label { font:600 12px/1.25 var(--sans); color:var(--ink); margin-top:3px }
.kpi-sub { font:12px/1.3 var(--mono); color:var(--quiet); margin-top:1px }

/* Strip Plot */
.plot-card { margin:0 0 18px; border:1px solid var(--rule); border-radius:12px; background:var(--paper); padding:13px 18px 10px; position:relative }
.plot-head { display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:4px 16px; margin-bottom:6px }
.plot-title { font:400 18.5px/1.2 var(--serif); letter-spacing:-.02em; color:var(--ink) }
.plot-hint { font:12px/1.3 var(--mono); color:var(--quiet) }
.plot-scroll { width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch }
.strip-svg { display:block; width:100%; min-width:640px; height:auto }
.plot-dot { cursor:pointer; outline:none }
.plot-dot .dot-core { transition:transform .12s ease, r .12s ease }
.plot-dot:hover .dot-core,.plot-dot:focus-visible .dot-core { r:7.2 }
.plot-dot:focus-visible { outline:none }
.plot-dot:focus-visible .dot-core { stroke:#141e32; stroke-width:2.5 }
.plot-dot.is-dimmed { opacity:0.14; pointer-events:none }
.plot-legend { display:flex; flex-wrap:wrap; align-items:center; gap:8px 18px; margin-top:10px; padding-top:10px; border-top:1px solid var(--rule); font-size:13px; color:var(--body) }
.leg-group { display:flex; flex-wrap:wrap; align-items:center; gap:6px 16px }
.leg-sep { width:1px; height:14px; background:var(--rule) }
.leg-item { display:inline-flex; align-items:center; gap:6px; white-space:nowrap }
.leg-dot { width:10px; height:10px; border-radius:50%; display:inline-block; flex:none }
.leg-dot.is-in { background:var(--ink) }
.leg-dot.is-out { background:#fff; border:2.4px solid var(--ink); box-shadow:0 0 0 1.4px var(--amber-border); width:11px; height:11px }

#plot-tooltip { position:fixed; z-index:80; pointer-events:none; background:#141e32; color:#fff; border-radius:8px; padding:8px 11px; max-width:280px; font:13px/1.35 var(--sans); box-shadow:0 10px 26px rgba(20,30,50,.22) }
#plot-tooltip[hidden] { display:none }
#plot-tooltip .tt-top { display:flex; align-items:baseline; gap:8px; margin-bottom:2px }
#plot-tooltip .tt-sig { font:600 14px/1.2 var(--mono); color:#93c5fd }
#plot-tooltip .tt-area { font:600 13.5px/1.2 var(--mono); color:#fff; margin-left:auto }
#plot-tooltip .tt-name { color:#e2e8f0; font-size:12.5px }
#plot-tooltip .tt-cat { display:inline-block; margin-top:4px; font:500 11px/1.2 var(--mono); padding:2px 6px; border-radius:4px }
#plot-tooltip .tt-cat.in { background:rgba(147,197,253,.2); color:#dbeafe }
#plot-tooltip .tt-cat.out { background:rgba(245,158,11,.25); color:#fde68a }

/* Sticky Filter Bar */
.filter-bar { position:sticky; top:var(--ss-top,0px); z-index:30; background:rgba(255,255,255,.95); backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px); border-block:1px solid var(--rule); padding:10px 0; margin-bottom:8px }
.filter-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
.filter-row + .filter-row { margin-top:8px }
.pill-group { display:flex; align-items:center; gap:6px; flex-wrap:wrap }
.pill { display:inline-flex; align-items:center; gap:6px; min-height:44px; padding:0 14px; border-radius:999px; border:1px solid var(--rule); background:#fff; color:var(--body); font:500 13.5px/1.2 var(--sans); white-space:nowrap; transition:background .15s, border-color .15s, color .15s }
.pill:hover { border-color:var(--line); color:var(--ink); background:var(--surface) }
.pill[aria-pressed="true"] { background:var(--ink); border-color:var(--ink); color:#fff }
.pill[data-cat-filter="out"][aria-pressed="true"] { background:var(--amber-ink); border-color:var(--amber-ink); color:#fff }
.pill-n { font:500 12px/1 var(--mono); opacity:.78 }
.kind-pill .swatch { width:9px; height:9px; border-radius:50%; background:var(--kc, var(--ink)); flex:none }
.kind-pill[aria-pressed="true"] .swatch { background:#fff }

.search-wrap { position:relative; flex:1 1 240px; min-width:190px; max-width:390px; margin-left:auto }
#search-input { width:100%; min-height:44px; border:1px solid var(--rule); border-radius:999px; padding:0 40px 0 36px; font:14.5px/1.2 var(--sans); color:var(--ink); background:var(--surface) }
#search-input:focus { outline:3px solid var(--blue); outline-offset:1px; background:#fff; border-color:var(--blue) }
.search-icon { position:absolute; left:13px; top:50%; transform:translateY(-50%); width:16px; height:16px; color:var(--quiet); pointer-events:none }
#search-clear { position:absolute; right:2px; top:50%; transform:translateY(-50%); width:40px; height:40px; display:inline-flex; align-items:center; justify-content:center; border-radius:50%; color:var(--quiet); font-size:18px }
#search-clear[hidden] { display:none }

.view-toggle { display:inline-flex; border:1px solid var(--rule); border-radius:999px; padding:0; background:var(--surface); overflow:hidden }
.view-toggle button { min-height:44px; padding:0 14px; border-radius:999px; font:500 13px/1 var(--sans); color:var(--body); white-space:nowrap }
.view-toggle button[aria-pressed="true"] { background:#fff; color:var(--ink); box-shadow:inset 0 0 0 1px var(--rule) }
.count-status { margin-left:auto; font:500 12.5px/1.2 var(--mono); color:var(--quiet); white-space:nowrap }

/* Section Headers */
.section-head { padding:34px 0 14px; border-bottom:2px solid var(--ink); display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:8px 16px; scroll-margin-top:140px }
.section-head h2 { font:400 clamp(26px,2.8vw,34px)/1.12 var(--serif); letter-spacing:-.03em }
.section-meta { font:500 13px/1.3 var(--mono); color:var(--quiet) }
.funnel-callout { margin:18px 0 6px; padding:16px 20px; border-left:3px solid #475569; background:var(--surface); border-radius:0 10px 10px 0; color:var(--body); font-size:15px; line-height:1.55; max-width:92ch }
.funnel-callout strong { color:var(--ink) }
.funnel-callout code { font:500 .92em var(--mono); background:#fff; border:1px solid var(--rule); border-radius:4px; padding:0 5px }

/* Cards List */
.cards-list { list-style:none; padding:0 }
.entry-row {
  --rail:176px;
  display:grid;
  grid-template-columns:var(--rail) 224px minmax(0,1fr);
  gap:0 28px;
  align-items:center;
  padding:26px 0;
  position:relative;
  scroll-margin-top:156px;
  transition:background .35s ease;
}
.entry-row[hidden] { display:none }
.entry-row::before { content:""; position:absolute; left:var(--rail); top:0; bottom:0; width:1px; background:var(--line) }
.entry-row::after { content:""; position:absolute; bottom:0; left:calc(var(--rail) + 28px); right:0; height:1px; background:var(--rule) }
.entry-row:last-child::after { content:none }
.entry-row.is-outside { background:linear-gradient(90deg, rgba(254,243,199,.22) 0%, rgba(254,243,199,0) 32%) }
.entry-row.is-flash { background:var(--wash) !important; border-radius:10px }

/* Column 1: Rank & Area Rail */
.rail { position:relative; padding-right:22px; text-align:right }
.rail::after {
  content:"";
  position:absolute;
  right:-6px;
  top:50%;
  transform:translateY(-50%);
  width:11px;
  height:11px;
  border-radius:50%;
  background:var(--kind-color, var(--blue));
  border:2px solid var(--paper);
  box-shadow:0 0 0 1.2px var(--kind-color, var(--blue));
}
.entry-row.is-outside .rail::after {
  background:#fff;
  border:2.6px solid var(--kind-color, var(--blue));
  box-shadow:0 0 0 1.4px var(--amber-border);
}
.rank-line { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:5px; margin-bottom:2px }
.rank { font:600 13px/1.2 var(--mono); color:var(--quiet) }
.tie-tag { font:500 11px/1.2 var(--mono); color:var(--blue); background:var(--wash); border-radius:4px; padding:2px 5px; white-space:nowrap }
.area-val { font:400 clamp(27px,2.5vw,34px)/1.08 var(--serif); letter-spacing:-.03em; color:var(--ink) }
.area-val.area-inf { font-size:clamp(34px,3vw,42px); line-height:1 }
.area-sub { font:500 12.5px/1.35 var(--mono); color:var(--quiet); margin-top:2px }
.area-bar { width:100%; max-width:128px; margin:7px 0 6px auto; height:4px; border-radius:999px; background:#e8edf6; overflow:hidden }
.area-bar span { display:block; height:100%; border-radius:999px; background:var(--kind-color, var(--blue)) }
.rail-meta { font:12px/1.35 var(--mono); color:var(--quiet) }
.moduli-pill { display:inline-block; margin-top:5px; font:500 11px/1.2 var(--mono); color:var(--quiet); border:1px solid var(--rule); border-radius:999px; padding:2px 8px; background:var(--surface) }
.moduli-pill.is-rigid { color:#1649c4; border-color:#c5d7fb; background:var(--wash) }

/* Column 2: Poincaré Disc Thumbnail */
.thumb-col { display:flex; flex-direction:column; align-items:center; gap:7px }
.disc-btn { display:block; padding:4px; border-radius:50%; background:transparent; transition:transform .16s ease }
.disc-btn:hover { transform:scale(1.035) }
.disc-frame { display:block; width:196px; height:196px; border-radius:50%; overflow:hidden; background:#fff; border:1px solid var(--rule); box-shadow:0 4px 16px rgba(20,30,50,.06) }
.disc-frame img { display:block; width:100%; height:100%; object-fit:cover }
.img-cap { font:italic 12.5px/1.35 var(--serif); color:var(--quiet); text-align:center; max-width:214px; text-wrap:balance }

/* Column 3: Content */
.content { min-width:0 }
.tags { display:flex; flex-wrap:wrap; align-items:center; gap:7px 9px; margin-bottom:7px }
.sig-chip { font:600 16px/1.2 var(--mono); color:var(--blue); background:var(--wash); border:1px solid #d5e2fc; padding:3px 9px; border-radius:6px; white-space:nowrap }
.badge { display:inline-flex; align-items:center; gap:3px; font:600 11.5px/1.2 var(--sans); letter-spacing:.01em; padding:3px 9px; border-radius:999px; white-space:nowrap }
.badge-in { color:#1649c4; background:#edf3ff; border:1px solid #c5d7fb }
.badge-in .local-dot { font-weight:500; opacity:.78 }
.badge-out { color:var(--amber-ink); background:var(--amber-bg); border:1px solid var(--amber-border) }
.badge-kind { color:var(--kc); background:var(--kb); border:1px solid var(--kbr) }

.content h2 { font:400 clamp(22px,2.1vw,28px)/1.16 var(--serif); letter-spacing:-.025em; color:var(--ink); text-wrap:balance }
.aka { font:12.5px/1.4 var(--mono); color:var(--quiet); margin-top:4px }
.history { margin-top:9px; color:var(--body); font-size:15.5px; line-height:1.56; max-width:68ch; text-wrap:pretty }
.entry-note { margin-top:9px; padding:8px 12px; border-left:2.5px solid var(--amber-border); background:#fffbeb; border-radius:0 6px 6px 0; font-size:13.5px; line-height:1.45; color:#78350f; max-width:66ch }

.links { display:flex; flex-wrap:wrap; align-items:center; gap:0 20px; margin-top:6px }
.links a { display:inline-flex; align-items:center; gap:.35em; min-height:44px; font:500 14px/1.2 var(--sans); color:var(--quiet) }
.links a:hover { text-decoration:underline; text-underline-offset:3px; color:var(--blue) }
.links .primary { color:var(--blue); font-weight:600 }
.links .secondary { color:var(--ink); font-weight:500 }

/* Compact Table View */
.table-wrap { margin-top:16px; border:1px solid var(--rule); border-radius:12px; overflow-x:auto; background:#fff; -webkit-overflow-scrolling:touch }
.table-wrap[hidden] { display:none }
.compact-table { width:100%; border-collapse:collapse; min-width:860px; font-size:14px }
.compact-table thead th { text-align:left; font:600 12px/1.2 var(--mono); letter-spacing:.05em; text-transform:uppercase; color:var(--quiet); background:var(--surface); border-bottom:1px solid var(--rule); padding:11px 12px; white-space:nowrap }
.compact-table tbody td { padding:10px 12px; border-bottom:1px solid #edf0f6; vertical-align:middle }
.compact-table tbody tr:last-child td { border-bottom:none }
.compact-table tbody tr.is-outside { background:rgba(254,243,199,.25) }
.compact-table tbody tr:hover { background:var(--surface) }
.compact-table tbody tr.is-flash { background:var(--wash) }
.compact-table .td-rank { font:600 12.5px var(--mono); color:var(--quiet); white-space:nowrap }
.compact-table .td-disc-btn { display:block; width:48px; height:48px; border-radius:50%; overflow:hidden; border:1px solid var(--rule); background:#fff; padding:0 }
.compact-table .td-disc-btn img { display:block; width:48px; height:48px; object-fit:cover }
.compact-table .td-sig code { font:600 13.5px var(--mono); color:var(--blue); background:var(--wash); padding:2px 7px; border-radius:5px; white-space:nowrap }
.compact-table .td-name strong { font:500 14.5px/1.25 var(--serif); color:var(--ink); display:block }
.compact-table .td-name em { font:italic 12px/1.3 var(--serif); color:var(--quiet); display:block; margin-top:2px }
.compact-table .td-area { font:600 13.5px/1.25 var(--mono); white-space:nowrap }
.compact-table .td-area small { display:block; font-weight:400; color:var(--quiet); font-size:11.5px; margin-top:2px }
.compact-table .td-open a { display:inline-flex; align-items:center; gap:4px; min-height:44px; font-weight:600; color:var(--blue); white-space:nowrap }

/* Empty State */
#empty-state { padding:56px 20px; text-align:center; border:1px dashed var(--line); border-radius:14px; margin:24px 0; background:var(--surface) }
#empty-state[hidden] { display:none }
#empty-state h3 { font:400 24px/1.2 var(--serif); margin-bottom:8px }
#empty-state p { color:var(--body); margin-bottom:16px }
#reset-filters { display:inline-flex; align-items:center; justify-content:center; min-height:44px; padding:0 20px; border-radius:999px; background:var(--blue); color:#fff; font-weight:600; font-size:14.5px }
#reset-filters:hover { background:#1139a3; color:#fff }

/* Lightbox */
dialog#lightbox { padding:0; border:0; border-radius:18px; max-width:min(540px, 94vw); width:100%; background:#fff; color:var(--ink); box-shadow:0 24px 64px rgba(20,30,50,.32); overflow:visible }
dialog#lightbox::backdrop { background:rgba(20,30,50,.62); backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px) }
.lb-inner { padding:20px 22px 22px; position:relative }
.lb-top { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px }
.lb-badges { display:flex; flex-wrap:wrap; align-items:center; gap:7px }
#lb-close { min-width:44px; min-height:44px; border-radius:50%; border:1px solid var(--rule); display:inline-flex; align-items:center; justify-content:center; font-size:22px; line-height:1; color:var(--ink); background:var(--surface); flex:none }
#lb-close:hover { background:var(--wash); color:var(--blue) }
.lb-img-wrap { width:min(340px, 78vw); aspect-ratio:1; margin:0 auto 14px; border-radius:50%; overflow:hidden; border:1px solid var(--rule); background:#fff; box-shadow:0 8px 24px rgba(20,30,50,.08) }
#lb-img { display:block; width:100%; height:100%; object-fit:cover }
#lb-title { font:400 24px/1.18 var(--serif); letter-spacing:-.02em; text-align:center }
#lb-cap { font:italic 13.5px/1.35 var(--serif); color:var(--quiet); text-align:center; margin-top:4px }
.lb-stats { display:flex; flex-wrap:wrap; justify-content:center; gap:6px 14px; margin-top:12px; padding:10px 12px; background:var(--surface); border-radius:10px; font:500 12.5px/1.3 var(--mono); color:var(--body) }
.lb-actions { display:flex; flex-wrap:wrap; justify-content:center; gap:10px; margin-top:14px }
.lb-actions a { display:inline-flex; align-items:center; gap:.4em; min-height:44px; padding:0 20px; border-radius:999px; font-weight:600; font-size:14.5px }
#lb-open { background:var(--blue); color:#fff }
#lb-open:hover { background:#1139a3; color:#fff }
#lb-alt { border:1px solid var(--line); color:var(--blue); background:#fff }
#lb-alt[hidden] { display:none }

/* Footer */
footer { display:flex; align-items:center; justify-content:space-between; gap:14px 28px; flex-wrap:wrap; padding:28px 0 44px; margin-top:34px; border-top:1px solid var(--rule); font-size:14px; color:var(--quiet) }
footer p { max-width:68ch }
.foot-links { display:flex; align-items:center; gap:18px; flex-wrap:wrap }
.foot-links a,.foot-links button { display:inline-flex; align-items:center; min-height:44px; font-weight:500; color:var(--ink) }
.foot-links a:hover,.foot-links button:hover { color:var(--blue) }

/* Responsive */
@media (max-width:1020px) {
  .entry-row { --rail:146px; grid-template-columns:var(--rail) 186px minmax(0,1fr); gap:0 22px }
  .disc-frame { width:168px; height:168px }
  .key-grid { grid-template-columns:1fr }
}
@media (max-width:780px) {
  .key-dl { grid-template-columns:1fr; gap:8px }
  .key-dl div { white-space:normal }
  .wrap { width:min(94%, 680px) }
  header { min-height:62px }
  .brand { font-size:18px; gap:6px }
  .brand svg { width:27px; height:27px }
  .app { border:0; padding:0 }
  #key svg { display:none }
  .hero { padding:26px 0 18px }
  .kpis { grid-template-columns:repeat(2, minmax(0,1fr)); gap:9px; margin-top:20px }
  .kpi { padding:12px 14px }
  .plot-card { padding:14px 12px 12px }
  .leg-sep { display:none }
  .filter-bar { padding:8px 0; position:static }
  .filter-row { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:none; -webkit-overflow-scrolling:touch; gap:6px; padding-bottom:2px }
  .filter-row::-webkit-scrollbar { display:none }
  .filter-row.row-top { flex-wrap:wrap; overflow-x:visible }
  .pill-group.kind-pills { flex-wrap:nowrap; padding-right:8px }
  .search-wrap { order:3; flex:1 1 100%; max-width:none; margin-left:0 }
  .count-status { display:none }
  .entry-row { --rail:6px; grid-template-columns:1fr; gap:0; padding:22px 0 24px 20px; scroll-margin-top:184px }
  .entry-row::before { left:4px }
  .entry-row::after { left:20px }
  .rail { padding-right:0; text-align:left; display:flex; flex-wrap:wrap; align-items:baseline; gap:6px 10px; margin-bottom:10px }
  .rail::after { left:-21px; right:auto; top:14px; transform:none }
  .rank-line { justify-content:flex-start; margin-bottom:0 }
  .area-val { font-size:26px }
  .area-val.area-inf { font-size:30px }
  .area-bar { display:none }
  .rail-meta { width:100% }
  .moduli-pill { margin-top:0 }
  .thumb-col { margin:4px auto 12px; width:100% }
  .disc-frame { width:min(210px, 68vw); height:min(210px, 68vw) }
  .img-cap { max-width:34ch }
  .history { font-size:15px }
  .links { gap:2px 16px }
  footer { flex-direction:column; align-items:flex-start }
}
@media (max-width:440px) {
  .wide-txt { display:none }
  .compact-txt { display:inline }
  .tools { gap:12px }
  .tools button,.tools a { font-size:13.5px }
  .pill { padding:0 11px; font-size:13px }
  .view-toggle button { padding:0 10px; font-size:12.5px }
  .kpis { grid-template-columns:repeat(2, minmax(0,1fr)) }
}
@media print {
  .tools,.filter-bar,.plot-card,footer button { display:none }
  .entry-row { break-inside:avoid; padding-block:16px }
  .wrap { width:100% }
}
</style>
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <symbol id="out" viewBox="0 0 18 18"><path d="M4 14 14 4M4.9 4H14v9.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></symbol>
  <symbol id="magnify" viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m12.8 12.8 4.2 4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></symbol>
</defs></svg>

<div class="wrap">
<header>
  <a class="brand" href="../">
    <svg viewBox="-17 -17 34 34" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      <ellipse rx="15" ry="6"/><ellipse rx="15" ry="6" transform="rotate(60)"/><ellipse rx="15" ry="6" transform="rotate(-60)"/>
    </svg>Orbiflow
  </a>
  <div class="tools">
    <button type="button" id="key" aria-controls="notation" aria-expanded="false">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 3.5q4-1.5 8.5.7 4.5-2.2 8.5-.7v13q-4-1.5-8.5.7-4.5-2.2-8.5-.7zM10 4.2v13"/></svg>
      <span class="wide-txt">Symbol &amp; area key</span><span class="compact-txt">Key</span>
    </button>
    <a class="app" href="https://yaroslavvb.github.io/orbiflow/" target="_blank" rel="noopener">
      <span class="wide-txt">Open Orbiflow</span><span class="compact-txt">Open app</span><svg class="arrow" aria-hidden="true"><use href="#out"/></svg>
    </a>
  </div>
</header>

<aside id="notation" hidden data-ss-id="notation">
  <div class="key-grid">
    <dl class="key-dl">
      <div><dt>o</dt><dd>handle (cost 2)</dd></div>
      <div><dt>×</dt><dd>crosscap (cost 1)</dd></div>
      <div><dt>∗</dt><dd>mirror loop (cost 1)</dd></div>
      <div><dt>p</dt><dd>cone point, order p</dd></div>
      <div><dt>∞</dt><dd>cusp (cost 1, or ½ on ∗)</dd></div>
      <div><dt>f</dt><dd>open funnel (area ∞)</dd></div>
      <div><dt>|</dt><dd>half-funnel (cost ½)</dd></div>
    </dl>
    <div class="key-formula">
      <div class="eq">A = −2πχ = 2π(cost − 2)</div>
      <p>For curvature <em>K</em> = −1, Conway’s cost counts topology: each cone point of order <em>p</em> adds <strong>(p−1)/p</strong>, and each mirror corner of order <em>q</em> adds <strong>(q−1)/(2q)</strong>. A hyperbolic orbifold always has cost &gt; 2.</p>
    </div>
  </div>
  <p class="key-foot">Equal-area ties are ordered with mirror polygons first, then cones/cusps, then handles/crosscaps, then signature. Clicking any orbifold opens the exact Poincaré disc <code>print=pebbles&amp;marks=1</code> view shown in its thumbnail. <strong>Not in catalog</strong> marks the ${meta.notInCatalogCount} notable orbifolds outside Orbiflow’s famous catalog.</p>
</aside>

<main>
  <section class="hero" data-ss-id="introduction" data-ss-section="Introduction">
    <p class="eyebrow">K = −1 · Gauss–Bonnet · ${meta.total} Orbifolds</p>
    <h1>Hyperbolic orbifolds <em>sorted by tile area</em></h1>
    <p class="intro">Every hyperbolic orbifold tiles the Poincaré disc with a fundamental region whose exact area is <code>A = −2πχ = 2π(cost − 2)</code>. This atlas ranks all ${meta.total} orbifolds — ${meta.inCatalogCount} from Orbiflow’s catalog and ${meta.notInCatalogCount} notable extras — from Siegel’s minimum <code>π/42</code> up to the genus-7 Fricke–Macbeath surface at <code>24π</code>, followed by ${meta.infiniteCount} infinite-area funnel orbifolds ordered by convex-core area.</p>
    <div class="kpis" role="list" aria-label="Summary statistics">
      <div class="kpi" role="listitem">
        <div class="kpi-val">${meta.total}</div>
        <div class="kpi-label">Total orbifolds</div>
        <div class="kpi-sub">${meta.finiteCount} finite · ${meta.infiniteCount} infinite</div>
      </div>
      <div class="kpi" role="listitem">
        <div class="kpi-val">${meta.inCatalogCount} / ${meta.notInCatalogCount}</div>
        <div class="kpi-label">In catalog / Outside</div>
        <div class="kpi-sub">${meta.localCatalogCount} local · ${meta.sharedCatalogCount} shared</div>
      </div>
      <div class="kpi" role="listitem">
        <div class="kpi-val is-mono">${escapeHtml(meta.smallestFinite.piText)}</div>
        <div class="kpi-label">Smallest tile</div>
        <div class="kpi-sub">${escapeHtml(meta.smallestFinite.sig)} · Siegel’s limit</div>
      </div>
      <div class="kpi" role="listitem">
        <div class="kpi-val is-mono">${escapeHtml(meta.largestFinite.piText)}</div>
        <div class="kpi-label">Largest finite</div>
        <div class="kpi-sub">${escapeHtml(meta.largestFinite.sig)} · + ${meta.infiniteCount} funnels</div>
      </div>
    </div>
  </section>

  <section class="plot-card" aria-label="Interactive log-scale area strip plot" data-ss-id="strip-plot" data-ss-section="Area spectrum">
    <div class="plot-head">
      <h2 class="plot-title">Finite-area spectrum (log scale)</h2>
      <span class="plot-hint">Hover to inspect · Click any dot to jump</span>
    </div>
    <div class="plot-scroll">
      ${stripSvg}
    </div>
    <div class="plot-legend">
      <div class="leg-group" aria-label="Orbifold kinds">
        ${legendItems}
      </div>
      <span class="leg-sep" aria-hidden="true"></span>
      <div class="leg-group" aria-label="Catalog status">
        <span class="leg-item"><span class="leg-dot is-in" aria-hidden="true"></span>In catalog (${meta.inCatalogCount})</span>
        <span class="leg-item"><span class="leg-dot is-out" aria-hidden="true"></span>Not in catalog (${meta.notInCatalogCount})</span>
      </div>
    </div>
  </section>

  <div class="filter-bar" role="region" aria-label="Filter and search orbifolds">
    <div class="filter-row row-top">
      <div class="pill-group" role="group" aria-label="Filter by catalog status">
        <button type="button" class="pill" data-cat-filter="all" aria-pressed="true">All <span class="pill-n">${meta.total}</span></button>
        <button type="button" class="pill" data-cat-filter="in" aria-pressed="false">In catalog <span class="pill-n">${meta.inCatalogCount}</span></button>
        <button type="button" class="pill" data-cat-filter="out" aria-pressed="false">Not in catalog <span class="pill-n">${meta.notInCatalogCount}</span></button>
      </div>
      <div class="search-wrap">
        <svg class="search-icon" aria-hidden="true"><use href="#magnify"/></svg>
        <label class="sr-only" for="search-input">Search orbifolds</label>
        <input id="search-input" type="search" placeholder="Search signature, Escher, Takeuchi…" autocomplete="off" spellcheck="false">
        <button type="button" id="search-clear" aria-label="Clear search" hidden>×</button>
      </div>
      <div class="view-toggle" role="group" aria-label="Display layout">
        <button type="button" id="view-cards" aria-pressed="true">Cards</button>
        <button type="button" id="view-table" aria-pressed="false">Compact table</button>
      </div>
    </div>
    <div class="filter-row">
      <div class="pill-group kind-pills" role="group" aria-label="Filter by orbifold kind">
        <button type="button" class="pill" data-kind-filter="all" aria-pressed="true">All kinds</button>
        ${kindPills}
      </div>
      <span class="count-status" id="live-count" aria-live="polite">Showing ${meta.total} of ${meta.total}</span>
    </div>
  </div>

  <div id="empty-state" hidden>
    <h3>No matching orbifolds</h3>
    <p>Try clearing your search term or switching the catalog and kind filters.</p>
    <button type="button" id="reset-filters">Reset all filters</button>
  </div>

  <section id="sec-finite" data-ss-id="finite-area" data-ss-section="Finite-area orbifolds">
    <div class="section-head">
      <h2>Finite-Area Hyperbolic Orbifolds</h2>
      <span class="section-meta" id="finite-meta">#1–#${meta.finiteCount} · ${escapeHtml(meta.smallestFinite.piText)} to ${escapeHtml(meta.largestFinite.piText)}</span>
    </div>
    <ol class="cards-list" id="finite-list" aria-label="Finite-area hyperbolic orbifolds sorted ascending by tile area">
      ${finiteCards}
    </ol>
    <div class="table-wrap" id="finite-table-wrap" hidden></div>
  </section>

  <section id="sec-infinite" data-ss-id="infinite-area" data-ss-section="Infinite-area funnels">
    <div class="section-head">
      <h2>Infinite-Area Hyperbolic Orbifolds: Open Funnels &amp; Schottky Groups</h2>
      <span class="section-meta" id="infinite-meta">#${meta.finiteCount + 1}–#${meta.total} · Area ∞ · Core 0 to ${escapeHtml(meta.largestCore.corePiText)}</span>
    </div>
    <p class="funnel-callout"><strong>Why area is ∞:</strong> Any orbifold with an open funnel (<code>f</code>) or half-funnel (<code>|</code>) flares exponentially to the boundary at infinity, giving infinite total hyperbolic area. These ${meta.infiniteCount} entries are sorted ascending by their finite <strong>convex-core area</strong> <code>−2πχ_core</code> — starting at <code>0</code> for the cylinders <code>22f</code> and <code>ff</code>, whose core is a single closed waist geodesic.</p>
    <ol class="cards-list" id="infinite-list" aria-label="Infinite-area hyperbolic orbifolds sorted ascending by convex-core area">
      ${infiniteCards}
    </ol>
    <div class="table-wrap" id="infinite-table-wrap" hidden></div>
  </section>
</main>

<footer data-ss-id="colophon">
  <p>All areas are computed exactly for constant curvature <em>K</em> = −1 using Gauss–Bonnet (<code>A = −2πχ</code>). Thumbnails show Orbiflow’s Poincaré disc <code>pebbles</code> print with symmetry marks enabled (<code>marks=1</code>).</p>
  <div class="foot-links">
    <a href="../historical-surfaces/">Historical surfaces</a>
    <a href="https://yaroslavvb.github.io/orbiflow/" target="_blank" rel="noopener">Orbiflow app</a>
    <button type="button" id="back">Back to top ↑</button>
  </div>
</footer>
</div>

<div id="plot-tooltip" hidden role="tooltip"></div>

<dialog id="lightbox" aria-labelledby="lb-title">
  <div class="lb-inner">
    <div class="lb-top">
      <div class="lb-badges">
        <code class="sig-chip" id="lb-sig"></code>
        <span class="badge" id="lb-cat"></span>
      </div>
      <button type="button" id="lb-close" aria-label="Close preview">×</button>
    </div>
    <div class="lb-img-wrap">
      <img id="lb-img" alt="" width="320" height="320">
    </div>
    <h3 id="lb-title"></h3>
    <p id="lb-cap"></p>
    <div class="lb-stats" id="lb-stats"></div>
    <div class="lb-actions">
      <a id="lb-open" href="#" target="_blank" rel="noopener">Open in Orbiflow<svg class="arrow" aria-hidden="true"><use href="#out"/></svg></a>
      <a id="lb-alt" href="#" target="_blank" rel="noopener" hidden></a>
    </div>
  </div>
</dialog>

<script id="orbifolds-data" type="application/json">${embeddedJson}</script>
<script>
(() => {
  const raw = document.getElementById('orbifolds-data');
  if (!raw) return;
  const DATA = JSON.parse(raw.textContent);
  const byId = new Map(DATA.entries.map((e) => [e.id, e]));

  const state = { cat: 'all', kind: 'all', q: '', view: 'cards' };

  const keyBtn = document.getElementById('key');
  const notation = document.getElementById('notation');
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  const viewCardsBtn = document.getElementById('view-cards');
  const viewTableBtn = document.getElementById('view-table');
  const liveCount = document.getElementById('live-count');
  const emptyState = document.getElementById('empty-state');
  const resetBtn = document.getElementById('reset-filters');
  const secFinite = document.getElementById('sec-finite');
  const secInfinite = document.getElementById('sec-infinite');
  const finiteList = document.getElementById('finite-list');
  const infiniteList = document.getElementById('infinite-list');
  const finiteTableWrap = document.getElementById('finite-table-wrap');
  const infiniteTableWrap = document.getElementById('infinite-table-wrap');
  const finiteMeta = document.getElementById('finite-meta');
  const infiniteMeta = document.getElementById('infinite-meta');
  const tooltip = document.getElementById('plot-tooltip');
  const lightbox = document.getElementById('lightbox');

  const cardEls = new Map();
  document.querySelectorAll('.entry-row').forEach((el) => cardEls.set(el.dataset.id, el));
  const dotEls = Array.from(document.querySelectorAll('.plot-dot'));
  const searchIndex = new Map(DATA.entries.map((e) => [
    e.id,
    [
      e.sig,
      e.ascii,
      e.token,
      e.name,
      e.imageName,
      e.orbifoldKind.kindLabel,
      e.orbifoldKind.kindGroup,
      e.area.piText,
      e.area.corePiText,
      ...(e.aka || []),
      e.history || '',
      e.note || '',
    ].join(' ').toLowerCase(),
  ]));

  let tablesBuilt = false;
  let tableRowEls = new Map();

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtDec(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '∞';
    if (val === 0) return '0';
    if (val < 1) return val.toFixed(4);
    if (val < 10) return val.toFixed(3);
    return val.toFixed(2);
  }

  function buildTableHtml(list) {
    const rows = list.map((e) => {
      const isInf = e.area.isInfinite;
      const areaCell = isInf
        ? '∞<small>Core: ' + esc(e.area.corePiText) + '</small>'
        : esc(e.area.piText) + '<small>' + fmtDec(e.area.decimal) + '</small>';
      const badge = e.inCatalog
        ? '<span class="badge badge-in">In catalog</span>'
        : '<span class="badge badge-out">Not in catalog</span>';
      return '<tr class="' + (e.inCatalog ? '' : 'is-outside') + '" data-id="' + esc(e.id) + '" id="row-' + esc(e.id) + '">'
        + '<td class="td-rank">#' + e.rank + '</td>'
        + '<td><button type="button" class="td-disc-btn" data-zoom="' + esc(e.id) + '" aria-label="Enlarge ' + esc(e.sig) + ' ' + esc(e.name) + '"><img src="' + esc(e.tile) + '" alt="' + esc(e.imageName) + '" width="48" height="48" loading="lazy"></button></td>'
        + '<td class="td-sig"><code>' + esc(e.sig) + '</code></td>'
        + '<td class="td-name"><strong>' + esc(e.name) + '</strong><em>' + esc(e.imageName) + '</em></td>'
        + '<td class="td-area">' + areaCell + '</td>'
        + '<td>' + esc(e.orbifoldKind.kindLabel) + '</td>'
        + '<td>' + badge + '</td>'
        + '<td class="td-open"><a href="' + esc(e.orbiflowUrl) + '" target="_blank" rel="noopener">Open<svg class="arrow" aria-hidden="true"><use href="#out"/></svg></a></td>'
        + '</tr>';
    }).join('');
    return '<table class="compact-table"><thead><tr><th>Rank</th><th>Disc</th><th>Sig</th><th>Name &amp; image</th><th>Tile area</th><th>Kind</th><th>Catalog</th><th>Orbiflow</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function ensureTables() {
    if (tablesBuilt) return;
    tablesBuilt = true;
    const finite = DATA.entries.filter((e) => e.section === 'finite');
    const infinite = DATA.entries.filter((e) => e.section === 'infinite');
    finiteTableWrap.innerHTML = buildTableHtml(finite);
    infiniteTableWrap.innerHTML = buildTableHtml(infinite);
    tableRowEls = new Map();
    document.querySelectorAll('.compact-table tbody tr').forEach((tr) => tableRowEls.set(tr.dataset.id, tr));
  }

  function matches(e, q) {
    if (state.cat !== 'all') {
      const wantIn = state.cat === 'in';
      if (e.inCatalog !== wantIn) return false;
    }
    if (state.kind !== 'all' && e.orbifoldKind.kindGroup !== state.kind) return false;
    if (q) {
      const hay = searchIndex.get(e.id) || '';
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function applyFilters() {
    const q = state.q.trim().toLowerCase();
    let finiteShown = 0;
    let infiniteShown = 0;
    const visibleIds = new Set();

    for (const e of DATA.entries) {
      const ok = matches(e, q);
      if (ok) {
        visibleIds.add(e.id);
        if (e.section === 'finite') finiteShown++;
        else infiniteShown++;
      }
      const card = cardEls.get(e.id);
      if (card) card.hidden = !ok;
      if (tablesBuilt) {
        const tr = tableRowEls.get(e.id);
        if (tr) tr.hidden = !ok;
      }
    }

    for (const dot of dotEls) {
      dot.classList.toggle('is-dimmed', !visibleIds.has(dot.dataset.id));
    }

    const totalShown = finiteShown + infiniteShown;
    liveCount.textContent = 'Showing ' + totalShown + ' of ' + DATA.meta.total;
    emptyState.hidden = totalShown > 0;
    secFinite.hidden = finiteShown === 0;
    secInfinite.hidden = infiniteShown === 0;

    const isTable = state.view === 'table';
    finiteList.hidden = isTable;
    infiniteList.hidden = isTable;
    finiteTableWrap.hidden = !isTable || finiteShown === 0;
    infiniteTableWrap.hidden = !isTable || infiniteShown === 0;

    finiteMeta.textContent = finiteShown === DATA.meta.finiteCount
      ? '#1–#' + DATA.meta.finiteCount + ' · ' + DATA.meta.smallestFinite.piText + ' to ' + DATA.meta.largestFinite.piText
      : finiteShown + ' of ' + DATA.meta.finiteCount + ' shown';
    infiniteMeta.textContent = infiniteShown === DATA.meta.infiniteCount
      ? '#' + (DATA.meta.finiteCount + 1) + '–#' + DATA.meta.total + ' · Area ∞ · Core 0 to ' + DATA.meta.largestCore.corePiText
      : infiniteShown + ' of ' + DATA.meta.infiniteCount + ' shown';

    searchClear.hidden = !state.q;
  }

  function setPressed(selector, attr, val) {
    document.querySelectorAll(selector).forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.getAttribute(attr) === val ? 'true' : 'false');
    });
  }

  document.querySelectorAll('[data-cat-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.cat = btn.dataset.catFilter;
      setPressed('[data-cat-filter]', 'data-cat-filter', state.cat);
      applyFilters();
    });
  });

  document.querySelectorAll('[data-kind-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.kind = btn.dataset.kindFilter;
      setPressed('[data-kind-filter]', 'data-kind-filter', state.kind);
      applyFilters();
    });
  });

  searchInput.addEventListener('input', () => {
    state.q = searchInput.value;
    applyFilters();
  });

  searchClear.addEventListener('click', () => {
    state.q = '';
    searchInput.value = '';
    applyFilters();
    searchInput.focus();
  });

  resetBtn.addEventListener('click', () => {
    state.cat = 'all';
    state.kind = 'all';
    state.q = '';
    searchInput.value = '';
    setPressed('[data-cat-filter]', 'data-cat-filter', 'all');
    setPressed('[data-kind-filter]', 'data-kind-filter', 'all');
    applyFilters();
  });

  function setView(next) {
    state.view = next;
    viewCardsBtn.setAttribute('aria-pressed', next === 'cards' ? 'true' : 'false');
    viewTableBtn.setAttribute('aria-pressed', next === 'table' ? 'true' : 'false');
    if (next === 'table') ensureTables();
    applyFilters();
  }
  viewCardsBtn.addEventListener('click', () => setView('cards'));
  viewTableBtn.addEventListener('click', () => setView('table'));

  // Collapsible notation key
  function setKeyOpen(open) {
    notation.hidden = !open;
    keyBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  keyBtn.addEventListener('click', () => setKeyOpen(notation.hidden));

  // Back to top
  document.getElementById('back').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  // Strip plot tooltips & jump highlight
  function showTooltip(dot, clientX, clientY) {
    const e = byId.get(dot.dataset.id);
    if (!e) return;
    tooltip.innerHTML = '<div class="tt-top"><span class="tt-sig">' + esc(e.sig) + '</span><span class="tt-area">' + esc(e.area.piText) + '</span></div>'
      + '<div class="tt-name">#' + e.rank + ' · ' + esc(e.name) + '</div>'
      + '<span class="tt-cat ' + (e.inCatalog ? 'in' : 'out') + '">' + (e.inCatalog ? 'In catalog' : 'Not in catalog') + ' · ' + esc(e.orbifoldKind.kindLabel) + '</span>';
    tooltip.hidden = false;
    const rect = tooltip.getBoundingClientRect();
    let left = clientX - rect.width / 2;
    let top = clientY - rect.height - 14;
    left = Math.max(8, Math.min(window.innerWidth - rect.width - 8, left));
    if (top < 8) top = clientY + 18;
    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  }
  function hideTooltip() { tooltip.hidden = true; }

  for (const dot of dotEls) {
    dot.addEventListener('mouseenter', (ev) => showTooltip(dot, ev.clientX, ev.clientY));
    dot.addEventListener('mousemove', (ev) => showTooltip(dot, ev.clientX, ev.clientY));
    dot.addEventListener('mouseleave', hideTooltip);
    dot.addEventListener('focus', () => {
      const r = dot.getBoundingClientRect();
      showTooltip(dot, r.left + r.width / 2, r.top);
    });
    dot.addEventListener('blur', hideTooltip);
    dot.addEventListener('click', (ev) => {
      ev.preventDefault();
      hideTooltip();
      const id = dot.dataset.id;
      const e = byId.get(id);
      if (!e) return;
      if (state.cat !== 'all' || state.kind !== 'all' || state.q) {
        state.cat = 'all';
        state.kind = 'all';
        state.q = '';
        searchInput.value = '';
        setPressed('[data-cat-filter]', 'data-cat-filter', 'all');
        setPressed('[data-kind-filter]', 'data-kind-filter', 'all');
        applyFilters();
      }
      const target = state.view === 'table' ? tableRowEls.get(id) : cardEls.get(id);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.remove('is-flash');
      void target.offsetWidth;
      target.classList.add('is-flash');
      setTimeout(() => target.classList.remove('is-flash'), 1600);
    });
  }

  // Lightbox
  function openLightbox(id) {
    const e = byId.get(id);
    if (!e || typeof lightbox.showModal !== 'function') return;
    document.getElementById('lb-sig').textContent = e.sig;
    const catEl = document.getElementById('lb-cat');
    catEl.className = 'badge ' + (e.inCatalog ? 'badge-in' : 'badge-out');
    catEl.textContent = e.inCatalog ? 'In catalog' : 'Not in catalog';
    const img = document.getElementById('lb-img');
    img.src = e.tile;
    img.alt = e.imageName;
    document.getElementById('lb-title').textContent = e.name;
    document.getElementById('lb-cap').textContent = 'Image: ' + e.imageName;
    const areaTxt = e.area.isInfinite
      ? 'Area ∞ (core ' + e.area.corePiText + ')'
      : 'Area ' + e.area.piText + ' (' + fmtDec(e.area.decimal) + ')';
    document.getElementById('lb-stats').textContent = '#' + e.rank + ' · ' + areaTxt + ' · χ = ' + e.area.chiText + (e.area.costText ? ' · ' + e.area.costText : '') + ' · ' + (e.area.dimT === 0 ? 'Rigid' : 'dimT = ' + e.area.dimT);
    document.getElementById('lb-open').href = e.orbiflowUrl;
    const altEl = document.getElementById('lb-alt');
    if (e.altUrl) {
      altEl.href = e.altUrl;
      altEl.textContent = (e.altLabel || 'Alternate view') + ' ↗';
      altEl.hidden = false;
    } else {
      altEl.hidden = true;
    }
    lightbox.showModal();
  }

  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-zoom]');
    if (btn) {
      openLightbox(btn.dataset.zoom);
    }
  });
  document.getElementById('lb-close').addEventListener('click', () => lightbox.close());
  lightbox.addEventListener('click', (ev) => {
    if (ev.target === lightbox) lightbox.close();
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (!notation.hidden && !lightbox.open) setKeyOpen(false);
      hideTooltip();
    }
  });

  // Expose light read-only state hook for checks
  window.__hypAreaState = () => ({ ...state, total: DATA.meta.total });
})();
</script>
</body>
</html>
`;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const raw = loadRawEntries(opts);
  const data = buildDataset(raw);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const dataJson = JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(DATA_OUT, dataJson, 'utf8');

  const html = renderHtml(data);
  fs.writeFileSync(HTML_OUT, html, 'utf8');

  console.log(
    `Built ${path.relative(REPO_ROOT, HTML_OUT)} (${Math.round(Buffer.byteLength(html) / 1024)} KB) `
    + `and ${path.relative(REPO_ROOT, DATA_OUT)} (${Math.round(Buffer.byteLength(dataJson) / 1024)} KB)`,
  );
  console.log(
    `  ${data.meta.total} orbifolds: ${data.meta.finiteCount} finite (${data.meta.smallestFinite.piText}..${data.meta.largestFinite.piText}), `
    + `${data.meta.infiniteCount} infinite (core 0..${data.meta.largestCore.corePiText})`,
  );
  console.log(
    `  Catalog: ${data.meta.inCatalogCount} in (${data.meta.localCatalogCount} local, ${data.meta.sharedCatalogCount} shared), `
    + `${data.meta.notInCatalogCount} outside`,
  );
  console.log(`  Kinds: ${JSON.stringify(data.meta.kindCounts)}`);
}

main();
