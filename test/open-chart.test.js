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
import { createLastPicture } from '../src/last-picture.js';

/** How long the last picture stands there, ms: over the Pattern's marks, and over a Pattern in another chart, which first comes up round it (src/torus-print.js; page.css has the same times). */
const GOES = 420, COMES = 150;

/** A surface opened as the page opens it, up to its end or a hair before it. told: what the stage was told to show, in turn. */
function opened(name, chart, { marks = false, layPattern = null, layOver = null, flows = () => false } = {}) {
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  const m = makeModel(parseSignature(name)), page = { view: { m, chartKind: chart, patZoom: 1 }, print: { kind: 'quotient', cut: 'own', torusMode: 'paint' }, layout: { decomposing: false, mainTab: 'surface' }, pane: {} };
  const box = { left: 0, top: 0, width: 800, height: 800 }, stage2 = { getBoundingClientRect: () => box, querySelectorAll: () => [], querySelector: () => null }, told = [], kept = [];
  const disc = { cellScale: 1, whole: true, cover: 1, scaleE: 200, setChart() {}, setZoom() {}, invalidateSize() {} };
  const stage = { setTorusUnfold: (what) => { told.push(what); }, keepLast: (moving, goes, under) => { if (under) kept.push({ goes, under, told: told.length }); }, setSkin() {}, setTorusTile() {}, card: () => 'desktop_high', side: () => 800 };
  const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, ownChart: () => chart, marked: () => marks, flows, layPattern, layOver });
  whole(makeOpen(m, poleOf(chart)));
  print.reset('paint', 1);
  print.unfold({ t: 1, tile: 0 });
  print.unfold({ t: 0, tile: 1 - 1e-6 });
  return { m, page, print, told, kept, end() { print.unfold({ t: 0, tile: 1 }); page.print.torusMode = 'tiled'; print.reset('tiled', 1); }, back() { print.unfold({ t: 0, tile: 0.95 }); page.print.torusMode = 'paint'; print.reset('paint', 1); print.unfold({ t: 0, tile: 0.95 }); } };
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

test('over a flow that goes on no last picture stands: the edges are there at once, and the marks alone come up over it, and go from over the stage', () => {
  // (the last picture stands still, and the flow does not. Until Wed 30 Dec 2026 all streams of 632 stood for a tenth of a second at the end and were seen twice for a third of one, there and back)
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    for (const [name, chart] of [['632', 'plane'], ['3333', 'disc'], ['*642', 'klein'], ['532', 'globe'], ['*ii', 'plane'], ['o', 'plane']]) for (const marks of [true, false]) {
      let runs = true;
      const o = opened(name, chart, { marks, flows: () => runs, layPattern: (g) => { g.is = 'all of it'; }, layOver: (g) => { g.is = 'the marks'; } }), words = `${name} in ${chart}, ${marks ? 'with' : 'without'} its marks`, kept = o.kept.length;
      o.end();
      assert.ok(o.print.lined && !o.print.goes && o.told.at(-1).lines && !o.told.at(-1).goes && o.kept.length === kept, `${words}: the edges alone from the first moment`);
      assert.equal(o.print.rises, true, `${words}: what lies over the flow comes up`);
      // (stopped while it stands there, or a mark lit: nothing comes up anew)
      runs = false; o.page.view.patZoom = 1.5; o.print.follow(); assert.equal(o.print.rises, true, words); runs = true;
      const g = {}; o.back(); assert.equal(o.print.rises, false, words);
      const [it, ...more] = o.kept.slice(kept);
      if (!marks) { assert.equal(it, undefined, `${words}: nothing to go`); continue; }
      it.under.lay(g); assert.ok(!more.length && it.goes === GOES && it.under.over && it.under.alone && it.under.until > 0 && g.is === 'the marks', `${words}: they alone go, over the pictures of the way back`);
    }
    // (one that is stopped stands as still as any other print)
    const o = opened('632', 'plane', { marks: true, layPattern: () => {} }); o.end(); assert.ok(o.told.at(-1).goes && !o.print.rises);
    // (and in another chart the one picture gives way to the other, as ever)
    const p = opened('3333', 'uhp', { marks: true, flows: () => true, layPattern: (g) => { g.is = 'all of it'; } }), g = {}; p.end(); assert.ok(p.print.goes && !p.print.rises); mock.timers.tick(2 * GOES); p.back(); const { under } = p.kept.at(-1); under.lay(g); assert.ok(under.alone && !under.over && g.is === 'all of it');
  } finally { mock.timers.reset(); }
});

test('the page has the same times, and the Pattern in another chart comes up round the last picture before that has gone', () => {
  const css = readFileSync(new URL('../src/page.css', import.meta.url), 'utf8'), rule = (of) => css.slice(css.indexOf(of)).match(/\{([^}]*)\}/)[1];
  const [, goes, waits] = rule('.work[data-torus="tiled"][data-goes] #stage3 > #c3').match(/transition: opacity ([\d.]+)s ease-in-out ([\d.]+)s/).map(Number), [, comes] = rule('.work[data-torus="tiled"][data-goes] #stage2').match(/animation: comes-up ([\d.]+)s/).map(Number);
  assert.ok(1000 * (goes + waits) <= GOES + COMES && 1000 * (goes + waits) > GOES + COMES - 40, `${goes} s after ${waits}`);
  assert.equal(1000 * waits, COMES);
  const [, rises] = rule('.work[data-torus="tiled"][data-rises] #stage2 > :is(#c2, .chain-gl)').match(/animation: comes-up ([\d.]+)s/).map(Number); assert.equal(1000 * rises, GOES, 'and the marks come up over a flow as fast as they go');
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

/** The same on a page that can lay its Pattern on another canvas. kept: what the stage was asked to keep with what lies under it, [{ goes, under, told: how many times it had been told of the way by then }…]. */
const keeping = (name, chart, look) => opened(name, chart, { ...look, layPattern: (g) => { g.pattern = true; } });
test('on the way back from the end the picture that stood there, the Pattern with its marks in it, goes over the stage\'s first ones: once, and before the stage is told of any', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    for (const [name, chart] of [['*642', 'disc'], ['3333', 'klein'], ['333', 'plane'], ['2*i', 'plane'], ['532', 'globe']]) {
      const o = keeping(name, chart, { marks: true });
      o.end(); mock.timers.tick(2 * GOES);
      const n = o.kept.length, said = o.told.length;
      o.back();
      const [it, ...more] = o.kept.slice(n), g = {};
      assert.ok(it && !more.length && it.told === said && it.goes === GOES && !it.under.alone, `${name}: ${o.kept.length - n} kept, when the stage had been told ${it?.told - said} times of the way`);
      it.under.lay(g); assert.ok(g.pattern, `${name}: the Pattern lies in it`);
      assert.ok(!o.told.at(-1).lines && o.told.at(-1).tile < 1, `${name}: and the surface is there under it`);
    }
    // (where the Pattern stands in another chart there are no edges over it, and all of the picture goes over)
    for (const [name, chart] of [['3333', 'uhp'], ['632', 'riemann'], ['532', 'mercator']]) { const o = keeping(name, chart, {}); o.end(); mock.timers.tick(2 * GOES); const n = o.kept.length; o.back(); assert.ok(o.kept.length === n + 1 && o.kept.at(-1).under.alone, `${name} in ${chart}`); }
    // (and with no marks there is nothing on the Pattern that the copies have not)
    const o = keeping('333', 'plane', {}); o.end(); mock.timers.tick(2 * GOES); const n = o.kept.length; o.back(); assert.equal(o.kept.length, n);
  } finally { mock.timers.reset(); }
});

test('beside a strip, where the stage is clear, its last picture goes with the page\'s ground under it: what the Pattern has there comes up with the marks', () => {
  const style = globalThis.getComputedStyle, had = globalThis.document; globalThis.getComputedStyle = () => ({ getPropertyValue: () => ' #131317' });
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    for (const name of ['2*i', 'ii', 'i*', 'ix', '22i', '*ii', '*22i']) {
      const o = keeping(name, 'plane', { marks: true }), filled = []; if (!o.told.at(-1)?.shape?.edges) continue;
      globalThis.document = { ...globalThis.document, documentElement: {} };
      o.end();
      const it = o.kept.at(-1), now = o.told.at(-1); assert.ok(it?.goes === GOES && now.lines && !now.goes, `${name}: the edges alone, and the last picture over them`);
      const g = { canvas: { width: 9, height: 7 }, fillRect: (...a) => filled.push([g.fillStyle, ...a]) }; it.under.lay(g); assert.deepEqual(filled, [['#131317', 0, 0, 9, 7]], name);
    }
  } finally { mock.timers.reset(); globalThis.getComputedStyle = style; globalThis.document = had; }
});

test('a picture that lies under the stage is laid where that is clear, the right way up, and the card is left as it was', () => {
  const calls = [], K = { UNPACK_FLIP_Y_WEBGL: 'flip', UNPACK_PREMULTIPLY_ALPHA_WEBGL: 'premultiply', ONE: 'one', ONE_MINUS_DST_ALPHA: 'what is clear', BLEND: 'blend', DEPTH_TEST: 'depth', TEXTURE_2D: 'tex' };
  const gl = new Proxy({}, { get: (o, k) => (k in K ? K[k] : /^[a-z]/.test(k) ? (...a) => { calls.push([k, ...a]); return {}; } : k) });
  const last = createLastPicture(gl, { p: 'program', u: {} }), picture = { width: 40, height: 30 }; calls.length = 0;
  last.under(picture);
  const at = (name, ...a) => calls.findIndex((c) => c[0] === name && a.every((v, i) => c[i + 1] === v)), order = [at('pixelStorei', 'flip', true), at('texImage2D'), at('blendFunc', 'what is clear', 'one'), at('drawArrays')];
  assert.ok(order.every((v, i) => v >= 0 && (!i || v > order[i - 1])), order.join()); assert.equal(calls[at('texImage2D')].at(-1), picture);
  for (const name of ['flip', 'premultiply']) assert.equal(calls.findLast((c) => c[0] === 'pixelStorei' && c[1] === name)[2], false, name);
  assert.equal(calls.findLast((c) => c[1] === 'blend')[0], 'disable'); assert.equal(calls.findLast((c) => c[1] === 'depth')[0], 'enable');
});

test('of a last picture that is the marks alone there is so much as is told, and nothing is taken from what stands under it: in the place that each has moved to as well', () => {
  const draws = [], K = { CONSTANT_ALPHA: 'so much', ONE_MINUS_CONSTANT_ALPHA: 'the rest', ONE: 'one', ONE_MINUS_SRC_ALPHA: 'where it is clear' }; let now = {};
  const gl = new Proxy({}, { get: (o, k) => (k in K ? K[k] : k === 'uniform1f' ? (u, v) => { now[u] = v; } : k === 'uniform1i' ? (u, v) => { now[u] = v; } : k === 'blendFunc' ? (a, b) => { now.blend = `${a}, ${b}`; } : k === 'blendColor' ? (r, g, b, a) => { now.a = a; } : k === 'drawArrays' ? () => { draws.push(now); now = {}; } : /^[a-z]/.test(k) ? () => ({}) : k) });
  const last = createLastPicture(gl, { p: 'program', u: { uMuch: 'much', uMoved: 'moved' } }), way = { back: new Float32Array(9), now: [1, 1, 0, 0], then: [1, 1, 0, 0], kappa: 0, pole: 0 };
  now = {};
  last.draw(-1, -1, 1, 1, 0.3, null, true); last.draw(-1, -1, 1, 1, 0.3, way, true); last.draw(-1, -1, 1, 1, 0.3, way);
  assert.deepEqual(draws.map((d) => [d.much, d.blend, d.moved]), [[0.3, 'one, where it is clear', 0], [0.3, 'one, where it is clear', 1], [1, 'so much, the rest', 1]]);
  assert.equal(draws[2].a, 0.3);
});
