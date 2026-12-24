export const GENERATOR_MARK_FIELDS = Object.freeze(['samples', 'drawn', 'empty', 'sharp', 'exposed', 'ghostFrames']);

// These counts describe a subset of the same ghost window. A frame whose
// overlay could not be checked belongs to neither drawn nor empty. Nor does
// one of `hidden`: its marks lay under a canvas that covers them. That count
// came on Thu 24 Dec 2026 and is told only where it is not zero.
export function sanitizeGeneratorMarks(raw, ghostWindow) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Number.isSafeInteger(ghostWindow?.ghostSamples) || !Number.isSafeInteger(ghostWindow?.ghostFrames)) return null;
  const out = {};
  for (const key of GENERATOR_MARK_FIELDS) {
    if (!Number.isSafeInteger(raw[key]) || raw[key] < 0 || raw[key] > 10000000) return null;
    out[key] = raw[key];
  }
  const hidden = raw.hidden ?? 0;
  if (!Number.isSafeInteger(hidden) || hidden < 0) return null;
  if (hidden) out.hidden = hidden;
  if (!out.samples || out.samples > ghostWindow.ghostSamples || out.drawn + out.empty + hidden > out.samples
      || out.sharp + out.exposed > out.drawn || out.ghostFrames > out.sharp || out.ghostFrames > ghostWindow.ghostFrames) return null;
  return out;
}
