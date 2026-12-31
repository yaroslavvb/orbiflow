// device-profile.js — what device this is, said in one module.
//
// His words, Sun 13 Dec 2026: "The 706 places to decide how to draw frame is too much. It needs to be centralized, and
// the contexting needs to be reduced significantly." This module is the device's part of that (the board's request
// p-2aaa7589-1213-1046-r7, its second step: "one device profile, made once and handed to all"). It reads the browser
// and the graphics card and says what it found: two flags, the card's class, and with the class the tiers its governor
// may move between (classifyGpu's profile carries them, as it did in src/governor.js: where a class starts, its floor,
// its two ceilings, whether it is locked). Nothing else about a frame is decided here: no size and no count.
//
// WHAT IS HERE
//   detectDevice()                  the fluid's detector, as src/fluid-gl-programs.js had it
//   detectGovernorDevice(win, gl)   the governor's and the Surface's, as src/governor.js had it
//   readGlRenderer, readMaxTexSize, classifyGpu, POWERVR_D_RE     as those two modules had them
//   deviceProfile({ win, gl, renderer })   one frozen record of all of it, for the modules that move onto it
//   deviceView(flags, gpuClass), withClass(view, gpuClass)   the view an engine holds: its two flags under one class
//                                   name, the same object every time it is asked for (step 0 of the levers' wave)
//   DEVICE_ROWS, DETECTORS_PART     every such view a plan is proven over, and the three pairs the detectors part in
// The first three lines compute what they computed, line for line: only the four lines of the detectors that name the
// window and the screen take them as arguments now. The two modules give them out under the names they had, so every
// import stands. Nothing asks deviceProfile yet: the engines move onto it a module at a time, each move proven by
// frames. test/device-profile.test.js holds every function here to its copy of that day, over a matrix.
//
// TWO DETECTORS, AND WHERE THEY PART. Each is kept as it was. Making them one changes what some device draws, and is a
// later change with frames to prove it.
//   The fluid's reads the pointer, the screen and the window, and never the browser's name. It reads the globals only.
//   The governor's also knows an iPad by its name: "iPad", or a Mac's name with more than one touch point. It takes
//   the window it is handed (the screen is the global one all the same) and the texture limit of the GL it is handed,
//   and says two things more: that limit, and whether this is a large tablet (`highResTablet`).
// On a phone, on a laptop and on an iPad under a finger with the page over the whole screen they say the same. They
// part in three cases, and the test pins each:
//   1. An iPad with the page in a window of 500 px or less (Slide Over, a third of Split View, a narrow frame). The
//      fluid's says a phone; the governor's says no phone. With "Apple GPU": mobile_mid there, tablet_high here.
//   2. An iPad whose pointer is fine (a trackpad or a mouse is attached: the case of test/governor.test.js, S17). The
//      fluid's says no touch, and the class made from that is desktop_high: the fluid draws as on a desk. The
//      governor's says touch: tablet_high.
//   3. A touch device that is no phone, named "Apple GPU", whose texture limit is unknown or under 16384. To the
//      governor's it is a large tablet by its name or by its screen (820 px and 2 px to a point): tablet_high. The
//      fluid's class has the limit alone to go by: mobile_mid.
// And one more of form: the fluid's hands on what `matches` gave it, the governor's makes a boolean of it.
// (The page hands the governor the fluid's "phone" and "touch" where they are true, and the governor asks its own
// detector for the rest: createGovernor, and src/page-governor.js. That mix is the governor's own and stays there.)
//
// WHEN EACH ENGINE ASKS, AND OF WHAT. A named form below says what an engine's spelling says only of a view whose
// flags and class are that engine's own: read at the moment it reads them today, of the window and of the GL context
// it asks today. Nothing in this module makes that so, and the record of deviceProfile() is of one moment and one
// context. A view made at another moment or of another context is another device:
//   The fluid (src/fluid-gl.js) asks its detector once, when the engine is made, and never again: a window made
//   narrower than 500 px later leaves it what it was. It classifies of its own GL context ("high-performance") when
//   that context is made, and again when it comes back. Until then it holds two names that no context gave: the class
//   it goes by is the one handed to it at its making, or else mobile_mid for touch and desktop_high for none; the
//   class "of the context" is desktop_high. A class handed to it at its making stays (the context's own is still
//   read, under the second name), and a render or a step may name a class of its own for that one call: tests do.
//   The Surface (src/gl3.js) asks the governor's detector when it is made, of its own context, and says desktop_high
//   where it has no context (the record says mobile_mid for a touch device there).
//   The governor (createGovernor, src/governor.js) is handed the fluid's two flags where they are true, asks its
//   own detector for the rest, and classifies again when a context comes late and while a touch lasts.
//   src/disc.js asks, by the fluid's rule written out again, at every draw of the globe.
//   The page's meter (src/meter-probes.js) asks the fluid's detector once, when it is made: how many pictures in a row it looks at.
// So step 0 of the levers' wave hands no engine the record. Each engine makes its views itself (deviceView, below),
// from the flags and the class names it holds, at the moment it holds them: in the fluid three names, which stay three.
//
// THE FORMS THE ENGINES SPELL OUT. Counted at df5c945 (Sun 13 Dec 2026) by parsing every module of src/. A place is a
// run of questions about the device (the phone flag, the touch flag, a class set against one of its five names) joined
// by && and ||; the detectors and the classifier themselves are left out, and so is a flag that is only handed on.
// 201 places in 21 modules, of 287 single questions; 177 of the places are in the thirteen src/fluid-*.js. (The
// report's 473 "by device" is a search, which counts more than these.) `C` is the class under any of its names:
// gpuClass, glGpuClass, gpuClassNow, gpuClassS, stage3GpuClass.
//
//   in a view of the record   as the engines write it                                                         places
//   -----------------------   ---------------------------------------------------------------------------     ------
//   isPhone                   isPhone 89 · !isPhone 7                                                             96
//   isTouch                   isTouch 18 · isPhone || isTouch 8, which says no more: a phone is a touch
//                             device to both detectors · isTouch || isPhone || C === 'tablet_high' ||
//                             C === 'mobile_mid' || C === 'mobile_low' 1, no more either: those classes are
//                             given to touch devices alone                                                        27
//   desktop                   !isPhone && !isTouch 3 · !(isPhone || isTouch) 1 · !isTouch 1                         5
//   tablet                    !isPhone && isTouch 6 · !isPhone && (C === 'tablet_high' || isTouch) 7 ·
//                             C === 'tablet_high' || (!isPhone && isTouch) 2. The class adds nothing while it is
//                             made from the same two flags: tablet_high is given to touch and no phone alone      15
//   desktopHighNoTouch        !isPhone && !isTouch && C === 'desktop_high' 6 · !isTouch && C === 'desktop_high' 2     8
//   highClass                 C === 'desktop_high' || C === 'tablet_high' 1 · not it, written as
//                             C === 'desktop_igpu' || C === 'mobile_mid' || C === 'mobile_low' 4                   5
//   highClassNotPhone         !isPhone && (C === 'desktop_high' || C === 'tablet_high') 2 · not it, three ways:
//                             (C !== 'desktop_high' && C !== 'tablet_high') || isPhone, and isPhone || the
//                             other three classes in two orders 3                                                  5
//   mobileLow                 C === 'mobile_low' 6 · gpuClass === 'mobile_low' || glGpuClass === 'mobile_low' 2 ·
//                             not it 2 (once for both names)                                                      10
//   gpuClass, one name        'desktop_high' 12, not it 2 (once as the other four names) · 'tablet_high' 10 (3
//                             with a !isPhone that adds nothing), not it 1 · 'desktop_igpu' 2 · 'mobile_mid' 1    28
//   (the governor's own)      C === 'mobile_mid' || C === 'desktop_igpu' 1 · isPhone || C === 'desktop_igpu' 1     2
//                                                                                                                ---
//                                                                                                                201
//   formFactor                isPhone ? … : (isTouch ? … : …), twice: four of the places above
//   lockDrsTier0              nobody reads it. src/page-lod.js spells it out from two class names: it is highClass
//   powerVrD (of the record)  POWERVR_D_RE.test(renderer): 2 places more (src/plan-fluid.js, resolveMaxRenderArea)
//
// ASKED AGAIN, THROUGH NEITHER DETECTOR. Thirteen more places read the browser themselves: one by the fluid's rule
// written out again, one by the governor's rule for an iPad's name written again, the others by eight rules more.
// They are other modules' and were not moved. `signals` in the record has what the first four lines of them read:
//   phoneForGlobeDraw (src/disc.js)                   a phone, by the fluid's rule written out again
//   D.warmSphereMarks (src/disc.js)                   a phone, by the window alone (500 px or less). It warms what the
//                                                     line above draws: on a desk with a window that narrow the marks
//                                                     are warmed at a phone's size and drawn at a desk's
//   areaMost (src/waves-gl.js), ensure (src/unfoldview.js)     a coarse pointer
//   touchy (src/page-sig-field.js, its pad of keys)   a coarse pointer, asked again at every use: the query is kept,
//                                                     and its answer follows a mouse that is attached later
//   shortSide (src/page-layout.js)                    a coarse pointer inside a layout query: a wide and short touch
//                                                     screen (640 px wide or more, 5 to 4 or wider, 560 px high or less)
//   isTabletGl (src/fluid-shutter.js)                 a tablet: no phone, and a coarse pointer or more than one
//                                                     touch point
//   isTouchDevice (src/chain-gl.js), defaultIsTouch (src/domain-gl.js)   touch: a coarse pointer, or touch points
//                                                     and no fine pointer
//   isHighResTouch (src/fluid-sphere-gl.js)           a large touch screen: over two megapixels of window
//   isMobileFidelityDevice (src/page-fidelity.js)     "mobile": the fluid's flags, or the governor's, or the name
//   collectDeviceInfo (src/skip-log-format.js)        the telemetry's own phone, tablet or desktop: by the name, and
//                                                     a touch screen under 600 px
//   defaultMaxClockHz (src/vsync.js)                  an iPhone or an iPad, by its name: "iPad", "iPhone" or "iPod", or
//                                                     a Mac's name with more than one touch point. It is the governor's
//                                                     rule for an iPad written again, and not word for word: the case
//                                                     counts there, and "iPad" inside a longer word is an iPad to it
// The texture limit is read in five places besides (src/fluid-gl.js, src/fluid-sphere-gl.js, src/sphere-gl.js,
// src/domain-gl.js, the zipper's renderer), and the renderer's name belongs to a GL context: on a machine with two
// graphics cards the fluid's context ("high-performance") and the Surface's may name different ones. Which browser
// this is (WebKit or not, Android or not), is another question, asked in src/rhythm.js, src/vsync.js,
// src/page-meter.js, src/clocks-view.js and src/vendor/motion.

const APPLE_M_RE = /Apple M\d/i;
const APPLE_GPU_RE = /^Apple GPU$/i;
const DESKTOP_IGPU_RE = /Intel.*(?:UHD|HD|Iris)|Mesa Intel|SwiftShader|llvmpipe/i;
const MOBILE_LOW_RE = /Mali-G78\b|Mali-G7[0-7]\b|Mali-G6\d\b|Mali-G5\d\b|Adreno.* [56]\d\d\b|PowerVR Rogue/i;
/** The Pixel 10's graphics card: a class of its own inside mobile_mid, known by its name alone. */
export const POWERVR_D_RE = /PowerVR D-Series/i;
/** Apple's largest cards, which draw three and more times as much in a second as an M4: a class of their own inside desktop_high, known by the name alone. (His laptop has an M5 Max. An M1 Max and an M2 Max draw half as much as that and are not of them. Safari calls every card "Apple GPU", and there it is one like any other) */
export const APPLE_MAX_RE = /Apple M(?:\d+ Ultra|(?![12] )\d+ Max)\b/i;

/** The five classes of a graphics card, as classifyGpu names them. */
export const GPU_CLASSES = Object.freeze(['desktop_high', 'desktop_igpu', 'mobile_low', 'tablet_high', 'mobile_mid']);
/** The three things a view's `formFactor` can say: a phone, touch and no phone, no touch. */
export const FORM_FACTORS = Object.freeze(['phone', 'tablet', 'desktop']);

// The browser's own window and screen, read when asked and never when this module is loaded (a test sets them between
// two calls). `undefined`: there is none.
const theWindow = () => (typeof window !== 'undefined' ? window : undefined);
const theScreen = () => (typeof screen !== 'undefined' ? screen : undefined);

/** The largest texture of a GL context; 0 where there is no context or it does not say. */
export function readMaxTexSize(gl) {
  if (gl && typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined) {
    try { return Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; } catch { /* ignore */ }
  }
  return 0;
}

// (what each context answered. To ask again waits for all that was sent to the card's process since: 12 to 60 ms before an
//  opening's first picture, and once 136, where the same context was asked three times. It is kept only of a context that can
//  tell that it was lost: it may come back on another card)
const cardNames = new WeakMap();
/** Read `UNMASKED_RENDERER_WEBGL` (falling back to `RENDERER`) from an existing WebGL context without creating one. */
export function readGlRenderer(gl) {
  if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return '';
  if (cardNames.has(gl)) return cardNames.get(gl);
  const name = askGlRenderer(gl);
  if (name && typeof gl.canvas?.addEventListener === 'function') {
    cardNames.set(gl, name);
    gl.canvas.addEventListener('webglcontextlost', () => cardNames.delete(gl), { once: true });
  }
  return name;
}
function askGlRenderer(gl) {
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

// ---- the fluid's detector -------------------------------------------------------------------------------------------

/** What the fluid's detector says of a window and a screen. It hands on what `matches` gave, boolean or not. */
function fluidSays(w, scr) {
  const coarse = w !== undefined && typeof w.matchMedia === 'function' && w.matchMedia('(pointer: coarse)').matches;
  const smallScreen = scr !== undefined && Math.min(scr.width || 9999, scr.height || 9999) <= 500;
  const smallViewport = w !== undefined && Math.min(w.innerWidth || 9999, w.innerHeight || 9999) <= 500;
  const isPhone = smallScreen || (coarse && smallViewport);
  const isTouch = coarse || isPhone;
  return { isPhone, isTouch };
}

/** The fluid's detector (src/fluid-gl.js asks it once, when the engine is made): the page's own window and screen. */
export function detectDevice() {
  return fluidSays(theWindow(), theScreen());
}

// ---- the governor's detector ----------------------------------------------------------------------------------------

/** What the governor's detector reads of a window, a screen and a GL context, and what it makes of them. */
function governorReads(w, scr, gl) {
  const nav = w?.navigator || (typeof navigator !== 'undefined' ? navigator : null);
  const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
  const maxTouchPoints = Number.isFinite(nav?.maxTouchPoints) ? Number(nav.maxTouchPoints) : 0;
  const ipadOs = /\biPad\b/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const coarse = !!(w && typeof w.matchMedia === 'function' && w.matchMedia('(pointer: coarse)').matches);
  const minScreen = scr !== undefined ? Math.min(scr.width || 9999, scr.height || 9999) : 9999;
  const minViewport = w ? Math.min(w.innerWidth || 9999, w.innerHeight || 9999) : 9999;
  const isPhone = minScreen <= 500 || (coarse && !ipadOs && minViewport <= 500);
  const isTouch = coarse || isPhone || ipadOs;
  const dpr = (w && Number(w.devicePixelRatio)) || 1;
  const maxTextureSize = readMaxTexSize(gl);
  const highResTablet = !isPhone && isTouch && (ipadOs || (minScreen >= 820 && dpr >= 2) || maxTextureSize >= 16384);
  return { isPhone, isTouch, maxTextureSize, highResTablet, coarse, ipadOs, minScreen, minViewport, dpr, maxTouchPoints };
}

/** Detect coarse/phone/high-res-tablet device characteristics matching fluid-gl.js. Safe in plain Node. */
export function detectGovernorDevice(win, gl) {
  const w = win !== undefined ? win : (typeof window !== 'undefined' ? window : undefined);
  const { isPhone, isTouch, maxTextureSize, highResTablet } = governorReads(w, theScreen(), gl);
  return { isPhone, isTouch, maxTextureSize, highResTablet };
}

// ---- the classifier -------------------------------------------------------------------------------------------------

const gpuProfile = (gpuClass, startTier, floorTier, maxTier, extremeMaxTier, nonFluidMaxTier, lockDrsTier0, locked) =>
  ({ gpuClass, startTier, floorTier, maxTier, extremeMaxTier, nonFluidMaxTier, lockDrsTier0, locked });
/** The profile of an integrated card on a desk: by its name (below), or because it has shown itself to be one (src/governor.js, stepPast). */
export const integratedDesk = () => gpuProfile('desktop_igpu', 1, 1, 2, 2, 2, false, false);

/** Pure GPU classification: desktop_high | desktop_igpu | mobile_low | tablet_high | mobile_mid. */
export function classifyGpu(renderer = '', device = {}) {
  const r = typeof renderer === 'string' ? renderer.trim() : '';
  const isPhone = !!device?.isPhone;
  const isTouch = !!(device?.isTouch || device?.isPhone);
  const maxTextureSize = Number(device?.maxTextureSize) || 0;
  const highResTablet = !!(device?.highResTablet || maxTextureSize >= 16384);

  if (APPLE_M_RE.test(r)) return gpuProfile('desktop_high', 0, 0, 0, 0, 0, true, true);
  if (!isPhone && DESKTOP_IGPU_RE.test(r)) return integratedDesk();
  if (!isTouch) return gpuProfile('desktop_high', 0, 0, 0, 0, 0, true, true);
  if (MOBILE_LOW_RE.test(r)) return gpuProfile('mobile_low', 2, 2, 2, 2, 2, false, true);
  if (POWERVR_D_RE.test(r)) return gpuProfile('mobile_mid', 1, 1, 2, 2, 1, false, false);
  if (!isPhone && APPLE_GPU_RE.test(r) && highResTablet) return gpuProfile('tablet_high', 0, 0, 1, 2, 1, true, false);
  const cap = isPhone ? 2 : 1;
  return gpuProfile('mobile_mid', 0, 0, cap, 2, cap, false, false);
}

// ---- the record -----------------------------------------------------------------------------------------------------

/**
 * The forms of the table above that are more than one question, each under one name: a rule over one detector's answer
 * and the class made from it (`d.isPhone`, `d.isTouch`, `d.gpuClass`). A view of the record carries each as a boolean.
 */
export const DEVICE_PREDICATES = Object.freeze({
  /** A touch device that is no phone. */
  tablet: (d) => !d.isPhone && d.isTouch,
  /** No touch: a desk or a laptop under a mouse or a trackpad. */
  desktop: (d) => !d.isPhone && !d.isTouch,
  /** No touch, and a graphics card of the first class (so: not the integrated one of a desk). */
  desktopHighNoTouch: (d) => !d.isPhone && !d.isTouch && d.gpuClass === 'desktop_high',
  /** One of the two classes that draw at full quality. */
  highClass: (d) => d.gpuClass === 'desktop_high' || d.gpuClass === 'tablet_high',
  /** The same, and no phone. */
  highClassNotPhone: (d) => !d.isPhone && (d.gpuClass === 'desktop_high' || d.gpuClass === 'tablet_high'),
  /** The class that begins and stays at the lowest quality. */
  mobileLow: (d) => d.gpuClass === 'mobile_low',
});
/** Is it a device for fingers, by all that a detector says: its touch, its being a phone, or a class that only a touch device is given? */
export const forFingers = (d) => !!(d.isTouch || d.isPhone || d.gpuClass === 'tablet_high' || d.gpuClass === 'mobile_mid' || d.gpuClass === 'mobile_low');

// What a detector's answer and its class are made of: the fields in which two views can differ.
const VIEW_FACTS = Object.freeze([
  'isPhone', 'isTouch', 'gpuClass', 'startTier', 'floorTier', 'maxTier', 'extremeMaxTier', 'nonFluidMaxTier', 'lockDrsTier0', 'locked',
]);

/** One detector's answer as booleans, the class made from it with its tiers, and the named forms over the two. */
function viewOf(says, cls) {
  const v = { isPhone: !!says.isPhone, isTouch: !!says.isTouch, ...cls };
  v.formFactor = v.isPhone ? 'phone' : (v.isTouch ? 'tablet' : 'desktop');
  for (const name of Object.keys(DEVICE_PREDICATES)) v[name] = !!DEVICE_PREDICATES[name](v);
  return Object.freeze(v);
}

/**
 * What device this is, as one frozen record.
 *
 * `win`: the window (the page's own where none is given; `null`: there is none). `gl`: a WebGL context, for the
 * renderer's name and the texture limit. `renderer`: the name itself, which then stands in place of the context's.
 * `screen`: the screen (the page's own where none is given, which is what both detectors read).
 *
 *   renderer         the graphics card's name, trimmed ('' where nothing says it)
 *   powerVrD         whether that name is a PowerVR D-Series
 *   maxTextureSize   the context's texture limit (0: unknown)
 *   highResTablet    a large tablet, as the governor's detector alone says it
 *   signals          what was read: coarse (the pointer), ipadOs (the name), minScreen and minViewport (CSS px, 9999
 *                    where unknown), dpr, maxTouchPoints
 *   fluid            the device as the fluid's detector has it, and the class as src/fluid-gl.js makes it from that
 *   governor         the device as the governor's detector has it, and the class as src/gl3.js makes it from that
 *   differs          the names of the fields in which those two differ; empty where they agree
 *
 * `fluid` and `governor` are views of one shape: isPhone, isTouch; gpuClass with its startTier, floorTier, maxTier,
 * extremeMaxTier, nonFluidMaxTier, lockDrsTier0 and locked; formFactor ('phone', 'tablet' or 'desktop'); and every
 * name of DEVICE_PREDICATES. An engine reads the view of the detector it has gone by until now, so that moving it here
 * changes nothing. (The governor's class also follows a touch while it lasts, and a GL context that comes late: the
 * record is of one moment, and may be made again.)
 */
export function deviceProfile(given) {
  const { win, gl, renderer } = given || {};
  const w = win !== undefined ? win : theWindow();
  const scrGiven = given ? given.screen : undefined;
  const scr = scrGiven !== undefined ? scrGiven : theScreen();
  const noScreen = scr === undefined || scr === null;
  const name = typeof renderer === 'string' ? renderer.trim() : readGlRenderer(gl);

  const g = governorReads(w, noScreen ? undefined : scr, gl);
  const f = fluidSays(w === undefined || w === null ? undefined : w, noScreen ? undefined : scr);
  const { maxTextureSize, highResTablet } = g;

  // (the two calls are the engines': src/fluid-gl.js hands the classifier its two flags and the limit, src/gl3.js
  // the governor's detector's whole answer)
  const fluid = viewOf(f, classifyGpu(name, { isPhone: f.isPhone, isTouch: f.isTouch, maxTextureSize }));
  const governor = viewOf(g, classifyGpu(name, { isPhone: g.isPhone, isTouch: g.isTouch, maxTextureSize, highResTablet }));

  return Object.freeze({
    renderer: name,
    powerVrD: POWERVR_D_RE.test(name),
    maxTextureSize,
    highResTablet,
    signals: Object.freeze({
      coarse: g.coarse, ipadOs: g.ipadOs, minScreen: g.minScreen, minViewport: g.minViewport, dpr: g.dpr, maxTouchPoints: g.maxTouchPoints,
    }),
    fluid,
    governor,
    differs: Object.freeze(VIEW_FACTS.filter((k) => fluid[k] !== governor[k])),
  });
}

// ---- the views the engines hold (step 0 of the levers' wave) ---------------------------------------------------------
//
// A plan function (src/plan-*.js) is handed the device as one record, `dev`, and reads three facts of it: isPhone,
// isTouch, gpuClass. The engines hold those as two flags and a class name, and the fluid holds the name three times
// over (the class it goes by, the class of its GL context, the class of one frame: see WHEN EACH ENGINE ASKS above).
// deviceView makes the record of two flags and one name. It is the same frozen object whenever the same three are
// asked for, so that an engine may ask in every frame and allocate nothing.

// (the views there are, by the two flags, then by the name)
const VIEWS = [new Map(), new Map(), new Map(), new Map()];

/**
 * The view of two flags under a class name: frozen, `{ isPhone, isTouch, gpuClass, formFactor }` and every name of
 * DEVICE_PREDICATES. `flags` is anything that carries `isPhone` and `isTouch`: a detector's answer, an engine's
 * record, another view. The flags become booleans (the fluid's detector hands on what the pointer's query gave it).
 * The name is kept as it is given: any string, '' too, and a name no rule knows; the engines compare it with ===.
 * It carries no tiers: those are the classifier's, of a card's name and not of a class's (deviceProfile has them).
 * One object for each three: asked again, it gives the very same one.
 */
export function deviceView(flags, gpuClass) {
  const isPhone = !!(flags && flags.isPhone), isTouch = !!(flags && flags.isTouch);
  const views = VIEWS[(isPhone ? 2 : 0) + (isTouch ? 1 : 0)];
  let v = views.get(gpuClass);
  if (v === undefined) {
    v = { isPhone, isTouch, gpuClass };
    v.formFactor = isPhone ? 'phone' : (isTouch ? 'tablet' : 'desktop');
    for (const name of Object.keys(DEVICE_PREDICATES)) v[name] = !!DEVICE_PREDICATES[name](v);
    views.set(gpuClass, Object.freeze(v));
  }
  return v;
}

/**
 * A view under another class name where one is given, and the view itself where none is: what the engines write as
 * `args.gpuClass || gpuClass` (a render's own class, or else the engine's), with `view` for the second name.
 */
export function withClass(view, gpuClass) {
  return gpuClass ? deviceView(view, gpuClass) : view;
}

/** A class name that no rule knows: what a plan does with a name that is none of the five is a row of its proof. */
export const UNKNOWN_CLASS = 'unknown';

// A made-up card for each class: a name that the classifier gives that class to, on the devices that can have it.
// The Pixel 10's card stands beside mobile_mid's, since two rules of the fluid know it by its name inside that class.
const ROW_CARDS = Object.freeze({
  desktop_high: 'Apple M4', desktop_igpu: 'Intel(R) UHD Graphics 630', mobile_low: 'Mali-G78', tablet_high: 'Apple GPU', mobile_mid: 'Mali-G715',
});
const ROW_CARD_D = 'PowerVR D-Series DXT-48-1536';
/** The texture limit the rows' cards are classified under: a large one, which tablet_high asks for. */
export const ROW_MAX_TEXTURE_SIZE = 16384;

function deviceRow(isPhone, isTouch, gpuClass) {
  const view = deviceView({ isPhone, isTouch }, gpuClass);
  const asked = { isPhone, isTouch, maxTextureSize: ROW_MAX_TEXTURE_SIZE };
  const given = (name) => (name !== undefined && classifyGpu(name, asked).gpuClass === gpuClass ? classifyGpu(name, asked) : null);
  const plain = given(ROW_CARDS[gpuClass]), d = gpuClass === 'mobile_mid' ? given(ROW_CARD_D) : null;
  const profiles = [plain, d].filter(Boolean);
  return Object.freeze({
    id: `${view.formFactor}:${gpuClass}`,
    view,
    can: profiles.length > 0,
    renderer: plain ? ROW_CARDS[gpuClass] : null,
    powerVrD: d ? ROW_CARD_D : null,
    tiers: profiles.length ? Object.freeze({
      floor: Math.min(...profiles.map((c) => c.floorTier)),
      extreme: Math.max(...profiles.map((c) => c.extremeMaxTier)),
    }) : null,
  });
}

/**
 * Every device a plan function is proven over: eighteen rows. The three pairs of flags there can be (no touch; touch
 * and no phone; a phone, which is a touch device to both detectors), each under the five classes and under a name no
 * rule knows. A row:
 *   id         '<formFactor>:<class>', as 'tablet:tablet_high' or 'phone:unknown'
 *   view       deviceView of the row's flags under its class: what a plan function is handed as `dev`
 *   can        whether the classifier gives that class to some card on a device with those flags. Ten rows can be.
 *              The eight others a plan must still answer for, since a test or a tool may name any class to an engine
 *              (`opts.gpuClass`, a render's or a step's own), and the fluid holds desktop_high before it has a context
 *   renderer   a made-up card's name that the classifier gives the row's class with the row's flags and a texture
 *              limit of ROW_MAX_TEXTURE_SIZE; null where the row cannot be
 *   powerVrD   beside it, for mobile_mid alone: a PowerVR D-Series name, which is given the same class and is known
 *              to two rules by its name (POWERVR_D_RE); null elsewhere
 *   tiers      { floor, extreme }: the lowest and the highest tier the governor puts such a device at by itself
 *              (the classifier's floorTier and extremeMaxTier, over the row's cards; src/governor.js goes no lower
 *              than the first, and past the second only for a card that stays late there: tier 3 for a small one, the
 *              tiers of desktop_igpu for a desk that was locked at 0, pastClass in src/plan-late.js); null where the row
 *              cannot be. A tier set by hand, in the address or the debug bar, is 0 to 3 on any class
 * A phone that is no touch device is no row: only a test that dresses a factory by hand makes one
 * (deviceView({ isPhone: true, isTouch: false }, …) is its view).
 */
export const DEVICE_ROWS = Object.freeze([[false, false], [false, true], [true, true]].flatMap(([isPhone, isTouch]) =>
  [...GPU_CLASSES, UNKNOWN_CLASS].map((gpuClass) => deviceRow(isPhone, isTouch, gpuClass))));

/**
 * The three cases in which the two detectors part (TWO DETECTORS, AND WHERE THEY PART, at the head), each as the pair
 * of views it gives of one device whose card says "Apple GPU": `fluid` as src/fluid-gl.js has it, `governor` as the
 * governor and the Surface have it.
 */
export const DETECTORS_PART = Object.freeze([
  Object.freeze({
    id: 'narrow-window', what: 'an iPad with the page in a window of 500 px or less',
    fluid: deviceView({ isPhone: true, isTouch: true }, 'mobile_mid'), governor: deviceView({ isPhone: false, isTouch: true }, 'tablet_high'),
  }),
  Object.freeze({
    id: 'fine-pointer', what: 'an iPad whose pointer is fine: a trackpad or a mouse is attached',
    fluid: deviceView({ isPhone: false, isTouch: false }, 'desktop_high'), governor: deviceView({ isPhone: false, isTouch: true }, 'tablet_high'),
  }),
  Object.freeze({
    id: 'unknown-limit', what: 'a large tablet whose texture limit is unknown or under 16384',
    fluid: deviceView({ isPhone: false, isTouch: true }, 'mobile_mid'), governor: deviceView({ isPhone: false, isTouch: true }, 'tablet_high'),
  }),
]);

/**
 * Does every browser here have its programs made by Metal's compiler? So it is on a Mac, an iPad and an iPhone, and that one works beside the graphics card's line (card-programs.js): a stranger's first page knows it from its first program on. (Node has a name for its machine too, and no browser's maker.)
 */
export const linksBeside = (nav = globalThis.navigator) => /^(?:Mac|iP)/.test(nav?.platform ?? '') && !!nav.vendor;

/** Refine a coarse telemetry device model using viewport/screen dimensions (iPad Pro 12.9/13). */
export function inferDeviceModelHint({ model = '', w = 0, h = 0, scrMax = 0 } = {}) {
  const vpMax = Math.max(w, h);
  const vpMin = Math.min(w, h);
  if (model === 'iPad') {
    if (vpMax === 1376 || scrMax === 1376 || w === 1032 || h === 1032) return 'iPad (M4)';
    if (vpMax === 1366 || scrMax === 1366 || ((w === 1024 || h === 1024) && (scrMax === 0 || scrMax >= 1300) && (vpMax >= 1100 || vpMin >= 850))) return 'iPad (M1)';
    return model;
  }
  return model;
}
