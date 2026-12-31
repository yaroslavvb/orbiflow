// fields-gl.test.js — the Waves' fields on a drawing context (src/field-gl.js): how many steps go into a picture while they form, what stands still from then on, and what a slider makes anew. On a card that draws nothing (_gl-mock.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { createField } from '../src/field-gl.js';
import { mostPixels } from '../src/fields-gl.js';
import { pick } from '../tools/lib/devices.mjs';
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
  const field = createField(gl), give = (set) => { const list = field.wants(set).map((it) => it.name); field.have(list, list.map((n) => ({ prog: { name: n }, u: {} }))); return list; };
  return { gl, field, log, give, did: () => draws.splice(0) };
}
const count = (list, name) => list.filter((n) => n === name).length;
/** The passes that only read the state for the picture. */
const READS = ['soft', 'power', 'crest', 'bend'];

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

test('a picture has the screen\'s own pixels on his laptop and his iPad, but where a pixel reads very many fields, and two of them to a css px on his phones', () => {
  const shareOn = (id, gpuClass, fields) => { const { viewport: { width, height }, dpr } = pick(id)[0], raw = width * height * dpr * dpr; return Math.min(1, Math.sqrt(mostPixels(gpuClass, fields) / raw)) * dpr; };
  for (const fields of [1, 2, 3, 4]) { assert.equal(shareOn('laptop', 'desktop_high', fields), 2); assert.equal(shareOn('ipad-chrome', 'tablet_high', fields), 2); }
  for (const id of ['pixel-9', 'pixel-10']) for (const fields of [1, 2, 3, 4]) assert.ok(shareOn(id, 'mobile_mid', fields) > 2 && shareOn(id, 'mobile_mid', fields) < 2.3, id);
  // eight colors under a reversal of time: sixteen fields, and no class more than the time of about seven at all of its pixels
  assert.ok(shareOn('laptop', 'desktop_high', 16) > 1.45 && shareOn('ipad-chrome', 'tablet_high', 16) > 1.3);
  for (const c of ['desktop_high', 'tablet_high', 'desktop_igpu', 'mobile_mid', 'mobile_low']) { let was = Infinity; for (let n = 1; n <= 16; n++) { const most = mostPixels(c, n); assert.ok(most <= was && most * (4 + n) <= 84e6); was = most; } }
});

test('on a desk\'s own card a field forms in fewer pictures, each of up to twice as many passes', () => {
  const pictures = (equation, gpuClass) => { const { field, give, did } = card(), set = setOf(equation); give(set); field.take(set); did(); let n = 0, most = 0; while (field.isForming() && n < 2000) { field.step({ goesOn: true, gpuClass }); most = Math.max(most, did().length); n++; } return [n, most]; };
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
  field.take(setOf('pool', { shape: 0.7 }, pool)); field.step({ goesOn: true });
  assert.deepEqual(did(), [], 'how deep the pool is, is the picture\'s to say');
  assert.equal(field.isForming(), false);
});

test('what is read off the state is read once for each state', () => {
  const { field, give, did } = card(), set = setOf('pool');
  give(set); field.take(set); did();
  field.step({ goesOn: true });
  const first = did();
  for (const name of ['power', 'crest', 'bend']) assert.equal(count(first, name), 1);
  field.step({}); field.step({});
  assert.deepEqual(did().filter((n) => READS.includes(n)), []);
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
