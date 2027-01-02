#!/usr/bin/env node
// The bench: stills of the patterns, and how far each is from its own mirror image. Runs in Playwright's Chromium.
//
//   node pattern-lab/bench.mjs sheet --out dir [--sigs 632,*632] [--patterns snub,bent] [--px 300] [--knobs '{"stir":0}']
//   node pattern-lab/bench.mjs score --out file.json [--sigs …] [--patterns …]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runEsbuild } from '../tools/lib/esbuild.mjs';
import { loadPlaywright } from '../tools/lib/playwright.mjs';

const { values: v, positionals: [what = 'sheet'] } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(['out', 'sigs', 'patterns', 'px', 'knobs', 'chart', 'zoom', 'ratio'].map((k) => [k, { type: 'string' }])),
});
export async function bench({ ratio = 2 } = {}) {
  const js = (await runEsbuild([join(import.meta.dirname, 'still.js'), '--bundle', '--format=esm', '--target=es2022'])).stdout;
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ deviceScaleFactor: ratio, viewport: { width: 900, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setContent('<!doctype html><body style="margin:0"><canvas style="display:block;width:300px;height:300px"></canvas>');
  await page.addScriptTag({ content: js, type: 'module' });
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  return { page, browser, errors };
}
/**
 * How far a pattern is from its mirror image: 0 where some mirror or glide lays it on itself, 1 where the best that one
 * can do is no better than chance. Both pictures are seen from places that such a motion would bring to each other.
 */
export function apart(looks) {
  const spokes = 180, rings = looks[0].length / 3 / spokes, n = looks[0].length;
  const weight = Array.from({ length: rings }, (_, i) => i + 1), all = spokes * 3 * weight.reduce((a, b) => a + b);
  let best = Infinity, sum = 0, count = 0;
  for (let p = 0; p < looks.length; p++)
    for (let q = p; q < looks.length; q++)
      for (let k = 0; k < spokes; k++) {
        let d = 0;
        for (let i = 0; i < rings; i++) {
          let ring = 0;
          for (let j = 0; j < spokes; j += 2) {
            const a = 3 * (i * spokes + j), b = 3 * (i * spokes + ((k - j + 2 * spokes) % spokes));
            ring += Math.abs(looks[p][a] - looks[q][b]) + Math.abs(looks[p][a + 1] - looks[q][b + 1]) + Math.abs(looks[p][a + 2] - looks[q][b + 2]);
          }
          d += 2 * ring * weight[i];
          if (d > 1e9) break;
        }
        d /= all; sum += d; count++;
        if (d < best) best = d;
      }
  return { score: n ? best / Math.max(1e-6, sum / count) : 0, best, mean: sum / count };
}
if (process.argv[1] === import.meta.filename) {
  const { page, browser, errors } = await bench({ ratio: +(v.ratio ?? 1) });
  const knobs = JSON.parse(v.knobs ?? '{}');
  const sigs = (v.sigs ?? '632,*632,4*2,532,237,oo').split(',');
  const names = v.patterns?.split(',') ?? (await page.evaluate(() => lab.patterns.map((p) => p.id)));
  if (what === 'sheet') {
    mkdirSync(v.out, { recursive: true });
    for (const print of names) for (const sig of sigs) {
      try {
        const url = await page.evaluate((o) => lab.show(o), { sig, print, knobs, width: +(v.px ?? 300), height: +(v.px ?? 300), chart: v.chart, zoom: +(v.zoom ?? 1) });
        writeFileSync(join(v.out, `${print}--${sig.replaceAll('*', 's')}.png`), Buffer.from(url.split(',')[1], 'base64'));
      } catch (e) { console.log(print, sig, String(e.message).slice(0, 700)); }
    }
  } else {
    const table = {};
    for (const print of names) for (const sig of sigs) {
      const looks = await page.evaluate(({ sig, print, knobs }) => {
        // Several copies have to be in sight, or a place in the middle of a large even piece passes for a mirror.
        lab.show({ sig, print, knobs, chart: lab.round(sig) ? 'stereo' : undefined, width: 300, height: 300 });
        const most = lab.round(sig) ? 1.9 : lab.flat(sig) ? 5 : 2.6;
        const across = Math.min(most, Math.max(0.8, 3 * Math.sqrt(lab.area() / Math.PI), 2.3 * lab.reach()));
        return lab.places(sig, knobs).slice(0, 10).map((m) => lab.look(m, 640, across));
      }, { sig, print, knobs });
      (table[print] ??= {})[sig] = +apart(looks).score.toFixed(3);
    }
    console.table(table);
    if (v.out) writeFileSync(v.out, JSON.stringify(table, null, 1) + '\n');
  }
  if (errors.length) console.log('ERRORS', [...new Set(errors)].slice(0, 6).join('\n').slice(0, 3000));
  await browser.close();
}
