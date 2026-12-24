import { checkOutlines } from './unfold-outline-check.js';
import { readSeamSites } from './unfold-probe.js';
import { readUnfoldSeams } from './unfold-seams.js';

// Inspect actual submissions after the draw. Stay off the renderer's
// clock: no extra draws, no reads during camera exposure or playback.
// Always inspect arrival at a stop, even just after another check.
//
// Under a print that flows (the Jets) every picture is a still. In
// Chrome 150 to 160 the fetch of a reading waits for all that the card
// has in hand, whatever its fence says: up to 0.17 s on an M4, at every
// 0.4 s (Wed 23 Dec 2026). The lines do not flow, so the sheet is read
// once when it has come to rest. That reading stands until the sheet
// moves, also for a record that begins meanwhile.
const FLOWS_MS = 250;                   // a print this soon after another flows
export function createUnfoldSeamMeter({ inspect = checkOutlines, probe = readSeamSites } = {}) {
  let best, cancel, checks, lastAt, lastPhase, last, wasStill, epoch = 0, printedAt = -Infinity, rest = { read: null };
  function reset() {
    epoch++;
    cancel?.();
    cancel = best = null;
    wasStill = false;
    checks = lastPhase = 0;
    last = lastAt = -Infinity;
  }
  reset();
  // sheet, print: did the sheet take a step in this picture, and did it get a new print?
  function frame(info) {
    const { phase, at, now, gl, width, height, sheet, print } = info;
    if (!Number.isFinite(now)) return;
    const flows = print && now - printedAt < FLOWS_MS;
    if (print) printedAt = now;
    if (sheet || !flows) rest = { read: null };
    if (rest.read) {
      if (!best) { best = rest.read; checks = 1; }
      return;
    }
    const still = info.still && !(sheet && flows);
    const stop = at === 1000 || phase === 2;
    const settled = still && !wasStill;
    wasStill = still;
    if (!settled && phase === lastPhase && (!stop || at === lastAt) && now - last < 400) return;
    last = now; lastAt = at; lastPhase = phase;
    // (of a figure that the stage opens the outline comes with the picture: open-seams.js)
    const outline = info.outline ?? inspect(info);
    if (!outline) return;
    const { expected, missing, faint, sites } = outline;
    const value = readUnfoldSeams({ v: 1, phase, at, checks: checks + 1, expected, missing, faint, sampled: 0, weak: 0 });
    if (!value) return;
    checks++;
    const gaps = m => m.missing + m.faint;
    // Keep all counts on a single frame. An unsampled frame cannot
    // erase contrast evidence on a frame with the same number of gaps.
    function select() {
      if (!best || gaps(value) > gaps(best) ||
          (gaps(value) === gaps(best) && (value.sampled || !best.sampled))) best = value;
    }
    select();
    if (!still || !sites?.length || gaps(value) < gaps(best)) return;
    cancel?.();
    const token = epoch, here = rest;
    cancel = probe(gl, width, height, sites, result => {
      if (token !== epoch) return;
      value.sampled = result.sampled;
      value.weak = result.weak;
      here.read = value;
      select();
    });
  }
  return { frame, reset, snapshot: () => best && readUnfoldSeams({ ...best, checks }) };
}
