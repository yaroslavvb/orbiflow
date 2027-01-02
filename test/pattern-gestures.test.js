import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { attachPatternGestures } from '../src/pattern-gestures.js';
import { CUSP_DEPTH_MAX_UHP } from '../src/model.js';
import { dispatchUiNoop } from '../src/key-note.js';
import { makeModel, parseSignature, shift, settle, restand, cuspDepth, CUSP_DEPTH_MAX } from '../src/model.js';
import { weave, linesOf } from '../src/weave.js';
import { scene } from '../src/pattern.js';
import { tilesWithin } from '../src/tile-walk.js';
import { lapOf } from '../src/play.js';
import { ORIGIN, apply, mul, inv, det, footOn, mcross, frameAt, fromDisc, tx, tidy } from '../src/hyp.js';
import { MERC_SLIDE } from '../src/sphere-sheet.js';
import { rosetteTurn } from '../src/euclid-rosette.js';
import { createFidelityTracker } from '../src/fidelity.js';

function makeMockCanvas() {
  const listeners = new Map();
  const canvas = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    setPointerCapture() {},
    emit(type, ev) {
      const fns = listeners.get(type) || [];
      for (const fn of fns) fn(ev);
    },
  };
  return canvas;
}

function makeGestureRig(opts = {}) {
  const canvas = makeMockCanvas();
  const pans = [];
  const zooms = [];
  const turns = [];
  const taps = [];
  const events = [];
  let panEnds = 0;
  let motions = 0;
  const paintStarts = [];
  const paintMoves = [];
  const paintEnds = [];
  const D = {
    kind: opts.kind || 'E',
    chart: opts.chart || 'disc',
    scaleE: 100,
    RpxBase: () => 200,
    lockY: !!opts.lockY,
    ...(opts.sphereChart ? { sphereChart: opts.sphereChart } : null),
    toPoint: opts.toPoint || ((x, y) => {
      const u = (x - 200) / 100;
      const v = -(y - 200) / 100;
      return { z: [u, v], p: [u, v, 1] };
    }),
  };
  const rect = opts.rect || { left: 10, top: 20, width: 400, height: 400 };
  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: opts.getWheelRect || (() => rect),
      invalidateRect: () => {},
      getRpx: () => 200,
      getCx: () => 200,
      getCy: () => 200,
      geom: () => ({ S: 100, Rpx: 200, cx: 200, y0: 200, originScale: 100 }),
      ...(opts.sphereGeom ? { sphereGeom: () => opts.sphereGeom(pans) } : null),
      scaleAt: () => 100,
    },
    {
      onTap: (p, u) => { taps.push({ p, u }); events.push({ type: 'tap', p, u }); },
      onPan: (from, to) => { pans.push({ from: from.slice(), to: to.slice() }); events.push({ type: 'pan', from: from.slice(), to: to.slice() }); },
      onPanEnd: () => { panEnds++; events.push({ type: 'panEnd' }); },
      onTurn: (p, angle) => { turns.push({ p, angle }); events.push({ type: 'turn', p, angle }); },
      // (opts.zoomTakes: the page says of the n-th zoom whether the picture took it; false where it is as large as it gets)
      onZoom: (factor, x, y) => { zooms.push({ factor, x, y }); events.push({ type: 'zoom', factor, x, y }); return opts.zoomTakes ? opts.zoomTakes(zooms.length, factor, x, y) : undefined; },
      turnStops: opts.turnStops,
      onMotion: () => { motions++; },
      isWheelZoomKey: () => !!opts.wheelZoomKey,
      isPainting: () => !!opts.painting,
      onPaintStart: (at, id, localXY) => paintStarts.push({ at, id, localXY }),
      onPaintMove: (fromPt, toPt, id, localXY) => paintMoves.push({ fromPt, toPt, id, localXY }),
      onPaintEnd: (id, tap, at, unit, xy) => paintEnds.push({ id, tap, at, unit, xy }),
    },
  );
  return {
    canvas,
    D,
    pans,
    zooms,
    turns,
    taps,
    events,
    get panEnds() { return panEnds; },
    get motions() { return motions; },
    paintStarts,
    paintMoves,
    paintEnds,
  };
}

test('lockY enforces horizontal-only motion for frieze drag, wheel, and swipe', () => {
  const { canvas, D, pans } = makeGestureRig({ kind: 'E', lockY: true });

  // Mouse drag diagonally: only horizontal delta passes through. (The mouse has come to rest when it lets go, and each event says when it was.
  // They told no time until Sun 27 Dec 2026, and the machine's own was theirs: one that took 4 ms from the press to the move had the mouse
  // throw the strip, which then ran on under the wheel below)
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 210, clientY: 220, timeStamp: 10, target: canvas });
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 260, clientY: 310, timeStamp: 30, target: canvas });
  D.step(32, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 260, clientY: 310, timeStamp: 230, target: canvas });
  assert.ok(pans.length >= 1, 'drag produced a pan');
  for (const p of pans) {
    assert.equal(p.to[1] - p.from[1], 0, 'mouse drag dy must be strictly 0 under lockY');
  }
  assert.ok(Math.abs(pans[0].to[0] - pans[0].from[0]) > 0.2, 'mouse drag dx preserved');

  // Pure vertical wheel is prevented (captured) without moving the strip
  pans.length = 0;
  let prevented = false;
  const taken = D.wheel({
    clientX: 210,
    clientY: 220,
    deltaMode: 0,
    deltaX: 0,
    deltaY: 120,
    ctrlKey: false,
    timeStamp: 300,
    preventDefault() { prevented = true; },
  });
  assert.equal(taken, true);
  assert.equal(prevented, true);
  assert.equal(D.moving(), false, 'pure vertical wheel starts no motion under lockY');

  // Diagonal wheel produces strictly horizontal motion
  D.wheel({
    clientX: 210,
    clientY: 220,
    deltaMode: 0,
    deltaX: 80,
    deltaY: 140,
    ctrlKey: false,
    timeStamp: 320,
    preventDefault() {},
  });
  for (let i = 1; i <= 30; i++) D.step(320 + i * 16, 16);
  assert.ok(pans.length > 0, 'diagonal wheel produced horizontal steps');
  for (const p of pans) {
    assert.equal(p.to[1] - p.from[1], 0, 'wheel dy must be strictly 0 under lockY');
  }
});

test('pattern canvas suppresses contextmenu, selectstart, and direct canvas touchstart', () => {
  const { canvas } = makeGestureRig();

  let ctxPrevented = false;
  canvas.emit('contextmenu', { target: canvas, preventDefault() { ctxPrevented = true; } });
  assert.equal(ctxPrevented, true, 'contextmenu prevented');

  let selPrevented = false;
  canvas.emit('selectstart', { target: canvas, preventDefault() { selPrevented = true; } });
  assert.equal(selPrevented, true, 'selectstart prevented');

  let touchCanvasPrevented = false;
  canvas.emit('touchstart', { target: canvas, preventDefault() { touchCanvasPrevented = true; } });
  assert.equal(touchCanvasPrevented, true, 'touchstart on canvas prevented');

  let touchOtherPrevented = false;
  canvas.emit('touchstart', { target: { tagName: 'BUTTON' }, preventDefault() { touchOtherPrevented = true; } });
  assert.equal(touchOtherPrevented, false, 'touchstart on non-canvas target untouched');
});

test('painting forwards localXY coordinates on start and move', () => {
  const { canvas, paintStarts, paintMoves } = makeGestureRig({ painting: true });
  canvas.emit('pointerdown', { pointerId: 7, pointerType: 'pen', button: 0, clientX: 160, clientY: 180, target: canvas });
  assert.equal(paintStarts.length, 1);
  assert.deepEqual(paintStarts[0].localXY, [150, 160]);
  canvas.emit('pointermove', { pointerId: 7, pointerType: 'pen', button: 0, clientX: 190, clientY: 210, target: canvas });
  assert.equal(paintMoves.length, 1);
  assert.deepEqual(paintMoves[0].localXY, [180, 190]);
});

// (where such a turn comes to rest, and how it goes there: turn-hand.test.js, turn-stops.test.js)
test('a drag with Shift or with Cmd turns the picture about its middle, slides nothing, comes to rest at a stop and has no fling', () => {
  const deg = Math.PI / 180;
  // Rig rect is { left: 10, top: 20 }, centre is (200, 200) -> client centre (210, 220)
  const atAngle = (aDeg, r = 120) => ({
    clientX: 210 + r * Math.cos(aDeg * deg),
    clientY: 220 + r * Math.sin(aDeg * deg),
  });
  const total = (turns) => turns.reduce((s, t) => s + t.angle, 0) / deg;
  for (const key of [{ shiftKey: true }, { metaKey: true }]) {
    const name = Object.keys(key)[0], mouse = (canvas, aDeg, more = {}) => ({ pointerId: 1, pointerType: 'mouse', button: 0, ...key, ...atAngle(aDeg), target: canvas, ...more });
    /** The hand goes round the middle to that angle of the pane, which counts clockwise, and rests there. */
    const turnTo = ({ canvas, D }, aDeg) => {
      canvas.emit('pointerdown', mouse(canvas, 0));
      canvas.emit('pointermove', mouse(canvas, aDeg));
      for (let i = 1; i <= 60; i++) D.step(i * 16, 16);
    };
    for (const [kind, chart] of [['H', 'disc'], ['H', 'klein'], ['H', 'log'], ['H', 'uhp'], ['E', 'plane'], ['S', 'globe']]) {
      const rig = makeGestureRig({ kind, chart }), { canvas, D, pans, turns } = rig, says = `${name}, ${kind}/${chart}`;
      turnTo(rig, 43.5);
      assert.equal(pans.length, 0, `${says}: it must not pan`);
      assert.ok(Math.abs(total(turns) + 45) < 1e-6, `${says}: expected the stop at -45°, got ${total(turns)}°`);
      assert.ok(Math.abs(D.turnHand().turned / deg + 45) < 1e-6 && D.turnHand().held, `${says}: and it says so`);
      // Release must not leave any fling running
      canvas.emit('pointerup', mouse(canvas, 43.5, { type: 'pointerup' }));
      assert.equal(D.turnHand(), null, `${says}: cleared on release`);
      assert.equal(rig.panEnds, 1, `${says}: onPanEnd called`);
      assert.equal(D.moving(), false, `${says}: no coast`);
    }
    // Between two stops the picture is where the hand has it; and the stops are the page's own where it has some, asked about the middle of the picture
    const free = makeGestureRig({ kind: 'H', chart: 'disc' }); turnTo(free, -52);
    assert.ok(Math.abs(total(free.turns) - 52) < 1e-6, `${name}: ${total(free.turns)}`);
    const asked = [], own = makeGestureRig({ kind: 'H', chart: 'disc', turnStops: (...at) => { asked.push(at); return [{ by: 50 * deg, of: null }]; } }); turnTo(own, -51.5);
    assert.ok(Math.abs(total(own.turns) - 50) < 1e-6, `${name}: ${total(own.turns)}`);
    assert.deepEqual(asked, [[200, 200]], `${name}: once, as the hand comes down`);
    // (a page at rest makes no picture unless it is asked for one: lifted with something still to come, the sign's end, the hand asks. Until it did the page stood as if in motion for good)
    const shows = makeGestureRig({ kind: 'H', chart: 'disc', turnStops: () => [{ by: 50 * deg, of: { p: [0, 0, 1] } }] }); turnTo(shows, -51.5);
    assert.ok(shows.D.turnSign().glow === 1 && !shows.D.moving(), `${name}: it rests, and what stands upright is shown`);
    const asks = shows.motions; shows.canvas.emit('pointerup', mouse(shows.canvas, -51.5, { type: 'pointerup' }));
    assert.ok(shows.D.moving() && shows.motions > asks && shows.panEnds === 0, `${name}: lifted, it asks for pictures`);
    for (let i = 61; i <= 80; i++) shows.D.step(i * 16, 16);
    assert.ok(!shows.D.moving() && shows.D.turnSign() === null && shows.panEnds === 1, `${name}: and is over`);
    // Band and lockY friezes keep the drag from turning
    for (const opts of [{ kind: 'H', chart: 'band' }, { kind: 'E', lockY: true }, { kind: 'B', chart: 'disc' }]) {
      const rig = makeGestureRig(opts); turnTo(rig, 45);
      assert.equal(rig.D.turnHand(), null);
      assert.equal(rig.turns.length, 0);
    }
    // A click without moving fires tap, not turn
    const click = makeGestureRig({ kind: 'H', chart: 'disc' });
    click.canvas.emit('pointerdown', mouse(click.canvas, 0));
    click.canvas.emit('pointerup', mouse(click.canvas, 0, { type: 'pointerup' }));
    assert.equal(click.turns.length, 0);
    assert.equal(click.taps.length, 1);
  }
});

test('22*∞ long-running Play relap with orientation-flipped standing tile stays drift- and cusp-free over 150 units', () => {
  const m = makeModel(parseSignature('22*i'));
  const W = weave(m, null, { W0: 0.055 });
  const lines = linesOf(m, W, scene(m, 3.6, { cache: false }).tiles || [], 3.2);
  let best = null;
  for (const l of lines) {
    const c = W.classes[l.k], len = c.glide ? 2 * c.len : c.len, off = Math.abs(l.n[2]);
    if (!best || len < best.len - 1e-6 || (len < best.len + 1e-6 && off < best.off)) best = { len, off, n: l.n };
  }
  assert.ok(best && best.len > 0);
  const foot = footOn(ORIGIN, best.n);
  let T = mcross(foot, best.n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  const F = frameAt(foot, T), Fi = inv(F);

  const s0 = det(m.st.view) < 0 ? -1 : 1;
  let flip = null;
  for (const t of tilesWithin(m.geo, 4.0)) {
    if (t.par !== 0 || (det(t.M) < 0 ? -1 : 1) === s0) continue;
    if (!flip || t.M[8] < flip.z) flip = { z: t.M[8], view: t.M.slice(), root: t.y };
  }
  assert.ok(flip, 'found orientation-flipped standing tile for 22*∞');

  const lap = { view: m.st.view.slice(), root: m.st.root, flip, at: 0, next: best.len, miss: 0, len: best.len };
  let totalLaps = 0, maxCusp = 0;
  const ds = 0.05;
  const stepS = mul(F, mul(tx(ds), Fi));
  for (let i = 0; i < 3000; i++) {
    shift(m, stepS);
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (c[2] >= Math.cosh(2.2)) settle(m);
    const cd = cuspDepth(m);
    if (cd > maxCusp) maxCusp = cd;
    assert.ok(cd < CUSP_DEPTH_MAX, `cuspDepth ${cd} stayed below ${CUSP_DEPTH_MAX} at step ${i}`);
    lap.at += ds;
    if (lap.at >= lap.next) {
      const { laps, into } = lapOf(lap.at, lap.len);
      const Sinto = mul(F, mul(tx(into), Fi));
      let ok = restand(m, tidy(mul(Sinto, lap.view)), lap.root);
      if (!ok) ok = restand(m, tidy(mul(Sinto, lap.flip.view)), lap.flip.root);
      assert.equal(ok, true, `relap succeeded at lap ${totalLaps + laps}`);
      lap.at = into;
      lap.next = lap.len;
      totalLaps += laps;
    }
  }
  assert.ok(totalLaps >= 60, `completed ${totalLaps} exact laps (150 units)`);
  assert.ok(maxCusp < CUSP_DEPTH_MAX - 0.5, `max cuspDepth ${maxCusp.toFixed(3)} stayed well clear of fence`);
});

test('two-finger touch pinch zooms 1:1 per frame around midpoint and supports simultaneous pan+pinch+twist', () => {
  const rig = makeGestureRig({ kind: 'E' });
  const { canvas, D, zooms, pans, turns, events, taps } = rig;

  // Two fingers down at (170, 220) and (250, 220): d0 = 80, midpoint client (210, 220) -> local (200, 200)
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 170, clientY: 220, target: canvas });
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 250, clientY: 220, target: canvas });
  assert.equal(D.twin(), true);

  // Pure pinch outward: (150, 220) and (270, 220) -> d1 = 120, ratio = 1.5
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 270, clientY: 220, target: canvas });
  D.step(16, 16);
  assert.equal(zooms.length, 1);
  assert.ok(Math.abs(zooms[0].factor - 1.5) < 1e-9, `factor=${zooms[0].factor}`);
  assert.equal(zooms[0].x, 200);
  assert.equal(zooms[0].y, 200);
  assert.equal(pans.length, 0);
  assert.equal(turns.length, 0);

  // Simultaneous pan (+20, -10), pinch (120 -> 144, ratio 1.2), and 90-degree CCW twist (in screen y-down, vector rotates -90 deg)
  events.length = 0;
  // Previous was (150, 220) and (270, 220) -> mid (210, 220), vec (120, 0).
  // New mid (230, 210), vec (0, -144) -> endpoints (230, 282) and (230, 138)
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 230, clientY: 282, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 230, clientY: 138, target: canvas });
  D.step(32, 16);
  assert.deepEqual(events.map((e) => e.type), ['pan', 'zoom', 'turn']);
  assert.ok(Math.abs(pans[0].to[0] - pans[0].from[0] - 0.2) < 1e-9);
  assert.ok(Math.abs(pans[0].to[1] - pans[0].from[1] - 0.1) < 1e-9);
  assert.ok(Math.abs(zooms[1].factor - 1.2) < 1e-9);
  assert.equal(zooms[1].x, 220);
  assert.equal(zooms[1].y, 190);
  assert.ok(Math.abs(turns[0].angle - Math.PI / 2) < 1e-9, `turn=${turns[0].angle}`);

  // Extreme single-frame jump clamps dLogZ to [-0.5, 0.5]
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 230, clientY: 410, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 230, clientY: 10, target: canvas });
  D.step(48, 16);
  assert.ok(Math.abs(zooms[2].factor - Math.exp(0.5)) < 1e-9);

  canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType: 'touch', clientX: 230, clientY: 10, target: canvas });
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 230, clientY: 410, target: canvas });
  assert.equal(taps.length, 0);
});

test('Fluid Draw 2-finger pinch switches from paint stroke to pinch zoom cleanly', () => {
  const rig = makeGestureRig({ kind: 'E', painting: true });
  const { canvas, D, zooms, paintStarts, paintMoves, paintEnds } = rig;

  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 220, target: canvas });
  assert.equal(paintStarts.length, 1);
  // Second finger arrives -> stops painting and enters twin
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 260, clientY: 220, target: canvas });
  assert.equal(paintEnds.length, 1);
  assert.equal(paintEnds[0].tap, false);
  assert.equal(D.twin(), true);

  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 280, clientY: 220, target: canvas });
  D.step(16, 16);
  assert.equal(paintMoves.length, 0);
  assert.equal(zooms.length, 1);
  assert.ok(Math.abs(zooms[0].factor - 1.4) < 1e-6);
});

/** The page's clock, moved by the steps alone: go(D, t) is a frame of D at the time t (ms). (By the real one a busy machine put a stall between two events, and the hand's smoothing spread them over some frames.) */
function handClock(t) {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  return (D, at) => { clock.now = 1000 + at; D.step(clock.now, 16); };
}

test('Safari gesture events support pure pinch, pure twist, a pinch and a twist at once, leap guards, and outside-toPoint fallback', (t) => {
  const go = handClock(t);
  // Pure pinch activates zoom immediately and smooths to exact target scale
  {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 160, clientY: 170, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 160, clientY: 170, scale: 1.4, rotation: 0, preventDefault() {} });
    D.gesture({ type: 'gestureend', clientX: 160, clientY: 170, preventDefault() {} });
    for (let i = 1; i <= 40; i++) go(D, i * 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - 1.4) < 1e-4, `total=${total}`);
    assert.equal(zooms[0].x, 150);
    assert.equal(zooms[0].y, 150);
    assert.equal(turns.length, 0);
  }

  // Pure twist activates turn immediately
  {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1, rotation: 15, preventDefault() {} });
    go(D, 16);
    assert.equal(zooms.length, 0);
    assert.equal(turns.length, 1);
    assert.ok(Math.abs(turns[0].angle + (15 * Math.PI) / 180) < 1e-9);
  }

  // A pinch and a twist made together (his note of Tue 8 Dec 2026, 14:28, in Safari: "there is no simultaneous zoom
  // and rotation"): each moves the picture from its first event, however little it is. (From Fri 4 Dec to then each
  // was held back until it had gone 4.5 % or 4 degrees, and 8 % or 7 degrees once the other was on.)
  {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.02, rotation: 2, preventDefault() {} });
    go(D, 16);
    assert.ok(zooms.length >= 1, 'a pinch of 2 % zooms at once');
    assert.equal(turns.length, 1, 'a twist of 2 degrees turns at once');
    assert.ok(Math.abs(turns[0].angle + (2 * Math.PI) / 180) < 1e-9);
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.06, rotation: 5, preventDefault() {} });
    for (let i = 2; i <= 40; i++) go(D, i * 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - 1.06) < 1e-4, `the whole pinch is made: ${total}`);
    assert.equal(turns.length, 2);
    assert.ok(Math.abs(turns[1].angle + (3 * Math.PI) / 180) < 1e-9, 'the twist goes on by what it added');
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.06, rotation: 8, preventDefault() {} });
    go(D, 700);
    assert.equal(turns.length, 3);
    assert.ok(Math.abs(turns.reduce((p, t) => p + t.angle, 0) + (8 * Math.PI) / 180) < 1e-9, 'eight degrees in all');
  }

  // Leap guard ignores single-step jumps >= PINCH_LEAP (0.35) or >= TWIST_LEAP (40)
  {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 2.0, rotation: 45, preventDefault() {} });
    go(D, 16);
    assert.equal(zooms.length, 0);
    assert.equal(turns.length, 0);
  }

  // Outside D.toPoint but inside canvas bounds: anchors zoom at (getCx(), getCy()) and skips twist
  {
    const { D, zooms, turns } = makeGestureRig({
      kind: 'H',
      toPoint: (x, y) => (Math.hypot(x - 200, y - 200) < 100 ? { z: [0, 0], p: [0, 0, 1] } : null),
    });
    let prevented = false;
    const taken = D.gesture({ type: 'gesturestart', clientX: 25, clientY: 35, preventDefault() { prevented = true; } });
    assert.equal(taken, true);
    assert.equal(prevented, true);
    D.gesture({ type: 'gesturechange', clientX: 25, clientY: 35, scale: 1.25, rotation: 20, preventDefault() {} });
    for (let i = 1; i <= 40; i++) go(D, i * 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - 1.25) < 1e-4);
    assert.equal(zooms[0].x, 200);
    assert.equal(zooms[0].y, 200);
    assert.equal(turns.length, 0);
    assert.equal(D.gesture({ type: 'gesturestart', clientX: 500, clientY: 500, preventDefault() {} }), false);
  }
});

// A pinch and a twist made together come from Safari as two runs that overlap. At a seam (the second run's start, the
// first one's end) Safari may count its two numbers on from where they stood or begin them again from rest: that part
// of WebKit is not public. The next number is read against both, and the nearer is what Safari did.
test('Safari gesture events: a pinch and a twist in two runs that overlap are both followed, and nothing leaps at a seam, whichever way Safari counts across it', (test) => {
  const go = handClock(test);
  const S = ['gesturestart'], E = ['gestureend'], c = (scale, rotation) => ['gesturechange', scale, rotation];
  for (const [what, events, zoomWant, turnWant] of [
    ['each run with the other\'s number at rest', [S, c(0.95, 0), S, c(1, -5), c(0.9, 0), c(1, -12), c(0.8, 0), E, c(1, -20), E], 0.8, 20],
    ['both numbers in every event, counted on across the seams', [S, c(0.95, 0), c(0.9, 0), S, c(0.9, -5), c(0.85, -5), c(0.85, -12), c(0.8, -12), E, c(0.8, -20), E], 0.8, 20],
    ['both numbers begun again from rest at the second start', [S, c(1.1, 0), c(1.25, 0), S, c(1, -5), c(1.03, -5), c(1.03, -12), c(1.1, -12), E, c(1.1, -20), E], 1.25 * 1.1, 20],
    ['and begun again from rest at the first end too', [S, c(0.9, 0), c(0.8, 0), S, c(1, -5), c(0.97, -5), c(0.97, -12), E, c(1, -4), c(1, -8), E], 0.8 * 0.97, 20],
    ['a twist first and a pinch joining it, begun again from rest', [S, c(1, 10), c(1, 20), S, c(1.05, 0), c(1.05, 4), c(1.1, 4), E, c(1.1, 10), E], 1.1, -30],
  ]) {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    let t = 0;
    const rests = () => { for (let i = 0; i < 60; i++) go(D, (t += 16)); };
    for (const [i, [type, scale, rotation]] of events.entries()) {
      if (i === events.length - 1) rests();                                  // (the hand rests before it lets go: nothing runs on)
      D.gesture({ type, clientX: 210, clientY: 220, scale, rotation, preventDefault() {} });
      if (type === 'gesturechange') go(D, (t += 16));
    }
    rests();
    const zoom = zooms.reduce((p, z) => p * z.factor, 1), turned = turns.reduce((p, a) => p + a.angle, 0) * 180 / Math.PI;
    assert.ok(Math.abs(zoom - zoomWant) < 1e-4, `${what}: zoomed by ${zoom}, ${zoomWant} wanted`);
    assert.ok(Math.abs(turned - turnWant) < 1e-9, `${what}: turned ${turned} degrees, ${turnWant} wanted`);
  }
});

test('wheel zoom supports ctrl/alt/meta/isWheelZoomKey with trackpad pinch vs mouse notch sensitivity and wheelRect without width', () => {
  // Trackpad pinch (ctrlKey + deltaMode 0 + |dy| < 40) -> dLogZ = -dy * 0.01
  {
    const rig = makeGestureRig({
      kind: 'E',
      getWheelRect: () => ({ left: 10, top: 20 }), // matches disc.js cached wheel rect without width/height
    });
    const { D, zooms } = rig;
    let prevented = false;
    const taken = D.wheel({
      clientX: 160,
      clientY: 170,
      deltaMode: 0,
      deltaX: 0,
      deltaY: -15,
      ctrlKey: true,
      altKey: false,
      metaKey: false,
      preventDefault() { prevented = true; },
    });
    assert.equal(taken, true);
    assert.equal(prevented, true);
    // Second wheel event while zooming exercises getWheelRect() without width/height
    assert.equal(
      D.wheel({
        clientX: 160,
        clientY: 170,
        deltaMode: 0,
        deltaX: 0,
        deltaY: -5,
        ctrlKey: true,
        preventDefault() {},
      }),
      true,
    );
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - Math.exp(0.2)) < 1e-4, `total=${total}`);
    assert.equal(zooms[0].x, 150);
    assert.equal(zooms[0].y, 150);
    assert.equal(rig.panEnds, 1);
  }

  // Discrete mouse wheel / altKey / metaKey / isWheelZoomKey -> dLogZ clamped to +-0.28 via -dy * 0.0025
  for (const mod of [
    { altKey: true },
    { metaKey: true },
    { wheelZoomKey: true },
  ]) {
    const { D, zooms, pans } = makeGestureRig({ kind: 'E', wheelZoomKey: !!mod.wheelZoomKey });
    const taken = D.wheel({
      clientX: 210,
      clientY: 220,
      deltaMode: 0,
      deltaX: 0,
      deltaY: -200,
      ctrlKey: false,
      altKey: !!mod.altKey,
      metaKey: !!mod.metaKey,
      preventDefault() {},
    });
    assert.equal(taken, true);
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - Math.exp(0.28)) < 1e-4, `clamped total=${total}`);
    assert.equal(pans.length, 0);
  }

  // Outside canvas returns false; inside canvas outside toPoint anchors at pointer on H (pure Euclidean zoom) and at center on S
  {
    const { D, zooms } = makeGestureRig({
      kind: 'H',
      toPoint: (x, y) => (Math.hypot(x - 200, y - 200) < 80 ? { z: [0, 0], p: [0, 0, 1] } : null),
    });
    assert.equal(D.wheel({ clientX: 500, clientY: 500, deltaMode: 0, deltaY: -10, ctrlKey: true, preventDefault() {} }), false);
    assert.equal(D.wheel({ clientX: 20, clientY: 30, deltaMode: 0, deltaY: -20, ctrlKey: true, preventDefault() {} }), true);
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    assert.ok(zooms.length > 0);
    assert.equal(zooms[0].x, 10);
    assert.equal(zooms[0].y, 10);
  }
  {
    const { D, zooms } = makeGestureRig({
      kind: 'S',
      toPoint: (x, y) => (Math.hypot(x - 200, y - 200) < 80 ? { z: [0, 0], p: [0, 0, 1] } : null),
    });
    assert.equal(D.wheel({ clientX: 20, clientY: 30, deltaMode: 0, deltaY: -20, ctrlKey: true, preventDefault() {} }), true);
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    assert.ok(zooms.length > 0);
    assert.equal(zooms[0].x, 200);
    assert.equal(zooms[0].y, 200);
  }
});

// His note of Wed 9 Dec 2026, 10:31: "when I release ... the trackpad on my laptop and I press down Control, it, uh,
// zooms in rapidly, even though ... I'm not touching the trackpad anymore". Two fingers as Chrome and Safari tell of
// them (three to the pixel in the old count), each event saying when it was; Chrome's pinch has a whole notch.
test('a slide\'s coast is no zoom and no turn under a key that comes down after the fingers have left; a key let go ends its zoom; a pinch still zooms', () => {
  const ev = (t, dy, more = {}) => ({ clientX: 210, clientY: 220, deltaMode: 0, deltaX: 0, deltaY: dy, wheelDeltaX: 0, wheelDeltaY: -3 * dy, timeStamp: t, preventDefault() { this.prevented = true; }, ...more });
  const play = (D, from, n) => { for (let i = 1; i <= n; i++) D.step(from + i * 16, 16); };
  // (a slide of twelve events, then its coast of forty, smaller and smaller)
  const coast = (i) => Math.max(1, Math.round(24 * Math.exp(-i / 12)));
  for (const key of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }]) {
    const name = Object.keys(key)[0];
    const plain = makeGestureRig({ kind: 'E' }), keyed = makeGestureRig({ kind: 'E' });
    for (const [rig, held] of [[plain, {}], [keyed, key]]) {
      let t = 1000;
      for (let i = 0; i < 12; i++, t += 16) assert.equal(rig.D.wheel(ev(t, 24)), true);
      for (let i = 0; i < 40; i++, t += 16) { const e = ev(t, coast(i), held); assert.equal(rig.D.wheel(e), true); assert.equal(e.prevented, true, `${name}: the page is kept from the event`); }
      play(rig.D, t, 60);
    }
    assert.equal(keyed.zooms.length, 0, `${name}: no zoom`);
    assert.equal(keyed.turns.length, 0, `${name}: no turn`);
    assert.ok(plain.pans.length > 20 && keyed.pans.length === plain.pans.length, `${name}: as many moves as with no key (${keyed.pans.length}, ${plain.pans.length})`);
    const way = (rig) => rig.pans.reduce((a, q) => a + (q.to[1] - q.from[1]), 0);
    assert.ok(Math.abs(way(keyed) - way(plain)) < 1e-9 && Math.abs(way(plain)) > 1, `${name}: and the same way gone (${way(keyed)}, ${way(plain)})`);
  }
  // the Z key, which the page watches for itself
  {
    let z = false;
    const rig = makeGestureRig({ kind: 'E', get wheelZoomKey() { return z; } });
    let t = 1000;
    for (let i = 0; i < 12; i++, t += 16) rig.D.wheel(ev(t, 24));
    z = true;
    for (let i = 0; i < 40; i++, t += 16) rig.D.wheel(ev(t, coast(i)));
    play(rig.D, t, 60);
    assert.equal(rig.zooms.length, 0, 'Z: no zoom');
    assert.ok(rig.pans.length > 20, 'Z: the slide goes on');
  }
  // after a rest the key counts: two fingers with Control held from their first event zoom, as they did
  {
    const rig = makeGestureRig({ kind: 'E' });
    let t = 1000;
    for (let i = 0; i < 12; i++, t += 16) rig.D.wheel(ev(t, 24));
    t += 400;
    for (let i = 0; i < 6; i++, t += 16) rig.D.wheel(ev(t, -60, { ctrlKey: true }));
    play(rig.D, t, 60);
    const total = rig.zooms.reduce((p, q) => p * q.factor, 1);
    assert.ok(Math.abs(total - Math.exp(6 * 0.15)) < 1e-3, `a zoom of six events at 60 px (${total})`);
  }
  // the key let go while its zoom runs: what is left of the stream moves nothing, and the page is still kept from it
  {
    const rig = makeGestureRig({ kind: 'E' });
    let t = 1000;
    for (let i = 0; i < 6; i++, t += 16) rig.D.wheel(ev(t, -60, { ctrlKey: true }));
    play(rig.D, t, 60);
    const zoomsWere = rig.zooms.length, pansWere = rig.pans.length;
    assert.ok(zoomsWere > 0, 'the zoom ran');
    // (the stream goes on, an event every 16 ms by the events' own times: the frames above are the rig's)
    for (let i = 0; i < 30; i++, t += 16) { const e = ev(t, 40); assert.equal(rig.D.wheel(e), true); assert.equal(e.prevented, true); }
    play(rig.D, t + 2000, 60);
    assert.equal(rig.zooms.length, zoomsWere, 'no more zoom');
    assert.equal(rig.pans.length, pansWere, 'and no slide at the zoom\'s speed');
  }
  // a pinch in the midst of a slide zooms (Chrome's: a whole notch in the old count), and the slide goes on
  {
    const rig = makeGestureRig({ kind: 'E' });
    let t = 1000;
    for (let i = 0; i < 6; i++, t += 16) rig.D.wheel(ev(t, 24));
    for (let i = 0; i < 6; i++, t += 16) { rig.D.wheel(ev(t, -4, { ctrlKey: true, wheelDeltaY: 120 })); rig.D.wheel(ev(t + 1, 24)); }
    play(rig.D, t, 60);
    const total = rig.zooms.reduce((p, q) => p * q.factor, 1);
    assert.ok(Math.abs(total - Math.exp(6 * 0.04)) < 1e-3, `the pinch's six events zoom (${total})`);
    assert.ok(rig.pans.length > 10, 'and the slide slid');
  }
  // off the picture, a slide that goes on under Control moves nothing and is kept from the browser (which would zoom the page)
  {
    const rig = makeGestureRig({ kind: 'H', toPoint: (x, y) => (Math.hypot(x - 200, y - 200) < 80 ? { z: [0, 0], p: [0, 0, 1] } : null) });
    let t = 1000;
    for (let i = 0; i < 6; i++, t += 16) rig.D.wheel(ev(t, 24));
    const e = { ...ev(t, 20, { ctrlKey: true }), clientX: 30, clientY: 40 };
    assert.equal(rig.D.wheel(e), true);
    assert.equal(e.prevented, true);
    const out = { ...ev(t + 16, 20), clientX: 30, clientY: 40 };
    assert.equal(rig.D.wheel(out), false, 'with no key, off the picture, the page scrolls as it did');
  }
});

test('a mouse\'s wheel zooms about the pointer across Euclidean and Hyperbolic charts and Peirce\'s chart, and about the middle on curved spherical charts; fingers pinch about the pointer everywhere', () => {
  // (a mouse's notch as Chrome on a Mac tells of it: 4 px, and one notch in the old count; the pointer off the middle)
  const notch = (more = {}) => ({ clientX: 290, clientY: 340, deltaMode: 0, deltaX: 0, deltaY: -4.000244140625, wheelDeltaX: 0, wheelDeltaY: 120, timeStamp: 1000, preventDefault() { this.prevented = true; }, ...more });
  const run = (setup, e) => {
    const rig = makeGestureRig(setup.opts || {});
    if (setup.sphereChart) rig.D.sphereChart = setup.sphereChart;
    if (setup.euclidChart) rig.D.euclidChart = setup.euclidChart;
    assert.equal(rig.D.wheel(e), true);
    assert.equal(e.prevented, true);
    for (let i = 1; i <= 60; i++) rig.D.step(1000 + i * 16, 16);
    assert.ok(rig.zooms.length > 0, `${setup.name}: it zooms`);
    const total = rig.zooms.reduce((p, z) => p * z.factor, 1);
    return { at: [rig.zooms[0].x, rig.zooms[0].y], same: rig.zooms.every((z) => z.x === rig.zooms[0].x && z.y === rig.zooms[0].y), total, pans: rig.pans.length, turns: rig.turns.length };
  };
  const MIDDLE = [200, 200], POINTER = [280, 320];                       // (the rig's box begins at 10, 20)
  for (const [setup, want] of [
    [{ name: 'the disc', opts: { kind: 'H' } }, POINTER],
    [{ name: 'Klein\'s disc', opts: { kind: 'H', chart: 'klein' } }, POINTER],
    [{ name: 'the half-plane', opts: { kind: 'H', chart: 'uhp' } }, POINTER],
    [{ name: 'the globe', opts: { kind: 'S' } }, MIDDLE],
    [{ name: 'the sphere laid flat', opts: { kind: 'S' }, sphereChart: 'stereo' }, MIDDLE],
    [{ name: 'Peirce\'s chart', opts: { kind: 'S' }, sphereChart: 'peirce' }, POINTER],
    [{ name: 'a flat pattern', opts: { kind: 'E' } }, POINTER],
    [{ name: 'the projective Euclidean disc', opts: { kind: 'E' }, euclidChart: 'proj' }, POINTER],
    [{ name: 'the Riemann sphere', opts: { kind: 'E' }, euclidChart: 'riemann' }, POINTER],
  ]) {
    const m = run(setup, notch());
    assert.deepEqual(m.at, want, `${setup.name}: a mouse's notch zooms about ${want === MIDDLE ? 'the middle' : 'the pointer'}`);
    assert.ok(m.same && Math.abs(m.total - Math.exp(0.14)) < 1e-6 && m.pans === 0 && m.turns === 0, `${setup.name}: one notch, a zoom of e^0.14 and nothing else (${m.total}, ${m.pans} slides)`);
    // (a pinch, which Chrome tells of with Control set and the same whole notch, keeps the point under the pointer)
    const pinch = run(setup, notch({ ctrlKey: true, deltaY: -6 }));
    assert.deepEqual(pinch.at, POINTER, `${setup.name}: a pinch zooms about the pointer`);
    // (and so do two fingers that slide with a key held)
    const keyed = run(setup, notch({ altKey: true, deltaY: -24, wheelDeltaY: 72 }));
    assert.deepEqual(keyed.at, POINTER, `${setup.name}: two fingers with a key zoom about the pointer`);
  }
  // On H disc/klein and E proj/riemann, a pointer ON or OUTSIDE the rim (where toPoint returns null) still anchors at the pointer!
  for (const setup of [
    { name: 'the disc rim', opts: { kind: 'H', toPoint: () => null } },
    { name: 'Klein\'s disc rim', opts: { kind: 'H', chart: 'klein', toPoint: () => null } },
    { name: 'E proj rim', opts: { kind: 'E', toPoint: () => null }, euclidChart: 'proj' },
    { name: 'E riemann rim', opts: { kind: 'E', toPoint: () => null }, euclidChart: 'riemann' },
  ]) {
    const m = run(setup, notch());
    assert.deepEqual(m.at, POINTER, `${setup.name}: mouse wheel anchors at pointer even when toPoint is null`);
  }
});

test('the picture stopped in the middle of a coast: what is left of the coast still makes no zoom under a key', () => {
  const ev = (t, dy, more = {}) => ({ clientX: 210, clientY: 220, deltaMode: 0, deltaX: 0, deltaY: dy, wheelDeltaX: 0, wheelDeltaY: -3 * dy, timeStamp: t, preventDefault() { this.prevented = true; }, ...more });
  const rig = makeGestureRig({ kind: 'E' });
  let t = 1000;
  for (let i = 0; i < 12; i++, t += 16) rig.D.wheel(ev(t, 24));
  for (let i = 1; i <= 4; i++) rig.D.step(t + i * 16, 16);
  rig.D.stop();
  const pansWere = rig.pans.length;
  for (let i = 0; i < 20; i++, t += 16) { const e = ev(t, 12, { ctrlKey: true }); assert.equal(rig.D.wheel(e), true); assert.equal(e.prevented, true); }
  for (let i = 1; i <= 60; i++) rig.D.step(t + i * 16, 16);
  assert.equal(rig.zooms.length, 0, 'no zoom');
  assert.ok(rig.pans.length > pansWere, 'the coast slides the picture on');
});

test('B kind supports touch pinch, Safari gesture zoom, and wheel zoom without pan, turn, or tap', () => {
  const rig = makeGestureRig({ kind: 'B' });
  const { canvas, D, zooms, pans, turns, taps } = rig;

  // Single touch tap/drag does nothing
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 210, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 250, target: canvas });
  D.step(16, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 250, target: canvas });
  assert.equal(taps.length, 0);
  assert.equal(pans.length, 0);

  // Two-finger pinch zooms cleanly and does not tap on release
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 220, target: canvas });
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 260, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 250, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 200, target: canvas });
  D.step(32, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 200, target: canvas });
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 250, target: canvas });
  assert.ok(zooms.length === 1 && zooms[0].factor > 1.3);
  assert.equal(pans.length, 0);
  assert.equal(turns.length, 0);
  assert.equal(taps.length, 0);

  // Safari gesturechange with both scale and rotation zooms only
  zooms.length = 0;
  D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
  D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.3, rotation: 25, preventDefault() {} });
  for (let i = 1; i <= 40; i++) D.step(50 + i * 16, 16);
  const total = zooms.reduce((p, z) => p * z.factor, 1);
  assert.ok(Math.abs(total - 1.3) < 1e-4);
  assert.equal(turns.length, 0);
  assert.equal(pans.length, 0);

  // Wheel with ctrlKey zooms in B
  zooms.length = 0;
  assert.equal(D.wheel({ clientX: 210, clientY: 220, deltaMode: 0, deltaY: -10, ctrlKey: true, preventDefault() {} }), true);
  for (let i = 1; i <= 40; i++) D.step(800 + i * 16, 16);
  assert.ok(zooms.length > 0);
});

test('D.zoomBy and D.stop manage queued zoom lifecycle', () => {
  const rig = makeGestureRig({ kind: 'E' });
  const { D, zooms } = rig;

  D.zoomBy(0.3, 120, 140);
  assert.equal(D.moving(), true);
  D.step(16, 16);
  assert.equal(zooms.length, 1);
  assert.equal(zooms[0].x, 120);
  assert.equal(zooms[0].y, 140);
  assert.equal(D.moving(), true);

  // D.stop() cancels remaining zoom immediately
  D.stop();
  assert.equal(D.moving(), false);
  const countAfterStop = zooms.length;
  assert.equal(D.step(32, 16), false);
  assert.equal(zooms.length, countAfterStop);

  // Letting D.zoomBy finish naturally calls onPanEnd
  zooms.length = 0;
  const endsBefore = rig.panEnds;
  D.zoomBy(-0.25);
  for (let i = 1; i <= 40; i++) D.step(100 + i * 16, 16);
  assert.equal(D.moving(), false);
  assert.equal(rig.panEnds, endsBefore + 1);
  const total = zooms.reduce((p, z) => p * z.factor, 1);
  assert.ok(Math.abs(total - Math.exp(-0.25)) < 1e-4);
  assert.equal(zooms[0].x, 200);
  assert.equal(zooms[0].y, 200);
});

test('frieze lockY keeps two-finger pan/pinch/gesture/wheel vertically centered without rotating', () => {
  const rig = makeGestureRig({ kind: 'E' });
  const { canvas, D, zooms, pans, turns } = rig;
  D.lockY = true;

  // Two-finger drag + twist + pinch: slides horizontally only, zooms at cy=200, never turns
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 160, target: canvas });
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 240, clientY: 160, target: canvas });
  // Move midpoint right by +40, down by +60, widen span (pinch out), and rotate by ~45 deg
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 190, clientY: 170, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 270, target: canvas });
  D.step(16, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 270, target: canvas });
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 190, clientY: 170, target: canvas });

  assert.equal(turns.length, 0, 'frieze two-finger twist must not call onTurn');
  assert.equal(pans.length, 1, 'frieze two-finger drag should pan horizontally');
  assert.ok(Math.abs(pans[0].to[0] - pans[0].from[0]) > 1e-4, 'horizontal slide preserved');
  assert.ok(Math.abs(pans[0].to[1] - pans[0].from[1]) < 1e-12, 'vertical slide locked to zero');
  assert.equal(zooms.length, 1, 'frieze two-finger pinch should zoom');
  assert.ok(zooms[0].factor > 1.2, 'pinch out increases zoom factor');
  assert.equal(zooms[0].y, 200, 'pinch zoom anchors on strip centerline getCy()');

  // Safari trackpad gesturechange: zooms anchored at cy=200, ignores rotation
  zooms.length = 0;
  turns.length = 0;
  D.gesture({ type: 'gesturestart', clientX: 230, clientY: 110, preventDefault() {} });
  D.gesture({ type: 'gesturechange', clientX: 230, clientY: 110, scale: 1.4, rotation: 35, preventDefault() {} });
  for (let i = 1; i <= 40; i++) D.step(50 + i * 16, 16);
  assert.equal(turns.length, 0, 'frieze Safari gesture rotation must be ignored');
  assert.ok(zooms.length > 0 && zooms.every((z) => z.y === 200), 'Safari gesture zoom anchors at strip centerline');

  // Wheel zoom also anchors at strip centerline
  zooms.length = 0;
  assert.equal(D.wheel({ clientX: 250, clientY: 95, deltaMode: 0, deltaY: -12, ctrlKey: true, preventDefault() {} }), true);
  for (let i = 1; i <= 40; i++) D.step(800 + i * 16, 16);
  assert.ok(zooms.length > 0 && zooms.every((z) => z.y === 200), 'wheel zoom anchors at strip centerline');
});

// His note of Sat 5 Dec 2026, 16:45: "When I use two fingers to navigate in the drawing mode in JETS ... the inertia
// should be identical to using one finger in regular mode ... if I use two fingers, when I let go, I think the rolling
// should continue, uh, a little bit. The inertia should be on rolling. On the zooming, um, yeah, maybe no inertia on
// the zooming". The clock is the test's own: a frame is 16 ms, and the fingers move once a frame.
function twoFingerHand(t, opts, per, lift = {}) {
  const clock = lift.clock || { now: 1000 };
  if (!lift.clock) t.mock.method(globalThis.performance, 'now', () => clock.now);
  const rig = makeGestureRig(opts);
  const { canvas, D } = rig;
  const at = [[170, 220], [250, 220]], frames = lift.frames || 12;
  const ev = (type, k) => canvas.emit(type, { type, pointerId: k + 1, pointerType: 'touch', clientX: at[k][0], clientY: at[k][1], target: canvas });
  ev('pointerdown', 0); ev('pointerdown', 1);
  for (let i = 0; i < frames; i++) {
    clock.now += 16 - (lift.apart || 0) + (lift.pause && lift.pause[0] === i + 1 ? lift.pause[1] : 0);
    // (per: how far each finger goes in a frame, or where each is at a frame: (finger, frame) => [x, y].
    // lift.apart: the second move of a frame comes so many ms after the first, as on a busy page; lift.swap: the
    // two come in the other order in every second frame; lift.quiet: a finger that has not moved sends no move, as
    // a finger at rest on glass sends none; lift.pause: [frame, ms], so much longer before that frame's moves)
    const order = lift.swap && i % 2 ? [1, 0] : [0, 1];
    order.forEach((k, j) => {
      const was = at[k].slice();
      if (typeof per === 'function') at[k] = per(k, i + 1); else { at[k][0] += per[k][0]; at[k][1] += per[k][1]; }
      if (j === 1 && lift.apart) clock.now += lift.apart;
      if (!(lift.quiet && was[0] === at[k][0] && was[1] === at[k][1])) ev('pointermove', k);
    });
    if (!(lift.unstepped && i === frames - 1)) D.step(clock.now, 16);
  }
  if (lift.rest) clock.now += lift.rest;
  ev(lift.cancel || lift.cancelFirst ? 'pointercancel' : 'pointerup', 1);
  if (lift.gap) clock.now += lift.gap;
  ev(lift.cancel ? 'pointercancel' : 'pointerup', 0);
  const underHand = rig.pans.length, endsAtLift = rig.panEnds, turnsAtLift = rig.turns.length, zoomsAtLift = rig.zooms.length;
  let ran = 0;
  while (D.moving() && ran < 3000 && !(lift.stopAfter && ran >= lift.stopAfter)) { clock.now += 16; D.step(clock.now, 16); ran++; }
  const sum = (from, to = rig.pans.length) => rig.pans.slice(from, to).reduce((s, p) => [s[0] + p.to[0] - p.from[0], s[1] + p.to[1] - p.from[1]], [0, 0]);
  const angle = (from, to = rig.turns.length) => rig.turns.slice(from, to).reduce((a, x) => a + x.angle, 0);
  return { rig, clock, underHand, endsAtLift, turnsAtLift, zoomsAtLift, ran, hand: sum(0, underHand), run: sum(underHand), turned: angle(0, turnsAtLift), spun: angle(turnsAtLift), ev };
}
const RUN_TAU_MS = 500, RUN_END_PX_MS = 0.02;
// Integrate to the exact cutoff speed, not the end of whichever
// display frame happens to cross that speed.
const runPx = v => (v - RUN_END_PX_MS) * RUN_TAU_MS;

test('two fingers that let go while they slide leave a run of their speed, made as their slide is', (t) => {
  // 8 px a frame is 0.5 px a ms; scaleE is 100 px to one length
  const a = twoFingerHand(t, { kind: 'E' }, [[8, 0], [8, 0]]);
  assert.ok(Math.abs(a.hand[0] - 0.96) < 1e-9 && Math.abs(a.hand[1]) < 1e-12, `under the hand: ${a.hand}`);
  assert.ok(a.ran > 60, `the run lasts: ${a.ran} frames`);
  assert.ok(Math.abs(a.run[0] - runPx(0.5) / 100) < 1e-9 && Math.abs(a.run[1]) < 1e-12, `the run: ${a.run[0]}, due ${runPx(0.5) / 100}`);
  // (its first frame goes as far as a frame under the hand did, less the slowing of one frame)
  const first = a.rig.pans[a.underHand];
  assert.ok(Math.abs((first.to[0] - first.from[0]) - 0.08 * (RUN_TAU_MS / 16) * (1 - Math.exp(-16 / RUN_TAU_MS))) < 1e-9, `first frame of the run: ${first.to[0] - first.from[0]}`);
  assert.equal(a.rig.panEnds, a.endsAtLift + 1, 'the page is told once that the run is over');
  assert.equal(a.rig.D.moving(), false);
  assert.equal(a.rig.taps.length, 0);
});

test('the same run from the drawing, on the hyperbolic plane, down the screen, and with the second finger up a moment later', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  // the drawing on: the first finger began a stroke, which ended as no tap when the second came; nothing is drawn by the slide
  const d = twoFingerHand(t, { kind: 'E', painting: true }, [[8, 0], [8, 0]], { clock });
  assert.equal(d.rig.paintStarts.length, 1);
  assert.equal(d.rig.paintEnds.length, 1);
  assert.equal(d.rig.paintEnds[0].tap, false);
  assert.equal(d.rig.paintMoves.length, 0);
  assert.ok(Math.abs(d.run[0] - runPx(0.5) / 100) < 1e-9, `drawing: ${d.run[0]}`);
  // down the screen is down the picture (its y runs up)
  const v = twoFingerHand(t, { kind: 'E' }, [[0, 8], [0, 8]], { clock });
  assert.ok(Math.abs(v.run[1] + runPx(0.5) / 100) < 1e-9 && Math.abs(v.run[0]) < 1e-12, `down: ${v.run}`);
  // the second finger lifts 32 ms after the first: the run is the pair's all the same
  const g = twoFingerHand(t, { kind: 'E' }, [[8, 0], [8, 0]], { clock, gap: 32 });
  assert.ok(Math.abs(g.run[0] - runPx(0.5) / 100) < 1e-9, `a moment apart: ${g.run[0]}`);
  // the hyperbolic plane, on a disc of 200 px: every step of the run carries the place that was between the two as they let go, 296 px from the left (96 from the middle), as one finger's does the place under it
  // (until Fri 25 Dec 2026 the hand's steps and the run's were the middle's, wherever the two were)
  const disc200 = (x, y) => { const u = (x - 200) / 200, v = -(y - 200) / 200; return u * u + v * v < 0.9985 ? { z: [u, v], p: fromDisc(u, v) } : null; };
  const h = twoFingerHand(t, { kind: 'H', toPoint: disc200 }, [[8, 0], [8, 0]], { clock }), steps = h.rig.pans.slice(h.underHand);
  assert.ok(h.ran > 60 && steps.length > 60, `H: ${h.ran} frames`);
  assert.ok(steps.every((p) => Math.abs(p.from[0] - 0.48) < 1e-9 && Math.abs(p.from[1]) < 1e-9), `H: the run sets out from the place between the two, not from ${steps[0].from}`);
  const far = steps.reduce((s, p) => s + 200 * Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]), 0);
  assert.ok(Math.abs(far / runPx(0.5) - 1) < 0.03, `H run: ${far} px of the screen there, due ${runPx(0.5)}`);
  // a fast hand scales proportionally past 3 px/ms (5 px/ms stays 5 px/ms) and caps at RUN_MAX (12 px/ms)
  const f = twoFingerHand(t, { kind: 'E' }, [[80, 0], [80, 0]], { clock });
  assert.ok(Math.abs(f.run[0] - runPx(5) / 100) < 1e-9, `fast: ${f.run[0]}, due ${runPx(5) / 100}`);
  const fMax = twoFingerHand(t, { kind: 'E' }, [[240, 0], [240, 0]], { clock });
  assert.ok(Math.abs(fMax.run[0] - runPx(12) / 100) < 1e-9, `capped at RUN_MAX=12: ${fMax.run[0]}, due ${runPx(12) / 100}`);
});

test('nothing runs on from fingers that rested, went slowly, let go far apart, or were taken away: no slide and no zoom', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const none = (what, per, lift = {}, opts = { kind: 'E' }) => {
    const r = twoFingerHand(t, opts, per, { clock, ...lift });
    assert.equal(r.ran, 0, `${what}: nothing runs on`);
    assert.equal(r.rig.pans.length, r.underHand, `${what}: no pan after the hand`);
    assert.equal(r.rig.turns.length, r.turnsAtLift, `${what}: no turn after the hand`);
    assert.equal(r.rig.D.moving(), false, what);
    return r;
  };
  // (a zoom that is let go runs on since his note of Sun 6 Dec 2026, 16:09: the tests of it are below. Here, what
  // leaves nothing, of a slide and of a zoom alike)
  const still = (what, per, lift, opts) => { const r = none(what, per, lift, opts); assert.equal(r.rig.zooms.length, r.zoomsAtLift, `${what}: no zoom after the hand`); return r; };
  const p = still('two fingers part, and rest 100 ms before they go', [[-5, 0], [5, 0]], { rest: 100 });
  assert.ok(p.rig.zooms.length >= 12);
  still('two fingers part, and the second lifts 300 ms after the first', [[-5, 0], [5, 0]], { gap: 300 });
  still('two fingers part slowly (1 px a frame each: 0.06 px a ms)', [[-1, 0], [1, 0]]);
  still('two fingers part, and the touches are taken away (pointercancel)', [[-5, 0], [5, 0]], { cancel: true });
  still('two fingers part on a picture that keeps no run (kind B)', [[-5, 0], [5, 0]], {}, { kind: 'B' });
  none('they rest 100 ms before they go', [[8, 0], [8, 0]], { rest: 100 });
  none('the second lifts 300 ms after the first', [[8, 0], [8, 0]], { gap: 300 });
  none('the second stands still 100 ms after the first has gone, and lifts: it has stopped the picture', [[8, 0], [8, 0]], { gap: 100 });
  none('slow fingers (1 px a frame: 0.06 px a ms)', [[1, 0], [1, 0]]);
  none('the touches are taken away (pointercancel)', [[8, 0], [8, 0]], { cancel: true });
  none('one touch is taken away, and the other lifts', [[8, 0], [8, 0]], { cancelFirst: true });
  none('a picture that does not slide (kind B)', [[8, 0], [8, 0]], {}, { kind: 'B' });
  // and fingers that part a little as they slide still leave a run: of the speed of the point between them
  const s = twoFingerHand(t, { kind: 'E' }, [[7, 0], [9, 0]], { clock });
  assert.ok(Math.abs(s.run[0] - runPx(0.5) / 100) < 1e-9, `slide with a little parting: ${s.run[0]}`);
});

test('the two fingers\' last move is made when one of them lets go; a frieze runs on along its strip only; fingers on a run stop it', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  // (the last frame's move has not been stepped when the fingers lift: it is made then, and was dropped before)
  const u = twoFingerHand(t, { kind: 'E' }, [[8, 0], [8, 0]], { clock, unstepped: true });
  assert.ok(Math.abs(u.hand[0] - 0.96) < 1e-9, `under the hand, the last move too: ${u.hand[0]}`);
  assert.ok(Math.abs(u.run[0] - runPx(0.5) / 100) < 1e-9);
  // a pinch's last step too
  const z = twoFingerHand(t, { kind: 'E' }, [[-5, 0], [5, 0]], { clock, unstepped: true });
  assert.equal(z.zoomsAtLift, 12);
  assert.ok(Math.abs(z.rig.zooms.slice(0, z.zoomsAtLift).reduce((s, x) => s * x.factor, 1) - 200 / 80) < 1e-9, 'the zoom under the hand is what the fingers made: 80 px apart to 200');
  // a frieze: askew fingers, 6 px along and 4.5 across a frame
  const f = twoFingerHand(t, { kind: 'E', lockY: true }, [[6, 4.5], [6, 4.5]], { clock });
  assert.ok(Math.abs(f.hand[1]) < 1e-12 && Math.abs(f.run[1]) < 1e-12, 'nothing across the strip');
  assert.ok(Math.abs(f.run[0] - runPx(6 / 16) / 100) < 1e-9, `along it: ${f.run[0]}, due ${runPx(6 / 16) / 100}`);
  // (fingers that go across the strip, 1 px along and 8 across a frame: along it they are slower than a run's least)
  const x = twoFingerHand(t, { kind: 'E', lockY: true }, [[1, 8], [1, 8]], { clock });
  assert.equal(x.ran, 0, 'a frieze, fingers that go across it: nothing runs on');
  // two fingers come down on the running picture: it stops where it is, and the page is told
  const c = twoFingerHand(t, { kind: 'E' }, [[8, 0], [8, 0]], { clock, stopAfter: 5 });
  assert.equal(c.rig.D.moving(), true);
  const ends = c.rig.panEnds, pans = c.rig.pans.length;
  c.rig.canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 200, target: c.rig.canvas });
  assert.equal(c.rig.panEnds, ends + 1);
  clock.now += 16; c.rig.D.step(clock.now, 16);
  assert.equal(c.rig.pans.length, pans, 'no step of the run after the finger');
  c.rig.canvas.emit('pointerup', { type: 'pointerup', pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 200, target: c.rig.canvas });
  assert.equal(c.rig.taps.length, 0, 'the finger that caught it chose nothing');
});

test('spherical Stereographic coasting uses a C2 minimum-jerk tail so the final stop has no abrupt velocity cliff', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const r = twoFingerHand(t, { kind: 'S' }, [[10, 0], [10, 0]], { clock });
  assert.ok(r.ran > 80, `spherical run glides smoothly over ${r.ran} frames`);
  assert.equal(r.rig.D.moving(), false, 'coasting comes to a complete stop');
  const runPans = r.rig.pans.slice(r.underHand);
  assert.ok(runPans.length > 40, `expected >40 coast pans, got ${runPans.length}`);
  const steps = runPans.map((p) => Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]));
  // Strictly monotonic non-increasing deceleration into a near-zero final-frame step (< 0.001 rad, vs 0.0032 cliff at RUN_END)
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i] <= steps[i - 1] + 1e-12, `step ${i} (${steps[i]}) must not jump above step ${i - 1} (${steps[i - 1]})`);
  }
  const lastStep = steps[steps.length - 1];
  const prevStep = steps[steps.length - 2];
  assert.ok(lastStep < 0.0005, `final coast step ${lastStep} must glide smoothly to 0 with no abrupt jerk`);
  assert.ok(prevStep - lastStep < 0.0005, `final-frame deceleration ${prevStep - lastStep} must approach 0 smoothly`);
});

// Mercator's strip of a ball (Tue 22 Dec 2026) is the one sheet that ends: slid up or down it stands where its middle line
// is about to leave the picture (sphere-sheet.js, MERC_SLIDE). A fling at that end ran on for three seconds and a half over
// a picture that stood still, and the page called itself moving: a tap then caught the run and did nothing else.
test('a fling up Mercator\'s strip is over where the strip stands; slantwise it goes on along the strip; Peirce\'s square and Lee\'s triangle have no such end', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const held = (y) => Math.max(-MERC_SLIDE, Math.min(MERC_SLIDE, y));
  // (as the page has it: every slide is held at the end by itself, panPeirce)
  const geom = (chart, chartId) => (pans) => ({ chart, chartId, S: 100, originScale: 100, Rpx: 200, ox: pans.reduce((x, p) => x + p.to[0] - p.from[0], 0), oy: pans.reduce((y, p) => (chart === 'mercator' ? held : (v) => v)(y + p.to[1] - p.from[1]), 0) });
  const fling = (chart, chartId, per) => twoFingerHand(t, { kind: 'S', sphereChart: chart, sphereGeom: geom(chart, chartId) }, per, { clock });
  const up = [[0, -30], [0, -30]], slant = [[12, -30], [12, -30]];
  const free = fling('lee', 5, up), strip = fling('mercator', 6, up), along = fling('mercator', 6, slant), square = fling('peirce', 2, up);
  assert.ok(free.ran > 150 && square.ran === free.ran, `a sheet with no end: ${free.ran} frames of Lee's, ${square.ran} of Peirce's`);
  assert.ok(strip.ran <= 3 && !strip.rig.D.moving() && strip.rig.panEnds === strip.endsAtLift + 1, `the strip at its end: ${strip.ran} frames, and the page is told once`);
  assert.ok(along.ran > 100 && along.run[0] > 2 && Math.abs(along.run[1]) < 1, `slantwise: ${along.ran} frames, ${along.run.map((v) => v.toFixed(2))} of the plane's units`);
  const steps = along.rig.pans.slice(along.underHand).map((p) => p.to[0] - p.from[0]);
  assert.ok(steps.every((x, i) => i === 0 || x <= steps[i - 1] + 1e-12), 'and it slows as any run does, with no jump where it lost its way up');
  const short = fling('mercator', 6, [[0, 5], [0, 5]]);
  assert.ok(short.ran > 60 && Math.abs(short.run[1]) > 0.5, `a slower one, in sight of the middle line: ${short.ran} frames, ${short.run[1].toFixed(2)}`);
});

// His note of Sat 5 Dec 2026, 22:46: "I just tried the two-finger, uh, rotation on the pattern view. It worked, but
// there was no inertia. I don't see inertia", and in the other transcript of it: "the same inertia as with the
// single-fingered scroll". Two fingers that let go while they turn leave the picture turning on, about the place
// their motion left where it was, and it slows as a slide's run does. The clock is the test's own, as above.
const SPIN_MAX_RAD_MS = (2 * Math.PI) / RUN_TAU_MS;
// Exact travel down to the old speed cutoff, independent of frame duration.
const spinRad = (w, reach) => (Math.abs(w) - RUN_END_PX_MS/reach) * RUN_TAU_MS;
/** Two fingers r px either side of (cx, cy), going round it by w rad a frame, counter-clockwise as the screen shows it; grow: px a frame more between each and the middle. */
const goRound = (cx, cy, r, w, grow = 0) => (k, i) => [cx + (r + grow * i) * Math.cos(k * Math.PI + Math.PI + w * i), cy - (r + grow * i) * Math.sin(k * Math.PI + Math.PI + w * i)];
/** One finger still at (px, py), the other going round it at r px, by w rad a frame. */
const goRoundOne = (px, py, r, w) => (k, i) => (k === 0 ? [px, py] : [px + r * Math.cos(w * i), py - r * Math.sin(w * i)]);
const runTurns = (h) => h.rig.turns.slice(h.turnsAtLift);
const reachOf = (x, y) => Math.max(Math.hypot(x, y), Math.hypot(400 - x, y), Math.hypot(x, 400 - y), Math.hypot(400 - x, 400 - y));   // (the rig's frame is 400 px square)

test('two fingers that let go while they turn leave the picture turning on, about the point between them, as fast as they turned', (t) => {
  // 0.1 rad a frame is 0.00625 rad a ms; each finger goes round the point between them at 40 px: 0.25 px a ms
  const a = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1));
  assert.ok(Math.abs(a.turned - 1.2) < 1e-9, `under the hand: ${a.turned} rad`);
  assert.ok(a.ran > 60 && runTurns(a).length > 60, `the turn lasts: ${a.ran} frames`);
  // (the point between them is the middle of the rig's frame, 200 px from its sides: the picture's (0, 0))
  const due = spinRad(0.1 / 16, reachOf(200, 200));
  assert.ok(Math.abs(a.spun - due) < 1e-9, `the run turns ${a.spun} rad, due ${due}`);
  assert.ok(runTurns(a).every((x) => Math.hypot(x.p[0], x.p[1]) < 1e-9 && x.angle > 0), 'every step is about the point between the fingers, the way they went');
  // (its first frame turns as far as a frame under the hand did, less the slowing of one frame)
  assert.ok(Math.abs(runTurns(a)[0].angle - 0.1 * (RUN_TAU_MS / 16) * (1 - Math.exp(-16 / RUN_TAU_MS))) < 1e-9, `first frame of the run: ${runTurns(a)[0].angle}`);
  assert.equal(a.rig.pans.length, a.underHand, 'nothing slides');
  assert.equal(a.rig.zooms.length, a.zoomsAtLift, 'nothing is zoomed');
  assert.equal(a.rig.panEnds, a.endsAtLift + 1, 'the page is told once that the run is over');
  assert.equal(a.rig.D.moving(), false);
  assert.equal(a.rig.taps.length, 0);
  // the other way round
  const b = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, -0.1));
  assert.ok(Math.abs(b.turned + 1.2) < 1e-9 && Math.abs(b.spun + due) < 1e-9 && runTurns(b).every((x) => x.angle < 0), `clockwise: ${b.spun}`);
});

test('a finger that goes round another that stays leaves a turn about the one that stayed; a turn off the middle keeps its place', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  // (the still finger is at 170, 220 on the glass: 160, 200 in the rig's frame, which is the picture's (-0.4, 0))
  const a = twoFingerHand(t, { kind: 'E' }, goRoundOne(170, 220, 80, 0.1), { clock });
  const due = spinRad(0.1 / 16, reachOf(160, 200));
  assert.ok(runTurns(a).length > 60 && Math.abs(a.spun - due) < 1e-9, `the run turns ${a.spun} rad, due ${due}`);
  assert.ok(runTurns(a).every((x) => Math.hypot(x.p[0] + 0.4, x.p[1]) < 1e-9), `about the finger that stayed: ${runTurns(a)[0].p}`);
  assert.equal(a.rig.pans.length, a.underHand, 'and nothing slides, though the point between the fingers went 4 px a frame');
  // (how fast the hand went is the faster finger's speed round that place: 0.02 rad a frame at 80 px is 0.1 px a ms,
  // and leaves a turn; two fingers 40 px from the point between them that turn as fast go 0.05 px a ms, and leave none)
  const slow1 = twoFingerHand(t, { kind: 'E' }, goRoundOne(170, 220, 80, 0.02), { clock });
  assert.ok(runTurns(slow1).length > 20 && Math.abs(slow1.spun - spinRad(0.02 / 16, reachOf(160, 200))) < 1e-9, `one finger round the other, slowly: ${slow1.spun}`);
  const slow2 = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.02), { clock });
  assert.equal(runTurns(slow2).length, 0, 'two fingers round each other at that turn are too slow');
  // two fingers round a place up and to the right of the middle: (300, 120) on the glass is (290, 100) in the frame, the picture's (0.9, 1)
  const b = twoFingerHand(t, { kind: 'E' }, goRound(300, 120, 50, 0.08), { clock });
  assert.ok(runTurns(b).length > 60 && runTurns(b).every((x) => Math.hypot(x.p[0] - 0.9, x.p[1] - 1) < 1e-9), `about its own place: ${runTurns(b)[0].p}`);
  assert.ok(Math.abs(b.spun - spinRad(0.08 / 16, reachOf(290, 100))) < 1e-9);
  // where the picture has no point at that place (the still finger is outside a disc of 150 px), the turn is about
  // the point between the fingers as they let go
  const disc = (x, y) => (Math.hypot(x - 200, y - 200) < 150 ? { z: [(x - 200) / 100, -(y - 200) / 100], p: [(x - 200) / 100, -(y - 200) / 100, 1] } : null);
  const c = twoFingerHand(t, { kind: 'H', toPoint: disc }, goRoundOne(50, 220, 160, 0.05), { clock });
  const mid = [(50 + 50 + 160 * Math.cos(0.6)) / 2 - 10, (220 + 220 - 160 * Math.sin(0.6)) / 2 - 20];
  assert.ok(runTurns(c).length > 30 && runTurns(c).every((x) => Math.hypot(x.p[0] - (mid[0] - 200) / 100, x.p[1] + (mid[1] - 200) / 100) < 1e-9), `outside the disc: ${runTurns(c)[0] && runTurns(c)[0].p}`);
});

test('the turn that runs on: with the second finger up a moment later, with a little parting, on a sphere, and never more than a whole turn', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const due = spinRad(0.1 / 16, reachOf(200, 200));
  const g = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1), { clock, gap: 32 });
  assert.ok(Math.abs(g.spun - due) < 1e-9, `a moment apart: ${g.spun}`);
  // (fingers that part half a px a frame as they turn, as a hand's do: the zoom stays where they left it)
  const p = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1, 0.5), { clock });
  assert.ok(Math.abs(p.spun - due) < 1e-9 && p.rig.zooms.length === p.zoomsAtLift && p.zoomsAtLift >= 12, `with a little parting: ${p.spun}`);
  for (const kind of ['H', 'S']) {
    const h = twoFingerHand(t, { kind }, goRound(210, 220, 40, 0.1), { clock });
    assert.ok(Math.abs(h.spun - due) < 1e-9 && h.rig.pans.length === h.underHand, `${kind}: ${h.spun}`);
  }
  // a wild turn (0.4 rad a frame: four turns a second) is held to a whole turn's worth
  const f = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.4), { clock });
  assert.ok(Math.abs(f.spun - spinRad(SPIN_MAX_RAD_MS, reachOf(200, 200))) < 1e-9 && f.spun < 2 * Math.PI && f.spun > 5.5, `fast: ${f.spun} rad`);
  // the last move, not stepped when the fingers lift, is made then
  const u = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1), { clock, unstepped: true });
  assert.ok(Math.abs(u.turned - 1.2) < 1e-9 && Math.abs(u.spun - due) < 1e-9, `the last move too: ${u.turned}`);
});

test('a turn that is let go stays when the hand rested, went slowly, was a pinch or a slide, or cannot turn; fingers on a turning picture stop it', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const none = (what, per, lift = {}, opts = { kind: 'E' }) => {
    const r = twoFingerHand(t, opts, per, { clock, ...lift });
    assert.equal(r.rig.turns.length, r.turnsAtLift, `${what}: no turn after the hand`);
    return r;
  };
  const still = (what, per, lift, opts) => { const r = none(what, per, lift, opts); assert.equal(r.ran, 0, `${what}: nothing runs on`); assert.equal(r.rig.D.moving(), false, what); return r; };
  still('they rest 100 ms before they go', goRound(210, 220, 40, 0.1), { rest: 100 });
  still('the second lifts 300 ms after the first', goRound(210, 220, 40, 0.1), { gap: 300 });
  // (0.03 rad a frame at 40 px is 1.2 px a frame: 0.075 px a ms, under a run's least)
  still('a slow turn', goRound(210, 220, 40, 0.03));
  still('the touches are taken away (pointercancel)', goRound(210, 220, 40, 0.1), { cancel: true });
  // (the zoom of it goes on, since his note of Sun 6 Dec 2026, 16:09; the little turn is the hand's unsteadiness)
  const pinch = none('a pinch with a little turn in it', goRound(210, 220, 40, 0.01, 5));
  assert.ok(pinch.rig.zooms.length > pinch.zoomsAtLift && pinch.rig.pans.length === pinch.underHand, 'and its zoom goes on, with no slide');
  // (20 px apart, 0.2 rad a frame: each goes 0.125 px a ms round the other, fast enough, but they have no line to turn)
  still('fingers that all but touch', goRound(210, 220, 10, 0.2));
  // where motion is to be reduced nothing runs on: not the turn, and not the slide
  globalThis.window = { matchMedia: (q) => ({ matches: /reduce/.test(q) }), addEventListener() {}, removeEventListener() {} };
  try {
    still('motion is to be reduced: a turn', goRound(210, 220, 40, 0.1));
    still('motion is to be reduced: a slide', [[8, 0], [8, 0]]);
  } finally { delete globalThis.window; }
  const b = still('the diagram of a bad orbifold (kind B)', goRound(210, 220, 40, 0.1), {}, { kind: 'B' });
  assert.equal(b.rig.turns.length, 0);
  const f = still('a frieze, which does not turn', goRound(210, 220, 40, 0.1), {}, { kind: 'E', lockY: true });
  assert.equal(f.rig.turns.length, 0);
  // a slide with a little turn in it leaves a slide's run, straight on
  const s = none('a slide with a little turn', (k, i) => { const p = goRound(210, 220, 40, 0.01)(k, i); return [p[0] + 8 * i, p[1]]; });
  assert.ok(s.ran > 60 && Math.abs(s.run[0] - runPx(0.5) / 100) < 1e-9 && Math.abs(s.run[1]) < 1e-9, `the slide's run: ${s.run}`);
  // a finger comes down on the turning picture: it stops where it is, the page is told, and the finger chooses nothing
  const c = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1), { clock, stopAfter: 5 });
  assert.equal(c.rig.D.moving(), true);
  assert.equal(c.rig.turns.length, c.turnsAtLift + 5);
  const ends = c.rig.panEnds, turns = c.rig.turns.length;
  c.rig.canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 200, target: c.rig.canvas });
  assert.equal(c.rig.panEnds, ends + 1);
  clock.now += 16; c.rig.D.step(clock.now, 16);
  assert.equal(c.rig.turns.length, turns, 'no step of the turn after the finger');
  c.rig.canvas.emit('pointerup', { type: 'pointerup', pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 200, target: c.rig.canvas });
  assert.equal(c.rig.taps.length, 0, 'the finger that caught it chose nothing');
  assert.equal(c.rig.D.moving(), false);
  // D.stop drops it too (another pattern comes up)
  const d = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1), { clock, stopAfter: 5 });
  d.rig.D.stop();
  assert.equal(d.rig.D.moving(), false);
});

// His note of Sun 6 Dec 2026, 16:09: "Right now, the two-fingered rotation now has a nice inertia, but now also give
// a similar kind of nice inertia to zoom and maybe, uh, the zoom plus rotation ... So zoom and-- rotate and zoom out.
// When I release the fingers, it'll contain-- continue rotating and zooming out for a bit." Two fingers that let go
// while they part or close leave the picture growing or shrinking on, about the place their motion left where it
// was; where they turned as well the turn goes on with it, about the same place. The clock is the test's own.
const ZOOM_TAU_MS = 250, ZOOM_MAX_MS = Math.LN2 / ZOOM_TAU_MS;
/** The logarithm of what a zoom that begins at the rate z (a ms) makes of the picture in frames of 16 ms: until nothing within `reach` px of its place goes faster than RUN_END. A run's rate is ZOOM_MAX at the most. */
const zoomLog = (z, reach) => Math.sign(z) * (Math.min(Math.abs(z), ZOOM_MAX_MS) - RUN_END_PX_MS/reach) * ZOOM_TAU_MS;
const runZooms = (h) => h.rig.zooms.slice(h.zoomsAtLift);
const grownLog = (h) => runZooms(h).reduce((a, q) => a + Math.log(q.factor), 0);
const zoomsAbout = (h, x, y) => runZooms(h).every((q) => Math.abs(q.x - x) < 1e-9 && Math.abs(q.y - y) < 1e-9);

test('two fingers that let go while they part leave the picture growing on, about the point between them, at the rate it had', (t) => {
  // (2 px a frame each: 80 px apart to 128; over their last 80 ms, 108 to 128)
  const z0 = Math.log(128 / 108) / 80;
  const a = twoFingerHand(t, { kind: 'E' }, [[-2, 0], [2, 0]]);
  assert.equal(a.zoomsAtLift, 12);
  assert.ok(Math.abs(a.rig.zooms.slice(0, 12).reduce((s, q) => s * q.factor, 1) - 128 / 80) < 1e-9, 'under the hand: what the fingers made');
  assert.ok(a.ran > 30 && runZooms(a).length === a.ran, `the zoom lasts: ${a.ran} frames`);
  const due = zoomLog(z0, reachOf(200, 200));
  assert.ok(Math.abs(grownLog(a) - due) < 1e-9, `the run makes the picture ${Math.exp(grownLog(a))} of its size, due ${Math.exp(due)}`);
  assert.ok(zoomsAbout(a, 200, 200), 'every step is about the point between the fingers');
  // (its first frame grows as a frame under the hand did, less the slowing of one frame)
  assert.ok(Math.abs(Math.log(runZooms(a)[0].factor) - z0 * ZOOM_TAU_MS * (1 - Math.exp(-16 / ZOOM_TAU_MS))) < 1e-12, `first frame of the run: ${runZooms(a)[0].factor}`);
  assert.ok(runZooms(a).every((q, i, all) => q.factor > 1 && (i === 0 || q.factor < all[i - 1].factor)), 'it grows on, each frame by less');
  assert.equal(a.rig.pans.length, a.underHand, 'nothing slides');
  assert.equal(a.rig.turns.length, a.turnsAtLift, 'nothing turns');
  assert.equal(a.rig.panEnds, a.endsAtLift + 1, 'the page is told once that the run is over');
  assert.equal(a.rig.D.moving(), false);
  assert.equal(a.rig.taps.length, 0);
});

test('the zoom that runs on: closing, a hard pinch, a finger that stays, on every kind of picture, and where the picture can grow no more', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  // closing: 156 px apart to 112, 2 px a frame each; over their last 80 ms, 132 to 112
  const c = twoFingerHand(t, { kind: 'E' }, (k, i) => [210 + (k ? 1 : -1) * (80 - 2 * i), 220], { clock });
  const dueC = zoomLog(Math.log(112 / 132) / 80, reachOf(200, 200));
  assert.ok(dueC < 0 && Math.abs(grownLog(c) - dueC) < 1e-9 && runZooms(c).every((q) => q.factor < 1) && zoomsAbout(c, 200, 200), `closing: ${Math.exp(grownLog(c))}, due ${Math.exp(dueC)}`);
  // a hard pinch (5 px a frame each: 150 px apart to 200 in 80 ms) is held to a run's most, which doubles the picture
  const h = twoFingerHand(t, { kind: 'E' }, [[-5, 0], [5, 0]], { clock });
  assert.ok(Math.log(200 / 150) / 80 > ZOOM_MAX_MS && Math.abs(grownLog(h) - zoomLog(ZOOM_MAX_MS, reachOf(200, 200))) < 1e-9 && Math.exp(grownLog(h)) < 2 && Math.exp(grownLog(h)) > 1.9, `hard: ${Math.exp(grownLog(h))}`);
  // one finger leaves the other, which is still: the picture grows on about the finger that stayed (170, 220 on
  // the glass: 160, 200 in the rig's frame), where it stood still under the hand, and nothing slides
  const o = twoFingerHand(t, { kind: 'E' }, [[0, 0], [9, 0]], { clock });
  assert.ok(Math.abs(o.hand[0] - 0.54) < 1e-9, 'under the hand the point between them went as far as it went');
  assert.ok(runZooms(o).length > 20 && zoomsAbout(o, 160, 200), `about the finger that stayed: ${runZooms(o)[0] && [runZooms(o)[0].x, runZooms(o)[0].y]}`);
  assert.ok(Math.abs(grownLog(o) - zoomLog(ZOOM_MAX_MS, reachOf(160, 200))) < 1e-9, `one finger leaves the other: ${Math.exp(grownLog(o))}`);
  assert.equal(o.rig.pans.length, o.underHand, 'and nothing slides, though the point between the fingers went 4.5 px a frame');
  // (how fast the hand went is the faster finger's speed from that place: 1.5 px a frame is 0.094 px a ms, and
  // leaves a zoom; two fingers that part as fast between them go 0.047 px a ms each, and leave none)
  const slow1 = twoFingerHand(t, { kind: 'E' }, [[0, 0], [1.5, 0]], { clock });
  assert.ok(runZooms(slow1).length > 5 && zoomsAbout(slow1, 160, 200), 'one finger leaves the other slowly: a short zoom');
  const slow2 = twoFingerHand(t, { kind: 'E' }, [[-0.75, 0], [0.75, 0]], { clock });
  assert.equal(runZooms(slow2).length, 0, 'two fingers that part at that rate are too slow');
  // the second finger up a moment later, and the last move not stepped when they lift: the same zoom
  const z0 = Math.log(128 / 108) / 80, due = zoomLog(z0, reachOf(200, 200));
  const g = twoFingerHand(t, { kind: 'E' }, [[-2, 0], [2, 0]], { clock, gap: 32 });
  assert.ok(Math.abs(grownLog(g) - due) < 1e-9, `a moment apart: ${Math.exp(grownLog(g))}`);
  const u = twoFingerHand(t, { kind: 'E' }, [[-2, 0], [2, 0]], { clock, unstepped: true });
  assert.ok(u.zoomsAtLift === 12 && Math.abs(grownLog(u) - due) < 1e-9, `the last move too: ${Math.exp(grownLog(u))}`);
  // on the hyperbolic plane and on a sphere, the same; a frieze grows on about a place on its middle line
  for (const kind of ['H', 'S']) {
    const k = twoFingerHand(t, { kind }, [[-2, 0], [2, 0]], { clock });
    assert.ok(Math.abs(grownLog(k) - due) < 1e-9 && k.rig.pans.length === k.underHand && k.rig.turns.length === k.turnsAtLift, `${kind}: ${Math.exp(grownLog(k))}`);
  }
  const f = twoFingerHand(t, { kind: 'E', lockY: true }, (k, i) => [210 + (k ? 1 : -1) * (40 + 2 * i), 150], { clock });
  assert.ok(runZooms(f).length > 20 && zoomsAbout(f, 200, 200) && f.rig.turns.length === 0, `a frieze: about ${runZooms(f)[0] && [runZooms(f)[0].x, runZooms(f)[0].y]}`);
  // where the picture is as large as it gets, the page says so, and the run is over at once: here the picture
  // takes the first three steps of the run and no more
  const m = twoFingerHand(t, { kind: 'E', zoomTakes: (n) => n <= 15 }, [[-2, 0], [2, 0]], { clock });
  assert.equal(runZooms(m).length, 4, 'three steps taken and the one that was not');
  assert.equal(m.rig.D.moving(), false);
  assert.equal(m.rig.panEnds, m.endsAtLift + 1, 'the page is told that it is over');
  // where motion is to be reduced nothing grows on
  globalThis.window = { matchMedia: (q) => ({ matches: /reduce/.test(q) }), addEventListener() {}, removeEventListener() {} };
  try {
    const q = twoFingerHand(t, { kind: 'E' }, [[-2, 0], [2, 0]], { clock });
    assert.ok(q.zoomsAtLift === 12 && runZooms(q).length === 0 && q.ran === 0, 'motion is to be reduced: the zoom stays');
  } finally { delete globalThis.window; }
  // a finger comes down on the growing picture: it stops where it is, and the page is told. A picture that grew
  // fast (the hard pinch's: after 5 frames each finger's place still goes 0.2 px a ms) was caught, and the finger
  // chooses nothing; one that grew slowly (0.1 px a ms, under a caught run's 0.15) is tapped, as a slow slide is
  for (const [what, per, caught] of [['fast', [[-5, 0], [5, 0]], true], ['slowly', [[-2, 0], [2, 0]], false]]) {
    const s = twoFingerHand(t, { kind: 'E' }, per, { clock, stopAfter: 5 });
    assert.equal(s.rig.D.moving(), true);
    assert.equal(runZooms(s).length, 5);
    const ends = s.rig.panEnds, zooms = s.rig.zooms.length;
    s.rig.canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 200, target: s.rig.canvas });
    assert.equal(s.rig.panEnds, ends + 1, `${what}: the page is told`);
    clock.now += 16; s.rig.D.step(clock.now, 16);
    assert.equal(s.rig.zooms.length, zooms, `${what}: no step of the zoom after the finger`);
    s.rig.canvas.emit('pointerup', { type: 'pointerup', pointerId: 7, pointerType: 'touch', clientX: 200, clientY: 200, target: s.rig.canvas });
    assert.equal(s.rig.taps.length, caught ? 0 : 1, caught ? 'the finger that caught it chose nothing' : 'the finger on a picture that hardly grew has tapped');
    assert.equal(s.rig.D.moving(), false);
  }
});

test('a turn and a zoom that are let go together go on together, about one place; a little of either is left out', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  // "rotate and zoom out": 0.06 rad a frame, and each finger 3 px a frame nearer the point between them, from 88 px
  // to 52. Over their last 80 ms the line between them turned 0.3 rad and went from 134 px long to 104
  const a = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 88, 0.06, -3), { clock });
  const dueW = spinRad(0.3 / 80, reachOf(200, 200)), dueZ = zoomLog(Math.log(104 / 134) / 80, reachOf(200, 200));
  assert.ok(runTurns(a).length > 60 && Math.abs(a.spun - dueW) < 1e-9, `it turns on: ${a.spun} rad, due ${dueW}`);
  assert.ok(runZooms(a).length > 20 && Math.abs(grownLog(a) - dueZ) < 1e-9, `and shrinks on: ${Math.exp(grownLog(a))}, due ${Math.exp(dueZ)}`);
  assert.ok(runTurns(a).every((x) => Math.hypot(x.p[0], x.p[1]) < 1e-9) && zoomsAbout(a, 200, 200), 'both about the point between the fingers');
  assert.ok(runZooms(a).length < runTurns(a).length, 'the zoom is over first: it falls off twice as fast');
  assert.equal(a.rig.pans.length, a.underHand, 'nothing slides');
  assert.equal(a.rig.panEnds, a.endsAtLift + 1, 'the page is told once that the run is over');
  assert.equal(a.rig.D.moving(), false);
  // one finger stays and the other goes straight past it: the line between them turns and grows, about the finger
  // that stayed (160, 200 in the rig's frame, the picture's (-0.4, 0)), and both go on about it
  const b = twoFingerHand(t, { kind: 'E' }, [[0, 0], [0, -9]], { clock });
  assert.ok(runTurns(b).length > 30 && runZooms(b).length > 20, `one goes past another that stays: ${runTurns(b).length} turns, ${runZooms(b).length} zooms`);
  assert.ok(runTurns(b).every((x) => Math.hypot(x.p[0] + 0.4, x.p[1]) < 1e-9 && x.angle > 0) && zoomsAbout(b, 160, 200), `both about the finger that stayed: ${runTurns(b)[0].p}; ${[runZooms(b)[0].x, runZooms(b)[0].y]}`);
  assert.equal(b.rig.pans.length, b.underHand, 'and nothing slides');
  // two that go past each other on straight lines: about the point between them
  const c = twoFingerHand(t, { kind: 'E' }, [[0, 6], [0, -6]], { clock });
  const turned = Math.atan2(144, 80) - Math.atan2(84, 80);
  assert.ok(Math.abs(c.spun - spinRad(turned / 80, reachOf(200, 200))) < 1e-9 && runZooms(c).length > 20 && zoomsAbout(c, 200, 200) && runTurns(c).every((x) => Math.hypot(x.p[0], x.p[1]) < 1e-9), `past each other: ${c.spun} rad, about ${runTurns(c)[0].p}`);
  // a turn with a little parting in it (half a px a frame to the turn's 4): the turn alone
  const d = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1, 0.5), { clock });
  assert.ok(runTurns(d).length > 60 && runZooms(d).length === 0, 'a turn with a little parting: no zoom goes on');
  // a pinch with a little turn in it (0.01 rad a frame at 40 px and more, to the pinch's 5 px): the zoom alone
  const e = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.01, 5), { clock });
  assert.ok(runZooms(e).length > 20 && runTurns(e).length === 0, 'a pinch with a little turn: no turn goes on');
  // (in those two the lesser motion was too slow to run on in any case. Here it is fast enough by itself, and is
  // still left out, because it is not half of the other. A turn of 0.1 rad a frame at 40 px and more, each finger
  // 1.6 px a frame further out: over the last 80 ms the fingers went 27.6 px round and 8 px apart, 0.1 px a ms)
  const d2 = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1, 1.6), { clock });
  assert.ok(runTurns(d2).length > 60 && runZooms(d2).length === 0, `a turn with a parting a third as fast: no zoom goes on (${runZooms(d2).length} steps of one)`);
  // (a pinch of 5 px a frame with a turn of 0.02 rad a frame: 25 px apart and 8.75 px round, 0.11 px a ms)
  const e2 = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.02, 5), { clock });
  assert.ok(runZooms(e2).length > 20 && runTurns(e2).length === 0, `a pinch with a turn a third as fast: no turn goes on (${runTurns(e2).length} steps of one)`);
  // (and at more than half, both: 0.06 rad a frame at 60 px and more, each finger 3 px a frame further out: over
  // the last 80 ms, 26.6 px round and 15 px apart)
  const b2 = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 60, 0.06, 3), { clock });
  assert.ok(runTurns(b2).length > 30 && runZooms(b2).length > 10, `a turn with a parting more than half as fast: both go on (${runTurns(b2).length}, ${runZooms(b2).length})`);
  // a frieze does not turn: of fingers that turn and part, the zoom alone goes on
  const f = twoFingerHand(t, { kind: 'E', lockY: true }, goRound(210, 220, 60, 0.05, 3), { clock });
  assert.ok(f.rig.turns.length === 0 && runZooms(f).length > 20, 'a frieze: the zoom, and no turn');
});

// His note of Sun 6 Dec 2026, 16:00, of the rosettes: "still have a rigid locking in the center, but we can rotate
// around that point still". A page that keeps a picture by a point makes of a slide a turn about the point, and has
// to know where the hand is that slides it: D.hand.
test('D.hand: where the hand is that moves the picture, for a page that keeps a picture by a point', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const near = (h, x, y, r, what) => assert.ok(h && Math.abs(h.x - x) < 1e-9 && Math.abs(h.y - y) < 1e-9 && Math.abs(h.r - r) < 1e-9, `${what}: ${h && [h.x, h.y, h.r]}, for ${[x, y, r]}`);
  // before any hand
  const rig0 = makeGestureRig({ kind: 'E' });
  assert.equal(rig0.D.hand(), null);
  // a mouse: where the pointer is, in the picture's frame (the rig's frame begins at 10, 20 on the glass), and where it let go
  {
    const { canvas, D } = makeGestureRig({ kind: 'E' });
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, target: canvas });
    ev('pointerdown', 250, 240); near(D.hand(), 240, 220, 0, 'a mouse, down');
    ev('pointermove', 280, 200); near(D.hand(), 240, 220, 0, 'a mouse, moved, and no frame since: the picture is where it was, and so is the hand that leads it');
    for (let i = 0; i < 12; i++) { clock.now += 16; D.step(clock.now, 16); }
    near(D.hand(), 270, 180, 0, 'a mouse at rest');
    ev('pointerup', 280, 200); near(D.hand(), 270, 180, 0, 'a mouse, let go');
  }
  // a mouse that holds the picture is played out a little behind it too: at every step the hand has gone as far as the
  // picture. So the turns about a point, each made of one step at the place the hand made it, add up to the angle the
  // mouse went round, also where it set out near the point and went away from it fast
  {
    const rig = makeGestureRig({ kind: 'E' }), { canvas, D } = rig;
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, target: canvas });
    const X0 = 30, Y0 = 20, DX = 170, DY = -110, at = (f) => [210 + X0 + DX * f, 220 + Y0 + DY * f];   // (px from the picture's middle, which stands at 210, 220 on the glass)
    ev('pointerdown', ...at(0));
    let told = 0, turn = 0, worst = 0, lag = 0;
    const look = (f) => {
      const h = D.hand(), g = rig.pans.reduce((a, q) => [a[0] + (q.to[0] - q.from[0]) * 100, a[1] - (q.to[1] - q.from[1]) * 100], [0, 0]);
      worst = Math.max(worst, Math.abs(h.x - (200 + X0 + g[0])), Math.abs(h.y - (200 + Y0 + g[1])));
      lag = Math.max(lag, Math.hypot(h.x - (200 + X0 + DX * f), h.y - (200 + Y0 + DY * f)));
      for (; told < rig.pans.length; told++) { const q = rig.pans[told]; turn += rosetteTurn((h.x - 200) / 100, -(h.y - 200) / 100, q.to[0] - q.from[0], q.to[1] - q.from[1], 0, 0.28); }
    };
    for (let i = 1; i <= 20; i++) { clock.now += 16; ev('pointermove', ...at(i / 20)); D.step(clock.now, 16); look(i / 20); }
    for (let i = 0; i < 20; i++) { clock.now += 16; D.step(clock.now, 16); look(1); }
    const round = Math.atan2(90, 200) + Math.atan2(20, 30);
    assert.ok(lag > 2, `on the way the hand is behind the mouse: ${lag} px at the most`);
    assert.ok(worst < 1e-9, `at every step the hand has gone as far as the picture: ${worst} px off at the most`);
    assert.ok(Math.abs(turn - round) < 1e-9, `the turns add up to ${turn}, the mouse went ${round} round`);
  }
  // one finger on the glass is played out through the swipe's filter: the hand is where the picture has got to under
  // it, the finger less what is still to be played of its way. So at every step the hand has gone as far as the
  // picture was told to go, and at the end it is the finger
  {
    const rig = makeGestureRig({ kind: 'E' }), { canvas, D } = rig;
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, target: canvas });
    ev('pointerdown', 200, 300);
    const gone = () => rig.pans.reduce((a, q) => [a[0] + (q.to[0] - q.from[0]) * 100, a[1] - (q.to[1] - q.from[1]) * 100], [0, 0]);
    let worst = 0, lag = 0;
    const look = (fx, fy) => { const h = D.hand(), g = gone(); worst = Math.max(worst, Math.abs(h.x - (190 + g[0])), Math.abs(h.y - (280 + g[1]))); lag = Math.max(lag, Math.hypot(h.x - (fx - 10), h.y - (fy - 20))); };
    // (round a quarter of a circle of 120 px about 200, 180 on the glass, 12 px and more a frame)
    let fx = 200, fy = 300;
    for (let i = 1; i <= 16; i++) { const a = (i * Math.PI) / 32; fx = 200 + 120 * Math.sin(a); fy = 180 + 120 * Math.cos(a); clock.now += 16; ev('pointermove', fx, fy); D.step(clock.now, 16); look(fx, fy); }
    assert.ok(lag > 5, `on the way the hand is behind the finger: ${lag} px at the most`);
    // (the finger rests, and what is left of its way is played out)
    for (let i = 0; i < 60 && D.moving(); i++) { clock.now += 16; D.step(clock.now, 16); look(fx, fy); }
    assert.ok(worst < 1e-9, `at every step the hand has gone as far as the picture: ${worst} px off at the most`);
    near(D.hand(), fx - 10, fy - 20, 0, 'at rest the hand is the finger');
    clock.now += 200;
    ev('pointerup', fx, fy);
    near(D.hand(), fx - 10, fy - 20, 0, 'and where it let go, after');
  }
  // a finger that lets go as it goes leaves a run, and the run is led from where the finger let go: what was still
  // to be played of its way goes into the run, and is not taken off the hand a second time
  {
    const rig = makeGestureRig({ kind: 'E' }), { canvas, D } = rig;
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, target: canvas });
    ev('pointerdown', 150, 300);
    let fx = 150;
    for (let i = 1; i <= 8; i++) { fx = 150 + 14 * i; clock.now += 16; ev('pointermove', fx, 300); D.step(clock.now, 16); }
    const lag = fx - 10 - D.hand().x;
    assert.ok(lag > 3, `under the finger the hand is behind it: ${lag} px`);
    ev('pointerup', fx, 300);
    assert.equal(D.moving(), true, 'the finger let go as it went: the picture runs on');
    near(D.hand(), fx - 10, 280, 0, 'the run is led from where the finger let go');
    clock.now += 16; D.step(clock.now, 16);
    near(D.hand(), fx - 10, 280, 0, 'and stays led from there as it goes');
  }
  // two fingers: the place between them, and half of how far apart they are; the run they leave is led from there
  {
    const h = twoFingerHand(t, { kind: 'E' }, [[8, 0], [8, 0]], { clock, stopAfter: 3 });
    near(h.rig.D.hand(), (170 + 250) / 2 + 96 - 10, 200, 40, 'two fingers, let go while they slide');
    const g = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1), { clock, stopAfter: 3 });
    near(g.rig.D.hand(), 200, 200, 40, 'two fingers, let go while they turn');
  }
  // a wheel: where the pointer is
  {
    const { D } = makeGestureRig({ kind: 'E' });
    D.wheel({ clientX: 330, clientY: 150, deltaMode: 0, deltaX: 0, deltaY: 24, preventDefault() {} });
    near(D.hand(), 320, 130, 0, 'a wheel');
    for (let i = 0; i < 6; i++) { clock.now += 16; D.step(clock.now, 16); }
    near(D.hand(), 320, 130, 0, 'a wheel, as it is played out: the pointer has not moved');
  }
});

// His note of Sat 5 Dec 2026, 23:25: "the pen on an iPad should behave ... largely like the finger". A pen's tip
// trembles on the glass where a finger's touch stands still: its way is how far it is from where it came down.
test('a pen that trembles in its place and lifts has tapped; one that goes away from its place slides the picture', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const hand = (pointerType, way) => {
    const rig = makeGestureRig({ kind: 'E' });
    const ev = (type, x, y) => rig.canvas.emit(type, { type, pointerId: 5, pointerType, clientX: x, clientY: y, target: rig.canvas, button: 0 });
    ev('pointerdown', 210, 220);
    way.forEach(([x, y]) => { clock.now += 8; ev('pointermove', x, y); rig.D.step(clock.now, 8); });
    clock.now += 8;
    const end = way.length ? way[way.length - 1] : [210, 220];
    ev('pointerup', end[0], end[1]);
    for (let i = 0; i < 400 && rig.D.moving(); i++) { clock.now += 16; rig.D.step(clock.now, 16); }
    return rig;
  };
  // (twelve moves of a pixel and a half each, never more than two px from where it came down: a way of 18 px in all)
  const tremble = Array.from({ length: 12 }, (_, i) => [210 + (i % 2 ? 1.5 : 0), 220 + (i % 4 < 2 ? 0 : 1)]);
  const pen = hand('pen', tremble);
  assert.equal(pen.taps.length, 1, 'the pen has tapped');
  assert.ok(Math.abs(pen.taps[0].p[0] - (tremble[11][0] - 10 - 200) / 100) < 1e-9, 'where it was when it lifted');
  assert.equal(pen.pans.length, 0, 'and nothing slid');
  // (a finger that reported the same moves has slid the picture, as before: its way is how far it has gone)
  const finger = hand('touch', tremble);
  assert.equal(finger.taps.length, 0);
  // a pen that goes 30 px away slides the picture, and is no tap
  const slide = hand('pen', Array.from({ length: 10 }, (_, i) => [210 + 3 * (i + 1), 220]));
  assert.equal(slide.taps.length, 0);
  assert.ok(slide.pans.length > 0, 'the pen slides the picture');
  // and one that went away and came back to its place has not tapped: it was 12 px off on its way
  const back = hand('pen', [[216, 220], [222, 220], [216, 220], [210, 220]]);
  assert.equal(back.taps.length, 0);
});

// Sun 6 Dec 2026. A mark of the pair is where it stands after BOTH fingers' moves of a frame. The marks were told
// apart by the clock ("less than 3 ms after the last"); on a busy page the second finger's move comes later than
// that, a half-moved pair was kept, and the run read from it was up to a tenth too fast (one whole run of the browser
// check in six, with ten browsers at work, had a run 12 % long). They are told apart by which finger moved.
test('the pair\'s speed is read from whole frames: the second finger\'s move may come late, first, seldom, or not at all', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const due = runPx(0.5) / 100;
  for (const apart of [2, 5, 11]) {
    const a = twoFingerHand(t, { kind: 'E' }, [[8, 0], [8, 0]], { clock, apart });
    assert.ok(Math.abs(a.run[0] - due) < 1e-9, `the second move ${apart} ms after the first: the run is ${a.run[0]}, due ${due}`);
    assert.ok(Math.abs(a.hand[0] - 0.96) < 1e-9, 'and under the hand the picture went as far as the fingers');
    // (fingers that part a little as they slide: 7 and 9 px a frame, the point between them 8)
    const b = twoFingerHand(t, { kind: 'E' }, [[7, 0], [9, 0]], { clock, apart });
    assert.ok(Math.abs(b.run[0] - due) < 1e-9, `parting a little, ${apart} ms apart: ${b.run[0]}, due ${due}`);
    const c = twoFingerHand(t, { kind: 'E' }, [[7, 0], [9, 0]], { clock, apart, swap: true });
    assert.ok(Math.abs(c.run[0] - due) < 1e-9, `the two in either order, ${apart} ms apart: ${c.run[0]}, due ${due}`);
  }
  // a turn, the second finger's move 5 ms after the first: as fast as the hand turned
  const w = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.1), { clock, apart: 5 });
  assert.ok(Math.abs(w.spun - spinRad(0.1 / 16, reachOf(200, 200))) < 1e-9, `a turn, 5 ms apart: ${w.spun}`);
  // a finger at rest sends no moves: the other's moves are the pair's, the last of them too
  const one = twoFingerHand(t, { kind: 'E' }, goRoundOne(170, 220, 80, 0.1), { clock, quiet: true });
  assert.ok(Math.abs(one.spun - spinRad(0.1 / 16, reachOf(160, 200))) < 1e-9, `one finger round another that sends nothing: ${one.spun}`);
  assert.ok(runTurns(one).every((x) => Math.hypot(x.p[0] + 0.4, x.p[1]) < 1e-9), 'about the finger that stayed');
  const z = twoFingerHand(t, { kind: 'E' }, [[0, 0], [9, 0]], { clock, quiet: true });
  // (a zoom, which goes on about the finger that stayed: 170, 220 on the glass is 160, 200 in the rig's frame)
  assert.ok(z.zoomsAtLift >= 12 && Math.abs(z.hand[0] - 0.54) < 1e-9, 'one finger leaves another that sends nothing: under the hand the zoom was made whole');
  assert.ok(z.rig.zooms.length > z.zoomsAtLift && z.rig.zooms.slice(z.zoomsAtLift).every((q) => Math.abs(q.x - 160) < 1e-9 && Math.abs(q.y - 200) < 1e-9) && z.rig.pans.length === z.underHand && z.rig.turns.length === z.turnsAtLift,
    'and it goes on about the finger that stayed, with no slide and no turn');
  // a finger that moves in every second frame only, twice as far: each mark kept is a true stand of the pair. The
  // point between them goes 4 px in one frame and 12 in the next; the last five frames before they let go are
  // 12, 4, 12, 4, 12: 44 px in 80 ms
  const seldom = twoFingerHand(t, { kind: 'E' }, (k, i) => (k === 0 ? [170 + 8 * i, 220] : [250 + 16 * Math.floor(i / 2), 220]), { clock, quiet: true });
  assert.ok(Math.abs(seldom.run[0] - runPx(44 / 80) / 100) < 1e-9, `a finger that moves seldom: ${seldom.run[0]}, due ${runPx(44 / 80) / 100}`);
  // and where both were moving, a move of one finger alone just before they let go is not read (the other's never came)
  const tail = twoFingerHand(t, { kind: 'E' }, (k, i) => (k === 1 && i === 12 ? [250 + 8 * 11, 220] : [(k ? 250 : 170) + 8 * i, 220]), { clock, quiet: true });
  assert.ok(Math.abs(tail.run[0] - due) < 1e-9, `one finger's last move alone: ${tail.run[0]}, due ${due}`);
  // (nor where one finger had moved alone at the start, two frames, before the other joined it: what counts is
  // whether the other was moving at the end)
  const late = twoFingerHand(t, { kind: 'E' }, (k, i) => (k === 0 ? [170 + 8 * i, 220] : [250 + 8 * Math.max(0, Math.min(i, 11) - 2), 220]), { clock, quiet: true });
  assert.ok(Math.abs(late.run[0] - due) < 1e-9, `a finger that joined late, and the other's last move alone: ${late.run[0]}, due ${due}`);
  // the last move of a finger that goes round one at rest IS read, though it is held back until the pair lets go:
  // after a pause of 60 ms it makes one more move and lifts. The hand was moving as it let go (a tenth of a radian
  // in the 76 ms before), and the turn runs on from that speed; read without that move, the hand had rested 76 ms
  const last = twoFingerHand(t, { kind: 'E' }, goRoundOne(170, 220, 80, 0.1), { clock, quiet: true, pause: [12, 60] });
  assert.ok(runTurns(last).length > 20 && Math.abs(last.spun - spinRad(0.1 / 76, reachOf(160, 200))) < 1e-9, `the last move after a pause: ${last.spun}, due ${spinRad(0.1 / 76, reachOf(160, 200))}`);
});

test('a second finger beside one that slides the picture: what that one\'s way has still to go comes with the next pictures; none of it is lost, and none of it comes at a stroke', (t) => {
  // (until Tue 22 Dec 2026 what the smoothing had still to play was dropped: 32 of 192 px at 16 px a frame, and the picture stayed so far behind the hand. From then to Wed 30 Dec it was made as the second finger came down: a hop of 48 px where the finger went 16)
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  for (const pointerType of ['touch', 'pen']) for (const [px, frames] of [[16, 12], [40, 6], [4, 30], [16, 1]]) for (const lockY of [false, true]) {
    const name = `${pointerType}, ${frames} frames of ${px} px${lockY ? ', a frieze' : ''}`, { canvas, D, pans } = makeGestureRig({ kind: 'E', lockY });
    const ev = (type, pointerId, x, y, by = pointerType) => canvas.emit(type, { type, pointerId, pointerType: by, clientX: x, clientY: y, timeStamp: clock.now, target: canvas });
    const gone = () => pans.reduce((s, p) => [s[0] + 100 * (p.to[0] - p.from[0]), s[1] - 100 * (p.to[1] - p.from[1])], [0, 0]), steps = [];
    const frame = () => { const was = gone(); clock.now += 16; return () => { D.step(clock.now, 16); steps.push(Math.hypot(...gone().map((v, i) => v - was[i]))); }; };
    const down = lockY ? 0 : 0.5;
    let x = 100, y = 180;
    ev('pointerdown', 1, x, y);
    for (let i = 0; i < frames; i++) { const plays = frame(); x += px; y += down * px; ev('pointermove', 1, x, y); plays(); }
    const was = gone(), n = steps.length;
    ev('pointerdown', 2, x + 80, y);
    assert.deepEqual(gone(), was, `${name}: it goes nowhere as the second comes down`);
    for (let i = 0; i < 40; i++) frame()();
    const at = gone();
    assert.ok(Math.abs(at[0] - frames * px) < 1e-6 && Math.abs(at[1] - down * frames * px) < 1e-6, `${name}: the picture has gone (${at.map((v) => v.toFixed(2))}), the finger (${frames * px}, ${down * frames * px})`);
    for (let i = n; i < steps.length; i++) assert.ok(steps[i] <= Math.max(4, 1.5 * steps[i - 1]) + 1e-9, `${name}: ${steps.slice(n - 2, n + 8).map((v) => v.toFixed(1)).join(' ')} px a picture`);
  }
  // (and a finger that comes down on a picture still settling after a flick stops it: nothing is played out under it)
  const { canvas, D, pans } = makeGestureRig({ kind: 'E' });
  const ev = (type, pointerId, x) => canvas.emit(type, { type, pointerId, pointerType: 'touch', clientX: x, clientY: 200, timeStamp: clock.now, target: canvas });
  ev('pointerdown', 1, 100);
  for (let i = 1; i <= 8; i++) { clock.now += 16; ev('pointermove', 1, 100 + 20 * i); D.step(clock.now, 16); }
  ev('pointerup', 1, 260);
  for (let i = 0; i < 3; i++) { clock.now += 16; D.step(clock.now, 16); }
  const n = pans.length;
  ev('pointerdown', 2, 150);
  assert.equal(pans.length, n, 'a new finger alone catches the picture where it is');
});

test('held-drag touch smoothing eliminates 0/20/0/20 cadence oscillation while keeping mouse drag 1:1 and snapping on lift', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);

  // 1. Touch held-drag with 0 / 20 / 0 / 20 out-of-phase pointermove bursts across 16 ms frames
  {
    const rig = makeGestureRig({ kind: 'E' });
    const { canvas, D, pans } = rig;
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, timeStamp: clock.now, target: canvas });
    let px = 200;
    ev('pointerdown', px, 200);
    const frameSteps = [];
    for (let i = 0; i < 24; i++) {
      clock.now += 16;
      if (i % 2 === 0) {
        px += 20;
        ev('pointermove', px, 200);
      }
      const before = pans.length;
      D.step(clock.now, 16);
      let stepDx = 0;
      for (let j = before; j < pans.length; j++) stepDx += (pans[j].to[0] - pans[j].from[0]) * 100;
      frameSteps.push(stepDx);
    }
    // Steady-state frames (last 12 frames) must have 0 zeros and minimal CV (< 0.10) instead of 0/20 oscillation
    const tail = frameSteps.slice(12);
    const mean = tail.reduce((a, b) => a + b, 0) / tail.length;
    const std = Math.sqrt(tail.reduce((a, b) => a + (b - mean) ** 2, 0) / tail.length);
    const cv = std / mean;
    const zeros = tail.filter((s) => s < 0.25).length;
    assert.equal(zeros, 0, `touch cadence smoothing must eliminate zero frames (got ${JSON.stringify(tail)})`);
    assert.ok(cv < 0.10, `touch cadence smoothing must suppress 0/20 oscillation (cv=${cv.toFixed(4)}, tail=${JSON.stringify(tail)})`);

    // Pause > 36 ms + lift snaps remaining delta cleanly with no lost pixels (12 * 20 = 240 px total)
    clock.now += 120;
    D.step(clock.now, 16);
    ev('pointerup', px, 200);
    for (let i = 0; i < 80 && D.moving(); i++) { clock.now += 16; D.step(clock.now, 16); }
    const totalDx = pans.reduce((a, p) => a + (p.to[0] - p.from[0]) * 100, 0);
    assert.ok(Math.abs(totalDx - 240) < 1e-6, `total distance preserved (${totalDx} vs 240)`);
  }

  // 2. Mouse / click-drag smoothing bridges 30 Hz (0/20/0/20) and 48 Hz (10/10/10/0/20) pointer gaps at 60 Hz
  //    without zero-step frames or shutter pops, and conserves 1:1 exact distance on pause or lift (12:11:52 / #8857)
  for (const cadence of ['30hz', '48hz']) {
    const rig = makeGestureRig({ kind: 'E' });
    const { canvas, D, pans } = rig;
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 2, pointerType: 'mouse', button: 0, clientX: x, clientY: y, timeStamp: clock.now, target: canvas });
    let px = 200, expectedPx = 0;
    ev('pointerdown', px, 200);
    const frameSteps = [];
    for (let i = 0; i < 30; i++) {
      clock.now += 16.6667;
      const rawStep = cadence === '30hz'
        ? (i % 2 === 0 ? 20 : 0)
        : (i % 5 === 3 ? 0 : (i % 5 === 4 ? 20 : 10));
      if (rawStep > 0) {
        px += rawStep;
        expectedPx += rawStep;
        ev('pointermove', px, 200);
      }
      const before = pans.length;
      const keep = D.step(clock.now, 16.6667);
      assert.equal(keep, true, `mouse drag (${cadence}) keeps 60 Hz loop active across beat ${i}`);
      let stepDx = 0;
      for (let j = before; j < pans.length; j++) stepDx += (pans[j].to[0] - pans[j].from[0]) * 100;
      frameSteps.push(stepDx);
    }
    const steady = frameSteps.slice(4);
    const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
    const std = Math.sqrt(steady.reduce((a, b) => a + (b - mean) ** 2, 0) / steady.length);
    const cv = std / mean;
    const zeros = steady.filter((s) => s < 0.25).length;
    assert.equal(zeros, 0, `mouse drag (${cadence}) must have 0 zero-step frames at 60 Hz (got ${JSON.stringify(steady.map((v) => +v.toFixed(2)))})`);
    assert.ok(cv < 0.25, `mouse drag (${cadence}) cv=${cv.toFixed(3)} stays well below drag-cadence-jerk 0.75 threshold`);

    // A mouse that has stood before it lets go: what was left of its way is made at once, and nothing runs on.
    // (One that lets go as it moves plays that out first: the test of a mouse's release, below)
    clock.now += 120;
    ev('pointerup', px, 200);
    const totalDx = pans.reduce((a, p) => a + (p.to[0] - p.from[0]) * 100, 0);
    assert.ok(Math.abs(totalDx - expectedPx) < 1e-6, `mouse drag (${cadence}) conserves exact 1:1 total travel (${totalDx} vs ${expectedPx})`);
    assert.equal(D.moving(), false);
  }
});

test('Wed Dec 9 input/UI voice notes: UHP cusp depth 12, orbiflow:ui-noop event, E proj/riemann mouse-wheel center zoom, and Unfold/Catalog CSS contracts', () => {
  // 08:23:34 — 24i UHP upward scroll ceiling raised from 5.5 to 8.5, then to 12 for deep cusp descent + disc switch fence
  assert.equal(CUSP_DEPTH_MAX_UHP, 12);

  // 10:28:54 — orbiflow:ui-noop CustomEvent payload contract for dead/no-op action clicks
  const prevWin = globalThis.window;
  const prevCE = globalThis.CustomEvent;
  const received = [];
  globalThis.CustomEvent = class FakeCustomEvent {
    constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
  };
  globalThis.window = { dispatchEvent: (ev) => { received.push(ev); return true; } };
  try {
    dispatchUiNoop('unf-open', '237', 'unavailable');
    dispatchUiNoop('cut', '2222', 'disabled');
    dispatchUiNoop('go2', '1', 'no-play-path');
    assert.equal(received.length, 3);
    assert.equal(received[0].type, 'orbiflow:ui-noop');
    assert.deepEqual(received[0].detail, { control: 'unf-open', sig: '237', reason: 'unavailable' });
    assert.deepEqual(received[1].detail, { control: 'cut', sig: '2222', reason: 'disabled' });
    assert.deepEqual(received[2].detail, { control: 'go2', sig: '1', reason: 'no-play-path' });
  } finally {
    globalThis.window = prevWin;
    globalThis.CustomEvent = prevCE;
  }

  // Physical mouse wheel on circular Euclidean charts (proj, riemann) zooms about pointer without turning
  for (const euclidChart of ['proj', 'riemann']) {
    const rig = makeGestureRig({ kind: 'E' });
    rig.D.euclidChart = euclidChart;
    const e = { clientX: 290, clientY: 340, deltaMode: 0, deltaX: 0, deltaY: -4.000244140625, wheelDeltaX: 0, wheelDeltaY: 120, timeStamp: 1000, preventDefault() {} };
    assert.equal(rig.D.wheel(e), true);
    for (let i = 1; i <= 30; i++) rig.D.step(1000 + i * 16, 16);
    assert.ok(rig.zooms.length > 0);
    assert.deepEqual([rig.zooms[0].x, rig.zooms[0].y], [280, 320], `mouse wheel on E/${euclidChart} zooms about pointer`);
    assert.equal(rig.turns.length, 0);
  }

  // 10:28:02, 10:56:13, 11:54:54, 12:00:48 — template & CSS contracts
  const tpl = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  assert.ok(!/id="marks-btn"|id="gen-btn"/i.test(tpl), 'no generator toggle button in UI (G shortcut only)');
  assert.match(css, /\.famous-tile\s*\{[^}]*touch-action:\s*pan-y;/, 'catalog tiles allow horizontal swipe gestures on iPad');
  assert.match(css, /\.jscrub::before\s*\{\s*content:\s*"";\s*position:\s*absolute;\s*left:\s*-8px;\s*right:\s*-8px;\s*top:\s*-20px;\s*bottom:\s*-8px;\s*\}/, 'coarse-pointer Unfold scrubber hit halo matches check.mjs spec');
  assert.match(css, /#stage3\[data-guest="unf"\]\s*>\s*#cut/, 'Cut button hidden during Unfold');
});

test('fast swipe release velocities scale proportionally above 3 px/ms across E, H, S and preserve stability', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);

  const measureTouchSwipe = (kind, stepsPx, dtStep = 16) => {
    const rig = makeGestureRig({ kind });
    const { canvas, D, pans } = rig;
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, timeStamp: clock.now, target: canvas });
    let px = 200;
    ev('pointerdown', px, 200);
    for (const dx of stepsPx) {
      clock.now += dtStep;
      px += dx;
      ev('pointermove', px, 200);
      D.step(clock.now, dtStep);
    }
    clock.now += dtStep;
    ev('pointerup', px, 200);
    const afterIdx = pans.length;
    for (let i = 0; i < 400 && D.moving(); i++) {
      clock.now += 16;
      D.step(clock.now, 16);
    }
    const coastPans = pans.slice(afterIdx);
    const totalCoast = coastPans.reduce((s, p) => {
      const dx = p.to[0] - p.from[0];
      const dy = p.to[1] - p.from[1];
      assert.ok(Number.isFinite(dx) && Number.isFinite(dy));
      return s + Math.hypot(dx, dy);
    }, 0);
    return { totalCoast, frames: coastPans.length };
  };

  // Constant fast swipes: 3 px/ms (48 px/16ms), 6 px/ms (96 px/16ms), 10 px/ms (160 px/16ms)
  const r3 = measureTouchSwipe('E', [48, 48, 48, 48, 48]);
  const r6 = measureTouchSwipe('E', [96, 96, 96, 96, 96]);
  const r10 = measureTouchSwipe('E', [160, 160, 160, 160, 160]);
  assert.ok(r6.totalCoast > r3.totalCoast * 1.5, `6 px/ms coast (${r6.totalCoast.toFixed(2)}) must scale well above 3 px/ms (${r3.totalCoast.toFixed(2)})`);
  assert.ok(r10.totalCoast > r6.totalCoast * 1.4, `10 px/ms coast (${r10.totalCoast.toFixed(2)}) must scale well above 6 px/ms (${r6.totalCoast.toFixed(2)})`);

  // Accelerating whip flick (slow start + fast tail) incorporates peak release speed vs constant slow drag
  const slowStart = measureTouchSwipe('E', [4, 4, 4, 4, 4]);
  const accelWhip = measureTouchSwipe('E', [4, 4, 4, 4, 96, 96]);
  assert.ok(accelWhip.totalCoast > slowStart.totalCoast * 4, `accelerating whip (${accelWhip.totalCoast.toFixed(2)}) must reflect fast tail`);

  // Fast swipes in H and S remain finite and numerically stable
  for (const kind of ['H', 'S']) {
    const fast = measureTouchSwipe(kind, [140, 140, 140, 140, 140]);
    assert.ok(Number.isFinite(fast.totalCoast) && fast.totalCoast > 0 && fast.frames > 20, `${kind} fast swipe stable`);
  }
});

test('stepped and intermittent M5 wheel-burst / notch pan streams glide monotonically at 60 Hz without cadence jerks or tail snaps', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);

  const countSignFlips = (steps) => {
    let flips = 0, prevDir = 0;
    for (let i = 1; i < steps.length; i++) {
      const diff = steps[i] - steps[i - 1];
      const dir = diff > 1.5 ? 1 : (diff < -1.5 ? -1 : 0);
      if (dir !== 0) {
        if (prevDir !== 0 && dir !== prevDir) flips += 1;
        prevDir = dir;
      }
    }
    return flips;
  };

  // 1. 60 Hz M5 wheel-burst (16.67 ms events alternating dy=-140/-220, steady horizontal dx)
  {
    const { D, pans } = makeGestureRig({ kind: 'E', scaleE: 100 });
    const frameSteps = [];
    let nextEv = clock.now;
    let i = 0;
    for (let f = 0; f < 40; f++) {
      while (i < 24 && nextEv <= clock.now + 0.01) {
        D.wheel({
          clientX: 250, clientY: 200,
          deltaX: 50, deltaY: (i & 1) ? -140 : -220, deltaMode: 0,
          timeStamp: nextEv, preventDefault: () => {},
        });
        nextEv += 16.6667;
        i++;
      }
      const p0 = pans.length;
      D.step(clock.now, 16.6667);
      const stepPx = pans.slice(p0).reduce((s, p) => s + Math.hypot((p.to[0] - p.from[0]) * 100, (p.to[1] - p.from[1]) * 100), 0);
      frameSteps.push(stepPx);
      clock.now += 16.6667;
    }
    const steady = frameSteps.slice(6, 22);
    const zeros = steady.filter((s) => s < 0.25).length;
    const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
    const cv = Math.sqrt(steady.reduce((a, b) => a + (b - mean) ** 2, 0) / steady.length) / mean;
    assert.equal(zeros, 0, `60Hz wheel-burst steady window has 0 zero frames (${JSON.stringify(steady)})`);
    assert.ok(cv < 0.15, `60Hz wheel-burst cv=${cv.toFixed(3)} stays well below sawtoothStutter threshold (0.65)`);
  }

  // 2. Stepped/intermittent pad pan bursts (33.3 ms and 80 ms gaps stepped at 60 Hz 16.67 ms frames)
  for (const gapMs of [24, 33.3333, 50, 80]) {
    const { D, pans } = makeGestureRig({ kind: 'E', scaleE: 100 });
    const frameSteps = [];
    let nextEv = clock.now;
    const numEvents = Math.ceil(640 / gapMs);
    let sent = 0;
    for (let f = 0; f < 45; f++) {
      while (sent < numEvents && nextEv <= clock.now + 0.01) {
        D.wheel({
          clientX: 250, clientY: 200,
          deltaX: 20, deltaY: -80, deltaMode: 0,
          timeStamp: nextEv, preventDefault: () => {},
        });
        nextEv += gapMs;
        sent++;
      }
      const p0 = pans.length;
      D.step(clock.now, 16.6667);
      const stepPx = pans.slice(p0).reduce((s, p) => s + Math.hypot((p.to[0] - p.from[0]) * 100, (p.to[1] - p.from[1]) * 100), 0);
      frameSteps.push(stepPx);
      clock.now += 16.6667;
    }
    // Check post-warmup window while stream is active (last event around frame 38)
    const active = frameSteps.slice(10, 38);
    const zeros = active.filter((s) => s < 0.25).length;
    const mean = active.reduce((a, b) => a + b, 0) / active.length;
    const cv = Math.sqrt(active.reduce((a, b) => a + (b - mean) ** 2, 0) / active.length) / mean;
    const flips = countSignFlips(active);
    assert.equal(zeros, 0, `gap=${gapMs}ms has 0 zero frames (${JSON.stringify(active.map((x) => +x.toFixed(1)))})`);
    assert.ok(cv < 0.35, `gap=${gapMs}ms cv=${cv.toFixed(3)} stays below wheel-cadence-jerk threshold`);
    assert.equal(flips, 0, `gap=${gapMs}ms has 0 sawtooth signFlips`);

    // Drain tail completely and verify distance conservation + zero abrupt tail-flush snap
    const tail = [];
    for (let f = 0; f < 160 && D.moving(); f++) {
      const p0 = pans.length;
      D.step(clock.now, 16.6667);
      const stepPx = pans.slice(p0).reduce((s, p) => s + Math.hypot((p.to[0] - p.from[0]) * 100, (p.to[1] - p.from[1]) * 100), 0);
      tail.push(stepPx);
      clock.now += 16.6667;
    }
    const lastStep = tail.filter((s) => s > 0).pop() || 0;
    assert.ok(lastStep < 0.05, `gap=${gapMs}ms final drain step (${lastStep.toFixed(5)}) has no tail snap`);
    const totalDist = pans.reduce((s, p) => s + Math.hypot((p.to[0] - p.from[0]) * 100, (p.to[1] - p.from[1]) * 100), 0);
    const expectedDist = numEvents * Math.hypot(20, 80);
    assert.ok(Math.abs(totalDist - expectedDist) < 1e-4, `gap=${gapMs}ms conserves distance (${totalDist.toFixed(4)} vs ${expectedDist.toFixed(4)})`);
  }

  // 3. Stepped trackpad ctrlKey pinch bursts (33.3 ms / 66.7 ms gaps) bridge into smooth C1 zoom glide
  {
    const { D, zooms } = makeGestureRig({ kind: 'E', scaleE: 100 });
    const zSteps = [];
    let nextEv = clock.now;
    for (let f = 0, sent = 0; f < 40; f++) {
      while (sent < 14 && nextEv <= clock.now + 0.01) {
        D.wheel({
          clientX: 250, clientY: 200,
          deltaX: 0, deltaY: -12, deltaMode: 0, ctrlKey: true,
          timeStamp: nextEv, preventDefault: () => {},
        });
        nextEv += 33.3333;
        sent++;
      }
      const z0 = zooms.length;
      D.step(clock.now, 16.6667);
      zSteps.push(zooms.slice(z0).reduce((s, z) => s + Math.abs(Math.log(z.factor)), 0));
      clock.now += 16.6667;
    }
    const activeZ = zSteps.slice(6, 26);
    const meanZ = activeZ.reduce((a, b) => a + b, 0) / activeZ.length;
    const cvZ = Math.sqrt(activeZ.reduce((a, b) => a + (b - meanZ) ** 2, 0) / activeZ.length) / meanZ;
    assert.ok(activeZ.every((z) => z > 1e-3), `stepped pinch has no zero-step frames (${JSON.stringify(activeZ)})`);
    assert.ok(cvZ < 0.30, `stepped pinch cv=${cvZ.toFixed(3)} stays smooth`);
  }
});

// Regression for Fri 11 Dec 2026 12:07:28 voice note ("something broke with my two-fingered navigation with the
// trackpad. It's now zooming in instead of rotating"): telemetry episodes 11166-11195 on M5 Max Chrome 158 showed
// trusted trackpad wheel events arriving with stuck OS altKey=true across tabs/reloads, routing slides to zoom
// (-dy*0.0025) and degrading real trackpad pinch sensitivity 4x.
test('stuck OS modifier flags on trusted trackpad wheel events still pan/rotate and keep pinch at full speed without poisoning wheelKind', () => {
  const play = (D, from, n) => { for (let i = 1; i <= n; i++) D.step(from + i * 16, 16); };

  // 1. Stuck altKey / metaKey / ctrlKey (3:1 trackpad slide) / shiftKey on trusted trackpad slides pan/rotate on S globe and H disc
  for (const kind of ['S', 'H']) {
    for (const stuck of [{ altKey: true }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) {
      const name = Object.keys(stuck)[0];
      const rig = makeGestureRig({ kind });
      let t = 1000;
      for (let i = 0; i < 8; i++, t += 16) {
        const e = {
          isTrusted: true,
          clientX: 210, clientY: 220,
          deltaMode: 0, deltaX: -12, deltaY: 20,
          wheelDeltaX: 36, wheelDeltaY: -60,
          timeStamp: t,
          preventDefault() { this.prevented = true; },
          ...stuck,
        };
        assert.equal(rig.D.wheel(e), true);
        assert.equal(e.prevented, true);
      }
      play(rig.D, t, 40);
      assert.equal(rig.zooms.length, 0, `${kind} stuck ${name}: must not zoom`);
      assert.equal(rig.turns.length, 0, `${kind} stuck ${name}: must not turn`);
      assert.ok(rig.pans.length > 0, `${kind} stuck ${name}: must still pan/rotate`);
      assert.equal(rig.D.wheelKind(), 'pad', `${kind} stuck ${name}: stays classified as pad`);
    }
  }

  // 2. Real Chrome trackpad pinch while altKey is stuck still zooms at full -dy * 0.01 sensitivity and does not poison wheelOf into 'mouse'
  {
    const rig = makeGestureRig({ kind: 'S' });
    let t = 1000;
    for (let i = 0; i < 4; i++, t += 16) {
      const e = {
        isTrusted: true,
        clientX: 210, clientY: 220,
        deltaMode: 0, deltaX: 0, deltaY: -8,
        wheelDeltaX: 0, wheelDeltaY: 120,
        ctrlKey: true, altKey: true,
        timeStamp: t,
        preventDefault() { this.prevented = true; },
      };
      assert.equal(rig.D.wheel(e), true);
    }
    play(rig.D, t, 60);
    const totalPinch = rig.zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(totalPinch - Math.exp(4 * 0.08)) < 1e-3, `pinch with stuck altKey stays at full -dy*0.01 rate (got ${totalPinch.toFixed(4)} vs ${Math.exp(0.32).toFixed(4)})`);
    assert.equal(rig.D.wheelKind(), 'pad', 'trackpad pinch reports kind=pad, not mouse');

    // Immediately following pinch with a trackpad slide (first event 3:1 small, then 40px vertical 'either') still pans and never zooms
    const zoomsAfterPinch = rig.zooms.length;
    t += 300;
    rig.D.wheel({ isTrusted: true, clientX: 210, clientY: 220, deltaMode: 0, deltaX: 0, deltaY: 12, wheelDeltaX: 0, wheelDeltaY: -36, altKey: true, timeStamp: t, preventDefault() {} });
    rig.D.wheel({ isTrusted: true, clientX: 210, clientY: 220, deltaMode: 0, deltaX: 0, deltaY: 40, wheelDeltaX: 0, wheelDeltaY: -120, altKey: true, timeStamp: t + 16, preventDefault() {} });
    play(rig.D, t + 16, 40);
    assert.equal(rig.zooms.length, zoomsAfterPinch, 'vertical trackpad slide after pinch must not zoom');
    assert.ok(rig.pans.length > 0, 'vertical trackpad slide after pinch rotates/pans');
  }

  // 3. Plain mouse wheel with stuck altKey still zooms at full mouse-notch step (WHEEL.zoom = 0.14)
  {
    const rig = makeGestureRig({ kind: 'E' });
    rig.D.wheel({
      isTrusted: true,
      clientX: 210, clientY: 220,
      deltaMode: 0, deltaX: 0, deltaY: -4.000244140625,
      wheelDeltaX: 0, wheelDeltaY: 120,
      altKey: true,
      timeStamp: 1000,
      preventDefault() {},
    });
    play(rig.D, 1000, 80);
    const total = rig.zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - Math.exp(0.14)) < 1e-4, `mouse notch with stuck altKey zooms by e^0.14 (got ${total.toFixed(5)})`);
    assert.equal(rig.D.wheelKind(), 'mouse');
  }
});



// Constant CSS speed, one delayed input delivery, then a return to regular frames.
// Backlog / speed is time in the input filter alone, independent of rendering time.
for (const hz of [60, 120]) {
  for (const kind of ['E', 'H', 'S', 'pinch']) {
    test(`${hz} Hz ${kind}: a single coalesced sample does not put a slide on the mouse filter`, () => {
      const pinch = kind === 'pinch';
      const { D, pans, zooms } = makeGestureRig({ kind: pinch ? 'E' : kind });
      const dt = 1000 / hz;
      let last = 0, made = 0;
      function frame(i) {
        D.step(1000 + i * dt, dt);
        for (const { from, to } of pans) {
          made += kind === 'H' ? 200 * (Math.atanh(to[0]) - Math.atanh(from[0]))
            : (kind === 'S' ? 200 : 100) * (to[0] - from[0]);
        }
        for (const { factor } of zooms) made += Math.log(factor) * 1000;
        pans.length = zooms.length = 0;
      }
      for (let i = 1; i <= hz; i++) {
        const before = made;
        if (i !== 20 && !(hz === 120 && i === 21)) {
          const d = (i - last) * 10;
          D.wheel({ deltaMode: 0, deltaX: pinch ? 0 : -d, deltaY: pinch ? -d / 10 : 0, ctrlKey: pinch,
            clientX: 210, clientY: 220, timeStamp: 1000 + i * dt, preventDefault() {} });
          last = i;
        }
        frame(i);
        if (i >= 20) assert.ok(made - before > 7 && made - before < 11, `frame ${i} moved ${made - before}`);
      }
      const lag = (10 * last - made) * dt / 10;
      assert.ok(lag > 0 && lag < (hz === 60 ? 35 : 42), `${lag} ms in the filter`);
      for (let i = hz + 1; i <= hz * 2; i++) frame(i);
      assert.ok(Math.abs(10 * last - made) < 1e-6, `total travel ${made}`);
    });
  }
}

test('a stepped slide recovers its normal delay smoothly, with no movement after a catch', () => {
  for (const catchIt of [false, true]) {
    const { D, canvas, pans } = makeGestureRig();
    const dt = 1000 / 60;
    let made = 0;
    for (let i = 1; i <= 120; i++) {
      const timeStamp = 1000 + i * dt;
      if (i === 61 && catchIt) canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 210, clientY: 220, timeStamp });
      if (i <= 60 ? i % 2 === 0 : !catchIt) {
        D.wheel({ deltaMode: 0, deltaX: i <= 60 ? -20 : -10, deltaY: 0, clientX: 210, clientY: 220, timeStamp, preventDefault() {} });
      }
      D.step(timeStamp, dt);
      const step = pans.reduce((s, p) => s + 100 * (p.to[0] - p.from[0]), 0);
      made += step;
      pans.length = 0;
      if (i > 60 && catchIt) assert.equal(step, 0);
      else if (i >= 40) assert.ok(step > 9 && step < 13.5, `frame ${i} moved ${step}`);
    }
    if (!catchIt) assert.ok((1200 - made) * dt / 10 < 35);
  }
});

for (const pointerType of ['touch', 'pen']) {
  test(`a resting ${pointerType} starts moving as promptly as a new press`, (t) => {
    let now = 1000;
    t.mock.method(performance, 'now', () => now);
    const { D, canvas, pans } = makeGestureRig();
    const dt = 1000 / 60;
    const send = (type, dx) => canvas.emit(type, { type, pointerType, pointerId: 1, target: canvas,
      clientX: 210 + dx, clientY: 220, timeStamp: now });
    send('pointerdown', 0);
    for (let i = 0; i < 10; i++) D.step(now += dt, dt);
    for (let i = 1; i <= 60; i++) {
      now += dt;
      send('pointermove', i * 10);
      D.step(now, dt);
      if (i === 1) assert.ok(pans[0].to[0] * 100 > 2);
    }
    const moved = pans.reduce((s, p) => s + 100 * (p.to[0] - p.from[0]), 0);
    assert.ok((600 - moved) * dt / 10 < 35);
  });
}


test('spherical projdisc and lambert drags send 3D unit vectors via coordAt, coast cleanly, and mouse-wheel zoom centers', async () => {
  const { sphereChartGeom, unprojectSphere } = await import('../src/sphere-chart.js');
  for (const sphereChart of ['projdisc', 'lambert']) {
    const G = sphereChartGeom(sphereChart, 400, 400);
    const rig = makeGestureRig({
      kind: 'S',
      rect: { left: 0, top: 0, width: 400, height: 400 },
      toPoint: (x, y) => unprojectSphere(G, x, y),
    });
    rig.D.sphereChart = sphereChart;
    const { canvas, D, pans, zooms } = rig;

    // Mouse drag sends 3-component S^2 unit vectors (at.p), not 2D disc z
    canvas.emit('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 200, timeStamp: 10, target: canvas });
    canvas.emit('pointermove', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 240, clientY: 210, timeStamp: 26, target: canvas });
    D.step(26, 16);
    assert.ok(pans.length >= 1, `${sphereChart}: mouse drag produced pan`);
    assert.equal(pans[0].from.length, 3, `${sphereChart}: pan from is 3D unit vector`);
    assert.equal(pans[0].to.length, 3, `${sphereChart}: pan to is 3D unit vector`);
    assert.ok(Math.abs(Math.hypot(...pans[0].to) - 1) < 1e-9, `${sphereChart}: pan to lies on S^2`);

    // Release triggers direct fling coasting
    canvas.emit('pointermove', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 290, clientY: 215, timeStamp: 42, target: canvas });
    D.step(42, 16);
    const beforeCoast = pans.length;
    canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 290, clientY: 215, timeStamp: 42, target: canvas });
    assert.equal(D.moving(), true, `${sphereChart}: fling started inertia`);
    D.step(58, 16);
    assert.ok(pans.length > beforeCoast, `${sphereChart}: inertia stepped`);
    D.stop();

    // Mouse wheel zooms about center (200, 200) even when pointer is off-center
    D.wheel({ clientX: 280, clientY: 140, deltaMode: 0, deltaX: 0, deltaY: -120, wheelDeltaX: 0, wheelDeltaY: 120, ctrlKey: false, timeStamp: 100, preventDefault() {} });
    D.step(116, 16);
    assert.ok(zooms.length >= 1, `${sphereChart}: wheel produced zoom`);
    assert.equal(zooms[0].x, 200, `${sphereChart}: mouse wheel zoom x centered`);
    assert.equal(zooms[0].y, 200, `${sphereChart}: mouse wheel zoom y centered`);
  }
});

test('the last step of a flick vanishes on the plane, a frieze, the disc, the half-plane and the sphere', t => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  for (const opts of [{kind:'E'}, {kind:'E', lockY:true}, {kind:'H'}, {kind:'H', chart:'uhp'}, {kind:'S'}]) {
    for (const dx of [2, 8, 20]) {
      const r = twoFingerHand(t, opts, [[dx,0], [dx,0]], {clock});
      assert.ok(!r.rig.D.moving());
      const tail = r.rig.pans.slice(r.underHand).slice(-8).map(p => Math.hypot(p.to[0]-p.from[0], p.to[1]-p.from[1]));
      assert.equal(tail.length,8);
      for (let i=1; i<tail.length; i++) assert.ok(tail[i] <= tail[i-1] + 1e-10);
      assert.ok(tail.at(-1) <= 0.00001, opts.kind+' ends at '+tail.at(-1));
    }
  }
});

// A pen or finger speeds up over its last few samples. The unsmoothed
// velocity belongs to the whole glide, not the first picture after release.
test('one-pointer glide continues the held acceleration bound and spends the whole throw', t => {
  let now = 1000;
  t.mock.method(globalThis.performance, 'now', () => now);
  for (const pointerType of ['touch', 'pen']) for (const hz of [60, 90, 120]) {
    for (const sign of [1, -1]) for (const queued of [true, false]) {
      const rig = makeGestureRig(), { D, canvas, pans } = rig;
      const dt = 1000 / hz, tag = [pointerType, hz, sign, queued].join('/');
      let x = 210;
      const send = type => canvas.emit(type, { type, pointerType, pointerId: 7, button: 0,
        clientX: x, clientY: 220, timeStamp: now, target: canvas });
      const step = () => {
        const start = pans.length;
        D.step(now, dt);
        return pans.slice(start).reduce((sum, p) => sum + sign * (p.to[0] - p.from[0]) * 100, 0);
      };
      send('pointerdown');
      // Fill the final 35 ms velocity window at a constant speed.
      const burst = Math.floor(35 / dt);
      const moves = [6, 6, 6, 6, ...Array(burst).fill(40)];
      let prev = 0, distance = 0;
      for (const [i, dx] of moves.entries()) {
        now += dt;
        x += sign * dx;
        send('pointermove');
        if (!queued || i !== moves.length - 1) {
          prev = step();
          distance += prev;
        }
      }
      assert.ok(prev > 0 && prev < 25, tag + ' lift during acceleration ' + prev);
      send('pointerup');
      assert.equal(D.panPhase()?.source, pointerType);
      const speed = 40 / dt;
      const lead = Math.min(80 * speed, 24 + 40 * burst - distance);
      const expected = distance + lead + 500 * (speed - 0.02);
      let frames = 0, peak = 0;
      while (D.moving() && frames++ < 600) {
        now += dt;
        const dx = step();
        assert.ok(dx >= 0 && dx <= Math.max(4, prev * 1.5) + 1e-6, tag + ' jumped from ' + prev + ' to ' + dx);
        peak = Math.max(peak, dx);
        prev = dx;
        distance += dx;
      }
      assert.ok(peak > 35, tag + ' reaches release speed');
      assert.ok(!D.moving() && rig.panEnds === 1, tag + ' finished once');
      assert.ok(Math.abs(distance - expected) < 1e-5, tag + ' moved ' + distance + ' of ' + expected);
    }
  }
});

// Until Fri 25 Dec 2026 the whole of what the drag's filter had kept back was made as the mouse let go, with its last move, in one
// frame: 38 px where the hand went 20. It goes on at the drag's own pace now, and the coast sets out from where the pointer was.
test('a mouse that lets go as it moves: no frame goes farther than the hand did, and nothing of its way is lost', t => {
  let now = 1000;
  t.mock.method(globalThis.performance, 'now', () => now);
  // (the plane has 100 px to a unit, the disc and the globe a radius of 200)
  const at = { H: (u, v) => fromDisc(u, v), S: (u, v) => [u, v, Math.sqrt(1 - u * u - v * v)] };
  for (const kind of ['E', 'H', 'S']) for (const dt of [1000 / 60, 1000 / 90]) for (const last of [true, false]) {
    const unit = kind === 'E' ? 100 : 200;
    const { D, canvas, pans } = makeGestureRig({ kind, ...(at[kind] && { toPoint: (x, y) => { const u = (x - 200) / 200, v = -(y - 200) / 200; return { z: [u, v], p: at[kind](u, v) }; } }) });
    const send = (type, x) => canvas.emit(type, { type, pointerId: 1, pointerType: 'mouse', button: 0,
      timeStamp: now, clientX: x, clientY: 220, target: canvas });
    const travel = () => pans.reduce((s, p) => s + (p.to[0] - p.from[0]) * unit, 0);
    let x = 150;
    send('pointerdown', x);
    for (let i = 0; i < 10; i++) {
      now += dt; x += 8;
      send('pointermove', x);
      if (!last || i < 9) D.step(now, dt);                                 // (last: the last move and the lift are of one frame)
    }
    const before = travel(), tag = [kind, dt.toFixed(1), last ? 'in the frame of its last move' : 'a frame later'].join(', ');
    send('pointerup', x);
    assert.equal(travel(), before, tag + ': the lift by itself makes nothing');
    if (last) D.step(now, dt); else D.step(now += dt, dt);
    let was = before, frames = 0;
    for (; D.moving() && frames < 400; frames++) {
      const step = travel() - was;
      was = travel();
      assert.ok(step >= 0 && step <= 8.4, tag + ': frame ' + frames + ' goes ' + step + ' px where the hand went 8');
      if (frames < 3) assert.ok(step > 6.5, tag + ': and it does not falter, ' + step + ' px in frame ' + frames);
      D.step(now += dt, dt);
    }
    // (and the coast is as long as it was: from where the pointer let go, by its speed)
    if (kind === 'E') assert.ok(Math.abs(travel() - 80 - 500 * (8 / dt - 0.02)) < 1e-6, tag + ': it comes to rest at ' + travel() + ' px');
  }
});

test('a released spin and pinch also glide to rest on the plane, disc and sphere', t => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance,'now',()=>clock.now);
  for (const kind of ['E','H','S']) for (const sign of [-1,1]) {
    for (const turn of [true,false]) {
      const h = twoFingerHand(t, {kind}, turn ? goRound(210,220,40,sign*.1) : [[-2*sign,0],[2*sign,0]], {clock});
      const steps = turn ? runTurns(h).map(r=>Math.abs(r.angle)) : runZooms(h).map(r=>Math.abs(Math.log(r.factor)));
      assert.ok(steps.length>8, kind+' has a coast');
      const last = steps.at(-1) * reachOf(200,200);
      assert.ok(last < .001, kind+' final '+(turn?'turn':'zoom')+' at the corner moves '+last+' px');
      assert.ok(steps.every((s,i)=>!i || s<=steps[i-1]+1e-12));
    }
  }
});

// Match 60 and 120 Hz pointer samples to a fixed screen cadence. Tests
// measure the camera step in CSS pixels, including the tangent-space boost.
test('a held finger keeps its speed through missed, uneven and paired deliveries', t => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const patterns = [[1], [1,1,1,1,1,1,0,2], [2,0], [.5,1.5], [1.5,.5], [1,1,0,2,1], [3,0,0]];
  for (const kind of ['E','S','H']) for (const pointerType of ['touch','pen']) {
    for (const hz of [60,120]) for (const pattern of patterns) for (const sign of [-1,1]) {
      const {canvas,D,pans} = makeGestureRig({kind});
      const dt = 1000/hz;
      const send = (type,x) => canvas.emit(type,{ type, button:0, target:canvas, pointerId:1,
        pointerType, timeStamp:now, clientX:210+x, clientY:220 });
      const step = () => {
        D.step(now,dt);
        let distance = 0;
        for (const {from,to} of pans) {
          // Since n-1214-152434 touch and pen route through D.toPoint + coordAt (scale 100 px/unit in makeGestureRig),
          // keeping the grabbed point under the pointer while preserving identical 60/120 Hz cadence smoothing.
          distance += 100 * (to[0] - from[0]);
        }
        pans.length = 0;
        return distance;
      };
      let x=0, made=0, last=0;
      send('pointerdown',x);
      for (let i=0; i<96; i++) {
        const count = pattern[i%pattern.length];
        now+=dt;
        x+=sign*8*count;
        if(count) send('pointermove',x);
        const amount = step();
        made+=amount;
        if(i>=40) {
          const label = [kind,pointerType,hz,pattern,i,amount,last].join(' ');
          assert.ok(Math.abs(amount-last)<1.2, label);
          assert.ok(Math.abs(amount-sign*8)<1.2, label);
        }
        last=amount;
      }
      now+=120;
      made+=step();
      send('pointerup', x);
      for(let j=0;j<160;j++) { now+=dt; made+=step(); }
      assert.ok(Math.abs(made-x)<1e-6, kind+' '+pointerType+' '+hz+' '+pattern+' '+made+' vs '+x);
    }
  }
});

// The smear of a moving picture goes by its step, so steps that fall by jolts give the sharpness back by jolts: the browser's check of a drag's end (tools/check/quality, "a drag that slows to a stand") was over its bound from
// Tue 29 Dec 2026 on, when the Jets had got finer streams. The steps were 1, 0.89, 0.43, 0.34, 0.14 of the finger's pace.
test('a picture slows evenly to a stand under a finger that stops, brakes or lifts, turns round with one that goes back, and keeps its pace after a late frame', t => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  // How far the picture goes in each frame, in parts of the finger's `pace`, px, where that goes `way` of its pace. late: this frame lasts two; lifts: the finger is up from this frame on; says: it tells where it is while it stands, too
  const steps = (way, { kind = 'E', pointerType = 'touch', hz = 60, pace = 4, late = -1, lifts = -1, says = false } = {}) => {
    const { canvas, D, pans } = makeGestureRig({ kind }), out = [];
    let x = 0;
    const send = (type) => canvas.emit(type, { type, button: 0, target: canvas, pointerId: 1, pointerType, timeStamp: now, clientX: 210 + x, clientY: 220 });
    send('pointerdown');
    way.forEach((part, i) => {
      const dt = (i === late ? 2000 : 1000) / hz;
      x += pace * part * (i === late ? 2 : 1);
      if (lifts < 0 || i <= lifts) { if (part || says) send('pointermove'); if (i === lifts) send('pointerup'); }
      now += dt;
      D.step(now, dt);
      out.push(pans.reduce((s, { from, to }) => s + 100 * (to[0] - from[0]), 0) / pace);
      pans.length = 0;
    });
    return out;
  };
  const goes = Array(30).fill(1), stands = Array(40).fill(0), said = (s) => s.map((v) => v.toFixed(2)).join(' '), sum = (s) => s.reduce((a, b) => a + b, 0);
  // (the largest fall from one frame to the next; before, at 60 pictures a second, it was 0.46, 0.40, 0.39 and 0.37)
  for (const [name, brakes, more, most60, most120] of [['stops dead', [], {}, 0.35, 0.21], ['brakes in one frame', [0.5], {}, 0.3, 0.2], ['brakes in three', [0.75, 0.5, 0.25], {}, 0.29, 0.2], ['brakes and lifts', [0.75, 0.5, 0.25, 0.08], { lifts: 33 }, 0.28, 0.2]]) {
    for (const kind of ['E', 'S', 'H']) for (const pointerType of ['touch', 'pen']) for (const hz of [60, 120]) for (const pace of [1, 4, 30]) for (const says of [false, true]) {
      if (more.lifts && pace > 1) continue;                                                       // (thrown faster it would run on)
      const way = [...goes, ...brakes, ...stands], all = steps(way, { kind, pointerType, hz, pace, says, ...more }), got = all.slice(29), falls = got.slice(1).map((v, i) => got[i] - v);
      const label = `${name}, ${kind}, ${pointerType}, ${hz} Hz, ${pace} px a frame: ${said(got.slice(0, 12))}`;
      assert.ok(Math.max(...falls) <= (hz === 60 ? most60 : most120), label);
      assert.ok(Math.min(...falls) > -0.005, 'never faster again: ' + label);
      assert.ok(Math.abs(sum(all) - sum(way)) < 1e-6, 'all of the way is made: ' + label);
    }
  }
  // (one that goes back is followed at once: half its pace in the first frame and none in the second is what the two filters alone give)
  const back = steps([...goes, ...goes.map((v) => -v)]).slice(29, 33);
  assert.ok(Math.abs(back[1] - 0.5) < 0.01 && Math.abs(back[2]) < 0.01 && back[3] < -0.35, 'back: ' + said(back));
  // (a frame twice as long goes twice as far, and the next one is not held to that. Slowly, where no bound on a step hides it)
  for (const hz of [60, 120]) {
    const after = steps(Array(60).fill(1), { hz, pace: 1, late: 30 }).slice(31);
    assert.ok(Math.min(...after) > 0.8 && Math.max(...after) < 1.06, `after a late frame at ${hz} Hz: ${said(after.slice(0, 10))}`);
  }
});

test('Safari trackpad two-finger twist and pinch release inertia matches iPad across E, H, S, lockY, B, seams, catch, and rest (n-1214-141808)', (t) => {
  let now = 2000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const DEG = Math.PI / 180;

  // 1. Pure twist CW & CCW across E, H, S: coasts smoothly with C2 tail around off-center pointer, matches RUN_TAU=500ms
  for (const kind of ['E', 'H', 'S']) {
    for (const sign of [1, -1]) {
      const rig = makeGestureRig({
        kind,
        toPoint: (x, y) => ({ z: [0, 0], p: [x, y, 1] }),
      });
      const { D, turns, zooms } = rig;
      const px = 260, py = 270; // local (250, 250) — off-center from (200, 200)
      D.gesture({ type: 'gesturestart', clientX: px, clientY: py, timeStamp: now, preventDefault() {} });
      for (let i = 1; i <= 6; i++) {
        now += 16;
        D.gesture({ type: 'gesturechange', clientX: px, clientY: py, scale: 1, rotation: sign * i * 4, timeStamp: now, preventDefault() {} });
        D.step(now, 16);
      }
      const turnsUnderHand = turns.length;
      const underHandRad = turns.reduce((s, r) => s + r.angle, 0);
      assert.ok(Math.abs(underHandRad + sign * 24 * DEG) < 1e-6, `${kind} ${sign}: exact 24 deg under hand`);
      now += 16;
      // gestureend with clientX=0, clientY=0 (Safari edge case) must preserve off-center anchor (250, 250)
      D.gesture({ type: 'gestureend', clientX: 0, clientY: 0, scale: 1, rotation: sign * 24, timeStamp: now, preventDefault() {} });
      assert.equal(D.hasHand(), false, `${kind} ${sign}: hand released`);
      assert.equal(D.isAutonomous(), true, `${kind} ${sign}: autonomous spin inertia running`);
      assert.equal(rig.panEnds, 0, `${kind} ${sign}: onPanEnd waits until coast finishes`);
      const coastAngles = [];
      for (let i = 0; i < 400 && D.moving(); i++) {
        now += 16;
        const n0 = turns.length;
        D.step(now, 16);
        for (let j = n0; j < turns.length; j++) {
          assert.equal(turns[j].p[0], 250, `${kind}: off-center anchor x preserved`);
          assert.equal(turns[j].p[1], 250, `${kind}: off-center anchor y preserved`);
          coastAngles.push(turns[j].angle);
        }
      }
      assert.equal(D.moving(), false, `${kind} ${sign}: coast settles cleanly`);
      assert.equal(rig.panEnds, 1, `${kind} ${sign}: single onPanEnd after coast`);
      assert.equal(zooms.length, 0, `${kind} ${sign}: no spurious zoom`);
      assert.ok(coastAngles.length > 12, `${kind} ${sign}: multi-frame coast (${coastAngles.length})`);
      const coastTotal = coastAngles.reduce((s, a) => s + a, 0);
      const wantTotal = -sign * ((4 * DEG) / 16) * 500; // w * RUN_TAU ≈ 2.18 rad
      assert.ok(Math.sign(coastTotal) === -sign && Math.abs(coastTotal - wantTotal) < 0.15, `${kind} ${sign}: coast=${coastTotal.toFixed(3)} want≈${wantTotal.toFixed(3)}`);
      const mags = coastAngles.map((a) => Math.abs(a));
      assert.ok(mags.every((m, i) => i === 0 || m <= mags[i - 1] + 1e-12), `${kind} ${sign}: monotonic decay`);
      assert.ok(mags.at(-1) * 400 < 0.002, `${kind} ${sign}: C2 vanishing final step`);
      assert.ok(turns.length > turnsUnderHand);
    }
  }

  // 2. Pure pinch in & out across E, H, S + frieze lockY (zoom inertia without spin, centered vertically on lockY)
  for (const [kind, lockY] of [['E', false], ['H', false], ['S', false], ['E', true]]) {
    for (const sign of [1, -1]) {
      const rig = makeGestureRig({ kind, lockY });
      const { D, zooms, turns } = rig;
      const px = 260, py = 140; // local (250, 120)
      D.gesture({ type: 'gesturestart', clientX: px, clientY: py, timeStamp: now, preventDefault() {} });
      for (let i = 1; i <= 6; i++) {
        now += 16;
        D.gesture({ type: 'gesturechange', clientX: px, clientY: py, scale: Math.exp(sign * i * 0.032), rotation: lockY ? i * 5 : 0, timeStamp: now, preventDefault() {} });
        D.step(now, 16);
      }
      const zoomCountBefore = zooms.length;
      now += 16;
      D.gesture({ type: 'gestureend', clientX: px, clientY: py, timeStamp: now, preventDefault() {} });
      assert.equal(D.isAutonomous(), true, `${kind} lockY=${lockY} ${sign}: zoom coast running`);
      const coastLogs = [];
      for (let i = 0; i < 300 && D.moving(); i++) {
        now += 16;
        const n0 = zooms.length;
        D.step(now, 16);
        for (let j = n0; j < zooms.length; j++) {
          assert.equal(zooms[j].x, 250);
          assert.equal(zooms[j].y, lockY ? 200 : 120);
          coastLogs.push(Math.log(zooms[j].factor));
        }
      }
      assert.equal(turns.length, 0, `${kind} lockY=${lockY}: no spin on pure pinch / lockY`);
      assert.ok(coastLogs.length > 8, `${kind} lockY=${lockY}: multi-frame zoom coast`);
      const coastTotal = coastLogs.reduce((s, v) => s + v, 0);
      const wantTotal = sign * (0.032 / 16) * 250; // z * ZOOM_RUN_TAU = ±0.5
      assert.ok(Math.sign(coastTotal) === sign && Math.abs(coastTotal - wantTotal) < 0.08, `${kind} lockY=${lockY}: zoom coast=${coastTotal.toFixed(3)} want≈${wantTotal.toFixed(3)}`);
      assert.equal(rig.panEnds, 1, `${kind} lockY=${lockY}: single onPanEnd`);
      assert.ok(zooms.length > zoomCountBefore);
    }
  }

  // 3. Simultaneous twist + pinch (including overlapping Safari runs across a seam): both coast together
  {
    const { D, turns, zooms } = makeGestureRig({ kind: 'H' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    now += 16; D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.04, rotation: 0, timeStamp: now, preventDefault() {} }); D.step(now, 16);
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} }); // overlapping second run
    for (let i = 1; i <= 5; i++) {
      now += 16;
      D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.04 * Math.exp(i * 0.035), rotation: i * 3, timeStamp: now, preventDefault() {} });
      D.step(now, 16);
    }
    now += 16; D.gesture({ type: 'gestureend', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} }); // first run ends (runs: 2 -> 1)
    assert.equal(D.hasHand(), true, 'still holding after first of overlapping runs ends');
    now += 16; D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.04 * Math.exp(6 * 0.035), rotation: 18, timeStamp: now, preventDefault() {} }); D.step(now, 16);
    const t0 = turns.length, z0 = zooms.length;
    now += 16; D.gesture({ type: 'gestureend', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} }); // second run ends (runs: 1 -> 0)
    assert.equal(D.isAutonomous(), true, 'both axes launch inertia at final gestureend');
    for (let i = 0; i < 400 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(turns.length > t0 + 8 && zooms.length > z0 + 6, `simultaneous coast: turns=${turns.length - t0}, zooms=${zooms.length - z0}`);
  }

  // 4. Rest before lift, B kind, pointerleave/blur: NO inertia
  {
    const rig = makeGestureRig({ kind: 'H' });
    const { D, turns } = rig;
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    for (let i = 1; i <= 5; i++) {
      now += 16;
      D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1, rotation: i * 4, timeStamp: now, preventDefault() {} });
      D.step(now, 16);
    }
    now += 80; // fingers rest 80 ms before lifting
    const nBefore = turns.length;
    D.gesture({ type: 'gestureend', clientX: 210, clientY: 220, scale: 1, rotation: 20, timeStamp: now, preventDefault() {} });
    assert.equal(D.isAutonomous(), false, 'rested gesture launches no inertia');
    for (let i = 0; i < 20; i++) { now += 16; D.step(now, 16); }
    assert.equal(turns.length, nBefore, 'zero extra turns after rested release');
    assert.equal(rig.panEnds, 1);
  }
  {
    const { canvas, D, turns } = makeGestureRig({ kind: 'H' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    for (let i = 1; i <= 4; i++) {
      now += 16;
      D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1, rotation: i * 5, timeStamp: now, preventDefault() {} });
      D.step(now, 16);
    }
    const nBefore = turns.length;
    canvas.emit('pointerleave', { type: 'pointerleave' });
    assert.equal(D.isAutonomous(), false, 'pointerleave ends gesture without inertia');
    for (let i = 0; i < 20; i++) { now += 16; D.step(now, 16); }
    assert.equal(turns.length, nBefore);
  }
  {
    const { D, zooms } = makeGestureRig({ kind: 'B' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    for (let i = 1; i <= 5; i++) {
      now += 16;
      D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: Math.exp(i * 0.04), rotation: i * 5, timeStamp: now, preventDefault() {} });
      D.step(now, 16);
    }
    now += 16;
    D.gesture({ type: 'gestureend', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    assert.equal(D.isAutonomous(), false, 'B kind launches no gesture inertia');
    for (let i = 0; i < 40; i++) { now += 16; D.step(now, 16); }
    assert.ok(Math.abs(zooms.reduce((p, z) => p * z.factor, 1) - Math.exp(0.2)) < 1e-3);
  }

  // 5. Catching an active gesture inertia run via gesturestart or pointerdown stops it immediately
  for (const catchBy of ['gesturestart', 'pointerdown']) {
    const rig = makeGestureRig({ kind: 'H' });
    const { canvas, D, turns } = rig;
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    for (let i = 1; i <= 5; i++) {
      now += 16;
      D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1, rotation: i * 5, timeStamp: now, preventDefault() {} });
      D.step(now, 16);
    }
    now += 16; D.gesture({ type: 'gestureend', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    now += 16; D.step(now, 16);
    assert.equal(D.isAutonomous(), true, `${catchBy}: coasting before catch`);
    const nAtCatch = turns.length;
    if (catchBy === 'gesturestart') {
      D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: now, preventDefault() {} });
    } else {
      canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 210, clientY: 220, timeStamp: now, target: canvas });
    }
    assert.equal(D.isAutonomous(), false, `${catchBy}: stopped immediately`);
    assert.equal(rig.panEnds, 1, `${catchBy}: settled via onPanEnd`);
    for (let i = 0; i < 10; i++) { now += 16; D.step(now, 16); }
    assert.equal(turns.length, nAtCatch, `${catchBy}: zero drift after catch`);
  }
});

test('n-1214-152434: pen and finger keep the exact grabbed point under them as the mouse does across Disc, Klein, UHP, Sphere, and Flat charts', async (t) => {
  let now = 5000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const { makeModel, pan, settle } = await import('../src/model.js');
  const { chartGeom, unproject, project } = await import('../src/chart.js');
  const { sphereChartGeom, unprojectSphere, projectSphere } = await import('../src/sphere-chart.js');
  const { euclidChartGeom, unprojectEuclid, projectEuclid } = await import('../src/euclid-chart.js');
  const { inv, apply, mul } = await import('../src/hyp.js');

  const W = 600, H = 600, rect = { left: 0, top: 0, width: W, height: H };
  const runDrag = (kind, chart, sig, pointerType, startXY, endXY) => {
    const m = makeModel(sig);
    let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const G = kind === 'H' ? chartGeom(chart, W, H, 0, 1)
      : kind === 'S' ? sphereChartGeom(chart, W, H, 1)
      : euclidChartGeom(chart, W, H, 1, 100);
    const toPt = (x, y) => (kind === 'H' ? unproject(G, x, y) : kind === 'S' ? unprojectSphere(G, x, y) : chart === 'plane' ? { z: [(x - W / 2) / 100, -(y - H / 2) / 100], p: [(x - W / 2) / 100, -(y - H / 2) / 100, 1] } : unprojectEuclid(G, x, y));
    const toScr = (p) => (kind === 'H' ? project(G, p) : kind === 'S' ? projectSphere(G, p) : chart === 'plane' ? [W / 2 + p[0] * 100, H / 2 - p[1] * 100] : projectEuclid(G, p));
    const canvas = makeMockCanvas();
    const D = { kind, chart: kind === 'H' ? chart : 'disc', sphereChart: kind === 'S' ? chart : 'globe', euclidChart: kind === 'E' ? chart : 'plane', scaleE: 100, lockY: false, toPoint: toPt };
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx || 280, getCx: () => W / 2, getCy: () => H / 2,
      geom: () => G, sphereGeom: () => G, euclidGeom: () => G, scaleAt: () => 100,
    }, {
      onPan: (from, to) => {
        if (kind === 'H' && chart === 'uhp') {
          const s = to[1] / from[1], dx = to[0] - s * from[0];
          const M = [s, 0, dx, 0, 1, 0, 0, 0, 1]; // track UHP (x, y) affine map
          gone = [s * gone[0], s * gone[1], s * gone[2] + dx, gone[3], gone[4], gone[5], gone[6], gone[7], gone[8]];
          return;
        }
        const prevView = m.st.view.slice();
        pan(m, from, to);
        if (kind === 'H') {
          const S = mul(m.st.view, inv(prevView));
          gone = mul(S, gone);
        }
      },
      onPanEnd: () => settle(m),
    });

    const p0 = toPt(startXY[0], startXY[1]);
    assert.ok(p0, `${kind}/${chart}: start point inside chart`);
    const v0 = m.st.view.slice();
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 1, pointerType, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
    ev('pointerdown', startXY[0], startXY[1]);
    const steps = 20;
    for (let i = 1; i <= steps; i++) {
      now += 16;
      const u = i / steps;
      const x = startXY[0] + (endXY[0] - startXY[0]) * u;
      const y = startXY[1] + (endXY[1] - startXY[1]) * u;
      ev('pointermove', x, y);
      D.step(now, 16);
    }
    // Hold 300 ms so smoother finishes cleanly without fling inertia
    for (let i = 0; i < 25; i++) { now += 16; D.step(now, 16); }
    ev('pointerup', endXY[0], endXY[1]);
    for (let i = 0; i < 10 && D.moving(); i++) { now += 16; D.step(now, 16); }

    if (kind === 'H' && chart === 'uhp') {
      const f0 = [(startXY[0] - G.cx) / G.S, (G.y0 - startXY[1]) / G.S];
      const f1 = [gone[0] * f0[0] + gone[2], gone[0] * f0[1]];
      const scr = [G.cx + f1[0] * G.S, G.y0 - f1[1] * G.S];
      return Math.hypot(scr[0] - endXY[0], scr[1] - endXY[1]);
    }
    if (kind === 'H') {
      const pAfter = apply(gone, p0.p);
      const scr = toScr(pAfter);
      return Math.hypot(scr[0] - endXY[0], scr[1] - endXY[1]);
    }
    if (kind === 'S') {
      const pAfter = apply(mul(m.st.view, [v0[0], v0[3], v0[6], v0[1], v0[4], v0[7], v0[2], v0[5], v0[8]]), p0.p);
      const scr = toScr(pAfter);
      return Math.hypot(scr[0] - endXY[0], scr[1] - endXY[1]);
    }
    const dM = mul(m.st.view, [v0[0], v0[3], -(v0[0] * v0[2] + v0[3] * v0[5]), v0[1], v0[4], -(v0[1] * v0[2] + v0[4] * v0[5]), 0, 0, 1]);
    const pAfter = apply(dM, p0.p);
    const scr = toScr(pAfter);
    return Math.hypot(scr[0] - endXY[0], scr[1] - endXY[1]);
  };

  const cases = [
    ['H', 'disc', '552', [356, 300], [520, 300]],     // c+0.2R -> c+0.8R (exact repro geometry: was 66.3 px slip!)
    ['H', 'klein', '552', [356, 300], [520, 300]],    // Klein disc (was 66.3 px slip!)
    ['H', 'uhp', '552', [300, 412], [300, 188]],      // UHP vertical drag (was 163 px overshoot!)
    ['H', 'uhp', '552', [220, 320], [420, 260]],      // UHP diagonal drag
    ['S', 'globe', '532', [330, 310], [450, 240]],    // Sphere globe
    ['S', 'stereo', '532', [330, 310], [450, 240]],   // Sphere stereographic
    ['S', 'projdisc', '*532', [330, 310], [450, 240]],// Sphere projective disc
    ['S', 'lambert', '532', [330, 310], [450, 240]],  // Sphere Lambert
    ['E', 'plane', '2222', [240, 330], [440, 210]],   // Flat wallpaper
  ];
  for (const [kind, chart, sig, fromXY, toXY] of cases) {
    for (const ptr of ['mouse', 'pen', 'touch']) {
      const slipPx = runDrag(kind, chart, sig, ptr, fromXY, toXY);
      assert.ok(slipPx < 0.05, `${kind}/${chart} (${ptr}): grabbed point stayed glued to pointer (slip=${slipPx.toFixed(4)} px)`);
    }
  }

  // Pen late lift (60 ms after fast flick, matching Surface/Zip isPen=true) still flings on Pattern
  {
    const { canvas, D, pans } = makeGestureRig({ kind: 'E' });
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 7, pointerType: 'pen', button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
    ev('pointerdown', 200, 200);
    for (let i = 1; i <= 8; i++) { now += 12; ev('pointermove', 200 + i * 14, 200); D.step(now, 12); }
    now += 60; // 60 ms late pen lift (< PEN_LIFT = 100 ms)
    const before = pans.length;
    ev('pointerup', 312, 200);
    assert.equal(D.isAutonomous(), true, '240 Hz Apple Pencil late lift flings on Pattern just like Surface');
    for (let i = 0; i < 60 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(pans.length > before + 5);
  }
});

test('clamped zoom clears zooming and suppresses wall-bound inertia so Clocks/Draw never freeze (n-1212-195919)', (t) => {
  let now = 2000;
  t.mock.method(performance, 'now', () => now);

  // 1. Safari pinch hitting zoom ceiling (z=8): stepZoom clears D.moving() immediately and gestureend launches no dead zoom run
  {
    let zoom = 8;
    const minZ = 0.35, maxZ = 8;
    const rig = makeGestureRig({
      kind: 'S',
      zoomTakes: (_n, factor) => {
        const next = Math.max(minZ, Math.min(maxZ, zoom * factor));
        if (Math.abs(next - zoom) < 1e-9) return false;
        zoom = next;
        return true;
      },
    });
    const { D, turns } = rig;
    const sendG = (type, rotation, scale) => D.gesture({
      type, rotation, scale, clientX: 220, clientY: 200, timeStamp: now, preventDefault() {},
    });

    sendG('gesturestart', 0, 1);
    let sc = 1;
    for (let i = 1; i <= 6; i++) {
      now += 16;
      sc *= 1.05;
      sendG('gesturechange', 0, sc);
      assert.equal(D.step(now, 16), false, `clamped step ${i} must return false instead of spinning smoother`);
      assert.equal(D.moving(), false, `clamped step ${i} must clear D.moving() immediately`);
    }
    now += 16;
    sendG('gestureend', 0, sc);
    assert.equal(D.moving(), false, 'gestureend after wall-bound pinch launches no dead zoom inertia');
    assert.ok(rig.panEnds >= 1);

    // Reversing direction (pinch OUT from z=8) immediately clears zoomWall and zooms cleanly with inertia
    now += 30;
    sendG('gesturestart', 0, 1);
    sc = 1;
    for (let i = 1; i <= 10; i++) {
      now += 16;
      sc *= 0.96;
      sendG('gesturechange', 0, sc);
      D.step(now, 16);
    }
    assert.ok(zoom < 7.5, `pinch out from z=8 works immediately (zoom=${zoom})`);
    now += 16;
    sendG('gestureend', 0, sc);
    assert.equal(D.moving(), true, 'pinch out release still coasts with zoom inertia');
    const zAtEnd = zoom;
    for (let i = 0; i < 60 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(zoom < zAtEnd * 0.8, `pinch out coasted further (${zAtEnd} -> ${zoom})`);

    // Simultaneous twist + wall-bound pinch at z=8 still launches twist inertia while suppressing wall-bound zoom
    zoom = 8;
    turns.length = 0;
    now += 40;
    sendG('gesturestart', 0, 1);
    sc = 1;
    let rot = 0;
    for (let i = 1; i <= 10; i++) {
      now += 16;
      sc *= 1.04;
      rot += 3.5;
      sendG('gesturechange', rot, sc);
      D.step(now, 16);
    }
    now += 16;
    sendG('gestureend', rot, sc);
    assert.equal(D.moving(), true, 'simultaneous twist still coasts when zoom is clamped at ceiling');
    const turnsAtUp = turns.length;
    for (let i = 0; i < 60 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(turns.length > turnsAtUp + 5, 'twist inertia kept turning cleanly');
  }

  // 2. Wheel pinch (ctrl+wheel) hitting floor (z=0.35): clears smoother immediately instead of draining 500+ ms
  {
    let zoom = 0.35;
    const { D } = makeGestureRig({
      kind: 'S',
      zoomTakes: (_n, factor) => {
        const next = Math.max(0.35, Math.min(8, zoom * factor));
        if (Math.abs(next - zoom) < 1e-9) return false;
        zoom = next;
        return true;
      },
    });
    for (let i = 0; i < 5; i++) {
      now += 16;
      D.wheel({ deltaX: 0, deltaY: 20, deltaMode: 0, ctrlKey: true, clientX: 200, clientY: 200, timeStamp: now, preventDefault() {} });
      assert.equal(D.step(now, 16), false, 'clamped wheel zoom clears immediately');
      assert.equal(D.moving(), false, 'clamped wheel zoom leaves D.moving() false');
    }
  }
});

test('Hub #194.1 regressions: touch flick stays straight after off-center home, fling preserves softPos lag across 1-finger and 2->1 transitions, and fast stroke startup stays slew-bounded with zero slip', async (t) => {
  const { fromDisc, straightStep, turnOf, I3 } = await import('../src/hyp.js');
  const { chartGeom, unproject } = await import('../src/chart.js');
  let now = 5000;
  t.mock.method(performance, 'now', () => now);

  // 1. Radial touch flick after an off-center mouse drag (`home` displaced like `aside()`) stays strictly straight (0 deg turn)
  {
    const W = 800, H = 800, rect = { left: 0, top: 0, width: W, height: H };
    const G = chartGeom('disc', W, H, 0, 1);
    const canvas = makeMockCanvas();
    const D = { kind: 'H', chart: 'disc', scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
    // Start with off-center home (distance 2.5 along +x, as left behind by `aside()`)
    let home = [Math.sinh(2.5), 0, Math.cosh(2.5)];
    let totalTurnDeg = 0, maxTurnDeg = 0, stepCount = 0;
    const anewSeen = [];
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy,
      geom: () => G, scaleAt: () => G.originScale,
    }, {
      onPan: (from, to, _batch, anew) => {
        anewSeen.push(!!anew);
        const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
        if (anew) home = a.slice();
        const st = straightStep(home, a, b);
        const deg = Math.abs(turnOf(st.S)) * (180 / Math.PI);
        totalTurnDeg += deg;
        maxTurnDeg = Math.max(maxTurnDeg, deg);
        home = anew ? ORIGIN.slice() : st.mid;
        stepCount++;
      },
    });
    const ev = (type, x, y) => canvas.emit(type, { type, pointerId: 11, pointerType: 'touch', button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
    ev('pointerdown', G.cx, G.cy);
    for (let i = 1; i <= 10; i++) {
      now += 16;
      ev('pointermove', G.cx - 18 * i, G.cy - 16 * i);
      D.step(now, 16);
    }
    now += 16;
    ev('pointerup', G.cx - 180, G.cy - 160);
    for (let i = 0; i < 120 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(stepCount > 30, `flick moved over ${stepCount} steps`);
    assert.equal(anewSeen[0], true, 'first soft drag step passes anew=true to clear stale home');
    assert.equal(anewSeen[1], false, 'subsequent held soft drag steps preserve straightStep home');
    assert.ok(totalTurnDeg < 0.05 && maxTurnDeg < 0.01, `radial flick after off-center home turned ${totalTurnDeg.toFixed(4)} deg (max ${maxTurnDeg.toFixed(4)})`);
  }

  // 2. Single-finger fling and 2->1 finger (30 ms gap, pairRun) both preserve buffered softPos lag cleanly
  {
    const W = 800, H = 800, rect = { left: 0, top: 0, width: W, height: H };
    const G = chartGeom('disc', W, H, 0, 1);
    const V = 0.54, TAU = 500, END = 0.02;
    const measureFling = (twoFirstGapMs) => {
      const canvas = makeMockCanvas();
      const D = { kind: 'H', chart: 'disc', scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
      let trip = 0;
      attachPatternGestures(canvas, D, {
        getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
        getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy,
        geom: () => G, scaleAt: () => G.originScale,
      }, {
        onPan: (from, to) => {
          const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
          trip += Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
        },
      });
      const emit = (type, id, x, y) => canvas.emit(type, { type, pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
      let px = 0, targetX = G.cx, handAtUp = null, tripAtUp = 0, between = null;
      if (twoFirstGapMs > 0) {
        emit('pointerdown', 41, G.cx - 60, G.cy + 10);
        emit('pointerdown', 42, G.cx + 60, G.cy - 10);
        for (let t0 = 16; t0 <= 200; t0 += 16) {
          now += 16; px = V * t0;
          emit('pointermove', 41, G.cx - 60 + px, G.cy + 10);
          emit('pointermove', 42, G.cx + 60 + px, G.cy - 10);
          D.step(now, 16);
        }
        emit('pointerup', 42, G.cx + 60 + px, G.cy - 10);
        between = px;
        for (let extra = 16; extra <= twoFirstGapMs; extra += 16) {
          now += 16; px += V * 16;
          emit('pointermove', 41, G.cx - 60 + px, G.cy + 10);
          D.step(now, 16);
        }
        targetX = G.cx - 60 + px;
        handAtUp = D.hand();
        tripAtUp = trip;
        emit('pointerup', 41, targetX, G.cy + 10);
      } else {
        emit('pointerdown', 43, G.cx, G.cy);
        for (let t0 = 16; t0 <= 200; t0 += 16) {
          now += 16; px = V * t0;
          emit('pointermove', 43, G.cx + px, G.cy);
          D.step(now, 16);
        }
        targetX = G.cx + px;
        handAtUp = D.hand();
        tripAtUp = trip;
        emit('pointerup', 43, targetX, G.cy);
      }
      for (let i = 0; i < 400 && D.moving(); i++) { now += 16; D.step(now, 16); }
      // (a run is one finger's at the place that lets go: a pair's at the place between the two as the first of them left. Until Fri 25 Dec 2026 that was the middle's, wherever they were)
      const ofPair = twoFirstGapMs === 32, lagPx = ofPair ? 0 : Math.max(0, targetX - handAtUp.x);
      const uRel = ofPair ? between / G.Rpx : (handAtUp.x - G.cx) / G.Rpx, vRel = ofPair ? 0 : -(handAtUp.y - G.cy) / G.Rpx;
      const wantCoast = ((lagPx + TAU * (V - END)) / G.originScale) / (1 - (uRel * uRel + vRel * vRel));
      return { coast: trip - tripAtUp, wantCoast };
    };
    const b1 = measureFling(0);
    const b30 = measureFling(32);
    const b150 = measureFling(144);
    assert.ok(Math.abs(b1.coast / b1.wantCoast - 1) < 0.04, `1-finger coast=${b1.coast.toFixed(3)} vs want=${b1.wantCoast.toFixed(3)}`);
    assert.ok(Math.abs(b30.coast / b30.wantCoast - 1) < 0.04, `2->1 (32ms pairRun) coast=${b30.coast.toFixed(3)} vs want=${b30.wantCoast.toFixed(3)}`);
    assert.ok(Math.abs(b150.coast / b150.wantCoast - 1) < 0.04, `2->1 (144ms 1-finger) coast=${b150.coast.toFixed(3)} vs want=${b150.wantCoast.toFixed(3)}`);
  }

  // 3. Fast 40 px/frame stroke startup primes frame 0, bounds step acceleration <= 1.5x, and still settles with 0.00 px slip
  {
    const W = 421, H = 421, rect = { left: 0, top: 0, width: W, height: H };
    const G = chartGeom('disc', W, H, 0, 1);
    const canvas = makeMockCanvas();
    const D = { kind: 'H', chart: 'disc', scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
    const stepSizes = [];
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy,
      geom: () => G, scaleAt: () => G.originScale,
    }, {
      onPan: () => {
        const h = D.hand();
        if (h) stepSizes.push(h.x);
      },
    });
    let x = W * 0.15;
    const ev = (type, cx) => canvas.emit(type, { type, pointerId: 7, pointerType: 'touch', button: 0, clientX: cx, clientY: H / 2, timeStamp: now, target: canvas });
    ev('pointerdown', x);
    for (let i = 0; i < 12 && x + 40 < W - 8; i++) {
      now += 16.6667;
      x += 40 * Math.min(1, (i + 1) / 3);
      ev('pointermove', x);
      D.step(now, 16.6667);
    }
    for (let i = 0; i < 30; i++) {
      now += 16.6667;
      ev('pointermove', x);
      D.step(now, 16.6667);
    }
    ev('pointerup', x);
    for (let i = 0; i < 20 && D.moving(); i++) { now += 16.6667; D.step(now, 16.6667); }
    assert.ok(stepSizes.length >= 10);
    // Frame 0 -> Frame 1 acceleration must be bounded (no 3x cold-start jump that caused Jets 40px ghosting)
    const d0 = stepSizes[0] - W * 0.15;
    const d1 = stepSizes[1] - stepSizes[0];
    assert.ok(d0 > 5, `frame 0 primed smoothly (d0=${d0.toFixed(2)} px)`);
    assert.ok(d1 <= Math.max(4, d0 * 1.5) + 1e-6, `frame 1 slew-bounded (d1=${d1.toFixed(2)} <= 1.5*${d0.toFixed(2)})`);
    assert.ok(Math.abs(stepSizes[stepSizes.length - 1] - x) < 0.02, `settled at exact target x (${stepSizes[stepSizes.length - 1].toFixed(3)} vs ${x.toFixed(3)})`);
  }
});

test('n-1214-152434 rim anchoring: pen and touch match mouse on near-rim 1-stroke, 2-stroke, and cross-rim round trips across charts', async (t) => {
  const { fromDisc, straightStep, turnOf, I3, mul: mulH, inv: invH, apply: applyH } = await import('../src/hyp.js');
  const { chartGeom, unproject, project } = await import('../src/chart.js');
  const { sphereChartGeom, unprojectSphere, projectSphere } = await import('../src/sphere-chart.js');
  const { euclidChartGeom, unprojectEuclid, projectEuclid } = await import('../src/euclid-chart.js');
  let now = 9000;
  t.mock.method(performance, 'now', () => now);

  const runHypRoundTrip = (chartName, ptrType, strokes, zoom = 1.002) => {
    const W = 900, H = 900, rect = { left: 0, top: 0, width: W, height: H };
    const G = chartGeom(chartName, W, H, 0, zoom);
    const canvas = makeMockCanvas();
    const D = { kind: 'H', chart: chartName, zoom, scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
    let home = ORIGIN.slice(), gone = I3.slice();
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy,
      geom: () => G, scaleAt: () => G.originScale,
    }, {
      onPan: (from, to, _b, anew) => {
        const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
        if (anew) home = a.slice();
        const st = straightStep(home, a, b);
        gone = mulH(st.S, gone);
        home = anew ? ORIGIN.slice() : st.mid;
      },
    });
    const emit = (type, x, y) => canvas.emit(type, { type, pointerId: 21, pointerType: ptrType, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
    const toPx = ([rx, ry]) => [G.cx + rx * G.Rpx, G.cy + ry * G.Rpx];
    const [sx0, sy0] = toPx(strokes[0][0]);
    const p0 = unproject(G, sx0, sy0).p;
    for (const segs of strokes) {
      const [dx0, dy0] = toPx(segs[0]);
      emit('pointerdown', dx0, dy0);
      for (let l = 1; l < segs.length; l++) {
        const [ax, ay] = toPx(segs[l - 1]), [bx, by] = toPx(segs[l]);
        const nSteps = l % 2 === 1 ? 15 : 9; // asymmetric step counts across rim
        for (let i = 1; i <= nSteps; i++) {
          now += 16;
          emit('pointermove', ax + ((bx - ax) * i) / nSteps, ay + ((by - ay) * i) / nSteps);
          D.step(now, 16);
        }
      }
      for (let i = 0; i < 16; i++) { now += 16; D.step(now, 16); }
      const [ux, uy] = toPx(segs[segs.length - 1]);
      emit('pointerup', ux, uy);
      for (let i = 0; i < 20 && D.moving(); i++) { now += 16; D.step(now, 16); }
    }
    const [ex, ey] = toPx(strokes[strokes.length - 1][strokes[strokes.length - 1].length - 1]);
    const scr = project(G, applyH(gone, p0));
    const slip = Math.hypot(scr[0] - ex, scr[1] - ey);
    const dispH = Math.acosh(Math.max(1, gone[8]));
    const rotDeg = Math.abs(turnOf(gone)) * (180 / Math.PI);
    return { slip, dispH, rotDeg };
  };

  for (const [label, chart, strokes, zoom] of [
    ['Disc tangential r=0.97', 'disc', [[[0.97, -0.15], [0.97, 0.15], [0.97, -0.15]]], 1.002],
    ['Disc 2-stroke near rim', 'disc', [[[0.90, -0.10], [0.96, 0.10]], [[0.96, 0.10], [0.90, -0.10]]], 1.002],
    ['Disc cross-rim 0.90->1.03->0.90', 'disc', [[[0.90, 0], [1.03, 0], [0.90, 0]]], 1.002],
    ['Disc zoomed out z=0.6 near rim', 'disc', [[[0.90, -0.12], [0.97, 0.12], [0.90, -0.12]]], 0.6],
    ['Klein cross-rim 0.90->1.03->0.90', 'klein', [[[0.90, 0], [1.03, 0], [0.90, 0]]], 1.0],
  ]) {
    for (const ptr of ['mouse', 'pen', 'touch']) {
      const r = runHypRoundTrip(chart, ptr, strokes, zoom);
      assert.ok(r.slip < 0.05, `${label} (${ptr}): slip=${r.slip.toFixed(4)} px`);
      assert.ok(r.dispH < 1e-3, `${label} (${ptr}): dispH=${r.dispH.toFixed(5)}`);
      assert.ok(r.rotDeg < 0.05, `${label} (${ptr}): rotDeg=${r.rotDeg.toFixed(4)}`);
    }
  }

  // Sphere (Globe) cross-rim round trip 0.85 -> 1.03 -> 0.85
  for (const ptr of ['mouse', 'pen', 'touch']) {
    const W = 800, H = 800, rect = { left: 0, top: 0, width: W, height: H };
    const Gs = sphereChartGeom('globe', W, H, [0, 0], 1);
    const canvas = makeMockCanvas();
    const D = { kind: 'S', sphereChart: 'globe', scaleE: 100, lockY: false, toPoint: (x, y) => unprojectSphere(Gs, x, y) };
    let net = [0, 0];
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => Gs.Rpx, getCx: () => Gs.cx, getCy: () => Gs.cy,
      geom: () => Gs, sphereGeom: () => Gs, scaleAt: () => Gs.originScale,
    }, {
      onPan: (from, to) => { net[0] += to[0] - from[0]; net[1] += to[1] - from[1]; },
    });
    const emit = (type, x, y) => canvas.emit(type, { type, pointerId: 22, pointerType: ptr, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
    emit('pointerdown', Gs.cx + 0.85 * Gs.Rpx, Gs.cy);
    for (let i = 1; i <= 15; i++) { now += 16; emit('pointermove', Gs.cx + (0.85 + (0.18 * i) / 15) * Gs.Rpx, Gs.cy); D.step(now, 16); }
    for (let i = 1; i <= 9; i++) { now += 16; emit('pointermove', Gs.cx + (1.03 - (0.18 * i) / 9) * Gs.Rpx, Gs.cy); D.step(now, 16); }
    for (let i = 0; i < 16; i++) { now += 16; D.step(now, 16); }
    emit('pointerup', Gs.cx + 0.85 * Gs.Rpx, Gs.cy);
    for (let i = 0; i < 20 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(Math.hypot(net[0], net[1]) < 1e-3, `Globe cross-rim (${ptr}): net=${Math.hypot(net[0], net[1]).toFixed(5)}`);
  }

  // Euclid Riemann sphere cross-rim round trip 0.85 -> 1.03 -> 0.85
  for (const ptr of ['mouse', 'pen', 'touch']) {
    const W = 800, H = 800, rect = { left: 0, top: 0, width: W, height: H };
    const Ge = euclidChartGeom('riemann', W, H, { zoom: 1, scaleE: 100 });
    const canvas = makeMockCanvas();
    const D = { kind: 'E', euclidChart: 'riemann', scaleE: 100, lockY: false, toPoint: (x, y) => unprojectEuclid(Ge, x, y) };
    let net = [0, 0, 0];
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => Ge.Rpx, getCx: () => Ge.cx, getCy: () => Ge.cy,
      geom: () => Ge, euclidGeom: () => Ge, scaleAt: () => Ge.originScale,
    }, {
      onPan: (from, to) => { net[0] += to[0] - from[0]; net[1] += to[1] - from[1]; net[2] += (to[2] || 0) - (from[2] || 0); },
    });
    const emit = (type, x, y) => canvas.emit(type, { type, pointerId: 23, pointerType: ptr, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
    emit('pointerdown', Ge.cx + 0.85 * Ge.Rpx, Ge.cy);
    for (let i = 1; i <= 15; i++) { now += 16; emit('pointermove', Ge.cx + (0.85 + (0.18 * i) / 15) * Ge.Rpx, Ge.cy); D.step(now, 16); }
    for (let i = 1; i <= 9; i++) { now += 16; emit('pointermove', Ge.cx + (1.03 - (0.18 * i) / 9) * Ge.Rpx, Ge.cy); D.step(now, 16); }
    for (let i = 0; i < 16; i++) { now += 16; D.step(now, 16); }
    emit('pointerup', Ge.cx + 0.85 * Ge.Rpx, Ge.cy);
    for (let i = 0; i < 20 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(Math.hypot(net[0], net[1], net[2]) < 1e-3, `Riemann cross-rim (${ptr}): net=${Math.hypot(net[0], net[1], net[2]).toFixed(5)}`);
  }
});

test('n-1215-141253 class sweep: near-rim release inertia continues in held tangent direction across pointers, hyperbolic/spherical/flat charts, and off-rim lifts', async (t) => {
  let now = 12000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const { chartGeom, unproject, project, uhpBorelMotion, bandMotion } = await import('../src/chart.js');
  const { sphereChartGeom, unprojectSphere, projectSphere } = await import('../src/sphere-chart.js');
  const { panSphere } = await import('../src/sphere.js');
  const { euclidChartGeom, unprojectEuclid, projectEuclid, stepRiemannView } = await import('../src/euclid-chart.js');
  const { fromDisc, straightStep, I3 } = await import('../src/hyp.js');
  const { createReleaseTurnMeter } = await import('../src/release-turn-meter.js');
  const { so21StepToPSU, genLog, genExp } = await import('../src/vendor/motion/motion-60hz.js');
  const { psuToSO21Mat } = await import('../src/fidelity-math.js');
  const { rodrigues } = await import('../src/gl-math.js');
  const { sphereDeltaOmega } = await import('../src/sphere-shutter.js');

  const W = 800, H = 800, rect = { left: 0, top: 0, width: W, height: H };
  const angDiff = (a, b) => ((b - a + 540) % 360) - 180;

  const sweepCases = [
    ['H', 'disc', '*642', 0.75, 0],
    ['H', 'klein', '*642', 0.75, 0],
    ['H', 'uhp', '*642', 0.8, 0.3],
    ['H', 'band', '*642', 1.2, 1.0],
    ['S', 'globe', '532', 0.75, 0],
    ['S', 'stereo', '532', 0.5, 0],
    ['S', 'projdisc', '*532', 0.75, 0],
    ['S', 'lambert', '532', 0.75, 0],
    ['E', 'plane', '2222', 0.5, 0.5],
    ['E', 'proj', '2222', 0.75, 0],
    ['E', 'riemann', '2222', 0.75, 0],
  ];

  for (const [kind, chart, sig, u, v] of sweepCases) {
    for (const ptr of ['touch', 'pen', 'mouse', 'wheel']) {
      const m = makeModel(parseSignature(sig));
      const G = kind === 'H' ? chartGeom(chart, W, H, 0, 1)
        : kind === 'S' ? sphereChartGeom(chart, W, H, [0, 0], 1)
        : euclidChartGeom(chart, W, H, { zoom: 1, scaleE: 100 });
      const toPt = (x, y) => (kind === 'H' ? unproject(G, x, y) : kind === 'S' ? unprojectSphere(G, x, y) : unprojectEuclid(G, x, y));
      const toScr = (p) => (kind === 'H' ? project(G, p) : kind === 'S' ? projectSphere(G, p) : projectEuclid(G, p));
      let home = ORIGIN.slice(), bandDepth = 0, frameH = I3.slice(), frameE = [1, 0, 0, 0], frameS0 = m.st.view.slice();
      const canvas = makeMockCanvas();
      const D = {
        kind, chart: kind === 'H' ? chart : 'disc', sphereChart: kind === 'S' ? chart : 'globe',
        euclidChart: kind === 'E' ? chart : 'plane', zoom: 1, scaleE: G.scaleE || 100, lockY: false,
        toPoint: toPt, toScreen: toScr, Rpx: () => G.Rpx || 376,
      };
      attachPatternGestures(canvas, D, {
        getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
        getRpx: () => G.Rpx || 376, getCx: () => G.cx, getCy: () => G.cy,
        geom: () => G, sphereGeom: () => G, euclidGeom: () => G, scaleAt: () => G.originScale || 100,
      }, {
        onPan: (from, to, _b, anew) => {
          if (kind === 'H') {
            if (chart === 'uhp') {
              const st = uhpBorelMotion(0, from, to);
              if (st) { frameH = mul(st.S, frameH); m.st.view = mul(st.S, m.st.view); }
            } else if (chart === 'band') {
              const st = bandMotion(bandDepth, from, to);
              if (st) { bandDepth = st.depth; frameH = mul(st.S, frameH); m.st.view = mul(st.S, m.st.view); }
            } else {
              const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
              if (anew) home = a.slice();
              const st = straightStep(home, a, b);
              frameH = mul(st.S, frameH);
              m.st.view = mul(st.S, m.st.view);
              home = anew ? ORIGIN.slice() : st.mid;
            }
          } else if (kind === 'S') {
            panSphere(m.st, from, to);
          } else if (chart === 'riemann') {
            m.st.view = stepRiemannView(m.st.view, from, to);
          } else {
            frameE[2] += to[0] - from[0];
            frameE[3] += to[1] - from[1];
          }
        },
        onPanEnd: () => settle(m),
      });

      const unitScale = kind === 'H' && (chart === 'uhp' || chart === 'band') ? G.S : (G.Rpx || 100);
      const ax = G.cx + u * unitScale;
      const ay = kind === 'H' && chart === 'uhp' ? G.y0 - v * G.S : G.cy - v * unitScale;
      const vx = 5, vy = -5;
      // Pre-drag off-center so straightStep home != ORIGIN before rim flick
      canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, clientX: G.cx, clientY: G.cy, timeStamp: now, target: canvas });
      for (let i = 1; i <= 6; i++) {
        now += 16;
        canvas.emit('pointermove', { type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, clientX: G.cx + i * 12, clientY: G.cy + i * 4, timeStamp: now, target: canvas });
        D.step(now, 16);
      }
      now += 150;
      canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: G.cx + 72, clientY: G.cy + 24, timeStamp: now, target: canvas });
      for (let i = 0; i < 6; i++) { now += 16; D.step(now, 16); }

      const meter = createReleaseTurnMeter(() => now);
      const box = { width: W, height: H };
      const resetSnap = () => { frameH = I3.slice(); frameE = [1, 0, 0, 0]; frameS0 = m.st.view.slice(); };
      const recordFrame = () => {
        const phase = D.panPhase();
        if (phase) {
          const fid = kind === 'H' ? { H: so21StepToPSU(frameH) } : kind === 'S' ? { prevSphereView: frameS0 } : { E: [1, 0, frameE[2], frameE[3]] };
          if (chart !== 'riemann' && chart !== 'proj') meter.frame(now, phase, m, D, chart, box, fid);
        } else meter.idle(now);
      };

      let heldSnap = null, coastSnap = null;
      if (ptr === 'wheel') {
        for (let i = 0; i < 16; i++) {
          now += 16; resetSnap();
          D.wheel({ clientX: ax, clientY: ay, deltaMode: 0, deltaX: -vx, deltaY: -vy, wheelDeltaX: 3 * vx, wheelDeltaY: 3 * vy, timeStamp: now, preventDefault() {} });
          D.step(now, 16);
          recordFrame();
          heldSnap = { H: frameH.slice(), S0: frameS0.slice(), S1: m.st.view.slice(), E: frameE.slice() };
        }
        for (let i = 0; i < 25; i++) {
          now += 16; resetSnap();
          D.step(now, 16);
          recordFrame();
          if (!coastSnap) coastSnap = { H: frameH.slice(), S0: frameS0.slice(), S1: m.st.view.slice(), E: frameE.slice() };
        }
      } else {
        let x = ax - 20, y = ay + 20;
        canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 2, pointerType: ptr, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
        for (let i = 0; i < 10; i++) {
          now += 16; x += vx; y += vy; resetSnap();
          canvas.emit('pointermove', { type: 'pointermove', pointerId: 2, pointerType: ptr, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
          D.step(now, 16);
          recordFrame();
          heldSnap = { H: frameH.slice(), S0: frameS0.slice(), S1: m.st.view.slice(), E: frameE.slice() };
        }
        now += 4;
        canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType: ptr, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
        for (let i = 0; i < 10; i++) {
          now += 16; resetSnap();
          D.step(now, 16);
          recordFrame();
          const moved = kind === 'H' ? Math.abs(frameH[8] - 1) > 1e-12 || Math.abs(frameH[1]) > 1e-12
            : (kind === 'S' || chart === 'riemann') ? !!sphereDeltaOmega(frameS0, m.st.view, 1)
            : Math.hypot(frameE[2], frameE[3]) > 1e-12;
          if (moved && !coastSnap) coastSnap = { H: frameH.slice(), S0: frameS0.slice(), S1: m.st.view.slice(), E: frameE.slice() };
        }
      }

      const snap = meter.snapshot();
      assert.ok(!snap || snap.flagged === 0, `${kind}/${chart} (${ptr}): releaseTurn flagged=${snap?.flagged}, angleDeg=${snap?.angleDeg}`);
      const tangentAt = (s, px, py) => {
        const pt = toPt(px, py);
        if (!s || !pt) return null;
        if (kind === 'H') {
          const q = toScr(apply(psuToSO21Mat(genExp(genLog(so21StepToPSU(s.H), 1), 0.001)), pt.p));
          return q ? Math.atan2(q[1] - py, q[0] - px) * (180 / Math.PI) : null;
        }
        if (kind === 'S' || chart === 'riemann') {
          const w = sphereDeltaOmega(s.S0, s.S1, 1);
          if (!w) return null;
          const R = rodrigues(0.001 * w.wx, 0.001 * w.wy, 0.001 * w.wz);
          if (chart === 'riemann') {
            const p = pt.s2;
            return Math.atan2(-(R[3] * p[0] + R[4] * p[1] + R[5] * p[2] - p[1]), R[0] * p[0] + R[1] * p[1] + R[2] * p[2] - p[0]) * (180 / Math.PI);
          }
          const p = pt.p;
          const q = toScr([R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]]);
          return q ? Math.atan2(q[1] - py, q[0] - px) * (180 / Math.PI) : null;
        }
        const q = toScr([pt.p[0] + 0.001 * s.E[2], pt.p[1] + 0.001 * s.E[3], 1]);
        return q ? Math.atan2(q[1] - py, q[0] - px) * (180 / Math.PI) : null;
      };
      const hAng = tangentAt(heldSnap, ax, ay), cAng = tangentAt(coastSnap, ax, ay);
      if (hAng !== null && cAng !== null) {
        const diff = Math.abs(angDiff(hAng, cAng));
        assert.ok(diff < 6, `${kind}/${chart} (${ptr}): pointer release tangent jump ${diff.toFixed(2)} deg`);
      }
    }
  }

  // Off-rim lift (pointer exits disc across r=1.05 before pointerup) resolves cleanly inside chart without NaN
  for (const chart of ['disc', 'klein']) {
    const G = chartGeom(chart, W, H, 0, 1);
    const canvas = makeMockCanvas();
    const pans = [];
    const D = { kind: 'H', chart, zoom: 1, scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy, geom: () => G, scaleAt: () => G.originScale,
    }, {
      onPan: (from, to) => {
        assert.ok(from.every(Number.isFinite) && to.every(Number.isFinite));
        pans.push({ from: from.slice(), to: to.slice() });
      },
    });
    canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 9, pointerType: 'touch', button: 0, clientX: G.cx + 0.85 * G.Rpx, clientY: G.cy, timeStamp: now, target: canvas });
    for (let i = 1; i <= 6; i++) {
      now += 16;
      canvas.emit('pointermove', { type: 'pointermove', pointerId: 9, pointerType: 'touch', button: 0, clientX: G.cx + (0.85 + 0.035 * i) * G.Rpx, clientY: G.cy, timeStamp: now, target: canvas });
      D.step(now, 16);
    }
    now += 4;
    canvas.emit('pointerup', { type: 'pointerup', pointerId: 9, pointerType: 'touch', button: 0, clientX: G.cx + 1.06 * G.Rpx, clientY: G.cy, timeStamp: now, target: canvas });
    for (let i = 0; i < 40 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(pans.length > 0, `${chart}: off-rim lift stayed finite`);
  }
});

test('pointer release inertia passes drag to onPan while panPhase preserves pointer source and wheel passes wheel', async () => {
  const { chartGeom, unproject } = await import('../src/chart.js');
  const W = 800, H = 600, rect = { left: 0, top: 0, width: W, height: H };
  const G = chartGeom('disc', W, H, 0, 1);
  for (const ptr of ['mouse', 'touch', 'pen']) {
    const canvas = makeMockCanvas();
    const sources = [];
    let releasePhase = null;
    const D = { kind: 'H', chart: 'disc', zoom: 1, scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy, geom: () => G, scaleAt: () => G.originScale,
    }, {
      onPan: (_from, _to, _batch, _anew, source) => { sources.push(source); },
    });
    let now = 2000;
    canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 1, pointerType: ptr, button: 0, clientX: G.cx, clientY: G.cy, timeStamp: now, target: canvas });
    for (let i = 1; i <= 5; i++) {
      now += 16;
      canvas.emit('pointermove', { type: 'pointermove', pointerId: 1, pointerType: ptr, button: 0, clientX: G.cx + i * 24, clientY: G.cy + i * 8, timeStamp: now, target: canvas });
      D.step(now, 16);
    }
    now += 4;
    canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: ptr, button: 0, clientX: G.cx + 120, clientY: G.cy + 40, timeStamp: now, target: canvas });
    releasePhase = D.panPhase();
    sources.length = 0;
    for (let i = 0; i < 12 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.equal(releasePhase?.source, ptr);
    assert.ok(sources.length > 0 && sources.every((s) => s === 'drag'), `${ptr} release sources: ${sources.join(',')}`);
  }
  const wheelCanvas = makeMockCanvas();
  const wheelSources = [];
  const D = { kind: 'H', chart: 'disc', zoom: 1, scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
  attachPatternGestures(wheelCanvas, D, {
    getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
    getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy, geom: () => G, scaleAt: () => G.originScale,
  }, {
    onPan: (_from, _to, _batch, _anew, source) => { wheelSources.push(source); },
  });
  for (let i = 0; i < 4; i++) {
    wheelCanvas.emit('wheel', { type: 'wheel', clientX: G.cx, clientY: G.cy, deltaX: 20, deltaY: 12, deltaMode: 0, timeStamp: 3000 + i * 16, target: wheelCanvas, preventDefault() {} });
  }
  for (let i = 0; i < 8; i++) D.step(3070 + i * 16, 16);
  assert.ok(wheelSources.length > 0 && wheelSources.every((s) => s === 'wheel'), `wheel sources: ${wheelSources.join(',')}`);
});

test('n-1214-143546 class sweep: staggered alternating two-finger deliveries sync without spurious pinch, pan, or pivot wobble across E, H, S', async (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const { chartGeom, unproject } = await import('../src/chart.js');
  const { sphereChartGeom, unprojectSphere } = await import('../src/sphere-chart.js');

  const cases = [
    { name: 'E plane', opts: { kind: 'E' } },
    { name: 'H disc', opts: { kind: 'H', chart: 'disc' } },
    { name: 'H klein', opts: { kind: 'H', chart: 'klein' } },
    { name: 'H uhp', opts: { kind: 'H', chart: 'uhp' } },
    { name: 'H band', opts: { kind: 'H', chart: 'band' } },
    { name: 'S globe', opts: { kind: 'S' } },
    { name: 'S stereo', opts: { kind: 'S' } },
  ];

  for (const { name, opts } of cases) {
    // 1. Out-of-phase alternating single-finger pointermove deliveries of paired rotation steps across E, H, S:
    //    even frames report finger 1 at step k, odd frames report finger 2 at step k.
    {
      const rect = { left: 10, top: 20, width: 400, height: 400 };
      const Hgeom = opts.kind === 'H' ? chartGeom(opts.chart, rect.width, rect.height, 0, 1) : null;
      const Sgeom = opts.kind === 'S' ? sphereChartGeom(name === 'S stereo' ? 'stereo' : 'globe', rect.width, rect.height, null, 1) : null;
      const rigOpts = opts.kind === 'H'
        ? { ...opts, geom: Hgeom, getRpx: Hgeom.Rpx, toPoint: (x, y) => unproject(Hgeom, x, y) }
        : opts.kind === 'S'
          ? { ...opts, toPoint: (x, y) => unprojectSphere(Sgeom, x, y) }
          : opts;
      const rig = makeGestureRig(rigOpts);
      const { canvas, D, pans, zooms, turns } = rig;
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, rad = 70;
      const ev = (type, id, ang) => {
        const s = id === 1 ? 1 : -1;
        canvas.emit(type, {
          type, pointerId: id, pointerType: 'touch',
          clientX: cx + s * rad * Math.cos(ang), clientY: cy + s * rad * Math.sin(ang),
          timeStamp: clock.now, target: canvas,
        });
      };
      let ang = 0;
      const dPair = 0.14;
      ev('pointerdown', 1, ang);
      ev('pointerdown', 2, ang);
      const frameTurns = [];
      const steps = 20;
      const zoomsDuringHold = [];
      for (let i = 0; i < steps; i++) {
        clock.now += 16;
        if (i % 2 === 0) {
          ang += dPair;
          ev('pointermove', 1, ang);
        } else {
          ev('pointermove', 2, ang);
        }
        const t0 = turns.length, z0 = zooms.length;
        D.step(clock.now, 16);
        let sum = 0;
        for (let k = t0; k < turns.length; k++) sum += turns[k].angle;
        frameTurns.push(sum);
        if (i >= 1) zoomsDuringHold.push(zooms.length - z0);
      }
      ev('pointerup', 1, ang);
      ev('pointerup', 2, ang);
      // Zero spurious pinch/pan across all frames once both fingers are active, and exact net zoom=1 on release.
      assert.equal(zoomsDuringHold.reduce((a, b) => a + b, 0), 0, `${name} alternating turn must emit 0 mid-turn zooms (got ${JSON.stringify(zoomsDuringHold)})`);
      const netZoom = zooms.reduce((a, z) => a * z.factor, 1);
      assert.ok(Math.abs(netZoom - 1) < 1e-9, `${name} alternating turn conserves net zoom (${netZoom})`);
      const tail = frameTurns.slice(4);
      const zeros = tail.filter((x) => Math.abs(x) < 1e-6).length;
      const mags = tail.map(Math.abs);
      const mean = mags.reduce((a, b) => a + b, 0) / mags.length;
      const std = Math.sqrt(mags.reduce((a, b) => a + (b - mean) ** 2, 0) / mags.length);
      const cv = std / mean;
      assert.equal(zeros, 0, `${name} alternating turn tail must have no zero frames: ${JSON.stringify(tail)}`);
      assert.ok(cv < 0.15, `${name} alternating turn cadence must be smooth (cv=${cv.toFixed(4)})`);
      const totalAngle = turns.reduce((a, x) => a + x.angle, 0);
      assert.ok(Math.abs(totalAngle + (steps / 2) * dPair) < 1e-6, `${name} conserved total turn (${totalAngle} vs ${-(steps / 2) * dPair})`);
    }

    // 2. Sub-frame skew across rAF boundaries: initial pair establishes both active fingers, then
    //    A_k arrives at +12 ms before rAF D.step (+16 ms) and B_k arrives at +20 ms after rAF.
    {
      const rect = { left: 10, top: 20, width: 400, height: 400 };
      const Hgeom = opts.kind === 'H' ? chartGeom(opts.chart, rect.width, rect.height, 0, 1) : null;
      const Sgeom = opts.kind === 'S' ? sphereChartGeom(name === 'S stereo' ? 'stereo' : 'globe', rect.width, rect.height, null, 1) : null;
      const rigOpts = opts.kind === 'H'
        ? { ...opts, geom: Hgeom, getRpx: Hgeom.Rpx, toPoint: (x, y) => unproject(Hgeom, x, y) }
        : opts.kind === 'S'
          ? { ...opts, toPoint: (x, y) => unprojectSphere(Sgeom, x, y) }
          : opts;
      const rig = makeGestureRig(rigOpts);
      const { canvas, D, pans, zooms, turns } = rig;
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, rad = 70;
      const ev = (type, id, ang) => {
        const s = id === 1 ? 1 : -1;
        canvas.emit(type, {
          type, pointerId: id, pointerType: 'touch',
          clientX: cx + s * rad * Math.cos(ang), clientY: cy + s * rad * Math.sin(ang),
          timeStamp: clock.now, target: canvas,
        });
      };
      let ang = 0;
      const dA = 0.08;
      ev('pointerdown', 1, ang);
      ev('pointerdown', 2, ang);
      clock.now += 16;
      ang += dA;
      ev('pointermove', 1, ang);
      ev('pointermove', 2, ang);
      D.step(clock.now, 16);
      for (let i = 0; i < 12; i++) {
        ang += dA;
        clock.now += 12;
        ev('pointermove', 1, ang);
        clock.now += 4;
        D.step(clock.now, 16);
        clock.now += 4;
        ev('pointermove', 2, ang);
        clock.now += 12;
        D.step(clock.now, 16);
      }
      clock.now += 100;
      ev('pointerup', 1, ang);
      ev('pointerup', 2, ang);
      assert.equal(zooms.length, 0, `${name} sub-frame skew must emit 0 spurious zooms (got ${zooms.length})`);
      assert.equal(pans.length, 0, `${name} sub-frame skew must emit 0 spurious pans (got ${pans.length})`);
      const totalAngle = turns.reduce((a, x) => a + x.angle, 0);
      assert.ok(Math.abs(totalAngle + 13 * dA) < 1e-6, `${name} sub-frame skew conserved total turn`);
    }
  }
});

test('n-1214-143546 class sweep: bursty two-finger turn+pinch+pan cadences smooth cleanly and conserve exact total motion across E, H, S', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  for (const kind of ['E', 'H', 'S']) {
    for (const cadence of ['30hz', '48hz']) {
      const rig = makeGestureRig({ kind });
      const { canvas, D, pans, zooms, turns } = rig;
      let cx = 210, cy = 220, rad = 80, ang = 0;
      const emitPair = (type) => {
        for (const id of [1, 2]) {
          const s = id === 1 ? 1 : -1;
          canvas.emit(type, {
            type, pointerId: id, pointerType: 'touch',
            clientX: cx + s * rad * Math.cos(ang), clientY: cy + s * rad * Math.sin(ang),
            timeStamp: clock.now, target: canvas,
          });
        }
      };
      emitPair('pointerdown');
      let expDx = 0, expAngle = 0, expRad = 80;
      const turnSteps = [], zoomSteps = [];
      for (let i = 0; i < 30; i++) {
        clock.now += 16.6667;
        const mult = cadence === '30hz' ? (i % 2 === 0 ? 2 : 0) : (i % 5 === 3 ? 0 : (i % 5 === 4 ? 2 : 1));
        if (mult > 0) {
          cx += 3 * mult;
          cy += 2 * mult;
          ang += 0.05 * mult;
          rad *= Math.pow(0.994, mult);
          expDx += 3 * mult;
          expAngle -= 0.05 * mult;
          expRad = rad;
          emitPair('pointermove');
        }
        const t0 = turns.length, z0 = zooms.length;
        D.step(clock.now, 16.6667);
        let dt = 0, dz = 0;
        for (let k = t0; k < turns.length; k++) dt += Math.abs(turns[k].angle);
        for (let k = z0; k < zooms.length; k++) dz += Math.abs(Math.log(zooms[k].factor));
        turnSteps.push(dt);
        zoomSteps.push(dz);
      }
      const tail = turnSteps.slice(10);
      const zTail = zoomSteps.slice(10);
      const zerosT = tail.filter((x) => x < 1e-5).length;
      const zerosZ = zTail.filter((x) => x < 1e-5).length;
      const cvOf = (arr) => {
        const m = arr.reduce((a, b) => a + b, 0) / arr.length;
        return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length) / m;
      };
      assert.equal(zerosT, 0, `${kind} ${cadence} turn must have 0 zero-step frames: ${JSON.stringify(tail)}`);
      assert.equal(zerosZ, 0, `${kind} ${cadence} pinch must have 0 zero-step frames: ${JSON.stringify(zTail)}`);
      assert.ok(cvOf(tail) < 0.15, `${kind} ${cadence} turn cv=${cvOf(tail).toFixed(4)}`);
      assert.ok(cvOf(zTail) < 0.15, `${kind} ${cadence} zoom cv=${cvOf(zTail).toFixed(4)}`);
      clock.now += 100;
      D.step(clock.now, 16.6667);
      emitPair('pointerup');
      assert.ok(Math.abs(turns.reduce((a, x) => a + x.angle, 0) - expAngle) < 1e-6, `${kind} ${cadence} conserved turn`);
      assert.ok(Math.abs(zooms.reduce((a, x) => a * x.factor, 1) - expRad / 80) < 1e-6, `${kind} ${cadence} conserved zoom`);
      assert.ok(pans.length > 0 && Number.isFinite(expDx), `${kind} ${cadence} panned cleanly`);
    }
  }
});

test('n-1214-143546: 2->1->0 release defers onPanEnd until coast or slow lift ends, and 2->1 handoff stays continuous', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);

  // 1. Staggered 2->1->0 lift into turn+pinch coast: single onPanEnd after coast finishes
  {
    const a = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 60, 0.08, -2), { clock, gap: 32 });
    assert.equal(a.endsAtLift, 0, '2->1->0 into coast must not emit premature onPanEnd');
    assert.equal(a.rig.panEnds, 1, 'single onPanEnd when turn+pinch coast settles');
  }

  // 2. Slow 2->1->0 lift within TWIN_LIFT with no run launched: still emits single onPanEnd at final lift
  {
    const slow = twoFingerHand(t, { kind: 'E' }, goRound(210, 220, 40, 0.02), { clock, gap: 32 });
    assert.equal(slow.ran, 0);
    assert.equal(slow.endsAtLift, 1, 'slow 2->1->0 with no run signals onPanEnd on final lift');
    assert.equal(slow.rig.panEnds, 1);
  }

  // 3. 2->1 where remaining finger stays down >100 ms, pans smoothly, and lifts
  {
    const rig = makeGestureRig({ kind: 'E' });
    const { canvas, D, pans } = rig;
    const ev = (type, id, x, y) => canvas.emit(type, { type, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, timeStamp: clock.now, target: canvas });
    ev('pointerdown', 1, 180, 220);
    ev('pointerdown', 2, 260, 220);
    for (let i = 1; i <= 4; i++) {
      clock.now += 16;
      ev('pointermove', 1, 180 + i * 2, 220);
      ev('pointermove', 2, 260 + i * 2, 220);
      D.step(clock.now, 16);
    }
    clock.now += 16;
    ev('pointerup', 2, 268, 220);
    assert.equal(rig.panEnds, 0, '2->1 lift while finger 1 holds must not trigger onPanEnd');
    clock.now += 120;
    D.step(clock.now, 16);
    assert.equal(rig.panEnds, 0, 'holding finger 1 stays active');
    const pansBefore = pans.length;
    for (let i = 1; i <= 4; i++) {
      clock.now += 16;
      ev('pointermove', 1, 188 + i * 10, 220);
      D.step(clock.now, 16);
    }
    ev('pointerup', 1, 228, 220);
    for (let i = 0; i < 600 && D.moving(); i++) { clock.now += 16; D.step(clock.now, 16); }
    assert.equal(D.moving(), false, 'remaining finger gesture settles cleanly');
    assert.ok(pans.length > pansBefore, 'remaining finger continues panning smoothly');
    assert.equal(rig.panEnds, 1, 'single onPanEnd when remaining finger finishes');
  }
});

test('n-1214-143546: twinSpin, twinZoom, and twinJoin clamp off-canvas extrapolated pivots to finger midpoint on E plane and H disc', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  for (const kind of ['E', 'H']) {
    const rig = makeGestureRig({ kind });
    const { canvas, D, turns } = rig;
    const ev = (type, id, x, y) => canvas.emit(type, { type, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, timeStamp: clock.now, target: canvas });
    // Tiny rotation (0.008 rad/frame) + slight upward/lateral drift inside TWIN_SLIDES projects chord center well outside 400x400 canvas.
    let cx = 210, cy = 220, a = 0;
    const r = 100;
    ev('pointerdown', 1, cx - r, cy);
    ev('pointerdown', 2, cx + r, cy);
    for (let i = 1; i <= 6; i++) {
      clock.now += 16;
      a += 0.015;
      cx += 3.5;
      ev('pointermove', 1, cx - r * Math.cos(a), cy - r * Math.sin(a));
      ev('pointermove', 2, cx + r * Math.cos(a), cy + r * Math.sin(a));
      D.step(clock.now, 16);
    }
    const turnsAtLift = turns.length;
    ev('pointerup', 1, cx - r * Math.cos(a), cy - r * Math.sin(a));
    ev('pointerup', 2, cx + r * Math.cos(a), cy + r * Math.sin(a));
    clock.now += 16;
    D.step(clock.now, 16);
    const spun = turns.slice(turnsAtLift);
    if (spun.length > 0) {
      for (const s of spun) {
        assert.ok(Math.abs(s.p[0]) <= 2 && Math.abs(s.p[1]) <= 2, `${kind} coast pivot must stay on canvas, got ${JSON.stringify(s.p)}`);
      }
    }
  }
});

test('n-1214-102640 / n-1214-141410: Safari 52-60ms wheel dispatch stalls, queued HID bursts, and rAF stalls smooth across E, H, S without wheel/zoom cadence pops', (t) => {
  const clock = { now: 1000 };
  t.mock.method(globalThis.performance, 'now', () => clock.now);
  const anoms = [];
  const stepDist = (kind, p) => (kind === 'H' ? Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) * 100
    : kind === 'S' ? Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) * 200
    : Math.hypot((p.to[0] - p.from[0]) * 100, (p.to[1] - p.from[1]) * 100));

  for (const kind of ['E', 'H', 'S']) {
    // 1. Queued HID timestamps (~16.7 ms apart) delivered in 52 ms dispatch bursts
    {
      const rig = makeGestureRig({ kind, scaleE: 100 });
      const { D, pans } = rig;
      anoms.length = 0;
      const fid = createFidelityTracker({ now: () => clock.now, onAnomaly: (a) => anoms.push(a) });
      let evT = clock.now, lastBurst = clock.now, sent = 0;
      const steps = [];
      for (let f = 0; f < 45; f++) {
        clock.now += 16.6667;
        if (clock.now - lastBurst >= 52) {
          while (evT <= clock.now) {
            D.wheel({ clientX: 210, clientY: 220, deltaMode: 0, deltaX: -8, deltaY: 12, wheelDeltaX: 24, wheelDeltaY: -36, timeStamp: evT, preventDefault() {} });
            evT += 16.6667;
            sent++;
          }
          lastBurst = clock.now;
        }
        const p0 = pans.length;
        D.step(clock.now, 16.6667);
        const stepPx = pans.slice(p0).reduce((s, p) => s + stepDist(kind, p), 0);
        steps.push(stepPx);
        fid.sampleDragCadence({ holding: false, moving: D.moving(), wheeling: true, wheelKind: D.wheelKind(), zooming: false, drew: true, stepPx, dtMs: 16.6667, t: clock.now });
      }
      assert.equal(fid.pops(), 0, `${kind} 52ms HID burst: 0 pops (anoms=${JSON.stringify(anoms)})`);
      assert.equal(anoms.filter((a) => a.kind === 'wheel-cadence-jerk').length, 0, `${kind} 52ms HID burst: 0 wheel-cadence-jerk`);
      const steady = steps.slice(12);
      const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
      const cv = Math.sqrt(steady.reduce((a, b) => a + (b - mean) ** 2, 0) / steady.length) / mean;
      assert.ok(cv < 0.08, `${kind} 52ms HID burst steady cv=${cv.toFixed(4)}`);
      assert.ok(sent > 20);
      for (let i = 0; i < 120 && D.moving(); i++) { clock.now += 16.6667; D.step(clock.now, 16.6667); }
      assert.equal(D.moving(), false, `${kind} settles cleanly`);
    }

    // 2. Alternating 16.7ms frames and 55ms stall + burst, plus simultaneous 53ms rAF stall
    {
      const rig = makeGestureRig({ kind, scaleE: 100 });
      const { D, pans } = rig;
      anoms.length = 0;
      const fid = createFidelityTracker({ now: () => clock.now, onAnomaly: (a) => anoms.push(a) });
      for (let f = 0; f < 45; f++) {
        let dt = 16.6667;
        if (f > 4 && f % 6 === 0) {
          dt = 50;
          clock.now += 53;
          D.wheel({ clientX: 210, clientY: 220, deltaMode: 0, deltaX: -24, deltaY: 36, wheelDeltaX: 72, wheelDeltaY: -108, timeStamp: clock.now - 35, preventDefault() {} });
          D.wheel({ clientX: 210, clientY: 220, deltaMode: 0, deltaX: -12, deltaY: 18, wheelDeltaX: 36, wheelDeltaY: -54, timeStamp: clock.now, preventDefault() {} });
        } else {
          clock.now += 16.6667;
          D.wheel({ clientX: 210, clientY: 220, deltaMode: 0, deltaX: -12, deltaY: 18, wheelDeltaX: 36, wheelDeltaY: -54, timeStamp: clock.now, preventDefault() {} });
        }
        const p0 = pans.length;
        D.step(clock.now, dt);
        const stepPx = pans.slice(p0).reduce((s, p) => s + stepDist(kind, p), 0);
        fid.sampleDragCadence({ holding: false, moving: D.moving(), wheeling: true, wheelKind: D.wheelKind(), zooming: false, drew: true, stepPx, dtMs: dt, t: clock.now });
      }
      assert.equal(fid.pops(), 0, `${kind} 53ms rAF+wheel burst: 0 pops (anoms=${JSON.stringify(anoms)})`);
      assert.equal(anoms.filter((a) => a.kind === 'wheel-cadence-jerk').length, 0, `${kind} 53ms rAF+wheel burst: 0 wheel-cadence-jerk`);
    }

    // 3. Safari gesturechange rotation + pinch with 50ms dispatch stalls (conserves exact total + 0 zoom pops + smooth turn)
    {
      const rig = makeGestureRig({ kind, scaleE: 100 });
      const { D, turns, zooms } = rig;
      anoms.length = 0;
      const fid = createFidelityTracker({ now: () => clock.now, onAnomaly: (a) => anoms.push(a) });
      D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, timeStamp: clock.now, preventDefault() {} });
      let rot = 0, logS = 0;
      const rotSteps = [];
      for (let f = 0; f < 40; f++) {
        clock.now += 16.6667;
        const mod = f % 4;
        if (mod === 0 || mod === 1) {
          rot += 2; logS += 0.025;
          D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: Math.exp(logS), rotation: rot, timeStamp: clock.now, preventDefault() {} });
        } else if (mod === 3) {
          rot += 4; logS += 0.05;
          D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: Math.exp(logS), rotation: rot, timeStamp: clock.now, preventDefault() {} });
        }
        const t0 = turns.length, z0 = zooms.length;
        D.step(clock.now, 16.6667);
        const turnPx = turns.slice(t0).reduce((s, x) => s + Math.abs(x.angle) * 200, 0);
        const zoomPx = zooms.slice(z0).reduce((s, z) => s + Math.abs(Math.log(z.factor)) * 300, 0);
        if (f >= 3) rotSteps.push(turnPx);
        fid.sampleDragCadence({ holding: false, moving: D.moving(), wheeling: true, wheelKind: 'pad', zooming: true, drew: true, stepPx: zoomPx, dtMs: 16.6667, t: clock.now });
      }
      assert.equal(fid.pops(), 0, `${kind} stalled gesturechange pinch: 0 pops`);
      assert.equal(anoms.filter((a) => a.kind === 'zoom-cadence-jerk').length, 0, `${kind} stalled gesturechange pinch: 0 zoom-cadence-jerk`);
      const maxRot = Math.max(...rotSteps), minRot = Math.min(...rotSteps);
      assert.ok(maxRot < 10 && minRot > 2, `${kind} stalled gesturechange rotation stays bounded (${minRot.toFixed(1)}..${maxRot.toFixed(1)} px) without 0->21 jump`);
      clock.now += 120;
      D.gesture({ type: 'gestureend', clientX: 210, clientY: 220, scale: Math.exp(logS), rotation: rot, timeStamp: clock.now, preventDefault() {} });
      for (let i = 0; i < 120 && D.moving(); i++) { clock.now += 16.6667; D.step(clock.now, 16.6667); }
      const totalRot = turns.reduce((s, x) => s + x.angle, 0);
      const totalZoom = zooms.reduce((s, z) => s * z.factor, 1);
      assert.ok(Math.abs(totalRot + (rot * Math.PI) / 180) < 1e-6, `${kind} conserved rotation ${totalRot}`);
      assert.ok(Math.abs(totalZoom - Math.exp(logS)) < 1e-4, `${kind} conserved pinch zoom ${totalZoom}`);
    }
  }
});

test('n-1217-161937: upright band (443x771) drag, slideBy, and wheel anchor pan vertically along endless axis with zero cross drift', () => {
  const W = 443, H = 771, S = W / Math.PI, cx = W / 2, cy = H / 2;
  const G = { chartId: 4, upright: true, W, H, cx, cy, y0: H, yTop: 0, xLeft: 0, xRight: W, S, SBase: S, originScale: S, Rpx: S, cosA: 0, sinA: 1 };
  const canvas = makeMockCanvas();
  const pans = [];
  const zooms = [];
  const rect = { left: 0, top: 0, width: W, height: H };
  const D = {
    kind: 'H',
    chart: 'band',
    scaleE: S,
    lockY: false,
    toPoint: (x, y) => {
      const bx = (cy - y) / S, by = (cx - x) / S;
      if (Math.abs(by) >= Math.PI / 2) return null;
      return { p: [Math.sinh(bx) / Math.cos(by), Math.tan(by), Math.cosh(bx) / Math.cos(by)] };
    },
  };
  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: () => rect,
      invalidateRect: () => {},
      getRpx: () => S,
      getCx: () => cx,
      getCy: () => cy,
      geom: () => G,
      scaleAt: () => S,
    },
    {
      onTap: () => {},
      onPan: (from, to) => pans.push({ from: from.slice(), to: to.slice() }),
      onPanEnd: () => {},
      onTurn: () => {},
      onZoom: (factor, x, y) => zooms.push({ factor, x, y }),
      onMotion: () => {},
      isWheelZoomKey: () => false,
      isPainting: () => false,
    },
  );

  // Pointer vertical drag & flick from (cx, cy) downward maps to pure -bx shift with zero by drift
  pans.length = 0;
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: cx, clientY: cy, button: 0, timeStamp: 100, preventDefault() {} });
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: cx, clientY: cy + 80, button: 0, timeStamp: 116, preventDefault() {} });
  D.step(116, 16);
  canvas.emit('pointerup', { pointerId: 1, pointerType: 'touch', clientX: cx, clientY: cy + 80, button: 0, timeStamp: 132, preventDefault() {} });
  for (let i = 1; i <= 15 && D.moving(); i++) D.step(132 + i * 16, 16);
  assert.ok(pans.length >= 1);
  const totalBxV = pans.reduce((s, p) => s + (p.to[0] - p.from[0]), 0);
  const totalByV = pans.reduce((s, p) => s + (p.to[1] - p.from[1]), 0);
  assert.ok(totalBxV < -0.1 && Math.abs(totalByV) < 1e-9, `vertical drag+coast gave dbx=${totalBxV}, dby=${totalByV}`);

  // Pointer horizontal drag across strip width maps to pure -by shift with zero bx drift
  pans.length = 0;
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: cx, clientY: cy, button: 0, timeStamp: 400, preventDefault() {} });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: cx + 40, clientY: cy, button: 0, timeStamp: 416, preventDefault() {} });
  D.step(416, 16);
  canvas.emit('pointerup', { pointerId: 2, pointerType: 'touch', clientX: cx + 40, clientY: cy, button: 0, timeStamp: 432, preventDefault() {} });
  for (let i = 1; i <= 15 && D.moving(); i++) D.step(432 + i * 16, 16);
  const totalBxH = pans.reduce((s, p) => s + (p.to[0] - p.from[0]), 0);
  const totalByH = pans.reduce((s, p) => s + (p.to[1] - p.from[1]), 0);
  assert.ok(Math.abs(totalBxH) < 1e-9 && totalByH < -0.05, `horizontal drag gave dbx=${totalBxH}, dby=${totalByH}`);

  // Trackpad/mouse wheel pan along vertical axis (deltaY < 0 -> fingers swipe down / screen -y -> -bx) with zero by drift
  pans.length = 0;
  canvas.emit('wheel', { clientX: cx, clientY: cy, deltaX: 0, deltaY: -120, deltaMode: 0, timeStamp: 700, preventDefault() {} });
  for (let i = 1; i <= 15 && D.moving(); i++) D.step(700 + i * 16, 16);
  assert.ok(pans.length >= 1);
  const wBx = pans.reduce((s, p) => s + (p.to[0] - p.from[0]), 0);
  const wBy = pans.reduce((s, p) => s + (p.to[1] - p.from[1]), 0);
  assert.ok(wBx < -0.1 && Math.abs(wBy) < 1e-9, `vertical wheel pan gave dbx=${wBx}, dby=${wBy}`);

  // Mouse wheel zoom anchors along vertical centerline x = cx, keeping pointer y
  zooms.length = 0;
  D.wheel({ clientX: cx + 60, clientY: cy - 120, deltaX: 0, deltaY: -120, deltaMode: 1, timeStamp: 2000, preventDefault() {} });
  for (let i = 1; i <= 40; i++) D.step(2000 + i * 16, 16);
  assert.ok(zooms.length >= 1);
  for (const z of zooms) assert.ok(Math.abs(z.x - cx) < 1e-9 && Math.abs(z.y - (cy - 120)) < 1e-9);
});
