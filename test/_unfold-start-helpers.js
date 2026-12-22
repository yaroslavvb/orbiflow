// _unfold-start-helpers.js — what the tests of the first leg of Unfold share (unfold-starts.test.js,
// unfold-starts-slid.test.js, unfold-ball.test.js):
// a surface's unfolding, the page's figure of it and the sheet's place on that figure, as page.js makes them; that
// figure as the page draws it, in triangles; and how far a set of points is from a set of triangles.
import { buildUnfold, canUnfold, mapUnfold } from '../src/unfold.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead, leadLook, leadSecondsOf, FADE_SECONDS } from '../src/unfold-first-leg.js';
import { neckProfile, HORN_LOG } from '../src/unfold-lead.js';
import { hypUnfoldKey } from '../src/unfold-hyp.js';
import { sphUnfoldKey } from '../src/unfold-sph.js';
import { openUnfoldKey } from '../src/unfold-open.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf, setTw, setLen } from '../src/model.js';
import { build, retarget } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { buildExtendedMesh } from '../src/gl3-mesh.js';
import { FAMOUS } from '../src/famous-data.js';

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Every surface of the catalogue, by its signature in plain letters, once each. */
export const CATALOGUE = [...new Set(FAMOUS.entries.map((e) => e.ascii || e.sig))];

/** The key of a surface's unfolding, as page-guests.js has it (unfoldKey), or null. */
export function unfoldKeyOf(m) {
  const key = m.kind === 'H' ? hypUnfoldKey(sigOf(m)) : m.kind === 'S' ? sphUnfoldKey(sigOf(m)) : m.kind !== 'E' ? null
    : !m.euclid ? '2222' : m.st && (m.st.frieze || m.st.rosette) ? openUnfoldKey(sigOf(m)) : m.st ? m.st.key : null;
  return key && canUnfold(key) ? key : null;
}
/** A surface by its signature as typed: { sig, S: its unfolding or null, fig: the page's figure, pl: the sheet's place on it, endless: a rosette or a frieze (unfold-open.js) }. */
export function surfaceOf(sig) {
  const m = makeModel(parseSignature(sig)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
  const fig = { pose: pose(build(view), view), feats: featuresOf(m) }, key = unfoldKeyOf(m), S = key ? buildUnfold(key) : null;
  if (S) mapUnfold(S, 1);
  return { sig, S, fig, pl: S ? placeOnFigure(S, fig) : null, endless: !!(m.st && (m.st.frieze || m.st.rosette)) };
}
const kept = new Map();
/** The same, kept for the next test that asks. */
export const keptSurface = (sig) => { if (!kept.has(sig)) kept.set(sig, surfaceOf(sig)); return kept.get(sig); };

/** A surface whose unfolding is kept, its figure with the Twist of every cut at `twist` and its Length `longer` than at home, as the page moves them. */
export function slidTo(sig, twist, longer = 0) {
  const home = keptSurface(sig), viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }), m = makeModel(parseSignature(sig)), L = build(viewOf(m));
  for (const c of cutsOf(m)) { setTw(m, c.id, twist, true); if (longer) setLen(m, c.id, c.len + longer, true); }
  const view = viewOf(m), fig = { pose: pose(retarget(L, view), view), feats: home.fig.feats };
  mapUnfold(home.S, 1);
  return { ...home, fig, pl: placeOnFigure(home.S, fig) };
}

/** It begins with a plain fade of two shapes: no point of the sheet has a start of its own, and the sheet is not the figure itself. */
export const plainFade = (pl) => !pl.sets && !pl.exact;
export const fadeSeconds = (pl) => leadSecondsOf(pl) === FADE_SECONDS;

/** Every point of the sheet in the world, at the place w of the first leg. */
export function sheetAt({ S, pl }, w) {
  mapLead(S, pl, w);
  const out = new Float64Array(3 * S.n), q = [0, 0, 0], p = [0, 0, 0];
  for (let v = 0; v < S.n; v++) { for (let i = 0; i < 3; i++) p[i] = S.pos[3 * v + i]; pl.toWorld(p, q); out.set(q, 3 * v); }
  mapUnfold(S, 1);
  return out;
}

// ---- the figure, as the page draws it ----------------------------------------------------------------------------------

const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/**
 * The page's figure in triangles: { P: the points, T: the triangles, seen: the numbers of the points that stand on the
 * figure's outside }. A ball less the foot of every end on it, its spikes, horns, necks, bells, crowns and pinched caps,
 * a handle's tube, a plate or a tube. The lines (a mirror's red rail, a seam) are no part of it.
 */
export function figureMesh(ps) {
  const P = [], T = [], seen = [], TAU = 2 * Math.PI;
  const revolve = (c, a, rings, n, keep = null) => {
    const e1 = unit(Math.abs(a[2]) < 0.9 ? [a[1], -a[0], 0] : [0, a[2], -a[1]]), e2 = cross(a, e1), b = P.length / 3, ok = [];
    for (const r of rings) for (let j = 0; j < n; j++) {
      const cs = r.B * Math.cos((TAU * j) / n), sn = r.B * Math.sin((TAU * j) / n), d = [0, 1, 2].map((i) => a[i] * r.A + e1[i] * cs + e2[i] * sn);
      ok.push(!keep || keep(d)); if (ok[ok.length - 1]) seen.push(P.length / 3); P.push(c[0] + d[0], c[1] + d[1], c[2] + d[2]);
    }
    for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < n; j++) {
      const p0 = k * n + j, p1 = k * n + ((j + 1) % n), q0 = p0 + n, q1 = p1 + n;
      for (const t of [[p0, q0, p1], [p1, q0, q1]]) if (t.some((v) => ok[v])) T.push(b + t[0], b + t[1], b + t[2]);
    }
  };
  for (const p of ps.pieces) {
    if (p.shape) continue;
    const R = p.R, ends = p.ends || [], foot = (e) => (e.kind === 'spike' ? e.th0 : e.thB), clear = ends.map((e) => [e.dir, Math.cos(foot(e))]);
    revolve(p.c, [0, 0, 1], span(0, Math.PI, 48).map((a) => ({ A: R * Math.cos(a), B: R * Math.sin(a) })), 96, (d) => clear.every(([u, c]) => dot(d, u) < R * c));
    for (const e of ends) {
      if (e.kind === 'cross') continue;                                       // (drawn below, by the page's own code)
      if (e.kind === 'spike') revolve(p.c, e.dir, span(0, 1, 28).map((s) => { const g = e.th0 * (e.cusp ? Math.exp(-HORN_LOG * s) : s), r = R + e.h * Math.pow(e.cusp ? s : 1 - s, 1.5); return { A: r * Math.cos(g), B: r * Math.sin(g) }; }), 32);
      else {
        const f = neckProfile(R, e);
        revolve(p.c, e.dir, span(f.foot, f.rim, 28).map((g) => ({ A: f.at(g) * Math.cos(g), B: f.at(g) * Math.sin(g) })), 48);
        if (e.flare && e.bell && e.bell.rings) revolve(p.c, e.dir, e.bell.rings.map((r) => ({ A: e.rimH + e.rimR * r.A, B: e.rimR * r.B })), 48);
      }
    }
  }
  for (const tb of ps.tubes || []) {
    // (a handle: rings of its radius across its line, as gl3.js's tube has them: the line's own direction at each of its points)
    const L = tb.path, n = L.length, K = 32, b = P.length / 3, D = L.map((q, i) => unit(i === 0 ? tb.a.dir : i === n - 1 ? tb.b.dir.map((x) => -x) : sub(L[i + 1], L[i - 1]))), side = unit(cross(D[0], sub(L[n - 1], L[0])));
    L.forEach((q, i) => { const e1 = unit(cross(D[i], side)), e2 = cross(D[i], e1); for (let j = 0; j < K; j++) { const a = (TAU * j) / K; seen.push(P.length / 3); P.push(...[0, 1, 2].map((m) => q[m] + tb.rho * (Math.cos(a) * e1[m] + Math.sin(a) * e2[m]))); } });
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < K; j++) { const p0 = b + i * K + j, p1 = b + i * K + ((j + 1) % K); T.push(p0, p0 + K, p1, p1, p0 + K, p1 + K); }
  }
  // the plates, the tubes, the pinched caps and the crowns: the page's own mesh, less its lines
  // (a line's points are of the kind 3 with a 0 before it: the band is of that kind too, with a 1)
  const X = buildExtendedMesh(ps), b = P.length / 3, line = (v) => X.verts[12 * v + 11] === 3 && X.verts[12 * v + 10] === 0;
  for (let v = 0; v < X.verts.length / 12; v++) { if (!line(v)) seen.push(P.length / 3); P.push(X.verts[12 * v], X.verts[12 * v + 1], X.verts[12 * v + 2]); }
  for (let i = 0; i < X.idx.length; i += 3) if (!line(X.idx[i])) T.push(b + X.idx[i], b + X.idx[i + 1], b + X.idx[i + 2]);
  return { P, T, seen };
}

/** How far a point is from the nearest of some triangles: (P, T) -> (x, y, z) => the distance. They are kept in boxes of the side `box`. */
export function nearestOf(P, T, box = 0.06) {
  const grid = new Map(), m = T.length / 3, stamp = new Int32Array(m).fill(-1), B = 512, key = (i, j, k) => ((i + B) * 1024 + (j + B)) * 1024 + (k + B), at = (x) => Math.floor(x / box);
  let asked = 0, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < m; t++) {
    const b0 = [0, 0, 0], b1 = [0, 0, 0];
    for (let i = 0; i < 3; i++) { const a = P[3 * T[3 * t] + i], b = P[3 * T[3 * t + 1] + i], c = P[3 * T[3 * t + 2] + i]; b0[i] = at(Math.min(a, b, c)); b1[i] = at(Math.max(a, b, c)); lo[i] = Math.min(lo[i], b0[i]); hi[i] = Math.max(hi[i], b1[i]); }
    for (let i = b0[0]; i <= b1[0]; i++) for (let j = b0[1]; j <= b1[1]; j++) for (let k = b0[2]; k <= b1[2]; k++) { const q = key(i, j, k), l = grid.get(q); if (l) l.push(t); else grid.set(q, [t]); }
  }
  const far = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) + 2;
  return (x, y, z) => {
    const i0 = at(x), j0 = at(y), k0 = at(z);
    let best = Infinity;
    asked++;
    for (let r = 0; r <= far + 64; r++) {
      if (best <= (r - 1) * box) break;
      for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
        const edge = Math.abs(i - i0) === r || Math.abs(j - j0) === r;
        for (let k = k0 - r; k <= k0 + r; k += edge ? 1 : 2 * r || 1) {
          const l = grid.get(key(i, j, k));
          if (l) for (const t of l) if (stamp[t] !== asked) { stamp[t] = asked; best = Math.min(best, toTriangle(x, y, z, P, 3 * T[3 * t], 3 * T[3 * t + 1], 3 * T[3 * t + 2])); }
        }
      }
    }
    return best;
  };
}
/** The distance from a point to a triangle: to its inside where the point is over it, else to the nearest of its sides. */
function toTriangle(x, y, z, P, a, b, c) {
  const ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az, wx = x - ax, wy = y - ay, wz = z - az;
  const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz, det = uu * vv - uv * uv;
  if (det > 1e-18) {
    const s = (vv * wu - uv * wv) / det, t = (uu * wv - uv * wu) / det;
    if (s >= 0 && t >= 0 && s + t <= 1) return Math.hypot(wx - s * ux - t * vx, wy - s * uy - t * vy, wz - s * uz - t * vz);
  }
  const side = (px, py, pz, dx, dy, dz) => { const q = dx * dx + dy * dy + dz * dz, f = q > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / q)) : 0; return Math.hypot(px - f * dx, py - f * dy, pz - f * dz); };
  return Math.min(side(wx, wy, wz, ux, uy, uz), side(wx, wy, wz, vx, vy, vz), side(wx - ux, wy - uy, wz - uz, vx - ux, vy - uy, vz - uz));
}

/**
 * The sheet's start beside the figure, in the radius of the figure's frame: how far its points stand off the figure
 * (off), and how far the figure's points are from the sheet (bare: what the sheet leaves uncovered), the farthest of
 * them. Of either some `most` points are tried, evenly through their list.
 */
export function startOnFigure(o, most = 900) {
  const { fig, S } = o, R = fig.pose.radius, F = figureMesh(fig.pose), A = sheetAt(o, 0), toFig = nearestOf(F.P, F.T, 0.045 * R), toSheet = nearestOf(A, S.M.tri, 0.045 * R);
  const some = (n, at) => { let d = 0; const step = Math.max(1, n / most); for (let i = 0; i < n; i += step) d = Math.max(d, at(Math.floor(i))); return d / R; };
  return {
    off: some(S.n, (v) => toFig(A[3 * v], A[3 * v + 1], A[3 * v + 2])),
    bare: some(F.seen.length, (i) => { const v = 3 * F.seen[i]; return toSheet(F.P[v], F.P[v + 1], F.P[v + 2]); }),
  };
}

/** The place w of the first leg at which the sheet has gone the share f of its way (unfold-first-leg.js, leadLook: shape). */
export function placeAt(pl, f) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const w = (lo + hi) / 2; if (leadLook(pl, w).shape < f) lo = w; else hi = w; }
  return f <= 0 ? 0 : hi;
}
/** The lines that go round each end of a tube or of a ball with necks, its mirrors and waists: the least of how wide they are on the way, over how wide at its narrower end. */
export const narrowest = (o, steps = 12) => {
  const { S, pl } = o, lines = S.edges.filter((e) => e.mirror || e.open), wide = [];
  for (let i = 0; i <= steps; i++) {
    mapLead(S, pl, placeAt(pl, i / steps));
    wide.push(lines.map((e) => { let w = 0; const n = e.out.length / 3, at = (j) => [e.out[3 * j], e.out[3 * j + 1], e.out[3 * j + 2]]; for (let a = 0; a < n; a += 3) for (let b = a + 3; b < n; b += 3) w = Math.max(w, len(sub(at(a), at(b)))); return w * pl.sc; }));
  }
  mapUnfold(S, 1);
  return Math.min(...lines.map((_, j) => Math.min(...wide.map((w) => w[j])) / Math.min(wide[0][j], wide[steps][j])));
};

/**
 * The way from the start to the closed sheet, in eleven even steps: how far its points go, the farthest and on the mean,
 * in the radius of the figure's frame; and the share of the sheet's area that is turned over between two of the steps, in
 * the worst of them and in all. (By area, not by a count: a fine mesh has many small triangles where the sheet is steep.)
 */
export function wayOf(o, steps = 11) {
  const { S, fig, pl } = o, R = fig.pose.radius, t = S.M.tri, m = t.length / 3, gone = new Float64Array(S.n);
  const normals = (A) => {
    const N = new Float64Array(3 * m), p = (v, i) => A[3 * v + i];
    for (let j = 0; j < m; j++) { const [a, b, c] = [t[3 * j], t[3 * j + 1], t[3 * j + 2]], q = [p(a, 0), p(a, 1), p(a, 2)]; N.set(cross([p(b, 0) - q[0], p(b, 1) - q[1], p(b, 2) - q[2]], [p(c, 0) - q[0], p(c, 1) - q[1], p(c, 2) - q[2]]), 3 * j); }
    return N;
  };
  let was = sheetAt(o, 0), last = normals(was), worst = 0, turned = 0;
  for (let i = 1; i <= steps; i++) {
    const A = sheetAt(o, placeAt(pl, i / steps)), now = normals(A);
    for (let v = 0; v < S.n; v++) gone[v] += Math.hypot(A[3 * v] - was[3 * v], A[3 * v + 1] - was[3 * v + 1], A[3 * v + 2] - was[3 * v + 2]);
    was = A;
    let over = 0, all = 0;
    for (let j = 0; j < 3 * m; j += 3) { const q = Math.hypot(now[j], now[j + 1], now[j + 2]) + Math.hypot(last[j], last[j + 1], last[j + 2]); all += q; if (last[j] * now[j] + last[j + 1] * now[j + 1] + last[j + 2] * now[j + 2] < 0) over += q; }
    worst = Math.max(worst, over / all); turned += over / all; last = now;
  }
  return { most: Math.max(...gone) / R, mean: gone.reduce((a, b) => a + b, 0) / S.n / R, worst, turned };
}
