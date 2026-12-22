import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { torusCell } from '../src/torus-print.js';
import { createSurfaceViews } from '../src/page-surface-views.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';

test('o defaults to the donut, preserves an explicit figure and keeps Cut on the figure', () => {
  let m = makeModel('o'), cut = false;
  const views = createSurfaceViews({
    getModel: () => m, figureOnly: () => cut, stage: {}, redraw() {}, changed() {},
  });
  views.load('');
  assert.equal(views.front(), 'torus');
  assert.equal(views.drawing().pose.model, 'torus');
  assert.equal(views.addressId('pattern'), '');
  assert.equal(views.addressId('surface'), 'torus');
  cut = true;
  assert.equal(views.front(), 'figure');
  cut = false;
  assert.equal(views.set('figure'), true);
  assert.equal(views.front(), 'figure');
  views.load('torus');
  assert.equal(views.front(), 'torus');
  views.load('figure');
  assert.equal(views.now(), '');
  for (const [sig, id] of [['oo','double'], ['ooo','triple'], ['3333','hyp-pillow'], ['237','hyp-pillow'], ['**','cylinder'], ['632','pillow'], ['442','pillow'], ['333','pillow'], ['2222','pillow']]) {
    m = makeModel(sig);
    views.load('');
    assert.equal(views.front(), id);
    assert.equal(views.drawing().pose.model, id);
    assert.equal(views.addressId('pattern'), '');
    assert.equal(views.addressId('surface'), id);
    cut = true;
    assert.equal(views.front(), 'figure');
    cut = false;
    views.load('figure');
    assert.equal(views.addressId('surface'), 'figure');
    assert.equal(views.set(id), true);
    assert.equal(views.front(), id);
    assert.equal(torusCell(m, 'jets'), null);
  }
  for (const other of ['*642','o**','*632','o2','x']) {
    m = makeModel(other);
    views.load('');
    assert.equal(views.now(), '', other);
    assert.equal(torusCell(m, 'jets'), null, other);
  }
});

test('both sides of a rotated and sheared tile wrap to the same UV with any pan', () => {
  const m = makeModel('o');
  for (const angle of [0, 0.853, 1.57, Math.PI]) {
    m.st.tw = 0.32;
    const c = Math.cos(angle), s = Math.sin(angle);
    m.st.view = [c, -s, 47, s, c, -23, 0, 0, 1];
    const {v1, v2} = modelOfEuclid(m.st);
    const {inverse: [a,b,d,e], span} = torusCell(m, 'chain');
    for (const [[x,y], u,v] of [[v1,1,0],[v2,0,1]]) {
      const X = c*x-s*y, Y = -s*x-c*y;
      assert.ok(Math.max(Math.abs(X), Math.abs(Y)) <= span);
      assert.ok(Math.abs(a*X+d*Y-u) < 1e-9 && Math.abs(b*X+e*Y-v) < 1e-9);
    }
  }
});

test('a two-colour translation closes on the colour period for Jets, leaving Voronoi alone', () => {
  const m = makeModel('o');
  const area = ({inverse:[a,b,c,d]}) => Math.abs(1/(a*d-b*c));
  const before = torusCell(m, 'chain');
  try {
    tcSet({ ...tcParse('c2.1.0'), sig: tcSigOf(m) });
    assert.ok(Math.abs(area(torusCell(m,'jets')) / area(before) - 2) < 1e-8);
    assert.deepEqual(torusCell(m, 'chain'), before);
  } finally { tcClear(); }
});
