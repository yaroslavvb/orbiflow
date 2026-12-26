// "Time + Color" on a hyperbolic surface and on 2222, the flat one that can be cut, through what the page does with it: a slider that goes away and comes back, a cut, and the Clocks and the Jets one after the other. Each place keeps its colour and its time,
// and the card and the address say the offsets in the generators of the surface as it stands. The page's own parts have it all here: its state, the Jets' loop (on a card that draws nothing), "Time + Color" and the cuts.
//
// Found on Fri 25 Dec 2026, after the view had come to stand on a copy that is counted (test/tc-view.test.js): the count was each plan's own. The plan that the Jets hold was drawn by again when the slider was back at
// the number that it had been made at, and all the scrolls had another colour at that one number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFluidLoop } from '../src/fluid-loop.js';
import { createPageCuts } from '../src/page-cuts.js';
import { createPageState } from '../src/page-state.js';
import { createPageTimeColor } from '../src/page-time-color.js';
import { pieceFrames } from '../src/print-canvas.js';
import { baseFluidDomain, domainShapeKey, picToDomMatrix, picToPieceRaw, tcAddressText, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { cutsOf, decode, encode, makeModel, pan, piecesOf, refresh, rootAt, ROOT_NEAR, setLen, setTw, settle, shift, sigOf, viewToken } from '../src/model.js';
import { buildJets } from '../src/jets.js';
import { modelOf } from '../src/flat.js';
import { planeSublatticeVectors } from '../src/plane-sublattice.js';
import { build } from '../src/figure-layout.js';
import { createBodyFigure, figureAhead } from '../src/body-figure.js';
import { whole } from '../src/in-steps.js';
import { lookOf } from '../src/page-address.js';
import { tcCopyWord, tcLocate, tcStandOn, tcStanding } from '../src/tc-kernel.js';
import { tcClear, tcGet, tcInfo, tcParse, tcSet, tcSetLiveTest, tcUid } from '../src/tc-store.js';
import { valKey } from '../src/tc-group.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { resetFlags } from '../src/flags.js';
import { takesTc } from '../src/print-kinds.js';
import { I3 } from '../src/gl-math.js';
import { REMAP_FS } from '../src/fluid-shaders-fold.js';
import { createProxyMockGl } from './_gl-mock.js';
import { shader } from './_glsl-card.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { rng } from './support.js';

const noop = () => {}, quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) });
const onH = (x, y) => [x, y, Math.hypot(1, x, y)], PLACES = [[0, 0], [0.4, 0.1], [-0.3, 0.5], [0.9, 0.7], [-1.1, 0.2], [-0.5, -1.4], [2, 1], [-2, 1.5]].map(([x, y]) => onH(x, y));

/** A page with the surface `sig` under the assignment `law`, opened in the Jets, and with the Clocks taken after that, as the page opens with them: the Jets' loop has its piece. (bare: opened in the Clocks, and it has none) */
function pageOf(t, sig, law, cut = false, bare = false, m = makeModel(sig), frame = null) {
  const card = createProxyMockGl(), canvas = fakeCanvas({ gl: card, getAttribute() {}, without: ['parentElement', 'remove'] }), globals = swapGlobals({ document: { createElement: () => canvas } });
  const end = () => { globals.restore(); tcClear(); resetFlags(); tcSetLiveTest(null); };
  t?.after(end);
  resetFlags(); tcSetRetryMs(0); tcClear();
  const page = createPageState(), { print } = page, viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  let stopped = false;
  page.view.m = m; print.kind = 'jets'; print.scrollFrame = frame;
  // (as page.js has it: under another print the assignment waits, and nobody has a plan)
  tcSetLiveTest(() => takesTc(print.kind));
  const fluid = createFluidLoop({
    canvas: fakeCanvas({ without: ['width', 'height', 'style', 'getContext', 'addEventListener', 'remove'] }), getModel: () => m, getPrintKind: () => print.kind, getChartKind: () => 'disc', getUhpAngle: () => 0, isPrintPaused: () => stopped,
    isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: noop, getDisc: () => quiet({ rect: () => ({ width: 800, height: 600 }), paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
  });
  const ask = { fluidy: () => print.kind === 'jets', viewOf, isFeat: (e) => e.f !== undefined, onBand: () => false }, parts = { fluid, stage: quiet({ eye: null }), disc: quiet(), pane: quiet(), aim: { aim: {} }, meters: { getSkipLog: () => null } };
  for (const k of ['body', 'printMenu', 'charts', 'url', 'popups', 'words', 'cards', 'layout', 'print', 'loop', 'scene']) parts[k] = quiet();
  parts.timeColor = createPageTimeColor({ page, ask, parts, dom: { $: () => null } });
  const cuts = createPageCuts({ page, ask, parts }), lot = rng(17);
  const it = {
    m, page, fluid, lot, end,
    cutRound(x, y) { page.figure.L = build(viewOf()); page.choice.sel = [x, y]; cuts.cutNow(); },
    join() { for (const { id } of cutsOf(m)) { page.figure.L = build(viewOf()); cuts.joinNow(id); } },
    take(kind) { print.kind = kind; if (kind === 'jets') fluid.ensureDomain(true, null, { force: true }); },
    /** The Jets are stopped, or run on;  card: what draws for them (a stand-in). */
    stop(on = true) { stopped = on; }, card,
    /** The value of the copy that each of a few places of the picture lies on, for the print that is up; null where there is no plan. */
    look() {
      if (print.kind === 'jets') { const d = fluid.getDomain(), P = picToDomMatrix(m, d), T = d.tc && (P.Vi ?? mul(d.midInv || I3, P.M)); return T && valuesAt(d.tc, T); }
      const base = parts.timeColor.scrollBase(), tc = parts.timeColor.clocksPlan(m, base)?.tc;
      return tc ? valuesAt(tc, pieceFrames({ rawToPiece: picToPieceRaw }, m, base, tc).toPieceM) : null;
    },
    go(d, a = m.st.elementary ? 0 : 6.28 * lot()) { for (let k = 0; k < 16; k++) { shift(m, mul(mul(rot(a), tx(d / 16)), rot(-a))); if (!m.st.elementary && !(rootAt(m)[2] < ROOT_NEAR)) settle(m); it.look(); } },
    slider(to, steps, each = it.look) { const [{ id, len }] = cutsOf(m); for (let k = 1; k <= steps; k++) { setLen(m, id, len + ((to - len) * k) / steps, true); refresh(m); each(k); } setLen(m, id, to); each(steps); },
    says: () => tcAddressText(m),
    /** The piece that the scrolls stand on, and the assignment's plan on a piece. */
    piece: () => parts.timeColor.scrollBase(), planOn: (base) => parts.timeColor.clocksPlan(m, base),
    /** Does the view stand on another copy than the first? */
    isAway: () => tcStanding(m.st).get(tcUid()).vi !== 0,
  };
  if (cut) { const { ends } = piecesOf(m).find((p) => p.ends.length > 3); it.cutRound(ends[0], ends[1]); }
  tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  if (!bare) { it.take('jets'); it.look(); }
  it.take('clocks');
  assert.ok(it.look(), `${sig} takes ${law}: ${tcInfo().problem}`);
  return it;
}
const valuesAt = (tc, T) => PLACES.map((x) => valKey(tc.vals[tcLocate(tc, apply(T, tc.kind === 'E' ? [x[0], x[1], 1] : x)).vi])).join(' ');

/** What the address says opens the map that is on now: the values of the walls of the piece, by where they lead. */
function opensTheSame(it, says) {
  const { m } = it, wallsOf = ({ walls, vals }) => walls.map(({ w, vi }) => `${(w[0] / w[2]).toFixed(3)} ${(w[1] / w[2]).toFixed(3)}: ${valKey(vals[vi])}`).sort().join('; '), base = baseFluidDomain(m), now = wallsOf(tcPlanOn(m, base).tc);
  tcSet({ ...tcParse(it.says()), sig: tcSigOf(m) });
  const again = tcPlanOn(m, base);
  assert.ok(again, `${says}: ${it.says()} does not fit: ${tcInfo().problem}`);
  assert.equal(wallsOf(again.tc), now, `${says}: ${it.says()}`);
}

test('a slider that comes back to its number under the Clocks finds every place as it was, in however many steps and wherever the view goes meanwhile; and so does the Jets\' own piece, which was made there', (t) => {
  let turned = 0;
  for (const [sig, law, cut] of [['o3', 'c3.1.0'], ['3333', 'c3.0.1.2', true], ['*3232', 'c2.1.1.0.0'], ['222∞', 'c2.1.0.1', true]]) for (const [away, back, moved] of [[8, 8, false], [3, 3, true], [12, 1, false], [1, 12, true]]) {
    const it = pageOf(t, sig, law, cut), says = `${sig} under ${law}, ${away} steps away and ${back} back${moved ? ', and slid between' : ''}`, [{ len }] = cutsOf(it.m), { tc: held } = it.fluid.getDomain();
    for (let n = 0; n < 3; n++) {
      it.go(1.5 + 2.5 * it.lot()); let right = it.look(); const first = it.says();
      if (it.isAway()) turned++;
      it.slider(len + 0.9, away);
      if (moved) it.go(3 * it.lot() + 1);
      // (a hair short of the number the picture is the one at it)
      if (moved) { it.slider(len + 1e-6, back); right = it.look(); }
      it.slider(len, moved ? 1 : back);
      assert.equal(it.look(), right, `${says}, ${n}`);
      assert.equal(it.says(), first, `${says}, ${n}: the offsets are said in the generators of this shape`);
      // (the Jets' piece was made at this very number, and nothing has made another: they are drawn by it again)
      it.take('jets');
      assert.equal(it.fluid.getDomain().tc, held, `${says}: the Jets have the piece they had`);
      assert.equal(it.look(), right, `${says}, ${n}: and each place on the copy that the Clocks had it on`);
      it.take('clocks');
    }
  }
  assert.ok(turned > 20, `${turned} of 48 views stood on another copy than the first`);
});

test('a plan that is drawn by again, the Jets\' or the Clocks\', has the offsets said in its own generators, once, and each place on the copy that the other print had it on', (t) => {
  // (the slider goes away in the one print and comes back in the Weave, which has no colours and asks for no plan. The card and the address went on in the generators of the shape that it had come from)
  for (const [sig, law, to] of [['o3', 'c3.1.0', 0.9], ['*3232', 'c2.1.1.0.0', 4], ['22222', 'c2.1.0.0.1', 0.92]]) for (const [back, away] of [['jets', 'clocks'], ['clocks', 'jets']]) {
    const it = pageOf(t, sig, law, sig === '22222'), says = `${sig}, the ${back} come back`, [{ len }] = cutsOf(it.m), first = it.says(), follow = away === 'jets' ? () => { it.take('jets'); it.look(); } : it.look;
    it.look(); it.go(2.5); it.take(back); const place = it.look(), { tc: held } = it.fluid.getDomain();
    it.take(away); it.look(); it.slider(to, 24, follow);
    assert.notEqual(it.says(), first, `${sig}: at ${to} it has other generators`);
    it.page.print.kind = 'weave'; it.slider(len, 1, noop); it.take(back);
    assert.equal(it.look(), place, `${says}: each place is where it was`);
    assert.equal(it.says(), first, `${says}: and the offsets are this shape's`);
    if (back === 'jets') assert.equal(it.fluid.getDomain().tc, held, `${says}: by the piece they had`);
    const info = tcInfo(); it.take(back); it.look();
    assert.equal(tcInfo(), info, `${says}: nothing is said again`);
    opensTheSame(it, says);
  }
});

test('a cut leaves every scroll of the Clocks and the Scrolls its colour and its time, and so do a Join and the next cut', (t) => {
  // (the new piece began on the first copy: of 99 cuts after a slide 59 changed the colour of every scroll. And the Jets' piece is made at a cut too, round another point: where that came first some still did, on the built page alone)
  let made = 0, turned = 0;
  for (const [sig, law] of [['3333', 'c3.0.1.2'], ['22222', 'c2.0.1.1.0_t2.1.0.0.1'], ['222∞', 'c2.1.0.1'], ['222222', 'p3.102.021.102.021.102'], ['o22', 'c2.1.0.0']]) for (const kind of ['clocks', 'scrolls']) {
    const it = pageOf(t, sig, law), { m, page } = it;
    page.print.kind = kind; it.look();
    for (let n = 0; n < 5; n++) {
      it.go(1 + 4 * it.lot());
      const pairs = piecesOf(m).filter((p) => p.ends.length > 3).flatMap(({ ends }) => ends.flatMap((x, i) => ends.slice(i + 1).map((y) => [x, y]))), pair = pairs[Math.floor(pairs.length * it.lot())], says = `${sig} under ${law} in the ${kind}, cut ${n}`;
      const right = it.look(), was = m.st, away = it.isAway();
      if (pair) it.cutRound(...pair);
      assert.equal(it.look(), right, says);
      if (m.st !== was) { made++; if (away) turned++; }
      it.go(2); const then = it.look(); it.join(); assert.equal(it.look(), then, `${says}: and joined`);
    }
  }
  assert.ok(made > 25 && turned > 5, `${made} cuts were made, ${turned} of them where the view stood on another copy`);
});

test('cuts and sliders under a print without colours: the next print that has some has those that it would have had somebody looked at each step', (t) => {
  // (the assignment waits there, and after a cut the next piece was laid over one of the shape of before the slider: of 32 ways 16 ended in other colours, and a slider that came after the cut did the same)
  let made = 0;
  for (const [sig, law] of [['3333', 'c3.0.1.2'], ['22222', 'c2.0.1.1.0_t2.1.0.0.1'], ['222∞', 'c2.1.0.1'], ['o22', 'c2.1.0.0']]) for (const order of ['a slider, a cut', 'a cut, a slider', 'a slider, a cut, a slider']) for (let k = 0; k < 4; k++) {
    const goes = (looks) => {
      const it = pageOf(t, sig, law, true, true), { m, page, lot } = it, pairs = () => piecesOf(m).filter((p) => p.ends.length > 3).flatMap(({ ends }) => ends.flatMap((x, i) => ends.slice(i + 1).map((y) => [x, y])));
      for (let i = 0; i < 5 * k; i++) lot();
      it.go(1 + 3 * lot());
      page.print.kind = 'weave';
      for (const what of order.split(', ')) {
        if (what === 'a slider') it.slider(0.8 + 2.4 * lot(), 24, noop); else {
          if (!pairs().length) it.join();
          const all = pairs(), was = m.st;
          it.cutRound(...all[Math.floor(all.length * lot())]);
          if (m.st !== was) made++;
        }
        assert.equal(it.look(), null, `${sig}: the assignment waits`);
        if (looks) { it.take('clocks'); assert.ok(it.look()); page.print.kind = 'weave'; }
      }
      return ['clocks', 'jets'].map((kind) => { it.take(kind); return it.look(); }).concat(it.says());
    };
    assert.deepEqual(goes(false), goes(true), `${sig} under ${law}, ${order}, ${k}`);
  }
  assert.ok(made > 60, `${made} cuts`);
});

// ---- 2222: flat, and yet it can be cut. Told from the first two of its points as it opens, and from the two that a cut went round after that (flat.js); an assignment went by the two, and any other cut put out all its colours and
// times. A reader of the pass over the page told of it, Fri 25 Dec 2026.
const PILLOW_LAWS = ['c2.1.0.0_t2.0.0.1', 'c2.0.1.1', 'p3.102.021.102', 't2.r0.1.r0', 'c4.2.0.2_t4.2.2.0'], ENDS = [0, 1, 2, 3].flatMap((a) => [0, 1, 2, 3].filter((b) => b !== a).map((b) => [a, b]));
/** The jets of 2222 near the middle of the picture, by their place, their heading and their point: the colour of each, its part of the period, and whether its round runs backwards. */
function jetsSeen(m, d) {
  const V = m.st.view, out = new Map(), round = (v) => (Math.round(v * 40) / 40 + 0).toFixed(2);
  for (const j of buildJets(m, d).jets) for (const { M, t, A } of d.syms) for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    const u = M[0] * j.uv[0] + M[1] * j.uv[1] + t[0] + a, v = M[2] * j.uv[0] + M[3] * j.uv[1] + t[1] + b, p = apply(V, [u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1], 1]);
    if (Math.hypot(p[0], p[1]) > 1.6) continue;
    const h = apply(V, [A[0] * j.ahead[0] + A[1] * j.ahead[1], A[2] * j.ahead[0] + A[3] * j.ahead[1], 0]);
    out.set(`${round(p[0])} ${round(p[1])} ${round(h[0])} ${round(h[1])} ${j.fi}`, `${j.tccNow} ${j.tph}${j.tback ? ' back' : ''}`);
  }
  return out;
}

test('2222: a cut about any two of its points leaves every scroll its colour and its time, wherever the pattern has been slid; and so do a Join, the next cut, and a slider that comes back', (t) => {
  let made = 0;
  for (const law of PILLOW_LAWS) for (const kind of ['clocks', 'scrolls']) {
    const it = pageOf(t, '2222', law, false, true), { m, page, lot } = it;
    page.print.kind = kind;
    for (const [a, b] of ENDS) {
      pan(m, [0, 0], [6 * lot() - 3, 6 * lot() - 3]);
      const right = it.look(), was = m.st, says = `${law} in the ${kind}, cut about ${a} and ${b}`;
      it.cutRound({ f: a }, { f: b });
      assert.notEqual(m.st, was, says); made++;
      assert.equal(it.look(), right, says);
      assert.ok(it.says(), `${says}: the address has the assignment`);
      // (a place by the surface's own slides: a Twist slides the view along with it, and back by another way)
      const { len, tw } = m.st, inside = () => { const { v1, v2 } = modelOf(m.st), base = it.piece(), { tc } = it.planOn(base); return PLACES.map(([x, y]) => valKey(tc.vals[tcLocate(tc, [x * v1[0] + y * v2[0], y * v2[1], 1]).vi])).join(' '); }, at = inside(), then = it.says();
      for (const steps of [1, 7]) { for (const [l, w] of [[1.1 + 2 * lot(), lot() - 0.5], [len, tw]]) { const from = [m.st.len, m.st.tw]; for (let k = 1; k <= steps; k++) { setLen(m, 1, from[0] + ((l - from[0]) * k) / steps); setTw(m, 1, from[1] + ((w - from[1]) * k) / steps); it.look(); } } assert.equal(inside(), at, `${says}: a slider there and back in ${steps} steps`); assert.equal(it.says(), then, says); }
      const cut = it.look(); it.join(); assert.equal(it.look(), cut, `${says}: and joined`);
    }
  }
  assert.equal(made, 120);
});

test('2222: the slides that a moving picture is wrapped by leave each scroll its colour and its time after a cut too', (t) => {
  // (the offsets are said for the piece that the scrolls stand on, and that is another than the surface's own since a cut)
  let own = 0;
  for (const law of PILLOW_LAWS) for (const [a, b] of ENDS) {
    const it = pageOf(t, '2222', law, false, true), { m } = it;
    it.look(); it.cutRound({ f: a }, { f: b }); it.look();
    const asked = () => planeSublatticeVectors(m, modelOf(m.st), 'clocks'), holds = (slides, says) => {
      const { tc } = it.planOn(it.piece()), at = ([x, y]) => valKey(tc.vals[tcLocate(tc, [x, y, 1]).vi]);
      for (const [dx, dy] of slides) for (const [x, y] of PLACES) assert.equal(at([x + dx, y + dy]), at([x, y]), `${law}, cut about ${a} and ${b}${says}`);
    };
    const slides = asked(); holds(slides, '');
    const [[x, y], [z, w]] = slides; own += Math.abs(x * w - y * z) < 4.01;
    // (asked before anybody has a plan, as in the first picture of a link, and again by the same words once there is one)
    tcSet({ ...tcParse(it.says()), sig: tcSigOf(m) }); asked(); it.look(); holds(asked(), ', and opened from its link');
  }
  assert.ok(own < 60, 'with most laws the pattern returns after more than one of the bare slides');
});

test('2222: a cut leaves every jet its colour and its time, and the scrolls that are taken after it have those of the picture that was there', (t) => {
  let near = 0, borders = 0;
  for (const law of PILLOW_LAWS) for (const [a, b] of ENDS) {
    const it = pageOf(t, '2222', law), { m, fluid } = it, says = `${law}, cut about ${a} and ${b}`;
    it.take('jets'); pan(m, [0, 0], [0.3, -0.2]);
    const before = jetsSeen(m, fluid.getDomain()), V = m.st.view.slice(), { tc: old } = fluid.getDomain();
    it.cutRound({ f: a }, { f: b });
    const after = jetsSeen(m, fluid.getDomain());
    assert.ok(before.size > 12, says);
    for (const [place, what] of before) assert.equal(after.get(place), what, `${says}: the jet at ${place}`);
    // (each scroll at its new place: the colour and the time that the copy there had. A scroll may come to stand on the border of two)
    it.take('clocks');
    const { tc } = it.planOn(it.piece()), { base, p0 } = tc, inPicture = (q) => apply(m.st.view, q), there = (p) => { const x = p[0] - V[2], y = p[1] - V[5]; return [V[0] * x + V[3] * y, V[1] * x + V[4] * y, 1]; };
    for (const s of [1, -1]) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const q = [s * p0[0] + i * base.e1[0] + j * base.e2[0], s * p0[1] + i * base.e1[1] + j * base.e2[1], 1], w = there(inPicture(q)), now = valKey(tc.vals[tcLocate(tc, q).vi]);
      const round = [[0, 0], [1e-6, 0], [0, 1e-6], [-1e-6, 0], [0, -1e-6]].map(([x, y]) => valKey(old.vals[tcLocate(old, [w[0] + x, w[1] + y, 1]).vi]));
      assert.ok(round.includes(now), `${says}: a scroll has ${now}, and there was ${round[0]}`);
      if (new Set(round).size > 1) borders++; else near++;
    }
  }
  assert.ok(near > 4 * borders, `${near} scrolls, and ${borders} on a border`);
});

test('2222: after any cuts and sliders its link opens it with the colours and the times that it had, and Start over gives it those of its beginning again, and the offsets', (t) => {
  for (const law of PILLOW_LAWS) for (const kind of ['clocks', 'jets']) for (const cuts of [1, 3]) for (const what of ['its link', 'Start over']) {
    if (what === 'its link' && kind === 'jets') continue;
    const it = pageOf(t, '2222', law, false, true), { m, page, lot } = it, says = `${law} in the ${kind}, ${cuts} cuts: ${what}`;
    it.take(kind);
    const first = it.look(), words = it.says();
    for (let n = 0; n < cuts; n++) { if (m.st.vis) it.join(); it.cutRound(...ENDS[Math.floor(12 * lot())].map((f) => ({ f }))); it.look(); setLen(m, 1, 1 + 2 * lot()); setTw(m, 1, lot() - 0.5); it.take(kind); it.look(); }
    pan(m, [0, 0], [lot(), lot()]);
    if (what === 'its link') { const right = it.look(); assert.equal(pageOf(t, '2222', it.says(), false, true, decode(`${encode(m)}&v=${viewToken(m)}`), page.print.scrollFrame).look(), right, says); continue; }
    // (page-load.js: another state, and the scrolls stand where the surface puts them)
    m.st = makeModel(sigOf(m)).st; page.print.scrollFrame = null; it.take(kind);
    assert.equal(it.look(), first, says); assert.equal(it.says(), words, says);
  }
});

/** The passes by which the fields of one piece are laid over the next (fluid-gl-fold.js, runRemapE), as the card is told of them while `act` goes on: [{ uIsVel, uEuclidU, uEuclidT }, …]. `after`: what that program is left with;  `lit`: after so many of all passes the ink was laid with its sparks for the eye, and `over`: after so many the last field was carried over. */
function carriedBy(card, act) {
  const said = {}, passes = Object.assign([], { after: said, lit: -1, over: -1 });
  let program = null, n = 0;
  Object.assign(card, { useProgram(p) { program = p; }, drawArrays() { n++; if (program?.uniforms?.includes('uShown')) passes.lit = n; if (program?.uniforms?.includes('uEuclidU') && said.uMode === 1) { passes.over = n; passes.push(structuredClone({ ...said })); } } });
  for (const what of ['uniform1i', 'uniform3f', 'uniform4f']) card[what] = (at, ...v) => { if (at) said[at.name] = v.length > 1 ? v : v[0]; };
  try { act(); } finally { for (const what of ['useProgram', 'drawArrays', 'uniform1i', 'uniform3f', 'uniform4f']) delete card[what]; }
  return passes;
}
const REMAP = shader(REMAP_FS), part = (v) => v - Math.floor(v), apartBy = (v, w) => Math.abs(part(v - w + 0.5) - 0.5);

// (the ink was laid over by the sides of the two pieces alone, and leapt. Stopped it stayed so: blue and orange had changed places at all nine nozzles that showed any. The reader of this mend, Sat 26 Dec 2026)
test('2222: a cut leaves the ink of the Jets where it is in the picture, and the flow its way, whether they run or are stopped, with an assignment and without', () => {
  let made = 0, stays = 0, far = 0, turned = 0, sparks = 0;
  for (const law of ['c2.1.0.0_t2.0.0.1', 'c2.0.1.1', 'c4.2.0.2_t4.2.2.0', '']) for (const stopped of [true, false]) for (const [a, b, ...slid] of [...ENDS, [0, 1, 2.4, 0.4], [0, 1, 1.7, -0.45], [3, 2, 0.9, 0.3], [1, 2, 3.1, -0.2]]) {
    const it = pageOf(undefined, '2222', law || 'c2.1.0.0'), { m, fluid } = it, says = `${law || 'no assignment'}, cut about ${a} and ${b}${slid.length ? ` at ${slid}` : ''}, ${stopped ? 'stopped' : 'running'}`;
    try {
      if (!law) tcClear();
      it.take('jets'); if (slid.length) { setLen(m, 1, slid[0]); setTw(m, 1, slid[1]); fluid.ensureDomain(true, null, { force: true }); }
      fluid.gl.setSpecks({ n: 9 }); fluid.gl.step(1 / 60); it.stop(stopped); pan(m, [0, 0], [0.3, -0.2]);
      const was = fluid.getDomain(), V = m.st.view.slice(), passes = carriedBy(it.card, () => it.cutRound({ f: a }, { f: b })), now = fluid.getDomain(), W = m.st.view, back = (M, [x, y], z = 1) => { const p = x - z * M[2], q = y - z * M[5]; return [M[0] * p + M[3] * q, M[1] * p + M[4] * q]; };
      // (the piece is the new one at once, whichever points the cut is about: a slider's may wait a picture or two)
      assert.equal(fluid.getDomainKey(), domainShapeKey(m), says);
      // (a cut that is there already leaves the surface told as it was, and the piece is the same)
      if (now === was) { stays++; assert.equal(passes.length, 0, says); assert.deepEqual([m.st.view, Math.abs(a - b)], [V, 1], `${says}: it is told as it was`); continue; }
      const kinds = passes.map((p) => p.uIsVel); assert.deepEqual(kinds.slice(0, 3), [1, 1, 0], `${says}: the flow, its pressure and the ink`); made++;
      // (what the eye is given is the ink with the sparks in it, which a step makes, and a stopped print has none; and a plain copy that is made later goes aside by nothing)
      assert.ok(passes.lit > passes.over, `${says}: the ink is laid for the eye again after it has been carried over`); assert.deepEqual(passes.after.uEuclidT, [0, 0, 0], says);
      const uvIn = (d, [x, y]) => [d.inv[0] * x + d.inv[1] * y, d.inv[2] * x + d.inv[3] * y], wind = [0.31, -0.72], blows = apply(V, [...wind, 0]);
      passes.forEach((pass, k) => {
        // (the layer of the sparks goes over by a picture beside it, and back from there as it is)
        if (k === 4 && pass.uIsVel === 0) { assert.deepEqual([pass.uEuclidU, pass.uEuclidT], [[1, 0, 0, 1], [0, 0, 0]], says); return; }
        for (const [i, j] of [[3.5, 8.5], [11.5, 1.5], [6.5, 13.5]]) {
          // a place of the new piece, where that is in the picture, and where the old one had it
          const uv = [i / 16, j / 16], p = apply(W, [uv[0] * now.e1[0] + uv[1] * now.e2[0], uv[0] * now.e1[1] + uv[1] * now.e2[1], 1]), had = uvIn(was, back(V, p));
          if (pass.uIsVel === 2) {
            // (a spark's place is kept as such: from the old one to the new)
            const { o } = REMAP.run({ ...pass, uRes: 16, gl_FragCoord: [i, 0.5, 0, 1], uSrc: () => [part(had[0]), part(had[1]), 1, 7] });
            assert.ok(apartBy(o[0], uv[0]) < 1e-5 && apartBy(o[1], uv[1]) < 1e-5 && o[2] === 1 && o[3] === 7, `${says}: a spark goes from ${had} to ${o}, and is at ${uv}`); sparks++; continue;
          }
          const { o } = REMAP.run({ ...pass, uRes: 16, gl_FragCoord: [i, j, 0, 1], uSrc: ([x, y]) => [...wind, x, y] });
          assert.ok(apartBy(o[2], had[0]) < 1e-5 && apartBy(o[3], had[1]) < 1e-5, `${says}, pass ${k}: at ${uv} it has what was at ${o.slice(2)}, and that place was at ${had}`);
          // (the flow blows on the same way in the picture; what has no direction stays as it is)
          const w = k === 0 ? apply(W, [o[0], o[1], 0]) : [o[0], o[1]], right = k === 0 ? blows : wind; assert.ok(Math.hypot(w[0] - right[0], w[1] - right[1]) < 1e-5, `${says}, pass ${k}: ${w} and not ${right}`);
          if (k === 2 && Math.hypot(apartBy(o[2], uv[0]), apartBy(o[3], uv[1])) > 0.1) far++;
          if (k === 0 && Math.hypot(o[0] - wind[0], o[1] - wind[1]) > 0.1) turned++;
        }
      });
    } finally { it.end(); }
  }
  assert.ok(made > 60 && stays > 0 && far > 100 && turned > 100 && sparks > 100, `${made} pieces made, ${stays} as they were; ${far} places of the ink lay elsewhere in the old one, the flow was turned at ${turned}; ${sparks} sparks`);
});

test('2222: neither the hand that holds the flow to an offset nor the film of a time reversal goes on after a cut with what it has kept of the plane of before', (t) => {
  let cuts = 0;
  for (const law of ['t2.1.0.0', 'c2.0.1.1', 't2.r0.1.r0', 't4.r3.r1.r2']) for (const [a, b] of ENDS) {
    const it = pageOf(t, '2222', law), { fluid } = it, keysOf = ({ tc: { hold, turn } }) => [hold?.key, turn?.key];
    it.take('jets'); const was = fluid.getDomain(), had = keysOf(was); assert.ok(had.some(Boolean), law);
    it.cutRound({ f: a }, { f: b }); if (fluid.getDomain() === was) continue;
    keysOf(fluid.getDomain()).forEach((key, i) => { if (key || had[i]) assert.notEqual(key, had[i], `${law}, cut about ${a} and ${b}`); }); cuts++;
  }
  assert.ok(cuts > 30, `${cuts}`);
});

// (their film is of the piece that goes: at a cut of the stopped Jets half of the picture went dark, and stayed so, on every surface that can be cut)
test('where time turns round a cut of the stopped Jets has their picture made anew, with what the jets that run backwards have caught; while they run it is carried over', (t) => {
  for (const [sig, law, a, b] of [['2222', 'c2.1.0.0_t2.r0.0.0', 0, 3], ['2222', 't2.r0.1.r0', 1, 2], ['22222', 'c2.1.0.1.0_t2.r0.0.r0.0', 0, 3], ['22222', 'c2.1.1.0.0', 0, 3]]) for (const stopped of [true, false]) {
    const it = pageOf(t, sig, law), { gl } = it.fluid, had = gl.setDomain, kept = [], says = `${sig}, ${law}, ${stopped ? 'stopped' : 'running'}`;
    gl.setDomain = (piece, how) => { kept.push(!!how.preserve); return had(piece, how); };
    it.take('jets'); it.stop(stopped); kept.length = 0;
    it.cutRound({ f: a }, { f: b });
    assert.deepEqual(kept, [!(stopped && law.includes('r'))], says);
    // (and a Join, which leaves the piece as it is, takes nothing away)
    it.join(); it.look(); assert.ok(kept.slice(1).every(Boolean), `${says}: and joined`);
  }
});

/** The values of the copies on which forty points of the page's own shape lie, by the plan of the print that is up: which colours are where on it. */
function onShape({ m, piece, planOn }, figure = createBodyFigure(m)) {
  const { mesh, home } = figure.record(m), { places } = mesh.at(1), { tc } = planOn(piece());
  return Array.from({ length: 40 }, (_, i) => valKey(tc.vals[tcLocate(tc, apply(home, [places[111 * i], places[111 * i + 1], 1])).vi])).join(' ');
}
const wordOf = (m, page = null) => { const word = tcCopyWord(tcStanding(m.st), page); return word && `&copy=${word}`; };

// (the shape guessed by which points the surface was told: any guess shows the same pattern, but another copy of it. On a phone, where the 3D view is not in sight while he cuts, the blue figure came back orange; and so did
// the figure of a link, and another tile lay open in the middle of its Unfold. The reader of this mend, Sat 26 Dec 2026)
test('2222: the shape that is made after a cut has each colour and each time where the shape had it before, and so has the one of its link, after a second cut and a slider too', (t) => {
  let said = 0, silent = 0;
  for (const law of PILLOW_LAWS) for (const [k, [a, b]] of ENDS.entries()) {
    const it = pageOf(t, '2222', law, false, true), { m, page, lot } = it, says = `${law}, cut about ${a} and ${b}`;
    let right = onShape(it);
    const [c, d] = ENDS[(5 * k + 3) % 12];
    for (const ends of [[a, b], [c, d]]) {
      it.cutRound(...ends.map((f) => ({ f }))); it.look();
      it.join(); it.look();
      assert.equal(onShape(it), right, `${says}, ${ends}`); assert.equal(onShape(it, whole(figureAhead(m))), right, `${says}, ${ends}: made ahead`);
      // (a slider pulls the scrolls apart, and by the edge between two of them a place comes to the other one)
      setLen(m, 1, 1 + 2 * lot()); setTw(m, 1, lot() - 0.5); it.look(); right = onShape(it);
    }
    // the page that its link opens (page-load.js): the word is read before the shape is made
    const hash = `#${encode(m)}&v=${viewToken(m)}${wordOf(m)}`, again = decode(hash.slice(1)), { copy } = lookOf(hash, again, { prints: [], eye0: {}, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' });
    if (wordOf(m)) said++; else silent++;
    assert.equal(copy ? `&copy=${copy}` : '', wordOf(m), `${says}: the word is read`);
    tcStandOn(again.st, copy);
    const link = pageOf(t, '2222', it.says(), false, true, again, page.print.scrollFrame);
    assert.equal(onShape(link), right, `${says}: by its link, ${hash}`); assert.equal(wordOf(again), wordOf(m), `${says}: which says the same again`);
  }
  assert.ok(said > 30 && silent > 0, `${said} links say how it was told, and for ${silent} it goes without saying`);
});

test('2222: six numbers in an address that are of no pillow, or of one that is told from other points, change nothing', () => {
  const opts = { prints: [], eye0: {}, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' }, formOf = (m) => createBodyFigure(m).formOf(m);
  for (const [e, ok, ...others] of [['01.32_2_0_0', '-1_0_0_-1_0_1', '1_0_0_1_0.5_0', '2_0_0_1_0_0', '1_0_0_1_0', '1_0_0_1_0_0_0', '1_0_0_1_0_0.3', '0_0_0_0_0_0', 'a_0_0_1_0_0'], ['02.13_2.82843_0.25_0', '-1_-1_1_0_1_0', '-1_-1_1_0_0.5_0', '1_0_0_1_0_0', '-1_0_0_-1_0_0']]) {
    const m = decode(`k=2222&e=${e}`), bare = formOf(m), read = (word) => { const n = decode(`k=2222&e=${e}`); tcStandOn(n.st, lookOf(`#k=2222&e=${e}&copy=${word}`, n, opts).copy); return n; };
    assert.notEqual(formOf(read(ok)), bare, `${e}: ${ok} is one`);
    for (const word of others) { const n = read(word); assert.equal(formOf(n), bare, `${e}: ${word}`); assert.equal(wordOf(n), '', `${e}: ${word}`); }
  }
});

test('the pencil\'s ink over the Clocks has a piece of its own after a cut, and the offsets are said for the scrolls\' piece alone: once, and not anew in every picture', (t) => {
  // (each time the page is told, and waits with its address until nothing has changed for a quarter of a second)
  for (const [sig, law, a, b] of [['2222', 'c2.0.1.1', 0, 2], ['2222', 'c2.1.0.0_t2.0.0.1', 1, 2], ['3333', 'c3.1.0.0', 0, 2], ['22222', 'c2.1.1.0.0', 0, 3]]) {
    const it = pageOf(t, sig, law, false, true), { fluid } = it, says = `${sig}, ${law}, cut about ${a} and ${b}`;
    it.cutRound({ f: a }, { f: b }); it.look();
    const words = it.says();
    fluid.setMode('draw'); fluid.ensureDomain(true); it.look();
    assert.ok(fluid.getDomain()?.tc, `${says}: the ink has its piece`);
    const said = tcGet();
    for (let k = 0; k < 4; k++) { fluid.ensureDomain(true); assert.equal(tcGet(), said, `${says}: after the ink`); it.look(); assert.equal(tcGet(), said, `${says}: after the scrolls`); }
    assert.equal(it.says(), words, says);
  }
});
