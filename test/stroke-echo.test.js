// "Time + Color", the pencil (src/fluid-domain-splats.js, strokeEcho and strokeEchoes; laid by src/fluid-loop.js).
//
// His note of Fri 11 Dec 2026, 18:31: "When I have a time offset, investigate if it's possible to actually have the
// drawing respect the offset ... if there's a half delay in the mirror, when I draw in one place, the stroke appears
// with a half cycle delay on another place." The film's law is that a symmetry carries the picture into the picture
// so many parts of the period later. A stroke laid once breaks it. Laid again in every other kind of copy, as the
// symmetry carries it and after that symmetry's wait, it keeps it. What is checked here, with no GPU: where the
// copies are laid, how they push, and when.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf, tcSetRetryMs, strokeSplats, strokeEcho, strokeEchoes, foldPoint } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse, tcInfo, TC_PERIOD } from '../src/tc-store.js';
import { tcLocate, tcMoves } from '../src/tc-kernel.js';
import { apply3 } from '../src/tc-group.js';
import { tcInk, tcRecolour, JET_ENGINE } from '../src/jets.js';
import { createStrokeRound, strokePeriod, ECHO_STEP } from '../src/stroke-round.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { createFluidFeed } from '../src/fluid-feed.js';
import { resetFlags } from '../src/flags.js';

tcSetRetryMs(0);
const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  assert.ok(d && (!text || d.tc), `${sig} ${text}: the fluid's piece is made (${tcInfo().problem})`);
  return { m, d };
}
/** A stroke across the middle of the picture, as the pencil lays it: its splats. */
function stroke(m, d) {
  const K = d.kind;
  const from = K === 'S' ? { p: [0.05, 0.02, Math.sqrt(1 - 0.05 * 0.05 - 0.02 * 0.02)] } : K === 'H' ? { p: onH([0.05, 0.02]) } : { p: [0.11, 0.07, 1] };
  const to = K === 'S' ? { p: [0.16, 0.09, Math.sqrt(1 - 0.16 * 0.16 - 0.09 * 0.09)] } : K === 'H' ? { p: onH([0.17, 0.09]) } : { p: [0.31, 0.19, 1] };
  return strokeSplats(m, d, from, to, [0.9, 0.5, 0.1], { targetPx: 0, zoom: 1 });
}
const placeOf = (s) => (s.kind === 'E' ? [s.src.p[0], s.src.p[1], 1] : s.kind === 'H' ? s.src.q : s.src.p);
const speedOf = (s) => Math.hypot(...s.src.v);

test('a stroke\'s splat remembers where it was laid, on the plane, the hyperbolic plane and the sphere', () => {
  for (const sig of ['3*3', '3333', '*532']) {
    const { m, d } = lay(sig, ''), sp = stroke(m, d);
    assert.ok(sp.length >= 1, `${sig}: a stroke is some splats (${sp.length})`);
    for (const s of sp) {
      assert.ok(s.src && s.src.v && (s.kind === 'E' ? s.src.p.length === 2 : s.kind === 'H' ? s.src.q.length === 3 : s.src.p.length === 3), `${sig}: its place and its push`);
      if (s.kind === 'E') { const [a, b, c, dd] = d.inv, u = a * s.src.p[0] + b * s.src.p[1], v = c * s.src.p[0] + dd * s.src.p[1]; assert.ok(Math.abs(u - Math.floor(u) - s.uv[0]) < 1e-9 && Math.abs(v - Math.floor(v) - s.uv[1]) < 1e-9, `${sig}: the place is the one the fluid is given`); }
    }
  }
  tcClear();
});

test('with half a period on a mirror a stroke is laid again in the mirror\'s copy, half a period later, carried by a symmetry of that cost', () => {
  for (const [sig, text] of [['3*3', 't2.1.0'], ['*632', 't2.1.0.1'], ['*2223', 't2.1.1.1.1'], ['*532', 't2.1.1.1'], ['2222', 't2.1.0.0'], ['o', 't2.1.0']]) {
    const { m, d } = lay(sig, text), tc = d.tc, sp = stroke(m, d), plan = strokeEchoes(d, sp);
    assert.equal(tc.N, 2, `${sig} ${text}: two kinds of copy`);
    assert.equal(plan.length, sp.length, `${sig} ${text}: one copy of each splat`);
    plan.forEach((e, i) => {
      const s = sp[i], x = placeOf(s), y = placeOf(e.s), here = tcLocate(tc, x).vi, there = tcLocate(tc, y).vi;
      assert.ok(Math.abs(e.wait - TC_PERIOD / 2) < 1e-12, `${sig} ${text}: after half a period (${e.wait} s)`);
      assert.ok(there !== here && there === e.kind, `${sig} ${text}: in a copy of the other kind`);
      // it is the splat carried by a symmetry of the surface: the same place of the surface's own piece, in another copy
      const fx = tcLocate(tc, x).f, fy = tcLocate(tc, y).f, hx = apply3(fx, x), hy = apply3(fy, y);
      const gap = d.kind === 'E' ? Math.hypot(hx[0] - hy[0], hx[1] - hy[1]) : d.kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, hx[0] * hy[0] + hx[1] * hy[1] + hx[2] * hy[2]))) : Math.acosh(Math.max(1, hx[2] * hy[2] - hx[0] * hy[0] - hx[1] * hy[1]));
      assert.ok(gap < 1e-6, `${sig} ${text}: at the same place of the surface (${gap.toExponential(2)} apart when both are brought home)`);
      assert.ok(Math.abs(speedOf(e.s) - speedOf(s)) < 1e-6 * (1 + speedOf(s)), `${sig} ${text}: pushing as hard`);
      assert.deepEqual(e.s.color, s.color, 'in the same ink');
      assert.ok(e.s.radius === s.radius && e.s.isBrush, 'as wide');
      if (d.kind === 'H') assert.ok(foldPoint(d, y).M.every((v, k) => Math.abs(v - (k % 4 === 0 ? 1 : 0)) < 1e-9), `${sig}: laid inside the fluid's piece`);
    });
  }
  tcClear();
});

test('a turn that costs a third of the period: two copies, a third and two thirds of the period later', () => {
  for (const [sig, text] of [['333', 't3.1.2'], ['3333', 't3.1.0.0']]) {
    const { m, d } = lay(sig, text), tc = d.tc, sp = stroke(m, d), plan = strokeEchoes(d, sp);
    assert.equal(tc.N, 3, `${sig} ${text}: three kinds`);
    assert.equal(plan.length, 2 * sp.length, `${sig} ${text}: two copies of each splat`);
    const waits = [...new Set(plan.map((e) => Math.round(1000 * e.wait)))].sort((a, b) => a - b);
    assert.deepEqual(waits, [Math.round(1000 * TC_PERIOD / 3), Math.round(2000 * TC_PERIOD / 3)], `${sig} ${text}: after a third and after two thirds`);
    assert.ok(plan.every((e, i) => !i || plan[i - 1].wait <= e.wait), 'soonest first');
    // each wait is the cost of the symmetry that carries the stroke's copy to that one
    for (const e of plan) {
      const s = sp.find((q) => q.radius === e.s.radius) || sp[0], here = tcLocate(tc, placeOf(s)).vi;
      const parts = (((tc.vals[e.kind].t - tc.vals[here].t) % tc.m) + tc.m) % tc.m;
      assert.ok(Math.abs(e.wait - (parts / tc.m) * TC_PERIOD) < 1e-12, `${sig} ${text}: the wait is the symmetry's own`);
    }
  }
  tcClear();
});

test('colours: a copy of another colour is laid at once, one of another time after its wait, and each says how the colours go', () => {
  // (his view when he spoke: 4∗2 with six colours, each generator moving them on by three, and half a period on the mirror)
  for (const [sig, text, kinds, waits] of [['*632', 'c2.0.1.0', 2, [0]], ['*632', 'c2.0.1.0_t2.1.0.1', 4, [0, 3, 3]], ['4*2', 'c6.3.3_t2.1.0', 4, [0, 3, 3]], ['333', 'c3.1.2', 3, [0, 0]]]) {
    const { m, d } = lay(sig, text), tc = d.tc, sp = stroke(m, d), plan = strokeEchoes(d, sp);
    assert.equal(tc.N, kinds, `${sig} ${text}: ${kinds} kinds of copy`);
    assert.equal(plan.length, (kinds - 1) * sp.length, `${sig} ${text}: a copy in every other kind`);
    assert.equal(new Set(plan.map((e) => e.kind)).size, kinds - 1, `${sig} ${text}: each of the other kinds`);
    // (one splat's copies: their waits, in seconds)
    assert.deepEqual(strokeEchoes(d, [sp[0]]).map((e) => Math.round(e.wait)), waits, `${sig} ${text}: the waits`);
    for (const e of plan) {
      const s0 = sp[0], here = tcLocate(tc, placeOf(s0)).vi, a = tc.vals[here], b = tc.vals[e.kind];
      assert.ok(Array.isArray(e.perm) && e.perm.length === tc.n, `${sig} ${text}: how the colours go`);
      // a thing of the colour c in the stroke's copy is of the colour perm[c] in this one: the two copies' own colours say so
      for (let c = 0; c < tc.n; c++) assert.equal(e.perm[a.p[c]], b.p[c], `${sig} ${text}: the colour ${a.p[c]} there is ${b.p[c]} here`);
      assert.ok(Math.abs(e.wait - ((((b.t - a.t) % tc.m) + tc.m) % tc.m) / tc.m * TC_PERIOD) < 1e-12, `${sig} ${text}: and the wait is the difference of their times`);
    }
  }
  tcClear();
});

test('an ink in another copy: its hue turned as far as its colour is moved on; a gray stays', () => {
  const mid = (k) => [0.5 * (k.a[0] + k.b[0]), 0.5 * (k.a[1] + k.b[1]), 0.5 * (k.a[2] + k.b[2])];
  const hue = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; const h = mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (60 * h + 360) % 360; };
  const near = (x, y) => Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
  for (const n of [2, 3, 4, 6]) {
    const shift = Array.from({ length: n }, (_, c) => (c + 1) % n);
    for (let c = 0; c < n; c++) {
      const ink = mid(tcInk(n, c)), got = tcRecolour(n, ink, shift), want = mid(tcInk(n, shift[c]));
      assert.ok(near(hue(got), hue(want)) < 1e-6, `${n} colours: the ink ${c} moved on one has the hue of the ink ${shift[c]}`);
      assert.ok(Math.abs(Math.max(...got) - Math.max(...ink)) < 1e-9 && Math.abs(Math.min(...got) - Math.min(...ink)) < 1e-9, 'as light and as strong as it was');
      // (a lighter or a darker stroke of that ink goes the same way)
      const pale = ink.map((x) => 0.5 * x + 0.5), got2 = tcRecolour(n, pale, shift);
      assert.ok(near(hue(got2), hue(want)) < 1e-6, 'and so does a paler stroke of it');
      assert.deepEqual(tcRecolour(n, ink, Array.from({ length: n }, (_, k) => k)), ink, 'a symmetry that keeps the colours keeps the ink');
    }
  }
  assert.deepEqual(tcRecolour(2, [0.2, 0.2, 0.2], [1, 0]), [0.2, 0.2, 0.2], 'a gray has no colour to move on');
  assert.deepEqual(tcRecolour(1, [0.9, 0.2, 0.1], null), [0.9, 0.2, 0.1], 'no colours: as it is');
});

test('no copy where there is no law to keep; a splat with no record of its place is left alone', () => {
  const plain = lay('3*3', '');
  assert.equal(strokeEchoes(plain.d, stroke(plain.m, plain.d)).length, 0, 'no assignment');
  const { d } = lay('3*3', 't2.1.0');
  assert.equal(strokeEcho(d, { kind: 'E', uv: [0.1, 0.2], v: [1, 0], color: [1, 1, 1], radius: 0.1 }, tcMoves(d.tc, [0.1, 0.1, 1])[1].M), null);
  assert.deepEqual(strokeEchoes(d, [{ kind: 'E', uv: [0.1, 0.2], v: [1, 0] }]), []);
  // a turn that costs a third on 3∗3, nothing on the mirror: three kinds, two copies
  const turn = lay('3*3', 't3.0.1');
  assert.equal(strokeEchoes(turn.d, stroke(turn.m, turn.d)).length, 2 * stroke(turn.m, turn.d).length);
  tcClear();
});

/**
 * The Jets' loop on a page that draws nothing, with a card that cannot read its picture back (a stroke takes the
 * wheel's colour at once), on `sig` under the assignment `text`, the pencil down. `laid` is every splat the fluid is
 * handed, with the Jets' clock as it was handed.
 */
function echoLoop(sig, text) {
  let id = 1;
  const names = new Map(), known = {
    getExtension: () => ({}), getParameter: () => 16384, getError: () => 0, isContextLost: () => false,
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', getUniformBlockIndex: () => 0,
    shaderSource: (sh, src) => { sh.uniforms = [...src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[[^\]]+\])?\s*;/g)].map((x) => x[1]); },
    attachShader: (p, sh) => { p.uniforms = [...new Set([...(p.uniforms || []), ...(sh.uniforms || [])])]; },
    getProgramParameter: (p, what) => (what === gl.ACTIVE_UNIFORMS ? (p.uniforms || []).length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }), getUniformLocation: (p, name) => ({ name }),
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    fenceSync: undefined, clientWaitSync: undefined, getBufferSubData: undefined,
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({ id: id++ }) : () => {};
    },
  });
  const canvas = () => ({ style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) });
  const before = globalThis.document;
  globalThis.document = { createElement: () => canvas() };
  const m = makeModel(sig);
  tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const loop = createFluidLoop({
    canvas: { parentElement: { insertBefore() {} }, setAttribute() {} }, getModel: () => m, getPrintKind: () => 'jets', getChartKind: () => 'disc',
    getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: () => {},
    getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200, scaleE: 240 }), toPoint: () => null }),
  });
  const laid = [], f = loop.gl, queueSplat = f.queueSplat;
  f.queueSplat = (s) => { laid.push({ s, clock: loop.jetsState().clock }); return queueSplat.call(f, s); };
  loop.applyOnLoad();
  loop.setMode('draw');
  const stroke = (pid, from, to) => { laid.length = 0; loop.onPaintStart(from, pid); loop.onPaintMove(from, to, pid); loop.onPaintEnd(pid, false, to); return laid.map((x) => x.s); };
  return { m, loop, laid, stroke, restore() { tcClear(); if (before === undefined) delete globalThis.document; else globalThis.document = before; } };
}

test('the loop lays them by the Jets\' clock: the engine is wired', () => {
  assert.ok(ECHO_STEP <= 16, 'a bounded ordinary step at 60 Hz');
  resetFlags();
  const j = echoLoop('3*3', 't2.1.0'), { loop, laid } = j;
  const from = { z: [0, 0], p: [0, 0, 1] }, to = { z: [0.3, 0.1], p: [0.3, 0.1, 1] }, DT = 0.07;
  try {
    loop.jetsStep(1, 0.37);                                   // (the clock off any step's boundary)
    // a stroke's splats are planned as they are laid, on the loop's own piece, by its own assignment
    const hand = j.stroke(2, from, to), t0 = loop.jetsState().clock, d = loop.getDomain(), T = strokePeriod(d.tc);
    const plan = strokeEchoes(d, hand), soonest = Math.min(T, ...plan.map((e) => e.wait));
    let st = loop.stats().echoes;
    assert.ok(hand.length >= 2 && plan.length > 0 && T === TC_PERIOD, `a stroke of ${hand.length} splats, ${plan.length} copies to lay`);
    assert.equal(st.waiting, plan.length + hand.length, 'a stroke\'s splats are planned as they are laid: its copies wait, and it itself a period on');
    assert.equal(st.going, plan.length + hand.length, 'and all of them come round');
    assert.equal(st.cycle, T, 'by the period');
    assert.ok(Math.abs(st.next - soonest) < 1e-9, `the soonest falls due ${soonest} s on by the Jets' clock (${st.next})`);
    // and fall due by the Jets' own clock: fed at every step of it, with the clock as the step begins
    const due = t0 + soonest;
    let first = null;
    for (let k = 0; k < 200 && !first; k++) {
      const start = loop.jetsState().clock, was = loop.stats().echoes.laid;
      laid.length = 0;
      loop.jetsStep(1, DT);
      const n = loop.stats().echoes.laid - was;
      if (n > 0) first = { start, n, copies: laid.slice(0, n).map((x) => x.s), clocks: laid.slice(0, n).map((x) => x.clock) };
    }
    assert.ok(first, 'the copies are laid');
    assert.ok(first.start >= due - 1e-9 && first.start < due - 1e-9 + DT, `in the first step that begins when they are due (${first.start} for ${due})`);
    assert.ok(first.clocks.every((c) => Math.abs(c - first.start) < 1e-9), 'handed to the fluid then, by the clock as the step begins');
    assert.equal(first.n, plan.filter((e) => Math.abs(e.wait - soonest) < 1e-9).length, 'all of those due then, at once');
    // a copy keeps the sparks of its stroke, and throws them from the emitter the hand's own stroke threw them from
    const sparked = hand.filter((s) => s.sparks > 0), copiesSparked = first.copies.filter((s) => s.sparks > 0);
    assert.ok(sparked.length >= 1 && copiesSparked.length === plan.filter((e) => Math.abs(e.wait - soonest) < 1e-9 && e.s.sparks > 0).length && copiesSparked.length >= 1, `its copies keep the sparks (${copiesSparked.length} of ${sparked.length})`);
    assert.ok(copiesSparked.every((s) => s.sparks === sparked[0].sparks && s.sparkFrom === sparked[0].sparkFrom), `from the hand's own emitter (${copiesSparked.map((s) => s.sparkFrom)} against ${sparked[0].sparkFrom})`);
    assert.ok(loop.stats().echoes.waiting > 0, 'the rest wait');
    // dropped when the piece they were laid out in goes
    tcSet({ ...tcParse('t3.0.1'), sig: tcSigOf(j.m) });
    const pieceWas = loop.getDomainKey();
    loop.ensureDomain(true);
    st = loop.stats().echoes;
    assert.ok(loop.getDomainKey() !== pieceWas && st.waiting === 0 && st.going === 0 && st.cycle === 0, `another piece: none waits (${JSON.stringify(st)})`);
    // and when its clock begins again
    const again = j.stroke(3, from, to);
    assert.ok(again.length > 0 && loop.stats().echoes.waiting > 0, 'a stroke on the new piece waits');
    assert.ok(loop.jetsState().clock > 1, 'the clock has gone on');
    loop.resetOnLoad();
    st = loop.stats().echoes;
    assert.ok(st.waiting === 0 && st.going === 0 && st.cycle === 0, `the clock begins again: none waits (${JSON.stringify(st)})`);
    loop.applyOnLoad();
    assert.equal(loop.jetsState().clock, 0, 'and it did begin again');
  } finally {
    j.restore();
    resetFlags();
  }

  // A long step lays as many as its time asks for (stroke-round.js, feed: at half rate a sixtieth's twelve would not
  // replay a whole round in its period): two strokes laid together have more copies due at one moment than a
  // sixtieth's twelve, and the first step that begins when they are due lays them all.
  const two = echoLoop('3*3', 't2.1.0');
  try {
    two.loop.jetsStep(1, 0.37);
    const h1 = two.stroke(2, from, to), h2 = two.stroke(3, from, to), t0 = two.loop.jetsState().clock, d = two.loop.getDomain();
    const plans = [...strokeEchoes(d, h1), ...strokeEchoes(d, h2)], soonest = Math.min(...plans.map((e) => e.wait));
    const dueThen = plans.filter((e) => Math.abs(e.wait - soonest) < 1e-9).length;
    assert.ok(dueThen > ECHO_STEP && dueThen <= Math.round(ECHO_STEP * 60 * Math.min(1 / 20, DT)), `${dueThen} copies due at one moment: more than a sixtieth's ${ECHO_STEP}, within the step's own`);
    let first = null;
    for (let k = 0; k < 200 && !first; k++) {
      const start = two.loop.jetsState().clock, was = two.loop.stats().echoes.laid;
      two.loop.jetsStep(1, DT);
      const n = two.loop.stats().echoes.laid - was;
      if (n > 0) first = { start, n };
    }
    assert.ok(first && first.start >= t0 + soonest - 1e-9 && first.start < t0 + soonest - 1e-9 + DT, `laid in the first step that begins when they are due (${first && first.start} for ${t0 + soonest})`);
    assert.equal(first.n, dueThen, `a step of ${DT} s lays all ${dueThen} at once`);
  } finally {
    two.restore();
    resetFlags();
  }

  // Where the assignment has colours alone its copies are laid at once and the film has no period to keep: nothing
  // comes round, and the ink fades as it always does (stroke-round.js, strokePeriod and dyeFade).
  const hues = echoLoop('3*3', 'c2.1.0');
  try {
    hues.loop.jetsStep(1, 0.37);
    const hand = hues.stroke(2, from, to), d = hues.loop.getDomain(), plan = strokeEchoes(d, hand);
    assert.ok(d.tc && d.tc.m === 1 && strokePeriod(d.tc) === 0 && hand.length >= 2 && plan.length > 0 && plan.every((e) => e.wait === 0), `c2.1.0: colours alone, ${plan.length} copies laid at once`);
    let st = hues.loop.stats().echoes;
    assert.ok(st.going === 0 && st.cycle === 0 && st.waiting === plan.length, `nothing comes round: only the copies wait (${JSON.stringify(st)})`);
    assert.equal(st.dyeFade, JET_ENGINE.dyeFade, 'and the ink fades as it always does');
    for (let k = 0; k < 200; k++) hues.loop.jetsStep(1, DT);   // (14 s: two periods and more)
    st = hues.loop.stats().echoes;
    assert.ok(st.laid === plan.length && st.rounds === 0 && st.waiting === 0 && st.going === 0 && st.cycle === 0, `two periods on, the copies were laid once and nothing came round (${JSON.stringify(st)})`);
    assert.equal(st.dyeFade, JET_ENGINE.dyeFade, 'and the ink still fades as it always does');
  } finally {
    hues.restore();
    resetFlags();
  }

  // While the hand draws, no copy in another colour throws its sparks from the hand's emitter: a spark keeps its
  // emitter's tint for as long as it lives, so the hand's own would change colour as the copy came (stroke-round.js).
  // The loop tells the round the hand's emitter with the Jets' clock, so a copy takes the one of the others left alone
  // the longest. His view when he spoke: 4∗2 with six colours, each generator moving them on by three, half a period
  // on the mirror; a stroke, and at once another, drawn while the first one's copies come. (The hand's ink, and its
  // sparks' tint, move on along the wheel with every piece: painted().spark is the tint of this frame's piece.)
  const six = echoLoop('4*2', 'c6.3.3_t2.1.0');
  try {
    resetFlags();
    const L = six.loop, sameTint = (a, b) => !!a && !!b && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.03;
    assert.ok(L.getDomain().tc && !L.getDomain().colorSym, '4*2 c6.3.3_t2.1.0: an assignment, on a piece with no colouring of its own (the hand\'s sparks are in the tint it throws)');
    L.jetsStep(1, 0.37);
    let emitter = null, frames = 0, others = 0;
    const draw = (pid, n, x0) => {
      let p = { z: [x0, 0], p: [x0, 0, 1] };
      L.onPaintStart(p, pid);
      for (let i = 1; i <= n; i++, frames++) {
        const q = { z: [x0 + 0.002 * i, 0.001 * i], p: [x0 + 0.002 * i, 0.001 * i, 1] };
        L.onPaintMove(p, q, pid); p = q;
        six.laid.length = 0;
        L.stepAndRender(1 / 60);
        const tint = L.painted().spark, lit = six.laid.map((x) => x.s).filter((s) => s.sparks > 0), own = lit.filter((s) => sameTint(s.sparkTint, tint));
        assert.ok(tint && own.length >= 1, `frame ${frames}: the hand threw sparks (${tint})`);
        if (emitter === null) emitter = own[0].sparkFrom;
        assert.ok(own.some((s) => s.sparkFrom === emitter), `frame ${frames}: from its own emitter ${emitter} (${own.map((s) => s.sparkFrom)})`);
        for (const s of lit) {
          if (sameTint(s.sparkTint, tint)) continue;
          others++;
          assert.notEqual(s.sparkFrom, emitter, `frame ${frames}: a copy in another colour (${s.sparkTint.map((v) => v.toFixed(3))}) thrown from the hand's emitter, which throws ${tint.map((v) => v.toFixed(3))}`);
        }
      }
      L.onPaintEnd(pid, false, p);
    };
    draw(2, 40, -0.3);
    const firstLaid = L.stats().echoes.laid, firstEnd = L.jetsState().clock;
    draw(2, 300, 0.1);
    assert.ok(L.jetsState().clock > firstEnd + TC_PERIOD / 2, 'the second stroke was drawn while the first one\'s copies, half a period on, came');
    assert.ok(frames === 340 && others >= frames && L.stats().echoes.laid - firstLaid > 300, `copies in other colours threw sparks while the hand drew (${others} in ${frames} frames, ${L.stats().echoes.laid - firstLaid} copies laid during the second stroke)`);
  } finally {
    six.restore();
    resetFlags();
  }
});

// His notes of Fri 11 Dec 2026, 23:07 ("the thing repeats exactly once ... periodic animation? Like, how it continues
// repeating") and 23:15 ("the time delayed copy ... without sparkles"). The list: every surface and assignment the
// tests above lay, on the plane, the hyperbolic plane and the sphere.
test('what is put in keeps the law for good: every laying of a stroke, in every copy, is at its copy\'s own part of the period', () => {
  const STEP = 1 / 60;
  const cases = [['3*3', 't2.1.0'], ['*632', 't2.1.0.1'], ['*632', 'c2.0.1.0_t2.1.0.1'], ['4*2', 'c6.3.3_t2.1.0'], ['333', 't3.1.2'], ['3333', 't3.1.0.0'],
    ['*2223', 't2.1.1.1.1'], ['*532', 't2.1.1.1'], ['2222', 't2.1.0.0'], ['o', 't2.1.0'], ['*632', 'c2.0.1.0'], ['333', 'c3.1.2']];
  for (const [sig, text] of cases) {
    const { m, d } = lay(sig, text), tc = d.tc, sp = stroke(m, d), T = strokePeriod(tc), t0 = 0.77;
    const timed = tc.m > 1;
    assert.equal(T, timed ? TC_PERIOD : 0, `${sig} ${text}: ${timed ? 'the film\'s period' : 'no period to keep'}`);
    // (as the loop does: the splats have their sparks before their copies are planned)
    sp.forEach((s, i) => { s.tag = i; });
    if (d.kind !== 'S') Object.assign(sp[sp.length - 1], { sparks: 3, sparkFrom: 36, sparkTint: [1, 0.7, 0.6], sparkSize: 0.01 });
    const plan = strokeEchoes(d, sp);
    // (a stroke can cross from one kind of copy into another: each splat is measured from the copy it was laid in)
    const home = sp.map((s) => tcLocate(tc, placeOf(s)).vi), permsOf = sp.map((s) => new Map(strokeEchoes(d, [s]).map((e) => [e.kind, e.perm])));
    const sr = createStrokeRound({ slot0: 36 });
    sr.add(sp, plan, t0, T, 1, (rgb, perm) => tcRecolour(tc.n, rgb, perm));
    const laid = [];
    for (let k = 1; k * STEP <= 3 * TC_PERIOD + 0.4; k++) { const t = t0 + k * STEP; sr.feed(t, (s) => laid.push({ t, s })); }
    // (how often each splat was laid in each kind of copy)
    const count = new Map();
    for (const { t, s } of laid) {
      const kind = tcLocate(tc, placeOf(s)).vi, here = home[s.tag], a = tc.vals[here], b = tc.vals[kind];
      count.set(`${s.tag}/${kind}`, (count.get(`${s.tag}/${kind}`) || 0) + 1);
      if (timed) {
        // (the law: in a copy that is `part` parts of m later than the stroke's, the stroke is seen that much later, every period)
        const part = (((b.t - a.t) % tc.m) + tc.m) % tc.m, ph = (((t - t0) / T - part / tc.m) % 1 + 1) % 1;
        assert.ok(Math.min(ph, 1 - ph) * T < 3 * STEP, `${sig} ${text}: laid in a copy ${part}/${tc.m} of the period on, at ${((t - t0) / T).toFixed(3)} periods`);
      }
      if (s.sparks > 0) {
        const want = tcRecolour(tc.n, [1, 0.7, 0.6], permsOf[s.tag].get(kind) || null);
        assert.ok(s.sparkTint.every((v, k) => Math.abs(v - want[k]) < 1e-9), `${sig} ${text}: its sparks in the tint of its copy`);
        assert.ok(s.sparkFrom >= 36 && s.sparkFrom < 40, 'from an emitter of the pencil\'s');
      }
    }
    for (let kind = 0; kind < tc.N; kind++) {
      for (const s of sp) {
        const n = count.get(`${s.tag}/${kind}`) || 0;
        // (three periods and a little: the stroke's own copy has three returns, a later copy three or four layings; with no period, one and none)
        if (timed) assert.ok(kind === home[s.tag] ? n === 3 : n === 3 || n === 4, `${sig} ${text}: the splat ${s.tag} was laid ${n} times in the copy of kind ${kind}`);
        else assert.equal(n, kind === home[s.tag] ? 0 : 1, `${sig} ${text}: once in every other copy, and never again`);
      }
    }
    if (d.kind !== 'S') assert.ok(laid.filter((x) => x.s.sparks > 0).length >= (timed ? 3 * tc.N : tc.N - 1), `${sig} ${text}: every laying of the stroke's last splat throws its sparks`);
    assert.equal(sr.stats().going, timed ? tc.N * sp.length : 0, `${sig} ${text}: ${timed ? 'all of it goes on coming round' : 'nothing goes round'}`);
  }
  tcClear();
});

test('under a time reversal: where the jets of the turned copies catch, the film brings their strokes too, and the page lays none of its own there', () => {
  const { m, d } = lay('*442', 't4.r1.0.r2'), { tc } = d, splats = stroke(m, d);
  const plan = strokeEchoes(d, splats, 0.4), here = tcLocate(tc, [...splats[0].src.p, 1]).vi;
  assert.ok(splats.length && plan.length === splats.length * (tc.N - 1));
  // (a copy whose time turns round against the stroke's own says so, whichever way the stroke's runs)
  for (const e of plan) assert.equal(!!e.s.back, !!tc.vals[tc.mul[e.kind * tc.N + tc.inv[here]]].r);
  const turned = plan.filter((e) => e.s.back).length;
  assert.equal(turned, splats.length * (tc.N / 2));
  for (const turnCatches of [false, true]) {
    const laid = [], round = createStrokeRound(), loop = { jetClock: 0, turnCatches }, no = () => false;
    const feed = createFluidFeed({ deps: {}, loop, ask: { isWaves: no, isJetsOn: no, isClocksOverlay: no, styledJets: no }, strokeRound: round, fluidGL: { queueSplat: (s) => laid.push(s) }, devLoop: {}, perf: {}, span: null });
    round.add(splats, strokeEchoes(d, splats, 0.4), 0, tc.period, 1, null);
    for (let k = 0; k < 60 * tc.period; k++) { loop.jetClock += 1 / 60; feed.echoes(1 / 60); }
    // (the stroke itself and its copies, once round the period)
    assert.equal(laid.length, splats.length * tc.N - (turnCatches ? turned : 0), turnCatches ? 'the jets catch' : 'all of the jets blow');
    assert.equal(laid.some((s) => s.back), !turnCatches);
  }
  tcClear();
});
