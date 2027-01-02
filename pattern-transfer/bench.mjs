#!/usr/bin/env node
// Stills of the patterns on any surfaces, each with a sheet of all.
//
//   node pattern-transfer/bench.mjs --out dir [--sigs 632,237] [--prints a,b] [--px 300] [--knobs '{"finer":2,"net":1}'] [--zoom 1]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runEsbuild } from '../tools/lib/esbuild.mjs';
import { loadPlaywright } from '../tools/lib/playwright.mjs';

const { values: v } = parseArgs({ options: Object.fromEntries(['out', 'sigs', 'prints', 'px', 'knobs', 'chart', 'zoom', 'ratio'].map((k) => [k, { type: 'string' }])) });
const js = (await runEsbuild([join(import.meta.dirname, 'still.js'), '--bundle', '--format=esm', '--target=es2022'])).stdout;
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ deviceScaleFactor: +(v.ratio ?? 1), viewport: { width: 900, height: 900 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.setContent('<!doctype html><body style="margin:0"><canvas style="display:block;width:300px;height:300px"></canvas>');
await page.addScriptTag({ content: js, type: 'module' });
await page.waitForFunction(() => window.ready, null, { timeout: 30000 }).catch(() => {});
if (errors.length) { console.log('ERRORS', errors.join('\n').slice(0, 3000)); await browser.close(); process.exit(1); }
mkdirSync(v.out, { recursive: true });
const px = +(v.px ?? 300), names = v.prints?.split(',') ?? (await page.evaluate(() => lab.prints)), sigs = (v.sigs ?? '632,*632,442,532,237,*642,oo,xx').split(','), rows = [];
for (const print of names) for (const sig of sigs) {
  try {
    const { url, ms } = await page.evaluate((o) => lab.show(o), { sig, print, width: px, height: px, chart: v.chart, zoom: +(v.zoom ?? 1), knobs: JSON.parse(v.knobs ?? '{}') });
    rows.push({ print, sig, url }); console.log(print, sig, ms.toFixed(0) + ' ms');
    writeFileSync(join(v.out, `${print}--${sig.replaceAll('*', 's')}.png`), Buffer.from(url.split(',')[1], 'base64'));
  } catch (e) { console.log(print, sig, 'FAILED', String(e.message).slice(0, 900)); }
}
// The sheet: a row for each pattern.
const sheet = await browser.newPage({ viewport: { width: sigs.length * (px + 6) + 6, height: 400 } });
await sheet.setContent(`<body style="margin:6px;background:#888;font:12px sans-serif;color:#fff;display:grid;gap:6px;grid-template-columns:repeat(${sigs.length},${px}px)">${names.flatMap((p) => sigs.map((s) => { const r = rows.find((r) => r.print === p && r.sig === s); return `<div>${p} ${s}<br>${r ? `<img width=${px} src="${r.url}">` : 'failed'}</div>`; })).join('')}`);
await sheet.screenshot({ path: join(v.out, 'sheet.png'), fullPage: true });
if (errors.length) console.log('ERRORS', [...new Set(errors)].slice(0, 5).join('\n').slice(0, 3000));
await browser.close();
