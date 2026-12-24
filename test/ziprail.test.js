// The rail of Zip it up goes anywhere, and not to whole steps only. His note of Sat 12 Dec 2026, 21:35, in the cut view
// of ×: "the animation is there, but the scroll bar doesn't work ... it only lets me select the first or the last one,
// but I can't scroll using my pencil. This needs to be improved."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { holdOf, zipAt, thumbOf, phaseAt, partAt, HOLD_PX, HOLD_MOST } from '../src/ziprail.js';
import { phasesOf, stepsOf, stepCountOf } from '../src/zipview.js';
import { patchOf } from '../src/zipword.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { lookOf } from '../src/page-address.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const OPTS = { prints: ['jets'], eye0: { az: 0, el: 0, zoom: 1 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };

test('the thumb stops anywhere between two steps, and a whole step holds it over a few px', () => {
  for (const [n, px] of [[1, 120], [1, 560], [3, 160], [6, 160], [6, 560], [12, 160]]) {
    const stepPx = px / n, hold = holdOf(stepPx), label = `${n} steps on ${px} px`;
    assert.ok(hold * stepPx <= HOLD_PX + 1e-9 && hold <= HOLD_MOST && hold * stepPx >= Math.min(HOLD_PX, HOLD_MOST * stepPx) - 1e-9, label);
    let last = -1, places = 0;
    for (let i = 0; i <= px; i++) {
      const p = (i / px) * n, x = zipAt(p, n, hold);
      assert.ok(x >= last && x <= n, `${label}: never back`);
      assert.ok(x - last < 2.2 / stepPx || last < 0, `${label}: and never a leap: ${x - last} of a step for 1 px`);
      const near = Math.abs(p - Math.round(p));
      if (near <= hold - 1e-9) assert.equal(x, Math.round(p), `${label}: held at ${Math.round(p)}`);
      if (!Number.isInteger(x)) { places++; assert.ok(Math.abs(thumbOf(x, n, hold) - p) < 1e-9, `${label}: and back`); }
      last = x;
    }
    assert.ok(places > 0.55 * px, `${label}: ${places} of ${px} places are part-way`);
    for (let k = 0; k <= n; k++) { assert.equal(zipAt(k, n, hold), k); assert.equal(thumbOf(k, n, hold), k); }
  }
  assert.equal(zipAt(-3, 6, 0.1), 0); assert.equal(zipAt(99, 6, 0.1), 6); assert.equal(zipAt(NaN, 6, 0.1), 0);
  assert.equal(holdOf(NaN), HOLD_MOST / 2, 'a rail that is not laid out yet');
  assert.equal(thumbOf(2.5, 6, 0), 2.5, 'while a step plays the thumb goes evenly along');
});

test('a place in a step is a moment of one of its phases: each as long as it plays, a rest as long as nothing', () => {
  const row = [{ seconds: 1.5 }, { seconds: 0.5 }, { seconds: 1 }, { seconds: 0.45, rest: true }];
  assert.deepEqual(phaseAt(row, 0), { i: 0, u: 0 });
  assert.deepEqual(phaseAt(row, 0.25), { i: 0, u: 0.5 });
  assert.deepEqual(phaseAt(row, 0.5), { i: 1, u: 0 });
  assert.deepEqual(phaseAt(row, 1), { i: 2, u: 1 }, 'the end is the end of the last picture, and not the rest after it');
  for (let i = 0; i <= 100; i++) { const at = phaseAt(row, i / 100); assert.ok(Math.abs(partAt(row, at.i, at.u) - i / 100) < 1e-12); }
  assert.equal(partAt(row, 3, 0.7), 1);
  assert.equal(phaseAt([], 0.5), null); assert.equal(phaseAt([{ seconds: 0.45, rest: true }], 0.5), null);
});

const colorOf = () => [0.2, 0.4, 0.6];
const SURFACES = ['x', 'xx', 'o', '22x', '*632', '3*3', '2222', '22222', '2223', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*i', '22x', 'ox', '222x', '**', '2*23', '235', '*235', '24i'];
const zipsOf = (sig) => { const r = parseSignature(sig); if (!r || !r.orders) return null; return stepsOf(patchOf(featuresOf(makeModel(r)))).steps; };

test('every zip of every kind of surface has a way to stop on, and a moment of it is drawn the same whatever was drawn before', () => {
  let steps = 0, moments = 0;
  const kinds = new Set();
  for (const sig of SURFACES) {
    const zs = zipsOf(sig);
    if (!zs) continue;
    for (const s of zs) {
      steps++; kinds.add(s.info.kind);
      const row = phasesOf(s, colorOf).map((ph) => ({ ...ph, rest: !ph.scene })), again = phasesOf(s, colorOf);
      assert.ok(phaseAt(row, 0.5), `${sig}, ${s.info.kind}: something is seen on the way`);
      row.forEach((ph, i) => {
        if (ph.rest) return;
        const shape = (p, u) => { p.step(u); return Float32Array.from(p.scene.update()); };
        ph.step(0); ph.scene.finish(); again[i].step(0.63); again[i].scene.finish();
        for (const u of [0.1, 0.95, 0.4]) shape(ph, u);
        const a = shape(ph, 0.63), b = shape(again[i], 0.63), end = shape(ph, 1);
        assert.equal(a.length, b.length);
        for (let k = 0; k < a.length; k++) assert.ok(Number.isFinite(a[k]) && Math.abs(a[k] - b[k]) < 1e-5, `${sig}, ${s.info.kind}, phase ${i}: the same at 0.63 in either order`);
        assert.ok(end.every(Number.isFinite));
        moments++;
      });
    }
  }
  assert.ok(steps >= 40 && moments >= 80 && kinds.size >= 3, `${steps} zips of ${kinds.size} kinds (${[...kinds].join(', ')}), ${moments} phases`);
});

test('× has one pair to zip, so its whole rail is the way between the first picture and the last', () => {
  const r = parseSignature('x'), patch = patchOf(featuresOf(makeModel(r)));
  assert.equal(stepCountOf(patch), 1);
  const row = phasesOf(stepsOf(patch).steps[0], colorOf).map((ph) => ({ ...ph, rest: !ph.scene })), hold = holdOf(536);
  const seen = new Set();
  for (let px = 0; px <= 536; px++) { const at = phaseAt(row, zipAt(px / 536, 1, hold)); seen.add(at.i + ':' + at.u.toFixed(4)); }
  assert.ok(seen.size > 500, `${seen.size} pictures on 536 px (there were two)`);
});

test('the address says how far a step has come, and an old one that names a whole step opens as it did', () => {
  const model = makeModel(parseSignature('x'));
  for (const [text, want] of [['zip=0', 0], ['zip=3', 3], ['zip=2.4', 2.4], ['zip=0.371', 0.371], ['zip=', null], ['zip=-1', null], ['zip=x', null], ['zip=1e3', null]]) {
    assert.equal(lookOf('k=x&tab=surface&' + text, model, OPTS).zip, want, text);
  }
  const view = read('src/zipview.js'), html = read('src/page.template.html');
  assert.ok(view.includes('pos: () => Math.round(1000 * at()) / 1000,'), 'to a thousandth');
  assert.match(html, /<input type="range" id="zip-range" min="0" max="1" step="any"/, 'the slider has no steps of its own');
  assert.ok(view.includes('if (!held) onChange();'), 'and it is not written for every place a hand passes');
});
