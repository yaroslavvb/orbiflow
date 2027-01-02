// The Triskele (src/triskele.js): that its cells are all of a surface, that two of them see a side alike, that an eye has the turns
// of its point, and that nothing of it leaps when a Length is slid.
import assert from 'node:assert/strict';
import test from 'node:test';
import { doCut, makeModel, parseSignature, piecesOf, refresh, setLen, setTw, standAt } from '../src/model.js';
import { apply, inv, mul, toOrigin } from '../src/hyp.js';
import { noPrintOn } from '../src/print-on.js';
import { poorOnFrieze } from '../src/print-kinds.js';
import { printOf } from '../src/prints.js';
import { buildHypFillMeshData, buildLightFillMeshData } from '../src/chain-gl-geom.js';
import { TRISKELE_INKS, cellOf, hasTriskele, triskeleOf } from '../src/triskele.js';

const modelOf = (sig) => { const p = parseSignature(sig); return makeModel(p.st || p); };
const SIGS = ['632', '*632', '442', '333', '3*3', '2222', '22*', 'o', 'xx', '*x', '532', '*532', '332', '3*2', '2x', '*22', '237', '*642', '3333', '2*32', '22222', '23i', 'iii', '*iii', '22*i', 'oo', 'ooo', 'xxx', 'o2', '2.3.30', '222f', 'fff', '22i', '*ii', '5.', '*6.'];
const all = SIGS.map((sig) => { const m = modelOf(sig); return { sig, m, strands: Object.values(triskeleOf(m)).flat() }; });
const flat = (m, [x, y, z]) => (m.kind === 'E' ? [x, y] : [x / (1 + z), y / (1 + z)]);
const areaOf = (m, s) => s.reduce((a, p, i) => { const [u, v] = flat(m, p), [x, y] = flat(m, s[(i + 1) % s.length]); return a + (u * y - x * v) / 2; }, 0);

test('every surface has it but the few whose cells run out for ever, and a strip and a rosette have it too', () => {
  for (const { sig, m, strands } of all) {
    assert.ok(hasTriskele(m) && strands.length, sig);
    assert.ok(!noPrintOn(m, 'triskele'), `${sig}: it is in the list`);
    assert.ok(strands.every((s) => s.every((p) => p.every(Number.isFinite)) && s.length > 2 && s.look === 'fill' && !s.open && areaOf(m, s) > 0), `${sig}: whole outlines, run against the clock`);
  }
  for (const sig of ['1', 'ff', '22f']) { const m = modelOf(sig); assert.ok(noPrintOn(m, 'triskele') && !Object.values(triskeleOf(m)).flat().length, `${sig} has none`); }
  assert.ok(!poorOnFrieze('triskele'));
  assert.equal(printOf(all[0].m, null, 'triskele'), triskeleOf(all[0].m), 'by its name');
});

test('as many arms as the surface asks for, and a leaf between every two', () => {
  const count = (sig) => { const { strands } = all.find((x) => x.sig === sig), of = (ink) => strands.filter((s) => s.color === ink).length; return [of(TRISKELE_INKS.arm), of(TRISKELE_INKS.leaf), of(TRISKELE_INKS.eye)]; };
  assert.deepEqual(count('632'), [6, 6, 1]);
  assert.deepEqual(count('532'), [5, 5, 1]);
  assert.deepEqual(count('237'), [7, 7, 1]);
  assert.deepEqual(count('23i'), [1, 1, 1], 'one turn of a cusp');
});

test('a cell ends half way to each neighbor, in all three geometries', () => {
  const six = (r, of) => Array.from({ length: 6 }, (_, i) => of(r, (i * Math.PI) / 3));
  const E = cellOf('E', six(1, (r, a) => [r * Math.cos(a), r * Math.sin(a), 1])), H = cellOf('H', six(1, (r, a) => [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)])), S = cellOf('S', six(1, (r, a) => [Math.sin(r) * Math.cos(a), Math.sin(r) * Math.sin(a), Math.cos(r)]));
  assert.deepEqual([E, H, S].map((c) => c.corners.length), [6, 6, 6]);
  assert.ok(Math.abs(E.side(0) - 0.5) < 1e-9 && Math.abs(H.side(0) - Math.tanh(0.25)) < 1e-9 && Math.abs(S.side(0) - Math.tan(0.25)) < 1e-9);
  assert.equal(cellOf('E', [[1, 0, 1], [-1, 0, 1]]), null, 'a cell between two neighbors runs out for ever');
});

test('an eye has the turns of its point, and one on a mirror has the mirror', () => {
  const turned = (s, a) => s.map(([x, y, z]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]);
  const same = (s, t) => s.every((p) => t.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-5));
  for (const [sig, n] of [['632', 6], ['333', 3], ['3*3', 3], ['5.', 5]]) {
    const { m, strands } = all.find((x) => x.sig === sig), arms = strands.filter((s) => s.color === TRISKELE_INKS.arm);
    // (the eye stands at the middle of its feature's frame, or somewhere in it)
    const eye = strands.at(-1), c = [0, 1].map((i) => eye.reduce((a, p) => a + p[i], 0) / eye.length), at = (s) => s.map(([x, y, z]) => [x - c[0], y - c[1], z]);
    for (const s of arms) assert.ok(arms.some((t) => same(turned(at(s), (2 * Math.PI) / n), at(t))), `${sig}: an ${n}-th of a turn`);
    const flipped = arms.every((s) => Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12).some((a) => arms.some((t) => same(turned(at(s).map(([x, y, z]) => [x, -y, z]), a), at(t)))));
    assert.equal(flipped, sig === '3*3', `${sig}: ${sig === '3*3' ? 'its own mirror image' : 'one hand'}`);
  }
});

test('the card fills what the outlines say, large and small', () => {
  const filled = (d) => { let sum = 0; for (let i = 0; i < d.vertCount; i += 3) { const q = [0, 1, 2].map((k) => { const o = (i + k) * 8, w = 1 / (1 + d.data[o + 2]); return [d.data[o] * w, d.data[o + 1] * w, d.data[o + 6]]; }); if (q.every((x) => !(x[2] > 0))) sum += Math.abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])) / 2; } return sum; };
  let wrong = 0, seen = 0;
  for (const { sig, m, strands } of all.filter((x) => x.m.kind === 'H' && !/i/.test(x.sig))) for (const s of strands) {
    const a = areaOf(m, s);
    seen++;
    if (Math.abs(filled(buildHypFillMeshData(s)) / a - 1) > 0.06 || Math.abs(filled(buildLightFillMeshData(s)) / a - 1) > 0.15) { wrong++; assert.ok(sig === '2.3.30' || sig === 'fff' || sig === '222f', `${sig}: an outline that crosses itself`); }
  }
  assert.ok(wrong <= 4 && seen > 300, `${wrong} of ${seen}`);
});

/** How much of the surface each ink has, and how much all outlines are about. */
function inksOf(m) {
  const inks = { [TRISKELE_INKS.arm]: 0, [TRISKELE_INKS.leaf]: 0, [TRISKELE_INKS.eye]: 0 };
  for (const s of Object.values(triskeleOf(m)).flat()) {
    // (in triangles from its first point, each with the area that it has on the hyperbolic plane about its middle)
    let sum = 0;
    for (let i = 1; i + 1 < s.length; i++) { const [a, b, c] = [s[0], s[i], s[i + 1]], det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), f = (p, q) => p[2] * q[2] - p[0] * q[0] - p[1] * q[1]; sum += 2 * Math.atan2(det, 1 + f(a, b) + f(b, c) + f(c, a)); }
    inks[s.color] += Math.abs(sum);
  }
  return inks;
}
test('nothing leaps and nothing is lost when a Length or a Twist is slid, from one end of the slider to the other', () => {
  for (const sig of ['3333', 'oo', '2223', '*2223', 'o2', '22222', '23*', '333i']) {
    const m = modelOf(sig), id = Object.keys(m.st.cuts)[0];
    let before = null;
    const look = (says) => {
      refresh(m);
      const inks = inksOf(m);
      for (const ink in inks) assert.ok(inks[ink] > 0 && (!before || ink === TRISKELE_INKS.arm || Math.abs(inks[ink] / before[ink] - 1) < (ink === TRISKELE_INKS.eye ? 0.35 : 0.12)), `${sig} ${says}: ${ink} from ${before?.[ink].toFixed(4)} to ${inks[ink].toFixed(4)}`);
      before = inks;
    };
    for (let len = 0.6; len < 7; len += len < 1.6 ? 0.02 : 0.05) { setLen(m, id, len); look(`at ${len.toFixed(2)}`); }
    if (!['3333', 'oo', '2223'].includes(sig)) continue;
    setLen(m, id, 2.4); before = null;
    // (at 0 two arms can be one. From the smallest Twist on they are two that lie on each other)
    for (const tw of [1e-4, 2e-3, ...Array.from({ length: 24 }, (_, i) => 0.01 * (i + 1))]) { setTw(m, id, tw); look(`twisted by ${tw}`); }
  }
});
test('... nor does the blue of it, where an arm becomes two that lie on each other', () => {
  const inside = (P, x, y) => { let on = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) on = !on; return on; };
  for (const [sig, twists] of [['3333', true], ['oo', true], ['2223', true], ['3333', false], ['2223', false], ['o2', false]]) {
    const m = modelOf(sig), id = Object.keys(m.st.cuts)[0], lists = Object.entries(triskeleOf(m)).filter(([, l]) => l.length).map(([k]) => k), key = lists.find((k) => k[0] === 'f') ?? lists[0]; // (an eye on a point of the surface, where there is one: the others can go over to hang on another line)
    let before = null, most = 0;
    for (const v of twists ? [0, 1e-4, 1e-3, ...Array.from({ length: 10 }, (_, i) => 0.0025 * (i + 1))] : Array.from({ length: 60 }, (_, i) => 1.6 + 0.01 * i)) {
      if (twists) setTw(m, id, v); else setLen(m, id, v);
      refresh(m);
      const list = triskeleOf(m)[key], eye = list.at(-1), mid = [0, 1, 2].map((i) => eye.reduce((a, p) => a + p[i], 0)), size = Math.sqrt(mid[2] ** 2 - mid[0] ** 2 - mid[1] ** 2), home = toOrigin(mid.map((x) => x / size));
      const arms = list.filter((s) => s.color === TRISKELE_INKS.arm).map((s) => s.map((p) => flat(m, apply(home, p)))), R = 0.7, at = [];
      for (let i = 0; i < 900; i++) { const r = R * Math.sqrt((i + 0.5) / 900), a = 2.399963 * i; at.push(arms.some((P) => inside(P, r * Math.cos(a), r * Math.sin(a)))); }
      if (before) most = Math.max(most, at.filter((x, i) => x !== before[i]).length / at.filter(Boolean).length);
      before = at;
    }
    assert.ok(most < 0.1, `${sig}, ${twists ? 'a Twist' : 'a Length'}: ${(100 * most).toFixed(1)} % of the blue changed in a step`);
  }
});
test('the shape that came first has no say in which points are eyes', () => {
  const count = (m) => Object.values(triskeleOf(m)).flat().length, far = modelOf('3333');
  setLen(far, Object.keys(far.st.cuts)[0], 0.62); refresh(far);
  assert.ok(count(far) > 0);
  assert.equal(count(modelOf('3333')), count(all.find((x) => x.sig === '3333').m));
});

/** How long an outline is on the surface, wherever its frame stands. */
const roundOf = (s) => s.reduce((a, p, i) => { const q = s[(i + 1) % s.length]; return a + Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1])); }, 0);
test('a Cut moves nothing of it where all of it stands on points of the surface', () => {
  for (const sig of ['2345', '3333', '22222', '223i']) {
    const m = modelOf(sig), look = () => Object.fromEntries(Object.entries(triskeleOf(m)).map(([k, l]) => [k, l.slice(0, -1).reduce((a, s) => a + roundOf(s), 0)]).filter(([k]) => k[0] === 'f')), before = look();
    const was = m.st, { ends } = piecesOf(m).find((p) => p.ends.length >= 4);
    doCut(m, ends[0], ends[2]); refresh(m);
    const after = look();
    assert.ok(m.st !== was, sig);
    for (const k of Object.keys(before)) assert.ok(Math.abs(after[k] / before[k] - 1) < 1e-7, `${sig} ${k}: ${before[k]} and ${after[k]}`);
  }
});

test('asked for where the picture stood, as the list of layers asks, and chosen after a hand has moved it, it is the same print', () => {
  // (found Sat 2 Jan 2027: the eyes' places were kept from when the page opened, and the neighbors looked for in the picture of now, so that on every hyperbolic surface it came out in pieces once the pattern had been dragged in another layer)
  const gap = (A, B) => Math.max(...Object.keys(A).filter((k) => A[k].length).map((k) => Math.max(...A[k].map((s) => Math.min(Infinity, ...B[k].filter((t) => t.color === s.color && t.length === s.length).map((t) => Math.max(...s.map((p) => Math.min(...t.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))))))))));
  const moved = [];
  for (const { sig, m } of all) {
    if (m.kind !== 'H' || m.st.elementary) continue;
    for (const to of [[0.3, 0.1], [1.1, -0.6], [2.4, 1.7]]) {
      const own = modelOf(sig), d = Math.hypot(...to), slide = inv(toOrigin([to[0] / d * Math.sinh(d), to[1] / d * Math.sinh(d), Math.cosh(d)]));
      assert.ok(!noPrintOn(own, 'triskele')); standAt(own, mul(slide, own.st.view));
      const off = gap(triskeleOf(m), triskeleOf(own)); moved.push(off);
      assert.ok(off < 1e-6, `${sig}, moved by ${to}: a shape stands ${off} from where it was`);
    }
  }
  assert.ok(moved.length > 40, `${moved.length}`);
});
