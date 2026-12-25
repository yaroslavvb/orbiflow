// What he has chosen is lit on the shape that is cut, and not its name alone (src/body-lit.js, src/page-body.js). The live page had a yellow ring about the foot of a chosen cone point and yellow rims of a
// chosen mirror, funnel and cross-cap on its bare figure; the shape that is cut lit the two sides of a cut and nothing else, till Thu 24 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageBody } from '../src/page-body.js';
import { figureOf } from '../src/printed-shapes.js';
import { doCut, makeModel } from '../src/model.js';
import { parseSignature } from '../src/signature.js';

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), long = (l) => l.reduce((s, p, i) => (i ? s + far(p, l[i - 1]) : 0), 0);
const END = { f: (key) => ({ f: Number(key.slice(1)) }), c: (key) => ({ c: Number(key.replace(/\D/g, '')), ...(/[+-]$/.test(key) ? { s: +key.endsWith('+') } : {}) }) };
/** The page with its scissors on and these ends chosen, as far as it is asked here. */
function shown(sig, cut = null, print = undefined) {
  const m = makeModel(parseSignature(sig)), page = { view: { m }, layout: { mainTab: 'surface', decomposing: true }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null }, print };
  const body = createPageBody({ page, parts: { layout: { both: () => false }, surfaceViews: { drawn() {} } } });
  body.take();
  const figure = figureOf(m), p = { model: figure.id, radius: figure.size };
  figure.stand(1, 0); figure.stand(1, 1e6);
  if (cut) { const was = { kind: m.kind, st: m.st, geo: m.geo }; body.pose(p); doCut(m, ...cut.map((k) => END[k[0]](k))); body.changed(was); body.take(); figure.stand(1, 0); figure.stand(1, 1e7); }
  const names = Object.fromEntries(figure.marks([0, 0, 1]).filter((q) => !q.number && !q.order).map((q) => [q.key, q]));
  return { page, figure, names, pose: () => body.pose(p).named, choose(...keys) { page.choice.sel = keys.map((k) => END[k[0]](k)); return body.pose(p).named; } };
}

test('a chosen cone point or cusp has a ring about it, clear of the others, on every sort of surface', () => {
  for (const sig of ['o33', '3333', '234567', '22222222', '333*', '333x', '33ii', 'o33i', '2222', '22f*', '3*22', '333*4']) {
    const { figure, names, choose } = shown(sig), tips = Object.keys(names).filter((k) => k[0] === 'f');
    assert.ok(tips.length, sig);
    for (const k of tips) {
      choose(k);
      const rings = figure.dashes(), name = `${sig} ${k}`;
      assert.equal(rings.length, 1, `${name}: ${rings.length} lines`);
      const [ring] = rings, off = ring.map((p) => far(p, names[k].x) / figure.size);
      assert.ok(ring.length > 20 && far(ring[0], ring.at(-1)) < 1e-9, `${name} is closed`);
      assert.ok(Math.max(...off) - Math.min(...off) < 0.03, `${name}: from ${Math.min(...off).toFixed(3)} to ${Math.max(...off).toFixed(3)} from its point`);
      assert.ok(long(ring) / figure.size > 0.9 && long(ring) / figure.size < 2, `${name}: ${(long(ring) / figure.size).toFixed(2)} radii long`);
      // (it goes round this point and no other: each of the others is farther from it than the ring is)
      for (const o of tips) if (o !== k) assert.ok(far(names[o].x, names[k].x) / figure.size > Math.max(...off), `${name} has ${o} in it`);
    }
  }
});

test('the rim of a chosen mirror, the seam of a cross-cap and the waist of a funnel are lit, and only of the one that is chosen', () => {
  for (const [sig, key, of] of [['333*', 'c1', 'rail'], ['o**', 'c2', 'rail'], ['o**', 'c3', 'rail'], ['333*4', 'c1', 'rail'], ['oxx', 'c2', 'rail'], ['oxx', 'c3', 'rail'], ['xxx', 'c1', 'rail'], ['fff', 'c1', 'waist'], ['fff', 'c3', 'waist'], ['22f*', 'c1', 'waist'], ['22f*', 'c2', 'rail']]) {
    const { figure, names, choose } = shown(sig), before = figure.arcs().length, name = `${sig} ${key}`;
    choose(key);
    const rails = figure.arcs().slice(before), waists = figure.dashes();
    assert.deepEqual([rails.length, waists.length], of === 'rail' ? [1, 0] : [0, 1], name);
    const line = of === 'rail' ? rails[0].lines[0] : waists[0];
    // (along: it goes round the red line that is there; and the stage lights it by the key of the end, gl3-figure.js)
    if (of === 'rail') assert.deepEqual([rails[0].along, 'c' + rails[0].c], [true, key], name);
    assert.ok(Math.min(...line.map((p) => far(p, names[key].x))) / figure.size < 0.12, `${name}: it is the one that the name marks`);
    if (of === 'waist') assert.ok(far(line[0], line.at(-1)) < 1e-9 && line.length > 20, `${name} is closed`);
  }
});

test('of a half funnel the waist is lit, from mirror to mirror, and neither of the mirrors', () => {
  for (const sig of ['*|*|*', '*|*|*|*']) {
    const { figure, names, choose } = shown(sig), before = figure.arcs().length, keys = Object.keys(names).filter((k) => k[0] === 'c');
    assert.ok(keys.length > 2, sig);
    for (const k of keys) {
      choose(k);
      const lines = figure.dashes();
      assert.deepEqual([lines.length, figure.arcs().length], [1, before], `${sig} ${k}`);
      assert.ok(lines[0].length > 5 && far(lines[0][0], lines[0].at(-1)) > 0.05 * figure.size, `${sig} ${k} is no ring`);
    }
  }
});

test('an end of a handle has its cuff and no more; with nothing chosen, or the scissors away, nothing is lit', () => {
  const { page, figure, choose, pose } = shown('o33');
  choose('c1-');
  assert.deepEqual([figure.dashes(), figure.arcs()], [[], []]);
  assert.equal(pose().lit(), '', 'the cuff has its colour with the picture, and no line is to be laid anew');
  assert.equal(choose().lit(), '');
  assert.deepEqual([figure.dashes(), figure.arcs()], [[], []]);
  choose('f0'); assert.equal(figure.dashes().length, 1);
  page.layout.decomposing = false; assert.equal(pose().lit(), ''); assert.deepEqual(figure.dashes(), []);
});

test('two chosen ends are lit beside the loop about them, and the lines go with their pieces', () => {
  const { figure, choose, pose, names } = shown('o33');
  choose('f0', 'f1');
  const all = figure.dashes(), closed = all.filter((l) => l.length > 20 && far(l[0], l.at(-1)) < 1e-9);
  assert.equal(closed.length, 2, 'two rings'); assert.ok(all.length > 10, 'and the dashes of the loop');
  // the arrangement of the pieces changes, and the word for the lines with it
  choose('f0');
  const word = pose().lit(), [open] = figure.dashes();
  figure.stand(0.5, 2e6);
  assert.notEqual(pose().lit(), word);
  const x = figure.marks([0, 0, 1]).find((q) => q.key === 'f0').x, off = figure.dashes()[0].map((p) => far(p, x)), was = open.map((p) => far(p, names.f0.x));
  assert.ok(Math.max(...off.map((v, i) => Math.abs(v - was[i]))) < 0.02 * figure.size, 'as far from its point as it was');
});

test('after a cut the ring lies about the point that is chosen, and not past the cut about the next one', () => {
  // (a reader found it on Thu 24 Dec 2026: with o33 cut about P and Q the ring of the one lay at the foot of the other)
  for (const [sig, a, b] of [['o33', 'f0', 'f1'], ['o23', 'f0', 'f1'], ['333*4', 'f0', 'f1'], ['33ii', 'f0', 'f1'], ['23ff', 'f0', 'f1'], ['3333', 'f0', 'f1'], ['234567', 'f0', 'f1'], ['2222', 'f0', 'f1']]) {
    const { figure, names, choose } = shown(sig, [a, b]), tips = Object.keys(names).filter((k) => k[0] === 'f');
    for (const k of tips) {
      choose(k);
      const P = figure.dashes().flat(), astray = P.filter((x) => tips.some((o) => o !== k && far(x, names[o].x) < far(x, names[k].x))).length;
      assert.ok(P.length > 5, `${sig} ${k}: it has a ring`);
      assert.ok(astray < 0.15 * P.length, `${sig} ${k}: ${astray} of its ${P.length} points lie nearer to another`);
    }
  }
});

test('under Plain what the ends\' own colours light has no second ring, and the rest is lit as in a print; and the word for it is asked through a copy of the record', () => {
  for (const [sig, key, many] of [['o33', 'f0', 0], ['333*', 'f0', 0], ['fff', 'c1', 0], ['3333', 'f0', 1], ['33ii', 'f2', 1]]) {
    const { figure, choose } = shown(sig, null, { unpainted: true }), named = choose(), copy = { ...named, marks: null };
    assert.equal(copy.lit(), '', sig);
    choose(key);
    assert.equal(figure.dashes().length, many, `${sig} ${key}`);
    assert.equal(copy.lit() !== '', many > 0, `${sig}: the copy knows`);
    choose();
    assert.equal(copy.lit(), '', `${sig}: and that it is let go`);
  }
});
