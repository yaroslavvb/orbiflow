// open-glue.js — what is glued to what along the border of a sheet that stands closed, and the motions of the pattern over it. Pure: no DOM, no GL.
//
// What Unfold's cut (open-sheet.js) asks of the closed figure. All that goes through a whole border is in steps (in-steps.js): `rest` is what a step ends by.
//
//   gluedOf(X, edges, near, pinch, cell, known, rest)   edge -> the edge that stands where it does
//   across(plane, tri, P, Q, pairs)                      the motion over the edges `pairs`
//   runsOf(plane, tri, P, pairs, round, rest)            a border part by part, a motion each
//   alongPinch(pinch, p, q, near)                        is that way along a cross-cap's line
//   sewn(X, some, near)                                  points that stand at one place have one number
//   fromLine(p, line)                                    how far a point is from a line of points
//   wayOf(plane, a, b, c)                                which way round three places run

import { apply } from './hyp.js';
import { PLANES, onto } from './three-planes.js';

/** Two points of the closed figure are one where they stand so near together, as a share of its size: more than its numbers err by, and less than the end of a horn is wide. */
export const NEAR = 3e-6;

/** Points that stand at one place of the figure have one number: found through a grid. Only `some` are asked. */
export function sewn(X, some, near) {
  const id = new Int32Array(X.length / 3).fill(-1), grid = new Map(), k = 1 / (4 * near), key = (a, b, c) => ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) | 0;
  for (const i of some) {
    const x = X[3 * i], y = X[3 * i + 1], z = X[3 * i + 2], a = Math.round(x * k), b = Math.round(y * k), c = Math.round(z * k);
    let found = -1;
    for (let u = -1; u <= 1 && found < 0; u++) for (let v = -1; v <= 1 && found < 0; v++) for (let w = -1; w <= 1 && found < 0; w++) { const l = grid.get(key(a + u, b + v, c + w)); if (l) for (const j of l) if (Math.hypot(X[3 * j] - x, X[3 * j + 1] - y, X[3 * j + 2] - z) < near) { found = id[j]; break; } }
    id[i] = found < 0 ? i : found;
    const h = key(a, b, c), l = grid.get(h);
    if (l) l.push(i); else grid.set(h, [i]);
  }
  return id;
}

/** How far a point is from a line of points (3 numbers each). */
export function fromLine(p, line) {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = p[0] - a[0], vy = p[1] - a[1], vz = p[2] - a[2], l = ux * ux + uy * uy + uz * uz, t = l ? Math.max(0, Math.min(1, (ux * vx + uy * vy + uz * vz) / l)) : 0, x = vx - t * ux, y = vy - t * uy, z = vz - t * uz, d = x * x + y * y + z * z;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Which way round three places run, as twice the size of their triangle: by what the second and the third are farther than the first, so that it is told far out in the plane too, where the numbers are large. */
export function wayOf(plane, a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return a[0] * (uy * vz - uz * vy) + a[1] * (uz * vx - ux * vz) + a[2] * (ux * vy - uy * vx);
}

/**
 * Does the way from p to q on the closed figure go along a cross-cap's line (`pinch`)? There the sheet passes through itself, and what is glued runs the same way round: two sides that
 * run against each other stand together there too, the front's and the back's, and do not belong together.
 */
export const alongPinch = (pinch, p, q, near) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 40 * near && pinch.some((r) => fromLine(p, r) < 20 * near && fromLine(q, r) < 20 * near);

/** So far apart, as a share of its size, may the two sides of a seam stand on a figure and be glued: beside a mirror with an odd number of corners. */
const ODD = 0.09;

/**
 * What is glued to what along the border of a sheet that stands closed at X: edge -> the edge that stands where it does, { a, b, f, k, over }, its ends in the same
 * order. Four stand together where a cross-cap passes through itself (`pinch`: those lines), and each goes with the one that runs the same way round; `over`: there the
 * sheet comes back turned over. At the end of a horn more stand together than belong together. There the cell tells: a seam of the front lies upon the back's in the
 * cell's own frame (`cell`: the points' places in it, where the sheet is a cell and its mirror images). And where front and back do not quite meet on the figure it
 * tells too: beside a mirror with an odd number of corners. known: what `evened` (open-even.js) has told already: `a,b` -> [a, b] on the other side.
 */
export function* gluedOf(X, edges, near, pinch, cell, known, rest) {
  const n = X.length / 3, id = sewn(X, new Set(edges.flatMap((e) => [e.a, e.b])), near), by = new Map(), out = new Map(), after = new Map(edges.map((e) => [e.a, e])), before = new Map(edges.map((e) => [e.b, e]));
  yield* rest();
  const at = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]], apart = (i, j) => Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]);
  const crosses = (e) => alongPinch(pinch, at(e.a), at(e.b), near);
  // full: edge -> { o, along (the two run the same way round, and not against each other), over }
  const full = new Map(), glue = (e, o, along, over = false) => { full.set(e, { o, along, over }); full.set(o, { o: e, along, over }); };
  // the gluing goes on as it came: past a glued edge, with the next one of the side it is glued to. (Along a seam that the cell tells of, as far as it runs straight there)
  const upon = cell ? yield* cellPairs(cell, edges, rest) : new Map(), lies = (e, o) => !!upon.get(e)?.includes(o);
  const straight = (a, b, c) => { const l = PLANES[1].line(cell[a], cell[b]), p = cell[c]; return Math.abs(p[0] * l[0] + p[1] * l[1] - p[2] * l[2]) < 0.2 * chord(cell[b], p); };
  function* goOn(queue) {
    for (let c = 0; queue.length; c++) {
      const e = queue.pop(), { o, along, over } = full.get(e), seam = !along && lies(e, o);
      if (!(c & 31)) yield* rest();
      for (const ahead of [true, false]) {
        const x = ahead ? after.get(e.b) : before.get(e.a), y = along === ahead ? after.get(o.b) : before.get(o.a);
        if (!x || !y || x === y || full.has(x) || full.has(y) || (!along && crosses(x))) continue;
        const far = along ? Math.max(apart(x.a, y.a), apart(x.b, y.b)) : Math.max(apart(x.a, y.b), apart(x.b, y.a));
        // (along a cross-cap's line no farther apart than the edge itself is long: where the line runs out into a point the border goes on round it, and so would the gluing)
        if (seam ? !(lies(x, y) && far < ODD * (near / NEAR) && (ahead ? straight(e.a, e.b, x.b) : straight(e.b, e.a, x.a))) : far > (over ? Math.min(40 * near, Math.max(2.5 * near, 0.3 * apart(x.a, x.b))) : 40 * near)) continue;
        glue(x, y, along, over); queue.push(x);
      }
    }
  }
  if (known) {
    const run = new Map(edges.map((e) => [`${e.a},${e.b}`, e]));
    let c = 0;
    for (const e of edges) { const o = known.get(`${e.a},${e.b}`), y = o && (run.get(`${o[1]},${o[0]}`) || run.get(`${o[0]},${o[1]}`)); if (y && y !== e && !full.has(e) && !full.has(y)) glue(e, y, y.a === o[0], y.a === o[0] && crosses(e)); if (!(++c & 63)) yield* rest(); }
  }
  for (const e of edges) { if (full.has(e)) continue; const a = id[e.a], b = id[e.b]; if (a === b) continue; const key = a < b ? a * n + b : b * n + a, l = by.get(key); if (l) l.push(e); else by.set(key, [e]); }
  yield* rest();
  // (a cross-cap's line runs out into a point, and by it more stand together than belong together: those with a length first, and from them on to the others)
  const crossed = [...by.values()].filter((l) => l.length === 4 && pinch.some((r) => fromLine(at(l[0].a), r) + fromLine(at(l[0].b), r) < 1e4 * near)), long = (l) => apart(l[0].a, l[0].b) > 40 * near;
  for (const some of [crossed.filter(long), crossed.filter((l) => !long(l))]) {
    for (const l of some) for (const e of l) { const same = l.filter((o) => o !== e && id[o.a] === id[e.a]); if (same.length === 1 && !full.has(e) && !full.has(same[0])) glue(e, same[0], true, true); }
    yield* goOn([...full].filter(([, { over }]) => over).map(([e]) => e));
  }
  // (two that stand together where all is so near together that the cell has to say yes to it: not said, not glued)
  const crowded = (e, o) => !lies(e, o) && (upon.get(e) || []).some((u) => Math.max(apart(e.a, u.b), apart(e.b, u.a)) < 40 * near), fresh = [];
  for (const [e, o, ...more] of by.values()) {
    const along = !!o && id[e.a] === id[o.a];
    if (!o || more.length || full.has(e) || full.has(o) || (!along && crosses(e)) || crowded(e, o) || crowded(o, e)) continue;
    glue(e, o, along, along && crosses(e)); fresh.push(e);
  }
  yield* goOn(fresh);
  for (const [e, { o, along, over }] of full) out.set(e, { a: along ? o.a : o.b, b: along ? o.b : o.a, f: o.f, k: o.k, over });
  yield* rest();
  return out;
}

/** How far two vectors of the hyperboloid are from each other, by the chord. */
export const chord = (p, q) => { const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2]; return Math.sqrt(Math.abs(x * x + y * y - z * z)); };
/**
 * Of the edges, those that lie upon each other in the cell's frame and run opposite ways. A seam's front side lies upon its back side; and where the cell itself is cut,
 * the other side of the cut lies there too, and the front's. edge -> [edges]
 */
function* cellPairs(cell, edges, rest) {
  // (through a grid of the points that they begin at; two spots of it may have one number, and the chord tells)
  const STEP = 1e-3, grid = new Map(), out = new Map(), key = (x, y) => ((x * 73856093) ^ (y * 19349663)) | 0, spot = (v) => Math.round(v / STEP);
  for (const e of edges) { const p = cell[e.a], k = key(spot(p[0]), spot(p[1])), l = grid.get(k); if (l) l.push(e); else grid.set(k, [e]); }
  let c = 0;
  for (const e of edges) {
    const q = cell[e.b], x = spot(q[0]), y = spot(q[1]);
    let all = null;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const l = grid.get(key(x + u, y + v)); if (l) for (const o of l) if (o !== e && chord(q, cell[o.a]) + chord(cell[e.a], cell[o.b]) < 1e-4) (all ??= []).push(o); }
    if (all) out.set(e, all);
    if (!(++c & 31)) yield* rest();
  }
  return out;
}

/** The third corner of an edge's triangle. */
const beyond = (tri, { a, b, f }) => { for (let k = 0; k < 3; k++) { const c = tri[3 * f + k]; if (c !== a && c !== b) return c; } return a; };

/**
 * The motion that carries the sheet beyond an edge to where it goes on past the edge on this side. `P`: places on this side, `Q` beyond; pairs: the edges, on
 * this side and beyond, that are one on the figure, their ends in the same order. The longest way between two of their points tells it best.
 */
export function across(plane, tri, P, Q, pairs) {
  const pts = pairs.flatMap(({ e, o }) => [[e.a, o.a], [e.b, o.b]]);
  // (two points as near the middle of the picture as there are, and a good way apart: far out in the plane the numbers are too large to tell a motion by)
  let u = pts[0], v = null, far = 0;
  for (const p of pts) if (P[p[0]][2] + Q[p[1]][2] < P[u[0]][2] + Q[u[1]][2]) u = p;
  for (const p of pts) { const d = plane.dist(P[u[0]], P[p[0]]), good = d < 2.2 ? d : 2.2 / d; if (good > far) { far = good; v = p; } }
  if (!(far > 1e-7)) return null;
  // Two motions do that, one of them turning over: the one that carries the other points over too. Where all of them lie on one line both do, and then it is the
  // one that lays the triangle beyond an edge beside the triangle on this side and not upon it (told best near the middle, where the numbers are small).
  const both = [1, -1].map((side) => onto(plane, P[u[0]], P[v[0]], Q[u[1]], Q[v[1]], side)), step = Math.max(1, Math.floor(pairs.length / 9)), some = pairs.filter((_, i) => !(i % step));
  const [plain, turned] = both.map((g) => some.reduce((s, { e, o }) => s + plane.dist(P[e.a], plane.unit(apply(g, Q[o.a]))) + plane.dist(P[e.b], plane.unit(apply(g, Q[o.b]))), 0));
  // (far out the numbers err by up to a hundred-thousandth: a difference as small as that says nothing)
  if (Math.max(plain, turned) > 1e-3 && Math.min(plain, turned) < 0.1 * Math.max(plain, turned)) return both[plain < turned ? 0 : 1];
  let over = 0;
  for (const { e, o } of some) {
    const long = plane.dist(P[e.a], P[e.b]);
    if (!(long > 1e-9)) continue;
    const here = plane.line(P[e.a], P[e.b]), x = P[e.a][2], y = Q[o.a][2];
    over += (Math.sign(plane.off(P[beyond(tri, e)], here) * plane.off(apply(both[0], Q[beyond(tri, o)]), here)) * long) / (plane.kappa > 0 ? (x * y) ** 2 : 1);
  }
  return both[over < 0 ? 0 : 1];
}

/** So far off, as a share of an edge's length, may a point lie where a motion puts it, and the motion still be the edge's own: a turn about its end, even a fortieth of a full one, moves it farther. */
export const FITS = 0.06;
/** An edge as short as this tells no motion. */
const DOT = 2e-4;

/**
 * A border part by part: its edges in order, `pairs[i]` = { e, o } as `across` takes them, o left out (or all of it) where nothing is glued. Edges one after another that
 * one motion carries over are a run. -> [{ at: [numbers of the edges], g, spare }], g null for a run of edges that are not glued; the first and the last are one run where
 * they fit. spare: [so many at its beginning, so many at its end] of its edges that have next to no length and are another side's, or glued to nothing.
 */
export function* runsOf(plane, tri, P, pairs, round, rest) {
  const N = pairs.length, glued = (i) => !!pairs[i]?.o, long = (i) => (pairs[i] ? plane.dist(P[pairs[i].e.a], P[pairs[i].e.b]) : Infinity), runs = [];
  const off = (g, i) => { const { e, o } = pairs[i]; return plane.dist(P[e.a], plane.unit(apply(g, P[o.a]))) + plane.dist(P[e.b], plane.unit(apply(g, P[o.b]))); };
  // (told by those of its edges that have a length: one of none at the end of a run may be the next one's)
  const motion = (at) => { const some = at.filter((i) => glued(i) && long(i) >= DOT), step = Math.max(1, Math.floor(some.length / 5)); return some.length ? across(plane, tri, P, P, some.filter((_, k) => !(k % step) || k === some.length - 1).map((i) => pairs[i])) : null; };
  let run = null;
  // (the motion of a run, by all of it: told anew each time that it is a half longer, or where the next edge does not fit)
  const tell = () => { if (run?.g && run.told !== run.at.length) { run.g = motion(run.at) || run.g; run.told = run.at.length; } };
  for (let i = 0; i < N; i++) {
    if (!(i & 15)) yield* rest();
    const l = long(i);
    // (an edge of no length says nothing: it goes with the one before it)
    if (l < DOT && run && (run.g || run.unsure)) { run.at.push(i); continue; }
    if (!glued(i)) { if (run && !run.g && !run.unsure) run.at.push(i); else { tell(); runs.push(run = { at: [i], g: null }); } continue; }
    if (l < DOT) { runs.push(run = { at: [i], g: null, unsure: true }); continue; }
    if (run && run.unsure) { run.at.push(i); run.g = motion([i]); run.unsure = !run.g; continue; }
    if (run?.g) {
      if (!(off(run.g, i) < FITS * l)) tell();
      if (off(run.g, i) < FITS * l) { run.at.push(i); if (run.at.length >= 1.5 * (run.told || 1)) tell(); continue; }
    }
    // (at the end of a horn two edges may be taken for one that are not as long: no motion does that)
    const g = motion([i]), is = !!g && off(g, i) < FITS * l;
    runs.push(run = { at: [i], g: is ? g : null, unsure: !g });
  }
  tell();
  if (round && runs.length > 1) {
    const a = runs[0], b = runs[runs.length - 1], first = a.at.find((i) => glued(i) && long(i) >= DOT);
    if ((!a.g && !b.g && !a.unsure && !b.unsure) || (b.g && a.g && first !== undefined && off(b.g, first) < FITS * long(first)) || a.unsure) { a.at = [...b.at, ...a.at]; a.g = b.g && motion(a.at); a.unsure = false; runs.pop(); }
  }
  // (an edge of next to no length between two sides is whose motion carries it over: so the two sides of a seam have the same ends)
  const strange = (g, i) => long(i) < DOT && !(glued(i) && off(g, i) < FITS * DOT);
  runs.forEach((a, k) => {
    const b = runs[(k + 1) % runs.length];
    if (a === b || !a.g || !b.g || (!round && k === runs.length - 1)) return;
    let c = 0;
    while (c < a.at.length - 1 && strange(a.g, a.at[a.at.length - 1 - c]) && !strange(b.g, a.at[a.at.length - 1 - c])) c++;
    if (c) b.at = [...a.at.splice(a.at.length - c), ...b.at];
  });
  return runs.map(({ at, g }) => {
    let a = 0, b = 0;
    if (g) { while (a < at.length - 1 && strange(g, at[a])) a++; while (b < at.length - 1 - a && strange(g, at[at.length - 1 - b])) b++; }
    return { at, g, spare: [a, b] };
  });
}
