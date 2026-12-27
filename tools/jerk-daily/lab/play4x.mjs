#!/usr/bin/env node
// lab/play4x.mjs — Play at ×4 in headless Chrome, read on the page's own meters (DESIGN-v3 §6c, §7, §8).
//
// His voice note of Fri 11 Dec 2026, 16:12 (in REQUESTS.md) asks for a nightly test that finds ghosting and jerk when
// Play runs at four times the speed. Each case opens one view of Orbiflow served on 127.0.0.1, sets Play's pace with
// orbiflow.path.set({rate}) (the direction kept), starts it with orbiflow.goOn(true), resets the meters and reads 150
// frames: the ghosts the top line counts (fidelity.mark().ghostText, read as tools/clocks-sweep.mjs reads it), the
// meter's own record beside it (moving frames, the shutter's share of them, the step of the worst ghost, its grade), the
// pops, the frames that went through the shutter (motion.blurInfo().blurActive) and the cost of a frame (perf.summary).
// Headless Chromium on the mini: no skip is counted here (a headless skip count is noise), but a ghost depends on the
// step per frame, not on skips, so its count means something.
//
//   node play4x.mjs --repo <orbiflow> --spec cases.json --rotation --night 2026-12-12 --out play4x.json
//        the night on the mini: the cells it is given (his named views first, then his most used), then the rotation
//   node play4x.mjs --device pixel-9 --hash '<urlHash>' [--rate 4] [--frames 150]
//        one address at one of his screens (the size from tools/lib/devices.mjs), headless Chromium, and said so
//   node play4x.mjs --size-of laptop                     prints "1705x1082 2": a profile's size, for another tool
//   node play4x.mjs --plan --night 2026-12-12 --prints a,b,c     the rotation's cases for a night, without a browser
// --repo defaults to the checkout this file sits in (tools/jerk-daily/lab -> its root). One line per case, then a
// count; --out writes the JSON (again after every case, so a run stopped by its limit keeps what it measured) and
// --json prints it as the last line. Exit 0, 1 when a case failed (more than 2 ghosts, a pop, Play that did not start,
// an error, telemetry), 2 for a wrong call or no browser.
//
// The pace: an address that was playing keeps its own rate (his 15:15 view keeps rate=5.28; one played at ×1 stays at
// ×1, a `play@1` cell); one that was not playing gets ×4. The address is loaded without play=1, so that Play starts here.
//
// The rotation (§6c): every print of orbiflow.state().prints within a week, in every chart of its kind. The prints come
// from the running page (loaded once); the charts from the page's own lists, imported here (src/chart.js CHARTS,
// src/sphere-chart.js SPHERE_CHARTS, src/euclid-chart.js EUCLID_WALLPAPER_CHARTS and EUCLID_FRIEZE_CHARTS); one surface
// of each kind a night from data/famous-orbifolds.json, turned by the night. ceil(prints / 7) prints a night: 2 of 14
// on Fri 11 Dec 2026, so 22 cases, and a longer list widens the slice by itself. A print the surface does not offer
// after a fresh load is "not offered"; one the page swaps for another is "replaced by the page"; a case that cannot be
// taken otherwise fails, with the reason (DESIGN_PRINCIPLES.md, principle 1). No list of prints or charts is held here.
//
// Telemetry stays off (§5): the copy is served on 127.0.0.1 (not a host that reports by itself), every case is a fresh
// browser context, the page's endpoint must read '' before anything is measured (else "telemetry was on: not
// measured"), its log is then paused, and the context answers the collector's ingest path inside the browser and counts
// the posts: one post drops the case. Imported as Playwright (PLAYWRIGHT_MJS=<this file>), this file puts the same
// answer into every context another tool opens (the lab runs tools/clocks-sweep.mjs and tools/perf/stepped-cost.mjs
// so), and adds a line to $JD_POSTS_FILE for each post.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SCHEMA = 'jerk-daily/play4x/v1';
export const FRAMES = 150;
export const PACE = 4;
export const GHOSTS_OK = 2;            // tools/clocks-sweep.mjs fails a Play case on more than 2 ghosts or any pop
export const INGEST_PATH = '/api/ingest';
export const NIGHTS = 7;
export const DEFAULT_PROFILE = 'laptop';
const PICTURE_LIMIT_MS = 15_000, SETTLE_MS = 900, PLAY_SETTLE_MS = 700, FRAME_LIMIT_MS = 30_000, CASE_BUDGET_MS = 25_000;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const THIS_FILE = fileURLToPath(import.meta.url);
const CODEX_PLAYWRIGHT = path.join(os.homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node', 'node_modules', 'playwright', 'index.mjs');
const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Optional spherical chart-predication helpers from the page's own modules (null when running standalone or before
// sphereSubtype/sphereChartsFor exist; fake/mock lists in unit tests are left unfiltered).
async function loadSphereFilter(repo) {
  try {
    const scPath = path.join(repo, 'src', 'sphere-chart.js');
    const mPath = path.join(repo, 'src', 'model.js');
    if (!fs.existsSync(scPath) || !fs.existsSync(mPath)) return null;
    const [sc, m] = await Promise.all([
      import(pathToFileURL(scPath).href),
      import(pathToFileURL(mPath).href),
    ]);
    if (typeof sc?.sphereSubtype !== 'function' || typeof sc?.sphereChartsFor !== 'function') return null;
    if (typeof m?.makeModel !== 'function' || typeof m?.parseSignature !== 'function') return null;
    const allSphere = new Set(Array.isArray(sc.SPHERE_CHARTS) ? sc.SPHERE_CHARTS : []);
    return (surface, charts) => {
      if (!surface?.ascii || !Array.isArray(charts) || !charts.some((c) => allSphere.has(c))) return charts;
      try {
        const sub = sc.sphereSubtype(m.makeModel(m.parseSignature(surface.ascii)));
        if (!sub) return charts;
        const allowed = new Set(sc.sphereChartsFor(sub));
        return charts.filter((c) => allowed.has(c));
      } catch {
        return charts;
      }
    };
  } catch {
    return null;
  }
}
const defaultSphereFilter = await loadSphereFilter(path.resolve(HERE, '..', '..', '..'));

// ------------------------------------------------------------------------------------------------ addresses
// The same rule as lib/lab/cells.mjs safeHash (this file runs alone on the mini, so it keeps its own copy; the
// tests hold the two alike): no skiplog=, device=, sync=, repro=, api= or coi=, no value holding another address.
const DENY = new Set(['skiplog', 'device', 'sync', 'repro', 'api', 'coi']);
const HASH_MAX = 2000;
export function safeHash(hash) {
  const h = String(hash ?? '').replace(/^#/, '').trim();
  if (!h) return '';
  const kept = h.split('&').filter((kv) => {
    if (!kv) return false;
    const k = kv.split('=')[0].toLowerCase();
    const v = kv.slice(k.length + 1);
    let dv = v;
    try { dv = decodeURIComponent(v); } catch { /* raw */ }
    return /^[a-z0-9_.-]+$/i.test(k) && !DENY.has(k) && !/:\/\/|^javascript:/i.test(dv);
  });
  // (whole parameters only, up to HASH_MAX characters)
  let out = '';
  for (const kv of kept) {
    const next = out ? `${out}&${kv}` : kv;
    if (next.length > HASH_MAX) break;
    out = next;
  }
  return out;
}

/** One parameter's value in an address hash, or null. */
export function hashParam(hash, key) {
  for (const kv of String(hash ?? '').replace(/^#/, '').split('&')) {
    const k = kv.split('=')[0];
    if (k === key) return kv.slice(k.length + 1);
  }
  return null;
}

/** The hash without the named parameters. */
export function withoutParams(hash, keys) {
  const drop = new Set(keys);
  return String(hash ?? '').replace(/^#/, '').split('&').filter((kv) => kv && !drop.has(kv.split('=')[0])).join('&');
}

/**
 * Play's pace for an address: {rate, playing, given}. An address that was playing (play=1) keeps its own rate (1 when
 * it names none); one that was not gets ×4. `override` (--rate, or the cell's own) wins when it is a number.
 */
export function paceOf(hash, override = null) {
  const playing = hashParam(hash, 'play') === '1';
  const r = Number(hashParam(hash, 'rate'));
  const own = Number.isFinite(r) && r !== 0 ? r : null;
  const o = Number(override);
  if (override != null && override !== '' && Number.isFinite(o) && o !== 0) return { rate: o, playing, given: 'override' };
  if (playing) return { rate: own ?? 1, playing, given: own != null ? 'address' : 'page' };
  return { rate: PACE, playing, given: 'four' };
}

/** The hash loaded for a case: safe, and without play=1 (Play is started here, at the pace above). */
export const loadHashOf = (hash) => withoutParams(safeHash(hash), ['play']);

/** "4x" in his words means |rate| >= 4 (the brief's cell key: play@4, else play@1). */
export const paceKey = (rate) => (Math.abs(Number(rate)) >= 4 ? 'play@4' : 'play@1');

// ------------------------------------------------------------------------------------------------ the rotation
/** A night's number: days since 1970-01-01 of its key (YYYY-MM-DD, the morning's date). */
export function nightIndex(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key ?? ''));
  if (!m) return null;
  return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000);
}

/**
 * The prints of a night: ceil(P / 7) of them, taken in the page's order from index·size on, round the end. Any
 * ceil(P / size) <= 7 nights in a row cover every print, and a longer list widens the slice by itself.
 */
export function slicePrints(prints, index, nights = NIGHTS) {
  const list = [...new Set((Array.isArray(prints) ? prints : []).map(String).filter(Boolean))];
  if (!list.length || !Number.isFinite(index)) return { size: 0, slices: 0, of: list.length, prints: [] };
  const size = Math.ceil(list.length / nights);
  const out = [];
  for (let j = 0; j < size; j++) out.push(list[(((index * size + j) % list.length) + list.length) % list.length]);
  return { size, slices: Math.ceil(list.length / size), of: list.length, prints: [...new Set(out)] };
}

// The charts of each kind of surface, from the page's own modules. Which export holds which kind is the one thing said
// here; a list that is missing fails its kind's cases (it is never filled in from memory).
export const CHART_LISTS = [
  { kind: 'H', file: 'src/chart.js', name: 'CHARTS' },
  { kind: 'S', file: 'src/sphere-chart.js', name: 'SPHERE_CHARTS' },
  { kind: 'wallpaper', file: 'src/euclid-chart.js', name: 'EUCLID_WALLPAPER_CHARTS' },
  { kind: 'frieze', file: 'src/euclid-chart.js', name: 'EUCLID_FRIEZE_CHARTS' },
];

/** {lists: {H: [...], S: [...], wallpaper: [...], frieze: [...]}, missing: [{kind, why}]} from the page's modules. */
export async function chartLists(repo, importImpl = (f) => import(pathToFileURL(path.join(repo, f)).href)) {
  const lists = {}, missing = [];
  for (const L of CHART_LISTS) {
    try {
      const m = await importImpl(L.file);
      const v = m?.[L.name];
      if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x)) lists[L.kind] = v.slice();
      else missing.push({ kind: L.kind, why: `${L.file} has no list ${L.name}: the ${L.kind} charts could not be read` });
    } catch (e) {
      missing.push({ kind: L.kind, why: `${L.file} would not load (${String(e?.message ?? e).split('\n')[0].slice(0, 120)})` });
    }
  }
  return { lists, missing };
}

/** A catalogue entry's kind of chart: H (compact, cusped, with funnels), S, wallpaper, frieze; null for the rest. */
export function entryKind(kind) {
  const k = String(kind ?? '');
  if (k === 'S') return 'S';
  if (k === 'E_wallpaper') return 'wallpaper';
  if (k === 'E_frieze') return 'frieze';
  if (/^H(_|$)/.test(k)) return 'H';
  return null;   // bad orbifolds, and rosettes (the catalogue names none: the page names them by a rule)
}

/** data/famous-orbifolds.json's entries by kind of chart, in the catalogue's order. */
export function catalogueByKind(data) {
  const out = {};
  for (const e of Array.isArray(data?.entries) ? data.entries : []) {
    const k = entryKind(e?.kind);
    if (!k || !e.ascii) continue;
    (out[k] ??= []).push({ ascii: String(e.ascii), sig: e.sig ?? e.ascii, id: e.id ?? null });
  }
  return out;
}

const sigToken = (ascii) => encodeURIComponent(String(ascii)).replace(/%2A/gi, '*');

/**
 * The night's rotation: {key, index, slice, of, slices, prints, surfaces: {<kind>: ascii}, cases}. Each case is
 * {id, source: 'rotation', kind, want: {print, chart, sig}, hash, profile}; a kind without a surface or without its
 * chart list gives one failed case, with the reason.
 */
export function planRotation({ prints, lists = {}, missing = [], catalogue = {}, night, profile = DEFAULT_PROFILE, sphereFilter = defaultSphereFilter }) {
  const index = nightIndex(night);
  const sl = slicePrints(prints, index);
  const surfaces = {};
  for (const [kind, entries] of Object.entries(catalogue)) if (entries.length && index != null) surfaces[kind] = entries[((index % entries.length) + entries.length) % entries.length];
  const cases = [];
  for (const print of sl.prints) {
    for (const [kind, charts] of Object.entries(lists)) {
      const s = surfaces[kind];
      const activeCharts = kind === 'S' && sphereFilter ? sphereFilter(s, charts) : charts;
      for (const chart of activeCharts) {
        const id = `${print} · ${chart} · ${s ? s.ascii : `(no ${kind} surface)`}`;
        if (!s) { cases.push({ id, source: 'rotation', kind, want: { print, chart, sig: null }, hash: null, profile, status: 'failed', why: `the catalogue has no ${kind} surface` }); continue; }
        cases.push({ id, source: 'rotation', kind, want: { print, chart, sig: s.ascii }, hash: `k=${sigToken(s.ascii)}&print=${encodeURIComponent(print)}&chart=${encodeURIComponent(chart)}`, profile });
      }
    }
    for (const m of missing) cases.push({ id: `${print} · (${m.kind} charts)`, source: 'rotation', kind: m.kind, want: { print, chart: null, sig: null }, hash: null, profile, status: 'failed', why: m.why });
  }
  if (!sl.prints.length) cases.push({ id: 'rotation', source: 'rotation', kind: null, want: null, hash: null, profile, status: 'failed', why: index == null ? `no night to turn the rotation by (${night ?? 'none given'})` : 'the page gave no list of prints (orbiflow.state().prints)' });
  return { key: night ?? null, index, slice: sl.size, of: sl.of, slices: sl.slices, prints: sl.prints, surfaces: Object.fromEntries(Object.entries(surfaces).map(([k, v]) => [k, v.ascii])), cases };
}

/**
 * A rotation case's status from what the page shows after a fresh load: 'not offered' (the print's menu entry is
 * hidden on this surface), 'replaced by the page' (it shows another print), 'failed' (another chart: the chart came
 * from the page's own list for this kind), else 'measure'.
 */
export function statusOf(want, shows) {
  if (!want) return { status: 'measure', why: null };
  if (shows?.offered === false) return { status: 'not offered', why: `the ${want.print} print is not in this surface's menu` };
  if (want.print && shows?.print !== want.print) return { status: 'replaced by the page', why: `the page shows the ${shows?.print ?? '?'} print instead` };
  if (want.chart && shows?.chart !== want.chart) return { status: 'failed', why: `the page shows the ${shows?.chart ?? '?'} chart, not ${want.chart}` };
  return { status: 'measure', why: null };
}

// ------------------------------------------------------------------------------------------------ one case's numbers
const fin = (v) => (Number.isFinite(v) ? v : null);
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

/** The page's reads over the frames of one case -> its numbers (the fields of a measured case). */
export function summarize(raw, { frames: want = FRAMES } = {}) {
  const seen = Array.isArray(raw?.seen) ? raw.seen : [];
  const g = raw?.f?.ghost && typeof raw.f.ghost === 'object' ? raw.f.ghost : {};
  const text = String(raw?.mark?.ghostText ?? '');
  const p = raw?.perf ?? {};
  const st = (x) => (x && Number(x.n) > 0 ? x : null);
  const script = st(p.scriptTotalMs), gpu = st(p.gpuTotalMs);
  const ms = Number(raw?.ms);
  const out = {
    frames: seen.length,
    seconds: Number.isFinite(ms) ? r2(ms / 1000) : null,
    fps: Number.isFinite(ms) && ms > 0 ? r2(seen.length / (ms / 1000)) : null,
    ghostFrames: text ? (parseInt(text, 10) || 0) : 0,
    ghostText: text,
    meterGhostFrames: fin(g.ghostFrames),
    movingFrames: fin(g.movingFrames),
    shutterCoveredPct: fin(g.shutterCoveredPct),
    ghostStepPx: r2(g.stepPx),
    ghostMax: r2(g.maxScore),
    ghostGrade: g.grade ?? null,
    copies: r2(g.copies),
    blurredFrames: seen.filter((x) => x?.blur).length,
    pops: fin(raw?.f?.pops) ?? 0,
    scriptP50Ms: r2(script?.p50), scriptP95Ms: r2(script?.p95),
    gpuP50Ms: r2(gpu?.p50), gpuP95Ms: r2(gpu?.p95),
    perfFrames: fin(p.frames),
    playKind: raw?.playKind ?? null,
  };
  out.msP50 = out.scriptP50Ms == null ? null : r2(out.scriptP50Ms + (out.gpuP50Ms ?? 0));
  out.msP95 = out.scriptP95Ms == null ? null : r2(out.scriptP95Ms + (out.gpuP95Ms ?? 0));
  out.wantFrames = want;
  return out;
}

/** ok or FAIL, and why, for a case. Not offered and replaced are neither. */
export function verdictOf(c) {
  if (c.status === 'not offered' || c.status === 'replaced by the page' || c.status === 'not reached') return { verdict: null, flags: [] };
  if (c.status !== 'measured') return { verdict: 'FAIL', flags: [c.why || c.status] };
  const flags = [];
  if (c.ghostFrames > GHOSTS_OK) flags.push(`${c.ghostFrames} ghosts counted`);
  if (c.pops > 0) flags.push(`${c.pops} pop${c.pops === 1 ? '' : 's'} on the page's meter`);
  if (c.playKind && c.playKind !== 'go') flags.push(`Play stopped (${c.playKind})`);
  if ((c.wantFrames ?? FRAMES) > 0 && c.frames < 0.9 * (c.wantFrames ?? FRAMES)) flags.push(`only ${c.frames} of ${c.wantFrames ?? FRAMES} frames came in ${c.seconds ?? '?'} s`);
  if (c.errors?.length) flags.push(`errors: ${c.errors.slice(0, 2).join(' | ')}`);
  return { verdict: flags.length ? 'FAIL' : 'ok', flags };
}

const viewOf = (c) => [c.shows?.sig ?? c.want?.sig, c.shows?.print ?? c.want?.print, c.shows?.chart ?? c.want?.chart].filter(Boolean).join(' · ');

/** One line for a case, as tools/clocks-sweep.mjs writes them. */
export function lineOf(c) {
  const head = `${c.id}${c.profile ? ` (${c.profile})` : ''}${Number.isFinite(c.rate) ? ` ×${c.rate}` : ''}`;
  if (c.status === 'not offered' || c.status === 'replaced by the page' || c.status === 'not reached') return `--   ${head}: ${c.status}${c.why ? ` (${c.why})` : ''}`;
  if (c.status !== 'measured') return `FAIL ${head}: ${c.why || c.status}`;
  const view = viewOf(c);
  const ms = c.msP50 != null ? `, ${c.msP50} ms a frame (95th ${c.msP95})` : '';
  const body = `${view ? `${view}: ` : ''}${c.frames} frames, ${c.ghostFrames} ghosts (${c.movingFrames ?? '?'} moving; the meter's shutter cover ${c.shutterCoveredPct ?? '?'} %, the blur seen on in ${c.blurredFrames} frames; the worst ghost's step ${c.ghostStepPx ?? '?'} px), ${c.pops} pops${ms}`;
  return `${c.verdict === 'FAIL' ? 'FAIL' : 'ok  '} ${head}: ${body}${c.flags?.length && c.verdict === 'FAIL' ? ` — ${c.flags.join('; ')}` : ''}`;
}

/** The counts over the cases. */
export function countsOf(cases) {
  const n = (f) => cases.filter(f).length;
  return {
    cases: cases.length,
    measured: n((c) => c.status === 'measured'),
    notOffered: n((c) => c.status === 'not offered'),
    replaced: n((c) => c.status === 'replaced by the page'),
    notReached: n((c) => c.status === 'not reached'),
    failed: n((c) => c.verdict === 'FAIL'),
    withGhosts: n((c) => c.status === 'measured' && c.ghostFrames > 0),
    withPops: n((c) => c.status === 'measured' && c.pops > 0),
    posts: cases.reduce((s, c) => s + (c.telemetry?.posts ?? 0), 0),
  };
}

// ------------------------------------------------------------------------------------------------ the browser
/** The collector's ingest path answered inside the browser, with no body kept; onPost() is called for each post. */
export function guardContext(ctx, onPost) {
  return ctx.route((url) => String(url?.pathname ?? '').endsWith(INGEST_PATH), async (route) => {
    try { onPost?.(); } catch { /* counting only */ }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"inserted":0,"ids":[]}' });
  });
}

/** A launched browser whose every new context (and page of its own context) answers the ingest path here. */
export function guardBrowser(browser, onPost) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (opts) => { const ctx = await newContext(opts); await guardContext(ctx, onPost); return ctx; };
  if (typeof browser.newPage === 'function') {
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async (opts) => { const page = await newPage(opts); await guardContext(page, onPost); return page; };
  }
  return browser;
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const isThisFile = (p) => !!p && real(p) === real(THIS_FILE);

/** Playwright's module: $JD_PLAYWRIGHT, $PLAYWRIGHT_MJS (unless it is this file), the repo's, the codex runtime's. */
export function playwrightPath(repo = null, env = process.env, exists = fs.existsSync) {
  const cands = [env.JD_PLAYWRIGHT, env.PLAYWRIGHT_MJS, repo ? path.join(repo, 'node_modules', 'playwright', 'index.mjs') : null, CODEX_PLAYWRIGHT]
    .filter((c) => c && !isThisFile(c));
  for (const c of cands) if (exists(c)) return c;
  return 'playwright';
}
async function realPlaywright(repo = null) {
  const p = playwrightPath(repo);
  const m = await import(p === 'playwright' ? p : pathToFileURL(p).href);
  if (m?.chromium === chromium) throw new Error('play4x.mjs would load itself as Playwright: set JD_PLAYWRIGHT to the real one');
  return m;
}
export function chromePath(env = process.env, exists = fs.existsSync) {
  for (const c of [env.CHROME_BIN, env.CHROME, MAC_CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium']) if (c && exists(c)) return c;
  return undefined;
}

// Imported as Playwright by another tool (PLAYWRIGHT_MJS=<this file>): its browsers are guarded, and each post is a
// line in $JD_POSTS_FILE.
export const chromium = {
  name: () => 'chromium',
  async launch(opts = {}) {
    const pw = await realPlaywright();
    const file = process.env.JD_POSTS_FILE || '';
    return guardBrowser(await pw.chromium.launch(opts), () => { if (file) fs.appendFileSync(file, 'post\n'); });
  },
};

// ------------------------------------------------------------------------------------------------ the page's build
const BUILD_RE = /__(?:[A-Z0-9]+_)*BUILD__\s*=\s*"([^"]{1,64})"/;      // lib/live.mjs's
const BUILD_TS_RE = /__(?:[A-Z0-9]+_)*BUILD_TS__\s*=\s*"([^"]{1,64})"/;
export function stampOf(html) {
  const s = String(html ?? '');
  const b = BUILD_RE.exec(s), t = BUILD_TS_RE.exec(s);
  const build = b ? b[1].trim() : null, ts = t ? t[1].trim() : null;
  return { build: build || null, buildTs: ts && Number.isFinite(Date.parse(ts)) ? new Date(Date.parse(ts)).toISOString() : (ts || null) };
}

/** Serves the page and its service worker on 127.0.0.1 only. */
export function serve(pageFile) {
  const html = fs.readFileSync(pageFile);
  const swFile = path.join(path.dirname(pageFile), 'orbiflow-coi-sw.js');
  const sw = fs.existsSync(swFile) ? fs.readFileSync(swFile) : null;
  const stats = { notFound: 0 };
  const server = http.createServer((q, r) => {
    const p = new URL(q.url, 'http://127.0.0.1').pathname;
    if (p === '/' || p === '/index.html') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); r.end(html); return; }
    if (p === '/orbiflow-coi-sw.js' && sw) { r.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); r.end(sw); return; }
    if (p === '/favicon.ico') { r.writeHead(204); r.end(); return; }
    stats.notFound++;
    r.writeHead(404); r.end('not found');
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, stats, base: `http://127.0.0.1:${server.address().port}/index.html` }));
  });
}

const firstLine = (e) => String(e?.message ?? e).split('\n')[0].slice(0, 200);

async function ready(page) {
  await page.waitForFunction(() => {
    const o = window.orbiflow;
    return !!(o && o.state && o.path && o.goOn && o.fidelity && o.skipLog && o.perf && o.motion);
  }, null, { timeout: 30_000 });
  await page.waitForFunction(() => !window.orbiflow.state().settling, null, { timeout: 8000 }).catch(() => null);
  // (the picture itself: since Wed 23 Dec 2026 a print's programs are made beside the page, and what stood before stands until they are there)
  await page.waitForFunction(() => { const o = window.orbiflow; return !o.fluid?.().awaited && !o.shaders?.().active; }, null, { timeout: PICTURE_LIMIT_MS })
    .catch(() => { throw new Error(`no picture to play: its programs were still being made after ${PICTURE_LIMIT_MS / 1000} s`); });
  await page.waitForTimeout(SETTLE_MS);
}

/** One case in a context of its own. Returns the case with its status and numbers. */
export async function runCase(browser, base, c, { devices, frames = FRAMES } = {}) {
  const out = { ...c, rate: c.rate ?? null, errors: [], telemetry: { endpoint: null, paused: false, posts: 0 } };
  if (c.status) return { ...out, ...verdictOf(out) };     // planned as failed (no surface, no list)
  const dev = devices.get(out.profile) ?? devices.get(DEFAULT_PROFILE);
  out.size = dev ? `${dev.viewport.width}x${dev.viewport.height}@${dev.dpr}` : null;
  out.engine = engineNote(dev);   // (each case says it is headless Chromium at a screen's size; on an iPad, nothing of WebKit)
  const external = new Set();
  // (his screens come from tools/lib/devices.mjs only: a case with no screen there is not measured at a made-up size)
  if (!dev) return finishCase(out, external, 'failed', `no screen ${out.profile} or ${DEFAULT_PROFILE} in tools/lib/devices.mjs: not measured`);
  const ctx = await browser.newContext(devices.contextOf(dev));
  try {
    await guardContext(ctx, () => { out.telemetry.posts++; });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { if (out.errors.length < 6) out.errors.push(firstLine(e)); });
    page.on('request', (rq) => { try { const u = new URL(rq.url()); if (/^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1') external.add(u.hostname); } catch { /* not a URL */ } });
    await page.goto(`${base}#${loadHashOf(out.hash)}`, { waitUntil: 'load', timeout: 60_000 });
    await ready(page);
    const tele = await page.evaluate(() => {
      const sl = window.orbiflow.skipLog;
      const endpoint = sl && typeof sl.getEndpoint === 'function' ? sl.getEndpoint() : null;
      let paused = false;
      if (endpoint === '' && typeof sl.setPaused === 'function') { sl.setPaused(true); paused = typeof sl.isPaused === 'function' ? !!sl.isPaused() : true; }
      return { endpoint, paused };
    });
    out.telemetry.endpoint = tele.endpoint;
    out.telemetry.paused = tele.paused;
    if (tele.endpoint !== '') return finishCase(out, external, 'dropped', tele.endpoint == null ? 'the page\'s telemetry could not be read: not measured' : 'telemetry was on: not measured');
    if (!tele.paused) return finishCase(out, external, 'dropped', 'the page\'s telemetry could not be paused: not measured');
    out.shows = await page.evaluate((want) => {
      const s = window.orbiflow.state();
      const row = want ? document.querySelector(`#print-menu .print-opt[data-print="${CSS.escape(want)}"]`) : null;
      return { sig: s.sig ?? null, print: s.print ?? null, chart: s.chart ?? null, zoom: Number.isFinite(s.zoom) ? Math.round(s.zoom * 1000) / 1000 : null, offered: want ? (!!row && !row.hidden) : null };
    }, out.want?.print ?? null);
    const st = statusOf(out.want, out.shows);
    if (st.status !== 'measure') return finishCase(out, external, st.status, st.why);
    const start = await page.evaluate((rate) => {
      const o = window.orbiflow, was = o.path.get() || {};
      o.path.set({ rate, dir: was.dir ?? null });
      const went = !!o.goOn(true);
      const pl = typeof o.play === 'function' ? o.play() : null;
      return { went, kind: pl ? pl.kind : null, rate: (o.path.get() || {}).rate ?? null };
    }, out.rate);
    out.pathRate = start.rate;
    if (!start.went || start.kind !== 'go') return finishCase(out, external, 'failed', 'Play did not start');
    await page.waitForTimeout(PLAY_SETTLE_MS);
    const raw = await page.evaluate(({ n, limitMs }) => new Promise((resolve) => {
      const o = window.orbiflow;
      o.fidelity.reset();
      o.perf.reset();
      const t0 = performance.now(), seen = [];
      let done = false;
      const read = () => {
        const b = (o.motion.blurInfo && o.motion.blurInfo()) || {};
        const face = (o.fidelity.mark() || {}).ghostText || '';
        return { blur: !!b.blurActive, ghosts: parseInt(face, 10) || 0 };
      };
      const finish = () => {
        if (done) return;
        done = true;
        const f = o.fidelity.get() || {}, g = f.ghost || {}, m = o.fidelity.mark() || {}, ps = o.perf.summary(n) || {}, pl = typeof o.play === 'function' ? o.play() : null;
        const pick = (x) => (x ? { n: x.n, p50: x.p50, p95: x.p95, max: x.max } : null);
        resolve({
          seen, ms: performance.now() - t0, playKind: pl ? pl.kind : null,
          f: { pops: f.pops, ghost: { ghostFrames: g.ghostFrames, movingFrames: g.movingFrames, shutterCoveredPct: g.shutterCoveredPct, stepPx: g.stepPx, maxScore: g.maxScore, grade: g.grade, copies: g.copies } },
          mark: { ghostText: m.ghostText || '', ghostFrames: m.ghostFrames },
          perf: { frames: ps.frames, scriptTotalMs: pick(ps.scriptTotalMs), gpuTotalMs: pick(ps.gpuTotalMs) },
        });
      };
      const tick = () => { if (done) return; seen.push(read()); if (seen.length >= n) finish(); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      setTimeout(finish, limitMs);
    }), { n: frames, limitMs: FRAME_LIMIT_MS });
    await page.evaluate(() => window.orbiflow.goOn(false)).catch(() => null);
    Object.assign(out, summarize(raw, { frames }));
    if (out.telemetry.posts > 0) return finishCase(out, external, 'dropped', `the page tried to send telemetry (${out.telemetry.posts} post${out.telemetry.posts === 1 ? '' : 's'}, answered here)`);
    return finishCase(out, external, 'measured', null);
  } catch (e) {
    return finishCase(out, external, 'failed', firstLine(e));
  } finally {
    await ctx.close().catch(() => null);
  }
}

function finishCase(out, external, status, why) {
  out.status = status;
  out.why = why;
  if (out.telemetry.posts > 0 && status !== 'dropped') { out.status = 'dropped'; out.why = `the page tried to send telemetry (${out.telemetry.posts} posts, answered here)`; }
  out.external = [...external].slice(0, 5);
  out.load1 = r2(os.loadavg()[0]);
  return { ...out, ...verdictOf(out) };
}

/** The page's list of prints from one fresh load (the rotation's first step). */
async function readPrints(browser, base, devices, profile) {
  const dev = devices.get(profile) ?? devices.get(DEFAULT_PROFILE);
  const ctx = await browser.newContext(dev ? devices.contextOf(dev) : {});
  try {
    await guardContext(ctx, () => {});
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load', timeout: 60_000 });
    await ready(page);
    return await page.evaluate(() => { const p = window.orbiflow.state().prints; return Array.isArray(p) ? p.map(String) : null; });
  } finally {
    await ctx.close().catch(() => null);
  }
}

// ------------------------------------------------------------------------------------------------ his screens
/** tools/lib/devices.mjs of the repo: get(id) -> one device or null (an id only: never all, pages or frame). */
export async function loadDevices(repo, importImpl = (f) => import(pathToFileURL(path.join(repo, f)).href)) {
  const m = await importImpl('tools/lib/devices.mjs');
  if (typeof m?.pick !== 'function' || typeof m?.contextOf !== 'function') throw new Error('tools/lib/devices.mjs has no pick or contextOf');
  const ids = new Set((m.DEVICES ?? []).map((d) => d.id));
  return {
    ids,
    get: (id) => { if (!id || !ids.has(id)) return null; try { const p = m.pick(id); return p.length === 1 ? p[0] : null; } catch { return null; } },
    contextOf: (d) => m.contextOf(d),
  };
}

/** What a replay at a device's size says of itself: always headless Chromium, and on an iPad nothing of WebKit. */
export function engineNote(dev) {
  if (!dev) return null;
  const size = `${dev.viewport.width}×${dev.viewport.height} at ${dev.dpr}×`;
  const base = `headless Chromium at the size of ${dev.name} (${size}${dev.touch ? ', touch' : ''}), not the device`;
  return dev.engine === 'webkit' ? `${base}: it tells nothing of WebKit's drawing or timing` : base;
}

// ------------------------------------------------------------------------------------------------ the CLI
export function parseArgs(argv) {
  const o = { repo: null, spec: null, rotation: false, night: null, out: null, frames: FRAMES, device: null, hash: null, rate: null, sizeOf: null, plan: false, prints: null, profile: DEFAULT_PROFILE, chrome: null, page: null, deadlineS: null, maxCases: null, only: null, json: false, help: false, bad: null };
  const val = (i) => argv[i + 1];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const take = () => { const v = val(i); i++; if (v === undefined) o.bad = `${a} needs a value`; return v; };
    if (a === '--repo') o.repo = take();
    else if (a === '--spec') o.spec = take();
    else if (a === '--rotation') o.rotation = true;
    else if (a === '--night') o.night = take();
    else if (a === '--out') o.out = take();
    else if (a === '--frames') o.frames = Math.max(10, Math.min(3600, Math.floor(Number(take())) || FRAMES));
    else if (a === '--device') o.device = take();
    else if (a === '--hash') o.hash = take();
    else if (a === '--rate') o.rate = take();
    else if (a === '--size-of') o.sizeOf = take();
    else if (a === '--plan') o.plan = true;
    else if (a === '--prints') o.prints = String(take() ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--profile') o.profile = take();
    else if (a === '--chrome') o.chrome = take();
    else if (a === '--page') o.page = take();
    else if (a === '--deadline-s') o.deadlineS = Number(take());
    else if (a === '--max-cases') o.maxCases = Math.max(0, Math.floor(Number(take())));
    else if (a === '--only') o.only = take();
    else if (a === '--json') o.json = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else o.bad = `unknown argument ${a}`;
  }
  if (!o.bad && o.device && !o.hash) o.bad = '--device needs --hash';
  if (!o.bad && o.hash && !o.device) o.bad = '--hash needs --device (one of his screens: tools/lib/devices.mjs)';
  return o;
}

const defaultRepo = () => path.resolve(HERE, '..', '..', '..');

/**
 * The cases of a --spec file (lib/lab/mini.mjs playCasesOf): {cases: [{id, source, cell, view, hash, rate, profile,
 * from, rank, notes, why}]}. The address goes through safeHash; a case whose address holds nothing a lab may open is
 * left out. The cell's `why` (why it was picked) is kept as `picked`: a case's own `why` says what became of it.
 */
export function specCases(spec, { profile = DEFAULT_PROFILE } = {}) {
  const list = Array.isArray(spec) ? spec : Array.isArray(spec?.cases) ? spec.cases : [];
  const out = [];
  for (const [i, s] of list.entries()) {
    const hash = safeHash(s?.hash ?? '');
    if (!hash) continue;
    const pace = paceOf(hash, s?.rate ?? null);
    out.push({
      id: String(s?.id ?? `cell ${i + 1}`), source: String(s?.source ?? 'cell'), picked: s?.why ?? null, cell: s?.cell ?? null, view: s?.view ?? null,
      notes: Array.isArray(s?.notes) ? s.notes.slice(0, 8) : [], from: s?.from ?? null, rank: Number.isFinite(s?.rank) ? s.rank : null,
      profile: s?.profile || profile, hash, rate: pace.rate, pace: paceKey(pace.rate), want: null,
    });
  }
  return out;
}

async function main(argv) {
  const o = parseArgs(argv);
  if (o.help) { console.log(fs.readFileSync(THIS_FILE, 'utf8').split('\n').slice(1, 26).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); return 0; }
  if (o.bad) { console.error(`play4x: ${o.bad} (node play4x.mjs --help)`); return 2; }
  const repo = path.resolve(o.repo || defaultRepo());
  let devices;
  try { devices = await loadDevices(repo); } catch (e) { console.error(`play4x: ${repo} is not an orbiflow checkout (${firstLine(e)})`); return 2; }

  if (o.sizeOf) {
    const d = devices.get(o.sizeOf);
    if (!d) { console.error(`play4x: no such screen ${o.sizeOf} (${[...devices.ids].join(', ')})`); return 2; }
    console.log(`${d.viewport.width}x${d.viewport.height} ${d.dpr}`);
    return 0;
  }
  const catalogue = () => catalogueByKind(JSON.parse(fs.readFileSync(path.join(repo, 'data', 'famous-orbifolds.json'), 'utf8')));
  const sphereFilter = o.repo ? await loadSphereFilter(repo) : defaultSphereFilter;
  if (o.plan) {
    const { lists, missing } = await chartLists(repo);
    console.log(JSON.stringify(planRotation({ prints: o.prints ?? [], lists, missing, catalogue: catalogue(), night: o.night, profile: o.profile, sphereFilter })));
    return 0;
  }

  // the cases
  let cases = [], night = null;
  let profileNote = null;
  if (o.device) {
    const dev = devices.get(o.device);
    if (!dev) { console.error(`play4x: no such screen ${o.device} (${[...devices.ids].join(', ')})`); return 2; }
    profileNote = engineNote(dev);
    cases = specCases([{ id: `replay at ${o.device}`, source: 'replay', hash: o.hash, rate: o.rate, profile: o.device }]);
    if (!cases.length) { console.error('play4x: the address holds nothing a lab may open (after safeHash)'); return 2; }
  } else {
    if (o.spec) {
      try { cases = specCases(JSON.parse(fs.readFileSync(o.spec, 'utf8')), { profile: o.profile }); } catch (e) { console.error(`play4x: the spec would not read (${firstLine(e)})`); return 2; }
      for (const c of cases) if (!devices.get(c.profile)) { c.profileAsked = c.profile; c.profile = o.profile; }
    }
    if (!o.rotation && !cases.length) { console.error('play4x: nothing to run (--spec with cases, --rotation, or --device with --hash)'); return 2; }
  }
  if (!devices.get(o.profile)) { console.error(`play4x: no such screen ${o.profile}`); return 2; }

  const pageFile = path.resolve(o.page || path.join(repo, 'docs', 'index.html'));
  if (!fs.existsSync(pageFile)) { console.error(`play4x: no page at ${path.relative(repo, pageFile) || pageFile}`); return 2; }
  const stamp = stampOf(fs.readFileSync(pageFile, 'utf8'));
  const t0 = Date.now();
  const deadline = Number.isFinite(o.deadlineS) && o.deadlineS > 0 ? t0 + o.deadlineS * 1000 : Infinity;
  const result = { schema: SCHEMA, startedAt: new Date(t0).toISOString(), endedAt: null, seconds: null, build: stamp.build, buildTs: stamp.buildTs,
    chrome: null, headless: true, frames: o.frames, profile: o.profile, engineNote: profileNote, night: null, cases: [], counts: null, errors: [] };
  const write = () => {
    if (!o.out) return;
    result.counts = countsOf(result.cases);
    result.endedAt = new Date().toISOString();
    result.seconds = Math.round((Date.now() - t0) / 100) / 10;
    fs.mkdirSync(path.dirname(path.resolve(o.out)), { recursive: true });
    fs.writeFileSync(`${o.out}.tmp`, `${JSON.stringify(result)}\n`);
    fs.renameSync(`${o.out}.tmp`, o.out);
  };

  let srv, browser;
  try {
    srv = await serve(pageFile);
    const pw = await realPlaywright(repo);
    browser = await pw.chromium.launch({ executablePath: o.chrome || chromePath(), headless: true,
      args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
    result.chrome = browser.version();
  } catch (e) {
    result.errors.push(`the browser could not be started: ${firstLine(e)}`);
    console.log(`FAIL the browser could not be started: ${firstLine(e)}`);
    write();
    srv?.server.close();
    return 2;
  }
  console.log(`play4x: ${profileNote ?? `headless Chromium ${result.chrome} at his screens' sizes (tools/lib/devices.mjs)`}; build ${stamp.build ?? '?'}; ${o.frames} frames a case`);
  try {
    if (o.rotation) {
      let prints = o.prints;
      if (!prints) { try { prints = await readPrints(browser, srv.base, devices, o.profile); } catch (e) { result.errors.push(`the page's prints could not be read: ${firstLine(e)}`); prints = []; } }
      const { lists, missing } = await chartLists(repo);
      let cat = {};
      try { cat = catalogue(); } catch (e) { missing.push({ kind: 'all', why: `data/famous-orbifolds.json would not read (${firstLine(e)})` }); }
      const plan = planRotation({ prints, lists, missing, catalogue: cat, night: o.night, profile: o.profile, sphereFilter });
      night = { key: plan.key, index: plan.index, slice: plan.slice, of: plan.of, slices: plan.slices, prints: plan.prints, surfaces: plan.surfaces };
      result.night = night;
      cases = cases.concat(plan.cases.map((c) => ({ ...c, rate: PACE, pace: paceKey(PACE) })));
    }
    if (o.only) cases = cases.filter((c) => c.id.includes(o.only) || String(c.hash ?? '').includes(o.only));
    if (Number.isFinite(o.maxCases) && o.maxCases > 0) cases = cases.slice(0, o.maxCases);
    for (const c of cases) {
      let done;
      if (Date.now() + CASE_BUDGET_MS > deadline) done = { ...c, status: 'not reached', why: 'no time was left in the lab\'s limit', verdict: null, flags: [] };
      else done = await runCase(browser, srv.base, c, { devices, frames: o.frames });
      delete done.wantFrames;
      result.cases.push(done);
      console.log(lineOf(done));
      write();
    }
  } finally {
    await browser.close().catch(() => null);
    srv.server.close();
  }
  result.notFound = srv.stats.notFound;
  write();
  const k = countsOf(result.cases);
  result.counts = k;
  console.log(`play4x: ${k.cases} case${k.cases === 1 ? '' : 's'}, ${k.measured} measured, ${k.withGhosts} with ghosts, ${k.withPops} with pops, ${k.failed} failed; ${k.notOffered} not offered, ${k.replaced} replaced by the page${k.notReached ? `, ${k.notReached} not reached` : ''} (${Math.round((Date.now() - t0) / 1000)} s)`);
  if (o.json) console.log(JSON.stringify(result));
  return k.failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(e?.stack ?? e); process.exit(2); });
}
