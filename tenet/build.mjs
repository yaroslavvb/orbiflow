#!/usr/bin/env node
// build.mjs — makes the pages of this folder. Each is one file that asks nobody for anything.
//
//   node tenet/build.mjs [--out dir]      dir is docs/tenet when none is given
//
//   app/index.html           →  play/index.html   the app
//   tutorial/index.src.html  →  index.html        the tutorial, its pictures beside it in posters/
//
// A page's style sheets and scripts are bundled, made small and put where they were linked. The worker that solves films cannot
// be a file of its own, so its code goes into the page as text: another module takes the place of stage/make-worker.js.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { runEsbuild } from '../tools/lib/esbuild.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE);
export const PAGES = [{ from: 'app/index.html', to: 'play/index.html' }, { from: 'tutorial/index.src.html', to: 'index.html', pictures: 'tutorial/posters' }];

const SMALL = ['--bundle', '--minify', '--target=es2022,safari16.4,chrome111', '--supported:nesting=false', '--legal-comments=none', '--charset=utf8', '--log-level=warning'];
async function bundle(file, ...more) {
  try { return (await runEsbuild([file, ...SMALL, ...more])).stdout.trim(); } catch (e) {
    const said = String(e.stderr || e.message).trim().replace(/[^\s"]*\/tenet-\w+\//g, ''); // the name of the copy would say nothing
    throw new Error(`esbuild, ${basename(file)}: ${said}`);
  }
}
const insideScript = (js) => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

/** A copy of the sources in which the worker is text. It stands beside Orbiflow's own, of which it takes the rules for the frames and for the hand: the wheel, a flick, a pinch, two fingers over a slider. */
async function withWorkerInside(from) {
  const copy = join(mkdtempSync(join(realpathSync(tmpdir()), 'tenet-')), 'tenet');
  cpSync(from, copy, { recursive: true }); symlinkSync(join(ROOT, 'src'), join(dirname(copy), 'src'));
  const seat = join(copy, 'stage/make-worker.js');
  if (existsSync(seat)) {
    const code = await bundle(join(copy, 'stage/worker.js'), '--format=iife');
    const blob = `new Blob([${JSON.stringify(code)}], { type: 'text/javascript' })`;
    writeFileSync(seat, `let url; export const makeWorker = () => new Worker(url ??= URL.createObjectURL(${blob}));\n`);
  }
  return copy;
}

const attribute = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(2).find((v) => v !== undefined);
const LOADS = ['src', 'srcset', 'poster', 'data', 'href']; // where a tag names a file; an <a> only links to it
const KNOWN = ['http://www.w3.org/2000/svg', 'https://yaroslavvb.github.io/orbiflow/tenet/play/']; // a name in the pictures' language, and where a copied link leads
const ASKS = [ // where a script may ask for something
  /\b(fetch|importScripts|sendBeacon|XMLHttpRequest|WebSocket|EventSource|import)\s*\((?!\))[^)]{0,60}/, /\bimport\.meta\b/, /\bnew (XMLHttpRequest|WebSocket|EventSource)\b/,
  /\.src\s*=\s*["'`]https?:[^"'`]*/, /\bfrom\s*["'][./][^"']*/,
];
/** What the page would ask for that it may not: anything but the pictures it brings along. */
export function outside(html, scripts, styles, pictures = []) {
  const found = [], own = (at) => /^(data:|blob:|#|$)/.test(at) || (/^posters\/[^/]+$/.test(at) && pictures.includes(at.slice(8)));
  const text = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => /^<[^>]*>/.exec(m)[0]);
  for (const [tag, name] of text.matchAll(/<([a-z][\w-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) for (const key of LOADS) {
    const at = /^(a|area|base)$/i.test(name) ? undefined : attribute(tag, key);
    const all = at === undefined ? [] : key === 'srcset' ? at.split(',').map((v) => v.trim().split(/\s/)[0]) : [at];
    for (const one of all) if (!own(one)) found.push(`<${name} ${key}="${one}">`);
  }
  for (const [, , at] of styles.matchAll(/(url\(\s*["']?|@import\s*["']?)([^"')\s]*)/gi)) if (!own(at)) found.push(`a style sheet asks for ${at}`);
  for (const ask of ASKS) for (const [call] of scripts.matchAll(new RegExp(ask, 'g'))) found.push(`a script: ${call}`);
  for (const [at] of scripts.matchAll(/https?:\/\/[^\s"'`\\)<>]*/g)) if (!KNOWN.includes(at)) found.push(`a script holds the address ${at}`);
  for (const [, name] of `${text} ${scripts}`.matchAll(/["'`(]posters\/([\w-]+\.\w+)/g)) if (!pictures.includes(name)) found.push(`posters/${name}, which is not there`);
  return [...new Set(found)];
}

function stamp() {
  const how = { cwd: ROOT, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'] };
  const git = (...a) => { try { return execFileSync('git', a, how).trim(); } catch { return ''; } };
  return `${git('rev-parse', '--short=7', 'HEAD') || 'dev'}${git('status', '--porcelain', '--', 'tenet', 'src') ? '@dirty' : ''}, ${new Date().toLocaleDateString('sv')}`;
}

/** Build every page of `from` into `out`. Nothing is written unless all of them are sound. */
export async function build({ from = HERE, out = join(ROOT, 'docs/tenet'), pages = PAGES } = {}) {
  const copy = await withWorkerInside(from), made = [], mark = stamp();
  try {
    for (const page of pages) {
      const source = join(copy, page.from), beside = dirname(source), styles = [];
      if (!existsSync(source)) throw new Error(`${page.from} is not there`);
      let html = readFileSync(source, 'utf8').replace(/<!--(?!\[)[\s\S]*?-->\s*/g, '');
      const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(([, own]) => own); // what stands in the page itself
      const each = async (pattern, name, put) => {
        for (const [tag] of [...html.matchAll(pattern)]) {
          const at = attribute(tag, name);
          if (!at || /^[a-z]+:/i.test(at)) continue; // an address elsewhere stays, and is refused below
          const text = await put(join(beside, at));
          html = html.replace(tag, () => text);
        }
      };
      await each(/<link\b[^>]*\brel\s*=\s*["']?stylesheet\b[^>]*>/gi, 'href', async (file) => {
        styles.push((await bundle(file)).replace(/<\/style/gi, '<\\/style'));
        return `<style>${styles.at(-1)}</style>`;
      });
      await each(/<script\b[^>]*\bsrc\s*=[^>]*>\s*<\/script>/gi, 'src', async (file) => {
        scripts.push(insideScript(await bundle(file, '--format=esm')));
        return `<script type="module">${scripts.at(-1)}</script>`;
      });
      html = html.replace(/<meta charset[^>]*>/i, (m) => `${m}\n<meta name="build" content="${mark}">`);
      const shelf = page.pictures && join(copy, page.pictures), there = shelf && existsSync(shelf) ? readdirSync(shelf) : [];
      const pictures = there.filter((f) => /\.(webp|png|jpe?g|avif|svg)$/i.test(f));
      const bad = outside(html, scripts.join('\n'), styles.join('\n'), pictures);
      if (!html.includes(mark)) bad.push('it has no <meta charset>, after which the build is named');
      if (bad.length) throw new Error(`${page.from} may not be published as it is. It asks for:\n  ${bad.join('\n  ')}`);
      made.push({ page, html, shelf, pictures, js: scripts.join('').length, css: styles.join('').length });
    }
    for (const { page, html, shelf, pictures } of made) {
      const to = join(out, page.to);
      mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, html);
      if (!page.pictures) continue;
      rmSync(join(out, 'posters'), { recursive: true, force: true });
      if (pictures.length) { mkdirSync(join(out, 'posters')); for (const f of pictures) cpSync(join(shelf, f), join(out, 'posters', f)); }
    }
  } finally { rmSync(dirname(copy), { recursive: true, force: true }); }
  return { mark, made };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { out: { type: 'string' } } }), out = resolve(values.out ?? join(ROOT, 'docs/tenet')), kb = (n) => `${(n / 1024).toFixed(1)} kB`;
  try {
    const { mark, made } = await build({ out });
    for (const { page, html, js, css, pictures } of made) {
      const file = join(out, page.to), near = relative(ROOT, file), of = pictures.reduce((n, f) => n + readFileSync(join(out, 'posters', f)).length, 0);
      const size = `${kb(Buffer.byteLength(html))}, ${kb(gzipSync(html, { level: 9 }).length)} gzipped (scripts ${kb(js)}, styles ${kb(css)})`;
      console.log(`${near.startsWith('..') ? file : near}: ${size}${pictures.length ? `, and ${pictures.length} pictures of ${kb(of)}` : ''}`);
    }
    console.log(`build ${mark}`);
    const { engine } = await import('./lab/measure.mjs'), { made: from } = JSON.parse(readFileSync(join(HERE, 'lab/numbers.json'), 'utf8'));
    if (from.engine !== engine()) console.log('The numbers in lab/numbers.json come from another engine: run node tenet/lab/measure.mjs, then build again.');
  } catch (e) { console.error(`build.mjs: ${e.message}`); process.exit(1); }
}
