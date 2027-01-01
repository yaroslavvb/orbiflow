import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createSyncMonitor, defaultMaxClockHz, syncMark, syncTitle, screenRateNote, autoDirectPlay, parseSyncConfig, createPresentationProbe, createFrameEndClock } from '../src/vsync.js';
import { attachFastStepUpPacer } from '../src/loop.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { rgbaOverGroundToLin } from '../src/chain-gl-geom.js';

const T = 1000 / 60;
/** n frames, one every `step` ms from t0; each ends `work` ms after it began, and (if lat) is shown lat ms after. */
function run(mon, t0, n, { step = T, hz = 60, div = 1, work = 3, lat = 0, stream = 'pattern' } = {}) {
  let s = -1, t = t0;
  for (let i = 0; i < n; i++, t += step) {
    s = mon.frame(stream, t, hz, div);
    mon.ended(s, t + work);
    if (lat) mon.presented(s, t + lat);
  }
  return { s, t: t - step };
}

test('direct monitor readings track cadence changes and return an isolated copy of the last skip', () => {
  const mon = createSyncMonitor();
  assert.equal(mon.lastEvent(), null);
  let t = 1000;
  for (const [hz, div] of [[60, 1], [120, 2], [120, 1]]) {
    t = run(mon, t, 16, { step: div * 1000 / hz, hz, div }).t + T * 2;
    assert.equal(mon.drawHz(), hz / div);
    assert.equal(mon.drawHz(), mon.stats().drawHz);
  }
  const latest = mon.stats().events.at(-1);
  assert.ok(latest);
  assert.deepEqual(mon.lastEvent(), latest);
  mon.lastEvent().kinds.length = 0;
  assert.deepEqual(mon.stats().events.at(-1), latest);
  mon.reset();
  assert.equal(mon.lastEvent(), null);
});

test('frames on the beat are no skip; a frame clock that comes late is one', () => {
  const mon = createSyncMonitor();
  assert.equal(syncMark(mon.stats(), 0).rate, 'sync');
  const a = run(mon, 1000, 120);
  let st = mon.stats();
  assert.equal(st.frames, 119);
  assert.equal(st.skips, 0);
  assert.equal(st.by, 'clock');
  assert.deepEqual(syncMark(st, a.t), { dot: 'ok', solid: false, ring: false, rate: '60 Hz', rateTone: 'ink', skips: '', skipTone: 'warn', screens: '', slow: '' });
  // one refresh passed over: 33.3 ms between two frames
  const b = run(mon, a.t + 2 * T, 30);
  st = mon.stats();
  assert.equal(st.skips, 1);
  assert.deepEqual(st.events[0].kinds, ['late']);
  assert.equal(st.events[0].refreshes, 1);
  assert.equal(mon.skips(), 1);
  assert.equal(syncMark(st, a.t + 2 * T + 100).dot, 'bad');
  assert.equal(syncMark(st, a.t + 2 * T + 100).skips, '1 skip');
  assert.equal(syncMark(st, b.t + 5000).dot, 'warn');            // red for a second and a half, amber after
  assert.match(syncTitle(st), /1 skip in \d+ frames at 60 Hz \(the last: the page was late for the frame; the frame clock came 33\.3 ms after the frame before, where 16\.7 is the beat\)/);
  assert.ok(Math.abs(st.events[0].clockMs - 2 * T) < 1e-6);
  // a rest, and motion again 400 ms later, is not a skip; nor is a pause of more than a second without a rest
  mon.rest('pattern');
  const c = run(mon, b.t + 400, 30);
  run(mon, c.t + 1500, 30);
  assert.equal(mon.stats().skips, 1);
  mon.reset();
  assert.equal(mon.stats().skips, 0);
  assert.equal(mon.stats().frames, 0);
  // the first frames of a stretch are not judged: a browser starting from rest holds or drops one before anything moves
  const g = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 40; i++) { const s = g.frame('pattern', t, 60, 1); g.presented(s, i === 0 ? t + 25 + T : t + 25); t += i === 1 ? 3 * T : T; }
  assert.equal(g.stats().skips, 0);
  assert.equal(g.stats().frames, 39);
});

test('on a 120 Hz screen drawn every second refresh, 16.7 ms is the beat and 25 ms a skip; two streams in one frame are one frame', () => {
  const mon = createSyncMonitor();
  let t = 500, s = -1;
  for (let i = 0; i < 60; i++, t += T) {
    s = mon.frame('pattern', t, 120, 2);
    assert.equal(mon.frame('surface', t, 120, 2), s);
  }
  assert.equal(mon.stats().frames, 59);
  assert.equal(mon.stats().skips, 0);
  assert.equal(mon.stats().drawHz, 60);
  mon.frame('pattern', t + T / 2, 120, 2);       // (t is one beat on already: this frame comes 25 ms after the last)
  const st = mon.stats();
  assert.equal(st.skips, 1);
  assert.equal(st.events[0].refreshes, 1);
  assert.match(syncTitle(st), /every second refresh of a 120 Hz screen/);
  // one stream resting does not end the stretch while the other still draws
  mon.rest('surface');
  let u = t + T / 2;
  for (let i = 0; i < 10; i++) mon.frame('pattern', (u += T), 120, 2);
  assert.equal(mon.stats().skips, 1);
  mon.frame('pattern', u + 3 * T, 120, 2);
  // 50 ms where 16.7 is the beat: two pictures were left out, and that is two skips (his note of Fri 11 Dec 2026, 21:52:
  // "If it's 59 frames per second, then every [second] I expect a skip"; until then a run of late frames was one)
  assert.equal(mon.stats().skips, 3);
  assert.equal(mon.stats().events[1].refreshes, 4);
  // and two slips a frame apart are one run, with the skips of both in it
  mon.frame('pattern', u + 6 * T, 120, 2);
  assert.equal(mon.stats().skips, 5);
  assert.equal(mon.stats().events.length, 2);
  assert.equal(mon.runStats().skips, 2);
});

test('the browser\'s word on when a frame was shown is kept beside the count, not in it', () => {
  // regular frames, each shown 58 ms after it was drawn: nothing
  let mon = createSyncMonitor();
  run(mon, 1000, 200, { lat: 58 });
  let st = mon.stats();
  assert.equal(st.skips, 0);
  assert.equal(st.by, 'clock');                       // (no handover was timed: the frame clock alone)
  assert.equal(syncMark(st, 0).solid, false);
  assert.equal(st.shown, 199);
  assert.equal(st.browser.frames, 199);
  assert.equal(st.browser.reports, 0);
  assert.ok(Math.abs(st.browser.latencyMs - 58) < 1e-9);
  assert.match(syncTitle(st), /The browser's own times for the frames \(sync=probe\) call 0 more late or lost; they are not counted\./);
  assert.equal(createSyncMonitor().stats().browser, null);

  // the frame clock is regular, and the browser says one frame reached the screen a refresh late, the next not at all:
  // one report, and no skip (on his Dell four in five such reports were of frames the screen showed in order)
  mon = createSyncMonitor();
  let t = 1000;
  const order = [];
  for (let i = 0; i < 100; i++, t += T) { const s = mon.frame('pattern', t, 60, 1); order.push([s, t + (i === 50 ? 25 + T : 25)]); }
  order[51][1] = order[50][1];
  for (const [s, at] of order) mon.presented(s, at);
  st = mon.stats();
  assert.equal(st.skips, 0, JSON.stringify(st.events));
  assert.equal(st.browser.reports, 1, JSON.stringify(st.browser.events));
  assert.deepEqual(st.browser.events[0].kinds.slice().sort(), ['held', 'lost']);
  assert.equal(syncMark(st, t).dot, 'ok');
  assert.match(syncTitle(st), /none skipped.*call 1 more late or lost; they are not counted/);

  // the frame clock came late and the screen followed it: one skip, by the clock, with the browser as its second witness
  // (the picture stood a refresh longer than its frame) and nothing beside the count
  mon = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 60; i++, t += i === 30 ? 2 * T : T) { const s = mon.frame('pattern', t, 60, 1); mon.presented(s, t + 25); }
  st = mon.stats();
  assert.equal(st.skips, 1);
  assert.deepEqual(st.events[0].kinds, ['late', 'held']);
  assert.equal(st.events[0].refreshes, 1);              // (a witness adds nothing to the refreshes of a skip)
  assert.equal(st.browser.reports, 0);
  assert.equal(st.browser.counted, false);

  // times that come back late, out of order, or for a frame long gone, do no harm
  mon = createSyncMonitor({ ring: 64 });
  const all = [];
  t = 1000;
  for (let i = 0; i < 300; i++, t += T) all.push([mon.frame('pattern', t, 60, 1), t + 40]);
  for (const [s, at] of all.reverse()) mon.presented(s, at);
  assert.equal(mon.stats().skips, 0);
  assert.ok(mon.stats().shown > 0 && mon.stats().shown < 64);
});

test('a frame whose work took well beyond the usual is kept as slow, with what the page says it was doing', () => {
  const mon = createSyncMonitor();
  let t = 1000, s = -1, slowSeen = 0;
  for (let i = 0; i < 200; i++, t += T) {
    s = mon.frame('pattern', t, 60, 1);
    const w = i === 150 ? 7.5 : 2.6 + 0.3 * Math.sin(i);
    if (mon.ended(s, t + w, () => 'the tile cache was rebuilt, scene 5.1 ms')) slowSeen++;
  }
  let st = mon.stats();
  assert.equal(slowSeen, 1);
  assert.equal(st.slow, 1);
  assert.equal(st.skips, 0);
  assert.equal(st.slowFrames[0].what, 'the tile cache was rebuilt, scene 5.1 ms');
  assert.ok(Math.abs(st.slowFrames[0].ms - 7.5) < 1e-9 && st.slowFrames[0].usualMs > 2 && st.slowFrames[0].usualMs < 3);
  assert.equal(syncMark(st, t).slow, '');            // (not on the mark's face: a long drawing that is ready in time costs nothing)
  assert.equal(syncMark(st, t).dot, 'ok');
  assert.match(syncTitle(st), /1 long drawing \(the last 7\.5 ms where 2\.\d is usual: the tile cache was rebuilt, scene 5\.1 ms\)/);
  // a frame only a little over the usual is not slow; nor is anything before there is a usual to speak of
  const early = createSyncMonitor();
  assert.equal(early.ended(early.frame('pattern', 100, 60, 1), 130), false);
  // a skip right after a slow frame says what the page was doing
  const m2 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 120; i++, t += T) {
    if (i > 0) m2.handed(t, i === 101 ? 7 : 0.5);         // (the picture of frame 100, a long drawing, is handed over late)
    s = m2.frame('pattern', t, 60, 1);
    m2.ended(s, t + (i === 100 ? 9 : 3), () => 'paint 6.0 ms');
  }
  st = m2.stats();
  assert.equal(st.skips, 1);
  assert.equal(st.events[0].cause, 'handed over 7.0 ms after the frame\'s time: paint 6.0 ms');
  assert.match(syncTitle(st), /paint 6\.0 ms/);
  // a page that is slow all the time has no slow frames: it has skips
  const m3 = createSyncMonitor();
  run(m3, 1000, 120, { step: 2 * T, work: 24 });
  assert.equal(m3.stats().slow, 0);
  assert.equal(m3.stats().skips > 0, true);
});

test('the address: sync=direct draws inside the browser\'s call, sync=probe also asks the browser', () => {
  assert.deepEqual(parseSyncConfig('', ''), { ahead: true, probe: false, shown: false, noprobe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?sync=direct', ''), { ahead: false, probe: false, shown: false, noprobe: false, screen: null });
  assert.deepEqual(parseSyncConfig('', '#k=22222&p=01a&msync=direct&toy=1'), { ahead: false, probe: false, shown: false, noprobe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?async=direct&x=1', '#print=weave'), { ahead: true, probe: false, shown: false, noprobe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?sync=probe', ''), { ahead: true, probe: true, shown: false, noprobe: false, screen: null });
  assert.deepEqual(parseSyncConfig('', '#sync=off'), { ahead: false, probe: false, shown: false, noprobe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?sync=ahead', ''), { ahead: true, probe: false, shown: false, noprobe: false, screen: null });
  // the screen's own count: asked for, or told to stop; null where the address says neither
  assert.deepEqual(parseSyncConfig('', '#k=22222&sync=screen&toy=1'), { ahead: true, probe: false, shown: false, noprobe: false, screen: true });
  assert.deepEqual(parseSyncConfig('?sync=noscreen', ''), { ahead: true, probe: false, shown: false, noprobe: false, screen: false });
  // the browser's times as the count (as the page does of itself in Chrome on Android), and not asked for at all
  assert.deepEqual(parseSyncConfig('?sync=shown', ''), { ahead: true, probe: true, shown: true, noprobe: false, screen: null });
  assert.deepEqual(parseSyncConfig('', '#toy=1&sync=noprobe'), { ahead: true, probe: false, shown: false, noprobe: true, screen: null });
  assert.equal(createPresentationProbe(() => {}, { doc: null }), null);
  // what a skip is and what the rate is, in every mode: one account (his note of Fri 11 Dec 2026, 21:52)
  for (const [of, full] of [[{ targetHz: 60 }, 60], [{ targetHz: 60, trust: true }, 60], [{}, 60]]) assert.match(syncTitle(createSyncMonitor(of).stats()), new RegExp(`One skip is one picture left out, and the rate is ${full} less those of the last second\\.`));
  const fast = createSyncMonitor();
  run(fast, 1000, 40, { step: 1000 / 120, hz: 120 });
  assert.match(syncTitle(fast.stats()), /the rate is 120 less those of the last second/);
  assert.match(syncTitle(createSyncMonitor().stats(), { ahead: false }), /sync=direct.*can detect timing gaps.*a page cannot count those/);
  assert.match(syncTitle(createSyncMonitor().stats(), { ahead: true }), /drawn ahead and its handover timed: a skip is a picture handed to the browser more than 5\.3 ms after the frame's time.*still not shown cannot be seen from a page/);
});

test('the mark that asks when a picture was shown is never drawn, and no mark is a layer of its own', (t) => {
  // (Chrome tells when a text was painted whether or not its layer faces the screen. What faces it gets a tile painted for
  // every picture; what is positioned gets a layer, and the browser lists all the page's layers again. The section "sync
  // mark" counts both in the browser's own trace.)
  const old = globalThis.PerformanceObserver;
  t.after(() => { if (old) globalThis.PerformanceObserver = old; else delete globalThis.PerformanceObserver; });
  globalThis.PerformanceObserver = class { static supportedEntryTypes = ['element']; observe() {} };
  const made = [], on = [];
  const doc = { body: { appendChild(el) { on.push(el); } }, createElement: (tag) => { const el = { tag, style: {}, kids: [], at: {}, appendChild(c) { el.kids.push(c); }, remove() {}, setAttribute(k, v) { el.at[k] = v; } }; made.push(el); return el; } };
  const probe = createPresentationProbe(() => {}, { doc });
  probe.set(true);
  for (let n = 1; n <= 9; n++) probe.mark(n);
  const rules = (el) => Object.fromEntries(el.style.cssText.split(';').filter(Boolean).map((r) => r.split(/:(.*)/).map((x) => x.trim())));
  const [host] = on, marks = made.filter((el) => el !== host);
  assert.deepEqual([on.length, marks.length, host.kids.length, host.kids[8].at.elementtiming], [1, 8, 9, 'fnsync9']);
  assert.deepEqual([rules(host).transform, rules(host)['backface-visibility']], ['rotateY(180deg)', 'hidden']);
  for (const el of marks) {
    const r = rules(el);
    assert.equal(r.position, undefined);
    for (const k of ['transform', 'opacity', 'will-change', 'z-index']) assert.equal(r[k], undefined, k);
    // (the newest mark stands where the oldest did, inside the holder's 8 by 8 px: one outside it is never painted)
    assert.deepEqual([r.display, r.height, r['margin-bottom']], ['block', '6px', '-6px']);
  }
});

test('merged skips keep callback delay paired with the largest handover', () => {
  for (const lag of [0, 2.5, 13, undefined, -1, 14, NaN]) {
    const mon = createSyncMonitor();
    let { t } = run(mon, 1000, 40);
    mon.handed(t += T, 9, 8);
    mon.frame('pattern', t, 60, 1);
    mon.handed(t += T, 13, lag);
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + T, 10, 7);
    const e = mon.stats().events[0];
    assert.equal(e.handedMs, 13);
    assert.equal(e.rafLagMs, lag >= 0 && lag <= 13 ? lag : undefined);
  }
});

test('frames drawn ahead: a picture handed over too late for its refresh is a skip, and says why', () => {
  const mon = createSyncMonitor();
  let t = 1000, s = -1;
  for (let i = 0; i < 120; i++, t += T) {
    // (the frame of time t hands over what was drawn after the frame before it; then the next picture is drawn)
    const took = i === 60 ? 9.4 : i === 90 ? 3.9 : i === 100 ? 5.2 : 0.4 + 0.2 * Math.sin(i);      // (5.3 ms is the line at 60 Hz)
    const counted = mon.handed(t, took);
    assert.equal(counted, i === 60, `frame ${i}`);
    s = mon.frame('pattern', t, 60, 1);
    mon.ended(s, t + took + (i === 59 ? 13 : 3.5), () => 'scene 11.0 ms');
  }
  let st = mon.stats();
  assert.equal(st.skips, 1);
  assert.deepEqual(st.events[0].kinds, ['late']);
  assert.match(st.events[0].cause, /^handed over 9\.4 ms after the frame's time: scene 11\.0 ms$/);
  assert.ok(st.handoverMs.usual > 0.2 && st.handoverMs.usual < 0.7 && Math.abs(st.handoverMs.worst - 9.4) < 1e-9);
  assert.equal(st.by, 'handover');
  assert.equal(syncMark(st, t).solid, true);
  assert.ok(Math.abs(st.lateAfterMs - 0.32 * T) < 1e-9);
  assert.equal(st.browser, null);
  assert.match(syncTitle(st), /1 skip in 119 frames at 60 Hz \(the last: the page was late for the frame; handed over 9\.4 ms/);
  // the browser's word of the same frame, shown a refresh late, is a second witness to the same skip
  for (let i = 0; i < 120; i++) mon.presented(i, 1000 + i * T + (i === 59 ? 41 + T : 41));
  st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.ok(st.events[0].kinds.includes('late') && (st.events[0].kinds.includes('held') || st.events[0].kinds.includes('lost')));
  assert.equal(st.browser.reports, 0);
  assert.match(syncTitle(st), /the browser says shown late|the browser says never shown/);
  // at the start of a stretch, at rest, and on a 120 Hz screen
  const m2 = createSyncMonitor();
  assert.equal(m2.handed(500, 30), false);                    // (nothing drawn yet)
  run(m2, 1000, 2);
  assert.equal(m2.handed(1000 + 2 * T, 30), false);           // (the first frames of a stretch are not judged)
  run(m2, 1000 + 2 * T, 20);
  m2.rest();
  assert.equal(m2.handed(1000 + 23 * T, 30), false);          // (at rest)
  const m3 = createSyncMonitor();
  const a = run(m3, 1000, 40, { step: 1000 / 120, hz: 120 });
  assert.equal(m3.handed(a.t + 1000 / 120, 2.5), false);
  assert.equal(m3.handed(a.t + 1000 / 120, 2.8), true);       // (0.32 of 8.3 ms)
  assert.equal(m3.handed(a.t + 5 * 1000 / 120, 30), false);   // (not the frame straight after the last drawing)
});

test('the screen\'s own word: a frame the display did not show while the page moved is a skip, in the one count', () => {
  const due = (i) => 1000 + i * T + 2.5 * T;                 // (when the picture of frame i is on the screen)
  const watched = (st, state = 'watching') => ({ ...st, screen: { asked: true, state, picture: true, display: { id: 2, name: 'DELL U3219Q', hz: 60 } } });
  const mon = createSyncMonitor();
  const a = run(mon, 1000, 120);
  assert.equal(syncMark(watched(mon.stats()), a.t).ring, true);       // (a ring round the dot: the screen itself is watched)
  assert.equal(syncMark(watched(mon.stats(), 'blind'), a.t).ring, false);
  assert.equal(syncMark(watched(mon.stats(), 'absent'), a.t).ring, false);
  assert.equal(syncMark(mon.stats(), a.t).ring, false);
  // the display kept its old picture at the refresh where the picture of frame 60 was due
  assert.equal(mon.screen(due(60), 1, 'held'), true);
  let st = mon.stats();
  assert.equal(st.skips, 1);
  assert.equal(st.screenSkips, 1);
  assert.equal(st.lastSkipScreen, true);
  assert.deepEqual(st.events[0].kinds, ['screen']);
  assert.equal(st.events[0].first, 60);
  assert.equal(st.events[0].cause, 'its old picture stayed for a refresh');
  let mk = syncMark(watched(st), 1000 + 61 * T);
  assert.deepEqual([mk.dot, mk.skipTone, mk.skips, mk.screens, mk.ring], ['screen', 'screen', '1 skip', '1 the screen\'s', true]);
  mk = syncMark(watched(st), 1000 + 60 * T + 5000);              // (in the screen's blue for a second and a half, amber after)
  assert.deepEqual([mk.dot, mk.skipTone, mk.skips, mk.screens], ['warn', 'warn', '1 skip', '1 the screen\'s']);
  let title = syncTitle(watched(st));
  assert.match(title, /Sync: 1 skip in 119 frames at 60 Hz \(the last: the screen did not show a frame handed over in time; its old picture stayed for a refresh\)\. It is the screen's own: the page's picture was handed over in time, and the display kept its old one or left it out\./);
  assert.match(title, /The screen is watched too: a helper on this Mac looks at the middle of this picture on DELL U3219Q/);
  // (two squares of its own see less than the picture loses: the star stays)
  const squares = watched(st); squares.screen.picture = false;
  assert.match(syncTitle(squares), /^The asterisk .*counts the frames that this display \(DELL U3219Q\) did not show.*a browser can lose pictures that they keep/s);
  assert.equal((title.match(/\d+ skips?\b/g) || []).length, 1);        // (one count of skips in the note, the one on the face)
  // a frame the window server left out, a second later: a second skip, the screen's own too
  assert.equal(mon.screen(due(110), 1, 'lost'), true);
  st = mon.stats();
  assert.deepEqual([st.skips, st.screenSkips], [2, 2]);
  assert.equal(st.events[1].cause, 'a frame was left out on its way to the screen');
  assert.match(syncTitle(watched(st)), /Sync: 2 skips in .* All are the screen's own/);
  // the same refresh told twice (held, and a frame lost at it) is one skip
  assert.equal(mon.screen(due(111), 1, 'held'), true);
  st = mon.stats();
  assert.deepEqual([st.skips, st.screenSkips], [2, 2]);
  assert.equal(st.events[1].cause, 'a frame was left out on its way to the screen; its old picture stayed for a refresh');
  // nothing of the page was due on the screen then: at rest, long before, and at the start of a stretch
  assert.equal(mon.screen(a.t + 40 * T, 1, 'held'), false);
  assert.equal(mon.screen(500, 1, 'held'), false);
  assert.equal(mon.screen(due(1), 1, 'held'), false);
  assert.equal(mon.screen(0, 1, 'held'), false);
  assert.equal(createSyncMonitor().screen(due(3), 1, 'held'), false);
  assert.equal(mon.stats().skips, 2);
  // the page late for a frame and the screen failing one next to it are one skip, and the page's
  const m2 = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 100; i++, t += i === 80 ? 2 * T : T) m2.frame('pattern', t, 60, 1);      // (frame 80 comes a refresh late)
  assert.equal(m2.stats().skips, 1);
  assert.equal(m2.screen(1000 + 82 * T + T + 2.5 * T, 1, 'held'), true);
  st = m2.stats();
  assert.deepEqual([st.skips, st.screenSkips, st.lastSkipScreen], [1, 0, false]);
  assert.deepEqual(st.events[0].kinds, ['late', 'screen']);
  assert.equal(syncMark(watched(st), 0).screens, '');
  assert.equal(syncMark(watched(st), 1000 + 84 * T).dot, 'bad');
  // and the other way round: the screen's skip first, the page late just after it
  const m3 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i <= 62; i++, t += T) m3.frame('pattern', t, 60, 1);
  assert.equal(m3.screen(due(60), 1, 'lost'), true);
  assert.deepEqual([m3.stats().skips, m3.stats().screenSkips, m3.stats().lastSkipScreen], [1, 1, true]);
  m3.frame('pattern', t + T, 60, 1);                              // (frame 63 comes a refresh late)
  st = m3.stats();
  assert.deepEqual([st.skips, st.screenSkips, st.lastSkipScreen], [1, 0, false]);
  assert.deepEqual(st.events[0].kinds, ['screen', 'late']);
  assert.doesNotMatch(st.events[0].cause, /left out/);
  // a share: four skips, two of them the screen's (its old picture stayed for two refreshes: two pictures were not shown)
  const m4 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 200; i++, t += (i === 50 || i === 120) ? 2 * T : T) m4.frame('pattern', t, 60, 1);
  assert.equal(m4.screen(1000 + 90 * T + T + 2.5 * T, 2, 'held'), true);
  st = m4.stats();
  assert.deepEqual([st.skips, st.screenSkips], [4, 2]);
  assert.deepEqual(st.events.map((e) => [e.cause.slice(0, 15), e.n]), [['the frame clock', 1], ['the frame clock', 1], ['its old picture', 2]]);
  assert.equal(st.events[2].cause, 'its old picture stayed for 2 refreshes');
  assert.equal(syncMark(watched(st), 0).screens, '2 the screen\'s');
  assert.match(syncTitle(watched(st)), /Sync: 4 skips in .* 2 of them are the screen's own/);
  m4.reset();
  assert.deepEqual([m4.stats().skips, m4.stats().screenSkips, m4.stats().lastSkipScreen], [0, 0, false]);
  // what the note says of the screen when it is not watched
  assert.match(syncTitle(mon.stats()), /still not shown cannot be seen from a page \(on a Mac a helper can count those: sync=screen\)/);
  assert.match(syncTitle(watched(mon.stats(), 'absent')), /asked for \(sync=screen\) and no helper answers on this computer \(on a Mac: node tools\/frame-truth\/present-live\.mjs\)/);
  assert.match(syncTitle(watched(mon.stats(), 'blind')), /the helper answers, and its squares on DELL U3219Q are not being shown/);
  assert.match(syncTitle({ ...mon.stats(), screen: { asked: true, state: 'blind', display: null } }), /the helper answers, and it watches no display that this window is on/);
});

test('a run of late frames goes on counting, and an entry of the log names its worst handover once', () => {
  // every frame 25 ms after the last on a 60 Hz screen (the Weave on his phone, 4 Dec 2026: 40 frames a second, and
  // the mark said "2 skips"): 40 where 60 are due is twenty skips in a second, one for every two of these frames, for as
  // long as it lasts ("It's showing 53 frames per second, but nothing is skipping, so I think the telemetry is wrong",
  // his note of Fri 11 Dec 2026, 22:04; until then it was one for every five)
  const mon = createSyncMonitor();
  const a = run(mon, 1000, 20);
  run(mon, a.t + 1.5 * T, 100, { step: 1.5 * T });
  let st = mon.stats();
  assert.equal(st.skips, 50, JSON.stringify(st.events.slice(0, 3)));
  assert.equal(mon.runStats().skips, 20);
  assert.ok(st.events.every((e) => e.last - e.first <= 4 && e.refreshes <= 5), JSON.stringify(st.events[0]));
  // and one hiccup is still one entry: the frame clock late, the handover late, and the frame after it late again. The
  // screen kept an old picture at two refreshes in it (at frame 40's, and at the one before frame 41's picture): two skips
  const m2 = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 80; i++) {
    if (i > 0) m2.handed(t, i === 40 ? 21 : i === 41 ? 7.5 : i === 42 ? 6.1 : 0.5);
    m2.frame('pattern', t, 60, 1);
    t += i === 40 ? 2 * T : T;
  }
  st = m2.stats();
  assert.equal(st.events.length, 1, JSON.stringify(st.events));
  assert.equal(st.skips, 2);
  assert.equal(st.events[0].cause, 'handed over 21.0 ms after the frame\'s time');      // (the worst of the three, once)
  assert.equal(st.events[0].handedMs, 21);
  assert.deepEqual([st.events[0].first, st.events[0].last, st.events[0].n], [39, 41, 2]);
  // two pictures left out are two skips, however near each other; five frames apart they are two runs, four apart one
  for (const [gap, want] of [[5, 2], [4, 1], [1, 1]]) {
    const m = createSyncMonitor();
    let u = 1000;
    for (let i = 0; i < 80; i++) { m.frame('pattern', u, 60, 1); u += i === 40 || i === 40 + gap ? 2 * T : T; }
    assert.equal(m.stats().skips, 2, `late frames ${gap} apart`);
    assert.equal(m.runStats().skips, want, `runs of late frames ${gap} apart`);
  }
});

test('a frame in which the page had nothing to draw is not a late frame', () => {
  // a slider between two steps, a hand that holds still for a frame: the page's loop runs, draws nothing, and says so
  const mon = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 200; i++, t += T) {
    if (i > 20 && i % 2 === 1) mon.idle(t);            // (from frame 20 on, every second frame has nothing to draw)
    else mon.frame('pattern', t, 60, 1);
  }
  assert.equal(mon.stats().skips, 0, JSON.stringify(mon.stats().events));
  // without the page's word the same frames are 33 ms apart, and late
  const bare = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 200; i++, t += T) if (!(i > 20 && i % 2 === 1)) bare.frame('pattern', t, 60, 1);
  assert.ok(bare.stats().skips > 10);
  // two frames of nothing, then a frame clock that comes a refresh late: that is counted
  const m2 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 40; i++, t += T) m2.frame('pattern', t, 60, 1);
  m2.idle(t); m2.idle(t + T);
  m2.frame('pattern', t + 2 * T, 60, 1);
  assert.equal(m2.stats().skips, 0);
  m2.idle(t + 3 * T);
  m2.frame('pattern', t + 5 * T, 60, 1);               // (the clock was last seen at t + 3T: this frame is one refresh late)
  assert.equal(m2.stats().skips, 1);
  assert.equal(m2.stats().events[0].refreshes, 1);
  // more than three frames of nothing: the next frame begins a new stretch (its first frames are not judged)
  const m3 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 40; i++, t += T) m3.frame('pattern', t, 60, 1);
  for (let k = 0; k < 6; k++, t += T) m3.idle(t);
  const before = m3.stats().frames;
  m3.frame('pattern', t, 60, 1);
  m3.frame('pattern', t + 3 * T, 60, 1);               // (late, in the first frames of the new stretch)
  assert.equal(m3.stats().frames, before + 1);
  assert.equal(m3.stats().skips, 0);
  // at rest the word is let go, and two streams in one frame, one of them with nothing to draw, are one frame on time
  const m4 = createSyncMonitor();
  m4.idle(500);
  t = 1000;
  for (let i = 0; i < 60; i++, t += T) { m4.idle(t); m4.frame('pattern', t, 60, 1); }
  assert.equal(m4.stats().skips, 0);
  assert.equal(m4.stats().frames, 59);
});

test('where the browser\'s times are trusted they are the count: a picture late on the screen, or never on it', () => {
  // Chrome on Android (his Pixel 9, 4 Dec 2026): the page is asked for 60 frames a second on a 120 Hz panel, a picture
  // is on the screen about 70 ms after its frame, and the browser gives that time in steps of 4 ms
  const P = 1000 / 120, up4 = (x) => 4 * Math.ceil(x / 4);
  const play = (mon, n, late = () => 0, { hand = () => 0.8, t0 = 1000, idleAt = () => false } = {}) => {
    const times = [];
    let t = t0;
    for (let i = 0; i < n; i++, t += T) {
      if (i > 0 && times.length) mon.handed(t, hand(i - 1));          // (the picture of the frame before is handed over in this one)
      if (idleAt(i)) { mon.idle(t); continue; }
      const s = mon.frame('pattern', t, 60, 1);
      times.push([s, t, late(i)]);
      // (its time on the screen comes back some frames later)
      const back = times.length - 6;
      if (back >= 0 && times[back][2] !== null) mon.presented(times[back][0], up4(times[back][1] + 70 + times[back][2]));
    }
    for (const [s, at, l] of times.slice(-5)) if (l !== null) mon.presented(s, up4(at + 70 + l));
    return t;
  };
  // every picture in time: no skip, whatever the 4 ms steps make of the times
  let mon = createSyncMonitor({ trust: true });
  play(mon, 600);
  let st = mon.stats();
  assert.deepEqual([st.skips, st.by, st.trust, st.browser.counted, st.browser.reports, st.pageLate.frames], [0, 'shown', true, true, 0, 0]);
  assert.equal(syncMark(st, 0).solid, true);
  assert.match(syncTitle(st), /none skipped\. One skip is one picture left out, and the rate is 60 less those of the last second\. This browser says when each picture reached the screen, and here that is the count: a skip is a picture that came more than 5 ms later than its frame allows, or one that never reached the screen\.$/);
  // one picture a refresh of the panel late (8.3 ms), the page in time: a skip, late on the way to the screen
  mon = createSyncMonitor({ trust: true });
  play(mon, 300, (i) => (i >= 100 && i < 102 ? P : 0));          // (pictures 100 and 101 come 8.3 ms late: 100 stood behind, 102 is back on the beat)
  st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.deepEqual(st.events[0].kinds, ['held']);
  assert.equal(st.events[0].first, 100);
  assert.equal(st.inTimeSkips, 1);
  assert.equal(st.screenSkips, 0);
  assert.match(st.events[0].cause, /^\d+ ms late, the page handed it over in time, 0\.8 ms after the frame's time$/);
  assert.ok(st.events[0].shownMs > 5 && st.events[0].shownMs < 13);
  let title = syncTitle(st);
  assert.match(title, /Sync: 1 skip in 299 frames at 60 Hz \(the last: the picture came late to the screen; \d+ ms late, the page handed it over in time/);
  assert.match(title, /Its picture was handed over by the page in time, and late on the way to the screen\./);
  assert.equal((title.match(/\d+ skips?\b/g) || []).length, 1);
  assert.deepEqual([syncMark(st, 0).skips, syncMark(st, 0).screens], ['1 skip', '']);
  // the page late with a picture, and the picture late on the screen: one skip, and it says both
  mon = createSyncMonitor({ trust: true });
  play(mon, 300, (i) => (i === 150 ? P : 0), { hand: (i) => (i === 150 ? 12.3 : 0.8) });
  st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.deepEqual(st.events[0].kinds.slice().sort(), ['held', 'late']);
  assert.match(st.events[0].cause, /^\d+ ms late, handed over 12\.3 ms after the frame's time$/);
  assert.deepEqual([st.inTimeSkips, st.pageLate.frames], [0, 0]);
  // the page late with a picture that still came in time: beside the count, and said so
  mon = createSyncMonitor({ trust: true });
  play(mon, 300, () => 0, { hand: (i) => (i === 150 ? 6.2 : 0.8) });
  st = mon.stats();
  assert.deepEqual([st.skips, st.pageLate.frames], [0, 1], JSON.stringify(st.pageLate));
  assert.equal(st.pageLate.events[0].first, 150);
  assert.match(syncTitle(st), /none skipped\..*The page was late for 1 more frame whose picture still came in time: not counted\./);
  assert.equal(syncMark(st, 0).dot, 'ok');
  // a picture that never reached the screen: the one after it came at the same refresh
  mon = createSyncMonitor({ trust: true });
  play(mon, 300, (i) => (i === 120 ? T : 0));                    // (picture 120 is given the time of 121)
  st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.deepEqual(st.events[0].kinds.slice().sort(), ['held', 'lost']);
  assert.match(syncTitle(st), /a picture never reached the screen/);
  // every picture standing 25 ms where 16.7 is the beat: the count goes on rising, a skip for every two frames
  mon = createSyncMonitor({ trust: true });
  { let t = 1000; const q = []; for (let i = 0; i < 220; i++) { const s = mon.frame('pattern', t, 60, 1); q.push([s, t]); if (q.length > 5) { const [ps, pt] = q[q.length - 6]; mon.presented(ps, up4(pt + 70)); } t += i < 20 ? T : 1.5 * T; } }
  st = mon.stats();
  assert.ok(st.skips >= 95 && st.skips <= 100, `skips ${st.skips}`);
  assert.equal(st.fpsLine, 40);                                  // (and the rate of the line says the same: twenty a second are missing)
  // a frame or two in which the page had nothing to draw: its pictures stand longer, and that is no skip
  mon = createSyncMonitor({ trust: true });
  play(mon, 400, () => 0, { idleAt: (i) => i > 30 && (i % 7 === 3 || i % 11 === 5) });
  assert.equal(mon.stats().skips, 0, JSON.stringify(mon.stats().events));
  // a picture with no time of its own is passed over: the one after it is measured from the one before
  mon = createSyncMonitor({ trust: true });
  play(mon, 300, (i) => (i === 100 ? null : i === 200 ? null : i === 201 ? P : 0));
  st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.equal(st.events[0].first, 201);
  // the times stop coming (the mark is not painted any more): the page's own lateness is the count again, and what
  // waited for a time is counted after all
  mon = createSyncMonitor({ trust: true });
  { let t = 1000;
    for (let i = 0; i < 400; i++, t += T) {
      if (i > 0) mon.handed(t, i === 191 || i === 300 ? 9 : 0.8);
      const s = mon.frame('pattern', t, 60, 1);
      if (i < 180) mon.presented(s, up4(t + 70));
    }
  }
  st = mon.stats();
  assert.deepEqual([st.skips, st.by, st.pageLate.frames], [2, 'handover', 0], JSON.stringify(st.events));
  assert.deepEqual(st.events.map((e) => e.first), [190, 299]);      // (the first waited for a time, and was counted once none had come for forty frames; the second at once)
  // not trusted: the same late picture is a report beside the count, as before
  mon = createSyncMonitor();
  play(mon, 300, (i) => (i >= 100 && i < 102 ? P : 0));
  st = mon.stats();
  assert.deepEqual([st.skips, st.browser.reports, st.pageLate, st.inTimeSkips], [0, 1, null, 0]);
  mon.setTrust(true);
  mon.reset();
  play(mon, 300, (i) => (i >= 100 && i < 102 ? P : 0), { t0: 9000 });
  assert.equal(mon.stats().skips, 1);
});

test('a frame clock that comes sooner than the pacer says: each picture is held against its own frame', () => {
  // Chrome on his Pixel 9 (4 Dec 2026) runs the page's frame clock at 60 Hz and, while a finger is down, at the
  // panel's 120, in spells the pacer has not caught up with: frames 8.3 and 16.7 ms apart, each picture on the screen
  // as long after its frame as the last. There is no skip in that; a picture a refresh of the panel late is one.
  const P = 1000 / 120, up4 = (x) => 4 * Math.ceil(x / 4);
  const drive = (late = () => 0, trust = true) => {
    const mon = createSyncMonitor({ trust });
    const q = [];
    let t = 1000;
    for (let i = 0; i < 400; i++) {
      const s = mon.frame('pattern', t, 60, 1);
      q.push([s, t + 70 + late(i)]);
      if (q.length > 6) { const [ps, at] = q[q.length - 7]; mon.presented(ps, up4(at)); }
      // (60 Hz for a while, then spells of 120: 2 1 1 2 1 1 1 refreshes of the panel between frames, over and over)
      t += i < 60 ? 2 * P : (i % 7 === 0 || i % 7 === 3 ? 2 * P : P);
    }
    for (const [ps, at] of q.slice(-6)) mon.presented(ps, up4(at));
    return mon;
  };
  let mon = drive();
  assert.equal(mon.stats().skips, 0, JSON.stringify(mon.stats().events));
  assert.equal(mon.stats().pageLate.frames, 0);
  // picture 203 follows its frame by 8.3 ms and comes 16.7 ms after the one before: a refresh of the panel late
  mon = drive((i) => (i === 203 ? P : 0));
  let st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.deepEqual([st.events[0].first, st.events[0].kinds], [203, ['held']]);
  // the frames as a tool reads them: number, frame time, due after the one before, the browser's time, handed over
  const tr = mon.trace(201);
  assert.deepEqual(tr.slice(0, 3).map((r) => r[0]), [202, 203, 204]);
  assert.ok(Math.abs(tr[1][2] - P) < 1e-6 && Math.abs(tr[2][2] - 2 * P) < 1e-6, JSON.stringify(tr.slice(0, 3)));
  assert.ok(tr[1][3] - tr[0][3] >= 16 && tr[2][3] - tr[1][3] <= 12);
  assert.equal(tr[1][4], -1);
  assert.equal(mon.trace().length, 400);
  assert.equal(mon.trace(399).length, 0);
  // at a steady 60 the rule is what it was: a picture 8.3 ms late is a skip, one in step with a late frame clock too
  mon = drive((i) => (i === 30 ? P : 0));
  assert.equal(mon.stats().skips, 1);
  assert.equal(mon.stats().events[0].first, 30);
});

test('where the browser\'s times are the count, a lateness of the page waits for them from the first frames of a stretch', () => {
  // On his Pixel 9 (4 Dec 2026): Play began, the page was 6.0 ms late with the pictures of frames 5 to 7, and the
  // browser's first time for a picture of that stretch had not yet come (a time arrives some frames after its frame).
  // The lateness was counted at once, and the times then said those pictures were in time.
  const T = 1000 / 60, up4 = (x) => 4 * Math.ceil(x / 4);
  // times: 'in time' (each picture 70 ms after its frame), 'late' (the picture of frame 5 half a frame later: a
  // refresh of a 120 Hz panel), or none
  const drive = (times, frames = 30) => {
    const mon = createSyncMonitor({ trust: true });
    const q = [];
    let t = 1000;
    for (let i = 0; i < frames; i++) {
      const s = mon.frame('pattern', t, 60, 1);
      mon.handed(t + 0.01, i === 5 ? 6 : 0.5);
      q.push([s, t + 70 + (times === 'late' && i === 5 ? T / 2 : 0)]);
      if (times && q.length > 8) { const [ps, at] = q[q.length - 9]; mon.presented(ps, up4(at)); }       // (the time comes eight frames after)
      t += T;
    }
    return mon;
  };
  // the pictures were in time: no skip, and the lateness stands beside the count
  let st = drive('in time').stats();
  assert.equal(st.skips, 0, JSON.stringify(st.events));
  assert.equal(st.by, 'shown');
  assert.equal(st.pageLate.frames, 1);
  assert.deepEqual(st.pageLate.events[0].kinds, ['late']);
  // the picture of that frame came late: one skip, which has both witnesses and says how late the page was
  st = drive('late').stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.deepEqual(st.events[0].kinds.slice().sort(), ['held', 'late']);
  assert.match(st.events[0].cause, /^\d+ ms late, handed over 6\.0 ms after the frame's time/);
  assert.equal(st.pageLate.frames, 0);
  // no time ever comes (a browser that is asked and does not answer): the lateness is counted after all, once the
  // stretch is old enough to know, and from then on at once
  let mon = drive(null, 30);
  assert.equal(mon.stats().skips, 0);
  mon = drive(null, 60);
  st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.deepEqual(st.events[0].kinds, ['late']);
  assert.equal(st.by, 'handover');
  let t = 1000 + 60 * T;
  mon.frame('pattern', t, 60, 1);
  assert.equal(mon.handed(t + 0.01, 7), true);
  assert.equal(mon.stats().skips, 2);
});

test('the end-of-frame clock reads the time first, then runs what was put off', async () => {
  const seen = [];
  // (as long as it takes, up to two seconds: on a machine that is busy 20 ms were not always enough, and the run of
  // Sat 5 Dec 2026 on the mini, with another session's work beside it, found nothing there yet)
  const until = async (n) => { for (let i = 0; i < 200 && seen.length < n; i++) await new Promise((r) => setTimeout(r, 10)); };
  const clock = createFrameEndClock((n, at) => seen.push(['ended', n, at > 0]));
  clock.arm(7);
  clock.after(() => seen.push(['after']));
  await until(2);
  assert.deepEqual(seen, [['ended', 7, true], ['after']]);
  clock.after(() => seen.push(['alone']));           // (with no frame armed, what is put off still runs)
  await until(3);
  await new Promise((r) => setTimeout(r, 20));       // (and nothing more comes after it)
  assert.deepEqual(seen[2], ['alone']);
  assert.equal(seen.length, 3);
  clock.close();
});

// The Hertz in the line (his ask of Fri 4 Dec 2026, evening: "that indicator should also have a Hertz representing the
// underlying screen. Which would be 120 in some situations. But I still aim to keep frames per second at 60").
/** n more beats of the frame clock, `step` ms apart, after time t; returns the time of the last. */
const beats = (mon, t, n, step) => { for (let i = 0; i < n; i++) { t += step; mon.clock(t); } return t; };

test('the screen\'s rate is the beat of the frame clock: known after sixteen intervals, and kept through a reset', () => {
  const m = createSyncMonitor();
  assert.equal(m.clockHz(), 0, 'not measured before the clock has come');
  assert.equal(m.clock(1000), false);
  let t = beats(m, 1000, 15, T);
  assert.equal(m.clockHz(), 0, 'fifteen intervals are too few');
  assert.equal(m.clock(t += T), true, 'the sixteenth gives the rate, and says that it changed');
  assert.equal(m.clockHz(), 60);
  assert.equal(m.stats().clockHz, 60);
  assert.equal(m.clock(t += T), false);
  m.reset();
  assert.equal(m.clockHz(), 60, 'a reset of the count does not forget the screen');
  const m2 = createSyncMonitor();
  m2.clock(1000); beats(m2, 1000, 16, T / 2);
  assert.equal(m2.clockHz(), 120);
  for (const [hz, want] of [[59.94, 60], [119.88, 120], [143.86, 144], [165, 165], [90, 90], [75, 75], [72, 72], [50, 50], [30, 30], [85, 85], [240, 240]]) {
    const k = createSyncMonitor();
    k.clock(500); beats(k, 500, 24, 1000 / hz);
    assert.equal(k.clockHz(), want, `${hz} Hz`);
  }
});

test('the beat is read from the short intervals: frames the page was late for, or was not called in, do not slow the screen down', () => {
  // a 60 Hz clock, and the page late for every other frame: 16.7 and 33.3 ms in turn
  const m = createSyncMonitor();
  let t = 1000; m.clock(t);
  for (let i = 0; i < 90; i++) { t += i % 2 ? T : 2 * T; m.clock(t); }
  assert.equal(m.clockHz(), 60);
  // most frames missed: one interval in five is a single beat
  const m2 = createSyncMonitor();
  t = 1000; m2.clock(t);
  for (let i = 0; i < 120; i++) { t += i % 5 ? 3 * T : T; m2.clock(t); }
  assert.equal(m2.clockHz(), 60);
  // a 120 Hz clock that comes 8.3 and 16.7 ms apart in no order (Chrome on Android under a touch put in by a tool)
  const m3 = createSyncMonitor();
  t = 1000; m3.clock(t);
  for (let i = 0; i < 120; i++) { t += (i * 7) % 3 === 0 ? T : T / 2; m3.clock(t); }
  assert.equal(m3.clockHz(), 120);
  // a 60 Hz clock with a stray short interval now and then (4 in 683 under Play on his Pixel 9) stays 60
  const m4 = createSyncMonitor();
  t = 1000; m4.clock(t);
  for (let i = 0; i < 400; i++) { if (i % 30 === 7) { t += T / 2; m4.clock(t); t += T / 2; m4.clock(t); } else { t += T; m4.clock(t); } assert.ok(m4.clockHz() === 0 || m4.clockHz() === 60, `at beat ${i}: ${m4.clockHz()}`); }
  assert.equal(m4.clockHz(), 60);
});

test('a faster clock confirms 60 -> 120 Hz within 5 clean beats, a slower one within a second; jitter & short bursts stay 60 Hz', () => {
  const m = createSyncMonitor();
  m.clock(1000);
  let t = beats(m, 1000, 60, T);
  assert.equal(m.clockHz(), 60);
  t = beats(m, t, 4, T / 2);
  assert.equal(m.clockHz(), 60, 'four fast beats are not yet enough');
  t = beats(m, t, 1, T / 2);
  assert.equal(m.clockHz(), 120, 'fifth clean < 10.5 ms beat confirms 60 -> 120 Hz immediately');
  // Continue at 120 Hz briefly, ensuring hold window does not flip back down to 60 Hz
  for (let i = 0; i < 12; i++) {
    t += T / 2;
    m.clock(t);
    assert.equal(m.clockHz(), 120, `must remain 120 Hz during ramp beat ${i}`);
  }
  t = beats(m, t, 48, T / 2);
  t = beats(m, t, 40, T);
  assert.equal(m.clockHz(), 120, 'forty slow beats later the fast ones are still in mind');
  t = beats(m, t, 20, T);
  assert.equal(m.clockHz(), 60, 'after sixty the clock is a 60 Hz one again');

  // Brief 4-beat burst or split ticks (< 6.5 ms) on 60 Hz must NOT flip to 120 Hz
  const j = createSyncMonitor();
  j.clock(1000);
  let tj = beats(j, 1000, 30, T);
  assert.equal(j.clockHz(), 60);
  tj = beats(j, tj, 4, T / 2);
  assert.equal(j.clockHz(), 60);

  const sp = createSyncMonitor();
  sp.clock(1000);
  let tsp = beats(sp, 1000, 40, T);
  assert.equal(sp.clockHz(), 60);
  tsp = beats(sp, tsp, 6, 4.2); // split ticks < 6.5 ms
  assert.equal(sp.clockHz(), 60, 'split-tick noise < 6.5 ms must not trigger fast 60 -> 120 Hz step-up');

  // a rest: the clock stops for two seconds between two short stretches
  const r = createSyncMonitor();
  r.clock(1000); t = beats(r, 1000, 8, T);
  assert.equal(r.clockHz(), 0);
  t += 2000; r.clock(t); t = beats(r, t, 8, T);
  assert.equal(r.clockHz(), 60, 'sixteen intervals over the two stretches, and the rest not among them');
});

test('times in whole milliseconds, the same frame told twice and a burst of the browser\'s are taken as they are meant', () => {
  const m = createSyncMonitor();
  for (let i = 0; i <= 40; i++) m.clock(Math.round(2000 + i * T));          // 16 and 17 ms
  assert.equal(m.clockHz(), 60);
  const m2 = createSyncMonitor();
  for (let i = 0; i <= 40; i++) m2.clock(Math.round(2000 + i * T / 2));     // 8 and 9 ms
  assert.equal(m2.clockHz(), 120);
  const m3 = createSyncMonitor();
  let t = 3000;
  for (let i = 0; i <= 40; i++, t += T) { m3.clock(t); m3.clock(t); m3.clock(t + 2); }      // (two loops in one frame; a callback 2 ms on)
  assert.equal(m3.clockHz(), 60);
  assert.equal(m3.clock(0), false); assert.equal(m3.clock(NaN), false);
});

test('the note says what the Hertz is, how the page draws on it, and what a phone hides', () => {
  assert.equal(screenRateNote(60), 'The screen: 60 Hz, by the beat of the browser\'s frame clock.');
  assert.equal(screenRateNote(120, { paceHz: 120, every: 2 }), 'The screen: 120 Hz, by the beat of the browser\'s frame clock; the page draws every second refresh, 60 frames a second.');
  assert.equal(screenRateNote(120, { paceHz: 60, every: 1 }), 'The screen: 120 Hz, by the beat of the browser\'s frame clock; the page paces itself by 60 Hz just now.');
  assert.equal(screenRateNote(0), screenRateNote(60));
  const ph = screenRateNote(60, { phone: true });
  assert.ok(ph.startsWith(screenRateNote(60)) && /On a phone the browser may run that clock slower than the panel refreshes/.test(ph) && /a page cannot see the panel itself\.$/.test(ph), ph);
});

test('120 Hz clocks with WebKit/iPadOS phase jitter, catch-up pairs, alternating skew, or split-tick bursts never report > 120 Hz', () => {
  const P120 = 1000 / 120;

  // 1. Symmetric ±1.8 ms WebKit timestamp jitter around 8.333 ms (used to left-tail-truncate to ~128–132 Hz)
  {
    const m = createSyncMonitor();
    let t = 1000;
    m.clock(t);
    for (let i = 1; i <= 200; i++) {
      // Deterministic pseudo-jitter in [-1.8, +1.8] ms applied to nominal timestamps
      const jitter = 1.8 * Math.sin(i * 1.6180339) * Math.cos(i * 0.73205);
      m.clock(1000 + i * P120 + jitter);
      assert.ok(m.clockHz() <= 120, `symmetric jitter beat ${i} reported ${m.clockHz()} Hz`);
    }
    assert.equal(m.clockHz(), 120);
  }

  // 2. Periodic late callback (+2.5 ms) + catch-up (-2.5 ms) every 5th frame (10.83 / 5.83 ms; used to jump to 165–171 Hz!)
  {
    const m = createSyncMonitor();
    let t = 1000;
    m.clock(t);
    for (let i = 1; i <= 180; i++) {
      const mod = i % 5;
      t += mod === 1 ? P120 + 2.5 : mod === 2 ? P120 - 2.5 : P120;
      m.clock(t);
      assert.ok(m.clockHz() <= 120, `catch-up pair beat ${i} reported ${m.clockHz()} Hz`);
    }
    assert.equal(m.clockHz(), 120);
  }

  // 3. Severe alternating early/late jitter (5.0 ms, 11.67 ms repeating; pair mean = 8.333 ms = 120 Hz)
  {
    const m = createSyncMonitor();
    let t = 1000;
    m.clock(t);
    for (let i = 1; i <= 120; i++) {
      t += i % 2 ? 5.0 : (2 * P120 - 5.0);
      m.clock(t);
      assert.ok(m.clockHz() <= 120, `alternating jitter beat ${i} reported ${m.clockHz()} Hz`);
    }
    assert.equal(m.clockHz(), 120);
  }

  // 4. Short burst of 12 split ticks (~4.17 ms) amid a 120 Hz stream must not jump to 240 Hz
  {
    const m = createSyncMonitor();
    let t = 1000;
    m.clock(t);
    t = beats(m, t, 40, P120);
    assert.equal(m.clockHz(), 120);
    t = beats(m, t, 12, P120 / 2);
    assert.equal(m.clockHz(), 120, 'brief split-tick burst should not jump above 120 Hz');
    t = beats(m, t, 40, P120);
    assert.equal(m.clockHz(), 120);
  }

  // 5. Desktop 144 Hz / 165 Hz / 240 Hz (steady and with 1-in-5 dropped frames) still report accurately
  for (const hz of [144, 165, 240]) {
    const step = 1000 / hz;
    const m = createSyncMonitor();
    let t = 1000;
    m.clock(t);
    for (let i = 1; i <= 90; i++) {
      t += i % 5 === 0 ? 2 * step : step;
      m.clock(t);
    }
    assert.equal(m.clockHz(), hz, `desktop ${hz} Hz with occasional drops`);
  }
});

test('defaultMaxClockHz caps iOS/iPadOS (including desktop-mode iPad Chrome) at 120 Hz while leaving desktop/Android uncapped', () => {
  assert.equal(defaultMaxClockHz({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/131.0', maxTouchPoints: 5 }), 120);
  assert.equal(defaultMaxClockHz({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Safari/604.1', maxTouchPoints: 5 }), 120);
  assert.equal(defaultMaxClockHz({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 }), 120);
  assert.equal(defaultMaxClockHz({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0', maxTouchPoints: 0 }), Infinity);
  assert.equal(defaultMaxClockHz({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro XL) AppleWebKit/537.36 Chrome/131.0', maxTouchPoints: 5 }), Infinity);

  const m = createSyncMonitor({ maxClockHz: 120 });
  let t = 1000;
  m.clock(t);
  beats(m, t, 40, 1000 / 240);
  assert.equal(m.clockHz(), 120);
});

test('frame-clock.js deduplicates sub-frame CSS/rAF collisions and hands off cleanly on first tap without >120 Hz ticks or stranded callbacks', () => {
  const src = fs.readFileSync(new URL('../src/frame-clock.js', import.meta.url), 'utf8');
  let wall = 1000;
  let timelineNow = 1000;
  let rafId = 1;
  const nativeQueue = new Map();
  const listeners = new Map();
  const fakeAnim = { playState: 'paused', play() { this.playState = 'running'; }, pause() { this.playState = 'paused'; } };
  const fakeEl = {
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); },
    getAnimations() { return [fakeAnim]; },
  };
  const fakeHost = {
    isConnected: false,
    style: { setProperty() {} },
    setAttribute() {},
    attachShadow() { return { appendChild() {} }; },
  };
  const ua = { hasBeenActive: false };
  const win = {
    parent: { get location() { throw new Error('cross-origin'); } },
    navigator: { vendor: 'Apple Computer, Inc.', userActivation: ua },
    performance: { now: () => wall },
    AnimationEvent: function AnimationEvent() {},
    requestAnimationFrame(cb) { const id = rafId++; nativeQueue.set(id, cb); return id; },
    cancelAnimationFrame(id) { nativeQueue.delete(id); },
    Element: { prototype: { attachShadow() {}, getAnimations() {} } },
    document: {
      timeline: { get currentTime() { return timelineNow; } },
      documentElement: { appendChild(h) { h.isConnected = true; } },
      querySelector() { return null; },
      createElement(tag) { return tag === 'ss-frame-clock' ? fakeHost : tag === 'i' ? fakeEl : { textContent: '' }; },
    },
  };
  win.window = win;
  vm.runInNewContext(src, win);
  assert.equal(win.__ssFrameClock.mode, 'relay');

  const fireClock = (t, type = 'animationiteration') => {
    timelineNow = t;
    wall = t;
    for (const fn of listeners.get(type) || []) fn();
  };
  const fireNativeRaf = (t) => {
    wall = t;
    const batch = Array.from(nativeQueue.entries());
    nativeQueue.clear();
    for (const [, cb] of batch) cb(t);
  };

  const times = [];
  const mon = createSyncMonitor();
  const loop = (t) => {
    times.push(t);
    mon.clock(t);
    win.requestAnimationFrame(loop);
  };
  win.requestAnimationFrame(loop);

  // Simulate 40 beats at 120 Hz where animationstart/iteration + throttled native rAF collide 1–3 ms after CSS ticks
  const P = 1000 / 120;
  for (let i = 0; i < 40; i++) {
    const t = 1000 + i * P;
    fireClock(t, i === 0 ? 'animationstart' : 'animationiteration');
    fireClock(t + 1.2, 'animationiteration'); // sub-frame duplicate must be ignored
    if (i % 2 === 0) fireNativeRaf(t + 2.4);  // colliding native rAF 2.4 ms later must be ignored
  }
  assert.equal(times.length, 40, 'every beat fires exactly once');
  assert.equal(mon.clockHz(), 120);

  // First tap happens right after beat 39, and native rAF fires 2.0 ms later (within MIN_GAP):
  // must NOT double-fire AND must NOT strand queued loop callback!
  const lastT = times[times.length - 1];
  ua.hasBeenActive = true;
  fireNativeRaf(lastT + 2.0);
  assert.equal(times.length, 40, 'colliding handoff rAF within MIN_GAP is suppressed');
  assert.equal(win.__ssFrameClock.mode, 'native');

  // Next real native vsync (+8.33 ms) must drain the queued loop and keep running natively
  fireNativeRaf(lastT + P);
  assert.equal(times.length, 41, 'queued callback was not stranded across handoff');
  for (let i = 2; i <= 25; i++) fireNativeRaf(lastT + i * P);
  assert.equal(times.length, 65);
  assert.equal(mon.clockHz(), 120);
  for (let i = 1; i < times.length; i++) {
    assert.ok(times[i] - times[i - 1] >= 3.5, `sub-frame gap ${(times[i] - times[i - 1]).toFixed(2)} ms at idx ${i}`);
  }
});

test('rgbaOverGroundToLin matches 2D sRGB compositing to <= 1/255 in both light and dark modes', () => {
  const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const linToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  const cases = [
    { name: 'light generator', fg: [34 / 255, 34 / 255, 42 / 255, 0.5], bg: [243 / 255, 250 / 255, 248 / 255] },
    { name: 'dark generator', fg: [232 / 255, 232 / 255, 238 / 255, 0.5], bg: [23 / 255, 34 / 255, 32 / 255] },
    { name: 'light mirror', fg: [70 / 255, 84 / 255, 104 / 255, 0.75], bg: [243 / 255, 250 / 255, 248 / 255] },
    { name: 'dark mirror', fg: [210 / 255, 222 / 255, 232 / 255, 0.8], bg: [23 / 255, 34 / 255, 32 / 255] },
  ];
  for (const { name, fg, bg } of cases) {
    const bgLin = bg.map(srgbToLin);
    const adj = rgbaOverGroundToLin(fg, bg, bgLin);
    assert.ok(adj[3] > 0 && adj[3] <= 1, `${name} alpha in (0,1]`);
    for (let ch = 0; ch < 3; ch++) {
      assert.ok(adj[ch] >= 0 && adj[ch] <= 1, `${name} ch${ch} in [0,1]`);
      const wantSrgb = Math.round((fg[3] * fg[ch] + (1 - fg[3]) * bg[ch]) * 255);
      const gotLin = adj[3] * adj[ch] + (1 - adj[3]) * bgLin[ch];
      const gotSrgb = Math.round(linToSrgb(gotLin) * 255);
      assert.ok(Math.abs(gotSrgb - wantSrgb) <= 1, `${name} ch${ch}: got ${gotSrgb} vs want ${wantSrgb}`);
    }
  }
});

test('stats().clockSkips & causes.clock count WebKit clock-gap skips even when by === handover and decrement if handedMs supersedes', () => {
  const T = 1000 / 60;
  const mon = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 6; i++) {
    t += T;
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 1.2, 1.2); // fast handover (< 2 ms) -> sets by='handover'
  }
  assert.equal(mon.stats().by, 'handover');
  assert.equal(mon.stats().clockSkips, 0);
  assert.equal(mon.stats().causes.clock, 0);

  // Two WebKit-style clock gaps (29 ms) with fast handover (< 2 ms)
  t += 29;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 1.1, 1.1);
  t += 10 * T;
  for (let i = 0; i < 6; i++) { t += T; mon.frame('pattern', t, 60, 1); mon.handed(t + 1.0, 1.0); }
  t += 31;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 1.3, 1.3);

  assert.equal(mon.stats().by, 'handover');
  assert.equal(mon.stats().skipRuns, 2);
  assert.equal(mon.stats().skips, 12);       // (the clock left eleven refreshes out between the two gaps: ten pictures more)
  assert.equal(mon.stats().clockSkips, 2);
  assert.equal(mon.stats().causes.clock, 2);

  // If a late handover (>= 6 ms) lands on the same skip within MERGE_FRAMES, it becomes a handover skip rather than clock-only
  t += T;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 8.0, 8.0);
  assert.equal(mon.stats().skipRuns, 2);
  assert.equal(mon.stats().clockSkips, 1);
  assert.equal(mon.stats().causes.clock, 1);

  mon.reset();
  assert.equal(mon.stats().clockSkips, 0);
  assert.equal(mon.stats().causes.clock, 0);
});

test('120 Hz 1 ms coarse-quantized timers allow 3.0 ms handovers without false skips while flagging >= 4.0 ms and preserving 60 Hz high-res 5.33 ms calibration', () => {
  // 1. iPad Safari 120 Hz: 1 ms integer-quantized timestamps (t and lateMs are integers).
  //    Healthy 3.0 ms handovers must yield 0 skips (2.67 + 1.0 = 3.67 ms limit), while 4.0 / 5.0 ms still skip.
  const P120 = 1000 / 120;
  {
    const mon = createSyncMonitor();
    for (let i = 0; i < 60; i++) {
      const t = Math.round(1000 + i * P120);
      if (i > 0) assert.equal(mon.handed(t, 3.0), false, `quantized 3.0 ms at frame ${i} must not skip`);
      mon.frame('pattern', t, 120, 1);
    }
    assert.equal(mon.stats().skips, 0);
    assert.equal(mon.stats().coarseTimerMs, 1.0);

    const tSkip = Math.round(1000 + 60 * P120);
    assert.equal(mon.handed(tSkip, 5.0), true, 'quantized 5.0 ms at 120 Hz must still skip');
    assert.equal(mon.stats().skips, 1);
  }

  // 2. 60 fps paced on 120 Hz (div = 2) with 1 ms quantized timers (T1.1):
  //    drawBeat = T * div = 16.67 ms -> limit = 0.32 * 16.67 + 1.0 = 6.33 ms:
  //    both 3.0 ms and 5.0 ms handovers pass cleanly, while 7.0 ms skips.
  {
    const mon = createSyncMonitor();
    for (let i = 0; i < 30; i++) {
      const t = Math.round(2000 + i * P120 * 2);
      if (i > 0) assert.equal(mon.handed(t - Math.round(P120), 5.0), false, `div=2 quantized 5.0 ms at frame ${i} must not skip`);
      mon.frame('pattern', t, 120, 2);
    }
    assert.equal(mon.stats().skips, 0);
    const tSkip = Math.round(2000 + 30 * P120 * 2);
    assert.equal(mon.handed(tSkip - Math.round(P120), 7.0), true, 'div=2 quantized 7.0 ms on 120 Hz div=2 must skip');
    assert.equal(mon.stats().skips, 1);
  }

  // 3. High-res 60 Hz (Chrome/Edge/Firefox): coarseTimerMs stays 0, so 4.2 ms passes and 5.5 ms skips!
  {
    const mon = createSyncMonitor();
    let t = 1000;
    for (let i = 0; i < 30; i++, t += T) {
      if (i > 0) assert.equal(mon.handed(t + 4.2, 4.2), false, `high-res 4.2 ms at frame ${i} must pass`);
      mon.frame('pattern', t, 60, 1);
    }
    assert.equal(mon.stats().skips, 0);
    assert.equal(mon.stats().coarseTimerMs, 0);
    assert.equal(mon.handed(t + 5.5, 5.5), true, 'high-res 5.5 ms at 60 Hz must still skip');
    assert.equal(mon.stats().skips, 1);
  }
});

test('noteGpuOverrun records desktop GPU spikes/sustained overruns and stays silent on trusted SurfaceFlinger', () => {
  const mon = createSyncMonitor();
  let t = 1000;
  // Warm past GRACE_FRAMES (3 frames)
  for (let i = 0; i < 6; i++, t += T) {
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 0.5, 0.5);
  }
  // Single modest overrun (1.2x budget) on frame 5 does not immediately skip
  assert.equal(mon.noteGpuOverrun(t - T, 20.0, T), false);
  assert.equal(mon.stats().skips, 0);

  // Back-to-back modest overrun on frame 6 (at t) skips on second frame with witness kind 'gpu'
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 0.5, 0.5);
  assert.equal(mon.noteGpuOverrun(t, 19.5, T), true);
  let st = mon.stats();
  assert.equal(st.skips, 1);
  assert.equal(st.screenSkips, 0);
  assert.equal(syncMark(st, t).screens, '');
  assert.ok(st.events[0].kinds.includes('gpu'));
  assert.ok(Math.abs(st.events[0].gpuMs - 19.5) < 0.01);

  // Immediate next frame is cooled down; outside MERGE_FRAMES=4 a severe spike (>1.35x) skips in 1 frame
  t += T;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 0.5, 0.5);
  assert.equal(mon.noteGpuOverrun(t, 25.0, T), false, 'cooldown ignores immediate adjacent frame');
  for (let i = 0; i < 4; i++) {
    t += T;
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 0.5, 0.5);
    mon.noteGpuOverrun(t, 12.0, T);
  }
  t += T;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 0.5, 0.5);
  assert.equal(mon.noteGpuOverrun(t, 24.5, T), true, 'severe > 1.35x GPU overrun skips on single sample');
  assert.equal(mon.stats().skips, 2);

  // Android trusted SurfaceFlinger stream ignores noteGpuOverrun
  const andMon = createSyncMonitor({ trust: true });
  let ta = 2000;
  for (let i = 0; i < 6; i++, ta += T) {
    andMon.frame('pattern', ta, 60, 1);
    andMon.presented(ta, ta + 5);
  }
  andMon.frame('pattern', ta, 60, 1);
  andMon.presented(ta, ta + 5);
  assert.equal(andMon.noteGpuOverrun(ta, 28.0, T), false);
  ta += T;
  andMon.frame('pattern', ta, 60, 1);
  andMon.presented(ta, ta + 5);
  assert.equal(andMon.noteGpuOverrun(ta, 28.0, T), false);
  assert.equal(andMon.stats().skips, 0);
});

test('T1.1: 120 Hz div=2 drawBeat handover & duplicate-odd-beat ignore, 20 ms coarse clock guard, bimodal 120 Hz snap, and maxClockHz pacer cap', () => {
  const P120 = 1000 / 120;

  // 1. High-res 120 Hz div=2 (drawHz=60): 4.3 ms handover on empty odd beat passes; duplicate handed() ignored;
  //    6.0 ms skips; lateAfterMs reflects drawBeat (5.33 ms, not 2.67 ms).
  {
    const mon = createSyncMonitor();
    let t = 1000;
    for (let i = 0; i < 12; i++, t += 2 * P120) {
      mon.frame('pattern', t, 120, 2);
      assert.equal(mon.handed(t + P120, 4.3), false, `frame ${i}: 4.3 ms handover on 120 Hz div=2 must pass`);
      assert.equal(mon.handed(t + 2 * P120, 4.1), false, `frame ${i}: duplicate odd-beat handed() must be ignored`);
    }
    const st0 = mon.stats();
    assert.equal(st0.skips, 0);
    assert.ok(Math.abs(st0.lateAfterMs - (0.32 * 2 * P120)) < 0.05, `expected lateAfterMs ~5.33, got ${st0.lateAfterMs}`);

    mon.frame('pattern', t, 120, 2);
    assert.equal(mon.handed(t + P120, 6.0), true, '6.0 ms handover on high-res 120 Hz div=2 must skip');
    assert.equal(mon.stats().skips, 1);
  }

  // 2. Coarse 1 ms timer at 120 Hz div=2: 20 ms gap must NOT false-skip (limit = 2.55*8.333 + 1 = 22.25 ms),
  //    while 25 ms gap DOES skip.
  {
    const mon = createSyncMonitor();
    let t = 5000;
    for (let i = 0; i < 25; i++) {
      t = Math.round(5000 + i * 2 * P120);
      mon.frame('pattern', t, 120, 2);
      mon.handed(t + 8, 2);
    }
    assert.equal(mon.stats().coarseTimerMs, 1.0);
    assert.equal(mon.stats().skips, 0);
    t += 20;
    mon.frame('pattern', t, 120, 2);
    assert.equal(mon.stats().skips, 0, '20 ms coarse clock gap at 120 Hz div=2 must not false-skip');
    t += 25;
    mon.frame('pattern', t, 120, 2);
    assert.equal(mon.stats().skips, 1, '25 ms coarse clock gap at 120 Hz div=2 must still skip');
  }

  // 3. Bimodal 8.33 / 16.67 ms clock stream snaps to 120 Hz instead of drifting to 107/114 Hz
  {
    const mon = createSyncMonitor();
    let t = 1000;
    for (let i = 0; i < 40; i++) {
      const step = (i % 7 === 0) ? 2 * P120 : P120;
      t += step;
      mon.clock(t);
    }
    assert.equal(mon.clockHz(), 120, `bimodal 120/60 stream must snap to 120 Hz, got ${mon.clockHz()}`);
  }

  // 4. attachFastStepUpPacer with maxClockHz=120 never snaps to 144 Hz -> 72 Hz
  {
    const base = createMotionPacer({ rate: '60hz' });
    const pacer = attachFastStepUpPacer(base, { maxClockHz: 120 });
    const P144 = 1000 / 144;
    let t = 1000;
    for (let i = 0; i < 30; i++, t += P144) {
      pacer.step(t, { policy: 'step' });
    }
    const snap = pacer.snapshot();
    assert.ok(snap.hz <= 120, `display hz must be capped at 120, got ${snap.hz}`);
    assert.ok(snap.drawHz <= 60.5, `drawHz must stay <= 60 (never 72 Hz), got ${snap.drawHz}`);
  }
});

test('T1.7: severe cold-start hitches inside GRACE_FRAMES emit onColdStartHitch without mutating grace skips', () => {
  const hitches = [];
  const mon = createSyncMonitor({ onColdStartHitch: (ev) => hitches.push(ev) });
  // Frame 1 (pos 1): normal 18 ms work inside grace -> no hitch
  const s0 = mon.frame('pattern', 1000, 60, 1);
  mon.ended(s0, 1018);
  assert.equal(hitches.length, 0);

  // Frame 2 (pos 2): severe workMs = 42 ms inside grace -> cold-start hitch!
  const s1 = mon.frame('pattern', 1016.67, 60, 1);
  mon.ended(s1, 1016.67 + 42);
  assert.equal(mon.stats().skips, 0, 'grace skip count stays 0');
  assert.equal(mon.stats().coldStartHitches, 1);
  assert.ok(hitches.some((h) => h.workMs >= 42));

  // Frame 3 (pos 3): severe clockMs = 55 ms inside grace -> cold-start hitch!
  const s2 = mon.frame('pattern', 1071.67, 60, 1);
  mon.ended(s2, 1073);
  assert.equal(mon.stats().skips, 0);
  assert.equal(mon.stats().coldStartHitches, 2);
  assert.ok(hitches.some((h) => h.clockMs >= 50));

  // Fresh streak: severe handedMs = 30 ms inside grace -> cold-start hitch!
  mon.rest('pattern');
  mon.frame('pattern', 2000, 60, 1);
  mon.handed(2016.67, 30);
  assert.equal(mon.stats().skips, 0);
  assert.equal(mon.stats().coldStartHitches, 3);
  assert.ok(hitches.some((h) => h.handedMs >= 30));
});

test('noteGpuQueue records sustained or severe GPU queue backpressure and shares cooldown with noteGpuOverrun', () => {
  const mon = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 6; i++, t += T) {
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 0.5, 0.5);
  }
  // Healthy queue (0 in flight, or 1 in flight <= 1.15 * T) -> 0 skips
  assert.equal(mon.noteGpuQueue(t - T, 0, 0, T), false);
  assert.equal(mon.noteGpuQueue(t - T, 1, 18.0, T), false);
  assert.equal(mon.stats().skips, 0);

  // Single mild frame (1 in flight, 21 ms > 1.15*T) does not fire alone
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 0.5, 0.5);
  assert.equal(mon.noteGpuQueue(t, 1, 21.0, T), false);
  assert.equal(mon.stats().skips, 0);

  // Second consecutive backed-up frame fires 'gpu' skip
  t += T;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 0.5, 0.5);
  assert.equal(mon.noteGpuQueue(t, 1, 22.0, T), true);
  let st = mon.stats();
  assert.equal(st.skips, 1);
  assert.ok(st.events[0].kinds.includes('gpu'));
  assert.match(st.events[0].cause, /GPU queue 22 ms/);
  assert.match(syncTitle(st), /1 skip estimated from GPU timing/);
  assert.match(syncTitle({ ...st, skips: 4, causeCounts: { gpu: 2 } }), /2 skips estimated from GPU timing/);
  assert.doesNotMatch(syncTitle({ ...st, by: 'shown', shown: 1 }), /estimated from GPU timing/);
  assert.doesNotMatch(syncTitle({ ...st, causeCounts: { gpu: 0 } }), /estimated from GPU timing/);

  // Adjacent frame shares cooldown with noteGpuOverrun
  t += T;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 0.5, 0.5);
  assert.equal(mon.noteGpuQueue(t, 3, 55.0, T), false, 'adjacent frame cooled down');
  assert.equal(mon.noteGpuOverrun(t, 28.0, T), false, 'noteGpuOverrun also cooled down');

  // After advancing past MERGE_FRAMES, severe (>=2 in flight, >=1.85*T) triggers in 1 frame
  for (let i = 0; i < 4; i++) {
    t += T;
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 0.5, 0.5);
    mon.noteGpuQueue(t, 0, 0, T);
  }
  t += T;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 0.5, 0.5);
  assert.equal(mon.noteGpuQueue(t, 2, 34.0, T), true);
  assert.equal(mon.stats().skips, 2);

  // rest() clears streak
  mon.rest('pattern');
  t += 100;
  for (let i = 0; i < 5; i++, t += T) {
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 0.5, 0.5);
  }
  assert.equal(mon.noteGpuQueue(t - T, 1, 21.0, T), false);

  // Trusted Android SurfaceFlinger ignores noteGpuQueue
  const andMon = createSyncMonitor({ trust: true });
  let ta = 2000;
  for (let i = 0; i < 6; i++, ta += T) {
    andMon.frame('pattern', ta, 60, 1);
    andMon.presented(ta, ta + 5);
  }
  assert.equal(andMon.noteGpuQueue(ta - T, 4, 80.0, T), false);
  assert.equal(andMon.stats().skips, 0);
});

test('targetHz=60 skip-budget floor evaluates clock, handover, shown, and GPU skips against 60 Hz even under forced-120 Hz clocks', () => {
  const T60 = 1000 / 60;
  const T120 = 1000 / 120;
  const up4 = (x) => 4 * Math.ceil(x / 4);

  // 1. Handover & clock under forced-120 Hz transient (hz=120, div=1):
  //    16.67 ms clock gaps and 4.2 ms handovers pass with 0 skips;
  //    >= 25 ms clock gap and >= 6.0 ms handover still skip accurately.
  {
    const mon = createSyncMonitor({ targetHz: 60 });
    assert.equal(mon.stats().targetHz, 60);
    let t = 1000;
    for (let i = 0; i < 12; i++, t += T60) {
      mon.frame('pattern', t, 120, 1);
      assert.equal(mon.handed(t + 4.2, 4.2), false, `frame ${i}: 4.2 ms handover at targetHz=60 must not skip`);
    }
    assert.equal(mon.stats().skips, 0);
    assert.ok(Math.abs(mon.stats().lateAfterMs - 0.32 * T60) < 0.05, `expected lateAfterMs ~5.33 ms, got ${mon.stats().lateAfterMs}`);

    // Genuine 60 Hz clock skip (>= 25 ms) reports accurately
    t += 25.0 - T60;
    mon.frame('pattern', t, 120, 1);
    assert.equal(mon.stats().skips, 1, '25.0 ms clock gap at targetHz=60 must report skip');

    // Advance past the second of that half picture (two halves in one second are one skip: 59 of 60), then a genuine
    // >= 6.0 ms handover reports accurately
    for (let i = 0; i < 70; i++) {
      t += T60;
      mon.frame('pattern', t, 120, 1);
      mon.handed(t + 1.0, 1.0);
    }
    t += T60;
    mon.frame('pattern', t, 120, 1);
    assert.equal(mon.handed(t + 6.0, 6.0), true, '6.0 ms handover at targetHz=60 must skip');
    assert.equal(mon.stats().skips, 2);
  }

  // 2. Android sync=shown with targetHz=60:
  //    - 8.33 ms rAF frames presented at 60 Hz (16.67 ms apart) produce 0 shown-held skips
  //    - Coalesced 8.33 ms double-submits landing on one scanout (dP <= 1) produce 0 shown-lost skips
  //    - Tab sleep/wake gaps (dP > 1000 ms) are ignored
  //    - Genuine 60 Hz held (>= 25 ms) and lost (16.67 ms spacing, dP <= 1) still report accurately
  {
    const mon = createSyncMonitor({ trust: true, targetHz: 60 });
    let t = 1000;
    const frames = [];
    for (let i = 0; i < 20; i++) {
      const s = mon.frame('pattern', t, 120, 1);
      frames.push([s, t]);
      t += i < 10 ? T120 : T60;
    }
    // Present the 8.33 ms frames at 60 Hz cadence (every pair coalesced onto one 16.67 ms scanout)
    for (let i = 0; i < 10; i++) {
      const scanout = 1000 + Math.floor(i / 2) * T60 + 70;
      mon.presented(frames[i][0], up4(scanout));
    }
    // Present the 16.67 ms frames normally
    for (let i = 10; i < 20; i++) {
      mon.presented(frames[i][0], up4(frames[i][1] + 70));
    }
    assert.equal(mon.stats().skips, 0, `expected 0 skips for 8.33ms-coalesced & 16.67ms shown frames: ${JSON.stringify(mon.stats().events)}`);

    // Sleep/wake dP > 1000 ms gap ignored without logging skip
    const sSleepPre = mon.frame('pattern', t, 60, 1);
    mon.presented(sSleepPre, up4(t + 70));
    t += 50;
    const sSleepPost = mon.frame('pattern', t, 60, 1);
    t += 1500;
    mon.presented(sSleepPost, up4(t + 70));
    assert.equal(mon.stats().skips, 0, 'dP > 1000 ms sleep/wake gap must be ignored');

    // Re-sync presentation baseline, then test genuine 60 Hz held (>= 25 ms)
    t += T60;
    for (let i = 0; i < 6; i++, t += T60) {
      const s = mon.frame('pattern', t, 60, 1);
      mon.presented(s, up4(t + 70));
    }
    const sHeld = mon.frame('pattern', t, 60, 1);
    mon.presented(sHeld, up4(t + 70 + 10)); // ~26.7 ms after previous (due 16.67 -> over ~10 > 5 ms)
    assert.equal(mon.stats().skips, 1, 'genuine 60 Hz >= 25 ms held must skip');

    // Advance past MERGE_FRAMES, then test genuine 60 Hz lost (16.67 ms draw spacing, same scanout dP <= 1)
    t += T60;
    for (let i = 0; i < 6; i++, t += T60) {
      const s = mon.frame('pattern', t, 60, 1);
      mon.presented(s, up4(t + 70));
    }
    const sLostA = mon.frame('pattern', t, 60, 1);
    t += T60;
    const sLostB = mon.frame('pattern', t, 60, 1);
    const samePres = up4(t + 70);
    mon.presented(sLostA, samePres);
    mon.presented(sLostB, samePres);
    assert.equal(mon.stats().skips, 2, 'genuine 60 Hz 16.67 ms lost (dP <= 1) must skip');
  }

  // 3. GPU overrun & GPU queue under targetHz=60 (even if caller passes 8.33 ms budgetMs):
  //    14 ms GPU work/queue passes with 0 skips; >= 20 ms sustained still skips; setTargetHz(0) restores native budget.
  {
    const mon = createSyncMonitor({ targetHz: 0 });
    mon.setTargetHz(60);
    let t = 1000;
    for (let i = 0; i < 6; i++, t += T60) {
      mon.frame('pattern', t, 120, 1);
      mon.handed(t + 0.5, 0.5);
    }
    for (let i = 0; i < 4; i++, t += T60) {
      mon.frame('pattern', t, 120, 1);
      mon.handed(t + 0.5, 0.5);
      assert.equal(mon.noteGpuOverrun(t, 14.0, T120), false, '14 ms GPU must pass under targetHz=60 even with 8.33 ms budget arg');
      assert.equal(mon.noteGpuQueue(t, 1, 14.0, T120), false, '14 ms GPU queue must pass under targetHz=60');
    }
    assert.equal(mon.stats().skips, 0);

    // Genuine >= 20 ms sustained GPU overrun skips on 2nd frame
    mon.frame('pattern', t, 120, 1); mon.handed(t + 0.5, 0.5);
    assert.equal(mon.noteGpuOverrun(t, 20.0, T120), false);
    t += T60; mon.frame('pattern', t, 120, 1); mon.handed(t + 0.5, 0.5);
    assert.equal(mon.noteGpuOverrun(t, 20.0, T120), true);
    assert.equal(mon.stats().skips, 1);

    // setTargetHz(0) restores native 8.33 ms budget
    mon.setTargetHz(0);
    assert.equal(mon.stats().targetHz, 0);
    for (let i = 0; i < 6; i++) {
      t += T120;
      mon.frame('pattern', t, 120, 1);
      mon.handed(t + 0.5, 0.5);
      mon.noteGpuOverrun(t, 4.0, T120);
    }
    t += T120; mon.frame('pattern', t, 120, 1); mon.handed(t + 0.5, 0.5);
    assert.equal(mon.noteGpuOverrun(t, 14.0, T120), true, '14 ms > 1.35*8.33 ms skips once setTargetHz(0) restores native budget');
    assert.equal(mon.stats().skips, 2);
  }
});

test('gpuShownSkips counts low-JS ["held","late"] GPU-backpressure skips while excluding heavy-JS skips', () => {
  const T60 = 1000 / 60;
  const mon = createSyncMonitor({ trust: true, targetHz: 60 });
  const up4 = (ms) => Math.round(ms / 4) * 4;
  let t = 1000;
  for (let i = 0; i < 8; i++, t += T60) {
    const s = mon.frame('pattern', t, 60, 1);
    mon.ended(s, t + 1.2);
    mon.handed(t + 1.0, 1.0);
    mon.presented(s, up4(t + 70));
  }
  // Low-JS frame (1.2 ms) whose handover + presentation arrive late (GPU/compositor backpressure):
  // inTimeSkips stays 0 (both held & late), while gpuShownSkips counts 1.
  const sGpu = mon.frame('pattern', t, 60, 1);
  mon.ended(sGpu, t + 1.2);
  mon.handed(t + 7.5, 7.5);
  mon.presented(sGpu, up4(t + 70 + 12));
  assert.equal(mon.stats().skips, 1);
  assert.equal(mon.stats().inTimeSkips, 0);
  assert.equal(mon.stats().gpuShownSkips, 1);

  // Advance past MERGE_FRAMES then test a genuinely heavy-JS frame (8.0 ms) that held & handed late:
  t += T60;
  for (let i = 0; i < 6; i++, t += T60) {
    const s = mon.frame('pattern', t, 60, 1);
    mon.ended(s, t + 1.2);
    mon.handed(t + 1.0, 1.0);
    mon.presented(s, up4(t + 70));
  }
  const sCpu = mon.frame('pattern', t, 60, 1);
  mon.ended(sCpu, t + 8.0);
  mon.handed(t + 9.0, t > 0 ? 9.0 : 9.0);
  mon.presented(sCpu, up4(t + 70 + 14));
  assert.equal(mon.stats().skips, 2);
  assert.equal(mon.stats().gpuShownSkips, 1, 'heavy-JS late frame (>= 4.5 ms) must not increment gpuShownSkips');
});

test('noteDragFrame counts sub-60fps active pointer-drag cadence drops without false skips on static holds or double-counting late stalls', () => {
  const T60 = 1000 / 60;
  const mon = createSyncMonitor({ targetHz: 60 });
  let t = 1000;

  // 1. Warm up 6 steady 60 fps drag frames -> 0 skips
  for (let i = 0; i < 6; i++) {
    t += T60;
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 1.0, 1.0);
    assert.equal(mon.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 8 }), false);
  }
  assert.equal(mon.stats().skips, 0);

  // 2. Simulate ~45 fps pointer drag (3 drawn frames per 4 vsyncs, even when idle() was called on the dropped beat)
  let cadenceDrops = 0;
  for (let cycle = 0; cycle < 4; cycle++) {
    // Missed 60 Hz beat where no movement drew (even if syncMon.idle was ticked)
    t += T60;
    mon.idle(t);
    mon.noteDragFrame(t, { holding: true, moving: false, drew: false, stepPx: 0 });

    // Next drawn drag frame arrives 33.3 ms after previous drawn frame -> must count 1 cadence skip
    t += T60;
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 1.1, 1.1);
    if (mon.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 14 })) cadenceDrops++;

    // Two normal 60 Hz beats
    for (let k = 0; k < 2; k++) {
      t += T60;
      mon.frame('pattern', t, 60, 1);
      mon.handed(t + 1.0, 1.0);
      assert.equal(mon.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 7 }), false);
    }
  }
  assert.equal(cadenceDrops, 4, 'every 33.3 ms sub-60fps drag drop must count a skip');
  assert.equal(mon.stats().skips, 4);
  assert.equal(mon.stats().screenSkips, 0, 'cadence skips must not pollute screenSkips');
  assert.equal(mon.stats().clockSkips, 0, 'cadence skips must not pollute clockSkips');
  assert.ok(mon.stats().events.every((e) => e.kinds.includes('cadence')));

  // 3. Intentional static hold: user holds pointer completely still for 400 ms, then resumes dragging -> 0 new skips
  const skipsBeforeHold = mon.stats().skips;
  for (let i = 0; i < 24; i++) {
    t += T60;
    mon.noteDragFrame(t, { holding: true, moving: false, drew: false, stepPx: 0 });
  }
  for (let i = 0; i < 6; i++) {
    t += T60;
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 1.0, 1.0);
    mon.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 6 });
  }
  assert.equal(mon.stats().skips, skipsBeforeHold, 'intentional static pointer hold + resume must not trigger false skips');

  // 4. Normal idle/rest (holding=false) -> 0 new skips
  t += 40;
  mon.rest('pattern');
  mon.noteDragFrame(t, { holding: false, moving: false, drew: false });
  assert.equal(mon.stats().skips, skipsBeforeHold);

  // 5. Genuine 34 ms rAF stall during drag (no idle tick) already counted by frame() -> tags cadence without double-counting
  for (let i = 0; i < 5; i++) {
    t += T60;
    mon.frame('pattern', t, 60, 1);
    mon.handed(t + 1.0, 1.0);
    mon.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 7 });
  }
  t += 34;
  mon.frame('pattern', t, 60, 1);
  mon.handed(t + 1.0, 1.0);
  const skipsAfterFrame = mon.stats().skips;
  assert.equal(skipsAfterFrame, skipsBeforeHold + 1);
  assert.equal(mon.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 14 }), false);
  assert.equal(mon.stats().skips, skipsAfterFrame, 'same-frame late stall must not double-count');
});

test('Safari/WebKit GPU queue single-frame 23 ms stall and non-trusted main-thread work overruns count skips', () => {
  let now = 1000;
  const mon = createSyncMonitor({ now: () => now, direct: true, targetHz: 60, coarseMs: 1 });
  mon.setTrust(false);
  const T60 = 1000 / 60;

  // Warm up past GRACE_FRAMES with 60 Hz clean beats (the 2 ms of work are inside the beat: beats 18.7 ms apart would be
  // 53 pictures a second, and skips)
  for (let i = 1; i <= 10; i++) {
    now += T60;
    mon.clock(now);
    const sn = mon.frame('pattern', now, 60, 1);
    mon.ended(sn, now + 2.0);
  }
  assert.equal(mon.stats().skips, 0, 'clean warmup has 0 skips');

  // 1. Single in-flight 23 ms GPU queue stall (ep 12445 pattern) must count as a GPU skip, while 21 ms single-frame stays below trigger
  assert.equal(mon.noteGpuQueue(now, 1, 21.0, T60), false, 'single-frame 21 ms below 1.35x floor stays quiet');
  assert.equal(mon.noteGpuQueue(now, 1, 23.0, T60), true, 'single-frame 23 ms GPU queue backlog >= 1.35x triggers GPU skip');
  assert.equal(mon.stats().skips, 1);
  assert.ok(mon.stats().events.some((e) => e.kinds.includes('gpu')), 'GPU queue overrun emits gpu skip event');

  // Advance past MERGE_FRAMES so the next overrun creates its own skip event
  for (let i = 0; i < 4; i++) {
    now += T60;
    mon.clock(now);
    const snClean = mon.frame('pattern', now, 60, 1);
    mon.ended(snClean, now + 2.0);
  }

  // 2. Non-trusted (!trusted()) main-thread work overrun (e.g., 21 ms fluid.render on WebKit) counts an explicit 'work' / 'work-overrun' skip
  const skipsBeforeWork = mon.stats().skips;
  now += T60;
  mon.clock(now);
  const snSlow = mon.frame('pattern', now, 60, 1);
  now += 21.0; // > max(16.67 * 1.05, 16.67 + 1) = 17.67 ms
  mon.ended(snSlow, now, () => 'fluid.render 21.0 ms');
  assert.equal(mon.stats().skips, skipsBeforeWork + 1, 'Safari/WebKit main-thread work overrun > 60 Hz budget must count as a skip');
  const workEv = mon.stats().events.find((e) => e.kinds.includes('work'));
  assert.ok(workEv, 'Safari/WebKit work overrun emits explicit work skip event');
  assert.equal(workEv.primaryCause, 'work-overrun');
  assert.ok(workEv.workMs >= 21 && workEv.budgetMs > 0);
});

test('4 ms coarsened tPres absorbs 4 ms rounding jitter (5 < over <= 7 ms) while strictly catching 1-tick (8.33 ms) & 1-frame (16.67 ms) drops', () => {
  const T60 = 1000 / 60;
  const monEdge = createSyncMonitor({ window: 120, targetHz: 60, trust: true });
  let t = 4000;
  for (let i = 0; i < 20; i++) {
    monEdge.clock(t);
    const sn = monEdge.frame('pattern', t, 60, 1);
    monEdge.ended(sn, t + 0.6);
    const tp = 4 * Math.ceil((t + 2) / 4);
    monEdge.presented(sn, tp);
    t += T60;
  }
  assert.equal(monEdge.stats().coarsePresMs, 2.0, '4 ms quantized tPres must set coarsePresMs = 2.0');

  // Uncoarsened clock (coarsePresMs === 0) MUST still skip at over = 6.0 ms (want = 18 ms LTPO, dP = 24 ms)
  const monUncoarse = createSyncMonitor({ window: 120, targetHz: 60, trust: true });
  let tu = 4000.3;
  for (let i = 0; i < 20; i++) {
    monUncoarse.clock(tu);
    const sn = monUncoarse.frame('pattern', tu, 60, 1);
    monUncoarse.ended(sn, tu + 0.6);
    monUncoarse.presented(sn, tu + 2.3);
    tu += T60;
  }
  assert.equal(monUncoarse.stats().coarsePresMs, 0, 'uncoarsened tPres keeps coarsePresMs = 0');
  monUncoarse.clock(tu + 1.33);
  const snUnc = monUncoarse.frame('pattern', tu + 1.33, 55.56, 1);
  monUncoarse.ended(snUnc, tu + 1.93);
  monUncoarse.presented(snUnc, tu + 2.3 + 7.33); // 16.67 + 7.33 = 24.0 ms vs 18.0 ms want -> 6.0 ms over
  assert.equal(monUncoarse.stats().skips, 1, 'uncoarsened 6.0 ms overrun still skips');

  // On 4 ms coarsened monitor, 4 ms quantized dP=24 ms against 18.0 ms (55.56 Hz LTPO) = 6.0 ms over -> absorbed (0 false skips)
  monEdge.clock(t + 1.33);
  const snE1 = monEdge.frame('pattern', t + 1.33, 55.56, 1);
  monEdge.ended(snE1, t + 1.93);
  const baseTp = 4 * Math.ceil((t - T60 + 2) / 4);
  monEdge.presented(snE1, baseTp + 24);
  assert.equal(monEdge.stats().coarsePresMs, 2.0, '4 ms quantized tPres stays coarsePresMs = 2.0');
  assert.equal(monEdge.stats().skips, 0, 'coarsened 6.0 ms rounding edge must not false-skip');

  // Re-anchor cleanly on 4 ms grid, then test real 1-tick (8.33 ms -> 24 ms quantized = 7.33 ms over) & 1-frame (15.33 ms) drops
  let ta = t + T60;
  let lastTp = baseTp + 24;
  for (let j = 0; j < 6; j++) {
    monEdge.clock(ta);
    const sn = monEdge.frame('pattern', ta, 60, 1);
    monEdge.ended(sn, ta + 0.6);
    lastTp = 4 * Math.round((lastTp + T60) / 4);
    monEdge.presented(sn, lastTp);
    ta += T60;
  }
  monEdge.clock(ta);
  const snDrop1 = monEdge.frame('pattern', ta, 60, 1);
  monEdge.ended(snDrop1, ta + 0.6);
  monEdge.presented(snDrop1, lastTp + 24);
  assert.equal(monEdge.stats().skips, 1, 'real 1-tick (8.33 ms -> 7.33 ms quantized) drop MUST still count as skip');
  assert.ok(monEdge.stats().events.at(-1).kinds.includes('held'));

  // Gap > MERGE_FRAMES so second drop records as distinct event
  let tb = ta + T60;
  let prevP2 = lastTp + 24;
  for (let j = 0; j < 6; j++) {
    monEdge.clock(tb);
    const sn = monEdge.frame('pattern', tb, 60, 1);
    monEdge.ended(sn, tb + 0.6);
    prevP2 = 4 * Math.round((prevP2 + T60) / 4);
    monEdge.presented(sn, prevP2);
    tb += T60;
  }
  monEdge.clock(tb);
  const snDrop2 = monEdge.frame('pattern', tb, 60, 1);
  monEdge.ended(snDrop2, tb + 0.6);
  monEdge.presented(snDrop2, prevP2 + 32);
  assert.equal(monEdge.stats().skips, 2, 'real 1-frame (15.33 ms quantized) drop MUST still count as skip');
});

test('createSyncMonitor retains >24 skip events in default log ring (95 skips all retained)', () => {
  const T60 = 1000 / 60;
  const mon = createSyncMonitor({ targetHz: 60 });
  let now = 2000;
  // Warm up past initial calibration frame
  for (let w = 0; w < 6; w++) {
    mon.clock(now);
    const sn = mon.frame('pattern', now, 60, 1);
    mon.ended(sn, now + 1.0);
    mon.presented(sn, now + 4.0);
    now += T60;
  }
  for (let i = 0; i < 95; i++) {
    mon.clock(now);
    const sn = mon.frame('pattern', now, 60, 1);
    mon.ended(sn, now + 22.0);
    mon.presented(sn, now + 26.0);
    now += T60;
    // 6 healthy frames (> MERGE_FRAMES = 4) between skips so each skip is a separate event
    for (let k = 0; k < 6; k++) {
      mon.clock(now);
      const snOk = mon.frame('pattern', now, 60, 1);
      mon.ended(snOk, now + 1.0);
      mon.presented(snOk, now + 4.0);
      now += T60;
    }
  }
  const st = mon.stats();
  assert.equal(st.skips, 95, `expected 95 skips, got ${st.skips}`);
  assert.equal(st.events.length, 95, 'default log ring (>= 256) must retain all 95 skip events without truncating at 24');
});

test('mr-01 canary: 8 ms and 12 ms stalls held across a refresh increment webkitBegunLate cleanly on WebKit (60 Hz and 120 Hz) and stay 0 on Chrome and clean runs', () => {
  const runCase = ({ late, hz, div, stallMs, countStalls }) => {
    const P = 1000 / hz;
    const drawBeat = P * div;
    const mon = createSyncMonitor({ late, targetHz: 60 });
    let due = 2000;
    const stepBeat = (tBeat, handWait = null) => {
      mon.clock(tBeat);
      if (handWait !== null) mon.handed(tBeat, handWait);
      const sn = mon.frame('pattern', tBeat, hz, div);
      mon.ended(sn, tBeat + 0.8);
      for (let b = 1; b < div; b++) {
        const oddBeat = due + b * P;
        if (oddBeat > tBeat) mon.clock(oddBeat);
      }
      due += drawBeat;
    };
    for (let i = 0; i < 24; i++) stepBeat(due, i > 0 ? 0.4 : null);
    if (countStalls) {
      for (let k = 0; k < 12; k++) {
        // Stall holds the next beat's arrival `stallMs` past its refresh (`due + stallMs`);
        // handover for the preceding frame fires on that beat with `begunLateMs ≈ 0.98 * stallMs` (or wrapped over 8.33 ms on 120 Hz).
        const handWait = div >= 2 ? 4.5 : 0.8;
        stepBeat(due + stallMs, handWait);
        for (let g = 0; g < 6; g++) stepBeat(due, 0.4);
      }
    }
    return mon.stats();
  };

  for (const [hz, div] of [[60, 1], [120, 2]]) {
    const clean = runCase({ late: true, hz, div, stallMs: 0, countStalls: false });
    assert.equal(clean.webkitBegunLate, 0, `${hz} Hz WebKit clean run -> 0`);
    assert.equal(clean.skips, 0, `${hz} Hz WebKit clean run -> 0 skips`);
    for (const stallMs of [8, 12]) {
      // On 120 Hz (P = 8.33 ms), 8 ms is 0.96*P (>= 0.9P snaps to next refresh in place()); test 6.5 ms intra-refresh & 12 ms cross-refresh on 120 Hz, and 8 ms & 12 ms on 60 Hz.
      const effectiveStall = (div >= 2 && stallMs === 8) ? 6.5 : stallMs;
      const wk = runCase({ late: true, hz, div, stallMs: effectiveStall, countStalls: true });
      const ch = runCase({ late: false, hz, div, stallMs: effectiveStall, countStalls: true });
      assert.ok(wk.webkitBegunLate >= 10, `${hz} Hz WebKit ${stallMs} ms stall -> expected webkitBegunLate >= 10, got ${wk.webkitBegunLate}`);
      assert.equal(ch.webkitBegunLate, 0, `${hz} Hz Chrome ${stallMs} ms stall -> webkitBegunLate stays 0`);
    }
  }
});

test('a late start is told once across streams and is no hitch: later display evidence makes one of it', () => {
  for (const direct of [true, false]) {
    const mon = createSyncMonitor({ late: true, targetHz: 60 });
    const { t, s } = run(mon, 1000, 24);
    const before = mon.windowMax(Infinity);
    const at = t + T + 7.5;
    if (direct) {
      assert.equal(mon.frame('pattern', at, 60, 1, true), s + 1);
      assert.equal(mon.frame('surface', at, 60, 1, true), s + 1);
    } else {
      // The handover still belongs to s, before the next draw.
      mon.handed(at, 0.8);
      mon.handed(at, 0.8);
      mon.frame('pattern', at, 60, 1);
    }
    const lateSerial = direct ? s + 1 : s;
    assert.equal(mon.stats().webkitBegunLate, 1);
    assert.equal(mon.skips(), 0);
    assert.equal(mon.hitches(), 0, 'its picture had half of the refresh left');
    assert.match(syncTitle(mon.stats()), /0 hitches, 0 skips.*1 late WebKit start/);
    run(mon, t + 2 * T, 3);
    const after = mon.windowMax(before);
    assert.deepEqual([after.hitches, after.webkitBegunLate], [0, 1]);
    assert.equal(mon.missedSerial(lateSerial), true);
    assert.equal(mon.missedSerial(lateSerial), false);
    assert.equal(mon.windowMax(after).hitches, 1, 'the screen says that it had no new picture there');
    assert.equal(mon.stats().hitches, 1);
    assert.equal(syncMark(mon.stats()).skips, '1 skip');
    assert.equal(mon.missedSerial(lateSerial - 1), true);
    assert.equal(mon.windowMax(after).hitches, 2, 'fresh evidence on an older draw counts on arrival');
    assert.equal(mon.windowMax(before).hitches, 2);
    assert.equal(mon.cursor().hitches, 2);
    assert.equal(mon.runStats().hitches, 2);
    assert.equal(mon.skips(), 2);
  }
});

test('a late handover and a skip on the same serial are one hitch in either order', () => {
  for (const missedFirst of [false, true]) {
    const mon = createSyncMonitor({ late: true });
    const { t, s } = run(mon, 1000, 24);
    if (missedFirst) assert.equal(mon.missedSerial(s), true);
    mon.handed(t + T + 7.5, missedFirst ? 0.8 : 10);      // (17.5 ms after the refresh that it was for: the next one has gone by)
    const st = mon.stats();
    assert.equal(st.hitches, 1);
    assert.equal(st.webkitBegunLate, 1);
    assert.equal(st.skips, 1);
    assert.match(syncTitle(st), /Hitches count affected frames once.*1 late WebKit start.*1 skip in/);
  }
});

test('a picture is in time in WebKit until the next refresh, and in Chrome for a third of a picture\'s time', () => {
  // His iPad in Low Power Mode, Thu 31 Dec 2026: "56 fps · 823 hitches", with every picture there and 16.7 ms after the last. Each was handed over 5.4 to 8.6 ms after its frame, and the page had Chrome's limit, 5.3 ms, for both.
  // (The refresh itself is the limit by WebKit's own source and by recordings of his iPad's screen: src/vsync.js, inTimeMs.)
  const lost = ({ late, hz, div, begun = 0, ms }) => {
    const mon = createSyncMonitor({ late, targetHz: 60 }), P = 1000 / hz;
    for (let i = 0; i < 40; i++) {
      const due = 1000 + i * P * div, over = due + (div - 1) * P + (i === 30 ? begun : 0);      // (the frame that takes the last picture: at 60 Hz the next one's own, at 120 the one between)
      if (div === 2) { mon.clock(due); mon.frame('pattern', due, hz, div); }
      mon.clock(over);
      if (i || div === 2) mon.handed(over, i === 30 ? ms : 2);
      if (div === 1) mon.frame('pattern', over, hz, div);
    }
    const { lostPictures, hitches } = mon.stats();
    return [+lostPictures.toFixed(2), hitches];
  };
  for (const ms of [5.4, 8.6, 13, 16.5]) assert.deepEqual(lost({ late: true, hz: 60, div: 1, ms }), [0, 0], `WebKit at 60 Hz, ${ms} ms`);
  for (const ms of [17, 25, 33]) assert.deepEqual(lost({ late: true, hz: 60, div: 1, ms }), [1, 1], `WebKit at 60 Hz, ${ms} ms`);
  assert.deepEqual(lost({ late: true, hz: 60, div: 1, ms: 40 }), [2, 1], 'two refreshes went by');
  // (told from the refresh that the frame was for: one that was begun 7 ms late has so much less time)
  assert.deepEqual(lost({ late: true, hz: 60, div: 1, begun: 7, ms: 9 }), [0, 0]);
  assert.deepEqual(lost({ late: true, hz: 60, div: 1, begun: 7, ms: 10.5 }), [1, 1]);
  for (const ms of [5.4, 8.2]) assert.deepEqual(lost({ late: true, hz: 120, div: 2, ms }), [0, 0], `WebKit at 120 Hz, ${ms} ms`);
  for (const ms of [8.5, 15]) assert.deepEqual(lost({ late: true, hz: 120, div: 2, ms }), [0.5, 1], `WebKit at 120 Hz, ${ms} ms: one refresh of two`);
  for (const [hz, div, one] of [[60, 1, 1], [120, 2, 0.5]]) {
    assert.deepEqual(lost({ late: false, hz, div, ms: 5.2 }), [0, 0], `Chrome at ${hz} Hz`);
    assert.deepEqual(lost({ late: false, hz, div, ms: 5.5 }), [one, 1], `Chrome at ${hz} Hz`);
  }
});

test('the time that a hand-over has in WebKit is a refresh of the clock there is: of thirty a second, in whole ms, and of a screen that is told only afterwards', () => {
  // A phone that saves its battery: thirty beats a second, and a pacer that knows no rate under 60. After three seconds the meter knows it (clock-rate.js), and a hand-over has 33 ms.
  const phone = (ms) => {
    const mon = createSyncMonitor({ late: true, targetHz: 60, maxClockHz: 120, slowScreens: false }), P = 1000 / 30;
    for (let i = 0; i < 150; i++) {
      const t = 1000 + i * P;
      mon.cardThrough('print', i, t + 0.1); mon.clock(t);
      if (i) mon.handed(t, i % 20 === 10 && i > 100 ? ms : 2);
      if (i === 100) mon.reset();
      const s = mon.frame('pattern', t, 60, 1);
      mon.cardGiven('print', i + 1, t + 4); mon.ended(s, t + 4);
    }
    return [mon.stats().fpsFull, mon.stats().lostPictures];
  };
  assert.deepEqual([phone(20), phone(30), phone(36)], [[30, 0], [30, 0], [30, 2]]);
  // Safari's clock gives whole ms: 17 may have been 16.1
  const whole = (ms) => {
    const mon = createSyncMonitor({ late: true, targetHz: 60 });
    for (let i = 0; i < 60; i++) { const t = Math.round(1000 + i * T); mon.clock(t); if (i) mon.handed(t, i === 40 ? ms : 3); mon.frame('pattern', t, 60, 1); }
    return mon.stats().lostPictures;
  };
  assert.deepEqual([17, 18].map(whole), [0, 1]);
  // A screen of 100 Hz in Safari, which only beats with nothing drawn can tell, and so after the motion. Counted again the motion has what a page that knew it from the first has: one frame in forty begun 8 ms late and handed over in 4, past the next refresh by more than the clock's own ms, another on time and handed over in 9, before it, and a third that is only begun late
  const motion = (mon, from) => {
    for (let k = 0; k < 480; k++) {
      const t = from + 10 * k + (k % 40 === 21 ? 8 : k % 40 === 7 ? 6 : 0);
      mon.clock(t);
      if (k) mon.handed(t, k % 40 === 21 ? 4 : k % 40 === 33 ? 9 : 2);
      if (k % 2 === 0) mon.frame('pattern', t, 100, 2);
    }
    mon.rest('pattern');
    return from + 4800;
  }, empty = (mon, from) => { for (let k = 1; k < 16; k++) mon.clock(from + 10 * k); }, make = () => createSyncMonitor({ late: true, targetHz: 60, maxClockHz: 240, slowScreens: false });
  const after = make(), before = make();
  empty(after, motion(after, 5000));
  before.clock(1000); before.frame('pattern', 1000, 100, 2); before.rest('pattern'); empty(before, 1000); before.reset(); motion(before, 5000);
  const [told, knew] = [after, before].map((mon) => mon.stats());
  assert.deepEqual([knew.fpsFull, knew.lostPictures, knew.hitches, knew.webkitBegunLate > 20], [50, 6, 12, true]);
  assert.deepEqual([told.fpsFull, told.lostPictures, told.hitches], [50, 6, 12]);
  // And it is one limit, told from the refresh, for the runs of late frames that the governor's levels go by, for the first pictures of a motion, and in the note
  const one = (at, begun, ms) => {
    const mon = createSyncMonitor({ late: true, targetHz: 60 });
    for (let k = 0; k < 40; k++) { const t = 1000.2 + k * T + (k === at ? begun : 0); mon.clock(t); if (k) mon.handed(t, k === at ? ms : 2.1); mon.frame('pattern', t, 60, 1); }
    const st = mon.stats();
    return [st.skipRuns, st.onsetSkips, +st.lateAfterMs.toFixed(2)];
  };
  assert.deepEqual([one(30, 5, 13), one(30, 5, 9), one(2, 5, 13), one(2, 5, 9)], [[1, 0, 16.67], [0, 0, 16.67], [0, 1, 16.67], [0, 0, 16.67]]);
});

test('hitches track affected draws across partial losses, long gaps, ring reuse and reset', () => {
  const mon = createSyncMonitor({ ring: 16, late: false, targetHz: 60 });
  const draw = t => mon.frame('pattern', t, 120, 2);
  const { t, s } = run(mon, 1000, 32, { hz: 120, div: 2 });
  const start = mon.windowMax(Infinity);
  draw(t + 1.5 * T);
  draw(t + 3 * T);
  assert.equal(mon.skips(), 1, 'two half-picture losses');
  assert.equal(mon.hitches(), 2);
  assert.equal(mon.windowMax(s - 1).hitches, 2, 'unregistered window reads the ring');
  draw(t + 6 * T);
  assert.equal(mon.skips(), 3, 'two more pictures lost on one draw');
  assert.equal(mon.hitches(), 3);
  const end = run(mon, t + 7 * T, 13, { hz: 120, div: 2 });
  draw(end.t + 2 * T);
  assert.equal(mon.windowMax(start).hitches, 4, 'the first slot was reused');
  assert.equal(mon.windowMax(-1).hitches, 4);
  mon.reset();
  assert.equal(mon.stats().hitches, 0);
  assert.equal(mon.windowMax(start).hitches, 0);
});

test('automatic direct Play is confined to Mac Safari with no sync override', () => {
  const mac = { userAgent: 'Macintosh Version/26.6 Safari/605.1.15', vendor: 'Apple Computer, Inc.', maxTouchPoints: 0 };
  assert.equal(autoDirectPlay(mac, '?debug=1', '#play=1&paused=1'), true);
  for (const nav of [
    { ...mac, maxTouchPoints: 5 }, { ...mac, userAgent: 'iPhone Version/26 Safari/605' },
    { ...mac, vendor: 'Google Inc.' }, { ...mac, userAgent: 'Macintosh AppleWebKit/605.1.15' }, null,
  ]) assert.equal(autoDirectPlay(nav), false);
  for (const mode of ['direct', 'ahead', 'probe', 'off']) {
    assert.equal(autoDirectPlay(mac, '?sync=' + mode), false);
    assert.equal(autoDirectPlay(mac, '', '#print=jets&msync=' + mode), false);
  }
});

test('direct WebKit starts are still measured without handovers, once per frame', () => {
  for (const hz of [60, 120]) for (const late of [false, true]) {
    const mon = createSyncMonitor({ late, targetHz: 60 });
    for (let i = 0; i < 50; i++) {
      const t = 1000 + i * T + (i === 36 ? 7.5 : 0);
      mon.clock(t);
      const sn = mon.frame('pattern', t, hz, hz / 60, true);
      mon.frame('surface', t, hz, hz / 60, true);
      mon.ended(sn, t + 0.7);
      if (hz === 120) {
        const next = 1000 + (i + 0.5) * T;
        mon.clock(next);
        mon.paced(next);
      }
    }
    assert.equal(mon.stats().webkitBegunLate, late ? 1 : 0, String(hz));
  }
});

test('switching from draw-ahead to direct accounts for work on the first direct frame', () => {
  const mon = createSyncMonitor({ late: true, targetHz: 60 });
  for (let i = 0; i < 25; i++) {
    const t = 1000 + i * T;
    mon.clock(t);
    if (i) mon.handed(t, 0.4);
    const sn = mon.frame('pattern', t, 60, 1);
    mon.ended(sn, t + 1);
  }
  assert.equal(mon.stats().by, 'handover');
  assert.equal(mon.stats().skips, 0);
  const t = 1000 + 25 * T;
  mon.clock(t);
  const sn = mon.frame('pattern', t, 60, 1, true);
  mon.ended(sn, t + 21);
  assert.equal(mon.stats().by, 'clock');
  assert.equal(mon.stats().skips, 1);
});
