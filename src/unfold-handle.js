// unfold-handle.js — Unfold for orientable surfaces with handles: cut handles open, ball unfolds like a book into a hyperbolic tile and Poincaré disc tiling. Pure: no DOM, no WebGL.

import { form, onSheet, mul, apply, inv, ident, reflection, rotation, boost, toDisc, toKlein, fromKlein, dist, classify, lineThrough, footOn, polygonArea, angleAt } from './vendor/folding/hyperbolic/h2.js';
import { rotLine } from './vendor/folding/hyperbolic/h3.js';
import { tangentialPolygon, polygonVertices } from './vendor/folding/hyperbolic/kaleido.js';
import { commaDiscs, printBox, RANGE_TEXELS } from './vendor/folding/hyperbolic/print.js';
import { OVER, TIMING } from './vendor/folding/hyperbolic/tiling.js';
import { hingeSchedule } from './vendor/folding/folds/hinge.js';
import { classColor, hexToRgb } from './vendor/folding/palette.js';
import { ballReach } from './unfold-lead.js';

const PI = Math.PI;
export const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };
export const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const smoother = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (10 + x * (6 * x - 15)));
const wrap = (a) => { let x = a % (2 * PI); if (x > PI) x -= 2 * PI; else if (x <= -PI) x += 2 * PI; return x; };

export const HANDLE = Object.freeze({
  depth: 0.27, round: 0.42, hole: 1.8, lean: (48 * PI) / 180, bend: 1.7, round0: 0.4, inward: 0.55, open: 0.5, plump: 0.56, book: 0.6, seconds: 7.6,
  handlesMost: 8, sidesMost: 44, orderMost: 99,
});
export const RINGS = Object.freeze({ least: 12, most: 24, per: 72, rows: 16 });
const NF = 48;

// Shared constants & helpers across unfold-handle.js, unfold-hyp.js, and unfold.js.
export const PRINT_SIZE = Object.freeze({ small: 512, large: 1024 });
export const UNFOLD_WIDTHS = Object.freeze({ edge: 4.5, crease: 1.6, axis: 2.2, cut: 1.9, copy: 1.1, copyMoving: 2.6, copyMirror: 2.2, rim: 1.3, waist: 1.7 });
export const EDGE_XRAY = 0.42, KALEIDO_EDGE_XRAY = 0.85, CREASE_GONE = 0.07;
export const EYE_PACE = 2.2, EYE_STEPS = 240, EYE_START = 0.015;
export const bakeDiscSize = (D) => (Math.tanh((Math.acosh(Math.max(1, D.centre[2])) + D.radius) / 2) > 0.55 ? PRINT_SIZE.large : PRINT_SIZE.small);

export function frameOf(pos, n, size) {
  if (!n) return null;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < 3 * n; k += 3) {
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
    if (px < x0) x0 = px; if (px > x1) x1 = px;
    if (py < y0) y0 = py; if (py > y1) y1 = py;
    if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r2 = 0;
  for (let k = 0; k < 3 * n; k += 3) {
    const dx = pos[k] - cx, dy = pos[k + 1] - cy, dz = pos[k + 2] - cz, d = dx * dx + dy * dy + dz * dz;
    if (d > r2) r2 = d;
  }
  return { center: [cx, cy, cz], radius: Math.sqrt(r2) || size };
}

export function initHypScene(scene, mapFn) {
  mapFn(scene, 0);
  scene.hyp.flat = { center: scene.frame.center.slice(), radius: scene.frame.radius };
  scene.size = scene.frame.radius / 0.7;
  return scene;
}

export function pushBaseEdges(lines, scene, k, look, seamColour) {
  const mx = scene.group.fold === 'disc' ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  const ink = look.ink || [0.1, 0.1, 0.12];
  // (an edge that is `open` is no edge of the surface: the sheet runs on there, and pales: unfold-open.js. A funnel's
  // waist is such an edge and a line of the surface too, the shortest way round the funnel: a thin line in ink,
  // as the page's own figure draws a waist: unfold-hyp.js.)
  for (const e of scene.edges) if (e.open && e.waist) lines.push({ points: e.out, color: ink, width: UNFOLD_WIDTHS.waist * Math.max(k, 0.85), alpha: 0.8, xray: EDGE_XRAY });
  for (const e of scene.edges) if (!e.mirror && !e.open) {
    const color = seamColour(e), width = UNFOLD_WIDTHS.edge * k;
    lines.push({ points: e.out, color, width, xray: EDGE_XRAY });
    if (e.arrowAlpha > 0) lines.push({ points: e.arrow, color, width, alpha: e.arrowAlpha, xray: EDGE_XRAY });
  }
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.edge * k, xray: mx });
}

export function finalizeEyeWay(eye, F0, F1) {
  const dc = [F1.c[0] - F0.c[0], F1.c[1] - F0.c[1], F1.c[2] - F0.c[2]], dl = Math.hypot(dc[0], dc[1], dc[2]);
  const dr = Math.max(F1.r, F0.r + dl) - F0.r, rho = (F0.r + dr) / F0.r;
  eye.F0 = F0; eye.dc = dc; eye.dr = dr; eye.rho = rho;
  return { dl, dr, rho, A: dl * dl - dr * dr, lg: Math.log(rho) };
}

export function smoothEyeWay(eye) {
  const g = eye.g, raw = Float32Array.from(g);
  for (let i = EYE_STEPS - 1; i >= 0; i--) g[i] = Math.max(g[i], g[i + 1] - EYE_PACE / EYE_STEPS);
  let M = 0;
  for (let i = 1; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; M = Math.max(M, (raw[i] * (u + EYE_START)) / (u * u)); }
  for (let i = 0; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; g[i] = Math.min(g[i], (M * u * u) / (u + EYE_START)); }
  eye.pace = M;
  return eye;
}

export function evalEyeFrame(E, place, u) {
  const x = clamp01(u) * EYE_STEPS, i = Math.min(EYE_STEPS - 1, Math.floor(x));
  const g = E.g[i] + (E.g[i + 1] - E.g[i]) * (x - i);
  if (!(g > 0)) return E.F0.home ? { c: place.home.c.slice(), r: place.home.r } : { c: place.toWorld(E.F0.c), r: E.F0.r * E.k * place.sc };
  const lam = E.rho > 1 + 1e-9 ? (Math.pow(E.rho, g) - 1) / (E.rho - 1) : g;
  return { c: place.toWorld([E.F0.c[0] + lam * E.dc[0], E.F0.c[1] + lam * E.dc[1], E.F0.c[2] + lam * E.dc[2]]), r: (E.F0.r + lam * E.dr) * E.k * place.sc };
}

// ---- the key ---------------------------------------------------------------------------------------------------------
const KEY = /^h:(o+)((?:\d+(?:\.\d+)*)?)$/;
/** { handles, cones } of a key, or null. */
export function handleParts(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  if (!m) return null;
  return { handles: m[1].length, cones: m[2] ? m[2].split('.').map(Number) : [] };
}
const worlds = new Map();
/** The geometry of a key (made once), or null: the cell, the tile, the mouths. */
export function handleWorld(key) {
  if (worlds.has(key)) return worlds.get(key);
  const parts = handleParts(key);
  let W = null;
  if (parts && parts.handles >= 1 && parts.handles <= HANDLE.handlesMost && parts.cones.every((n) => Number.isInteger(n) && n >= 2 && n <= HANDLE.orderMost)
    && 4 * parts.handles + parts.cones.length <= HANDLE.sidesMost) {
    try { W = makeWorld(key, parts); } catch { W = null; }
  }
  worlds.set(key, W);
  return W;
}
/**
 * The key of the surface with the signature `sig` (model.js, sigOf), or null: no handle; a mirror, a cross-cap, a
 * funnel or a cusp (an order that is not a number); the flat torus.
 */
export function handleUnfoldKey(sig) {
  if (!sig || sig.bad || sig.trivial || sig.cross || sig.funnels || sig.halfFunnels || sig.frieze || sig.rosette) return null;
  const g = sig.handles | 0, orders = sig.orders || [];
  if (!(g >= 1) || (sig.mirrors && sig.mirrors.length)) return null;
  if (!orders.every((x) => Number.isInteger(x) && x >= 2)) return null;
  const key = 'h:' + 'o'.repeat(g) + orders.join('.');
  return handleWorld(key) ? key : null;
}
export const canUnfoldHandle = (key) => typeof key === 'string' && key.charCodeAt(0) === 104 && key.charCodeAt(2) === 111 && !!handleWorld(key);

// ---- the cell and the tile ---------------------------------------------------------------------------------------------
/** The slide along the x axis that takes the origin the distance s along it. */
const slideX = (s) => { const c = Math.cosh(s), h = Math.sinh(s); return [c, 0, h, 0, 1, 0, h, 0, c]; };
const MIRROR_Y = Object.freeze(reflection([1, 0, 0]));       // the reflection in the y axis: the hinge's

function makeWorld(key, parts) {
  const g = parts.handles, cones = parts.cones, nc = cones.length;
  // the rim, counter-clockwise: after each cone point the stretch of rim that leaves it; for each handle a mouth, the
  // stretch under the handle, a mouth, and the stretch that leaves it. start: the order at the side's first corner.
  const sides = [];
  cones.forEach((n, i) => sides.push({ type: 'outer', start: n, cone: i, unit: -1, role: '' }));
  for (let u = 0; u < g; u++) {
    sides.push({ type: 'cuff', start: 2, cone: -1, unit: u, role: 'a' });
    sides.push({ type: 'inner', start: 2, cone: -1, unit: u, role: '' });
    sides.push({ type: 'cuff', start: 2, cone: -1, unit: u, role: 'b' });
    sides.push({ type: 'outer', start: 2, cone: -1, unit: u, role: '' });
  }
  const k = sides.length, poly = tangentialPolygon(sides.map((s) => s.start)), rho = poly.inradius, N = poly.normals;
  const V = polygonVertices(N), VK = V.map((v) => toKlein(v));
  const ch = Math.cosh(rho), sh = Math.sinh(rho);
  // where each side touches the circle: its direction from the middle, and the point
  const psi = N.map((n) => Math.atan2(-n[1], -n[0])), touch = psi.map((a) => [sh * Math.cos(a), sh * Math.sin(a), ch]);
  const hinge = nc + 1;                                        // the stretch under the first handle
  // the tile's frame: the hinge on the y axis, where it touches the circle at the origin, the cell to its left
  const A = mul(slideX(-rho), rotation(-psi[hinge])), Rc = rotation(-psi[hinge]);
  const VA = V.map((v) => apply(A, v)), NA = N.map((n) => apply(A, n)), flipX = (p) => [-p[0], p[1], p[2]];
  const cell = { k, sides, normals: N, verts: V, VK, rho, psi, touch, hinge, depth: 0 };
  const at = (i) => ((hinge + i) % k + k) % k;
  // ---- the mouths ----
  const mouths = [], lenOf = (s) => dist(V[s], V[(s + 1) % k]);
  for (let s = 0; s < k; s++) {
    if (sides[s].type !== 'cuff') continue;
    const a = sides[s].role === 'a', Pin = a ? V[(s + 1) % k] : V[s], Pout = a ? V[s] : V[(s + 1) % k];
    mouths.push({ index: mouths.length, side: s, unit: sides[s].unit, role: sides[s].role, n: N[s], Pin, Pout, len: lenOf(s), mid: onSheet([Pin[0] + Pout[0], Pin[1] + Pout[1], Pin[2] + Pout[2]]) });
  }
  const depth = HANDLE.depth * Math.min(...mouths.map((m) => m.len));
  cell.depth = depth;
  // ---- the tile: the cell's corners off the hinge, and their mirror images ----
  const Wv = [];
  for (let i = 2; i <= k - 1; i++) Wv.push(VA[at(i)]);
  for (let i = k - 1; i >= 2; i--) Wv.push(flipX(VA[at(i)]));
  const ne = 2 * k - 4, RS = NA.map((n) => reflection(n));
  // the axis of each handle: the line through the middle of the circle and the middle of the stretch under it
  const axis = [], unitOf = [];
  for (let u = 0; u < g; u++) {
    const inner = sides.findIndex((s) => s.type === 'inner' && s.unit === u);
    axis.push(reflection(apply(A, lineThrough([0, 0, 1], touch[inner]))));
    unitOf.push({ inner, a: (inner + k - 1) % k, b: (inner + 1) % k });
  }
  const conj = (m) => mul(MIRROR_Y, mul(m, MIRROR_Y));
  // the colour of a cut, one for each closed curve the surface is cut along: the first handle's cuff 0, the rim 1,
  // then each handle's cuff and the stretch under it. The pattern's first copies are made a colour at a time
  // (firstCopies, below). (Its class is coarser, the cuffs and the rim: the fold's own two kinds of seam.)
  const hueOf = (s) => (sides[s].type === 'outer' ? 1 : sides[s].unit === 0 ? 0 : 2 * sides[s].unit + (sides[s].type === 'cuff' ? 0 : 1));
  const pairOf = (s) => {                                       // the copy across the cell's own side s
    const sd = sides[s];
    if (sd.type !== 'cuff') return mul(RS[s], MIRROR_Y);
    return mul(RS[s], axis[sd.unit]);
  };
  const edges = [];
  for (let e = 0; e < ne; e++) {
    let s, mirrored = false, merged = false;
    if (e <= k - 4) s = at(2 + e);
    else if (e === k - 3) { s = at(k - 1); merged = true; }
    else if (e <= 2 * k - 6) { s = at(k - 2 - (e - (k - 2))); mirrored = true; }
    else { s = at(1); merged = true; }
    const gm = mirrored ? conj(pairOf(s)) : pairOf(s);
    const normal = mirrored ? flipX(NA[s]) : NA[s].slice();
    edges.push({ g: gm, cell: null, kind: 'cut', motion: classify(gm), partner: -1, cls: sides[s].type === 'cuff' ? 0 : 1, hue: hueOf(s), halfTurn: false, normal, flip: 0, side: s, mirrored, merged, type: sides[s].type, unit: sides[s].unit });
  }
  // (the partner: the edge the copy across this one touches us with)
  const mid = (e) => { const a = Wv[e], b = Wv[(e + 1) % ne]; return onSheet([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); };
  for (let e = 0; e < ne; e++) {
    const m = apply(inv(edges[e].g), mid(e));
    let best = -1, bd = Infinity;
    for (let f = 0; f < ne; f++) { const d = dist(m, mid(f)); if (d < bd) { bd = d; best = f; } }
    // (far from the middle of a large tile a distance is known to a thousandth at best: the sides are far longer)
    edges[e].partner = bd < 2e-2 ? best : -1;
  }
  const angles = Wv.map((w, i) => angleAt(Wv[(i + ne - 1) % ne], w, Wv[(i + 1) % ne]));
  const centre = [0, 0, 1];
  const D = {
    O: null, seed: centre, poly: Wv.map((w) => toKlein(w)), verts: Wv, edges, classes: 2, angles,
    area: polygonArea(angles), centre, radius: Math.max(...Wv.map((w) => dist(centre, w))),
    contains(p, eps = 1e-9) { for (const e of edges) if (form(p, e.normal) < -eps) return false; return true; },
  };
  const O = { id: key, kaleidoscope: false, handle: true };
  D.O = O;
  // ---- the puff: 0 on the rim's stretches, open at the mouths (fold.js, profile) ----
  const seams = [];
  for (let s = 0; s < k; s++) if (sides[s].type !== 'cuff') seams.push({ n: N[s], far: Math.max(...V.map((v) => Math.asinh(Math.max(0, form(v, N[s]))))) });
  const profile = (u) => {
    let h = 1;
    for (const s of seams) { const d = Math.asinh(form(u, s.n)); if (!(d > 0)) return 0; h *= Math.sqrt(d / s.far); }
    return h;
  };
  const W = { key, parts, cell, sides, mouths, units: unitOf, depth, rho, A, Rc, VA, NA, D, O, profile, H: 0, height: null, shape: shapeOf(g, nc) };
  // the puff's top is the ball's: `plump` inradii over the paper (a coarse fan's points find the profile's own top)
  const F = fan(W, 18);
  let top = 0;
  for (let v = 0; v < F.count; v++) top = Math.max(top, profile(fromKlein(F.P[2 * v], F.P[2 * v + 1])));
  W.H = top > 0 ? (HANDLE.plump * rho) / top : 0;
  W.height = (u) => W.H * profile(u);
  designHandles(W);
  return W;
}
const shapeOf = (g, nc) => 'ball with ' + (g === 1 ? 'a handle' : g + ' handles') + (nc ? (nc === 1 ? ' and a spike' : ' and ' + nc + ' spikes') : '');

// ---- the handles' middle lines, in the picture of the closed ball -----------------------------------------------------
// The closed ball is seen from its own middle: a point u of the cell lies at toDisc(Rc u) (Rc: the turn that brings
// the hinge to the right), lifted off the paper by its puff. There every handle is its own mirror image in its axis.
/** A mouth's strip: the point of its middle line at the depth d, where it lies in the picture and which way out is. */
function stripAt(W, M, d, out) {
  const cd = Math.cosh(d), sd = Math.sinh(d), m = M.mid, n = M.n, R = W.Rc;
  const px = cd * m[0] + sd * n[0], py = cd * m[1] + sd * n[1], pw = cd * m[2] + sd * n[2];
  const tx = -(sd * m[0] + cd * n[0]), ty = -(sd * m[1] + cd * n[1]), tw = -(sd * m[2] + cd * n[2]);
  const qx = R[0] * px + R[1] * py, qy = R[3] * px + R[4] * py, ux = R[0] * tx + R[1] * ty, uy = R[3] * tx + R[4] * ty, kk = 1 / (1 + pw);
  out.x = qx * kk; out.y = qy * kk;
  const dx = ux * kk - qx * tw * kk * kk, dy = uy * kk - qy * tw * kk * kk;
  out.al = Math.atan2(dy, dx); out.v = Math.hypot(dx, dy);
  return out;
}
function designHandles(W) {
  const { cell, mouths, depth } = W, tmp = { x: 0, y: 0, al: 0, v: 0 };
  const disc = (u) => toDisc(apply(W.Rc, u));
  for (const M of mouths) {
    M.c0x = new Float64Array(NF + 1); M.c0y = new Float64Array(NF + 1); M.a0 = new Float64Array(NF + 1); M.k0 = new Float64Array(NF + 1);
    for (let i = 0; i <= NF; i++) {
      const f = i / NF, d = depth * (1 - f) * (1 - f);
      stripAt(W, M, d, tmp);
      M.c0x[i] = tmp.x; M.c0y[i] = tmp.y; M.k0[i] = tmp.v * 2 * depth * (1 - f);
      M.a0[i] = i ? M.a0[i - 1] + wrap(tmp.al - M.a0[i - 1]) : tmp.al;
    }
    const qi = disc(M.Pin), qo = disc(M.Pout), wx = qo[0] - qi[0], wy = qo[1] - qi[1];
    M.foot = Math.hypot(wx, wy);
    // (which way round the outer side lies from the way out)
    M.sN = Math.cos(M.a0[0]) * wy - Math.sin(M.a0[0]) * wx >= 0 ? 1 : -1;
    M.r = (HANDLE.round * M.foot) / 2;
  }
  for (let u = 0; u < W.units.length; u++) {
    const U = W.units[u], Ma = mouths.find((m) => m.side === U.a), Mb = mouths.find((m) => m.side === U.b);
    const ang = cell.psi[U.inner] - cell.psi[cell.hinge], o = [Math.cos(ang), Math.sin(ang)];
    const P0 = [Ma.c0x[0], Ma.c0y[0]], P3 = [Mb.c0x[0], Mb.c0y[0]];
    let ex = [P3[0] - P0[0], P3[1] - P0[1]];
    const along = ex[0] * o[0] + ex[1] * o[1];
    ex = [ex[0] - along * o[0], ex[1] - along * o[1]];
    const al = Math.hypot(ex[0], ex[1]) / 2;
    ex = [ex[0] / (2 * al), ex[1] / (2 * al)];
    const Ou = [(P0[0] + P3[0]) / 2, (P0[1] + P3[1]) / 2];
    const na = [Math.cos(Ma.a0[0]), Math.sin(Ma.a0[0])];
    const gam = Math.atan2(-(na[0] * ex[0] + na[1] * ex[1]), na[0] * o[0] + na[1] * o[1]);
    const gu = Math.min(gam, HANDLE.lean), r = (Ma.r + Mb.r) / 2;
    const kap = (1 + Math.sin(gu)) / Math.cos(gu), yb = Math.tanh(W.rho / 2) - (Ou[0] * o[0] + Ou[1] * o[1]);
    // The middle line of half a, in the handle's own axes (x from a's foot toward b's, y along the axis): it sets
    // out from the foot's middle at the angle gu off the axis (the foot's own way out is at gam: where gam is more,
    // the tube leaves its mouth at a slant, as a tube may leave a wall), goes straight for S, and turns with the
    // radius R2 until it runs across the axis at the height Ha.
    const inward = HANDLE.inward * Math.max(0, (Ma.foot + Mb.foot) / 4 - r);
    let Ha = Math.max(yb + HANDLE.hole * 2 * r + r + inward, al * kap), S = 0, R2 = 0;
    for (let it = 0; it < 60; it++) {
      S = Math.max(0, (Ha - al * kap) / (Math.cos(gu) + Math.sin(gu) * kap)); R2 = (al + S * Math.sin(gu)) / Math.cos(gu);
      if (R2 - inward >= HANDLE.bend * r) break;
      Ha *= 1.06;
    }
    const len2 = R2 * (PI / 2 + gu), L = S + len2, phi1 = PI / 2 + gu;
    const local = (s, out) => {
      if (s <= S) { out[0] = -al + s * Math.cos(phi1); out[1] = s * Math.sin(phi1); out[2] = phi1; return out; }
      const p = phi1 - (s - S) / R2;
      out[0] = -al + S * Math.cos(phi1) + R2 * (Math.sin(phi1) - Math.sin(p)); out[1] = S * Math.sin(phi1) + R2 * (Math.cos(p) - Math.cos(phi1)); out[2] = p;
      return out;
    };
    const q = [0, 0, 0];
    for (const [M, sgn] of [[Ma, 1], [Mb, -1]]) {
      const f64 = () => new Float64Array(NF + 1);
      M.p1x = f64(); M.p1y = f64(); M.a1 = f64(); M.L = L;
      for (let i = 0; i <= NF; i++) {
        local((i / NF) * L, q);
        const x = sgn * q[0], y = q[1], hx = sgn * Math.cos(q[2]), hy = Math.sin(q[2]);
        M.p1x[i] = Ou[0] + x * ex[0] + y * o[0]; M.p1y[i] = Ou[1] + x * ex[1] + y * o[1];
        const raw = Math.atan2(hx * ex[1] + hy * o[1], hx * ex[0] + hy * o[0]);
        M.a1[i] = i ? M.a1[i - 1] + wrap(raw - M.a1[i - 1]) : M.a0[0] + wrap(raw - M.a0[0]);
      }
      M.T0x = f64(); M.T0y = f64(); M.T1x = f64(); M.T1y = f64();
      M.Cx = f64(); M.Cy = f64(); M.al = f64(); M.at = -1;
      lineAt(M, 0, M.T0x, M.T0y, null);
      lineAt(M, 1, M.T1x, M.T1y, null);
    }
    U.apex = [Ou[0] + Ha * o[0], Ou[1] + Ha * o[1]]; U.r = r; U.o = o; U.gamma = gam; U.lean = gam - gu; U.R2 = R2; U.len = L; U.height = Ha;
    Ma.r = Mb.r = r; Ma.inward = Mb.inward = inward;
  }
}
/** A half handle's middle line when the share e of it is out: the trapezoid sums of its heading and pace. */
function lineAt(M, e, X, Y, A) {
  let ax = M.a0[0] + e * (M.a1[0] - M.a0[0]), kx = (1 - e) * M.k0[0] + e * M.L;
  X[0] = M.c0x[0]; Y[0] = M.c0y[0];
  if (A) A[0] = ax;
  for (let i = 1; i <= NF; i++) {
    const a = M.a0[i] + e * (M.a1[i] - M.a0[i]), kk = (1 - e) * M.k0[i] + e * M.L;
    X[i] = X[i - 1] + (0.5 / NF) * (kx * Math.cos(ax) + kk * Math.cos(a));
    Y[i] = Y[i - 1] + (0.5 / NF) * (kx * Math.sin(ax) + kk * Math.sin(a));
    if (A) A[i] = a;
    ax = a; kx = kk;
  }
}
function setHandles(W, e) {
  for (const M of W.mouths) {
    if (M.at === e) continue;
    M.at = e;
    lineAt(M, e, M.Cx, M.Cy, M.al);
    for (let i = 0; i <= NF; i++) {
      M.Cx[i] += (1 - e) * (M.c0x[i] - M.T0x[i]) + e * (M.p1x[i] - M.T1x[i]);
      M.Cy[i] += (1 - e) * (M.c0y[i] - M.T0y[i]) + e * (M.p1y[i] - M.T1y[i]);
    }
  }
}

// ---- a point of the tile, and where it is at t ---------------------------------------------------------------------------
/**
 * Everything of a point that does not depend on the time. u: the point in the cell's own frame (hyperboloid);
 * piece: 0 the cell (the back of the ball), 1 its mirror image (the front, which turns over the hinge).
 */
function recOf(W, u, piece) {
  const x = apply(W.A, u), h = W.height(u), q = apply(W.Rc, u), ch = Math.cosh(h), sh = Math.sinh(h), kk = 1 / (1 + q[2] * ch);
  const rec = {
    x0: piece ? -x[0] : x[0], x1: x[1], x2: x[2], piece, h,
    X: q[0] * ch * kk, Y: q[1] * ch * kk, Z: (piece ? sh : -sh) * kk,           // on the closed ball
    c: -1, f: 0, sig: 0, dt: 0, dn: 0, dz: 0, rx: 0, ry: 0, ra: 0,
  };
  const lim = Math.sinh(W.depth);
  for (const M of W.mouths) {
    const sd = form(u, M.n);
    if (!(sd < lim)) continue;
    const d = Math.asinh(Math.max(0, sd)), f = 1 - Math.sqrt(d / W.depth), at = stripAt(W, M, d, { x: 0, y: 0, al: 0, v: 0 });
    const ca = Math.cos(at.al), sa = Math.sin(at.al), ex = rec.X - at.x, ey = rec.Y - at.y;
    rec.c = M.index; rec.f = f; rec.sig = clamp01(dist(M.Pin, footOn(M.n, u)) / M.len);
    rec.dt = ex * ca + ey * sa; rec.dn = M.sN * (-ex * sa + ey * ca); rec.dz = rec.Z;
    // (what the table's straight steps leave of the strip's own line: given back as the handle goes in)
    const s = f * NF, i = Math.min(NF - 1, Math.floor(s)), w = s - i;
    rec.rx = at.x - (M.c0x[i] + w * (M.c0x[i + 1] - M.c0x[i])); rec.ry = at.y - (M.c0y[i] + w * (M.c0y[i + 1] - M.c0y[i]));
    rec.ra = wrap(at.al - (M.a0[i] + w * (M.a0[i + 1] - M.a0[i])));
    break;
  }
  return rec;
}
/** The state of the fold at t: which leg, and the numbers of it. */
function stateAt(W, t, st) {
  t = clamp01(t);
  const book = HANDLE.book;
  st.t = t;
  if (t >= book) {
    st.leg = 1; st.e = smoother((t - book) / (1 - book)); st.theta = PI; st.beta = 1;
    setHandles(W, st.e);
    return st;
  }
  st.leg = 0; st.e = 0;
  hingeSchedule(t / book, st.sch);
  st.theta = st.sch[0]; st.beta = st.sch[1];
  // the eye of the ball model: over the hinge's middle for the flat tile, over the ball's middle when it is shut
  const s = (W.rho * (1 - Math.cos(st.theta))) / 2, c = Math.cosh(s), h = Math.sinh(s);
  // V = the slide along x (a 4 x 4 of space, rows x y z w), and V · the turn about the hinge
  const V = st.V, R = st.R, T = st.T;
  V[0] = c; V[1] = 0; V[2] = 0; V[3] = h; V[4] = 0; V[5] = 1; V[6] = 0; V[7] = 0; V[8] = 0; V[9] = 0; V[10] = 1; V[11] = 0; V[12] = h; V[13] = 0; V[14] = 0; V[15] = c;
  rotLine([1, 0, 0], st.theta, R);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) T[4 * i + j] = V[4 * i] * R[j] + V[4 * i + 1] * R[4 + j] + V[4 * i + 2] * R[8 + j] + V[4 * i + 3] * R[12 + j];
  return st;
}
const newState = () => ({ t: -1, leg: 0, e: 0, theta: 0, beta: 0, sch: [0, 0], V: new Array(16).fill(0), R: new Array(16).fill(0), T: new Array(16).fill(0) });
/** Where the point `rec` is in the state `st`: the Poincaré ball's point, into out at o. */
function put(W, rec, st, out, o) {
  if (st.leg === 1) {
    if (rec.c < 0 || !(st.e > 0)) { out[o] = rec.X; out[o + 1] = rec.Y; out[o + 2] = rec.Z; return; }
    const M = W.mouths[rec.c], e = st.e, s0 = rec.f * NF, i = Math.min(NF - 1, Math.floor(s0)), w = s0 - i;
    const cx = M.Cx[i] + w * (M.Cx[i + 1] - M.Cx[i]) + (1 - e) * rec.rx, cy = M.Cy[i] + w * (M.Cy[i + 1] - M.Cy[i]) + (1 - e) * rec.ry;
    // (the section's own heading: the strip's at the mouth, the middle line's from where the tube is round)
    const rise = smooth(rec.f / HANDLE.round0), a0 = M.a0[i] + w * (M.a0[i + 1] - M.a0[i]) + rec.ra;
    const a = a0 + rise * (M.al[i] + w * (M.al[i + 1] - M.al[i]) + (1 - e) * rec.ra - a0), ca = Math.cos(a), sa = Math.sin(a);
    const s = smooth(e / HANDLE.open) * rise, ang = PI * rec.sig;
    const at = (1 - s) * rec.dt, an = (1 - s) * rec.dn - s * (M.r * Math.cos(ang) + M.inward), az = (1 - s) * rec.dz + s * (rec.piece ? 1 : -1) * M.r * Math.sin(ang);
    out[o] = cx + at * ca - M.sN * an * sa; out[o + 1] = cy + at * sa + M.sN * an * ca; out[o + 2] = az;
    return;
  }
  const m = rec.piece ? st.T : st.V, bh = st.beta * rec.h, ch = bh ? Math.cosh(bh) : 1, sh = bh ? Math.sinh(bh) : 0;
  const a = rec.x0 * ch, b = rec.x1 * ch, c = -sh, d = rec.x2 * ch;
  const X = m[0] * a + m[1] * b + m[2] * c + m[3] * d, Y = m[4] * a + m[5] * b + m[6] * c + m[7] * d;
  const Z = m[8] * a + m[9] * b + m[10] * c + m[11] * d, Wd = m[12] * a + m[13] * b + m[14] * c + m[15] * d, kk = 1 / (1 + Wd);
  out[o] = X * kk; out[o + 1] = Y * kk; out[o + 2] = Z * kk;
}

// ---- the mesh --------------------------------------------------------------------------------------------------------
const alongSide = (x) => (1 - Math.cos(PI * x)) / 2;

function buildFanMesh(k, N, frac, rimFn, nb = null) {
  const fanCount = 1 + (k * N * (N + 1)) / 2, P = new Float64Array(2 * (nb ?? fanCount));
  const id = (j, i, m) => (j === 0 ? 0 : 1 + (k * j * (j - 1)) / 2 + ((i * j + m) % (k * j)));
  for (let j = 1; j <= N; j++) for (let i = 0; i < k; i++) for (let m = 0; m < j; m++) {
    const q = rimFn(i, alongSide(m / j)), r = frac[j], o = 2 * id(j, i, m);
    P[o] = r * q[0]; P[o + 1] = r * q[1];
  }
  const tri = [];
  const add = (a, b, c) => {
    const d = (P[2 * b] - P[2 * a]) * (P[2 * c + 1] - P[2 * a + 1]) - (P[2 * b + 1] - P[2 * a + 1]) * (P[2 * c] - P[2 * a]);
    if (d >= 0) tri.push(a, b, c); else tri.push(a, c, b);
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < k; i++) for (let m = 0; m <= j; m++) {
    add(id(j, i, m), id(j + 1, i, m), id(j + 1, i, m + 1));
    if (m < j) add(id(j, i, m), id(j + 1, i, m + 1), id(j, i, m + 1));
  }
  return { count: fanCount, P, tri, id, add, N };
}

function fan(W, N) {
  const { cell } = W, k = cell.k, VK = cell.VK, kr = Math.tanh(cell.rho), frac = new Float64Array(N + 1), pc = Math.tanh(cell.rho / 2);
  for (let j = 0; j <= N; j++) { const p = pc * (j / N); frac[j] = j === N ? 1 : (2 * p) / (1 + p * p) / kr; }
  return buildFanMesh(k, N, frac, (i, s) => {
    const a = VK[i], b = VK[(i + 1) % k];
    return [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
  });
}

function sidePoints(W, s, steps) {
  const { VK, k } = W.cell, a = VK[s], b = VK[(s + 1) % k], out = [];
  for (let m = 0; m <= steps; m++) { const t = alongSide(m / steps); out.push(fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))); }
  return out;
}

export function tileMesh(W, rings, steps = 0) {
  const F = fan(W, rings), onHinge = new Uint8Array(F.count);
  for (let m = 0; m <= rings; m++) onHinge[F.id(rings, W.cell.hinge, m)] = 1;
  return sheetOf(W, { count: F.count, P: F.P, tri: F.tri, onHinge }, rings, steps || Math.max(12, rings));
}

function geodesicAt(A, B, L, d) {
  const cL = Math.cosh(L), sL = Math.sinh(L), cd = Math.cosh(d), sd = Math.sinh(d);
  return [cd * A[0] + (sd * (B[0] - cL * A[0])) / sL, cd * A[1] + (sd * (B[1] - cL * A[1])) / sL, cd * A[2] + (sd * (B[2] - cL * A[2])) / sL];
}

function onSide(W, s, d) {
  const { verts, k } = W.cell, A = verts[s], B = verts[(s + 1) % k];
  return onSheet(geodesicAt(A, B, dist(A, B), d));
}

function stripPoint(M, sig, d) {
  const y = geodesicAt(M.Pin, M.Pout, M.len, sig * M.len), cd = Math.cosh(d), sd = Math.sinh(d);
  return onSheet([cd * y[0] + sd * M.n[0], cd * y[1] + sd * M.n[1], cd * y[2] + sd * M.n[2]]);
}

export function foldMesh(W, rings, rows = RINGS.rows, steps = 0) {
  const { cell, mouths, depth } = W, k = cell.k, N = rings, hinge = cell.hinge, sides = cell.sides;
  const mouthOf = new Map(mouths.map((m) => [m.side, m]));
  const ends = [];
  for (let s = 0; s < k; s++) {
    if (sides[s].type === 'cuff') { ends.push(null); continue; }
    const L = dist(cell.verts[s], cell.verts[(s + 1) % k]);
    ends.push([toKlein(onSide(W, s, sides[(s + k - 1) % k].type === 'cuff' ? depth : 0)), toKlein(onSide(W, s, L - (sides[(s + 1) % k].type === 'cuff' ? depth : 0)))]);
  }
  const rim = (i, t) => {
    const M = mouthOf.get(i);
    if (M) return toKlein(stripPoint(M, M.role === 'a' ? 1 - t : t, depth));
    const [a, b] = ends[i];
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  const kr = Math.tanh(cell.rho), pin = Math.tanh(cell.rho / 2), frac = new Float64Array(N + 1);
  for (let j = 0; j <= N; j++) { const p = pin * (1 - (1 - j / N) ** 1.7); frac[j] = (2 * p) / (1 + p * p) / kr; }
  const fanCount = 1 + (k * N * (N + 1)) / 2, per = N + 1, nb = fanCount + mouths.length * rows * per;
  const { P, tri, id, add } = buildFanMesh(k, N, frac, rim, nb);
  const onHinge = new Uint8Array(nb);
  for (let m = 0; m <= N; m++) onHinge[id(N, hinge, m)] = 1;
  mouths.forEach((M, mi) => {
    const base = fanCount + mi * rows * per, at = (r, c) => (r === 0 ? id(N, M.side, c) : base + (r - 1) * per + c);
    for (let r = 1; r <= rows; r++) for (let c = 0; c <= N; c++) {
      const t = alongSide(c / N), q = toKlein(stripPoint(M, M.role === 'a' ? 1 - t : t, depth * (1 - r / rows) ** 2)), o = 2 * at(r, c);
      P[o] = q[0]; P[o + 1] = q[1];
      if (M.unit === 0 && c === (M.role === 'a' ? N : 0)) onHinge[at(r, c)] = 1;
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < N; c++) {
      if (c < N / 2) { add(at(r, c), at(r, c + 1), at(r + 1, c)); add(at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)); }
      else { add(at(r, c), at(r, c + 1), at(r + 1, c + 1)); add(at(r, c), at(r + 1, c + 1), at(r + 1, c)); }
    }
  });
  return sheetOf(W, { count: nb, P, tri, onHinge }, N, steps || Math.max(2 * N, 40));
}
/** A mesh of the cell made the tile's: the cell and its mirror image, one sheet (the hinge's points are both pieces'). */
function sheetOf(W, F, density, per) {
  const nb = F.count, { cell, D } = W, k = cell.k, hinge = cell.hinge, twin = new Int32Array(nb);
  let n = nb;
  for (let v = 0; v < nb; v++) twin[v] = F.onHinge[v] ? v : n++;
  const X = new Float64Array(3 * n), U = new Float64Array(3 * n), uv = new Float32Array(2 * n), piece = new Uint16Array(n);
  for (let v = 0; v < nb; v++) {
    const u = fromKlein(F.P[2 * v], F.P[2 * v + 1]), x = apply(W.A, u), w = twin[v];
    if (w === v) x[0] = 0;
    X[3 * v] = x[0]; X[3 * v + 1] = x[1]; X[3 * v + 2] = x[2]; U[3 * v] = u[0]; U[3 * v + 1] = u[1]; U[3 * v + 2] = u[2];
    const d = toDisc(x);
    uv[2 * v] = d[0]; uv[2 * v + 1] = d[1];
    if (w !== v) {
      X[3 * w] = -x[0]; X[3 * w + 1] = x[1]; X[3 * w + 2] = x[2]; U[3 * w] = u[0]; U[3 * w + 1] = u[1]; U[3 * w + 2] = u[2];
      uv[2 * w] = -d[0]; uv[2 * w + 1] = d[1]; piece[w] = 1;
    }
  }
  const nt = F.tri.length, tri = new Uint32Array(2 * nt);
  for (let i = 0; i < nt; i += 3) {
    tri[i] = F.tri[i]; tri[i + 1] = F.tri[i + 1]; tri[i + 2] = F.tri[i + 2];
    tri[nt + i] = twin[F.tri[i]]; tri[nt + i + 1] = twin[F.tri[i + 2]]; tri[nt + i + 2] = twin[F.tri[i + 1]];
  }
  // the outline, edge by edge, each from its first corner to its second
  const boundary = [];
  for (let e = 0; e < D.edges.length; e++) {
    const E = D.edges[e], pts = sidePoints(W, E.side, per), us = [], ps = [];
    if (E.merged) {
      // a mouth beside the hinge, and its mirror image, one straight side: out to the hinge and back on the other piece
      const down = E.side === ((hinge + k - 1) % k);              // (the side that ends where the hinge starts)
      const first = down ? pts : pts.slice().reverse();
      // (down: the cell's corner, the hinge's foot, the mirror's corner; up: the mirror's corner, the hinge's top, the cell's)
      if (down) { for (const p of first) { us.push(p); ps.push(0); } for (let i = first.length - 2; i >= 0; i--) { us.push(first[i]); ps.push(1); } }
      else { for (const p of first) { us.push(p); ps.push(1); } for (let i = first.length - 2; i >= 0; i--) { us.push(first[i]); ps.push(0); } }
    } else if (E.mirrored) { for (let i = pts.length - 1; i >= 0; i--) { us.push(pts[i]); ps.push(1); } }
    else for (const p of pts) { us.push(p); ps.push(0); }
    const bx = new Float64Array(3 * us.length), bu = new Float64Array(3 * us.length);
    us.forEach((u, i) => {
      const x = apply(W.A, u);
      bx[3 * i] = ps[i] ? -x[0] : x[0]; bx[3 * i + 1] = x[1]; bx[3 * i + 2] = x[2]; bu[3 * i] = u[0]; bu[3 * i + 1] = u[1]; bu[3 * i + 2] = u[2];
    });
    boundary.push({ edge: e, kind: E.kind, cls: E.cls, hue: E.hue, X: bx, U: bu, piece: Uint16Array.from(ps) });
  }
  return { n, X, U, uv, piece, tri, boundary, density };
}

// ---- the pattern's copies ----------------------------------------------------------------------------------------------
// tiling.js grows the pattern by products of the side pairings, out to a rim of the disc. A tile with handles is
// large: its pairings are slides of 5 to 10 and their matrices have entries in the thousands, so a product that comes
// back toward the middle loses most of its digits, and a few layers out a copy is no longer told from the copy it is
// (two handles and a wider rim: the layers never end). So the copies of such a tile are collected here:
//   - those, and only those, whose tile reaches the part of the disc that is looked at (within SHOW of its radius):
//     a large tile whose middle lies far beyond the rim still covers a good part of the picture;
//   - a copy is the copy already there if it lies within SAME of it (a hyperbolic length): far more than rounding,
//     far less than two copies can be apart;
//   - every product carries a bound on its error (the digits its factors lose), and a copy whose place is not known
//     to within KNOWN is left out rather than drawn in a wrong place.
/** The part of the disc the pattern is to cover, by its radius; the most copies. */
export const SHOW = 0.986, COPIES_MOST = 2400;
/** sinh of the most a sliding copy's corner rises over the paper. */
const CORNER_RISE = 0.52;
/** Two copies nearer than SAME are one; a copy whose place is not known to within KNOWN is left out (hyperbolic lengths). */
const SAME = 0.1, KNOWN = 1e-3;
/** The share of their digits the side pairings themselves have lost (products of two reflections in far lines). */
const ROUNDING = 3e-14;
/**
 * An index of points of the plane by where they lie, with cells as wide in the hyperbolic measure everywhere (rings
 * about the origin half a unit wide, each cut into arcs half a unit long): find(p) is a stored point within SAME of p.
 */
class Near {
  constructor() { this.map = new Map(); this.pts = []; }
  cells(p, each) {
    const rho = Math.acosh(Math.max(1, p[2])), th = Math.atan2(p[1], p[0]) + PI, k = Math.floor(rho / 0.5);
    for (let dk = -1; dk <= 1; dk++) {
      const kk = k + dk;
      if (kk < 0) continue;
      // (the innermost ring is one cell: its arcs would all meet at the origin)
      const m = kk === 0 ? 1 : Math.ceil((2 * PI * Math.sinh(0.5 * (kk + 1))) / 0.5), j = Math.min(m - 1, Math.floor((th / (2 * PI)) * m));
      if (dk === 0 && each === null) return kk + ':' + j;
      if (each) for (let dj = m > 2 ? -1 : 0; dj <= (m > 1 ? 1 : 0); dj++) each(kk + ':' + ((j + dj + m) % m));
    }
    return null;
  }
  find(p) {
    let hit = -1;
    this.cells(p, (key) => {
      const list = this.map.get(key);
      if (!list || hit >= 0) return;
      for (const id of list) if (dist(this.pts[id], p) < SAME) { hit = id; return; }
    });
    return hit;
  }
  add(p) {
    const id = this.pts.length, key = this.cells(p, null);
    this.pts.push([p[0], p[1], p[2]]);
    const list = this.map.get(key);
    if (list) list.push(id); else this.map.set(key, [id]);
    return id;
  }
}
/** How far the point q is from the tile D (0 inside). */
function fromTile(D, q) {
  const ne = D.edges.length;
  let best = Infinity, out = false;
  for (let e = 0; e < ne; e++) {
    const s = form(q, D.edges[e].normal);
    if (!(s < 0)) continue;
    out = true;
    const a = D.verts[e], b = D.verts[(e + 1) % ne], f = footOn(D.edges[e].normal, q), l = dist(a, b);
    const d = dist(a, f) + dist(f, b) <= l + 1e-6 * (1 + l) ? Math.asinh(-s) : Math.min(dist(q, a), dist(q, b));
    if (d < best) best = d;
  }
  return out ? best : 0;
}
/**
 * The pattern's first copies, a colour of edge at a time. His note of Fri 11 Dec 2026, 23:01, on oo: "it's too
 * crowded. I think I should unfold one edge type at a time. So first, just the pink, starting with the smallest
 * edges ... start with the simplest edge. So this is the pink edge, which will give two tiles, then ... the
 * lavender, which only has two, and then the gold, which has four, and the magenta, which has four." Until then
 * they came in two crowds, the copies across every cuff and then those across the rest (six and six on oo).
 * The colour with the fewest edges first; of two with as many, a handle's cuffs before a stretch of the rim, and
 * then the earlier colour: on oo that is his order, 2, 2, 4, 4. Each takes as long as a zipper of any other
 * surface (tiling.js, TIMING.first) while they are few; from FIRST_MANY colours on they share FIRST_ALL seconds,
 * and none goes faster than FIRST_LEAST (seven handles have fourteen colours).
 * Returns what buildPlan takes as limits: { firstKey, firstOrder, firstSeconds }.
 */
export const FIRST_ALL = 4.25, FIRST_MANY = 6, FIRST_LEAST = 0.45;
export function firstCopies(D) {
  const count = new Map(), cuff = new Map();
  for (const e of D.edges) { count.set(e.hue, (count.get(e.hue) || 0) + 1); if (e.type === 'cuff') cuff.set(e.hue, true); }
  const hueOf = (g) => D.edges[g.edges[0]].hue;
  return {
    firstKey: (e) => 'c' + e.hue,
    firstOrder: (a, b) => {
      const ha = hueOf(a), hb = hueOf(b);
      return (count.get(ha) - count.get(hb)) || ((cuff.get(hb) ? 1 : 0) - (cuff.get(ha) ? 1 : 0)) || (ha - hb);
    },
    firstSeconds: (n) => (n < FIRST_MANY ? TIMING.first : Math.max(FIRST_LEAST, FIRST_ALL / n)),
  };
}

/** The copies of the tile that reach the shown part of the disc, in tiling.js's shape (buildPlan, limits.grow). */
export function growCopies(W, show = SHOW, most = COPIES_MOST) {
  const D = W.D, ne = D.edges.length, c0 = D.centre, far = 2 * Math.atanh(show), mid = [0, 0, 1];
  const lens = D.edges.map((e) => dist(c0, apply(e.g, c0)));
  const index = new Near(), d0 = toDisc(c0);
  const copies = [{ index: 0, g: ident(), parent: -1, depth: 0, edge: -1, centre: c0.slice(), r: Math.hypot(d0[0], d0[1]), flip: 0, err: 0, d: 0 }];
  index.add(c0);
  let layer = [0];
  while (layer.length && copies.length < most) {
    const fresh = new Near(), found = [];
    for (const a of layer) {
      const h = copies[a];
      for (let i = 0; i < ne; i++) {
        const g = mul(h.g, D.edges[i].g), raw = apply(g, c0);
        if (!Number.isFinite(raw[0] + raw[1] + raw[2]) || !(raw[2] > 0)) continue;
        // (err: the share of its digits the product has lost; a point that far out is moved by that share of cosh dc)
        const c = onSheet(raw), dc = Math.acosh(Math.max(1, c[2])), err = (h.err + ROUNDING) * Math.exp(Math.max(0, h.d + lens[i] - dc));
        if (err * Math.cosh(dc) > KNOWN) continue;
        if (index.find(c) >= 0) continue;
        if (fromTile(D, apply(inv(g), mid)) > far) continue;
        const d = toDisc(c), at = fresh.find(c), cand = { g, parent: a, edge: i, centre: c, r: Math.hypot(d[0], d[1]), err, d: dc };
        // (the parent nearest the middle of the disc: the pattern grows outward)
        if (at < 0) { fresh.add(c); found.push(cand); } else if (h.r < copies[found[at].parent].r - 1e-9) found[at] = cand;
      }
    }
    const next = [];
    for (const f of found) {
      if (copies.length >= most) break;
      index.add(f.centre);
      const id = copies.length;
      copies.push({ index: id, g: f.g, parent: f.parent, depth: copies[f.parent].depth + 1, edge: f.edge, centre: f.centre, r: f.r, flip: 0, err: f.err, d: f.d });
      next.push(id);
    }
    layer = next;
  }
  return copies;
}

// ---- the print -------------------------------------------------------------------------------------------------------
/** The disc of the Poincaré picture of the hyperbolic disc about c of the radius R: [x, y, r]. */
function roundOf(c, R) {
  const w = c[2] > 1 ? c[2] : 1, dc = Math.acosh(w), a = Math.tanh((dc - R) / 2), b = Math.tanh((dc + R) / 2), l = Math.hypot(c[0], c[1]);
  const m = (a + b) / 2;
  return l > 1e-300 ? [(c[0] / l) * m, (c[1] / l) * m, (b - a) / 2] : [0, 0, (b - a) / 2];
}
/**
 * A comma about the point `at` of the tile, as large as fits the disc of the radius `room` about it and no larger
 * than `most` (its head's radius), turned by `turn`: its discs [{ c, R }].
 */
function commaIn(at, room, most, turn, e) {
  const make = (sigma) => {
    const ds = commaDiscs({ x: 0, y: 0, turn: 0, sigma, e, stout: 0, tip: 0 }, 96), s = [0, 0, 0];
    for (const d of ds) { s[0] += d.c[0]; s[1] += d.c[1]; s[2] += d.c[2]; }
    const m = onSheet(s);
    let far = 0;
    for (const d of ds) far = Math.max(far, dist(m, d.c) + d.R);
    return { ds, m, far };
  };
  let lo = 0, hi = most, C = make(hi);
  if (C.far > room) {
    for (let it = 0; it < 22; it++) { const mid = (lo + hi) / 2; C = make(mid); if (C.far > room) hi = mid; else lo = mid; }
    C = make(lo);
  }
  const G = mul(boost(at), mul(rotation(turn), inv(boost(C.m))));
  return C.ds.map((d) => ({ c: onSheet(apply(G, d.c)), R: d.R }));
}
/**
 * The renderer's shape print (print.js, bakePrint) of the round discs [x, y, r, …] over the square box = [x0, y0,
 * side] of the paper: a signed-distance texture of `size` texels a side.
 */
export function bakeDiscs(discs, box, size) {
  const side = box[2], texel = side / size, range = RANGE_TEXELS * texel;
  const nd = discs.length / 3, G = 48, cell = side / G, hd = (cell * Math.SQRT2) / 2, start = new Int32Array(G * G + 1), count = new Int32Array(G * G);
  const span = (q) => {
    const x = discs[3 * q], y = discs[3 * q + 1], r = discs[3 * q + 2] + range;
    return [Math.max(0, Math.floor((x - r - box[0]) / cell)), Math.min(G - 1, Math.floor((x + r - box[0]) / cell)), Math.max(0, Math.floor((y - r - box[1]) / cell)), Math.min(G - 1, Math.floor((y + r - box[1]) / cell))];
  };
  const touches = (q, i, j) => Math.hypot(box[0] + (i + 0.5) * cell - discs[3 * q], box[1] + (j + 0.5) * cell - discs[3 * q + 1]) - discs[3 * q + 2] < range + hd;
  for (let q = 0; q < nd; q++) { const [i0, i1, j0, j1] = span(q); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (touches(q, i, j)) count[j * G + i]++; }
  for (let b = 0; b < G * G; b++) start[b + 1] = start[b] + count[b];
  const list = new Int32Array(start[G * G]), fill = start.slice(0, G * G);
  for (let q = 0; q < nd; q++) { const [i0, i1, j0, j1] = span(q); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (touches(q, i, j)) list[fill[j * G + i]++] = q; }
  const data = new Uint8Array(size * size), per = size / G;
  for (let j = 0; j < size; j++) {
    const y = box[1] + (j + 0.5) * texel, bj = Math.min(G - 1, Math.floor(j / per));
    for (let i = 0; i < size; i++) {
      const x = box[0] + (i + 0.5) * texel, b = bj * G + Math.min(G - 1, Math.floor(i / per));
      let sd = range;
      for (let a = start[b], z = start[b + 1]; a < z; a++) {
        const q = 3 * list[a], dx = x - discs[q], dy = y - discs[q + 1], d = Math.sqrt(dx * dx + dy * dy) - discs[q + 2];
        if (d < sd) sd = d;
      }
      const v = Math.round(128 + (127 * sd) / range);
      data[j * size + i] = v < 1 ? 1 : v > 255 ? 255 : v;
    }
  }
  return {
    mode: 3, A: new Float32Array([side, 0, 0, side]), I: new Float32Array([1 / side, 0, 0, 1 / side]), O: new Float32Array([box[0], box[1], range]),
    tex: { size, data, range }, box, discs: nd, kind: 'shapes',
  };
}
/**
 * The print of the tile as the renderer's shape print (print.js, bakePrint): one comma on each half of the tile,
 * each wholly inside its half, so the copies of the tile carry the whole pattern and nothing of a comma is cut.
 */
function bakePrintOf(W, size) {
  const { D, rho, depth } = W, box = printBox(D, 0.09);
  const room = 0.84 * (rho - 0.6 * depth);
  const marks = [
    ...commaIn([Math.sinh(rho), 0, Math.cosh(rho)], room, 0.4 * rho, 0.9, 0.75),
    ...commaIn([-Math.sinh(rho), 0, Math.cosh(rho)], 0.62 * room, 0.26 * rho, 3.6, 0.3),
  ];
  const discs = new Float64Array(3 * marks.length);
  marks.forEach((d, i) => { const r = roundOf(d.c, d.R); discs[3 * i] = r[0]; discs[3 * i + 1] = r[1]; discs[3 * i + 2] = r[2]; });
  return { ...bakeDiscs(discs, box, size), marks };
}

// ---- the scene -------------------------------------------------------------------------------------------------------
export const ringsFor = (k) => Math.max(RINGS.least, Math.min(RINGS.most, Math.round(RINGS.per / Math.sqrt(k))));

export function buildUnfoldHandle(key) {
  const W = handleWorld(key);
  if (!W) return null;
  const { D, O, cell } = W, k = cell.k;
  const mesh = foldMesh(W, ringsFor(k)), n = mesh.n;
  const recs = new Array(n);
  for (let v = 0; v < n; v++) recs[v] = recOf(W, [mesh.U[3 * v], mesh.U[3 * v + 1], mesh.U[3 * v + 2]], mesh.piece[v]);
  const seamOf = new Map();
  const edges = mesh.boundary.map((b) => {
    const m = b.piece.length, rs = new Array(m);
    for (let i = 0; i < m; i++) rs[i] = recOf(W, [b.U[3 * i], b.U[3 * i + 1], b.U[3 * i + 2]], b.piece[i]);
    seamOf.set(b.edge, b.hue);
    return { edge: b.edge, mirror: false, color: hexToRgb(classColor(b.hue)), seam: b.hue, X: b.X, cells: b.piece, recs: rs, out: new Float32Array(3 * m) };
  });
  const hp = sidePoints(W, cell.hinge, 16), creases = [{ X: null, cell: 1, recs: hp.map((u) => recOf(W, u, 1)), out: new Float32Array(3 * hp.length) }];
  const cones = [];
  W.sides.forEach((s, i) => {
    if (s.cone < 0) return;
    for (const piece of [0, 1]) {
      const rec = recOf(W, cell.verts[i], piece);
      cones.push({ q: [rec.x0, rec.x1, rec.x2], cell: piece, h: 0, rec, order: s.start, onMirror: false, label: String(s.start), cls: s.cone, p: [0, 0, 0] });
    }
  });
  let print = null;
  try { print = bakePrintOf(W, bakeDiscSize(D)); } catch { print = null; }
  const book = HANDLE.book, stops = [{ t: 0, label: 'flat' }, { t: book, label: 'handles cut' }, { t: 1, label: 'closed' }];
  const scene = {
    id: key,
    group: { id: key, fold: 'handle', shape: W.shape },
    domain: D,
    fold: { still: false, stops, duration: HANDLE.seconds, creaseAlpha: (t) => 1 - smooth((clamp01(t) / book - 0.45) / 0.55) },
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece }, n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops, duration: HANDLE.seconds,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    standTurn: PI / 2, anchors: W.units.map((u) => ({ kind: 'handle', xy: [u.apex[0], u.apex[1]] })),
    hyp: {
      O, D, mesh, def: { shape: W.shape }, flat: null, fold: null,
      handle: { W, recs, state: newState() },
      map: mapUnfoldHandle,
      limits: { grow: () => growCopies(W), over: Math.min(OVER * Math.sqrt(D.area), Math.asinh(CORNER_RISE / Math.cosh(D.radius))), ...firstCopies(D) },
      meshOf: (density) => tileMesh(W, Math.max(1, Math.round(density)), Math.max(4, 2 * Math.round(density))),
    },
  };
  return initHypScene(scene, mapUnfoldHandle);
}

export function mapUnfoldHandle(scene, t) {
  t = clamp01(t);
  const { W, recs, state } = scene.hyp.handle, { pos, n } = scene;
  stateAt(W, t, state);
  let bad = 0;
  for (let v = 0; v < n; v++) put(W, recs[v], state, pos, 3 * v);
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  const putZero = (rec, arr, o) => {
    put(W, rec, state, arr, o);
    if (!Number.isFinite(arr[o] + arr[o + 1] + arr[o + 2])) { bad++; arr[o] = arr[o + 1] = arr[o + 2] = 0; }
  };
  for (const e of scene.edges) for (let i = 0; i < e.recs.length; i++) putZero(e.recs[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0; i < c.recs.length; i++) putZero(c.recs[i], c.out, 3 * i);
  for (const c of scene.cones) putZero(c.rec, c.p, 0);
  scene.axis = [];
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

/**
 * First-leg 3D morph start sets for handle surfaces (o2..ooooooo, including ooo): maps every vertex, seam sample,
 * crease sample, and cone point from the page's exact 3D figure (sphere + spikes + g round handle tubes) to
 * unfold-handle's closed ball-with-handles so entering Unfold morphs smoothly instead of cross-fading two mismatched shapes.
 */
export function handleLeadSets(scene, place, pose) {
  if (!scene || !scene.hyp || !scene.hyp.handle || !place || !pose || !pose.pieces || pose.pieces.length !== 1) return null;
  const ball = pose.pieces[0], tubes = pose.tubes || [], { W, recs } = scene.hyp.handle;
  if (!ball || ball.shape || tubes.length !== W.units.length || !(ball.R > 0)) return null;
  const reach = ballReach(ball);
  if (!reach) return null;
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Fold-space closed ball aspect ratio (rescale z puff up to a round unit sphere centered on ball.c).
  let maxXY = 0, maxZ = 0;
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.c < 0) {
      const xy = Math.hypot(r.X, r.Y);
      if (xy > maxXY) maxXY = xy;
      if (Math.abs(r.Z) > maxZ) maxZ = Math.abs(r.Z);
    }
  }
  if (!(maxXY > 1e-6) || !(maxZ > 1e-6)) return null;
  const zScale = maxXY / maxZ;
  const o0 = place.toWorld([0, 0, 0]);
  const ax = unit3(sub3(place.toWorld([1, 0, 0]), o0));
  const ay = unit3(sub3(place.toWorld([0, 1, 0]), o0));
  const az = unit3(sub3(place.toWorld([0, 0, 1]), o0));
  const toWorldDir = (x, y, z) => unit3([
    x * ax[0] + y * ay[0] + z * az[0],
    x * ax[1] + y * ay[1] + z * az[1],
    x * ax[2] + y * ay[2] + z * az[2],
  ]);

  // Bijectively pair each Unfold handle unit to its nearest figure tube midpoint.
  const usedT = new Array(tubes.length).fill(false);
  const unitTube = new Array(W.units.length);
  for (let u = 0; u < W.units.length; u++) {
    const aw = place.toWorld([W.units[u].apex[0], W.units[u].apex[1], 0]);
    let best = -1, bd = Infinity;
    for (let ti = 0; ti < tubes.length; ti++) {
      if (usedT[ti]) continue;
      const tb = tubes[ti];
      if (!tb || !tb.path || tb.path.length < 3 || !(tb.rho > 0)) return null;
      const d = dist3(aw, tb.path[tb.path.length >> 1]);
      if (d < bd) { bd = d; best = ti; }
    }
    if (best < 0) return null;
    usedT[best] = true;
    unitTube[u] = best;
  }

  // Pair each handle's two mouths (a, b) with the tube's two ports and build exact half-tube surface evaluators.
  const mouthEval = new Array(W.mouths.length);
  for (let u = 0; u < W.units.length; u++) {
    const tb = tubes[unitTube[u]];
    const Ma = W.mouths.find((m) => m.unit === u && m.role === 'a');
    const Mb = W.mouths.find((m) => m.unit === u && m.role === 'b');
    if (!Ma || !Mb || !tb.a || !tb.b) return null;
    const wa = place.toWorld([Ma.c0x[0], Ma.c0y[0], 0]), wb = place.toWorld([Mb.c0x[0], Mb.c0y[0], 0]);
    const swap = (dist3(wa, tb.b.rimC) + dist3(wb, tb.a.rimC)) < (dist3(wa, tb.a.rimC) + dist3(wb, tb.b.rimC));
    const path = tb.path, nP = path.length;
    const acc = new Float64Array(nP);
    for (let i = 1; i < nP; i++) acc[i] = acc[i - 1] + dist3(path[i], path[i - 1]);
    const total = acc[nP - 1], midS = total / 2;
    if (!(total > 1e-6)) return null;
    const dirAt = path.map((_, i) => (
      i === 0 ? unit3(tb.a.dir)
        : i === nP - 1 ? unit3([-tb.b.dir[0], -tb.b.dir[1], -tb.b.dir[2]])
          : unit3(sub3(path[i + 1], path[i - 1]))
    ));
    const waistPt = path[nP >> 1], outRef = unit3(sub3(waistPt, ball.c));
    const makeHalf = (fromA) => {
      const sg = fromA ? 1 : -1;
      const wT = unit3([sg * dirAt[nP >> 1][0], sg * dirAt[nP >> 1][1], sg * dirAt[nP >> 1][2]]);
      let wBy = [-wT[0] * wT[1], 1 - wT[1] * wT[1], -wT[2] * wT[1]];
      if (Math.hypot(wBy[0], wBy[1], wBy[2]) < 0.1) wBy = cross3(wT, outRef);
      const flipIn = dot3(cross3(unit3(wBy), wT), outRef) > 0 ? -1 : 1;
      return (uFrac, sig, piece) => {
        const sArc = fromA ? uFrac * midS : total - uFrac * midS;
        let i = 1;
        while (i < nP - 1 && acc[i] < sArc) i++;
        const span = acc[i] - acc[i - 1], frac = span > 1e-12 ? clamp01((sArc - acc[i - 1]) / span) : 0;
        const p0 = path[i - 1], p1 = path[i], t0 = dirAt[i - 1], t1 = dirAt[i];
        const cx = p0[0] + (p1[0] - p0[0]) * frac, cy = p0[1] + (p1[1] - p0[1]) * frac, cz = p0[2] + (p1[2] - p0[2]) * frac;
        const T = unit3([sg * (t0[0] + (t1[0] - t0[0]) * frac), sg * (t0[1] + (t1[1] - t0[1]) * frac), sg * (t0[2] + (t1[2] - t0[2]) * frac)]);
        let by = [-T[0] * T[1], 1 - T[1] * T[1], -T[2] * T[1]];
        if (Math.hypot(by[0], by[1], by[2]) < 0.1) by = cross3(T, outRef);
        const B = unit3(by);
        const rawIn = cross3(B, T), Nin = unit3([flipIn * rawIn[0], flipIn * rawIn[1], flipIn * rawIn[2]]);
        const ang = PI * sig, ca = Math.cos(ang), sa = (piece ? 1 : -1) * Math.sin(ang);
        return [
          cx + tb.rho * (ca * Nin[0] + sa * B[0]),
          cy + tb.rho * (ca * Nin[1] + sa * B[1]),
          cz + tb.rho * (ca * Nin[2] + sa * B[2]),
        ];
      };
    };
    mouthEval[Ma.index] = makeHalf(!swap);
    mouthEval[Mb.index] = makeHalf(swap);
  }

  const fNeck = HANDLE.round0;
  const startOf = (rec) => {
    const dBall = toWorldDir(rec.X, rec.Y, rec.Z * zScale);
    const rBall = reach(dBall);
    const px = ball.c[0] + rBall * dBall[0], py = ball.c[1] + rBall * dBall[1], pz = ball.c[2] + rBall * dBall[2];
    if (rec.c < 0 || !(rec.f > 0)) return [px, py, pz];
    const evalTube = mouthEval[rec.c];
    if (rec.f < fNeck) {
      const u = smooth(rec.f / fNeck), rim = evalTube(0, rec.sig, rec.piece);
      return [px + (rim[0] - px) * u, py + (rim[1] - py) * u, pz + (rim[2] - pz) * u];
    }
    return evalTube((rec.f - fNeck) / (1 - fNeck), rec.sig, rec.piece);
  };

  const tmp = [0, 0, 0];
  let ok = true;
  const pair = (arr, list) => {
    const to = Float32Array.from(arr), from = new Float32Array(arr.length);
    for (let i = 0; i < list.length; i++) {
      place.toFold(startOf(list[i]), tmp);
      if (!Number.isFinite(tmp[0] + tmp[1] + tmp[2])) ok = false;
      from[3 * i] = tmp[0]; from[3 * i + 1] = tmp[1]; from[3 * i + 2] = tmp[2];
    }
    return { arr, from, to };
  };
  const sets = [pair(scene.pos, recs)];
  for (const e of scene.edges) sets.push(pair(e.out, e.recs));
  for (const c of scene.creases) sets.push(pair(c.out, c.recs));
  for (const c of scene.cones) sets.push(pair(c.p, [c.rec]));
  return ok ? sets : null;
}
