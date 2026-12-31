// window.mjs — the browser put together: a window for one visit of the page, its document read from the page's HTML, every
// name of a browser that the page may ask for, and the page's script run in it. And one frame of its life, in order.
import vm from 'node:vm';
import { emptyWorld, world } from './world.mjs';
import { SCRIPT, looked, numberElement, numberElementsAfresh, say, text } from './log.mjs';
import * as events from './events.mjs';
import { Event, EventTarget, HANDLED, HashChangeEvent, MessageEvent, giveHandlers, guarded, report, tell } from './events.mjs';
import { forgetAll, later, putTask, runFrames, runIdle, runTasks, runTimers, scheduler, settle } from './clock.mjs';
import * as nodes from './nodes.mjs';
import { Node, withChildren } from './nodes.mjs';
import * as elements from './elements.mjs';
import { captured, createElement } from './elements.mjs';
import { parseHtml } from './html.mjs';
import { Rect, forgetSheet, getComputedStyle, under } from './layout.mjs';
import * as observers from './observers.mjs';
import { forgetObservers, matchMedia, tellBoxes, tellQueries } from './observers.mjs';
import { CanvasRenderingContext2D, DOMMatrix, ImageData, Path2D } from './canvas2d.mjs';
import { WebGL2RenderingContext } from './card.mjs';
import { ImageBitmap, OffscreenCanvas } from './canvas.mjs';
import { forgetPaints, sayPaints } from './tally.mjs';
import { EventSource, WebSocket, XMLHttpRequest, fetch, sendBeacon } from './network.mjs';
import {
  AbortController, AbortSignal, Blob, MessageChannel, MessagePort, URL_OF_BLOB, Worker, forgetBlobs,
} from './workers.mjs';
import { EPOCH, newRealm, seeded } from './realm.mjs';
import { watchNames } from './lacking.mjs';

class Document extends withChildren(Node) {
  get nodeType() { return 9; }
  get nodeName() { return '#document'; }
  get documentElement() { return this.children[0]; }
  get head() { return this.documentElement.children.find((el) => el.localName === 'head'); }
  get body() { return this.documentElement.children.find((el) => el.localName === 'body') ?? null; }
  get activeElement() { return this.active_?.isConnected ? this.active_ : this.body; }
  getElementById(id) {
    looked(`getElementById ${id}`);
    if (this.idsAt_ !== world.version) {
      this.idsAt_ = world.version;
      this.ids_ = new Map(this.all_().reverse().map((el) => [el.attrs_.get('id'), el]));        // (the first of an id twice given)
    }
    return this.ids_.get(id) ?? null;
  }
  made_(el) { say(`make ${numberElement(el)}`); return el; }
  createElement(tag) { return this.made_(createElement(String(tag).toLowerCase())); }
  createElementNS(ns, tag) { return this.made_(createElement(tag, /svg/.test(ns))); }
  createTextNode(words) { return new nodes.Text(words); }
  createComment(words) { return new nodes.Comment(words); }
  createDocumentFragment() { return new nodes.DocumentFragment(); }
  importNode(node, deep) { return node.cloneNode(deep); }
  elementFromPoint(x, y) { looked('elementFromPoint'); return under(x, y); }
  elementsFromPoint(x, y) { return [under(x, y)]; }
  hasFocus() { return !this.hidden; }
  get title_() { return this.head.children.find((el) => el.localName === 'title'); }
  get title() { return this.title_?.textContent ?? ''; }
  set title(v) { say(`set document.title = ${text(v)}`); this.title_?.words_(v); }
  get fullscreenEnabled() { return true; }
  get fullscreenElement() { return this.full_ ?? null; }
  exitFullscreen() {
    say('exitFullscreen');
    return Promise.resolve().then(() => {
      const was = this.full_;
      this.full_ = null;
      if (was) tell(was, new Event('fullscreenchange', { bubbles: true }));
    });
  }
  execCommand(command) { say(`execCommand ${command}`); return true; }
  get cookie() { return ''; }
  set cookie(v) { say(`cookie ${v}`); }
  get defaultView() { return world.window; }
  get scrollingElement() { return this.documentElement; }
  get styleSheets() { return []; }
  get referrer() { return ''; }
  get compatMode() { return 'CSS1Compat'; }
  get characterSet() { return 'UTF-8'; }
  get URL() { return world.window.location.href; }
  get baseURI() { return this.URL; }
}
giveHandlers(Document.prototype, HANDLED);
class Window extends EventTarget {}
giveHandlers(Window.prototype, HANDLED);

/** Storage that says when it is read and written: a write whole, whatever its length. */
class Storage {
  constructor(name, kept = {}) { this.name_ = name; this.map_ = new Map(Object.entries(kept)); }
  getItem(key) { say(`storage ${this.name_} getItem ${text(key)}`); return this.map_.get(String(key)) ?? null; }
  setItem(key, v) { say(`storage ${this.name_} setItem ${text(key)} ${text(String(v))}`); this.map_.set(String(key), String(v)); }
  removeItem(key) { say(`storage ${this.name_} removeItem ${text(key)}`); this.map_.delete(String(key)); }
  clear() { say(`storage ${this.name_} clear`); this.map_.clear(); }
  key(i) { return [...this.map_.keys()][i] ?? null; }
  get length() { return this.map_.size; }
  all_() { return Object.fromEntries(this.map_); }
}

/** The address and the history: a hash that changes is told, anything else is only said. */
function addressOf(url) {
  const at = new URL(url);
  let steps = 1;
  const to = (next, how) => say(`location ${how} ${text(next)}`);
  const location = {
    get href() { return at.href; },
    set href(v) { to(v, 'href'); },
    get hash() { return at.hash; },
    set hash(v) {
      const oldURL = at.href;
      at.hash = v;
      if (at.href === oldURL) return;
      to(at.hash, 'hash');
      steps++;
      const ev = new HashChangeEvent('hashchange', { oldURL, newURL: at.href });
      putTask(() => tell(world.window, ev));
    },
    assign: (v) => to(v, 'assign'),
    replace: (v) => to(v, 'replace'),
    reload: () => to('', 'reload'),
    toString: () => at.href,
  };
  for (const part of ['search', 'pathname', 'origin', 'host', 'hostname', 'protocol', 'port']) {
    Object.defineProperty(location, part, { enumerable: true, get: () => at[part] });
  }
  const move = (how, state, v) => {
    history.state = state;
    if (v !== undefined && v !== null) at.href = new URL(v, at.href).href;
    say(`history ${how} ${text(v)}`);
  };
  const history = {
    state: null,
    get length() { return steps; },
    replaceState(state, _, v) { move('replaceState', state, v); },
    pushState(state, _, v) { steps++; move('pushState', state, v); },
    back() { say('history back'); },
    go() {},
  };
  return { location, history };
}

const CONSOLE = 'log info warn error debug table group groupEnd groupCollapsed time timeEnd trace dir count'.split(' ');
const wordsOf = (list) => list.map((x) => (x?.stack ? x.message : text(x))).join(' ');
const consoleOf = () => ({
  ...Object.fromEntries(CONSOLE.map((k) => [k, (...a) => say(`console.${k} ${wordsOf(a)}`)])),
  assert(holds, ...a) { if (!holds) say(`console.assert ${wordsOf(a)}`); },
});

/** The page is told that it is in a frame of another site's: it may only post to it. */
const strangersWindow = () => new Proxy({}, {
  get(_, name) {
    if (name === 'postMessage') return (message) => say(`the frame around is told ${text(message)}`);
    throw new world.window.Error(`Blocked a frame from accessing a cross-origin frame (${String(name)})`);
  },
});

/** What Chrome says of itself beside its long name, a device's model when it is asked. */
function brandsOf({ platform, touches, model }) {
  const brands = ['Chromium', 'Google Chrome'].map((brand) => ({ brand, version: '158' })), mobile = touches > 0;
  const facts = { brands, mobile, platform: mobile ? 'Android' : /^Mac/.test(platform) ? 'macOS' : 'Linux' };
  const more = { model, platformVersion: '16.0.0', fullVersionList: brands.map(({ brand }) => ({ brand, version: '158.0.0.0' })) };
  return { ...facts, getHighEntropyValues: async (asked) => { say(`brands ${text(asked)}`); return { ...facts, ...more }; } };
}
const isChrome = (place) => place.vendor === 'Google Inc.';
const navigatorOf = (place) => ({
  userAgent: place.agent, vendor: place.vendor, platform: place.platform, maxTouchPoints: place.touches, webdriver: place.driven,
  language: 'en-US', languages: ['en-US', 'en'], hardwareConcurrency: 10, deviceMemory: 8, onLine: world.isAnswered, cookieEnabled: true,
  userActivation: { hasBeenActive: false, isActive: false }, sendBeacon,
  clipboard: { writeText: async (words) => { say(`clipboard ${text(words)}`); }, readText: async () => '' },
  ...(isChrome(place) ? { userAgentData: brandsOf(place) } : {}),
});
const LOADED = {
  type: 'navigate', startTime: 0, responseEnd: 40, domInteractive: 90, domContentLoadedEventEnd: 100, loadEventEnd: 200,
  transferSize: 1000,
};
const performanceOf = () => ({
  now: () => world.now, timeOrigin: EPOCH,
  mark(name) { say(`mark ${name}`); return {}; },
  measure(name) { say(`measure ${name}`); return {}; },
  clearMarks() {}, clearMeasures() {}, getEntriesByName: () => [], toJSON: () => ({}), eventCounts: new Map(),
  getEntriesByType: (type) => (type === 'navigation' ? [LOADED] : []),
  memory: { usedJSHeapSize: 1e8, totalJSHeapSize: 2e8, jsHeapSizeLimit: 4e9 },
});
const screenOf = ({ width, height }) => ({
  width, height: height + 100, availWidth: width, availHeight: height + 60, colorDepth: 24, isExtended: false,
  orientation: { type: width >= height ? 'landscape-primary' : 'portrait-primary', angle: 0, addEventListener() {} },
});
const cryptoOf = (drawn) => ({
  getRandomValues(list) { for (let i = 0; i < list.length; i++) list[i] = Math.floor(drawn() * 4294967296); return list; },
  randomUUID: () => `uuid-${Math.floor(drawn() * 1e12)}`,
});
class Image extends elements.HTMLImageElement {
  constructor(width, height) {
    super('img');
    say(`make ${numberElement(this)}`);
    for (const [name, v] of Object.entries({ width, height })) if (v) this.attrs_.set(name, String(v));
  }
}

/** The classes of a module, by their names: what a page may ask for of it. */
const isClass = ([name, v]) => typeof v === 'function' && /^[A-Z]/.test(name);
const classesOf = (module) => Object.fromEntries(Object.entries(module).filter(isClass));
const CLASSES = {
  ...classesOf(events), ...classesOf(nodes), ...classesOf(elements), ...classesOf(observers), Document, Window, Storage, Image,
  DOMRect: Rect, DOMRectReadOnly: Rect, DOMMatrix, DOMMatrixReadOnly: DOMMatrix, Path2D, ImageData, CanvasRenderingContext2D,
  WebGL2RenderingContext, OffscreenCanvas, ImageBitmap, Blob, Worker, MessageChannel, MessagePort, AbortController, AbortSignal,
  XMLHttpRequest, WebSocket, EventSource, TextEncoder, TextDecoder, URLSearchParams, URL: Object.assign(class extends URL {}, URL_OF_BLOB),
};
/** What a window can be asked to do that comes to nothing here but a line, or not even that. */
const SAID = {
  alert: (words) => say(`alert ${words}`), confirm(words) { say(`confirm ${words}`); return true; },
  prompt(words) { say(`prompt ${words}`); return null; }, open(v) { say(`window.open ${v}`); return null; },
  scrollTo: (...a) => say(`scrollTo window ${a.map(text).join(' ')}`), scrollBy: (...a) => say(`scrollBy window ${a.map(text).join(' ')}`),
  focus() {}, blur() {}, print() {}, stop() {}, getSelection: () => ({ removeAllRanges() {}, toString: () => '', rangeCount: 0 }),
  reportError: (e) => report(e, 'told'), CSS: { supports: () => true, escape: (s) => String(s).replace(/[^\w-]/g, (c) => `\\${c}`) },
};
const AT_REST = {
  isSecureContext: true, crossOriginIsolated: true, name: '', closed: false, frameElement: null, scrollX: 0, scrollY: 0, pageXOffset: 0,
  pageYOffset: 0, screenX: 0, screenY: 0, screenLeft: 0, screenTop: 0,
};

/** The window itself: a realm with every name of the browser's in it, which is its own `window` and hears events. */
function newWindow(place, storage) {
  const { screen } = world, drawn = seeded(), { location, history } = addressOf(place.url);
  const realm = newRealm({
    ...CLASSES, ...SAID, ...AT_REST, ...later, scheduler, fetch, atob, btoa, matchMedia, getComputedStyle, location, history,
    origin: location.origin, navigator: navigatorOf(place), performance: performanceOf(), crypto: cryptoOf(drawn), console: consoleOf(),
    localStorage: storage.local, sessionStorage: storage.session, screen: screenOf(screen), devicePixelRatio: screen.dpr,
    postMessage(data) { putTask(() => tell(realm, new MessageEvent('message', { data, origin: location.origin, source: realm }))); },
    visualViewport: Object.assign(new EventTarget(), { scale: 1, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0 }),
  }, drawn);
  world.window = realm;
  if (!isChrome(place) || place.touches) delete realm.PressureObserver;
  // (WebKit tells of two fingers on glass by events of its own, and has a place for their hearers)
  if (/^Apple/.test(place.vendor) && place.touches) realm.ongesturestart = null;
  Object.setPrototypeOf(realm, Window.prototype);
  // (a page calls these without saying whose they are)
  for (const name of ['addEventListener', 'removeEventListener', 'dispatchEvent']) realm[name] = EventTarget.prototype[name].bind(realm);
  const around = place.framed ? strangersWindow() : realm;
  Object.assign(realm, { window: realm, self: realm, frames: realm, top: around, parent: around });
  const { navigator, performance, scheduler: tasks, visualViewport, CSS, crypto } = realm;
  watchNames({ window: Window.prototype, document: Document.prototype, event: Event.prototype, 'a 2D canvas': CanvasRenderingContext2D.prototype,
    'the card': WebGL2RenderingContext.prototype, navigator, performance, scheduler: tasks, visualViewport, CSS, crypto, history, location });
  const live = (on, name, side) => Object.defineProperty(on, name, { configurable: true, enumerable: true, get: () => screen[side] });
  for (const side of ['width', 'height']) {
    for (const name of ['inner', 'outer']) live(realm, name + side[0].toUpperCase() + side.slice(1), side);
    live(realm.visualViewport, side, side);
  }
  return realm;
}
function newDocument(html) {
  const document = new Document();
  document.childNodes = parseHtml(html).childNodes.filter((c) => c.nodeType === 1);
  for (const child of document.childNodes) child.parentNode = document;
  return Object.assign(document, {
    visibilityState: 'visible', hidden: false, readyState: 'loading', currentScript: null,
    timeline: { get currentTime() { return world.now; } },
    fonts: {
      ready: Promise.resolve(), status: 'loaded', size: 0, load: async () => [], check: () => true, addEventListener() {},
      removeEventListener() {}, forEach() {},
    },
  });
}
const isScript = (el) => el.localName === 'script' && !el.attrs_.has('src') && /^$|javascript|module/.test(el.attrs_.get('type') ?? '');

/**
 * Open the page in a new window: read its HTML, run its script, and tell it that it is loaded.
 *   place: { url, screen, card, agent, vendor, platform, model, touches, framed, driven, isAnswered }   what it finds there
 *          (play.mjs, placeOf)
 *   left:  { local, session }   what an earlier visit left in its storage
 * → { kept }, a function that says what this visit has in its storage.
 */
export async function openPage(html, place, left = {}) {
  closePage();
  emptyWorld(place);
  const storage = { local: new Storage('local', left.local), session: new Storage('session', left.session) };
  const window = newWindow(place, storage), document = (world.document = window.document = newDocument(html));
  world.version++;
  for (const el of document.all_().filter(isScript)) {
    try { vm.runInContext(el.textContent, window, { filename: SCRIPT }); } catch (e) { report(e, 'the script'); }
    await settle();
  }
  const steps = [['interactive', document, 'DOMContentLoaded'], ['complete', window, 'load'], ['', window, 'pageshow']];
  for (const [state, target, type] of steps) {
    if (state) { document.readyState = state; tell(document, new Event('readystatechange')); }
    tell(target, new Event(type, { bubbles: target === document }));
    await settle();
  }
  return { kept: () => ({ local: storage.local.all_(), session: storage.session.all_() }) };
}

/** Nothing of the page that was open goes on: its timers, frames, observers and canvases are forgotten. */
export function closePage() {
  forgetAll();
  forgetObservers();
  forgetPaints();
  forgetSheet();
  forgetBlobs();
  captured.clear();
  numberElementsAfresh();
}

/**
 * One frame, in this order: the timers that are due, what the hand does, the page's frames, those who watch its boxes, its
 * tasks, its idle callbacks. Then the frame's paints are written down.
 */
export async function frame(act = null, ms = 1000 / 60) {
  const at = world.now + ms;
  await runTimers(at);
  world.now = at;
  if (act) { guarded(act); await settle(); await runTasks(); }
  await runFrames();
  await tellBoxes();
  await runTasks();
  await runIdle();
  await runTasks();
  sayPaints();
}
/** The window is given another size. */
export function resize(width, height) {
  Object.assign(world.screen, { width, height });
  world.version++;
  tell(world.window, new events.UIEvent('resize'));
  tellQueries();
}
