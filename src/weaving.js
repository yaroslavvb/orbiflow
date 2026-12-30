// weaving.js — how the weave is shown: what each band parts, its colour, and its place in the pile.
//
// weave.js finds the bands (a band along every short simple closed geodesic) and says nothing of how they are
// drawn. This file says: a band's colour is the way its geodesic divides the surface's point features (cone points
// and cusps) in two, so that on a sphere with four of them there are three colours, one for each way of pairing
// them, as on his PQRS pages (PQ|RS blue, PR|QS orange, PS|QR purple); bands of one colour run into one another
// where they cross; and the colours lie in a pile whose order never changes. A band that divides nothing runs round
// a handle: it is coloured by which handles it runs through (it crosses such a handle's waist an odd number of
// times), and is gray if it runs through none. The bands through one handle are told apart by their lengths: the
// shortest has the handle's colour, and a longer one a colour farther along the handle's ramp (RAMPS, shadeOf).
//
// Why a pile and not a weave that goes over and under by turns: while a slider moves, three bands pass through one
// point now and then. Where each of three bands is over one of the others and under the other, that cannot happen
// without the three crossings changing at once, a jump; where the order is that of a pile (if a is over b and b
// over c then a is over c) it happens with no change at all. So the order here is a pile's.
//
// No DOM here and no drawing.

import { mdot, mcross, mul, apply } from './hyp.js';
import { kitOf } from './weave.js';
import { smooth } from './gl-math.js';
import { gcd } from './tc-group.js';

/** The colours of the ways of dividing the features, in order (10 Tol hues so 5-point spheres never wrap); and that of a band that divides nothing. */
export const PARTS = ['#0072B2', '#D55E00', '#882E72', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F', '#44AA99', '#332288'];
export const PLAIN = '#56646f';
/**
 * The colours of the bands that run through handles, by which handles: through the first alone, the second alone,
 * both, the third alone, ... (the handles as bits). Why the waists and nothing finer: a band's colour must stay with
 * it while a slider moves, and be the same for one surface however it was reached. A full Twist of a cut brings the
 * surface back with its closed geodesics carried round that cut, so a colour may only say what no such twist changes;
 * the cuts that can be made all lie off the waists, so how often a band crosses a waist, odd or even, is that.
 */
export const THROUGH = ['#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F', '#009E73', '#D55E00', '#0072B2'];
/**
 * The bands through one set of handles, told apart (his note of Wed 2 Dec 2026, on o* with the weave: "Right now
 * it's using single color. It should use multiple colors just like the other choices, like rings and chain mail":
 * every band there but the waist and the mirror was amber). The shortest band through a set of handles has the
 * set's colour (THROUGH); one that is longer has a colour farther along the set's ramp: `u`, its length over the
 * shortest's, less 1, is the measure, and from RAMP_SPAN on the colour is the ramp's last.
 *
 * Why lengths. A band's colour must be a matter of the surface alone, and move with no jump while a slider moves
 * (see THROUGH). No name for "which of the curves through the handle this is" can do that: a full Twist of the
 * waist carries each to the next. But a length is the surface's own number and moves smoothly, so the colour does;
 * after a full Twist the bands have changed places and the picture is the one it was. Two bands of one length
 * (mirror images of one another, as a surface starts) are of one colour.
 *
 * A ramp runs through RAMP_STEPS steps: bands within a step of one another are one colour, and one fill.
 */
export const RAMPS = [['#E69F00', '#D55E00', '#882E72'], ['#56B4E9', '#0072B2', '#332288'], ['#CC79A7', '#AA4499', '#5E1A4B']];
export const RAMP_SPAN = 0.6, RAMP_STEPS = 24;
const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hexOf = (c) => '#' + c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('').toUpperCase();
const blend = (a, b, t) => { const A = rgbOf(a), B = rgbOf(b); return hexOf(A.map((x, i) => x + (B[i] - x) * t)); };
/** The ramp of a set of handles (bits): its colour of THROUGH first; the sets beyond RAMPS grow darker. */
export function rampOf(bits) {
  const i = (bits - 1) % THROUGH.length;
  return RAMPS[i] || [THROUGH[i], blend(THROUGH[i], '#20242A', 0.35), blend(THROUGH[i], '#20242A', 0.65)];
}
/** How far along its ramp a band stands that is longer than the shortest of its set by u (its length over that one's, less 1): 0 to 1, in steps. */
export const rampStep = (u) => Math.round(Math.max(0, Math.min(1, u / RAMP_SPAN)) * RAMP_STEPS) / RAMP_STEPS;
/** The colour of a band through the handles `bits` that is longer than the shortest such band by u. */
export function shadeOf(bits, u) {
  const r = rampOf(bits), t = rampStep(u) * (r.length - 1), i = Math.min(r.length - 2, Math.floor(t));
  return t - i < 1e-9 ? r[i] : t - i > 1 - 1e-9 ? r[i + 1] : blend(r[i], r[i + 1], t - i);
}

const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };

/**
 * What class k parts.
 *   lines   linesOf's list (weave.js): { n, k } in the hyperbolic plane (n a line's unit normal), { p, t, k } in the
 *           flat plane (a point of the line and its unit direction). Every line of the class that passes within R
 *           of the picture's centre must be in it.
 *   pts     copies of the point features that lie within R of the centre: { f, p } (a point: [x, y, w] with
 *           w^2 - x^2 - y^2 = 1, or [x, y] in the flat plane) or { f, X } (a cusp: a point of the rim, [x, y, w] with
 *           w^2 = x^2 + y^2)
 *   nF      how many point features there are (f runs from 0)
 *   wit     other points to tell by, each { g, p }: copies of one point of the surface share a g (the page gives
 *           the places on a handle's waist, once a turn). They add nothing to the mask; two of one g on different
 *           sides say that the class does not divide the surface, as two copies of a feature do. Near a handle
 *           they are what tells: the motion that carries one to the next goes through the handle, and moves the
 *           cone points, which lie off it, much farther, often out of sight.
 * Returns { sep, mask }: sep false if the class does not divide the surface (two copies of one point lie on
 * different sides of its lines: it runs round a handle), and mask: the features on the side away from the feature
 * of the lowest number, as bits. A class that is the segment between two cone points of order 2, there and back,
 * parts those two from the rest; such a class has `on` besides: the features its lines run through, as bits (a side
 * of a polygon of mirrors, where the corners are among the points, runs through its corners so).
 * null if there is nothing to tell by (no line, or no point in sight).
 * "Does not divide" is certain. "Divides" says that no two copies in sight were parted: a class that runs round a
 * handle whose every telling pair is out of sight is taken to divide (the page asks what it knows otherwise first:
 * groupsOf, opts.through and opts.plain).
 */
export function partOf(lines, k, pts, nF, wit = []) {
  const full = nF >= 31 ? 0x7fffffff : (1 << nF) - 1, norm = (mask) => (mask & 1 ? ~mask & full : mask);
  const own = [];
  for (const l of lines) if (l.k === k) own.push(l);
  if (!own.length || (nF >= 1 ? !pts.length : !wit.length)) return null;
  if (own[0].t) {
    // the flat plane (2222): every line of a class runs through cone points, two kinds of them by turns; the class
    // is the segment between two, there and back, and parts those two from the other two
    let line = null, f0 = Infinity;
    for (const q of pts) {
      if (!q.p || q.f >= f0) continue;
      for (const l of own) if (Math.abs((q.p[0] - l.p[0]) * l.t[1] - (q.p[1] - l.p[1]) * l.t[0]) < 1e-6) { line = l; f0 = q.f; break; }
    }
    if (!line) return null;
    let mask = 0;                                                         // (the flat plane has no handles: no wit)
    for (const q of pts) if (q.p && Math.abs((q.p[0] - line.p[0]) * line.t[1] - (q.p[1] - line.p[1]) * line.t[0]) < 1e-6) mask |= 1 << q.f;
    return { sep: true, mask: norm(mask) };
  }
  // The hyperbolic plane. The lines of a class that divides the surface divide the plane into pieces of two kinds
  // by turns: which kind a point is in is whether an even or an odd number of the lines pass between it and a fixed
  // point. The fixed point is one that lies on none of them.
  let base = null;
  for (const [d, a] of [[0, 0], [0.31, 0.7], [0.23, 2.9], [0.17, 4.6], [0.4, 1.9]]) {
    const b = [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)];
    let clear = true;
    for (const l of own) if (Math.abs(mdot(l.n, b)) < 1e-6) { clear = false; break; }
    if (clear) { base = b; break; }
  }
  if (!base) return null;
  const sb = own.map((l) => mdot(l.n, base) > 0);
  const par = new Int8Array(nF).fill(-1);
  let on = 0, sep = true, any = false;
  const lineParity = (v) => {
    let odd = 0;
    for (let j = 0; j < own.length; j++) {
      const s = mdot(own[j].n, v);
      if (Math.abs(s) < 1e-7 * Math.max(1, v[2])) return -1;
      if ((s > 0) !== sb[j]) odd ^= 1;
    }
    return odd;
  };
  for (const q of pts) {
    const v = q.p || q.X;
    if (!v || q.f >= nF) continue;
    const odd = lineParity(v);
    any = true;
    if (odd < 0) { on |= 1 << q.f; continue; }
    if (par[q.f] < 0) par[q.f] = odd; else if (par[q.f] !== odd) sep = false;
  }
  const seen = new Map();
  for (const q of wit) {
    const odd = lineParity(q.p);
    if (odd < 0) continue;
    any = true;
    const was = seen.get(q.g);
    if (was === undefined) seen.set(q.g, odd); else if (was !== odd) sep = false;
  }
  if (!any) return null;
  if (!sep && !on) return { sep: false, mask: 0 };
  // (a feature with no copy in sight: nothing can be said of the class yet)
  for (let f = 0; f < nF; f++) if (par[f] < 0 && !(on >> f & 1)) return null;
  if (on) return { sep: true, mask: norm(on), on };
  if (!sep) return { sep: false, mask: 0 };
  let mask = 0;
  for (let f = 0; f < nF; f++) if (par[f] === 1) mask |= 1 << f;
  return { sep: true, mask: norm(mask) };
}

/**
 * A band's number among the ways of dividing nF features with two or more on each side (so four features have
 * three, in the order PQ|RS, PR|QS, PS|QR); -1 for a band that divides nothing, -2 for one that leaves fewer than
 * two features on a side (it carves off a handle or a mirror, with one feature or with none).
 *   ring   they are the corners of a polygon of mirrors, in order round it, and a band parts them in two runs. From six on, where there are more ways than colours, only those are counted: of the 25 ways of
 *          six corners the nine that a band can have, each a colour of its own
 */
export function rankOf(part, nF, ring = false) {
  if (!part || !part.sep) return -1;
  const m = part.mask, side = Math.min(bits(m), nF - bits(m));
  if (side < 2) return -2;
  // (masks with bit 0 clear and two or more on each side, from the largest down; nF is small: a surface this page
  // takes has few features)
  if (nF > 16) return m % PARTS.length;
  let rank = 0;
  const full = (1 << nF) - 1, runs = ring && nF > 5, isRun = (x) => { const y = x / (x & -x); return !(y & (y + 1)); };
  for (let x = full - 1; x > m; x -= 2) { const b = bits(x); if (Math.min(b, nF - b) >= 2 && (!runs || isRun(x))) rank++; }
  return rank;
}
/**
 * The colour of a band from what it parts. Two or more features on each side: the colour of that way of dividing
 * them. One feature alone on a side (the rest of that side is a handle or a mirror): that feature's own colour
 * (colors: the features' colours, by number). No feature on a side: ALONE. A band that divides nothing: PLAIN.
 */
export const ALONE = '#009E73';
export function colorOf(part, nF, colors = PARTS, ring = false) {
  const r = rankOf(part, nF, ring);
  if (r === -1) return PLAIN;
  if (r >= 0) return PARTS[r % PARTS.length];
  const m = part.mask, full = (1 << nF) - 1;
  const lone = part.on && bits(part.on) === 1 ? part.on : (bits(m) === 1 ? m : bits(~m & full) === 1 ? ~m & full : 0);
  return lone ? colors[Math.round(Math.log2(lone)) % colors.length] : ALONE;
}

/**
 * On a polygon of mirrors whose corners have the orders `orders`, in order round it: are the corners `on` (bits;
 * `at(k)` is corner k's number among the features, undefined if it has none) one run of sides that ends at two right
 * angles? The mirror line along a side runs straight on through a corner of odd order, along the next side, and turns
 * back at one of even order: so a run is one closed geodesic from end to end when the corners between its ends are of
 * odd order, and it meets the side before it and the side after it at right angles when its two ends are of order 2.
 * (groupsOf, opts.side: such a run is the band that parts its corners from the others.) The whole polygon is no run,
 * nor is one corner, nor are two runs together.
 */
export function rightRun(on, orders, at) {
  const n = orders.length;
  if (n < 3) return false;
  const inRun = (k) => { const j = at(((k % n) + n) % n); return j !== undefined && !!(on >> j & 1); };
  let starts = 0, count = 0;
  for (let k = 0; k < n; k++) {
    if (!inRun(k)) continue;
    count++;
    const first = !inRun(k - 1), last = !inRun(k + 1);
    if (first) starts++;
    if (first || last) { if (orders[k] !== 2) return false; } else if (orders[k] % 2 !== 1) return false;
  }
  return count >= 2 && count < n && starts === 1;
}
/** The pile, bottom first: a band that divides nothing, then the colours of the parts from the last to the first. */
const TIER = new Map([PLAIN, ...PARTS.slice().reverse()].map((c, i) => [c, i]));

/** Which handles a class runs through, as bits (memo.fam keeps it: of every class of the weave, in sight or not). */
function famsOf(memo, opts) {
  const fam = memo.fam || (memo.fam = new Map());
  return (c) => {
    let b = fam.get(c.key);
    if (b === undefined) { b = opts.loose || c.mirror || !opts.through || (opts.own && opts.own(c)) ? 0 : opts.through(c) || 0; fam.set(c.key, b); }
    return b;
  };
}
/**
 * The colour of class k by what it is (memo keeps it): a feature's own (opts.own), by its place in the list
 * (opts.loose, and a line that crosses itself among others that do not: it parts nothing), gray for a mirror, its handles' colour (THROUGH) for a band through handles, gray for a waist
 * (opts.plain), else by what it parts (partOf, colorOf). Undefined is never returned; a colour that could not be told
 * yet (no copy of a feature in sight) is not kept, and is asked again at the next picture. opts.sure: what a class
 * parts is kept only where this says of it that no wider scene can say otherwise (tellColours).
 */
function kindColour(W, k, lines, pts, nF, memo, opts, famOf) {
  const c = W.classes[k], known = memo.get(c.key);
  if (known !== undefined) return known;
  const keep = (color) => { memo.set(c.key, color); return color; };
  const own = opts.own ? opts.own(c) : null;
  if (own) return keep(own);                                               // (a funnel's cuff, a mirror: the feature's own colour)
  if (opts.loose || c.simple === false) return keep(PARTS[k % PARTS.length]);
  if (c.mirror && !opts.side) return keep(PLAIN);                          // (a mirror with no colour of its own: its two sides are one)
  if (c.mirror) {
    // (a polygon of mirrors: a side between two right angles has the colour of what it parts, opts.side)
    const part = partOf(lines, k, pts, nF, opts.wit || []);
    if (!part || (opts.sure && !opts.sure(part))) return PLAIN;            // (no corner in sight yet: asked again at the next picture)
    return keep(part.on && opts.side(part.on) ? colorOf(part, nF, opts.colors, true) : PLAIN);
  }
  if (famOf(c) > 0) return keep(THROUGH[(famOf(c) - 1) % THROUGH.length]);
  if (opts.plain && opts.plain(c)) return keep(PLAIN);
  const part = partOf(lines, k, pts, nF, opts.wit || []), color = colorOf(part, nF, opts.colors, !!opts.side);
  if (opts.sure) return part && opts.sure(part) ? keep(color) : color;
  return part || (nF < 1 && !(opts.wit && opts.wit.length)) ? keep(color) : color;      // (nothing to tell by yet: asked again at the next picture)
}

/**
 * The bands of the weave that have no colour yet are told theirs, all at once, in sight or not. A colour is told once and kept (memo), so it may not go by what a window happens to show:
 * until Fri 25 Dec 2026 a page opened at a zoom of 3 had other colours than the same place zoomed in to by hand, one deep in a zoom was gray, and both kept them for the whole picture.
 * What is in hand ({ lines, pts, wit }, or null) tells it where that settles the matter: two copies of one point lie on different sides of the band, or every feature is in sight and the
 * surface falls in two along any closed line (opts.divides). For the others, or for bands out of sight, `afar` is asked, once for a class: such a scene, wide enough.
 *   bandOf   weave.js bandOf
 */
export function tellColours(W, bandOf, inHand, afar, nF, memo, opts) {
  const asked = memo.asked || (memo.asked = new Set()), famOf = famsOf(memo, opts), untold = (k) => !memo.has(W.classes[k].key);
  let ks = W.classes.map((_, k) => k).filter((k) => bandOf(W, k).half > 0 && untold(k) && !asked.has(W.classes[k].key));
  if (!ks.length) return;
  if (inHand) for (const k of ks) kindColour(W, k, inHand.lines, inHand.pts, nF, memo, { ...opts, wit: inHand.wit, sure: (part) => !part.sep || opts.divides }, famOf);
  ks = ks.filter(untold);
  const far = ks.length ? afar() : null;
  for (const k of ks) { asked.add(W.classes[k].key); kindColour(W, k, far.lines, far.pts, nF, memo, { ...opts, wit: far.wit }, famOf); }
}

/** The lines of every class, by its place in the weave's list, as they come. */
function linesByClass(lines) {
  const by = new Map();
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let g = by.get(l.k);
    if (!g) by.set(l.k, g = []);
    g.push(l);
  }
  return by;
}
/** A line of a class as a group holds it: a band along it, `half` wide to either side. */
const bandAlong = (l, half) => (l.n ? { n: l.n, half } : { p: l.p, t: l.t, half });

/**
 * The groups disc.js draws, bottom first: one a colour (and place in the pile), each with the lines of every class of that colour in sight
 * and how wide each is. Bands of one colour run into one another where they cross (two bands that part the features
 * the same way are of one kind), and the colours lie in a pile whose order is fixed. So the picture is the same
 * however the surface is cut and whatever the classes are called, and nothing in it changes place while a slider
 * moves. A class shown as chosen is drawn once more on top of the pile, as a group of its own with on: true.
 *   W, lines   weave.js: the weave, and linesOf's list
 *   bandOf     weave.js bandOf
 *   pts, nF    as partOf takes them
 *   memo       a Map the caller keeps while the surface and its cuts stay: a class's colour is worked out once
 *   opts.colors  the point features' own colours, by number
 *   opts.loose   the classes are not simple ones (a surface of three features has none): each has a colour by its
 *                place in the list, and they are not told apart by what they part
 *   opts.through  (class) -> which handles it runs through, as bits (0: none); a class that runs through one
 *                divides nothing, and has a colour of that set of handles' ramp: the set's own if it is the
 *                shortest such class of the weave (in sight or not), farther along the longer it is (shadeOf)
 *   opts.plain   (class) -> true if it is known to divide nothing (a handle's own waist)
 *   opts.own     (class) -> the colour of a class that is a feature's own curve (an open funnel's cuff: the funnel's), else null
 *   opts.side    on a polygon of mirrors, whose corners are among the point features: (on) -> true if the class that
 *                lies along the mirror through the corners `on` (bits) is a run of sides that ends at two right angles.
 *                Such a run is the band that parts its corners from the others (it is at right angles to the side
 *                before it and the side after it, so it is the one line between those two sides: no other band can
 *                part the corners so), as the segment between two cone points of order 2 is on a sphere; it has that
 *                parting's colour. Any other class along a mirror is gray, here and on every other surface.
 *   opts.wit     partOf's other points to tell by
 *   opts.grow  (key) -> 0..1: how far a class that has just been found has grown (1: all the way)
 *   opts.lit   (class) -> whether it is shown as chosen
 * memo keeps what a class is (its colour by kind, which no slider changes); memo.fam, which handles it runs through; memo.asked, which were asked of a wider scene (tellColours);
 * memo.shown, the colour it was last drawn in (the same, but for the bands through handles, whose colour says how
 * long they are). A group has z, its place in the pile.
 */
export function groupsOf(W, lines, bandOf, pts, nF, memo, opts = {}) {
  const by = linesByClass(lines);
  const groups = new Map(), lit = [];
  const tier = (c) => (TIER.has(c) ? TIER.get(c) : 0.5);
  // Which handles every class of the weave runs through, and the shortest class through each set of handles: of
  // all the weave's classes, in sight or not, so that a band's colour does not change as the picture is moved about.
  const shown = memo.shown || (memo.shown = new Map()), least = new Map(), famOf = famsOf(memo, opts);
  for (const c of W.classes) { if (!c || c.lost) continue; const b = famOf(c); if (b > 0 && !(c.len >= least.get(b))) least.set(b, c.len); }
  for (const [k, ls] of by) {
    const c = W.classes[k];
    if (!c) continue;
    let half = bandOf(W, k).half;
    if (opts.grow) half *= opts.grow(c.key);
    if (!(half > 0)) continue;
    const color = kindColour(W, k, lines, pts, nF, memo, opts, famOf);
    // (a band through handles: the colour of its set's ramp that its length stands for; it lies in the pile where
    // its set's colour does, the longer, and so the narrower, the higher)
    const b = famOf(c), l0 = b > 0 ? least.get(b) : 0, u = l0 > 0 ? c.len / l0 - 1 : 0;
    const paint = l0 > 0 ? shadeOf(b, u) : color, z = tier(color) + (l0 > 0 ? 0.9 * rampStep(u) : 0);
    shown.set(c.key, paint);
    // (a group is a colour at one place in the pile: a ramp's colour can be the colour of a way of parting as well,
    // and the two are then two groups, each where it belongs)
    const gk = paint + '@' + z;
    let g = groups.get(gk);
    if (!g) groups.set(gk, g = { color: paint, z, lines: [] });
    const glines = g.lines, isLit = !!(opts.lit && opts.lit(c));
    const mine = isLit ? new Array(ls.length) : null;
    for (let i = 0; i < ls.length; i++) {
      const entry = bandAlong(ls[i], half);
      glines.push(entry);
      if (mine) mine[i] = entry;
    }
    if (mine) lit.push({ color: paint, z, on: true, lines: mine });
  }
  const out = [...groups.values()].sort((a, b) => a.z - b.z || (a.color < b.color ? -1 : 1));
  return lit.length ? out.concat(lit) : out;
}

// ---------------------------------------------------------------------------------------------------------------
// Clearance-gated Kagome weave: one active band per color, cyclic over/under layering, and minimax triple separation.

/** The ring of colours the over and under reads: a band of colour a lies over one of colour b when b stands an odd number of steps after a. */
export const CYCLE = [...PARTS, PLAIN].map((h) => h.toUpperCase());
const CYC = new Map(CYCLE.map((h, i) => [h, i]));
/** Does a band of colour a lie over a band of colour b where the two cross? (One colour: neither, they are one fill.) */
export function overOf(a, b) {
  const A = String(a).toUpperCase(), B = String(b).toUpperCase();
  if (A === B) return false;
  const i = CYC.get(A), j = CYC.get(B);
  // (a colour off the ring, which no class here has: under every colour on it, and among such colours by name)
  if (i === undefined || j === undefined) return i === undefined && j === undefined ? A < B : i !== undefined;
  return (((j - i) % CYCLE.length) + CYCLE.length) % CYCLE.length % 2 === 1;
}
/** A colour's place in the pile the groups are painted in, bottom first (the ring backwards): its colour then lies over the colours under it but for those an even number of steps after it, over which it is painted again. */
export const pileOf = (h) => { const i = CYC.get(String(h).toUpperCase()); return i === undefined ? -1 : CYCLE.length - i; };

/**
 * The kagome weave's numbers.
 *   W0      half the width of a band at its fullest (a distance on the surface), and NARROW: at most this share of the
 *           shortest class's length (a small surface's bands are narrower)
 *   FULL    a band is at its full width up to this share of the way from the shortest class's length to the weave's
 *           cut (W.cut times it, 1.9 as a page opens), and narrows to nothing there: from 1.54 to 1.9 times the
 *           shortest. At 0.8 (from 1.72) a band came in within 3 or 4 pixels of the Length's slider; at 0.6 a band
 *           of 2244 that is 1.64 times the shortest is drawn at 0.76 of its width as the page opens
 *   EPS     at a tie of two classes of one colour that cross, the one that a twist along the other colours' bands
 *           shortens stays (kagomeOf, the leaning): it narrows to nothing as it comes to be longer than the other by
 *           this share of their length, at which the other begins to widen; MU: the width of that change, as a share of
 *           their length (half for the one, half for the other: the one is drawn in full while it is longer by no more
 *           than EPS - MU / 2, the other once it is shorter by EPS + MU / 2). Never both at once: two bands of one
 *           colour that cross are never drawn together
 *   KAPPA   how unlike the two classes' leanings must be (in their length, per turn of every twist) for the choice to be
 *           made in full: tanh((D_a - D_b) / (KAPPA * length))
 *   NEAR    in the leaning, a band of another colour counts exp(-NEAR (len / least - 1)) as much as the shortest of its
 *           colour. Not sharper: where two of a colour pass one another in length (on 234567 at Twist 0, under the
 *           Length) the leaning turns over with them, and at 20 a tie's choice turned over in one step of 1/400
 *   HOLD    a band hides the others of its colour as far as it is drawn: smooth(fade / HOLD). At 0.15 a class coming
 *           into the weave took its full say while it was a hair, and a band of its colour went in two steps of 1/400
 *   GAP     the ground left between a band and one it lies over, as a share of its half-width beyond its dark edge
 *   W_MIN   the narrowest readable half-width; below this, Kagome reports infeasible ('overlaps')
 *   HALO_SAFE  multiplier above the halo width (1.34 + GAP = 1.84) keeping every level-1 cell strictly disjoint from any 3rd band
 *   EPS3, MU3  length tie-breaker and transition width for cross-type triple-conflict suppression
 */
export const KAGOME = {
  W0: 0.075, NARROW: 0.045, FULL: 0.6, EPS: 0.06, MU: 0.1, KAPPA: 0.25, NEAR: 3, HOLD: 1, GAP: 0.5,
  W_MIN: 0.015, HALO_SAFE: 1.96, EPS3: 0.008, MU3: 0.08,
};
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * Exact hyperbolic triple clearance inf_p max(d(p, l1), d(p, l2), d(p, l3)) when l1 and l2 cross at X12.
 * Checks both the crossing distance and all four 3-line equidistant centers (incenter/excenters) solving
 * <I, n1 - s2 n2> = 0, <I, n1 - s3 n3> = 0. Together with half the distance between every disjoint pair,
 * this is exact by convexity/KKT in H^2 (automatically capturing shallow-angle cell reach and ultraparallel grazing).
 */
function hypTripleClearance(n1, n2, n3, X12) {
  let best = Math.asinh(Math.abs(mdot(X12, n3)));
  for (const s2 of [1, -1]) {
    const d12 = [n1[0] - s2 * n2[0], n1[1] - s2 * n2[1], n1[2] - s2 * n2[2]];
    for (const s3 of [1, -1]) {
      const d13 = [n1[0] - s3 * n3[0], n1[1] - s3 * n3[1], n1[2] - s3 * n3[2]];
      const u = mcross(d12, d13), q = -mdot(u, u);
      if (q > 1e-18) {
        const invQ = (u[2] < 0 ? -1 : 1) / Math.sqrt(q);
        const r = Math.asinh(Math.abs((u[0] * n1[0] + u[1] * n1[1] - u[2] * n1[2]) * invQ));
        if (r < best) best = r;
      }
    }
  }
  return best;
}

const RING_CACHE = new WeakMap();
/** Small tile-ring BFS around each base tile of geo, cached on geo.nb (unchanged by view panning/reposition). */
function tileRingsOf(geo) {
  if (!geo || !geo.nb || !geo.hc || !geo.st) return null;
  let rings = RING_CACHE.get(geo.nb);
  if (rings) return rings;
  // (the kinds of tile, and each tile's sides in its own frame, are the weave's: weave.js, kitOf)
  const nPants = geo.st.pants.length, { both, typeOf, poly } = kitOf(geo);
  const hasTile = (nodes, y, par, px, py) => {
    for (let i = 0; i < nodes.length; i++) {
      const t = nodes[i];
      if (t.y === y && t.par === par && Math.abs(t.px - px) < 1e-4 && Math.abs(t.py - py) < 1e-4) return true;
    }
    return false;
  };
  rings = [];
  for (let y = 0; y < nPants; y++) {
    if (geo.hc[y].flat) continue;
    for (const par of both[y] ? [0] : [0, 1]) {
      const P = poly[y];
      const reachR = Math.min(4.2, (Number.isFinite(P.radius) ? P.radius : 2.0) + 1.0);
      const zLimTile = Math.cosh(reachR);
      const nodes = [{ y, par, ty: typeOf(y, par), Mc: I3, px: 0, py: 0 }];
      for (let q = 0; q < nodes.length && nodes.length < 64; q++) {
        const t = nodes[q], M = t.Mc;
        for (const r of geo.nb[t.y][t.par]) {
          const R = r.Mc, cz = M[6] * R[2] + M[7] * R[5] + M[8] * R[8];
          if (cz > zLimTile + (Number.isFinite(poly[r.y].radius) ? Math.cosh(poly[r.y].radius) : 2)) continue;
          const cx = M[0] * R[2] + M[1] * R[5] + M[2] * R[8], cy = M[3] * R[2] + M[4] * R[5] + M[5] * R[8];
          const k = 1 / (1 + (cz > 1 ? cz : 1)), px = cx * k, py = cy * k;
          if (hasTile(nodes, r.y, r.par, px, py)) continue;
          nodes.push({ y: r.y, par: r.par, ty: typeOf(r.y, r.par), Mc: mul(M, R), px, py });
        }
      }
      rings.push({ P, nodes });
    }
  }
  RING_CACHE.set(geo.nb, rings);
  return rings;
}

const pKeyOf = (a, b) => (a <= b ? a + '|' + b : b + '|' + a);
const tKeyOf = (a, b, c) => {
  let x = a, y = b, z = c;
  if (x > y) { const t = x; x = y; y = t; }
  if (y > z) { const t = y; y = z; z = t; }
  if (x > y) { const t = x; x = y; y = t; }
  return x + '|' + y + '|' + z;
};

/**
 * Intrinsic, pan/zoom/chart-invariant pairwise & triple minimax clearances among candidate classes `activeKs`.
 * Cached on W._kagomeClr so panning or chart switches cost 0 ms.
 */
function intrinsicClearances(W, activeKs, geo, fallbackLines, Hmax = 0.25) {
  const ksSorted = activeKs.slice().sort((a, b) => a - b);
  const cacheKey = ksSorted.join(',') + '@' + Hmax.toFixed(3);
  if (W._kagomeClr && W._kagomeClr.has(cacheKey)) return W._kagomeClr.get(cacheKey);
  const tripleClr = new Map(), pairDisj = new Map(), pairCross = new Set();

  if (W.kind === 'E') {
    // Exact closed-form analytical clearance for flat 2222 with lines halfway between cone points (between: true):
    // parallel spacing of class k is D / (2 |v_k|); any two distinct primitive lattice classes cross;
    // for three distinct classes a, b, c with integer lattice determinants d_ab, d_bc, d_ca, the exact triangle
    // inradius is D * q / (4 * (|d_bc| l_a + |d_ca| l_b + |d_ab| l_c)) where q = dist(d_ab + d_bc + d_ca, 2 gcd Z).
    const D = W.D;
    for (let i = 0; i < ksSorted.length; i++) {
      const ki = ksSorted[i], ci = W.classes[ki];
      if (!ci || !ci.v || !(ci.len > 0)) continue;
      pairDisj.set(pKeyOf(ki, ki), D / (2 * ci.len));
      for (let j = i + 1; j < ksSorted.length; j++) {
        const kj = ksSorted[j], cj = W.classes[kj];
        if (!cj || !cj.v || !(cj.len > 0)) continue;
        const dab = Math.round((ci.v[0] * cj.v[1] - ci.v[1] * cj.v[0]) / D);
        if (dab !== 0) pairCross.add(pKeyOf(ki, kj));
        for (let t = j + 1; t < ksSorted.length; t++) {
          const kt = ksSorted[t], ct = W.classes[kt];
          if (!ct || !ct.v || !(ct.len > 0)) continue;
          const dbc = Math.round((cj.v[0] * ct.v[1] - cj.v[1] * ct.v[0]) / D);
          const dca = Math.round((ct.v[0] * ci.v[1] - ct.v[1] * ci.v[0]) / D);
          const g = gcd(gcd(dab, dbc), dca);
          if (!g) continue;
          const sum = Math.abs(dab + dbc + dca), rem = sum % (2 * g), q = Math.min(rem, 2 * g - rem);
          const den = Math.abs(dbc) * ci.len + Math.abs(dca) * cj.len + Math.abs(dab) * ct.len;
          const r = den > 0 ? (D * q) / (4 * den) : 0;
          tripleClr.set(tKeyOf(ki, kj, kt), r);
        }
      }
    }
    const res = { tripleClr, pairDisj, pairCross };
    if (!W._kagomeClr) W._kagomeClr = new Map();
    W._kagomeClr.set(cacheKey, res);
    return res;
  }

  const rings = tileRingsOf(geo || W.geo);
  const shH = Math.sinh(Hmax);
  const sameN = (a, b) => {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1;
    return Math.abs(a[0] - s * b[0]) < 1e-6 && Math.abs(a[1] - s * b[1]) < 1e-6 && Math.abs(a[2] - s * b[2]) < 1e-6;
  };

  const recordCross = (a, b, list, P, zLim) => {
    const pk = pKeyOf(a.k, b.k), g = mdot(a.n, b.n);
    if (Math.abs(g) >= 1 - 1e-12) {
      const d = Math.acosh(Math.max(1, Math.abs(g))), prev = pairDisj.get(pk);
      if (prev === undefined || d < prev) pairDisj.set(pk, d);
      return;
    }
    if (P && !b.inBase) return;
    const c = mcross(a.n, b.n), cc = -mdot(c, c);
    if (!(cc > 0)) return;
    const invC = (c[2] < 0 ? -1 : 1) / Math.sqrt(cc), X = [c[0] * invC, c[1] * invC, c[2] * invC];
    if (P) {
      for (let si = 0; si < P.real.length; si++) if (mdot(X, P.sn[P.real[si]]) > 1e-5) return;
    } else if (X[2] > zLim) {
      return;
    }
    pairCross.add(pk);
    const sin12 = Math.sqrt(Math.max(1e-8, 1 - g * g));
    const maxSh = Math.sinh(Math.min(6, Math.asinh(shH / sin12) + 2 * Hmax));
    for (let lIdx = 0; lIdx < list.length; lIdx++) {
      const l = list[lIdx];
      if (l === a || l === b || Math.abs(mdot(X, l.n)) > maxSh) continue;
      const r = hypTripleClearance(a.n, b.n, l.n, X), tk = tKeyOf(a.k, b.k, l.k), prev = tripleClr.get(tk);
      if (prev === undefined || r < prev) tripleClr.set(tk, r);
    }
  };

  if (rings) {
    for (let ri = 0; ri < rings.length; ri++) {
      const { P, nodes } = rings[ri];
      const ownLs = [], envLs = [], byK = new Map();
      for (const k of ksSorted) byK.set(k, []);
      for (let ni = 0; ni < nodes.length; ni++) {
        const t = nodes[ni], M = t.Mc;
        for (const k of ksSorted) {
          const cls = W.classes[k];
          if (!cls || !cls.chords) continue;
          const chs = cls.chords.get(t.ty);
          if (!chs) continue;
          const bucket = byK.get(k);
          for (let ci = 0; ci < chs.length; ci++) {
            const v = ni === 0 ? chs[ci].n : apply(M, chs[ci].n);
            const s = 1 / Math.sqrt(Math.max(1e-300, mdot(v, v)));
            const n = [v[0] * s, v[1] * s, v[2] * s];
            let dup = false;
            for (let bi = 0; bi < bucket.length; bi++) if (sameN(bucket[bi].n, n)) { dup = true; break; }
            if (dup) continue;
            const entry = { k, n, inBase: ni === 0, idx: envLs.length };
            bucket.push(entry);
            envLs.push(entry);
            if (ni === 0) ownLs.push(entry);
          }
        }
      }
      for (let i = 0; i < ownLs.length; i++) {
        const a = ownLs[i];
        for (let j = 0; j < envLs.length; j++) {
          const b = envLs[j];
          if (b === a || (b.inBase && a.idx > b.idx)) continue;
          recordCross(a, b, envLs, P, 0);
        }
      }
    }
  } else if (fallbackLines && fallbackLines.length) {
    // Fallback when a synthetic W without W.geo is passed
    const setK = new Set(ksSorted), ls = [], Rcheck = 2.2, zLim = Math.cosh(Rcheck);
    for (const l of fallbackLines) {
      if (!setK.has(l.k) || !l.n) continue;
      const s = 1 / Math.sqrt(Math.max(1e-300, mdot(l.n, l.n))), n = [l.n[0] * s, l.n[1] * s, l.n[2] * s];
      if (Math.abs(n[2]) <= Math.sinh(Rcheck + 0.8)) ls.push({ k: l.k, n });
    }
    for (let i = 0; i < ls.length; i++) {
      for (let j = i + 1; j < ls.length; j++) recordCross(ls[i], ls[j], ls, null, zLim);
    }
  }
  const res = { tripleClr, pairDisj, pairCross };
  if (rings) {
    if (!W._kagomeClr) W._kagomeClr = new Map();
    W._kagomeClr.set(cacheKey, res);
  }
  return res;
}

/**
 * Do the classes a and b cross on the surface? Two lines of the plane that both run through tiles of one kind are
 * written in that kind's frame (weave.js, chords); a and b cross where a line of one meets a line of the other, and
 * every such meeting lies in some tile, which both lines then run through. true, false, or null if a class has no
 * chords to tell by (it is beyond the weave's cut). In the flat plane two classes are two directions: they cross.
 */
export function crossOf(W, a, b) {
  if (W.kind === 'E') return true;
  if (!a.chords || !b.chords) return null;
  for (const [ty, la] of a.chords) {
    const lb = b.chords.get(ty);
    if (!lb) continue;
    for (const x of la) for (const y of lb) if (Math.abs(mdot(x.n, y.n)) < 1 - 1e-9) return true;
  }
  return false;
}

/** No Kagome, and why; staticInfeasible: none for this surface at any lengths and twists. */
const noKagome = (reason, staticInfeasible = false) => ({ ok: false, staticInfeasible, reason, bands: 0, crossings: 0, wAdapt: 0 });
/**
 * Static/structural Kagome feasibility check from the model (and optional weave W).
 * Returns null if Kagome is not statically ruled out; otherwise returns a status object with ok: false,
 * staticInfeasible: true, and reason in {'no-geometry', 'spherical', 'euclidean', 'no-crossings', 'no-simple'}.
 */
export function kagomeStaticStatus(model, W = null) {
  if (!model || model.kind === 'B') return noKagome('no-geometry', true);
  if (model.kind === 'S') return noKagome('spherical', true);
  if (model.kind === 'E' && model.euclid) return noKagome('euclidean', true);
  if (model.st && model.st.elementary) return noKagome('no-crossings', true);
  if (W && (!(W.lmin > 0) || (W.opt && W.opt.simple === false))) return noKagome('no-simple', true);
  if (model.kind === 'H' && model.st && model.st.cuts && !Object.keys(model.st.cuts).length) return noKagome('no-simple', true);
  return null;
}

/**
 * Combined Kagome feasibility status (static structural check + dynamic clearance/crossing status from kagomeOf).
 * Always returns { ok, staticInfeasible, reason, bands, crossings, wAdapt }.
 */
export function kagomeStatus(model, W = null, kagomeResult = null) {
  const stat = kagomeStaticStatus(model, W);
  if (stat) return stat;
  if (kagomeResult && kagomeResult.status) return kagomeResult.status;
  return noKagome('no-simple');
}

/**
 * The kagome weave (Smooth Clearance-Gated Kagome), as groups for disc.js: bottom first, each a colour with the lines
 * of its bands in sight, how wide each is, and `over`: the places (in this list) of the groups above it that it lies
 * over, where it is painted again.
 *   W, lines    weave.js: the weave and linesOf's list (what is in sight of it, which tells a class's colour if memo has none)
 *   pts, nF     as partOf takes them; memo as groupsOf keeps it (memo.cross: which classes cross, by their keys)
 *   opts        groupsOf's: colors, loose, through, plain, own, wit, lit; and
 *     draw      the lines to draw, if not `lines` (flat 2222: the lines half way between the cone points)
 *     geo       optional tile geometry (defaults to W.geo) for intrinsic tile-ring minimax clearance
 *     hasHandles  whether the surface has handles (also inferred from wit / through / plain)
 *     width     (class, k) -> half the width of its band at its fullest (KAGOME.W0, narrowed)
 *     born      (class, k) -> 0..1: how far a class a new search found has come in (the page grows it in over time); it
 *               is drawn, and hides the others of its colour, only so far
 *     rate      (ka, kg) -> how fast class ka's length grows as the surface is twisted along class kg (per turn of
 *               kg; weave.js rateOf): asked for ties to choose between classes smoothly. Or lean: (ks) -> Map k -> leaning.
 * Returns the groups, with `.picked`, `.wAdapt`, and `.status` ({ ok, staticInfeasible, reason, bands, crossings, wAdapt }).
 */
export function kagomeOf(W, lines, pts, nF, memo, opts = {}) {
  const K = { ...KAGOME, ...(opts.K || {}) }, famOf = famsOf(memo, opts), cross = memo.cross || (memo.cross = new Map());
  const out = [];
  out.picked = [];
  out.wAdapt = 0;
  out.status = noKagome('no-simple');
  if (!(W.lmin > 0)) return out;
  const cut = W.cut > 1 ? W.cut : W.CUT || 1.9, f0 = 1 + (cut - 1) * K.FULL;
  // (`least`: what a weave needs so that its bands cross, however long its cell is drawn or short a line: euclid-prints.js, waysAcross; weave-across.js)
  const fadeOf = (c) => { const x = c.len / W.lmin; return Math.max(c.least ?? 0, 1 - smooth((x - f0) / (cut - f0))); };
  // every class with a colour, by colour (a class not yet told stays out until it is), in sight or not where it was told before: which bands are drawn may not go by what a window shows. (Until Fri 25 Dec 2026
  // it did. Far into a zoom a band came that is hidden by another one of its colour, which does not run through the window, and with one band in sight the page said that there is no Kagome.)
  const seenK = new Set();
  for (const l of lines) seenK.add(l.k);
  const fams = new Map(), items = [];
  let inferredHandles = !!(opts.hasHandles || (opts.wit && opts.wit.length));
  W.classes.forEach((c, k) => {
    if (!c || c.lost || (c.simple === false && !opts.loose) || (!seenK.has(k) && (opts.loose || !memo.has(c.key)))) return;
    const f = fadeOf(c) * (opts.born ? opts.born(c, k) : 1);
    if (!(f > 0)) return;
    const color = kindColour(W, k, lines, pts, nF, memo, opts, famOf);
    if (!memo.has(c.key) && !opts.loose) return;
    if (famOf(c) > 0 || (opts.plain && opts.plain(c))) inferredHandles = true;
    const entry = { k, c, f, v0: f, v: f, color };
    items.push(entry);
    let g = fams.get(color);
    if (!g) fams.set(color, g = []);
    g.push(entry);
  });
  // which of a colour cross (once for a pair: it is the same for any lengths and twists)
  const crosses = (a, b) => {
    const key = a.c.key < b.c.key ? a.c.key + '|' + b.c.key : b.c.key + '|' + a.c.key;
    let x = cross.get(key);
    if (x === undefined) { x = crossOf(W, a.c, b.c); if (x !== null) cross.set(key, x); }
    return x !== false;
  };
  for (const g of fams.values()) if (g.length > 1) g.sort((a, b) => a.c.len - b.c.len);
  // The leaning of a class at a tie: Wolpert's formula along bands of the other colours, computed lazily once per class.
  const leanBy = (a, colorA) => {
    let s = 0, top = 0;
    for (const [color, g] of fams) {
      if (color === colorA) continue;
      const i = CYC.get(String(color).toUpperCase()), cw = Math.pow(0.1, i === undefined ? CYCLE.length : i);
      let least = Infinity;
      for (const x of g) if (x.c.len < least) least = x.c.len;
      for (const x of g) {
        const w = x.f * cw * Math.exp(-K.NEAR * (x.c.len / least - 1));
        if (!(w > 1e-12)) continue;
        const r = opts.rate(a.k, x.k);
        if (!Number.isFinite(r)) continue;
        s += w * r;
        if (w > top) top = w;
      }
    }
    return top > 0 ? s / top : NaN;
  };
  let D = null;
  if (opts.lean) {
    const ks = new Set();
    for (const a of items) ks.add(a.k);
    D = opts.lean([...ks]);
  }
  const getD = (x) => {
    if (D && D.has(x.k)) return D.get(x.k);
    if (!opts.rate) return NaN;
    if (!D) D = new Map();
    const val = leanBy(x, x.color);
    D.set(x.k, val);
    return val;
  };
  const preferOf = (a, b, m) => {
    const name = a.c.key > b.c.key ? 1 : -1, da = getD(a), db = getD(b);
    if (!(Number.isFinite(da) && Number.isFinite(db))) return name;
    const t = Math.tanh((da - db) / (K.KAPPA * m));
    return t + (1 - Math.abs(t)) * name;
  };
  // Step 1: same-colour crossing suppression (no two bands of one colour ever cross)
  const hideSame = (a, b) => {
    const m = 0.5 * (a.c.len + b.c.len), d = (a.c.len - b.c.len) / m;
    if (d >= K.EPS + K.MU / 2) return 1;
    if (d <= -(K.EPS + K.MU / 2)) return 0;
    return Math.min(1, Math.max(0, (d + K.EPS * preferOf(a, b, m)) / K.MU + 0.5));
  };
  // Cross-type triple suppression: pure length ordering with small smooth tie-breaker (no 6% length inversion)
  const hideTri = (a, b) => {
    const m = 0.5 * (a.c.len + b.c.len), d = (a.c.len - b.c.len) / m;
    if (d >= K.EPS3 + K.MU3 / 2) return 1;
    if (d <= -(K.EPS3 + K.MU3 / 2)) return 0;
    return smooth((d + K.EPS3 * preferOf(a, b, m)) / K.MU3 + 0.5);
  };
  const hold = (f) => smooth(f / K.HOLD), TINY = 1e-12;
  for (const g of fams.values()) {
    for (const a of g) { a.p = 1; a.h = hold(a.f); }
    if (g.length > 1) {
      for (let it = 0; it < 4; it++) for (const a of g) {
        let p = 1;
        for (const b of g) if (b !== a && b.p > 0 && crosses(a, b)) p *= 1 - b.h * b.p * hideSame(a, b);
        a.p = p;
      }
    }
    for (const a of g) {
      let q = 1;
      if (g.length > 1) for (const b of g) if (b !== a && crosses(a, b)) { const x = a.h * a.p, y = b.h * b.p; q = Math.min(q, (x + TINY) / (x + y + 2 * TINY)); }
      a.v0 = a.f * smooth(2 * q - 1);
      a.v = a.v0;
    }
  }

  // Step 2: intrinsic minimax triple & disjoint-pair clearance + smooth triple-conflict suppression
  const baseW = (a) => (opts.width ? opts.width(a.c, a.k) : K.W0);
  const cand = [];
  for (const a of items) { if (a.v0 > 1e-6) cand.push(a); else a.v = 0; }
  cand.sort((a, b) => a.c.len - b.c.len);
  let k0 = 0;
  for (const a of cand) { const bw = baseW(a); if (bw > k0) k0 = bw; }
  if (!(k0 > 0)) k0 = W.kind === 'H' ? Math.min(K.W0, K.NARROW * W.lmin) : K.W0;

  const isFourOrLess = nF <= 4 && !inferredHandles;
  const R_LO = isFourOrLess ? K.W_MIN * K.HALO_SAFE : k0 * K.HALO_SAFE;
  const R_HI = isFourOrLess ? R_LO * 2.0 : R_LO * 1.45;
  const drawLines = opts.draw || lines;
  const clr = cand.length ? intrinsicClearances(W, cand.map((a) => a.k), opts.geo || W.geo, drawLines, Math.max(0.25, R_HI)) : { tripleClr: new Map(), pairDisj: new Map(), pairCross: new Set() };

  const conflicts = [], pairConflicts = [];
  for (let i = 0; i < cand.length; i++) {
    for (let j = i + 1; j < cand.length; j++) {
      const a = cand[i], b = cand[j];
      const r1 = clr.tripleClr.get(tKeyOf(a.k, a.k, b.k));
      const r2 = clr.tripleClr.get(tKeyOf(a.k, b.k, b.k));
      const dj = clr.pairDisj.get(pKeyOf(a.k, b.k));
      const rSelf = Math.min(r1 === undefined ? Infinity : r1, r2 === undefined ? Infinity : r2, dj === undefined ? Infinity : dj / 2);
      if (rSelf < R_HI) {
        const sig = 1 - smooth((rSelf - R_LO) / (R_HI - R_LO));
        if (sig > 1e-9) pairConflicts.push({ a, b, r: rSelf, sig });
      }
      for (let t = j + 1; t < cand.length; t++) {
        const c = cand[t], r = clr.tripleClr.get(tKeyOf(a.k, b.k, c.k));
        if (r === undefined || r >= R_HI) continue;
        const sig = 1 - smooth((r - R_LO) / (R_HI - R_LO));
        if (sig > 1e-9) conflicts.push({ a, b, c, r, sig });
      }
    }
  }
  if (conflicts.length || pairConflicts.length) {
    for (const a of cand) { a.tp = 1; a.th = hold(a.v0); }
    for (let it = 0; it < 4; it++) {
      for (const a of cand) {
        let sup = 0;
        for (let ci = 0; ci < conflicts.length; ci++) {
          const cf = conflicts[ci];
          if (cf.a !== a && cf.b !== a && cf.c !== a) continue;
          const b = cf.a === a ? cf.b : cf.a, c = cf.c === a ? cf.b : cf.c;   // (the other two)
          const s = cf.sig * Math.min(b.th * b.tp, c.th * c.tp) * Math.min(hideTri(a, b), hideTri(a, c));
          if (s > sup) sup = s;
        }
        for (let ci = 0; ci < pairConflicts.length; ci++) {
          const cf = pairConflicts[ci];
          const b = cf.a === a ? cf.b : cf.b === a ? cf.a : null;
          if (!b) continue;
          const s = cf.sig * b.th * b.tp * hideTri(a, b);
          if (s > sup) sup = s;
        }
        a.tp = 1 - sup;
      }
    }
    for (const a of cand) {
      let q = 1;
      const xa = a.th * a.tp;
      for (let ci = 0; ci < conflicts.length; ci++) {
        const cf = conflicts[ci];
        if (cf.a !== a && cf.b !== a && cf.c !== a) continue;
        const b = cf.a === a ? cf.b : cf.a, c = cf.c === a ? cf.b : cf.c;
        const y = Math.min(b.th * b.tp, c.th * c.tp);
        const eff = 1 - cf.sig + cf.sig * ((xa + TINY) / (xa + y + 2 * TINY));
        if (eff < q) q = eff;
      }
      for (let ci = 0; ci < pairConflicts.length; ci++) {
        const cf = pairConflicts[ci];
        const b = cf.a === a ? cf.b : cf.b === a ? cf.a : null;
        if (!b) continue;
        const y = b.th * b.tp;
        const eff = 1 - cf.sig + cf.sig * ((xa + TINY) / (xa + y + 2 * TINY));
        if (eff < q) q = eff;
      }
      a.v = a.v0 * smooth(2 * q - 1);
    }
  }

  // Step 3: exact remaining clearance among active bands, smooth adaptive half-width, and feasibility status
  const active = [];
  for (const a of cand) { if (a.v > 1e-4) active.push(a); else a.v = 0; }
  let rRem = Infinity, disjRem = Infinity, crossings = 0;
  for (let i = 0; i < active.length; i++) {
    for (let j = i; j < active.length; j++) {
      const pk = pKeyOf(active[i].k, active[j].k), dj = clr.pairDisj.get(pk);
      if (dj !== undefined && dj / 2 < disjRem) disjRem = dj / 2;
      if (i < j && clr.pairCross.has(pk)) crossings++;
    }
  }
  for (let i = 0; i < active.length; i++) {
    for (let j = i; j < active.length; j++) {
      for (let t = j; t < active.length; t++) {
        if (i === j && j === t) continue;
        const r = clr.tripleClr.get(tKeyOf(active[i].k, active[j].k, active[t].k));
        if (r !== undefined && r < rRem) rRem = r;
      }
    }
  }
  const bands = active.length;
  const effClr = Math.min(rRem, disjRem);
  const wAdapt = bands ? Math.min(k0, effClr / K.HALO_SAFE) : 0;
  let ok = true, reason = null;
  if (bands < 2 || crossings < 1) { ok = false; reason = 'no-crossings'; }
  else if (wAdapt < K.W_MIN) { ok = false; reason = 'overlaps'; }
  const status = { ok, staticInfeasible: false, reason, bands, crossings, wAdapt };
  // Keep bands visible at minimum readable width if user explicitly inspects a grayed-out crowded state
  const drawW = ok ? wAdapt : bands ? Math.min(k0, Math.max(wAdapt, K.W_MIN)) : 0;
  const wScale = k0 > 0 ? drawW / k0 : 1;

  // the groups: a colour's drawn bands, at their adapted widths
  const by = linesByClass(drawLines);
  const lit = [];
  for (const [color, g] of fams) {
    const group = { color, z: pileOf(color), lines: [], over: [] };
    const picked = { color, classes: [] };
    for (const a of g) {
      picked.classes.push({ key: a.c.key, k: a.k, len: a.c.len, cut: a.c.cut, drawn: a.v, fade: a.f });
      const full = baseW(a) * wScale, half = full * a.v, ls = by.get(a.k) || [];
      if (half > 0) for (const l of ls) group.lines.push(bandAlong(l, half));
      // (a band that is chosen is lit as wide as it is drawn: a twin left out is not lit, and a band leaving narrows lit)
      if (opts.lit && opts.lit(a.c) && half > 0) lit.push({ color, z: Infinity, on: true, lines: ls.map((l) => bandAlong(l, half)) });
    }
    out.picked.push(picked);
    if (group.lines.length) out.push(group);
  }
  out.sort((a, b) => a.z - b.z || (a.color < b.color ? -1 : 1));
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) if (overOf(out[i].color, out[j].color)) out[i].over.push(j);
  const all = out.concat(lit);
  all.picked = out.picked;
  all.wAdapt = wAdapt;
  all.status = status;
  return all;
}
