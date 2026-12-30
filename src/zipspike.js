// zipspike.js — a cone point of Zip it up as a spike on its ball, in the shape of the Surface's own figure. Pure: no DOM.
//
// His note of Fri 18 Dec 2026, 13:33, on 732: "when I'm doing the zip proof, I want the endpoints to be more pointed,
// like in the original visualization of the shape." And of Tue 15 Dec, 13:27: "they should zip up to cone points."
// Until now a zipped cone point was a flat mark on a round ball. The Surface's figure has a spike there, the cone of
// angle 2 pi / order (figure-sizes.js, spikeOf; gl3-figure.js, spikeRings): the same spike stands on Zip it up's ball, its tip in
// the point's colour, its mark beyond the tip.
//
//   spikeDims(order, R, k)        the spike of a cone point of that order on a ball of radius R, k times the figure's
//   coneRing(patch)               where the cone points of a patch stand on their ball: { psi, k, under }
//   coneDir(site, ring, index, of) the direction of point `index` of `of` from the ball's middle
//   roomFor(cones)                how much room a ball with those spikes needs in its frame
//   addSpike(scene, opts)         the spike as a part of a zipper Scene (vendor/zipper/geo/scene.js)

import { smooth } from './vendor/zipper/geo/vec.js';
import { spikeOf } from './figure-sizes.js';
import { combine3 } from './gl-math.js';

/** A spike is drawn in this many sectors round its axis, and this many rings from its tip to its foot. */
export const SPIKE_SECTORS = 20, SPIKE_RINGS = 14;
/** The share of its way from the tip to the foot that wears the point's colour (the figure's tip pales into the body over about as much). */
export const SPIKE_TIP = 0.3;
/**
 * Its foot sits this far under the ball's sphere (the ball is drawn in flat faces, a ten-thousandth inside it), and
 * runs this much past its own circle. Both small: the zipper's sheet lets what is behind it show (theme.js, opacity
 * 0.8), and a foot sunk deeper or run further stood under the ball's skin as a paler collar round the spike.
 */
const FOOT_IN = 0.0015, FOOT_OVER = 0.02;
/** A cusp's horn on this ball, of the figure's (which is as long as the ball's radius, and would take the picture's room). */
export const CUSP_SHORT = 0.62;
/** How far beyond the tip the point's mark stands, in ball radii (the page's own marks stand a little beyond the tip too). */
export const MARK_BEYOND = 0.07;

/**
 * Where the cone points of a patch stand on the ball, about site 0 (where the patch's rim is while they are zipped):
 * psi, the angle from that site; k, how much smaller than the figure's spikes theirs are.
 * A surface with no handle and no crosscap has the ball to itself: its points stand far out, 1.2 from the site, where
 * the eye sees them from the side, as on the Surface's figure. With handles or crosscaps to come, the five sites round
 * site 0 are theirs (view.js, freeSite), so the points keep to the ring between, 0.62 out, and their spikes are
 * smaller. More points than have room on their ring are smaller still.
 * under: beside one crosscap and nothing else they lie along the lower side of the ring. The crosscap stands up on the
 * screen in the end (vendor/zipper/zipper/lie.js, standAfter), and a point above it would stand behind it.
 */
export function coneRing(patch) {
  const zips = patch && patch.zips ? [...patch.zips.values()] : [];
  const points = zips.filter((z) => z.kind === 'cone' || z.kind === 'cusp'), n = points.length;
  const alone = !zips.some((z) => z.kind === 'tube' || z.kind === 'waist' || z.kind === 'cross'), under = zips.length === n + 1 && zips.some((z) => z.kind === 'cross');
  const psi = alone ? 1.2 : 0.62;
  // (the widest foot among them, at the figure's size: 0.26 of the radius; each has 2.3 feet of the ring to itself)
  const room = n > 0 ? (stepOf({ under }, n) * Math.sin(psi)) / (2.3 * 0.26) : 1;
  return { psi, k: Math.min(alone ? 1 : 0.62, room), alone, under };
}
/** How far apart two neighbours of so many points are round the ring: evenly all round it, or, if they lie under a crosscap, from its left to its right, and higher up on both sides where there are many of them. */
const stepOf = ({ under }, of) => (under ? Math.max(Math.PI, Math.min(1.4 * Math.PI, 0.56 * (of - 1))) / Math.max(1, of - 1) : (2 * Math.PI) / of);

/**
 * The screen's right and up in the world as the view opens (zipview.js: the eye at azimuth 0, 55 degrees up). The points
 * of a ring are laid by them, so that the eye sees none of them point straight down, where the view's strip of keys is.
 */
export const EYE_EL = (55 * Math.PI) / 180, SCREEN_RIGHT = Object.freeze([1, 0, 0]), SCREEN_UP = Object.freeze([0, Math.sin(EYE_EL), Math.cos(EYE_EL)]);

/**
 * The unit direction, from the ball's middle, of point `index` of `of` on the ring (coneRing) about a site (sites.js: its
 * normal n). Round the ring they are evenly apart, and laid by the screen: straight down falls between two of them
 * (one point alone stands up; two stand left and right; three up, down left and down right). Under a crosscap one stands
 * to the right, two left and right, three left, down and right.
 */
export function coneDir(site, ring, index, of) {
  const n = site.n, q = n[0] * SCREEN_RIGHT[0] + n[1] * SCREEN_RIGHT[1] + n[2] * SCREEN_RIGHT[2];
  // (the site's own axes nearest the screen's: to the right, and up, which is n x right for a site that faces the eye)
  let t1 = [SCREEN_RIGHT[0] - q * n[0], SCREEN_RIGHT[1] - q * n[1], SCREEN_RIGHT[2] - q * n[2]], l1 = Math.hypot(t1[0], t1[1], t1[2]);
  if (l1 < 1e-6) { t1 = [site.e1[0], site.e1[1], site.e1[2]]; l1 = Math.hypot(t1[0], t1[1], t1[2]) || 1; }
  t1 = [t1[0] / l1, t1[1] / l1, t1[2] / l1];
  const t2 = [n[1] * t1[2] - n[2] * t1[1], n[2] * t1[0] - n[0] * t1[2], n[0] * t1[1] - n[1] * t1[0]];
  const count = Math.max(1, of), th = -Math.PI / 2 + (ring.under ? (count === 1 ? Math.PI / 2 : (index - (count - 1) / 2) * stepOf(ring, count)) : ((index + 0.5) * 2 * Math.PI) / count);
  const c = Math.cos(ring.psi), s = Math.sin(ring.psi), ct = Math.cos(th), st = Math.sin(th);
  const d = [c * n[0] + s * (ct * t1[0] + st * t2[0]), c * n[1] + s * (ct * t1[1] + st * t2[1]), c * n[2] + s * (ct * t1[2] + st * t2[2])];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
}

/**
 * How much room a ball with these spikes needs in its frame, in ball radii, as the view opens: its points with their
 * marks reach `down`, `up` and to the `side` of its middle on the screen (the ball itself: 1 each way). Below the
 * picture is the view's strip of keys, which the bare ball's frame clears by its 1.42 (view.js, slots): so the frame is
 * 1.42 of the way down, and a little more than the way up and to the side.
 *   cones   [{ dir, far }]: a point's direction, and how far from the middle its mark's far side is, in ball radii
 */
export function roomFor(cones, low = 1.42, other = 1.06) {
  let down = 1, up = 1, side = 1;
  for (const { dir, far } of cones) {
    const x = far * (dir[0] * SCREEN_RIGHT[0] + dir[1] * SCREEN_RIGHT[1] + dir[2] * SCREEN_RIGHT[2]), y = far * (dir[0] * SCREEN_UP[0] + dir[1] * SCREEN_UP[1] + dir[2] * SCREEN_UP[2]);
    if (-y > down) down = -y;
    if (y > up) up = y;
    if (Math.abs(x) > side) side = Math.abs(x);
  }
  return Math.max(low * down, other * up, other * side);
}

/** The spike of a cone point of that order (Infinity: a cusp's horn) on a ball of radius R, k times the figure's: { th0, h, cusp }. */
export function spikeDims(order, R, k = 1) {
  const sp = spikeOf(Number.isFinite(order) && order >= 2 ? order : order === Infinity ? Infinity : 2, R);
  // (a cusp's horn is as long as the ball's radius on the figure: on this ball, which has the points round it, CUSP_SHORT of that)
  const kk = sp.cusp ? CUSP_SHORT * k : k;
  return { th0: sp.th0 * kk, h: sp.h * kk, cusp: !!sp.cusp };
}

const slerpUnit = (a, b, w) => {
  const d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), th = Math.acos(d);
  if (th < 1e-6) return [a[0], a[1], a[2]];
  const s = Math.sin(th), x = Math.sin((1 - w) * th) / s, y = Math.sin(w * th) / s;
  return combine3(x, a, y, b);
};
/** Between two unit directions, along the great circle. */
export const dirBetween = (a, b, w) => (w <= 0 ? [a[0], a[1], a[2]] : w >= 1 ? [b[0], b[1], b[2]] : slerpUnit(a, b, w));

/** How high the spike stands over the ball at the share t of the way from its tip (0) to its foot's circle (1), of its height. */
export const spikeProfile = (t, cusp = false) => {
  const s = 1 - Math.max(0, Math.min(1, t));
  // (a cone point: the figure's own law, gl3-figure.js spikeRings. A cusp: a horn, thinner toward its end.)
  return cusp ? Math.pow(s, 2.6) : Math.pow(s, 1.5);
};

/**
 * A spike on the ball about c of radius R, as a part of a zipper Scene.
 *   order, k    the cone point's order (Infinity: a cusp), and how many times the figure's size
 *   dir()       -> the unit direction from c in which it stands now
 *   grow()      -> 0 (nothing: it is not there) .. 1 (its whole height); its foot grows with it, from a point
 *   tint        the tint of its tip's triangles (render3d.js: 4 + i takes colour i of the style's palette); 0: none
 * -> { from, to, foot(): the middle of its foot on the ball, tip(): the world point of its tip now, beyond(): where its mark stands, dims }
 */
export function addSpike(scene, { c, R, order, k = 1, dir, grow = () => 1, tint = 0 }) {
  const dims = spikeDims(order, R, k), S = SPIKE_SECTORS, m = SPIKE_RINGS;
  // rings 0 .. iTip wear the tint; iTip .. m are the body's; then one more, past the foot's circle and under the sphere
  const iTip = Math.max(1, Math.round(SPIKE_TIP * m));
  const tipRings = iTip + 1, bodyRings = m - iTip + 2;
  const base = scene.alloc((tipRings + bodyRings) * S), body0 = base + tipRings * S;
  const band = (v0, rings) => {
    for (let i = 0; i + 1 < rings; i++) for (let j = 0; j < S; j++) {
      const a = v0 + i * S + j, b = v0 + i * S + ((j + 1) % S), d = a + S, e = b + S;
      // (counter-clockwise seen from outside: the tip is ring 0, and the rings go round the axis counter-clockwise)
      scene.tri(a, d, e); scene.tri(a, e, b);
    }
  };
  band(base, tipRings); band(body0, bodyRings);
  if (tint) tintRange(scene, base, body0, tint);
  const cs = new Float64Array(S), sn = new Float64Array(S);
  for (let j = 0; j < S; j++) { cs[j] = Math.cos((2 * Math.PI * j) / S); sn[j] = Math.sin((2 * Math.PI * j) / S); }
  const frame = () => {
    const d = dir();
    // (a tangent that does not flip as the axis moves: the one nearest a fixed direction that is not the axis)
    const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], q = d[0] * ref[0] + d[1] * ref[1] + d[2] * ref[2];
    let e1 = [ref[0] - q * d[0], ref[1] - q * d[1], ref[2] - q * d[2]];
    const l = Math.hypot(e1[0], e1[1], e1[2]) || 1;
    e1 = [e1[0] / l, e1[1] / l, e1[2] / l];
    return { d, e1, e2: [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]] };
  };
  const ringAt = (i) => {                                   // the ring's place on its way: t 0 the tip .. 1 the foot's circle, and beyond
    const t = i <= m ? i / m : 1 + FOOT_OVER, tt = Math.min(1, t), sink = smooth((tt - 0.5) * 2);
    return { th: dims.th0 * t, up: spikeProfile(tt, dims.cusp), sink: (i <= m ? FOOT_IN * sink : 2 * FOOT_IN) };
  };
  const rings = [];
  for (let i = 0; i <= iTip; i++) rings.push(ringAt(i));
  for (let i = iTip; i <= m + 1; i++) rings.push(ringAt(i));
  scene.onUpdate((P) => {
    const g = Math.max(0, Math.min(1, grow()));
    if (!(g > 0.002)) {                                     // not there yet: all of it is one point inside the ball
      for (let v = base; v < base + rings.length * S; v++) { P[3 * v] = c[0]; P[3 * v + 1] = c[1]; P[3 * v + 2] = c[2]; }
      return;
    }
    const { d, e1, e2 } = frame(), wide = Math.sqrt(g);
    for (let i = 0; i < rings.length; i++) {
      const rg = rings[i], rad = R * (1 - rg.sink) + g * dims.h * rg.up, A = rad * Math.cos(wide * rg.th), B = Math.max(i === 0 ? 1e-4 * R : 0, rad * Math.sin(wide * rg.th));
      for (let j = 0; j < S; j++) {
        const v = 3 * (base + i * S + j), ux = e1[0] * cs[j] + e2[0] * sn[j], uy = e1[1] * cs[j] + e2[1] * sn[j], uz = e1[2] * cs[j] + e2[2] * sn[j];
        P[v] = c[0] + A * d[0] + B * ux; P[v + 1] = c[1] + A * d[1] + B * uy; P[v + 2] = c[2] + A * d[2] + B * uz;
      }
    }
  });
  const along = (r) => { const d = dir(); return [c[0] + r * d[0], c[1] + r * d[1], c[2] + r * d[2]]; };
  return {
    from: base, to: base + rings.length * S, dims,
    foot: () => along(R),
    tip: () => along(R + Math.max(0, Math.min(1, grow())) * dims.h),
    beyond: () => along(R + Math.max(0, Math.min(1, grow())) * dims.h + MARK_BEYOND * R),
  };
}

/** The tint of a stretch of a Scene's vertices; the Scene then answers tint() for the stage (stage.js hands it to the renderer). */
function tintRange(scene, from, to, value) {
  if (!scene.spikeTints) {
    scene.spikeTints = [];
    const was = typeof scene.tint === 'function' ? scene.tint.bind(scene) : null;
    scene.tint = () => {
      const got = was ? was() : null, t = new Uint8Array(scene.count);
      if (got) t.set(got.length > scene.count ? got.subarray(0, scene.count) : got);
      for (const [a, b, v] of scene.spikeTints) t.fill(v, a, b);
      return t;
    };
  }
  scene.spikeTints.push([from, to, value]);
}
