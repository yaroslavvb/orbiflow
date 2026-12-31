// fields.test.js — the Waves (src/fields.js): the surface's own piece and what its walls cost (field-piece.js), where the waves come from and what a field begins with (field-start.js), and what the card is told for every equation on
// every kind of surface, under a law of colors, of offsets and of a time that turns round. No card: what the steps make of it is `node tools/fields-sweep.mjs`, and the picture the browser section "the Waves".
//
// His asks of Wed 30 Dec 2026: "implement another layer … using other differential equations. Differential equations that obey the color and time symmetries"; and "I want to avoid the visible boundary that defines fundamental domain".
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, doCut, makeModel, parseSignature, piecesOf, refresh, setLen, setTw } from '../src/model.js';
import { baseFluidDomain, scrollLayoutDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { scrollFrameAfter } from '../src/scroll-frame.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcLocate } from '../src/tc-kernel.js';
import { apply3 } from '../src/gl-math.js';
import { farOf, fieldPiece, gridOf, homeOf, isSamePiece, placeOf, pointOf, sourcesOf } from '../src/field-piece.js';
import { startOf, stirOf, stirsOf } from '../src/field-start.js';
import { EQUATIONS, EQUATION_IDS, FIELD_LOOK, buildFields, carryFields, crestAt, equationOf, evenTone, needsOf, shapeOf, sizeOf } from '../src/fields.js';

afterEach(() => tcClear());

const kept = new Map();
const surface = (sig) => { if (!kept.has(sig)) { const model = makeModel(parseSignature(sig)); kept.set(sig, { model, base: baseFluidDomain(model) }); } return kept.get(sig); };
/** The surface with its own domain, and the plan of that law on it, or none. */
function on(sig, law = '') {
  const { model, base } = surface(sig);
  tcClear();
  if (!law) return { model, base, tc: null };
  tcSet({ ...tcParse(law), sig: tcSigOf(model) });
  const tc = tcPlanOn(model, base)?.tc ?? null;
  assert.ok(tc, `${sig} takes the law ${law}`);
  return { model, base, tc };
}
/** Numbers that look like chance, the same at each run. */
const chance = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** Balls, wallpapers, surfaces of the hyperbolic plane, a cusp, a funnel, a strip and a rosette; each with none and with a law of colors, of offsets, of both, or of a time that turns round. */
const VIEWS = [
  ['1'], ['x', 'c2.1_t2.1'], ['*', 't2.r0'], ['*532', 'c2.1.1.1'], ['332', 't3.2.1'], ['o', 'c2.1.0'], ['xx', 'c2.1.0'], ['632', 'c2.1.0'], ['333', 'c3.1.1_t3.1.1'], ['*442', 'c2.1.1.1'], ['*442', 't2.r0.r0.r0'], ['22*', 't2.r0.0.0'], ['2222', 'c4.2.0.2'], ['.'], ['*442', 't2.1.0.0'],
  ['*642', 't2.0.0.1'], ['*642', 'c2.1.0.0_t2.1.0.0'], ['*237', 'c2.1.1.1'], ['3333', 't3.1.0.0'], ['oo', 'c2.1.0.0.0'], ['23i', 'c2.0.1'], ['*23i', 't2.r0.0.0'], ['ffff'], ['22∞'], ['*∞∞'], ['5•'], ['*3•'], ['*333', 'p3.102.021.210'], ['*442', 'p4.1032.0213.0123'],
];
const names = ([sig, law]) => (law ? `${sig} ${law}` : sig);

test('a place finds its home, and what the way there costs, as the group of the surface has it', () => {
  for (const [sig, law] of VIEWS.filter(([, l]) => l)) {
    const { base, tc } = on(sig, law), P = fieldPiece(base, tc), rnd = chance(3);
    let wrong = 0, seen = 0;
    for (let i = 0; i < 300; i++) {
      const r = P.kind === 'E' ? 3 * P.size * rnd() : P.kind === 'H' ? 0.93 * Math.sqrt(rnd()) : 5 * rnd(), a = 2 * Math.PI * rnd(), x = pointOf(P.kind, r * Math.cos(a), r * Math.sin(a)), here = homeOf(P, x, true), there = tcLocate(tc, apply3(P.Out, x));
      if (!there) continue;
      seen++;
      const { t, p, r: back } = P.kinds[here.vi], its = tc.vals[there.vi];
      if (Math.abs(t - its.t / tc.m) > 1e-9 || back !== (its.r ? 1 : 0) || p.some((c, k) => c !== its.p[k])) wrong++;
      assert.ok(farOf(P.kind, apply3(here.G, x), here.x) < 1e-5 * (1 + Math.abs(x[2])), `${sig}: the motion that is given brings the place home`);
      const z = placeOf(P.kind, here.x);
      assert.ok(Math.hypot(...z) <= P.reach(Math.atan2(z[1], z[0])) * (1 + 1e-6) + 1e-9, `${sig}: and its home is in the piece`);
    }
    assert.ok(seen > 200 && !wrong, `${sig} ${law}: ${wrong} of ${seen} places cost otherwise`);
  }
});

test('the piece is as large as the surface', () => {
  // (by the angles of a disc orbifold's corners: 4π/3600ths and the like. Of a ball the whole of it over how many symmetries it has)
  for (const [sig, area] of [['*532', (4 * Math.PI) / 120], ['332', (4 * Math.PI) / 12], ['x', 2 * Math.PI], ['1', 2 * Math.PI], ['*237', Math.PI * (1 - 1 / 2 - 1 / 3 - 1 / 7)], ['*642', Math.PI * (1 - 1 / 6 - 1 / 4 - 1 / 2)], ['3333', 4 * Math.PI * (1 - 2 / 3)], ['oo', 4 * Math.PI]]) {
    const P = fieldPiece(surface(sig).base, null);
    assert.ok(Math.abs(P.area / area - 1) < 0.01, `${sig}: ${P.area.toFixed(4)} for ${area.toFixed(4)}`);
  }
});

test('the box of a piece with a cusp has the tip where it is asked for, and a corner of a high order is looked at in each of its copies', () => {
  for (const sig of ['23i', '*23i', 'iii']) { const P = fieldPiece(surface(sig).base, null), far = (b) => Math.max(Math.hypot(b[0], b[1]), Math.hypot(b[2], b[1]), Math.hypot(b[0], b[3]), Math.hypot(b[2], b[3])); assert.ok(Math.max(...P.wide.map(Math.abs)) > 0.9 && far(P.wide) >= 0.969, `${sig}: ${P.wide.map((x) => x.toFixed(3))}`); }
  const { model, base, tc } = on('2,3,60', 't2.1.0'), sixty = sourcesOf(model, base, fieldPiece(base, tc)).find((s) => s.order === 60);
  assert.ok(sixty.isCore && Math.abs(sixty.turn) === 30, `a sixtieth of a turn costs half the period, and all of it ${sixty.turn} of them`);
});

test('every texel beside one of the piece knows its home, in a sharp corner too', () => {
  // (they were told by how far each lies beyond the piece on its way out of the middle. By a wall that runs nearly that way, in a corner of 30°, the next texel but one was nobody's, and each such corner had a star of dark lines)
  for (const [sig, law] of VIEWS) {
    const { base, tc } = on(sig, law), P = fieldPiece(base, tc), G = gridOf(P, P.size / (P.kind === 'E' ? 60 : 120)), code = (i, j) => G.map[4 * (j * G.w + i) + 3];
    let nobody = 0, own = 0, far = 0;
    for (let j = 1; j < G.h - 1; j++) for (let i = 1; i < G.w - 1; i++) {
      if (code(i, j) !== 1) continue;
      own++;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const c = code(i + a, j + b), x = pointOf(P.kind, G.x0 + (i + a + 0.5) * G.dx, G.y0 + (j + b + 0.5) * G.dx);
        if (c < 0 && x) nobody++;
        if (c >= 0 && c < 1 && c < 0.25) far++;
      }
      assert.ok(i > 0 && j > 0 && i < G.w - 1 && j < G.h - 1);
    }
    assert.equal(own, G.own); assert.equal(nobody, 0, `${names([sig, law])}: a texel beside the piece is nobody's`); assert.equal(far, 0, `${names([sig, law])}: a texel that touches the piece says so`);
    // (each home is a place of the piece, to a texel)
    for (let k = 0; k < G.w * G.h; k++) if (G.map[4 * k + 3] >= 0 && G.map[4 * k + 3] < 1) {
      const u = G.map[4 * k], v = G.map[4 * k + 1], i = Math.round(u), j = Math.round(v);
      let near = false;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near ||= i + a >= 0 && j + b >= 0 && i + a < G.w && j + b < G.h && code(i + a, j + b) === 1;
      assert.ok(near || P.hasIdeal, `${names([sig, law])}: a home far from the piece`);
    }
  }
});

test('a center that costs nothing sends its waves itself, one whose turn costs time alone is a spiral, and about any other each copy has a place of its own', () => {
  let bySide = false;
  const of = (sig, law) => { const { model, base, tc } = on(sig, law), P = fieldPiece(base, tc), sources = sourcesOf(model, base, P); return { P, sources, stirs: stirsOf(P, sources, { wave: 0.4 * P.size, colorOf: () => 0, bySide }) }; };
  // (`bySide`: for the Pool, where copies that are turned over are another's too)
  for (const [sig, law] of VIEWS) for (bySide of [true, false]) {
    const { P, sources, stirs } = of(sig, law);
    assert.equal(stirs.length, sources.length);
    sources.forEach((s, i) => {
      const [first, ...others] = s.around, isMixed = others.some((k) => (bySide && k.f !== first.f) || k.r !== first.r || k.p.some((x, c) => x !== first.p[c])), far = farOf(P.kind, s.x, stirs[i].x), z = placeOf(P.kind, stirs[i].x);
      if (!isMixed && !s.isCore) assert.ok(far < 1e-6 && !stirs[i].arms, `${names([sig, law])}: ${s.kind} ${s.order} sends rings`);
      else if (!isMixed && !s.tip) assert.ok(stirs[i].arms !== 0 || far > 0, `${names([sig, law])}: ${s.kind} ${s.order} turns`);
      else if (!s.tip) assert.ok(far > 1e-3 * P.size && far < 0.5 * P.size, `${names([sig, law])}: about ${s.kind} ${s.order} the place lies beside it (${far})`);
      assert.ok(Math.hypot(...z) <= P.reach(Math.atan2(z[1], z[0])) * (1 + 1e-6) + 1e-9, `${names([sig, law])}: and in the piece`);
    });
  }
  // A quarter of the period at a center of four: one arm. A third at a center of three; and as many the other way as the law goes on by two thirds.
  assert.deepEqual(of('333', 't3.1.1').stirs.map((s) => Math.abs(s.arms)), [1, 1, 1]);
  const both = [of('333', 't3.1.1').stirs[0].arms, of('333', 't3.2.2').stirs[0].arms];
  assert.equal(both[0], -both[1]);
});

test('what a field begins with keeps to the law: a place and its copies are held to one value, later and in the color of each', () => {
  for (const [sig, law] of [['333', 'c3.1.1_t3.1.1'], ['*642', 'c2.1.0.0_t2.1.0.0'], ['22*', 't2.r0.0.0'], ['632', 't2.1.0'], ['o', 'c2.1.0']]) {
    const { model, base, tc } = on(sig, law), P = fieldPiece(base, tc), ways = P.kinds.some((k) => k.r) ? 2 : 1, wave = 0.4 * P.size, sources = sourcesOf(model, base, P), stirs = stirsOf(P, sources, { wave, colorOf: () => 0 }), G = gridOf(P, P.size / 60);
    const { start, pins } = startOf(P, stirs, G, { wave, tiles: P.n, ways }), W = G.w * P.n * ways;
    // each tile that some copy sends has waves, one in size; and no other has any
    for (let t = 0; t < P.n * ways; t++) {
      const isSent = P.kinds.some(({ r, p }) => p[0] + (ways > 1 && r ? P.n : 0) === t);
      let sum = 0, n = 0;
      for (let k = 0; k < G.w * G.h; k++) if (G.map[4 * k + 3] === 1) { const o = 4 * (Math.floor(k / G.w) * W + t * G.w + (k % G.w)); sum += Math.hypot(start[o], start[o + 1]); n++; }
      assert.ok(isSent ? sum / n > 0.6 : sum === 0, `${sig} ${law}: the tile ${t} has ${(sum / n).toFixed(2)}, and ${isSent ? 'is' : 'is not'} sent`);
    }
    // the stir of the pool is the same thing in each copy: what stands at a texel beside the piece is what stands at its home, as that copy has it
    const { pins: stir } = stirOf(P, stirs.map((s) => ({ ...s, late: 0 })), G, { wave, wide: 0.12 * P.size, tiles: P.n, ways, sources });
    let most = 0, off = 0;
    for (let k = 0; k < G.w * G.h; k++) {
      const c = G.map[4 * k + 3];
      if (c < 0 || c === 1) continue;
      const { t, r, p } = P.kinds[G.map[4 * k + 2]], u = G.map[4 * k], v = G.map[4 * k + 1], i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
      if (!(i >= 0 && j >= 0 && i < G.w - 1 && j < G.h - 1)) continue;
      for (let color = 0; color < P.n; color++) for (let way = 0; way < ways; way++) {
        const from = color + P.n * way, to = p[color] + P.n * (ways > 1 && r ? 1 - way : way), at = (x, y, e) => stir[4 * (y * W + from * G.w + x) + e], read = (e) => (1 - g) * ((1 - f) * at(i, j, e) + f * at(i + 1, j, e)) + g * ((1 - f) * at(i, j + 1, e) + f * at(i + 1, j + 1, e));
        const a = (to >= P.n ? 1 : -1) * 2 * Math.PI * t, x = read(0), y = read(1), o = 4 * (Math.floor(k / G.w) * W + to * G.w + (k % G.w));
        most = Math.max(most, Math.hypot(stir[o], stir[o + 1]));
        off = Math.max(off, Math.hypot(stir[o] - (Math.cos(a) * x - Math.sin(a) * y), stir[o + 1] - (Math.cos(a) * y + Math.sin(a) * x)));
      }
    }
    assert.ok(most > 0.05 && off < 0.05, `${sig} ${law}: ${off.toFixed(3)} off, of ${most.toFixed(2)}`);
    assert.ok(pins.some((x) => x !== 0));
  }
});

test('every equation has what the card is to be told, on every kind of surface and under every kind of law', () => {
  for (const [sig, law] of [...VIEWS.map(([s]) => [s]), ...VIEWS.filter(([, l]) => l)]) for (const equation of EQUATION_IDS) {
    const { model, base, tc } = on(sig, law), set = carryFields(null, buildFields(model, base, tc, { equation, size: 1, shape: null })), what = `${names([sig, law])}, ${equation}`, { grid: G } = set;
    assert.ok(set.dx > 0 && set.dt > 0 && set.wave > 0 && set.forms >= 1 && set.forms < 12000 && set.num.length === 16 && set.num.every(Number.isFinite), `${what}: its numbers`);
    assert.ok(G.w <= 262 && G.h <= 262 && G.own > 60, `${what}: a grid of ${G.w} by ${G.h}`);
    assert.ok(set.K >= 1 && set.K <= 8 && set.inks.length >= set.K && set.shows >= 1 && set.shows <= 16 && set.used > 0, `${what}: its inks and its fields`);
    assert.equal(set.K === 1 || !tc || tc.n < 2 || set.K === tc.n, true);
    if (set.begin.start) { assert.equal(set.begin.start.length, 4 * G.w * G.h * set.tiles * set.ways, `${what}: what it begins with is as large as the state`); assert.ok(set.begin.start.every(Number.isFinite) && (set.begin.pins ?? []).every(Number.isFinite), `${what}: numbers`); }
    else assert.equal(typeof set.states, 'function', `${what}: found by the processor`);
    assert.equal(needsOf(equation).by, set.by, `${what}: and the page knows beforehand how it is worked out`);
    for (const dark of [true, false]) assert.ok(evenTone(set, dark).every((v) => v >= 0 && v <= 1), `${what}: its tone in the mean`);
  }
});

test('a law of colors gives each color a field of its own, and the colors that no copy has none', () => {
  const inks = (sig, law, equation) => { const { model, base, tc } = on(sig, law), { K, used, seen, shows } = buildFields(model, base, tc, { equation, size: 1, shape: null }); return { K, used, seen, shows }; };
  assert.deepEqual(inks('632', 'c2.1.0', 'pool'), { K: 2, used: 0b11, seen: 1, shows: 2 });
  assert.deepEqual(inks('2222', 'c4.2.0.2', 'pool'), { K: 4, used: 0b0101, seen: 1, shows: 4 }, 'of four colors that go on by two there are two');
  // (where time turns round, the waves of the copies that run backwards are fields of their own too: rings that run in)
  assert.deepEqual(inks('*442', 't2.r0.r0.r0', 'crystal'), { K: 2, used: 0b1111, seen: 2, shows: 4 });
  assert.deepEqual(inks('*', 'c2.1_t2.r0', 'spirals'), { K: 2, used: 0b1001, seen: 2, shows: 4 }, 'the second color runs backwards, and only that');
});

test('where two walls that do not meet come within a texel or two of one another the water of the Pool runs out, and nowhere else', () => {
  // (a long Length brings two mirrors together: *2225 at 7 opened as an empty dark disc, for the texels between them told one another and rose without end. A reader's find, Thu 31 Dec 2026)
  const lostIn = (sig, len) => {
    const model = makeModel(parseSignature(sig));
    if (len) setLen(model, 1, len);
    const set = carryFields(null, buildFields(model, baseFluidDomain(model), null, FIELD_LOOK)), { grid: { w, h, map }, tiles, ways, begin: { pins } } = set, by = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (map[4 * (j * w + i) + 3] === 1) by.push(pins[4 * (j * w * tiles * ways + i) + 2]);
    return { most: Math.max(...by), share: by.filter((v) => v > 0.01).length / by.length };
  };
  for (const [sig, len] of [['*2225', 7], ['*2223', 7]]) {
    const at = lostIn(sig, len), before = lostIn(sig, 0);
    assert.ok(at.most > 0.03, `${sig} at ${len}: between its two mirrors the water runs out (${at.most})`);
    assert.ok(at.share < 0.5, `${sig} at ${len}: and not in the rest of the piece (${at.share})`);
    assert.equal(before.share, 0, `${sig} as it opens has no such strait`);
  }
});

test('no wave of the Crystal is longer than a torus has room for, whatever its shape', () => {
  // (slides alone leave it none longer than the area over the shortest of them: by the size of the piece alone a torus of six sides was one brown from 1.6 of the size on)
  for (const [len, tw] of [[1, 0], [1.5197, 0.5], [2, 0.5], [0.8, 0]]) {
    const model = makeModel(parseSignature('o'));
    setLen(model, 1, len); setTw(model, 1, tw);
    const base = baseFluidDomain(model), { e1, e2 } = base, area = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]), slides = [e1, e2, [e1[0] + e2[0], e1[1] + e2[1]], [e1[0] - e2[0], e1[1] - e2[1]]], longest = area / Math.min(...slides.map((e) => Math.hypot(...e)));
    for (const size of [1, 1.5, 2]) { const { wave } = buildFields(model, base, null, { equation: 'crystal', size, shape: null }); assert.ok(wave < 1.101 * longest, `Length ${len}, Twist ${tw}, size ${size}: ${(wave / longest).toFixed(2)} of the longest that there is`); }
  }
});

test('a slider goes on from what is there, and one that changes nothing of the field changes nothing on the card', () => {
  const { model, base } = on('3333'), of = (equation, more = {}) => buildFields(model, base, null, { equation, size: 1, shape: null, ...more });
  for (const { id, shape } of EQUATIONS) {
    const one = carryFields(null, of(id)), larger = carryFields(one, of(id, { size: 1.5 })), other = carryFields(one, of(id, { shape: shape.max }));
    assert.equal(one.goesOn, false, `${id} begins`);
    assert.equal(larger.goesOn, true, `${id} in another size goes on`); assert.notEqual(larger.stamp, one.stamp);
    assert.equal(other.goesOn, id !== 'crystal', `${id}: only another crystal begins anew`);
    if (id !== 'crystal') assert.equal(other.begin, one.begin, `${id}: its own number changes nothing of what it stands on`);
  }
  // (how deep the pool is, and how much there is of the second state, are the picture's alone)
  for (const id of ['pool', 'quantum']) assert.equal(of(id, { shape: equationOf(id).shape.max }).stamp, of(id).stamp, id);
  assert.equal(carryFields(of('pool'), of('crystal')).goesOn, false, 'another equation begins');
  assert.equal(carryFields(of('pool'), null), null);
});

/** The sets of the model `m` before a cut about the ends i and j of its first part that can be cut, and after it: the piece stays where it stood (page-cuts.js). */
function cutOn(m, i, j, of) {
  const own = baseFluidDomain(m), sets = of(own).map((set) => carryFields(null, set)), { ends } = piecesOf(m).find((p) => p.ends?.length > 3), before = { kind: m.kind, st: m.st, geo: m.geo };
  doCut(m, ends[i], ends[j]); refresh(m);
  const now = baseFluidDomain(m), next = scrollLayoutDomain(m, scrollFrameAfter(before, own, m, now), now);
  return of(next).map((to, k) => [sets[k], carryFields(sets[k], to)]);
}
test('after a cut the card is told nothing anew: the piece is known again on every surface, and its grid has as many lines, whatever the last digits are', () => {
  // (told by words of four digits three and four handles were another piece after one cut of four, and the Storm leapt 46 s ahead; and a grid just as wide as it may be came out a line wider, and was handed what the narrower one is held by.
  // Two readers' finds, Thu 31 Dec 2026)
  // (cuts that put the far walls farthest off, by a fifth of a thousandth, and such as made the grid of the smallest waves a line wider)
  for (const [sig, len, i, j] of [['oooo', 1.37, 0, 4], ['oooo', 0, 0, 5], ['ooo', 3.1, 0, 5], ['ooo', 0, 1, 2], ['222i', 0, 0, 2], ['22222', 0, 0, 2]]) {
    const m = makeModel(parseSignature(sig));
    if (len) { setLen(m, cutsOf(m)[0].id, len); refresh(m); }
    for (const [set, to] of cutOn(m, i, j, (own) => [['storm', 1], ['spirals', 0.5]].map(([equation, size]) => buildFields(m, own, null, { equation, size, shape: null })))) {
      const what = `${sig}${len ? ` at ${len}` : ''}, ${set.equation}`;
      assert.ok(isSamePiece(set.piece, to.piece), `${what}: the same piece`);
      assert.deepEqual([to.grid.w, to.grid.h, to.stamp === set.stamp, to.goesOn], [set.grid.w, set.grid.h, true, true], `${what}: the same field`);
    }
  }
});
test('a slow slide of a Length is a slide: the field is told of it before its walls have gone a thousandth of their way', () => {
  for (const [sig, step] of [['oo', 1e-4], ['*22222', 1e-3], ['o', 1e-2]]) {
    const m = makeModel(parseSignature(sig)), [c] = cutsOf(m), of = () => buildFields(m, baseFluidDomain(m), null, { equation: 'spirals', size: 1, shape: null });
    let set = carryFields(null, of()), told = 0;
    for (let i = 1; i <= 40; i++) {
      setLen(m, c.id, c.len + i * step); refresh(m);
      const next = carryFields(set, of());
      if (next.stamp !== set.stamp) told++;
      assert.ok(isSamePiece(next.first ?? next.piece, next.piece), `${sig}: the card's numbers are of this piece, or as good as`);
      set = next;
    }
    assert.ok(told >= 3, `${sig} by ${step}: told ${told} times`);
  }
});

test('the sizes and the numbers of an address are held to the steps of their sliders', () => {
  assert.deepEqual([sizeOf(1.03), sizeOf(9), sizeOf(0), sizeOf(NaN), sizeOf(null)], [1.05, 2, 0.5, null, null]);
  for (const { id, shape } of EQUATIONS) assert.deepEqual([shapeOf(id, shape.max + 9), shapeOf(id, shape.min - 9), shapeOf(id, shape.value), shapeOf(id, undefined)], [shape.max, shape.min, shape.value, null], id);
  assert.equal(equationOf('no such').id, FIELD_LOOK.equation);
});

test('a wave is at its height in a copy as much later as the law says', () => {
  const { model, base, tc } = on('333', 't3.1.1'), set = buildFields(model, base, tc, FIELD_LOOK);
  assert.deepEqual(crestAt(set, null), { every: set.period, at: 0 });
  for (const v of tc.vals) assert.ok(Math.abs(crestAt(set, v).at - (set.period * v.t) / tc.m) < 1e-12);
});

test('what a source holds of a field that goes on is what it holds of one that begins, to the bit, wherever it is: beside its places alone it is looked for under a slider', () => {
  // (a step of the Size on ffff searched the whole piece for them, 110 to 230 ms: a reader's find of Thu 31 Dec 2026)
  for (const sig of ['632', '*442', '3333', 'ffff', 'oo', '222222222222', '23i', 'iiii', '*iii', 'oii', '532', '22*']) for (const size of [0.5, 1, 1.7]) {
    const { model, base } = on(sig, null), set = buildFields(model, base, null, { equation: 'spirals', size, shape: null }), all = set.make(set.grid, true).pins, few = set.make(set.grid, false).pins;
    assert.ok(all.some((x) => x !== 0), `${sig}: something is held`); assert.deepEqual(few, all, `${sig} at ${size}`);
  }
});
