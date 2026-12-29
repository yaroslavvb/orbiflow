// color-sym.js — three-slot color-symmetry permutations for kaleidoscope jets, wells, and point features.
// Crossing wall i multiplies perm on the right by its swap (SYM_PERMS 0..5); twistRgb maps slot mixtures via M P_p M^-1.
// And the inks of a colouring of "Time + Color" that the walls carry over (tc-inks.js): they stand round a wheel, which a wall turns.

import { I3, det3, inv3 as glInv3 } from './gl-math.js';
import { applyColorSwap } from './tree.js';
import { tcInk } from './ink-palette.js';
import { flowOf } from './tc-group.js';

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
export { applyColorSwap as swapPerm } from './tree.js';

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
 * (ink-palette.js, JET_INKS: azure, vermilion, emerald), and in the order that leaves the triangle the fluid lives in as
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

// ---- the inks of a colouring, round a wheel
//
// On ∗238c three inks stand in three slots, and a wall changes two of them. Under "Time + Color" a colouring of n colours can be carried over the walls
// of the surface's own piece in the same way, where the fluid's grid does not hold n copies of that (tc-inks.js). What is wanted is a linear map of colours for each
// symmetry: it takes each ink's two tones to those of another, and leaves white and black. For then ink that is mixed of them, faded, or whitened by a flash
// comes out as the other copy would have it, to the last digit. Off the line from black to white there are two directions left, so n inks go round in them as the
// places of a wheel: ink c is  g·white + P (cos 2πc/n, sin 2πc/n), its second tone the same drawn towards white, and the maps are the wheel's turns and its flips.
// Two inks are changed by one flip, which leaves alone a third direction, their mean: so azure and vermilion are the page's own (the second tones within 0.035).
// Of three and more the wheels are the nearest to the page's inks (ink-palette.js, tcInk) as the eye has it (OKLab, a hue and its strength before how light it is). Of three the first
// tones are those but for 0.03, which is hardly seen. The second, which the page turns to another hue, azure to cyan and vermilion to orange, a wheel can only draw towards white, and they are 0.08 off.
// The farthest of all is the amber of six, an olive here (0.15).
//
// Which map the copy of a place has is told by three numbers, as it is with the slots: [turned by, flipped, the sheet] of a wheel, [the ink that each slot shows] there;
// and by one number in a table or beside a wall (inkCode, wallCode). `sym` is a piece's colorSym: its mode is 1 with the slots, and n on a wheel of n.

/** The wheels: g, the part of white in the first tone; h and s, that in the second, and how far it is out beside the first; P's two columns. */
const WHEELS = {
  3: { g: 0.4665, h: 0.6832, s: 0.7010, p: [-0.2990, 0.0082, 0.4949], q: [0.3992, -0.2272, -0.2158] },
  4: { g: 0.5265, h: 0.7290, s: 0.6963, p: [-0.4322, -0.1076, 0.3870], q: [0.4328, -0.2189, 0.0405] },
  5: { g: 0.5021, h: 0.6798, s: 0.7549, p: [-0.4463, 0.0043, 0.3330], q: [0.1775, -0.2967, 0.2562] },
  6: { g: 0.4891, h: 0.6895, s: 0.7187, p: [-0.4749, 0.0581, 0.4328], q: [0.2253, -0.2724, 0.2222] },
  7: { g: 0.4937, h: 0.6934, s: 0.6709, p: [-0.4001, -0.0131, 0.4139], q: [0.3304, -0.3412, 0.1547] },
  8: { g: 0.5207, h: 0.7043, s: 0.7010, p: [-0.2913, -0.0725, 0.4647], q: [0.3692, -0.3091, -0.0081] },
};
const isWheel = (sym) => !!sym && (sym.mode ?? 1) !== 1;
/** How many inks a wheel has. (With offsets in time alone it is one of a single ink, that nothing turns: it counts the sheets, and its mode is 0, for the walls change no colour.) */
const inksOn = (sym) => sym.mode || 1;
const wheels = new Map();

/** The wheel of n colours, as a piece's colorSym: { mode: n, name, inks, basis }, its basis white and P (of two colours: white, half of the way from the one to the other, and their mean). */
export function wheelOf(n) {
  if (!wheels.has(n)) wheels.set(n, n === 1 ? { mode: 0, name: 'wheel', inks: [], basis: { M: I3.slice(), Minv: I3.slice() } } : n === 2 ? wheelOfTwo() : wheelOfMany(n));
  return wheels.get(n);
}
/**
 * The same for a piece whose pictures have so many `sheets`, one for each time (fluid-sheets.js): a wall of it leads from sheet to sheet as well, and which of them a place is on is the third of the numbers that its copy is told by.
 */
export function wheelOnSheets(n, sheets) {
  const key = `${n}/${sheets}`;
  if (!wheels.has(key)) wheels.set(key, { ...wheelOf(n), sheets });
  return wheels.get(key);
}
const wheelFrom = (n, p, q, tones) => ({
  mode: n, name: 'wheel',
  inks: tones.map((f, c) => ({ name: tcInk(n, c).name, a: [0, 1, 2].map((i) => f(i, 0)), b: [0, 1, 2].map((i) => f(i, 1)) })),
  basis: { M: [1, 1, 1, ...p, ...q], Minv: glInv3([1, 1, 1, ...p, ...q]) },
});
function wheelOfMany(n) {
  const { g, h, s, p, q } = WHEELS[n];
  return wheelFrom(n, p, q, Array.from({ length: n }, (_, c) => (i, second) => {
    const a = (2 * Math.PI * c) / n, out = p[i] * Math.cos(a) + q[i] * Math.sin(a);
    return second ? h + s * out : g + out;
  }));
}
function wheelOfTwo() {
  const [one, two] = [tcInk(2, 0), tcInk(2, 1)], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const half = (tone) => [0, 1, 2].map((i) => (one[tone][i] - two[tone][i]) / 2), mean = (tone) => [0, 1, 2].map((i) => (one[tone][i] + two[tone][i]) / 2);
  const p = half('a'), m = mean('a'), g = (m[0] + m[1] + m[2]) / 3, q = m.map((x) => x - g);
  const pb = half('b'), mb = mean('b'), h = (mb[0] + mb[1] + mb[2]) / 3, s = dot(pb, p) / dot(p, p), t = dot(mb, q) / dot(q, q);
  return wheelFrom(2, p, q, [1, -1].map((way) => (i, second) => (second ? h + t * q[i] + way * s * p[i] : m[i] + way * p[i])));
}
/** The number of the map that takes each colour c to perm[c] on a wheel, or -1 where no turn and no flip does. */
export function wheelCode(perm) {
  const n = perm.length, k = perm[0];
  if (n > 2 ? perm.every((x, c) => x === (c + k) % n) : k === 0) return k;
  return perm.every((x, c) => x === (k - c + n) % n) ? n + k : -1;
}
/**
 * Whether the colours of the assignment `tc` ({ kind, turns, vals, flow }) can be carried over walls (tc-inks.js): its kernel asks before there is one, and its piece after. It is asked of what the copies do within a beat: where time moves the colours by itself,
 * half of the period may be nothing but another colour, or nothing at all, and there are fewer times than copies.
 */
export function inksCanCross(tc) {
  const flow = flowOf(tc);
  return tc.kind === 'H' && !tc.turns && (flow.some((v) => v.p.some((x, c) => x !== c)) || new Set(flow.map((v) => v.t)).size < flow.length) && flow.every((v) => wheelCode(v.p) >= 0);
}

/** The colours of the piece itself. */
export const inkHome = (sym) => (isWheel(sym) ? [0, 0, 0] : [0, 1, 2]);
/** Those of the copy behind a wall whose number is `swap`, for a place that stands in the copy `perm`. */
export function crossInk(sym, perm, swap) {
  if (!isWheel(sym)) return applyColorSwap(perm, swap);
  const n = inksOn(sym), by = swap || 0, k = by % n, flip = Math.floor(by / n) % 2;
  return [(perm[0] + (perm[1] ? n - k : k)) % n, perm[1] ^ flip, sym.sheets ? (perm[2] + Math.floor(by / (2 * n))) % sym.sheets : 0];
}
/** The number of a wall that does `code` to the colours, a map of the wheel (wheelCode), and leads so many sheets on. */
export const wallCode = (sym, code, sheets = 0) => code + 2 * inksOn(sym) * sheets;
/** How many such copies there can be by their colours, the number of one, and the one of a number. */
export const inkCodes = (sym) => (isWheel(sym) ? 2 * inksOn(sym) : SYM_PERMS.length);
export const inkCode = (sym, perm) => (isWheel(sym) ? perm[0] + inksOn(sym) * perm[1] : permCode(perm));
export const inkOfCode = (sym, code) => (isWheel(sym) ? [code % inksOn(sym), Math.floor(code / inksOn(sym)), 0] : permOf(code));
/** The colour `rgb` of the piece itself as the copy `perm` shows it. */
export function turnInk(sym, rgb, perm) {
  if (!isWheel(sym)) return twistRgb(rgb, perm, sym.basis);
  if (!perm || (!perm[0] && !perm[1])) return [rgb[0], rgb[1], rgb[2]];
  const [w, y, z0] = inkParts(rgb, sym.basis), a = (2 * Math.PI * perm[0]) / sym.mode, c = Math.cos(a), s = Math.sin(a), z = perm[1] ? -z0 : z0, { M } = sym.basis;
  return [0, 1, 2].map((i) => M[i] * w + M[3 + i] * (c * y - s * z) + M[6 + i] * (s * y + c * z));
}
/** The colour that the copy `perm` shows as `rgb`: turnInk undone. */
export const turnInkBack = (sym, rgb, perm) => (isWheel(sym) ? turnInk(sym, rgb, perm && (perm[1] ? perm : [(inksOn(sym) - perm[0]) % inksOn(sym), 0, 0])) : untwistRgb(rgb, perm, sym.basis));

/** A colour as the page's painters take one: #rrggbb. */
export const hexOfRgb = (c) => '#' + [0, 1, 2].map((k) => Math.round(255 * Math.max(0, Math.min(1, c[k]))).toString(16).padStart(2, '0')).join('');
