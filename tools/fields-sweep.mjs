#!/usr/bin/env node
// fields-sweep.mjs — the equations of the Waves (src/fields.js) on this machine's own graphics card, over the catalog of surfaces, plain and under laws of "Time + Color": does each field come to stand, does it hold at its walls, and does no
// wall show?
//
// Why: a field is worked out by steps on a grid with walls at any slant, in corners of a few degrees and down cusps, and an equation that is steady on forty surfaces grows without end on the next (the Pool did, on half of them, before the
// texels by its walls had steps of their own; and down a cusp between two mirrors after that). The unit tests have no card. By hand before a change to an equation, its numbers or the grid ships.
//
//   node tools/fields-sweep.mjs                              every surface of the catalog, each with none and three laws: some 2,600 fields, fifteen minutes on an M4
//   node tools/fields-sweep.mjs --part 0/6 --seconds 100     one part of six, as far as it comes in that time (so that several can go side by side)
//   node tools/fields-sweep.mjs --only '*642,oo' --equations pool,crystal --laws 1 --all     these, and a line for each
//   node tools/fields-sweep.mjs --beats --laws 4             under laws with a beat that moves every color on ("Coupled"): by that alone, and with offsets, colors and a time that turns round beside it (--laws 7: and six colors that go on by two)
//   node tools/fields-sweep.mjs --sizes 0.5,2 --laws 0       in other sizes of its waves: the Pool rose without end on thirty surfaces at the largest, where it had been looked at in the size it opens with
//   node tools/fields-sweep.mjs --ends --laws 0              each surface with each of its Lengths at the two ends of its slider: the Pool rose on four of them, where a long one brings two mirrors together
//
// A line for each field that is odd: a number that is none; larger or weaker than any wave of that equation; still rising once it has formed; bent at the walls far more than within; or, along the mirrors that change the colors, turn time round or
// cost half a period, much weaker than elsewhere or all of one phase, by which the wall would be a line (his word of Wed 30 Dec 2026: "I want to avoid the visible boundary that defines fundamental domain").
//
// Exit 0: none is odd. 1: some are. 2: a wrong call, or no graphics card for it.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { precoded } from './jets-list.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), opt = { part: [0, 1], seconds: 1e6, only: null, equations: null, laws: 3, sizes: [1], ends: false, beats: false, all: false }, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--part') opt.part = (argv[++i] || '0/1').split('/').map(Number);
  else if (a === '--seconds') opt.seconds = Number(argv[++i]) || 1e6;
  else if (a === '--only') opt.only = (argv[++i] || '').split(',').filter(Boolean);
  else if (a === '--equations') opt.equations = (argv[++i] || '').split(',').filter(Boolean);
  else if (a === '--laws') opt.laws = Math.max(0, Number(argv[++i]) || 0);
  else if (a === '--sizes') opt.sizes = (argv[++i] || '1').split(',').map(Number).filter((x) => x > 0);
  else if (a === '--ends') opt.ends = true;
  else if (a === '--beats') opt.beats = true;
  else if (a === '--all') opt.all = true;
  else { console.error(`unknown argument ${a}\nusage: node tools/fields-sweep.mjs [--part I/N] [--seconds S] [--only SURFACES] [--equations IDS] [--laws N] [--sizes LIST] [--ends] [--beats] [--all]`); process.exit(2); }
}

const TYPES = { '.js': 'text/javascript', '.html': 'text/html' };
const server = http.createServer((q, r) => {
  const at = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><canvas id="c"></canvas>'); return; }
  fs.readFile(at, (err, data) => { r.writeHead(err || !at.startsWith(root) ? 404 : 200, { 'content-type': TYPES[path.extname(at)] ?? 'application/octet-stream' }); r.end(err ? '' : data); });
});
await new Promise((up) => server.listen(0, '127.0.0.1', up));
const { chromium } = await loadPlaywright(), browser = await chromium.launch({ executablePath: resolveChromeBin(), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), page = await browser.newPage();
page.on('pageerror', (e) => console.log(`the page: ${e.message}`));
await page.goto(`http://127.0.0.1:${server.address().port}/`);

const card = await page.evaluate(async () => {
  const [mo, fd, st, tk, fs_, fg, gu] = await Promise.all(['model', 'fluid-domain', 'tc-store', 'tc-kernel', 'fields', 'field-gl', 'gl-utils'].map((f) => import(`/src/${f}.js`)));
  const gl = document.getElementById('c').getContext('webgl2');
  if (!gl) return '';
  const field = fg.createField(gl), surface = (sig, cut = null) => { const m = mo.makeModel(mo.parseSignature(sig)); if (cut) mo.setLen(m, ...cut); return { m, base: fd.baseFluidDomain(m) }; };
  let sets = 0;
  function planOf(m, base, law) { st.tcClear(); if (!law) return null; st.tcSet({ ...st.tcParse(law), sig: fd.tcSigOf(m) }); try { return fd.tcPlanOn(m, base)?.tc ?? null; } catch { return null; } }
  /**
   * Up to `most` laws that the surface takes: colors with offsets, a time that turns round, offsets of a half, colors alone, offsets of a third, three colors. `beats`: such as have a beat that moves the colors on, by one or by two of four, first alone.
   */
  window.lawsOf = (sig, most, beats) => {
    const { m, base } = surface(sig), laws = beats ? ['g0.1_c2', 'g0.1_c3'].slice(0, most) : [];
    if (!base) return null;
    const k = tk.tcGens(base).length, HALVES = ['0', '1'], heads = beats ? [['g0.1', 'c2', HALVES], ['g0.1_c2', 't2', ['0', 'r0']], ['g0.2', 'c4', ['0', '1', '2', '3']], ['g0.1_c2', 't2', HALVES], ['g0.2', 'c6', ['0', '1', '2', '3', '4', '5']]] : [['', 'c2_t2', HALVES], ['', 't2', ['0', 'r0']], ['', 't2', HALVES], ['', 'c2', HALVES], ['', 't3', ['0', '1', '2']], ['', 'c3', ['0', '1', '2']]];
    if (!k || k > 9) return laws;
    for (const [first, head, vals] of heads) {
      for (let x = Math.min(1024, vals.length ** k) - 1; x > 0 && laws.length < most; x--) {
        const v = Array.from({ length: k }, (_, i) => vals[Math.floor(x / vals.length ** i) % vals.length]).join('.'), law = [first, ...head.split('_').map((h) => `${h}.${v}`)].filter(Boolean).join('_');
        if (planOf(m, base, law)) { laws.push(law); break; }
      }
    }
    return laws;
  };
  /** The Lengths of a surface at the two ends of their sliders, as [cut, Length]. */
  window.endsOf = (sig) => { const { m } = surface(sig), { lo, hi } = mo.rangeOf(m); return mo.cutsOf(m).flatMap(({ id }) => [[id, lo], [id, hi]]); };
  window.look = (sig, equation, law, size, cut) => {
    const { m, base } = surface(sig, cut), tc = planOf(m, base, law), set = fs_.carryFields(null, fs_.buildFields(m, base, tc, { equation, size, shape: null }));
    set.stamp += `#${sets++}`;
    const need = field.wants(set);
    if (need.length) field.have(need.map((n) => n.name), need.map((n) => gu.compileProgramWithUniforms(gl, ...n.spec)));
    const t0 = performance.now();
    field.take(set);
    for (let i = 0; i < 40 && field.isForming(); i++) field.step({ whole: true });
    const { at: B, w: W } = field.read(), { w, h, map, x0, y0, dx } = set.grid, T = Math.round(W / w), { kinds } = set.piece, code = (i, j) => map[4 * (j * w + i) + 3], dear = kinds.map(({ t, r, p, f }) => !!r || p.some((c, k) => c !== k) || (f && Math.abs(t - 0.5) < 1e-9)), hasMirror = set.piece.walls.some((x) => x.flip && dear[x.vi]), tells = dear.map((is) => is && hasMirror);      // (over a wall that turns or slides nothing is forced to be a line)
    const all = { n: 0, sum: 0, bad: 0, top: 0, re: 0, im: 0 }, by = { n: 0, sum: 0, re: 0, im: 0 }, bend = { in: 0, inn: 0, wall: 0, walln: 0 };
    // (how much of a wave is of one phase: |Σ F²| for each field by itself, summed)
    const one = { all: 0, by: 0 }, done = () => { one.all += Math.hypot(all.re, all.im); one.by += Math.hypot(by.re, by.im); all.re = all.im = by.re = by.im = 0; };
    for (let t = 0; t < T; t++, done()) for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      if (code(i, j) !== 1) continue;
      const o = 4 * (j * W + t * w + i), a = B[o], b = B[o + 1], q = a * a + b * b;
      if (!Number.isFinite(q)) { all.bad++; continue; }
      all.n++; all.sum += q; all.re += a * a - b * b; all.im += 2 * a * b; all.top = Math.max(all.top, q);
      let isBy = false;
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = code(i + x, j + y), out = o + 4 * (y * W + x), back = o - 4 * (y * W + x);
        if (c < 1 && c >= 0 && tells[map[4 * ((j + y) * w + i + x) + 2]]) isBy = true;
        if (code(i - x, j - y) !== 1) continue;
        const d = (B[out] - 2 * a + B[back]) ** 2 + (B[out + 1] - 2 * b + B[back + 1]) ** 2;
        if (c === 1) { bend.in += d; bend.inn++; } else { bend.wall += d; bend.walln++; }
      }
      // (not down a cusp or a funnel, where the waves are let go out)
      if (isBy && (set.kind !== 'H' || Math.hypot(x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx) < 0.8)) { by.n++; by.sum += q; by.re += a * a - b * b; by.im += 2 * a * b; }
    }
    // (and as many steps again, twice: water that has come to rest stays as it is)
    let rises = 1;
    if (set.by === 'pool') {
      for (let k = 0; k < 2; k++) { field.take({ ...set, stamp: `${set.stamp}+${k}` }); for (let i = 0; i < 40 && field.isForming(); i++) field.step({ whole: true }); }
      const { at: C } = field.read(); let q = 0, n = 0; for (let t = 0; t < T; t++) for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) if (code(i, j) === 1) { const o = 4 * (j * W + t * w + i); q += C[o] ** 2 + C[o + 1] ** 2; n++; }
      rises = Math.sqrt(q / Math.max(1, n)) / Math.max(1e-9, Math.sqrt(all.sum / Math.max(1, all.n)));
    }
    return {
      rises, grid: `${w}x${h}x${T}`, steps: set.forms, ms: performance.now() - t0, forming: field.isForming(), err: gl.getError(), bad: all.bad, size: Math.sqrt(all.sum / Math.max(1, all.n)), top: Math.sqrt(all.top),
      bend: Math.sqrt(bend.wall / Math.max(1, bend.walln)) / Math.max(1e-9, Math.sqrt(bend.in / Math.max(1, bend.inn))), at: by.n, strong: by.n ? Math.sqrt(by.sum / by.n / Math.max(1e-30, all.sum / Math.max(1, all.n))) : 1, locked: by.n ? one.by / Math.max(1e-30, by.sum) : 0, whole: one.all / Math.max(1e-30, all.sum),
    };
  };
  return `${gl.getParameter(gl.RENDERER)}, ${fs_.EQUATION_IDS.join()}, ${gl.getExtension('EXT_color_buffer_float') ? 'whole' : 'half'}`;
});
if (!card) { console.error('no WebGL2 here'); process.exit(2); }

const equations = opt.equations ?? card.split(', ').at(-2).split(','), sigs = opt.only ?? precoded().filter((_, i) => i % opt.part[1] === opt.part[0]), until = Date.now() + 1000 * opt.seconds;
/** What is odd about a field, or ''. */
function oddOf(eq, r) {
  if (r.bad || r.err || r.forming) return r.err ? `the card says ${r.err}` : r.bad ? `${r.bad} are no numbers` : 'it does not come to stand';
  if (!(r.size > 1e-3) || r.top > (eq === 'pool' ? 30 : eq === 'quantum' ? 12 : 2.5)) return 'its size';
  if (!(r.rises < 1.5)) return `it rises, ${r.rises.toFixed(1)} times in eight tenths of the steps that it formed in`;
  // (the Quantum's rings go up a horn to its tip, finer than a texel in the end. And where a beat moves the colors on the Spirals' rings are long, so that two trains of them that meet at a wall, as they do between two cusps, bend there more than
  // anything within: up to 7.6 on the finest grids, and nothing of the wall is to be seen)
  if (r.bend > (eq === 'quantum' ? 12 : eq === 'spirals' && opt.beats ? 9 : 6)) return 'it is bent at the walls';
  if (r.at > 24 && r.strong < 0.2) return 'it is nothing along a mirror that changes the colors, turns time round or costs half a period';
  // (for the waves that are as strong everywhere, which a mirror could make of one phase all along it. The Pool's and the Quantum's are not, and in a small piece the whole of such a wave may be of one phase)
  return ['crystal', 'spirals', 'storm'].includes(eq) && r.at > 24 && r.locked > 0.9 && r.whole < 0.75 ? 'it is of one phase along such a mirror' : '';
}
let runs = 0, odd = 0, left = 0;
for (const sig of sigs) {
  if (Date.now() > until) { left++; continue; }
  const laws = await page.evaluate((a) => window.lawsOf(...a), [sig, opt.laws, opt.beats]), cuts = laws && opt.ends ? await page.evaluate((s) => window.endsOf(s), sig) : [null];
  if (!laws) continue;
  for (const law of [...(opt.beats ? [] : ['']), ...laws]) for (const cut of cuts) for (const size of opt.sizes) for (const eq of equations) {
    const r = await page.evaluate((a) => window.look(...a), [sig, eq, law, size, cut]).catch((e) => ({ failed: e.message.slice(0, 200) })), what = r.failed ?? oddOf(eq, r);
    runs++;
    if (what) odd++;
    if (what || opt.all) console.log(`${`${sig} ${law}${cut ? ` Length ${cut.join(': ')}` : ''}${size === 1 ? '' : ` at ${size}`}`.padEnd(26)} ${eq.padEnd(8)} ${what || 'as it should be'}${r.failed ? '' : `: ${r.grid}, ${r.steps} steps, ${r.ms.toFixed(0)} ms, size ${r.size.toFixed(2)}, top ${r.top.toFixed(2)}, bent ${r.bend.toFixed(1)}, along those mirrors ${r.strong.toFixed(2)} as strong and ${r.locked.toFixed(2)} of one phase`}`);
  }
}
console.log(`${card}: ${runs} fields on ${sigs.length - left} surfaces${left ? `, ${left} not reached` : ''}; ${odd ? `${odd} odd` : 'none odd'}`);
await browser.close(); server.close();
process.exitCode = odd ? 1 : 0;
