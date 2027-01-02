// surface-mesh.js: a drawing of a surface (surface-shapes.js) as a mesh, and what is counted on it (pure: no page, no GL).
//
//   meshOf(shape, k)  -> { pos, nrm, tri, chartOf, signs, grids, weld, centre, radius, place, up }
//       pos, nrm      Float32Array(3n): the points and their normals, in the stage's axes (z up, as here), turned so that the
//                     stage's home eye sees the drawing from where it is best seen, its middle at the origin and all of
//                     it within MODEL_R of there. A two-sided drawing with rims is wound so that its front (the
//                     figure's outside) is where the normal points; any other is lit from whichever side it is seen,
//                     and its normals' signs say nothing.
//       tri           Uint32Array(3m); chartOf: the chart of each triangle; signs: which way round each chart is drawn
//       grids         the charts as rows of points: [first point, rows, columns, closed, closed]
//       weld          for each point, the least of the points that are the same point of the SURFACE (a pole's row,
//                     a cross-cap's rim, two charts' common side). Points of a drawing that merely lie in the same
//                     place, where the surface passes through itself, stay apart.
//       place(p)      a point of the drawing's own axes (surface-shapes.js), where the mesh has it;   up: which way is up there, in the stage's axes
//       k             1, or ROUGH for a coarser one: for the small pictures, and two to eight times as fast to make
//       left          how much of the sheet is left to see at each point, 1 all and 0 none, where an end of it runs on for ever and fades; or null
//   kindOf(mesh)      -> { chi, rims, orientable, handles, cross }: which surface it is, counted on the welded mesh
//   rimsOf(mesh)      -> [{ closed: true, points }]: its rims, as lines along the mesh's own edge
//   edgesOn(shape)    -> [{ closed, points, cord }]: the same as they are drawn: a mirror's rail, or a cord where the drawing only ends
//   crossingsOf(mesh) -> [{ closed, points }]: where it passes through itself, as lines along the mesh's own crossing
//   seamsOf(shape)    -> the same lines as the stage draws them: the drawing's own where it knows them exactly
//   linesOf(shape)    -> the lines that lie on the sheet (its tiles, its circles), where the drawing has any
//   madeOf(shape, k)  -> all of this as the stage takes it: plain numbers and lists, that a worker can hand over

import { HOME_EYE } from './round-plate.js';
import { viewOf, axesOf } from './turn.js';
import { cross3 as cross, dot3 as dot, len3 as len, mix3, sub3 as sub } from './gl-math.js';

/** The stage's eye at home: its right, its up and the way to it, in the stage's own axes (z up: turn.js). */
export const homeEye = () => { const a = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el)); return { r: a.r, up: a.u, e: a.e }; };

/** How large a drawing stands: every one of them fills the ball of this radius about the origin (the figure's ball is 1). */
export const MODEL_R = 1.3;
const WELD = 1e-6;
/** The point i of a list that has three numbers to a point. */
const at3 = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
/** v, one more on the list the map keeps under k. */
const put = (map, k, v) => { const list = map.get(k); if (list) list.push(v); else map.set(k, [v]); };

/**
 * The turn that shows the stage's home eye what an eye at { az, el } (degrees, the drawing's own axes: z up) sees:
 * that eye's right, up and line of sight go to the stage's. seen(p): by those three; stage: from there into the stage's axes.
 */
function turnOf(eye) {
  const az = ((eye ? eye.az : 0) * Math.PI) / 180, el = ((eye ? eye.el : 0) * Math.PI) / 180;
  const r = [Math.cos(az), Math.sin(az), 0], e = [Math.cos(el) * Math.sin(az), -Math.cos(el) * Math.cos(az), Math.sin(el)], up = cross(e, r), H = homeEye();
  return { seen: (p) => [dot(r, p), dot(up, p), dot(e, p)], stage: ([x, y, z]) => [H.r[0] * x + H.up[0] * y + H.e[0] * z, H.r[1] * x + H.up[1] * y + H.e[1] * z, H.r[2] * x + H.up[2] * y + H.e[2] * z] };
}

const cache = new Map();

/** A drawing that comes as points and triangles (surface-level.js, surface-solid.js, …): the same record, each point its own unless `weld` says otherwise. */
function given(shape, k) {
  const { pos, nrm, tri, weld = null, ...more } = shape.mesh(k), n = pos.length / 3, turned = (shape.front || 1) < 0;
  const mesh = { id: shape.id, closed: !!shape.closed, pos: Float64Array.from(pos), nrm: Float64Array.from(nrm), tri: Uint32Array.from(tri), chartOf: new Int32Array(tri.length / 3), signs: new Int8Array([1]), grids: [], weld: weld ? Int32Array.from(weld) : Int32Array.from({ length: n }, (_, i) => i), ...more };
  if (turned) {
    for (let t = 0; t < mesh.tri.length; t += 3) { const v = mesh.tri[t + 1]; mesh.tri[t + 1] = mesh.tri[t + 2]; mesh.tri[t + 2] = v; }
    for (let i = 0; i < mesh.nrm.length; i++) mesh.nrm[i] = -mesh.nrm[i];
  }
  return mesh;
}

/** How fine a drawing's mesh is for its small picture, 64 px across: half as fine as on the stage. */
export const ROUGH = 0.5;
/** The mesh of a drawing. It is made once and kept: nothing in it depends on the page. (A maker that takes no number has one mesh for both.) frame: another mesh's of the same drawing, to stand just where that one does. */
export function meshOf(shape, k = 1, frame = null) {
  if (shape.mesh && !shape.mesh.length) k = 1;
  const key = k === 1 ? shape.id : `${shape.id}|${k}`;
  if (cache.has(key)) return cache.get(key);
  const own = shape.mesh ? given(shape, k) : sewn(shape, k);
  // (asked before it is turned: the drawing knows its own axes)
  if (shape.cut) own.cut = Uint8Array.from({ length: own.pos.length / 3 }, (_, i) => (shape.cut(at3(own.pos, i)) ? 1 : 0));
  const mesh = framed(own, shape.eye, frame);
  cache.set(key, mesh);
  return mesh;
}

/** A drawing that comes as charts, sewn together where they meet. */
function sewn(shape, fine = 1) {
  const charts = shape.charts(),
    // (of a coarser one, one chart has `fine` times as many points in all: half as many each way showed corners in an outline 26 px across. Several have half as many each way, so that their sides still meet point for point)
    thin = charts.length > 1 ? fine : Math.sqrt(fine), pos = [], nrm = [], tri = [], chartOf = [], grids = [], border = [], left = charts.some((c) => c.left) ? [] : null;
  const parent = [];
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const union = (i, j) => { i = find(i); j = find(j); if (i !== j) parent[Math.max(i, j)] = Math.min(i, j); };
  charts.forEach((c, ci) => {
    const [u0, u1] = c.u, [v0, v1] = c.v, [nu, nv] = fine === 1 ? c.n : c.n.map((n) => Math.max(4, 2 * Math.round((thin * n) / 2))), loopU = !!c.wrapU;
    if ((c.across1 || c.turnU) && (c.across1 ? nu : nv) % 2) throw new Error(`surface-mesh: chart ${c.name} of ${shape.id} needs an even count`);
    const cols = loopU ? nu : nu + 1, rows = c.wrapV ? nv : nv + 1, base = pos.length / 3;
    const uAt = (i) => u0 + ((u1 - u0) * i) / nu, vAt = (j) => v0 + ((v1 - v0) * j) / nv, hu = (0.25 * (u1 - u0)) / nu, hv = (0.25 * (v1 - v0)) / nv;
    const normalAt = (u, v) => {
      const n = cross(sub(c.f(u + hu, v), c.f(u - hu, v)), sub(c.f(u, v + hv), c.f(u, v - hv))), l = len(n);
      return l > 1e-14 ? [n[0] / l, n[1] / l, n[2] / l] : null;
    };
    for (let j = 0; j < rows; j++) {
      const pole = c.pole0 && j === 0;
      let poleN = null;
      if (pole) {
        // (a pole has one normal: that of the points round it)
        const s = [0, 0, 0];
        for (let i = 0; i < nu; i++) { const n = normalAt(uAt(i), v0 + 2 * hv); if (n) { s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; } }
        const l = len(s) || 1;
        poleN = [s[0] / l, s[1] / l, s[2] / l];
      }
      for (let i = 0; i < cols; i++) {
        const u = uAt(i), v = vAt(j), p = c.f(u, v), n = poleN || normalAt(u, v) || normalAt(u, v + (j === 0 ? hv : -hv)) || [0, 0, 1];
        parent.push(pos.length / 3);
        pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]);
        if (left) left.push(c.left ? c.left(u, v) : 1);
      }
    }
    const id = (i, j) => {
      if (c.wrapV) j = ((j % nv) + nv) % nv;
      if (i === nu && c.wrapU) i = 0;
      return base + j * cols + i;
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = id(i, j), b = id(i + 1, j), e = id(i, j + 1), d = id(i + 1, j + 1);
      if (!(c.pole0 && j === 0)) { tri.push(a, b, e); chartOf.push(ci); }
      tri.push(b, d, e); chartOf.push(ci);
    }
    grids.push([base, rows, cols, !!c.wrapV, !!c.wrapU]);
    if (c.pole0) for (let i = 1; i < cols; i++) union(base, base + i);
    if (c.across1) for (let i = 0; i < nu / 2; i++) union(id(i, nv), id(i + nu / 2, nv));
    // (a tube that closes turned over: each point of its last column is a point of its first. They are one point of
    // the surface and two of the mesh: the sheet arrives there with its other side out, and a normal shared by both
    // columns would be turned over half way along the last row of triangles: a line of no light)
    if (c.turnU) for (let j = 0; j < nv; j++) union(id(nu, j), id(0, nv / 2 - j));
    if (!shape.closed || shape.weld) {
      if (!c.wrapV) for (let i = 0; i < cols; i++) border.push(base + i, base + nv * cols + i);
      if (!loopU && !c.turnU) for (let j = 0; j < rows; j++) border.push(base + j * cols, base + j * cols + nu);
    }
  });
  // two charts' common side: its points are in the same place (a drawing with rims, or an opt-in multi-chart closed manifold, welds matching chart borders)
  if (border.length) {
    const cells = new Map(), key = (x, y, z) => `${x},${y},${z}`;
    for (const v of border) {
      const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2], qx = Math.round(x / (8 * WELD)), qy = Math.round(y / (8 * WELD)), qz = Math.round(z / (8 * WELD));
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        for (const w of cells.get(key(qx + dx, qy + dy, qz + dz)) || []) if (Math.abs(pos[3 * w] - x) < WELD && Math.abs(pos[3 * w + 1] - y) < WELD && Math.abs(pos[3 * w + 2] - z) < WELD) union(v, w);
      }
      put(cells, key(qx, qy, qz), v);
    }
  }
  const n = pos.length / 3, weld = new Int32Array(n);
  for (let i = 0; i < n; i++) weld[i] = find(i);
  const mesh = { id: shape.id, closed: !!shape.closed, pos: Float64Array.from(pos), nrm: Float64Array.from(nrm), tri: new Uint32Array(tri), chartOf: new Int32Array(chartOf), signs: new Int8Array(charts.length).fill(1), grids, weld, left };
  if (!shape.closed || shape.weld) wind(mesh, shape.front || 1);
  if (shape.fair) smoothed(mesh, Math.max(1, Math.round(shape.fair * thin * thin)));
  return mesh;
}

/**
 * A sheet put together from flat pieces and twisted strips (Conway's strange surfaces), its creases smoothed out: each point toward the middle of its neighbours and most of the way back, `times` over
 * (Taubin, A signal processing approach to fair surface design, 1995), a rim's along the rim. Its light is that of the faces round it then.
 */
function smoothed(mesh, times) {
  const { pos, nrm, tri, weld } = mesh, { edges, endsOf } = edgesOf(mesh), near = new Map(), rim = new Map(), P = Float64Array.from(pos);
  for (const [k, uses] of edges) { const [a, b] = endsOf(k); for (const [p, q] of [[a, b], [b, a]]) put(uses.length === 1 ? rim : near, p, q); }
  const all = [...new Set(weld)].filter((v) => near.has(v) || rim.has(v)), list = all.map((v) => rim.get(v) ?? near.get(v)), to = new Float64Array(3 * all.length);
  for (let t = 0; t < times; t++) for (const by of [0.5, -0.53]) {
    all.forEach((v, i) => { const N = list[i]; for (let k = 0; k < 3; k++) { let s = 0; for (const q of N) s += P[3 * q + k]; to[3 * i + k] = P[3 * v + k] + by * (s / N.length - P[3 * v + k]); } });
    all.forEach((v, i) => { for (let k = 0; k < 3; k++) P[3 * v + k] = to[3 * i + k]; });
  }
  for (let v = 0; v < weld.length; v++) for (let k = 0; k < 3; k++) pos[3 * v + k] = P[3 * weld[v] + k];
  // (a sheet with one side has points that are one and are lit two ways: each face counts for a point the way that point was lit)
  const round = new Map(), was = Float64Array.from(nrm);
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]].map((v) => at3(pos, v)), n = cross(sub(b, a), sub(c, a));
    for (let k = 0; k < 3; k++) put(round, weld[tri[t + k]], n);
  }
  for (let v = 0; v < weld.length; v++) {
    const m = at3(was, v), s = [0, 0, 0];
    for (const n of round.get(weld[v]) ?? []) { const w = dot(n, m) < 0 ? -1 : 1; for (let k = 0; k < 3; k++) s[k] += w * n[k]; }
    const l = len(s);
    if (l > 1e-14) for (let k = 0; k < 3; k++) nrm[3 * v + k] = s[k] / l;
  }
}

/** The mesh as the stage has it: the side it is best seen from (`eye`) to the stage's home eye, its middle at the origin, and as large as every other drawing. */
function framed(mesh, eye, frame) {
  const n = mesh.pos.length / 3, { seen, stage } = turnOf(eye), P = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) P.set(seen(at3(mesh.pos, i)), 3 * i);
  if (!frame) {
    // (its middle is the middle of the picture that this eye has of it: a flower with three petals stood beside it, by the middle of its own axes)
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    // (what has faded away is no part of the picture)
    const seenAt = (i) => !mesh.left || mesh.left[Math.floor(i / 3)] >= 0.2;
    for (let i = 0; i < 3 * n; i++) { const k = i % 3; if (!seenAt(i)) continue; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    let far = 0;
    for (let i = 0; i < 3 * n; i += 3) if (seenAt(i)) far = Math.max(far, Math.hypot(P[i] - mid[0], P[i + 1] - mid[1], P[i + 2] - mid[2]));
    frame = { mid, size: MODEL_R / (far || 1) };
  }
  const { mid, size } = mesh.frame = frame, put = (x, y, z) => stage([(x - mid[0]) * size, (y - mid[1]) * size, (z - mid[2]) * size]);
  mesh.place = (p) => put(...seen(p)); mesh.up = stage(seen([0, 0, 1]));
  for (let i = 0; i < n; i++) {
    const p = put(P[3 * i], P[3 * i + 1], P[3 * i + 2]), q = stage(seen(at3(mesh.nrm, i)));
    mesh.pos[3 * i] = p[0]; mesh.pos[3 * i + 1] = p[1]; mesh.pos[3 * i + 2] = p[2];
    mesh.nrm[3 * i] = q[0]; mesh.nrm[3 * i + 1] = q[1]; mesh.nrm[3 * i + 2] = q[2];
  }
  mesh.pos = Float32Array.from(mesh.pos); mesh.nrm = Float32Array.from(mesh.nrm);
  mesh.centre = [0, 0, 0];
  mesh.radius = MODEL_R;
  return mesh;
}

/** Every edge of the welded mesh: Map a * n + b (a < b, welded points, of n) -> [{ t: triangle, way: +1 from a to b, -1 back }]. (By a number: by the words 'a,b' a mesh of 14,000 triangles took a tenth of a second.) */
function edgesOf(mesh) {
  const { tri, weld } = mesh, n = weld.length, edges = new Map(), live = [];
  for (let t = 0; t < tri.length / 3; t++) {
    const a = weld[tri[3 * t]], b = weld[tri[3 * t + 1]], c = weld[tri[3 * t + 2]];
    if (a === b || b === c || a === c) continue;                            // (a sliver at a pole)
    live.push(t);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) put(edges, p < q ? p * n + q : q * n + p, { t, way: p < q ? 1 : -1 });
  }
  return { edges, live, endsOf: (k) => [Math.floor(k / n), k % n] };
}

/**
 * Which way round each chart is drawn: turned to agree with chart 0 (front: +1 its own way) wherever that can be done,
 * one common side at a time. What cannot agree is a seam, where the front of one chart meets the back of the next: a
 * two-sided drawing has none. Triangles and normals of a chart that is turned are turned here.
 */
function wind(mesh, front) {
  const { chartOf, signs, tri, nrm } = mesh, links = [], edges = signs.length > 1 ? edgesOf(mesh).edges : new Map();
  for (const uses of edges.values()) {
    if (uses.length !== 2) continue;
    const p = chartOf[uses[0].t], q = chartOf[uses[1].t];
    if (p !== q) links.push({ p, q, rel: uses[0].way !== uses[1].way ? 1 : -1 });
  }
  const seen = new Uint8Array(signs.length), queue = [0];
  signs[0] = front; seen[0] = 1;
  while (queue.length) {
    const p = queue.shift();
    for (const l of links) {
      if (l.p !== p && l.q !== p) continue;
      const q = l.p === p ? l.q : l.p;
      if (!seen[q]) { seen[q] = 1; signs[q] = signs[p] * l.rel; queue.push(q); }
    }
  }
  const turned = new Uint8Array(nrm.length / 3);
  for (let t = 0; t < tri.length / 3; t++) {
    if (signs[chartOf[t]] > 0) continue;
    const b = tri[3 * t + 1]; tri[3 * t + 1] = tri[3 * t + 2]; tri[3 * t + 2] = b;
    for (let k = 0; k < 3; k++) { const v = tri[3 * t + k]; if (!turned[v]) { turned[v] = 1; nrm[3 * v] *= -1; nrm[3 * v + 1] *= -1; nrm[3 * v + 2] *= -1; } }
  }
}

/**
 * Which surface the drawing is, counted on its welded mesh: Euler's number, the rims, and whether it has two sides.
 * From those: handles (two-sided) or cross-caps (one-sided). Throws where the mesh is no surface (an edge with three
 * faces, a rim that branches).
 */
export function kindOf(mesh) {
  const { edges, live, endsOf } = edgesOf(mesh), { tri, weld } = mesh, points = new Set();
  for (const t of live) for (let k = 0; k < 3; k++) points.add(weld[tri[3 * t + k]]);
  const rimAt = new Map();
  for (const [k, uses] of edges) {
    if (uses.length > 2) throw new Error(`surface-mesh: ${mesh.id}: the edge ${endsOf(k)} has ${uses.length} faces`);
    if (uses.length === 1) for (const v of endsOf(k)) rimAt.set(v, (rimAt.get(v) || 0) + 1);
  }
  for (const [v, deg] of rimAt) if (deg !== 2) throw new Error(`surface-mesh: ${mesh.id}: its rim branches at ${v}`);
  const rims = rimsOf(mesh).length, chi = points.size - edges.size + live.length;
  // two sides: every triangle can be given a way round so that each edge is run both ways
  const way = new Map([[live[0], 1]]), queue = [live[0]], next = new Map();
  for (const uses of edges.values()) if (uses.length === 2) for (const [x, y] of [[uses[0], uses[1]], [uses[1], uses[0]]]) put(next, x.t, { t: y.t, rel: x.way !== y.way ? 1 : -1 });
  let orientable = true;
  while (queue.length) {
    const t = queue.shift();
    for (const { t: s, rel } of next.get(t) || []) {
      if (!way.has(s)) { way.set(s, way.get(t) * rel); queue.push(s); } else if (way.get(s) !== way.get(t) * rel) orientable = false;
    }
  }
  if (way.size !== live.length) throw new Error(`surface-mesh: ${mesh.id} is in more than one piece`);
  const rest = 2 - chi - rims;
  return { chi, rims, orientable, handles: orientable ? rest / 2 : 0, cross: orientable ? 0 : rest };
}

/** Chains of segments (pairs of point numbers) as lines: closed ones, and open ones that end where lines meet or stop. */
function chains(pairs, at) {
  const near = new Map();
  pairs.forEach(([a, b], k) => { put(near, a, k); put(near, b, k); });
  const used = new Uint8Array(pairs.length), lines = [];
  const walk = (from, k) => {
    const line = [from];
    let v = from;
    for (;;) {
      used[k] = 1;
      v = pairs[k][0] === v ? pairs[k][1] : pairs[k][0];
      line.push(v);
      const on = near.get(v).filter((e) => !used[e]);
      if (near.get(v).length !== 2 || !on.length) break;
      k = on[0];
    }
    return line;
  };
  for (const [v, list] of near) if (list.length !== 2) for (const k of list) if (!used[k]) lines.push({ closed: false, points: walk(v, k) });
  pairs.forEach((pair, k) => { if (!used[k]) { const line = walk(pair[0], k); line.pop(); lines.push({ closed: true, points: line }); } });
  return lines.map((l) => ({ closed: l.closed, points: l.points.map(at) }));
}

/** The rims: closed lines along the mesh's edge. */
export function rimsOf(mesh) {
  if (mesh.rims) return mesh.rims;
  const { edges, endsOf } = edgesOf(mesh), pairs = [];
  for (const [k, uses] of edges) if (uses.length === 1) pairs.push(endsOf(k));
  mesh.rims = chains(pairs, (v) => at3(mesh.pos, v));
  return mesh.rims;
}

/** From here on a line shows its corners (as the cosine of a turn: 4 degrees), and from here on it has them (20 degrees). */
const SHOWS = 0.9976, CORNER = 0.94;
/**
 * A line as a tube along it is to look. It ran along the edge of a sheet, 50 pixels a step on a tablet, and showed a corner at every point: a step that turns by more than 4 degrees at either end is halved, twice over, on
 * the curve that its neighbours lie on. A corner of its own, of 20 degrees and more, the line keeps, turned round within `near` of it: a tube is pinched where it turns at a point, and thin all along a side that ends in two.
 */
export function rounder({ closed, points, ...more }, near = 0.03) {
  let P = points;
  for (let t = 0; t < 2; t++) {
    const n = P.length, at = (i) => (closed ? P[(i + n) % n] : P[i]), bends = [], ways = [], Q = [];
    for (let i = 0; i < n; i++) {
      const a = at(i - 1) && sub(P[i], at(i - 1)), b = at(i + 1) && sub(at(i + 1), P[i]), la = a ? len(a) : 0, lb = b ? len(b) : 0;
      bends.push(la && lb ? dot(a, b) / (la * lb) : -1);
      // (the way of the circle through the three points)
      const w = la && lb ? mix3(b.map((x) => x / lb), a.map((x) => x / la), lb / (la + lb)) : [0, 0, 0], l = len(w) || 1;
      ways.push(w.map((x) => x / l));
    }
    for (let i = 0; i < n; i++) {
      Q.push(P[i]);
      const j = (i + 1) % n, q = at(i + 1);
      if (!q || Math.min(bends[i], bends[j]) < CORNER || Math.min(bends[i], bends[j]) > SHOWS) continue;
      // (a straight step beside a much shorter one that bends: an edge that runs into a fold. It stays straight)
      if (Math.max(bends[i], bends[j]) > 0.9998 && len(sub(q, P[i])) > 3 * len(bends[i] < bends[j] ? sub(P[i], at(i - 1)) : sub(at(i + 2), q))) continue;
      const by = len(sub(q, P[i])) / 8;
      Q.push([0, 1, 2].map((k) => (P[i][k] + q[k]) / 2 + by * (ways[i][k] - ways[j][k])));
    }
    P = Q;
  }
  const n = P.length, bend = (p, q, r) => { const a = sub(q, p), b = sub(r, q), l = len(a) * len(b); return l ? dot(a, b) / l : 1; }, Q = [];
  for (let i = 0; i < n; i++) {
    const p = closed ? P[(i + n - 1) % n] : P[i - 1], q = P[i], r = closed ? P[(i + 1) % n] : P[i + 1];
    if (!p || !r || bend(p, q, r) >= CORNER) { Q.push(q); continue; }
    const from = mix3(q, p, Math.min(0.4, near / len(sub(p, q)))), to = mix3(q, r, Math.min(0.4, near / len(sub(r, q))));
    for (const u of [0, 0.25, 0.5, 0.75, 1]) Q.push(mix3(mix3(from, q, u), mix3(q, to, u), u));
  }
  return { ...more, closed, points: Q };
}

/**
 * The rims as they are drawn: [{ closed, points, cord }]. A rim is a mirror's. But where the sheet ends only because the drawing does (`cut`, surface-shapes.js) it runs on, along a cord; and where nothing of it is left to
 * see (`left`) it has no edge. So one rim may be drawn in pieces: a ramp that climbs for ever has a mirror along either side, and is cut off below and above.
 */
export function edgesOn(shape, k = 1) {
  const mesh = meshOf(shape, k), { cut, left } = mesh;
  if (shape.closed) return [];
  if (!cut && !left) return rimsOf(mesh);
  const { edges, endsOf } = edgesOf(mesh), rails = [], cords = [];
  for (const [key, uses] of edges) {
    if (uses.length !== 1) continue;
    const [a, b] = endsOf(key);
    if (!left || left[a] > 0.02 || left[b] > 0.02) (cut?.[a] && cut[b] ? cords : rails).push([a, b]);
  }
  return [rails, cords].flatMap((pairs, i) => chains(pairs, (v) => at3(mesh.pos, v)).map((l) => ({ ...l, cord: i === 1 })));
}

/** Where two triangles cross: the two ends of the segment they share, or null. (Möller's intervals on the line of the two planes.) */
function crossOf(P, a, b) {
  const A = a.map((v) => at3(P, v)), B = b.map((v) => at3(P, v));
  const nA = cross(sub(A[1], A[0]), sub(A[2], A[0])), nB = cross(sub(B[1], B[0]), sub(B[2], B[0]));
  const dB = B.map((p) => dot(nA, sub(p, A[0]))), dA = A.map((p) => dot(nB, sub(p, B[0])));
  const side = (d) => (d[0] > 0 && d[1] > 0 && d[2] > 0) || (d[0] < 0 && d[1] < 0 && d[2] < 0);
  if (side(dA) || side(dB)) return null;
  const D = cross(nA, nB), dd = dot(D, D);
  if (dd < 1e-24) return null;                                              // (in one plane: no line)
  const span = (T, d) => {
    const out = [];
    for (let k = 0; k < 3; k++) {
      const p = T[k], q = T[(k + 1) % 3], dp = d[k], dq = d[(k + 1) % 3];
      if ((dp > 0) !== (dq > 0)) out.push(mix3(p, q, dp / (dp - dq)));
    }
    return out.length === 2 ? out : null;
  };
  const sa = span(A, dA), sb = span(B, dB);
  if (!sa || !sb) return null;
  const t = (p) => dot(D, p), ta = sa.map(t).sort((x, y) => x - y), tb = sb.map(t).sort((x, y) => x - y), lo = Math.max(ta[0], tb[0]), hi = Math.min(ta[1], tb[1]);
  if (!(hi - lo > 1e-9 * Math.sqrt(dd))) return null;
  const o = sa[0], to = t(o), at = (x) => [o[0] + (D[0] * (x - to)) / dd, o[1] + (D[1] * (x - to)) / dd, o[2] + (D[2] * (x - to)) / dd];
  return [at(lo), at(hi)];
}

/**
 * Where the drawing passes through itself: every pair of its triangles that cross and are not neighbours on the
 * surface, their segments joined into lines. A line ends where three sheets meet, or where the crossing ends in a pinch.
 */
export function crossingsOf(mesh) {
  if (mesh.crossings) return mesh.crossings;
  const { pos: P, tri, weld } = mesh, m = tri.length / 3, N = 28;
  const lo = [0, 1, 2].map((k) => mesh.centre[k] - mesh.radius - 1e-6), size = (2 * mesh.radius + 2e-6) / N, cellOf = (x, k) => Math.max(0, Math.min(N - 1, Math.floor((x - lo[k]) / size)));
  const cells = new Map(), box = new Float64Array(6 * m);
  for (let t = 0; t < m; t++) {
    for (let k = 0; k < 3; k++) {
      const x = P[3 * tri[3 * t] + k], y = P[3 * tri[3 * t + 1] + k], z = P[3 * tri[3 * t + 2] + k];
      box[6 * t + k] = Math.min(x, y, z); box[6 * t + 3 + k] = Math.max(x, y, z);
    }
    const c0 = [0, 1, 2].map((k) => cellOf(box[6 * t + k], k)), c1 = [0, 1, 2].map((k) => cellOf(box[6 * t + 3 + k], k));
    for (let x = c0[0]; x <= c1[0]; x++) for (let y = c0[1]; y <= c1[1]; y++) for (let z = c0[2]; z <= c1[2]; z++) put(cells, (x * N + y) * N + z, t);
  }
  const done = new Set(), ends = [], pairs = [], where = new Map();
  // (a point of the crossing, numbered: the ends of neighbouring segments are the same point, on a triangle's edge)
  const numberOf = (p) => {
    const q = p.map((x) => Math.round(x / (8 * WELD)));
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const w of where.get(`${q[0] + dx},${q[1] + dy},${q[2] + dz}`) || []) if (Math.abs(ends[w][0] - p[0]) < WELD && Math.abs(ends[w][1] - p[1]) < WELD && Math.abs(ends[w][2] - p[2]) < WELD) return w;
    }
    put(where, `${q[0]},${q[1]},${q[2]}`, ends.length);
    ends.push(p);
    return ends.length - 1;
  };
  const w = new Int32Array(3 * m);
  for (let i = 0; i < 3 * m; i++) w[i] = weld[tri[i]];
  for (const list of cells.values()) {
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const s = list[x], t = list[y], s6 = 6 * s, t6 = 6 * t, s3 = 3 * s, t3 = 3 * t;
      if (box[s6] > box[t6 + 3] || box[t6] > box[s6 + 3] || box[s6 + 1] > box[t6 + 4] || box[t6 + 1] > box[s6 + 4] || box[s6 + 2] > box[t6 + 5] || box[t6 + 2] > box[s6 + 5]) continue;
      // (neighbours on the surface share a point of it)
      const a0 = w[s3], a1 = w[s3 + 1], a2 = w[s3 + 2], b0 = w[t3], b1 = w[t3 + 1], b2 = w[t3 + 2];
      if (a0 === b0 || a0 === b1 || a0 === b2 || a1 === b0 || a1 === b1 || a1 === b2 || a2 === b0 || a2 === b1 || a2 === b2) continue;
      const key = s * m + t;
      if (done.has(key)) continue;
      done.add(key);
      const seg = crossOf(P, [tri[s3], tri[s3 + 1], tri[s3 + 2]], [tri[t3], tri[t3 + 1], tri[t3 + 2]]);
      if (!seg) continue;
      const i = numberOf(seg[0]), j = numberOf(seg[1]);
      if (i !== j) pairs.push([i, j]);
    }
  }
  mesh.crossings = chains(pairs, (v) => ends[v]);
  return mesh.crossings;
}

/**
 * A crossing as a line to draw. Two flat triangles cross along a straight piece, so the mesh's crossing bends a little
 * at every edge of either sheet, and some of its pieces are very short: a rail laid along it shows each of them. Points
 * nearer than `step` to the one before are left out, and the rest are eased towards their neighbours (the ends of an
 * open line stay).
 */
function eased(line, step = 0.012, times = 3) {
  const src = line.points, pts = [src[0]], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (let i = 1; i < src.length; i++) if (d(src[i], pts[pts.length - 1]) >= step || (!line.closed && i === src.length - 1)) pts.push(src[i]);
  if (!line.closed && pts.length > 2 && d(pts[pts.length - 1], pts[pts.length - 2]) < step / 2) pts.splice(pts.length - 2, 1);
  if (line.closed && pts.length > 3 && d(pts[pts.length - 1], pts[0]) < step / 2) pts.pop();
  let cur = pts;
  const n = cur.length;
  for (let t = 0; t < times && n > 2; t++) {
    cur = cur.map((p, i) => {
      if (!line.closed && (i === 0 || i === n - 1)) return p;
      const a = cur[(i + n - 1) % n], b = cur[(i + 1) % n];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, (a[2] + 2 * p[2] + b[2]) / 4];
    });
  }
  return { closed: line.closed, points: cur };
}

/**
 * The lines the stage draws where a closed drawing passes through itself: the drawing's own, where it knows them
 * exactly (`seams`, in its own axes), or the mesh's crossing, eased.
 */
export function seamsOf(shape, k = 1) {
  const mesh = meshOf(shape, k);
  // (on a sheet with a rim they are not looked for: Plücker's conoid knows its own)
  if (!shape.closed && !shape.seams) return [];
  if (!mesh.seams) mesh.seams = shape.seams ? shape.seams().map((l) => ({ closed: !!l.closed, points: l.points.map(mesh.place) })) : crossingsOf(mesh).map((l) => eased(l));
  return mesh.seams;
}

/** The lines that a drawing has on its sheet, as the mesh has it: [{ closed, points }]. They say nothing of the surface but how it is tiled, or what lies straight on it. */
export function linesOf(shape, k = 1) {
  const mesh = meshOf(shape, k);
  if (!mesh.lines) mesh.lines = shape.lines ? shape.lines().map((l) => ({ closed: !!l.closed, points: l.points.map(mesh.place) })) : [];
  return mesh.lines;
}

/** The triangles of a mesh that are all there, and those that fade where an end of it runs on for ever: { tri, fades: { at, tri } or null }, at: the middle of them. The stage lays these over all the rest (gl3.js). */
function apart({ pos, tri, left }) {
  if (!left) return { tri, fades: null };
  const whole = [], faded = [];
  for (let k = 0; k < tri.length; k += 3) { const t = [tri[k], tri[k + 1], tri[k + 2]]; (t.every((v) => left[v] >= 1) ? whole : faded).push(...t); }
  if (!faded.length) return { tri, fades: null };
  return { tri: Uint32Array.from(whole), fades: { at: [0, 1, 2].map((i) => faded.reduce((sum, v) => sum + pos[3 * v + i], 0) / faded.length), tri: Uint32Array.from(faded) } };
}

/**
 * A drawing as the stage takes it (gl3-model.js, emitModel): its mesh, its rims, the lines on its sheet and those where it passes through itself, in plain numbers and lists. fine: there is no finer one of it. flat: it has
 * faces, edges and corners (surface-solid.js).
 */
export function madeOf(shape, k = 1, frame = null) {
  const mesh = meshOf(shape, k, frame), { pos, nrm, left = null, flat = false, centre, radius, up } = mesh, { tri, fades } = apart(mesh);
  return {
    id: shape.id, closed: !!shape.closed, sides: shape.sides, both: !!shape.both, ends: !!shape.ends, flat, fine: k === 1 || !!(shape.mesh && !shape.mesh.length),
    pos, nrm, tri, fades, left, centre, radius, up, rims: edgesOn(shape, k).map((rim) => rounder(rim)), lines: linesOf(shape, k), seams: seamsOf(shape, k),
  };
}
