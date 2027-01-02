// A finger that sweeps across the head of the page: on to the next page of the catalog, or back (src/page-catalog.js, onHeadSwipe).
import test from 'node:test';
import assert from 'node:assert/strict';
import { onHeadSwipe } from '../src/page-catalog.js';

test('a sweep across the head is as quick as the hand made it, and not as the page came to hear of it', () => {
  const on = {}, went = [], real = performance.now.bind(performance), was = { document: globalThis.document, Element: globalThis.Element }; let away = 0;
  globalThis.Element = class Element { closest(sel) { return /\.top/.test(sel) ? this : null; } };
  globalThis.document = { addEventListener: (type, fn) => { on[type] = fn; } };
  Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => real() + away });
  /** From x to x + dx in `ms` by the events' own times, of which the page hears `late` ms after one another. */
  const sweep = (dx, ms, late, dy = 0) => {
    const at = (x, y) => [{ clientX: x, clientY: y }], n = went.length;
    on.touchstart({ target: new globalThis.Element(), touches: at(200, 30), timeStamp: 1000 }); away += late;
    on.touchend({ touches: [], changedTouches: at(200 + dx, 30 + dy), timeStamp: 1000 + ms, cancelable: false });
    return went.slice(n).join() || 'nothing';
  };
  try {
    onHeadSwipe((dir) => { went.push(dir); return true; });
    assert.equal(sweep(-90, 120, 0), '1', 'to the left: the next');
    assert.equal(sweep(90, 120, 1200), '-1', 'and back, heard of 1.2 s late');
    assert.equal(sweep(-90, 1200, 0), 'nothing', 'one that took 1.2 s is none, however soon the page heard of it');
    assert.equal(sweep(-90, 120, 0, 120) + ' ' + sweep(-30, 120, 0), 'nothing nothing', 'nor is one that went down, or too short a one');
  } finally { delete performance.now; Object.assign(globalThis, was); }
});
