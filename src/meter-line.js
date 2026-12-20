// Fixed slots keep the top bar still while counts change.

/** A count of one takes the room of its plural: "1 skip " is as wide as "2 skips" where every letter is as wide as every other. */
export const evenCount = (t) => t === '1 hitch' ? t + '  ' : /^1 (skip|pop|ghost|ghost risk)$/.test(t) ? t + ' ' : t;

/** How many digits of room a count of skips, or of pops, has before it must move what stands after it. */
export const COUNT_DIGITS = 3;

/**
 * A count apart from its word, so that the number can stand in a slot of its own: "12 skips" is ['12', ' skips'],
 * and "1 skip" is ['1', ' skip '], its word as wide as the plural's. A text that does not begin with a whole number
 * and a space is itself, with no word.
 */
export function countParts(t) {
  const m = /^(\d+)( .*)$/.exec(evenCount(String(t)));
  return m ? [m[1], m[2]] : [String(t), ''];
}

// Keep optional readings after the core counts so alerts do not move them.
export function meterParts(f, palette, slots = true, compact = false) {
  const digits = slots ? COUNT_DIGITS : 0;
  const dot = [compact ? '·' : ' · ', 0, palette.muted];
  const parts = [[f.fps, 1, palette[f.fpsTone], digits], [' ' + f.fpsUnit, 0, palette.muted]];
  for (const [value, tone] of [[f.hitchText, f.hitchTone], [f.pops, f.popTone], [f.ghost, f.ghostTone]]) {
    if (!value) continue;
    const [count, word] = countParts(value);
    const paint = palette[tone || 'muted'];
    // Use the narrower body font for labels and reserve each plural's
    // measured width. A fixed-width ghost label squeezed the digit slots
    // out of the small card, moving every counter when a warning appeared.
    const label = word.trimEnd();
    const plural = label === ' hitch' ? ' hitches' : label + 's';
    parts.push(dot, [count, 1, paint, digits], [label, 0, paint, slots && count === '1' ? [plural] : 0]);
  }
  if (f.tcReading) parts.push(dot, ['TC ', 0, palette.muted], [f.tcReading, 1, f.tcReading === '…' ? palette.muted : palette.ink, 5]);
  return parts;
}

// Whitelist the same meter fields at episode capture and at ingestion.
// Missing observations are different from observed zeros.
export function readTopline(raw) {
  const out = {};
  if (typeof raw.paintedLine === 'string' && raw.paintedLine) out.paintedLine = raw.paintedLine.slice(0, 120);
  if (typeof raw.pageTimingOnly === 'boolean') out.pageTimingOnly = raw.pageTimingOnly;
  for (const key of ['screenHz', 'hitches', 'paintedHitches', 'lateStarts', 'screenSkips', 'ghostFrames']) {
    if (Number.isSafeInteger(raw[key]) && raw[key] >= 0) out[key] = raw[key];
  }
  if (['sharp', 'soft', 'blurry'].includes(raw.sharpnessGrade)) out.sharpnessGrade = raw.sharpnessGrade;
  return out;
}

/**
 * The room a part takes, how wide its own text is, and how far into its room the text begins.
 * measure(text, kind): a text's width in the font of that kind.
 */
export function partRoom(part, measure) {
  const own = measure(part[0], part[1]), slot = part[3];
  if (!slot) return { room: own, own, at: 0 };
  const wide = typeof slot === 'number' ? measure('0'.repeat(slot), part[1]) : Math.max(...slot.map((t) => measure(t, part[1])));
  const room = Math.max(own, wide);
  return { room, own, at: typeof slot === 'number' ? room - own : 0 };
}

/**
 * Where every part of a line stands: for each { left (where its room begins), x (where its text is drawn), room, own },
 * and the line's whole width. lead: what stands before the first part.
 */
export function placeLine(parts, measure, lead = 0) {
  let x = lead;
  const at = [];
  for (const p of parts) {
    const r = partRoom(p, measure);
    at.push({ left: x, x: x + r.at, room: r.room, own: r.own });
    x += r.room;
  }
  return { at, width: x };
}
