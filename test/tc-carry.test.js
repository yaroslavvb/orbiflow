// "Time + Color" under a slider: the surface is reshaped a little at a time, its piece for the fluid is built anew
// each time (round another point, with other walls and so with other generators), and the assignment has to stay the
// same map of the group all the while: no jet may change its colour or its time under the hand.
//
// Each surface is given two colours and a period cut in two, and one slider is drawn from end to end in small steps.
// At every step the new piece is laid over the last one (tc.prev.A, tc-kernel.js) and every jet is looked up where it
// stood on the last piece: the same feature, the same place, the same heading, and there the same colour and time.
// Where a generator turns time round (his ask of Sat 19 Dec 2026, a space-time crystal's symmetries) a jet has a way
// its round runs too, and keeps that under the hand as well.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, setLen, setTw, rangeOf, pan, settle } from '../src/model.js';
import { buildFluidDomain, baseFluidDomain, tcSigOf, foldPoint, tangentBasis, tcSetRetryMs, picToDomMatrix } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcGet, tcInfo, tcText, tcUid, tcImages, tcRewrite, tcListen } from '../src/tc-store.js';
import { tcGroup, tcGens, tcRows, tcLocate, tcWallWords, tcStanding } from '../src/tc-kernel.js';
import { buildJets } from '../src/jets.js';
import { apply3, mul3, invIso, offsetsOpen, offsetsWith, offsetsNear, valKey, smallerSets } from '../src/tc-group.js';
import { toDisc, mul, inv } from '../src/hyp.js';

tcSetRetryMs(0);

const AHEAD = 0.25;
const hyp = (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])];
const dH = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));

// (a piece with a cusp or a funnel may have a middle of its own, fluid-domain-kernel.js, openDomainH: what stands in its frame is
// told here in the frame of the surface's own piece, which the assignment is told in)
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const picOwn = (m, d) => mul(d.midInv || I, picToDomMatrix(m, d).M);

/**
 * Each jet as a place, a point a little ahead of it, its colour number, its part of the period and whether its round runs backwards. (Those out on a funnel's flare, jet-between.js, stand so far from
 * the surface's own point that a step of the slider moves them too far to be known again: they are left to test/tc-cusp.test.js, as the others that stand so far are.)
 */
function pairs(d, js) {
  return js.jets.filter((j) => j.kind !== 'flare').map((j) => {
    const c = j.tccNow === undefined ? -1 : j.tccNow, fi = j.kind + j.fi;
    if (d.kind === 'H') {
      const tb = tangentBasis(toDisc(j.q)), t = [0, 1, 2].map((i) => j.ahead[0] * tb.e1[i] + j.ahead[1] * tb.e2[i]), home = (x) => (d.mid ? hyp(apply3(d.midInv, x)) : x);
      return { o: home(j.q), a: home(hyp([0, 1].map((i) => Math.cosh(AHEAD) * j.q[i] + Math.sinh(AHEAD) * t[i]))), c, t: j.tph, b: !!j.tback, fi };
    }
    const v = d.frieze ? j.uv[1] - 0.5 : j.uv[1], xy = [j.uv[0] * d.e1[0] + v * d.e2[0], j.uv[0] * d.e1[1] + v * d.e2[1]];
    const s = 0.1 * Math.hypot(d.e1[0], d.e1[1]);
    return { o: [xy[0], xy[1], 1], a: [xy[0] + s * j.ahead[0], xy[1] + s * j.ahead[1], 1], c, t: j.tph, b: !!j.tback, fi };
  });
}

/** The symmetries that bring the place x home into the piece d0, or into a copy of it next door: a jet on a wall of the piece stands in two copies at once. */
function homeward(d0, x) {
  const S = d0.mid || I, Si = d0.midInv || I, f = foldPoint(d0, hyp(apply3(S, x)));
  return [f.M, ...d0.walls.map((w) => mul(w.gInv, f.M)), ...d0.walls.map((w) => mul(w.g, f.M))].map((G) => mul(mul(Si, G), S));
}

/** The jets of the last piece that stand where A carries the pair (P, P2), up to the last piece's symmetries that cost nothing. */
function matches(d0, A, P, P2, old) {
  const out = [];
  if (d0.kind === 'H') {
    const x = hyp(apply3(A, P)), x2 = hyp(apply3(A, P2)), els = homeward(d0, x);
    for (const G of els) {
      const y = hyp(apply3(G, x)), y2 = hyp(apply3(G, x2));
      for (const o of old) if (dH(y, o.o) < 0.12 && dH(y2, o.a) < 0.11) out.push(o);
    }
    return out;
  }
  const iv = d0.inv, uv = (p) => [iv[0] * p[0] + iv[1] * p[1], iv[2] * p[0] + iv[3] * p[1]];
  const u = uv(apply3(A, P)), u2 = uv(apply3(A, P2)), sc = Math.hypot(d0.e1[0], d0.e1[1]);
  const len = (du, dv) => Math.hypot(du * d0.e1[0] + dv * d0.e2[0], du * d0.e1[1] + dv * d0.e2[1]);
  for (const s of d0.syms) {
    const g = (w) => [s.M[0] * w[0] + s.M[1] * w[1] + s.t[0], s.M[2] * w[0] + s.M[3] * w[1] + s.t[1]], gu = g(u), gu2 = g(u2);
    for (const o of old) {
      const ou = uv(o.o), oa = uv(o.a), n = [Math.round(gu[0] - ou[0]), Math.round(gu[1] - ou[1])];
      if (len(gu[0] - n[0] - ou[0], gu[1] - n[1] - ou[1]) < 0.03 * sc && len(gu2[0] - n[0] - oa[0], gu2[1] - n[1] - oa[1]) < 0.04 * sc) out.push(o);
    }
  }
  return out;
}

/**
 * How near the jets of the last piece, of the feature `fi`, stand to where A carries the pair (P, P2), by place and
 * heading together and up to the last piece's symmetries that cost nothing (hyperbolic surfaces): { same, other },
 * the nearest with the colour c and the time t (and running the way b), and the nearest with another colour or time.
 */
function nearestH(d0, A, P, P2, old, fi, c, t, b = false) {
  const x = hyp(apply3(A, P)), x2 = hyp(apply3(A, P2)), els = homeward(d0, x);
  let same = Infinity, other = Infinity;
  for (const G of els) {
    const y = hyp(apply3(G, x)), y2 = hyp(apply3(G, x2));
    for (const o of old) {
      if (o.fi !== fi) continue;
      const gap = dH(y, o.o) + dH(y2, o.a);
      if (o.c === c && Math.abs(o.t - t) < 1e-9 && o.b === b) same = Math.min(same, gap); else other = Math.min(other, gap);
    }
  }
  return { same, other };
}

/**
 * One slider of the surface `sig` (the first, or the cut named) drawn from end to end under two colours (n = 1: none)
 * and a period cut in two. `turn`: with time turned round by the first generator that can turn it (and by those that
 * must follow), and the offsets nearest to a part each that fit under that.
 */
function sweep(sig, { n = 2, m = 2, steps = 240, cut = 0, turn = false } = {}) {
  const mdl = makeModel(sig), ids = mdl.kind === 'H' ? Object.keys(mdl.st.cuts || {}) : [], r = rangeOf(mdl), id = ids[cut];
  const at = (f) => {
    if (mdl.kind === 'H') { setLen(mdl, id, 1.0 + 1.8 * f); setTw(mdl, id, -0.6 + 1.2 * f); } else { setLen(mdl, 0, r.lo + (Math.min(r.hi, 3.2) - r.lo) * f); setTw(mdl, 0, -0.45 + 0.9 * f); }
  };
  at(0); tcClear();
  const base = baseFluidDomain(mdl), grp = tcGroup(base), k = grp.std.length, rows = tcRows(base, 0);
  let col = new Array(k).fill(0), time = new Array(k).fill(0);
  for (let i = 0; n > 1 && i < k; i++) if (offsetsOpen(rows, k, n, i).length > 1) { col = offsetsWith(rows, col, n, i, 1); break; }
  for (let i = k - 1; i >= 0; i--) if (offsetsOpen(rows, k, m, i).length > 1) { time = offsetsWith(rows, time, m, i, 1); break; }
  let rev = [];
  if (turn) {
    for (let i = 0; i < k && !rev.length; i++) if (offsetsOpen(rows, k, 2, i).length > 1) rev = offsetsWith(rows, new Array(k).fill(0), 2, i, 1);
    assert.ok(rev.some(Boolean), `${sig}: some generator can turn time round`);
    time = offsetsNear(tcRows(base, 0, rev), new Array(k).fill(1), m);
  }
  assert.ok((n === 1 || col.some((x) => x)) && (turn ? !!time : time.some((x) => x)), `${sig}: a colouring and a timing fit`);
  tcSet({ sig: tcSigOf(mdl), set: 0, n, generic: false, col, perms: [], m, time, rev });
  const uid = tcUid(), out = { planned: 0, linked: 0, rewrites: 0, jets: 0, missed: 0, wrong: 0, off: 0, index: 0, moved: 0, far: 0, grew: 0, back: 0, turned: 0, came: 0 };
  let d0 = null, p0 = null, text = tcText();
  for (let s = 0; s <= steps; s++) {
    at(s / steps);
    const d = buildFluidDomain(mdl);
    assert.ok(d && d.tc, `${sig} at ${(s / steps).toFixed(3)}: the fluid's piece is made (${tcInfo().problem})`);
    out.planned++; out.index = d.tc.N; if (d.mid) out.moved++;
    if (d0 && d.hasFunnel) out.grew = Math.max(out.grew, d.flare - d0.flare);
    if (tcText() !== text) { out.rewrites++; text = tcText(); }
    // what the offsets say of each generator is what the piece's own walls say of it
    const a = tcGet(), gens = tcGens(d.tc.base, a.set), images = tcImages(a, gens.length);
    gens.forEach((g, i) => { if (valKey(d.tc.vals[tcLocate(d.tc, apply3(g.M, d.tc.p0)).vi]) !== valKey(images[i])) out.off++; });
    const js = buildJets(mdl, d), ps = pairs(d, js);
    out.jets = ps.length; out.back = Math.max(out.back, ps.filter((x) => x.b).length); if ((a.rev || []).some(Boolean)) out.turned++;
    if (d0) {
      if (d.tc.prev) out.linked++;
      else continue;
      const were = new Set(p0.map((o) => o.fi));
      for (const p of ps) {
        // (a place between the features has a nozzle where there is room, and so not all along the slider: it comes in every copy at once)
        if (!were.has(p.fi)) { out.came++; continue; }
        const got = matches(d0, d.tc.prev.A, p.o, p.a, p0).filter((o) => o.fi === p.fi);
        // (the two pieces are laid over one another about the surface's own point: what stands far from it is moved too far
        // by a step of the slider to be known again. That the copies far out have the colours and the times that the near
        // ones give them is the business of test/tc-cusp.test.js)
        if (!got.length) { if (p.o[2] > 5) out.far++; else out.missed++; }
        else if (!got.some((o) => o.c === p.c && Math.abs(o.t - p.t) < 1e-9 && o.b === p.b)) out.wrong++;
      }
    }
    d0 = d; p0 = ps;
  }
  assert.equal(tcUid(), uid, `${sig}: the assignment is the same one at the end`);
  return { ...out, steps };
}

for (const [sig, lists] of [['2223', true], ['2222', true], ['*2222', true], ['o', true], ['o2', true], ['22x', false]]) {
  test(`a slider on ${sig}: the jets keep their colours and their times`, () => {
    const r = sweep(sig);
    assert.equal(r.linked, r.steps, `${sig}: every piece is laid over the one before`);
    assert.equal(r.index, 4, `${sig}: two colours and two times make four copies`);
    assert.ok(r.jets >= 8, `${sig}: jets in every copy (${r.jets})`);
    assert.equal(r.off, 0, `${sig}: the offsets say what the walls say`);
    assert.equal(r.missed, 0, `${sig}: every jet stood on the last piece too`);
    assert.equal(r.wrong, 0, `${sig}: no jet changed its colour or its time`);
    // (the test means something only where the generators did change under the slider)
    if (lists) assert.ok(r.rewrites >= 1, `${sig}: the offsets were said anew for other generators (${r.rewrites} times)`);
  });
}

// (his ask of Sat 19 Dec 2026: generators that turn time round. The piece's generators change under the slider, the
// assignment is said anew for them with its turnings, and a nozzle taken over from a copy that ran backwards keeps
// running backwards: [surface, colours, parts])
for (const [sig, n, m, lists] of [['2223', 1, 2, true], ['2223', 2, 4, true], ['2222', 1, 2, true], ['2222', 2, 4, true], ['*2222', 1, 2, true], ['o', 1, 4, true], ['o2', 1, 2, true], ['22x', 1, 2, false]]) {
  test(`a slider on ${sig} under a turning of time (${n} colour${n > 1 ? 's' : ''}, the period in ${m}): the jets keep their colours, their times and the way their rounds run`, () => {
    const r = sweep(sig, { n, m, turn: true });
    assert.equal(r.linked, r.steps, `${sig}: every piece is laid over the one before`);
    assert.equal(r.turned, r.planned, `${sig}: time is turned round on every piece of the way`);
    assert.ok(r.index >= 2 && r.index % 2 === 0, `${sig}: half of the ${r.index} kinds of copy run backwards`);
    assert.ok(r.back > 0 && r.back < r.jets, `${sig}: some jets run backwards and some run on (${r.back} of ${r.jets})`);
    assert.equal(r.off, 0, `${sig}: the offsets say what the walls say`);
    assert.equal(r.missed, 0, `${sig}: every jet stood on the last piece too`);
    assert.equal(r.wrong, 0, `${sig}: no jet changed its colour, its time or the way its round runs`);
    if (lists) assert.ok(r.rewrites >= 1, `${sig}: the offsets and the turnings were said anew for other generators (${r.rewrites} times)`);
  });
}

// (his note of Fri 11 Dec 2026, 22:46: the surfaces with a cusp or a funnel take an assignment too. Their copied pieces
// may have a middle of their own, and it may come and go along the slider. [surface, colours, parts, the cut])
test('a slider on the surfaces with a cusp or a funnel: the jets keep their colours and their times, whatever middle the piece has', () => {
  let moved = 0, came = 0;
  for (const [sig, n, m, cut] of [['222i', 2, 2, 0], ['22ii', 2, 2, 0], ['oi', 2, 2, 0], ['222f', 2, 2, 1], ['of', 2, 2, 0], ['fff', 1, 2, 0], ['ffi', 1, 2, 0], ['fii', 1, 3, 0]]) {
    const r = sweep(sig, { n, m, cut, steps: 160 }), label = `${sig}, ${n} colours, the period in ${m}, cut ${cut + 1}`;
    assert.equal(r.linked, r.steps, `${label}: every piece is laid over the one before`);
    assert.equal(r.index, n * m, `${label}: as many copies as colours times parts`);
    assert.equal(r.off, 0, `${label}: the offsets say what the walls say`);
    assert.equal(r.missed, 0, `${label}: every jet stood on the last piece too`);
    assert.equal(r.wrong, 0, `${label}: no jet changed its colour or its time`);
    assert.ok(r.far < 0.2 * r.jets * r.steps, `${label}: nearly all were looked up (${r.far} of ${r.jets * r.steps} not)`);
    // (round another middle the grid reaches farther at once, and the ink in every funnel went out by half as much again
    // in one step: a band lit up that no hand had touched)
    assert.ok(r.grew < 0.051, `${label}: the ink goes out in the funnels by little at a step (${r.grew.toFixed(3)})`);
    moved += r.moved; if (r.moved > 0 && r.moved < r.planned) came++;
  }
  // (the test means something only where a piece had a middle of its own, and where that came or went on the way)
  assert.ok(moved >= 300 && came >= 3, `pieces with a middle of their own: ${moved}; sliders on which that came or went: ${came}`);
});

/** The number of the copy that the view of the model stands on, by the plan of its piece. */
const copyOf = (m, { tc }) => tcStanding(m.st).get(tc.uid).vi;

test('through the picture: what stands at a place of the screen keeps its colour and its time, on whichever copy the middle stands', () => {
  // (the page draws each frame through its own frame from the picture to the fluid's piece, picToDomMatrix, which
  // keeps count of the copy the middle of the view stands on. The picture is slid until the middle stands on another
  // copy; then the slider is drawn, a frame with the old piece after each step, as the page has it, and every jet of
  // the new piece is looked up where the last frame showed it.)
  for (const sig of ['2223', 'o2']) {
    const mdl = makeModel(sig), id = Object.keys(mdl.st.cuts)[0];
    const at = (f) => { setLen(mdl, id, 1.0 + 1.8 * f); setTw(mdl, id, -0.6 + 1.2 * f); };
    at(0); tcClear();
    const base = baseFluidDomain(mdl), k = tcGroup(base).std.length, rows = tcRows(base, 0);
    let col = new Array(k).fill(0), time = new Array(k).fill(0);
    for (let i = 0; i < k; i++) if (offsetsOpen(rows, k, 2, i).length > 1) { col = offsetsWith(rows, col, 2, i, 1); break; }
    for (let i = k - 1; i >= 0; i--) if (offsetsOpen(rows, k, 2, i).length > 1) { time = offsetsWith(rows, time, 2, i, 1); break; }
    tcSet({ sig: tcSigOf(mdl), set: 0, n: 2, generic: false, col, perms: [], m: 2, time });
    let d0 = buildFluidDomain(mdl);
    assert.ok(d0 && d0.tc, `${sig}: the fluid's piece is made`);
    picToDomMatrix(mdl, d0);
    // (no farther than it takes: the page holds the middle of the view still under a slider, and this test does not,
    // so a picture slid far would be carried far by every step of the slider)
    let slid = 0;
    for (; slid < 40 && copyOf(mdl, d0) === 0; slid++) { pan(mdl, [0, 0], [0.07, slid % 2 ? 0.05 : -0.02]); settle(mdl); picToDomMatrix(mdl, d0); }
    assert.ok(copyOf(mdl, d0) !== 0, `${sig}: the picture was slid until its middle stood on another copy (${slid} steps)`);
    let p0 = pairs(d0, buildJets(mdl, d0)), missed = 0, wrong = 0, copies = new Set();
    // (small steps: the page holds the middle of the view still under a slider and this test does not, so a jet is
    // carried some way across the picture by each)
    const steps = 480;
    for (let s = 1; s <= steps; s++) {
      at(s / steps);
      picToDomMatrix(mdl, d0);               // (a frame of the page: the old piece, the surface already reshaped)
      // (and the picture slid a little this way and that, now and then across a wall, and stood anew on the tile under its middle)
      const nudge = s % 6 === 0 ? [0.05, 0.02] : s % 6 === 3 ? [-0.05, -0.02] : null;
      if (nudge) { pan(mdl, [0, 0], nudge); settle(mdl); }
      const Pold = picOwn(mdl, d0);
      const d = buildFluidDomain(mdl);
      assert.ok(d && d.tc && d.tc.prev, `${sig} at ${(s / steps).toFixed(3)}: the piece is laid over the last one`);
      const A = mul(Pold, inv(picOwn(mdl, d))), ps = pairs(d, buildJets(mdl, d));
      copies.add(valKey(d.tc.vals[copyOf(mdl, d)]));
      for (const p of ps) {
        // (of the last frame's jets of the same feature, the nearest by place and heading has this jet's colour and
        // time: one of another colour or time is not nearer. A step carries a jet out from the middle a good way
        // across the picture, so "the nearest" and no fixed reach.)
        const got = nearestH(d0, A, p.o, p.a, p0, p.fi, p.c, p.t, p.b);
        if (!(got.same < 1.2)) missed++;
        else if (!(got.same < got.other)) wrong++;
      }
      d0 = d; p0 = ps;
    }
    assert.equal(missed, 0, `${sig}: every jet stood on the last frame too`);
    assert.equal(wrong, 0, `${sig}: no jet changed its colour or its time on the screen`);
    assert.ok(copies.size >= 1);
  }
});

test('another shape of the surface altogether, at a stroke: the offsets are those that the small steps of a slider lead to', () => {
  // (until Sun 27 Dec 2026 the two copies of this one were too large for the fluid, and so nothing was laid over the last piece. Now its walls carry the colours: tc-inks.js)
  const start = () => {
    const mdl = makeModel('2223'), id = Object.keys(mdl.st.cuts)[0];
    setLen(mdl, id, 1.1); tcClear();
    const base = baseFluidDomain(mdl), k = tcGroup(base).std.length, rows = tcRows(base, 0);
    let col = new Array(k).fill(0);
    for (let i = 0; i < k; i++) if (offsetsOpen(rows, k, 2, i).length > 1) { col = offsetsWith(rows, col, 2, i, 1); break; }
    tcSet({ sig: tcSigOf(mdl), set: 0, n: 2, generic: false, col, perms: [], m: 1, time: [] });
    return { mdl, id, first: buildFluidDomain(mdl) };
  };
  const { mdl, id, first } = start();
  assert.ok(first.tc && !first.tc.prev, 'the first piece follows nothing');
  setLen(mdl, id, 1.12);
  const d2 = buildFluidDomain(mdl);
  assert.ok(d2.tc && d2.tc.prev, 'a little reshaped: the piece is laid over the last one');
  setLen(mdl, id, 4.5); setTw(mdl, id, 0.9);
  const d3 = buildFluidDomain(mdl), said = tcText();
  assert.ok(d3.tc && d3.tc.prev && d3.times, 'reshaped a great deal at once: laid over the last one too, with the colours over its walls');
  const slow = start();
  for (let i = 1; i <= 120; i++) { setLen(slow.mdl, slow.id, 1.1 + (3.4 * i) / 120); setTw(slow.mdl, slow.id, (0.9 * i) / 120); assert.ok(buildFluidDomain(slow.mdl).tc, `step ${i}`); }
  assert.equal(tcText(), said);
  tcClear();
});

test('the same assignment said anew keeps its number, and the listeners hear of it a moment later', async () => {
  tcClear();
  tcSet({ sig: 'E|x', set: 0, n: 2, generic: false, col: [1, 0], perms: [], m: 1, time: [] });
  const uid = tcUid(), heard = [];
  const stop = tcListen((a, how) => heard.push(how && how.rewrite ? 'rewrite' : 'set'));
  tcRewrite({ col: [0, 1, 1] });
  assert.equal(tcUid(), uid, 'a rewrite is the same assignment');
  assert.deepEqual(heard, [], 'nobody is told while the piece is being built');
  await Promise.resolve();
  assert.deepEqual(heard, ['rewrite']);
  tcSet({ col: [1, 1, 0] });
  assert.equal(tcUid(), uid + 1, 'a change someone made is another assignment');
  assert.deepEqual(heard, ['rewrite', 'set']);
  stop(); tcClear();
});

test('a half that changes nothing is left out of the text', () => {
  tcClear();
  tcSet({ sig: 'E|x', set: 0, n: 3, generic: false, col: [0, 0, 0], perms: [], m: 2, time: [1, 0, 1] });
  assert.equal(tcText(), 't2.1.0.1');
  tcSet({ n: 2, col: [1, 0, 1], m: 4, time: [0, 0, 0] });
  assert.equal(tcText(), 'c2.1.0.1');
  tcSet({ generic: true, perms: [[0, 1], [0, 1], [0, 1]] });
  assert.equal(tcText(), '');
  tcClear();
});

test('every wall of a piece is a product of the generators, also where the words are long: oof, ∞∞∞∞, oo, o2222 along their sliders', () => {
  // (on these steps of them the walk over the nearest words ended before it had every wall, and the card said so)
  let pieces = 0;
  for (const [sig, cuts] of [['oof', { 3: [8, 10], 4: [7, 9, 12] }], ['iiii', { 0: [3, 9] }], ['oo', { 2: [0, 3] }], ['o2222', { 1: [2, 4] }], ['oof', null], ['23i', null], ['3333', null], ['*2223', null]]) {
    for (const [cut, steps] of cuts ? Object.entries(cuts) : [['0', [-1]]]) for (const s of steps) {
      const mdl = makeModel(sig), id = Object.keys(mdl.st.cuts || {})[cut];
      if (s >= 0) { setLen(mdl, id, 1.0 + 1.8 * s / 24); setTw(mdl, id, -0.6 + 1.2 * s / 24); }
      tcClear();
      const base = baseFluidDomain(mdl), grp = tcGroup(base), words = tcWallWords(base);
      assert.ok(words.length === base.walls.length && words.every(Boolean), `${sig}, cut ${+cut + 1} at step ${s}: ${words.filter((w) => !w).length} of ${words.length} walls have no word`);
      words.forEach((w, i) => {
        const P = w.reduce((M, [g, sg]) => mul3(M, sg > 0 ? grp.std[g].M : invIso('H', grp.std[g].M)), I), a = apply3(P, grp.p0), b = apply3(grp.faces[i], grp.p0);
        assert.ok(dH(hyp(a), hyp(b)) < 0.05, `${sig}, cut ${+cut + 1} at step ${s}: the wall ${i} is what its word makes`);
      });
      pieces++;
    }
  }
  assert.equal(pieces, 15);
});

test('the search for a smaller set of generators is bounded by its work: ∗3333 in a moment, ∗2223 found', () => {
  for (const [sig, want] of [['*3333', false], ['*2223', true], ['*632', true]]) {
    const mdl = makeModel(sig);
    tcClear();
    const grp = tcGroup(baseFluidDomain(mdl)), stats = {}, t0 = performance.now();
    const got = smallerSets(grp.kind, grp.p0, grp.std.map((g) => g.M), { scale: grp.scale, reach: grp.reach, max: 1, stats });
    assert.equal(got.length > 0, want, `${sig}: ${want ? 'a smaller set' : 'no smaller set'}`);
    assert.ok(stats.work <= 60000 + 9000, `${sig}: the walk stops at its bound (${stats.work})`);
    if (want) assert.ok(stats.tries <= 30 && !stats.capped, `${sig}: found within a few tries (${stats.tries})`);
    else assert.ok(stats.capped, `${sig}: the search ran to its bound`);
    assert.ok(performance.now() - t0 < 4000, `${sig}: and soon`);
  }
});

test('a number of colours chosen with nothing coloured yet leaves the timing as it is', () => {
  // (the card's Colors row: 3 picked while only a timing is on. The text of the assignment is the same, t2.1.0.1,
  // since a half that changes nothing is left out of it; what was found of the two-colour values must not be taken
  // for the three-colour ones)
  const mdl = makeModel('*632');
  tcClear();
  for (const n of [2, 3, 1, 5]) {
    tcSet({ sig: tcSigOf(mdl), set: 0, n, generic: false, col: [0, 0, 0], perms: [], m: 2, time: [1, 0, 1] });
    const d = buildFluidDomain(mdl);
    assert.ok(d && d.tc && d.tc.N === 2, `${n} colours, none used: the timing's two copies (${tcInfo().problem})`);
    assert.equal(tcText(), 't2.1.0.1');
  }
  tcSet({ sig: tcSigOf(mdl), set: 0, n: 3, generic: true, col: [], perms: [[0, 1, 2], [0, 1, 2], [0, 1, 2]], m: 2, time: [1, 0, 1] });
  const d = buildFluidDomain(mdl);
  assert.ok(d && d.tc && d.tc.N === 2, `permutations that move nothing: the timing's two copies (${tcInfo().problem})`);
  tcClear();
});
