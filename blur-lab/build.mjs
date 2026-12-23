#!/usr/bin/env node
// Bundle the lab into one HTML file that asks nobody for anything, but for the service worker of Orbiflow beside it.
//
//   node blur-lab/build.mjs [--out file]      the file is docs/motion-blur-lab/index.html when none is given
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { runEsbuild } from '../tools/lib/esbuild.mjs';

const here = import.meta.dirname;
const root = dirname(here);
const small = ['--bundle', '--minify', '--target=es2022,safari16.4,chrome111', '--supported:nesting=false'];
const quiet = ['--legal-comments=none', '--charset=utf8', '--log-level=warning'];
const bundle = async (file, ...more) =>
  (await runEsbuild([join(here, file), ...small, ...quiet, ...more])).stdout.trim();

/** The commit that the page is made from, and whether the tree held more than that. */
function revision() {
  const how = { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
  const git = (...args) => {
    try {
      return execFileSync('git', ['--no-optional-locks', ...args], how).trim();
    } catch {
      return '';
    }
  };
  const changed = git('status', '--porcelain', '--', 'blur-lab', 'mini', 'src');
  return (git('rev-parse', '--short=8', 'HEAD') || 'dev') + (changed ? '@dirty' : '');
}

// Where a link may lead, and the names of a language. Anything else in the page would be a request.
const known = [
  'http://www.w3.org/2000/svg',
  'https://yaroslavvb.github.io/orbiflow/',
  'https://spacesheep.dev/@yaroslavvb/orbiflow',
];
// For 120 Hz on an iPad the page looks at the headers that it came with itself, before it is loaded another time.
const itself = /\bfetch\([\w$]+,\{method:"HEAD",cache:"no-cache"\}\)/;
export function outside(page) {
  const html = page.replace(itself, '');
  const found = html.match(/\b(?:https?:)?\/\/[\w.-]+\.\w+[^\s"'`\\)<>]*/g) ?? [];
  const asks = html.match(/\b(?:fetch|importScripts|sendBeacon|XMLHttpRequest|WebSocket|EventSource)\s*\(/g) ?? [];
  const loads = html.match(/<(?:script|link|img|iframe)\b[^>]*\b(?:src|href)\s*=\s*["']?(?!data:)[^"'>]+/g) ?? [];
  return [...found.filter((at) => !known.some((k) => at.startsWith(k))), ...asks, ...loads];
}

export async function build() {
  const [css, js] = await Promise.all([bundle('style.css'), bundle('main.js', '--format=esm')]);
  const html = readFileSync(join(here, 'page.html'), 'utf8')
    .replace('/* CSS */', () => css.replace(/<\/style/gi, '<\\/style'))
    .replace('/* JS */', () => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'))
    .replaceAll('__BUILD__', revision());
  const bad = outside(html);
  if (bad.length) throw Error('The page may not ask for ' + [...new Set(bad)].join(', '));
  return html;
}

if (process.argv[1] === import.meta.filename) {
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  const file = resolve(values.out ?? join(root, 'docs/motion-blur-lab/index.html'));
  const html = await build();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  const kb = (n) => (n / 1024).toFixed(1) + ' kB';
  const near = relative(root, file);
  console.log(near.startsWith('..') ? file : near, kb(Buffer.byteLength(html)) + ',', kb(gzipSync(html).length), 'gzipped, build', revision());
}
