// color-sym.js — three-slot color-symmetry permutations for kaleidoscope jets, wells, and point features.
// Crossing wall i multiplies perm on the right by its swap (SYM_PERMS 0..5); twistRgb maps slot mixtures via M P_p M^-1.

import { det3, inv3 as glInv3 } from './gl-math.js';

/** The six permutations of three slots, by their number: the identity first. */
export const SYM_PERMS = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/** The number of a permutation (0 for one that is not a permutation of three). */
export function permCode(p) {
  if (!p) return 0;
  const a = p[0], b = p[1];
  return a === 0 ? (b === 2 ? 2 : 0) : a === 1 ? (b === 0 ? 1 : 3) : a === 2 ? (b === 0 ? 4 : 5) : 0;
}

/** The permutation of a number. */
export const permOf = (code) => SYM_PERMS[code >= 0 && code < 6 ? code | 0 : 0];

/** A wall's swap as a permutation: 0 keeps the slots, 1 swaps 0 and 1, 2 swaps 1 and 2. */
export const swapOf = (swap) => (swap === 1 ? SYM_PERMS[1] : swap === 2 ? SYM_PERMS[2] : SYM_PERMS[0]);

/** `perm` after a wall with this swap is crossed: perm ∘ swap. */
export function swapPerm(perm, swap) {
  if (swap === 1) return [perm[1], perm[0], perm[2]];
  if (swap === 2) return [perm[0], perm[2], perm[1]];
  return [perm[0], perm[1], perm[2]];
}

/** The product p ∘ q: first q, then p. */
export const mulPerm = (p, q) => [p[q[0]], p[q[1]], p[q[2]]];

/** The inverse of a permutation. */
export function invPerm(p) {
  const out = [0, 1, 2];
  for (let k = 0; k < 3; k++) out[p[k]] = k;
  return out;
}

/** The slots a swap keeps. */
export const keptBy = (swap) => (swap === 1 ? [2] : swap === 2 ? [0] : [0, 1, 2]);

/**
 * The three inks of a colour symmetry, by slot. Their first tones add up to a grey, and each second tone is the
 * first drawn the same way towards white: so a permutation of the slots, as a linear map of colours (twistRgb),
 * keeps white and black and carries each ink's tones onto another ink's. The colours are near the page's first three
 * (jets.js, JET_INKS: azure, vermilion, emerald), and in the order that leaves the triangle the fluid lives in as
 * the page colours ∗238 without the symmetry: the 3-corner's stream vermilion, the 8-corner's emerald, the 2-corner's
 * azure (slotsFor gives those corners the slots 0, 1 and 2).
 */
const TINT = [0.68, 0.3];
const tint = (a) => [TINT[0] * a[0] + TINT[1], TINT[0] * a[1] + TINT[1], TINT[0] * a[2] + TINT[1]];
const FIRST = { emerald: [0.2, 0.55, 0.24], vermilion: [0.98, 0.33, 0.08], azure: [0.1, 0.4, 0.96] };
export const SYM_INKS = ['vermilion', 'emerald', 'azure'].map((name) => ({ name, a: FIRST[name].slice(), b: tint(FIRST[name]) }));

const inv3 = (m) => (Math.abs(det3(m)) > 1e-9 ? glInv3(m) : null);

/**
 * The inks as the shaders take them: `M`, a matrix with the three first tones for its columns, and `Minv`, its
 * inverse (both column by column, as WebGL's uniformMatrix3fv wants them). Null if the three colours lie in a plane.
 */
export function inkBasis(inks = SYM_INKS) {
  const M = [...inks[0].a, ...inks[1].a, ...inks[2].a], Minv = inv3(M);
  return Minv ? { M, Minv } : null;
}

const BASIS = inkBasis(SYM_INKS);

/** How much of each ink a colour holds: the three numbers w with  w0 a_0 + w1 a_1 + w2 a_2 = rgb. */
export function inkParts(rgb, basis = BASIS) {
  const m = basis.Minv, r = rgb[0], g = rgb[1], b = rgb[2];
  return [m[0] * r + m[3] * g + m[6] * b, m[1] * r + m[4] * g + m[7] * b, m[2] * r + m[5] * g + m[8] * b];
}

/** A colour with its inks permuted: what the slot k held is shown in the ink perm[k]. */
export function twistRgb(rgb, perm, basis = BASIS) {
  if (!perm || (perm[0] === 0 && perm[1] === 1)) return [rgb[0], rgb[1], rgb[2]];
  const w = inkParts(rgb, basis), M = basis.M, out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const c = 3 * perm[k];
    out[0] += w[k] * M[c]; out[1] += w[k] * M[c + 1]; out[2] += w[k] * M[c + 2];
  }
  return out;
}

/** The colour that `perm` shows as `rgb`: twistRgb undone. */
export const untwistRgb = (rgb, perm, basis = BASIS) => twistRgb(rgb, invPerm(perm), basis);

/**
 * sinh of the distance from the point q of the fluid's domain to each of its walls. (A wall is kept as the image w of
 * the domain's own middle o across it: the wall is the line midway between the two, with the unit normal
 * (w - o) / sqrt(2 (w_z - 1)).)
 */
export function wallDistances(domain, q) {
  const q2 = Math.hypot(1, q[0], q[1]);
  return (domain.walls || []).map(({ w }) => (q2 * w[2] - q[0] * w[0] - q[1] * w[1] - q2) / Math.sqrt(Math.max(1e-12, 2 * (w[2] - 1))));
}

/** A slot for each of `pools`, the slots it may have (none: `emptyFallback`): one no other has, as long as there is one. */
function assignConstrainedSlots(pools, emptyFallback) {
  const order = pools.map((_, i) => i).sort((x, y) => (pools[x].length || 4) - (pools[y].length || 4) || x - y);
  const used = new Set(), out = new Array(pools.length).fill(0);
  for (const i of order) {
    const pool = pools[i].length ? pools[i] : emptyFallback, free = pool.filter((s) => !used.has(s));
    out[i] = free.length ? free[0] : pool[0];
    used.add(out[i]);
  }
  return out;
}

/**
 * The slots of the jets and wells of a kaleidoscope with a colour symmetry (jets.js, buildJets).
 *
 * `jets`: each with its place `q` in the fluid's domain, its `kind` and its `radius`. A corner's jet runs beside the
 * nearer of the walls, and so does any other that stands within its own radius of one: its slot has to be one that
 * wall's swap keeps. Among those it takes one no other jet has, as long as there is one: the jets with the fewest to
 * choose from choose first, and so three corners come out in three inks.
 * `wells`: each with its places `copies` (the first its own) and the jet it belongs to, `of` (an index into jets, or
 * -1). A well takes its jet's slot if every wall it touches keeps that; else a slot they all keep; and where
 * there is none (the 3-corner of ∗238), its jet's all the same.
 *
 * Returns { jets: [slot…], walls: [the wall each jet runs beside, or -1…], wells: [slot…] }.
 */
export function slotsFor(domain, jets, wells = []) {
  const swaps = (domain.walls || []).map((w) => w.colorSwap || 0);
  const beside = jets.map((j) => {
    const d = wallDistances(domain, j.q);
    let best = -1;
    for (let i = 0; i < d.length; i++) if (best < 0 || d[i] < d[best]) best = i;
    if (best < 0) return -1;
    return j.kind === 'corner' || Math.asinh(Math.max(0, d[best])) < (j.radius || 0) ? best : -1;
  });
  const slot = assignConstrainedSlots(beside.map((i) => (i < 0 ? [0, 1, 2] : keptBy(swaps[i]))), [0, 1, 2]);
  const wellSlot = wells.map((wl) => {
    const own = wl.of >= 0 && wl.of < jets.length ? slot[wl.of] : 0;
    const at = wl.copies && wl.copies[0] && wl.copies[0].q;
    if (!at) return own;
    const d = wallDistances(domain, at);
    let keep = [0, 1, 2];
    for (let i = 0; i < d.length; i++) {
      if (Math.asinh(Math.max(0, d[i])) < 0.5 * (wl.radius || 0)) keep = keep.filter((s) => keptBy(swaps[i]).includes(s));
    }
    return keep.includes(own) || !keep.length ? own : keep[0];
  });
  return { jets: slot, walls: beside, wells: wellSlot };
}

/**
 * Assign color slots to fixed points (`places`) on the fluid domain, preferring slots preserved by all
 * incident walls (when non-empty) and otherwise allocating distinct unused slots in fewest-options-first order.
 */
export function pointSlots(domain, places, eps = 1e-5) {
  const swaps = (domain.walls || []).map((w) => w.colorSwap || 0);
  const kept = places.map((q) => {
    let keep = [0, 1, 2];
    const d = wallDistances(domain, q);
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) < eps) keep = keep.filter((s) => keptBy(swaps[i]).includes(s));
    return keep;
  });
  return assignConstrainedSlots(kept, [0, 1, 2]);
}

/**
 * Map kaleidoscope corner order -> color slot directly from intersecting domain wall reflections.
 */
export function cornerSlots(domain) {
  const walls = domain.walls || [], swaps = walls.map((w) => w.colorSwap || 0), corners = [];
  for (let i = 0; i < walls.length; i++) for (let j = i + 1; j < walls.length; j++) {
    const a = walls[i].g, b = walls[j].g;
    const tr = a[0] * b[0] + a[1] * b[3] + a[2] * b[6] + a[3] * b[1] + a[4] * b[4] + a[5] * b[7] + a[6] * b[2] + a[7] * b[5] + a[8] * b[8];
    if (!(tr < 3 - 1e-9)) continue;                                      // (two walls that do not meet)
    const angle = 0.5 * Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
    corners.push({ order: Math.round(Math.PI / angle), kept: keptBy(swaps[i]).filter((s) => keptBy(swaps[j]).includes(s)) });
  }
  const slot = assignConstrainedSlots(corners.map((c) => c.kept), [0, 1, 2]);
  const out = new Map();
  corners.forEach((c, i) => { if (!out.has(c.order)) out.set(c.order, slot[i]); });
  return out;
}

/** A colour as the page's painters take one: #rrggbb. */
export const hexOfRgb = (c) => '#' + [0, 1, 2].map((k) => Math.round(255 * Math.max(0, Math.min(1, c[k]))).toString(16).padStart(2, '0')).join('');
