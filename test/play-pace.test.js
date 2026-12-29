// Play starting pace audit & screen-pixel normalization (n-1214-204449, Principle 4).
// Verifies that Play at x1 moves at PLAY.PX_PER_SEC CSS pixels/sec across the catalogue, all 13 charts,
// all geometries (H, S, E wallpapers/friezes/rosettes), prints (fluidy & solid), zooms, and canonical devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import { FAMOUS } from '../src/famous-data.js';
import { makeModel, parseSignature } from '../src/model.js';
import { chartGeom, CHARTS, defaultUhpAngle, project } from '../src/chart.js';
import { sphereSubtype, sphereChartsFor, sphereChartGeom, projectSphere, isSheetChart } from '../src/sphere-chart.js';
import { projectSphereCompat } from '../src/sphere-draw.js';
import { euclidSubtype, euclidChartsFor, euclidChartGeom, projectEuclid, unprojectEuclid, defaultRiemannView, stepRiemannView, RING_KAPPA } from '../src/euclid-chart.js';
import { flatFit, rosetteWhole, ROSETTE_WHOLE, ROSETTE_VIEW } from '../src/euclid-rosette.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { createPlayController } from '../src/play-controller.js';
import { PLAY } from '../src/play-numbers.js';
import { TC_PERIOD } from '../src/tc-store.js';
import { apply, mul, tx, ORIGIN } from '../src/hyp.js';
import { rodrigues, apply3 } from '../src/gl-math.js';
import { DEVICES } from '../tools/lib/devices.mjs';

const WEAVE = { W0: 0.055, CUT: 2.2, FADE0: 2.1, simple: true };

function cellScaleOf(m) {
  if (m.kind === 'E' && m.euclid && !m.st.rosette && !m.st.frieze) {
    const em = modelOfEuclid(m.st);
    if (em && em.det > 4.01) return 2 / Math.sqrt(em.det);
  }
  return 1;
}

function makePaceRig(sig, chart, { W = 1705, H = 1026, zoom = 1, fluidy = false, ball = null } = {}) {
  const m = makeModel(parseSignature(sig));
  const isRosette = !!(m.st && m.st.rosette);
  const isFrieze = !!(m.st && m.st.frieze);
  const uhpAngle = m.kind === 'H' ? defaultUhpAngle(m) : 0;
  const cellScale = cellScaleOf(m);
  const opensWhole = isRosette && rosetteWhole(m.st.rosette);
  const whole = opensWhole ? ROSETTE_WHOLE : 0;
  const cover = isRosette && !opensWhole ? ROSETTE_VIEW : 0;
  const RpxBase = Math.max(10, (0.94 * Math.min(W, H)) / 2);
  let curZoom = zoom;
  let shown = true;
  let curW = W, curH = H;
  const sub = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper';
  const riemannView = ball || defaultRiemannView(sub, chart);

  const geoms = () => {
    const rBase = Math.max(10, (0.94 * Math.min(curW, curH)) / 2);
    const scaleE = flatFit(curW, curH, { whole, cover, cellScale, disc: rBase }) * curZoom;
    const Rpx = rBase * curZoom;
    const G_H = m.kind === 'H' ? chartGeom(chart, curW, curH, uhpAngle, curZoom) : null;
    const G_S = m.kind === 'S' ? (() => {
      const g = sphereChartGeom(chart, curW, curH, [0, 0], curZoom);
      if (g.chartId === 0 && (chart === 'projdisc' || chart === 'lambert')) {
        return { ...g, chart, chartId: chart === 'projdisc' ? 3 : 4, originScale: g.Rpx * 0.5 };
      }
      return g;
    })() : null;
    const G_E = m.kind === 'E' && chart !== 'plane'
      ? euclidChartGeom(chart, curW, curH, { subtype: sub, zoom: curZoom, scaleE, cellScale, riemannView })
      : null;
    return { scaleE, Rpx, G_H, G_S, G_E };
  };

  const ctrl = createPlayController({
    ...playState(() => m, {
      getChartKind: () => (m.kind === 'H' ? chart : 'disc'),
      getUhpAngle: () => uhpAngle,
    }),
    getSphereChart: () => (m.kind === 'S' ? chart : 'globe'),
    activeEuclidChart: () => (m.kind === 'E' ? chart : 'plane'),
    getWeave: () => null,
    getWeaveOpts: () => WEAVE,
    isFluidy: () => fluidy,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    isShown2: () => shown,
    isStill: () => false,
    getDisc: () => ({
      stop() {},
      hasHand: () => false,
      moving: () => false,
      paintView: () => {
        const { scaleE, Rpx, G_H, G_S, G_E } = geoms();
        return {
          kind: m.kind,
          chart,
          W,
          H,
          zoom: curZoom,
          originScale: G_H ? G_H.originScale : G_S ? G_S.originScale : G_E ? G_E.originScale : scaleE,
          scaleE,
          Rpx,
          cx: W / 2,
          cy: H / 2,
          geom: G_H,
          sphereGeom: G_S,
          euclidGeom: G_E,
        };
      },
    }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => {},
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt: (f) => (m.st && m.st.orders && m.st.orders[f]) || 0,
    playable: () => null,
    moveStep: () => {},
    movePattern: () => {},
    turnPattern: () => {},
    fenceFlat: () => false,
    settleAll: () => {},
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => ({ classes: [], lmin: 0 }),
  });

  const measurePxPerSec = () => {
    const { scaleE, Rpx, G_H, G_S, G_E } = geoms();
    const line = ctrl.goLine();
    const v = ctrl.goSpeed(line);
    const dt = 0.01;
    const by = v * dt;
    if (m.kind === 'H') {
      if (chart === 'uhp') return v * G_H.originScale;
      const F = line && line.F ? line.F : [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const Fi = line && line.Fi ? line.Fi : [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const S = mul(F, mul(tx(by), Fi));
      const s0 = project(G_H, ORIGIN);
      const s1 = project(G_H, apply(S, ORIGIN));
      return Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) / dt;
    }
    if (m.kind === 'S') {
      if (isSheetChart(chart)) return v * G_S.S;   // (Peirce's square, Lee's triangle, Mercator's strip: the sheet slides)
      const axis = (line && line.axis) || [0, -1, 0];
      const R = rodrigues(axis[0] * by, axis[1] * by, axis[2] * by);
      const proj = (p) => (G_S.chartId === 3 || G_S.chartId === 4 ? projectSphereCompat(G_S, p, [0, 0, 0]) : projectSphere(G_S, p));
      const s0 = proj([0, 0, 1]), s1 = proj(apply3(R, [0, 0, 1]));
      return { center: Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) / dt, equatorial: v * G_S.originScale };
    }
    if (chart === 'plane') return isRosette ? v * 0.5 * Rpx : v * scaleE;
    if (chart === 'proj') {
      const t = (line && line.t) || [-1, 0];
      const s0 = projectEuclid(G_E, [0, 0, 1]);
      const s1 = projectEuclid(G_E, [t[0] * by, t[1] * by, 1]);
      return Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) / dt;
    }
    if (chart === 'riemann') return isRosette ? v * 0.55 * G_E.Rpx : v * G_E.Rpx;
    if (chart === 'inverted') {
      // (infinity stands in the middle, where nothing goes: half the pane's height from it)
      const at = [curW / 2, curH / 2 - G_E.RpxBase], { p } = unprojectEuclid(G_E, ...at), to = projectEuclid(G_E, [p[0] + line.t[0] * by, p[1] + line.t[1] * by, 1]);
      return Math.hypot(to[0] - at[0], to[1] - at[1]) / dt;
    }
    if (chart === 'ring') return (v / RING_KAPPA) * G_E.ringMid;
    return NaN;
  };

  return {
    m, ctrl, geoms,
    setZoom: (z) => { curZoom = z; },
    setShown: (v) => { shown = v; },
    setSize: (w, h) => { curW = w; curH = h; },
    measurePxPerSec,
  };
}

test('n-1214-204449 catalogue sweep: starting Play pace at x1 matches 2222 screen CSS px/s across all surfaces, charts, prints, and devices', () => {
  const devs = DEVICES.filter((d) => ['laptop', 'ipad-chrome', 'pixel-10'].includes(d.id));
  assert.equal(devs.length, 3);
  assert.equal(PLAY.PX_PER_SEC, 100);

  let totalChecked = 0;
  for (const dev of devs) {
    const W = dev.viewport.width;
    const H = Math.max(200, dev.viewport.height - 56);
    const ref2222 = makePaceRig('2222', 'plane', { W, H, fluidy: false }).measurePxPerSec();
    assert.ok(Math.abs(ref2222 - PLAY.PX_PER_SEC) < 0.05, `${dev.id} 2222 plane ref: ${ref2222}`);

    for (const entry of FAMOUS.entries) {
      const sig = entry.ascii || entry.sig;
      let m;
      try { m = makeModel(parseSignature(sig)); } catch { continue; }
      if (!m || m.kind === 'B') continue;
      const charts = m.kind === 'H' ? CHARTS
        : m.kind === 'S' ? sphereChartsFor(sphereSubtype(m))
        : euclidChartsFor(euclidSubtype(m));
      for (const chart of charts) {
        for (const fluidy of [false, true]) {
          const rig = makePaceRig(sig, chart, { W, H, fluidy });
          const res = rig.measurePxPerSec();
          const eqPx = typeof res === 'object' ? res.equatorial : res;
          assert.ok(
            Math.abs(eqPx - ref2222) < 0.5,
            `${dev.id} ${sig} ${chart} fluidy=${fluidy}: got ${eqPx.toFixed(2)} px/s, expected ${ref2222.toFixed(2)}`,
          );
          if (typeof res === 'object') {
            assert.ok(
              res.center >= 0.58 * ref2222 && res.center <= 1.01 * ref2222,
              `${dev.id} ${sig} ${chart} center px/s=${res.center.toFixed(1)} out of [0.58, 1.01]x ref`,
            );
          }
          totalChecked++;
        }
      }
    }
  }
  assert.ok(totalChecked >= 2000, `swept ${totalChecked} (device x surface x chart x print) cells`);
});

test('n-1214-204449: Play pace holds constant screen CSS px/s across zoom levels, print switches, and rate multiples', () => {
  for (const [sig, chart] of [['442', 'plane'], ['*632', 'plane'], ['3333', 'disc'], ['3333', 'klein'], ['532', 'globe'], ['532', 'peirce'], ['532', 'lee'], ['532', 'mercator'], ['22i', 'ring'], ['5.', 'plane'], ['5.', 'riemann']]) {
    const rig = makePaceRig(sig, chart, { W: 443, H: 715, zoom: 1, fluidy: false });
    const v1 = rig.ctrl.goSpeed(rig.ctrl.goLine());
    rig.ctrl.goOn(true);
    assert.ok(Math.abs(rig.ctrl.getPlay().v - v1) < 1e-12);

    // Zooming in 2x halves model-unit speed so screen CSS px/s stays constant.
    rig.setZoom(2);
    rig.ctrl.stepPlay(1016, 16.67);
    const v2 = rig.ctrl.getPlay().v;
    assert.ok(Math.abs(v2 / v1 - 0.5) < 1e-9, `${sig} ${chart}: 2x zoom should halve model speed (${v1} -> ${v2})`);

    // Setting rate=16 multiplies speed by exact 16x.
    rig.ctrl.setPath({ rate: 16, dir: null }, true);
    assert.ok(Math.abs(rig.ctrl.getPlay().v / v2 - 16) < 1e-9, `${sig} ${chart}: rate=16 ratio`);
    rig.ctrl.stopPlay();
  }
});

test('n-1214-204449: refreshSpeed and setPath while pattern is hidden do not corrupt waiting Play pace from hidden canvas size', () => {
  const rig = makePaceRig('3333', 'disc', { W: 1705, H: 1026 });
  rig.ctrl.goOn(true);
  const vFull = rig.ctrl.getPlay().v;
  // Switch to Surface tab: pattern hidden and shrunk to 320x320 while waiting
  rig.setShown(false);
  rig.ctrl.sightChanged();
  assert.equal(rig.ctrl.isWaiting(), true);
  rig.setSize(320, 320);
  // Choosing another print calls refreshSpeed() while hidden -> must preserve full-screen pace!
  rig.ctrl.refreshSpeed();
  rig.setShown(true);
  rig.setSize(1705, 1026);
  rig.ctrl.sightChanged();
  assert.equal(rig.ctrl.getPlay().v, vFull, 'returning from hidden tab preserves exact full-screen speed');
  // Changing rate while hidden scales waiting speed by rate ratio instead of reading hidden 320x320 canvas
  rig.setShown(false);
  rig.ctrl.sightChanged();
  rig.setSize(320, 320);
  rig.ctrl.setPath({ rate: 4, dir: null }, true);
  rig.setShown(true);
  rig.setSize(1705, 1026);
  rig.ctrl.sightChanged();
  assert.ok(Math.abs(rig.ctrl.getPlay().v / vFull - 4) < 1e-9, 'rate change while hidden scales cleanly');
  rig.ctrl.stopPlay();
});

// (Since his note of Sun 27 Dec 2026, 20:27, "to go to the next six center, it takes exactly one period", the way that a period takes is that to the next place like this one, by any symmetry of the surface: for most
// of these ways the generator, as it was. A strip goes to the next point of it, 1 of the 2 that it takes until it stands as it stood; and the glide of 4∗2 is 2 long: the 4 that stood here was how far apart two of its axes
// are. The legs themselves: test/play-legs.test.js)
test('n-1216-123314 / n-1216-135102 / n-1217-123109 / n-1227-202729: a named way goes to the next place like this one per TC_PERIOD, decoupled from zoom, and honors exact 1/2 & 1/3 paces', () => {
  const cases = [
    ['*642', 'disc', 'orbit.6', (2 * Math.PI) / 6],
    ['*642', 'klein', 'orbit.6', (2 * Math.PI) / 6],
    ['*642', 'disc', 'mirror.0', Math.acosh(5)],
    ['*2223', 'disc', 'slide', Math.acosh(2)],
    ['*2223', 'disc', 'mirror.1', Math.acosh(2)],
    ['2223', 'disc', 'slide.0', null],
    ['2223', 'disc', 'orbit.3', (2 * Math.PI) / 3],
    ['23*', 'disc', 'glide', null],
    ['23i', 'disc', 'horo', 1],
    ['oo', 'disc', 'handle.0', null],
    ['22f', 'disc', 'cut', 2.4],
    ['442', 'plane', 'orbit.4.0', (2 * Math.PI) / 4],
    ['442', 'riemann', 'orbit.4.0', (2 * Math.PI) / 4],
    ['4*2', 'plane', 'glide.0', 2],
    ['**', 'plane', 'slide', 2],
    ['6.', 'plane', 'ccw', (2 * Math.PI) / 6],
    ['2*i', 'ring', 'cw', 1],
    ['*532', 'globe', 'orbit.5', (2 * Math.PI) / 5],
    ['*532', 'globe', 'spin', 2 * Math.PI],
  ];

  for (const [sig, chart, dir, expectedWay] of cases) {
    const rig = makePaceRig(sig, chart, { W: 1280, H: 860, zoom: 1 });
    assert.equal(rig.ctrl.setPath({ rate: 1, dir }, true), true, `${sig} ${chart} ${dir}: setPath`);
    assert.equal(rig.ctrl.goOn(true), true, `${sig} ${chart} ${dir}: goOn`);
    const q1 = rig.ctrl.getPlay();
    // (Riemann's ball never shows the plane as it was, so it has no next place: there the generator is the way)
    const way = q1.legs.list ? q1.legs.list[0].way : q1.genLen > 0 ? q1.genLen : q1.len;
    assert.ok(way > 0, `${sig} ${chart} ${dir}: positive way (${way})`);
    if (expectedWay !== null) {
      assert.ok(Math.abs(way - expectedWay) < 1e-6, `${sig} ${chart} ${dir}: ${way} expected ${expectedWay}`);
    }
    const v1 = q1.v;
    assert.ok(Math.abs(v1 - way / TC_PERIOD) < 1e-12, `${sig} ${chart} ${dir}: 1x goes to the next place in TC_PERIOD=${TC_PERIOD}s`);

    // Zooming to 3.24x and 8x must NOT alter generator Play speed (n-1217-123109).
    for (const z of [3.24, 8]) {
      rig.setZoom(z);
      rig.ctrl.refreshSpeed();
      rig.ctrl.stepPlay(1016, 16.67);
      const vz = rig.ctrl.getPlay().v;
      assert.ok(Math.abs(vz - v1) < 1e-12, `${sig} ${chart} ${dir} z=${z}: speed stayed ${vz} (expected ${v1})`);
    }

    // 1/2 (0.5) and 1/3 (0.33 -> exact 1/3) detents go exactly half & a third of that way per TC_PERIOD.
    rig.ctrl.setPath({ rate: 0.5, dir }, true);
    assert.ok(Math.abs(rig.ctrl.getPlay().v * (2 * TC_PERIOD) - way) < 1e-12, `${sig} ${dir} rate=0.5: 2 periods = 1 way`);
    rig.ctrl.setPath({ rate: 0.33, dir }, true);
    assert.ok(Math.abs(rig.ctrl.getPlay().v * (3 * TC_PERIOD) - way) < 1e-12, `${sig} ${dir} rate=0.33: 3 periods = 1 way`);
    rig.ctrl.stopPlay();
  }

  // A dot of the dial goes by the same rule, at any zoom, and so does an angle between two of the plane's, along the nearer line. Until that note both went PLAY.PX_PER_SEC, as the page's own line still does.
  const wall = makePaceRig('333', 'plane', { W: 1280, H: 860, zoom: 1 });
  wall.ctrl.goOn(true);
  const vAuto = wall.ctrl.getPlay().v;
  for (const [dir, way] of [[0, 2.632148025904985], [17, 4.559014113909556], [null, null]]) for (const z of [1, 2]) {
    wall.setZoom(z);
    wall.ctrl.setPath({ rate: 1, dir }, true);
    wall.ctrl.stepPlay(1016, 16.67);
    const want = way ? way / TC_PERIOD : vAuto / z;
    assert.ok(Math.abs(wall.ctrl.getPlay().v / want - 1) < 1e-9, `333 dir=${dir} at ${z}: ${wall.ctrl.getPlay().v}, expected ${want}`);
  }
  wall.ctrl.stopPlay();
});

test('n-1218-100234: far in on Riemann\'s sphere a named generator takes the picture by as many px a second as at 8 times, a turn about a place of the picture or infinity goes as fast as ever, and Play\'s own way keeps its px a second', () => {
  const W = 1705, H = 1082, half = Math.hypot(W, H) / 2, FAR = [1, 0, 0, 0, -1, 0, 0, 0, -1], period = 1.4;
  // (infinity stands D px to the right of the picture's middle)
  const rigAt = (Z, D) => { const a = D / (0.47 * H * Z), ball = stepRiemannView(FAR, [0, 0, 1], [Math.sin(a), 0, Math.cos(a)]), rig = makePaceRig('442', 'riemann', { W, H, zoom: Z, ball }); rig.ctrl.setPath({ rate: 1, dir: 'slide' }, true); return { ...rig, ball }; };
  for (const Z of [0.5, 1, 8, 12, 100, 1000, 1e5, 1e8, 1e10]) for (const D of [40, 700, 3000]) {
    const { ctrl, ball, geoms } = rigAt(Z, D), { Rpx } = geoms().G_E, own = period / TC_PERIOD, turn = (2 * Math.PI) / TC_PERIOD, what = `${Z} times in, infinity ${D} px off`;
    const slide = ctrl.goSpeed({ axis: apply3(ball, [0.6, 0.8, 0]), genLen: period, len: 2 * Math.PI });
    assert.ok(Math.abs((slide * Rpx) / (own * 0.47 * H * Math.min(8, Z)) - 1) < 1e-6, `${what}: a slide goes ${slide * Rpx} px a second`);
    if (Z < 8) { assert.equal(slide, own); continue; }
    // (round infinity itself, by the ball's axis, and round a cone point of the plane, which far out is the same)
    const round = ctrl.goSpeed({ axis: apply3(ball, [0, 0, 1]), len: 2 * Math.PI }), about = Z >= 100 ? ctrl.goSpeed({ orbit: true, orbitAt: [0.4, 0.7, 1], len: 2 * Math.PI }) : round, most = Math.min(1, Math.max(8 / Z, half / D));
    for (const v of [round, about]) assert.ok(Math.abs(v / (turn * most) - 1) < 0.02, `${what}: a turn goes ${v}, ${v * D} px a second in the middle, and as it is named ${turn}`);
  }
  // (from a thousand million times to ten all of the pace is less than what a change of it used to be asked to be)
  const rig = makePaceRig('442', 'riemann', { W, H, ball: FAR });
  rig.ctrl.goOn(true);
  for (const Z of [8, 1e6, 1e9, 1e10, 3]) { rig.setZoom(Z); rig.ctrl.stepPlay(1016, 16.67); assert.ok(Math.abs((rig.ctrl.getPlay().v * rig.geoms().G_E.Rpx) / PLAY.PX_PER_SEC - 1) < 1e-5, `its own way, ${Z} times in: ${rig.ctrl.getPlay().v * rig.geoms().G_E.Rpx} px a second`); }
  rig.ctrl.stopPlay();
});
