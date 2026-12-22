// Sat 12 Dec, 18:11. Compare the unfolded drawing with Pattern's axes, independently of the
// figure used to fold it. tools/check.mjs measures the actual projected strip in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUnfold, UNFOLD_IDS } from '../src/unfold.js';
import { eyeFor } from '../src/unfold-eye.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { hypUnfoldKey } from '../src/unfold-hyp.js';
import { sphUnfoldKey } from '../src/unfold-sph.js';
import { openUnfoldKey } from '../src/unfold-open.js';
import { FAMOUS } from '../src/famous-data.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { defaultEuclid } from '../src/euclidean.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { symmetryElements } from '../src/vendor/folding/groups.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { HOME_EYE } from '../src/round-plate.js';
import { viewOf, qrot, qangle, qmul, swing } from '../src/turn.js';

const home = viewOf(HOME_EYE.az, HOME_EYE.el), hand = swing(0.45, -0.1);
const renderer = { fovY: 28 * Math.PI / 180, margin: 1.1, zoomMin: 0.4, zoomMax: 6 };
const open = FAMOUS.entries.filter(e => e.cat === 'friezes' || (e.cat === 'rosettes' && e.ascii !== '.')).map(e => e.ascii);
const discs = ['237', '*237', '23i', 'oo'], globes = ['532', '*532', '3*2', 'x', '2x', '3x'];

for (const sig of [...open, ...UNFOLD_IDS, ...discs, ...globes]) test('Unfold faces Pattern at home and follows the hand throughout: ' + sig, () => {
  const m = makeModel(parseSignature(sig)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
  const key = UNFOLD_IDS.includes(sig) ? sig : openUnfoldKey(sigOf(m)) || sphUnfoldKey(sigOf(m)) || hypUnfoldKey(sigOf(m));
  const scene = buildUnfold(key), place = placeOnFigure(scene, { pose: pose(build(view), view), feats: featuresOf(m) });
  const at = (tile, q = home) => eyeFor(place, { q, target: place.home.c, radius: place.home.r, zoom: 1, fov: 0.5, margin: 1.02 }, 1, renderer, tile).q;
  const start = qmul(home, place.q), end = at(1);
  assert.deepEqual(at(0), start);
  const path = Array.from({ length: 61 }, (_, i) => at(i / 60));
  for (let i = 60; i >= 0; i--) {
    const t = i / 60, q = at(t);
    assert.deepEqual(q, path[i], 'reversing the scrubber retraces the arc');
    assert.ok(qangle(at(t, qmul(hand, home)), qmul(hand, q)) < 1e-10, 'the same hand turn throughout');
    assert.ok(Math.abs(qangle(q, start) - qangle(start, end) * t * t * (3 - 2 * t)) < 1e-10, 'eased short arc');
  }
  if (globes.includes(sig)) return assert.deepEqual(end, start, 'keep the globe and its spin');
  assert.ok(qrot(end, [0, 0, 1])[2] > 1 - 1e-10, 'face on');
  if (discs.includes(sig) || sig === '2222') return;

  const pattern = modelOfEuclid(defaultEuclid(sig));
  const matches = ([x, y], lines) => {
    const [a, b] = qrot(end, [x, y, 0]);
    assert.ok(lines.some(({ tx, ty }) => Math.abs(a * ty - b * tx) < 1e-9), 'matching axis for ' + [x, y]);
  };
  if (open.includes(sig)) {
    const W = scene.hyp.W;
    if (W.period) matches(W.along ? [0, 1] : [1, 0], [{ tx: pattern.v1[0], ty: pattern.v1[1] }]);
    for (const edge of W.edges) if (edge.kind === 'mirror') matches(edge.motion.u, pattern.mirrorLines);
  } else {
    const { mirrors, glides } = symmetryElements(scene.group, 0, 0, 2);
    if (pattern.mirrorLines.length) {
      assert.ok(mirrors.length);
      for (const line of mirrors) matches([line.ux, line.uy], pattern.mirrorLines);
    } else if (pattern.glideLines.length) {
      assert.ok(glides.length);
      for (const line of glides) matches([line.ux, line.uy], pattern.glideLines);
    } else matches(scene.group.e1, [{ tx: pattern.v1[0], ty: pattern.v1[1] }]);
  }
});
