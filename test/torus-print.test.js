import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { createTorusPrint, stripCell, torusCell } from '../src/torus-print.js';
import { createBodyFigure } from '../src/body-figure.js';
import { density } from '../src/browser.js';
import { whole } from '../src/in-steps.js';
import { makeOpen } from '../src/open-unfold.js';
import { giveFigure } from '../src/printed-shapes.js';
import { createSurfaceViews } from '../src/page-surface-views.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { chartGeom } from '../src/chart.js';
import { createClocksPaint } from '../src/clocks-paint.js';
import { createFinerTiles } from '../src/gl3-torus-tile.js';

test('o defaults to the donut, preserves an explicit figure and keeps Cut on the figure', () => {
  let m = makeModel('o'), cut = false;
  const views = createSurfaceViews({
    getModel: () => m, figureOnly: () => cut, stage: {}, redraw() {}, changed() {},
  });
  views.load('');
  assert.equal(views.front(), 'torus');
  assert.equal(views.drawing().pose.model, 'torus');
  assert.equal(views.addressId('pattern'), '');
  assert.equal(views.addressId('surface'), 'torus');
  cut = true;
  assert.equal(views.front(), 'figure');
  cut = false;
  assert.equal(views.set('figure'), true);
  assert.equal(views.front(), 'figure');
  views.load('torus');
  assert.equal(views.front(), 'torus');
  views.load('figure');
  assert.equal(views.now(), '');
  for (const [sig, id] of [['oo','double'], ['ooo','triple'], ['3333','hyp-pillow'], ['237','hyp-pillow'], ['**','cylinder']]) {
    m = makeModel(sig);
    views.load('');
    assert.equal(views.front(), id);
    assert.equal(views.drawing().pose.model, id);
    assert.equal(views.addressId('pattern'), '');
    assert.equal(views.addressId('surface'), id);
    cut = true;
    assert.equal(views.front(), 'figure');
    cut = false;
    views.load('figure');
    assert.equal(views.addressId('surface'), 'figure');
    assert.equal(views.set(id), true);
    assert.equal(views.front(), id);
    assert.equal(torusCell(m, 'jets'), null);
  }
  // (the page's own figure wears the print there itself: no drawing of its own stands before it, none is in the address, and one that an older address names is not looked for. So have the
  // four cushions since Thu 24 Dec 2026, whose address said pillow)
  for (const [other, id] of [['*642','painted'], ['o**','painted'], ['*632','painted-flat'], ['o2','painted'], ['x','painted-round'], ['632','painted-flat'], ['442','painted-flat'], ['333','painted-flat'], ['2222','painted-flat']]) {
    m = makeModel(other);
    for (const said of ['', 'pillow']) {
      views.load(said);
      assert.equal(views.now(), '', other);
      assert.equal(views.front(), id, other);
      assert.equal(views.drawing().pose.model, id, other);
      assert.equal(views.addressId('surface'), '', other);
    }
    assert.equal(torusCell(m, 'jets'), null, other);
  }
});

test('both sides of a rotated and sheared tile wrap to the same UV with any pan', () => {
  const m = makeModel('o');
  for (const angle of [0, 0.853, 1.57, Math.PI]) {
    m.st.tw = 0.32;
    const c = Math.cos(angle), s = Math.sin(angle);
    m.st.view = [c, -s, 47, s, c, -23, 0, 0, 1];
    const {v1, v2} = modelOfEuclid(m.st);
    const {inverse: [a,b,d,e], span} = torusCell(m, 'chain');
    for (const [[x,y], u,v] of [[v1,1,0],[v2,0,1]]) {
      const X = c*x-s*y, Y = -s*x-c*y;
      assert.ok(Math.max(Math.abs(X), Math.abs(Y)) <= span);
      assert.ok(Math.abs(a*X+d*Y-u) < 1e-9 && Math.abs(b*X+e*Y-v) < 1e-9);
    }
  }
});

test('a two-colour translation closes on the colour period for Jets, leaving Voronoi alone', () => {
  const m = makeModel('o');
  const area = ({inverse:[a,b,c,d]}) => Math.abs(1/(a*d-b*c));
  const before = torusCell(m, 'chain');
  try {
    tcSet({ ...tcParse('c2.1.0'), sig: tcSigOf(m) });
    assert.ok(Math.abs(area(torusCell(m,'jets')) / area(before) - 2) < 1e-8);
    assert.deepEqual(torusCell(m, 'chain'), before);
  } finally { tcClear(); }
});

test('the picture has as many pixels in the scissors\' small pane as in the large one that it opens in, and the screen\'s own once the Pattern stands in front', () => {
  // (xxxx opens with the scissors on. The small pane's pixels to a CSS pixel stayed as it was unfolded: a picture 6745 px wide where 2048 were meant, of which the card gave a part, and the print
  // stood half as large again on the tile. And at the end the Pattern itself kept the figure's pixels, a tenth fewer than the screen has)
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  const m = makeModel('oo'), page = { view: { m, chartKind: 'disc' }, print: { kind: 'pebbles', cut: 'own', torusMode: 'paint' }, layout: { decomposing: true, mainTab: 'surface' }, pane: {} };
  const box = { left: 0, top: 0, width: 334, height: 328 }, sides = { getBoundingClientRect: () => box, querySelectorAll: () => [] };
  const disc = { cellScale: 1, whole: true, cover: 1, scaleE: 200, setChart() {}, setZoom() {}, invalidateSize() {} }, stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile() {}, card: () => 'desktop_high', side: () => 1100 };
  const print = createTorusPrint({ stage, stage2: sides, disc, page, isDark: () => true }), wide = () => Math.round(density() * box.width);
  whole(makeOpen(m));
  giveFigure(m, createBodyFigure(m));
  print.reset('paint', 1); print.paint();
  const many = wide();
  assert.ok(many > 2 * box.width, `${many} px in the small pane`);
  // (Unfold puts the scissors away, and the figure opens at once)
  page.layout.decomposing = false; box.width = box.height = 1100;
  print.unfold({ t: 1, tile: 0 }); print.paint();
  assert.equal(wide(), many, 'as many in the large one');
  print.unfold({ t: 0, tile: 1 });
  page.print.torusMode = 'tiled'; print.reset('tiled', 1);
  assert.equal(density(), 1, 'and the Pattern has the screen\'s own');
});

test('the picture of a strip begins again where its print does, and has all of its width once', () => {
  for (const sig of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']) for (const kind of ['pebbles', 'kagome', 'jets', 'quotient']) for (const slid of [[0, 0], [0.3, 0.2], [-0.7, -0.4]]) {
    const m = makeModel(sig), V = m.st.view;
    m.st.view = [1, 0, V[2] + slid[0], 0, 1, V[5] + slid[1], 0, 0, 1];
    const c = stripCell(m, kind), [ax, ay, bx, by] = c.basis, of = `${sig} in ${kind}`;
    // (every one of them is the same again two units on, and is printed to a unit and a half on either side of its axis, the line y = 0)
    assert.ok(Math.abs(ax / 2 - Math.round(ax / 2)) < 1e-9 && Math.abs(ax) >= 2 && Math.abs(ay) < 1e-9 && Math.abs(bx) < 1e-9, `${of}: ${c.basis}`);
    assert.deepEqual(c.ends, [0, 1]);
    for (const y of [-1.5, 1.5]) { const v = c.inverse[1] * 0 + c.inverse[3] * -(y + m.st.view[5]) + 0.5; assert.ok(v > 0.01 && v < 0.99, `${of}: its border lies at ${v} of the picture`); }
    assert.ok(Math.abs(by) >= 4.7 - 1e-9);
  }
  for (const sig of ['632', 'o', '7.', '*4.']) assert.equal(stripCell(makeModel(sig), 'pebbles'), null, sig);
});

/** A page at the end of Unfold: what the stage and the disc are told, in `said`. */
function atTheEnd(sig, { chart, kind = 'pebbles', marked = false } = {}) {
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  const m = makeModel(sig), page = { view: { m, chartKind: 'disc', patZoom: 1 }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: false, mainTab: 'surface' }, pane: {} };
  const said = { disc: [], stage: [] }, hears = (to, name) => (...v) => { said[to].push([name, ...v]); }, placed = { off: [0, 0], deep: null }, told = { lines: 0 };
  const box = { left: 0, top: 0, width: 900, height: 900 };
  const stage = { setTorusUnfold: hears('stage', 'unfold'), setSkin() {}, setTorusTile() {}, card: () => 'desktop_high', side: () => 900 };
  const disc = { cellScale: 1, whole: 0, cover: 0, scaleE: 200, setChart: hears('disc', 'chart'), setZoom: hears('disc', 'zoom'), putAside: hears('disc', 'aside'), placed: () => placed, invalidateSize() {} };
  const print = createTorusPrint({ stage, disc, page, isDark: () => true, ownChart: () => page.chart, marked: () => marked, stage2: { getBoundingClientRect: () => box, querySelectorAll: () => [] }, onLines: () => { told.lines++; } });
  page.chart = chart;
  whole(makeOpen(m));
  print.reset('paint', 1); print.paint();
  const goTo = () => { for (const [t, tile] of [[0.5, 0], [0, 0.9], [0, 1]]) { print.unfold({ t, tile }); print.paint(); } page.print.torusMode = 'tiled'; print.reset('tiled', page.view.patZoom); };
  return { m, page, print, said, placed, told, goTo, last: () => said.stage.at(-1)?.[1] };
}

test('at the end of Unfold the Pattern keeps the chart and the zoom that he has it in, however often the end is told', () => {
  // (the way tells its end twice. In the Riemann sphere, where the stage has no edges to show, the second gave the Pattern the chart and the zoom of the picture that the sheet had worn, and the Jets
  // stood in the plain plane from then on, up to 2.4 times too large)
  for (const chart of ['riemann', 'plane']) {
    const { print, said, goTo } = atTheEnd('632', { chart, kind: 'jets' });
    goTo(); said.disc.length = 0;
    print.unfold({ t: 0, tile: 1 });
    assert.deepEqual(said.disc, [], chart);
  }
});

test('the edges of the tiles go with the Pattern where a hand moves it at the end, and are not there while it is a picture that the stage has not', () => {
  const { m, page, print, placed, goTo, last, said } = atTheEnd('*642', { chart: 'disc' });
  goTo();
  assert.ok(print.lined && last().lines && last().zoom === 1);
  print.follow();
  const told = said.stage.length;
  print.follow();
  assert.equal(said.stage.length, told, 'nothing has moved: the stage is told nothing');
  Object.assign(page.view, { patZoom: 3 }); placed.off = [0.4, -0.7];
  print.follow();
  assert.deepEqual([last().zoom, last().off, last().lines], [3, [0.4, -0.7], true]);
  // Past 16 times the Pattern has a camera of its own, and comes out of it again.
  placed.deep = { logZ: 3 }; page.view.patZoom = 16;
  print.follow();
  assert.deepEqual([last(), print.lined, print.goes], [null, false, false]);
  const then = said.stage.length;
  print.follow();
  assert.equal(said.stage.length, then);
  placed.deep = null; page.view.patZoom = 15;
  print.follow();
  assert.ok(print.lined && last().lines && last().zoom === 15 && last().shape);
  assert.equal(m, page.view.m);
});

test('the stage\'s last picture goes from the end of Unfold once, and is not told again bare; and edges that were made late come', () => {
  // (another print, or Klein's disc, at the end: the whole pane had the figure's plain colour at once, and it faded off the Pattern in a third of a second)
  const { page, print, goTo, last } = atTheEnd('*642', { chart: 'disc', marked: true });
  goTo();
  assert.ok(last().goes && last().lines && last().cell, 'it goes from under the edges');
  print.reset('tiled', 1);                                                       // (still on its way: another print)
  assert.ok(last().lines);
  page.view.patZoom = 1.5; print.follow();                                       // (the edges are laid, and the print is off the stage)
  assert.ok(last().lines && !last().goes);
  print.reset('tiled', 1.5);
  assert.ok(last().lines && !last().goes && !last().cell, 'and there is no picture that could go now');
  // An address of another surface at its end: how that opens is not made yet.
  const m = page.view.m = makeModel('*732');
  print.reset('tiled', 1);
  assert.deepEqual([last(), print.lined], [null, false]);
  whole(makeOpen(m));
  print.openingMade();
  assert.ok(print.lined && last().lines && last().shape.edges);
});

test('the lines of a print are as wide on the closed figure from the first picture on as they are when it opens', () => {
  // (the picture was laid before its stage was measured: too bold on the laptop, too fine on a phone, and at the press they changed at a stroke)
  const { print } = atTheEnd('*642', { chart: 'disc' }), was = print.px();
  assert.ok(Math.abs(was[0] - 2 / (0.47 * 900)) < 1e-9, `${was}`);
  print.unfold({ t: 0.99, tile: 0 });
  assert.deepEqual(print.px(), was);
});

test('the Pattern leaves its mirrors to the edges that lie over it at the end of Unfold, and has them again when those are gone', () => {
  const said = (sig, more) => { const all = atTheEnd(sig, { chart: 'disc', marked: true, ...more }); assert.equal(all.print.omits, null, `${sig}: on the figure`); all.goTo(); return all; };
  for (const sig of ['*642', '*2223', '*632', '3*2']) {
    const { page, print, placed, told } = said(sig, { chart: sig === '*632' ? 'plane' : sig === '3*2' ? 'globe' : 'disc' });
    // (from the first picture of the Pattern on, while the last picture of the copies goes from under the edges)
    assert.equal(print.omits?.omit.every, true, sig);
    const same = print.omits, asked = told.lines;
    print.reset('tiled', 1); print.follow();
    assert.equal(print.omits, same, 'one word for it as long as it holds: a pane that keeps its picture is not to draw it again');
    assert.equal(told.lines, asked, 'and it is not told anew');
    if (sig !== '*642') continue;
    // Past the zoom at which the stage has no edges to lay, the Pattern has its own.
    placed.deep = { logZ: 3 }; page.view.patZoom = 16; print.follow();
    assert.equal(print.omits, null);
    assert.equal(told.lines, asked + 1);
    placed.deep = null; page.view.patZoom = 1; print.follow();
    assert.ok(print.omits);
    page.print.torusMode = 'paint'; print.reset('paint', 1);
    assert.equal(print.omits, null, 'back on the figure');
    assert.equal(told.lines, asked + 3);
  }
  // No mirror, and nothing to leave out; and a tile that itself runs out to the rim has the edges of its first copies only.
  for (const sig of ['oo', '532', '*iii']) assert.equal(said(sig).print.omits, null, sig);
});

test('a print that the Pattern lays on its globe copy by copy has no light on it, in the opening as at the end', () => {
  // (the commas of 532 were shaded toward the lower right until the last copy was down, and then all at once were not)
  for (const [kind, light] of [['scrolls', false], ['clocks', false], ['jets', false], ['quotient', true], ['pebbles', true]]) {
    const { print, last } = atTheEnd('532', { chart: 'globe', kind });
    print.unfold({ t: 0, tile: 0.5 }); print.paint();
    assert.equal((last().lit ?? 0) > 0, light, `${kind}: ${last().lit}`);
  }
});

/** What the card is told of a strand's width in such a picture: twice half its ribbon, the most it may be, what a px is there, and its border (chain-gl-shaders.js, RIBBON_WIDTH_GLSL). */
function strandIn({ G, ...more }) {
  const told = {}, u = Object.fromEntries(['uRib2', 'uWmax', 'uPass', 'uPen'].map((n) => [n, n])), prog = { prog: {}, u }, poly = Object.assign(Array.from({ length: 9 }, (_, i) => [0.2 * Math.cos(i), 0.2 * Math.sin(i), Math.hypot(1, 0.2)]), { fine: true, rib: 0.075 });
  const note = (loc, ...v) => { if (typeof loc === 'string') (told[loc] ??= []).push(v); }, gl = new Proxy({}, { get: (_t, k) => (/^uniform/.test(k) ? note : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => {}) }), slot = { vertCount: 12, poly }, entry = { maxR: 0.2, maxScaleMul: 1.3, sinhMaxR: 0.21, expNegMaxR: 0.8, maxExtent: 2, collapsed: false, tiny: null, mid: null, lo: slot, hi: slot, hiFactor: 1 };
  const buf = () => new Float32Array(90), ctx = { gl, _frame: {}, _sceneRes: {}, _rimByF: [], _p3: [0, 0, 0], _strandCounts: {}, instVbo: {}, loInstVbo: {}, midInstVbo: {}, tinyInstVbo: {}, instBuf: buf(), loInstBuf: buf(), midInstBuf: buf(), tinyInstBuf: buf(), ensureInstCap() {}, setChartUniforms() {}, bindInstAttrib() {}, bindCommaInstAttrib() {}, ribbonP: prog, dotP: prog, commaP: prog, ribbonWmax: (q, z) => (q.wmax || 11) * z, strandWmaxPad: (q, z) => (q.wmax || 11) * z, getPolyEntry: () => entry, getFillPolyEntry: () => entry };
  renderSceneContent(ctx, { W: 900, H: 900, targetW: 900, targetH: 900, fboDpr: 1, G, ground: '#000000', edge: '#0c1211', dark: true, collar: [poly], byF: [[{ f: 0, T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1] }]], colors: ['#0072b2'], selC: new Set(), n: 1, ribbon: 0.075, drawGround: false, drawCones: false, drawLines: false, useCull: false, ...more });
  assert.ok(told.uWmax && told.uPen && told.uPass, 'a strand was drawn');
  // (so wide at a place where the plane's unit has K px: the band, and its border)
  return (K) => { const [x, y] = told.uPen[0], pen = x * K + y, w = Math.max(0.5, Math.min(told.uRib2[0][0] * K, told.uWmax[0][0] * pen)); return told.uPass.map(([add, mul]) => [w, w * mul, add * pen]); };
}

test('a line in a finer part of the picture that an open tile wears is as wide on the tile as in the picture itself, by each of the rules that a painter holds a px to', () => {
  // the strands: in the disc by the plane's own measure (penOf), half way over to the Pattern's px, all the way, and by the Pattern's px alone; and on the plane, where a zoom is a magnifying glass
  const unit = 2 / (0.47 * 900), cases = [['H', { px: [unit, 0] }], ['H', { px: [unit, 0.5] }], ['H', { px: [unit, 1] }], ['H', {}], ['E', { magnify: true, zoom: 1.7 }], ['E', { magnify: true, zoom: 0.6 }]];
  for (const [kind, more] of cases) for (const finer of [1.4, 3, 9]) {
    const { zoom = 1 } = more, at = (k) => ({ kind, isEuclid: kind === 'E', ...more, zoom: zoom * k, scaleE: 60 * zoom * k, finer: k, G: kind === 'E' ? { chartId: 0, cx: 450, cy: 450, Rpx: 423 * zoom * k } : chartGeom('disc', 900, 900, 0, zoom * k) }), whole = strandIn(at(1)), part = strandIn(at(finer));
    for (const K of [20, 60, 210, 700]) part(K * finer).forEach((now, i) => now.forEach((v, n) => { const was = whole(K)[i][n]; assert.ok(Math.abs(v / finer - was) < 1e-6 * Math.max(1, was), `${kind} ${JSON.stringify(more)}, ${finer} times finer, ${K} px to a unit: ${v / finer} px of the picture, and ${was} in it`); }));
  }
  // a scroll's outline
  globalThis.Path2D ??= class {}; const pen = (finer) => { const widths = [], g = new Proxy({}, { get: (_t, k) => () => {}, set: (_t, k, v) => { if (k === 'lineWidth') widths.push(v); return true; } }), path = { both: {}, fill: null, edge: null, poled: false, body: 1, line: 1, sizes: [Object.assign({ both: {}, body: 0.5, line: 0.4 })] };
    createClocksPaint({ width: 900, height: 900 })(g, { W: 900, H: 900, dark: true, still: true, finer, laid: { paths: [path], items: [], flats: [], slid: [], dots: [], faint: [], frames: 0, rimRing: null } }, [], { dPhi: 0, soft: 0 }, null, false); return widths; };
  assert.deepEqual(pen(1).map((w) => +w.toFixed(3)), [1, 0.85]); for (const k of [2, 5.5]) assert.deepEqual(pen(k).map((w) => +(w / k).toFixed(3)), [1, 0.85], `${k} times finer`);
});

test('the finer parts lie side by side in one texture on the card, which gives way to the next ones when all of those are there, and each is given back', () => {
  const made = new Set(), laid = [], gl = { TEXTURE0: 100, TEXTURE_2D: 1, RGBA8: 2, RGBA: 3, UNSIGNED_BYTE: 4, LINEAR: 5, LINEAR_MIPMAP_LINEAR: 6, CLAMP_TO_EDGE: 7, canvas: { addEventListener: (type, fn) => { lose = fn; } }, isContextLost: () => false, createTexture: () => { const t = {}; made.add(t); return t; }, deleteTexture: (t) => { assert.ok(made.delete(t)); }, activeTexture() {}, bindTexture: (_t, t) => { bound = t; }, texImage2D: (...a) => { bound.size = [a[3], a[4]]; }, texStorage2D: (_t, _n, _f, w, h) => { bound.size = [w, h]; }, texParameteri() {}, pixelStorei() {}, texSubImage2D: (_t, _l, x, y) => laid.push([bound, x, y]), generateMipmap: () => { bound.whole = true; } };
  let bound = null, lose = null; const tiles = createFinerTiles(gl), part = { width: 300 }, put = (n) => { for (let k = 0; k < n; k++) tiles.put(k, part, n); };
  assert.equal(tiles.grid, null); put(5); assert.equal(tiles.grid, null, 'not before they are all there'); tiles.wear();
  assert.deepEqual([tiles.grid, laid.map(([, x, y]) => [x, y])], [[3, 2], [[0, 0], [300, 0], [600, 0], [0, 300], [300, 300]]]);
  tiles.bind(); const [first] = laid[0]; assert.ok(bound === first && first.whole && made.size === 1);
  put(1); tiles.bind(); assert.ok(bound === first && made.size === 2, 'the ones before are worn meanwhile'); tiles.wear(); tiles.bind(); assert.ok(bound !== first && made.size === 1 && !made.has(first)); assert.deepEqual(tiles.grid, [1, 1]);
  put(2); put(3); assert.equal(made.size, 2, 'some that never were worn'); tiles.drop(); assert.deepEqual([made.size, tiles.grid], [0, null]);
  // (one of another size among them: the card would take it for none, and what it is read for would be black)
  put(1); tiles.wear(); const { grid } = tiles; tiles.put(0, part, 2); tiles.put(1, { width: 500 }, 2); tiles.wear(); assert.ok(tiles.grid === grid && made.size === 1, 'the ones before stay');
  tiles.drop();
  put(1); tiles.wear(); lose(); assert.equal(tiles.grid, null, 'nor is one worn that went with its context');
});
