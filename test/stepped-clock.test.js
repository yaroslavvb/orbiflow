// What the browser's checks stand on where they turn the page's clock by hand (tools/lib/frames.mjs): the clock itself, and the measure of what a pinch changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { frameInk, steppedClock } from '../tools/lib/frames.mjs';

/** A page with as much of a browser in it as the clock lays hold of. */
function page() {
  const at = { machine: 5000 };                                              // (the machine's own time goes on by 2 ms at each look, as on a quick one)
  const own = () => (at.machine += 2);
  class Port { set onmessage(fn) { this.fn = fn; } get onmessage() { return this.fn; } postMessage(data) { setImmediate(() => this.to.fn?.({ data })); } }
  class Channel { constructor() { this.port1 = new Port(); this.port2 = new Port(); this.port1.to = this.port2; this.port2.to = this.port1; } }
  class Event { constructor(type) { this.type = type; this.made = own(); } get timeStamp() { return this.made; } }
  class Canvas { getContext() { return null; } }
  class Card { fenceSync() { return null; } linkProgram() {} getProgramParameter() { return true; } }
  const ctx = vm.createContext({ performance: { now: own }, MessagePort: Port, MessageChannel: Channel, Event, HTMLCanvasElement: Canvas, WebGL2RenderingContext: Card, document: { getAnimations: () => [] }, console });
  vm.runInContext(`globalThis.window = globalThis; (${steppedClock})();`, ctx);
  return ctx;
}

// Until Thu 31 Dec 2026 it told the machine's. An M5 is through with a picture in 2 ms: there a hand of 6 px a picture was a flick, and one that had stood for fifty pictures had just stopped.
test('on a page whose clock is turned by hand an event says that it was made at the page\'s time: two a picture apart are a sixtieth of a second apart, however quick the machine is', async () => {
  const { window: w } = page(), S = w.__step, seen = [];
  for (let i = 0; i < 3; i++) await S.frame(() => seen.push(new w.Event('pointermove').timeStamp - w.performance.now(), new w.Event('wheel').timeStamp));
  assert.deepEqual(seen.filter((_, i) => i % 2 === 0), [0, 0, 0], 'the same as the page\'s clock');
  assert.deepEqual([seen[3] - seen[1], seen[5] - seen[3]].map((v) => +v.toFixed(3)), [16.667, 16.667]);
  await S.frames(50);
  assert.equal(Math.round(new w.Event('pointerup').timeStamp - seen[5]), Math.round((51 * 1000) / 60), 'and a hand that has stood for fifty pictures has stood for as long');
});

/** A picture of w by h, each place by `f(x, y)`, 0 to 1. */
const picture = (w, h, f) => { const o = new Float32Array(3 * w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) o[i++] = f(x, y); return { w, h, k: 1, o }; };

test('what a pinch changes beside the zoom is told everywhere but by the sides, where a picture that grows is exposed from beyond the pane', () => {
  const was = { window: globalThis.window }; globalThis.window = {};
  try {
    frameInk();
    const K = globalThis.window.__ink, W = 800, H = 480, r = 1.05, mid = { cX: W / 2, cY: H / 2 }, flat = picture(W, H, () => 0.5);
    /** As bright as before but for a square of 24 px about (x, y). */
    const spot = (x, y) => K.beyond(flat, picture(W, H, (u, v) => (Math.abs(u - x) < 12 && Math.abs(v - y) < 12 ? 0.9 : 0.5)), { r, ...mid }).max;
    // (a twentieth more: what stands in the last 19 px at the left and the right, and the last 11 at the top and the foot, was beyond the picture before)
    assert.deepEqual([spot(400, 240), spot(40, 240), spot(760, 240), spot(400, 40), spot(400, 440)].map((v) => +v.toFixed(2)), [0.4, 0.4, 0.4, 0.4, 0.4], 'in the middle, and 40 px from each side');
    const edge = (wide) => picture(W, H, (u) => (u < wide || u >= W - wide ? 0.9 : 0.5));
    assert.ok(K.beyond(flat, edge(16), { r, ...mid }).max < 1e-9, 'not in the last 16 px of a picture that grows by a twentieth');
    assert.ok(K.beyond(flat, edge(32), { r, ...mid }).max > 0.3, 'but farther in');
    assert.ok(K.beyond(flat, edge(16)).max > 0.3, 'and there too where it stands');
  } finally { globalThis.window = was.window; if (was.window === undefined) delete globalThis.window; }
});
