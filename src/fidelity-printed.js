// fidelity-printed.js — how many pixels of the Surface one texel of its print covers, on a printed figure that wears a picture.
//
// His note of Tue 22 Dec 2026, 12:02, of oo in the Surface: "it's actually quite blurry and pixelated". The page's own count
// said one pixel to a texel, sharp, where a texel lay over eleven: it knew the donut's picture alone (fidelity-torus.js). This
// reads the figure as gl3-printed.js draws it: its corners where they stand, and where each of them is read. A print that is a
// rule (skin-print.js) has no texels, and is not asked.
//
//   const read = createPrintMeter()
//   read(sample, W, H) -> { ppt, worstPpt } | null
//        sample: { vp, corners, stride, frame, size, fine, texels }: the camera; the corners of the figure's mesh as they stand, so many
//        numbers to each; the frame the pass draws (torus-print.js, updateRoll); the picture's side, texels; and, at rest, the
//        sharp pictures that it is read off in the place of that one, each as large (fine-coat.js). W, H: the canvas,
//        px. ppt: over the figure in sight, by area, across the way a texel is stretched most; worstPpt: 19 parts in 20 of it
//        are under that (its few most stretched triangles say nothing of what an eye sees)
//        texels: [across, down], of a picture that has not as many to a unit the one way as the other: the sharp one of a flat shape at rest (flat-coat.js)
//        laid: how often the stage has laid the mesh whose corners these are: another figure's stood there for the first look at a surface that came after the donut, and what that said (156 px to a texel, on ff) stayed until
//        the eye moved
//        ink: { piece, side, toPiece(view) }, of a flow, whose picture is made of ink on a grid of its own over one piece of the surface (fluid-domain.js), `side` texels a side: toPiece is the motion from the picture that is seen
//        by that view to the piece. Each place is as sharp as the coarser of the two is there. Until Tue 29 Dec 2026 the Jets on 23∞ had the picture's 7.6 px to a texel by this count whatever their ink was
//        and of a flat figure and a round one, that read their picture as their sheet lies: { piece, side, texels(u, v) }, so many of the ink's to a unit of the sheet's flat picture there (surface-quality.js, inkOf); and where a window of finer
//        ink lies over all that is read, { piece, side, covers }: one of its texels covers so many of the picture's
//        or, of one that lies open: { lies, frame, size, high }, how it lies in the pane (printed-unfold.js, printFrame), and the picture's two sides, texels. (Until Fri 25 Dec 2026 only where a hand was on it. What came back soft
//        from the end of Unfold, with no hand on it any more, had one pixel to a texel by the page's count, and twelve in sight)
//
// Pure: no DOM, no GL.

import { apply, mul } from './hyp.js';
import { foldPoint } from './fluid-domain-fold.js';
import { sightOf } from './open-picture.js';
import { isDiscShape } from './printed-shapes.js';
import { PLANES } from './three-planes.js';

/** Places of a pane, those nearest its middle first. */
const FROM_MIDDLE = Array.from({ length: 23 * 23 }, (_, i) => [((i % 23) - 11) / 11.5, (Math.floor(i / 23) - 11) / 11.5]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/**
 * What lies open wears a picture of its tile, drawn for that as it lies there by itself, and not again under a hand that brings it nearer (page-open-hand.js). So many pixels of a canvas W wide one texel covers, whichever
 * way it is drawn out most, at the place of the pane that is nearest the middle of the disc or the globe. (Where a copy lies there that is read off the tile's own ink, as much as in the middle of the tile)
 * Until the hand rests: then the parts of it that the pane shows are drawn finer (open-picture.js, finerParts).
 */
function openPpt({ lies, frame, size, high = size }, W, H) {
  const { kappa, pole, camera, x, y, shift } = lies, { shape, cell } = frame;
  const plane = PLANES[kappa], { reach = 0, lens = 1, pole: worn = 1, even = false } = cell || {}, home = plane.inv(camera);
  const seen = (u, v) => { const s = u * u + v * v; return kappa > 0 && !pole ? [u, v, 1].map((c) => c / Math.sqrt(1 - s)) : kappa < 0 ? [u, v, Math.sqrt(1 - s)] : plane.lift(u, v); };
  const [u, v] = [x, y].map((k, i) => (kappa ? Math.max(-0.65, Math.min(0.65, (Math.max(-1, Math.min(1, shift[i])) - shift[i]) / k)) : 0)), there = seen(u, v);
  // (which of the copies lies there, and which place of the picture that is read at. Until Fri 25 Dec 2026 every one was taken to be as sharp as the middle of the tile)
  const look = cell && shape.copies ? sightOf(frame, { width: W, height: H, density: 1, lies }, size, high) : null, spot = look?.(u * x + shift[0], v * y + shift[1]);
  if (spot) return spot.seen;
  // (and where a hand has slid the tile from there and no copy has come, at the place nearest to the pane's middle that has any of it. Until Fri 25 Dec 2026 it was a place beside the tile, which wears nothing: 19 px of the screen to one
  // of ooo, whose picture was crisp)
  if (look && frame.hand) { for (const at of FROM_MIDDLE) { const there = look(...at); if (there) return there.seen; } return 0; }
  const M = mul(shape.view, kappa && shape.alike?.() && plane.dist([0, 0, 1], apply(home, there)) > shape.reach ? plane.toOrigin(there) : home);
  /** Where a place of the pane is read, in texels: as the sheet is (gl3-printed.js, sampleAt). */
  const read = (a, b) => {
    const p = plane.flat(apply(M, seen(a, b))), r = Math.hypot(...p);
    if (!kappa) return [p[0] * size, p[1] * high];
    const k = 0.47 * size * lens * (worn ? 1 : 2 / (1 + r * r)) * (reach > 0 && r > 1e-6 ? (2 * Math.atanh(Math.min(0.99999, r))) / reach / r : 1) * (even ? 1 / Math.sqrt(1 + r * r) : 1);
    return p.map((c) => c * k);
  };
  // (by two small steps from there: the shorter of the two ways that a step of one pixel can be in the picture)
  const e = 1e-4, px = (e * x * W) / 2, o = read(u, v), [a, b] = [read(u + e, v), read(u, v + e)].map((p) => p.map((c, i) => (c - o[i]) / px)), sum = a[0] ** 2 + a[1] ** 2 + b[0] ** 2 + b[1] ** 2, det = a[0] * b[1] - a[1] * b[0];
  return 1 / Math.sqrt((sum - Math.sqrt(Math.max(0, sum * sum - 4 * det * det))) / 2);
}

/** How many triangles are looked at, about. */
const SEEN = 700;

/**
 * Where corner i of the closed mesh is read, in texels, into two numbers of `out` from o on; `k`: the first of the three numbers of its place, where it is read off a near copy (or, at rest, off one of the sharp pictures, `lens` times nearer).
 * (Under a slider each picture asks it of two thousand corners: a list for each of them took a tenth of the script. Wed 30 Dec 2026)
 */
function reader({ shape, near, view, cell }, size, uv, fine, texels) {
  const V = shape.view;
  // (a picture that is no square has as many texels as one of `size` a side: torus-print.js, laid by its `sides`)
  const { reach = 0, lens = 1, sides: [across, down] = [1, 1], aside: [ax, ay] = [0, 0] } = cell || {}, wide = 0.47 * lens, [W, H] = texels ?? [size * across, size * down];
  if (!isDiscShape(shape.id)) return (out, o, i) => { const u = uv[2 * i], v = uv[2 * i + 1]; out[o] = W * (V[0] * u + V[1] * v + V[2]); out[o + 1] = H * (V[3] * u + V[4] * v + V[5]); };
  const laid = (out, o, X, Y, w) => {
    let x = X / w, y = Y / w;
    const r = reach > 0 ? Math.hypot(x, y) : 0;
    if (r > 1e-6) { const k = Math.min(1, (2 * Math.atanh(Math.min(0.99999, r))) / reach) / r; x *= k; y *= k; }
    out[o] = size * (across * (0.5 + ax) + wide * x); out[o + 1] = size * (down * (0.5 + ay) - wide * y);
  };
  if (fine) {
    const { places } = fine;
    return (out, o, i, k, M, near) => { const a = places[k], b = places[k + 1], c = places[k + 2], r = (0.47 * near) / (M[6] * a + M[7] * b + M[8] * c + 1); out[o] = size * (0.5 + r * (M[0] * a + M[1] * b + M[2] * c)); out[o + 1] = size * (0.5 - r * (M[3] * a + M[4] * b + M[5] * c)); };
  }
  if (near) {
    const { places } = near;
    return (out, o, i, k, M) => { const a = places[k], b = places[k + 1], c = places[k + 2]; laid(out, o, M[0] * a + M[1] * b + M[2] * c, M[3] * a + M[4] * b + M[5] * c, M[6] * a + M[7] * b + M[8] * c + 1); };
  }
  return (out, o, i) => { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y, u = 2 * x, v = 2 * y, t = 1 + r; laid(out, o, V[0] * u + V[1] * v + V[2] * t, V[3] * u + V[4] * v + V[5] * t, V[6] * u + V[7] * v + V[8] * t + 1 - r); };
}

/** Where the three corners of a triangle have their ink, in texels, that stand at `q` as the piece has them: all three by the way home of its middle. */
function inkUnder({ piece, side }, q) {
  const F = foldPoint(piece, [0, 1].map((k) => q[0][k] + q[1][k] + q[2][k]).map((v, _, [x, y]) => v / Math.sqrt(Math.max(1e-12, (q[0][2] + q[1][2] + q[2][2]) ** 2 - x * x - y * y)))).M;
  return q.flatMap((p) => { const [x, y, z] = apply(F, p); return [x, y].map((v, k) => (v / (1 + z) / (2 * piece.domHalf[k])) * side); });
}

/** So many numbers there are to a triangle: its three corners, the three places they are read at, and the three that their ink has. */
const EACH = 15;
/** Some of the triangles: so many numbers of them, laid into `list`, or into a longer one. (With no ink to be asked for its places are all one) */
function take({ frame, size, fine, ink, texels }, list) {
  const { shape, near, view } = frame, { uv, tri } = shape.mesh.at(1), at = reader(frame, size, uv, fine, texels), step = 3 * Math.max(1, Math.round(tri.length / 3 / SEEN)), parts = fine ? fine.parts : near ? near.parts : [{ first: 0, count: tri.length }];
  const need = EACH * parts.reduce((n, p) => n + Math.ceil(p.count / step), 0), out = need > list.length ? new Float64Array(need) : list;
  let much = 0;
  /** Where a triangle of a flat or a round sheet has its ink, in texels as wide as they are in the middle of it. */
  const inkOn = (of, i) => { const at = [0, 1, 2].flatMap((c) => [uv[2 * of[i + c]], uv[2 * of[i + c] + 1]]), k = ink.texels((at[0] + at[2] + at[4]) / 3, (at[1] + at[3] + at[5]) / 3); return at.map((v) => k * v); };
  const add = (of, i, base, M, lens, places = null, toPiece = null) => {
    for (let c = 0; c < 3; c++) { const j = of[i + c]; out[much + c] = j; at(out, much + 3 + 2 * c, j, base + 3 * j, M, lens); }
    if (toPiece) out.set(inkUnder(ink, [0, 1, 2].map((c) => { const o = base + 3 * of[i + c]; return apply(toPiece, apply(M, [places[o], places[o + 1], places[o + 2]])); })), much + 9); else if (ink?.texels) out.set(inkOn(of, i), much + 9); else if (ink?.covers) for (let k = 3; k < 9; k++) out[much + 6 + k] = out[much + k] / ink.covers; else out.fill(0, much + 9, much + EACH);
    much += EACH;
  };
  // (until Sun 27 Dec 2026 a figure at rest was judged by the one picture that it has while it moves: oo in the Chain was blurry by the page's count, at 2.7 px to a texel, where the four that it wears are laid for 1.15, fine-coat.js)
  if (fine) { const to = ink?.toPiece && fine.pictures.map(({ from }) => ink.toPiece(from)); for (const p of parts) for (let i = p.first; i < p.first + p.count; i += step) add(fine.tri, i, 3 * p.from, p.read, fine.pictures[p.picture].lens, fine.places, to?.[p.picture]); }
  else if (near) { const to = ink?.toPiece?.(view); for (const p of parts) { const M = mul(view, p.at); for (let i = p.first; i < p.first + p.count; i += step) add(near.tri, i, 3 * p.from, M, 1, near.places, to); } }
  else for (let i = 0; i < tri.length; i += step) add(tri, i, 0, null, 1);
  return { list: out, much };
}

/** The areas by how far a texel is stretched there, eight to an octave from a sixteenth of a pixel on. */
const BINS = 120;
/** So many px of the screen a texel covers, the way it is drawn out most, in the triangle whose two sides are (ux, uy) and (vx, vy) there and have the places at `o` and after it in the picture. 0: it has no width in that. */
function stretched(taken, o, ux, uy, vx, vy) {
  const px = taken[o + 2] - taken[o], py = taken[o + 3] - taken[o + 1], qx = taken[o + 4] - taken[o], qy = taken[o + 5] - taken[o + 1], D = px * qy - py * qx;
  if (!(Math.abs(D) > 1e-12)) return 0;
  const a = (ux * qy - vx * py) / D, b = (vx * px - ux * qx) / D, c = (uy * qy - vy * py) / D, d = (vy * px - uy * qx) / D, s = a * a + b * b + c * c + d * d, det = a * d - b * c;
  return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2);
}
const binOf = (far) => Math.max(0, Math.min(BINS - 1, Math.round(8 * (Math.log2(far) + 4)))), farOf = (bin) => 2 ** (bin / 8 - 4);

export function createPrintMeter() {
  const eye = new Float64Array(16), P = new Float64Array(6), bins = new Float64Array(BINS);
  let taken = new Float64Array(0), much = 0, of = {}, W0 = 0, H0 = 0, reading = null;
  return (sample, W, H) => {
    if (!sample || !(W > 0 && H > 0 && sample.size > 0)) return null;
    if (sample.lies) { const ppt = openPpt(sample, W, H); return ppt > 0 && ppt < Infinity ? { ppt, worstPpt: ppt } : null; }
    const { vp, corners, stride, frame, size, fine = null, laid = 0, ink = null } = sample, same = of.shape === frame.shape && of.near === frame.near && of.view === frame.view && of.cell === frame.cell && of.size === size && of.fine === fine && of.piece === ink?.piece && of.side === ink?.side;
    let still = same && of.laid === laid && W === W0 && H === H0;
    for (let i = 0; still && i < 16; i++) still = eye[i] === vp[i];
    if (still) return reading;
    if (!same) { ({ list: taken, much } = take(sample, taken)); of = { shape: frame.shape, near: frame.near, view: frame.view, cell: frame.cell, size, fine, piece: ink?.piece, side: ink?.side }; }
    of.laid = laid; eye.set(vp); W0 = W; H0 = H;
    // (a figure of the disc is laid the other way round: gl3-shaders.js, front)
    const front = isDiscShape(frame.shape.id) ? -1 : 1;
    let all = 0, sum = 0;
    bins.fill(0);
    triangle: for (let t = 0; t < much; t += EACH) {
      for (let c = 0; c < 3; c++) {
        const o = stride * taken[t + c], x = corners[o], y = corners[o + 1], z = corners[o + 2], w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (!(w > 0)) continue triangle;
        P[2 * c] = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w; P[2 * c + 1] = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
        if (Math.abs(P[2 * c]) > 1 || Math.abs(P[2 * c + 1]) > 1) continue triangle;
      }
      const ux = (P[2] - P[0]) * W / 2, uy = (P[3] - P[1]) * H / 2, vx = (P[4] - P[0]) * W / 2, vy = (P[5] - P[1]) * H / 2, area = front * (ux * vy - uy * vx);
      // (from the picture to the screen, and from the ink)
      const far = area > 0 ? stretched(taken, t + 3, ux, uy, vx, vy) : 0; if (!far) continue;
      const seen = Math.max(far, stretched(taken, t + 9, ux, uy, vx, vy));
      all += area; sum += seen * area; bins[binOf(seen)] += area;
    }
    if (!(all > 0)) return (reading = null);
    let past = 0, k = 0;
    while (k < BINS - 1 && (past += bins[k]) < 0.95 * all) k++;
    return (reading = { ppt: sum / all, worstPpt: Math.max(farOf(k), sum / all) });
  };
}
