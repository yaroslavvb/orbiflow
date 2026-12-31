// observers.mjs — those who watch the page for a script: its boxes, its tree, its timing; and the media queries, which are
// told when the window changes. Boxes are compared once a frame, after the page's own frames, as a browser does.
import { world } from './world.mjs';
import { nameOf, say, text } from './log.mjs';
import { Event, EventTarget, giveHandlers, guarded } from './events.mjs';
import { putTask, settle } from './clock.mjs';
import { Rect, boxOf, mediaHolds } from './layout.mjs';
import { watchers } from './nodes.mjs';

let ofBoxes = new Set(), queries = [];
export function forgetObservers() { ofBoxes = new Set(); ofTimes = new Set(); queries = []; watchers.clear(); }

/** One who watches boxes: `seen` is what of a box it goes by, `entry` what it is told of one. */
class BoxObserver {
  constructor(fn, o) {
    if (o) say(`make ${this.constructor.name} ${text(o)}`);
    this.fn_ = fn;
    this.watched_ = new Map();
    ofBoxes.add(this);
  }
  observe(el, o) { say(`observe ${this.constructor.name} ${nameOf(el)}${o ? ` ${text(o)}` : ''}`); this.watched_.set(el, null); }
  unobserve(el) { say(`unobserve ${this.constructor.name} ${nameOf(el)}`); this.watched_.delete(el); }
  disconnect() { say(`disconnect ${this.constructor.name}`); this.watched_.clear(); }
  takeRecords() { return []; }
  changes_() {
    const entries = [];
    for (const [el, was] of this.watched_) {
      const box = boxOf(el), now = this.seen_(box);
      if (now === was || (was === null && now === '0x0')) continue;
      this.watched_.set(el, now);
      entries.push(this.entry_(el, box));
    }
    return entries;
  }
}
export class ResizeObserver extends BoxObserver {
  seen_([, , w, h]) { return `${w}x${h}`; }
  entry_(target, [, , w, h]) {
    const { dpr } = world.screen, size = (k) => [{ inlineSize: w * k, blockSize: h * k }];
    return {
      target, contentRect: new Rect(0, 0, w, h), contentBoxSize: size(1), borderBoxSize: size(1), devicePixelContentBoxSize: size(dpr),
    };
  }
}
export class IntersectionObserver extends BoxObserver {
  seen_([, , w]) { return String(w > 0); }
  entry_(target, box) {
    const isIntersecting = box[2] > 0;
    return { target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0, boundingClientRect: new Rect(...box), time: world.now };
  }
}
/** Every box that is another than it was is told, four times over at most: what is told may move others. */
export async function tellBoxes() {
  for (let round = 0; round < 4; round++) {
    let any = false;
    for (const observer of ofBoxes) {
      const entries = observer.changes_();
      if (!entries.length) continue;
      any = true;
      say(`${observer.constructor.name} tells ${entries.map((x) => nameOf(x.target)).join(' ')}`);
      guarded(observer.fn_, entries, observer);
      await settle();
    }
    if (!any) return;
  }
}

const asksFor = (record, o) => {
  if (record.type === 'childList') return !!o.childList;
  if (record.type === 'characterData') return !!o.characterData;
  return o.attributeFilter ? o.attributeFilter.includes(record.attributeName) : !!o.attributes;
};
export class MutationObserver {
  constructor(fn) { this.fn_ = fn; this.watched_ = []; this.records_ = []; this.hear_ = (record) => this.note_(record); }
  observe(node, o) {
    say(`observe MutationObserver ${nameOf(node)} ${text(o)}`);
    this.watched_.push([node, o]);
    watchers.add(this.hear_);
  }
  disconnect() {
    say('disconnect MutationObserver');
    this.watched_ = [];
    this.records_ = [];
    watchers.delete(this.hear_);
  }
  takeRecords() { const records = this.records_; this.records_ = []; return records; }
  note_(record) {
    const { target } = record, isOver = (node, o) => node === target || (o.subtree && node.contains(target));
    if (!this.watched_.some(([node, o]) => isOver(node, o) && asksFor(record, o))) return;
    this.records_.push(record);
    if (this.records_.length === 1) Promise.resolve().then(() => this.tell_());
  }
  /** What has changed in one turn is told at its end, together. */
  tell_() {
    const records = this.takeRecords();
    if (records.length) guarded(this.fn_, records, this);
  }
}
let ofTimes = new Set();
/** The browser's timing. Nothing in the twin is slow, and it is told nothing there: on a card with time in it (timed.mjs) it hears when its marks were shown (tellTimes). */
export class PerformanceObserver {
  static supportedEntryTypes = ['longtask', 'element', 'event', 'long-animation-frame'];
  constructor(fn) { this.fn_ = fn; this.types_ = new Set(); }
  observe(o) { say(`observe PerformanceObserver ${text(o)}`); for (const type of o?.type ? [o.type] : o?.entryTypes ?? []) this.types_.add(type); ofTimes.add(this); }      // (one may watch for several, each asked for by itself)
  disconnect() { say('disconnect PerformanceObserver'); ofTimes.delete(this); }
  takeRecords() { return []; }
}
/** Those who watch for entries of that type are told of these. */
export function tellTimes(type, entries) { for (const one of ofTimes) if (one.types_.has(type) && entries.length) guarded(one.fn_, { getEntries: () => entries }, one); }

/** How busy the processor is, which Chrome on a computer tells: at its ease, and it stays so. */
export class PressureObserver {
  static knownSources = ['cpu'];
  constructor(fn) { this.fn_ = fn; }
  async observe(source, o) {
    say(`observe PressureObserver ${source} ${o ? text(o) : ''}`);
    putTask(() => { if (!this.ended_) this.fn_([{ source, state: 'nominal', time: world.now }], this); });
  }
  unobserve(source) { say(`unobserve PressureObserver ${source}`); this.ended_ = true; }
  disconnect() { say('disconnect PressureObserver'); this.ended_ = true; }
  takeRecords() { return []; }
}

export class MediaQueryList extends EventTarget {
  constructor(media) { super(); this.media = media; this.was_ = this.matches; queries.push(this); }
  get matches() { return mediaHolds(this.media); }
  addListener(fn) { this.addEventListener('change', fn); }
  removeListener(fn) { this.removeEventListener('change', fn); }
}
giveHandlers(MediaQueryList.prototype, ['change']);
export function matchMedia(query) { say(`media ${query}`); return new MediaQueryList(query); }
/** Those whose answer is another than it was are told. */
export function tellQueries() {
  for (const query of queries) {
    const { matches, media } = query;
    if (matches === query.was_) continue;
    query.was_ = matches;
    query.dispatchEvent(Object.assign(new Event('change'), { isTrusted: true, matches, media }));
  }
}
