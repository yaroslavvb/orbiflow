// Two fingers on a flat surface that is seen on a ball, Riemann's sphere or the inverted plane: every picture of theirs is exposed from one sharp picture, as one finger's is (src/fluid-riemann-sheet-gl.js).
//
// They turn the ball and make it larger in one step, for the place between them never stands. Until Thu 31 Dec 2026 such a step was folded into the piece anew at each of its moments, up to 28 of them on a phone and 72 on a desk. In the telemetry of 24 to 30 Dec his Pixel 10
// lost seven pictures a second on these two maps while both fingers were on the glass, and 0.4 in the second after the lift. The class: whatever turns the ball and makes it larger or smaller at once (a twist of the two, a third finger, a trackpad's pinch in the tail of its slide, a
// wheel while Play turns the sphere). A strip is seen on neither map, and a plane that goes by itself (Play on the inverted plane) is no turn: that is the one pass's as before.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';
import { defaultRiemannView, euclidChartGeom, euclidChartsFor, euclidSubtype } from '../src/euclid-chart.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { CHART_PROGRAMS } from '../src/fluid-shaders-chart-shut.js';
import { axisTurn, mul3 } from '../src/gl-math.js';
import { makeModel, parseSignature } from '../src/model.js';
import { SHEET_MAX_TURN } from '../src/riemann-sheet.js';
import { ACTS, emptyHand } from '../tools/lib/page-twin/hand.mjs';
import { log } from '../tools/lib/page-twin/log.mjs';
import { placeOf, withoutName } from '../tools/lib/page-twin/play.mjs';
import { closePage, frame, openPage } from '../tools/lib/page-twin/window.mjs';
import { world } from '../tools/lib/page-twin/world.mjs';

const TEXTS = Object.fromEntries(Object.entries(CHART_PROGRAMS).map(([k, p]) => [k, p[1]])), nameOf = (d) => Object.keys(TEXTS).find((k) => d.src.endsWith(TEXTS[k])), programs = {}, ready = (k) => (programs[k] ??= shader(TEXTS[k]));
/** A step: px that the ball's middle goes to the right and down, degrees that the two fingers turn, and how much larger it makes the picture (a logarithm), about a place that far from the pane's middle, in parts of the pane. */
const STEPS = { 'a slow pinch': { dx: 2, dy: 0.5, log: 0.02 }, 'one of his': { dx: 5, dy: -3, log: 0.06 }, 'fingers that come together': { dx: -4, dy: 3, log: -0.08 }, 'a twist as well': { dx: 3, dy: 1, spin: 2, log: 0.05 }, 'a quick one': { dx: 12, dy: 5, log: 0.12 }, 'a slide that trembles': { dx: 14, dy: 2, log: -0.004 }, 'a third finger': { dx: 3, dy: 0, log: 5e-4, at: [40, -12] } };

/** The engine on a surface in one of the two maps; draw(step) gives what the card was handed for its third picture, and what the shutter says of it. */
function engine(sig, chart, device, zoom) {
  const model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), subtype = euclidSubtype(model), e = flatEngine(device), [W, H] = e.size, cellScale = model.cellScale || 1, picToDom = picToDomMatrix(model, piece);
  resetFlags(); setFlags({ 'fluid.bloom': false });
  e.f.setDomain(piece, { preserve: false, burst: false, chart });
  const view = defaultRiemannView(subtype, chart), G = euclidChartGeom(chart, W, H, { subtype, zoom, cellScale, riemannView: view });
  return { ...e, W, H, G, end() { resetFlags(); e.restore(); }, draw({ dx = 0, dy = 0, spin = 0, log: grown = 0, at = [0.12, -0.07] }, more = {}) {
    const by = [dy / G.Rpx, dx / G.Rpx, (spin * Math.PI) / 180], a = Math.hypot(...by), was = a ? mul3(axisTurn(...by.map((v) => v / a), -a), view) : view, before = { kind: 'E', Vi: picToDom.Vi, riemannView: was, zoomLogDelta: grown, zoomOffsetX: grown ? -at[0] * W : 0, zoomOffsetY: grown ? -at[1] * H : 0 };
    for (let i = 0; i < 3; i++) { e.draws.length = 0; assert.equal(e.f.render({ W, H, dpr: 2, chart, subtype, zoom, cellScale, scaleE: G.scaleE, riemannView: view, picToDom, dark: true, jets: true, before, open: 2, exposed: 1, taps: 8, shutter: 2, zooming: !!grown, ...more }), true); e.wait(1000 / 60); }
    return { draws: e.draws.filter(nameOf), taps: e.f.stats().flowTaps };
  } };
}
/** The program `k` as it was drawn in `draws`, ready to be run with what it was told; `reads`: what its samplers do. */
function told(draws, k, reads) {
  const d = draws.find((x) => nameOf(x) === k); if (!d) return null;
  const sh = ready(k), u = { ...d.u }, none = () => [0, 0, 0, 0]; for (const m of ['uSheetStep', 'uSpanStride']) if (u[m]) u[m] = [0, 3, 6].map((i) => u[m].slice(i, i + 3));
  sh.set({ uSymM: [], uSymT: [], uSoft: 0, ...u, uNoJit: 1, uHasLinMip: 0, uDye: none, uLinMip: none, uChildDye: none, uChildStars: none, uSheet: none, uSpan: none, ...reads });
  return { sh, u: d.u };
}

test('every wallpaper group on both maps, and the rosettes on the sphere, at every level of the quality, on a phone, a tablet and a desk: a step that turns the ball and makes it larger is read from the sheet', () => {
  const FLAT = ['2222', ...EUCLID_WALLPAPERS.filter((sig) => sig !== '2222'), '3•', '5•', '∗2•', '∗5•'], DEVICES = ['phone', 'tablet', 'desktop'], names = Object.keys(STEPS), twice = { 1: 0, 2: 0 };
  let n = 0;
  for (const [i, sig] of FLAT.entries()) for (const chart of euclidChartsFor(euclidSubtype(makeModel(parseSignature(sig)))).filter((c) => c === 'riemann' || c === 'inverted')) {
    const device = DEVICES[(i + (chart === 'inverted' ? 1 : 0)) % 3], J = engine(sig, chart, device, chart === 'inverted' ? 1.75 : [1, 1.75, 6][i % 3]);
    try {
      for (const [k, name] of names.entries()) {
        const { draws, taps } = J.draw(STEPS[name], { tier: (i + k) % 4 }), what = `${sig}, ${chart}, a ${device}, level ${(i + k) % 4}, ${name}`; n++; twice[taps.passes]++;
        assert.ok(taps.sheet > 0 && !draws.some((d) => nameOf(d) === 'shut') && draws.filter((d) => nameOf(d) === 'bake').length === 1, `${what}: ${draws.map(nameOf)}`);
        // (and it is as long, and has as many moments, as the rule asks for its way: test/fluid-soft-end.test.js has that of the turn and of the zoom)
        assert.ok(taps.total >= 2 && taps.steps >= 1 && taps.steps <= 2, `${what}: ${JSON.stringify(taps)}`);
      }
      // (what the sheet is not for: a step of more than a sixth of a turn, or that much growth, and a plane that goes besides)
      const far = { dx: (1.1 * SHEET_MAX_TURN * J.G.Rpx) / 1, log: 0.05 }; if (chart === 'riemann') assert.ok(J.draw(far).draws.some((d) => nameOf(d) === 'shut'), `${sig}: a turn of more than the sheet is for`);
      assert.ok(J.draw({ dx: 4, log: 1.1 * SHEET_MAX_TURN }).draws.some((d) => nameOf(d) === 'shut'), `${sig}, ${chart}: a zoom of more than the sheet is for`);
    } finally { J.end(); }
  }
  assert.ok(n > 200 && twice[1] > 4 && twice[2] > 80, `${n} steps, ${JSON.stringify(twice)} in one pass and in two`);
});

test('the sheet holds what such a step reaches: past each side of the picture as far as the zoom and the turn go together, so that no moment there is painted by the reader', () => {
  let asked = 0;
  for (const device of ['phone', 'tablet', 'desktop']) for (const [chart, zoom] of [['riemann', 3], ['inverted', 1.75]]) {
    const J = engine('442', chart, device, zoom), { W, H } = J;
    try {
      for (const name of ['a slow pinch', 'one of his', 'fingers that come together', 'a twist as well', 'a slide that trembles', 'a third finger']) {
        const { draws, taps } = J.draw(STEPS[name]), seen = { painted: 0, sheet: 0, span: 0 }, count = (k) => () => { seen[k]++; return [0.5, 0.5, 0.5, 1]; }, reads = { uDye: count('painted'), uSheet: count('sheet'), uSpan: count('span') };
        assert.ok(taps.sheet > 0, `${device}, ${chart}, ${name}: from the sheet`);
        for (const k of taps.passes === 2 ? ['sum', 'span'] : ['read']) {
          const p = told(draws, k, reads), [kx, ky] = p.u.uInvPxScale, off = k === 'span' ? p.u.uSheetOff : [0, 0]; Object.assign(seen, { painted: 0, sheet: 0, span: 0 });
          for (let i = 0; i <= 12; i++) for (const [x, y] of [[(i / 12) * (W - 2) + 1, 1], [(i / 12) * (W - 2) + 1, H - 1], [1, (i / 12) * (H - 2) + 1], [W - 1, (i / 12) * (H - 2) + 1], [(i / 12) * W, 0.5 * H]]) { assert.ok(p.sh.run({ gl_FragCoord: [x / kx + off[0], (H - y) / ky + off[1], 0, 1] })?.o); asked++; }
          assert.equal(seen.painted, 0, `${device}, ${chart}, ${name}, ${k}: ${seen.painted} moments by the picture's sides are painted by the reader itself`);
          if (k === 'sum') assert.ok(seen.sheet === 0 && seen.span > 0, `${device}, ${chart}, ${name}: ${seen.sheet} reads of the first sheet by the second pass`);
        }
      }
    } finally { J.end(); }
  }
  assert.ok(asked > 2000, `${asked} pixels`);
});

test('two fingers that slide tremble, and some of their steps have a zoom and some none: a hair of a zoom beside a turn, and a hair of a turn beside a zoom, change nothing in the picture', () => {
  // (the two go by other ways through the shaders: a place that only turns goes by the turn from moment to moment, one that grows as well is turned as it is read. An ink that lies on the ball is told by where a read of it stands)
  // (but for one thing: in a zoom alone the average of the light goes by the pixels of now, and with a turn beside it by those of then, as in the one pass: test/riemann-light.test.js. So a zoom is asked here without that average, uUseMip)
  const ink = ([x, y]) => 0.5 + 0.3 * Math.sin(x / 3.1) * Math.cos(y / 2.3), hair = { zoom: 1e-7, px: 0.02 }; let seen = 0, most = 0, few = 0; const apart = [];
  for (const device of ['phone', 'desktop']) for (const [chart, zoom] of [['riemann', 1], ['riemann', 1.75], ['inverted', 1.75]]) {
    const J = engine('2222', chart, device, zoom), { W, H, G } = J;
    try {
      // (the third is so quick that a short exposure which the second sheet does not hold, by the ball's edge, is laid by a few of its moments: sheetSpanFew)
      // (and in the steps before it the second pass has its moments where each pixel's own share of one puts them, as in a step too long for them to stand close: the turn goes by that share with the zoom)
      for (const [one, other] of [[{ dx: 5, dy: 2 }, { dx: 5, dy: 2, log: hair.zoom }], [{ dx: 18, dy: -4 }, { dx: 18, dy: -4, log: -hair.zoom }], [{ dx: 44, dy: 6 }, { dx: 44, dy: 6, log: hair.zoom }], [{ log: 0.05 }, { log: 0.05, dx: hair.px }], [{ log: -0.1 }, { log: -0.1, dy: hair.px }]]) {
        const pictures = [one, other].map((step) => {
          const { draws, taps } = J.draw(step), light = {}; assert.ok(taps.sheet > 0, `${JSON.stringify(step)}: from the sheet`); if (draws.some((d) => d.u.uSpanFew > 0)) few++;
          for (const k of ['bake', ...(taps.passes === 2 ? ['span', 'sum'] : ['read'])]) {
            const place = (uv) => [(uv[0] - p.u.uSheetMap[0]) / p.u.uSheetMap[2], (uv[1] - p.u.uSheetMap[1]) / p.u.uSheetMap[3]], on = (uv) => { const v = ink(place(uv)); return [v, 0.8 * v, 1 - v, 0.6]; }, dye = (uv, lod = 0) => { const v = (1 + 0.1 * lod) * (0.8 + 0.12 * Math.sin(2 * Math.PI * uv[0]) * Math.cos(2 * Math.PI * uv[1])); return [0.2, 0.3, 0.25, 0.5].map((c) => c * v); };
            const p = told(draws, k, { uSheet: on, uSpan: on, uDye: dye, ...(one.dx || one.dy ? null : { uUseMip: 0 }), ...(k === 'sum' && one.dx < 44 ? { uNoJit: 0, uTurn: 5 } : null) }), [kx, ky] = p.u.uInvPxScale, off = k === 'bake' || k === 'span' ? p.u.uSheetOff : [0, 0];
            // (places of the picture, and of the ball's edge, where the most of them are)
            const at = Array.from({ length: 24 }, (_, i) => [((i * 0.618 + 0.1) % 1) * W, ((i * 0.382 + 0.2) % 1) * H]); for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12, r = G.Rpx - [1.5, 4, 12][i % 3]; if (chart === 'riemann') at.push([G.cx + r * Math.cos(a), G.cy + r * Math.sin(a)]); }
            light[k] = at.filter(([x, y]) => x > 0 && y > 0 && x < W && y < H).map(([x, y]) => p.sh.run({ gl_FragCoord: [x / kx + off[0], (H - y) / ky + off[1], 0, 1] })?.o ?? [0, 0, 0, 0]);
          }
          return light;
        });
        assert.deepEqual(Object.keys(pictures[0]), Object.keys(pictures[1]));
        for (const k of Object.keys(pictures[0])) pictures[0][k].forEach((o, i) => { const d = Math.max(...o.map((v, c) => Math.abs(v - pictures[1][k][i][c]))); seen++; most = Math.max(most, d); if (d >= 1.5 / 255) apart.push([d, `${device}, ${chart} at ${zoom}, ${JSON.stringify(one)} and ${JSON.stringify(other)}, ${k}, the place ${i}: ${o} and ${pictures[1][k][i]}`]); });
      }
    } finally { J.end(); }
  }
  // (a moment that stands on the very line past which the readers paint it themselves goes either way, and here what they paint is another ink than what they read: one place in a thousand)
  assert.ok(apart.length <= seen / 1000 + 1 && apart.every(([d]) => d < 0.02), `${apart.length} of ${seen} places: ${apart.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, what]) => what).join('; ')}`);
  assert.ok(seen > 1800 && few > 6, `${seen} places, apart by ${most} at the most; ${few} pictures with short exposures of a few moments`);
});

// ---- the whole page

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
after(() => { closePage(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
/** The page of this tree, or another one (PINCH_PAGE), to see this fail. */
function builtPage() {
  if (process.env.PINCH_PAGE) return fs.readFileSync(process.env.PINCH_PAGE, 'utf8');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'two-fingers-')); const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;                       // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
}
test('on the page: two fingers, slow and quick, whose middle goes on, a twist of them, and a trackpad\'s pinch in the tail of its slide: from the third picture on each is read from the sheet, on both maps and at three sizes', async () => {
  const html = withoutName(builtPage()), next = async (act = null) => { await frame(act, 1000 / 60); log.lines.length = log.looked.length = 0; }, errors = [], told = [];
  const flow = () => world.window.orbiflow.fluid().flowTaps, wheel = (dx, dy, pinch = false) => ACTS.wheel({ x: 0.55, y: 0.45, dx, dy, pinch }), touch = (what, [x, y], id) => ACTS[what]({ x, y, type: 'touch', id });
  for (const device of ['pixel-10', 'ipad-chrome', 'laptop']) for (const chart of ['riemann', 'inverted']) {
    Object.assign(log, { lines: [], looked: [], where: null });
    await openPage(html, placeOf({ device, address: `#k=*442&chart=${chart}&print=jets&z=1.75`, theme: 'dark' })); emptyHand();
    try {
      const { width: W, height: H } = world.document.querySelector('#c2').getBoundingClientRect(), rest = async (n) => { for (let i = 0; i < n; i++) await next(); };
      /** n pictures of two fingers, apart from a to b (parts of the width), the middle going (dx, dy) px and the line between them turning by `spin` a picture. → by which way each was exposed */
      const two = async ({ a, b, n, dx, dy = 0, spin = 0 }) => {
        const at = (k) => { const r = a * (b / a) ** (k / n) * W, th = spin * k, x = 0.5 * W + dx * k, y = 0.5 * H + dy * k; return [[(x - r * Math.cos(th)) / W, (y - r * Math.sin(th)) / H], [(x + r * Math.cos(th)) / W, (y + r * Math.sin(th)) / H]]; }, ways = [];
        await next(() => at(0).forEach((p, i) => touch('down', p, 7 + i)));
        for (let k = 1; k <= n; k++) { await next(() => at(k).forEach((p, i) => touch('move', p, 7 + i))); ways.push(flow()); }
        await next(() => at(n).forEach((p, i) => touch('up', p, 7 + i))); await rest(50);
        return ways;
      };
      // (what a picture that moves is drawn with comes once one has moved, and none of it under a hand; and the sheets are made while the picture rests)
      for (let i = 0; i < 6 && !((await two({ a: 0.2, b: 0.21, n: 4, dx: 1 })).at(-1)?.sheet > 0); i++) for (let k = 0; k < 400 && (k < 60 || world.window.orbiflow.fluid().owed > 0); k++) await next();
      for (const [name, hand] of Object.entries({
        // (in this order none of them comes to the end of the sphere's zoom, where nothing grows any more)
        'slow, 2 px a picture': () => two({ a: 0.12, b: 0.3, n: 40, dx: 2 }), 'together again, with a twist': () => two({ a: 0.32, b: 0.1, n: 24, dx: -1.5, dy: 1, spin: 0.02 }), 'quick, 6 px and 9 % a picture': () => two({ a: 0.06, b: 0.34, n: 20, dx: 6, dy: -2 }),
        'a trackpad': async () => { const ways = []; for (let k = 0; k < 8; k++) await next(() => wheel(14, 4)); for (let k = 0; k < 12; k++) { await next(() => wheel(0, 8, true)); ways.push(flow()); } await rest(60); return ways; },
      })) {
        const ways = await hand(), from = ways.slice(2), folded = from.filter((t) => t && !(t.sheet > 0)).length, sharp = from.filter((t) => !t).length;
        told.push(`${device}, ${chart}, ${name}: ${folded} of ${from.length} folded anew`);
        if (folded || sharp) errors.push(`${device}, ${chart}, ${name}: ${ways.map((t) => (!t ? '.' : t.sheet > 0 ? 's' : '1')).join('')} (s: from the sheet, 1: every moment folded into the piece, .: sharp)`);
      }
    } finally { closePage(); }
  }
  assert.equal(told.length, 24);
  assert.deepEqual(errors, []);
});
