#!/usr/bin/env node
// build.mjs — the Reverse Flow Lab as one HTML file that asks nobody for anything: its flows are inside.
//
//   node reverse-lab/build.mjs [--out file]      docs/reverse-flow-lab/index.html when none is given
//
// What is there goes in. A way (ways.js) whose flow or whose ink has no file yet, or a broken one, is left out and named, and the page stands with the others. Of bake/scene.json only what scene.js
// reads goes in, and the build makes sure that it reads the same.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { runEsbuild } from '../tools/lib/esbuild.mjs';
import { unpack } from './flows.js';
import { hisView, sceneOf } from './scene.js';
import { WAYS, needsOf } from './ways.js';

const here = import.meta.dirname, root = dirname(here);
const SMALL = ['--bundle', '--minify', '--target=es2022,safari16.4,chrome111', '--supported:nesting=false', '--legal-comments=none', '--charset=utf8', '--log-level=error'];
const bundle = async (file, ...more) => (await runEsbuild([file, ...SMALL, ...more])).stdout.trim();

/** The commit that the page is made from, and whether the tree held more than that. */
function revision() {
  const git = (...args) => { try { return execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  return (git('rev-parse', '--short=8', 'HEAD') || 'dev') + (git('status', '--porcelain', '--', 'reverse-lab', 'src', 'mini/ui', 'tenet/stage') ? '@dirty' : '');
}

/** The scene without what only the solvers read: the pushes, the group, and all that the caught jets give. */
function slim(data) {
  const { sig, tc, chart, pace, period, radius, A, view, engine } = data, only = (one, names) => Object.fromEntries(names.filter((n) => n in one).map((n) => [n, one[n]]));
  const out = { sig, tc, chart, pace, period, radius, A, view, engine, jets: data.jets.filter((j) => !j.back).map((j) => only(j, ['back', 'copies', 'color', 'dye'])), wells: data.wells.filter((w) => !w.tback && w.on.some((x) => x > 0)).map((w) => only(w, ['tback', 'copies', 'on', 'color'])) };
  for (const read of [(d) => sceneOf(d), (d) => sceneOf(d, { springs: false }), (d) => hisView(d, 1230, 908, 2)]) if (!isDeepStrictEqual(read(out), read(data))) throw new Error('scene.js reads more of bake/scene.json than the build keeps: see slim() in build.mjs');
  return out;
}

// Where a link may lead, and the names of a language. Anything else in the page would be a request.
const KNOWN = ['http://www.w3.org/2000/svg', 'https://yaroslavvb.github.io/orbiflow/'];
export function outside(html) {
  const found = html.match(/\b(?:https?:)?\/\/[\w.-]+\.\w+[^\s"'`\\)<>]*/g) ?? [], asks = html.match(/\b(?:fetch|importScripts|sendBeacon|XMLHttpRequest|WebSocket|EventSource)\s*\(/g) ?? [];
  const loads = html.match(/<(?:script|link|img|iframe)\b[^>]*\b(?:src|href)\s*=\s*["']?(?!data:)[^"'>]+/g) ?? [], imports = html.match(/\bimport\s*\(/g) ?? [];
  return [...found.filter((at) => !KNOWN.some((k) => at.startsWith(k))), ...asks, ...loads, ...imports];
}

export async function build({ say = () => {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'reverse-lab-'));
  try {
    // which flows and which inks are there, and sound
    const flows = new Map(), makers = new Map();
    for (const id of new Set(WAYS.flatMap((w) => needsOf(w).flows))) {
      const file = join(here, 'flows', `${id}.bin`); if (!existsSync(file)) { flows.set(id, 'no flows/' + id + '.bin'); continue; }
      const bytes = readFileSync(file); try { const { N } = unpack(new Uint8Array(bytes)); flows.set(id, N % 60 ? `flows/${id}.bin has ${N} moments, and the painter wants 60 or a multiple` : bytes); } catch (e) { flows.set(id, `flows/${id}.bin: ${e.message}`); }
    }
    for (const { file, maker } of WAYS.map(needsOf)) {
      if (!file || makers.has(maker)) continue;
      if (!existsSync(join(here, file))) { makers.set(maker, 'no ' + file); continue; }
      const probe = join(dir, `probe-${file}`); writeFileSync(probe, `import { ${maker} } from ${JSON.stringify(join(here, file))};\nconsole.log(${maker});\n`);
      try { await bundle(probe, '--format=esm'); makers.set(maker, file); } catch (e) { makers.set(maker, `${file} does not load: ${String(e.stderr || e.message).trim().split('\n')[0]}`); }
    }
    const missing = (w) => { const { flows: ids, maker } = needsOf(w); return [...ids.map((id) => flows.get(id)).filter((f) => typeof f === 'string'), ...(maker && !/^\w+\.js$/.test(makers.get(maker)) ? [makers.get(maker)] : [])].join(', '); };
    const ways = WAYS.filter((w) => !missing(w)); if (!ways.length) throw new Error('there is no way to show');
    for (const w of WAYS) say(missing(w) ? `  left out: ${w.name} (${w.id}): ${missing(w)}` : `  in: ${w.name} (${w.id})`);

    const use = new Set(ways.flatMap((w) => needsOf(w).flows)), made = [...new Set(ways.map((w) => needsOf(w).maker).filter(Boolean))], entry = join(dir, 'entry.js');
    writeFileSync(entry, [`import { start } from ${JSON.stringify(join(here, 'main.js'))};`, ...made.map((m) => `import { ${m} } from ${JSON.stringify(join(here, makers.get(m)))};`), `start({ ${made.join(', ')} });`].join('\n'));
    const [css, js] = await Promise.all([bundle(join(here, 'style.css')), bundle(entry, '--format=esm')]);
    const table = [`<script type="application/json" id="scene">${JSON.stringify(slim(JSON.parse(readFileSync(join(here, 'bake/scene.json'), 'utf8')))).replace(/</g, '\\u003c')}</script>`, ...[...use].map((id) => `<script type="text/plain" data-flow="${id}">${flows.get(id).toString('base64')}</script>`)].join('\n');
    const html = readFileSync(join(here, 'page.html'), 'utf8').replaceAll('__BUILD__', revision())
      .replace('/* CSS */', () => css.replace(/<\/style/gi, '<\\/style')).replace('/* JS */', () => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')).replace('<!-- DATA -->', () => table);
    const bad = outside(html.replace(table, '')); if (bad.length) throw new Error('The page may not ask for ' + [...new Set(bad)].join(', '));
    return { html, ways, js: js.length, css: css.length, table: table.length };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (process.argv[1] === import.meta.filename) {
  const { values } = parseArgs({ options: { out: { type: 'string' } } }), file = resolve(values.out ?? join(root, 'docs/reverse-flow-lab/index.html')), kb = (n) => (n / 1024).toFixed(0) + ' kB';
  try {
    const { html, js, css, table } = await build({ say: console.log }), near = relative(root, file);
    mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, html);
    console.log(`${near.startsWith('..') ? file : near}: ${kb(Buffer.byteLength(html))} (script ${kb(js)}, style ${kb(css)}, scene and flows ${kb(table)}), ${kb(gzipSync(html).length)} gzipped, build ${revision()}`);
  } catch (e) { console.error(`build.mjs: ${e.message}`); process.exit(1); }
}
