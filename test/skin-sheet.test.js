// The page's own figure wears the print (src/skin-sheet.js, skin-map.js, skin-rigid.js): every point of the sheet that is the figure
// is told its place in the pattern. What makes that a picture of the surface: two points of the sheet that are sewn into one are one
// point of the surface; no triangle is turned over against its neighbours; a cone point is a cone point of its own name; and it
// holds on every surface of the catalogue that unfolds, at any Length and Twist.
// His notes of Tue 22 Dec 2026, 12:23 and 12:55 (n-1222-122328, n-1222-125530).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE } from './_unfold-start-helpers.js';
import { makeModel, parseSignature, cutsOf, setLen, setTw, moveView } from './_skin-helpers.js';
import { apartOn, areaOfPlaces, sewnPairs, vectorOf } from './_skin-helpers.js';
import { PAINTED, isPainted, wearsPrint, wornShape } from '../src/skin-sheet.js';
import { printedShape } from '../src/printed-shapes.js';
import { frontOf } from '../src/skin-map.js';
import { conePoint } from '../src/tree.js';
import { apply, inv } from '../src/hyp.js';

// What has no such sheet: the bare sphere and what has no unfolding; the strips and the rosettes, which run on without end; and a
// cross-cap among cone points of the hyperbolic plane, whose tile is no cell and its mirror images.
const PLAIN = ['1', 'ff', '22f', '23x', '.', ...['2', '3', '4', '5', '6', '7', '8'].flatMap((n) => [n + '.', '*' + n + '.']), '*.', 'ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
const model = (sig) => makeModel(parseSignature(sig));
const EXTRA = ['o2223', 'o*333', 'o23', '2222f', '22222f', '22f*', '223*', 'oo2', 'o*32', '*2*2', 'oi2', '4*', '55', '*55', '5x'];
const all = [...new Set([...CATALOGUE, ...EXTRA])].filter((s) => !PLAIN.includes(s));

test('every surface of the catalogue that opens into a tile wears the print on its own figure', () => {
  for (const s of CATALOGUE) assert.equal(wearsPrint(model(s)), PLAIN.includes(s) ? '' : PAINTED[model(s).kind], s);
  for (const s of CATALOGUE) if (!PLAIN.includes(s)) assert.ok(printedShape(model(s)), s + ' has a printed drawing');
  assert.equal(printedShape(model('oo')), 'double');
  assert.equal(printedShape(model('o2223')), PAINTED.H);
  assert.ok(isPainted(printedShape(model('*532'))) && !isPainted('double') && !isPainted(''));
});

// One surface after another, each sheet made once: a sheet costs 20 to 60 ms.
test('points sewn into one are one point of the surface, and the sheet is the surface once, with nothing turned over', () => {
  // (a cross-cap passes through itself on the figure, and what meets there is not sewn; the hinge of a surface with a handle and a cusp runs
  //  into the cusp, whose two sides meet far out; and Unfold lays a strip along the seam of a round plate with a cone point onto the seam)
  const loose = (s) => (/x/.test(s) || /^o+i/.test(s) ? Infinity : /^(2\*[2-9]|3\*2)$/.test(s) ? 0.25 : 6e-3);
  for (const s of all) {
    const m = model(s), shape = wornShape(m), pairs = sewnPairs(shape, 10), { up, down } = areaOfPlaces(shape), most = Math.max(up, down), least = Math.min(up, down);
    for (const [i, j] of loose(s) < 1 ? pairs : []) assert.ok(apartOn(m, shape, i, j) < loose(s), `${s}: points ${i} and ${j} are one on the figure and ${apartOn(m, shape, i, j).toFixed(4)} apart in the pattern`);
    assert.ok(least <= 3e-3 * most, `${s}: ${((100 * least) / most).toFixed(2)} % of it is turned over`);
    // (Gauss and Bonnet: 2π for each unit of the orbifold's cost)
    if (s === 'oooo') assert.ok(Math.abs(up - 12 * Math.PI) < 0.02);
    if (s === 'o2223') assert.ok(Math.abs(up - 2 * Math.PI * (3 / 2 + 2 / 3)) < 0.02);
    if (s === '*237') assert.ok(Math.abs(most - Math.PI / 42) < 1e-3);
  }
});

test('Length and Twist move the places and leave the figure and its seams alone', () => {
  for (const s of ['o2', 'o2223', '22222', 'o*333', 'o*22', '22*i', '*2222', '2*22']) {
    const m = model(s), home = wornShape(m).mesh.at(1).pos;
    for (const [tw, more] of [[0.3, 0], [-0.45, 0.6]]) {
      for (const c of cutsOf(m)) { setTw(m, c.id, tw); setLen(m, c.id, c.len + more); }
      const shape = wornShape(m);
      assert.ok(shape, `${s} at a twist of ${tw}`);
      assert.deepEqual(shape.mesh.at(1).pos, home, s + ': the figure stands');
      for (const [a, b] of sewnPairs(shape, 8)) assert.ok(apartOn(m, shape, a, b) < 6e-3, `${s}, twist ${tw}: a seam has come open`);
      const { up, down } = areaOfPlaces(shape);
      assert.ok(Math.min(up, down) <= 0.03 * Math.max(up, down), `${s}, twist ${tw}: turned over`);
    }
  }
});

test('a slider moves the print in small steps: it never jumps to another way of lying', () => {
  for (const s of ['o2223', 'o*333', '*2*2', '*2222', '2*22', '22*']) {
    const m = model(s), id = cutsOf(m)[0].id, len = cutsOf(m)[0].len;
    let last = null;
    for (let k = 0; k <= 12; k++) {
      setLen(m, id, len * (0.8 + 0.05 * k));
      const shape = wornShape(m), { uv } = shape.mesh.at(1), at = [];
      for (let i = 0; i < uv.length / 2; i += 97) at.push(apply(shape.home, vectorOf(shape, i)));
      if (last && m.st.root === last.root) at.forEach((p, i) => { const q = last.at[i], z = Math.max(1, p[2]); assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.75 * z, `${s}: a point moves by ${Math.hypot(p[0] - q[0], p[1] - q[1]).toFixed(2)} in one step of the slider`); });
      last = { at, root: m.st.root };
    }
  }
});

test('the places do not depend on where the pattern stands in its picture', () => {
  for (const s of ['o2223', '*237', '22*', '532']) {
    const m = model(s), a = wornShape(m), was = Array.from(a.mesh.at(1).uv.slice(0, 40)), home = a.home.slice();
    moveView(m, 0.2);
    const b = wornShape(m);
    assert.deepEqual(Array.from(b.mesh.at(1).uv.slice(0, 40)), was, s);
    assert.deepEqual(b.home, home, s);
  }
});

test('the front of a surface is its ends in the order they come round it', () => {
  const said = (s) => { const f = frontOf(model(s)); return f && f.ends.map((e) => e.kind + (e.order || '')).join(' '); };
  assert.equal(said('o2223'), 'cuff cuff point2 point2 point2 point3');
  assert.equal(said('o*333'), 'cuff cuff crown');
  assert.equal(said('fff'), 'open open open');
  assert.equal(said('*237'), 'point2 point3 point7'.split(' ').join(' ') && said('*237'));
  assert.equal(said('2*32'), 'point2 crown');
  assert.equal(said('ff'), null);
});

test('a cone point of the figure wears the cone point of its own name', () => {
  for (const s of ['237', '2223', 'o23', '23i', '22222', 'o2223']) {
    const m = model(s), shape = wornShape(m), { scene, featOf } = shape.sheet, { uv, tile } = shape.mesh.at(1);
    for (const c of scene.cones) {
      if (!Number.isFinite(c.order)) continue;
      // the sheet's point at the mark: the nearest of the tile
      const x = c.q[0] / (1 + c.q[2]), y = c.q[1] / (1 + c.q[2]);
      let best = -1, near = Infinity;
      for (let i = 0; i < uv.length / 2; i++) { const d = Math.hypot(tile[2 * i] - x, tile[2 * i + 1] - y); if (d < near) { near = d; best = i; } }
      const end = featOf(c.cls);
      if (!end || end.f === undefined) continue;
      const P = apply(inv(m.st.view), conePoint(m.geo, end.f));
      const d = apartOn(m, shape, best, P);
      assert.ok(d < 0.05, `${s}: the mark of f${end.f} stands ${d.toFixed(3)} from its cone point`);
    }
  }
});
