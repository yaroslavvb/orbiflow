// surface-solid.js — a drawing made of flat faces, as a mesh (pure: no page, no GL): the regular solids, the star
// polyhedra, the polyhedra with holes, and those with one side.
//
// Its edges are rounded by a hair, as those of a solid cut from wood are: each catches the light, and two faces that the
// light meets alike are still told apart. (Until Mon 28 Dec 2026 a face ended where the next began, and the tetrahedron's
// three faces were one patch of colour.)
//
//   solidMesh(faces, { round }) -> { pos, nrm, tri, weld, flat: true }
//       faces    each the ring of its corners, [[x, y, z], ...]; two faces share an edge where they have its two corners. A
//                ring may turn round its middle more than once (a pentagram), and may have corners that go in
//       round    how far from an edge a face begins to bend, in the drawing's own units
//   crossingsOfFaces(faces, round) -> [{ closed: false, points: [a, b] }]: where two faces pass through each other, and
//                              nowhere else: an edge is no crossing
//   facesOf(corners, rings) -> the same faces, told by the numbers of their corners

import { add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len } from './gl-math.js';

export const facesOf = (V, rings) => rings.map((ring) => ring.map((i) => V[i]));

/** The normal of a ring of points in a plane, and how often the ring turns round it. */
function planeOf(ring) {
  const m = mul(ring.reduce(add), 1 / ring.length), n = [0, 0, 0];
  ring.forEach((p, i) => { const c = cross(sub(p, m), sub(ring[(i + 1) % ring.length], m)); for (let k = 0; k < 3; k++) n[k] += c[k]; });
  const u = norm(n);
  let turn = 0;
  ring.forEach((p, i) => { const a = sub(ring[(i + 1) % ring.length], p), b = sub(ring[(i + 2) % ring.length], ring[(i + 1) % ring.length]); turn += Math.atan2(dot(cross(a, b), u), dot(a, b)); });
  return { m, n: u, turns: Math.round(turn / (2 * Math.PI)) };
}

/** A ring that turns once, in triangles: one ear after another. [[i, j, k], ...] */
function ears(ring, n) {
  const left = ring.map((_, i) => i), out = [], P = (i) => ring[left[(i + left.length) % left.length]], side = (a, b, c) => dot(cross(sub(b, a), sub(c, a)), n);
  while (left.length > 3) {
    let best = -1, most = -Infinity;
    for (let i = 0; i < left.length; i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), s = side(a, b, c);
      if (!(s > 1e-12)) continue;
      if (left.some((v) => { const p = ring[v]; return p !== a && p !== b && p !== c && side(a, b, p) > -1e-12 && side(b, c, p) > -1e-12 && side(c, a, p) > -1e-12; })) continue;
      const fat = s / (len(sub(a, b)) ** 2 + len(sub(b, c)) ** 2 + len(sub(c, a)) ** 2);
      if (fat > most) { most = fat; best = i; }
    }
    if (best < 0) break;
    out.push([left[(best + left.length - 1) % left.length], left[best], left[(best + 1) % left.length]]);
    left.splice(best, 1);
  }
  out.push([left[0], left[1], left[2]]);
  return out;
}

const PARTS = 4;                                                             // into how many strips a rounded edge is cut
const NARROW = 2;                                                            // a face's corner is drawn in by this many roundings at the most: in a narrow one (a star's point) the edges' roundings grow slim
const keyOf = (p) => p.map((x) => Math.round(x * 1e5)).join();

export function solidMesh(faces, { round = 0.05 } = {}) {
  const pos = [], nrm = [], tri = [], weld = [];
  const put = (p, n, as = -1) => { const v = pos.length / 3; pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); weld.push(as < 0 ? v : as); return v; };
  const F = faces.map((ring) => ({ ring, ...planeOf(ring) })), edges = new Map(), corners = new Map();
  for (const [fi, f] of F.entries()) {
    const k = f.ring.length;
    // the face, drawn in from its edges: each corner along the middle of its two edges
    f.wide = [];
    f.inner = f.ring.map((p, i) => {
      const A = sub(f.ring[(i + k - 1) % k], p), B = sub(f.ring[(i + 1) % k], p), a = norm(A), b = norm(B), over = dot(cross(b, a), f.n) >= 0 ? 1 : -1, c = Math.min(1, Math.max(-1, dot(a, b))), half = Math.sqrt((1 - c) / 2);
      const mid = add(a, b), l = len(mid), far = Math.min(round / half, NARROW * round, 0.42 * len(A), 0.42 * len(B));
      f.wide.push(over > 0 ? Math.acos(c) : 2 * Math.PI - Math.acos(c));
      return add(p, l < 1e-6 ? mul(cross(f.n, b), round) : mul(mid, (over * far) / l));
    });
    f.at = f.inner.map((p) => put(p, f.n));
    if (f.turns > 1 || f.turns < -1) { const c = put(f.m, f.n); f.at.forEach((v, i) => tri.push(c, v, f.at[(i + 1) % k])); } else for (const [a, b, c] of ears(f.inner, f.n)) tri.push(f.at[a], f.at[b], f.at[c]);
    for (let i = 0; i < k; i++) {
      const a = keyOf(f.ring[i]), b = keyOf(f.ring[(i + 1) % k]), key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push({ fi, i, up: a < b });
    }
  }
  // the edges: from one face over to the other, square to the edge at every step
  for (const [key, two] of edges) {
    if (two.length !== 2) throw new Error(`surface-solid: the edge ${key} has ${two.length} faces`);
    const [A, B] = two, fa = F[A.fi], fb = F[B.fi], ka = fa.ring.length, kb = fb.ring.length, p = fa.ring[A.i], q = fa.ring[(A.i + 1) % ka], along = norm(sub(q, p));
    // (B's own ring runs the other way along the edge, or, on a surface with one side, the same way: then its outside is turned here)
    const same = A.up === B.up, nb = same ? mul(fb.n, -1) : fb.n;
    const a0 = A.i, a1 = (A.i + 1) % ka, b0 = same ? B.i : (B.i + 1) % kb, b1 = same ? (B.i + 1) % kb : B.i;
    const rows = [[fa.inner[a0], fb.inner[b0], p, fa.at[a0], fb.at[b0]], [fa.inner[a1], fb.inner[b1], q, fa.at[a1], fb.at[b1]]].map(([x, y, c, vx, vy]) => {
      const s = (dot(sub(x, c), along) + dot(sub(y, c), along)) / 2, e = add(c, mul(along, s)), run = [];
      for (let t = 0; t <= PARTS; t++) {
        const u = t / PARTS, w = 1 - u, at = [0, 1, 2].map((k) => w * w * x[k] + 2 * u * w * e[k] + u * u * y[k]), way = [0, 1, 2].map((k) => w * (e[k] - x[k]) + u * (y[k] - e[k]));
        let n = t === 0 ? fa.n : t === PARTS ? nb : norm(cross(along, way));
        if (dot(n, add(fa.n, nb)) < 0) n = mul(n, -1);
        run.push(t === 0 ? vx : t === PARTS && !same ? vy : put(at, n, t === PARTS ? vy : -1));
      }
      // (and where its middle line runs, for the corner: beside the edge, and from how far along it)
      return Object.assign(run, { beside: mul(add(sub(x, e), sub(y, e)), 0.25), s: Math.abs(s) });
    });
    for (let t = 0; t < PARTS; t++) tri.push(rows[0][t], rows[0][t + 1], rows[1][t + 1], rows[0][t], rows[1][t + 1], rows[1][t]);
    // (the two ends of the strip are where the corner's own piece begins: from which corner of which face to which)
    for (const [row, c, i, j, way] of [[rows[0], p, a0, b0, along], [rows[1], q, a1, b1, mul(along, -1)]]) {
      const ck = keyOf(c);
      if (!corners.has(ck)) corners.set(ck, { c, runs: [] });
      // (at its second end from A over to B, at its first from B to A: either way counter-clockwise round the corner for who stands outside, and so is the cap)
      const first = c === p, run = first ? Object.assign(row.slice().reverse(), { beside: row.beside, s: row.s }) : row, ends = [`${A.fi},${i}`, `${B.fi},${j}`], [from, to] = first ? ends.reverse() : ends;
      corners.get(ck).runs.push({ run, from, to, way });
    }
  }
  // the corners: the strips' ends round one corner, ring by ring (a corner where two sheets of faces only touch has two rings), each closed by a cap
  const wideAt = (at) => { const [f, i] = at.split(',').map(Number); return F[f].wide[i]; };
  for (const { c, runs } of corners.values()) {
    const left = runs.slice();
    while (left.length) {
      const first = left.pop(), on = [first], ring = first.run.slice(0, -1).map((v) => ({ v, n: nrm.slice(3 * v, 3 * v + 3) }));
      let at = first.to, sign = dirOf(nrm, first.run.at(-1), F[+first.to.split(',')[0]].n), gap = 2 * Math.PI - wideAt(at);
      while (at !== first.from) {
        const k = left.findIndex((r) => r.from === at || r.to === at);
        if (k < 0) throw new Error('surface-solid: the faces round a corner do not close');
        const [r] = left.splice(k, 1), run = r.from === at ? r.run : r.run.slice().reverse(), here = F[+at.split(',')[0]].n;
        const s = sign * dirOf(nrm, run[0], here);
        ring.push(...run.slice(0, -1).map((v) => ({ v, n: mul(nrm.slice(3 * v, 3 * v + 3), s) })));
        at = r.from === at ? r.to : r.from;
        on.push(r); gap -= wideAt(at);
        sign = s * dirOf(nrm, run.at(-1), F[+at.split(',')[0]].n);
      }
      const [top, m] = tipOf(c, on, gap), sum = ring.reduce((s, { n }) => add(s, n), [0, 0, 0]), up = len(sum) > 1e-6 ? norm(sum) : norm(sub(c, m)), k = ring.length, outer = ring.map(({ v, n }) => put(pos.slice(3 * v, 3 * v + 3), n, weld[v]));
      // (where some of the sheets round a corner look away from the others, as where edges that go in and edges that stand out meet or where the sheet passes through itself, no way is up for all of them, and a round
      // cap came out creased: there every strip runs on to the tip, straight and in its own light)
      if (ring.some(({ n }) => dot(n, up) < 0)) { const tip = pos.length / 3; ring.forEach(({ n }, i) => { const j = (i + 1) % k; tri.push(outer[i], outer[j], put(top, norm(add(n, ring[j].n)), tip)); }); continue; }
      // two rows: the one half way up is where a curve is by then that leaves the strip's end along the sheet there and comes in level at the tip, and is lit as that curve is
      const half = ring.map(({ v, n }) => {
        const p = pos.slice(3 * v, 3 * v + 3), w = sub(top, p), both = add(n, up), mid = norm(sub(both, mul(w, (2 * dot(w, both)) / (dot(w, w) || 1))));
        return put(add(mul(add(p, top), 0.5), mul(sub(mul(up, dot(w, up)), mul(n, dot(w, n))), 1 / 8)), norm(add(both, mul(mid, 2))));
      }), tip = put(top, up);
      for (let i = 0; i < k; i++) { const j = (i + 1) % k; tri.push(outer[i], outer[j], half[j], outer[i], half[j], half[i], half[i], half[j], tip); }
    }
  }
  return { pos, nrm, tri, weld, flat: true };
}
/**
 * The tip of the cap on a corner c, and the middle of what it stands on: the point nearest to the middle lines of all the rounded edges that come in there, the sharp ones counting most. So the rim of a
 * ring, or of a tunnel, runs on through its corners; half way from the corner to the middle of the strips' ends it would be a knob on every corner of a cube, and a nick in every such rim. Where
 * the corner stands out on all sides, that is where its faces leave a gap laid flat, it is drawn in from there as far as a ball would be.
 */
function tipOf(c, edges, gap) {
  const A = [[1e-12, 0, 0], [0, 1e-12, 0], [0, 0, 1e-12]], b = [0, 0, 0], m = [0, 0, 0];
  for (const { way: t, run: { beside: o, s } } of edges) {
    const w = len(o);
    for (let i = 0; i < 3; i++) { b[i] += w * o[i]; m[i] += (s * t[i] + o[i]) / edges.length; for (let j = 0; j < 3; j++) A[i][j] += w * ((i === j) - t[i] * t[j]); }
  }
  const x = cross(A[1], A[2]), y = cross(A[2], A[0]), z = cross(A[0], A[1]), p = mul(add(add(mul(x, b[0]), mul(y, b[1])), mul(z, b[2])), 1 / dot(A[0], x));
  return [add(c, add(p, mul(sub(m, p), 0.65 * Math.max(0, Math.min(1, 2 * gap))))), add(c, m)];
}
/** Does the light of point v lean the way n does (1), or the other way (-1)? */
const dirOf = (nrm, v, n) => (nrm[3 * v] * n[0] + nrm[3 * v + 1] * n[1] + nrm[3 * v + 2] * n[2] >= 0 ? 1 : -1);

/** The parts of the line o + t d that lie inside a ring in a plane through it, as pairs of t. (A ring that turns more than once is full everywhere it turns round.) */
function inside(ring, n, o, d) {
  const across = cross(n, d), hits = [], k = ring.length;
  for (let i = 0; i < k; i++) {
    const a = ring[i], b = ring[(i + 1) % k], x = dot(sub(a, o), across), y = dot(sub(b, o), across);
    if (x > 0 === y > 0) continue;
    const s = x / (x - y), p = add(a, mul(sub(b, a), s));
    hits.push({ t: dot(sub(p, o), d), way: x > 0 ? 1 : -1 });
  }
  hits.sort((p, q) => p.t - q.t);
  const out = [];
  let turn = 0, from = 0;
  for (const { t, way } of hits) { const was = turn; turn += way; if (was === 0) from = t; else if (turn === 0) out.push([from, t]); }
  return out;
}

export function crossingsOfFaces(faces, round = 0) {
  const F = faces.map((ring) => ({ ring, ...planeOf(ring) })), out = [], back = [];
  // (at a corner the rounded solid ends before its corner does, and a line that ends there with it)
  for (const { ring } of F) ring.forEach((p, i) => { const k = ring.length, a = norm(sub(ring[(i + k - 1) % k], p)), b = norm(sub(ring[(i + 1) % k], p)), far = (1.25 * round) / Math.max(0.1, Math.sqrt((1 - Math.min(1, dot(a, b))) / 2)), at = back.find((q) => len(sub(q.p, p)) < 1e-4); if (at) at.far = Math.max(at.far, far); else back.push({ p, far }); });
  const off = (p) => back.find((q) => len(sub(q.p, p)) < 2e-3)?.far || 0;
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
    const A = F[i], B = F[j], d0 = cross(A.n, B.n), l = len(d0);
    if (l < 1e-6) continue;                                                  // (in one plane or in two that never meet)
    const d = mul(d0, 1 / l), a = dot(A.n, A.m), b = dot(B.n, B.m), c = dot(A.n, B.n), q = 1 - c * c, o = add(mul(A.n, (a - b * c) / q), mul(B.n, (b - a * c) / q));
    // (a hair to one side as well: a line that runs along an edge of a face is no crossing, and is inside on one side alone)
    const e = 1e-5, runs = [A, B].map(({ ring, n }) => { const s = mul(cross(n, d), e), up = inside(ring, n, add(o, s), d), down = inside(ring, n, sub(o, s), d); return both(up, down); });
    for (const [s, t] of both(...runs)) if (t - s > 1e-3) out.push({ closed: false, points: [add(o, mul(d, s)), add(o, mul(d, t))] });
  }
  return joined(out).map(({ closed, points: [a, b] }) => { const d = norm(sub(b, a)), l = len(sub(b, a)), s = Math.min(0.45 * l, off(a)), t = Math.min(0.45 * l, off(b)); return { closed, points: [add(a, mul(d, s)), sub(b, mul(d, t))] }; });
}
/** What two lists of stretches have in common. */
const both = (P, Q) => P.flatMap(([a, b]) => Q.map(([c, d]) => [Math.max(a, c), Math.min(b, d)])).filter(([a, b]) => b > a);
/** Stretches of one line that touch or lie over one another, as one. */
function joined(lines) {
  const out = [];
  for (const { points: [a, b] } of lines) {
    const d = norm(sub(b, a)), on = out.find((l) => l.d && len(cross(l.d, d)) < 1e-5 && len(cross(l.d, sub(a, l.o))) < 1e-5 && (() => { const s = dot(sub(a, l.o), l.d), t = dot(sub(b, l.o), l.d); return Math.max(s, t) >= l.s - 1e-4 && Math.min(s, t) <= l.t + 1e-4; })());
    if (!on) { out.push({ o: a, d, s: 0, t: len(sub(b, a)) }); continue; }
    const s = dot(sub(a, on.o), on.d), t = dot(sub(b, on.o), on.d);
    on.s = Math.min(on.s, s, t); on.t = Math.max(on.t, s, t);
  }
  return out.map((l) => ({ closed: false, points: [add(l.o, mul(l.d, l.s)), add(l.o, mul(l.d, l.t))] }));
}
