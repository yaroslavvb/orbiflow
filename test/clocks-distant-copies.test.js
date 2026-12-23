// n-1214-091733 and n-1214-091808. Repeatedly cross the walls of a
// large tile, both at the recorded oooo views and on neighbouring surfaces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { decode, makeModel, shift, settle } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf, picToPieceRaw } from '../src/fluid-domain.js';
import { scrollToPiece } from '../src/scroll-frame.js';
import { rot, tx, mul } from '../src/hyp.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { createClocksView } from '../src/clocks-view.js';
import { buildClocks } from '../src/clocks.js';
import { tcGroup, tcNoteStep } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { apply3 } from '../src/tc-group.js';

const poses = ['3_-0.8243916748_0.7416255448_-2.9318342775', '3_-1.3047539181_0.5898369554_-2.5424026897',
  '3_-0.6418010973_0.4873947547_-3.0970483717'].map(v =>
  'k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&v=' + v);

function checkWalk(hash, { chart = 'disc', zoom = 1, device = 'ipad-chrome', angle = 0, steps = 120, distance = 0.012, law = '', pane = 0 } = {}) {
  const m = decode(hash), base = baseFluidDomain(m), { viewport } = pick(device)[0];
  if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const plan = law ? tcPlanOn(m, base) : null;
  if (law) assert.ok(plan?.tc);
  const { width, height } = viewport, G = chartGeom(chart, width, height, 0, zoom, width - pane);
  const disc = {
    chart, zoom, rect: () => viewport, hypGeom: () => G, paintView: () => G, toScreen: p => project(G, p),
    toPoint: (x, y) => unproject(G, x, y), unitAt: p => 1 / project(G, p)[2],
  };
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  let travel = rot(0), walks = 0, checked = 0;
  const events = [];
  let comparisons = 0;
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => plan, rawToPiece: picToPieceRaw,
    getDisc: () => disc, foldedToPiece: scrollToPiece, cameraTravel: () => travel,
    cameraMark: () => { walks++; const M = travel; travel = rot(0); return { M, serial: 1 }; },
    pop: event => events.push(event),
    copyCheck: (aligned, eligible) => { assert.ok(aligned, hash); assert.equal(typeof eligible, 'boolean'); comparisons++; },
  });
  const step = mul(mul(rot(angle), tx(distance / zoom)), rot(-angle));
  view.setOn(true, true);
  for (let i = 0; i <= steps; i++) {
    if (i) { shift(m, step); settle(m); if (plan) tcNoteStep(step); travel = mul(step, travel); }
    view.sync();
    if (walks === checked) continue;
    checked = walks;
    const label = [hash, chart, zoom, i].join(' ');
    assert.equal(events.length, 0, label);
    assert.equal(view.state(0).lost, 0, label);
    if (chart === 'klein') continue;
    // Independent of the pop meter: two distinct centres have at least
    // twice their room between them, and a scroll reaches at most three
    // times its room. In the conformal charts the screen gap at distance
    // d is 2 sqrt(scaleA scaleB) sinh(d/2). Even 0.6 leaves rounding room.
    const at = view.state(2400).at.filter(v => v.px >= 12 && v.x > 0 && v.x < width && v.y > 0 && v.y < height);
    for (let a = 0; a < at.length; a++) for (let b = 0; b < a; b++) {
      const p = at[a], q = at[b];
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 0.6 * Math.sqrt(p.px * q.px), label + ' overlapping copies');
    }
  }
  assert.ok(walks > 1, hash + ' did not cross a walk boundary');
  // At 32× a valid view between two scrolls may show only the ground.
  if (walks > 1) assert.ok(comparisons > 0, hash);
  if (zoom === 1) assert.ok(view.state(0).copies > 0, hash);
  return walks;
}

test('a pane beside the disc does not spend the walk margin on every small step', () => {
  for (const chart of ['disc', 'klein']) for (const hash of ['k=*642', 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0']) {
    const walks = checkWalk(hash, { chart, pane: 360, steps: 40, distance: 0.012 });
    assert.ok(walks < 10, `${hash} ${chart}: ${walks} walks for 40 small steps`);
  }
});

test('a fast step brings dots up from below the previous disc cutoff without a copy pop', () => {
  const hash = 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&v=1_1.0889610794_0.2619244696_-2.4075768014';
  for (const law of ['', 'g1_p3.021.102.021_t2.0.1.0']) {
    for (const device of ['laptop', 'ipad-chrome', 'pixel-10']) {
      for (const chart of ['disc', 'klein']) for (const angle of [Math.PI / 3, Math.PI, 5 * Math.PI / 3]) {
        try { checkWalk(hash, { device, chart, angle, steps: 1, distance: 1.7, law }); }
        finally { tcClear(); }
      }
    }
  }
});

// His note of Sat 19 Dec 2026, 13:05, ∗238 on the band ("significant skips when I'm rotating in the band view", Hub #532): the page counted 47 copies that came
// at once, all of 3.6 to 6.5 px and from below the cut of the walk before, which was forgiven at a round rim alone. The painter that walks draws the
// band still where the camera is deep, or the card cannot draw it at every pixel (clocks-fold-gl.js).
test('and so does the band, whose two rims are as long as the picture, and the half-plane', () => {
  const his = 'k=*238&p=k0-k1-k2&c=&v=0_-1.8045517746_0.7895243802_-1.294108693';
  for (const law of ['', 'g1_c2.0.1_t2.1.1']) for (const chart of ['band', 'uhp']) for (const angle of [0, Math.PI / 3, Math.PI / 2, Math.PI]) {
    try { checkWalk(his, { device: 'laptop', chart, angle, steps: 6, distance: 0.45, law }); }
    finally { tcClear(); }
  }
});

test('a capped disc refreshes as soon as a small pan spends the size margin', () => {
  const hash = 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&v=1_1.0889610794_0.2619244696_-2.4075768014';
  for (const angle of [Math.PI / 3, Math.PI]) {
    const step = distance => checkWalk(hash, { device: 'pixel-10', distance, angle, steps: 2, law: 'g1_p3.021.102.021_t2.0.1.0' });
    try {
      assert.equal(step(0.27), 2, 'reuse one frame inside the margin');
      assert.equal(step(0.36), 3, 'refresh both frames beyond log(1.4)');
    } finally { tcClear(); }
  }
});

test('a walk with no visible centres is unmeasured, but losing the last visible copy still counts', () => {
  const { viewport } = pick('ipad-chrome')[0], { width, height } = viewport;
  const m = makeModel('o'), base = baseFluidDomain(m);
  const { q, r } = buildClocks(tcGroup(base), null, base);
  const [x, y] = apply3(m.st.view, q), side = Math.max(width, height);
  // Zoom until a single scroll fills the screen. Start between centres,
  // with copies in the walk's margin but no centre in the viewport.
  let cx = x + r / 3, stale = false;
  const scale = () => disc.zoom * side / r;
  const disc = {
    zoom: 3, euclidChart: 'plane', rect: () => viewport, unitAt: () => 1 / scale(),
    toScreen: p => [width / 2 + (p[0] - cx) * scale(), height / 2 - (p[1] - y) * scale()],
    toPoint: () => ({ p: [stale ? x + 1000 : cx, y, 1] }),
  };
  const checks = [], events = [];
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
    getDisc: () => disc, copyCheck: (aligned, eligible) => checks.push([aligned, eligible]),
    pop: event => events.push(event),
  });
  view.setOn(true, true);
  view.sync();
  const rewalk = () => { disc.zoom += 0.01; view.sync(); };
  rewalk();
  assert.ok(view.state(0).copies > 0);
  assert.deepEqual(checks, [[true, false]]);
  cx = x;
  rewalk();
  assert.deepEqual(checks[1], [true, true]);
  // A stale inverse projection seeds the next walk far from the picture.
  // Only the previous walk can report the disappearance, then neither can.
  stale = true;
  rewalk();
  assert.equal(view.state(0).copies, 0);
  assert.deepEqual(checks[2], [true, true]);
  rewalk();
  assert.deepEqual(checks[3], [true, false]);
  stale = false;
  rewalk();
  assert.deepEqual(checks[4], [true, true]);
  assert.equal(checks.length, 5);
  assert.deepEqual(events.filter(e => e.kind === 'clocks-copies').map(e => [e.gained, e.lost]), [[0, 1], [1, 0]]);
});

test('a small movement at each reported four-handle pose keeps just one copy of every visible Scroll', () => {
  for (const hash of poses) {
    checkWalk(hash);
    checkWalk(hash, { chart: 'uhp', angle: 0.35, steps: 90, distance: 0.015 });
    checkWalk(hash, { chart: 'klein', angle: 0.35, steps: 90, distance: 0.015 });
  }
});

test('long walks and high zoom preserve the copies on large and small tiles', () => {
  for (const hash of poses) checkWalk(hash, { angle: 0.35, steps: 480, distance: 0.04 });
  for (const hash of ['k=oooo', 'k=ooo', 'k=oo', 'k=xxx', 'k=3333']) {
    checkWalk(hash, { angle: 0.219, steps: 240, distance: 0.038 });
    checkWalk(hash, { zoom: 32, angle: 0.77, steps: 60, distance: 0.045 });
  }
  checkWalk(poses[0], { angle: 2, device: 'pixel-10', distance: 0.024 });
});
