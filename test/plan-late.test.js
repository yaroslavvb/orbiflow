// The plan of a card that stays late (src/plan-late.js): what lies past the last level of its class, and by what evidence it is given it.
// His ask of Wed 23 Dec 2026: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most
// impactful problems". The cards and the times below are that telemetry's. What is held: his own devices are given nothing here; a card
// is behind only where it is the card that is late; and between two levels there is room, so that none is given and taken back in turn.
// How the governor goes by it: test/governor.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pastClass, arrears, hasRoom } from '../src/plan-late.js';
import { classifyGpu, deviceView, DEVICE_ROWS, GPU_CLASSES } from '../src/device-profile.js';

const LOOKS = 2 * 60;                                        // a minute of looks at the meter
/** How many looks alike it takes until the card is behind by 1: the governor's sum. Infinity: a minute does not do. */
function looksToAct(gpuClass, look) {
  let behind = 0;
  for (let i = 1; i <= LOOKS; i++) if ((behind = Math.max(0, behind + arrears({ gpuClass }, look))) >= 1) return i;
  return Infinity;
}
/** A look of half a second in which `share` of the thirty pictures were lost, and a picture took the card `cardMs`. */
const look = (share, cardMs = 0) => ({ dFrames: Math.round(30 * (1 - share)), dLost: Math.round(30 * share), cardMs });
const past = (renderer, flags) => pastClass(deviceView(flags, classifyGpu(renderer, { ...flags, maxTextureSize: 16384 }).gpuClass), renderer);
const DESK = { isPhone: false, isTouch: false }, TABLET = { isPhone: false, isTouch: true }, PHONE = { isPhone: true, isTouch: true };

test('his own devices are given nothing past their class, whatever name the browser has for the card', () => {
  for (const [who, renderer, flags] of [
    ['the laptop, Chrome', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', DESK],
    ['the laptop, Safari', 'Apple GPU', DESK],
    ['the laptop, Firefox', 'Apple M1, or similar', DESK],
    ['an iPad', 'Apple GPU', TABLET],
    ['an iPad with a mouse', 'Apple GPU', DESK],
    ['the Pixel 9', 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', PHONE],
    ['the Pixel 10', 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)', PHONE],
    ['any of them, before a context has named the card', '', DESK],
    ['any of them, before a context has named the card', '', TABLET],
    ['any of them, before a context has named the card', '', PHONE],
  ]) assert.equal(past(renderer, flags), '', `${who}: ${renderer || 'no name'}`);
  // and no name of Apple's is given anything under any class that a rule may have for it
  for (const { view } of DEVICE_ROWS) for (const name of ['Apple GPU', 'Apple M9', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)', '', undefined]) {
    assert.equal(pastClass(view, name), '', `${view.formFactor} ${view.gpuClass}: ${name}`);
  }
});

test('a small card has level 3 past its class, a locked desk the levels of an integrated card, and a phone of the middle class nothing', () => {
  for (const [renderer, flags, want] of [
    ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL 4.6)', DESK, 'least'],
    ['Intel(R) HD Graphics, or similar', DESK, 'least'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', DESK, 'least'],
    ['Adreno (TM) 650, or similar', PHONE, 'least'],
    ['ANGLE (ARM, Mali-G78, OpenGL ES 3.2)', PHONE, 'least'],
    ['ANGLE (ARM, Mali-G615, OpenGL ES 3.2)', TABLET, 'least'],
    // (a laptop's card that shares its memory and says so nowhere, and two that are what their names say)
    ['ANGLE (Intel, Intel(R) Arc(TM) 140T GPU (32GB) (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)', DESK, 'small'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', DESK, 'small'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 (0x00002C02) Direct3D11 vs_5_0 ps_5_0, D3D11)', DESK, 'small'],
    ['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', PHONE, ''],
  ]) assert.equal(past(renderer, flags), want, renderer);
});

test('a card is behind while it is the card that is late, sooner the later it is', () => {
  // [the class, what was lost, what the card took for a picture (0: not told)], and the looks it takes, two a second
  for (const [who, gpuClass, share, cardMs, want] of [
    ['a UHD 600, the Jets under Play', 'desktop_igpu', 0.75, 55, 3],
    ['a UHD 600, the Jets at rest', 'desktop_igpu', 0.27, 14.9, 6],
    ['a UHD 600, a print that costs it little', 'desktop_igpu', 0.07, 8.6, Infinity],
    ['the same with more lost, by what else goes on in the machine', 'desktop_igpu', 0.5, 8.6, Infinity],
    ['a UHD 620 that waits for the page\'s script', 'desktop_igpu', 0.5, 5, Infinity],
    ['an HD Graphics in Firefox', 'desktop_igpu', 0.2, 0, 9],
    ['an HD Graphics in Firefox, one picture in fifteen lost', 'desktop_igpu', 1 / 15, 0, Infinity],
    ['an Adreno 650 in Firefox', 'mobile_low', 0.2, 0, 9],
    ['an Arc 140T, held at level 0', 'desktop_high', 0.6, 47.5, 3],
    ['a strong card in a slow machine', 'desktop_high', 0.6, 4, Infinity],
    ['a strong card, just late, on a very large window', 'desktop_high', 0.3, 15, Infinity],
    ['a desk that does not tell, a fifth lost', 'desktop_high', 0.2, 0, Infinity],
    ['a desk that does not tell, most of them lost', 'desktop_high', 0.8, 0, 4],
  ]) assert.equal(looksToAct(gpuClass, look(share, cardMs)), want, who);
  // a look in which all were drawn takes some of it back, and one with no picture due says nothing for the card
  for (const gpuClass of GPU_CLASSES) {
    assert.ok(arrears({ gpuClass }, look(0, 30)) < 0, gpuClass);
    assert.ok(arrears({ gpuClass }, { dFrames: 0, dLost: 0, cardMs: 0 }) < 0, gpuClass);
    // (however bad one look is, it does not do alone: a stall is not a card that stays late)
    assert.ok(arrears({ gpuClass }, look(1, 400)) < 0.5, gpuClass);
  }
});

test('between two levels there is room: a card that is given the level above again is not behind there, by the time it told', () => {
  // Level 2 has 1 / .62 / .62 = 2.6 times the pixels of level 3, and a desk's level 0 can cost six times its level 1.
  for (let ms = 0.5; ms < 60; ms += 0.1) {
    if (hasRoom(3, { cardMs: ms, gpuSkipRate: 0 }, 0.008)) assert.ok(arrears({ gpuClass: 'desktop_igpu' }, look(0.5, ms * 2.5)) < 0, `level 3 at ${ms} ms`);
    if (hasRoom(1, { cardMs: ms, gpuSkipRate: 0 }, 0.008)) assert.ok(arrears({ gpuClass: 'desktop_high' }, look(0.5, ms * 6)) < 0, `a desk's level 1 at ${ms} ms`);
  }
  assert.ok(hasRoom(3, { cardMs: 3.9, gpuSkipRate: 0.5 }, 0.008) && !hasRoom(3, { cardMs: 4, gpuSkipRate: 0 }, 0.008));
  assert.ok(hasRoom(1, { cardMs: 2.4, gpuSkipRate: 0.5 }, 0.008) && !hasRoom(1, { cardMs: 2.5, gpuSkipRate: 0 }, 0.008));
  // a card that does not tell: from level 3 while it is calm; a desk is not tried at level 0 again
  assert.ok(hasRoom(3, { cardMs: 0, gpuSkipRate: 0.007 }, 0.008) && !hasRoom(3, { cardMs: 0, gpuSkipRate: 0.008 }, 0.008));
  assert.equal(hasRoom(1, { cardMs: 0, gpuSkipRate: 0 }, 0.008), false);
});
