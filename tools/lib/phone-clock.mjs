// phone-clock.mjs — Chrome on an Android phone, in numbers: at which refreshes it gives the page a frame, and what the page's own
// loop makes of them under a finger.
//
// Why: on his Pixel 10 nearly every second lift of a finger lost a picture (the telemetry of 14 to 26 Dec 2026: 943 of 2,031 drags,
// and 107 as the finger came down). No browser of a computer shows it, for its frames come evenly. The rules are Chrome's own, read in
// its source on 27 Dec 2026 (cc/scheduler/scheduler_state_machine.cc, ShouldThrottleSendBeginMainFrame and SetNeedsBeginMainFrame;
// third_party/blink/renderer/platform/widget/, input/main_thread_event_queue.cc and widget_base.cc):
//   - the screen refreshes 120 times a second, and a page is given one frame a refresh at the most;
//   - it gets none sooner than 15 ms after its last one, so sixty a second by itself;
//   - but one comes at once for a finger's move that waits to be told, and for what the page asks or changes while it is told of a
//     finger: in the refresh that is on, or in the next one if this has given its frame;
//   - a move is told in the frame that it brought. A finger that comes down or lifts is told at once, after the moves that wait.
// A picture goes on its way with the frame after the one that it was drawn in (src/ahead.js), and is seen some time after that.
// In another app's window (a WebView) the second rule is off, and a page has 120 frames a second all the time.
//
// Held against the telemetry: here a lift costs 0.75 pictures, there 0.45 to 0.7 by the day. Here it is a whole one behind a beat that
// was let go and half a one behind a beat that drew, seen 16.7 and 8.3 ms late; there 15 or 19 and 7 or 11, in steps of 4. In a
// WebView none are lost here, and there 0.07.

const S = 1000 / 240;                                  // the glass is read 240 times a second
const TOLD = 0.6, SENT = 0.2, COMMIT = 0.4;            // ms: from the glass to the page, from the browser to the page's thread, and what a frame takes there of itself
const CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36', IN_AN_APP = CHROME.replace('Chrome', 'Version/4.0 Chrome');
const onWindow = [];                                   // who listens on the window, { type, fn }: one window for all the phones of a process, for src/ahead.js listens on the first that it meets, once

/** The phone: what a page asks of its browser (requestAnimationFrame, postTask, addEventListener, performance.now), a finger, and time. */
export function createPhone({ hz = 120, webView = false, on = 40 } = {}) {
  let now = 1000, free = now, seq = 0;                 // the time as the page reads it; until when its thread is at work
  const events = [], tasks = [];                       // what happens beside the page's thread, and what waits for it
  const at = (t, fn) => { events.push({ t, n: seq++, fn }); events.sort((a, b) => a.t - b.t || a.n - b.n); };
  const task = (t, fn, first = false) => tasks.push({ t, n: seq++, fn, first });

  // ---- which refresh gives a frame
  let asked = false, last = -Infinity, refresh = 0, given = true, busy = false;
  const give = (t) => {
    if (!asked || given || busy || (!webView && hz > 108 && refresh - last < 1800 / hz)) return;
    const frame = (last = refresh);
    asked = false; given = busy = true;
    task(t + SENT, () => frameOf(frame), true);
  };
  const glass = new Set();                             // the fingers on it: with every refresh the moves of each are handed over
  const vsync = (t) => at(t, () => { refresh = t; given = false; give(t); at(t + TOLD, () => { for (const hand of glass) hand(t); }); vsync(t + 1000 / hz); });
  vsync(now);

  // ---- the page's thread
  const own = [], beats = [], pictures = [];
  let frames = new Map(), id = 0, telling = false, isAsked = false, isAskedAtOnce = false, moves = 0, waiting = null, under = null;
  /** The page asks for a frame, or needs one: at once, if it is just being told of a finger. */
  function need(atOnce = telling) {
    if (isAsked && (!atOnce || isAskedAtOnce)) return;
    isAsked = true; isAskedAtOnce ||= atOnce;
    at(now, () => { asked = true; if (atOnce) last = -Infinity; give(now); });
  }
  function tell(type, target) {
    const ev = { type, target, isTrusted: true, pointerType: 'touch', timeStamp: now };
    telling = true;
    for (const l of [...onWindow, ...own]) if (l.type === type) l.fn(ev);
    telling = false;
  }
  const tellMoves = () => { if (moves) { moves = 0; tell('pointermove', under); } };
  function frameOf(t) {
    isAsked = isAskedAtOnce = false;
    tellMoves();
    beats.push(t);
    const called = frames;
    frames = new Map();
    for (const cb of called.values()) cb(t);
    now += COMMIT;
    if (waiting) {
      const p = waiting, seen = (p.seen = t + on);
      waiting = null;
      if (p.tell) at(seen + 12, () => task(seen + 12, () => p.tell(4 * Math.ceil(seen / 4))));      // (the browser says when, in steps of 4 ms)
    }
    at(now, () => { busy = false; give(now); });
  }

  return {
    beats, pictures, need,
    now: () => now,
    spend(ms) { now += ms; },
    /** A picture was drawn: { t, … , tell(at) }. */
    drawn(p) { need(); pictures.push(p); waiting = p; },
    /** The screen's rate, and whether the page stands in another app's window. */
    set(o) { hz = o.hz ?? hz; webView = o.webView ?? webView; },
    /** The names that src/ahead.js and src/vsync.js ask of the browser, for as long as they stand (the last one given back takes them away). */
    install() {
      const names = {
        requestAnimationFrame: (cb) => { frames.set(++id, cb); need(); return id; }, cancelAnimationFrame: (n) => { frames.delete(n); }, performance: { now: () => now },
        scheduler: { postTask(fn) { task(now, fn, true); return Promise.resolve(); } }, navigator: { get userAgent() { return webView ? IN_AN_APP : CHROME; }, vendor: 'Google Inc.', maxTouchPoints: 5 },
        window: { addEventListener: (type, fn) => { onWindow.push({ type, fn }); }, removeEventListener: (type, fn) => { const i = onWindow.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) onWindow.splice(i, 1); } },
      }, had = Object.keys(names).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
      for (const [k, value] of Object.entries(names)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
      return () => { for (const [k, d] of had) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; };
    },
    /** The page's own listeners hear of a finger, after those on the window: fn(type). */
    hear(fn) { for (const type of ['pointerdown', 'pointermove', 'pointerup']) own.push({ type, fn: () => fn(type) }); },
    /**
     * A finger on the glass from `down` to `up`, each put on the next time that the glass is read; `moves(ms)`: does it move, so long after it came down? `key`: it is on a key, and
     * not on a picture, and where it stays there for 100 ms the browser shows that pressed, with no word to the page. -> when the page hears of the two. Its moves are handed over
     * with the refreshes; what of them waits as it lifts comes with the lift.
     */
    finger({ down, up, moves: goes = () => true, key = false, phase = 0 }) {
      const read = (t) => phase + S * Math.ceil((t - phase) / S), a = read(down), b = read(up), steps = [], target = { localName: key ? 'button' : 'canvas' };
      for (let t = a + S; t < b - 1e-6; t += S) if (goes(t - a)) steps.push(t);
      const hand = (upTo) => {
        const n = steps.length;
        while (steps[0] <= upTo + 1e-6) steps.shift();
        if (steps.length < n && !moves++) task(upTo + TOLD, () => { if (moves) need(true); });      // (the first that waits asks for a frame, the others wait with it)
      };
      at(a + TOLD, () => { glass.add(hand); under = target; task(a + TOLD, () => tell('pointerdown', target)); });
      if (key && b > a + 100) at(a + 100, () => task(a + 100, () => need(true)));
      at(b + TOLD, () => { glass.delete(hand); hand(b); task(b + TOLD, () => { tellMoves(); tell('pointerup', target); }); });
      return [a + TOLD, b + TOLD];
    },
    /** Until `until`: what happens beside the page's thread in its time, and what waits for the thread when that is free. */
    run(until) {
      for (;;) {
        const e = events[0], when = (k) => Math.max(free, k.t), k = tasks.reduce((x, y) => (!x || when(y) < when(x) || (when(y) === when(x) && y.first > x.first) ? y : x), null);
        if (Math.min(e.t, k ? when(k) : Infinity) > until) return;
        if (!k || e.t <= when(k)) { events.shift().fn(); continue; }
        tasks.splice(tasks.indexOf(k), 1);
        now = Math.max(now, when(k)); k.fn(); free = now;
      }
    },
  };
}

const T = 1000 / 60;
/** What a finger does: how it moves; `changes`: when the page changes something as it hears of it; `key`: it is on a key and on no picture; and the phone. */
export const FINGERS = {
  'a swipe': {},
  'a swipe, and the page changes something as it ends': { changes: ['pointerup'] },
  'a swipe that stands still one time in four': { moves: (ms) => (0.9301 * ms) % 1 > 0.25 },
  'a key that is pressed': { moves: () => false, key: true, changes: ['pointerup'] },
  'a key that changes something at once, too': { moves: () => false, key: true, changes: ['pointerdown', 'pointerup'] },
  'a tap that changes nothing': { moves: () => false },
  'two fingers, one after the other': { second: true },
  'a swipe in another app\'s window': { webView: true },
  'a swipe on a screen of 60 Hz': { hz: 60 },
};

/**
 * The page's loop (createFrameLoop, createMotionPacer and createSyncMonitor of a tree) with pictures that always move, on that phone, under `n` fingers of each kind, each at a place of the
 * clock of its own. `draw`: ms that a picture takes. -> for each kind { name, n, lift, land, early, soon, seen, lost, says, beats }: the pictures lost at a lift and as a finger comes down, for one
 * finger; those that stood half their time, and those whose frame came under 13 ms after the last picture's, for one; the pictures seen, all that were lost, what the page's own meter says of
 * that, and the frames.
 */
export function underFingers({ createFrameLoop, createMotionPacer, createSyncMonitor }, { n = 200, kinds = Object.keys(FINGERS), draw = 3, pacer: cfg = {} } = {}) {
  const phone = createPhone(), back = phone.install(), rows = [];
  let seed = 7, clock = 1700, changing = [], pacer = null;
  const lot = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const mon = createSyncMonitor({ trust: true, absSlowShare: 0.45, targetHz: 60, maxClockHz: 240 });
  const loop = createFrameLoop({
    onHandoverEvent: (t, ms, lag) => mon.handed(t, ms, lag), onClockEvent: (t, rested) => mon.clock(t, rested),
    beforeFrame(t) { const pace = pacer.step(t, { policy: 'step' }); if (!pace.draw) mon.paced(t); return { run: pace.draw, pace, keepGoing: true }; },
  });
  loop.registerStage('a picture', ({ t, pace }) => {
    const s = mon.frame('pattern', t, pace.hz, pace.div);
    phone.spend(draw); mon.ended(s, phone.now());
    phone.drawn({ t, tell: (seen) => mon.presented(s, seen) });
    return true;
  });
  phone.hear((type) => { phone.spend(0.4); if (changing.includes(type)) phone.need(); });
  for (const name of kinds) {
    const { hz = 120, webView = false, moves, second, key, changes = [] } = FINGERS[name], had = mon.stats().lostPictures, beats = phone.beats.length, heard = [];
    // (a pacer of its own for each: which browser this is it asks once, as it is made)
    changing = changes; phone.set({ hz, webView }); loop.setPacer(pacer = createMotionPacer({ rate: '60hz', ...cfg })); loop.request(); phone.run(clock += 1200);
    const first = phone.pictures.length;
    for (let k = 0; k < n; k++) {
      const down = clock + 100 * lot(), up = down + 40 + 160 * lot() ** 2, phase = S * lot();
      heard.push(phone.finger({ down, up, phase, moves, key }));
      if (second) heard.push(phone.finger({ down: down + 30 * lot(), up: up + 30 * lot(), phase, moves }));
      phone.run(clock += 550);
    }
    const seen = phone.pictures.slice(first - 1).filter((p) => p.seen), row = { name, n: heard.length, lift: 0, land: 0, early: 0, soon: 0, seen: seen.length - 1, lost: 0, says: mon.stats().lostPictures - had, beats: phone.beats.length - beats };
    for (let i = 1; i < seen.length; i++) {
      const stood = seen[i].seen - seen[i - 1].seen, lost = Math.max(0, stood - T) / T, began = seen[i].t;
      if (stood < T - 1) row.early += 1 / row.n;
      if (began - seen[i - 1].t < 13) row.soon += 1 / row.n;
      if (!(lost > 0.01)) continue;
      row.lost += lost;
      if (heard.some(([, up]) => began > up - 9 && began < up + 26)) row.lift += lost / row.n;
      else if (heard.some(([down]) => began > down - 9 && began < down + 42)) row.land += lost / row.n;
    }
    if (!(row.seen > row.n)) throw new Error(`${name}: the page has stopped`);
    rows.push(row);
  }
  loop.close(); back();
  return rows;
}
