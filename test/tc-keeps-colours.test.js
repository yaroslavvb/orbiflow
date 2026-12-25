// "Time + Color" on a hyperbolic surface, through what the page does with it: a slider that goes away and comes back, a cut, and the Clocks and the Jets one after the other. Each place keeps its colour and its time,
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
import { baseFluidDomain, picToDomMatrix, picToPieceRaw, tcAddressText, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { cutsOf, makeModel, piecesOf, refresh, rootAt, ROOT_NEAR, setLen, settle, shift } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { tcLocate, tcStanding } from '../src/tc-kernel.js';
import { tcClear, tcInfo, tcParse, tcSet, tcSetLiveTest, tcUid } from '../src/tc-store.js';
import { valKey } from '../src/tc-group.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { resetFlags } from '../src/flags.js';
import { takesTc } from '../src/print-kinds.js';
import { I3 } from '../src/gl-math.js';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { rng } from './support.js';

const noop = () => {}, quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) });
const onH = (x, y) => [x, y, Math.hypot(1, x, y)], PLACES = [[0, 0], [0.4, 0.1], [-0.3, 0.5], [0.9, 0.7], [-1.1, 0.2], [-0.5, -1.4], [2, 1], [-2, 1.5]].map(([x, y]) => onH(x, y));

/** A page with the surface `sig` under the assignment `law`, opened in the Jets, and with the Clocks taken after that, as the page opens with them: the Jets' loop has its piece. (bare: opened in the Clocks, and it has none) */
function pageOf(t, sig, law, cut = false, bare = false) {
  const canvas = fakeCanvas({ gl: createProxyMockGl(), getAttribute() {}, without: ['parentElement', 'remove'] }), globals = swapGlobals({ document: { createElement: () => canvas } });
  t.after(() => { globals.restore(); tcClear(); resetFlags(); tcSetLiveTest(null); });
  resetFlags(); tcSetRetryMs(0); tcClear();
  const m = makeModel(sig), page = createPageState(), { print } = page, viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  page.view.m = m; print.kind = 'jets';
  // (as page.js has it: under another print the assignment waits, and nobody has a plan)
  tcSetLiveTest(() => takesTc(print.kind));
  const fluid = createFluidLoop({
    canvas: fakeCanvas({ without: ['width', 'height', 'style', 'getContext', 'addEventListener', 'remove'] }), getModel: () => m, getPrintKind: () => print.kind, getChartKind: () => 'disc', getUhpAngle: () => 0,
    isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: noop, getDisc: () => quiet({ rect: () => ({ width: 800, height: 600 }), paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
  });
  const ask = { fluidy: () => print.kind === 'jets', viewOf, isFeat: (e) => e.f !== undefined, onBand: () => false }, parts = { fluid, stage: quiet({ eye: null }), disc: quiet(), pane: quiet(), aim: { aim: {} }, meters: { getSkipLog: () => null } };
  for (const k of ['body', 'printMenu', 'charts', 'url', 'popups', 'words', 'cards', 'layout', 'print', 'loop', 'scene']) parts[k] = quiet();
  parts.timeColor = createPageTimeColor({ page, ask, parts, dom: { $: () => null } });
  const cuts = createPageCuts({ page, ask, parts }), lot = rng(17);
  const it = {
    m, page, fluid, lot,
    cutRound(x, y) { page.figure.L = build(viewOf()); page.choice.sel = [x, y]; cuts.cutNow(); },
    join() { for (const { id } of cutsOf(m)) { page.figure.L = build(viewOf()); cuts.joinNow(id); } },
    take(kind) { print.kind = kind; if (kind === 'jets') fluid.ensureDomain(true, null, { force: true }); },
    /** The value of the copy that each of a few places of the picture lies on, for the print that is up; null where there is no plan. */
    look() {
      if (print.kind === 'jets') { const d = fluid.getDomain(), T = d.tc && mul(d.midInv || I3, picToDomMatrix(m, d).M); return T && valuesAt(d.tc, T); }
      const base = parts.timeColor.scrollBase(), tc = parts.timeColor.clocksPlan(m, base)?.tc;
      return tc ? valuesAt(tc, pieceFrames({ rawToPiece: picToPieceRaw }, m, base, tc).toPieceM) : null;
    },
    go(d, a = m.st.elementary ? 0 : 6.28 * lot()) { for (let k = 0; k < 16; k++) { shift(m, mul(mul(rot(a), tx(d / 16)), rot(-a))); if (!m.st.elementary && !(rootAt(m)[2] < ROOT_NEAR)) settle(m); it.look(); } },
    slider(to, steps, each = it.look) { const [{ id, len }] = cutsOf(m); for (let k = 1; k <= steps; k++) { setLen(m, id, len + ((to - len) * k) / steps, true); refresh(m); each(k); } setLen(m, id, to); each(steps); },
    says: () => tcAddressText(m),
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
const valuesAt = (tc, T) => PLACES.map((x) => valKey(tc.vals[tcLocate(tc, apply(T, x)).vi])).join(' ');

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
