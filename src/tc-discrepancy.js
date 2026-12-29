// Time + Color acts in solver space. A comparison of two screen patches
// would also measure the user's turn, the chart and the camera shutter.
import { tcRecolour } from './jets.js';
import { makeTcProbes } from './tc-probes.js';

const INTERVAL = 250;       // real milliseconds, at most four looks per second
const MAX_BRACKET = 0.45;   // solver seconds, don't bridge a stalled readback
const KEEP = 64;            // 32 KiB, including the three carried columns
const rounded = x => Math.round(100 * x) / 100;

function past(history, at) {
  for (let i = history.length - 1; i >= 0; --i) {
    const a = history[i];
    if (Math.abs(a.clock - at) < 1e-5) return { a: a.bytes, b: a.bytes, f: 0 };
    if (a.clock > at) continue;
    const b = history[i + 1];
    if (!b || b.clock - a.clock > MAX_BRACKET) return null;
    return { a: a.bytes, b: b.bytes, f: (at - a.clock) / (b.clock - a.clock) };
  }
  return null;
}

// A row compares D(x, t) with the expected ink at g^-1 x, t - lag.
// tcRecolour estimates the ink from hue, so mixed dye is approximate.
// Compare only rows with some visible ink on at least one side. A
// missing counterpart counts. A blank grid is not evidence of a match.
// What the ink was a beat ago, its colours a step on, is a pair like any
// other, and not one of an offset: the delayed ones and their greatest lag
// are the offsets' alone, each less than a beat, as who reads them expects.
function compare(plan, history, clock, bytes) {
  let pairs = 0, sum = 0, delayed = 0, delaySum = 0;
  const groups = Math.ceil(plan.slots.length / 3);
  for (const [i, slot] of plan.slots.entries()) {
    const bracket = past(history, clock - slot.lag);
    if (!bracket) return null;
    const { a, b, f } = bracket;
    const before = k => (a[k] + (b[k] - a[k]) * f) / 255;
    let used = 0;
    for (let r = Math.floor(i / 3); r < plan.count; r += groups) {
      const j = 16 * r, k = j + 4 * (i % 3 + 1);
      if (!bytes[j + 3] || !a[k + 3] || !b[k + 3]) continue;
      const rgb = [before(k), before(k + 1), before(k + 2)];
      if (Math.max(bytes[j], bytes[j + 1], bytes[j + 2], 255 * Math.max(...rgb)) < 2) continue;
      const ink = tcRecolour(slot.perm.length, rgb, slot.perm);
      let d = 0;
      for (let c = 0; c < 3; c++) d += Math.abs(bytes[j + c] - 255 * ink[c]) / 3;
      sum += d; pairs++; used++;
      if (slot.lag > 0 && !slot.isBeat) { delayed++; delaySum += d; }
    }
    if (!used) return null;
  }
  return { sum, pairs, delayed, delaySum };
}

export function createTcDiscrepancy({ onReading, probes = makeTcProbes } = {}) {
  let run, due = 0, totals;
  function reset() {
    // A transport flush ends only the summary. Retain the short local
    // history for a gesture starting just before a new episode.
    totals = { samples: 0, pairs: 0, sum: 0, peak: 0, moving: 0, moveSum: 0, delayed: 0, delaySum: 0, maxLag: 0 };
  }
  reset();
  function interrupt() {
    if (run) onReading?.(null);
    run = null;
  }

  function request(t, { domain, clock, epoch }, moving) {
    const hold = domain?.tc?.hold;
    if (!hold || !Number.isFinite(clock) || !Number.isFinite(t)) { interrupt(); return null; }
    if (run && (run.domain !== domain || run.hold !== hold || run.epoch !== epoch || clock < run.clock || t < run.t)) interrupt();
    if (t < due) return null;
    due = t + INTERVAL;
    if (!run) {
      const { domCenter: c, domHalf: h, rBox } = domain;
      const plan = probes(domain, { cx: c?.[0] ?? 0, cy: c?.[1] ?? 0,
        hx: h?.[0] ?? (rBox || 0.96), hy: h?.[1] ?? (rBox || 0.96) });
      run = { domain, hold, epoch, plan, history: [], clock: -Infinity, t, lastRead: t };
    }
    const state = run, { plan, history } = state;
    if (!plan) return null;
    if (t - state.lastRead > 1000) onReading?.(null);
    if (clock === state.clock) return null;
    state.clock = clock; state.t = t;
    const out = totals;
    return { tcPoints: plan.uv, receive(bytes) {
      if (state !== run || bytes?.length !== 512 || clock <= history.at(-1)?.clock) return;
      state.lastRead = t;
      history.push({ clock, bytes });
      if (history.length > KEEP) history.shift();
      if (out !== totals) return;
      const v = compare(plan, history, clock, bytes);
      if (!v) { onReading?.({ warming: true }); return; }
      const error = v.sum / v.pairs;
      onReading?.({ error });
      out.samples++; out.sum += v.sum; out.pairs += v.pairs;
      out.peak = Math.max(out.peak, error);
      if (moving) { out.moving += v.pairs; out.moveSum += v.sum; }
      out.delayed += v.delayed; out.delaySum += v.delaySum;
      for (const s of plan.slots) if (!s.isBeat) out.maxLag = Math.max(out.maxLag, s.lag);
    } };
  }
  function snapshot() {
    const { samples, pairs, peak, sum, moving, moveSum, delayed, delaySum, maxLag } = totals;
    return samples ? { samples, pairs, error: rounded(sum / pairs), peak: rounded(peak),
      moving, ...(moving && { moveError: rounded(moveSum / moving) }),
      ...(moving < pairs && { stillError: rounded((sum - moveSum) / (pairs - moving)) }),
      delayed, ...(delayed && { delayError: rounded(delaySum / delayed), maxLag }) } : null;
  }
  return { request, snapshot, reset, interrupt };
}
