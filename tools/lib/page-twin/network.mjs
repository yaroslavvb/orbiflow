// network.mjs — everything a page can send, and nothing of it leaves: each way out is a stand-in that writes what was sent
// into the log, whole, and answers what a page without a network hears; in a walk that is `answered` a fetch is told, by an
// answer made up here, that it was taken. (Outside of these the page has no way out: its realm holds none of Node's,
// world.mjs.) AGENTS.md, "The database holds what people did, and nothing a machine drove".
import { world } from './world.mjs';
import { json, say, text } from './log.mjs';
import { CloseEvent, Event, EventTarget, giveHandlers, tell } from './events.mjs';
import { RANK, later, putTask } from './clock.mjs';

/** What is sent, as words. */
const bodyOf = (body) => text(body === undefined || body === null ? '' : typeof body === 'string' ? body : body.words_ ?? json(body));

const ANSWER_MS = 45;
/** What a server that took it says. */
const taken = (url) => ({
  ok: true, status: 200, statusText: 'OK', url, headers: { get: () => null }, text: async () => '{"ok":true}', json: async () => ({ ok: true }),
});
export function fetch(resource, o = {}) {
  const url = String(resource?.url ?? resource);
  say(`fetch ${o.method || 'GET'} ${text(url)} ${bodyOf(o.body)}`);
  const bytes = world.beside?.(url);
  if (bytes) return new Promise((resolve) => { putTask(() => resolve({ ...taken(url), arrayBuffer: async () => Uint8Array.from(bytes).buffer }), RANK.task, world.now + ANSWER_MS); });
  if (!world.isAnswered) return Promise.reject(new world.window.TypeError('Failed to fetch'));
  return new Promise((resolve) => { putTask(() => resolve(taken(url)), RANK.task, world.now + ANSWER_MS); });
}
/** A beacon is taken, with a network or without: the browser sends it when it can. */
export function sendBeacon(url, body) { say(`beacon ${text(String(url))} ${bodyOf(body)}`); return true; }

export class XMLHttpRequest extends EventTarget {
  constructor() { super(); Object.assign(this, { readyState: 0, status: 0, responseText: '', response: '' }); }
  open(method, url) { this.asked_ = `${method} ${url}`; this.readyState = 1; }
  setRequestHeader() {}
  getResponseHeader() { return null; }
  getAllResponseHeaders() { return ''; }
  abort() {}
  send(body) {
    say(`request ${text(this.asked_)} ${bodyOf(body)}`);
    putTask(() => { this.readyState = 4; for (const type of ['readystatechange', 'error', 'loadend']) tell(this, new Event(type)); });
  }
}
giveHandlers(XMLHttpRequest.prototype, ['readystatechange', 'load', 'error', 'loadend', 'abort', 'timeout']);

export class WebSocket extends EventTarget {
  constructor(url) {
    super();
    say(`socket ${text(String(url))}`);
    Object.assign(this, { url: String(url), readyState: 0, bufferedAmount: 0 });
    putTask(() => {
      this.readyState = 3;
      tell(this, new Event('error'));
      tell(this, new CloseEvent('close', { code: 1006 }));
    });
  }
  send(body) { say(`socket sends ${bodyOf(body)}`); }
  close() { say('socket closed'); this.readyState = 3; }
}
giveHandlers(WebSocket.prototype, ['open', 'message', 'error', 'close']);

const AGAIN_MS = 3000;
export class EventSource extends EventTarget {
  constructor(url) { super(); this.url = String(url); this.readyState = 0; this.ask_(); }
  ask_() {
    if (this.readyState === 2) return;
    say(`event source ${text(this.url)}`);
    putTask(() => { if (this.readyState !== 2) { tell(this, new Event('error')); later.setTimeout(() => this.ask_(), AGAIN_MS); } });
  }
  close() { say('event source closed'); this.readyState = 2; }
}
giveHandlers(EventSource.prototype, ['open', 'message', 'error']);
