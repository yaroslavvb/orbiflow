// Native screenshot or scene pixels. Follow each RGB channel separately so that,
// for example, a blue ridge needn't cross a luminance threshold.
import { BAND_STEP as STEP, BAND_GROUPS, BAND_LINES } from '../tools/jerk-daily/lib/bands.mjs';
const SWING = 8;

// Re-arm at a swing of 8/255. A plateau counts once and tiny reversals
// in a smooth ramp do not split a ridge.
function turns(s) {
  const points = [];
  let high = 0, low = 0, going = 0;
  for (let i = 1; i < s.length; i++) {
    if (s[i] > s[high]) high = i;
    if (s[i] < s[low]) low = i;
    if (going >= 0 && s[high] - s[i] >= SWING) {
      points.push(high); going = -1; low = i;
    } else if (going <= 0 && s[i] - s[low] >= SWING) {
      points.push(low); going = 1; high = i;
    }
  }
  if (going) points.push(going > 0 ? high : low);
  return points;
}

// A stream's ink laid as one soft spot at every step of the fluid shows, where the picture is magnified, as a row of
// spots a step apart: to a line that runs with the stream, a train of shallow ridges at one pitch inside one bright
// run. His typed note of Sat 19 Dec 2026 named them ("when I zoom in … I see significant pixelation") where the
// page said "sharp" and counted neither a bright pair nor a wide contour: in his screenshot one blue stream carries
// eight ridges 20 px apart, 4 to 9 levels of 255 deep. A channel of a profile holds a train of ribs where RIB.peaks
// ridges or more follow one another, each RIB.swing above the valley before it and at least RIB.floor bright, each
// within RIB.even of the pitch of those before it, each valley keeping RIB.keep of the lower ridge beside it (ribs
// are one stream, not strokes with ground between them), and the deepest valley no more than RIB.same times the
// shallowest. A stream's ribs run across its width, so a profile counts as ribbed where RIB.run profiles side by
// side (8 px apart) each hold a train: a ribbon's ragged side shows a train to one line, and is not counted.
export const RIB = Object.freeze({ swing: 3, pitch: Object.freeze([6, 64]), peaks: 6, even: 0.25, keep: 0.6, floor: 40, same: 4, run: 3 });
/** An episode's picture is ribbed once one strip of the sampler has shown it. */
export const ribsFlagged = r => readRibs(r)?.ribbed >= RIB.run;
/** An episode's rib counts, or null: whole bursts of the sampler's profiles, and no more ribbed than read. */
export function readRibs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { profiles, ribbed } = raw;
  if (!Number.isInteger(profiles) || profiles <= 0 || profiles > 1e6 || profiles % RIB_PROFILES
    || !Number.isInteger(ribbed) || ribbed < 0 || ribbed > profiles || (ribbed > 0 && ribbed < RIB.run)) return null;
  return { profiles, ribbed };
}
// Lines given in order, side by side: the profiles added to the ribbed count by this one (0, RIB.run, or 1).
const ribRun = (run) => run < RIB.run ? 0 : run === RIB.run ? RIB.run : 1;

/** The longest train of ribs in the first n samples of one channel of one profile: { peaks, pitchPx }, or null. */
export function ribTrain(s, n = s.length) {
  let best = null, first = -1, last = -1, count = 0, shallow = Infinity, deep = 0;
  const close = () => {
    if (count >= RIB.peaks && deep <= RIB.same * shallow && (!best || count > best.peaks)) {
      best = { peaks: count, pitchPx: Math.round((last - first) / (count - 1)) };
    }
    count = 0;
  };
  let high = 0, low = 0, going = 0, valley = -1;
  const ridge = i => {
    if (s[i] < RIB.floor) { close(); return; }
    if (count) {
      const gap = i - last, mean = count > 1 ? (last - first) / (count - 1) : gap, lower = Math.min(s[i], s[last]);
      if (gap < RIB.pitch[0] || gap > RIB.pitch[1] || Math.abs(gap - mean) > RIB.even * mean
        || valley < 0 || s[valley] < RIB.keep * lower) close();
      else { shallow = Math.min(shallow, lower - s[valley]); deep = Math.max(deep, lower - s[valley]); }
    }
    if (!count) { first = i; shallow = Infinity; deep = 0; }
    last = i; count++;
  };
  for (let i = 1; i < n; i++) {
    if (s[i] > s[high]) high = i;
    if (s[i] < s[low]) low = i;
    if (going >= 0 && s[high] - s[i] >= RIB.swing) { ridge(high); going = -1; low = i; }
    else if (going <= 0 && s[i] - s[low] >= RIB.swing) { valley = low; going = 1; high = i; }
  }
  close();
  return best;
}

// Walk back from a much stronger edge, looking for three broad peaks
// with valleys between, or their photographic negative.
function ridges(s, p, i, direction) {
  const edge = p[i], far = p[i + direction];
  const end = edge + direction * Math.min(24, Math.abs(far - edge));
  const contrast = Math.abs(s[edge] - s[end]);
  if (contrast < 60) return null;
  const sign = Math.sign(s[edge] - s[end]), peaks = [], swings = [];
  for (let j = 2; j <= 6; j += 2) {
    const k = i - direction * j, at = p[k], before = p[k - 1], after = p[k + 1];
    const pitch = Math.abs(at - (peaks.at(-1) ?? edge));
    if (pitch < 12 || pitch > (j === 2 ? 100 : 72)) return null;
    const swing = Math.min(sign * (s[at] - s[before]), sign * (s[at] - s[after]));
    if (swing < SWING || swing > contrast / 2) return null;
    // A one- or two-pixel filament and its immediate neighbours can't
    // supply five consecutive pixels above half prominence.
    let left = at, right = at;
    while (left > before && sign * (s[at] - s[left - 1]) < swing / 2) left--;
    while (right < after && sign * (s[at] - s[right + 1]) < swing / 2) right++;
    if (right - left + 1 < 5) return null;
    peaks.push(at); swings.push(Math.round(swing));
  }
  return { edge, direction, sign, contrast: Math.round(contrast), peaks, swings };
}

function parallel(a, b) {
  const delta = a.edge - b.edge;
  return a.direction === b.direction && a.sign === b.sign && Math.abs(delta) <= 2 * STEP
    && a.peaks.every((p, i) => Math.abs(p - b.peaks[i] - delta) <= STEP);
}

// Only compare neighbours within one orientation and one contiguous strip. A strip read for its ribs alone
// (contours false) adds nothing to the contours' counts.
function scan(counts, rgba, vertical, offset, length, span, stride, lineStride, contours = true) {
  const s = new Float32Array(length);
  const matched = new Set(), ribbed = new Set();
  for (let c = 0; c < 3; c++) {
    let previous = [];
    for (let line = 0; line < span; line += STEP) {
      if (!c && contours) counts.profiles++;
      const base = offset + c + (line / STEP) * lineStride, current = [];
      s[0] = rgba[base]; s[length - 1] = rgba[base + stride * (length - 1)];
      for (let k = 1, q = base + stride; k < length - 1; k++, q += stride) {
        s[k] = (rgba[q - stride] + rgba[q] + rgba[q + stride]) / 3;
      }
      if (!ribbed.has(line) && ribTrain(s)) ribbed.add(line);
      if (!contours) continue;
      const p = turns(s);
      // Seven prior extrema for the three ridges, one beyond the main edge.
      for (const d of [-1, 1]) for (let i = d > 0 ? 7 : 1; i < p.length - (d > 0 ? 1 : 7); i++) {
        const sample = ridges(s, p, i, d);
        if (!sample) continue;
        sample.start = line;
        for (const prev of previous) if (parallel(sample, prev)) sample.start = Math.min(sample.start, prev.start);
        current.push(sample);
        matched.add(line);
        if (line - sample.start > counts.longestSpanPx) {
          counts.longestSpanPx = line - sample.start;
          counts.longest = { axis: vertical ? 'column' : 'row', channel: 'RGB'[c], ...sample, line };
        }
      }
      previous = current;
    }
  }
  counts.matched += matched.size;
  for (let line = 0, run = 0; line < span; line += STEP) {
    counts.ribProfiles++;
    run = ribbed.has(line) ? run + 1 : 0;
    counts.ribbed += ribRun(run);
  }
}

/** Profiles run down columns and across rows spaced STEP pixels apart.
 * Count each profile once even if more than one channel has a match. */
export function measureJetBands({ width, height, rgba }) {
  const counts = { width, height, profileStepPx: STEP, profiles: 0, matched: 0, longestSpanPx: 0, longest: null, ribProfiles: 0, ribbed: 0 };
  for (const vertical of [true, false]) {
    const length = vertical ? height : width, span = vertical ? width : height;
    const stride = vertical ? 4 * width : 4;
    scan(counts, rgba, vertical, 0, length, span, stride, 4 * STEP * (vertical ? 1 : width));
  }
  // The ribs are measureJetRibs's, which also reads the diagonals.
  const { ribProfiles, ribbed, ...contours } = counts;
  return contours;
}

/** The ribs of a whole picture: along its rows and columns, as measureJetBands reads them, and along both diagonals
 * (a stream's ribs show to a line that runs with it; `diagonals: false` leaves them out). { profiles, trains: the
 * profiles that hold a train, ribbed: those of them that stand RIB.run or more side by side, pitchPx: the middle
 * pitch of the trains }. */
export function measureJetRibs({ width, height, rgba }, { diagonals = true } = {}) {
  const s = new Float32Array(Math.max(width, height)), pitches = [];
  let profiles = 0, ribbed = 0, run = 0;
  function line(x, y, dx, dy, n) {
    profiles++;
    let found = null;
    for (let c = 0; c < 3; c++) {
      const at = k => rgba[4 * ((y + k * dy) * width + x + k * dx) + c];
      s[0] = at(0); s[n - 1] = at(n - 1);
      for (let k = 1, before = s[0], here = at(1); k < n - 1; k++) {
        const after = at(k + 1);
        s[k] = (before + here + after) / 3; before = here; here = after;
      }
      const train = ribTrain(s, n);
      if (train && (!found || train.peaks > found.peaks)) found = train;
    }
    if (found) pitches.push(found.pitchPx);
    run = found ? run + 1 : 0;
    ribbed += ribRun(run);
  }
  for (let y = 0; y < height; y += STEP) line(0, y, 1, 0, width);
  run = 0;
  for (let x = 0; x < width; x += STEP) line(x, 0, 0, 1, height);
  run = 0;
  for (let x = 1 - height; diagonals && x < width; x += STEP) {
    const from = Math.max(0, -x), to = Math.min(height, width - x);
    if (to - from >= 8 * RIB.peaks) line(x + from, from, 1, 1, to - from);
    else run = 0;
  }
  run = 0;
  for (let x = 0; diagonals && x < width + height - 1; x += STEP) {
    const from = Math.max(0, x - width + 1), to = Math.min(height, x + 1);
    if (to - from >= 8 * RIB.peaks) line(x - from, from, -1, 1, to - from);
    else run = 0;
  }
  pitches.sort((a, b) => a - b);
  return { profiles, trains: pitches.length, ribbed, pitchPx: pitches.length ? pitches[pitches.length >> 1] : 0 };
}

export const BAND_MAX = 1024;
// The sampler reads eight strips of BAND_LINES profiles. The contours' four (two of rows, two of columns) are as
// long as the sample. Four more run along the diagonals for the ribs, which show to a line that runs with the
// stream: three fifths as long (ribLength), so that the whole readback still stands in the 2048 rows every WebGL2
// offers. The ribs are sought in all eight.
const CONTOUR_PROFILES = BAND_LINES * BAND_GROUPS;
export const RIB_PROFILES = 2 * CONTOUR_PROFILES;
export const ribLength = length => Math.floor(length * 3 / 5);
export const bandBytes = length => (length + ribLength(length)) * CONTOUR_PROFILES * 4;

// Keep only counts. The detailed coordinates and pixel values from the
// offline screenshot analysis never enter an episode.
export function measureBandSample(rgba) {
  // Sixteen profiles of the length and sixteen of three fifths of it: eight samples for every five of the length.
  const length = Math.ceil(rgba.length / (CONTOUR_PROFILES * 4) * 5 / 8);
  if (length < 320 || length > BAND_MAX || bandBytes(length) !== rgba.length) return null;
  const counts = { profiles: 0, matched: 0, longestSpanPx: 0, ribProfiles: 0, ribbed: 0 };
  const slant = ribLength(length), span = STEP * BAND_LINES;
  for (let g = 0; g < BAND_GROUPS; g++) {
    scan(counts, rgba, g >= BAND_GROUPS / 2, g * length * BAND_LINES * 4, length, span, 4, length * 4);
    scan(counts, rgba, false, (BAND_GROUPS * length + g * slant) * BAND_LINES * 4, slant, span, 4, slant * 4, false);
  }
  const { profiles, matched, longestSpanPx, ribProfiles, ribbed } = counts;
  return { profiles, matched, longestSpanPx, ribs: { profiles: ribProfiles, ribbed } };
}

// Two horizontal and two vertical strips. The existing tile phase
// advances by nine on complete bursts. Shift the starts in both axes
// and sample adjacent native texels even at the edges of the texture.
// Past them, the ribs' four strips: each falls along one diagonal or rises along the other, by turns, from a
// start a quarter of the room further across the picture (a wide picture leaves them little room to differ in
// height). They are short enough to stand inside any texture the sampler reads.
export const SCENE_BANDS_GLSL = `
ivec2 bandTexel(int k, int phase) {
  ivec2 size = textureSize(uCurr, 0);
  int len = min(${BAND_MAX}, min(size.x, size.y));
  int past = k - len * ${CONTOUR_PROFILES};
  if (past >= 0) {
    int run = len * 3 / 5, slant = past / (run * ${BAND_LINES});
    int along = past % run, line = ((past / run) % ${BAND_LINES}) * ${STEP};
    vec2 start = fract(float(phase) * vec2(0.75487766, 0.56984029)
      + vec2(0.125 + 0.25 * float(slant), float(${BAND_GROUPS} + slant) * 0.38196601));
    ivec2 space = max(size - ivec2(run + ${STEP * (BAND_LINES - 1)}, run), ivec2(0));
    ivec2 from = ivec2(start * vec2(space + 1)) + ivec2(line, 0);
    return clamp(from + ivec2(along, slant % 2 == 0 ? along : run - 1 - along), ivec2(0), size - 1);
  }
  int groupId = k / (len * ${BAND_LINES});
  bool vertical = groupId >= ${BAND_GROUPS / 2};
  if (vertical) size = size.yx;
  vec2 shift = fract(float(phase) * vec2(0.75487766, 0.56984029)
    + float(groupId) * vec2(0.5, 0.38196601));
  ivec2 room = max(size - ivec2(len, ${1 + STEP * (BAND_LINES - 1)}), ivec2(0));
  ivec2 pos = ivec2(shift * vec2(room + 1))
    + ivec2(k % len, ((k / len) % ${BAND_LINES}) * ${STEP});
  return vertical ? pos.yx : pos;
}
`;
