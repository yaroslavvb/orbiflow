// flat-marks.js — the group's marks on a flat surface with a lattice, said once for the whole plane: its mirrors, its glides and
// its slides as families of whole lines (as flat-law.js says a print), and its points as those of one cell of the lattice.
//
// His notes of Tue 15 Dec 2026, 17:03, on Riemann's sphere: "follow the same logic to render generators all the way
// through". Until Tue 22 Dec the marks over a print that has a canvas of its own (the Jets, the Ripples, the Clocks) were
// laid there line by line: towards infinity a line kept its width while its neighbours closed in, so they ran together in a
// gray ring, and inside it, where they were left out, stood a dark hole. In the prints that are read from an atlas (domain-gl.js)
// they were part of it, and a mirror was drawn three pixels wide in the middle of the ball and thirty at the zoom 8. The
// painter asks each pixel how far it is from the nearest of them now, under every print: a line keeps its width on the screen as
// far out as its cell is large enough for that, and beyond, its share of the cell, so that what cannot be told apart is
// one even tone up to infinity; a point's mark and an arrow go before they crowd.
//
//   flatMarksOf(model, domain, { omit })   the marks of a flat surface in the model's plane, or null (no lattice):
//     lines   [{ k: [kx, ky], c, kind, to: [x, y], arrows }]   a family: its lines lie where kx x + ky y + c is a whole number.
//             kind: 'mirror', 'glide' (in dashes) or 'slide'; or 'lit', a mirror that is (gen-omit.js). to: the way along it that its arrows point, a unit long
//     points  [{ at: [i, j], n, unit, to: [x, y], lit }]   a point of the cell: its place, by the lattice's two steps; its order (0: a
//             dot); how large its mark may be, the plane's unit (marks.js, markUnits); the way that the mark is turned; whether it is of a
//             generator that is lit (gen-omit.js)
//   MARK_FAMS, MARK_POINTS, MARK_INKS       how many of each the painter holds, and in how many inks they are

import { I3 } from './hyp.js';
import { scene } from './pattern.js';
import { featuresOf } from './model.js';
import { framesOf } from './commas.js';
import { ordersOf } from './scene-by-feature.js';
import { filterMarksForOmit } from './gen-omit.js';
import { isPort, isBend, markUnits, markHeading, marked } from './marks.js';
import { computeEuclidBakeMetrics } from './domain-bake.js';

export const MARK_FAMS = 12, MARK_POINTS = 12, MARK_INKS = 8;
const NEAR = 1e-5;

/** The parallel lines of one kind and one way as families: where they stand at equal steps they are one, else one for each place in the lattice's step. */
function familiesOf(lines, kind) {
  const byWay = new Map(), out = [];
  for (const l of lines) {
    if (!l || !l.p || !l.t || !(l.step > 0)) continue;
    const L = Math.hypot(l.t[0], l.t[1]), t = [l.t[0] / L, l.t[1] / L], id = `${Math.round(t[0] * 1e4)}:${Math.round(t[1] * 1e4)}`;
    if (!byWay.has(id)) byWay.set(id, { t, step: l.step, at: [] });
    const way = byWay.get(id), off = -t[1] * l.p[0] + t[0] * l.p[1], r = off - way.step * Math.floor(off / way.step + NEAR);
    if (!way.at.some((x) => Math.abs(x - r) < NEAR || Math.abs(Math.abs(x - r) - way.step) < NEAR)) way.at.push(r);
  }
  for (const { t, step, at } of byWay.values()) {
    at.sort((a, b) => a - b);
    const d = step / at.length, even = at.every((x, i) => Math.abs(x - at[0] - i * d) < 10 * NEAR);
    for (const x of even ? [at[0]] : at) { const s = even ? d : step; out.push({ k: [-t[1] / s, t[0] / s], c: -x / s, kind, to: t, arrows: kind === 'glide' || kind === 'slide' }); }
  }
  return out;
}

const kept = new WeakMap();

/** The marks of a flat surface, kept with the model while its shape, and what is left out of them (gen-omit.js), are the same. */
export function flatMarksOf(model, domain, { omit = null } = {}) {
  if (!model || !domain || domain.kind !== 'E' || domain.frieze || domain.rosette || !Array.isArray(domain.inv)) return null;
  const key = `${domain.key}|${omit ? omit.key : ''}`, had = kept.get(model);
  if (had && had.key === key) return had.marks;
  const still = { ...model, st: { ...model.st, view: I3.slice() } }, feats = featuresOf(model), orders = ordersOf(feats);
  const raw = scene(still, computeEuclidBakeMetrics(domain).canonR, { cache: false }), units = markUnits(raw.cones, feats.length, false), frames = framesOf(still, []);
  const all = { cones: raw.cones, lines: raw.lines, segs: raw.segs, glides: raw.glides }, { cones, lines, glides } = omit ? filterMarksForOmit(omit, null, all) : all;
  const inv = domain.inv, points = [], out = [0, 0];
  for (const c of cones || []) {
    if (isPort(c) || isBend(c, orders)) continue;
    const i = inv[0] * c.p[0] + inv[1] * c.p[1], j = inv[2] * c.p[0] + inv[3] * c.p[1], at = [i - Math.floor(i + NEAR), j - Math.floor(j + NEAR)];
    const same = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 1 - d) < 1e-4; };
    if (points.some((q) => same(q.at[0], at[0]) && same(q.at[1], at[1]))) continue;
    markHeading(c, frames, out);
    const L = Math.hypot(out[0], out[1]) || 1;
    points.push({ at, n: marked(orders[c.f]) ? orders[c.f] : 0, unit: units[c.f], to: [out[0] / L, out[1] / L], ...(c.lit && { lit: true }) });
  }
  const kindOf = (l) => (l.mirror ? (l.lit ? 'lit' : 'mirror') : l.cross ? 'glide' : l.trans ? 'slide' : null);
  const fams = ['mirror', 'lit', 'glide', 'slide'].flatMap((kind) => familiesOf((lines || []).filter((l) => l && kindOf(l) === kind).concat(kind === 'glide' ? glides || [] : []), kind));
  const marks = { lines: fams.slice(0, MARK_FAMS), points: points.slice(0, MARK_POINTS) };
  kept.set(model, { key, marks });
  return marks;
}
