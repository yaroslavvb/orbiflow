// The light of a moving picture that belongs elsewhere: what the page can reckon of it, and what its ghost meter says.
//
// His note of Wed 23 Dec 2026, 23:08, of the Jets of ∞∞∞ in the disc: "if I scroll fast with my fingers, then the black
// areas end up being filled with some traces of liquid". Two things did it, the ink of the fine window (fluid-hyp-grain.js)
// and the one sharp picture that the shutter reads every moment from (fluid-hyp-source.js), and in the sixteen episodes of
// those two minutes the page had counted neither: copies 1, ghost none, the shutter over all of the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom } from '../src/chart.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { strayLight } from '../src/fluid-hyp-source.js';
import { createInkGrain } from '../src/fluid-hyp-grain.js';
import { STRAY_SEEN } from '../src/ghost-model.js';
import { GHOST_COUNTED } from '../src/meter-words.js';
import { mul, inv, rot, tx } from '../src/hyp.js';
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

test('where the plane goes on past the window, what comes in from beyond it is counted', () => {
  // (the half-plane, a slide towards its edge, 100 px a picture: half of the picture stood beyond the window's top)
  const G = chartGeom('uhp', 1572, 934, 0, 1, 1212);
  assert.ok(strayLight(G, 1572, 934, slide(G, 100, 90), 2, 1) > 0.4);
  assert.ok(strayLight(G, 1572, 934, slide(G, 2, 90), 2, 1) < 0.05);
});

// ---- the fine window's ink

/** The camera goes `d` of the plane's units towards `way` degrees. */
const go = (d, way) => mul(mul(rot(way * deg), tx(d)), rot(-way * deg));
/** His window, 1536 texels over .92 of the disc each way, carried by `n` steps `Q` and filled anew at each. `finest`: a texel of the piece's. */
const finest = 4 * 0.92 / 512;
function carried(grain, Q, n) {
  const win = { mode: 0, center: [0, 0], half: [0.92, 0.92] }, from = { mode: 0, center: [0, 0], half: [0.92, 0.92], w: 1536, h: 1536 };
  const seen = [];
  for (let i = 0; i < n; i++) { grain.fill({ ...from, fresh: false, shiftM: inv(Q) }, win, finest); grain.heal(Math.exp(-0.3 / 60)); seen.push(grain.coarse()); }
  return seen;
}

test('the ink of the fine window grows coarse under a stroke along a diagonal, and the page says how much of it', () => {
  const grain = createInkGrain(), win = { mode: 0, center: [0, 0], half: [0.92, 0.92] };
  const fresh = { fresh: true, shiftM: I3, mode: 0, center: [0, 0], half: [0.92, 0.92], w: 1536, h: 1536 };
  grain.fill(fresh, win, finest);
  assert.equal(grain.coarse(), 0, 'read from the piece alone');
  const step = 2 * 100 / hisView().Rpx, along = carried(grain, go(step, 45), 16);
  assert.ok(Math.max(...along) > 0.3, `towards the corner: ${along.map((x) => x.toFixed(2))}`);
  // (at rest the anchor draws the ink back to the piece's)
  for (let i = 0; i < 60 * 12; i++) grain.heal(Math.exp(-0.3 / 60));
  assert.equal(grain.coarse(), 0);
  grain.fill(fresh, win, finest);
  assert.ok(Math.max(...carried(grain, go(step, 90), 16)) < 0.02, 'towards a side of the window its ink is as fine as it was');
  grain.fill(fresh, win, finest);
  carried(grain, go(step, 45), 16);
  grain.forget();
  assert.equal(grain.coarse(), 0);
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
