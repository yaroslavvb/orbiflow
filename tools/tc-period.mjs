#!/usr/bin/env node
// tc-period.mjs [page file | url] [out dir] [spec.json] — "Time + Color": does the Jets' film come round, and has it
// the generators' symmetry in space and time? Measured in real time, in headless Chrome, on a real GPU (the mini:
// see README, "Time + Color", "Does the film come round?"). By hand; not part of the checks.
//
//   node tools/tc-period.mjs                              the local build (docs/index.html)
//   node tools/tc-period.mjs docs/index.html out my.json  other cases
//   node tools/tc-period.mjs docs/index.html out cusp     those of the table whose names begin so (cusp, funnel, 442 ...)
//
// Each item of the spec { name, hash, gen (which generator's symmetry to measure, by its row in the card), warm (s),
// periods, w, h, reach, hold (the strength of the hand on the flow; 0: the fluid alone; left out: as the page has it) } is opened; the card is opened for a moment to read where the generator carries the piece's own
// point on the screen (a mirror: the line between; a slide: the shift; a turn: its centre, from the order), and
// closed. Then the picture is read back inside the page, twelve times a period (the Jets' own clock says when), for
// `periods` periods, small (160 px across) and blurred, and three numbers are taken for every period:
//   round    how much the picture differs from itself one period earlier
//   mirror   how much the picture, carried by the generator, differs from itself `tau` of a period earlier
//   half     how much the picture differs from itself half a period earlier: the scale of the motion, to compare with
// each the mean absolute difference of the pixels' colours (0..255). The first two small against the third: the
// film is periodic, and has the generator's symmetry in space and time. A mirror that costs nothing reads about 1.2
// on the second ("mirrored at the same moment"): that is the measure's floor.
//
// The second is taken twice on a flat surface: by the line, shift or centre read off the drawing, and by the
// generator's own map of the canvas, which the page gives (fn.tcCarry: "carried", and "the other way" for the
// generator's inverse). On the sphere and the hyperbolic plane only the page's map is used, and all three numbers
// are taken over the pixels that it carries to a place the picture shows (within `reach` of the middle, 1.6 unless
// the item says: on the hyperbolic plane a distance, on a globe an angle from the point that faces the eye, where
// 1.6 is the whole near side and 0.9 leaves the rim out, which the globe draws many times smaller).
//
// Where the generator moves the colours, "carried in its colours" is the law: the same map, with every ink turned as far
// as its colour is moved on (ink-palette.js, tcRecolour), against the picture as much later as the generator costs, or at the
// same moment where it costs no time. "Carried" beside it is then the same without the inks' turn.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { tcParse, tcImages } from '../src/tc-store.js';
import { tcRecolour } from '../src/jets.js';
if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(new URL(import.meta.url).pathname);
const [file = path.join(here, '..', 'docs', 'index.html'), outDir = path.join(os.tmpdir(), 'tc-period'), specFile] = process.argv.slice(2);
const it = (name, hash, gen, more) => ({ name, hash, gen, warm: 14, periods: 2, ...more });
// (the README's table)
const TABLE = [
  it('632-a', 'k=*632&print=jets&tc=t2.1.0.1', 0), it('632-a-visc1', 'k=*632&print=jets&visc=1&tc=t2.1.0.1', 0), it('632-a-visc0', 'k=*632&print=jets&visc=0&tc=t2.1.0.1', 0),
  it('442-b', 'k=*442&print=jets&tc=t2.0.1.0', 1), it('442-a', 'k=*442&print=jets&tc=t2.1.0.0', 0), it('442-c', 'k=*442&print=jets&tc=t2.0.0.1', 2),
  it('ss-a', 'k=**&print=jets&tc=t2.1.0.0', 0), it('2222s-a', 'k=*2222&print=jets&tc=t2.1.0.0.0', 0), it('333s-a', 'k=*333&print=jets&tc=t2.1.1.1', 0),
  it('o-a', 'k=o&print=jets&tc=t2.1.0', 0), it('o-a-visc1', 'k=o&print=jets&visc=1&tc=t2.1.0', 0), it('2222-turn', 'k=2222&print=jets&tc=t2.1.0.0', 0), it('333-turn', 'k=333&print=jets&tc=t3.1.2', 0),
  // (surfaces with a cusp, his note of Fri 11 Dec 2026, 22:46, of 23∞: the turns, the mirrors, the limits; in time and in colours)
  it('cusp-23i-half', 'k=23i&print=jets&tc=t2.0.1', 1), it('cusp-23i-third', 'k=23i&print=jets&tc=t3.1.0', 0), it('cusp-23i-both', 'k=23i&print=jets&tc=t6.2.3', 0), it('cusp-23i-colors', 'k=23i&print=jets&tc=c3.1.0', 0),
  it('cusp-s23i-a', 'k=*23i&print=jets&tc=t2.1.0.0', 0), it('cusp-s23i-all', 'k=*23i&print=jets&tc=t2.1.1.1', 0), it('cusp-s23i-colors', 'k=*23i&print=jets&tc=c2.1.0.0', 0), it('cusp-24i-quarter', 'k=24i&print=jets&tc=t4.1.2', 0),
  it('cusp-2ii-a', 'k=2ii&print=jets&tc=t2.1.0', 0), it('cusp-siii-a', 'k=*iii&print=jets&tc=t2.1.0.0', 0), it('cusp-iii-third', 'k=iii&print=jets&tc=t3.1.1', 0), it('cusp-oi-a', 'k=oi&print=jets&tc=t2.1.0', 0, { reach: 2 }),
  // (and with a funnel)
  it('funnel-23f-half', 'k=23f&print=jets&tc=t2.0.1', 1), it('funnel-23f-third', 'k=23f&print=jets&tc=t3.1.0', 0), it('funnel-222f-a', 'k=222f&print=jets&tc=t2.1.0.0', 0, { reach: 2 }), it('funnel-sss-a', 'k=*|*|*&print=jets&tc=t2.1.0.0', 0),
  it('funnel-fff-a', 'k=fff&print=jets&tc=t2.1.0', 0, { reach: 2.2 }), it('funnel-fii-a', 'k=fii&print=jets&tc=t2.1.0', 0),
  // (strips and rosettes, whose fluid is held to its offsets since Sun 27 Dec 2026: his longest view of the day before, and each of the seven strips)
  it('strip-ii-his', 'k=ii&print=jets&tc=c2.1_t2.1', 0), it('strip-ix-third', 'k=ix&print=jets&tc=t3.1', 0), it('strip-is-half', 'k=i*&print=jets&tc=t2.1.1', 0), it('strip-sii-both', 'k=*ii&print=jets&tc=c2.1.1_t2.1.0', 0),
  it('strip-22i-both', 'k=22i&print=jets&tc=c2.1.0_t2.0.1', 1), it('strip-2si-half', 'k=2*i&print=jets&tc=t2.1.1', 0), it('strip-s22i-all', 'k=*22i&print=jets&tc=t2.1.1.1', 0),
  it('rosette-4-quarter', 'k=4.&print=jets&tc=t4.1', 0), it('rosette-6-third', 'k=6.&print=jets&tc=t3.1', 0), it('rosette-s6-half', 'k=*6.&print=jets&tc=t2.0.1', 1),
];
const spec = !specFile ? TABLE : fs.existsSync(specFile) ? JSON.parse(fs.readFileSync(specFile, 'utf8')) : TABLE.filter((s) => s.name.startsWith(specFile));
if (!spec.length) { console.log(`no file and no case of the table: ${specFile}`); process.exit(1); }
/** How far an ink of each hue (whole degrees) is turned where the generator `gen` carries it; null where it moves no colour. */
function turnsOf(text, gen, k) {
  const a = tcParse(text), im = a && a.n > 1 ? tcImages(a, k)[gen] : null;
  if (!im || im.p.every((x, c) => x === c)) return null;
  const pure = (h) => { const x = h / 60, f = x - Math.floor(x), q = 1 - f; return [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][Math.floor(x) % 6]; };
  const hue = ([r, g, b]) => { const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); return 60 * (mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4); };
  return Array.from({ length: 360 }, (_, h) => hue(tcRecolour(a.n, pure(h), im.p)) - h);
}
fs.mkdirSync(outDir, { recursive: true });
let base = file, server = null;
if (!/^https?:/.test(file)) {
  const srv = await servePage(fs.readFileSync(file));
  server = srv.server; base = `${srv.origin}/${path.basename(file)}`;
}
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--use-angle=metal'] });
for (const s of spec) {
  const ctx = await browser.newContext({ viewport: { width: s.w || 1280, height: s.h || 800 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  // (the picture is read back inside the page: its drawing is kept after each frame for that)
  await ctx.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl2' || type === 'webgl') attrs = { ...(attrs || {}), preserveDrawingBuffer: true };
      return orig.call(this, type, attrs);
    };
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push('PAGE: ' + String(e.message).slice(0, 300)));
  try {
    await page.goto(base + '#' + s.hash, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.state, null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    // where the generator carries the piece's own point on the screen
    await page.evaluate(() => window.orbiflow.tcCard('time'));
    await page.waitForTimeout(600);
    await page.hover(`.tc-gen[data-gen="${s.gen || 0}"] .tc-name`);
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => { const t = window.orbiflow.tc(); return { over: t.over, text: t.text, index: t.index, period: t.period, card: t.card.gens, m: t.m, problem: t.info.problem, kind: t.kind }; });
    // (the generator's own map of the canvas, by the page: where it carries the middle of each pixel that is measured.
    // On the hyperbolic plane only what lies within `reach` of the middle of the picture counts: farther out the
    // picture is finer than the pixels.)
    const grid = await page.evaluate(({ reach }) => {
      if (!window.orbiflow.tcCarry) return null;
      const c2 = document.querySelector('#stage2 canvas.fluid-gl'), W = 160, H = Math.round(160 * c2.clientHeight / c2.clientWidth);
      const sx = W / c2.clientWidth, sy = H / c2.clientHeight, pts = [];
      for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) pts.push([(x + 0.5) / sx, (y + 0.5) / sy]);
      const to = window.orbiflow.tcCarry(pts, reach);
      return to ? to.map((q) => (q ? [q[0] * sx - 0.5, q[1] * sy - 0.5] : null)) : null;
    }, { reach: s.reach === undefined ? 1.6 : s.reach });
    await page.evaluate(() => window.orbiflow.tcCard(false));
    // (`hold`: the strength of the hand on the flow, fluid-hold-gl.js; 0 is the fluid alone)
    if (s.hold !== undefined) await page.evaluate((k) => window.orbiflow.fluid.hold(k), s.hold);
    await page.mouse.move(5, 5);
    const gen = info.card[s.gen || 0];
    const px = (q) => (q ? JSON.stringify(q.map(Math.round)) : 'out of sight');
    console.log(`${s.name}: ${info.text} index ${info.index}; generator ${gen.name} (${gen.what}) time ${gen.time}/${info.m}, on the screen ${px(info.over.at)} -> ${px(info.over.to)} ${info.problem}`);
    // (the line, shift or centre read off the drawing is used on a flat surface only: elsewhere a point out of sight is no loss)
    if (!info.over.at) info.over.at = [0, 0];
    if (!info.over.to) info.over.to = [1, 0];
    if (s.debug) {
      console.log(await page.evaluate(() => JSON.stringify([...document.querySelectorAll('canvas')].map((c) => {
        const t = document.createElement('canvas'); t.width = 32; t.height = 32; const g = t.getContext('2d'); let lit = -1;
        try { g.drawImage(c, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; lit = 0; for (let i = 0; i < d.length; i += 4) lit += d[i] + d[i + 1] + d[i + 2]; } catch (e) { lit = String(e.message).slice(0, 40); }
        return { id: c.id, cls: c.className, w: c.width, h: c.height, cw: c.clientWidth, parent: c.parentElement && c.parentElement.id, hidden: c.hidden, lit };
      }))));
    }
    await page.waitForTimeout(1000 * (s.warm === undefined ? 20 : s.warm));
    const res = await page.evaluate(async ({ at, to, tau, periods, T, kindOf, order, grid, kind, turns }) => {
      const c2 = document.querySelector('#stage2 canvas.fluid-gl'), W = 160, H = Math.round(160 * c2.clientHeight / c2.clientWidth);
      const small = document.createElement('canvas'); small.width = W; small.height = H;
      const g = small.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      // (the picture is first drawn at half its size and then at the small size, so that every pixel of it counts)
      const mid = document.createElement('canvas'); mid.width = 2 * W; mid.height = 2 * Math.round(160 * c2.clientHeight / c2.clientWidth);
      const gm = mid.getContext('2d'); gm.imageSmoothingEnabled = true; gm.imageSmoothingQuality = 'high';
      const sx = W / c2.clientWidth, sy = H / c2.clientHeight;
      const clock = () => window.orbiflow.jets().clock;
      const frames = [], PER = 12, total = periods * PER + PER;
      const t0 = clock();
      await new Promise((done) => {
        const tick = () => {
          const t = clock();
          if (t - t0 >= frames.length * (T / PER)) { gm.drawImage(c2, 0, 0, mid.width, mid.height); g.filter = 'blur(1.6px)'; g.drawImage(mid, 0, 0, W, H); g.filter = 'none'; frames.push({ t, px: g.getImageData(0, 0, W, H).data }); }
          if (frames.length >= total) done(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      // the generator's line: the points as far from the piece's own point as from its copy
      const mx = 0.5 * (at[0] + to[0]) * sx, my = 0.5 * (at[1] + to[1]) * sy;
      let nx = (to[0] - at[0]) * sx, ny = (to[1] - at[1]) * sy; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const slide = kindOf === 'slide', turn = kindOf === 'turn', vx = (to[0] - at[0]) * sx, vy = (to[1] - at[1]) * sy;
      // (a turn by 2 pi / order about a centre: the earlier frame is read at the place turned back)
      let rot = null;
      const setTurn = (sense) => {
        const th = sense * 2 * Math.PI / order, half = 0.5 * Math.hypot(vx, vy), h = half / Math.tan(Math.abs(th) / 2);
        const cx = mx + sense * (-vy / (2 * half)) * h, cy = my + sense * (vx / (2 * half)) * h, c = Math.cos(-th), sn = Math.sin(-th);
        rot = { cx, cy, c, sn };
      };
      if (turn) setTurn(1);
      const diff = (A, B, map) => {
        let sum = 0, n = 0;
        for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) {
          const i = 4 * (y * W + x);
          if (!map) { sum += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); n += 3; continue; }
          // (the mirrored place falls between pixels: the four round it are weighed)
          // (q(g x, t) = q(x, t - tau T): this frame at g x against the earlier frame at x; so the earlier frame is read at g⁻¹ of this pixel)
          const d = (x + 0.5 - mx) * nx + (y + 0.5 - my) * ny;
          let u = slide ? x - vx : x - 2 * d * nx, v = slide ? y - vy : y - 2 * d * ny;
          if (rot) { const dx = x + 0.5 - rot.cx, dy = y + 0.5 - rot.cy; u = rot.cx + rot.c * dx - rot.sn * dy - 0.5; v = rot.cy + rot.sn * dx + rot.c * dy - 0.5; }
          const u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 8 || v0 < 8 || u0 + 1 >= W - 8 || v0 + 1 >= H - 8) continue;
          for (let ch = 0; ch < 3; ch++) {
            const at2 = (X, Y) => B[4 * (Y * W + X) + ch];
            const b = (1 - fu) * (1 - fv) * at2(u0, v0) + fu * (1 - fv) * at2(u0 + 1, v0) + (1 - fu) * fv * at2(u0, v0 + 1) + fu * fv * at2(u0 + 1, v0 + 1);
            sum += Math.abs(A[i + ch] - b); n++;
          }
        }
        return n ? sum / n : 0;
      };
      // (the generator's own map, pixel by pixel: this frame at g x against the other frame at x; and the plain
      // difference over the same pixels, for a surface that is not flat, where only part of the picture counts)
      const curved = kind !== 'E' && !!grid;
      const diffGrid = (A, B) => {
        let sum = 0, n = 0, k = 0;
        for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2, k++) {
          const q = grid[k];
          if (!q) continue;
          const u = q[0], v = q[1], u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 8 || v0 < 8 || u0 + 1 >= W - 8 || v0 + 1 >= H - 8) continue;
          const i = 4 * (y * W + x);
          for (let ch = 0; ch < 3; ch++) {
            const at2 = (X, Y) => A[4 * (Y * W + X) + ch];
            const a = (1 - fu) * (1 - fv) * at2(u0, v0) + fu * (1 - fv) * at2(u0 + 1, v0) + (1 - fu) * fv * at2(u0, v0 + 1) + fu * fv * at2(u0 + 1, v0 + 1);
            sum += Math.abs(a - B[i + ch]); n++;
          }
        }
        return n ? sum / n : 0;
      };
      // (a picture with every ink turned as far as the generator moves its colour on)
      const inked = (px) => {
        const out = new Uint8ClampedArray(px.length);
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i], g = px[i + 1], b = px[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
          if (d < 1) { out[i] = r; out[i + 1] = g; out[i + 2] = b; continue; }
          const h = ((60 * (mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360 + 360) % 360;
          const x = (((h + turns[Math.floor(h) % 360]) % 360 + 360) % 360) / 60, k = Math.floor(x) % 6, f = x - Math.floor(x), q = mx - d * f, t = mn + d * f;
          const c = [[mx, t, mn], [q, mx, mn], [mn, mx, t], [mn, q, mx], [t, mn, mx], [mx, mn, q]][k];
          out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
        }
        return out;
      };
      const diffSame = (A, B) => {
        let sum = 0, n = 0, k = 0;
        for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2, k++) {
          if (!grid[k]) continue;
          const i = 4 * (y * W + x);
          sum += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); n += 3;
        }
        return n ? sum / n : 0;
      };
      const counted = grid ? grid.filter(Boolean).length / Math.max(1, grid.length) : 0;
      // (how well the line is known: the least difference over lines a little off it, at the first moment)
      const lineAt = (off, ang) => {
        const c = Math.cos(ang), sn = Math.sin(ang), n2x = c * nx - sn * ny, n2y = sn * nx + c * ny, m2x = mx + off * nx, m2y = my + off * ny;
        let sum = 0, n = 0; const A = frames[0].px;
        for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) {
          const d = (x + 0.5 - m2x) * n2x + (y + 0.5 - m2y) * n2y, u = x - 2 * d * n2x, v = y - 2 * d * n2y, u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 8 || v0 < 8 || u0 + 1 >= W - 8 || v0 + 1 >= H - 8) continue;
          for (let ch = 0; ch < 3; ch++) {
            const at2 = (X, Y) => A[4 * (Y * W + X) + ch];
            sum += Math.abs(A[4 * (y * W + x) + ch] - ((1 - fu) * (1 - fv) * at2(u0, v0) + fu * (1 - fv) * at2(u0 + 1, v0) + (1 - fu) * fv * at2(u0, v0 + 1) + fu * fv * at2(u0 + 1, v0 + 1))); n++;
          }
        }
        return n ? sum / n : 0;
      };
      let bestLine = { v: lineAt(0, 0), off: 0, ang: 0 };
      for (let off = -2; off <= 2.001; off += 0.125) for (let ang = -0.03; ang <= 0.0301; ang += 0.01) { const v = lineAt(off, ang); if (v < bestLine.v) bestLine = { v, off, ang }; }
      const out = [], shift = Math.round(tau * PER);
      let sense = 0;
      if (turn && !curved) {
        const i = frames.length - 1, j = i - shift;
        setTurn(1); const d1 = diff(frames[i].px, frames[j].px, true);
        setTurn(-1); const d2 = diff(frames[i].px, frames[j].px, true);
        sense = d1 <= d2 ? 1 : -1; setTurn(sense);
      }
      for (let p = 1; p <= periods; p++) {
        let round = 0, mirror = 0, half = 0, plain = 0, k = 0, now = 0, law = 0, lawBack = 0, lawNow = 0, lawInk = 0;
        for (let j = 0; j < PER; j++) {
          const i = p * PER + j;
          if (i >= frames.length) break;
          round += curved ? diffSame(frames[i].px, frames[i - PER].px) : diff(frames[i].px, frames[i - PER].px, false);
          half += curved ? diffSame(frames[i].px, frames[i - PER / 2].px) : diff(frames[i].px, frames[i - PER / 2].px, false);
          if (!curved) now += diff(frames[i].px, frames[i].px, true);
          if (shift && !curved) { mirror += diff(frames[i].px, frames[i - shift].px, true); plain += diff(frames[i].px, frames[i - shift].px, false); }
          if (shift && curved) plain += diffSame(frames[i].px, frames[i - shift].px);
          if (grid) {
            lawNow += diffGrid(frames[i].px, frames[i].px);
            if (shift) { law += diffGrid(frames[i].px, frames[i - shift].px); lawBack += diffGrid(frames[i].px, frames[i - (PER - shift)].px); }
            if (turns) lawInk += diffGrid(frames[i].px, inked(frames[i - shift].px));
          }
          k++;
        }
        out.push({ p, round: round / k, mirror: shift && !curved ? mirror / k : null, unmirrored: shift ? plain / k : null, half: half / k, now: curved ? null : now / k,
          law: grid && shift ? law / k : null, lawBack: grid && shift ? lawBack / k : null, lawNow: grid ? lawNow / k : null, lawInk: grid && turns ? lawInk / k : null });
      }
      let lit = 0; for (let i = 0; i < frames[0].px.length; i += 4) lit += frames[0].px[i] + frames[0].px[i + 1] + frames[0].px[i + 2];
      if (!lit) return { blank: true };
      // a picture of where the mirrored film differs: the latest frame, the frame `tau` earlier mirrored, and their difference
      let shots = null;
      if (shift && !curved) {
        const A = frames[frames.length - 1].px, B = frames[frames.length - 1 - shift].px;
        const mk = (fn) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d'), im = q.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = fn(x, y), i = 4 * (y * W + x); im.data[i] = v[0]; im.data[i + 1] = v[1]; im.data[i + 2] = v[2]; im.data[i + 3] = 255; } q.putImageData(im, 0, 0); return c.toDataURL('image/png'); };
        const refl = (x, y) => {
          const d = (x + 0.5 - mx) * nx + (y + 0.5 - my) * ny, u = x - 2 * d * nx, v = y - 2 * d * ny, u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 0 || v0 < 0 || u0 + 1 >= W || v0 + 1 >= H) return null;
          return [0, 1, 2].map((ch) => { const at2 = (X, Y) => B[4 * (Y * W + X) + ch]; return (1 - fu) * (1 - fv) * at2(u0, v0) + fu * (1 - fv) * at2(u0 + 1, v0) + (1 - fu) * fv * at2(u0, v0 + 1) + fu * fv * at2(u0 + 1, v0 + 1); });
        };
        shots = {
          now: mk((x, y) => [0, 1, 2].map((ch) => A[4 * (y * W + x) + ch])),
          mirrored: mk((x, y) => refl(x, y) || [0, 0, 0]),
          diff: mk((x, y) => { const r = refl(x, y); return r ? [0, 1, 2].map((ch) => Math.min(255, 3 * Math.abs(A[4 * (y * W + x) + ch] - r[ch]))) : [0, 0, 40]; }),
        };
      }
      const jitter = frames.slice(1).map((f, i) => f.t - frames[i].t - T / PER);
      return { counted, curved, out, frames: frames.length, jitter: Math.max(...jitter.map(Math.abs)), span: frames[frames.length - 1].t - frames[0].t, shots, line: { at0: lineAt(0, 0), best: bestLine, size: [W, H], canvas: [c2.width, c2.height, c2.clientWidth, c2.clientHeight], box: (() => { const b = c2.getBoundingClientRect(), sb = document.getElementById('stage2').getBoundingClientRect(); return [b.left - sb.left, b.top - sb.top, b.width, b.height, sb.width, sb.height]; })() } };
    }, { at: info.over.at, to: info.over.to, tau: gen.time / info.m, periods: s.periods || 6, T: info.period || 6, kindOf: info.over.type, order: Number((gen.what.match(/^(\d+)-fold/) || [0, 2])[1]), grid, kind: info.kind, turns: turnsOf(info.text, s.gen || 0, info.card.length) });
    if (res.blank) { console.log(`${s.name}: the pictures read back blank`); await ctx.close(); continue; }
    console.log(`${s.name}: ${res.frames} pictures over ${res.span.toFixed(1)} s of the Jets' clock (worst timing ${res.jitter.toFixed(3)} s)`);
    if (res.shots) for (const [k, url] of Object.entries(res.shots)) fs.writeFileSync(path.join(outDir, `${s.name}-${k}.png`), Buffer.from(url.split(',')[1], 'base64'));
    const f2 = (v) => (v === null || v === undefined ? '-' : v.toFixed(2));
    if (res.curved) console.log(`   (not flat: ${(100 * res.counted).toFixed(0)} % of the pixels counted, the generator's own map of the canvas)`);
    for (const r of res.out) console.log(`   period ${r.p}: round ${f2(r.round)}  mirror ${f2(r.mirror)}  (not mirrored ${f2(r.unmirrored)})  half ${f2(r.half)}  mirrored at the same moment ${f2(r.now)}  |  by the generator's own map: carried ${f2(r.law)}  (the other way ${f2(r.lawBack)}; at the same moment ${f2(r.lawNow)})${r.lawInk === null ? '' : `  carried in its colours ${f2(r.lawInk)}`}`);
    await (await page.$('#stage2')).screenshot({ path: path.join(outDir, s.name + '.png') });
    const hs = await page.evaluate(() => (window.orbiflow.fluid.hold ? window.orbiflow.fluid.hold() : null));
    console.log(`${s.name}: the hand: ${JSON.stringify(hs)}; errors: ${errs.length ? errs.join(' | ') : 'none'}`);
  } catch (e) { console.log(`${s.name}: FAILED ${String(e.message || e).slice(0, 300)}; errors: ${errs.join(' | ')}`); }
  await ctx.close();
}
await browser.close(); if (server) server.close();
