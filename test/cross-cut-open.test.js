// A surface with a cross-cap that he has cut otherwise, or slid, with the scissors on: it opens from its closed shape (src/body-open.js) as it does where he found it, with as many petals and
// as many sides, and all of it.
// His ask of Wed 23 Dec 2026, 22:45, "make cuts consistent with the default shape", and that of 23:08, the unfoldings that are missing.
// The figure's sheet runs along two kinds of the pattern's lines, that where a cross-cap goes through itself and the crease between front and back. Its points must lie on those lines to the last
// digit (src/skin-relax.js): beside them, by a ten-thousandth here and there, the scissors leave splinters, and the front falls into a hundred parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, setLen, setTw } from './_skin-helpers.js';
import { createBodyFigure, printedNow } from '../src/body-figure.js';
import { triArea } from '../src/hyp.js';
import { whole } from '../src/in-steps.js';
import { doCut, endTokens } from '../src/model.js';
import { openParts, paperOf } from '../src/open-shape.js';
import { makeOpen, openOf, openShape } from '../src/open-unfold.js';
import { giveFigure } from '../src/printed-shapes.js';
import { wornShape } from '../src/skin-sheet.js';
import { createTorusPrint } from '../src/torus-print.js';
import { areaOfState } from '../src/tree.js';

const model = (sig) => makeModel(parseSignature(sig));
/** What the open tile of a closed figure is: its petals, the stretches of its border, its area and how much of it is turned over. */
function tileOf(shape) {
  const parts = whole(openParts(paperOf(shape))), at = (i) => [parts.places[3 * i], parts.places[3 * i + 1], parts.places[3 * i + 2]];
  let up = 0, down = 0;
  for (let t = 0; t < parts.tri.length; t += 3) { const a = triArea(at(parts.tri[t]), at(parts.tri[t + 1]), at(parts.tri[t + 2])); if (a > 0) up += a; else down -= a; }
  return { petals: parts.petals, border: parts.border.length, area: Math.max(up, down), over: Math.min(up, down) };
}

test('cut otherwise or slid, a surface with a cross-cap opens from its closed shape into the petals that it has where he found it', () => {
  const first = (m) => Object.keys(m.st.cuts).find((c) => m.st.cuts[c].vis), cut = (ends) => (m) => { const tok = endTokens(m); doCut(m, tok.end(ends[0]), tok.end(ends[1])); };
  for (const [s, ...changes] of [
    ['33x', () => {}],
    ['225x', cut('02'), (m) => setLen(m, first(m), 1.5 * m.st.cuts[first(m)].len), (m) => setTw(m, first(m), (m.st.cuts[first(m)].tw || 0) + 0.3)],
    ['22xx', cut('a1')],
    ['2223x', () => {}],
  ]) {
    const found = tileOf(wornShape(model(s)));
    assert.ok(found.petals > 2, `${s} opens in petals`);
    changes.forEach((change, k) => {
      const m = model(s), figure = createBodyFigure(m), before = { ...m }, why = `${s}, the change ${k}`;
      change(m);
      assert.ok(figure.fits(m) || figure.after(before, m), `${why}: the closed shape goes with it`);
      giveFigure(m, figure);
      figure.record(m);
      whole(makeOpen(m));
      assert.ok(openOf(m), `${why}: it opens`);
      // (the stage opens it from the figure that the page shows, whose places tell where in the pattern: open-unfold.js)
      const shape = openShape(m, printedNow(m));
      assert.ok(shape && shape.view.every(Number.isFinite), `${why}: and the figure in front goes with the opening`);
      const now = tileOf(whole(figure.whole(m)));
      assert.deepEqual([now.petals, now.border], [found.petals, found.border], `${why}: petals, and the sides of the tile`);
      assert.ok(Math.abs(now.area / areaOfState(m.st) - 1) < 1e-6 && now.over < 1e-6, `${why}: area ${now.area}, turned over ${now.over}`);
    });
  }
});

test('with the scissors on, Unfold\'s sheet of paper has its print from the figure he found, and where that sheet is not Unfold\'s own it has none', () => {
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  for (const [s, wears] of [['xxx', true], ['o23', true], ['33x', false]]) for (const scissors of [false, true]) {
    const m = model(s), page = { view: { m, chartKind: 'klein' }, print: { kind: 'quotient', cut: 'own', torusMode: 'paint' }, layout: { decomposing: scissors, mainTab: 'surface' }, pane: {} };
    if (scissors) { const figure = createBodyFigure(m); giveFigure(m, figure); figure.record(m); }
    const disc = { cellScale: 1, whole: true, cover: 1, scaleE: 200, setChart() {}, setZoom() {}, invalidateSize() {} }, stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile() {}, card: () => 'desktop_high' };
    const print = createTorusPrint({ stage, stage2: { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) }, disc, page, isDark: () => true });
    print.reset('paint', 1);
    const worn = print.worn(), mesh = worn?.shape.mesh.at(1);
    assert.equal(!!worn, wears, `${s}, the scissors ${scissors ? 'on' : 'off'}`);
    if (worn) assert.deepEqual([mesh.tile.length, mesh.uv.length], [mesh.pos.length / 3 * 2, mesh.pos.length / 3 * 2], `${s}: every point of it lies on the flat tile`);
  }
});
