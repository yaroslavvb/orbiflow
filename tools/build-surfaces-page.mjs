#!/usr/bin/env node
// build-surfaces-page.mjs: docs/surfaces/index.html, "Surfaces in Orbiflow": every drawing of a surface that the app has (src/surface-views.js), each a link to it in the app, with its story (cards/models-*.json).
//
//   node tools/build-surfaces-page.mjs           writes the page
//   node tools/build-surfaces-page.mjs --check   says whether it is the one of these sources, and writes nothing (test/surfaces-page.test.js asks the same)
//
// After a change of a drawing, its name, its surfaces or its story: npm run build, then this. After a new drawing, or another look of one, its pictures between the two: node tools/surface-pictures.mjs (--only <id>), which needs a browser.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawings, PARTS } from './lib/surfaces-data.mjs';
import { html } from './lib/surfaces-page.mjs';

export const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'surfaces');
export const pageNow = () => html({ parts: PARTS, drawings: drawings() });
/** What the folder of pictures lacks, and what it has too many of. */
export function pictures() {
  const want = new Set(drawings().map((d) => `${d.id}.webp`)), out = { lacking: [], left: [] };
  for (const theme of ['dark', 'light']) {
    const has = new Set(fs.readdirSync(path.join(PAGE, 'img', theme)));
    out.lacking.push(...[...want].filter((f) => !has.has(f)).map((f) => `${theme}/${f}`)); out.left.push(...[...has].filter((f) => !want.has(f)).map((f) => `${theme}/${f}`));
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(PAGE, 'index.html'), now = pageNow(), { lacking, left } = pictures();
  if (lacking.length) console.error(`no picture yet: ${lacking.join(' ')} (node tools/surface-pictures.mjs)`);
  if (left.length) console.error(`a picture of nothing on the page: ${left.join(' ')}`);
  const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === now;
  if (process.argv.includes('--check')) console.log(same ? 'docs/surfaces/index.html is current' : 'docs/surfaces/index.html is not the page of these sources: node tools/build-surfaces-page.mjs');
  else { fs.writeFileSync(file, now); console.log(`docs/surfaces/index.html: ${drawings().length} drawings, ${(Buffer.byteLength(now) / 1024).toFixed(0)} kB`); }
  if (lacking.length || left.length || (process.argv.includes('--check') && !same)) process.exitCode = 1;
}
