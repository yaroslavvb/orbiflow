#!/usr/bin/env node
// jets-turn.mjs [page file | url] [out dir] [names…] — the Jets under a time reversal ("Time + Color"): is what a copy
// that runs backwards shows its partner's film, run backwards? Measured on the picture itself, in real time, in
// headless Chrome on a real GPU. By hand; not part of the checks.
//
//   node tools/jets-turn.mjs                               the local build (docs/index.html), every case of the table
//   node tools/jets-turn.mjs docs/index.html out e442 h642 those cases
//   node tools/jets-turn.mjs docs/index.html out h642 --reach=2.6   the same, reading places as far out as 2.6
//   node tools/jets-turn.mjs docs/index.html out hfff --px=480      the picture read 480 px across (160 otherwise)
//   node tools/jets-turn.mjs docs/index.html out e442 --every=2     on a screen of 30 pictures a second (3: of 20)
//
// A case is opened and left until the solve has ended (fluid-loop.js; the bar's words are printed as it goes). The
// card is opened for a moment to find the first generator that turns time round and to read, from the page, where it
// carries each measured place of the picture (fn.tcCarry). Then the picture is read back inside the page, PER times a
// period for two periods and a little, at whole parts of the period on the Jets' own clock, small (160 px across) and
// blurred. For every reading s of the last period these are taken, each the mean absolute difference of the colours
// (0..255) over the places the generator carries to a place the picture shows:
//
//   turned   the picture at g x, now, against the picture at x at the time tau − s (the last such time that has been):
//            the law of a symmetry that turns time round. Where the generator moves the colours, the picture at x
//            has every ink turned as far as its colour is moved on (ink-palette.js, tcRecolour), and `plain` beside it is
//            the same without the inks' turn
//   onward   the same against the picture at x at the time s − tau: what a symmetry that keeps time's way would ask
//   still    the same against the picture at x now
//   round    the picture against itself one period before
//   half     the picture against itself half a period before: how much there is to see
//   near     the picture against itself one reading before: what a reading's own lateness can cost, in part
//
// Where half of the copies show the film, `turned` is as small as `round` (the fluid is not quite the same from one
// period to the next, and a copy that runs backwards shows what was), and far below `onward`, `still` and `half`.
// Where only the sources follow the reversal (a hyperbolic piece of more than 40 walls; any surface before the film was
// built), it is not.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { turnsOf } from './check/helpers/turn-law.mjs';
if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(new URL(import.meta.url).pathname);
const [file = path.join(here, '..', 'docs', 'index.html'), outDir = path.join(os.tmpdir(), 'jets-turn'), ...rest] = process.argv.slice(2);
// (--reach=<x>: how far from the picture's middle a carried place may stand, for every case named; a case has its own)
const reachArg = rest.map((a) => /^--reach=([\d.]+)$/.exec(a)).filter(Boolean).map((m) => +m[1])[0];
// (--px=<n>: the picture is read n px across, 160 where nothing is said; finer for a look at small copies near the rim)
const PX = rest.map((a) => /^--px=(\d+)$/.exec(a)).filter(Boolean).map((m) => Math.max(80, Math.min(640, +m[1])))[0] || 160;
// (--every=<n>: the page is given a frame at every n-th refresh only, 30 pictures a second with 2 and 20 with 3: a
// film that is kept and read once a step must hold on a screen that draws slowly; LESSONS.md, section 2)
const EVERY = rest.map((a) => /^--every=(\d)$/.exec(a)).filter(Boolean).map((m) => Math.max(1, +m[1]))[0] || 1;
const names = rest.filter((a) => !a.startsWith('--'));
const it = (name, hash, more) => ({ name, hash, ...more });
const TABLE = [
  it('e442', 'k=*442&print=jets&tc=t4.r1.0.r2'), it('e333', 'k=*333&print=jets&tc=t3.r1.r2.r0'),
  it('e333c', 'k=*333&print=jets&tc=c2.1.1.1_t2.r0.r0.r0'), it('e632', 'k=*632&print=jets&tc=t2.r0.r0.r0'),
  it('eo', 'k=o&print=jets&tc=t2.r0.r1'), it('eo4c', 'k=o&print=jets&tc=c4.1.0_t2.r0.0'),
  it('e2222', 'k=2222&print=jets&tc=t2.r0.r1.0'), it('e22s', 'k=22*&print=jets&tc=t2.r0.r1.0'),
  it('e4s2', 'k=4*2&print=jets&tc=t2.r0.r1'), it('exx', 'k=xx&print=jets&tc=t2.r0.r1'),
  it('h642', 'k=*642&print=jets&tc=t4.r1.0.r2'), it('h642c', 'k=*642&print=jets&tc=c2.1.1.1_t2.r0.r0.r0'),
  it('h3232', 'k=*3232&print=jets&tc=t2.r0.r0.0.0'), it('ho2', 'k=o2&print=jets&tc=t2.r0'), it('h2223', 'k=2223&print=jets&tc=t2.0.0.r0'),
  it('h23i', 'k=23∞&print=jets&tc=t2.0.r0', { reach: 1.2 }),
  // (three funnels: its generator carries no place of the middle to a place of the middle, so the places read stand
  // near the rim, where the small picture's blur covers more of the surface than at the middle, and `turned` is the
  // larger for it: 11 against 35 at 160 px, and 7.0 against 44 with --px=480, where ∗642 gives 4.8 against 30)
  it('hfff', 'k=fff&print=jets&tc=t2.r0', { reach: 2.6 }),
  // (the balls, since Thu 24 Dec 2026: his 432 first, on its globe and on the stereographic view; three whose generator carries
  // the globe's middle out of sight are read on the stereographic view)
  it('s432', 'k=432&print=jets&tc=c2.1.0_t2.r0.0'), it('s432s', 'k=432&print=jets&chart=stereo&tc=c2.1.0_t2.r0.0'), it('s532', 'k=*532&print=jets&tc=t2.r0.r0.r0', { reach: 0.9 }),
  it('s2s3', 'k=2*3&print=jets&tc=t2.r0.1'), it('s226', 'k=226&print=jets&tc=t2.r0.0'),
  it('sm', 'k=*&print=jets&chart=stereo&tc=t2.r0'), it('sx', 'k=x&print=jets&chart=stereo&tc=t2.r0'), it('s22', 'k=22&print=jets&chart=stereo&tc=t2.r0'),
  // (strips and rosettes. The strips with no mirror since Sat 26 Dec 2026, his note of 11:08 at ∞∞: "not allowing me the time
  // backward flow"; ∞∞ plain, in the two colours that he had on, and with the half that he had on)
  it('fiip', 'k=∞∞&print=jets&tc=t2.r0'), it('fiic', 'k=∞∞&print=jets&tc=c2.1_t2.r0'), it('fiih', 'k=∞∞&print=jets&tc=t2.r1'), it('fix', 'k=∞×&print=jets&tc=t2.r0'), it('f22i', 'k=22∞&print=jets&tc=t2.r0.0'),
  it('fmii', 'k=*∞∞&print=jets&tc=t2.r0'), it('fim', 'k=∞*&print=jets&tc=t2.r0.0'), it('f2mi', 'k=2*∞&print=jets&tc=t2.r0.0'), it('fm22i', 'k=*22∞&print=jets&tc=t2.r0.0.0'),
  it('rm4', 'k=*4.&print=jets&tc=t2.r0.r0'), it('rm5', 'k=*5.&print=jets&tc=t2.r0.r0'),
];
const cases = names.length ? TABLE.filter((s) => names.some((n) => s.name === n || s.name.startsWith(n))) : TABLE;
if (!cases.length) { console.error('no such case; the table has: ' + TABLE.map((s) => s.name).join(' ')); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
let base = file, server = null;
if (!/^https?:/.test(file)) {
  const srv = await servePage(fs.readFileSync(file));
  server = srv.server; base = `${srv.origin}/${path.basename(file)}`;
}
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--use-angle=metal'] });
const PER = 24, rows = [];
const f1 = (x) => (x === null || x === undefined ? '   -' : x.toFixed(1).padStart(5));
for (const s of cases) {
  const ctx = await browser.newContext({ viewport: { width: s.w || 1000, height: s.h || 800 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  // (the picture is read back inside the page: its drawing is kept after each frame for that)
  await ctx.addInitScript((every) => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl2' || type === 'webgl') attrs = { ...(attrs || {}), preserveDrawingBuffer: true };
      return get.call(this, type, attrs);
    };
    if (every > 1) {
      // (a frame asked for comes `every` refreshes on: the page's loop then runs at a slow screen's rate)
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => { let n = every; const go = (t) => (--n > 0 ? raf(go) : cb(t)); return raf(go); };
    }
  }, EVERY);
  const page = await ctx.newPage(), errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errs.push('PAGE: ' + String(e.message).slice(0, 300)));
  try {
    const t0 = Date.now();
    await page.goto(base + '#' + s.hash, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.state, null, { timeout: 30000 });
    // the solve
    let said = '', solved = null, turn = null;
    for (let i = 0; i < 400; i++) {
      await page.waitForTimeout(250);
      const st = await page.evaluate(() => {
        const t = window.orbiflow.jetsTurn ? window.orbiflow.jetsTurn() : null, e = document.getElementById('shader-progress');
        return { t, bar: e && !e.hidden ? `${e.querySelector('.shader-progress-label')?.textContent} ${e.querySelector('.shader-progress-meta')?.textContent}` : '' };
      });
      turn = st.t;
      if (st.bar && /time reversal/i.test(st.bar) && !said) { said = st.bar; if (s.shot !== false) await page.screenshot({ path: path.join(outDir, `${s.name}-solving.png`) }); }
      if (!turn) break;                                                       // (a build from before the film)
      if (turn.solve.left > 0 && solved === null) solved = 0;
      if (solved === 0 && turn.solve.left === 0) { solved = (Date.now() - t0) / 1000; break; }
      if ((!turn.wanted || turn.stuck) && i > 16) break;                        // (the sources alone)
      if (turn.wanted && !turn.solve.armed && turn.solve.left === 0 && turn.ready && i > 16) break;
    }
    // where the first generator that turns time round carries the places of the picture
    await page.evaluate(() => window.orbiflow.tcCard('time'));
    await page.waitForTimeout(600);
    const gens = await page.evaluate(() => window.orbiflow.tc().card.gens);
    const gi = Math.max(0, gens.findIndex((g) => g.back));
    await page.hover(`.tc-gen[data-gen="${gi}"] .tc-name`);
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => { const t = window.orbiflow.tc(); return { text: t.text, index: t.index, period: t.period, m: t.m, kind: t.kind, problem: t.info.problem, loop: t.info.loopProblem }; });
    const grid = await page.evaluate(({ reach, PX }) => {
      const c2 = document.querySelector('#stage2 canvas.fluid-gl'), W = PX, H = Math.round(PX * c2.clientHeight / c2.clientWidth);
      const sx = W / c2.clientWidth, sy = H / c2.clientHeight, pts = [];
      for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) pts.push([(x + 0.5) / sx, (y + 0.5) / sy]);
      const to = window.orbiflow.tcCarry(pts, reach);
      return to ? to.map((q) => (q ? [q[0] * sx - 0.5, q[1] * sy - 0.5] : null)) : null;
    }, { reach: reachArg !== undefined ? reachArg : s.reach === undefined ? 1.6 : s.reach, PX });
    await page.evaluate(() => window.orbiflow.tcCard(false));
    await page.mouse.move(5, 5);
    const gen = gens[gi];
    console.log(`${s.name}: ${info.text} index ${info.index}, period ${info.period}; generator ${gen.name} (${gen.what}) time ${gen.time}/${info.m} ${JSON.stringify(gen).slice(0, 200)}`);
    console.log(`  solve: ${solved === null ? 'none' : solved === 0 ? 'not ended' : solved.toFixed(1) + ' s'}${said ? ', bar "' + said + '"' : ''}; film ${turn ? `can=${turn.can} ready=${turn.ready} shown=${turn.shown} back=${turn.back}/${turn.jets} ink=${turn.inkRes} ${((turn.bytes || 0) / 1e6).toFixed(0)} MB${turn.problem ? ' problem=' + turn.problem : ''}` : 'not in this build'}; status "${info.problem || ''}${info.loop ? ' | ' + info.loop : ''}"`);
    if (!grid) { console.log('  no map of the generator'); await ctx.close(); continue; }
    await page.waitForTimeout(1000 * (s.warm === undefined ? 1 : s.warm));
    const res = await page.evaluate(async ({ T, PER, tauK, grid, turns, PX }) => {
      const c2 = document.querySelector('#stage2 canvas.fluid-gl'), W = PX, H = Math.round(PX * c2.clientHeight / c2.clientWidth);
      const small = document.createElement('canvas'); small.width = W; small.height = H;
      const g = small.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      const mid = document.createElement('canvas'); mid.width = 2 * W; mid.height = 2 * H;
      const gm = mid.getContext('2d'); gm.imageSmoothingEnabled = true; gm.imageSmoothingQuality = 'high';
      const clock = () => window.orbiflow.jets().clock;
      const frames = [], total = 2 * PER + PER / 2 + 2, dT = T / PER;
      let last = Math.floor(clock() / dT);
      await new Promise((done) => {
        const tick = () => {
          const t = clock(), k = Math.floor(t / dT);
          if (k !== last) {
            last = k;
            gm.drawImage(c2, 0, 0, mid.width, mid.height); g.filter = 'blur(1.6px)'; g.drawImage(mid, 0, 0, W, H); g.filter = 'none';
            frames.push({ t, k, px: g.getImageData(0, 0, W, H).data });
          }
          if (frames.length >= total) done(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      const byK = new Map(frames.map((f) => [f.k, f]));
      // (this frame at g x against the other frame at x; and the plain difference over the same places)
      const diff = (A, B, carried) => {
        let sum = 0, n = 0, k = 0;
        for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2, k++) {
          const q = grid[k];
          if (!q) continue;
          const u = q[0], v = q[1], u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 8 || v0 < 8 || u0 + 1 >= W - 8 || v0 + 1 >= H - 8) continue;
          const i = 4 * (y * W + x);
          for (let ch = 0; ch < 3; ch++) {
            const at = (X, Y) => A[4 * (Y * W + X) + ch];
            const a = carried ? (1 - fu) * (1 - fv) * at(u0, v0) + fu * (1 - fv) * at(u0 + 1, v0) + (1 - fu) * fv * at(u0, v0 + 1) + fu * fv * at(u0 + 1, v0 + 1) : A[i + ch];
            sum += Math.abs(a - B[i + ch]); n++;
          }
        }
        return n ? sum / n : null;
      };
      // (a picture with every ink turned as far as the generator moves its colour on: tc-period.mjs)
      const inked = (px) => {
        if (!turns) return px;
        const out = new Uint8ClampedArray(px.length);
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i], g2 = px[i + 1], b = px[i + 2], mx = Math.max(r, g2, b), mn = Math.min(r, g2, b), d = mx - mn;
          if (d < 1) { out[i] = r; out[i + 1] = g2; out[i + 2] = b; continue; }
          const h = ((60 * (mx === r ? (g2 - b) / d : mx === g2 ? (b - r) / d + 2 : (r - g2) / d + 4)) % 360 + 360) % 360;
          const x = (((h + turns[Math.floor(h) % 360]) % 360 + 360) % 360) / 60, k = Math.floor(x) % 6, f = x - Math.floor(x), q = mx - d * f, t = mn + d * f;
          const c = [[mx, t, mn], [q, mx, mn], [mn, mx, t], [mn, q, mx], [t, mn, mx], [mx, mn, q]][k];
          out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
        }
        return out;
      };
      const mod = (a) => ((a % PER) + PER) % PER;
      const acc = { turned: 0, plain: 0, onward: 0, still: 0, round: 0, half: 0, near: 0 }, cnt = { turned: 0, plain: 0, onward: 0, still: 0, round: 0, half: 0, near: 0 };
      const add = (name, v) => { if (v !== null) { acc[name] += v; cnt[name]++; } };
      let lit = 0, late = 0;
      const worst = { turned: 0, at: 0 };
      for (const f of frames) {
        if (f.k < frames[0].k + PER + PER / 2) continue;                      // (the readings that have a period and a half behind them)
        const lag = mod(2 * f.k - tauK), a = byK.get(f.k - lag), b = byK.get(f.k - mod(tauK)), r = byK.get(f.k - PER), h = byK.get(f.k - PER / 2), n = byK.get(f.k - 1);
        if (a) { const v = diff(f.px, inked(a.px), true); add('turned', v); if (v > worst.turned) { worst.turned = v; worst.at = lag / PER; } if (turns) add('plain', diff(f.px, a.px, true)); }
        if (b) add('onward', diff(f.px, inked(b.px), true));
        add('still', diff(f.px, inked(f.px), true));
        if (r) add('round', diff(f.px, r.px, false));
        if (h) add('half', diff(f.px, h.px, false));
        if (n) add('near', diff(f.px, n.px, false));
        late = Math.max(late, f.t - f.k * dT);
      }
      const px = frames[frames.length - 1].px;
      for (let i = 0; i < px.length; i += 4) lit += px[i] + px[i + 1] + px[i + 2];
      const out = { lit: lit / (px.length / 4), late, frames: frames.length, worst };
      for (const k of Object.keys(acc)) out[k] = cnt[k] ? acc[k] / cnt[k] : null;
      return out;
    }, { T: info.period || 6, PER, tauK: Math.round(PER * gen.time / info.m), grid, turns: turnsOf(info.text, gi, gens.length), PX });
    if (!(res.lit > 0.5)) { console.log('  the pictures read back blank'); await ctx.close(); continue; }
    console.log(`  turned ${f1(res.turned)}${res.plain !== null ? ' (plain ' + f1(res.plain).trim() + ')' : ''} (worst ${f1(res.worst.turned)} at a lag of ${res.worst.at.toFixed(2)} of the period)  onward ${f1(res.onward)}  still ${f1(res.still)}  round ${f1(res.round)}  half ${f1(res.half)}  near ${f1(res.near)}   (${res.frames} readings, the latest ${(1000 * res.late).toFixed(0)} ms late)`);
    rows.push({ name: s.name, text: info.text, solved, film: !!(turn && turn.ready && turn.shown > 0), ...res });
    if (s.shot !== false) await page.screenshot({ path: path.join(outDir, `${s.name}-after.png`) });
    if (errs.length) console.log('  errors: ' + [...new Set(errs)].slice(0, 6).join(' | '));
  } catch (e) {
    console.log(`${s.name}: failed: ${String(e && e.message || e).slice(0, 300)}`);
    if (errs.length) console.log('  errors: ' + [...new Set(errs)].slice(0, 6).join(' | '));
  }
  await ctx.close();
}
await browser.close(); if (server) server.close();
fs.writeFileSync(path.join(outDir, 'jets-turn.json'), JSON.stringify(rows, null, 1));
console.log('\ncase      film  solve   turned onward  still  round   half   near');
for (const r of rows) console.log(`${r.name.padEnd(9)} ${r.film ? 'yes ' : 'no  '} ${(r.solved ? r.solved.toFixed(1) + 's' : '-').padStart(6)}  ${f1(r.turned)}  ${f1(r.onward)}  ${f1(r.still)}  ${f1(r.round)}  ${f1(r.half)}  ${f1(r.near)}`);
