// The figure that wears the print takes longer to make than all else that a surface asks for as it is opened (that of oooo 348 ms on his phone, after those of
// o, oo and ooo on the way to it). So: it is what it was before it was made faster; whether there is one is said without it; it is made once; and it is made in
// steps, with the page's turn between them (src/printed-unfold.js, makeUnfold; src/page-print.js, takeUp).
// His ask of Wed 23 Dec 2026, 12:40: "problems with rendering speed, drops in frames, hitches".
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SURFACES, figureSums } from './_figure-sums.js';
import { moveView } from './_skin-helpers.js';
import { makeModel, parseSignature, cutsOf, setLen, setTw } from '../src/model.js';
import { printedShape } from '../src/printed-shapes.js';
import { makeUnfold, printedUnfold } from '../src/printed-unfold.js';
import { createPageState } from '../src/page-state.js';
import { createPagePrint } from '../src/page-print.js';
import { createPageDraw3 } from '../src/page-draw3.js';
import { createTorusPrint } from '../src/torus-print.js';
import { loop } from '../src/loop.js';
import { requestFrame, cancelFrame } from '../src/ahead.js';

const model = (sig) => makeModel(parseSignature(sig)), CELL = { inverse: [0.5, 0.11, -0.07, -0.5] };

// (first in the file: no figure is made yet. The whole catalogue asked so was 15.8 MB of meshes, and 20 to 100 ms at each letter typed in the Pattern)
test('whether a surface wears its print is said without its figure', () => {
  const models = SURFACES.map(model), before = process.memoryUsage().arrayBuffers;
  for (const m of models) printedShape(m);
  const made = process.memoryUsage().arrayBuffers - before;
  assert.ok(made < 1e5, `${made} bytes of lists were made to say it`);
});

test('made in steps the figure is the same, whatever moves the pattern between them, and nothing is left to make', () => {
  // (one of each kind, none of them made yet: painted in the three geometries, with a cross-cap, with a front and a back that run on, two and three holes, a flat pillow and one of the disc)
  const SOME = ['oooo', 'o2223', '*333', '*532', '2*x', '22f', '22i', 'oo', 'ooo', '442', '237'];
  const atOnce = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('./_figure-sums.js', import.meta.url)), ...SOME], { encoding: 'utf8' }));
  for (const sig of SOME) {
    const m = model(sig), steps = makeUnfold(m);
    assert.equal(steps.next().done, false, sig + ': the first step comes after the page has had its turn');
    for (let k = 1; !steps.next().done; k++) {
      if (m.kind === 'H') { moveView(m, 0.4); for (const c of cutsOf(m)) { setTw(m, c.id, 0.1 * k); setLen(m, c.id, c.len * 1.05); } }
    }
    assert.equal(makeUnfold(model(sig)).next().done, true, sig + ': something is left to make');
    assert.equal(JSON.stringify(figureSums(sig)), JSON.stringify(atOnce[sig]), sig + ': another figure than the one that another page made at once');
  }
  for (const sig of ['o', '**', '1', '23']) assert.equal(makeUnfold(model(sig)).next().done, true, sig + ' has no figure to make');
});

test('a figure is made once: another surface and back again makes nothing', () => {
  const meshOf = (sig) => printedUnfold(model(sig), CELL).mesh, tri = (m) => printedUnfold(m, CELL).mesh.at(1).tri;
  const two = meshOf('oo'), sevens = meshOf('777'), sheet = meshOf('o2').at(1), pillow = tri(model('2222'));
  for (const sig of ['ooo', '22222', '632', 'o3']) meshOf(sig);
  assert.equal(meshOf('oo'), two);
  assert.equal(meshOf('777'), sevens);
  assert.equal(meshOf('o2').at(1), sheet);
  // (a pillow's Length and Twist lay the pattern on it anew, and leave the ball and its triangles)
  const m = model('2222');
  m.st.len *= 1.2; m.st.tw = 0.3;
  assert.equal(tri(m), pillow);
});

/** The page's print and its Surface with nothing else of the page: what they ask of the others is written down in `did`. */
function pageOf(sig) {
  const page = createPageState(), did = [], say = (what) => (...a) => { did.push(a.length ? `${what} ${a[0]}` : what); };
  Object.assign(page.view, { m: model(sig) });
  Object.assign(page.layout, { mainTab: 'surface', decomposing: false });
  page.print.kind = 'jets';
  page.choice.printExplicit = true;
  const parts = {
    disc: { setChart() {}, setZoom() {} }, fluid: {}, guests: { unfNow: () => null }, cuts: { ensureGeoFresh() {} }, meters: { fidelity: { suppress() {} } },
    surfaceViews: { front: () => printedShape(page.view.m) || 'figure' },
    loop: { torusPrint: { tiled: false, reset: (mode) => { did.push(`${mode} on ${printedShape(page.view.m)}`); } } },
    layout: { both: () => false, invalidateLayouts() {}, redrawAll() { page.pane.dirty3 = true; } },
    printMenu: { syncPrintUI() {}, closePrintMenu() {} },
  };
  const ask = { paintingTorus: () => page.print.torusMode === 'paint', activeChart: () => 'disc' }, workEl = { dataset: {} };
  const print = createPagePrint({ page, ask, parts, dom: { stage2: {}, stage3El: {}, workEl, slotMain: {}, slotSmall: {} } });
  const surface = createPageDraw3({
    page, stage: { loopState: () => ({ wantTick: false }) }, still: false, RGB: [], spans: {}, shown3: () => true, pageFidelity: { getLastGlRendererSeen: () => true }, fstate: {},
    ensureLayoutFresh() { say('the figure is posed')(); throw new Error('that far'); },
  });
  const draw = () => { try { surface.renderSurface({ t: 0, pace: null }); } catch (e) { if (e.message !== 'that far') throw e; } };
  const open = (s) => { page.view.m = model(s); print.takeUp(); page.pane.dirty3 = true; };
  return { page, did, print, draw, open };
}
const made = async (page) => { for (let i = 0; i < 2000 && page.print.torusMode === 'coming'; i++) await new Promise((done) => { setTimeout(done, 1); }); };

test('a letter typed makes no figure: the Surface keeps the one before until the new one stands', async () => {
  const { page, did, draw, open } = pageOf('o');
  open('o4');
  assert.equal(page.print.torusMode, 'coming');
  draw();
  assert.deepEqual(did, [], 'the figure before stays as it is, and no print is laid on it');
  assert.equal(page.pane.dirty3, true, 'and the new one is still to be drawn');
  await made(page);
  assert.deepEqual(did, ['paint on painted']);
  draw();
  assert.deepEqual(did, ['paint on painted', 'the figure is posed']);
  // (once made, it is there at the letter)
  open('o4');
  assert.equal(page.print.torusMode, 'paint');
});

test('the next letter drops what was being made for the last; and whoever needs the figure has it at once', async () => {
  const { page, did, print, open } = pageOf('o');
  for (const s of ['o5', 'o55', 'o555']) open(s);
  await made(page);
  assert.deepEqual(did, ['paint on painted'], 'one figure, the last one, is dressed');
  open('o66');
  print.syncTorus();                                                            // (another tab, a cut, Unfold: any of them)
  assert.equal(page.print.torusMode, 'paint');
  await new Promise((done) => { setTimeout(done, 80); });
  assert.deepEqual(did, ['paint on painted', 'paint on painted'], 'and it is not dressed again after');
  // in the Pattern nothing of it is made; and beside the pattern, with the scissors on, it is there at once
  page.layout.mainTab = 'pattern'; open('o77');
  assert.equal(page.print.torusMode, '');
  page.layout.mainTab = 'surface'; page.layout.decomposing = true; open('o88');
  assert.equal(page.print.torusMode, 'paint');
});

// What waits for time that the pictures leave (loop.js) has its turn, on a screen of 120 Hz, in a beat without a picture; and a phone on which one picture in
// sixteen is late has none. The Jets never rest: under them the surface before would have stood for ever, had it no turn of its own (soon).
test('pictures that leave no time over do not keep the new figure away', async () => {
  const { page, did, open } = pageOf('o');
  let t = 0, frame = 0;
  loop.configure({
    pacer: { div: () => 2 }, beforeFrame: () => ({ run: true, keepGoing: true }),
    requestFrame: (cb) => { frame = setTimeout(() => cb(t += 25), 1); return 1; }, cancelFrame: () => clearTimeout(frame),
  });
  loop.request('the Jets');
  try {
    open('o56');
    await made(page);
    assert.deepEqual(did, ['paint on painted']);
  } finally {
    loop.close();
    loop.configure({ pacer: null, beforeFrame: null, requestFrame, cancelFrame });
  }
});

test('in Plain the figure stands bare, and no sheet is made of it', () => {
  const page = createPageState(), told = [];
  Object.assign(page.print, { torusMode: 'plane', kind: 'quotient' });
  const wear = createTorusPrint({ stage: { setTorusUnfold: (frame) => { told.push(frame); } }, stage2: {}, disc: { cellScale: 1 }, page, isDark: () => false });
  for (const sig of ['o7', '*444', '*432']) { page.view.m = model(sig); wear.reset('plane', 1); assert.equal(makeUnfold(page.view.m).next().done, false, sig); }
  assert.deepEqual(told, [null, null, null]);
});

test('the figure of every surface is the one it was before it was made faster', () => {
  const lines = JSON.parse(fs.readFileSync(new URL('./fixtures/figure-sums.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(lines).sort(), [...SURFACES].sort());
  for (const sig of SURFACES) {
    const line = figureSums(sig), was = lines[sig];
    assert.deepEqual([line.length, ...line.slice(0, 2)], [was.length, ...was.slice(0, 2)], sig + ': another drawing');
    // (on another chip the code of before is away from itself too, by up to a half of what is let pass here)
    was.forEach((v, i) => { if (i > 1) assert.ok(Math.abs(line[i] - v) < (i > 2 ? 0.002 : 0.02) * Math.max(1, Math.abs(v)), `${sig}: number ${i} of its line is ${line[i]}, and was ${v}`); });
  }
});
