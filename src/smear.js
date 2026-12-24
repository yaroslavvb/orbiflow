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
 *  further than SLOW_PX has its heights within that, and needs few; and where there are many things those no larger than SMALL_PX have the least. */
const CORNERS = 11000, MOST_HEIGHTS = 24, MOST_OF_EDGES = 8, LEAST_HEIGHTS = 4, SLOW_HEIGHTS = 5;
export const SLOW_PX = 5, SMALL_PX = 60;

/** For how much of the exposure the middle of a smear is covered by a thing `o` times as wide as its way is long. */
const covered = (soft, o) => (o >= 1 ? 1 : 2 * exposureShare((0.5 + o / 2) * (1 + soft), soft) - 1);
/** Steps of the tables below, over v = √(w / (w + d)): how much of its smear a thing takes itself (1: it stands). */
const STEPS = 28;
/** That, as the tables are asked: h px to either side, `go` px gone. */
export const partOf = (h, go) => (h > 0 ? STEPS * Math.sqrt((2 * h) / (2 * h + Math.abs(go))) : 0);
const tables = new Map();
/**
 * The smear at the height `e`, a share of the exposure, for a soft end `soft` (exposure.js): { from, at }. `from`: from which v on there is a
 * place that is covered for so long. at[v STEPS]: how far the rear of the region of such places stands beyond the middle of the thing's way, and
 * its front before it, in parts of that way. At ½ it is all that the thing ever covered; at −½, of a thing that goes less far than it is wide,
 * what it covered all the time.
 */
function heightAt(soft, e) {
  const part = Math.round(16 * soft) / 16, near = Math.round(25 * Math.log(e)), key = 1000 * part - near / 1000;
  let t = tables.get(key);
  if (t) return t;
  const share = Math.min(0.995, Math.exp(near / 25)), upTo = (u) => exposureShare(u * (1 + part), part);
  // (o: how wide the thing is, in parts of its way)
  const wide = (v) => (v < 1 ? (v * v) / (1 - v * v) : 1e9), least = (f, a, b) => { for (let i = 0; i < 13; i++) { const c = (a + b) / 2; if (f(c)) b = c; else a = c; } return b; };
  const from = least((v) => covered(part, wide(v)) >= share, 1e-3, 1);
  const reach = (v) => { const o = wide(v); return least((g) => upTo(0.5 + g + o) - upTo(0.5 + g) < 0.9999 * share, -Math.min(0.5, o / 2), 0.5); };
  t = { from, at: Float64Array.from({ length: STEPS + 1 }, (_, i) => reach(Math.max(from, i / STEPS))) };
  tables.set(key, t);
  return t;
}

// A thing is laid by its places, one beside another from its one side to its other: a line's are along it, a mark's or an arrowhead's across its way.
//   x, y, nx, ny   where the place is, px, and the way across the thing there, a unit vector
//   go, d          how far it went that way back while the shutter was open, px; and its ways back, [dx, dy] at so many times evenly spaced
//   h, q; H, Q     how far the yellow reaches to either side of the place, px, and partOf that; the same of the dark edge round it
/** The place a part `t` of the way between two. */
export function between(a, b, t) {
  const c = {}, d = new Float64Array(a.d.length);
  for (const k in a) if (k !== 'd') c[k] = a[k] + t * (b[k] - a[k]);
  for (let i = 0; i < d.length; i++) d[i] = a.d[i] + t * (b.d[i] - a.d[i]);
  c.d = d;
  return c;
}

const rear = [];
/** The outline of a thing at one height of its smear, into the path. False: it is nowhere there for so long. `cap`: how far its ends reach beyond its last places. */
function outline(ctx, { places, cap }, dark, { from, at }, dpr) {
  const last = places.length - 1, P = places[0].d.length / 2, A = 2 * (1 - from * from), B = from * from;
  let begun = false, any = false, was = 0;
  const put = (c, q, out) => {
    // (many outlines, one hard on another, make an edge harder than one does: where the thing stands it is drawn in by a hair)
    const { go, nx, ny, d } = c, stands = 1 - 0.5 * dpr * Math.abs(go), all = dark ? c.H : c.h, h = stands > 0 ? Math.max(0, all - (0.2 / dpr) * stands) : all;
    const i = Math.min(STEPS - 1, Math.floor(q)), g = at[i] + (q - i) * (at[i + 1] - at[i]), mx = c.x + out * ny, my = c.y - out * nx;
    for (let side = -1; side < 2; side += 2) {
      const u = P * (side * (go || 1) < 0 ? 0.5 - g : 0.5 + g), j = Math.min(P - 1, Math.floor(u)), f = u - j, o = 2 * j;
      const x = mx + side * h * nx + (j ? (1 - f) * d[o - 2] : 0) + f * d[o], y = my + side * h * ny + (j ? (1 - f) * d[o - 1] : 0) + f * d[o + 1];
      if (side > 0) rear.push(x, y); else if (begun) ctx.lineTo(x, y); else { ctx.moveTo(x, y); begun = any = true; }
    }
  };
  const end = () => { for (let i = rear.length - 2; i >= 0; i -= 2) ctx.lineTo(rear[i], rear[i + 1]); if (begun) ctx.closePath(); rear.length = 0; begun = false; };
  for (let k = 0; k <= last; k++) {
    // (how much wider it is there than one that covers a place for just so long)
    const c = places[k], is = A * (dark ? c.H : c.h) - B * Math.abs(c.go);
    if (k && was < 0 !== is < 0) { put(between(places[k - 1], c, was / (was - is)), STEPS * from, 0); if (is < 0) end(); }
    if (is >= 0) put(c, dark ? c.Q : c.q, k === 0 ? -cap : k === last ? cap : 0);
    was = is;
  }
  end();
  return any;
}

/**
 * Things of one colour, [{ places, cap, alpha, far, size }…], at every height of their smears, one height over another. (`far`: how far each went at
 * the most, `size`: how large it is, px.) → was anything laid?
 *   dark     their dark edges are meant; else the yellow
 *   rgb      the colour, and `own`: how strong it is itself
 *   ground   how light the picture under it is, a stored value. What a height shows is what the average of light is over such a gray: a
 *            canvas mixes the stored values, by which a tenth of the light over black shows as a hundredth of it, and over white as twice as much
 *   soft     the soft end of the exposure
 * A thing that is paler is one that was there for a shorter time: the same heights do for all of them.
 */
export function fillSmears(ctx, things, { dark, rgb, own, ground, soft, dpr }) {
  const G = lightIn(ground), light = (c, a) => lightIn(ground + a * (c - ground)) - G, main = rgb.reduce((m, c) => (Math.abs(c - ground) > Math.abs(m - ground) ? c : m), ground);
  const most = dark ? MOST_OF_EDGES : MOST_HEIGHTS, few = (n, least = LEAST_HEIGHTS) => Math.max(least, Math.min(most, Math.floor(n))), sets = [[], [], []];
  for (const t of things) sets[t.far < SLOW_PX ? 0 : t.size < SMALL_PX ? 1 : 2].push(t);
  const corners = sets.map((list) => 1.4 * list.reduce((n, t) => n + t.places.length, 0)), large = few(CORNERS / corners[2]);
  const many = [Math.min(SLOW_HEIGHTS, few(CORNERS / corners[0], 3)), few((CORNERS - corners[2] * large) / corners[1]), large];
  let any = false;
  sets.forEach((list, i) => {
    // (by strength: k, how much longer a thing so pale has to be there to show as much)
    const n = many[i], by = new Map();
    for (const t of list) { if (!by.has(t.alpha)) by.set(t.alpha, { k: light(main, own) / light(main, own * t.alpha), all: [] }); by.get(t.alpha).all.push(t); }
    // (the heights go up to the longest that any place is covered, and stand so that each shows about as much more than the one below it)
    let top = 0;
    for (const { k, all } of by.values()) for (const t of all) for (const c of t.places) top = Math.max(top, covered(soft, (2 * (dark ? c.H : c.h)) / Math.max(1e-9, Math.abs(c.go))) / k);
    let over = [0, 0, 0, 0];                                       // (what is laid already: its colour times its strength, and that)
    for (let m = 0; m < n && top > 0; m++) {
      const e = top * ((m + 0.35) / n) ** 1.6, share = top * (m + 1 < n || top < 0.99 ? ((m + 0.85) / n) ** 1.6 : 1);
      let here = false;
      ctx.beginPath();
      for (const { k, all } of by.values()) {
        if (e * k > 0.995) continue;
        const height = heightAt(soft, e * k);
        for (const t of all) here = outline(ctx, t, dark, height, dpr) || here;
      }
      // (each channel for itself; as strong as the one that shows the most of it)
      const out = rgb.map((c) => lightOut(G + share * light(c, own))), a = own * Math.max(...out.map((x, j) => (Math.abs(rgb[j] - ground) > 0.05 ? (x - ground) / (own * (rgb[j] - ground)) : 0)));
      const is = [...out.map((x) => Math.max(0, x - (1 - a) * ground)), a], f = Math.min(1, (a - over[3]) / (1 - over[3]));
      if (here && f > 0) {
        ctx.fillStyle = `rgb(${rgb.map((_, j) => Math.round(255 * clamp((is[j] - (1 - f) * over[j]) / f, 0, 1)))})`;
        ctx.globalAlpha = f; ctx.fill(); any = true;
      }
      over = is;
    }
  });
  ctx.globalAlpha = 1;
  return any;
}

/** The outline of a small thing, a convex row of points, with an edge `by` px wide round it (drawn round corners, as at rest: no corner goes far out). */
function widened(poly, by) {
  const n = poly.length, turned = poly.reduce((a, [x, y], i) => { const q = poly[(i + 1) % n]; return a + x * q[1] - y * q[0]; }, 0) > 0 ? 1 : -1;
  const out = poly.map((p, i) => { const q = poly[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(turned * (q[1] - p[1])) / l, (-turned * (q[0] - p[0])) / l]; });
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
    const [here, mid] = inRow(polys, at);
    long += here; sum += here * mid; n++;
  }
  return [long / n, long > 0 ? sum / long : 0];
}
/**
 * A small thing that keeps its shape, as things to lay: { cores, edges }. `polys`: the convex pieces of it as it stands, each a row of points; `edge`:
 * how wide its dark edge is, both sides together; `d`: its ways back; `most`: in how many rows beside its way it is looked at, at the most.
 */
export function smearOf(polys, edge, d, alpha, most = 11) {
  let far = 0;
  for (let i = 0; i < d.length; i += 2) far += Math.hypot(d[i] - (i ? d[i - 2] : 0), d[i + 1] - (i ? d[i - 1] : 0));
  const l = Math.hypot(d[d.length - 2], d[d.length - 1]) || 1, mx = d[d.length - 2] / l, my = d[d.length - 1] / l;
  const own = polys.map((p) => p.map(([x, y]) => [x * my - y * mx, x * mx + y * my])), round = own.map((p) => widened(p, edge / 2));
  const [from, to] = rowsOf(round, 2).rows, along = round.flatMap((p) => p.map((v) => v[1])), size = Math.max(to - from, Math.max(...along) - Math.min(...along));
  const place = (row, mid, h, H) => ({ x: row * my + mid * mx, y: -row * mx + mid * my, nx: mx, ny: my, go: far, h, q: partOf(h, far), H, Q: partOf(H, far), d });
  const thing = (places) => ({ places, cap: 0, alpha, far, size: 4 * size });
  // (it goes further than it is large: a place beside its way is covered for as long as there is of it there, whatever its shape)
  if (far > size) {
    const { rows, step } = rowsOf(own, most), first = rows[0], last = rows[rows.length - 1], places = [], none = [0, 0];
    const lay = (row, [core, mid], [all, middle]) => places.push(place(row, core > 0 ? mid : middle, core / 2, Math.max(0, all - core) / 2));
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
  const each = (list) => list.map((p) => {
    const { rows } = rowsOf([p], 8), last = rows.length - 1;
    return thing(rows.map((row, i) => { const [long, mid] = inRow([p], row + (i === 0 ? SIDE : i === last ? -SIDE : 0)); return place(row, mid, long / 2, long / 2); }));
  });
  return { cores: each(own), edges: each(round) };
}
