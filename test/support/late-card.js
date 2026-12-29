// late-card.js: a visit to a flow on a card that is late, played with the page's own pacer, its meter and its governor behind one another as on the page. The browser, the card and the screen are played: what the governor says of the picture is what the next one costs.
//
// The first of these visits was made on Fri 25 Dec 2026 for the iPad's minute of the evening before (2,939 pictures and 40 lost, while he painted into the Jets of 2∗32). Two things about WebKit are not known from outside, and so each is played in two ways: whether a frame waits until the card is
// through with the last picture or with all but the last (test/card-pace.test.js; the iPad's own times fit the first), and whether the screen beats 120 or 60 times. Chrome begins a frame at a refresh of the screen, and holds it back while the card has two pictures to do.
import { createGovernor } from '../../src/governor.js';
import { createSyncMonitor } from '../../src/vsync.js';
import { createMotionPacer } from '../../src/vendor/motion/motion-60hz.js';
import { attachFastStepUpPacer } from '../../src/loop.js';
import { resetFlags } from '../../src/flags.js';
import { clearForcedKnobs, defineKnob, getKnobs, knob, setKnobs } from '../../src/knobs.js';
import { SOFTER } from '../../src/plan-late.js';

export const IPAD = { renderer: 'Apple GPU', isPhone: false, isTouch: true, highResTablet: true, maxTextureSize: 16384 };
export const LAPTOP = { renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', isPhone: false, isTouch: false, maxTextureSize: 16384 };
export const PHONE = { renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', isPhone: true, isTouch: true, maxTextureSize: 16384 };
export const WAYS = [120, 60].flatMap((hz) => ['last', 'all but the last'].map((waitsFor) => ({ hz, waitsFor })));

/** Numbers from 0 to 1, the same ones for the same seed. */
export function dice(seed) {
  let v = seed;
  return () => { v = (v * 1103515245 + 12345) % 2147483648; return v / 2147483648; };
}
/**
 * What a picture takes a card that needs `ms` for a whole one, at a step of a softer picture (src/plan-late.js, SOFTER): the part `px` of it goes by the pixels, the part `ink` by the ink's grids, and the rest stays. At rest a quarter is the pixels' and two fifths the inks', in a drag more than half is
 * the pixels' (tools/perf/frame-passes.mjs on an M4 at the iPad's size, Mon 28 Dec 2026).
 */
export const costOf = (ms, step, { px = 0.25, ink = 0.4 } = {}) => ms * (1 - px - ink + px * SOFTER[step].size ** 2 + ink * SOFTER[step].ink ** 2);

const PAINTER = 'fluid-gl';
/**
 * `seconds` of a flow on `device`. The i-th picture takes the thread script(i) ms and the card card(i, step, second) ms, and the system holds the page for stall(i) ms after it, whatever the card does. `later`: [the second, the beats a second from then on]; `isWhole`: the picture is not made softer.
 * `rests`: [[from, to]] seconds in which nothing is drawn. Gives the steps, [the second, the step, why], the levels, the pictures ([when it was begun, the step]) and what was lost.
 */
export function visit({ device = IPAD, seconds = 60, hz = 120, waitsFor = 'last', card = (i, step) => costOf(4.3, step), script = () => 3.4, stall = () => 0, later = [Infinity, 0], isWhole = false, isFluid = true, rests = [], begin = null }) {
  resetFlags(); clearForcedKnobs();
  setKnobs(Object.fromEntries(Object.keys(getKnobs()).map((name) => [name, null])));
  defineKnob('fluid.pressureIters', [14, 10, 8, 6, 5, 4], 14);
  defineKnob('fluid.softer', SOFTER.map((_, k) => k), 0);
  const isWebKit = device === IPAD, isIos = device.isTouch && isWebKit;
  const mon = createSyncMonitor({ targetHz: 60, late: isWebKit, trust: false, maxClockHz: isIos ? 120 : Infinity, slowScreens: false });
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: isWebKit }), { maxClockHz: isIos ? 120 : Infinity });
  const START = 5000, steps = [], levels = [], pictures = [], lostBy = [];      // (lostBy: what was lost by the beginning of each second)
  let now = START, grid = START, free = 0, busy = 0, heldTill = 0, looks = 0, watches = 0;
  for (let k = 0; k < 40; k++) pacer.observeTs(1000 + (k * 1000) / hz);
  pacer.resetCadence();
  const second = () => Math.round((now - START) / 100) / 10;
  const gov = createGovernor({ ...device, search: '', hash: '', onSofterChange: (next, was, why) => steps.push([second(), SOFTER.indexOf(next), why]), onTierChange: (s) => levels.push([second(), s.tier, s.reason]) });
  begin?.(gov);
  const meter = { stats: () => Object.assign(mon.runStats(), { cardMs: 0, canTell: false }) };
  const done = (at) => { let k = pictures.length; while (k && pictures[k - 1].through > at) k--; return k; };
  // (WebKit: the page looks at its fences in every frame, and between them while that says too little, and while pictures are being lost it
  // watches the card besides: page-meter.js, lookAtCard and watchCard. `looks` and `watches`: when its two timers go off, 0 where one is not set)
  const look = (at) => { if (!isWebKit || !mon.cardWaits()) return; mon.cardThrough(PAINTER, done(at), at); if (mon.cardWaits() > 1 && !looks) looks = at + 2.3; };
  const watch = (at) => { watches = mon.cardWatched(PAINTER, done(at), at) ? at + 2.3 : 0; };
  const timersTill = (t) => {
    for (let at; (at = Math.min(looks || Infinity, watches || Infinity)) < t;) {
      if (at === looks) { looks = 0; look(Math.max(at, heldTill)); } else watch(Math.max(at, heldTill));
    }
  };
  while (now - START < 1000 * seconds) {
    const at = (now - START) / 1000, T = 1000 / (at < later[0] ? hz : later[1]), last = pictures.at(-1), rest = rests.find(([from, to]) => at >= from && at < to);
    if (rest) { now = START + 1000 * rest[1] + 1; grid = now; mon.rest('pattern'); mon.away(now); looks = watches = 0; continue; }
    grid += T;
    // (WebKit: the beat in between comes while the card is at work with the picture before, and the next picture's own waits for it. Chrome: a frame waits for a refresh at which the card has one picture to do at the most)
    const waited = waitsFor === 'last' && last && grid - last.grid > 12.5 ? last : pictures.at(-2), t = isWebKit ? Math.max(grid, waited?.through ?? 0, heldTill, busy) : grid;
    if (isWebKit ? t >= grid + T : grid < Math.max(heldTill, busy) || (pictures.at(-2)?.through ?? 0) > grid) continue;                                                  // (a beat that never came: the next one took its place)
    timersTill(t);
    now = t;
    if (lostBy[Math.floor(at)] === undefined) lostBy[Math.floor(at)] = mon.stats().lostPictures;
    look(t + 0.2);
    mon.clock(t, 0, 0.2);
    if (last) mon.handed(t, 0.6, 0.2);
    if (!pacer.step(t).draw) { mon.paced(t); continue; }
    const { hz: beat, div } = pacer.snapshot(), s = mon.frame('pattern', t, beat, div), i = pictures.length, sent = t + 0.6 + script(i);
    if (!isWebKit && last && last.through > t + 0.3) mon.cardBehind();
    const step = isWhole ? 0 : gov.tier >= 2 && !device.isPhone ? SOFTER.length - 1 : knob('fluid.softer'), through =      // (a tablet's level 2 has as few pixels as the last step)
      Math.max(free, sent) + card(i, step, (t - START) / 1000);
    free = through; busy = sent; heldTill = sent + stall(i);
    pictures.push({ grid, begun: t, sent, through, step });
    if (isWebKit) { mon.cardGiven(PAINTER, pictures.length, sent); if (!watches && t - mon.lostAt() < 4000) watches = sent + 2.3; }
    mon.ended(s, sent);
    gov.noteMotion(t, { workloadKey: 'a', hardMotion: false, isFluid });
    gov.sample(t, meter, { isFluid, inSight: !isWhole });
  }
  const lost = mon.stats().lostPictures, { cardLate } = mon.runStats();
  gov.dispose();
  const lostUntil = (second) => lostBy.slice(second).find((x) => x !== undefined) ?? lost, lostIn = (from, to) => lostUntil(to) - lostUntil(from);
  const between = pictures.slice(1).map((p, k) => p.begun - pictures[k].begun), drawnIn = (from, to) => pictures.filter((p) => p.begun >= START + 1000 * from && p.begun < START + 1000 * to);
  return {
    steps, levels, pictures, lost, cardLate, share: lost / (pictures.length + lost), lostIn, lostInTheLast: (secs) => lostIn(Math.ceil(seconds) - secs, Math.ceil(seconds)),
    /** Of the stretch: how many pictures a second, how many lost in a thousand, and the middle time from one to the next, ms. */
    of(from, to) { const n = drawnIn(from, to), l = lostIn(from, to), gaps = n.slice(1).map((p, k) => p.begun - n[k].begun).sort((a, b) => a - b); return { hz: n.length / (to - from), lostPer1000: (1000 * l) / (n.length + l), middle: gaps[gaps.length >> 1] }; },
    between, step: steps.at(-1)?.[1] ?? 0,
  };
}
export const said = (r) => `lost ${r.lost.toFixed(1)}, the card late ${r.cardLate} times, steps ${JSON.stringify(r.steps)}, levels ${JSON.stringify(r.levels)}`;
