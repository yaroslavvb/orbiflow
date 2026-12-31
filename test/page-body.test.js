// The page and the figure that the scissors cut (src/page-body.js): when a surface has one, how long it keeps it, and what comes of it where none can be made.
//
// His ask of Wed 23 Dec 2026: "Ideally, use the same shape, and the cut functionality works with it."
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageBody } from '../src/page-body.js';
import { createPageSurfaceViews } from '../src/page-surface-views.js';
import { createBodyFigure } from '../src/body-figure.js';
import { figureOf, giveFigure } from '../src/printed-shapes.js';
import { canCutM, decode, doCut, doJoin, encode, makeModel, piecesOf, setLen, setTw } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { drawingsOf } from '../src/surface-views.js';
import { whole } from '../src/in-steps.js';
import { wearsPrint } from '../src/skin-sheet.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { tcParse, tcSet } from '../src/tc-store.js';
import { pageOf as tcPageOf } from './_tc-page.js';

const model = (name) => makeModel(parseSignature(name));
/** The page as far as it is asked here. still: motion is to be reduced. */
function pageOf(m, layout = {}, still = false, page = { view: { m }, layout: {}, figure: { phases: [] }, choice: { sel: [], pv: null, active: null } }) {
  Object.assign(page.layout, { mainTab: 'surface', decomposing: true, ...layout });
  let both = false;
  const body = createPageBody({ page, parts: { layout: { both: () => both }, surfaceViews: { drawn() {} } }, dom: { still } });
  return { page, body, wide: (on) => { both = on; } };
}
const before = (m) => ({ kind: m.kind, st: m.st, geo: m.geo });
/** What goes wrong is said where errors are (loop.js, reportErr). */
function hears(t) { const had = globalThis.reportError, heard = []; globalThis.reportError = (e) => heard.push(String(e.message ?? e)); t.after(() => { globalThis.reportError = had; }); return heard; }

test('a surface has the figure that is cut while the scissors are on, and from the first cut of his own for good', () => {
  const m = model('o33'), { page, body } = pageOf(m, { decomposing: false });
  assert.equal(body.take(), false);
  assert.equal(body.has(), false, 'with the scissors off it stands as it opens');
  page.layout.decomposing = true;
  assert.equal(body.take(null, true), false); assert.equal(body.has(), false, 'asked for later, it is only begun');
  assert.ok(body.toCome(), 'and can be made in steps');
  whole(body.toCome());
  assert.equal(body.take(), true, 'the print is to be laid on it');
  const figure = figureOf(m);
  assert.ok(figure && body.has());
  assert.equal(body.take(), false, 'once');
  setLen(m, 0, 2.6); body.take();
  assert.equal(figureOf(m), figure, 'a slider moves the same figure on');
  const was = before(m), { id } = doCut(m, { f: 0 }, { f: 1 });
  body.changed(was);
  assert.equal(figureOf(m), figure, 'and so does a cut');
  assert.equal(body.take(), true, 'which has other points');
  page.layout.decomposing = false;
  assert.equal(body.take(), false); assert.ok(body.has());
  const cut = before(m); doJoin(m, id); body.changed(cut, true);
  assert.equal(figureOf(m), figure, 'and a cut that is joined');
});

test('the page knows whether a shape is there from the scissors alone: one that opens without them has another, and so a link says them (page-url.js)', () => {
  const m = model('*22222'), { page, body } = pageOf(m, { decomposing: false });
  assert.equal(body.isScissors(), false, 'there is none');
  page.layout.decomposing = true; body.take(); assert.equal(body.isScissors(), true);
  page.layout.decomposing = false; body.take(); assert.equal(body.isScissors(), true, 'they are put away, and it stands there still');
  const n = model('3333'), cut = pageOf(n); cut.body.take(); assert.equal(cut.body.isScissors(), true);
  const was = before(n); doCut(n, { f: 0 }, { f: 2 }); cut.body.changed(was);
  assert.deepEqual([cut.body.has(), cut.body.isScissors()], [true, false], 'cut another way than it opens with, it has it in every page');
});

test('the flat torus has the shape that is cut for as long as the scissors are on, and until its rims have closed', () => {
  // (his note of Sun 27 Dec 2026, 14:58: "There's nothing in the actual shape in the Fenchel-Nielsen cut that shows — there's nothing moving in this cut". Until then no figure was made for it. The donut that he sees
  // without the scissors is the stage's own, which Unfold rolls out from its own place: body-torus.js)
  const m = model('o'), { page, body } = pageOf(m, { decomposing: false });
  assert.deepEqual([body.take(), body.has()], [false, false], 'with the scissors off it stands as it opens');
  page.layout.decomposing = true;
  assert.equal(body.take(), true, 'the print is to be laid on it');
  const figure = figureOf(m);
  assert.ok(figure && body.has(), 'the scissors have a shape to open');
  assert.equal(body.isScissors(), false, 'it goes with them, so a link has nothing to say of it once they are away');
  assert.equal(body.take(), false, 'once');
  figure.stand(1);
  setTw(m, 1, 0.3); setLen(m, 1, 2);
  assert.equal(body.take(), false); assert.ok(figureOf(m) === figure, 'a slider moves the same figure on');
  page.layout.decomposing = false;
  figure.stand(0.4);
  assert.equal(body.take(), false); assert.ok(figureOf(m) === figure, 'its rims are closing');
  figure.stand(0);
  assert.equal(body.take(), true, 'the print goes back to the donut that the stage draws'); assert.equal(body.has(), false);
  assert.equal(body.take(), false);
  page.layout.decomposing = true; body.take();
  assert.ok(figureOf(m) === figure, 'the same one at the next press');
  // (the other flat surfaces have no curve to be cut at: a strip, a rosette and a cushion stand under the scissors as they did)
  for (const name of ['**', '*x', 'xx', 'ii', '4.', '*2222', '442', '333']) { const { body: other } = pageOf(model(name)); assert.equal(other.take(), false, name); assert.equal(other.has(), false, name); }
});

/** The ends of a surface as Cut is asked for them, by name: f0 the first cone point, c1 the end that the curve 1 is the rim of, c1+ and c1- the two sides of a handle's. */
const endsOf = (m) => new Map(piecesOf(m).flatMap((p) => p.ends).map(({ f, c, s }) => (f !== undefined ? ['f' + f, { f }] : s === undefined ? ['c' + c, { c }] : ['c' + c + (s ? '+' : '-'), { c, s }])));
/** The processor's own time that something takes this thread, ms. */
function spent(work) { const now = () => { const { user, system } = process.threadCpuUsage ? process.threadCpuUsage() : process.cpuUsage(); return (user + system) / 1000; }, t = now(); work(); return now() - t; }

test('about whichever two ends a surface is cut it stays on its figure, and so it does when they are joined again', () => {
  // (a sheet of the surface's own is laid by the cuts that it opens with. For any other cut one was laid anew: none came of it for most of these, and the figure stood bare, after the Join too;
  // and on the pillow of seventeen points it took five seconds, in the midst of the press)
  for (const [name, a, b] of [['2345', 'f0', 'f2'], ['23456', 'f0', 'f3'], ['o33', 'c1+', 'f1'], ['oo33', 'c1+', 'f0'], ['oooo', 'c1+', 'c2+'], ['oo*642', 'c1+', 'c3'], ['46***', 'f1', 'c2'], ['22**', 'f0', 'c1'], ['7777777', 'f5', 'f1'], ['22222222222222222', 'f3', 'f8']]) {
    const m = model(name), { body } = pageOf(m), named = endsOf(m), ends = [named.get(a), named.get(b)];
    assert.ok(ends.every(Boolean), `${name} has ${a} and ${b} among ${[...named.keys()].join(' ')}`);
    body.take();
    const figure = figureOf(m), was = before(m);
    assert.ok(figure && canCutM(m, ...ends).ok, name);
    const { id } = doCut(m, ...ends);
    let says = '?';
    const asked = spent(() => { says = wearsPrint(m); });
    assert.equal(says, '', `${name}: it has no sheet of its own any more`); assert.ok(asked < 30, `${name}: and that is said in ${asked.toFixed(0)} ms`);
    body.changed(was); body.take();
    assert.ok(figureOf(m) === figure && figure.cut, `${name} cut about ${a} and ${b}`);
    const cut = before(m);
    doJoin(m, id); body.changed(cut, true); body.take();
    assert.equal(figureOf(m), figure, `${name} joined again`);
    // (and as an address has it, with the scissors off)
    const other = pageOf(model(name), { decomposing: false });
    doCut(other.page.view.m, ...ends);
    assert.ok(other.body.take() && other.body.has(), `${name} cut about ${a} and ${b}, from an address`);
  }
});

test('a pillow with three points has nothing to cut, and opens with the scissors on all the same', (t) => {
  // (it threw there, on the branch that this was made on: a surface that is one pair of pants has no curve to lay its body by)
  const heard = hears(t);
  for (const name of ['23i', '24i', '237', 'iii', '334']) { const { body } = pageOf(model(name)); assert.equal(body.take(), false, name); assert.equal(body.take(), false, name); }
  assert.deepEqual(heard, []);
});

test('beside the Pattern the figure is made only where there is room for the two of them', () => {
  const m = model('o33'), it = pageOf(m, { mainTab: 'pattern' });
  it.body.take(); assert.equal(it.body.has(), false);
  it.wide(true); it.body.take(); assert.equal(it.body.has(), true);
});

test('an address says on which copy of the pattern the shape lies, for whenever it is made; one with "Time + Color" that says nothing of it is an old one, and opens as it did', (t) => {
  // (on this surface, under this assignment, an old one shows patches of three colours: body-figure.js, inPatches. In a page that is only put under it later the shape is of one copy)
  const at = (look, layout = {}) => {
    const it = tcPageOf(t, '3333', 'c3.0.1.2', false, true); it.wear('scrolls');
    const { page, body } = pageOf(it.m, layout, false, it.page); body.take({ tab: page.layout.mainTab, dec: true, tc: '', fig: '', ...look });
    const says = () => { it.look(); figureOf(it.m).record(it.m); return body.copyWord(); };
    return { page, body, says };
  };
  const own = at({}).says(), other = ['0.1.2_0', '1.2.0_0', '2.0.1_0'].find((word) => word !== own);
  assert.match(own, /^\d\.\d\.\d_0$/);
  const old = at({ tc: 'c3.0.1.2' }); assert.equal(old.says(), '', 'an old one');
  // (and as the scissors are put away and pressed again it is of one copy there too, though it is the same figure)
  old.page.layout.decomposing = false; old.body.letGo(); assert.equal(old.body.has(), false); old.page.layout.decomposing = true; old.body.take(); assert.equal(old.says(), own);
  assert.equal(at({ tc: 'c3.0.1.2', fig: other }).says(), other);
  // (with the Pattern in front it is made when the Surface is asked for)
  for (const [look, word] of [[{ fig: other }, other], [{}, own]]) {
    const { page, body, says } = at({ tc: 'c3.0.1.2', ...look }, { mainTab: 'pattern' }); assert.equal(body.has(), false);
    page.layout.mainTab = 'surface'; body.take(); assert.equal(says(), word);
  }
});

test('until the shape is made the page says of it what its own address said, over a cut too; not under another assignment, and not once the scissors were put away', (t) => {
  // (a page that is loaded again with the Pattern in front has no shape yet. It dropped the word, and with the next Reload the shape was on another copy)
  const opened = () => {
    const it = tcPageOf(t, '3333', 'c3.0.1.2', false, true), at = pageOf(it.m, { mainTab: 'pattern' }, false, it.page); it.wear('scrolls');
    // (the page sets the assignment after that, page-load.js: it has another number then)
    at.body.take({ tab: 'pattern', dec: true, tc: 'c3.0.1.2', fig: '1.2.0_0' }); tcSet({ ...tcParse('c3.0.1.2'), sig: tcSigOf(it.m) }); at.body.under(); return { ...at, it, m: it.m };
  };
  const a = opened(); assert.equal(a.body.has(), false); assert.equal(a.body.copyWord(), '1.2.0_0');
  const was = before(a.m); doCut(a.m, { f: 0 }, { f: 2 }); a.body.changed(was); assert.equal(a.body.copyWord(), '1.2.0_0', 'after a cut');
  const b = opened(); tcSet({ ...tcParse('c3.1.0.0'), sig: tcSigOf(b.m) }); assert.equal(b.body.copyWord(), '', 'another assignment');
  b.page.layout.mainTab = 'surface'; b.body.take(); b.it.look(); figureOf(b.m).record(b.m); const anew = b.body.copyWord();
  const c = tcPageOf(t, '3333', 'c3.1.0.0', false, true), of = pageOf(c.m, {}, false, c.page); c.wear('scrolls'); of.body.take(); c.look(); figureOf(c.m).record(c.m); assert.equal(anew, of.body.copyWord(), 'and the shape goes by that one alone');
  const d = opened(); d.page.layout.mainTab = 'surface'; d.body.take(); d.page.layout.decomposing = false; d.body.letGo(); assert.equal(d.body.copyWord(), '', 'put away');
});

test('where the figure cannot be made the page says so and goes on, and does not try again at each picture', (t) => {
  // (a cut that failed there had cut the surface and shown nothing of it; and an address that did opened another surface, for the page's start takes its own then)
  const heard = hears(t), m = model('oo'), { st } = m;
  let asked = 0;
  const bad = { kind: 'H', st, get geo() { asked++; throw new Error('no such state'); } }, { body, page } = pageOf(bad);
  assert.equal(body.take(), false); assert.equal(body.has(), false);
  assert.deepEqual(heard, ['no such state']);
  const n = asked; body.take(); body.take();
  assert.equal(asked, n, 'it is not tried again');
  // (and one that has a figure keeps it, whatever becomes of the next state of it)
  const good = model('oo'), next = model('oo');
  giveFigure(good, { after() { throw new Error('nor this one'); }, cutAs() { throw new Error('nor so'); }, cut: null });
  page.view.m = good; assert.equal(body.take(), false);
  page.view.m = next; body.changed(before(good));
  assert.deepEqual(heard, ['no such state', 'nor so', 'nor this one']);
  assert.equal(figureOf(next), null, 'the figure is made afresh for it');
  assert.equal(body.take(), true);
});

test('where motion is to be reduced the pieces stand apart, and together, with the press', () => {
  // (the live page's bare figure did so, and until Thu 24 Dec 2026 the shape that is cut took its second all the same)
  for (const [name, a, b] of [['o33', { f: 0 }, { f: 1 }], ['2222', { f: 0 }, { f: 1 }]]) for (const still of [true, false]) {
    const m = model(name), { body } = pageOf(m, {}, still);
    body.take();
    const figure = figureOf(m), places = () => figure.record(m).mesh.at(1).pos.slice(), moves = () => { const was = places(); figure.stand(1, 5e6); figure.stand(1, 5e6 + 450); figure.stand(1, 9e6); const now = places(); return Math.max(...now.map((v, i) => Math.abs(v - was[i]))) / figure.size; };
    figure.stand(1, 0); figure.stand(1, 1e6);
    const was = before(m), { id } = doCut(m, a, b);
    body.changed(was); body.take();
    assert.equal(figure.moving, !still, `${name}: on its way after the cut`);
    assert.ok(still ? moves() < 1e-6 : moves() > 0.02, `${name}: and moves no more`);
    const cut = before(m); doJoin(m, id); body.changed(cut, true); body.take();
    assert.equal(figure.moving, !still, `${name}: on its way after the join`);
    assert.ok(still ? moves() < 1e-6 : moves() > 0.02);
  }
});

test('under Plain a surface that the bare figure shows otherwise is on the shape that is cut from the first; and one that is let go is kept for the next press', () => {
  // (a reader, Thu 24 Dec 2026: with a Length of its own in the address, with a crown beside two other ends and on a plate with arcs the surface was one shape before the scissors and another under them)
  const slid = (name, c, len) => { const m = model(name); setLen(m, c, len); return m; };
  for (const [name, m, own] of [...['333*', 'o33', 'fff', '3333', '*642'].map((s) => [s, model(s), false]), ...['33*22', '22*33', '333*4', '*23456'].map((s) => [s, model(s), true]), ['o33 slid', slid('o33', 1, 7), true], ['333* slid', slid('333*', 2, 5), true]]) {
    const { page, body } = pageOf(m, { decomposing: false });
    page.print = { unpainted: true };
    assert.equal(body.ownInPlain(m), own, name);
    body.take();
    assert.equal(body.has(), own, `${name}: before the scissors`);
    page.layout.decomposing = true; body.take();
    const figure = figureOf(m);
    if (own) { assert.ok(figure, `${name}: under them`); page.print.unpainted = false; assert.equal(body.has(), true); continue; }
    if (!figure) continue;
    page.layout.decomposing = false; body.letGo();
    assert.equal(body.has(), false, `${name}: bare again`);
    page.layout.decomposing = true; body.take();
    assert.equal(figureOf(m), figure, `${name}: the same one at the next press`);
  }
  // (and so it is in a page that its own address opens. With five decimals of a Length each of these was taken for one that had been slid, and with a cusp the two shapes are not alike: until Fri 25 Dec 2026)
  for (const name of ['∞∞∞∞', '22∞∞', '222∞', '2222∞', '3333', '2345', '33333', '2223']) assert.equal(pageOf(model(name)).body.ownInPlain(decode(encode(model(name)))), false, `${name}, by its address`);
});

test('as the rims of the donut have closed a print that runs goes on on the stage\'s own, and its last picture lies over that of one that stands', async (t) => {
  // (found Sun 27 Dec 2026: under the last picture the Jets stood still for a moment, and were seen twice for a quarter of a second)
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const had = globalThis.requestAnimationFrame; globalThis.requestAnimationFrame = () => 1; t.after(() => { globalThis.requestAnimationFrame = had; });
  for (const [kind, unpainted, kept] of [['jets', false, 0], ['clocks', false, 0], ['waves', false, 0], ['fields', false, 0], ['quotient', false, 1], ['scrolls', false, 1], ['jets', true, 1]]) {
    const m = model('o'), what = unpainted ? 'Plain' : kind, said = { last: 0, laid: 0 }, page = { view: { m, feats: [] }, print: { kind, unpainted, cut: 'own', torusMode: unpainted ? 'plane' : 'paint' }, layout: { decomposing: false, mainTab: 'surface' }, figure: { phases: [] }, pane: {} };
    giveFigure(m, createBodyFigure(m));
    const figure = figureOf(m), parts = {
      stage: { keepLast() { said.last++; } }, theme: { isDark: () => true }, guests: { unfNow: () => null, zipNow: () => null }, meters: { getSkipLog: () => null, fidelity: { resetMetrics() {}, suppress() {} } },
      body: { pose: (p) => p, has: () => !!figureOf(m), ownInPlain: () => false, letGo() { giveFigure(m, null); } }, print: { syncTorus() { said.laid++; } },
    };
    const views = (parts.surfaceViews = createPageSurfaceViews({ page, parts, dom: { $: () => null } }));
    views.load(); assert.equal(views.front(), 'torus');
    figure.stand(0.5); page.pane.dirty3 = false; views.drawing(); t.mock.timers.tick(1100);
    assert.deepEqual([figureOf(m), page.pane.dirty3, said.laid], [figure, true, 0], `${what}: they still close`);
    figure.stand(0); views.drawing(); t.mock.timers.tick(1100);
    assert.deepEqual([figureOf(m), said.laid, said.last], [null, 1, kept], what);
  }
});

test('the scissors with another model in front: the page\'s own shape comes there and is cut, and the model is back once its rims have closed', (t) => {
  const had = globalThis.requestAnimationFrame; globalThis.requestAnimationFrame = () => 1; t.after(() => { globalThis.requestAnimationFrame = had; });
  // (from Sun 20 to Mon 28 Dec 2026 the model stayed, and a press of the scissors did nothing that one saw: QUEUE.md, item 65)
  for (const name of ['oo', 'o', 'oiii']) {
    const m = model(name), page = { view: { m }, layout: { mainTab: 'surface', decomposing: false }, print: { unpainted: false, kind: 'jets', cut: 'own' }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null }, pane: {} };
    const parts = { stage: { keepLast() {} }, theme: { isDark: () => true }, guests: { unfNow: () => null, zipNow: () => null }, meters: { getSkipLog: () => null, markViewSwitch() {}, fidelity: { resetMetrics() {}, suppress() {} } }, layout: { both: () => false }, print: { syncTorus() {} }, url: { address() {} } };
    parts.body = createPageBody({ page, parts });
    const views = (parts.surfaceViews = createPageSurfaceViews({ page, parts, dom: { $: () => null } }));
    views.load();
    const own = views.front(), other = drawingsOf(parseSignature(name)).map((d) => d.id).find((id) => id !== own);
    assert.ok(other, `${name} has another model than ${own}`);
    views.set(other);
    assert.equal(views.front(), other);
    page.layout.decomposing = true; parts.body.take();
    assert.equal(views.front(), own, `${name}: what is cut is in front`);
    assert.equal(views.now(), other, 'and the choice stands');
    const figure = figureOf(m);
    figure.stand(1, Infinity);
    page.layout.decomposing = false; parts.body.take();
    assert.ok(figure.apart > 0);
    assert.equal(views.front(), own, `${name}: its rims still close`);
    // (Zip it up opened while they close has the stage for itself: nobody asks for a picture of the model until it is shut. Until the evening of that day the stage was drawn without end under it)
    const asked = { n: 0 }; parts.print = { syncTorus() { asked.n++; } }; parts.guests.zipNow = () => ({ shows: () => true, covers: () => true }); page.pane.dirty3 = false;
    views.drawing(); assert.deepEqual([page.pane.dirty3, asked.n], [false, 0], `${name}: under Zip it up`);
    parts.guests.zipNow = () => null; views.drawing(); assert.deepEqual([page.pane.dirty3, asked.n], [true, 0], `${name}: they go on closing`);
    figure.stand(0, Infinity);
    assert.equal(views.front(), other, `${name}: and the model is back`);
    // (the donut's shape for the scissors goes home by a clock of its own: the test before this one)
    if (name !== 'o') { views.drawing(); assert.equal(asked.n, 1, `${name}: its picture is asked for`); }
  }
  // (a surface that is not cut on its own shape is shown bare under the scissors, whatever is chosen: ∗∗ had no picture in the small pane for an evening)
  for (const chosen of ['cylinder', 'catenoid']) {
    const page = { view: { m: model('**') }, layout: { mainTab: 'pattern', decomposing: false }, print: { unpainted: false, kind: 'quotient', cut: 'own' }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null }, pane: {} };
    const parts = { stage: { keepLast() {} }, theme: { isDark: () => true }, guests: { unfNow: () => null, zipNow: () => null }, meters: { getSkipLog: () => null, markViewSwitch() {}, fidelity: { resetMetrics() {}, suppress() {} } }, layout: { both: () => true, shown3: () => true }, print: { syncTorus() {} }, url: { address() {} } };
    parts.body = createPageBody({ page, parts });
    const views = (parts.surfaceViews = createPageSurfaceViews({ page, parts, dom: { $: () => null } }));
    views.load(); if (views.front() !== chosen) views.set(chosen);
    assert.equal(views.front(), chosen);
    page.layout.decomposing = true; parts.body.take();
    assert.equal(views.front(), 'figure', `∗∗ with ${chosen}`);
    page.layout.decomposing = false; parts.body.take();
    assert.equal(views.front(), chosen);
  }
});
