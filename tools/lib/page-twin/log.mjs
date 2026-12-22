// log.mjs — the log of a page that runs in Node: a line for each thing it does to its browser, in the order it does them,
// and the numbers that stand for what is too long to write (a canvas is told a thousand things a frame).
//
// Two logs are read side by side, so a line is words, whole, and nothing in it depends on the machine or on the moment.
import { world } from './world.mjs';

/**
 * The log being written. `lines` are compared. `looked` are questions that change nothing (an element looked up, a box
 * measured, a parameter of the card): counted, told when they differ, never judged. `where`: beside each line, the page's
 * functions that stood on the stack (null: not kept, which is quicker).
 */
export const log = { lines: [], looked: [], where: null };

export function say(line) {
  log.lines.push(line);
  if (log.where) log.where.push(functionsNow());
}
export function looked(line) { log.looked.push(line); }

/** The name the page's script has on a stack (window.mjs runs it by this name). */
export const SCRIPT = 'the-page.js';
/** The page's functions on the stack, the innermost first: ['name:line', …]. */
function functionsNow() {
  const out = [];
  for (const l of String(new Error().stack).split('\n')) {
    const m = l.includes(SCRIPT) && /at (?:async )?(?:(.+?) \()?[^()]*?:(\d+):\d+\)?$/.exec(l);
    if (m) out.push(`${m[1] || '(a function)'}:${m[2]}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- values as words

/** A value as a line shows it: a string as it is, an element by its name, anything else as JSON. One line, always. */
export function text(v) {
  if (typeof v === 'string') return v.includes('\n') ? v.replace(/\n/g, '\\n') : v;
  if (typeof v === 'function') return 'a function';
  if (typeof v !== 'object' || v === null) return Object.is(v, -0) ? '-0' : String(v);
  return v.nodeType ? nameOf(v) : v.hash_ ? `${v.constructor.name} ${hex(v.hash_())}` : json(v);
}

const isMapOrSet = (v) => /^(?:Map|Set)$/.test(v?.[Symbol.toStringTag]);
/** JSON that keeps what JSON drops: -0, NaN and the infinities by name; a Map and a Set as lists; a function is ƒ. */
export function json(v) {
  try {
    return JSON.stringify(v, (_key, x) => {
      if (typeof x === 'number') return Number.isFinite(x) && !Object.is(x, -0) ? x : `(${Object.is(x, -0) ? '-0' : x})`;
      return typeof x === 'function' ? 'ƒ' : isMapOrSet(x) ? [...x] : x;
    }) ?? 'undefined';
  } catch (e) { return `(no JSON: ${e.message})`; }
}

const numbered = new WeakMap();
let lastNumber = 0;
/** An element that a script made is called by its number until it stands in the document. */
export function numberElement(el) { numbered.set(el, ++lastNumber); return `${el.localName}~${lastNumber}`; }
export function numberElementsAfresh() { lastNumber = 0; }

/** What a line calls a thing: #id, or tag(place under the nearest id), the window, the document, a media query. */
export function nameOf(thing) {
  if (!thing) return String(thing);
  if (thing === world.window) return 'window';
  if (thing === world.document) return 'document';
  if (thing.nodeType === 1) {
    if (thing.id) return `#${thing.id}`;
    if (numbered.has(thing) && !thing.isConnected) return `${thing.localName}~${numbered.get(thing)}`;
    let way = '', at = thing;
    for (; !at.id && at.parentElement; at = at.parentElement) way = `>${at.parentElement.children.indexOf(at)}${way}`;
    return `${thing.localName}(${at.id ? `#${at.id}` : at.localName}${way})`;
  }
  if (thing.nodeType) return `node${thing.nodeType}`;
  if (thing.media !== undefined) return `media(${thing.media})`;
  return thing.constructor?.name || 'thing';
}

// ---------------------------------------------------------------------------------------------- values as numbers

const DOUBLE = new Float64Array(1), HALVES = new Uint32Array(DOUBLE.buffer);
export const SEED = 0x9747b28c;
/**
 * One more word into a hash of 32 bits. Every step can be undone, so one changed word always shows. The shift brings the
 * top bits down: in a hash that only multiplies, two signs that both turned cancel each other.
 */
export function mix(h, word) {
  const x = Math.imul(h ^ word, 0x5bd1e995);
  return (x ^ (x >>> 15)) >>> 0;
}
/** A number to its last bit: -0 is not 0; every NaN is one NaN. */
export function hashNumber(h, x) {
  if (x !== x) return mix(h, 0x7ff80000);
  DOUBLE[0] = x;
  return mix(mix(h, HALVES[0]), HALVES[1]);
}
export function hashText(h, s) {
  for (let i = 0; i < s.length; i++) h = mix(h, s.charCodeAt(i));
  return mix(h, s.length);
}
/** A typed array, every byte of it, wherever in its buffer it begins (but a NaN is one NaN: its other bits are the compiler's). */
function hashView(h, view) {
  const kind = view[Symbol.toStringTag] || 'DataView', { byteOffset: from, byteLength: size } = view;
  h = mix(hashText(h, kind), size);
  if (kind === 'Float64Array') { for (let i = 0; i < view.length; i++) h = hashNumber(h, view[i]); return h; }
  const isEven = from % 4 === 0, isFloat = kind === 'Float32Array';
  const buffer = isEven ? view.buffer : view.buffer.slice(from, from + size), at = isEven ? from : 0, whole = size >> 2;
  const words = new Uint32Array(buffer, at, whole), rest = new Uint8Array(buffer, at + whole * 4, size - whole * 4);
  for (let i = 0; i < whole; i++) h = mix(h, isFloat && (words[i] & 0x7fffffff) > 0x7f800000 ? 0x7fc00000 : words[i]);
  for (let i = 0; i < rest.length; i++) h = mix(h, rest[i]);
  return h;
}
const met = new WeakMap();
let lastMet = 0;
/**
 * Any value handed to a canvas, a card or a worker: what is in it, not which one it is (the page gives a matrix as six numbers in
 * an object of its own). A thing of the stand-in's says by hash_() what stands for it; an element is itself, by the order in which
 * they were met.
 */
export function hashValue(h, v) {
  switch (typeof v) {
    case 'number': return hashNumber(h, v);
    case 'string': return hashText(h, v);
    case 'boolean': return mix(h, v ? 3 : 5);
    case 'undefined': return mix(h, 7);
    case 'function': return mix(h, 11);
    default: break;
  }
  if (v === null) return mix(h, 13);
  if (typeof v.hash_ === 'function') return mix(h, v.hash_());
  if (ArrayBuffer.isView(v)) return hashView(h, v);
  if (Array.isArray(v)) {
    h = mix(h, v.length);
    for (let i = 0; i < v.length; i++) h = hashValue(h, v[i]);
    return h;
  }
  if (v[Symbol.toStringTag] === 'ArrayBuffer') return hashView(h, new Uint8Array(v));
  if (v.nodeType) {
    if (!met.has(v)) met.set(v, ++lastMet);
    return mix(h, met.get(v));
  }
  for (const [k, x] of isMapOrSet(v) ? v.entries() : Object.entries(v)) h = hashValue(hashValue(h, k), x);
  return mix(h, 17);
}
export function countObjectsAfresh() { lastMet = 0; }
export const hex = (h) => h.toString(16).padStart(8, '0');

const hashed = (v) => hex(hashValue(SEED, v));
/** A value of a canvas's call as words, for the calls of one frame written out: numbers whole, long data by its hash. */
export function word(v) {
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'string' && v.length > 90) return `${JSON.stringify(v.slice(0, 60)).slice(0, -1)}…" (${v.length}, ${hashed(v)})`;
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v !== 'object' || v === null) return typeof v === 'function' ? 'ƒ' : String(v);
  if (typeof v.word_ === 'function') return v.word_();
  if (ArrayBuffer.isView(v) || Array.isArray(v)) {
    const kind = Array.isArray(v) ? '' : v[Symbol.toStringTag] || 'DataView', n = v.length ?? v.byteLength, isLong = n > 16;
    const shown = Array.from(isLong ? v.slice?.(0, 6) ?? [] : v, word).join(', ');
    return `${kind}[${shown}${isLong ? `… ${n}] ${hashed(v)}` : ']'}`;
  }
  if (typeof v.hash_ === 'function') return `${v.nodeType ? nameOf(v) : v.constructor?.name || 'thing'} ${hex(v.hash_())}`;
  return v.nodeType ? nameOf(v) : `{${Object.entries(v).map(([k, x]) => `${k}: ${word(x)}`).join(', ')}}`;
}
