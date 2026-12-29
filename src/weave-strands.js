// weave-strands.js — a weave of the plane or of the globe as the closed shape wears it, strand by strand.
//
// A band of the Pattern has its colour by the way that it runs, or by its place in the list of great circles (euclid-prints.js, weaveEuclid; sphere.js, weaveSphere): so two that cross mostly have two. The motions of the surface's group
// lay some of the bands on others. On the closed shape those are one strand, and it had two or three colours, with a straight edge between them that is no line of the pattern: orange on one side of the five-fold point of 532 and blue
// on the other. "Yes, the strand should have one color" (typed Tue 29 Dec 2026).
//
//   weaveStrands(model, W)   of the weave W of that surface, told once. On a ball: the weave itself, its bands strand after strand, each with the strand's colour and its number, `strand`. On a wallpaper: { of(k, j), colours }, which strand
//                            the j-th line of the way k is, and what colour each has. null: no strand has two bands that meet, and each is right as the Pattern has it
//
// Colour, body and place in the pile each go by the strand and by nothing else, so every motion of the group takes the picture onto itself, and it agrees across every side where the tile is glued to itself, mirrors too. That is why a
// strand is painted as one body, all of its edges under all of it: where three of its bands meet at a point, or two cross on a mirror, a motion that keeps the place gives them to one another, and none of them can be the one on top.
// The colours are its own bands' in the Pattern, and strands that have the same ones to choose from have different ones, where there are enough (∗2222 has two blue ones). Which of them it is goes by the tile that opens out of the shape: as Unfold passes the middle of the fold the Pattern's
// colours come (torus-print.js), and as little of the sheet as can be is to take another one there. (Dealt out by the lines' numbers they had the two diagonals of ∗2222 trade theirs, on a shape that needed no change at all)

import { motionsOf } from './fluid-domain-flat.js';
import { modelOfEuclid } from './euclid-model.js';
import { halfOf } from './euclid-prints.js';

/** n things, some of which are laid on others: { join(i, j), all(): the numbers of each lot, the lots by their first } */
function lots(n) {
  const up = Array.from({ length: n }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  return {
    join(i, j) { const a = root(i), b = root(j); up[Math.max(a, b)] = Math.min(a, b); },
    all() { const by = new Map(); for (let i = 0; i < n; i++) { const r = root(i); if (by.has(r)) by.get(r).push(i); else by.set(r, [i]); } return [...by.values()]; },
  };
}
const once = (list) => [...new Set(list)];

/**
 * The colours of the strands of these balls, by their place in the Pattern's own list (sphere.js, PARTS): those that most of the ink has in the tile that opens. In blue all of 532 and of 2∗3 took another colour in the middle of the fold, in
 * orange four tenths of it do. Reckoned with the opening itself, which is not made yet when the shape is painted first; test/weave-strands.test.js asks that no other choice would keep a tenth more, on every ball up to a turn of six
 */
const BEST = { '532': [1], '*532': [1], '432': [2, 1], '3*2': [1], '2*3': [1], '2*4': [2], '2*6': [1], '*44': [2, 0], '*66': [2, 0], '3x': [0, 2], '5x': [0, 2] };
/** Two great circles are one where their axes are. */
const SAME = 1 - 1e-6;
function strandsRound(st, { bands, ...W }) {
  const strands = [], had = new Set(), inks = new Set(), best = BEST[st.key];
  bands.forEach(({ n }, i) => {
    if (had.has(i)) return;
    // (the whole group is there: one band, taken by all of it, is all of its strand)
    const all = once(st.group.map(({ M }) => { const at = [0, 3, 6].map((r) => M[r] * n[0] + M[r + 1] * n[1] + M[r + 2] * n[2]); return bands.findIndex((b) => Math.abs(b.n[0] * at[0] + b.n[1] * at[1] + b.n[2] * at[2]) > SAME); })).sort((p, q) => p - q);
    for (const j of all) had.add(j);
    strands.push(all);
  });
  if (strands.length === bands.length) return null;
  const colours = strands.map((s, k) => {
    // (else the first that no strand before it has. No slider brings a ball other strands: those of a wallpaper go another way)
    const own = [...s].sort((i, j) => bands[i].tier - bands[j].tier), one = bands[own.find((i) => (best ? bands[i].tier === best[k] : !inks.has(bands[i].color))) ?? own[0]].color;
    inks.add(one);
    return one;
  });
  // (no crossings: which of two lies on top goes by their strands, the later over the earlier, as it is painted)
  return { ...W, strands: strands.length, bands: strands.flatMap((s, strand) => s.map((i) => ({ ...bands[i], color: colours[strand], strand }))), crossings: [] };
}

function strandsFlat(model, W) {
  const { classes } = W;
  // (every way has so many lines side by side in the pattern's repeat, and each of those is a line of its own. A strip has none that is laid on another)
  const lines = [], first = classes.map((c) => { const at = lines.length, n = halfOf(W, c) > 0 ? Math.round(W.D / (c.step * c.len)) : 0; for (let j = 0; j < n; j++) lines.push({ c, j }); return { at, n }; });
  const numberOf = (k, j) => { const { at, n } = first[k]; return at + (((j % n) + n) % n); }, some = lots(lines.length), flat = modelOfEuclid(model.st);
  /** How far a place is from the line that runs through the middle of a way's lines, in steps from one to the next. */
  const across = (c, [x, y]) => (c.v[0] * y - c.v[1] * x) / c.len / c.step - c.aside;
  for (const [a, b, x, c, d, y] of motionsOf(flat)) {
    lines.forEach(({ c: way, j }, i) => {
      const [ux, uy] = way.v.map((v) => v / way.len), off = (j + way.aside) * way.step, px = -uy * off, py = ux * off, on = [a * ux + b * uy, c * ux + d * uy];
      const k = classes.findIndex((z, n) => first[n].n && Math.abs(z.v[0] * on[1] - z.v[1] * on[0]) < 1e-6 * z.len);
      some.join(i, numberOf(k, Math.round(across(classes[k], [a * px + b * py + x, c * px + d * py + y]))));
    });
  }
  // (the lower layer lies on top, in the Pattern and here: the strands go by the lowest that they have. And of two that are alike in that the first is the one that runs nearer to the middle of the picture as the surface opens: the colours of its
  // bands there are those of the tile. It is told in steps from line to line, so that no Length changes it)
  const layerOf = (i) => lines[i].c.layer ?? classes.indexOf(lines[i].c), aside = (i) => { const { c, j } = lines[i], { n } = first[classes.indexOf(c)], at = across(c, flat.center) - j; return Math.round(1e6 * Math.abs(at - n * Math.round(at / n))); };
  const order = (p, q) => layerOf(p) - layerOf(q) || aside(p) - aside(q) || p - q, strands = some.all().map((s) => s.sort(order)).sort((s, t) => order(s[0], t[0]));
  if (strands.every((s) => s.every((i) => lines[i].c === lines[s[0]].c))) return null;
  const strandOf = [], taken = new Map(); strands.forEach((s, n) => { for (const i of s) strandOf[i] = n; });
  // (the n-th of all that have the same ones takes the n-th, and not the first that is free: a slider brings other strands and takes them away, and no strand is to change its colour by that)
  const colours = strands.map((s) => { const own = once(s.map((i) => lines[i].c.color)), word = own.join(), n = taken.get(word) ?? 0; taken.set(word, n + 1); return own[n % own.length]; });
  return { of: (k, j) => strandOf[numberOf(k, j)], colours };
}

const told = new WeakMap();
export function weaveStrands(model, W) {
  if (!told.has(W)) told.set(W, model.kind === 'S' ? strandsRound(model.st, W) : strandsFlat(model, W));
  return told.get(W);
}
