// open-beyond.js — what an opening surface has beyond the waists of its open funnels. Pure: no DOM, no GL.
//
// The pattern ends at the waist. No copy of the tile lies beyond it, but for the bell that each one brings: a narrow band along the waist, in the plain colour of the side that is seen, as on the closed figure.
// From there out to the rim the Pattern has its ground, with a tint of the funnel's own colour (chain-gl-layers.js, drawFunnelTintLayer); and Plain has nothing.
//
// So the opening has to know where that is. Until Thu 24 Dec 2026 it did not. The pattern's own ground came out from under the last copies as a ring all round (printed-unfold.js, groundOf), and stood on 222f, of
// and fff as a hoop in the empty part of the disc; Plain filled all of the disc with the tile's sand at the end; the bells took the ground's colour while other copies still came from under them, which were
// seen in torn bits for it; and all funnels had one colour until the last picture. Now the bells keep their colour until all the copies have landed. Then what the Pattern has beyond the waists comes up over
// them, each funnel's own, and under Plain the bells go; and the ring is not there at any time.
//
//   waistsOf(model, home)       its waists, each once, in the frame that `home` carries to the pattern's home: [{ n, past }]. n: the line, on its side towards the funnel; a place p lies beyond where
//                               mdot(n, p) > past (what is all funnel has a strip along its waist, and there the pattern goes on so far: skin-print.js). [] where it has none
//   edgesPast(waists, edges, places)   the edges of a tile (open-edges.js, edgesOf), its stretches cut where they go over a waist: with `lying`, its border as it lies flat, in the place of `opening`, and `uv`, where
//                               the points of the two lists lie in the flat picture. Each list tells of each of its stretches whether it lies beyond a waist: past
//   beyondOf(waists, copies, mids)   all that lies beyond the waists of these copies of the tile, as one mesh of Poincaré's disc, { uv, tri }, round as it is seen from each of the places `mids`
//   funnelInks(model)           (cut, above) -> the colour of the funnel that the cut opens into, or null; above: on which side of its one waist, where the surface is a tube
//   beyondInk(ink, dark)        the Pattern's ground there, for a funnel of that colour

import { featuresOf } from './model.js';
import { ORIGIN, apply, inv, mdot, mul, neg, toOrigin, unitPt } from './hyp.js';
import { stripHeight } from './collars-h.js';
import { parseHexRgb } from './gl-math.js';
import { themeOf } from './marks.js';

/** So much of the funnel's colour lies on the ground, by night and by day: the Pattern's own. */
const TINT = { night: 0.16, day: 0.1 };
/** What lies beyond a waist that is farther than this from all the places it is looked at from is a hair along the rim. */
const FAR = Math.sinh(5.6);
/** A round line is drawn in stretches that turn by no more than this, of a turn's radians: a chord is then a tenth of a pixel from it, on a large screen. */
const STEP = 0.024;
/** A point that stands so near a waist stands on it. */
const HAIR = 1e-3;
/** Two lines are one where they are so near to one another, of their own length. */
const SAME = 1e-6;

export function waistsOf({ kind, st, geo }, home) {
  if (kind !== 'H' || !geo) return [];
  const back = inv(home);
  if (st.elementary) { const past = Math.sinh(stripHeight(st.cuts[1].len)); return [[0, 1, 0], [0, -1, 0]].map((n) => ({ n: apply(back, n), past })); }
  const off = mul(back, inv(st.view)), out = [];
  geo.hex.forEach((H, y) => H.end.forEach((end, i) => {
    const { c } = st.pants[y][i], cut = c === undefined ? null : st.cuts[c];
    // (a pair of pants that is squeezed onto its waist, 22f: its strip)
    if (cut?.open && end.kind === 'cuff') out.push({ n: apply(mul(off, geo.M[y]), neg(end.n)), past: H.flat && st.pants.length === 1 ? Math.sinh(stripHeight(cut.len)) : 0 });
  }));
  return out;
}

/** How far the place p lies beyond the one of the waists that it is farthest beyond, by the sine of it; less than 0 where it lies beyond none. */
const farBeyond = (waists, p) => waists.reduce((most, { n, past }) => Math.max(most, mdot(n, p) - past), -Infinity);

export function edgesPast(waists, edges, places) {
  if (!waists.length) return edges;
  const at = (i) => [places[3 * i], places[3 * i + 1], places[3 * i + 2]], uv = [], put = (p) => uv.push(p[0] / (1 + p[2]), p[1] / (1 + p[2])) / 2 - 1, own = new Map();
  const known = (i) => { if (!own.has(i)) own.set(i, { p: at(i), i: put(at(i)), far: farBeyond(waists, at(i)) }); return own.get(i); };
  const cut = ({ ends, kind }) => {
    const out = { ends: [], kind: [], past: [] }, add = (a, b, k, past) => { out.ends.push(a, b); out.kind.push(k); out.past.push(past); };
    for (let k = 0; k < kind.length; k++) {
      const a = known(ends[2 * k]), b = known(ends[2 * k + 1]), over = (a.far > 0) !== (b.far > 0) && Math.min(Math.abs(a.far), Math.abs(b.far)) > HAIR;
      if (!over) { add(a.i, b.i, kind[k], +(a.far + b.far > 0)); continue; }
      // (where it goes over: by halves, along the straight way from the one to the other)
      const mix = (s) => unitPt(a.p.map((v, c) => v + s * (b.p[c] - v)));
      let low = 0, high = 1;
      for (let n = 0; n < 40; n++) { const s = (low + high) / 2; if ((farBeyond(waists, mix(s)) > 0) === (a.far > 0)) low = s; else high = s; }
      const m = put(mix(low));
      add(a.i, m, kind[k], +(a.far > 0)); add(m, b.i, kind[k], +(b.far > 0));
    }
    return { ends: Uint32Array.from(out.ends), kind: Int16Array.from(out.kind), past: Uint8Array.from(out.past) };
  };
  const flat = cut(edges.flat), lying = edges.opening === edges.flat ? flat : cut(edges.opening);
  return { ...edges, flat, lying, uv: Float32Array.from(uv) };
}

export function beyondOf(waists, copies, mids = [ORIGIN]) {
  if (!waists.length) return null;
  // (copies that stand along one waist have it in common: each line once, found by its way round the disc)
  const lines = [], uv = [], tri = [];
  for (let i = 0; i < copies.count; i++) {
    const g = copies.at(i, 1);
    if (g) for (const { n, past } of waists) { const m = apply(g, n); if (mids.some((c) => -mdot(m, c) < FAR)) lines.push({ n: m, past, way: Math.atan2(m[1], m[0]) }); }
  }
  lines.sort((a, b) => a.way - b.way);
  const large = ({ n }) => Math.hypot(...n), one = (a, b) => Math.hypot(a.n[0] - b.n[0], a.n[1] - b.n[1], a.n[2] - b.n[2]) < SAME * large(a);
  const each = lines.filter((a, k) => { for (let j = k - 1; j >= 0 && a.way - lines[j].way < 1e-5; j--) if (one(a, lines[j])) return false; return !(a.way > Math.PI - 1e-5 && lines.some((b) => b.way < 1e-5 - Math.PI && one(a, b))); });
  for (const { n, past } of each) {
    // The line has its foot where it comes nearest to the tile's middle, and goes along t from there: at(u). Beyond it all lies between the line that runs beside it, `past` off, and the rim.
    const wide = Math.hypot(n[0], n[1]), x = n[0] / wide, y = n[1] / wide, foot = [n[2] * x, n[2] * y, wide], t = [-y, x, 0], off = Math.sqrt(1 + past * past), us = [];
    for (const c of mids) {
      const T = toOrigin(c), m = apply(T, n), w = Math.hypot(m[0], m[1]), half = Math.acos(m[2] / w), there = apply(inv(T), [(m[2] * m[0]) / w, (m[2] * m[1]) / w, w]), s = Math.asinh(mdot(t, there)), many = Math.ceil(half / STEP) + 1;
      if (-mdot(n, c) < FAR) for (let k = 1 - many; k < many; k++) us.push(s + 2 * Math.atanh(k / many));
    }
    us.sort((a, b) => a - b);
    const first = uv.length / 2;
    // (its two ends are places of the rim, and there the two rows are one)
    [-Infinity, ...us, Infinity].forEach((u, k) => {
      const e = u === Infinity ? 1 : -1, ch = Math.cosh(u), sh = Math.sinh(u), at = Number.isFinite(u) ? foot.map((v, i) => ch * v + sh * t[i]) : foot.map((v, i) => v + e * t[i]);
      const p = Number.isFinite(u) ? at.map((v, i) => off * v + past * n[i]) : at, r = Number.isFinite(u) ? at.map((v, i) => v + n[i]) : at, l = Number.isFinite(u) ? 1 : 0;
      uv.push(p[0] / (p[2] + l), p[1] / (p[2] + l), r[0] / r[2], r[1] / r[2]);
      if (k) { const a = first + 2 * k - 2; tri.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    });
  }
  return { uv: Float32Array.from(uv), tri: (uv.length > 131070 ? Uint32Array : Uint16Array).from(tri) };
}

export function funnelInks(model) {
  const all = featuresOf(model), rgb = (x) => (x ? parseHexRgb(x.color) : null);
  if (model.st?.elementary) return (cut, above) => rgb(all[all.length > 1 && !above ? 1 : 0]);
  return (cut) => rgb(all.find((x) => (cut.halfFunnel !== undefined ? x.halfFunnel === cut.halfFunnel : x.kind === 'funnel' && x.mir === cut.mir)));
}

export function beyondInk(ink, dark) {
  const ground = parseHexRgb(themeOf(dark).ground), tint = ink ? TINT[dark ? 'night' : 'day'] : 0;
  return ground.map((g, i) => g + tint * ((ink ? ink[i] : 0) - g));
}
