// page-tape.mjs — the page's tape: what src/page-loop.js of a tree does, frame by frame, played in Node on recording
// stand-ins. The command is tools/page-tape.mjs; the spec is docs/reports/refactor/design/spec-state.md, lane T1, and
// "The same, by tool", the line *tape*: "every read and write of page state (by field, through a key or the record),
// question to a part, clock read, draw with its arguments, and timer, in order, over rest, drag, a coast that ends,
// Play that stops, a slider, a zoom". The state lanes (F page-facade, G frame-state, read-loop, B bags, S page-store)
// are held to it: their tape against their BASE, line for line.
//
// WHAT IS REAL. The tree's src/page-loop.js and everything it imports (src/model.js, src/plan-pattern.js, ...),
// driven by the tree's own src/loop.js: its tick, its stages in their order, its slack queue, and the quicker witness
// of the clock's rate it puts on the pacer it is given (loop.setPacer, as src/page.js does): before the pacer's
// take-out (ae5f55e) a wrapper of loop.js's own over the stand-in, since then the stand-in's own `stepUp`, which
// loop.js switches on (createPacerStandIn, below). The flags as the page defines them (the tree's domain-gl.js and
// chain-gl.js are loaded for 'domain.gl', 'sphere.gl' and 'commas.glRest', which the loop reads and its own imports do
// not define). And the bag createPageLoop is handed: the text of that call in the tree's src/page.js, evaluated over a
// scope that stands in for page.js's own names, so that `getModel: () => m` reads the field m,
// `setDirty2: (v) => { dirty2 = v; }` writes the field dirty2, `clearProbe: () => { probe = null; }` writes probe, and
// `getSphereChart: () => activeSphereChart()` asks the page's function. Only the language's globals and a few of the
// browser's go past that scope (JS_GLOBALS); every other free name is page.js's. A read through a key and a read
// through the record are one line. THE RECORD is made as page.js makes it, from page.js's own text: its
// `<name> = createPageState(<args>)` (spec-state, sections 1 and 3, F step 2). With a façade there (lane F on:
// `createPageState({ get glide() { return glide; }, set glide(v) { glide = v; }, … })`) that call is evaluated as it
// stands, over the same scope as the bag, by the tree's own createPageState: so a read or a write through the record
// is written down once, by the page.js name its accessor reaches, and an accessor wired to another `let` is seen at its
// first read. With no argument (lane S on: the record holds the state itself) the tree's createPageState is asked for
// its store, and the record is one of the same records and fields, each an accessor over the world here that writes
// down, sealed and frozen as the store's are. Where page.js makes no record, none is made here: a `page` the bag hands
// without one is a name page.js does not have.
//
// WHAT STANDS IN, and writes down what it is asked and what it answers: the parts the bag hands over (disc, fluid,
// playCtrl, stage, pane, paneBridge, sceneCtrl, pageFidelity with its meter, governor and sync monitor (syncMon, whose
// paced(t) the loop calls since 2c8e1f0: a tree before it never reads it, and tapes as it did), the motion pacer,
// stage2; the pacer's rule is a model of the page's, its witness of the clock's rate the page's: createPacerStandIn);
// the page's functions it hands over (shown2, fluidy, flushSlide, stepPlay, ...); the two singletons the loop imports
// for itself, perf (src/perf.js) and the geometry worker (src/geo-worker-client.js), whose methods are replaced on the
// object; and the browser: frames asked for and given, the frame-end task, setTimeout and clearTimeout, reportError,
// the clock (performance.now; Date.now and Math.random too, should anything ask), and for a still (pageLoop.shot) the
// DOM's createElement, a canvas, its 2D context and getComputedStyle. Their answers come from the run's script (RUNS
// below), which is this tool's and the same for both trees. Their own work (a draw, a scene) moves the clock by the
// script's costs, so that times.*, the load's moving mean and the DRS tiers are reached. The meters' stand-in does to
// the loop what src/page-fidelity.js's afterFrameFidelity does (the streak; the four `drew` flags and the DRS restore
// cleared; the fidelity exposure begun again) and reads fstate where it does.
//
// A LINE is one event, in the order it happened:
//   get <field> → v              a read of page state (a key of the bag, the record, or a name of page.js's scope)
//   set <field> ← v              a write of page state;  times.<k> ← v  a write into the frame's times
//   <part>.<method>(args) → r    a question or a command to a part (no arrow: it gave nothing back)
//   <part>.<prop> → v            a value read off a part;   <part>.<prop> ← v   a value written onto one
//   page.<fn>(args) → r          one of page.js's functions, asked
//   clock → t                    performance.now();  date → t  Date.now();  random → x  Math.random()
//   timer #n in ms   clear #n    setTimeout and clearTimeout;  ── timer #n at t  one going off
//   frame asked    frame cancelled    loop.request(r)    loop.later(key, fn, budget)    loop.cancelLater(key)
//   frameEnd.after    ── after the frame                   the frame-end task and its running
//   ── frame n at t    gate → plan    stage <name>    end → info    fstate {…}    (the loop's frame, as loop.js runs it;
//                                                          the plan and the info by content alone, no @n: loop.js keeps
//                                                          neither; fstate's 21 fields where the meters read them, and
//                                                          after the frame)
//   ══ <run>: <what the script does>                       the script, between frames (its own doings are untold)
//   ✗ threw <message>    ✗ reported <message>              an error that left the loop; one loop.js caught and reported
// A value: a primitive exactly (String(x); -0 kept; a string quoted); an object by its identity, @n, numbered in the
// order the tape first meets it, with its content where it is an argument, an answer or a written value (keys sorted;
// a nested object met before by @n alone; a nested one longer than 240 characters as its length and sha1); where it is
// read, by @n, and its content the first time if it is short and flat. A function is `fn`; a part is <its name>.
//
// WHERE a line was made (the innermost frame of the tree's src/ on the stack, and the page-loop.js line under it,
// `src/plan-pattern.js:53 ← src/page-loop.js:642`) is kept beside the tape and shown at a difference. It is never
// compared: an edit moves line numbers.
//
// NOT ON THE TAPE, so never proven by one: page.js itself beyond the bag's text (its functions are the script's
// stand-ins; its own reads of state are not the loop's); what the parts do with what they are told (no pixel, no GL);
// reads of a part's methods' existence (`if (disc.setRiemannView)`: a method of the stand-in is there, untold);
// window.devicePixelRatio (2); reads into a state object's members (m.st.view, print.kind: the field is told, its
// members are not) except writes into `times`, which are; the meters' own feeds (onHandover, onClock, onFrameEnd: the
// meters' tape, tools/meter-tape.mjs, has them); the page's pacer itself (motion-60hz.js: its rule, its ring, its
// rhythm, and since the take-out its witness, whose numbers test/loop.test.js and tools/pacer-beats.mjs hold), for the
// pacer here is this tool's. What of src/page-loop.js and src/loop.js no run reaches, --coverage says
// (tools/page-tape.mjs). Two machines, or two versions of Node, are not promised one tape.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { partsWithSrc } from './parts-with-src.mjs';

/** The tape's format: two tapes are compared only when one format made both. */
export const PAGE_TAPE_FORMAT = 2;   // (2 since 14 Dec 2026: the pacer's answers say their rate; `surface` asks more)
const HERE = fileURLToPath(import.meta.url);

/** The globals a closure of page.js's bag may use as globals (every other free name is page.js's own). */
const JS_GLOBALS = new Set(['undefined', 'NaN', 'Infinity', 'globalThis', 'Math', 'Number', 'String', 'Boolean', 'Object', 'Array',
  'JSON', 'Symbol', 'Set', 'Map', 'WeakMap', 'WeakSet', 'Date', 'Error', 'TypeError', 'RangeError', 'Promise', 'Reflect', 'Proxy',
  'BigInt', 'parseInt', 'parseFloat', 'isFinite', 'isNaN', 'console', 'performance', 'window', 'document', 'navigator',
  'location', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'queueMicrotask', 'structuredClone',
  'Float32Array', 'Float64Array', 'Int8Array', 'Int16Array', 'Int32Array', 'Uint8Array', 'Uint8ClampedArray', 'Uint16Array',
  'Uint32Array', 'ArrayBuffer', 'URL', 'URLSearchParams', 'encodeURIComponent', 'decodeURIComponent']);

/** The 21 fields of the loop's fstate (page-loop.js), as the meters read them; written after every frame. */
export const FSTATE_FIELDS = [
  'hadSlide', 'hadPhase', 'fluidRunning', 'fluidShutNow', 'animating', 'preScene', 'moved0', 'didMove', 'zoomChanged',
  'zoomLogDelta', 'motion', 'keepMoving', 'restSnap', 'drewNonFluid2', 'drewPattern2', 'drewSurface3', 'notifiedSurface3',
  'consumedInputSeq', 'hasConsumedInputSeq', 'fastCollar', 'inLodStill',
];

// ------------------------------------------------------------------------------------------------- values as text

const NEST_LIMIT = 240, PEEK_LIMIT = 160, STR_LIMIT = 160;
const digestOf = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const IDENT = /^[A-Za-z_$][\w$]*$/;

/**
 * The text of values on a tape. Objects are numbered by identity in the order they are first met (@1, @2, ...), so two
 * runs that meet the same objects in the same order write the same numbers. `names` gives the stand-ins their names.
 */
export function createShow(names = new WeakMap()) {
  const ids = new Map();
  let next = 1;
  const prim = (v) => {
    if (v === null) return 'null';
    switch (typeof v) {
      case 'undefined': return 'undefined';
      case 'boolean': return String(v);
      case 'number': return Object.is(v, -0) ? '-0' : String(v);
      case 'bigint': return v + 'n';
      case 'string': return v.length > STR_LIMIT ? `‹string ${v.length} #${digestOf(v)}›` : JSON.stringify(v);
      case 'symbol': return String(v);
      default: return null;
    }
  };
  const idOf = (o) => {
    let n = ids.get(o);
    const fresh = n === undefined;
    if (fresh) { n = next++; ids.set(o, n); }
    return [n, fresh];
  };
  const get = (o, k) => { try { return o[k]; } catch (e) { return `‹threw ${e && e.message}›`; } };
  const keyText = (k) => (IDENT.test(k) ? k : JSON.stringify(k));
  function content(o, member) {
    if (Array.isArray(o)) return '[' + o.map((x) => member(x)).join(',') + ']';
    if (ArrayBuffer.isView(o)) return `${o.constructor.name}[` + Array.from(o, (x) => prim(x)).join(',') + ']';
    if (o instanceof Set) return 'Set{' + [...o].map((x) => member(x)).join(',') + '}';
    if (o instanceof Map) return 'Map{' + [...o].map(([k, x]) => member(k) + '=>' + member(x)).join(',') + '}';
    const proto = Object.getPrototypeOf(o);
    const tag = proto === Object.prototype || proto === null ? '' : (proto && proto.constructor && proto.constructor.name) || '?';
    return tag + '{' + Object.keys(o).sort().map((k) => keyText(k) + ':' + member(get(o, k))).join(',') + '}';
  }
  function nested(v) {
    const p = prim(v);
    if (p !== null) return p;
    if (names.has(v)) return `<${names.get(v)}>`;
    if (typeof v === 'function') return 'fn';
    const [n, fresh] = idOf(v);
    if (!fresh) return '@' + n;
    const c = content(v, nested);
    return c.length + 4 > NEST_LIMIT ? `@${n}‹${c.length} #${digestOf(c)}›` : '@' + n + c;
  }
  /** A value given or given back: its content, whatever was met before (nested values as `nested`). */
  function show(v) {
    const p = prim(v);
    if (p !== null) return p;
    if (names.has(v)) return `<${names.get(v)}>`;
    if (typeof v === 'function') return 'fn';
    const [n] = idOf(v);
    return '@' + n + content(v, nested);
  }
  /** The members of a record the tape writes itself (fstate): its content, the record taking no number. */
  function fields(o) { return content(o, nested); }
  /** A value read: an object by @n, and its content the first time if it is short and holds no object. */
  function peek(v) {
    const p = prim(v);
    if (p !== null) return p;
    if (names.has(v)) return `<${names.get(v)}>`;
    if (typeof v === 'function') return 'fn';
    const [n, fresh] = idOf(v);
    if (!fresh) return '@' + n;
    let flat = true;
    const member = (x) => { const q = prim(x); if (q === null) { flat = false; return '?'; } return q; };
    const c = content(v, member);
    return flat && c.length <= PEEK_LIMIT ? '@' + n + c : '@' + n + '‹…›';
  }
  return { show, peek, prim, fields };
}

// ------------------------------------------------------------------------------- the bag's text in src/page.js

/** The index of the bracket that closes the one at `open`, past strings, templates, comments and regular expressions. */
export function closingBracket(src, open) {
  const pairs = { '(': ')', '[': ']', '{': '}' };
  const stack = [];
  let prev = '';                      // the last significant character, to tell a regular expression from a division
  let i = open;
  const isRegexStart = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /\b(return|typeof|case|in|of|new|delete|void|throw|else|do)$/.test(prev);
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      i = j + 1; prev = c; continue;
    }
    if (c === '`') {
      // a template: its ${ … } parts are code, read with a stack of their own
      let j = i + 1;
      while (j < src.length && src[j] !== '`') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') { j = closingBracket(src, j + 1) + 1; continue; }
        j++;
      }
      i = j + 1; prev = '`'; continue;
    }
    if (c === '/' && isRegexStart()) {
      let j = i + 1, inClass = false;
      while (j < src.length) {
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '[') inClass = true;
        else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) break;
        else if (d === '\n') break;
        j++;
      }
      j++;
      while (j < src.length && /[a-z]/i.test(src[j])) j++;
      i = j; prev = 'x'; continue;
    }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === ')' || c === ']' || c === '}') {
      if (stack.pop() !== c) throw new Error(`page-tape: brackets do not pair at ${i}`);
      if (stack.length === 0) return i;
    }
    if (/\s/.test(c)) { i++; continue; }
    if (/[\w$]/.test(c)) {
      let j = i;
      while (j < src.length && /[\w$]/.test(src[j])) j++;
      prev = src.slice(i, j); i = j; continue;
    }
    prev = c;
    i++;
  }
  throw new Error('page-tape: no closing bracket');
}

/**
 * Where a page.js text makes its record of state (spec-state, section 3, F step 2): its first `<name> =
 * createPageState(<args>)` outside a comment, as { name, args } (args: the text between the call's brackets, '' for
 * none), or null where it makes none.
 */
export function pageRecordOf(pageJs) {
  const re = /(?<![.\w$])([A-Za-z_$][\w$]*)\s*=\s*createPageState\s*\(/g;
  let m;
  while ((m = re.exec(pageJs))) {
    const before = pageJs.slice(pageJs.lastIndexOf('\n', m.index) + 1, m.index);
    if (/\/\/|\/\*/.test(before) || /^\s*\*/.test(before)) continue;      // (in a comment)
    const open = m.index + m[0].length - 1;
    return { name: m[1], args: pageJs.slice(open + 1, closingBracket(pageJs, open)) };
  }
  return null;
}

/** The object literal createPageLoop is called with in a page.js text, as text (null: no such call). */
export function bagLiteralOf(pageJs) {
  const re = /\bcreatePageLoop\s*\(\s*\{/g;
  let m;
  while ((m = re.exec(pageJs))) {
    const before = pageJs.slice(Math.max(0, m.index - 120), m.index);
    if (/\b(function|import)\s*[{\s\w,]*$/.test(before)) continue;           // (the import, or a declaration)
    const open = m.index + m[0].length - 1;
    return pageJs.slice(open, closingBracket(pageJs, open) + 1);
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ the recorder

/**
 * Record one run of a tree: `root` holds src/ (and package.json); `run` is an id of RUNS. Loads the tree's modules
 * into this thread, so call it once a thread (a worker of recordTree, or a process of its own).
 */
export async function recordRun({ root, run: runId, where: keepWhere = true, coverage = false }) {
  const run = RUNS.find((r) => r.id === runId);
  if (!run) throw new Error(`page-tape: no run ${runId}`);
  // (by its real path: Node names a module by it, so a tree under a link, as os.tmpdir() is on a Mac, keeps its places)
  const rootAbs = fs.realpathSync(path.resolve(root));
  const srcUrl = pathToFileURL(path.join(rootAbs, 'src')).href + '/';
  const lines = [], places = [];
  let quiet = 1;                                  // nothing is written until the loop is made
  const names = new WeakMap();
  const { show, peek, fields } = createShow(names);

  // ---- where a line was made: the first frame of the tree's src/ on the stack
  const placeOf = () => {
    const o = {};
    const lim = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    Error.captureStackTrace(o, placeOf);
    Error.stackTraceLimit = lim;
    // (the innermost frame in src/, and the loop's own line under it when that frame is another file's)
    let first = '';
    for (const l of String(o.stack).split('\n')) {
      const i = l.indexOf(srcUrl);
      if (i < 0) continue;
      const m = /^([^:)]+):(\d+)/.exec(l.slice(i + srcUrl.length));
      if (!m) continue;
      const at = `src/${m[1]}:${m[2]}`;
      if (!first) { first = at; if (m[1] === 'page-loop.js') return first; continue; }
      if (m[1] === 'page-loop.js') return `${first} ← ${at}`;
    }
    return first;
  };
  // (a line's text is made only when it is written: a hushed stretch renders nothing, so it numbers no object)
  const line = (s) => {
    if (quiet) return -1;
    lines.push(typeof s === 'function' ? s() : s);
    if (keepWhere) places.push(placeOf());
    return lines.length - 1;
  };
  const amend = (i, s) => { if (i >= 0) lines[i] += s; };
  const hush = (fn) => { quiet++; try { return fn(); } finally { quiet--; } };

  // ---- the browser: a clock, timers, frames, the frame-end task
  const real = { now: performance.now.bind(performance), dateNow: Date.now, random: Math.random, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, setImmediate: globalThis.setImmediate };
  let vnow = 0;
  const DAY = Date.UTC(2026, 11, 14);
  let seed = 0x2545f491;
  performance.now = () => { line(() => `clock → ${show(vnow)}`); return vnow; };
  Date.now = () => { line(() => `date → ${DAY + vnow}`); return DAY + vnow; };
  Math.random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    const x = ((seed >>> 0) % 1000003) / 1000003;
    line(() => `random → ${x}`);
    return x;
  };
  const timers = new Map();
  let timerSeq = 0;
  globalThis.setTimeout = (fn, ms, ...args) => {
    const id = ++timerSeq, d = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, due: vnow + d, fn, args });
    line(() => `timer #${id} in ${show(Number(ms))}`);
    return id;
  };
  globalThis.clearTimeout = (id) => { line(() => `clear #${show(id)}`); timers.delete(id); };
  globalThis.setInterval = (fn, ms) => { throw new Error(`page-tape: setInterval(${ms}) is not stood in for`); };
  globalThis.clearInterval = (id) => { line(() => `clear interval #${show(id)}`); };
  globalThis.window = { devicePixelRatio: 2 };
  const realReportError = globalThis.reportError;
  globalThis.reportError = (e) => { line(() => `✗ reported ${e && e.message}`); };

  const restore = () => {
    if (realReportError) globalThis.reportError = realReportError; else delete globalThis.reportError;
    performance.now = real.now; Date.now = real.dateNow; Math.random = real.random;
    globalThis.setTimeout = real.setTimeout; globalThis.clearTimeout = real.clearTimeout;
    globalThis.setInterval = real.setInterval; globalThis.clearInterval = real.clearInterval;
    delete globalThis.window;
  };

  let session = null;
  try {
    // ---- what of the loop's two files the run ran (V8's own count of blocks: --coverage)
    if (coverage) {
      const { Session } = await import('node:inspector/promises');
      session = new Session();
      session.connect();
      await session.post('Profiler.enable');
      await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    }
    // ---- the tree's modules
    const mod = async (f) => import(new URL(f, srcUrl).href);
    const pageLoopMod = await mod('page-loop.js');
    const { loop } = await mod('loop.js');
    const { perf } = await mod('perf.js');
    const geo = await mod('geo-worker-client.js');
    const model = await mod('model.js');
    // (a layout is made and moved by figure-layout.js since Mon 21 Dec 2026; an older tree has it in figure.js)
    const figure = { ...await mod('figure.js'), ...await mod('figure-layout.js').catch(() => ({})) };
    const motionMod = await mod('vendor/motion/motion-60hz.js');
    const psu = await mod('vendor/psu.js');
    const tree = await mod('tree.js');
    // the flags the loop reads that modules outside its own imports define, with the page's defaults ('domain.gl' in
    // domain-gl.js, 'sphere.gl' and 'commas.glRest' in chain-gl.js): as the page has them, all three are on
    for (const f of ['chain-gl.js', 'domain-gl.js']) { try { await mod(f); } catch { /* a tree without it: the flag stays unset */ } }
    let pageStateMod = null;
    if (fs.existsSync(path.join(rootAbs, 'src', 'page-state.js'))) pageStateMod = await mod('page-state.js');
    const pageJs = fs.readFileSync(path.join(rootAbs, 'src', 'page.js'), 'utf8');
    const bagText = bagLiteralOf(pageJs);
    if (!bagText) throw new Error('page-tape: src/page.js holds no createPageLoop({ … }) call');

    // ---- recording stand-ins
    const callText = (who, k, a) => `${who}.${k}(${a.map(show).join(', ')})`;
    const ask = (who, k, fn, self, a) => {
      const at = line(() => callText(who, k, a));
      let r;
      try { r = fn.apply(self, a); } catch (e) { if (at >= 0) amend(at, ` ✗ threw ${e && e.message}`); throw e; }
      if (at >= 0 && r !== undefined) amend(at, ` → ${show(r)}`);
      return r;
    };
    /** A part: its methods write down every call; a value read off it, or written onto it, is written down. */
    const part = (name, impl) => {
      const wrapped = new Map(), outside = new Set();
      const proxy = new Proxy(impl, {
        get(t, k) {
          if (typeof k !== 'string') return t[k];
          const v = t[k];
          if (typeof v === 'function') {
            if (outside.has(k)) return v;
            let w = wrapped.get(k);
            if (!w) { w = function (...a) { return ask(name, k, v, t, a); }; wrapped.set(k, w); }
            return w;
          }
          line(() => `${name}.${k} → ${peek(v)}`);
          return v;
        },
        set(t, k, v) {
          if (typeof k === 'string') { line(() => `${name}.${k} ← ${show(v)}`); if (typeof v === 'function') outside.add(k); }
          t[k] = v;
          return true;
        },
      });
      names.set(proxy, name);
      return proxy;
    };
    /** One of page.js's functions, as the script answers it. */
    const pageFn = (name, impl) => {
      const f = function (...a) { return ask('page', name, impl, this, a); };
      names.set(f, `page.${name}`);
      return f;
    };

    // ---- the world: page.js's state as the run begins, and the hand
    const S = makeStage(run, { model, figure, motion: motionMod, psu, tree, vnowOf: () => vnow, line, hush, show });
    const W = S.W;
    // (a name of page.js's that the world here has no field for, read or written on the tape, is named in the tape's
    //  meta: there the tape reads `undefined` where the page has a value)
    const unknown = new Set();
    const known = (f) => { if (!quiet && !Object.prototype.hasOwnProperty.call(W, f)) unknown.add(f); };
    const reads = (f) => { known(f); const v = W[f]; line(() => `get ${f} → ${peek(v)}`); return v; };
    const writes = (f, v) => { known(f); line(() => `set ${f} ← ${show(v)}`); W[f] = v; };
    // `times` is written into by the loop: its members' writes are on the tape
    const timesRec = (obj) => new Proxy(obj, {
      set(t, k, v) { if (typeof k === 'string') line(() => `times.${k} ← ${show(v)}`); t[k] = v; return true; },
    });
    W.times = timesRec(W.times || {});

    // ---- the parts and the page's functions of this run
    const parts = S.parts(part);
    const fns = {};
    for (const [k, impl] of Object.entries(S.fns)) fns[k] = pageFn(k, impl);
    const consts = S.consts;

    // ---- perf and the geometry worker: the loop imports them itself; their methods stand in on the object
    const perfStandIn = { registerStage: (n) => String(n) };
    for (const k of Object.keys(perf)) if (typeof perf[k] === 'function') {
      const impl = perfStandIn[k] || (() => undefined);
      perf[k] = function (...a) { return ask('perf', k, impl, this, a); };
    }
    let geoOnResult = null;
    const geoStandIn = {
      warmUp: () => false,
      setOnResult: (fn) => { geoOnResult = typeof fn === 'function' ? fn : null; },
      submit: (req) => {
        const seq = req && Number.isFinite(req.seq) ? req.seq : 0;
        const key = req ? String(req.key) : '';
        // (the worker's answer comes back a little later: the rims of every feature, as the worker gives them)
        globalThis.setTimeout(() => {
          if (!geoOnResult) return;
          line('── the geometry worker answers');
          geoOnResult({ ok: true, key, seq, fast: false, stale: false, fallback: false, rims: S.rimsFor(req) });
        }, 30);
        return { mode: 'worker', seq, queued: false };
      },
    };
    for (const k of ['warmUp', 'setOnResult', 'submit']) geo.geoWorker[k] = function (...a) { return ask('geoWorker', k, geoStandIn[k], this, a); };

    // ---- the loop, as page.js and page-meter.js set it up: the pacer, and the browser's frames
    let rafCb = null, rafSeq = 0;
    const posted = [];
    let armed = -1, frameEndPosted = false;
    hush(() => {
      loop.setPacer(parts.motionPacer);
      loop.configure({
        requestFrame: (cb) => { line('frame asked'); rafCb = cb; return ++rafSeq; },
        cancelFrame: (id) => { line(() => `frame cancelled #${show(id)}`); if (id === rafSeq) rafCb = null; },
        createFrameEndClock: () => ({
          arm(n) { line(() => `frameEnd.arm(${show(n)})`); armed = n; frameEndPosted = true; },
          after(fn) { line('frameEnd.after'); posted.push(fn); frameEndPosted = true; },
          close() {},
        }),
      });
    });
    // what the page's loop asks loop.js for, and the frame's own steps, written down
    const was = { configure: loop.configure, registerStage: loop.registerStage, request: loop.request, later: loop.later, cancelLater: loop.cancelLater };
    loop.configure = (patch = {}) => {
      line(() => `loop.configure(${Object.keys(patch).sort().join(', ')})`);
      const p = { ...patch };
      // (what the gate and the frame's end hand loop.js is told by its content alone: loop.js reads its members and
      //  keeps nothing, so a record kept and reused where a fresh one was made, or the other way, changes nothing)
      const plain = (r) => (r && typeof r === 'object' ? fields(r) : show(r));
      if (typeof patch.beforeFrame === 'function') p.beforeFrame = (t) => { const r = patch.beforeFrame(t); line(() => `gate → ${plain(r)}`); return r; };
      if (typeof patch.afterFrame === 'function') p.afterFrame = (ctx) => { const r = patch.afterFrame(ctx); line(() => `end → ${plain(r)}`); return r; };
      return was.configure(p);
    };
    loop.registerStage = (name, fn, o) => {
      line(() => `loop.registerStage(${show(name)}, ${show(o)})`);
      return was.registerStage(name, (ctx) => { line(() => `stage ${name}`); return fn(ctx); }, o);
    };
    loop.request = (reason) => { line(() => `loop.request(${reason === undefined ? '' : show(reason)})`); return was.request(reason); };
    loop.later = (...a) => { line(() => `loop.later(${a.map(show).join(', ')})`); return was.later(...a); };
    loop.cancelLater = (key) => { line(() => `loop.cancelLater(${show(key)})`); return was.cancelLater(key); };

    // ---- the scope page.js's bag is evaluated in
    const table = new Map();
    for (const [k, v] of Object.entries(parts)) table.set(k, v);
    for (const [k, v] of Object.entries(fns)) table.set(k, v);
    for (const [k, v] of Object.entries(consts)) table.set(k, v);
    // (page.js keeps its parts in one record, since 21 Dec 2026, and reads this one off it when it is needed)
    // (and the print's own part, asked when a cut's figure has come to rest: it paints no pixel here)
    table.set('parts', { timeColor: { tcOverlay: table.get('tcOverlay') }, print: { syncTorus() {} } });
    // (in page.js a free name of the bag is first one of page.js's own: a let, a const, a function, an import. Here
    // it is the table's or the world's, and only the language's own globals and the few of the browser's a closure
    // may use go past the scope: any other name is page.js's, read as state, and named in the tape's meta if the
    // world has no such field; a new import a closure calls throws on the tape, and is seen)
    const scope = new Proxy(Object.create(null), {
      has(_, k) {
        if (typeof k !== 'string') return false;
        if (table.has(k) || Object.prototype.hasOwnProperty.call(W, k)) return true;
        return !JS_GLOBALS.has(k);
      },
      get(_, k) {
        if (typeof k !== 'string') return undefined;
        if (table.has(k)) return table.get(k);
        return reads(k);
      },
      set(_, k, v) { writes(k, v); return true; },
    });
    // eslint-disable-next-line no-new-func
    const makeBag = new Function('scope', `with (scope) { return (${bagText}); }`);

    // ---- the record, as page.js makes it (spec-state, section 1: `createPageState(src?)`; section 3, F step 2: the
    // façade). Made before the bag, as page.js makes it before the bags that take it, and hushed, as page.js makes it
    // before the loop: only what is read or written through it afterwards is on the tape.
    const pageDecl = pageRecordOf(pageJs);
    const makeRecord = () => {
      if (!pageDecl) return;
      const cps = pageStateMod && pageStateMod.createPageState;
      if (typeof cps !== 'function') throw new Error(`page-tape: page.js makes ${pageDecl.name} by createPageState, and src/page-state.js exports none`);
      let rec;
      if (pageDecl.args.trim()) {
        // the façade: page.js's own call, as it stands, over page.js's names; the tree's createPageState makes the
        // records over its accessors, which read and write page.js's `let`s and so are written down by their names
        table.set('createPageState', cps);
        try {
          // eslint-disable-next-line no-new-func
          rec = new Function('scope', `with (scope) { return createPageState(${pageDecl.args}); }`)(scope);
        } finally { table.delete('createPageState'); }
      } else {
        // the store: the tree's records, each field an accessor over the world here, which stands for page.js's state
        const store = cps();
        if (!store || typeof store !== 'object') throw new Error(`page-tape: createPageState() gave ${typeof store}, not a record`);
        rec = {};
        for (const [r, of] of Object.entries(store)) {
          if (!of || typeof of !== 'object') { rec[r] = of; continue; }
          // (a record the world here holds whole is one name on the tape: the print, which the painters are handed whole)
          if (Object.prototype.hasOwnProperty.call(W, r)) { Object.defineProperty(rec, r, { get: () => reads(r), enumerable: true }); continue; }
          const o = {}, frozen = Object.isFrozen(of);
          for (const f of Object.keys(of)) {
            Object.defineProperty(o, f, {
              get: () => reads(f),
              set: (v) => { if (frozen) throw new TypeError(`Cannot assign to read only property '${f}' of object '#<Object>'`); writes(f, v); },
              enumerable: true,
            });
          }
          if (frozen || Object.isSealed(of)) Object.seal(o); else if (!Object.isExtensible(of)) Object.preventExtensions(o);
          rec[r] = o;
        }
        if (Object.isFrozen(store)) Object.freeze(rec); else if (Object.isSealed(store)) Object.seal(rec); else if (!Object.isExtensible(store)) Object.preventExtensions(rec);
      }
      if (rec && typeof rec === 'object') {
        names.set(rec, pageDecl.name);
        for (const [r, { value: o }] of Object.entries(Object.getOwnPropertyDescriptors(rec))) if (o && typeof o === 'object' && !names.has(o)) names.set(o, `${pageDecl.name}.${r}`);
      }
      table.set(pageDecl.name, rec);
    };

    // ---- made: the bag and the loop. An error from here on ends the run with a line of its own (a tree that throws
    // is a tape that differs, not a tape that could not be made)
    quiet = 0;
    line(() => `══ ${run.id}: ${run.says}`);
    line('── made');
    let api = null;
    try {
      hush(makeRecord);
      const bag = makeBag(scope);
      api = pageLoopMod.createPageLoop(bag);
    } catch (e) {
      line(() => `✗ threw ${e && e.message}`);
    }
    S.api = api;

    // ---- the frames: the browser's turns, at the script's times
    const after = () => {
      if (!frameEndPosted) return;
      frameEndPosted = false;
      line('── after the frame');
      armed = -1;
      while (posted.length) { const fn = posted.shift(); try { fn(); } catch (e) { line(() => `✗ threw ${e && e.message}`); } }
    };
    let frameNo = 0;
    const fstateLine = () => {
      const fs = api && api.fstate;
      if (!fs) return;
      const o = {};
      for (const k of FSTATE_FIELDS) o[k] = fs[k];
      line(() => `fstate ${fields(o)}`);
    };
    S.fstateLine = fstateLine;
    const runTimersTo = (t) => {
      for (;;) {
        let due = null;
        for (const x of timers.values()) if (x.due <= t && (!due || x.due < due.due || (x.due === due.due && x.id < due.id))) due = x;
        if (!due) break;
        timers.delete(due.id);
        if (due.due > vnow) vnow = due.due;
        line(() => `── timer #${due.id} at ${show(vnow)}`);
        try { due.fn(...due.args); } catch (e) { line(() => `✗ threw ${e && e.message}`); }
        after();
      }
      if (t > vnow) vnow = t;
    };
    if (api) try { S.drive({
      /** The browser's next refresh at time t: timers that are due, then the frame if one was asked for. */
      vsync(t) {
        if (vnow > t) return false;                       // (the last frame's work ran past this refresh)
        runTimersTo(t);
        if (!rafCb) return false;
        const cb = rafCb;
        rafCb = null;
        vnow = t;
        line(() => `── frame ${frameNo++} at ${show(t)}`);
        try { cb(t); } catch (e) { line(() => `✗ threw ${e && e.message}`); }
        fstateLine();
        after();
        return true;
      },
      now: () => vnow,
      setNow: (t) => { if (t > vnow) runTimersTo(t); },
      request: () => hush(() => loop.request()),
      part,
    }); } catch (e) { quiet = 0; line(() => `✗ threw ${e && e.message} (the run ends here)`); }
    let covered = null;
    if (session) {
      quiet++;
      const got = await session.post('Profiler.takePreciseCoverage');
      covered = {};
      for (const f of COVERED_FILES) {
        const script = got.result.find((x) => x.url === srcUrl + f);
        if (script) covered[f] = linesRun(fs.readFileSync(path.join(rootAbs, 'src', f), 'utf8'), script.functions);
      }
    }
    return { id: run.id, lines, places, covered, meta: { unknown: [...unknown].sort(), frames: frameNo, node: process.version, format: PAGE_TAPE_FORMAT } };
  } finally {
    if (session) { try { session.disconnect(); } catch { /* as it is */ } }
    restore();
  }
}

/** The files whose lines --coverage reports, where the tree has them. */
export const COVERED_FILES = [
  'page-loop.js', 'camera-accumulator.js', 'page-motion.js', 'page-lod.js', 'page-tiler.js', 'page-draw3.js', 'page-fluid-step.js', 'page-bare-fluid.js',
  'page-answers.js', 'page-draw2.js', 'page-draw2-plane.js', 'page-draw2-sphere.js', 'page-collars.js', 'page-shot.js', 'page-edge-band.js', 'page-play-exposure.js',
  'loop.js',
];

/**
 * Each line of a source as V8's block coverage has it: 1 some code on it ran, 0 it holds code and none of it ran, -1 it
 * holds no code (blank, or a comment outside every function's ranges). Ranges nest: an inner one overrides its outer.
 */
export function linesRun(source, functions) {
  const cnt = new Int32Array(source.length).fill(-1);
  const ranges = [];
  for (const fn of functions) for (const r of fn.ranges) ranges.push(r);
  ranges.sort((a, b) => a.startOffset - b.startOffset || (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset));
  for (const r of ranges) cnt.fill(r.count > 0 ? 1 : 0, r.startOffset, Math.min(source.length, r.endOffset));
  const out = [];
  let at = 0;
  for (const text of source.split('\n')) {
    let state = -1;
    const code = text.replace(/\/\/.*$/, '');
    for (let i = 0; i < text.length; i++) {
      if (i >= code.length || /\s/.test(text[i])) continue;
      const c = cnt[at + i];
      if (c === 1) { state = 1; break; }
      if (c === 0) state = 0;
    }
    out.push(state);
    at += text.length + 1;
  }
  return out;
}

/** Lines that are code and ran in no run, merged over runs, as ranges: [{ from, to }] (1-based, inclusive). */
export function notRun(perRun) {
  const n = Math.max(0, ...perRun.map((a) => a.length));
  const out = [];
  let open = null;
  for (let i = 0; i < n; i++) {
    const states = perRun.map((a) => a[i]);
    const ran = states.includes(1), code = states.includes(0) || ran;
    if (code && !ran) { if (open) open.to = i + 1; else open = { from: i + 1, to: i + 1 }; }
    else if (code && ran && open) { out.push(open); open = null; }
  }
  if (open) out.push(open);
  return out;
}

/**
 * Lines that are code and ran in exactly one run, as stretches: [{ from, to, run }] (1-based, inclusive; run: its index).
 * A fault there is seen by the tape in that one world alone.
 */
export function ranInOne(perRun) {
  const n = Math.max(0, ...perRun.map((a) => a.length));
  const out = [];
  let open = null;
  for (let i = 0; i < n; i++) {
    const ran = [];
    for (let r = 0; r < perRun.length; r++) if (perRun[r][i] === 1) ran.push(r);
    if (!ran.length && !perRun.some((a) => a[i] === 0)) continue;          // (no code on it: a stretch goes on past it)
    if (ran.length === 1 && open && open.run === ran[0]) { open.to = i + 1; continue; }
    if (open) { out.push(open); open = null; }
    if (ran.length === 1) open = { from: i + 1, to: i + 1, run: ran[0] };
  }
  if (open) out.push(open);
  return out;
}

// ------------------------------------------------------------------------------------------- the runs' stage

const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const boost = (d) => [Math.cosh(d / 2), 0, Math.sinh(d / 2), 0, 0];
const turnY = (a, v) => {          // a sphere's view turned about the y axis
  const c = Math.cos(a), s = Math.sin(a), R = [c, 0, s, 0, 1, 0, -s, 0, c], out = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[3 * i + j] = R[3 * i] * v[j] + R[3 * i + 1] * v[3 + j] + R[3 * i + 2] * v[6 + j];
  return out;
};

/**
 * The stand-in for the page's motion pacer (createMotionPacer, src/vendor/motion/motion-60hz.js), as page.js hands it
 * to the loop. Its rule is a model of the page's: a beat is a picture's turn when 13 ms have gone by since the last
 * picture, by the frame's time. Its clock is the script's (`clockHz()`: 60, or 120 while a motion says so).
 *
 * It carries the quicker witness of the clock's rate that the page's pacer carries since the pacer's take-out
 * (ae5f55e): `stepUp(isHeeded, maxHz)`, which the tree's loop.js puts on in setPacer (attachFastStepUpPacer). Three
 * beats of 6.5 to 10.5 ms on end say that the clock is fast, twenty-four of 14 to 20 ms that it is 60 again; once it is
 * on, `step` heeds each beat first and judges it by the rate in force, `hz()` and `div()` say that rate, and
 * `wasDeferred()` says whether the last beat was refused (loop.js's tick asks it when a frame was asked for, and gives
 * a refused one the next beat). Before the take-out, loop.js put the same witness on any pacer as a wrapper of its own:
 * it patched step, hz, div and wasDeferred onto this stand-in and handed `told` to its step, and `stepUp` is never
 * called. The witness here is the page's, over this stand-in as that wrapper saw it: a beat's place is its time (no
 * rhythm), there is no ring to relearn, the rate is '60hz', and the clock's highest rate is what loop.js gives. Each
 * step's answer says the rate the beat was judged by (`hz`, `div`), as the page's pacer's answer does, so that the
 * witness's verdict, beat by beat, is on the tape under either loop.js. `every` is the tree's pictureEvery
 * (motion-60hz.js), as the witness has it.
 */
export function createPacerStandIn(clockHz, every = (hz) => Math.max(1, Math.ceil((0.78 * hz) / 60 - 1e-6))) {
  const ownHz = () => clockHz() || 60;
  let lastDrawT = -1, prevDrawT = -1;
  // the witness (motion-60hz.js, the pacer's stepUp): off until the loop puts it on
  let heeded = null, capHz = Infinity;
  let prev = 0;                                   // the place of the beat before (here: its time)
  let fastStreak = 0, slowStreak = 0;
  const fastDts = new Float64Array(8);            // the last fast beats, all of one streak
  let fastDtCount = 0, fastDtHead = 0;
  let fastHz = 0;                                 // the rate in force, 0: the clock's own
  let lastStepRejected = false;
  const clearStreaks = () => { fastStreak = slowStreak = fastDtCount = fastDtHead = 0; };
  const isOverrideLive = () => {
    if (!heeded()) { if (fastHz > 0) { fastHz = 0; clearStreaks(); } return false; }
    return fastHz > 0;                            // (and not the native rate: this stand-in's is '60hz')
  };
  const told = () => (isOverrideLive() ? fastHz : ownHz() > capHz ? capHz : 0);
  const rateNow = () => told() || ownHz();
  const meanFastDt = () => {
    let sum = 0;
    for (let i = 0; i < fastDtCount; i++) sum += fastDts[i];
    return fastDtCount > 0 ? sum / fastDtCount : 1000 / 120;
  };
  const snapHighHz = (estHz, cap) => {
    const est = estHz > cap ? cap : estHz, snaps = [100, 120, 144];
    let best = snaps[0], bestDiff = Math.abs(best - est);
    for (let i = 1; i < snaps.length; i++) {
      if (snaps[i] > cap) break;
      const d = Math.abs(snaps[i] - est);
      if (d < bestDiff) { best = snaps[i]; bestDiff = d; }
    }
    const got = bestDiff / best <= 0.08 ? best : Math.round(est);
    return got > cap ? cap : got;
  };
  /** A beat, for the rate alone. */
  const heed = (ts) => {
    const dt = ts - prev;
    if (prev > 0 && dt >= 0 && dt < 2) return;
    const first = !(prev > 0) || dt < 0 || dt > 100;      // (the first beat, one after a rest, or a clock set back)
    prev = ts;
    if (first) { clearStreaks(); return; }
    if (dt >= 6.5 && dt <= 10.5) {
      fastStreak++;
      slowStreak = 0;
      fastDts[fastDtHead] = dt;
      fastDtHead = (fastDtHead + 1) & 7;
      if (fastDtCount < 8) fastDtCount++;
      if (fastStreak >= 3 && (!(fastHz > 0) || fastDtCount === 8)) {
        const alike = fastDtCount === 8 || Math.max(fastDts[0], fastDts[1], fastDts[2]) - Math.min(fastDts[0], fastDts[1], fastDts[2]) < 1.1;
        fastHz = Math.min(capHz, alike ? snapHighHz(1000 / meanFastDt(), capHz) : 120);
      }
    } else if (dt >= 14.0 && dt <= 20.0) {
      slowStreak++;
      fastStreak = fastDtCount = fastDtHead = 0;
      if (slowStreak >= 24) fastHz = 0;            // (the page's pacer relearns its ring then: none here)
    } else {
      clearStreaks();
    }
  };
  const curRate = () => {
    const hz = rateNow();
    return { hz, div: told() ? every(hz) : every(ownHz()) };
  };
  return {
    step(t, { told: toldGiven = 0 } = {}) {
      let toldNow = toldGiven;
      if (heeded) {
        if (heeded() && Number.isFinite(t) && t > 0) heed(t);
        toldNow = told();
      }
      const hz = toldNow > 0 ? toldNow : ownHz(), div = every(hz);
      const draw = lastDrawT < 0 || t - lastDrawT >= 13.0;
      if (draw) { prevDrawT = lastDrawT; lastDrawT = t; }
      if (heeded) lastStepRejected = !draw;
      const stepSec = draw && prevDrawT >= 0 ? Math.min(0.1, (t - prevDrawT) / 1000) : 1 / 60;
      return draw ? { draw: true, stepSec, openSec: stepSec, taps: 8, frameT: t, hz, div } : { draw: false, stepSec: 0, openSec: 0, taps: 0, frameT: t, hz, div };
    },
    stepUp(isHeeded, maxHz) {
      if (heeded) return;
      heeded = isHeeded;
      capHz = maxHz;
    },
    wasDeferred: () => lastStepRejected,
    getConfig: () => ({ shutter: 1, gate: 0, rate: '60hz' }),
    resetCadence: () => { lastDrawT = -1; prevDrawT = -1; },
    resetDisplayRate() {
      if (heeded) { fastHz = 0; prev = 0; lastStepRejected = false; clearStreaks(); }
      lastDrawT = -1; prevDrawT = -1;
    },
    hz: () => (heeded ? curRate().hz : ownHz()),
    div: () => (heeded ? curRate().div : every(ownHz())),
  };
}

/**
 * The stage of one run: the world (page.js's state), the hand, the parts' and the page's answers, and the driver that
 * plays the run's script. All of it is this tool's, the same for both trees.
 */
function makeStage(run, { model, figure, motion, psu, tree, vnowOf, line, hush, show }) {
  const cfg = { print: 'chain', chart: 'disc', shown2: true, shown3: false, pane: false, fluid: false, waves: false, marks: false, decomposing: false, dark: true, gl: false, reproject: false, mobile: false, ...run.page };
  if (cfg.folding === undefined) cfg.folding = cfg.gl;      // (the folding painter is there where GL is, unless the run says not)
  const m = model.decode(run.sig || PLANE_SIG);
  // the surface's features as the page has them (model.js featuresOf), or three cones where a tree has no such function
  let feats = null;
  try { feats = typeof model.featuresOf === 'function' ? model.featuresOf(m) : null; } catch { feats = null; }
  if (!Array.isArray(feats) || !feats.length) feats = [0, 1, 2].map((i) => ({ kind: 'cone', order: 2, name: 'ABC'[i], color: '#0072B2', key: 'f' + i, i }));
  const featAt = new Map(feats.map((f) => [f.key, f]));
  const print = { kind: cfg.print, size: feats.map(() => 1), cornerSize: [], theta: feats.map(() => 0), polys: feats.map(() => null), corner: [], under: null, cornerUnder: null };
  // the figure's view, and a layout of it (figure.js build), for the runs that show the surface
  let view = { orders: m.st && m.st.orders };
  let L0 = null;
  if (m.kind === 'H' && cfg.shown3) {
    view = { orders: m.st.orders, pieces: model.piecesOf(m), cuts: model.cutsOf(m) };
    L0 = figure.build(view);
  }
  const W = {
    m, feats, featAt, print, sel: [], active: null, pv: null, probe: null, moves: 0, movedAt: -1000, mainTab: cfg.shown3 && !cfg.shown2 ? 'surface' : 'pattern',
    chartKind: cfg.chart, uhpAngle: 0, riemannView: null, patZoom: 1, slideUntil: 0, pendingSlide: null, glide: null,
    phases: [], phaseAt: 0, now3: L0, L: L0, layoutStale: false, sharpAnchor: null, collar: null, collarFor: '', collarFast: false,
    sc: null, scStale: true, tagsSeeded: false, dirty2: true, dirty3: !!cfg.shown3, undrawn3: false, twisting: null, eyeAt: null, guestFrame: null, guestFigure: null,
    guestOpaque3: false, cuffSet: false, cutInkCached: '#0f766e', activeTouchPtrs: new Set(), lastGestureTouch: false,
    flagsSnap: { 'pacer.fastStepUp': true }, knobsSnap: { viscosity: 1 }, decomposing: cfg.decomposing, inTick: false,
    times: { collars: 0, scene: 0, paint: 0, cones: 0, build: 0, builds: 0, weave: 0, bands: 0, gl3: {} },
  };
  // the hand, and what the parts say of it
  const H = { moving: false, holding: false, hasHand: false, pinched: false, autonomous: false, fading: false, coasting: false, blur: false, play: null, step: null, playStep: null, carry: false, seq: 0 };
  const cost = { scene: 2, draw: 3, fluid: 4, surface: 2, push: 1 };
  const self = {
    W, H, cost, cfg, api: null,
    now: vnowOf,
    work(ms) { /* a stand-in's own work: the clock moves */ self.setNow(vnowOf() + ms); },
    setNow: null,
  };
  // a camera step, as page.js's moveStep makes one inside the loop's turn (pageLoop.camAcc.add*, moves, movedAt)
  self.move = (d) => {
    W.movedAt = vnowOf();
    if (m.kind === 'H') {
      const S3 = [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
      hush(() => { if (typeof model.shift === 'function') model.shift(m, S3); });
      W.moves++;
      const gS = typeof motion.so21StepToPSU === 'function' ? motion.so21StepToPSU(S3) : boost(d);
      self.api.camAcc.addH(gS, W.inTick);
      const a = W.sharpAnchor;
      if (a && a.accH) { a.accH = psu.psuMul(gS, a.accH); a.moves = W.moves; }
    } else if (m.kind === 'E') { W.moves++; self.api.camAcc.addE([1, 0, d, d / 2], W.inTick); }
    else if (m.kind === 'S' && cfg.chart === 'peirce') { const p = m.st.peircePan || [0, 0]; m.st.peircePan = [p[0] + d, p[1] + d / 3]; W.moves++; }
    else if (m.kind === 'S') { m.st.view = turnY(d, m.st.view); W.moves++; }
    W.dirty2 = true;
  };
  self.zoom = (f) => {
    W.patZoom *= f;
    W.movedAt = vnowOf();
    // Both sides of an --against comparison run through this driver.
    if (self.api.camAcc.addZoom) self.api.camAcc.addZoom(Math.log(f));
    else self.api.noteZoomStep(Math.log(f));
    W.dirty2 = true;
  };
  // two features chosen, as page.js's choose() leaves them: the selection and the preview of the cut round them
  self.choose = (n) => {
    const items = feats.filter((f) => f.kind === 'cone').slice(0, n).map((f) => ({ f: f.end && f.end.f !== undefined ? f.end.f : f.i }));
    W.sel = items;
    let pv = null;
    if (items.length === 2) hush(() => { try { pv = model.preview(m, items[0], items[1]); } catch { pv = null; } });
    W.pv = pv;
    W.dirty2 = W.dirty3 = true;
  };
  // the scene the pane builds ahead (page-pane.js's paneBuild): only for the commas on the hyperbolic disc with the pane
  // wanted, on a surface with no cusp, no funnel, not elementary; else none
  const paneBuilds = cfg.pane && m.kind === 'H' && cfg.chart === 'disc' && cfg.print === 'commas' && !m.st.elementary
    && !(m.st.F > 0) && !(m.st.halfFunnels > 0) && !(m.st.orders || []).includes(Infinity);
  self.preScene = () => (paneBuilds ? { raw: full(m.kind), frames: feats.map(() => ID3), rBase: 4 } : null);
  self.phase = (seconds) => (L0 ? hush(() => [{ from: W.now3 || L0, to: figure.retarget(L0, view), seconds }]) : []);
  self.rimsFor = () => Object.fromEntries(feats.map((f) => [f.key, { pts: [[0, 0, 1], [0.1, 0, 1.005]], open: false, reach: 0, h: 0.5, i0: 0, prev: null, next: null, room: 0 }]));
  const viewport = { left: 0, top: 0, width: 1024, height: 700 };
  const full = (k) => ({ kind: k, cones: feats.map((f) => ({ f: f.i, p: [0, 0, 1] })), lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] });
  let lastActiveAt = 0, idleTicks = 0, lastDragMoveAt = -1e9;
  const st3 = { wantTick: false, dirty: false, animating: false, smeared: false, autonomous: false, grace: false };
  self.st3 = st3;
  self.parts = (part) => {
    const governor = part('governor', {
      snapshot: () => ({ tier: 0, gpuClass: cfg.gpuClass || 'desktop_high', mode: 'auto' }),
      noteMotion: () => {}, noteRest: () => {}, restDueIn: () => Infinity,
    });
    const meter = part('meter', { noteFrameLag: () => {}, syncPlayPacing: () => {}, fillEndSkipInfo: () => {}, getQualityNow: () => ({ tier: 0 }) });
    // (the sync monitor, src/vsync.js's, as the page hands it to the loop on pageFidelity: since 2c8e1f0 the loop tells
    //  it of a beat the pacer refused while the frame had work, paced(t). It answers nothing; what it makes of the beat,
    //  an episode's clockTiming, is the meters' tape's, tools/meter-tape.mjs)
    const syncMon = part('syncMon', { paced: () => {} });
    const skipLog = part('skipLog', { getInputSeq: () => H.seq, recordEvent: () => {} });
    const pageFidelity = part('fidelity', {
      meter, governor, syncMon,
      getLastActiveAt: () => lastActiveAt, getIdleTicks: () => idleTicks,
      notePatternIdleTick: () => { idleTicks++; }, endStreak: () => { lastActiveAt = 0; idleTicks = 0; },
      // (what src/page-fidelity.js's afterFrameFidelity does to the loop and to the streak: it reads the frame's state,
      //  keeps the streak, sets the meters' exposure going again, and clears what the frame drew and the DRS restore)
      afterFrameFidelity: (ctx, o) => {
        const t = ctx.t, fs = self.api.fstate, lg = self.api.lodGov;
        self.fstateLine();
        if (H.holding && fs.didMove) lastDragMoveAt = t; else if (!H.holding) lastDragMoveAt = -1e9;
        const midDrag = H.holding && lastDragMoveAt > 0 && t - lastDragMoveAt < 140;
        if (o.activeDraw) { lastActiveAt = t; idleTicks = 0; }
        else if (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) idleTicks++;
        else if (lastActiveAt > 0 && !midDrag) { lastActiveAt = 0; idleTicks = 0; }
        const isFluidNow = !!(cfg.fluid && cfg.shown2);
        if (isFluidNow || o.activeDraw) o.camAcc.resetFidelity(o.cameraSnap);
        lg.justRestored = false;
        fs.drewNonFluid2 = false; fs.drewPattern2 = false; fs.drewSurface3 = false; fs.notifiedSurface3 = false;
        return { isFluidNow, lastActiveAt, idleTicks };
      },
      getLastGlRendererSeen: () => 'stand-in', syncLateGlDevice: () => {}, isMobileFidelityDevice: () => !!cfg.mobile,
      sampleNonFluidFidelity: () => {}, getSkipLog: () => skipLog,
    });
    const disc = part('disc', {
      kind: m.kind, cellScale: 1, scaleE: 100,
      rect: () => viewport, Rpx: () => 300, zoomStep: (motion) => motion, exposesZoom: () => true, moving: () => H.moving, holding: () => H.holding, hasHand: () => H.hasHand, pinched: () => H.pinched,
      isAutonomous: () => H.autonomous, fading: () => H.fading, canCarryNames: () => H.carry, chainGL: () => !!cfg.gl && !H.glLost,
      renderPath: () => (cfg.gl ? 'domain-gl' : '2d'), blurInfo: () => ({ blurActive: H.blur }),
      lodInfo: () => ({ blurPasses: H.blur ? 1 : 0, drsScale: 1, patScale: 1 }),
      canReprojectGL: () => !!cfg.gl, reprojectGL: () => { self.work(cost.draw / 2); return !!cfg.reproject; },
      canUseDomainGL: () => !!cfg.folding, isDomainGLCrisp: () => true, isDomainGLCoarse: () => false,
      step: () => { const s = H.step; H.step = null; if (s) s(); return H.coasting; },
      draw: () => { self.work(cost.draw); if (H.loseGl) { H.loseGl = false; H.glLost = true; } },
      setChart: () => {}, setEuclidSubtype: () => {}, setRiemannView: () => {}, setPeircePan: () => {},
      namesPending: () => false, settleNames: () => {}, redrawGL: () => {}, euclidGeom: () => ({ ringKappa: 0.5 }),
      prepareGLTargets: () => {}, warmDomainGL: () => {}, warmSphereMarks: () => {},
    });
    const fluid = part('fluid', {
      isRunning: () => !!cfg.fluid && !!(H.fluidRunning || H.moving || H.play), getNeedsRender: () => !!cfg.fluid && !!H.fluidDirty,
      hasDomain: () => !!cfg.fluid, isActive: () => !!cfg.fluid, isPainting: () => false, isWaves: () => !!cfg.waves, isFields: () => false, standsIn: () => !!cfg.waves, getOwnGL: () => null,
      stepAndRender: () => { self.work(cost.fluid); }, wasShut: () => false,
      getOverlayDirty: () => !!H.overlayDirty, setOverlayDirty: (v) => { H.overlayDirty = !!v; },
      domain: () => (cfg.fluid ? { kind: 'stand-in' } : null), stepForShot: () => {}, markDirty: () => {},
    });
    const playCtrl = part('play', { getPlay: () => H.play, hasWarmLine: () => true });
    const stage = part('stage', {
      loopState: () => st3, tick: () => { self.work(cost.surface / 2); return !!st3.wantTick; },
      setCuff: () => {}, setPose: () => {}, frame: () => {}, render: () => { self.work(cost.surface); }, eye: () => [0, 0, 5],
    });
    const pane = part('pane', { state: () => ({ glInfo: { blurActive: H.blur } }), draw: () => {} });
    const paneBridge = part('paneBridge', { on: !!cfg.pane, stale: false, isAside: () => false });
    const sceneCtrl = part('sceneCtrl', {
      wv: { W: null, at: null, picked: null, pile: null },
      weaveOf: () => null, chainOf: () => feats.map(() => [[0, 0, 1]]), sceneRadius: () => 4, sceneEnd: () => 4, cuspsNow: () => [],
      // (the builder honours a wish for lines alone, as page-scene.js does when the fluid draws under them)
      buildSceneForCurrent: (preRaw, sliding, movingOverlay, onlyLines) => {
        self.work(cost.scene);
        const sc = full(m.kind);
        W.sc = sc;
        if (cfg.tiler && m.kind === 'H' && !m._tiler) m._tiler = tiler;
        return { raw: sc, frames: feats.map(() => ID3), rBase: 4, onlyLines: !!onlyLines };
      },
    });
    const tiler = part('tiler', { update: (geo, r, a, b, o) => { if (o && typeof o.defer === 'function') o.defer(() => { self.work(0.5); }); } });
    // (the page's pacer, its rule a model and its quicker witness the page's: createPacerStandIn)
    const motionPacer = part('pacer', createPacerStandIn(() => self.hz, typeof motion.pictureEvery === 'function' ? motion.pictureEvery : undefined));
    const stage2 = part('stage2', { getBoundingClientRect: () => viewport, querySelectorAll: () => self.canvases || [] });
    // (the drawings of the surface, page-surface-views.js: in every run the page's own figure is in front, and none is being made)
    const surfaceViews = part('surfaceViews', { drawing: () => null, coming: () => false });
    self.disc = disc;
    const tcOverlay = part('tcOverlay', { omitFilter: () => null, frame: () => {} });
    return { disc, fluid, playCtrl, stage, pane, paneBridge, sceneCtrl, pageFidelity, motionPacer, stage2, surfaceViews, tcOverlay };
  };
  const chart = () => cfg.chart;
  const flatChart = () => m.kind === 'E' ? cfg.chart : 'plane';
  const ballChart = () => m.kind === 'S' ? cfg.chart : 'globe';
  const shown2 = () => !!cfg.shown2, marksOn = () => !!cfg.marks;
  self.fns = {
    // The tape exercises the ordinary pattern, with no painted surface.
    // In that mode page.js forwards the active chart, marks and zoom.
    paintingTorus: () => false, patternNeeded: shown2,
    renderChart: chart, renderFlatChart: flatChart, renderSphereChart: ballChart, renderMarks: marksOn,
    renderZoom: () => W.patZoom,
    activeSphereChart: ballChart,
    ensureGeoFresh: () => {}, ensureLayoutFresh: () => {}, ensureCommas: () => {}, layCorners: () => {},
    figureTheta: () => feats.map(() => 0), viewOf: () => view,
    activeChart: chart, activeEuclidChart: flatChart,
    isFrieze: () => false, isRosette: () => false, isDark: () => !!cfg.dark,
    shown2, shown3: () => !!cfg.shown3,
    fluidy: () => !!cfg.fluid, strandy: () => cfg.print === 'chain', woven: () => cfg.print === 'weave' || cfg.print === 'kagome',
    figured: (k) => k === 'commas', styleOf: () => 'commas', marksOn, cutNo: () => '', carvedSide: () => [],
    hint: () => {}, movedInSight: () => false,
    // (since 27 Dec 2026: what a pane that has changed leaves for the page to do with a picture past 16 times, src/page-camera.js. Here no picture is so near)
    standInPane: () => {},
    flushSlide: (moving = true) => {
      if (!moving) W.slideUntil = 0;
      if (!W.pendingSlide) return null;
      const ps = W.pendingSlide;
      W.pendingSlide = null;
      self.api.setSlideSettleFrames(6);
      W.movedAt = vnowOf();
      // (page.js: a slide that changed the surface leaves a probe of where the features were, for the next picture)
      if (ps.was && ps.before) W.probe = { id: ps.id, before: ps.before };
      W.dirty2 = W.dirty3 = true;
      return moving ? self.preScene() : null;
    },
    // (the hand's step, since 24 Dec 2026: the disc's own, wherever its picture is seen, src/page-open-hand.js. Here nothing lies open)
    stepHand: (t, dtMs) => self.disc.step(t, dtMs),
    stepGlide: () => {
      const g = W.glide;
      if (!g) return false;
      g.left--;
      self.move(0.01);
      if (g.left <= 0) W.glide = null;
      return !!W.glide;
    },
    stepPlay: () => { const s = H.playStep; H.playStep = null; if (s) s(); return !!H.play; },
    paneBuild: () => { self.work(cost.push); return self.preScene(); }, panePush: () => { self.work(cost.push); },
    settleAll: () => {}, refreshPreview: () => {},
    touch: () => {}, isFeat: (e) => featAt.has(tree.keyOf(e)), schedulePlayWarm: () => {}, busy: () => false,
  };
  self.consts = {
    RGB: [[0.12, 0.47, 0.71], [1, 0.5, 0.05], [0.17, 0.63, 0.17]], still: false,
    spans: { spanCollars: 'collars', spanScene: 'scene', spanWeave: 'weave', spanDiscDraw: 'disc.draw', spanPanePush: 'pane.push', spanGl3Pose: 'gl3.pose' },
    finishChainGl: Object.assign(() => {}, {}),
  };
  /** Play the run's script. The screen refreshes at t0 + k·P (P = 1000 / hz), k counted from the last change of hz. */
  self.drive = (d) => {
    self.setNow = d.setNow;
    let t0 = 1000, k = 0;
    d.setNow(t0);
    const P = () => 1000 / (self.hz || 60);
    const at = () => t0 + k * P();
    const refresh = () => {
      k++;
      d.vsync(at());
      if (d.now() > at()) k = Math.ceil((d.now() - t0) / P()) - 1;   // (the work ran past it: the next refresh is the first after it)
    };
    const dir = {
      W, H, st3, cost, cfg,
      get api() { return self.api; },
      say: (s) => line(() => `══ ${run.id}: ${s}`),
      request: () => d.request(),
      move: (dd) => self.move(dd),
      zoom: (f) => self.zoom(f),
      phase: (sec) => self.phase(sec),
      hz: (h) => { t0 = at(); k = 0; self.hz = h; },
      /** n refreshes of the screen; `each(i)` before each (the script's: untold) */
      frames: (n, each) => {
        for (let i = 0; i < n; i++) {
          if (each) hush(() => each(i));
          refresh();
        }
      },
      /** ms of refreshes in which the script does nothing */
      wait: (ms) => { const end = at() + ms; while (at() + P() <= end) refresh(); },
      now: () => d.now(),
      choose: (n) => self.choose(n),
      preScene: () => self.preScene(),
      /** page.js takes a still (pageLoop.shot()) between frames: the canvas and the DOM it asks for stand in */
      still: ({ dirty = false } = {}) => {
        line(() => `── a still is taken (pageLoop.shot)${dirty ? ', the pattern marked to be drawn' : ''}`);
        if (dirty) W.dirty2 = true;
        const g2 = d.part('still2d', { fillStyle: '', fillRect() {}, drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }) });
        const canvas = d.part('canvas', { width: 0, height: 0, getContext: () => g2 });
        self.canvases = [d.part('paneCanvas', { width: 2048, height: 1400, getBoundingClientRect: () => viewport })];
        globalThis.document = d.part('document', { createElement: () => canvas });
        globalThis.getComputedStyle = function getComputedStyle(c) { const r = { visibility: 'visible', display: 'block' }; line(() => `getComputedStyle(${show(c)}) → ${show(r)}`); return r; };
        try { const r = self.api.shot(); line(() => `still → ${r && r.w}`); } catch (e) { line(() => `✗ threw ${e && e.message}`); } finally { delete globalThis.document; delete globalThis.getComputedStyle; self.canvases = null; }
      },
    };
    run.script(dir);
  };
  return self;
}

// ------------------------------------------------------------------------------------------------- the runs

const PLANE_SIG = 'k=222x&p=01b.b2a&c=2.4_0_1_x0/3.6_0_0&v=1_2.1498458748_1.3607752451_-1.8968703749';

/**
 * The runs: a world (a surface, a print, a chart, which panes are shown, what the painters can do), and a script of
 * what the hand and the page do between frames. Every run plays the six motions the spec names (rest, a drag, a coast
 * that ends, Play that stops, a slider, a zoom) over its world; some play more (a glide, a cut's layout moving, the
 * surface turned by hand). A run's id is its name on the command line.
 */
export const RUNS = [
  {
    id: 'plane',
    says: 'the hyperbolic 222x, chainmail on the disc, the pattern alone, the pane off, drawn in 2D, the tiler on the model; a heavy drag, a long coast (the DRS tiers up and down), a still; then a finger held still',
    page: { print: 'chain', chart: 'disc', tiler: true },
    script: (S) => { rest(S); drag(S, 0.03, { draw: 13, scene: 9, fluid: 7 }, 40); coast(S, 24); play(S); slider(S); zoom(S); S.still(); hold(S); },
  },
  {
    id: 'gl',
    says: 'the hyperbolic 222x, commas on the Klein chart drawn in GL with no folding painter: the last sharp picture moved while the hand moves, a touch device; a finger held still',
    page: { print: 'commas', chart: 'klein', gl: true, folding: false, reproject: true, mobile: true, gpuClass: 'tablet_high' },
    script: (S) => { rest(S); drag(S); coast(S); zoom(S); play(S); slider(S); hold(S); },
  },
  {
    id: 'folding',
    says: 'the hyperbolic 2222f, commas on the disc by the folding painter (the scene skipped for it, marks laid over), GL lost in one draw',
    sig: 'k=2222f',
    page: { print: 'commas', chart: 'disc', gl: true, marks: true },
    script: (S) => { rest(S); drag(S); coast(S); lose(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'clocks',
    says: 'the hyperbolic 222x, the Clocks on the half-plane (the marks over the scroll\'s own canvas)',
    page: { print: 'clocks', chart: 'uhp' },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'pane',
    says: 'the hyperbolic 2222f, commas on the half-plane, the pane on and drawn in GL, marks and names, a phone; a still with the pattern to be drawn',
    sig: 'k=2222f',
    page: { print: 'commas', chart: 'uhp', pane: true, gl: true, reproject: true, marks: true, decomposing: true, mobile: true, gpuClass: 'phone_mid' },
    script: (S) => { rest(S); drag(S); coast(S); play(S); glide(S); slider(S); zoom(S); S.still({ dirty: true }); },
  },
  {
    id: 'pane-disc',
    says: 'the hyperbolic 222x, commas on the disc with the pane on, which builds its scene ahead: the slider\'s pre-scene, and the pattern drawn outside a frame when the slider is let go',
    page: { print: 'commas', chart: 'disc', pane: true, gl: true, marks: true },
    script: (S) => { rest(S); drag(S); coast(S); slider(S); play(S); zoom(S); },
  },
  {
    id: 'weave',
    says: 'the hyperbolic 222x, the weave on the disc, two features chosen (their cut previewed), then let go',
    page: { print: 'weave', chart: 'disc', marks: true },
    script: (S) => { rest(S); choose(S, 2); drag(S); coast(S); choose(S, 0); play(S); slider(S); zoom(S); },
  },
  {
    id: 'sphere',
    says: 'the sphere 532, the Kagome weave on the globe in GL (the view\'s scene not walked while it moves), marks on',
    sig: 'k=532',
    page: { print: 'kagome', chart: 'globe', marks: true, gl: true },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'globe',
    says: 'the sphere *532, commas on the stereographic chart, in 2D; Play held with no step',
    sig: 'k=*532',
    page: { print: 'commas', chart: 'stereo' },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); playHeld(S); },
  },
  {
    id: 'peirce',
    says: 'the sphere 532, the weave on Peirce\'s chart (the picture pans, it does not turn)',
    sig: 'k=532',
    page: { print: 'weave', chart: 'peirce' },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'flat',
    says: 'the flat 22x, chainmail on the Riemann sphere\'s chart',
    sig: 'k=22x',
    page: { print: 'chain', chart: 'riemann' },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'ring',
    says: 'the flat 22x, chainmail on the ring\'s chart (the shutter as a turn of the ring)',
    sig: 'k=22x',
    page: { print: 'chain', chart: 'ring' },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'lattice',
    says: 'the flat *632, commas on the plane by the folding painter (the fixed figures, the shutter over the lattice), GL lost in one draw',
    sig: 'k=*632',
    page: { print: 'commas', chart: 'plane', gl: true },
    script: (S) => { rest(S); drag(S); coast(S); lose(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'fluid',
    says: 'the hyperbolic 222x, the fluid print, bare (no marks, nothing chosen), the fluid running while the picture moves; a still with the pattern to be drawn; a finger held still, and Play held with no step',
    page: { print: 'fluid', chart: 'disc', fluid: true },
    script: (S) => { rest(S); drag(S); coast(S); play(S); zoom(S); S.still({ dirty: true }); slider(S); hold(S); playHeld(S); },
  },
  {
    id: 'fluid-flat',
    says: 'the flat *632, the fluid print on the plane, bare (no rim to draw)',
    sig: 'k=*632',
    page: { print: 'fluid', chart: 'plane', fluid: true },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'fluid-sphere',
    says: 'the sphere 532, the fluid print on the globe, bare',
    sig: 'k=532',
    page: { print: 'fluid', chart: 'globe', fluid: true },
    script: (S) => { rest(S); zoom(S); drag(S); coast(S); play(S); slider(S); },
  },
  {
    id: 'jets',
    says: 'the hyperbolic 2222f, the Jets with no marks (the funnel\'s overlay drawn over them, in lines alone while it moves), the tiler on the model',
    sig: 'k=2222f',
    page: { print: 'jets', chart: 'disc', fluid: true, tiler: true },
    script: (S) => { rest(S); drag(S); coast(S); drag(S, 0.06); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'ripples',
    says: 'the hyperbolic 2222f, the Ripples (waves) with marks over them on the Klein chart',
    sig: 'k=2222f',
    page: { print: 'ripples', chart: 'klein', fluid: true, waves: true, marks: true },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
  {
    id: 'surface',
    says: 'the hyperbolic 222x, both panes: a cut\'s layout moving, two features chosen and the surface turned by hand at 120 Hz, then the pattern\'s motions; a finger held still; frames asked for on beats the pacer refuses',
    page: { print: 'chain', chart: 'disc', shown3: true },
    script: (S) => { rest(S); cut(S); choose(S, 2); turn(S); choose(S, 0); drag(S); coast(S); play(S); slider(S); zoom(S); hold(S); askedOnRefused(S); },
  },
  {
    id: 'bad',
    says: 'the bad orbifold 23: its diagram, and the motions that move nothing',
    sig: 'k=23',
    page: { print: 'chain', chart: 'disc' },
    script: (S) => { rest(S); drag(S); coast(S); play(S); slider(S); zoom(S); },
  },
];

// The motions. Each says what it does on the tape (a line of ══), and leaves the page at rest.

function rest(S) {
  S.say('rest: the page opens and draws its first picture');
  S.request();
  S.wait(400);
}

function drag(S, step = 0.03, heavy = { draw: 9, scene: 6, fluid: 7 }, refreshes = 16) {
  S.say(`a drag: a finger comes down and moves the picture by ${step} at every other of ${refreshes} refreshes, at 120 Hz, the drawing heavy (${heavy.draw} ms a draw)`);
  S.hz(120);
  S.cost.draw = heavy.draw; S.cost.scene = heavy.scene; S.cost.fluid = heavy.fluid;
  S.H.hasHand = true; S.H.holding = true; S.H.moving = true; S.H.blur = true; S.H.seq++;
  S.W.lastGestureTouch = true; S.W.activeTouchPtrs.add(1);
  S.request();
  S.frames(refreshes, (i) => { if (i % 2 === 1) S.H.step = () => S.move(step); });
}

function coast(S, n = 6) {
  S.say(`the finger lifts: a coast of ${n} frames, which ends inside the next one's step`);
  S.hz(60);
  S.cost.draw = 3; S.cost.scene = 2; S.cost.fluid = 4;
  S.H.hasHand = false; S.H.holding = false; S.H.autonomous = true; S.H.coasting = true; S.H.seq++;
  S.W.activeTouchPtrs.delete(1);
  S.api.beforePan();
  S.frames(n, () => { S.H.step = () => S.move(0.012); });
  S.frames(1, () => { S.H.step = () => { S.H.moving = false; S.H.autonomous = false; S.H.coasting = false; }; });
  S.H.blur = false;
  S.W.lastGestureTouch = false;
  S.wait(900);
}

function play(S) {
  S.say('Play: six frames of the picture going, then Play stops inside the seventh one\'s step');
  S.H.play = { kind: 'go' }; S.H.blur = true;
  S.request();
  S.frames(6, () => { S.H.playStep = () => S.move(0.015); });
  S.frames(1, () => { S.H.playStep = () => { S.H.play = null; }; });
  S.H.blur = false;
  S.wait(900);
}

// (two motions the others lack. Play held on with no step: the governor's rest timer, 680 ms after the last frame that
//  moved, goes off with Play on, where its short cut leaves the pane unasked; after every other motion each answer of
//  its question is false when it goes off. And a finger held still, then lifted where it stood: the common end of a
//  drag, with the rest snap while the hand is down; as in the page, the pane says it is held only 80 ms after its last
//  move, so the timer goes off then with every answer false)
function hold(S) {
  drag(S, 0.02, { draw: 3, scene: 2, fluid: 4 }, 8);
  S.say('the finger stops and is held still for a second: the pane says it is held for 80 ms after its last move (pattern-gestures.js, HOLD_MS), then only that a hand is on it; then it lifts where it stood, with no coast');
  S.hz(60);
  S.H.moving = false; S.H.blur = false;
  S.wait(80);
  S.H.holding = false;
  S.wait(920);
  S.H.hasHand = false; S.H.seq++;
  S.W.activeTouchPtrs.delete(1); S.W.lastGestureTouch = false;
  S.request();
  S.wait(300);
}

function playHeld(S) {
  S.say('Play, whose next steps do not come for three quarters of a second: six frames of the picture going, 750 ms of Play on with no step, then it stops');
  S.H.play = { kind: 'go' }; S.H.blur = true;
  S.request();
  S.frames(6, () => { S.H.playStep = () => S.move(0.015); });
  S.wait(750);              // (the governor's rest timer goes off 680 ms after the last frame that moved)
  S.frames(1, () => { S.H.playStep = () => { S.H.play = null; }; });
  S.H.blur = false;
  S.wait(900);
}

function glide(S) {
  S.say('a glide: the picture is carried to a place in five steps');
  S.W.glide = { left: 5 };
  S.request();
  S.wait(500);
}

function slider(S) {
  S.say('a slider: two scrubs, a slide pending as each of two frames begins');
  S.frames(2, (i) => {
    S.W.pendingSlide = i === 0 ? { id: 1, was: 'k=222x', before: [[0, 0, 1]] } : { id: 2, was: '', before: null };
    S.W.slideUntil = S.now() + 140; S.W.dirty2 = true; S.W.dirty3 = true;
    S.api.camAcc.addSlide(0.02);      // (page.js, when the cut's length or twist changed under the slider)
    S.request();
  });
  S.wait(300);
  // (page-cards.js's onSliderChange: the slide flushed, the pane's scene built, and where it built one the pattern drawn at
  //  once, outside any frame of the loop's)
  S.say('the slider let go: where the pane builds a scene, page.js has the pattern drawn at once, outside a frame');
  S.W.slideUntil = 0;
  const pre = S.preScene();
  if (pre && S.cfg.shown2) { S.W.dirty2 = false; S.api.draw2(pre); }
  S.wait(300);
}

function zoom(S) {
  S.say('a zoom: two steps of the wheel inside the loop\'s turn');
  S.H.moving = true;
  S.request();
  S.frames(2, () => { S.H.step = () => S.zoom(1.05); });
  S.H.moving = false;
  S.wait(900);
}

function cut(S) {
  S.say('a cut: the figure\'s layout moves to its new shape over a third of a second');
  S.W.phases = S.phase(0.3); S.W.phaseAt = 0; S.W.dirty3 = true;
  S.request();
  S.wait(600);
}

function turn(S) {
  S.say('the surface turned by hand at 120 Hz: sixteen refreshes of a drag on it, then it smears and settles');
  S.hz(120);
  S.st3.wantTick = true; S.st3.animating = true; S.st3.dirty = true; S.H.seq++;
  S.request();
  S.frames(16, () => { S.W.dirty3 = true; });
  S.st3.animating = false; S.st3.dirty = false; S.st3.smeared = true;
  S.frames(6);
  S.st3.smeared = false; S.st3.grace = true;
  S.frames(4);
  S.st3.grace = false;
  S.frames(4);
  S.st3.wantTick = false;
  S.hz(60);
  S.wait(600);
}

// (a frame asked for on a beat the pacer refuses: loop.js's tick asks the pacer whether it refused the beat
//  (wasDeferred) when a frame was asked for since the last frame that ran, and then gives it the next beat. At 120 Hz
//  the pacer takes every other beat; the surface's stage, wanting its turns with nothing to draw, keeps the loop going
//  on a beat taken and stops it on a beat refused, unless a frame was asked for. No other motion asks on a refused beat
//  with nothing to draw: without this one no run reaches that reschedule)
function askedOnRefused(S) {
  S.say('the surface\'s stage wants its turns at 120 Hz with nothing to draw, and a frame is asked for before every other refresh: each one lands on a beat the pacer refuses, and the loop gives it the next beat');
  S.hz(120);
  S.st3.wantTick = true;
  S.request();
  S.frames(8, (i) => { if (i % 2 === 1) S.request(); });
  S.st3.wantTick = false;
  S.hz(60);
  S.wait(300);
}

function choose(S, n) {
  S.say(n ? `${n} features chosen` : 'the choice let go');
  S.choose(n);
  S.request();
  S.wait(300);
}

function lose(S) {
  S.say('GL is lost in the middle of a draw, and comes back three frames later');
  S.H.loseGl = true; S.W.dirty2 = true;
  S.request();
  S.frames(3);
  S.H.glLost = false; S.W.dirty2 = true;
  S.request();
  S.wait(300);
}

// --------------------------------------------------------------------------------------------------- trees

/** A tree of src/ at a commit, in a scratch folder of its own (git archive: never a checkout of a worktree). */
export function takeTree(repo, rev) {
  const full = execFileSync('git', ['-C', repo, 'rev-parse', '--verify', rev + '^{commit}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  // (by its full path: git is run in the repository, -C, and would take a relative TMPDIR's folder for one of its own)
  const dir = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-page-tape-')));
  try {
    // (the archive goes through a file in the tree's own folder, never tar's stdin: bsdtar stops reading at the
    // archive's end marker, and the zeros git archive pads its last record with, written after that, met a closed pipe:
    // "spawnSync tar EPIPE" now and then under load, Mon 14 Dec 2026; test/take-tree.test.js makes it certain)
    const tarFile = path.join(dir, '.page-tape-src.tar');
    execFileSync('git', ['-C', repo, 'archive', '--format=tar', '-o', tarFile, full, ...partsWithSrc(repo, full)]);
    execFileSync('tar', ['-x', '-f', tarFile, '-C', dir]);
    fs.rmSync(tarFile, { force: true });
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  return { dir, full };
}

/** Every run of a tree, each in a worker thread of its own (the modules keep state), `jobs` at once. */
export async function recordTree(root, { runs = RUNS.map((r) => r.id), jobs = 4, where = true, coverage = false } = {}) {
  const out = new Array(runs.length);
  let nextIdx = 0;
  const one = () => new Promise((resolve) => {
    const i = nextIdx++;
    if (i >= runs.length) { resolve(false); return; }
    const w = new Worker(HERE, { workerData: { pageTape: true, root, run: runs[i], where, coverage } });
    let got = null;
    w.on('message', (msg) => { got = msg; });
    w.on('error', (e) => { got = { id: runs[i], error: String(e && e.stack || e) }; });
    w.on('exit', () => { out[i] = got || { id: runs[i], error: 'the worker ended without a tape' }; resolve(true); });
  });
  const lane = async () => { while (await one()) { /* next */ } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, runs.length)) }, lane));
  return out;
}

/** The first line at which two tapes differ (-1: none), and the counts of each kind of line. */
export function firstDifference(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return -1;
}

/** How many lines of each kind a tape holds. */
export function countKinds(lines) {
  const k = { reads: 0, writes: 0, parts: 0, page: 0, clock: 0, draws: 0, timers: 0, frames: 0, threw: 0 };
  for (const l of lines) {
    if (l.startsWith('get ')) k.reads++;
    else if (l.startsWith('set ') || l.startsWith('times.')) k.writes++;
    else if (l.startsWith('clock → ') || l.startsWith('date → ')) k.clock++;
    else if (l.startsWith('page.')) k.page++;
    else if (l.startsWith('timer #') || l.startsWith('clear #')) k.timers++;
    else if (l.startsWith('── frame ')) k.frames++;
    else if (l.startsWith('✗ ')) k.threw++;
    else if (/^[a-zA-Z]+\.[a-zA-Z]+[(]/.test(l) || /^[a-zA-Z]+\.[a-zA-Z]+ [→←]/.test(l)) {
      k.parts++;
      if (/^(disc\.(draw|reprojectGL|redrawGL)|stage\.render|fluid\.stepAndRender)\(/.test(l)) k.draws++;
    }
  }
  return k;
}

// ------------------------------------------------------------------------------------------------- the worker

if (!isMainThread && workerData && workerData.pageTape) {
  try {
    const res = await recordRun({ root: workerData.root, run: workerData.run, where: workerData.where, coverage: workerData.coverage });
    parentPort.postMessage(res);
  } catch (e) {
    parentPort.postMessage({ id: workerData.run, error: String(e && e.stack || e) });
  }
}
