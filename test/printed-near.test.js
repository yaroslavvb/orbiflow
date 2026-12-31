// A printed surface read off the copies nearest the middle of the Pattern's picture (src/printed-near.js), and the stage off
// the screen laid by how far those reach (src/torus-print.js). His note of Tue 22 Dec 2026, 12:02, of oo in the Surface: "it's
// actually quite blurry and pixelated". The Quotient is a rule now (skin-print.js); this is for the prints that stay a picture.
//
// What is held: a triangle is read at a place where the pattern is the same as at its own, on every printed surface and
// wherever the pattern has been slid; every triangle once; none farther out than it lay, and on oo and ooo much nearer. And
// the stage: as near as the places read let it come; the whole disc once the sheet lies among its copies; as it was with the
// scissors on, when it is in sight as the small pane; and no other copies where an assignment gives them colours of their own.
// (As it opens the figure reads a picture of its one tile, from the press on, and its copies read that too: until Thu 24 Dec
// 2026 it went over from the nearest copies to its own places on the way, and the whole disc was laid with the first copy.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode, refreshView, shift, settle } from '../src/model.js';
import { apply, det, inv, matDiff, mul, rot, tx } from '../src/hyp.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { makeOpen, openShape } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';
import { isDiscShape, printedShape } from '../src/printed-shapes.js';
import { skinPrint, skinInk, liftOf } from '../src/skin-print.js';
import { nearCopies, reachOf } from '../src/printed-near.js';
import { createTorusPrint, fitsEqui } from '../src/torus-print.js';
import { radialParam, setRadialParam, startRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { density, screenDensity } from '../src/browser.js';

function rnd(seed = 5) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
/** The surface with its pattern slid k steps this way and that, as a hand slides it. */
function slidBy(sig, far, g) {
  const m = makeModel(sig);
  if (far) { shift(m, mul(rot(2 * Math.PI * g()), tx(far))); settle(m); }
  return m;
}
const HIS_OO = 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0', HIS_OOO = 'k=ooo&p=aAd.bBe.cCf.def&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/3.6_0_0/3.6_0_0/3.6_0_0';

test('every triangle is read where the pattern is the same, and once; on oo and ooo nearer the middle than it lay', () => {
  const g = rnd(3), said = [];
  for (const sig of ['oo', 'ooo', '3333', '237', '222222', '333333', '2222222222']) for (const far of [0, 0.7, 1.6, 2.6]) {
    const m = slidBy(sig, far, g), shape = printedUnfold(m, { disc: true }), mesh = shape.mesh.at(1), rule = skinPrint(m, 'quotient'), n = mesh.uv.length / 2;
    const near = nearCopies(m, rule, mesh, shape.home), laid = reachOf(mesh, mul(m.st.view, shape.home));
    // (each once: the same triangles, corner for corner)
    const keys = (t) => Array.from({ length: t.length / 3 }, (_, i) => `${t[3 * i]},${t[3 * i + 1]},${t[3 * i + 2]}`).sort();
    assert.deepEqual(keys(near.tri), keys(mesh.tri), sig);
    assert.equal(near.parts.reduce((s, p) => s + p.count, 0), mesh.tri.length, sig);
    let tried = 0, off = 0, reach = 1;
    for (const p of near.parts) for (let i = p.first; i < p.first + p.count; i += 3 * 29) {
      const at = [0, 1, 2].map((c) => 3 * (p.from + near.tri[i + c])), P = at.map((o) => [near.places[o], near.places[o + 1], near.places[o + 2]]);
      const U = [0, 1, 2].map((c) => liftOf(1, mesh.uv[2 * near.tri[i + c]], mesh.uv[2 * near.tri[i + c] + 1])), mid = (V) => [0, 1, 2].map((e) => 0.4 * V[0][e] + 0.33 * V[1][e] + 0.27 * V[2][e]);
      const read = apply(p.at, mid(P)), own = apply(shape.home, mid(U)), a = skinInk(rule, read), b = skinInk(rule, own);
      reach = Math.max(reach, apply(m.st.view, read)[2]);
      tried++; if (a.some((v, k) => Math.abs(v - b[k]) > 2e-3)) off++;
    }
    // (a place within the triangle, and not its middle, which lies on a line where the triangle is its own mirror image: on 3333 eleven of 362 fell to one side or the other by their last digit)
    assert.ok(tried > 100 && off <= 0.01 * tried, `${sig}, slid ${far}: ${off} of ${tried} read another piece`);
    assert.ok(Math.acosh(reach) <= near.reach + 1e-6, sig);
    // (the pillows' tiles are laid about the middle as they are: there the page keeps the places it has, where they are nearer)
    if (sig === 'oo' || sig === 'ooo') { assert.ok(near.reach < laid - (sig === 'oo' ? 0.3 : 0.1), `${sig}, slid ${far}: ${near.reach.toFixed(2)}, laid ${laid.toFixed(2)}`); said.push(`${sig} ${laid.toFixed(2)} → ${near.reach.toFixed(2)}`); }
  }
  assert.ok(said.length === 8, said.join('; '));
});

test('where a print has other colours in a mirror image, none of those is read', () => {
  let turned = 0;
  // (as a hand slides the pattern, before the model has settled on the pair of pants that has come to the middle)
  for (const sig of ['22*i', '22*22', '33*3', '22*2', '32*3', '3*4', '2*32']) for (const far of [0.9, 1.5]) for (const way of [0.2, 1.25, 2.3, 3.35, 4.4, 5.45]) {
    const home = makeModel(sig), m = refreshView({ ...home, st: { ...home.st, view: mul(mul(mul(rot(way), tx(far)), rot(-way)), home.st.view) }, geo: null }), shape = printedUnfold(m, { disc: true, lens: 1 }), rule = skinPrint(m, 'quotient');
    // (a part's own frame is taken to its hexagon as it stands by start.M: the copy that is read has the same hand as that, or is a mirror image)
    const over = (handed) => nearCopies(m, rule, shape.mesh.at(1), shape.home, null, handed).parts.filter((p) => det(mul(m.st.view, p.at)) * det(p.start.M) < 0).length;
    turned += over(false);
    assert.equal(over(true), 0, `${sig}, slid ${far}`);
  }
  assert.ok(turned > 10, `${turned} parts are read in a mirror image where that does not matter`);
});

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
/** The painter of the figure with a stage and a disc that write down what they are told. */
function stand(hash, kind, { dec = false, theme = true } = {}) {
  const m = decode(hash), told = { chart: '', zoom: 1, frames: [], rule: null, resized: 0, redraws: 0 };
  startRadialParams(areaOfState(m.st), true);
  const page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: dec, mainTab: 'surface' }, pane: {} };
  const disc = { cellScale: 1, setChart: (c) => { told.chart = c; }, setZoom: (z) => { told.zoom = z; }, invalidateSize: () => { told.resized++; } };
  const stage = { setTorusUnfold: (f) => told.frames.push(f), setSkin: (r) => { told.rule = r; }, setTorusTile: (t) => { told.tile = t; }, card: () => 'desktop_high' };
  const stage2 = { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) };
  const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => theme, paneDraws: () => !!told.pane, onCellChange: () => { told.redraws++; } });
  print.reset('paint', 1);
  return { print, told, page, m, frame: () => told.frames.at(-1) };
}
/** How many of the stage's half sides (the disc's own rim lies at 0.94 of one, at zoom 1) the place D from the middle stands out. */
const standsAt = ({ zoom }, D) => 0.94 * zoom * Math.tanh(D / 2);

test('the stage comes as near as the places read let it, and the figure is told how it stands', () => {
  for (const [hash, name] of [[HIS_OO, 'oo'], [HIS_OOO, 'ooo'], ['k=3333', '3333'], ['k=237', '237']]) for (const kind of ['jets', 'chain', 'weave', 'clocks']) {
    const { told, frame, print } = stand(hash, kind), f = frame(), far = f.near ? f.near.reach : reachOf(f.shape.mesh.at(1), mul(f.view ?? decode(hash).st.view, f.shape.home));
    // (a flow's lies over what is read of it, as long and as high, and no square about the middle: test/coat-place.test.js)
    if (kind === 'jets') { const { sides, lens } = f.cell; assert.ok(sides && Math.abs(told.zoom * Math.min(...sides) - lens) < 1e-9 && lens > 0.95 / Math.tanh(far / 2), `${name}: ${lens.toFixed(2)} times nearer, ${sides}`); continue; }
    const at = standsAt(told, far);
    assert.ok(at > 0.72 && at < 0.94, `${name} ${kind}: the farthest place read stands at ${at.toFixed(2)} of half the stage (zoom ${told.zoom.toFixed(2)})`);
    assert.deepEqual([told.chart, print.chart(), f.cell.reach, f.cell.lens], ['disc', 'disc', 0, told.zoom], `${name} ${kind}`);
  }
});

test('oo is read off its nearest copies, and a unit of its worst place has 120 pixels where it had 28 across the radius', () => {
  const { told, frame } = stand(HIS_OO, 'jets'), f = frame();
  assert.ok(f.near && f.near.parts.length > 4 && f.view);
  // px to a unit, D from the middle, on a stage of so many px: in the equidistant disc, across the radius, as it was; in Poincaré's
  const across = (px, D) => (0.47 * px * (D / radialParam('equi'))) / Math.sinh(D), there = (px, zoom, D) => (0.47 * px * zoom) / (2 * Math.cosh(D / 2) ** 2);
  const laid = reachOf(f.shape.mesh.at(1), mul(f.view, f.shape.home)), was = across(1160, laid), now = there(2048, f.cell.lens, f.near.reach);
  assert.ok(was < 30 && now > 120, `${was.toFixed(0)} → ${now.toFixed(0)}`);
});

test('as it opens the stage has the one tile, and the whole disc once most of the copies are out; with the scissors on it stays as the small pane has it', () => {
  const { print, told, frame, page, m } = stand(HIS_OO, 'jets');
  const zoom = told.zoom, redraws = told.redraws;
  assert.ok(zoom > 1);
  // (until its opening is made the closed figure stands as it stood)
  print.unfold({ t: 1, tile: 0 });
  assert.ok(told.zoom === zoom && told.redraws === redraws && frame().near && !frame().shape.opens, 'nothing is made of how it opens yet');
  whole(makeOpen(m));
  print.unfold({ t: 1, tile: 0 });
  // (a surface whose tile runs far out: the equidistant disc has the more of its pixels there, and all of the tile lies in it)
  const { reach, home } = openShape(m, printedUnfold(m, { disc: true })), as = [told.chart, told.zoom];
  assert.deepEqual([...as, told.redraws], ['equi', 1, redraws + 1], 'the press: a picture of the tile is asked for');
  assert.ok(reach < radialParam('equi') && reach > 0.5 * radialParam('equi'), 'and has room for all of it');
  // (the closed figure shows its old picture until there is one of the tile, which is drawn from the tile's own middle: the page's view is back after it)
  assert.ok(frame().near && !frame().shape.opens);
  const view = m.st.view, from = print.through(() => null, (draw) => (draw(), m.st.view));
  assert.ok(matDiff(from, inv(home)) < 1e-6 && m.st.view === view, 'seen from its own middle');
  print.paint(true);
  assert.ok(frame().shape.opens && !frame().near, 'and then it is the figure that opens that stands there');
  for (const [t, tile] of [[0.7, 0], [0.3, 0], [0, 0], [0, 0.2], [0, 0.5]]) { print.unfold({ t, tile }); print.paint(true); }
  assert.deepEqual([told.chart, told.zoom, told.redraws], [...as, redraws + 1], 'nothing more changes on that way, nor with the first copies');
  print.unfold({ t: 0, tile: 0.6 });
  assert.deepEqual([told.chart, told.zoom, told.redraws], ['disc', 1, redraws + 2], 'most of the copies are out: the whole disc, drawn again, for what fills the picture between them');
  print.unfold({ t: 0.5, tile: 0 });
  assert.deepEqual([told.chart, told.zoom, told.redraws], [...as, redraws + 3], 'and back');
  print.unfold(null); print.paint(true); print.paint(true);
  assert.ok(told.zoom === zoom && frame().near && !frame().shape.opens, 'closed again: as near as it was');
  const drawn = told.redraws;
  page.layout.decomposing = true;
  print.paint(false);
  assert.deepEqual([told.chart, told.zoom, told.redraws], ['disc', 1, drawn + 1], 'the small pane: the whole disc');
  // (the prints that the strands' painter draws stand there in the equidistant disc, where all of the figure fits it; a fluid
  //  is drawn in Poincaré's, and is read so)
  assert.equal(fitsEqui(page.view.m, radialParam('equi')), true);
  const pane = (kind) => { const s = stand(HIS_OO, kind, { dec: true }), { cell } = s.frame(); return [s.told.chart, s.told.zoom, cell.reach, cell.lens]; };
  for (const kind of ['chain', 'pebbles', 'quotient', 'pants']) assert.deepEqual(pane(kind), ['equi', 1, radialParam('equi'), 1], kind);
  for (const kind of ['jets', 'fluid', 'weave', 'clocks']) assert.deepEqual(pane(kind), ['disc', 1, 0, 1], kind);
  // (nor does what is in sight change where the figure is unfolded beside it)
  const s = stand(HIS_OO, 'chain', { dec: true }), was = s.told.redraws;
  s.print.unfold({ t: 0, tile: 0.5 });
  assert.deepEqual([s.told.chart, s.told.zoom, s.told.redraws], ['equi', 1, was]);
});

test('where an assignment gives the copies colours of their own, each place is read where it lies', () => {
  const m = decode(HIS_OO);
  try {
    tcSet({ ...tcParse('c2.1.0.0.0'), sig: tcSigOf(m) });
    assert.equal(stand(HIS_OO, 'jets').frame().near, undefined, 'the Jets take the assignment');
    assert.ok(stand(HIS_OO, 'chain').frame().near, 'the Voronoi does not');
    // (and where it comes and goes while the figure stands)
    const s = stand(HIS_OO, 'jets');
    tcClear(); s.print.paint(true);
    assert.ok(s.frame().near, 'cleared');
    tcSet({ ...tcParse('c2.1.0.0.0'), sig: tcSigOf(m) }); s.print.paint(true);
    assert.equal(s.frame().near, undefined, 'set again');
  } finally { tcClear(); }
  assert.ok(stand(HIS_OO, 'jets').frame().near);
});

test('a slide of the pattern moves the places read with it, and other copies are sought once it has gone some way', () => {
  const slid = (kind) => {
    const s = stand(HIS_OO, kind);
    return { ...s, slide(d) { const next = decode(HIS_OO); shift(next, tx(d)); s.page.view.m = { ...s.m, st: { ...s.m.st, view: next.st.view } }; s.print.paint(true); } };
  };
  const { frame, page, told, slide } = slid('chain'), near = frame().near, zoom = told.zoom;
  slide(0.1);
  assert.equal(frame().near, near, 'a tenth of a unit: the same copies');
  assert.equal(frame().view, page.view.m.st.view, 'read by the view of now');
  assert.equal(told.zoom, zoom);
  slide(0.5);
  assert.notEqual(frame().near, near, 'half a unit: others');
  // (a flow is read off a picture about a place of the surface's own, wherever the Pattern has gone: coat-place.js)
  const flow = slid('jets'), had = flow.frame(), lens = flow.told.zoom;
  for (const d of [0.1, 0.5, 1.5]) { flow.slide(d); assert.ok(flow.frame().near === had.near && flow.frame().view === had.view && flow.told.zoom === lens, `${d}`); }
});

test('slid while it stood closed, the figure opens onto the pattern as it stands now, and not as it stood before', () => {
  for (const hash of [HIS_OO, HIS_OOO, 'k=3333', 'k=237']) for (const kind of ['quotient', 'pants', 'jets', 'chain']) {
    const { print, frame, m } = stand(hash, kind), made = frame().shape, opens = () => openShape(m, printedUnfold(m, { disc: true }));
    whole(makeOpen(m));
    const before = opens().near;
    shift(m, tx(0.12)); print.paint(true);
    // (closed, a rule and the nearest copies do not go by the view, and no mesh is made for it)
    if (kind === 'quotient' || frame().near) assert.equal(frame().shape, made, `${hash} ${kind}: no mesh is made while it is closed`);
    print.unfold({ t: 0.5, tile: 0 }); print.paint(true);
    const opened = frame().shape;
    assert.ok(opened.opens && matDiff(opened.near, opens().near) < 1e-9 && matDiff(opened.near, before) > 0.1, `${hash} ${kind}: its way ends at the pattern's own view`);
    print.paint(true); print.unfold({ t: 0.4, tile: 0 });
    assert.equal(frame().shape, opened, `${hash} ${kind}: and is not made again while nothing moves`);
  }
});

test('where the companion pane draws the print, the stage is the whole disc that it draws, whichever comes first', () => {
  for (const hash of [HIS_OO, 'k=3333']) {
    const s = stand(hash, 'commas');
    assert.ok(s.told.zoom > 1);
    s.told.pane = true; s.print.paint(true); s.print.paint(true);
    assert.deepEqual([s.told.chart, s.told.zoom, s.frame().cell.reach, s.frame().cell.lens], ['disc', 1, 0, 1], hash);
    s.page.layout.decomposing = true; s.print.paint(true);
    assert.equal(s.told.chart, 'disc', `${hash}: with the scissors on too`);
    s.page.layout.decomposing = false; s.told.pane = false; s.print.paint(true);
    assert.ok(s.told.zoom > 1, `${hash}: and near again without it`);
  }
});

test('the stage has 2048 pixels while the figure alone reads it, and the screen\'s own else', () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = { devicePixelRatio: 1 };
  const one = stand(HIS_OO, 'chain');
  assert.equal(Math.round(580 * density()), 1024, 'on a screen with one pixel to a CSS pixel, half as many');
  one.page.print.torusMode = ''; one.print.reset('', 1);
  window.devicePixelRatio = 2;
  const s = stand(HIS_OO, 'chain'), px = () => Math.round(580 * density());
  assert.deepEqual([px(), s.told.resized], [2048, 1]);
  s.print.paint(true);
  assert.deepEqual([s.told.tile.width, s.told.resized, s.told.redraws], [2048, 1, 0], 'the picture the figure reads is as large');
  s.page.layout.decomposing = true; s.print.paint(false);
  // (until Thu 24 Dec 2026 it had the screen's own pixels then: the shape stood bare. It keeps its print under the scissors now, and is to be as sharp there)
  assert.deepEqual([px(), s.told.redraws], [2048, 1], 'with the scissors on it is drawn as the small pane has it, as fine as without them');
  s.page.layout.decomposing = false; s.print.paint(false);
  assert.equal(px(), 2048);
  s.page.print.kind = 'quotient'; s.print.reset('paint', 1);
  assert.equal(density(), screenDensity(), 'a rule reads none');
  s.page.print.kind = 'weave'; s.print.reset('paint', 1);
  assert.equal(px(), 2048);
  s.page.print.torusMode = ''; s.print.reset('', 1);
  assert.equal(density(), screenDensity(), 'and in the Pattern it is the screen\'s');
  if (was) Object.defineProperty(globalThis, 'window', was); else delete globalThis.window;
});

test('a print that is a rule has the Pattern painted for it twice, when the page has stood still, so that the end of Unfold finds its painter warm', async () => {
  const s = stand(HIS_OO, 'quotient'), wait = (ms) => new Promise((done) => setTimeout(done, ms)), wantsNone = () => s.print.ruled;
  s.print.paint(false);
  assert.ok(wantsNone() && s.told.redraws === 0, 'not at once');
  // (frames that follow one another: something moves)
  for (let i = 0; i < 16; i++) { await wait(50); s.print.paint(false); }
  assert.ok(wantsNone() && s.told.redraws === 0, 'nor while something moves');
  for (let i = 0; i < 40 && s.told.redraws === 0; i++) await wait(50);
  assert.ok(!wantsNone() && s.told.redraws === 1, 'then it is');
  s.print.paint(true);
  assert.ok(!wantsNone() && s.told.redraws === 2, 'and in the next frame again: the second picture takes as long as the first');
  s.print.paint(true); await wait(1300);
  assert.ok(wantsNone() && s.told.redraws === 2, 'and no more for this surface and this print');
});

test('a reach that a hand has set too near for the surface leaves the small pane in Poincaré\'s disc', () => {
  const s = stand(HIS_OO, 'chain', { dec: true });
  assert.equal(s.told.chart, 'equi');
  setRadialParam('equi', 2);
  s.print.paint(false);
  assert.equal(s.told.chart, 'disc');
  startRadialParams(4 * Math.PI, true);
});

test('all the printed surfaces of the disc are in the sweep of shapes', () => {
  for (const sig of ['oo', 'ooo', '3333', '237', '222222', '333333', '2222222222']) assert.ok(isDiscShape(printedShape(makeModel(sig))), sig);
});
