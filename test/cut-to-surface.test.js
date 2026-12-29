// Regression & class tests for n-1213-082653 ("Switching from Cut to Surface on 2222222222222 shows broken swirls
// that jump"): long hyperbolic walks on 10-cut 2222222222222 and peer multi-pants orbifolds keep unique non-overlapping
// Scrolls/Clocks copies, and Surface/printed domains stay consistent across Cut transitions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { decode, makeModel, shift, settle, cutsOf, piecesOf, sigOf, featuresOf, canCutM, doCut, setTw } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose as poseOf } from '../src/figure.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { scrollToPiece } from '../src/scroll-frame.js';
import { rot, tx, mul } from '../src/hyp.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { createClocksView } from '../src/clocks-view.js';
import { printedShape } from '../src/printed-shapes.js';
import { doubleDomain } from '../src/double-domain.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { buildUnfold, mapUnfold, mapTiling, layoutOf, stateWithLead } from '../src/unfold.js';
import { mapLead } from '../src/unfold-first-leg.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { hypUnfoldKey } from '../src/unfold-hyp.js';
import { sphUnfoldKey } from '../src/unfold-sph.js';
import { gatherOf } from '../src/unfold-gather.js';
import { SHAPES } from '../src/surface-shapes.js';
import { meshOf, kindOf } from '../src/surface-mesh.js';
import { drawingsOf } from '../src/surface-views.js';

const N1213_082653_HASH =
  'k=2222222222222&p=f0-f1-c1.f8-f9-c2.c2-f10-c3.f11-f12-c4.c3-c4-c5.f4-f3-c6.c5-c7-c8.c1-c8-f2.f6-f5-c9.c7-c9-c10.c10-f7-c6' +
  '&c=3.35609_0.5_0/3.35609_0_0/5.17261_0_0/3.35609_0_0/6.69945_0.5_0/3.35609_-0.009_1/6.69945_0.18933_0/5.17261_0_0/3.35609_0.006_2/8.36479_-0.22498_0' +
  '&print=scrolls&marks=0&sf=14.0924968347_21.2606713387_-2.5434336086_1' +
  '&v=4_2.9373632859_1.3094741918_0.9119942115';

function runScrollWalk(hash, { chart = 'disc', zoom = 1, device = 'pixel-10', angle = 0.25, steps = 90, distance = 0.025 } = {}) {
  const m = decode(hash);
  const base = baseFluidDomain(m);
  const { viewport } = pick(device)[0];
  const { width, height } = viewport;
  const G = chartGeom(chart, width, height, 0, zoom);
  const disc = {
    chart, zoom, rect: () => viewport, hypGeom: () => G,
    toScreen: (p) => project(G, p),
    toPoint: (x, y) => unproject(G, x, y),
    unitAt: (p) => 1 / project(G, p)[2],
  };
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  let travel = rot(0), walks = 0, checked = 0;
  const events = [];
  const view = createClocksView({
    canvas: { getContext: () => ctx },
    getModel: () => m,
    getBase: () => base,
    getPlan: () => null,
    getDisc: () => disc,
    foldedToPiece: scrollToPiece,
    cameraTravel: () => travel,
    cameraMark: () => { walks++; const M = travel; travel = rot(0); return { M, serial: 1 }; },
    pop: (event) => events.push(event),
  });
  const step = mul(mul(rot(angle), tx(distance / zoom)), rot(-angle));
  view.setOn(true, true);
  for (let i = 0; i <= steps; i++) {
    if (i) { shift(m, step); settle(m); travel = mul(step, travel); }
    view.sync();
    if (walks === checked && i !== 0) continue;
    checked = walks;
    const tag = `${hash.slice(0, 24)} ${chart} ${device} step=${i}`;
    assert.equal(events.length, 0, tag);
    assert.equal(view.state(0).lost, 0, tag);
    if (chart === 'klein') continue;
    const at = view.state(2400).at.filter((v) => v.px >= 12 && v.x > 0 && v.x < width && v.y > 0 && v.y < height);
    for (let a = 0; a < at.length; a++) {
      for (let b = 0; b < a; b++) {
        const p = at[a], q = at[b];
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 0.6 * Math.sqrt(p.px * q.px), `${tag}: overlapping swirls`);
      }
    }
  }
  assert.ok(view.state(0).copies > 0, `${hash.slice(0, 24)} ${chart}: expected visible copies`);
}

test('n-1213-082653: 10-cut 2222222222222 keeps unique non-overlapping Scrolls across disc, uhp, klein and devices', () => {
  for (const device of ['pixel-10', 'ipad-chrome', 'laptop']) {
    for (const chart of ['disc', 'uhp', 'klein']) {
      runScrollWalk(N1213_082653_HASH, { chart, device, steps: 60, distance: 0.03 });
    }
  }
});

test('peer multi-pants orbifolds keep unique non-overlapping Scrolls across charts', () => {
  for (const sig of ['2222222222222', '2222222222', '222222', '22222', '333333', '3333', 'oo', 'oii']) {
    for (const chart of ['disc', 'uhp', 'klein']) {
      runScrollWalk(`k=${sig}`, { chart, device: 'pixel-10', steps: 45, distance: 0.03 });
    }
  }
});

test('Cut-to-Surface Unfold gather, lead morph, and tiling stay finite without fade fallback across 10-cut 2222222222222 and peers', () => {
  const cutModel = (sig) => {
    const m = makeModel(sig);
    const fts = featuresOf(m).map((ft) => ({ f: ft.i }));
    let cutOk = false;
    for (let i = 0; i < fts.length && !cutOk; i++) {
      for (let j = i + 1; j < fts.length && !cutOk; j++) {
        if (canCutM(m, fts[i], fts[j]).ok) { doCut(m, fts[i], fts[j]); cutOk = true; }
      }
    }
    const cs = cutsOf(m);
    if (cs.length) setTw(m, cs[0].id, 0.37);
    return m;
  };
  const cases = [
    ['2222222222222-n1213', decode(N1213_082653_HASH)],
    ['2222222222222-plain', makeModel('2222222222222')],
    ['2222222222-cut', cutModel('2222222222')],
    ['333333-cut', cutModel('333333')],
    ['3333-cut', cutModel('3333')],
    ['oii-cut', cutModel('oii')],
    ['532-plain', makeModel('532')],
  ];
  const fades = (p) => p.kind === 'fade' && !p.sets && !p.exact;
  for (const [label, m] of cases) {
    const sig = sigOf(m);
    const key = hypUnfoldKey(sig) || sphUnfoldKey(sig);
    assert.ok(key, `${label}: expected unfold key`);
    const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    const L = build(view);
    const figPose = poseOf(L, view);
    const feats = featuresOf(m);
    const charts = sig.kind === 'S' ? ['globe'] : ['disc', 'klein'];
    for (const chart of charts) {
      const sc = buildUnfold(key, { chart });
      assert.ok(sc, `${label}/${chart}: expected unfold scene`);
      let place = placeOnFigure(sc, { pose: figPose, feats });
      let gather = null;
      if (place && fades(place)) {
        gather = gatherOf(m, L);
        assert.ok(gather && gather.seconds > 0, `${label}/${chart}: expected gather for parted cut surface`);
        const g0 = gather.at(0), g1 = gather.at(1);
        assert.ok(g0.frame.c.every(Number.isFinite) && g1.frame.c.every(Number.isFinite), `${label}/${chart}: gather frames finite`);
        place = placeOnFigure(sc, { pose: gather.pose, feats });
      }
      assert.ok(place && !fades(place), `${label}/${chart}: expected morphing lead without fade fallback`);
      assert.ok(Array.isArray(place.sets) && place.sets.length > 0, `${label}/${chart}: expected start sets`);
      const lay = layoutOf(sc, 2.4 + (gather ? gather.seconds : 0));
      for (const j of [0, 0.05, 0.15, 0.25, 0.5, 0.75, 1.0]) {
        const st = stateWithLead(lay, j);
        if (st.t === 0 && st.tile > 0) mapTiling(sc, st.tile);
        else if (st.w < 1) mapLead(sc, place, st.w);
        else mapUnfold(sc, st.t);
        assert.equal(sc.nonFinite || 0, 0, `${label}/${chart} j=${j}: nonFinite vertices`);
      }
      assert.ok((sc.tiling?.copies?.length || 0) > 0, `${label}/${chart}: expected tiling copies`);
    }
  }
});

test('printedShape, doubleDomain, printedUnfold, chartGeom, and Surface mesh invariants hold across multi-pants orbifolds', () => {
  for (const sig of ['2222222222222', '2222222222', '222222', '22222', '333333', '3333', 'oo', 'oii', '532']) {
    const m = makeModel(sig);
    // (oii and 532 have no drawing for the print alone: there the page's own figure wears it, since his notes of Tue 22 Dec 2026, 12:23 and 12:55)
    const want = { oo: 'double', oii: 'painted', 532: 'painted-round' }[sig] ?? 'hyp-pillow';
    assert.equal(printedShape(m), want, sig);
    if (sig === 'oo') {
      const dom = doubleDomain(m);
      assert.ok(dom && dom.camera.every(Number.isFinite) && dom.view.every(Number.isFinite));
      const unf = printedUnfold(m, { disc: true });
      assert.equal(unf.id, 'double');
      const mesh = unf.mesh.at(0);
      assert.ok(mesh.uv.length > 0 && mesh.uv.every(Number.isFinite));
      assert.ok(mesh.pos.every(Number.isFinite) && mesh.norm.every(Number.isFinite));
    }
    if (sig !== '532') {
      for (const chart of ['disc', 'uhp', 'klein']) {
        const G = chartGeom(chart, 443, 771, 0, 1);
        assert.ok(Number.isFinite(G.cx) && Number.isFinite(G.cy) && G.Rpx > 0 && G.S > 0);
      }
    }
  }
  const oiiDrawings = drawingsOf(sigOf(makeModel('oii')));
  assert.equal(oiiDrawings[0].id, 'catenoid_enneper');
  const kOii = kindOf(meshOf(SHAPES.catenoid_enneper));
  assert.equal(kOii.handles, 1);
  assert.equal(kOii.rims, 2);
  assert.equal(kOii.orientable, true);

  const s532Drawings = drawingsOf(sigOf(makeModel('532')));
  assert.ok(['icosahedron', 'dodecahedron'].every((id) => s532Drawings.some((d) => d.id === id)));
  for (const id of ['icosahedron', 'dodecahedron']) {
    const km = kindOf(meshOf(SHAPES[id]));
    assert.equal(km.handles, 0);
    assert.equal(km.rims, 0);
    assert.equal(km.orientable, true);
  }
  const strange = meshOf(SHAPES.strange);
  const k = kindOf(strange);
  assert.equal(k.handles, 1);
  assert.equal(k.rims, 2);
  assert.equal(k.orientable, true);
  const torus = meshOf(SHAPES.torus);
  const kt = kindOf(torus);
  assert.equal(kt.handles, 1);
  assert.equal(kt.rims, 0);
  assert.equal(kt.orientable, true);
});
