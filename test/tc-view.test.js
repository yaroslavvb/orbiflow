// "Time + Color" on a hyperbolic surface: a place of the pattern has one colour and one time, whoever looks at it and from wherever (tc-kernel.js, tcViewInto).
//
// The picture is told from one tile of the pattern after another as it is moved, and the copy it stands on is counted on with each. The Surface wears pictures that are seen from a place of their own (torus-print.js,
// through): the closed figure's, and the open tile's of Unfold. On Thu 24 Dec 2026, as a hand came to slide that tile, those were found to stand on another copy than the Pattern in every second view, and the colours of
// the whole picture changed at a stroke where Unfold goes over from the one to the other. The page itself opens on ∗642 under an assignment.
//
// A place is marked in the picture here and goes with it, by the motion alone. At each look it is asked on which copy the kernel has it, and where in the surface's own piece: the same as at the first.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decode, doCut, doJoin, cutsOf, fence, funnelDepth, cuspDepth, makeModel, nameView, piecesOf, recentre, refreshView, restand, rootAt, ROOT_NEAR, setLen, setTw, settle, shift, sigOf } from '../src/model.js';
import { apply, inv, matDiff, mul, rot, tx } from '../src/hyp.js';
import { buildFluidDomain, baseFluidDomain, picToDomMatrix, picToPieceRaw, tcAddressText, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { pieceFrames } from '../src/print-canvas.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { valKey } from '../src/tc-group.js';
import { crossInk, wheelCode } from '../src/color-sym.js';
import { I3 } from '../src/gl-math.js';
import { whole } from '../src/in-steps.js';
import { makeOpen, openShape } from '../src/open-unfold.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { moved } from '../src/open-hand.js';
import { restoreGeoPose, snapGeoPose, stepAndSettleProbe } from '../src/play-cusp.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPageState } from '../src/page-state.js';
import { roomiestAngle } from '../src/uhp-angle.js';
import { tilesWithin } from '../src/tile-walk.js';
import { wayTo } from '../src/tile-locate.js';
import { stepOf } from '../src/tree.js';
import { rng } from './support.js';
import { swapGlobals } from './_dom.js';

tcSetRetryMs(0);
const slideBy = (d, a) => mul(rot(a), mul(tx(d), rot(-a))), onH = (x, y) => [x, y, Math.hypot(1, x, y)];

/** The value v of a copy as the picture shows it, on a piece `d` whose walls carry the colours (src/tc-inks.js): in those of the copy that the picture stands on, `perm`. */
const shownAs = (d, perm, v) => { const [k, flip] = crossInk(d.colorSym, perm, wheelCode(v.p)), n = v.p.length; return { ...v, p: v.p.map((_, c) => (((flip ? k - c : c + k) % n) + n) % n) }; };

/** The surface `sig` under the assignment `law`, with a place marked on its pattern. The Jets' own piece has the plan, or, where that has too many copies for a fluid, the Clocks' */
function under(sig, law) {
  const m = decode('k=' + sig);
  tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const it = {
    m, at: onH(0.12, 0.05), anew: 0,
    /** Its plan, made for the surface as it is now. */
    plan() { it.base = baseFluidDomain(m); it.jets = buildFluidDomain(m); it.tc = it.jets.tc || tcPlanOn(m, it.base)?.tc; assert.ok(it.tc, `${sig} takes ${law}`); },
    /** The picture goes by M, as page-camera.js moves it, and the place goes with it. */
    move(M) { shift(m, M); it.at = apply(M, it.at); if (!m.st.elementary && !(rootAt(m)[2] < ROOT_NEAR)) { settle(m); it.anew++; } },
    slide(d, a, steps) { for (let k = 0; k < steps; k++) it.move(slideBy(d / steps, a)); },
    /** The copy that the place `x` of the picture lies on, by its value, and where it lies in the surface's own piece. */
    look(x = it.at) {
      const { jets, base, tc } = it, P = jets.tc && picToDomMatrix(m, jets), T = P ? mul(jets.midInv || I3, P.M) : pieceFrames({ rawToPiece: picToPieceRaw }, m, base, tc).toPieceM;
      const y = apply(T, x), { vi, f } = tcLocate(tc, y), p = apply(f, y);
      return { value: valKey(jets.times ? shownAs(jets, P.colorPerm, tc.vals[vi]) : tc.vals[vi]), x: p[0], y: p[1] };
    },
    /** And as it is seen from `from` for a moment: torus-print.js, through. */
    from(from) { const was = m.st.view; m.st.view = from; refreshView(m); try { return it.look(apply(mul(from, inv(was)), it.at)); } finally { m.st.view = was; refreshView(m); } },
  };
  it.plan();
  return it;
}
const same = (a, b) => a.value === b.value && Math.hypot(a.x - b.x, a.y - b.y) < 1e-4;

// (the page's own opening first. On 237 no shift of the colours fits, and its 168 motions of seven are more copies than a fluid has room for: the Scrolls and the Clocks have them)
const LAWS = [['*642', 'c2.0.0.1_t2.0.0.1'], ['3333', 'c3.0.1.2'], ['23∞', 'c3.1.0_t2.0.1'], ['o3', 'c3.1.0'], ['237', 'p7.1234560.0615342']];

test('of 40 views by lot, and slides of a hand on the open tile, none has a place on another copy: not in the closed figure\'s own picture, nor in the tile\'s, nor in the Pattern after them', () => {
  for (const [sig, law] of LAWS) {
    const lot = rng(24), wrong = { closed: 0, pressed: 0, slid: 0, pattern: 0 };
    let anew = 0;
    whole(makeOpen(decode('k=' + sig)));
    for (let n = 0; n < 40; n++) {
      const it = under(sig, law), { m } = it;
      it.slide(2.6 * lot(), 6.28 * lot(), 12); shift(m, rot(6.28 * lot())); it.at = onH(0.3 * lot(), 0.3 * lot());
      const right = it.look(), closed = printedUnfold(m), tile = (hand) => openShape(m, printedUnfold(m, null, hand), false, 1, hand), first = tile(null);
      const count = (what, seen) => { if (!same(seen, right)) wrong[what]++; };
      if (closed.from) count('closed', it.from(closed.from));
      count('pressed', it.from(first.from));
      count('pattern', it.look());
      // (a hundred moves and more, and no picture between them: what the tile wears stands under the hand)
      let hand = null;
      for (let k = 0; k < 3; k++) {
        const a = 6.28 * lot(), d = 0.4 + 1.6 * lot(), steps = 30 + Math.floor(70 * lot()), M = slideBy(d / steps, a);
        for (let i = 0; i < steps; i++) { const before = { view: m.st.view, root: m.st.root, zoom: 1, off: [0, 0], goes: first.goes }; it.move(M); hand = moved(hand, M, before); }
        count('slid', it.from(tile(hand).from));
      }
      count('pattern', it.look());
      anew += it.anew;
    }
    assert.deepEqual(wrong, { closed: 0, pressed: 0, slid: 0, pattern: 0 }, `${sig}: so many of 40 views, and of 120 slides, with the place on another copy`);
    assert.ok(anew > 30, `${sig}: the picture was told from other tiles meanwhile (${anew} times)`);
  }
  tcClear();
});

test('a motion that is tried and taken back leaves the view on its copy: a step too deep into a cusp, and Play\'s looks ahead of itself', () => {
  // the camera of the page (page-camera.js, keepView)
  {
    const it = under('23∞', 'c3.1.0_t2.0.1'), { m } = it, noop = () => {}, page = createPageState(), none = new Proxy({}, { get: () => noop }), globals = swapGlobals({ requestAnimationFrame: () => 1, cancelAnimationFrame: noop });
    page.view.m = m; page.view.chartKind = 'disc';
    let back = 0, turned = 0;
    const camera = createPageCamera({
      page, ask: { patZoomMin: () => 1, clampPatZoom: (z) => z, patZoomMax: () => 8, activeSphereChart: noop, activeEuclidChart: noop, lockedRosette: noop },
      parts: {
        fluid: none, disc: { ...none, carry: (S) => { it.at = apply(S, it.at); }, deep: () => null, isElsewhere: () => false }, cuts: { refreshPreview: () => { back++; } }, play: null, openHand: none,
        pane: { pane: none, on: false, B: null, settleAll: () => { const { root, view } = m.st; settle(m); if (m.st.root !== root || m.st.view.some((v, i) => Math.abs(v - view[i]) > 1e-3)) turned++; }, panePush: noop },
        loop: { camAcc: { addH: noop }, isFluidBare: () => false, beforePan: noop, torusPrint: {} }, aim: { railUhp: noop, aimedDisc: noop, railAlong: noop, aims: () => false, aim: {}, aimKept: noop, aimNow: noop },
      },
    });
    const right = it.look(), lot = rng(5);
    for (let k = 0; k < 160; k++) { camera.moveStep({ S: slideBy(0.7, 0.4 * Math.floor(16 * lot())) }, 0, true, true); if (it.at[2] < 60) assert.ok(same(it.look(), right), `after ${k + 1} steps, ${back} of them taken back`); else { it.at = onH(0.12, 0.05); Object.assign(right, it.look()); } }
    globals.restore();
    assert.ok(back > 5 && turned > 5, `${back} steps were taken back, and ${turned} times the view was told from another tile`);
  }
  // (which way the look goes: on some it comes back to a copy of the same colour)
  for (const [sig, law] of [['23∞', 'c3.1.0_t2.0.1'], ['*642', 'c2.0.0.1']]) for (let k = 0; k < 8; k++) {
    const it = under(sig, law), { m } = it, right = it.look(), pose = snapGeoPose(m), { root, view } = m.st;
    for (let i = 0; i < 24; i++) stepAndSettleProbe(m, slideBy(0.3, 0.8 * k));
    assert.ok(m.st.root !== root || m.st.view.some((v, i) => Math.abs(v - view[i]) > 0.1), `${sig}: the look ahead was told from another tile`);
    restoreGeoPose(m, pose);
    assert.ok(same(it.look(), right), `${sig}: after a look ahead of Play's, the way ${k}`);
  }
  tcClear();
});

test('round a tube, whose view is told by whole turns, and along its neighbours with a funnel', () => {
  for (const [sig, law] of [['ff', 'c3.1'], ['xf', 'c3.1'], ['22f', 'c2.0.1'], ['2f*', 'c2.1.0.0']]) {
    const it = under(sig, law), { m } = it, lot = rng(3);
    let right = it.look(), way = 0;
    for (let k = 0; k < 90; k++) {
      it.slide(0.8, m.st.elementary ? 0.05 * lot() : 6.28 * lot(), 3); way += 0.8;
      const C = fence(m); if (Array.isArray(C)) it.at = apply(C, it.at);
      assert.ok(same(it.look(), right), `${sig}: after a way of ${way.toFixed(1)}`);
      if (it.at[2] > 60) { it.at = onH(0.12, 0.05); right = it.look(); }
    }
    assert.ok(!(funnelDepth(m) > 2) && !(cuspDepth(m) > 3));
  }
  tcClear();
});

test('a Join, and the same cut made again, leave every place on its copy; and home again the picture has the colours that it opened with', () => {
  {
    const it = under('3333', 'c3.0.1.2'), { m } = it, { ends } = piecesOf(m).find((p) => p.ends.length > 3);
    it.look(); it.slide(2.1, 1, 12);
    const { id } = doCut(m, ends[0], ends[1]);
    it.plan(); it.look(); it.slide(3.4, 2, 20); it.at = onH(0.2, 0.1);
    const right = it.look();
    doJoin(m, id); it.plan();
    assert.equal(it.look().value, right.value, 'after the Join');
    assert.ok(!cutsOf(m).some((c) => c.id === id));
    doCut(m, ends[0], ends[1]); it.plan();
    assert.equal(it.look().value, right.value, 'and after the cut that was joined');
  }
  for (const [sig, law] of LAWS) {
    const it = under(sig, law), { m } = it, places = [onH(0, 0), onH(0.4, 0.1), onH(-0.3, 0.5), onH(0.2, -0.6)], opened = places.map((x) => it.look(x));
    it.slide(7, 0.6, 40); it.look();
    recentre(m);
    places.forEach((x, i) => assert.ok(same(it.look(x), opened[i]), `${sig}: a place of the picture at home`));
  }
  tcClear();
});

test('Start over gives the surface the colours, the times and the offsets of its beginning again, whatever cuts and sliders came in between and wherever the view went', () => {
  // (the offsets stayed as a cut and its sliders had had them said, for other generators: of a dozen places five to seven came in other colours)
  const lot = rng(6), places = [...Array(24)].map((_, i) => apply(slideBy(0.09 * i, 2.4 * i), onH(0, 0)));
  let said = 0;
  try {
    for (const [sig, law] of [['3333', 'c3.0.1.2'], ['222∞', 'c2.1.0.1'], ['22222', 'c2.0.1.1.0_t2.1.0.0.1'], ['o22', 'c2.1.0.0'], ['222222', 'p3.102.021.102.021.102']]) for (const cuts of [1, 2]) for (const slides of [false, true]) {
      const opened = decode('k=' + sig), look = (m) => { const base = baseFluidDomain(m), { tc } = tcPlanOn(m, base), T = pieceFrames({ rawToPiece: picToPieceRaw }, m, base, tc).toPieceM; return places.map((x) => valKey(tc.vals[tcLocate(tc, apply(T, x)).vi])).join(' '); };
      tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(opened) });
      const first = look(opened), words = tcAddressText(opened);
      for (let m = opened, again = 0; again < 2; again++) {
        for (let n = 0; n < cuts; n++) {
          const { ends } = piecesOf(m).find((p) => p.ends.length > 3) || {};
          if (ends) doCut(m, ends[n % 2], ends[2]);
          look(m);
          if (slides) { shift(m, slideBy(1.5, 6 * lot())); settle(m); for (const { id, len } of cutsOf(m)) for (let k = 1; k <= 8; k++) { setLen(m, id, len + 0.12 * k); look(m); } }
        }
        if (tcAddressText(m) !== words) said++;
        const says = `${sig} under ${law}, ${cuts} cuts${slides ? ', slid and pulled' : ''}${again ? ', once more' : ''}`;
        m = makeModel(sigOf(m));
        assert.equal(look(m), first, says);
        assert.equal(tcAddressText(m), words, says);
      }
    }
  } finally { tcClear(); }
  assert.ok(said >= 10, `${said} of 40 had their offsets said otherwise before that`);
});

test('the Clocks have a place on the copy that the Jets had it on, and so has the piece that comes after a step of a slider, a long one too, and on a tube', () => {
  for (const [sig, law] of [['*642', 'c2.0.0.1_t2.0.0.1'], ['23∞', 'c3.1.0_t2.0.1'], ['3333', 'c3.0.1.2']]) {
    const it = under(sig, law), { m } = it;
    it.look();
    for (let k = 0, turned = 0; k < 6; k++) {
      it.slide(1.7, 0.9 * k, 12); it.at = onH(0.2, 0.1);
      const right = it.look(), jets = it.tc;
      // (the same piece, and a plan of its own: page-time-color.js, clocksPlan)
      it.tc = tcPlanOn(m, jets.base).tc; it.base = jets.base; it.jets = {};
      assert.notEqual(it.tc, jets);
      assert.ok(same(it.look(), right), `${sig}: under the Clocks`);
      if (right.value !== valKey(jets.vals[0])) turned++;
      it.plan();
      assert.ok(same(it.look(), right), `${sig}: and under the Jets again`);
      if (k === 5) assert.ok(turned > 0, `${sig}: the place was on another copy than the first (${turned} times)`);
    }
  }
  for (const [sig, law, step] of [['ff', 'c3.1', 1.01], ['xf', 'c3.1', 1.01], ['3333', 'c3.0.1.2', 1.002], ['3333', 'c3.0.1.2', 2.4]]) {
    const it = under(sig, law), { m } = it, lot = rng(8);
    it.look();
    for (let k = 0; k < 8; k++) {
      it.slide(3.1, m.st.elementary ? 0 : 6.28 * lot(), 16);
      it.at = onH(0.02, 0.01);
      const [cut] = cutsOf(m), { len } = cut || {}, right = it.look();
      if (!cut) { const { ends } = piecesOf(m).find((p) => p.ends.length > 3); doCut(m, ends[0], ends[1]); it.plan(); it.look(); continue; }
      setLen(m, cut.id, len * step); it.plan(); it.look();
      setLen(m, cut.id, len); it.plan();
      assert.equal(it.look().value, right.value, `${sig}: a slider moved by ${step} and back`);
    }
  }
  tcClear();
});

test('the offsets go with a slider however long its steps are: one, five and forty lead to the same map of the symmetries, and no way there is lost', () => {
  // (a hand that is fast, a page that is slow and a press on the slider's far end make long ones. Of 725 ways by lot on forty surfaces 218 led to another map in one step, or to none: Fri 25 Dec 2026. The last four are flat; and
  // of the four before them the first three have two half turns on a pair of pants that is a segment, and the fourth stands on a collar's top. The way that is given is one on which the two half turns changed places)
  let ways = 0;
  for (const [sig, law, ...given] of [['*3232', 'c2.1.1.0.0'], ['o3', 'c3.1.0'], ['oo', 'c2.1.0.0.0'], ['ooo', 'c2.0.0.0.1.1.1'], ['3333', 'c3.0.1.2'], ['22222', 'c2.1.1.0.0'], ['*22222', 'c2.1.0.0.1.0'], ['222∞', 'c2.1.0.1'], ['22*3', 'c2.0.1.0', [1.1, 0.3], [3.1, 0.3]], ['22*2', 'c2.0.1.0', [1.1, 0.3], [3.1, 0.3]], ['2f2', 'c2.1.0', [1.1, 0.3], [3.1, 0.3]], ['3*33', 'c2.1.1.0'], ['o', 'c3.0.1'], ['2222', 'c2.0.0.1'], ['*2222', 'c2.0.0.1.0'], ['2*22', 'c2.0.1.0']]) {
    const lot = rng(12);
    for (let n = 0; n < 5; n++) {
      const [from, to] = n || !given.length ? [[0.8 + 2.7 * lot(), lot() - 0.5], [0.8 + 2.7 * lot(), lot() - 0.5]] : given;
      const by = (steps) => {
        const m = makeModel(sig), at = (s) => { for (const { id } of cutsOf(m)) { setLen(m, id, from[0] + (to[0] - from[0]) * s); setTw(m, id, from[1] + (to[1] - from[1]) * s); } return tcPlanOn(m, baseFluidDomain(m))?.tc; };
        const ends = piecesOf(m).find((p) => p.ends.length > 3)?.ends;
        if (ends && !cutsOf(m).length) doCut(m, ends[0], ends[1]);
        tcClear(); at(0); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
        let tc = at(0);
        if (!tc) return null;
        for (let k = 1; k <= steps; k++) tc = at(k / steps);
        // (what each wall of the piece is worth, by where it leads to)
        return tc ? tc.walls.map(({ w, vi }) => `${(w[0] / w[2]).toFixed(3)} ${(w[1] / w[2]).toFixed(3)}: ${valKey(tc.vals[vi])}`).sort().join('; ') : 'lost';
      };
      const right = by(40);
      if (right === null) continue;
      ways++;
      for (const steps of [1, 5]) assert.equal(by(steps), right, `${sig} under ${law}, from ${from.map((v) => v.toFixed(2))} to ${to.map((v) => v.toFixed(2))} in ${steps}`);
    }
  }
  assert.ok(ways > 70, `${ways} ways`);
  tcClear();
});

test('and none is lost where the walls of the surface stand far off, from one end of a slider to the other', () => {
  // (the way home from a far copy went over a wall that was known to seven digits, and ended up to a unit beside the piece's point; and a mirror eight units off was followed to one a unit beside it. Until Wed 30 Dec 2026 the offsets were lost
  // or another map's after 1,610 of 32,768 such steps, on 166 of 512 ways along a slider, over 55 surfaces of the catalogue and by typed names)
  const wrong = [];
  for (const [sig, law, id] of [['oof', 'c2.1', 1], ['o6*i7*', 'c2.1', 2], ['i6f*33i*', 't2.r0', 1], ['5*9448*2', 'c2.1', 1], ['8*23*3i4', 'c2.1.0.0.1', 2]]) {
    const m = decode('k=' + sig), { len } = cutsOf(m).find((c) => c.id === id), way = (a, b, n) => Array.from({ length: n }, (_, k) => a * (b / a) ** ((k + 1) / n));
    tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    assert.ok(tcPlanOn(m, baseFluidDomain(m)), `${sig} takes ${law}`);
    for (const at of [...way(len, 0.6, 16), ...way(0.6, 7, 32), ...way(7, len, 16)]) {
      setLen(m, id, at);
      const plan = tcPlanOn(m, baseFluidDomain(m));
      if (!plan?.tc.prev) { wrong.push(`${sig} under ${law} at ${at.toFixed(2)}: ${plan ? 'by the places in the list alone' : 'lost'}`); break; }
    }
  }
  assert.deepEqual(wrong, []);
  tcClear();
});

test('every generator of a surface is known by the names of the tiles it leads over, a half turn and a mirror that lay the tile on its own spot too', () => {
  for (const sig of ['3333', 'o3', 'ooo', 'oooo', 'ooof', '*3232', '22*3', '22*2', '22*∞', '22f', '2f2', 'f22', '3*33', '3*22', '4*22', 'x*3', '2*33', 'xxx', '*2323']) {
    // (long handles have generators that lead ten units out, and are known to four places there)
    const m = makeModel(sig), lot = rng(4), most = sig.startsWith('ooo') ? 3.4 : 2.6;
    for (let n = 0; n < 4; n++) {
      if (n) for (const { id } of cutsOf(m)) { setLen(m, id, 0.6 + most * lot()); setTw(m, id, lot() - 0.5); }
      const base = baseFluidDomain(m), { C0, C0inv, domPants: y } = base;
      for (const { M, what } of tcGroup(base).std) {
        const G = mul(mul(C0inv, M), C0), way = wayTo(m.geo, y, G), says = `${sig}: a ${what.type}${what.order ? ' of ' + what.order : ''} that leads ${Math.acosh(Math.max(1, G[8])).toFixed(1)} away`;
        assert.ok(way, says);
        let T = I3, at = { y, par: 0 };
        for (const via of way) { at = stepOf(m.geo, at.y, at.par, via); T = mul(T, at.M); }
        assert.ok(at.y === y && matDiff(T, G) < 1e-3 * G[8], `${says}, by ${JSON.stringify(way)}`);
      }
    }
  }
});

test('and so is a motion that leads far, though its last digits put the tile beside its spot, and a mirror image differs from it by no more than those', () => {
  let far = 0;
  for (const sig of ['22f', '22*3', '2f2', '3*33', '3333', 'o3']) {
    const m = makeModel(sig), { C0, C0inv, domPants: y } = baseFluidDomain(m), std = tcGroup(baseFluidDomain(m)).std.map(({ M }) => mul(mul(C0inv, M), C0)), all = [I3];
    for (let i = 0; i < all.length && all.length < 260; i++) for (const g of std) { const G = mul(all[i], g); if (G[8] < 2e4 && !all.some((A) => matDiff(A, G) < 1e-6 * G[8])) all.push(G); }
    for (const G of all.filter((A) => A[8] > 300).slice(0, 40)) for (const asked of [G, mul(rot(4e-5), G)]) {
      const way = wayTo(m.geo, y, asked), says = `${sig}: ${Math.acosh(G[8]).toFixed(1)} away${asked === G ? '' : ', to four places'}`;
      assert.ok(way, says);
      let T = I3, at = { y, par: 0 };
      for (const via of way) { at = stepOf(m.geo, at.y, at.par, via); T = mul(T, at.M); }
      assert.ok(matDiff(T, G) < 1e-6 * G[8], `${says}: it is another motion, ${(matDiff(T, G) / G[8]).toExponential(1)} off`);
      far++;
    }
  }
  assert.ok(far > 200, `${far} far motions`);
});

test('by whichever tile near the middle a view is told, a place is on the copy that it was on: as Play tells a lap anew, as a hand comes home, and after the half-plane has looked for its turn', () => {
  for (const [sig, law] of [...LAWS, ['ff', 'c3.1'], ['xf', 'c3.1']]) {
    const it = under(sig, law), { m } = it, tube = m.st.elementary, lot = rng(6), said = new Set();
    let times = 0;
    it.look();
    for (let n = 0; n < 3; n++) {
      it.slide(2.4, tube ? 0 : 6.28 * lot(), 16); it.at = onH(0.2, 0.1);
      const right = it.look(), { view } = m.st;
      // (a tube has one tile, and is told by its whole turns)
      const near = tube ? [1, -2, 4].map((k) => ({ y: 0, M: mul(view, tx(k * cutsOf(m)[0].len)) })) : tilesWithin(m.geo, 3.4).filter((t) => t.par === 0);
      for (const { y, M } of near) for (const tell of [() => restand(m, M, y), () => { nameView(m, { view: M, root: y }); return true; }]) {
        if (!tell()) continue;
        times++; said.add(m.st.view[8].toFixed(4));
        assert.ok(same(it.look(), right), `${sig}: told from a tile ${Math.acosh(M[8]).toFixed(1)} away`);
        settle(m);
      }
    }
    assert.ok(times > 12 && said.size >= (tube ? 3 : 5), `${sig}: told ${times} times, from ${said.size} tiles`);
  }
  // (it goes thirty units up and thirty down for each turn that it tries, and comes back)
  let other = 0;
  for (const [sig, law] of [['22f', 't2.0.1'], ['23f', 't2.0.1'], ['3f3', 'c3.1.0'], ['ff', 'c3.1']]) {
    const it = under(sig, law), { m } = it, lot = rng(9), { value: first } = it.look();
    for (let n = 0; n < 5; n++) {
      it.slide(1.6, m.st.elementary ? 0 : 6.28 * lot(), 8); fence(m); it.at = onH(0.2, 0.1);
      const right = it.look();
      roomiestAngle(m, 0.4 * n, {});
      assert.ok(same(it.look(), right), `${sig}, ${n}: after the half-plane's look for its turn`);
      if (right.value !== first) other++;
    }
  }
  assert.ok(other > 5, `${other} of 20 times the place was on another copy than the first`);
  tcClear();
});

test('what an assignment leaves as it was stays at every place: the times put on and taken off leave the colours, the colours leave the times, and one that was tried before comes back as it was', () => {
  // (each change began on the first copy again: of ten views that had been slid the colours changed with the times in three to six, Fri 25 Dec 2026)
  const colours = ({ value }) => value.split('|')[0], times = ({ value }) => value.split('|')[1];
  for (const [sig, law, more, ...others] of [
    ['o3', 'c3.1.0', 't2.0.1', 'c2.0.1', 'c5.1.1', 't3.1.0', 'c2.1.1', 'c4.1.2'], ['*642', 'c2.0.0.1', 't2.0.0.1', 'c2.1.1.0'], ['23∞', 'c3.1.0', 't2.0.1', 'c2.0.1'], ['222222', 'p3.102.021.102.021.102', 't2.1.1.0.0.0', 'c2.1.1.0.0.0'], ['ff', 'c3.1', 't2.1', 'c2.1'],
  ]) {
    const it = under(sig, law), { m } = it, lot = rng(13), put = (text) => { tcSet({ ...tcParse(text), sig: tcSigOf(m) }); it.plan(); }, both = `${law}_${more}`;
    const go = () => { it.slide(1 + 3 * lot(), m.st.elementary ? 0 : 6.28 * lot(), 16); it.at = onH(0.2, 0.1); return it.look(); };
    it.look();
    for (let n = 0; n < 4; n++) {
      const says = `${sig}, ${n}`, a = colours(go()); put(both); assert.equal(colours(it.look()), a, `${says}: the times are put on`);
      const b = colours(go()); put(law); assert.equal(colours(it.look()), b, `${says}: and taken off`);
      put(both); const c = times(go()); put(more); assert.equal(times(it.look()), c, `${says}: the colours are taken off`);
      const d = times(go()); put(both); assert.equal(times(it.look()), d, `${says}: and put on`);
      const e = go().value; for (const other of others) { put(other); it.look(); }
      put(both); assert.equal(it.look().value, e, `${says}: ${others.length} others are tried, and it comes back`);
      put(law); go();
      // (and one of before a slider that went away and came back, with the view gone on meanwhile, has been counted on with)
      const [cut] = cutsOf(m); if (!cut) continue;
      put(both); it.look(); setLen(m, cut.id, cut.len + 0.8); it.plan(); go(); go(); setLen(m, cut.id, cut.len); it.plan();
      it.at = onH(0.2, 0.1); const f = colours(it.look()); put(law); assert.equal(colours(it.look()), f, `${says}: the times are taken off once a slider has been away and back`);
    }
  }
  tcClear();
});

test('a view that is told from other tiles while a slider has given the surface another shape, and nobody looks by the assignment, stands on the copy that it would stand on under the Clocks all the while', () => {
  // (under a print that takes no colours no plan is made for the new shape. The last one is counted on with by the names of the tiles, and a tube's by whole turns: by the places in its own shape it was another copy)
  let other = 0;
  for (const [sig, law] of [['o3', 'c3.1.0'], ['3333', 'c3.0.1.2'], ['*3232', 'c2.1.1.0.0'], ['222∞', 'c2.1.0.1'], ['ff', 'c3.1'], ['xf', 'c3.1']]) for (let n = 0; n < 6; n++) {
    const end = [true, false].map((looked) => {
      const it = under(sig, law), { m } = it, lot = rng(40 + n), step = () => { it.at = onH(0.2, 0.1); if (looked) { it.plan(); it.look(); } }, along = () => (m.st.elementary ? 0 : 6.28 * lot());
      if (!cutsOf(m).length) { const { ends } = piecesOf(m).find((p) => p.ends.length > 3); doCut(m, ends[0], ends[1]); it.plan(); }
      it.look(); it.slide(2 + 2 * lot(), along(), 16); it.look();
      const [{ id, len }] = cutsOf(m), to = 0.8 + 2.6 * lot();
      for (let k = 1; k <= 12; k++) { setLen(m, id, len + ((to - len) * k) / 12); step(); }
      it.slide(3 + 4 * lot(), along(), 24); step();
      if (!looked) it.plan();
      it.at = onH(0.2, 0.1); return it.look().value;
    });
    assert.equal(end[1], end[0], `${sig}, ${n}`);
    if (end[0] !== '0.1.2|0' && end[0] !== '0.1|0') other++;
  }
  assert.ok(other > 10, `${other} of 36 on another copy than the first`);
  tcClear();
});

test('a look asks nothing of the walls while the view is told from one tile, and the tile it is told from next is asked for once; with no assignment, never', () => {
  const it = under('*642', 'c2.0.0.1_t2.0.0.1'), { m, tc } = it;
  let read = 0;
  tc.walls.forEach((wall) => { const { w } = wall; Object.defineProperty(wall, 'w', { get() { read++; return w; } }); });
  const look = () => { const was = read; picToDomMatrix(m, it.jets); return read - was; };
  look();
  for (let k = 0; k < 20; k++) { shift(m, slideBy(0.05, 0.4)); assert.equal(look(), 0, 'a picture on the way'); }
  let most = 0, times = 0;
  for (let k = 0; k < 60; k++) { shift(m, slideBy(0.3, 0.4)); if (!(rootAt(m)[2] < ROOT_NEAR)) { const was = read; settle(m); most = Math.max(most, read - was); times++; } assert.equal(look(), 0); }
  assert.ok(times > 4 && most <= 12 * tc.walls.length, `${times} times told anew, at most ${most} walls looked at for one`);
  tcClear();
  const bare = decode('k=*642'), maps = Map.prototype.set;
  let made = 0;
  Map.prototype.set = function (...a) { made++; return maps.apply(this, a); };
  try { for (let k = 0; k < 40; k++) stepAndSettleProbe(bare, slideBy(0.3, 0.4)); } finally { Map.prototype.set = maps; }
  assert.equal(made, 0);
});

test('whoever takes a view away and puts it back by its tile puts back what it stood on, and what a slider held of it', () => {
  // (tree.js tells model.js, which counts; and these have a state of their own, which nobody looks at the pattern by)
  const own = new Set(['tree.js', 'pants-cuts.js', 'famous-shapes.js', 'printed-unfold.js', 'carve.js', 'body-chain.js', 'body-map.js', 'body-places.js']);
  const dir = new URL('../src/', import.meta.url), tells = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js') || own.has(f)) continue;
    const text = fs.readFileSync(new URL(f, dir), 'utf8');
    if (!/\bst\.root = /.test(text)) continue;
    tells.push(f);
    assert.match(text, /\btcStandAgain\(/, `src/${f} writes st.root: a view told from another tile stands on another copy (tc-kernel.js, tcStanding)`);
    assert.match(text, /\bst\._held = /, `src/${f} writes st.root: the ink of a piece that a slider has left behind goes by what that holds (slider-hold.js)`);
  }
  assert.ok(tells.includes('model.js') && tells.length >= 4, tells.join(', '));
});
