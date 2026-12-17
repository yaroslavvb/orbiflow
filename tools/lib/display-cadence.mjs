// Count a missing submitted frame only between adjacent compositor reports.
// A gap in ScreenCaptureKit, an unreadable code, or an unknown display rate
// cannot prove a miss. A 60 fps page on a 120 Hz display normally repeats
// each code, so a repeat alone never counts against the page.
export function displayCadence() {
  let beat = 0, previous = null;
  const counts = { frames: 0, idle: 0, repeats: 0, advances: 0, gaps: 0, missing: 0 };
  const missingCodes = new Set();
  function read(row) {
    if (row.t === 'ready') {
      beat = row.beatMs;
      previous = null;
      return [];
    }
    const idle = row.t === 'idle';
    const code = idle ? previous?.code : row.code;
    if ((!idle && row.t !== 'frame') || !Number.isInteger(code) || code < 0 || code > 65535 || !(row.ms > 0)) {
      counts.gaps++;
      previous = null;
      return [];
    }
    if (idle) counts.idle++;
    else counts.frames++;
    const prior = previous;
    previous = { ms: row.ms, code };
    if (!prior) return [];
    const elapsed = row.ms - prior.ms;
    const delta = (code - prior.code) & 65535;
    if (!(beat > 0 && elapsed > beat * 0.65 && elapsed < beat * 1.35) || delta > 8) {
      counts.gaps++;
      return [];
    }
    if (delta === 0) counts.repeats++;
    else counts.advances++;
    if (delta < 2) return [];
    counts.missing += delta - 1;
    const missing = Array.from({ length: delta - 1 }, (_, i) => (prior.code + i + 1) & 65535);
    for (const code of missing) missingCodes.add(code);
    return missing;
  }
  function verify(before, after) {
    // A stream of readable stamps may have no adjacent samples at all,
    // e.g. 60 Hz capture with a 120 Hz display bound.
    if (counts.advances < 30) throw new Error('Inconclusive display check (fewer than 30 adjacent advances)');
    const span = after.serial - before.serial;
    if (before.generation !== after.generation || !(span > 0 && span < 65536)) {
      throw new Error('Inconclusive display check (meter reset or ambiguous serial range)');
    }
    // A display can still be showing frames from before the first reading.
    // Count each distinct miss in (before, after] even if the meter declined
    // it. The page clock may already have charged that same picture.
    let required = 0;
    for (const code of missingCodes) if (((after.serial - code) & 65535) < span) required++;
    const skips = after.skips - before.skips;
    if (!(skips >= required)) throw new Error(`Missing display evidence in the meter (${skips} skips for ${required} missing frames)`);
    return required;
  }
  return { read, counts, verify };
}
