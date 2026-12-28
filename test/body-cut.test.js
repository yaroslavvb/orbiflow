// The closed body of a surface, whatever its model is cut by: its points' places, its cuts, its pieces, the loop about two ends (body-map.js, body-cut.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, dist, inv, mdot, mul, triArea } from '../src/hyp.js';
import { decode, doCut, doJoin, endTokens, makeModel, preview, setLen, setTw } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { areaOfState } from '../src/tree.js';
import { likeCut } from '../src/body-chain.js';
import { closedBody } from '../src/body-mesh.js';
import { bodyAfter, bodyFor, createTiles, fits, inHexagons, isJoint, placesOf, standOn } from '../src/body-map.js';
import { cutBody, endAt, hitOn, loopOn, namesOn, numbersOn, shownCuts, spreadOf, standAt } from '../src/body-cut.js';
import { dressed } from '../src/body-print.js';
import { skinInk, skinPrint } from '../src/skin-print.js';

const SYSTOLE = '3.93594624883_0.375';
const HIS = 'k=oo&p=Abc.acB&c=2_0_1_o0/2_-0.11_2_o1/4.78619_0_3';
const BOLZA = 'k=oo&p=aAc.cbB&c=3.057141838962_0_1_o0/3.057141838962_0_2_o1/4.896904895356_0_0';
const KLEIN = `k=ooo&p=adC.beA.cfB.def&c=${SYSTOLE}_1_o0/${SYSTOLE}_2_o1/${SYSTOLE}_3_o2/${SYSTOLE}_4/${SYSTOLE}_5/${SYSTOLE}_6`;
// (four pairs of pants hang together in five ways: as ooo opens, as Klein's, and with one, with two and with no handle's own pair of pants)
const ONE = 'k=ooo&p=cCd.Abe.aef.dfB&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/3.6_0_0/7.1315_0_4/6.04712_0_0';
const TWO = 'k=ooo&p=cCd.bBe.Aef.afd&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/3.6_0_0/3.6_0_7/6.04712_0_0';
const NONE = 'k=ooo&p=Bcd.bde.Caf.efA&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/7.1315_0_6/6.04712_0_0/7.1315_0_7';

const kept = new Map(), opened = new Map();
/** { m, B }: the model of an address and its body, made once. */
const at = (address) => { if (!kept.has(address)) kept.set(address, (() => { const m = decode(address); return { m, B: bodyFor(m) }; })()); return kept.get(address); };
/** That body opened along the cuts of its model, made once too. */
const cutAt = (address) => { if (!opened.has(address)) { const { m, B } = at(address); opened.set(address, cutBody(B, m)); } return opened.get(address); };
const p3 = (A, i) => A.subarray(3 * i, 3 * i + 3), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const places = (B, m, whole = false) => placesOf(B, m, { places: new Float64Array(3 * B.n), whole }).places;

/** The areas of the triangles as they lie in the pattern, each told in its own hexagon (a back one from behind): their sum, and how many are turned over. */
function areas(B, m) {
  const Q = inHexagons(B, m);
  let sum = 0, turned = 0, worst = 0;
  for (let j = 0; j < B.triTile.length; j++) { const a = (B.tiles.list[B.triTile[j]].par ? -1 : 1) * triArea(p3(Q, B.tri[3 * j]), p3(Q, B.tri[3 * j + 1]), p3(Q, B.tri[3 * j + 2])); sum += a; if (!(a > -1e-13)) { turned++; worst = Math.min(worst, a); } }
  return { sum, turned, worst };
}

/** How many edges of the closed body are not met once from either side: its cracks. (An edge between two copies of one point is none.) */
function cracks({ tri, twin }) {
  const met = new Map();
  for (let j = 0; j < tri.length; j++) { const a = twin[tri[j]], b = twin[tri[j % 3 === 2 ? j - 2 : j + 1]], key = a < b ? a * 4194304 + b : b * 4194304 + a; if (a !== b) met.set(key, (met.get(key) || 0) + (a < b ? 1 : -1)); }
  return [...met.values()].filter(Boolean).length;
}

/** How far the copies of each point of the body are from being one place of the pattern: every motion of the pattern is tried that could carry one to another. */
function apart(B, m, P) {
  const tiles = createTiles(m.geo, B.tiles.list[0].y, B.tiles.list[0].par, B.tiles.list[0].M);
  let worst = 0, copies = 0, t = 0;
  for (let i = 0; i < B.n; i++) {
    const r = B.twin[i];
    if (r === i) continue;
    copies++;
    const a = tiles.find(p3(P, r), t), { y, par, M } = tiles.list[a], q = apply(inv(M), p3(P, i === r ? i : r)), b = t = tiles.find(p3(P, i), t);
    let near = Infinity;
    const seen = new Set([b]), todo = [b];
    for (let k = 0; k < todo.length && k < 40 && near > 1e-7; k++) {
      const x = tiles.list[todo[k]];
      if (x.y === y && x.par === par) near = Math.min(near, dist(apply(x.M, q), p3(P, i)));
      for (const { id } of tiles.next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
    }
    worst = Math.max(worst, near);
  }
  return { worst, copies };
}

test('the pattern a surface opens with, cut as the model is: its own cuts cost nothing, and his keep their names', () => {
  for (const sig of ['oo', 'ooo', 'oooo', 'o2', 'o33']) { const home = makeModel(parseSignature(sig)), r = likeCut(home, home); assert.ok(r && r.cost < 1e-9, sig); for (const [k, v] of r.ends) assert.equal(k, v); }
  const m = decode(HIS), r = likeCut(closedBody(m).home, m);
  assert.ok(Math.abs(r.st.cuts[3].len - 4.7862) < 1e-3 && Math.abs(r.st.cuts[2].tw) < 1e-9 && r.cost < 0.05);
  for (const [k, v] of r.ends) assert.equal(k, v);
});

test('an address has the same reference whatever was asked before it', () => {
  // (the same four curves in another order: there the page refuses the last of them, "the shape is too stretched")
  const first = decode('k=ooo&p=cbd.ACe.edf.afB&c=2_-0.49199_1_o0/2_-0.41708_2_o1/2_0.22038_3_o2/8.66317_-0.0144_4/7.92056_-0.06988_5/9.4757_0.14647_0');
  const then = decode('k=ooo&p=CBd.ace.edf.Afb&c=2.05034_0.01166_1_o0/1.92094_0.12802_2_o1/2_0.19723_3_o2/8.43858_-0.04165_5/9.40605_-0.10297_6/7.65636_-0.00647_0');
  /** The home of ooo, as it is before anything was asked of it. */
  const fresh = () => { const { home } = closedBody(then); return { ...home, st: { ...home.st } }; };
  const alone = likeCut(fresh(), then), home = fresh();
  assert.ok(likeCut(home, first));
  const after = likeCut(home, then);
  assert.ok(alone && after && alone.cost === after.cost);
  assert.deepEqual([...after.ends], [...alone.ends]);
});

test('the places are those of the pattern: one place for every point of the body, all areas whole, no triangle turned over', () => {
  for (const address of ['k=oo', HIS, BOLZA, 'k=ooo', ONE, TWO, NONE, KLEIN]) {
    const { m, B } = at(address), P = places(B, m), { sum, turned, worst } = areas(B, m), { worst: off, copies } = apart(B, m, P);
    assert.equal(turned, 0, `${address}: ${turned} triangles are turned over, the worst by ${worst}`);
    assert.ok(Math.abs(sum - areaOfState(m.st)) < 1e-6, `${address}: the area is ${sum}`);
    assert.ok(copies > 100 && off < 1e-6, `${address}: the copies of a point are ${off} apart`);
    assert.equal(cracks(B), 0, `${address}: the body has cracks`);
    assert.equal(cracks(cutAt(address)), 0, `${address}: the body with its cuffs has cracks`);
  }
});

test('with every cut twisted at once a point of the body still has one place in the pattern, over the seams and the cuts too', () => {
  for (const [address, twists] of [['k=oo', [0.37, -0.42, 0.29]], [HIS, [0.5, 0.21, -0.38]], ['k=ooo', [0.49, -0.44, 0.12, -0.47, 0.33, 0.17]]]) {
    const { B } = at(address), m = decode(address);
    Object.keys(m.st.cuts).forEach((c, k) => setTw(m, c, twists[k]));
    const { worst } = apart(B, m, places(B, m));
    assert.ok(worst < 1e-6, `${address}: the copies of a point are ${worst} apart`);
  }
});

test('the painted figures have a body too', () => {
  for (const address of ['k=o2', 'k=o33', 'k=o222', 'k=22222']) {
    const { m, B } = at(address), { sum, turned } = areas(B, m);
    assert.ok(!B.base.smooth && turned === 0 && cracks(B) === 0 && Math.abs(sum - areaOfState(m.st)) < 1e-6, `${address}: ${turned} turned, area ${sum}`);
  }
  // and after every cut that he may make on one. (A pair of pants with two cone points of order 2 is squeezed to a segment, and holds nothing)
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) {
    const { B } = at('k=22222'), m = decode('k=22222'), before = { ...m }, tok = endTokens(m);
    doCut(m, tok.end(String(a)), tok.end(String(b)));
    const A = bodyAfter(B, before, m), { sum, turned } = areas(A, m), C = cutBody(A, m);
    assert.ok(fits(A, m) && turned === 0 && cracks(A) === 0 && cracks(C) === 0 && C.open.pieces.length === 2 && Math.abs(sum - areaOfState(m.st)) < 1e-6, `22222 cut about ${a} and ${b}: ${turned} turned, area ${sum}`);
  }
  // (a surface that is nothing but funnels has none. Mirrors with corners: body-crown.test.js)
  assert.equal(bodyFor(makeModel(parseSignature('ff'))), null);
});

test('the reference itself is not moved, and plain oo and ooo are their own reference', () => {
  for (const address of ['k=oo', HIS, 'k=ooo', KLEIN]) {
    const { B } = at(address), P = places(B, B.ref, true);
    let off = 0;
    for (let i = 0; i < B.n; i++) off = Math.max(off, dist(p3(P, i), p3(B.P, i)));
    assert.ok(off < 1e-7, `${address}: moved by ${off}`);
  }
  // (and so is Klein's, which is far from the pattern that ooo opens with: a slider moves the print from where it lies, and not from there. His is near its own)
  for (const [address, own] of [['k=oo', true], ['k=ooo', true], [KLEIN, true], [HIS, false]]) {
    const { m, B } = at(address);
    assert.equal(Object.entries(m.st.cuts).every(([c, x]) => Math.abs(x.len - B.ref.st.cuts[c].len) < 1e-9 && Math.abs(x.tw - B.ref.st.cuts[c].tw) < 1e-9), own, address);
  }
});

test('the cuts: closed lines of the mesh, each on its own axis, with as many pieces as he sees', () => {
  for (const [address, cuts, pieces] of [['k=oo', 2, 1], [HIS, 3, 2], [KLEIN, 6, 4], ['k=ooo', 3, 1], [ONE, 4, 2], [NONE, 5, 3]]) {
    const { m } = at(address), C = cutAt(address), P = places(C, m, true), edges = new Set();
    assert.equal(shownCuts(m.st).length, cuts, address);
    assert.equal(C.open.pieces.length, pieces, address);
    for (let j = 0; j < C.tri.length; j++) { const a = C.twin[C.tri[j]], b = C.twin[C.tri[j % 3 === 2 ? j - 2 : j + 1]]; edges.add(a < b ? a + ',' + b : b + ',' + a); }
    for (const side of C.sides) {
      const { rim } = side, { M } = C.tiles.list[0], H = m.geo.hex[side.y];
      assert.ok(rim.length > 24 && new Set(rim.map((i) => C.twin[i])).size === rim.length, address);
      assert.deepEqual(rim.map((i) => C.twin[i]), C.sides[side.other].rim.map((i) => C.twin[i]));
      // it is closed, point by point an edge of the mesh
      rim.forEach((i, k) => { const a = C.twin[i], b = C.twin[rim[(k + 1) % rim.length]]; assert.ok(edges.has(a < b ? a + ',' + b : b + ',' + a), `${address}: the rim of cut ${side.c} is broken`); });
      // each of its points lies on the axis of the cut, where the model's own pattern has it, and once round it is as long as the cut
      const tiles = createTiles(m.geo, C.tiles.list[0].y, C.tiles.list[0].par, M), K = inv(H.end[side.i].K), len = m.st.cuts[side.c].len, along = [];
      let t = 0, off = 0;
      for (const i of rim) {
        const p = p3(P, i), around = [t = tiles.find(p, t)];
        for (let k = 0; k < 8; k++) if (around[k] !== undefined) for (const { id } of tiles.next(around[k])) if (!around.includes(id)) around.push(id);
        let least = Infinity, s = 0;
        for (const id of around) { const x = tiles.list[id]; if (x.y !== side.y) continue; const q = apply(inv(x.M), p), h = Math.abs(Math.asinh(mdot(q, H.end[side.i].n))), z = apply(K, q), u = Math.atanh(z[0] / z[2]) * (x.par ? -1 : 1); if (h < least - 1e-9 && Math.abs(u) < 0.51 * len) { least = h; s = u; } }
        off = Math.max(off, least); along.push(s);
      }
      assert.ok(off < 1e-6, `${address}: cut ${side.c} is ${off} from its axis`);
      const steps = along.map((s, k) => { const d = along[(k + 1) % along.length] - s; return d - len * Math.round(d / len); }), sum = Math.abs(steps.reduce((a, b) => a + b, 0));
      assert.ok(Math.abs(sum - len) < 1e-6 && steps.every((d) => Math.sign(d) === Math.sign(steps[0])), `${address}: once round cut ${side.c} is ${sum} and not ${len}`);
    }
  }
});

test('a slider of Length or Twist moves the print by small steps, and turns no triangle over', () => {
  for (const [address, only] of [['k=oo'], [HIS], ['k=ooo', [1, 4]], [ONE, [4, 5, 6]]]) {
    const { B } = at(address), m = decode(address);
    for (const c of only || Object.keys(m.st.cuts)) {
      if (!isJoint(m.st.cuts[c])) continue;
      const { len, tw } = m.st.cuts[c];
      for (const [set, values, step, back] of [[setLen, [0.7, 0.85, 1.2, 1.5].map((x) => x * len), 0.01 * len, len], [setTw, [-0.5, -0.25, 0.25, 0.49], 0.01, tw]]) {
        for (const v of values) {
          set(m, c, v + step);
          // (where each lies in its own hexagon: what of the print it shows, wherever the hexagon stands)
          const next = inHexagons(B, m).slice();
          set(m, c, v);
          const now = inHexagons(B, m), { sum, turned, worst } = areas(B, m);
          assert.equal(turned, 0, `${address}, cut ${c} at ${v}: ${turned} turned over, the worst by ${worst}`);
          assert.ok(Math.abs(sum - areaOfState(m.st)) < 1e-6);
          // a hundredth of the cut's length on, or round, no point has slid over the print by more than four times that: none has jumped
          let far = 0;
          for (let i = 0; i < B.n; i++) far = Math.max(far, dist(p3(next, i), p3(now, i)));
          assert.ok(far < 0.04 * len, `${address}, cut ${c} at ${v}: a point slid by ${far}`);
        }
        set(m, c, back);
      }
    }
  }
});

/** The triangle of the body that the spot x lies on: { v: its corners, w: their shares of it, far: how far it is from there }. */
function underOf({ X, tri }, x) {
  let best = null;
  for (let j = 0; j < tri.length; j += 3) {
    if (Math.abs(X[3 * tri[j]] - x[0]) > 0.3 || Math.abs(X[3 * tri[j] + 1] - x[1]) > 0.3) continue;
    const v = [tri[j], tri[j + 1], tri[j + 2]], [a, b, c] = v.map((i) => p3(X, i)), g = [0, 1, 2].map((k) => b[k] - a[k]), h = [0, 1, 2].map((k) => c[k] - a[k]), d = [0, 1, 2].map((k) => x[k] - a[k]);
    const gg = dot(g, g), gh = dot(g, h), hh = dot(h, h), all = gg * hh - gh * gh;
    if (!(all > 1e-12 * gg * hh)) continue;
    const s = (dot(d, g) * hh - dot(d, h) * gh) / all, t = (dot(d, h) * gg - dot(d, g) * gh) / all, w = [1 - s - t, s, t];
    if (Math.min(...w) < -1e-6) continue;
    const far = Math.hypot(...[0, 1, 2].map((k) => d[k] - s * g[k] - t * h[k]));
    if (!best || far < best.far) best = { v, w, far };
  }
  return best;
}
/** The place that a flat triangle has at the shares w of its corners v. */
const between = (P, { v, w }) => { const p = [0, 1, 2].map((k) => v.reduce((s, i, q) => s + w[q] * P[3 * i + k], 0)), l = Math.sqrt(-mdot(p, p)); return p.map((x) => x / l); };

test('after a cut of his own every point keeps the place it has: nothing moves', () => {
  // three cuts one after another, with sliders between them and the last cut joined again: as he would
  const m = makeModel(parseSignature('oo')), name = (x) => endTokens(m).end(x);
  let B = bodyFor(m), last = null;
  for (const [sliders, a, b] of [[() => { setTw(m, 2, -0.11); setLen(m, 1, 2.6); }, 'A', 'b'], [() => setTw(m, last, 0.3), 'A', 'B'], [() => { setTw(m, last, -0.45); setLen(m, 2, 1.7); }, 'A', 'a']]) {
    sliders();
    if (last) doJoin(m, last);
    const was = placesOf(B, m, { places: new Float64Array(3 * B.n) }), before = { ...m }, { view } = m.st;
    last = doCut(m, name(a), name(b)).id;
    assert.ok(!fits(B, m));
    const A = bodyAfter(B, before, m), now = placesOf(A, m, { places: new Float64Array(3 * A.n) });
    assert.ok(fits(A, m));
    // both are told in the picture, which the page's Cut leaves alone, and there each in the hexagon that holds it. (A point is where the last cut had drawn it to,
    // but for those that this one's line and the lines beside it have drawn on: those lie on one of the triangles there were, and that has a place there too, but for the bend that a flat triangle misses)
    const spot = (X, i) => `${X[3 * i]},${X[3 * i + 1]},${X[3 * i + 2]}`, had = new Map(Array.from({ length: B.n }, (_, i) => [spot(B.X, i), i]));
    const first = A.tiles.list[0], tiles = createTiles(m.geo, first.y, first.par, first.M), back = mul(inv(mul(m.st.view, now.home)), mul(view, was.home));
    /** The place p in the hexagon that holds it, and in those beside it if it is on their side: [[the hexagon, the place there]]. */
    const held = (p) => { const t = tiles.find(p), out = []; for (const id of [t, ...tiles.next(t).map((x) => x.id)]) if (tiles.beyond(id, p) < 1e-6) { const { y, par, M } = tiles.list[id]; out.push([2 * y + par, apply(inv(M), p)]); } return out; };
    let worst = 0, many = 0, all = 0, bent = 0, off = 0;
    for (let i = 0; i < A.base.n; i += 7) {
      all++;
      const o = had.get(spot(A.X, i)), on = o === undefined ? underOf(B, p3(A.X, i)) : null;
      if (o !== undefined) many++; else off = Math.max(off, on.far);
      const p = held(apply(back, on ? between(was.places, on) : p3(was.places, o))), q = held(p3(now.places, i));
      let near = Infinity;
      for (const [k, x] of p) for (const [l, y] of q) if (k === l) near = Math.min(near, dist(x, y));
      if (on) bent = Math.max(bent, near); else worst = Math.max(worst, near);
    }
    assert.ok(many > 0.8 * all && worst < 1e-7, `${a}${b}: moved by ${worst}, ${many} points of ${all}`);
    // (one or two of these 16,000 lie a hair off it, by 1.5e-5, where a line comes to a sewn edge elsewhere on either side of it: with every point looked at, and not each seventh, the bodies of before Mon 28 Dec 2026 have the same ones)
    assert.ok(off < 2e-5 && bent < 0.01, `${a}${b}: ${all - many} points were drawn on, off the shape by ${off}, over the print by ${bent}`);
    const { sum, turned } = areas(A, m);
    assert.ok(!A.afresh && turned === 0 && cracks(A) === 0 && Math.abs(sum - areaOfState(m.st)) < 1e-6, `${a}${b}: ${turned} turned, ${cracks(A)} cracks, area ${sum}`);
    B = A;
  }
});

test('a cut 7 long may be twisted by nearly half a turn before the next: the body is carried on; and where it cannot be, it says so', () => {
  const start = () => { const m = makeModel(parseSignature('ooo')); return { m, B: bodyFor(m) }; }, press = (at, a, b) => { const { m } = at, before = { ...m }, tok = endTokens(m), { id } = doCut(m, tok.end(a), tok.end(b)); at.B = bodyAfter(at.B, before, m); return id; };
  const whole = ({ m, B }) => { const { sum } = areas(B, m); return fits(B, m) && cracks(B) === 0 && Math.abs(sum - areaOfState(m.st)) < 1e-6; };
  const one = start(), id = press(one, 'A', 'b');
  setTw(one.m, id, 0.45);
  doJoin(one.m, id);
  press(one, 'a', 'B');
  assert.ok(!one.B.afresh && whole(one));
  // (three hidden cuts twisted that he has no sliders for, two of them 7 and 9 long, the print would be folded over a fiftieth of itself)
  const two = start();
  setLen(two.m, 1, 1.748); setTw(two.m, 5, -0.16);
  doJoin(two.m, press(two, 'B', 'c'));
  for (const [c, tw] of [[1, -0.38], [3, -0.31], [7, 0.35], [8, 0.28]]) setTw(two.m, c, tw);
  press(two, 'b', 'c');
  assert.ok(two.B.afresh && whole(two));
});

test('a cut that stays lies where it lay, though its Length was moved before the next; and no rim has teeth', () => {
  const rimOf = (C, c) => C.sides.find((x) => x.c === Number(c) && x.s === 0).rim.map((i) => p3(C.X, i));
  /** The sharpest corner of a closed curve, in degrees. */
  const sharpest = (rim) => { const n = rim.length, ways = rim.map((p, k) => { const v = [0, 1, 2].map((q) => rim[(k + 1) % n][q] - p[q]), l = Math.hypot(...v); return v.map((x) => x / l); }); return Math.max(...ways.map((v, k) => { const w = ways[(k + 1) % n]; return (180 / Math.PI) * Math.acos(Math.min(1, v[0] * w[0] + v[1] * w[1] + v[2] * w[2])); })); };
  const m = makeModel(parseSignature('ooo')), press = (B, a, b) => { const before = { ...m }, tok = endTokens(m), { id } = doCut(m, tok.end(a), tok.end(b)); return { id, B: bodyAfter(B, before, m) }; };
  const one = press(bodyFor(m), 'A', 'b'), was = rimOf(cutBody(one.B, m), one.id);
  // (its two sides are stretched differently by that: told by the pattern alone, the line would cross every edge of the mesh a hair from where it did)
  setLen(m, one.id, 4.5); setTw(m, one.id, 0.2);
  const two = press(one.B, 'c', 'C'), C = cutBody(two.B, m), now = new Set(rimOf(C, one.id).map((p) => p.join())), { sum, turned } = areas(two.B, m);
  assert.ok(!two.B.afresh && was.every((p) => now.has(p.join())), 'the first cut has moved on the body');
  assert.ok(turned === 0 && cracks(two.B) === 0 && Math.abs(sum - areaOfState(m.st)) < 1e-6);
  for (const { c } of C.sides) assert.ok(sharpest(rimOf(C, c)) < 20, `cut ${c} after two: ${sharpest(rimOf(C, c))}`);
  for (const address of ['k=oo', HIS, 'k=ooo', ONE, TWO, NONE, KLEIN]) { const D = cutAt(address); for (const { c } of D.sides) assert.ok(sharpest(rimOf(D, c)) < 20, `${address}, cut ${c}: ${sharpest(rimOf(D, c))}`); }
});

test('three cuts 7 to 9 long have a body, though the page tells their lengths only to a thousandth there', () => {
  const m = decode('k=ooo&p=CBd.Ace.edf.afb&c=2_-0.16813_1_o0/2_0.32212_2_o1/1.79418_-0.17237_3_o2/8.8511_-0.03316_0/7.81855_-0.03656_6/6.87389_0.1232_0'), B = bodyFor(m);
  const { sum, turned } = areas(B, m);
  assert.ok(fits(B, m) && cracks(B) === 0 && turned < 0.002 * B.triTile.length && Math.abs(sum - areaOfState(m.st)) < 1e-3, `${turned} turned, area ${sum}`);
});

test('the pieces stand apart by an even gap, and closed they are the body', () => {
  for (const [address, cuts] of [[HIS, [1, 2, 3]], ['k=oo', [1, 2]], [KLEIN, [1, 2, 3, 4, 5, 6]], [ONE, [1, 2, 3, 5]]]) {
    const C = cutAt(address), shut = standAt(C, C.open, 0, new Float64Array(3 * C.n)), open = standAt(C, C.open, 1, new Float64Array(3 * C.n));
    assert.ok(shut.every((x, i) => x === C.X[i]));
    for (const c of cuts) {
      // (point by point the one rim stands over the other, as far from it everywhere, measured square to the curve: also where the cut is no plane curve, and goes in at one hole of the body and out at another)
      const [a, b] = C.sides.filter((x) => x.c === c), n = a.rim.length, wide = a.rim.map((i, k) => { const d = sub(p3(open, b.rim[k]), p3(open, i)), t = sub(p3(C.X, a.rim[(k + 1) % n]), p3(C.X, a.rim[(k + n - 1) % n])); return Math.sqrt(dot(d, d) - dot(d, t) ** 2 / dot(t, t)); }), off = Math.max(...wide.map((w) => Math.abs(w - C.open.gap)));
      assert.ok(Math.abs(C.open.gap - 0.12 * C.base.size) < 1e-9 && off < 0.02 * C.open.gap, `${address}: cut ${c} opens unevenly, by ${off}`);
    }
    // the two sides of every other edge stay together
    const spots = new Map(), rims = new Set(C.sides.flatMap((s) => s.rim.map((i) => C.twin[i])));
    let off = 0;
    for (const i of C.tri) {
      const key = C.twin[i] + ':' + C.open.pieceOf[C.tiles.list[C.tile[i]].y], o = spots.get(key);
      if (o === undefined) spots.set(key, i); else if (!rims.has(C.twin[i])) for (let q = 0; q < 3; q++) off = Math.max(off, Math.abs(C.open.D[3 * i + q] - C.open.D[3 * o + q]));
    }
    assert.ok(off < 1e-6, `${address}: the two sides of an edge part by ${off}`);
    // with the last cut shut again it stands as it would without it
    const fewer = spreadOf(C, { cuts: cuts.slice(0, -1) });
    for (const s of C.sides.filter((x) => x.c === cuts.at(-1) && x.s === 0)) s.rim.forEach((i, k) => { const o = C.sides[s.other].rim[k]; for (let q = 0; q < 3; q++) assert.ok(Math.abs(fewer.D[3 * i + q] - fewer.D[3 * o + q]) < 1e-9); });
  }
});

/** How long a loop is by its points: each step is within one triangle, and is told in that triangle's own hexagon. */
function roundOf(B, m, L) {
  const Q = inHexagons(B, m), n = L.tri.length, place = (j, w) => { const p = [0, 1, 2].map((d) => w.reduce((s, x, k) => s + x * Q[3 * B.tri[3 * j + k] + d], 0)), l = Math.sqrt(-mdot(p, p)); return p.map((x) => x / l); };
  let all = 0;
  for (let k = 0; k < n; k++) {
    const j = L.tri[k], o = (k + 1) % n, x = p3(L.x, o), [a, b, c] = [0, 1, 2].map((q) => p3(B.X, B.tri[3 * j + q]));
    // (the shares of this triangle's corners in the next point, which is on a side of it)
    let least = Infinity, w = null;
    [[a, b], [b, c], [c, a]].forEach(([p, q], e) => { const d = [0, 1, 2].map((i) => q[i] - p[i]), t = Math.max(0, Math.min(1, d.reduce((s, v, i) => s + v * (x[i] - p[i]), 0) / d.reduce((s, v) => s + v * v, 0))), far = Math.hypot(...d.map((v, i) => p[i] + t * v - x[i])); if (far < least) { least = far; w = [0, 0, 0]; w[e] = 1 - t; w[(e + 1) % 3] = t; } });
    const longest = Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(...[0, 1, 2].map((i) => q[i] - p[i]))));
    assert.ok(least < 1e-6 && Math.hypot(...[0, 1, 2].map((q) => L.x[3 * k + q] - x[q])) < longest + 1e-6, `torn at ${k}`);
    all += dist(place(j, [...p3(L.at, k)]), place(j, w));
  }
  return all;
}

test('the loop is found for every two ends that he may choose, whatever the sliders are, and whatever he has cut before', () => {
  // (with several Twists far round at once a cut 7 long and more has a triangle turned over here and there, where the loop goes back by its width. A curve that is not shown has no slider)
  // (and with a cut about c and B made and joined again, and one about b and A, the hidden pairs of pants of ooo are others, some of them far from the first; `stays`: cuts 8.59 and 9.16 long that are not joined)
  for (const [address, twists, most, made = [], stays = 0] of [['k=oo', [0.31, -0.2, 0.44], 1e-6], ['k=ooo', [-0.4, 0.27, 0.5, 0.36, -0.29, 0.18], 1e-6], [ONE, [0.5, -0.5, 0.5, -0.5], 1e-4], ['k=ooo', [], 1e-6, ['cB', 'bA']], ['k=ooo', [0.5, 0.5, -0.5, 0.5], 1e-3, ['ab'], 8.5], ['k=ooo', [0.5, -0.5, 0.5, -0.5], 1e-3, ['aB'], 9], ['k=o222', [0.3, -0.45, 0.2], 1e-6]]) {
    const m = decode(address);
    let { B } = at(address);
    for (const [a, b] of made) { const before = { ...m }, { id } = doCut(m, endTokens(m).end(a), endTokens(m).end(b)); B = bodyAfter(B, before, m); if (stays) assert.ok(m.st.cuts[id].len > stays); else doJoin(m, id); }
    const tok = endTokens(m), ends = [...'AaBbCc012'].flatMap((x) => { try { return [tok.end(x) || []].flat(); } catch { return []; } });
    const sliders = address === ONE || stays ? shownCuts(m.st) : Object.keys(m.st.cuts);
    twists.forEach((tw, k) => setTw(m, sliders[k], tw));
    let many = 0;
    for (const a of ends) for (const b of ends) {
      if (a === b || !preview(m, a, b).ok) continue;
      const L = loopOn(B, m, [a, b]), round = L && roundOf(B, m, L);
      many++;
      assert.ok(L && Math.abs(round - L.len) < most, `${address}: ${round} long and not ${L && L.len}`);
    }
    assert.ok(many >= 10, `${address}: ${many} loops`);
  }
});

test('the loop about two ends is the curve his Cut cuts along', () => {
  for (const [address, a, b] of [['k=oo', 'A', 'b'], ['k=oo', 'a', 'b'], ['k=ooo', 'A', 'b'], ['k=ooo', 'a', 'C']]) {
    const { B } = at(address), m = decode(address), tok = endTokens(m), ends = [tok.end(a), tok.end(b)], L = loopOn(B, m, ends), want = preview(m, ...ends);
    assert.ok(L && want.ok && Math.abs(L.len - want.len) < 1e-9, `${address} ${a}${b}: ${L && L.len} and not ${want.len}`);
    const n = L.tri.length;
    // closed: from each point to the next it is in one triangle, the last goes on to the first, and all of it is as long as the cut will be
    assert.ok(Math.abs(roundOf(B, m, L) - L.len) < 1e-6, `${address} ${a}${b}: ${roundOf(B, m, L)} long and not ${L.len}`);
    // and the rim of the cut, once he has made it, is that curve
    const before = { ...m }, { id } = doCut(m, ...ends), C = cutBody(bodyAfter(B, before, m), m), rim = C.sides.find((s) => s.c === Number(id)).rim.map((i) => p3(C.X, i));
    let far = 0;
    for (let k = 0; k < n; k++) {
      let near = Infinity;
      rim.forEach((p, j) => { const q = rim[(j + 1) % rim.length], d = [0, 1, 2].map((i) => q[i] - p[i]), e = [0, 1, 2].map((i) => L.x[3 * k + i] - p[i]), t = Math.max(0, Math.min(1, (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2))); near = Math.min(near, Math.hypot(...[0, 1, 2].map((i) => e[i] - t * d[i]))); });
      far = Math.max(far, near);
    }
    assert.ok(far < 1e-3, `${address} ${a}${b}: the cut is ${far} from the loop`);
  }
});

test('names, numbers, and what is under a finger', () => {
  const C = cutAt(HIS), names = namesOn(C), numbers = numbersOn(C), { eye } = C.base;
  assert.deepEqual(names.map((x) => x.key + (x.key.length > 2 ? '' : x.s)).sort(), ['c1+', 'c1-', 'c2+', 'c2-', 'c30', 'c31']);
  assert.deepEqual(numbers.map((x) => x.c), [1, 2, 3]);
  for (const { points } of numbers) assert.equal(C.twin[points[0]], C.twin[points[1]]);
  // a ray from the eye through a number's place, a little to the side of the gap, meets the cuff of that cut
  const stand = standAt(C, C.open, 1, new Float64Array(3 * C.n));
  for (const side of C.sides) {
    const j = side.from + 3, x = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + stand[3 * C.tri[3 * j + q] + k] / 3, 0)), n = p3(C.N, C.tri[3 * j]), hit = hitOn(C, stand, x.map((v, k) => v + 0.05 * n[k]), Array.from(n, (v) => -v));
    assert.ok(hit && C.band[hit.tri] === C.sides.indexOf(side));
    const e = endAt(C, hit.tri, hit.at);
    assert.equal(e.key, side.key); assert.equal(e.s, side.s); assert.equal(e.piece, C.open.pieceOf[side.y]);
  }
  assert.ok(Math.abs(Math.hypot(...eye) - 1) < 1e-9);
  // (a curve between two pairs of pants that is not shown has neither name nor number)
  const D = cutAt('k=oo');
  assert.deepEqual(namesOn(D).map((x) => x.key).sort(), ['c1+', 'c1-', 'c2+', 'c2-']);
  assert.deepEqual(numbersOn(D).map((x) => x.c), [1, 2]);
});

test('dressed in the Quotient or in the Pants it shows the print that lies there, with a Twist too', () => {
  for (const [address, twists] of [['k=oo', [0.31, -0.42, 0.5]], [HIS, [0.1, -0.37, 0.25]], [KLEIN, null], ['k=o33', [0.4, -0.2]]]) {
    const m = decode(address), C = cutAt(address);
    if (twists) Object.keys(m.st.cuts).forEach((c, k) => setTw(m, c, twists[k]));
    // its triangles stand hexagon by hexagon, those that wear the print first
    assert.equal(C.hexagons.reduce((from, x) => { assert.equal(x.from, from); assert.equal(x.side < 0, from < C.print); return from + x.count; }, 0), C.triTile.length);
    const { at: stand, home } = standOn(C, m);
    for (const kind of ['quotient', 'pants']) {
      const rule = skinPrint(m, kind), { tri, places, parts, cuffs } = dressed(C, m, rule), hues = new Set();
      let all = 0, other = 0;
      [...parts, ...cuffs].forEach(({ part, first, count, start }, k) => {
        const M = mul(home, stand(C.hexagons[k].tile));
        for (let i = first; i < first + count; i += 21) {
          const sum = [0, 1, 2].map((q) => [0, 1, 2].reduce((s, c) => s + places[3 * (part * C.n + tri[i + c]) + q], 0)), l = Math.sqrt(-mdot(sum, sum)), p = sum.map((x) => x / l), ink = skinInk(rule, p, null, start).join();
          all++; hues.add(ink);
          if (ink !== skinInk(rule, apply(M, p)).join()) other++;
        }
      });
      assert.ok(all > 300 && hues.size > 1 && other < 0.003 * all, `${address}, ${kind}: ${other} of ${all} places have another colour, of ${hues.size}`);
    }
  }
});

test('dressed fills the row that it filled before, and makes one where it has none of its size', () => {
  const { m } = at(HIS), C = cutAt(HIS), rule = skinPrint(m, 'quotient'), { places } = dressed(C, m, rule), kept = places.slice();
  places.fill(0);
  assert.equal(dressed(C, m, rule, places).places, places);
  assert.deepEqual(places, kept);
  // (a body has as many points as its cuts have drawn on it: after the next cut the row of the last is too short)
  for (const row of [null, new Float32Array(places.length - 3)]) assert.deepEqual(dressed(C, m, rule, row).places, kept);
});
