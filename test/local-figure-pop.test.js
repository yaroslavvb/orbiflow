// n-1214-091733, n-1214-091808. The two directions of a blink, small drags
// of the recorded surface and chart variants, ordinary motion and resets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFigureAudit } from '../src/figure-pop.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createClocksView } from '../src/clocks-view.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { decode, shift, settle } from '../src/model.js';
import { CHARTS, chartGeom, project, unproject } from '../src/chart.js';
import { inv, rot, tx, mul } from '../src/hyp.js';
import { pick } from '../tools/lib/devices.mjs';
import { figureSample } from '../tools/jerk-daily/lib/notes.mjs';
import { reportDetector } from './support/visual-report.js';

const fourHandles = 'k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&print=scrolls&marks=0&v=3_-0.8243916748_0.7416255448_-2.9318342775';

function movingLayout(viewport, chart, { pop, copyCheck, layoutCheck, tick, view: address }) {
  // At the recorded position the top of the half-plane and most of
  // Klein's disc can be empty. Use a central figure for these controls.
  const m = decode(address || (chart === 'disc' ? fourHandles : 'k=3333&p=01a.a23&c=2.63392_0_0')), base = baseFluidDomain(m);
  const { width, height } = viewport;
  let g = chartGeom(chart, width, height);
  const disc = { chart, zoom: 1, hypGeom: () => g, rect: () => viewport, toScreen: p => project(g, p), toPoint: (x, y) => unproject(g, x, y) };
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  let travel = rot(0), slip = rot(0), walks = 0;
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
    getDisc: () => disc, foldedToPiece: () => mul(picToDomMatrix(m, base).M, inv(slip)),
    cameraTravel: () => travel,
    cameraMark: () => { walks++; const M = travel; travel = rot(0); return { M, serial: 1 }; },
    pop, copyCheck, layoutCheck, requestFrame: () => 1, cancelFrame() {},
  });
  view.setOn(true, chart === 'disc');
  view.sync();
  const step = tx(0.004);
  function move(slipped = false) {
    tick?.();
    if (slipped) slip = tx(0.075);
    shift(m, step); settle(m); travel = mul(step, travel); view.sync();
  }
  /** The picture at another zoom, with the middle where it is, and moved a little as a pinch does. */
  function zoomTo(zoom) {
    disc.zoom = zoom; g = chartGeom(chart, width, height, 0, zoom);
    const aside = tx(0.002);
    shift(m, aside); settle(m); travel = mul(aside, travel); view.sync();
  }
  return { view, move, zoomTo, get walks() { return walks; } };
}

test('the Scrolls layout sees a jump during a small step before the next walk, without a pixel readback', () => {
  for (const { id, viewport } of pick('ipad-chrome,pixel-10')) for (const chart of CHARTS) {
    const events = [], label = id + ' ' + chart;
    const layout = movingLayout(viewport, chart, { pop: d => events.push(d) });
    const { view, move } = layout;
    if (chart !== 'disc') {
      view.seek(0); view.seek(1.5); view.seek(2);
      assert.equal(events.length, 0, 'changing Clocks fill is not a change of layout');
    }
    for (let i = 0; i < 6; i++) move();
    assert.ok(view.state(0).drawn, label);
    assert.equal(events.length, 0, label);
    // Same camera step, but a slipped registration of the picture in its tile.
    const before = layout.walks;
    move(true);
    assert.equal(events[0]?.kind, 'local-figure-pop', label);
    assert.ok(events[0].px > 10 && events[0].copies > 0, label);
    if (chart === 'disc') assert.equal(layout.walks, before, label);
  }
});

test('the daily figure reading distinguishes a slipped Scrolls layout from the same quiet drag', () => {
  const { viewport } = pick('ipad-chrome')[0];
  const view = { sig: 'oooo', print: 'scrolls', chart: 'disc', mode: 'pattern', url: '#' + fourHandles };
  for (const slipped of [false, true]) {
    const { full, compact, entry, alerts } = reportDetector(view, ({ tracker, tick }) => {
      const layout = movingLayout(viewport, view.chart, {
        tick,
        copyCheck: (aligned, eligible) => tracker.noteCopyCheck(aligned, eligible),
        layoutCheck: checked => tracker.noteLayoutCheck(checked),
        pop(d) {
          if (d.kind === 'local-figure-pop') tracker.noteLocalFigurePop({ ...d, source: view.print });
          else tracker.noteTransition('scrolls-copies', {
            abrupt: true, score: Math.min(1, 0.25 + (d.px || 0) / 40), source: view.print,
            copies: d.copies, px: d.px, lost: d.lost, gained: d.gained,
          });
        },
      });
      for (let i = 0; i < 6; i++) layout.move();
      layout.move(slipped);
    }, { frames: 7 });
    const count = slipped ? 1 : 0;
    assert.equal(entry.pops, count);
    if (slipped) assert.ok(entry.popEvents[0].px > 10 && entry.popEvents[0].copies > 0);
    // The figure detector writes both an anomaly and a pop. List the
    // episode once, outside the group whose counters were both zero.
    const figures = (alerts.withCounters?.groups ?? []).filter(g => g.label === 'Figure appeared or disappeared');
    assert.deepEqual(figures.flatMap(g => g.rows.map(r => [r.id, r.skips, r.pops])), slipped ? [[full.id, 0, 1]] : []);
    assert.equal(alerts.checked, 1 - count);
    assert.equal(alerts.groups.length, 0);
    for (const e of [full, compact]) {
      assert.ok(e.layoutChecks > 0 && e.figureChecks > 0);
      assert.equal(e.skips, 0);
      assert.equal(e.anom.includes('local-figure-pop'), slipped);
      assert.equal(e.popKinds['local-figure-pop'] ?? 0, count);
      // Both histories record the blink. The verdict should count it once.
      assert.deepEqual(figureSample(e), { alerts: count, compared: true, incomplete: false });
    }
  }
});

test('the fidelity meter counts a layout blink and a confirmed viewport fault, preserving the measurements', () => {
  const pops = [], faults = [], meter = createFidelityTracker({ nowFn: () => 0, onPop: p => pops.push(p), onAnomaly: a => faults.push(a) });
  const figure = { t: 2, source: 'scrolls', px: 35, copies: 1, direction: 'drop', score: 35, thresh: 12 };
  const viewport = { t: 11, source: 'canvas', edge: 'right', offsetPx: 18, score: 18, thresh: 4 };
  meter.noteLocalFigurePop(figure);
  meter.noteLocalFigurePop({ ...figure, direction: 'restore', t: 18 });
  meter.suppress(500);
  meter.noteLocalFigurePop({ ...figure, t: 320 });
  meter.noteViewportFault(viewport);
  meter.noteViewportFault(viewport);
  assert.equal(meter.pops(), 2);
  for (const log of [pops, faults]) {
    assert.deepEqual(log.map(e => e.kind), ['local-figure-pop', 'viewport-clip']);
    assert.equal(log[0].px, 35);
    assert.equal(log[1].offsetPx, 18);
    assert.deepEqual(log.map(e => e.seq), [1, 2]);
  }
  meter.reset();
  meter.noteLocalFigurePop({ ...figure, t: 510 });
  assert.equal(meter.pops(), 1);
});

test('one visible body going missing or coming back counts, a reordering, small copy, pane edge or intentional change does not', () => {
  const { viewport: { width, height } } = pick('ipad-chrome')[0];
  const checked = [], audit = createFigureAudit(n => checked.push(n)), set = { r: 1 };
  const projection = { put(T, p, out) { out[0] = p[0] + T[2]; out[1] = p[1]; out[2] = p[2]; return 1; } };
  const a = { p: [120, 150, 25] }, b = { p: [352, 90, 60] }, small = { p: [85, 370, 9] }, edge = { p: [2, 600, 14] };
  function frame(list, dx = 0, stand = 'plane', reported = false) {
    const T = rot(0);
    T[2] = dx;
    for (let i = 0; i < list.length; i++) {
      const [x, y, r] = list[i].p;
      audit.add(i, x + dx, y, r);
    }
    return audit.finish({ set, stand, list }, T, projection, width, height, null, null, reported);
  }
  assert.equal(frame([a, b, small, edge]), null);
  assert.equal(frame([b, a], -10), null);
  const drop = frame([b], -11);
  assert.equal(drop.direction, 'drop');
  assert.equal(drop.copies, 1);
  assert.equal(drop.px, 25);
  assert.equal(frame([a, b], -12).direction, 'restore');
  assert.equal(frame([], -12, 'proj'), null);
  assert.equal(frame([b], 5, 'proj', true), null, 'a walk already counted this change');
  audit.reset();
  assert.equal(frame([], 5, 'proj'), null);
  assert.equal(frame([small], 5, 'proj'), null);
  assert.deepEqual(checked, [4, 3, 3, 0]);
});

// Found in the pass over the full app of 24 to 26 Dec 2026 (Hub #570): five to seven pops in each quick zoom out of the Scrolls and the Clocks,
// where nothing pops. Where a figure had stood in the picture before was asked of the chart as it is now, at another zoom.
test('in a zoom a figure that stays is no pop, and one that goes or comes at once is, inward and outward', () => {
  const { viewport: { width: W, height: H } } = pick('laptop')[0], set = { r: 1 }, list = [];
  for (let i = 0; i < 90; i++) list.push({ p: [36 * Math.sqrt(i) * Math.cos(2.4 * i), 36 * Math.sqrt(i) * Math.sin(2.4 * i), 40 - i / 4] });
  const chartAt = (z) => ({ put(T, p, out) { out[0] = W / 2 + z * p[0]; out[1] = H / 2 + z * p[1]; out[2] = z * p[2]; return 1; } });
  for (const by of [1.02, 1.06, 1.15, 1 / 1.02, 1 / 1.06, 1 / 1.15]) {
    let looked = 0, z = by > 1 ? 1 : 6;
    const audit = createFigureAudit((n) => { looked += n; }), told = [];
    for (let n = 0; n < 12; n++, z *= by) {
      const C = chartAt(z), o = [0, 0, 0];
      list.forEach(({ p }, i) => { C.put(null, p, o); if (!(n === 6 && i === 3) && o[0] > -o[2] && o[0] < W + o[2] && o[1] > -o[2] && o[1] < H + o[2]) audit.add(i, o[0], o[1], o[2]); });
      const fault = audit.finish({ set, stand: 'disc', list }, rot(0), C, W, H, null, null, false);
      if (fault) told.push([n, fault.direction, fault.lost, fault.gained]);
    }
    assert.deepEqual(told, [[6, 'drop', 1, 0], [7, 'restore', 0, 1]], `${by.toFixed(2)} a picture`);
    assert.ok(looked > 200, `${by.toFixed(2)} a picture: ${looked} figures looked at`);
  }
});

test('the Scrolls and the Clocks count no figure in a zoom of the disc, at any pace, in and out, on every kind of surface', () => {
  const { viewport } = pick('laptop')[0];
  for (const k of ['*642', '3333', '2223', 'oooo', '23i', '23f', '*2223']) {
    for (const steps of [12, 40]) {
      const events = [], looked = [], layout = movingLayout(viewport, 'disc', { view: 'k=' + k, pop: (d) => events.push(d), layoutCheck: (n) => looked.push(n) });
      for (let i = 0; i <= 2 * steps; i++) layout.zoomTo(6 ** (1 - Math.abs(i - steps) / steps));
      assert.deepEqual(events.filter((e) => e.kind === 'local-figure-pop'), [], `${k}, from 1 to 6 and back in ${2 * steps} pictures`);
      assert.ok(looked.some((n) => n > 0), `${k}: figures were looked at`);
    }
  }
});
