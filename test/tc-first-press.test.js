// What the first press on "Time + Color" for a surface has to work out, and what it finds ready: the surface's smaller set
// of generators (tc-group.js, smallerSets), the names of its generators (gen-names.js), and the piece of surface they are
// read off, which the card has in common with Play's list, the Clocks and Draw.
//
// His ask of Wed 23 Dec 2026, 12:40: "Look at the fn-telemetry to see problems with rendering speed, drops in frames,
// hitches, fix the most impactful problems". On his laptop 26 of 91 first presses for a surface lost a picture, and 3 of
// the 52 that followed: the sets and the names were worked out inside the press, a tenth of a second of it on some
// surfaces. What they cost is counted here and not timed: a count is the same on every machine and under every load.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { makeModel, pan, refresh, shift, fence, settle, setLen, cutsOf } from '../src/model.js';
import { mul, rot, tx } from '../src/hyp.js';
import { baseFluidDomain, buildFluidDomain, domainShapeKey, shapeOfKey, tcAddressText, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcAhead, tcGroup, tcGenSets, tcRows, tcTurnings } from '../src/tc-kernel.js';
import { countOpen, wordText } from '../src/tc-group.js';
import { createGenNamer, namesOf } from '../src/gen-names.js';
import { tcSet, tcClear, tcParse, tcRewrite } from '../src/tc-store.js';
import { createPageState } from '../src/page-state.js';
import { createPageTimeColor } from '../src/page-time-color.js';
import { createPlayIso } from '../src/play-iso.js';
import { createTcDialog } from '../src/tc-ui.js';
import { cardPage } from './support/card-page.js';

/** How often `does()` calls the methods `names` of `owner`: what it costs, on any machine. */
function callsOf(owner, names, does) {
  const was = names.map((k) => owner[k]);
  let n = 0;
  names.forEach((k, i) => { owner[k] = function (...a) { n++; return was[i].apply(this, a); }; });
  try { does(); } finally { names.forEach((k, i) => { owner[k] = was[i]; }); }
  return n;
}
const MATH = Object.getOwnPropertyNames(Math).filter((k) => typeof Math[k] === 'function');
const namesFor = (m, base, sets) => { const namer = createGenNamer(m, base, tcGroup(base).p0); return sets.map((set) => namesOf(namer, set).map((n) => n.label)); };

test('the names are read off the marks near the middle of the picture, and off farther ones only where those could change a name', () => {
  // (they were read off a scene of radius 6 made for them alone: seventeen thousand tiles of ∗237)
  for (const [sig, was] of [['*642', 340944], ['237', 1078404], ['*237', 1009152], ['*2223', 371003], ['oo', 83158], ['ooo', 73569], ['3333', 83292]]) {
    const m = makeModel(sig), base = baseFluidDomain(m), sets = tcGenSets(base);
    const n = callsOf(Math, MATH, () => namesFor(m, base, sets));
    assert.ok(n < 0.3 * was, `${sig}: ${n} calls of Math for the names of its generators, ${was} until 23 Dec 2026`);
  }
});

test('a slider that draws the surface from under the middle of the picture leaves the generators their names', () => {
  // (an open funnel is under it then: no tile is there to look for the near marks from, and the tile that the surface is
  //  told from may be out of their reach. Read off the near marks alone, Q3 and P2 of 23f are Turn 1 and Turn 2)
  const m = makeModel('23f'), cuff = cutsOf(m)[0].id, a = (5 * Math.PI) / 12, step = mul(mul(rot(a), tx(0.1)), rot(-a));
  setLen(m, cuff, 6);
  for (let k = 0; k < 25; k++) { shift(m, step); fence(m); settle(m); }
  setLen(m, cuff, 1);
  const base = baseFluidDomain(m);
  assert.deepEqual(namesFor(m, base, tcGenSets(base)), [['Q3', 'P2']]);
});

test('the search for a smaller set of generators keeps the elements it walks to in one table: no list and no key is made for each', () => {
  for (const [sig, was] of [['oo', 65065], ['ooo', 106350], ['oiii', 190323], ['333*i', 166805]]) {
    const base = baseFluidDomain(makeModel(sig));
    tcGroup(base);
    let slices = 0;
    const sets = callsOf(Map.prototype, ['set'], () => { slices = callsOf(Array.prototype, ['slice'], () => tcGenSets(base)); });
    assert.ok(sets + slices < 0.05 * was, `${sig}: ${sets + slices} of them, ${was} until 23 Dec 2026`);
  }
});

test('which offsets a generator can have is asked of all the relations at once: they are not tried one after another', () => {
  // (a surface that he types can have a dozen generators or more: the sevenths of 33333333333333 took a third of a second)
  for (const [sig, counts] of [['33333333333333', [3, 6, 9, 12]], ['2222222222222', [2, 4, 6, 8, 10, 12]]]) {
    const base = baseFluidDomain(makeModel(sig)), rows = tcRows(base), k = tcGroup(base).std.length;
    let open;
    const tried = callsOf(Array.prototype, ['slice'], () => { open = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((n) => countOpen(rows, k, n)); });
    assert.deepEqual(open, counts, sig);
    assert.ok(tried < 50, `${sig}: ${tried} lists of offsets are made to see which counts have anything to set`);
  }
});

test('the ways time can be turned round are put in order as plain texts: the browser\'s rules for words cost the first press 3 ms', () => {
  for (const sig of ['*642', '*2223', 'oo']) {
    const base = baseFluidDomain(makeModel(sig));
    let ways;
    assert.equal(callsOf(String.prototype, ['localeCompare'], () => { ways = tcTurnings(base, 0).list.map((v) => v.join('')); }), 0, sig);
    const few = (a, b) => [...a].filter((c) => c === '1').length - [...b].filter((c) => c === '1').length;
    assert.deepEqual(ways, ways.slice().sort((a, b) => few(a, b) || b.localeCompare(a)), `${sig}: the fewest turned first, as those rules order them`);
  }
});

test('a piece of surface that is built again has the group and the sets that were worked out for the last one', () => {
  tcClear();
  const m = makeModel('*2223'), a = baseFluidDomain(m), first = callsOf(Math, MATH, () => tcGenSets(a)), b = baseFluidDomain(m);
  assert.notEqual(a, b);
  assert.equal(tcGroup(b), tcGroup(a), 'the same walls: the same group');
  const again = callsOf(Math, MATH, () => tcGenSets(b));
  assert.ok(first > 10000 && again < 0.02 * first, `its sets are not looked for again: ${again} calls of Math, ${first} the first time`);
  assert.deepEqual(tcGenSets(b), tcGenSets(a));
  setLen(m, cutsOf(m)[0].id, 1.7);
  const c = baseFluidDomain(m);
  assert.notEqual(tcGroup(c), tcGroup(a), 'another length of a cut: another group');
  assert.notDeepEqual(tcGroup(c).std.map((g) => g.M), tcGroup(a).std.map((g) => g.M));
});

test('a press on a chip leaves the piece of surface as it is, and Play\'s list stands on that same piece', () => {
  tcClear();
  const m = makeModel('*2223'), sig = tcSigOf(m), page = createPageState(), none = () => {};
  page.view.m = m; page.print.kind = 'clocks';
  let held = null;   // (the fluid's own piece, where the fluid runs)
  const parts = {
    fluid: { getDomain: () => held, getDomainKey: () => held && held.key, loopProblem: () => '' }, disc: null,
    printMenu: { syncTimeColorKey: none }, charts: { syncRingCopies: none }, url: { touch: none }, popups: { closePopups: none },
  };
  const own = createPageTimeColor({ page, ask: { fluidy: () => false }, parts, dom: { $: () => null } }), play = createPlayIso(() => own.tcBase());
  const base = own.tcBase();
  assert.ok(tcGroup(base));
  assert.equal(play.getTcBase(m).base, base, 'Play\'s list is told in the generators of the card\'s piece');
  for (const col of [[1, 1, 1, 1], [1, 0, 0, 1], [0, 0, 0, 0]]) {
    tcSet({ sig, set: 0, n: 2, col });
    assert.equal(own.tcBase(), base, `the assignment ${col.join('')}: the piece stays`);
    assert.equal(own.scrollBase(), base, 'and so it does under the Clocks');
  }
  // (another shape of the surface is another piece, for Play too)
  setLen(m, cutsOf(m)[0].id, 1.7);
  const next = own.tcBase();
  assert.notEqual(next, base);
  assert.equal(play.getTcBase(m).base, next);
  // (where the fluid runs, the piece is the fluid's; and when it no longer has one of this surface, that one is kept)
  tcSet({ sig, set: 0, n: 2, col: [1, 1, 1, 1] });
  held = buildFluidDomain(m);
  assert.ok(held.tc && own.tcBase() === held.tc.base, 'the piece the fluid\'s copies are made of');
  const kept = held.tc.base;
  held = null;
  assert.equal(own.tcBase(), kept);
  tcClear();
});

test('a press that puts other offsets or colors on makes another picture, and the meter counts no step of it; the same assignment said anew is none', async () => {
  // (his view of ∗• on Sun 27 Dec 2026, 19:18: he pressed two colors, and the top line said "1 pop")
  tcClear();
  const m = makeModel('*•'), sig = tcSigOf(m), page = createPageState(), none = () => {}, quiet = [];
  page.view.m = m; page.print.kind = 'jets';
  const parts = { fluid: null, disc: null, meters: { fidelity: { suppress: (ms) => quiet.push(ms) } }, printMenu: { syncTimeColorKey: none, syncJetStyle: none }, charts: { syncRingCopies: none }, url: { touch: none }, popups: { closePopups: none } };
  createPageTimeColor({ page, ask: { fluidy: () => false }, parts, dom: { $: () => null } });
  tcSet({ ...tcParse('t2.r0'), sig });
  tcSet({ ...tcParse('c2.1_t2.r0'), sig });
  assert.deepEqual(quiet, [450, 450]);
  tcRewrite({ sig });
  await Promise.resolve();
  assert.equal(quiet.length, 2);
  tcClear();
  assert.equal(quiet.length, 3, 'and when it is taken off');
});

test('while a slider\'s number is not in the picture yet, the piece that is given is the last one of this surface, and never another surface\'s', () => {
  const page = createPageState(), none = () => {}, parts = { fluid: null, disc: null, printMenu: { syncTimeColorKey: none }, charts: { syncRingCopies: none }, url: { touch: none }, popups: { closePopups: none } };
  const own = createPageTimeColor({ page, ask: { fluidy: () => false }, parts, dom: { $: () => null } }), open = (sig) => (page.view.m = makeModel(sig)), pull = (m, by) => { const [{ id, len }] = cutsOf(m); setLen(m, id, len * by, true); };
  const first = open('o3'), base = own.tcBase();
  pull(first, 1.1);
  assert.equal(own.tcBase(), base, 'the last one of o3');
  // (another one is opened, and its slider pulled before anybody has asked for its piece)
  const second = open('*3232');
  pull(second, 1.1);
  assert.equal(own.tcBase(), null, 'there is none of ∗3232 yet');
  refresh(second);
  assert.equal(shapeOfKey(own.tcBase().key), shapeOfKey(domainShapeKey(second)));
});

test('under the Clocks the piece follows a slider, whatever the fluid still holds of the surface, and the offsets are said in its generators; under the Jets it is the fluid\'s own, a step behind', () => {
  // (the page opens with the fluid's piece made under the Clocks too, and nothing brings that up while they are on. The Clocks stood on it for good, two of the card's mirrors had no name, and
  //  the address opened as "No solution found")
  for (const [sig, law, to, frame = null] of [['*3232', 't2.r0.r0.0.0', 4], ['*3232', 'c2.1.1.0.0', 4], ['o3', 'c3.1.0', 3], ['o3', 'c3.1.0', 3, [0.1, 0.05, 0.3, 1]]]) {
    const m = makeModel(sig), page = createPageState(), none = () => {}, [{ id, len }] = cutsOf(m);
    page.print.scrollFrame = frame;   // (after a Cut the scrolls stand by a frame of their own: scroll-frame.js)
    tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    page.view.m = m; page.print.kind = 'clocks';
    const held = buildFluidDomain(m);
    let flows = false;
    const parts = { fluid: { getDomain: () => held, getDomainKey: () => held.key, loopProblem: () => '' }, disc: null, printMenu: { syncTimeColorKey: none }, charts: { syncRingCopies: none }, url: { touch: none }, popups: { closePopups: none } };
    const own = createPageTimeColor({ page, ask: { fluidy: () => flows }, parts, dom: { $: () => null } });
    if (!frame) assert.equal(own.scrollBase(), held.tc.base, `${sig}: the surface as the fluid has it`);
    for (let k = 1; k <= 24; k++) {
      // (a slider's new length is there at once and the geometry with the next picture. The card's timer asks in between: a piece made then was one of the old shape, kept for the new)
      const last = own.scrollBase();
      setLen(m, id, len + ((to - len) * k) / 24, true);
      assert.equal(own.scrollBase(), last, `${sig}: the ${k}th step is not in the picture yet`);
      refresh(m);
      const base = own.scrollBase();
      assert.equal(shapeOfKey(base.key), shapeOfKey(domainShapeKey(m)), `${sig}: the ${k}th step`);
      assert.ok(own.clocksPlan(m, base)?.tc, `${sig} under ${law}: it holds after ${k} steps`);
      const anew = baseFluidDomain(m);
      if (frame) { assert.notDeepEqual(base.C0, baseFluidDomain(m).C0, `${sig}: the scrolls' own frame`); continue; }
      assert.deepEqual(tcGroup(base).std.map((g) => g.M), tcGroup(anew).std.map((g) => g.M), `${sig}: the ${k}th step`);
      assert.deepEqual(namesFor(m, base, tcGenSets(base)), namesFor(m, anew, tcGenSets(anew)), `${sig}: its generators are named as when it is opened in that shape`);
    }
    // (what the address says by now, on the page that it opens)
    const said = tcAddressText(m), again = makeModel(sig);
    setLen(again, cutsOf(again)[0].id, to);
    tcClear(); tcSet({ ...tcParse(said), sig: tcSigOf(again) });
    assert.ok(tcPlanOn(again, baseFluidDomain(again))?.tc, `${sig} at ${to} under ${said}, which was ${law}`);
    tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    setLen(m, id, len); flows = true;
    const behind = buildFluidDomain(m);
    parts.fluid.getDomain = () => behind; parts.fluid.getDomainKey = () => behind.key;
    setLen(m, id, len * 1.02);
    assert.equal(own.tcBase(), behind.tc.base, `${sig}: under the Jets`);
  }
  tcClear();
});

/** The card on a page of stand-ins: `turn(ms)` is one turn of the loop between two pictures (loop.js, later), with that much time to spare. */
function cardWithLoop(t, more = {}) {
  const { pop, key, come } = cardPage(t), page = { view: {} }, queue = [], at = { base: null, made: 0 };
  const card = createTcDialog({ pop, key, page, getBase: () => at.base, overlay: null, still: () => false, defer: (f) => { queue[0] = f; }, ...more });
  const turn = (ms = 0) => { const f = queue.shift(); if (f && f(ms) === true) queue[0] = f; };
  return {
    key, come, card, queue, turn,
    /** A surface with nothing worked out for it yet: in another shape than the last time, where it has a cut. */
    show(sig) { const m = makeModel(sig), cut = cutsOf(m)[0]; if (cut) setLen(m, cut.id, 1.1 + 0.1 * at.made++); page.view.m = m; at.base = baseFluidDomain(m); },
    /** The calls of Math of each turn from now until there is nothing left to do. */
    turns() { const out = []; while (queue.length) out.push(callsOf(Math, MATH, turn)); return out; },
    /** Those of a press that opens the card. */
    toOpen() { const n = callsOf(Math, MATH, () => card.open('color')); card.close(); return n; },
  };
}
const sum = (list) => list.reduce((a, x) => a + x, 0);

test('what the card has to work out for a surface is worked out while the pointer is on its key, in short steps, and the press finds it done', (t) => {
  // (a first press took 19 ms on an M4 with all of the above, and a later one 6: more than one picture's time still.
  //  A mouse comes to the key before it presses it, and a finger is on it for some 80 ms. The work goes between two
  //  pictures, so no step of it may be long: `ooo` takes 1.3 million calls of Math in all, some 30 ms on that M4)
  const { key, come, queue, show, turn, turns, toOpen } = cardWithLoop(t);
  tcClear();
  for (const sig of ['*642', 'oo', 'ooo', '*2223', '333', '3333', '*632', 'oiii']) {
    show(sig);
    const alone = toOpen();
    show(sig);
    come('pointerenter');
    const steps = turns();
    assert.ok(Math.max(...steps) < 40000, `${sig}: the longest of ${steps.length} steps has ${Math.max(...steps)} calls of Math, all of them ${sum(steps)}`);
    const pressed = toOpen();
    assert.ok(pressed < 0.1 * alone, `${sig}: the press has ${pressed} calls of Math to make, ${alone} with nothing ready`);
    // (a finger on the same key, or the mouse once more: there is nothing left to do)
    come('pointerenter'); come('pointerdown');
    assert.equal(sum(turns()), 0, `${sig}: it is done once`);
  }
  // (a press that comes before the end goes on from there, and a turn takes as many steps as it has time for)
  show('oo');
  const alone = toOpen();
  show('oo'); come('pointerdown');
  const before = sum([callsOf(Math, MATH, turn), ...Array.from({ length: 49 }, () => callsOf(Math, MATH, turn))]), left = toOpen();
  assert.ok(before > 0.2 * alone && left < alone - 0.9 * before, `oo: ${before} calls of Math ahead of the press, ${left} in it, ${alone} with nothing ready`);
  turns(); show('oo'); come('pointerenter'); turn(1e6);
  assert.equal(queue.length, 0, 'one long turn is enough');
  // (a gray key opens no card, and nothing is worked out for it)
  key.dataset.none = '1';
  show('*2224'); come('pointerenter');
  assert.equal(sum(turns()), 0, 'the key is gray');
  tcClear();
});

test('it is worked out as well once the page has rested with a new surface, and waits where something moves or a hand comes', (t) => {
  // (a finger is on the key for 80 ms, and on a slow phone the work is more than that. Since Wed 30 Dec 2026 that of `oo` is so little that a quarter of it is in the first step)
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let still = true;
  const { card, queue, show, turn, turns, toOpen } = cardWithLoop(t, { atRest: () => still });
  tcClear();
  show('ooo'); const alone = toOpen();
  show('ooo'); card.sync();
  t.mock.timers.tick(1400);
  assert.equal(queue.length, 0, 'the surface has just come');
  still = false; t.mock.timers.tick(200);
  assert.equal(queue.length, 0, 'it moves');
  still = true; t.mock.timers.tick(500);
  assert.equal(queue.length, 1, 'it rests');
  assert.ok(callsOf(Math, MATH, turn) > 0, 'the first step is made');
  still = false;
  assert.equal(sum(turns()), 0, 'a hand has come, and it is left');
  still = true; t.mock.timers.tick(500);
  assert.ok(sum(turns()) > 0.8 * alone, 'the hand is gone, and it is gone on with');
  const pressed = toOpen();
  assert.ok(pressed < 0.1 * alone, `the press has ${pressed} calls of Math to make, ${alone} with nothing ready`);
  tcClear();
});

// Every surface of the page's list on that day, and sixty more by their symbols: each generator as the card and Play's
// list say it, its word in the standard ones and its name. It was written by the code of before, so that whoever makes the
// search or the names faster still has all of them (his word of Thu 17 Dec 2026: "I should use the same names everywhere").
// A name that he asks to have changed is changed there.
// (Fri 25 Dec 2026: the order hangs no more on a last digit, tc-group.js, standardGens. The two of `o` have changed places
//  for it. Those of seven handles are new: until that day the piece they are read off was not whole, and three of the seven had
//  a name of theirs. Hub #570. And on Tue 29 Dec four handles got a list of ten for one of thirteen, three of which the
//  others gave: tc-walls.js.)
test('the sets of generators and their names are those of Wed 23 Dec 2026 on 201 surfaces, wherever the picture has been moved to', () => {
  tcClear();
  const was = JSON.parse(readFileSync(new URL('./fixtures/generators-2026-12-23.json', import.meta.url), 'utf8'));
  const far = Math.sinh(1.9), wrong = [];
  let i = 0;
  for (const [sig, sets] of Object.entries(was)) {
    const said = (m) => {
      const base = baseFluidDomain(m), grp = base && tcGroup(base);
      if (!grp) return [];
      // (some steps of the search made ahead, on each surface another number of them: it is gone on with from there)
      for (let s = 0; s < (7 * i) % 60; s++) tcAhead(base);
      const gens = tcGenSets(base), names = namesFor(m, base, gens);
      return gens.map((set, s) => set.map((g, j) => `${wordText(g.word)}: ${names[s][j]}`).join(', '));
    };
    const m = makeModel(sig), t = 2.4 * i++, at = [Math.cos(t), Math.sin(t)];
    if (JSON.stringify(said(m)) !== JSON.stringify(sets)) wrong.push(`${sig}: ${JSON.stringify(said(m))}, was ${JSON.stringify(sets)}`);
    if (m.kind === 'H') pan(m, [far * at[0], far * at[1], Math.cosh(1.9)], [0, 0, 1]);
    else if (m.kind === 'E') pan(m, m.st.frieze ? [5.3, 0] : [5.3 * at[0], 5.3 * at[1]], [0, 0]);
    else pan(m, [0.8 * at[0], 0.8 * at[1], 0.6], [0, 0, 1]);
    if (JSON.stringify(said(m)) !== JSON.stringify(sets)) wrong.push(`${sig}, moved: ${JSON.stringify(said(m))}, was ${JSON.stringify(sets)}`);
  }
  assert.equal(i, 201);
  assert.deepEqual(wrong, []);
});
