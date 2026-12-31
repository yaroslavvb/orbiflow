// jets-keep.test.js — what each jet has under "Time + Color", its colour and its part of the period, through a cut, a slider, another print and a link (jet-copies.js; in an address `each=`). A jet that a cut has laid elsewhere on the pattern
// keeps what it had there, and until Sun 27 Dec 2026 nobody but the piece itself knew what that was: the Scrolls and back, or the page's own link, and up to 9 of the 12 jets of 3333 had another colour. DESIGN_PRINCIPLES.md, 5: a choice survives an
// address, a reload, another print. The page's own parts have it all here (_tc-page.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, decode, encode, makeModel, pan, piecesOf, refresh, rootAt, ROOT_NEAR, setLen, settle, setTw, shift, sigOf } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { buildJets, jetNozzles } from '../src/jets.js';
import { tcEachWord } from '../src/jet-copies.js';
import { tcEachAsked, tcGroup, tcLocate, tcRows } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet, tcSetLiveTest } from '../src/tc-store.js';
import { apply3, offsetsOpen, offsetsWith } from '../src/tc-group.js';
import { copiesOn } from '../src/tc-inks.js';
import { lookOf } from '../src/page-address.js';
import { FAMOUS } from '../src/famous-data.js';
import { matDiff, mul, rot, tx } from '../src/hyp.js';
import { createPageFluid } from '../src/page-fluid.js';
import { isFlow } from '../src/print-kinds.js';
import { apart, linkOf, openedAt, pageOf, throughCut } from './_tc-page.js';
import { fakeCanvas } from './_dom.js';
import { rng } from './support.js';

/** The surfaces that can be cut, or slid from shape to shape, each with an assignment. */
const LAWS = [['3333', 'c3.0.1.2'], ['22222', 'c2.0.1.1.0_t2.1.0.0.1'], ['22222', 'c2.1.0.1.0_t2.r0.0.r0.0'], ['222∞', 'c2.1.0.1'], ['222f', 'c2.1.0.1'], ['o22', 'c2.1.0.0'], ['o3', 'c3.1.0'], ['*3232', 'c2.1.1.0.0'], ['22*3', 'c2.1.0.0'], ['2222', 'c2.0.1.1'], ['2222', 'c2.1.0.0_t2.0.0.1'], ['o', 'c3.1.0'], ['xx', 'c2.1.0'], ['2*22', 'c2.1.0.0'],
  // (and where each time has a sheet of the fluid's pictures, src/fluid-sheets.js)
  ['oo', 't3.1.0.0.0'], ['ooo', 't2.1.0.0.0.0.0.0'], ['o33', 't4.0.1.0'], ['oof', 'c2.0.1.0.0_t3.1.0.0.0'],
  // (and where time by itself moves the colours: the third tab, Coupled)
  ['3333', 'g0.1_c3.0.1.2_t3.0.2.1'], ['22222', 'g0.1_c2_t2.r0.0.r0.0'], ['2222', 'g0.1_c2.1.0.0_t2.0.0.1'], ['oo', 'g0.1_c2_t3.1.0.0.0']];
const FLAT = new Set(['2222', 'o', 'xx', '2*22']), kindOf = (sig) => (FLAT.has(sig) ? 'E' : 'H'), cuttable = (m) => piecesOf(m).filter((p) => (p.ends || []).length > 3).flatMap(({ ends }) => ends.flatMap((x, i) => ends.slice(i + 1).map((y) => [x, y])));
/** What a link says of the colours and the times. (A view that is turned by half a turn may be said as either) */
const wordsOf = (link) => link.replace(/&v=[^&]*/, '');
/** A page in the Jets. */
const inJets = (t, sig, law) => { const it = pageOf(t, sig, law); it.take('jets'); return it; };
/** That page goes on: each jet of `was` has what it had. */
function same(was, it, says) { const c = apart(was, it.jets(), kindOf(sigOf(it.m))); assert.deepEqual([c.other, c.gone], [0, 0], `${says}: of ${c.n} jets ${c.other} have another colour or another time, ${c.gone} are gone`); return c.n; }

test('after a cut each jet has its colour and its time by the page\'s own link, and in the Jets again after another print', (t) => {
  let cuts = 0, jets = 0, said = 0;
  for (const [sig, law] of LAWS) for (const pair of cuttable(makeModel(sig)).slice(0, 5)) {
    const it = inJets(t, sig, law), says = `${sig} under ${law}, cut about ${JSON.stringify(pair)}`, was = it.jets(2.6);
    it.cutRound(...pair);
    // (the cut itself: on a hyperbolic surface it turns a jet about its point, and slides it along its line, by up to half of the way to the next one. It has what the nearest of before had)
    const by = apart(throughCut(it.jets()), throughCut(was), kindOf(sig), 1.2); assert.equal(by.other, 0, `${says}: the cut changes ${by.other} of ${by.n}`);
    const right = it.jets(), link = linkOf(it); cuts++; said += /each=/.test(link);
    for (const other of ['weave', 'scrolls', 'clocks', 'draw']) { it.wear(other); it.wear('jets'); same(right, it, `${says}: after the ${other}`); assert.equal(wordsOf(linkOf(it)), wordsOf(link), `${says}: and it has the same link`); }
    const opened = openedAt(t, link); jets += same(right, opened, `${says}: by its link ${link}`); assert.equal(wordsOf(linkOf(opened)), wordsOf(link), `${says}: which says the same again`);
  }
  assert.ok(cuts > 30 && jets > 300 && said > 15, `${cuts} cuts, ${jets} jets, ${said} links that say what each has`);
});

/** The least offset that a surface takes in n colours. */
function offsetIn(sig, n) {
  const base = baseFluidDomain(makeModel(sig)), k = tcGroup(base).std.length, rows = tcRows(base, 0), i = Array.from({ length: k }, (_, g) => g).find((g) => offsetsOpen(rows, k, n, g).length > 1);
  return `c${n}.${offsetsWith(rows, new Array(k).fill(0), n, i, 1).join('.')}`;
}

test('a jet that a cut puts between the features has the colour and the time that the nearest there had; one that stood there keeps its own, and its beat, whichever print is up; and the link says them all', (t) => {
  // (jet-between.js: on a surface of handles more than half of the jets stand there, and a cut lays most of them anew. The copies are told by their colours: a jet of another one among those of its copy would be of none)
  const way = (p, q) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1]));
  let anew = 0, stay = 0, said = 0;
  for (const [sig, law] of [['oo', 'c2.1.0.0.0'], ['oo', 'c2.1.0.0.0_t2.0.1.0.0'], ['o33', offsetIn('o33', 3)], ['4444', offsetIn('4444', 2)], ['234567', offsetIn('234567', 2)], ['ffff', offsetIn('ffff', 2)], ['ooo', offsetIn('ooo', 2)]]) for (const pair of cuttable(makeModel(sig)).slice(1, 4)) {
    const it = inJets(t, sig, law), says = `${sig} under ${law}, cut about ${JSON.stringify(pair)}`, was = it.jets(3), st = it.m.st; it.cutRound(...pair); if (it.m.st === st) { it.end(); continue; }
    const now = it.jets(1.8), link = linkOf(it), d = it.fluid.getDomain(), of = new Map(); for (const { src } of buildJets(it.m, d).jets) of.set(src, (of.get(src) || 0) + 1);
    // (each nozzle once in every copy: else the page says that some could not be placed, fluid-settings.js, scheduleStatus)
    assert.deepEqual([...new Set(of.values())], [copiesOn(d)], says);
    for (const j of now) {
      if (!j.id) continue;
      const round = was.map((o) => ({ o, far: way(o.p, j.p) })), least = Math.min(...round.map(({ far }) => far)), own = round.find(({ o, far }) => o.id === j.id && far < 1e-3); if (own) stay++; else anew++;
      assert.ok(round.some(({ o, far }) => (own ? o === own.o && o.n === j.n : far < least + 1e-3) && o.c === j.c && Math.abs(o.t - j.t) < 1e-9 && o.b === j.b), `${says}: ${j.id}, ${least.toFixed(2)} from the nearest of before`);
    }
    it.wear('scrolls'); it.wear('jets'); same(it.jets(1.8), { jets: () => now, m: it.m }, `${says}: after the scrolls`); said += /each=/.test(link); it.end();
    const other = inJets(t, sig, law); other.wear('weave'); other.cutRound(...pair); other.wear('jets'); same(now, { jets: () => other.jets(1.8), m: other.m }, `${says}: cut under the weave`); other.end();
    const opened = openedAt(t, link); same(now, { jets: () => opened.jets(1.8), m: opened.m }, `${says}: by its link ${link}`); assert.equal(wordsOf(linkOf(opened)), wordsOf(link), says); opened.end();
  }
  assert.ok(anew > 60 && stay > 5 && said > 8, `${anew} new ones, ${stay} that stay, ${said} links that say what each has`);
});

test('a cut that turns a jet by just half of the way to the next leaves it the same one\'s colour whichever print it is made in', (t) => {
  // (33333 has five such points of order 3, and a second cut turns some of them by a sixth of a round. Which of the two it was then went by the jet's own place, and so by its width, which is another on another piece: 13 of 60 pairs of cuts gave one of the five other colours when they were made in the Scrolls)
  for (const [i, j] of [[5, 0], [6, 3], [7, 2], [0, 1]]) {
    const after = (print) => { const it = inJets(t, '33333', 'c3.1.0.0.0'); it.wear(print); it.cutRound(...cuttable(it.m)[i]); it.cutRound(...cuttable(it.m)[j]); it.wear('jets'); return it; }, right = after('jets').jets(1.8);
    for (const print of ['scrolls', 'weave']) { const it = after(print); same(right, { m: it.m, jets: () => it.jets(1.8) }, `33333, the cuts ${i} and ${j} made in the ${print}`); }
  }
});

/** A few things that somebody does, by lot: cuts, Joins, sliders, drags and turns, in the Jets or in one of the prints `kinds`. The same lot does the same. (acts: these three, and not by lot which. behind: a print that flows has no picture under the slider, and its piece is the one of before) */
function walk(it, lot, kinds, { acts = null, behind = false } = {}) {
  const { m } = it, did = [], act = {
    cut() { if (!cuttable(m).length) it.join(); const all = cuttable(m); if (all.length) it.cutRound(...all[Math.floor(lot() * all.length)]); else lot(); },
    slider() {
      const all = cutsOf(m), c = all[Math.floor(lot() * all.length)], to = 0.9 + 2.2 * lot(), turn = lot() - 0.5, n = 24; if (!c) return;
      const { len, tw = 0 } = c; for (let k = 1; k <= n; k++) { setLen(m, c.id, len + ((to - len) * k) / n, true); setTw(m, c.id, tw + ((turn - tw) * k) / n, true); refresh(m); const { kind } = it.page.print; if (isFlow(kind) && !behind) it.take(kind); it.look(); }
    },
    drag() { if (m.kind === 'H') it.go(0.5 + 1.5 * lot(), 6.28 * lot()); else pan(m, [0, 0], [3 * lot(), 3 * lot()]); },
    turn() { m.st.view = mul(m.kind === 'H' ? I : rot(3 * lot() - 1.5), m.st.view); },
  };
  for (let n = 0; n < 3; n++) { const k = Math.floor(kinds.length * lot()), x = lot(), what = acts ? acts[n] : x < 0.45 ? 'cut' : x < 0.8 ? 'slider' : x < 0.9 ? 'drag' : 'turn'; it.wear(kinds[k]); act[what](); did.push(`${what} in the ${kinds[k]}`); }
  it.wear('jets');
  return did.join(', ');
}
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];

test('however cuts, sliders, drags and turns follow each other, the jets are those of a page that never left the Jets, whatever prints were up meanwhile, and so are those of its link', (t) => {
  let walks = 0, jets = 0;
  for (const [sig, law] of LAWS) for (const seed of [7, 4007]) {
    const go = (kinds) => { const it = inJets(t, sig, law), did = walk(it, rng(seed), kinds); return { it, did }; };
    const { it, did } = go(['jets']); if (!it.fluid.getDomain()?.tc) { it.end(); continue; }             // (an assignment may ask for more copies than the piece of another shape has room for)
    const right = it.jets(), shape = encode(it.m), link = linkOf(it), says = `${sig} under ${law}, by lot ${seed} (${did})`; it.end(); walks++;
    const opened = openedAt(t, link); jets += same(right, opened, `${says}: by its link ${link}`); assert.equal(wordsOf(linkOf(opened)), wordsOf(link), `${says}: which says the same again`); opened.end();
    for (const kinds of [['weave'], ['scrolls', 'clocks', 'draw']]) { const { it: other, did: how } = go(kinds); assert.equal(encode(other.m), shape, `${says}: the same acts`); same(right, other, `${says}: ${how}`); other.end(); }
  }
  assert.ok(walks > 24 && jets > 250, `${walks} walks, ${jets} jets`);
});

test('the Waves have the seat of the Jets in the fluid\'s loop, and a piece of their own there: what is done while they are up leaves the jets what they would have had, and the page\'s link says what it says after the Swirls', (t) => {
  // (fields.js: that piece is the surface's own whatever the assignment, where the Jets\' has copies of it. After a cut it is the one of before, as the Swirls have it, and the link says where that stands: `sf`. And they are behind a slider as it is let go: a cut that follows at once is counted from the shape that the page has)
  let walks = 0, jets = 0;
  for (const [sig, law] of [['3333', 'c3.0.1.2'], ['22222', 'c2.1.0.1.0_t2.r0.0.r0.0'], ['222∞', 'c2.1.0.1'], ['2222', 'c2.1.0.0_t2.0.0.1'], ['xx', 'c2.1.0']]) for (const [seed, acts] of [[7, ['cut', 'slider', 'cut']], [4007, ['cut', 'drag', 'slider']]]) {
    const go = (kind) => { const it = inJets(t, sig, law); walk(it, rng(seed), [kind], { acts, behind: kind !== 'jets' }); return it; }, says = `${sig} under ${law}, by lot ${seed}: ${acts}`;
    const it = go('jets'), right = it.jets(), shape = encode(it.m); it.end(); walks++;
    // (said for the generators of the piece that they stand on, as under the Swirls after the same acts)
    const swirls = go('clocks'), after = wordsOf(linkOf(swirls)); swirls.wear('clocks'); const asSwirls = wordsOf(linkOf(swirls)).replace('print=clocks', 'print=fields'); swirls.end();
    const other = go('fields'); assert.equal(encode(other.m), shape, `${says}: the same acts`); jets += same(right, other, says); assert.equal(wordsOf(linkOf(other)), after, `${says}: as after the Swirls`); assert.equal(/&sf=/.test(after), sig !== 'xx', says);
    other.wear('fields'); assert.ok(other.look(), `${says}: the Waves are in its colors and times`);  assert.equal(wordsOf(linkOf(other)), asSwirls, `${says}: in the Waves`);
    const opened = openedAt(t, linkOf(other)); opened.wear('jets'); same(right, opened, `${says}: by the link of the Waves`); opened.end(); other.end();
  }
  assert.ok(walks === 10 && jets > 60, `${walks} walks, ${jets} jets`);
});

test('an offset in time that is put on beside the colours after a cut, or taken off again, leaves the jets their colours; and other colours leave them their times', (t) => {
  let seen = 0;
  for (const [sig, both, colors, times] of [['3333', 'c3.0.1.2_t3.0.2.1', 'c3.0.1.2', 't3.0.2.1'], ['22222', 'c2.0.1.1.0_t2.1.0.0.1', 'c2.0.1.1.0', 't2.1.0.0.1'], ['2222', 'c2.1.0.0_t2.0.0.1', 'c2.1.0.0', 't2.0.0.1']]) for (const pair of cuttable(makeModel(sig)).slice(0, 5)) {
    const wear = (it, law) => { tcSet({ ...tcParse(law), sig: tcSigOf(it.m) }); it.take('jets'); it.look(); assert.ok(it.fluid.getDomain().tc, `${sig} takes ${law}`); return it.jets(); }, only = (jets, ...what) => jets.map((j) => ({ key: j.key, p: j.p, a: j.a, c: what.includes('c') ? j.c : 0, t: what.includes('t') ? j.t : 0, b: what.includes('t') && j.b }));
    // (after a cut the offsets are those of the new generators: the law is said as the page has it then)
    const it = inJets(t, sig, both); it.cutRound(...pair); const law = it.says(), says = `${sig}, cut about ${JSON.stringify(pair)}: ${law}`, halves = { c: law.split('_t')[0], t: 't' + law.split('_t')[1] }; it.end();
    const from = (first) => { const q = inJets(t, sig, first); q.cutRound(...pair); return q; };
    for (const [first, half] of [[colors, 'c'], [times, 't']]) {
      const q = from(first), had = q.jets(); assert.equal(q.says(), halves[half], says);
      const put = wear(q, law), kept = apart(only(had, half), only(put, half), kindOf(sig)); assert.deepEqual([kept.other, kept.gone], [0, 0], `${says}: the other half put on beside ${halves[half]} changes ${kept.other} of ${kept.n}`); seen += kept.n;
      const off = apart(had, wear(q, halves[half]), kindOf(sig)); assert.equal(off.other, 0, `${says}: and taken off again, ${off.other}`);
    }
  }
  assert.ok(seen > 100, `${seen} jets`);
});

test('under the Clocks too the half that nobody touched stays with the jets, however often the other one is changed, and the address says it at each step; also in a page that was opened in the Clocks', (t) => {
  // (the jets are told as they are laid, and at a cut. Of an assignment that was put on under the Clocks nobody had told them: its address said nothing of them, and the next one did not know them)
  const only = (jets) => jets.map(({ key, p, a, c }) => ({ key, p, a, c, t: 0, b: false })); let seen = 0;
  for (const [sig, law, m] of [['3333', 'c3.0.1.2', 3], ['22222', 'c2.0.1.1.0', 2], ['2222', 'c2.0.1.1', 2]]) for (const pair of cuttable(makeModel(sig)).slice(0, 4)) {
    // (the offsets of the k-th generator that takes one, in the generators that there are now)
    const timesOn = (base, k) => { const n = tcGroup(base).std.length, rows = tcRows(base, 0), open = Array.from({ length: n }, (_, g) => g).filter((g) => offsetsOpen(rows, n, m, g).length > 1); return `t${m}.${offsetsWith(rows, new Array(n).fill(0), m, open[k % open.length], 1).join('.')}`; };
    const put = (it, k) => { const times = timesOn(it.piece(), k); tcSet({ ...tcParse(`${it.says().split('_t')[0]}_${times}`), sig: tcSigOf(it.m) }); assert.ok(it.look(), `${sig} takes ${times}`); return linkOf(it); };
    const first = inJets(t, sig, law); first.cutRound(...pair); const was = only(first.jets()), link = linkOf(first).replace('print=jets', 'print=clocks'), says = `${sig} cut about ${JSON.stringify(pair)}`;
    const has = (it, how) => { it.wear('jets'); const c = apart(was, only(it.jets()), kindOf(sig)); assert.deepEqual([c.other, c.gone], [0, 0], `${says}, ${how}: ${c.other} of ${c.n} have another colour`); seen += c.n; it.end(); };
    const pressed = (it) => { it.wear('clocks'); return [put(it, 0), put(it, 1)]; };
    const links = pressed(first); has(first, 'two presses'); const other = openedAt(t, link); links.push(...pressed(other)); has(other, 'two presses in the page of its link');
    links.forEach((by, k) => has(openedAt(t, by), `by its link after press ${k + 1}: ${by}`));
    // (on a surface that nobody has cut the address says nothing of them, as it does in the Jets)
    const plain = inJets(t, sig, law); for (const by of pressed(plain)) assert.doesNotMatch(by, /each=/, sig); plain.end();
  }
  assert.ok(seen > 60, `${seen} jets`);
});

test('the address is asked for again as the fluid\'s piece comes to a slider\'s last shape: what was written before that has the word of a step before, and the jets of its link had other colours', (t) => {
  // (a hyperbolic piece follows a slider once in nine or ten pictures, slider-pace.js, and an address is written a quarter of a second after the last step: of 433 strokes by lot 13 had another word then, six of them with other jets by the link)
  const it = inJets(t, '222∞', 'c2.1.0.1'), { m } = it; it.cutRound({ f: 0 }, { f: 1 }); const [{ id, len }] = cutsOf(m), go = (to) => { setLen(m, id, to, true); refresh(m); };
  for (let k = 1; k <= 6; k++) { go(len + ((3.17 - len) * k) / 6); it.take('jets'); it.look(); }
  go(3.53); const early = linkOf(it), law = it.says(); it.take('jets'); it.look(); const jets = it.jets(), late = linkOf(it), kind = kindOf('222∞');
  assert.equal(it.says(), law, 'the offsets are the same in the new generators: nothing else asks for the address'); assert.doesNotMatch(early, /each=/); assert.match(late, /each=c01/); it.end();
  assert.ok(apart(jets, openedAt(t, early).jets(), kind).other > 3); same(jets, openedAt(t, late), 'by the address that is written then');
  // (the page's own fluid, page-fluid.js)
  const other = inJets(t, '222∞', 'c2.1.0.1'), canvas = fakeCanvas({ without: ['width', 'height', 'style', 'getContext', 'addEventListener', 'remove'] }), silent = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => {}) }); let asked = 0;
  other.cutRound({ f: 0 }, { f: 1 });
  const parts = { url: { touch: () => { asked++; } }, printMenu: silent(), disc: silent({ rect: () => ({ width: 800, height: 600 }), paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }), layout: { patternNeeded: () => true }, play: { isPrintPaused: () => false }, pacer: { getConfig: () => ({ shutter: 0 }) }, theme: { isDark: () => true } };
  const fluid = createPageFluid({ page: other.page, ask: { renderChart: () => 'disc' }, parts, dom: { $: (name) => (name === 'c2' ? canvas : null), stage2: null } }), lay = () => { fluid.ensureDomain(true, null, { force: true }); return asked; };
  assert.equal(lay(), 1); assert.ok(fluid.getDomain().tc); assert.equal(lay(), 1, 'the same piece'); setLen(other.m, id, 3, true); refresh(other.m); assert.equal(lay(), 2, 'another shape');
});

test('Start over gives the jets the colours and the times of the beginning again, after any cuts and sliders', (t) => {
  for (const [sig, law] of LAWS) {
    const it = inJets(t, sig, law), { m, page } = it, first = it.jets(), words = wordsOf(linkOf(it));
    walk(it, rng(4007), ['jets']);
    // (page-load.js: another state, and the scrolls stand where the surface puts them)
    Object.assign(m, makeModel(sigOf(m))); page.print.scrollFrame = null; it.take('jets');
    same(first, it, `${sig} under ${law}`); assert.equal(wordsOf(linkOf(it)), words, `${sig} under ${law}`); it.end();
  }
});

/** What the jets of the first copy of the piece have, one after the other. */
const atHome = (m, d) => buildJets(m, d).jets.filter((j) => j.tcv === 0).map((j) => `${j.tcc} ${j.tct}${j.tcr ? ' back' : ''}`);

test('a page that nobody has cut or slid has no word for its jets, and an address without one opens as it always did: in the first colour and at the first moment on the first copy, after a cut too', (t) => {
  for (const [sig, law] of LAWS) {
    const it = inJets(t, sig, law); assert.doesNotMatch(linkOf(it), /each=/, sig);
    const [pair] = cuttable(it.m), plain = (q, says) => { const { m } = q, d = q.fluid.getDomain(), beside = d.tc.mirrors.length; if (!beside) assert.ok(atHome(m, d).every((x) => x === '0 0'), `${says}: ${atHome(m, d)}`); assert.doesNotMatch(linkOf(q), /each=/, says); };
    plain(it, sig); if (!pair) continue;
    it.cutRound(...pair); const link = linkOf(it); plain(openedAt(t, link.replace(/&each=[^&]*/, '')), `${sig}, by a link of before, ${link}`);
  }
});

test('the word says the colours, a digit for each jet, and the times, with an r where the round runs backwards; what is 0 at the end goes without saying, and what is no such word is not read', (t) => {
  const it = inJets(t, '22222', 'c2.0.1.1.0_t2.1.0.0.1'), { m } = it, d = it.fluid.getDomain(), n = atHome(m, d).length, law = it.says(), readsAs = (word) => { const link = `k=22222&print=jets&tc=${law}${word && `&each=${word}`}`, q = openedAt(t, link), its = atHome(q.m, q.fluid.getDomain()), said = /each=([^&]*)/.exec(linkOf(q))?.[1] ?? ''; return { its, said }; };
  assert.equal(n, 5);
  const plain = readsAs(''), first = readsAs('c0'); assert.deepEqual([plain.its, plain.said], [new Array(n).fill('0 0'), '']);
  // (it is told on the copies that are the features' own, and a page that nobody has touched has its first colour on another: what that one has goes without saying too)
  let same = 0;
  for (const word of ['c0', 'c01', 'c01101', 't001', 'c1_tr0', 'c011_t0r11', 'tr1r1r1r1r1']) { const { its, said } = readsAs(word), as = String(its) === String(plain.its); assert.equal(said, as ? '' : word); same += as; assert.equal(its.length, n); }
  assert.ok(same <= 1, `${same} of the words say one thing`);
  // (each jet by itself: its colour is not its neighbour's)
  assert.equal(readsAs('c0001').its.filter((x, i) => x !== first.its[i]).length, 1, 'one jet has the other colour');
  for (const [word, as] of [['c11100', 'c111'], ['c10_t0', 'c1'], ['c0100_t0100', 'c01_t01'], ['c17', 'c11'], ['t00b', 't001']]) assert.equal(readsAs(word).said, as, word);
  const read = (word) => lookOf(`#k=22222&print=jets&tc=${law}&each=${encodeURIComponent(word)}`, decode('k=22222'), { prints: ['jets'], eye0: {}, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' }).each;
  for (const word of ['c012', 't0r1b', 'c0_t0']) assert.equal(read(word), word);
  for (const word of ['', 'c', 't', 'c8', 'tr', 'trr1', 'c0_', '_t0', 'c0t0', 't0_c0', 'c0_c0', 'x0', 'c0 1', 'c0&play=1', `c${'0'.repeat(100)}`]) assert.equal(read(word), '', word);
});

test('the copy of a feature that its jets are told on is an image of it, on every surface that takes an assignment, whatever its shape and wherever the view stands', (t) => {
  t.after(() => { tcClear(); tcSetLiveTest(null); });
  tcSetRetryMs(0); tcSetLiveTest(null);
  let laws = 0, jets = 0; const lot = rng(5), off = [], without = new Set();
  for (const sig of [...new Set([...FAMOUS.entries.map((e) => e.sig || e.ascii), ...LAWS.map(([sig]) => sig), '222222', 'o2222', '*2223', '2*2*', '**22', 'ooo', '22x', '22*'])]) {
    let m, base; try { m = makeModel(sig); } catch { continue; }
    tcClear(); if (m.kind === 'B' || !(base = baseFluidDomain(m)) || !tcGroup(base)) continue;
    const k = tcGroup(base).std.length, rows = tcRows(base, 0), law = [2, 3].flatMap((n) => Array.from({ length: k }, (_, i) => (offsetsOpen(rows, k, n, i).length > 1 ? { n, col: offsetsWith(rows, new Array(k).fill(0), n, i, 1) } : null))).find(Boolean);
    if (!law) continue;
    tcSet({ sig: tcSigOf(m), set: 0, generic: false, perms: [], m: 1, time: [], rev: [], ...law }); laws++;
    for (let shape = 0; shape < 2; shape++) {
      if (shape) { for (const c of cutsOf(m)) { setLen(m, c.id, 0.9 + 2 * lot()); if (c.tw !== undefined) setTw(m, c.id, lot() - 0.5); } refresh(m); }
      if (m.kind === 'H') { const a = 6.28 * lot(); for (let s = 0; s < 6; s++) { shift(m, mul(mul(rot(a), tx(0.35 * lot())), rot(-a))); if (!m.st.elementary && !(rootAt(m)[2] < ROOT_NEAR)) settle(m); } } else if (m.kind === 'E') pan(m, [0, 0], [3 * lot(), 3 * lot()]);
      const piece = baseFluidDomain(m), plan = tcPlanOn(m, piece); if (!plan) continue;
      for (const { id, way } of jetNozzles(m, piece, null, plan.tc)) {
        if (!way) { if (cutsOf(m).length && !m.st.elementary) without.add(sig); continue; }
        const by = matDiff(tcLocate(plan.tc, apply3(way, plan.tc.p0)).g, way) / Math.max(1, Math.abs(way[8])); jets++;
        if (!(by < 1e-3)) off.push(`${sig}, ${id}, by ${by.toExponential(1)}`);
      }
    }
  }
  assert.deepEqual(off, []); assert.deepEqual([...without], [], 'a surface with a slider has one for each');
  assert.ok(laws > 100 && jets > 500, `${laws} surfaces, ${jets} jets`);
});
