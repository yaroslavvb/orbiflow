// weaving.test.js — how the weave is shown (src/weaving.js): a band's colour is what its geodesic parts, the same
// however the surface is cut; bands through a handle are told by the handle's waist; the pile keeps its order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weave, linesOf, bandOf, crossingsOf } from '../src/weave.js';
import { partOf, rankOf, colorOf, groupsOf, crossOf, rightRun, shadeOf, rampOf, rampStep, tellColours, PARTS, PLAIN, ALONE, THROUGH, RAMPS, RAMP_SPAN, RAMP_STEPS } from '../src/weaving.js';
import { makeModel, parseSignature, decode, featuresOf, isCorner, piecesOf, doCut, setTw, setLen, refresh } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { createPageWeave } from '../src/page-weave.js';
import { rng } from './support.js';

const model = (sig) => (/=/.test(sig) ? decode(sig) : makeModel(parseSignature(sig)));
const copy = (m) => refresh({ kind: m.kind, st: structuredClone(m.st) });
function withCut(m) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (open) doCut(m, open.ends[0], open.ends[1]); return m; }
function shaken(m, R, amount = 1) {
  const c = copy(m);
  for (const [id, cut] of Object.entries(c.st.cuts)) {
    if (cut.arc !== undefined) continue;
    setLen(c, id, Math.min(4.2, Math.max(1, cut.len * (1 + amount * (R() - 0.5) * 0.7))), true);
    if (cut.mir === undefined) setTw(c, id, amount * (R() - 0.5) * 0.9, true);
  }
  return refresh(c);
}
/** A picture as the page makes it: the weave, its lines within R, the copies of the point features and the places on the waists. */
function picture(m, R = 4.6, opts = {}) {
  const W = weave(m, null, { W0: 0.055, ...opts });
  const hyp = m.kind === 'H', raw = hyp ? scene(m, R) : null, lines = hyp ? linesOf(m, W, raw.tiles, R) : linesOf(m, W, null, R);
  const feats = featuresOf(m), pointy = feats.map((x, i) => ({ x, i })).filter((q) => q.x.kind === 'cone' || q.x.kind === 'cusp'), at = new Map(pointy.map((q, j) => [q.i, j]));
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  if (hyp) {
    for (const c of raw.cones) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    for (const c of raw.cusps || []) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  }
  const waists = hyp ? Object.entries(m.st.cuts).filter(([, q]) => q.o !== undefined).map(([id, q]) => [id, q.o]) : [];
  const through = (c) => { if (!c.word) return 0; const n = crossingsOf(m, c); let bits = 0; for (const [id, o] of waists) if ((n[id] || 0) & 1) bits |= 1 << o; return bits; };
  const plain = (c) => hyp && c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  return { W, lines, pts, wit, nF: at.size, through, plain, colors: pointy.map((q) => q.x.color) };
}
/** The colour of every class that has a width, with its length: [[length to six places, colour], ...], sorted. */
function coloursOf(m, R = 4.6) {
  const p = picture(m, R), memo = new Map();
  const groups = groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { colors: p.colors, through: p.through, plain: p.plain, wit: p.wit });
  const out = [];
  p.W.classes.forEach((c, k) => { if (bandOf(p.W, k).half > 1e-4 && memo.has(c.key)) out.push([c.len.toFixed(5), memo.get(c.key)]); });
  return { list: out.sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)), groups, p, memo };
}

test('rankOf: four features are parted two and two in three ways, in the order PQ|RS, PR|QS, PS|QR', () => {
  // (the mask: the features on the side away from P, as bits)
  assert.equal(rankOf({ sep: true, mask: 0b1100 }, 4), 0);
  assert.equal(rankOf({ sep: true, mask: 0b1010 }, 4), 1);
  assert.equal(rankOf({ sep: true, mask: 0b0110 }, 4), 2);
  assert.equal(rankOf({ sep: true, mask: 0b1000 }, 4), -2, 'one feature alone on a side is no pairing');
  assert.equal(rankOf({ sep: true, mask: 0 }, 4), -2);
  assert.equal(rankOf({ sep: false, mask: 0 }, 4), -1);
  assert.equal(rankOf(null, 4), -1);
  // five features: ten ways with two or more on each side, each with a rank of its own
  const seen = new Set();
  for (let mask = 2; mask < 32; mask += 2) { const r = rankOf({ sep: true, mask }, 5); if (r >= 0) { assert.ok(!seen.has(r)); seen.add(r); } }
  assert.equal(seen.size, 10);
});

test('colorOf: a pairing has its colour; one feature alone on a side gives its own; none, the colour of a band that only carves off handles; a band that divides nothing is gray', () => {
  const own = ['#111111', '#222222', '#333333', '#444444'];
  assert.equal(colorOf({ sep: true, mask: 0b1100 }, 4, own), PARTS[0]);
  assert.equal(colorOf({ sep: true, mask: 0b1010 }, 4, own), PARTS[1]);
  assert.equal(colorOf({ sep: true, mask: 0b0110 }, 4, own), PARTS[2]);
  assert.equal(colorOf({ sep: true, mask: 0b1000 }, 4, own), own[3]);
  assert.equal(colorOf({ sep: true, mask: 0b1110 }, 4, own), own[0], 'P alone on its side');
  assert.equal(colorOf({ sep: true, mask: 0 }, 2, own), ALONE);
  assert.equal(colorOf({ sep: false, mask: 0 }, 4, own), PLAIN);
  assert.equal(colorOf(null, 4, own), PLAIN);
});

test('four cone points or cusps: every band parts them two and two, and the first cut, which parts P and Q from R and S, is blue', () => {
  for (const sig of ['3333', '2345', '2223', '23i4', '2ii3']) {
    const m = model(sig), { p, memo } = coloursOf(m);
    let shown = 0;
    p.W.classes.forEach((c, k) => {
      if (!(bandOf(p.W, k).half > 1e-4)) return;
      shown++;
      const part = partOf(p.lines, k, p.pts, p.nF, p.wit);
      assert.ok(part && part.sep, `${sig}: class ${k} divides the surface`);
      const r = rankOf(part, 4);
      assert.ok(r >= 0 && r <= 2, `${sig}: class ${k} parts the four features two and two (mask ${part.mask.toString(2)})`);
      assert.equal(memo.get(c.key), PARTS[r]);
    });
    assert.ok(shown >= 2, `${sig}: ${shown} bands`);
    const first = p.W.classes.find((c) => c.cut !== undefined);
    assert.ok(first, `${sig}: the cut the surface starts with is a class`);
    assert.equal(memo.get(first.key), PARTS[0], `${sig}: the cut that parts P, Q from R, S is blue`);
  }
  // 3333: all three pairings are in sight
  const { list } = coloursOf(model('3333'));
  assert.deepEqual([...new Set(list.map((x) => x[1]))].sort(), PARTS.slice(0, 3).sort());
});

test('a band keeps its colour whatever cut is made, and while the numbers move', () => {
  const R = rng(7);
  for (const sig of ['3333', '2345', '23456', 'o33', 'o234', '2i34']) {
    const m = model(sig), before = coloursOf(m).list;
    const cut = withCut(copy(m)), after = coloursOf(cut).list;
    assert.deepEqual(after, before, `${sig}: the same lengths in the same colours after a Cut`);
    // the numbers moved a little: the classes are the same ones (a refresh, no search), and each keeps its colour
    const p = picture(m), memo = new Map(), opts = { colors: p.colors, through: p.through, plain: p.plain, wit: p.wit };
    groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, opts);
    const moved = shaken(m, R, 0.12), W2 = weave(moved, p.W), memo2 = new Map(), q = picture(moved);
    assert.ok(!W2.fresh, `${sig}: a refresh`);
    const lines2 = linesOf(moved, W2, scene(moved, 4.6).tiles, 4.6);
    groupsOf(W2, lines2, bandOf, q.pts, q.nF, memo2, { colors: q.colors, through: q.through, plain: q.plain, wit: q.wit });
    let same = 0;
    for (const [key, colour] of memo2) if (memo.has(key)) { assert.equal(colour, memo.get(key), `${sig}: class ${key} after the numbers moved`); same++; }
    assert.ok(same >= 2, `${sig}: ${same} classes compared`);
  }
});

test('tellColours: what is in sight tells a band its colour where no wider scene could say otherwise, and for the others one is asked, once for each band', () => {
  /** A picture that goes R out tells the bands' colours, with a scene 6.6 wide behind it: the colours by the bands' lengths, and how often that was asked. */
  const tell = (m, R, divides, memo = new Map()) => {
    const near = picture(m, R), wide = picture(m, 6.6), opts = { colors: near.colors, through: near.through, plain: near.plain, divides };
    let asked = 0;
    const once = () => { const was = asked; tellColours(near.W, bandOf, near, () => { asked++; return wide; }, near.nF, memo, opts); return asked - was; };
    const n = once();
    return { n, once, near, memo, list: near.W.classes.filter((c, k) => bandOf(near.W, k).half > 0).map((c) => `${c.len.toFixed(5)} ${memo.get(c.key)}`).sort() };
  };
  let wide = 0;
  for (const [sig, divides] of [['3333', true], ['22222', true], ['2223', true], ['oo33', false], ['o22', false], ['oo', false]]) {
    const m = model(sig), whole = tell(m, 6, divides), small = tell(m, 0.8, divides);
    // (four cone points in sight say all there is to say of 3333. That a band falls on one side of a handle is only known from farther off)
    assert.equal(whole.n, divides ? 0 : 1, `${sig}, all of it in sight: ${whole.n} wide scenes`);
    assert.ok(small.n <= 1, `${sig}, a small window: ${small.n} wide scenes`); wide += small.n;
    assert.ok(whole.list.length > 1 && !whole.list.some((l) => l.endsWith('undefined')), `${sig}: ${whole.list}`);
    assert.deepEqual(small.list, whole.list, `${sig}: the small window has the colours of the whole`);
    assert.equal(small.once(), 0, `${sig}: they are kept`);
  }
  assert.ok(wide >= 4, `${wide} of six small windows do not say all`);
  // (one that not even the wide scene tells is not asked for again, and stays without a colour)
  const m = model('3333'), near = picture(m, 0.8), memo = new Map(), none = { lines: [], pts: [], wit: [] };
  let asked = 0;
  for (let i = 0; i < 3; i++) tellColours(near.W, bandOf, none, () => { asked++; return none; }, near.nF, memo, { colors: near.colors, through: near.through, plain: near.plain, divides: true });
  assert.deepEqual([asked, memo.size], [1, 0]);
});

test('handles: a band that runs through a handle crosses its waist an odd number of times, and no band that divides the surface does', () => {
  const R = rng(11);
  const FIRST = 'k=oo33&p=bBc.0ad.cde.e1A&c=2_0.264_1_o0/2_0_2_o1/3.6_0.13428_0/2.17_-0.218_3/7.10763_-0.22626_0';
  for (const sig of ['o33', 'oo', 'o2222', 'oo33', 'o234', FIRST]) {
    for (let round = 0; round < 2; round++) {
      const m = round ? shaken(model(sig), R, 0.5) : model(sig), name = sig.slice(0, 12) + (round ? ' (shaken)' : '');
      const p = picture(m, 4.6), wide = picture(m, 6.2);
      const handles = new Set(Object.values(m.st.cuts).filter((q) => q.o !== undefined).map((q) => q.o));
      const ran = new Set();
      wide.W.classes.forEach((c, k) => {
        const bits = wide.through(c), part = partOf(wide.lines, k, wide.pts, wide.nF, wide.wit);
        for (const o of handles) if (bits >> o & 1) ran.add(o);
        // (seen from far enough, what divides and what does not is plain, and the word must agree. A waist itself is
        // left out: the places that would tell lie on its own lines, and the page knows a waist without looking.)
        if (wide.plain(c)) return;
        if (part && part.sep) assert.equal(bits, 0, `${name}: class ${k} divides the surface and crosses no waist an odd number of times`);
        if (bits) assert.ok(!part || !part.sep, `${name}: class ${k} runs through a handle and does not divide`);
      });
      // (as a surface starts, a band runs through every handle; with a short waist the bands through it are too long to keep)
      if (!round && !/=/.test(sig)) assert.equal(ran.size, handles.size, `${name}: a band runs through every handle`);
      // at the picture's own radius the places on the waists tell as much as the wide look does, for every band with a width
      p.W.classes.forEach((c, k) => {
        if (!(bandOf(p.W, k).half > 0.004) || p.through(c) || p.plain(c)) return;
        const near = partOf(p.lines, k, p.pts, p.nF, p.wit), far = partOf(wide.lines, k, wide.pts, wide.nF, wide.wit);
        if (near && far) assert.equal(near.sep, far.sep, `${name}: class ${k} (${(c.len / p.W.lmin).toFixed(3)} lmin), near and far`);
      });
    }
  }
});

test('handles: the colours. A waist is gray, a band through the first handle amber, through the second sky; what parts the handles from the rest has the colour of nothing', () => {
  const { memo, p } = coloursOf(model('oo'));
  const by = new Map();
  p.W.classes.forEach((c) => { if (memo.has(c.key)) by.set(c, memo.get(c.key)); });
  for (const [c, colour] of by) {
    const bits = p.through(c);
    if (bits) assert.equal(colour, THROUGH[bits - 1]);
    else if (p.plain(c)) assert.equal(colour, PLAIN);
  }
  assert.ok([...by.values()].includes(THROUGH[0]) && [...by.values()].includes(THROUGH[1]) && [...by.values()].includes(PLAIN));
  // (the class that parts the two handles: it divides, with nothing to name on either side)
  const parts = p.W.classes.find((c) => c.cut !== undefined && !p.plain(c));
  assert.ok(parts && memo.get(parts.key) === ALONE, 'the cut between the two handles');
  // one handle and two cone points: the cut that carves the handle off divides, with both cone points on one side
  const o33 = coloursOf(model('o33'));
  const carve = o33.p.W.classes.find((c) => c.cut !== undefined && !o33.p.plain(c));
  assert.equal(o33.memo.get(carve.key), ALONE);
});

test('the bands through one handle are told apart by their lengths: the shortest has the handle\'s colour, a longer one a colour farther along its ramp', () => {
  // the ramp itself: it starts at the set's colour, ends at its last from RAMP_SPAN on, and has no step larger than its neighbours'
  for (let bits = 1; bits <= 7; bits++) {
    const r = rampOf(bits);
    assert.equal(r[0], THROUGH[bits - 1], `the ramp of the handles ${bits} starts at their colour`);
    assert.equal(shadeOf(bits, 0), THROUGH[bits - 1]);
    assert.equal(shadeOf(bits, RAMP_SPAN), r[r.length - 1]);
    assert.equal(shadeOf(bits, 5), r[r.length - 1], 'beyond the span: the last colour');
    assert.equal(shadeOf(bits, -0.1), r[0]);
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    let far = 0, seen = new Set();
    for (let i = 0; i < RAMP_STEPS; i++) {
      const a = rgb(shadeOf(bits, (RAMP_SPAN * i) / RAMP_STEPS)), b = rgb(shadeOf(bits, (RAMP_SPAN * (i + 1)) / RAMP_STEPS));
      far = Math.max(far, Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]));
      seen.add(shadeOf(bits, (RAMP_SPAN * i) / RAMP_STEPS));
    }
    assert.ok(far <= 40 && seen.size === RAMP_STEPS, `the ramp of the handles ${bits}: ${seen.size} colours, no step larger than ${far} of 765`);
  }
  assert.ok(RAMPS.every((r, i) => r[0] === THROUGH[i]) && rampStep(0) === 0 && rampStep(RAMP_SPAN) === 1 && rampStep(RAMP_SPAN / 2) === 0.5);
  // on surfaces: every band through a set of handles has the colour its length stands for, measured from the
  // shortest band through that set; the shortest has the set's own; two of one length have one colour
  for (const sig of ['o33', 'oo', 'o2222', 'o234']) {
    const { p, memo } = coloursOf(model(sig)), least = new Map(), seen = new Map();
    p.W.classes.forEach((c) => { const b = p.through(c); if (b > 0 && !p.plain(c) && !(c.len >= least.get(b))) least.set(b, c.len); });
    assert.ok(least.size >= 1, `${sig}: a band runs through a handle`);
    let told = 0;
    p.W.classes.forEach((c, k) => {
      const b = p.through(c);
      if (!(b > 0) || !memo.shown.has(c.key) || !(bandOf(p.W, k).half > 0)) return;
      assert.equal(memo.fam.get(c.key), b, `${sig}: which handles class ${k} runs through`);
      assert.equal(memo.get(c.key), THROUGH[b - 1], `${sig}: the kind of class ${k} is its handles' colour`);
      assert.equal(memo.shown.get(c.key), shadeOf(b, c.len / least.get(b) - 1), `${sig}: class ${k}, ${(c.len / least.get(b)).toFixed(3)} times the shortest through its handles`);
      if (Math.abs(c.len - least.get(b)) < 1e-9) assert.equal(memo.shown.get(c.key), THROUGH[b - 1], `${sig}: the shortest band through a handle has the handle's colour`);
      const was = seen.get(b + ':' + c.len.toFixed(6));
      if (was !== undefined) assert.equal(memo.shown.get(c.key), was, `${sig}: two bands of one length`);
      seen.set(b + ':' + c.len.toFixed(6), memo.shown.get(c.key));
      told++;
    });
    assert.ok(told >= 2, `${sig}: ${told} bands through handles`);
    // more than one colour among the bands through the first handle, as the surface starts
    const first = new Set();
    p.W.classes.forEach((c) => { if (p.through(c) === 1 && memo.shown.has(c.key)) first.add(memo.shown.get(c.key)); });
    assert.ok(first.size >= 2, `${sig}: the bands through the first handle are of ${first.size} colours (${[...first].join(' ')})`);
    // a band that runs through no handle has the colour of its kind
    p.W.classes.forEach((c) => { if (!(p.through(c) > 0) && memo.shown.has(c.key) && memo.has(c.key)) assert.equal(memo.shown.get(c.key), memo.get(c.key)); });
  }
});

test('the colour of a band through a handle moves with the numbers by small steps, and does not depend on what is in sight', () => {
  const R = rng(11), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  for (const sig of ['o33', 'oo']) {
    const m = model(sig), p = picture(m), memo = new Map(), opts = { colors: p.colors, through: p.through, plain: p.plain, wit: p.wit };
    groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, opts);
    // a narrower look at the same surface: fewer lines, the same colours
    const near = picture(m, 2.6), memo2 = new Map();
    groupsOf(near.W, near.lines, bandOf, near.pts, near.nF, memo2, { colors: near.colors, through: near.through, plain: near.plain, wit: near.wit });
    let both = 0;
    for (const [key, colour] of memo2.shown) if (memo.shown.has(key) && memo.fam.get(key) > 0) { assert.equal(colour, memo.shown.get(key), `${sig}: class ${key} seen from near and from far`); both++; }
    assert.ok(both >= 1, `${sig}: ${both} bands through a handle compared`);
    // the numbers moved a very little: no band's colour moves by more than two steps of its ramp
    const moved = shaken(m, R, 0.004), W2 = weave(moved, p.W), q = picture(moved), memo3 = new Map();
    assert.ok(!W2.fresh, `${sig}: a refresh`);
    groupsOf(W2, linesOf(moved, W2, scene(moved, 4.6).tiles, 4.6), bandOf, q.pts, q.nF, memo3, { colors: q.colors, through: q.through, plain: q.plain, wit: q.wit });
    let same = 0;
    for (const [key, colour] of memo3.shown) {
      if (!memo.shown.has(key) || !(memo.fam.get(key) > 0)) continue;
      const a = rgb(colour), b = rgb(memo.shown.get(key)), d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      assert.ok(d <= 80, `${sig}: class ${key} went from ${memo.shown.get(key)} to ${colour} when the numbers moved by 0.004`);
      same++;
    }
    assert.ok(same >= 1, `${sig}: ${same} bands compared`);
  }
});

test('three features: no simple closed geodesic, so nothing to weave unless the others are asked for; then each class has a colour by its place', () => {
  for (const sig of ['237', '555', '23i', 'iii']) {
    const m = model(sig);
    assert.ok(!(weave(m, null, { W0: 0.055 }).lmin > 0), `${sig}: no simple class`);
    const p = picture(m, 4.2, { simple: false, CUT: 1.4, FADE0: 1.15 }), memo = new Map();
    assert.ok(p.W.lmin > 0 && p.W.classes.length >= 1, `${sig}: ${p.W.classes.length} classes`);
    const groups = groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { loose: true });
    assert.ok(groups.length >= 1);
    p.W.classes.forEach((c, k) => { if (memo.has(c.key)) assert.equal(memo.get(c.key), PARTS[k % PARTS.length]); });
    // (few enough to read: with the page's cut, at most nine classes have a width)
    assert.ok(p.W.classes.filter((c, k) => bandOf(p.W, k).half > 0).length <= 9, `${sig}: ${p.W.classes.filter((c, k) => bandOf(p.W, k).half > 0).length} classes with a width`);
  }
});

test('the pile: one group a colour, in a fixed order from the bottom, and a chosen class once more on top', () => {
  const m = withCut(model('o2345')), p = picture(m), memo = new Map();
  const lit = (c) => c.cut !== undefined;
  const groups = groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { colors: p.colors, through: p.through, plain: p.plain, wit: p.wit, lit });
  const base = groups.filter((g) => !g.on), on = groups.filter((g) => g.on);
  assert.equal(new Set(base.map((g) => g.color + '@' + g.z)).size, base.length, 'one group a colour (and place in the pile)');
  assert.ok(on.length >= 1 && groups.indexOf(on[0]) >= base.length, 'the chosen ones last');
  // the order: gray at the bottom, then the colours of the parts from the last to the first. The bands through a
  // handle lie where the handle's colour does, the longer the higher, below the next colour of the parts.
  const tier = (c) => (c === PLAIN ? 0 : PARTS.includes(c) ? PARTS.length - PARTS.indexOf(c) : 0.5);
  for (let i = 1; i < base.length; i++) assert.ok(base[i - 1].z <= base[i].z, `${base[i - 1].color} under ${base[i].color}`);
  const shades = new Set();
  p.W.classes.forEach((c) => { if (memo.fam.get(c.key) > 0 && memo.shown.has(c.key)) shades.add(memo.shown.get(c.key)); });
  assert.ok(shades.size >= 1, 'a band through the handle is in sight');
  for (const g of base) {
    if (shades.has(g.color) && g.z !== tier(g.color)) assert.ok(g.z >= tier(THROUGH[0]) && g.z < tier(THROUGH[0]) + 1, `a band through the handle lies at ${g.z}`);
    else assert.equal(g.z, tier(g.color), `${g.color} lies where its colour does`);
  }
  // the same picture asked for again, the groups in the same order with the same lines
  const again = groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { colors: p.colors, through: p.through, plain: p.plain, wit: p.wit, lit });
  assert.deepEqual(again.map((g) => [g.color, g.lines.length, !!g.on]), groups.map((g) => [g.color, g.lines.length, !!g.on]));
  // a class that grows: its lines are narrower by its share, and one with no width is left out
  const half = groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { grow: () => 0.5 }), none = groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { grow: () => 0 });
  const widest = (gs) => Math.max(0, ...gs.flatMap((g) => g.lines.map((l) => l.half)));
  assert.ok(Math.abs(widest(half) - 0.5 * widest(groups)) < 1e-12 && none.length === 0);
});

test('2222, the flat one: the lines through P and Q are blue, those through P and R orange, through P and S purple', () => {
  const m = model('2222'), W = weave(m, null, { W0: 0.055 }), R = 3;
  const lines = linesOf(m, W, null, R);
  assert.ok(lines.length > 6);
  const colours = new Set(), memo = new Map();
  const pts = flatPoints(m, R);
  assert.ok(pts.length >= 8, `${pts.length} cone points in sight`);
  const groups = groupsOf(W, lines, bandOf, pts, 4, memo, {});
  for (const g of groups) colours.add(g.color);
  W.classes.forEach((c, k) => {
    if (!(bandOf(W, k).half > 0)) return;
    const part = partOf(lines, k, pts, 4);
    assert.ok(part && part.sep && rankOf(part, 4) >= 0, `class ${c.key}: mask ${part && part.mask.toString(2)}`);
  });
  assert.ok(colours.has(PARTS[0]) && colours.has(PARTS[1]) && colours.has(PARTS[2]), [...colours].join(' '));
  const cut = W.classes.find((c) => c.cut !== undefined);
  assert.equal(memo.get(cut.key), PARTS[0], 'the cut of the pillow parts P, Q from R, S');
});

/** The copies of the pillow's four cone points within R of the plane's middle, as the page's scene lists them. */
function flatPoints(m, R) {
  const pts = [];
  // (pattern.js scene gives the flat plane's cones as { f, p: [x, y] })
  const raw = scene(m, R);
  for (const c of raw.cones) if (Math.hypot(c.p[0], c.p[1]) < R) pts.push({ f: c.f, p: [c.p[0], c.p[1]] });
  return pts;
}

// ---- a polygon of mirrors: the corners are what a band parts (his notes of Fri 4 Dec 2026, 14:19, "the star 2223.
// if I turn on the weave, the weave is quite boring. Everything is the same color. I think I want this to be
// different colors", and of Sat 5 Dec, 22:22, "it's nicer when they are different colors")

/** A picture of a polygon of mirrors as the page makes it since Sun 6 Dec 2026: its corners are among the points. */
function cornerPicture(m, R = 4.6) {
  const W = weave(m, null, { W0: 0.055 });
  const raw = scene(m, R), lines = linesOf(m, W, raw.tiles, R);
  const feats = featuresOf(m).map((x, i) => ({ x, i }));
  const pointy = feats.filter((q) => q.x.kind === 'cone' || q.x.kind === 'cusp'), cornery = feats.filter((q) => q.x.kind === 'corner' || q.x.kind === 'ideal-corner');
  const at = new Map(pointy.map((q, j) => [q.i, j])), cornerAt = new Map(cornery.map((q, j) => [q.x.corner, pointy.length + j]));
  const lim = Math.cosh(R - 0.05), pts = [];
  for (const c of raw.cones) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const c of raw.corners || []) { const j = cornerAt.get(c.k); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  const side = (on) => rightRun(on, m.st.corners, (k) => cornerAt.get(k));
  return { W, lines, pts, nF: pointy.length + cornery.length, cornerAt, side, colors: pointy.concat(cornery).map((q) => q.x.color) };
}
const shownOf = (p) => p.W.classes.map((c, k) => ({ c, k })).filter((q) => bandOf(p.W, q.k).half > 0);
const bitsOf = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };

test('rightRun: a run of sides that ends at two right angles, through corners of odd order only', () => {
  const id = (k) => k, set = (...ks) => ks.reduce((a, k) => a | (1 << k), 0);
  const q = [2, 2, 2, 3];                                                    // (∗2223)
  assert.equal(rightRun(set(0, 1), q, id), true, 'the side between corners 0 and 1, both right angles');
  assert.equal(rightRun(set(1, 2), q, id), true, 'the side between corners 1 and 2');
  assert.equal(rightRun(set(2, 3), q, id), false, 'a side that ends at the corner of order 3: the line runs on there');
  assert.equal(rightRun(set(3, 0), q, id), false, 'the other side at that corner');
  assert.equal(rightRun(set(2, 3, 0), q, id), true, 'the two sides at the corner of order 3, as one line from right angle to right angle');
  assert.equal(rightRun(set(0, 1, 2), q, id), false, 'two sides that meet at a right angle are two lines, not one');
  assert.equal(rightRun(set(0, 1, 2, 3), q, id), false, 'the whole polygon is no run');
  assert.equal(rightRun(set(1), q, id), false, 'one corner is no side');
  assert.equal(rightRun(0, q, id), false, 'no corner is no side');
  assert.equal(rightRun(set(0, 2), q, id), false, 'two corners that are not neighbours');
  const p = [2, 2, 2, 2, 2];                                                 // (∗22222)
  for (let k = 0; k < 5; k++) assert.equal(rightRun(set(k, (k + 1) % 5), p, id), true, `side ${k} of the pentagon of right angles`);
  assert.equal(rightRun(set(4, 0), p, id), true, 'the side that closes the ring');
  assert.equal(rightRun(set(3, 4, 0, 1), p, id), false, 'three sides of it');
  assert.equal(rightRun(set(0, 1) | set(3, 4), p, id), false, 'two runs at once: the corners between them are not all in one');
  assert.equal(rightRun(set(0, 1), [2, 4, 2, 3], id), false, 'a side that ends at a corner of order 4: the line turns back there, but not at a right angle to the next side');
  assert.equal(rightRun(set(0, 1), [2, Infinity, 2, 3], id), false, 'a side that ends at a corner at infinity');
  assert.equal(rightRun(set(2, 3, 0), [2, 2, 2, Infinity], id), false, 'nor through one');
  assert.equal(rightRun(set(0, 1), [2, 2], id), false, 'fewer than three corners');
  // (the corners' numbers among the features come after the cone points': bits by `at`)
  const at = (k) => 3 + k;
  assert.equal(rightRun((1 << 3) | (1 << 4), q, at), true, 'corners 0 and 1, numbered 3 and 4 among the features');
  assert.equal(rightRun(set(0, 1), q, at), false, 'bits that are no corner');
  assert.equal(rightRun(set(0, 1), q, (k) => (k === 1 ? undefined : k)), false, 'a corner with no number is in no run');
});

test('∗2223: its bands part the corners, in blue and purple; a side between two right angles has the colour of its two corners', () => {
  const m = model('*2223'), p = cornerPicture(m);
  assert.equal(p.nF, 4, 'four corners, no cone point');
  assert.ok(p.pts.length >= 8, `${p.pts.length} copies of the corners in sight`);
  const shown = shownOf(p), memo = new Map();
  assert.ok(shown.length >= 2, `${shown.length} classes with a width`);
  groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { colors: p.colors, side: p.side });
  const cols = shown.map((q) => memo.get(q.c.key));
  assert.ok(cols.every((c) => c && c !== PLAIN), `no band is gray: ${cols.join(' ')}`);
  assert.deepEqual([...new Set(cols)].sort(), [PARTS[0], PARTS[2]].sort(), 'blue and purple');
  const mir = shown.filter((q) => q.c.mirror);
  assert.ok(mir.length >= 1, 'a band lies along a mirror');
  for (const q of mir) {
    const part = partOf(p.lines, q.k, p.pts, p.nF, []);
    assert.ok(part && part.sep && part.on, `the class ${q.c.key} runs through corners: ${JSON.stringify(part)}`);
    assert.equal(bitsOf(part.on), 2, 'two of them');
    assert.equal(part.mask, part.on & 1 ? ((1 << p.nF) - 1) & ~part.on : part.on, 'its mask is the side away from the first feature');
    assert.equal(p.side(part.on), true, 'and they are right angles');
  }
  // (no two bands of one colour cross)
  for (const a of shown) for (const b of shown) if (a.k < b.k && memo.get(a.c.key) === memo.get(b.c.key)) assert.notEqual(crossOf(p.W, a.c, b.c), true, `${a.c.key} and ${b.c.key}, both ${memo.get(a.c.key)}, cross`);
  // (without the rule, as on every surface that is no polygon of mirrors alone: gray along a mirror, as it was)
  const memo0 = new Map();
  groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo0, { colors: p.colors });
  for (const q of mir) assert.equal(memo0.get(q.c.key), PLAIN);
  // (and a class along a mirror that the rule refuses is gray too: the rule is asked, not only looked for)
  const memo1 = new Map();
  groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo1, { colors: p.colors, side: () => false });
  for (const q of mir) assert.equal(memo1.get(q.c.key), PLAIN, 'a run the rule refuses is gray');
});

test('∗22222: five sides, five colours; ∗3333: two bands through the inside, blue and purple', () => {
  const five = cornerPicture(model('*22222')), memo = new Map();
  groupsOf(five.W, five.lines, bandOf, five.pts, five.nF, memo, { colors: five.colors, side: five.side });
  const s5 = shownOf(five), c5 = s5.map((q) => memo.get(q.c.key));
  assert.equal(s5.length, 5, 'the five sides');
  assert.equal(new Set(c5).size, 5, `five colours: ${c5.join(' ')}`);
  assert.ok(!c5.includes(PLAIN) && c5.every(Boolean));
  let crossings = 0;
  for (const a of s5) for (const b of s5) if (a.k < b.k && crossOf(five.W, a.c, b.c) === true) crossings++;
  assert.equal(crossings, 5, 'each side crosses the two beside it');
  const four = cornerPicture(model('*3333')), memo4 = new Map();
  groupsOf(four.W, four.lines, bandOf, four.pts, four.nF, memo4, { colors: four.colors, side: four.side });
  const s4 = shownOf(four), c4 = s4.map((q) => memo4.get(q.c.key));
  assert.ok(s4.length >= 2 && s4.every((q) => !q.c.mirror), 'no band of ∗3333 lies along a mirror');
  assert.deepEqual([...new Set(c4)].sort(), [PARTS[0], PARTS[2]].sort(), `blue and purple: ${c4.join(' ')}`);
});

test('3∗22, a cone point inside a ring of mirrors: the band along the mirror parts what the band round the cone point parts, and crosses it', () => {
  // (why a side takes a colour on a polygon alone: here the rule would put two crossing bands in one colour)
  const p = cornerPicture(model('3*22'));
  assert.equal(p.nF, 3, 'a cone point and two corners');
  const shown = shownOf(p), mir = shown.filter((q) => q.c.mirror), inside = shown.filter((q) => !q.c.mirror);
  assert.ok(mir.length >= 1 && inside.length >= 1, `${mir.length} along the mirror, ${inside.length} inside`);
  const memo = new Map();
  groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, memo, { colors: p.colors });                       // (as the page asks: no rule)
  for (const q of mir) assert.equal(memo.get(q.c.key), PLAIN, 'gray along the mirror');
  for (const q of inside) assert.ok(memo.get(q.c.key) && memo.get(q.c.key) !== PLAIN, 'a colour inside');
  const forced = new Map();
  groupsOf(p.W, p.lines, bandOf, p.pts, p.nF, forced, { colors: p.colors, side: () => true });  // (were the rule applied here)
  const clash = mir.some((a) => inside.some((b) => forced.get(a.c.key) === forced.get(b.c.key) && crossOf(p.W, a.c, b.c) === true));
  assert.ok(clash, 'with the rule, a band along the mirror and a band inside would cross in one colour');
});

/** What the page's own weave (page-weave.js) shows of a surface as it opens: its bands, the colours that the page gives them, and how many pairs of one colour cross. */
function pageBands(sig) {
  const m = model(sig), feats = featuresOf(m), points = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), corners = feats.filter(isCorner), all = points.concat(corners), noop = () => {};
  const { wv, weaveOf } = createPageWeave({
    page: { view: { m, feats, featAt: new Map(feats.map((x) => [x.key, x])) }, print: { kind: 'weave' } },
    getDisc: () => ({ sightOf: () => Infinity }), getTimes: () => ({}), ensureGeoFresh: noop, woven: noop, say: noop, markDirty2AndRequest: noop,
  }, { sceneRadius: () => 4.6 });
  Object.assign(wv, { pointAt: new Map(points.map((x, j) => [x.i, j])), cornerAt: new Map(corners.map((x, j) => [x.corner, points.length + j])), nF: all.length, colors: all.map((x) => x.color) });
  weaveOf(scene(m, 4.6), new Set());
  const bands = wv.W.classes.filter((c, k) => bandOf(wv.W, k).half > 0), colours = bands.map((c) => wv.memo.get(c.key));
  return { bands, colours, clash: bands.reduce((n, a, i) => n + bands.filter((b, j) => i < j && colours[i] === colours[j] && crossOf(wv.W, a, b) === true).length, 0) };
}

// (The tests above hand the rule to groupsOf themselves, and it is the page that asks. From Wed 9 to Sun 27 Dec 2026 it gave the arcs that a polygon comes cut along one colour, as it does those in a crown's collar:
// ∗2223 had an orange band in place of its blue one, and ∗22222 two of its five in one colour.)
test('the page gives each band of a polygon of mirrors the colour of what it parts, the arcs that it comes cut along among them, and one of its own up to six corners; the arcs in a crown keep theirs', () => {
  for (const sig of ['*2223', '*222i', '*3333', '*2424']) assert.deepEqual(pageBands(sig).colours.sort(), [PARTS[0], PARTS[2]].sort(), `${sig}: blue and purple`);
  for (const [sig, n] of [['*22222', 5], ['*33333', 5], ['*23232', 5], ['*222222', 9]]) {
    const { bands, colours } = pageBands(sig);
    assert.equal(bands.length, n, `${sig}: its bands`);
    assert.ok(new Set(colours).size === n && !colours.includes(PLAIN), `${sig}: ${n} colours, none of them gray: ${colours}`);
  }
  // (an arc in a crown's collar parts what the crown's neck parts, or the band round the cone point inside it, which it crosses)
  // (33∗23 has a third since Tue 29 Dec 2026: its two did not cross, and that one crosses both, weave-across.js)
  for (const [sig, n] of [['33*23', 3], ['2*32', 2]]) { const { bands, colours, clash } = pageBands(sig); assert.ok(bands.length === n && new Set(colours).size === n && !clash, `${sig}: ${colours}`); }
});
