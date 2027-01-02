// When the page's address is written (src/page-url.js): never while a hand, a wheel or a run moves a picture, in any
// pane, and within a third of a second of its rest. An address written in the middle of a motion is paid for by the
// motion: on his M5 an extension that follows the address read the whole document again at each one, 20 to 45 ms of a
// scroll's pictures, up to ten times in five seconds (the telemetry of 12 to 23 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPageState } from '../src/page-state.js';
import { createPageUrl } from '../src/page-url.js';
import { decode, doCut, encode, piecesOf, cutsOf, refresh, setLen } from '../src/model.js';
import { offsetsOpen, offsetsWith } from '../src/tc-group.js';
import { tcEachAsked, tcGens, tcRows, tcStandOn } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { baseFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { EQUATIONS } from '../src/fields.js';
import { createPlayRig } from './support/play-rig.js';
import { createPageAsk } from '../src/page-ask.js';
import { createPagePlay } from '../src/page-play.js';
import { patternUnder } from './_pattern-hand.js';

/** The first and the last equation of the Waves, as they come (src/fields.js). */
const [FIRST, LAST] = [EQUATIONS[0], EQUATIONS.at(-1)].map(({ id, shape }) => ({ equation: id, size: 1, shape: shape.value }));
/** Anything the page may be asked, answered with nothing. */
const nothing = () => new Proxy(() => null, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : nothing()), apply: () => null });

/** A page on 246 with its parts silent, a clock of its own, and every address that it writes. */
function pageAt(run) {
  let T = 1000, id = 0;
  const due = new Map(), was = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, now: performance.now, history: globalThis.history, location: globalThis.location };
  let puts = 0;
  const written = [], told = [], says = { hand: false, disc: false, wheel: false, surface: true, unfolds: null, fig: '', nozzle: 1, field: FIRST };
  globalThis.setTimeout = (f, ms) => { due.set(++id, { f, at: T + ms }); return id; };
  globalThis.clearTimeout = (k) => due.delete(k);
  performance.now = () => T;
  globalThis.location = { hash: '#k=246' };
  globalThis.history = { replaceState: (_, __, a) => { written.push({ at: T, hash: a }); globalThis.location.hash = encodeURI(a); } };
  try {
    const page = createPageState();
    page.view.m = decode('k=246');
    const parts = {
      cuts: { ensureLayoutFresh() { puts++; } }, about: { about: null }, body: { isScissors: () => false, copyWord: () => says.fig },
      layout: { shown3: () => says.surface, defaultTabOf: () => 'pattern' },
      stage: { wheeling: () => says.wheel, view: { az: -0.32, el: 0.2, zoom: 1, roll: 0 } },
      disc: { hasHand: () => says.hand, moving: () => says.disc, placed: () => ({ off: [0, 0], deep: null }), RpxBase: () => 300 },
      meters: { getSkipLog: () => ({ onAddressChange: (h) => told.push(h) }) },
      fluid: { getJetsLook: () => null, getNozzle: () => says.nozzle, wellOverride: () => null, getJetStyle: () => null, getWaveInks: () => null, getFieldLook: () => says.field, getWaveTime: () => 0 },
      printMenu: { getViscosity: () => null }, surfaceViews: { addressId: () => '' },
      guests: { guestKinds: { kind: () => 'unf' }, zipNow: () => null, unfNow: () => says.unfolds }, openHand: { part: () => null, asOpened: () => null }, loop: { torusPrint: { sideWord: () => '' } }, timeColor: { planNow: () => null },
      play: { getPath: () => ({ kind: 'line', dir: 0 }), pathTold: () => ({ kind: 'line', dir: 0 }), isOn: () => false, isPrintPaused: () => false },
      places: { keptPlace: () => null }, copies: nothing(), theme: { word: () => '' },
    };
    const viewOf = () => ({ orders: page.view.m.st.orders, pieces: piecesOf(page.view.m), cuts: cutsOf(page.view.m) });
    const ask = { viewOf, activeSphereChart: () => 'globe', activeEuclidChart: () => 'plane', marksOn: () => true, marksDefault: () => true };
    const url = createPageUrl({ page, ask, parts, dom: { framed: false } });
    /** The clock goes on by `ms`, a sixtieth of a second at a time, with `each` in every frame. */
    const go = (ms, each = () => {}) => {
      for (const end = T + ms; T < end;) {
        T = Math.min(end, T + 1000 / 60);
        for (const [k, t] of [...due]) if (t.at <= T) { due.delete(k); t.f(); }
        each();
      }
    };
    /** Something on the screen changes, as a hand changes it: a step of the zoom. */
    const change = () => { page.view.patZoom *= 1.001; };
    url.address();
    written.length = told.length = 0;
    return run({ page, url, says, written, told, go, change, waiting: () => due.size, made: () => puts });   // (`made`: how often an address has been put together)
  } finally {
    globalThis.setTimeout = was.setTimeout; globalThis.clearTimeout = was.clearTimeout; performance.now = was.now;
    for (const k of ['history', 'location']) if (was[k] === undefined) delete globalThis[k]; else globalThis[k] = was[k];
  }
}

// (each step wrote one until Fri 1 Jan 2027, 106 in three seconds, while the picture moved under Play. WebKit takes a hundred in ten seconds and refuses the rest, tried in the mini's own: the bar stayed at a pace that the slider had gone past)
test('under the slider of Play\'s pace the address waits for the hand to rest while Play goes, and then there is one; at rest it is told at once', () => pageAt(({ url, written, go, change }) => {
  const { ctrl } = createPlayRig('246', { deps: { address: url.address, touchAddress: url.touch } });
  let k = 0;
  const step = () => { change(); assert.equal(ctrl.setPath({ ...ctrl.getPath(), rate: 1 + (++k % 30) / 20 }), true); };
  ctrl.goOn(true); go(600); written.length = 0;
  go(3000, step); assert.equal(written.length, 0, 'three seconds of the slider');
  go(400); assert.equal(written.length, 1); assert.equal(written[0].hash, '#' + url.fullAddress());
  ctrl.goOn(false); go(600); written.length = 0;
  step(); assert.equal(written.length, 1);
}));

test('and the page\'s own Play asks for it so', () => {
  const S = patternUnder('3333', { plays: true }), asked = [], url = { address: () => asked.push('now'), touch: () => asked.push('once the hand rests') };
  const play = createPagePlay({ page: S.page, ask: createPageAsk(S.page, { fluidHasPiece: () => false }), parts: { ...S.parts, url }, dom: { $: () => null, still: false } });
  play.setPath({ rate: 2, dir: null }); assert.deepEqual(asked, ['now']);
  play.goOn(true); asked.length = 0; play.setPath({ rate: 3, dir: null }); assert.deepEqual(asked, ['once the hand rests']);
  play.stopPlay(); asked.length = 0; play.setPath({ rate: 4, dir: null }); assert.deepEqual(asked, ['now']);
});

test('a turn of the Surface writes no address until the figure rests, and then one', () => pageAt(({ page, url, says, written, told, go, change }) => {
  const from = page.layout.addrLast;
  says.wheel = true;
  go(5000, () => { change(); url.touch(); });
  assert.equal(written.length, 0, 'five seconds of a turn');
  go(700);                                                              // (the hand holds still, and the figure is said to move yet)
  assert.equal(written.length, 0, 'while it runs on');
  says.wheel = false;
  go(500);
  assert.equal(written.length, 1);
  assert.equal(written[0].hash, '#' + url.fullAddress());
  assert.deepEqual(told, ['#' + from], 'the telemetry is told once, and what the address was');
}));

test('what a hand has done with the open tile waits for the end of the play that goes on under it', () => pageAt(({ url, says, written, go }) => {
  // (as the picture came back for the fold an address was written in the middle of that: Fri 25 Dec 2026)
  let at = 0.62, plays = true;
  says.unfolds = { posAnew: () => at, busy: () => plays };
  url.touch();
  go(1500, () => { at -= 0.004; });
  assert.equal(written.length, 0, 'while it folds up');
  plays = false;
  go(400);
  assert.equal(written.length, 1);
  assert.match(written[0].hash, /&unf=/);
}));

test('with the Surface out of sight nobody asks whether it turns', () => pageAt(({ url, says, written, go, change }) => {
  says.wheel = true; says.surface = false;
  change(); url.touch();
  go(400);
  assert.equal(written.length, 1);
}));

test('the pauses between the strokes of a scroll are no rest', () => pageAt(({ url, says, written, go, change }) => {
  for (let stroke = 0; stroke < 8; stroke++) {
    says.disc = true;
    go(420, change);
    says.disc = false;
    url.touch();                                                        // (page-disc.js, onPanEnd)
    go(200);
  }
  assert.equal(written.length, 0, 'eight strokes, a fifth of a second apart');
  go(200);
  assert.equal(written.length, 1);
  assert.equal(written[0].hash, '#' + url.fullAddress());
}));

test('a finger that rests on the pattern holds the address back, as it did', () => pageAt(({ url, says, written, go, change }) => {
  says.hand = true; change(); url.touch();
  go(3000);
  assert.equal(written.length, 0);
  says.hand = false;
  go(600);
  assert.equal(written.length, 1);
}));

test('a slider under the hand: the address has its value a moment after its last step, held or not', () => pageAt(({ url, written, go, change }) => {
  go(1500, () => { change(); url.touch(); });
  assert.equal(written.length, 0);
  go(350);
  assert.equal(written.length, 1);
  assert.equal(written[0].hash, '#' + url.fullAddress());
}));

test('a choice is written at once where the pattern rests, and once it does where it moves', () => pageAt(({ url, says, written, go, change, waiting }) => {
  change(); url.address();
  assert.equal(written.length, 1);
  assert.equal(waiting(), 0);
  says.disc = true; change(); url.address();
  go(1000);
  assert.equal(written.length, 1);
  says.disc = false;
  go(300);
  assert.equal(written.length, 2);
  go(5000);
  assert.equal(written.length, 2, 'and nothing more');
  assert.equal(waiting(), 0);
}));

test('an address typed while a change waits to be written is not written over', () => pageAt(({ url, says, written, go, change, waiting }) => {
  says.disc = true; change(); url.touch();
  go(400);
  says.disc = false;
  globalThis.location.hash = '#k=333';                                  // (typed: its hashchange comes a task later, and this page's timer may come before)
  url.flush();
  assert.equal(written.length, 0, 'what waited gives way');
  assert.equal(globalThis.location.hash, '#k=333');
  assert.equal(url.waits(), true);
  go(400);                                                              // (nobody answered it, so the bar says again what is on the screen)
  assert.equal(written.length, 1);
  assert.equal(written[0].hash, '#' + url.fullAddress());
  go(5000);
  assert.equal(written.length, 1);
  assert.equal(waiting(), 0);
}));

test('left in the middle of a motion, or its address read then: it is written now, and nothing waits after', () => pageAt(({ url, says, written, go, change }) => {
  says.disc = says.wheel = true; change(); url.touch();
  assert.equal(url.waits(), true);
  url.flush();
  assert.equal(written.length, 1);
  assert.equal(written[0].hash, '#' + url.fullAddress());
  assert.equal(url.waits(), false);
  says.disc = says.wheel = false;
  go(2000);
  assert.equal(written.length, 1);
}));

test('the telemetry is told the address of what is on the screen, written or not yet', () => pageAt(({ page, url, says, go, change }) => {
  assert.equal(url.addressNow(), page.layout.addrLast);
  says.wheel = true; change(); url.touch();
  assert.notEqual(url.addressNow(), page.layout.addrLast);
  assert.equal(url.addressNow(), url.fullAddress());
  says.wheel = false; go(600);
  assert.equal(url.addressNow(), page.layout.addrLast);
}));

test('asked at every step of a slider or a pinch, the address is put together four times a second at most, and at once after a choice', () => pageAt(({ page, url, says, go, change, made }) => {
  let steps = 0;
  says.disc = true; change(); url.touch();
  const from = made();
  go(2000, () => { change(); url.touch(); steps++; assert.equal(url.addressNow(), url.addressNow()); });
  const puts = made() - from;
  assert.ok(steps >= 119 && puts >= 7 && puts <= 9, `${steps} steps, put together ${puts} times`);
  change(); url.address();                                              // (a print, a chart, a cut: chosen in the middle of the motion)
  assert.equal(url.addressNow(), url.fullAddress());
  change(); page.view.m = decode('k=333');                              // (another surface is on the screen, and its own choice has not come yet)
  assert.equal(url.addressNow(), url.fullAddress());
}));

test('the telemetry\'s question does not have a slider\'s figure made before its time', () => pageAt(({ page, url, written, go, change }) => {
  change(); url.touch();
  page.figure.layoutStale = true;
  const last = page.layout.addrLast;
  assert.equal(url.addressNow(), last);
  assert.equal(written.length, 0);
  page.figure.layoutStale = false;
  assert.notEqual(url.addressNow(), last);
  go(600);
  assert.equal(url.addressNow(), page.layout.addrLast);
}));

test('the address says how large the Jets\' nozzles are where that is not as they open, and under the Jets alone', () => pageAt(({ page, url, says }) => {
  const said = (kind, size) => { page.print.kind = kind; says.nozzle = size; return new URLSearchParams(url.fullAddress()).get('nozzle'); };
  assert.deepEqual([0.1, 0.2, 0.8, 0.95, 1].map((size) => said('jets', size)), ['0.1', '0.2', null, '0.95', '1']);
  assert.deepEqual(['fluid', 'waves', 'clocks', 'weave'].map((kind) => said(kind, 0.2)), [null, null, null, null]);
}));

test('the address says which equation the Waves run by, how large they are and what is that equation\'s own, each where it is not as the page opens, and under the Waves alone', () => pageAt(({ page, url, says }) => {
  const said = (kind, field) => { page.print.kind = kind; says.field = field; const q = new URLSearchParams(url.fullAddress()); return ['eq', 'size', 'shape'].map((word) => q.get(word)); };
  const { min } = EQUATIONS.at(-1).shape;
  assert.deepEqual(said('fields', FIRST), [null, null, null]);
  assert.deepEqual(said('fields', { ...LAST, size: 0.6 }), [LAST.equation, '0.6', null]);
  assert.deepEqual(said('fields', { ...LAST, shape: min }), [LAST.equation, null, String(min)]);
  for (const kind of ['jets', 'waves', 'clocks', 'weave']) assert.deepEqual(said(kind, { ...LAST, size: 0.6, shape: min }), [null, null, null], kind);
}));

test('the address says how 2222 lies after its cuts where nothing else does, under a print that shows no "Time + Color" too; and nothing where it lies as anybody would guess, or a slide aside', () => pageAt(({ page, url }) => {
  // (until Sat 26 Dec 2026 only beside an assignment: in the page of the link the names on its points stood on their heads, and after a second cut the bands went round it another way)
  const said = (copy) => { page.view.m = decode('k=2222&e=01.32_2_0_1'); if (copy) tcStandOn(page.view.m.st, copy); return /copy=([^&]*)/.exec(url.fullAddress())?.[1] ?? ''; };
  assert.deepEqual(['', '-1_0_0_-1_0_1', '1_0_0_1_1_0', '-1_0_0_-1_1_1'].map(said), ['', '-1_0_0_-1_0_1', '', '-1_0_0_-1_1_1']);
}));

test('the address says what each jet has and on which copy of the pattern the cut shape lies, beside the assignment that they have it of, where the surface does not open so by itself; and no print without colours says either', () => pageAt(({ page, url, says }) => {
  // (after a cut the page alone knew: test/jets-keep.test.js)
  page.view.m = decode('k=3333'); tcSet({ ...tcParse('c3.0.1.2'), sig: tcSigOf(page.view.m) });
  try {
    const said = (kind, word) => { page.print.kind = kind; tcEachAsked(word); return /tc=[^&]*(?:&each=[^&]*)?(?:&fig=[^&]*)?/.exec(url.fullAddress())?.[0] ?? ''; };
    assert.equal(said('jets', 'c012'), 'tc=c3.0.1.2&each=c012');
    for (const kind of ['fields', 'scrolls', 'clocks', 'draw']) assert.equal(said(kind, 'c012'), 'tc=c3.0.1.2&each=c012', kind);
    assert.equal(said('jets', ''), 'tc=c3.0.1.2'); assert.equal(said('weave', 'c012'), '');
    says.fig = '1.2.0_0'; assert.equal(said('scrolls', ''), 'tc=c3.0.1.2&fig=1.2.0_0'); assert.equal(said('weave', 'c012'), '');
  } finally { tcClear(); }
}));

test('beside an assignment the address has each Length and Twist to the last digit, and else to five decimals; and one that the surface opens with has five, for it is read as that one', () => pageAt(({ page, url }) => {
  // (the offsets are said in the generators of the surface's piece, and of two that go equally far the digits may say which is the first. Until Mon 28 Dec 2026 the page of a link of `ooo`, cut round two ends of its handles, had eight generators for
  // nine offsets, and showed no colours at all; since Tue 29 Dec, tc-walls.js, it has as many by five decimals too)
  const m = (page.view.m = decode('k=ooo')), ends = piecesOf(m).find((p) => p.ends.length > 3).ends, cut = [ends[0], ends[2]]; doCut(m, ...cut); page.print.kind = 'jets';
  const gens = (n) => tcGens(baseFluidDomain(n)).length, read = () => decode(url.fullAddress()), k = gens(m), rows = tcRows(baseFluidDomain(m), 0), i = Array.from({ length: k }, (_, g) => g).find((g) => offsetsOpen(rows, k, 2, g).length > 1);
  assert.notDeepEqual(cutsOf(read()).map(({ len }) => len), cutsOf(m).map(({ len }) => len), 'without colours it has five decimals'); assert.equal(gens(read()), k, 'and as many generators');
  tcSet({ ...tcParse(`c2.${offsetsWith(rows, new Array(k).fill(0), 2, i, 1).join('.')}`), sig: tcSigOf(m) });
  try {
    const lengths = (n) => cutsOf(n).map(({ len, tw }) => [len, tw]);
    assert.deepEqual(lengths(read()), lengths(m)); assert.equal(gens(read()), k);
    // (of a half a cut leaves a hair more: 0.5000000000000142. That was cut back to the half in the page of the link, and on oo22 the offsets were another map there)
    const said = (tw) => cutsOf(decode(encode(m, true).replaceAll(`_${cutsOf(m).at(-1).tw}_`, `_${tw}_`))).at(-1).tw; assert.deepEqual(['0.5000000000000142', '-0.5000000000000142', '0.7', '-3'].map(said), [0.5000000000000142, -0.5000000000000142, 0.5, -0.5]);
    page.print.kind = 'weave'; assert.match(url.fullAddress(), /&c=(?:-?\d+(?:\.\d{1,5})?_?|[a-z]\d|\/)+&/, 'a print that shows none');
    // (as they open, and slid: 3333 opens at a Length of 2.633915793849634, and the square torus at 1.4142135623730951)
    for (const [sig, law, short] of [['3333', 'c3.0.1.2', /&c=2\.63392_0_0&/], ['o', 'c2.1.0', /&e=1\.41421_0&/], ['*2222', 'c2.1.0.0.0', /&e=\d(\.\d{1,5})?&/], ['ooo', 'c2.1.0.0.0.0.0.0', /&c=(?:-?\d+(?:\.\d{1,5})?_?|[a-z]\d|\/)+&/]]) {
      const n = (page.view.m = decode(`k=${sig}`)), its = ({ euclid, st }) => (euclid ? [st] : Object.values(st.cuts)).map(({ len, tw }) => [len, tw]); page.print.kind = 'scrolls'; tcSet({ ...tcParse(law), sig: tcSigOf(n) });
      assert.match(url.fullAddress(), short, sig); assert.deepEqual(its(read()), its(n), `${sig}, as it opens`);
      setLen(n, 1, Math.cbrt(1.3) * its(n)[0][0]); refresh(n); assert.match(url.fullAddress(), /[ce]=\d\.\d{9,}/, `${sig}, slid`); assert.deepEqual(its(read()), its(n), `${sig}, slid`);
    }
  } finally { tcClear(); }
}));

test('the page\'s script takes its own element out of the document before it does anything else', () => {
  const page = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  assert.match(page, /<script>document\.currentScript\?\.remove\(\);\/\*__INLINE_JS__\*\/<\/script>/);
});
