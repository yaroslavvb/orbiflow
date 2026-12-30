// strip-hand.test.js — a hand on the geodesic strip (src/strip-chart.js): along the surface's own line it slides the surface, and up and down its ends the picture in its pane (page-camera.js, slideStrip); a zoom is about the place under it.
// The page's own camera, charts and hand, by a clock turned by hand (_pattern-hand.js): for the surfaces that have this view, on a screen that is wider than high and on one that is higher than wide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stripSides } from '../src/strip-chart.js';
import { FUNNEL_DEPTH_MAX } from '../src/model.js';
import { mdot } from '../src/hyp.js';
import { createPanDrift } from '../src/pan-drift.js';
import { clock, patternUnder } from './_pattern-hand.js';
import { apart, drag, notches, swipe, twoFingers } from './_open-hand-helpers.js';

const TUBES = ['ff', 'fx', 'f*', '22f'], SIZES = [[1700, 900], [448, 720]];
/** The surface on the strip, and its line as it lies in the picture: how far off level, and how far from the strip's own. */
function on(sig, size) {
  const S = patternUnder(sig, { chart: 'geodesic', size, slides: true });
  return Object.assign(S, { lies: () => { const n = S.parts.charts.bandState(); return n && Math.max(Math.abs(n.depth), n.off); }, G: () => S.disc.hypGeom(), off: () => S.disc.lineAside() });
}
const eachPane = (go) => { for (const sig of TUBES) for (const size of SIZES) go(on(sig, size), `${sig} at ${size.join(' by ')}`, size); };
const far = ([W, H], x, y) => [W * x, H * y];

test('what a hand takes hold of stays under it, along the line and off it, with a mouse, a finger, a pen and two fingers; and the line lies level all the way, the strip\'s own', () => {
  eachPane((S, what, size) => {
    S.page.print.kind = 'jets';                                                                  // (which goes out to the ends, and a hand with it)
    assert.ok(S.lies() < 1e-9, `${what}: it opens on its line`);
    const A = far(size, 0.4, 0.55);
    for (const [type, B] of [['mouse', far(size, 0.75, 0.4)], ['touch', far(size, 0.2, 0.7)], ['pen', far(size, 0.62, 0.6)]]) {
      const held = S.hold(A), lift = drag(S, A, B, { pointerType: type });
      assert.ok(apart(held(), B) < 0.6, `${what}: a ${type} had it at ${B}, and it stands at ${held()}`);
      lift(); S.frames(240);
    }
    const P = far(size, 0.5, 0.5), Q = far(size, 0.62, 0.42), held = S.hold(P), was = S.G().S, lift = twoFingers(S, [[P[0] - 60, P[1]], [P[0] + 60, P[1]]], [[Q[0] - 78, Q[1] + 6], [Q[0] + 78, Q[1] - 6]]);
    assert.ok(apart(held(), Q) < 1.5, `${what}: two fingers had it at ${Q}, and it stands at ${held()}`);
    assert.ok(Math.abs(S.G().S / was - Math.hypot(156, 12) / 120) < 0.02, `${what}: and it grew as they went apart: ${S.G().S / was}`);
    lift(); S.frames(240);
    assert.ok(S.lies() < 1e-6, `${what}: the line is ${S.lies()} off`);
  });
});

test('a wheel zooms about the place under the pointer, in and out again, and a swipe goes as far as the fingers', () => {
  eachPane((S, what, size) => {
    const P = far(size, 0.7, 0.35), held = S.hold(P);
    notches(S, 3, P);
    assert.ok(S.page.view.patZoom > 1.3 && apart(held(), P) < 0.5, `${what}: at ${S.page.view.patZoom} it stands at ${held()}`);
    notches(S, -3, P);
    assert.ok(Math.abs(S.page.view.patZoom - 1) < 1e-6 && apart(held(), P) < 0.8, `${what}: back at ${S.page.view.patZoom}, ${held()}`);
    const Q = far(size, 0.5, 0.5), it = S.hold(Q);
    swipe(S, 12, 9, -4, Q); S.frames(200);
    const [x, y] = it();
    assert.ok(Math.abs(x - Q[0] + 108) < 4 && Math.abs(y - Q[1] - 48) < 4, `${what}: 108 px and 48 of a swipe brought it from ${Q} to ${[x, y]}`);
    assert.ok(S.lies() < 1e-6, what);
  });
});

/** Thrown up the ends or down them (`way`) again and again, till it goes no farther. */
function thrown(S, size, way) {
  const A = far(size, 0.5, 0.5), B = size[1] > size[0] ? [A[0] + way * 0.4 * size[0], A[1]] : [A[0], A[1] + way * 0.4 * size[1]];
  for (let i = 0; i < 12; i++) {
    S.say('pointerdown', 1, A, { pointerType: 'touch' }); S.frames();
    for (let k = 1; k <= 6; k++) { S.say('pointermove', 1, A.map((v, j) => v + ((B[j] - v) * k) / 6), { pointerType: 'touch' }); S.frames(); }
    S.say('pointerup', 1, B, { pointerType: 'touch' }); S.frames(60);
  }
  return stripSides(S.G());
}
test('no throw takes the pattern out of the pane, as in every other view, and with a print that goes out to the ends the last of it comes to the middle: up and down, from half the size to eight times', () => {
  eachPane((S, what, size) => {
    for (const [print, far1] of [['chain', false], ['pebbles', false], ['clocks', false], ['jets', true], ['waves', true], ['draw', true]]) for (const zoom of far1 || print === 'chain' ? [0.5, 1, 1.5, 2, 4, 8] : [2]) for (const way of [1, -1]) {
      S.page.print.kind = print; S.disc.setViewOffset(0, 0); S.parts.camera.setZoom(zoom); S.frames(10);
      const [lo, hi] = thrown(S, size, way), near = Math.max(0, lo, -hi), off = (way * (lo + hi)) / 2;
      assert.ok(Math.abs(S.page.view.patZoom - zoom) < 1e-9 && off > 1.49, `${what} at ${zoom}, ${print}: from ${lo} to ${hi}`);
      // (every print has something at the line, and all but the Weave of ff .3 off it; and the last of the Jets is 2.45 off it. Nearer by a throw into an end is as deep as into a funnel elsewhere)
      if (far1) assert.ok(Math.abs(off - 2.5) < 1e-9, `${what} at ${zoom}, ${print}: the middle is ${off} off the line`);
      else assert.ok(zoom <= 2 ? near <= (zoom <= 1.5 ? 0 : 0.2501) : Math.abs(off - FUNNEL_DEPTH_MAX) < 1e-9, `${what} at ${zoom}, ${print}: the nearest place of the pane is ${near} off the line, and its middle ${off}`);
    }
  });
});

test('the page\'s own meter of a hand\'s drift finds none on the strip: not along the line, nor off it, nor where a throw comes to the end of its way', () => {
  for (const size of SIZES) {
    const S = on('22f', size), alerts = [], meter = createPanDrift({ now: () => clock.now, frame: () => clock.now, emit: (kind, e) => { alerts.push({ kind, ...e }); return true; } });
    S.parts.meters.getPanDrift = () => meter;
    drag(S, far(size, 0.4, 0.55), far(size, 0.62, 0.45), { pointerType: 'mouse' })(); S.frames(60);
    const held = { ...meter.snapshot() };
    assert.ok(held.samples > 10 && held.maxErrorPx < 0.01, `${size}: ${JSON.stringify(held)}`);
    for (const way of [1, -1]) thrown(S, size, way);
    assert.ok(alerts.length === 0 && meter.snapshot().samples > held.samples && meter.snapshot().maxErrorPx < 0.01, `${size}: ${JSON.stringify(meter.snapshot())}, ${JSON.stringify(alerts[0])}`);
  }
});

test('a wheel zooms about a place of the last Jets, from home and from where a throw has the picture, and keeps it under the pointer all the way in; and then a slide goes out to it, and back at once', () => {
  eachPane((S, what, size) => {
    const upright = size[1] > size[0], at = (d) => { const G = S.G(); return upright ? [G.cx - G.S * d, 0.4 * size[1]] : [0.4 * size[0], G.cy - G.S * d]; };
    for (const first of [0, 1]) {
      S.page.print.kind = 'jets'; S.parts.camera.setZoom(1); S.disc.setViewOffset(0, 0); S.frames(10);
      if (first) thrown(S, size, 1);
      const P = at(2.4), held = S.hold(P);
      for (let i = 0; i < 40 && S.page.view.patZoom < 7.9; i++) { notches(S, 1, P); assert.ok(apart(held(), P) < 0.6, `${what}, ${first ? 'thrown' : 'home'}: at ${S.page.view.patZoom.toFixed(2)} it stands at ${held()}, for ${P}`); }
      assert.ok(S.page.view.patZoom > 7.9, `${what}: ${S.page.view.patZoom}`);
      const was = S.off(), [dx, dy] = upright ? [0.3 * size[0], 0] : [0, 0.3 * size[1]], M = far(size, 0.5, 0.5);
      drag(S, M, [M[0] + dx, M[1] + dy], { pointerType: 'mouse' })(); S.frames(30);
      assert.ok(S.off() >= was - 1e-9 && S.off() <= 2.5 + 1e-9, `${what}: slid outward from ${was} to ${S.off()}`);
      const it = S.hold(M); drag(S, M, [M[0] - dx, M[1] - dy], { pointerType: 'mouse' })(); S.frames(30);
      assert.ok(apart(it(), [M[0] - dx, M[1] - dy]) < 1, `${what}: and back it stands at ${it()}`);
    }
  });
});

test('the picture goes up and down the ends till its line is a quarter of a unit inside the pane\'s edge, and along the line for ever; a hand that turns it turns nothing', () => {
  eachPane((S, what, size) => {
    const upright = size[1] > size[0], A = far(size, 0.5, 0.5), ways = upright ? [[0.45, 0], [-0.45, 0]] : [[0, 0.45], [0, -0.45]];
    for (const [x, y] of ways) {
      for (let i = 0; i < 12; i++) { drag(S, A, [A[0] + x * size[0], A[1] + y * size[1]], { moves: 6, stay: 12 })(); S.frames(60); }
      const [lo, hi] = stripSides(S.G());
      assert.ok(Math.abs(Math.abs((lo + hi) / 2) - 2.25) < 1e-6, `${what}: the middle of the picture is ${(lo + hi) / 2} off the line`);
      assert.ok(Math.abs(S.off() - (lo + hi) / 2) < 1e-9, what);
    }
    const turned = S.turning(), P = far(size, 0.5, 0.5);
    twoFingers(S, [[P[0] - 80, P[1]], [P[0] + 80, P[1]]], [[P[0] - 60, P[1] + 50], [P[0] + 60, P[1] - 50]])(); S.frames(60);
    S.parts.camera.turnPattern(S.disc.toPoint(...P).p, 0.5);
    assert.ok(Math.abs(turned()) < 1e-6, `${what}: turned by ${turned()} degrees`);
    // (a long way along the line: the surface comes round again and again, and its line is where it was)
    const [dx, dy] = upright ? [0, 0.4 * size[1]] : [0.4 * size[0], 0];
    for (let i = 0; i < 25; i++) { drag(S, A, [A[0] + dx, A[1] + dy], { moves: 6, stay: 12 })(); S.frames(20); }
    assert.ok(S.lies() < 1e-5, `${what}: after ${25 * Math.hypot(dx, dy)} px along the line it is ${S.lies()} off`);
  });
});

test('Play has the two ways of the line there, on its dial and in what it does, and goes as many px a second as on the band', () => {
  for (const sig of TUBES) for (const size of SIZES) {
    const [strip, band] = ['geodesic', 'band'].map((chart) => {
      const S = patternUnder(sig, { chart, size, slides: true, plays: true }), { play } = S.parts;
      play.goOn(true); S.frames(60);
      const was = S.page.view.trip; S.frames(30);
      return { ticks: play.pathTicks(), pace: ((S.page.view.trip - was) * S.disc.hypGeom().S) / 30 };
    });
    assert.equal(strip.ticks.length, 2, `${sig} at ${size}: ${strip.ticks}`);
    assert.deepEqual(strip.ticks, band.ticks, `${sig} at ${size}`);
    assert.ok(strip.pace > 0.5 && Math.abs(strip.pace / band.pace - 1) < 0.02, `${sig} at ${size}: ${strip.pace} px a picture, and ${band.pace} on the band`);
  }
});

// (until Tue 29 Dec 2026 each end went the other way, on the band and here, where on every other chart it goes its own. And from a Length of 4.2 on the way along the cut took the whole picture away: its line was told by a seam twenty-five units off)
test('the right end of the dial has the picture go to the right and the left one to the left, on the band and on the strip; and by the way along the cut the line stays level at every Length', () => {
  for (const sig of TUBES) for (const chart of ['band', 'geodesic']) for (const len of [0.8, 2.4, 5, 7]) {
    const S = patternUnder(sig, { chart, size: SIZES[0], slides: true, plays: true }), { play, charts, openHand } = S.parts, { moved } = openHand, off = () => { const n = charts.bandState(); return Math.max(Math.abs(n.depth), n.off); };
    let slid = 0; openHand.moved = (M) => { slid += Math.asinh(M[2]); moved(M); };
    S.slide('len', S.sliders()[0][1], len, true); S.frames(4); play.goOn(true);
    for (const [dir, way] of [[0, 1], [180, -1], ['cut', 0]]) {
      play.setPath({ rate: 1, dir }); S.frames(180); const was = slid; S.frames(120); const went = slid - was;
      assert.ok((way ? way * went > 0.05 : Math.abs(went) > 0.05) && off() < 1e-6, `${sig} ${len} long on the ${chart}, dir ${dir}: ${went} units to the right in 2 s, and its line ${off()} off level`);
    }
  }
});

test('thrown along its line again and again while Play goes, the picture keeps that line level, and Play goes on along it', () => {
  for (const sig of TUBES) for (const size of [[930, 443], [443, 960]]) {
    const S = patternUnder(sig, { chart: 'geodesic', size, slides: true, plays: true }), [W, H] = size, upright = H > W, { play, charts, camera } = S.parts, off = () => { const n = charts.bandState(); return Math.max(Math.abs(n.depth), n.off); };
    camera.setZoom(W > H ? 0.5 : 1); play.goOn(true); S.frames(20);
    for (let k = 0; k < 8; k++) {
      let P = upright ? [0.45 * W, 0.15 * H] : [0.15 * W, 0.4 * H];
      S.say('pointerdown', 1, P); S.frames(); for (let i = 0; i < 5; i++) { P = upright ? [P[0] + 1, P[1] + 0.11 * H] : [P[0] + 0.11 * W, P[1] - 1]; S.say('pointermove', 1, P); S.frames(); } S.say('pointerup', 1, P);
      for (let i = 0; i < 6; i++) { S.frames(5); assert.ok(off() < 1e-6, `${sig} at ${size}: in throw ${k + 1} its line is ${off()} off level`); }
    }
    S.frames(300);
    const was = S.page.view.trip; S.frames(10);
    assert.ok(play.getPlay() && off() < 1e-6 && S.page.view.trip - was > 0.05, `${sig} at ${size}: Play goes on, ${S.page.view.trip - was} units in ten pictures, with its line ${off()} off level`);
  }
});

test('the hand with Alt takes the whole picture up and down its ends, and along the line it slides the surface: no way is dead', () => {
  eachPane((S, what, size) => {
    const upright = size[1] > size[0];
    assert.deepEqual(S.disc.goesIn(), upright ? [true, false] : [false, true], what);
    const A = far(size, 0.5, 0.5), B = [A[0] + 60, A[1] - 70], held = S.hold(A), was = S.off(), lift = drag(S, A, B, { pointerType: 'mouse', altKey: true });
    assert.ok(apart(held(), B) < 1, `${what}: ${held()}, for ${B}`);
    assert.ok(Math.abs(Math.abs(S.off() - was) - (upright ? 60 : 70) / S.G().S) < 0.02, `${what}: ${S.off()} off the line`);
    lift(); S.frames(30);
  });
});

test('a slider of the surface\'s Length leaves its line where it is, level and in the strip\'s middle, and the picture where a hand has shifted it', () => {
  eachPane((S, what, size) => {
    const A = far(size, 0.5, 0.5), up = size[1] > size[0] ? [A[0] + 90, A[1]] : [A[0], A[1] + 90];
    drag(S, A, up, { pointerType: 'mouse' })(); S.frames(30);
    const off = S.off();
    assert.ok(Math.abs(off) > 0.3, `${what}: ${off} off the line`);
    for (const [kind, id, v] of S.sliders()) {
      if (kind !== 'len') continue;
      for (const k of [1.2, 0.7, 1.6]) { S.slide(kind, id, v * k); S.slide(kind, id, v * k * 1.01, true); S.frames(3); assert.ok(S.lies() < 1e-5, `${what}: at a Length of ${v * k} the line is ${S.lies()} off`); }
    }
    assert.ok(Math.abs(S.off() - off) < 1e-9, `${what}: ${S.off()} off it, and it was ${off}`);
    const { p } = S.disc.toPoint(...A);
    assert.ok(mdot(p, p) < 0);
  });
});
