// unfold-eye.js — the page's camera on Unfold's picture: what it must hold, its way over the pattern of a flat surface, and the
// renderer's view that shows the same. Pure: no DOM, no WebGL.

import { copyPlace, placePoint } from './vendor/folding/tiling3d.js';
import { clamp01 } from './unfold-scene.js';
import { eyeWayOut, eyeWayFrom, evalEyeFrame } from './unfold-eye-way.js';
import { smooth } from './vendor/zipper/geo/vec.js';
import { HOME_EYE } from './round-plate.js';
import { qconj, qmul, qpow, rollQ, viewOf } from './turn.js';
import { frameOverPatternHyp } from './unfold-hyp.js';
import { mapUnfold, tilingOf } from './unfold.js';

/**
 * What the Surface's camera is to hold, in the world's measure, while The Folding's picture stands in it: the page's
 * own frame of its figure, grown to hold every point of the picture with `pad` of room round it.
 *   pos, n   the picture's points, in The Folding's coordinates (a scene's pos, a tiling's)
 *   pad      how much wider than the picture the frame is to be where the picture is what widens it (1: none)
 * -> { c, r }
 * While the picture is inside the page's frame the answer is that frame, to the last digit: the eye does not move
 * when the view opens, nor through the first leg of a figure that fills its frame less than `pad` asks. Past that it
 * is the sphere about the middle of the box of the two together (the page's frame and the picture, in The Folding's
 * own axes) that holds both: as The Folding frames its own pictures, about the middle of their box, once the picture
 * has outgrown the figure. It is a continuous function of where the points are, whatever their order (the sheet and
 * the pattern are two meshes of one tile), and so of the scrubber alone: never of time.
 */
export function frameFor(place, pos, n, pad = 1) {
  const k = Math.max(1, pad), f = frameIn(place, pos, n, k);
  return f.home ? { c: place.home.c.slice(), r: place.home.r } : { c: place.toWorld(f.c), r: f.r * k * place.sc };
}
/** frameFor's sphere before its room is added, in The Folding's coordinates: { c, r, home: it is the page's own frame }. */
function frameIn(place, pos, n, k) {
  const c0 = place.toFold(place.home.c), r0 = place.home.r / (place.sc * k), e = 3 * n;
  let x0 = c0[0] - r0, x1 = c0[0] + r0, y0 = c0[1] - r0, y1 = c0[1] + r0, z0 = c0[2] - r0, z1 = c0[2] + r0, out = 0;
  for (let i = 0; i < e; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2], dx = x - c0[0], dy = y - c0[1], dz = z - c0[2];
    if (dx * dx + dy * dy + dz * dz > r0 * r0) out++;
    if (x < x0) x0 = x; else if (x > x1) x1 = x;
    if (y < y0) y0 = y; else if (y > y1) y1 = y;
    if (z < z0) z0 = z; else if (z > z1) z1 = z;
  }
  if (!out) return { c: c0, r: r0, home: true };
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  let d2 = 0;
  for (let i = 0; i < e; i += 3) {
    const dx = pos[i] - c[0], dy = pos[i + 1] - c[1], dz = pos[i + 2] - c[2], q = dx * dx + dy * dy + dz * dz;
    if (q > d2) d2 = q;
  }
  return { c, r: Math.max(Math.sqrt(d2), r0 + Math.hypot(c[0] - c0[0], c[1] - c0[1], c[2] - c0[2])), home: false };
}

// ---- the eye over the pattern ---------------------------------------------------------------------------------------
// The copies come out of one another through the air (a mirror's copy turns over under the paper, a turn's swings
// round its point), a layer at a time, so the sphere about what is shown swells and sinks and shifts with every copy:
// held as it is, the picture would shake (a tenth of its size from one frame to the next at its worst, and three
// times the way it has to go in all). The Folding eases its camera after that sphere in time. Here the eye is a
// function of the scrubber alone (nothing may move while the thumb is still, and the same place of the rail is the
// same picture whichever way one came to it), so the way is made smooth in the scrubber instead:
//   - one line: from the frame of the flat tile to the frame of the whole pattern, the spheres between nested, each
//     in the next (the centre goes as the radius grows);
//   - never forward: the eye is where the least sphere of that family is that has held every copy so far;
//   - a pace with a limit: it sets out before a layer does, so that it need never go faster than EYE_PACE of the
//     whole way in the pattern's half of the scrubber. The way is measured as the eye sees it, by the logarithm of
//     the radius: equal steps are equal changes of the picture's size.
function hullOf(xy, n) {
  const idx = Array.from({ length: n }, (_, i) => i).sort((p, q) => xy[2 * p] - xy[2 * q] || xy[2 * p + 1] - xy[2 * q + 1]);
  const cr = (o, a, b) => (xy[2 * a] - xy[2 * o]) * (xy[2 * b + 1] - xy[2 * o + 1]) - (xy[2 * a + 1] - xy[2 * o + 1]) * (xy[2 * b] - xy[2 * o]);
  const lower = [], upper = [];
  for (const i of idx) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop(); lower.push(i); }
  for (let j = idx.length - 1; j >= 0; j--) { const i = idx[j]; while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop(); upper.push(i); }
  lower.pop(); upper.pop();
  return lower.concat(upper).map((i) => [xy[2 * i], xy[2 * i + 1]]);
}
export const eyeOverPattern = (scene, place, pad = 1) => eyeWayFrom(eyeWayFlat, scene, place, pad, frameIn);
function eyeWayFlat(scene, place, k) {
  const T = tilingOf(scene);
  if (scene.t !== 0) mapUnfold(scene, 0);
  if (!T.hull) T.hull = hullOf(T.xy, T.nv);
  const H = T.hull, buf = new Float32Array(3 * T.copies.length * H.length), out = [0, 0, 0];
  const at = (u) => {
    const tau = clamp01(u) * T.plan.T;
    let m = 0;
    for (const c of T.copies) {
      const pl = copyPlace(T, c, tau);
      if (!pl) continue;
      for (const h of H) { placePoint(pl, h[0], h[1], out); buf[m++] = out[0]; buf[m++] = out[1]; buf[m++] = out[2]; }
    }
    return m;
  };
  return eyeWayOut(scene, place, k, frameIn, at, buf);
}

export const frameOverPattern = (scene, place, pad, u) => (
  scene.hyp ? frameOverPatternHyp(scene, place, pad, u, frameIn) : evalEyeFrame(eyeOverPattern(scene, place, pad), place, u)
);

// From the Surface's home view of the tile to Pattern's view of the plane. Compute this once, independently
// of the hand: cam.q still carries every turn the person makes, even while the copies are coming out.
export function patternTurn(scene, place) {
  const start = qmul(viewOf(HOME_EYE.az, HOME_EYE.el), place.q);
  let roll = 0;
  if (scene.hyp?.open) {
    const W = scene.hyp.W;
    // Pattern repeats along x. A wedge has a mirror on the vertical there, its bisector here.
    if (W.period) roll = -W.along * Math.PI / 2;
    else if (W.shape === 'wedge') roll = Math.PI / (2 * W.tube.n);
  } else if (scene.hyp) {
    // The hyperbolic disc has no common choice of cut. Remove just the tilt, keeping its in-plane turn.
    roll = 2 * Math.atan2(start[2], start[3]);
  } else {
    // The Folding draws the cylinder's mirrors and the Klein bottle's glides upright, Pattern horizontally.
    // For a wallpaper the same axes recur after a half turn. Take the nearer of the two.
    if (scene.id === '**' || scene.id === 'xx') roll = Math.PI / 2;
    roll += Math.PI * Math.round((2 * Math.atan2(start[2], start[3]) - roll) / Math.PI);
  }
  return qmul(qconj(start), rollQ(roll));
}

/**
 * The renderer's view of The Folding's world for the page's camera, so that a point of it is seen where the page's
 * camera sees the point of the figure it lies on.
 *   cam     the Surface's camera now (gl3.js, S.camera): { q, target, radius, zoom, fov, margin }
 *   aspect  the picture's width over its height
 *   R       the renderer's own numbers: { fovY, margin, zoomMin, zoomMax } (render3d.js)
 * -> { q, zoom, center, radius }: for R.setView({ q, zoom }) and R.setFrame({ center, radius }, true)
 * The two cameras hold a frame differently (the page's sphere fills 1/1.02 of the smaller side at half an angle of
 * 0.25, the renderer's 1/1.1 at 14 degrees); the radius asked of the renderer is the one that shows the plane
 * through the target at the page's scale. Their angles differ by a fortieth, so a point a radius nearer the eye than
 * the target is drawn within a hundredth of where the page draws it.
 */
export function eyeFor(place, cam, aspect, R, tile = 0) {
  const a = aspect > 0 ? aspect : 1;
  const fit = Math.max(1, 1 / Math.min(1, a)), halfP = cam.fov / 2, halfR = R.fovY / 2, fitHalf = Math.min(halfR, Math.atan(Math.tan(halfR) * a));
  const zoom = Math.max(R.zoomMin, Math.min(R.zoomMax, cam.zoom));
  // the page: dist = radius fit margin / sin(halfP) / zoom, half a height at the target dist tan(halfP)
  // the renderer: dist = radius margin / sin(fitHalf) / zoom, half a height dist tan(halfR), in The Folding's measure
  const half = ((cam.radius * fit * cam.margin) / Math.sin(halfP) / cam.zoom) * Math.tan(halfP);
  const radius = ((half / place.sc) * Math.sin(fitHalf) * zoom) / (R.margin * Math.tan(halfR));
  // Leave the figure and the single tile exactly where they were. Both directions follow the same eased arc.
  const turn = tile > 0 && place.patternTurn ? qmul(place.q, qpow(place.patternTurn, smooth(tile))) : place.q;
  return { q: qmul(cam.q, turn), zoom, center: place.toFold(cam.target), radius };
}
