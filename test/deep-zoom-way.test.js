// Past 16 times a hyperbolic picture has a camera of its own (src/hyp-deep-zoom.js), one by the rim and another far inside. Here the
// page's own camera (src/page-camera.js) and hand (src/hand-chart.js) go through it with a surface and a disc: what stands under the
// pointer stays under it, whatever was done before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { createHandChart } from '../src/hand-chart.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPanDrift } from '../src/pan-drift.js';
import { featuresOf, makeModel, settle } from '../src/model.js';
import { protoStats, scene } from '../src/pattern.js';
import { cornerRadius, unproject, viewRadius } from '../src/chart.js';
import { ORIGIN, apply, dist, inv, mcross, mdot, mul } from '../src/hyp.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { createPageWeave } from '../src/page-weave.js';
import { computeCameraFidelityMotion } from '../src/fidelity-math.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { createFluidShutter } from '../src/fluid-shutter.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { subtilingOf } from '../src/subtiling.js';
import { leastOn, sheetOf } from '../src/tile-sheet.js';
import { swapGlobals, fakeCanvas } from './_dom.js';

const noop = () => {}, quiet = () => new Proxy({}, { get: () => noop });

/** A surface in a chart on a canvas of W by H px, with the page's camera and a hand on it. `carried(p)`: where the point p of the picture went since the last `mark()`. */
function picture(sig, chart, W, H) {
  const m = makeModel(sig), box = () => ({ left: 0, top: 0, width: W, height: H });
  const canvas = () => fakeCanvas({ ctx2d: quiet, width: W, height: H, getBoundingClientRect: box });
  const page = swapGlobals({
    document: { createElement: canvas }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }) },
    requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
  });
  const disc = createDisc(canvas()), none = new Proxy({}, { get: () => noop }), steps = [];
  disc.kind = 'H'; disc.setChart(chart, 0);
  const view = { m, chartKind: chart, patZoom: 1, patLogZoom: 0, uhpAngle: 0, home: ORIGIN.slice(), gone: [1, 0, 0, 0, 1, 0, 0, 0, 1], trip: 0, moves: 0, movedAt: 0, bandDepth: 0 };
  const camera = createPageCamera({
    page: { view, hand: { inTick: false, glide: null }, choice: { pv: null }, pane: {} },
    ask: { activeSphereChart: noop, activeEuclidChart: noop, lockedRosette: () => false, patZoomMin: () => 0.35, patZoomMax: () => Infinity, clampPatZoom: (z) => Math.max(0.35, z) },
    parts: {
      disc, fluid: none, url: none, cuts: none, play: { getPlay: () => null, ride: (S) => steps.push(S) }, charts: { bandNow: () => view.bandDepth },
      pane: { pane: none, settleAll: () => settle(m), panePush: noop }, meters: { governor: none }, loop: { camAcc: none, isFluidBare: () => false, isBareFluidRimCurrent: () => false, beforePan: noop, torusPrint: {} }, openHand: none,
      aim: { railUhp: (a, b) => b, aimedDisc: () => null, railAlong: () => null, aims: () => false, aim: {}, aimKept: noop, aimNow: noop },
    },
  });
  const hand = createHandChart(disc, { getRect: disc.rect, getRpx: disc.Rpx, getCx: disc.cx, getCy: disc.cy, geom: disc.hypGeom }, (a, b, more, anew) => camera.movePattern(a, b, more, anew));
  return {
    m, disc, view, camera, hand, z: () => Math.exp(view.patLogZoom), mode: () => (disc.deep() ? disc.deep().mode : 0),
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

// (A weave tells each band its colour by the points on its two sides, once, and keeps it. From the few points about a window some bands got another one,
// and kept it when the zoom was over: the Weave chosen on o33 at 16.4 times had 9 of its 75 bands orange, and not gray, with the whole picture back.
// On Klein's disc none of 3333's could be told, all were gray, and there was no Kagome.)
test('a weave that is chosen past 16 times has the colours of the whole picture', () => {
  const [W, H] = [1705, 1026], no = () => false;
  for (const [sig, chart, ax, ay, z] of [['o33', 'disc', 0.74, 0.35, 16.4], ['3333', 'klein', 0.7, 0.4, 25]]) {
    const pic = picture(sig, chart, W, H), { m, disc } = pic, feats = featuresOf(m), points = feats.filter((x) => x.kind === 'cone');
    const page = { view: { ...pic.view, feats, featAt: new Map(feats.map((x) => [x.key, x])) }, print: { kind: 'weave', size: [], cornerSize: [] }, pane: { collar: null } };
    const { sceneRadius } = createPageSceneReach({ page, getDisc: () => disc, strandy: no, figured: no, marksOn: no });
    /** The colour of each band that comes near the window, of a weave just chosen, by its line: told from a scene that goes r out. */
    const coloursFrom = (r, near) => {
      const { wv, weaveOf } = createPageWeave({ page, getDisc: () => ({ sightOf: () => Infinity }), getTimes: () => ({}), ensureGeoFresh: noop, woven: no, say: noop, markDirty2AndRequest: noop }, { sceneRadius: () => r }), out = {};
      Object.assign(wv, { pointAt: new Map(points.map((x, j) => [x.i, j])), nF: points.length, colors: points.map((x) => x.color) });
      for (const g of weaveOf(scene(m, r, { cache: false }), new Set())) for (const { n } of g.lines) if (Math.abs(n[2]) < Math.sinh(near)) out[n.map((v) => (v * Math.sign(n[0])).toFixed(4))] = g.color;
      return out;
    };
    try {
      while (pic.z() < z) { const by = Math.min(Math.log(1.12), Math.log(z / pic.z()) + 1e-9); pic.camera.zoomPattern(Math.exp(by), ax * W, ay * H, by); }
      const short = viewRadius(disc.hypGeom()), whole = coloursFrom(6.9, short - 0.1), at = `${sig}, ${chart} at ${pic.z().toFixed(1)} times`;
      assert.ok(Object.keys(whole).length > 9, `${at}: ${Object.keys(whole).length} bands`);
      assert.deepEqual(coloursFrom(sceneRadius(), short - 0.1), whole, `${at}: the bands' colours, told ${sceneRadius().toFixed(2)} out`);
      assert.notDeepEqual(coloursFrom(short, short - 0.1), whole, `${at}: from a walk that ends with the window`);
    } finally { pic.end(); }
  }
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
          if (pic.mode()) { assert.ok(Math.hypot(told.shiftUv[0] * W - dx, -told.shiftUv[1] * H - dy) < 0.35 * long, `${at}: … and ${(told.shiftUv[0] * W).toFixed(1)}, ${(-told.shiftUv[1] * H).toFixed(1)}`); seen++; }
          const open = shutter.expose(stands(), pace, W, H);
          assert.ok(open && shutter.framePx() > 0.7 * long && shutter.framePx() < 3 * long, `${at}: the shutter goes by ${shutter.framePx().toFixed(1)} px`);
        }
      }
    } finally { pic.end(); }
  }
  assert.ok(seen >= 40, `${seen} steps past 16 times`);
});
