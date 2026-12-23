#!/usr/bin/env node
// clocks-sweep.mjs [page file] [out dir] [--catalogue] [--only=text] [--paced] [--spec=file.json] [--shots] [--cpu-throttle=factor] [--runs=n]
//
// The Clocks print over every surface of the catalogue and every chart it has, at rest and under the hand. By
// hand, before a change to the Clocks ships (headless Chrome on a real GPU: the mini); not part of the checks.
//
// His notes of Fri 11 Dec 2026 that this stands for: 11:54, on the globe of 2∗, "when I'm scrolling things are
// appearing and disappearing"; 12:04, on 24∞, "I'm seeing a lot of ghosting ... This kind of thing should be caught
// automatically"; 12:04, on 23∞, "The rim is blinking weirdly, but this is not showing up in [the] Ghosts"; 11:48,
// on 3333 on his phone, "visible jerkiness"; 15:15, on 433 in the half plane under Play, "at 4x speed things are
// rapidly appearing in the bottom"; 15:15, "The clocks animation for OOO, it's obviously broken". And
// DESIGN_PRINCIPLES.md, 1: the cases come from the page's own lists.
//
// For each case:
//   at rest      every copy the picture has room for is drawn (scrolls or dots), with no error
//   a fast drag  (STEP_FAST css pixels a frame) the scrolls go through the picture's shutter where the chart has one
//                (the pane's blur is on, and the scrolls are in the pane's own picture); the page's meter counts no
//                ghosts; no copy comes or goes at once (the view's own audit, and the page's meter of pops)
//   a slow drag  (STEP_SLOW) no copy comes or goes at once; how long a frame's drawing takes
//   let go       the sharp picture is back on the Clocks' own canvas
//   Play         (the cases that name a pace) the page carries the picture along a generator's line at that pace:
//                no ghosts, no copy comes or goes at once, and the sharp picture is back when it stops
// A line for each case, and at the end how many failed. --shots keeps a still from the middle of the fast drag.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { euclidChartsFor } from '../src/euclid-chart.js';
const CHROME = resolveChromeBin();
if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), rest = args.filter((a) => !a.startsWith('--'));
const flag = (name) => { const f = flags.find((a) => a === '--' + name || a.startsWith('--' + name + '=')); return f ? (f.includes('=') ? f.slice(f.indexOf('=') + 1) : true) : null; };
const [file = path.join(here, '..', 'docs', 'index.html'), outDir = path.join(os.tmpdir(), 'clocks-sweep')] = rest;
const STEP_FAST = 26, STEP_SLOW = 2.5;

// The charts each kind of surface has (the page's own lists: chart.js, sphere-chart.js, euclid-chart.js).
const CHARTS = { H: ['disc', 'uhp', 'klein', 'band'], S: ['globe', 'stereo', 'peirce', 'lee', 'mercator'], wallpaper: euclidChartsFor('wallpaper'), frieze: euclidChartsFor('frieze'), rosette: euclidChartsFor('rosette') };
// Where the Clocks go through a shutter: the pane's own for a picture drawn in two dimensions (disc.js: the hyperbolic
// charts, the flat plane, a frieze's ring), and theirs on the sphere (clocks-shutter-gl.js: the globe and the
// stereographic chart as the sphere turns; Peirce's square, whose drag turns the sphere, has none).
const SHUTTER = new Set(['H:disc', 'H:uhp', 'H:klein', 'H:band', 'wallpaper:plane', 'frieze:plane', 'rosette:plane', 'frieze:ring', 'S:globe', 'S:stereo']);
const nameOf = (sig, chart) => (sig + '-' + chart).replace(/\*/g, 's').replace(/[.,|]/g, '_');

let cases = [];
const add = (sig, sub, chart, extra = {}) => cases.push({ name: nameOf(sig, chart), sig, sub, chart, hash: `k=${sig}&print=clocks&marks=0&chart=${chart}${extra.tc ? '&tc=' + extra.tc : ''}`, ...extra });
if (flag('spec')) cases = JSON.parse(fs.readFileSync(flag('spec'), 'utf8'));
else if (flag('catalogue')) {
  // every entry of the catalogue, in every chart of its kind
  const data = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'famous-orbifolds.json'), 'utf8'));
  for (const e of data.entries) {
    if (e.kind === 'bad') continue;
    const sub = e.kind === 'S' ? 'S' : e.kind === 'E_wallpaper' ? 'wallpaper' : e.kind === 'E_frieze' ? 'frieze' : e.kind === 'E_rosette' ? 'rosette' : 'H';
    for (const chart of CHARTS[sub]) add(e.ascii, sub, chart, { restOnly: true });
  }
  // (and the surfaces he had before him when he spoke, with the rosettes, which the catalogue names by a rule)
  for (const sig of ['2*', '4.', '*4.', '1.', '2.', '*6.', '*7.', '.14.']) for (const chart of CHARTS[sig.endsWith('.') ? 'rosette' : 'S']) add(sig, sig.endsWith('.') ? 'rosette' : 'S', chart, { restOnly: true });
} else {
  // his own cases, and one of each kind of chart, each under the hand
  add('24i', 'H', 'disc'); add('23i', 'H', 'disc'); add('3333', 'H', 'disc', { w: 443, h: 771, dsf: 2 }); add('*237', 'H', 'disc', { tc: 't2.1.1.1' });
  add('3333', 'H', 'uhp'); add('*237', 'H', 'klein');
  add('2*', 'S', 'globe'); add('*532', 'S', 'globe'); add('2*', 'S', 'stereo'); add('332', 'S', 'peirce');
  add('*632', 'wallpaper', 'plane', { tc: 'c2.0.1.0_t2.1.0.1' }); add('4*2', 'wallpaper', 'plane'); add('632', 'wallpaper', 'proj'); add('*442', 'wallpaper', 'riemann');
  add('ii', 'frieze', 'ring'); add('2*i', 'frieze', 'plane');
  add('4.', 'rosette', 'plane'); add('*4.', 'rosette', 'riemann'); add('4.', 'rosette', 'riemann');
  // what he had before him in the afternoon (15:13 to 15:16, on his iPad), and Play in each kind of chart
  cases.push({ name: '433-uhp-play', sig: '433', sub: 'H', chart: 'uhp', w: 1376, h: 900, dsf: 2, play: 5.28, hash: 'k=433&p=012&c=&chart=uhp&print=clocks&tc=c3.0.1_t3.0.1&v=0_-1.819493532_0.2293464201_1.2747382732' });
  cases.push({ name: 'ooo-uhp-play', sig: 'ooo', sub: 'H', chart: 'uhp', w: 1376, h: 900, play: 4, hash: 'k=ooo&p=aAd.bBe.cCf.def&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/3.6_0_0/3.6_0_0/3.6_0_0&chart=uhp&print=clocks&v=3_1.1291680568_1.7090919958_-1.8731586959' });
  add('ooo', 'H', 'disc', { play: 4 }); add('*642', 'H', 'disc', { play: 4 }); add('*237', 'H', 'klein', { play: 4, name: 's237-klein-play' });
  add('532', 'S', 'globe', { play: 4 }); add('*632', 'wallpaper', 'plane', { play: 4, name: 's632-plane-play' }); add('ii', 'frieze', 'ring', { play: 4, name: 'ii-ring-play' });
}
if (flag('paced')) cases = cases.filter((c) => c.play > 0);
const only = flag('only');
if (only) cases = cases.filter((c) => c.name.includes(only) || c.hash.includes(only));
const throttle = Math.max(0, Number(flag('cpu-throttle')) || 0);
const runs = Math.max(1, Math.round(Number(flag('runs')) || 1));
if (runs > 1) { const baseCases = cases.slice(); cases = []; for (let r = 1; r <= runs; r++) for (const c of baseCases) cases.push({ ...c, name: `${c.name}#${r}` }); }

fs.mkdirSync(outDir, { recursive: true });
const { server, origin } = await servePage(fs.readFileSync(file));
const base = `${origin}/${path.basename(file)}`;
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--use-angle=metal'] });
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(1))));
let failed = 0;
const lines = [];
for (const s of cases) {
  const ctx = await browser.newContext({ viewport: { width: s.w || 1100, height: s.h || 800 }, deviceScaleFactor: s.dsf || 1, colorScheme: 'dark' });
  const page = await ctx.newPage(), errs = [], bad = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
  try {
    await page.goto(base + '#' + s.hash, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.clocks && window.orbiflow.state, null, { timeout: 30000 });
    await page.waitForFunction(() => window.orbiflow.clocks().on, null, { timeout: 8000 }).catch(() => null);
    let cdp = null;
    if (throttle > 1 && !s.play) {
      cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    }
    await page.waitForTimeout(900);
    const at = await page.evaluate(() => { const st = window.orbiflow.state(), c = window.orbiflow.clocks(), row = document.querySelector('#print-menu .print-opt[data-print="clocks"]'); return { print: st.print, sig: st.sig, on: c.on, copies: c.copies || 0, drawn: c.drawn || 0, dots: c.dots || 0, ms: c.ms || 0, problem: c.problem || '', kind: c.kind, offered: !!row && !row.hidden }; });
    // (a surface whose list has no Clocks, a rosette of more than twelve symmetries or a bad orbifold: the page shows
    // another print, and that is as it should be; one whose list has them and that shows another print is not)
    if (at.print !== 'clocks' && !at.offered) { lines.push(`ok   ${s.name}: the Clocks are not in this surface's list (it shows ${at.print})`); console.log(lines[lines.length - 1]); await ctx.close(); continue; }
    if (at.print !== 'clocks') bad.push(`the print is ${at.print}`);
    else if (!at.on) bad.push('the Clocks are not up');
    else if (at.problem) bad.push(`"${at.problem}"`);
    else if (!(at.drawn + at.dots > 0)) bad.push(`nothing drawn of ${at.copies} copies`);
    let line = `${s.name}: at rest ${at.drawn} scrolls and ${at.dots} dots of ${at.copies} copies, ${at.ms.toFixed(1)} ms`;
    if (!s.restOnly && !bad.length) {
      const box = await (await page.$('#stage2')).boundingBox();
      // (the hand comes down off the middle, where a rosette can be turned, and stays in the inner part of the
      // picture, where a hyperbolic picture can still be carried a step)
      const small = Math.min(box.width, box.height), cx = box.x + box.width / 2 - 0.12 * small, cy = box.y + box.height / 2 - 0.1 * small;
      // (what each frame of a drag says: the Clocks' own state, the pane's blur, the page's meters)
      const read = () => page.evaluate(() => { const c = window.orbiflow.clocks(), b = window.orbiflow.motion.blurInfo() || {}, f = window.orbiflow.fidelity.get(), face = (window.orbiflow.fidelity.mark() || {}).ghostText || ''; return { ms: c.ms || 0, parts: c.parts || [0, 0, 0], baked: !!c.baked, own: c.shutter === 'own', pops: c.pops || 0, lost: c.lost || 0, blur: !!b.blurActive, ghosts: parseInt(face, 10) || 0, fpops: f.pops || 0, drawn: (c.drawn || 0) + (c.dots || 0) }; });
      // (what the page's meter of pops last counted, each by its kind and how far over its bound it was)
      const popsSaid = (n) => page.evaluate(({ n }) => { const f = window.orbiflow.fidelity.get(); return (f.events || f.popEvents || []).slice(-n).map((e) => `${e.kind}${e.channel ? ':' + e.channel : ''} ${+e.score} over ${+e.thresh}${e.renderPathFrom || e.renderPathTo ? ` ${e.renderPathFrom || '-'}>${e.renderPathTo || '-'}` : ''}`).join(', '); }, { n }).catch(() => '');
      const drag = async (step, frames, shot) => {
        const before = await read(), seen = [];
        // (to and fro: as many steps one way as keep the hand within a third of the picture's lesser side)
        const per = Math.max(3, Math.min(14, Math.floor((0.33 * small) / step)));
        await page.mouse.move(cx, cy); await page.mouse.down();
        for (let i = 1; i <= frames; i++) {
          // (to and fro along a slanted line, so that the picture is under way all the while and stays near where it began)
          const leg = Math.floor((i - 1) / per), k = (i - 1) % per + 1, off = leg % 2 ? per - k : k;
          await page.mouse.move(cx + step * off * 0.86, cy + step * off * 0.5);
          await frame(page);
          seen.push(await read());
          if (shot && i === Math.floor(frames / 2)) await (await page.$('#stage2')).screenshot({ path: path.join(outDir, s.name + '-' + shot + '.png') });
        }
        await page.mouse.up();
        const after = await read(), sort = (a) => a.slice().sort((x, y) => x - y), q = (a, p) => sort(a)[Math.min(a.length - 1, Math.floor(p * a.length))];
        const ms = seen.map((x) => x.ms), slowest = seen.reduce((a, x) => (x.ms > a.ms ? x : a), seen[0]);
        return { worst: slowest.parts.map((v) => v.toFixed(1)).join(' / '), frames: seen.length, blurred: seen.filter((x) => x.blur).length, baked: seen.filter((x) => x.baked).length, pops: after.pops - before.pops, lost: after.lost - before.lost, fpops: after.fpops - before.fpops, ghosts: after.ghosts - before.ghosts, med: q(ms, 0.5), p95: q(ms, 0.95), least: Math.min(...seen.map((x) => x.drawn)) };
      };
      await page.evaluate(() => window.orbiflow.fidelity.reset());
      const fast = await drag(STEP_FAST, 42, flag('shots') ? 'fast' : null);
      // (let go, the picture runs on a while by itself: the sharp picture is due when it has come to rest)
      await page.waitForFunction(() => !window.orbiflow.clocks().baked, null, { timeout: 5000 }).catch(() => null);
      await page.waitForTimeout(700);
      const back = await read();
      await page.evaluate(() => window.orbiflow.fidelity.reset());
      const slow = await drag(STEP_SLOW, 56, null);
      const slowPops = slow.fpops > 0 ? await popsSaid(slow.fpops) : '';
      const shutter = SHUTTER.has(s.sub + ':' + s.chart);
      line += `; fast drag: ${fast.blurred} of ${fast.frames} frames through the shutter (${fast.baked} with the scrolls in the pane's picture), ${fast.ghosts} ghosts, ${fast.pops} copies came or went and ${fast.fpops} pops on the meter, ${fast.med.toFixed(1)} ms (95th: ${fast.p95.toFixed(1)}; the slowest frame: ${fast.worst} ms finding the copies / their places / drawing); slow drag: ${slow.pops} copies and ${slow.fpops} pops, ${slow.med.toFixed(1)} ms (95th: ${slow.p95.toFixed(1)})${fast.lost + slow.lost ? `; ${fast.lost + slow.lost} walks could not be laid over one another` : ''}; let go: ${back.baked ? 'still in the pane\'s picture' : 'sharp again'}`;
      if (shutter && fast.blurred < 0.8 * fast.frames) bad.push(`the shutter was on in ${fast.blurred} of ${fast.frames} fast frames`);
      if (shutter && fast.baked < 0.8 * fast.frames) bad.push(`the scrolls were in the pane's picture in ${fast.baked} of ${fast.frames} fast frames`);
      if (shutter && fast.ghosts > 2) bad.push(`${fast.ghosts} ghosts counted in the fast drag`);
      if (!shutter) line += ' (no shutter in this chart)';
      if (fast.pops + slow.pops > 0) bad.push(`${fast.pops + slow.pops} copies came or went at once`);
      if (slow.fpops > 0) bad.push(`${slow.fpops} pops on the page's meter in the slow drag (${slowPops})`);
      if (back.baked) bad.push('the sharp picture did not come back');
      if (!(fast.least > 0) || !(slow.least > 0)) bad.push('a frame of the drag drew nothing');
      // -- Play: the page itself carries the picture along a generator's line
      if (s.play) {
        await page.waitForFunction(() => !window.orbiflow.clocks().baked, null, { timeout: 5000 }).catch(() => null);
        await page.waitForTimeout(400);
        if (throttle > 1 && !cdp) {
          cdp = await ctx.newCDPSession(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
        }
        const going = await page.evaluate((rate) => { const was = window.orbiflow.path.get(); window.orbiflow.path.set({ rate, dir: was.dir }); return !!window.orbiflow.goOn(true); }, s.play);
        if (!going) { line += '; Play: none to be had here'; bad.push('Play did not start'); }
        else {
          await page.waitForTimeout(700);
          await page.evaluate(() => window.orbiflow.fidelity.reset());
          const before = await read(), seen = [];
          for (let i = 0; i < 150; i++) {
            await frame(page);
            seen.push(await read());
            if (flag('shots') && i === 75) await (await page.$('#stage2')).screenshot({ path: path.join(outDir, s.name + '-play.png') });
          }
          const after = await read();
          const playPops = after.fpops - before.fpops > 0 ? await popsSaid(after.fpops - before.fpops) : '';
          await page.evaluate(() => window.orbiflow.goOn(false));
          await page.waitForFunction(() => !window.orbiflow.clocks().baked, null, { timeout: 5000 }).catch(() => null);
          await page.waitForTimeout(500);
          const still = await read();
          const pl = { frames: seen.length, blurred: seen.filter((x) => x.blur).length, pops: after.pops - before.pops, lost: after.lost - before.lost, fpops: after.fpops - before.fpops, ghosts: after.ghosts - before.ghosts, least: Math.min(...seen.map((x) => x.drawn)), most: Math.max(...seen.map((x) => x.drawn)), ms: seen.map((x) => x.ms).sort((a, b) => a - b)[Math.floor(0.95 * seen.length)] };
          line += `; Play at ×${s.play}: ${pl.blurred} of ${pl.frames} frames through the shutter, ${pl.ghosts} ghosts, ${pl.pops} copies came or went and ${pl.fpops} pops on the meter, ${pl.least} to ${pl.most} things drawn, ${pl.ms.toFixed(1)} ms at the 95th${pl.lost ? `, ${pl.lost} walks could not be laid over one another` : ''}; stopped: ${still.baked ? 'still in the pane\'s picture' : 'sharp again'}`;
          if (pl.ghosts > 2) bad.push(`${pl.ghosts} ghosts counted under Play`);
          if (pl.pops > 0) bad.push(`${pl.pops} copies came or went at once under Play`);
          if (pl.fpops > 0) bad.push(`${pl.fpops} pops on the page's meter under Play (${playPops})`);
          if (still.baked) bad.push('the sharp picture did not come back after Play');
          if (!(pl.least > 0)) bad.push('a frame of Play drew nothing');
        }
      }
    }
    if (errs.length) bad.push('errors: ' + errs.slice(0, 2).join(' | '));
    if (bad.length) failed++;
    lines.push((bad.length ? 'FAIL ' : 'ok   ') + line + (bad.length ? ' — ' + bad.join('; ') : ''));
    console.log(lines[lines.length - 1]);
  } catch (e) { failed++; console.log(`FAIL ${s.name}: ${String(e.message || e).slice(0, 200)}; errors: ${errs.join(' | ')}`); }
  await ctx.close();
}
await browser.close(); server.close();
console.log(`${cases.length - failed} of ${cases.length} cases as they should be${failed ? `; ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
