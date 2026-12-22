// tape-cells.mjs — the cells of the GL tape: which runs tools/plan-tape.mjs plays, and why each is there.
//
// A cell is one run: an engine, a device row, a level, a view (surface, chart, the picture's size, zoom), what the
// hand does, the theme, and what the address and the card set. The same cell played twice gives the same tape
// (tools/lib/gl-tape.mjs).
//
// The list is not the whole product of its axes: that is half a million runs, most of them alike. It is built from
// what the decisions in src/ read (the ten readers' inventories of Sun 13 Dec 2026, each site with its inputs), in
// these families:
//
//   pairs      every pair of values of device row, level, view, motion, print and theme stands together in at least
//              one cell. The schedule is made by pairSchedule() below from the legal rows themselves (every row of the
//              product that allow() lets stand), so a pair is left out only when no legal row holds it; and
//              test/gl-tape.test.js checks it against its own enumeration of the legal rows.
//   threshold  for each picture size a decision compares with (megapixels of the target, a canvas's side), a picture
//              just under it and one just over, on three device rows and the views those decisions read
//   flag       each flag the fluid family reads, off its default (the address's `opt=`), on views that use it
//   knob       each quality knob forced off its default (the address's `q=`), as a level never sets it alone
//   card       what the card offers, taken away: float targets, half-float targets, float filtering, the parallel
//              compile, the timer query, the renderer's name, draw buffers, the tile memory of Apple7, the texture
//              limit, a format the card refuses, no WebGL2 at all
//   zoom       a picture held at a zoom on each side of the windows' thresholds, standing and sliding
//   sweep      a tablet's picture on the half-plane at ten sizes, with cusps and without
//   triples    every form, level and chart together (three settings a pair schedule does not hold at once)
//   lost       every context lost in a drag and restored in the next (the engines' webglcontextlost and restored)
//   governor   the governor left to itself (no level held) under a scripted skip meter: every device row that moves
//              (and two that are locked) meets every script of late pictures (by what the meter is `by`, their cause and
//              how often, on each side of sample()'s rates), and a calm of 22 s after a step down, where it steps up
//   levels     every device row at each level its class reaches by itself, on every chart, with the Jets and the Fluid
//   heat-ramp  the card's readings through 10 to 16 ms, the timer apart from the queue, where the Fluid's heat latch turns
//   shutter    a long drag with two late pictures and then 520 on time: the shutter's taps down, and up again; and
//              three late pictures (one left over at the step down), 500 on time, then late again: the late count is
//              set back at the step up, or the next step down comes a picture sooner (the GL tape's second look, G7)
//   zoom-play  Play at a held zoom, where the windows' rules under Play are read
//   edge       a target of exactly each area the fluid family compares with, where whole CSS pixels at the row's
//              pixel ratio give it: a comparison's own value, where `>` and `>=` part (the second look, G6). The other
//              families play a picture just under a threshold and just over it, never on it; no other kind of
//              threshold (a side, a zoom, a rate, a velocity) is played at its value, so an edge is not claimed from
//              the tape (the levers' proof 1, tools/lib/plan-proof.mjs, holds every edge of a plan)
//
// A cell at a level its row's class never reaches by itself (only the address's `?tier=` puts it there) says so:
// `reach: 'held only'` (levelsReached below); `--list` counts them.
// The Clocks and the Scrolls (engine `clocks`) have a pair schedule of their own (CLOCKS_AXES).
//
// `quick` marks about forty cells for day-to-day edits (`--cells quick`): a pair cell of each device row on a view of
// its own, and one of each named family. The whole list is the proof; the quick set is only a first look.
//
// A device row is a class of device, never a device: a made-up window, screen and pointer of that form, and a
// renderer string of the kind src/governor.js classifyGpu reads. No id, serial or address of any real device is here.

import { meterByOf } from './tape-governor.mjs';

// ---- device rows -----------------------------------------------------------------------------------------------------

const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  ipadChrome: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1',
  ipadSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
};
// (what a card of the kind offers; a row may take some away)
const DESKTOP = { maxTextureSize: 16384, maxDrawBuffers: 8, maxColorAttachments: 8, parallelCompile: true, compileMs: 6, timerQuery: true, anisotropy: 16 };
const APPLE_MOBILE = { maxTextureSize: 16384, maxDrawBuffers: 8, maxColorAttachments: 8, parallelCompile: true, compileMs: 10, timerQuery: false, anisotropy: 16, maxTileBytes: 64 };
const ANDROID = { maxTextureSize: 8192, maxDrawBuffers: 8, maxColorAttachments: 8, parallelCompile: true, compileMs: 18, timerQuery: true, anisotropy: 16 };
const ANDROID_LOW = { ...ANDROID, maxTextureSize: 4096, maxDrawBuffers: 4, maxColorAttachments: 4, compileMs: 40 };

/**
 * The three forms, as src/fluid-gl-programs.js detectDevice tells them: a phone (its screen's shorter side 500 px or
 * less: phone and touch), a tablet (a coarse pointer and no phone: touch), a desk (a fine pointer: neither).
 */
const FORMS = {
  phone: { win: [430, 739], screen: [430, 932], dpr: 3, hz: 60, coarse: true, ua: UA.android, maxTouchPoints: 5 },
  tablet: { win: [1180, 820], screen: [820, 1180], dpr: 2, hz: 120, coarse: true, ua: UA.ipadChrome, maxTouchPoints: 5 },
  desk: { win: [1512, 945], screen: [1512, 982], dpr: 2, hz: 60, coarse: false, ua: UA.mac, maxTouchPoints: 0 },
};
/** A renderer and its card for each class a form can be given by classifyGpu (src/device-profile.js) on the page. */
const CAN = {
  desk: {
    desktop_high: ['Apple M3 Max', DESKTOP],
    desktop_igpu: ['Intel(R) Iris(TM) Plus Graphics', { ...DESKTOP, compileMs: 30 }],
  },
  tablet: {
    desktop_high: ['Apple M1', DESKTOP],
    desktop_igpu: ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', { ...DESKTOP, compileMs: 30 }],
    tablet_high: ['Apple GPU', APPLE_MOBILE],
    mobile_mid: ['Mali-G715', ANDROID],
    mobile_low: ['Mali-G78', ANDROID_LOW],
  },
  phone: {
    desktop_high: ['Apple M2', DESKTOP],
    mobile_mid: ['Mali-G715', ANDROID],
    mobile_low: ['Mali-G78', ANDROID_LOW],
  },
};
/** The class a unit test may hand an engine and no renderer gives: a name none of the engines' rules names. */
export const UNKNOWN_CLASS = 'gpu_unnamed';
export const CLASSES = Object.freeze(['desktop_high', 'desktop_igpu', 'tablet_high', 'mobile_mid', 'mobile_low', UNKNOWN_CLASS]);
/** Where no renderer gives a class to a form, the cell hands the class to createFluidGL (`opts.gpuClass`, as the unit tests do) on this renderer. */
const NATURAL = { desk: 'desktop_high', tablet: 'tablet_high', phone: 'mobile_mid' };

function specRows() {
  const rows = {};
  for (const form of ['phone', 'tablet', 'desk']) {
    for (const klass of CLASSES) {
      const can = CAN[form][klass];
      const [renderer, caps] = can || CAN[form][NATURAL[form]];
      rows[`${form}-${klass}`] = {
        klass, form, real: !!can, spec: true,
        ...(can ? null : { dress: { gpuClass: klass } }),
        ...FORMS[form], caps: { ...caps, renderer },
      };
    }
  }
  return rows;
}

/**
 * The rows. `klass`: the fluid engine's class (classifyGpu of the renderer under the fluid's own flags, or the class a
 * cell hands it: `dress`). `form`: phone, tablet or desk, as the fluid's detector tells them. `real`: a class of
 * device that exists; false for a row that only dresses what a unit test dresses. `spec`: one of the eighteen rows of
 * the levers' spec (three forms by five classes and one unknown name); the others are the cases the inventories name
 * beside them (a PowerVR D-Series phone, the three cases where the two detectors part, a masked renderer, a Safari
 * without the parallel compile, a desk at one pixel to a point, a phone on its side, a phone of 120 Hz).
 */
export const DEVICE_ROWS = Object.freeze({
  ...specRows(),
  'phone-powervr': { klass: 'mobile_mid', form: 'phone', real: true, ...FORMS.phone, win: [443, 771], screen: [443, 985], dpr: 2.44, caps: { ...ANDROID, renderer: 'PowerVR D-Series DXT-48-1536', timerQuery: false, compileMs: 25 } },
  // (an iPad with the page in a narrow window: the fluid's detector says a phone, the governor's does not)
  'tablet-split': { klass: 'mobile_mid', form: 'phone', real: true, ...FORMS.tablet, win: [486, 894], screen: [1024, 1366], caps: { ...APPLE_MOBILE, renderer: 'Apple GPU' } },
  // (an iPad with a trackpad: the fluid's detector says no touch and so desktop_high, the governor's says touch)
  'tablet-trackpad': { klass: 'desktop_high', form: 'desk', real: true, ...FORMS.tablet, coarse: false, ua: UA.ipadSafari, win: [1366, 980], screen: [1024, 1366], caps: { ...APPLE_MOBILE, renderer: 'Apple GPU' } },
  // (an iPad whose texture limit is under 16384: the governor's calls it a large tablet by its name, the fluid's cannot)
  'tablet-apple-8k': { klass: 'mobile_mid', form: 'tablet', real: true, ...FORMS.tablet, ua: UA.ipadSafari, win: [1024, 704], screen: [768, 1024], caps: { ...APPLE_MOBILE, renderer: 'Apple GPU', maxTextureSize: 8192 } },
  'desk-masked': { klass: 'desktop_high', form: 'desk', real: true, ...FORMS.desk, win: [1440, 820], screen: [1440, 900], caps: { ...DESKTOP, renderer: '', debugRendererInfo: false } },
  'tablet-safari': { klass: 'tablet_high', form: 'tablet', real: true, ...FORMS.tablet, ua: UA.ipadSafari, win: [1376, 900], screen: [1024, 1366], caps: { ...APPLE_MOBILE, renderer: 'Apple GPU', parallelCompile: false } },
  'desk-1x': { klass: 'desktop_high', form: 'desk', real: true, ...FORMS.desk, ua: UA.win, win: [1920, 969], screen: [1920, 1080], dpr: 1, caps: { ...DESKTOP, renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)' } },
  'phone-wide': { klass: 'mobile_mid', form: 'phone', real: true, ...FORMS.phone, win: [875, 448], screen: [998, 448], dpr: 2.25, caps: { ...ANDROID, renderer: 'Mali-G715' } },
  'phone-120': { klass: 'mobile_mid', form: 'phone', real: true, ...FORMS.phone, ua: UA.iphone, hz: 120, caps: { ...APPLE_MOBILE, renderer: 'Apple GPU' } },
});

/**
 * The class the page's governor gives a row (src/page-governor.js makes it with the Fluid's phone and touch where they
 * are true, and src/governor.js detectGovernorDevice finds the rest; classifyGpu then reads the renderer the card
 * reports), with the levels of its profile: { gpuClass, floor, max, extreme, locked }. A dressed row is classed by its
 * renderer like any other: the governor reads the card, not the class the engine was handed. `touched`: as while a
 * finger is down (noteTouchActive). test/gl-tape.test.js holds this against the governor's own classifyGpu.
 */
export function governorClassOf(row, { touched = false } = {}) {
  const ua = row.ua || '', [sw, sh] = row.screen, [ww, wh] = row.win;
  const ipadOs = /\biPad\b/i.test(ua) || (/Macintosh/i.test(ua) && (row.maxTouchPoints || 0) > 1);
  const minScreen = Math.min(sw, sh), minView = Math.min(ww, wh);
  const isPhone = row.form === 'phone' || minScreen <= 500 || (!!row.coarse && !ipadOs && minView <= 500);
  const touchMade = row.form !== 'desk' || !!row.coarse || isPhone || ipadOs, isTouch = touched || touchMade;
  const maxTex = row.caps.maxTextureSize || 0;
  const highRes = (!isPhone && touchMade && (ipadOs || (minScreen >= 820 && row.dpr >= 2))) || maxTex >= 16384;
  const r = row.caps.debugRendererInfo === false ? 'WebKit WebGL' : (row.caps.renderer || '');
  const P = (gpuClass, floor, max, extreme, locked) => ({ gpuClass, floor, max, extreme, locked });
  if (/Apple M\d/i.test(r)) return P('desktop_high', 0, 0, 0, true);
  if (!isPhone && /Intel.*(?:UHD|HD|Iris)|Mesa Intel|SwiftShader|llvmpipe/i.test(r)) return P('desktop_igpu', 1, 2, 2, false);
  if (!isTouch) return P('desktop_high', 0, 0, 0, true);
  if (/Mali-G78\b|Mali-G7[0-7]\b|Mali-G6\d\b|Mali-G5\d\b|Adreno.* [56]\d\d\b|PowerVR Rogue/i.test(r)) return P('mobile_low', 2, 2, 2, true);
  if (/PowerVR D-Series/i.test(r)) return P('mobile_mid', 1, 2, 2, false);
  if (!isPhone && /^Apple GPU$/i.test(r) && highRes) return P('tablet_high', 0, 1, 2, false);
  return P('mobile_mid', 0, isPhone ? 2 : 1, 2, false);
}

/**
 * The levels a row reaches by itself: from its class's floor to the extreme the governor may go to (src/device-profile.js
 * gpuProfile); a locked class stays at its start. The others only the address's `?tier=` reaches.
 */
export function levelsReached(row) {
  const g = governorClassOf(row);
  if (g.locked) return [g.floor];
  const out = [];
  for (let l = g.floor; l <= g.extreme; l++) out.push(l);
  return out;
}

// ---- views -----------------------------------------------------------------------------------------------------------

/**
 * A view: a surface by its signature and the chart it is drawn in. `kind`: H, E or S. `what`: the kind of surface a
 * decision asks about (a cusp, a funnel, a frieze in its ring, a rosette, a colour symmetry, a wide torus …).
 */
export const VIEWS = Object.freeze({
  'H-disc': { sig: '3333', chart: 'disc', kind: 'H', what: 'hyperbolic, the disc' },
  'H-uhp': { sig: '3333', chart: 'uhp', kind: 'H', what: 'hyperbolic, the half-plane' },
  'H-klein': { sig: '*642', chart: 'klein', kind: 'H', what: 'hyperbolic, Klein' },
  'H-tri-disc': { sig: '*642', chart: 'disc', kind: 'H', what: 'hyperbolic, a small triangle (a narrow piece)' },
  'H-cusp-disc': { sig: '2∞∞', chart: 'disc', kind: 'H', what: 'two cusps, the disc' },
  'H-cusp-uhp': { sig: '∞∞∞', chart: 'uhp', kind: 'H', what: 'three cusps, the half-plane' },
  'H-cusp-klein': { sig: '222∞', chart: 'klein', kind: 'H', what: 'a cusp, Klein' },
  'H-funnel-disc': { sig: 'fff', chart: 'disc', kind: 'H', what: 'funnels, the disc' },
  'H-funnel-uhp': { sig: '22f', chart: 'uhp', kind: 'H', what: 'a funnel, the half-plane' },
  'H-colour-disc': { sig: '*238c', chart: 'disc', kind: 'H', what: 'a colour symmetry, the disc' },
  'H-colour-uhp': { sig: '*238c', chart: 'uhp', kind: 'H', what: 'a colour symmetry, the half-plane' },
  // (pieces whose larger half-width is between 0.8 and 0.88: src/fluid-quality.js sizes a wide hyperbolic piece's grid at 0.88)
  'H-wide-disc': { sig: '2222∞', chart: 'disc', kind: 'H', what: 'a wide piece (half-widths 0.72 and 0.82), the disc' },
  'H-wide-uhp': { sig: '2*∞∞', chart: 'uhp', kind: 'H', what: 'a wide piece (half-widths 0.85 and 0.40), the half-plane' },
  'E-narrow': { sig: '2222', chart: 'plane', kind: 'E', what: 'a wallpaper, a narrow torus' },
  'E-wide': { sig: '*632', chart: 'plane', kind: 'E', what: 'a wallpaper, a wide torus' },
  'E-wide-4s2': { sig: '4*2', chart: 'plane', kind: 'E', what: 'a wallpaper, a wide torus with mirrors' },
  'E-proj': { sig: '2222', chart: 'proj', kind: 'E', what: 'a wallpaper, projected' },
  'E-riemann': { sig: '333', chart: 'riemann', kind: 'E', what: 'a wallpaper on the ball' },
  'E-frieze-ring': { sig: '∞∞', chart: 'ring', kind: 'E', what: 'a frieze in its ring' },
  'E-frieze-plane': { sig: '*∞∞', chart: 'plane', kind: 'E', what: 'a frieze in the plane' },
  'E-rosette-mirrors-riemann': { sig: '*5•', chart: 'riemann', kind: 'E', what: 'a rosette with mirrors on the ball' },
  'E-frieze-22i': { sig: '22∞', chart: 'plane', kind: 'E', what: 'a frieze with half-turns, its strip' },
  'E-rosette': { sig: '*5•', chart: 'plane', kind: 'E', what: 'a rosette with mirrors' },
  'E-rosette-3': { sig: '3•', chart: 'plane', kind: 'E', what: 'a rosette' },
  'E-rosette-riemann': { sig: '3•', chart: 'riemann', kind: 'E', what: 'a rosette on the ball' },
  'S-globe': { sig: '*532', chart: 'globe', kind: 'S', what: 'a sphere on the globe' },
  'S-globe-332': { sig: '332', chart: 'globe', kind: 'S', what: 'a sphere on the globe, no mirrors' },
  'S-stereo': { sig: '2*2', chart: 'stereo', kind: 'S', what: 'a sphere, stereographic' },
  'S-peirce': { sig: '*332', chart: 'peirce', kind: 'S', what: 'a sphere, Peirce' },
  'S-lambert': { sig: '532', chart: 'lambert', kind: 'S', what: 'a sphere, Lambert' },
  'S-projdisc': { sig: '*22', chart: 'projdisc', kind: 'S', what: 'a sphere, the projective disc' },
});

// ---- motions ---------------------------------------------------------------------------------------------------------

/**
 * A motion: segments of beats. A segment: `n` pictures; `v` the picture's speed at its middle in CSS px a second and
 * `dir` its direction (radians); `hand`: 'mouse' (held down), 'touch' (a finger down), 'coast' (let go, after a mouse),
 * 'fling' (let go, after a finger), 'play' (Play, with `rate`), 'paint' (a brush), or none (rest); `zoom`: the factor
 * the zoom is multiplied by over the segment; `late`: every `late`-th picture comes a refresh late; `do`: things done
 * at the segment's first picture ({ tierUp }, { gpuMs, fenceLagMs }, { noteMotion }, { noteRest }, { resize },
 * { tap }), `each`: at every picture ({ slider }, { paint }); `cause`: what a late picture is to the skip meter ('gpu',
 * the default, 'clock' or 'work': tools/lib/tape-governor.mjs); `skip`: the cell's meter makes this segment's pictures
 * late (its `every` and `cause`: a cell's `meter`, 'by:cause:every').
 *
 * The page holds the governor still for 1.5 s after a load (page.js load(): suppressMotionAdaptation(1500)), and so
 * does the tape: what a motion asks of the governor by itself comes after that (level-auto's first rest, the governor's
 * motions).
 */
export const MOTIONS = Object.freeze({
  rest: [{ n: 36 }],
  drag: [{ n: 8 }, { n: 22, v: 520, dir: 0.4, hand: 'mouse' }, { n: 10, v: 240, dir: 0.4, hand: 'coast' }, { n: 16 }],
  'drag-slow': [{ n: 8 }, { n: 26, v: 90, dir: 2.2, hand: 'mouse' }, { n: 14 }],
  finger: [{ n: 8 }, { n: 16, v: 900, dir: -1.2, hand: 'touch' }, { n: 14, v: 1700, dir: -1.2, hand: 'touch' }, { n: 12, v: 700, dir: -1.2, hand: 'fling' }, { n: 18 }],
  'finger-late': [{ n: 8 }, { n: 30, v: 1400, dir: 0.9, hand: 'touch', late: 3 }, { n: 10, v: 500, dir: 0.9, hand: 'fling' }, { n: 14 }],
  play1: [{ n: 6 }, { n: 44, v: 190, dir: 0, hand: 'play', rate: 1 }, { n: 10 }],
  play16: [{ n: 6 }, { n: 44, v: 3040, dir: 0, hand: 'play', rate: 16 }, { n: 10 }],
  zoom: [{ n: 8 }, { n: 30, zoom: 7.2, hand: 'mouse' }, { n: 22 }, { n: 14, v: 300, dir: 1.0, hand: 'mouse' }, { n: 16, zoom: 1 / 7.2, hand: 'mouse' }, { n: 10 }],
  'zoom-finger': [{ n: 8 }, { n: 26, zoom: 5.5, hand: 'touch' }, { n: 18 }, { n: 16, v: 800, dir: 2.6, hand: 'touch' }, { n: 12 }],
  slider: [{ n: 10 }, { n: 28, each: { slider: 0.012 } }, { n: 16 }],
  heat: [{ n: 8 }, { n: 16, v: 420, dir: 0.2, hand: 'mouse' }, { n: 26, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 15.5, fenceLagMs: 22 } }, { n: 44, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 4, fenceLagMs: 0 } }, { n: 8 }],
  'heat-finger': [{ n: 8 }, { n: 20, v: 1100, dir: 1.9, hand: 'touch', do: { gpuMs: 16, fenceLagMs: 24 } }, { n: 40, v: 1100, dir: 1.9, hand: 'touch', do: { gpuMs: 3, fenceLagMs: 0 } }, { n: 10 }],
  'level-down': [{ n: 8 }, { n: 14, v: 600, dir: 0.7, hand: 'mouse' }, { n: 18, v: 600, dir: 0.7, hand: 'mouse', do: { tierUp: 1 } }, { n: 12, do: { tierUp: 1 } }, { n: 12, do: { tierUp: -2 } }, { n: 8 }],
  // (its first rest outlasts the 1.5 s in which the page's governor hears nothing after a load)
  'level-auto': [{ n: 96 }, { n: 20, v: 1300, dir: 0.3, hand: 'touch', do: { noteMotion: true } }, { n: 14 }, { n: 10, do: { noteRest: true } }, { n: 8 }],
  paint: [{ n: 8 }, { n: 22, each: { paint: [0.012, 0.007] }, hand: 'paint' }, { n: 14 }, { n: 4, do: { tap: [0.62, 0.4] } }, { n: 12 }],
  resize: [{ n: 10 }, { n: 12, do: { resize: 0.82 } }, { n: 12, do: { resize: 1 / 0.82 } }, { n: 8 }],
  // (a named family's, not the pairs': the card loses every context in a drag, and gives them back in the next)
  lost: [{ n: 8 }, { n: 14, v: 480, dir: 0.5, hand: 'mouse' }, { n: 10, v: 480, dir: 0.5, hand: 'mouse', do: { lose: true } }, { n: 16, v: 480, dir: 0.5, hand: 'mouse', do: { restore: true } }, { n: 12 }],
  // (the governor's: five seconds of a hand on the picture with the cell's late pictures throughout, so that the window
  // of sample() is all of them once the 1.5 s after the load are past; then a rest)
  govern: [{ n: 300, v: 450, dir: 0.4, hand: 'mouse', skip: true }, { n: 20 }],
  'govern-finger': [{ n: 300, v: 900, dir: -0.8, hand: 'touch', skip: true }, { n: 12, v: 500, dir: -0.8, hand: 'fling' }, { n: 20 }],
  // (a step down, and 22 s of calm after it: sample() steps up only when 20 s have passed since a step down)
  'govern-long': [{ n: 220, v: 450, dir: 0.4, hand: 'mouse', skip: true }, { n: 1340, v: 300, dir: 0.4, hand: 'mouse' }, { n: 20 }],
  // (a hard motion past the load's 1.5 s, then a second still: the page's rest timer fires 680 ms after the last moving
  // frame, while the governor stands above its floor, and noteRest weighs it)
  'govern-rest': [{ n: 100 }, { n: 30, v: 1300, dir: 0.3, hand: 'touch' }, { n: 60 }],
  // (the Fluid's shutter: two late pictures take two of its taps away and double its wait; 480 on time give one back)
  'shutter-long': [{ n: 8 }, { n: 30, v: 600, dir: 0.5, hand: 'mouse' }, { n: 7, v: 600, dir: 0.5, hand: 'mouse', late: 3 }, { n: 520, v: 600, dir: 0.5, hand: 'mouse' }, { n: 10 }],
  // (three late pictures: down at the second, one left over; 500 on time: up, where the late count is set back; then
  // late again: down at the second new late picture, not at the first. The GL tape's second look, G7)
  'shutter-odd': [{ n: 8 }, { n: 30, v: 600, dir: 0.5, hand: 'mouse' }, { n: 10, v: 600, dir: 0.5, hand: 'mouse', late: 3 }, { n: 500, v: 600, dir: 0.5, hand: 'mouse' }, { n: 6, v: 600, dir: 0.5, hand: 'mouse', late: 3 }, { n: 10 }],
  // (the card's heat, reading by reading on each side of the Fluid's latch: on above 13.0 ms or a queue above 14.5, a
  // cool frame below 10.5 ms with a queue below 10.0, off after 30 of them; the timer's readings apart from the queue.
  // A queue one picture deep reads one picture's time: 16.7 ms at 60 Hz, 13.9 at 144 Hz, where it neither turns the
  // latch on nor lets it cool, so it comes once with the latch off and once with it on)
  'heat-ramp': [
    { n: 8 },
    { n: 12, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 12.5, fenceLagMs: 0 } },
    { n: 12, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 13.5 } },
    { n: 12, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 11 } },
    { n: 36, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 10.4 } },
    { n: 12, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 2, fenceLagMs: 20 } },
    { n: 6, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 14.5, fenceLagMs: 0 } },
    { n: 36, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 2, fenceLagMs: 20 } },
    { n: 36, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 2, fenceLagMs: 0 } },
    { n: 12, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 14.5 } },
    { n: 36, v: 420, dir: 0.2, hand: 'mouse', do: { gpuMs: 10.6 } },
    { n: 8, do: { gpuMs: 2 } },
  ],
});
/** The motions of the pair schedule: those it had before the named families' (its rows stay as they were). */
const PAIR_MOTIONS = ['rest', 'drag', 'drag-slow', 'finger', 'finger-late', 'play1', 'play16', 'zoom', 'zoom-finger', 'slider', 'heat', 'heat-finger', 'level-down', 'level-auto', 'paint', 'resize'];
for (const k of PAIR_MOTIONS) if (!MOTIONS[k]) throw new Error('tape-cells: a pair motion with no script: ' + k);

// ---- the pair schedule -----------------------------------------------------------------------------------------------

const KIND_OF_VIEW = (v) => VIEWS[v].kind;

/** The axes of the pair schedule, in the order a cell's id names them. */
export const PAIR_AXES = Object.freeze({
  device: Object.freeze(Object.keys(DEVICE_ROWS)),
  level: Object.freeze([0, 1, 2, 'auto']),
  view: Object.freeze(Object.keys(VIEWS)),
  motion: Object.freeze(PAIR_MOTIONS),
  print: Object.freeze(['jets', 'fluid', 'waves']),
  theme: Object.freeze(['dark', 'light']),
});

/**
 * Whether a row of the axes is a cell that means something: the Ripples (print 'waves') have no pencil; a slider moves
 * a length, and a sphere has none to move; the governor's own moves (level-auto) are heard only when no level is held.
 */
export function allowPair(r) {
  if (r.print === 'waves' && r.motion === 'paint') return false;
  if (r.motion === 'slider' && KIND_OF_VIEW(r.view) === 'S') return false;
  if (r.motion === 'level-auto' && r.level !== 'auto') return false;
  return true;
}

/**
 * Every pair of values of two axes that stands together in some row: a Set of keys `a=x|b=y` (the axes in the order
 * of `axes`). Rows are what `allow` lets stand of the whole product, enumerated.
 */
export function validPairs(axes, allow) {
  const names = Object.keys(axes), out = new Set(), row = {};
  const walk = (i) => {
    if (i === names.length) {
      if (!allow(row)) return;
      for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) out.add(`${names[a]}=${row[names[a]]}|${names[b]}=${row[names[b]]}`);
      return;
    }
    for (const v of axes[names[i]]) { row[names[i]] = v; walk(i + 1); }
  };
  walk(0);
  return out;
}

/** The pairs a list of rows holds, as validPairs() writes them. */
export function pairsOf(rows, axes) {
  const names = Object.keys(axes), out = new Set();
  for (const r of rows) for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) out.add(`${names[a]}=${r[names[a]]}|${names[b]}=${r[names[b]]}`);
  return out;
}

/**
 * A schedule that holds every valid pair: deterministic, the same on every machine. While a valid pair is not held,
 * the pair whose legal rows are fewest is taken (its two axes' values fixed, the other axes walked in full), and of its
 * legal rows the one that holds the most pairs not yet held is added (the first such in the walk's order). Every
 * valid pair has a legal row, so each round holds at least one more pair, and the loop ends with none left out:
 * nothing is dropped unproven.
 */
export function pairSchedule(axes, allow) {
  const names = Object.keys(axes);
  const want = validPairs(axes, allow);
  const key = (a, x, b, y) => `${names[a]}=${x}|${names[b]}=${y}`;
  const rows = [];
  // the order in which pairs are taken: axes with the most values first (their pairs have the fewest rows)
  const size = (a) => axes[names[a]].length;
  const axisPairs = [];
  for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) axisPairs.push([a, b]);
  axisPairs.sort((p, q) => size(q[0]) * size(q[1]) - size(p[0]) * size(p[1]) || p[0] - q[0] || p[1] - q[1]);
  const gainOf = (row) => {
    let g = 0;
    for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) if (want.has(key(a, row[names[a]], b, row[names[b]]))) g++;
    return g;
  };
  for (const [a, b] of axisPairs) {
    for (const x of axes[names[a]]) {
      for (const y of axes[names[b]]) {
        if (!want.has(key(a, x, b, y))) continue;
        // walk the legal rows that hold (x, y), keep the best
        let best = null, bestGain = -1;
        const row = { [names[a]]: x, [names[b]]: y };
        const rest = names.filter((_, i) => i !== a && i !== b);
        const walk = (i) => {
          if (i === rest.length) {
            if (!allow(row)) return;
            const g = gainOf(row);
            if (g > bestGain) { bestGain = g; best = { ...row }; }
            return;
          }
          for (const v of axes[rest[i]]) { row[rest[i]] = v; walk(i + 1); }
        };
        walk(0);
        if (!best) throw new Error(`tape-cells: the pair ${key(a, x, b, y)} is valid and no legal row holds it (cannot be)`);
        const ordered = {};
        for (const n of names) ordered[n] = best[n];
        rows.push(ordered);
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) want.delete(key(i, ordered[names[i]], j, ordered[names[j]]));
      }
    }
  }
  if (want.size) throw new Error(`tape-cells: ${want.size} valid pairs left out of the schedule (cannot be)`);
  return rows;
}

// ---- cells -----------------------------------------------------------------------------------------------------------

// (a part added at the end is empty for the cells before it, and an id loses its empty parts at the end: their ids stay)
const idOf = (c) => [c.engine, c.device, 'L' + c.level, c.view, c.size ? c.size.join('x') : 'win', c.motion, c.print || '-', c.theme === 'light' ? 'light' : '', c.opt || '', c.q || '', c.caps ? Object.entries(c.caps).map(([k, v]) => k + '=' + (Array.isArray(v) ? v.join('+') : v)).join(',') : '', c.noWebGL2 ? 'nogl2' : '', c.zoom && c.zoom !== 1 ? 'z' + c.zoom : '', c.tc || '', c.meter ? 'meter=' + c.meter : '', c.hz ? c.hz + 'Hz' : '']
  .join('/').replace(/\/+$/, '');

/** A cell's meter, 'by:cause:every' (tools/lib/tape-governor.mjs): what the meter is by, what a late picture is, how often. */
export function parseMeter(spec) {
  const [by, cause, every] = String(spec).split(':');
  const n = Number(every);
  if (!['shown', 'handover', 'clock'].includes(by) || !['gpu', 'clock', 'work'].includes(cause) || !(Number.isInteger(n) && n >= 2)) throw new Error('tape-cells: a meter is by:cause:every (shown|handover|clock, gpu|clock|work, 2 or more), not ' + spec);
  return { by, cause, every: n };
}

/** A cell with its device row and view written out, as a player needs it. */
export function resolveCell(cell) {
  const row = DEVICE_ROWS[cell.device];
  if (!row) throw new Error('tape-cells: no such device row: ' + cell.device);
  const view = VIEWS[cell.view];
  if (!view) throw new Error('tape-cells: no such view: ' + cell.view);
  const motion = MOTIONS[cell.motion];
  if (!motion) throw new Error('tape-cells: no such motion: ' + cell.motion);
  const dev = { ...row, ...(cell.hz ? { hz: cell.hz } : null), caps: { ...row.caps, ...(cell.caps || {}) } };
  const meter = cell.meter ? parseMeter(cell.meter) : null;
  if (meter && !motion.some((s) => s.skip)) throw new Error(`tape-cells: the cell has a meter and its motion ${cell.motion} no segment for it`);
  const script = meter ? motion.map((s) => (s.skip ? { ...s, late: meter.every, cause: meter.cause } : s)) : motion;
  return { ...cell, id: cell.id || idOf(cell), dev, viewSpec: view, script, meterBy: meter ? meter.by : meterByOf(dev) };
}

/** A picture of `px` device pixels in all, wide as 16 to 10, in CSS pixels on a row. */
const pictureOfArea = (row, px) => {
  const w = Math.sqrt(px * 1.6), h = w / 1.6;
  return [Math.round(w / row.dpr), Math.round(h / row.dpr)];
};
const pictureOfSides = (row, w, h) => [Math.round(w / row.dpr), Math.round(h / row.dpr)];
/**
 * A picture of exactly `px` device pixels in all, in whole CSS pixels at the row's pixel ratio, its sides as near 16 to
 * 10 as whole sides come: [w, h], or null where no whole sides give it (a ratio of 3, and an area that 9 does not
 * divide). The fluid's engines take the picture's area as round(W * dpr) * round(H * dpr) at level 0.
 */
export function pictureAtArea(row, px) {
  const n = Math.round(px), r2 = row.dpr * row.dpr;
  if (!Number.isInteger(row.dpr) || n % r2) return null;
  const css = n / r2;
  let best = null;
  for (let h = 100; h * h <= css; h++) {
    if (css % h) continue;
    const w = css / h, off = Math.abs(Math.log(w / h / 1.6));
    if (!best || off < best.off) best = { w, h, off };
  }
  return best ? [best.w, best.h] : null;
}

/** Megapixels of a target the fluid family compares with (src/fluid-gl.js, fluid-gl-render.js, fluid-gl-step.js, fluid-bloom-gl.js, fluid-sphere-gl.js; the render-area caps of fluid-gl-programs.js). */
export const AREA_THRESHOLDS = Object.freeze([0.6, 1.0, 1.2, 1.35, 1.45, 1.65, 1.8, 1.85, 2.0, 2.2, 3.2, 3.25, 6.0, 12.0]);
/** Sides of a canvas the fluid family compares with (src/fluid-gl.js: 900, 950, 1000, 1200 by 1000, 1800, 2500 by 1900; fluid-sphere-gl.js: 900). */
export const SIDE_PICTURES = Object.freeze([[900, 900], [950, 950], [1000, 1000], [1200, 1200], [1800, 1800], [1900, 1900], [2500, 2500], [1200, 1000], [2500, 1900]]);

function fluidCells() {
  const cells = [];
  const add = (c, why) => cells.push({ engine: 'fluid', level: 0, motion: 'rest', print: 'jets', theme: 'dark', ...c, why });

  // pairs (the quick set takes one cell of each device row, each on a view the quick set has not had yet)
  const schedule = pairSchedule(PAIR_AXES, allowPair);
  const quickAt = new Set(), viewsTaken = new Set();
  for (const device of PAIR_AXES.device) {
    const mine = schedule.map((r, i) => [r, i]).filter(([r]) => r.device === device);
    const pick = mine.find(([r]) => !viewsTaken.has(r.view)) || mine[0];
    if (pick) { quickAt.add(pick[1]); viewsTaken.add(pick[0].view); }
  }
  schedule.forEach((r, i) => add({ ...r, ...(quickAt.has(i) ? { quick: true } : null) }, 'pairs: every pair of device row, level, view, motion, print and theme'));

  // thresholds: a picture just under each and just over, on three rows, on the views those decisions read
  const tRows = [['desk-desktop_high', 'drag'], ['tablet-tablet_high', 'finger'], ['phone-mobile_mid', 'finger']];
  let first = true;
  for (const T of AREA_THRESHOLDS) {
    for (const [side, f] of [['under', 0.96], ['over', 1.04]]) {
      for (const [device, motion] of tRows) {
        for (const view of ['H-uhp', 'S-globe', 'E-frieze-ring']) {
          add({ device, view, motion, size: pictureOfArea(DEVICE_ROWS[device], T * 1e6 * f), ...(first ? { quick: true } : null) }, `threshold: a target of ${T} Mpx, ${side}`);
          first = false;
        }
      }
    }
  }
  for (const [w, h] of SIDE_PICTURES) {
    for (const [side, d] of [['under', -24], ['over', 24]]) {
      for (const [device, motion] of tRows) {
        for (const view of ['H-uhp', 'H-disc', 'E-frieze-ring']) {
          add({ device, view, motion, size: pictureOfSides(DEVICE_ROWS[device], w + d, h + d) }, `threshold: a canvas of ${w} by ${h}, ${side}`);
        }
      }
    }
  }

  // flags off their defaults, on views and motions that reach them
  const FLAG_CELLS = [
    ['perf.governor:0', ['H-disc', 'S-globe', 'E-wide'], ['drag', 'finger', 'heat']],
    ['fluid.batchSplat:0', ['H-disc', 'H-cusp-uhp', 'E-wide'], ['rest', 'paint']],
    ['fluid.fusePasses:0', ['H-disc', 'S-globe', 'E-narrow', 'H-cusp-disc'], ['rest', 'drag']],
    ['fluid.fastShutter:0', ['H-uhp', 'H-disc'], ['finger', 'drag']],
    ['fluid.motionSurrogate:0', ['H-disc', 'S-globe', 'E-wide'], ['finger', 'play16']],
    ['fluid.swipeSurrogate:0', ['H-disc', 'H-cusp-uhp'], ['finger', 'drag']],
    ['fluid.lazyCusp:0', ['H-cusp-disc', 'H-cusp-uhp'], ['drag', 'rest']],
    ['fluid.bloom:0', ['H-disc', 'S-globe', 'E-rosette'], ['rest', 'drag']],
    ['fluid.inkTiles:0', ['H-disc', 'E-wide'], ['rest', 'paint']],
    ['fluid.hypZoom:0', ['H-disc', 'H-uhp'], ['zoom']],
    ['fluid.sphereZoom:0', ['S-globe'], ['zoom']],
    ['fluid.sphereMrt:0', ['S-globe', 'S-stereo'], ['rest', 'drag']],
    ['fluid.sphereDyeMrt:1', ['S-globe'], ['rest']],
    ['fluid.sphereDyeMrt:3', ['S-globe'], ['rest']],
    ['fluid.sphereDyeMrt:6', ['S-globe'], ['rest']],
    ['fluid.deferSliderDomain:0', ['H-disc', 'E-narrow'], ['slider']],
    ['fluid.sliderDomainSlack:0', ['H-disc', 'E-narrow'], ['slider']],
    ['fluid.coalescePaint:0', ['H-disc'], ['paint']],
    ['pen.ink:0.5', ['H-disc'], ['paint']],
    ['peirce.lut:0', ['S-peirce'], ['rest', 'drag']],
  ];
  first = true;
  for (const [opt, views, motions] of FLAG_CELLS) {
    for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid']) {
      for (const view of views) for (const motion of motions) { add({ device, view, motion, opt, ...(first ? { quick: true } : null) }, `flag: ${opt}`); first = false; }
    }
  }

  // knobs forced off their defaults
  const KNOB_CELLS = [
    'fluid.pressureIters:4', 'fluid.pressureIters:10', 'fluid.dyeAdvect:semilag', 'fluid.displayFilter:bilinear',
    'fluid.shutterTaps:0', 'fluid.shutterTaps:2', 'fluid.shutterTaps:4', 'fluid.shutterTaps:6', 'fluid.stepRate:2',
    'fluid.drsScale:0.5', 'fluid.drsScale:0.75', 'fluid.cuspCadence:half', 'fluid.cuspCadence:zoom', 'fluid.cuspCadence:off',
  ];
  first = true;
  for (const q of KNOB_CELLS) {
    for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid']) {
      for (const [view, motion] of [['H-cusp-disc', 'drag'], ['S-globe', 'finger'], ['E-wide', 'zoom']]) {
        add({ device, view, motion, q, ...(first ? { quick: true } : null) }, `knob: ${q}`); first = false;
      }
    }
  }

  // what the card offers, taken away
  const CARD_CELLS = [
    [{ colorBufferFloat: false }, 'no float targets (EXT_color_buffer_float)'],
    [{ colorBufferFloat: false, colorBufferHalfFloat: false }, 'no float targets of any width'],
    [{ floatLinear: false }, 'no filtering of float textures'],
    [{ parallelCompile: false }, 'no parallel compile'],
    [{ compileMs: 400 }, 'a compile that takes long'],
    [{ timerQuery: false }, 'no timer query'],
    [{ debugRendererInfo: false, renderer: '' }, 'no renderer name'],
    [{ maxDrawBuffers: 4, maxColorAttachments: 4 }, 'four draw buffers'],
    [{ maxDrawBuffers: 1, maxColorAttachments: 1 }, 'one draw buffer'],
    [{ maxTileBytes: 64 }, 'the tile memory of Apple7 (64 bytes a pixel)'],
    [{ maxTextureSize: 4096 }, 'a texture limit of 4096'],
    [{ incompleteFormats: ['RGBA16F'] }, 'a card that refuses RGBA16F targets'],
    [{ incompleteFormats: ['R16F', 'RG16F'] }, 'a card that refuses R16F and RG16F targets'],
    [{ anisotropy: 0 }, 'no anisotropic filtering'],
  ];
  first = true;
  for (const [caps, what] of CARD_CELLS) {
    for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid']) {
      for (const [view, motion] of [['H-disc', 'drag'], ['S-globe', 'finger'], ['E-rosette', 'zoom'], ['H-cusp-uhp', 'rest']]) {
        add({ device, view, motion, caps, ...(first ? { quick: true } : null) }, `card: ${what}`); first = false;
      }
    }
  }
  for (const device of ['desk-desktop_high', 'phone-mobile_mid']) {
    for (const view of ['H-disc', 'S-globe']) add({ device, view, motion: 'drag', noWebGL2: true, ...(device === 'desk-desktop_high' && view === 'H-disc' ? { quick: true } : null) }, 'card: no WebGL2 at all');
  }

  // a picture held at a zoom on each side of the windows' thresholds (1.25, 1.38, 1.48, 1.75, 2.0 and their
  // neighbours in src/fluid-gl-render.js, fluid-hyp-zoom-gl.js, fluid-sphere-zoom-gl.js), standing and sliding slowly
  first = true;
  for (const zoom of [1.2, 1.3, 1.42, 1.55, 1.8, 2.2, 3.0]) {
    for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid']) {
      for (const view of ['H-disc', 'H-uhp', 'S-globe', 'E-wide', 'E-frieze-ring']) {
        add({ device, view, motion: 'rest', zoom, ...(first ? { quick: true } : null) }, `zoom: held at ${zoom}`); first = false;
        if (zoom === 1.3 || zoom === 2.2) add({ device, view, motion: 'drag-slow', zoom }, `zoom: held at ${zoom}, sliding`);
      }
    }
  }
  for (const device of ['desk-desktop_high', 'phone-mobile_mid']) for (const print of ['jets', 'fluid']) add({ device, view: 'S-globe', motion: 'paint', zoom: 3.0, print }, 'zoom: a brush on the globe, zoomed in');

  // the sizes of a tablet's picture on the half-plane, with cusps and without: where its grids' pixels per texel and
  // the low blur by area turn (src/fluid-gl-render.js: the cusp window's 1.95, the half-plane's 2.2 Mpx)
  for (const device of ['tablet-tablet_high', 'tablet-mobile_mid']) {
    for (const mpx of [0.8, 1.1, 1.4, 1.7, 2.0, 2.3, 2.45, 2.55, 2.8, 3.1]) {
      const size = pictureOfArea(DEVICE_ROWS[device], mpx * 1e6);
      add({ device, view: 'H-cusp-uhp', motion: 'rest', size }, `sweep: a tablet's half-plane with cusps at ${mpx} Mpx`);
      for (const motion of ['drag', 'drag-slow', 'finger']) add({ device, view: 'H-uhp', motion, size }, `sweep: a tablet's half-plane at ${mpx} Mpx`);
    }
  }

  // every triple of form, level and chart (pairs hold no triple, and the census's rules join these three:
  // src/plan-fluid-render.js phoneKleinTier2 is a phone, level 2 and Klein), on a row of each form, under a hand
  const CHART_VIEWS = ['H-disc', 'H-uhp', 'H-klein', 'E-wide', 'E-proj', 'E-riemann', 'E-frieze-ring', 'E-rosette-mirrors-riemann', 'S-globe', 'S-stereo', 'S-peirce', 'S-lambert', 'S-projdisc'];
  first = true;
  for (const [device, motion] of [['phone-mobile_mid', 'finger'], ['tablet-tablet_high', 'finger'], ['desk-desktop_high', 'drag']]) {
    for (const level of [0, 1, 2]) {
      for (const view of CHART_VIEWS) { add({ device, level, view, motion, ...(first ? { quick: true } : null) }, 'triples: every form, level and chart together'); first = false; }
    }
  }

  // a lost context, and its return, on the views whose parts are made anew (zoom windows, cusps, the sphere's faces)
  first = true;
  for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid', 'phone-mobile_low']) {
    for (const view of ['H-disc', 'H-cusp-uhp', 'S-globe', 'E-wide', 'E-rosette']) {
      for (const print of ['jets', 'fluid']) { add({ device, view, motion: 'lost', print, ...(first ? { quick: true } : null) }, 'lost: every context lost in a drag, and restored'); first = false; }
    }
  }

  // the governor left to itself under a scripted skip meter (tools/lib/tape-governor.mjs; the review's F1): every row
  // whose class moves, and two locked ones, meet every script of late pictures, on each side of sample()'s rates (0.06
  // by the screen's word, by a desk's card or by the clock; 0.15 by the handover; 0.18 the extreme), on views with a
  // hard motion (the half-plane, Klein) and without, with each print. A row of a fine pointer drags with the mouse; the
  // others, and the desk that is touched (noteTouchActive), with a finger.
  const GOV_AXES = {
    device: ['phone-mobile_mid', 'tablet-tablet_high', 'tablet-mobile_mid', 'desk-desktop_igpu', 'tablet-desktop_igpu', 'phone-powervr', 'desk-1x', 'phone-mobile_low', 'desk-desktop_high'],
    meter: ['shown:gpu:20', 'shown:gpu:15', 'shown:gpu:6', 'shown:gpu:5', 'shown:work:5', 'shown:clock:5', 'handover:work:20', 'handover:work:15', 'handover:work:8', 'handover:work:6', 'handover:work:5', 'handover:clock:6', 'clock:clock:20', 'clock:clock:15', 'clock:work:5'],
    view: ['H-uhp', 'E-wide', 'H-klein', 'S-globe'],
    print: ['jets', 'fluid', 'waves'],
  };
  const govMotion = (d) => (DEVICE_ROWS[d].coarse || d === 'desk-1x' ? 'govern-finger' : 'govern');
  first = true;
  for (const r of pairSchedule(GOV_AXES, () => true)) {
    add({ ...r, level: 'auto', motion: govMotion(r.device), ...(first ? { quick: true } : null) }, 'governor: the governor by itself under a scripted skip meter'); first = false;
  }
  // (one step down and 22 s of calm, where sample() steps back up; on the phone two steps down latch it, and it stays)
  for (const [device, meter, view] of [
    ['tablet-tablet_high', 'shown:gpu:8', 'E-wide'], ['tablet-mobile_mid', 'shown:gpu:8', 'E-wide'], ['desk-desktop_igpu', 'shown:gpu:8', 'E-wide'],
    ['phone-mobile_mid', 'shown:gpu:8', 'E-wide'], ['tablet-tablet_high', 'handover:work:6', 'H-uhp'], ['phone-powervr', 'shown:gpu:8', 'H-uhp'],
  ]) add({ device, level: 'auto', view, motion: 'govern-long', meter }, 'governor: a step down, and the calm after it');
  // (a hard motion, which the governor anticipates on a touch row, and a second still after it, when the page's rest
  // timer calls noteRest: on the page it refuses, 680 ms being under its 4,000)
  for (const device of ['phone-mobile_mid', 'tablet-tablet_high', 'tablet-mobile_mid']) {
    for (const view of ['H-uhp', 'H-klein']) for (const print of ['jets', 'fluid']) add({ device, level: 'auto', view, motion: 'govern-rest', print }, 'governor: a hard motion, and a second still after it');
  }

  // the card's heat by readings on each side of the Fluid's latch (the review's r01: no reading lay between 4 and 15.5
  // ms), on a row with a timer query, one without (tablet_high: only the queue speaks there), the M1 iPad's class, and a
  // desk of 144 Hz, where a queue one picture deep reads 13.9 ms (between the latch's 10.0 and 14.5; 16.7 ms at 60 Hz)
  first = true;
  for (const [device, hz] of [['desk-desktop_high', 0], ['tablet-tablet_high', 0], ['tablet-desktop_high', 0], ['desk-desktop_high', 144]]) {
    for (const view of ['H-disc', 'H-uhp', 'S-globe', 'E-wide', 'H-cusp-disc']) {
      for (const print of ['jets', 'fluid']) { add({ device, view, motion: 'heat-ramp', print, ...(hz ? { hz } : null), ...(first ? { quick: true } : null) }, 'heat-ramp: the card\'s readings on each side of the heat latch'); first = false; }
    }
  }

  // the Fluid's shutter: its taps down after two late pictures, and up after 480 on time (the review's F12; no motion
  // was longer than 102 pictures)
  first = true;
  for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid']) {
    for (const view of ['H-uhp', 'E-wide']) for (const print of ['jets', 'fluid']) { add({ device, view, motion: 'shutter-long', print, ...(first ? { quick: true } : null) }, 'shutter: its taps down after late pictures, and up after calm ones'); first = false; }
  }
  for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid']) {
    for (const view of ['H-uhp', 'E-wide']) for (const print of ['jets', 'fluid']) add({ device, view, motion: 'shutter-odd', print }, 'shutter: a late picture left over at a step down, then up, then late again (the late count set back at the step up)');
  }

  // Play at a held zoom, where the windows' rules under Play are read (the review's r03b: the zoom family held a zoom
  // only at rest and in a slow drag)
  first = true;
  for (const zoom of [1.55, 2.2]) {
    for (const motion of ['play1', 'play16']) {
      for (const device of ['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid']) {
        for (const view of ['S-globe', 'H-disc', 'E-wide']) { add({ device, view, motion, zoom, ...(first ? { quick: true } : null) }, `zoom-play: Play at a zoom held at ${zoom}`); first = false; }
      }
    }
  }

  // the areas again on the touch rows that are no phone and not tablet_high (the review's r05: the bloom's single mip
  // above 2.0 Mpx decides there; on tablet_high isFastBloom asks for one mip first)
  for (const T of AREA_THRESHOLDS) {
    for (const [side, f] of [['under', 0.96], ['over', 1.04]]) {
      for (const device of ['tablet-desktop_high', 'tablet-mobile_mid']) {
        for (const view of ['H-uhp', 'S-globe', 'E-frieze-ring']) add({ device, view, motion: 'finger', size: pictureOfArea(DEVICE_ROWS[device], T * 1e6 * f) }, `threshold: a target of ${T} Mpx, ${side}, on a touch row that is no phone and not tablet_high`);
      }
    }
  }

  // every row at each level its class reaches by itself, on every chart, with the Jets and the Fluid (the review's F3:
  // most rows met their own levels in one cell each). A pair schedule of the row at its level, the chart and the print
  // holds every row, level and chart together, and each print with each.
  const LEVEL_AXES = { at: [], view: CHART_VIEWS, print: ['jets', 'fluid'] };
  for (const device of Object.keys(DEVICE_ROWS)) for (const level of levelsReached(DEVICE_ROWS[device])) LEVEL_AXES.at.push(`${device}@${level}`);
  first = true;
  for (const r of pairSchedule(LEVEL_AXES, () => true)) {
    const [device, lv] = r.at.split('@');
    add({ device, level: Number(lv), view: r.view, print: r.print, motion: DEVICE_ROWS[device].coarse ? 'finger' : 'drag', ...(first ? { quick: true } : null) }, 'levels: every row at each level its class reaches, on every chart'); first = false;
  }

  // a target of exactly each area the fluid family compares with, on the rows and the views of the threshold family,
  // where whole CSS pixels at the row's pixel ratio give it: a comparison's own value, where a `>` written `>=` parts
  // (the GL tape's second look, G6: no cell sat on one, and such a spoiling lived in every cell)
  first = true;
  for (const T of AREA_THRESHOLDS) {
    for (const [device, motion] of [...tRows, ['tablet-desktop_high', 'finger'], ['tablet-mobile_mid', 'finger']]) {
      const size = pictureAtArea(DEVICE_ROWS[device], T * 1e6);
      if (!size) continue;
      for (const view of ['H-uhp', 'S-globe', 'E-frieze-ring']) { add({ device, view, motion, size, ...(first ? { quick: true } : null) }, `edge: a target of exactly ${T} Mpx`); first = false; }
    }
  }
  return cells;
}

/**
 * The Clocks and the Scrolls (src/clocks-view.js, engine `clocks`): every pair of five device rows (the census finds
 * no question of the device in the view; the rows vary the form, the pixel ratio and the refresh), the views, six
 * motions, the two prints and the theme.
 */
export const CLOCKS_AXES = Object.freeze({
  device: Object.freeze(['desk-desktop_high', 'tablet-tablet_high', 'phone-mobile_mid', 'desk-1x', 'phone-120']),
  view: Object.freeze(Object.keys(VIEWS)),
  motion: Object.freeze(['rest', 'drag', 'finger', 'play1', 'play16', 'zoom']),
  print: Object.freeze(['clocks', 'scrolls']),
  theme: Object.freeze(['dark', 'light']),
});
export const allowClocks = () => true;

function clocksCells() {
  const cells = [];
  const schedule = pairSchedule(CLOCKS_AXES, allowClocks);
  // (the quick set: one cell of each device row, on a sphere, the ball, the half-plane, a wallpaper and a frieze)
  const want = ['S-globe', 'E-riemann', 'H-uhp', 'E-wide', 'E-frieze-ring'];
  const quickAt = new Set();
  CLOCKS_AXES.device.forEach((device, i) => {
    const at = schedule.findIndex((r) => r.device === device && r.view === want[i] && r.motion !== 'rest');
    quickAt.add(at >= 0 ? at : schedule.findIndex((r) => r.device === device));
  });
  schedule.forEach((r, i) => cells.push({ engine: 'clocks', level: 0, ...r, ...(quickAt.has(i) ? { quick: true } : null), why: 'clocks pairs: every pair of device row, view, motion, print and theme' }));
  // (the governor by itself under the Clocks and the Scrolls, which are not the Fluid's: sample() and noteMotion hold
  // them under the class's ceiling for other prints, nonFluidMaxTier; extreme rates on a tablet and a PowerVR phone)
  for (const [device, meter] of [['tablet-tablet_high', 'handover:work:5'], ['phone-powervr', 'shown:gpu:6'], ['phone-mobile_mid', 'shown:gpu:5'], ['tablet-mobile_mid', 'shown:gpu:15']]) {
    for (const view of ['H-uhp', 'E-wide']) {
      for (const print of ['clocks', 'scrolls']) cells.push({ engine: 'clocks', level: 'auto', device, view, motion: DEVICE_ROWS[device].coarse ? 'govern-finger' : 'govern', print, theme: 'dark', meter, why: 'clocks governor: the governor by itself under a scripted skip meter' });
    }
  }
  return cells;
}

let CELLS = null;
/** Every cell, in a fixed order, each with its id, why it is there, and (at a level held) whether its class reaches it. */
export function allCells() {
  if (CELLS) return CELLS;
  const seen = new Map();
  for (const c of [...fluidCells(), ...clocksCells()]) {
    const r = { ...c, id: idOf(c) };
    if (typeof r.level === 'number') r.reach = levelsReached(resolveCell(r).dev).includes(r.level) ? 'own' : 'held only';
    if (!seen.has(r.id)) seen.set(r.id, r);
  }
  CELLS = [...seen.values()];
  return CELLS;
}

/** The cells a command line names: `all`, `quick`, `why:<a family>` (the start of why a cell is there: `why:triples`), a part of an id, or `/a regular expression/`. */
export function pickCells(spec = 'all', engine = null) {
  let list = allCells();
  if (engine) { const want = String(engine).split(','); list = list.filter((c) => want.includes(c.engine)); }
  if (!spec || spec === 'all') return list;
  const out = [];
  for (const part of String(spec).split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^\/(.*)\/$/.exec(part);
    const some = part === 'quick' ? list.filter((c) => c.quick)
      : part.startsWith('why:') ? list.filter((c) => c.why.startsWith(part.slice(4)))
      : m ? list.filter((c) => new RegExp(m[1]).test(c.id)) : list.filter((c) => c.id === part || c.id.includes(part));
    for (const c of some) if (!out.includes(c)) out.push(c);
  }
  return out;
}
