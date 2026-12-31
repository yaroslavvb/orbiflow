import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageFidelity } from '../src/page-fidelity.js';
import { makeModel } from '../src/model.js';
import { formatFidelityAndDiagnostics } from '../src/skip-log-format.js';
import { createTorusMeter } from '../src/fidelity-torus.js';
import { modelPose } from '../src/gl3-model.js';
import { axesOf, viewOf } from '../src/turn.js';
import { pick } from '../tools/lib/devices.mjs';
import { withPage } from './support/page-of.js';

// The reported eye on the same closed torus and field of view used by gl3.
function stageOf({viewport, dpr}) {
  const W = Math.round(viewport.width * Math.min(2, dpr)), H = Math.round(viewport.height * Math.min(2, dpr));
  const { r, u, e } = axesOf(viewOf(-0.686, 1.146, -2.392));
  const f = 1 / Math.tan(0.25), aspect = W / H, dist = modelPose('torus').radius * Math.max(1, 1 / aspect) * 1.02 / Math.sin(0.25);
  const vp = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    vp[4 * i] = r[i] * f / aspect; vp[4 * i + 1] = u[i] * f; vp[4 * i + 3] = -e[i];
  }
  vp[15] = dist;
  return { W, H, vp };
}

function surface() {
  const { W, H, vp } = stageOf(pick('ipad-chrome')[0]);
  const print = { kind: 'jets', torusMode: 'paint' }, m = makeModel('o');
  const c3El = { width: W, height: H }, fstate = {};
  const stage = { torusSampling: () => ({ vp, width: 1024, height: 1024 }) };
  const fluid = { hasDomain: () => true, isActive: () => true,
    getFidelityMetrics: () => ({ source: 'fluid-e', dyeRes: 1024, simRes: 224, displayFilter: 'catmull', bloomLevels: 3,
      canvasW: 1024, canvasH: 1024, ppt: 0.7, worstPpt: 0.7 }) };
  const page = createPageFidelity(withPage({
    rootEl: { classList: { toggle() {}, contains: () => false } }, c3El,
    isDark: () => true, getModel: () => m, getPrint: () => print,
    getDisc: () => ({ moving: () => false, holding: () => false }),
    getFluid: () => fluid, getChainGl: () => null, getMotionPacer: () => null,
    getStage: () => stage, getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null,
    getPlayCtrl: () => ({ getPlay: () => null }), getFluidInitStats: () => ({}),
    getFstate: () => fstate, getLodGov: () => ({}), getGlide: () => null,
    getPendingSlide: () => null, getSlideUntil: () => 0, getSlideSettleFrames: () => 0,
    getFrameDrawCount: () => 10, getLastWheelAt: () => -1e9, isInTick: () => false,
    isShown2: () => false, isShown3: () => true, fluidy: () => true, activeChart: () => 'plane',
    getPatZoom: () => 2.294, getTimes: () => ({}), fitMain() {}, request() {},
  }));
  function draw() {
    fstate.drewSurface3 = true;
    page.afterFrameFidelity({ t: performance.now(), dtSec: 1 / 60 }, { activeDraw: false, camAcc: { fid: {} } });
    return page.fidelity.get({ episode: true });
  }
  return { stage, print, m, draw, fluid, W, H };
}

test('the reported iPad Jets eye grades the visible donut and retains the hidden solver in telemetry', () => {
  const { draw, W, H } = surface(), fid = draw();
  const notes = [];
  const out = formatFidelityAndDiagnostics({ fid, st: {}, episodeWorstPpt: null, anomaliesOut: [], tierEventsOut: [], addSlowNote: n => notes.push(n) });
  assert.equal(out.fidGrade, 'blurry');
  assert.ok(out.fidPpt > 3 && out.fidWorstPpt > 4 && out.fidWorstPpt < 6);
  assert.equal(out.fidelitySummary.worstGrade, 'blurry');
  assert.equal(out.fidelitySummary.source, 'surface');
  assert.equal(out.canvasPx, W + 'x' + H);
  assert.equal(out.dyeRes, 1024);
  assert.equal(out.simRes, 224);
  assert.ok(notes.some(n => n.startsWith('fid:blurry')));
});

test('a guest, another print, a missing sample and the unpainted donut never inherit the Jet texture', () => {
  const { stage, print, draw, fluid } = surface();
  assert.equal(draw().grade, 'blurry');
  print.torusMode = 'plane';
  assert.equal(draw().ppt, 1);
  print.torusMode = 'paint';
  print.kind = 'clocks';
  assert.equal(draw().grade, 'sharp');
  print.kind = 'jets';
  stage.veiled = () => ({ on: true });
  assert.equal(draw().ppt, 1);
  stage.veiled = () => ({ on: false });
  fluid.isActive = () => false;
  assert.equal(draw().simRes, 0);
  stage.torusSampling = () => null;
  assert.equal(draw().grade, 'sharp');
});

// Under his ask of Sat 26 Dec 2026, "go through requests and keep improving the main orbiflow app": the donut's stones had ragged ends at a Length of 5, and the top line called them sharp
test('a still print on the donut is counted by the picture that it is read off, and one that is a rule by none', () => {
  const { stage, print, draw } = surface(), flow = draw().ppt;
  // (at a quarter of the places: to a twentieth)
  for (const kind of ['pebbles', 'weave', 'chain']) { print.kind = kind; assert.ok(Math.abs(draw().ppt / flow - 1) < 0.05 && flow > 3, `${kind}: ${draw().ppt} and ${flow}`); }
  // (as the sharp picture of a rest says of itself: so many px along the long circle, and fewer round the short one)
  const { vp } = stage.torusSampling(); stage.torusSampling = () => ({ vp, width: 1559, height: 4887 });
  assert.ok(draw().ppt < 1.6, `${draw().ppt}`);
  print.kind = 'quotient'; stage.torusSampling = () => null;
  assert.equal(draw().ppt, 1);
});

test('torus magnification scales with actual texture dimensions at all screen sizes and updates when the same matrix moves', () => {
  const read = createTorusMeter();
  for (const dev of pick('pages')) {
    const { W, H, vp } = stageOf(dev);
    const size = Math.min(1024, W), old = { vp, width: size, height: size };
    const sample = read(old, W, H);
    assert.ok(sample.worstPpt > 2.6 && sample.ppt > 1.65, dev.id);
    assert.equal(read(old, W, H), sample);
    const better = read({ vp, width: 2 * size, height: 4 * size }, W, H);
    assert.ok(better.worstPpt < 1.65, dev.id);
    assert.ok(read({ ...old, width: 4 * size }, W, H).worstPpt > 2.6, 'the long circle is texture y');
    const half = read(old, W / 2, H / 2);
    assert.equal(half.ppt, sample.ppt / 2);
    assert.equal(read(old, W, H).ppt, sample.ppt);
    vp[12] = 100; // Entirely off screen.
    assert.equal(read(old, W, H), null);
    vp[12] = 0; vp[15] *= -1; // Behind the camera.
    assert.equal(read(old, W, H), null);
    assert.equal(read({ ...old, width: 0 }, W, H), null);
  }
});
