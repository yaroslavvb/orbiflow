// governor-window.js — the last three seconds of the skip meter as the quality governor (governor.js) reads them: the meter's
// counters at the look before, a ring of six buckets for what came between two looks, and their sums. A look makes nothing:
// the ring and every record are kept.

/**
 * The window of one governor. `C`: its constants (GOVERNOR_CONSTANTS). `look` is what one look at the meter says, in one record
 * that every lever of a look is handed (src/plan-governor.js): the governor calls `read`, then has the plan fill in which of
 * the late frames count, then calls `add`.
 */
export function createSkipWindow(C) {
  const CAP = C.WINDOW_BUCKETS;
  const frames = new Int32Array(CAP), denom = new Int32Array(CAP), gpuSkips = new Int32Array(CAP), clockSkips = new Int32Array(CAP), lost = new Int32Array(CAP);
  let head = 0, count = 0;

  // The meter's counters, as the look before found them and as this one does; `synced`: there was a look before to count from.
  const counters = () => ({ frames: 0, shown: 0, skips: 0, gpuShownSkips: 0, clockSkips: 0, lost: 0, cardLate: 0, atWork: 0, cardSeen: 0, by: '' });
  let last = counters(), now = counters();
  let synced = true, lastAt = -Infinity;

  const look = {
    // what came since the look before, and the meter's word for who counts it
    curBy: '', dFrames: 0, dShown: 0, dSkips: 0, dGpuShownSkips: 0, dClockSkips: 0,
    // the pictures lost in it (a run of late frames is one skip above, however many pictures it cost), and what the card took for a
    // picture, on the average: 0 where the browser does not tell, or the painter in sight does not ask it (`canTell`: it could); and
    // how often the card was late, however much was lost each time; how many pictures were begun while it was at work with the one
    // before (-1: this browser cannot say, WebKit); and with how many it is known how soon it was through (0 but in WebKit)
    dLost: 0, cardMs: 0, canTell: false, dCardLate: 0, dAtWork: -1, dCardSeen: 0,
    // which of it counts, and as what (skipEvidence)
    byShown: false, byHandover: false, touchNow: false, isDesktopIgpu: false, allowClock: false, bucketDenom: 0, bucketClockSkips: 0, bucketGpuSkips: 0,
    // the window's sums, this look included, and the share of its frames that came late by the card
    winFrames: 0, winDenom: 0, winGpuSkips: 0, winClockSkips: 0, winLost: 0, gpuSkipRate: 0,
    // what the levers read beside it
    C, gpuInfo: null, isFluid: true,
  };

  const win = {
    look, isEarly, read, add, reset,
    calmFrames: 0,                             // how long the motion has been calm, in frames (a step up waits for it)
    skipPct: 0,                                // the share of late frames at the last look, in percent, for the snapshot
  };

  function clearRing() {
    head = 0; count = 0;
    frames.fill(0); denom.fill(0); gpuSkips.fill(0); clockSkips.fill(0); lost.fill(0);
  }

  /** The window begins again. `resetPct`: with no share to tell; `unsync`: and with the counters of the next look as its first. */
  function reset({ resetPct = false, unsync = false } = {}) {
    clearRing();
    win.calmFrames = 0;
    if (resetPct) win.skipPct = 0;
    if (unsync) { synced = false; lastAt = -Infinity; }
  }

  /** Whether the look before is less than half a second gone. */
  function isEarly(ts) { return synced && lastAt > -Infinity && ts - lastAt < C.SAMPLE_INTERVAL_MS; }

  function readCounters(st) {
    now.frames = st.frames | 0;
    now.shown = st.shown | 0;
    now.skips = st.skips | 0;
    now.gpuShownSkips = Number.isFinite(st.gpuShownSkips) ? (st.gpuShownSkips | 0) : (st.inTimeSkips | 0);
    now.clockSkips = Number.isFinite(st.clockSkips)
      ? (st.clockSkips | 0)
      : (st.causes && Number.isFinite(st.causes.clock) ? (st.causes.clock | 0) : 0);
    now.lost = st.lost | 0;
    now.cardLate = st.cardLate | 0;
    now.atWork = Number.isFinite(st.atWork) ? st.atWork | 0 : -1;
    now.cardSeen = st.cardSeen | 0;
    now.by = typeof st.by === 'string' ? st.by : '';
  }

  // The next look counts from these counters.
  function keepCounters(ts) {
    const free = last;
    last = now; now = free;
    lastAt = ts;
  }

  /** What the meter (`st`, its counters) counted since the look before, into `look`. Gives false where that is nothing. */
  function read(st, ts) {
    readCounters(st);
    if (!synced) { keepCounters(ts); synced = true; return false; }
    // Handle syncMon.reset() cleanly without negative deltas.
    if (now.frames < last.frames || now.skips < last.skips || now.shown < last.shown || now.clockSkips < last.clockSkips) {
      keepCounters(ts);
      reset();
      return false;
    }
    // (another word counts the frames, or nobody has looked for a while: the buckets do not go together)
    if ((last.by && now.by && now.by !== last.by) || (lastAt > -Infinity && ts - lastAt > C.STALE_GAP_MS)) clearRing();

    look.curBy = now.by;
    look.dFrames = now.frames - last.frames;
    look.dShown = now.shown - last.shown;
    look.dSkips = now.skips - last.skips;
    // vsync.js can decrement gpuShownSkips by 1 when a late/heavy witness merges into an existing skip.
    look.dGpuShownSkips = Math.max(0, now.gpuShownSkips - last.gpuShownSkips);
    look.dClockSkips = now.clockSkips - last.clockSkips;
    // (and it takes losses back, where a screen's beat turns out to be another than the one they were counted by)
    look.dLost = Math.max(0, now.lost - last.lost);
    look.dCardLate = Math.max(0, now.cardLate - last.cardLate);
    look.dAtWork = now.atWork < 0 ? -1 : Math.max(0, now.atWork - Math.max(0, last.atWork));
    look.dCardSeen = Math.max(0, now.cardSeen - last.cardSeen);
    look.cardMs = st.cardMs > 0 ? st.cardMs : 0;
    look.canTell = !!st.canTell;
    keepCounters(ts);
    return look.dFrames > 0 || look.dShown > 0;
  }

  /** The look goes into the ring, in the oldest one's place once it is full, and the window is summed again. */
  function add() {
    frames[head] = look.dFrames;
    denom[head] = look.bucketDenom;
    gpuSkips[head] = look.bucketGpuSkips;
    clockSkips[head] = look.bucketClockSkips;
    lost[head] = look.dLost;
    head = (head + 1) % CAP;
    if (count < CAP) count++;

    look.winFrames = 0; look.winDenom = 0; look.winGpuSkips = 0; look.winClockSkips = 0; look.winLost = 0;
    for (let i = 0; i < count; i++) {
      look.winFrames += frames[i];
      look.winDenom += denom[i];
      look.winGpuSkips += gpuSkips[i];
      look.winClockSkips += clockSkips[i];
      look.winLost += lost[i];
    }
  }

  return win;
}
