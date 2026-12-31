// body-lit.js — what he has chosen is lit on the shape that is cut, and not its name alone.
//
// The bare figure that the scissors put in the surface's place until Thu 24 Dec 2026 had a yellow ring about the foot of a cone point or a cusp that was chosen, and the rim of a chosen mirror, funnel or
// cross-cap stood yellow. Of the shape that is cut now the two sides of a cut were so, by their cuffs, and of all else the name was lit and nothing of the shape: found the same day, beside the live page.
//
// What is lit is laid with the figure's other lines (gl3-figure.js), and goes with its piece as they do: the loop's dashes and the arcs have them among them, in the colour of what is chosen.
// Pure: no DOM, no WebGL.
//
//   withLights(figure) -> figure   the figure (body-figure.js, body-pillow.js), whose dashes() and arcs() tell the lines of what is lit as well
//       light(model, keys)         these ends are chosen, by their keys (tree.js, keyOf). None: nothing is lit
//       lit                        a word for the lines as they are now: another one, and the stage has to lay them again
//       mirrors(model)             its mirrors, each with its rail as the stage lays it: [{ key, c, rail: { points, closed } }], for a tap on that (page-body.js, hit)

import { fromRims, pointsOfEnd } from './body-cut.js';
import { isJoint } from './body-places.js';
import { standing } from './gl3-printed.js';
import { isFunnel, isHalfFunnel } from './tree.js';

/** The ring about a point is laid so far from it at first, and farther out by STEP until it is LONG, or the next name's point is near: so it lies round the foot of a spike, and across the corner of a cushion. In radii of the body. */
const FIRST = 0.18, STEP = 0.06, FARTHEST = 2, LONG = 1.05, SHORT_OF = 0.85;
/** A rim or a seam that comes so near to the point which a name marks is the one that is meant. */
const BY = 0.12;

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Is it an end with a line of its own: a mirror, a funnel, a cross-cap or a crown? */
const hasRim = (c) => !!c && (!isJoint(c) || c.crown !== undefined);
const least = (points, x) => points.reduce((d, p) => Math.min(d, far(p, x)), Infinity);

/** The lines of the mesh along which f is nought, each [[a, b, u], …]: so far, u, from the point a to the point b; and whether it is closed. f: a number for each node of the mesh. */
function linesOf({ tri, node }, f) {
  const at = new Map(), next = new Map(), prior = new Set(), lines = [], key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (let k = 0; k < tri.length; k += 3) {
    let from = null, to = null;
    for (let q = 0; q < 3; q++) {
      const a = tri[k + q], b = tri[k + ((q + 1) % 3)], x = f[node[a]], y = f[node[b]];
      if (x > 0 === y > 0) continue;
      const w = key(node[a], node[b]);
      if (!at.has(w)) at.set(w, [a, b, x / (x - y)]);
      if (x > 0) to = w; else from = w;
    }
    if (from !== null) { next.set(from, to); prior.add(to); }
  }
  // (one that ends at the edge of a mirror is begun at its beginning)
  for (const first of [...[...next.keys()].filter((w) => !prior.has(w)), ...next.keys()]) {
    const line = [];
    let w = first;
    while (next.has(w)) { line.push(at.get(w)); const to = next.get(w); next.delete(w); w = to; }
    if (line.length > 2) { const closed = w === first; if (!closed) line.push(at.get(w)); lines.push({ line, closed }); }
  }
  return lines;
}

/**
 * A line of the mesh as a tube is laid along it: its points stand EVERY radii of the body apart, and each is a little nearer to the two beside it. The mesh's own come in crowds where its triangles are
 * small, and a tube through them had notches: on the waist of f∗2345 for one.
 */
const EVERY = 0.035;
function smoothly(L, closed, size) {
  const far0 = [0], all = closed ? [...L, L[0]] : L;
  for (let k = 1; k < all.length; k++) far0.push(far0[k - 1] + far(all[k], all[k - 1]));
  const n = Math.max(8, Math.round(far0.at(-1) / (EVERY * size))), at = [];
  for (let i = 0, k = 1; i <= n; i++) { const s = (far0.at(-1) * i) / n; while (k < all.length - 1 && far0[k] < s) k++; const u = Math.min(1, (s - far0[k - 1]) / Math.max(1e-12, far0[k] - far0[k - 1])); at.push(all[k - 1].map((v, c) => v + u * (all[k][c] - v))); }
  if (closed) at.pop();
  let out = at;
  for (let round = 0; round < 2; round++) out = out.map((p, i) => (closed || (i && i < out.length - 1) ? p.map((v, c) => v / 2 + (out.at(i - 1)[c] + out[(i + 1) % out.length][c]) / 4) : p));
  return closed ? [...out, out[0]] : out;
}
/** The ring about the point i of the mesh, clear of the points `others`: the lines of it. */
function ringAbout(cut, size, i, others) {
  const { X, node } = cut, at = (k) => [X[3 * k], X[3 * k + 1], X[3 * k + 2]], most = Math.min(FARTHEST * size, SHORT_OF * others.reduce((d, k) => (node[k] === node[i] ? d : Math.min(d, far(at(k), at(i)))), Infinity));
  const { d } = fromRims(cut, node, [{ rim: [i] }], most), on = ([a, b, u]) => at(a).map((v, q) => v + u * (at(b)[q] - v));
  // (and clear of the cuts' cuffs: past the nearest of them what is left of the ring lay about the next point over. After a cut about P and Q of o33 the ring of the one stood by the other)
  const rim = cut.sides.reduce((s, x) => x.rim.reduce((q, k) => Math.min(q, d[node[k]]), s), Infinity), first = Math.min(FIRST * size, most), last = cut.sides.length ? Math.max(first, Math.min(most, rim - 1.6 * cut.wide)) : most;
  let ring = [];
  for (let r = first; r <= last + 1e-9; r += STEP * size) {
    const lines = linesOf(cut, d.map((v) => (v < Infinity ? v - r : 1)));
    if (!lines.length) break;
    ring = lines;
    if (lines.reduce((s, { line }) => s + line.reduce((l, p, k) => (k ? l + far(on(p), on(line[k - 1])) : 0), 0), 0) > LONG * size) break;
  }
  return ring;
}

export function withLights(figure) {
  // (one that was let go and is taken up again has them: page-body.js, letGo)
  if (figure.light) return figure;
  const { dashes, arcs } = figure, rings = new Map();
  let model = null, keys = [];
  const mesh = () => figure.record(model).mesh.at(1), of = (pos, i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  /** What the names mark of the shape as it stands: { key: { f, x } }. (No number, and no sign of a crown's corner) */
  const named = () => Object.fromEntries(figure.marks([0, 0, 1]).filter((q) => !q.number && !q.order).map((q) => [q.key, q]));
  const nearest = (pos, n, x) => { let best = 0, off = Infinity; for (let i = 0; i < n; i++) { const d = (pos[3 * i] - x[0]) ** 2 + (pos[3 * i + 1] - x[1]) ** 2 + (pos[3 * i + 2] - x[2]) ** 2; if (d < off) { off = d; best = i; } } return best; };
  /** The rings about the chosen cone points and cusps, and the waists of the chosen funnels, where their pieces stand. */
  function ringsNow() {
    if (!keys.length) return [];
    const { cut, size } = figure, { pos } = mesh(), out = [];
    if (rings.of !== cut) { rings.clear(); rings.of = cut; rings.tips = Object.fromEntries(Object.values(named()).filter((q) => q.f !== undefined).map((q) => [q.key, nearest(pos, cut.n, q.x)])); }
    for (const k of keys) {
      if (!rings.has(k)) rings.set(k, rings.tips[k] !== undefined ? ringAbout(cut, size, rings.tips[k], Object.values(rings.tips)) : waistOf(cut, k));
      for (const { line, closed } of rings.get(k)) { const L = line.map(([a, b, u]) => { const p = of(pos, a), q = of(pos, b); return p.map((v, c) => v + u * (q[c] - v)); }); out.push(smoothly(L, closed, size)); }
    }
    return out;
  }
  /** The waist of the funnel of that key, as a line of the mesh; none for another end. */
  function waistOf(cut, key) {
    const end = cut.named?.find((q) => q.key === key && q.c !== undefined && !q.order), { st } = cut.ref;
    if (!end || !isFunnel(st, end.c)) return [];
    const its = pointsOfEnd(cut, end.y, end.i), closed = !isHalfFunnel(st, end.c), gap = its.map((i, k) => far(of(cut.X, i), of(cut.X, its.at(k - 1))));
    if (its.length < 3) return [];
    // (that of a half funnel runs from mirror to mirror, and is told round the whole curve that it is a half of: it begins after the widest gap)
    const first = closed ? 0 : gap.indexOf(Math.max(...gap));
    return [{ line: its.map((_, k) => { const i = its[(first + k) % its.length]; return [i, i, 0]; }), closed }];
  }
  /** The red line that each of these ends is, by the name that stands on it: the rim of a mirror, or the seam of a cross-cap. [{ key, c, rail (null: a seam), line: in the shape's own frame }] */
  function redLinesOf(ends) {
    // (a half funnel's name stands at the end of its waist, by a mirror that is not meant)
    const its = ends.filter((k) => /^c\d+$/.test(k) && !isFunnel(figure.cut.ref.st, k.slice(1)));
    if (!its.length) return [];
    const { rails = [], seams = [] } = figure.record(model), { r, u, e } = standing(figure.stance), own = (p) => [r, u, e].map((a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2]), at = named();
    const lines = [...rails, ...seams].map(({ points, closed }) => { const L = points.map(own); return closed ? [...L, L[0]] : L; });
    return its.flatMap((key) => {
      const off = at[key] ? lines.map((l) => least(l, at[key].x)) : [], best = off.indexOf(Math.min(...off));
      return off[best] < BY * figure.size ? [{ key, c: Number(key.slice(1)), rail: rails[best] ?? null, line: lines[best] }] : [];
    });
  }
  /** The rims of the chosen mirrors, and the seams of the chosen cross-caps: round the red line that is there, as the dashes of a cut along a mirror's side are. */
  const railsNow = () => redLinesOf(keys).map(({ c, line }) => ({ c, along: true, lines: [line] }));
  let mirrored = { word: '', rails: null, list: [] };
  Object.defineProperty(figure, 'lit', { get: () => (keys.length ? `${keys.join()}|${figure.step}` : '') });
  return Object.assign(figure, {
    // (a cut and a handle's ends are lit by their cuffs, and have no line here: with one of them alone chosen the stage laid all its lines anew for each picture of a cut on its way)
    light(now, ends) { model = now; keys = ends.filter((k) => /^f/.test(k) || (/^c\d+$/.test(k) && hasRim(now.st.cuts?.[k.slice(1)]))); },
    mirrors(now) {
      model = now;
      // (asked under a pointer that rests, once a picture: they are where they were until the shape is another, or its pieces have gone on)
      const { rails = [] } = figure.record(now), word = `${figure.step}|${rails.length}`;
      if (mirrored.word !== word || mirrored.rails !== rails) mirrored = { word, rails, list: rails.length ? redLinesOf(Object.keys(named())).filter(({ rail }) => rail) : [] };
      return mirrored.list;
    },
    dashes: () => [...dashes(), ...ringsNow()],
    arcs: () => [...arcs(), ...railsNow()],
  });
}
