// fields-gl.test.js — the Waves' fields on a drawing context (src/field-gl.js): how many steps go into a picture while they form, what stands still from then on, and what a slider makes anew. On a card that draws nothing (_gl-mock.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { createField } from '../src/field-gl.js';
import { wavesSteps } from '../src/plan-waves.js';
import { EQUATIONS, EQUATION_IDS, buildFields, carryFields, needsOf } from '../src/fields.js';
import { createProxyMockGl } from './_gl-mock.js';

const model = makeModel(parseSignature('632')), base = baseFluidDomain(model), setOf = (equation, more = {}, prev = null) => carryFields(prev, buildFields(model, base, null, { equation, size: 1, shape: null, ...more }));

/** A field on a card that only counts: `did`, the names of the programs that have drawn since it was asked last; `made`, how many pictures there are. */
function card() {
  const gl = createProxyMockGl(), draws = [], log = { made: 0 };
  let name = '';
  gl.useProgram = (p) => { name = p.name; };
  gl.drawArrays = () => { draws.push(name); };
  gl.createTexture = () => { log.made++; return {}; };
  gl.deleteTexture = () => { log.made--; };
  gl.getExtension = (n) => (n === 'EXT_color_buffer_float' ? {} : null);
  gl.uniform4fv = (_, list) => assert.equal(list.length, 16);
  gl.texSubImage2D = (...a) => { log.put = a.at(-1); assert.ok(log.put?.length > 0, 'a picture is given numbers, and not nothing'); };
  const field = createField(gl), give = (set) => { const list = field.wants(set).map((it) => it.name); field.have(list, list.map((n) => ({ prog: { name: n }, u: {} }))); return list; };
  return { gl, field, log, give, did: () => draws.splice(0) };
}
/** So many steps a card that has nothing yet has before it with this set. */
const stepsOf = (set) => { const { field, give } = card(); give(set); field.take(set); return field.told().left; };
const count = (list, name) => list.filter((n) => n === name).length;
/** The passes that only read the state for the picture. */
const READS = ['soft', 'power', 'crest', 'bend', 'spread'];

test('the programs of an equation can be asked for before anybody has pressed the print, and are asked for once', () => {
  for (const id of EQUATION_IDS) {
    const { field, give } = card(), first = give(needsOf(id));
    assert.deepEqual(field.wants(setOf(id)), [], `${id}: with those of needsOf it has all`);
    assert.equal(new Set(first).size, first.length);
    for (const other of EQUATION_IDS) assert.ok(give(setOf(other)).every((n) => !first.includes(n)), `${other} asks for none that ${id} has brought`);
  }
});

test('a field forms in pictures of so many passes and no more, and then stands still at no cost: but for a storm, which goes on by its own clock', () => {
  for (const { id } of EQUATIONS) {
    const { field, give, did } = card(), set = setOf(id);
    give(set); field.take(set); did();
    assert.ok(field.isForming(), `${id} forms`);
    let pictures = 0, most = 0;
    while (field.isForming() && pictures < 2000) { field.step({ goesOn: true }); most = Math.max(most, did().length); pictures++; }
    assert.ok(pictures < 400 && most <= 150, `${id}: ${pictures} pictures of ${most} passes at the most`);
    for (let i = 0; i < 3; i++) field.step({ goesOn: true, sec: 1 / 60 });
    const after = did();
    if (!set.lives) assert.deepEqual(after, [], `${id} stands: its film costs no pass`);
    else assert.ok(count(after, 'plain') >= 3 && count(after, 'plain') < 12, `${id} lives on, by ${count(after, 'plain')} steps in three pictures`);
    field.step({ goesOn: true, runs: false }); field.step({});
    assert.deepEqual(did(), [], `${id}: a stopped print, or a picture drawn once more, takes no step`);
  }
});

test('on a card that the steps keep busy a picture takes fewer, and more again once they come in time; and on a machine that is late whatever they are the field forms with all of them', () => {
  const run = (secOf, pictures) => {
    const { field, give, did } = card(), set = setOf('crystal'), out = [];
    give(set); field.take(set); did();
    for (let i = 0, sec = 1 / 60; i < pictures && field.isForming(); i++) { field.step({ goesOn: true, sec }); const n = count(did(), 'grow'); sec = secOf(n, i); out.push({ n, sec }); }
    return out;
  };
  const full = run(() => 1 / 60, 4).at(-1).n, slow = run((n) => 0.01 + 0.002 * n, 60).slice(20), busy = run(() => 0.04, 40), once = run((n, i) => (i > 4 && i < 9 ? 0.05 : 1 / 60), 60);
  assert.ok(full > 20);
  const mean = (list, of) => list.reduce((s, x) => s + of(x), 0) / list.length;
  assert.ok(mean(slow, (x) => x.sec) < 0.03, `pictures of ${(1000 * mean(slow, (x) => x.sec)).toFixed(0)} ms, where all of the steps took ${(1000 * (0.01 + 0.002 * full)).toFixed(0)}`);
  assert.equal(busy.at(-1).n, full, 'fewer did not help, so all of them again');
  assert.ok(Math.min(...once.map((x) => x.n)) < full && once.at(-1).n >= full - 1, 'a few late ones, and it is as before');
});

// (Found by two readers on Thu 31 Dec 2026: a second slider moved before the equation pressed first had its programs. The card had never seen the set that the next one went on from)
test('a slider that is moved before an equation has its programs has the field that its address opens, whichever stood before, and nothing is read that the card has not got', () => {
  const at442 = makeModel(parseSignature('442')), own = baseFluidDomain(at442), on = (equation, more = {}, prev = null) => carryFields(prev, buildFields(at442, own, null, { equation, size: 1, shape: null, ...more }));
  for (const first of EQUATION_IDS) for (const then of EQUATION_IDS) {
    if (first === then) continue;
    const { field, give, did } = card(), stands = on(first);
    give(stands); field.take(stands); field.step({ goesOn: true });
    const pressed = on(then, {}, stands), slid = on(then, { size: 1.25 }, pressed);      // (of the first of these the card hears nothing)
    assert.ok(slid.goesOn, 'the loop has it go on from the one that was pressed');
    assert.equal(field.told().of, first, 'and says so as long as it has the old one');
    give(slid); did(); field.take(slid); assert.equal(field.told().of, then);
    assert.equal(field.told().left, stepsOf(on(then, { size: 1.25 })), `${first}, ${then}, and a slider: all of its steps`);
    assert.ok(!did().includes('move'), `${first}, ${then}, and a slider: nothing of the ${first} is in it`);
    // … and a slider that goes on from what the card has does so
    const more = on(then, { size: 1.3 }, slid); give(more); field.take(more);
    assert.equal(did().includes('move'), then !== 'quantum', `${then}, slid again`);
  }
});

test('back at the equation that the card still has, before another one had its programs, a slider goes on from it', () => {
  const { field, give, did } = card(), stands = setOf('pool'); give(stands); field.take(stands); field.step({ goesOn: true });
  const back = setOf('pool', {}, setOf('crystal', {}, stands)); field.take(back); did();
  assert.deepEqual([did(), field.told().left > 0], [[], true], 'it is the field that is there');
  field.take(setOf('pool', { size: 1.1 }, back)); assert.ok(did().includes('move'), 'and the slider goes on from it');
});

test('on a drawing context that comes back a field begins from itself, whatever a slider has made of it before', () => {
  for (const id of EQUATION_IDS) for (const [sig, law] of [['632', null], ['442', 't4.1.1']]) {
    const m = makeModel(parseSignature(sig)), own = baseFluidDomain(m);
    if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) }); else tcClear();
    const tc = law ? tcPlanOn(m, own)?.tc : null, on = (size, prev) => carryFields(prev, buildFields(m, own, tc, { equation: id, size, shape: null }));
    const slid = on(1.25, on(1, null)), { field, give, log } = card(); log.put = null;
    give(slid); field.take(slid);
    assert.equal(field.told().left, stepsOf(on(1.25, null)), id);
    if (slid.by === 'plain') assert.ok(log.put.some((x) => x !== 0), `${id} on ${sig}, ${law}: it has something to grow from`);
  }
  tcClear();
});

test('on a desk\'s own card a field forms in fewer pictures, each of up to twice as many passes', () => {
  const pictures = (equation, gpuClass) => { const { field, give, did } = card(), set = setOf(equation), room = wavesSteps({ gpuClass }); give(set); field.take(set); did(); let n = 0, most = 0; while (field.isForming() && n < 2000) { field.step({ goesOn: true, room }); most = Math.max(most, did().length); n++; } return [n, most]; };
  for (const id of ['pool', 'crystal', 'spirals', 'storm']) {
    const [slow, few] = pictures(id, 'tablet_high'), [fast, many] = pictures(id, 'desktop_high');
    assert.ok(fast < 0.75 * slow && few <= 150 && many <= 280, `${id}: ${fast} pictures of ${many} passes at the most, for ${slow} of ${few}`);
  }
});

test('a still has all of its steps at once', () => {
  const { field, give, did } = card(), set = setOf('pool');
  give(set); field.take(set); did();
  field.step({ whole: true });
  assert.equal(field.isForming(), false);
  assert.equal(count(did(), 'swell'), set.forms);
});

test('a slider goes on from what is there: another size lays the state over, a number of the equation takes it as it is, and one of the picture alone touches nothing', () => {
  const { field, give, did, log } = card(), one = setOf('spirals');
  give(one); field.take(one); field.step({ whole: true }); did();
  const made = log.made, wider = setOf('spirals', { size: 1.5 }, one);
  field.take(wider);
  assert.equal(count(did(), 'move'), 1, 'the state is laid over at the same places');
  assert.equal(field.told().left, wider.heals, 'and it heals in fewer steps than it formed in');
  assert.equal(log.made, made, 'what stood before is let go of');
  field.step({ whole: true }); did();
  const tighter = setOf('spirals', { size: 1.5, shape: 1.6 }, wider);
  field.take(tighter);
  assert.deepEqual(did(), [], 'the grid is the same');
  assert.equal(field.told().left, tighter.heals);
  const pool = setOf('pool');
  give(pool); field.take(pool); field.step({ whole: true }); did();
  // (how deep the pool is, is the picture's to say; but how far its light is spread at that Depth is asked anew, once, and the water is as it was)
  field.take(setOf('pool', { shape: 0.7 }, pool)); field.step({ goesOn: true });
  assert.deepEqual(did(), ['spread']);
  field.step({ goesOn: true }); field.step({});
  assert.deepEqual(did(), []);
  assert.equal(field.isForming(), false);
});

test('what is read off the state is read once for each state', () => {
  const { field, give, did } = card(), set = setOf('pool');
  give(set); field.take(set); did();
  field.step({ goesOn: true });
  const first = did();
  for (const name of ['power', 'crest', 'bend', 'spread']) assert.equal(count(first, name), 1);
  field.step({}); field.step({});
  assert.deepEqual(did().filter((n) => READS.includes(n)), []);
});

test('the mean that the card has of the water is that of the whole grid, whatever its sides are', () => {
  // (a card makes each smaller copy of a picture of two texels by two of the one before, and leaves out the last of an odd row. So on an M4 the last copy of 122 by 122 was the middle's alone: where a law leaves the water low there, all of it was taken
  // for low, and on ∗442 with three colors and mirrors that cost half a beat it was lit as if it stood four times as high. Seen Sat 2 Jan 2027, as the Pool was made calm)
  const last = (of, w, h) => { let a = Array.from({ length: w * h }, (_, n) => of(n % w, Math.floor(n / w))); while (w > 1 || h > 1) { const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), was = a, at = (i, j) => was[Math.min(h - 1, j) * w + Math.min(w - 1, i)]; a = Array.from({ length: W * H }, (_, n) => { const i = 2 * (n % W), j = 2 * Math.floor(n / W); return (at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1)) / 4; }); w = W; h = H; } return a[0]; };
  for (const sig of ['632', '*442', '23i', '*532', '222f']) {
    const { gl, field, give } = card(), m = makeModel(parseSignature(sig)), set = carryFields(null, buildFields(m, baseFluidDomain(m), null, { equation: 'pool', size: 1, shape: null })), { w, h, map } = set.grid, drew = {}, draw = gl.drawArrays;
    let name = '', view = null; const use = gl.useProgram;
    gl.useProgram = (p) => { name = p.name; use(p); }; gl.viewport = (x, y, ...size) => { view = size; }; gl.drawArrays = () => { drew[name] = view; draw(); };
    give(set); field.take(set); field.step({ whole: true });
    const own = (i, j) => (i < w && j < h && map[4 * (j * w + i) + 3] > 0.5 ? 1 : 0), high = (i, j) => own(i, j) * ((i / w - 0.5) ** 2 + (j / h - 0.5) ** 2), [W, H] = drew.power;
    let all = 0, n = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { all += high(i, j); n += own(i, j); }
    const is = last(high, W, H) / last(own, W, H); assert.ok(Math.abs(is / (all / n) - 1) < 1e-6, `${sig}, ${w} by ${h}: ${(is / (all / n)).toFixed(2)} of it, from a picture of ${W} by ${H}`);
  }
});

test('the picture reads how far the Pool\'s waves are let out from where the last pass wrote it, after every slider', () => {
  // (the pass has two pictures, of one grid: the means of the light, and that. With the first in the place of the second a cusp is as dark as the light there happens to be)
  const { gl, field, give } = card(), drew = {}, held = new Map(), at = {}, draw = gl.drawArrays, use = gl.useProgram; let name = '', fbo = null, unit = 0;
  gl.useProgram = (p) => { name = p.name; use(p); }; gl.bindFramebuffer = (_, f) => { fbo = f; }; gl.createFramebuffer = () => ({}); gl.framebufferTexture2D = (_, to, __, tex) => { if (!held.has(fbo)) held.set(fbo, []); held.get(fbo)[to - gl.COLOR_ATTACHMENT0] = tex; }; gl.drawArrays = () => { drew[name] = held.get(fbo); draw(); };
  gl.activeTexture = (u) => { unit = u - gl.TEXTURE0; }; gl.bindTexture = (_, tex) => { at[unit] = tex; };
  const told = {}; gl.uniform1i = (where, v) => { if (typeof where === 'string') told[where] = v; };
  let set = null; for (const shape of [0.45, 0.3, 0.7]) { set = setOf('pool', { shape }, set); give(set); field.take(set); field.step({ whole: true }); field.bind({ uSpread: 'uSpread', uRest: 'uRest' }, 1); assert.ok(drew.spread.length === 2 && drew.spread[0] !== drew.spread[1]); assert.equal(at[told.uSpread], drew.spread[0]); assert.equal(at[told.uRest], drew.spread[1]); }
});

test('under a slider the Quantum goes on from the states that are there: its picture is never the spots that it began from', () => {
  // (a hand on the size of the waves, a step after another before any of them is through: how much of the piece is dark, by the first state and by what the card is handed)
  const { gl, field, give } = card(), shown = [];
  gl.texSubImage2D = (...a) => { const data = a.at(-1), w = a[4]; if (data?.length && w) shown.push(data); };
  let set = setOf('quantum'); const { grid } = set, darkIn = (at, w, h, map) => { let dark = 0, n = 0; for (let k = 0; k < w * h; k++) if (map[4 * k + 3] === 1) { n++; if (Math.hypot(at[4 * k], at[4 * k + 1]) < 0.25) dark++; } return dark / n; };
  give(set); field.take(set); field.step({ goesOn: true, sec: 1 / 60 });
  while (field.isForming()) field.step({ goesOn: true });
  const formed = darkIn(shown.at(-1), grid.w, grid.h, grid.map);
  let worst = 0;
  for (let size = 1.05; size < 1.5; size += 0.05) {
    set = setOf('quantum', { size }, set);
    assert.equal(set.goesOn, true);
    field.take(set); shown.length = 0; field.step({}); worst = Math.max(worst, darkIn(shown.at(-1), set.grid.w, set.grid.h, set.grid.map));
  }
  assert.ok(worst < formed + 0.15, `${(100 * worst).toFixed(0)} % dark at the worst step, ${(100 * formed).toFixed(0)} % as it stood`);
});
