// Unfold from the shape that the scissors cut, where a mirror has corners (body-open.js, open-unfold.js).
//
// His ask of Wed 23 Dec 2026: "Ideally, use the same shape, and the cut functionality works with it."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doCut, endTokens, makeModel, setLen } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { createBodyFigure } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { makeOpen, makeSome, openOf } from '../src/open-unfold.js';

const of = (sig) => makeModel(parseSignature(sig));

test('Unfold from the shape that is cut is the sheet that the surface opens with', () => {
  const flat = (m) => { const it = makeOpen(m); while (!it.next().done); return openOf(m); };
  for (const sig of ['oo*642', '333*i', '*23*']) {
    const m = of(sig), home = flat(of(sig));
    giveFigure(m, createBodyFigure(m));
    const it = flat(m);
    assert.ok(it && it.flat.uv.length === home.flat.uv.length && it.petals?.length === home.petals?.length, sig);
    assert.ok(it.flat.uv.every((v, i) => Math.abs(v - home.flat.uv[i]) < 1e-5), sig);
  }
});

test('with his cut and with Lengths at the ends of their sliders the making of Unfold comes to its end: an opening, or the word that the sheet of paper opens', () => {
  // (oo∗642 cut round a handle, and the handle's and the crown's Lengths at 7. The numbers of its farthest tiles had run out, no copy was known again as one that was there, and the page was at work on it without end: found
  // Thu 24 Dec 2026)
  for (const [lens, opens] of [[{ 1: 7, 3: 7, 4: 0.6 }, null], [{ 3: 7, 4: 0.6 }, true]]) {
    const m = of('oo*642'), figure = createBodyFigure(m), before = { ...m }, tok = endTokens(m), says = `oo∗642 at ${JSON.stringify(lens)}`;
    giveFigure(m, figure); doCut(m, tok.end('A'), tok.end('a'));
    assert.ok(figure.after(before, m), says);
    for (const [c, len] of Object.entries(lens)) setLen(m, c, len);
    giveFigure(m, figure);
    const from = process.cpuUsage().user;
    while (makeSome(m, 40)) assert.ok(process.cpuUsage().user - from < 3e7, `${says}: thirty seconds, and no end`);
    // (with all three at their ends it may be the one or the other: how the numbers fall far out decides. Where it opens, open-unfold.js, sideBySide, has asked whether its copies lie beside one another)
    assert.ok(opens === null ? openOf(m) !== undefined : !!openOf(m) === opens, says);
  }
});
