// Time that runs backwards ("Time + Color" with a time reversal): what the kernel gives the engine for it (tcTurnOf), and the rules of the
// film and of the inks (tc-turn.js). One symmetry ρ that turns time round carries a copy whose jets blow onto each copy whose jets catch: what
// those do to the fluid at the time s is what the place ρ⁻¹ y did at the time τ(ρ) − s, turned round. Here: that ρ⁻¹ does take every
// copy that runs backwards into a forwards one, that the jets' own clocks agree with that reading of the time, that on a flat
// surface ρ⁻¹ is a whole shuffle of the fluid's torus, and that the walk which says which way a copy runs agrees with tcLocate. Since Thu
// 24 Dec 2026 on balls, strips and rosettes too: every one of the catalogue's, by its own list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plainName } from './_gl-mock.js';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { createFluidTold } from '../src/fluid-told.js';
import { FAMOUS } from '../src/famous-data.js';
import { tcSet, tcClear, tcInfo, tcParse } from '../src/tc-store.js';
import { tcLocate, tcTurnings, tcTurnSide } from '../src/tc-kernel.js';
import {
  TURN_MAX_WALLS, TURN_FADE, TURN_AHEAD, TURN_SHOTS, TURN_SOLVE, TURN_PAGE_MARGIN, turnLag, turnTimes, turnBracket, turnHues, turnEvery, turnSlots, turnNeed,
  turnFor, turnSolveSteps, turnInkSteps, turnFirstSteps, createTurnPace, turnPastEnds, turnPage, inkStrength, turnMeet,
} from '../src/tc-turn.js';
import { TURN_MEET_GLSL } from '../src/fluid-shaders-common.js';
import { createTurnGL } from '../src/fluid-turn-gl.js';
import { createTurnSolve } from '../src/fluid-turn-solve.js';
import { deviceView } from '../src/device-profile.js';
import { buildJets, jetPackets, jetRadius, tcClock, tcInk, tcRecolour } from '../src/jets.js';
import { valMul, valInv, valKey } from '../src/tc-group.js';
import { apply3, axisTurn, cross3, dot3, len3, mul3, norm3, sub3, transpose3 } from '../src/gl-math.js';
import { TURN_PAGE_GLSL } from '../src/fluid-turn-shaders.js';
import { foldHome } from './_turn-walk.js';
import { glsl } from './_glsl.js';

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  const a = tcParse(text);
  assert.ok(a, `${sig} ${text}: the text of the assignment reads`);
  tcSet({ ...a, sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  assert.ok(d && d.tc, `${sig} ${text}: the assignment is met (${tcInfo().problem})`);
  return { m, d, tc: d.tc, a };
}

/** A small generator of the same numbers every run. */
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/** Points of the fluid's piece and a little beyond it, in the coordinates tcLocate takes. */
function points(d, n, seed) {
  const rnd = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    if (d.kind === 'H') {
      const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9];
      const x = c[0] + (2 * rnd() - 1) * h[0], y = c[1] + (2 * rnd() - 1) * h[1], r2 = x * x + y * y;
      if (r2 > 0.9) { i--; continue; }
      out.push([(2 * x) / (1 - r2), (2 * y) / (1 - r2), (1 + r2) / (1 - r2)]);
    } else if (d.kind === 'S') {
      const u = 2 * rnd() - 1, t = 2 * Math.PI * rnd(), s = Math.sqrt(1 - u * u);
      out.push([s * Math.cos(t), s * Math.sin(t), u]);
    } else if (d.rosette) {
      // (as far as its picture goes)
      const { cell, fade } = d.rosette, r = 0.5 * cell * fade * Math.sqrt(rnd()), t = 2 * Math.PI * rnd();
      out.push([0.5 * cell + r * Math.cos(t), 0.5 * cell + r * Math.sin(t), 1]);
    } else {
      const u = 1.6 * rnd() - 0.3, v = d.frieze ? rnd() - 0.5 : 1.6 * rnd() - 0.3;
      out.push([u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1], 1]);
    }
  }
  return out;
}

/** Every way in which a surface's generators can turn time round, each as an assignment that does nothing else. */
function turnings(sig) {
  const base = baseFluidDomain(makeModel(sig));                       // (none on a rosette of more symmetries than the fluid takes)
  return !base ? [] : tcTurnings(base).list.filter((rev) => rev.some(Boolean)).map((rev) => [sig, 't2.' + rev.map((r) => (r ? 'r0' : '0')).join('.')]);
}
/** All of them on the catalogue's surfaces of one family. */
const family = (cat) => FAMOUS.entries.filter((e) => e.cat === cat).flatMap((e) => turnings(e.ascii));
const BALLS = family('spherical'), STRIPS = family('friezes'), ROSETTES = family('rosettes');
// (balls, strips and rosettes with offsets and colours beside the reversal: his own view of 432, note n-1222-202326, first; and
// some that use up the ball's group, so that its fluid has no symmetry left)
const BESIDE = [
  ['432', 'c2.1.0_t2.r0.0'], ['432', 't3.r0.1'], ['*532', 'c2.1.1.1_t2.r0.r0.r0'], ['2*3', 't2.r0.1'], ['3*2', 'c2.1.0_t4.r1.0'], ['*222', 'c2.0.1.0_t2.r0.r0.r1'], ['222', 'c2.0.1_t2.r0.0'], ['x', 'c2.1_t2.r0'],
  ['22i', 't2.r0.1'], ['*ii', 't4.r1.0'], ['*22i', 'c2.0.1.0_t2.r0.0.r1'], ['*4.', 't2.r0.1'], ['6.', 'c2.1_t2.r0'], ['*5.', 't2.r1.r1'],
];

const CATALOGUE = [...BALLS, ...STRIPS, ...ROSETTES, ...BESIDE];

// surface, assignment: flat tori, closed hyperbolic pieces, pieces with a cusp or a funnel (`fff` and `o∞` have a
// frame of their own); one of each kind where the turn moves the colours too; and the balls, the strips and the rosettes
const CASES = [
  ['*333', 't3.r1.r2.r0'], ['*333', 'c2.1.1.1_t2.r0.r0.r0'], ['*442', 't4.r1.0.r2'], ['*442', 'c2.1.0.1_t4.r1.0.r2'], ['*632', 't2.r0.r0.r0'],
  ['2222', 't2.r0.r1.0'], ['o', 't2.r0.r1'], ['**', 't2.r0.0.r1'], ['22*', 't2.r0.r1.0'], ['*x', 't2.r0.r1'], ['xx', 't2.r0.r1'], ['4*2', 't2.r0.r1'],
  ['632', 't2.r0'], ['442', 't2.r0'],
  ['*642', 't4.r1.0.r2'], ['*642', 'c2.1.1.1_t2.r0.r0.r0'], ['*3232', 't2.r0.r0.0.0'], ['o2', 't2.r0'], ['2223', 't2.0.0.r0'], ['22222', 't2.r0'],
  ['23∞', 't2.0.r0'], ['*∞∞∞', 't2.r0.r0.r0'], ['fff', 't2.r0'], ['o∞', 't2.r0'], ['of', 't2.r0'],
  ...CATALOGUE,
];
test('the lists of the catalogue have their balls, strips and rosettes with a reversal', () => {
  assert.ok(BALLS.length >= 50 && STRIPS.length >= 20 && ROSETTES.length >= 15, `${BALLS.length} ways on balls, ${STRIPS.length} on strips, ${ROSETTES.length} on rosettes`);
});

for (const [sig, text] of CASES) {
  test(`${sig} ${text}: the turn carries every backwards copy into a forwards one, at the time the jets keep`, () => {
    const { d, tc } = lay(sig, text), turn = tc.turn;
    assert.ok(tc.turns, 'the assignment turns time round in some copy');
    // (tcLocate reads a point in the frame of the surface's own piece; the turn in the fluid's, which may be another)
    const own = (y) => (d.midInv ? apply3(d.midInv, y) : y);
    assert.ok(tc.walls.length <= TURN_MAX_WALLS, 'the walk has room for the piece\'s walls');
    assert.ok(turn, 'the kernel gives a turn');
    const vr = tc.vals[turn.vi];
    assert.ok(vr.r, 'its value turns time round');
    // (one that moves no colour, where any value that turns time round moves none)
    const still = (v) => v.p.every((x, c) => x === c);
    if (tc.vals.some((v) => v.r && still(v))) assert.equal(turn.p, null, 'it moves no colour where it need not');
    const iv = tc.index.get(valKey(valInv(vr, tc.m)));
    let back = 0;
    for (const y of points(d, 400, 7)) {
      const ly = tcLocate(tc, own(y)), w = tc.vals[ly.vi];
      assert.equal(tcTurnSide(turn, y), w.r ? 1 : 0, 'the walk says which way the copy runs, as tcLocate does');
      if (!w.r) continue;
      back++;
      const x = apply3(turn.G, y), lx = tcLocate(tc, own(x)), u = tc.vals[lx.vi];
      assert.ok(!u.r, 'the partner stands in a copy that runs forwards');
      assert.equal(lx.vi, tc.mul[iv * tc.N + ly.vi], 'and that copy has the value ρ⁻¹ gives');
      // the jets' clocks: a nozzle of the backwards copy does at s what its partner's copy does at τ(ρ) − s
      const T = tc.period, tau = turn.at * turn.part;
      for (const s of [0.3, 1.7, 4.45]) {
        const here = tcClock(T, w.t / tc.m, s, true), there = tcClock(T, u.t / tc.m, tau - s, false);
        const gap = Math.abs(here.ph - there.ph);
        assert.ok(Math.min(gap, 1 - gap) < 1e-9, `the clocks agree at ${s} (${here.ph} and ${there.ph})`);
      }
      // (and the value of the backwards copy is ρ's after the partner's)
      assert.equal(valKey(valMul(vr, u, tc.m)), valKey(w));
    }
    assert.ok(back > 40, `some of the points stood in copies that run backwards (${back})`);
    assert.equal(!!turn.pre, !!d.mid, 'a piece with a frame of its own has the turn in that frame');
    if (d.kind === 'E') {
      const F = turn.flat, mid = d.frieze ? 0.5 : 0;                      // (a strip's middle line stands at a half of its height)
      assert.ok(F && (d.rosette || F.M.every(Number.isInteger)), 'on the torus the turn is a whole shuffle; a rosette has no slides to keep');
      const uvOf = (x) => [d.inv[0] * x[0] + d.inv[1] * x[1], d.inv[2] * x[0] + d.inv[3] * x[1] + mid];
      for (const y of points(d, 50, 11)) {
        const uv = uvOf(y), want = uvOf(apply3(turn.G, y)), got = [F.M[0] * uv[0] + F.M[1] * uv[1] + F.t[0], F.M[2] * uv[0] + F.M[3] * uv[1] + F.t[1]];
        for (let k = 0; k < 2; k++) { const e = got[k] - want[k]; assert.ok(Math.abs(e - Math.round(e)) < 1e-7, 'the shuffle is ρ⁻¹ up to the torus\'s own slides'); }
      }
    }
    assert.equal(!!turn.ends, !!(d.frieze || d.rosette), 'a strip and a rosette end');
  });
}

test('the jets laid on a piece with a turn: a nozzle of a backwards copy is its partner\'s, by the turn', () => {
  const { m, d, tc } = lay('*442', 't4.r1.0.r2');
  const js = buildJets(m, d), turn = tc.turn, T = tc.period, tau = turn.at * turn.part;
  assert.ok(js && js.jets.length && turn);
  const place = (j) => [j.uv[0] * d.e1[0] + j.uv[1] * d.e2[0], j.uv[0] * d.e1[1] + j.uv[1] * d.e2[1], 1];
  const wrapD = (x) => x - Math.round(x);
  let seen = 0;
  for (const j of js.jets) {
    if (!tc.vals[j.tcv].r) continue;
    const x = apply3(turn.G, place(j)), ux = [d.inv[0] * x[0] + d.inv[1] * x[1], d.inv[2] * x[0] + d.inv[3] * x[1]];
    // (the same nozzle, where ρ⁻¹ takes this one, up to a symmetry of the fluid's piece)
    const o = js.jets.find((k) => k.src === j.src && !tc.vals[k.tcv].r && d.syms.some((sy) => {
      const du = wrapD(sy.M[0] * k.uv[0] + sy.M[1] * k.uv[1] + sy.t[0] - ux[0]), dv = wrapD(sy.M[2] * k.uv[0] + sy.M[3] * k.uv[1] + sy.t[1] - ux[1]);
      return Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]) < 1e-6;
    }));
    assert.ok(o, `the jet ${j.name} has a partner that runs forwards`);
    for (const s of [0.2, 2.9, 5.1]) {
      const a = tcClock(T, j.tph, s, j.tback).ph, b = tcClock(T, o.tph, tau - s, o.tback).ph, gap = Math.abs(a - b);
      assert.ok(Math.min(gap, 1 - gap) < 1e-9, `${j.name}: its round at ${s} is its partner's at ${tau - s}`);
    }
    seen++;
  }
  assert.ok(seen > 0, 'some jets stand in copies that run backwards');
});

// ---------------------------------------------------------------------------------------------------------------
// the film's times (tc-turn.js)

test('the film a backwards copy shows: the last time that has been of those the law names, and the mirror moments', () => {
  for (const [T, tau] of [[6, 0], [6, 1.5], [6, 4], [4, 1], [9, 6]]) {
    for (let i = 0; i < 400; i++) {
      const s = 0.037 * i + 0.011, t = turnTimes(s, tau, T);
      assert.ok(t.lag >= 0 && t.lag < T, 'the film is at most a period old');
      assert.equal(t.at, s - t.lag);
      // (the law: a time that is tau − s up to whole periods)
      const off = (t.at - (tau - s)) / T;
      assert.ok(Math.abs(off - Math.round(off)) < 1e-9, `the film's time is tau − s up to whole periods (${s})`);
      assert.equal(t.at2, t.at - T);
      assert.ok(t.w2 >= 0 && t.w2 <= 1 && (t.w2 === 0 || t.lag < TURN_FADE) && (t.lag > 0.99 * TURN_FADE || t.w2 > 0), 'the film of a period before is shown only while the lag has just come round');
    }
    // the mirror moments: there the copy shows its partner as it is now
    for (const s of [tau / 2 + T, tau / 2 + 1.5 * T, tau / 2 + 2 * T]) {
      const l = turnLag(s, tau, T);
      assert.ok(Math.min(l, T - l) < 1e-9, `at ${s} the lag has come round`);
    }
    // across the moment the lag comes round, what is shown does not jump: just before it the film of nearly a period
    // ago, and just after it all of the film of a period before
    const s0 = tau / 2 + 2 * T, before = turnTimes(s0 - 1e-6, tau, T), after = turnTimes(s0 + 1e-6, tau, T);
    assert.ok(Math.abs(before.at - after.at2) < 1e-5 && after.w2 > 0.999 && before.w2 === 0);
    // and the lag grows twice as fast as the clock
    const a = turnLag(s0 + 0.2, tau, T), b = turnLag(s0 + 0.7, tau, T);
    assert.ok(Math.abs(b - a - 1) < 1e-9);
  }
});

test('the ring: the two kept pictures round a time, and the times it does not hold', () => {
  // a ring of 8 places that has come round once: the newest picture at the place 2
  const times = new Float64Array([5.0, 5.5, 5.9, 2.5, 3.0, 3.5, 4.0, 4.5]), newest = 2, count = 8;
  const at = (t, ahead) => turnBracket(times, newest, count, t, ahead);
  let b = at(3.2);
  assert.deepEqual([b.a, b.b], [4, 5]);
  assert.ok(Math.abs(b.mix - 0.4) < 1e-9 && Math.abs(b.da - 0.2) < 1e-9 && Math.abs(b.db - 0.3) < 1e-9);
  b = at(4.75); assert.deepEqual([b.a, b.b], [7, 0]);                       // (across the ring's end)
  b = at(2.5); assert.deepEqual([b.a, b.b, b.mix], [3, 4, 0]);              // (the oldest picture itself)
  b = at(5.9); assert.deepEqual([b.a, b.b], [1, 2]); assert.ok(Math.abs(b.mix - 1) < 1e-9);
  // a little past the newest: the last two, carried on (mix over 1, the way to b below 0)
  b = at(5.93); assert.deepEqual([b.a, b.b], [1, 2]); assert.ok(b.mix > 1 && b.db < 0 && Math.abs(b.da - 0.43) < 1e-9);
  assert.equal(at(5.9 + TURN_AHEAD + 0.01), null, 'further past the newest it holds nothing');
  assert.equal(at(2.49), null, 'nor before the oldest');
  assert.equal(turnBracket(times, newest, 1, 5.9), null, 'one picture is no film');
  assert.equal(turnBracket(times, -1, 0, 5.9), null);
  // a ring that is not full yet: only the pictures kept so far count
  const few = new Float64Array([1.0, 1.2, 1.4, 0, 0, 0]);
  assert.deepEqual([turnBracket(few, 2, 3, 1.1).a, turnBracket(few, 2, 3, 1.1).b], [0, 1]);
  assert.equal(turnBracket(few, 2, 3, 0.5), null);
  // two pictures of the same moment (the newest is written again at every step) are no division by nothing
  const same = new Float64Array([1.0, 1.0, 0, 0]);
  assert.equal(turnBracket(same, 1, 2, 1.0).mix, 1);
});

test('the ring has room for what the film needs, at every period', () => {
  for (const T of [2, 3, 4, 6, 8, 12]) {
    const every = turnEvery(T), slots = turnSlots(T), need = turnNeed(T);
    assert.ok(Math.abs(every * TURN_SHOTS - T) < 1e-9);
    // (a full ring: every place but the newest a picture that stays, `every` apart; the newest is the fluid as it is now)
    assert.ok((slots - 2) * every >= need - 1e-9, `period ${T}: ${slots} places hold ${need} s`);
    assert.ok(need >= T + TURN_FADE, 'a period, and the fade where the lag comes round');
    // (the solve: the flow alone, for long enough that its film has come round and been in the wind for more than a period; then the ink with it, whose
    // own film is whole, and has come in, before the last step)
    const ink = turnInkSteps(T), flow = turnSolveSteps(T) - ink;
    assert.ok(flow >= (need + T) * TURN_SOLVE.rate - 1 || T < 3, `period ${T}: the flow runs ${flow} steps alone`);
    assert.ok(ink >= (need + TURN_SOLVE.ramp) * TURN_SOLVE.rate || T < 3, `and the ink ${ink}`);
  }
});

test('the solve takes as many steps a frame as its frames bear', () => {
  const desk = createTurnPace(false), phone = createTurnPace(true);
  assert.equal(desk.n, 3); assert.equal(phone.n, 2);
  for (const touch of [false, true]) { const gentle = createTurnPace(touch, true), seen = Array.from({ length: 13 }, () => gentle.next(16.7)); assert.deepEqual([seen[0], seen[4], seen[5], seen[11]], [1, 1, 2, 3], 'where the first pictures of a visit are drawn beside it: one, and more as they come on time'); }
  assert.equal(desk.next(NaN), 3, 'the first frame is no reading');
  assert.equal(desk.next(900), 3, 'nor is a frame after a rest');
  for (let i = 0; i < 5; i++) assert.equal(desk.next(16.7), 3);
  assert.equal(desk.next(16.7), 4, 'six frames on time: one step more');
  for (let i = 0; i < 60; i++) desk.next(16.7);
  assert.equal(desk.n, 8, 'and no more than eight');
  assert.equal(desk.next(34), 7, 'a late frame: one fewer');
  for (let i = 0; i < 20; i++) desk.next(40);
  assert.equal(desk.n, 1, 'and never fewer than the frame\'s own step');
  for (let i = 0; i < 60; i++) phone.next(16.7);
  assert.equal(phone.n, 4, 'a phone stops at four');
  // (a frame between on time and late changes nothing)
  const mid = createTurnPace(false);
  mid.next(16.7);
  for (let i = 0; i < 30; i++) mid.next(23);
  assert.equal(mid.n, 3);
  // A screen that gives 30 pictures a second, or 20: every frame is late by a sixtieth of a second, whatever the solve
  // asks. The frames are judged beside the shortest of them, so the solve still takes as many steps as they bear,
  // and one fewer only when a frame is late beside those (Sun 20 Dec 2026: it went at one step a frame, 39 s).
  for (const ms of [33.3, 50]) {
    const slow = createTurnPace(false), slowPhone = createTurnPace(true);
    for (let i = 0; i < 60; i++) { slow.next(ms); slowPhone.next(ms); }
    assert.equal(slow.n, 8, `frames of ${ms} ms: the most a mouse's screen takes`);
    assert.equal(slowPhone.n, 4, `frames of ${ms} ms: the most a phone takes`);
    assert.equal(slow.next(1.7 * ms), 7, 'a frame late beside the others: one fewer');
    for (let i = 0; i < 6; i++) slow.next(ms);
    assert.equal(slow.n, 8, 'and one more again');
  }
  // (a screen that is slow for a moment and then gives its sixty: the yardstick is the shortest frame, so it is a
  // sixtieth of a second from then on)
  const warm = createTurnPace(false);
  for (let i = 0; i < 3; i++) warm.next(40);
  warm.next(16.7);
  assert.equal(warm.next(34), 2, 'late beside a frame of a sixtieth');
  // where the pacer gives a picture every 8.3 ms, that is the time a frame is judged by
  const fast = createTurnPace(false);
  for (let i = 0; i < 6; i++) fast.next(8.4, 8.33);
  assert.equal(fast.n, 4);
  assert.equal(fast.next(16.7, 8.33), 3, 'a frame of two pictures\' time is late there');
});

test('the solve finds the flow at three steps for one of its pace, and then lets the ink follow; where there is no ink yet the jets of all copies blow some before it', () => {
  const { d } = lay('*442', 't4.r1.0.r2'), T = turnFor(d).period;
  for (const touch of [false, true]) {
    const loop = { fluidDomain: d, jetClock: 0, jetSet: { radius: 0.05, jets: [] }, turnGain: 0, turnCatches: false }, told = {}, solve = createTurnSolve({ deps: {}, loop, turnWanted: () => true, fluidGL: { turnStats: () => ({ touch, ready: false }), turnAwaited: () => false, setTurn(now) { Object.assign(told, now); } } });
    // (`flowed`: the steps that the ink has flowed on a field that was empty; null: on one that was not)
    for (const flowed of [null, 0, 72, 1000]) {
      solve.arm(flowed !== null);
      assert.equal(loop.turnCatches, false, 'a new piece: all of its jets blow');
      for (let i = 0; i < (flowed || 0); i++) solve.drive();
      const first = flowed === null ? 0 : Math.max(0, turnFirstSteps(T) - flowed), ran = { first: 0, flow: 0, ink: 0 }, frames = [];
      assert.equal(solve.begin(), first + turnSolveSteps(T));
      while (solve.left() > 0) {
        const n = solve.frameSteps(), of = { n, first: 0, flow: 0, ink: 0 };
        // (the jets of the copies that turn time round are silent from the first step of the flow alone)
        for (let i = 0; i < n && solve.left() > 0; i++) { of[!loop.turnCatches ? 'first' : solve.flowOnly() ? 'flow' : 'ink']++; solve.drive(); solve.took(); }
        for (const part of ['first', 'flow', 'ink']) ran[part] += of[part];
        frames.push(of);
      }
      assert.deepEqual(ran, { first, flow: turnSolveSteps(T) - turnInkSteps(T), ink: turnInkSteps(T) });
      assert.deepEqual([told.jets === loop.jetSet, told.nozzle], [true, 0.05], 'the film is told of the jets themselves, whose ink its walk lays');
      assert.ok(frames.every((f) => [f.first, f.flow, f.ink].filter(Boolean).length === 1), 'no frame has steps of two parts');
      if (!first) assert.equal(frames[0].flow, TURN_SOLVE.light * createTurnPace(touch).n);
    }
  }
  tcClear();
});

test('a stopped print whose piece goes while its picture is still being made has the rest of it made on the next, once that has stood, and is of the moment that it stopped at; one that is whole is left alone, and a print that runs begins anew', (t) => {
  t.after(() => { delete globalThis.__perfRealNow; tcClear(); });
  const { d } = lay('*442', 't4.r1.0.r2'), loop = { fluidDomain: d, jetClock: 0, jetSet: null, turnGain: 0, turnCatches: false }, solve = createTurnSolve({ deps: {}, loop, turnWanted: () => true, fluidGL: { turnStats: () => ({ touch: false, ready: false }), turnAwaited: () => false, setTurn() {} } });
  let now = 1000, clock = 0; globalThis.__perfRealNow = () => now;
  // (as fluid-step.js has it: the clock goes back by what is to come, and on with each step)
  const begin = () => { assert.ok(solve.isDue() && solve.canBegin(false), 'it can begin'); clock -= solve.begin(); }, take = (n) => { for (let i = 0; i < n && solve.left() > 0; i++) { solve.took(); clock++; } }, slide = () => { for (let i = 0; i < 5; i++) { solve.arm(false, true); assert.ok(solve.isDue(), 'the rest is to come'); assert.equal(solve.left(), 0); assert.equal(solve.canBegin(false), false, 'not under the slider'); now += 100; } now += TURN_SOLVE.standMs; };
  solve.arm(true, true); solve.follow(); now += TURN_SOLVE.standMs;
  for (const [n, ran] of [0, 1, 100, 700].entries()) { if (n) slide(); begin(); take(ran); }
  slide(); begin(); take(Infinity);
  assert.deepEqual([solve.left(), clock], [0, 0], 'the picture is whole, and of the moment that it stopped at');
  solve.arm(false, true); assert.equal(solve.isDue(), false, 'a whole one goes over as it is');
  // (and before the solve has begun: a slider in the first second of a page that opens with its print stopped)
  solve.arm(true, true); solve.follow(); slide(); begin(); take(Infinity); assert.deepEqual([solve.left(), clock], [0, 0]);
  solve.begin(); solve.arm(false, false); assert.equal(solve.isDue(), false, 'a print that runs'); assert.equal(solve.ripe(true), false); now += TURN_SOLVE.standMs; assert.equal(solve.ripe(true), true);
});

test('which pieces the engine runs backwards: every one of the list, and none without a reversal', () => {
  for (const [sig, text] of CASES) { const { d } = lay(sig, text); assert.ok(turnFor(d) && turnFor(d) === d.tc.turn, `${sig} ${text}`); }
  for (const [sig, text] of [['*442', 't2.1.0.0'], ['332', 't3.1.2'], ['*∞∞', 't2.0.1'], ['*4.', 't2.0.1']]) assert.equal(turnFor(lay(sig, text).d), null, `${sig} ${text}: offsets alone`);
  // (a piece of the hyperbolic plane is worked by its own walls; and the kernel gives a piece of too many walls no turn)
  const { d } = lay('*642', 't4.r1.0.r2');
  assert.equal(turnFor({ ...d, walls: [] }), null);
  assert.equal(turnFor(null), null);
  assert.equal(turnFor({ kind: 'E' }), null);
  tcClear();
});

test('a solve whose print makes way for another a while stands as it is, with its bar away, and goes on from there; let go meanwhile, the next one has its bar', (t) => {
  // (Unfold opens in the Quotient, and the Jets come back once it is shut: fluid-loop.js, makeWay. Their bar stood still over the open figure, for as long as one looked at that: Sun 27 Dec 2026)
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const { d } = lay('*442', 't4.r1.0.r2'), loop = { fluidDomain: d, jetClock: 0, jetSet: null, turnGain: 0, turnCatches: false }, told = [];
  const solve = createTurnSolve({ deps: {}, loop, turnWanted: () => true, fluidGL: { turnStats: () => ({ touch: false, ready: false }), turnAwaited: () => false, setTurn() {} } });
  solve.progress.subscribe((s) => told.push(s));
  solve.arm(false); solve.begin();
  for (let i = 0; i < 40; i++) { solve.drive(); solve.took(); }
  now += 2000; solve.frameSteps(); solve.told();
  const { done, elapsedMs } = solve.progress.getState(), left = solve.left();
  assert.ok(done === 40 && elapsedMs === 2000);
  solve.rest(true); now += 60000;
  const away = told.at(-1);
  assert.deepEqual([away.active, away.dropped, solve.left()], [false, true, left], 'the bar goes without a word, and nothing of the solve is lost');
  solve.rest(false);
  assert.deepEqual([told.at(-1).active, told.at(-1).done, solve.progress.getState().elapsedMs], [true, 40, 2000], 'and it is there again, at the same place and with the same time');
  // (the minute is no late frame, by which the solve would take fewer steps from then on)
  const n = solve.frameSteps(); now += 17; assert.ok(solve.frameSteps() >= n);
  solve.rest(true); solve.forget(); solve.arm(false); solve.begin();
  assert.equal(solve.progress.getState().active, true);
  tcClear();
});

test('a turn that moves the colours: the film\'s ink is turned as far as the jets\' own colours are moved', () => {
  // (a slide that turns time round and moves four colours on by one: no symmetry that turns time round leaves them)
  const { m, d, tc } = lay('o', 'c4.1.0_t2.r0.0'), turn = tc.turn;
  assert.ok(turn && turn.p && turn.p.join('') !== '0123');
  const js = buildJets(m, d);
  const place = (j) => [j.uv[0] * d.e1[0] + j.uv[1] * d.e2[0], j.uv[0] * d.e1[1] + j.uv[1] * d.e2[1], 1];
  const wrapD = (x) => x - Math.round(x);
  let seen = 0;
  for (const j of js.jets) {
    if (!tc.vals[j.tcv].r) continue;
    const x = apply3(turn.G, place(j)), ux = [d.inv[0] * x[0] + d.inv[1] * x[1], d.inv[2] * x[0] + d.inv[3] * x[1]];
    const o = js.jets.find((k) => k.src === j.src && !tc.vals[k.tcv].r && d.syms.some((sy) => {
      const du = wrapD(sy.M[0] * k.uv[0] + sy.M[1] * k.uv[1] + sy.t[0] - ux[0]), dv = wrapD(sy.M[2] * k.uv[0] + sy.M[3] * k.uv[1] + sy.t[1] - ux[1]);
      return Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]) < 1e-6;
    }));
    assert.ok(o, `the jet ${j.name} has a partner that runs forwards`);
    assert.equal(j.tccNow, turn.p[o.tccNow], 'the backwards copy\'s colour is the partner\'s, moved by the turn');
    seen++;
  }
  assert.ok(seen > 0);
  // what the engine is handed: each colour's hue, and how far the turn turns it: on to the hue of the colour it becomes
  const hues = turnHues(tc.n, turn.p, tcInk);
  assert.ok(Array.isArray(hues) && hues.length === tc.n && hues.some((h) => h[1] !== 0));
  const hueOf = ([r, g, b]) => { const mx = Math.max(r, g, b), dd = mx - Math.min(r, g, b); return (((mx === r ? (g - b) / dd : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4) / 6) % 1 + 1) % 1; };
  const mid = (k) => [0.5 * (k.a[0] + k.b[0]), 0.5 * (k.a[1] + k.b[1]), 0.5 * (k.a[2] + k.b[2])];
  for (let c = 0; c < tc.n; c++) {
    const from = hueOf(mid(tcInk(tc.n, c))), to = hueOf(mid(tcInk(tc.n, turn.p[c])));
    const row = hues.find((h) => Math.abs(h[0] - from) < 1e-9);
    assert.ok(row, `colour ${c} has its row`);
    const gap = Math.abs((((from + row[1]) % 1) + 1) % 1 - to);
    assert.ok(Math.min(gap, 1 - gap) < 1e-9, `colour ${c} is turned on to colour ${turn.p[c]}`);
    // and that is where the pencil's own recolouring takes an ink of that colour (jets.js)
    const got = hueOf(tcRecolour(tc.n, mid(tcInk(tc.n, c)), turn.p)), gap2 = Math.abs(got - to);
    assert.ok(Math.min(gap2, 1 - gap2) < 0.02, `as tcRecolour does (${got} for ${to})`);
  }
  assert.equal(turnHues(2, null, tcInk), null, 'a turn that moves no colour hands the engine none');
  assert.equal(turnHues(1, [0], tcInk), null);
  assert.equal(turnHues(3, [0, 1, 2], tcInk), null, 'nor does one that leaves each where it is');
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// the ball's page

// (as the shaders have it, fluid-turn-shaders.js, TURN_PAGE_GLSL, in the page's own frame: where a place of it stands, and back; a flow there as the
// two numbers it has once the ball is rolled to bring the place to the page's middle, and back)
const pageIn = ([x, y]) => { const k = Math.min(1, Math.sqrt(1.9999 / Math.max(1e-9, x * x + y * y))); return [k * x, k * y]; };
const pageDir = (at) => { const [x, y] = pageIn(at), r2 = x * x + y * y, q = Math.sqrt(2 - r2); return [x * q, y * q, 1 - r2]; };
const pagePlace = ([x, y, z]) => { const n = Math.sqrt(z < 0 ? (x * x + y * y) / (1 - z) : 1 + z); return [x / n, y / n]; };
const pageRolled = (at, v) => { const [x, y] = pageIn(at), z = 1 - x * x - y * y, k = z < -0.5 ? -(x * v[0] + y * v[1]) / z : v[2] / Math.sqrt(1 + z); return [v[0] - x * k, v[1] - y * k]; };
const pageFlow = (at, [a, b]) => { const [x, y] = pageIn(at), k = x * a + y * b; return [a - k * x, b - k * y, -k * Math.sqrt(2 - x * x - y * y)]; };

test('the ball\'s page as it is said here is the shaders\' own, by their text', () => {
  const run = glsl(`#version 300 es
uniform vec2 uS, uA;
uniform vec3 uD, uV;
out vec4 dir;
out vec4 at;
out vec4 rolled;
out vec4 back;` + TURN_PAGE_GLSL + `
void main() {
  dir = vec4(pageDir(uS), 0.0); at = vec4(pageAt(uD), pageUv(uS));
  rolled = vec4(pageRolled(uS, uV), 0.0, 0.0); back = vec4(pageFlow(uS, uA), 0.0);
}`), rnd = rng(17), some = (n, k = 1) => Array.from({ length: n }, () => k * (2 * rnd() - 1)), uPage = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  for (let i = 0; i < 400; i++) {
    const uS = some(2, Math.SQRT2), uA = some(2), uD = norm3(some(3)), uV = some(3), uHalf = [0.3 + rnd(), 0.3 + rnd()], got = run({ uS, uA, uD, uV, uPage, uHalf }, [0, 0]);
    const same = (name, want) => want.forEach((x, k) => assert.ok(Math.abs(got[name][k] - x) < 1e-12 * (1 + Math.abs(x)), `${name} at ${name === 'at' ? uD : uS}: ${got[name]}, and here ${want}`));
    same('dir', pageDir(uS));
    same('at', [...pagePlace(uD), 0.5 + uS[0] / (2 * uHalf[0]), 0.5 + uS[1] / (2 * uHalf[1])]);
    same('rolled', pageRolled(uS, uV));
    same('back', pageFlow(uS, uA));
  }
  // (what the cube has of a flow is rounded to sixteen bits: nowhere on the page is that made much of. Until Fri 25 Dec 2026 it was, along the circle a
  //  quarter of the way round, and the wind of ∗ and 22 had spots there as strong as itself)
  let most = 0;
  for (let i = 0; i < 4000; i++) {
    const uS = some(2, Math.SQRT2), off = norm3(some(3)), [a, b] = pageRolled(uS, off);
    most = Math.max(most, Math.hypot(a, b));
  }
  assert.ok(most < 5, `an error of 1 becomes ${most.toFixed(1)}`);
});

test('the ball\'s page: it holds the whole piece of what costs nothing with its margin, and the ring\'s place is the partner\'s', () => {
  const { radii, least } = TURN_PAGE_MARGIN, tried = new Set();
  let ones = 0;
  // (every symmetry group a reversal leaves on the catalogue's balls: alone, and with two colours moved by every generator that can)
  for (const [sig, text] of [...BALLS, ...BALLS.map(([sig, t]) => [sig, `c2.${t.slice(3).replace(/r?0/g, '1')}_${t}`]), ...BESIDE]) {
    const m = makeModel(sig), a = tcParse(text);
    tcClear(); tcSet({ ...a, sig: tcSigOf(m) });
    const d = buildFluidDomain(m), turn = turnFor(d);
    if (d.kind !== 'S' || !turn) continue;                            // (two colours that do not fit this group)
    const what = `${sig} ${text}, ${d.group.length} symmetries that cost nothing`, r = jetRadius(d.tc.base), { B, half } = turnPage(d.group, turn, r), Bi = transpose3(B), GB = mul3(turn.G, B);
    const spots = points(d, tried.has(d.group.length) ? 2000 : 20000, 3);
    tried.add(d.group.length);
    mul3(Bi, B).forEach((v, k) => assert.ok(Math.abs(v - (k % 4 ? 0 : 1)) < 1e-12, `${what}: the page's frame is a frame`));
    if (d.group.length === 1) {
      // nothing but the identity costs nothing: the page is the whole ball, and the place it smears, opposite its middle, is
      // as deep in a copy that runs forwards as any place is, to the spacing of the places it was chosen from
      ones++;
      assert.deepEqual(half, [Math.SQRT2, Math.SQRT2], what);
      // (how far a place of a copy whose jets blow is from the walls where time turns round: the surface's own piece is all that is nearer to p0 than to any image)
      const turning = turn.walls.filter((wl) => wl.r).map(({ w }) => norm3(sub3(turn.p0, w))), far = [-B[2], -B[5], -B[8]];
      const depth = (x) => { const { q, side } = foldHome(turn, x); return side ? 0 : Math.asin(Math.min(...turning.map((n) => dot3(q, n)))); };
      const deepest = Math.max(...spots.map(depth));
      assert.ok(depth(far) > deepest - 0.07, `${what}: the smeared place is ${depth(far).toFixed(3)} from where time turns round, and the deepest ${deepest.toFixed(3)}`);
      // and as the engine asks for it, by the mouths too: a nozzle's width and more from every one of them, of both kinds, on the page and at the partners. (On ∗ the deepest place is a mouth's own, and the ink that came to it was a spray)
      const jets = buildJets(m, d).jets.map((j) => j.copies[0].p), told = turnPage(d.group, turn, r, jets), smeared = [-told.B[2], -told.B[5], -told.B[8]], off = Math.min(...jets.flatMap((p) => [smeared, apply3(turn.G, smeared)].map((x) => len3(sub3(x, p)))));
      assert.ok(off > 3 * r && depth(smeared) > 0.5 * off - 0.07, `${what}: the smeared place is ${off.toFixed(3)} from the nearest mouth, whose radius is ${r.toFixed(3)}, and ${depth(smeared).toFixed(3)} from where time turns round`);
    }
    const images = d.group.map((g) => apply3(g, d.p0)), margin = Math.SQRT1_2 * Math.max(least, radii * r);
    let left = Infinity, ring = 0, flow = 0;
    for (const x of spots) {
      // the engine's fold: the element of the group whose image of p0 is nearest brings the place home
      let near = 0, most = -2;
      images.forEach((q, k) => { const c = dot3(x, q); if (c > most) { most = c; near = k; } });
      const h = apply3(transpose3(d.group[near]), x), dir = apply3(Bi, h), at = pagePlace(dir);
      if (d.group.length > 1) for (const k of [0, 1]) left = Math.min(left, half[k] - Math.abs(at[k]));
      // the ring's picture at that place of the page was taken at G B d(s), which is some copy, by the group, of G x
      const taken = apply3(GB, pageDir(at)), partner = apply3(turn.G, x);
      ring = Math.max(ring, Math.min(...d.group.map((g) => len3(sub3(apply3(g, taken), partner)))));
      // and a flow comes back from the page as it was, no larger and no smaller on it than on the ball, at the smeared place too
      const v = cross3(dir, [0.3, -0.7, 0.2]), a = pageRolled(at, v);
      flow = Math.max(flow, len3(sub3(pageFlow(at, a), v)), Math.abs(Math.hypot(...a) - len3(v)));
    }
    if (d.group.length > 1) assert.ok(left > 0.99 * margin && half.every((x) => x <= Math.SQRT2), `${what}: past every home the page has its margin (${left.toFixed(4)} of ${margin.toFixed(4)})`);
    // (where the page is the whole ball its rim is a hair off the point opposite: pageIn)
    const hair = d.group.length > 1 ? 1e-9 : 0.0142;
    assert.ok(ring < hair, `${what}: a place of the page has its partner at the same place of the ring (${ring})`);
    assert.ok(flow < hair, `${what}: a flow comes back from the page as it was (${flow})`);
  }
  assert.ok(tried.size >= 9 && ones > 3, `pieces of ${[...tried].sort((x, y) => x - y).join(', ')} symmetries were tried, ${ones} times one of none`);
  tcClear();
});

test('which way a place of the picture runs: on a ball turned any way, and no way at all past a strip\'s edges, a rosette\'s rim and the ball', () => {
  for (const [sig, text] of [['432', 'c2.1.0_t2.r0.0'], ['*', 't2.r0'], ['22i', 't2.r0.0'], ['*ii', 't2.r0.0'], ['*4.', 't2.r0.r0'], ['*5.', 't2.r0.r0'], ['*442', 't4.r1.0.r2']]) {
    const { m, d, tc } = lay(sig, text), S = d.kind === 'S', view = axisTurn(...norm3([1, 2, -0.5]), 0.9);
    if (S) m.st = { ...m.st, view };
    // (the picture's frame is the surface's, seen by the view; and a point the picture does not show is none)
    const V = m.st.view, seen = S ? (x) => apply3(view, x) : (x) => [V[0] * x[0] + V[1] * x[1] + V[2], V[3] * x[0] + V[4] * x[1] + V[5], 1];
    let here = null;
    const { turnSideAt } = createFluidTold({ deps: { getDisc: () => ({ toPoint: () => (here ? { p: here } : null) }), getModel: () => m }, loop: { fluidDomain: d }, ask: {} });
    assert.equal(turnSideAt(0, 0), -1, `${sig}: no point of the picture`);
    const ways = new Set();
    for (const x of points(d, 200, 31)) {
      here = seen(x);
      const way = turnSideAt(0, 0);
      assert.equal(way, tc.vals[tcLocate(tc, x).vi].r ? 1 : 0, `${sig} ${text}: the way its copy runs`);
      ways.add(way);
    }
    assert.equal(ways.size, 2);
    const past = d.frieze ? [[0.3, 1.01 * d.stripHalf, 1], [2, -1.4 * d.stripHalf, 1]] : d.rosette ? [[0.1, 0.1, 1], [0.5 * d.rosette.cell * (1 + 1.01 * d.rosette.fade), 0.5 * d.rosette.cell, 1]] : [];
    for (const x of past) { here = seen(x); assert.equal(turnSideAt(0, 0), -1, `${sig}: past the end of the picture (${x})`); }
  }
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// where two inks meet

/** The shader's own words, run as they stand. */
const meet = glsl(`#version 300 es
uniform vec4 uInk, uFilm;
uniform vec2 uMuch;
out vec4 o;` + TURN_MEET_GLSL + `
void main() { o = meet(uInk, uFilm, uMuch); }`);

test('two inks at one place mix, nearly all of it the stronger one; the same picture when they change places; and there is no edge in it that neither ink has', () => {
  const rnd = rng(5), ink = () => { const a = rnd(); return [a * rnd(), a * rnd(), a * rnd(), a]; }, none = [0, 0, 0, 0], same = (a, b, why) => a.forEach((c, i) => assert.ok(Math.abs(c - b[i]) < 1e-12, `${why}: ${a} and ${b}`));
  for (let n = 0; n < 400; n++) {
    const y = ink(), f = ink(), g = rnd(), p = turnMeet(y, f);
    same(p, turnMeet(f, y), 'the picture is the same from either side');
    same(turnMeet(y, none), y, 'where there is one ink alone it is there as it is');
    same(turnMeet(y, f, 0), y, 'and so is the fluid\'s own while there is nothing of the film');
    same(meet({ uInk: y, uFilm: f, uMuch: [1, g] }, [0, 0]).o, turnMeet(y, f, g), 'the shader');
  }
  // (two pure colours: as much of the mixture as there is of the stronger, at a plume's side too, where the one of them comes to its end. By the inks as they stand, colour times
  //  amount, there was less of it there, and a dark line round every plume)
  for (let n = 0; n <= 100; n++) for (const b of [0.2, 0.5, 0.9]) { const a = n / 100, p = turnMeet([a, 0, 0, a], [0, b, 0, b]), most = Math.max(a, b); assert.ok(Math.abs(p[0] + p[1] - most) < 2e-3 * most && Math.abs(p[3] - most) < 2e-3 * most, `${a} over ${b}: ${p}`); }
  // (the two are not to be seen one through the other: his "they cannot occupy the same space", Tue 22 Dec 2026. Where the one is twice as strong it has all of the place but a seventeenth)
  assert.ok(turnMeet([0.8, 0, 0, 0.8], [0, 0.4, 0, 0.4])[1] < 0.06 * 0.8);
  // (and nothing comes of a sudden: his "I can clearly see the boundary between forward and backward flows, it looks unnatural", Sun 27 Dec 2026. As the inks grow old along the flow, the one by as
  //  much as the other is younger, the picture goes from the one to the other no faster than so many times as they change)
  const step = 0.002, seen = Array.from({ length: 401 }, (_, i) => { const x = (i - 200) * step, a = 0.55 * Math.exp(x), b = 0.55 * Math.exp(-x); return turnMeet([a, 0, 0, a], [0, b, 0, b]); });
  const fastest = Math.max(...seen.slice(1).map((p, i) => Math.max(Math.abs(p[0] - seen[i][0]), Math.abs(p[1] - seen[i][1])) / (0.55 * step)));
  assert.ok(fastest > 1.5 && fastest < 3, `the picture changes ${fastest} times as fast as the inks do`);
  // (black is no ink, whatever its strength says: the dark plumes of the Jets take no place from a light one, and a dim rim has little)
  assert.ok(inkStrength([0, 0, 0, 1]) < 0.002 && turnMeet([0, 0, 0, 1], [0, 0.3, 0, 0.3])[1] > 0.299);
  assert.ok(Math.abs(inkStrength([0.1, 0.02, 0, 0.5]) - 0.2005) < 1e-9 && Math.abs(inkStrength([0.3, 0.9, 0.1, 0.5]) - 0.5005) < 1e-9);
});

test('under a shown film a shared site lays what the copies that run forwards bring, and no more', () => {
  let sitesBoth = 0, sitesBackOnly = 0;
  for (const [sig, text] of [['*632', 'g1_c2.0.1_t2.0.r0'], ['*632', 't2.r0.r0.r0'], ['*442', 't4.r1.0.r2'], ['*333', 't3.r1.r2.r0'], ['*642', 't4.r1.0.r2'], ['442', 't2.0.r0']]) {
    const { m, d, tc } = lay(sig, text);
    const js = buildJets(m, d);
    assert.ok(js && js.jets.length, `${sig} ${text}: jets`);
    for (const j of js.jets) assert.equal(j.tfwd, !tc.vals[j.tcv].r, `${sig} ${text}: a jet says whether its copy runs forwards`);
    for (const w of js.wells) {
      if (!(w.phases || w.phasesBack)) continue;
      const all = [...(w.phases || []), ...(w.phasesBack || [])], fwd = all.filter((p) => p.tfwd);
      assert.ok(w.fwdOnly !== undefined, `${sig} ${text}: a shared site knows its forward arrivals`);
      if (!fwd.length) { assert.equal(w.fwdOnly, null); sitesBackOnly++; continue; }
      const kept = [...(w.fwdOnly.phases || []), ...(w.fwdOnly.phasesBack || [])];
      assert.equal(kept.length, fwd.length, `${sig} ${text}: all of them and no other`);
      assert.ok(kept.every((p) => p.tfwd));
      if (fwd.length < all.length) sitesBoth++;
    }
    // what is laid: with no film every site as it was; under one, no site that only backward copies reach
    const count = (turned) => {
      const set = buildJets(m, d);
      let n = 0;
      for (let k = 0; k < 240; k++) n += jetPackets(set, k / 60, 1 / 60, undefined, turned).length - set.jets.length;
      return n;
    };
    const plain = count(false), under = count(true);
    assert.ok(under <= plain, `${sig} ${text}: a film takes sites away and adds none (${under} against ${plain})`);
    if (js.wells.some((w) => w.fwdOnly === null || (w.fwdOnly === undefined && w.tfwd === false))) {
      assert.ok(under < plain, `${sig} ${text}: a site of backward copies alone lays nothing under a film`);
      sitesBackOnly++;
    }
  }
  assert.ok(sitesBoth + sitesBackOnly > 0, 'some sites are reached from copies that run backwards');
});

/**
 * The film's engine on a card that draws nothing and writes down each pass: its program, the size of what it draws into,
 * and the uniforms, with the picture that stands behind each one that names a picture.
 */
function filmOnPaper(d, { sim = 128, dye = 512, dev = deviceView({}, 'desktop_high') } = {}) {
  const units = [], passes = [];
  let prog = '', set = {};
  const gl = new Proxy({}, {
    get(_, k) {
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
      if (k === 'useProgram') return (p) => { prog = p; set = {}; };
      if (k === 'checkFramebufferStatus') return () => 'FRAMEBUFFER_COMPLETE';
      if (/^uniform/.test(k)) return (at, ...v) => { set[at] = v.length === 1 ? v[0] : v; };
      if (k === 'deleteTexture') return (tex) => { for (const f of alive) if (f.tex === tex) alive.delete(f); };
      // (a picture that is made in two goes: the second is drawn over the first)
      if (k === 'drawArrays') return () => drawn(...into);
      return () => ({});
    },
  });
  let into = [];
  const names = new Proxy({}, { get: (_, k) => k }), alive = new Set();
  function drawn(target, w, h) {
    const pictures = Object.fromEntries(Object.entries(set).filter(([, v]) => Number.isInteger(v) && units[v]).map(([k, v]) => [k, units[v]]));
    passes.push({ prog, target, w, h, set: { ...set }, pictures });
  }
  const createFbo = (w, h, internal) => { const f = { w, h, internal, tex: {}, fbo: null, attach(unit) { units[unit] = f; return unit; } }; f.fbo = f; alive.add(f); return f; };
  const pair = (n) => { const f = { read: createFbo(n, n), write: createFbo(n, n), swap() { [f.read, f.write] = [f.write, f.read]; } }; return f; };
  const fmt = (internal, type) => ({ internal, format: 'RGBA', type });
  const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9];
  const ctx = {
    SIM_RES: sim, DYE_RES: dye, inradiusCosh: 1.2, dev,
    lutFmt: fmt('RGBA32F', 'FLOAT'), displayUvFmt: fmt('RGBA16F', 'HALF_FLOAT'), dyeFmt: fmt('RGBA16F', 'HALF_FLOAT'), velFmt: fmt('RGBA16F', 'HALF_FLOAT'),
    domainBox: () => ({ cx: c[0], cy: c[1], hx: h[0], hy: h[1] }),
    foldSimFbo: createFbo(sim, sim), velFbo: pair(sim), pressureFbo: pair(sim), dyeFbo: pair(dye), dyeTmpFbo: createFbo(dye, dye), scalarFmt: fmt('R16F', 'HALF_FLOAT'), dyeFade: 1,
    farRefused: () => false, farAwaited: () => false, carrier: () => ctx.velFbo.read, texSide: (res) => res, setPassState() {},
    blit(...to) { into = to; drawn(...to); },
  };
  const film = createTurnGL({ gl, program: (name) => ({ prog: plainName(name), u: names }), createFbo }), turn = turnFor(d);
  film.setNozzle(0.05); film.setGain(1);
  let clock = 0;
  return {
    film, ctx,
    /** A step of the fluid as the engine takes it (fluid-gl-step.js): the passes it took, and the wind that it gave. */
    step(dt = 1 / 60) {
      passes.length = 0; clock += dt; film.setClock(clock);
      const wind = film.wind(ctx, turn, d, true, true);
      film.ink(ctx, turn, d, true);
      return { wind, passes: passes.slice() };
    },
    /** A frame's picture, for which the screen wants `need` = [along, up] texels (null: as many as the ink has), `near` as a zoom is: what was shown, and the passes it took. */
    frame(need = null, near = false) { passes.length = 0; const shown = film.show(ctx, turn, d, { need, near, own: ctx.dyeFbo.read, stars: null, shine: 0 }); return { shown, passes: passes.slice() }; },
    /** How many pictures of the film's ink the card holds. */
    inks: () => [...alive].filter((f) => f.internal === 'RGBA8').length,
    /** The ink's grid is another, as a frame that zooms past 1.75, or back, has it (fluid-gl-frame.js, fitGrids). */
    dyeGrid(n) { ctx.DYE_RES = n; ctx.dyeFbo = pair(n); ctx.dyeTmpFbo = createFbo(n, n); },
  };
}

test('a step in two parts, and a step at a standing clock, take no picture off the film', () => {
  // (until Fri 25 Dec 2026 the newest picture, taken again at its own clock, no longer counted as one that stays, and the next step wrote over it: a gap
  //  of a third of a second in the film)
  const { d } = lay('*442', 't4.r1.0.r2'), T = turnFor(d).period, gaps = (again) => {
    const p = filmOnPaper(d);
    for (let k = 0; k < 60 * 1.5 * T; k++) { p.step(); for (let i = 0; i < again; i++) p.step(0); }
    const st = p.film.stats();
    assert.ok(st.ready && st.misses === 0, `${again} times more at each clock: the film is whole (${JSON.stringify(st)})`);
    return st.covered;
  };
  const once = gaps(0);
  assert.ok(once >= turnNeed(T));
  for (const again of [1, 2]) assert.ok(Math.abs(gaps(again) - once) < 1e-9, 'as much film as with one step at each clock');
});

test('the picture that is shown has a size of its own: as fine as the screen asks, made of both inks again from the film as soon as that changes, with no step between; and nothing of it is drawn into the fluid\'s ink', () => {
  for (const [sig, text] of [['*642', 'c2.0.0.1_t2.r0.0.1'], ['fff', 't2.r0'], ['*442', 't4.r1.0.r2'], ['*∞∞', 't2.r0.r0']]) {
    const { d } = lay(sig, text), p = filmOnPaper(d), H = d.kind === 'H', [along, up] = H ? [1, 1] : [Math.hypot(...d.e1), Math.hypot(...d.e2)];
    // (as many texels as a square of that side has, laid as the piece lies: the strip here is two by three. Until Thu 31 Dec 2026 it was that square, whatever the piece)
    const laid = (side) => [along, up].map((x) => 2 * Math.round((side * x) / Math.sqrt(along * up) / 2));
    for (let k = 0; k < 60 * (turnFor(d).period * 1.6 + 1) && !p.film.stats().ready; k++) p.step();
    assert.ok(p.film.stats().ready, `${sig}: a period of the film is kept`);
    const look = (what, need, near) => {
      const { shown, passes } = p.frame(need, near), layers = passes.filter((x) => x.prog === 'layer'), last = passes.at(-1), kept = p.film.layers();
      assert.ok(![p.ctx.dyeFbo.read, p.ctx.dyeFbo.write, p.ctx.dyeTmpFbo].includes(shown), `${sig}, ${what}: a picture of its own`);
      assert.deepEqual([last.prog, last.w, last.h, last.pictures.uBlown, last.pictures.uCaught, last.target], ['show', shown.w, shown.h, kept.blown, kept.caught, shown], `${sig}, ${what}: it is of the two layers`);
      assert.deepEqual([kept.sides, [kept.blown.w, kept.blown.h], [kept.caught.w, kept.caught.h]], Array(3).fill([shown.w, shown.h]), `${sig}, ${what}: and all three are of one size, which a zoom's window is told`);
      if (layers.length) assert.deepEqual(layers.map((x) => [x.set.uTurned, x.target, x.set.uSides]), [[0, kept.blown, kept.sides], [1, kept.caught, kept.sides]], `${sig}, ${what}: the ink that was blown, and the ink that is going to be caught`);
      // (the hyperbolic plane's table keeps the flow's own cells: a place is brought to its partner beside the middle of its cell)
      if (H && layers.length) assert.equal(layers[1].pictures.uLut.w, p.ctx.SIM_RES);
      return { size: [shown.w, shown.h], drawn: layers.length };
    };
    assert.deepEqual(look('as fine as the ink', null), { size: laid(512), drawn: 2 }, sig);
    assert.deepEqual(look('the same moment again', null), { size: laid(512), drawn: 0 }, `${sig}: a frame of a stopped print takes the same two`);
    p.dyeGrid(640);
    assert.deepEqual(look('the frame that gives the ink another grid', null), { size: laid(640), drawn: 2 }, sig);
    p.dyeGrid(1024);
    const fine = look('a screen that asks for more', [1120, 1680], true);
    assert.deepEqual(fine, { size: [1066, 1600], drawn: 2 }, `${sig}: as many texels as the film may have`);
    assert.deepEqual(look('a little less of it', [1060, 1590], true), { size: fine.size, drawn: 0 }, `${sig}: and that is no reason for another`);
    p.step();
    assert.deepEqual(look('the next step', [1060, 1590], true), { size: fine.size, drawn: 2 }, sig);
  }
  tcClear();
});

test('a view that is zoomed into has a finer film from the next picture on, and nothing of the film is lost by it; back again it keeps that for as long as a film is, so a zoom to and fro changes nothing', () => {
  for (const [sig, text, near] of [['*∞∞', 't2.r0.r0', [1124, 1686]], ['*642', 'c2.0.0.1_t2.r0.0.1', null]]) {
    const { d } = lay(sig, text), T = turnFor(d).period, p = filmOnPaper(d), far = near && near.map((x) => x / 3);
    // (how a hyperbolic piece is seen its ink's own grid says, which a zoom past 1.75 makes finer)
    const look = (isNear) => { if (near) return p.frame(isNear ? near : far, isNear); if (p.ctx.DYE_RES !== (isNear ? 1024 : 512)) p.dyeGrid(isNear ? 1024 : 512); return p.frame(null); };
    /** So many steps, each with a frame of that view: how large each picture of the film's ink is that is made, that of the one before, and those that the frames read; and that the film is whole all the while. */
    const run = (steps, isNear) => {
      const made = [], read = new Set(), { misses } = p.film.stats();
      for (let k = 0; k < steps; k++) {
        const { passes } = p.step(), { shown, passes: drawn } = look(typeof isNear === 'function' ? isNear(k) : isNear), st = p.film.stats();
        for (const x of passes.filter((x) => x.prog === 'grow')) { made.push([`${x.w} x ${x.h}`, `${x.pictures.uWas.w} x ${x.pictures.uWas.h}`]); assert.ok(x.set.uDt > 0, `${sig}: it is made of the one before`); }
        for (const x of drawn.filter((x) => x.prog === 'layer')) read.add(`${x.pictures.uIA.w} x ${x.pictures.uIA.h}`);
        assert.ok(shown && st.ready && st.misses === misses && st.kept === st.slots, `${sig}: ${JSON.stringify(st)}`);
        assert.equal(p.inks(), st.slots, `${sig}: a picture that gives way to another is given back`);
      }
      return { made, read: [...read] };
    };
    p.step(); for (let k = 0; k < 60 * 2.5 * T && p.inks() < p.film.stats().slots; k++) { p.step(); look(false); }
    const wide = run(30, false).made.at(-1)[0], first = run(40, true), close = first.made.at(-1)[0];
    assert.ok(parseInt(close) > 1.2 * parseInt(wide), `${sig}: ${wide}, and ${close} for a zoom`);
    assert.deepEqual(first.made, [[close, wide], ...first.made.slice(1).map(() => [close, close])], `${sig}: the first of them is of a picture as it was before, whatever its size`);
    assert.ok(first.read.includes(wide), `${sig}: those that are there stay as they are`);
    run(60 * (T + 1), true);
    assert.deepEqual(run(60 * T, true).read, [close], `${sig}: and go as their places come round`);
    // (a hand that zooms out and in again every two seconds)
    assert.deepEqual([...new Set(run(60 * 3 * T, (k) => k % 240 < 120).made.flat())], [close], `${sig}: to and fro`);
    // (and one that stays out: the picture that is shown may be a step finer than when it began, and the film with it)
    const out = run(60 * (2 * T + 2), false), small = out.made.at(-1)[0], at = out.made.findIndex(([x]) => x === small);
    assert.ok(parseInt(small) < 0.85 * parseInt(close), `${sig}: ${small} after ${close}`);
    assert.ok(at >= 24 && at <= 30 && out.made.slice(0, at).every(([x]) => x === close), `${sig}: from the ${at}th picture on`);
    assert.deepEqual(run(60 * T, false).read, [small], sig);
  }
  tcClear();
});
