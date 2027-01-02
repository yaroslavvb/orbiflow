// page-on-beats.js: the page's meters on the beats that a test gives, in the page's own order: the beat of the frame clock, the
// handover of the picture before, the next picture, and its end. A beat is the ms since the one before it, or an object
// that says what else there is to it:
//   { ms, rested, waited, late, script, card, stream, draw, still, rest }
//     rested   for so long no loop of the page had waited for a frame (ahead.js);   waited   the page was called so long after
//     the beat, busy with something else;   late   the handover, ms after the beat;   lag   and how long of that the page had not yet been called (all of it, where it is not said)
//     script   what the picture's script took;   card   and the graphics card after it (none: its painter has no fences to ask)
//     own   how much of that was the page's own draw, by its loop;   queue   and its queue after the picture (loop.later);   line   how long the oldest picture had waited for the card as this one was begun
//     stream   'pattern' or 'surface';   draw: false   a beat with no picture in it
//     hand     a wheel turns on the page just before it
//     still    nothing had moved in it, or, a pane's name, its painter had nothing to draw though its print goes on by itself;   rest   the motion ends with it
import { createPageMeter } from '../../src/page-meter.js';
import { loop } from '../../src/loop.js';
import { onClock, onHandover } from '../../src/ahead.js';
import { visit } from './visual-report.js';

export const CHROME_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
export const steady = (n, ms = 1000 / 60) => Array(n).fill(ms);
const whole = (beat) => ({ rested: 0, waited: 0, late: (beat.waited || 0) + 0.4, script: 2, stream: 'pattern', draw: true, still: false, rest: false, ...(typeof beat === 'number' ? { ms: beat } : beat) });

/** A painter's fences on a card that takes its pictures one after another. give(sent, ms): one more, and its number; done(t): with how many it is through by `t`. */
function createCard() {
  const through = [];
  return { give: (sent, ms) => through.push(Math.max(through.at(-1) ?? 0, sent) + ms), done: (t) => through.filter((at) => at <= t).length };
}

/** A sync monitor on those beats, its pacer drawing every `div`th beat of `hz`. */
export function monitorOnBeats(mon, { hz = 60, div = 1, direct = false } = {}) {
  let t = 1000;
  const fences = createCard(), page = {
    t: () => t,
    play(beats) {
      for (const beat of beats) {
        const { ms, rested, waited, late, script, card, stream, draw, still, rest } = whole(beat);
        t += ms;
        if (mon.cardWaits()) mon.cardThrough('painter', fences.done(t), t);
        mon.clock(t, rested, waited);
        mon.handed(t, late, late);
        if (still) mon.idle(t);
        else if (draw) {
          const s = mon.frame(stream, t, hz, div, direct);
          mon.ended(s, t + 1 + script, () => `script ${script}`, t, t + 1, t + 1 + script);
          if (card) mon.cardGiven('painter', fences.give(t + 1 + script, card), t + 1 + script);
        } else mon.paced(t);
        if (rest) mon.rest(stream);
      }
      return page;
    },
  };
  return page;
}

/**
 * The page's own meter (src/page-meter.js) on them, on stand-ins for as long as the test `t` runs, and the episode that the
 * page would send: sent(reason), or hide(ms), which says 'hidden' so long after the last beat; show(ms): it is in sight again.
 * byHand(ms): a picture that the hand draws at its own event, so long after the last beat (the scrubber of the Unfold).
 * asked(): how many frames the meter itself waits for; they come with the beats.
 * The beats begin a second after the page has opened. `hand`: when the last hand before them was on it (long ago, if it is not said; 0: none since it opened).
 */
export function pageOnBeats(t, { userAgent = CHROME_MAC, vendor = 'Google Inc.', inFocus = true, hidden = false, hz = 60, div = 1, hand = -Infinity } = {}) {
  let now = 1000, handover, clock, draw, end, frames = [];
  const heard = {}, stubs = {
    navigator: { userAgent, vendor, maxTouchPoints: 0 },
    requestAnimationFrame: (cb) => frames.push(cb), cancelAnimationFrame: () => {},
    document: { hidden, visibilityState: hidden ? 'hidden' : 'visible', hasFocus: () => inFocus, addEventListener(type, fn) { (heard[type] ||= []).push(fn); } },
  };
  for (const [name, value] of Object.entries(stubs)) {
    const was = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => (was ? Object.defineProperty(globalThis, name, was) : delete globalThis[name]));
  }
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const pace = { hz, div }, pacer = { hz: () => hz, div: () => div };
  loop.configure({
    pacer, now: () => now,
    requestFrame(fn) { draw = fn; return 1; }, cancelFrame() {},
    onHandover(fn) { handover = fn; }, onClock(fn) { clock = fn; onClock(fn); },
    beforeFrame: () => ({ run: drawn.draw !== false, keepGoing: true, pace }),
    createFrameEndClock: (ended) => ({ arm(n) { end = () => ended(n, now); }, after(fn) { fn(); }, close() {} }),
  });
  const ink = { setTransform() {}, beginPath() {}, arc() {}, stroke() {}, fill() {}, measureText: (s) => ({ width: 6 * s.length }), clearRect() {}, fillText() {} };
  let logger = null, stream = 'pattern', drawn = {}, fenced = 0, handT = hand;
  const meter = createPageMeter({
    host: 'localhost', fpsCanvas: { getContext: () => ink, clientWidth: 412 }, getMotionPacer: () => pacer, isDark: () => false, getTimes: () => null, getSkipLog: () => logger,
    onEndPatternStreak() {}, handAt: () => handT,
  });
  meter.syncMon.setTargetHz(60);
  ({ logger } = visit({}, {
    now: () => 1798052244000 + now, perfNow: () => now, flushDelayMs: 1e9, burstDelayMs: 1e9,
    getSync: () => meter.syncMon.stats(), getSyncWindowMax: (since, opts) => meter.syncMon.windowMax(since, opts), getSyncCursor: () => meter.syncMon.cursor(),
    getLatency: () => meter.latencyMeter.stats(), getEpisodeLatency: (opts) => meter.latencyMeter.episodeStats(opts),
    getFidelity: () => meter.fidelity.get({ episode: true }),
  }));
  const fences = createCard(), unregister = loop.registerStage('on-beats', ({ t: at }) => {
    meter.recordFrame(stream, at, pace);
    now += drawn.own || 0;
    if (drawn.line) meter.noteGpuMetrics({ source: 'painter', gpuFenceSeq: ++fenced, gpuInFlight: 2, gpuQueueMs: drawn.line }, at);
    if (drawn.card) meter.noteGpuMetrics({ source: 'painter', timerSupported: false, gpuFenceSeq: fences.give(at + drawn.script, drawn.card), _lookAtFences: fences.done }, at);
  });
  t.after(() => { unregister(); logger.close(); loop.close(); meter.fidelity.dispose(); onClock(null); onHandover(null); });
  loop.request('play');
  /** Its numbers, those that stand among the diagnostics too. */
  const sent = (reason) => { const ep = logger.flush(reason); return { ...ep, ...ep.diagnostics }; };
  const sight = (hidden, ms) => {
    now += ms;
    Object.assign(stubs.document, { hidden, visibilityState: hidden ? 'hidden' : 'visible' });
    for (const fn of heard.visibilitychange) fn();
  };
  const page = {
    meter, sent, asked: () => frames.length,
    play(beats) {
      for (const beat of beats) {
        const b = whole(beat), at = now + b.ms;
        if (b.hand) handT = at;
        now = at + b.waited; clock(at, b.rested);
        for (const frame of frames.splice(0)) frame(at);
        now = at + b.late; handover(at, b.late, b.lag ?? b.late);
        if (b.still) meter.syncMon.idle(at, b.still === true ? '' : b.still);
        else if (b.draw) { drawn = b; stream = b.stream; draw(at); now = Math.max(now, at + b.script); end(); if (b.queue) loop.later('on-beats', () => { now += b.queue; }); }
        else { meter.syncMon.paced(at); drawn = b; draw(at); }      // (the loop has such a beat for its queue)
        now = at;
        if (b.rest) meter.endStreak(b.stream);
      }
      return page;
    },
    byHand(ms, { script = 2 } = {}) {
      const was = now;
      now += ms;
      meter.recordFrame('surface', now, pace);
      now += script; end();
      now = was;                                             // (the next beat counts from the last one)
      return page;
    },
    hide(ms) {
      sight(true, ms);
      meter.endStreak();                                     // (as the page does when it hears it: page-boot.js, onHide)
      return sent('hidden');
    },
    show(ms) { sight(false, ms); return page; },
  };
  return page;
}
