// smear.js — a thing that moved while the shutter was open, painted on a 2D canvas as its smear: the average, as light, of
// all the pictures of it on its way (lit-exposure.js says which things there are, and how each came).
//
// It is drawn as a map is with its heights. Of a thing w px wide that goes d px across itself it is known for how much of the
// exposure it covered each place on its way (exposure.js, exposureShare). So everything that it covered for more than a hundredth
// of the time is filled, within that what it covered for more than two hundredths, and so on up to the whole. Each such region
// has the thing's own outline, its front drawn back and its rear drawn on (heightAt, outline). All of one height are one path,
// however many things there are: where many lines cross, or many arrowheads crowd, they are one light, as at rest.
//
// The same average as a row of moments, each laid with its share of the strength, was tried first, on 24 Dec 2026. On the 256 steps of
// a canvas there are either too few of them, and they stand side by side as stripes, or too many, and each is nothing; and where things
// overlap they add up: the arrowheads of a slide of o∗∞∞, two thousand of them towards the rim, were a white ring, made of
// 20,000 small pictures (1.4 s each time in WebKit).

import { lightIn, lightOut, lerp, clamp } from './gl-math.js';
import { exposureShare } from './exposure.js';

/** A colour is filled at so many heights as make about CORNERS corners of outlines in all, and between these numbers of heights. What goes no
 *  further than SLOW_PX has its heights within that, and needs few; and so does an edge, unless its ink stands out from the ground by more than SEEN_EDGE; and where there are many things those no larger than SMALL_PX have the least: more than MANY of them no more than MOST_OF_MANY, and three times as many, as the dashes of a line are, no more than MOST_OF_DASHES. */
const CORNERS = 11000, MOST_HEIGHTS = 24, MOST_OF_EDGES = 8, SEEN_EDGE = 0.4, LEAST_HEIGHTS = 4, SLOW_HEIGHTS = 5, MANY = 12, MOST_OF_MANY = 9, MOST_OF_DASHES = 6;
export const SLOW_PX = 5, SMALL_PX = 60;
/** So much further than a dash or a line a round pen reaches at either end, in parts of its width: as much as there is in the round (smearOfBar). */
export const PEN_REACH = 0.4;
/** The end of a line that a round pen draws, from its tip on: how wide it is and how far beyond the line's own end, in parts of half its width. */
const ROUND = [[0.4, 0.92], [0.8, 0.6]];
/** A piece of a small thing with so many corners at the most is looked at in the rows of all of them, however few rows it is given: between two corners it is told to the hair, and a corner that no row meets is cut off. */
const FEW_CORNERS = 12;

/** For how much of the exposure the middle of a smear is covered by a thing `o` times as wide as its way is long. */
export const covered = (soft, o) => (o >= 1 ? 1 : 2 * exposureShare((0.5 + o / 2) * (1 + soft), soft) - 1);
/** Steps of the tables below, over v = √(w / (w + d)): how much of its smear a thing takes itself (1: it stands). */
const STEPS = 28;
/** That, as the tables are asked: h px to either side, `go` px gone. */
export const partOf = (h, go) => (h > 0 ? STEPS * Math.sqrt((2 * h) / (2 * h + Math.abs(go))) : 0);
const tables = new Map();
/**
 * The smear at the height `e`, a share of the exposure, for a soft end `soft` (exposure.js): { from, at }. `from`: from which v on there is a
 * place that is covered for so long. at[v STEPS]: how far the rear of the region of such places stands beyond the middle of the thing's way, and
 * its front before it, in parts of that way. At ½ it is all that the thing ever covered; at −½, of a thing that goes less far than it is wide,
 * what it covered all the time. (`begin`: that at `from`)
 */
export function heightAt(soft, e) {
  const part = Math.round(16 * soft) / 16, near = Math.round(25 * Math.log(e)), key = 1000 * part - near / 1000;
  let t = tables.get(key);
  if (t) return t;
  const share = Math.min(0.995, Math.exp(near / 25)), upTo = (u) => exposureShare(u * (1 + part), part);
  // (o: how wide the thing is, in parts of its way)
  const wide = (v) => (v < 1 ? (v * v) / (1 - v * v) : 1e9), least = (f, a, b) => { for (let i = 0; i < 13; i++) { const c = (a + b) / 2; if (f(c)) b = c; else a = c; } return b; };
  const from = least((v) => covered(part, wide(v)) >= share, 1e-3, 1);
  const reach = (v) => { const o = wide(v); return least((g) => upTo(0.5 + g + o) - upTo(0.5 + g) < 0.9999 * share, -Math.min(0.5, o / 2), 0.5); };
  t = { from, at: Float64Array.from({ length: STEPS + 1 }, (_, i) => reach(Math.max(from, i / STEPS))), begin: reach(from) };
  tables.set(key, t);
  return t;
}

/** How far beyond the middle of its way the rear of a thing stands at a height, in parts of the way: `q`, partOf. */
export const reachAt = ({ at }, q) => { const i = Math.min(STEPS - 1, Math.floor(q)); return at[i] + (q - i) * (at[i + 1] - at[i]); };

// A thing is laid by its places, one beside another from its one side to its other: a line's are along it, a mark's or an arrowhead's across its way.
//   x, y, nx, ny   where the place is, px, and the way across the thing there, a unit vector
//   go, d          how far it went that way back while the shutter was open, px; and its ways back, [dx, dy] at so many times evenly spaced
//   h, q; H, Q     how far the yellow reaches to either side of the place, px, and partOf that; the same of the dark edge round it
/** How far a thing went by its ways back, px. */
function farOf(d) {
  let far = 0;
  for (let i = 0; i < d.length; i += 2) far += Math.hypot(d[i] - (i ? d[i - 2] : 0), d[i + 1] - (i ? d[i - 1] : 0));
  return far;
}
/** How far a thing went by its ways back `d`, px, and which way, a unit vector: [far, mx, my]. (One that stands is looked at as if it went along x.) */
function wayOf(d) {
  const x = d[d.length - 2], y = d[d.length - 1], l = Math.hypot(x, y);
  return l > 1e-9 ? [farOf(d), x / l, y / l] : [farOf(d), 1, 0];
}
/** The place a part `t` of the way between two. (Name by name: this is asked some thousand times a picture.) */
export function between(a, b, t) {
  const d = new Float64Array(a.d.length);
  for (let i = 0; i < d.length; i++) d[i] = a.d[i] + t * (b.d[i] - a.d[i]);
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), nx: a.nx + t * (b.nx - a.nx), ny: a.ny + t * (b.ny - a.ny), go: a.go + t * (b.go - a.go), h: a.h + t * (b.h - a.h), q: a.q + t * (b.q - a.q), H: a.H + t * (b.H - a.H), Q: a.Q + t * (b.Q - a.Q), d };
}

/** That place `m` where the thing goes from the one to the other as an arc does: from the straight way out to the circle on which both of them stand, each with the way across it. */
export function onArc(m, a, b) {
  const x = a.nx - b.nx, y = a.ny - b.ny, r = ((a.x - b.x) * x + (a.y - b.y) * y) / (x * x + y * y || 1), l = Math.hypot(m.nx, m.ny) || 1, out = r * (1 / l - 1);
  m.x += out * m.nx; m.y += out * m.ny; m.nx /= l; m.ny /= l;
  return m;
}

// (one outline at a time, some thousand of them a picture: what one is made of is kept here, and nothing is made for it. `arcs`: the radius of the circle that it goes along, and then it is kept as layArcs takes it, both ways; 0: it goes straight from place to place. `leaps`: this place stands where the one before it did)
const front = [], rear = [], cut = { x: 0, y: 0, nx: 0, ny: 0, go: 0, h: 0, q: 0, H: 0, Q: 0, d: null };
let begun = false, arcs = 0, leaps = false;
/** As `between`, for an outline alone, that is done with the place before it asks for another. */
function cutAt(a, b, t) {
  const s = 1 - t;
  cut.x = s * a.x + t * b.x; cut.y = s * a.y + t * b.y; cut.nx = s * a.nx + t * b.nx; cut.ny = s * a.ny + t * b.ny; cut.go = s * a.go + t * b.go; cut.h = s * a.h + t * b.h; cut.H = s * a.H + t * b.H;
  // (the places of a small thing have one way between them)
  if (a.d === b.d) cut.d = a.d; else { const d = new Float64Array(a.d.length); for (let i = 0; i < d.length; i++) d[i] = s * a.d[i] + t * b.d[i]; cut.d = d; }
  return cut;
}
/** One place of an outline at the height `at`: its front goes into the path, its rear is kept for the way back. `h`, `q`: how far it reaches to either side, and partOf that; `out`: how far beyond the place, along the thing; `hair`: heightsOf. */
function putPlace(ctx, { x, y, nx, ny, go, d }, h, q, out, at, hair, dpr) {
  // (many outlines, one hard on another, make an edge harder than one does: where the thing stands it is drawn in by a hair)
  const P = d.length / 2, stands = 1 - 0.5 * dpr * Math.abs(go), half = stands > 0 ? Math.max(0, h - (hair / dpr) * stands) : h;
  const i = Math.min(STEPS - 1, Math.floor(q)), g = at[i] + (q - i) * (at[i + 1] - at[i]), mx = x + out * ny, my = y - out * nx, first = go < 0 ? 0.5 - g : 0.5 + g;
  for (let side = -1; side < 2; side += 2) {
    const u = P * (side > 0 ? first : 1 - first), j = Math.min(P - 1, Math.floor(u)), f = u - j, o = 2 * j;
    const px = mx + side * half * nx + (j ? (1 - f) * d[o - 2] : 0) + f * d[o], py = my + side * half * ny + (j ? (1 - f) * d[o - 1] : 0) + f * d[o + 1];
    if (arcs) (side > 0 ? rear : front).push(px, py, (leaps ? -1 : 1) * (ARC_NEAR + ARC_OF_WAY * Math.abs(go))); else if (side > 0) rear.push(px, py); else if (begun) ctx.lineTo(px, py); else { ctx.moveTo(px, py); begun = true; }
  }
}
function closeOutline(ctx) {
  // (it is filled, and a fill closes it. closePath() has Chrome look over all that the path holds by then: of the 60 ms that a picture of the glide of ∗642 took, Mon 28 Dec 2026, most were that)
  if (arcs) { const last = front.length / 3 - 1; if (last >= 0) { ctx.moveTo(front[0], front[1]); layArcs(ctx, front, 0, last, arcs); layArcs(ctx, rear, last, 0, arcs); } } else for (let i = rear.length - 2; i >= 0; i -= 2) ctx.lineTo(rear[i], rear[i + 1]);
  front.length = rear.length = 0; begun = false;
}
/** An arc passes no further than this beside a place of an outline, px, and by so much of the way that the thing goes there further: the light of its smear changes over all of that. */
const ARC_NEAR = 0.05, ARC_OF_WAY = 0.01, TAU = 2 * Math.PI;
/** The largest circle that is laid by an arc, px (paint-2d.js has the largest that a canvas is given: from there on its middle has too few digits). */
const ARC_MOST = 1e5;
/** The arc that passes near enough to each of the n + 1 places of p (layArcs) from the i-th on, one after another (`on`: 1) or one before another (-1): what ctx.arc is told, or null where there is none. */
function arcBy(p, i, n, on, round) {
  const of = (k) => 3 * (i + on * Math.round(k)), first = of(0), last = of(n), isRound = n > 5 && Math.abs(p[first] - p[last]) + Math.abs(p[first + 1] - p[last + 1]) < Math.abs(p[first + 2]);
  // (the circle through three of them. Of a stretch these are the middle one and the two next to its ends: what is not quite a circle is then as far beside it one way as the other)
  const [a, b, c] = isRound ? [first, of(n / 3), of((2 * n) / 3)] : n > 5 ? [of(0.07 * n), of(n / 2), of(0.93 * n)] : [first, of(n / 2), last];
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], turn = ux * vy - uy * vx, u = ux * ux + uy * uy, v = vx * vx + vy * vy, dx = (vy * u - uy * v) / (2 * turn), dy = (ux * v - vx * u) / (2 * turn), x = p[a] + dx, y = p[a + 1] + dy, r = Math.hypot(dx, dy);
  if (!(r < ARC_MOST)) return null;
  // (it passes by the places, and between two of them it bends as the circle does; and where the line leaps, as good as not at all)
  const back = turn < 0, own = (back ? -1 : 1) / r;
  let long = 0;
  for (let k = 0; k <= n; k++) {
    const q = of(k), near = Math.abs(p[q + 2]), step = k ? Math.hypot(p[q] - p[q - 3 * on], p[q + 1] - p[q + 1 - 3 * on]) : 0;
    if (Math.abs(Math.hypot(p[q] - x, p[q + 1] - y) - r) > near || (k && step * step * Math.abs(own - (isLeap(p, q, on) ? 0 : on / round)) > 8 * near)) return null;
    long += step;
  }
  const from = Math.atan2(p[first + 1] - y, p[first] - x), to = isRound ? from + (back ? -TAU : TAU) : Math.atan2(p[last + 1] - y, p[last] - x);
  // (an arc is about as long as the way from place to place: one that is not would go round the other way)
  return isRound || r * ((((back ? from - to : to - from) % TAU) + TAU) % TAU) < 1.1 * long ? [x, y, r, from, to, back] : null;
}
/** Is there a leap between the place at q of p and the one before it, on the way that `on` says? (A line that went along itself is there on both sides of where it stands, and straight between.) */
const isLeap = (p, q, on) => p[(on > 0 ? q : q + 3) + 2] < 0;
/** … from a place to the one next to it: it bends there as the circle does. (null: it goes straight) */
function arcTo(p, at, to, on, round) {
  if (isLeap(p, 3 * to, on)) return null;
  const x = p[3 * at], y = p[3 * at + 1], dx = p[3 * to] - x, dy = p[3 * to + 1] - y, half = 0.5 * Math.hypot(dx, dy), r = Math.abs(round), up = (Math.sign(round) * on * Math.sqrt(r * r - half * half)) / (2 * half), cx = x + dx / 2 - up * dy, cy = y + dy / 2 + up * dx;
  return half < r && half > 1e-9 && r < ARC_MOST ? [cx, cy, r, Math.atan2(y - cy, x - cx), Math.atan2(y + dy - cy, x + dx - cx), round * on < 0] : null;
}
/**
 * The places from the i-th to the j-th, one of the two before the other, of a line that goes along a circle or near it, [x, y, near, x, y, near…], into the path: by as few arcs as pass no further than `near` px beside each of them, one joined to the other.
 * `round`: the circle's radius, less than nothing where the places go round it the way that ctx.arc calls counterclockwise. `near` with a minus: the line leaps straight from the place before to this one.
 * The rim of a round picture that a hand zooms is two circles at every height of its smear. Until Tue 29 Dec 2026 they were laid from place to place, 5,500 calls of the canvas a picture in nearly every print (QUEUE.md, item 70).
 */
export function layArcs(ctx, p, i, j, round) {
  const on = j < i ? -1 : 1;
  for (let at = i; at !== j;) {
    // (as far on as one arc goes: all the way, or to where it no longer does)
    let n = Math.abs(j - at), arc = n > 1 ? arcBy(p, at, n, on, round) : null;
    if (!arc) for (let beyond = n, m = (n = 1, beyond >> 1); m > n; m = (n + beyond) >> 1) { const is = arcBy(p, at, m, on, round); if (is) { arc = is; n = m; } else beyond = m; }
    if (!arc) arc = arcTo(p, at, at + on, on, round);
    at += on * n;
    if (arc) ctx.arc(...arc); else ctx.lineTo(p[3 * at], p[3 * at + 1]);
  }
}
/** In which row a place of a small thing stands: how far beside the way that the thing goes, px. */
const rowOf = (c) => c.x * c.ny - c.y * c.nx;
/** The round end of a line at its last place `c`, h px to either side, where it is there for so long (A, B: outline). `side`: -1 where the outline begins and 1 where it ends. */
function roundEnd(ctx, c, h, side, A, B, at, hair, dpr) {
  for (let i = 0; i < ROUND.length; i++) {
    const [wide, out] = ROUND[side < 0 ? i : ROUND.length - 1 - i];
    if (A * wide * h >= B * Math.abs(c.go)) putPlace(ctx, c, wide * h, partOf(wide * h, c.go), side * out * h, at, hair, dpr);
  }
}
/**
 * The outline of a thing at one height of its smear, into the path. False: it is nowhere there for so long. `round`: its two ends are round, as the pen draws those of a line; `arc`: it bends as a circle does all along, and is laid by arcs.
 * `rows`: it is a small thing, whose places are rows across its way: at its sides along the way the outlines of all its heights lie one on another, however fast it goes, and there it is drawn in by the hair.
 */
function outline(ctx, { places, round, rows, arc }, dark, { from, at }, hair, dpr) {
  arcs = arc || 0;
  const last = places.length - 1, A = 2 * (1 - from * from), B = from * from, first = rows ? rowOf(places[0]) : 0, long = rows ? rowOf(places[last]) - first : 0, drawn = long > 0 ? hair / dpr : 0;
  let any = false, was = 0;
  for (let k = 0; k <= last; k++) {
    // (how much wider it is there than one that covers a place for just so long)
    const c = places[k], h = dark ? c.H : c.h, is = A * h - B * Math.abs(c.go);
    leaps = arc && k > 0 && c.x === places[k - 1].x && c.y === places[k - 1].y;
    if (k && was < 0 !== is < 0) { const m = cutAt(places[k - 1], c, was / (was - is)); if (arc) onArc(m, places[k - 1], c); putPlace(ctx, m, dark ? m.H : m.h, STEPS * from, drawn && drawn * (1 - (2 * (rowOf(m) - first)) / long), at, hair, dpr); any = true; if (is < 0) closeOutline(ctx); }
    if (is >= 0) {
      if (round && k === 0) roundEnd(ctx, c, h, -1, A, B, at, hair, dpr);
      putPlace(ctx, c, h, dark ? c.Q : c.q, drawn && drawn * (1 - (2 * (rowOf(c) - first)) / long), at, hair, dpr); any = true;
      if (round && k === last) roundEnd(ctx, c, h, 1, A, B, at, hair, dpr);
    }
    was = is;
  }
  closeOutline(ctx);
  return any;
}

/**
 * What is laid for a colour that was there for a share of the exposure, over a ground so light: red, green, blue and how strong it is, the first three times the last. It is what the average of light shows, each channel for itself, and as
 * strong as the one that shows the most of it.
 */
export function laidFor(rgb, own, ground, share) {
  // (one as light as the ground that is told shows nothing over that. But the ground is told by the print, and here and there it is another one: such a colour is laid for as long as it was there. With nothing laid the grey outline of a round
  // picture was gone for the whole of a zoom over the Quotient, whose colours are as light as that grey, and by day the white under the line of the cut to come went out as a hand moved)
  if (rgb.every((c) => Math.abs(c - ground) <= 0.05)) return [...rgb.map((c) => own * share * c), own * share];
  const G = lightIn(ground), out = rgb.map((c) => lightOut(G + share * (lightIn(ground + own * (c - ground)) - G)));
  const a = own * Math.max(...out.map((x, j) => (Math.abs(rgb[j] - ground) > 0.05 ? (x - ground) / (own * (rgb[j] - ground)) : 0)));
  return [...out.map((x) => Math.max(0, x - (1 - a) * ground)), a];
}
/** An ink as a style: that of `is` (laidFor) where `over` is laid already, once a part `f` of it is laid over that. */
export const styleOver = (is, over, f) => `rgb(${[0, 1, 2].map((j) => Math.round(255 * clamp((is[j] - (1 - f) * over[j]) / f, 0, 1)))})`;

const looks = new Map();
/**
 * The heights of a colour, `n` of them up to `top`, the longest that any place is covered: [{ e, f, style }…], each a share of the exposure and how that is filled over the ones below it. They stand so that each shows about as much more
 * than the one before. (What is laid at the same speeds has the same ones picture after picture: they are kept.) `hair`: by how much wider than one edge all of theirs are where they lie one on another, pixels.
 * `stands`: how long the colour would be there at its full strength to show as much as each of its strengths does where a thing never leaves a place. Each has a height of its own, in place of the one nearest to it: a slow thing has one, two or
 * three heights, and by those alone a paler one was as strong as the strongest or half of itself. (A name that grew paler towards the rim under a slow drag did so in four steps: found before the release of Sun 27 Dec 2026.)
 * `under`: another ink that is laid first wherever this one is, { rgb, own, ground, dark, by }, as the dark edge of a line that goes farther than it is wide: `dark(share)` says for how long it is there, under this one too, where this one is for a share of the time, and `by` what tells it from others.
 */
export function heightsOf(rgb, own, ground, n, top, stands, under = null) {
  const near = top < 1 ? Math.round(60 * Math.log(top)) : 0, key = `${rgb}|${own}|${ground}|${n}|${near}|${stands}${under ? `|${under.rgb}|${under.own}|${under.ground}|${under.by}` : ''}`;
  let all = looks.get(key);
  if (all) return all;
  // (by their numbers: the m-th shows a share (m / n) ** 1.6 of the longest, and is where a thing was for longer than half-way from the one below it)
  const most = Math.exp(near / 60), whole = stands.map((t) => n * (t / most) ** 0.625), at = [...Array.from({ length: n }, (_, m) => m + 0.85).filter((m) => whole.every((w) => Math.abs(m - w) >= 0.5)), ...whole].sort((a, b) => a - b);
  let over = [0, 0, 0, 0], was = -0.15;                            // (what is laid already, and up to which number)
  all = [];
  for (const m of at) {
    const share = most * (m / n) ** 1.6, is = laidFor(rgb, own, ground, share);
    // (so much of it as, with what this one lets through, makes up its time)
    if (under) laidFor(under.rgb, under.own, under.ground, clamp((under.dark(share) - own * share) / (1 - own * share || 1), 0, 1)).forEach((x, i) => { is[i] += (1 - is[3]) * x; });
    const f = Math.min(1, (is[3] - over[3]) / (1 - over[3]));
    all.push({ e: most * (Math.max(0.1 * m, Math.min(was + 0.5, (was + m) / 2)) / n) ** 1.6, f, style: f > 0 ? styleOver(is, over, f) : '' });
    over = is; was = m;
  }
  // (a pixel that an edge covers a part `c` of has more than that part of the ink, once every height has been laid there)
  const inked = (c) => 1 - all.reduce((left, { f }) => left * (1 - Math.max(0, f) * c), 1);
  all.hair = Math.max(0, [1, 3, 5, 7].reduce((sum, i) => sum + inked(i / 8) / (inked(1) || 1), 0) / 4 - 0.5);
  if (looks.size > 600) looks.clear();
  looks.set(key, all);
  return all;
}
/** The channel of a colour that is furthest from the ground: by that one it is told how much a paler thing shows. */
const mainOf = (rgb, ground) => rgb.reduce((m, c) => (Math.abs(c - ground) > Math.abs(m - ground) ? c : m), ground);
/** How much longer a thing that is so strong, `alpha`, has to be there than one at the ink's own strength, to show as much. */
export function longerFor({ rgb, own }, ground, alpha) {
  const main = mainOf(rgb, ground), light = (a) => lightIn(ground + a * (main - ground)) - lightIn(ground);
  return light(own) / light(own * alpha) || 1 / alpha;
}
/** How strong a thing is laid, a part of its ink's own strength, that is there for a `share` of the time and is so strong, `alpha`, as it stands. */
export function forShare({ rgb, own }, ground, alpha, share) {
  const all = own * (mainOf(rgb, ground) - ground), G = lightIn(ground);
  return all ? (lightOut(G + share * (lightIn(ground + alpha * all) - G)) - ground) / all : alpha * share;
}
/**
 * Things of one colour, [{ places, round, rows, arc, rim, alpha, far, size }…], at every height of their smears, one height over another. (`round`, `rows`, `arc`: outline; `rim`: it goes with the chart, and with no point of the picture; `far`: how far each went at
 * the most, `size`: how large it is, px.) → was anything laid?
 *   dark     their dark edges are meant; else the yellow
 *   rgb      the colour, and `own`: how strong it is itself
 *   ground   how light the picture under it is, a stored value. What a height shows is what the average of light is over such a gray: a
 *            canvas mixes the stored values, by which a tenth of the light over black shows as a hundredth of it, and over white as twice as much
 *   soft     the soft end of the exposure
 * A thing that is paler is one that was there for a shorter time: the same heights do for all of them.
 */
export function fillSmears(ctx, things, { dark, rgb, own, ground, soft, dpr }) {
  const main = mainOf(rgb, ground), G = lightIn(ground), light = (a) => lightIn(ground + a * (main - ground)) - G;
  const most = dark && own * Math.abs(main - ground) < SEEN_EDGE ? MOST_OF_EDGES : MOST_HEIGHTS, few = (n, least = LEAST_HEIGHTS) => Math.max(least, Math.min(most, Math.floor(n))), sets = [[], [], []];
  for (const t of things) sets[t.far < SLOW_PX ? 0 : t.size < SMALL_PX ? 1 : 2].push(t);
  const corners = sets.map((list) => 1.4 * list.reduce((n, t) => n + t.places.length, 0)), large = few(CORNERS / corners[2]);
  const many = [Math.min(SLOW_HEIGHTS, few(CORNERS / corners[0], 3)), few((CORNERS - corners[2] * large) / corners[1]), large];
  let any = false;
  for (let i = 0; i < 3; i++) if (sets[i].length) {
    // (by strength: k, how much longer a thing so pale has to be there to show as much; `stands`: one of them has a place that it never left. `top`: the longest that any place is covered; `px`: how far it is, at the most, from where a thing begins to show to where it shows most)
    const by = new Map();
    let top = 0, px = 0;
    for (const t of sets[i]) {
      let g = by.get(t.alpha), wide = 0;
      if (!g) by.set(t.alpha, (g = { k: longerFor({ rgb, own }, ground, t.alpha), all: [], stands: false }));
      g.all.push(t);
      for (const c of t.places) { const h = dark ? c.H : c.h, is = covered(soft, (2 * h) / Math.max(1e-9, Math.abs(c.go))); wide = Math.max(wide, 2 * h); top = Math.max(top, is / g.k); g.stands ||= is > 0.99; }
      px = Math.max(px, Math.min(wide, t.far) + (soft / (1 + soft)) * t.far);
    }
    if (!(top > 0)) continue;
    // (no more heights than that has px, or pixels where it has few: what hardly goes is laid once, as the pen lays it; nor steps of light that an eye tells apart)
    // (nor, of a ring and of a rim, steps that a canvas of 255 has not: a height that shows less than one of those shows nothing, or takes from the page and gives nothing for it. Of the rim of a picture that a hand zooms fast all were such, since it
    // is as faint all round: until Wed 30 Dec 2026 it was gone on his laptop in a zoom of more than a seventh a picture by night and a fourteenth by day, and came back at once as the hand held still)
    const count = i === 1 ? sets[i].length : 0, steps = sets[i].every((t) => t.arc || t.rim) ? Math.max(2, Math.ceil(255 * Math.abs(lightOut(G + top * light(own)) - ground))) : MOST_HEIGHTS;
    const n = Math.min(many[i], count > 3 * MANY ? MOST_OF_DASHES : count > MANY ? MOST_OF_MANY : MOST_HEIGHTS, 3 + Math.ceil(px), 1 + Math.ceil(dpr * px), 3 + Math.ceil(40 * own * Math.abs(main - ground)), steps);
    const heights = heightsOf(rgb, own, ground, n, top, [...by.values()].filter((g) => g.stands).map((g) => 1 / g.k));
    for (const { e, f, style } of heights) {
      let here = false;
      ctx.beginPath();
      for (const { k, all } of by.values()) {
        if (e * k > 0.995) continue;
        const height = heightAt(soft, e * k);
        for (const t of all) here = outline(ctx, t, dark, height, heights.hair, dpr) || here;
      }
      if (here && f > 0) { ctx.fillStyle = style; ctx.globalAlpha = f; ctx.fill(); any = true; }
    }
  }
  ctx.globalAlpha = 1;
  return any;
}

/** The outline of a small thing, a convex row of points, with an edge `by` px wide round it (drawn round corners, as at rest: no corner goes far out). `fine`: every corner of it is as round as the pen makes it. */
function widened(poly, by, fine = false) {
  const n = poly.length, turned = poly.reduce((a, [x, y], i) => { const q = poly[(i + 1) % n]; return a + x * q[1] - y * q[0]; }, 0) > 0 ? 1 : -1;
  const out = poly.map((p, i) => { const q = poly[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(turned * (q[1] - p[1])) / l, (-turned * (q[0] - p[0])) / l]; });
  if (fine && by > 0) return poly.flatMap(([x, y], i) => {
    const a = out[(i + n - 1) % n], b = out[i], turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]), m = Math.max(1, Math.ceil(Math.abs(turn) / 0.8));
    return Array.from({ length: m + 1 }, (_, j) => { const c = by * Math.cos((turn * j) / m), s = by * Math.sin((turn * j) / m); return [x + c * a[0] - s * a[1], y + c * a[1] + s * a[0]]; });
  });
  return poly.map(([x, y], i) => {
    const a = out[(i + n - 1) % n], b = out[i], ux = a[0] + b[0], uy = a[1] + b[1], k = Math.min(1.3 / (Math.hypot(ux, uy) || 1), 1 / Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]));
    return [x + by * k * ux, y + by * k * uy];
  });
}

// A small thing is told in the frame of its own way: a point of it is [row, along], how far beside the way it is and how far along it, px.
/** A row is looked at so far to either side of it, px: where an edge runs along the way the thing begins, ends or grows wider all at once. */
const SIDE = 0.015;
/** How much of the polygons lies in the row, and where the middle of that is along the way: [px, px]. */
function inRow(polys, row) {
  const cuts = [];
  for (const poly of polys) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, p = poly[poly.length - 1]; i < poly.length; p = poly[i++]) {
      const q = poly[i], t = (row - p[0]) / (q[0] - p[0]);
      if (t > -1e-3 && t < 1.001) { const y = lerp(p[1], q[1], t); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    }
    if (hi > lo) cuts.push([lo, hi]);
  }
  let long = 0, sum = 0, end = -Infinity;
  for (const [lo, hi] of cuts.sort((a, b) => a[0] - b[0])) { const from = Math.max(lo, end); if (hi > from) { long += hi - from; sum += (hi - from) * (hi + from) * 0.5; end = hi; } }
  return [long, long > 0 ? sum / long : 0];
}
/**
 * The rows that the polygons are looked at in, in order: those of their corners (`step` 0), or where they have more, `most` even ones, `step` px apart. Two corners are two rows, however
 * near they are: taken for one, at which there was next to nothing of the thing yet, a triangle with an edge almost along its way was gone for as long as it moved.
 */
function rowsOf(polys, most) {
  const all = [...new Set(polys.flatMap((poly) => poly.map(([row]) => Math.round(50 * row) / 50)))].sort((a, b) => a - b), step = (all[all.length - 1] - all[0]) / (most - 1);
  return all.length <= most ? { rows: all, step: 0 } : { rows: Array.from({ length: most }, (_, i) => all[0] + i * step), step };
}
/** The average of what is about an even row: a thin tail that runs along the way may lie between two of them. */
function about(polys, row, step, from, to) {
  const lines = Math.min(4, Math.ceil(step));
  let long = 0, sum = 0, n = 0;
  for (let i = 0; i < lines; i++) {
    const at = row + ((i + 0.5) / lines - 0.5) * step;
    if (at < from - 1e-6 || at > to + 1e-6) continue;
    const [here, mid] = inRow(polys, clamp(at, from + SIDE, to - SIDE));
    long += here; sum += here * mid; n++;
  }
  return [long / n, long > 0 ? sum / long : 0];
}
/**
 * A small thing that keeps its shape, as things to lay: { cores, edges }. `polys`: the convex pieces of it as it stands, each a row of points; `edge`:
 * how wide its dark edge is, both sides together; `d`: its ways back; `most`: in how many rows beside its way it is looked at, at the most, and `each`: every piece of it, where it goes less far than it is large.
 */
export function smearOf(polys, edge, d, alpha, most = 11, each = 8) {
  const [far, mx, my] = wayOf(d), own = polys.map((p) => p.map(([x, y]) => [x * my - y * mx, x * mx + y * my])), round = own.map((p) => widened(p, edge / 2, far < SLOW_PX && most > 6));
  const [from, to] = rowsOf(round, 2).rows, along = round.flatMap((p) => p.map((v) => v[1])), size = Math.max(to - from, Math.max(...along) - Math.min(...along));
  const place = (row, mid, h, H) => ({ x: row * my + mid * mx, y: -row * mx + mid * my, nx: mx, ny: my, go: far, h, q: partOf(h, far), H, Q: partOf(H, far), d });
  const thing = (places) => ({ places, rows: true, alpha, far, size: 4 * size });
  // (it goes further than it is large: a place beside its way is covered for as long as there is of it there, whatever its shape)
  if (far > size) {
    const { rows, step } = rowsOf(own, most), first = rows[0], last = rows[rows.length - 1], places = [], none = [0, 0];
    // (just before its first row and just after its last one there is nothing of a thing with no edge, and the place would be nowhere: until Sat 26 Dec 2026 such a one had a needle to the canvas's own corner)
    const lay = (row, [core, mid], [all, middle]) => { if (core > 0 || all > 0) places.push(place(row, core > 0 ? mid : middle, core / 2, Math.max(0, all - core) / 2)); };
    lay(from, none, inRow(round, from + SIDE));
    for (const row of rows) {
      // (before the row and after it)
      const at = (list, side) => (step ? about(list, row, step, first, last) : inRow(list, row + side)), a = row === first ? none : at(own, -SIDE), b = row === last ? none : at(own, SIDE);
      if (Math.abs(a[0] - b[0]) > 1) { lay(row, a, inRow(round, row - SIDE)); lay(row, b, inRow(round, row + SIDE)); } else lay(row, a[0] > b[0] ? a : b, at(round, 0));
    }
    lay(to, none, inRow(round, to - SIDE));
    const one = thing(places);
    return { cores: [one], edges: [one] };
  }
  const pieces = (list) => list.map((p) => {
    const { rows } = rowsOf([p], p.length > FEW_CORNERS ? each : Math.max(each, p.length)), last = rows.length - 1;
    return thing(rows.map((row, i) => { const [long, mid] = inRow([p], row + (i === 0 ? SIDE : i === last ? -SIDE : 0)); return place(row, mid, long / 2, long / 2); }));
  });
  return { cores: pieces(own), edges: pieces(round) };
}

const inks = new Map();
/** laidFor at every 255th of the exposure, four numbers each. (A picture has the same few inks as the one before: they are kept.) */
function inkOver({ rgb, own = 1, ground }) {
  const key = `${rgb}|${own}|${ground}`;
  let all = inks.get(key);
  if (!all) {
    if (inks.size > 100) inks.clear();
    inks.set(key, (all = new Float32Array(1024)));
    for (let i = 0; i < 256; i++) all.set(laidFor(rgb, own, ground, i / 255), 4 * i);
  }
  return all;
}

/** A speck is laid as three strokes, one over another: of the places that it covered for more than these parts of the longest that it covered any. */
const SPECK_PARTS = [1 / 6, 1 / 2, 5 / 6];
const strokes = new Map();
/** The strokes of a dot 2^(q/2) times as large as its way is long: [{ wide, from, shows }…], how wide each is, in parts of the dot; how far along the way it begins, in parts of that, and ends as far before its end; and for how much of the exposure it shows the dot. */
function strokesOf(soft, q) {
  const key = 100 * Math.round(16 * soft) + q;
  let all = strokes.get(key);
  if (!all) {
    const o = 2 ** (q / 2), most = covered(soft, o), v = STEPS * Math.sqrt(o / (1 + o)), i = Math.min(STEPS - 1, Math.floor(v));
    strokes.set(key, (all = SPECK_PARTS.map((part, k) => {
      const { from, at } = heightAt(soft, part * most), wide = Math.sqrt(Math.max(0, 1 - ((from * from) / (1 - from * from) / o) ** 2));
      return { wide, from: Math.min(0.49, 0.5 - lerp(at[i], at[i + 1], v - i) - ((1 - wide) * o) / 2), shows: (most * (k + 1)) / 3 };
    })));
  }
  return all;
}
/**
 * Specks, by the hundred and side by side: [{ x, y, r, dx, dy, alpha }…], dots of the radius r with their way back, (dx, dy), px; `more`: how much larger each is than its r tells, and `rim`: that is all that is seen of it, for
 * the dot itself is laid over it in another ink. They are as soft at their sides and their ends as a smear is,
 * and none takes an outline of its own. (One stroke of one strength for each, as it was on the first evening, was a pill with a hard edge.)
 */
export function laySpecks(ctx, list, more, soft, ink, rim = false) {
  const table = inkOver(ink), by = new Map();
  for (const { x, y, r, dx: ox, dy: oy, alpha } of list) {
    // (one that stands goes a hair, for a pen draws nothing of a line that has no length)
    // (those of one sixteenth of the strength are laid as one, as strong as the first of them: what comes in by sixteenths, as the cusps' dots do at the rim, is as strong here as where it stands. Until Thu 31 Dec 2026 they went by tenths: a dot at a sixteenth was laid at two of them wherever such a one
    // stood before it in the list, and went from the one to the other as that came or went)
    const [dx, dy] = Math.hypot(ox, oy) > 0.2 ? [ox, oy] : [0.2, 0], R = Math.max(1, Math.round(2 * (r + more))) / 2, q = clamp(Math.round(2 * Math.log2((2 * R) / Math.hypot(dx, dy))), -12, 6), key = `${R}|${q}|${Math.round(16 * alpha)}`;
    // (where the dot goes further than it is large, its rim was there for as much less of the time as it is less than all of it)
    if (!by.has(key)) by.set(key, { R, alpha, all: strokesOf(soft, q).map((t) => ({ ...t, shows: t.shows * (rim ? 1 - Math.min(1, 2 ** (-q / 2)) * (r / (r + more)) ** 2 : 1), path: new Path2D() })) });
    for (const { from: t, path } of by.get(key).all) { path.moveTo(x + t * dx, y + t * dy); path.lineTo(x + (1 - t) * dx, y + (1 - t) * dy); }
  }
  const cap = ctx.lineCap;
  ctx.lineCap = 'round';
  for (const { R, alpha, all } of by.values()) {
    let over = [0, 0, 0, 0];
    for (const { wide, shows, path } of all) {
      const i = 4 * Math.max(1, Math.round(255 * shows)), is = [0, 1, 2, 3].map((j) => alpha * table[i + j]), f = (is[3] - over[3]) / (1 - over[3]);
      if (!(f > 0)) continue;
      ctx.strokeStyle = styleOver(is, over, f); ctx.globalAlpha = Math.min(1, f); ctx.lineWidth = 2 * R * wide; ctx.stroke(path);
      over = is;
    }
  }
  ctx.globalAlpha = 1; ctx.lineCap = cap;
}

/** A bar, a dash of a line, as smearOf has a small thing of any shape: `long` px to either side of (x, y) along the unit vector (tx, ty), and `half` px to either side of that. `round`: with the round ends that such a pen gives it; `fine`: and they are drawn, where it goes slowly. */
export function smearOfBar(x, y, tx, ty, long, half, d, alpha, round = false, fine = round) {
  const [far, mx, my] = wayOf(d), place = (row, mid, h) => ({ x: x + row * my + mid * mx, y: y - row * mx + mid * my, nx: mx, ny: my, go: far, h, q: partOf(h, far), H: h, Q: partOf(h, far), d });
  // (how the bar lies to its way: along it and across it)
  const u = tx * mx + ty * my, v = tx * my - ty * mx;
  if (round && fine && far < SLOW_PX) {
    // (how far along the way a row of it reaches: by the round of either end, or by the side between them. The other way it reaches as far as the row opposite does this way)
    const reach = (row) => {
      let to = -Infinity;
      for (const s of [long, -long]) { const off = row - s * v; if (Math.abs(off) < half) to = Math.max(to, s * u + Math.sqrt(half * half - off * off)); }
      const s = Math.abs(v) > 1e-6 ? (row + Math.sign(v) * u * half) / v : Infinity;
      return Math.abs(s) < long ? Math.max(to, s * u + Math.abs(v) * half) : to;
    };
    // (it is looked at in the rows of five places round each end, 45 degrees apart, from where its one side goes over into the round to where its other side does)
    const across = Math.abs(v), along = Math.abs(u), rows = [along, Math.SQRT1_2 * (across + along), across, Math.SQRT1_2 * (across - along), -along].flatMap((k) => { const row = long * across + 0.9999 * k * half; return [row, -row]; }).sort((p, q) => p - q);
    return { places: rows.map((row) => { const to = reach(row), from = -reach(-row); return place(row, (to + from) / 2, (to - from) / 2); }), rows: true, alpha, far, size: 8 * long };
  }
  // (of a faster one, or one of hundreds, nobody sees what they are like: a round end has as much in it as a straight one four tenths of the width further on)
  if (round) long += 0.8 * half;
  // (it is as long along the way from its second row to its third, and has nothing before its first and after its last)
  const a = long * Math.abs(v), b = half * Math.abs(u), slope = a > b ? u / v : -v / (u || 1), end = long * u * Math.sign(v || 1) - half * v * Math.sign(u || 1);
  const most = Math.min(long / Math.max(1e-9, Math.abs(u)), half / Math.max(1e-9, Math.abs(v))), row = Math.abs(a - b);
  return { places: [place(-a - b, -end, 0), place(-row, -row * slope, most), place(row, row * slope, most), place(a + b, end, 0)], rows: true, alpha, far, size: 8 * long };
}

/** A dot of the radius r about (x, y) as smearOf has a small thing of any shape. `hole`: it is a ring, with nothing within so many px of its middle, and goes further than it is large. */
export function smearOfDot(x, y, r, edge, d, alpha, hole = 0) {
  const [far, mx, my] = wayOf(d), R = r + edge / 2, n = hole ? 13 : R > 3 ? 9 : 7;
  const half = (r, row) => Math.sqrt(Math.max(0, r * r - row * row)), place = (row, h, H) => ({ x: x + row * my, y: y - row * mx, nx: mx, ny: my, go: far, h, q: partOf(h, far), H, Q: partOf(H, far), d });
  const thing = (all, of) => ({ places: Array.from({ length: n }, (_, i) => { const row = -all * Math.cos((Math.PI * i) / (n - 1)); return place(row, ...of(row)); }), rows: true, alpha, far, size: 8 * R });
  // (where it goes further than it is large the dark is seen of its edge alone, beside the dot)
  if (far > 2 * R) { const one = thing(R, (row) => { const h = half(r, row); return [h - (hole ? half(hole, row) : 0), half(R, row) - h]; }); return { cores: [one], edges: [one] }; }
  const own = (all) => [thing(all, (row) => [half(all, row), half(all, row)])];
  return { cores: own(r), edges: edge > 0 ? own(R) : [] };
}

// ---- a word
// Its letters are read once, how much of their light each pixel has as the pen draws them at rest, and spread along the way: where that is short pixel by pixel, else by running sums, the average over the step and once more over the soft
// end behind it (exposure.js). The word laid at moments of its way, one over another, was tried first (Sat 26 Dec 2026): a hair apart they are a comb of its strokes on a screen of two pixels to the px, and there have to be sixteen of them
// at 12 px a picture.
// A word is the one thing here that is read, and beside the pen's own any other drawing of it is seen: it goes from the one to the other as a hand sets out. So it is the pen's to the pixel where it has no way: written in its own ink (a
// browser makes the edges of a light letter heavier than a dark one's), set where a browser sets it (to a whole pixel up and down, the nearest in Chrome and the one below in WebKit, and to a quarter of one along), and by the light that an
// edge half covered has on the screen, a third of the letter's and not half. Spread by how much of a pixel is covered the names of 3333 had a twelfth more light in motion than at rest, and were bolder.

/** A word that goes further than this, px, nobody reads: it is spread at one pixel to the px. */
const WORD_FAR = 24;
/** One that goes no further than this, pixels, is spread pixel by pixel. */
const WORD_NEAR = 12;
/** So much of the canvas is read for a word, up and down, px; and so many words are kept. */
const WORD_ROOM = 18, MOST_WORDS = 400;
const words = new Map(), feet = new Map();
let read = null, sheet = null;
const canvasOf = (w, h) => { const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); g.canvas.width = w; g.canvas.height = h; return g; };
/** How far under the middle of a word the pen has the foot of its letters, px. */
function footOf(font) {
  let under = feet.get(font);
  if (under !== undefined) return under;
  const g = (read ||= canvasOf(1, 1)), above = (line) => { g.textBaseline = line; return g.measureText('0').fontBoundingBoxAscent; };
  g.font = font;
  feet.set(font, (under = above('alphabetic') - above('middle') || 0));
  return under;
}
let below = null;
/** Does this browser set a letter whose foot is asked for between two rows of pixels on the lower one (WebKit), and not on the nearer (Chrome)? It is asked once, of a letter that it draws. */
function setsBelow() {
  if (below !== null) return below;
  const g = (read ||= canvasOf(1, 1)), drawn = (y) => { g.canvas.width = 16; g.canvas.height = 24; g.setTransform(1, 0, 0, 1, 2, 0); g.font = '16px sans-serif'; g.textBaseline = 'alphabetic'; g.fillText('H', 0, y); return g.getImageData(0, 0, 16, 24).data.join(); };
  return (below = drawn(18.25) === drawn(19));
}
/**
 * The word as a canvas of `k` pixels to the px draws it in the ink `color` on a plate so light, `ground`, `quarter` quarters of a pixel to the right of a whole one: { w, h, a (of each pixel, how much of the letters' light it has),
 * x, y (the pixel that its middle is at, and that its letters stand on) }.
 */
function lettersOf(text, font, wide, k, { color, rgb }, ground, quarter) {
  const key = `${k}|${quarter}|${ground}|${color}|${font}|${text}`, kept = words.get(key);
  if (kept) return kept;
  const g = (read ||= canvasOf(1, 1)), w = 2 * Math.ceil((wide * k) / 2) + 4, room = Math.ceil(WORD_ROOM * k), foot = Math.round(room / 2 + k * footOf(font));
  g.canvas.width = w; g.canvas.height = room;
  g.setTransform(k, 0, 0, k, w / 2, foot);
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = color;
  g.fillText(text, quarter / (4 * k), 0);
  const px = g.getImageData(0, 0, w, room).data, any = (j) => { for (let i = 0; i < w; i++) if (px[4 * (j * w + i) + 3]) return true; return false; };
  let top = 0, end = room;
  while (top < end - 1 && !any(top)) top++;
  while (end > top + 1 && !any(end - 1)) end--;
  // (by the channel that is furthest from the plate's, as everywhere here)
  const main = mainOf(rgb, ground), G = lightIn(ground), all = lightIn(main) - G, lit = Float32Array.from({ length: 256 }, (_, i) => (Math.abs(main - ground) > 0.05 ? (lightIn(ground + (i / 255) * (main - ground)) - G) / all : i / 255));
  const word = { w, h: end - top, a: Float32Array.from({ length: w * (end - top) }, (_, i) => lit[px[4 * (i + top * w) + 3]]), x: w / 2, y: foot - top };
  if (words.size >= MOST_WORDS) words.clear();
  words.set(key, word);
  return word;
}
/** `spread` of a short way: how much of the exposure the word stood so many whole pixels aside, and its picture laid there for so much of it. */
function spreadNear(word, x, y, dx, dy, soft) {
  const i0 = Math.floor(Math.min(0, dx)), j0 = Math.floor(Math.min(0, dy)), across = Math.ceil(Math.abs(dx)) + 2, down = Math.ceil(Math.abs(dy)) + 2, stood = new Float64Array(across * down), n = 1 + Math.ceil(3 * Math.hypot(dx, dy));
  for (let m = 0, was = 0; m < n; m++) {
    const is = exposureShare(((m + 1) / n) * (1 + soft), soft), share = is - was, u = (m + 0.5) / n, px = u * dx - i0, py = u * dy - j0, i = Math.floor(px), j = Math.floor(py), f = px - i, g = py - j, at = j * across + i;
    stood[at] += share * (1 - f) * (1 - g); stood[at + 1] += share * f * (1 - g); stood[at + across] += share * (1 - f) * g; stood[at + across + 1] += share * f * g;
    was = is;
  }
  const w = word.w + across - 1, h = word.h + down - 1, a = new Float32Array(w * h);
  for (let q = 0; q < stood.length; q++) {
    const share = stood[q], from = Math.floor(q / across) * w + (q % across);
    if (share > 1e-4) for (let j = 0, at = 0; j < word.h; j++) for (let to = from + j * w, end = to + word.w; to < end; to++, at++) a[to] += share * word.a[at];
  }
  return { left: x + i0, top: y + j0, w, h, a };
}
/**
 * The word spread over the way (dx, dy), pixels, whose last part is a soft end `soft`, from where its own corner stands at the pixel (x, y): { left, top, w, h, a }, a picture of whole pixels.
 * It is told along lines that go the way it goes, `m` pixels aside for each one on, and read off the two lines that a pixel lies between.
 */
function spread(word, x, y, dx, dy, soft) {
  if (Math.hypot(dx, dy) <= WORD_NEAR) return spreadNear(word, x, y, dx, dy, soft);
  const flat = Math.abs(dx) >= Math.abs(dy), go = flat ? dx : dy, m = (flat ? dy : dx) / go, far = Math.abs(go), [n, rows, on, beside] = flat ? [word.w, word.h, 1, word.w] : [word.h, word.w, word.w, 1];
  // (`tail`: the soft end. Both in whole pixels, one at the least: what is summed up to one pixel is asked for at three others as well)
  const step = Math.max(1, Math.round(far / (1 + soft))), tail = Math.max(1, Math.round((far * soft) / (1 + soft))), both = step + tail, [ax, ay] = flat ? [x, y] : [y, x], ahead = (go < 0 ? far : 0) + (tail - far + step) / 2;
  const i0 = Math.floor(ax + Math.min(0, go)) - 1, ni = Math.ceil(ax + n + Math.max(0, go)) + 1 - i0, j0 = Math.floor(ay + Math.min(0, m * go)) - 1, nj = Math.ceil(ay + rows + Math.max(0, m * go)) + 1 - j0;
  const first = -Math.max(0, m * n) - 1, lines = Math.ceil(rows + Math.abs(m) * n) + 4, along = new Float32Array(lines * ni), sums = new Float32Array(ni + both), once = new Float32Array(n + 1), twice = new Float32Array(n + 1);
  // (the sum of the sum up to u)
  const upTo = (u) => { if (u <= 0) return 0; if (u >= n) return twice[n] + once[n] * (u - n); const i = Math.floor(u), t = u - i; return twice[i] + t * (once[i] + 0.5 * t * (once[i + 1] - once[i])); };
  for (let k = 0; k < lines; k++) {
    for (let u = 0; u < n; u++) {
      const v = first + k + m * (u + 0.5) - 0.5, j = Math.floor(v), f = v - j, at = u * on;
      const c = (j >= 0 && j < rows ? (1 - f) * word.a[at + j * beside] : 0) + (j >= -1 && j < rows - 1 ? f * word.a[at + (j + 1) * beside] : 0);
      twice[u + 1] = twice[u] + once[u] + c / 2; once[u + 1] = once[u] + c;
    }
    if (!(once[n] > 0)) continue;
    for (let i = 0, u = i0 + 0.5 - ax + ahead - both; i < ni + both; i++, u++) sums[i] = upTo(u);
    for (let i = 0; i < ni; i++) along[k * ni + i] = (sums[i + both] - sums[i + step] - sums[i + tail] + sums[i]) / (step * tail);
  }
  const [w, h] = flat ? [ni, nj] : [nj, ni], a = new Float32Array(w * h);
  for (let i = 0; i < ni; i++) {
    const r = j0 + 0.5 - ay - m * (i0 + i + 0.5 - ax) - first;
    for (let j = Math.max(0, Math.ceil(-r)); j < nj && r + j < lines - 1; j++) { const k = Math.floor(r + j), f = r + j - k, q = k * ni + i; a[flat ? j * w + i : i * w + j] = (1 - f) * along[q] + f * along[q + ni]; }
  }
  return { left: flat ? i0 : j0, top: flat ? j0 : i0, w, h, a };
}
/** So wide is the canvas that the words of a picture are laid from, pixels. It is as high as they need, and stays so: to make it anew for each word took longer than all the rest. `shades`: what a pixel is that a word covered for so many 255ths of the exposure. */
const SHEET_WIDE = 512, shades = new Uint32Array(256);
/**
 * Words that go with the plates they stand on, [{ word: { text, x, y, wide, color, font }, rgb, d, alpha }…]: about the place (x, y) and `wide` px wide, in their colour (`rgb`: the same, from 0 to 1), back along the ways `d`.
 * `ground`: how light the plates are. All of them are written on one small canvas at once, and laid from there.
 */
export function laySmearedWords(ctx, list, { ground, soft, dpr }) {
  const laid = [];
  let x0 = 0, y0 = 0, high = 0;
  for (const { word: { text, x, y, wide, color, font }, rgb, d, alpha } of list) {
    const k = farOf(d) > WORD_FAR ? 1 : dpr, quarters = Math.round(4 * k * x), quarter = ((quarters % 4) + 4) % 4, word = lettersOf(text, font, wide, k, { color, rgb }, ground, quarter);
    const foot = k * (y + footOf(font)), row = setsBelow() ? Math.ceil(foot - 1e-3) : Math.round(foot), is = spread(word, (quarters - quarter) / 4 - word.x, row - word.y, k * d[d.length - 2], k * d[d.length - 1], soft);
    if (is.w >= SHEET_WIDE) continue;
    if (x0 + is.w >= SHEET_WIDE) { x0 = 0; y0 += high; high = 0; }
    laid.push({ ...is, k, rgb, alpha, at: [x0, y0] });
    // (an empty row and an empty column part them: a canvas that lays one larger than it is looks a pixel beyond it, and there was a line of the next one under a fast name)
    x0 += is.w + 1; high = Math.max(high, is.h + 1);
  }
  const tall = y0 + high;
  if (!tall) return;
  if (!sheet || sheet.g.canvas.height < tall) { const g = canvasOf(SHEET_WIDE, 64 * Math.ceil(tall / 64)); const image = g.createImageData(SHEET_WIDE, g.canvas.height); sheet = { g, image, pixels: new Uint32Array(image.data.buffer) }; }
  const { g, image, pixels } = sheet;
  pixels.fill(0, 0, SHEET_WIDE * tall);
  for (const { w, h, a, rgb, alpha, at: [ax, ay] } of laid) {
    // (a pixel is its four bytes, red first: as one number the strength comes first)
    const table = inkOver({ rgb, ground }), byte = (x) => Math.min(255, (255 * x + 0.5) | 0);
    for (let i = 1; i < 256; i++) { const own = table[4 * i + 3] || 1; shades[i] = (byte(alpha * own) << 24) | (byte(table[4 * i + 2] / own) << 16) | (byte(table[4 * i + 1] / own) << 8) | byte(table[4 * i] / own); }
    for (let j = 0, i = 0; j < h; j++) for (let q = (ay + j) * SHEET_WIDE + ax, e = q + w; q < e; q++, i++) pixels[q] = shades[byte(a[i])];
  }
  g.putImageData(image, 0, 0, 0, 0, SHEET_WIDE, tall);
  for (const { left, top, w, h, k, at: [ax, ay] } of laid) ctx.drawImage(g.canvas, ax, ay, w, h, left / k, top / k, w / k, h / k);
}
