import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { flatFit } from '../src/euclid-rosette.js';
import { createTorusPrint, stripCell, torusCell } from '../src/torus-print.js';
import { createBodyFigure } from '../src/body-figure.js';
import { density } from '../src/browser.js';
import { whole } from '../src/in-steps.js';
import { makeOpen } from '../src/open-unfold.js';
import { figureOf, giveFigure } from '../src/printed-shapes.js';
import { createSurfaceViews } from '../src/page-surface-views.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { chartGeom } from '../src/chart.js';
import { RIBBON_WIDTH_GLSL } from '../src/chain-gl-shaders.js';
import { createClocksPaint } from '../src/clocks-paint.js';
import { createFinerTiles } from '../src/gl3-torus-tile.js';
import { packed } from '../src/open-picture.js';
import { glsl } from './_glsl-lines.js';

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

test('as the scissors are put away the large pane has the pixels that are meant for it before anything is drawn there', () => {
  // (found Sun 27 Dec 2026, on the live page too: for one frame after the press the Pattern was drawn 6600 px wide, more than a card gives, and the figure had the Pebbles or the Kagome torn in it, on o and on oo alike)
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  for (const sig of ['o', 'oo']) {
    const m = makeModel(sig), page = { view: { m, chartKind: 'disc' }, print: { kind: 'pebbles', cut: 'own', torusMode: 'paint' }, layout: { decomposing: true, mainTab: 'surface' }, pane: {} }, box = { left: 0, top: 0, width: 334, height: 328 };
    const stage2 = { getBoundingClientRect: () => box, querySelectorAll: () => [] }, disc = { cellScale: 1, whole: 0, cover: 0, scaleE: 200, setChart() {}, setZoom() {}, invalidateSize() {} }, stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile() {}, card: () => 'desktop_high', side: () => 1100 };
    let asked = 0;
    const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, onCellChange: () => { asked++; } }), wide = () => { let px = 0; print.through(() => { px = Math.round(density() * box.width); }); return px; };
    giveFigure(m, createBodyFigure(m));
    print.reset('paint', 1);
    const many = wide(); print.paint();
    assert.ok(many > 2 * box.width, `${sig}: ${many} px in the small pane`);
    page.layout.decomposing = false; box.width = box.height = 1082; asked = 0;
    assert.equal(wide(), many, `${sig}: as many in the large one, from the first picture on`);
    assert.ok(asked, 'and a picture is asked for, whoever saw that the pane is another');
    print.paint(); asked = 0;
    assert.equal(wide(), many); assert.equal(asked, 0, 'once');
  }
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
  const said = { disc: [], stage: [], kept: [] }, hears = (to, name) => (...v) => { said[to].push([name, ...v]); }, placed = { off: [0, 0], deep: null }, told = { lines: 0 };
  const box = { left: 0, top: 0, width: 900, height: 900 };
  const stage = { setTorusUnfold: hears('stage', 'unfold'), keepLast: hears('kept', 'last'), setSkin() {}, setTorusTile() {}, card: () => 'desktop_high', side: () => 900 };
  const disc = { cellScale: 1, whole: 0, cover: 0, scaleE: 200, setChart: hears('disc', 'chart'), setZoom: hears('disc', 'zoom'), putAside: hears('disc', 'aside'), placed: () => placed, invalidateSize() {} };
  const print = createTorusPrint({ stage, disc, page, isDark: () => true, ownChart: () => page.chart, marked: () => marked, stage2: { getBoundingClientRect: () => box, querySelectorAll: () => [], querySelector: () => null }, onLines: () => { told.lines++; } });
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

test('and they are told by which way it went, for their shutter: from the place and the size that it had before where a hand gave it others, and not where something else did', () => {
  // (a hand slides the Pattern, zooms it about a place, or takes the whole picture along in its pane, as he asked on Sat 26 Dec 2026, 21:34. A pane that is laid out anew, and a zoom that Reload takes back, are no way to show: disc.js, zoomStep)
  const { page, print, placed, goTo, last, said } = atTheEnd('*642', { chart: 'disc' }), I = [1, 0, 0, 0, 1, 0, 0, 0, 1], by = [Math.cosh(0.1), 0, Math.sinh(0.1), 0, 1, 0, Math.sinh(0.1), 0, Math.cosh(0.1)];
  goTo();
  const went = (zoom, off, way) => { page.view.patZoom = zoom; placed.off = off; print.follow(way); return last().went; };
  assert.deepEqual(went(1.1, [0.1, 0], { by: I, placed: true, zoomLog: Math.log(1.1) }), { by: I, zoom: 1, off: [0, 0] }, 'a zoom about a place');
  assert.deepEqual(went(1.1, [0.4, -0.2], { by: I, placed: true, zoomLog: 0 }), { by: I, zoom: 1.1, off: [0.1, 0] }, 'the whole picture, taken along');
  assert.deepEqual(went(1.1, [0.5, -0.2], { by, placed: false, zoomLog: 0 }), { by, zoom: 1.1, off: [0.5, -0.2] }, 'a slide, in a pane that is laid out anew');
  assert.deepEqual(went(1, [0, 0], { by: I, placed: true, zoomLog: Math.log(1.1) }), { by: I, zoom: 1, off: [0, 0] }, 'a hand has zoomed in, and home it goes at once');
  // (sharp again when the Pattern's picture is, though nothing has moved; and once)
  const n = said.stage.length;
  print.follow(null, false); assert.equal(said.stage.length, n, 'a hand that holds still keeps the last exposed picture of both');
  print.follow(null, true); assert.deepEqual([said.stage.length, last().lines, last().went], [n + 1, true, null]);
  print.follow(null, true); assert.equal(said.stage.length, n + 1);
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

test('the donut that the scissors have open is told as the shape that is cut, and rolls out in Unfold as it does without them', () => {
  // (his note of Sun 27 Dec 2026, 14:58: the flat torus is open at its waist under the scissors, body-torus.js. It is cut where that faces the eye, and rolls out from another place: torus-unfold.js)
  const [it, other] = [atTheEnd('o'), atTheEnd('o')], both = (work) => [it, other].forEach(work), { m, page, print, last } = it;
  assert.ok(!last(), 'the stage has a donut of its own, and the cell is all that it is told');
  giveFigure(m, createBodyFigure(m)); page.layout.decomposing = true;
  print.reset('paint', 1); print.paint();
  assert.ok(last().shape.figure === figureOf(m) && last().shape.id === 'torus' && last().cell);
  page.layout.decomposing = false;
  both(({ print: p }) => p.unfold({ t: 1, tile: 0 }));
  assert.ok(!last(), 'from the press of Unfold on it is the stage\'s own again');
  for (const t of [0.9, 0.4, 0, 0.3]) {
    both(({ print: p }) => { p.unfold({ t, tile: 0 }); p.paint(); });
    const [a, b] = [last(), other.last()].map((x) => x.shape.mesh.at(t).pos);
    assert.ok(a.length > 1000 && !last().shape.figure, `at ${t}: it is no shape that is cut`);
    assert.ok(a.length === b.length && a.every((v, i) => v === b[i]), `at ${t}: point for point as without the scissors`);
  }
  // (another print, on the way)
  print.reset('paint', 1); assert.ok(last().shape && !last().shape.figure);
  both(({ print: p }) => p.unfold(null));
  assert.ok(!other.last());
  page.layout.decomposing = true; print.reset('paint', 1);
  assert.ok(last().shape.figure, 'and the scissors have it open again');
});

test('told of the end of Unfold twice, as it is, the donut keeps its tile there, and the edges go on from that under a hand', () => {
  // (a reading of this change found it before it was live: with every word of Unfold the donut lost what it lay as, and a slide at the end left the edges standing while the print went under them)
  for (const twice of [false, true]) {
    const { m, print, goTo, last } = atTheEnd('o', { chart: 'plane' });
    goTo();
    if (twice) print.unfold({ t: 0, tile: 1 });
    const V = m.st.view;
    m.st.view = [V[0], V[1], V[2] + 0.2, V[3], V[4], V[5] - 0.1, 0, 0, 1];
    print.follow({ by: [1, 0, 0.2, 0, 1, -0.1, 0, 0, 1], placed: false, zoomLog: 0 });
    assert.ok(last().lines && last().hand?.basis, `${twice ? 'twice' : 'once'}: they have the hand's part`);
    assert.ok(Math.abs(last().hand.by[2] - 0.2) < 1e-9 && Math.abs(last().hand.by[5] + 0.1) < 1e-9);
  }
});

test('where the copies have colours by turns the donut goes over to the way round that its print has under the scissors, and not at a stroke', () => {
  // (three colours along the waist and across: the shortest sides of their repeat have it once round the ring, and the scissors cut the tube along it, body-torus.js. No slider is a reason to go over from one picture to another)
  const open = (kind, colours) => {
    const it = atTheEnd('o', { kind }), { m, print, page, said, last } = it, side = () => { const [ax, ay] = last().cell.basis; return Math.hypot(ax, ay); };
    if (colours) tcSet({ ...tcParse(colours), sig: tcSigOf(m) });
    print.reset('paint', 1); said.kept.length = 0;
    giveFigure(m, createBodyFigure(m)); page.layout.decomposing = true;
    print.reset('paint', 1);
    const kept = said.kept.length;
    for (const tw of [0.1, 0.2, 0.3]) { m.st.tw = tw; print.reset('paint', 1); }
    return { kept, more: said.kept.length - kept, long: side() / m.st.len };
  };
  try {
    assert.deepEqual(open('jets', 'c3.1.2'), { kept: 1, more: 0, long: 3 });
    tcClear();
    // (the Pebbles have inks of their own that come round after two copies, and those lie along the waist by themselves)
    for (const [kind, long] of [['jets', 1], ['pebbles', 2], ['kagome', 1]]) assert.deepEqual(open(kind, null), { kept: 0, more: 0, long }, `the ${kind} with no colours by turns lie as they lay`);
  } finally { tcClear(); }
});

test('shut once it has begun to open, the figure has the print that waited from its first picture on, and no bare one goes over that', () => {
  // (Unfold opens in the Quotient, and the print of before is laid as it is shut: his note of Sun 27 Dec 2026, 11:49. What was open goes over it, a picture of its own: unfoldview.js. Within a second and a half of the press the
  // page had the stage lay its last picture over the new print as well, asked after the Quotient was off: a teal shape with nothing on it)
  for (const [sig, way, kept] of [['3333', [1], true], ['3333', [1, 0.999], false], ['3333', [1, 0.5, 0], false], ['442', [1, 0.9], false], ['532', [1, 0.9], false]]) {
    const { print, page, said } = atTheEnd(sig, { kind: 'quotient' });
    print.changes(); print.reset('paint', 1); print.paint();
    for (const t of way) { print.unfold({ t, tile: 0 }); print.paint(); }
    said.kept.length = 0;
    print.unfold(null); page.print.kind = 'pebbles'; print.reset('paint', 1); print.paint();
    assert.equal(said.kept.length > 0, kept, `${sig} by ${way}: ${kept ? 'shut as it stood closed yet, the Quotient on it goes over the Pebbles' : 'nothing goes over them but what was open'}`);
  }
});

test('and so it goes back from there as the rims have closed; with one ink for every copy it lies as it lay, and nothing goes over a flow', () => {
  // (the page laid its last picture over the donut each time, page-surface-views.js, closes: the Jets stood still for a moment and were seen twice. Sun 27 Dec 2026)
  const back = (kind, colours, sig = 'o') => {
    const { m, print, page, said, last } = atTheEnd('o', { kind });
    if (colours) tcSet({ ...tcParse(colours), sig: tcSigOf(m) });
    giveFigure(m, createBodyFigure(m)); page.layout.decomposing = true;
    print.reset('paint', 1); assert.ok(last().shape.figure.isLent);
    said.kept.length = 0; page.layout.decomposing = false;
    if (sig === 'o') giveFigure(m, null); else page.view.m = makeModel(sig);
    print.reset('paint', 1); assert.ok(!last()?.shape?.figure);
    const kept = said.kept.length;
    print.reset('paint', 1);
    return [kept, said.kept.length - kept];
  };
  try {
    assert.deepEqual(back('jets', 'c3.1.2'), [1, 0]);
    assert.deepEqual(back('jets', 'c3.1.2', '442'), [0, 0], 'another surface does not come from under it');
    tcClear();
    for (const kind of ['jets', 'clocks', 'quotient']) assert.deepEqual(back(kind, null), [0, 0], kind);
  } finally { tcClear(); }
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

test('the disc is told whether the picture that it is laid for is of the closed figure or of what lies open', () => {
  // (the tile of 532 is a sixtieth of the ball, and is painted from as near as it is seen: sphere-gl.js, discSight. Until Fri 25 Dec 2026 the closed ball was as well, at one large pass more with the first picture of the page)
  for (const sig of ['532', '3333']) {
    const { print, said } = atTheEnd(sig, { chart: 'disc' }), asides = () => said.disc.filter(([what]) => what === 'aside').map(([, opens]) => opens);
    assert.ok(asides().length > 0 && asides().every((opens) => opens === false), `${sig}, closed: ${asides()}`);
    said.disc.length = 0; print.unfold({ t: 0.5, tile: 0 }); print.paint(); print.unfold({ t: 0, tile: 0.2 }); print.paint(); assert.ok(asides().length > 0 && asides().every((opens) => opens === true), `${sig}, open: ${asides()}`);
  }
});

/** How wide a strand is in such a picture, by the lines of the program and what it is told (chain-gl-shaders.js, RIBBON_WIDTH_GLSL): a place where the plane's unit has K px -> of each of its passes half its width, px, and how much of its ink is there. */
function strandIn({ G, look = 'mail', ...more }) {
  const told = {}, names = ['uRib2', 'uWmax', 'uPass', 'uPen', 'uLinePen', 'uSmall', 'uThin'], u = Object.fromEntries(names.map((n) => [n, n])), prog = { prog: {}, u }, poly = Object.assign(Array.from({ length: 9 }, (_, i) => [0.2 * Math.cos(i), 0.2 * Math.sin(i), Math.hypot(1, 0.2)]), look === 'edge' ? { look, rib: 0.011, wmax: 1.25 } : { fine: true, rib: 0.075 });
  const note = (loc, ...v) => { if (typeof loc === 'string') (told[loc] ??= []).push(v); }, gl = new Proxy({}, { get: (_t, k) => (/^uniform/.test(k) ? note : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => {}) }), slot = { vertCount: 12, poly }, entry = { maxR: 0.2, maxScaleMul: 1.3, sinhMaxR: 0.21, expNegMaxR: 0.8, maxExtent: 2, collapsed: false, tiny: null, mid: null, lo: slot, hi: slot, hiFactor: 1 };
  const buf = () => new Float32Array(90), ctx = { gl, _frame: {}, _sceneRes: {}, _rimByF: [], _p3: [0, 0, 0], _strandCounts: {}, instVbo: {}, loInstVbo: {}, midInstVbo: {}, tinyInstVbo: {}, instBuf: buf(), loInstBuf: buf(), midInstBuf: buf(), tinyInstBuf: buf(), ensureInstCap() {}, setChartUniforms() {}, bindInstAttrib() {}, bindCommaInstAttrib() {}, ribbonP: prog, dotP: prog, commaP: prog, ribbonWmax: (q, z) => (q.wmax || 11) * z, strandWmaxPad: (q, z) => (q.wmax || 11) * z, getPolyEntry: () => entry, getFillPolyEntry: () => entry };
  renderSceneContent(ctx, { W: 900, H: 900, targetW: 900, targetH: 900, fboDpr: 1, G, ground: '#000000', edge: '#0c1211', dark: true, collar: [poly], byF: [[{ f: 0, T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1] }]], colors: ['#0072b2'], selC: new Set(), n: 1, ribbon: 0.075, drawGround: false, drawCones: false, drawLines: false, useCull: false, ...more });
  assert.ok(told.uWmax && told.uPen && told.uPass, 'a strand was drawn');
  // (what a px of the picture is, a program is told once in it and keeps: chain-gl-insts.js, bindChartProgram)
  return (K) => told.uPass.map((_, i) => { const now = Object.fromEntries(names.map((n) => { const v = told[n][i] ?? told[n].at(-1); return [n, v.length > 1 ? v : v[0]]; })), { halfW, vis } = glsl(RIBBON_WIDTH_GLSL, { ...now, uDpr: 1, uChart: 0, uFadeZ: [0, 0] })('ribbonWidthAndVis', K, 1); return [halfW, vis]; });
}

/** What a program that draws a funnel is told of its lines' px: so much of the plane's unit, and so many px. */
function linePenOf(more) {
  let got = null; const ctx = { gl: new Proxy({}, { get: (_t, k) => (k === 'uniform2f' ? (loc, ...v) => { if (loc === 'uLinePen') got = v; } : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => {}) }), _frame: {}, _sceneRes: {}, _rimByF: [], setChartUniforms() {}, funnelBuf: new Float32Array(16), ensureFunnelCap() {} }, prog = { prog: {}, u: { uLinePen: 'uLinePen' } };
  renderSceneContent({ ...ctx, funnelP: prog, funnelCuffP: prog, _frame: ctx._frame }, { W: 900, H: 900, targetW: 900, targetH: 900, fboDpr: 1, G: chartGeom('disc', 900, 900, 0, more.finer ?? 1), ground: '#000000', edge: '#0c1211', dark: true, collar: null, byF: [[]], colors: ['#0072b2'], selC: new Set(), n: 1, funnels: [{ f: 0, n: [0.9, 0, 0.3] }], drawGround: false, drawCones: false, drawLines: false, ...more });
  return got;
}

test('a line in a finer part of the picture that an open tile wears is as wide on the tile as in the picture itself, by each of the rules that a painter holds a px to', () => {
  // the strands: in the disc by the plane's own measure (penOf), half way over to the Pattern's px, all the way, and by the Pattern's px alone; and on the plane, where a zoom is a magnifying glass
  const unit = 2 / (0.47 * 900), cases = [['H', { px: [unit, 0] }], ['H', { px: [unit, 0.5] }], ['H', { px: [unit, 1] }], ['H', {}], ['E', { magnify: true, zoom: 1.7 }], ['E', { magnify: true, zoom: 0.6 }]];
  for (const [kind, more] of cases) for (const finer of [1.4, 3, 9]) {
    const { zoom = 1 } = more, at = (k) => ({ kind, isEuclid: kind === 'E', ...more, zoom: zoom * k, scaleE: 60 * zoom * k, finer: k, G: kind === 'E' ? { chartId: 0, cx: 450, cy: 450, Rpx: 423 * zoom * k } : chartGeom('disc', 900, 900, 0, zoom * k) });
    for (const look of ['mail', 'edge']) { const whole = strandIn({ ...at(1), look }), part = strandIn({ ...at(finer), look });
      // (small copies too, whose lines have the least that they may have, and pale. Until Fri 25 Dec 2026 the outlines under the Commas went from 31 px to 17 there)
      for (const K of [1.5, 7, 20, 60, 210, 700]) part(K * finer).forEach(([half, ink], i) => { const [was, had] = whole(K)[i], says = `${kind} ${JSON.stringify(more)}, ${look}, ${finer} times finer, ${K} px to a unit`; assert.ok(Math.abs(half / finer - was) < 1e-6 * Math.max(1, was), `${says}: ${half / finer} px of the picture, and ${was} in it`); assert.ok(Math.abs(ink - had) < 1e-6, `${says}: ${ink} of its ink, and ${had} in it`); }); }
  }
  // the lines of a funnel, at its waist and beyond it: as wide as in the picture; and as wide by the plane's measure as the folding painter has them, where that one drew it (torus-print.js, foldedPen)
  for (const [more, want] of [[{}, [0, 1]], [{ finer: 7 }, [0, 7]], [{ finer: 7, px: [unit, 0] }, [0, 7]], [{ finer: 7, px: [1.1 * unit, 0], folded: true }, [1.1 * unit, 0]]]) assert.deepEqual(linePenOf(more), want, JSON.stringify(more));
  // a scroll's outline
  globalThis.Path2D ??= class {}; const pen = (finer) => { const widths = [], g = new Proxy({}, { get: (_t, k) => () => {}, set: (_t, k, v) => { if (k === 'lineWidth') widths.push(v); return true; } }), path = { both: {}, fill: null, edge: null, poled: false, body: 1, line: 1, sizes: [Object.assign({ both: {}, body: 0.5, line: 0.4 })] };
    createClocksPaint({ width: 900, height: 900 })(g, { W: 900, H: 900, dark: true, still: true, finer, laid: { paths: [path], items: [], flats: [], slid: [], dots: [], faint: [], frames: 0, rimRing: null } }, [], { dPhi: 0, soft: 0 }, null, false); return widths; };
  assert.deepEqual(pen(1).map((w) => +w.toFixed(3)), [1, 0.85]); for (const k of [2, 5.5]) assert.deepEqual(pen(k).map((w) => +(w / k).toFixed(3)), [1, 0.85], `${k} times finer`);
});

// (`QUEUE.md`, item 65: Voronoi's band on o doubled in width as the scissors came on, and halved as they went. The shape's own picture is painted in their small pane then, and its lines were held to that pane's px. By the stills with 2.6 times
//  as much ink on o, and 1.4 times on 2222, 2∗22, ∗2222 and ∗∗)
test('the lines of a print are as wide on a flat shape with the scissors on as without them, and the picture in their pane keeps its own', () => {
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  const wide = (sig, kind, decomposing) => {
    const m = makeModel(sig), size = decomposing ? 328 : 1082, page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing, mainTab: 'surface' }, pane: {} };
    const at = { zoom: 0 }, disc = { cellScale: 0.8, whole: 0, cover: 0, get scaleE() { return flatFit(size, size, { cellScale: 0.8 }) * at.zoom; }, setChart() {}, setZoom(z) { at.zoom = z; }, invalidateSize() {} };
    const stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile() {}, setFine() {}, card: () => 'desktop_high', side: () => 1082 }, stage2 = { getBoundingClientRect: () => ({ left: 0, top: 0, width: decomposing ? 334 : size, height: size }), querySelectorAll: () => [] }, apart = [];
    const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, drawApart: (plain) => { if (plain) apart.push(print.px()); return true; } });
    if (decomposing) giveFigure(m, createBodyFigure(m));
    print.reset('paint', 1); print.paint(true);
    assert.equal(apart.length > 0, decomposing, `${sig}, ${kind}: the shape has a picture of its own beside the pane's`);
    assert.equal(print.px(), null, `${sig}, ${kind}: the pane's own picture has its own px`);
    const px = apart.at(-1) ?? null, K = disc.scaleE, seen = (look) => strandIn({ kind: 'E', isEuclid: true, magnify: true, zoom: at.zoom, scaleE: K, G: { chartId: 0, cx: size / 2, cy: size / 2, Rpx: K }, look, px })(K).map(([half]) => half / K);
    return { mail: seen('mail'), edge: seen('edge') };
  };
  for (const sig of ['o', '2222', '**', 'xx', '*x', '22x', '22*', '2*22', '*2222']) for (const kind of ['chain', 'rings', 'drops', 'pebbles']) {
    const was = wide(sig, kind, false), is = wide(sig, kind, true);
    // (a thin one has 0.8 px of the small pane's at the least, by which it is half as wide again at the most, where it was 3.3 times)
    for (const [look, most] of [['mail', 0.01], ['edge', 0.5]]) was[look].forEach((w, i) => assert.ok(Math.abs(is[look][i] / w - 1) < most, `${sig}, ${kind}, ${look}: a line of ${w.toFixed(4)} of the plane's unit is ${(is[look][i] / w).toFixed(2)} times as wide with the scissors on`));
  }
});

// (the pane's was drawn first, and once more after the shape's: three pictures for each one that was seen, on a phone, where nobody sees the pane, as well. How often the whole page draws is asked in test/pattern-draws-page.test.js)
test('with the scissors on the shape\'s own picture is painted and read before the pane\'s is drawn, and is the only one where nobody sees the pane; and while a hand slides that the shape keeps the one that it has', () => {
  const had = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle }, said = [], heard = () => said.splice(0).join(', '), box = { left: 0, top: 0, width: 334, height: 328 };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (_t, k) => () => { if (k === 'drawImage') said.push('read'); }, set: () => true }) }) };
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible' });
  try {
    for (const [sig, kind, other] of [['2222', 'pebbles', 'weave'], ['xx', 'weave', 'rings'], ['∗∞∞', 'pebbles', 'rings'], ['5•', 'scrolls', 'drops']]) {
      const m = makeModel(sig), page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: true, mainTab: 'surface' }, pane: {} }, layer = { id: 'c2', width: 668, height: 656, classList: { contains: () => false }, getBoundingClientRect: () => box };
      const stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile: (t) => { if (t) said.push('worn'); }, setFine() {}, keepLast() {}, recolour() {}, card: () => 'desktop_high', side: () => 1082 }, disc = { cellScale: 0.8, whole: 0, cover: 0, scaleE: 60, setChart() {}, setZoom() {}, invalidateSize() {} };
      let seen = true; const print = createTorusPrint({ stage, stage2: { getBoundingClientRect: () => box, querySelectorAll: () => [layer] }, disc, page, isDark: () => true, isPaneSeen: () => seen, drawApart: (plain) => { said.push(plain ? 'the shape\'s' : 'the pane\'s once more'); return true; } }), pane = () => said.push('the pane\'s');
      giveFigure(m, createBodyFigure(m)); print.reset('paint', 1); said.length = 0;
      assert.equal(print.paintsApart(), true, `${sig}, ${kind}`);
      print.paint(true, pane); assert.equal(heard(), 'the shape\'s, read, the pane\'s, worn', `${sig}, ${kind}: twice, and the pane's stays`);
      seen = false; assert.equal(print.paintsApart(), true); print.paint(true, pane); assert.equal(heard(), 'the shape\'s, read, worn', `${sig}, ${kind}: once where nobody sees the pane`);
      // (a print that draws by itself has painted the stage before it asks: the Scrolls, page-copies.js)
      print.paint(); assert.equal(heard(), 'the shape\'s, read, worn'); seen = true; print.paint(); assert.equal(heard(), 'the shape\'s, read, the pane\'s once more, worn', `${sig}, ${kind}: and what the pane shows is put back`);
      // a strip and a rosette read the Pattern as it stands, and follow it. The repeat of a wallpaper lies elsewhere now
      const slides = !/[∞•]/.test(sig), slide = (x) => { m.st.view = [1, 0, x, 0, 1, 0.2, 0, 0, 1]; };
      slide(0.3); assert.equal(print.paintsApart(), !slides, sig); if (!slides) continue;
      print.paint(); assert.equal(heard(), '', `${sig}: the shape waits, and the pane's is the only one`);
      assert.equal(print.paintsApart(), true, 'until the hand rests'); print.paint(true, pane); assert.equal(heard(), 'the shape\'s, read, the pane\'s, worn');
      // (another print does not wait for that)
      page.print.kind = other; slide(0.6); assert.equal(print.paintsApart(), true, `${sig}: ${other} is on the shape at once`); print.paint(true, pane); assert.equal(heard(), 'the shape\'s, read, the pane\'s, worn');
    }
    // none of its own where the scissors are off, in a print that runs, on the hyperbolic plane, and where the print is a rule
    for (const [sig, kind, on] of [['2222', 'pebbles', false], ['2222', 'jets', true], ['3333', 'pebbles', true], ['2222', 'quotient', true]]) {
      const m = makeModel(sig), page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: on, mainTab: 'surface' }, pane: {} };
      const print = createTorusPrint({ stage: { setTorusUnfold() {}, setSkin() {}, setTorusTile() {}, setFine() {}, card: () => 'desktop_high', side: () => 1082 }, stage2: { getBoundingClientRect: () => box, querySelectorAll: () => [] }, disc: { cellScale: 0.8, whole: 0, cover: 0, scaleE: 60, setChart() {}, setZoom() {}, invalidateSize() {} }, page, isDark: () => true, drawApart: () => true });
      if (on) giveFigure(m, createBodyFigure(m)); print.reset('paint', 1); assert.equal(print.paintsApart(), false, `${sig}, ${kind}, the scissors ${on ? 'on' : 'off'}`);
    }
  } finally { Object.assign(globalThis, had); }
});

test('the finer parts lie side by side in one texture on the card, which gives way to the next ones when all of those are there, and each is given back', () => {
  const made = new Set(), laid = [], gl = { TEXTURE0: 100, TEXTURE_2D: 1, RGBA8: 2, RGBA: 3, UNSIGNED_BYTE: 4, LINEAR: 5, LINEAR_MIPMAP_LINEAR: 6, CLAMP_TO_EDGE: 7, canvas: { addEventListener: (type, fn) => { lose = fn; } }, isContextLost: () => false, createTexture: () => { const t = {}; made.add(t); return t; }, deleteTexture: (t) => { assert.ok(made.delete(t)); }, activeTexture() {}, bindTexture: (_t, t) => { bound = t; }, texImage2D: (...a) => { bound.size = [a[3], a[4]]; }, texStorage2D: (_t, _n, _f, w, h) => { bound.size = [w, h]; }, texParameteri() {}, texParameterf: (_t, what, v) => { if (what === 21) bound.slant = v; }, getExtension: (name) => (name === 'EXT_texture_filter_anisotropic' ? { TEXTURE_MAX_ANISOTROPY_EXT: 21, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 22 } : null), getParameter: (what) => (what === 22 ? 16 : 4096), pixelStorei() {}, texSubImage2D: (_t, _l, x, y) => laid.push([bound, x, y]), generateMipmap: () => { bound.whole = true; } };
  let bound = null, lose = null; const tiles = createFinerTiles(gl), part = { width: 300, height: 300 }, room = [1, 1], lie = (n) => packed(Array(n).fill({ room }), 300), put = (n) => { for (let k = 0; k < n; k++) tiles.put(k, part, lie(n)); };
  assert.equal(tiles.places, null); put(5); assert.equal(tiles.places, null, 'not before they are all there'); tiles.wear(); const five = lie(5);
  assert.deepEqual(laid.map(([, x, y]) => [x, y]), five.at.map(([x, y]) => [x, y])); assert.deepEqual([tiles.places, laid[0][0].size, five.wide * five.high], [five, [five.wide, five.high], 5 * 300 * 300], 'and none of its room is left over');
  tiles.bind(); const [first] = laid[0]; assert.ok(bound === first && made.size === 1); assert.ok(!first.whole, 'in one size alone');
  // (the equidistant picture that ooo wears is drawn out three times as far one way as the other. That is read slantwise, and its parts were not until Fri 25 Dec 2026: they came out softer than what they lie over)
  assert.equal(first.slant, 8, 'read slantwise, as the picture under them is');
  put(1); tiles.bind(); assert.ok(bound === first && made.size === 2, 'the ones before are worn meanwhile'); tiles.wear(); tiles.bind(); assert.ok(bound !== first && made.size === 1 && !made.has(first)); assert.deepEqual(tiles.places, lie(1));
  put(2); put(3); assert.equal(made.size, 2, 'some that never were worn'); tiles.drop(false); assert.deepEqual([made.size, tiles.places], [1, lie(1)], 'those that a finger broke off alone'); put(2); tiles.drop(); assert.deepEqual([made.size, tiles.places], [0, null]);
  // (one of another size among them: the card would take it for none, and what it is read for would be black)
  put(1); tiles.wear(); const { places } = tiles; tiles.put(0, part, lie(2)); tiles.put(1, { width: 500, height: 300 }, lie(2)); tiles.wear(); assert.ok(tiles.places === places && made.size === 1, 'the ones before stay');
  tiles.drop();
  put(1); tiles.wear(); lose(); assert.equal(tiles.places, null, 'nor is one worn that went with its context');
});
