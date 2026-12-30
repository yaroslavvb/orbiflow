// fluid-gl-ink.test.js — The ink of a step laid only where it falls (src/fluid-gl-ink.js).
//
// His notes: "I'm scrolling on 33333 and it's actually quite slow right now" (Sat 12 Dec 2026, 08:30) and "I'm seeing
// a lot of skips when I'm scrolling, this was the 632 jets animation, with the time offset" (Fri 11 Dec, 10:23). What
// the tiles leave out must be ink that would not have been seen: a copy that is dropped has no weight on the piece.
// That the picture is the passes' own is asked of the graphics card, in tools/check.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { buildJets, jetPackets, setJetLook, jetLook, TUNE } from '../src/jets.js';
import { FAMOUS } from '../src/famous-data.js';
import { SYM_INKS, inkBasis, twistRgb, permOf } from '../src/color-sym.js';
import { DEFAULT_E_SYMS } from '../src/fluid-gl-programs.js';
import { isPureCuspWell } from '../src/fluid-gl-cusps.js';
import '../src/fluid-gl.js'; // (the flags that the tiles go by)
import { HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { ZOOM_INK_SHADERS } from '../src/fluid-zoom-gl.js';
import {
  createFluidInk, reachSinh, nearPiece, createZoomInk, INK_TILE, INK_COPIES, INK_INKS, INK_LIST,
  INK_H_VS, INK_H_FS, INK_E_VS, INK_E_FS,
} from '../src/fluid-gl-ink.js';

const CHIPS = ['3333', '23333', '2345', '22222', '33333', '222222', '333333', '234567', '23i', '24i', 'iii', 'iiii', 'o33', 'oo', 'o2222', '333*', '33*23', '22*i', '22f', 'of', '222f', '237', '*237', '238', '*238', '632', '442', '333', '2222', '*632', '*442', '4*2', '3*3', '22*', '22x', '**', '*x', 'xx', 'o', 'ii', '22i', '*ii', '2*i'];
const ALL = [...new Set([...CHIPS, ...FAMOUS.entries.map((e) => e.ascii)])];
// A share of a period on a generator, or a colour: the piece is the larger one of the group that keeps both. (Each is
// one that the surface takes; a surface with a cusp or a funnel takes none.)
// (33∗23 had t6.3.0.0.0 here, a half of the period on one mirror alone, until Sat 19 Dec 2026. That is no assignment
//  of its group: the two mirrors meet at the corner of order 3, so one is the other carried round, and the relation
//  (c d a d⁻¹ c⁻¹ b)³ comes back half a period late. The checker's ball did not reach round its eighteen letters;
//  tcRelations does, test/tc-spacetime.test.js. Both mirrors at a half is an assignment.)
const OFFSETS = {
  3333: ['t3.1.0.0'], 33333: ['t6.2.2.0.0'], 22222: ['t6.3.0.0.0'], 23333: ['t3.1.1.1'], 222222: ['t6.3.0.0.0.0'], 2345: ['t4.0.2'], o33: ['t6.4.2.0'],
  '333*': ['t6.0.2.2.0'], '33*23': ['t6.3.3.0.0'], '*237': ['t6.3.3.3'], 238: ['t6.3.0'], '*238': ['t6.3.0.0'], 337: ['t6.0.2'], o2: ['t6.2.0'], '***': ['t6.3.0.0.0.0'],
  632: ['t6.1.2', 't2.1.0', 'c2.1.0_t2.1.0'], '*632': ['c2.0.1.0_t2.1.0.1'], 442: ['t4.1.1'], 333: ['t3.1.1'], 2222: ['t2.1.0.1', 'c2.1.0.0'], o: ['t6.1.0'], ii: ['t6.1'],
  '22*': ['t6.3.0.0'], '6.': ['t6.1'],
};

/** A graphics card that only keeps what it is given. */
function fakeCard() {
  const gl = { UNIFORM_BUFFER: 1, DYNAMIC_DRAW: 2, sent: [], createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, bindBufferBase() {}, deleteBuffer() {} };
  gl.bufferSubData = (_t, _at, data) => { gl.sent.push(data.slice()); };
  return gl;
}

/** What a pack gives the card: every draw's copies with their place and the ink that they carry. */
function readDraws(gl, ink) {
  const draws = [];
  for (let i = 0; i < ink.count(); i++) {
    gl.sent.length = 0;
    ink.upload(i);
    const f = gl.sent[0], at = (o) => Array.from(f.subarray(o, o + 4)), copies = [];
    for (let c = 0; c < ink.copiesOf(i); c++) {
      const [x, y, z, of] = at(4 * c);
      const color = at(4 * (INK_COPIES + of)), radius = f[4 * (INK_COPIES + INK_INKS + of)];
      // (beside the colour stands how the ink is laid. That of a nozzle under the full size goes along the way of the fluid, as far as a spot of that size would reach: inkKind, NARROW_INK_GLSL)
      copies.push({ x, y, z, of, color, radius, far: radius * Math.max(1, -color[3]) });
    }
    const widest = Math.max(...copies.map((c) => c.far));
    assert.ok(Math.abs(f[4 * (INK_COPIES + INK_INKS) + 1] / widest - 1) < 1e-6, 'widest radius of this draw');
    draws.push(copies);
  }
  return draws;
}

// (Wed 30 Dec 2026: the block got a list more, by what each nozzle is longer than wide beside its mirror, and sent whole at every step it was a sixth more bytes on every piece)
test('how long the nozzles are is sent to the card where one is longer than wide, of as many as there are, and once more where one was: the programs read what was packed, and a piece with none sends what it sent before', () => {
  const gl = fakeCard(), ink = createFluidInk(gl), before = 4 * (INK_COPIES + 2 * INK_INKS), card = new Float32Array(before + 2 * INK_COPIES), sent = [];
  gl.bufferSubData = (_t, at, data) => { sent.push(data.length); card.set(data, at / 4); };
  const none = () => null, all = (i) => [0.1 + 0.01 * i, -0.3], some = (i) => (i % 2 ? [0.2, 0.02 * i] : null);
  for (const [n, long, more] of [[6, none, 0], [30, all, 60], [8, none, 60], [40, none, 0], [20, some, 40], [5, all, 10], [60, none, 40], [60, none, 0]]) {
    const queue = Array.from({ length: n }, (_, i) => ({ kind: 'E', uv: [i / n, 0.5], color: [1, 0, 0], radius: 0.05, dyeRadius: 0.04, inkRate: 1.25, stream: true, ...(long(i) && { inkUv: [i / n, 0.4], inkLong: long(i) }) }));
    assert.equal(ink.pack(queue, { kind: 'E', syms: [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }] }), 1); ink.upload(0);
    assert.equal(sent.at(-1), before + more, `${n} nozzles`);
    for (let i = 0; i < n; i++) assert.deepEqual(Array.from(card.subarray(before + 2 * i, before + 2 * i + 2)), Array.from(Float32Array.from(long(i) || [0, 0])), `the ${i}-th of ${n}`);
  }
});

/** Every surface of the list that has a fluid on a plane or on the hyperbolic plane, with each of its offsets. */
function* surfaces(kind) {
  tcSetRetryMs(0);
  try {
    for (const sig of ALL) {
      for (const tx of ['', ...(OFFSETS[sig] || [])]) {
        const m = makeModel(parseSignature(sig));
        if (m.kind !== kind) continue;
        tcClear();
        if (tx) tcSet({ ...tcParse(tx), sig: tcSigOf(m) });
        const d = buildFluidDomain(m);
        if (!d || (kind === 'H' && !(d.walls && d.walls.length))) continue;
        assert.equal(!!d.tc, !!tx, `${sig} takes ${tx}`);
        yield { name: sig + (tx ? ' ' + tx : ''), m, d, set: buildJets(m, d) };
      }
    }
  } finally {
    tcClear();
    tcSetRetryMs(400);
  }
}

const dotH = (a, b) => a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
const overWall = (w, q) => (q[2] - dotH(q, w)) / Math.sqrt(2 * (w[2] - 1)); // the sinh of how far q is beyond the wall
/** Points of the piece's edge: the walls' own lines, as far as they are the piece's. */
function edgeOf(walls) {
  const pts = [];
  for (const { w } of walls) {
    const d = Math.acosh(w[2]) / 2, a = Math.atan2(w[1], w[0]), n = [Math.cos(a), Math.sin(a)];
    for (let s = -5; s <= 5; s += 0.05) {
      const p = [Math.cosh(s) * Math.sinh(d) * n[0] - Math.sinh(s) * n[1], Math.cosh(s) * Math.sinh(d) * n[1] + Math.sinh(s) * n[0], Math.cosh(s) * Math.cosh(d)];
      if (walls.every((u) => overWall(u.w, p) < 1e-6)) pts.push(p);
    }
  }
  return pts;
}

test('every copy of a jet that the tiles leave out has no weight anywhere on the piece, over the hyperbolic surfaces and their offsets', () => {
  const was = jetLook();
  setJetLook('glow');
  let n = 0, dropped = 0, listed = 0;
  try {
    for (const { name, d, set } of surfaces('H')) {
      const gl = fakeCard(), ink = createFluidInk(gl), edge = edgeOf(d.walls), seen = new Set();
      for (let i = 0; i < 40; i++) {
        const queue = jetPackets(set, i * 0.31, 1 / 60);
        // (more than the engine's queue holds of itself are told to it, and it keeps room for them: fluid-gl.js, queueSplat)
        assert.ok(queue.length <= Math.max(24, d.jetPacketsPerStep || 0, d.tc?.jetPacketsPerStep || 0), `${name}: ${queue.length} spots in one step`);
        ink.pack(queue, d, { least: 0.004 });
        const kept = new Set(readDraws(gl, ink).flat().map((c) => `${c.x},${c.y}`));
        for (const pkt of queue) {
          // (a narrow nozzle's ink is listed as far out as that of the full size; and beside a mirror it is laid nearer to that than the jet blows: jet-packets.js, inkPlaces)
          const r = Math.max(pkt.dyeRadius * (pkt.inkRate || 1), 0.004), cut = pkt.inkOnly ? 1 : 14;
          pkt.copies.slice(0, 12).forEach((c) => {
            const q = c.ink || c.q; listed++;
            if (kept.has(`${Math.fround(q[0])},${Math.fround(q[1])}`)) return;
            dropped++;
            const key = `${q[0]},${q[1]},${r.toFixed(3)}`;
            if (seen.has(key)) return;
            seen.add(key);
            // (the piece's point nearest to a place outside it lies on its edge)
            for (const p of edge) assert.ok((2 * (dotH(p, q) - 1)) / (r * r) > cut, `${name}: a copy with weight on the piece was left out`);
          });
        }
      }
      n++;
    }
  } finally { setJetLook(was); }
  assert.ok(n >= 85, `${n} hyperbolic surfaces, 15 of them with an offset`);
  assert.ok(dropped > 0.5 * listed, `more than half of the listed copies reach nothing (${dropped} of ${listed})`);
});

test('a place is near the piece when its ink can be: the reach is where the weight is cut, for soft ink and for ink with an edge', () => {
  for (const r of [0.02, 0.08, 0.14, 0.4]) {
    for (const hard of [false, true]) {
      const far = Math.asinh(reachSinh(r, hard)), arg = (2 * (Math.cosh(far) - 1)) / (r * r);
      assert.ok(arg >= (hard ? 1 : 14) && arg < (hard ? 1.1 : 14.6), `radius ${r}, ${hard ? 'edge' : 'soft'}: arg ${arg}`);
    }
  }
  const d = buildFluidDomain(makeModel(parseSignature('3333')));
  assert.equal(nearPiece(d.walls, [0, 0, 1], 0), true, 'the middle of the piece');
  assert.equal(nearPiece(null, [9, 0, Math.hypot(1, 9)], 0), true, 'a piece without walls has no outside');
  assert.equal(nearPiece(d.walls, [30, 0, Math.hypot(1, 30)], reachSinh(0.1)), false, 'far out');
});

test('on the plane every image of a spot is named, round the cell both ways, and along a strip one way only', () => {
  let cells = 0, strips = 0;
  for (const { name, d, set } of surfaces('E')) {
    const gl = fakeCard(), ink = createFluidInk(gl), queue = jetPackets(set, 0.4, 1 / 60);
    const syms = d.syms && d.syms.length ? d.syms : DEFAULT_E_SYMS, per = Math.min(12, syms.length);
    ink.pack(queue, d);
    const got = readDraws(gl, ink).flat();
    assert.equal(got.length, per * queue.length, `${name}: ${per} images of each of its ${queue.length} spots`);
    queue.forEach((pkt, i) => {
      for (let k = 0; k < per; k++) {
        const s = syms[k], c = got[i * per + k];
        const uv = pkt.inkUv || pkt.uv, x = s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0], y = s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1];
        const off = (a, b) => Math.abs(a - b - Math.round(a - b));
        assert.ok(off(c.x, x) < 1e-5 && c.x >= 0 && c.x <= 1, `${name}: across`);
        assert.ok(d.frieze ? Math.abs(c.y - y) < 1e-5 : off(c.y, y) < 1e-5, `${name}: up`);
        assert.ok(Math.abs(c.radius - pkt.dyeRadius) < 1e-6);
      }
    });
    if (d.frieze) strips++; else cells++;
  }
  assert.ok(cells >= 15 && strips >= 4, `${cells} cells and ${strips} strips`);
});

test('the ink of one spot is in one draw, and a draw holds no more than the card is given room for', () => {
  const at = (i) => [0.001 * i, 0, Math.hypot(1, 0.001 * i)];
  for (const [spots, copies] of [[1, 1], [21, 12], [INK_INKS + 5, 1], [48, 12], [60, 7]]) {
    const gl = fakeCard(), ink = createFluidInk(gl);
    const queue = Array.from({ length: spots }, (_, i) => ({ kind: 'H', copies: Array.from({ length: copies }, () => ({ q: at(i), v: [0, 0] })), color: [i / spots, 0, 0], dyeRadius: 0.1 }));
    ink.pack(queue, { kind: 'H', walls: [] });
    const draws = readDraws(gl, ink), where = new Map();
    draws.forEach((copiesOf, k) => {
      assert.ok(copiesOf.length > 0 && copiesOf.length <= INK_COPIES);
      assert.ok(new Set(copiesOf.map((c) => c.of)).size <= INK_INKS);
      for (const c of copiesOf) { assert.ok(!where.has(c.x) || where.get(c.x) === k, 'a spot in two draws'); where.set(c.x, k); }
    });
    assert.equal(draws.flat().length, spots * copies);
    const order = draws.flat().map((c) => c.color[0]);
    assert.ok(order.every((v, i) => !i || v >= order[i - 1]), 'in the order of the queue: ink lies over ink');
  }
  assert.ok(INK_COPIES <= 255, 'a tile names a copy with one byte, and 255 is no copy');
  assert.equal(INK_LIST, 16, 'four numbers of four bytes');
});

test('distant ink rejection uses each draw’s widest radius, including the last spot and after reuse', () => {
  const gl = fakeCard(), ink = createFluidInk(gl);
  for (const radii of [[...Array(INK_INKS - 1).fill(0.01), 0.23, 0.04, 0.02], [0.003], [0.02, 0.08, 0.07]]) {
    const queue = radii.map((dyeRadius, i) => ({
      kind: 'H', copies: [{ q: [0, 0, 1] }], dyeRadius, inkOnly: i % 2 === 1,
    }));
    ink.pack(queue, { kind: 'H', walls: [] });
    assert.deepEqual(readDraws(gl, ink).flat().map((c) => c.radius), radii.map(Math.fround));
  }
});

test('under a colour symmetry a spot lies in the colours of its own places, one colour after another', () => {
  const gl = fakeCard(), ink = createFluidInk(gl), basis = inkBasis(SYM_INKS), color = SYM_INKS[0].a;
  const codes = [3, 0, 1, 0, 3, 5], copies = codes.map((c, i) => ({ q: [0.01 * i, 0, Math.hypot(1, 0.01 * i)], v: [0, 0], c }));
  ink.pack([{ kind: 'H', copies, color, dyeRadius: 0.1 }], { kind: 'H', walls: [], colorSym: { basis } });
  const got = readDraws(gl, ink).flat();
  assert.deepEqual(got.map((c) => Math.round(c.x / 0.01)), [1, 3, 2, 0, 4, 5], 'the copies of colour 0, then 1, 3 and 5');
  for (const c of got) {
    const want = twistRgb(color, permOf(codes[Math.round(c.x / 0.01)]), basis);
    want.forEach((v, k) => assert.ok(Math.abs(v - c.color[k]) < 1e-6));
  }
});

test('the ink of a well far up a cusp is the cusp\'s own solver\'s, and a step with no ink draws nothing', () => {
  const gl = fakeCard(), ink = createFluidInk(gl), was = TUNE.deep;
  assert.equal(ink.pack([], { kind: 'H', walls: [] }), 0);
  assert.equal(ink.pack(null, { kind: 'E' }), 0);
  assert.equal(ink.pack([{ kind: 'E', uv: [0.5, 0.5] }], null), 0);
  TUNE.deep = 3;
  try {
    const m = makeModel(parseSignature('23i')), d = buildFluidDomain(m), wells = buildJets(m, d).wells.filter((w) => w.deep > 0);
    let alone = 0;
    for (const w of wells) {
      const pkt = { kind: 'H', inkOnly: true, deep: w.deep, copies: w.copies, color: [1, 0, 0], dyeRadius: w.radius };
      const pure = isPureCuspWell(pkt, d.cusps, Math.min(12, w.copies.length), w.radius);
      if (pure) alone++;
      ink.pack([pkt], d, { cusps: d.cusps });
      assert.equal(ink.stats().listed, pure ? 0 : Math.min(12, w.copies.length), 'left to the cusp, or asked copy by copy');
      ink.pack([pkt], d, {});
      assert.ok(ink.stats().listed > 0, 'with no solver for the cusp the piece takes it');
    }
    assert.ok(alone > 0, `${alone} of ${wells.length} wells are the cusp's alone`);
  } finally { TUNE.deep = was; }
});

test('the programs of the ink are well formed, and every one of them reads the same block', () => {
  const all = { INK_H_VS, INK_H_FS, INK_E_VS, INK_E_FS, ...HYP_ZOOM_INK_SHADERS, ...ZOOM_INK_SHADERS };
  assert.equal(Object.keys(all).length, 8);
  for (const [name, src] of Object.entries(all)) {
    assert.ok(src.startsWith('#version 300 es'), name);
    for (const [a, b] of ['{}', '()', '[]']) assert.equal(src.split(a).length, src.split(b).length, `${name}: ${a}${b}`);
    assert.equal((src.match(/uniform InkBlock/g) || []).length, 1, `${name}: the block of the step's ink`);
    assert.ok(src.includes(`uInkAt[${INK_COPIES}]`) && src.includes(`uInkCol[${INK_INKS}]`), `${name}: its size`);
    assert.ok(!/undefined|\[object|NaN/.test(src), name);
    if (name.endsWith('_VS')) assert.ok(src.includes(`* ${INK_TILE})`) && src.includes('gl_Position'), `${name}: a tile`);
    else assert.ok(src.includes('smoothstep(0.42, 1.0, arg)') && src.includes('arg < 14.0'), `${name}: the weight of the passes`);
  }
});

test('a child lays its ink by the tiles or, where a card will not have them, by the passes', () => {
  const gl = { useProgram() {}, uniform1i() {}, viewport() {} };
  const build = ({ ready = true, fail = false } = {}) => {
    const z = createZoomInk(gl, { tiles: { vs: 'v', fs: 'f' }, passes: ['a', 'b'] }), made = [];
    z.setRuntime({
      ensureSplatProgs: () => { if (!ready || fail) return false; z.list.onAssignSplat(0, { prog: {}, u: {} }); return true; },
      splatFailed: () => fail, isReady: () => true,
      startBatch: (list) => list, linkCompiledItem: (item) => { made.push(item); return { prog: {}, u: {}, item }; },
    });
    return { z, made };
  };
  assert.equal(build().z.list.getSplatFsList().length, 1, 'the child warms the one program that it will use');
  assert.equal(build({ ready: false }).z.tiles(), null, 'not yet: the child waits');
  const refused = build({ fail: true });
  assert.equal(refused.z.tiles(), false, 'never: the passes');
  assert.deepEqual(refused.z.passes().map((p) => p.item), ['a', 'b']);
  assert.ok(build().z.tiles().prog, 'the program');
});

test('high-jet TC hyperbolic step (*2223 orbit.3) packs into a single ink draw when under INK_COPIES and INK_INKS', () => {
  tcSetRetryMs(0);
  const was = jetLook();
  setJetLook('glow');
  try {
    tcSet({ ...tcParse('g1_p4.1032.0213.2310_t2.1.1.0'), sig: tcSigOf(makeModel(parseSignature('*2223'))) });
    const m = makeModel(parseSignature('*2223'));
    const d = buildFluidDomain(m);
    const set = buildJets(m, d);
    const gl = fakeCard(), ink = createFluidInk(gl);
    let maxDraws = 0;
    for (let i = 0; i < 8; i++) {
      const queue = jetPackets(set, i * 0.17, 1 / 60);
      const n = ink.pack(queue, d, { least: 0.004 });
      if (n > maxDraws) maxDraws = n;
    }
    assert.equal(maxDraws, 1, `expected *2223 TC to fit in 1 ink draw (copies=${ink.stats().copies}, inks=${ink.stats().inks}), got ${maxDraws}`);
  } finally {
    tcClear();
    tcSetRetryMs(400);
    setJetLook(was);
  }
});
