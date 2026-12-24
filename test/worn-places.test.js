// A figure that wears its print is a picture of its surface (test/_worn-places.js): the surface whole and once, sewn as the pattern has it, its cone points and its
// mirrors' corners where the figure has them. Asked of the surfaces whose sheet is made for their figure (src/skin-twin.js, skin-ball.js), most of which had none until
// Thu 24 Dec 2026: a mirror whose corners read differently in the two directions, and pillows of many points of a high order. Of every other surface, longer lists by hand.
// His ask of Wed 23 Dec 2026: "o∗642 has no unfolding, so also check the completeness of the unfolding functionality and fill in the cases which are missing."
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, doCut, madeCut, makeModel, parseSignature, setLen, setTw } from '../src/model.js';
import { PAINTED, sheetKeyOf, unfoldKeyOf, wearsPrint, wornShape, wornUnderScissors } from '../src/skin-sheet.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';
import { ROWS, slidesOf } from '../src/skin-map.js';
import { cornersAstray, faultsOf, tipsOf, turnedOver } from './_worn-places.js';
import { apartOn, sewnPairs } from './_skin-helpers.js';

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
const made = new Map();
/** The figure of a surface as it opens, made once for all the tests that look at it. */
function figureOf(name) {
  if (!made.has(name)) made.set(name, wornShape(model(name)));
  return made.get(name);
}
const check = (m, name, shape = wornShape(m)) => {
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
    check(m, name, figureOf(name));
    check(moved(m), name + ' moved');
  }
});

test('and so are the figures of the other kinds that the made sheets lie on', () => {
  for (const name of ['oo', '2345', 'o*', 'o*22', '22*33', '***', 'oof', 'o54f', 'iii', '23i', 'o*i', '333*i']) check(moved(model(name)), name);
  // (corners at infinity far out in the pattern, where digits are lost, and triangles are very flat)
  for (const name of ['24*23ii', '466*33ii', '466*4ii', '*2*3i5i']) check(moved(model(name)), name);
  // (and corners at infinity whose end falls together with a row of the sheet: it had points there a hair apart, which stand in one place, and the triangles between them lay any way round)
  for (const name of ['i*23i', '26*23i', 'oo*23ii']) check(model(name), name);
  check(model('39*239ii*'), '39*239ii*', figureOf('39*239ii*'));
});

test('a horn and a corner\'s open end show the pattern as far as anybody sees it, however large the orders beside them, and end straight across', () => {
  // (by the area that is on no part of the figure, which is as long as the horocycle where the needle ends. In a crown with large orders the pattern\'s needle is far wider than the one of the cell that stands
  //  for it: 5*i3488 had 6 % of its pattern nowhere, 3*i6789 7 %. One end may leave 0.05, and the sheet\'s straight edges a little more)
  for (const [name, ends] of [['iiii', 4], ['iiiiiiii', 8], ['oi', 1], ['3ii', 2], ['22*i', 1], ['2*iii', 3], ['3*i6789', 1], ['5*i3488', 1]]) {
    const m = model(name), shape = figureOf(name), { area, expected } = faultsOf(m, shape);
    assert.ok(expected - area < 0.075 * ends && expected - area > 0, `${name}: ${(expected - area).toFixed(3)} of its ${expected.toFixed(2)} is on no part of the figure`);
    // (cut slantwise, the ring at an end had points of several rows of the needle on it, and so two that stand together had two places)
    for (const [a, b] of sewnPairs(shape, 1e6)) assert.ok(apartOn(m, shape, a, b) < 6e-3, `${name}: points ${a} and ${b} stand together and are ${apartOn(m, shape, a, b).toFixed(3)} apart in the pattern`);
  }
});

test('a tube with corners on both its mirrors is the surface that was typed, and not the one with the lower mirror read backwards', () => {
  for (const name of ['*2*22', '*22*22', '*222*222', '*234*234', '*234*243', '*2i*3i']) {
    const m = model(name);
    assert.equal(wearsPrint(m), PAINTED.H, name);
    check(m, name, figureOf(name));
    check(moved(m), name + ' moved');
  }
});

test('every such figure is turned the same way: seen from outside, the pattern is its mirror image, so that a Twist turns every print alike', () => {
  // (but a plate, whose corners stand on the figure the other way about than a crown\'s on a ball: there both would do, and the corners have their own names)
  for (const name of ['oo', '2345', '***', 'o*642', '**234', 'o**234', 'iii', '7777777']) {
    const { mesh, centre, front } = figureOf(name), { pos, tri } = mesh.at(1), at = (v) => [0, 1, 2].map((k) => pos[3 * v + k] - centre[k]);
    let outward = 0;
    for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [at(tri[t]), at(tri[t + 1]), at(tri[t + 2])]; outward += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
    assert.equal(front, outward > 0 ? 'down' : 'up', name);
  }
});

test('what the figure is made of is told for whoever opens it: the cell stands behind and its mirror images toward the eye, and every mirror is a line along the rim', () => {
  // (a plate of mirrors is seen flat, and both its leaves stand before the eye. A crown whose corners are odd in number has one of them behind, and in its cup the two seams wind a
  // quarter of a turn on, to that and to the side across from it. A mirror with a corner at infinity has a line for each stretch, and its open ends none)
  for (const [name, plate] of [['oo'], ['2345'], ['7777777'], ['46***'], ['o*642'], ['o**234'], ['24*23ii'], ['*2*2'], ['*22*22'], ['*2*234'], ['*234*243'], ['2*234', true], ['2*223i', true]]) {
    const { mesh, rails, radius } = figureOf(name), { pos, tri, piece, cellAt } = mesh.at(1), n = pos.length / 3, sides = [[0, 0], [0, 0]];
    assert.equal(cellAt.length, 3 * n, name + ': three numbers of the cell for a point');
    for (let v = 0; v < n; v++) { const y = pos[3 * v + 1]; if (Math.abs(y) > 0.02 * radius) sides[piece[v] ? 1 : 0][y > 0 ? 1 : 0]++; }
    if (!plate) assert.ok(sides[0][1] < 0.2 * sides[0][0] && sides[1][0] < 0.2 * sides[1][1], `${name}: behind and before the eye ${JSON.stringify(sides)}`);
    // the edges of one triangle alone that lie along the mirrors' lines: they cover those lines, each once
    const alone = new Map(), P = (v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]], apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); if (!alone.delete(key)) alone.set(key, [a, b]); }
    const steps = rails.flatMap(({ points, closed }) => points.slice(1).map((q, i) => [points[i], q]).concat(closed ? [[points[points.length - 1], points[0]]] : []));
    const off = (p) => Math.min(...steps.map(([a, b]) => { const u = b.map((x, k) => x - a[k]), w = p.map((x, k) => x - a[k]), t = Math.max(0, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2 || 1))); return Math.hypot(w[0] - t * u[0], w[1] - t * u[1], w[2] - t * u[2]); }));
    let along = 0, long = 0;
    for (const [a, b] of alone.values()) { const [p, q] = [P(a), P(b)]; if (Math.max(off(p), off(q), off(p.map((x, k) => (x + q[k]) / 2))) < 1e-6 * radius) along += apart(p, q); }
    for (const [a, b] of steps) long += apart(a, b);
    assert.ok(Math.abs(along - long) < 1e-3 * long + 1e-9, `${name}: ${along.toFixed(4)} of the rim along ${long.toFixed(4)} of mirrors`);
  }
});

test('whether a surface wears its print is told without the sheet, and what has no pattern of its own wears none', () => {
  for (const name of ['1', '23']) assert.equal(wearsPrint(model(name)), '', name);
  // (22f has nothing on its front, and no made sheet: skin-open.js tells its place)
  assert.equal(unfoldKeyOf(model('22f')), null);
  assert.equal(wearsPrint(model('22f')), PAINTED.H);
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
    const { kappa, mesh } = figureOf(name), { uv, places } = mesh.at(1);
    assert.ok(places instanceof Float64Array && places.length === (uv.length / 2) * 3, name);
    for (let i = 0; i < uv.length / 2; i += 7) {
      const [x, y, z] = places.subarray(3 * i, 3 * i + 3), k = kappa ? 1 / (1 + z) : 1;
      // (on the hyperboloid to the last digit: how far apart two far places are is told by the difference of numbers a million times as large)
      assert.ok(Math.abs(z * z - kappa * (x * x + y * y) - 1) < (kappa > 0 ? 1e-14 : 1e-9) * z * z, name + ': a point of its plane, or its ball');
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

test('a collar slides by the whole at its cut and not at all at its rim, evenly at the Length that its rows were cut at, and at any other by no more than rows that lean can bear', () => {
  const row = (k) => 1 - ((k / ROWS) * (3 - (k / ROWS) ** 2)) / 2;
  for (const shift of [0.1, 0.6, 1.2, 3.5, 7]) for (const times of [0.3, 0.75, 1, 1.4, 2, 3.5]) {
    const by = slidesOf(shift, 0, times), back = slidesOf(-shift, 0, times), said = `${shift} at ${times} times the Length`;
    assert.ok(Math.abs(by(0) - shift) < 1e-9 && Math.abs(by(1)) < 1e-12, `${said}: ${by(0)} at the cut and ${by(1)} at the rim`);
    let most = 0;
    for (let r = 0.01; r < 1; r += 0.01) {
      assert.ok(by(r) <= by(r - 0.01) + 1e-12, `${said}: less the farther from the cut`);
      assert.ok(Math.abs(back(r) + by(r)) < 1e-12);
      most = Math.max(most, (by(r) - by(r + 1e-6)) / Math.log((r + 1e-6) / r));
    }
    // (how much the rows lean there: skin-map.js, leans)
    if (times > 1) assert.ok(most * (1 - 1 / times ** 2) < 0.61, `${said}: ${most.toFixed(2)} to the unit of the logarithm`);
    // (a slider that is drawn a hair moves every place by a hair)
    const next = slidesOf(shift * (1 + 1e-4), 0, times * (1 + 1e-4));
    for (let r = 0; r <= 1; r += 0.03) assert.ok(Math.abs(next(r) - by(r)) < 6e-4 * shift, `${said}, ${r.toFixed(2)} deep`);
    // (by one share of it on each row and in proportion between two, so that no triangle between two rows changes its size)
    if (times === 1 || shift === 0.1) for (let k = 0; k < ROWS; k++) for (const f of [0, 0.5]) assert.ok(Math.abs(by((k + f) / ROWS) - shift * ((1 - f) * row(k) + f * row(k + 1))) < 1e-9, said);
    // (and on its way to the slider's end every depth goes evenly, or a triangle might go over half-way that is upright at the end, where the sheet is proofed)
    for (const share of [-1, -0.4, 0, 0.2, 0.6]) for (let r = 0; r < 1; r += 0.1) assert.ok(Math.abs(slidesOf(share * shift, shift, times)(r) - share * by(r)) < 1e-12, said);
  }
});

test('at the far end of both sliders the print is drawn out, and no part of it that could be seen is turned over', () => {
  // (a Length of 7 and half a turn. The pattern slides by 1.75 on either side of a cut, and by all of 3.5 where one side is a pair of points of order 2, which has nothing in it: 22*i had 15 % of
  // its figure turned over there, 22*2 16 %, 22*22 12 %)
  for (const [name, most] of [['22*i', 0.002], ['22*2', 0.002], ['22*22', 0.005], ['32*3', 0.001], ['64*2', 0.001], ['33*23', 0.008], ['o*642', 0.008], ['oo33', 0.001], ['7777777', 0.001]]) {
    for (const [len, turn, share] of [[7, 0.5, most], [7, -0.5, most], [5.5, 0.5, most / 2], [7, 0, 0.002]]) {
      const m = model(name);
      for (const c of cutsOf(m)) { setLen(m, c.id, len); setTw(m, c.id, turn); }
      const over = turnedOver(wornShape(m));
      assert.ok(over < share, `${name} at Length ${len} and Twist ${turn}: ${(100 * over).toFixed(2)} % is turned over`);
    }
  }
});

test('a figure keeps its print as far as the sliders go', () => {
  // (two lines that meet at infinity may miss each other in the last digits far out, and a crown's sides be lost where they are a turn away round its neck: at some places of a slider these stood bare)
  for (const [name, ...at] of [['***i', [6, 0.5]], ['o*ii', [7, 0.5]], ['*2i*3i', [0.6, 0], [6, 0.5], [7, 0.5]], ['o*2i4i', [6, 0.5], [7, 0.25]], ['24*23ii', [7, -0.5], [7, 0.25]], ['39*239ii*', [6, -0.5], [7, 0], [7, 0.25]]]) {
    for (const [len, turn] of [...at, [0.6, -0.5], [0.6, 0.5], [7, -0.5], [7, 0.5], [6.93, 0.47], [6.51, -0.33]]) {
      const m = model(name);
      for (const c of cutsOf(m)) { setLen(m, c.id, len); setTw(m, c.id, turn); }
      assert.ok(wornShape(m), `${name} at Length ${len} and Twist ${turn}`);
    }
  }
});

test('under the scissors a surface that opens with them wears its print too', () => {
  for (const name of ['2*234', '**234', '*2*234', '3**222', 'o**234', 'o*642']) {
    const m = model(name);
    assert.equal(wornUnderScissors(m), cutsOf(m).some(madeCut), name);
    if (cutsOf(m).some(madeCut)) check(m, name, figureOf(name));
  }
});

test('each of them opens as itself: an opening is remembered by the sheet that lies on the figure', () => {
  const opened = ['2*234', '2*243', '2*324'].map((name) => { const m = model(name); whole(makeOpen(m)); return openOf(m); });
  assert.ok(opened.every((o) => o && o.n > 0), 'each opens');
  assert.equal(new Set(opened).size, 3, 'and each another');
});
