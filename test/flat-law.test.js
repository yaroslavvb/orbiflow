// The Quotient and the Pants of a flat surface said by whole lines (src/flat-law.js), held to the pieces that the canvas
// painters lay (src/kaleido.js, src/pants-flat.js): his note of Tue 22 Dec 2026, 12:10, on ∗632 and Riemann's sphere, "there's a
// big hole in there … I need to solve it for the regular quotient visualization".

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { flatLawOf, LAW_MOST } from '../src/flat-law.js';
import { hasPantsFlat, pantsCutNamesFlat } from '../src/pants-flat.js';
import { packLaw } from '../src/domain-cell.js';
import { poseAt } from '../src/ball-near.js';
import { canRenderDomainGL, wholePlane, lawOf, printCell } from '../src/domain-bake.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { lawAt, piecesOf } from './support/flat-law-reference.js';

const SLIDERS = new Set(['2222', 'o', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22']);
const TWISTS = new Set(['2222', 'o', '**', 'xx']);
/** A surface as it opens, and with its sliders moved. */
function shapesOf(sig) {
  const m = makeModel(sig), at = (len, tw) => ({ ...m, st: { ...m.st, len, ...(TWISTS.has(sig) ? { tw } : null) } });
  return SLIDERS.has(sig) ? [m, at(1.1, 0.31), at(3.3, -0.4)] : [m];
}
const randoms = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ALL = ['2222', ...EUCLID_WALLPAPERS];

/** The law and the pieces asked the same of `n` places that lie on no border: how many were asked, where they said different things, and where no piece lay. */
function compare(m, print, cut, n, seed) {
  const law = flatLawOf(m, print, cut), piece = piecesOf(m, print, cut, 9), rnd = randoms(seed), out = { asked: 0, wrong: 0, bare: 0 };
  for (let i = 0; i < n; i++) {
    const x = 5 * (rnd() - 0.5), y = 5 * (rnd() - 0.5), said = lawAt(law, x, y);
    if (said.off < 0.012) continue;                          // (a filled piece reaches a hair over its border)
    const got = piece(x, y);
    out.asked++;
    if (got === null) out.bare++; else if (got !== said.color) out.wrong++;
  }
  return { law, ...out };
}

test('the Quotient of every wallpaper, and the Pants of the three that a cut parts in two: a point has the colour of the piece it lies in, at every shape', () => {
  for (const sig of ALL) for (const [k, m] of shapesOf(sig).entries()) {
    const asks = [['quotient', null], ...(hasPantsFlat(m) ? pantsCutNamesFlat(m).map((cut) => ['pants', cut]) : [])];
    for (const [print, cut] of asks) {
      const r = compare(m, print, cut, 160, 7 + k), said = `${sig} len ${m.st.len} tw ${m.st.tw || 0}, ${print} ${cut || ''}`;
      assert.ok(r.law && r.law.fams.length <= LAW_MOST, `${said}: a law of at most ${LAW_MOST} families`);
      assert.ok(r.asked > 90, `${said}: ${r.asked} places asked`);
      assert.deepEqual([r.wrong, r.bare], [0, 0], `${said}: of ${r.asked} places`);
    }
  }
});

test('a pillow whose folds have been chosen anew has its law too', () => {
  const m = makeModel('2222');
  for (const [pair, other] of [[[1, 2], [0, 3]], [[3, 0], [2, 1]], [[2, 0], [1, 3]]]) {
    const at = { ...m, st: { ...m.st, pair, other, len: 1.6, tw: 0.22 } };
    for (const [print, cut] of [['quotient', null], ['pants', 'own'], ['pants', 'linked'], ['pants', 'cross']]) {
      const r = compare(at, print, cut, 160, 11);
      assert.deepEqual([r.wrong, r.bare], [0, 0], `pair ${pair}, ${print} ${cut || ''}`);
    }
  }
});

test('light and deep have the same share of the plane, and the two pairs of pants theirs', () => {
  for (const sig of ALL) {
    const law = flatLawOf(makeModel(sig), 'quotient'), rnd = randoms(5), n = [0, 0, 0, 0];
    for (let i = 0; i < 6000; i++) { const s = lawAt(law, 200 * (rnd() - 0.5), 200 * (rnd() - 0.5)); n[2 * s.hue + s.tone]++; }
    assert.ok(Math.abs((n[0] + n[2]) / 6000 - 0.5) < 0.03, `${sig}: light in ${(n[0] + n[2]) / 60} % of the plane`);
    assert.ok(law.tones.length === 1 ? n[2] + n[3] === 0 : Math.abs((n[2] + n[3]) / 6000 - 0.5) < 0.03, `${sig}: the second pair of pants in ${(n[2] + n[3]) / 60} %`);
  }
});

test('no other print, and no surface without a lattice, has a law', () => {
  assert.equal(flatLawOf(makeModel('632'), 'chain'), null);
  assert.equal(flatLawOf(makeModel('632'), 'pants'), null, 'one pair of pants: nothing for a cut to part');
  for (const sig of ['22i', '5.', '237', '532']) assert.equal(flatLawOf(makeModel(sig), 'quotient'), null, sig);
  const m = makeModel('*632');
  assert.equal(flatLawOf(m, 'quotient'), flatLawOf(m, 'quotient'), 'and it is made once for a shape');
});

test('the shader is told the same: its families, their widths and inks; and a picture slid far away has its numbers near nothing', () => {
  const m = makeModel('*632'), law = flatLawOf(m, 'quotient'), told = packLaw(law, { zoom: 3, edge: '#111817' });
  assert.equal(told.n, 6);
  for (const [i, f] of law.fams.entries()) {
    assert.deepEqual([...told.fam.slice(4 * i, 4 * i + 4)], [Math.fround(f.k[0]), Math.fround(f.k[1]), Math.fround(f.c), 1]);
    assert.ok(Math.abs(told.line[4 * i] - 2 * 0.008 * Math.hypot(...f.k)) < 1e-6 && Math.abs(told.line[4 * i + 1] - 3 * 1.6) < 1e-6, 'a line has its share of the way to the next, and at most 1.6 px, three times as much at zoom 3');
  }
  const far = { ...m, st: { ...m.st, view: [1, 0, -2360.1934513, 0, 1, 287.45212, 0, 0, 1] } }, d = buildFluidDomain(far), { Vi } = picToDomMatrix(far, d), home = poseAt(Vi, [0, 0], d);
  assert.ok(Math.hypot(home[2], home[5]) < Math.hypot(...d.e1) + Math.hypot(...d.e2) && Math.hypot(Vi[2], Vi[5]) > 2000);
  const rnd = randoms(3);
  for (let i = 0; i < 200; i++) {
    const p = [6 * (rnd() - 0.5), 6 * (rnd() - 0.5)], at = (V) => lawAt(law, V[0] * p[0] + V[1] * p[1] + V[2], V[3] * p[0] + V[4] * p[1] + V[5]);
    if (at(home).off > 1e-3) assert.equal(at(home).color, at(Vi).color);
  }
});

test('where the whole plane is in the picture the painter of one piece takes the prints of fills, the marks alone, and stones that have colours by turns; in the plane chart it takes none of them', () => {
  const chainGL = { isReady: () => true, renderToFbo: () => true }, m = makeModel('*632'), o = makeModel('o'), stones = [{ color: '#268bd2', strands: [], cosetColors: ['#268bd2', '#d33682', '#859900', '#b58900'] }];
  const takes = (model, chart, more) => canRenderDomainGL({ kind: 'E', model, chart, ...more }, { chainGL, checkFlags: false });
  for (const chart of ['riemann', 'proj', 'plane']) {
    const whole = chart !== 'plane';
    assert.equal(wholePlane({ kind: 'E', chart }), whole, chart);
    assert.equal(!!lawOf({ kind: 'E', model: m, chart, print: 'quotient' }), whole, `${chart}: a law`);
    assert.equal(takes(m, chart, { print: 'quotient', collar: [{ color: '#268bd2', strands: [], cosetColors: ['#268bd2', '#1e4a66'] }] }), whole, `${chart}: the Quotient`);
    assert.equal(takes(m, chart, { fluid: true, marksAlone: true }), whole, `${chart}: the marks alone, over a fluid's canvas`);
    assert.equal(takes(m, chart, { fluid: true }), false, `${chart}: a fluid's picture is not this painter's`);
    assert.equal(takes(o, chart, { print: 'pebbles', collar: stones }), whole, `${chart}: a torus' four colours`);
  }
  assert.equal(wholePlane({ kind: 'S', chart: 'globe' }), false);
  // (four colours stand two by two: the cell that they repeat by is twice as long both ways, and is made once)
  const d = buildFluidDomain(o), twice = printCell({ collar: stones }, d);
  assert.deepEqual([twice.e1, twice.e2, twice.inv], [d.e1.map((v) => 2 * v), d.e2.map((v) => 2 * v), d.inv.map((v) => v / 2)]);
  assert.notEqual(twice.key, d.key);
  assert.equal(printCell({ collar: stones }, d), twice);
  assert.equal(printCell({ collar: [{ color: '#268bd2', strands: [] }] }, d), d, 'one colour to a feature: the lattice\'s own cell');
});
