// Count a missing submitted frame only between adjacent compositor reports.
// A gap in ScreenCaptureKit, an unreadable code, or an unknown display rate
// cannot prove a miss. A 60 fps page on a 120 Hz display normally repeats
// each code, so a repeat alone never counts against the page.
export function displayCadence() {
  let beat = 0, previous = null;
  const counts = { frames: 0, idle: 0, repeats: 0, gaps: 0, missing: 0 };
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
    if (delta < 2) return [];
    counts.missing += delta - 1;
    return Array.from({ length: delta - 1 }, (_, i) => (prior.code + i + 1) & 65535);
  }
  return { read, counts };
}
