// folds/crosscap.js — fold type 'crosscap' (SPEC 5.3, 5.6, 7): 22x (pgg), the projective plane with two cone points.
//
// The half-turns of pgg form the group 2222 of the kaleidoscope kRect(a, b); its orbifold is the PILLOW, two copies
// of the cell T joined along all four sides. The glides of pgg act on that pillow as the antipodal map. So:
//
//   stage 1   the tile folds, by the rigid hinges of src/folds/hinge.js, onto HALF of the pillow and puffs
//             (hingeKinematics; the tile's area is one cell). The half-turn seams close here.
//   stage 2   the pillow is pushed through an EVEN map C (C(-P) = C(P)), so antipodal points meet: the glide seams
//             close and the surface is a cross-cap (zipOf; the closed hyperbolic cross-caps of unfold-crosscap-hyp.js
//             end by the same one).
//
// Coordinates. (xi, eta, zeta) are the normalised world coordinates of a point of the puffed pillow, measured from
// the centre of the fixed cell: x = xc + hx xi, y = yc + hy eta, z = hz zeta, with |xi|, |eta| <= 1 and
// zeta^2 = (1 - xi^2)(1 - eta^2) (zeta < 0 on the sheet of the fixed piece). The antipodal map is P -> -P.
//
// The even map (design 'cleft'; notes/crosscap.md has the two it was compared with, gone from here since 13 Dec 2026):
//
//     x = xc + hx · xi · L(eta)                     L odd, L(1) = 1
//     y = yc + hy · ( D(eta) + mu · zeta^2 )        D even, D(0) = 0, D(1) = 1,   0 < mu < 1
//     z =      hz · gamma · zeta · L(eta)
//
// It is the classical cross-cap (X, Y, Z) -> (XY, X^2 + mu Z^2, XZ) in disguise (L = id, D = square give exactly
// that), turned so that it stays close to the identity on the FAR half of the pillow (eta > 0): the far edge
// eta = 1 with the two cone points at its ends does not move at all. The great circle eta = 0 is folded four to
// one onto the segment x = xc, z = 0, yc <= y <= yc + mu hy: the line of self-intersection. Its ends are the two
// pinch points: the tip (xi = ±1: the middles of the two short sides of the pillow) and the inner end (xi = 0: the
// top and the bottom of the pillow). Everywhere else the map is an immersion of the projective plane, and the cone
// points (the four corners of the pillow, in antipodal pairs) are far from the double line. From above the shape
// is a heart: two lobes with a cleft between them that runs from the tip to the inner pinch point.
//
// The tile is the "Pocket": a rectangle folded once, whose seed lies ON its crease. The piece in front of the crease
// stays put, so the half pillow of stage 1 is exactly the far half, a pocket whose open mouth is the great circle
// eta = 0 and faces the default camera. Stage 2 then moves next to nothing but the mouth: its two corners are drawn
// together into the tip while the lips sink onto the double line, each point of the upper lip meeting the point of the
// lower lip diagonally opposite. Nothing passes through anything until the rim closes at the very end.
//
// THE NEAR PART. A tile of another half of the pillow (the hyperbolic cross-caps' is all of T, both halves) ends in the
// same shape; whatever lies in the NEAR half (eta < 0) ends at the image of its
// antipode, C(P) = C(-P): it has to be turned over (P -> -P is a point reflection: no rigid motion does it). The near
// part of a point P = (xi, eta, zeta) ends where its MIRROR point P* = (xi, -eta, zeta) ends, turned half a circle about
// the double line: C(P) = R(pi) C(P*), R = rotation about the line x = xc, z = 0. Stage 2 is played as three acts:
//   1 pinch      the great circle eta = 0 closes onto the double line, from both sides: the far part zips as the
//                Pocket does, the near part (shrinking like the far part's mirror image) is drawn into a front
//                pouch that hangs from the double line, IN FRONT of the tip: only a neck next to the double line
//                takes the cleft's backward shift mu zeta^2 (ACTS.neck); the body gets it as it folds back.
//   2 roll       the front pouch turns half a circle about the double line (in front of the tip, where nothing is),
//                ends up on the other side of the plane and mirrored left to right.
//   3 fold back  it swings back over the tip (up and over, like a page, keeping its bulge; `lift` says to which
//                side) and lands on the far part: the glide seams close last, as in the Pocket. Round 3: its move back
//                in y is done at ACTS.landY of it and the swing peaks late, so it comes straight down (or up) onto its
//                place (both sheets of the closed heart are graphs over the plane).
// The pinch is quicker the further the tile reaches into the near half (nearReach; 0 for the Pocket, whose
// stage 2 is round 1's exactly), so the roll happens about a pinched double line instead of wringing the middle of
// the tile.
//
// THE TIMING (round 3). No pause: the zip starts while the puff is still landing, and the rim closes with a short
// landing. Stage 1 takes time in proportion to its work: a tile with a crease to fold turns its flap over 42 % of the
// play; one with none (the hyperbolic cross-caps') puffs from t = 0 and is half of the pillow after 22 %. The middle
// stop is where the puff lands; its label says what is true of every cut there: the glide seams are open (every other
// seam is closed).
//
// THE PAINT (10 Nov 2026, notes/crosscap-paint.md). The owner: "crosscap vis is weird, It's like the surface, the
// painting jumped from one side of the surface to another at one point. Fix that." The big comma (src/motif.js) is
// painted on the sheet; on the Pocket's flap it turned over with it, and the flap's swing plane holds the default
// camera's line of sight, so the whole comma squashed to a line and came back mirrored on the other side. The comma now
// lies where no preset's fold turns the sheet over (tools/motif-place.mjs STILL): the far half of the cell T, which
// stays put in stage 1 and hardly moves in stage 2. With the flap folding toward +z that sheet is the BOTTOM of the
// closed shape, and the comma ended under the top sheet (front 0 %, seen 8 % in the default view: 22x was an empty shell
// again, against the owner's 9 Nov ask "less empty space ... for all the examples"). So (the final fix
// of 10 Nov 2026, the paint fixer's option J) the whole motion is mirrored in the plane z = 0, the flap tucks under the
// sheet that holds still, and since the closed cross-cap is symmetric in that plane it is the same shape with its two
// sheets swapped: the comma on top (front 53 %, seen 39 %) and never turned over, and the outside of the closed shape is
// the paper's front, as the flat tile is. 22x is the one fold that goes toward -z (SPEC 5.3's exception); the mouth that
// zips shut still faces the default camera.
//
// Exports
//   default createFold(group, domain, mesh) -> Fold             (SPEC 5.3) plus doubleLine(t), frame, finalMap
//   CREASE, NO_CREASE                                           the times of a tile with a crease to fold, and without
//   crosscapSchedule(t, T, out) -> [theta, beta, s]             the timing
//   crosscapStops(T)                                            the scrubber's stops
//   CLEFT                                                       the even map's parameters
//   zipOf(frame, T, nearReach, lift)                            stage 2 by itself

import { flatMap, twiceArea } from '../geom.js';
import { hingeKinematics, refineBoundary } from './hinge.js';
import { smooth } from '../../zipper/geo/vec.js';

const PI = Math.PI;

// ---------------------------------------------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------------------------------------------
//
// The timeline eases a whole play at both ends (easePlay), so the motion itself runs at a constant pace and only
// its inner junctions are shaped (as in roll.js): the flaps turn at a constant rate from the first instant and land
// softly; the puff starts softly while they are past the vertical; the zip starts while the puff is still landing,
// so nothing rests between the two stages; the rim closes with a short soft landing just before the play ends.

/**
 * hingeEnd    the hinges reach pi here (the half-turn seams are closed from here on)
 * puffStart   the puff starts here (the flap is then 112 degrees up), over puffEase of its ramp softly
 * halfEnd     stage 1 (hinges + puff) ends here: the tile is half of the pillow. The middle stop.
 * zipStart    stage 2 (the zip) starts here, while the puff is still landing: the motion slows there but never rests
 *             (at the middle stop the zip has just begun: 1.3 % of it).
 */
export const CREASE = Object.freeze({ hingeEnd: 0.42, puffStart: 0.21, puffEase: 0.3, halfEnd: 0.49, zipStart: 0.45 });
/** The times of a tile with no crease to fold: the puff alone, from t = 0 at full rate. */
export const NO_CREASE = Object.freeze({ hingeEnd: 0.17, puffStart: 0, puffEase: 0, halfEnd: 0.22, zipStart: 0.18 });
/** The stops of the scrubber. The middle one's name is true of every cut there, whatever its seams. */
export const crosscapStops = (T) => [{ t: 0, label: 'flat' }, { t: T.halfEnd, label: 'glide seams open' }, { t: 1, label: 'cross-cap' }];
/** The double line is drawn from the moment the sheets that meet along it are this close to meeting (pinch / zip). */
const DOUBLE_FROM = 0.97;

// A ramp 0 -> 1 on [0, 1]: a parabola over the first `ea`, a constant rate, a parabola over the last `eb`
// (zero speed at an end that has a parabola). C1.
const rampF = (u, ea, eb) => {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const r = 1 / (1 - ea / 2 - eb / 2);
  return u < ea ? (r / (2 * ea)) * u * u : u <= 1 - eb ? r * (u - ea / 2) : 1 - (r / (2 * eb)) * (1 - u) * (1 - u);
};
const ramp = (ea, eb) => (u) => rampF(u, ea, eb);
// The shapes of the ramps: the flaps land over the last 40 % of their turn, the puff over its last 40 %; the zip starts
// over the first 25 % and lands over the last 15 %.
const hingeRamp = ramp(0, 0.4), zipRamp = ramp(0.25, 0.15);
const PUFF_LAND = 0.4;

/** out = [theta, beta, s]: hinge angle in [0, pi], puff in [0, 1], progress of the zip in [0, 1], by the times T. C1 in t on (0, 1). */
export function crosscapSchedule(t, T, out) {
  out[0] = t >= T.hingeEnd ? PI : PI * hingeRamp(t / T.hingeEnd);
  out[1] = t >= T.halfEnd ? 1 : rampF((t - T.puffStart) / (T.halfEnd - T.puffStart), T.puffEase, PUFF_LAND);
  out[2] = t > T.zipStart ? zipRamp((t - T.zipStart) / (1 - T.zipStart)) : 0;
  return out;
}

/**
 * The three acts of stage 2 (design 'acts'), in units of the time of stage 2, u = (t - zipStart) / (1 - zipStart):
 *   nu0        a tile that reaches this far into the near half (nearReach = |L(eta)| at its nearest point) gets
 *              the whole pinch inside `pinch`; nearReach 0 (the Pocket) zips over all of stage 2, as in round 1
 *   pinch      the window of the pinch for such a tile
 *   roll       the window of the roll (the part next to the double line follows as the pinch closes it)
 *   fold       the window of the fold back; it ends with stage 2
 *   lift       how high the folding part swings: its far edge rises by lift x half the way it travels
 *   neck       the front pouch keeps the double line's backward shift (mu zeta^2, the cleft) only on a neck this
 *              wide in eta next to the double line until it folds back: its body hangs IN FRONT of the tip while
 *              it rolls, instead of reaching back over the double line into the far part
 */
const ACTS = Object.freeze({ nu0: 0.5, pinch: 0.3, roll: Object.freeze([0.08, 0.6]), fold: Object.freeze([0.35, 1]), lift: 0.8, neck: 0.2, landY: 0.9 });
// Round 3: the fold back lands over its last quarter, not half (the rim closes just before the play ends); it starts
// a little earlier (0.35, when the roll is just past half way) and LANDS STRAIGHT DOWN (or up): its move back in y is
// done at landY of it, and the swing (lift, raised from 0.5 to 0.8) peaks later and comes down steeply, so the
// pouch comes onto the far part from above (both sheets of the closed shape are graphs over the plane) instead of
// sliding onto it at 38 degrees from the front, through whatever stands in front of its place (finding 3).
const pinchRamp = ramp(0.3, 0.45), rollRamp = ramp(0.35, 0.35), foldRamp = ramp(0.3, 0.25);

/**
 * out = [sigma, kappa, delta, back] at the time u in (0, 1) of stage 2 for a tile that reaches nearReach into the
 * near half: sigma the pinch (the great circle eta = 0 closes onto the double line; the far part's progress), kappa
 * the roll, delta the fold back, back its move in y (done at ACTS.landY of it: then the part comes straight down onto
 * its place). All in [0, 1], 0 at u = 0 and 1 at u = 1, C1 in u, with zero speed at both ends.
 * Round 3: the zip starts before the middle stop (no pause), at u = `free` of stage 2. Until then sigma is the zip
 * for every tile and nothing rolls or folds back; the windows of ACTS are measured in the time after it,
 * v = (u - free) / (1 - free), and the quick pinch shrinks what is left of the zip: sigma = 1 - (1 - zip(u)) (1 - c pinch(v)),
 * c its share (0: sigma is round 1's zip, crosscapSchedule's s).
 */
function actsTiming(u, nearReach, free, out) {
  const c = smooth(nearReach / ACTS.nu0), v = u <= free ? 0 : (u - free) / (1 - free);
  const z = zipRamp(u), q = c * pinchRamp(v / ACTS.pinch);
  out[0] = q === 0 ? z : 1 - (1 - z) * (1 - q);
  out[1] = rollRamp((v - ACTS.roll[0]) / (ACTS.roll[1] - ACTS.roll[0]));
  out[2] = foldRamp((v - ACTS.fold[0]) / (ACTS.fold[1] - ACTS.fold[0]));
  out[3] = rampF(out[2] / ACTS.landY, 0, 0.3);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The even map, and the way to it
// ---------------------------------------------------------------------------------------------------------------

/**
 * mu: length of the double line as a fraction of the depth hy.
 * gamma: the greatest height of the closed shape is about gamma / 2 of the pillow's.
 */
export const CLEFT = Object.freeze({ mu: 0.58, gamma: 1.9 });
// eps shapes the two profiles: L(eta) = eta sqrt(1 + eps^2) / sqrt(eta^2 + eps^2) and D(eta) = (sqrt(eta^2 + eps^2) - eps) /
// (sqrt(1 + eps^2) - eps)
const EPS = 0.8, nL = Math.sqrt(1 + EPS * EPS), nD = 1 / (Math.sqrt(1 + EPS * EPS) - EPS);
const L = (e) => (e * nL) / Math.sqrt(e * e + EPS * EPS);
const D = (e) => (Math.sqrt(e * e + EPS * EPS) - EPS) * nD;

const DL = 9;                          // points of the double line

/**
 * Stage 2 for a pillow of the frame { xc, yc, hx, hy, hz }, by the times T: a point is given by its pillow coordinates
 * (xi, eta, zeta) and its place is measured from the pillow's centre.
 *   nearReach   |L(eta)| at the point of the tile nearest the camera (0: the tile is the far half, the Pocket)
 *   lift        which way the near part is lifted while it folds back: +1 up (it comes from the lower sheet), -1 down
 * -> closed(xi, eta, zeta, out)       the closed shape
 *    at(t) -> fn(xi, eta, zeta, out)  the map at t in (zipStart, 1)
 *    doubleLine(t)                    the line of self-intersection, in the world, mirrored in z = 0 as the folds are
 */
export function zipOf({ xc, yc, hx, hy, hz }, T, nearReach, lift) {
  const { mu, gamma } = CLEFT, tm = [0, 0, 0, 0], c3 = [0, 0, 0];
  // the time of stage 2 at the middle stop: until then every tile zips alike (actsTiming)
  const free = (T.halfEnd - T.zipStart) / (1 - T.zipStart);
  const timing = (t) => actsTiming((t - T.zipStart) / (1 - T.zipStart), nearReach, free, tm);

  const closed = (xi, eta, zeta, out) => {
    const l = L(eta);
    out[0] = hx * (xi * l); out[1] = hy * (D(eta) + mu * zeta * zeta); out[2] = hz * (gamma * zeta * l);
    return out;
  };

  function at(t) {
    // the pinch (sigma) for every point; the near part also rolls (kappa) and folds back (delta)
    timing(t);
    const sig = tm[0], kap = tm[1], del = tm[2], back = tm[3], ws = 1 - sig, rr = 1 + sig * (gamma - 1);
    // the swing of the fold back: up (or down) and back, highest at del = 0.71, then straight down onto its place
    const liftK = lift * ACTS.lift * hy * Math.sin(PI * del * del);
    return (xi, eta, zeta, out) => {
      const z2 = zeta * zeta, a = hx * xi, b = hz * zeta * rr;
      if (eta >= 0) {
        // the far part: the zip of the Pocket (round 1's stage 2 at the pinch's progress)
        const f = ws + sig * L(eta);
        out[0] = f * a; out[2] = f * b;
        out[1] = hy * (ws * eta + sig * (D(eta) + mu * z2));
        return out;
      }
      // the near part: pinched like the far part's mirror image, rolled about the double line, folded back
      const l = -L(eta), f = ws + sig * l, half = -ws * eta + sig * D(eta);
      // the roll waits for the pinch next to the double line (gate 0 there until sigma = 1), as the twist did
      const gate = ws > 0 ? (sig * l) / (sig * l + ws) : 1, ang = PI * kap * smooth(gate);
      const co = Math.cos(ang), si = ang === PI ? 0 : Math.sin(ang);
      out[0] = f * (co * a - si * b);
      // it swings to the side the tile's near part mostly went to (lift), all of it together: points that swing
      // to their own side instead (up from the lower sheet, down from the upper one) cross more, measured
      out[2] = f * (si * a + co * b) + liftK * half;
      // the cleft's backward shift: all of it next to the double line (continuity), on the body only as it folds back
      const wn = 1 - smooth(-eta / ACTS.neck), shift = wn + (1 - wn) * del;
      out[1] = hy * (sig * mu * z2 * shift + (2 * back - 1) * half);
      return out;
    };
  }

  // the double line of the closed shape: the image of the great circle eta = 0, as a polyline
  const whole = new Float32Array(3 * DL);
  for (let i = 0; i < DL; i++) {
    const u = i / (DL - 1);
    closed(Math.sqrt(1 - u), 0, Math.sqrt(u), c3);
    whole[3 * i] = xc + c3[0]; whole[3 * i + 1] = yc + c3[1]; whole[3 * i + 2] = -c3[2];
  }
  /**
   * The double line at t, 3k numbers: at t = 1 the whole one. Before, only once the sheets that meet along it are
   * within 3 % of meeting (the rim of the Pocket in the last moments of the zip; for a tile that reaches into the near
   * half, the end of the pinch, after which the line is a true double line): then it grows out of the tip along the
   * final line. Empty before (round 3: it no longer floats in the open mouth).
   */
  function doubleLine(t) {
    if (!(t > T.zipStart)) return new Float32Array(0);
    if (t >= 1) return whole.slice();
    const s = timing(t)[0], k = s >= 1 ? 1 : s * smooth((s - DOUBLE_FROM) / (1 - DOUBLE_FROM));
    if (!(k > 0)) return new Float32Array(0);
    const out = new Float32Array(3 * DL);
    for (let i = 0; i < 3 * DL; i += 3) { out[i] = xc + k * (whole[i] - xc); out[i + 1] = yc + k * (whole[i + 1] - yc); out[i + 2] = k * whole[i + 2]; }
    return out;
  }
  return { closed, at, doubleLine };
}

// ---------------------------------------------------------------------------------------------------------------
// The fold
// ---------------------------------------------------------------------------------------------------------------

/**
 * Bands next to the great circle eta = 0 in which the mesh is refined, widest first, one level after the other: an
 * edge whose middle is closer to that circle than the number (in units of eta) is cut in half if it leads toward
 * or away from the circle (edges that run along it are left alone: the surface bends ACROSS the double line).
 * The fine mesh of mesh.js is graded toward the SIDES of a cell and is coarsest along its centre line, which is
 * exactly where the cross-cap folds the surface four to one: left as it is, the walls of the cleft are a handful
 * of large flat facets.
 */
const REFINE = [0.3, 0.15, 0.06];
/** An edge is cut only if its two ends differ in their distance from the circle by more than this share of the band. */
const REFINE_SPAN = 0.2;

/**
 * The mesh with finer triangles next to the lines of the plane that fold onto the great circle eta = 0: the centre
 * lines y = yc + 2 k hy of the kaleidoscope cells. Whether an edge is cut depends on the edge alone, and a triangle
 * with one, two or three cut sides is cut in two, three or four, so the mesh stays conforming (no T-junction).
 * The old vertices keep their indices; a new one sits in the middle of an old edge and takes the piece of a
 * triangle it was made for (the lowest index around it, the convention of mesh.js). Pieces, creases, boundary,
 * locate are untouched.
 */
function refineNearRim(mesh, yc, hy) {
  let n = mesh.n, tri = mesh.tri, tc = mesh.triCell;
  const xs = Array.from(mesh.xy), cs = Array.from(mesh.cell);
  const dist = (y) => { const e = (y - yc) / hy; return Math.abs(e - 2 * Math.round(e / 2)); };
  for (const band of REFINE) {
    const mid = new Map(), n0 = n;                               // the edge -> the vertex in its middle
    const key = (u, v) => (u < v ? u * n0 + v : v * n0 + u);
    const mark = (u, v) => {
      if (dist((xs[2 * u + 1] + xs[2 * v + 1]) / 2) < band && Math.abs(dist(xs[2 * u + 1]) - dist(xs[2 * v + 1])) > REFINE_SPAN * band) mid.set(key(u, v), -1);
    };
    for (let t = 0; t < tri.length; t += 3) { mark(tri[t], tri[t + 1]); mark(tri[t + 1], tri[t + 2]); mark(tri[t + 2], tri[t]); }
    const midOf = (u, v, piece) => {
      const k = key(u, v);
      let w = mid.get(k);
      if (w === undefined) return -1;
      if (w < 0) { w = n++; xs.push((xs[2 * u] + xs[2 * v]) / 2, (xs[2 * u + 1] + xs[2 * v + 1]) / 2); cs.push(piece); mid.set(k, w); } else if (piece < cs[w]) cs[w] = piece;
      return w;
    };
    const out = [], oc = [];
    const put = (a, b, c, piece) => { out.push(a, b, c); oc.push(piece); };
    const d2 = (u, v) => (xs[2 * u] - xs[2 * v]) ** 2 + (xs[2 * u + 1] - xs[2 * v + 1]) ** 2;
    for (let t = 0; t < tc.length; t++) {
      let a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2];
      const p = tc[t];
      let ab = midOf(a, b, p), bc = midOf(b, c, p), ca = midOf(c, a, p);
      const k = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (k === 0) { put(a, b, c, p); continue; }
      if (k === 3) { put(a, ab, ca, p); put(ab, b, bc, p); put(ca, bc, c, p); put(ab, bc, ca, p); continue; }
      // turn the triangle so that the pattern is: k = 1, the side a-b is cut; k = 2, the sides a-b and b-c are cut
      if (k === 1) {
        if (bc >= 0) { [a, b, c] = [b, c, a]; ab = bc; } else if (ca >= 0) { [a, b, c] = [c, a, b]; ab = ca; }
        put(a, ab, c, p); put(ab, b, c, p);
        continue;
      }
      if (ab < 0) { [a, b, c] = [b, c, a]; ab = bc; bc = ca; } else if (bc < 0) { [a, b, c] = [c, a, b]; bc = ab; ab = ca; }
      put(ab, b, bc, p);
      if (d2(ab, c) <= d2(a, bc)) { put(a, ab, c, p); put(ab, bc, c, p); } else { put(a, ab, bc, p); put(a, bc, c, p); }
    }
    tri = out; tc = oc;
  }
  return { ...mesh, n, xy: Float32Array.from(xs), cell: Uint16Array.from(cs), tri: Uint32Array.from(tri) };
}

/**
 * How far the tile reaches into the near half (the part that is turned over in stage 2), and which way that part is
 * lifted as it folds back: +1 when it comes from the lower sheet (turned over, it passes above the far part). The lift is
 * LIFT_GAIN x (the area mean of -zeta over the near part, weighted by |L(eta)|) / (that of |zeta|), clamped to [-1, 1]: a
 * tile whose near part lies mostly on one sheet swings all the way to that side; an even mix does not swing. pillowOf(x, y,
 * cell) -> [xi, eta, zeta]. (Of the Pocket, the far half, there is only what the rounding of its points to 32 bits put
 * over the line.)
 */
const LIFT_GAIN = 2;
function nearPart(mesh, pillowOf) {
  const { n, xy, tri } = mesh, wz = new Float64Array(n), wa = new Float64Array(n);
  let nearReach = 0, num = 0, den = 0;
  const visit = (x, y, cell) => {
    const [, eta, zeta] = pillowOf(x, y, cell);
    if (!(eta < 0)) return null;
    const l = -L(eta);
    if (l > nearReach) nearReach = l;
    return [l, zeta];
  };
  for (let v = 0; v < n; v++) {
    const at = visit(xy[2 * v], xy[2 * v + 1], mesh.cell[v]);
    if (at) { wz[v] = -at[1] * at[0]; wa[v] = Math.abs(at[1]) * at[0]; }
  }
  for (const b of mesh.boundary) for (let j = 0; j < b.cells.length; j++) visit(b.pts[2 * j], b.pts[2 * j + 1], b.cells[j]);
  for (let k = 0; k < tri.length; k += 3) {
    const a = tri[k], b = tri[k + 1], c = tri[k + 2];
    const ar = Math.abs(twiceArea(xy, a, b, c)) / 6;
    num += ar * (wz[a] + wz[b] + wz[c]); den += ar * (wa[a] + wa[b] + wa[c]);
  }
  return { nearReach, lift: den > 0 ? Math.max(-1, Math.min(1, (LIFT_GAIN * num) / den)) : 1 };
}

export default function createFold(group, domain, mesh) {
  // the two pieces: the one in front of the crease, the cell T itself, stays put
  const root = mesh.cells.findIndex((c) => c.parity === 0);
  // (the closed shape's cell is reached from the seed's, across the crease, and the frame is carried there and back: the
  // identity but for the last bits, which every number of stage 1 has)
  const [px, py] = group.kaleido.cell[2], walk = [[px, py, 1, -0], [px, py, -1, 0]];
  const kin = hingeKinematics(group, mesh, { plump: 0.6, root, walk });
  const { cx: xc, cy: yc, hx, hy } = kin.box, hz = kin.hMax, iz = 1 / kin.zMax;
  const p = [0, 0, 0];
  /** The pillow coordinates (xi, eta, zeta) of a point of the tile. */
  const pillowOf = (x, y, cell) => { kin.pillow(x, y, cell, p); p[2] *= iz; return p; };

  const drawn = refineBoundary(group, domain, refineNearRim(mesh, yc, hy));
  const { nearReach, lift } = nearPart(drawn, pillowOf), T = CREASE;
  const frame = { xc, yc, hx, hy, hz }, zip = zipOf(frame, T, nearReach, lift);
  /** A map of zipOf's as a map of the tile. */
  const ofTile = (Z) => (x, y, cell, out) => { pillowOf(x, y, cell); Z(p[0], p[1], p[2], out); out[0] += xc; out[1] += yc; return out; };
  const closed = ofTile(zip.closed), closedPillow = kin.pose(PI, 1);
  const sched = [0, 0, 0], zq = [0, 0, 0], zh = [0, 0, 0];

  /** The map at t > 0, the flap folding toward +z. */
  function over(t) {
    if (t >= 1) return closed;
    crosscapSchedule(t, T, sched);
    const one = sched[0] === PI && sched[1] === 1 ? closedPillow : kin.pose(sched[0], sched[1]);
    if (!(sched[2] > 0)) return one;
    const Z = ofTile(zip.at(t));
    if (one === closedPillow) return Z;
    // the zip has started while stage 1 is still landing: its move away from the half pillow is added to stage 1
    return (x, y, cell, out) => {
      Z(x, y, cell, zq); closedPillow(x, y, cell, zh); one(x, y, cell, out);
      out[0] += zq[0] - zh[0]; out[1] += zq[1] - zh[1]; out[2] += zq[2] - zh[2];
      return out;
    };
  }

  return {
    // the mesh to draw: finer triangles where the surface folds onto the double line, finer outline (as in hinge.js)
    mesh: drawn,
    stops: crosscapStops(T),
    duration: 7,
    /** The motion mirrored in the plane z = 0, the flap tucking under: THE PAINT, at the top. */
    at(t) {
      if (!(t > 0)) return flatMap;
      const F = over(t);
      return (x, y, cell, out) => { F(x, y, cell, out); out[2] = -out[2]; return out; };
    },
    doubleLine: (t) => [zip.doubleLine(t)],
    finalMap: CLEFT,
    /** The frame of the closed shape: normalised (M, Dp, V) -> world (xc + hx M, yc + hy Dp, hz V). */
    frame,
  };
}
