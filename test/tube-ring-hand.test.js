// tube-ring-hand.test.js — a hand on the conformal ring of a tube (src/ring-chart.js): it goes round its middle, as the ring of a flat strip does, and that is a slide of the surface along its waist (page-camera.js, slideRound).
// The page's own camera, charts and hand, by a clock turned by hand (_pattern-hand.js): for the surfaces that have this view, on a screen that is wider than high and on one that is higher than wide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanDrift } from '../src/pan-drift.js';
import { IN_SIGHT } from '../src/place-hand.js';
import { cornerFrom } from '../src/chart-common.js';
import { holeRadius, ringOfPx, waistRadius } from '../src/ring-chart.js';
import { bandLineOf } from '../src/band-line.js';
import { clock, opens, patternUnder } from './_pattern-hand.js';
import { apart, drag, notches, swipe, twoFingers } from './_open-hand-helpers.js';

const TUBES = ['ff', 'fx', 'f*', '22f'], SIZES = [[1700, 900], [448, 720]], DEG = Math.PI / 180;
/** The surface on the ring; `at(turn, r)`: a place of the pane, so many degrees from the top as a clock goes and r of the rim's radius from the middle; `turned()`: how far round the ring has gone since then, degrees, by a place of it that is told by its surface. */
function on(sig, size) {
  const S = patternUnder(sig, { chart: 'ring', size, slides: true }), G = () => S.disc.hypGeom();
  const at = (turn, r) => { const { cx, cy, Rpx } = G(); return [cx + r * Rpx * Math.sin(turn * DEG), cy - r * Rpx * Math.cos(turn * DEG)]; }, angle = ([x, y]) => Math.atan2(x - G().cx, G().cy - y) / DEG;
  const lies = () => { const n = S.parts.charts.bandState(); return n && Math.max(Math.abs(n.depth), n.off); };
  const turned = () => { const from = waistRadius(G()) / G().Rpx, held = S.hold(at(0, from)); let was = 0; return () => { const now = angle(held()); was += (((now - was) % 360) + 540) % 360 - 180; return was; }; };
  return Object.assign(S, { G, at, angle, lies, turned });
}
const eachPane = (go) => { for (const sig of TUBES) for (const size of SIZES) go(on(sig, size), `${sig} at ${size.join(' by ')}`, size); };
const near = (a, b, by) => Math.abs(((a - b) % 360 + 540) % 360 - 180) < by;

test('a drag turns the ring by the angle that the hand goes round its middle, with a mouse, a finger and a pen, on the pattern and beside the rim, and by less in the hole (ring-hole.test.js); and the surface lies along its waist as it did', () => {
  eachPane((S, what) => {
    assert.ok(S.lies() < 1e-9, `${what}: it opens on its line`);
    for (const type of ['mouse', 'touch', 'pen']) for (const [from, r0, to, r1] of [[-20, 0.62, 35, 0.8], [100, 0.7, 60, 0.45], [200, 0.2, 240, 0.25], [30, 0.6, 75, 1.1]]) {
      const goes = S.turned(), lift = drag(S, S.at(from, r0), S.at(to, r1), { pointerType: type });
      assert.ok(r1 < S.G().hole ? goes() > 10 && goes() < 20 : near(goes(), to - from, 0.35), `${what}: a ${type} went ${to - from} degrees from ${r0} of the radius, and the ring ${goes()}`);
      lift(); S.frames(260);
    }
    assert.ok(S.lies() < 1e-7, `${what}: the line is ${S.lies()} off`);
  });
});

test('what a hand takes hold of stays under it all the way round; and a pull straight out or in does nothing', () => {
  eachPane((S, what) => {
    const r = waistRadius(S.G()) / S.G().Rpx, A = S.at(-60, r), held = S.hold(A);
    S.say('pointerdown', 1, A, { pointerType: 'mouse' }); S.frames();
    for (let k = 1; k <= 60; k++) { S.say('pointermove', 1, S.at(-60 + 7 * k, r), { pointerType: 'mouse' }); S.frames(); if (k % 12 === 0) { S.frames(14); assert.ok(apart(held(), S.at(-60 + 7 * k, r)) < 0.5, `${what}: ${7 * k} degrees on it stands at ${held()}`); } }
    S.say('pointerup', 1, S.at(360, r), { pointerType: 'mouse' });
  });
  eachPane((S, what) => {
    const goes = S.turned(), was = [S.G().cx, S.G().cy, S.page.view.patZoom];
    drag(S, S.at(130, 0.5), S.at(130, 0.9), { pointerType: 'mouse' })(); drag(S, S.at(130, 0.9), S.at(130, 0.5), { pointerType: 'touch' })(); S.frames(200);
    assert.ok(Math.abs(goes()) < 1e-6, `${what}: a pull straight out turned it by ${goes()}`);
    assert.deepEqual([S.G().cx, S.G().cy, S.page.view.patZoom], was);
  });
});

// (found by hands drawn from a seed, tools/lib/page-twin/walks.mjs, Tue 29 Dec 2026)
test('however far a finger goes round, at any Length, the page knows how far the plane has gone, and the view that is chosen next stands by its waist', () => {
  for (const sig of TUBES) for (const len of [2.4, 7]) {
    const S = on(sig, SIZES[1]), what = `${sig}, ${len} long`; opens(S, `k=${sig}&chart=ring`); const [[, id]] = S.sliders(); S.slide('len', id, len, true); S.frames(4); const r = waistRadius(S.G()) / S.G().Rpx;
    S.say('pointerdown', 1, S.at(0, r), { pointerType: 'touch' }); S.frames();
    for (let k = 1; k <= 70; k++) {
      S.say('pointermove', 1, S.at(11 * k, r), { pointerType: 'touch' }); S.frames();
      const g = S.page.view.gone; assert.ok(g.every(Number.isFinite) && Math.abs(g[8] * g[8] - g[2] * g[2] - g[5] * g[5] - 1) < 0.02 && Math.abs(g[4] - 1) < 1e-3, `${what}, ${11 * k} degrees round: ${g}`);
    }
    S.say('pointerup', 1, S.at(770, r), { pointerType: 'touch' }); S.frames(60);
    // (level, or on a round chart of 22f as that chart has it: with the point of the rim up that was up as it opened, page-charts.js, leaveBand)
    for (const chart of ['disc', 'log', 'ring', 'band', 'disc']) {
      S.parts.charts.setChart(chart); S.frames(4); const V = S.page.view.m.st.view, { n } = bandLineOf(S.page.view.m), turns = sig === '22f' && /disc|log/.test(chart);
      assert.ok(V.every(Number.isFinite) && Math.abs(n[2]) < 1e-5 && (turns || Math.abs(n[0]) < 1e-5), `${what}, then ${chart}: its waist by ${n}`);
    }
  }
});

test('a flick runs on round the ring the way that it was thrown, slower and slower, and comes to rest', () => {
  eachPane((S, what) => {
    for (const way of [1, -1]) {
      const goes = S.turned();
      S.say('pointerdown', 1, S.at(0, 0.62), { pointerType: 'touch' }); S.frames();
      for (let k = 1; k <= 7; k++) { S.say('pointermove', 1, S.at(way * 5 * k, 0.62), { pointerType: 'touch' }); S.frames(); }
      S.say('pointerup', 1, S.at(way * 35, 0.62), { pointerType: 'touch' });
      const steps = []; for (let k = 0, was = goes(); k < 6; k++) { S.frames(8); const now = goes(); steps.push(way * (now - was)); was = now; }
      assert.ok(steps[0] > 10 && steps.every((v, i) => !i || v < steps[i - 1]), `${what}: ${steps}`);
      S.frames(300); const end = goes(); S.frames(20);
      assert.ok(way * end > 60 && Math.abs(goes() - end) < 1e-9, `${what}: it ran ${end} degrees`);
      assert.ok(S.lies() < 1e-6, what);
    }
  });
});

test('two fingers on a trackpad turn it as one finger does that goes the same way there; and it runs on by itself no farther than they went', () => {
  eachPane((S, what) => {
    // (down on the right side is as a clock goes, and down on the left the other way: his note of Mon 7 Dec 2026, 10:12, of a frieze on its ring)
    for (const [turn, way] of [[90, 1], [-90, -1]]) {
      const goes = S.turned(), r = 0.6 * S.G().Rpx;
      swipe(S, 12, 0, -4, S.at(turn, 0.6)); S.frames(200);
      assert.ok(Math.abs(goes() - (way * 48) / r / DEG) < 0.2, `${what}: 48 px down at ${turn} degrees turned it by ${goes()}`);
      const across = S.turned(); swipe(S, 12, 4, 0, S.at(turn, 0.6)); S.frames(200);
      assert.ok(Math.abs(across()) < 0.2, `${what}: 48 px straight out turned it by ${across()}`);
    }
  });
});

test('two fingers turn it by as much as they go round, and zoom about the place between them', () => {
  eachPane((S, what) => {
    const goes = S.turned(), { cx, cy, Rpx } = S.G(), lift = twoFingers(S, [S.at(-90, 0.6), S.at(90, 0.6)], [S.at(-65, 0.6), S.at(115, 0.6)], { moves: 40 });
    assert.ok(near(goes(), 25, 0.8), `${what}: they went 25 degrees round, and it ${goes()}`);
    lift(); S.frames(300);
    const zoom = twoFingers(S, [S.at(-90, 0.5), S.at(90, 0.5)], [S.at(-90, 0.75), S.at(90, 0.75)], { moves: 40 });
    assert.ok(Math.abs(S.page.view.patZoom - 1.5) < 0.01 && apart([S.G().cx, S.G().cy], [cx, cy]) < 1 && Math.abs(S.G().Rpx / Rpx - 1.5) < 0.01, `${what}: at ${S.page.view.patZoom}, about ${[S.G().cx, S.G().cy]}`);
    zoom(); S.frames(200);
  });
});

test('a mouse\'s wheel zooms about the place under it, in and out again; in the hole about the nearest place of the waist; and two taps the same: never is there nothing in the pane', () => {
  eachPane((S, what, size) => {
    const inHole = (P) => apart(P, [S.G().cx, S.G().cy]) < holeRadius(S.G());
    for (const [turn, r] of [[40, 0.7], [-120, 0.55]]) {
      const P = S.at(turn, r), held = S.hold(P), was = [S.G().cx, S.G().cy];
      notches(S, 14, P);
      assert.ok(S.page.view.patZoom > 3 && S.page.view.patZoom < 7.9 && apart(held(), P) < 0.6, `${what} at ${turn}, ${r}: at ${S.page.view.patZoom} it stands at ${held()}, for ${P}`);
      notches(S, -14, P);
      assert.ok(Math.abs(S.page.view.patZoom - 1) < 1e-6 && apart([S.G().cx, S.G().cy], was) < 0.6, `${what} at ${turn}, ${r}: back at ${S.page.view.patZoom}, ${[S.G().cx, S.G().cy]}`);
    }
    for (const turn of [0, 170]) {
      const P = S.at(turn, 0.1), waist = S.at(turn, waistRadius(S.G()) / S.G().Rpx), held = S.hold(waist);
      assert.ok(inHole(P));
      for (let k = 0; k < 14 && inHole(P); k++) { const was = held(); notches(S, 1, P); assert.ok(apart(held(), was) < 0.6 && apart(was, waist) < 0.6, `${what} in the hole at ${turn}: at ${S.page.view.patZoom} the waist stands at ${held()}, for ${waist}`); }
      assert.ok(S.page.view.patZoom > 1.5, `${what}: out of the hole at ${S.page.view.patZoom}`);
      S.disc.setViewOffset(0, 0); S.parts.camera.setZoom(1); S.frames(4);
    }
    for (const r of [0.05, 0.68]) {
      const P = S.at(20, r), place = r < 0.3 ? S.at(20, waistRadius(S.G()) / S.G().Rpx) : P, held = S.hold(place);
      for (let k = 0; k < 2; k++) { S.say('pointerdown', 1, P, { pointerType: 'touch' }); S.wait(40); S.say('pointerup', 1, P, { pointerType: 'touch' }); S.wait(90); }
      S.frames(90);
      assert.ok(S.page.view.patZoom > 1.9 && apart(held(), place) < 0.6, `${what}: two taps at ${r}: ${S.page.view.patZoom}, ${held()}, for ${place}`);
      S.disc.setViewOffset(0, 0); S.parts.camera.setZoom(1); S.frames(4);
    }
    void size;
  });
});

test('the keys bring the place at the top of the ring nearer, up to eight times, and take it back; and wherever a hand puts the ring some of it is in the pane', () => {
  eachPane((S, what, size) => {
    const top = S.at(0, waistRadius(S.G()) / S.G().Rpx), held = S.hold(top), { cx, cy } = S.G(), [W, H] = size;
    const isIn = (of) => { const G = S.G(), far = cornerFrom(G.cx, G.cy, W, H), by = Math.hypot(G.cx - Math.min(W, Math.max(0, G.cx)), G.cy - Math.min(H, Math.max(0, G.cy))); assert.ok(far > holeRadius(G) + IN_SIGHT - 0.01 && by < G.Rpx - IN_SIGHT + 0.01, `${what}, ${of}: the ring from ${holeRadius(G)} to ${G.Rpx} px about ${[G.cx, G.cy]}`); };
    for (let k = 0; k < 30; k++) { S.disc.zoomBy(0.12); S.frames(8); isIn('+'); }
    S.frames(60);
    assert.ok(Math.abs(S.page.view.patZoom - 8) < 1e-6 && apart(held(), top) < 1, `${what}: at ${S.page.view.patZoom}, ${held()}, for ${top}`);
    for (let k = 0; k < 60 && S.page.view.patZoom > 1.0001; k++) { S.disc.zoomBy(Math.max(-0.12, -Math.log(S.page.view.patZoom))); S.frames(10); isIn('−'); }
    S.frames(60);
    assert.ok(apart([S.G().cx, S.G().cy], [cx, cy]) < 1, `${what}: back about ${[S.G().cx, S.G().cy]}`);
    for (const zoom of [0.35, 1, 2.5, 8]) for (const go of [[2, 0], [-2, 0.3], [0, 2], [0.2, -2], [0, 0]]) {
      S.disc.setViewOffset(0, 0); S.parts.camera.setZoom(zoom); S.frames(2); isIn(`opened at ${zoom}`);
      const A = [0.5 * W, 0.5 * H]; for (let k = 0; k < 6; k++) { drag(S, A, [A[0] + go[0] * W, A[1] + go[1] * H], { pointerType: 'mouse', altKey: true, moves: 6, stay: 12 })(); S.frames(4); }
      isIn(`at ${zoom}, by ${go}`);
    }
  });
});

// (in the ring's own middle there is its hole. Three times as near about that, a Length of .8 or 5 had left the ring in the corners of the pane alone, or nothing of it)
test('brought nearer by a word that tells no place, an address\'s or the zoom of the view before, it keeps the top of its waist where that stands at one, as the keys do; and a slider of the Length leaves what is in the middle of the pane there', () => {
  eachPane((S, what, [W, H]) => {
    const top = () => S.at(0, waistRadius(S.G()) / S.G().Rpx), was = top(), sig = what.split(' ')[0], stood = (of) => assert.ok(apart(top(), was) < 0.01, `${what}, ${of}: the top of the waist stands at ${top()}, and stood at ${was}`);
    for (const zoom of [3, 8, 1.6, 0.6, 1]) { S.parts.camera.setZoom(zoom); S.frames(2); if (zoom >= 1) stood(`zoomed to ${zoom}`); assert.ok(zoom >= 1 || apart([S.G().cx, S.G().cy], [W / 2, H / 2]) < 1e-6); }
    opens(S, `k=${sig}&chart=ring&z=3`); assert.equal(S.page.view.patZoom, 3); stood('opened by an address');
    opens(S, `k=${sig}&chart=ring&z=3&pan=0.5_0.25`); assert.ok(Math.abs(S.G().cx - W / 2 - 0.5 * S.G().RpxBase) < 1e-6 && Math.abs(S.G().cy - H / 2 - 0.25 * S.G().RpxBase) < 1e-6, `${what}: an address that tells its place has it`);
    opens(S, `k=${sig}&chart=band&z=3`); S.parts.charts.setChart('ring'); S.frames(2); assert.equal(S.page.view.patZoom, 3); stood('taken after the band');
    S.disc.zoomBy(0.4); S.frames(60); stood('and by a key');
    S.parts.charts.setChart('disc'); S.frames(2); assert.ok(apart([S.G().cx, S.G().cy], [W / 2, H / 2]) < 1e-6, `${what}: the disc has its own middle there`);
    S.parts.charts.setChart('ring'); S.parts.camera.setZoom(1); S.frames(2); assert.ok(apart([S.G().cx, S.G().cy], [W / 2, H / 2]) < 1e-6);
    const [[, id, len]] = S.sliders(), inMiddle = () => { const [x, y] = ringOfPx(S.G(), W / 2, H / 2); return [x * S.G().rn / DEG, y]; };
    for (const [turn, r] of [[0, 0.66], [130, 0.6]]) {
      S.disc.setViewOffset(0, 0); S.parts.camera.setZoom(1); S.frames(2); notches(S, 13, S.at(turn, r));
      const a = inMiddle();
      for (const by of [1.35, 0.7, 1]) { S.slide('len', id, by * len); S.frames(2); const b = inMiddle(); assert.ok(near(a[0], b[0], 0.01) && Math.abs(a[1] - b[1]) < 1e-6, `${what}: in the middle was ${a}, and at ${by} of the Length ${b}`); }
    }
    S.disc.setViewOffset(0, 0); S.parts.camera.setZoom(1); S.slide('len', id, 1.3 * len); S.frames(2);
    assert.ok(apart([S.G().cx, S.G().cy], [W / 2, H / 2]) < 1e-6, `${what}: and one that stands in the middle stays there`);
  });
});

test('Alt takes the whole ring along in its pane and turns nothing; Shift turns it about its middle', () => {
  eachPane((S, what) => {
    assert.deepEqual(S.disc.goesIn(), [true, true]);
    const goes = S.turned(), A = S.at(80, 0.6), B = [A[0] - 50, A[1] + 34], { cx, cy } = S.G();
    drag(S, A, B, { pointerType: 'mouse', altKey: true })(); S.frames(30);
    assert.ok(apart([S.G().cx - cx, S.G().cy - cy], [-50, 34]) < 0.5 && Math.abs(goes()) < 1e-6, `${what}: ${[S.G().cx - cx, S.G().cy - cy]}, turned by ${goes()}`);
    const by = S.turned(), P = S.at(100, 0.7), Q = S.at(140, 0.7); drag(S, P, Q, { pointerType: 'mouse', shiftKey: true })(); S.frames(60);
    assert.ok(near(by(), 40, 6) && S.lies() < 1e-7, `${what}: Shift turned it by ${by()}`);
  });
});

test('a slider of the Length leaves the place at the top of the ring where it is, and its waist; the ring grows wider or thinner, and still closes', () => {
  eachPane((S, what) => {
    for (const [kind, id, v] of S.sliders()) {
      if (kind !== 'len') continue;
      const hole = () => S.G().hole, was = hole();
      for (const k of [1.2, 0.7, 1.6]) {
        S.slide(kind, id, v * k); S.slide(kind, id, v * k * 1.01, true); S.frames(3);
        assert.ok(S.lies() < 1e-5 && Math.abs(S.G().len - v * k * 1.01) < 1e-9 && S.G().repeats === 8, `${what}: at a Length of ${v * k} the line is ${S.lies()} off, and the ring is of ${S.G().repeats} times ${S.G().len}`);
        assert.ok((hole() - was) * (k - 1) > 0, `${what}: ${hole()} of the rim is the hole at ${v * k}, and it was ${was}`);
      }
    }
  });
});

test('the page\'s own meter of a hand\'s drift finds none on the ring', () => {
  for (const size of SIZES) {
    const S = on('22f', size), alerts = [], meter = createPanDrift({ now: () => clock.now, frame: () => clock.now, emit: (kind, e) => { alerts.push({ kind, ...e }); return true; } });
    S.parts.meters.getPanDrift = () => meter;
    for (const [from, to] of [[-30, 60], [170, 250]]) { drag(S, S.at(from, 0.6), S.at(to, 0.7), { pointerType: 'mouse' })(); S.frames(60); }
    assert.ok(meter.snapshot().samples > 10 && meter.snapshot().maxErrorPx < 0.02 && !alerts.length, `${size}: ${JSON.stringify(meter.snapshot())}, ${JSON.stringify(alerts[0])}`);
  }
});
