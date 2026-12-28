// meter-looks.test.js: which pictures the meter looks at, what it is told of them, and what a look costs the card (his ask of Wed
// 23 Dec 2026, 22:53: "go through the telemetry and look at the hitches and pops"). A step of one picture shows between that picture and the
// one next to it, so the pictures looked at come one after the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvasProbes } from '../src/meter-probes.js';
import { createPageMeter } from '../src/page-meter.js';
import { createPixelProbe } from '../src/chain-gl-probe.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createSurfaceQuality } from '../src/surface-quality.js';
import { createSurfaceGhosts } from '../src/surface-ghost.js';

/** The pictures looked at among `n`, a sixtieth of a second apart, and which of them said that no other follows. */
function looksAt(n, state, { mobile = false, idle = false, phone = false } = {}) {
  const runs = createCanvasProbes({ looker: {} }, {
    fidelity: createFidelityTracker(), sample() {}, readBack() {}, printKind: () => '', isMobile: () => mobile, isIdleMobile: () => idle, device: { isPhone: phone },
  }).createRuns();
  const at = [], last = [];
  for (let i = 0; i < n; i++) if (runs.due(1000 + i * 1000 / 60, state(i))) { at.push(i); if (runs.last) last.push(i); }
  assert.equal(runs.picture, n, 'every picture is counted, looked at or not');
  return { at, last };
}
const range = (from, to) => Array.from({ length: to - from }, (_, i) => from + i);

test('every picture that a hand moves is looked at on a computer, and runs of them where a look is dear or nobody waits', () => {
  const hand = () => ({ moving: true, held: true });
  assert.deepEqual(looksAt(40, hand), { at: range(0, 40), last: [] });
  // Play, and a hand where a look costs more than a tenth of a ms: three, every 180 ms
  const threes = { at: [0, 1, 2, 11, 12, 13, 22, 23, 24, 33, 34, 35], last: [2, 13, 24, 35] };
  assert.deepEqual(looksAt(40, () => ({ moving: true })), threes);
  assert.deepEqual(looksAt(40, () => ({ ...hand(), dear: true })), threes);
  // an iPad: fifteen every half second, a phone eight, and three where they are dear
  assert.deepEqual(looksAt(60, hand, { mobile: true }), { at: [...range(0, 15), ...range(30, 45)], last: [14, 44] });
  assert.deepEqual(looksAt(60, hand, { mobile: true, phone: true }).at, [...range(0, 8), ...range(30, 38)]);
  assert.deepEqual(looksAt(60, () => ({ ...hand(), dear: true }), { mobile: true }).at, [0, 1, 2, 30, 31, 32]);
  // what stands (a print that a slider changes, a still drawn anew)
  assert.deepEqual(looksAt(60, () => ({})).at, [0, 1, 2, 29, 30, 31, 58, 59]);
  assert.deepEqual(looksAt(120, () => ({}), { mobile: true, idle: true }).at, [0, 1, 2, 90, 91, 92]);
});

test('a switch that the page knows of is looked at, and the two pictures after it; and the last picture of a hand has the next one beside it', () => {
  const known = looksAt(40, (i) => ({ moving: true, known: i === 5 || i === 17 }));
  assert.deepEqual(known.at, [0, 1, 2, 5, 6, 7, 11, 12, 13, 17, 18, 19, 22, 23, 24, 33, 34, 35]);
  assert.deepEqual(looksAt(30, (i) => ({ moving: i < 10, held: true })).at, range(0, 11));
});

/** A card for the pattern's own looks: what is read into a buffer is the gray of the picture that was drawn, and it is `ready` or not. */
function card() {
  const gl = {
    PIXEL_PACK_BUFFER: 'pack', READ_FRAMEBUFFER: 'read', DRAW_FRAMEBUFFER: 'draw', FRAMEBUFFER: 'both', SYNC_GPU_COMMANDS_COMPLETE: 'done', TIMEOUT_EXPIRED: 'not yet', ALREADY_SIGNALED: 'was', CONDITION_SATISFIED: 'is',
    gray: 0, ready: true, fences: 0, asked: 0, taken: [], reads: [], bound: null,
    createTexture: () => ({}), createFramebuffer: () => ({}), createBuffer: () => ({ bytes: null }), bindTexture() {}, bindFramebuffer() {}, framebufferTexture2D() {}, texParameteri() {}, texStorage2D() {}, texImage2D() {}, blitFramebuffer() {}, flush() {},
    bindBuffer: (k, b) => { gl.bound = b; }, bufferData: (k, size) => { gl.bound.bytes = new Uint8Array(typeof size === 'number' ? size : size.length); },
    readPixels: (x, y, w, h, f, t, at) => { gl.reads.push([w, at]); gl.bound.bytes.fill(gl.gray, at, at + w * h * 4); },
    fenceSync: () => ({ n: ++gl.fences }), deleteSync() {}, deleteBuffer() {}, deleteTexture() {}, deleteFramebuffer() {},
    clientWaitSync: () => { gl.asked++; return gl.ready ? 'is' : 'not yet'; },
    getBufferSubData: (k, from, into) => { gl.taken.push(into.length); into.set(gl.bound.bytes.subarray(0, into.length)); },
  };
  return gl;
}
function patternProbe(t) {
  const gl = card(), clock = { now: 1000 };
  t.mock.method(performance, 'now', () => clock.now);
  const probe = createPixelProbe({ canvas: { width: 1600, height: 1200 }, getGl: () => gl, isReady: () => true, isActive: () => true });
  /** The next picture is drawn, and looked at. */
  const look = (gray, meta) => { clock.now += 1000 / 60; gl.gray = gray; probe.markDefaultFboDrawn(); return probe.kickPixelProbe({ moving: true, gray, ...meta }); };
  const come = () => probe.pollPixelProbe().results.map((r) => [r.meta.gray, r.w, r.buf[0], r.buf.at(-1)]);
  return { gl, clock, probe, look, come };
}

test('eight looks at the pattern go behind one fence, and each comes back with its own pixels', (t) => {
  const { gl, clock, probe, look, come } = patternProbe(t);
  for (let i = 1; i <= 8; i++) assert.equal(look(i), true);
  assert.deepEqual([gl.fences, gl.asked, probe.hasPixelProbePending()], [1, 0, true]);
  // each question makes the page wait for what the card's process is at: none is asked before the answer can be there
  assert.deepEqual([come(), gl.asked], [[], 0]);
  clock.now += 41; gl.ready = false; assert.deepEqual([come(), gl.asked], [[], 1]);
  gl.ready = true;
  assert.deepEqual(come(), range(1, 9).map((i) => [i, 32, i, i]));
  assert.deepEqual([gl.taken, probe.hasPixelProbePending()], [[8 * 4096], false]);
  // the Voronoi's are 64 px a side, and four of those fill a strip
  gl.reads.length = 0;
  for (let i = 1; i <= 5; i++) look(20 + i, { source: 'chain' });
  assert.deepEqual([gl.fences, gl.reads], [2, [[64, 0], [64, 16384], [64, 32768], [64, 49152], [64, 0]]]);
  assert.equal(look(30, { source: 'chain', last: true }), true); clock.now += 41;
  assert.deepEqual(come(), [21, 22, 23, 24, 25, 30].map((i) => [i, 64, i, i]));
});

test('a look at the pattern waits for the others no longer than it must, and a card that is behind is let be', (t) => {
  const { gl, clock, probe, look, come } = patternProbe(t);
  // the last of a run, a picture that stands, and a tenth of a second
  look(1); look(2, { last: true }); assert.equal(gl.fences, 1);
  look(3, { moving: false }); assert.equal(gl.fences, 2);
  clock.now += 41; assert.deepEqual(come().map((x) => x[0]), [1, 2, 3]);
  look(4); clock.now += 50; assert.deepEqual([come(), gl.fences], [[], 2]); clock.now += 51; assert.deepEqual([come(), gl.fences], [[], 3]);
  clock.now += 41; assert.deepEqual(come().map((x) => x[0]), [4]);
  // a picture that this painter has not drawn is not looked at, nor the same one twice
  assert.equal(probe.kickPixelProbe({ moving: true }), false);
  // three strips under way: the next look is let go, and what was asked for comes in its turn
  gl.ready = false; for (let i = 0; i < 3; i++) assert.equal(look(10 + i, { last: true }), true);
  assert.equal(look(13), false);
  gl.ready = true; clock.now += 41; assert.deepEqual(come().map((x) => x[0]), [10, 11, 12]);
  look(14); probe.resetPixelProbe(); clock.now += 200; assert.deepEqual([come(), probe.hasPixelProbePending()], [[], false], 'a card that is taken away takes them with it');
  assert.equal(look(15, { last: true }), true); clock.now += 41; assert.deepEqual(come().map((x) => x[0]), [15]);
});

test('both ways of looking at the Clocks see them on the stage\'s own ground, and a look that has to wait keeps its pixels', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const had = globalThis.getComputedStyle; let css = 'rgb(10, 20, 30)';
  globalThis.getComputedStyle = () => ({ backgroundColor: css });
  t.after(() => { if (had) globalThis.getComputedStyle = had; else delete globalThis.getComputedStyle; });
  const told = [], asked = [], bytes = new Uint8Array(4096), pane = { width: 900, height: 900, parentElement: { parentElement: null } }; let come = [], drawn = true;
  const make = () => {
    const meter = createPageMeter({
      rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0, looker: { look: (paint, done) => asked.push(done) > 0, lookAt: assert.fail },
      getModel: () => ({ kind: 'H' }), getPrint: () => ({ kind: 'clocks' }), getFluid: () => null,
      getDisc: () => ({ isGlActive: () => drawn, hasGlProbePending: () => come.length > 0, pollGlProbe: () => ({ results: come.splice(0) }) }),
      isShown2: () => true, isInTick: () => false, activeChart: () => 'disc', fluidy: () => false,
      getC2El: () => pane,
    });
    meter.fidelity.sampleCanvasPixels = (pixels) => told.push([...pixels.slice(0, 4)]);
    return meter;
  };
  let meter = make();
  const probe = (rgba, source = 'clocks') => {
    for (let i = 0; i < 4096; i++) bytes[i] = rgba[i % 4];
    come = [{ buf: bytes, w: 32, h: 32, meta: { source, moving: true, generation: meter.fidelity.canvasGeneration() } }];
    meter.runNonFluidProbe();
  };
  probe([0, 0, 0, 0]); probe([100, 100, 100, 128]); probe([200, 90, 80, 255]);
  assert.deepEqual(told.splice(0), [[10, 20, 30, 255], [105, 110, 115, 255], [200, 90, 80, 255]]);
  probe([0, 0, 0, 0], 'kagome'); assert.deepEqual(told.splice(0), [[0, 0, 0, 0]], 'the others fill their pane');
  css = 'rgb(240, 250, 248)'; meter.fidelity.suppress(450); probe([0, 0, 0, 0]);
  assert.deepEqual(told.splice(0), [[240, 250, 248, 255]], 'the other theme has another ground, from its first look on');
  css = 'color(srgb 0.1 0.2 0.3)'; meter = make(); probe([0, 0, 0, 0]); assert.deepEqual(told.splice(0), [[0, 0, 0, 0]], 'a colour that it cannot read is no ground');
  // a look on its way to the page's canvas, and two of the card's behind it, in the same bytes
  css = 'rgb(10, 20, 30)'; meter = make(); drawn = false;
  globalThis.document = { createElement: () => null }; t.after(() => { delete globalThis.document; });
  meter.maybeScheduleNonFluidProbe({ force: true, source: 'clocks' }); meter.runNonFluidProbe(); assert.equal(asked.length, 1);
  drawn = true; probe([50, 50, 50, 255]); probe([60, 60, 60, 255]); assert.deepEqual(told, []);
  asked[0](new Uint8ClampedArray(4096).fill(40)); assert.deepEqual(told.map((x) => x[0]), [40, 50, 60]);
});

test('a ring that turns is looked at with the tint that stands beyond it, on a canvas over what turns, as it is at rest', (t) => {
  // (the Clocks, the Scrolls and Draw on a frieze's ring with its marks shown. From Fri 25 Dec 2026 on that tint stays in motion on the pane's own canvas (disc.js, layRingBase), the look did not see it there, and the
  // first picture of Play, and at times of a drag, was a pop: 0.027 of the light gone, where the picture on the screen had what it had at rest)
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const had = globalThis.getComputedStyle; globalThis.getComputedStyle = () => ({ backgroundColor: 'rgb(0, 0, 0)' });
  t.after(() => { if (had) globalThis.getComputedStyle = had; else delete globalThis.getComputedStyle; });
  const looked = [], asked = [], pane = { width: 1200, height: 800, parentElement: { parentElement: null } }, tint = { inner: 100, outer: 250, cx: 400, cy: 300, W: 1200, H: 800, ink: 'rgba(100,200,50,0.5)' };
  let stands = tint, come = [];
  const probes = createCanvasProbes({
    looker: {}, getC2El: () => pane, isShown2: () => true, isInTick: () => false, fluidy: () => false, getFluid: () => null, getModel: () => ({ kind: 'E' }), activeChart: () => 'ring',
    getDisc: () => ({ isGlActive: () => true, hasGlProbePending: () => come.length > 0, pollGlProbe: () => ({ results: come.splice(0) }), kickGlProbe: (meta) => asked.push(meta) > 0, ringTint: () => stands }),
  }, { fidelity: createFidelityTracker(), sample: (pixels, w, h, meta) => looked.push([pixels.slice(), meta.flipY]), readBack() {}, printKind: () => 'clocks', isMobile: () => false, isIdleMobile: () => false });
  const look = () => {
    probes.maybeScheduleNonFluidProbe({ force: true, source: 'clocks', moving: true, renderPath: '2d-blur' });
    // (it comes some pictures later, and by then the ring may stand)
    stands = null; come = [{ buf: new Uint8Array(4096), w: 32, h: 32, meta: asked.pop() }]; probes.runNonFluidProbe();
    return looked.pop();
  };
  const [seen, fromTheFoot] = look(), at = (x, y) => [...seen.slice(4 * (32 * (31 - Math.floor(y / 25)) + Math.floor(x / 37.5)), 4 * (32 * (31 - Math.floor(y / 25)) + Math.floor(x / 37.5)) + 3)];
  assert.equal(fromTheFoot, true);
  assert.deepEqual([at(400, 300), at(400, 470), at(230, 300), at(400, 20), at(1100, 300), at(400, 700)], [[50, 100, 25], [0, 0, 0], [0, 0, 0], [50, 100, 25], [50, 100, 25], [50, 100, 25]], 'in the hole and beyond the ring, and not on it');
  assert.ok(look()[0].every((v, i) => (i % 4 === 3 ? v === 255 : v === 0)), 'and none where there is none');
});

test('the Surface\'s look is told how far its camera went, whether a slider moves it, and that Unfold opens it', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const told = [], print = { kind: 'pebbles', torusMode: 'paint' }; let at = null, animating = false;
  const unf = { onTorus: () => at !== null, pos: () => at }, stage = { loopState: () => ({ animating }), handleStats: () => null };
  const quality = createSurfaceQuality({
    page: { view: { m: 1 }, print }, c3El: { width: 900, height: 900 }, getStage: () => stage, getSkipLog: () => null, isShown3: () => true, isDark: () => true, isPageHiddenNow: () => false,
    guests: { active: () => false, view: (k) => (k === 'unf' ? unf : null) },
    meter: { fidelity: { observeSurfaceAlias() {} }, clearSurfaceProbe() {}, maybeScheduleSurfaceProbe: (c) => told.push(c) },
  });
  const look = (f = {}, step = null) => { quality.look({ t: 1, m: 1, stage, shown2Now: false, fstate: {}, slidingNow: false, ...f }, step); return told.pop(); };
  assert.deepEqual([look().moving, look().moving], [false, false]);
  at = 0; look(); at = 0.02; assert.equal(look().moving, true); assert.equal(look().moving, false, 'where it stays it stands'); at = 0.05; assert.equal(look().moving, true);
  at = null; look(); assert.equal(look().moving, false);
  animating = true; const turned = look({}, { stepPx: 31, zoomPx: 0 }); assert.deepEqual([turned.moving, turned.stepPx, turned.zooming, turned.sliding, turned.alive], [true, 31, false, false, false]);
  const zoomed = look({ slidingNow: true, fstate: { fluidRunning: true } }, { stepPx: 9, zoomPx: 9 }); assert.deepEqual([zoomed.zooming, zoomed.sliding, zoomed.alive], [true, true, true]);
  // (a print that goes on by itself is told as such while the figure stands: the Clocks and a drawing, which a look half a second later finds elsewhere. 39 of the 53 pops of his laptop on the evening of Sat 26 Dec 2026 were of 2222 in the
  // Clocks, closed and at rest. The Scrolls stand, a flow is as the loop says, and Plain wears no print)
  animating = false; const atRest = (kind, torusMode = 'paint') => { Object.assign(print, { kind, torusMode }); return look().alive; };
  assert.deepEqual(['clocks', 'draw', 'scrolls', 'pebbles', 'quotient', 'jets', 'weave'].map((k) => atRest(k)), [true, true, false, false, false, false, false]);
  assert.equal(atRest('clocks', 'plain'), false); Object.assign(print, { kind: 'pebbles', torusMode: 'paint' });
  // (and where a hand has put the figure in its pane, in parts of that)
  assert.equal(zoomed.discMask, null); stage.aside = () => ({ at: [200, -100], middle: [400, 300], r: 160, size: [1000, 600] });
  assert.deepEqual(look().discMask, [0, 0, 0, 0.4, 0.2, -100 / 600, 0.16, 160 / 600]);
});

test('how far the Surface\'s camera went from one picture to the next is said once, and not across two panes', () => {
  let turn = 0, open = null;
  const q = (a) => [Math.cos(a / 2), 0, Math.sin(a / 2), 0], stage = { camera: () => ({ q: q(turn), zoom: 1 }), blurInfo: () => null };
  const ghosts = createSurfaceGhosts({
    c3El: null, getStage: () => stage, isShown3: () => true, tell: { noteSurfaceGhost() {}, isDark: () => true, pace: () => null },
    meter: { syncMon: { intervalMs: () => 16.7, inTurn: (f) => f() }, fidelity: { sampleGhosting: () => null } },
    guests: { canvas: () => ({ canvas: null, guest: open }), view: () => ({ state: () => ({ open: true, q: q(turn), zoom: 1 }) }) },
  });
  const frame = (a) => { turn = a; ghosts.frame(1000 + a * 1e4, { hz: 60, div: 1 }); return ghosts.takeStep(); };
  assert.equal(frame(0), null, 'nothing was seen before it');
  const step = frame(0.1); assert.ok(step.stepPx > 5 && step.stepPx < 40, String(step.stepPx)); assert.equal(ghosts.takeStep(), null);
  ghosts.reset(); assert.ok(frame(0.2).stepPx > 5, 'after a rest it is still that picture and this one');
  open = 'zip'; assert.equal(frame(0.3), null); assert.ok(frame(0.4).stepPx > 5);
});

test('the canvases of the sphere\'s own shutters, hidden while nothing moves, are looked at as soon as they stand ready, and before a hand comes', (t) => {
  // (its first look makes a small picture on the card, and asks the card once whether it took it. Until Thu 24 Dec 2026 that came a second after
  // the view, and a hand that came sooner had it in its first picture: a turn of the globe that began with 30 ms where it had been 22)
  // (and Chromium makes room for a copy of a buffer as the next look into it is sent, once it has been read: 5 to 9 ms of the hand's first picture until Sun 27 Dec 2026)
  let now = 0; const waits = []; t.mock.method(globalThis, 'setTimeout', (f, ms) => { waits.push({ at: now + ms, f }); return waits.length; });
  const ready = { width: 900, height: 700 }, small = { width: 300, height: 150 }; let hidden = [], takes = 50; const looked = [];
  const pane = { width: 900, height: 700, parentElement: { querySelector: () => null, querySelectorAll: (s) => (s === 'canvas.clocks-gl[hidden]' ? hidden : []) } };
  const lookAt = (el, ground, done) => { looked.push([now, el]); waits.push({ at: now + takes, f: done }); return true; };
  const probes = createCanvasProbes({ looker: { lookAt }, getC2El: () => pane, isShown2: () => false, isInTick: () => false, fluidy: () => true }, {
    fidelity: createFidelityTracker(), sample: assert.fail, readBack() {}, printKind: () => 'clocks', isMobile: () => false, isIdleMobile: () => false,
  });
  const turns = (at) => { looked.length = waits.length = 0; now = 0; probes.viewChanged(); for (let k = 0; k < 40; k++) { const next = waits.filter((w) => !w.done).sort((a, b) => a.at - b.at)[0]; if (!next) return k; next.done = true; now = next.at; hidden = at(now); next.f(); } return assert.fail('it goes on for ever'); };
  turns(() => [ready]); assert.deepEqual(looked.map(([, el]) => el), [ready, ready], 'twice for a view');
  assert.ok(looked[0][0] < 400 && looked[1][0] < 500 && looked[1][0] >= looked[0][0] + takes, `at ${looked.map(([at]) => at)} ms: the second when the first has been read`);
  // (the globe's shutter stands after some steps, and there may be the other charts' beside it, of another size, which is made anew before it is seen)
  turns((at) => (at < 480 ? [small] : [small, ready])); assert.deepEqual(looked.map(([, el]) => el), [ready, ready]); assert.ok(looked[1][0] < 700, `after ${looked[1][0]} ms`);
  turns(() => []); assert.equal(looked.length, 0); assert.ok(now <= 1100, `asked for the last time after ${now} ms`);
  // (a card that is slow to answer is asked a few times more, and then let be)
  takes = 5000; turns(() => [ready]); assert.ok(looked.length >= 2 && looked.length <= 8, `${looked.length} looks`);
});

test('looks that do not come, because their pane was hidden in the meantime, are not waited for for good', (t) => {
  let now = 1000, armed = null;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => { armed = { fn, at: now + ms }; return 1; });
  let polled = 0;
  const { lookSoon } = createCanvasProbes({ looker: {}, getDisc: () => ({ hasGlProbePending: () => true, pollGlProbe: () => void polled++ }), isShown2: () => false, isInTick: () => false }, {
    fidelity: createFidelityTracker(), sample() {}, readBack() {}, printKind: () => '', isMobile: () => false, isIdleMobile: () => false,
  });
  lookSoon();
  for (let n = 0; n < 100 && armed; n++) { const { fn, at } = armed; armed = null; now = at; fn(); }
  assert.deepEqual([armed, polled], [null, 0]);
  assert.ok(now < 2200, `it gave up after ${now - 1000} ms`);
});
