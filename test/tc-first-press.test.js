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

import { makeModel, pan, setLen, cutsOf } from '../src/model.js';
import { baseFluidDomain, buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcGroup, tcGenSets, tcTurnings } from '../src/tc-kernel.js';
import { wordText } from '../src/tc-group.js';
import { createGenNamer, namesOf } from '../src/gen-names.js';
import { tcSet, tcClear } from '../src/tc-store.js';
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

test('the search for a smaller set of generators keeps the elements it walks to in one table: no list and no key is made for each', () => {
  for (const [sig, was] of [['oo', 65065], ['ooo', 106350], ['oiii', 190323], ['333*i', 166805]]) {
    const base = baseFluidDomain(makeModel(sig));
    tcGroup(base);
    let slices = 0;
    const sets = callsOf(Map.prototype, ['set'], () => { slices = callsOf(Array.prototype, ['slice'], () => tcGenSets(base)); });
    assert.ok(sets + slices < 0.05 * was, `${sig}: ${sets + slices} of them, ${was} until 23 Dec 2026`);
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

test('what the card has to work out for a surface is worked out while the pointer is on its key, a piece at a time, and the press finds it done', (t) => {
  // (a first press took 19 ms on an M4 with all of the above, and a later one 6: more than one picture's time still.
  //  A mouse comes to the key before it presses it, and a finger is on it for some 80 ms)
  const { pop, key, come } = cardPage(t), page = { view: {} }, queue = [];
  let base = null;
  const card = createTcDialog({ pop, key, page, getBase: () => base, overlay: null, still: () => false, defer: (f) => queue.push(f) });
  const turn = () => { const f = queue.shift(); if (f && f() === true) queue.push(f); };   // (as the loop does it: loop.js, later)
  /** The calls of Math of each turn that follows. */
  const pieces = () => { const out = []; while (queue.length) out.push(callsOf(Math, MATH, turn)); return out; };
  const toOpen = () => { const n = callsOf(Math, MATH, () => card.open('color')); card.close(); return n; };
  tcClear();
  for (const sig of ['*642', 'oo', '*2223', '333', '3333', '*632']) {
    // (another piece of the surface, in another shape where it has a cut: nothing is worked out for it yet)
    let n = 0;
    const anew = () => { const m = makeModel(sig), cut = cutsOf(m)[0]; if (cut) setLen(m, cut.id, 1.1 + 0.1 * n++); page.view.m = m; base = baseFluidDomain(m); };
    anew();
    const alone = toOpen();
    anew();
    come('pointerenter');
    assert.equal(pieces().length, 4, `${sig}: the smaller sets, the names, and what each tab says`);
    const pressed = toOpen();
    assert.ok(pressed < 0.1 * alone, `${sig}: the press has ${pressed} calls of Math to make, ${alone} with nothing ready`);
    // (a finger on the same key, or the mouse once more: there is nothing left to do)
    come('pointerenter'); come('pointerdown');
    assert.equal(pieces().reduce((a, x) => a + x, 0), 0, `${sig}: it is done once`);
  }
  // (a gray key opens no card, and nothing is worked out for it)
  key.dataset.none = '1';
  page.view.m = makeModel('*2224'); base = baseFluidDomain(page.view.m);
  come('pointerenter');
  assert.equal(pieces().reduce((a, x) => a + x, 0), 0, 'the key is gray');
  tcClear();
});

// Every surface of the page's list on that day, and sixty more by their symbols: each generator as the card and Play's
// list say it, its word in the standard ones and its name. It was written by the code of before, so that whoever makes the
// search or the names faster still has all of them (his word of Thu 17 Dec 2026: "I should use the same names everywhere").
// A name that he asks to have changed is changed there.
test('the sets of generators and their names are those of Wed 23 Dec 2026 on 201 surfaces, wherever the picture has been moved to', () => {
  tcClear();
  const was = JSON.parse(readFileSync(new URL('./fixtures/generators-2026-12-23.json', import.meta.url), 'utf8'));
  const far = Math.sinh(1.9), wrong = [];
  let i = 0;
  for (const [sig, sets] of Object.entries(was)) {
    const said = (m) => {
      const base = baseFluidDomain(m), grp = base && tcGroup(base);
      if (!grp) return [];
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
