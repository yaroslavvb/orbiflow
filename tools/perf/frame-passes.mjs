#!/usr/bin/env node
// frame-passes.mjs — Where a frame's time on the graphics card goes: each pass of a frame by its name, with what it costs;
// and two builds (or two settings of one) timed in turn on a machine that others use too.
//
//   node tools/perf/frame-passes.mjs --view 'k=3333&chart=uhp&print=jets&tc=t3.1.0.0' [--rest] [--passes 2]
//   node tools/perf/frame-passes.mjs --view <hash>[ --view <hash>] --against <other build's index.html> [--frames 110]
//        [--html docs/index.html] [--query 'tier=0'] [--against-query 'opt=fluid.inkTiles:0'] [--size 1872x1728,2722x1788]
//        [--hand strokes|sway|slow|rest] [--device ipad-chrome] [--card 'Apple GPU'] [--warm 170] [--rounds 14] [--block 24]
//
// The page stands at a device's size (tools/lib/devices.mjs) on a clock of its own (tools/lib/stepped-page.mjs), so
// every run goes through the same frames. `--size` gives the picture itself a size in device pixels, whatever the page's
// layout makes of the window.
//
// By passes: every draw of a frame is drawn twelve times over, each time in a render pass of its own, and waited for; what
// the passing to and fro takes by itself is taken off. A draw that blends is timed with nothing of it let through, and
// then drawn once as it is. The sum of the passes is not the frame's time: the card lays passes over each other.
//
// In turn: two figures, because other work on the machine only ever makes a frame longer. "At its best": the hand's
// round comes again every 36, 48 or 96 frames, and each frame of it is taken at the least it took in all the rounds (at
// rest, the least of twelve frames running). "Counted": a frame counts only when a fixed draw just before it and the one
// just after took about what that draw takes while nobody else has the card (`--slack 1.25`). Chrome's gl.finish() does
// not wait for the card, so each frame is ended by reading a pixel back.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { contextOf, pick } from '../lib/devices.mjs';
import { steppedInit } from '../lib/stepped-page.mjs';
import { startHtmlServer } from './stepped-cost.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The modules of the fluid that hold shaders, and what their names begin with in the list. */
const SHADERS = [
  ['ink:', 'fluid-gl-ink.js'], ['', 'fluid-shaders-sim.js'], ['', 'fluid-shaders-display.js'], ['zoom:', 'fluid-hyp-zoom-gl.js'], ['ezoom:', 'fluid-zoom-gl.js'],
  ['', 'fluid-bloom-gl.js'], ['', 'fluid-hold-gl.js'], ['cusp:', 'fluid-cusp-gl.js'], ['sph:', 'fluid-sphere-shaders.js'], ['sphzoom:', 'fluid-sphere-zoom-gl.js'],
];

/** [name, source] of every fragment shader the fluid's modules export, each source once. */
export async function shaderNames() {
  const out = new Map();
  const take = (pre, o) => { for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v.includes('void main') && !/_VS$/.test(k) && !out.has(v)) out.set(v, pre + k.replace(/_FS$/, '')); };
  for (const [pre, file] of SHADERS) {
    const m = await import(pathToFileURL(path.join(ROOT, 'src', file)).href);
    take(pre, m);
    for (const [k, v] of Object.entries(m)) if (v && typeof v === 'object' && /SHADERS$/.test(k)) take(pre, v);
  }
  return [...out].map(([v, k]) => [k, v]);
}

/** In the page: the fixed draw, and the passes of a frame one by one. Over steppedInit. */
export function measureInit() {
  const S = window.__step, P = WebGL2RenderingContext.prototype, mips = P.generateMipmap, one = new Uint8Array(4);
  let onMips = null;
  P.generateMipmap = function (t) { return onMips ? onMips(this, t) : mips.call(this, t); };
  let fixed = null;
  /** The fixed draw: what it takes says whether something else has the card just now. */
  S.probe = () => {
    if (!fixed) {
      const c = document.createElement('canvas'), n = S.gls.length, gl = c.getContext('webgl2');
      S.gls.length = n;                                  // (not one of the page's own)
      const shader = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}'));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;out vec4 o;void main(){vec2 z=gl_FragCoord.xy*.001;float a=0.;for(int i=0;i<60;i++){z=vec2(z.x*z.x-z.y*z.y,2.*z.x*z.y)*.9+.1;a+=dot(z,z);}o=vec4(a);}'));
      gl.linkProgram(prog);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 900, 900);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.useProgram(prog); gl.viewport(0, 0, 900, 900);
      fixed = () => { const a = S.real(); S.rawDraw.call(gl, gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); return S.real() - a; };
      for (let i = 0; i < 20; i++) fixed();
    }
    return fixed();
  };
  const spare = new Map();
  const spareOf = (gl) => {
    if (!spare.has(gl)) {
      const was = [gl.getParameter(gl.TEXTURE_BINDING_2D), gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)], t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1); gl.bindTexture(gl.TEXTURE_2D, was[0]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, was[1]);
      spare.set(gl, f);
    }
    return spare.get(gl);
  };
  const timed = (gl, times, draw) => {
    const aside = spareOf(gl), into = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    const wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, aside); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); gl.bindFramebuffer(gl.FRAMEBUFFER, into); };
    const over = (f) => { wait(); const a = S.real(); for (let k = 0; k < times; k++) { f(); gl.bindFramebuffer(gl.FRAMEBUFFER, aside); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, into); } wait(); return (S.real() - a) / times; };
    return over(draw) - over(() => {});
  };
  /** One frame taken apart: [name, width, height, ms, blended] for each of its draws. */
  S.passes = async (names, hand, times = 12) => {
    const rows = [], by = new Map(names.map(([n, s]) => [s, n]));
    S.onDraw = (gl, a) => {
      const src = S.sources.get(gl.getParameter(gl.CURRENT_PROGRAM)) || [], vp = gl.getParameter(gl.VIEWPORT), blended = gl.isEnabled(gl.BLEND);
      const name = src.map((s) => by.get(s)).find(Boolean) || '? ' + ((src[1] || '').match(/uniform \w+ (\w+)/g) || []).slice(0, 3).map((x) => x.split(' ')[2]).join(' ');
      const draw = () => S.rawDraw.apply(gl, a);
      if (!blended) { rows.push([name, vp[2], vp[3], timed(gl, times, draw), false]); return; }
      const how = [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map((q) => gl.getParameter(q)), colour = gl.getParameter(gl.BLEND_COLOR);
      gl.blendColor(0, 0, 0, 0); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE);
      timed(gl, 2, draw);                                // (another way to blend is another pipeline, which the card makes at its first draw)
      rows.push([name, vp[2], vp[3], timed(gl, times, draw), true]);
      gl.blendColor(...colour); gl.blendFuncSeparate(...how);
      draw();
    };
    onMips = (gl, t) => { rows.push(['(mipmaps)', 0, 0, timed(gl, times, () => mips.call(gl, t)), false]); };
    await S.frame(hand ? S.hand : null);
    S.onDraw = null; onMips = null;
    return rows;
  };
  /** `n` frames, the fixed draw before and after each: [script, card, draws, before, after, how many the hand had made]. Waits up to 2.5 s for a card that is free. */
  S.gated = async (n, hand, limit) => {
    const pause = () => new Promise((r) => { const c = new MessageChannel(), till = S.real() + 12; c.port1.onmessage = () => (S.real() < till ? c.port2.postMessage(0) : r()); c.port2.postMessage(0); });
    for (let free = 0, t0 = S.real(); free < 4 && S.real() - t0 < 2500;) { if (S.probe() <= limit) free++; else { free = 0; await pause(); } }
    await S.frame(hand ? S.hand : null);
    const out = [];
    for (let i = 1, a = S.probe(); i < n; i++) { const f = await S.frame(hand ? S.hand : null), b = S.probe(); out.push([f.script, f.gpu, f.draws, a, b, S.made]); a = b; }
    return out;
  };
}

const at = (list, q) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };
const ms = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');

async function main(argv) {
  const all = (n) => argv.flatMap((a, i) => (a === '--' + n ? [argv[i + 1]] : [])), opt = (n, d) => (all(n).length ? all(n).at(-1) : d), has = (n) => argv.includes('--' + n);
  const views = all('view');
  if (!views.length || has('help')) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 22).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); return; }
  const device = pick(opt('device', 'ipad-chrome'))[0], hand = has('rest') ? 'rest' : opt('hand', 'strokes'), warm = Number(opt('warm', 170)), card = opt('card', 'Apple GPU');
  const html = path.resolve(opt('html', path.join(ROOT, 'docs/index.html'))), against = opt('against', '') || (has('against-query') ? html : '');
  const servers = new Map(), { chromium } = await loadPlaywright();
  for (const f of new Set([html, against].filter(Boolean))) servers.set(f, await startHtmlServer(f));
  const browser = await chromium.launch({ headless: true, executablePath: resolveChromeBin(), args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const open = async (file, query, hash, size) => {
    const ctx = await browser.newContext({ ...contextOf(device), serviceWorkers: 'block' });
    await ctx.addInitScript(steppedInit, { card, ipad: /^ipad/.test(device.id), alike: false });
    await ctx.addInitScript(measureInit);
    const page = await ctx.newPage(), [w, h] = size ? size.split('x').map((x) => Number(x) / device.dpr) : [0, 0];
    await page.goto(`http://127.0.0.1:${servers.get(file).port}/index.html?${query}#${hash}`, { waitUntil: 'load' });
    if (size) await page.addStyleTag({ content: `#stage2{position:fixed !important;left:0 !important;top:0 !important;width:${w}px !important;height:${h}px !important;max-height:none !important;aspect-ratio:auto !important;z-index:50}` });
    await page.evaluate(async ({ hand, warm }) => {
      const S = window.__step;
      await S.frames(warm);
      // (strokes: fourteen frames across and lifted for four; sway: held, to and fro; slow: held, under four px a frame)
      const go = hand === 'sway' ? S.sway() : hand === 'slow' ? S.sway({ period: 96, span: 0.06 }) : S.strokes();
      S.made = 0;
      S.hand = () => { S.made++; go(); };
      await S.frames(36, hand === 'rest' ? null : () => S.hand());
    }, { hand, warm });
    return { ctx, page };
  };
  const says = (page) => page.evaluate(() => { const f = window.orbiflow.fluid() || {}, c = [...document.querySelectorAll('canvas.fluid-gl')].find((x) => x.width > 0) || { width: 0, height: 0 }; return `${c.width}x${c.height}, flow ${f.simRes}, ink ${f.dyeRes}${f.hypZoomActive || f.zoomActive || f.sphereZoomActive ? ' and the close-up' : ''}`; });
  let floor = Infinity;                                  // (the fixed draw's time on a free card: the least that any of the pages has seen)
  try {
    for (const size of opt('size', '').split(',')) for (const view of views) {
      if (!against) {
        const { ctx, page } = await open(html, opt('query', ''), view, size), names = await shaderNames();
        console.log(`${view}\n  ${hand}, ${await says(page)}`);
        for (let k = 0; k < Number(opt('passes', 2)); k++) {
          const rows = await page.evaluate(({ names, moving }) => window.__step.passes(names, moving), { names, moving: hand !== 'rest' }), by = new Map();
          for (const [n, w, h, t, b] of rows) { const key = `${n}${w ? ` ${w}x${h}` : ''}${b ? ', blended' : ''}`, e = by.get(key) || { n: 0, t: 0 }; e.n++; e.t += t; by.set(key, e); }
          console.log(`  a frame of ${rows.length} passes, ${ms(rows.reduce((s, r) => s + r[3], 0))} ms by their sum`);
          for (const [key, e] of [...by].sort((x, y) => y[1].t - x[1].t)) console.log(`    ${ms(e.t).padStart(7)} ms  ${String(e.n).padStart(2)} of ${key}`);
        }
        await ctx.close();
        continue;
      }
      const sides = [['before', against, opt('against-query', opt('query', ''))], ['after', html, opt('query', '')]], pages = [];
      for (const [, f, q] of sides) pages.push(await open(f, q, view, size));
      const rows = sides.map(() => []), slack = Number(opt('slack', 1.25)), need = Number(opt('frames', 110)), rounds = Number(opt('rounds', 14)), block = Number(opt('block', 24));
      for (const { page } of pages) floor = Math.min(floor, at(await page.evaluate(() => Array.from({ length: 150 }, () => window.__step.probe())), 0.05));
      // (the page's clock goes by tenths of a ms, and the fixed draw takes five or six of them)
      const limit = Math.max(slack * floor, floor + 0.25), counts = (r) => Math.max(r[3], r[4]) <= limit;
      for (let r = 0; r < rounds && !rows.every((l) => l.filter(counts).length >= need); r++) {
        for (let k = 0; k < 2; k++) { const q = (k + r) % 2; rows[q].push(...await pages[q].page.evaluate(({ n, moving, limit }) => window.__step.gated(n, moving, limit), { n: block, moving: hand !== 'rest', limit })); }
      }
      console.log(`${view}\n  ${hand}; the fixed draw takes ${ms(floor)} ms on a free card`);
      const round = { sway: 48, slow: 96 }[hand] || 36;
      for (let k = 0; k < 2; k++) {
        const ok = rows[k].filter(counts), col = (i) => ok.map((r) => r[i]), draws = rows[k].map((r) => r[2]), best = new Map();
        rows[k].forEach((r, i) => { const key = hand === 'rest' ? Math.floor(i / 12) : r[5] % round, b = best.get(key) || [Infinity, Infinity]; best.set(key, [Math.min(b[0], r[0]), Math.min(b[1], r[1])]); });
        const least = (i) => [...best.values()].map((b) => b[i]);
        console.log(`    ${sides[k][0].padEnd(6)}  at its best: card ${ms(at(least(1), 0.5))} ms, 95 % under ${ms(at(least(1), 0.95))}; script ${ms(at(least(0), 0.5))}, ${ms(at(least(0), 0.95))} | counted (${ok.length} of ${rows[k].length}): card ${ms(at(col(1), 0.5))}, ${ms(at(col(1), 0.95))}; script ${ms(at(col(0), 0.5))}, ${ms(at(col(0), 0.95))} | ${at(draws, 0.5)} passes, ${Math.max(...draws)} at most | ${await says(pages[k].page)}`);
        await pages[k].ctx.close();
      }
    }
  } finally {
    await browser.close();
    for (const s of servers.values()) await s.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
