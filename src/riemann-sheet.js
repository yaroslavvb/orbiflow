// The sheet of a turning Riemann sphere: what the fluid's shutter has to know of a frame in which a flat pattern's
// sphere turned and the plane under it stood still (fluid-display-flat.js, renderEuclideanBranch). No GL here.
//
// A drag, a scroll and a spin of that chart turn the sphere (movePattern and turnPattern, page-camera.js), and the picture on
// it is carried rigidly. So the frame's sharp picture is painted once, as the screen shows it and a little past the
// screen's sides (the sheet: one fold into the piece for each of its pixels), and the frame's moments are read from it
// along the turn: a moment costs one read. The shutter of one pass folds every moment into the piece at every pixel,
// 54 folds a pixel in the frame of his note: his iPad drew the Jets of ∗× on Riemann's sphere at 50 pictures a second
// ("the scrolling is quite slow", Mon 14 Dec 2026, 09:36).
//
// The sheet is the screen's own map, a texel to a pixel, so it is one sharp picture in size at any zoom. Two kinds of
// moment are not in it, and the reader paints those as the one pass does: a moment that stood behind the sphere's rim
// or too near it (the screen shows the rim edge on, and a texel there is a long way of the sphere), and one that stood
// further past the screen's side than the sheet goes. The sheet's texture is larger than the picture, and a frame lays
// the picture in it so that the room is on the sides its moments come from (sheetLayout): a drag across has all of it
// on one side.
//
// A read is not free either: an M4's card read some 27 thousand million texels a second (the mini's, Mon 14 Dec 2026),
// and 96 moments at each of the five million pixels of his iPad's picture are 18 ms of that. So a long exposure with a
// soft end is laid in two passes (sheetSpanWeights): the first lays a short exposure of the sheet into a second sheet,
// each moment weighed by how near it stands to the middle (a tent two strides long); the second adds such short
// exposures a stride apart. A step of the picture is a whole number of strides, and the short exposures are weighed as
// a step's worth of ones spread over the soft end (sheetNodeWeight). So the exposures of one frame and the next lay
// the same light on every moment between them, as the rule's own do (exposure.js), which is what leaves no copies
// under an eye that follows: 97 moments for 26 reads at a step of 65 pixels with a whole soft end.

/** The widest turn over one exposure the sheet is used for, in radians; past it the one pass has the frame. */
export const SHEET_MAX_TURN = Math.PI / 3;

/** Half the most the sheet's texture is larger than the picture, each way, in the picture's pixels. */
export const SHEET_MARGIN_PX = 256;

/** The smallest sphere the sheet is used for, by its radius in the picture's pixels: a smaller one is few pixels to paint. */
export const SHEET_MIN_RADIUS_PX = 64;

/**
 * Whether the plane under the sphere stood still between two frames: `Vi` and `Vp` are the plane's view now and at the
 * frame before (six numbers, two rows of an affine map). A view that was not touched is the same numbers; the allowance
 * is for one that was set again to what it was.
 */
export function planeStood(Vi, Vp) {
  if (!Vi || !Vp) return false;
  const scale = Math.max(1e-12, Math.abs(Vi[0]) + Math.abs(Vi[1]) + Math.abs(Vi[3]) + Math.abs(Vi[4]));
  for (let i = 0; i < 6; i++) {
    const tol = (i === 2 || i === 5) ? 1e-9 * Math.max(1, Math.abs(Vi[i])) : 1e-9 * scale;
    if (!(Math.abs(Vi[i] - Vp[i]) <= tol)) return false;
  }
  return true;
}

/**
 * The turn that carries a point of the screen's sphere to where the same spot of the picture stands in the sheet.
 * `R` and `Rp` are the sphere's views now and at the frame before, as the shader is handed them (nine numbers,
 * column by column: a point p of the screen's sphere shows the pattern's point R p). The sheet holds the picture of
 * now, by the screen's sphere; the spot that stood at p a frame ago is in it at D p, D = Rᵀ Rp. Writes D into `out.D`
 * (column by column), its axis into `out.axis` (a unit vector; 0 0 1 where there is no turn), and returns the angle.
 */
export function sheetTurn(R, Rp, out) {
  const D = out.D;
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      D[c * 3 + r] = R[r * 3] * Rp[c * 3] + R[r * 3 + 1] * Rp[c * 3 + 1] + R[r * 3 + 2] * Rp[c * 3 + 2];
    }
  }
  const ax = D[5] - D[7], ay = D[6] - D[2], az = D[1] - D[3];
  const sLen = Math.hypot(ax, ay, az);
  const cosTh = Math.max(-1, Math.min(1, 0.5 * (D[0] + D[4] + D[8] - 1)));
  const angle = Math.atan2(0.5 * sLen, cosTh);
  const a = out.axis;
  if (sLen > 1e-12) { a[0] = ax / sLen; a[1] = ay / sLen; a[2] = az / sLen; } else { a[0] = 0; a[1] = 0; a[2] = 1; }
  out.angle = angle;
  return angle;
}

/** A turn by `angle` about the unit vector `axis`, column by column, into `out` (nine numbers). */
export function turnAbout(axis, angle, out) {
  const x = axis[0], y = axis[1], z = axis[2];
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  out[0] = c + t * x * x; out[1] = t * x * y + s * z; out[2] = t * x * z - s * y;
  out[3] = t * x * y - s * z; out[4] = c + t * y * y; out[5] = t * y * z + s * x;
  out[6] = t * x * z + s * y; out[7] = t * y * z - s * x; out[8] = c + t * z * z;
  return out;
}

/**
 * Half of what the sheet's texture is larger than a picture of `wPx` by `hPx` pixels, each way: an eighth of the
 * longer side, in whole sixteens, no more than SHEET_MARGIN_PX, and no more than a card's largest texture (`maxSide`)
 * leaves room for. 0 where there is no room: such a picture has no sheet.
 */
export function sheetMargin(wPx, hPx, maxSide = 16384) {
  const long = Math.max(1, wPx, hPx);
  const room = Math.floor((maxSide - long) / 2);
  if (!(room >= 16)) return 0;
  return Math.max(16, Math.min(SHEET_MARGIN_PX, 16 * Math.ceil(long / 128), 16 * Math.floor(room / 16)));
}

/**
 * How near the rim a moment may stand and still be read from the sheet, as its height over the rim's plane (the z of
 * the screen's sphere: 1 at its middle, 0 at the rim), for a sphere of `rPx` pixels' radius. The screen shows a spot
 * at height z squeezed to z of its size across the rim, so a texel there holds 1/z of what a pixel at the middle holds:
 * read by a pixel higher up, at height Z, it is Z/z pixels wide. The mean over the moment's way hides that where the
 * way across the rim is much longer than the texel, and from z = 4/√rPx up it is: twelve times as long where a texel
 * is two pixels wide, and more where it is wider. Held between 0.08 and 0.3. That height is 8 pixels or more inside
 * the rim from a radius of 180 pixels up and 3 at the smallest sphere the sheet is used for (SHEET_MIN_RADIUS_PX), so
 * the reader's two-by-two never reaches past the rim.
 */
export function sheetZMin(rPx) {
  return Math.max(0.08, Math.min(0.3, 4 / Math.sqrt(rPx > 1 ? rPx : 1)));
}

/**
 * How far from its pixel a moment of a frame can stand, towards each of the picture's four sides: [left, right, down,
 * up] into `out`, in the picture's pixels, for a turn of `angle` radians in all about the unit vector `axis` of the
 * screen's sphere (x to the right, y up, z to the eye) whose radius is `rxPx` across and `ryPx` up. A point p of the
 * half that shows goes by sin(angle)·(axis × p), and towards the axis by no more than 1 − cos(angle). So a drag
 * across reaches to one side only, and the sheet is painted past that side alone.
 */
export function sheetReach(axis, angle, rxPx, ryPx, out) {
  const a = Math.max(0, Math.min(Math.PI / 2, angle > 0 ? angle : 0)), s = Math.sin(a), c1 = 1 - Math.cos(a);
  const ax = axis[0], ay = axis[1], az = Math.abs(axis[2]);
  out[0] = rxPx * (s * (Math.max(0, -ay) + az) + c1);
  out[1] = rxPx * (s * (Math.max(0, ay) + az) + c1);
  out[2] = ryPx * (s * (Math.max(0, ax) + az) + c1);
  out[3] = ryPx * (s * (Math.max(0, -ax) + az) + c1);
  return out;
}

/**
 * What a frame paints of its sheet, and where its reader finds a point of the sphere in it.
 *
 *   wPx, hPx     the picture's size in its own pixels
 *   cxPx, cyPx   the sphere's middle in those pixels, from the picture's left and from its foot (GL's way up)
 *   rxPx, ryPx   the sphere's radius in those pixels, across and up (they differ by a rounding)
 *   reach        how far from its pixel a moment of this frame can stand, by side (sheetReach)
 *   grow         for an exposure of two passes: how far a moment of a short exposure stands from its middle, in
 *                pixels (the sheet is read that much past what the short exposures are laid for); 0 for one pass
 *   tw, th       the size of the texture that holds the sheet, no smaller than the picture
 *
 * The texture's room past the picture goes to the sides by what each wants: the frame's reach there, two texels for the
 * reader's two-by-two, and `grow`. Where the two sides of a way want no more than there is, both have it and share the
 * rest; where they want more, they share the room as they want it. Into `out`: where the picture's corner lies in the
 * texture (ox, oy); the box of texels to paint (x0, y0, w, h: the picture and as much past each side as the frame
 * reaches there, no further than the room and no further than a pixel past the sphere); the map of the sphere's point p
 * to the texture, uv = (cu + p.x·ku, cv + p.y·kv); and the part of the texture a read may come from, half a texel
 * inside the box (ulo, vlo, uhi, vhi), since the texels beyond it are another frame's. For two passes the same of the
 * second sheet, which holds the short exposures (ax0, ay0, aw, ah and aulo, avlo, auhi, avhi): it lies `grow` inside
 * the first on every side the sphere goes on. Returns `out`, or null where the box is empty (the sphere is off the
 * picture) or the texture is too small.
 */
export function sheetLayout(wPx, hPx, cxPx, cyPx, rxPx, ryPx, reach, grow, tw, th, out) {
  if (!(wPx > 0 && hPx > 0 && rxPx > 0 && ryPx > 0)) return null;
  const roomX = tw - wPx, roomY = th - hPx;
  if (!(roomX >= 0 && roomY >= 0)) return null;
  const g = Math.max(0, Math.ceil(grow > 0 ? grow : 0));
  const want = (v) => (Number.isFinite(v) && v >= 0 ? Math.ceil(v) + 2 : Infinity);
  // (the texels before the picture, of `room` on both sides together)
  const before = (room, a, b) => {
    const wa = Math.min(room, want(a) + g), wb = Math.min(room, want(b) + g);
    return wa + wb <= room ? wa + ((room - wa - wb) >> 1) : Math.round((room * wa) / (wa + wb));
  };
  const ox = before(roomX, reach[0], reach[1]), oy = before(roomY, reach[2], reach[3]);
  const past = (v, has) => Math.max(0, Math.min(has - g, want(v)));
  const xLo = Math.floor(cxPx - rxPx) - 1, xHi = Math.ceil(cxPx + rxPx) + 1;
  const yLo = Math.floor(cyPx - ryPx) - 1, yHi = Math.ceil(cyPx + ryPx) + 1;
  const axa = Math.max(-past(reach[0], ox), xLo), axb = Math.min(wPx + past(reach[1], roomX - ox), xHi);
  const aya = Math.max(-past(reach[2], oy), yLo), ayb = Math.min(hPx + past(reach[3], roomY - oy), yHi);
  if (!(axb - axa >= 2 && ayb - aya >= 2)) return null;
  const xa = Math.max(axa - g, xLo, -ox), xb = Math.min(axb + g, xHi, wPx + roomX - ox);
  const ya = Math.max(aya - g, yLo, -oy), yb = Math.min(ayb + g, yHi, hPx + roomY - oy);
  out.ox = ox; out.oy = oy;
  out.x0 = xa + ox; out.y0 = ya + oy; out.w = xb - xa; out.h = yb - ya;
  out.ax0 = axa + ox; out.ay0 = aya + oy; out.aw = axb - axa; out.ah = ayb - aya;
  out.cu = (cxPx + ox) / tw; out.cv = (cyPx + oy) / th;
  out.ku = rxPx / tw; out.kv = ryPx / th;
  out.ulo = (out.x0 + 0.5) / tw; out.vlo = (out.y0 + 0.5) / th;
  out.uhi = (out.x0 + out.w - 0.5) / tw; out.vhi = (out.y0 + out.h - 0.5) / th;
  out.aulo = (out.ax0 + 0.5) / tw; out.avlo = (out.ay0 + 0.5) / th;
  out.auhi = (out.ax0 + out.aw - 0.5) / tw; out.avhi = (out.ay0 + out.ah - 0.5) / th;
  return out;
}

/** Where the sheet holds a point `p` of the screen's sphere, as its reader places it: two numbers into `out`. */
export function sheetUv(p, L, out) {
  out[0] = L.cu + p[0] * L.ku;
  out[1] = L.cv + p[1] * L.kv;
  return out;
}

/**
 * Whether a moment that stands at the point `p` of the screen's sphere is read from the sheet (the reader's own test):
 * it is high enough over the rim, and the frame painted the texels around it. Otherwise the reader paints it itself.
 * `second` asks the same of the sheet of short exposures.
 */
export function sheetHolds(p, L, zMin, second = false) {
  if (!(p[2] >= zMin)) return false;
  const u = L.cu + p[0] * L.ku, v = L.cv + p[1] * L.kv;
  return second ? (u >= L.aulo && v >= L.avlo && u <= L.auhi && v <= L.avhi) : (u >= L.ulo && v >= L.vlo && u <= L.uhi && v <= L.vhi);
}

/**
 * How far from the sphere's middle the sheet of short exposures is laid, in radii: two pixels past where a read of it
 * may stand (sheetZMin), and inside the rim.
 */
export function sheetSpanRim(rPx) {
  const z = sheetZMin(rPx);
  return Math.min(0.9999, Math.sqrt(1 - z * z) + 2 / Math.max(1, rPx));
}

/**
 * The short exposures that carry light in an exposure of two passes: they stand at the strides 1 to this number, where
 * a step of the picture is `n` strides and the soft end `soft` steps (0 to 1): the step's strides and the soft end's,
 * less one. The whole exposure ends a stride past the last.
 */
export function sheetNodes(n, soft) {
  return n + Math.ceil(soft * n - 1e-9) - 1;
}

/**
 * What the short exposure at the stride `j` weighs (the second pass's shader has the same line): a step's worth of
 * ones, n of them, spread over the soft end's soft·n strides, the last of those by the part of a stride that is left.
 * It climbs by one a stride over the soft end, holds, and falls as it climbed: a tent where the soft end is a whole
 * step. Whatever the soft end, the weights of the strides j, j + n, j + 2n, … sum to the same, soft·n, for every j.
 */
export function sheetNodeWeight(j, n, soft) {
  const s = soft * n;
  return Math.min(j, s) - Math.min(Math.max(0, j - n), s);
}

/**
 * What an exposure of two passes gives each of its moments, as the two shaders lay them (fluid-shaders-chart-shut.js): `n1` is
 * a stride in moments, `n` the strides in one step of the picture and `soft` the soft end in steps. A short exposure
 * is 2·n1 − 1 moments about its middle, weighed n1 at the middle and one less for each moment away (two strides' box
 * laid over itself); the short exposures stand at the strides 1 to sheetNodes, each by sheetNodeWeight. The array has
 * the weights of the moments 0 to (sheetNodes + 1)·n1, a (n·n1)th of the step apart, the first at this frame's pose
 * and the last at the exposure's far end; they sum to 1, and the first and the last are 0. The moments a step apart
 * (n·n1 of them) sum to the same whichever moment they begin at: the exposure is a step's even box laid over a soft
 * end's, as the rule's is.
 */
export function sheetSpanWeights(n1, n, soft) {
  const nodes = sheetNodes(n, soft), N = (nodes + 1) * n1, w = new Array(N + 1).fill(0);
  let all = 0;
  for (let j = 1; j <= nodes; j++) {
    const W = sheetNodeWeight(j, n, soft);
    for (let i = -(n1 - 1); i <= n1 - 1; i++) { const v = W * (n1 - Math.abs(i)); w[j * n1 + i] += v; all += v; }
  }
  return w.map((v) => v / all);
}

/** An exposure with a soft end and this many moments or more is laid in two passes, where those are fewer reads. */
export const SHEET_TWO_PASSES_FROM = 16;
/** The most moments in a stride of an exposure of two passes: the first pass reads two strides less one. */
export const SHEET_STRIDE_MAX = 16;
/** The most short exposures the second pass adds. */
export const SHEET_NODES_MAX = 31;
/** The most moments the reader of one pass takes. */
export const SHEET_READS_MAX = 96;

/**
 * How much of a frame's light an exposure of two passes lays elsewhere than the rule does, at the most, where a step is
 * `n` strides and the soft end `soft` steps: the soft end's last stride takes the part of a stride that is left of it,
 * which lays that part of the light under a stride from its place. 0 where the soft end is a whole number of strides.
 */
export function sheetSoftEndOff(n, soft) {
  const s = soft * n, f = s - Math.floor(s + 1e-9);
  return f > 1e-9 && s > 0 ? f * (1 - f) / (2 * s * n) : 0;
}

/**
 * The moments of a frame read from the sheet (fluid-display-flat.js, renderEuclideanBranch). `reachPx` is the way of the
 * whole exposure, the frame's travel and its soft end; `stepPx` the frame's travel alone; `nTaps` the fewest moments a
 * frame takes; `onePass` the moments the one pass would fold for this frame, which is the plan's by device and level
 * (plan-fluid-render.js, chartShutterTaps): this function asks nothing of the device itself. It fills `out`:
 *   cTaps   the moments from this frame's pose to the exposure's far end
 *   reads   what a pixel of the frame reads for them
 *   cNoJit  whether they stand close enough to go without jitter (1.8 px, as the one pass asks)
 *   n1, n, nodes, few, soft   the two passes (sheetSpanWeights); n1, n, nodes and few are 0 where it is read in one
 *
 * The moments are counted by the way of the whole exposure at the pitch the one pass has, 1.35 px. Read in one pass, a
 * moment is one read of the sheet, and there are twice the one pass's moments at the most, and SHEET_READS_MAX: a read
 * cost the mini's card half a fold (0.13 ms a moment over the 3.25 million pixels of his iPad's picture for a fold's
 * 0.25, Mon 14 Dec 2026), so the frame is no dearer than the one it stands in for.
 *
 * An exposure with a soft end and SHEET_TWO_PASSES_FROM moments or more is laid in two passes where those read three
 * quarters of what its moments would, or less (two passes are a target more to fill): `n1` moments to a stride and `n`
 * strides to a step, up to 16 by 16, which is a step of 345 px at that pitch.
 */
export function sheetShutterTaps(reachPx, stepPx, nTaps, onePass, out) {
  const cap = Math.min(SHEET_READS_MAX, 2 * Math.max(1, onePass > 0 ? Math.ceil(onePass) : 0));
  const want = Math.max(1, nTaps > 0 ? nTaps : 0, Math.ceil(reachPx / 1.35) || 0);
  const soft = stepPx > 0 ? Math.max(0, Math.min(1, reachPx / stepPx - 1)) : 0;
  out.n1 = 0; out.n = 0; out.nodes = 0; out.few = 0; out.soft = soft;
  out.cTaps = Math.min(cap, want);
  out.reads = out.cTaps;
  out.cNoJit = (reachPx / out.cTaps) <= 1.8;
  if (!(soft > 0 && want >= SHEET_TWO_PASSES_FROM)) return out;
  // In two passes (sheetSpanWeights): a stride of n1 moments, n strides to one step of the picture. A step wants its
  // share of the moments; the soft end is a stride long or longer (its last stride takes what is left of it, so a
  // shorter one would be drawn a stride long); and the second pass adds SHEET_NODES_MAX short exposures at the most,
  // and so many strides to the step that the soft end's shape is the rule's to a hundredth of the frame's light
  // (sheetSoftEndOff). Of the strides that give a step its moments, the one of fewest reads; where none does (a step
  // of some 350 px and more), the longest stride and the most strides, and the moments stand further apart.
  const inStep = Math.ceil(want / (1 + soft) - 1e-9), least = Math.ceil(1 / soft - 1e-9);
  let most = Math.floor((SHEET_NODES_MAX + 1) / (1 + soft));
  while (most > 0 && sheetNodes(most, soft) > SHEET_NODES_MAX) most--;
  if (most < least) return out;
  let n1 = SHEET_STRIDE_MAX, n = most, reads = Infinity;
  for (let k = 2; k <= SHEET_STRIDE_MAX; k++) {
    let nk = Math.max(Math.ceil(inStep / k), least);
    while (nk <= most && sheetSoftEndOff(nk, soft) > 0.01) nk++;
    if (nk > most) continue;
    const r = 2 * k - 1 + sheetNodes(nk, soft);
    if (r < reads) { reads = r; n1 = k; n = nk; }
  }
  const nodes = sheetNodes(n, soft);
  if (!(reads < Infinity)) reads = 2 * n1 - 1 + nodes;
  if (reads > 0.75 * want) return out;
  out.n1 = n1; out.n = n; out.nodes = nodes;
  // A short exposure the second sheet does not hold (it stands behind the sphere's rim, or past the sheet's side) is
  // laid by the second pass itself, each of its moments a fold as in the one pass: whole (0) where all of them
  // together are no more than the one read's most; else by a few of its moments, an even few, each pixel at its own
  // places as the one pass has its own where they stand apart: as many in all as the one pass's most (72) or more,
  // so never further apart than the one pass's, and 124 a pixel at the most.
  const few = Math.min(8, 2 * Math.ceil(36 / nodes));
  out.few = nodes * (2 * n1 - 1) <= SHEET_READS_MAX || few >= 2 * n1 - 1 ? 0 : few;
  out.cTaps = (nodes + 1) * n1 - 1;
  out.reads = reads;
  out.cNoJit = (stepPx / (n * n1)) <= 1.8;
  return out;
}
