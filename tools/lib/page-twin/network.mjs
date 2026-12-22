// network.mjs — everything a page can send, and nothing of it leaves: each way out is a stand-in that writes what was sent
// into the log, whole, and answers what a page without a network hears. (Outside of these the page has no way out: its
// realm holds none of Node's, world.mjs.) AGENTS.md, "The database holds what people did, and nothing a machine drove".
import { world } from './world.mjs';
import { json, say, text } from './log.mjs';
import { CloseEvent, Event, EventTarget, giveHandlers, tell } from './events.mjs';
import { later, putTask } from './clock.mjs';

/** What is sent, as words. */
const bodyOf = (body) => (body === undefined || body === null ? '' : typeof body === 'string' ? text(body) : body.words_ !== undefined ? text(body.words_) : text(json(body)));

export function fetch(resource, o = {}) {
  say(`fetch ${o.method || 'GET'} ${text(String(resource?.url ?? resource))} ${bodyOf(o.body)}`);
  return Promise.reject(new world.window.TypeError('Failed to fetch'));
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
