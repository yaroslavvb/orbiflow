// What device this is, said in one module: src/device-profile.js.
//
// His ask, Sun 13 Dec 2026: "The 706 places to decide how to draw frame is too much. It needs to be centralized, and
// the contexting needs to be reduced significantly." (request p-2aaa7589-1213-1046-r7, its second step: one device
// profile). The detection and the classification moved there from src/governor.js and src/fluid-gl-programs.js, and no
// device may be seen otherwise for it. So the functions as they stood at df5c945 are copied below word for word, and
// the new ones are held to them over a matrix: browsers by their names and touch points, the pointer, screens and
// windows on both sides of 500 and 820 px, pixel ratios, texture limits on both sides of 16384, and a dozen renderers.
//
// Then the record: each of its two views is its detector's answer and the class the engines make from it today; the
// named forms are what the engines spell out; and the cases in which the two detectors part are pinned, each with what
// it does to the class.
//
// Seen to fail, Sun 13 Dec 2026: 62 copies of the module (and of the two that give its names out), each with one thing
// wrong, were run through this file: a limit moved by one, a rule of one detector put into the other, a class's tiers,
// a global read when the module loads, a named form, the record not frozen, a count of the table. Every one failed it,
// and each of the twelve tests below failed on three of them or more. A copy with nothing wrong passed before and after.
//
// That was not every rule. The reviewer of that day spoiled the rules by name (an alternative of an expression, a word
// boundary, the case, a `||` for a `??`) and nine of his copies passed, because no name and no browser of the matrix
// stood on the far side of them. The matrix was widened for it the same day: browsers whose name holds "iPad" in
// capitals, inside a longer word, at the head of one and at the end of one, and a Mac's name in capitals; screens of
// no size, and with one side of none; names of cards on both sides of every alternative (MORE_NAMES, each with the
// rule it falls under said by hand); seventeen browsers more that are less than a browser; and where both throw, the
// same words. Then 56 copies spoiled in those ways were run through: 55 fail, and the one that passes changes
// nothing (the integrated card's rule without "UHD", which its "HD" matches anyway).
//
// Step 0 of the levers' wave added the views the engines hold (deviceView, withClass), the eighteen rows a plan is
// proven over (DEVICE_ROWS) and the detectors' three partings as pairs of views (section 10 below). What a row says
// can be is shown by asking the classifier, over every name of this file. 51 copies spoiled in that part were run
// through this file too: 50 fail, and the one that passes changes nothing while every class starts at its floor (a
// row's floor taken from where its class starts).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inspect } from 'node:util';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  detectDevice, detectGovernorDevice, readGlRenderer, readMaxTexSize, classifyGpu, POWERVR_D_RE,
  deviceProfile, DEVICE_PREDICATES, GPU_CLASSES, FORM_FACTORS,
  deviceView, withClass, DEVICE_ROWS, DETECTORS_PART, UNKNOWN_CLASS, ROW_MAX_TEXTURE_SIZE,
} from '../src/device-profile.js';
import * as governorModule from '../src/governor.js';
import * as programsModule from '../src/fluid-gl-programs.js';
import { DEVICES } from '../tools/lib/devices.mjs';

// ---- as they stood: src/governor.js at df5c945, lines 11 to 15, 50 to 73 and 94 to 133 ------------------------------
const legacyGovernor = (() => {
  const APPLE_M_RE = /Apple M\d/i;
  const APPLE_GPU_RE = /^Apple GPU$/i;
  const DESKTOP_IGPU_RE = /Intel.*(?:UHD|HD|Iris)|Mesa Intel|SwiftShader|llvmpipe/i;
  const MOBILE_LOW_RE = /Mali-G78\b|Mali-G7[0-7]\b|Mali-G6\d\b|Mali-G5\d\b|Adreno.* [56]\d\d\b|PowerVR Rogue/i;
  const POWERVR_D_RE = /PowerVR D-Series/i;

  function readMaxTexSize(gl) {
    if (gl && typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined) {
      try { return Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; } catch { /* ignore */ }
    }
    return 0;
  }

  /** Detect coarse/phone/high-res-tablet device characteristics matching fluid-gl.js. Safe in plain Node. */
  function detectGovernorDevice(win, gl) {
    const w = win !== undefined ? win : (typeof window !== 'undefined' ? window : undefined);
    const nav = w?.navigator || (typeof navigator !== 'undefined' ? navigator : null);
    const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
    const maxTouchPoints = Number.isFinite(nav?.maxTouchPoints) ? Number(nav.maxTouchPoints) : 0;
    const ipadOs = /\biPad\b/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
    const coarse = !!(w && typeof w.matchMedia === 'function' && w.matchMedia('(pointer: coarse)').matches);
    const minScreen = typeof screen !== 'undefined' ? Math.min(screen.width || 9999, screen.height || 9999) : 9999;
    const minViewport = w ? Math.min(w.innerWidth || 9999, w.innerHeight || 9999) : 9999;
    const isPhone = minScreen <= 500 || (coarse && !ipadOs && minViewport <= 500);
    const isTouch = coarse || isPhone || ipadOs;
    const dpr = (w && Number(w.devicePixelRatio)) || 1;
    const maxTextureSize = readMaxTexSize(gl);
    const highResTablet = !isPhone && isTouch && (ipadOs || (minScreen >= 820 && dpr >= 2) || maxTextureSize >= 16384);
    return { isPhone, isTouch, maxTextureSize, highResTablet };
  }

  /** Read `UNMASKED_RENDERER_WEBGL` (falling back to `RENDERER`) from an existing WebGL context without creating one. */
  function readGlRenderer(gl) {
    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return '';
    try {
      const ext = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_debug_renderer_info') : null;
      const queries = [
        ext && ext.UNMASKED_RENDERER_WEBGL !== undefined ? ext.UNMASKED_RENDERER_WEBGL : null,
        gl.RENDERER !== undefined ? gl.RENDERER : null,
      ];
      if (typeof gl.getParameter === 'function') {
        for (const q of queries) {
          if (q === null) continue;
          const r = gl.getParameter(q);
          if (typeof r === 'string' && r.trim()) return r.trim();
        }
      }
    } catch { /* restricted or lost context */ }
    return '';
  }

  const gpuProfile = (gpuClass, startTier, floorTier, maxTier, extremeMaxTier, nonFluidMaxTier, lockDrsTier0, locked) =>
    ({ gpuClass, startTier, floorTier, maxTier, extremeMaxTier, nonFluidMaxTier, lockDrsTier0, locked });

  /** Pure GPU classification: desktop_high | desktop_igpu | mobile_low | tablet_high | mobile_mid. */
  function classifyGpu(renderer = '', device = {}) {
    const r = typeof renderer === 'string' ? renderer.trim() : '';
    const isPhone = !!device?.isPhone;
    const isTouch = !!(device?.isTouch || device?.isPhone);
    const maxTextureSize = Number(device?.maxTextureSize) || 0;
    const highResTablet = !!(device?.highResTablet || maxTextureSize >= 16384);

    if (APPLE_M_RE.test(r)) return gpuProfile('desktop_high', 0, 0, 0, 0, 0, true, true);
    if (!isPhone && DESKTOP_IGPU_RE.test(r)) return gpuProfile('desktop_igpu', 1, 1, 2, 2, 2, false, false);
    if (!isTouch) return gpuProfile('desktop_high', 0, 0, 0, 0, 0, true, true);
    if (MOBILE_LOW_RE.test(r)) return gpuProfile('mobile_low', 2, 2, 2, 2, 2, false, true);
    if (POWERVR_D_RE.test(r)) return gpuProfile('mobile_mid', 1, 1, 2, 2, 1, false, false);
    if (!isPhone && APPLE_GPU_RE.test(r) && highResTablet) return gpuProfile('tablet_high', 0, 0, 1, 2, 1, true, false);
    const cap = isPhone ? 2 : 1;
    return gpuProfile('mobile_mid', 0, 0, cap, 2, cap, false, false);
  }

  return { readMaxTexSize, detectGovernorDevice, readGlRenderer, classifyGpu };
})();

// ---- as they stood: src/fluid-gl-programs.js at df5c945, lines 26 to 35 ---------------------------------------------
const legacyPrograms = (() => {
  function detectDevice() {
    const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const smallScreen = typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500;
    const smallViewport = typeof window !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500;
    const isPhone = smallScreen || (coarse && smallViewport);
    const isTouch = coarse || isPhone;
    return { isPhone, isTouch };
  }

  const POWERVR_D_RE = /PowerVR D-Series/i;

  return { detectDevice, POWERVR_D_RE };
})();

// ---- as it stood: the texture limit as src/fluid-gl.js reads it for its own classification (initResources, df5c945) --
function fluidGlMaxTextureSize(gl) {
  const maxTextureSize = typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined
    ? (Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0)
    : 0;
  return maxTextureSize;
}

// ---- the matrix -----------------------------------------------------------------------------------------------------

const UA = {
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 16; Pixel 9 Pro XL) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
};
// (`ipad`: whether the name says an iPad, said here by hand and not by the detector's own rule)
const BROWSERS = [
  { id: 'an iPad', ua: UA.ipad, touchPoints: 5, ipad: true },
  { id: 'an iPad under a Mac\'s name (5 touch points)', ua: UA.mac, touchPoints: 5, ipad: true },
  { id: 'a Mac (no touch points)', ua: UA.mac, touchPoints: 0, ipad: false },
  { id: 'a Mac\'s name with one touch point', ua: UA.mac, touchPoints: 1, ipad: false },
  { id: 'an Android phone', ua: UA.android, touchPoints: 5, ipad: false },
  { id: 'a desktop', ua: UA.desktop, touchPoints: 0, ipad: false },
  { id: 'a desktop with a touch screen', ua: UA.desktop, touchPoints: 10, ipad: false },
  // On both sides of the governor's two rules for the name: the case, and the word's two ends.
  { id: 'an iPad named in capitals', ua: UA.ipad.replace('(iPad;', '(IPAD;'), touchPoints: 5, ipad: true },
  { id: 'an iPad under a Mac\'s name in capitals (5 touch points)', ua: UA.mac.toUpperCase(), touchPoints: 5, ipad: true },
  { id: 'a phone whose name holds "ipad" inside a longer word', ua: `${UA.android} Tripadvisor/55.1`, touchPoints: 5, ipad: false },
  { id: 'a phone whose name holds a word that begins with "iPad"', ua: `${UA.android} iPadOSLike/1.0`, touchPoints: 5, ipad: false },
  { id: 'a desktop whose name holds a word that ends in "iPad"', ua: `${UA.desktop} MyiPad/2.0`, touchPoints: 0, ipad: false },
];
const POINTERS = [true, false];                                                     // coarse, or not
// (a side of 0 is a side that is not said: 9999 stands in for it, in every one of the four lines that read a size)
const SCREENS = [null, [390, 844], [500, 1000], [501, 1000], [819, 1180], [820, 1180], [1440, 900], [0, 0], [0, 900]];
const WINDOWS = [[390, 844], [900, 500], [501, 900], [819, 1100], [820, 1100], [1440, 900], [0, 0]];
const RATIOS = [undefined, 1, 1.99, 2, 3];
const LIMITS = [null, 8192, 16383, 16384];                                          // null: no GL context at all
const PVR_D = 'ANGLE (Google Inc. (Imagination Technologies), ANGLE (Imagination Technologies Vulkan 1.4.317 (PowerVR D-Series DXT-48-1536)))';
const APPLE_M5 = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)';
const MALI_G715 = 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)';
// (`kind`: which of the classifier's rules the name falls under, said here by hand)
const RENDERERS = [
  { name: 'Apple M4', kind: 'appleM' },
  { name: 'Apple GPU', kind: 'appleGpu' },
  { name: APPLE_M5, kind: 'appleM' },
  { name: PVR_D, kind: 'powerVrD' },
  { name: 'PowerVR Rogue GE8320', kind: 'mobileLow' },
  { name: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)', kind: 'mobileLow' },
  { name: MALI_G715, kind: 'other' },
  { name: 'ANGLE (Qualcomm, Adreno (TM) 650, OpenGL ES 3.2)', kind: 'mobileLow' },
  { name: 'ANGLE (Qualcomm, Adreno (TM) 750, OpenGL ES 3.2)', kind: 'other' },
  { name: 'ANGLE (Intel, Intel(R) UHD Graphics 630, OpenGL 4.1)', kind: 'igpu' },
  { name: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', kind: 'igpu' },
  { name: '', kind: 'other' },
];

// More names, each on one side of one of the classifier's rules, with its neighbour on the other side: a boundary, the
// case, an alternative of the expression, the blank before a number. [the name, the rule it falls under, said by hand]
const MORE_NAMES = [
  // the weak cards: four families of Mali, an Adreno by its number, a PowerVR by its family
  ['Mali-G78', 'mobileLow'], ['Mali-G780', 'other'],
  ['Mali-G70', 'mobileLow'], ['Mali-G77', 'mobileLow'], ['Mali-G79', 'other'], ['Mali-G710', 'other'],
  ['Mali-G68', 'mobileLow'], ['Mali-G610', 'other'],
  ['Mali-G52', 'mobileLow'], ['Mali-G510', 'other'], ['mali-g52', 'mobileLow'], ['MALI-G78', 'mobileLow'],
  ['Adreno (TM) 540', 'mobileLow'], ['Adreno (TM) 699', 'mobileLow'], ['Adreno (TM) 499', 'other'], ['Adreno (TM) 700', 'other'], ['Adreno (TM) 830', 'other'],
  ['Adreno650', 'other'], ['Adreno (TM) 6500', 'other'], ['Adreno (TM) 65', 'other'], ['adreno (tm) 650', 'mobileLow'],
  ['ANGLE (Qualcomm, Adreno (TM) 750, OpenGL ES 3.2 V@0615.0)', 'other'],      // (a driver's number, with no blank before it)
  ['powervr rogue ge8320', 'mobileLow'], ['PowerVR GE8320', 'other'],
  // the Pixel 10's
  ['PowerVR D-Series', 'powerVrD'], ['POWERVR D-SERIES DXT-48', 'powerVrD'], ['PowerVR DSeries', 'other'],
  // Apple's: a Mac's chip by its number, a tablet's by its whole name
  ['Apple M1', 'appleM'], ['APPLE M2 PRO', 'appleM'], ['apple m4 max', 'appleM'], ['Apple Mobile GPU', 'other'], ['Apple M', 'other'],
  ['Apple GPU', 'appleGpu'], ['apple gpu', 'appleGpu'], ['  Apple GPU  ', 'appleGpu'], ['ANGLE Apple GPU', 'other'], ['Apple GPU (masked)', 'other'], ['Apple GPUs', 'other'],
  // a desk's integrated card
  ['Intel(R) UHD Graphics 630', 'igpu'], ['Intel(R) HD Graphics 4000', 'igpu'], ['Intel(R) Iris(TM) Plus Graphics', 'igpu'], ['INTEL(R) IRIS(R) XE GRAPHICS', 'igpu'],
  ['Intel(R) Arc(TM) A770 Graphics', 'other'], ['UHD Graphics by Intel', 'other'],
  ['Mesa Intel(R) Xe Graphics (TGL GT2)', 'igpu'], ['mesa intel(r) xe', 'igpu'], ['Mesa DRI Xe Graphics', 'other'],
  ['SwiftShader', 'igpu'], ['swiftshader device', 'igpu'], ['llvmpipe (LLVM 15.0.7, 256 bits)', 'igpu'], ['LLVMPIPE', 'igpu'],
];
// The class a rule gives, by hand: [a desk, a small tablet, a large tablet, a phone].
const CLASS_BY_RULE = {
  appleM: ['desktop_high', 'desktop_high', 'desktop_high', 'desktop_high'],
  igpu: ['desktop_igpu', 'desktop_igpu', 'desktop_igpu', 'mobile_mid'],
  mobileLow: ['desktop_high', 'mobile_low', 'mobile_low', 'mobile_low'],
  powerVrD: ['desktop_high', 'mobile_mid', 'mobile_mid', 'mobile_mid'],
  appleGpu: ['desktop_high', 'mobile_mid', 'tablet_high', 'mobile_mid'],
  other: ['desktop_high', 'mobile_mid', 'mobile_mid', 'mobile_mid'],
};
const FOUR_DEVICES = [
  { isPhone: false, isTouch: false, maxTextureSize: 16384 }, { isPhone: false, isTouch: true, maxTextureSize: 8192 },
  { isPhone: false, isTouch: true, maxTextureSize: 16384 }, { isPhone: true, isTouch: true, maxTextureSize: 16384 },
];

const GL_MAX_TEXTURE_SIZE = 0x0D33, GL_RENDERER = 0x1F01, GL_UNMASKED_RENDERER = 0x9246;

/** A stand-in for a WebGL context: a texture limit, and a renderer's name where one is given. `null`: no context. */
function fakeGl({ limit = null, name = null } = {}) {
  if (limit === null && name === null) return null;
  return {
    MAX_TEXTURE_SIZE: GL_MAX_TEXTURE_SIZE,
    RENDERER: GL_RENDERER,
    getExtension: (ext) => (ext === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: GL_UNMASKED_RENDERER } : null),
    getParameter: (q) => (q === GL_MAX_TEXTURE_SIZE ? limit : (q === GL_UNMASKED_RENDERER ? name : (q === GL_RENDERER ? 'WebKit WebGL' : null))),
  };
}

function* matrix({ ratios = RATIOS, limits = LIMITS } = {}) {
  for (const browser of BROWSERS) for (const coarse of POINTERS) for (const scr of SCREENS) for (const vp of WINDOWS) {
    for (const dpr of ratios) for (const limit of limits) yield { browser, coarse, scr, vp, dpr, limit };
  }
}

const say = (c) => `${c.browser.id}, a ${c.coarse ? 'coarse' : 'fine'} pointer, screen ${c.scr ? c.scr.join('x') : 'none'}, `
  + `window ${c.vp.join('x')}, ${c.dpr === undefined ? 'no pixel ratio' : `${c.dpr} px to a point`}, ${c.limit === null ? 'no GL' : `textures to ${c.limit}`}`;

/** Put the browser of a case where the detectors look for it: the globals `window` and `screen`. -> { win, gl } */
function standAt(c) {
  const win = {
    innerWidth: c.vp[0], innerHeight: c.vp[1],
    matchMedia: (q) => ({ matches: q === '(pointer: coarse)' ? c.coarse : false }),
    navigator: { userAgent: c.browser.ua, maxTouchPoints: c.browser.touchPoints },
  };
  if (c.dpr !== undefined) win.devicePixelRatio = c.dpr;
  globalThis.window = win;
  if (c.scr) globalThis.screen = { width: c.scr[0], height: c.scr[1] }; else delete globalThis.screen;
  return { win, gl: c.limit === null ? null : fakeGl({ limit: c.limit }) };
}

/** Run with the globals a test sets, and put back what was there (Node has a navigator of its own). */
function inABrowser(fn) {
  const names = ['window', 'screen', 'navigator'];
  const was = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  try {
    return fn();
  } finally {
    names.forEach((n, i) => { if (was[i]) Object.defineProperty(globalThis, n, was[i]); else delete globalThis[n]; });
  }
}
const setNavigator = (nav) => Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });

/** The same answer: the same names in the same order, and each value the very same. Said only where it fails. */
function same(got, want, what) {
  const a = Object.keys(got), b = Object.keys(want);
  let ok = a.length === b.length;
  for (let i = 0; ok && i < a.length; i++) ok = a[i] === b[i] && Object.is(got[a[i]], want[b[i]]);
  if (!ok) assert.fail(`${typeof what === 'function' ? what() : what}\n   now: ${inspect(got)}\n  then: ${inspect(want)}`);
}

/** Both throw the same kind of error, or both return the same answer. */
function sameOrThrows(now, then, what) {
  let a, b, ea = null, eb = null;
  try { a = now(); } catch (e) { ea = e; }
  try { b = then(); } catch (e) { eb = e; }
  if (ea || eb) {
    assert.ok(ea && eb, `${what}: one throws and the other does not (${ea || 'now: no error'}; ${eb || 'then: no error'})`);
    assert.equal(ea.constructor, eb.constructor, `${what}: ${ea} against ${eb}`);
    // (and the same words: an error of the same kind thrown a line later, for another reason, is not the same answer)
    assert.equal(ea.message, eb.message, `${what}: both throw, for different reasons`);
    return;
  }
  same(a, b, what);
}

// ---- 1. the names -------------------------------------------------------------------------------------------------

test('the two modules that had them give out the very same functions, under the names they had', () => {
  assert.equal(governorModule.detectGovernorDevice, detectGovernorDevice);
  assert.equal(governorModule.readGlRenderer, readGlRenderer);
  assert.equal(governorModule.classifyGpu, classifyGpu);
  assert.equal(programsModule.detectDevice, detectDevice);
  assert.equal(programsModule.POWERVR_D_RE, POWERVR_D_RE);
  // (what src/fluid-gl-programs.js still asks of the name itself)
  assert.equal(programsModule.resolveMaxRenderArea('mobile_mid', 0, { renderer: PVR_D }), 0.60e6);
  assert.equal(programsModule.resolveMaxRenderArea('mobile_mid', 0, { renderer: MALI_G715 }), 1.45e6);
  assert.equal(String(POWERVR_D_RE), String(legacyPrograms.POWERVR_D_RE));
});

// ---- 2. the two detectors ---------------------------------------------------------------------------------------------

test('the fluid\'s detector says of every browser of the matrix what it said', () => inABrowser(() => {
  let n = 0;
  for (const c of matrix({ ratios: [2], limits: [null] })) {
    standAt(c);
    same(detectDevice(), legacyPrograms.detectDevice(), () => `the fluid's detector: ${say(c)}`);
    n++;
  }
  assert.equal(n, BROWSERS.length * POINTERS.length * SCREENS.length * WINDOWS.length);

  // Where there is less than a browser, and where `matches` is no boolean: it hands on what it was given, as before.
  const odd = [
    ['no window and no screen', undefined, undefined],
    ['no window, a phone\'s screen', undefined, { width: 390, height: 844 }],
    ['no window, a desk\'s screen', undefined, { width: 1440, height: 900 }],
    ['a window that cannot ask the pointer', { innerWidth: 390, innerHeight: 844 }, undefined],
    ['a window of no size', { matchMedia: () => ({ matches: true }) }, undefined],
    ['a pointer that answers nothing', { innerWidth: 390, innerHeight: 844, matchMedia: () => ({}) }, undefined],
    ['a pointer that answers 1, a narrow window', { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: 1 }) }, undefined],
    ['a pointer that answers 1, a wide window', { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: 1 }) }, undefined],
    ['a pointer that answers 0', { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: 0 }) }, { width: 1440, height: 900 }],
    ['a screen of no size', { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) }, { width: 0, height: 0 }],
    ['a screen that says its width alone', { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) }, { width: 390 }],
    ['a screen that says nothing', { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) }, {}],
    ['a screen with one side of none', { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) }, { width: 0, height: 900 }],
    ['a window with one side of none', { innerWidth: 0, innerHeight: 900, matchMedia: () => ({ matches: true }) }, undefined],
    ['a window that says its width alone', { innerWidth: 390, matchMedia: () => ({ matches: true }) }, undefined],
    ['a window that is null', null, undefined],
    ['a screen that is null', { innerWidth: 1440, innerHeight: 900 }, null],
    ['a pointer that throws', { matchMedia: () => { throw new RangeError('no media'); } }, undefined],
  ];
  for (const [what, win, scr] of odd) {
    if (win === undefined) delete globalThis.window; else globalThis.window = win;
    if (scr === undefined) delete globalThis.screen; else globalThis.screen = scr;
    sameOrThrows(() => detectDevice(), () => legacyPrograms.detectDevice(), `the fluid's detector, ${what}`);
  }
  // (and some of those by their values, so that the copy above is not the only witness)
  globalThis.window = null; delete globalThis.screen;
  assert.throws(() => detectDevice(), /matchMedia/, 'a window that is null fails at the pointer\'s line, the first that reads it');
  delete globalThis.window;
  for (const scr of [{ width: 0, height: 0 }, { width: 0, height: 900 }, {}]) { globalThis.screen = scr; assert.deepEqual(detectDevice(), { isPhone: false, isTouch: false }, inspect(scr)); }
  globalThis.screen = { width: 390 };
  assert.deepEqual(detectDevice(), { isPhone: true, isTouch: true });
  delete globalThis.window; delete globalThis.screen;
  assert.deepEqual(detectDevice(), { isPhone: false, isTouch: false });
  globalThis.window = { innerWidth: 390, innerHeight: 844, matchMedia: () => ({}) };
  assert.deepEqual(detectDevice(), { isPhone: undefined, isTouch: undefined });
  globalThis.window = { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: 1 }) };
  assert.deepEqual(detectDevice(), { isPhone: true, isTouch: 1 });
}));

test('the governor\'s detector says of every browser of the matrix what it said, handed its window or left to find it', () => inABrowser(() => {
  let n = 0;
  for (const c of matrix()) {
    const { win, gl } = standAt(c);
    same(detectGovernorDevice(win, gl), legacyGovernor.detectGovernorDevice(win, gl), () => `the governor's detector, handed the window: ${say(c)}`);
    same(detectGovernorDevice(undefined, gl), legacyGovernor.detectGovernorDevice(undefined, gl), () => `the governor's detector, by the page's window: ${say(c)}`);
    n++;
  }
  assert.equal(n, BROWSERS.length * POINTERS.length * SCREENS.length * WINDOWS.length * RATIOS.length * LIMITS.length);

  // Less than a browser: no window, a window with no navigator (it asks the page's), and values of the wrong kind.
  const wide = { innerWidth: 1366, innerHeight: 950, devicePixelRatio: 2, matchMedia: () => ({ matches: false }) };
  const throwingGl = { MAX_TEXTURE_SIZE: GL_MAX_TEXTURE_SIZE, getParameter: () => { throw new Error('lost'); } };
  const odd = [
    ['no window anywhere', undefined, undefined, undefined, undefined, null],
    ['no window, a phone\'s screen', undefined, undefined, { width: 390, height: 844 }, undefined, null],
    ['the window handed as null, the page has one', null, { ...wide, navigator: { userAgent: UA.ipad, maxTouchPoints: 5 } }, undefined, undefined, null],
    ['a window with no navigator, the page\'s is an iPad\'s', wide, undefined, undefined, { userAgent: UA.ipad, maxTouchPoints: 5 }, null],
    ['a window with no navigator, the page\'s is a Mac\'s with 5 touch points', wide, undefined, { width: 1024, height: 1366 }, { userAgent: UA.mac, maxTouchPoints: 5 }, fakeGl({ limit: 16384 })],
    ['a window with no navigator, and the page has none', wide, undefined, undefined, null, null],
    ['a name that is no string', { ...wide, navigator: { userAgent: 42, maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    ['touch points that are no number', { ...wide, navigator: { userAgent: UA.mac, maxTouchPoints: '5' } }, undefined, undefined, undefined, null],
    ['touch points without end', { ...wide, navigator: { userAgent: UA.mac, maxTouchPoints: Infinity } }, undefined, undefined, undefined, null],
    ['one touch point and a half', { ...wide, navigator: { userAgent: UA.mac, maxTouchPoints: 1.5 } }, undefined, undefined, undefined, null],
    ['a pixel ratio said as text', { ...wide, devicePixelRatio: '2', matchMedia: () => ({ matches: true }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, { width: 900, height: 1400 }, undefined, null],
    ['a pixel ratio that is no number', { ...wide, devicePixelRatio: NaN, matchMedia: () => ({ matches: true }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, { width: 900, height: 1400 }, undefined, null],
    ['a pointer that answers nothing', { ...wide, matchMedia: () => ({}), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    ['a pointer that answers 1', { ...wide, innerWidth: 400, matchMedia: () => ({ matches: 1 }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    ['a window that cannot ask the pointer', { innerWidth: 400, innerHeight: 800, navigator: { userAgent: UA.ipad, maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    ['a GL context that throws', { ...wide, matchMedia: () => ({ matches: true }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, undefined, undefined, throwingGl],
    ['a GL context that names no limit', { ...wide, matchMedia: () => ({ matches: true }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, undefined, undefined, { getParameter: () => 16384 }],
    ['a limit said as text', { ...wide, matchMedia: () => ({ matches: true }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, undefined, undefined, { MAX_TEXTURE_SIZE: GL_MAX_TEXTURE_SIZE, getParameter: () => '16384' }],
    ['a limit that is no number', { ...wide, matchMedia: () => ({ matches: true }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } }, undefined, undefined, undefined, { MAX_TEXTURE_SIZE: GL_MAX_TEXTURE_SIZE, getParameter: () => 'many' }],
    ['a screen that is null', wide, undefined, null, undefined, null],
    ['a pointer that throws', { matchMedia: () => { throw new RangeError('no media'); } }, undefined, undefined, undefined, null],
    ['a window that carries a phone\'s screen of its own, which is not read', { ...wide, screen: { width: 390, height: 844 } }, undefined, undefined, undefined, null],
    ['the same, and the page\'s screen is a desk\'s', { ...wide, screen: { width: 390, height: 844 } }, undefined, { width: 1440, height: 900 }, undefined, null],
    // The screen's line, on the far side of each `|| 9999`: a side that is 0, a side that is not said, and neither.
    ['a screen of no size', wide, undefined, { width: 0, height: 0 }, undefined, null],
    ['a screen that says its width alone', wide, undefined, { width: 390 }, undefined, null],
    ['a screen that says its height alone', wide, undefined, { height: 390 }, undefined, null],
    ['a screen that says nothing', wide, undefined, {}, undefined, null],
    ['a screen with one side of none', wide, undefined, { width: 0, height: 900 }, undefined, null],
    // The navigator's line: a window's navigator that is not null and still no navigator gives way to the page's.
    ['a window whose navigator is 0, the page\'s is an iPad\'s', { ...wide, navigator: 0 }, undefined, undefined, { userAgent: UA.ipad, maxTouchPoints: 5 }, null],
    ['a window whose navigator is an empty word, the page\'s is an iPad\'s', { ...wide, navigator: '' }, undefined, undefined, { userAgent: UA.ipad, maxTouchPoints: 5 }, null],
    // The name's line: what is no string is no name, whatever it would read as.
    ['a name that is an object which reads as an iPad\'s', { ...wide, navigator: { userAgent: { toString: () => UA.ipad }, maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    // The two rules for the name, by browsers that are no iPad for one letter or one boundary (and one that is, in capitals).
    ['an iPad named in capitals, a fine pointer', { ...wide, navigator: { userAgent: UA.ipad.replace('(iPad;', '(IPAD;'), maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    ['a Mac\'s name in capitals with 5 touch points', { ...wide, navigator: { userAgent: UA.mac.toUpperCase(), maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    ['"ipad" inside a longer word, a coarse pointer in a narrow window', { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: true }), navigator: { userAgent: `${UA.android} Tripadvisor/55.1`, maxTouchPoints: 5 } }, undefined, undefined, undefined, null],
    ['a word that begins with "iPad", a fine pointer', { ...wide, navigator: { userAgent: `${UA.desktop} iPadOSLike/1.0`, maxTouchPoints: 0 } }, undefined, undefined, undefined, null],
    ['a word that ends in "iPad", a fine pointer', { ...wide, navigator: { userAgent: `${UA.desktop} MyiPad/2.0`, maxTouchPoints: 0 } }, undefined, undefined, undefined, null],
  ];
  const nodesOwn = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  for (const [what, win, pageWin, scr, pageNav, gl] of odd) {
    if (pageWin === undefined) delete globalThis.window; else globalThis.window = pageWin;
    if (scr === undefined) delete globalThis.screen; else globalThis.screen = scr;
    if (pageNav === undefined) { if (nodesOwn) Object.defineProperty(globalThis, 'navigator', nodesOwn); } else setNavigator(pageNav);
    sameOrThrows(() => detectGovernorDevice(win, gl), () => legacyGovernor.detectGovernorDevice(win, gl), `the governor's detector, ${what}`);
  }
  // (by its values: the iPad under a keyboard of test/governor.test.js, S17, and a window with no navigator of its own)
  if (nodesOwn) Object.defineProperty(globalThis, 'navigator', nodesOwn);
  delete globalThis.window; delete globalThis.screen;
  assert.deepEqual(detectGovernorDevice({ ...wide, navigator: { userAgent: UA.mac, maxTouchPoints: 5 } }), { isPhone: false, isTouch: true, maxTextureSize: 0, highResTablet: true });
  assert.deepEqual(detectGovernorDevice(), { isPhone: false, isTouch: false, maxTextureSize: 0, highResTablet: false });
  setNavigator({ userAgent: UA.ipad, maxTouchPoints: 5 });
  assert.deepEqual(detectGovernorDevice(wide, fakeGl({ limit: 16384 })), { isPhone: false, isTouch: true, maxTextureSize: 16384, highResTablet: true });
  // (and the far sides by their values: a navigator of 0 gives way to the page's; a screen of no size is no phone's,
  // and neither is one that says one side of 0; a name is an iPad's in any case and only as a word of its own)
  const DESK = { isPhone: false, isTouch: false, maxTextureSize: 0, highResTablet: false }, IPAD = { isPhone: false, isTouch: true, maxTextureSize: 0, highResTablet: true };
  assert.deepEqual(detectGovernorDevice({ ...wide, navigator: 0 }), IPAD);
  if (nodesOwn) Object.defineProperty(globalThis, 'navigator', nodesOwn);
  const named = (userAgent, maxTouchPoints) => detectGovernorDevice({ ...wide, navigator: { userAgent, maxTouchPoints } });
  for (const scr of [{ width: 0, height: 0 }, { width: 0, height: 900 }, {}]) { globalThis.screen = scr; assert.deepEqual(named(UA.desktop, 0), DESK, inspect(scr)); }
  globalThis.screen = { width: 390 };
  assert.deepEqual(named(UA.desktop, 0), { isPhone: true, isTouch: true, maxTextureSize: 0, highResTablet: false });
  delete globalThis.screen;
  assert.deepEqual(named(UA.ipad.replace('(iPad;', '(IPAD;'), 5), IPAD);
  assert.deepEqual(named(UA.mac.toUpperCase(), 5), IPAD);
  assert.deepEqual(named(UA.mac.toUpperCase(), 1), DESK);
  for (const ua of [`${UA.desktop} Tripadvisor/55.1`, `${UA.desktop} iPadOSLike/1.0`, `${UA.desktop} MyiPad/2.0`, { toString: () => UA.ipad }]) assert.deepEqual(named(ua, 0), DESK, inspect(ua));
}));

// ---- 3. what is read of a GL context ----------------------------------------------------------------------------------

test('the renderer\'s name and the texture limit are read of a GL context as they were', () => {
  const ext = { UNMASKED_RENDERER_WEBGL: GL_UNMASKED_RENDERER };
  const contexts = [
    ['none', null], ['undefined', undefined], ['an empty one', {}],
    ['one that names its card', fakeGl({ limit: 16384, name: 'Apple GPU' })],
    ['a name with room around it', fakeGl({ limit: 8192, name: '  ANGLE (ARM, Mali-G78, OpenGL ES 3.2)  ' })],
    ['an unmasked name of blanks: the plain one stands in', fakeGl({ limit: 4096, name: '   ' })],
    ['an unmasked name that is no string', fakeGl({ limit: 4096, name: 7 })],
    ['no extension, the plain name', { RENDERER: GL_RENDERER, getParameter: (q) => (q === GL_RENDERER ? 'Apple GPU' : null) }],
    ['an extension that names nothing', { RENDERER: GL_RENDERER, getExtension: () => ({}), getParameter: (q) => (q === GL_RENDERER ? 'Mali-G715' : null) }],
    ['no way to ask a parameter', { RENDERER: GL_RENDERER, getExtension: () => ext }],
    ['a lost context', { isContextLost: () => true, RENDERER: GL_RENDERER, getParameter: () => 'Mali-G78' }],
    ['a context that is not lost', { isContextLost: () => false, RENDERER: GL_RENDERER, getParameter: () => 'Mali-G78' }],
    ['an extension that throws', { RENDERER: GL_RENDERER, getExtension: () => { throw new Error('no'); }, getParameter: () => 'Apple GPU' }],
    ['a parameter that throws', { MAX_TEXTURE_SIZE: GL_MAX_TEXTURE_SIZE, RENDERER: GL_RENDERER, getExtension: () => ext, getParameter: () => { throw new Error('lost'); } }],
    ['a limit of 0', fakeGl({ limit: 0, name: 'x' })],
    ['a limit said as text', { MAX_TEXTURE_SIZE: GL_MAX_TEXTURE_SIZE, getParameter: () => '8192' }],
    ['no name for the limit', { getParameter: () => 16384 }],
  ];
  for (const [what, gl] of contexts) {
    assert.equal(readGlRenderer(gl), legacyGovernor.readGlRenderer(gl), `the name of ${what}`);
    assert.equal(readMaxTexSize(gl), legacyGovernor.readMaxTexSize(gl), `the limit of ${what}`);
  }
  assert.equal(readGlRenderer(contexts[3][1]), 'Apple GPU');
  assert.equal(readGlRenderer(contexts[4][1]), 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)');
  assert.equal(readGlRenderer(contexts[5][1]), 'WebKit WebGL');
  assert.equal(readGlRenderer(contexts[10][1]), '');
  assert.equal(readMaxTexSize(contexts[3][1]), 16384);
  assert.equal(readMaxTexSize(contexts[13][1]), 0);
  assert.equal(readMaxTexSize(contexts[15][1]), 8192);
});

test('a context is asked for its card once, and anew only when it has been lost', () => {
  // (three times in one opening until Wed 23 Dec 2026: the second and the third stood behind all that had been sent to the card, 12 to 136 ms)
  let asked = 0, lost = null, name = 'Apple GPU';
  const gl = { ...fakeGl({ limit: 16384, name }), canvas: { addEventListener: (what, fn) => { assert.equal(what, 'webglcontextlost'); lost = fn; } }, getParameter: () => { asked++; return name; } };
  for (let i = 0; i < 3; i++) assert.equal(readGlRenderer(gl), 'Apple GPU');
  assert.equal(asked, 1);
  name = 'ANGLE (Intel, Intel(R) UHD Graphics 630)'; lost();
  for (let i = 0; i < 3; i++) assert.equal(readGlRenderer(gl), name);
  assert.equal(asked, 2);
  // (one that gives no name is asked again, for it may have one later; and one that could not say that it was lost)
  for (const [says, more] of [['', { canvas: gl.canvas }], ['Apple GPU', {}], ['Apple GPU', { canvas: {} }]]) {
    let n = 0;
    const each = { RENDERER: GL_RENDERER, getParameter: () => { n++; return says; }, ...more };
    assert.deepEqual([readGlRenderer(each), readGlRenderer(each), n], [says, says, 2]);
  }
});

// ---- 4. the classifier ------------------------------------------------------------------------------------------------

test('the classifier gives every name and every device the class and the tiers it gave', () => {
  const names = [
    ...RENDERERS.map((r) => r.name), '  Apple GPU  ', 'apple gpu', 'Apple GPU (masked)', 'APPLE M2 PRO', 'Mesa Intel(R) Xe Graphics (TGL GT2)',
    'llvmpipe (LLVM 15.0.7, 256 bits)', 'Intel(R) Iris(TM) Plus Graphics', 'Intel(R) HD Graphics 4000', 'AMD Radeon Pro 5500M', 'Mali-G52', 'Mali-G610',
    'Mali-G77', 'Mali-G710', 'Adreno (TM) 540', 'Adreno (TM) 830', 'PowerVR D-Series',
    'ANGLE (Imagination Technologies, PowerVR DXT-48-1536, OpenGL ES 3.2)',   // (no "D-Series" in it: not the Pixel 10's rule)
    ...MORE_NAMES.map((m) => m[0]),
    undefined, null, 7,
  ];
  const devices = [undefined, null, {}];
  for (const isPhone of [undefined, false, true]) for (const isTouch of [undefined, false, true]) for (const highResTablet of [undefined, false, true]) {
    for (const maxTextureSize of [undefined, 0, 8192, 16383, 16384, '16384', NaN]) devices.push({ isPhone, isTouch, highResTablet, maxTextureSize });
  }
  const classes = new Set();
  let n = 0;
  for (const name of names) for (const device of devices) {
    const now = device === undefined ? classifyGpu(name) : classifyGpu(name, device);
    const then = device === undefined ? legacyGovernor.classifyGpu(name) : legacyGovernor.classifyGpu(name, device);
    same(now, then, () => `the class of ${inspect(name)} on ${inspect(device)}`);
    classes.add(now.gpuClass);
    n++;
  }
  assert.equal(n, names.length * devices.length);
  same(classifyGpu(), legacyGovernor.classifyGpu(), 'the class of nothing at all');
  // The five names, and no sixth.
  assert.deepEqual([...classes].sort(), [...GPU_CLASSES].sort());
  assert.ok(Object.isFrozen(GPU_CLASSES));
  // (by their values, his devices' as test/governor.test.js has them)
  assert.deepEqual(classifyGpu('Apple GPU', { isPhone: false, isTouch: true, highResTablet: true, maxTextureSize: 16384 }),
    { gpuClass: 'tablet_high', startTier: 0, floorTier: 0, maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: 1, lockDrsTier0: true, locked: false });
  assert.deepEqual(classifyGpu(PVR_D, { isPhone: true, isTouch: true }),
    { gpuClass: 'mobile_mid', startTier: 1, floorTier: 1, maxTier: 2, extremeMaxTier: 2, nonFluidMaxTier: 1, lockDrsTier0: false, locked: false });
  assert.deepEqual(classifyGpu(APPLE_M5, { isPhone: false, isTouch: false }),
    { gpuClass: 'desktop_high', startTier: 0, floorTier: 0, maxTier: 0, extremeMaxTier: 0, nonFluidMaxTier: 0, lockDrsTier0: true, locked: true });
  // Every name of the matrix and every name beside a rule falls under the rule said for it by hand, on four devices;
  // and the Pixel 10's card starts a tier lower than another card of its class.
  const sides = [...RENDERERS.map((r) => [r.name, r.kind]), ...MORE_NAMES];
  for (const [name, rule] of sides) {
    assert.ok(CLASS_BY_RULE[rule], `${inspect(name)} is said to fall under ${rule}, which is no rule`);
    FOUR_DEVICES.forEach((device, i) => {
      const cls = classifyGpu(name, device);
      assert.equal(cls.gpuClass, CLASS_BY_RULE[rule][i], `${inspect(name)} (${rule}) on ${inspect(device)}`);
      if (device.isTouch) assert.equal(cls.startTier, rule === 'mobileLow' ? 2 : (rule === 'powerVrD' ? 1 : (rule === 'igpu' && !device.isPhone ? 1 : 0)), `the first tier of ${inspect(name)} on ${inspect(device)}`);
    });
  }
  for (const rule of Object.keys(CLASS_BY_RULE)) assert.ok(sides.filter((s) => s[1] === rule).length >= 2, `${rule} has a name on one side only`);
});

// ---- 5. the record ----------------------------------------------------------------------------------------------------

const CLASS_FIELDS = ['gpuClass', 'startTier', 'floorTier', 'maxTier', 'extremeMaxTier', 'nonFluidMaxTier', 'lockDrsTier0', 'locked'];
const VIEW_FACTS = ['isPhone', 'isTouch', ...CLASS_FIELDS];
const VIEW_KEYS = [...VIEW_FACTS, 'formFactor', ...Object.keys(DEVICE_PREDICATES)];
const RECORD_KEYS = ['renderer', 'powerVrD', 'maxTextureSize', 'highResTablet', 'signals', 'fluid', 'governor', 'differs'];
const SIGNAL_KEYS = ['coarse', 'ipadOs', 'minScreen', 'minViewport', 'dpr', 'maxTouchPoints'];
// What one device can be, as (phone, touch, class): a phone is a touch device, a phone is never given desktop_igpu or
// tablet_high, and a device with no touch only the two desktop classes. Ten of the twenty.
const ROWS_OF_ONE_DEVICE = [
  [false, false, 'desktop_high'], [false, false, 'desktop_igpu'],
  [false, true, 'desktop_high'], [false, true, 'desktop_igpu'], [false, true, 'mobile_low'], [false, true, 'mobile_mid'], [false, true, 'tablet_high'],
  [true, true, 'desktop_high'], [true, true, 'mobile_low'], [true, true, 'mobile_mid'],
];
const rowKey = (isPhone, isTouch, gpuClass) => `${isPhone ? 'phone' : 'no phone'}, ${isTouch ? 'touch' : 'no touch'}, ${gpuClass}`;
const minSide = (pair) => (pair ? Math.min(pair[0] || 9999, pair[1] || 9999) : 9999);

test('the record: each view is its detector\'s answer, and the class the engines make from that answer today', () => inABrowser(() => {
  const seen = new Set(), factors = new Set();
  let n = 0;
  for (const c of matrix()) {
    const { win, gl } = standAt(c);
    // (as the engines ask today: src/fluid-gl.js its detector, with the limit it reads itself; src/gl3.js the governor's)
    const f = legacyPrograms.detectDevice();
    const g = legacyGovernor.detectGovernorDevice(win, gl);
    const fluidLimit = gl ? fluidGlMaxTextureSize(gl) : 0;
    for (const { name } of RENDERERS) {
      const p = deviceProfile({ win, gl, renderer: name });
      const what = (part) => () => `${part}: ${say(c)}, ${inspect(name)}`;
      const fluidClass = legacyGovernor.classifyGpu(name, { isPhone: f.isPhone, isTouch: f.isTouch, maxTextureSize: fluidLimit });
      const governorClass = legacyGovernor.classifyGpu(name, g);
      for (const [view, says, cls] of [[p.fluid, f, fluidClass], [p.governor, g, governorClass]]) {
        const part = view === p.fluid ? 'the fluid\'s view' : 'the governor\'s view';
        if (view.isPhone !== !!says.isPhone || view.isTouch !== !!says.isTouch) assert.fail(what(`${part}, its flags (${inspect(says)} then, ${view.isPhone}/${view.isTouch} now)`)());
        for (const k of CLASS_FIELDS) if (view[k] !== cls[k]) assert.fail(what(`${part}, ${k}: ${inspect(cls[k])} then, ${inspect(view[k])} now`)());
        if (view.formFactor !== (says.isPhone ? 'phone' : (says.isTouch ? 'tablet' : 'desktop'))) assert.fail(what(`${part}, formFactor ${view.formFactor}`)());
        for (const name2 of Object.keys(DEVICE_PREDICATES)) if (view[name2] !== DEVICE_PREDICATES[name2](view)) assert.fail(what(`${part}, ${name2}`)());
        seen.add(rowKey(view.isPhone, view.isTouch, view.gpuClass));
        factors.add(view.formFactor);
      }
      if (p.renderer !== name || p.powerVrD !== legacyPrograms.POWERVR_D_RE.test(name || '')) assert.fail(what(`the name ${inspect(p.renderer)}, PowerVR D ${p.powerVrD}`)());
      if (p.maxTextureSize !== g.maxTextureSize || p.maxTextureSize !== fluidLimit) assert.fail(what(`the texture limit ${p.maxTextureSize}`)());
      if (p.highResTablet !== g.highResTablet) assert.fail(what(`highResTablet ${p.highResTablet}`)());
      // what was read, by the case itself
      const s = p.signals;
      if (s.coarse !== c.coarse || s.ipadOs !== c.browser.ipad || s.maxTouchPoints !== c.browser.touchPoints) assert.fail(what(`signals ${inspect(s)}`)());
      if (s.minScreen !== minSide(c.scr) || s.minViewport !== minSide(c.vp) || s.dpr !== (c.dpr || 1)) assert.fail(what(`signals ${inspect(s)}`)());
      const differs = VIEW_FACTS.filter((k) => p.fluid[k] !== p.governor[k]);
      if (differs.join() !== p.differs.join()) assert.fail(what(`differs ${inspect(p.differs)}, and the views differ in ${inspect(differs)}`)());
      n++;
    }
  }
  assert.equal(n, BROWSERS.length * POINTERS.length * SCREENS.length * WINDOWS.length * RATIOS.length * LIMITS.length * RENDERERS.length);
  // Every kind of device the classifier can make came up, and no other: the named forms are held to these rows below.
  assert.deepEqual([...seen].sort(), ROWS_OF_ONE_DEVICE.map((r) => rowKey(...r)).sort());
  assert.deepEqual([...factors].sort(), [...FORM_FACTORS].sort());
  assert.ok(Object.isFrozen(FORM_FACTORS));
}));

test('the record is frozen and of one shape, and is the same made from a name, from a GL context, or with the screen handed to it', () => inABrowser(() => {
  const c = { browser: BROWSERS[0], coarse: true, scr: [1024, 1366], vp: [1366, 950], dpr: 2, limit: 16384 };
  const { win } = standAt(c);
  const p = deviceProfile({ win, gl: fakeGl({ limit: 16384 }), renderer: 'Apple GPU' });

  assert.deepEqual(Object.keys(p), RECORD_KEYS);
  assert.deepEqual(Object.keys(p.fluid), VIEW_KEYS);
  assert.deepEqual(Object.keys(p.governor), VIEW_KEYS);
  assert.deepEqual(Object.keys(p.signals), SIGNAL_KEYS);
  for (const part of [p, p.fluid, p.governor, p.signals, p.differs, DEVICE_PREDICATES]) assert.ok(Object.isFrozen(part));
  assert.throws(() => { p.fluid.isPhone = true; }, TypeError);
  assert.throws(() => { p.governor.gpuClass = 'desktop_high'; }, TypeError);
  assert.throws(() => { p.renderer = ''; }, TypeError);
  assert.throws(() => { p.differs.push('isPhone'); }, TypeError);
  for (const k of ['isPhone', 'isTouch', ...Object.keys(DEVICE_PREDICATES)]) {
    assert.equal(typeof p.fluid[k], 'boolean', k);
    assert.equal(typeof p.governor[k], 'boolean', k);
  }

  // The iPad of the matrix, whole.
  assert.deepEqual(p, {
    renderer: 'Apple GPU', powerVrD: false, maxTextureSize: 16384, highResTablet: true,
    signals: { coarse: true, ipadOs: true, minScreen: 1024, minViewport: 950, dpr: 2, maxTouchPoints: 5 },
    fluid: {
      isPhone: false, isTouch: true, gpuClass: 'tablet_high', startTier: 0, floorTier: 0, maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: 1,
      lockDrsTier0: true, locked: false, formFactor: 'tablet', tablet: true, desktop: false, desktopHighNoTouch: false, highClass: true,
      highClassNotPhone: true, mobileLow: false,
    },
    governor: {
      isPhone: false, isTouch: true, gpuClass: 'tablet_high', startTier: 0, floorTier: 0, maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: 1,
      lockDrsTier0: true, locked: false, formFactor: 'tablet', tablet: true, desktop: false, desktopHighNoTouch: false, highClass: true,
      highClassNotPhone: true, mobileLow: false,
    },
    differs: [],
  });

  // The name from the context, as the engines read it; a name that is handed stands in place of the context's.
  assert.deepEqual(deviceProfile({ win, gl: fakeGl({ limit: 16384, name: '  Apple GPU ' }) }), p);
  assert.deepEqual(deviceProfile({ win, gl: fakeGl({ limit: 16384, name: PVR_D }), renderer: ' Apple GPU  ' }), p);
  assert.equal(deviceProfile({ win, gl: fakeGl({ limit: 16384, name: PVR_D }) }).powerVrD, true);
  assert.equal(deviceProfile({ win, gl: fakeGl({ limit: 16384, name: PVR_D }) }).fluid.gpuClass, 'mobile_mid');
  // The page's own window, where none is handed; and the screen handed in place of the page's.
  assert.deepEqual(deviceProfile({ gl: fakeGl({ limit: 16384 }), renderer: 'Apple GPU' }), p);
  delete globalThis.screen;
  assert.deepEqual(deviceProfile({ win, gl: fakeGl({ limit: 16384 }), renderer: 'Apple GPU', screen: { width: 1024, height: 1366 } }), p);
  assert.equal(deviceProfile({ win, renderer: 'Apple GPU' }).signals.minScreen, 9999);
  assert.equal(deviceProfile({ win, renderer: 'Apple GPU', screen: { width: 390, height: 844 } }).fluid.isPhone, true);
  assert.equal(deviceProfile({ win, renderer: 'Apple GPU', screen: { width: 390, height: 844 } }).governor.isPhone, true);
  globalThis.screen = { width: 390, height: 844 };
  assert.equal(deviceProfile({ win, renderer: 'Apple GPU', screen: null }).fluid.isPhone, false, 'a screen handed as null is no screen');
  // (a screen that the handed window carries is not read, by the record as by the governor's detector: the page's is)
  delete globalThis.screen;
  const carries = { ...win, screen: { width: 390, height: 844 } };
  assert.equal(deviceProfile({ win: carries, renderer: 'Apple GPU' }).governor.isPhone, false);
  assert.equal(deviceProfile({ win: carries, renderer: 'Apple GPU' }).fluid.isPhone, false);
  // A window that is handed is the one both views go by, whatever the page's own is (here: a phone's).
  globalThis.window = { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: true }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } };
  assert.deepEqual(deviceProfile({ win, gl: fakeGl({ limit: 16384 }), renderer: 'Apple GPU', screen: { width: 1024, height: 1366 } }), p);
  assert.equal(deviceProfile({ renderer: 'Apple GPU' }).fluid.formFactor, 'phone');
  assert.equal(deviceProfile({ renderer: 'Apple GPU' }).governor.formFactor, 'phone');

  // The record's flags are booleans where the fluid's detector hands on what the pointer answered.
  const answersOne = { innerWidth: 1366, innerHeight: 950, matchMedia: () => ({ matches: 1 }), navigator: { userAgent: UA.android, maxTouchPoints: 5 } };
  globalThis.window = answersOne;
  assert.equal(detectDevice().isTouch, 1);
  assert.equal(deviceProfile({ win: answersOne }).fluid.isTouch, true);
  assert.equal(deviceProfile({ win: { ...answersOne, matchMedia: () => ({}) } }).fluid.isTouch, false);
  globalThis.window = win;

  // No browser at all: a desk, and nothing thrown. `win: null` says so where the page has a window.
  delete globalThis.screen;
  const none = deviceProfile({ win: null });
  assert.equal(none.renderer, '');
  assert.equal(none.fluid.formFactor, 'desktop');
  assert.equal(none.governor.gpuClass, 'desktop_high');
  assert.deepEqual(none.differs, []);
  delete globalThis.window;
  assert.deepEqual(deviceProfile(), none);
  assert.deepEqual(deviceProfile(null), none);
  assert.deepEqual(deviceProfile({}), none);
}));

// ---- 6. the named forms -----------------------------------------------------------------------------------------------

// What the engines write, as they write it (df5c945). `gpuClass` stands where a line has it under another name too
// (glGpuClass, gpuClassNow, gpuClassS): within one view the class is one. [where, the form, whether it is the form's
// "not"].
const SPELLED = {
  tablet: [
    ['fluid-gl.js: tabletHigh', (isPhone, isTouch, glGpuClass) => !isPhone && (glGpuClass === 'tablet_high' || isTouch)],
    ['fluid-gl-step.js: tabletTouchS', (isPhone, isTouch, gpuClassS) => !isPhone && (gpuClassS === 'tablet_high' || isTouch)],
    ['fluid-gl.js: tabletUhpShut', (isPhone, isTouch, gpuClassNow) => !isPhone && (isTouch || gpuClassNow === 'tablet_high')],
    ['fluid-gl-step.js: tabletTouch', (isPhone, isTouch, gpuClassNow) => gpuClassNow === 'tablet_high' || (!isPhone && isTouch)],
    ['fluid-gl.js: fastTouchShut', (isPhone, isTouch) => !isPhone && isTouch],
    ['fluid-gl-render.js: highCuspTabletUhp', (isPhone, isTouch) => isTouch && !isPhone],
  ],
  desktop: [
    ['fluid-gl-render.js: deskUhp1x', (isPhone, isTouch) => !isPhone && !isTouch],
    ['fluid-gl-render.js: the first child', (isPhone, isTouch) => !(isPhone || isTouch)],
    ['fluid-gl-step.js: cuspAdvect', (isPhone, isTouch) => !isTouch],
  ],
  desktopHighNoTouch: [
    ['fluid-gl.js: wantAdaptiveDyeRes', (isPhone, isTouch, gpuClass) => !isPhone && !isTouch && gpuClass === 'desktop_high'],
    ['fluid-gl.js: childDyeRes', (isPhone, isTouch, glGpuClass) => glGpuClass === 'desktop_high' && !isPhone && !isTouch],
    ['fluid-gl.js: wantAdaptiveSimRes', (isPhone, isTouch, gpuClass) => !isTouch && gpuClass === 'desktop_high'],
  ],
  highClass: [
    ['fluid-sphere-gl.js: strong', (isPhone, isTouch, gpuClassNow) => gpuClassNow === 'desktop_high' || gpuClassNow === 'tablet_high'],
    ['fluid-gl-step.js: the three other classes', (isPhone, isTouch, gpuClassNow) => gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low', 'not'],
    ['page-loop.js: lockDrs at the first tier', (isPhone, isTouch, gpuClass) => gpuClass === 'desktop_high' || gpuClass === 'tablet_high'],
  ],
  highClassNotPhone: [
    ['fluid-gl.js: wantAdaptiveDyeRes', (isPhone, isTouch, gpuClass) => !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')],
    ['fluid-gl.js: the staggered warm-up', (isPhone, isTouch, glGpuClass) => (glGpuClass !== 'desktop_high' && glGpuClass !== 'tablet_high') || isPhone, 'not'],
    ['fluid-gl-step.js: allowHalfCadence2D', (isPhone, isTouch, gpuClassNow) => isPhone || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low' || gpuClassNow === 'desktop_igpu', 'not'],
    ['fluid-gl.js: bloomLevels', (isPhone, isTouch, gpuClassNow) => isPhone || gpuClassNow === 'mobile_low' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'desktop_igpu', 'not'],
  ],
  mobileLow: [
    ['fluid-gl.js: skipSparks', (isPhone, isTouch, gpuClass, glGpuClass = gpuClass) => gpuClass === 'mobile_low' || glGpuClass === 'mobile_low'],
    ['fluid-gl.js: adaptiveGridDisplayFilter', (isPhone, isTouch, gpuClass, glGpuClass = gpuClass) => gpuClass !== 'mobile_low' && glGpuClass !== 'mobile_low', 'not'],
    ['fluid-sphere-gl.js: phoneSemilag', (isPhone, isTouch, gpuClassNow) => gpuClassNow === 'mobile_low'],
  ],
  // Forms that say no more than a flag or a class the view has already.
  isTouch: [
    ['fluid-gl-render.js: idleStagger', (isPhone, isTouch) => isPhone || isTouch],
    ['fluid-sphere-gl.js: its own class', (isPhone, isTouch) => isTouch || isPhone],
    ['page-fidelity.js: isMobileFidelityDevice', (isPhone, isTouch, gpuClass) => isTouch || isPhone || gpuClass === 'tablet_high' || gpuClass === 'mobile_mid' || gpuClass === 'mobile_low'],
  ],
  lockDrsTier0: [
    ['page-loop.js: lockDrs at the first tier', (isPhone, isTouch, gpuClass) => gpuClass === 'desktop_high' || gpuClass === 'tablet_high'],
  ],
};
const TABLET_HIGH_SPELLED = [
  ['fluid-sphere-gl.js: hiTabSim', (isPhone, isTouch, glGpuClass) => !isPhone && glGpuClass === 'tablet_high'],
  ['fluid-gl-step.js: tabletWideUhpShut', (isPhone, isTouch, gpuClassNow) => gpuClassNow === 'tablet_high' && !isPhone],
];

test('the named forms are what the engines spell out, on every device the classifier can make', () => {
  // (lockDrsTier0 is the classifier's own: the tiers of a class, for the rows it is held on)
  const tiersOf = (isPhone, isTouch, gpuClass) => {
    const name = { desktop_high: 'Apple M4', desktop_igpu: 'SwiftShader', mobile_low: 'Mali-G78', mobile_mid: 'Mali-G715', tablet_high: 'Apple GPU' }[gpuClass];
    const cls = classifyGpu(name, { isPhone, isTouch, maxTextureSize: 16384 });
    assert.equal(cls.gpuClass, gpuClass, `no device is ${rowKey(isPhone, isTouch, gpuClass)}`);
    return cls;
  };
  let n = 0;
  for (const [isPhone, isTouch, gpuClass] of ROWS_OF_ONE_DEVICE) {
    const d = { isPhone, isTouch, ...tiersOf(isPhone, isTouch, gpuClass) };
    const where = rowKey(isPhone, isTouch, gpuClass);
    for (const [name, forms] of Object.entries(SPELLED)) {
      const has = name in DEVICE_PREDICATES ? DEVICE_PREDICATES[name](d) : d[name];
      assert.equal(typeof has, 'boolean', name);
      for (const [from, form, not] of forms) {
        assert.equal(!!form(isPhone, isTouch, gpuClass), not ? !has : has, `${name} against ${from}, on ${where}`);
        n++;
      }
    }
    for (const [from, form] of TABLET_HIGH_SPELLED) assert.equal(!!form(isPhone, isTouch, gpuClass), gpuClass === 'tablet_high', `${from}, on ${where}`);
  }
  assert.equal(n, ROWS_OF_ONE_DEVICE.length * Object.values(SPELLED).reduce((s, f) => s + f.length, 0));
  // Every named form has its spellings here, and the three-way choice is the engines' (fluid-bloom-gl.js, fluid-gl-render.js).
  for (const name of Object.keys(DEVICE_PREDICATES)) assert.ok(SPELLED[name] && SPELLED[name].length, `${name} is held to no spelling`);
  // Where the class is not the view's own, the forms part again: a tablet_high handed to a view that has no touch.
  assert.equal(SPELLED.tablet[0][1](false, false, 'tablet_high'), true);
  assert.equal(DEVICE_PREDICATES.tablet({ isPhone: false, isTouch: false, gpuClass: 'tablet_high' }), false);
});

// ---- 7. where the two detectors part ----------------------------------------------------------------------------------

test('where the two detectors part: an iPad in a narrow window, an iPad under a trackpad, a large tablet with no known limit', () => inABrowser(() => {
  const ipad = (over = {}) => standAt({ browser: BROWSERS[0], coarse: true, scr: [1024, 1366], vp: [1366, 950], dpr: 2, limit: 16384, ...over });
  const facts = (view) => Object.fromEntries(VIEW_FACTS.map((k) => [k, view[k]]));
  const TABLET_HIGH = { gpuClass: 'tablet_high', startTier: 0, floorTier: 0, maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: 1, lockDrsTier0: true, locked: false };

  // Under a finger, over the whole screen: one answer.
  let { win, gl } = ipad();
  let p = deviceProfile({ win, gl, renderer: 'Apple GPU' });
  assert.deepEqual(p.differs, []);
  assert.deepEqual(facts(p.fluid), { isPhone: false, isTouch: true, ...TABLET_HIGH });

  // 1. The page in a window of 500 px or less (Slide Over is 375 wide): a phone to the fluid's, an iPad to the governor's.
  ({ win, gl } = ipad({ vp: [375, 950] }));
  p = deviceProfile({ win, gl, renderer: 'Apple GPU' });
  assert.deepEqual(facts(p.fluid), { isPhone: true, isTouch: true, gpuClass: 'mobile_mid', startTier: 0, floorTier: 0, maxTier: 2, extremeMaxTier: 2, nonFluidMaxTier: 2, lockDrsTier0: false, locked: false });
  assert.deepEqual(facts(p.governor), { isPhone: false, isTouch: true, ...TABLET_HIGH });
  assert.deepEqual(p.differs, ['isPhone', 'gpuClass', 'maxTier', 'nonFluidMaxTier', 'lockDrsTier0']);
  assert.equal(p.fluid.formFactor, 'phone');
  assert.equal(p.governor.formFactor, 'tablet');
  ({ win, gl } = ipad({ vp: [501, 950] }));
  assert.deepEqual(deviceProfile({ win, gl, renderer: 'Apple GPU' }).differs, [], 'one pixel wider, and they agree');

  // 2. A fine pointer (a trackpad or a mouse attached; test/governor.test.js, S17): a desk to the fluid's.
  ({ win, gl } = ipad({ coarse: false, browser: BROWSERS[1] }));
  p = deviceProfile({ win, gl, renderer: 'Apple GPU' });
  assert.deepEqual(facts(p.fluid), { isPhone: false, isTouch: false, gpuClass: 'desktop_high', startTier: 0, floorTier: 0, maxTier: 0, extremeMaxTier: 0, nonFluidMaxTier: 0, lockDrsTier0: true, locked: true });
  assert.deepEqual(facts(p.governor), { isPhone: false, isTouch: true, ...TABLET_HIGH });
  assert.deepEqual(p.differs, ['isTouch', 'gpuClass', 'maxTier', 'extremeMaxTier', 'nonFluidMaxTier', 'locked']);
  assert.equal(p.fluid.desktopHighNoTouch, true, 'the fluid\'s grids and its pixel budget are a desk\'s there');
  assert.equal(p.governor.tablet, true);
  assert.deepEqual([p.signals.coarse, p.signals.ipadOs], [false, true]);

  // 3. The limit unknown (no context yet) or under 16384: only the governor's detector knows the large tablet.
  for (const limit of [null, 8192, 16383]) {
    ({ win, gl } = ipad({ limit }));
    p = deviceProfile({ win, gl, renderer: 'Apple GPU' });
    assert.deepEqual(facts(p.fluid), { isPhone: false, isTouch: true, gpuClass: 'mobile_mid', startTier: 0, floorTier: 0, maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: 1, lockDrsTier0: false, locked: false }, `limit ${limit}`);
    assert.deepEqual(facts(p.governor), { isPhone: false, isTouch: true, ...TABLET_HIGH }, `limit ${limit}`);
    assert.deepEqual(p.differs, ['gpuClass', 'lockDrsTier0'], `limit ${limit}`);
    assert.equal(p.highResTablet, true);
  }

  // And nowhere else. Over the matrix, said by the case and not by the detectors' own rules:
  //   the phone flag differs where the name is an iPad's, the pointer coarse, the window 500 px or less and the screen more;
  //   the touch flag where the name is an iPad's, the pointer fine and the screen more than 500 px;
  //   with both flags alike, the class where the name is "Apple GPU", the limit under 16384 and the tablet large.
  const count = { rows: 0, phone: 0, touch: 0, classOnly: 0, any: 0 };
  const byKind = RENDERERS.filter((r, i) => RENDERERS.findIndex((x) => x.kind === r.kind) === i);
  assert.deepEqual(byKind.map((r) => r.kind).sort(), ['appleGpu', 'appleM', 'igpu', 'mobileLow', 'other', 'powerVrD']);
  for (const c of matrix()) {
    ({ win, gl } = standAt(c));
    const narrow = minSide(c.vp) <= 500, smallScreen = minSide(c.scr) <= 500;
    const phoneParts = c.browser.ipad && c.coarse && narrow && !smallScreen;
    const touchParts = c.browser.ipad && !c.coarse && !smallScreen;
    for (const { name, kind } of byKind) {
      p = deviceProfile({ win, gl, renderer: name });
      const what = () => `${say(c)}, ${inspect(name)}: the views differ in ${inspect(p.differs)}`;
      if (p.differs.includes('isPhone') !== phoneParts || p.differs.includes('isTouch') !== touchParts) assert.fail(what());
      const classParts = p.differs.some((k) => k !== 'isPhone' && k !== 'isTouch');
      const expected = phoneParts ? !['appleM', 'mobileLow', 'powerVrD'].includes(kind)
        : (touchParts ? !['appleM', 'igpu'].includes(kind)
          : (kind === 'appleGpu' && (c.limit || 0) < 16384 && p.highResTablet));
      if (classParts !== expected) assert.fail(what());
      if (phoneParts && p.differs.includes('gpuClass') !== (kind === 'appleGpu' || kind === 'igpu')) assert.fail(what());
      count.rows++;
      if (phoneParts) count.phone++;
      if (touchParts) count.touch++;
      if (!phoneParts && !touchParts && classParts) count.classOnly++;
      if (p.differs.length) count.any++;
    }
  }
  assert.ok(count.phone > 0 && count.touch > 0 && count.classOnly > 0, inspect(count));
  assert.ok(count.any < count.rows / 4, `they agree on most of the matrix (${inspect(count)})`);
}));

test('his devices: under a finger, and under the laptop\'s trackpad, the two detectors agree on each', () => inABrowser(() => {
  // The windows are the ones his devices told the telemetry (tools/lib/devices.mjs). The names are of the kind each
  // gives, as test/governor.test.js has them; they were not read off his devices for this test, and neither was a
  // screen: each is tried with none and with one of the window's size.
  const HIS = {
    laptop: { ua: UA.mac, touchPoints: 0, renderer: APPLE_M5, formFactor: 'desktop', gpuClass: 'desktop_high', startTier: 0, maxTier: 0 },
    'ipad-chrome': { ua: UA.ipad, touchPoints: 5, renderer: 'Apple GPU', formFactor: 'tablet', gpuClass: 'tablet_high', startTier: 0, maxTier: 1 },
    'ipad-safari': { ua: UA.mac, touchPoints: 5, renderer: 'Apple GPU', formFactor: 'tablet', gpuClass: 'tablet_high', startTier: 0, maxTier: 1 },
    'pixel-10': { ua: UA.android, touchPoints: 5, renderer: PVR_D, formFactor: 'phone', gpuClass: 'mobile_mid', startTier: 1, maxTier: 2 },
    'pixel-9': { ua: UA.android, touchPoints: 5, renderer: MALI_G715, formFactor: 'phone', gpuClass: 'mobile_mid', startTier: 0, maxTier: 2 },
  };
  let n = 0;
  for (const device of DEVICES) {
    const his = HIS[device.of || device.id];
    assert.ok(his, `a device this test does not know: ${device.id}`);
    for (const withScreen of [false, true]) {
      const { win, gl } = standAt({
        browser: { ua: his.ua, touchPoints: his.touchPoints }, coarse: device.touch, dpr: device.dpr, limit: 16384,
        scr: withScreen ? [device.viewport.width, device.viewport.height] : null, vp: [device.viewport.width, device.viewport.height],
      });
      const p = deviceProfile({ win, gl, renderer: his.renderer });
      const what = `${device.name}${withScreen ? ', with a screen' : ''}`;
      assert.deepEqual(p.differs, [], what);
      for (const view of [p.fluid, p.governor]) {
        assert.equal(view.formFactor, his.formFactor, what);
        assert.equal(view.gpuClass, his.gpuClass, what);
        assert.equal(view.startTier, his.startTier, what);
        assert.equal(view.maxTier, his.maxTier, what);
      }
      assert.equal(p.powerVrD, device.id.startsWith('pixel-10'), what);
      n++;
    }
  }
  assert.equal(n, 2 * DEVICES.length);
  assert.ok(DEVICES.length >= 9);
}));

// ---- 8. what other modules ask the browser themselves -----------------------------------------------------------------

// As they stood at df5c945, word for word (these are copies: they hold the record to those lines, not those lines to
// anything).
const inline = {
  // src/disc.js, D.draw: the globe's picture
  isPhoneS: () => typeof window !== 'undefined' && (
    (typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500) ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500)
  ),
  // src/disc.js, D.warmSphereMarks
  warmIsPhone: () => typeof window !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500,
  // src/pixel-print.js, areaMost (src/waves-gl.js until Wed 30 Dec 2026); src/unfoldview.js, ensure
  coarse: () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches,
  // src/fluid-loop.js
  isTabletGl: (isPhoneGl) => !isPhoneGl && ((typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)),
};

test('what four other modules read of the browser themselves can be read off the record', () => inABrowser(() => {
  let n = 0, warmedForAPhoneDrawnForADesk = 0;
  for (const c of matrix({ ratios: [2], limits: [null] })) {
    const { win } = standAt(c);
    setNavigator(win.navigator);                         // (in a browser the window's navigator is the page's)
    const p = deviceProfile({ win, renderer: 'Apple GPU' });
    const what = say(c);
    assert.equal(!!inline.isPhoneS(), p.fluid.isPhone, `isPhoneS: ${what}`);
    assert.equal(inline.warmIsPhone(), p.signals.minViewport <= 500, `D.warmSphereMarks: ${what}`);
    assert.equal(!!inline.coarse(), p.signals.coarse, `a coarse pointer: ${what}`);
    assert.equal(!!inline.isTabletGl(p.fluid.isPhone), !p.fluid.isPhone && (p.signals.coarse || p.signals.maxTouchPoints > 1), `isTabletGl: ${what}`);
    if (inline.warmIsPhone() && !inline.isPhoneS()) warmedForAPhoneDrawnForADesk++;
    n++;
  }
  assert.equal(n, BROWSERS.length * POINTERS.length * SCREENS.length * WINDOWS.length);
  // The two rules of src/disc.js part on a desk whose window is 500 px or less: the globe's marks are warmed there
  // for a phone and drawn for a desk (those lines of df5c945; this module moved neither).
  assert.ok(warmedForAPhoneDrawnForADesk > 0);
  standAt({ browser: BROWSERS[2], coarse: false, scr: [1440, 900], vp: [480, 900], dpr: 2, limit: null });
  assert.deepEqual([inline.warmIsPhone(), inline.isPhoneS()], [true, false]);
}));

// ---- 9. the table at the head of the module ---------------------------------------------------------------------------

test('the table at the head of the module names the forms the record carries, and its places add up', () => {
  const src = fs.readFileSync(new URL('../src/device-profile.js', import.meta.url), 'utf8');
  const head = src.slice(0, src.indexOf('\nconst '));
  const from = head.indexOf('//   in a view of the record');
  const to = head.indexOf('// ASKED AGAIN');
  assert.ok(from > 0 && to > from, 'the table of forms is at the head of src/device-profile.js');
  const lines = head.slice(from, to).split('\n').slice(2);          // (after the heading and its rule)
  const rule = lines.findIndex((l) => /^\/\/\s+-{3,}$/.test(l));
  assert.ok(rule > 0, 'the table has a line under its places');

  // The names in its first column are fields of a view or of the record, and every named form is among them.
  const names = lines.map((l) => (/^\/\/ {3}([A-Za-z][A-Za-z0-9]*)[ ,]/.exec(l) || [])[1]).filter(Boolean);
  const p = deviceProfile({ win: null });
  for (const name of names) assert.ok(name in p.fluid || name in p, `the table names ${name}, which the record does not carry`);
  for (const name of ['isPhone', 'isTouch', 'gpuClass', 'formFactor', 'lockDrsTier0', 'powerVrD', ...Object.keys(DEVICE_PREDICATES)]) {
    assert.ok(names.includes(name), `${name} has no row in the table`);
  }

  // The places: each row ends in its count, and the counts above the line add up to the one under it.
  const placesOf = (l) => { const m = /\s{3,}(\d+)$/.exec(l); return m ? Number(m[1]) : null; };
  const counts = lines.slice(0, rule).map(placesOf).filter((x) => x !== null);
  const total = placesOf(lines[rule + 1]);
  assert.ok(counts.length >= 8 && total > 0, `${counts.length} rows with places, a total of ${total}`);
  assert.equal(counts.reduce((a, b) => a + b, 0), total, `the rows say ${counts.join(' + ')}`);
  assert.match(head, new RegExp(`\\b${total} places in \\d+ modules`), 'the total the text gives is the table\'s');
});

// ---- 10. the views the engines hold, and the rows a plan is proven over -------------------------------------------------

const PAIRS = [[false, false], [false, true], [true, false], [true, true]];        // (phone, touch): every pair a view can be made of
const FACTOR_BY_HAND = { 'false,false': 'desktop', 'false,true': 'tablet', 'true,false': 'phone', 'true,true': 'phone' };
const NAMES_OF_VIEWS = [...GPU_CLASSES, UNKNOWN_CLASS, '', 'x', 'Desktop_High', ' desktop_high'];
const VIEW_SHAPE = ['isPhone', 'isTouch', 'gpuClass', 'formFactor', ...Object.keys(DEVICE_PREDICATES)];
// Every name of a card this file has, for asking the classifier what it can give.
const EVERY_NAME = [...new Set([...RENDERERS.map((r) => r.name), ...MORE_NAMES.map((m) => m[0]), 'AMD Radeon Pro 5500M', 'NVIDIA GeForce RTX 4090', 'WebKit WebGL'])];

test('deviceView: one frozen view for each two flags and a name, the flags as booleans and the name as it is given', () => {
  const all = new Set();
  let n = 0;
  for (const [isPhone, isTouch] of PAIRS) for (const name of [...NAMES_OF_VIEWS, undefined, null, 0, 42]) {
    const v = deviceView({ isPhone, isTouch }, name), what = `${isPhone ? 'phone' : 'no phone'}, ${isTouch ? 'touch' : 'no touch'}, ${inspect(name)}`;
    assert.deepEqual(Object.keys(v), VIEW_SHAPE, what);
    assert.ok(Object.isFrozen(v), what);
    assert.throws(() => { v.gpuClass = 'desktop_high'; }, TypeError, what);
    assert.throws(() => { v.isPhone = !isPhone; }, TypeError, what);
    assert.throws(() => { v.another = 1; }, TypeError, what);
    // the three facts, and what follows from them said by hand
    assert.equal(v.isPhone, isPhone, what);
    assert.equal(v.isTouch, isTouch, what);
    assert.ok(Object.is(v.gpuClass, name), `${what}: the name is kept as it is given, not ${inspect(v.gpuClass)}`);
    assert.equal(v.formFactor, FACTOR_BY_HAND[`${isPhone},${isTouch}`], what);
    assert.equal(v.tablet, !isPhone && isTouch, what);
    assert.equal(v.desktop, !isPhone && !isTouch, what);
    assert.equal(v.desktopHighNoTouch, !isPhone && !isTouch && name === 'desktop_high', what);
    assert.equal(v.highClass, name === 'desktop_high' || name === 'tablet_high', what);
    assert.equal(v.highClassNotPhone, !isPhone && (name === 'desktop_high' || name === 'tablet_high'), what);
    assert.equal(v.mobileLow, name === 'mobile_low', what);
    for (const k of Object.keys(DEVICE_PREDICATES)) assert.equal(v[k], DEVICE_PREDICATES[k](v), `${what}: ${k}`);
    // the same object, however the same two flags and the same name are handed in
    assert.equal(deviceView({ isPhone, isTouch }, name), v, `${what}: asked again`);
    assert.equal(deviceView(v, name), v, `${what}: a view for its flags`);
    assert.equal(deviceView({ isPhone: isPhone ? 1 : 0, isTouch: isTouch ? 'yes' : undefined, gpuClass: 'mobile_low', other: 7 }, name), v, `${what}: flags that are no booleans`);
    assert.equal(deviceView({ isPhone: isPhone ? {} : null, isTouch: isTouch ? [] : NaN }, name), v, `${what}: flags that are no booleans`);
    all.add(v);
    n++;
  }
  assert.equal(all.size, n, 'two that differ in a flag or in the name are two views');
  assert.equal(n, PAIRS.length * (NAMES_OF_VIEWS.length + 4));
  // The flags are booleans in a view, also where the first to ask for it handed in something else.
  const first = deviceView({ isPhone: 1, isTouch: 'yes' }, 'a name asked for here first');
  assert.deepEqual([first.isPhone, first.isTouch, first.formFactor], [true, true, 'phone']);
  const second = deviceView({ isPhone: 0, isTouch: undefined }, 'another name asked for here first');
  assert.deepEqual([second.isPhone, second.isTouch, second.formFactor], [false, false, 'desktop']);
  // Nothing for flags is no phone and no touch.
  for (const none of [undefined, null, {}, 0]) assert.equal(deviceView(none, 'mobile_mid'), deviceView({ isPhone: false, isTouch: false }, 'mobile_mid'));
  // A view agrees with the record's view of the same detector's answer, in every name they share.
  inABrowser(() => {
    let m = 0;
    for (const c of matrix({ ratios: [2], limits: [null, 16384] })) {
      const { win, gl } = standAt(c);
      for (const name of ['Apple GPU', 'Mali-G78', 'Intel(R) UHD Graphics 630']) {
        const p = deviceProfile({ win, gl, renderer: name });
        for (const whole of [p.fluid, p.governor]) {
          const v = deviceView(whole, whole.gpuClass);
          for (const k of VIEW_SHAPE) if (v[k] !== whole[k]) assert.fail(`${say(c)}, ${name}: ${k} is ${inspect(v[k])} in the view and ${inspect(whole[k])} in the record`);
          m++;
        }
      }
    }
    assert.ok(m > 10000);
  });
});

test('withClass is the engines\' `args.gpuClass || gpuClass`: a view under the name that is given, and the view itself where none is', () => {
  const given = [undefined, null, '', 0, false, NaN, ...NAMES_OF_VIEWS.filter((x) => x !== ''), 'tablet_high '];
  let n = 0;
  for (const [isPhone, isTouch] of PAIRS) for (const gpuClass of NAMES_OF_VIEWS) for (const argsGpuClass of given) {
    const view = deviceView({ isPhone, isTouch }, gpuClass);
    const gpuClassNow = argsGpuClass || gpuClass;                    // (src/fluid-gl.js, render, as it stands)
    const now = withClass(view, argsGpuClass), what = `${inspect(argsGpuClass)} over ${inspect(gpuClass)}, ${isPhone ? 'phone' : 'no phone'}, ${isTouch ? 'touch' : 'no touch'}`;
    assert.ok(Object.is(now.gpuClass, gpuClassNow), `${what}: ${inspect(now.gpuClass)}, and the old line says ${inspect(gpuClassNow)}`);
    assert.equal(now.isPhone, isPhone, what);
    assert.equal(now.isTouch, isTouch, what);
    assert.equal(now, argsGpuClass ? deviceView({ isPhone, isTouch }, argsGpuClass) : view, `${what}: the one object of those three`);
    n++;
  }
  assert.equal(n, PAIRS.length * NAMES_OF_VIEWS.length * given.length);
  // (the step's line too: `(stepOpts && stepOpts.gpuClass) || ctx.glGpuClass`, whose first half may be null or false)
  const glView = deviceView({ isPhone: false, isTouch: true }, 'tablet_high');
  for (const stepOpts of [null, undefined, {}, { gpuClass: '' }, { gpuClass: 'mobile_mid' }]) {
    assert.equal(withClass(glView, stepOpts && stepOpts.gpuClass).gpuClass, (stepOpts && stepOpts.gpuClass) || glView.gpuClass, inspect(stepOpts));
  }
});

test('DEVICE_ROWS: eighteen rows, and what each says can be is what the classifier gives', () => {
  assert.equal(DEVICE_ROWS.length, 18);
  assert.ok(Object.isFrozen(DEVICE_ROWS));
  assert.equal(UNKNOWN_CLASS, 'unknown');
  assert.ok(!GPU_CLASSES.includes(UNKNOWN_CLASS));
  assert.equal(ROW_MAX_TEXTURE_SIZE, 16384);
  // The three pairs of flags that can be, in order, each under the five classes and the unknown name, in order.
  const threePairs = [[false, false], [false, true], [true, true]], names = [...GPU_CLASSES, UNKNOWN_CLASS];
  DEVICE_ROWS.forEach((row, i) => {
    const [isPhone, isTouch] = threePairs[Math.floor(i / 6)], gpuClass = names[i % 6];
    assert.deepEqual(Object.keys(row), ['id', 'view', 'can', 'renderer', 'powerVrD', 'tiers'], row.id);
    assert.ok(Object.isFrozen(row), row.id);
    assert.equal(row.view, deviceView({ isPhone, isTouch }, gpuClass), `row ${i} is ${row.id}`);
    assert.equal(row.id, `${FACTOR_BY_HAND[`${isPhone},${isTouch}`]}:${gpuClass}`);
    assert.equal(typeof row.can, 'boolean', row.id);
  });
  assert.equal(new Set(DEVICE_ROWS.map((r) => r.id)).size, 18);
  assert.ok(!DEVICE_ROWS.some((r) => r.view.isPhone && !r.view.isTouch), 'a phone with no touch is no row');

  // What can be, asked of the classifier: every name of this file, on each pair of flags, under four limits and with
  // the governor's word for a large tablet or without it. A row can be exactly where some name is given its class.
  const gives = new Map(DEVICE_ROWS.map((r) => [r.id, []]));
  for (const [isPhone, isTouch] of threePairs) for (const name of EVERY_NAME) for (const maxTextureSize of [0, 8192, 16383, 16384]) for (const highResTablet of [undefined, true]) {
    const cls = classifyGpu(name, { isPhone, isTouch, maxTextureSize, highResTablet });
    const id = `${FACTOR_BY_HAND[`${isPhone},${isTouch}`]}:${cls.gpuClass}`;
    assert.ok(gives.has(id), `${inspect(name)} is given ${cls.gpuClass}, which has no row (${id})`);
    gives.get(id).push(cls);
  }
  for (const row of DEVICE_ROWS) assert.equal(row.can, gives.get(row.id).length > 0, `${row.id}: can is ${row.can}, and the classifier gives that class to ${gives.get(row.id).length} of the names`);
  assert.deepEqual(DEVICE_ROWS.filter((r) => r.can).map((r) => rowKey(r.view.isPhone, r.view.isTouch, r.view.gpuClass)).sort(), ROWS_OF_ONE_DEVICE.map((r) => rowKey(...r)).sort());
  assert.equal(DEVICE_ROWS.filter((r) => r.can).length, 10);

  // A row that can be names a card that is given its class, and its tiers are the class's floor and its extreme:
  // no card of the class on such a device goes under the one or over the other, and some card reaches each.
  const TIERS_BY_HAND = { desktop_high: [0, 0], desktop_igpu: [1, 2], mobile_low: [2, 2], tablet_high: [0, 2], mobile_mid: [0, 2] };
  for (const row of DEVICE_ROWS) {
    const { isPhone, isTouch, gpuClass } = row.view, asked = { isPhone, isTouch, maxTextureSize: ROW_MAX_TEXTURE_SIZE };
    if (!row.can) {
      assert.deepEqual([row.renderer, row.powerVrD, row.tiers], [null, null, null], row.id);
      continue;
    }
    assert.equal(typeof row.renderer, 'string', row.id);
    assert.equal(classifyGpu(row.renderer, asked).gpuClass, gpuClass, `${row.id}: its card ${row.renderer}`);
    assert.equal(POWERVR_D_RE.test(row.renderer), false, `${row.id}: its first card is no PowerVR D-Series`);
    assert.equal(row.powerVrD !== null, gpuClass === 'mobile_mid', `${row.id}: a PowerVR D-Series beside it for mobile_mid alone`);
    if (row.powerVrD !== null) {
      assert.ok(POWERVR_D_RE.test(row.powerVrD), row.id);
      assert.equal(classifyGpu(row.powerVrD, asked).gpuClass, gpuClass, `${row.id}: its card ${row.powerVrD}`);
    }
    assert.ok(Object.isFrozen(row.tiers), row.id);
    assert.deepEqual(Object.keys(row.tiers), ['floor', 'extreme'], row.id);
    assert.deepEqual([row.tiers.floor, row.tiers.extreme], TIERS_BY_HAND[gpuClass], row.id);
    const cards = [row.renderer, row.powerVrD].filter((x) => x !== null).map((name) => classifyGpu(name, asked));
    assert.equal(row.tiers.floor, Math.min(...cards.map((c) => c.floorTier)), `${row.id}: the floor is the classifier's`);
    assert.equal(row.tiers.extreme, Math.max(...cards.map((c) => c.extremeMaxTier)), `${row.id}: the extreme is the classifier's`);
    const every = gives.get(row.id);
    for (const c of every) {
      for (const k of ['startTier', 'floorTier', 'maxTier', 'extremeMaxTier', 'nonFluidMaxTier']) {
        assert.ok(c[k] >= row.tiers.floor && c[k] <= row.tiers.extreme, `${row.id}: a card of the class has ${k} ${c[k]}, outside ${row.tiers.floor} to ${row.tiers.extreme}`);
      }
    }
    assert.ok(every.some((c) => c.floorTier === row.tiers.floor) && every.some((c) => c.extremeMaxTier === row.tiers.extreme), row.id);
  }
  // (the Pixel 10's card starts and stays a tier above its class's floor: the reason it stands beside the other)
  const phoneMid = DEVICE_ROWS.find((r) => r.id === 'phone:mobile_mid');
  assert.deepEqual([classifyGpu(phoneMid.renderer, { isPhone: true, isTouch: true }).floorTier, classifyGpu(phoneMid.powerVrD, { isPhone: true, isTouch: true }).floorTier], [0, 1]);
});

test('the three partings of the two detectors, as pairs of views, are what the record gives in each', () => inABrowser(() => {
  const ipad = (over = {}) => standAt({ browser: BROWSERS[0], coarse: true, scr: [1024, 1366], vp: [1366, 950], dpr: 2, limit: 16384, ...over });
  const CASES = {
    'narrow-window': [ipad({ vp: [375, 950] }), ipad({ vp: [500, 950] })],
    'fine-pointer': [ipad({ coarse: false, browser: BROWSERS[1] }), ipad({ coarse: false })],
    'unknown-limit': [ipad({ limit: null }), ipad({ limit: 8192 }), ipad({ limit: 16383 })],
  };
  assert.deepEqual(DETECTORS_PART.map((p) => p.id), Object.keys(CASES));
  assert.ok(Object.isFrozen(DETECTORS_PART));
  for (const part of DETECTORS_PART) {
    assert.ok(Object.isFrozen(part), part.id);
    assert.deepEqual(Object.keys(part), ['id', 'what', 'fluid', 'governor'], part.id);
    assert.ok(part.what.length > 20, part.id);
    assert.notEqual(part.fluid, part.governor, `${part.id}: the two views part`);
    for (const { win, gl } of CASES[part.id]) {
      // (each case sets the page's window: stand in it again before the record is made)
      globalThis.window = win;
      const p = deviceProfile({ win, gl, renderer: 'Apple GPU', screen: { width: 1024, height: 1366 } });
      assert.equal(deviceView(p.fluid, p.fluid.gpuClass), part.fluid, `${part.id}: the fluid's view is ${p.fluid.formFactor} ${p.fluid.gpuClass}`);
      assert.equal(deviceView(p.governor, p.governor.gpuClass), part.governor, `${part.id}: the governor's view is ${p.governor.formFactor} ${p.governor.gpuClass}`);
    }
    // each side is a row that can be
    for (const side of [part.fluid, part.governor]) assert.ok(DEVICE_ROWS.some((r) => r.view === side && r.can), `${part.id}: ${side.formFactor}:${side.gpuClass} is a row that can be`);
  }
  // Under a finger, over the whole screen, the two views are one object.
  const { win, gl } = ipad();
  const p = deviceProfile({ win, gl, renderer: 'Apple GPU' });
  assert.equal(deviceView(p.fluid, p.fluid.gpuClass), deviceView(p.governor, p.governor.gpuClass));
}));

test('the module reads nothing of the browser when it is loaded, and the views and the rows never do', () => {
  // In a process of its own, where reading `window`, `screen`, `navigator` or `document` throws.
  const code = `
    for (const name of ['window', 'screen', 'navigator', 'document']) Object.defineProperty(globalThis, name, { configurable: true, get() { throw new Error('read ' + name); } });
    const m = await import(${JSON.stringify(new URL('../src/device-profile.js', import.meta.url).href)});
    const v = m.deviceView({ isPhone: false, isTouch: true }, 'tablet_high');
    if (m.withClass(v, 'mobile_mid').gpuClass !== 'mobile_mid' || m.DEVICE_ROWS.length !== 18 || m.DETECTORS_PART.length !== 3) throw new Error('not the views');
    if (m.classifyGpu('Apple GPU', { isTouch: true, maxTextureSize: 16384 }).gpuClass !== 'tablet_high') throw new Error('not the classifier');
    let threw = '';
    try { m.detectDevice(); } catch (e) { threw = e.message; }
    if (threw !== 'read window') throw new Error('the detector did not ask the browser: ' + threw);
    console.log('asked nothing');
  `;
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env, cwd: fileURLToPath(new URL('..', import.meta.url)) });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'asked nothing');
});
