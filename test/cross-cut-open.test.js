// A surface with a cross-cap that he has cut otherwise, or slid, with the scissors on: it opens from its closed shape (src/body-open.js) as it does where he found it, with as many petals and
// as many sides, and all of it.
// His ask of Wed 23 Dec 2026, 22:45, "make cuts consistent with the default shape", and that of 23:08, the unfoldings that are missing.
// The figure's sheet runs along three kinds of the pattern's lines: that where a cross-cap goes through itself, the crease between front and back, and the waist of a handle. Its points must lie on those lines to
// the last digit (src/skin-relax.js): beside them, by a ten-thousandth here and there, the scissors leave splinters, and the front falls into a hundred parts.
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
    ['ox', (m) => setTw(m, first(m), (m.st.cuts[first(m)].tw || 0) + 0.3)],
    ['o*x', cut('Ab')],
    ['225ix', () => {}],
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
      // (a cusp is cut off where its needle ends)
      assert.ok(Math.abs(now.area / areaOfState(m.st) - 1) < (s.includes('i') ? 1e-2 : 1e-6) && now.over < 1e-6, `${why}: area ${now.area} of ${areaOfState(m.st)}, turned over ${now.over}`);
    });
  }
});

test('with the scissors on, Unfold\'s sheet of paper has its print from the figure he found, and where that sheet is not Unfold\'s own it has none', () => {
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  const times = (M, p) => [0, 3, 6].map((r) => M[r] * p[0] + M[r + 1] * p[1] + M[r + 2] * p[2]);
  for (const [s, wears] of [['xxx', true], ['o23', true], ['33x', false]]) for (const scissors of [false, true]) for (const kind of ['quotient', 'jets']) {
    // (he has cut it, and slid it: and while Unfold is open the scissors are put away, but the figure that they cut stays)
    const m = model(s), page = { view: { m, chartKind: 'klein' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: scissors && kind === 'quotient', mainTab: 'surface' }, pane: {} }, why = `${s} in ${kind}, the scissors ${scissors ? 'on' : 'off'}`;
    if (scissors) { const figure = createBodyFigure(m); giveFigure(m, figure); setLen(m, Object.keys(m.st.cuts)[0], 3.1); figure.record(m); }
    const disc = { cellScale: 1, whole: true, cover: 1, scaleE: 200, setChart() {}, setZoom() {}, invalidateSize() {} }, stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile() {}, card: () => 'desktop_high' };
    const print = createTorusPrint({ stage, stage2: { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) }, disc, page, isDark: () => true });
    print.reset('paint', 1); print.paint();
    // (the Jets are read off several copies while the figure is shut, coat-place.js, and the paper lies in one place of the pattern: it is asked for, and there with the next picture)
    if (kind === 'jets' && wears) { assert.ok(!print.worn(), why); print.paint(); print.paint(); }
    const worn = print.worn();
    assert.equal(!!worn, wears, why);
    if (!worn) continue;
    const { view, home, mesh: { at } } = worn.shape, { places, tile, pos } = at(1);
    assert.equal(tile.length, pos.length / 3 * 2, `${why}: every point of it lies on the flat tile`);
    if (kind !== 'jets') continue;
    // (the Pattern is drawn from the place of the figure in front for this: a place of the paper is read where it stands in that picture)
    let from = null; print.through(() => { from = m.st.view; }, (draw) => draw());
    for (let i = 0; i < places.length; i += 3 * 97) { const p = [places[i], places[i + 1], places[i + 2]], a = times(view, p), b = times(from, times(home, p)); assert.ok(Math.hypot(a[0] / a[2] - b[0] / b[2], a[1] / a[2] - b[1] / b[2]) < 1e-9, `${why}: where the pattern's picture has it`); }
  }
});
