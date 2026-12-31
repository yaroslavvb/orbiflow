// The signs of a cushion that no hand can cut (src/body-signs.js): 237 and its like stood without them, on the page and as they opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { cushionSigns } from '../src/body-signs.js';
import { createBodyFigure } from '../src/body-figure.js';
import { createPageBody } from '../src/page-body.js';

const modelOf = (sig) => makeModel(parseSignature(sig));

test('each cone point of a triangle\'s cushion has its sign beside it, off the shape and at its rim', () => {
  for (const sig of ['237', '238', '245', '334', '2.3.30', '777']) {
    const m = modelOf(sig), signs = cushionSigns(m), marks = signs.marks([0, 0, 1]), { pos, n, tri, m: many } = signs.hides();
    assert.deepEqual(marks.map((q) => q.key).sort(), ['f0', 'f1', 'f2'], sig);
    for (const [i, q] of marks.entries()) {
      const far = Math.hypot(...q.x);
      assert.ok(far > 0.4 && far <= 1 + 1e-6, `${sig} ${q.key}: ${far}`);
      assert.ok(Math.abs(Math.hypot(...q.at) - far - 0.085) < 1e-9);
      for (const other of marks.slice(i + 1)) assert.ok(Math.hypot(...q.x.map((v, k) => v - other.x[k])) > 0.4, `${sig}: ${q.key} and ${other.key} at one place`);
    }
    assert.ok(n > 20 && many > 20 && pos.length === 3 * n && tri.length === 3 * many && tri.every((i) => i < n), sig);
  }
});
test('they stand where the figure of a cushion that can be cut has its own, each on the same side of its point: none moves as the scissors come', () => {
  for (const [sig, points] of [['3333', 4], ['2225', 4], ['2345', 4], ['22222', 5]]) {
    const m = modelOf(sig), own = cushionSigns(m).marks(), cut = createBodyFigure(m).marks([0, 0, 1]).filter((q) => q.f !== undefined);
    assert.equal(own.length, points, sig);
    for (const q of own) { const c = cut.find((x) => x.f === q.f); for (const k of ['x', 'at']) assert.ok(c && Math.hypot(...q[k].map((v, i) => v - c[k][i])) < 1e-6, `${sig}, ${q.key}, ${k}: ${q[k]} and ${c?.[k]}`); }
  }
});
test('no other surface has a cushion', () => { for (const sig of ['*237', 'o33', '2222', '532', '23x']) assert.equal(cushionSigns(modelOf(sig)), null, sig); });

test('a cushion that can be cut has them from its first picture on, before anything is made for the scissors; and under those the ones of the figure that is cut', () => {
  // (until Wed 30 Dec 2026 they were those of the figure that is made ahead: they came a second or two after the shape, and one that the key "Unfold!" would lie over went down for them then)
  for (const [sig, points] of [['3333', 4], ['22222', 5], ['222222', 6], ['2225', 4]]) {
    const m = modelOf(sig), page = { view: { m }, layout: { mainTab: 'surface', decomposing: false }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null } }, eye = { f: [0, 0, -1] };
    const body = createPageBody({ page, parts: { layout: { both: () => false }, surfaceViews: { drawn() {} } } }), marks = () => body.pose({ model: 'hyp-pillow', radius: 1 }).named?.marks(eye).filter((q) => q.f !== undefined || /^f/.test(q.key)) ?? [], first = marks();
    assert.equal(first.length, points, sig);
    page.layout.decomposing = true; body.take();
    const cut = marks(); assert.equal(cut.length, points, `${sig}, cut`);
    for (const q of first) { const c = cut.find((x) => x.key === q.key); assert.ok(c && Math.hypot(...q.x.map((v, k) => v - c.x[k])) < 0.03, `${sig}: ${q.key} is at the same point of the shape`); }
  }
});
test('the page asks it all that it asks of a figure, with the scissors off and on, and has no error', () => {
  const said = console.error, told = [];
  console.error = (...a) => told.push(a.join(' '));
  try {
    const m = modelOf('237'), page = { view: { m }, layout: { mainTab: 'surface', decomposing: false }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null } };
    const body = createPageBody({ page, parts: { layout: { both: () => false }, surfaceViews: { drawn() {} } } }), eye = { eye: [0, 0, 5], f: [0, 0, -1], r: [1, 0, 0], u: [0, 1, 0], VP: new Float32Array(16) };
    for (const on of [false, true, false]) {
      page.layout.decomposing = on; body.take();
      const { named } = body.pose({ model: 'hyp-pillow', radius: 1 });
      assert.deepEqual(named.marks(eye).map((q) => q.key).sort(), ['f0', 'f1', 'f2'], `scissors ${on}`);
      assert.ok(named.shade().n > 20);
      assert.equal(named.lit(), '');
      assert.equal(named.bandInfo({ cam: eye, chosen: () => true }), null);
      const hit = named.hit(100, 100, { cam: eye, rectW: 200, rectH: 200, fov: 0.6, project: (p) => ({ x: 100 + 50 * p[0], y: 100 - 50 * p[1] }), touch: false });
      assert.ok(hit === null || hit.key);
    }
  } finally { console.error = said; }
  assert.deepEqual(told, []);
});
