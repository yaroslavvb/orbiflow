// How the print lies on the closed body of a surface (body-map.js): its lines run on from triangle to triangle, hardly any of it is folded over by a slider that shears it, and before he
// has cut it at all the print is where the page's own closed shape has it.
// (What a reader of the first body-map.js saw, Thu 24 Dec 2026: all but the third of these failed then.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, dist, inv, matDiff, mul, toOrigin, triArea, tx } from '../src/hyp.js';
import { decode, doCut, makeModel, setLen, setTw, shift } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { cutBody } from '../src/body-cut.js';
import { bodyAfter, bodyFor, createTiles, inHexagons, placesOf } from '../src/body-map.js';
import { closedBody } from '../src/body-mesh.js';
import { dressed } from '../src/body-print.js';
import { doubleDomain } from '../src/double-domain.js';
import { createDoubleMesh } from '../src/double-mesh.js';
import { skinPrint } from '../src/skin-print.js';
import { createTripleMesh, tripleDomain } from '../src/triple-domain.js';

const SYSTOLE = '3.93594624883_0.375';
const KLEIN = `k=ooo&p=adC.beA.cfB.def&c=${SYSTOLE}_1_o0/${SYSTOLE}_2_o1/${SYSTOLE}_3_o2/${SYSTOLE}_4/${SYSTOLE}_5/${SYSTOLE}_6`;
const p3 = (A, i) => A.subarray(3 * i, 3 * i + 3), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How far the lines of the print turn where they go from one triangle to the next, in degrees: { most, end }: no more than `most` on nine tenths of the body, and than `end` on
 * ninety-nine hundredths of it. In a triangle a straight line of the pattern runs straight. Over an edge it turns by what the two triangles, laid flat beside each other, are drawn
 * out differently: the most of all its directions.
 */
function turns(B, m) {
  const Q = inHexagons(B, m), sides = new Map(), out = [];
  B.tri.forEach((a, k) => { const j = k - (k % 3), b = B.tri[j + ((k + 1) % 3)], key = Math.min(B.twin[a], B.twin[b]) * 4194304 + Math.max(B.twin[a], B.twin[b]); if (sides.has(key)) sides.get(key).push([a, b, B.tri[j + ((k + 2) % 3)]]); else sides.set(key, [[a, b, B.tri[j + ((k + 2) % 3)]]]); });
  for (const two of sides.values()) {
    if (two.length !== 2 || two.flat().some((v) => B.tile[v] !== B.tile[two[0][0]])) continue;
    const [[a, b, c], [, , d]] = two, T = toOrigin(p3(Q, a)), ab = sub(p3(B.X, b), p3(B.X, a)), long = Math.hypot(...ab);
    // where they lie in the pattern, about the first point, and on the body, laid flat
    const there = [b, c, d].map((v) => { const q = apply(T, p3(Q, v)), r = Math.acosh(Math.max(1, q[2])) / (Math.hypot(q[0], q[1]) || 1); return [r * q[0], r * q[1]]; });
    const here = [c, d].map((v, k) => { const w = sub(p3(B.X, v), p3(B.X, a)), x = dot(w, ab) / long; return [x, (k ? -1 : 1) * Math.sqrt(Math.max(0, dot(w, w) - x * x))]; });
    if (!(Math.min(long, here[0][1], -here[1][1]) > 1e-5 * B.base.size)) continue;
    const [P, ...far] = there, maps = far.map((q, k) => { const all = P[0] * q[1] - P[1] * q[0], [x, y] = here[k]; return [(long * q[1] - x * P[1]) / all, (x * P[0] - long * q[0]) / all, (-y * P[1]) / all, (y * P[0]) / all]; });
    let most = 0;
    for (let t = 0; t < 12; t++) { const u = [Math.cos((Math.PI * t) / 12), Math.sin((Math.PI * t) / 12)], [v, w] = maps.map((M) => [M[0] * u[0] + M[1] * u[1], M[2] * u[0] + M[3] * u[1]]); most = Math.max(most, Math.abs(Math.atan2(v[0] * w[1] - v[1] * w[0], v[0] * w[0] + v[1] * w[1]))); }
    out.push([(180 / Math.PI) * most, (long * (here[0][1] - here[1][1])) / 2]);
  }
  out.sort((x, y) => x[0] - y[0]);
  const all = out.reduce((s, x) => s + x[1], 0), upTo = (share) => { let sum = 0; return out.find((x) => (sum += x[1]) >= share * all)[0]; };
  return { most: upTo(0.9), end: upTo(0.99) };
}
/** How large a part of the print is folded over: its triangles that are turned, each told in its own hexagon (a back one from behind). */
function folded(B, m) {
  const Q = inHexagons(B, m);
  let over = 0, all = 0;
  for (let j = 0; j < B.triTile.length; j++) { const a = (B.tiles.list[B.triTile[j]].par ? -1 : 1) * triArea(p3(Q, B.tri[3 * j]), p3(Q, B.tri[3 * j + 1]), p3(Q, B.tri[3 * j + 2])); all += Math.abs(a); if (a < 0) over -= a; }
  return over / all;
}
/** ooo cut about one end of its first handle and one of its second: the cut is 8.59 long. */
function longCut() {
  const m = makeModel(parseSignature('ooo')), first = bodyFor(m), before = { ...m }, { id } = doCut(m, { c: 1, s: 0 }, { c: 2, s: 0 });
  return { m, id, B: bodyAfter(first, before, m) };
}

test("the lines of Klein's quartic at his own address are drawn as smoothly as plain ooo's, and with little more than twice its points", () => {
  const m = decode(KLEIN), B = bodyFor(m), { most, end } = turns(B, m);
  // (the print is drawn out there seven times as long as it is wide, and more: four of the cuts go in at one hole of the body and out at another)
  assert.ok(most < 12 && end < 24, `they turn by ${most} and ${end} degrees`);
  assert.ok(folded(B, m) === 0 && B.n < 2.4 * closedBody(m).n, `${B.n} points`);
  const plain = decode('k=ooo'), { most: a, end: b } = turns(bodyFor(plain), plain);
  assert.ok(a < 7 && b < 10, `ooo's turn by ${a} and ${b}`);
});

test('a cut 8.59 long is turned by half a turn either way, and made shorter, and next to nothing of the print is folded over', () => {
  const { m, id, B } = longCut(), { len } = m.st.cuts[id], { n } = closedBody(m);
  assert.ok(len > 8.5 && B.n < 1.9 * n, `${len} long, ${B.n} points where the closed shape has ${n}`);
  for (const [set, values, back] of [[setTw, [-0.5, -0.25, 0.25, 0.5], 0], [setLen, [0.7 * len, 0.85 * len], len]]) {
    for (const v of values) { set(m, id, v); const share = folded(B, m); assert.ok(share < 0.002, `at ${v}: ${(100 * share).toFixed(2)} % of the print is folded over`); }
    set(m, id, back);
  }
});

test('once he lets the sliders go the body may be told anew as they stand: nothing moves, and the lines are smoother', () => {
  // (as the page may do then: bodyAfter with the model as it is on both sides)
  const m = makeModel(parseSignature('ooo')), B = bodyFor(m);
  for (const c of [1, 2, 3]) { setLen(m, c, 4); setTw(m, c, 0.4); }
  const A = bodyAfter(B, { ...m }, m), was = placesOf(B, m, { places: new Float64Array(3 * B.n) }), now = placesOf(A, m, { places: new Float64Array(3 * A.n) }), before = turns(B, m), after = turns(A, m);
  assert.ok(!A.afresh && after.end < 0.7 * before.end, `a hundredth of the lines turned by ${before.end} and turns by ${after.end}`);
  assert.ok(folded(A, m) <= folded(B, m) && folded(A, m) < 1e-4);
  const spot = (X, i) => p3(X, i).join(), had = new Map(Array.from({ length: B.n }, (_, i) => [spot(B.X, i), i])), held = heldBy(m);
  let worst = 0, many = 0;
  for (let i = 0; i < A.n; i += 5) { const o = had.get(spot(A.X, i)); if (o === undefined) continue; many++; worst = Math.max(worst, held.apart(apply(was.home, p3(was.places, o)), apply(now.home, p3(now.places, i)))); }
  assert.ok(many > 1000 && worst < 1e-6, `${many} points, moved by ${worst}`);
});

test('once the sliders are back the print is where it was, and it is so however far from its root the picture stands', () => {
  // (each goes to its ends and back, all three of them three times over, with nothing dragged between. Until Sun 27 Dec 2026 each stroke of a Length held another line, and they took the picture nine units from the tile that it is told
  // from; now it is back where it was: slider-hold.js. A throw of the hand may go so far, before the page has stood the picture on a nearer tile)
  const m = decode('k=oo&p=Abc.acB&c=2_0_1_o0/2_-0.11_2_o1/4.78619_0_3'), C = cutBody(bodyFor(m), m), cuts = Object.keys(m.st.cuts), was = cuts.map((c) => ({ ...m.st.cuts[c] }));
  const slide = (len, tw) => cuts.forEach((c, k) => { setLen(m, c, len ?? was[k].len); setTw(m, c, tw ?? was[k].tw); }), begins = () => dressed(C, m, skinPrint(m, 'quotient')).parts.map(({ start }) => [...start.M, ...start.at, ...start.R]), first = begins();
  const stays = (when) => { const now = begins(), off = Math.max(...now.flatMap((row, k) => row.map((x, i) => Math.abs(x - first[k][i])))); assert.ok(now.length === first.length && off < 1e-10, `${when}: where the print begins in a hexagon has moved by ${off}`); };
  const view = m.st.view.slice();
  for (const [len, tw] of [[0.6, 0.5], [7, 0.5], [7, -0.5]]) { slide(len, tw); slide(); }
  assert.ok(matDiff(m.st.view, view) < 1e-9, `with the sliders back the picture is ${matDiff(m.st.view, view)} off`);
  stays('the sliders back');
  shift(m, tx(9.4)); assert.ok(m.st.view[8] > 5000, `the root is ${Math.acosh(m.st.view[8])} from the middle of the picture`);
  stays('thrown far');
});

/** Two places of a model's pattern, both in its home frame: how far they are from being one place of the surface. */
function heldBy(m) {
  const tiles = createTiles(m.geo, m.st.root, 0, mul(inv(m.st.view), m.geo.M[m.st.root]));
  let t = 0;
  /** The hexagon that holds the place, and those beside it if it is on their side: [[the hexagon, the place there]]. */
  const held = (p) => { t = tiles.find(p, t); const out = []; for (const id of [t, ...tiles.next(t).map((x) => x.id)]) if (tiles.beyond(id, p) < 1e-5) { const { y, par, M } = tiles.list[id]; out.push([2 * y + par, apply(inv(M), p)]); } return out; };
  return { apart(p, q) { const there = held(q); let near = Infinity; for (const [k, x] of held(p)) for (const [l, y] of there) if (k === l) near = Math.min(near, dist(x, y)); return near; } };
}

test("before he has cut it the body shows the print where the page's own closed shape of oo and ooo has it, whatever the sliders are", () => {
  const settings = [[() => {}, 'as it opens'], [(m) => setLen(m, 1, 5), 'Length 5'], [(m) => setLen(m, 1, 1), 'Length 1'], [(m) => setTw(m, 1, 0.3), 'Twist .3'], [(m) => { setLen(m, 2, 3.2); setTw(m, 2, -0.45); setTw(m, 1, 0.2); }, 'several']];
  for (const [sig, domainOf, meshOf] of [['oo', doubleDomain, createDoubleMesh], ['ooo', tripleDomain, createTripleMesh]]) for (const [set, name] of settings) {
    const m = makeModel(parseSignature(sig));
    set(m);
    // the page's own shape, point by point: its place there is told in the disc of its own domain
    const domain = domainOf(m), { pos, uv } = meshOf(domain).at(1), B = bodyFor(m), { places, home } = placesOf(B, m, { places: new Float64Array(3 * B.n) }), held = heldBy(m), out = inv(domain.view);
    const key = (x, y, z) => `${Math.round(200 * x)},${Math.round(200 * y)},${Math.round(200 * z)}`, by = new Map();
    for (let i = 0; i < B.n; i++) { const [x, y, z] = p3(B.X, i), k = key(x, y, z); if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
    let worst = 0, many = 0;
    for (let i = 0; i < pos.length / 3; i += 7) {
      const [x, y, z] = p3(pos, i), own = (by.get(key(x, y, z)) ?? []).find((o) => Math.hypot(...sub(p3(B.X, o), [x, y, z])) < 2e-6);
      if (own === undefined) continue;
      many++;
      const [u, v] = [uv[2 * i], uv[2 * i + 1]], r = 1 - u * u - v * v, at = apply(out, [(2 * u) / r, (2 * v) / r, (2 - r) / r]);
      worst = Math.max(worst, held.apart(at, apply(home, p3(places, own))));
    }
    // (the page's own mesh tells its places in short numbers)
    assert.ok(many > 700 && worst < 1e-4, `${sig}, ${name}: ${many} points, the farthest ${worst} from the page's`);
  }
});
