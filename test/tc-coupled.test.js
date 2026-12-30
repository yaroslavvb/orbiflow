// "Time + Color", its tab Coupled: time by itself moves the colours. What the engines make of it: the kernel, the Jets, the Swirls, the hand on the flow, what a hand draws, Play, the film of a time reversal and the page's own
// meter. (The card is tc-coupled-card.test.js, and what the store and the address say tc-coupled-store.test.js.)
//
// His note of Mon 28 Dec 2026, 18:27: "In the Time Color Symmetries page, I want to have the third tab, which allows me to do [coupled] specifications. For instance, an example could be: advancing by half a
// period, also rotates the colors. Restrict attention to cyclic color permutations only".
//
// The rule, with a beat of 6 s, ρ every colour one on, a step s, and a period T of as many beats as it takes until every colour is back:
//     ink(x, t + a beat) = ρˢ · ink(x, t)        ink(g x, ±t + τ(g) T) = σ(g) · ink(x, t)
//
// The list it is swept over (principle 0): every surface of the catalogue that has a colouring to be given, with the plane, the point and the dihedral rosettes; 2 to 8 colours; steps that the card offers and steps
// that only an address says; by itself, with offsets in the colours, in time, in both, and where time turns round; the two looks of the Jets. The whole product of it was run by hand as this was built; here each surface has
// the part of it that falls to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, makeModel, piecesOf } from '../src/model.js';
import { buildFluidDomain, foldPoint, strokeEchoes, strokeSplats, tcSetRetryMs } from '../src/fluid-domain.js';
import { TC_PERIOD, tcBeats, tcClear, tcGet, tcParse, tcSet, tcStep } from '../src/tc-store.js';
import { tcLocate } from '../src/tc-kernel.js';
import { apply3, flowOf, flowValue, mod, permShift } from '../src/tc-group.js';
import { buildJets, jetLook, setJetLook, tcInk, tcRecolour } from '../src/jets.js';
import { inkAt, inkMouths, jetBloom, jetPackets } from '../src/jet-packets.js';
import { copiesOn, inkLater, sheetsOf } from '../src/tc-inks.js';
import { inkOfCode, turnInk, turnInkBack, wheelCode } from '../src/color-sym.js';
import { createStrokeRound, strokePeriod } from '../src/stroke-round.js';
import { holdOf } from '../src/fluid-gl-film.js';
import { createTcDiscrepancy } from '../src/tc-discrepancy.js';
import { createJetMotion } from '../src/jet-motion.js';
import { makeTcProbes } from '../src/tc-probes.js';
import { sanitizeJetMotion } from '../collector/src/jet-motion.js';
import { tellHues, turnFor, turnOdd, turnTimes } from '../src/tc-turn.js';
import { kindsAt } from '../src/clocks-paint.js';
import { KIND_WIDE, packKinds } from '../src/clocks-ball-gl.js';
import { clockAt, clockMeanInk, clockPhase, clockStrength } from '../src/clocks.js';
import { alike } from '../src/printed-unfold.js';
import { createPageTact } from '../src/page-tact.js';
import { apply, mul } from '../src/hyp.js';
import { apart, besides, carriedOnto, gives, holdJets, holdScrolls, inInks, jetsUnder, putOn, scrollsUnder, surfaces } from './_tc-beat.js';
import { framesOf } from './_tc-piece.js';
import { apart as apartJets, pageOf } from './_tc-page.js';

tcSetRetryMs(0);
const SWEEP = { timeout: 120000 }, MOMENTS = [0.37, 4.45, 8.71], I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const far = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i]))), wrap = (x) => x - Math.round(x);
/** One surface of the list by its name. */
const the = (sig) => { for (const s of surfaces((x) => x === sig)) return s; };
/** The assignment that a text says, with everything of it. */
const said = (text) => ({ set: 0, n: 1, generic: false, col: [], perms: [], step: 0, m: 1, time: [], rev: [], ...tcParse(text) });
const jetsOf = (sig, text) => { const P = jetsUnder(the(sig), said(text)); assert.ok(P.d, `${sig} ${text}: ${P.problem}`); return P; };
/** A look of the Jets for as long as `run` takes. */
function under(look, run) { const was = jetLook(); setJetLook(look); try { return run(); } finally { setJetLook(was); } }
/** What the surface `s` is looked at with, by a number that goes round: every kind of offsets beside a step, in the count and with the step that fall to it; and where time turns round, in a count that has a step which is its own way back. */
function* casesOf(s, i, turned = true) {
  const n = 2 + (i % 7), step = 1 + (Math.floor(i / 7) % (n - 1)), even = 2 + 2 * (i % 4);
  for (const { what, a } of besides(s, n)) yield { what, a: { ...a, n, step } };
  if (turned) for (const { what, a } of besides(s, even, true)) if (a.rev) yield { what, a: { ...a, n: even, step: even / 2 } };
}

test('an offset is some whole beats and a part of one: what a copy does within a beat, by the table worked by hand, and for every offset there is', () => {
  const told = (text, sig, [c, t]) => { putOn(makeModel(sig), said(text)); const { n, m } = tcGet(); return flowValue({ p: permShift(n, c), t }, m, tcBeats(), tcStep()); };
  for (const [text, sig, offset, colour, seconds] of [
    ['g0.1_c2.0.0.1_t2.0.0.1', '*642', [1, 1], 0, 0], ['g0.1_c2_t3.1.1.1', '3333', [0, 1], 0, 4], ['g0.1_c2_t3.1.1.1', '3333', [0, 2], 1, 2], ['g0.1_c3_t2.0.0.1', '*642', [0, 1], 2, 3],
    ['g0.2_c4.1.1_t4.1.1', '442', [1, 1], 1, 3], ['g0.2_c4.1.1_t4.1.1', '442', [2, 2], 0, 0], ['g0.2_c4.1.1_t4.1.1', '442', [3, 3], 1, 3], ['g0.1_c2_t4.1.1', '442', [0, 1], 0, 3],
  ]) {
    const v = told(text, sig, offset);
    assert.deepEqual([v.p[0], (v.t / tcGet().m) * TC_PERIOD], [colour, seconds], `${sig} ${text}, ${offset[0]} on and ${offset[1]} of the period's parts`);
  }
  // the home copy is in its round ⌊u⌋, u beats on, and has the colour s times that; a copy shows what it showed τ T ago, c colours on
  let looked = 0;
  for (let n = 2; n <= 8; n++) for (let s = 0; s < n; s++) {
    const beats = tcBeats({ ...said(''), n, step: s });
    assert.equal((beats * s) % n, 0, `${n} colours, ${s} on: after ${beats} beats every colour is back`);
    for (let b = 1; b < beats; b++) assert.notEqual((b * s) % n, 0, 'and no sooner');
    for (let m = 1; m <= 12; m++) for (let t = 0; t < m; t++) for (const c of [0, 1, n - 1]) {
      const v = { p: permShift(n, c), t }, f = flowValue(v, m, beats, s);
      assert.ok(Number.isInteger(f.t) && f.t >= 0 && f.t < m);
      if (!s) assert.equal(f, v, 'and where time moves no colour it is what the offset says');
      for (const u of [0.13, 1.4, 5.9, 8.77]) {
        const home = (x) => mod(s * Math.floor(x + 1e-9), n), long = u - (beats * t) / m, short = u - f.t / m;
        assert.ok(Math.abs(wrap(long - short)) < 1e-9 && mod(home(long) + c, n) === f.p[home(short)], `${n} colours, ${s} on, ${t}/${m} and ${c}: at ${u}`);
        looked++;
      }
    }
  }
  assert.ok(looked > 20000);
  tcClear();
});

test('every surface takes a step: by itself, beside offsets in the colours, in time and in both, and where time turns round, in as many copies as the same offsets have without it or in fewer; and by itself it leaves the piece and the jets as they are', SWEEP, () => {
  const told = { surfaces: 0, shown: 0, fewer: 0, sheets: 0, refused: 0 };
  for (const s of surfaces()) {
    tcClear();
    const plain = buildFluidDomain(s.m);
    if (!plain) continue;                                               // (a rosette of too high an order has no fluid at all)
    const bare = buildJets(s.m, plain);
    told.surfaces++;
    for (const { what, a } of casesOf(s, s.i, s.i % 3 === 1)) {
      const without = what === 'alone' ? null : jetsUnder(s, { ...a, step: 0 }), { d, set, text, problem } = jetsUnder(s, a);
      // (what is refused with a step is so for the same reason without one. Nothing but a reversal is, whose copies are too many for a piece)
      if (!d) { assert.ok(a.rev && !without.d && without.problem === problem, `${s.sig} ${text}: ${problem}`); told.refused++; continue; }
      const { tc } = d;
      told.shown++;
      assert.deepEqual([tc.step, tc.beats, tc.period, tc.flow.length, tc.holdProblem], [a.step, tcBeats(a), TC_PERIOD, tc.vals.length, undefined], `${s.sig} ${text}`);
      assert.ok(set.jets.length > 0 && set.jets.every((j) => j.hues?.length === tc.beats), `${s.sig} ${text}: every jet has an ink for each beat`);
      if (without) {
        const [is, was] = [copiesOn(d), copiesOn(without.d)];
        assert.ok(is <= was && !(sheetsOf(d) && !sheetsOf(without.d)), `${s.sig} ${text}: ${is} copies, and ${was} without the step`);
        if (is < was) told.fewer++;
        if (sheetsOf(d)) told.sheets++;
        continue;
      }
      // (by itself: one copy, the surface's own piece where that is closed, and the same jets at the same places)
      assert.equal(copiesOn(d), 1, `${s.sig} ${text}`);
      if (d.kind === 'H' && !d.mid && !plain.allCusps?.length && !plain.hasFunnel) assert.ok(d.walls.length === plain.walls.length && d.walls.every(({ w }, i) => far(w, plain.walls[i].w) < 1e-12) && far(d.domHalf, plain.domHalf) < 1e-12, `${s.sig} ${text}: the surface's own piece`);
      assert.equal(set.jets.length, bare.jets.length, `${s.sig} ${text}: as many jets as with nothing on`);
      const there = { ...plain, tc };
      set.jets.forEach((j, i) => assert.ok(Math.abs(j.radius - bare.jets[i].radius) < 1e-9 && carriedOnto(there, { M: I3 }, j, [{ ...bare.jets[i], src: j.src }], d).length > 0, `${s.sig} ${text}: the jet ${j.name} where it was`));
      // (and a surface may open, and a figure close, as with nothing on: every copy looks the same)
      assert.equal(alike(), true, `${s.sig} ${text}`);
    }
  }
  assert.ok(told.surfaces > 150 && told.shown > 500 && told.fewer > 8 && told.refused < 40, JSON.stringify(told));
  tcClear();
});

/** Surfaces whose copies the grid does not hold: each time of the whole period has a sheet of the fluid's pictures (fluid-sheets.js), so many. */
const ON_SHEETS = [['oo', 'g0.1_c2_t3.1.0.0.0', 3], ['oo', 'g0.1_c3.1.0.0.0_t4.0.1.0.0', 4], ['ooo', 'g0.1_c2_t3.1.0.0.0.0.0', 3], ['oo', 'g0.4_c8.1.0.0.0_t8.0.1.0.0', 8]];

test('THE LAW in the Jets: a beat later every jet and every well does the same in the ink that is so many colours on, and a symmetry carries each onto its copy, so much later and in its colour; where time runs backwards too', SWEEP, () => {
  const told = { cases: 0, beats: 0, copies: 0, lost: 0, reversed: 0 };
  for (const s of surfaces((_, i) => i % 3 === 0)) for (const [k, look] of ['glow', 'fill'].entries()) under(look, () => {
    for (const { a } of casesOf(s, s.i / 3 + 5 * k)) {
      const P = jetsUnder(s, a);
      if (!P.d) continue;                                                // (the test before says which)
      const got = holdJets(P, MOMENTS, `${s.sig} ${P.text} ${look}`);
      // (one symmetry of oooo is only known to a hundredth, _tc-piece.js: it brings the surface's own nozzles home so far off)
      told.cases++; told.beats += got.beats; told.copies += got.copies; if (s.sig !== 'oooo') told.lost += got.lost; if (a.rev) told.reversed++;
    }
  });
  for (const [sig, text, sheets] of ON_SHEETS) { const P = jetsOf(sig, text); assert.equal(sheetsOf(P.d), sheets, `${sig} ${text}`); told.copies += holdJets(P, MOMENTS, `${sig} ${text}`).copies; }
  assert.ok(told.cases > 350 && told.beats > 9000 && told.copies > 25000 && told.reversed > 60 && told.lost === 0, JSON.stringify(told));
  tcClear();
});

test('THE LAW in the Swirls: a beat later every scroll is as full, its full part and its empty one so many colours on, and a symmetry carries it onto its copy; as it empties the band behind the front is the next colour already', SWEEP, () => {
  const told = { cases: 0, looks: 0, full: 0, empty: 0, apart: 0 };
  for (const s of surfaces((_, i) => i % 2 === 0)) for (const { a } of casesOf(s, s.i / 2 + 3)) {
    const P = scrollsUnder(s, a);
    assert.ok(P.set, `${s.sig} ${P.text}: ${P.problem}`);
    const got = holdScrolls(P, [0.4, 2.9, 5.8], `${s.sig} ${P.text}`);
    told.cases++; for (const k of ['looks', 'full', 'empty', 'apart']) told[k] += got[k];
  }
  assert.ok(told.cases > 350 && told.looks > 60000 && told.full > 5000 && told.empty > 5000 && told.apart > 2000, JSON.stringify(told));
  // by one scroll through three beats: it fills in the colour of its round over a band of that same colour, and empties over the next one's. So nothing changes its colour but where a front goes over it
  const { set } = scrollsUnder(the('237'), said('g0.1_c3'));
  for (let t = 0.05; t < 18; t += 0.1) {
    const [k] = kindsAt(set, false, t), round = Math.floor(t / TC_PERIOD), ph = t / TC_PERIOD - round;
    assert.deepEqual([k.colour, k.emptyColour], [round % 3, (round + (ph < 0.5 ? 0 : 1)) % 3], `at ${t.toFixed(2)} s`);
    // (a dot, and the rim, are of both by how much there is of each: at the turn of the round and at its middle that is one ink from either side)
    const much = k.part / clockStrength(k.part);
    assert.ok(far(clockMeanInk(k), k.ink.map((x, c) => much * x + (1 - much) * k.empty[c])) < 1e-12);
  }
  for (const turn of [0, 0.5]) for (let r = 1; r < 6; r++) assert.ok(far(...[-1e-6, 1e-6].map((e) => clockMeanInk(kindsAt(set, false, (r + turn) * TC_PERIOD + e)[0]))) < 1e-4, `no dot changes its colour at a stroke, ${turn} into the round ${r}`);
  tcClear();
});

test('one law said in two ways is one picture: half a period and one colour on, with two colours a step apart, is nothing at all; and half a period by itself is one colour on', () => {
  let looked = 0;
  for (const [sig, one, other] of [['*642', 'g0.1_c2', 'g0.1_c2.0.0.1_t2.0.0.1'], ['*442', 'g0.1_c2.0.0.1', 'g0.1_c2_t2.0.0.1'], ['442', 'g0.2_c4.1.1_t4.1.1', 'g0.2_c4.3.3_t4.3.3'], ['*532', 'g0.1_c2', 'g0.1_c2.1.1.1_t2.1.1.1'], ['*632', 'g0.1_c2.0.1.0', 'g0.1_c2.1.1.1_t2.1.0.1']]) {
    for (const look of ['glow', 'fill']) under(look, () => {
      const [A, B] = [one, other].map((text) => jetsOf(sig, text)), name = `${sig}: ${one} and ${other}, ${look}`;
      // (the pieces may have other numbers of copies: every nozzle of the one stands where one of the other's does, and does the same there)
      for (const [P, Q] of [[A, B], [B, A]]) for (const [isWell, list] of [[false, P.set.jets], [true, P.set.wells]]) for (const o of list) {
        const hits = carriedOnto(Q.d, { M: I3 }, o, isWell ? Q.set.wells : Q.set.jets, P.d);
        assert.ok(hits.length > 0, `${name}: ${o.name} has one at its place`);
        for (const t of [0.4, 2.2, 5.1, 7.7, 11.3]) assert.ok(hits.some(({ o: x, perm }) => apart(P.d.kind, [o, gives(P.set, o, isWell, t)], [x, gives(Q.set, inInks(Q.d, x, perm), isWell, t)]) < 1e-6), `${name}: ${o.name} does the same at ${t} s`);
        looked++;
      }
    });
    const [S, R] = [one, other].map((text) => scrollsUnder(the(sig), said(text)).set);
    let looks = 0;
    for (let i = 0; i < 40; i++) for (const t of [0.4, 2.9, 5.8, 8.3]) {
      const u = 0.9 * Math.sin(1.7 * i), v = 0.9 * Math.cos(2.9 * i), x = S.kind === 'H' ? [u, v, Math.hypot(1, u, v)] : S.kind === 'S' ? [u, v, 1].map((c) => c / Math.hypot(u, v, 1)) : [u, v, 1];
      const [a, b] = [S, R].map((set) => { const { colour, empty, inside, full } = clockAt(set, (_, p) => tcLocate(set.tc, p), x, t); return [colour, empty, inside, full]; });
      assert.deepEqual(a, b, `${sig}: ${one} and ${other} at ${t} s`); looks++;
    }
    assert.equal(looks, 160);
  }
  assert.ok(looked > 100, `${looked}`);
  tcClear();
});

test('where time runs backwards too: the film stands a whole number of beats from the moment that it is for, and with that many steps of the colours what is caught is what its partner blew', () => {
  const B = TC_PERIOD;
  let odd = 0, even = 0, turns = 0;
  for (const tau of [0, 1.5, 3, 4.5]) for (let k = 0, was = null; k < 300; k++) {
    // (a place that runs backwards has the ink that its partner had at the time τ − s)
    const s = 7.013 + 0.0613 * k, { lag, at, at2 } = turnTimes(s, tau, B), beats = (at - (tau - s)) / B;
    assert.ok(Math.abs(wrap(beats)) < 1e-9 && at <= s && Math.abs(at2 - at + B) < 1e-12);
    assert.equal(turnOdd(s, tau, B), mod(Math.round(beats), 2), `at ${s.toFixed(3)} s, of a turn at ${tau}`);
    // (as the lag comes round the film falls back a beat and the number goes up by one: the picture goes on)
    if (was && lag < was.lag) { assert.equal(turnOdd(s, tau, B), 1 - was.odd); turns++; }
    was = { lag, odd: turnOdd(s, tau, B) };
    if (was.odd) odd++; else even++;
  }
  assert.ok(odd > 400 && even > 400 && turns > 20, `${odd} and ${even}, ${turns} turns of the lag`);

  const hueOf = ([r, g, b]) => { const mx = Math.max(r, g, b), dd = mx - Math.min(r, g, b); return mod((mx === r ? (g - b) / dd : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4) / 6, 1); };
  const mid = (n, c) => { const { a, b } = tcInk(n, c); return a.map((x, i) => 0.5 * (x + b[i])); };
  let pairs = 0, moved = 0;
  for (const look of ['glow', 'fill']) for (const [sig, text] of [['*642', 'g0.1_c2_t2.0.0.r0'], ['*442', 'g0.1_c2_t2.0.0.r1'], ['*442', 'g0.2_c4_t4.r1.r0.r0'], ['*532', 'g0.1_c2_t2.r0.r0.r0'], ['**', 'g0.1_c2_t2.r1.0.0'], ['*6•', 'g0.3_c6_t2.r0.r0'], ['oo', 'g0.1_c2_t2.r0.0.0.0'], ['o', 'g0.1_c2.1.0_t2.r0.0'], ['*642', 'g0.4_c8_t2.0.0.r0']]) under(look, () => {
    const { d, set } = jetsOf(sig, text), { tc } = d, turn = turnFor(d), { n, step } = tc, name = `${sig} ${text}, ${look}`;
    assert.ok(turn && turn.step === step && turn.period === B, `${name}: the engine can work it`);
    tellHues(turn, tcInk);
    // how the engine turns an ink, for either film: each colour to the one that the law says
    const own = turn.p || Array.from({ length: n }, (_, c) => c), shown = [0, 1].map((o) => own.map((c) => mod(c + o * step, n)));
    for (const [o, hues] of [[0, turn.hues], [1, turn.huesOn]]) for (let c = 0; c < n; c++) {
      const from = hueOf(mid(n, c)), row = hues && hues.find((h) => Math.abs(h[0] - from) < 1e-9), to = mod(from + (row ? row[1] : 0), 1);
      assert.ok(Math.abs(wrap(to - hueOf(mid(n, shown[o][c])))) < 1e-9, `${name}: the colour ${c}, ${o ? 'an odd' : 'an even'} number of beats off`);
    }
    // a jet that catches lays nothing by itself: what it does is its partner's, at the film's time and in the colours turned so
    const tau = turn.at * turn.part, back = set.jets.filter((j) => j.tback), { S, Si } = framesOf(d), G = d.mid ? mul(mul(Si, turn.G), S) : turn.G;
    assert.ok(back.length > 0, name);
    for (const j of back) {
      const hits = carriedOnto(d, { M: G }, j, set.jets).filter(({ o }) => !o.tback);
      assert.ok(hits.length > 0, `${name}: ${j.name} has its partner`);
      for (let k = 0; k < 12; k++) {
        const s = 8.03 + 1.37 * k, { at } = turnTimes(s, tau, B), perm = shown[turnOdd(s, tau, B)];
        assert.ok(hits.some(({ o }) => apart(d.kind, [j, gives(set, j, false, s)], [o, gives(set, inInks(d, o, perm), false, at)], false) < 1e-6), `${name}: ${j.name} at ${s.toFixed(2)} s, of the film at ${at.toFixed(2)}`);
        pairs++; if (turnOdd(s, tau, B)) moved++;
      }
    }
    // and what the walk of the film lays is what the engine's own splats are given in that step
    const mouths = inkMouths(set), out = inkAt(set, mouths, 9.4, new Float32Array(4 * mouths.length)), splats = jetPackets(set, 9.4, 1 / 60, undefined, true);
    mouths.forEach(({ o, well }, i) => { if (!well) assert.ok(far(Array.from(out.subarray(4 * i, 4 * i + 3), (x) => Math.max(0, x)), splats[set.jets.indexOf(o)].color) < 1e-6, `${name}: ${o.name} in the walk`); });
  });
  assert.ok(pairs > 400 && moved > 100, `${pairs} looks, ${moved} of them an odd number of beats off`);
  tcClear();
});

test('the hand on the flow is told of the beat too, after the generators, and all that it is told is the jets\' own law', () => {
  let laws = 0;
  for (const [sig, text, own] of [['*442', 'g0.1_c2', 0], ['*442', 'g0.1_c2_t2.0.0.1', 1], ['442', 'g0.1_c3_t4.1.1', 2], ['ii', 'g0.1_c2_t2.1', 1], ['6.', 'g0.1_c3_t6.1', 1], ['*642', 'g0.1_c2', 0], ['*642', 'g0.1_c2.0.0.1_t2.0.0.1', 1], ['*642', 'g0.1_c3_t2.0.0.1', 1], ['3333', 'g0.1_c2_t3.1.1.1', 3],
    ['*532', 'g0.1_c2', 0], ['*532', 'g0.1_c3_t2.1.1.1', 3], ['237', 'g0.1_c3', 0], ['oo', 'g0.1_c2', 0]]) {
    const { d, set } = jetsOf(sig, text), { tc } = d, { hold: h, m, n, step } = tc, name = `${sig} ${text}`;
    if (d.times?.N === 1 && !h) { laws++; continue; }                    // (one copy whose walls carry the colours is its own law)
    const beat = h.list.at(-1);
    assert.equal(h.list.length, own + 1, `${name}: ${own} generators that cost something, and the beat`);
    assert.ok(beat.parts === m && Math.abs(beat.parts * h.part - TC_PERIOD) < 1e-9, `${name}: a beat ago`);
    assert.deepEqual([beat.p, beat.G || [beat.M, beat.t, beat.A]], [permShift(n, step), d.kind === 'E' ? [[1, 0, 0, 1], [0, 0], [1, 0, 0, 1]] : I3], `${name}: at the same place, in the colours of a step ago`);
    assert.ok(/\|beat$/.test(h.key) && h.list.slice(0, -1).every((g) => g.parts < m), `${name}: no other is as long as a beat`);
    if (d.kind !== 'S') assert.equal(holdOf(d), h, `${name}: the engine takes it`);
    // (half a period and one colour on, with two a step apart, comes to nothing: its two sides are two copies on the piece, and are to flow alike)
    if (text === 'g0.1_c2.0.0.1_t2.0.0.1') assert.deepEqual([h.list[0].parts, h.list[0].p, copiesOn(d)], [0, [0, 1], 2], name);
    // (where an entry takes a place, the picture was so many parts ago what it is here, but for the colours)
    for (const g of h.list) for (const j of set.jets) {
      const wanted = (o, t) => apart(d.kind, [j, gives(set, j, false, t)], [o, gives(set, inInks(d, o, g.p), false, t - g.parts * h.part)]) < 1e-6;
      const M = d.kind === 'E' ? null : g.G, at = d.kind === 'E' ? [mod(g.M[0] * j.uv[0] + g.M[1] * j.uv[1] + g.t[0], 1), mod(g.M[2] * j.uv[0] + g.M[3] * j.uv[1] + g.t[1], 1)] : null;
      const hits = d.kind === 'E' ? set.jets.filter((o) => o.src === j.src && d.syms.some((s) => {
        const du = wrap(s.M[0] * at[0] + s.M[1] * at[1] + s.t[0] - o.uv[0]), dv = wrap(s.M[2] * at[0] + s.M[3] * at[1] + s.t[1] - o.uv[1]);
        return Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]) < 1e-6 * Math.hypot(...d.e1);
      })) : d.kind === 'H' ? set.jets.filter((o) => o.src === j.src && far(foldPoint(d, apply(M, j.q)).q, foldPoint(d, o.q).q) < 1e-6) : set.jets.filter((o) => o.src === j.src && d.group.some((S) => far(apply3(S, apply3(M, j.p)), o.p) < 1e-6));
      assert.ok(hits.length > 0 && [1.3, 4.9].every((t) => hits.some((o) => wanted(o, t))), `${name}: ${j.name}, ${g.parts}/${m} of a beat ago`);
      laws++;
    }
  }
  assert.ok(laws > 60, `${laws}`);
  // on sheets the times are counted round the whole period, and the hand is told of the beat besides
  for (const [sig, text, N] of ON_SHEETS) {
    const { d } = jetsOf(sig, text), { hold: h, m, beats, n, step } = d.tc;
    assert.equal(sheetsOf(d), N, `${sig} ${text}`);
    assert.deepEqual(h.list.map(({ parts, on, p }) => [parts, on, p]), [[(beats * (m / N)) % m, N - 1, permShift(n, 0)], [m, undefined, permShift(n, step)]], `${sig} ${text}: ${N} sheets`);
  }
  tcClear();
});

test('the page\'s meter reads his own sentence: the ink of a beat ago, its colours a step on; and the collector takes the reading', () => {
  const boxOf = (d) => ({ cx: d.domCenter?.[0] ?? 0, cy: d.domCenter?.[1] ?? 0, hx: d.domHalf?.[0] ?? (d.rBox || 0.96), hy: d.domHalf?.[1] ?? (d.rBox || 0.96) });
  for (const [sig, text, n, step] of [['*442', 'g0.1_c2', 2, 1], ['237', 'g0.1_c3', 3, 1], ['442', 'g0.2_c4_t4.1.1', 4, 2], ['3333', 'g0.1_c2', 2, 1]]) {
    const { d } = jetsOf(sig, text), plan = makeTcProbes(d, boxOf(d)), name = `${sig} ${text}`;
    assert.ok(plan && plan.count > 0, `${name}: there are places to read`);
    assert.deepEqual(plan.slots.at(-1), { lag: TC_PERIOD, perm: permShift(n, step), isBeat: true }, name);
    assert.ok(plan.slots.slice(0, -1).every((s) => s.lag < TC_PERIOD && !s.isBeat), `${name}: no offset is as long`);
  }
  // a picture that keeps the rule, and one whose colours stand still: read four times a second for ten seconds
  const inks = [0, 1, 2].map((c) => tcRecolour(3, tcInk(3, 0).a, permShift(3, c))), read = (colourAt) => {
    const { d } = jetsOf('237', 'g0.1_c3'), tc = createTcDiscrepancy(), motion = createJetMotion({ tc });
    for (let k = 0; k < 40; k++) {
      const clock = 0.25 * k + 0.01, bytes = new Uint8Array(512), ink = inks[colourAt(clock)].map((x) => Math.round(255 * x));
      for (let i = 0; i < 512; i += 4) bytes.set([...ink, 255], i);
      motion.frame(250 * k, 'hyperbolic', true, 320, 480, false);
      tc.request(250 * k, { domain: d, clock, epoch: 1 }, false)?.receive(bytes);
    }
    return motion.snapshot();
  };
  const good = read((t) => Math.floor(t / TC_PERIOD) % 3), bad = read(() => 0);
  assert.ok(good.tcInk.pairs > 100 && good.tcInk.error < 2 && bad.tcInk.error > 60, `${good.tcInk?.error} and ${bad.tcInk?.error}`);
  // (it is no offset: it does not stand among the delayed pairs, whose greatest delay the collector wants under a beat)
  assert.deepEqual([good.tcInk.delayed, good.tcInk.maxLag], [0, undefined]);
  assert.deepEqual(sanitizeJetMotion(good).tcInk, good.tcInk);
  tcClear();
});

test('what a hand draws comes back with each beat in the next colour, by the step alone too; its copies wait a part of a beat, and they and all their returns keep the law', () => {
  const STEP = 1 / 60;
  let laid = 0, backwards = 0, over = 0;
  for (const [sig, text] of [['*442', 'g0.1_c2'], ['237', 'g0.1_c3'], ['*532', 'g0.1_c5'], ['1', 'g0.1_c4'], ['oo', 'g0.1_c2'], ['*442', 'g0.1_c2_t2.0.0.1'], ['442', 'g0.2_c4.1.1_t4.1.1'], ['3333', 'g0.1_c2_t3.1.1.1'], ['*642', 'g0.1_c3_t2.0.0.1'], ['*642', 'g0.1_c2.0.0.1_t2.0.0.1'], ['*632', 'g0.1_c8.0.4.0'],
    ['oo', 'g0.1_c2_t2.1.0.0.0'], ['oo', 'g0.1_c3_t2.1.0.0.0'], ['*642', 'g0.1_c2_t2.0.0.r0'], ['*442', 'g0.2_c4_t4.r1.r0.r0'], ['*532', 'g0.1_c2_t2.r0.r0.r0']]) {
    const { d } = jetsOf(sig, text), { m } = the(sig), { tc, times, colorSym: sym } = d, { n, step, beats } = tc, T = beats * TC_PERIOD, t0 = 0.77, name = `${sig} ${text}`;
    putOn(m, said(text));
    const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])], [from, to] = [[0.11, 0.07], [0.2, 0.16]].map((p) => (d.kind === 'H' ? onH(p) : d.kind === 'S' ? [...p, Math.sqrt(1 - p[0] ** 2 - p[1] ** 2)] : [...p, 1]));
    const ink = times ? sym.inks[1].a : tcInk(n, 1).a, tint = times ? sym.inks[0].b : tcInk(n, 0).b, sp = strokeSplats(m, d, { p: from }, { p: to }, ink, { targetPx: 0, zoom: 1 });
    assert.ok(sp.length > 0 && strokePeriod(tc) === TC_PERIOD, `${name}: it comes round with each beat`);
    sp.forEach((s, i) => { s.tag = i; Object.assign(s, { sparks: 2, sparkFrom: 36, sparkTint: tint.slice(), sparkSize: 0.01 }); });
    const Si = framesOf(d).Si, placeOf = (s) => (d.kind === 'E' ? [s.src.p[0], s.src.p[1], 1] : d.kind === 'S' ? s.src.p : apply(Si, s.src.q)), kindOf = (s) => tcLocate(tc, placeOf(s)).vi, home = sp.map(kindOf);
    // (a colour as the piece's home copy has it, where the walls carry the colours)
    const own = (rgb, vi) => turnInkBack(sym, rgb, inkOfCode(sym, wheelCode(tc.vals[vi].p)));
    const plan = strokeEchoes(d, sp, t0), sr = createStrokeRound({ slot0: 36 }), seen = [], count = new Map();
    assert.ok(plan.length === (copiesOn(d) - 1) * sp.length && plan.every((e) => e.wait >= 0 && e.wait < TC_PERIOD + 1e-9), `${name}: a copy in every other kind, each within a beat (${plan.length})`);
    sr.add(sp, plan, t0, strokePeriod(tc), 1, (rgb, perm) => tcRecolour(n, rgb, perm), (rgb, k, perm) => inkLater(d, rgb, k, perm));
    for (let k = 1; k * STEP <= T + TC_PERIOD + 0.2; k++) { const t = t0 + k * STEP; sr.feed(t, (s) => seen.push({ t, s: { ...s } })); }
    for (const { t, s } of seen) {
      const kind = kindOf(s), here = home[s.tag], rel = tc.vals[tc.mul[kind * tc.N + tc.inv[here]]], due = rel.r ? (rel.t / tc.m) * T - t0 : t0 + (rel.t / tc.m) * T, k = Math.round((t - due) / TC_PERIOD), off = Math.abs(t - due - k * TC_PERIOD);
      assert.ok(off < 3 * STEP, `${name}: laid in a copy of kind ${kind} at ${t.toFixed(3)} s, ${off.toFixed(3)} s from its moment`);
      // (in the hand's colour as that copy has it, k beats on)
      for (const [rgb, by] of [[s.color, ink], [s.sparkTint, tint]]) {
        const on = permShift(n, mod(k * step, n)), want = times ? turnInk(sym, own(by, here), inkOfCode(sym, wheelCode(on))) : tcRecolour(n, by, rel.p.map((c) => on[c]));
        assert.ok(far(times ? own(rgb, kind) : rgb, want) < 1e-6, `${name}: ${by === ink ? 'its ink' : 'its sparks'} in the copy ${kind}, ${k} beats after its first time of all (${rgb}, for ${want})`);
      }
      laid++; if (rel.r) backwards++; if (times) over++;
      const key = `${s.tag}/${times ? tc.flow[kind].t : kind}`; count.set(key, (count.get(key) || 0) + 1);
    }
    assert.ok(count.size === copiesOn(d) * sp.length && [...count.values()].every((x) => x >= beats && x <= beats + 2), `${name}: in every copy with every beat (${[...count.values()]})`);
  }
  assert.ok(laid > 300 && backwards > 30 && over > 10, `${laid} layings, ${backwards} of them in a copy that runs backwards, ${over} over walls that carry the colours`);
  // on sheets a stroke is laid at its own place on every other one, so much of the whole period later as that is on: some whole beats and a part of one, so it comes there within a beat, in the ink of so many beats before
  let onSheets = 0;
  for (const [sig, text, N] of ON_SHEETS) {
    const { d } = jetsOf(sig, text), { m } = the(sig), { tc, colorSym: sym } = d, { n, step, beats } = tc, t0 = 0.4, sr = createStrokeRound(), seen = [], ink = sym.inks[n > 1 ? 1 : 0].a;
    putOn(m, said(text));
    const at = (x, y) => ({ p: [x, y, Math.hypot(1, x, y)] }), sp = strokeSplats(m, d, at(0.11, 0.07), at(0.15, 0.1), ink, { targetPx: 0, zoom: 1 }), plan = strokeEchoes(d, sp, t0);
    assert.ok(plan.length === (N - 1) * sp.length && plan.every((e) => e.wait >= 0 && e.wait < TC_PERIOD), `${sig} ${text}: once on each of the other sheets`);
    sr.add(sp, plan, t0, TC_PERIOD, 1, null, (rgb, k, perm) => inkLater(d, rgb, k, perm));
    for (let k = 1; k / 60 <= 2 * TC_PERIOD + 0.2; k++) sr.feed(t0 + k / 60, (s) => seen.push({ t: t0 + k / 60, s: { ...s } }));
    for (const { t, s } of seen) {
      const from = sp.find((x) => x.src === s.src), on = mod(s.symPerm[2] - from.symPerm[2], N), k = Math.round((t - t0) / TC_PERIOD - (on * beats) / N), off = Math.abs(t - t0 - (k + (on * beats) / N) * TC_PERIOD);
      assert.ok(off < 0.05 && far(s.color, turnInk(sym, ink, inkOfCode(sym, wheelCode(permShift(n, mod(k * step, n)))))) < 1e-6, `${sig} ${text}: ${on} sheets on at ${t.toFixed(2)} s, ${k} beats after its first time of all`); onSheets++;
    }
  }
  assert.ok(onSheets > 30, `${onSheets}`);
  // with no step a stroke is as it was: with colours alone it is laid once in each copy, and with a time it comes back in its own ink
  for (const [sig, text, every] of [['*442', 'c2.0.0.1', 0], ['*442', 't2.0.0.1', TC_PERIOD]]) assert.equal(strokePeriod(jetsOf(sig, text).d.tc), every, `${sig} ${text}`);
  const plain = createStrokeRound(), splat = { color: [0.1, 0.4, 0.9] }, back = [];
  plain.add([splat], [], 0, 6, 1, null); plain.feed(6, (s) => back.push(s)); plain.feed(12, (s) => back.push(s));
  assert.deepEqual(back.map((s) => s.color), [splat.color, splat.color]);
  tcClear();
});

test('a flower opens once in a beat, whatever colour it has then: what the Jets and the scrolls tell Play of it', () => under('glow', () => {
  let copies = 0;
  for (const [sig, text] of [['*642', 'g0.1_c2'], ['*642', 'g0.1_c2.0.0.1_t2.0.0.1'], ['*642', 'g0.1_c3_t2.0.0.1'], ['632', 'g0.1_c2_t3.1.2'], ['442', 'g0.1_c4_t4.1.1'], ['3333', 'g0.1_c2_t3.1.1.1'], ['*642', 'g0.1_c2_t2.0.0.r0'], ['237', 'g0.1_c3']]) {
    const { d, set } = jetsOf(sig, text), { tc } = d;
    set.jets.forEach((j) => {
      const { every, at } = jetBloom(set, j, tc.vals[j.tcv]), wide = (t) => { const p = gives(set, j, false, t); return p.color.some((x) => x > 0) ? p.dyeRadius : 0; }, peak = at + (j.tback ? 0.13 : -0.13) * every;
      assert.equal(every, TC_PERIOD);
      assert.ok(wide(peak) >= Math.max(...[0.2, 0.4, 0.6, 0.8].map((x) => wide(peak + x * every))), `${sig} ${text}, the copy ${j.tcv} of the jet ${j.src}: ${wide(peak)} at ${peak}`);
      copies++;
    });
    // the scrolls: full half way through their round, each copy by its part of a beat; and a drawing, which has no rounds of a colour each, by the period that it has
    const { set: scrolls } = scrollsUnder(the(sig), said(text));
    for (const kind of ['clocks', 'draw']) {
      const own = kind === 'draw' ? 1 : tc.beats, page = { print: { kind }, view: { m: the(sig).m } }, parts = { fluid: {}, timeColor: { planNow: () => tc }, play: { isPrintPaused: () => false }, copies: { clocksView: { time: () => 8 }, drawView: { time: () => 9 } } };
      const tact = createPageTact({ page, ask: { fluidy: () => false }, parts }).getTact();
      assert.equal(tact.beats, own);
      for (let v = 0; v < tc.N; v++) {
        const { every, at } = tact.bloomAt(null, tc.vals[v]);
        assert.ok(every === TC_PERIOD && Math.abs(at - TC_PERIOD * ((own * tc.vals[v].t) / tc.m + 0.5)) < 1e-9);
        if (kind === 'clocks') assert.ok(Math.abs(clockPhase(scrolls, v, at) - 0.5) < 1e-6, `${sig} ${text}: the scroll of kind ${v} is full then`);
      }
    }
  }
  assert.ok(copies > 50, `${copies} copies`);
  tcClear();
}));

test('the table that the card reads of the Swirls has the empty band\'s ink too, by the kind of copy: two of one colour at home may be in different rounds', () => {
  const { set } = scrollsUnder(the('3333'), said('g0.1_c2_t3.1.1.1'));
  let two = 0;
  for (let t = 0.1; t < 12; t += 0.37) {
    const kinds = kindsAt(set, false, t), rows = packKinds(kinds, false);
    assert.equal(rows.length, 4 * KIND_WIDE * set.N);
    kinds.forEach((k, v) => {
      const row = Array.from(rows.subarray(4 * KIND_WIDE * v, 4 * KIND_WIDE * (v + 1)));
      assert.ok(far(row.slice(0, 3), k.ink) < 1e-6 && far(row.slice(20, 23), k.empty) < 1e-6, `kind ${v} at ${t.toFixed(2)} s`);
      if (k.emptyColour !== k.colour) two++;
    });
  }
  assert.ok(two > 20 && new Set(kindsAt(set, false, 2.3).map((k) => `${k.colour}${k.emptyColour}`)).size > 1, `${two} rows with two inks`);
  // the Scrolls stand still: they have their offsets' own colours, whatever time does
  for (const k of kindsAt(set, true, 0)) assert.deepEqual([k.colour, k.emptyColour, k.ph], [0, 0, 0.5]);
  tcClear();
});

test('a press on Advance leaves each jet the colour and the time that a cut left it, and so does the one that takes it off again; a slider, a Join and the next cut leave the rule on', (t) => {
  let jets = 0, cuts = 0;
  for (const [sig, law] of [['3333', 'c3.0.1.2_t3.0.2.1'], ['22222', 'c2.0.1.1.0_t2.1.0.0.1'], ['2222', 'c4.2.0.2_t4.2.2.0']]) for (const pair of piecesOf(makeModel(sig)).filter((p) => p.ends.length > 3).flatMap(({ ends }) => ends.slice(1, 4).map((y) => [ends[0], y]))) {
    const it = pageOf(t, sig, law), says = `${sig} under ${law}, cut about ${JSON.stringify(pair)}`, kind = sig === '2222' ? 'E' : 'H'; it.take('jets'); it.cutRound(...pair); cuts++;
    const { n } = tcGet(), was = it.jets(), said0 = it.says(), wear = (step) => { tcSet({ step }); it.take('jets'); it.look(); assert.ok(it.fluid.getDomain().tc, says); return it.jets(); };
    // (its offsets told within a beat: the part of the period that it is behind is some whole beats, each a colour back, and a part of one)
    const now = wear(1), told = was.map((j) => { const late = n * j.t, whole = Math.floor(late + 1e-9); return { ...j, t: late - whole, c: mod(j.c - whole, n) }; }), on = apartJets(told, now, kind);
    assert.deepEqual([on.other, on.gone, it.says()], [0, 0, `g0.1_${said0}`], `${says}: with it on ${on.other} of ${on.n} have another colour or time`); jets += on.n;
    const off = apartJets(was, wear(0), kind); assert.deepEqual([off.other, off.gone, it.says()], [0, 0, said0], `${says}: and off again ${off.other}`);
    wear(1); const [{ len }] = cutsOf(it.m), right = it.look(), first = it.says();
    if (kind === 'H') { it.slider(len + 0.4, 4); it.slider(len, 4); assert.deepEqual([it.look(), it.says()], [right, first], `${says}: a slider and back`); }
    it.join(); it.cutRound(...pair); assert.ok(it.says().startsWith('g0.1_') && tcStep() === 1, `${says}: ${it.says()} after a Join and the same cut`);
  }
  assert.ok(cuts > 6 && jets > 80, `${cuts} cuts, ${jets} jets`);
});

test('with no step nothing is told of a beat: a plan has its offsets\' own values for a copy\'s, a jet one ink, the hand no entry of its own, a scroll one colour', () => {
  for (const [sig, text] of [['*442', 'c2.0.0.1'], ['*442', 't2.0.0.1'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['3333', 'c3.1.0.0_t3.1.0.0'], ['oo', 'c2.1.0.0.0_t2.0.0.1.0'], ['*532', 't2.r0.r0.r0']]) {
    const { d, set } = jetsOf(sig, text), { tc } = d, name = `${sig} ${text}`;
    assert.deepEqual([tc.step, tc.beats, tc.flow === tc.vals || d.times !== undefined, flowOf(tc).length], [0, 1, true, tc.vals.length], name);
    assert.ok([...set.jets, ...set.wells, ...set.wells.flatMap((w) => [...(w.phases || []), ...(w.phasesBack || [])])].every((o) => !('hues' in o)), name);
    assert.ok(!(tc.hold?.list || []).some((g) => g.parts >= tc.m) && !/beat/.test(tc.hold?.key || ''), name);
    if (tc.turn) assert.ok(!('step' in tc.turn), name);
    const scrolls = scrollsUnder(the(sig), said(text)).set;
    for (const k of kindsAt(scrolls, false, 4.4)) assert.ok(k.empty === k.ink && k.emptyColour === k.colour, name);
  }
  tcClear();
});
