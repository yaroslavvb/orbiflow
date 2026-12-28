#!/usr/bin/env node
// build.mjs — makes the tutorial's page: code/page.src.html → index.html, one file beside assets/ and media/.
//
//   npm install --prefix <somewhere> katex@0.16.47
//   node docs/reports/one-fluid/code/build.mjs --katex <somewhere>/node_modules/katex [--out <file>] [--commit <sha>]
//
// 1. The formulas, between \( … \) and \[ … \], are set by KaTeX here, so that the page needs no script for them (its style sheet and fonts are in assets/katex).
// 2. code/page.css goes in where the source says <!-- style -->, and the program's own step, from code/engine.js, where it says <!-- code:step -->.
// 3. The figures (code/figs/main.js and all it asks for) are bundled into one script. The worker that solves the scenes cannot be a file of its own there, so its code goes in as text.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..', '..', '..'), argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const load = (dir) => createRequire(path.join(path.resolve(dir), 'package.json'))(path.resolve(dir));
const katexDir = opt('--katex') || process.env.KATEX_DIR, OUT = path.resolve(opt('--out') || path.join(HERE, '..', 'index.html'));
if (!katexDir) { console.error('build.mjs: say where KaTeX is: --katex <folder of the katex package>'); process.exit(2); }
const katex = load(katexDir), esbuild = load(process.env.ESBUILD || path.join(ROOT, 'node_modules', 'esbuild'));
const commit = opt('--commit') || execFileSync('git', ['rev-parse', '--short=7', 'origin/main'], { cwd: ROOT, encoding: 'utf8' }).trim();

let count = 0;
const tex = (src, displayMode) => { count++; try { return katex.renderToString(src, { displayMode, output: 'htmlAndMathml', throwOnError: true, strict: 'error' }); } catch (e) { throw new Error(`KaTeX refused formula ${count}: ${src}\n${e.message}`); } };
const typeset = (part) => part.replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => tex(t.trim(), true)).replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => tex(t.trim(), false));
const escape = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let html = fs.readFileSync(path.join(HERE, 'page.src.html'), 'utf8').replaceAll('@COMMIT@', commit);
const part = path.join(HERE, 'orbiflow.src.html');
html = html.replace('<!-- orbiflow -->', () => (fs.existsSync(part) ? fs.readFileSync(part, 'utf8').replaceAll('@SRC@', `https://github.com/yaroslavvb/orbiflow/blob/${commit}/src/`).replaceAll('@COMMIT@', commit) : ''));
let out = '', last = 0;
for (const m of html.matchAll(/<(script|style|pre|code|textarea)\b[\s\S]*?<\/\1>/gi)) { out += typeset(html.slice(last, m.index)) + m[0]; last = m.index + m[0].length; }
out += typeset(html.slice(last));

// the program's own step, as it is run: the lines between "// step:" and "// :step", less their indent
const engine = fs.readFileSync(path.join(HERE, 'engine.js'), 'utf8'), step = /\n {2}\/\/ step:\n([\s\S]*?)\n {2}\/\/ :step\n/.exec(engine);
if (!step) throw new Error('engine.js does not say where its step is');
const lines = step[1].split('\n').map((l) => l.replace(/^ {2}/, '')).filter((l) => !/note\(/.test(l));
const listing = lines.map((l) => { const at = l.search(/\s+\/\/ /); return at < 0 ? escape(l) : `${escape(l.slice(0, at))}<span class="note">  ${escape(l.slice(at).trim())}</span>`; }).join('\n');
out = out.replace('<!-- code:step -->', () => listing).replace('@LINES@', String(Math.round(engine.trimEnd().split('\n').length / 10) * 10));
out = out.replace('<!-- style -->', () => `<style>\n${fs.readFileSync(path.join(HERE, 'page.css'), 'utf8')}</style>`);

const how = { bundle: true, target: ['es2021'], write: false, charset: 'utf8', legalComments: 'none', logLevel: 'silent', minifySyntax: true, minifyWhitespace: true, absWorkingDir: ROOT };
const worker = esbuild.buildSync({ ...how, entryPoints: [path.join(HERE, 'worker.js')], format: 'iife' }).outputFiles[0].text;
const inside = { name: 'worker-inside', setup(b) { b.onLoad({ filter: /make-worker\.js$/ }, () => ({ loader: 'js', contents: `let url; export const makeWorker = () => new Worker(url ??= URL.createObjectURL(new Blob([${JSON.stringify(worker)}], { type: 'text/javascript' })));` })); } };
const bundle = await esbuild.build({ ...how, entryPoints: [path.join(HERE, 'figs', 'main.js')], format: 'iife', plugins: [inside] }), js = bundle.outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1');
out = out.replace('<!-- figures -->', () => `<script>\n${js}</script>`);
if (/<!-- (style|figures|code:step|orbiflow) -->/.test(out)) throw new Error('something was not put in');

const asks = [...out.replace(/<script>[\s\S]*?<\/script>/g, '').matchAll(/\b(?:src|href|poster)="([^"#][^"]*)"/g)].map((m) => m[1]).filter((u) => !/^(https:\/\/|data:|assets\/|media\/)/.test(u));
if (asks.length) throw new Error(`the page asks for ${asks.join(', ')}`);
fs.writeFileSync(OUT, out.replace(/^(<!doctype html>\n?)/i, `$1<!-- Built from code/page.src.html by code/build.mjs. Edit the source, not this file. -->\n`));
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${count} formulas, figures ${(js.length / 1024).toFixed(0)} kB, ${(Buffer.byteLength(out) / 1024).toFixed(0)} kB in all, for commit ${commit}`);
