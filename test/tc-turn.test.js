// The film run backwards ("Time + Color" with a time reversal): what the kernel gives the engine for it (tcTurnOf).
// One symmetry ρ that turns time round carries a copy that runs forwards onto each copy that runs backwards; the
// engine shows there, at the time s, what the place ρ⁻¹ y showed at the time τ(ρ) − s. Here: that ρ⁻¹ does take every
// backwards copy into a forwards one, that the jets' own clocks agree with that reading of the time, that on a flat
// surface ρ⁻¹ is a whole shuffle of the fluid's torus, and that the walk which says which way a copy runs (the
// shader's, said here in JS) agrees with tcLocate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcInfo, tcParse } from '../src/tc-store.js';
import { tcLocate, tcTurnSide } from '../src/tc-kernel.js';
import { TURN_MAX_WALLS, TURN_FADE, TURN_AHEAD, TURN_SHOTS, TURN_SOLVE, turnLag, turnTimes, turnBracket, turnHues, turnEvery, turnSlots, turnNeed, turnFor, turnSolveSteps, createTurnPace } from '../src/tc-turn.js';
import { turnInkRes } from '../src/fluid-turn-gl.js';
import { buildJets, tcClock, tcInk, tcRecolour } from '../src/jets.js';
import { apply3, valMul, valInv, valKey } from '../src/tc-group.js';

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
    } else {
      const u = 1.6 * rnd() - 0.3, v = 1.6 * rnd() - 0.3;
      out.push([u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1], 1]);
    }
  }
  return out;
}

// surface, assignment: flat tori, closed hyperbolic pieces, pieces with a cusp or a funnel (`fff` and `o∞` have a
// frame of their own), the sphere; one of each kind where the turn moves the colours too
const CASES = [
  ['*333', 't3.r1.r2.r0'], ['*333', 'c2.1.1.1_t2.r0.r0.r0'], ['*442', 't4.r1.0.r2'], ['*442', 'c2.1.0.1_t4.r1.0.r2'], ['*632', 't2.r0.r0.r0'],
  ['2222', 't2.r0.r1.0'], ['o', 't2.r0.r1'], ['**', 't2.r0.0.r1'], ['22*', 't2.r0.r1.0'], ['*x', 't2.r0.r1'], ['xx', 't2.r0.r1'], ['4*2', 't2.r0.r1'],
  ['632', 't2.r0'], ['442', 't2.r0'],
  ['*642', 't4.r1.0.r2'], ['*642', 'c2.1.1.1_t2.r0.r0.r0'], ['*3232', 't2.r0.r0.0.0'], ['o2', 't2.r0'], ['2223', 't2.0.0.r0'], ['22222', 't2.r0'],
  ['23∞', 't2.0.r0'], ['*∞∞∞', 't2.r0.r0.r0'], ['fff', 't2.r0'], ['o∞', 't2.r0'], ['of', 't2.r0'],
  ['*532', 't2.r0.r0.r0'], ['*532', 'c2.1.1.1_t2.r0.r0.r0'], ['*432', 't2.r0.r0.r0'], ['*', 't2.r0'],
];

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
      const F = turn.flat;
      assert.ok(F && F.M.every(Number.isInteger), 'on the torus the turn is a whole shuffle');
      const rnd = rng(11);
      for (let i = 0; i < 50; i++) {
        const uv = [rnd(), rnd()], y = [uv[0] * d.e1[0] + uv[1] * d.e2[0], uv[0] * d.e1[1] + uv[1] * d.e2[1], 1];
        const x = apply3(turn.G, y), want = [d.inv[0] * x[0] + d.inv[1] * x[1], d.inv[2] * x[0] + d.inv[3] * x[1]];
        const got = [F.M[0] * uv[0] + F.M[1] * uv[1] + F.t[0], F.M[2] * uv[0] + F.M[3] * uv[1] + F.t[1]];
        for (let k = 0; k < 2; k++) { const e = got[k] - want[k]; assert.ok(Math.abs(e - Math.round(e)) < 1e-7, 'the shuffle is ρ⁻¹ up to the torus\'s own slides'); }
      }
    }
  });
}

test('a frieze has no turn yet', () => {
  const { d, tc } = lay('*∞∞', 't2.r0');
  assert.ok(d.frieze && tc.turns);
  assert.equal(tc.turn || null, null);
});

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
    assert.equal(turnSolveSteps(T), Math.ceil((need + TURN_SOLVE.ramp + TURN_SOLVE.sweeps * T) * TURN_SOLVE.rate));
    assert.ok(turnSolveSteps(T, 0) < turnSolveSteps(T) && turnSolveSteps(T, 0) > T * TURN_SOLVE.rate);
  }
  // the ink's pictures stay within what they may take of the card's memory, and are never finer than the grid
  for (const dye of [256, 512, 768, 1024, 2048]) {
    for (const touch of [false, true]) {
      const res = turnInkRes(dye, turnSlots(6), touch);
      assert.ok(res <= dye && res >= Math.min(dye, 128), `${dye}${touch ? ', touch' : ''}: ${res}`);
      assert.ok(4 * res * res * turnSlots(6) <= (touch ? 48e6 : 120e6) || res === 128);
      if (res < dye) assert.equal(res % 64, 0);
    }
    assert.ok(turnInkRes(dye, turnSlots(6), true) <= turnInkRes(dye, turnSlots(6), false));
  }
});

test('the solve takes as many steps a frame as its frames bear', () => {
  const desk = createTurnPace(false), phone = createTurnPace(true);
  assert.equal(desk.n, 3); assert.equal(phone.n, 2);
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

test('which pieces the engine runs backwards: a flat torus whose turn is a shuffle of it, a piece of the hyperbolic plane', () => {
  for (const [sig, text, can] of [['*442', 't4.r1.0.r2', true], ['o', 't2.r0.r1', true], ['*642', 't4.r1.0.r2', true], ['fff', 't2.r0', true],
    ['*532', 't2.r0.r0.r0', false], ['*', 't2.r0', false], ['*∞∞', 't2.r0', false], ['*442', 't2.1.0.0', false]]) {
    const { d } = lay(sig, text);
    assert.equal(!!turnFor(d), can, `${sig} ${text}`);
    if (can) assert.equal(turnFor(d), d.tc.turn);
  }
  assert.equal(turnFor(null), null);
  assert.equal(turnFor({ kind: 'E' }), null);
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
