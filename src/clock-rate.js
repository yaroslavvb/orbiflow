// clock-rate.js — the rate at which the browser's frame clock beats, told from the beats themselves: one of the rates
// that screens have where it is near one, and else the number as it is. The sync monitor (vsync.js) asks it.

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
const SLOW_SCREENS = [48, 50];   // Hz: the screens under 60; any other beat under it is the page's own slowness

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
 * `capHz`: the fastest that this browser's clock can beat. `slowScreens`: whether it can say that the screen is one of 48 or
 * 50 Hz (vsync.js, defaultSlowScreens); `onSlowScreen` is called when it says so first.
 */
export function createClockRate({ capHz, slowScreens, onSlowScreen }) {
  const tickGaps = new Float64Array(CLOCK_KEEP), tickSort = new Float64Array(CLOCK_KEEP), tickPairSort = new Float64Array(CLOCK_KEEP);
  const tickCont = new Uint8Array(CLOCK_KEEP);
  let tickLast = 0, tickN = 0, tickHead = 0, tickSince = 0, tickHz = 0, tickBroken = true;
  let fastUpStreak = 0, fastUpSum = 0, fastUpHold = 0;
  let met60 = false, slowHz = 0, knownHz = 0;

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

  /** A beat, by the time of the refresh it is for. True where the rate that is told changes with it. */
  function tick(at) {
    const dt = at - tickLast;
    if (!(tickLast > 0) || dt < 0 || dt > CLOCK_REST_MS) {
      tickLast = at; tickBroken = true;
      fastUpStreak = 0; fastUpSum = 0; fastUpHold = 0;
      return false;
    }
    if (dt < 3.6) return false;
    tickLast = at;
    tickGaps[tickHead] = dt;
    tickCont[tickHead] = tickBroken ? 0 : 1;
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
    // (a screen of 48 or 50 Hz draws all that it can show: its refresh is a picture's time. Told from a page that is slow
    // by the steadiness of its beat, only while no beat of 58 Hz or more was ever seen, and only where the browser's
    // time of a frame is the screen's: defaultSlowScreens)
    if (got >= 58) met60 = true;
    else if (slowScreens && SLOW_SCREENS.includes(got) && s[Math.floor(0.75 * (tickN - 1))] - s[Math.floor(0.25 * (tickN - 1))] <= 1) { if (!met60 && !slowHz) onSlowScreen(); slowHz = got; }
    else slowHz = 0;
    return got !== tickHz && settleOn(got);
  }

  return {
    tick,
    hz: () => tickHz,
    /** The rate where it is one that screens have, else 0; and that of a slow screen, else 0. */
    knownHz: () => knownHz,
    slowHz: () => (met60 ? 0 : slowHz),
  };
}
