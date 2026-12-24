// The light of a moving picture that belongs elsewhere: what the page can reckon of it, and what its ghost meter says.
//
// His note of Wed 23 Dec 2026, 23:08, of the Jets of ∞∞∞ in the disc: "if I scroll fast with my fingers, then the black
// areas end up being filled with some traces of liquid". Two things did it, the ink of the fine window (fluid-hyp-grain.js)
// and the one sharp picture that the shutter reads every moment from (fluid-hyp-source.js), and in the sixteen episodes of
// those two minutes the page had counted neither: copies 1, ghost none, the shutter over all of the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, projectInto, unproject } from '../src/chart.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { psuToSO21Mat } from '../src/fidelity-math.js';
import { sourceAt, strayLight, WIDEST } from '../src/fluid-hyp-source.js';
import { buildFluidDomain, foldPoint } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { genExp } from '../src/vendor/motion/motion-60hz.js';
import { createInkGrain, ownInkTo, OWN_FADE } from '../src/fluid-hyp-grain.js';
import { STRAY_SEEN } from '../src/ghost-model.js';
import { GHOST_COUNTED } from '../src/meter-words.js';
import { mul, inv, rot, tx } from '../src/hyp.js';
import { RADIAL_CHARTS, resetRadialParams, setRadialParam } from '../src/radial-chart.js';
import { I3 } from '../src/gl-math.js';

const deg = Math.PI / 180;

// ---- the shutter's one picture

const hisView = () => chartGeom('disc', 1572, 934, 0, 1, 1212);
/** A slide of `px` CSS px a picture at the disc's middle, towards `way` degrees, as a flow (motion-60hz.js, genExp). */
const slide = (G, px, way) => ({ k: 0, br: px / G.Rpx * Math.cos(way * deg), bi: px / G.Rpx * Math.sin(way * deg) });

test('his view at 350 to 660 px a picture reads as wrong from the picture at the end of the way, and as right from the one in its middle', () => {
  const G = hisView(), of = (px, back) => strayLight(G, 1572, 934, slide(G, px, 90), 2, 1, back);
  for (const px of [350, 420, 500, 580, 660]) {
    assert.ok(of(px, 0) >= STRAY_SEEN, `${px} px: ${of(px, 0).toFixed(3)} of the light from the end`);
    assert.ok(of(px, 1) < STRAY_SEEN, `${px} px: ${of(px, 1).toFixed(3)} from the middle`);
  }
  // (and at the paces he uses most neither is wrong: beside the exact mean both were right there)
  for (const px of [5, 20, 60, 100, 200]) for (const back of [0, 1]) assert.ok(of(px, back) < 0.03, `${px} px: ${of(px, back).toFixed(3)}`);
  assert.equal(strayLight(G, 1572, 934, { k: 0, br: 0, bi: 0 }, 1, 0), 0, 'a picture that stands');
  // (the places are kept from one frame to the next, and laid anew where the chart is another)
  const far = chartGeom('klein', 1572, 934, 0, 1, 1212), first = strayLight(far, 1572, 934, slide(far, 350, 90), 2, 1);
  assert.ok(first > STRAY_SEEN && first !== of(350, 0));
  assert.equal(strayLight(far, 1572, 934, slide(far, 350, 90), 2, 1), first);
});

test('two radial views at one number are two charts: neither is reckoned with the places of the other', () => {
  // (the equidistant disc and the logarithmic one open at the same number on every surface, radialStart)
  const X = { k: 0, br: 0.45, bi: 0 }, W = 1572, H = 934;
  const ask = (chart) => {
    const G = chartGeom(chart, W, H, 0, 2), s = sourceAt(G, W, H, [], I3, null, X, 1, 0.85), box = { l: s.l, t: s.t, W: s.W, H: s.H };
    return [box.W, box.H, strayLight(G, W, H, X, 2, 1, 1, box)];
  };
  for (const c of RADIAL_CHARTS) setRadialParam(c, 3);
  try {
    for (const one of RADIAL_CHARTS) {
      ask('disc');
      const alone = ask(one);
      for (const other of RADIAL_CHARTS) { ask('disc'); ask(other); assert.deepEqual(ask(one), alone, `${one} after ${other}`); }
    }
  } finally { resetRadialParams(); }
});

test('where the plane goes on past the window, what comes in from beyond it is counted', () => {
  // (the half-plane, a slide towards its edge, 100 px a picture: half of the picture stood beyond the window's top)
  const G = chartGeom('uhp', 1572, 934, 0, 1, 1212);
  assert.ok(strayLight(G, 1572, 934, slide(G, 100, 90), 2, 1) > 0.4);
  assert.ok(strayLight(G, 1572, 934, slide(G, 2, 90), 2, 1) < 0.05);
});

test('the sharp picture is the one that stood there, brought home to the piece, its colours with it', () => {
  const G = hisView(), piece = buildFluidDomain(makeModel('*238c'));
  assert.ok(piece.colorSym && piece.walls.some((w) => w.colorSwap), 'a piece whose walls turn the colours');
  const M = foldPoint(piece, go(0.3, 200).filter((_, i) => i % 3 === 2)).M, perm = [2, 0, 1];
  let turned = 0;
  for (const px of [40, 200, 500]) for (const way of [10, 130, 260]) {
    const X = slide(G, px, way), s = sourceAt(G, 1572, 934, piece.walls, M, perm, X, 0.75, 0.75), E = psuToSO21Mat(genExp(X, 0.75));
    // (the same place of the plane, by another way home: M times E, and then as the fold itself brings its middle home)
    const at = mul(M, E), home = foldPoint(piece, [at[2], at[5], at[8]], 48, perm);
    for (const [i, v] of mul(home.M, at).entries()) assert.ok(Math.abs(s.M[i] - v) < 1e-9, `${px} px towards ${way}, number ${i}`);
    assert.deepEqual([...s.perm], home.colorPerm);
    if (String(home.colorPerm) !== String(perm)) turned++;
    assert.deepEqual([...s.E].map((x) => x.toFixed(9)), [...E].map((x) => x.toFixed(9)));
    assert.deepEqual([s.back, s.wide, s.l, s.t, s.W, s.H], [0.75, false, 0, 0, 1572, 934]);
  }
  assert.ok(turned > 0);
  const own = sourceAt(G, 1572, 934, piece.walls, M, perm, slide(G, 200, 90), 0, 0);
  assert.ok(own.M === M && own.perm === perm && own.E === I3 && !own.wide, 'or this frame\'s own');
});

test('it shows as much past the window as is read of it, and no more than WIDEST times the window', () => {
  for (const [chart, W, H] of [['uhp', 1572, 934], ['uhp', 443, 771], ['band', 1572, 934], ['band', 443, 771], ['band', 800, 790]]) {
    const G = chartGeom(chart, W, H, 0, 1, W), label = `${chart} ${W} x ${H}`;
    for (const px of [10, 40, 100, 300, 660]) for (const way of [0, 45, 90, 200]) {
      const X = slide(G, px, way), s = sourceAt(G, W, H, [], I3, null, X, 1, 0.85), here = `${label}, ${px} px towards ${way}: ${s.W.toFixed(1)} x ${s.H.toFixed(1)}`;
      assert.ok(s.l >= 0 && s.t >= 0 && s.l + W <= s.W + 1e-9 && s.t + H <= s.H + 1e-9, `${here}: the window is in it`);
      assert.ok(s.W <= WIDEST * W + 1e-9 && s.H <= WIDEST * H + 1e-9, here);
      if (chart === 'band') assert.equal(s.H > s.W, H > W, `${here}: the strip runs as it ran`);
      // the places of the window's border that show the plane, at the moments that are read: in the box, where it is not cut short
      if (chart === 'uhp' && px <= 300 && s.W < WIDEST * W - 1 && s.H < WIDEST * H - 1) for (const t of [-0.85, -0.3, 0.6, 0.85]) for (const [x, y] of [[0, 0], [W, 0], [0, 0.9 * H], [W, 0.9 * H], [W / 2, 0]]) {
        const p = unproject(G, x, y).p, S = psuToSO21Mat(genExp(X, t)), at = projectInto(G, [0, 3, 6].map((r) => S[r] * p[0] + S[r + 1] * p[1] + S[r + 2] * p[2]), [0, 0, 0]);
        const past = Math.max(-s.l - at[0], at[0] - (s.W - s.l), -s.t - at[1], at[1] - (s.H - s.t));
        assert.ok(past < 0.04 * W, `${here}: (${x}, ${y}) at ${t} lies ${past.toFixed(0)} px past it`);
      }
    }
  }
  const G = chartGeom('uhp', 1572, 934, 0, 1, 1572);
  assert.equal(sourceAt(G, 1572, 934, [], I3, null, slide(G, 100, 90), 1, 0).wide, false, 'nothing past the window, where none is asked');
});

// ---- the fine window's ink

/** The camera goes `d` of the plane's units towards `way` degrees. */
const go = (d, way) => mul(mul(rot(way * deg), tx(d)), rot(-way * deg));
// (his window, 1536 texels over .92 of the disc each way, and the piece's picture, 512 texels over as much)
const win = { mode: 0, center: [0, 0], half: [0.92, 0.92] }, hisBound = ownInkTo(4 * 0.92 / 512, hisView().Rpx / 2);
const lay = (more) => ({ fresh: false, shiftM: I3, mode: 0, center: [0, 0], half: [0.92, 0.92], w: 1536, h: 1536, ownTo: hisBound, ...more });
/** The window carried by `n` steps `Q`, and filled anew at each: how much of its ink is coarse after every one. */
const carry = (grain, Q, n, ownTo = hisBound) => Array.from({ length: n }, () => {
  grain.fill(lay({ shiftM: inv(Q), ownTo }), win);
  grain.heal(Math.exp(-0.3 / 60));
  return grain.coarse();
});

test('ink of the fine window is kept as far as it lay fine enough, and then none of it is ever coarse', () => {
  assert.ok(Math.abs(hisBound - 0.011) < 2e-4, 'in his view the piece and the screen ask for the same');
  assert.equal(ownInkTo(0.0036, 196), 2.4 / 196, 'on his iPad the piece is finer than the window: 2.4 px of the screen');
  assert.equal(ownInkTo(0.0036, undefined), 0.0054, 'and where nobody says how large the window stands, the piece alone');
  const step = 2 * 100 / hisView().Rpx;
  for (const way of [0, 20, 45, 60, 90, 135, 270]) {
    const grain = createInkGrain();
    grain.fill(lay({ fresh: true }), win);
    assert.equal(Math.max(...carry(grain, go(step, way), 16)), 0, `towards ${way} degrees`);
  }
});

test('the page counts the coarse ink of a window that kept whatever it had', () => {
  // (as it was until Thu 24 Dec 2026: a stroke towards a corner, and then one filling with the bound to measure by)
  const step = 2 * 100 / hisView().Rpx, stroke = (way) => {
    const grain = createInkGrain();
    grain.fill(lay({ fresh: true }), win);
    carry(grain, go(step, way), 16, 1e6);
    grain.fill(lay(), win);
    return grain;
  };
  const grain = stroke(45);
  assert.ok(grain.coarse() > 0.3, `towards the corner: ${grain.coarse().toFixed(2)}`);
  assert.ok(stroke(90).coarse() < 0.02, 'towards a side of the window its ink stays as fine as it was');
  // (at rest the anchor draws the ink back to the piece's, and a window that is let go has none)
  for (let i = 0; i < 60 * 8; i++) grain.heal(Math.exp(-0.3 / 60));
  assert.equal(grain.coarse(), 0);
  const gone = stroke(45);
  gone.forget();
  assert.equal(gone.coarse(), 0);
});

// ---- the meter

test('light from elsewhere counts as a ghost of one copy, over an exposure without a gap', () => {
  const stroke = (strayLight, n = 12) => {
    const fid = createFidelityTracker();
    for (let i = 0; i < n; i++) fid.sampleGhosting({ stepPx: 350, t: 1000 + 1000 / 60 * i, dtMs: 1000 / 60, drawHz: 60, blurActive: true, blurTaps: 660, blurPasses: 3, blurSteps: 2, strayLight });
    return fid.get();
  };
  for (const none of [undefined, 0, 0.1, STRAY_SEEN - 1e-6]) assert.equal(stroke(none).ghost.ghostFrames, 0, `${none}`);
  const seen = stroke(STRAY_SEEN);
  assert.ok(seen.ghost.ghostFrames >= 11);
  const his = stroke(0.227), alert = his.anomalies.find((a) => a.kind === 'moderate-ghosting');
  assert.deepEqual([alert.strayLight, alert.copies, alert.blurSteps], [0.227, 1, 2]);
  assert.ok(alert.ghostMax >= GHOST_COUNTED && alert.ghostMax < 0.70);
  assert.ok(stroke(0.6).anomalies.some((a) => a.kind === 'severe-ghosting'));
});
