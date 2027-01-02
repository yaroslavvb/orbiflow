// Past 16 times a hyperbolic picture has a camera of its own (src/hyp-deep-zoom.js), one by the rim and another far inside. Here the
// page's own camera (src/page-camera.js) and hand (src/hand-chart.js) go through it with a surface and a disc: what stands under the
// pointer stays under it, whatever was done before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { createHandChart } from '../src/hand-chart.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPanDrift } from '../src/pan-drift.js';
import { featuresOf, isCorner, makeModel, refreshView, settle, shift } from '../src/model.js';
import { protoStats, scene, setUhpCollarForTiles } from '../src/pattern.js';
import { mirrorCorners } from '../src/scene-by-feature.js';
import { uhpCollarInfo } from '../src/disc-uhp-collar.js';
import { cornerRadius, defaultUhpAngle, projectInto, toBand, unproject, viewRadius } from '../src/chart.js';
import { ORIGIN, apply, dist, inv, mcross, mdot, mul, rot, tidyHigh, tx } from '../src/hyp.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { createSceneHelper } from '../src/page-scene.js';
import { createPageWeave } from '../src/page-weave.js';
import { computeCameraFidelityMotion } from '../src/fidelity-math.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { createFluidShutter } from '../src/fluid-shutter.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { subtilingOf } from '../src/subtiling.js';
import { leastOn, sheetOf } from '../src/tile-sheet.js';
import { deepOfLink, deepProjectInto, deepRise, deepStood, deepTurn, deepUnproject, encodeDeepUrlParams, parseDeepUrlParams } from '../src/hyp-deep-zoom.js';
import { deviceView } from '../src/device-profile.js';
import { computeHypChildPlan } from '../src/fluid-child-plan.js';
import { createInkGrain } from '../src/fluid-hyp-grain.js';
import { maxWinTravel } from '../src/fluid-hyp-window.js';
import '../src/fluid-hyp-zoom-gl.js';   // (the window's flag)
import { createHypWalls } from '../src/fluid-hyp-zoom-parts.js';
import { createHypSync, newHypWin } from '../src/fluid-hyp-zoom-sync.js';
import { createZoomState } from '../src/fluid-zoom-core.js';
import { hypZoomBase } from '../src/plan-fluid-parts.js';
import { swapGlobals, fakeCanvas } from './_dom.js';
import { changeOf, smallPicture } from './support/meter-card.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createFrameTravel } from '../src/frame-travel.js';
import { createPatternQuality } from '../src/pattern-quality.js';
import { createWavesProbe } from '../src/waves-probe.js';
import { createPlayBlend } from '../src/play-blend.js';
import { createPlayController } from '../src/play-controller.js';
import { PLAY } from '../src/play-numbers.js';
import { playState } from './support/play-state.js';

const noop = () => {}, quiet = () => new Proxy({}, { get: () => noop });

/** A surface in a chart on a canvas of W by H px, with the page's camera and a hand on it. `carried(p)`: where the point p of the picture went since the last `mark()`. turn: by how much the half-plane stands turned. camAcc: who hears of the zooms. open: how much of its width a panel leaves free. */
function picture(sig, chart, W, H, turn = 0, camAcc = quiet(), open = W) {
  const m = makeModel(sig), box = () => ({ left: 0, top: 0, width: W, height: H });
  const canvas = () => fakeCanvas({ ctx2d: quiet, width: W, height: H, getBoundingClientRect: box });
  const page = swapGlobals({
    document: { createElement: canvas, documentElement: { classList: { contains: (c) => c === 'bleed' && open < W } }, getElementById: () => null, querySelector: () => ({ getBoundingClientRect: () => ({ left: open, width: 300 }) }) }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }) },
    requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
  });
  const disc = createDisc(canvas()), none = new Proxy({}, { get: () => noop }), steps = []; let play = null, front = true;
  disc.kind = 'H'; disc.setChart(chart, turn);
  const view = { m, chartKind: chart, patZoom: 1, patLogZoom: 0, uhpAngle: turn, home: ORIGIN.slice(), gone: [1, 0, 0, 0, 1, 0, 0, 0, 1], trip: 0, moves: 0, movedAt: 0, bandDepth: 0 };
  const camera = createPageCamera({
    page: { view, hand: { inTick: false, glide: null }, choice: { pv: null }, pane: {} },
    ask: { activeSphereChart: noop, activeEuclidChart: noop, lockedRosette: () => false, patZoomMin: () => 0.35, patZoomMax: () => Infinity, clampPatZoom: (z) => Math.max(0.35, z) },
    parts: {
      disc, fluid: none, url: none, cuts: none, play: { getPlay: () => play?.getPlay() ?? null, ride: (S) => { steps.push(S); play?.ride(S); }, reframe: (S) => { steps.push(S); play?.reframe(S); } }, layout: { shown2: () => front }, print: { lent: () => false }, charts: { bandNow: () => view.bandDepth, bandBack: () => null },
      pane: { pane: none, settleAll: () => settle(m), panePush: noop }, meters: { governor: none }, loop: { camAcc, isFluidBare: () => false, isBareFluidRimCurrent: () => false, beforePan: noop, torusPrint: {} }, openHand: none,
      aim: { railUhp: (a, b) => b, aimedDisc: () => null, railAlong: () => null, aims: () => false, aim: {}, aimKept: noop, aimNow: noop },
    },
  });
  const hand = createHandChart(disc, { getRect: disc.rect, getRpx: disc.Rpx, getCx: disc.cx, getCy: disc.cy, geom: disc.hypGeom }, (a, b, more, anew) => camera.movePattern(a, b, more, anew));
  return {
    m, disc, view, camera, hand, z: () => Math.exp(view.patLogZoom), mode: () => (disc.deep() ? disc.deep().mode : 0),
    /** Its pane has another size from now on, of which so much is free; and the page has a picture before it. */
    resize: (w, h, free = w, waits = false) => { W = w; H = h; open = free; disc.invalidateSize(); if (!waits) camera.standInPane(); },
    /** The Surface is in front of it, or it is there itself. */
    inFront: (is) => { front = is; },
    /** Play as the page has it (page-play.js), on this picture. */
    playOn: () => (play = createPlayController({
      ...playState(() => m, { getChartKind: () => view.chartKind, getUhpAngle: () => (disc.deep() ? 0 : view.uhpAngle), getGone: () => view.gone }), getFrameTurn: () => deepTurn(disc.deep()), getSphereChart: () => 'globe', activeEuclidChart: () => 'plane', getWeave: () => null, getWeaveOpts: () => ({ W0: 0.055, CUT: 2.2, FADE0: 2.1, simple: true }),
      isFluidy: () => false, isRosette: () => false, isFrieze: () => false, isShown2: () => true, isStill: () => false, getDisc: () => disc, getPaneState: () => ({ paneOn: false, paneB: null, setPaneB: noop }), getSkipLog: () => null, getGoBtn: () => null, orderAt: () => 0, playable: () => null,
      moveStep: camera.moveStep, movePattern: camera.movePattern, turnPattern: camera.turnPattern, fenceFlat: () => false, settleAll: () => settle(m), looseWeave: () => ({ classes: [], lmin: 0 }),
      ...Object.fromEntries(['resetGone', 'resetHome', 'panePush', 'refreshPreview', 'fluidMarkDirty', 'markDirty2', 'request', 'address', 'clearGlide', 'unslide', 'finishMoves'].map((name) => [name, noop])),
    })),
    mark: () => { steps.length = 0; }, carried: (p) => steps.reduce((q, S) => apply(S, q), p), end: () => page.restore(),
  };
}

/** What the surface has at (x, y): how far its three nearest corners or cone points are, and how long a px is there. Null outside the plane. */
function placeAt(pic, x, y) {
  const at = pic.disc.toPoint(x, y), by = pic.disc.toPoint(x + 1, y);
  if (!at || !by) return null;
  const sc = scene(pic.m, dist(at.p, ORIGIN) + 2), far = [...sc.corners, ...sc.cones].filter((c) => !c.ideal).map((c) => dist(c.p, at.p)).sort((a, b) => a - b).filter((d, i, all) => !i || d - all[i - 1] > 1e-3).slice(0, 3);
  return { far, px: dist(at.p, by.p) };
}

/** A hand's zoom to z times about a place of the screen, in steps. */
const zoomedTo = (pic, z, [x, y]) => { while (Math.abs(Math.log(z) - pic.view.patLogZoom) > 1e-9) { const by = Math.max(-0.4, Math.min(0.4, Math.log(z) - pic.view.patLogZoom)); pic.camera.zoomPattern(Math.exp(by), x, y, by); } };

// (From Fri 18 to Tue 22 Dec 2026 the way out went back to views kept on the way in. Where the pointer had moved, or a hand, a turn or
// Play had come between, the picture leapt back to one of them; and in the band, on Klein's disc and in the half-plane they were kept
// without their chart, and the way out came into the disc's camera.)
test('zoomed past 16 times about one place and then another, slid and turned between, and out of it all again: the place under the pointer stays there', () => {
  const [W, H] = [760, 620];
  for (const [sig, chart] of [['*642', 'disc'], ['*642', 'klein'], ['*642', 'band'], ['2223', 'band'], ['3333', 'disc']]) {
    const pic = picture(sig, chart, W, H);
    try {
      const cameras = [], zoomTo = (z, x, y) => {
        for (let i = 0; i < 99 && Math.abs(Math.log(z / pic.z())) > 1e-6; i++) {
          const by = Math.max(-0.6, Math.min(0.6, Math.log(z / pic.z()))), was = placeAt(pic, x, y), from = pic.mode();
          pic.camera.zoomPattern(Math.exp(by), x, y, by);
          const now = placeAt(pic, x, y), at = `${sig}, ${chart}, ${by < 0 ? 'out' : 'in'} to ${pic.z().toFixed(1)} times about ${x},${y} (camera ${from} to ${pic.mode()})`;
          assert.ok(was && now, `${at}: no plane under the pointer`);
          for (let k = 0; k < 3; k++) assert.ok(Math.abs(was.far[k] - now.far[k]) < 0.5 * now.px, `${at}: it is another place, ${((now.far[k] - was.far[k]) / now.px).toFixed(1)} px off`);
          if (from !== pic.mode()) cameras.push(pic.mode());
        }
      };
      zoomTo(700, 230, 340);
      zoomTo(25, 520, 250);                                                  // (out about another place)
      zoomTo(400, 300, 200);
      const a = pic.disc.toPoint(300, 200), b = pic.disc.toPoint(390, 260);
      pic.camera.movePattern(a.z, b.z, false, true);                         // a hand slides it,
      pic.camera.turnPattern(pic.disc.toPoint(450, 380).p, 0.5, true);       // and turns it
      zoomTo(1, 420, 330);
      const rim = { disc: 1, klein: 3, band: 4 }[chart];
      assert.deepEqual(cameras, [rim, 2, rim, 2, rim, 0], `${sig}, ${chart}: through both cameras three times`);
    } finally { pic.end(); }
  }
});

// (That camera stands upright on the rim. A half-plane that opens turned, as one surface in four does, went into it as it stood, and came out at 15.5 times turned back at a stroke, by 30 degrees on 3∗∞: found as the pass over the page
// was read, Sat 26 Dec 2026, Hub #570.)
test('in the half-plane, however it stands turned, a zoom in through 16 times and out again takes every place where it says', () => {
  const [W, H] = [1200, 800], [ax, ay] = [540, 320];
  for (const [sig, turn] of [['3*∞'], ['222∞'], ['∞∞∞∞'], ['3333', 2.2], ['*642', 0]]) {
    const pic = picture(sig, 'uhp', W, H, turn ?? defaultUhpAngle(makeModel(sig))); let through = 0;
    try {
      assert.ok(turn !== undefined || Math.abs(pic.view.uhpAngle) > 0.3, `${sig} opens turned by ${pic.view.uhpAngle}`);
      while (pic.z() < 14) pic.camera.zoomPattern(1.1, ax, ay, Math.log(1.1));
      for (const by of [...Array(12).fill(0.03), ...Array(12).fill(-0.03)]) {
        const was = pic.mode(), places = [[90, 60], [1100, 120], [600, 400], [200, 700]].map((at) => ({ at, p: pic.disc.toPoint(...at).p }));
        pic.mark(); pic.camera.zoomPattern(Math.exp(by), ax, ay, by); through += pic.mode() !== was;
        for (const { at: [x, y], p } of places) {
          const s = pic.disc.toScreen(pic.carried(p)), to = [ax + (x - ax) * Math.exp(by), ay + (y - ay) * Math.exp(by)];
          assert.ok(Math.hypot(s[0] - to[0], s[1] - to[1]) < 1, `${sig}, turned by ${pic.view.uhpAngle.toFixed(2)}, ${by > 0 ? 'in' : 'out'} at ${pic.z().toFixed(1)} times (camera ${was} to ${pic.mode()}): what stood at ${x}, ${y} is at ${s.slice(0, 2).map((v) => v.toFixed(0))}, and the zoom says ${to.map((v) => v.toFixed(0))}`);
        }
      }
      assert.equal(through, 2, sig);
    } finally { pic.end(); }
  }
});

test('in and straight back out the picture is where it was, from a million times in and from further than a number counts', () => {
  const [W, H] = [760, 620];
  for (const chart of ['disc', 'band', 'klein', 'uhp']) for (const far of [Math.log(1e6), 740]) {
    // (a zoom in the half-plane is no number of the chart's: there the way begins past 16 times, in the camera by the rim)
    const near = chart === 'uhp' ? 20 : 3, pic = picture('*642', chart, W, H), [x, y] = [500, 200];
    try {
      pic.camera.zoomPattern(near, 300, 280, Math.log(near));
      const was = placeAt(pic, x, y);
      for (let i = 0; i < 40; i++) pic.camera.zoomPattern(2, 230, 340, far / 40);
      assert.ok(pic.view.patLogZoom > far, `${chart}: in to e^${pic.view.patLogZoom.toFixed(0)}`);
      for (let i = 0; i < 40; i++) pic.camera.zoomPattern(0.5, 230, 340, -far / 40);
      const now = placeAt(pic, x, y);
      assert.ok(pic.mode() === (chart === 'uhp' ? 1 : 0) && Math.abs(pic.z() - near) < 1e-6 * near, `${chart}: back at ${pic.z()} times`);
      // (the band goes along its own line below 16 times and as a picture past them, and is left at 15.5)
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(was.far[k] - now.far[k]) < (chart === 'band' ? 0.4 : 0.02) * now.px, `${chart} from e^${far.toFixed(0)}: ${((now.far[k] - was.far[k]) / now.px).toFixed(2)} px off`);
    } finally { pic.end(); }
  }
});

test('past 16 times every hand holds the place it took: a finger, a swipe on a trackpad, a coast and two fingers, in all four charts and by the rim as far inside', () => {
  const [W, H] = [760, 620];
  for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const z of [27, 700]) {
    const pic = picture('*642', chart, W, H);
    try {
      for (let i = 0; i < 80 && pic.z() < z; i++) pic.camera.zoomPattern(1.2, W / 2, H / 2, Math.log(1.2));
      assert.ok(pic.mode(), `${chart} at ${pic.z().toFixed(0)} times: the deep camera`);
      for (const [x, y, dx, dy] of [[230, 340, 90, 0], [230, 340, 0, 90], [500, 200, -60, 60]]) {
        const unit = pic.hand.deepPx(pic.disc.deep()), at = () => pic.disc.toPoint(x, y), hands = {
          finger: () => { let last = pic.hand.coordAt(at(), x, y); for (let i = 1; i <= 10; i++) { const px = x + dx * i / 10, py = y + dy * i / 10, now = pic.hand.coordAt(pic.disc.toPoint(px, py), px, py); pic.camera.movePattern(last, now); last = now; } },
          swipe: () => { for (let i = 0; i < 10; i++) pic.hand.stepAnchoredHyp(chart, x + dx * i / 10, y + dy * i / 10, dx / 10 / unit, -dy / 10 / unit, true, true, 'wheel'); },
          'two fingers': () => { for (let i = 0; i < 10; i++) pic.hand.slideBy(dx / 10, dy / 10, x + dx * i / 10, y + dy * i / 10); },
        };
        for (const [name, go] of Object.entries(hands)) {
          const p = at().p;
          pic.view.home = ORIGIN.slice(); pic.mark(); go();
          const s = pic.disc.toScreen(pic.carried(p));
          assert.ok(s && Math.hypot(s[0] - x - dx, s[1] - y - dy) < 0.5, `${chart} at ${pic.z().toFixed(0)} times, camera ${pic.mode()}, ${name}, ${dx},${dy}: the place went ${s ? `${(s[0] - x).toFixed(0)},${(s[1] - y).toFixed(0)}` : 'out of the picture'}`);
        }
      }
    } finally { pic.end(); }
  }
  // zoomed in at the rim, with the pointer beyond it: two fingers take the picture along as they do inside
  const pic = picture('*642', 'disc', W, H);
  try {
    const [rx, ry] = [W / 2, H / 2 + pic.disc.Rpx()];
    for (let i = 0; i < 80 && pic.z() < 1e4; i++) pic.camera.zoomPattern(1.4, rx, ry, Math.log(1.4));
    assert.ok(!pic.disc.toPoint(rx, ry + 9) && pic.disc.toPoint(rx, ry - 60), 'the rim is in the picture');
    const y = ry - 0.25 * H, p = pic.disc.toPoint(rx, y).p, unit = pic.hand.deepPx(pic.disc.deep());
    pic.mark(); pic.hand.stepAnchoredHyp('disc', rx + 3, ry + 9, -20 / unit, -14 / unit, true, true, 'wheel');
    const s = pic.disc.toScreen(pic.carried(p));
    assert.ok(Math.hypot(s[0] - rx + 20, s[1] - y - 14) < 4, `beyond the rim: a place inside went ${(s[0] - rx).toFixed(1)},${(s[1] - y).toFixed(1)}`);
  } finally { pic.end(); }
});

// (Each of its steps let the kept camera go, until Thu 24 Dec 2026: the tiles of every picture were walked afresh, and what stands
// in them listed anew.)
test('a pinch past 16 times walks on from the tiles it has: they are walked afresh on the way into a deep camera and out of it, and at no step between', () => {
  const [W, H] = [1376, 894], near = 1.8;
  for (const [sig, chart] of [['*642', 'disc'], ['*2223', 'disc'], ['oo', 'disc'], ['3333', 'klein'], ['*642', 'band'], ['23∞', 'uhp']]) {
    const pic = picture(sig, chart, W, H);
    try {
      const list = (cache) => scene(pic.m, viewRadius(pic.disc.hypGeom()), { cache, skipSegs: true }), key = (t) => `${t.y} ${t.par} ${[2, 5, 8].map((i) => (t.Mc[i]).toFixed(4))}`;
      const middles = (sc) => new Set(sc.tiles.filter((t) => t.Mc[8] < Math.cosh(near)).map(key));
      let leaps = 0, steps = 0, mode = pic.mode(), walks = 0;
      list(true);
      for (let i = 0; i < 60; i++) {
        const by = i < 40 ? 0.1 : -0.06, was = protoStats.fullRebuilds;
        pic.camera.zoomPattern(Math.exp(by), 0.36 * W, 0.55 * H, by);
        const sc = list(true), afresh = protoStats.fullRebuilds - was;
        if (pic.mode() !== mode || !mode) { mode = pic.mode(); leaps++; continue; }
        steps++; walks += afresh;
        if (i % 7) continue;
        const have = middles(sc), want = middles(list(false));
        assert.deepEqual([...have].sort(), [...want].sort(), `${sig}, ${chart}, at ${pic.z().toFixed(0)} times: the tiles about the middle are those of a walk afresh`);
      }
      assert.ok(steps > 12, `${sig}, ${chart}: ${steps} steps inside a deep camera, ${leaps} on the way there`);
      assert.ok(walks <= 2, `${sig}, ${chart}: the tiles were walked afresh at ${walks} of ${steps} steps of the zoom`);
    } finally { pic.end(); }
  }
});

// (By the rim the walk went 6.6 out wherever the window stood, until Thu 24 Dec 2026. Zoomed in between the middle of the disc and its rim, where
// the picture shows four tiles of ∗642, thirteen thousand were walked, listed and sent to the card, each as fine as those four.)
test('past 16 times the walk goes as far as the window does: every tile that shows is listed, and where the rim is out of the picture a few hundred in all', () => {
  const [W, H] = [1376, 894], places = [];
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) places.push([(W * i) / 12, (H * j) / 8]);
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'disc'], ['ooo', 'disc'], ['*642', 'klein'], ['*642', 'band'], ['*642', 'uhp']]) {
    const pic = picture(sig, chart, W, H), collar = subtilingOf(pic.m);
    try {
      for (const z of [17, 32, 62]) {
        while (pic.z() < z) pic.camera.zoomPattern(1.12, 0.65 * W, 0.5 * H, Math.log(1.12));
        const G = pic.disc.hypGeom(), R = viewRadius(G), corner = cornerRadius(G), at = `${sig}, ${chart} at ${pic.z().toFixed(0)} times (camera ${pic.mode()})`;
        const list = scene(pic.m, R, { skipSegs: true, cache: false }).tiles.map((t) => t.Mc), seen = places.map(([x, y]) => unproject(G, x, y).p);
        for (const p of seen) assert.ok(Math.acosh(p[2]) < corner + 1e-3 && corner <= R, `${at}: a place of the window lies ${Math.acosh(p[2]).toFixed(2)} out, the corner is at ${corner.toFixed(2)} and the walk goes to ${R.toFixed(2)}`);
        const most = { '*642': 3000, 3333: 1000, ooo: 500 }[sig];
        assert.ok(list.length < most, `${at}: ${list.length} tiles are listed`);
        // (of all the tiles that lie farther out than the walk goes, none reaches into the window)
        for (const t of scene(pic.m, R + 1, { skipSegs: true, cache: false }).tiles) {
          const { hull } = sheetOf(collar[t.y]), T = t.Mc;
          if (!list.some((q) => q === T || q.every((v, i) => Math.abs(v - T[i]) < 1e-6 * T[8]))) for (const p of seen) {
            const row = [0, 1, 2].map((i) => p[2] * T[6 + i] - p[0] * T[i] - p[1] * T[3 + i]);
            assert.ok(leastOn(hull, ...row, 1) > 1 + 1e-9, `${at}: a tile that shows is not in the list`);
          }
        }
      }
    } finally { pic.end(); }
  }
  // (the rim in the picture: the walk goes on to the smallest tiles that can be told apart, as before)
  const pic = picture('3333', 'disc', W, H);
  try {
    while (pic.z() < 40) pic.camera.zoomPattern(1.12, W / 2, H / 2 + pic.disc.Rpx(), Math.log(1.12));
    assert.equal(unproject(pic.disc.hypGeom(), W / 2, H), null, 'the rim is in the picture');
    assert.equal(viewRadius(pic.disc.hypGeom()), 6.6); assert.equal(cornerRadius(pic.disc.hypGeom()), Infinity);
  } finally { pic.end(); }
});

/** What the page lists of a print in that picture (page-scene.js), as it stands now; `whole`: with no window to leave anything out by. And `holds`: which places lie within a stone or a ring of such a list, or in the disc that a stone has at a cusp. */
function listOf(pic, kind) {
  const { m, disc, view } = pic, no = () => false, yes = () => true, feats = featuresOf(m), n = feats.length + mirrorCorners(m).length, told = new WeakMap(), flat = (p) => [p[0] / p[2], p[1] / p[2]];
  const page = { view: Object.assign(view, { feats, featAt: new Map(feats.map((x) => [x.key, x])) }), print: { kind, size: [], cornerSize: [], corner: [], theta: feats.map(() => 0) }, pane: { collar: null }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern', decomposing: false }, hand: { probe: null } };
  let sc = null, whole = false;
  const pane = Object.assign(Object.create(disc), { chainGL: yes, hasChainGL: yes, rect: () => (whole ? { width: 0, height: 0 } : disc.rect()) });
  const helper = createSceneHelper({
    page, ensureGeoFresh: noop, getDisc: () => pane, getFluid: () => ({ hasDomain: no }), getLodGov: () => ({ jsEma: 0, lod: 0, hasDir: false }), getGovernor: () => null, isPaneOn: no, isInLodStill: no, strandy: yes, both: no, fluidy: no, marksOn: no, isFrieze: no,
    activeEuclidChart: noop, fluidHasStructuralOverlay: no, getProtoStats: () => null, printHasMirrors: no, figureTheta: () => feats.map(() => 0), figured: no, ensureCommas: noop, layCorners: noop, styleOf: () => null, setSceneState: (made) => { sc = made; },
  });
  const collar = page.pane.collar = helper.chainOf();
  const rings = collar.map((got) => (got ? (got.strands ? got : [got]) : []).filter((s) => !s.open && s.length > 2 && (kind !== 'pebbles' || s.look === 'fill')).map((s) => s.map(flat))), sizes = collar.map((got) => Math.max(0, ...(got?.strands ? got : []).map((s) => s.cuspE || 0)));
  return {
    list(all = false) {
      whole = all;
      helper.buildSceneForCurrent();
      const byF = Array.from({ length: n }, () => []); for (const c of sc.cones) byF[c.f].push(c);
      if (!all) setUhpCollarForTiles(sc.tiles, uhpCollarInfo({ collar }, sc, byF, n, 0.075, true, told));
      return sc;
    },
    holds: ({ cones, rims, ideal }) => {
      const copies = [...cones, ...rims].filter((c) => rings[c.f]?.length).map((c) => [rings[c.f], inv(c.T)]);
      return (p) => ideal.some(({ f, X }) => X[2] * p[2] - X[0] * p[0] - X[1] * p[1] <= sizes[f]) || copies.some(([polys, back]) => {
        const [x, y] = flat(apply(back, p));
        return polys.some((poly) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < poly[i][0] + ((y - poly[i][1]) * (poly[j][0] - poly[i][0])) / (poly[j][1] - poly[i][1])) on = !on; return on; });
      });
    },
  };
}

// (What lies out of the window is left out of the half-plane's list and of the band's. Past 16 times it was the chart's own window still, turned as the chart is, and the picture stands in the camera's: as the zoom passed 16 the green stone of
// 222∞ went from the half-plane with a fifth of the pane, ∞∞f lost a ring, and on a phone fff nine tenths of its picture. A second reader's find, Fri 25 Dec 2026)
test('past 16 times the page lists every stone and every ring that comes into the half-plane and the band, however the chart is turned, and not the thousands beside it', () => {
  let seed = 12345; const R = () => (seed = (seed * 48271) % 2147483647) / 2147483647, modes = new Set();
  let held = 0, listed = 0, whole = 0;
  for (const [i, sig] of ['222∞', '∞∞f', 'fff', '*642', '22*∞'].entries()) for (const chart of ['uhp', 'band']) for (const [k, kind] of ['pebbles', 'chain'].entries()) {
    const [W, H] = (i + k) % 2 ? [412, 915] : [1376, 894], pic = picture(sig, chart, W, H, chart === 'uhp' ? 2 * Math.PI * R() : 0);
    try {
      pic.m.st.view = mul(mul(mul(rot(6.3 * R()), tx(1.6 * R())), rot(6.3 * R())), pic.m.st.view); refreshView(pic.m);
      const { list, holds } = listOf(pic, kind), [x, y] = [W * R(), H * R()];
      for (const z of [16.5, 24, 200]) {
        // (a step in the half-plane below 16 goes by its rim, and may come past 16 before the camera is there)
        while (!pic.mode() || pic.z() < z - 1e-9) { const by = Math.max(0.01, Math.min(0.3, Math.log(z / pic.z()))); pic.camera.zoomPattern(Math.exp(by), x, y, by); }
        modes.add(`${chart} ${pic.mode()}`);
        const G = pic.disc.hypGeom(), places = []; for (let a = 0; a <= 12; a++) for (let b = 0; b <= 8; b++) { const p = unproject(G, (W * a) / 12, (H * b) / 8)?.p; if (p) places.push(p); }
        // (the first picture is walked by an estimate of how far the strands reach, and those after it by what the pane has measured)
        const first = list(), atFirst = holds(first), nFirst = first.tiles.length; list(); const then = list(), later = holds(then), nThen = then.tiles.length, all = list(true), there = holds(all), lost = [];
        for (const p of places) if (there(p)) { held++; if (!atFirst(p) || !later(p)) lost.push(p); }
        if (pic.mode() !== 2) { listed += nFirst + nThen; whole += 2 * all.tiles.length; }
        assert.equal(lost.length, 0, `${sig}, ${chart} turned by ${pic.view.uhpAngle.toFixed(2)}, ${kind}, ${W} by ${H} at ${pic.z().toFixed(1)} times about ${x.toFixed(0)}, ${y.toFixed(0)}: ${lost.length} of ${places.length} places are bare that lie on one, ${nFirst} and ${nThen} tiles listed of ${all.tiles.length}`);
      }
    } finally { pic.end(); }
  }
  assert.deepEqual([...modes].sort(), ['band 2', 'band 4', 'uhp 1', 'uhp 2']);
  assert.ok(held > 2000 && listed < 0.2 * whole, `${held} places on stones and in rings; ${listed} tiles listed, of ${whole} with no window`);
});

// (An open funnel is listed by its cuff, and is all that lies beyond it. With a walk no longer than the window, a picture that stood whole in a
// funnel had none in its list, for a tap or a name to find: seen on Thu 24 Dec 2026, before the shorter walk went out.)
test('past 16 times a picture that stands in a funnel has the funnel in its list, however far away the cuff is', () => {
  const [W, H] = [1376, 894], no = () => false;
  let whole = 0;
  for (const [sig, chart] of [['22f', 'disc'], ['33f', 'disc'], ['22f', 'klein'], ['oof', 'disc']]) for (const [ax, ay] of [[0.5, 0.15], [0.5, 0.9], [0.26, 0.3], [0.34, 0.15]]) {
    const pic = picture(sig, chart, W, H), page = { view: pic.view, print: { kind: 'quotient', size: [], cornerSize: [] }, pane: { collar: null } };
    const { sceneRadius } = createPageSceneReach({ page, getDisc: () => pic.disc, strandy: no, figured: no });
    try {
      for (const z of [17, 40]) {
        while (pic.z() < z) pic.camera.zoomPattern(1.12, ax * W, ay * H, Math.log(1.12));
        const G = pic.disc.hypGeom(), R = sceneRadius(), seen = [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2]].map(([x, y]) => unproject(G, x, y)?.p).filter(Boolean);
        const over = (r) => scene(pic.m, r, { cache: false, onlyLines: true }).funnels.filter((f) => seen.some((p) => p[0] * f.n[0] + p[1] * f.n[1] < p[2] * f.n[2]));
        const all = over(7.4), at = `${sig}, ${chart} at ${pic.z().toFixed(0)} times about ${ax}, ${ay}`;
        assert.equal(over(R).length, all.length, `${at}: the walk goes to ${R.toFixed(2)}, and the cuffs lie ${all.map((f) => Math.asinh(Math.abs(f.n[2])).toFixed(2)).join(' and ')} away`);
        if (all.some((f) => Math.asinh(Math.abs(f.n[2])) > viewRadius(G))) whole++;
      }
    } finally { pic.end(); }
  }
  assert.ok(whole >= 8, `${whole} pictures stood whole in a funnel`);
});

// (Nor had it anything where the window stood past the cut of a cusp: the tiles round it are listed by their outlines, a mirror by the ends of its
// stretches, and both are cut off inside the cusp. Zoomed in towards one, every mirror of ∗23∞ went at one stroke as the picture passed 16 times:
// seen on Thu 24 Dec 2026, before the shorter walk went out.)
test('past 16 times a picture that stands in a cusp has the mirrors that run through it in its list, and the tiles, one at every place', () => {
  const [W, H] = [1376, 894], no = () => false;
  let lost = 0, bare = 0;
  for (const [sig, chart] of [['*23∞', 'disc'], ['3*∞', 'disc'], ['*∞∞∞∞', 'disc'], ['*∞∞∞∞', 'klein']]) for (const which of [0, 1]) {
    const pic = picture(sig, chart, W, H), { m, disc } = pic, page = { view: pic.view, print: { kind: 'jets', size: [], cornerSize: [] }, pane: { collar: null }, layout: {}, choice: { sel: [], active: null, pv: null }, hand: { probe: null } };
    const { sceneRadius } = createPageSceneReach({ page, getDisc: () => disc, strandy: no, figured: no, marksOn: no });
    try {
      // (towards one of the two cusps nearest by, as far out as the rim is not in the picture yet)
      const home = scene(m, 3.4, { cache: false }), X = home.ideal.concat(home.tips).map((c) => c.X).sort((a, b) => a[2] - b[2])[which], k = 0.9 * disc.Rpx() / X[2], ax = W / 2 + k * X[0], ay = H / 2 - k * X[1];
      for (const z of [17, 30]) {
        while (pic.z() < z) pic.camera.zoomPattern(1.12, ax, ay, Math.log(1.12));
        const G = disc.hypGeom(), R = sceneRadius(), at = `${sig}, ${chart} at ${pic.z().toFixed(0)} times about ${ax.toFixed(0)}, ${ay.toFixed(0)}`, seen = [];
        for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) seen.push(unproject(G, (W * i) / 12, (H * j) / 8).p);
        // (a stretch shows where the window lies on both sides of its line, and one of its places in it)
        const shows = ([a, b]) => {
          const n = mcross(a, b);
          if (!seen.some((p) => mdot(p, n) > 0) || !seen.some((p) => mdot(p, n) < 0)) return false;
          for (let i = 0, L = dist(a, b); i <= 60; i++) { const s = Math.sinh((1 - i / 60) * L) / Math.sinh(L), t = Math.sinh((i / 60) * L) / Math.sinh(L), q = disc.toScreen([0, 1, 2].map((c) => a[c] * s + b[c] * t)); if (q && q[0] > 0 && q[1] > 0 && q[0] < W && q[1] < H) return true; }
          return false;
        };
        const mirrors = (r) => scene(m, r, { cache: false }).segs.filter(shows).length, all = mirrors(6.9);
        assert.equal(mirrors(R), all, `${at}: the mirrors that show, walked ${R.toFixed(2)} out`);
        if (mirrors(viewRadius(G)) < all) lost++;
        // (the Quotient without the marks: the tiles alone, with the arms of those round the cusp. A tile holds a place that is within all its sides
        // but the chord by which it is cut off)
        page.pane.collar = Object.assign([], { byTile: true });
        const bareFrom = (r) => { const tiles = scene(m, r, { onlyLines: true, skipSegs: true, arms: Math.min(r, 3.6) }).tiles.map((t) => ({ back: inv(mul(t.Mc, m.geo.Ci[t.y])), sides: m.geo.hex[t.y].sides.filter((s) => s.chord === undefined) })); return seen.filter((p) => !tiles.some(({ back, sides }) => { const q = apply(back, p); return sides.every((s) => mdot(q, s.n) < 1e-6 * q[2]); })).length; };
        assert.equal(bareFrom(sceneRadius()), 0, `${at}: the places on no tile`);
        if (bareFrom(viewRadius(G))) bare++;
        page.pane.collar = null;
      }
    } finally { pic.end(); }
  }
  assert.ok(lost >= 6 && bare >= 1, `a walk that ends with the window lost mirrors in ${lost} pictures and tiles in ${bare}`);
});

// (A weave tells each band its colour by the points on its two sides, once, and keeps it. Until Fri 25 Dec 2026 it told it from what stood in the window: opened at 3 times ∗3333 had a gray band for a purple one, 2×× a
// blue one for a gray, and deep in a zoom 3333, 22222 and 222222 were gray all over. And the Kagome, which draws of the bands of one colour that cross but one, chose among those that the window had.)
test('a weave has the colours of the whole picture, and the Kagome its bands, at whatever zoom and place it is opened: as the picture that is zoomed in by hand has them', () => {
  const [W, H] = [1705, 1026], no = () => false, cameras = new Set();
  let opened = 0;
  for (const [sig, chart, ax, ay, zs] of [
    ['*3333', 'disc', 0.5, 0.5, [3, 66]], ['2xx', 'disc', 0.6, 0.45, [3]], ['333x', 'disc', 0.5, 0.5, [3, 12]], ['o**', 'klein', 0.55, 0.6, [3]], ['*22*', 'uhp', 0.5, 0.5, [3]], ['*222222', 'disc', 0.45, 0.55, [3, 800]], ['22**', 'band', 0.4, 0.5, [3]], ['ooooooo', 'disc', 0.5, 0.5, [3]],
    ['o33', 'disc', 0.74, 0.35, [16.4]], ['3333', 'klein', 0.7, 0.4, [25, 1800]], ['22222', 'disc', 0.62, 0.55, [66, 5000]], ['222222', 'disc', 0.4, 0.3, [30, 900]], ['oo', 'disc', 0.55, 0.52, [200]], ['2223', 'band', 0.45, 0.6, [40, 700]],
  ]) {
    const pic = picture(sig, chart, W, H), { m, disc } = pic, feats = featuresOf(m), points = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), corners = feats.filter(isCorner);
    const page = { view: { ...pic.view, feats, featAt: new Map(feats.map((x) => [x.key, x])) }, print: { kind: 'weave', size: [], cornerSize: [] }, pane: { collar: null } };
    const { sceneRadius } = createPageSceneReach({ page, getDisc: () => disc, strandy: no, figured: no, marksOn: no });
    /** The page's weave as a page has it that is opened now, and what it says of the picture as it stands: each band's colour, how much of its width the Kagome draws, and whether there is a Kagome, asked before one is drawn and after. */
    const open = () => {
      const parts = [0, 1].map(() => createPageWeave({ page, getDisc: () => disc, getTimes: () => ({}), ensureGeoFresh: noop, woven: no, say: noop, markDirty2AndRequest: noop }, { sceneRadius })), all = points.concat(corners);
      for (const { wv } of parts) Object.assign(wv, { pointAt: new Map(points.map((x, j) => [x.i, j])), cornerAt: new Map(corners.map((x, j) => [x.corner, points.length + j])), nF: all.length, colors: all.map((x) => x.color) });
      const { wv, weaveOf, getKagomeState } = parts[0], words = ({ ok, bands, crossings }) => `${ok}, of ${bands} bands and ${crossings} crossings`, asked = words(parts[1].evalKagomeStatus(true));
      return () => {
        const at = {};
        for (const kind of ['weave', 'kagome']) { page.print.kind = kind; weaveOf(scene(m, sceneRadius(), { cache: false }), new Set()); }
        for (const { classes } of wv.picked) for (const c of classes) at[c.key] = [wv.memo.get(c.key), c.drawn.toFixed(3)];
        return { at, asked, drawn: words(getKagomeState()) };
      };
    };
    try {
      const byHand = open(), whole = byHand();
      assert.ok(Object.keys(whole.at).length > 1, `${sig}: ${Object.keys(whole.at).length} bands`);
      assert.equal(whole.asked, whole.drawn, `${sig}: has it a Kagome, asked before one is drawn and after`);
      for (const z of zs) {
        while (pic.z() < z - 1e-9) { const by = Math.min(Math.log(1.3), Math.log(z / pic.z())); pic.camera.zoomPattern(Math.exp(by), ax * W, ay * H, by); }
        const at = `${sig}, ${chart} at ${pic.z().toFixed(1)} times (camera ${pic.mode()})`;
        cameras.add(pic.mode()); opened++;
        assert.deepEqual(open()(), whole, `${at}: opened there`);
        assert.deepEqual(byHand(), whole, `${at}: zoomed in to`);
      }
    } finally { pic.end(); }
  }
  assert.ok(opened > 18 && cameras.size === 5, `${opened} pages, in the cameras ${[...cameras]}`);
});

// (six decimals of the view whatever the zoom: at a million times a page opened at its own address 130 to 300 px beside the place that had been on the screen, and at 66 million times thousands. Found Fri 25 Dec 2026)
test('an address says where a deep picture stands to less than half a px, in every chart, far inside and by the rim, up to a thousand million times; and it is no longer than that asks', () => {
  const [W, H] = [1705, 1026], R = 0.94 * H / 2, seen = new Map();
  for (const sig of ['*642', '3333', 'oo', '234567', 'ooooooo']) for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const [dx, dy] of [[0, 0], [205, 82], [0.6 * R, 0.8 * R], [0, R]]) {
    const pic = picture(sig, chart, W, H);
    try {
      pic.camera.movePattern([0, 0], [-0.1, 0.55], false, true);
      while (pic.z() < 1e9) {
        pic.camera.zoomPattern(2.3, W / 2 + dx, H / 2 + dy, Math.log(2.3));
        const d = pic.disc.deep(), V = pic.m.st.view;
        if (!d) continue;
        const words = encodeDeepUrlParams(d, V, null, d.unitPx), { dm } = parseDeepUrlParams(new URLSearchParams(words.join('&'))), told = d.mode === 2 ? dm : mul(deepRise(d, { ...d, vRefPx: d.unitPx }), dm), gone = mul(told, inv(V)), s = [0, 0, 0];
        for (const [x, y] of [[0.5, 0.5], [0.3, 0.4], [0.7, 0.65], [0.5, 0.2]]) {
          const q = deepUnproject(d, W, H, x * W, y * H);
          if (!q) continue;
          deepProjectInto(d, W, H, apply(gone, q.p), s);
          assert.ok(Math.hypot(s[0] - x * W, s[1] - y * H) < 0.5, `${sig}, ${chart}, about ${dx},${dy} at ${pic.z().toExponential(1)} times (camera ${d.mode}): the place lies ${Math.hypot(s[0] - x * W, s[1] - y * H).toFixed(1)} px off by ${words.join('&')}`);
        }
        const places = Math.max(...words.find((w) => w.startsWith('dm=')).split('_').map((w) => (w.split('.')[1] ?? '').length));
        if (pic.z() < 200) assert.ok(places <= 8, `${sig}, ${chart} at ${pic.z().toFixed(0)} times: ${places} decimals`);
        seen.set(chart + d.mode, Math.max(places, seen.get(chart + d.mode) ?? 0));
        for (const w of encodeDeepUrlParams(d, V, null, d.unitPx, true)) assert.match(w, /^[a-z]+=[A-Za-z0-9_.-]+$/, 'letters that an address passes on as they are');
      }
    } finally { pic.end(); }
  }
  assert.equal(seen.size, 8, `${[...seen]}: both cameras of every chart`);
  // (by the rim a length of the surface stays as large as it is, however far one goes in: but for the way along the rim of Klein's disc)
  for (const by of ['disc1', 'band4', 'uhp1']) assert.ok(seen.get(by) <= 8, `${[...seen]}`);
  assert.ok(seen.get('disc2') >= 12 && Math.max(...seen.values()) <= 14, `${[...seen]}`);
});

// (An address tells the zoom, the rim and the view in six or seven digits. By those the disc's middle lay a hundredth of a px beside that of the window, and the camera turned right round; and that turn is a motion of thousands, by
// whose square what the digits leave out of the view was as large as the view itself. 3333, 2223, *642 and *237, zoomed to 40 times by the keys, loaded again and zoomed on, had nothing in their pane any more. Found Sat 26 Dec
// 2026, Hub #570)
test('a deep picture that is read back from its own address goes on under a hand as if it had never been put away, about the middle of the disc too', () => {
  const [W, H] = [1000, 700], mid = [W / 2, H / 2]; let looks = 0;
  /** A page of its own, loaded at the words that say where this one stands (page-load.js, openDeep). */
  const loadedAt = (left, sig, chart) => {
    const pic = picture(sig, chart, W, H), d = left.disc.deep(), ld = parseDeepUrlParams(new URLSearchParams(encodeDeepUrlParams(d, left.m.st.view, null, d.unitPx).join('&')));
    const told = deepOfLink(ld, d.chartId, d.unitPx, chart === 'band' ? pic.disc.SBase() : d.unitPx), deep = deepStood(told);
    Object.assign(pic.m.st, { view: mul(deepRise(deep, told), ld.dm), root: left.m.st.root }); refreshView(pic.m);
    pic.disc.setDeep(deep);
    Object.assign(pic.view, { patLogZoom: ld.logZ, patZoom: Math.exp(ld.logZ) }); return pic;
  };
  const HANDS = { 'zoomed on by 2 %': (pic, z) => zoomedTo(pic, 1.02 * z, mid), 'zoomed on by 2 % about another place': (pic, z) => zoomedTo(pic, 1.02 * z, [620, 300]), 'zoomed on by 2 % about a third': (pic, z) => zoomedTo(pic, 1.02 * z, [560, 450]), 'zoomed out to 12': (pic) => zoomedTo(pic, 12, mid), 'slid by 90 px': (pic) => { for (let i = 0; i < 10; i++) pic.hand.slideBy(9, 0, mid[0] + 9 * i, mid[1]); } };
  /** Where the points of the surface stand on the screen that the page lists about its window, the nearest to the middle first: [x, y, how far from there]. */
  const pointsOf = (pic) => { const { cones, corners } = scene(pic.m, dist(pic.disc.toPoint(...mid).p, ORIGIN) + 1.6); return [...cones, ...corners].filter((c) => !c.ideal).map((c) => pic.disc.toScreen(c.p)).filter(Boolean).map(([x, y]) => [x, y, Math.hypot(x - mid[0], y - mid[1])]).sort((a, b) => a[2] - b[2]); };
  for (const [sig, ...charts] of [['3333', 'disc', 'klein', 'uhp', 'band'], ['2223', 'disc', 'klein'], ['*642', 'disc', 'band'], ['*237', 'disc'], ['23∞', 'uhp', 'band']]) for (const chart of charts) for (const about of [mid, [503, 348]]) for (const z of [17, 40, 700]) for (const [name, hand] of Object.entries(HANDS)) {
    if (z === 700 && name !== 'zoomed on by 2 %') continue;
    const [was, now] = [false, true].map((loaded) => {
      let pic = picture(sig, chart, W, H);
      try { zoomedTo(pic, z, about); if (loaded) { const left = pic; left.end(); pic = loadedAt(left, sig, chart); } hand(pic, z); return pointsOf(pic); } finally { pic.end(); }
    }), at = `${sig}, ${chart}, zoomed to ${z} times about ${about}, loaded again and ${name}`;
    looks++; assert.ok(was.length > 0 && now.length > 0, `${at}: ${now.length} points in its list, for ${was.length}`);
    // (as well as the few digits have it: a px in the window, and as much more as a place lies farther from there)
    for (const [x, y, r] of was.slice(0, 5)) { const off = Math.min(...now.map(([u, v]) => Math.hypot(u - x, v - y))); assert.ok(off < 1 + 0.002 * r, `${at}: a point ${r.toFixed(0)} px from the middle is ${off.toFixed(1)} px off`); }
  }
  assert.equal(looks, 242);
});

// (From the disc's middle on the camera turns to where the rim is nearest, and that takes its frame seven units away. From there the search for the tile under the picture went through 16,000 of them and came to none where a surface has two
// half turns side by side: 2223, 22*3 and their like, zoomed by the keys to 17 to 47 times and on by a wheel, or by a link with a zoom and no place, had nothing in the pane, and each notch took a tenth of a second to four. Found
// Sat 26 Dec 2026, Hub #570)
test('zoomed past 16 times about the middle of the disc and then about another place, the page stands on a tile under its picture, on a surface with two half turns side by side too', () => {
  const [W, H] = [1000, 700]; let turned = 0, held = 0;
  /** The tiles that the page lists, and where the points of the surface stand, the nearest to the middle first. */
  const listed = (pic) => { const { tiles, cones, corners } = scene(pic.m, Math.min(6.6, pic.disc.radius() + 0.5)); return { tiles, at: [...cones, ...corners].filter((c) => !c.ideal).map((c) => pic.disc.toScreen(c.p)).sort((a, b) => Math.hypot(a[0] - W / 2, a[1] - H / 2) - Math.hypot(b[0] - W / 2, b[1] - H / 2)) }; };
  for (const sig of ['2223', '22*3', '2*32', '22222', '22∞2', '222∞', '3333', '*642']) for (const z of [17, 28, 45]) for (const about of [[620, 300], [120, 90]]) {
    const pic = picture(sig, 'disc', W, H), said = `${sig} at ${z} times, and on about ${about}`;
    try {
      zoomedTo(pic, z, [W / 2, H / 2]); const { nx, ny } = pic.disc.deep(), was = listed(pic).at.filter(([x, y]) => Math.hypot(x - W / 2, y - H / 2) < 2 * W).slice(0, 3); zoomedTo(pic, 1.01 * z, about); const cam = pic.disc.deep(), { tiles, at } = listed(pic), high = pic.m.st.view[8]; if (Math.hypot(cam.nx - nx, cam.ny - ny) > 1) turned++;
      assert.ok(high < 40 && tiles.length > 5, `${said}: it stands on a tile ${Math.acosh(high).toFixed(1)} away from its picture, and lists ${tiles.length}`);
      for (const [x, y] of was) { const u = about[0] + (x - about[0]) * 1.01, v = about[1] + (y - about[1]) * 1.01, off = Math.min(...at.map(([a, b]) => Math.hypot(a - u, b - v))); held++; assert.ok(off < 0.01, `${said}: a point of the surface is ${off.toFixed(3)} px off`); }
    } finally { pic.end(); }
  }
  assert.ok(turned > 40 && held > 30, `${turned} times the camera had turned, and ${held} points were held`);
});

// (his 642 on the band, Wed 23 Dec 2026, 17:42: 50 px of drift were told of a drag that held)
test('the page\'s own camera tells the meter of a slide in the coordinates that it came in, on every chart, at zoom 1 and past 16 times', () => {
  for (const chart of ['band', 'uhp', 'disc', 'klein']) for (const [W, H] of [[1376, 894], [420, 700]]) {
    const pic = picture('642', chart, W, H);
    try {
      const told = [], meter = createPanDrift({ now: () => 0, frame: () => 0, emit: (kind, e) => told.push(e.driftPx) });
      const slide = (x, y, dx, dy) => {
        const from = pic.hand.coordAt(pic.disc.toPoint(x, y), x, y), to = pic.hand.coordAt(pic.disc.toPoint(x + dx, y + dy), x + dx, y + dy);
        const sample = meter.begin(pic.m, pic.disc, 'drag');
        meter.finish(sample, pic.m, pic.disc, from, to, pic.camera.movePattern(from, to, true, true, sample) !== false);
      };
      const slides = () => { for (let i = 0; i < 24; i++) slide(W * (0.5 + 0.15 * Math.sin(i)), H * (0.5 + 0.15 * Math.cos(1.7 * i)), 11 * Math.cos(2 * i), 17 * Math.sin(i)); };
      slides();
      while (pic.z() < 40) pic.camera.zoomPattern(1.6, 0.4 * W, 0.55 * H, Math.log(1.6));
      assert.ok(pic.mode() > 0, `${chart}: no camera of its own at zoom ${pic.z()}`);
      slides();
      const { samples, maxErrorPx } = meter.snapshot(), at = `642, ${chart}, ${W} by ${H}`;
      assert.ok(samples >= 24, `${at}: ${samples} of 48 slides were looked at`);
      assert.ok(maxErrorPx < 0.05 && !told.length, `${at}: exact slides are told ${maxErrorPx} px off`);
    } finally { pic.end(); }
  }
});

// The step of a picture was told past 16 times by the camera's own middle, which lies thousands of px outside of it: a drag of 12 px was one of 4,000 to 13,000 for the meter, so that each of its pictures was counted for a
// ghost, and a step too short to blur for the shutter of the Jets, which left the exposure out of many a picture. (The pass over the page of 24 and 25 Dec 2026, Hub #570.)
test('past 16 times a step of the hand is as long for the meter and for the shutter as it is on the screen, in all four charts', () => {
  const [W, H] = [1376, 894], pace = { openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60 }; let seen = 0;
  for (const chart of ['disc', 'klein', 'band', 'uhp']) {
    const pic = picture('*642', chart, W, H), domain = buildFluidDomain(pic.m);
    try {
      for (const z of [12, 18.6, 57, 900]) {
        while (pic.z() < z) pic.camera.zoomPattern(1.2, W / 2 + 40, H / 2 - 30, Math.min(Math.log(1.2), Math.log(z / pic.z()) + 1e-9));
        const disc = { zoom: pic.disc.zoom, cx: pic.disc.cx, cy: pic.disc.cy, Rpx: pic.disc.Rpx, deep: pic.disc.deep }, stands = () => ({ kind: 'H', M: picToDomMatrix(pic.m, domain).M });
        const shutter = createFluidShutter({ deps: { getChartKind: () => chart, getUhpAngle: () => 0, getDisc: () => disc, getMotionShutter: () => 2 }, loop: { fluidDomainKey: 'k', fluidDomain: domain }, isWaves: () => false, devLoop: { isPhone: false } });
        shutter.expose(stands(), pace, W, H);
        for (const [dx, dy] of [[12, 0], [0, 12], [-8, 5], [3, -4]]) {
          const x = 0.45 * W, y = 0.48 * H, at = `${chart} at ${z} times (camera ${pic.mode()}), a step of ${dx}, ${dy} px`, long = Math.hypot(dx, dy);
          pic.mark(); pic.camera.movePattern(pic.hand.coordAt(pic.disc.toPoint(x, y), x, y), pic.hand.coordAt(pic.disc.toPoint(x + dx, y + dy), x + dx, y + dy));
          // (the step as a motion, by where three points went)
          const [c, ex, ey] = [ORIGIN, [Math.sinh(1), 0, Math.cosh(1)], [0, Math.sinh(1), Math.cosh(1)]].map((p) => pic.carried(p)), a = ex.map((v, i) => (v - Math.cosh(1) * c[i]) / Math.sinh(1)), b = ey.map((v, i) => (v - Math.cosh(1) * c[i]) / Math.sinh(1));
          const told = computeCameraFidelityMotion({ kind: 'H', chart, W, H, Rpx: pic.disc.Rpx(), fitW: W, zoom: pic.disc.zoom, prevZoom: pic.disc.zoom, deep: pic.disc.deep(), frameAccH: so21StepToPSU([a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]) });
          assert.ok(told.flowPx > 0.7 * long && told.flowPx < 3 * long, `${at}: the meter is told ${told.flowPx.toFixed(1)} px`);
          if (pic.mode()) {
            assert.ok(Math.hypot(told.shiftUv[0] * W - dx, -told.shiftUv[1] * H - dy) < 0.35 * long, `${at}: … and ${(told.shiftUv[0] * W).toFixed(1)}, ${(-told.shiftUv[1] * H).toFixed(1)}`); seen++;
            // (and the meter, which holds the picture against the one before where the camera has taken that, finds the hand's way in all of the window. Until Sat 26 Dec 2026 it looked for the disc unzoomed in
            // the views by the rim, and let the way run out towards its edge)
            const light = (u, v) => 0.5 + 0.3 * Math.sin(40 * u + 22 * v), was = smallPicture(light), now = smallPicture((u, v) => light(u - dx / W, v + dy / H));
            const changed = (how) => { const b = changeOf(now, was, { uZoomRatio: 1, uAspect: W / H, ...how }); let sum = 0, n = 0; for (let i = 0; i < 64; i += 4) { sum += b[i + 3] * b[i] ** 2; n += b[i + 3]; } return [Math.sqrt(sum / n), n / 255 / 16]; };
            const [left, looked] = changed({ uShiftUv: told.shiftUv, uDiscMask: [...told.discMask.slice(0, 3), told.discMask[3] ?? 0.5], uRotRad: told.rotRad }), [all] = changed({ uShiftUv: [0, 0] });
            assert.ok(left < 0.4 * all + 0.6 && looked > 0.85, `${at}: a change of ${left.toFixed(1)} is left of ${all.toFixed(1)}, in ${(100 * looked).toFixed(0)} % of the window`);
          }
          const open = shutter.expose(stands(), pace, W, H);
          assert.ok(open && shutter.framePx() > 0.7 * long && shutter.framePx() < 3 * long, `${at}: the shutter goes by ${shutter.framePx().toFixed(1)} px`);
        }
      }
    } finally { pic.end(); }
  }
  assert.ok(seen >= 40, `${seen} steps past 16 times`);
});

/** The Jets' fine window over such a picture, asked for in every frame as the display asks (fluid-display-hyp-child.js), and without a card: `fills` is what its fillings start from, as { fresh, away: how far the piece has gone in it }. */
function windowOver(pic, domain, chart, W, H) {
  const dev = deviceView(), base = hypZoomBase(dev, { tabletHigh: false, simRes: null, dyeRes: 2560 }, {}), win = newHypWin(), fills = [];
  let size = [2560, 2560, 192, 192];
  const rt = { isReady: () => true, pollReady: () => true, resizeGrid: (...s) => { size = s.slice(0, 4); return true; }, getDyeSize: () => size.slice(0, 2), getSimSize: () => size.slice(2), getFbos: () => ({ vel: {}, dye: {} }), setPassState: noop, clearFbo: noop };
  const grid = { dyeRes: 2560, dyeW: 2560, dyeH: 2560, simW: 192, simH: 192 }, { st, sideFor } = createZoomState(rt, { simRes: 192, dyeRes: 2560, minDwellS: 0.45, activeCutoff: 0.002 });
  const fill = (target, tex, w, h, isVel, res, from) => { if (!isVel) fills.push({ fresh: from.fresh, away: from.fresh ? 0 : maxWinTravel(from.shiftM, from) }); };
  const sync = createHypSync({ rt, st, sideFor, dev, base, win, grid, walls: createHypWalls({}, 40), anchorS: {}, maxTexSize: 4096, fill, grain: createInkGrain() });
  const plan = () => computeHypChildPlan(chart, { W, H, uhpAngle: pic.view.uhpAngle, zoom: pic.disc.zoom, G: pic.disc.hypGeom(), lies: st.active ? win.mode : null }), stands = () => picToDomMatrix(pic.m, domain).M;
  return {
    win, st, fills,
    frame(more = null) {
      const p = plan();
      return p.visible !== false && sync.frame(domain, { M: stands(), C: p.C, Cinv: p.Cinv, wantHalfR: p.wantHalfR, winMode: p.winMode || 0, winCenter: p.winCenter || null, winHalf: p.winHalf || null, feather: p.feather || 0.085, isUhp: chart === 'uhp', isBand: chart === 'band', zoom: pic.disc.zoom, parentPpt: 9, parentVelTex: {}, parentDyeTex: {}, parentDyeRes: 1024, dt: 1 / 60, unitPx: 1000, ...more });
    },
    held() { sync.trackPaused(stands(), plan().C); },
    /** Where the point p of the picture lies in the window's own picture: 0 in its middle, 0.5 at its border. */
    at(p) {
      const q = apply(win.Cinv, p), [x, y] = win.mode === 1 ? [q[0] / (q[2] - q[1]), 1 / (q[2] - q[1])] : [q[0] / (1 + q[2]), q[1] / (1 + q[2])];
      return [(x - win.center[0]) / (2 * win.half[0]), (y - win.center[1]) / (2 * win.half[1])];
    },
  };
}

// As a zoom passed 16 times the fine window of the Jets and of the Fluid was shut, until the rim was 16 windows away, at some 50 times. In one picture the light of 3333's streams went by 12 to 15 of 255, and from there to 50 they were
// the whole grid's, soft. (Found as the pass over the page was read, Sat 26 Dec 2026, Hub #570.)
test('as a zoom goes on past 16 times, and as it comes back, the fine window of the Jets stays over the picture with the ink it has, in every chart and place where it was', () => {
  let passed = 0;
  for (const [sig, chart, x, y, slid, size] of [['3333', 'disc', 0.5, 0.5], ['3333', 'disc', 0.3, 0.4], ['*642', 'klein', 0.42, 0.56], ['3333', 'band', 0.4, 0.45], ['*642', 'band', 0.5, 0.4, 0, [443, 771]], ['22222', 'uhp', 0.5, 0.4], ['oo', 'disc', 0.6, 0.5], ['*2223', 'klein', 0.55, 0.4, 560], ['iii', 'disc', 0.5, 0.6, 500, [820, 1100]]]) {
    const [W, H] = size || [1200, 800];
    const pic = picture(sig, chart, W, H), domain = buildFluidDomain(pic.m), modes = new Set();
    try {
      while (pic.z() < 8) pic.camera.zoomPattern(1.2, x * W, y * H, Math.log(1.2));
      for (let left = slid || 0; left > 0; left -= 40) { const a = pic.hand.coordAt(pic.disc.toPoint(0.7 * W, 0.5 * H), 0.7 * W, 0.5 * H), b = pic.hand.coordAt(pic.disc.toPoint(0.7 * W - 40, 0.5 * H), 0.7 * W - 40, 0.5 * H); pic.camera.movePattern(a, b); }
      const w = windowOver(pic, domain, chart, W, H); for (let i = 0; i < 60; i++) w.frame();
      const ends = [1, -1].map((way) => { for (let i = 0; i < 400 && (way > 0 ? pic.z() < 80 : pic.z() > 12); i++) {
        const was = pic.mode(), n = w.fills.length, at = `${sig}, ${chart}, about ${x}, ${y}, at ${pic.z().toFixed(1)} times`;
        pic.camera.zoomPattern(Math.exp(0.02 * way), x * W, y * H, 0.02 * way);
        assert.ok(w.frame(), `${at}: the window is shut`);
        assert.equal(w.st.targetBlend, 1, at); assert.ok(w.st.blendAlpha > 0.9, `${at}: the window came in anew, ${w.st.blendAlpha}`);
        for (const { fresh, away } of w.fills.slice(n)) assert.ok(!fresh && away < 0.2, `${at}: the window was filled ${fresh ? 'from the piece' : `from a place ${away.toFixed(2)} of its size away`}`);
        if (pic.mode() || chart === 'band') for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) { const p = pic.disc.toPoint(u * W, v * H)?.p; if (p) assert.ok(Math.max(...w.at(p).map(Math.abs)) < 0.47, `${at}: the window does not hold ${u}, ${v} of the picture: ${w.at(p)}`); }
        if (pic.mode() !== was) { modes.add(`${was}${pic.mode()}`); passed++; }
      } return pic.mode(); });
      assert.ok(modes.size >= 2, `${sig}, ${chart}: ${[...modes]}, ends ${ends}`);
    } finally { pic.end(); }
  }
  assert.ok(passed >= 24, `${passed} changes of the camera`);
});

// Some way out in the disc the window turns to lie along the rim: its grid gets another shape there, and begins anew. The middle of a picture goes farther out by a little as a zoom about a place draws it there, and about any place in a narrow
// ring (0.55 to 0.585 of the way out, 0.845 to 0.895 in Klein's) it went over that border once on the way in and once on the way out. (Found as the pass over the page was read, Sat 26 Dec 2026, Hub #570.)
test('past 16 times a zoom about a place in the ring where the fine window turns to lie along the rim keeps the window that it has, in and out, in the disc and in Klein\'s', () => {
  const [W, H] = [1200, 800]; let over = 0;
  for (const [sig, chart, out] of [['3333', 'disc', 0.555], ['*642', 'disc', 0.565], ['3333', 'disc', 0.58], ['*642', 'klein', 0.855], ['3333', 'klein', 0.87], ['*642', 'klein', 0.885]]) {
    const pic = picture(sig, chart, W, H), domain = buildFluidDomain(pic.m), told = new Set(), x = W / 2 - 0.8 * out * pic.disc.Rpx(), y = H / 2 + 0.6 * out * pic.disc.Rpx();
    try {
      while (pic.z() < 13) pic.camera.zoomPattern(1.1, x, y, Math.log(1.1));
      const w = windowOver(pic, domain, chart, W, H); for (let i = 0; i < 60; i++) w.frame();
      for (const way of [1, -1]) for (let i = 0; i < 400 && (way > 0 ? pic.z() < 200 : pic.z() > 13); i++) {
        const n = w.fills.length; pic.camera.zoomPattern(Math.exp(0.02 * way), x, y, 0.02 * way); w.frame();
        if (pic.mode()) told.add(computeHypChildPlan(chart, { W, H, zoom: pic.disc.zoom, G: pic.disc.hypGeom() }).winMode);
        assert.ok(w.st.blendAlpha > 0.9 && !w.fills.slice(n).some((f) => f.fresh), `${sig}, ${chart}, about a place ${out} of the way out, ${way > 0 ? 'in' : 'out'} at ${pic.z().toFixed(1)} times: the window began anew`);
      }
      over += told.size - 1;
    } finally { pic.end(); }
  }
  assert.equal(over, 6, 'each of them goes over the border');
});

// A print that is stopped keeps the window it had, and one that is shut fades where it lay: both go with the picture from one camera into the next.
test('a window that is held or fades keeps its place on the surface as the zoom passes 16 times, in and out', () => {
  const [W, H] = [1200, 800];
  for (const [sig, chart, x, y] of [['3333', 'disc', 0.5, 0.5], ['3333', 'disc', 0.62, 0.4], ['*642', 'klein', 0.42, 0.56], ['3333', 'band', 0.4, 0.45], ['oo', 'disc', 0.35, 0.6]]) for (const how of ['held', 'fades']) {
    const pic = picture(sig, chart, W, H), domain = buildFluidDomain(pic.m);
    try {
      while (pic.z() < 14) pic.camera.zoomPattern(1.1, x * W, y * H, Math.log(1.1));
      const w = windowOver(pic, domain, chart, W, H); for (let i = 0; i < 60; i++) w.frame();
      const p = pic.disc.toPoint(0.45 * W, 0.55 * H).p, stood = w.at(p); pic.mark();
      for (const way of [1, -1]) for (let i = 0; i < 40 && (way > 0 ? pic.z() < 24 : pic.z() > 13); i++) {
        pic.camera.zoomPattern(Math.exp(0.02 * way), x * W, y * H, 0.02 * way);
        if (how === 'held') w.held(); else w.frame({ forceFadeOut: true, dt: 1e-4 });
        const now = w.at(pic.carried(p));
        assert.ok(Math.hypot(now[0] - stood[0], now[1] - stood[1]) < 1e-6, `${sig}, ${chart}, ${how}, at ${pic.z().toFixed(1)} times (camera ${pic.mode()}): a place that lay at ${stood} of the window lies at ${now}`);
      }
    } finally { pic.end(); }
  }
});

// The picture in which a zoom came out of that camera was drawn sharp between two that are smeared: the shutter had been told of a part of its way alone. (As the lines above, Hub #570.)
// The Jets and the Ripples hear of a hand from the page's account of the frame (camera-accumulator.js), and their shutter says from it where each place came from (fluid-shutter.js). Until Mon 28 Dec 2026 a slide beside a zoom was not in it past 16
// times, two turns of the wheel in one picture were told as one about another place, and on the band and in the half-plane the picture in which a zoom came out stood sharp among smeared ones.
test('a zoom through 16 times and back, with a slide beside it and one or two turns of the wheel to a picture: the shutter of the Jets is told where every place came from, in every chart', () => {
  const [W, H] = [1200, 800], pace = { openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60 }, places = [[0.5, 0.5], [0.12, 0.2], [0.88, 0.25], [0.2, 0.85], [0.8, 0.8]].map(([x, y]) => [x * W, y * H]);
  for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const [x, y] of [[0.5, 0.5], [0.3, 0.7]]) for (const slides of [false, true]) {
    const acc = createCameraAccumulator(), pic = picture('*642', chart, W, H, 0, acc), domain = buildFluidDomain(pic.m), { disc } = pic, straight = chart === 'band' || chart === 'uhp';
    try {
      while (pic.z() < 14.6) pic.camera.zoomPattern(1.05, x * W, y * H, Math.log(1.05));
      const shutter = createFluidShutter({ deps: { getChartKind: () => chart, getUhpAngle: () => 0, getDisc: () => disc, getMotionShutter: () => 2 }, loop: { fluidDomainKey: 'k', fluidDomain: domain }, isWaves: () => false, devLoop: { isPhone: false } });
      const M = () => picToDomMatrix(pic.m, domain).M, screen = (G, p) => projectInto(G, p, [0, 0, 0]).slice(0, 2);
      /** The next picture, as the Jets take it: what the hand has done since the last one. */
      const next = () => {
        const { H: deltaH, zoomLogDelta, zoomDx, zoomDy } = acc.frame, open = shutter.expose({ kind: 'H', M: M() }, pace, W, H, { deltaH, ...((zoomLogDelta || zoomDx || zoomDy) && { zoomLogDelta, zoomDx, zoomDy }) });
        acc.beginFrame({}); acc.beforePan({}); return open;
      };
      /** Where what stood at (a, b) a picture ago stands now, as that shutter has it. (Past 16 times and on a round chart the zoom is made first, about its place; on a straight one the slide, and then the zoom about the chart's own middle.) */
      const told = (before, G, a, b) => {
        const f = Math.exp(before.zoomLogDelta || 0), S = mul(inv(M()), before.M), slid = (u, v) => screen(G, apply(S, unproject(G, u, v).p)), about = ([u, v], [mx, my]) => [mx + f * (u - mx), my + f * (v - my)];
        if (straight && !G.deep) return about(slid(a, b), chart === 'uhp' ? [G.cx, G.y0 - G.S] : [G.cx, G.cy]);
        const [cx, cy] = G.deep ? [W / 2, H / 2] : [G.cx, G.cy]; return slid(...about([a, b], [cx - (before.zoomOffsetX || 0), cy - (before.zoomOffsetY || 0)]));
      };
      next(); next(); let most = 0; const passed = [], ways = [];
      for (let k = 0; k < 24; k++) {
        const by = k < 12 ? 0.03 : -0.03, G0 = disc.hypGeom(), were = places.map(([a, b]) => unproject(G0, a, b)?.p), mode = pic.mode(); pic.mark();
        for (const part of k % 3 ? [by] : [0.4 * by, 0.6 * by]) pic.camera.zoomPattern(Math.exp(part), x * W, y * H, part);
        if (slides) { const at = (u, v) => (disc.deep() || !straight ? disc.toPoint(u, v).z : chart === 'uhp' ? [(u - disc.hypGeom().cx) / disc.hypGeom().S, (disc.hypGeom().y0 - v) / disc.hypGeom().S] : toBand(disc.toPoint(u, v).p)); pic.camera.movePattern(at(W / 2, H / 2), at(W / 2 + 9, H / 2 - 5), true, true); }
        // (the half-plane's own zoom is a little more or less than the hand's, whose place stands as high over the rim: uhpAnchorZoom)
        const G = disc.hypGeom(), open = next(), says = `${chart}, about ${x}, ${y}, at ${pic.z().toFixed(2)} times (camera ${mode} to ${pic.mode()})${slides ? ', with a slide' : ''}${k % 3 ? '' : ', two turns of the wheel'}`;
        assert.ok(open, `${says}: drawn sharp`); assert.ok(Math.abs(open.before.zoomLogDelta - by) < (chart === 'uhp' ? 0.01 : 1e-6), `${says}: a zoom by ${by} is told as one by ${open.before.zoomLogDelta}`); ways.push(shutter.framePx());
        if (!!mode !== !!pic.mode()) passed.push(says);
        places.forEach(([a, b], i) => {
          if (!were[i]) return;
          const now = screen(G, pic.carried(were[i])), is = told(open.before, G, a, b), off = Math.hypot(now[0] - is[0], now[1] - is[1]); most = Math.max(most, off);
          assert.ok(off < 1.2, `${says}: what stood at ${a}, ${b} stands at ${now.map((v) => v.toFixed(1))}, and the shutter has it at ${is.map((v) => v.toFixed(1))}, ${off.toFixed(2)} px off`);
        });
      }
      assert.equal(passed.length, 2, `${chart}: in and out`);
    } finally { pic.end(); }
  }
});

test('past 16 times a pinch is as quick for the meter in every camera as it is in the window, and the picture ends at no circle', () => {
  const [W, H] = [1376, 894], cameras = new Set();
  for (const chart of ['disc', 'klein', 'band', 'uhp']) {
    const pic = picture('*642', chart, W, H);
    try {
      for (const z of [18.6, 57, 900]) {
        while (pic.z() < z) pic.camera.zoomPattern(1.2, W / 2 + 40, H / 2 - 30, Math.min(Math.log(1.2), Math.log(z / pic.z()) + 1e-9));
        const told = computeCameraFidelityMotion({ kind: 'H', chart, W, H, Rpx: pic.disc.Rpx(), fitW: W, zoom: 1.05 * z, prevZoom: z, deep: pic.disc.deep() }), at = `${chart} at ${z} times (camera ${pic.mode()})`;
        // (its corner goes so far, where the pinch is about the opposite one)
        assert.ok(Math.abs(told.zoomPx / (Math.log(1.05) * Math.hypot(W, H)) - 1) < 1e-6, `${at}: ${told.zoomPx.toFixed(1)} px`);
        assert.deepEqual(told.discMask, [0, 0, 0], at);
        cameras.add(pic.mode());
      }
    } finally { pic.end(); }
  }
  assert.deepEqual([...cameras].sort(), [1, 2, 3, 4]);
});

test('a pinch is as long for the meter in the last picture before the camera of the depth as in the first after it, in every chart', () => {
  // (until Sat 26 Dec 2026 it was told by the disc's rim up to there: four times as long, and a step of the light in that very picture went for the blur of a pace that fell to a quarter)
  const [W, H] = [1376, 894];
  for (const chart of ['disc', 'klein', 'band', 'uhp']) {
    const pic = picture('*642', chart, W, H);
    try {
      const told = (z) => computeCameraFidelityMotion({ kind: 'H', chart, W, H, Rpx: pic.disc.Rpx(), fitW: W, zoom: z, prevZoom: z / 1.03, deep: pic.disc.deep() }).zoomPx, to = (z) => { while (pic.z() < z) pic.camera.zoomPattern(1.03, W / 2 + 40, H / 2 - 30, Math.min(Math.log(1.03), Math.log(z / pic.z()) + 1e-9)); };
      const home = told(1); to(8); const half = told(8); to(15.9); assert.equal(pic.disc.deep() || null, null, 'not there yet'); const before = told(15.9); to(16.3); assert.ok(pic.disc.deep(), 'there');
      assert.ok(Math.abs(before / told(16.3) - 1) < 1e-6 && Math.abs(half / before - 1) < 1e-6, `${chart}: ${before.toFixed(1)} px, and then ${told(16.3).toFixed(1)}`);
      assert.ok(home < 0.5 * before, `${chart}: at home by the disc, ${home.toFixed(1)} px`);
    } finally { pic.end(); }
  }
});

// The camera goes with its pane about the middle of all of it, and the disc stands in the middle of what the panel leaves free. An iPad that was turned round at 25 times had what stood in the middle 124 px aside, a laptop's
// window that was made narrower 135 (measured on the live page as the pass's third part had gone out, Sun 27 Dec 2026, Hub #570).
test('past 16 times as below: what stands in the middle of the free part of the pane stands there when the pane has changed, and what lies round it lies as it did', () => {
  const modes = new Set(), IPAD = [[1180, 820, 862], [783, 640]], SIZES = [IPAD, [...IPAD].reverse(), [[1180, 820, 862], [553, 525]], [[1470, 840, 1110], [1470, 700, 1110]], [[1470, 840, 1110], [1470, 956, 1110]], [[1470, 840, 1110], [1470, 840]]];
  for (const chart of ['disc', 'klein']) for (const [[W0, H0, open0 = W0], [W, H, open = W]] of SIZES) for (const z of [17, 25, 60, 2000]) for (const [x, y] of [[0.5, 0.5], [0.2, 0.35]]) {
    const pic = picture('3333', chart, W0, H0, 0, quiet(), open0), says = `${chart}, ${z} times about ${x}, ${y}, ${W0} x ${H0} with ${open0} free, then ${W} x ${H} with ${open}`;
    try {
      while (pic.z() < z) pic.camera.zoomPattern(1.05, x * open0, y * H0);
      modes.add(pic.mode()); const by = pic.disc.RpxBase(), places = [[0, 0], [70, -40], [-55, 90]].map(([a, b]) => [a, b, pic.disc.toPoint(open0 / 2 + a, H0 / 2 + b).p]), stood = pic.disc.deep(), stands = (f, w, h, what) => places.forEach(([a, b, p]) => {
        const at = pic.disc.toScreen(pic.carried(p)), off = Math.hypot(at[0] - w / 2 - f * a, at[1] - h / 2 - f * b); assert.ok(off < 0.15, `${says}: ${what}, what stood at ${a}, ${b} from the middle is ${off.toFixed(2)} px beside its place`);
      });
      pic.mark(); pic.resize(W, H, open); const f = pic.disc.RpxBase() / by;
      stands(f, open, H, 'then'); assert.equal(pic.disc.deep().mid, pic.disc.freeMid(), says); assert.equal(pic.disc.deep().logZ, stood.logZ, `${says}: it is as near`);
      const still = pic.view.moves; pic.camera.standInPane(); assert.equal(pic.view.moves, still, `${says}: and nothing is left to do`);
      pic.resize(W0, H0, open0); stands(1, open0, H0, 'and back');
    } finally { pic.end(); }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3], 'all of the two charts\' cameras');
});

// Below 16 times, and by the strip's edge, the picture of the band turns with its strip as the pane does. Far inside it stood as it was and the strip turned under it: it made its quarter turn in one step on the way out.
// (Found as the last of the pass was read, Sat 26 Dec 2026, Hub #570)
test('a pane that turns takes the picture of the band with it at every depth: nothing leaps on the way out, and there the pattern lies along its strip', () => {
  const depths = new Set();
  for (const [[W0, H0], [W, H]] of [[[421, 421], [443, 771]], [[443, 771], [421, 421]], [[1376, 894], [894, 1376]], [[894, 1376], [1376, 894]]]) for (const z of [22, 60, 400]) {
    const pic = picture('22222', 'band', W0, H0), ways = [], carry = () => { const S = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => pic.carried(e)); ways.push((p) => [0, 1, 2].map((i) => S[0][i] * p[0] + S[1][i] * p[1] + S[2][i] * p[2])); pic.mark(); }; pic.mark();
    try {
      for (let i = 0; i < 400 && pic.z() < z; i++) pic.camera.zoomPattern(1.05, 0.4 * W0, 0.55 * H0);
      depths.add(pic.mode()); const at = `${z} times in ${W0} x ${H0} (camera ${pic.mode()}), then ${W} x ${H}`;
      pic.resize(W, H); carry();
      let worst = 0;
      for (let i = 0; i < 400 && pic.z() > 1.0001; i++) {
        const was = pic.z(), q = pic.disc.toPoint(0.3 * W, 0.35 * H).p; pic.camera.zoomPattern(Math.max(1 / was, 1 / 1.05), W / 2, H / 2);
        const f = pic.z() / was, s = pic.disc.toScreen(pic.carried(q)); if (pic.mode()) worst = Math.max(worst, Math.hypot(s[0] - W * (0.5 - 0.2 * f), s[1] - H * (0.5 - 0.15 * f))); carry();
      }
      const line = ways.reduce((n, by) => by(n), [0, 1, 0]);   // (the strip's own line, by its unit normal)
      assert.ok(worst < 0.5, `${at}: a place goes ${worst.toFixed(1)} px beside its way on the way out`);
      assert.ok(Math.abs(line[0]) < 0.01, `${at}: the line lies ${((Math.atan2(line[0], line[1]) * 180) / Math.PI).toFixed(1)} degrees round`);
    } finally { pic.end(); }
  }
  assert.deepEqual([...depths].sort(), [2, 4]);
});

test('a link that is made after the pane has changed is told by the pane as it is: in every chart the camera has the radius of that, by which a link reads its lengths', () => {
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const z of [17, 22, 300]) for (const [W, H, open = W] of [[683, 894], [1376, 640], [412, 860], [1100, 894, 700]]) {
    const pic = picture('3333', chart, 1376, 894), says = `${chart}, ${z} times, then ${W} x ${H}, ${open} free`;
    try {
      while (pic.z() < z) pic.camera.zoomPattern(1.05, 600, 400);
      const by = pic.disc.RpxBase(), p = pic.disc.toPoint(688 + 80, 447 - 50).p; pic.mark(); pic.resize(W, H, open); const f = pic.disc.RpxBase() / by, s = pic.disc.toScreen(pic.carried(p));
      assert.ok(Math.abs(pic.disc.deep().unitPx / pic.disc.RpxBase() - 1) < 1e-9, `${says}: told by ${pic.disc.deep().unitPx} px, and it is ${pic.disc.RpxBase()}`);
      // (and what lies round the middle lies there as it did, by so much larger or smaller. The strip's turns with it: the test above)
      if (chart !== 'band' && open === W) assert.ok(Math.hypot(s[0] - W / 2 - 80 * f, s[1] - H / 2 + 50 * f) < 0.05, `${says}: a place stands ${Math.hypot(s[0] - W / 2 - 80 * f, s[1] - H / 2 + 50 * f).toFixed(2)} px beside its own`);
    } finally { pic.end(); }
  }
});

test('that a view is one from past 16 times goes from its camera to the meter of every print: none has a rim that brightens there', () => {
  const pic = picture('*642', 'disc', 1200, 800), page = { view: { m: pic.m }, print: { kind: 'scrolls' } }, told = [];
  try {
    const travel = createFrameTravel({ page, meter: { fidelity: {} }, tell: {}, activeChart: () => 'disc', isRosette: () => false, getSkipLog: () => null });
    const canvas = { width: 1200, height: 800, parentElement: { querySelector: () => ({ width: 1200, height: 800 }) } }, asked = { recordAnomaly() {}, noteTransition() {}, ppt: () => 1, drsScale: () => 1, pops: () => 0, grade: () => 'sharp', sampleCanvasPixels: (b, w, h, o) => told.push(o) };
    const quality = createPatternQuality({ page, c2El: canvas, meter: { fidelity: asked, maybeScheduleNonFluidProbe: (o) => told.push(o) }, tell: { metrics() {} }, getDisc: () => pic.disc, getFstate: () => ({}), getLodGov: () => ({}), getLastFrameBlurred: () => false, getSkipLog: () => null, noteResChanged() {}, isClocksBallActive: () => false, activeRenderPath: () => 'chain-gl', isPageHiddenNow: () => false });
    let frames = 0;
    const waves = createWavesProbe({ page, tell: {}, c2El: canvas, isShown2: () => true, isPageHiddenNow: () => false, getSkipLog: () => null, meter: { inTurn: () => (then) => then(), fidelity: asked, shrink() {}, lookSoon() {}, createRuns: () => ({ due: () => true, picture: 1, last: true }), looker: { lookAt: (el, own, take) => { take(new Uint8Array(4096)); return true; } } } });
    const looks = () => {
      const f = { t: 1000, m: pic.m, disc: pic.disc, fstate: { didMove: true }, box: { width: 1200, height: 800 }, camMotion: null, shown2Now: true, stepPx: 20, sampled: { drsScale: 1, transitionKind: '' }, playCtrl: { getPlay: () => null }, fluid: { getOwnGL: () => ({ canvas: { className: 'waves-gl', width: 1200, height: 800 }, stats: () => ({ frames: ++frames }) }) } };
      told.length = 0; travel.readChart(f); quality.look(f); waves.look(f);
      return told.map((o) => {
        // figures on a black ground, and more of them at the sides from the twentieth picture on
        let now = 1000; const meter = createFidelityTracker({ nowFn: () => now }), far = (x, y) => Math.hypot(x - 15.5, y - 15.5);
        for (let i = 0; i < 40; i++, now += 1000 / 60) { const b = new Uint8Array(4096); for (let k = 0; k < 1024; k++) { const [x, y] = [k % 32, k >> 5], on = y <= 20 && ((x + y) % 6 < 2 || (i > 20 && far(x, y) > 11.5)); b.set(on ? [150, 110, 60, 255] : [0, 0, 0, 255], 4 * k); } meter.sampleCanvasPixels(b, 32, 32, { ...o, source: 'scrolls', renderPath: 'chain-gl', discMask: null, t: now, picture: i + 1 }); }
        now += 1000; return [o.isDeep, meter.get().events.some((e) => e.channel === 'rim-intensity-pop')];
      });
    };
    assert.deepEqual(looks(), [[false, true], [false, true]], 'at home');
    while (pic.z() < 40) pic.camera.zoomPattern(1.2, 640, 370, Math.log(1.2));
    assert.deepEqual(looks(), [[true, false], [true, false]], 'past 16 times');
  } finally { pic.end(); }
});

const FRAME = 1000 / 60, playedOn = (play, frames) => { for (let i = 0; i < frames; i++) play.stepPlay(0, FRAME); };

// Up to Sun 27 Dec 2026 the camera's own frame stood a pane's radius over the rim, and from 16 times to some 50 that is as much as four units below the picture. Play took its line there, and the picture went by at 15 to 60 px a frame where
// it goes at two below 16 times. (Found as the pane's change was mended, Hub #570)
test('Play takes the middle of the picture as far in a frame past 16 times as before it, in every chart', () => {
  const [W, H] = [1180, 820], modes = new Set();
  for (const [sig, ...charts] of [['2223', 'disc', 'klein', 'band', 'uhp'], ['*642', 'disc'], ['oo', 'disc'], ['22222', 'klein', 'band'], ['23∞', 'disc']]) for (const chart of charts) for (const about of [[W / 2, H / 2], [0.7 * W, 0.3 * H]]) for (const z of [12, 17, 25, 40, 90]) {
    const pic = picture(sig, chart, W, H), middle = about[0] === W / 2;
    try {
      zoomedTo(pic, z, about); const play = pic.playOn(); play.goOn(true); playedOn(play, 60); modes.add(pic.mode());
      const p = pic.disc.toPoint(W / 2, H / 2).p; pic.mark(); playedOn(play, 1); const [x, y] = pic.disc.toScreen(pic.carried(p)), way = Math.hypot(x - W / 2, y - H / 2) / ((PLAY.PX_PER_SEC * FRAME) / 1000);
      // (beside the chart's own middle a line may pass it, and Klein's disc has another scale each way)
      assert.ok(middle ? Math.abs(way - 1) < 0.05 : way > 0.45 && way < 2.1, `${sig}, ${chart}, ${z} times about ${about} (camera ${pic.mode()}): the picture goes ${way.toFixed(2)} times as far as it is to go`);
    } finally { pic.end(); }
  }
  assert.deepEqual([...modes].sort(), [0, 1, 2, 3, 4]);
});

// (And with its line that far below the picture no lap of it ended where it set out once the pane had changed: the frame went round the rim to another side of it)
test('a pane that changes, or a zoom, while Play goes past 16 times: Play stays on its line, and at the end of each lap the picture stands as it stood', () => {
  const CHANGES = { 'the pane turned': (pic) => pic.resize(783, 640), 'the pane narrower': (pic) => pic.resize(700, 820), 'the panel gone': (pic) => pic.resize(1180, 820), 'zoomed on by half': (pic) => zoomedTo(pic, 1.5 * pic.z(), []) };
  /** Where the points of the surface stand on the screen that are the nearest to its middle. */
  const pointsOf = (pic, w, h) => { const { cones, corners } = scene(pic.m, dist(pic.disc.toPoint(w / 2, h / 2).p, ORIGIN) + 3); return [...cones, ...corners].filter((c) => !c.ideal).map((c) => pic.disc.toScreen(c.p)).map(([x, y]) => [x, y, Math.hypot(x - w / 2, y - h / 2)]).sort((a, b) => a[2] - b[2]); };
  let laps = 0;
  for (const [sig, chart, z] of [['3333', 'disc', 25], ['oo', 'disc', 25], ['2223', 'disc', 30], ['234567', 'disc', 40], ['22*3', 'disc', 40], ['22222', 'klein', 25], ['2223', 'klein', 40], ['3333', 'band', 25], ['3333', 'disc', 100]]) for (const [change, makeIt] of Object.entries(CHANGES)) {
    const pic = picture(sig, chart, 1180, 820, 0, quiet(), 862), at = `${sig}, ${chart}, ${z} times, ${change}`;
    try {
      zoomedTo(pic, z, [431, 410]); const play = pic.playOn(); play.goOn(true); const { len } = play.getPlay(); assert.ok(len > 0, `${at}: a closed line`);
      const n = Math.ceil(len / 0.08); play.goOn(false); play.goOn(true, Infinity, (1000 * len) / (n * FRAME)); playedOn(play, Math.floor(0.6 * n)); const q = play.getPlay();
      makeIt(pic); playedOn(play, n); const { width, height } = pic.disc.rect(), was = pointsOf(pic, width, height); assert.equal(q.laps, 1, `${at}: a lap has ended, and ${q.lap?.miss} were missed`);
      for (const lap of [2, 3]) {
        playedOn(play, n); assert.ok(q.laps === lap && q.lap.miss === 0 && play.getPlay() === q, `${at}: lap ${lap}, and ${q.lap?.miss} were missed`); laps++;
        const now = pointsOf(pic, width, height); for (const [x, y, r] of was.slice(0, 4)) { const off = Math.min(...now.map(([u, v]) => Math.hypot(u - x, v - y))); assert.ok(off < 0.1 + 1e-4 * r, `${at}: after lap ${lap} a point ${r.toFixed(0)} px from the middle stands ${off.toFixed(1)} px beside its place`); }
      }
    } finally { pic.end(); }
  }
  assert.equal(laps, 72);
});

test('the camera\'s own frame stands where the picture has its middle, wherever the rim is a pane\'s radius away or more, and as high as that by the rim; and a zoom about it leaves the view as it is', () => {
  const [W, H] = [1180, 820], mid = [W / 2, H / 2], modes = new Set(); let near = 0;
  for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const about of [mid, [0.7 * W, 0.3 * H], [0.42 * W, H - 8], [W / 2 + 0.985 * 385 * 0.8, H / 2 + 0.985 * 385 * 0.6]]) {
    const pic = picture('3333', chart, W, H);
    try {
      for (const z of [16.5, 25, 45, 90]) {
        zoomedTo(pic, z, about); const d = pic.disc.deep(), unit = pic.disc.RpxBase(), p = pic.disc.toPoint(...mid)?.p, at = `${chart}, ${z} times about ${about} (camera ${d.mode}), the rim ${(d.h0Px / unit).toFixed(1)} radii away`; modes.add(d.mode);
        assert.ok(Math.abs(d.unitPx / unit - 1) < 1e-9, at);
        if (d.h0Px < unit) { near++; assert.ok(d.mode === 2 || d.vRefPx === d.unitPx, `${at}: it stands ${(d.vRefPx / unit).toFixed(2)} radii over the rim`); continue; }
        assert.ok(dist(p, ORIGIN) < 1e-6, `${at}: it stands ${dist(p, ORIGIN).toFixed(3)} units from the picture's middle`);
        // (and it tells how many px the plane's unit has there: Play goes by that)
        if (chart !== 'klein') { const s = pic.disc.toScreen([Math.sinh(1e-4), 0, Math.cosh(1e-4)]); assert.ok(Math.abs(Math.hypot(s[0] - mid[0], s[1] - mid[1]) / (1e-4 * d.scalePx) - 1) < 1e-3, `${at}: ${d.scalePx} px to the unit, and it is ${Math.hypot(s[0] - mid[0], s[1] - mid[1]) / 1e-4}`); }
        const { view } = pic.m.st, was = view.slice(); pic.mark(); pic.camera.zoomPattern(1.02, NaN, NaN, Math.log(1.02));
        if (pic.mode() === d.mode) [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((e, i) => pic.carried(e).forEach((v, j) => assert.ok(Math.abs(v - (i === j ? 1 : 0)) < 1e-5, `${at}: the view goes by ${v} as it is zoomed about the middle (${was})`)));
      }
    } finally { pic.end(); }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]); assert.ok(near > 1, `${near} by the rim`);
});

// (With no pointer the zoom was about the middle of all of the pane: under Play, or by the zoom's own slider, what stood in the middle of the free part went 78 px aside from 25 to 37 times. Found with the pane's change, Sun 27 Dec 2026, Hub #570)
test('past 16 times a zoom with no pointer is about the middle of what the panel leaves free, and a link\'s camera is of the first pane that it is drawn in', () => {
  for (const chart of ['disc', 'klein']) for (const [z, to] of [[20, 30], [25, 18], [60, 90], [600, 900]]) {
    const pic = picture('3333', chart, 1180, 820, 0, quiet(), 862), mid = [431, 410], at = `${chart}, ${z} times and then ${to}`;
    try {
      zoomedTo(pic, z, [300, 350]); const p = pic.disc.toPoint(...mid).p; pic.mark(); zoomedTo(pic, to, []); const [x, y] = pic.disc.toScreen(pic.carried(p));
      assert.ok(Math.hypot(x - mid[0], y - mid[1]) < 0.05, `${at}: what stood there stands ${(x - mid[0]).toFixed(1)}, ${(y - mid[1]).toFixed(1)} px beside it`);
      // (a link from before Sun 27 Dec 2026 says nothing of the panel: page-load.js, openDeep)
      const { mid: was, ...told } = pic.disc.deep(); pic.disc.setDeep(told); const q = pic.disc.toPoint(...mid).p; pic.mark(); pic.camera.standInPane();
      assert.ok(pic.disc.deep().mid === was && pic.view.moves > 0 && pic.carried(q) === q, `${at}: nothing moves as the page has its first picture`);
      const by = pic.disc.RpxBase(); pic.resize(1180, 640, 700); const [u, v] = pic.disc.toScreen(pic.carried(q)); assert.ok(Math.hypot(u - 350, v - 320) < 0.4, `${at}: and then it goes with its pane (${by} to ${pic.disc.RpxBase()}): ${u}, ${v}`);
    } finally { pic.end(); }
  }
});

/** Which way Play takes the middle of the picture on the screen, in degrees, and how far in a frame, in parts of its pace. */
const goesNow = (pic, play, W, H) => { const p = pic.disc.toPoint(W / 2, H / 2).p; pic.mark(); playedOn(play, 1); const [x, y] = pic.disc.toScreen(pic.carried(p)); return { deg: (Math.atan2(H / 2 - y, x - W / 2) * 180) / Math.PI, way: Math.hypot(x - W / 2, y - H / 2) / ((PLAY.PX_PER_SEC * FRAME) / 1000) }; };
const degApart = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

// (In the half-plane Play's line was left where it had been in the frame before: as the zoom passed 16 it turned aside on a surface that opens turned, by 40 degrees on 222∞, and no lap closed after it on any. Found by a reader, Sun 27 Dec 2026)
test('Play goes on as it went while a zoom takes the picture through 16 times, in and out, in every chart: the same way over the screen, as fast, and its laps close', () => {
  const [W, H] = [1180, 820]; let laps = 0, leads = 0;
  for (const [sig, chart] of [['3333', 'disc'], ['2223', 'disc'], ['22222', 'klein'], ['3333', 'band'], ['3333', 'uhp'], ['oo', 'uhp'], ['222∞', 'uhp'], ['∞∞∞∞', 'uhp']]) for (const [from, to] of [[14, 20], [20, 14]]) {
    const pic = picture(sig, chart, W, H, chart === 'uhp' ? defaultUhpAngle(makeModel(sig)) : 0), at = `${sig}, ${chart}, ${from} to ${to} times`;
    try {
      zoomedTo(pic, from, [W / 2, H / 2]); const play = pic.playOn(); play.goOn(true); playedOn(play, 200); const { len } = play.getPlay(), was = goesNow(pic, play, W, H); zoomedTo(pic, to, []); const now = goesNow(pic, play, W, H);
      assert.ok(degApart(was.deg, now.deg) < 1 && Math.abs(now.way - 1) < 0.1 && Math.abs(was.way - 1) < 0.1, `${at}: it went at ${was.deg.toFixed(0)} degrees and goes at ${now.deg.toFixed(0)}, ${was.way.toFixed(2)} and ${now.way.toFixed(2)} times its pace`);
      zoomedTo(pic, from, []); if (!(play.getPlay().len > 0)) continue;
      const n = Math.ceil(len / 0.08); play.goOn(false); play.goOn(true, Infinity, (1000 * len) / (n * FRAME)); playedOn(play, Math.floor(0.6 * n) + 60); const before = play.getPlay().laps; zoomedTo(pic, to, []); playedOn(play, 3 * n);
      const q = play.getPlay(); assert.ok(q.laps === before + 3 && q.lap.miss === 0, `${at}: ${q.laps - before} laps in three lengths, and ${q.lap?.miss} missed`); laps++;
    } finally { pic.end(); }
  }
  assert.ok(laps >= 12, `${laps} with a line that closes`);
  // (and while it is still on its way to such a line, in the half-plane: play-lead.js)
  for (const [sig, x] of [['3333', 0.7], ['2223', 0.6], ['222∞', 0.55], ['oo', 0.7]]) for (const [from, to] of [[14.5, 17], [17, 14.5]]) {
    const pic = picture(sig, 'uhp', W, H, defaultUhpAngle(makeModel(sig))), at = `${sig}, ${from} to ${to} times, while Play comes upright`;
    try {
      zoomedTo(pic, from, [x * W, 0.4 * H]); const play = pic.playOn(); play.goOn(true); playedOn(play, 25); const led = !!play.getPlay().lead; zoomedTo(pic, to, []); playedOn(play, 260); if (!led) continue;
      leads++; const { deg, way } = goesNow(pic, play, W, H), q = play.getPlay(); assert.ok(!q.lead && degApart(deg, 90) < 1 && Math.abs(way - 1) < 0.1, `${at}: it goes at ${deg.toFixed(0)} degrees, ${way.toFixed(2)} times its pace`);
      const n = Math.ceil(q.len / 0.08), was = q.laps; q.customV = true; q.v = (1000 * q.len) / (n * FRAME); playedOn(play, 2 * n); assert.ok(q.laps === was + 2 && q.lap.miss === 0, `${at}: ${q.laps - was} laps in two lengths`);
    } finally { pic.end(); }
  }
  assert.ok(leads > 2, `${leads} on the way to a line`);
});

// (By the rim the camera's frame is upright on that and may stand turned on the screen by any angle. Play took a way of the screen for one of the frame: with the rim at the right a swipe to the right sent it down, and so did the dial's)
test('past 16 times Play goes the way that the path or a swipe says, as the screen has it, wherever the rim is', () => {
  const [W, H] = [1180, 820], turned = new Set();
  for (const about of [[W / 2, H / 2], [0.8 * W, 0.4 * H], [0.3 * W, 0.2 * H], [0.45 * W, 0.9 * H]]) for (const z of [12, 17, 40, 90]) for (const dir of [0, 90, 215]) {
    const pic = picture('3333', 'disc', W, H), at = `the disc, ${z} times about ${about}`;
    try {
      zoomedTo(pic, z, about); const play = pic.playOn(); turned.add(Math.round(deepTurn(pic.disc.deep()) * 10)); play.setPath({ rate: 1, dir }, true); play.goOn(true); playedOn(play, 60); const { deg } = goesNow(pic, play, W, H);
      // (below 16 times the line goes by the disc's own middle, and the place in the window is beside it. A closed line that lies nearly that way is taken for it)
      if (z > 16 || about[0] === W / 2) { assert.ok(degApart(deg, dir) < 12, `${at}: the path says ${dir} degrees, and it goes at ${deg.toFixed(0)}`); assert.ok(degApart(play.activeDir(), dir) < 12, `${at}: and the dial's hand stands at ${play.activeDir()}`); }
      if (z < 16) continue;
      play.setPath({ rate: 1, dir: null }, true); playedOn(play, 5); play.handOnPlay();
      const way = (dir * Math.PI) / 180; Object.assign(pic.disc, { swipeInfo: () => ({ seq: 7, steering: true, dir: [Math.cos(way), Math.sin(way)], kind: 'trackpad' }), hasHand: () => true, moving: () => true }); playedOn(play, 40);
      Object.assign(pic.disc, { hasHand: () => false, moving: () => false }); playedOn(play, 60); const { deg: after } = goesNow(pic, play, W, H);
      assert.ok(degApart(after, dir) < 25, `${at}: a swipe goes at ${dir} degrees, and Play after it at ${after.toFixed(0)}`);
    } finally { pic.end(); }
  }
  assert.ok(turned.size >= 4, `the frame stood turned in ${turned.size} ways`);
});

// (At 60 times the picture leapt by 130 px a frame to the nearest closed line, and at 400 by 900: that is told in the plane's units. Found by a reader, Sun 27 Dec 2026)
test('in the half-plane past 16 times Play sets out as calmly as at 10, however far off the nearest closed line is', () => {
  const [W, H] = [1180, 820];
  for (const sig of ['3333', '2223', '222∞']) for (const z of [10, 17, 30, 60, 400]) {
    const pic = picture(sig, 'uhp', W, H, defaultUhpAngle(makeModel(sig)));
    try {
      zoomedTo(pic, z, [W / 2, H / 2]); const play = pic.playOn(); play.goOn(true); let most = 0;
      for (let i = 0; i < 120; i++) most = Math.max(most, goesNow(pic, play, W, H).way);
      const { deg, way } = goesNow(pic, play, W, H), px = (most * PLAY.PX_PER_SEC * FRAME) / 1000;
      assert.ok(px < 60, `${sig}, ${z} times: ${px.toFixed(0)} px in a frame`); assert.ok(z < 60 || (degApart(deg, 90) < 1 && Math.abs(way - 1) < 0.05), `${sig}, ${z} times: at ${deg.toFixed(0)} degrees, ${way.toFixed(2)} times its pace`);
    } finally { pic.end(); }
  }
});

// (The page that a link opened knew no middle but that of its first pane. A page that was loaded again with the Surface in front, and then had its pane turned or the scissors pressed, had the Pattern 124 to 160 px beside where it stands without
// the reload. Found by a reader of the links, Sun 27 Dec 2026, Hub #570)
test('a link says where the picture\'s own middle stands in its pane: read there nothing moves, and in a pane of another shape what stood in that middle stands in the middle, as without the link', () => {
  for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const [z, size, next] of [[20, [1180, 820, 862], [783, 640]], [60, [783, 640], [1180, 820, 862]], [900, [1180, 820, 862], [1180, 820]]]) for (const front of [true, false]) {
    const [W0, H0, open0 = W0] = size, [W, H, open = W] = next, free = chart === 'disc' || chart === 'klein', pic = picture('3333', chart, W0, H0, 0, quiet(), open0), at = `${chart}, ${z} times in ${size}, then ${next}${front ? '' : ', with the Surface in front'}`;
    try {
      zoomedTo(pic, z, [300, 350]); const d = pic.disc.deep(), words = encodeDeepUrlParams(d, pic.m.st.view, null, d.unitPx); assert.ok(words.includes(`dx=${Math.round((1e6 * (free ? (open0 - W0) / 2 : 0)) / d.unitPx) / 1e6}`), `${at}: ${words}`);
      const read = parseDeepUrlParams(new URLSearchParams(words.join('&'))), unit = chart === 'band' ? pic.disc.SBase() : pic.disc.RpxBase();
      pic.disc.setDeep(deepStood(deepOfLink(read, d.chartId, pic.disc.RpxBase(), unit))); const { moves } = pic.view; pic.camera.standInPane(); assert.equal(pic.view.moves, moves, `${at}: nothing moves in the pane that it was told in`);
      if (!free) continue;
      const p = pic.disc.toPoint(open0 / 2, H0 / 2).p; pic.mark(); pic.inFront(front); pic.resize(W, H, open); pic.inFront(true); pic.camera.standInPane();
      const [x, y] = pic.disc.toScreen(pic.carried(p)); assert.ok(Math.hypot(x - open / 2, y - H / 2) < 0.15, `${at}: what stood in the middle stands ${(x - open / 2).toFixed(1)}, ${(y - H / 2).toFixed(1)} px beside it`);
    } finally { pic.end(); }
  }
  for (const no of ['', '&dx=', '&dx=x', '&dx=-1e9']) assert.equal(deepOfLink(parseDeepUrlParams(new URLSearchParams(`lz=3&dr=2&da=0${no}`)), 0, 400, 400).mid ?? null, no === '&dx=' ? 0 : null, `${no}: no such place`);
});

// (Deep in a cusp the tile that the view is told by may lie three units and more from the picture. The page makes a true motion of what it reads, and that turns the picture about the tile by what the digits leave out: 3 to 12 px at a reload, while
// the digits were counted by the tile's distance and not by its square. Found by a reader of the links, Sun 27 Dec 2026, Hub #570)
test('a page that is loaded again and again from its own address stands still, deep in a cusp too', () => {
  const [W, H] = [1180, 820]; let far = 0, seen = 0, seed = 5; const lot = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (const sig of ['iii', 'iif', '23i', '3333']) for (const chart of ['disc', 'klein', 'band', 'uhp']) for (let i = 0; i < 12; i++) {
    const pic = picture(sig, chart, W, H), z = 17 + 30 * lot();
    try {
      shift(pic.m, mul(mul(rot(6.28 * lot()), tx(4 * lot())), rot(6.28 * lot()))); settle(pic.m); zoomedTo(pic, z, [W * lot(), H * lot()]);
      const d = pic.disc.deep(), V = pic.m.st.view, told = { ...d, vRefPx: d.unitPx }; if (d.mode === 2) continue; seen++; far += Math.max(...V.map(Math.abs)) > 8;
      let now = V; for (let k = 0; k < 6; k++) now = tidyHigh(mul(deepRise(d, told), parseDeepUrlParams(new URLSearchParams(encodeDeepUrlParams(d, now, null, d.unitPx).join('&'))).dm));
      const gone = mul(now, inv(V)); for (const [x, y] of [[0.5, 0.5], [0.15, 0.2], [0.85, 0.8]]) {
        const q = deepUnproject(d, W, H, x * W, y * H); if (!q) continue; const s = [0, 0, 0]; deepProjectInto(d, W, H, apply(gone, q.p), s);
        assert.ok(Math.hypot(s[0] - x * W, s[1] - y * H) < 1, `${sig}, ${chart}, ${z.toFixed(0)} times (camera ${d.mode}): six times loaded again it stands ${Math.hypot(s[0] - x * W, s[1] - y * H).toFixed(1)} px beside itself`);
      }
    } finally { pic.end(); }
  }
  assert.ok(seen > 100 && far > 8, `${seen} pictures by the rim, ${far} of them far from their tile`);
});

test('past 16 times a pane that has changed is taken up as the Pattern comes to the front, and by a zoom that comes before the next picture; and Klein\'s disc keeps its middle where the rim is eight to sixteen windows off', () => {
  const at = (pic, p, x, y) => { const [u, v] = pic.disc.toScreen(pic.carried(p)); return Math.hypot(u - x, v - y); };
  for (const chart of ['disc', 'klein']) {
    const pic = picture('3333', chart, 1180, 820, 0, quiet(), 862);
    try {
      zoomedTo(pic, 25, [300, 350]); const p = pic.disc.toPoint(431, 410).p; pic.mark(); pic.inFront(false); pic.resize(783, 640); const { moves } = pic.view;
      assert.ok(at(pic, p, 391.5, 320) > 40, `${chart}: with the Surface in front the picture waits`); pic.inFront(true); pic.camera.standInPane();
      assert.ok(at(pic, p, 391.5, 320) < 0.1 && pic.view.moves > moves, `${chart}: and stands in its pane as it comes`);
      pic.resize(1180, 820, 862, true); zoomedTo(pic, 27, []); assert.ok(at(pic, p, 431, 410) < 0.3, `${chart}: zoomed before the next picture, it stands ${at(pic, p, 431, 410).toFixed(1)} px aside`);
    } finally { pic.end(); }
  }
  for (const [z, x, y] of [[213, 0.705, 0.771], [298, 0.295, 0.771], [2920, 0.158, 0.59]]) {
    const pic = picture('3333', 'klein', 1470, 840, 0, quiet(), 1110);
    try {
      zoomedTo(pic, z, [x * 1110, y * 840]); assert.equal(pic.mode(), 3, `${z} times`); const p = pic.disc.toPoint(555, 420).p, q = pic.disc.toPoint(755, 520).p; pic.mark(); const by = pic.disc.RpxBase(); pic.resize(1470, 956, 1110); const f = pic.disc.RpxBase() / by;
      assert.ok(at(pic, p, 555, 478) < 0.1 && at(pic, q, 555 + 200 * f, 478 + 100 * f) < 0.3, `Klein's disc at ${z} times: ${at(pic, p, 555, 478).toFixed(1)} and ${at(pic, q, 555 + 200 * f, 478 + 100 * f).toFixed(1)} px beside their places`);
    } finally { pic.end(); }
  }
});

test('what Play goes round, a horocycle or a point, and the bend from one line into another go on as they were while a zoom takes the picture through 16 times', () => {
  const [W, H] = [1180, 820];
  for (const [sig, dir] of [['23∞', 'horo'], ['3333', 'orbit'], ['3333', 'bend']]) for (const chart of ['disc', 'klein']) {
    const way = (change) => {
      const pic = picture(sig, chart, W, H, 0, quiet(), 862), places = [];
      try {
        zoomedTo(pic, 14.5, [600, 300]); const play = pic.playOn(); if (dir !== 'bend') play.setPath({ rate: 1, dir }, true); play.goOn(true); playedOn(play, 60); const q = play.getPlay();
        if (dir === 'horo') assert.ok(q.horo && q.X, `${sig}: a horocycle`); else if (dir === 'orbit') assert.ok(q.orbit && q.p, `${sig}: a point`);
        else { const F = mul(mul(q.F, rot(0.5)), tx(0.05)); createPlayBlend({ deps: { page: { view: pic.view } }, ownStep: noop, lapFrom: noop }).startBlend(q, { F, Fi: inv(F), len: 0 }, -Infinity, 900); assert.ok(q.blend, 'a bend'); }
        if (change) zoomedTo(pic, 17, []);
        for (let i = 0; i < 12; i++) { places.push(goesNow(pic, play, 862, H)); playedOn(play, 1); }
      } finally { pic.end(); }
      return places;
    };
    const plain = way(false), told = way(true); plain.forEach((p, i) => assert.ok(degApart(p.deg, told[i].deg) < 3 && Math.abs(p.way / told[i].way - 1) < (dir === 'bend' ? 0.6 : 0.25), `${sig}, ${chart}, ${dir}, frame ${i}: ${p.deg.toFixed(1)} degrees and ${told[i].deg.toFixed(1)}, ${p.way.toFixed(2)} and ${told[i].way.toFixed(2)}`));
  }
});

// (Carried out of the camera with the picture, Play's line lay by the window, and its pace was told by the disc's own middle, far outside: it went by 0.02 to 0.39 px a frame, and stood still for the eye. Found by a reader, Sun 27 Dec 2026)
test('Play that has set out past 16 times beside the disc\'s middle keeps its pace as the zoom comes out, and one that is begun beside it below 16 has it too', () => {
  const [W, H] = [1000, 720], R = 0.47 * H;
  for (const [sig, chart] of [['3333', 'disc'], ['3333', 'klein'], ['23∞', 'disc'], ['*642', 'disc']]) for (const r of [0, 0.2, 0.6, 0.8, 0.9]) {
    const pic = picture(sig, chart, W, H), at = `${sig}, ${chart}, ${r} of the way out`;
    try {
      const about = [W / 2 + r * R * Math.cos(0.7), H / 2 - r * R * Math.sin(0.7)]; zoomedTo(pic, 25, about); const play = pic.playOn(); play.goOn(true); playedOn(play, 60); let was = 1;
      for (let z = 25; z > 7; z /= 1.04) {
        zoomedTo(pic, z, []); playedOn(play, 1); const { way } = goesNow(pic, play, W, H);
        assert.ok(way > (z > 12 ? 0.7 : 0.45) && way < 1.4 && way / was > 0.7, `${at}, out to ${z.toFixed(1)} times: ${way.toFixed(2)} times its pace, and ${was.toFixed(2)} before`); was = way;
      }
    } finally { pic.end(); }
    const pic2 = picture(sig, chart, W, H);
    try {
      zoomedTo(pic2, 6, [W / 2 + r * R * Math.cos(0.7), H / 2 - r * R * Math.sin(0.7)]); const play = pic2.playOn(); play.goOn(true); playedOn(play, 60);
      for (const z of [6, 9, 15, 16.4, 30, 14, 6]) { zoomedTo(pic2, z, []); playedOn(play, 1); const { way } = goesNow(pic2, play, W, H); assert.ok(Math.abs(way - 1) < 0.12, `${at}, begun at 6 times, at ${z}: ${way.toFixed(2)} times its pace`); }
    } finally { pic2.end(); }
  }
  // (and by the rim of Klein's disc, whose scale along the rim and across it part as the root of the zoom)
  for (const z of [30, 1e3, 1e5]) { const pic = picture('3333', 'klein', W, H); try { zoomedTo(pic, z, [W / 2 + 0.999 * R * Math.cos(0.7), H / 2 - 0.999 * R * Math.sin(0.7)]); const play = pic.playOn(); play.goOn(true); playedOn(play, 60); if (pic.mode() !== 3) continue; const { way } = goesNow(pic, play, W, H); assert.ok(way > 0.3 && way < 1.1, `Klein's disc by its rim, ${z} times: ${way.toFixed(2)} times its pace`); } finally { pic.end(); } }
});
