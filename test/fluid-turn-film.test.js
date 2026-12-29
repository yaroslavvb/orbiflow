// The flow of one period where time runs backwards, kept as numbers and given to the next solve of the same piece (src/fluid-turn-film.js), and the short end of a solve: the film's ink walked round and round over the winds of a period, with no step of the fluid
// (src/fluid-turn-gl.js, walk; src/fluid-turn-solve.js). His ask of Mon 28 Dec 2026: "is it possible to add some caching so that commonly opened examples take less time?"
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { buildJets } from '../src/jets.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { deviceView } from '../src/device-profile.js';
import { TURN_SHOTS, TURN_FLOWS, TURN_SOLVE, TURN_WALKS, TURN_WARM, turnFor, turnEvery, turnSlots, turnSolveSteps, turnInkSteps, turnFirstSteps } from '../src/tc-turn.js';
import { filmAt, filmOf, filmSoon, isFilm } from '../src/fluid-turn-film.js';
import { createTurnGL, inkBack } from '../src/fluid-turn-gl.js';
import { createTurnSolve } from '../src/fluid-turn-solve.js';

function lay(sig, text) { const m = makeModel(sig); tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) }); const d = buildFluidDomain(m); return { d, set: buildJets(m, d) }; }
const mod = (x, n) => ((x % n) + n) % n;
/** A film whose number at a place says which picture it is of. */
const numbered = (period, shots, start = 0, side = [2, 2]) => ({ period, side, shots, start, data: Float32Array.from({ length: 2 * side[0] * side[1] * shots }, (_, k) => Math.floor(k / (2 * side[0] * side[1])) + (k % 2 ? 0.5 : 0)) });

test('a film is asked at any time: at its own pictures, between two of them, and round its end', () => {
  const film = numbered(6, 12, 1.25), at = (t, wide) => Array.from(filmAt(film, t, new Float32Array(4 * (wide || 2)), wide));
  assert.deepEqual(at(1.25).slice(0, 2), [0, 0.5]);
  assert.deepEqual(at(1.25 + 0.5 * 7 - 18).slice(0, 2), [7, 7.5], 'some periods before');
  assert.ok(Math.abs(at(1.25 + 0.5 * 3.25)[0] - 3.25) < 1e-5);
  assert.ok(Math.abs(at(1.25 - 0.125)[0] - 11 * 0.25) < 1e-5, 'from the last picture to the first');
  assert.deepEqual(at(2.25, 4).slice(0, 8), [2, 2.5, 0, 0, 2, 2.5, 0, 0], 'a card that has four numbers to a place');
  assert.ok(isFilm(film, 6));
  for (const no of [null, { ...film, shots: 11 }, { ...film, start: NaN }, { ...film, data: null }]) assert.equal(isFilm(no, 6), false);
  assert.equal(isFilm(film, 5), false, 'another period');
});

test('the film that is read off the card has its pictures at even times, though the steps fall beside them, and each picture lies as it lay', () => {
  // (a card that keeps numbers: a picture is brought to its place on the sheet by its left lower corner, and one texel is one place)
  const T = 3, side = 4, list = Array.from({ length: 25 }, (_, i) => { const t = 10 + 0.13 * i; return { t, target: { fbo: { t }, w: side, h: side } }; }), fbos = {}, sheets = [];
  const gl = { READ_FRAMEBUFFER: 'r', DRAW_FRAMEBUFFER: 'd', FRAMEBUFFER: 'f', bindFramebuffer(k, f) { if (k === 'f') fbos.r = fbos.d = f; else fbos[k] = f; }, deleteTexture() {}, deleteFramebuffer() {},
    blitFramebuffer(x0, y0, x1, y1, X0, Y0, X1, Y1) { assert.deepEqual([x1, y1, X1 - X0, Y1 - Y0], [side, side, side, side]); const s = fbos.d; for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) s.at.set([fbos.r.t, 10 * y + x], 4 * ((Y0 + y) * s.w + X0 + x)); },
    readPixels(x, y, w, h, f, t, out) { out.set(fbos.r.at); } };
  const make = (w, h) => { const s = { w, h, at: new Float32Array(4 * w * h) }; sheets.push(s); return { fbo: s, tex: {}, w, h }; };
  const film = filmOf(gl, make, {}, list, T, { side: 128, shots: 12 }), last = 10 + 0.13 * 24;
  assert.deepEqual([film.side, film.shots, film.period, sheets.length], [[side, side], 12, T, 1]);
  assert.ok(isFilm(film, T) && Math.abs(film.start - mod(last - T, T)) < 1e-9);
  for (let s = 0; s < 12; s++) for (let k = 0; k < side * side; k++) {
    const [t, place] = film.data.subarray(2 * (s * side * side + k));
    assert.ok(Math.abs(t - (last - T + (s * T) / 12)) < 1e-5, `the picture ${s} is of its time`); assert.ok(Math.abs(place - (10 * Math.floor(k / side) + (k % side))) < 1e-4);
  }

  // for a print that runs: the same numbers, a row of pictures at a time once the card is through, and none are asked for before
  let put = null, asks = 0, bound = 'theirs', got, gone = false; const turns = [];
  Object.assign(gl, { PIXEL_PACK_BUFFER: 'p', ALREADY_SIGNALED: 1, CONDITION_SATISFIED: 2, WAIT_FAILED: 3, createBuffer: () => 'ours', bindBuffer(_, b) { bound = b; }, getParameter: () => bound, bufferData() {}, fenceSync: () => ({}), flush() {}, deleteSync() {}, deleteBuffer() {}, isContextLost: () => gone,
    readPixels(x, y, w, h, f, t, at) { assert.deepEqual([bound, at], ['ours', 0]); put = fbos.r.at.slice(); }, clientWaitSync: () => (++asks > 3 ? 2 : 0), getBufferSubData(_, from, out, at, n) { assert.ok(asks > 3 && bound === 'ours'); out.set(put.subarray(from / 4, from / 4 + n), at); } });
  const soon = () => { got = undefined; asks = 0; filmSoon(gl, make, {}, list, T, { shots: 12, soon: (x) => { got = x; }, later: (go) => turns.push(go) }); };
  soon(); assert.equal(bound, 'theirs');
  let took = 0; while (turns.length) { turns.shift()(); took++; assert.equal(bound, 'theirs'); }
  assert.deepEqual(got, film); assert.equal(took, 3 + 5 + 1, 'three times too soon, five rows, and the film');
  soon(); gone = true; turns.shift()();
  assert.deepEqual([got, turns.length], [null, 0], 'a card that went away');
});

test('the ink is walked round and round the ring: each walk is of the moment after the last one, and at the end every picture there is has its ink', () => {
  for (const T of [6, 4, 3.2]) for (const first of [0, 1, 2, 3, 4, 5]) for (const all of [TURN_WALKS, 3 * TURN_SHOTS]) {
    const count = TURN_FLOWS * turnSlots(T), last = new Map(); let was = null;
    for (let d = all - 1; d >= 0; d--) {
      const { back, as, backBy, asBy } = inkBack(d, first, count), whole = TURN_FLOWS * TURN_SHOTS;
      assert.ok(as + TURN_FLOWS < count && back < count && as >= 0, 'the picture and the winds before it are in the ring');
      assert.equal(mod(as - back, TURN_FLOWS * TURN_SHOTS), 0, 'both are the same moment of a period');
      assert.deepEqual([back + whole * backBy, as + whole * asBy], [first + TURN_FLOWS * d, first + TURN_FLOWS * d], 'and so many periods later than the picture itself: the mouths are asked for its own moment');
      if (was !== null) assert.equal(mod(was - as - TURN_FLOWS, TURN_FLOWS * TURN_SHOTS), 0, 'which is the one after the last');
      was = as; last.set(back, d);
    }
    for (let back = first, d = 0; back < count; back += TURN_FLOWS, d++) assert.equal(last.get(back), d, `T ${T}, the newest ${first} back: what stays at ${back} is of its own walk`);
  }
});

/** The film's engine on a card that writes down each pass, with the numbers that are put on it. */
function onPaper(d, set) {
  const units = [], passes = [], sent = []; let prog = '', told = {};
  const gl = new Proxy({}, { get(_, k) {
    if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
    if (k === 'useProgram') return (p) => { prog = p; told = {}; };
    if (k === 'checkFramebufferStatus') return () => 'FRAMEBUFFER_COMPLETE';
    if (k === 'texSubImage2D') return (...a) => { sent.push(a.at(-1)[0]); };
    if (/^uniform/.test(k)) return (at, ...v) => { told[at] = v.length === 1 ? v[0] : v; };
    return () => ({});
  } });
  const u = new Proxy({}, { get: (_, k) => k }), createFbo = (w, h, internal) => { const f = { w, h, internal, attach(unit) { units[unit] = f; return unit; } }; f.fbo = f; return f; };
  const pair = (n) => ({ read: createFbo(n, n), write: createFbo(n, n), swap() { [this.read, this.write] = [this.write, this.read]; } }), fmt = (internal, type) => ({ internal, format: 'RGBA', type }), c = d.domCenter || [0, 0], h = d.domHalf || [0.9, 0.9];
  const ctx = {
    SIM_RES: 128, DYE_RES: 512, inradiusCosh: 1.2, dev: deviceView({}, 'desktop_high'), lutFmt: fmt('RGBA32F', 'FLOAT'), dyeFmt: fmt('RGBA16F', 'HALF_FLOAT'), velFmt: fmt('RGBA16F', 'HALF_FLOAT'), domainBox: () => ({ cx: c[0], cy: c[1], hx: h[0], hy: h[1] }),
    foldSimFbo: createFbo(128, 128), velFbo: pair(128), dyeFbo: pair(512), dyeFade: 1, farRefused: () => false, texSide: (res) => res, setPassState() {},
    blit(target, w) { passes.push({ prog, target, w, told: { ...told }, pictures: Object.fromEntries(Object.entries(told).filter(([, v]) => Number.isInteger(v) && units[v]).map(([k, v]) => [k, units[v]])) }); },
  };
  const film = createTurnGL({ gl, createFbo, program: (name) => ({ prog: name, u }) });
  film.setNozzle(0.05); film.setGain(1); film.setJets(set);
  return { film, ctx, passes, sent, turn: turnFor(d) };
}

test('a film that is given has the flow and the wind of every moment, the fluid has the flow of now, and the walks give the film its ink and the fluid the ink that was blown', () => {
  for (const [sig, text] of [['*442', 'c2.1.0.0_t2.r0.0.0'], ['2222', 't2.r0.r0.r0'], ['*642', 't4.r1.0.r2'], ['*∞∞', 't2.r0.r0']]) {
    const { d, set } = lay(sig, text), p = onPaper(d, set), { film, ctx, passes, sent, turn } = p, T = turn.period, slots = turnSlots(T), clock = 17.3;
    film.setClock(clock);
    assert.equal(film.give(ctx, turn, d, numbered(T + 1, 36)), false, 'a film of another period is none');
    const flowWas = ctx.velFbo.read;
    assert.equal(film.give(ctx, turn, d, numbered(T, 72, 0.4)), true, sig);
    assert.ok(ctx.velFbo.read !== flowWas, 'the fluid has another flow');
    const now = mod(clock - 0.4, T) / T * 72;
    // (between the last picture of the film and the first the numbers go down)
    assert.ok(now > 71 || Math.abs(sent.at(-1) - now) < 1e-3, `${sig}: that of now, ${sent.at(-1)} for ${now}`);
    // (the pictures of the ring stand at the film's own times)
    assert.ok(sent.slice(0, -2).every((x, i) => Math.abs(x - Math.round(x)) < 1e-6 && (!i || mod(x - sent[i - 1], 72) === 1)), `${sig}: ${sent.slice(0, 6)}`);
    const winds = passes.filter((x) => x.prog === 'wind');
    assert.equal(winds.length, TURN_FLOWS * slots, 'a wind for each');
    // (the film's flow in the wind of the time s is that of the time τ − s: by the numbers of the film's pictures, the places of the ring being the flows' own order)
    const timeOf = (i) => (i < TURN_FLOWS * slots - 1 ? clock - mod(clock - 0.4, T / 72) - (TURN_FLOWS * slots - 2 - i) * (T / 72) : clock);
    winds.forEach(({ told: { uAt: [a, b, mix], uW2, uGain } }, i) => {
      assert.deepEqual([uW2, uGain], [0, 1]);
      const t = timeOf(a) + mix * (timeOf(b) - timeOf(a)), off = mod(t + timeOf(i) - turn.at * turn.part + T / 2, T) - T / 2;
      assert.ok(Math.abs(off) < 1e-6, `${sig}: the wind ${i} is ${off} s off its mirrored moment`);
    });
    passes.length = 0;
    const inkWas = ctx.dyeFbo.read;
    for (let k = 0; k < TURN_WALKS; k++) { assert.equal(film.walk(ctx, turn, d, k, TURN_WALKS), true); assert.equal(ctx.dyeFbo.read !== inkWas, k === TURN_WALKS - 1, 'the fluid\'s ink stands until the last'); }
    const grown = passes.filter((x) => x.prog === 'grow');
    assert.deepEqual(grown.map((x) => x.told.uDt > 0), Array.from({ length: TURN_WALKS }, (_, k) => k > 0), 'the first begins with the fluid\'s ink, and every other is of the one before');
    assert.ok(grown.every((x, k) => !k || (Math.abs(x.told.uDt - turnEvery(T)) < 1e-6 && x.pictures.uWas === grown[k - 1].target)), sig);
    assert.equal(new Set(passes.filter((x) => x.prog === 'keep').map((x) => x.target)).size >= slots - 1, true, 'every picture of the film has been made');
    const st = film.stats();
    assert.ok(st.ready && st.misses === 0 && !st.stuck, `${sig}: ${JSON.stringify(st)}`);
    const shown = film.layers() || (film.show(ctx, turn, d, { need: null, near: false, own: ctx.dyeFbo.read, stars: null, shine: 0 }), film.layers()), last = passes.filter((x) => x.prog === 'shot').at(-1);
    assert.deepEqual([last.target, last.pictures.uSrc], [ctx.dyeFbo.read, shown.blown], 'the fluid\'s ink is the film\'s that was blown, and nothing of the other');
    // (and the film goes on from there)
    const before = passes.length; let s = clock;
    for (let k = 0; k < 60; k++) { s += 1 / 60; film.setClock(s); film.wind(ctx, turn, d, true, true); film.ink(ctx, turn, d, true); assert.ok(film.stats().ready, `${sig}: ${k} steps on it is whole`); }
    assert.ok(passes.slice(before).filter((x) => x.prog === 'grow').every((x) => x.told.uDt > 0), 'by walks from what there is');
  }
  tcClear();
});

test('a solve ends with walks and no steps, but on a piece with a cusp; a film that is given leaves out the search for the flow, and the clock is where it would have been', () => {
  const { d } = lay('*442', 't4.r1.0.r2'), T = turnFor(d).period, period = numbered(T, 12);
  const open = (walks, takes = true) => {
    const loop = { fluidDomain: d, jetClock: 0, jetSet: null, turnGain: 0, turnCatches: false }, did = { walks: [], given: [] }, heard = [];
    const solve = createTurnSolve({ deps: {}, loop, turnWanted: () => true, fluidGL: { turnStats: () => ({ touch: false, ready: false }), turnAwaited: () => false, setTurn(o) { Object.assign(did, o); }, canWalkTurn: () => walks, walkTurn(k, all) { did.walks.push([k, all, loop.jetClock]); return true; }, giveTurnFilm(f) { did.given.push([f, did.clock]); return takes; }, readTurnFilm: () => period } });
    solve.onFilm((w) => heard.push(w));
    solve.arm(true);
    return { solve, loop, did, heard, run() { let steps = 0, sixtieths = 0; solve.takeFilm(); while (solve.left() > 0) { if (solve.isWalking()) solve.walk(); else { const n = solve.stepOf(); steps++; sixtieths += n; loop.jetClock += n / 60; solve.drive(); solve.took(n); } } solve.told(); return { steps, sixtieths }; } };
  };
  const flow = turnFirstSteps(T) + turnSolveSteps(T) - turnInkSteps(T), a = open(true), back = a.solve.begin();
  assert.equal(a.solve.readFilm(), null, 'nothing to read while it runs');
  const ran = a.run();
  assert.equal(back, flow, 'the clock of a stopped print goes back by the steps alone');
  assert.ok(ran.sixtieths === flow && ran.steps < 0.8 * flow, `${ran.steps} steps for ${flow} sixtieths`);
  assert.deepEqual(a.did.walks.map(([k, all]) => [k, all]), Array.from({ length: TURN_WALKS }, (_, k) => [k, TURN_WALKS]));
  assert.ok(a.did.walks.every(([, , t]) => Math.abs(t - flow / 60) < 1e-9), 'while the clock stands');
  assert.deepEqual([a.loop.turnGain, a.did.gain, a.heard, a.solve.readFilm() === period], [1, 1, ['comes', 'begins', 'ends'], true], 'and all of the film is on show at once');
  const cusp = open(false); assert.equal(cusp.solve.begin(), turnFirstSteps(T) + turnSolveSteps(T)); assert.equal(cusp.run().sixtieths, turnFirstSteps(T) + turnSolveSteps(T)); assert.equal(cusp.did.walks.length, 0);
  // ---- one that is given, before the solve begins or while it looks for the flow
  for (const late of [0, 40, turnFirstSteps(T) + 100]) {
    const b = open(true);
    if (!late) { assert.equal(b.solve.ripe(true), false, 'a piece without one has to stand a while'); assert.equal(b.solve.giveFilm(period), true); assert.equal(b.solve.ripe(true), true, 'and with one it need not'); }
    b.solve.begin();
    for (let k = 0; k < late; k++) { b.loop.jetClock += 1 / 60; b.solve.drive(); b.solve.took(); }
    if (late) assert.equal(b.solve.giveFilm(period), true);
    const { sixtieths } = b.run();
    assert.equal(sixtieths, TURN_WARM);
    assert.ok(Math.abs(b.loop.jetClock - flow / 60) < 1e-9, 'the picture is of the same moment');
    assert.deepEqual([b.did.walks.length, ...b.did.given.map(([f, t]) => [f === period, +t.toFixed(9)])], [TURN_WALKS, [true, +((flow - TURN_WARM) / 60).toFixed(9)], [true, +(flow / 60).toFixed(9)]], 'the engine has it at the clock that it is told of, and once more when the pressure has come');
    assert.equal(b.solve.giveFilm(period), false, 'a solve that has ended takes none');
  }
  // ---- what is none, and one that the card would not take
  const c = open(true); assert.equal(c.solve.giveFilm({ ...period, period: T + 1 }), false); assert.equal(c.solve.giveFilm(null), false);
  const no = open(true, false); no.solve.giveFilm(period); no.solve.begin(); assert.equal(no.run().sixtieths, flow, 'the flow is found as ever'); assert.ok(Math.abs(no.loop.jetClock - flow / 60) < 1e-9);
  // (a stopped print whose piece goes in the middle: the clock is set back by the steps it did not take, and the walks are none)
  const g = open(true); g.solve.arm(true, true); g.solve.follow(); let clock = -g.solve.begin(); for (let k = 0; k < 100; k++) { g.solve.took(); clock++; }
  g.solve.arm(false, true); clock -= g.solve.begin(); clock += g.run().sixtieths; assert.equal(clock, 0);
  // (another piece: a film of the last one is not for it)
  const e = open(true); e.solve.giveFilm(period); e.solve.arm(true); e.solve.begin(); e.run(); assert.equal(e.did.given.length, 0);
  tcClear();
});
