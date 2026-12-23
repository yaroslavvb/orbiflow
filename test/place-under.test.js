import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, pan } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { specialPointsOf } from '../src/centre-pop.js';
import { findSpecialTarget, placeUnder } from '../src/place-target.js';
import { apply, dist, mul, rot, tx, slide, ORIGIN } from '../src/hyp.js';
import { attachPatternGestures } from '../src/pattern-gestures.js';

// His ask of Sat 19 Dec 2026, 12:58 (n-1219-125855): "when I right click on a generator, it should center the view on that
// generator". Until Tue 22 Dec a right click on the picture itself centred nothing on most of them: of the three cone points
// of 237 none, for a feature that stands there was asked for by a field that a cone point's end does not have.
const NEAR = { reach: 0.3, line: 0.1 };                                    // (as page-pick.js has them for a press, at the ordinary size of the picture)
const SURFACES = {
  H: ['237', '245', '2224', '*642', '*2223', '2*32', '3*22', '4*2∞', '23∞', '*23∞', 'xxx', 'oo', 'ox', '223x', 'o2', 'f23', 'f2f', 'f*23', 'ff2', '2f*', '3**', 'o∞', '*2∞3∞'],
  E: ['*632', '632', '*442', '4*2', '442', '22*', '22x', 'xx', '**', '*x', 'o', '333', '3*3', '*2222', '2222', '2*22', 'x*', '22i', '*22i', '6.', '*6.'],
  S: ['532', '*532', '3*2', '432', '2*2', '*22', '33', '2x', 'x', '*332'],
};
const mapOf = (kind) => (kind === 'H' ? (p, a, d) => apply(mul(slide(ORIGIN, p), mul(rot(a), tx(d))), ORIGIN)
  : kind === 'E' ? (p, a, d) => [p[0] + d * Math.cos(a), p[1] + d * Math.sin(a), 1]
    : (p, a, d) => {
      const u = Math.abs(p[2]) < 0.9 ? [-p[1], p[0], 0] : [0, -p[2], p[1]], l = Math.hypot(...u), e = u.map((x) => x / l), f = [p[1] * e[2] - p[2] * e[1], p[2] * e[0] - p[0] * e[2], p[0] * e[1] - p[1] * e[0]];
      return p.map((x, i) => Math.cos(d) * x + Math.sin(d) * (Math.cos(a) * e[i] + Math.sin(a) * f[i]));
    });
const between = { H: dist, E: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), S: (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) };

test('every named place of a surface is the one under a point beside it: cone points, cusps, corners, handles, crosscaps, funnels, on the hyperbolic plane, the flat one and the sphere', () => {
  let tried = 0;
  for (const [kind, sigs] of Object.entries(SURFACES)) for (const sig of sigs) {
    const spec = parseSignature(sig);
    if (!spec || spec.error) { assert.fail(`${sig}: ${spec && spec.error}`); }
    const m = makeModel(spec);
    assert.equal(m.kind, kind, sig);
    if (kind === 'H') pan(m, [0, 0], [0.06, -0.04]);
    const sc = scene(m, kind === 'H' ? 4.2 : 4), pts = specialPointsOf(m), off = mapOf(kind);
    let here = 0;
    for (const pt of pts) {
      const at = findSpecialTarget(m, pt, sc);
      if (!at) continue;
      here++;
      // (a crosscap or a mirror of the sphere is a circle, and its place in the middle is the circle's pole)
      const aside = kind === 'S' && pt.kind !== 'cone' && pt.kind !== 'corner' ? Math.PI / 2 - 0.04 : 0.04;
      for (const a of [0.3, 2.4, 4.6]) {
        const x = off(at.p, a, aside), got = placeUnder(m, pts, sc, x, NEAR.reach, NEAR.line);
        tried++;
        assert.ok(got, `${sig}: at ${pt.label} (${pt.kind}) a place stands`);
        // (the two sides of a handle share a line, and so may two names a point: then the one that is found stands as near)
        if (got.id === pt.id || (got.cut !== undefined && got.cut === pt.cut)) continue;
        const other = findSpecialTarget(m, got, sc);
        assert.ok(other && between[kind](other.p, x) <= Math.max(0.3, aside), `${sig}: at ${pt.label} (${pt.kind}) it is ${pt.label}, not ${got.label} (${got.kind})`);
      }
    }
    assert.equal(here, pts.length, `${sig}: each of its places stands in the picture`);
  }
  assert.ok(tried > 300, `${tried} presses`);
});

test('over ground where nothing stands there is no place, and two mirrors of a flat surface are two places', () => {
  // (Reload's list brought the first mirror of ** to the middle for either row, and the mirror of *x for its crosscap: a flat surface has one cut, and both went by it)
  for (const [sig, empty] of [['237', null], ['*642', null], ['**', [0.3, 0, 1]], ['xx', [0.1, 0.02, 1]], ['*x', [0.2, 0, 1]], ['532', null]]) {
    const m = makeModel(parseSignature(sig)), sc = scene(m, 4), pts = specialPointsOf(m);
    if (empty) assert.equal(placeUnder(m, pts, sc, empty, NEAR.reach, NEAR.line), null, `${sig}: nothing at (${empty.slice(0, 2)})`);
    else {
      // (somewhere between: the reach of a press at a large picture)
      let none = 0;
      for (let i = 0; i < 200; i++) { const x = mapOf(m.kind)(m.kind === 'S' ? [0, 0, 1] : ORIGIN, i * 2.399, 0.1 + 0.004 * i); if (placeUnder(m, pts, sc, x, 0.12, 0.05) === null) none++; }
      assert.ok(none > 40, `${sig}: ${none} of 200 places about the middle are empty ground`);
    }
  }
  for (const [sig, a, b] of [['**', '∗₁', '∗₂'], ['xx', '×₁', '×₂'], ['*x', '∗', '×']]) {
    const m = makeModel(parseSignature(sig)), sc = scene(m, 4), pts = specialPointsOf(m), at = (label) => findSpecialTarget(m, pts.find((p) => p.label === label), sc).p;
    assert.ok(Math.abs(at(a)[1] - at(b)[1]) > 0.5, `${sig}: ${a} at the height ${at(a)[1]}, ${b} at ${at(b)[1]}`);
    for (const label of [a, b]) assert.equal(placeUnder(m, pts, sc, at(label), NEAR.reach, NEAR.line).label, label, `${sig}: ${label}`);
  }
});

test('a press of the right button, or of the main one with Control, chooses nothing and plays nothing; the picture still slides under it', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  for (const [name, more, taps] of [['the main button', { button: 0 }, 1], ['the right button', { button: 2 }, 0], ['the middle button', { button: 1 }, 0], ['Control and the main button', { button: 0, ctrlKey: true }, 0], ['a finger', { button: 0, pointerType: 'touch' }, 1]]) {
    const heard = new Map(), told = { taps: 0, px: 0 };
    const canvas = { addEventListener: (type, fn) => heard.set(type, [...(heard.get(type) || []), fn]), setPointerCapture() {} }, D = { kind: 'E', chart: 'disc', scaleE: 100, toPoint: (x, y) => ({ z: [(x - 200) / 100, (200 - y) / 100], p: [(x - 200) / 100, (200 - y) / 100, 1] }) };
    attachPatternGestures(canvas, D, {
      getRect: () => ({ left: 0, top: 0, width: 400, height: 400 }), getWheelRect: () => ({ left: 0, top: 0, width: 400, height: 400 }), invalidateRect() {}, getRpx: () => 200, getCx: () => 200, getCy: () => 200, geom: () => ({ S: 100, Rpx: 200, cx: 200, y0: 200, originScale: 100 }), scaleAt: () => 100,
    }, { onTap: () => { told.taps++; }, onPan: (a, b) => { told.px += 100 * (b[0] - a[0]); } });
    const send = (type, x) => { for (const fn of heard.get(type) || []) fn({ type, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 200, timeStamp: clock.now, target: canvas, ...more }); };
    send('pointerdown', 200); send('pointerup', 200);
    assert.equal(told.taps, taps, `${name}: ${taps ? 'a tap' : 'no tap'}`);
    send('pointerdown', 200);
    for (let i = 1; i <= 10; i++) { clock.now += 16; send('pointermove', 200 + 6 * i); D.step(clock.now, 16); }
    clock.now += 200; D.step(clock.now, 16); send('pointerup', 260);
    for (let i = 0; i < 60; i++) { clock.now += 16; D.step(clock.now, 16); }
    assert.ok(Math.abs(told.px - 60) < 1, `${name}: the picture slid ${told.px.toFixed(1)} px with the hand`);
    assert.equal(told.taps, taps, `${name}: and a drag is no tap`);
  }
});
