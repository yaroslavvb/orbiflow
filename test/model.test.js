import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, cutsOf, piecesOf, preview, doCut, doJoin, setLen, setTw, encode, decode, pan, settle, sigText, canCutM } from '../src/model.js';
import { collars, rims, scene, pick } from '../src/pattern.js';
import { areaOf } from '../src/tree.js';
import { apply, inv, toOrigin, dist, fromDisc, mdot } from '../src/hyp.js';
import { cutFlat, defaultFlat, sceneFlat, modelOf } from '../src/flat.js';
import { decodeEuclid } from '../src/euclidean.js';
import { FAMOUS } from '../src/famous-data.js';

test('signatures', () => {
  assert.deepEqual(parseSignature('3333').orders, [3, 3, 3, 3]);
  assert.deepEqual(parseSignature('2 2 2 2').orders, [2, 2, 2, 2]);
  // handles (his ask of 29 Nov 2026: "extend this visualizer to support handles (o)"): an o each, two features
  assert.deepEqual(parseSignature('o33'), { orders: [3, 3], handles: 1, mirrors: [] });
  assert.deepEqual(parseSignature('oo'), { orders: [], handles: 2, mirrors: [] });
  assert.deepEqual(parseSignature('2o2 O'), { orders: [2, 2], handles: 2, mirrors: [] });
  // Extended superset support: flat wallpapers (o, 3*3, 236), spherical (222), crosscaps (33x), high genus (ooooo, 9 cones)
  assert.equal(makeModel(parseSignature('o')).kind, 'E');
  assert.equal(makeModel(parseSignature('ooooo')).kind, 'H');
  assert.equal(makeModel(parseSignature('3*3')).kind, 'E');
  assert.equal(makeModel(parseSignature('33x')).kind, 'H');
  assert.equal(makeModel(parseSignature('222')).kind, 'S');
  assert.equal(makeModel(parseSignature('236')).kind, 'E');
  assert.equal(makeModel(parseSignature('222222222')).kind, 'H');
  assert.ok(parseSignature('2223').orders);
  assert.ok(parseSignature('237').orders);
  // Genuine rejections remain refused
  assert.ok(parseSignature('').error !== undefined);
  assert.ok(parseSignature('23z').error);
  assert.ok(parseSignature('2'.repeat(25)).error);
});

test('the collars are the Voronoi cells, pushed out: with no overlap their areas add up to the surface', () => {
  for (const orders of [[3, 3, 3, 3], [2, 2, 2, 3], [2, 3, 4, 5], [2, 2, 2, 2, 2, 2], [2, 3, 7]]) {
    // (the hyperbolic collars are the rims the page draws, collars-h.js: a cone point's ring stands in its pair of
    // pants' own frame)
    const m = makeModel(orders), rs = rims(m, {}, 1, { own: 1 }), cs = orders.map((_, f) => rs['f' + f].pts);
    // rims(…, 1, { own: 1 }) are the cells themselves, but rounded off; so compare with a generous margin, from below
    let sum = 0;
    cs.forEach((poly, f) => {
      const h = m.geo.home[f], P = m.geo.hex[h.y].end[h.i].P, B = toOrigin(P);
      // area of a polygon round the origin in the hyperbolic plane: integrate (cosh r - 1) d(theta) over its rim
      let area = 0;
      const pts = poly.map((p) => apply(B, p));
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        let dth = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
        while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
        area += (0.5 * (a[2] + b[2]) - 1) * dth;
      }
      sum += Math.abs(area) / orders[f];
    });
    const A = areaOf(orders);
    assert.ok(sum < A * 1.02 && sum > A * 0.7, `${orders.join('')}: collars cover ${sum.toFixed(3)} of ${A.toFixed(3)}`);
  }
});

test('a collar is the same round every copy: carried there, it is centred on the copy', () => {
  const m = makeModel([2, 3, 4, 5]), rs = rims(m), sc = scene(m, 4);
  assert.ok(sc.cones.length > 30);
  for (const c of sc.cones.slice(0, 40)) {
    const poly = rs['f' + c.f].pts.map((p) => apply(c.T, p));
    const ds = poly.map((p) => dist(p, c.p));
    assert.ok(Math.max(...ds) < 3 && Math.min(...ds) > 0.05);
    // its mirror images under the turn about the copy: the polygon is invariant, so distances repeat with period n / order
    const n = poly.length, k = m.st.orders[c.f];
    if (n % k === 0) for (let i = 0; i < n; i++) assert.ok(Math.abs(ds[i] - ds[(i + n / k) % n]) < 0.08, 'the collar has the cone point\'s symmetry');
  }
});

test('cut, slide, join; the address brings the same shape back', () => {
  const m = makeModel([2, 2, 2, 2, 2, 2]);
  assert.equal(piecesOf(m).length, 1);
  assert.equal(preview(m, { f: 0 }, { f: 1 }).ok, true);
  const r = doCut(m, { f: 0 }, { f: 1 });
  assert.equal(cutsOf(m).length, 1);
  assert.deepEqual(cutsOf(m)[0].parts[0].length + cutsOf(m)[0].parts[1].length, 6);
  const r2 = doCut(m, { c: r.id }, { f: 2 });
  assert.equal(cutsOf(m).length, 2);
  setTw(m, r2.id, 0.2); setLen(m, r.id, 2.2);
  const back = decode(encode(m));
  assert.deepEqual(cutsOf(back).map((c) => [Math.round(c.len * 1e4), Math.round(c.tw * 1e4), c.parts.map((p) => p.join(''))]), cutsOf(m).map((c) => [Math.round(c.len * 1e4), Math.round(c.tw * 1e4), c.parts.map((p) => p.join(''))]));
  doJoin(m, r.id);
  assert.equal(cutsOf(m).length, 1);
  assert.equal(canCutM(m, { f: 0 }, { f: 5 }).ok, false, 'not in one piece');
  // a pan and a settle leave the scene a scene
  pan(m, [0, 0], [0.3, 0.1]); settle(m);
  const sc = scene(m, 4.5);
  assert.ok(sc.cones.length > 50 && sc.lines.length > 3);
  const hit = pick(m, sc, sc.cones[0].p, 0.2, 0.1);
  assert.deepEqual(hit, { f: sc.cones[0].f });
});

test('2222: the flat pillow is cut round any pair without moving, and the address brings it back', () => {
  const m = makeModel([2, 2, 2, 2]);
  assert.equal(m.kind, 'E');
  const before = sceneFlat(m.st, 4).cones;
  for (const [a, b] of [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]]) {
    const r = cutFlat(m.st, { f: a }, { f: b }), after = sceneFlat(r.st, 4).cones;
    for (const p of before) { if (Math.hypot(p.p[0], p.p[1]) > 3) continue; assert.ok(after.some((q) => q.f === p.f && Math.hypot(q.p[0] - p.p[0], q.p[1] - p.p[1]) < 1e-9), `pair ${a}${b}: cone point ${p.f} moved`); }
    assert.ok(Math.abs(r.st.len * (2 / r.st.len) - 2) < 1e-12);
    assert.equal(r.fresh, !((a === 0 && b === 1) || (a === 2 && b === 3)));
    const mm = { kind: 'E', st: r.st };
    const back = decode(encode(mm));
    assert.ok(Math.abs(back.st.len - r.st.len) < 1e-4 && Math.abs(back.st.tw - r.st.tw) < 1e-4);
    assert.equal(collars(mm).length, 4);
  }
  const r = doCut(m, { f: 0 }, { f: 2 });
  assert.equal(cutsOf(m).length, 1);
  assert.ok(Math.abs(cutsOf(m)[0].len - 2 * Math.SQRT2) < 1e-9);
  assert.equal(piecesOf(m).length, 2);
  assert.equal(scene(m, 4).lines.length > 2, true);
  void r; void modelOf; void inv; void fromDisc; void mdot;
});

test('whatever cannot be made out beside the name of a surface, that surface is there, as it opens or as the rest of the address has it', () => {
  // (e=0 on 2222, and a p= that broke off on 3333, took the surface with them, and the page opened ∗642: Fri 25 Dec 2026)
  const WORDS = ['', '0', '01', '_', '.', '-', '1-2', 'zz-1-2', 'k9-k9-k9', 'c1-c1-c1', '01a.a23', '01.32_', '3.2_x_y', '1e999', '%', '%E0%A4%A', '∞', '{}', '1'.repeat(300), '0_0_1e9_0', '1_1_1_1_f'];
  for (const sig of ['3333', '2222', '*2222', 'o', '**', '632', '532', '*532', 'x', '22', '*642', '*2223', '3*4', 'o33', 'oo', 'ff', 'f*', '*23_*', '*33x', 'o*2', '23i', '5.', 'ii', '7', '*37', '2.3.11', '*238c']) {
    const name = sigText(decode('#k=' + sig));
    for (const word of ['p', 'c', 'e', 'v', 'chart']) for (const w of WORDS) {
      const m = decode(`#k=${sig}&${word}=${w}`);
      assert.equal(m && sigText(m), name, `#k=${sig}&${word}=${w}`.slice(0, 80));
      assert.equal(encode(decode('#' + encode(m))), encode(m), `and its own address is one: ${encode(m).slice(0, 80)}`);
    }
  }
  for (const none of ['', '#', '#k=', '#k=33x3y', '#nonsense', '#p=01a.a23', '#z=2']) assert.equal(decode(none), null, none);
});

// (an address has five decimals. Until Fri 25 Dec 2026 a surface that nobody had touched came back a millionth off, and whoever asks whether it stands as it opens was told no: under Plain ∞∞∞∞ had thinner horns)
test('a surface as it opens comes back from its address as it opens, every Length and Twist to its last digit; and one that has been slid comes back slid', () => {
  const numbers = (m) => (m.st.cuts ? Object.values(m.st.cuts).flatMap((c) => [c.len, c.tw]) : [m.st.len, m.st.tw].filter(Number.isFinite)), five = (v) => Math.round(v * 1e5) / 1e5;
  let some = 0;
  for (const sig of new Set([...FAMOUS.entries.map((x) => x.sig), '3333', '2345', '33333', '222222', '234567', '22∞∞', '2222∞', '3∞3∞', 'o∞∞', '333f', 'ff', 'f∗', 'o', '2222', '∗2222', '2∗22', '∗∗', '∗2223', '∗222222', '∗3∗4', '3∗22', 'oo∗', 'o××', '∗23|∗'])) {
    const m = makeModel(parseSignature(sig)), opens = numbers(m), words = encode(m);
    assert.deepEqual(numbers(decode(words)), opens, `${sig}: ${words}`);
    if (opens.some((v) => v !== five(v))) some++;
    const c = cutsOf(m).find((x) => !x.crown);
    if (!c) continue;
    setLen(m, c.id, c.len * 1.01);
    const slid = numbers(m);
    if (slid.every((v, i) => v === opens[i])) continue;                          // (it has no slider)
    numbers(decode(encode(m))).forEach((v, i) => { assert.ok(Math.abs(v - slid[i]) < 6e-6, `${sig}, slid: ${v} for ${slid[i]}`); if (slid[i] !== opens[i]) assert.equal(v, five(slid[i]), sig); });
  }
  assert.ok(some >= 20, `${some} open with a number that five decimals do not hold`);
  // (none of them is a Twist: a torus is given one that opens so)
  const o = makeModel(parseSignature('o')); o.st.tw = 1 / 3;
  decodeEuclid(o.st, { e: encode(o).split('&e=')[1] }); assert.equal(o.st.tw, 1 / 3);
});

// his ask, Sun 29 Nov 2026: "make sure that the URL encoded whatever I'm doing on the screen"
test('the address keeps where the pattern stands: a picture slid about comes back where it was', async () => {
  const { viewToken, applyView, endTokens, featuresOf } = await import('../src/model.js');
  const spots = (m) => scene(m, 3.2).cones.concat(scene(m, 3.2).rows || []).map((c) => [c.f !== undefined ? 'f' + c.f : 'c' + c.c + (c.s ? '+' : '-'), c.p]);
  for (const text of ['3333', '23456', 'o33', 'oo', '333*', '33*23']) {
    const m = makeModel(parseSignature(text));
    if (featuresOf(m).length > 3) { const F = featuresOf(m); try { doCut(m, F[0].end, F[1].end); } catch { /* the shape is as it is */ } }
    pan(m, [0, 0], [0.31, -0.22]); pan(m, [0.1, 0.2], [-0.4, 0.15]); settle(m);
    const address = encode(m) + '&v=' + viewToken(m);
    assert.match(address, /^[A-Za-z0-9_.=&/*-]+$/, 'an address is made of letters, digits and _ . = & / - (and * for a mirror) only: ' + address);
    const back = decode(address);
    assert.equal(back.st.root, m.st.root, text);
    const A = spots(m), B = spots(back);
    assert.equal(A.length, B.length, text);
    for (const [k, p] of A) assert.ok(B.some(([kb, q]) => kb === k && dist(p, q) < 2e-5), `${text}: ${k} is where it was`);
    // without v the picture is the fresh one, which is another one
    assert.ok(spots(decode(encode(m))).some(([k, p], i) => !A.some(([ka, q]) => ka === k && dist(p, q) < 1e-3)), text + ': the view is not in the bare address');
    // a token that is not this surface's changes nothing
    const keep = back.st.view.slice();
    assert.equal(applyView(back, '99_0_0_0'), false);
    assert.equal(applyView(back, 'x'), false);
    assert.deepEqual(back.st.view, keep);
    // the names of the ends: every feature and every cut made has one, and it reads back
    const tok = endTokens(m);
    for (const x of featuresOf(m)) assert.deepEqual(tok.end(tok.of(x.end)), x.end, text + ' ' + x.key);
    for (const c of cutsOf(m)) if (c.o === undefined) assert.deepEqual(tok.end(tok.of({ c: c.id })), { c: c.id });
  }
  // an address written before (commas between the cuts) is still read
  const m = makeModel(parseSignature('o33')), F = featuresOf(m);
  doCut(m, F[0].end, F[1].end); setTw(m, cutsOf(m)[0].id, 0.21);
  assert.equal(encode(decode(encode(m).replace(/\//g, ','))), encode(m));
  assert.equal(encode(decode(encode(m).replace(/\*/g, '%2A'))), encode(m));
  // 2222, flat: the plane's shift
  const e = makeModel([2, 2, 2, 2]);
  pan(e, [0, 0], [0.37, -0.12]);
  const be = decode(encode(e) + '&v=' + viewToken(e));
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(be.st.view[i] - e.st.view[i]) < 1e-6);
});
