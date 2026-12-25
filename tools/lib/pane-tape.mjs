// pane-tape.mjs — the pane's tape: the real createDisc of a tree of src/ (src/disc.js) run in Node on recording
// stand-ins, a script of steps played on one pane, and every thing the pane does that has an effect written down in
// order, one line each. Two trees that write the same tape drew their pane alike, as far as the stand-ins can tell.
//
// The command is tools/pane-tape.mjs (its head says how a lane uses it); the script of steps is
// tools/lib/pane-cells.mjs; the spec is docs/reports/refactor/design/spec-painters.md, lane T.
//
// WHAT IS REAL AND WHAT STANDS IN
//   Real: src/disc.js of the tree and everything it imports: the 2D painters (disc-paint-2d.js, disc-paint-sphere.js,
//   euclid-draw.js), the charts, the names, the zoom's step, the kept rim and its key. Real too: the surfaces (model.js),
//   their scenes (pattern.js scene), their collars (collars-h.js rims, pattern.js collars, prints.js printOf), made by
//   the tree's own modules as the page makes them. One difference: a hyperbolic scene here is pattern.js's scene as it
//   comes; the page's (page-scene.js buildSceneForCurrent) adds rims made from its edges, and its rows, cusps and
//   corners as cones with a `port`. So what D.draw does with those (seam f's sample of a feature by its rim, its
//   branch for a copy with a port) is not on any tape: test/pane-tape.test.js lists those spoilings as NOT TOLD.
//   A second: draw2 hands the pane a crown's corners after the features (page-draw2-plane.js optionsOf: colors, orders,
//   names and the commas each have an entry more for every corner of m.st.corners, so `n` is larger on the page for
//   2*23 and the crowns); the options here have the features alone (optionsOf). Both are for P1 step 2's twin to
//   make as the page makes them (the second look of Mon 14 Dec 2026, its notes). A third: draw2 hands the figure's
//   angle (theta) and the Fluid's domain on every draw; here only the views that ask for them do (the probes made
//   for them, since the third look's R3-S1), so that every earlier line stays as it was; the others hand null.
//   Of the same family, for P1 step 2's twin (the third look's note): sphereWeave, always null here, and carryNames,
//   which draw2 sets while the hand carries a decomposed surface's names, false here.
//   Standing in:
//   - #c2 and the three pools (and any canvas a painter makes): 2D contexts that write every call and every property
//     set into a running digest, one digest line a canvas between two events. A clear (clearRect) and a canvas laid
//     on another (drawImage) are events of their own. Path2D and gradients are digested where they are used.
//   - WebGL2: a context that answers everything and records nothing, for createChainGL to be made on. Then chain-gl's
//     members are replaced by a script (`scriptChain` below): its four tries (render, blurCanvas2D, renderSphere,
//     reproject) answer as the step's script says, and keep what chain-gl keeps and the pane reads (whether its canvas
//     shows, the sharp anchor, the blur's and the marks' meta), by chain-gl's own rules: renderSphere and
//     blurCanvas2D drop the anchor first, a refused blurCanvas2D resets the meta, setVisible(false) resets all.
//   - The folding pass (domain-gl.js): made by the pane itself, as on the page (ensureDomainGLPass), through the
//     tree's src/domain-gl.js, whose createDomainGLPass is answered here with a scripted pass (canRender, render,
//     warm); the script may also hand the pane a pass (D.setDomainGLPass), take it away, or hand it one with nothing
//     to ask (on a tree without that door, a line says so and nothing is handed). setUhpViewport and
//     setUhpCollarForTiles (src/pattern.js) are wrapped so that their arguments are written down, and then do what
//     they do.
//   - The Clocks: the page lays them round the pane's draw, blurInfo and renderPath (src/page-copies.js, layRound; in an
//     older tree a block of page.js, "const paneDraw = disc.draw"). That text is cut from the tree and run here around
//     the pane, with a stand-in for clocksView that writes down isOn, paintInto, paintMesh, setOn and sync.
//   - The window, the screen, matchMedia, the clock (performance.now, Date), timers and Math.random: the script's
//     alone. Timers run after each step, in their order.
//
// WHAT A LINE IS (one event, in the order it happened; `#…` is a digest of the canonical form of a value)
//   # <step> <label>                  the script's step (the same on every tree: the differ names the one before)
//   now                               the clock was read (the zoom's step, once a draw; the names' fading)
//   2d <canvas> <n> #…                what that canvas was asked since the line before: n calls, their digest
//   clear <canvas> <x,y,w,h>          a clearRect
//   image <src> -> <canvas> <args>    a canvas laid on another
//   size <canvas>.<w|h> <v>           a canvas's size set (which clears it in a browser)
//   vis 0|1, anchor drop              chain-gl's setVisible, invalidateSharpAnchor
//   prep2D #…, prewarm #…             chain-gl's prepare2DTargets, prewarmAll, with their arguments
//   try <painter> #… -> drew|no       a try and its answer: strands-gl (render), 2d-blur and mesh (blurCanvas2D),
//                                     sphere-gl (renderSphere), reproj (reproject), folding (the pass's render)
//   ask opens2D #… -> yes|no          whether the shutter for a finished picture would open on this motion
//   ask blurInfo                      chain-gl's blurInfo asked by the pane (after its try)
//   ask folding.can #… -> yes|no      the pass's canRender
//   ask canUseChainGL #… -> yes|no    canUseChainGL (disc.js), which walks the collar: it has no effect, but it
//                                     "stays where it is" (spec-painters.md, section 3), so each call is written down
//                                     with the collar it was handed (the tape's first line says it was found)
//   make folding pass                 the pane made its folding pass (ensureDomainGLPass)
//   uhp viewport #…, uhp collar #…    setUhpViewport's and setUhpCollarForTiles's arguments
//   clocks …                          the Clocks stand-in was asked or told something
//   read <reader> …                   what the pane's readers say after the step (asked quietly: nothing they ask
//                                     of a stand-in is written down)
//   throw <name>: <message>           the step threw (the tape goes on with the next step)
//   pass not handed: …                a step that hands the pane a folding pass, on a tree whose pane has no door for
//                                     it (D.setDomainGLPass): nothing is handed
// Not written down, so free to be asked more or less often (spec-painters.md, section 3): chain-gl's isReady,
// isActive, hasSharpAnchor; the pass's isReady; the flags; the screen, matchMedia and the window's size.
//
// WHAT A TAPE IS NOT: no pixel, no card, no compile (the GL painters are scripted: their insides are not on it); no
// browser's timing; a draw of the page outside the pane (draw2's choices are the script's, page-loop.js is not run).
// (canUseChainGL's walk of the collar has no effect, but its calls are on it, by the wrapper countCanUse puts round it:
// until Mon 14 Dec 2026 they were not, and one more call a draw went unseen.)
//
// This module is loaded in two ways: by the command and the test, for its helpers (no side effect), and as the body
// of a worker thread (workerData.paneTape), which records one run of the script on one tree and posts the lines. A
// recording needs a thread of its own: the tree's modules keep state from the moment they load, and the stand-ins
// are put on globalThis.

import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { flatOf } from './flat-of.mjs';

export const PANE_TAPE_FORMAT = 1;

// ---------------------------------------------------------------------------------------------------- digests

const F64 = new Float64Array(1), U32 = new Uint32Array(F64.buffer);
/**
 * A running digest: two 32-bit halves, FNV-1a and a multiply-xor, over the characters fed (s) and the 64 bits of
 * the doubles fed (n: a number exactly, -0 told from 0, every NaN alike), each item closed by a mark of its kind.
 */
export function createHasher() {
  let h1 = 0x811c9dc5 | 0, h2 = 0x01000193 | 0, n = 0;
  const word = (c) => {
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul((h2 + c) ^ (h1 >>> 13), 0x5bd1e995);
  };
  return {
    s(str) {
      for (let i = 0; i < str.length; i++) word(str.charCodeAt(i));
      h1 = Math.imul(h1 ^ 0x1f, 0x01000193);
    },
    n(x) {
      if (x !== x) word(0x7ff80000);
      else { F64[0] = x; word(U32[0]); word(U32[1]); }
      h1 = Math.imul(h1 ^ 0x2e, 0x01000193);
    },
    op() { n++; },
    get count() { return n; },
    hex: () => (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'),
    reset() { h1 = 0x811c9dc5 | 0; h2 = 0x01000193 | 0; n = 0; },
  };
}

// (objects named, not walked: canvases, contexts, the models, the pass; set by the recorder)
const LABELS = new WeakMap();
export const label = (obj, name) => { if (obj && (typeof obj === 'object' || typeof obj === 'function')) LABELS.set(obj, name); return obj; };
const num = (v) => (Object.is(v, -0) ? '-0' : String(v));

/**
 * A value fed to a hasher in a canonical form: numbers exact (the shortest text that reads back the same double),
 * keys sorted, arrays with their other keys, Sets and Maps in order, typed arrays by their values, a function by its
 * label or name, an object met again on the way as a reference to where it was first met.
 */
export function feed(h, v, seen = new Map()) {
  switch (typeof v) {
    case 'number': h.n(v); return;
    case 'string': h.s('"'); h.s(v); return;
    case 'boolean': h.s(v ? 'T' : 'F'); return;
    case 'undefined': h.s('U'); return;
    case 'bigint': h.s(v + 'n'); return;
    case 'symbol': h.s(String(v)); return;
    case 'function': h.s('fn:' + (LABELS.get(v) || v.name || '?')); return;
    default: break;
  }
  if (v === null) { h.s('N'); return; }
  const lab = LABELS.get(v);
  if (lab) { h.s('@' + lab); return; }
  const at = seen.get(v);
  if (at !== undefined) { h.s('^' + at); return; }
  seen.set(v, seen.size);
  if (ArrayBuffer.isView(v)) {
    h.s((v.constructor && v.constructor.name) + '(' + v.length + ')[');
    for (let i = 0; i < v.length; i++) h.n(v[i]);
    h.s(']');
    return;
  }
  if (Array.isArray(v)) {
    h.s('[');
    for (let i = 0; i < v.length; i++) { feed(h, v[i], seen); h.s(','); }
    const more = Object.keys(v).filter((k) => !(String(k >>> 0) === k && (k >>> 0) < v.length)).sort();
    if (more.length) { h.s('|'); for (const k of more) { h.s(k + ':'); feed(h, v[k], seen); h.s(','); } }
    h.s(']');
    return;
  }
  if (v instanceof Set) { h.s('Set{'); for (const x of v) { feed(h, x, seen); h.s(','); } h.s('}'); return; }
  if (v instanceof Map) { h.s('Map{'); for (const [k, x] of v) { feed(h, k, seen); h.s('=>'); feed(h, x, seen); h.s(','); } h.s('}'); return; }
  h.s('{');
  for (const k of Object.keys(v).sort()) { h.s(k + ':'); feed(h, v[k], seen); h.s(','); }
  h.s('}');
}
/** The digest of a value, as a line shows it: `#` and sixteen hex digits. */
export function digestOf(v) { const h = createHasher(); feed(h, v); return '#' + h.hex(); }

/** A small value as text, keys sorted, numbers exact (the readers' answers). */
export function textOf(v, depth = 0) {
  if (v === null) return 'null';
  switch (typeof v) {
    case 'number': return num(v);
    case 'string': return JSON.stringify(v);
    case 'boolean': return String(v);
    case 'undefined': return 'undefined';
    case 'function': return 'fn:' + (LABELS.get(v) || v.name || '?');
    default: break;
  }
  const lab = LABELS.get(v);
  if (lab) return '@' + lab;
  if (depth > 4 || ArrayBuffer.isView(v) || v instanceof Set || v instanceof Map) return digestOf(v);
  if (Array.isArray(v)) return v.length > 12 ? `[${v.length}]${digestOf(v)}` : '[' + v.map((x) => textOf(x, depth + 1)).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => k + ':' + textOf(v[k], depth + 1)).join(',') + '}';
}

// ---------------------------------------------------------------------------------------------------- the tape

/** Stopped at the first line that differs from the tape it is held to (--spoil: what is seen need not be played on). */
export class Seen extends Error {
  constructor(at, line, want) { super(`differs at line ${at + 1}`); this.at = at; this.line = line; this.want = want; }
}

function createTape({ against = null, full = false } = {}) {
  const lines = [];
  const pending = [];          // the 2D contexts, in the order they were made: { name, h }
  let quiet = 0, seen = null;
  // (a difference is kept: should the tree's code catch it, the next line, or the end, throws it again)
  const push = (line) => {
    if (seen) throw seen;
    if (against && (lines.length >= against.length || against[lines.length] !== line)) throw (seen = new Seen(lines.length, line, against[lines.length]));
    lines.push(line);
  };
  const flush = () => {
    for (const c of pending) if (c.h.count) { const line = `2d ${c.name} ${c.h.count} #${c.h.hex()}`; c.h.reset(); push(line); }
  };
  return {
    lines, full,
    add2D(entry) { pending.push(entry); },
    /** An event: what the canvases were asked before it, then it. Nothing while the readers are asked. */
    ev(line) { if (quiet) return; flush(); push(line); },
    mark(line) { flush(); push('# ' + line); },
    get quiet() { return quiet > 0; },
    quietly(fn) { quiet++; try { return fn(); } finally { quiet--; } },
    end() { flush(); if (seen) throw seen; if (against && lines.length !== against.length) throw (seen = new Seen(lines.length, '(the tape ends)', against[lines.length])); },
    /** A value on a line: its digest, or (full) its canonical text. */
    val(v) { return full ? textOf(v) : digestOf(v); },
  };
}

// ---------------------------------------------------------------------------------------------------- the stand-ins

const CTX2D_PROPS = {
  direction: 'inherit', fillStyle: '#000000', filter: 'none', font: '10px sans-serif', fontKerning: 'auto', globalAlpha: 1,
  globalCompositeOperation: 'source-over', imageSmoothingEnabled: true, imageSmoothingQuality: 'low', letterSpacing: '0px',
  lineCap: 'butt', lineDashOffset: 0, lineJoin: 'miter', lineWidth: 1, miterLimit: 10, shadowBlur: 0, shadowColor: 'rgba(0, 0, 0, 0)',
  shadowOffsetX: 0, shadowOffsetY: 0, strokeStyle: '#000000', textAlign: 'start', textBaseline: 'alphabetic', textRendering: 'auto', wordSpacing: '0px',
};

/** A WebGL2 context that answers everything and keeps nothing: chain-gl is made on it, then scripted. */
function makeQuietGL() {
  let nextId = 1;
  const uniformNames = new Map();
  const base = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, ACTIVE_UNIFORMS: 0x8b86,
    TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
    RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, ARRAY_BUFFER: 0x8892, DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406, COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004, TRIANGLE_STRIP: 0x0005, INVALID_INDEX: 0xffffffff, ONE: 1, ONE_MINUS_SRC_ALPHA: 0x0303,
    getExtension: () => null, getSupportedExtensions: () => [], isContextLost: () => false, getError: () => 0,
    getParameter: () => 4096,
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => { s.uniforms = [...String(s.src).matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]); },
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    attachShader: (p, s) => { if (s.uniforms) p.uniforms.push(...s.uniforms); },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0, getAttribLocation: () => 0,
    checkFramebufferStatus: () => 0x8cd5,
    fenceSync: () => ({ id: nextId++ }), clientWaitSync: () => 0x911a, getSyncParameter: () => 0x9119,
  };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) return 0x10000 + k.length;
      if (k.startsWith('create')) return () => ({ id: nextId++ });
      if (k === 'canvas' || k === 'drawingBufferWidth' || k === 'drawingBufferHeight') return undefined;
      return () => undefined;
    },
  });
}

/** The page around the pane: window, screen, document, Path2D, the clock, timers, Math.random. */
function installPage(env, tape) {
  const G = globalThis;
  const put = (name, value) => Object.defineProperty(G, name, { value, writable: true, configurable: true, enumerable: true });
  // ---- the clock and the timers: the script's alone
  const timers = [];
  let nextTimer = 1;
  put('setTimeout', (fn, ms, ...args) => { if (typeof fn !== 'function') return 0; const id = nextTimer++; timers.push({ id, fn, args, due: env.now + Math.max(0, +ms || 0) }); return id; });
  put('clearTimeout', (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); });
  put('setInterval', () => 0);
  put('clearInterval', () => {});
  put('requestAnimationFrame', () => 0);
  put('cancelAnimationFrame', () => {});
  put('queueMicrotask', (fn) => { timers.push({ id: nextTimer++, fn, args: [], due: env.now }); });
  put('performance', { now: () => { tape.ev('now'); return env.now; }, timeOrigin: 1765627200000, mark() {}, measure() {}, getEntriesByName: () => [], getEntriesByType: () => [] });
  const RealDate = Date;
  class TapeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(1765627200000 + env.now); }
    static now() { return 1765627200000 + env.now; }
  }
  put('Date', TapeDate);
  let s = env.seed >>> 0 || 0x9e3779b9;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // ---- the window and the screen: as the step says (the phone rules read them)
  const winListeners = [];
  const media = (q) => {
    const k = String(q).trim().toLowerCase().replace(/\s+/g, ' ');
    if (k === '(pointer: coarse)' || k === '(any-pointer: coarse)') return !!env.coarse;
    if (k === '(pointer: fine)' || k === '(any-pointer: fine)') return !env.coarse;
    if (k === '(hover: none)') return !!env.coarse;
    if (k === '(hover: hover)') return !env.coarse;
    if (k === '(prefers-reduced-motion: reduce)') return false;
    if (k === '(prefers-color-scheme: dark)') return true;
    return false;
  };
  const matchMedia = (q) => ({ matches: media(q), media: String(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const win = {
    get devicePixelRatio() { return env.dpr; },
    get innerWidth() { return env.inner[0]; },
    get innerHeight() { return env.inner[1]; },
    matchMedia,
    addEventListener(type, fn) { winListeners.push([type, fn]); },
    removeEventListener(type, fn) { const i = winListeners.findIndex(([t, f]) => t === type && f === fn); if (i >= 0) winListeners.splice(i, 1); },
    location: { search: '', hash: '', href: 'https://pane-tape.invalid/', pathname: '/' },
    history: { replaceState() {}, pushState() {} },
    navigator: { userAgent: 'pane-tape', maxTouchPoints: 0, platform: 'pane-tape' },
  };
  put('window', win);
  put('matchMedia', matchMedia);
  Object.defineProperty(G, 'screen', { get: () => ({ width: env.screen[0], height: env.screen[1], availWidth: env.screen[0], availHeight: env.screen[1] }), configurable: true });
  Object.defineProperty(G, 'innerWidth', { get: () => env.inner[0], configurable: true });
  Object.defineProperty(G, 'innerHeight', { get: () => env.inner[1], configurable: true });
  Object.defineProperty(G, 'devicePixelRatio', { get: () => env.dpr, configurable: true });
  // ---- Path2D: its calls digested, read where it is used
  // (a path is told by what was asked of it: its calls digested, a path handed to it by its own digest. The proxy is
  // what the painters hold, so it is the proxy that is known as a path.)
  const PATHS = new WeakSet();
  const isPath = (x) => !!x && typeof x === 'object' && PATHS.has(x);
  const pathText = (p) => `path:${p.__h.count}:${p.__h.hex()}`;
  const feedArg = (h, x) => { if (isPath(x)) h.s(pathText(x)); else feed(h, x); };
  class Path2D {
    constructor(from) {
      const h = createHasher();
      if (from !== undefined) { h.s('from'); feedArg(h, from); }
      Object.defineProperty(this, '__h', { value: h });
      const p = new Proxy(this, {
        get(t, k) {
          if (k === '__h' || typeof k !== 'string') return t[k];
          return (...a) => { h.op(); h.s(k + '('); for (const x of a) { feedArg(h, x); h.s(','); } h.s(')'); };
        },
      });
      PATHS.add(p);
      label(p, 'path');
      return p;
    }
  }
  put('Path2D', Path2D);
  // ---- canvases
  const made = [];
  const nameOf = () => {
    const i = made.length;
    return env.names[i] || `canvas${i}`;
  };
  let internal = 0;   // (a canvas sized by a stand-in itself: chain-gl's ensureCanvasActive is not the pane's)
  function make2D(canvas) {
    const h = createHasher();
    const props = { ...CTX2D_PROPS };
    let grads = 0, dash = [];
    const ctxOf = {};
    const arg = (x) => (isPath(x) ? pathText(x) : x);
    const rec = (k, a) => {
      h.op(); h.s(k + '('); for (const x of a) { const y = arg(x); if (typeof y === 'string' && y.startsWith('path:')) h.s(y); else feed(h, y); h.s(','); } h.s(')');
      // (--full: each call on a line of its own, to read a difference; the digest lines stay as they are)
      if (tape.full) tape.ev(`  ${canvas.name}.${k}(${a.map((x) => { const y = arg(x); return typeof y === 'string' && y.startsWith('path:') ? y : textOf(y); }).join(', ')})`);
    };
    const special = {
      measureText: (text) => { const px = Number((/([\d.]+)px/.exec(String(props.font)) || [0, 10])[1]); const w = String(text).length * px * 0.55; return { width: w, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w, actualBoundingBoxAscent: px * 0.8, actualBoundingBoxDescent: px * 0.2, fontBoundingBoxAscent: px * 0.9, fontBoundingBoxDescent: px * 0.25 }; },
      getImageData: (_x, _y, w, hh) => ({ width: w | 0, height: hh | 0, data: new Uint8ClampedArray(Math.max(0, (w | 0) * (hh | 0) * 4)) }),
      createImageData: (w, hh) => ({ width: w | 0, height: hh | 0, data: new Uint8ClampedArray(Math.max(0, (w | 0) * (hh | 0) * 4)) }),
      getLineDash: () => dash.slice(),
      isPointInPath: () => false,
      isPointInStroke: () => false,
      isContextLost: () => false,
      getContextAttributes: () => ({ alpha: true }),
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, is2D: true, isIdentity: true }),
    };
    const gradient = (kind) => () => { const id = ++grads; const g = { addColorStop: (o, c) => { h.op(); h.s(`${kind}#${id}.stop(${num(o)},${c})`); } }; label(g, `${canvas.name}.${kind}#${id}`); return g; };
    special.createLinearGradient = gradient('lgrad');
    special.createRadialGradient = gradient('rgrad');
    special.createConicGradient = gradient('cgrad');
    special.createPattern = gradient('pattern');
    const fns = new Map();
    const ctx = new Proxy(ctxOf, {
      get(_t, k) {
        if (k === 'canvas') return canvas;
        if (typeof k !== 'string') return undefined;
        if (k in props) return props[k];
        if (!fns.has(k)) {
          fns.set(k, (...a) => {
            if (k === 'clearRect') { tape.ev(`clear ${canvas.name} ${a.map(num).join(',')}`); return undefined; }
            if (k === 'drawImage' && a[0] && a[0].__canvas) { tape.ev(`image ${a[0].name} -> ${canvas.name} ${a.slice(1).map(num).join(',')}`); return undefined; }
            if (k === 'setLineDash') dash = Array.from(a[0] || []);
            rec(k, a);
            return special[k] ? special[k](...a) : undefined;
          });
        }
        return fns.get(k);
      },
      set(_t, k, v) {
        if (typeof k !== 'string') return true;
        props[k] = v;
        h.op(); h.s(k + '='); feed(h, arg(v)); h.s(';');
        return true;
      },
      has: (_t, k) => k === 'canvas' || k in props,
    });
    label(ctx, 'ctx:' + canvas.name);
    tape.add2D({ name: canvas.name, h });
    return ctx;
  }
  function makeCanvas(name = nameOf()) {
    let w = 300, hgt = 150, two = null, gl = null;
    const listeners = new Map();
    const c = {
      __canvas: true, name, style: {}, className: '', hidden: false, id: '',
      get width() { return w; },
      set width(v) { v = Math.max(0, v | 0); if (!internal) tape.ev(`size ${name}.w ${v}`); w = v; },
      get height() { return hgt; },
      set height(v) { v = Math.max(0, v | 0); if (!internal) tape.ev(`size ${name}.h ${v}`); hgt = v; },
      getBoundingClientRect: () => ({ left: 0, top: 0, x: 0, y: 0, width: env.W, height: env.H, right: env.W, bottom: env.H }),
      getContext(kind) {
        if (kind === '2d') { if (gl) return null; return two || (two = make2D(c)); }
        if (kind === 'webgl2') { if (two || env.noWebGL2) return null; return gl || (gl = label(makeQuietGL(), 'gl')); }
        return null;
      },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      removeEventListener(type, fn) { const l = listeners.get(type); if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } },
      fire(type) { for (const fn of [...(listeners.get(type) || [])]) fn({ type, preventDefault() {}, stopPropagation() {} }); },
      setAttribute() {}, removeAttribute() {}, remove() {}, setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false,
      focus() {}, blur() {},
      parentElement: null,
    };
    c.parentElement = { insertBefore() {}, appendChild() {}, removeChild() {}, style: {} };
    made.push(c);
    label(c, 'canvas:' + name);
    return c;
  }
  const doc = {
    createElement: (tag) => (String(tag).toLowerCase() === 'canvas' ? makeCanvas() : { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} } }),
    addEventListener() {}, removeEventListener() {},
    hidden: false, visibilityState: 'visible',
    getElementById: () => null,
    body: { appendChild() {}, style: {} },
    // The recorder's canvas occupies the whole window, without bleed mode.
    documentElement: { style: {}, classList: { contains: () => false } },
  };
  put('document', doc);
  return {
    makeCanvas, canvases: made,
    fireWindow(type) { for (const [t, fn] of [...winListeners]) if (t === type) fn({ type }); },
    runTimers() {
      for (let guard = 0; guard < 10000 && timers.length; guard++) {
        timers.sort((a, b) => a.due - b.due || a.id - b.id);
        const t = timers.shift();
        t.fn(...t.args);
      }
    },
    internally(fn) { internal++; try { return fn(); } finally { internal--; } },
  };
}

// ---------------------------------------------------------------------------------------------------- the module hooks

/**
 * canUseChainGL (src/disc.js), which walks the collar and has no effect, is asked where it stands (spec-painters.md,
 * section 3: it "stays where it is"): each call is a line, `ask canUseChainGL #<the collar> -> yes|no`. Its definition
 * is wrapped in the text the module is loaded from; the wrapper hands the collar and the answer to the tape and gives
 * the answer back. Gives { text, counted }: counted false where the definition is not found (the tape says so on its
 * first line, so that a tree that moved it parts from one that did not at once, by name).
 */
export const CAN_USE_DEF = 'const canUseChainGL = (collar) => {';
export function countCanUse(text) {
  const at = text.indexOf(CAN_USE_DEF);
  if (at < 0 || text.indexOf(CAN_USE_DEF, at + 1) >= 0) return { text, counted: false };
  const wrap = 'const canUseChainGL = (collar) => globalThis.__paneTape.canUse(collar, canUseChainGL__paneTape(collar)); const canUseChainGL__paneTape = (collar) => {';
  return { text: text.slice(0, at) + wrap + text.slice(at + CAN_USE_DEF.length), counted: true };
}

/**
 * The tree's src/pattern.js and src/domain-gl.js are served through a module of the tape's that takes everything from
 * the real one and wraps three names; src/disc.js may be served from a text (a spoiled copy), and so may any file of
 * src/ (`srcTexts`, by its path under src/: the test's spoiled painters); src/disc.js is served with canUseChainGL
 * counted (countCanUse). Nothing is written.
 */
function installHooks(root, { discText = null, srcTexts = null, onDisc = () => {} }) {
  const srcUrl = pathToFileURL(path.join(root, 'src') + path.sep).href;
  const discUrl = srcUrl + 'disc.js', patternUrl = srcUrl + 'pattern.js', domainUrl = srcUrl + 'domain-gl.js';
  const texts = new Map(Object.entries(srcTexts || {}).map(([rel, t]) => [srcUrl + rel.split(path.sep).join('/'), t]));
  const REAL = '?pane-tape-real';
  const virtual = {
    'pane-tape:pattern': `import * as real from ${JSON.stringify(patternUrl + REAL)};
export * from ${JSON.stringify(patternUrl + REAL)};
export function setUhpViewport(vp) { globalThis.__paneTape.uhpViewport(vp); return real.setUhpViewport(vp); }
export function setUhpCollarForTiles(tiles, info) { globalThis.__paneTape.uhpCollar(tiles, info); return real.setUhpCollarForTiles(tiles, info); }
`,
    'pane-tape:domain-gl': `export * from ${JSON.stringify(domainUrl + REAL)};
export function createDomainGLPass(gl, vao, chain) { return globalThis.__paneTape.makePass(gl, vao, chain); }
`,
  };
  registerHooks({
    resolve(specifier, context, next) {
      const r = next(specifier, context);
      if (r.url === patternUrl) return { ...r, url: 'pane-tape:pattern', format: 'module', shortCircuit: true };
      if (r.url === domainUrl) return { ...r, url: 'pane-tape:domain-gl', format: 'module', shortCircuit: true };
      return r;
    },
    load(url, context, next) {
      if (virtual[url]) return { format: 'module', source: virtual[url], shortCircuit: true };
      if (url === discUrl) {
        const text = discText !== null ? discText : texts.has(url) ? texts.get(url) : fs.readFileSync(fileURLToPath(url), 'utf8');
        const c = countCanUse(text);
        onDisc(c.counted);
        return { format: 'module', source: c.text, shortCircuit: true };
      }
      if (texts.has(url)) return { format: 'module', source: texts.get(url), shortCircuit: true };
      return next(url, context);
    },
  });
  return { discUrl };
}

// ---------------------------------------------------------------------------------------------------- chain-gl, scripted

const NO_INFO = () => ({ blurActive: false, blurPasses: 0, blurTaps: 0, effectiveTaps: 0, blurSteps: 0, blurJitter: false });
const NO_DREW = () => ({ drewCones: false, drewLines: false, drewSegs: false, drewIdeal: false, drewOverlay: false, drsScale: 1 });

/**
 * chain-gl's members replaced: the four tries answer as the step says (`A().strands`, `.blur`, `.mesh`, `.sphere`,
 * `.reproj`), and the state the pane reads back is kept by chain-gl's own rules (src/chain-gl.js, the object it
 * returns): the canvas shown or hidden, the sharp anchor, the blur's meta and the marks' meta.
 */
function scriptChain(chain, { tape, page, A, glCanvas }) {
  const st = { active: false, anchor: null, blur: NO_INFO(), drew: NO_DREW(), marksInTex: true, pxPerCss: 0, ppt: 1, face: 0 };
  const resetBlur = () => { st.blur = NO_INFO(); };
  const resetDrew = (marksInTex = true) => { st.drew = NO_DREW(); st.marksInTex = marksInTex; };
  const activate = (W, H, dpr) => {
    page.internally(() => {
      const w = Math.max(2, Math.round(W * dpr)), h = Math.max(2, Math.round(H * dpr));
      if (glCanvas.width !== w || glCanvas.height !== h) { glCanvas.width = w; glCanvas.height = h; }
    });
    st.active = true;
  };
  const setBlur = (b, motion) => {
    st.blur = b && b.on
      ? { blurActive: true, blurPasses: b.passes || (motion && motion.passes === 1 ? 1 : 2), blurTaps: b.taps || (motion && motion.taps) || 12, effectiveTaps: b.taps || 12, blurSteps: 1, blurJitter: false }
      : NO_INFO();
  };
  const info = () => ({
    preparedTaps: 0,
    blurActive: st.blur.blurActive, blurTaps: st.blur.blurTaps, effectiveTaps: st.blur.effectiveTaps,
    blurPasses: st.blur.blurPasses, passes: st.blur.blurPasses, blurSteps: st.blur.blurActive ? st.blur.blurSteps : 0,
    blurJitter: false, jitter: false,
    marksInTex: st.marksInTex, drewCones: st.drew.drewCones, drewLines: st.drew.drewLines,
    drewSegs: st.drew.drewSegs, drewIdeal: st.drew.drewIdeal, drewOverlay: st.drew.drewOverlay,
    drsScale: st.drew.drsScale, pxPerCss: st.pxPerCss, sphereFaceSize: st.face, sphereBaseFaceSize: st.face,
    ppt: st.face > 0 ? st.ppt : +(1 / Math.max(0.25, st.drew.drsScale || 1)).toFixed(3),
  });
  const answer = (drew) => { tape.ev(drew ? '-> drew' : '-> no'); return drew; };
  chain.isReady = () => !!A().ready;
  chain.isActive = () => st.active;
  chain.hasSharpAnchor = () => !!(A().ready && st.anchor);
  chain.getGL = () => { tape.ev('chain getGL'); return A().ready ? label({}, 'gl-of-chain') : null; };
  chain.getEmptyVao = () => { tape.ev('chain getEmptyVao'); return A().ready ? label({}, 'vao-of-chain') : null; };
  chain.setVisible = (on) => {
    tape.ev('vis ' + (on ? 1 : 0));
    if (!on) { st.anchor = null; st.face = 0; st.ppt = 1; resetBlur(); resetDrew(true); }
    st.active = !!on;
  };
  chain.invalidateSharpAnchor = () => { tape.ev('anchor drop'); st.anchor = null; };
  chain.prepare2DTargets = (...a) => { tape.ev('prep2D ' + tape.val(a)); };
  chain.prewarmAll = (...a) => { tape.ev('prewarm ' + tape.val(a)); return !!A().ready; };
  chain.warmPixelProbe = () => { tape.ev('warm probe'); };
  chain.warmSphereMarks = (args) => { tape.ev('warm sphere-marks ' + tape.val(args)); return !!A().ready; };
  chain.redraw = () => { tape.ev('chain redraw'); };
  chain.blurInfo = () => { tape.ev('ask blurInfo'); return info(); };
  chain.render = (args) => {
    tape.ev('try strands-gl ' + tape.val(args));
    const s = A().strands || {};
    st.face = 0;
    if (!A().ready || !s.draw) return answer(false);
    activate(args.W, args.H, args.dpr);
    setBlur(s.blur, args.motion);
    st.drew = { drewCones: !!s.cones, drewLines: !!s.lines, drewSegs: !!s.segs, drewIdeal: !!s.ideal, drewOverlay: !!s.overlay, drsScale: s.drs || 1 };
    st.marksInTex = true;
    st.pxPerCss = args.dpr;
    st.anchor = s.anchor ? { W: args.W, H: args.H, dpr: args.dpr, drew: { ...st.drew } } : null;
    return answer(true);
  };
  chain.blurCanvas2D = (args) => {
    const mesh = !!args.paintMesh;
    tape.ev(`try ${mesh ? 'mesh' : '2d-blur'} ` + tape.val(args));
    st.anchor = null;
    st.face = 0;
    const s = (mesh ? A().mesh : A().blur) || {};
    const fail = (marks = false) => { resetBlur(); resetDrew(marks || st.marksInTex); return answer(false); };
    if (!A().ready || !s.reach) return fail();
    activate(args.W, args.H, args.dpr);
    if (mesh) {
      const w = Math.max(2, Math.round(args.W * args.dpr)), h = Math.max(2, Math.round(args.H * args.dpr));
      if (!args.paintMesh(label({}, 'gl-of-chain'), label({}, 'mesh-fbo'), w, h)) return fail(true);
    }
    if (!s.draw) return fail(true);
    setBlur({ on: true, passes: s.passes, taps: s.taps }, args.motion);
    const m = mesh && args.marks ? (s.marks || {}) : null;
    st.drew = { drewCones: m ? !!m.cones : true, drewLines: m ? !!m.lines : false, drewSegs: m ? !!m.segs : false, drewIdeal: m ? !!m.ideal : false, drewOverlay: !!m, drsScale: args.patScale === undefined ? 1 : args.patScale };
    st.pxPerCss = mesh ? Math.max(2, Math.round(args.W * args.dpr)) / Math.max(1, args.W) : (args.sourceCanvas ? args.sourceCanvas.width : 0) / Math.max(1, args.W);
    return answer(true);
  };
  // (whether its shutter would open, asked before a picture is painted for it since Thu 24 Dec 2026: the script's `reach` of that try)
  chain.opens2D = (args) => {
    tape.ev('ask opens2D ' + tape.val(args));
    const opens = !!(A().ready && (A().blur || {}).reach);
    tape.ev(opens ? '-> yes' : '-> no');
    return opens;
  };
  chain.renderSphere = (args) => {
    tape.ev('try sphere-gl ' + tape.val(args));
    st.anchor = null;
    const s = A().sphere || {};
    if (!A().ready || !s.draw || !args || !args.W || !args.H) return answer(false);
    activate(args.W, args.H, args.dpr);
    setBlur(s.blur ? { on: true, passes: 2, taps: 12 } : null, args.motion);
    st.marksInTex = s.marksInTex !== false;
    st.drew = { drewCones: true, drewLines: true, drewSegs: true, drewIdeal: false, drewOverlay: true, drsScale: 1 };
    st.pxPerCss = args.dpr;
    st.face = s.face || 512;
    st.ppt = s.ppt || 1;
    return answer(true);
  };
  chain.reproject = (args) => {
    tape.ev('try reproj ' + tape.val(args));
    const s = A().reproj || {};
    const a = st.anchor;
    if (!A().ready || !a || !args.reprojPsu || !args.W || !args.H || a.W !== args.W || a.H !== args.H || a.dpr !== args.dpr || !s.draw) return answer(false);
    st.active = true;
    setBlur(s.blur ? { on: true, passes: 2, taps: 12 } : null, args.motion);
    st.drew = { ...a.drew };
    st.face = 0;
    return answer(true);
  };
  return st;
}

/** A folding pass whose answers are the step's (`A().pass`). */
function scriptedPass(n, { tape, A }) {
  const pass = {
    isReady: () => A().pass.ready !== false,
    canRender: (opts) => { tape.ev('ask folding.can ' + tape.val(opts)); const can = !!A().pass.can; tape.ev(can ? '-> yes' : '-> no'); return can; },
    render: (opts) => {
      tape.ev('try folding ' + tape.val(opts));
      const p = A().pass;
      if (!p.draw) { tape.ev('-> no ' + (p.reason || 'bake-failed')); return { rendered: false, reason: p.reason || 'bake-failed' }; }
      tape.ev('-> drew');
      const i = p.info || {};
      return { rendered: true, blurActive: !!i.blur, drewCones: !!i.cones, drewLines: !!i.lines, drewSegs: !!i.segs, drewIdeal: !!i.ideal, drewOverlay: !!i.overlay, drsScale: i.drs || 1, ...(i.ppt ? { ppt: i.ppt } : null), ...(i.atlasPpt ? { atlasPpt: i.atlasPpt } : null) };
    },
    warm: (opts) => { tape.ev('warm folding ' + tape.val(opts)); return !!A().pass.can; },
    isCrisp: (opts) => { tape.ev('ask folding.crisp ' + tape.val(opts)); return !!A().pass.crisp; },
    isCoarse: (opts) => { tape.ev('ask folding.coarse ' + tape.val(opts)); return !!A().pass.coarse; },
    invalidateCache: () => { tape.ev('folding invalidate'); },
    cacheStats: () => ({ n }),
  };
  return label(pass, 'pass#' + n);
}

// ---------------------------------------------------------------------------------------------------- the recorder

/**
 * One run of the script on one tree, in this thread. `run`: { seed, pane, steps, block } (pane-cells.mjs paneScript),
 * or `script`: { pane, steps, seed } given whole;
 * `clocksBlock`: the text of page.js's block around the pane, or '' to play with no Clocks block; `discText`: a text
 * for the tree's src/disc.js (a spoiled copy); `srcTexts`: texts for other files of src/, by their paths under it (the
 * test's spoiled painters); `against`: a tape's lines, to stop at the first that differs.
 * Gives { lines, throws, steps } or throws Seen.
 */
export async function recordRun({ root: rootGiven, run = null, script: given = null, clocksBlock = '', discText = null, srcTexts = null, against = null, full = false }) {
  // (the tree by its real path: Node loads a module by the real path of its file, and the hooks know the tree's files
  // by their addresses. A tree named through a link (macOS's /tmp and /var are links) was loaded with no hook at all:
  // disc.js as it is on the disk, whatever text was handed for it, no folding pass of the script's, canUseChainGL not
  // counted: `--disc <a spoiled copy> --root <a link>` gave one tape. Until Mon 14 Dec 2026)
  const root = fs.realpathSync(rootGiven);
  const script = given || (await import('./pane-cells.mjs')).paneScript(run);
  const env = { ...script.pane, screen: script.pane.screen.slice(), inner: script.pane.inner.slice(), now: 1000, seed: given ? (given.seed || 1) : run.seed };
  env.names = ['c2', 'pool0', 'pool1', 'pool2', 'gl'];
  const tape = createTape({ against, full });
  const page = installPage(env, tape);
  let canUseCounted = null;
  installHooks(root, { discText, srcTexts, onDisc: (counted) => { canUseCounted = counted; } });
  // what the step in hand answers (set before each step)
  let answers = script.steps.length ? script.steps[0].a || {} : {};
  const A = () => answers;
  let passes = 0;
  globalThis.__paneTape = {
    uhpViewport: (vp) => tape.ev('uhp viewport ' + tape.val(vp)),
    uhpCollar: (tiles, info) => tape.ev(`uhp collar ${tiles ? (LABELS.get(tiles) || 'tiles') : 'none'} ` + tape.val(info)),
    makePass: () => { tape.ev('make folding pass'); return scriptedPass(++passes, { tape, A }); },
    canUse: (collar, yes) => { tape.ev(`ask canUseChainGL ${tape.val(collar)} -> ${yes ? 'yes' : 'no'}`); return yes; },
  };
  const src = (rel) => import(pathToFileURL(path.join(root, 'src', rel)).href);
  const [discMod, modelMod, patternMod, collarsH, printsMod, flagsMod, sceneMod, euc, eucChart, chartMod, commasMod, motionMod, marksMod, hyp] = await Promise.all([
    src('disc.js'), src('model.js'), src('pattern.js'), src('collars-h.js'), src('prints.js'), src('flags.js'), src('page-scene.js'),
    flatOf(src), src('euclid-chart.js'), src('chart.js'), src('commas.js'), src('vendor/motion/motion-60hz.js'), src('marks.js'), src('hyp.js'),
  ]);
  if (typeof patternMod.setSceneDefer === 'function') patternMod.setSceneDefer((fn) => setTimeout(fn, 0));
  // (src/disc.js must have been loaded through the hooks: else no tape of this tree is the tool's, and a text handed for
  // disc.js was never played. Nothing is recorded then: the run could not be played)
  if (canUseCounted === null) throw new Error(`src/disc.js of ${root} was not loaded through the tape's hooks: nothing it records would be this tool's tape`);
  // (whether canUseChainGL's calls are on this tape: a tree where it is not found parts from one where it is, here)
  tape.ev(canUseCounted ? 'canUseChainGL counted' : 'canUseChainGL NOT FOUND in src/disc.js: its calls are not on this tape');

  // the pane, as page.js makes it: #c2, then the disc (its three pools, chain-gl's canvas)
  const c2 = page.makeCanvas('c2');
  const D = discMod.createDisc(c2, {});
  label(D, 'disc');
  const chain = D.getChainGL();
  const glCanvas = page.canvases.find((c) => c.name === 'gl') || null;
  let chainState = null;
  if (chain) chainState = scriptChain(chain, { tape, page, A, glCanvas });
  // the Clocks: page.js's block around the pane, with a stand-in for clocksView
  const clocksView = {
    isOn: () => { const on = !!(A().clocks && A().clocks.on); tape.ev('clocks isOn? -> ' + (on ? 1 : 0)); return on; },
    paintInto: (g) => {
      tape.ev('clocks paintInto ' + (LABELS.get(g) || '?'));
      // (the scrolls drawn: a mark the canvas's digest keeps)
      if (g) { g.fillStyle = '#c10c50'; g.fillRect(1, 2, 3, 4); }
    },
    paintMesh: (gl, fbo, w, h) => { const ok = !!(A().clocks && A().clocks.mesh); tape.ev(`clocks paintMesh ${w}x${h} -> ${ok ? 1 : 0}`); return ok; },
    shuttered: () => { const c = A().clocks || {}; if (!tape.quiet) tape.ev('clocks shuttered?'); return c.shuttered || 0; },
    exposedMarks: () => !!(A().clocks && A().clocks.exposed),
    shutterSteps: () => (A().clocks && A().clocks.steps) || 0,
    shutterPasses: () => (A().clocks && A().clocks.passes) || 2,
    setOn: (on, scrolls) => tape.ev(`clocks setOn ${on ? 1 : 0} ${scrolls ? 1 : 0}`),
    sync: (o) => tape.ev(`clocks sync ${o ? `under=${o.underPaint ? (LABELS.get(o.underPaint) || o.underPaint.name || 'fn') : '-'} mesh=${o.underMesh ? (LABELS.get(o.underMesh) || o.underMesh.name || 'fn') : '-'} overlay=${o.sphereOverlay ? (LABELS.get(o.sphereOverlay) || '?') : '-'}` : 'none'}`),
  };
  label(clocksView.paintMesh, 'clocks.paintMesh');
  const clocksSync = () => { const c = A().clocks || {}; clocksView.setOn(!!c.layout, !!c.scrolls); };
  const $ = (id) => (id === 'c2' ? c2 : null);
  // (what the block takes from another module, by its name there; a tree from before Thu 24 Dec 2026 has none and asks for none)
  const { blurInfoUnder } = await src('pane-report.js').catch(() => ({}));
  if (clocksBlock) new Function('disc', 'clocksView', 'clocksSync', '$', 'blurInfoUnder', clocksBlock)(D, clocksView, clocksSync, $, blurInfoUnder);

  // the surfaces, made once each (the same model, scene and collar objects are handed again, as the page does)
  const lib = { modelMod, patternMod, collarsH, printsMod, sceneMod, euc, eucChart, chartMod, commasMod, motionMod, marksMod, hyp };
  const cache = new Map();
  const readers = () => tape.quietly(() => ({
    path: D.renderPath(), blur: D.blurInfo(), lod: D.lodInfo(), lodState: D.lodState(), chainGL: D.chainGL(), rimOnly: D.canReprojectGL(),
    shown: D.marksShown(), commas: D.commaStats(), names: D.names(), pending: D.namesPending(), fading: D.fading(),
  }));
  let throws = 0;
  const ctx = { D, tape, page, env, lib, cache, c2, chain, chainState, flagsMod, A };
  for (let i = 0; i < script.steps.length; i++) {
    const step = script.steps[i];
    answers = step.a || answers;
    env.now += step.dt || 0;
    tape.mark(`${i} ${step.label || step.op}`);
    try {
      playStep(step, ctx);
    } catch (e) {
      if (e instanceof Seen) throw e;
      throws++;
      tape.ev(`throw ${e && e.name}: ${String(e && e.message).split('\n')[0].slice(0, 200)}`);
    }
    try {
      const r = readers();
      tape.ev(`read path ${r.path}`);
      tape.ev(`read blur ${textOf(r.blur)}`);
      tape.ev(`read lod ${textOf(r.lod.patScale)} ${digestOf(r.lod)}`);
      tape.ev(`read lodState ${textOf(r.lodState)}`);
      tape.ev(`read chainGL ${r.chainGL} rimOnly ${r.rimOnly}`);
      tape.ev(`read shown ${textOf(r.shown)}`);
      tape.ev(`read commas ${textOf(r.commas)}`);
      tape.ev(`read names ${r.names.length} ${digestOf(r.names)} pending ${r.pending} fading ${r.fading}`);
      if (step.readMarks) tape.ev(`read marks ${digestOf(tape.quietly(() => D.marks()))}`);
    } catch (e) {
      if (e instanceof Seen) throw e;
      throws++;
      tape.ev(`throw reading: ${e && e.name}: ${String(e && e.message).split('\n')[0].slice(0, 200)}`);
    }
    page.runTimers();
  }
  tape.end();
  return { lines: tape.lines, throws, steps: script.steps.length };
}

// ---------------------------------------------------------------------------------------------------- a step

/** A surface of the script, made by the tree's own modules as the page makes it: the model, its features, scenes, collars. */
function surfaceOf(name, { lib, cache }) {
  if (cache.has(name)) return cache.get(name);
  const { modelMod } = lib;
  const m = modelMod.makeModel(modelMod.parseSignature(name));
  label(m, 'model:' + name);
  if (m.st) label(m.st, 'st:' + name);
  const feats = modelMod.featuresOf(m);
  const s = { name, m, feats, scenes: new Map(), sceneRs: new Map(), collars: new Map(), pans: 0 };
  cache.set(name, s);
  return s;
}

/** The collar a print gives (page-scene.js chainOf, for the prints the script names). */
function collarOf(s, print, lib) {
  if (s.collars.has(print)) return s.collars.get(print);
  const { m, feats } = s;
  const { collarsH, printsMod, patternMod, sceneMod } = lib;
  let out = [];
  if (m.kind === 'B' || print === 'none') out = [];
  else if (print === 'chain') {
    if (m.kind === 'H') { const starts = {}; for (const x of feats) starts[x.key] = 0; out = sceneMod.rimsMapToCollar(collarsH.rims(m, starts), feats); }
    else out = patternMod.collars(m, undefined, m.kind === 'E' ? feats.map(() => 0) : null);
  } else if (print === 'outlines') {
    if (m.kind === 'H') { const starts = {}; for (const x of feats) starts[x.key] = 0; const made = printsMod.voronoiOutlineOf(m, starts); out = feats.map((x) => made[x.key] || null); out.outlineOnly = true; }
    else out = printsMod.voronoiOutlineOf(m, feats.map(() => 0));
  } else if (print === 'odd') {
    // (strands chain-gl cannot draw: the chain's own, each given a look of a print chain-gl has no program for)
    const base = collarOf(s, 'chain', lib);
    out = base.map((p) => { if (!p) return p; const q = Object.assign(p.slice(), p); q.look = 'ribbon'; const got = [q]; got.strands = true; return got; });
  } else {
    if (m.kind === 'H') { const starts = {}; for (const x of feats) starts[x.key] = 0; const made = printsMod.printOf(m, starts, print); out = feats.map((x) => made[x.key] || null); }
    else out = printsMod.printOf(m, feats.map(() => 0), print);
  }
  label(out, `collar:${s.name}:${print}`);
  out.forEach((g, f) => {
    if (!g || typeof g !== 'object') return;
    label(g, `collar:${s.name}:${print}[${f}]`);
    if (g.strands) g.forEach((q, j) => label(q, `collar:${s.name}:${print}[${f}][${j}]`));
  });
  s.collars.set(print, out);
  return out;
}

/**
 * A collar made while a slider moves (pattern.js collars with { fast: true }: the list says `fast`, as the page's
 * worker's does), or one whose rims say it each ('parts'): a copy of the collar, made once.
 */
function fastCollarOf(s, print, lib, how) {
  const k = `${print}:fast:${how}`;
  if (s.collars.has(k)) return s.collars.get(k);
  const base = collarOf(s, print, lib);
  const out = base.slice();
  if (how === 'parts') out.forEach((g, f) => { if (g && typeof g === 'object') { const q = Object.assign(g.slice(), g); q.fast = true; out[f] = label(q, `collar:${s.name}:${k}[${f}]`); } });
  else Object.defineProperty(out, 'fast', { value: true, enumerable: false, configurable: true, writable: true });
  label(out, `collar:${s.name}:${k}`);
  s.collars.set(k, out);
  return out;
}

/**
 * The parts of a scene named, each list and each thing in it: the scene is the cell's, made once and never changed,
 * so a part handed to a painter is told by which part it is (a list the pane filters is a new list, of named things).
 */
function labelParts(sc, name) {
  for (const k of Object.keys(sc)) {
    const v = sc[k];
    if (!Array.isArray(v)) continue;
    label(v, `${name}.${k}`);
    for (let i = 0; i < v.length; i++) if (v[i] && typeof v[i] === 'object') label(v[i], `${name}.${k}[${i}]`);
  }
}

const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** The options the page hands the pane for a draw, from the step's view (what draw2 builds: page-draw2-plane.js optionsOf). */
function optionsOf(v, ctx) {
  const { D, lib } = ctx;
  const s = surfaceOf(v.sig, ctx);
  const { m, feats } = s;
  if (m.kind === 'B') {
    // (page-draw2.js, drawBad)
    return { kind: 'B', bad: lib.modelMod.badDiagram(m.st), scene: { kind: 'B', cones: [], lines: [] }, collar: [], colors: feats.map((x) => x.color), names: v.names ? feats.map((x) => x.name) : [], dark: !!v.dark, zoom: v.zoom || 1 };
  }
  // the scene within the pane's radius, made once for a chart, a zoom and a size (and handed again: the page's stale scene)
  const key = `${v.chart}|${v.zoom || 1}|${ctx.env.W}x${ctx.env.H}|${v.empty ? 'empty' : 'full'}|p${s.pans}`;
  const sceneOf = (k, make) => {
    let sc = s.scenes.get(k);
    if (!sc) { sc = make(); label(sc, `scene:${s.name}:${k}`); labelParts(sc, `scene:${s.name}:${k}`); if (sc.tiles) label(sc.tiles, `tiles:${s.name}:${k}`); s.scenes.set(k, sc); }
    return sc;
  };
  const sc = sceneOf(key, () => {
    if (v.empty) return { kind: m.kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] };   // page-scene.js makeEmptyScene
    const R = m.kind === 'S' ? 2 : D.radius();
    s.sceneRs.set(key, R);
    return lib.patternMod.scene(m, R);
  });
  const collar = v.fastCollar ? fastCollarOf(s, v.print || 'none', lib, v.fastCollar) : collarOf(s, v.print || 'none', lib);
  const orders = feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0));
  if (v.rings && orders.length) orders[0] = 12;
  const names = feats.map((x) => (v.names ? x.name : null));
  const sel = { cones: new Set(v.selCones || []), cuts: new Set(m.kind === 'S' ? [] : v.selCuts || []) };
  if (m.kind === 'S') {
    // (page-draw2-sphere.js, drawSphere: no chart and no folding painter; the view's scene left out when GL draws the canonical one)
    const canon = sceneOf('canon', () => lib.patternMod.scene({ kind: 'S', st: { ...m.st, view: ID3.slice() } }, 2));
    return {
      kind: 'S', sphereChart: v.chart, peircePan: v.pan ? [0.12, -0.07] : m.st.peircePan, scene: v.skipView ? null : sc, sphereCanonScene: v.canon ? canon : null,
      sphereView: m.st.view, sphereCommas: v.commas ? sphereCommasOf(s, lib) : null, sphereWeave: null,
      woven: v.weave === 'kagome', collar, ribbon: lib.patternMod.ribOf(m), colors: feats.map((x) => x.color), orders,
      sel, names, dark: !!v.dark, motion: motionOf(v.motion, m.kind), rest: v.rest, fluid: !!v.fluid, marks: v.marks !== false, zoom: v.zoom || 1,
      ...(v.under === 'paint' || v.under === 'mesh' || v.under === 'meshNo' ? { underPaint: ctx.under.paint } : null),
      // (a caller that says the chart by \`chart\`, which the pane's head takes for a sphere's too; one that skips the overlay)
      ...(v.chartKey ? { chart: v.chart, sphereChart: undefined } : null),
      ...(v.skip ? { fluidOverlaySkip: true } : null),
    };
  }
  const sub = m.kind === 'E' ? (lib.eucChart.euclidSubtype(m) || 'wallpaper') : null;
  const uhpAngle = m.kind === 'H' ? lib.chartMod.defaultUhpAngle(m) + (v.turned ? 0.3 : 0) : 0;
  const o = {
    kind: m.kind, chart: v.chart, uhpAngle, scene: sc,
    ...(m.kind === 'E' ? { euclidSubtype: sub, riemannView: riemannViewOf(v, sub, lib), cellScale: D.cellScale } : null),
    collar, levelGap: v.levelGap || 0,
    commas: commasArgOf(v.commas, s, sc, lib),
    colors: feats.map((x) => x.color), orders,
    markUnit: v.markUnit ? markUnitOf(s, sc, lib) : null, sel, mark: v.mark ? new Set(v.mark) : null,
    preview: v.preview ? previewOf(s, sc) : null,
    names,
    carryNames: !!v.carryNames,
    rest: v.rest, dark: !!v.dark, over: !!v.over, cutInk: v.cutInk ? '#d0453b' : null,
    motion: motionFor(v, ctx, m, uhpAngle),
    lod: v.lod || 0, drsTier: v.drsTier || 0, fluid: !!v.fluid, fluidOverlaySkip: !!v.skip, marks: v.marks !== false, zoom: v.zoomNear ? nearZoom(v, ctx, m) : v.zoom || 1, sceneR: v.sceneR && !v.empty ? (s.sceneRs.get(key) || 0) : 0,
    captureSharp: !!v.captureSharp,
    // (the figure's angle and the Fluid's domain, which draw2 hands (page-draw2-plane.js: `theta: thetaNow, domain:
    // fluidDomainNow`) and the folding pass is handed through buildDomOpts: on the views that say so, since the third
    // look of Mon 14 Dec 2026 (its R3-S1); null on every other, as before, so that no earlier line moves)
    model: m, theta: v.theta ? thetaOf(s) : null, domain: v.domain ? fluidDomainOf(s) : null, print: v.print || 'none', st: m.st,
    useDomainGL: v.useDomainGL,
  };
  if (v.omitCentres) o.omitGen = { omit: { kind: m.kind, hasCentre: true, hasPoint: () => true } };
  if (v.commas === 'absent') delete o.commas;                  // (a caller that hands no commas: the tests, the bad orbifold's draw)
  if (m.kind === 'E' && v.euclidKey) { o.euclidChart = o.chart; delete o.chart; }   // (the chart said by its other key)
  if (v.weave) { o.weave = weaveOf(s, key, sc, v.weave); o.woven = v.weave === 'kagome'; }
  if (v.coarseCollar) o.coarseCollar = true;
  if (v.under === 'paint' || v.under === 'mesh' || v.under === 'meshNo') {
    o.underPaint = ctx.under.paint;
    if (v.under === 'mesh') o.underMesh = ctx.under.mesh;
    if (v.under === 'meshNo') o.underMesh = ctx.under.meshNo;
  }
  return o;
}

/**
 * The figure's angle, a number for each feature (page-figures.js figureTheta: print.theta, the shifts added), some of them not
 * 0: its numbers are on the tape (the folding pass's options are digested whole).
 */
function thetaOf(s) {
  return s.feats.map((_, i) => (i % 2 === 0 ? +(0.25 + 0.05 * i).toFixed(2) : 0));
}

/** A stand-in for the Fluid's domain (fluid.domain()), named: nothing reads it but the folding pass, which is scripted. */
function fluidDomainOf(s) {
  if (!s.fluidDomain) s.fluidDomain = label({ kind: s.m.kind, of: s.name }, `fluid-domain:${s.name}`);
  return s.fluidDomain;
}

/** How large each feature's marks are drawn (marks.js markUnits, as draw2 makes them when it needs them), once a scene. */
function markUnitOf(s, sc, lib) {
  if (!s.markUnits) s.markUnits = new Map();
  if (!s.markUnits.has(sc)) s.markUnits.set(sc, label(lib.marksMod.markUnits(sc.cones || [], s.feats.length, s.m.kind === 'H'), `markUnit:${LABELS.get(sc)}`));
  return s.markUnits.get(sc);
}

/** The Riemann sphere's turn as the hand left it: the surface's own view, or that turned 0.3 about the axis. */
function riemannViewOf(v, sub, lib) {
  const R = lib.eucChart.defaultRiemannView(sub);
  if (!v.turnView) return R;
  const c = Math.cos(0.3), s = Math.sin(0.3), Z = [c, -s, 0, s, c, 0, 0, 0, 1], out = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) out[3 * i + j] += Z[3 * i + k] * R[3 * k + j];
  return out;
}

/** Weave groups along the scene's own lines, made once for a scene (page-weave.js weaveOf hands { color, lines, on, over }). */
function weaveOf(s, key, sc, kind) {
  const k = `weave:${kind}:${key}`;
  if (s.weaves && s.weaves.has(k)) return s.weaves.get(k);
  if (!s.weaves) s.weaves = new Map();
  const lines = (sc.lines || []).slice(0, 8).map((l, i) => ({ ...l, half: 0.04 + 0.01 * (i % 3) }));
  const groups = [{ color: '#445566', lines, on: false, over: [], classes: [] }, { color: '#aa5533', lines: lines.slice(0, 3), on: true, over: [], classes: [] }];
  label(groups, `${k}@${s.name}`);
  groups.forEach((g, i) => label(g, `${k}@${s.name}[${i}]`));
  s.weaves.set(k, groups);
  return groups;
}

/** What draw2 hands as commas (page-draw2-plane.js figuresOf): none (EMPTY_COMMAS), the figures, the figures bare, or nothing at all. */
function commasArgOf(how, s, sc, lib) {
  if (!how) return s.noCommas || (s.noCommas = label({ polys: [], frames: [], size: [], usesRims: [] }, 'EMPTY_COMMAS'));
  if (how === 'absent') return undefined;
  const c = commasOf(s, sc, lib);
  if (how !== 'bare') return c;
  return s.bareCommas || (s.bareCommas = label({ ...c, polys: c.polys.map(() => null) }, `commas-bare:${s.name}`));
}

/** The sphere's commas, as draw2 makes them (sphere.js commasSphere, through commas.js). */
function sphereCommasOf(s, lib) {
  if (!s.sphereCommas) s.sphereCommas = label(lib.commasMod.commasSphere(s.m.st, 'commas'), `sphere-commas:${s.name}`);
  return s.sphereCommas;
}

function commasOf(s, sc, lib) {
  if (s.commas) return s.commas;
  // (a flat surface with figures of its own: commas.js fixedEuclidFigures, as draw2 hands them for 'fixed')
  if (s.m.kind === 'E' && s.m.euclid) {
    const f = lib.commasMod.fixedEuclidFigures(s.m.st, 'commas');
    if (f && f.polys) { s.commas = label(f, `commas:${s.name}`); return s.commas; }
  }
  // (elsewhere a comma for each feature: a small kite in the frame of each copy the scene has of it)
  const polys = s.feats.map((_, f) => [[0.05 + 0.01 * f, 0], [0.12, 0.04], [0.16, 0], [0.12, -0.04]]);
  const frames = (sc.cones || []).slice(0, 64).map((c) => (c && c.T) || ID3);
  s.commas = label({ polys, frames, size: s.feats.map((_, f) => 0.2 + 0.02 * f), usesRims: s.feats.map(() => false), under: null }, `commas:${s.name}`);
  return s.commas;
}

function previewOf(s, sc) {
  const p = (sc.cones || [])[0], q = (sc.cones || [])[1];
  if (!p || !q || !p.p || !q.p) return { ok: false, a: null };
  return { ok: true, a: p.p, b: q.p, len: 1.5, line: null, p: p.p, t: [1, 0] };
}

const MOTION = {
  none: null,
  tiny: (kind) => ({ kind, X: { k: 0, br: 1e-7, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true }),
  edge: (kind) => ({ kind, X: { k: 0, br: 0.0045, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true }),
  big: (kind) => ({ kind, X: { k: kind === 'E' ? 2 : 0, br: 2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true }),
  turn: (kind) => ({ kind, X: { k: 2, br: 0, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true }),
  shut: (kind) => ({ kind, X: { k: 0, br: 2, bi: 0 }, open: 0, frameT: 1 / 60, tent: true }),
  keep: (kind) => ({ kind, X: { k: 0, br: 2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, keepTent: true, passes: 1, taps: 8 }),
};
function motionOf(name, kind) { const f = MOTION[name || 'none']; return f ? f(kind) : null; }

/**
 * A zoom one step on from the pane's own, by so little that the zoom's step (disc.js withZoomStep) moves the picture
 * 1.55 px: just over the 1.5 px at which a zoom is given a shutter of its own (and the commas' blur waits for it).
 */
function nearZoom(v, ctx, m) {
  const { D, env } = ctx;
  const W = env.W, H = env.H, z0 = D.zoom || 1, RpxBase = Math.max(10, (0.94 * Math.min(W, H)) / 2);
  const reach = (z) => (m.kind === 'E' ? 0.46 * Math.hypot(W, H) : Math.min(v.chart === 'uhp' ? Math.hypot(0.5 * W, H) : RpxBase * z, 0.46 * Math.hypot(W, H)));
  const travel = (f) => Math.abs(1 - 1 / f) * reach(z0 * f);
  let lo = 1, hi = 1.1;
  for (let i = 0; i < 60; i++) { const mid = 0.5 * (lo + hi); if (travel(mid) < 1.55) lo = mid; else hi = mid; }
  return z0 * 0.5 * (lo + hi);
}

/**
 * A motion whose travel stands just under or just over the 1.5 px at which the pane wants a shutter (disc.js: the
 * plane's 2D shutter, the ring's, the commas' blur): 'near-lo' 1.45 px, 'near-hi' 1.55 px, by the pane's own measure
 * of travel (psuMaxTravel times the chart's scale; eMaxTravelPx; the ring's turn times its outer radius), worked out
 * from the pane's size and the step's zoom without asking the pane anything.
 */
function motionFor(v, ctx, m, uhpAngle = 0) {
  if (!v.motion || !v.motion.startsWith('near')) return motionOf(v.motion, m.kind);
  const { D, lib, env } = ctx;
  const target = v.motion === 'near-lo' ? 1.45 : 1.55, open = 1 / 30, zoom = v.zoom || 1, W = env.W, H = env.H;
  const base = { kind: m.kind, open, frameT: 1 / 60, tent: true };
  const scaleE = D.scaleE * zoom / (D.zoom || 1);
  if (m.kind === 'E' && v.chart === 'ring') {
    const sub = lib.eucChart.euclidSubtype(m) || 'wallpaper';
    const Ge = lib.eucChart.euclidChartGeom('ring', W, H, { subtype: sub, zoom, scaleE, cellScale: D.cellScale, riemannView: lib.eucChart.defaultRiemannView(sub) });
    // (how far the printed strip reaches from the ring's centre: a way along y scales its two edges by exponentials, and zoomed in only what a corner reaches can be seen to go)
    const edge = ((m.st && m.st.view ? m.st.view[5] : 0) + lib.euc.FRIEZE_PERIOD * lib.euc.FRIEZE_STRIP_SCALE) / Ge.ringKappa;
    const outer = Math.min(Math.hypot(Ge.cx, Ge.cy), Ge.ringMid * Math.exp(Math.max(-6, Math.min(6, edge))));
    return { ...base, X: { k: target / (2 * open * outer), br: 0, bi: 0 } };
  }
  const RpxBase = Math.max(10, (0.94 * Math.min(W, H)) / 2);
  const travel = m.kind === 'E'
    ? (br) => lib.motionMod.eMaxTravelPx({ k: 0, br, bi: 0 }, open, W, H, W / 2, H / 2, scaleE)
    : (br) => lib.motionMod.psuMaxTravel({ k: 0, br, bi: 0 }, open) * (v.chart === 'uhp' ? lib.chartMod.chartGeom('uhp', W, H, uhpAngle, zoom).S : RpxBase * zoom);
  let lo = 0, hi = 4;
  for (let i = 0; i < 60; i++) { const mid = 0.5 * (lo + hi); if (travel(mid) < target) lo = mid; else hi = mid; }
  return { ...base, X: { k: 0, br: 0.5 * (lo + hi), bi: 0 } };
}

/** One step of the script on the pane. */
function playStep(step, ctx) {
  const { D, page, env, flagsMod } = ctx;
  if (!ctx.under) {
    const paint = (g) => { ctx.tape.ev('under paint ' + (LABELS.get(g) || '?')); if (g) { g.fillStyle = '#0c50c1'; g.fillRect(4, 3, 2, 1); } };
    const mesh = () => { ctx.tape.ev('under mesh -> 1'); return true; };
    const meshNo = () => { ctx.tape.ev('under mesh -> 0'); return false; };
    ctx.under = { paint: label(paint, 'under.paint'), mesh: label(mesh, 'under.mesh'), meshNo: label(meshNo, 'under.meshNo') };
  }
  switch (step.op) {
    case 'load': {
      const s = surfaceOf(step.v.sig, ctx);
      // (what page.js load() does to the pane: tools/lib/tape-play.mjs loadSurface, the same steps)
      const { m } = s;
      D.resetNames();
      if (m.kind === 'B') { D.kind = 'B'; return; }
      const sub = m.kind === 'E' ? (ctx.lib.eucChart.euclidSubtype(m) || 'wallpaper') : null;
      if (m.kind === 'E') { D.setEuclidSubtype(sub); D.setRiemannView(ctx.lib.eucChart.defaultRiemannView(sub)); }
      D.kind = m.kind;
      const isRosette = m.kind === 'E' && !!m.st && !!m.st.rosette, isFrieze = m.kind === 'E' && !!m.st && !!m.st.frieze;
      const opensWhole = isRosette && ctx.lib.euc.rosetteWhole(m.st.rosette);
      D.setWhole(opensWhole ? ctx.lib.euc.ROSETTE_WHOLE : 0);
      D.setCover(isRosette && !opensWhole ? ctx.lib.euc.ROSETTE_VIEW : 0);
      let cellScale = 1;
      if (m.kind === 'E' && m.euclid && !isRosette && !isFrieze) { const em = ctx.lib.euc.modelOfEuclid(m.st); if (em && em.det > 4.01) cellScale = 2 / Math.sqrt(em.det); }
      D.setCellScale(cellScale);
      D.setChart(step.v.chart, m.kind === 'H' ? ctx.lib.chartMod.defaultUhpAngle(m) : 0);
      if (m.kind === 'S') D.setPeircePan(m.st.peircePan);
      D.setZoom(step.v.zoom || 1);
      return;
    }
    case 'chart': D.setChart(step.v.chart, step.v.uhpAngle || 0); return;
    case 'draw': {
      const o = optionsOf(step.v, ctx);
      D.draw(o);
      if (step.v.fallback) {
        // draw2's second draw (page-draw2-plane.js, paintWithScene): the folding painter was planned with no scene; if nothing
        // drew by GL, the pane draws again with the scene, the first draw's options spread (what the Clocks wrote on them too)
        if (!D.chainGL()) {
          ctx.tape.ev('draw2 draws again');
          const full = optionsOf({ ...step.v, empty: false }, ctx);
          D.draw({ ...o, scene: full.scene, useDomainGL: step.v.fallback === 'off' ? false : o.useDomainGL });
        }
      }
      return;
    }
    case 'bareFluid': {
      // the Fluid with nothing of the pattern over it: page-bare-fluid.js, the pane's rim alone, an empty scene
      const { m, feats } = surfaceOf(step.v.sig, ctx);
      const emptySc = label({ kind: m.kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] }, 'empty-scene');
      const EMPTY_SEL = label({ cones: new Set(), cuts: new Set() }, 'EMPTY_SEL');
      if (m.kind === 'B') return;
      if (m.kind === 'S') {
        D.draw({ kind: 'S', sphereChart: step.v.chart, peircePan: step.v.pan ? [0.12, -0.07] : m.st.peircePan, scene: emptySc, sphereView: m.st.view, sphereCommas: null, sphereWeave: null, woven: false, collar: [], colors: feats.map((x) => x.color), orders: feats.map(() => 0), sel: EMPTY_SEL, names: feats.map(() => null), dark: !!step.v.dark, fluid: true, marks: step.v.marks !== false, zoom: step.v.zoom || 1 });
      } else {
        const subE = m.kind === 'E' ? (ctx.lib.eucChart.euclidSubtype(m) || 'wallpaper') : null;
        const uhpAngle = m.kind === 'H' ? ctx.lib.chartMod.defaultUhpAngle(m) + (step.v.turned ? 0.3 : 0) : 0;
        D.draw({
          kind: m.kind, chart: step.v.chart, uhpAngle, euclidSubtype: subE, riemannView: m.kind === 'E' ? riemannViewOf(step.v, subE, ctx.lib) : null, cellScale: D.cellScale,
          scene: emptySc, weave: null, woven: false, collar: [], levelGap: 0, commas: label({ polys: [], frames: [], size: [], usesRims: [] }, 'EMPTY_COMMAS'),
          colors: [], orders: [], markUnit: null, sel: EMPTY_SEL, mark: null, preview: null, names: [], rest: true, dark: !!step.v.dark, over: false,
          cutInk: step.v.cutInk ? '#d0453b' : null, motion: null, lod: 0, drsTier: 0, fluid: true, fluidOverlaySkip: false, marks: step.v.marks !== false, zoom: step.v.zoom || 1,
        });
      }
      return;
    }
    case 'pan': {
      // the hand moves the surface under the pane: the model's own view (model.js pan, shift), the names carried with
      // the picture as the page carries them (D.carry); the scenes are made again from the moved view
      const s = surfaceOf(step.v.sig, ctx);
      const { m } = s;
      if (m.kind === 'B') return;
      if (m.kind === 'H') { const S = ctx.lib.hyp.tx(step.by); ctx.lib.modelMod.shift(m, S); D.carry(S); }
      else if (m.kind === 'E') ctx.lib.modelMod.pan(m, [0, 0], [step.by, 0.6 * step.by]);
      else ctx.lib.modelMod.pan(m, [0, 0, 1], [step.by, 0, 1]);
      s.pans++;
      for (const k of [...s.scenes.keys()]) if (k !== 'canon') { s.scenes.delete(k); s.sceneRs.delete(k); }
      return;
    }
    case 'carryFlat': {
      // the names carried by the hand on the flat plane (page.js, a drag of the flat plane: disc.carryFlat), after a
      // pan of its model; a step of the probes alone (the tour's pans of a flat surface carry no names, as before)
      if (step.by) D.carryFlatBy((p) => [p[0] + step.dx, p[1] + step.dy, 1]);
      else D.carryFlat(step.dx, step.dy);
      return;
    }
    case 'redraw': D.redrawGL(); return;
    case 'reproject': {
      // (page-draw2-plane.js, showAgain: the chart, its turn, the theme, the hand's motion, the zoom, and where the anchor stood)
      const { m } = surfaceOf(step.v.sig, ctx);
      const uhpAngle = m.kind === 'H' ? ctx.lib.chartMod.defaultUhpAngle(m) + (step.v.turned ? 0.3 : 0) : 0;
      const ok = D.reprojectGL({ chart: step.v.chart, uhpAngle, dark: !!step.v.dark, motion: motionOf(step.v.motion, 'H'), zoom: step.v.zoom || 1, reprojPsu: step.v.psu === false ? null : ID3.slice() });
      ctx.tape.ev('reprojectGL -> ' + ok);
      return;
    }
    case 'pass': {
      // (the script hands the pane a folding pass of its own, takes it away, or hands it one with nothing to ask,
      // through D.setDomainGLPass, which nothing on the page calls. A tree whose pane has no such door (take-out
      // disc-02 deletes it, once the painters' P2 has made the tape's seam painters.add) is handed nothing: the tape
      // says so on a line of its own, and plays on. Until Mon 14 Dec 2026 the step threw there, and every clean tape
      // of such a tree held a throw for each; a tree with the door writes what it wrote before)
      if (typeof D.setDomainGLPass !== 'function') { ctx.tape.ev('pass not handed: the pane has no setDomainGLPass'); return; }
      if (step.how === 'lose') D.setDomainGLPass(null);
      else if (step.how === 'hand') D.setDomainGLPass(scriptedPass(900 + step.n, { tape: ctx.tape, A: ctx.A }));
      else if (step.how === 'none') D.setDomainGLPass(label({}, 'no-pass'));
      return;
    }
    case 'env': {
      if (step.screen) env.screen = step.screen;
      if (step.inner) env.inner = step.inner;
      if (step.coarse !== undefined) env.coarse = step.coarse;
      return;
    }
    case 'resize': {
      env.W = step.rect[0]; env.H = step.rect[1];
      if (step.dpr) env.dpr = step.dpr;
      page.fireWindow('resize');
      return;
    }
    case 'restored': ctx.c2.fire('contextrestored'); return;
    case 'flags': flagsMod.setFlags(step.f); return;
    case 'warm': {
      const o = optionsOf(step.v, ctx);
      if (step.what === 'sphere') ctx.tape.ev('warmSphereMarks -> ' + D.warmSphereMarks(o));
      else if (step.what === 'folding') ctx.tape.ev('warmDomainGL -> ' + D.warmDomainGL(o));
      else if (step.what === 'targets') ctx.tape.ev('prepareGLTargets -> ' + D.prepareGLTargets());
      return;
    }
    case 'drop': D.invalidateSharpAnchor(); return;
    case 'names': {
      if (step.how === 'reset') D.resetNames();
      else if (step.how === 'settle') D.settleNames();
      else if (step.how === 'moved') D.namesMoved();
      return;
    }
    default: throw new Error('a step the tape does not know: ' + step.op);
  }
}

// ---------------------------------------------------------------------------------------------------- as a worker

if (!isMainThread && workerData && workerData.paneTape) {
  const job = workerData.paneTape;
  try {
    const out = await recordRun(job);
    parentPort.postMessage({ ok: true, lines: job.against ? null : out.lines, n: out.lines.length, throws: out.throws, steps: out.steps });
  } catch (e) {
    if (e instanceof Seen) parentPort.postMessage({ ok: true, seen: { at: e.at, line: e.line, want: e.want } });
    else parentPort.postMessage({ ok: false, error: String((e && e.stack) || e), syntax: !!(e && e.name === 'SyntaxError') });
  }
}
