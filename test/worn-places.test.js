// A figure that wears its print is a picture of its surface (test/_worn-places.js): the surface whole and once, sewn as the pattern has it, its cone points and its
// mirrors' corners where the figure has them. Asked of the surfaces whose sheet is made for their figure (src/skin-twin.js, skin-ball.js), most of which had none until
// Thu 24 Dec 2026: a mirror whose corners read differently in the two directions, and pillows of many points of a high order. Of every other surface, longer lists by hand.
// His ask of Wed 23 Dec 2026: "o∗642 has no unfolding, so also check the completeness of the unfolding functionality and fill in the cases which are missing."
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, doCut, madeCut, makeModel, parseSignature, setLen, setTw } from '../src/model.js';
import { PAINTED, sheetKeyOf, unfoldKeyOf, wearsPrint, wornShape, wornUnderScissors } from '../src/skin-sheet.js';
import { cornersAstray, faultsOf, tipsOf } from './_worn-places.js';

const model = (sig) => makeModel(parseSignature(sig));
/** The first cut 1.3 times as long and the last one twisted by a fifth of a turn; one made by hand round the first two points where the surface has none and has room for it. */
function moved(m) {
  if (!cutsOf(m).length && m.st.pants.length > 1) doCut(m, { f: 0 }, { f: 1 });
  if (!cutsOf(m).length) return m;
  const ids = cutsOf(m).map((c) => c.id), last = ids[ids.length - 1];
  setLen(m, ids[0], m.st.cuts[ids[0]].len * 1.3);
  setTw(m, last, (m.st.cuts[last].tw || 0) + 0.2);
  return m;
}
const check = (m, name) => {
  const shape = wornShape(m);
  assert.ok(shape, `${name} wears its print`);
  assert.deepEqual(faultsOf(m, shape, { tips: tipsOf(shape) }).faults, [], name);
  assert.deepEqual(cornersAstray(m, shape), [], `${name}: every corner wears the one of its own number`);
  return shape;
};

test('a surface that had no figure to wear its print has one, and it is the surface whole and once, sewn as the pattern has it', () => {
  // (a mirror read differently in the two directions: on a ball, a plate and a tube, beside a handle, cone points, another mirror; and pillows of a size)
  for (const name of ['o*642', 'oo*246', '2*234', '3*234', '2*223i', '22*234', '**234', '2**234', '*2*234', 'o**234', '46***', '7777777', '22222222222', '3333333333']) {
    const m = model(name);
    assert.equal(unfoldKeyOf(m) === null, !['22222222222', '3333333333'].includes(name), name);
    assert.equal(wearsPrint(m), PAINTED.H, name);
    check(m, name);
    check(moved(m), name + ' moved');
  }
});

test('and so are the figures of the other kinds that the made sheets lie on', () => {
  for (const name of ['oo', '2345', 'o*', 'o*22', '22*33', '***', 'oof', 'o54f', 'iii', '23i', 'o*i', '333*i']) check(moved(model(name)), name);
  // (corners at infinity far out in the pattern, where digits are lost, and triangles are very flat)
  for (const name of ['24*23ii', '4i*23ii', '39*239ii*', 'oo*34i']) check(moved(model(name)), name);
});

test('a tube with corners on both its mirrors is the surface that was typed, and not the one with the lower mirror read backwards', () => {
  for (const name of ['*2*22', '*22*22', '*222*222', '*234*234', '*234*243', '*2i*3i']) {
    const m = model(name);
    assert.equal(wearsPrint(m), PAINTED.H, name);
    check(m, name);
    check(moved(m), name + ' moved');
  }
});

test('every such figure is turned the same way: seen from outside, the pattern is its mirror image, so that a Twist turns every print alike', () => {
  // (but a plate, whose corners stand on the figure the other way about than a crown\'s on a ball: there both would do, and the corners have their own names)
  for (const name of ['oo', 'o2', '2345', 'o*22', '2*22', '22*33', '***', 'o*642', '**234', 'iii', '7777777']) {
    const { mesh, centre, front } = wornShape(model(name)), { pos, tri } = mesh.at(1), at = (v) => [0, 1, 2].map((k) => pos[3 * v + k] - centre[k]);
    let outward = 0;
    for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [at(tri[t]), at(tri[t + 1]), at(tri[t + 2])]; outward += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
    assert.equal(front, outward > 0 ? 'down' : 'up', name);
  }
});

test('whether a surface wears its print is told without the sheet, and what has nothing on its front wears none', () => {
  for (const name of ['22f', 'ff', '22i', '1']) assert.equal(wearsPrint(model(name)), '', name);
  assert.equal(sheetKeyOf(model('22f')), null);
  // (the key: the unfolding's own where it has one, else one of the signature's, the same whatever the Length)
  assert.equal(sheetKeyOf(model('o33')), unfoldKeyOf(model('o33')));
  assert.equal(sheetKeyOf(model('o*642')), sheetKeyOf(moved(model('o*642'))));
  assert.notEqual(sheetKeyOf(model('o*642')), sheetKeyOf(model('o*246')));
  const names = ['o*246', '7*234', '3*2345', 'oo*2345', '234**', '88888888', '4444444444'], t0 = performance.now();
  for (const name of names) assert.equal(wearsPrint(model(name)), PAINTED.H, name);
  assert.ok(performance.now() - t0 < 50 * names.length, 'and quickly');
});

test('a place is told in full beside its flat picture, in every geometry', () => {
  for (const name of ['o*642', 'o2223', '2222', 'o', '*632', '532', '*432']) {
    const { kappa, mesh } = wornShape(model(name)), { uv, places } = mesh.at(1);
    assert.ok(places instanceof Float64Array && places.length === (uv.length / 2) * 3, name);
    for (let i = 0; i < uv.length / 2; i += 7) {
      const [x, y, z] = places.subarray(3 * i, 3 * i + 3), k = kappa ? 1 / (1 + z) : 1;
      assert.ok(Math.abs(z * z - kappa * (x * x + y * y) - 1) < 1e-9 * z * z, name + ': a point of its plane, or its ball');
      assert.ok(Math.hypot(k * x - uv[2 * i], k * y - uv[2 * i + 1]) < 1e-6, name);
    }
  }
});

test('a Twist or a Length moves the places as smoothly as itself: the way the sheet lies is settled once', () => {
  for (const name of ['o*642', '2*234', '7777777']) {
    const m = model(name);
    if (!cutsOf(m).length) doCut(m, { f: 0 }, { f: 1 });
    const id = cutsOf(m)[0].id, len = m.st.cuts[id].len, tw = m.st.cuts[id].tw || 0, told = () => { const { home, mesh } = wornShape(m), { places } = mesh.at(1); return Float64Array.from({ length: places.length }, (_, i) => { const r = i % 3, p = i - r; return home[3 * r] * places[p] + home[3 * r + 1] * places[p + 1] + home[3 * r + 2] * places[p + 2]; }); };
    // (twice the step, twice the way: were the sheet laid another way at some step, a place would jump)
    for (const go of [(t) => setTw(m, id, tw + 0.3 * t), (t) => setLen(m, id, len * (1 + 0.3 * t))]) {
      go(0);
      let last = told(), most = 0, usual = 0;
      for (let k = 1; k <= 6; k++) {
        go(k / 6);
        const now = told();
        assert.equal(now.length, last.length, name + ': the same points');
        let far = 0;
        for (let i = 0; i < now.length; i += 3) far = Math.max(far, Math.hypot(now[i] - last[i], now[i + 1] - last[i + 1]) / Math.max(now[i + 2], last[i + 2]));
        if (k === 1) usual = far;
        most = Math.max(most, far); last = now;
      }
      assert.ok(most < 1.5 * usual + 1e-9 && most < 1, `${name}: a place moves by ${most.toFixed(3)}, and by ${usual.toFixed(3)} at first`);
      go(0);
    }
  }
});

test('under the scissors a surface that opens with them wears its print too', () => {
  for (const name of ['2*234', '**234', '*2*234', '3**222', 'o**234', 'o*642']) {
    const m = model(name);
    assert.equal(wornUnderScissors(m), cutsOf(m).some(madeCut), name);
    if (cutsOf(m).some(madeCut)) check(m, name);
  }
});
