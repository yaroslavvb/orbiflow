#!/usr/bin/env node
// build.mjs — self-contained single-file HTML builder for Orbiflow.
//
// Usage:
//   node tools/build.mjs                     full build: regen data/worker + docs/{index.html,orbiflow-coi-sw.js,.nojekyll}
//   node tools/build.mjs --app               fast incremental build of main app → $ORBIFLOW_OUT or /tmp/orbiflow-app.html
//   node tools/build.mjs --app --out <path>  fast incremental build of main app → <path>
//   node tools/build.mjs --out <path>        same as --app --out <path>
//   node tools/build.mjs --out-dir <dir>     isolated full build into <dir> (+ manifest.json), leaving checkout & docs/ untouched
//   node tools/build.mjs --no-minify         disable JS/CSS minification
//   node tools/build.mjs --skip-gen          skip running data/worker generators

import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { runEsbuild } from './lib/esbuild.mjs';

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
export const MANIFEST_SCHEMA = 'orbiflow-build-manifest/v1';

const sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex');

const CSS_SLOT = '/*__INLINE_CSS__*/';
const JS_SLOT = '/*__INLINE_JS__*/';

// Allowed URL prefixes that built HTML may reference (plus exact source links in cards/links.json).
const ALLOW_PREFIXES = [
  'https://yaroslavvb.github.io/orbiflow/',
  'https://yaroslavvb.github.io/animated-groups-fable/',
  'https://spacesheep.dev/@yaroslavvb/',
  'https://fn-telemetry.mathornament.workers.dev',
  'https://doi.org/10.1201/b21368',
  'https://plume-monochrome.pages.dev/',
  'https://chaimgoodmanstrauss.com/orbipix',
  'https://symmhub.github.io/SymmHub/',
  'http://127.0.0.1:',
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/1998/Math/MathML',
];
const ALLOW_EXACT_BASE = new Set([
  'https://yaroslavvb.github.io/orbiflow',
]);

const GENERATORS = [
  'tools/build-famous.mjs',
  'tools/build-cards.mjs',
  'tools/build-geo-worker.mjs',
  'tools/build-surface-worker.mjs',
  'tools/build-play-cache.mjs',
];
// What a build is made of, and what the generators write of it themselves (a change there alone is nobody's work)
const READS = ['src', 'cards', 'data', 'tools/build.mjs', 'tools/lib/esbuild.mjs', ...GENERATORS, 'package.json', 'package-lock.json',
  'collector/src/touch-path.js', 'collector/src/load-context.js', 'tools/jerk-daily/lib/cut-bands.mjs',
  'tools/jerk-daily/lib/figure-checks.mjs', 'tools/jerk-daily/lib/fringe.mjs', 'tools/jerk-daily/lib/bands.mjs', 'tools/jerk-daily/lib/jet-ground.mjs',
  'tools/jerk-daily/lib/jet-motion.mjs', 'tools/jerk-daily/lib/pan-drift.mjs', 'tools/jerk-daily/lib/play-boundary.mjs',
  'tools/jerk-daily/lib/skip-meter.mjs', 'tools/jerk-daily/lib/surface-alias.mjs', 'tools/jerk-daily/lib/surface-view.mjs',
  'tools/jerk-daily/lib/tc-tabs.mjs', 'tools/jerk-daily/lib/visible-panes.mjs'];
export { READS as BUILD_INPUTS };
const GENERATED = new Set(['src/famous-data.js', 'src/cards-data.js', 'cards/links.json', 'src/geo-worker-data.js', 'src/surface-worker-data.js', 'src/play-cache-data.js']);
const MAIN = 'origin/main';

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
const count = (text, needle) => text.split(needle).length - 1;

function fail(message) {
  console.error(`build.mjs: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const argOf = (name, dflt = '') => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
  };
  const outArg = argOf('--out', '');
  const outDirArg = argOf('--out-dir', '');
  const manifestArg = argOf('--manifest', '');
  const appOnly = !outDirArg && (argv.includes('--app') || argv.includes('--app-only') || Boolean(outArg));
  return {
    appOnly,
    out: outArg || (appOnly ? (process.env.ORBIFLOW_OUT || '/tmp/orbiflow-app.html') : ''),
    outDir: outDirArg ? path.resolve(outDirArg) : '',
    manifest: manifestArg ? path.resolve(manifestArg) : '',
    minify: !argv.includes('--no-minify'),
    skipGen: argv.includes('--skip-gen'),
    quiet: argv.includes('--quiet'),
    help: argv.includes('--help') || argv.includes('-h'),
  };
}

async function runNodeScript(relScript, args = [], { cwd = ROOT, quiet = false } = {}) {
  const absScript = path.join(cwd, relScript);
  const { stdout, stderr } = await execFileAsync(process.execPath, [absScript, ...args], {
    cwd,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (!quiet && stdout && stdout.trim()) process.stdout.write(stdout.trimEnd() + '\n');
  if (!quiet && stderr && stderr.trim()) process.stderr.write(stderr.trimEnd() + '\n');
}

async function checkStaleGenerators(rootDir = ROOT) {
  const stale = [];
  for (const script of GENERATORS) {
    try {
      await execFileAsync(process.execPath, [path.join(rootDir, script), '--check'], {
        cwd: rootDir,
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch {
      stale.push(script);
    }
  }
  return stale;
}

async function runGenerators({ incremental = false } = {}) {
  for (const script of GENERATORS) {
    if (incremental) {
      try {
        await execFileAsync(process.execPath, [path.join(ROOT, script), '--check'], {
          cwd: ROOT,
          maxBuffer: 16 * 1024 * 1024,
        });
        continue;
      } catch {
        // stale or missing; regenerate below
      }
    }
    await runNodeScript(script);
  }
}

// On macOS the temporary path can pass through /var, a link to /private/var.
// Node resolves import.meta.url through the link, while argv[1] keeps its
// spelling. The generators compare those paths before writing their outputs.
export function createStageRoot(parent = os.tmpdir()) {
  return fs.mkdtempSync(path.join(fs.realpathSync(parent), 'orbiflow-stage-'));
}

/**
 * Prepare an isolated source root for --out-dir when any generated input is stale,
 * so the checkout's tracked generated files (src/*-data.js, cards/links.json) are never modified.
 */
async function prepareIsolatedBuildRoot({ skipGen = false, quiet = false } = {}) {
  if (skipGen) return { buildRoot: ROOT, stageRoot: null, rebuilt: [] };
  const stale = await checkStaleGenerators(ROOT);
  if (!stale.length) return { buildRoot: ROOT, stageRoot: null, rebuilt: [] };

  const stageRoot = createStageRoot();
  try {
    for (const rel of READS) {
      const srcPath = path.join(ROOT, rel);
      if (fs.existsSync(srcPath)) fs.cpSync(srcPath, path.join(stageRoot, rel), { recursive: true });
    }
    const staleSet = new Set(stale);
    // build-play-cache depends on src/famous-data.js
    if (staleSet.has('tools/build-famous.mjs')) staleSet.add('tools/build-play-cache.mjs');
    const rebuilt = [];
    for (const script of GENERATORS) {
      if (!staleSet.has(script)) continue;
      await runNodeScript(script, [], { cwd: stageRoot, quiet });
      rebuilt.push(script);
    }
    return { buildRoot: stageRoot, stageRoot, rebuilt };
  } catch (err) {
    fs.rmSync(stageRoot, { recursive: true, force: true });
    throw err;
  }
}

async function bundleFile(relFile, flags, { sourceRoot = ROOT } = {}) {
  const absFile = path.resolve(sourceRoot, relFile);
  try {
    const { stdout, stderr } = await runEsbuild([absFile, ...flags, '--log-level=warning'], { cwd: ROOT });
    if (stderr && stderr.trim()) console.error(stderr.trimEnd());
    return stdout;
  } catch (err) {
    if (err.stderr) console.error(String(err.stderr).trimEnd());
    return fail(`esbuild failed on ${relFile}`);
  }
}

/** What a git command says, or null: an unborn HEAD, a name that is not there, no repository. */
async function git(root, ...args) {
  try {
    // (no lock on the index for a read: another session may be committing)
    return (await execFileAsync('git', args, { cwd: root, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })).stdout;
  } catch {
    return null;
  }
}

/**
 * The name of a build, and what must be said of the tree it was made from (QUEUE.md, item 3: 56 or 57 of 150 of his
 * notes were spoken at a build that lacked commits already live elsewhere):
 *   dirty      something the build reads is not as the commit has it: this page is in no commit
 *   behind     origin/main has commits to the page that this one lacks: it may lack what is live elsewhere
 *   unpushed   the commit itself is not on origin/main. So is every release when it is made (built from its commit,
 *              stamped, then pushed)
 * The first two go into the name, `abc1234@dirty.behind`: the collector keeps a build's name, and the tools take the
 * commit from what stands before the "@". The third is only told beside it (`mark`), so that a release's episodes are
 * found by its commit. A build asks no network: origin/main is as this clone fetched it last.
 */
export async function buildNameOf(root = ROOT) {
  const sha = ((await git(root, 'rev-parse', '--short=7', 'HEAD')) || '').trim();
  if (!sha) return { build: 'dev', mark: '', changed: [], behind: 0, ahead: 0 };
  const changed = ((await git(root, 'status', '--porcelain', '--untracked-files=all', '--', ...READS)) || '')
    .split('\n').filter(Boolean).map((line) => line.slice(3).replace(/^.* -> /, '')).filter((f) => !GENERATED.has(f));
  const commits = async (...of) => Number(await git(root, 'rev-list', '--count', ...of)) || 0;
  // (a commit of the record or of a tool changes no page)
  const behind = await commits(`HEAD..${MAIN}`, '--', ...READS), ahead = await commits(`${MAIN}..HEAD`);
  const marks = [...(changed.length ? ['dirty'] : []), ...(behind ? ['behind'] : [])];
  return { build: marks.length ? `${sha}@${marks.join('.')}` : sha, mark: [...marks, ...(ahead ? ['unpushed'] : [])].join('.'), changed, behind, ahead };
}

/** What a build says of itself, as script: the page's has it first, and so has the file beside the page (src/build-watch.js). */
export function stampCode({ build, ts, mark = '' }, on) {
  return `${on}.__ORBIFLOW_BUILD__=${JSON.stringify(build)};${on}.__ORBIFLOW_BUILD_TS__=${JSON.stringify(ts)};`
    + (mark ? `${on}.__ORBIFLOW_BUILD_MARK__=${JSON.stringify(mark)};` : '');
}

/** The same in words, for whoever builds. */
export function nameInWords({ build, changed, behind, ahead }) {
  const some = changed.slice(0, 4).join(', ') + (changed.length > 4 ? ', …' : ''), n = (k, one) => `${k} ${one}${k === 1 ? '' : 's'}`;
  return [
    `build ${build}`,
    ...(changed.length ? [`made with ${n(changed.length, 'change')} that no commit has (${some})`] : []),
    ...(behind ? [`its commit lacks ${n(behind, 'commit')} to the page that ${MAIN} has`] : []),
    ...(ahead ? [`${MAIN} does not have ${ahead === 1 ? 'its commit' : `${ahead} of its commits`} yet`] : []),
  ].join('; ');
}

function loadAllowedExactUrls(sourceRoot = ROOT) {
  const out = new Set(ALLOW_EXACT_BASE);
  const linksPath = path.join(sourceRoot, 'cards', 'links.json');
  if (fs.existsSync(linksPath)) {
    const list = JSON.parse(fs.readFileSync(linksPath, 'utf8'));
    for (const u of list) out.add(u);
  }
  return out;
}

function assembleAndVerify({ templateRel, cssRels, cssRaw, js, outPath, allowExact, minify, sourceRoot = ROOT, quiet = false }) {
  const templateAbs = path.resolve(sourceRoot, templateRel);
  const templateRaw = fs.readFileSync(templateAbs, 'utf8');
  let shell = templateRaw;
  shell = shell.replace(/<!--[\s\S]*?-->\n?/g, '').replace(/\n{3,}/g, '\n\n');

  for (const slot of [CSS_SLOT, JS_SLOT]) {
    const n = count(shell, slot);
    if (n !== 1) fail(`${templateRel} must hold ${slot} exactly once (found ${n})`);
  }

  const css = cssRaw.trim().replace(/<\/style/gi, '<\\/style');
  const html = shell
    .replace(CSS_SLOT, () => css)
    .replace(JS_SLOT, () => js);

  const problems = [];
  const lower = html.toLowerCase();
  if (!/^<!doctype html>/i.test(html.trimStart())) problems.push('page does not start with <!doctype html>');
  if (count(lower, '<script') !== 1 || count(lower, '</script') !== 1) problems.push('page must hold exactly one <script>');
  if (count(lower, '</style') !== 1) problems.push('page must hold exactly one <style>');
  if (/<script[^>]*\ssrc\s*=/.test(lower)) problems.push('an external <script src> is loaded');
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const okIcon = /\brel\s*=\s*["']icon["']/i.test(tag)
      && /\bhref\s*=\s*["']data:image\/svg\+xml[,;][^"']+["']/i.test(tag)
      && !/\b(?:https?|wss?|ftp):\/\/(?!www\.w3\.org\/2000\/svg)/i.test(tag);
    if (!okIcon) { problems.push('a <link> tag is left'); break; }
  }
  if (/<(?:img|iframe|video|audio|source|object|embed)\b/.test(lower)) problems.push('an external resource tag is embedded');
  if (/@import\b/i.test(css)) problems.push(`CSS (${cssRels.join(',')}) contains @import`);
  if (/url\(\s*["']?(?!data:|#)/i.test(css)) problems.push(`CSS (${cssRels.join(',')}) contains non-data url()`);

  const urls = [...new Set(html.match(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/gi) || [])]
    .filter((u) => !ALLOW_PREFIXES.some((p) => u.startsWith(p)) && !allowExact.has(u));
  if (urls.length) {
    problems.push(`URLs not on allow list:\n      ${urls.join('\n      ')}`);
  }
  if (problems.length) {
    fail(`${outPath} was NOT written:\n  - ${problems.join('\n  - ')}`);
  }

  const absOut = path.resolve(ROOT, outPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, html);

  const htmlBuf = Buffer.from(html, 'utf8');
  const bytes = htmlBuf.length;
  const gz = zlib.gzipSync(htmlBuf, { level: 9 }).length;
  const sha256 = sha256Hex(htmlBuf);
  const relOut = path.relative(ROOT, absOut) || absOut;
  const shownOut = relOut.startsWith('..') ? absOut : relOut;
  if (!quiet) {
    console.log(
      `built ${shownOut}${minify ? '' : ' (not minified)'}: ${kb(bytes)} (${kb(gz)} gzipped), `
      + `js ${kb(Buffer.byteLength(js))}, css ${kb(Buffer.byteLength(css))}`,
    );
  }
  return { absOut, bytes, gz, sha256, templateSha256: sha256Hex(templateRaw) };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Usage: node tools/build.mjs [--app] [--out <path>] [--out-dir <dir>] [--manifest <path>] [--no-minify] [--skip-gen] [--quiet]\n\n'
      + '  (default)          Full build: regenerate data/worker and write docs/{index.html,orbiflow-coi-sw.js,.nojekyll}\n'
      + '  --app              Incremental build of main app only (default output: $ORBIFLOW_OUT or /tmp/orbiflow-app.html)\n'
      + '  --out <path>       Write main app bundle to <path> (implies --app)\n'
      + '  --out-dir <dir>    Isolated full build into <dir> (+ manifest.json), leaving checkout and docs/ untouched\n'
      + '  --manifest <path>  Write build manifest JSON to <path> (with --out-dir; defaults to <dir>/manifest.json)\n'
      + '  --no-minify        Skip esbuild JS/CSS minification\n'
      + '  --skip-gen         Skip data/worker generators\n'
      + '  --quiet            Suppress non-error build logs',
    );
    return;
  }

  let buildRoot = ROOT;
  let stageRoot = null;
  let rebuilt = [];

  try {
    if (opts.outDir) {
      const prep = await prepareIsolatedBuildRoot({ skipGen: opts.skipGen, quiet: opts.quiet });
      buildRoot = prep.buildRoot;
      stageRoot = prep.stageRoot;
      rebuilt = prep.rebuilt;
    } else if (!opts.skipGen) {
      await runGenerators({ incremental: opts.appOnly });
    }

    const [name, fullRevRaw, jsRaw, pageCssRaw] = await Promise.all([
      buildNameOf(ROOT),
      git(ROOT, 'rev-parse', 'HEAD'),
      bundleFile('src/page.js', ['--bundle', '--format=iife', ...(opts.minify ? ['--minify'] : [])], { sourceRoot: buildRoot }),
      bundleFile('src/page.css', opts.minify ? ['--minify'] : [], { sourceRoot: buildRoot }),
    ]);

    if (!jsRaw.trim() || !pageCssRaw.trim()) fail('esbuild returned an empty bundle');

    const iso = new Date().toISOString();
    const stamp = { build: name.build, ts: iso, mark: name.mark };
    const escapedJs = jsRaw.trim().replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
    const js = `if(typeof window!=="undefined"){${stampCode(stamp, 'window')}}else{${stampCode(stamp, 'globalThis')}}` + escapedJs;
    try {
      new vm.Script(js, { filename: 'orbiflow.bundle.js' });
    } catch (err) {
      fail(`escaped JS bundle does not parse: ${err.message}`);
    }

    const allowExact = loadAllowedExactUrls(buildRoot);

    if (opts.outDir) {
      fs.mkdirSync(opts.outDir, { recursive: true });
      const indexRes = assembleAndVerify({
        templateRel: 'src/page.template.html',
        cssRels: ['src/page.css'],
        cssRaw: pageCssRaw,
        js,
        outPath: path.join(opts.outDir, 'index.html'),
        allowExact,
        minify: opts.minify,
        sourceRoot: buildRoot,
        quiet: opts.quiet,
      });

      const swSrc = path.join(buildRoot, 'src', 'orbiflow-coi-sw.js');
      const swDst = path.join(opts.outDir, 'orbiflow-coi-sw.js');
      if (!fs.existsSync(swSrc)) fail(`missing service worker ${swSrc}`);
      const swRaw = fs.readFileSync(swSrc, 'utf8');
      const swBuf = Buffer.from(`${stampCode(stamp, 'self')}\n${swRaw}`, 'utf8');
      fs.writeFileSync(swDst, swBuf);
      if (!opts.quiet) console.log(`wrote ${path.join(opts.outDir, 'orbiflow-coi-sw.js')} (${kb(swBuf.length)})`);

      const nojekyll = path.join(opts.outDir, '.nojekyll');
      fs.writeFileSync(nojekyll, '');

      const sourceRev = (fullRevRaw || '').trim() || 'dev';
      const sourceShortRev = name.build.split('@')[0];
      const sourceDirty = name.changed.length > 0;
      const swSha = sha256Hex(swBuf);
      const sourceDigest = sha256Hex(JSON.stringify({
        sourceRev,
        sourceDirty,
        templateSha256: indexRes.templateSha256,
        jsRawSha256: sha256Hex(jsRaw),
        cssRawSha256: sha256Hex(pageCssRaw),
        swRawSha256: sha256Hex(swRaw),
      }));
      const manifest = {
        schema: MANIFEST_SCHEMA,
        createdAt: iso,
        sourceRev,
        sourceShortRev,
        sourceDirty,
        buildMark: name.mark,
        sourceDigest,
        staleGeneratorsRebuilt: rebuilt,
        minified: opts.minify,
        bundleStamp: { build: name.build, buildTs: iso, ...(name.mark ? { mark: name.mark } : {}) },
        entry: 'index.html',
        indexSha256: indexRes.sha256,
        files: {
          'index.html': { bytes: indexRes.bytes, sha256: indexRes.sha256 },
          'orbiflow-coi-sw.js': { bytes: swBuf.length, sha256: swSha },
        },
      };
      const manifestPath = opts.manifest || path.join(opts.outDir, 'manifest.json');
      fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      if (!opts.quiet) {
        console.log(nameInWords(name));
        console.log(`manifest ${manifestPath} (rev ${name.build}, sha256 ${indexRes.sha256.slice(0, 12)})`);
      }
      return;
    }

    if (opts.appOnly) {
      assembleAndVerify({
        templateRel: 'src/page.template.html',
        cssRels: ['src/page.css'],
        cssRaw: pageCssRaw,
        js,
        outPath: opts.out,
        allowExact,
        minify: opts.minify,
        quiet: opts.quiet,
      });
      if (!opts.quiet) console.log(nameInWords(name));
      return;
    }

    assembleAndVerify({
      templateRel: 'src/page.template.html',
      cssRels: ['src/page.css'],
      cssRaw: pageCssRaw,
      js,
      outPath: 'docs/index.html',
      allowExact,
      minify: opts.minify,
      quiet: opts.quiet,
    });

    const swSrc = path.join(ROOT, 'src', 'orbiflow-coi-sw.js');
    const swDst = path.join(ROOT, 'docs', 'orbiflow-coi-sw.js');
    if (!fs.existsSync(swSrc)) fail(`missing service worker ${swSrc}`);
    fs.mkdirSync(path.dirname(swDst), { recursive: true });
    // (with the page's stamp: a tab that is open asks this file, and not the whole page, which build is live)
    fs.writeFileSync(swDst, `${stampCode(stamp, 'self')}\n${fs.readFileSync(swSrc, 'utf8')}`);
    console.log(`wrote docs/orbiflow-coi-sw.js (${kb(fs.statSync(swDst).size)})`);
    console.log(nameInWords(name));

    const nojekyll = path.join(ROOT, 'docs', '.nojekyll');
    if (!fs.existsSync(nojekyll)) fs.writeFileSync(nojekyll, '');
  } finally {
    if (stageRoot) fs.rmSync(stageRoot, { recursive: true, force: true });
  }
}

const isMainEntry = () => {
  if (!process.argv[1] || process.env.NODE_TEST_CONTEXT) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
};

if (isMainEntry()) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
