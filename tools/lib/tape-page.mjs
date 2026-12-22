// tape-page.mjs — the page around an engine, for the GL tape (tools/lib/gl-tape.mjs): a window, a screen, a
// navigator, a document with canvases, a clock, timers and frames that only the script moves, and a seeded
// Math.random. Nothing here waits, draws or reads the real time: the same script gives the same run on any machine.
//
// It is what a cell's device row is made of. src/ tells a phone by the window's and the screen's size and by the
// pointer (fluid-gl-programs.js detectDevice, device-profile.js detectGovernorDevice), a tablet by the pointer, by touch
// points and by the user agent, and a card by the renderer string and its limits: each is set here.
//
// installPage() puts these on globalThis, as a browser has them (window is globalThis). It is meant for a worker
// thread that plays one cell and ends: nothing is put back.

import { createTapeGL, fnum, hashText, DEFAULT_CAPS } from './gl-tape.mjs';

// (set by installPage: a refusal of the page stand-in is kept on the tape's list too, for an engine may catch it)
let noteRefusal = () => {};
const ISSUE = (msg) => { noteRefusal('tape-page: ' + msg); throw new Error('tape-page: ' + msg); };

/** mulberry32: a small seeded generator, the same on every machine. */
export function seededRandom(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A running digest of what a 2D context or a path was asked: the count, and two 32-bit halves. */
function createDigest() {
  let h1 = 0x811c9dc5 | 0, h2 = 0x01000193 | 0, n = 0;
  return {
    add(s) {
      n++;
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = Math.imul((h2 + c) ^ (h1 >>> 13), 0x5bd1e995);
      }
      h1 = Math.imul(h1 ^ 0x0a, 0x01000193);
    },
    get count() { return n; },
    hex: () => (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'),
  };
}

const CTX2D_METHODS = new Set(['arc', 'arcTo', 'beginPath', 'bezierCurveTo', 'clearRect', 'clip', 'closePath', 'createConicGradient', 'createImageData', 'createLinearGradient', 'createPattern', 'createRadialGradient', 'drawFocusIfNeeded', 'drawImage', 'ellipse', 'fill', 'fillRect', 'fillText', 'getContextAttributes', 'getImageData', 'getLineDash', 'getTransform', 'isContextLost', 'isPointInPath', 'isPointInStroke', 'lineTo', 'measureText', 'moveTo', 'putImageData', 'quadraticCurveTo', 'rect', 'reset', 'resetTransform', 'restore', 'rotate', 'roundRect', 'save', 'scale', 'setLineDash', 'setTransform', 'stroke', 'strokeRect', 'strokeText', 'transform', 'translate']);
const CTX2D_PROPS = new Set(['direction', 'fillStyle', 'filter', 'font', 'fontKerning', 'fontStretch', 'fontVariantCaps', 'globalAlpha', 'globalCompositeOperation', 'imageSmoothingEnabled', 'imageSmoothingQuality', 'letterSpacing', 'lineCap', 'lineDashOffset', 'lineJoin', 'lineWidth', 'miterLimit', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'strokeStyle', 'textAlign', 'textBaseline', 'textRendering', 'wordSpacing']);
const PATH_METHODS = new Set(['addPath', 'arc', 'arcTo', 'bezierCurveTo', 'closePath', 'ellipse', 'lineTo', 'moveTo', 'quadraticCurveTo', 'rect', 'roundRect']);

function canon2D(v) {
  if (typeof v === 'number') return fnum(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (v == null || typeof v === 'boolean') return String(v);
  if (typeof v.__tapeSource === 'function') return v.__tapeSource();
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return '[' + Array.prototype.map.call(v, canon2D).join(',') + ']';
  if (typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => k + ':' + canon2D(v[k])).join(',') + '}';
  return String(v);
}

/**
 * The page. `spec`: { win: [w, h], screen: [w, h], dpr, coarse, hover, ua, maxTouchPoints, platform, search, hash,
 * dark, reducedMotion, seed, t0, caps, picture: [w, h] }. `tape`: where the contexts made here write.
 */
export function installPage(spec, tape) {
  noteRefusal = (msg) => tape.noteRefusal(msg);
  const win = spec.win || [1280, 800], scr = spec.screen || win, dpr = spec.dpr || 1;
  const caps = { ...DEFAULT_CAPS, ...(spec.caps || {}) };
  let now = Number.isFinite(spec.t0) ? spec.t0 : 1000;
  const clock = { now: () => now };
  const EPOCH = 1765627200000;             // (a date for Date.now: the same in every run)
  const G = globalThis;
  const put = (name, value) => Object.defineProperty(G, name, { value, writable: true, configurable: true, enumerable: true });

  // ---- time: the script's alone ----
  const timers = new Map();
  let nextTimer = 1;
  const tasks = [];                          // (what a MessageChannel or scheduler.postTask would run in a turn of its own)
  const rafs = new Map();
  let nextRaf = 1;
  const setTimer = (fn, ms, args, every) => {
    if (typeof fn !== 'function') return 0;
    const id = nextTimer++;
    timers.set(id, { id, fn, due: now + Math.max(0, Number(ms) || 0), args, every: every ? Math.max(1, Number(ms) || 0) : 0 });
    return id;
  };
  function runDue(upTo) {
    for (let guard = 0; guard < 100000; guard++) {
      let next = null;
      for (const t of timers.values()) if (t.due <= upTo && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
      if (!next) return;
      if (next.due > now) now = next.due;
      if (next.every) next.due += next.every; else timers.delete(next.id);
      next.fn(...(next.args || []));
    }
    ISSUE('a hundred thousand timers came due in one advance: a timer re-arms itself at no distance');
  }
  put('setTimeout', (fn, ms, ...args) => setTimer(fn, ms, args, false));
  put('setInterval', (fn, ms, ...args) => setTimer(fn, ms, args, true));
  put('clearTimeout', (id) => { timers.delete(id); });
  put('clearInterval', (id) => { timers.delete(id); });
  put('requestAnimationFrame', (fn) => { const id = nextRaf++; rafs.set(id, fn); return id; });
  put('cancelAnimationFrame', (id) => { rafs.delete(id); });
  put('performance', {
    now: () => now, timeOrigin: EPOCH, mark() {}, measure() {}, clearMarks() {}, clearMeasures() {},
    getEntriesByName: () => [], getEntriesByType: () => [], getEntries: () => [],
  });
  const RealDate = Date;
  class TapeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(EPOCH + now); }
    static now() { return EPOCH + now; }
  }
  put('Date', TapeDate);
  Math.random = seededRandom(Number.isFinite(spec.seed) ? spec.seed : 20261213);
  put('scheduler', {
    postTask(fn, opts = {}) {
      return new Promise((resolve, reject) => {
        const run = () => { try { resolve(fn()); } catch (e) { reject(e); } };
        if (opts && opts.delay > 0) setTimer(run, opts.delay, [], false); else tasks.push(run);
      });
    },
    yield: () => new Promise((resolve) => { tasks.push(resolve); }),
  });
  put('MessageChannel', class {
    constructor() {
      const mk = () => ({ onmessage: null, postMessage: null, close() {}, start() {} });
      this.port1 = mk(); this.port2 = mk();
      this.port1.postMessage = (data) => { tasks.push(() => { if (this.port2.onmessage) this.port2.onmessage({ data }); }); };
      this.port2.postMessage = (data) => { tasks.push(() => { if (this.port1.onmessage) this.port1.onmessage({ data }); }); };
    }
  });

  // ---- the window ----
  const listeners = new Map();
  const target = (owner) => ({
    addEventListener(type, fn) { const k = owner + ':' + type; if (!listeners.has(k)) listeners.set(k, []); listeners.get(k).push(fn); },
    removeEventListener(type, fn) { const k = owner + ':' + type, l = listeners.get(k); if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } },
    dispatchEvent(ev) { for (const fn of [...(listeners.get(owner + ':' + ev.type) || [])]) fn(ev); return true; },
  });
  const media = (q) => {
    const s = String(q).trim().toLowerCase().replace(/\s+/g, ' ');
    const coarse = !!spec.coarse, hover = spec.hover !== undefined ? !!spec.hover : !coarse;
    let m;
    if (s === '(pointer: coarse)' || s === '(any-pointer: coarse)') return coarse;
    if (s === '(pointer: fine)' || s === '(any-pointer: fine)') return !coarse;
    if (s === '(hover: hover)' || s === '(any-hover: hover)') return hover;
    if (s === '(hover: none)' || s === '(any-hover: none)') return !hover;
    if (s === '(prefers-color-scheme: dark)') return spec.dark !== false;
    if (s === '(prefers-color-scheme: light)') return spec.dark === false;
    if (s === '(prefers-reduced-motion: reduce)') return !!spec.reducedMotion;
    if (s === '(prefers-reduced-motion: no-preference)') return !spec.reducedMotion;
    if (s === '(orientation: portrait)') return win[1] >= win[0];
    if (s === '(orientation: landscape)') return win[0] > win[1];
    if (s === '(display-mode: standalone)') return false;
    if ((m = /^\(max-width: ([\d.]+)px\)$/.exec(s))) return win[0] <= Number(m[1]);
    if ((m = /^\(min-width: ([\d.]+)px\)$/.exec(s))) return win[0] >= Number(m[1]);
    if ((m = /^\(max-height: ([\d.]+)px\)$/.exec(s))) return win[1] <= Number(m[1]);
    if ((m = /^\(min-height: ([\d.]+)px\)$/.exec(s))) return win[1] >= Number(m[1]);
    return ISSUE(`matchMedia('${q}'): a query the page stand-in has not been taught`);
  };
  put('window', G);
  put('self', G);
  put('innerWidth', win[0]); put('innerHeight', win[1]); put('outerWidth', win[0]); put('outerHeight', win[1]);
  put('devicePixelRatio', dpr);
  put('screen', { width: scr[0], height: scr[1], availWidth: scr[0], availHeight: scr[1], colorDepth: 24, pixelDepth: 24, orientation: { type: scr[1] >= scr[0] ? 'portrait-primary' : 'landscape-primary', angle: 0, ...target('screen.orientation') } });
  put('matchMedia', (q) => ({ matches: media(q), media: String(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  put('navigator', {
    userAgent: spec.ua || 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    maxTouchPoints: spec.maxTouchPoints ?? (spec.coarse ? 5 : 0), platform: spec.platform || 'MacIntel', vendor: 'the GL tape', language: 'en-US', languages: ['en-US'],
    hardwareConcurrency: 8, onLine: true, clipboard: null,
  });
  put('location', { search: spec.search || '', hash: spec.hash || '', href: 'https://tape.invalid/' + (spec.search || '') + (spec.hash || ''), origin: 'https://tape.invalid', protocol: 'https:', host: 'tape.invalid', hostname: 'tape.invalid', pathname: '/', replace() {}, assign() {}, reload() {} });
  put('history', { replaceState() {}, pushState() {}, state: null, length: 1 });
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  put('localStorage', store()); put('sessionStorage', store());
  const winTarget = target('window');
  put('addEventListener', winTarget.addEventListener); put('removeEventListener', winTarget.removeEventListener); put('dispatchEvent', winTarget.dispatchEvent);
  put('getComputedStyle', (el) => ({ getPropertyValue: (k) => (el && el.style && el.style[k]) || '', backgroundColor: spec.dark === false ? 'rgb(243, 250, 248)' : 'rgb(23, 34, 32)', color: spec.dark === false ? 'rgb(34, 34, 42)' : 'rgb(232, 232, 238)', fontSize: '16px', display: 'block', visibility: 'visible' }));
  put('visualViewport', { width: win[0], height: win[1], scale: 1, offsetLeft: 0, offsetTop: 0, ...target('visualViewport') });

  // ---- 2D ----
  const twoD = [];
  class Path2D {
    constructor(from) {
      this.__d = createDigest();
      if (from !== undefined) this.__d.add('from ' + canon2D(from));
      return new Proxy(this, {
        get(t, k) {
          if (k in t || typeof k !== 'string') return t[k];
          if (!PATH_METHODS.has(k)) return undefined;
          return (...a) => { t.__d.add(k + '(' + a.map(canon2D).join(',') + ')'); };
        },
      });
    }
    __tapeSource() { return `path[${this.__d.count}]#${this.__d.hex()}`; }
  }
  put('Path2D', Path2D);
  function create2D(canvas) {
    const d = createDigest();
    let flushed = 0, gradients = 0;
    const props = new Map([['fillStyle', '#000000'], ['strokeStyle', '#000000'], ['font', '10px sans-serif'], ['globalAlpha', 1], ['lineWidth', 1], ['globalCompositeOperation', 'source-over'], ['imageSmoothingEnabled', true], ['textAlign', 'start'], ['textBaseline', 'alphabetic'], ['lineCap', 'butt'], ['lineJoin', 'miter'], ['miterLimit', 10], ['shadowBlur', 0], ['shadowColor', 'rgba(0, 0, 0, 0)'], ['filter', 'none'], ['lineDashOffset', 0]]);
    let dash = [];
    const fontPx = () => { const m = /([\d.]+)px/.exec(String(props.get('font'))); return m ? Number(m[1]) : 10; };
    const gradient = (kind, a) => { const id = ++gradients; d.add(`${kind}#${id}(${a.map(canon2D).join(',')})`); return { __tapeSource: () => `${kind}#${id}`, addColorStop: (o, c) => d.add(`${kind}#${id}.stop(${canon2D(o)},${canon2D(c)})`), setTransform: (m) => d.add(`${kind}#${id}.setTransform(${canon2D(m)})`) }; };
    const special = {
      measureText: (text) => { const w = String(text).length * fontPx() * 0.55; return { width: w, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w, actualBoundingBoxAscent: fontPx() * 0.8, actualBoundingBoxDescent: fontPx() * 0.2, fontBoundingBoxAscent: fontPx() * 0.9, fontBoundingBoxDescent: fontPx() * 0.25 }; },
      getImageData: (_x, _y, w, h) => ({ width: w | 0, height: h | 0, data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)), colorSpace: 'srgb' }),
      createImageData: (w, h) => (typeof w === 'object' ? { width: w.width, height: w.height, data: new Uint8ClampedArray(w.width * w.height * 4) } : { width: w | 0, height: h | 0, data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)) }),
      createLinearGradient: (...a) => gradient('lgrad', a),
      createRadialGradient: (...a) => gradient('rgrad', a),
      createConicGradient: (...a) => gradient('cgrad', a),
      createPattern: (...a) => gradient('pattern', a),
      getLineDash: () => dash.slice(),
      setLineDash: (v) => { dash = Array.from(v || []); },
      isPointInPath: () => false,
      isPointInStroke: () => false,
      isContextLost: () => false,
      getContextAttributes: () => ({ alpha: true, colorSpace: 'srgb', desynchronized: false, willReadFrequently: false }),
      getTransform: () => ISSUE('getTransform() of a 2D context: the stand-in keeps no transform (teach it)'),
    };
    const fns = new Map();
    const ctx = new Proxy({}, {
      get(_t, k) {
        if (k === 'canvas') return canvas;
        if (typeof k !== 'string') return undefined;
        if (CTX2D_PROPS.has(k)) return props.get(k);
        if (!CTX2D_METHODS.has(k)) return undefined;
        if (!fns.has(k)) {
          fns.set(k, (...a) => {
            if (k === 'putImageData') d.add(`putImageData(${a[0] ? a[0].width + 'x' + a[0].height + '#' + hashText(Array.prototype.join.call(a[0].data.subarray(0, 4096), ',')) : 'null'},${a.slice(1).map(canon2D).join(',')})`);
            else d.add(k + '(' + a.map(canon2D).join(',') + ')');
            return special[k] ? special[k](...a) : undefined;
          });
        }
        return fns.get(k);
      },
      set(_t, k, v) {
        if (typeof k === 'string' && CTX2D_PROPS.has(k)) { props.set(k, v); d.add(k + '=' + canon2D(v)); return true; }
        return ISSUE(`a 2D context was given a property the stand-in does not know: ${String(k)}`);
      },
      has: (_t, k) => k === 'canvas' || CTX2D_PROPS.has(k) || CTX2D_METHODS.has(k),
    });
    const entry = {
      ctx, canvas,
      /** One line for what this context was asked since the last line: how much, and its digest. */
      flush(label) {
        if (d.count === flushed) return null;
        const line = `2d ${label} ${canvas.width}x${canvas.height} ops ${d.count - flushed} #${d.hex()}`;
        flushed = d.count;
        return line;
      },
      source: () => `canvas2d[${canvas.width}x${canvas.height}]#${d.count}:${d.hex()}`,
    };
    twoD.push(entry);
    return entry;
  }

  // ---- elements ----
  const picture = spec.picture || win;
  const contexts = [], canvases = [];
  let glCount = 0, elCount = 0;
  const classList = () => { const s = new Set(); return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), toggle: (c, on) => { const want = on === undefined ? !s.has(c) : !!on; if (want) s.add(c); else s.delete(c); return want; }, contains: (c) => s.has(c), get length() { return s.size; } }; };
  function element(tag, rect = null) {
    const attrs = new Map(), children = [];
    const el = {
      tagName: String(tag).toUpperCase(), nodeType: 1, id: '', className: '', hidden: false, title: '', textContent: '', innerHTML: '',
      style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; }, getPropertyValue(k) { return this[k] || ''; } },
      dataset: {}, classList: classList(), children, childNodes: children, parentElement: null, parentNode: null, isConnected: true,
      __rect: rect,
      setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'id') el.id = String(v); if (k === 'class') el.className = String(v); },
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      removeAttribute: (k) => { attrs.delete(k); },
      hasAttribute: (k) => attrs.has(k),
      toggleAttribute: (k, on) => { const want = on === undefined ? !attrs.has(k) : !!on; if (want) attrs.set(k, ''); else attrs.delete(k); return want; },
      appendChild(c) { children.push(c); c.parentElement = c.parentNode = el; if (!c.__rect && el.__rect) c.__rect = el.__rect; return c; },
      insertBefore(c, ref) { const i = children.indexOf(ref); if (i >= 0) children.splice(i, 0, c); else children.push(c); c.parentElement = c.parentNode = el; if (!c.__rect) c.__rect = (ref && ref.__rect) || el.__rect; return c; },
      removeChild(c) { const i = children.indexOf(c); if (i >= 0) children.splice(i, 1); c.parentElement = c.parentNode = null; return c; },
      remove() { if (el.parentElement) el.parentElement.removeChild(el); },
      append(...cs) { for (const c of cs) if (c && typeof c === 'object') el.appendChild(c); },
      contains: (c) => c === el || children.includes(c),
      querySelector: () => null, querySelectorAll: () => [], closest: () => null, matches: () => false,
      getBoundingClientRect() { const r = el.__rect || [0, 0]; return { left: 0, top: 0, x: 0, y: 0, width: r[0], height: r[1], right: r[0], bottom: r[1] }; },
      get clientWidth() { return (el.__rect || [0, 0])[0]; }, get clientHeight() { return (el.__rect || [0, 0])[1]; },
      get offsetWidth() { return (el.__rect || [0, 0])[0]; }, get offsetHeight() { return (el.__rect || [0, 0])[1]; },
      focus() {}, blur() {}, click() {}, setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false, scrollIntoView() {},
      animate: () => ({ cancel() {}, finished: Promise.resolve(), onfinish: null }),
      ...target('el' + (++elCount)),
    };
    el.ownerDocument = doc;
    if (el.tagName === 'CANVAS') {
      let w = 300, h = 150, gl = null, two = null;
      Object.defineProperties(el, {
        width: { get: () => w, set: (v) => { w = Math.max(0, v | 0); }, enumerable: true },
        height: { get: () => h, set: (v) => { h = Math.max(0, v | 0); }, enumerable: true },
      });
      el.getContext = (kind, attrsIn) => {
        if (kind === '2d') {
          if (gl) return null;
          if (!two) two = create2D(el);
          return two.ctx;
        }
        if (kind === 'webgl2') {
          if (two) return null;
          if (spec.noWebGL2) return null;
          if (!gl) {
            const label = 'g' + (++glCount);
            tape.push(`${label}|getContext(webgl2, ${canon2D(attrsIn || {})}) on canvas.${el.className || el.id || 'unnamed'}`);
            gl = createTapeGL({ tape, caps: { ...caps }, clock, label, canvas: el, attrs: attrsIn });
            contexts.push(gl);
          }
          return gl;
        }
        return ISSUE(`a canvas was asked for a '${kind}' context: the page stand-in gives '2d' and 'webgl2'`);
      };
      el.__tapeSource = () => (two ? two.source() : gl ? `glcanvas[${gl.__tape.label} ${w}x${h}]` : `canvas[${w}x${h}]`);
      el.toDataURL = () => 'data:,';
      el.toBlob = (cb) => { tasks.push(() => cb(null)); };
      el.transferControlToOffscreen = () => ISSUE('transferControlToOffscreen: no worker canvases in the page stand-in');
      canvases.push(el);
    }
    return el;
  }
  const byId = new Map();
  const doc = {
    nodeType: 9, hidden: false, visibilityState: 'visible', readyState: 'complete', title: 'the GL tape', fullscreenElement: null, activeElement: null,
    timeline: { get currentTime() { return now; } },
    createElement: (tag) => element(tag),
    createElementNS: (_ns, tag) => element(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    createDocumentFragment: () => element('fragment'),
    getElementById: (id) => byId.get(id) || null,
    querySelector: () => null, querySelectorAll: () => [],
    hasFocus: () => true,
    fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]), check: () => true, ...target('fonts') },
    ...target('document'),
  };
  doc.documentElement = element('html', win); doc.body = element('body', win); doc.head = element('head');
  doc.documentElement.clientWidth; // (read through the getters above)
  put('document', doc);

  const page = {
    clock, caps, spec, contexts, canvases, picture,
    /** A canvas that stands on the page with the picture's size (CSS pixels), as the page's own canvases do. */
    makeCanvas({ id = '', className = '', rect = picture } = {}) {
      const parent = element('div', rect);
      const c = element('canvas', rect);
      if (id) { c.id = id; byId.set(id, c); }
      c.className = className;
      parent.appendChild(c);
      return c;
    },
    element,
    setPicture(rect) { for (const c of canvases) if (c.__rect) c.__rect = rect; page.picture = rect; },
    /** Move the clock to `t` (ms): timers that fall due on the way run in their order, each at its own time. */
    advanceTo(t) { if (t < now) ISSUE('the clock was turned back'); runDue(t); now = t; },
    /** Give what waits for a turn of its own its turn: tasks posted to a channel or the scheduler, until none is left. */
    async settle() {
      for (let round = 0; round < 64; round++) {
        await null;
        if (!tasks.length) { runDue(now); await null; if (!tasks.length) return; }
        const run = tasks.splice(0, tasks.length);
        for (const t of run) t();
      }
      ISSUE('tasks kept posting tasks for 64 turns');
    },
    /** A frame of the browser at `ts`: the callbacks that asked for one. Gives how many ran. */
    frame(ts = now) {
      const run = [...rafs.values()];
      rafs.clear();
      for (const fn of run) fn(ts);
      return run.length;
    },
    pendingFrames: () => rafs.size,
    pendingTimers: () => timers.size,
    fire(owner, type, ev = {}) { for (const fn of [...(listeners.get(owner + ':' + type) || [])]) fn({ type, preventDefault() {}, stopPropagation() {}, ...ev }); },
    /** A mark on the tape: which frame, which part of the script. The differ names the last one before a difference. */
    mark(text) { tape.push('# ' + text); },
    /** What the 2D contexts were asked since the last flush: a line each on the tape. */
    flush2D() { twoD.forEach((t, i) => { const line = t.flush('c' + (i + 1) + (t.canvas.id ? '.' + t.canvas.id : t.canvas.className ? '.' + t.canvas.className : '')); if (line) tape.push(line); }); },
  };
  return page;
}
