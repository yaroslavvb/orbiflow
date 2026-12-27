// fluid-domain-remap.js — the fields of one torus laid over another torus of the same flat surface, with nothing stretched.

import { tcToldSince } from './tc-kernel.js';

/** The two sides of a torus of 2222 in the slides that its Length and Twist give (flat.js, modelOf): the first is a of the one and c of the other, the second b and d. */
function sidesIn({ len, tw, e1, e2 }) {
  const inSlides = ([x, y]) => { const v = (y * len) / 4; return [Math.round(x / len - 2 * tw * v), Math.round(v)]; }, [a, c] = inSlides(e1), [b, d] = inSlides(e2);
  return [a, b, c, d];
}
/**
 * After a Cut 2222 is told in another plane (flat.js; how that lies to the one before: tc-kernel.js, tcToldFrom). The new torus lies turned in the old plane, and maybe a slide or half of one aside, and the picture is to
 * stay as it is: { U, Uinv, T, Tinv, turn }, with `old_uv = fract(U * new_uv + T)` and `new_uv = fract(Uinv * old_uv + Tinv)`; `turn`, the angle by which the new plane lies turned in the old one, is for what has a direction.
 *
 * Until Sat 26 Dec 2026 the fields were laid over by the sides of the two alone, and the ink leapt, by a slide, a half or a quarter of a turn. The Jets painted it over within seconds; while they were stopped it stayed so,
 * under "Time + Color" with blue ink at the orange nozzles.
 *
 * Null where there was no cut between the two, or where they are not tori of one lattice (an assignment that comes or goes with the cut).
 */
export function cutRemap(oldDomain, newDomain) {
  const { told: was, len, tw } = oldDomain, { told: now } = newDomain;
  if (!was || !now || String(was.at) === String(now.at)) return null;
  // (a place of the new torus in its slides, in those of the old one, and by the old one's sides)
  const [a, b, c, d, x, y] = tcToldSince(was, now), [p, q, r, s] = sidesIn(oldDomain), [e, f, g, h] = sidesIn(newDomain), det = p * s - q * r, bySides = (u, v) => [(s * u - q * v) / det, (p * v - r * u) / det];
  const [A, C] = bySides(a * e + b * g, c * e + d * g), [B, D] = bySides(a * f + b * h, c * f + d * h), T = bySides(x, y), k = A * D - B * C;
  if (![A, B, C, D].every(Number.isInteger) || Math.abs(k) !== 1) return null;
  const Uinv = [D / k, -B / k, -C / k, A / k];
  return { U: [A, B, C, D], Uinv, T, Tinv: [-Uinv[0] * T[0] - Uinv[1] * T[1], -Uinv[2] * T[0] - Uinv[3] * T[1]], turn: Math.atan2((4 * c) / len, (a + 2 * tw * c) * len) };
}

/**
 * The fluid's fields carried from one torus of a flat surface to another of the same surface, under "Time + Color"
 * (tc-kernel.js): the torus of the symmetries that cost nothing is a whole number of the surface's own tori, and a
 * change of the offsets changes that number.
 *
 * His notes of Fri 11 Dec 2026, 10:30 and 10:32, on ∞∞: "When I'm adding time offsets, my scale jumps. ... when I
 * add plus one, it just stretches things. ... find a way to make it so that visually there is no change"; and with
 * Play on: "The time stretches." The fields were kept as they lay in their textures, and the textures were laid over
 * a torus twice as long: every thing in the picture twice as long.
 *
 * Both tori are told in the surface's own lattice: [a, b, c, d] with the torus's sides a e1 + c e2 and b e1 + d e2
 * (whole numbers; a frieze has the one side, a whole number of its steps). `old_uv = fract(U * new_uv)` with
 * U = (old)^-1 (new). Where the new torus holds the old one a whole number of times, U is of whole numbers: the old
 * fields lie over the new torus again and again, and the picture is the same to the last pixel. Where it does not
 * (offsets taken away), a part of the old fields is kept, at its own size, and the rest of the picture changes as it
 * must; nothing is stretched.
 *
 * Null where the two are the same torus, or not two tori of one flat surface of the same shape (a slider's reshaping
 * is unimodularLatticeRemap's).
 */
export function tcLatticeRemap(oldDomain, newDomain) {
  if (!oldDomain || !newDomain || oldDomain.kind !== 'E' || newDomain.kind !== 'E') return null;
  if (!oldDomain.tc && !newDomain.tc) return null;
  if (oldDomain.rosette || newDomain.rosette || !!oldDomain.frieze !== !!newDomain.frieze || oldDomain.euclidKey !== newDomain.euclidKey) return null;
  const own = (d) => (d.tc && d.tc.base ? d.tc.base : d), bo = own(oldDomain), bn = own(newDomain);
  if (!bo.e1 || !bo.e2 || !bn.e1 || !bn.e2) return null;
  // (the surface's own lattice must be the same one, side for side)
  const size = Math.hypot(bn.e1[0], bn.e1[1]) + Math.hypot(bn.e2[0], bn.e2[1]);
  if (Math.abs(bo.e1[0] - bn.e1[0]) + Math.abs(bo.e1[1] - bn.e1[1]) + Math.abs(bo.e2[0] - bn.e2[0]) + Math.abs(bo.e2[1] - bn.e2[1]) > 1e-9 * size) return null;
  const inOwn = (d) => {
    const L = d.tc && d.tc.lat;
    if (!L) return [1, 0, 0, 1];
    if (L.frieze) return [L.pa.length, 0, 0, 1];
    return L.ij ? [L.ij[0][0], L.ij[1][0], L.ij[0][1], L.ij[1][1]] : null;
  };
  const A = inOwn(oldDomain), B = inOwn(newDomain);
  if (!A || !B) return null;
  const detA = A[0] * A[3] - A[1] * A[2], detB = B[0] * B[3] - B[1] * B[2];
  if (!detA || !detB) return null;
  // U = A^-1 B
  const snap = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v);
  const U = [(A[3] * B[0] - A[1] * B[2]) / detA, (A[3] * B[1] - A[1] * B[3]) / detA, (-A[2] * B[0] + A[0] * B[2]) / detA, (-A[2] * B[1] + A[0] * B[3]) / detA].map(snap);
  if (U[0] === 1 && U[1] === 0 && U[2] === 0 && U[3] === 1) return null;
  const det = U[0] * U[3] - U[1] * U[2];
  return { U, Uinv: [U[3] / det, -U[1] / det, -U[2] / det, U[0] / det].map(snap), det, whole: U.every((v) => Number.isInteger(v)) };
}

/**
 * Exact discrete integer unimodular basis remap U in GL_2(Z) between two non-frieze
 * Euclidean fluid domains (e.g. when 2222 Gauss lattice reduction snaps across tw = +/-0.25
 * or swaps/flips basis vectors as len changes).
 *
 * Returns null if no discrete basis change occurred (U == I) or domains are incompatible;
 * otherwise returns `{ U, Uinv, det }` where:
 *   - `old_uv = fract(U * new_uv)` maps a new-basis torus coordinate to the same physical
 *     point's old-basis torus coordinate (for texture remap of vel/dye/pressure/sparkInk),
 *   - `new_uv = fract(Uinv * old_uv)` maps particle coordinates (sparkState) forward.
 */
export function unimodularLatticeRemap(oldDomain, newDomain) {
  if (!oldDomain || !newDomain || oldDomain.kind !== 'E' || newDomain.kind !== 'E') return null;
  if (oldDomain.frieze || newDomain.frieze || oldDomain.euclidKey !== newDomain.euclidKey) return null;

  let u00, u01, u10, u11;
  if (Array.isArray(oldDomain.gaussU) && Array.isArray(newDomain.gaussU) && oldDomain.gaussPair === newDomain.gaussPair) {
    const [a, b, c, d] = oldDomain.gaussU, [e, f, g, h] = newDomain.gaussU, detOld = a * d - b * c;
    if (Math.abs(detOld) !== 1) return null;
    u00 = (d * e - b * g) / detOld; u01 = (d * f - b * h) / detOld;
    u10 = (-c * e + a * g) / detOld; u11 = (-c * f + a * h) / detOld;
  } else {
    if (!oldDomain.inv || !newDomain.e1 || !newDomain.e2) return null;
    const [a, b, c, d] = oldDomain.inv, [e1x, e1y] = newDomain.e1, [e2x, e2y] = newDomain.e2;
    const m00 = a * e1x + b * e1y, m01 = a * e2x + b * e2y, m10 = c * e1x + d * e1y, m11 = c * e2x + d * e2y;
    u00 = Math.round(m00); u01 = Math.round(m01); u10 = Math.round(m10); u11 = Math.round(m11);
    if (Math.max(Math.abs(m00 - u00), Math.abs(m01 - u01), Math.abs(m10 - u10), Math.abs(m11 - u11)) > 0.25) return null;
  }

  const detU = u00 * u11 - u01 * u10;
  if (Math.abs(detU) !== 1 || (u00 === 1 && u01 === 0 && u10 === 0 && u11 === 1)) return null;
  const z = (v) => (v === 0 ? 0 : v);
  return { U: [z(u00), z(u01), z(u10), z(u11)], Uinv: [z(u11 / detU), z(-u01 / detU), z(-u10 / detU), z(u00 / detU)], det: detU };
}
