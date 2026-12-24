// The page and the figure that the scissors cut (src/page-body.js): when a surface has one, how long it keeps it, and what comes of it where none can be made.
//
// His ask of Wed 23 Dec 2026: "Ideally, use the same shape, and the cut functionality works with it."
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageBody } from '../src/page-body.js';
import { figureOf, giveFigure } from '../src/printed-shapes.js';
import { doCut, doJoin, makeModel, setLen } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { whole } from '../src/in-steps.js';

const model = (name) => makeModel(parseSignature(name));
/** The page as far as it is asked here. */
function pageOf(m, layout = {}) {
  const page = { view: { m }, layout: { mainTab: 'surface', decomposing: true, ...layout }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null } };
  let both = false;
  const body = createPageBody({ page, parts: { layout: { both: () => both }, surfaceViews: { drawn() {} } } });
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

test('beside the Pattern the figure is made only where there is room for the two of them', () => {
  const m = model('o33'), it = pageOf(m, { mainTab: 'pattern' });
  it.body.take(); assert.equal(it.body.has(), false);
  it.wide(true); it.body.take(); assert.equal(it.body.has(), true);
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
