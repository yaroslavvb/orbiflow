// clock-rate.js — the rate at which the browser's frame clock beats, told from the beats themselves: one of the rates
// that screens have where it is near one, and else the number as it is. The sync monitor (vsync.js) asks it.
//
// Beside that rate, which a page that is slow brings down with it, it says what THE SCREEN gives, where the beats leave no
// doubt of it (screenHz). A picture's time on the page is the best that its pacer can do there: 20 ms on a screen of 100 Hz,
// 22.2 on one of 90, and 33.3 on a phone that saves its battery, whose browser gives a page 30 frames a second. Until Wed
// 23 Dec 2026 the meter knew it of 48 and 50 Hz alone, and an even stream on the others lost a picture in five, in three or
// for each that it showed, for ever: some 6,900 in the telemetry of 12 to 23 Dec, on two screens of 100 Hz and two phones.
// There is no doubt
//   by a STEADY beat with TIME TO SPARE in it, in a browser that gives a frame its refresh's time: 58 Hz and more, whatever
//   the rate; and 48, 50 and 56 as long as no faster beat was ever met. (A page that is slow can beat as steadily: a script
//   of 9 ms at an even 80 on a screen of 240 Hz, one of 18 ms at an even 48 on one of 144. But it has no time to spare. So
//   an even 48 without any is only supposed to be the screen's, until the clock is heard or until some beats are no whole
//   number of its refreshes: then the pictures are counted again.)
//   by the beats with NOTHING DRAWN for them, in any browser: a page that is slow has them at the screen's own pace. The
//   page asks for some when a motion ends in which its beat was a slow one (page-meter.js, hearClock). (Not where it is busy
//   with something else then: Chrome calls it late, and work of 33 ms on end would be a screen of 30 Hz.)
//   by THIRTY EVEN BEATS a second, for two seconds, though the page was through with its pictures in good time, script and
//   card: some motions never end (the Jets', and both of those phones showed them). Only as long as no faster beat was ever
//   met, and in WebKit: it asks for no frame while the card has two pictures to do, so a card that is slow is found at
//   work at every beat (tried on Tue 22 Dec 2026, card-pace.js).

const CLOCK_KEEP = 60;
const CLOCK_SHARE = 0.15;
const CLOCK_FIRST = 16;
const CLOCK_REST_MS = 100;
const CLOCK_RATES = [24, 25, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240];
const CLOCK_HIGH_HZ = 126;
const CLOCK_HIGH_MIN_MS = 1000 / CLOCK_HIGH_HZ;
const CLOCK_FAST_UP_MIN_MS = 6.5;
const CLOCK_FAST_UP_MAX_MS = 10.5;
const CLOCK_FAST_UP_STREAK = 5;
const CLOCK_FAST_UP_HOLD_TICKS = 10;
const SLOW_SCREENS = [48, 50, 56]; // Hz: the screens under 60 that their steady beat alone tells
const EVEN_MS = 1;                 // the middle half of the times between the beats is this much alike: a steady beat
const STRAY_MS = 2, STRAYS = 2;    // a slow screen is not supposed where more beats than so many, of the last sixty, are this far from a whole number of its refreshes,
const SUPPOSE_BEATS = 500;         // nor later than this: the monitor still has every picture until then, and can count them again
const SAME_RATE = 0.03;            // two rates that are this share apart are one: 59.94 and 60, 118 and 120
const EMPTY_FROM = 3, EMPTY_BEATS = 5, EMPTY_ALIKE_MS = 3;   // so many beats on end with nothing drawn, this much alike, are the screen's own; the first two after a picture may have waited for it
const EMPTY_MAX_MS = 43;           // no screen is slower than 24 Hz: a clock that is has been slowed (a covered window's, about 8)

/** The mean of those of the sorted times `s` that are near `seed`, looked for again about each mean that it gives. */
function recenter(s, seed, loMul = 0.65, hiMul = 1.45, passes = 3) {
  let c = seed;
  for (let pass = 0; pass < passes; pass++) {
    const lo = loMul * c, hi = hiMul * c;
    let sum = 0, k = 0;
    for (let i = 0; i < s.length && s[i] <= hi; i++) if (s[i] >= lo) { sum += s[i]; k++; }
    if (k > 0) c = sum / k;
  }
  return c;
}

/** The time between two beats from the pairs that follow each other, each by its half sum; `c` where they are too few. */
function fromPairs(pairs, c) {
  if (pairs.length < 4) return c;
  pairs.sort();
  return recenter(pairs, pairs[Math.max(2, Math.floor(0.25 * (pairs.length - 1)))], 0.75, 1.25, 1);
}

/**
 * `capHz`: the fastest that this browser's clock can beat. `ownTime`: whether it gives a frame its refresh's time (rhythm.js),
 * so that a steady beat is the screen's; `slowScreens`: whether that holds under 60 Hz too (vsync.js, defaultSlowScreens).
 * `onScreen(first)` is called when the screen's rate is told anew; `first`: the clock had been the same all along.
 */
export function createClockRate({ capHz, ownTime = true, slowScreens, onScreen = () => {} }) {
  const tickGaps = new Float64Array(CLOCK_KEEP), tickSort = new Float64Array(CLOCK_KEEP), tickPairSort = new Float64Array(CLOCK_KEEP);
  const tickCont = new Uint8Array(CLOCK_KEEP), tickSpare = new Uint8Array(CLOCK_KEEP), tickThrough = new Uint8Array(CLOCK_KEEP);
  let tickLast = 0, tickN = 0, tickHead = 0, tickSince = 0, tickHz = 0, tickBroken = true;
  let fastUpStreak = 0, fastUpSum = 0, fastUpHold = 0;
  let knownHz = 0, screenHz = 0, told = false, steady = false;
  let supposing = false, refuted = false, beats = 0;
  let fastest = 0;                                                 // the fastest that it was found to beat at, of 58 Hz and more
  let empties = 0, emptySum = 0, emptyLo = 0, emptyHi = 0;         // the beats on end with nothing drawn: how many, and their times

  const snapClockHz = (estRaw, hasFastBeats = false) => {
    const est = estRaw > capHz ? capHz : estRaw;
    let near = CLOCK_RATES[0];
    for (const r of CLOCK_RATES) {
      if (r > capHz) break;
      if (Math.abs(r - est) < Math.abs(near - est)) near = r;
    }
    const tol = hasFastBeats && (near === 60 || near === 120) ? 0.06 : 0.05;
    const got = Math.abs(near - est) <= tol * near ? near : Math.round(est);
    return got > capHz ? capHz : got;
  };

  /**
   * The screen's rate is told, by its steady beat or by empty ones: `est` Hz, or the one of the list that is so near (59.94
   * is 60). `supposed`: it may be another still, and then its first telling is to come.
   */
  function tell(est, bySteady, supposed = false) {
    const near = CLOCK_RATES.reduce((a, b) => (Math.abs(b - est) < Math.abs(a - est) ? b : a)), hz = Math.abs(near - est) <= SAME_RATE * near ? near : est;
    const first = !told && fastest < Math.max(58, 1.08 * hz);
    steady = bySteady; supposing = supposed;
    if (!supposed) told = true;
    if (hz >= 58) fastest = Math.max(fastest, hz);
    if (Math.abs(hz - screenHz) <= SAME_RATE * hz) return;
    if (hz < 58 && tickHz > 1.08 * hz) tickN = tickHead = tickSince = 0;      // (what beat before was another clock: a phone has begun to save its battery)
    screenHz = hz;
    onScreen(first);
  }

  /** A beat `dt` after the one before it, the `n`th on end since a picture was drawn. */
  function emptyBeat(dt, n) {
    if (n < EMPTY_FROM || dt > EMPTY_MAX_MS) { empties = 0; return; }
    if (!empties || Math.max(emptyHi, dt) - Math.min(emptyLo, dt) > EMPTY_ALIKE_MS) { empties = emptySum = 0; emptyLo = emptyHi = dt; }
    empties++; emptySum += dt; emptyLo = Math.min(emptyLo, dt); emptyHi = Math.max(emptyHi, dt);
    if (empties >= EMPTY_BEATS) tell(Math.min(capHz, (1000 * empties) / emptySum), false);
  }

  const settleOn = (got) => { tickHz = got; knownHz = CLOCK_RATES.includes(got) ? got : 0; return true; };

  /** The rate that the times between the beats tell: `s`, sorted. */
  function measured(s) {
    const n = s.length;
    let c = recenter(s, s[Math.max(3, Math.floor(CLOCK_SHARE * (n - 1)))]);
    if (1000 / c > CLOCK_HIGH_HZ) {
      let tightN = 0, pairN = 0, fastPairs = 0;
      const loT = 0.85 * c, hiT = 1.15 * c, hiP = 1.2 * c;
      for (let i = 0; i < n && s[i] <= hiT; i++) if (s[i] >= loT) tightN++;
      const start = n < CLOCK_KEEP ? 0 : tickHead;
      for (let i = 1; i < n; i++) {
        const idx = (start + i) % CLOCK_KEEP;
        if (!tickCont[idx]) continue;
        const g0 = tickGaps[(start + i - 1) % CLOCK_KEEP], g1 = tickGaps[idx];
        tickPairSort[pairN++] = 0.5 * (g0 + g1);
        if (g0 <= hiP && g1 <= hiP) fastPairs++;
      }
      const pairs = tickPairSort.subarray(0, pairN);
      if (tightN < Math.max(12, Math.ceil(0.5 * n))) {
        let firstSlow = 0;
        while (firstSlow < n && s[firstSlow] < CLOCK_HIGH_MIN_MS) firstSlow++;
        c = firstSlow < n ? recenter(s, s[firstSlow + Math.floor(CLOCK_SHARE * (n - 1 - firstSlow))], 0.55, 1.45) : fromPairs(pairs, c);
      } else if (fastPairs < Math.max(6, Math.floor(0.25 * n))) c = fromPairs(pairs, c);
    }
    let est = 1000 / c, fast120N = 0, fast120Sum = 0, slow60N = 0;
    for (let i = 0; i < n; i++) {
      const g = s[i];
      if (g >= 7.0 && g <= 9.4) { fast120N++; fast120Sum += g; }
      else if (g >= 14.5 && g <= 19.0) slow60N++;
    }
    if (est > 75 && est < 120 && fast120N >= Math.max(4, Math.ceil(CLOCK_SHARE * n))
      && (slow60N >= 2 || (est > 100 && fast120N >= Math.ceil(0.35 * n)))) est = 1000 / recenter(s, fast120Sum / fast120N, 0.80, 1.20);
    return snapClockHz(est, fast120N >= 4);
  }

  /**
   * A beat, by the time of the refresh it is for; `empty`: so many beats on end were there since a picture was drawn;
   * `spare`: the page did little since the beat before; `through`: it had drawn a picture then, and script and card are known
   * to have been through with it in good time. True where the rate that it beats at changes with it.
   */
  function tick(at, empty = 0, spare = true, through = false) {
    const dt = at - tickLast;
    if (!(tickLast > 0) || dt < 0 || dt > CLOCK_REST_MS) {
      tickLast = at; tickBroken = true; empties = 0;
      fastUpStreak = 0; fastUpSum = 0; fastUpHold = 0;
      return false;
    }
    if (dt < 3.6) return false;
    tickLast = at;
    beats++;
    emptyBeat(dt, empty);
    tickGaps[tickHead] = dt;
    tickCont[tickHead] = tickBroken ? 0 : 1;
    tickSpare[tickHead] = spare ? 1 : 0; tickThrough[tickHead] = through ? 1 : 0;
    tickBroken = false;
    tickHead = (tickHead + 1) % CLOCK_KEEP;
    if (tickN < CLOCK_KEEP) tickN++;
    tickSince++;
    if (dt >= CLOCK_FAST_UP_MIN_MS && dt <= CLOCK_FAST_UP_MAX_MS) {
      fastUpStreak++; fastUpSum += dt;
    } else {
      fastUpStreak = 0; fastUpSum = 0;
    }
    if (fastUpHold > 0) fastUpHold--;
    if (tickN >= CLOCK_FIRST && tickHz > 0 && tickHz < 100 && fastUpStreak >= CLOCK_FAST_UP_STREAK) {
      const gotFast = snapClockHz(Math.min(120, 1000 / (fastUpSum / fastUpStreak)));
      if (gotFast > tickHz) {
        tickSince = 0; fastUpHold = CLOCK_FAST_UP_HOLD_TICKS;
        return settleOn(gotFast);
      }
    }
    if (tickN < CLOCK_FIRST || tickSince < 4) return false;
    tickSince = 0;
    const s = tickSort.subarray(0, tickN);
    s.set(tickGaps.subarray(0, tickN));
    s.sort();
    const got = measured(s);
    if (got < tickHz && fastUpHold > 0) return false;
    if (got >= 58) fastest = Math.max(fastest, got);
    // A screen of 48 or 50 Hz draws all that it can show: its refresh is a picture's time. Told from a page that is slow by the
    // steadiness of its beat, and only while no beat of 58 Hz or more was ever seen: for sure where a quarter of the beats have
    // time to spare in them, and supposed where they have not. (The usual beat is asked, not the mean: a page on a screen of
    // 240 Hz that has 16.7 ms mostly and 20.8 now and then is at 56 by its mean.)
    const from = tickN >> 2, to = tickN - 1 - from, stray = (hz) => s.filter((g) => Math.abs(g - Math.round((g * hz) / 1000) * (1000 / hz)) > STRAY_MS).length > STRAYS;
    let sum = 0, spares = 0, throughs = 0;
    for (let i = from; i <= to; i++) sum += s[i];
    for (let i = 0; i < tickN; i++) { spares += tickSpare[i]; throughs += tickThrough[i]; }
    const usual = (1000 * (to - from + 1)) / sum, even = s[to] - s[from] <= EVEN_MS && Math.abs(usual - got) <= 0.05 * got, spared = 4 * spares >= tickN;
    if (supposing && stray(screenHz)) {
      supposing = false; refuted = true;
      screenHz = 0; onScreen(true);
    } else if (even && got >= 58 && ownTime && spared && tickN === CLOCK_KEEP) tell(usual, true);
    else if (even && slowScreens && SLOW_SCREENS.includes(got) && !(fastest > 0) && (spared || (!refuted && beats < SUPPOSE_BEATS && !stray(usual)))) tell(usual, true, !spared);
    else if (got === 30 && !(fastest > 0) && tickN === CLOCK_KEEP && 10 * throughs >= 9 * tickN && s[tickN - 4] - s[3] <= EMPTY_ALIKE_MS) tell(usual, false);
    else if (screenHz > 0 && 1000 / s[tickN >> 1] > 1.08 * screenHz) { screenHz = 0; onScreen(false); }      // (most of the beats are faster than that screen now)
    return got !== tickHz && settleOn(got);
  }

  return {
    tick,
    hz: () => tickHz,
    /** The rate where it is one that screens have, else 0; and the screen's own, where the beats have told it, else 0. */
    knownHz: () => knownHz,
    screenHz: () => screenHz,
    /** There is no doubt of it: a steady beat of 58 Hz or more told it. */
    sure: () => steady && screenHz >= 58,
  };
}
