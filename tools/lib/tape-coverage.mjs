// tape-coverage.mjs — what of the engines no cell of the GL tape ran (tools/plan-tape.mjs --coverage).
//
// Every cell is played with V8's precise coverage on (tools/lib/tape-worker.mjs), and a stretch of a file counts as
// run when any cell ran it. A line of code is "never run" when none of its signs ran, and "an arm not taken" when some
// ran and some did not (a ternary's other side, the right of an && that never got there, an else). Of those lines,
// the ones the by-case census counts (its three expressions: print, device, chart) and the tests the census does not
// see (BESIDE below) are listed: they are the decisions the tape does not prove, and a lane that moves one must prove
// it another way.
//
// Two cautions a lane must hear (the tape's review, F5 and F9). "Run" says a cell reached the line, never that both
// outcomes of its comparisons were played: `wPx * hPx > 1.2e6` counts as run when it was evaluated once, true or false
// (spoilings measure that, not coverage). And a line is the unit: a block's closing brace shares its line with what
// follows, so "an arm not taken" on `} else if (…) {` can be the block above it that never ran.
//
// What it reads: the files under <root>/src that a cell loaded; a file of src/ no cell loaded is listed with its count
// of census places. Comment lines (those that begin with // or *) are not counted as code.

import fs from 'node:fs';
import path from 'node:path';

/** The census's three expressions (tools/lib/by-case.mjs, where it stands beside this file; the same text otherwise). */
let RULES = {
  print: /(?:print(?:Kind)?|\.kind|kind)\s*[!=]==?\s*'(jets|fluid|fields|waves|clocks|scrolls|chain|pebbles|commas|weave|kagome|drops|pinwheels|rings|ripples)'/g,
  device: /(isPhone|isTablet|tablet_high|mobile_low|mobile_mid|desktop_high|gpuClass|isIOS|isSafari|isWebKit|isAndroid|SYNC_ANDROID|PowerVR)/g,
  chart: /chart\w*\s*[!=]==?\s*'(disc|uhp|klein|globe|stereo|peirce|projdisc|lambert|plane|proj|riemann|ring)'/g,
};
try {
  const lib = await import('./by-case.mjs');
  if (lib && lib.RULES) RULES = lib.RULES;
} catch { /* not on this branch: the copy above */ }
export { RULES };

/**
 * What the census does not see: a level held against a number; a level's floor or ceiling, or a level held against
 * one (the governor's maxTier, extremeMaxTier, nonFluidMaxTier, floorTier: `tier < effMaxTier`); a test of the
 * device by a name the census's list lacks (touch, the integrated card of a desk, the high-resolution tablet); a knob
 * or a flag read. (The ceiling and the form were added after the tape's review found sample()'s rules unnamed: F1.)
 */
export const BESIDE = Object.freeze({
  level: /\b(?:tier\w*|\w*Tier\w*|level\w*|lowTier)\s*(?:[<>]=?|[!=]==?)\s*-?\d|\b\d\s*(?:[<>]=?|[!=]==?)\s*(?:tier\w*|\w*Tier\b|level\w*)/g,
  ceiling: /\b(?:max|floor|extremeMax|nonFluidMax|effMax|baseMax|start)Tier\b|\btier\s*[<>]=?\s*[A-Za-z_$]/g,
  form: /\b(?:desktop_igpu|isDesktopIgpu|touchNow|effectiveIsTouch|touchActive|isTouch|isMobile|highResTablet|isHighResTouch)\b/g,
  knob: /\b(?:knob|readKnob|getKnob|getKnobForGl)\(\s*['"]/g,
  flag: /\bflag\(\s*['"]/g,
});

const KINDS = ['print', 'device', 'chart'];
const isCensusFile = (rel) => /^src\/[^/.][^/]*\.js$/.test(rel);
const isComment = (t) => /^(?:\/\/|\*|\/\*)/.test(t);

/** The kinds a line asks by: census kinds and the others. */
export function askedBy(text) {
  const out = [];
  for (const k of KINDS) if (new RegExp(RULES[k].source).test(text)) out.push(k);
  for (const [k, re] of Object.entries(BESIDE)) if (new RegExp(re.source).test(text)) out.push(k);
  return out;
}

/**
 * Lines of a text against a mask of the signs that ran: for each line of code, 'run', 'part' or 'never'.
 * `ran`: a Uint8Array as long as the text (1: some cell ran that sign), or null for a file no cell loaded.
 */
export function linesOf(text, ran) {
  const out = [];
  let from = 0, n = 0;
  while (from <= text.length) {
    let to = text.indexOf('\n', from);
    if (to < 0) to = text.length;
    n++;
    const line = text.slice(from, to), t = line.trim();
    if (t && !isComment(t)) {
      let yes = 0, no = 0;
      for (let i = from; i < to; i++) {
        const ch = text.charCodeAt(i);
        if (ch === 32 || ch === 9 || ch === 13) continue;
        if (ran && ran[i]) yes++; else no++;
      }
      out.push({ line: n, text: t, state: no === 0 ? 'run' : yes === 0 ? 'never' : 'part' });
    }
    if (to === text.length) break;
    from = to + 1;
  }
  return out;
}

/** The signs of a file that some cell ran, from the cells' ranges not run ({ size, un: [[from, to), …] } a cell). */
export function mergeRan(perCell, length) {
  const ran = new Uint8Array(length);
  for (const c of perCell) {
    let at = 0;
    for (const [a, b] of c.un) { if (a > at) ran.fill(1, at, Math.min(a, length)); at = Math.max(at, b); }
    if (at < Math.min(c.size, length)) ran.fill(1, at, Math.min(c.size, length));
  }
  return ran;
}

/** Play the cells with coverage and write the list. Exit code: 0 done, 2 a cell could not be played. */
export async function coverageReport({ cells, root, jobs, json, quiet, playAll, progress }) {
  const t0 = Date.now();
  const results = await playAll(cells, { root, jobs, coverage: true, onDone: progress(quiet) });
  const bad = cells.filter((c) => { const r = results.get(c.id); return !r || !r.ok || !r.cover; });
  const byFile = new Map();
  for (const c of cells) {
    const r = results.get(c.id);
    if (!r || !r.ok || !r.cover) continue;
    for (const [rel, cov] of Object.entries(r.cover)) {
      if (rel.includes('?')) continue;
      if (!byFile.has(rel)) byFile.set(rel, []);
      byFile.get(rel).push(cov);
    }
  }
  const files = [];
  const srcDir = path.join(root, 'src');
  const all = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f);
  for (const rel of [...new Set([...byFile.keys(), ...all])].sort()) {
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    const loaded = byFile.has(rel);
    const lines = linesOf(text, loaded ? mergeRan(byFile.get(rel), text.length) : null);
    const never = lines.filter((l) => l.state === 'never'), part = lines.filter((l) => l.state === 'part');
    const tag = (l) => ({ ...l, asks: askedBy(l.text) });
    const neverAsk = never.map(tag).filter((l) => l.asks.length), partAsk = part.map(tag).filter((l) => l.asks.length);
    files.push({
      file: rel, loaded, census: isCensusFile(rel), code: lines.length, run: lines.length - never.length - part.length,
      never: never.length, part: part.length,
      neverCensus: neverAsk.filter((l) => l.asks.some((k) => KINDS.includes(k))).length,
      partCensus: partAsk.filter((l) => l.asks.some((k) => KINDS.includes(k))).length,
      neverBeside: neverAsk.filter((l) => !l.asks.some((k) => KINDS.includes(k))).length,
      neverList: neverAsk.map((l) => ({ line: l.line, asks: l.asks, text: l.text.length > 160 ? l.text.slice(0, 157) + '…' : l.text })),
      partList: partAsk.map((l) => ({ line: l.line, asks: l.asks, text: l.text.length > 160 ? l.text.slice(0, 157) + '…' : l.text })),
    });
  }
  const loaded = files.filter((f) => f.loaded);
  const out = [];
  out.push(`coverage of ${cells.length - bad.length} cells on ${root} (${((Date.now() - t0) / 1000).toFixed(1)} s, ${jobs} at once)`);
  out.push('');
  out.push('file                                code  never  part   never: census  beside   part: census');
  for (const f of loaded.sort((a, b) => (b.neverCensus + b.partCensus) - (a.neverCensus + a.partCensus) || a.file.localeCompare(b.file))) {
    out.push(`${f.file.padEnd(34)} ${String(f.code).padStart(5)} ${String(f.never).padStart(6)} ${String(f.part).padStart(5)}   ${String(f.neverCensus).padStart(13)} ${String(f.neverBeside).padStart(7)}   ${String(f.partCensus).padStart(12)}`);
  }
  const sum = (k) => loaded.reduce((s, f) => s + f[k], 0);
  out.push(`${'all loaded'.padEnd(34)} ${String(sum('code')).padStart(5)} ${String(sum('never')).padStart(6)} ${String(sum('part')).padStart(5)}   ${String(sum('neverCensus')).padStart(13)} ${String(sum('neverBeside')).padStart(7)}   ${String(sum('partCensus')).padStart(12)}`);
  const unloaded = files.filter((f) => !f.loaded && f.census && f.neverCensus);
  if (unloaded.length) out.push(`\nfiles of src/ that no cell loaded, with census places: ${unloaded.map((f) => `${f.file.slice(4)} ${f.neverCensus}`).join(', ')}`);
  if (!quiet) {
    out.push('\nlines with a decision that no cell ran (census kinds first; "beside": a level, a ceiling of the levels, a test of the device by another name, a knob or a flag, which the census does not see):');
    for (const f of loaded) for (const l of f.neverList) out.push(`  ${f.file}:${l.line}  [${l.asks.join(',')}]  ${l.text}`);
    out.push('\nlines with a decision whose every part no cell ran (an arm not taken):');
    for (const f of loaded) for (const l of f.partList) out.push(`  ${f.file}:${l.line}  [${l.asks.join(',')}]  ${l.text}`);
  }
  console.log(out.join('\n'));
  if (json) fs.writeFileSync(json, JSON.stringify({ cells: cells.length, bad: bad.map((c) => c.id), files }, null, 1) + '\n');
  if (bad.length) { console.error(`\n${bad.length} cells could not be played with coverage`); return 2; }
  return 0;
}
