// A hand on what Unfold has laid open, in the address (`hand=`: src/open-hand.js, handToken and handOf; src/page-address.js; src/page-open-hand.js, put and part). Asked on Thu 24 Dec 2026, 22:32, whether a
// drag there should slide the picture he said "Slide it", and a link reopens what he saw (DESIGN_PRINCIPLES.md, 5). Until then the address had the Pattern as it stood after the hand, and the opening went by that
// as if there had been none: the tile lay elsewhere, and was another copy of it more often than not.
import test from 'node:test';
import assert from 'node:assert/strict';

import { between, handOf, handToken } from '../src/open-hand.js';
import { I3, PLANES, apply, det, mul } from '../src/three-planes.js';
import { dist, inv, rot, tx } from '../src/hyp.js';
import { quatToMat3 } from '../src/sphere.js';
import { openingZ } from '../src/sphere-chart.js';
import { ROOT_NEAR, cutsOf, decode, encode, makeModel, nameView, piecesOf, placed, refreshView, rootAt, setLen, settle, viewToken } from '../src/model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { build } from '../src/figure-layout.js';
import { createPageState } from '../src/page-state.js';
import { createPageCamera, stridesOf } from '../src/page-camera.js';
import { createPageOpenHand } from '../src/page-open-hand.js';
import { createTorusPrint } from '../src/torus-print.js';
import { createDisc } from '../src/disc.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { makeOpen, openShape } from '../src/open-unfold.js';
import { printFrame, printedUnfold } from '../src/printed-unfold.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcCopyWord, tcStandOn, tcStanding } from '../src/tc-kernel.js';
import { foldPoint } from '../src/fluid-domain-fold.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { whole } from '../src/in-steps.js';
import { density } from '../src/browser.js';
import { fakeCanvas, swapGlobals } from './_dom.js';

const KAPPA = { H: 1, E: 0, S: -1 }, STILL = Object.freeze({ zoom: 1, off: [0, 0] });
/** Numbers that are the same at every run. */
const spread = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const flat = (a, x, y) => [Math.cos(a), -Math.sin(a), x, Math.sin(a), Math.cos(a), y, 0, 0, 1], far = (way, d, turn) => mul(mul(rot(way), tx(d)), rot(turn));
/** How far apart two motions have what lies round the middle of the picture after them, in the plane's own unit. */
const apart = (kappa, M, N) => Math.max(...[[0, 0], [0.4, 0.1], [-0.2, 0.5], [0.1, -0.6]].map(([x, y]) => { const p = PLANES[kappa].lift(x, y), Mi = PLANES[kappa].inv(M), Ni = PLANES[kappa].inv(N); return PLANES[kappa].dist(apply(Mi, p), apply(Ni, p)); }));
/** The part that a page has which was opened by these words. */
const partOf = ({ by, zoom, off }, { zoom: z, off: o } = STILL) => ({ by, zoom: z, off: o, now: zoom === null ? { zoom: z, off: o } : { zoom, off } });

test('what a hand has done comes back from its words, on the three planes, and is told in the same words again', () => {
  const go = spread(11), any = (r) => r * (2 * go() - 1);
  for (let k = 0; k < 600; k++) {
    const kappa = [1, 0, -1][k % 3], by = kappa > 0 ? far(any(3.1), 9 * go() ** 3, any(3.1)) : kappa ? quatToMat3([any(1), any(1), any(1), k % 2 ? any(1) : any(1e-5)]) : flat(any(3.1), any(40), any(40));
    const stood = { zoom: 0.5 + go(), off: [any(1), any(1)] }, nearer = k % 4 > 1, part = { by, ...stood, now: nearer ? { zoom: 6 * go() + 0.4, off: [any(2), any(2)] } : stood };
    const words = handToken(part, kappa), back = handOf(words, kappa);
    assert.match(words, /^[-\d._e]+$/, 'nothing that an address would have to escape');
    assert.equal(words.split('_').length, (kappa < 0 ? 4 : 3) + (nearer ? 3 : 0), words);
    assert.ok(det(back.by) > 0 && apart(kappa, by, back.by) < 1e-5, `${words}: ${apart(kappa, by, back.by)} apart`);
    if (nearer) assert.ok(Math.abs(back.zoom - part.now.zoom) < 1e-7 && back.off.every((v, i) => Math.abs(v - part.now.off[i]) < 1e-7), words); else assert.deepEqual([back.zoom, back.off], [null, null]);
    assert.equal(handToken(partOf(back, stood), kappa), words, 'the same words again');
  }
});

test('half a turn and next to none are told in one way, and come back as they are', () => {
  for (const e of [0, 1e-12, -1e-12, 4e-11, -4e-11, 4e-8, -4e-8, 1e-6]) for (const a of [Math.PI + e, -Math.PI + e, e]) {
    for (const [kappa, by] of [[0, flat(a, 1, -2)], [0, flat(a, 0, 0)], [1, far(a, 1.2, 0.3)], [1, far(0.3, 1.2, a)], [1, far(a, e, a)], [-1, quatToMat3([Math.sin(a / 2), 0, 0, Math.cos(a / 2)])], [-1, quatToMat3([0.6, -0.8, e, e])]]) {
      const words = handToken({ by, ...STILL, now: STILL }, kappa);
      if (!words) { assert.ok(apart(kappa, by, I3) < 1e-6, `${a}: not told, and it is ${apart(kappa, by, I3)}`); continue; }
      const back = handOf(words, kappa);
      assert.ok(apart(kappa, by, back.by) < 1e-6, words);
      assert.equal(handToken(partOf(back), kappa), words, `${kappa}, ${a}`);
    }
  }
});

test('no more is said than the hand has done, and nothing where that has come to nothing', () => {
  for (const kappa of [1, 0, -1]) {
    assert.equal(handToken(null, kappa), '');
    assert.equal(handToken({ by: I3, ...STILL, now: STILL }, kappa), '');
    assert.equal(handToken({ by: I3, zoom: 2, off: [0.1, 0.2], now: { zoom: 2, off: [0.1, 0.2] } }, kappa), '', 'the Pattern was as near before it');
    const words = handToken({ by: I3, ...STILL, now: { zoom: 1.5, off: [0, 0.25] } }, kappa);
    assert.equal(words, `${kappa < 0 ? '0_0_0_1' : '0_0_0'}_1.5_0_0.25`, 'brought nearer, and not slid');
  }
});

test('words that say no such thing are no hand\'s part', () => {
  const bad = { 1: ['1_2', '1_2_3_4', '1_-2_3', '1_40_3', '0_0_0_0_0_0', '0_0_0_-1_0_0', '0_0_0_1_2e4_0'], 0: ['1_2', '1_2_3_4', '1_2_3_4_5', '0_0_0_0_1_1'], '-1': ['1_2_3', '0_0_0_0', '1_2_3_4_5', '0_0_0_1_0_0_0'] };
  for (const kappa of [1, 0, -1]) for (const words of ['', null, undefined, '_', '__', '1__3', 'a_b_c', '1_2_NaN', 'Infinity_0_0', '1_2_x_4', '1e999_0_0_1', ...bad[kappa]]) assert.equal(handOf(words, kappa), null, `${kappa}: "${words}"`);
  assert.equal(handOf('0_1_0', undefined), null, 'a surface with no pattern has none');
});

// ---- the address

const EYE = { az: -0.32, el: 0.2, zoom: 1, roll: 0 }, OPTS = { prints: ['quotient', 'chain', 'scrolls'], eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
function addressOf(m, { hand = null, unfPos = 0.62, zoom = 1, off = [0, 0], print = 'chain', ...more } = {}) {
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  return fullAddress({
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane', opensIn: () => 'plane', print: { kind: print, theta: [] }, marksOn: true, marksDefault: true, waveInks: 'kind',
    patZoom: zoom, viewOffset: off, stageView: EYE, eye0: EYE, sel: [], mainTab: 'surface', defaultTabOf: () => 'pattern', decomposing: false, zipPos: null, unfPos, hand, playPath: null, ...more,
  });
}
const wordOf = (address, name) => new URLSearchParams(address).get(name);

test('an address has the Pattern as it stood before the hand, and what that did in a word of its own', () => {
  for (const [sig, by] of [['3333', far(0.4, 2.6, -1)], ['ooo', far(-2, 0.7, 2)], ['*642', far(1, 1.4, 0.2)], ['*238c', far(3, 2.1, 1)], ['442', flat(0.4, 3, -2)], ['22i', flat(0, 1.25, 0)], ['5.', flat(1.3, 0, 0)], ['**', flat(0.2, 1, 2)], ['o', flat(0, 0.3, 0.4)], ['532', quatToMat3([0.1, 0.4, 0.2, 0.9])], ['x', quatToMat3([0.3, 0, 0.1, 0.9])]]) {
    const m = makeModel(sig), kappa = KAPPA[m.kind];
    // (the Pattern had been slid before, too; and on the mirror's other side the view turns the plane over)
    if (m.kind === 'H') { m.st.view = mul(far(0.7, 0.9, 0.1), m.st.view); refreshView(m); settle(m); } else if (m.kind === 'E' && sig !== '22i') m.st.view = mul(flat(0.1, 0.2, 0.1), m.st.view);
    const stood = { view: m.st.view.slice(), root: m.st.root, zoom: 1.25, off: [0.1, -0.05] }, before = addressOf(m, stood), away = addressOf(m, { ...stood, hand: { by: I3, ...stood, now: stood } });
    const now = { zoom: 2, off: [0.3, 0.2] }, hand = { by, ...stood, now };
    m.st.view = mul(by, m.st.view);
    if (m.kind === 'H') { refreshView(m); settle(m); }
    const with_ = addressOf(m, { ...now, hand });
    // (its Lengths have more places: the next test)
    const rest = (words) => words.replace(/&(hand|c|e)=[^&]*/g, '');
    assert.equal(rest(with_), rest(away), `${sig}: all else is as it was before`);
    assert.deepEqual(['v', 'z', 'pan'].map((w) => wordOf(with_, w)), ['v', 'z', 'pan'].map((w) => wordOf(before, w)), sig);
    assert.match(with_, /&unf=0\.62&hand=[^&]+$/, sig);
    assert.equal(/&hand=/.test(before + away), false, `${sig}: none, or one that has come to nothing, has no word`);
    assert.equal(/&hand=/.test(addressOf(m, { ...now, hand, unfPos: null })), false, `${sig}: nor has a closed surface`);
    // opened anew
    const again = decode(with_), look = lookOf('#' + with_, again, OPTS);
    assert.deepEqual([look.unf, look.zoom, look.viewOffset], [0.62, 1.25, [0.1, -0.05]]);
    assert.deepEqual([look.hand.zoom, look.hand.off], [2, [0.3, 0.2]]);
    assert.ok(apart(kappa, by, look.hand.by) < 1e-6, sig);
    assert.equal(viewToken(again), viewToken({ ...m, st: { ...m.st, view: stood.view, root: stood.root } }), `${sig}: it is told from the same tile`);
    if (m.kind === 'H') assert.ok(det(again.st.view) * det(stood.view) > 0);
    assert.equal(addressOf(again, { zoom: look.zoom, off: look.viewOffset, hand: { by: look.hand.by, view: again.st.view, root: again.st.root, zoom: look.zoom, off: look.viewOffset, now: look.hand } }), with_, `${sig}: the same words again`);
  }
  assert.equal(lookOf('#k=3333&unf=0.5&hand=1_2', makeModel('3333'), OPTS).hand, null);
  assert.equal(lookOf('#k=532&unf=0.5&hand=1_2_0', makeModel('532'), OPTS).hand, null, 'three numbers are no turn of a globe');
  assert.equal(lookOf('#k=23&hand=1_2_0', makeModel('23'), OPTS).hand, null);
});

// (a link tells the zoom of three maps of a ball by the size that they opened with before Wed 30 Dec 2026: src/sphere-chart.js, openingZ. By that of the page itself beside it, a hand\'s was another number of times as near in the page that opened it)
test('on a map of a ball how near the hand has brought it is told by the same measure as the zoom beside it, and where none is said by the one that the map opens with', () => {
  const m = makeModel('532'), by = quatToMat3([0.1, 0.4, 0.2, 0.9]), paneSize = () => ({ width: 443, height: 443 });
  for (const chart of ['globe', 'stereo', 'peirce', 'mercator']) for (const zoom of [1, 1.7, 0.6]) {
    const stood = { view: m.st.view, root: m.st.root, zoom, off: [0, 0] }, words = addressOf(m, { sphereChart: chart, paneSize, zoom, hand: { by, ...stood, now: { zoom: 1.5 * zoom, off: [0, 0] } } }), z = wordOf(words, 'z'), its = Number(wordOf(words, 'hand').split('_')[4]);
    assert.equal(z === null, zoom === 1, words);
    assert.ok(Math.abs(its / Number(z ?? 1) - 1.5) < 1e-6, words);
    assert.ok(Math.abs(Number(z ?? openingZ(chart, paneSize)) - zoom * openingZ(chart, paneSize)) < 1e-6, words);
  }
});

test('with a hand\'s word the Lengths are told to the last digit, and without it in five places', () => {
  const by = { H: tx(0.6), E: flat(0, 0.4, 0), S: quatToMat3([0.1, 0, 0, 1]) };
  for (const sig of ['3333', '22222', '*2223', 'oo', 'xxx', '23i', '2222', 'o', '**', '22i', '532']) {
    const m = makeModel(sig); if (sig === 'o' || sig === '2222') m.st.tw = 0.1234567890123; if (m.kind === 'H') Object.values(m.st.cuts).forEach((c) => { if (c.mir === undefined && c.cross === undefined) c.tw = -1 / 7; });
    const told = (x) => (x.kind === 'H' ? Object.values(x.st.cuts).map((c) => [c.len, c.tw]) : [x.st.len, x.st.tw]), words = addressOf(m, { hand: { by: by[m.kind], view: m.st.view, root: m.st.root, ...STILL, now: STILL } });
    assert.match(words, /&hand=/, sig); assert.deepEqual(told(decode(words)), told(m), words);
    assert.ok(!/\.\d{6}/.test((/&[ce]=[^&]*/.exec(addressOf(m)) ?? [''])[0]), `${sig}: ${addressOf(m)}`);
  }
});

test('and so are the place on the way, how near the Pattern was before the hand, and its deep camera: with a hand all that is seen begins from there', () => {
  // (how far a hand may take the picture goes by the copies that are out. In three places of unf= one that stood at that wall was brought in by 34 px as the link opened, and wrote another hand= than it had. Found Fri 25 Dec 2026)
  const m = makeModel('3333'), hand = { by: tx(0.6), view: m.st.view, root: m.st.root, ...STILL, now: STILL };
  for (const unfPos of [0.5, 0.565, 0.56451, 0.6237812345678901, 0.99996]) {
    const words = addressOf(m, { hand, unfPos }), few = addressOf(m, { unfPos });
    assert.equal(lookOf('#' + words, m, OPTS).unf, unfPos, words);
    assert.equal(wordOf(few, 'unf'), unfPos > 0.9995 ? String(unfPos) : String(Math.round(1000 * unfPos) / 1000), few);
  }
  const zoom = 1.2345678, near = addressOf(m, { zoom, hand: { ...hand, zoom, now: { zoom, off: [0, 0] } } });
  assert.equal(lookOf('#' + near, m, OPTS).zoom, zoom, near); assert.equal(wordOf(addressOf(m, { zoom }), 'z'), '1.235');
  // past sixteen times the view is told by the deep camera's own words
  const deep = { mode: 1, chartId: 0, nx: Math.sin(0.123456789), ny: Math.cos(0.123456789), h0Px: 12345.678, kap: 1e-4, vRefPx: 400, logZ: Math.log(30.123456789), logScalePx: 9.42 }, view = mul(far(1.1, 2.3, 0.4), m.st.view);
  const told = addressOf({ ...m, st: { ...m.st, view } }, { hand: { ...hand, view, own: { ...STILL, deep } } }), read = lookOf('#' + told, m, OPTS).deep;
  read.dm.forEach((v, i) => assert.ok(Math.abs(v - view[i]) < 1e-9, told)); assert.ok(Math.abs(read.logZ - deep.logZ) < 1e-9 && Math.abs(read.da - 0.123456789) < 1e-9 && Math.abs(read.dr * 400 - deep.h0Px) < 1e-6, told);
  // and v= as those words have it, or it was another in its last digits at each reopening
  for (const slid of [true, false]) {
    const say = (v) => { const own = { ...STILL, deep }, n = { ...m, st: { ...m.st, view: v } }; return addressOf(n, slid ? { hand: { ...hand, view: v, own } } : { off: [0, 0], deepZoom: deep, deepView: v }); };
    const once = say(view), again = say(lookOf('#' + once, m, OPTS).deep.dm);
    assert.match(once, /&dm=/); assert.equal(again, once, slid ? 'with a hand' : 'with none');
  }
});

test('the copies come in the same order in the page that a link opens, also those that are equally near, and about a 2-fold point the same way round', async () => {
  // (their last digits told them apart, and which way round half a turn goes. So a link with its Lengths in five places had every seventh copy of 2223 on its way elsewhere; and one with all their digits every second of
  // 22222 and every third of 237, where the Pattern had been slid before Unfold was pressed. Found Fri 25 Dec 2026)
  const slid = (m, n) => { for (let k = 0; k < n; k++) { m.st.view = mul(far(k + 0.3, 0.9, -k), m.st.view); refreshView(m); settle(m); } return m; };
  let pages = 0;
  /** The copies as a page of its own has them: what it has made of an opening is kept there for the next look. */
  const inPage = async (m) => { const { makeOpen, openShape } = await import(`../src/open-unfold.js?page=${++pages}`); whole(makeOpen(m)); return openShape(m, printedUnfold(m), true, 1, null).copies; };
  for (const sig of ['3333', '22222', '*2223', '2223', '237', 'ooo', '*642', '2222', '532']) {
    const m = makeModel(sig), kappa = KAPPA[m.kind], by = kappa > 0 ? tx(0.6) : kappa ? quatToMat3([0.1, 0, 0, 1]) : flat(0, 0.4, 0), a = await inPage(m), hand = { by, view: m.st.view, root: m.st.root, ...STILL, now: STILL }, ways = { 'with a hand': decode(addressOf(m, { hand })), 'with none': decode(addressOf(m)) };
    if (kappa > 0) for (const n of [3, 7]) ways[`slid ${n} times before`] = slid(makeModel(sig), n);
    for (const [what, page] of Object.entries(ways)) {
      const b = await inPage(page); let other = 0;
      assert.equal(a.count, b.count, `${sig}, ${what}`);
      for (const share of [0.25, 0.5, 0.7, 0.85]) for (let i = 0; i < a.count; i++) { const g = a.at(i, share), h = b.at(i, share); if (!g !== !h || (g && g.some((v, k) => Math.abs(v - h[k]) > 1e-3 * (1 + Math.abs(v))))) other++; }
      assert.equal(other, 0, `${sig}, ${what}: ${other} of ${4 * a.count}`);
    }
  }
});

test('a long way off from the tile of before the picture is the same, too', () => {
  // (in five places a tile eight units away lay a px beside its place in the picture, and one twelve away twenty-eight)
  // (of a Length of his own: the one that the surface opens with is read whole from five places as well)
  const m = makeModel('3333'), id = Object.keys(m.st.cuts)[0];
  setLen(m, id, Math.E);
  const words = addressOf(m, { hand: { by: tx(12), view: m.st.view, root: m.st.root, ...STILL, now: STILL } }), few = decode(addressOf(m)), all = decode(words);
  assert.equal(all.st.cuts[id].len, m.st.cuts[id].len, words);
  let least = Infinity, most = 0;
  for (let k = 0; k < 12; k++) {
    const goes = (x) => { const y = decode(encode(x, true)); for (const S of stridesOf(far(k / 2, 12, 0.7))) { y.st.view = mul(S, y.st.view); refreshView(y); settle(y); } return y; };
    const [a, b, c] = [m, all, few].map(goes);
    if (a.st.root !== b.st.root || a.st.root !== c.st.root) continue;     // (the middle is on a border, and the two are told from its two sides)
    most = Math.max(most, dist(rootAt(a), rootAt(b))); least = Math.min(least, dist(rootAt(a), rootAt(c)));
  }
  assert.ok(most < 1e-3 && least > 20 * most, `${most} apart, and ${least} with five places`);
});

// ---- the page

/** A page at the open tile, or at its copies, with the page's own camera and disc, over a stage that says what it is told. first: has the first picture of its print come? */
function pageAt(t, { m, print: kind = 'chain', tile = 0.24, zoom = 1, off = [0, 0], first = true, card = 'desktop_high' }) {
  const noop = () => {}, none = new Proxy({}, { get: () => noop }), box = { left: 0, top: 0, width: 700, height: 700 }, canvas = () => fakeCanvas({ ctx2d: () => new Proxy({}, { get: () => noop, set: () => true }), getBoundingClientRect: () => box });
  const had = swapGlobals({ document: { createElement: canvas }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }) }, getComputedStyle: () => ({ display: 'block', visibility: 'visible' }), requestAnimationFrame: () => 1, cancelAnimationFrame: noop });
  t.after(had.restore);
  const page = createPageState(), told = [], disc = createDisc(canvas()), layer = Object.assign(canvas(), { width: 700, height: 700, id: 'c2', classList: { contains: () => false } });
  Object.assign(page.view, { m, chartKind: 'disc', patZoom: zoom, patLogZoom: Math.log(zoom) }); Object.assign(page.print, { kind, cut: 'own', torusMode: 'paint' }); Object.assign(page.layout, { mainTab: 'surface', decomposing: false });
  disc.kind = m.kind; disc.setChart({ H: 'disc', E: 'plane', S: 'globe' }[m.kind]); disc.setViewOffset(...off); disc.setZoom(zoom);
  const stage = { setTorusUnfold: (f) => told.push(f), setSkin: noop, setTorusTile: noop, setFine: noop, keepLast: noop, card: () => card, side: () => 700, sheetSeen: () => null };
  const print = createTorusPrint({ stage, stage2: { getBoundingClientRect: () => box, querySelectorAll: () => [layer] }, disc, page, isDark: () => true }), pushed = [];
  const pane = { pane: none, on: false, settleAll: () => settle(m), panePush: () => pushed.push(m.st.view.slice()), nameAgain: (name) => nameView(m, name) }, clampPatZoom = (z) => Math.max(0.35, z);
  const parts = { disc, stage, fluid: none, pane, loop: { torusPrint: print, camAcc: createCameraAccumulator(), beforePan: noop, isFluidBare: () => false, isBareFluidRimCurrent: () => false }, url: none, cuts: none, charts: none, play: null, meters: { governor: none }, print: { lent: () => false }, aim: { aims: () => false, aim: {}, aimKept: noop, aimNow: noop } };
  const ask = { activeSphereChart: () => 'globe', activeEuclidChart: () => 'plane', lockedRosette: () => false, patZoomMin: () => 0.35, patZoomMax: () => 32, clampPatZoom };
  parts.camera = createPageCamera({ page, ask, parts });
  parts.openHand = createPageOpenHand({ page, ask, parts, dom: { $: canvas, stage3El: { addEventListener: noop } } });
  whole(makeOpen(m));
  print.reset('paint', zoom);
  const paint = () => { print.paint(); print.paint(); };
  parts.openHand.unroll({ t: 0, tile });
  if (first) paint();
  return { m, page, print, disc, hand: parts.openHand, camAcc: parts.loop.camAcc, told, paint, pushed, address: () => addressOf(m, { hand: parts.openHand.part(), zoom: page.view.patZoom, off: disc.placed().off, print: kind }), now: () => told.at(-1) };
}
/** The same page at what an address says, before anything is drawn, as src/page-load.js has it. */
function openedAt(t, words, more = {}) {
  const m = decode(words), look = lookOf('#' + words, m, OPTS), p = pageAt(t, { m, zoom: look.zoom, off: look.viewOffset, first: false, ...more });
  if (look.hand) p.hand.put(look.hand);
  return p;
}
const near = (a, b, less = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < less * (1 + Math.abs(v)));
/** Do the two stages show one picture: so near, there, with the open tile there in it? */
function samePicture(a, b, what) {
  const [f, g] = [a, b].map((p) => printFrame(p.now(), 1400, 900, 1200));
  assert.ok(near([f.x, f.y, ...f.shift], [g.x, g.y, ...g.shift]), `${what}: as large, and in the same place: ${[f.x, ...f.shift]}, ${[g.x, ...g.shift]}`);
  assert.ok(near(f.camera, g.camera, 1e-5), `${what}: seen from the same place: ${f.camera} and ${g.camera}`);
  assert.ok(near(a.now().shape.goes, b.now().shape.goes, 1e-5), `${what}: and it is the same copy of the tile that lies open`);
}

const SLID = { H: [far(0.4, 1.3, 0.2), far(-2.2, 1.7, 1)], E: [flat(0.3, 0.8, -0.4), flat(-0.9, 0.2, 1.1)], S: [quatToMat3([0.1, 0.3, 0.1, 0.9]), quatToMat3([0.2, -0.1, 0.4, 0.8])] };

test('the page opens the same picture at the address: the same copy of the tile, as near and in the same place', (t) => {
  for (const sig of ['3333', 'ooo', '237', '*642', '*238c', '442', '22i', '33', 'o', '**', '532', 'x']) for (const kind of ['quotient', 'chain']) for (const tile of [0, 0.5]) {
    const a = pageAt(t, { m: makeModel(sig), print: kind, tile }), [one, two] = SLID[a.m.kind], what = `${sig}, ${kind}, ${tile}`;
    a.hand.put({ by: sig === '22i' ? flat(0, 0.8, 0) : one, zoom: null, off: null });
    a.hand.put({ by: sig === '22i' ? flat(0, 1.1, 0) : two, zoom: 1.75, off: [0.2, -0.1] });
    const words = a.address(), b = openedAt(t, words, { print: kind, tile });
    assert.match(words, /&hand=/, what);
    assert.equal(b.address(), words, `${what}: and says so before its first picture`);
    b.paint();
    assert.equal(b.address(), words, `${what}: and after it`);
    samePicture(a, b, what);
    // (the closed figure may stand there first. The open tile never does without what the hand did, which would leap a moment later)
    assert.ok(b.told.every((f, i) => !f?.shape?.goes || f.tile === undefined || f.hand || i <= b.told.findIndex((g) => g?.hand)), what);
    if (kind === 'chain' && sig !== 'o' && sig !== '**') assert.ok(!b.told.some((f) => f?.shape?.goes && !f.hand), `${what}: the open tile was shown without it`);
    // and of *238c each place has its colour, whatever tile the Pattern is told from by now
    if (sig === '*238c') {
      const inkOf = (m) => { const domain = baseFluidDomain(m), T = picToDomMatrix(m, domain); return (p) => foldPoint(domain, apply(T.M, p), 48, T.colorPerm).colorId; }, [x, y] = [inkOf(a.m), inkOf(b.m)], seen = new Set();
      for (let k = 0; k < 60; k++) { const p = apply(rot(k), apply(tx(0.05 * k + 0.013), [0, 0, 1])); seen.add(x(p)); assert.equal(y(p), x(p), `${what}: place ${k}`); }
      assert.equal(seen.size, 3);
    }
  }
});

test('a picture that a hand has brought nearer is as fine in the page that its address opens, from the first one on', (t) => {
  // (on a phone and on a tablet it is made anew, finer, once the hand rests. No hand rests in a page that has just been opened)
  for (const card of ['mobile_low', 'desktop_high']) for (const sig of ['3333', '442', '532']) {
    const how = { print: 'chain', tile: 0.24, card }, a = pageAt(t, { m: makeModel(sig), ...how }), [one] = SLID[a.m.kind], at = density(), what = `${sig}, ${card}`;
    a.hand.put({ by: one, zoom: 1.1, off: [0, 0] }); a.print.rested(); a.paint();
    assert.equal(density(), at, `${what}: a little nearer is as fine as it was`);
    a.hand.put({ by: I3, zoom: 2.5, off: [0, 0] }); a.print.rested(); a.paint();
    const fine = density(); if (card === 'mobile_low') assert.ok(fine > 1.5 * at, `${what}: ${fine}, and ${at} before`);
    const b = openedAt(t, a.address(), how); b.paint();
    assert.equal(density(), fine, what);
  }
});

test('a hand that has gone far is found there again, in one breath: the hyperbolic plane goes in short steps', (t) => {
  for (const by of [far(0.5, 0.3, 2), far(-1, 7.3, 0.4), far(3, 11, -3)]) {
    const steps = stridesOf(by), all = steps.reduce((M, S) => mul(S, M), I3);
    assert.ok(near(all, by, 1e-9) && steps.every((S) => Math.acosh(Math.max(1, S[8])) < 2.0001), `${steps.length} steps`);
  }
  assert.equal(stridesOf(far(0.5, 1.9, 2)).length, 1);
  // (in one step the tile under the middle was not found on 22222, and the picture stayed where it was: a link after six strokes opened as without a hand)
  let lost = 0;
  for (let k = 0; k < 3; k++) {
    const by = far(2 * k, 9, 0.3), once = makeModel('22222');
    once.st.view = mul(by, once.st.view); refreshView(once); settle(once);
    if (!placed(once)) lost++;
    const p = pageAt(t, { m: makeModel('22222'), first: false });
    p.hand.put({ by, zoom: null, off: null });
    assert.ok(p.print.hand && near(p.print.hand.by, by, 1e-9) && placed(p.m) && rootAt(p.m)[2] < ROOT_NEAR, `the way ${2 * k}`);
  }
  assert.ok(lost > 1, `${lost} of 3 in one step`);
});

test('with Time + Color the Pattern is told from the tile of before as its first picture is drawn, for the copies are counted from there', (t) => {
  // (after two units it is told from another tile, and all of 3333 had other colours in the picture that a link opened)
  const m = makeModel('3333'), by = far(0.4, 5, 0.2), root = m.st.root, was = m.st.view.slice();
  t.after(tcClear);
  for (const on of [true, false]) {
    tcClear(); if (on) tcSet({ ...tcParse('c3.1.1.1'), sig: tcSigOf(m) });
    const p = pageAt(t, { m: makeModel('3333'), print: 'scrolls', first: false });
    p.hand.put({ by, zoom: null, off: null });
    const same = p.m.st.root === root && near(p.m.st.view, mul(by, was), 1e-9);
    assert.equal(same, on, on ? 'it keeps its name' : 'else it is told from the tile that the middle is on');
    assert.ok(near(p.print.hand.by, by, 1e-9));
    assert.ok(near(p.pushed.at(-1), p.m.st.view), 'and the commas\' own pane is told of it');
    if (!on) continue;
    // (and where the address named the copy that it stands on: test/copy-address.test.js)
    const q = pageAt(t, { m: makeModel('3333'), print: 'scrolls', first: false }), tc = tcPlanOn(q.m, baseFluidDomain(q.m)).tc;
    tcStandOn(q.m.st, '1.2.0_0');
    q.hand.put({ by, zoom: null, off: null });
    assert.deepEqual([tcStanding(q.m.st), q.hand.part().stood].map((list) => tcCopyWord(list, tc)), ['1.2.0_0', '1.2.0_0'], 'it stands on that one still, and the address says so again');
  }
});

test('what an address puts to the open tile is no travel to the meters, and no nearer than a hand can bring it', (t) => {
  // (the way that the view had been put went to the first picture of the next stroke, as one leap)
  const still = createCameraAccumulator().fid;
  for (const sig of ['3333', '442']) {
    const p = pageAt(t, { m: makeModel(sig), first: false }), [one, two] = SLID[p.m.kind];
    p.hand.put({ by: one, zoom: null, off: null });
    assert.deepEqual([p.camAcc.fid.H, p.camAcc.fid.E], [still.H, still.E], sig);
    p.disc.stop(); p.hand.put({ by: two, zoom: 500, off: [0, 0] });
    assert.ok(p.print.hand && p.page.view.patZoom > 5 && p.page.view.patZoom < 16.01, `${sig}: asked for 500 times it is ${p.page.view.patZoom} times nearer`);
    p.hand.put({ by: I3, zoom: 0.001, off: [0, 0] });
    assert.equal(p.page.view.patZoom, 0.35, `${sig}: nor farther`);
  }
});

test('a thumb that is drawn back from where a link opened takes the picture home as after a hand', (t) => {
  // (how far the copies were out is counted from when a hand last did anything, and that is when the link was opened)
  for (const sig of ['3333', '442', '532']) for (const [from, to, back] of [[0.34, 0.27, true], [0.34, 0.3, false], [0.7, 0.6, false]]) {
    const a = pageAt(t, { m: makeModel(sig), tile: from }); a.hand.put({ by: SLID[a.m.kind][0], zoom: null, off: null });
    const p = openedAt(t, a.address(), { tile: from }); p.paint();
    p.hand.unroll({ t: 0, tile: to });
    assert.equal(p.hand.part().by === I3, back, `${sig}: from ${from} to ${to}`);
  }
});

test('on its way back the address has the picture as it stands when that is over', (t) => {
  for (const sig of ['3333', '442', '532']) {
    const a = pageAt(t, { m: makeModel(sig) }), before = a.address();
    a.hand.put({ by: SLID[a.m.kind][0], zoom: 1.5, off: [0.1, 0] });
    assert.match(a.address(), /&hand=/);
    assert.ok(a.hand.comeBack() > 0.1, sig);
    // (the Pattern has not moved yet: told as it stands, it would be a place on the way)
    assert.equal(a.address().replace(/&c=[^&]*/, ''), before.replace(/&c=[^&]*/, ''), sig);
  }
});

test('where the way goes back before anybody has seen the slid picture, it is as if there had been none', (t) => {
  const p = pageAt(t, { m: makeModel('3333'), first: false }), was = p.m.st.view.slice(), { root } = p.m.st;
  p.hand.put({ by: SLID.H[1], zoom: 2, off: [0.2, 0] });
  assert.ok(p.print.hand);
  p.hand.unroll({ t: 0.4, tile: 0 });
  assert.equal(p.print.hand, null);
  assert.deepEqual([p.m.st.root, p.page.view.patZoom, p.disc.placed().off], [root, 1, [0, 0]]);
  assert.ok(near(p.m.st.view, was, 1e-9));
  // and before the tile there is nothing that could be slid
  const q = pageAt(t, { m: makeModel('3333'), first: false });
  q.hand.unroll({ t: 0.4, tile: 0 }); q.hand.put({ by: SLID.H[1], zoom: 2, off: [0.2, 0] });
  assert.ok(!q.print.hand && near(q.m.st.view, was) && q.page.view.patZoom === 1);
});

test('a picture that no hand moves is at rest, however far away one has brought it', () => {
  // (eleven units away the numbers of a motion and of the way back give another than none: the picture was smeared for ever, and as long as it is no address is written)
  const hand = { ...STILL, goes: I3, by: far(0.7, 14, 1.1) }, was = { hand, ...STILL };
  assert.ok(mul(hand.by, inv(hand.by)).some((v, i) => Math.abs(v - I3[i]) > 1e-9), 'the numbers do say so');
  assert.equal(between(was, { hand, ...STILL }, 1), null);
  assert.ok(between(was, { hand: { ...hand, by: mul(tx(0.1), hand.by) }, ...STILL }, 1), 'a step of one is a motion there too');
  // and what brings the Pattern nearer with no hand here, as the end of the way does, is no hand's motion
  assert.equal(between({ hand: null, ...STILL }, { hand: null, zoom: 1.4, off: [0.1, 0] }, 1), null);
});

test('the globe is told as the ball is', () => {
  const m = makeModel('532'), stood = { view: m.st.view, root: m.st.root, ...STILL };
  assert.equal(wordOf(addressOf(m, { hand: { by: quatToMat3([0, 0, 1, 1]), ...stood, now: STILL } }), 'hand'), '0_0_0.7071068_0.7071068');
});
