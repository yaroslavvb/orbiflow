// fields-page.test.js — what the page's own parts know of the Waves (src/print-kinds.js, `fields`). To the page they are a flow, and they have the Jets' seat in the fluid's loop; but the piece of the surface that is kept there for them is its
// own, with no assignment of "Time + Color" on it, as the Swirls have it. So every part that asks a flow for its piece, for its plan or for its canvas is asked here with the Waves up: which prints open without the generators' marks, the copies
// that the plan tells, the words of the key and what a press does to them, the copies that go round a ring, and the canvas that is in sight.
//
// What is set of them: fields-rows.test.js. What the Jets have after a cut or a slider under the Waves: jets-keep.test.js. The field itself: fields.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPageAsk } from '../src/page-ask.js';
import { createPageCharts } from '../src/page-charts.js';
import { cutsOf, makeModel, piecesOf, setLen, refresh } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix, picToPieceRaw, shapeOfKey, tcSigOf } from '../src/fluid-domain.js';
import { homeOf, placeOf } from '../src/field-piece.js';
import { tcLocate, tcViewInto } from '../src/tc-kernel.js';
import { apply, inv, mul } from '../src/hyp.js';
import { PRINTS, enginePrint, programmeOf } from '../src/print-kinds.js';
import { EQUATIONS, buildFields, evenTone } from '../src/fields.js';
import { groundUnder } from '../src/plan-pane.js';
import { tcClear, tcParse, tcSet, tcUid } from '../src/tc-store.js';
import { pageOf } from './_tc-page.js';

/** Surfaces of every kind that takes an assignment, each with one: hyperbolic, flat and round, with corners, with a cusp and a funnel, a strip and a rosette; colors, offsets, time that turns round, and two of them at once. */
const LAWS = [['3333', 'c3.0.1.2'], ['22222', 'c2.1.0.1.0_t2.r0.0.r0.0'], ['*642', 'c2.0.1.1'], ['23∞', 'c3.1.0_t2.0.1'], ['23i', 't2.0.r0'], ['o', 'c3.1.0'], ['442', 't4.1.1'], ['2222', 'c2.1.0.0_t2.0.0.1'], ['*532', 'c2.1.1.1'], ['∞∞', 'c3.1_t2.r0'], ['5.', 't5.1']];
/** The surface under that assignment, on a page that opened in the Swirls. */
const pageUnder = (t, sig, law) => pageOf(t, sig, law, false, true);

test('the Waves open without the generators\' marks, as the Jets do, wherever the fluid has a piece of the surface, for they come out of the very places that would have one; and he has the marks as he leaves them', () => {
  for (const kind of PRINTS) for (const hasPiece of [true, false]) {
    const marked = (marksHis) => createPageAsk({ print: { kind }, choice: { marksHis } }, { fluidHasPiece: () => hasPiece }).marksOn(), bare = kind === 'pants' || (hasPiece && ['jets', 'fields'].includes(kind));
    assert.deepEqual([marked(null), marked(true), marked(false)], [!bare, true, false], `${kind}${hasPiece ? '' : ', with no piece'}`);
  }
});

test('one assignment is one picture: under the Waves each place lies on the copy that it lies on under the Swirls and under what he drew; they have the surface\'s own piece for it, whatever the assignment costs the Jets, and the plan that the page goes by is the one in their set', (t) => {
  for (const [sig, law] of LAWS) {
    const it = pageUnder(t, sig, law), says = `${sig} under ${law}`, seen = {}; for (const kind of ['clocks', 'draw', 'fields']) { it.wear(kind); seen[kind] = it.look(); }
    assert.ok(seen.fields, `${says}: they have a plan`); assert.deepEqual([seen.fields, seen.draw], [seen.clocks, seen.clocks], says);
    const d = it.fluid.getDomain(), set = it.fluid.getJetSet(); assert.deepEqual([!!d.tc, shapeOfKey(d.key), set.fields, set.tc === it.planNow(), set.tc.uid], [false, shapeOfKey(baseFluidDomain(it.m).key), true, true, tcUid()], says);
    // (gone from the page it is gone from the picture)
    tcClear(); it.take('fields'); assert.deepEqual([it.look(), it.fluid.getJetSet().tc], [null, null], `${says}, taken off`); it.end();
  }
});

test('after a press the page has no plan until the loop has taken it up, and then the new one; the key says why a law is not kept, by the plan or by the equation, and the words stay while a slider goes', (t) => {
  const it = pageOf(t, '3333', 'c3.0.1.2'), { timeColor } = it, says = () => timeColor.currentLoopProblem(), press = (law) => tcSet({ ...tcParse(law), sig: tcSigOf(it.m) });
  it.wear('fields'); const first = it.planNow(); assert.deepEqual([says(), first.n], ['', 3]);
  press('c3.0.2.1'); assert.equal(it.planNow(), null, 'the picture is still the last one\'s'); it.take('fields'); const next = it.planNow(); assert.ok(next && next !== first && next.uid === tcUid()); assert.equal(says(), '');
  // (an equation may keep the times of a law and not its colors, or some of them: fields.js, `problem`)
  const set = it.fluid.getJetSet(); set.problem = 'The equation has no such colors.'; assert.equal(says(), set.problem);
  it.wear('clocks'); assert.equal(says(), '', 'the Swirls keep them all'); it.wear('fields'); assert.equal(says(), '');
  // (one that the surface cannot have: three turns by a third are none, and three swaps of two colors are a swap)
  press('c2.1.0.0'); it.take('fields'); const why = says(); assert.match(why, /^No solution found\. ./); assert.equal(it.planNow(), null);
  it.wear('clocks'); it.look(); assert.equal(says(), why, 'as under the Swirls'); it.wear('fields'); assert.equal(says(), why); it.end();
  // under a slider the loop is a step or more behind the page: the plan that is there is the assignment's, and the words are the same at every step
  const other = pageOf(t, '222∞', 'c2.1.0.1'); other.wear('fields'); other.cutRound({ f: 0 }, { f: 1 }); other.look(); const [{ id, len }] = cutsOf(other.m), said = new Set(); other.fluid.getJetSet().problem = 'So far.';
  for (let k = 1; k <= 8; k++) { setLen(other.m, id, len + 0.1 * k, true); refresh(other.m); said.add(`${other.timeColor.currentLoopProblem()} ${!!other.planNow()}`); }
  assert.deepEqual([...said], ['So far. true']);
});

test('as many copies go round a ring under the Waves as under the Swirls: a strip in three colors has nine, and one whose slide costs a fifth of the period has ten', (t) => {
  const rings = {}; let more = 0;
  for (const [sig, law] of [['∞∞', 'c3.1'], ['∞∞', 't5.1'], ['∞∞', 'c2.1'], ['∞x', 't3.1'], ['*∞∞', 'c2.0.1'], ['ff', 'c3.1'], ['ff', 't5.1']]) {
    const it = pageUnder(t, sig, law), { page, m } = it, told = {}, round = (kind) => {
      it.wear(kind); it.look(); let n = null; const disc = { setRingCopies: (own) => { n = own; }, setRingRound: (_, own) => { n = own; } };
      const ask = { ...createPageAsk(page, { fluidHasPiece: () => true, paneSize: () => ({ width: 800, height: 600 }) }) }, charts = createPageCharts({ page, ask, parts: { disc, fluid: it.fluid, timeColor: it.timeColor, aim: { aimTilt: null, aims: null, aim: {}, uhpAngleFor: () => 0, aimNow: () => null } } });
      charts.syncRingCopies(); return n;
    };
    for (const kind of ['clocks', 'fields', 'chain']) told[kind] = round(kind);
    assert.equal(told.fields, told.clocks, `${sig} (${m.kind}) under ${law}: ${JSON.stringify(told)}`); more += told.fields !== told.chain; rings[`${sig} ${law}`] = told.fields; it.end();
  }
  assert.deepEqual([rings['∞∞ c3.1'], rings['∞∞ t5.1']], [9, 10]); assert.ok(more >= 3, `${more} rings that have to close their colors or their times`);
});

test('of the three canvases that take turns in the Jets\' seat one alone is in sight: the engine\'s, the Waves\' or the Ripples\'; under the Fluid and over the Swirls the engine\'s; and none of them under any other print', () => {
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), LAYERS = ['fluid-gl', 'fields-gl', 'waves-gl'];
  // (the rules that put one of them out of sight, by what the stage says of itself)
  const rules = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, , does]) => /visibility:\s*hidden/.test(does)).flatMap(([, who]) => who.split(',')).map((one) => /^\s*\.stage((?::not\(\[data-\w+="\w+"\]\)|\[data-\w+="\w+"\])+) > \.([\w-]+)\s*$/.exec(one)).filter((r) => r && LAYERS.includes(r[2]));
  const hides = ([, when, layer], stage) => (told) => layer === told && [...when.matchAll(/(:not\()?\[data-(\w+)="(\w+)"\]/g)].every(([, not, name, is]) => (stage[name] === is) !== !!not);
  assert.ok(rules.length >= 6, `${rules.length} rules`);
  for (const kind of PRINTS) {
    const stage = { print: enginePrint(kind), programme: enginePrint(kind) === 'jets' ? programmeOf(kind) : '' }, seen = LAYERS.filter((layer) => !rules.some((r) => hides(r, stage)(layer))), own = { fields: ['fields-gl'], waves: ['waves-gl'], jets: ['fluid-gl'], fluid: ['fluid-gl'], clocks: ['fluid-gl'] }[kind] ?? [];
    assert.deepEqual(seen, own, `${kind}: ${JSON.stringify(stage)}`);
  }
});

test('what is laid over them is laid on the light that they have in the mean, by night and by day: neither on black nor on white, as over the prints that stand on a ground', () => {
  for (const dark of [true, false]) {
    const at = groundUnder('fields', dark), light = EQUATIONS.map(({ id }) => { const m = makeModel('3333'), [r, g, b] = evenTone(buildFields(m, baseFluidDomain(m), null, { equation: id, size: 1, shape: null }), dark); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }), mean = light.reduce((a, b) => a + b, 0) / light.length;
    assert.ok(Math.abs(mean - at) < 0.1 && light.every((x) => Math.abs(x - at) < 0.25), `${dark ? 'by night' : 'by day'}: ${EQUATIONS.map(({ id }, i) => `${id} ${light[i].toFixed(2)}`)}, and ${at} is said`);
  }
  assert.deepEqual(['quotient', 'pants', 'jets', 'clocks', 'waves', 'chain'].map((kind) => [groundUnder(kind, true), groundUnder(kind, false)]), [[0.4, 0.4], [0.4, 0.4], [0.04, 0.96], [0.04, 0.96], [0.04, 0.96], [0.04, 0.96]]);
});

/** Where the place x of the picture stands in the Waves' field, and what the copy there costs: as the card finds it (fields-gl.js, kindOf; field-shaders.js). */
function fieldAt(it, x) {
  const { m, fluid } = it, { piece: P, tc } = fluid.getJetSet(), pic = picToDomMatrix(m, fluid.getDomain());
  if (P.kind === 'E') { const h = homeOf(P, apply(mul(P.In, pic.Vi), x)); return { z: placeOf('E', h.x), costs: P.kinds[h.vi] }; }
  let from = 0;
  if (tc) { const g = mul(tcViewInto(tc, picToPieceRaw(m, tc.base), m.st), inv(pic.M)); from = tcLocate(tc, [g[2], g[5], g[8]]).vi; }
  const h = homeOf(P, apply(pic.M, x)); return { z: placeOf('H', h.x), costs: P.kinds[P.mul[from * P.N + h.vi]] };
}
test('a cut leaves the Waves where they are: the piece has the middle and the axes that it had, every place of the picture stands in the field where it stood and costs what it cost, and the field is told nothing new; and so by the link of that view', (t) => {
  // (Until Thu 31 Dec 2026 they went over to the surface's new piece: the whole print leapt in one frame, and healed into something else. A reader's find. "The surface and its print stay, the cut moves")
  const PLACES = [[0.1, 0.2], [0.5, -0.3], [-0.7, 0.4], [1.1, 0.9], [-0.4, -1.2]], near = (a, b) => Math.abs(a - b) < 1e-5; let cuts = 0, moved = 0;
  for (const [sig, law] of [['3333', 'c3.0.1.2'], ['3333', 't3.1.1.1'], ['22222', 'c2.1.0.1.0_t2.r0.0.r0.0'], ['222∞', 'c2.1.0.1'], ['222f', 'c2.1.0.1'], ['4444', 't4.1.1.1'], ['2222', 'c2.1.0.0_t2.0.0.1'], ['oo', 't3.1.0.0.0'], ['o22', 'c2.1.0.0']]) {
    const pairs = piecesOf(makeModel(sig)).filter((p) => (p.ends || []).length > 3).flatMap(({ ends }) => ends.flatMap((x, i) => ends.slice(i + 1).map((y) => [x, y]))).slice(0, 4);
    for (const pair of pairs) {
      const it = pageUnder(t, sig, law), says = `${sig} under ${law}, cut about ${JSON.stringify(pair)}`, onto = (x) => (it.m.kind === 'E' ? [...x, 1] : [...x, Math.hypot(1, ...x)]);
      it.wear('fields'); const st = it.m.st, was = it.fluid.getJetSet(), { sign, starts, stamp, born, inks, K } = { ...was, sign: was.piece.sign }, own = shapeOfKey(it.fluid.getDomain().key), before = PLACES.map((x) => fieldAt(it, onto(x)));
      it.cutRound(...pair); if (it.m.st === st) { it.end(); continue; }
      const now = it.fluid.getJetSet(); cuts++; moved += shapeOfKey(it.fluid.getDomain().key) !== own;
      assert.deepEqual([now.piece.sign, now.starts, now.stamp, now.born === born, now.K, now.inks], [sign, starts, stamp, true, K, inks], says);
      PLACES.forEach((x, i) => { const { z, costs } = fieldAt(it, onto(x)), b = before[i]; assert.ok(near(z[0], b.z[0]) && near(z[1], b.z[1]) && near(costs.t, b.costs.t) && costs.r === b.costs.r && String(costs.p) === String(b.costs.p), `${says}, at ${x}: ${z} for ${b.z}`); });
      it.end();
    }
  }
  assert.ok(cuts > 20 && moved > 15, `${cuts} cuts, ${moved} that change the surface's own piece`);
});
