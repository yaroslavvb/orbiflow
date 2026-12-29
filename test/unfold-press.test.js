// A press of Unfold and the end of it, one picture at a time: nothing on the way leaps for a single one. What stood in the way on Thu 24 Dec 2026 was each time the picture of before, shown as if it were the
// next: in the middle of a wider pane, drawn out from a square to the pane's shape, worn whole by the figure with the names of its ends in it; and one that was smeared as if a hand had zoomed.
// His asks of Wed 23 Dec 2026, 22:45 to 23:08: "when I click unfold it teleports", "like blurriness".
import test from 'node:test';
import assert from 'node:assert/strict';
import { boxOnItsWay, heldPlace, onItsWay } from '../src/picture-place.js';
import { createDisc } from '../src/disc.js';
import { decode, makeModel, parseSignature } from '../src/model.js';
import { createPageState } from '../src/page-state.js';
import { createPagePrint } from '../src/page-print.js';
import { createTorusPrint } from '../src/torus-print.js';
import { createBodyFigure } from '../src/body-figure.js';
import { giveFigure, printedShape } from '../src/printed-shapes.js';
import { makeOpen } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';
import { loop } from '../src/loop.js';
import { cancelFrame, requestFrame } from '../src/ahead.js';
import { backTo, printFrame } from '../src/printed-unfold.js';
import { poincareOf, seenAt } from '../src/disc-pole.js';
import { apply } from '../src/three-planes.js';
import { shapeOf } from './_open-helpers.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';

/** Where a point of the picture, 0 to 1 across and down, stands on the screen, as the browser lays it: the shape kept, all of it in the box or the box full of it, from the place given. */
function stands(was, now, held, [u, v]) {
  const a = now.width / was.width, b = now.height / was.height, k = held.fit === 'contain' ? Math.min(a, b) : Math.max(a, b);
  return [now.left + held.x + u * was.width * k, now.top + held.y + v * was.height * k];
}

test('a picture that was drawn for another size of its pane stands where it stood on the screen, and as large, wherever the shape of the pane allows it', () => {
  // (an iPad and a laptop: the small pane beside the figure goes and its width comes to the figure's; a phone, where the pane grows downward or upward; a narrow pane, where nothing but the shape can be kept)
  for (const [what, was, now, as, k] of [
    ['a laptop', { left: 0, top: 110, width: 1016, height: 894 }, { left: 0, top: 110, width: 1376, height: 894 }, 'contain', 1],
    ['a pane that has become lower too', { left: 0, top: 110, width: 1016, height: 894 }, { left: 0, top: 110, width: 1376, height: 800 }, 'contain', 800 / 894],
    ['a phone', { left: 6, top: 420, width: 421, height: 361 }, { left: 6, top: 160, width: 421, height: 621 }, 'contain', 1],
    ['a narrow pane', { left: 10, top: 380, width: 538, height: 239 }, { left: 18, top: 120, width: 523, height: 409 }, 'contain', 523 / 538],
  ]) {
    const held = heldPlace(was, now, [0.5, 0.5]);
    assert.equal(held.fit, as, what);
    assert.ok(Math.abs(held.k - k) < 1e-12, `${what}: ${held.k} times as large`);
    for (const at of [[0.5, 0.5], [0.37, 0.5]]) {
      const [x, y] = stands(was, now, heldPlace(was, now, at), at);
      assert.ok(Math.hypot(x - was.left - at[0] * was.width, y - was.top - at[1] * was.height) < 1e-9, `${what}: it has gone to ${x}, ${y}`);
    }
  }
  const box = { left: 3, top: 4, width: 500, height: 400 };
  assert.equal(heldPlace(box, { ...box }), null, 'nothing is said of the same box');
  assert.equal(heldPlace(box, { ...box, width: 500.3, left: 3.1 }), null, 'nor of a part of a pixel');
  assert.equal(heldPlace(box, { ...box, width: 0 }), null, 'nor of a pane that is not there');
  assert.ok(heldPlace(box, { ...box, left: 40 }), 'but where the pane has only gone elsewhere the picture stays');
});

test('to its place in another pane the figure goes, from where it stood and as large, and its last picture goes with it', () => {
  const was = { x: 508, y: 557, r: 300 }, now = { x: 640, y: 420, r: 510 };
  assert.deepEqual(onItsWay(was, now, 0), was);
  assert.deepEqual(onItsWay(was, now, 1), now);
  let last = was;
  for (let i = 1; i <= 20; i++) { const at = onItsWay(was, now, i / 20); assert.ok(at.x > last.x && at.y < last.y && Math.abs(at.r / last.r - (510 / 300) ** 0.05) < 1e-9, 'straight there, and larger by as much in each part of the way'); last = at; }
  // The last picture of before, laid so that the figure in it stands where the new one does.
  const box = { left: 0, top: 110, width: 1016, height: 894 };
  assert.deepEqual(boxOnItsWay(box, was, was), box, 'at first where it was');
  for (const s of [0.3, 1]) {
    const at = onItsWay(was, now, s), laid = boxOnItsWay(box, was, at), of = (v, from, size, to, wide) => to + ((v - from) / size) * wide;
    assert.ok(Math.abs(of(was.x, box.left, box.width, laid.left, laid.width) - at.x) < 1e-9 && Math.abs(of(was.y, box.top, box.height, laid.top, laid.height) - at.y) < 1e-9);
    assert.ok(Math.abs(laid.width / box.width - at.r / was.r) < 1e-12 && Math.abs(laid.height / box.height - at.r / was.r) < 1e-12);
  }
});

/** The Pattern's own disc over a card that keeps nothing. draw(): one picture later, was the last one smeared by a zoom? */
function discOf(t) {
  const { gl } = createMockGl({
    uniforms: 'program',
    own: () => ({
      ARRAY_BUFFER: 0x8892, STATIC_DRAW: 0x88e4, LINEAR_MIPMAP_LINEAR: 0x2703, SRGB8_ALPHA8: 0x8c43, TRIANGLE_STRIP: 0x0005,
      isContextLost: () => false, getExtension: () => null, getParameter: () => 4096, pixelStorei() {}, generateMipmap() {}, deleteBuffer() {}, scissor() {}, enableVertexAttribArray() {},
      vertexAttribPointer() {}, vertexAttribDivisor() {}, drawArraysInstanced() {}, drawElements() {}, drawElementsInstanced() {},
    }),
  });
  const flat = () => new Proxy({ measureText: () => ({ width: 14 }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
  const rect = () => ({ left: 0, top: 0, width: 800, height: 600 });
  const canvas = fakeCanvas({ gl, width: 1600, height: 1200, className: 'chain-gl', getBoundingClientRect: rect });
  const overlay = fakeCanvas({ ctx2d: flat, width: 1600, height: 1200, parentElement: canvas.parentElement, without: ['style', 'remove'], getBoundingClientRect: rect });
  const page = swapGlobals({
    document: { createElement: () => canvas }, window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }) },
    Path2D: class { moveTo() {} lineTo() {} closePath() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} rect() {} },
  });
  t.after(page.restore);
  let clock = 2000;
  t.mock.method(globalThis.performance, 'now', () => clock);
  const disc = createDisc(overlay), model = decode('k=238'), collar = [[{ T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1], poly: [[0, 0, 1], [0.2, 0, 1], [0, 0.2, 1]] }]];
  return {
    disc,
    draw(chart) {
      clock += 16.7;
      disc.draw({ kind: 'H', chart, print: 'chain', model, colors: ['#18a'], names: ['c0'], collar, scene: { cones: [{ f: 0, p: [0, 0, 1] }], lines: [], rims: [], funnels: [] }, zoom: disc.zoom, underPaint() {} });
      return disc.blurInfo().blurActive;
    },
  };
}

test('a picture that the figure reads is never smeared as a zoom, however near the disc is laid for it; one under a hand is', (t) => {
  const { disc, draw } = discOf(t);
  for (const chart of ['disc', 'klein']) {
    disc.setChart(chart); disc.setZoom(1); draw(chart);
    disc.setZoomAbout(1.22);
    assert.equal(draw(chart), true, `${chart}: a wheel`);
    // (at the place where the figure goes over from the tile's own picture to the Pattern's the disc is laid 1.6 to 3 times nearer or farther at one stroke, and the picture after that was smeared from the
    // middle outward: 109 levels over 22 % of the pane on *642 in Pebbles, 137 over 20 % on 222222 in Kagome)
    disc.putAside();
    for (const lay of ['setZoom', 'setZoomAbout']) for (const zoom of [2.4, 0.9, 1.6]) { disc[lay](zoom); assert.equal(draw(chart), false, `${chart}: laid ${zoom} times as near for the figure, by ${lay}`); }
    // The disc is the Pattern's again.
    disc.takeBack(1);
    assert.equal(draw(chart), false, `${chart}: from the figure's zoom to the Pattern's is no zoom either`);
    disc.setZoomAbout(1.22);
    assert.equal(draw(chart), true, `${chart}: and the next one is`);
  }
});

/** The page's print at the end of Unfold, with nothing else of the page, on the page's own loop. `did`: what it does, in order; turn(): the browser's next frame. */
function pageAtTheEnd(t, sig = '*642') {
  const did = [], page = createPageState();
  let next = null, at = 1000;
  loop.configure({ pacer: null, beforeFrame: () => ({ run: true, keepGoing: false }), requestFrame: (cb) => { next = cb; return 1; }, cancelFrame() { next = null; } });
  t.after(() => { loop.close(); loop.configure({ pacer: null, beforeFrame: null, requestFrame, cancelFrame }); });
  page.view.m = makeModel(parseSignature(sig));
  Object.assign(page.layout, { mainTab: 'surface', decomposing: false });
  page.print.kind = 'jets'; page.choice.printExplicit = true;
  const torusPrint = { tiled: false, lined: false, goes: false, openingMade() {}, reset: (mode) => { did.push(`${mode} is laid`); } };
  const parts = {
    disc: { setChart() {}, stop() {}, letGo() {}, takeBack() { did.push('the disc is the Pattern\'s'); } }, fluid: {}, guests: { unfNow: () => ({ busy: () => false }), guestKinds: { sync() {} } }, cuts: { ensureGeoFresh() {} },
    meters: { fidelity: { suppress() {} }, getSkipLog: () => null, viewChanged() {} }, url: { address() {} }, timeColor: { tcDialog: { close() {}, sync() {} } }, copies: { clocksSync() {} }, charts: { syncRingCopies() {}, afterSheet() {} },
    play: { syncAnimPause() {} }, surfaceViews: { front: () => printedShape(page.view.m), coming: () => false }, body: { take: () => false, toCome: () => null, makeAhead() {} }, loop: { torusPrint },
    layout: { both: () => false, roomy: () => false, invalidateLayouts() {}, redrawAll() {} }, pane: { paneBuild() {} }, printMenu: { syncPrintUI() {}, closePrintMenu() {}, applyPrint: () => true },
  };
  const ask = { paintingTorus: () => page.print.torusMode === 'paint', activeChart: () => 'disc', radialRefused: () => false, isKind: () => true, fluidy: () => true, marksOn: () => false };
  const slotMain = { insertBefore() { did.push('the Pattern comes into the pane'); } }, slotSmall = { append() { did.push('the Pattern leaves the pane'); } };
  const print = createPagePrint({ page, ask, parts, dom: { stage2: {}, stage3El: {}, workEl: { dataset: {} }, slotMain, slotSmall } });
  loop.registerStage('pattern.render', () => { did.push('the picture is drawn'); }, { order: 50, perfSpan: false });
  t.after(() => { loop.unregisterStage('pattern.render'); loop.unregisterStage('surface.swap'); });
  return { page, did, print, torusPrint, turn() { const tick = next; next = null; tick?.(at += 16.7); return !!tick; }, of: () => did.splice(0) };
}

test('at both ends of Unfold the Pattern changes places with the figure in the very turn that draws the one that is to stand there', (t) => {
  const { page, print, torusPrint, turn, of } = pageAtTheEnd(t), before = (did, a, b) => did.includes(a) && did.indexOf(a) < did.indexOf(b);
  print.syncTorus(true); loop.request('the figure'); turn();
  assert.equal(page.print.torusMode, 'paint'); of();
  // The last picture of the way. What is drawn ahead is seen a picture after a change of the document that was made without it: the figure's square picture stood in the pane, drawn out to its shape.
  torusPrint.tiled = true;
  print.syncTorus();
  assert.deepEqual([page.print.torusMode, of()], ['paint', []], 'nothing changes places outside the turn that draws');
  assert.ok(turn(), 'and that turn is asked for');
  assert.equal(page.print.torusMode, 'tiled');
  assert.ok(before(of(), 'the Pattern comes into the pane', 'the picture is drawn'));
  // Once: a turn later there is nothing to be done.
  loop.request('something else'); turn(); print.syncTorus();
  assert.deepEqual(of(), ['the picture is drawn']);
  // Back again.
  torusPrint.tiled = false;
  print.syncTorus();
  assert.deepEqual([page.print.torusMode, of()], ['tiled', []]);
  assert.ok(turn());
  assert.equal(page.print.torusMode, 'paint');
  assert.ok(before(of(), 'the Pattern leaves the pane', 'the picture is drawn'));
  // Told of the end and of the way back before the page has drawn: it stays as it is.
  torusPrint.tiled = true; print.syncTorus(); torusPrint.tiled = false; print.syncTorus(); turn();
  assert.deepEqual([page.print.torusMode, of()], ['paint', ['the picture is drawn']]);
});

test('as the copies come, the last picture lies on the new one: each place of the plane is looked up where it stood', () => {
  // (last-picture.js, LAST_FRAGMENT, in its own words. Laid as it was, the whole of ∗237 stood double in the Jets for a third of a second, while the picture drew back under it)
  const at = (f, X) => (f.kappa < 0 ? apply(f.camera, X) : f.kappa ? seenAt(apply(f.camera, X), f.pole) : apply(f.camera, X)), placed = (f, X) => { const [x, y] = at(f, X); return [x * f.x + f.shift[0], y * f.y + f.shift[1]]; };
  const looked = ({ back, now, then, kappa, pole }, [x, y]) => {
    let p = [(x - now[2]) / now[0], (y - now[3]) / now[1]];
    if (!kappa) p = apply(back, [...p, 1]);
    else {
      if (kappa > 0) p = poincareOf(...p, pole);
      const r = p[0] ** 2 + p[1] ** 2, q = apply(back, kappa > 0 ? [2 * p[0], 2 * p[1], 1 + r] : [...p, Math.sqrt(1 - r)]);
      p = kappa > 0 ? [q[0] / (q[2] + pole * (1 - r)), q[1] / (q[2] + pole * (1 - r))] : q;
    }
    return [p[0] * then[0] + then[2], p[1] * then[1] + then[3]];
  };
  let most = 0;
  for (const [name, pole, X] of [['*237', 1, (a, b) => [a, b, Math.hypot(1, a, b)]], ['*237', 0, (a, b) => [a, b, Math.hypot(1, a, b)]], ['442', 1, (a, b) => [a, b, 1]], ['532', 1, (a, b) => { const n = Math.hypot(a, b, 1.6); return [a / n, b / n, 1.6 / n]; }]]) {
    const shape = shapeOf(makeModel(parseSignature(name)), pole), of = (tile) => printFrame({ shape, t: 0, tile, zoom: 1.4, off: [0.12, -0.07], cellScale: 1, foot: 0.08 }, 1000, 800, 745);
    for (const [then, now] of [[0.55, 0.62], [0.62, 0.55], [0.7, 0.72]]) {
      const f = of(then), g = of(now), way = backTo(f, g);
      for (const [a, b] of [[0, 0], [0.4, 0.1], [-0.3, 0.5], [0.2, -0.6]]) {
        const P = X(a, b), here = placed(g, P), was = placed(f, P), said = looked(way, here);
        assert.ok(Math.hypot(said[0] - was[0], said[1] - was[1]) < 1e-9, `${name}, pole ${pole}, from ${now} back to ${then}: ${said} for ${was}`);
        most = Math.max(most, Math.hypot(here[0] - was[0], here[1] - was[1]) * 500);
      }
    }
  }
  assert.ok(most > 20, `the picture does go on meanwhile (${most.toFixed(0)} px)`);
  assert.equal(backTo(null, printFrame({ shape: shapeOf(makeModel(parseSignature('442'))), t: 0, tile: 0.6, zoom: 1, cellScale: 1 }, 800, 800)), null, 'from the closed figure there is no such way');
});

/**
 * The figure's print, over a stage that only says what it is told. of(): that, since it was asked last; press(): Unfold is pressed, and the scissors are put away as its view comes; box: the pane.
 */
function figureOf(t, sig, { cut = true, kind = 'clocks' } = {}) {
  const canvas = () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) });
  const had = swapGlobals({ document: { createElement: canvas }, getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) });
  t.after(had.restore);
  let clock = 5000;
  t.mock.method(globalThis.performance, 'now', () => clock);
  const page = { view: { m: makeModel(parseSignature(sig)), chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: cut, mainTab: 'surface' }, pane: {} };
  const box = { left: 0, top: 0, width: 334, height: 328 }, layer = Object.assign(canvas(), { width: 668, height: 656, id: 'c2', classList: { contains: () => false }, getBoundingClientRect: () => box });
  const said = [], of = () => said.splice(0);
  const stage = {
    setTorusUnfold: (way) => said.push(way ? way.cell : 'bare'), setSkin() {}, setTorusTile: (tile) => said.push(tile ? 'a picture' : 'bare'), setFine() {}, card: () => 'desktop_high', side: () => 1100,
    keepLast: (moving, goes) => said.push(moving ? 'the last picture stays, and the figure is to go elsewhere' : goes < 150 ? 'the last picture stays for a moment' : 'the last picture stays'),
  };
  const disc = { cellScale: 1, whole: true, cover: 1, scaleE: 200, setChart() {}, setZoom() {}, putAside() {}, invalidateSize() {} };
  const print = createTorusPrint({ stage, stage2: { getBoundingClientRect: () => box, querySelectorAll: () => [layer] }, disc, page, isDark: () => true });
  whole(makeOpen(page.view.m));
  if (page.view.m.kind === 'H') giveFigure(page.view.m, createBodyFigure(page.view.m));
  return { page, print, box, of, press() { print.changes(); page.layout.decomposing = false; box.width = box.height = 700; }, later(ms) { clock += ms; } };
}

test('as Unfold puts the scissors away the figure keeps the picture that it wears until the next one is drawn', (t) => {
  // (the picture of the small pane had just been drawn, 334 px wide with the names of the ends and the marks in it, and for one frame the figure wore all of it, laid as the next was to lie: 134 levels
  // over 16 % of the pane on *2223 in Clocks)
  for (const sig of ['*2223', '*642', '2222']) {
    const { page, print, of, press } = figureOf(t, sig);
    print.reset('paint', 1);
    const small = of().at(-1);
    print.paint(); print.paint();
    assert.deepEqual([...new Set(of())], ['a picture'], `${sig}: cut, the figure wears the small pane's picture`);
    // The scissors go. The page has drawn the small pane once more, for this very turn.
    press();
    assert.deepEqual(of(), ['the last picture stays, and the figure is to go elsewhere'], sig);
    print.paint();
    assert.deepEqual(of(), [], `${sig}: the stage is told of nothing before there is a picture of it`);
    // The next one has been drawn as the page then stood.
    print.paint();
    const [last, picture, now, ...more] = of();
    assert.deepEqual([last, picture], ['the last picture stays', 'a picture'], `${sig}: what stood there goes over the new one`);
    assert.ok(now !== small && now?.lens, `${sig}: and with the new picture where it is read`);
    assert.deepEqual(more, []);
    // (one that runs on gives way to nothing: it is the same picture a moment later)
    print.paint(); print.paint();
    assert.deepEqual([...new Set(of())], ['a picture']);
    // A press at once: the way is told, whatever the figure wears.
    page.layout.decomposing = true; print.paint(); print.paint(); page.layout.decomposing = false; print.paint(); of();
    print.unfold({ t: 0.99, tile: 0 });
    assert.ok(of().some((s) => s?.lens), `${sig}: an opening is not held back`);
  }
});

test('as Unfold begins and ends, whatever stood there goes over what comes after it: a print that a bare figure takes as well, and the figure\'s own picture once it is folded back', (t) => {
  for (const [sig, kind] of [['2222', 'jets'], ['442', 'kagome'], ['xx', 'clocks'], ['oo', 'pebbles']]) {
    // The scissors hold the figure apart with nothing on it, or its print has just been told anew: it has no picture as yet.
    const { print, of, press, later } = figureOf(t, sig, { kind });
    press();
    print.reset('paint', 1); of();
    print.paint();
    assert.deepEqual(of().slice(0, 2), ['the last picture stays', 'a picture'], `${sig}: its print goes over the bare figure`);
    // It opens. No picture of the way is laid over the next one, but for a print that is another at another size (a scroll that is far off is a dot, a jet's glow is so many px wide): that goes over once where the Pattern's own picture takes the
    // place of the tile's, and once where it gives it back.
    const over = [];
    for (const [t, tile] of [[0.98, 0], [0.4, 0], [0, 0], [0, 0.4], [0, 0.5], [0, 0.6], [0, 0.7], [0, 1], [0, 0.7], [0, 0.5], [0, 0.3], [0.6, 0]]) { print.unfold({ t, tile }); print.paint(); const now = of(); assert.ok(!now.includes('the last picture stays'), `${sig}: no picture of the way is laid over the next ones for long, where the copies move`); if (now.includes('the last picture stays for a moment')) over.push(tile); }
    assert.deepEqual(over, kind === 'clocks' || kind === 'jets' ? [0.6, 0.5] : [], `${sig}: nothing else of that on the way`);
    // Shut again, and the view with the copies goes.
    print.unfold({ t: 1, tile: 0 }); of();
    print.unfold(null);
    assert.equal(of()[0], 'the last picture stays, and the figure is to go elsewhere', `${sig}: asked before anything is changed`);
    print.paint(); print.paint(); print.paint();
    const after = of(), own = after.indexOf('the last picture stays');
    assert.ok(own < 0 || after[own + 1] === 'a picture', `${sig}: where its own picture is another one, the last goes over that`);
    // A print of another kind, long after: a choice of his, and no part of an opening.
    later(4000);
    print.reset('paint', 1); of(); print.paint();
    assert.ok(!of().includes('the last picture stays'), `${sig}: long after a press nothing stays`);
  }
});
