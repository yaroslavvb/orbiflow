#!/usr/bin/env node
// Bundle the page into one HTML file, with its stills beside it. It asks nobody for anything.
//
//   node pattern-transfer/build.mjs [--out file]     docs/pattern-transfer/index.html when none is given
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runEsbuild } from '../tools/lib/esbuild.mjs';

const here = import.meta.dirname, root = dirname(here);
const bundle = async (file, ...more) =>
  (await runEsbuild([join(here, file), '--bundle', '--minify', '--target=es2022,safari16.4,chrome111', '--legal-comments=none', '--charset=utf8', '--log-level=warning', ...more])).stdout.trim();
function revision() {
  const git = (...args) => { try { return execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  return (git('rev-parse', '--short=8', 'HEAD') || 'dev') + (git('status', '--porcelain', '--', 'pattern-transfer', 'pattern-lab/stand.js', 'pattern-lab/sites.js', 'mini') ? '@dirty' : '');
}
export async function build() {
  const js = (await bundle('main.js', '--format=esm', '--loader:.css=empty')).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const html = readFileSync(join(here, 'page.html'), 'utf8').replace('/* CSS */', () => '').replace('/* JS */', () => js).replaceAll('__BUILD__', revision());
  const asks = html.match(/\b(?:fetch|importScripts|sendBeacon|XMLHttpRequest|WebSocket|EventSource)\s*\(/g);
  if (asks) throw Error('The page may not ask for anything: ' + asks.join(', '));
  const css = await bundle('style.css');
  return html.replace('<style></style>', () => `<style>${css}</style>`);
}
if (process.argv[1] === import.meta.filename) {
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  const out = resolve(values.out ?? join(root, 'docs/pattern-transfer/index.html'));
  mkdirSync(dirname(out), { recursive: true });
  const html = await build();
  writeFileSync(out, html);
  console.log(out, (html.length / 1024).toFixed(0) + ' kB, build', revision());
}
