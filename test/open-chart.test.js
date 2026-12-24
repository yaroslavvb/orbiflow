// Unfold at its end (src/torus-print.js, edgesOver): the Pattern itself stands there on its own canvas, and the stage lies clear over it with the edges of the tile and of its copies. The stage opens
// onto the two discs, the plane and the globe; where he has the Pattern in another chart, or with the marks of the group on it, the stage's last picture stands over it a moment longer and goes.
import test, { mock } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, refreshView } from '../src/model.js';
import { createTorusPrint } from '../src/torus-print.js';
import { makeOpen } from '../src/open-unfold.js';
import { poleOf } from '../src/disc-pole.js';
import { whole } from '../src/in-steps.js';
import { mul, tx } from '../src/hyp.js';

/** How long the last picture stands there, ms: over the Pattern's marks, and over a Pattern in another chart, which first comes up round it (src/torus-print.js; page.css has the same times). */
const GOES = 420, COMES = 150;

/** A surface opened as the page opens it, up to its end or a hair before it. told: what the stage was told to show, in turn. */
function opened(name, chart, { marks = false } = {}) {
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  const m = makeModel(parseSignature(name)), page = { view: { m, chartKind: chart, patZoom: 1 }, print: { kind: 'quotient', cut: 'own', torusMode: 'paint' }, layout: { decomposing: false, mainTab: 'surface' }, pane: {} };
  const box = { left: 0, top: 0, width: 800, height: 800 }, stage2 = { getBoundingClientRect: () => box, querySelectorAll: () => [], querySelector: () => null }, told = [];
  const disc = { cellScale: 1, whole: true, cover: 1, scaleE: 200, setChart() {}, setZoom() {}, invalidateSize() {} };
  const stage = { setTorusUnfold: (what) => { told.push(what); }, setSkin() {}, setTorusTile() {}, card: () => 'desktop_high', side: () => 800 };
  const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, ownChart: () => chart, marked: () => marks });
  whole(makeOpen(m, poleOf(chart)));
  print.reset('paint', 1);
  print.unfold({ t: 1, tile: 0 });
  print.unfold({ t: 0, tile: 1 - 1e-6 });
  return { m, page, print, told, end() { print.unfold({ t: 0, tile: 1 }); page.print.torusMode = 'tiled'; print.reset('tiled', 1); }, back() { print.unfold({ t: 0, tile: 0.95 }); page.print.torusMode = 'paint'; print.reset('paint', 1); print.unfold({ t: 0, tile: 0.95 }); } };
}

test('in the discs, in the plane and on the globe the edges stand over the Pattern from the first moment, and go with it', () => {
  for (const [name, chart] of [['oo', 'disc'], ['3333', 'klein'], ['632', 'plane'], ['532', 'globe'], ['*642', 'disc']]) {
    const o = opened(name, chart), before = o.told.at(-1);
    assert.ok(before.shape?.opens && !before.lines && !o.print.lined, `${name}: a hair before the end the surface itself is there`);
    o.end();
    const now = o.told.at(-1);
    assert.ok(o.print.lined && !o.print.goes && now.lines && !now.goes && now.tile === 1 && now.shape.edges, `${name} in ${chart}: the edges alone`);
    // nothing is laid anew where nothing has changed; and where the pattern slides or is brought nearer, they go with it
    const n = o.told.length;
    o.print.follow(); o.print.follow();
    assert.equal(o.told.length, n, name);
    o.page.view.patZoom = 1.5; o.print.follow();
    assert.ok(o.told.length > n && o.told.at(-1).zoom === 1.5 && o.told.at(-1).lines, `${name}: brought nearer`);
    if (o.m.kind === 'H') {
      const was = o.told.at(-1).shape;
      o.m.st.view = mul(tx(0.3), o.m.st.view); refreshView(o.m); o.print.follow();
      assert.ok(o.told.at(-1).lines && o.told.at(-1).shape !== was, `${name}: slid`);
    }
  }
});

test('in another chart there are no edges to show: the last picture stands over the Pattern a moment longer, and then the stage is empty', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    for (const [name, chart] of [['oo', 'band'], ['3333', 'uhp'], ['532', 'mercator'], ['632', 'riemann']]) {
      const o = opened(name, chart), n = o.told.length;
      o.end();
      assert.ok(o.print.goes && !o.print.lined, `${name} in ${chart}: it goes`);
      assert.ok(o.told.slice(n).every((what) => what?.shape && !what.lines), `${name}: the last picture stands`);
      mock.timers.tick(GOES + COMES - 1);
      assert.ok(o.print.goes, name);
      mock.timers.tick(1);
      assert.ok(!o.print.goes && !o.print.lined && o.told.at(-1) === null, `${name}: nothing left on the stage`);
      // (another print there has no last picture to come from under: it is not to come up from the bare ground each time)
      o.page.print.kind = 'pebbles'; o.print.reset('tiled', 1);
      assert.ok(!o.print.goes && o.told.at(-1) === null, `${name}: another print`);
      // and a hand that goes back while it goes finds the surface there, and nothing empties the stage under it
      const p = opened(name, chart);
      p.end(); mock.timers.tick(GOES / 2); p.back(); mock.timers.tick(2 * GOES);
      assert.ok(!p.print.goes && p.told.at(-1)?.shape && !p.told.at(-1).lines, `${name}: back on the way`);
    }
  } finally { mock.timers.reset(); }
});

test('where the Pattern has marks on it, which no figure wears, the last picture goes from under the edges', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    for (const name of ['*642', '3333']) {
      const o = opened(name, 'disc', { marks: true }), last = o.told.at(-1).shape;
      o.end();
      assert.ok(o.print.lined && o.told.at(-1).goes && o.told.at(-1).lines && o.told.at(-1).shape === last, `${name}: the same picture, with its edges over it`);
      mock.timers.tick(GOES);
      assert.ok(o.print.lined && !o.told.at(-1).goes && o.told.at(-1).lines && o.told.at(-1).shape.edges, `${name}: the edges alone`);
    }
  } finally { mock.timers.reset(); }
});

test('the page has the same times, and the Pattern in another chart comes up round the last picture before that has gone', () => {
  const css = readFileSync(new URL('../src/page.css', import.meta.url), 'utf8'), rule = (of) => css.slice(css.indexOf(of)).match(/\{([^}]*)\}/)[1];
  const [, goes, waits] = rule('.work[data-torus="tiled"][data-goes] #stage3 > #c3').match(/transition: opacity ([\d.]+)s ease-in-out ([\d.]+)s/).map(Number), [, comes] = rule('.work[data-torus="tiled"][data-goes] #stage2').match(/animation: comes-up ([\d.]+)s/).map(Number);
  assert.ok(1000 * (goes + waits) <= GOES + COMES && 1000 * (goes + waits) > GOES + COMES - 40, `${goes} s after ${waits}`);
  assert.equal(1000 * waits, COMES);
  // (where both are on their way the pane is never seen through to the bare ground: the one is all there before the other is half gone)
  assert.ok(comes <= waits + goes / 2, `${comes} s`);
});

test('from the end to the closed shape and back again within one picture, the edges stand over the Pattern as before', () => {
  // (the page goes from the one pane to the other with the next picture, and by then nothing had changed for it. The stage had been told of the closed shape, and kept it: a walk by lot, Thu 24 Dec 2026)
  for (const [name, chart] of [['2223', 'disc'], ['532', 'globe'], ['2222', 'plane']]) {
    const o = opened(name, chart);
    o.end();
    const there = o.told.at(-1);
    o.print.unfold({ t: 1, tile: 0 });
    assert.equal(o.told.at(-1).tile, 0, `${name}: the way back is told at once`);
    o.print.unfold({ t: 0, tile: 1 });
    const now = o.told.at(-1);
    assert.deepEqual([now?.tile, now?.lines, o.print.lined, !!now?.shape], [there.tile, there.lines, true, true], name);
  }
});
