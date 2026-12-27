// Cone-point markers during and at the end of Zip it up (n-1215-132756).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepsOf, phasesOf } from '../src/zipview.js';
import { patchOf } from '../src/zipword.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { ballOf, slots } from '../src/vendor/zipper/zipper/view.js';
import { createLabels } from '../src/vendor/zipper/render3d-labels.js';
import { placeGuestMarks } from '../src/guesthelp.js';
import { markPath } from '../src/marks.js';

const CONE_SURFACES = ['2222', '333', '236', '244', '442', '237', '22x', 'o33', '5.', '(12).', '23i'];
const NON_CONE_SURFACES = ['o', 'x', 'oo', '1', 'f*'];
const colorOf = () => [0.2, 0.4, 0.6];

function patchFor(sig) {
  const s = parseSignature(sig);
  assert.ok(s.orders, sig + ': ' + s.error);
  return patchOf(featuresOf(makeModel(s)));
}

test('cone-point and cusp zips emit a meeting-point mark during the purse phase; non-cone zips emit none', () => {
  for (const sig of CONE_SURFACES) {
    const patch = patchFor(sig), all = stepsOf(patch);
    let coneSteps = 0;
    for (const s of all.steps) {
      const z = patch.zips.get(s.id);
      const phases = phasesOf(s, colorOf, z);
      const active = phases.filter((ph) => ph.scene && ph.scene.coneFns.length > 0);
      if (z.kind === 'cone' || z.kind === 'cusp') {
        coneSteps++;
        assert.equal(active.length, 1, `${sig} ${s.id}: exactly one purse phase carries the meeting mark`);
        const ph = active[0];
        ph.scene.finish();
        ph.step(0); ph.scene.update();
        assert.equal(ph.scene.coneMarks().length, 0, `${sig} ${s.id}: hidden at u=0`);
        ph.step(0.5); ph.scene.update();
        const mid = ph.scene.coneMarks();
        assert.equal(mid.length, 1);
        assert.equal(mid[0].id, z.id);
        assert.equal(mid[0].kind, z.kind);
        assert.equal(mid[0].order, z.order);
        assert.equal(mid[0].color, z.color);
        assert.equal(mid[0].alpha, 1);
        assert.ok(mid[0].p.every(Number.isFinite));
        ph.step(1); ph.scene.update();
        const end = ph.scene.coneMarks();
        assert.equal(end.length, 1);
        assert.ok(end[0].p.every(Number.isFinite));
      } else {
        assert.equal(active.length, 0, `${sig} ${s.id} (${z.kind}): no cone mark`);
      }
    }
    assert.ok(coneSteps >= 1, sig + ': has cone/cusp zips');
  }
  for (const sig of NON_CONE_SURFACES) {
    const patch = patchFor(sig), all = stepsOf(patch);
    for (const s of all.steps) {
      const z = patch.zips.get(s.id);
      const phases = phasesOf(s, colorOf, z);
      for (const ph of phases) {
        if (!ph.scene) continue;
        ph.scene.finish();
        ph.step(1); ph.scene.update();
        assert.equal(ph.scene.coneMarks().length, 0, `${sig} ${s.id}: non-cone surface has no cone mark`);
      }
    }
  }
});

test('ballOf keeps site 0 aimed toward the viewer when look.aim=[0] is set on an otherwise bare ball', () => {
  const slot = slots(1).list[0];
  const bare = { kind: 'ball', rims: new Map(), tubes: [], caps: [], aim: [] };
  const aimed = { ...bare, aim: [0] };
  const L0 = ballOf(slot, 20, bare), L1 = ballOf(slot, 20, aimed);
  const el = (55 * Math.PI) / 180;
  const eye = [0, -Math.cos(el), Math.sin(el)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  assert.ok(dot(L1.sites[0].site.n, eye) > 0.98, 'site 0 stays facing the viewer with aim:[0]');
  assert.ok(dot(L0.sites[0].site.n, eye) < 0.85, 'without aim, look=face tilts site 0 away');
});

test('placeGuestMarks renders crystallographic order SVG paths, cusp dots, occlusion xray, and motion smear', () => {
  const children = [];
  const makeEl = () => {
    const el = {
      className: '', style: { opacity: '', visibility: '', transform: '' }, dataset: {}, children: [],
      _html: '',
      set innerHTML(v) {
        this._html = v;
        this.firstChild = { style: {} };
      },
      get innerHTML() { return this._html; },
    };
    return el;
  };
  const origDoc = globalThis.document;
  globalThis.document = { createElement: () => makeEl() };
  try {
    const container = { style: { visibility: '' }, appendChild(el) { children.push(el); } };
    const markEls = [];
    let signs = null;
    const R = {
      ok: true, exposed: false, setSigns(list) { signs = list; },
      project: (p) => [100 + p[0] * 10, 120 + p[1] * 10, true],
      hidden: (pts) => pts.map((p) => p[2] < 0),
    };
    const items = [
      { id: 'P', kind: 'cone', order: 2, color: '#0072b2', p: [0, 0, 1], alpha: 1, xray: 0.3 },
      { id: 'Q', kind: 'cone', order: 3, color: '#e69f00', p: [1, 0, -1], alpha: 1, xray: 0.3 },
      { id: 'R', kind: 'cone', order: 7, color: '#009e73', p: [2, 0, 1], alpha: 1, xray: 0.3 },
      { id: 'S', kind: 'cone', order: 12, color: '#cc79a7', p: [3, 0, 1], alpha: 1, xray: 0.3 },
      { id: 'C', kind: 'cusp', order: Infinity, color: '#d55e00', p: [4, 0, 1], alpha: 1, xray: 0.3 },
    ];
    placeGuestMarks(container, markEls, items, { R, cls: 'zip-mark', checkHidden: true, hideBehind: false });
    assert.equal(markEls.length, 5);
    assert.ok(markEls[0].innerHTML.includes(markPath(2, 6.2)), 'order 2 lens path');
    assert.ok(markEls[1].innerHTML.includes(markPath(3, 6.2)), 'order 3 triangle path');
    assert.ok(markEls[2].innerHTML.includes(markPath(7, 6.2)), 'order 7 heptagon path');
    assert.ok(markEls[3].innerHTML.includes(markPath(12, 6.2)), 'order 12 ring path');
    assert.ok(markEls[4].innerHTML.includes('<circle'), 'cusp uses circle');
    assert.equal(markEls[0].style.opacity, '', 'front mark is full opacity');
    assert.equal(markEls[1].style.opacity, '0.3', 'behind mark dims to xray 0.3 when hideBehind=false');

    // (and the stage is told of each, for the frames that it exposes: what it looks like, where its point is, how much of it there is)
    assert.deepEqual(signs.map((s) => [s.look.sym, s.look.ink, s.left, s.p]), items.map((m) => [m.kind === 'cusp' ? 'cusp' : m.order, m.color, m.id === 'Q' ? 0.3 : 1, m.p]));

    // a frame that the stage exposed has them in the picture: the elements are put away, and stand where they stood in the next still
    const was = markEls.map((el) => el.style.transform);
    R.exposed = true;
    assert.equal(placeGuestMarks(container, markEls, items, { R, cls: 'zip-mark', checkHidden: true, hideBehind: true }), 4, 'one behind the sheet is not drawn where that hides it');
    assert.equal(container.style.visibility, 'hidden');
    assert.equal(signs.length, 4);
    assert.deepEqual(markEls.map((el) => el.style.transform), was);
    R.exposed = false;
    assert.equal(placeGuestMarks(container, markEls, items, { R, cls: 'zip-mark', checkHidden: true, hideBehind: true }), 0);
    assert.equal(container.style.visibility, '');
    assert.equal(markEls[1].style.visibility, 'hidden');

    // of a picture that is about to be exposed the stage is told where they stand as that has them (R.onExpose), and nothing is touched on the page; when it has been drawn they are put away, and nothing is reckoned again
    let asked = 0;
    const { hidden } = R; R.hidden = (pts) => { asked++; return hidden(pts); };
    const on = { R, cls: 'zip-mark', checkHidden: true, hideBehind: false }, further = items.map((m) => ({ ...m, p: m.p.map((v) => v + 0.5) }));
    assert.equal(placeGuestMarks(container, markEls, further, { ...on, ahead: true }), 5);
    assert.deepEqual([signs.map((s) => s.p), container.style.visibility, asked], [further.map((m) => m.p), '', 1]);
    R.exposed = true;
    assert.deepEqual([placeGuestMarks(container, markEls, further, on), container.style.visibility, asked], [5, 'hidden', 1]);
    assert.deepEqual([placeGuestMarks(container, markEls, further, on), asked], [5, 2], 'asked once more with no such picture before it, they are looked at anew');
    // (one that was told ahead, and could not be exposed after all, has its elements)
    placeGuestMarks(container, markEls, items, { ...on, ahead: true }); R.exposed = false;
    assert.deepEqual([placeGuestMarks(container, markEls, items, on), container.style.visibility], [0, '']);
    R.hidden = hidden;

    // Clearing items hides all pooled marks
    placeGuestMarks(container, markEls, [], { R, cls: 'zip-mark' });
    assert.ok(markEls.every((el) => el.style.visibility === 'hidden'));
  } finally {
    globalThis.document = origDoc;
  }
});

// (The letters on the pieces of oo stood where the marker had been in the picture before: they trailed it as the pieces came in under a hand that turned the patch)
test('a letter in an exposed picture stands where its marker is as that is drawn, and one whose marker has gone where it was', () => {
  const orig = globalThis.document, el = () => ({ style: {}, offsetWidth: 9, offsetHeight: 13 });
  globalThis.document = { createElement: el };
  try {
    const list = [{ p: [1, 2, 3], label: 'o', size: 1 }, { p: [4, 5, 6], label: '×', size: 1 }], pane = { labelLayer: { appendChild() {}, style: {} }, canvas: {}, lineState: { data: new Float32Array(0), count: 0 }, markState: { list }, M: { pv: new Float32Array(16) }, cam: { q: [0, 0, 0, 1], center: [0, 0, 0] }, cssW: 600, cssH: 400, openW: 0, letters: [] };
    const L = createLabels(pane, { schedule() {}, project: (p) => [100 * p[0], 50 * p[1], true], inPicture: () => true });
    L.placeLabels();
    const at = () => pane.letters.map(({ p }) => p);
    assert.deepEqual(at(), [[1, 2, 3], [4, 5, 6]]);
    pane.markState.list = [{ p: [1.5, 2, 3], label: 'o' }, { p: [4, 5.5, 6], label: '×' }]; assert.deepEqual(at(), [[1.5, 2, 3], [4, 5.5, 6]]);
    // (another step has other markers, by other numbers)
    pane.markState.list = [{ p: [9, 9, 9], label: '×' }]; assert.deepEqual(at(), [[1, 2, 3], [4, 5, 6]]);
  } finally { globalThis.document = orig; }
});
