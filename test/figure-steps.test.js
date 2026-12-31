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
function pageOf(sig, fluid = {}) {
  const page = createPageState(), did = [], say = (what) => (...a) => { did.push(a.length ? `${what} ${a[0]}` : what); };
  Object.assign(page.view, { m: model(sig) });
  Object.assign(page.layout, { mainTab: 'surface', decomposing: false });
  page.print.kind = 'jets';
  page.choice.printExplicit = true;
  const parts = {
    disc: { setChart() {}, takeBack() {}, stop() {}, letGo() {} }, fluid, guests: { unfNow: () => null, guestKinds: { sync() {} } }, cuts: { ensureGeoFresh() {} }, meters: { fidelity: { suppress() {} }, getSkipLog: () => null, viewChanged() {} }, url: { address() {} },
    timeColor: { tcDialog: { close() {}, sync() {} } }, copies: { clocksSync() {} }, charts: { syncRingCopies() {} }, play: { syncAnimPause() {} },
    surfaceViews: { front: () => printedShape(page.view.m) || 'figure', coming: () => false }, body: { take: () => false, toCome: () => null, makeAhead: () => { did.push('the scissors\' figure is begun'); } },
    loop: { torusPrint: { tiled: false, reset: (mode) => { did.push(`${mode} on ${printedShape(page.view.m)}`); } } },
    layout: { both: () => false, roomy: () => false, invalidateLayouts() {}, redrawAll() { page.pane.dirty3 = true; } },
    printMenu: { syncPrintUI() {}, closePrintMenu() {}, applyPrint: (kind) => { page.print.kind = kind; return true; } },
  };
  const ask = { isKind: (kind) => page.view.m.kind === kind, paintingTorus: () => page.print.torusMode === 'paint', activeChart: () => 'disc', radialRefused: () => false }, workEl = { dataset: {} };
  const print = createPagePrint({ page, ask, parts, dom: { stage2: {}, stage3El: {}, workEl, slotMain: {}, slotSmall: {} } });
  const stage = { asked: false, loopState: () => ({ wantTick: stage.asked }), tick() { did.push('the figure before is drawn'); } };
  const surface = createPageDraw3({
    page, stage, still: false, RGB: [], spans: {}, shown3: () => true, pageFidelity: { getLastGlRendererSeen: () => true },
    ensureLayoutFresh() { say('the figure is posed')(); throw new Error('that far'); },
  });
  const draw = () => { try { surface.renderSurface({ t: 0, pace: null }); } catch (e) { if (e.message !== 'that far') throw e; } };
  const open = (s) => { page.view.m = model(s); print.takeUp(true); page.pane.dirty3 = true; };
  return { page, did, print, draw, open, stage };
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

// A fluid's first picture comes when its programs are made, some 0.3 to 3 s on a card that never saw them. The figure that was up before it wore the picture of the
// surface before, by a map of its own, and stood bare where a rule had been worn (24 Dec 2026).
test('after another print the figure waits for a fluid\'s first picture, and after another surface it is up as soon as it is made', async () => {
  let awaited = true, live = true;
  const { page, did, print, draw, open } = pageOf('o', { isAwaited: () => awaited, isActive: () => live }), turns = (n) => new Promise((done) => { setTimeout(done, 60 * n); });
  printedUnfold(model('o4'));                                                   // (this one's figure is there already)
  open('o4');
  assert.deepEqual([page.print.torusMode, did], ['paint', ['paint on painted']], 'a surface: at once');
  did.length = 0;
  open('o6');
  assert.equal(page.print.torusMode, 'coming', 'one whose figure is still to be made');
  await made(page);
  assert.deepEqual([page.print.torusMode, did, awaited], ['paint', ['paint on painted'], true], 'and is up without a picture (it wears the ground: below)');
  did.length = 0;
  print.setPrint('waves');
  await turns(3);
  draw();
  assert.deepEqual([page.print.torusMode, did], ['coming', []], 'a print: the figure stands in the one before');
  awaited = false;
  await made(page);
  assert.deepEqual([page.print.torusMode, did], ['paint', ['paint on painted']], 'and is dressed when there is a picture');
  // (from Plain it goes on bare, and is not dressed meanwhile in the print that he had taken off)
  awaited = true; did.length = 0;
  print.setPrint('plane'); print.setPrint('jets');
  assert.deepEqual([page.print.torusMode, page.print.surfacePrint, did], ['coming', 'jets', ['plane on painted']]);
  awaited = false;
  await made(page);
  assert.deepEqual(did, ['plane on painted', 'paint on painted']);
  // (a card that has let the engine go draws none: the figure does not wait for it)
  awaited = true; live = false; did.length = 0;
  print.setPrint('jets');
  assert.deepEqual([page.print.torusMode, did], ['paint', ['paint on painted']]);
  live = true; print.setPrint('waves');
  await turns(2);
  assert.equal(page.print.torusMode, 'coming');
  live = false;
  await made(page);
  assert.equal(page.print.torusMode, 'paint');
});

test('two letters in one frame: the figure of the first was never drawn, and the stage does not go on with it', async () => {
  // (a letter that waits behind a long frame comes in one frame with the next. The stage had the first one's coat and no figure for it: what it drew meanwhile was empty)
  const { page, did, draw, open, stage } = pageOf('o4');
  draw(); did.length = 0;
  stage.asked = true;                                                           // (a print that runs, a hand: something asks it for a frame)
  open('o99'); draw();
  assert.deepEqual([page.print.torusMode, did], ['coming', ['the figure before is drawn']], 'after one letter it goes on with the figure before');
  await made(page);
  draw(); did.length = 0;
  open('o'); open('o98'); draw();
  assert.deepEqual([page.print.torusMode, did], ['coming', ['paint on torus']], 'after two it draws nothing, and the canvas keeps its picture');
  open('o97'); draw();
  assert.deepEqual([page.print.torusMode, did], ['coming', ['paint on torus']], 'nor after a third');
  await made(page);
  draw();
  assert.deepEqual([page.pane.undrawn3, did], [false, ['paint on torus', 'paint on painted', 'the figure is posed']]);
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

test('with the Pattern in front the figure is made in spare time, for the tab to find it, and it is one thing in every picture of a drag', async () => {
  const { page, did, print } = pageOf('o');
  const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
  page.layout.mainTab = 'pattern';
  page.view.m = model('o47'); print.takeUp(true); print.makeFigure();
  assert.equal(makeUnfold(model('o48')).next().done, false);
  for (let i = 0; i < 300 && !makeUnfold(page.view.m).next().done; i++) await pause(10);
  assert.equal(makeUnfold(page.view.m).next().done, true, 'the tab would wait for it');
  assert.deepEqual(did, [], 'and nothing has been put on the stage');
  // (the next surface drops it; and one that is shown makes its own)
  page.view.m = model('o49'); page.layout.mainTab = 'surface'; print.makeFigure();
  await pause(60);
  assert.equal(makeUnfold(model('o49')).next().done, false);
  // (a slide gives another way into the picture, and not another mesh to be sent to the card)
  const m = model('o47'), { mesh, view } = printedUnfold(m);
  moveView(m, 0.3);
  const slid = printedUnfold(m);
  assert.equal(slid.mesh, mesh);
  assert.notDeepEqual(slid.view, view);
});

test('in Plain the figure stands bare, and no sheet is made of it', () => {
  const page = createPageState(), told = [];
  Object.assign(page.print, { torusMode: 'plane', kind: 'quotient' });
  const wear = createTorusPrint({ stage: { setTorusUnfold: (frame) => { told.push(frame); } }, stage2: {}, disc: { cellScale: 1 }, page, isDark: () => false });
  for (const sig of ['o7', '*444', '*432']) { page.view.m = model(sig); wear.reset('plane', 1); assert.equal(makeUnfold(page.view.m).next().done, false, sig); }
  // (what the stage is told is that it stands shut and bare: from the press of Unfold on the page has given it the figure that opens, whose drawing is the bare one until there is something to open)
  assert.deepEqual(told, Array.from({ length: 3 }, () => ({ t: 1, tile: 0, bare: true })));
});

test('a figure that is up before the first picture of a fluid wears the ground: neither the picture of the surface before, nor nothing', () => {
  const page = createPageState(), had = globalThis.document;
  Object.assign(page.print, { torusMode: 'paint', kind: 'jets' });
  Object.assign(page.layout, { mainTab: 'surface', decomposing: false });
  page.view.chartKind = 'disc';
  globalThis.document = { createElement: () => { const tile = { width: 0, height: 0, all: '' }, ctx = { fillRect: (...box) => { tile.all = `${ctx.fillStyle} ${box}`; } }; return Object.assign(tile, { getContext: () => ctx }); } };
  try {
    let awaited = true, dark = true, worn = [];
    const stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile: (tile) => { worn.push(tile && tile.all); } };
    const stage2 = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) }, disc = { cellScale: 1, setChart() {}, setZoom() {} };
    const wear = createTorusPrint({ stage, stage2, disc, page, isDark: () => dark, isAwaited: () => awaited });
    const put = (sig) => { page.view.m = model(sig); worn = []; wear.reset('paint', 1); return worn; };
    // (the donut, a flat pillow, the page's own figure, the pillow of a triangle and the ball)
    for (const sig of ['o', '333', '*642', '237', '532']) for (const night of [true, false]) {
      dark = night; awaited = true;
      assert.deepEqual(put(sig), [`${dark ? '#000000' : '#ffffff'} 0,0,8,8`], sig);
      awaited = false;
      assert.deepEqual(put(sig), [], sig + ': with a picture on the stage nothing is put on it before that one');
    }
    page.print.kind = 'waves'; awaited = dark = true;
    assert.deepEqual(put('*642'), ['#141418 0,0,8,8'], 'the Ripples have the other prints\' dark');
    page.print.kind = 'fields';
    assert.deepEqual(put('*642'), ['#000000 0,0,8,8'], 'and the Waves the Jets\'');
    page.print.kind = 'quotient'; awaited = true;
    assert.deepEqual(put('*642'), [null], 'a rule needs none');
  } finally { globalThis.document = had; }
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
