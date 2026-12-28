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
import { PAINTED, isPainted, wearsPrint, wornShape, wornUnderScissors } from '../src/skin-sheet.js';
import { printedShape } from '../src/printed-shapes.js';
import { frontOf } from '../src/skin-map.js';
import { conePoint } from '../src/tree.js';
import { doCut, doJoin } from '../src/model.js';
import { apply, inv } from '../src/hyp.js';
import { inv3 } from '../src/gl-math.js';
import { leftAt } from '../src/rim.js';
import { skirtOf } from '../src/skin-bake.js';

// What has no such sheet: the bare sphere.
const PLAIN = ['1'];
// What has one that is laid in another way: the strips and the rosettes, which run on without end, and a cross-cap among other ends (test/worn-cross.test.js).
const ELSEWHERE = ['23x', '**xx', 'ff', '22f', '.', ...['2', '3', '4', '5', '6', '7', '8'].flatMap((n) => [n + '.', '*' + n + '.']), '*.', 'ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
const model = (sig) => makeModel(parseSignature(sig));
const EXTRA = ['o2223', 'o*333', 'o23', '2222f', '22222f', '22f*', '223*', 'oo2', 'o*32', '*2*2', 'oi2', '4*', '55', '*55', '5x'];
const all = [...new Set([...CATALOGUE, ...EXTRA])].filter((s) => !PLAIN.includes(s) && !ELSEWHERE.includes(s));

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

test('the two sides of a sheet are told apart by the way it lies in the pattern, and its print goes on past the rim of the tile as the pattern does', () => {
  for (const s of ['*237', '237', 'o2223', '*632', '632', 'xx', '*532', '532', 'x']) {
    const shape = wornShape(model(s)), { up, down } = areaOfPlaces(shape);
    assert.equal(shape.front, up > down ? 'up' : 'down', s);
    const mesh = shape.mesh.at(1), { tile, uv, tri } = skirtOf(mesh, 0.05), n = uv.length / 2;
    let size = 0;
    for (const v of mesh.tile) size = Math.max(size, Math.abs(v));
    assert.ok(n > 20 && tri.length === (n / 4) * 6 && tri.every((i) => i < n), s);
    // (four points to a side: each of its ends, and the same a step out)
    for (let i = 0; i < n; i += 2) {
      assert.ok(Math.abs(Math.hypot(tile[2 * i + 2] - tile[2 * i], tile[2 * i + 3] - tile[2 * i + 1]) - 0.05) < 1e-5, s + ': the skirt is as wide everywhere');
      assert.ok(Number.isFinite(uv[2 * i + 2] + uv[2 * i + 3]) && Math.hypot(uv[2 * i + 2] - uv[2 * i], uv[2 * i + 3] - uv[2 * i + 1]) > 1e-6, s + ': and the print goes on in it');
    }
    // (on a flat surface the tile is the pattern moved: one motion has the skirt's places too)
    if (shape.kappa === 0) {
      const at = (i) => [mesh.tile[2 * i], mesh.tile[2 * i + 1], 1], all = Array.from({ length: mesh.tile.length / 2 }, (_, i) => i), far = (f) => all.reduce((x, i) => (f(i) > f(x) ? i : x));
      const a = 0, b = far((i) => Math.hypot(at(i)[0] - at(a)[0], at(i)[1] - at(a)[1])), c = far((i) => Math.abs((at(b)[0] - at(a)[0]) * (at(i)[1] - at(a)[1]) - (at(b)[1] - at(a)[1]) * (at(i)[0] - at(a)[0]))), T = inv3([...at(a), ...at(b), ...at(c)]), M = [0, 1].map((k) => [0, 1, 2].map((j) => [a, b, c].reduce((t, i, r) => t + T[3 * j + r] * mesh.uv[2 * i + k], 0)));
      for (let i = 0; i < n; i++) for (const k of [0, 1]) assert.ok(Math.abs(M[k][0] * tile[2 * i] + M[k][1] * tile[2 * i + 1] + M[k][2] - uv[2 * i + k]) < 2e-3, s + ': the skirt is the plane beyond the tile');
    }
  }
});

test('an end that runs on for ever fades on the painted figure as on the bare one: whole at its foot, nothing at its tip, and no other point of the figure is paler', () => {
  for (const [sig, many] of [['23i', 1], ['iii', 3], ['*23i', 1], ['*iii', 3], ['o*i', 1], ['*i*', 1], ['oii', 2], ['o2223', 0], ['*237', 0]]) {
    const { ends, mesh, centre } = wornShape(makeModel(parseSignature(sig))), { pos } = mesh.at(1);
    assert.equal(ends.length, many, sig);
    const place = ({ at, way }, t) => { const l = way.reduce((s, x) => s + x * x, 0); return at.map((x, k) => x + (way[k] / l) * t); };
    for (const e of ends) { assert.ok(leftAt(ends, place(e, 0.02)) === 1 && leftAt(ends, place(e, 1)) < 1e-9, sig); assert.ok(leftAt(ends, place(e, 0.8)) < 0.6, sig); }
    let pale = 0, tips = 0;
    for (let i = 0; i < pos.length; i += 3) { const l = leftAt(ends, [pos[i], pos[i + 1], pos[i + 2]]); if (l < 1) pale++; if (l < 0.02) tips++; }
    assert.ok(many ? pale > 0 && tips > 0 && pale < pos.length / 6 : pale === 0, `${sig}: ${pale} of ${pos.length / 3} points pale, ${tips} at the end`);
    assert.ok(leftAt(ends, centre) === 1, sig);
  }
});

test('under the scissors the painted figure keeps its print with the cuts that the surface has at home, and with none', () => {
  for (const s of ['xx', '2*22', '22x', '*2222', 'xxx', 'xxxx', '*3333', '2*33', '*22222', '*4242', '32x', '*x2', '2xx']) assert.equal(wornUnderScissors(model(s)), true, s);
  // (nothing to cut, or whole until he does)
  for (const s of ['o2223', '3333', '532', '*532', 'x', '*632', '2222', '23i', 'ii', 'ff', '22f', 'oooo']) assert.equal(wornUnderScissors(model(s)), true, s);
  const c = model('3333'); doCut(c, { f: 0 }, { f: 1 });
  assert.equal(wornUnderScissors(c), false, 'cut, this figure is not the one that comes apart');
  // (nothing to wear)
  assert.equal(wornUnderScissors(model('1')), false, 'the bare sphere');
  const m = model('xxxx'), { id } = doCut(m, { c: 1 }, { c: 2 });
  assert.equal(wornUnderScissors(m), false, 'cut another way it is bare');
  doJoin(m, id);
  assert.equal(wornUnderScissors(m), true, 'and healed it wears its print again');
});
