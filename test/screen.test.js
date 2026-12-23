import test from 'node:test';
import assert from 'node:assert/strict';
import { createScreenLink, pickDisplay, createClockMap, screenUrlOf, screenByDefault, SCREEN_URL } from '../src/screen.js';

const DELL = { id: 2, name: 'DELL U3219Q', x: 0, y: 0, w: 3008, h: 1692, hz: 60, main: true, builtin: false, of: 2, watching: true };
const LAPTOP = { id: 1, name: 'Built-in Retina Display', x: 618, y: 1692, w: 1728, h: 1117, hz: 60, main: false, builtin: true, of: 2, watching: true };

/** A stand-in for EventSource and for the timers, and a clock to move by hand. */
function world() {
  const made = [], timers = [];
  let clock = 5000;
  class Source {
    constructor(url) { this.url = url; this.closed = false; made.push(this); }
    close() { this.closed = true; }
    say(obj) { if (!this.closed && this.onmessage) this.onmessage({ data: JSON.stringify(obj) }); }
  }
  return {
    made, Source,
    now: () => clock,
    tick: (ms) => { clock += ms; },
    timers: {
      setTimeout: (fn, ms) => { const t = { fn, ms, kind: 'once', live: true }; timers.push(t); return t; },
      clearTimeout: (t) => { if (t) t.live = false; },
      setInterval: (fn, ms) => { const t = { fn, ms, kind: 'every', live: true }; timers.push(t); return t; },
      clearInterval: (t) => { if (t) t.live = false; },
    },
    waiting: (kind) => timers.filter((t) => t.live && t.kind === kind),
    fire: (t) => { if (t.kind === 'once') t.live = false; t.fn(); },
  };
}

test('which display the window is on, and the helper\'s clock set against the page\'s', () => {
  assert.equal(pickDisplay([DELL, LAPTOP], 1500, 800).id, 2);
  assert.equal(pickDisplay([DELL, LAPTOP], 1400, 2200).id, 1);
  assert.equal(pickDisplay([LAPTOP, DELL], -50, -50), null);          // (on none of them: no display's skips are this window's)
  assert.equal(pickDisplay([LAPTOP], 10, 10), null);                  // (the helper watches the laptop's screen only, the window is on the Dell)
  assert.equal(pickDisplay([], 10, 10), null);
  const c = createClockMap(3);
  assert.equal(c.offset, null);
  c.note(1000, 1500.9); c.note(1500, 2000.2); c.note(2000, 2503);      // (each arrives a little after it was sent: the least is nearest)
  assert.ok(Math.abs(c.offset - 500.2) < 1e-9);
  c.note(2500, 3000.6); c.note(3000, 3501); c.note(3500, 4000.4);      // (only the last three are kept)
  assert.ok(Math.abs(c.offset - 500.4) < 1e-9);
  c.reset();
  assert.equal(c.offset, null);
  assert.equal(screenUrlOf('http://127.0.0.1:8949'), 'http://127.0.0.1:8949');
  assert.equal(screenUrlOf('http://localhost:9001/'), 'http://127.0.0.1:9001');
  assert.equal(screenUrlOf(9001), 'http://127.0.0.1:9001');             // (a port alone is this computer's)
  assert.equal(screenUrlOf('http://[::1]:9001'), null);
  assert.equal(screenUrlOf(7), null);
  assert.equal(screenUrlOf('99999'), null);
  assert.equal(screenUrlOf('https://example.com:8949'), null);        // (no other computer is ever asked)
  assert.equal(screenUrlOf('http://127.0.0.1.example.com:8949'), null);
  assert.equal(screenUrlOf('http://192.168.1.5:8949'), null);
});

test('the link: nothing until asked; then the helper\'s skips of this window\'s display, on the page\'s clock', () => {
  const w = world(), heard = [], states = [];
  let where = [1500, 800], answer = true;
  const link = createScreenLink({ Source: w.Source, timers: w.timers, now: w.now, where: () => where, onHeld: (t, n, how) => { heard.push([t, n, how]); return answer; }, onChange: (s) => states.push(s) });
  assert.equal(link.state(), 'off');
  assert.equal(w.made.length, 0);
  assert.equal(link.stats().asked, false);
  assert.equal(link.set(true, 'https://example.com'), false);          // (refused: not this computer)
  assert.equal(w.made.length, 0);
  assert.equal(link.set(true), true);
  assert.equal(w.made.length, 1);
  assert.equal(w.made[0].url, `${SCREEN_URL}/events`);
  assert.equal(link.state(), 'asking');
  const es = w.made[0];
  es.onopen();
  assert.equal(link.state(), 'asking');                                // (the helper answers; until its first beat its clock is not known)
  es.say({ t: 'hello', v: 1, displays: [{ ...DELL, of: 0, watching: false }, { ...LAPTOP, of: 0, watching: false }] });
  assert.equal(link.state(), 'asking');
  // (a skip told before any beat cannot be placed on the page's clock: it is let go)
  es.say({ t: 'skip', display: 2, atMs: 5, n: 1, how: 'held', seen: 2, of: 2 });
  assert.deepEqual([heard.length, link.stats().told], [0, 0]);
  w.tick(250);
  es.say({ t: 'beat', display: 2, nowMs: 1e6 + w.now() - 9, of: 0, watching: false });
  assert.equal(link.state(), 'blind');                                 // (its clock is known; no counter is judging yet)
  // beats: the helper's clock is 1,000,000 ms ahead of the page's; each beat arrives a little late
  const HOST = 1e6;
  for (let i = 0; i < 6; i++) { w.tick(250); es.say({ t: 'beat', display: i % 2 ? 1 : 2, nowMs: HOST + w.now() - (i === 3 ? 0.3 : 2 + i), of: 2, watching: true }); }
  assert.equal(link.state(), 'watching');
  assert.deepEqual(link.stats().display, { id: 2, name: 'DELL U3219Q', hz: 60 });
  assert.equal(link.stats().counters, 2);
  assert.ok(Math.abs(link.stats().clockOffsetMs - (0.3 - HOST)) < 1e-6);
  // a refresh the Dell passed over 40 ms ago, seen by both counters
  w.tick(100);
  const at = w.now() - 40;
  es.say({ t: 'skip', display: 2, atMs: HOST + at - 0.3, n: 1, how: 'held', seen: 2, of: 2 });
  assert.equal(heard.length, 1);
  assert.ok(Math.abs(heard[0][0] - at) < 1e-6);
  assert.deepEqual(heard[0].slice(1), [1, 'held']);
  // one that fell while the page was at rest; one that one counter alone saw; one on the other display
  answer = false;
  es.say({ t: 'skip', display: 2, atMs: HOST + at + 500, n: 1, how: 'lost', seen: 2, of: 2 });
  es.say({ t: 'skip', display: 2, atMs: HOST + at + 900, n: 1, how: 'held', seen: 1, of: 2 });
  es.say({ t: 'skip', display: 1, atMs: HOST + at + 950, n: 1, how: 'held', seen: 2, of: 2 });
  assert.equal(heard.length, 2);
  assert.deepEqual(heard[1].slice(1), [1, 'lost']);
  let st = link.stats();
  assert.deepEqual([st.told, st.counted, st.atRest, st.alone, st.elsewhere], [3, 1, 1, 1, 1]);
  assert.deepEqual(st.events.map((e) => [e.how, e.seen, e.counted]), [['held', 2, true], ['lost', 2, false], ['held', 1, false]]);
  link.reset();
  assert.deepEqual([link.stats().told, link.stats().events.length], [0, 0]);
  // the window is moved to the laptop's screen: from the next message on, that display's word is the one taken
  where = [1400, 2200];
  answer = true;
  w.tick(250);
  es.say({ t: 'beat', display: 1, nowMs: HOST + w.now() - 1, of: 2, watching: true });
  assert.deepEqual(link.stats().display, { id: 1, name: 'Built-in Retina Display', hz: 60 });
  es.say({ t: 'skip', display: 1, atMs: HOST + w.now() - 30, n: 2, how: 'held', seen: 2, of: 2 });
  assert.deepEqual(heard[2].slice(1), [2, 'held']);
  // the counters there stop judging (the screen locked): no ring
  w.tick(250);
  es.say({ t: 'beat', display: 1, nowMs: HOST + w.now() - 1, of: 0, watching: false });
  assert.equal(link.state(), 'blind');
  w.tick(250);
  es.say({ t: 'beat', display: 1, nowMs: HOST + w.now() - 1, of: 2, watching: true });
  assert.equal(link.state(), 'watching');
  // the helper goes quiet without closing the line: after two seconds it is not counted as watching
  w.tick(2500);
  w.fire(w.waiting('every')[0]);
  assert.equal(link.state(), 'blind');
  assert.ok(states.includes('watching') && states[states.length - 1] === 'blind');
});

test('the link: a window on a display the helper does not watch takes no skips of another one', () => {
  const w = world(), heard = [];
  const link = createScreenLink({ Source: w.Source, timers: w.timers, now: w.now, where: () => [1400, 2200], onHeld: (t, n, how) => { heard.push([t, n, how]); return true; } });
  link.set(true);
  const es = w.made[0];
  es.onopen();
  es.say({ t: 'hello', displays: [DELL] });                            // (the helper was started for the Dell alone; the window is on the laptop's screen)
  w.tick(250);
  es.say({ t: 'beat', display: 2, nowMs: 1e6 + w.now(), of: 2, watching: true });
  assert.equal(link.state(), 'blind');
  assert.equal(link.stats().display, null);
  es.say({ t: 'skip', display: 2, atMs: 1e6 + w.now() - 40, n: 1, how: 'held', seen: 2, of: 2 });
  assert.deepEqual([heard.length, link.stats().elsewhere, link.stats().told], [0, 1, 0]);
});

test('the link: a helper that is not there is asked again, less and less often; a page out of sight lets go', () => {
  const w = world(), states = [];
  const link = createScreenLink({ Source: w.Source, timers: w.timers, now: w.now, where: () => [10, 10], onChange: (s) => states.push(s) });
  link.set(true);
  const waits = [];
  for (let i = 0; i < 7; i++) {
    const es = w.made[w.made.length - 1];
    es.onerror();
    assert.equal(es.closed, true);
    assert.equal(link.state(), 'absent');
    const t = w.waiting('once');
    assert.equal(t.length, 1);
    waits.push(t[0].ms);
    w.fire(t[0]);
  }
  assert.deepEqual(waits, [2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  assert.equal(w.made.length, 8);
  // it answers at last: the next failure starts from two seconds again
  let es = w.made[7];
  es.onopen();
  es.say({ t: 'hello', displays: [DELL] });
  assert.equal(link.state(), 'asking');
  es.say({ t: 'beat', display: DELL.id, nowMs: 1e6 + w.now(), of: 2, watching: true });
  assert.equal(link.state(), 'watching');
  es.onerror();
  assert.equal(link.state(), 'absent');
  assert.equal(w.waiting('once')[0].ms, 2000);
  // out of sight: the line is closed and nothing is asked; seen again: asked at once
  link.pause();
  assert.equal(w.waiting('once').length, 0);
  const n = w.made.length;
  link.resume();
  assert.equal(w.made.length, n + 1);
  es = w.made[n];
  es.onopen();
  link.pause();
  assert.equal(es.closed, true);
  link.resume();
  assert.equal(w.made.length, n + 2);
  // told to stop: closed, no timer left but none, and the state says off
  link.set(false);
  assert.equal(w.made[n + 1].closed, true);
  assert.equal(link.state(), 'off');
  assert.equal(w.waiting('once').length, 0);
  assert.equal(w.waiting('every').length, 0);
  // a browser with no EventSource: asked for, and absent
  const none = createScreenLink({ Source: null, timers: w.timers, now: w.now });
  none.set(true);
  assert.equal(none.state(), 'absent');
  none.set(false);
  // a helper at an address of its own (the checks')
  const own = createScreenLink({ Source: w.Source, timers: w.timers, now: w.now });
  assert.equal(own.set(true, 'http://127.0.0.1:9123'), true);
  assert.equal(w.made[w.made.length - 1].url, 'http://127.0.0.1:9123/events');
  assert.equal(own.stats().url, 'http://127.0.0.1:9123');
  own.set(false);
});

test('only fresh witnesses on the current display count, including unplug, wake and rate changes', () => {
  const w = world(), heard = [], states = [];
  const fast = { ...LAPTOP, hz: 120 };
  let where = [1500, 800];
  const link = createScreenLink({ Source: w.Source, timers: w.timers, now: w.now, where: () => where,
    onHeld: (...args) => heard.push(args), onChange: s => states.push(s) });
  link.set(true);
  let es = w.made[0];
  const beat = (display, of = 2) => es.say({ t: 'beat', display, nowMs: w.now(), of, watching: !!of });
  const held = display => es.say({ t: 'skip', display, atMs: w.now() - 20, n: 1, seen: 2, of: 2 });
  es.onopen();
  es.say({ t: 'hello', displays: [DELL, fast] });
  beat(1);
  held(2);
  assert.equal(link.state(), 'blind', 'no fresh heartbeat from this display yet');
  assert.equal(heard.length, 0);
  beat(2);
  held(2);
  assert.equal(heard[0][3], 60);
  const changes = states.length;
  where = [1400, 2200];
  beat(1);
  assert.ok(states.length > changes, 'refresh the indicator even when both displays are watched');
  held(2);
  held(1);
  assert.equal(heard[1][3], 120);
  beat(1, 0);
  held(1);
  w.tick(2300);
  held(1);
  assert.equal(heard.length, 2, 'blind or stale reports cannot create skips');
  es.say({ t: 'displays', displays: [DELL] });
  held(1);
  assert.equal(link.state(), 'blind');
  assert.equal(link.stats().display, null);
  link.pause();
  link.resume();
  es = w.made.at(-1);
  es.onopen();
  where = [1500, 800];
  es.say({ t: 'hello', displays: [DELL, fast] });
  held(2);
  assert.equal(heard.length, 2, 'old timing cannot cross connections');
  beat(2);
  held(2);
  assert.equal(heard.length, 3);
  link.set(false);
});

test('his Macs listen without being asked, in Chrome, until told not to', () => {
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/159.0 Safari/537.36';
  assert.equal(screenByDefault({ owner: true, ua }), true);
  assert.equal(screenByDefault({ owner: false, ua }), false);
  assert.equal(screenByDefault({ kept: '0', owner: true, ua }), false);
  assert.equal(screenByDefault({ kept: '1', owner: false, ua }), true);
  assert.equal(screenByDefault({ owner: true, ua: 'Macintosh Version/27.0 Safari/605.1.15' }), false);
  assert.equal(screenByDefault({ owner: true, ua: 'Linux; Android 16 Chrome/159.0' }), false);
  assert.equal(screenByDefault({ owner: true, ua, touch: 5 }), false);
});
