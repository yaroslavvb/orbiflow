// lit-view.js — a generator that is lit over the pattern in any chart, at rest and as the picture moves, in plain Node: the page's own overlay (src/tc-over.js) over a pane that has no canvas (chart-pane.js), on a canvas that draws nothing (lit-canvas.js).
import assert from 'node:assert/strict';

import { createTcOverlay } from '../../src/tc-over.js';
import { tcGroup, tcGenSets } from '../../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../../src/tc-store.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf } from '../../src/fluid-domain.js';
import { makeModel, shift } from '../../src/model.js';
import { mul3, onH, describeIso } from '../../src/tc-group.js';
import { slide } from '../../src/hyp.js';
import { stepSphere } from '../../src/sphere.js';
import { createPageMotion } from '../../src/page-motion.js';
import { createCameraAccumulator } from '../../src/camera-accumulator.js';
import { so21StepToPSU } from '../../src/vendor/motion/motion-60hz.js';
import { chartPane } from './chart-pane.js';
import { createPlayRig } from './play-rig.js';
import { litCanvas } from './lit-canvas.js';

export const W = 1376, H = 894;
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1], degrees = (a) => (a * Math.PI) / 180;
/** What stands under what is lit: the Quotient's blue, the black of the Jets, the white of the page by day; and what the page says of it (page-time-color.js, groundUnder). */
export const BLUE = { rgb: [0.29, 0.54, 0.73], light: 0.4 }, BLACK = { rgb: [0.02, 0.02, 0.03], light: 0.04 }, WHITE = { rgb: [0.95, 0.98, 0.97], light: 0.96 };

/** The first motion of a type that a list lights: one of Time + Color's generators, or else a way of Play's. */
function motionOf(sig, chart, type, order, base) {
  const gen = tcGenSets(base).flat().find((g) => g.what.type === type && (!order || g.what.order === order));
  if (gen) return gen.M;
  const { m, ctrl } = createPlayRig(sig, { chart }), own = baseFluidDomain(m);
  return ctrl.pathWays().map((w) => { try { return ctrl.wayMatrix(w.id, own); } catch { return null; } }).find((M) => { const what = M && describeIso(m.kind, M); return what?.type === type && (!order || what.order === order); });
}
/** The plan that a print draws the surface m by, on its piece `base`, under the colors and the times `tc`, as an address says them (tc-store.js, tcText); null where there are none. */
export function planOf(m, base, tc) {
  if (!tc) return null;
  tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  const plan = tcPlanOn(m, base)?.tc;
  tcClear();
  assert.ok(plan, `${tcSigOf(m)} has ${tc}`);
  return plan;
}
/**
 * A generator of the surface `sig` lit over a picture in `chart` (a turn of the `order`, or the first there is): go(s) moves the picture by the part s of `move`, moved() makes a picture that came so, sharp() one that stands. `canvas`: another than litCanvas(); `deps`: what else the overlay is handed; `size`: how large the picture is.
 * `tc`: the colors and the times that the picture has (planOf).
 */
export function lit(sig, chart, type, { move = {}, ground = BLUE, zoom = 1, order = 0, canvas = litCanvas(), deps = {}, size: [w, h] = [W, H], tc = '' } = {}) {
  const m = makeModel(sig), pane = chartPane(m, chart, { W: w, H: h, zoom }), base = baseFluidDomain(m), grp = tcGroup(base), { kind } = m, acc = createCameraAccumulator();
  const plan = planOf(m, base, tc);
  const { snapshotCamera, buildFrameMotion } = createPageMotion({
    page: { view: { m }, print: { kind: 'quotient' } }, activeEuclidChart: () => pane.euclidChart, getSphereChart: () => pane.sphereChart, motionPacer: { getConfig: () => ({ shutter: 2, gate: 0 }) },
    disc: { euclidGeom: pane.euclidGeom, get scaleE() { return pane.euclidGeom().scaleE; } }, camAcc: acc,
  });
  const byH = (S) => { shift(m, S); acc.addH(so21StepToPSU(S), true); }, byE = (c, s, x, y) => { m.st.view = mul3([c, -s, x, s, c, y, 0, 0, 1], m.st.view); acc.addE([c, s, x, y], true); };
  const go = (s) => {
    const a = degrees((move.turn || 0) * s), d = (move.slide || 0) * s;
    if (a) { if (kind === 'H') byH(turn(a)); else if (kind === 'E') byE(Math.cos(a), Math.sin(a), 0, 0); else stepSphere(m.st, 0, 0, a); }
    if (d) { if (kind === 'H') byH(slide([0, 0, 1], onH([Math.sinh(d) * 0.8, Math.sinh(d) * 0.6, 1]))); else if (kind === 'E') byE(1, 0, 0.8 * d, 0.6 * d); else stepSphere(m.st, -0.6 * d, 0.8 * d, 0); }
  };
  globalThis.window = { devicePixelRatio: 2 };
  const over = createTcOverlay({ canvas: { getContext: () => canvas.ctx, clientWidth: w, clientHeight: h, width: 2 * w, height: 2 * h, hidden: true }, getModel: () => m, getDomain: () => base, getGroup: () => grp, getDisc: () => pane, picToDom: picToDomMatrix, ground: () => ground.light, planNow: () => plan, ...deps });
  const M = motionOf(sig, chart, type, order, base);
  assert.ok(M, `${sig} has a ${type}`);
  let t = 1000;
  const picture = (motion, rest) => over.frame((t += 1000 / 60), motion, rest);
  over.show(M);
  return {
    over, canvas, go, m, pane,
    sharp: () => { picture(null, true); return canvas.ops; },
    moved: () => { acc.beginFrame(snapshotCamera()); go(1); picture(buildFrameMotion({ openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60, taps: 12 }), false); return canvas.ops; },
  };
}
