// surface-level.js — a drawing given by an equation, f(x, y, z) = 0, as a mesh (pure: no page, no GL).
//
// Until Mon 28 Dec 2026 every drawing was sewn from charts, and a surface with handles was tubes put on hubs: each joint
// was a lump, and a tube's outline had corners (his words that day: "theta pretzel is a little awkward"). A surface that
// is where a smooth function is zero has no joints. Its points are put on it to the last digit, spread evenly along it,
// and lit by the function's own slope, so that a mesh of 10,000 points looks as smooth as the equation is.
//
//   levelMesh({ f, box, cells, keep, rounds }) -> { pos, nrm, tri }
//       f(x, y, z)   negative inside and positive outside; the surface's outside is where f grows
//       box          [[x, y, z], [x, y, z]]: where to look. The surface may not reach its walls, unless `keep` cuts it before
//       cells        how many cells the longest side of the box is cut into: a tube wants six of them across at the least
//       keep(x,y,z)  the surface is kept where this is not negative, and ends on a clean line where it is zero
//       rounds       how many times the points are spread evenly
//   within(box, by)  a `keep` for the inside of a box
//
// How: a point in every cell that the surface goes through, and a four-sided face for every edge of the lattice that it
// crosses (dual marching cubes). The function is asked where the surface may be, and nowhere else: first on every fourth point.

/** The slope of f at p, by halves of `h` to either side. */
function slope(f, x, y, z, h, out) {
  out[0] = (f(x + h, y, z) - f(x - h, y, z)) / (2 * h);
  out[1] = (f(x, y + h, z) - f(x, y - h, z)) / (2 * h);
  out[2] = (f(x, y, z + h) - f(x, y, z - h)) / (2 * h);
  return out;
}
const _g = [0, 0, 0], _k = [0, 0, 0];

/** The point P[o ..] is put on f = 0 along the slope, at most `most` a step. */
function settle(f, P, o, h, most, times) {
  for (let t = 0; t < times; t++) {
    const x = P[o], y = P[o + 1], z = P[o + 2], v = f(x, y, z);
    slope(f, x, y, z, h, _g);
    const gg = _g[0] * _g[0] + _g[1] * _g[1] + _g[2] * _g[2];
    if (!(gg > 1e-20)) return;
    let s = -v / gg;
    const far = Math.abs(s) * Math.sqrt(gg);
    if (far > most) s *= most / far;
    P[o] = x + s * _g[0]; P[o + 1] = y + s * _g[1]; P[o + 2] = z + s * _g[2];
    if (far < 1e-9) return;
  }
}
/** The point P[o ..] is put where f = 0 and g = 0 both: the shortest step that does both. */
function settleOnRim(f, g, P, o, h, most, times = 6) {
  for (let t = 0; t < times; t++) {
    const x = P[o], y = P[o + 1], z = P[o + 2], v = f(x, y, z), w = g(x, y, z);
    slope(f, x, y, z, h, _g); slope(g, x, y, z, h, _k);
    const a = _g[0] * _g[0] + _g[1] * _g[1] + _g[2] * _g[2], b = _g[0] * _k[0] + _g[1] * _k[1] + _g[2] * _k[2], c = _k[0] * _k[0] + _k[1] * _k[1] + _k[2] * _k[2], d = a * c - b * b;
    if (!(d > 1e-18 * a * c) || !(a > 0) || !(c > 0)) return;
    const s = (-v * c + w * b) / d, r = (v * b - w * a) / d;
    let dx = s * _g[0] + r * _k[0], dy = s * _g[1] + r * _k[1], dz = s * _g[2] + r * _k[2];
    const far = Math.hypot(dx, dy, dz);
    if (far > most) { const q = most / far; dx *= q; dy *= q; dz *= q; }
    P[o] = x + dx; P[o + 1] = y + dy; P[o + 2] = z + dz;
    if (far < 1e-9) return;
  }
}

export const within = ([lo, hi]) => (x, y, z) => Math.min(x - lo[0], hi[0] - x, y - lo[1], hi[1] - y, z - lo[2], hi[2] - z);

export function levelMesh({ f, box: [lo, hi], cells = 48, keep = null, rounds = 4 }) {
  const long = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), h = long / cells, S = 4;
  const N = [0, 1, 2].map((k) => S * Math.max(1, Math.ceil((hi[k] - lo[k]) / h / S - 1e-9))), [nx, ny, nz] = N, sx = nx + 1, sy = ny + 1;
  const o = [0, 1, 2].map((k) => (lo[k] + hi[k] - N[k] * h) / 2);           // (the lattice stands in the middle of the box)
  const at = (i, j, k) => (k * sy + j) * sx + i, val = new Float64Array(sx * sy * (nz + 1)).fill(NaN);
  const ask = (i, j, k) => { const q = at(i, j, k); let v = val[q]; if (v !== v) { v = f(o[0] + i * h, o[1] + j * h, o[2] + k * h); val[q] = v = v === 0 ? 1e-12 : v; } return v; };
  // the blocks of S x S x S cells that the surface may go through: f changes its sign there, or comes nearer to 0 than it changes over the block, its middle asked too (a thin plate between two layers of
  // corners has the same number at all eight of them)
  const bx = nx / S, by = ny / S, bz = nz / S, hot = new Uint8Array(bx * by * bz);
  for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
    let a = Infinity, b = -Infinity;
    for (let q = 0; q < 8; q++) { const v = ask(S * (i + (q & 1)), S * (j + ((q >> 1) & 1)), S * (k + (q >> 2))); if (v < a) a = v; if (v > b) b = v; }
    const c0 = ask(S * i + S / 2, S * j + S / 2, S * k + S / 2);
    if (c0 < a) a = c0; if (c0 > b) b = c0;
    if (a < 0 === b < 0 && Math.min(Math.abs(a), Math.abs(b)) > b - a) continue;
    for (let c = Math.max(0, k - 1); c <= Math.min(bz - 1, k + 1); c++) for (let d = Math.max(0, j - 1); d <= Math.min(by - 1, j + 1); d++) for (let e = Math.max(0, i - 1); e <= Math.min(bx - 1, i + 1); e++) hot[(c * by + d) * bx + e] = 1;
  }
  // a point in every cell that the surface goes through: the middle of where its edges are crossed. Where two sheets of it go through one cell (the two walls of a
  // cup), each has a point of its own: the crossed edges are told apart by which of them the surface joins on the cell's six sides.
  const P = [], quads = [], slot = new Int32Array(nx * ny * nz).fill(-1), own = [], V = new Float64Array(8), root = new Int8Array(12), X = new Float64Array(12);
  const top = (a) => { while (root[a] !== a) a = root[a]; return a; };
  for (let c = 0; c < bz; c++) for (let d = 0; d < by; d++) for (let e = 0; e < bx; e++) {
    if (!hot[(c * by + d) * bx + e]) continue;
    for (let k = S * c; k < S * (c + 1); k++) for (let j = S * d; j < S * (d + 1); j++) for (let i = S * e; i < S * (e + 1); i++) {
      let neg = 0;
      for (let q = 0; q < 8; q++) if ((V[q] = ask(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))) < 0) neg++;
      if (!neg || neg === 8) continue;
      for (let q = 0; q < 12; q++) { const a = V[FROM[q]], b = V[TO[q]]; root[q] = a < 0 === b < 0 ? -1 : q; X[q] = a / (a - b); }
      for (let t = 0; t < 24; t += 4) {
        const ab = SIDE_EDGE[t], bc = SIDE_EDGE[t + 1], cd = SIDE_EDGE[t + 2], da = SIDE_EDGE[t + 3], n0 = (root[ab] >= 0) + (root[bc] >= 0) + (root[cd] >= 0) + (root[da] >= 0);
        if (n0 === 2) root[top(root[ab] >= 0 ? ab : root[bc] >= 0 ? bc : cd)] = top(root[da] >= 0 ? da : root[cd] >= 0 ? cd : bc); else if (n0 === 4) {
          // (its corners are in and out by turns: the middle of the side says which two hang together)
          const inside = f(o[0] + (i + SIDE_MID[t]) * h, o[1] + (j + SIDE_MID[t + 1]) * h, o[2] + (k + SIDE_MID[t + 2]) * h) < 0, alone = V[SIDE_AT[t]] < 0 === inside ? 1 : 0;
          if (alone) { root[top(ab)] = top(bc); root[top(cd)] = top(da); } else { root[top(da)] = top(ab); root[top(bc)] = top(cd); }
        }
      }
      slot[(k * ny + j) * nx + i] = own.length / 12;
      const base = own.length;
      for (let q = 0; q < 12; q++) own.push(-1);
      for (let q = 0; q < 12; q++) {
        if (root[q] < 0 || top(q) !== q) continue;
        let x = 0, y = 0, z = 0, m = 0;
        for (let r = 0; r < 12; r++) { if (root[r] < 0 || top(r) !== q) continue; const a = FROM[r], ax = ALONG[r]; x += (a & 1) + (ax === 0 ? X[r] : 0); y += ((a >> 1) & 1) + (ax === 1 ? X[r] : 0); z += (a >> 2) + (ax === 2 ? X[r] : 0); m++; own[base + r] = P.length / 3; }
        P.push(o[0] + (i + x / m) * h, o[1] + (j + y / m) * h, o[2] + (k + z / m) * h);
      }
    }
  }
  // a face for every edge of the lattice that is crossed: the points of the four cells round it, counter-clockwise for who stands outside
  const pointOf = (i, j, k, q) => { if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return -1; const s = slot[(k * ny + j) * nx + i]; return s < 0 ? -1 : own[12 * s + q]; };
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const v = val[at(i, j, k)];
    if (v !== v) continue;
    for (let ax = 0; ax < 3; ax++) {
      if ((ax === 0 ? i : ax === 1 ? j : k) >= N[ax]) continue;
      const w = val[at(i + (ax === 0), j + (ax === 1), k + (ax === 2))];
      if (w !== w || v < 0 === w < 0) continue;
      const u = 16 * ax, at4 = (c) => pointOf(i + CELLS[u + c], j + CELLS[u + c + 1], k + CELLS[u + c + 2], CELLS[u + c + 3]), a = at4(0), b = at4(4), c = at4(8), d = at4(12);
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      if (v < 0) quads.push(a, b, c, d); else quads.push(a, d, c, b);
    }
  }
  // onto the surface, and evenly along it: each point toward the middle of those it is joined to, as far as that leads along the surface. (The slope is asked once a
  // round, to one side, where f is 0 already; and the way back onto the surface goes along it. That is a third of the questions of a slope for every step)
  const n = P.length / 3, pos = new Float64Array(P), e = 0.02 * h, nrm = new Float64Array(3 * n), sum = new Float64Array(3 * n), deg = new Uint8Array(n);
  const slopeAt = (v, x, y, z, w) => { const a = (f(x + e, y, z) - w) / e, b = (f(x, y + e, z) - w) / e, c = (f(x, y, z + e) - w) / e, g = a * a + b * b + c * c || 1; nrm[3 * v] = a / g; nrm[3 * v + 1] = b / g; nrm[3 * v + 2] = c / g; };   // (over its own square: what it takes to climb by 1)
  const climb = (v, w, most) => { let s = -w; const far = Math.abs(w) / Math.sqrt(1 / (nrm[3 * v] ** 2 + nrm[3 * v + 1] ** 2 + nrm[3 * v + 2] ** 2)); if (far > most) s *= most / far; for (let k = 0; k < 3; k++) pos[3 * v + k] += s * nrm[3 * v + k]; };
  for (let t = 0; t < 2; t++) for (let v = 0; v < n; v++) { const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2], w = f(x, y, z); slopeAt(v, x, y, z, w); climb(v, w, 0.7 * h); }
  for (let r = 0; r < rounds; r++) {
    sum.fill(0); deg.fill(0);
    for (let q = 0; q < quads.length; q += 4) for (let c = 0; c < 4; c++) {
      const a = quads[q + c], b = quads[q + ((c + 1) & 3)];
      for (let k = 0; k < 3; k++) { sum[3 * a + k] += pos[3 * b + k]; sum[3 * b + k] += pos[3 * a + k]; }
      deg[a]++; deg[b]++;
    }
    for (let v = 0; v < n; v++) {
      if (!deg[v]) continue;
      const o3 = 3 * v, dx = sum[o3] / deg[v] - pos[o3], dy = sum[o3 + 1] / deg[v] - pos[o3 + 1], dz = sum[o3 + 2] / deg[v] - pos[o3 + 2], gx = nrm[o3], gy = nrm[o3 + 1], gz = nrm[o3 + 2];
      const s = (dx * gx + dy * gy + dz * gz) / (gx * gx + gy * gy + gz * gz || 1);
      pos[o3] += 0.7 * (dx - s * gx); pos[o3 + 1] += 0.7 * (dy - s * gy); pos[o3 + 2] += 0.7 * (dz - s * gz);
      const x = pos[o3], y = pos[o3 + 1], z = pos[o3 + 2], w = f(x, y, z);
      if (r < rounds - 1) { slopeAt(v, x, y, z, w); climb(v, w, 0.5 * h); } else settle(f, pos, o3, e, 0.5 * h, 3);
    }
  }
  // each face in two, along the shorter way across
  const tri = [], d2 = (a, b) => (pos[3 * a] - pos[3 * b]) ** 2 + (pos[3 * a + 1] - pos[3 * b + 1]) ** 2 + (pos[3 * a + 2] - pos[3 * b + 2]) ** 2;
  for (let q = 0; q < quads.length; q += 4) {
    const a = quads[q], b = quads[q + 1], c = quads[q + 2], d = quads[q + 3];
    if (d2(a, c) <= d2(b, d)) tri.push(a, b, c, a, c, d); else tri.push(a, b, d, b, c, d);
  }
  const cut = keep ? kept(f, keep, Array.from(pos), tri, h) : { pos: Array.from(pos), tri };
  return lit(f, cut, e);
}
/** The edges of a cell: the two corners (bit 0: x, 1: y, 2: z) and the axis. Its sides: their corners in order round, the edges between them, and the middle. */
const EDGES = [], SIDES = [], ROUND = [];
for (let a = 0; a < 8; a++) for (let ax = 0; ax < 3; ax++) if (!(a & (1 << ax))) EDGES.push([a, a | (1 << ax), ax]);
const edgeOf = (a, b) => EDGES.findIndex((e) => e[0] === Math.min(a, b) && e[1] === Math.max(a, b));
for (let ax = 0; ax < 3; ax++) for (const s of [0, 1]) {
  const u = 1 << ((ax + 1) % 3), v = 1 << ((ax + 2) % 3), a = s << ax, at = [a, a | u, a | u | v, a | v], mid = [0.5, 0.5, 0.5];
  mid[ax] = s;
  SIDES.push({ at, edge: at.map((c, i) => edgeOf(c, at[(i + 1) & 3])), mid });
}
/** The four cells round an edge of the lattice along each axis, in order, and which of its edges it is to each. */
for (let ax = 0; ax < 3; ax++) {
  const u = (ax + 1) % 3, v = (ax + 2) % 3;
  ROUND.push([[1, 1], [0, 1], [0, 0], [1, 0]].map(([p, q]) => { const off = [0, 0, 0], c = (p << u) | (q << v); off[u] = -p; off[v] = -q; return [...off, edgeOf(c, c | (1 << ax))]; }));
}
// (the same as flat lists: the loops over the cells took two fifths of the time to make a mesh while they took these apart at every step)
const FROM = Int8Array.from(EDGES, (e) => e[0]), TO = Int8Array.from(EDGES, (e) => e[1]), ALONG = Int8Array.from(EDGES, (e) => e[2]), SIDE_AT = Int8Array.from(SIDES.flatMap((s) => s.at)), SIDE_EDGE = Int8Array.from(SIDES.flatMap((s) => s.edge)), SIDE_MID = Float64Array.from(SIDES.flatMap((s) => [...s.mid, 0])), CELLS = Int8Array.from(ROUND.flat(2));

/** What is left of a mesh where g is not negative, ended on g = 0. A point that is nearly there is moved onto it, so that no sliver is left. */
function kept(f, g, pos, tri, h) {
  const n = pos.length / 3, G = new Float64Array(n), e = 0.02 * h, near = 0.28 * h, touched = new Uint8Array(n);
  for (let v = 0; v < n; v++) G[v] = g(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]);
  for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) if (G[tri[t + c]] < 0 !== G[tri[t + ((c + 1) % 3)]] < 0) { touched[tri[t + c]] = 1; touched[tri[t + ((c + 1) % 3)]] = 1; }
  for (let v = 0; v < n; v++) {
    if (!touched[v]) continue;
    slope(g, pos[3 * v], pos[3 * v + 1], pos[3 * v + 2], e, _k);
    if (Math.abs(G[v]) > near * Math.hypot(_k[0], _k[1], _k[2])) continue;
    const was = [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]];
    settleOnRim(f, g, pos, 3 * v, e, 0.5 * h);
    if (Math.hypot(pos[3 * v] - was[0], pos[3 * v + 1] - was[1], pos[3 * v + 2] - was[2]) > 0.6 * h) { pos[3 * v] = was[0]; pos[3 * v + 1] = was[1]; pos[3 * v + 2] = was[2]; } else G[v] = 0;
  }
  const made = new Map(), out = [];
  const between = (a, b) => {
    const k = a < b ? `${a},${b}` : `${b},${a}`;
    if (made.has(k)) return made.get(k);
    const t = G[a] / (G[a] - G[b]), v = pos.length / 3;
    for (let c = 0; c < 3; c++) pos.push(pos[3 * a + c] + t * (pos[3 * b + c] - pos[3 * a + c]));
    settleOnRim(f, g, pos, 3 * v, e, 0.4 * h);
    made.set(k, v);
    return v;
  };
  for (let t = 0; t < tri.length; t += 3) {
    const T = [tri[t], tri[t + 1], tri[t + 2]], s = T.map((v) => (G[v] > 0 ? 1 : G[v] < 0 ? -1 : 0)), up = s.filter((x) => x > 0).length, down = s.filter((x) => x < 0).length;
    if (!up) continue;
    if (!down) { out.push(...T); continue; }
    const poly = [];
    for (let c = 0; c < 3; c++) { const a = T[c], b = T[(c + 1) % 3]; if (G[a] >= 0) poly.push(a); if ((G[a] > 0 && G[b] < 0) || (G[a] < 0 && G[b] > 0)) poly.push(between(a, b)); }
    for (let c = 2; c < poly.length; c++) out.push(poly[0], poly[c - 1], poly[c]);
  }
  return { pos, tri: out };
}

/** The points that a face uses, numbered anew, each lit by the slope of f. */
function lit(f, { pos, tri }, e) {
  const to = new Int32Array(pos.length / 3).fill(-1), p = [], nrm = [], out = new Uint32Array(tri.length);
  for (let t = 0; t < tri.length; t++) {
    const v = tri[t];
    if (to[v] < 0) {
      to[v] = p.length / 3;
      const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2];
      slope(f, x, y, z, e, _g);
      const l = Math.hypot(_g[0], _g[1], _g[2]) || 1;
      p.push(x, y, z); nrm.push(_g[0] / l, _g[1] / l, _g[2] / l);
    }
    out[t] = to[v];
  }
  return { pos: p, nrm, tri: out };
}
