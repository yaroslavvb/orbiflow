// stream-ink.test.js — the ink of a nozzle that stands in a stream, as a zoom window lays it.
//
// His typed note of Sat 19 Dec 2026, with a picture of ∗238 on the band at 9.2×: "when I Zoom in …, I see significant
// pixelation … figure out ways I can maintain the aesthetic quality when I zoom in on turbulence", and "I want to avoid
// blur and keep edges sharp, but I don't necessarily need to create a faithful illustration of turbulence. Turbulence
// at the original scale should work." A window laid a jet's ink as one round soft spot at every step, at rates of its
// own (SOFT_RATE): magnified, the spots stood a step apart along the stream, each as soft as it is wide, and a colour
// that changes stood as a stair. Now a jet's packet says it is a stream and what colour it had a step before, and a
// window lays it as a ribbon of whole ink with a side (STREAM_INK, zStreamInk of src/stream-ink.js). The picture
// itself is read in the browser section "a zoomed stream of the Jets is a ribbon with a sharp side"; here, what the JS
// hands the shaders, the line the law draws, and the two things that keep the ribbon's side even from step to step and
// round the nozzle: a nozzle has one line at a time, and fluid is painted once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { JETS_NOZZLE } from '../src/nozzle.js';
import '../src/fluid-gl.js'; // (the flags that the tiles go by)
import { createFluidInk, INK_COPIES, INK_INKS, INK_H_FS, INK_E_FS, INK_H_VS, INK_E_VS, reachSinh } from '../src/fluid-gl-ink.js';
import {
  INK_WAS_SPAN, packInkWas, unpackInkWas, STREAM_GAIN, encodeSplatGain, STREAM_INK, SOFT_RATE, streamInkGap, streamInkLate,
  ZOOM_SPLAT_INK_GLSL, STREAM_INK_UNIFORMS,
} from '../src/fluid-zoom-core.js';
import { packetsAt, sixtiethsOf } from '../src/stream-ink.js';
import { createLongFrames, installPace } from '../src/fluid-gl-pace.js';
import { deviceView } from '../src/device-profile.js';
import { buildZoomSplatPktLoopGLSL } from '../src/fluid-zoom-shaders.js';
import { HYP_ZOOM_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { ZOOM_SHADERS, ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS } from '../src/fluid-zoom-gl.js';
import { SPHERE_ZOOM_SPLAT_SHADERS } from '../src/fluid-sphere-zoom-gl.js';
import { shader } from './_glsl-card.js';
import { flatEngine } from './_fluid-card.js';

const NO_CHANGE = 64 + 64 * 128 + 64 * 16384;

test('a change of colour packs into one whole number that a float holds, and reads back to a 500th', () => {
  assert.equal(packInkWas(null, [1, 1, 1]), 0);
  assert.equal(packInkWas([1, 1, 1], undefined), 0);
  assert.deepEqual(unpackInkWas(0), [0, 0, 0]);
  assert.deepEqual(unpackInkWas(NaN), [0, 0, 0]);
  assert.equal(packInkWas([0.2, 0.5, 0.9], [0.2, 0.5, 0.9]), NO_CHANGE);
  assert.deepEqual(unpackInkWas(NO_CHANGE), [0, 0, 0]);
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let n = 0; n < 400; n++) {
    const now = [rnd(), rnd(), rnd()], step = [0, 1, 2].map(() => (2 * rnd() - 1) * INK_WAS_SPAN), was = now.map((v, i) => v + step[i]);
    const packed = packInkWas(now, was), back = unpackInkWas(packed);
    assert.ok(Number.isInteger(packed) && packed >= 1 + 128 + 16384 && packed < 2 ** 21 && Math.fround(packed) === packed, String(packed));
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[i] - step[i]) <= INK_WAS_SPAN / 126 + 1e-12, `${step[i]} came back ${back[i]}`);
  }
  // A change larger than the span is the span: a flash's first step, or a turn of the palette.
  assert.deepEqual(unpackInkWas(packInkWas([0, 0.5, 1], [1, 0.5, 0])), [INK_WAS_SPAN, 0, -INK_WAS_SPAN]);
  // A colour that is no number has not changed.
  assert.deepEqual(unpackInkWas(packInkWas([0.5, NaN, 0.5], [0.5, 0.5, Infinity])), [0, 0, 0]);
  // The shader reads it with the same numbers.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`(vec3(r, g, b) - 64.0) * ${(INK_WAS_SPAN / 63).toFixed(8)}`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('if (packed < 0.5) return vec3(0.0);'));
});

test('what the passes read of a spot besides its colour: a well, a strength, or a stream with its change of colour', () => {
  assert.equal(encodeSplatGain({ alphaGain: 3 }, false), 1);
  assert.equal(encodeSplatGain({ stream: true, color: [1, 0, 0], colorWas: [0, 1, 0] }, false), 1);
  assert.equal(encodeSplatGain({}, true), 0);
  assert.equal(encodeSplatGain({ alphaGain: 3 }, true), 0.48);
  assert.equal(encodeSplatGain({ alphaGain: 0.2 }, true), -0.4);
  assert.equal(STREAM_GAIN, -1);
  assert.equal(encodeSplatGain({ stream: true, color: [1, 0, 0] }, true), -1);
  const color = [0.3, 0.6, 0.9], colorWas = [0.25, 0.7, 0.9], gain = encodeSplatGain({ stream: true, color, colorWas, alphaGain: 3 }, true);
  assert.equal(gain, -1 - packInkWas(color, colorWas));
  assert.equal(Math.fround(gain), gain);
  const back = unpackInkWas(STREAM_GAIN - gain);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[i] - (colorWas[i] - color[i])) <= INK_WAS_SPAN / 126 + 1e-12);
  // The loop tells a stream from every other spot by a cut between the weakest strength and a stream's mark.
  const loop = buildZoomSplatPktLoopGLSL({ maxPkt: 12, maxCopy: 48, copies: 'uSplat', argExpr: 'd2 / r2', boostScale: '1.0', boostCap: '0.5', stream: 'copy(i);' });
  assert.ok(loop.includes('if (colH.w < -0.6) {') && loop.includes('copy(i);') && loop.includes('zStreamInk(cur, rank, acc, dom,') && loop.includes('-1.0 - colH.w'));
  // (and hands the ink the flow, and where the copy that gives most of the level stands in it: where the nozzle's line
  // is asked. A window that keeps no such copy has the middle of the flow's square.)
  assert.ok(loop.includes('zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, inv, cell, coarse, uInkFlow, vec2(0.5), 1.0, colH.rgb,'));
  // (and whether the window's texels are many to the nozzle: by the texel's own width where the window names no other)
  assert.ok(loop.includes('float inv = 1.0 / r2, coarse = zStreamCoarse(radius, cell, times), alike = zStreamAlike(rng.z), cut = zStreamCut(radius, back2, uInkGap, uInkLate, times, alike);'));
  const kept = buildZoomSplatPktLoopGLSL({ maxPkt: 12, maxCopy: 48, copies: 'uSplat', argExpr: 'd2 / r2', boostScale: '1.0', boostCap: '0.5', stream: 'copy(i);', streamVars: 'vec3 domAt = vec3(0.0);', streamMid: 'uvOf(domAt)', streamWide: 'wideOf()' });
  assert.ok(kept.includes('zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, inv, cell, coarse, uInkFlow, uvOf(domAt), 1.0, colH.rgb,'));
  assert.ok(kept.includes('coarse = zStreamCoarse(radius, wideOf(), times),') && !kept.includes('zStreamCoarse(radius, cell'));
  assert.ok(kept.indexOf('vec3 domAt = vec3(0.0);') > kept.indexOf('if (colH.w < -0.6) {') && kept.indexOf('vec3 domAt = vec3(0.0);') < kept.indexOf('copy(i);'));
  assert.ok(loop.startsWith('  vec2 rank = vec2(0.0);'));
  // A window that asks for no stream has the loop it had.
  const plain = buildZoomSplatPktLoopGLSL({ maxPkt: 12, maxCopy: 48, copies: 'uSplat', argExpr: 'd2 / r2', boostScale: '1.0', boostCap: '0.5' });
  assert.ok(!/rank|zStream|uInk/.test(plain));
});

test('a window tells a stream\'s ink for how long its dye was carried since ink was last laid: a twentieth of a second at most', () => {
  assert.equal(streamInkGap(0), 0);
  assert.equal(streamInkGap(1 / 120), 1 / 120);
  assert.equal(streamInkGap(1 / 60), 1 / 60);
  // (a step that carried the dye for longer than a sixtieth says so: that is how far back the fluid's way goes)
  assert.equal(streamInkGap(1.85 / 60), 1.85 / 60);
  assert.equal(streamInkGap(0.2), 0.05);
  for (const odd of [NaN, undefined, -1, -Infinity, Infinity]) assert.equal(streamInkGap(odd), 0, String(odd));
});

// A lay that comes late (after a window sat a step out, or in a frame of a fiftieth of a second) has a longer way to bridge.
// Held to the reach of a sixtieth of a second the ribbon was a row of beads again: his view on a clock of 30 frames a second
// had 12 ribbed lines on the laptop, and 13 on the iPad at 25, while a frame of any length had one lay (it has several now,
// below). The browser section of the same name as this file's subject reads the pictures.
test('a lay that comes late follows the fluid as far as it went, and a window lists a stream\'s copy as far: once at a sixtieth of a second, three times at a twentieth', () => {
  assert.deepEqual([...STREAM_INK.late], [1, 3]);
  for (const soon of [0, 1 / 240, 1 / 120, 1 / 60]) assert.equal(streamInkLate(soon), 1, String(soon));
  assert.ok(Math.abs(streamInkLate(1 / 45) - 60 / 45) < 1e-12);
  assert.ok(Math.abs(streamInkLate(1 / 30) - 2) < 1e-12);
  assert.ok(Math.abs(streamInkLate(1 / 24) - 2.5) < 1e-12);
  assert.equal(streamInkLate(0.05), 3);
  assert.equal(streamInkLate(streamInkGap(0.2)), 3);
  for (const odd of [NaN, undefined, -1, -Infinity]) assert.equal(streamInkLate(odd), 1, String(odd));
  // (at a sixtieth the number is one exactly: the programs then do what they did, to the last bit)
  assert.equal(streamInkLate(streamInkGap(1 / 60)), 1);

  // The nozzle: how much of the way back is followed.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`max(0.0, ${STREAM_INK.reach.toFixed(3)} * late * times - sqrt(log(1.0 / zStreamLevel(zStreamAsked(pace, alike))) + 0.6931472))`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('float zStreamCut(float r, float b2, float gap, float late, float times, float alike) {'));
  for (const [name, shaders] of Object.entries({ HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS, ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS })) {
    const src = Object.values(shaders).find((v) => typeof v === 'string' && v.includes('zStreamInk(cur,'));
    assert.ok(/cut = zStreamCut\((r|rEff|radius), back2, uInkGap, uInkLate, times, alike\);/.test(src), `${name}: the way back is told how late the lay is`);
  }
  // The tiles: a corner lists a stream's copy that many times as far, and a texel does not turn it away sooner.
  const { HYP_ZOOM_INK_VS, HYP_ZOOM_INK_FS } = HYP_ZOOM_INK_SHADERS, { ZOOM_INK_VS } = ZOOM_INK_SHADERS;
  assert.ok(HYP_ZOOM_INK_VS.includes('uniform float uInkLate;') && HYP_ZOOM_INK_VS.includes('(uInkHow[of].z > 0.5 ? 7.0 * uInkLate * uInkLate : 7.0)'));
  assert.ok(HYP_ZOOM_INK_FS.includes('float reach2 = 14.1 * uInkLate * uInkLate * max(1e-9, widest * widest);'));
  assert.ok(ZOOM_INK_VS.includes('uniform float uInkLate;') && ZOOM_INK_VS.includes('uDomainType == 0, uInkLate);'));
  assert.ok(ZOOM_INK_VS.includes('(uInkHow[of].z > 0.5 ? 3.7417 * late : 3.7417)'));
  // (the piece's own picture lays soft spots, and lists them as far as it did)
  for (const [name, src] of Object.entries({ INK_H_VS, INK_H_FS, INK_E_VS, INK_E_FS })) assert.ok(!src.includes('uInkLate'), name);
  assert.ok(INK_H_FS.includes('float reach2 = 14.1 * max(1e-9, widest * widest);'));
  assert.ok(INK_E_VS.includes('nameNearE(uv, circle, minR, e1, e2, wrapX, wrapY, 1.0);'));

  // What is kept of the queue for the tiles: a copy as far from the piece as its ink goes (reachSinh, a sinh).
  assert.equal(reachSinh(0.1), reachSinh(0.1, false, 1));
  assert.ok(Math.abs(Math.asinh(reachSinh(0.01, false, 2)) / Math.asinh(reachSinh(0.01, false, 1)) - 2) < 0.01);
  assert.equal(reachSinh(0.1, true, 3), reachSinh(0.1, true), 'a well has an edge: no further');
  // One wall, and three spots beyond it: a stream's at 0.4 and at 0.8 from the middle, and a soft spot's at 0.8.
  const wall = { w: [0.75, 0, 1.25] }, at = (t) => [Math.sinh(t), 0, Math.cosh(t)], color = [0.3, 0.6, 0.9];
  const queue = [
    { kind: 'H', copies: [{ q: at(0.4), v: [0, 0] }], color, dyeRadius: 0.1, stream: true },
    { kind: 'H', copies: [{ q: at(0.8), v: [0, 0] }], color, dyeRadius: 0.1, stream: true },
    { kind: 'H', copies: [{ q: at(0.8), v: [0, 0] }], color, dyeRadius: 0.1 },
  ];
  const ink = createFluidInk(fakeCard()), domain = { kind: 'H', walls: [wall] };
  ink.pack(queue, domain);
  assert.equal(ink.stats().copies, 1, 'at a sixtieth: the near one');
  ink.pack(queue, domain, { late: 1 });
  assert.equal(ink.stats().copies, 1);
  ink.pack(queue, domain, { late: 2 });
  assert.equal(ink.stats().copies, 2, 'a late lay keeps the stream\'s further copy, and not the soft spot\'s');
  ink.pack(queue, domain, { late: 3 });
  assert.equal(ink.stats().copies, 2);
});

// A phone that saves its battery draws thirty pictures a second, and so does an iPad's page in another's frame before the
// first touch. With one lay and one carry of the dye to a frame every stream of his view had a comb along its side there in
// the plain fluid of Sat 26 Dec 2026, 14 ribbed lines at the worst moment of six seconds, and none at sixty ("Long frames"
// at STREAM_INK).
test('a window takes a long frame as the sixtieths that it is made of: the streams\' ink is laid again before each part, in the colour that it has then', () => {
  assert.deepEqual([120, 60, 50, 45, 30, 25, 20].map((hz) => sixtiethsOf(1 / hz)), [1, 1, 1, 2, 2, 3, 3]);
  for (const odd of [NaN, undefined, 0, -1]) assert.equal(sixtiethsOf(odd), 1, String(odd));

  // The packets of a part: a stream's in the ink's colour at its end, and with the one at its beginning; a soft spot once.
  const jet = { stream: true, color: [0.8, 0.4, 0.2], colorWas: [0.2, 0.4, 0.6] }, first = { stream: true, color: [1, 0, 0] }, well = { inkOnly: true, color: [0, 1, 0] };
  assert.deepEqual(packetsAt([jet, well], 1, 1), [jet, well], 'one part: as they are');
  const parts = [1, 2, 3, 4].map((k) => packetsAt([jet, first, well], k, 4));
  assert.deepEqual(parts.map((q) => q.length), [3, 2, 2, 2]);
  assert.deepEqual(parts.map((q) => q[1]), [first, first, first, first], 'a jet\'s first step has no colour before it');
  assert.equal(parts[0][2], well);
  let was = jet.colorWas;
  for (const [{ color, colorWas }] of parts) { colorWas.forEach((c, i) => assert.ok(Math.abs(c - was[i]) < 1e-12)); was = color; }
  was.forEach((c, i) => assert.ok(Math.abs(c - jet.color[i]) < 1e-12, 'the last part ends in the frame\'s own colour'));

  // The engine: what the window is handed in a frame, for a jet so narrow that the fluid takes two steps, and for a wide one.
  const has = (d, list) => list.some((src) => d.src.includes(src));
  const lays = [HYP_ZOOM_INK_SHADERS.HYP_ZOOM_INK_FS, ZOOM_INK_SHADERS.ZOOM_INK_FS], carries = [HYP_ZOOM_SHADERS.HYP_ZOOM_ADVECT_DYE_FS, ZOOM_SHADERS.ZOOM_ADVECT_DYE_FS];
  for (const [device, gpuClass, atOnce] of [['desktop', 'desktop_high', false], ['tablet', 'tablet_high', true]]) for (const [sig, chart, zoom] of [['*642', 'disc', 6], ['*632', 'plane', 7]]) {
    const { f, gl, draws, size: [W, H], wait, restore } = flatEngine(device);
    try {
      let isBusy = false;
      gl.clientWaitSync = () => (isBusy ? gl.TIMEOUT_EXPIRED : gl.ALREADY_SIGNALED);
      const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), hyp = d.kind === 'H';
      f.setTuning({ multiscale: false });                    // (one flow, the piece's: as the page has it)
      f.setDomain(d, { burst: false, preserve: false, chart });
      const view = { W, H, dpr: 2, chart, picToDom: picToDomMatrix(m, d), zoom, playing: true };
      const jetOf = (radius) => ({ kind: d.kind, radius, dyeRadius: radius, color: [0.8, 0.4, 0.2], colorWas: [0.2, 0.4, 0.6], stream: true, ...(hyp ? { copies: [{ q: [0, 0, 1], v: [2, 0] }] } : { uv: [0.5, 0.5], v: [2, 0] }) });
      const frame = (hz, radius, opts = null) => {
        wait(1000 / hz); f.render(view); f.queueSplat(jetOf(radius)); draws.length = 0;
        f.step(1 / hz, { playing: true, gpuClass, ...opts });
        return draws.map((x) => (has(x, lays) ? 'lay' : has(x, carries) ? 'carry' : '')).filter(Boolean).join(' ');
      };
      // (the window opens and its programs come within some frames)
      let opened = 0; while (opened < 60 && !frame(60, 0.05).includes('lay')) opened++;
      assert.ok(opened < 60 && (hyp ? f.stats().hypZoomActive : f.stats().zoomActive), `${device} ${sig}: the window is open`);
      for (const radius of [0.01, 0.05]) for (const [hz, sixtieths] of [[60, 1], [30, 2], [20, 3]]) {
        const name = `${device} ${sig}, a nozzle of ${radius} at ${hz} pictures a second`, stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
        // (the first five long frames on end are taken at once: whether the screen is slow is not known yet)
        frame(60, radius); if (hz < 60) for (let i = 0; i < 5; i++) assert.equal(frame(hz, radius), 'lay carry', `${name}, frame ${i}`);
        const way = frame(hz, radius, { stepClock }), steps = radius < 0.015 ? 2 : 1;
        assert.equal(stepClock.steps, steps, name);
        // (at sixty the first of the fluid's two steps carries the dye, and the lay comes before the second. The hyperbolic window of an iPad waits for the last, and takes the frame at once)
        const legs = atOnce && hyp ? 1 : steps;
        assert.equal(way, hz === 60 ? (legs === 2 ? 'carry lay carry' : 'lay carry') : Array(sixtieths * legs).fill('lay carry').join(' '), name);
        assert.ok(Math.abs(stepClock.childMs - 1000 / hz) < 1e-6, `${name}: all of the frame's time, ${stepClock.childMs}`);
      }
      // A card that is late has long frames too, and is asked for no more in them than it was: not while it has a picture to do still, nor for a while after; and not where the frames got longer with the parts.
      const frames = (n, hz = 30) => Array.from({ length: n }, () => (frame(hz, 0.05) === 'lay carry' ? 1 : 0)), last = (list) => list.lastIndexOf(1) + 1, name = `${device} ${sig}`;
      frame(60, 0.05); assert.deepEqual(frames(8), [1, 1, 1, 1, 1, 0, 0, 0], name);
      isBusy = true; assert.deepEqual(frames(5), [1, 1, 1, 1, 1], `${name}, a late card`); isBusy = false; assert.equal(last(frames(90)), 59, `${name}, after it`);
      const longer = frames(140, 20); assert.deepEqual([longer[0], last(longer)], [0, 121], `${name}: the frames in parts went from 33 ms to 50, and the second of those is at once, and 120 more`);
      // (in a fast swipe on a weaker card the whole grid sits every other step out at the lowest level and makes up for it in the next. That is no long frame: one lay, as ever. At the level above it goes on in every frame since Thu 31 Dec 2026: motionGatesNext, plan-fluid-step.js)
      for (const tier of [1, 2]) {
        const steps = [], swipe = { playing: false, tier, motionAlpha: 0.85, swipeFast: true, px60: 24, gpuClass: 'mobile_mid' };
        for (let i = 0; i < 6; i++) {
          const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 }, way = frame(60, 0.01, { ...swipe, stepClock });
          steps.push(stepClock.steps);
          assert.ok(way.split(' ').filter((w) => w === 'lay').length <= 1, `${device} ${sig}, level ${tier}, frame ${i} of a swipe: ${way}`);
        }
        const said = `${device} ${sig}, level ${tier}: the grid's steps in a swipe, ${steps}`;
        if (tier === 1) assert.ok(steps.every((n) => n === 2), said); else assert.ok(steps.includes(0) && steps.includes(2), said);
      }
    } finally { restore(); }
  }
});

// The first form of that asked every long frame for four times the work, whatever it was long for. On a card that is late a frame is long for just that: with so much more to do the next one is long
// as well, and so on. Counted here: a card that needs `ms` for a picture at sixty, by the shares of his view on the mini (22 for all but the window, 6.5 for a carry of its ink, 3.5 for a lay), in a
// browser that lets `deep` pictures wait for the card (two: Chrome; one: a WebKit that is full), on a screen that gives a frame every `P` ms (the page draws in those a sixtieth apart), and with a stall
// of the page's own of 40 ms in every two seconds.
function onCard({ ms, deep, P = 1000 / 60, every = 1000 / 60, inParts }) {
  const k = ms / 38.5, atSixty = 38.5 * k, atOnce = 32 * k, sixtieth = 20 * k, waiting = [];
  let free = 0, last = 0, n = 0, split = 0;
  for (let i = 1; i * P < 60000; i++) {
    const t = i * P, gap = t - last;
    while (waiting.length && waiting[0] <= t) waiting.shift();
    if (t % 2000 < 40 || waiting.length >= deep || gap < 0.78 * every) continue;
    const dt = Math.min(50, gap), parts = inParts(gap, sixtiethsOf(dt / 1000) > 1, waiting.length) ? sixtiethsOf(dt / 1000) : 1;
    last = t; n++; if (parts > 1) split++;
    free = Math.max(free, t) + (sixtiethsOf(dt / 1000) === 1 ? atSixty : parts > 1 ? 22 * k + parts * sixtieth : atOnce);
    waiting.push(free);
  }
  return { fps: n / 60, share: split / n };
}
test('a card that is late gives as many pictures a second as if every long frame were taken at once, and on a slow screen nearly all are in parts', (t) => {
  let worst = 0;
  for (const deep of [2, 1]) for (const P of [1000 / 60, 1000 / 120]) for (const ms of [8, 12, 14, 16, 17, 18, 20, 22, 25, 30, 36, 45, 60]) {
    const at = { ms, deep, P }, once = onCard({ ...at, inParts: () => false }), all = onCard({ ...at, inParts: (gap, isLong) => isLong }), now = onCard({ ...at, inParts: createLongFrames() });
    worst = Math.max(worst, 1 - all.fps / once.fps);
    if (ms === 18) t.diagnostic(`a card of ${ms} ms, ${deep === 2 ? 'Chrome' : 'a full WebKit'}, ${Math.round(1000 / P)} Hz: ${once.fps.toFixed(1)} pictures a second with each long frame at once, ${all.fps.toFixed(1)} with each in parts, ${now.fps.toFixed(1)} now`);
    assert.ok(now.fps > 0.98 * once.fps, `${ms} ms, ${deep} deep, ${(1000 / P).toFixed(0)} Hz: ${now.fps.toFixed(1)} pictures a second for ${once.fps.toFixed(1)}`);
  }
  assert.ok(worst > 0.5, `the count sees what each long frame in parts costs: ${(100 * worst).toFixed(0)} % of the pictures`);
  // (a phone that saves its battery, thirty a second, whose card has the time; and frames of 33 and 50 ms by turns)
  for (const ms of [6, 10, 14]) {
    const slow = onCard({ ms, deep: 2, every: 40, inParts: createLongFrames() });
    assert.ok(slow.share > 0.8, `${ms} ms on a screen of thirty: ${(100 * slow.share).toFixed(0)} % of the frames in parts`);
  }
  const rule = createLongFrames(), uneven = Array.from({ length: 200 }, (_, i) => rule(i % 2 ? 50 : 1000 / 30, true, 0));
  assert.equal(uneven.lastIndexOf(false), 4, 'and at uneven times');
  // (a lone long frame, the page's own stall; and a page that was away)
  assert.deepEqual([[17, false], [33, true], [17, false], [10000, true], [17, false]].map(([gap, isLong]) => rule(gap, isLong, 0)), [false, false, false, false, false]);
  // The engine takes a card for hot from 13 ms a picture on, and solves the flow in fewer turns. In parts a picture of a thirtieth of a second is the work of two: 20 ms are 10 for each.
  const isHot = (gpuMs, longInParts) => { const ctx = { canvas: {}, devGl: deviceView({}, 'desktop_high'), gpuHot: false, gpuHotCoolFrames: 0, longInParts, lastStepDt: 1 / 30, gpuMonitor: { snapshot: () => ({ gpuMs, gpuQueueMs: 0 }) } }; installPace(ctx); return ctx.updateGpuHot(); };
  assert.deepEqual([[20, true], [27, true], [20, false], [12, false]].map((x) => isHot(...x)), [false, true, true, false]);
});

// The window's own soft spots (SOFT_RATE), one at every step, on fluid that passes the nozzle at `pace` spot radii a
// step and comes as near as the level w0 = exp(-d²/r²): the ink it leaves with, the mean over where the steps fall.
const softRate = (w) => {
  const t = Math.max(0, Math.min(1, (w - SOFT_RATE.from) / (SOFT_RATE.to - SOFT_RATE.from)));
  return SOFT_RATE.skirt + (SOFT_RATE.core - SOFT_RATE.skirt) * t * t * (3 - 2 * t);
};
function inkOfSpots(w0, pace) {
  const span = Math.ceil(4 / pace) + 1;
  let mean = 0;
  for (let n = 0; n < 8; n++) {
    let keep = 1;
    for (let k = -span; k <= span; k++) {
      const w = w0 * Math.exp(-((pace * (k + (n + 0.5) / 8)) ** 2));
      keep *= Math.exp(-w * softRate(w));
    }
    mean += (1 - keep) / 8;
  }
  return mean;
}

test('the nozzle\'s side stands where a ribbon of whole ink carries the light of the window\'s own soft spots', () => {
  assert.ok(Object.isFrozen(STREAM_INK) && Object.isFrozen(STREAM_INK.pace) && Object.isFrozen(STREAM_INK.still) && Object.isFrozen(SOFT_RATE));
  const level = (p) => (STREAM_INK.rise * p) / (p + STREAM_INK.half);
  // Counted again from the rates, for a nozzle by itself in a straight stream: the soft spots' ribbon has so much
  // light to each side of its middle (in spot radii of whole ink), and the law's line stands that far out, within
  // two hundredths, at every pace the law reads.
  for (const pace of [0.04, 0.05, 0.07, 0.1, 0.15, 0.2, 0.26, 0.33, 0.4, 0.5, 0.6, 0.8, 1, 1.3, 1.6, 2, 2.5]) {
    let light = 0;
    for (let d = 0.005; d < 4; d += 0.01) light += 0.01 * inkOfSpots(Math.exp(-d * d), pace);
    const side = Math.sqrt(Math.log(1 / level(pace)));
    assert.ok(Math.abs(side / light - 1) < 0.02, `pace ${pace}: the line stands ${side.toFixed(3)} radii out, the soft spots' light is ${light.toFixed(3)}`);
  }
  // The soft spots left a slow stream's middle with all its ink, and a fast one's with less: 0.89 at a radius a step,
  // half at two and a half. The ribbon's ink is whole at every pace, and its line closes in instead.
  assert.ok(inkOfSpots(1, 0.5) > 0.98 && Math.abs(inkOfSpots(1, 1) - 0.89) < 0.01 && inkOfSpots(1, 2.5) < 0.55);
  assert.ok(Math.sqrt(Math.log(1 / level(2.5))) < 0.45 && Math.sqrt(Math.log(1 / level(0.5))) > 1);
  // (the line as it was first drawn, by the piece's own rate of 1.5, lay where these spots leave a fifth of the ink:
  // a ribbon twice as wide as the streak it stood for)
  assert.ok(inkOfSpots((Math.LN2 / (1.5 * Math.sqrt(Math.PI))) * 0.4, 0.4) < 0.25 && level(0.4) > 2.5 * (Math.LN2 / (1.5 * Math.sqrt(Math.PI))) * 0.4);
  // The line is inside the spot at every pace the law reads (a level under one), and outside its middle.
  for (const pace of STREAM_INK.pace) assert.ok(level(pace) > 0 && level(pace) < 1);
  assert.ok(level(STREAM_INK.pace[1]) < 0.9);
  // Even the slowest stream's line is inside what a tile lists of a copy (3.74 radii), with the reach to spare.
  assert.ok(Math.sqrt(Math.log(1 / level(STREAM_INK.pace[0])) + Math.LN2) < STREAM_INK.reach && STREAM_INK.reach < 3.74);
  assert.ok(STREAM_INK.still[0] >= STREAM_INK.pace[0] && STREAM_INK.still[1] > STREAM_INK.still[0] && STREAM_INK.still[1] < STREAM_INK.pace[1]);
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`paced = clamp(pace, ${STREAM_INK.pace[0].toFixed(3)}, ${STREAM_INK.pace[1].toFixed(3)});`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`return ${STREAM_INK.rise.toFixed(3)} * paced / (paced + ${STREAM_INK.half.toFixed(3)});`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`brink = zStreamLevel(zStreamAsked(pace, alike)), side = brink * clamp(${(2 * STREAM_INK.rim).toFixed(3)} * sqrt(log(1.0 / brink)) * cell * sqrt(inv), 0.05, 0.9)`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`rest = max(coarse, 1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace));`));
  // The ink inside the line is whole: the ribbon's cover is all that scales it (what is wanting of it: "once",
  // below), and no level by the pace.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('float alpha = clamp(mask * mix(fresh, laid, rest), 0.0, 1.0);'));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('return vec4(clamp(ink * alpha + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));'));
  assert.ok(!/zStreamPeak|peak/.test(ZOOM_SPLAT_INK_GLSL));
  // Fluid at rest takes the window's own soft spot, at the window's own rate; and the old law is still there, with
  // the rates it had, for a well and for a stroke of the pencil.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('float zSoftRate(float w) { return mix(0.42, 1.55, smoothstep(0.24, 0.80, w)); }'));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('vec4 zBlendSplatInk(vec4 cur, float wSum, vec4 colH, float boostScale, float boostCap) {'));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('float effRate = isHard > 0.5 ? 0.14 : zSoftRate(wSum);'));
});

// The shader's arithmetic for one copy of a nozzle of radius 1 and fluid that goes straight past it, `d` radii off its
// middle at `pace` radii a step: the ink that zStreamCopy and zStreamInk leave on it, for steps that find the fluid
// `phase` of a step past its nearest place. brink, side: the line's level and half its side's width.
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function inkPassing({ d, pace, phase, brink, side, once = true }) {
  let keep = 1;
  for (let k = -Math.ceil(4 / pace) - 2; k <= Math.ceil(4 / pace) + 3; k++) {
    // e: from the nozzle to the fluid now; back: to where it was a step ago
    const along = (k + phase) * pace, e2 = d * d + along * along, eb = -along * pace, b2 = pace * pace;
    const at = -eb / b2, t = Math.max(0, Math.min(1, at)), u = Math.max(1, Math.min(2, at));
    const level = Math.exp(-(e2 + t * (2 * eb + t * b2))), before = Math.exp(-(e2 + u * (2 * eb + u * b2)));
    const cover = smooth(brink - side, brink + side, level), had = smooth(brink - side, brink + side, before);
    const fresh = once
      ? Math.max(cover * smooth(STREAM_INK.whole, 1, had), Math.max(0, Math.min(1, (cover - had) / Math.max(1 - had, 1e-3))))
      : cover;
    keep *= 1 - fresh;
  }
  return 1 - keep;
}

test('fluid is painted once: a side takes what is wanting of its cover, and the steps sum to the cover itself', () => {
  for (const line of [
    'float at = b2 > 1e-16 ? -eb / b2 : 0.0, t = clamp(at, 0.0, 1.0), u = clamp(at, 1.0, 2.0);',
    'float level = exp(-min(40.0, max(0.0, e2 + t * (2.0 * eb + t * b2)) * inv));',
    'acc.z += exp(-min(40.0, max(0.0, e2 + u * (2.0 * eb + u * b2)) * inv));',
    'float cover = smoothstep(brink - side, brink + side, acc.x);',
    'float had = (1.0 - rank.y) * smoothstep(brink - side, brink + side, acc.z);',
    `float fresh = max(ribbon * smoothstep(${STREAM_INK.whole.toFixed(2)}, 1.0, had), clamp((ribbon - had) / max(1.0 - had, 1e-3), 0.0, 1.0));`,
  ]) assert.ok(ZOOM_SPLAT_INK_GLSL.includes(line), line);
  const brink = 0.5, side = 0.2;
  let hardest = 0;
  for (const pace of [0.2, 0.33, 0.5, 0.8, 1, 1.6, 2.5]) for (const phase of [0, 0.13, 0.37, 0.5, 0.71, 0.94]) {
    for (let d = 0.5; d < 1.3; d += 0.02) {
      const want = smooth(brink - side, brink + side, Math.exp(-d * d));
      const got = inkPassing({ d, pace, phase, brink, side }), plain = inkPassing({ d, pace, phase, brink, side, once: false });
      // Where the side is (a cover under `whole`), the sum over the steps is the cover, wherever a step found the
      // fluid; nearer the middle the fluid is laid again whole, and has its cover or more.
      if (want <= STREAM_INK.whole) assert.ok(Math.abs(got - want) < 1e-9, `pace ${pace}, phase ${phase}, ${d.toFixed(2)} radii off: ${got} for ${want}`);
      else assert.ok(got >= want - 1e-9 && got <= 1, `pace ${pace}, phase ${phase}, ${d.toFixed(2)} radii off: ${got} for ${want}`);
      hardest = Math.max(hardest, plain - want);
    }
  }
  // Laid whole at every step the same side took up to this much more than its cover, and more the slower the stream:
  // a side that hardens until it shows the texels.
  assert.ok(hardest > 0.4, String(hardest));
});

// A jet's fluid about its nozzle, which stands at 0 and has the radius 1: `pace` radii a step upwards through its middle, and
// round again beside it, about two places `wide` radii to either hand (the flow of the stream function -pace·x·exp(-r²/2wide²)).
const turning = (pace, wide) => ([x, y]) => { const g = pace * Math.exp(-(x * x + y * y) / (2 * wide * wide)); return [(g * x * y) / (wide * wide), g * (1 - (x * x) / (wide * wide))]; };
/** The ink that a step lays at the place p on fluid that had none, by the flat window's own words, from a nozzle of the full size. */
function inkByShader(sh, flow, p, cell) {
  const span = 12, gap = 1 / 60, sampler = Object.assign(([u, v]) => [...flow([span * (u - 0.5), span * (v - 0.5)]).map((c) => c / gap), 0, 0], { size: [2048, 2048] });
  sh.set({ uInkFlow: sampler, uInkGap: gap, uInkLate: 1, uInkRate: 1 });
  const [back, bend] = sh.call('eStreamBack', p.map((c) => c / span + 0.5), span, [0, 0]), b2 = back[0] ** 2 + back[1] ** 2, cut = sh.call('zStreamCut', 1, b2, gap, 1, 1, 0);
  assert.deepEqual(bend, [0, 0], 'the way\'s bend is not asked for');
  const [, acc, dom] = sh.call('zStreamCopy', [0, 0, 0], [0, 0, 0, 1], p[0] ** 2 + p[1] ** 2, cut * (p[0] * back[0] + p[1] * back[1]), cut * cut * b2, 1, 1);
  return sh.call('zStreamInk', [0, 0, 0, 0], [0, 0], [acc[0], acc[1], 0], dom, cut * cut * b2, cut, 1, cell, sh.call('zStreamCoarse', 1, cell, 1), sampler, [0.5, 0.5], 1, [1, 1, 1], 0, 1, 0)[0][3];
}
/** The same in JavaScript, with the line by the pace at the place `asked` (of the foot of the nozzle's middle on the line of the fluid's way), and by `share` of it. */
function inkByPlace(flow, p, cell, asked, share) {
  const at0 = flow(p), back = flow(p.map((c, i) => c - 0.5 * at0[i])).map((v) => -v), b2 = back[0] ** 2 + back[1] ** 2, eb = p[0] * back[0] + p[1] * back[1];
  const at = b2 > 1e-16 ? -eb / b2 : 0, t = Math.max(0, Math.min(1, at)), level = Math.exp(-(p[0] ** 2 + p[1] ** 2 + t * (2 * eb + t * b2)));
  const pace = share * Math.hypot(...flow(asked(p.map((c, i) => c + at * back[i])))), brink = lineOf(pace), side = brink * Math.max(0.05, Math.min(0.9, 2 * STREAM_INK.rim * Math.sqrt(Math.log(1 / brink)) * cell));
  return smooth(brink - side, brink + side, level);
}
const lineOf = (pace) => { const p = Math.max(STREAM_INK.pace[0], Math.min(STREAM_INK.pace[1], pace)); return (STREAM_INK.rise * p) / (p + STREAM_INK.half); };
/** How far out the ink ends in every direction, two degrees apart, and the most that it goes in or out from one to the next. */
function outline(inkAt) {
  const out = Array.from({ length: 180 }, (_, i) => { const a = (i * Math.PI) / 90; let r = 0; while (r < 4 && inkAt([r * Math.cos(a), r * Math.sin(a)]) >= 0.5) r += 0.01; return r; });
  return { out, jump: Math.max(...out.map((r, i) => Math.abs(r - out[(i + 1) % 180]))) };
}

// His note of Sun 20 Dec 2026, 12:03, of 3333 at 2.2 times: "while zoomed in, and there's still... some things look
// pixelated". The nozzles of its jets were torn: beside a nozzle the fluid turns round, and there the straight line of
// its way points anywhere, so one texel asked for its line at the middle of the jet and the next in the dead water beside
// it. (Until Sat 26 Dec 2026: "One line" at STREAM_INK.)
test('a nozzle has one line for all of its fluid: its side is one even line round it, however the fluid turns beside it', () => {
  for (const line of [
    `float pace = coarse < 1.0 ? ${STREAM_INK.beside.toFixed(3)} * length(zInkFlow(flow, clamp(mid, vec2(0.0), vec2(1.0)))) * sqrt(inv) / 60.0 / times * dom.w : 0.0;`,
    'float zStreamLevel(float pace) {',
    // (a copy says when it comes to give most of the level, and the window keeps where it stands)
    'bool zStreamCopy(inout vec3 acc, inout vec4 dom, float e2, float eb, float b2, float inv, float times) {',
    'if (level <= dom.x) return false;',
    // (the flow is read as a smooth surface, by four reads, in every window)
    'vec2 zInkFlow(sampler2D flow, vec2 uv) {',
  ]) assert.ok(ZOOM_SPLAT_INK_GLSL.includes(line), line);
  const sh = shader(ZOOM_SPLAT_SHADERS.ZOOM_SPLAT_DYE_FS), cell = 1 / 60, middle = () => [0, 0], foot = (p) => { const l = Math.hypot(...p); return p.map((c) => c * Math.min(1, 1.1 / Math.max(l, 1e-9))); };
  let torn = 0, most = 0;
  for (const pace of [0.3, 0.6, 0.9, 1.2]) for (const wide of [0.9, 1, 1.1, 1.2, 1.3, 1.6]) {
    const name = `${pace} radii a step, turning ${wide} radii out`, flow = turning(pace, wide), now = outline((p) => inkByPlace(flow, p, cell, middle, STREAM_INK.beside)), was = outline((p) => inkByPlace(flow, p, cell, foot, 1));
    // (the shader's own words end the ink where this file's copy of them does)
    for (let i = 0; i < 180; i += 6) {
      const [less, more] = [-0.03, 0.03].map((d) => inkByShader(sh, flow, [Math.cos((i * Math.PI) / 90), Math.sin((i * Math.PI) / 90)].map((c) => c * (now.out[i] + d)), cell));
      assert.ok(less >= 0.5 && more < 0.5, `${name}, ${2 * i} degrees: ${less.toFixed(2)} and ${more.toFixed(2)} to either side of ${now.out[i].toFixed(2)}`);
    }
    assert.ok(now.jump < 0.08, `${name}: ${now.jump.toFixed(2)}`);
    if (was.jump > 0.2) torn++;
    most = Math.max(most, was.jump);
  }
  // (asked where the fluid's way comes nearest, no further out than 1.1 radii, the same nozzles have a side that jumps)
  assert.ok(torn >= 8 && most > 0.7, `${torn} of 24 torn, by ${most.toFixed(2)} radii`);
});

test('where a window\'s texels are few to a nozzle it lays the window\'s own soft spot, as it did: one law to a window', () => {
  assert.ok(Object.isFrozen(STREAM_INK.fine));
  assert.deepEqual([...STREAM_INK.fine], [3, 6]);
  const [few, many] = STREAM_INK.fine;
  for (const line of [
    'float zStreamCoarse(float r, float wide, float times) {',
    `return 1.0 - smoothstep(${few.toFixed(3)}, ${many.toFixed(3)}, r * min(times, ${STREAM_INK.slim.toFixed(3)}) / max(wide, 1e-24));`,
    `float rest = max(coarse, 1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace));`,
    // (the soft spots' sum, which the ink takes that is at rest in either way, laid as zBlendSplatInk lays it: one spot
    // a lay at the window's own rate, with no count of the time between two lays)
    // (a nozzle narrower than the full size has one of its own: below)
    ': exp(-min(40.0, e2 * inv));',
    'float spot = min(1.2, acc.y), laid = times > 1.0 ? zNarrowInk(acc.y, acc.x, times, alike) : 1.0 - exp(-spot * zSoftRate(spot));',
    'float alpha = clamp(mask * mix(fresh, laid, rest), 0.0, 1.0);',
    'float alpha = clamp(1.0 - exp(-wSum * effRate), 0.0, 1.0);',
  ]) assert.ok(ZOOM_SPLAT_INK_GLSL.includes(line), line);
  assert.ok(!/uInkSteps|float steps/.test(ZOOM_SPLAT_INK_GLSL + STREAM_INK_UNIFORMS));
  const coarse = (texels) => 1 - smooth(few, many, texels);
  assert.equal(coarse(few), 1);
  assert.equal(coarse(many), 0);
  for (let t = 0.5; t < 12; t += 0.25) assert.ok(coarse(t) >= coarse(t + 0.25) && coarse(t) >= 0 && coarse(t) <= 1, String(t));
  // Why these two. A ribbon's side is `rim` texels to either hand of its line, and the fastest stream the law reads
  // has its line nearest the nozzle's middle. Where the radius is `few` texels that line is nearer the middle than the
  // side is wide, and there is no ribbon to draw; where it is `many` the line is clear of its own side.
  const level = (p) => (STREAM_INK.rise * p) / (p + STREAM_INK.half), out = (p) => Math.sqrt(Math.log(1 / level(p)));
  assert.ok(out(STREAM_INK.pace[1]) * few < STREAM_INK.rim && out(STREAM_INK.pace[1]) * many > STREAM_INK.rim, `${out(STREAM_INK.pace[1])}`);
  // Counted at his screens on Sat 19 Dec 2026, in texels of the window's coarsest place: his view (∗238 on the band
  // at 9.2×) has a jet's thinner nozzle 27 texels wide on the laptop, 10.7 on the iPad and 6.8 on a phone, a ribbon on
  // each. A window that holds a whole surface has it a texel or two wide: the soft spot.
  for (const texels of [27, 10.7, 6.8]) assert.equal(coarse(texels), 0, String(texels));
  for (const texels of [1.5, 2.3, 2.4]) assert.equal(coarse(texels), 1, String(texels));
  assert.ok(coarse(3.5) > 0.9);
});

// Two finds of a reader who looked at the page as it opens with nozzles of 0.8 (Tue 29 Dec 2026), on his laptop's screen. From 1.75 to 2.75 times there was a dark line down each petal of the opening view: the window had two soft spots there with a valley between
// them, where nozzles of the full size have their sides already. And from 4 times on both sides of a stem of ∗2223 had a tooth to a step, 2 px deep.
test('a nozzle a little narrower than the full size has its sides in a window from the same zoom on as that; and a much narrower one is asked as if it were that much wider', () => {
  const sh = shader(ZOOM_SPLAT_SHADERS.ZOOM_SPLAT_DYE_FS), coarse = (size, texels) => sh.call('zStreamCoarse', size * texels, 1, 1 / size);
  assert.equal(1 / STREAM_INK.slim, JETS_NOZZLE, 'down to the size that the page opens with');
  for (let texels = 1; texels < 9; texels += 0.25) {
    for (const size of [1, 0.95, 0.9, 0.85, 0.8]) assert.ok(Math.abs(coarse(size, texels) - coarse(1, texels)) < 1e-6, `${size}, ${texels} texels`);
    for (const size of [0.5, 0.2, 0.1]) assert.ok(Math.abs(coarse(size, texels) - coarse(1, STREAM_INK.slim * size * texels)) < 1e-6, `${size}, ${texels} texels`);
  }
});

test('where the fluid comes nearest to a narrow nozzle on its bent way is found to a hundredth of the nozzle\'s radius, so that one step\'s piece of a stream\'s side joins the next one\'s', () => {
  const sh = shader(ZOOM_SPLAT_SHADERS.ZOOM_SPLAT_DYE_FS), dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  let worst = 0, sum = 0, n = 0;
  // (the way of a step, up to twice the nozzle's radius long, that bends by up to as much as half of itself; from places beside the nozzle, where its side is)
  for (const long of [0.4, 0.8, 1.2, 1.6, 2]) for (const part of [0, 0.15, 0.3, 0.5]) for (let a = 0; a < 6; a++) for (let b = 0; b < 12; b++) for (const out of [0.8, 1.1, 1.5]) {
    const turn = (Math.PI * a) / 6, side = (Math.PI * b) / 6, back = [long, 0], bend = [part * long * Math.cos(2 * turn), part * long * Math.sin(2 * turn)], e = [out * Math.cos(side), out * Math.sin(side)];
    const at = (t) => e.map((x, i) => x + t * back[i] - t * (1 - t) * bend[i]);
    let least = Infinity; for (let i = 0; i <= 400; i++) { const x = at(i / 400); least = Math.min(least, Math.hypot(...x)); }
    if (least > 1.6) continue;
    const [, e2, eb, b2] = sh.call('zStreamBent', dot(e, e), dot(e, back), dot(back, back), dot(e, bend), dot(back, bend), dot(bend, bend)), t = Math.min(1, Math.max(0, -eb / Math.max(b2, 1e-16))), got = Math.sqrt(Math.max(0, e2 + t * (2 * eb + t * b2)));
    worst = Math.max(worst, Math.abs(got - least)); sum += Math.abs(got - least); n++;
  }
  assert.ok(n > 1000 && sum / n < 0.002 && worst < 0.06, `${n} ways: ${(sum / n).toFixed(4)} of a radius off in the mean, and ${worst.toFixed(3)} at the most`);
});

// His ask of Mon 28 Dec 2026, about 16:54, that the size of the Jets' nozzles be a row of the menu (src/nozzle.js). A nozzle with few texels to it has the window's soft spot, whose rate goes by its level (SOFT_RATE).
// Laid along the way of the fluid a narrow one has no such level at a texel, and by what it has there its streams were up to 0.38 thinner in ink than those of the full size.
test('a narrow nozzle with few texels to it leaves a stream what the round spots of one of the full size leave in it, and whole along its length', () => {
  const sh = shader(ZOOM_SPLAT_SHADERS.ZOOM_SPLAT_DYE_FS), phases = [0, 0.2, 0.4, 0.6, 0.8];
  // (the ink of a place `y` beside the middle of a stream that goes `pace` of a full size's radii in a step, once it is past; the ribbon left out of it)
  const left = (size, pace, y, phase) => {
    let keep = 1; const steps = Math.ceil(4 / pace) + 2, inv = 1 / (size * size);
    for (let k = -steps; k <= steps; k++) {
      const x = (k + phase) * pace, [, acc] = sh.call('zStreamCopy', [0, 0, 0], [0, 0, 0, 1], x * x + y * y, -x * pace, pace * pace, inv, 1 / size), w = Math.min(1.2, acc[1]);
      keep *= size < 1 ? 1 - sh.call('zNarrowInk', acc[1], acc[0], 1 / size, 0) : Math.exp(-w * sh.call('zSoftRate', w));
    }
    return 1 - keep;
  };
  let worst = 0, sum = 0, n = 0, uneven = 0;
  for (const pace of [0.15, 0.3, 0.6, 0.9, 1.2]) for (const y of [0, 0.4, 0.8, 1.2, 1.6, 2]) {
    const own = phases.reduce((m, phase) => m + left(1, pace, y, phase) / phases.length, 0);
    for (const size of [0.5, 0.3, 0.2, 0.1]) {
      const mine = phases.map((phase) => left(size, pace, y * size, phase)), off = Math.abs(mine.reduce((a, b) => a + b, 0) / phases.length - own);
      worst = Math.max(worst, off); sum += off; n++; uneven = Math.max(uneven, Math.max(...mine) - Math.min(...mine));
    }
  }
  assert.ok(sum / n < 0.012 && worst < 0.065, `the ink is off by ${(sum / n).toFixed(4)} in the mean and by ${worst.toFixed(3)} at the most`);
  assert.ok(uneven < 0.05, `and along a stream it goes up and down by ${uneven.toFixed(3)}`);
});

// QUEUE.md, item 73: "in the window of a zoom thin arms of ∗442 and the hearts of 23∞ are thinner and darker than without a window". The line stands for the spots that a window laid once, at a rate of their own (SOFT_RATE), and those leave a stream a quarter narrower than the
// piece's own do. At 0.8 the whirls beside the mouths of 23∞ stayed hollow for it (Wed 30 Dec 2026).
test('the narrower the nozzles are set, the nearer a window\'s ribbon comes to the ink that the piece\'s own spots leave in a stream: from a half on it has as much, at the full size it is what it was, and under the slider it gets narrower all the way', () => {
  const sh = shader(ZOOM_SPLAT_SHADERS.ZOOM_SPLAT_DYE_FS), dy = 0.05, alike = (size) => sh.call('zStreamAlike', 1 / size), line = (pace, by) => Math.sqrt(Math.log(1 / sh.call('zStreamLevel', sh.call('zStreamAsked', pace, by))));
  // (across half a stream that goes `pace` of a full size's radii in a step: the ink of round spots laid once in each at the piece's rate, whatever phase of a step finds the fluid)
  const piece = (pace) => { let sum = 0; for (let y = dy / 2; y < 4; y += dy) for (let k = 0; k < 4; k++) { let depth = 0; for (let x = -6 + (k / 4) * pace; x < 6; x += pace) depth += 1.5 * Math.exp(-x * x - y * y); sum += ((1 - Math.exp(-depth)) * dy) / 4; } return sum; };
  assert.deepEqual([1, 0.8, 0.5, 0.2].map((size) => +alike(size).toFixed(6)), [0, 0.4, 1, 1]);
  assert.ok(Object.isFrozen(STREAM_INK.alike));
  let less = 1;
  for (const pace of [0.1, 0.15, 0.2, 0.35, 0.55, 0.8, 1.1, 1.5, 2, 2.2]) {
    const want = piece(pace), own = line(pace, 0), now = line(pace, 1);
    // (of a slower stream than these the line would lie outside of what a tile lists)
    assert.ok(Math.abs(now / want - 1) < (pace < 0.15 ? 0.06 : 0.015), `${pace} radii a step: a ribbon with ${now.toFixed(3)} to either side of its middle, and the piece's stream has ${want.toFixed(3)}`);
    assert.equal(sh.call('zStreamAsked', pace, 0), Math.fround(pace), `${pace}: at the full size the line of before`);
    less = Math.min(less, own / want);
    // (a nozzle's own width goes along with its size. No stream's side goes faster than this in a step, but for one at the end of the Viscosity slider)
    if (pace < 2) for (let size = 1; size > 0.11; size -= 0.05) { const [a, b] = [size, size - 0.05].map((s) => s * line(pace, alike(s))); assert.ok(b < a, `${pace} radii a step, from ${size.toFixed(2)} to ${(size - 0.05).toFixed(2)}: ${a} and ${b}`); }
  }
  assert.ok(less < 0.8, `the line of before had ${less.toFixed(2)} of it`);
  // (and so a nozzle with few texels to it, which lays a soft spot: at the piece's rate then)
  for (const w of [0.1, 0.4, 0.8]) assert.ok(Math.abs(sh.call('zNarrowInk', w, w, 5, 1) - (1 - Math.exp(-w * 1.5 * 5))) < 1e-6 && sh.call('zNarrowInk', w, w, 5, 1) > sh.call('zNarrowInk', w, w, 5, 0));
});

// Of the windows alone, whose texels are fine enough to show it (∗238 at 9.2 times and 0.2 of the page's nozzle, Mon 28 Dec 2026).
test('past a narrow nozzle the fluid is followed round the bend of its way: by a straight one a stream that turns had a tooth to a step along its sides', () => {
  const sh = shader(ZOOM_SPLAT_SHADERS.ZOOM_SPLAT_DYE_FS), span = 12, gap = 1 / 60, phases = [0, 0.2, 0.4, 0.6, 0.8], most = { bent: 0, straight: 0 }, gentle = { bent: 0, straight: 0 }; let sum = 0, n = 0;
  for (const size of [0.2, 0.1]) for (const pace of [0.6, 1]) for (const wide of [2, 3, 6]) {
    // (fluid that turns round a place `wide` radii of a nozzle of the full size beside this one, which stands at 0)
    const turn = -pace / wide, sampler = Object.assign(([u, v]) => [(-turn * span * (v - 0.5)) / gap, (turn * (span * (u - 0.5) - wide)) / gap, 0, 0], { size: [2048, 2048] });
    sh.set({ uInkFlow: sampler, uInkGap: gap, uInkLate: 1, uInkRate: 1 / size });
    for (const y of [-1.2, 0, 1.2]) {
      // (the ink of a place two steps down the stream, and then of where its fluid was a step before, and so on, by the way back itself: the dye is carried by that)
      const all = phases.map((phase) => {
        const a = turn * (2 + phase), l = wide - y * size, sums = [0, 0]; let p = [wide - l * Math.cos(a), -l * Math.sin(a)];
        for (let k = 0; k < 6; k++) {
          const uv = p.map((c) => c / span + 0.5), [back, bend] = sh.call('eStreamBack', uv, span, [0, 0]);
          [bend, [0, 0]].forEach((by, i) => { sums[i] += sh.call('eStreamCopy', [0, 0, 0], [0, 0, 0, 1], [0.5, 0.5], uv, span, p, back, by, back[0] ** 2 + back[1] ** 2, 1, 1 / (size * size), 1 / size, [0, 0])[1][1]; });
          p = p.map((c, i) => c + back[i]);
        }
        return sums;
      });
      const [bent, straight] = [0, 1].map((i) => { const of = all.map((s) => s[i]); return (Math.max(...of) - Math.min(...of)) / Math.max(...of); });
      for (const of of wide > 5 ? [most, gentle] : [most]) { of.bent = Math.max(of.bent, bent); of.straight = Math.max(of.straight, straight); }
      sum += bent; n++;
    }
  }
  const says = ({ bent, straight }) => `along a stream the ink goes up and down by ${bent.toFixed(3)} of itself, and by the straight way by ${straight.toFixed(2)}`;
  assert.ok(gentle.bent < 0.02 && gentle.straight > 0.3, `a gentle bend: ${says(gentle)}`);
  assert.ok(most.bent < 0.25 && sum / n < 0.04 && most.straight > 0.6, `a sharp one, of half a radian in a step: ${says(most)}`);
});

// What the last step laid on the fluid was asked along the straight line on which the fluid came: where it turned that is another place, and a side was laid twice at the one step and not at all at the next. (Wed 30 Dec 2026; the teeth of QUEUE.md, item 73, at 1.1 s of the
// round, where the stream of ∗2223 goes round a dark eye. They were 1 to 3 px deep on his laptop at 8 times, and 4 with the line of STREAM_INK's `alike`, which lies farther out, where the fluid turns more.)
// (It stood on the disc, and was asked here of the plane's window alone until a reader put the fault back into the disc's, that evening: nothing saw it.)
test('fluid that turns beside a narrow nozzle is painted once too: the steps together lay on it the cover that it had where it came nearest, in the window on the plane and in the one on the disc, by a round nozzle and by one that is longer than wide', () => {
  const span = 12, gap = 1 / 60, cell = 0.02, UNIT = 0.01, I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // (how each goes back from a place p, and what a copy of the nozzle has there. Both are told in radii of the full size; on the disc that is a hundredth of the surface's own unit, about its middle, where the surface is as good as flat)
  const plane = shader(ZOOM_SPLAT_SHADERS.ZOOM_SPLAT_DYE_FS), disc = shader(HYP_ZOOM_SPLAT_SHADERS.HYP_ZOOM_SPLAT_DYE_FS), uvOf = (p) => p.map((c) => c / span + 0.5);
  const WINDOWS = {
    plane: { sh: plane, unit: 1, told: {}, back(p) { const [back, bend] = plane.call('eStreamBack', uvOf(p), span, [0, 0]); return { back, bend, b2: back[0] ** 2 + back[1] ** 2 }; }, copy: (p, { back, bend, b2 }, ...rest) => plane.call('eStreamCopy', [0, 0, 0], [0, 0, 0, 1], [0.5, 0.5], uvOf(p), span, p, back, bend, b2, ...rest) },
    disc: {
      sh: disc, unit: UNIT, told: { uWinMode: 0, uWinCenter: [0, 0], uWinHalf: [(span * UNIT) / 4, (span * UNIT) / 4] },
      back(p) { const w = p.map((c) => (c * UNIT) / 2), q = disc.call('fromWin', w, 0), [back, b2, bend] = disc.call('hStreamBack', I, q, w, uvOf(p), disc.call('lamWin', w, 0), 0, [0, 0, 0]); return { q, back, bend, b2 }; },
      copy: (p, { q, back, bend, b2 }, ...rest) => disc.call('hStreamCopy', [0, 0, 0], [0, 0, 0, 1], [0, 0, 1], q, [0, 0, 1], back, bend, b2, ...rest),
    },
  };
  for (const [name, { sh, unit, told, back, copy }] of Object.entries(WINDOWS)) for (const l of [[0, 0], [0.5, -0.4]]) {
    // (so many times as broad as a round one the long one stands across the stream, which goes along y)
    let worst = 0, sum = 0, n = 0; const many = Math.hypot(...l), part = 1 - many ** 2, broad = many ? Math.hypot(l[0] / many / part, l[1] / many) : 1;
    for (const size of [0.8, 0.5]) for (const pace of part < 1 ? [0.6] : [0.3, 0.6]) for (const wide of part < 1 ? [2, 4] : [1.2, 2, 4]) {
      // (fluid that turns round a place `wide` radii of a nozzle of the full size beside this one, which stands at 0, `pace` of them a step in its middle)
      const turn = -pace / wide, rate = 1 / size, inv = (rate / unit) ** 2, alike = Math.min(1, 2 - 2 * size), sampler = Object.assign(([u, v]) => [(-turn * unit * span * (v - 0.5)) / gap, (turn * unit * (span * (u - 0.5) - wide)) / gap, 0, 0], { size: [2048, 2048] });
      sh.set({ ...told, uInkFlow: sampler, uInkGap: gap, uInkLate: 1, uInkRate: rate });
      const brink = sh.call('zStreamLevel', sh.call('zStreamAsked', STREAM_INK.beside * pace * part, alike)), side = brink * Math.max(0.05, Math.min(0.9, 2 * STREAM_INK.rim * Math.sqrt(Math.log(1 / brink)) * cell * rate));
      for (const hand of [1, -1]) for (let k = 0; k < 30; k++) for (const phase of [0.1, 0.35, 0.6, 0.85]) {
        // (a parcel that passes on the side of the stream; found six steps on, and followed back by the way that the dye is carried)
        const far = wide - hand * size * broad * Math.sqrt(Math.log(1 / brink)) * (0.9 + k / 145), a = turn * (6 + phase); let p = [wide - far * Math.cos(a), -far * Math.sin(a)], keep = 1, want = 0;
        for (let i = 0; i < 13; i++) {
          const way = back(p), cut = sh.call('zStreamCut', size * unit, way.b2, gap, 1, rate, alike), [, acc, dom] = copy(p, way, cut, inv, rate, l);
          keep *= 1 - sh.call('zStreamInk', [0, 0, 0, 0], [0, 0], acc, dom, cut * cut * way.b2, cut, inv, cell * unit, sh.call('zStreamCoarse', size * unit, cell * unit, rate), sampler, [0.5, 0.5], 1, [1, 1, 1], 0, rate, alike)[0][3];
          want = Math.max(want, smooth(brink - side, brink + side, acc[0])); p = p.map((c, j) => c + way.back[j] / unit);
        }
        // (nearer the middle it is laid again whole)
        if (want > 0.05 && want < STREAM_INK.whole) { const off = Math.abs(1 - keep - want); worst = Math.max(worst, off); sum += off; n++; }
      }
    }
    assert.ok(n > (part < 1 ? 60 : 500) && worst < 0.1 && sum / n < 0.003, `${name}, ${(1 / part).toFixed(2)} times as long as wide: off by ${worst.toFixed(3)} at the most, and by ${(sum / n).toFixed(4)} in the mean of ${n}`);
  }
});

test('each window knows a stream in both ways it lays ink, and the piece\'s own picture lays it as it did', () => {
  const windows = {
    'the hyperbolic window, by passes': HYP_ZOOM_SPLAT_SHADERS, 'the hyperbolic window, by tiles': HYP_ZOOM_INK_SHADERS,
    'the flat window, by passes': ZOOM_SPLAT_SHADERS, 'the flat window, by tiles': ZOOM_INK_SHADERS,
  };
  for (const [name, shaders] of Object.entries(windows)) {
    const dye = Object.entries(shaders).filter(([, src]) => typeof src === 'string' && src.includes('zStreamInk(cur,'));
    assert.equal(dye.length, 1, `${name}: one program lays a stream's ink (${Object.keys(shaders)})`);
    const [key, src] = dye[0];
    for (const uniform of ['uniform sampler2D uInkFlow;', 'uniform float uInkGap;', 'uniform float uInkLate;', 'uniform float uInkRate;']) {
      assert.equal(src.split(uniform).length, 2, `${name} ${key}: ${uniform}`);
    }
    assert.ok(src.includes('zStreamCut(') && /[he]StreamCopy\(acc, dom, (mid|domAt),/.test(src), `${name} ${key}: the nozzle's copies, and the copy that gives most of the level kept`);
    // (the ink is handed the flow and where that copy stands in it; the flow is read smooth, never by a plain read; and
    // the way back goes by the flow at its middle, as the dye's own trace does: two smooth reads)
    const call = /zStreamInk\(cur, rank, acc, dom, cut \* cut \* back2, cut, (?:r2Inv|inv), cell, coarse, uInkFlow, (.+?), (?:1\.0|mask|friezeMask \* rosMask), /.exec(src);
    assert.ok(call, `${name} ${key}: the flow, and where the nozzle stands`);
    assert.ok(/^mid$|^hStreamUv\(home(Win)?, domAt\)$/.test(call[1]), `${name} ${key}: where the copy stands: ${call[1]}`);
    assert.ok(!/texture(Lod)?\(uInkFlow/.test(src), `${name} ${key}: a plain read of the flow`);
    // (one law to a window: whether its texels are many to the nozzle is asked of its coarsest texel, which on the
    // plane is any, and in the hyperbolic window the corner or the row furthest from where its chart is finest)
    const wide = /zStreamCoarse\((?:r|rEff|radius), (.+?), times\)[;,]/.exec(src);
    assert.ok(wide, `${name} ${key}: whether the nozzle has a side to keep`);
    assert.equal(wide[1], name.startsWith('the flat') ? 'cell' : 'hStreamWide(resF)', `${name} ${key}`);
    assert.ok(!src.includes('uInkSteps'), `${name} ${key}`);
    assert.ok(src.split('zInkFlow(uInkFlow,').length >= 3, `${name} ${key}: the way back by the flow at its middle`);
    assert.ok(src.includes('zBlendSplatInk(cur,'), `${name} ${key}: a well's ink as it was`);
    for (const [a, b] of ['{}', '()', '[]']) assert.equal(src.split(a).length, src.split(b).length, `${name} ${key}: ${a}${b}`);
    assert.ok(!/undefined|\[object|NaN/.test(src), `${name} ${key}`);
  }
  assert.equal(STREAM_INK_UNIFORMS.split('uniform').length, 5);
  // (the hyperbolic window's characteristic coarsest texel: disc corner clamped inside r=0.60, UHP row >= 0.65*center.y
  //  so wide zoom windows never evaluate lam=25 outside the unit disc and flip abruptly from ribbon to soft spot)
  for (const shaders of [HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS]) {
    const src = Object.values(shaders).find((v) => typeof v === 'string' && v.includes('zStreamInk(cur,'));
    assert.ok(src.includes('vec2(uWinCenter.x, max(uWinCenter.y * 0.65, uWinCenter.y - uWinHalf.y))'));
    assert.ok(src.includes('if (uWinMode == 0 && dot(corner, corner) > 0.36) corner *= 0.60 / length(corner);'));
    assert.ok(src.includes('return max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y) * lamWin(corner, uWinMode);'));
  }
  // (the piece's own ink is the soft spot, along the fluid's way where a nozzle is narrow: jets-nozzle.test.js)
  for (const [name, src] of Object.entries({ INK_H_FS, INK_E_FS })) assert.ok(!/zStream|uInkGap|swept/.test(src), `${name}: the piece's own ink is the soft spot`);
  // The sphere's window lays the soft spot too. Counted on Sat 19 Dec 2026: the old ink left no ribbed line in six
  // deep views of it (3.2 to 4.1 of the screen's pixels to a texel on the laptop and the iPad, 2 on a phone), a
  // ribbon made its sides steeper by 0 to 7 levels a pixel, and it made a jet's copies less alike at the scale of
  // the whole sphere (77.8 to 112.6 in a hundred on a phone, against 89.9 to 104.1).
  const sphere = Object.entries(SPHERE_ZOOM_SPLAT_SHADERS).filter(([, src]) => typeof src === 'string');
  assert.ok(sphere.length >= 2, Object.keys(SPHERE_ZOOM_SPLAT_SHADERS).join());
  // (the shared ink's functions stand in its source, as in every window's; none is called. It is handed the flow for a narrow nozzle's soft spot)
  for (const [name, src] of sphere) assert.ok(!/zStreamInk\(cur|zStreamCut\((r|rEff|radius),|zStreamCoarse\((r|rEff|radius),|[hes]StreamCopy\(|uInkGap/.test(src), `${name}: the sphere's window lays no stream`);
  assert.equal(sphere.filter(([, src]) => src.includes('zBlendSplatInk(cur,')).length, 1, 'the sphere\'s window lays the soft spot');
});

/** A surface's jets, with an offset in time or in colour where one is named. */
function jetsOf(sig, tx = '') {
  const m = makeModel(parseSignature(sig));
  tcClear();
  if (tx) tcSet({ ...tcParse(tx), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  assert.equal(!!d.tc, !!tx, `${sig} takes ${tx}`);
  return { m, d, set: buildJets(m, d) };
}

test('a jet\'s packet says it is a stream and what colour its ink had a step before; a well\'s says neither, nor does a jet\'s on the sphere', () => {
  tcSetRetryMs(0);
  try {
    for (const [sig, tx, kind] of [['*238', '', 'H'], ['*238', 't6.3.0.0', 'H'], ['*642', '', 'H'], ['*632', '', 'E'], ['*632', 'c2.0.1.0_t2.1.0.1', 'E'], ['632', 't6.1.2', 'E'], ['*532', '', 'S'], ['532', '', 'S'], ['*432', '', 'S'], ['23i', '', 'H'], ['22f', '', 'H'],
      // (with time turned round, where some jets run their round backwards: until Tue 22 Dec 2026 theirs was read by the clock that runs on)
      ['*442', 't4.r1.0.r2', 'E'], ['*333', 't2.r0.r0.r0', 'E'], ['2222', 't2.r0.r1.0', 'E'], ['*642', 't2.r0.r0.r0', 'H']]) {
      const name = `${sig} ${tx}`.trim();
      if (tx.includes('r')) assert.ok(jetsOf(sig, tx).set.jets.some((j) => j.tback), `${name}: some run backwards`);
      const { set } = jetsOf(sig, tx), before = jetsOf(sig, tx).set, nj = set.jets.length;
      assert.equal(set.kind, kind, name);
      assert.ok(nj > 0, name);
      let changed = 0, streams = 0, others = 0;
      for (const [t, dt] of [[3.217, 1 / 60], [11.4, 1 / 60], [27.05, 1 / 120], [40.9, 1 / 30]]) {
        const now = jetPackets(set, t, dt), was = jetPackets(before, t - dt, dt);
        now.forEach((pkt, i) => {
          if (!pkt) return;
          if (i >= nj) {
            others++;
            assert.ok(pkt.inkOnly && !('stream' in pkt) && !('colorWas' in pkt), `${name}: a well at ${i}`);
            return;
          }
          streams++;
          if (kind === 'S') {
            // (the sphere's window keeps its soft spot: see the windows, above)
            assert.ok(!('stream' in pkt) && !('colorWas' in pkt) && Array.isArray(pkt.color), `${name}: jet ${i} on the sphere`);
            if (was[i] && pkt.color.some((v, c) => Math.abs(v - was[i].color[c]) > 1e-6)) changed++;
            return;
          }
          assert.equal(pkt.stream, true, `${name}: jet ${i}`);
          assert.ok(Array.isArray(pkt.colorWas) && pkt.colorWas.length === 3 && pkt.colorWas !== pkt.color, `${name}: jet ${i}`);
          for (const v of [...pkt.color, ...pkt.colorWas]) assert.ok(v >= 0 && v <= 1, `${name}: jet ${i}: ${v}`);
          // The colour a step before is the colour the jet's packet had a step before.
          if (was[i]) for (let c = 0; c < 3; c++) assert.ok(Math.abs(pkt.colorWas[c] - was[i].color[c]) < 1e-9, `${name}: jet ${i} at ${t}`);
          if (pkt.colorWas.some((v, c) => Math.abs(v - pkt.color[c]) > 1e-6)) changed++;
        });
      }
      assert.ok(streams >= nj, `${name}: ${streams} packets of ${nj} jets`);
      // Ink that turns from one tone to the other does change between steps somewhere in a round.
      assert.ok(changed > 0, `${name}: no jet's ink changed in a step`);
      if (set.wells?.length) assert.ok(others >= 0);
    }
  } finally {
    tcClear();
    tcSetRetryMs(400);
  }
});

/** A graphics card that only keeps what it is given. */
function fakeCard() {
  const gl = { UNIFORM_BUFFER: 1, DYNAMIC_DRAW: 2, sent: [], createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, bindBufferBase() {}, deleteBuffer() {} };
  gl.bufferSubData = (_t, _at, data) => { gl.sent.push(data.slice()); };
  return gl;
}
/** Of every ink of a pack's draws: its colour, and what the block says of how it is laid ([radius, widest, stream, was]). */
function inksOf(gl, ink) {
  const inks = [];
  for (let i = 0; i < ink.count(); i++) {
    gl.sent.length = 0;
    ink.upload(i);
    const f = gl.sent[0], seen = new Set();
    for (let c = 0; c < ink.copiesOf(i); c++) {
      const of = f[4 * c + 3];
      if (seen.has(of)) continue;
      seen.add(of);
      inks.push({ color: Array.from(f.subarray(4 * (INK_COPIES + of), 4 * (INK_COPIES + of) + 3)), how: Array.from(f.subarray(4 * (INK_COPIES + INK_INKS + of), 4 * (INK_COPIES + INK_INKS + of) + 4)) });
    }
  }
  return inks;
}

test('the tiles carry a stream\'s mark and its change of colour beside each ink, and nothing for a well', () => {
  const q = [0, 0, 1], color = [0.3, 0.6, 0.9], colorWas = [0.35, 0.5, 0.9];
  const gl = fakeCard(), ink = createFluidInk(gl);
  ink.pack([
    { kind: 'H', copies: [{ q, v: [0, 0] }], color, colorWas, dyeRadius: 0.1, stream: true },
    { kind: 'H', copies: [{ q, v: [0, 0] }], color, dyeRadius: 0.12, stream: true },
    { kind: 'H', copies: [{ q }], color, colorWas, dyeRadius: 0.2, inkOnly: true },
  ], { kind: 'H', walls: [] });
  const [jet, first, well] = inksOf(gl, ink);
  assert.deepEqual(jet.how.slice(2), [1, Math.fround(packInkWas(color, colorWas))]);
  // (a jet's first step has no colour before it: no change)
  assert.deepEqual(first.how.slice(2), [1, 0]);
  assert.deepEqual(well.how.slice(2), [0, 0]);
  unpackInkWas(jet.how[3]).forEach((v, i) => assert.ok(Math.abs(v - (colorWas[i] - color[i])) <= INK_WAS_SPAN / 126 + 1e-9, `${i}: ${v}`));

  // On the plane too, by the surface's own symmetries.
  const flat = createFluidInk(gl);
  flat.pack([
    { kind: 'E', uv: [0.4, 0.5], v: [0, 0], color, colorWas, dyeRadius: 0.05, stream: true },
    { kind: 'E', uv: [0.6, 0.5], v: [0, 0], color, dyeRadius: 0.05, inkOnly: true },
  ], jetsOf('*632').d);
  const plane = inksOf(gl, flat);
  assert.equal(plane.length, 2);
  assert.deepEqual(plane[0].how.slice(2), [1, Math.fround(packInkWas(color, colorWas))]);
  assert.deepEqual(plane[1].how.slice(2), [0, 0]);
  tcClear();
});
