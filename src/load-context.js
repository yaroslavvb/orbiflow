// Context for an episode, never an adjustment to its measured skips.
// Compute Pressure reports state changes, not CPU usage or which process caused them.
// A foreground timer measures scheduling delay only. It can be late because of us.
const STATES = ['nominal', 'fair', 'serious', 'critical'];
const PRESSURE_INTERVAL = 1000;
const LAG_INTERVAL = 250;
const CARRY_MS = 5000;
const round = x => Math.round(x * 10) / 10;
const hundredths = x => Math.round(x * 100) / 100;

export function createLoadContext({ nav, win, doc, now }) {
  const device = {};
  // These values may be reduced or rounded by the browser. Never collect model,
  // process names or the contents of a long task.
  try {
    const n = nav?.hardwareConcurrency;
    if (Number.isInteger(n) && n > 0) device.logicalCores = Math.min(n, 256);
  } catch {}
  try {
    const n = nav?.deviceMemory;
    if (Number.isFinite(n) && n > 0 && n <= 256) device.memoryGiB = n;
  } catch {}

  let active = false, observer = null, timer = null, due = null, status = 'unsupported';
  let start = now(), visibleSince = start, lastAt = -Infinity, last = null, peak = -1, updates = 0;
  let samples = 0, late = 0, late16 = 0, maxLag = 0;
  // How much of a core the Mac's own compositor had, where a helper on that Mac tells it (screen.js): of this episode, and the last word of all.
  let macTold = 0, macSum = 0, macMost = 0, macLast = null, macAt = -Infinity;
  function reset(t = now()) {
    start = t;
    // Do not infer "healthy" from silence. Carry a recent state across a
    // quick view switch, never across a background or a long idle period.
    peak = lastAt <= t && t - lastAt <= CARRY_MS ? STATES.indexOf(last) : -1;
    updates = samples = late = late16 = maxLag = macTold = macSum = macMost = 0;
  }
  function consume(records) {
    for (const r of records) {
      const index = STATES.indexOf(r.state);
      if (r.source !== 'cpu' || index < 0 || !Number.isFinite(r.time)
          || r.time < visibleSince || r.time < lastAt || r.time > now() + 1) continue;
      lastAt = r.time;
      last = r.state;
      if (r.time >= start) {
        peak = Math.max(peak, index);
        updates++;
      } else if (start - r.time <= CARRY_MS && !updates) peak = index;
    }
  }
  function observe() {
    let current;
    const fail = e => {
      if (current !== observer) return;
      status = ['NotAllowedError', 'SecurityError'].includes(e?.name) ? 'blocked'
        : e?.name === 'NotSupportedError' ? 'unsupported' : 'error';
      try { current?.disconnect(); } catch {}
      observer = null;
    };
    try {
      const Observer = win?.PressureObserver;
      if (typeof Observer !== 'function' || (Array.isArray(Observer.supportedSources)
          && !Observer.supportedSources.includes('cpu'))) return;
      const policy = doc?.permissionsPolicy ?? doc?.featurePolicy;
      if (policy?.allowsFeature?.('compute-pressure') === false) { status = 'blocked'; return; }
      status = 'pending';
      current = new Observer(records => {
        if (active && current === observer && !doc?.hidden) consume(records);
      });
      observer = current;
      Promise.resolve(current.observe('cpu', { sampleInterval: PRESSURE_INTERVAL })).catch(fail);
    } catch (e) {
      if (current) fail(e);
      else status = 'error';
    }
  }
  function measureTimer() {
    if (due === null || due < start) return;
    const lag = Math.max(0, now() - due);
    samples++;
    if (lag >= 50) late++;
    if (lag >= 16) late16++;
    maxLag = Math.max(maxLag, lag);
    due = null;
  }
  function schedule() {
    due = now() + LAG_INTERVAL;
    timer = win.setTimeout(() => {
      timer = null;
      if (!active || doc?.hidden) return;
      // A callback due before this episode is not evidence against it.
      measureTimer();
      schedule();
    }, LAG_INTERVAL);
    timer?.unref?.();
  }
  function setActive(enabled) {
    const on = !!(enabled && win && !doc?.hidden && doc?.visibilityState !== 'hidden');
    if (on === active) return;
    active = on;
    if (timer !== null) win.clearTimeout?.(timer);
    timer = due = null;
    try { observer?.disconnect(); } catch {}
    observer = null;
    status = 'unsupported';
    lastAt = macAt = -Infinity;
    last = macLast = null;
    visibleSince = now();
    reset(visibleSince);
    if (on) {
      observe();
      if (typeof win.setTimeout === 'function') schedule();
    }
  }
  /** A word of the helper's: the share of the two seconds before it. */
  function noteCompositor(share) {
    macLast = share;
    macAt = now();
    macTold++;
    macSum += share;
    macMost = Math.max(macMost, share);
  }
  /** The mean and the highest of the episode's own words. One too short to have any goes by the one before it. */
  function compositor() {
    if (macTold) return { compositor: hundredths(macSum / macTold), compositorMax: hundredths(macMost) };
    return now() - macAt <= CARRY_MS ? { compositor: hundredths(macLast), compositorMax: hundredths(macLast) } : {};
  }
  function snapshot() {
    // A view switch can flush the episode before a blocked timer gets
    // control. Its lateness at flush is already a lower bound.
    if (due !== null && now() - due >= 16) measureTimer();
    try { if (observer?.takeRecords) consume(observer.takeRecords()); } catch {}
    // Only an update in this episode establishes its peak for the whole
    // episode. A carried reading must still be fresh when we report it.
    const observed = peak >= 0 && (updates > 0 || now() - lastAt <= CARRY_MS);
    return {
      v: 1, ...device,
      cpuStatus: observed ? 'observed' : last ? 'stale' : status,
      ...(observed ? { cpuPeak: STATES[peak], cpuLast: last } : {}),
      ...(last ? { cpuAgeMs: Math.max(0, Math.round(now() - lastAt)) } : {}),
      cpuUpdates: updates, lagSamples: samples, lagLate: late,
      ...(late16 ? { lagLate16: late16 } : {}),
      ...(samples ? { lagMaxMs: round(maxLag) } : {}),
      ...compositor(),
    };
  }
  return { reset, setActive, snapshot, noteCompositor };
}
