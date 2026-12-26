// flow-pops.test.js: what the meter counts of the pictures of a flow, shown to it on a card in plain Node (test/support/meter-card.js).
// Found in the pass over the full app of 24 to 26 Dec 2026 (Hub #570). The Jets far inside a zoom counted a pop where nothing leaps: their
// ink goes across the window there in half a dozen pictures, and the meter took eight of them together, or twenty-four on a phone, and held
// them against the eight before and after. For the same reason it missed a leap among quick pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFidelityTracker } from '../src/fidelity.js';
import { createSceneSample } from '../src/scene-sample.js';
import { meterCard, smallPicture } from './support/meter-card.js';

const PICTURE_MS = 1000 / 60, smooth = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** `n` pictures of a flow, the i-th as light(i, u, v) says. */
const film = (n, light) => Array.from({ length: n }, (_, i) => smallPicture((u, v) => light(i, u, v)));
/**
 * A film told to the meter as the page does it (src/scene-sample.js): `together` of its pictures go in one transfer, each looked at or, on a
 * phone, one of a third of the transfers. `told(i)`: what is told of picture i beside that (null: it never came). → [kind, picture] of each pop.
 */
function counted(pictures, { together = 8, phone = together > 8, told = () => ({}) } = {}) {
  let now = 1000;
  const meter = createFidelityTracker({ nowFn: () => now, spatialStats: true, log: 100 });
  assert.ok(meter.attachGL(meterCard(), {}));
  for (let i = 0; i < pictures.length; i++, now += PICTURE_MS) {
    const own = told(i);
    if (!own) continue;
    meter.sampleMetrics({ ppt: 1, simPpt: 1, source: 'fluid-h' });
    meter.sampleFrame({ picture: pictures[i] }, 1200, 800, {
      t: now, deferReadback: true, maxBatchFrames: together, lookEach: !phone, skipStats: phone && Math.floor(i / together) % 3 > 0,
      moving: true, speedPx: 4, wayPx: 0, flowPx: 0, shiftUv: [0, 0], zoomRatio: 1, warpZoom: 1, rotRad: 0, aspect: 1.5, discMask: [0, 0, 0], ...own,
    });
    meter.pollReadback(now, {});
  }
  now += 1000; meter.pollReadback(now, { flush: true }); meter.pollReadback(now);
  return meter.get().events.map((e) => [e.kind, Math.round((e.t - 1000) / PICTURE_MS)]);
}

/** The same film in the rhythm of a computer and in that of a phone: both have to count these. */
const counts = (pictures, pops, what, more = {}) => { for (const together of [8, 24]) assert.deepEqual(counted(pictures, { ...more, together }), pops, `${what}, ${together} together`); };

/** Dark ink, and from picture `from` on light ink that comes over the window from the left, a fifth of it a picture. */
const front = (from) => (i, u) => 0.08 + 0.6 * smooth((0.2 * (i - from) - u) / 0.45 + 0.5);

test('the ink that goes across the window in half a dozen pictures is no pop, eight together or twenty-four', () => {
  // (now it comes as a transfer begins, and now in the middle of one)
  for (const from of [40, 45]) counts(film(90, front(from)), [], `from picture ${from} on`);
  counts(film(90, (i, u) => 0.4 + 0.3 * Math.sin(6 * u - 0.6 * i)), [], 'one after another');
});

test('a picture that leaps is a pop, and it is told of the very picture that leapt', () => {
  for (const at of [41, 60]) {
    // (the ink has stood behind, and is all at once where it belongs)
    counts(film(90, (i, u) => (i < at ? 0.1 : 0.45) + 0.05 * smooth(u + 0.01 * i)), [['visual-jump', at]], `at picture ${at}`);
  }
});

test('a leap among quick pictures is found, and so is one picture that is another one for itself alone', () => {
  // the ink goes on all the time, now quicker and now slower: at its quickest a picture changes by more than the leap
  const gone = (i) => 0.35 * i + 3 * Math.sin(i / 7), flows = (way) => (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - way(i));
  counts(film(110, flows(gone)), [], 'it flows');
  counts(film(110, flows((i) => gone(i) + (i < 66 ? 0 : 0.6))), [['visual-jump', 66]], 'it leaps');
  counts(film(110, flows((i) => gone(i) - (i === 66 ? 0.6 : 0))), [['visual-jump', 66]], 'it falls back for one picture');
});

test('a picture that comes late shows the way and the time of two or three, and is no pop', () => {
  const late = (i) => i % 11 === 5 || i % 29 === 7 || i % 29 === 8, pace = (i, px) => px * (1 + (late(i - 1) ? 1 + (late(i - 2) ? 1 : 0) : 0));
  const pictures = film(110, (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - 0.5 * i));
  counts(pictures, [], 'the flow alone goes on', { told: (i) => (late(i) ? null : {}) });
  counts(pictures, [], 'under a hand', { told: (i) => (late(i) ? null : { speedPx: pace(i, 14), wayPx: pace(i, 14), flowPx: pace(i, 14), shuttering: true }) });
});

test('a zoom that goes by steps, with pictures between them that stand, has no pop in it, and one step alone is one', () => {
  // (the picture is another one after each step, as finer lines come into it, and has the same light)
  const stepped = (every, n) => (i, u, v) => 0.4 + 0.3 * Math.sin(2 * Math.PI * (u + v) - 1.4 * Math.min(n, Math.floor(i / every)));
  const told = (every, n) => (i) => (i % every || i / every > n || !i ? {} : { speedPx: 54, wayPx: 54, flowPx: 6, zooming: true });
  for (const every of [3, 5]) counts(film(90, stepped(every, 99)), [], `a step in each ${every}th picture`, { told: told(every, 99) });
  counts(film(90, stepped(45, 1)), [['visual-jump', 45]], 'one step', { told: told(45, 1) });
});

test('the first picture of a hand that sets out, and the one in which a finger stops a slow run, are no pops: its blur comes and goes', () => {
  // stripes that stand sharp, and are soft along the way of a hand that goes 14 px a picture. The pace that a flow is told with runs out by and by.
  const goes = (i) => i > 30 && i <= 60, pictures = film(90, (i, u) => 0.4 + 0.3 * (goes(i) ? 0.45 : 1) * Math.sin(50 * u - 0.58 * Math.max(0, Math.min(i, 60) - 30)));
  const told = (i) => ({ speedPx: goes(i) ? 14 : i > 60 ? Math.max(4, 12 * 0.8 ** (i - 61)) : 4, wayPx: goes(i) ? 14 : 0, flowPx: goes(i) ? 14 : 0, shiftUv: goes(i) ? [0.0116, 0] : [0, 0], shuttering: goes(i) });
  for (const isUhPlane of [false, true]) counts(pictures, [], isUhPlane ? 'the half-plane' : 'a disc', { told: (i) => ({ ...told(i), isUhPlane }) });
  // (nor where the page changes the quality as the hand sets out, for which there is a stricter measure)
  counts(pictures, [], 'with a change of the quality', { told: (i) => ({ ...told(i), ...(i === 31 && { causeHint: 'tier-change', flushReadback: true }) }) });
});

test('a pencil that is set down is no pop, and the same light of itself is one', () => {
  const dab = (i, u, v) => 0.3 + (i >= 40 && Math.hypot(1.5 * (u - 0.37), v - 0.37) < 0.085 ? 0.65 : 0);
  counts(film(80, dab), [], 'a dab', { told: (i) => ({ painted: i >= 40 && i < 50 }) });
  assert.ok(counted(film(80, dab)).some(([kind, at]) => kind === 'visual-jump' && at === 40), 'of itself');
});

test('a light that comes up over eight pictures that were not looked at is no pop', () => {
  assert.deepEqual(counted(film(80, (i) => 0.3 + 0.12 * smooth((i - 40) / 8)), { told: (i) => ({ skipStats: i >= 40 && i < 48 }) }), []);
});

test('a hand that turns back within one picture, or is much slower at once, is no pop: each picture stands in the middle of its own way', () => {
  for (const [name, way] of [['back', (i) => (i < 45 ? 28 : -28)], ['to and fro', (i) => (Math.floor(i / 15) % 2 ? -28 : 28)], ['let go at two thirds of the pace', (i) => (i < 45 ? 84 : 50)]]) {
    const at = [0]; for (let i = 1; i < 90; i++) at.push(at[i - 1] + way(i));
    const pictures = film(90, (i, u) => 0.4 + 0.2 * Math.sin(50 * (u - (at[i] - way(i) / 2) / 1200)));
    for (const isUhPlane of [false, true]) {
      counts(pictures, [], `${name}, ${isUhPlane ? 'the half-plane' : 'a disc'}`, { told: (i) => ({ speedPx: Math.abs(way(i)), wayPx: Math.abs(way(i)), flowPx: Math.abs(way(i)), shiftUv: [way(i) / 1200, 0], shuttering: true, isUhPlane }) });
    }
  }
});

test('what the page tells of a picture: how far the camera went by itself, a pencil that paints, a deep view; and a computer looks at each one', () => {
  for (const phone of [false, true]) {
    const said = [], fidelity = { hasValidSpatial: () => true, pboKicks: () => 1, hasPendingReadback: () => false, sampleFrame: (tex, w, h, o) => said.push(o) };
    const scene = createSceneSample({ meter: { fidelity, scheduleFidelityReadback() {} }, paintMode: () => false, isMobileFidelityDevice: () => phone });
    const picture = (t, more) => scene.frame({
      t, dtMs: PICTURE_MS, dtSec: PICTURE_MS / 1000, disc: { moving: () => true, holding: () => false }, fstate: { didMove: true, fluidRunning: true }, box: { width: 1200, height: 800 },
      camMotion: { shiftUv: [0, 0], rotRad: 0, discMask: [0, 0, 0], speedPx: 3, flowPx: 3, zoomRatio: 1, warpZoom: 1 }, fm: { wPx: 1200, hPx: 800 }, sceneTex: {}, slidingNow: false, pausedNow: false,
      hadQualityTransition: false, playCtrl: { getPlay: () => null }, lodGov: { velEma: 2 }, print: { kind: 'jets' }, activeDraw: true, isDeep: true, fluid: { hasActiveBrush: () => true }, ...more,
    });
    picture(1000); picture(1016.7, { isDeep: false, fluid: {} });
    assert.deepEqual(said.map((o) => [o.lookEach, o.wayPx, o.speedPx > o.wayPx, o.painted, o.isDeep]), [[!phone, 3, true, true, true], [!phone, 3, true, false, false]], phone ? 'a phone' : 'a computer');
  }
});
