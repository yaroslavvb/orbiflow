// node tools/turning-ball/build.mjs — one portable file, including the app's gesture helpers.
import { readFileSync, writeFileSync } from 'node:fs';
import { runEsbuild } from '../lib/esbuild.mjs';
const { stdout } = await runEsbuild(['tools/turning-ball/ball.js', '--bundle', '--format=iife', '--minify']);
const html = readFileSync(new URL('ball.html', import.meta.url), 'utf8').replace('/* BALL */', () => stdout.trim());
writeFileSync(new URL('../../docs/turning-ball.html', import.meta.url), html);
