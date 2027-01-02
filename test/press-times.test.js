// press-times.test.js: an episode says how long a press held the page, of a tab, of a key of the bar and of a surface in the catalog: the click's own time, and the time from the press to the first picture that shows what it asked for.
//
// Until Thu 31 Dec 2026 nothing told of a click under 50 ms, where Chrome's long tasks begin: the first openings of the Surface on his laptop lost three pictures each, and what of that was the press nobody could read.
//
// Swept here: the three kinds of keys and one that is none of them, a click that the browser does not time and a browser that has no such timing, a press that closes the episode, two presses, a picture of the pane behind, a hand and a
// tab change in between; and the built page's own tab, in plain Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSkipLogger } from '../src/skip-log.js';

/** The logger on a page that a test plays: press(where, at), told(entry), drew(pane, at), and the episode of flush(). `gives`: the kinds of timing that the browser has. */
function pageOf(t, { gives = ['longtask', 'event'] } = {}) {
  const names = ['window', 'document', 'PerformanceObserver', 'MutationObserver'], had = names.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const heard = {}, asked = [], page = { now: 1000, frames: 0, panes: 'pattern', view: { sig: '3333', kind: 'H', print: 'jets', chart: 'disc', mode: 'pattern', zoom: 1, tier: 0 } };
  let tell = null;
  const target = () => ({ addEventListener(type, fn) { (heard[type] ||= []).push(fn); }, removeEventListener() {}, visibilityState: 'visible', hidden: false, body: {}, documentElement: {}, getElementById: () => null });
  const stubs = { window: target(), document: target(), MutationObserver: class { observe() {} disconnect() {} }, PerformanceObserver: class { static supportedEntryTypes = gives; constructor(fn) { tell = fn; } observe(o) { asked.push(o); } takeRecords() { return []; } disconnect() {} } };
  for (const [k, value] of Object.entries(stubs)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const logger = createSkipLogger({ now: () => 1798750000000 + page.now, perfNow: () => page.now, storage: null, sessionStorage: null, navigator: { userAgent: '' }, send() {}, search: '?skiplog=https://collector.test/ingest', flushDelayMs: 0, batchDelayMs: 0,
    getSync: () => ({ frames: page.frames, skips: 0, events: [], slowFrames: [] }), getView: () => page.view, getVisiblePanes: () => page.panes });
  t.after(() => { logger.close(); for (const [k, d] of had) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; });
  const pattern = { ...target(), clientWidth: 400, clientHeight: 300, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) }, onPattern = {};
  pattern.addEventListener = (type, fn) => { onPattern[type] = fn; };
  logger.attachGestureCapture({ patternEl: pattern, getPatternRect: pattern.getBoundingClientRect });
  logger.onViewChange('init');
  return Object.assign(page, {
    logger, asked,
    press(where, { stamp = page.now, act = () => {} } = {}) {
      const btn = { id: 'key', isConnected: true, disabled: false, textContent: '', getAttribute: () => null, closest: (what) => (what.startsWith('button') || what.split(', ').includes(where) ? btn : null) };
      const ev = { target: btn, timeStamp: stamp, defaultPrevented: false };
      for (const fn of heard.click) fn(ev);
      act();
      return stamp;
    },
    told: (entry) => tell({ getEntries: () => [{ entryType: 'event', name: 'click', duration: 32, ...entry }] }),
    finger(at) { page.now = at; onPattern.pointerdown({ type: 'pointerdown', target: pattern, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 90, clientY: 80, timeStamp: at }); },
    drew(pane, at) { page.now = at; page.frames++; logger.noteFrameRendered(null, { pane }); },
    episode(reason = 'manual') { page.frames += 10; const ep = logger.flush(reason), { pressMs, pressToPictureMs } = ep.diagnostics; return [pressMs, pressToPictureMs]; },
  });
}

test('the click\'s own time and the time to the picture that it asked for, for a tab, a key of the bar and a surface', (t) => {
  for (const where of ['.win-bar', '#ctrl-bar', '#famous']) {
    const page = pageOf(t), at = page.press(where);
    page.drew('pattern', 1037.5);
    page.told({ startTime: at, processingStart: 1001.2, processingEnd: 1034.6 });
    page.drew('pattern', 1054);
    assert.deepEqual(page.episode(), [33.4, 37.5], where);
    page.drew('pattern', 1070);
    assert.deepEqual(page.episode(), [undefined, undefined], 'and the next episode has none');
  }
  const page = pageOf(t);
  page.press('#cards'); page.drew('pattern', 1040); page.told({ startTime: 1000, processingStart: 1001, processingEnd: 1035 });
  assert.deepEqual(page.episode(), [undefined, undefined], 'a key elsewhere is not timed');
});

test('the times are left out where the browser does not give them', (t) => {
  let page = pageOf(t, { gives: ['longtask'] });
  assert.deepEqual(page.asked.map((o) => o.type), ['longtask']);
  page.press('.win-bar'); page.drew('pattern', 1040);
  assert.deepEqual(page.episode(), [undefined, 40], 'no word of the click');
  page = pageOf(t, { gives: ['event'] });
  assert.deepEqual(page.asked, [{ type: 'event', durationThreshold: 16, buffered: false }], 'a browser that times events and has no long tasks');
  page.press('.win-bar', { stamp: 0 }); page.drew('pattern', 1040);
  assert.deepEqual(page.episode(), [undefined, undefined], 'nor when it was pressed');
  page = pageOf(t, { gives: [] });
  assert.deepEqual(page.asked, []);
});

test('the picture is that of the pane that was asked for, and none that another hand called for', (t) => {
  // (the tab of the Surface: the episode of the Pattern is closed in the click itself, and what the press took is the next one's)
  const page = pageOf(t);
  page.drew('pattern', 990); page.now = 1000;
  let before = null;
  const at = page.press('.win-bar', { act() { page.frames += 10; before = page.logger.flush('tab'); page.panes = 'surface'; } });
  assert.ok(before && !('pressMs' in before.diagnostics) && !('pressToPictureMs' in before.diagnostics));
  page.told({ startTime: at + 0.3, processingStart: 1000.5, processingEnd: 1012 });
  page.drew('pattern', 1020); page.drew('pattern', 1036);
  page.drew('surface', 1160);
  assert.deepEqual(page.episode(), [11.5, 160]);
  // (two presses: the longest of each)
  page.now = 2000; page.press('.win-bar'); page.told({ startTime: 2000, processingStart: 2001, processingEnd: 2005 }); page.drew('surface', 2090);
  page.now = 3000; page.press('#ctrl-bar'); page.told({ startTime: 3000, processingStart: 3001, processingEnd: 3050 }); page.drew('surface', 3060);
  page.told({ startTime: 1500, processingStart: 1501, processingEnd: 1900 });
  page.told({ name: 'pointerdown', startTime: 3000, processingStart: 3001, processingEnd: 3900 });
  assert.deepEqual(page.episode(), [49, 90]);
  // (a key that asks for no picture, and a minute later one for another reason)
  page.now = 4000; page.press('#ctrl-bar'); page.drew('surface', 64000);
  assert.deepEqual(page.episode(), [undefined, undefined]);
  // (and one after which a finger came down on the picture before anything was drawn)
  page.panes = 'pattern'; page.now = 70000; page.press('#ctrl-bar'); page.finger(70400); page.drew('pattern', 70420);
  assert.deepEqual(page.episode(), [undefined, undefined]);
});
