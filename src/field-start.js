// field-start.js — where the waves of a field come from on the surface's own piece (field-piece.js), and what it begins with on the grid over that: waves that have run out of every place already, spirals where a round about a place
// costs time, still water with its stir, or a seed of noise. Each color has a field of its own, a tile of the picture beside those of the others. Pure: no DOM, no WebGL.

import { apply3, clamp, invIso, mul3 } from './gl-math.js';
import { farOf, homeOf, placeOf, pointOf, toMiddle, unitAt } from './field-piece.js';

const TAU = 2 * Math.PI, I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** So far from a center a place beside it lies: a part of a wave, of the way to the next center, and of that to the piece's middle. */
const BESIDE = { wave: 0.35, next: 0.45, middle: 0.6 };
/**
 * Where the waves begin, one place for each source of the surface (sourcesOf), at home: { x, tip (a cusp's), color (`colorOf`), arms, f (the source's number), about (the center that the place is beside) }. A center whose turn costs nothing sends rings, and one whose turn costs
 * time alone a spiral with so many `arms`, about itself. About a center that changes the colors, or turns time round, each copy has a place of its own beside it, toward its middle: from the center itself the waves of two
 * colors would be alike everywhere, and no color would show. `bySide`: and so has one about which copies are turned over, where the surface has two sides (field-piece.js, twoSided). At the center itself the Pool's stir was given to the
 * one side alone and ended at the center's own mirrors: a small star on them. (The Rings begin on both sides there, and keep the center.)
 */
export function stirsOf(P, sources, { wave, colorOf, bySide = false }) {
  const { kind } = P, middle = [0, 0, 1];
  return sources.map((s, f) => {
    const [first, ...others] = s.around, isMixed = others.some((k) => (bySide && k.f !== first.f) || k.r !== first.r || k.p.some((x, i) => x !== first.p[i])), base = { x: s.x, tip: null, color: colorOf(s, f), arms: 0, f };
    if (!isMixed && !s.isCore) return { ...base, tip: s.tip };
    if (!isMixed && !s.tip && Math.abs(s.turn) > 0.5) return { ...base, arms: Math.round(s.turn) };
    if (s.tip) return base;                                              // (a place down the cusp)
    const T = toMiddle(kind, s.x), y = apply3(T, middle), a = Math.atan2(y[1], y[0]), next = Math.min(...sources.map((o) => (o === s || o.tip ? Infinity : farOf(kind, s.x, o.x))));
    const d = Math.min(BESIDE.wave * wave, BESIDE.next * next, BESIDE.middle * farOf(kind, s.x, middle)), r = kind === 'E' ? d : kind === 'H' ? Math.tanh(0.5 * d) : Math.tan(0.5 * d);
    return { ...base, about: s.x, x: apply3(invIso(kind, T), pointOf(kind, r * Math.cos(a), r * Math.sin(a))) };
  });
}

/**
 * A second place for the water of a surface that has one source alone, a torus or a strip, for the `n`th stir there. It is the center of nothing. About a source every wave is the same on either side of it, so over a slide that costs half a period it
 * is its own opposite half way to the next one, and nothing there for good: a straight frame round every tile, with a board of cells in it where the colors change too. The second is three fifths as strong, and a quarter of the period later.
 */
export function besideOf(P, stir, n) {
  const { kind } = P, T = toMiddle(kind, stir.x), a = 0.23 + 0.16 * (n % 2), b = 0.37 - 0.24 * (n % 2), d = Math.hypot(a, b) * P.size, r = kind === 'E' ? d : kind === 'H' ? Math.tanh(0.5 * d) : Math.tan(0.5 * d), way = Math.atan2(b, a);
  return { ...stir, x: homeOf(P, apply3(invIso(kind, T), pointOf(kind, r * Math.cos(way), r * Math.sin(way)))).x, tip: null, arms: 0, late: stir.late + 0.25, much: 0.6 };
}

/** So many images of the stirs are looked at, at the most. */
const IMAGES = 600;

/**
 * The images of the stirs that a place of the piece may be near to: from copy to copy over the walls, as far as `most` from the piece's middle. Each { s (its stir), x, back (the motion that brings it home), kind (the number of its copy) }.
 */
function imagesOf(P, stirs, most) {
  const { kind, walls, mul, N } = P, out = [], seen = new Set(), middle = [0, 0, 1], lat = P.lat ? slidesOf(P) : [];
  const nameOf = (s, { x }, vi, back) => `${stirs.indexOf(s)}:${x.map((v) => Math.round(v * 1e4)).join()}:${vi}:${back[0] * back[4] - back[1] * back[3] > 0 ? 1 : 0}:${Math.round(1e3 * back[0])}:${Math.round(1e3 * back[1])}`;
  const add = (s, x, back, vi) => {
    const name = nameOf(s, { x }, vi, back);
    if (seen.has(name) || out.length >= IMAGES) return;
    seen.add(name);
    out.push({ s, x, back, kind: vi });
  };
  for (const s of stirs) add(s, s.x, I3, 0);
  for (let i = 0; i < out.length && out.length < IMAGES; i++) {
    const { s, x, back, kind: vi } = out[i];
    for (const { g, gInv, vi: by } of [...walls, ...lat]) { const y = apply3(g, x); if (farOf(kind, middle, y) < most) add(s, y, mul3(back, gInv), mul[by * N + vi]); }
  }
  return out;
}
/** The slides of a flat surface's lattice as walls are told: over a wall that a slide leads across the way home has them, and the images need them too. */
function slidesOf({ lat: { e1, e2, frieze, pa, pb } }) {
  const out = [], one = (list) => (list.length > 1 ? list[1] : 0), last = (list) => (list.length > 1 ? list[list.length - 1] : 0);
  const slide = (x, y, vi) => out.push({ g: [1, 0, x, 0, 1, y, 0, 0, 1], gInv: [1, 0, -x, 0, 1, -y, 0, 0, 1], vi });
  slide(e1[0], e1[1], one(pa)); slide(-e1[0], -e1[1], last(pa));
  if (!frieze) { slide(e2[0], e2[1], one(pb)); slide(-e2[0], -e2[1], last(pb)); }
  return out;
}

/** The tile that a wave of the color `color` at home stands in, in a copy of a kind: its color there, and beside that by whether time runs backwards there (`backs`, 2 where it does somewhere), and by the side of the copy (`sides`, field-piece.js, twoSided). */
export const tileOf = ({ r, p, f }, color, tiles, backs, sides) => (p[color] ?? color) + tiles * ((backs > 1 && r ? 1 : 0) + backs * (sides > 1 && f ? 1 : 0));
/** What a copy of a kind makes of a wave that runs out of the piece at home: later by its part of the period, and where its time turns round, one of the other way (field-equations.js). */
const turnedBy = ({ t, r }, [a, b]) => { const c = Math.cos(TAU * t), s = (r ? 1 : -1) * Math.sin(TAU * t); return [c * a - s * b, c * b + s * a]; };

/** The field of a stir by itself at the point x of its own copy: rings that run out of it, or a spiral that turns about it; `k`: how many radians a wave has to the unit of length. */
function waveOf(kind, s, x, k, soft) {
  if (s.tip) {
    // (out of a cusp the rings are horocycles, one as far behind the other as anywhere; `h`: the logarithm of how far down from the tip the place is)
    const h = Math.log(Math.max(1e-9, x[2] * s.tip[2] - x[0] * s.tip[0] - x[1] * s.tip[1])), a = -k * h;
    return [Math.cos(a), Math.sin(a)];
  }
  const d = farOf(kind, x, s.x);
  if (!s.arms) return [Math.cos(k * d), -Math.sin(k * d)];
  const y = apply3(s.frame ??= toMiddle(kind, s.x), x), size = Math.tanh(d / soft), a = s.arms * Math.atan2(y[1], y[0]) - k * d;
  return [size * Math.cos(a), size * Math.sin(a)];
}
/** How far the place x is from an image of a stir, a cusp's rings told from its horocycle of length 1. */
const wayTo = (kind, { tip, x: y }, x) => (tip ? Math.max(0, Math.log(Math.max(1e-9, x[2] * tip[2] - x[0] * tip[0] - x[1] * tip[1])) + 2.5) : farOf(kind, x, y));

/** So many texels a side a block of the grid has, whose nearest images are looked for in one. */
const BLOCK = 8;
/**
 * `each(n, x, image, far)` for every texel of the piece itself: its number, its point, the image that it is nearest to, and how far. Which of them all can be the nearest of any texel of a block is found once for the block, by its
 * middle: no way changes by more than the way between two places. (Every texel by itself against every image took a second on ffff.)
 */
function nearestOf(P, G, images, each) {
  const { w, h, x0, y0, dx, map } = G, { kind } = P, at = (i, j) => pointOf(kind, x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx), far = new Float64Array(images.length);
  for (let bj = 0; bj < h; bj += BLOCK) for (let bi = 0; bi < w; bi += BLOCK) {
    let near = null;
    for (let j = bj; j < Math.min(h, bj + BLOCK); j++) for (let i = bi; i < Math.min(w, bi + BLOCK); i++) {
      const n = j * w + i;
      if (map[4 * n + 3] !== 1) continue;
      const x = at(i, j);
      if (!x) continue;
      if (!near) {
        // (by the first texel of the block that is the piece's own, and as far from it as the block's far corner may be)
        const a = x0 + (i + 0.5) * dx, b = y0 + (j + 0.5) * dx, r = Math.hypot(a, b) + 1.5 * BLOCK * dx, unit = kind === 'E' ? 1 : kind === 'S' ? 2 : 2 / Math.max(0.02, 1 - Math.min(0.99, r * r)), round = 1.5 * BLOCK * dx * unit;
        let least = Infinity;
        images.forEach((im, k) => { far[k] = wayTo(kind, im, x); if (far[k] < least) least = far[k]; });
        near = images.filter((_, k) => far[k] <= least + 2 * round);
      }
      let best = null, least = Infinity;
      for (const im of near) { const d = wayTo(kind, im, x); if (d < least) { least = d; best = im; } }
      each(n, x, best, least);
    }
  }
}

/** The same for the texels alone that are nearer than `most` to an image, by the round of each in the chart: all that a field wants to know that goes on under a slider. (A cusp's: a disc that touches the rim at its tip.) */
function nearestWithin(P, G, images, each, most) {
  const { w, h, x0, y0, dx, map } = G, { kind } = P, got = new Map(), from = (c, o) => Math.max(0, Math.floor((c - o) / dx - 1)), to = (c, o, end) => Math.min(end, Math.ceil((c - o) / dx + 1));
  for (const im of images) {
    const { tip, x: y } = im, up = tip && Math.exp(most - 2.5), [a, b] = tip ? [tip[0] / (tip[2] + up), tip[1] / (tip[2] + up)] : placeOf(kind, y), r = tip ? up / (tip[2] + up) : ((kind === 'E' ? 1 : 1.6) * most) / unitAt(kind, a * a + b * b);
    for (let j = from(b - r, y0); j < to(b + r, y0, h); j++) for (let i = from(a - r, x0); i < to(a + r, x0, w); i++) {
      const n = j * w + i, x = map[4 * n + 3] === 1 ? pointOf(kind, x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx) : null, far = x ? wayTo(kind, im, x) : Infinity;
      if (far < most && !(got.get(n)?.far <= far)) got.set(n, { x, im, far });
    }
  }
  for (const [n, { x, im, far }] of got) each(n, x, im, far);
}

/** How far out of its middle a piece goes, and about that the images of a stir are looked for. */
function reachOf({ kind, ways, size }) {
  const R = ways.reduce((a, r) => Math.max(a, r), 0), reach = kind === 'H' ? 2 * Math.atanh(Math.min(0.97, R)) : kind === 'S' ? 2 * Math.atan(R) : R;
  return Math.min(kind === 'S' ? 4 : Infinity, 2 * reach + 0.3 * size);
}

/** Numbers that look like chance and are the same at each visit. */
function chance(seed = 7) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5; }

/**
 * What waves on the grid `G` (gridOf) begin with, for each of `tiles` colors, and for either way, a tile of four numbers a texel: `start`, the field, of the waves of the nearest place that sends that color that way; and
 * `pins`, where a place holds the field, and to what: the value, and how hard. A tile that nothing sends stays nothing. `ways`: how many fields a color has, of which `sides` by the copies that are turned over (tileOf). wave: how long a wave is; hold: how far about a place it is held, in waves. `begins` false: the field goes on
 * from what is there, and wants the pins alone.
 */
export function startOf(P, stirs, G, { wave, tiles, ways, sides = 1, hold = 0.12, begins = true }) {
  const { w, h } = G, { kind, kinds } = P, k = TAU / wave, W = w * tiles * ways, start = begins ? new Float32Array(4 * W * h) : null, pins = new Float32Array(4 * W * h), rnd = chance(), near = hold * wave;
  const homes = imagesOf(P, stirs, reachOf(P)).map((im) => ({ ...im, tile: tileOf(kinds[im.kind], im.s.color, tiles, ways / sides, sides), tip: im.s.tip ? apply3(invIso(kind, im.back), im.s.tip) : null }));
  for (let c = 0; c < tiles * ways; c++) {
    const mine = homes.filter((im) => im.tile === c);
    if (!mine.length) continue;
    (begins ? nearestOf : nearestWithin)(P, G, mine, (n, x, best, least) => {
      const isHeld = !best.s.arms && least < 2 * near;
      if (!begins && !isHeld) return;
      const o = 4 * (Math.floor(n / w) * W + c * w + (n % w)), its = kinds[best.kind];
      if (begins) {
        const [u, v] = turnedBy(its, waveOf(kind, best.s, apply3(best.back, x), k, 0.25 * wave));
        start[o] = 0.95 * u + 0.02 * rnd(); start[o + 1] = 0.95 * v + 0.02 * rnd();
      }
      if (!isHeld) return;
      const [a, b] = turnedBy(its, best.s.tip ? waveOf(kind, best.s, apply3(best.back, x), k, 0) : [1, 0]);
      pins[o] = a; pins[o + 1] = b; pins[o + 2] = Math.exp(-((least / near) ** 2));
    }, 2 * near);
  }
  return { start, pins };
}

/**
 * How far up a cusp the point x is where the piece gets narrow: x => 0 where it is ten texels wide or more, and 1 from where it is four. By the height over the cusp's own rounds, which is the same on either side of any wall: told by the width at a
 * place, or by the texels about it, it changed across the piece, and the walls showed as spokes.
 */
function hornsOf(P, sources, dx) {
  const { kind, ways } = P, W = ways.length, tips = sources.filter((s) => s.tip), out = [];
  if (!tips.length) return () => 0;
  const heightAt = (t, x) => 1 / Math.max(1e-9, x[2] * t[2] - x[0] * t[0] - x[1] * t[1]);
  for (const s of tips) {
    let from = Infinity, to = Infinity;
    const at = [];
    for (const { back } of imagesOf(P, [s], reachOf(P))) {
      const t = apply3(invIso(kind, back), s.tip), a = Math.atan2(t[1], t[0]), way = ((Math.round((a / TAU) * W) % W) + W) % W;
      if (P.reach(a) < 0.95 || at.some((o) => Math.hypot(o[0] - t[0], o[1] - t[1]) < 1e-6 * t[2])) continue;
      at.push(t);
      // (the piece's own arc about the way to that tip, as far out as r)
      const wide = (r) => { let n = 0; for (const d of [1, -1]) for (let i = d > 0 ? 0 : 1; i < W / 2 && ways[(way + d * i + W) % W] >= r; i++) n++; return (n * r * TAU) / W / dx; };
      for (let r = 0.5; r < 0.97; r += 0.005) { const y = heightAt(t, pointOf(kind, r * Math.cos(a), r * Math.sin(a))), n = wide(r); if (n < 10) from = Math.min(from, y); if (n < 4) to = Math.min(to, y); }
    }
    if (from < Infinity) out.push({ at, from, to: to < Infinity ? Math.max(to, 1.3 * from) : 3 * from });
  }
  return (x) => out.reduce((most, { at, from, to }) => at.reduce((m, t) => Math.max(m, clamp((heightAt(t, x) - from) / (to - from), 0, 1)), most), 0);
}

/**
 * How far into the sharp tip about a center of a high order the point x is, x => 0 to 1, as up a cusp: the piece is a wedge there of a few degrees, and where that is two or three texels wide they tell one another. By the distance from the
 * center, which every symmetry keeps. (From an order of 25 on the water rose there without end.)
 */
const SHARP = 0.3;
function tipsOf(P, sources, dx) {
  const { kind } = P, out = sources.filter((s) => !s.tip && (s.kind === 'cone' || s.kind === 'corner')).map((s) => ({ s, wedge: (s.kind === 'cone' ? TAU : Math.PI) / s.order })).filter(({ wedge }) => wedge < SHARP).map(({ s, wedge }) => {
    const [a, b] = placeOf(kind, s.x), texel = unitAt(kind, a * a + b * b) * dx, wide = (n) => { const r = (n * texel) / wedge; return kind === 'H' ? Math.asinh(r) : kind === 'S' ? Math.asin(Math.min(1, r)) : r; };
    return { at: imagesOf(P, [s], reachOf(P)).map(({ x }) => x), from: wide(4), to: wide(2) };
  });
  return out.length ? (x) => out.reduce((most, { at, from, to }) => at.reduce((m, y) => Math.max(m, clamp((from - farOf(kind, x, y)) / (from - to), 0, 1)), most), 0) : null;
}

/**
 * How narrow the piece is at the point x between two of its walls that do not meet, x => 0 to 1 as in a tip: a long Length brings two mirrors to within a texel or two of one another (*2225 at 7, as it opens). By how far the way over the one and
 * back over the other carries the place, which every symmetry keeps.
 */
function straitsOf({ kind, walls }, dx) {
  const by = [];
  if (kind === 'H') for (const [i, u] of walls.entries()) for (const v of walls.slice(i + 1)) {
    const g = mul3(u.gInv, v.g), c = 0.5 * (g[0] + g[4] + g[8] - 1);
    if (u.flip === v.flip && c > 1 + 1e-9 && Math.acosh(c) < 40 * dx) by.push({ g, much: u.flip ? 0.5 : 1 });
  }
  return by.length ? (x, texel) => by.reduce((most, { g, much }) => Math.max(most, clamp(2 - (0.5 * much * farOf(kind, x, apply3(g, x))) / texel, 0, 1)), 0) : null;
}

/**
 * How much the water is smoothed in the tip about a cone point or a corner, where the piece is a texel wide; and so from where it is two. There one texel reads itself over every wall at once, and where colors, ways or sides are exchanged by them it
 * grew by up to three in a hundred a step, as the grid happened to lie: *632 with a mirror of half a period rose a billion times on one grid and stood on the next. The waves are twenty texels long and more, and feel nothing of it.
 */
const CALM = 0.1;
/** So far about a center that the crests go round about the Pool's light is out, in a stir's own width. */
const ROUND = 1.5;
/** `each(n, much)` for every texel about such a tip: its number, and how far into it that is, 0 to 1. (A sharp tip's water runs out: tipsOf.) */
function aboutTips(P, sources, { w, h, x0, y0, dx }, each) {
  const { kind } = P;
  for (const s of sources) {
    const wedge = (s.kind === 'cone' ? TAU : Math.PI) / s.order;
    if (s.tip || !(s.kind === 'cone' || s.kind === 'corner') || wedge < SHARP) continue;
    for (const { x } of imagesOf(P, [s], reachOf(P))) {
      const z = placeOf(kind, x), texel = unitAt(kind, z[0] * z[0] + z[1] * z[1]) * dx, far = Math.ceil(2 / wedge) + 1, i0 = Math.floor((z[0] - x0) / dx), j0 = Math.floor((z[1] - y0) / dx);
      for (let j = Math.max(0, j0 - far); j <= Math.min(h - 1, j0 + far); j++) for (let i = Math.max(0, i0 - far); i <= Math.min(w - 1, i0 + far); i++) {
        const q = pointOf(kind, x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx), much = q ? clamp(2 - (farOf(kind, q, x) * wedge) / texel, 0, 1) : 0;
        if (much > 0) each(j * w + i, much);
      }
    }
  }
}

/**
 * The Pool's stir on the grid, a tile for each color and way, and still water. At each place a drop, `wide` in the surface's measure, or a paddle that turns about it, with as many arms; `late` by a part of the period. The waves of a
 * copy whose time runs backwards are of the other way (field-equations.js). `much`: how strong a stir is, 1 where it does not say. `pins`: the stir, and how much more than elsewhere the water loses there at a step (or, below nothing, how much it is smoothed: aboutTips): down a cusp or a funnel, where the texels are too few for a wave, or the
 * piece is one or two of them wide and they tell one another, it runs out as on a beach; and how much its light is dimmed there, for by its second slope so few texels tell a wave badly, and the walls
 * showed as spokes. (Without the first the water of a cusp between two mirrors rose without end.) And its light goes out over a center that the crests go round about, ROUND: what stirs the water there bends it far more than any wave does, and where a beat
 * moves the colors on each such center was a white star with a dark hole in every petal. `rests`: is the light dimmed anywhere?
 */
export function stirOf(P, stirs, G, { wave, wide, tiles, ways, sides = 1, sources }) {
  const { w, h, x0, y0, dx, map } = G, { kind, kinds } = P, W = w * tiles * ways, pins = new Float32Array(4 * W * h), seen = [];
  for (const { s, x, back, kind: vi } of imagesOf(P, stirs, reachOf(P))) {
    const z = placeOf(kind, x), far = (5 * wide) / unitAt(kind, z[0] ** 2 + z[1] ** 2) * (kind === 'E' ? 1 : 1.6), from = (c, o) => Math.max(0, Math.floor((c - far - o) / dx)), to = (c, o, most) => Math.min(most, Math.ceil((c + far - o) / dx));
    const i0 = from(z[0], x0), i1 = to(z[0], x0, w), j0 = from(z[1], y0), j1 = to(z[1], y0, h);
    if (!(i0 < i1 && j0 < j1) || seen.some((o) => o.s === s && farOf(kind, o.x, x) < 1e-3 * P.size)) continue;      // (it does not reach the piece, or it is a place that a symmetry leaves where it is)
    seen.push({ s, x });
    const { t, r } = kinds[vi], tile = tileOf(kinds[vi], s.color, tiles, ways / sides, sides), a0 = TAU * ((r ? t : -t) - s.late), F = s.arms ? s.frame ??= toMiddle(kind, s.x) : null;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      if (map[4 * (j * w + i) + 3] < 0) continue;
      const q = pointOf(kind, x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx), d = q ? farOf(kind, q, x) / wide : 9;
      if (d > 4.5) continue;
      const y = F ? apply3(F, apply3(back, q)) : null, a = a0 + (F ? s.arms * Math.atan2(y[1], y[0]) : 0), much = (s.much ?? 1) * Math.exp(-0.5 * d * d) * (F ? Math.min(3, d) ** Math.min(3, Math.abs(s.arms)) : 1), o = 4 * (j * W + tile * w + i);
      pins[o] += much * Math.cos(a); pins[o + 1] += much * Math.sin(a);
    }
  }
  // (a paddle's, and where a beat moves more than two colors on that of every turn which moves them)
  const out = new Float32Array(w * h), rounds = stirs.filter((s) => s.arms || (s.about && P.beats > 2)).map((s) => ({ ...s, x: s.about ?? s.x }));
  for (const { x } of imagesOf(P, rounds, reachOf(P))) {
    const z = placeOf(kind, x), far = ((3 * ROUND * wide) / unitAt(kind, z[0] ** 2 + z[1] ** 2)) * (kind === 'E' ? 1 : 1.6), from = (c, o) => Math.max(0, Math.floor((c - far - o) / dx)), to = (c, o, most) => Math.min(most, Math.ceil((c + far - o) / dx));
    for (let j = from(z[1], y0); j < to(z[1], y0, h); j++) for (let i = from(z[0], x0); i < to(z[0], x0, w); i++) { const q = pointOf(kind, x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx), d = q ? farOf(kind, q, x) / (ROUND * wide) : 9; if (d < 3) out[j * w + i] = Math.max(out[j * w + i], Math.exp(-0.5 * d * d)); }
  }
  const upHorn = P.hasIdeal ? hornsOf(P, sources, dx) : null, inTip = tipsOf(P, sources, dx), inStrait = straitsOf(P, dx), rests = !!(upHorn || inTip || inStrait || rounds.length);
  if (rests) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = x0 + (i + 0.5) * dx, b = y0 + (j + 0.5) * dx, x = map[4 * (j * w + i) + 3] < 0 ? null : pointOf(kind, a, b);
    if (!x) continue;
    const up = Math.max(upHorn?.(x) ?? 0, inTip?.(x) ?? 0, inStrait?.(x, unitAt(kind, a * a + b * b) * dx) ?? 0), many = wave / (unitAt(kind, a * a + b * b) * dx), lost = 0.02 * clamp(9 - many, 0, 8) + 0.05 * up, dim = Math.max(clamp((10 - many) / 5, 0, 1), up, out[j * w + i]);
    if (lost || dim) for (let t = 0; t < tiles * ways; t++) { const o = 4 * (j * W + t * w + i); pins[o + 2] = lost; pins[o + 3] = dim; }
  }
  aboutTips(P, sources, G, (n, much) => {
    const i = n % w, j = (n - i) / w;
    for (let t = 0; t < tiles * ways; t++) { const o = 4 * (j * W + t * w + i) + 2; if (pins[o] <= CALM * much) pins[o] = Math.min(pins[o] > 0 ? Infinity : pins[o], -CALM * much); }
  });
  return { start: new Float32Array(4 * W * h), pins, rests };
}

/** The texels of the piece itself, by their numbers. */
function ownOf({ w, h, map }) { const out = []; for (let n = 0; n < w * h; n++) if (map[4 * n + 3] === 1) out.push(n); return out; }

/**
 * What the Crystal begins with: for each of its tiles that is `used` five rings about places of the piece taken by chance, each with a phase of its own. `seed`: another one leads to another crystal, for a surface has several that stand, and the
 * same to the same one on every card. (An address has it.)
 */
export function ringsOf(P, G, { wave, tiles, used, seed }) {
  const { w, h, x0, y0, dx } = G, { kind } = P, q = TAU / wave, own = ownOf(G), W = w * tiles, start = new Float32Array(4 * W * h), rnd = chance(1000 * seed + 77), of = () => rnd() + 0.5;
  for (let i = 0; i < 5; i++) rnd();
  const at = (n) => [x0 + ((n % w) + 0.5) * dx, y0 + (Math.floor(n / w) + 0.5) * dx], unit = ([a, b]) => Math.sqrt(unitAt(kind, a * a + b * b));
  for (let c = 0; c < tiles; c++) {
    if (!used[c]) continue;
    const rings = Array.from({ length: 5 }, () => { const z = at(own[Math.floor(of() * own.length)]); return { z, phase: TAU * of(), unit: unit(z), much: 0.4 + 0.6 * of() }; });
    for (const n of own) {
      const z = at(n), u = unit(z), o = 4 * (Math.floor(n / w) * W + c * w + (n % w));
      let a = 0, b = 0;
      for (const r of rings) { const d = q * Math.hypot(z[0] - r.z[0], z[1] - r.z[1]) * u * r.unit, much = (0.35 * r.much) / Math.sqrt(1 + 0.6 * d); a += much * Math.cos(d + r.phase); b += much * Math.sin(d + r.phase); }
      start[o] = a + 0.02 * rnd(); start[o + 1] = b + 0.02 * rnd();
    }
  }
  return { start };
}

/** What the Storm begins with, for each of its tiles that is `used`: `count` places taken by chance, and every texel has the phase of the nearest of them. */
export function patchesOf(P, G, { tiles, used, count }) {
  const { w, h } = G, own = ownOf(G), rnd = chance(11), W = w * tiles, start = new Float32Array(4 * W * h);
  for (let c = 0; c < tiles; c++) {
    if (!used[c]) continue;
    const seeds = Array.from({ length: count }, () => { const n = own[Math.floor((rnd() + 0.5) * own.length)]; return { i: n % w, j: Math.floor(n / w), a: TAU * rnd() }; });
    for (const n of own) {
      const i = n % w, j = Math.floor(n / w), o = 4 * (j * W + c * w + i);
      let best = seeds[0], least = Infinity;
      for (const s of seeds) { const d = (i - s.i) ** 2 + (j - s.j) ** 2; if (d < least) { least = d; best = s; } }
      start[o] = 0.5 * Math.cos(best.a) + 0.2 * rnd(); start[o + 1] = 0.5 * Math.sin(best.a) + 0.2 * rnd();
    }
  }
  return { start };
}
