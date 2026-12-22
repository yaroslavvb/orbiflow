// workers.mjs — a worker of the page's: its script in a realm of its own, its messages copied both ways and brought as tasks
// of the page's clock; the ports of a message channel; and an abort signal.
import vm from 'node:vm';
import { world } from './world.mjs';
import { say, text } from './log.mjs';
import { Event, EventTarget, MessageEvent, giveHandlers, guarded, tell } from './events.mjs';
import { RANK, putTask } from './clock.mjs';

let blobs = new Map();
export function forgetBlobs() { blobs = new Map(); }

export class Blob {
  constructor(parts = [], o = {}) {
    this.words_ = parts.map((p) => (typeof p === 'string' ? p : p?.words_ ?? (ArrayBuffer.isView(p) ? new TextDecoder().decode(p) : String(p)))).join('');
    this.size = this.words_.length;
    this.type = o.type || '';
  }
  text() { return Promise.resolve(this.words_); }
  arrayBuffer() { return Promise.resolve(world.window.Uint8Array.from(new TextEncoder().encode(this.words_)).buffer); }
  slice(from, to) { return new Blob([this.words_.slice(from, to)]); }
}
export const URL_OF_BLOB = {
  createObjectURL(blob) { const url = `blob:${blobs.size + 1}`; blobs.set(url, blob); return url; },
  revokeObjectURL() {},
};

/** A realm with the language's globals and these names. */
export function newRealm(names) {
  const realm = vm.createContext(vm.constants.DONT_CONTEXTIFY);
  for (const [name, value] of Object.entries(names)) Object.defineProperty(realm, name, { value, writable: true, configurable: true, enumerable: true });
  return realm;
}
/** A copy of a message made in the realm that takes it, so that its arrays are that realm's (an `instanceof` holds there). */
const COPIER = `(function copy(v, met = new Map()) {
  if (typeof v === 'function' || typeof v === 'symbol') throw new Error('a message cannot hold ' + String(v).slice(0, 60));
  if (typeof v !== 'object' || v === null) return v;
  if (met.has(v)) return met.get(v);
  const tag = Object.prototype.toString.call(v).slice(8, -1), keep = (c) => { met.set(v, c); return c; };
  if (tag === 'ArrayBuffer') return keep(Uint8Array.from(new Uint8Array(v)).buffer);
  if (ArrayBuffer.isView(v)) return keep(tag === 'DataView' ? new DataView(copy(v.buffer, met), v.byteOffset, v.byteLength) : globalThis[tag].from(v));
  if (tag === 'Date') return keep(new Date(v.getTime()));
  if (tag === 'Error') return keep(new Error(v.message));
  if (tag === 'Map') { const c = keep(new Map()); for (const [k, x] of v) c.set(copy(k, met), copy(x, met)); return c; }
  if (tag === 'Set') { const c = keep(new Set()); for (const x of v) c.add(copy(x, met)); return c; }
  const c = keep(Array.isArray(v) ? new Array(v.length) : {});
  for (const k of Object.keys(v)) c[k] = copy(v[k], met);
  return c;
})`;
const copiers = new WeakMap();
export function copyInto(realm, message) {
  if (!copiers.has(realm)) copiers.set(realm, vm.runInContext(COPIER, realm));
  return copiers.get(realm)(message);
}

export class Worker extends EventTarget {
  constructor(url) {
    super();
    say('a worker');
    const script = blobs.get(String(url));
    if (!script) throw new Error(`no script at ${url}`);
    const answer = (message) => {
      const data = copyInto(world.window, message);
      putTask(() => { if (!this.ended_) { say('the worker answers'); tell(this, new MessageEvent('message', { data })); } }, RANK.worker);
    };
    this.takers_ = [];
    this.realm_ = newRealm({
      postMessage: answer, addEventListener: (type, fn) => { if (type === 'message') this.takers_.push(fn); }, close() {}, onmessage: null,
      performance: world.window.performance, TextDecoder, TextEncoder,
    });
    this.realm_.self = this.realm_;
    vm.runInContext(script.words_, this.realm_, { filename: 'the-worker.js' });
  }
  postMessage(message) {
    say(`the worker is asked ${text(message)}`);
    const data = copyInto(this.realm_, message);
    putTask(() => {
      if (this.ended_) return;
      for (const fn of [this.realm_.onmessage, ...this.takers_]) if (typeof fn === 'function') guarded(fn, { data });
    }, RANK.worker);
  }
  terminate() { say('the worker is ended'); this.ended_ = true; }
}
giveHandlers(Worker.prototype, ['message', 'error', 'messageerror']);

export class MessagePort extends EventTarget {
  postMessage(message) { const { other_ } = this, data = copyInto(world.window, message); putTask(() => tell(other_, new MessageEvent('message', { data }))); }
  start() {}
  close() {}
}
giveHandlers(MessagePort.prototype, ['message']);
export class MessageChannel {
  constructor() {
    say('a message channel');
    this.port1 = new MessagePort();
    this.port2 = new MessagePort();
    this.port1.other_ = this.port2;
    this.port2.other_ = this.port1;
  }
}

export class AbortSignal extends EventTarget {
  aborted = false;
  reason = undefined;
  throwIfAborted() { if (this.aborted) throw this.reason; }
}
giveHandlers(AbortSignal.prototype, ['abort']);
export class AbortController {
  signal = new AbortSignal();
  abort(reason = new world.window.Error('aborted')) {
    if (this.signal.aborted) return;
    Object.assign(this.signal, { aborted: true, reason });
    tell(this.signal, new Event('abort'));
  }
}
