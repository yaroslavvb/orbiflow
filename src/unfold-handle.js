// unfold-handle.js — Unfold for orientable surfaces with handles: cut handles open, ball unfolds like a book into a hyperbolic tile and Poincaré disc tiling. Pure: no DOM, no WebGL.

import { form, onSheet, mul, apply, inv, ident, matEquals, meet, reflection, rotation, boost, toDisc, toKlein, fromKlein, dist, motionOf, lineThrough, footOn, polygonArea, angleAt } from './vendor/folding/hyperbolic/h2.js';
import { rotLine } from './vendor/folding/hyperbolic/h3.js';
import { tangentialPolygon, rimPoint, towardRim, TIP_DEPTH } from './vendor/folding/hyperbolic/kaleido.js';
import { axesOf } from './vendor/folding/hyperbolic/orbifolds.js';
import { bakeDiscs, commaDiscs, printBox } from './vendor/folding/hyperbolic/print.js';
import { TIMING } from './vendor/folding/hyperbolic/tiling.js';
import { hingeSchedule } from './vendor/folding/folds/hinge.js';
import { classColor, hexToRgb } from './vendor/folding/palette.js';
import { crosscapPoint } from './gl3-mesh.js';
import { COLLAR, COLLAR_ROWS, NEEDLE_STEP, NEEDLE_DEEP, NEEDLE_APART } from './vendor/folding/hyperbolic/mesh.js';
import { ballReach } from './unfold-lead.js';
import { cupOf } from './rim.js';
import { HORN_LEN, endHalf } from './open-end.js';

const HORN_LOG = Math.log(20), HORN_TOP = 0.05, HORN_BLEND = 2.2, HORN_MOUTH = 0.35;

const PI = Math.PI;
export const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };
export const toKleinPt = (x, y, z = 0) => { const k = 2 / (1 + x * x + y * y + z * z); return [x * k, y * k, z * k]; };
export const fromKleinPt = (x, y, z = 0) => { const r2 = x * x + y * y + z * z, k = 1 / (1 + (r2 >= 1 ? 0 : Math.sqrt(1 - r2))); return [x * k, y * k, z * k]; };
export function toKleinInPlace(arr) {
  for (let i = 0; i < arr.length; i += 3) {
    const x = arr[i], y = arr[i + 1], z = arr[i + 2], k = 2 / (1 + x * x + y * y + z * z);
    arr[i] = x * k; arr[i + 1] = y * k; arr[i + 2] = z * k;
  }
}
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
export const FUNNEL_FADE = 0.72;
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

/**
 * The eye's way over the pattern, step by step (unfold.js eyeOverPattern, and the open surface's and the sphere's): at
 * each of the scrubber's EYE_STEPS places, the least sphere of the eye's family (eye.F0 grown along eye.dc by eye.dr)
 * that holds every point at(u) puts in buf ([x, y, z, …]: at returns how many numbers it put), and never a smaller
 * one than the step before's. Fills eye.g from 1 to EYE_STEPS; A and lg as finalizeEyeWay gives them. -> eye
 */
export function growEyeWay(eye, at, buf, A, lg) {
  const { dc, dr, rho, g } = eye, c0 = eye.F0.c, r0 = eye.F0.r;
  for (let i = 1; i <= EYE_STEPS; i++) {
    const m = at(i / EYE_STEPS);
    let x = 0;
    for (let o = 0; o < m; o += 3) {
      const px = buf[o] - c0[0], py = buf[o + 1] - c0[1], pz = buf[o + 2] - c0[2], C = px * px + py * py + pz * pz - r0 * r0;
      if (C <= 0) continue;
      const B = px * dc[0] + py * dc[1] + pz * dc[2] + r0 * dr, den = B + Math.sqrt(Math.max(0, B * B - A * C)), q = den > 0 ? C / den : 1;
      if (q > x) x = q;
    }
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  return eye;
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
const KEY = /^h:(o+)(x*)((?:(?:\d+|i)(?:\.(?:\d+|i))*)?)((?:\*(?:(?:\d+|i)(?:\.(?:\d+|i))*)?)*)(f*)$/;
const KEY_MIX = /^h:((?:(?:\d+|i)(?:\.(?:\d+|i))*)?)((?:\*(?:(?:\d+|i)(?:\.(?:\d+|i))*)?)*)(f*)(x+)$/;
const listOrders = (s) => (s ? s.split('.').map((x) => (x === 'i' ? Infinity : Number(x))) : []);
const lettersOf = (list) => list.map((x) => (x === Infinity ? 'i' : String(x))).join('.');

/** { handles, cones, cross?, mirrors?, funnels? } of a handle key, or null. */
export function handleParts(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  if (!m) return null;
  const mirrors = m[4] ? m[4].slice(1).split('*').map(listOrders) : [];
  return {
    handles: m[1].length,
    ...(m[2] ? { cross: m[2].length } : {}),
    cones: listOrders(m[3]),
    ...(mirrors.length ? { mirrors } : {}),
    ...(m[5] ? { funnels: m[5].length } : {}),
  };
}

/** { handles, cones, cross?, mirrors?, funnels? } of any book-fold key (handles >= 1 or cross >= 1), or null. */
export function bookParts(key) {
  const h = handleParts(key);
  if (h) return h;
  const m = typeof key === 'string' ? KEY_MIX.exec(key) : null;
  if (!m) return null;
  const mirrors = m[2] ? m[2].slice(1).split('*').map(listOrders) : [];
  return {
    handles: 0,
    cross: m[4].length,
    cones: listOrders(m[1]),
    ...(mirrors.length ? { mirrors } : {}),
    ...(m[3] ? { funnels: m[3].length } : {}),
  };
}

const validOrder = (n) => n === Infinity || (Number.isInteger(n) && n >= 2 && n <= HANDLE.orderMost);
const worlds = new Map();

function buildCachedBookWorld(key, parts) {
  if (worlds.has(key)) return worlds.get(key);
  let W = null;
  const g = parts ? (parts.handles | 0) : 0, c = parts ? (parts.cross || 0) : 0, f = parts ? (parts.funnels || 0) : 0;
  const cones = parts ? (parts.cones || []) : [], mirrors = parts ? (parts.mirrors || []) : [];
  const mirrorSides = mirrors.reduce((s, ms) => {
    const ax = axesOf(ms)[0];
    return ax ? s + 2 + ax.side.length : Infinity;
  }, 0);
  const deficit = 2 * g - 2 + c + f + mirrors.length
    + cones.reduce((s, n) => s + (n === Infinity ? 1 : 1 - 1 / n), 0)
    + 0.5 * mirrors.reduce((s, cs) => s + cs.reduce((a, x) => a + (x === Infinity ? 1 : 1 - 1 / x), 0), 0);
  if (parts && (g >= 1 || c >= 1) && g >= 0 && g <= HANDLE.handlesMost && c >= 0 && c <= HANDLE.handlesMost && f >= 0 && f <= HANDLE.handlesMost
    && deficit > 1e-9
    && cones.every(validOrder) && mirrors.every((cs) => cs.every(validOrder))
    && 4 * g + 2 * c + 2 * f + cones.length + mirrorSides <= HANDLE.sidesMost) {
    try { W = makeWorld(key, parts); } catch { W = null; }
  }
  worlds.set(key, W);
  return W;
}

/** The geometry of a handle key (made once), or null: the cell, the tile, the mouths. */
export function handleWorld(key) {
  const parts = handleParts(key);
  return parts ? buildCachedBookWorld(key, parts) : null;
}

/** The geometry of any book-fold key (handles >= 1 or cross >= 1), or null. */
export function bookWorld(key) {
  const parts = bookParts(key);
  return parts ? buildCachedBookWorld(key, parts) : null;
}

/**
 * The key of a handle surface with signature `sig` (model.js, sigOf), or null: no handle, half-funnels, flat torus,
 * or non-symmetric mirror corners. Covers handles with optional cross-caps, funnels, symmetric mirrors, cones, and cusps.
 */
export function handleUnfoldKey(sig) {
  if (!sig || sig.bad || sig.trivial || sig.halfFunnels || sig.frieze || sig.rosette) return null;
  const g = sig.handles | 0, c = sig.cross | 0, f = sig.funnels | 0, orders = sig.orders || [], mirrors = sig.mirrors || [];
  if (!(g >= 1) || c < 0 || f < 0) return null;
  if (!orders.every(validOrder) || !mirrors.every((cs) => Array.isArray(cs) && cs.every(validOrder))) return null;
  const key = 'h:' + 'o'.repeat(g) + 'x'.repeat(c) + lettersOf(orders) + mirrors.map((cs) => '*' + lettersOf(cs)).join('') + 'f'.repeat(f);
  return handleWorld(key) ? key : null;
}

/** The key of a book-fold surface (handles >= 1, or cross >= 1 with g === 0), or null. */
export function bookUnfoldKey(sig) {
  if (sig && (sig.handles | 0) >= 1) return handleUnfoldKey(sig);
  if (!sig || sig.bad || sig.trivial || sig.halfFunnels || sig.frieze || sig.rosette) return null;
  const c = sig.cross | 0, f = sig.funnels | 0, orders = sig.orders || [], mirrors = sig.mirrors || [];
  if (!(c >= 1) || f < 0) return null;
  if (!orders.every(validOrder) || !mirrors.every((cs) => Array.isArray(cs) && cs.every(validOrder))) return null;
  const key = 'h:' + lettersOf(orders) + mirrors.map((cs) => '*' + lettersOf(cs)).join('') + 'f'.repeat(f) + 'x'.repeat(c);
  return bookWorld(key) ? key : null;
}

export const canUnfoldHandle = (key) => typeof key === 'string' && key.charCodeAt(0) === 104 && key.charCodeAt(2) === 111 && !!handleWorld(key);

// ---- the cell and the tile ---------------------------------------------------------------------------------------------
/** The slide along the x axis that takes the origin the distance s along it. */
const slideX = (s) => { const c = Math.cosh(s), h = Math.sinh(s); return [c, 0, h, 0, 1, 0, h, 0, c]; };
const MIRROR_Y = Object.freeze(reflection([1, 0, 0]));       // the reflection in the y axis: the hinge's

const isMouth = (sd) => sd.type === 'cuff' || sd.type === 'cross';
const isOpen = (sd) => sd.type === 'open';
const isMirror = (sd) => sd.type === 'mirror';
const CROSSCAP_THB = 0.48, CROSSCAP_DOUBLE_FROM = 0.97;

function makeWorld(key, parts) {
  const g = parts.handles | 0, c = parts.cross || 0, cones = parts.cones || [], nc = cones.length, f = parts.funnels || 0, mirrors = parts.mirrors || [];
  const legacy = g >= 1 && !mirrors.length && cones.every(Number.isFinite);
  // the rim, counter-clockwise (matching figure.js): handles (cuff a, inner, cuff b, outer), cones/cusps (outer),
  // funnels (open, outer), mirrors (mirror sides from Q to P, outer), cross-caps (cross, outer).
  // Pure handle+cone surfaces keep the legacy cone-before-handle order so their tiles and prints stay identical.
  const sides = [];
  if (legacy && !c && !f) cones.forEach((n, i) => sides.push({ type: 'outer', start: n, cone: i, unit: -1, role: '' }));
  for (let u = 0; u < g; u++) {
    sides.push({ type: 'cuff', start: 2, cone: -1, unit: u, role: 'a' });
    sides.push({ type: 'inner', start: 2, cone: -1, unit: u, role: '' });
    sides.push({ type: 'cuff', start: 2, cone: -1, unit: u, role: 'b' });
    sides.push({ type: 'outer', start: 2, cone: -1, unit: u, role: '' });
  }
  if (!legacy || c || f) cones.forEach((n, i) => sides.push({ type: 'outer', start: n, cone: i, unit: -1, role: '' }));
  for (let j = 0; j < f; j++) {
    sides.push({ type: 'open', start: 2, cone: -1, unit: g + j, role: 'f' });
    sides.push({ type: 'outer', start: 2, cone: -1, unit: g + j, role: '' });
  }
  const mirrorAxes = [];
  for (let r = 0; r < mirrors.length; r++) {
    const ax = axesOf(mirrors[r])[0];
    if (!ax) return null;
    mirrorAxes.push(ax);
    sides.push({ type: 'mirror', start: ax.q, cone: -1, unit: g + f + r, role: 'm', mirror: r, cornerOrder: ax.q > 2 ? (ax.q === Infinity ? Infinity : ax.q / 2) : 0 });
    for (let ci = 0; ci < ax.side.length; ci++) {
      sides.push({ type: 'mirror', start: ax.side[ci], cone: -1, unit: g + f + r, role: 'm', mirror: r, cornerOrder: ax.side[ci] });
    }
    sides.push({ type: 'outer', start: ax.p, cone: -1, unit: g + f + r, role: '', mirrorEnd: r, cornerOrder: ax.p > 2 ? (ax.p === Infinity ? Infinity : ax.p / 2) : 0 });
  }
  for (let j = 0; j < c; j++) {
    sides.push({ type: 'cross', start: 2, cone: -1, unit: g + f + mirrors.length + j, role: 'x' });
    sides.push({ type: 'outer', start: 2, cone: -1, unit: g + f + mirrors.length + j, role: '' });
  }
  const k = sides.length, poly = tangentialPolygon(sides.map((s) => s.start)), rho = poly.inradius, N = poly.normals;
  const idealCell = sides.map((s) => s.start === Infinity), hasIdeal = idealCell.some(Boolean);
  const xiCell = N.map((n, i) => (idealCell[i] ? rimPoint(N[(i + k - 1) % k], n) : null));
  const V = N.map((n, i) => (idealCell[i] ? towardRim([0, 0, 1], xiCell[i], TIP_DEPTH) : meet(N[(i + k - 1) % k], n)));
  const VK = V.map((v) => toKlein(v));
  const ch = Math.cosh(rho), sh = Math.sinh(rho);
  // where each side touches the circle: its direction from the middle, and the point
  const psi = N.map((n) => Math.atan2(-n[1], -n[0])), touch = psi.map((a) => [sh * Math.cos(a), sh * Math.sin(a), ch]);
  let hinge;
  if (g >= 1) hinge = legacy ? (c || f ? 1 : nc + 1) : 1;
  else {
    const canM = (sd, st) => st === 2 && (sd.type === 'cuff' || sd.type === 'open' || sd.type === 'mirror');
    let bestH = -1, bestScore = -Infinity;
    for (let s = 0; s < k; s++) {
      if (sides[s].type !== 'outer') continue;
      const sp = sides[(s + k - 1) % k], sn = sides[(s + 1) % k];
      let sc = (!idealCell[s] ? 50 : 0) + (!idealCell[(s + 1) % k] ? 50 : 0);
      if (canM(sp, sides[s].start)) sc += 20;
      if (canM(sn, sn.start)) sc += 20;
      if (sp.type !== 'cross') sc += 10;
      if (sn.type !== 'cross') sc += 10;
      if (sc > bestScore) { bestScore = sc; bestH = s; }
    }
    hinge = bestH;
  }
  if (hinge < 0) return null;
  // the tile's frame: the hinge on the y axis, where it touches the circle at the origin, the cell to its left
  const A = mul(slideX(-rho), rotation(-psi[hinge])), Rc = rotation(-psi[hinge]);
  const VA = V.map((v) => apply(A, v)), NA = N.map((n) => apply(A, n)), flipX = (p) => [-p[0], p[1], p[2]];
  const xiA = xiCell.map((x) => { if (!x) return null; const p = apply(A, x); return [p[0] / p[2], p[1] / p[2], 1]; });
  const cell = { k, sides, normals: N, verts: V, VK, rho, psi, touch, hinge, depth: 0, ideal: idealCell, hasIdeal, xi: xiCell };
  const at = (i) => ((hinge + i) % k + k) % k;
  // ---- the mouths, funnels & mirrors ----
  const mouths = [], funnels = [], mirrorList = [], lenOf = (s) => dist(V[s], V[(s + 1) % k]);
  for (let s = 0; s < k; s++) {
    if (isOpen(sides[s])) {
      const va = V[s], vb = V[(s + 1) % k], mid = onSheet([va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]]);
      const da = toDisc(apply(Rc, va)), db = toDisc(apply(Rc, vb)), md = toDisc(apply(Rc, mid));
      funnels.push({ index: funnels.length, side: s, unit: sides[s].unit, n: N[s], va, vb, len: lenOf(s), mid, midDisc: md, azA: Math.atan2(da[1], da[0]), azB: Math.atan2(db[1], db[0]) });
      continue;
    }
    if (!isMouth(sides[s])) continue;
    const a = sides[s].role === 'a', Pin = a ? V[(s + 1) % k] : V[s], Pout = a ? V[s] : V[(s + 1) % k];
    mouths.push({ index: mouths.length, side: s, type: sides[s].type, unit: sides[s].unit, role: sides[s].role, n: N[s], Pin, Pout, len: lenOf(s), mid: onSheet([Pin[0] + Pout[0], Pin[1] + Pout[1], Pin[2] + Pout[2]]) });
  }
  for (let r = 0; r < mirrors.length; r++) {
    const ms = [];
    for (let s = 0; s < k; s++) if (sides[s].type === 'mirror' && sides[s].mirror === r) ms.push(s);
    const firstSide = ms[0], lastSide = ms[ms.length - 1], va = V[firstSide], vb = V[(lastSide + 1) % k];
    const da = toDisc(apply(Rc, va)), db = toDisc(apply(Rc, vb));
    const partsM = ms.map((s, idx) => ({ side: s, n: N[s], va: V[s], vb: V[(s + 1) % k], len: lenOf(s), s0: idx / ms.length, s1: (idx + 1) / ms.length }));
    const mMid = partsM[partsM.length >> 1], mp = onSheet([mMid.va[0] + mMid.vb[0], mMid.va[1] + mMid.vb[1], mMid.va[2] + mMid.vb[2]]);
    mirrorList.push({
      index: r, unit: sides[firstSide].unit, sides: ms, firstSide, lastSide, parts: partsM,
      va, vb, midDisc: toDisc(apply(Rc, mp)), azA: Math.atan2(da[1], da[0]), azB: Math.atan2(db[1], db[0]),
      ax: mirrorAxes[r], corners: mirrors[r],
    });
  }
  const depth = HANDLE.depth * Math.min(...mouths.map((m) => m.len));
  const fDepth = funnels.length ? Math.min(0.35 * rho, 0.35 * Math.min(...funnels.map((fn) => Math.min(lenOf((fn.side + k - 1) % k), lenOf((fn.side + 1) % k))))) : 0;
  const mDepth = mirrorList.length ? Math.min(0.35 * rho, 0.35 * Math.min(...mirrorList.map((mr) => Math.min(lenOf((mr.firstSide + k - 1) % k), lenOf((mr.lastSide + 1) % k))))) : 0;
  cell.depth = depth;
  // ---- the tile: the cell's corners off the hinge (and unmerged hinge corners), and their mirror images ----
  const canMerge = (sd, st) => st === 2 && (sd.type === 'cuff' || sd.type === 'open' || sd.type === 'mirror');
  const mergePrev = canMerge(sides[at(k - 1)], sides[hinge].start);
  const mergeNext = canMerge(sides[at(1)], sides[at(1)].start);
  const spec = [];
  if (!mergeNext) spec.push({ v: VA[at(1)], ideal: idealCell[at(1)], xi: xiA[at(1)], side: at(1), mirrored: false, merged: false });
  for (let i = 2; i <= k - 2; i++) spec.push({ v: VA[at(i)], ideal: idealCell[at(i)], xi: xiA[at(i)], side: at(i), mirrored: false, merged: false });
  if (mergePrev) {
    spec.push({ v: VA[at(k - 1)], ideal: idealCell[at(k - 1)], xi: xiA[at(k - 1)], side: at(k - 1), mirrored: false, merged: true });
  } else {
    spec.push({ v: VA[at(k - 1)], ideal: idealCell[at(k - 1)], xi: xiA[at(k - 1)], side: at(k - 1), mirrored: false, merged: false });
    spec.push({ v: VA[at(0)], ideal: idealCell[at(0)], xi: xiA[at(0)], side: at(k - 1), mirrored: true, merged: false });
  }
  for (let i = k - 1; i >= 3; i--) {
    const x = xiA[at(i)];
    spec.push({ v: flipX(VA[at(i)]), ideal: idealCell[at(i)], xi: x ? flipX(x) : null, side: at(i - 1), mirrored: true, merged: false });
  }
  const x2 = xiA[at(2)];
  spec.push({ v: flipX(VA[at(2)]), ideal: idealCell[at(2)], xi: x2 ? flipX(x2) : null, side: at(1), mirrored: !mergeNext, merged: mergeNext });

  const ne = spec.length, Wv = spec.map((q) => (q.ideal ? towardRim([0, 0, 1], q.xi, TIP_DEPTH) : q.v));
  const RS = NA.map((n) => reflection(n));
  // the axis of each handle: the line through the middle of the circle and the middle of the stretch under it
  const axis = [], unitOf = [];
  for (let u = 0; u < g; u++) {
    const inner = sides.findIndex((s) => s.type === 'inner' && s.unit === u);
    axis.push(reflection(apply(A, lineThrough([0, 0, 1], touch[inner]))));
    unitOf.push({ inner, a: (inner + k - 1) % k, b: (inner + 1) % k });
  }
  // the perpendicular bisector of each cross-cap mouth (its touch point is its midpoint, since both corners are pi/2)
  const crossBisector = new Map();
  for (let s = 0; s < k; s++) if (sides[s].type === 'cross') crossBisector.set(s, reflection(apply(A, lineThrough([0, 0, 1], touch[s]))));
  const conj = (m) => mul(MIRROR_Y, mul(m, MIRROR_Y));
  // the colour of a cut, one for each closed curve the surface is cut along: the first handle's cuff 0, the rim 1,
  // then each handle's cuff and the stretch under it, then each cross-cap.
  const hueOf = (s) => (sides[s].type === 'outer' ? (g ? 1 : 0) : sides[s].type === 'cross' ? (g ? g + sides[s].unit - f - mirrors.length : 1 + sides[s].unit - f - mirrors.length) : sides[s].unit === 0 ? 0 : 2 * sides[s].unit + (sides[s].type === 'cuff' ? 0 : 1));
  const pairOf = (s) => {                                       // the copy across the cell's own side s
    const sd = sides[s];
    if (sd.type === 'mirror') return RS[s];
    if (sd.type === 'cross') return mul(mul(RS[s], crossBisector.get(s)), MIRROR_Y);
    if (sd.type !== 'cuff') return mul(RS[s], MIRROR_Y);
    return mul(RS[s], axis[sd.unit]);
  };
  const edges = [];
  for (let e = 0; e < ne; e++) {
    const { side: s, mirrored, merged } = spec[e];
    const sd = sides[s], isOp = isOpen(sd), isMir = isMirror(sd), isCross = sd.type === 'cross';
    const gm = isOp ? null : mirrored ? conj(pairOf(s)) : pairOf(s);
    const normal = mirrored ? flipX(NA[s]) : NA[s].slice();
    edges.push({
      g: gm, cell: null, kind: isOp ? 'open' : isMir ? 'mirror' : 'cut', motion: isOp ? { kind: 'open' } : motionOf(gm),
      partner: isOp || isMir ? e : -1, cls: isOp || isMir ? -1 : sd.type === 'cuff' ? 0 : isCross ? 2 : 1,
      hue: isOp || isMir ? -1 : hueOf(s), halfTurn: false, normal, flip: isCross || isMir ? 1 : 0,
      side: s, mirrored, merged, type: sd.type, unit: sd.unit, ...(isMir ? { mirror: sd.mirror } : {}),
    });
  }
  // (the partner: the edge the copy across this one touches us with)
  const mid = (e) => { const a = Wv[e], b = Wv[(e + 1) % ne]; return onSheet([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); };
  for (let e = 0; e < ne; e++) {
    if (edges[e].kind === 'open' || edges[e].kind === 'mirror') continue;
    const invG = inv(edges[e].g), m = apply(invG, mid(e));
    let best = -1, bd = Infinity;
    for (let f0 = 0; f0 < ne; f0++) {
      if (edges[f0].kind === 'open' || edges[f0].kind === 'mirror') continue;
      if (!matEquals(edges[f0].g, invG, 1e-3)) continue;
      const d = dist(m, mid(f0));
      if (d < bd) { bd = d; best = f0; }
    }
    if (best < 0) {
      for (let f0 = 0; f0 < ne; f0++) {
        if (edges[f0].kind === 'open' || edges[f0].kind === 'mirror') continue;
        const d = dist(m, mid(f0));
        if (d < bd) { bd = d; best = f0; }
      }
      if (bd >= 2e-2) best = -1;
    }
    edges[e].partner = best;
  }
  const idealD = spec.map((q) => q.ideal), xiD = spec.map((q) => q.xi), cuspedD = idealD.some(Boolean);
  const angles = (!cuspedD && mergePrev && mergeNext)
    ? Wv.map((w, i) => angleAt(Wv[(i + ne - 1) % ne], w, Wv[(i + 1) % ne]))
    : Wv.map((_, i) => (idealD[i] ? 0 : Math.acos(Math.max(-1, Math.min(1, -form(edges[(i + ne - 1) % ne].normal, edges[i].normal))))));
  const centre = [0, 0, 1];
  const body = cuspedD ? Math.max(rho, ...Wv.filter((_, i) => !idealD[i]).map((w) => dist(centre, w))) : 0;
  const D = {
    O: null, seed: centre, poly: Wv.map((w) => toKlein(w)), verts: Wv, edges, classes: c ? 3 : 2, angles,
    area: polygonArea(angles), centre, radius: Math.max(...Wv.map((w) => dist(centre, w))),
    ...(cuspedD ? { cusped: true, ideal: idealD, xi: xiD, body } : {}),
    contains(p, eps = 1e-9) { for (const e of edges) if (form(p, e.normal) < -eps) return false; return true; },
  };
  const O = { id: key, kaleidoscope: false, handle: g > 0, ...(c ? { crosscap: true } : {}), ...(f ? { opened: true } : {}) };
  D.O = O;
  // ---- the puff: 0 on the rim's outer/inner stretches, open at mouths, mirrors, and funnel waists ----
  const seams = [];
  for (let s = 0; s < k; s++) if (!isMouth(sides[s]) && !isOpen(sides[s]) && !isMirror(sides[s])) seams.push({ n: N[s], far: Math.max(...V.map((v) => Math.asinh(Math.max(0, form(v, N[s]))))) });
  const profile = (u) => {
    let h = 1;
    for (const s of seams) { const d = Math.asinh(form(u, s.n)); if (!(d > 0)) return 0; h *= Math.sqrt(d / s.far); }
    return h;
  };
  const crosses = mouths.filter((m) => m.type === 'cross');
  const W = { key, parts, cell, sides, mouths, crosses, funnels, mirrors: mirrorList, units: unitOf, depth, fDepth, mDepth, rho, A, Rc, VA, NA, D, O, profile, H: 0, height: null, shape: shapeOf(g, c, cones, f, mirrors.length) };
  // the puff's top is the ball's: `plump` inradii over the paper (a coarse fan's points find the profile's own top)
  const F = fan(W, 18);
  let top = 0;
  for (let v = 0; v < F.count; v++) top = Math.max(top, profile(fromKlein(F.P[2 * v], F.P[2 * v + 1])));
  W.H = top > 0 ? (HANDLE.plump * rho) / top : 0;
  W.height = (u) => W.H * profile(u);
  designHandles(W);
  return W;
}
const shapeOf = (g, c, cones, f = 0, nm = 0) => {
  const parts = [];
  if (g) parts.push(g === 1 ? 'a handle' : g + ' handles');
  if (c) parts.push(c === 1 ? 'a cross-cap' : c + ' cross-caps');
  if (f) parts.push(f === 1 ? 'a funnel' : f + ' funnels');
  if (nm) parts.push(nm === 1 ? 'a mirror' : nm + ' mirrors');
  const fin = cones.filter(Number.isFinite).length, cusp = cones.length - fin;
  if (fin) parts.push(fin === 1 ? 'a spike' : fin + ' spikes');
  if (cusp) parts.push(cusp === 1 ? 'a cusp' : cusp + ' cusps');
  return 'ball with ' + (parts.length <= 2 ? parts.join(' and ') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]);
};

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
  for (const M of W.crosses) {
    const f64 = () => new Float64Array(NF + 1);
    const aFoot = M.a0[0], cx0 = M.c0x[0], cy0 = M.c0y[0], ca0 = Math.cos(aFoot), sa0 = Math.sin(aFoot);
    const L = Math.hypot(M.c0x[NF] - cx0, M.c0y[NF] - cy0);
    M.p1x = f64(); M.p1y = f64(); M.a1 = f64(); M.L = L; M.inward = 0;
    for (let i = 0; i <= NF; i++) {
      const f = i / NF;
      M.p1x[i] = cx0 + f * L * ca0; M.p1y[i] = cy0 + f * L * sa0; M.a1[i] = aFoot;
    }
    M.T0x = f64(); M.T0y = f64(); M.T1x = f64(); M.T1y = f64();
    M.Cx = f64(); M.Cy = f64(); M.al = f64(); M.at = -1;
    lineAt(M, 0, M.T0x, M.T0y, null);
    lineAt(M, 1, M.T1x, M.T1y, null);
    const thB = CROSSCAP_THB, R_cap = M.r / Math.sin(thB), H_cap = 0.95 * M.r, k_cap = 0.56 * M.r;
    const axBase = R_cap * (1 - Math.cos(thB)) + H_cap;
    M.cross = { thB, R_cap, H_cap, k_cap, dir: [ca0, sa0], axMin: axBase - k_cap, axMax: axBase + k_cap };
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
    x0: piece ? -x[0] : x[0], x1: x[1], x2: x[2], q0: q[0], q1: q[1], q2: q[2], piece, h,
    X: q[0] * ch * kk, Y: q[1] * ch * kk, Z: (piece ? sh : -sh) * kk,           // on the closed ball
    c: -1, f: 0, sig: 0, dt: 0, dn: 0, dz: 0, rx: 0, ry: 0, ra: 0,
    fIdx: -1, fFar: 0, fBlend: 0, fTau: 0,
    mIdx: -1, mBlend: 0, mTau: 0,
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
  if (rec.c < 0 && W.funnels.length) {
    let bestF = null, bestV = Infinity;
    for (const F of W.funnels) { const v = form(u, F.n); if (v < bestV) { bestV = v; bestF = F; } }
    if (bestF && (bestV < -1e-7 || bestV < Math.sinh(W.fDepth))) {
      const p = footOn(bestF.n, u), da = dist(bestF.va, p), db = dist(bestF.vb, p);
      rec.fIdx = bestF.index;
      rec.fTau = da <= bestF.len && db <= bestF.len ? da / bestF.len : da < db ? 0 : 1;
      if (bestV < -1e-7) rec.fFar = clamp01(Math.asinh(-bestV) / COLLAR);
      else rec.fBlend = smooth(1 - Math.asinh(Math.max(0, bestV)) / W.fDepth);
    }
  }
  if (rec.c < 0 && rec.fIdx < 0 && W.mirrors.length) {
    let bestM = null, bestPart = null, bestV = Infinity;
    for (const M of W.mirrors) for (const pt of M.parts) {
      const v = form(u, pt.n);
      if (v < bestV) { bestV = v; bestM = M; bestPart = pt; }
    }
    if (bestM && bestV < Math.sinh(W.mDepth)) {
      const p = footOn(bestPart.n, u), da = dist(bestPart.va, p), db = dist(bestPart.vb, p);
      const localTau = da <= bestPart.len && db <= bestPart.len ? da / bestPart.len : da < db ? 0 : 1;
      rec.mIdx = bestM.index;
      rec.mTau = bestPart.s0 + (bestPart.s1 - bestPart.s0) * localTau;
      rec.mBlend = smooth(1 - Math.asinh(Math.max(0, bestV)) / W.mDepth);
    }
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
    if (M.type === 'cross') {
      const pinch = smooth((e - 0.15) / 0.85);
      const uCap = rec.f > HANDLE.round0 ? (rec.f - HANDLE.round0) / (1 - HANDLE.round0) : 0, tCap = 1 - uCap;
      const prof = 1 - 2 * Math.pow(Math.abs(Math.sin(ang)), 3.2);
      const { thB, R_cap, H_cap, k_cap } = M.cross;
      const phi = thB * Math.pow(tCap, 0.72), g = Math.pow(Math.max(0, 1 - tCap * tCap), 1.45);
      const puff = Math.sin(PI * tCap) * 0.24 * M.r * (0.5 + 0.5 * prof);
      const rad = (1 - pinch) * M.r + pinch * (R_cap * Math.sin(phi) + puff);
      const axial = pinch * (R_cap * (Math.cos(phi) - Math.cos(thB)) + g * (H_cap + k_cap * prof));
      const at = (1 - s) * rec.dt + s * axial, an = (1 - s) * rec.dn - s * rad * Math.cos(ang), az = (1 - s) * rec.dz + s * (rec.piece ? 1 : -1) * rad * Math.sin(ang);
      out[o] = cx + at * ca - M.sN * an * sa; out[o + 1] = cy + at * sa + M.sN * an * ca; out[o + 2] = az;
      return;
    }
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

function fan(W, N, extraVerts = 0, useXi = false) {
  const { cell } = W, k = cell.k, VK = cell.VK, kr = Math.tanh(cell.rho), frac = new Float64Array(N + 1), pc = Math.tanh(cell.rho / 2);
  const vtx = (i) => (useXi && cell.ideal && cell.ideal[i] ? [cell.xi[i][0], cell.xi[i][1]] : VK[i]);
  for (let j = 0; j <= N; j++) { const p = pc * (j / N); frac[j] = j === N ? 1 : (2 * p) / (1 + p * p) / kr; }
  return buildFanMesh(k, N, frac, (i, s) => {
    const a = vtx(i), b = vtx((i + 1) % k);
    return [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
  }, extraVerts ? 1 + (k * N * (N + 1)) / 2 + extraVerts : null);
}

function applyNeedles(W, PIn, triFlat, count, N, onHingeIn, fadeIn) {
  const { cell } = W;
  if (!cell.hasIdeal) return { count, P: PIn, tri: triFlat, onHinge: onHingeIn, fade: fadeIn };
  const P = [];
  for (let i = 0; i < count; i++) P.push([PIn[2 * i], PIn[2 * i + 1]]);
  let tri = [];
  for (let i = 0; i < triFlat.length; i += 3) tri.push([triFlat[i], triFlat[i + 1], triFlat[i + 2]]);
  const deep = W.rho + NEEDLE_DEEP;
  const hingeEnd = (cell.hinge + 1) % cell.k;
  const onHingeIdeal = cell.ideal[cell.hinge] || cell.ideal[hingeEnd];
  const fewest = 3;
  for (let c = 0; c < cell.k; c++) {
    if (!cell.ideal[c]) continue;
    const xi = cell.xi[c];
    let q = -1, qd = 1e-6;
    for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - xi[0], P[i][1] - xi[1]); if (d < qd) { qd = d; q = i; } }
    if (q < 0) continue;
    const nb = new Map(), link = (a, b) => { if (!nb.has(a)) nb.set(a, []); nb.get(a).push(b); };
    for (const t of tri) for (let e = 0; e < 3; e++) { link(t[e], t[(e + 1) % 3]); link(t[(e + 1) % 3], t[e]); }
    const steps = new Map([[q, 0]]);
    for (let Q = [q], h = 0; h < Q.length; h++) for (const b of nb.get(Q[h]) || []) if (!steps.has(b)) { steps.set(b, steps.get(Q[h]) + 1); Q.push(b); }
    let m = N >= 20 ? 6 : N >= 8 ? 4 : N >= 5 ? 2 : 1;
    const onRim = (i) => P[i][0] * P[i][0] + P[i][1] * P[i][1] >= 1 - 1e-12;
    while (m > 1 && [...steps].some(([v, d]) => d === m && onRim(v))) m--;
    const keep = [], seen = new Map();
    for (const t of tri) {
      if (Math.min(steps.get(t[0]) ?? 999, steps.get(t[1]) ?? 999, steps.get(t[2]) ?? 999) >= m) { keep.push(t); continue; }
      for (let e = 0; e < 3; e++) {
        const a = t[e], b = t[(e + 1) % 3];
        if (steps.get(a) !== m || steps.get(b) !== m) continue;
        const key = a < b ? a + ',' + b : b + ',' + a;
        seen.set(key, (seen.get(key) || 0) + 1);
      }
    }
    const next = new Map();
    for (const [key, n] of seen) {
      if (n !== 1) continue;
      const [a, b] = key.split(',').map(Number);
      if (!next.has(a)) next.set(a, []);
      if (!next.has(b)) next.set(b, []);
      next.get(a).push(b); next.get(b).push(a);
    }
    const ends = [...next].filter(([, l]) => l.length === 1).map(([v]) => v);
    if (ends.length !== 2 || [...next].some(([v, l]) => l.length > 2 || onRim(v))) continue;
    const mouth = [ends[0]];
    for (let prev = -1, at = ends[0]; ;) {
      const to = next.get(at).find((v) => v !== prev);
      if (to === undefined) break;
      mouth.push(to); prev = at; at = to;
      if (mouth.length > next.size) break;
    }
    if (mouth.length !== next.size) continue;
    tri = keep;
    const n0 = mouth.length, all = mouth.map((v) => fromKlein(P[v][0], P[v][1])), height = (x) => -Math.log(-form(x, xi));
    const top = Math.max(...all.map(height)) + NEEDLE_STEP / 2;
    const across = (t) => {
      const u = t * (n0 - 1), i = Math.min(n0 - 2, Math.floor(u)), f = u - i, a = P[mouth[i]], b = P[mouth[i + 1]];
      return fromKlein(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]));
    };
    const down = (x, level) => towardRim(x, xi, level - height(x));
    const far = (a, b) => dist(fromKlein(P[a][0], P[a][1]), fromKlein(P[b][0], P[b][1]));
    const way = (a, b, cp) => Math.sign((P[b][0] - P[a][0]) * (P[cp][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[cp][0] - P[a][0]));
    const zip = (U, Z) => {
      const even = U.length === Z.length, right = way(U[0], U[U.length - 1], Z[0]);
      let i = 0, j = 0;
      while (i < U.length - 1 || j < Z.length - 1) {
        let up;
        if (j === Z.length - 1) up = true;
        else if (i === U.length - 1) up = false;
        else if (!even) up = (i + 1) / (U.length - 1) <= (j + 1) / (Z.length - 1);
        else if (i !== j) up = i < j;
        else {
          const first = way(U[i], U[i + 1], Z[j]) === right && way(U[i + 1], Z[j + 1], Z[j]) === right;
          const other = way(U[i], Z[j + 1], Z[j]) === right && way(U[i], U[i + 1], Z[j + 1]) === right;
          up = first !== other ? first : far(U[i + 1], Z[j]) <= far(U[i], Z[j + 1]);
        }
        if (up) { tri.push([U[i], U[i + 1], Z[j]]); i++; } else { tri.push([U[i], Z[j + 1], Z[j]]); j++; }
      }
    };
    let last = mouth;
    for (let r = 0; r < 60; r++) {
      const level = top + r * NEEDLE_STEP, A = down(all[0], level), B = down(all[n0 - 1], level), wide = dist(A, B);
      const n = r === 0 ? n0 : Math.max(fewest, Math.min(last.length, 1 + Math.floor(wide / NEEDLE_APART))), row = [];
      for (let i = 0; i < n; i++) {
        const kv = toKlein(i === 0 ? A : i === n - 1 ? B : down(n === n0 ? all[i] : across(i / (n - 1)), level));
        P.push([kv[0], kv[1]]); row.push(P.length - 1);
      }
      zip(last, row);
      last = row;
      if (Math.min(Math.acosh(Math.max(1, A[2])), Math.acosh(Math.max(1, B[2]))) >= deep) break;
    }
  }
  for (const pt of P) {
    if (pt[0] * pt[0] + pt[1] * pt[1] < 1 - 1e-12) continue;
    let at = -1, bd = Infinity;
    cell.xi.forEach((x, i) => { if (!x) return; const d = Math.hypot(pt[0] - x[0], pt[1] - x[1]); if (d < bd) { bd = d; at = i; } });
    if (at >= 0) { pt[0] = cell.VK[at][0]; pt[1] = cell.VK[at][1]; }
  }
  const newCount = P.length, POut = new Float64Array(2 * newCount), triOut = [];
  for (let i = 0; i < newCount; i++) { POut[2 * i] = P[i][0]; POut[2 * i + 1] = P[i][1]; }
  for (const t of tri) {
    const a = P[t[0]], b = P[t[1]], c = P[t[2]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) triOut.push(t[0], t[1], t[2]);
    else triOut.push(t[0], t[2], t[1]);
  }
  const onHinge = new Uint8Array(newCount);
  onHinge.set(onHingeIn.subarray(0, Math.min(count, newCount)));
  if (onHingeIdeal) {
    for (let v = 0; v < newCount; v++) {
      if (onHinge[v]) continue;
      const u = fromKlein(P[v][0], P[v][1]), x = apply(W.A, u);
      if (Math.abs(x[0]) < 1e-6) onHinge[v] = 1;
    }
  }
  let fade = null;
  if (fadeIn) { fade = new Float32Array(newCount); fade.set(fadeIn.subarray(0, Math.min(count, newCount))); }
  return { count: newCount, P: POut, tri: triOut, onHinge, fade };
}

/** Add COLLAR_ROWS flared collar rows beyond every open funnel side in T, tracking per-vertex fade (0 on T, 1 at rim). */
function addCollars(W, F, N, baseCount) {
  if (!W.funnels.length) return { count: baseCount, fade: null };
  const rows = COLLAR_ROWS, per = N + 1, fade = new Float32Array(baseCount + W.funnels.length * rows * per);
  const { P, id, add } = F;
  W.funnels.forEach((fn, fi) => {
    const base = baseCount + fi * rows * per, at = (r, c) => (r === 0 ? id(N, fn.side, c) : base + (r - 1) * per + c);
    for (let c = 0; c <= N; c++) {
      const v0 = id(N, fn.side, c), u0 = fromKlein(P[2 * v0], P[2 * v0 + 1]);
      for (let r = 1; r <= rows; r++) {
        const d = (COLLAR * r) / rows, ch = Math.cosh(d), sh = Math.sinh(d);
        const x = onSheet([ch * u0[0] - sh * fn.n[0], ch * u0[1] - sh * fn.n[1], ch * u0[2] - sh * fn.n[2]]), kq = toKlein(x);
        const v = at(r, c);
        P[2 * v] = kq[0]; P[2 * v + 1] = kq[1];
        fade[v] = r / rows;
      }
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < N; c++) {
      if (c < N / 2) { add(at(r, c), at(r, c + 1), at(r + 1, c)); add(at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)); }
      else { add(at(r, c), at(r, c + 1), at(r + 1, c + 1)); add(at(r, c), at(r + 1, c + 1), at(r + 1, c)); }
    }
  });
  return { count: fade.length, fade };
}

function sidePoints(W, s, steps) {
  const { VK, k } = W.cell, a = VK[s], b = VK[(s + 1) % k], out = [];
  for (let m = 0; m <= steps; m++) { const t = alongSide(m / steps); out.push(fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))); }
  return out;
}

export function tileMesh(W, rings, steps = 0) {
  const extra = W.funnels.length * COLLAR_ROWS * (rings + 1);
  const F = fan(W, rings, extra, W.cell.hasIdeal), { count, fade } = addCollars(W, F, rings, F.count), onHinge = new Uint8Array(count);
  for (let m = 0; m <= rings; m++) onHinge[F.id(rings, W.cell.hinge, m)] = 1;
  const done = applyNeedles(W, F.P, F.tri, count, rings, onHinge, fade);
  return sheetOf(W, done, rings, steps || Math.max(12, rings));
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
    if (isMouth(sides[s])) { ends.push(null); continue; }
    const sNext = (s + 1) % k;
    const pA = cell.ideal && cell.ideal[s] ? [cell.xi[s][0], cell.xi[s][1]] : toKlein(onSide(W, s, isMouth(sides[(s + k - 1) % k]) ? depth : 0));
    const pB = cell.ideal && cell.ideal[sNext] ? [cell.xi[sNext][0], cell.xi[sNext][1]] : toKlein(onSide(W, s, dist(cell.verts[s], cell.verts[sNext]) - (isMouth(sides[sNext]) ? depth : 0)));
    ends.push([pA, pB]);
  }
  const rim = (i, t) => {
    const M = mouthOf.get(i);
    if (M) return toKlein(stripPoint(M, M.role === 'a' ? 1 - t : t, depth));
    const [a, b] = ends[i];
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  const kr = Math.tanh(cell.rho), pin = Math.tanh(cell.rho / 2), frac = new Float64Array(N + 1);
  for (let j = 0; j <= N; j++) { const p = pin * (1 - (1 - j / N) ** 1.7); frac[j] = (2 * p) / (1 + p * p) / kr; }
  const fanCount = 1 + (k * N * (N + 1)) / 2, per = N + 1, nbMouths = fanCount + mouths.length * rows * per, nb = nbMouths + W.funnels.length * COLLAR_ROWS * per;
  const F = buildFanMesh(k, N, frac, rim, nb), { P, tri, id, add } = F;
  const onHinge = new Uint8Array(nb);
  for (let m = 0; m <= N; m++) onHinge[id(N, hinge, m)] = 1;
  const prevSide = (hinge + k - 1) % k, nextSide = (hinge + 1) % k;
  mouths.forEach((M, mi) => {
    const base = fanCount + mi * rows * per, at = (r, c) => (r === 0 ? id(N, M.side, c) : base + (r - 1) * per + c);
    for (let r = 1; r <= rows; r++) for (let c = 0; c <= N; c++) {
      const t = alongSide(c / N), q = toKlein(stripPoint(M, M.role === 'a' ? 1 - t : t, depth * (1 - r / rows) ** 2)), o = 2 * at(r, c);
      P[o] = q[0]; P[o + 1] = q[1];
      if ((M.side === prevSide && c === N) || (M.side === nextSide && c === 0)) onHinge[at(r, c)] = 1;
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < N; c++) {
      if (c < N / 2) { add(at(r, c), at(r, c + 1), at(r + 1, c)); add(at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)); }
      else { add(at(r, c), at(r, c + 1), at(r + 1, c + 1)); add(at(r, c), at(r + 1, c + 1), at(r + 1, c)); }
    }
  });
  const { fade } = addCollars(W, F, N, nbMouths);
  const done = applyNeedles(W, P, tri, nb, N, onHinge, fade);
  return sheetOf(W, done, N, steps || Math.max(2 * N, 40));
}
/** A mesh of the cell made the tile's: the cell and its mirror image, one sheet (the hinge's points are both pieces'). */
function sheetOf(W, F, density, per) {
  const nb = F.count, { cell, D } = W, k = cell.k, hinge = cell.hinge, twin = new Int32Array(nb);
  let n = nb;
  for (let v = 0; v < nb; v++) twin[v] = F.onHinge[v] ? v : n++;
  const X = new Float64Array(3 * n), U = new Float64Array(3 * n), uv = new Float32Array(2 * n), piece = new Uint16Array(n);
  const fade = F.fade ? new Float32Array(n) : null;
  for (let v = 0; v < nb; v++) {
    const u = fromKlein(F.P[2 * v], F.P[2 * v + 1]), x = apply(W.A, u), w = twin[v];
    if (w === v) x[0] = 0;
    X[3 * v] = x[0]; X[3 * v + 1] = x[1]; X[3 * v + 2] = x[2]; U[3 * v] = u[0]; U[3 * v + 1] = u[1]; U[3 * v + 2] = u[2];
    const d = toDisc(x);
    uv[2 * v] = d[0]; uv[2 * v + 1] = d[1];
    if (fade) fade[v] = F.fade[v];
    if (w !== v) {
      X[3 * w] = -x[0]; X[3 * w + 1] = x[1]; X[3 * w + 2] = x[2]; U[3 * w] = u[0]; U[3 * w + 1] = u[1]; U[3 * w + 2] = u[2];
      uv[2 * w] = -d[0]; uv[2 * w + 1] = d[1]; piece[w] = 1;
      if (fade) fade[w] = F.fade[v];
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
  return { n, X, U, uv, piece, tri, boundary, density, ...(fade ? { fade } : {}) };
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
  const keyOf = (e) => (e.kind === 'mirror' ? 'm' + e.mirror : 'c' + e.hue);
  const count = new Map(), cuff = new Map(), mir = new Map(), ord = new Map();
  for (const e of D.edges) {
    if (e.kind === 'open' || (e.kind !== 'mirror' && e.hue < 0)) continue;
    const k = keyOf(e);
    count.set(k, (count.get(k) || 0) + 1);
    if (e.type === 'cuff') cuff.set(k, true);
    if (e.kind === 'mirror') { mir.set(k, true); ord.set(k, e.mirror | 0); }
    else ord.set(k, e.hue);
  }
  const groupKey = (g) => keyOf(D.edges[g.edges[0]]);
  return {
    firstKey: (e) => keyOf(e),
    firstOrder: (a, b) => {
      const ka = groupKey(a), kb = groupKey(b);
      return (count.get(ka) - count.get(kb))
        || ((mir.get(ka) ? 1 : 0) - (mir.get(kb) ? 1 : 0))
        || ((cuff.get(kb) ? 1 : 0) - (cuff.get(ka) ? 1 : 0))
        || (ord.get(ka) - ord.get(kb));
    },
    firstSeconds: (n) => (n < FIRST_MANY ? TIMING.first : Math.max(FIRST_LEAST, FIRST_ALL / n)),
  };
}

/** The copies of the tile that reach the shown part of the disc, in tiling.js's shape (buildPlan, limits.grow). */
export function growCopies(W, show = SHOW, most = COPIES_MOST) {
  const D = W.D, ne = D.edges.length, c0 = D.centre, far = 2 * Math.atanh(show), mid = [0, 0, 1];
  const lens = D.edges.map((e) => (e.g ? dist(c0, apply(e.g, c0)) : 0));
  const index = new Near(), d0 = toDisc(c0);
  const copies = [{ index: 0, g: ident(), parent: -1, depth: 0, edge: -1, centre: c0.slice(), r: Math.hypot(d0[0], d0[1]), flip: 0, err: 0, d: 0 }];
  index.add(c0);
  let layer = [0];
  while (layer.length && copies.length < most) {
    const fresh = new Near(), found = [];
    for (const a of layer) {
      const h = copies[a];
      for (let i = 0; i < ne; i++) {
        if (!D.edges[i].g) continue;
        const g = mul(h.g, D.edges[i].g), raw = apply(g, c0);
        if (!Number.isFinite(raw[0] + raw[1] + raw[2]) || !(raw[2] > 0)) continue;
        // (err: the share of its digits the product has lost; a point that far out is moved by that share of cosh dc)
        const c = onSheet(raw), dc = Math.acosh(Math.max(1, c[2])), err = (h.err + ROUNDING) * Math.exp(Math.max(0, h.d + lens[i] - dc));
        if (err * Math.cosh(dc) > KNOWN) continue;
        if (index.find(c) >= 0) continue;
        if (fromTile(D, apply(inv(g), mid)) > far) continue;
        const d = toDisc(c), at = fresh.find(c), cand = { g, parent: a, edge: i, centre: c, r: Math.hypot(d[0], d[1]), flip: h.flip ^ D.edges[i].flip, err, d: dc };
        // (the parent nearest the middle of the disc: the pattern grows outward)
        if (at < 0) { fresh.add(c); found.push(cand); } else if (h.r < copies[found[at].parent].r - 1e-9) found[at] = cand;
      }
    }
    const next = [];
    for (const f of found) {
      if (copies.length >= most) break;
      index.add(f.centre);
      const id = copies.length;
      copies.push({ index: id, g: f.g, parent: f.parent, depth: copies[f.parent].depth + 1, edge: f.edge, centre: f.centre, r: f.r, flip: f.flip, err: f.err, d: f.d });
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
 * The print of the tile as the renderer's shape print (print.js, bakePrint): one comma on each half of the tile,
 * each wholly inside its half, so the copies of the tile carry the whole pattern and nothing of a comma is cut.
 */
function bakePrintOf(W, size, hold = null) {
  const { D, rho, depth } = W, box = printBox(D, 0.09, hold);
  const room = Math.max(0.05 * rho, 0.84 * (rho - 0.6 * depth));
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

export function buildUnfoldHandle(key, opts = {}) {
  const W = handleWorld(key);
  return W ? buildBookScene(W, key, opts) : null;
}

export function buildUnfoldBook(key, opts = {}) {
  const W = bookWorld(key);
  return W ? buildBookScene(W, key, opts) : null;
}

function buildBookScene(W, key, { bakePrint = true, chart = 'disc' } = {}) {
  const hypChart = chart === 'klein' ? 'klein' : 'disc';
  const xyOf = (x, y) => { if (hypChart !== 'klein') return [x, y]; const k = 2 / (1 + x * x + y * y); return [x * k, y * k]; };
  const { D, O, cell } = W, k = cell.k;
  const mesh = foldMesh(W, ringsFor(k)), n = mesh.n;
  const recs = new Array(n);
  for (let v = 0; v < n; v++) recs[v] = recOf(W, [mesh.U[3 * v], mesh.U[3 * v + 1], mesh.U[3 * v + 2]], mesh.piece[v]);
  const seamOf = new Map();
  const edges = mesh.boundary.map((b) => {
    const m = b.piece.length, rs = new Array(m), open = b.kind === 'open', mirror = b.kind === 'mirror', seam = mirror || open ? -1 : b.hue;
    const E = D.edges[b.edge], onSeamLine = W.cell.hasIdeal && (E.type === 'outer' || E.type === 'inner'), nSide = onSeamLine ? W.cell.normals[E.side] : null;
    for (let i = 0; i < m; i++) {
      let u = [b.U[3 * i], b.U[3 * i + 1], b.U[3 * i + 2]];
      if (nSide) u = footOn(nSide, u);
      const r = recOf(W, u, b.piece[i]);
      if (mirror) r.onMirror = true;
      rs[i] = r;
    }
    seamOf.set(b.edge, seam);
    return { edge: b.edge, mirror, open, waist: open, color: seam >= 0 ? hexToRgb(classColor(seam)) : null, seam, X: b.X, cells: b.piece, recs: rs, out: new Float32Array(3 * m) };
  });
  const hp = sidePoints(W, cell.hinge, 16), creases = [{ X: null, cell: 1, recs: hp.map((u) => recOf(W, u, 1)), out: new Float32Array(3 * hp.length) }];
  const cones = [];
  W.sides.forEach((s, i) => {
    if (s.cone >= 0) {
      const ideal = s.start === Infinity;
      const onH = i === cell.hinge || i === (cell.hinge + 1) % k;
      for (const piece of (onH ? [0] : [0, 1])) {
        const rec = recOf(W, cell.verts[i], piece);
        cones.push({ q: [rec.x0, rec.x1, rec.x2], cell: piece, h: 0, rec, order: s.start, onMirror: false, label: ideal ? '∞' : String(s.start), cls: s.cone, p: [0, 0, 0], ideal });
      }
    }
  });
  let mirCornerCls = W.parts.cones.length;
  W.sides.forEach((s, i) => {
    if (!s.cornerOrder) return;
    const order = s.cornerOrder, ideal = order === Infinity, cls = mirCornerCls++;
    const onH = i === cell.hinge || i === (cell.hinge + 1) % k;
    for (const piece of (onH ? [0] : [0, 1])) {
      const rec = recOf(W, cell.verts[i], piece);
      cones.push({ q: [rec.x0, rec.x1, rec.x2], cell: piece, h: 0, rec, order, onMirror: true, label: '∗' + (ideal ? '∞' : order), cls, p: [0, 0, 0], ideal });
    }
  });
  let print = null;
  if (bakePrint) {
    try { print = bakePrintOf(W, bakeDiscSize(D), mesh.fade ? mesh.uv : null); } catch { print = null; }
  }
  const c = W.crosses.length;
  const axes = W.crosses.map(() => new Float32Array(3 * 9));
  const doubleLine = c ? (t) => {
    const st = newState();
    stateAt(W, t, st);
    return doubleLines(W, st, axes);
  } : null;
  const book = HANDLE.book, stops = [{ t: 0, label: 'flat' }, { t: book, label: c && !W.units.length ? 'cuts open' : 'handles cut' }, { t: 1, label: 'closed' }];
  const scene = {
    id: key,
    group: { id: key, fold: W.units.length ? 'handle' : 'crosscap', shape: W.shape, ...(c ? { crosscap: true } : {}) },
    domain: D,
    fold: { still: false, stops, duration: HANDLE.seconds, creaseAlpha: (t) => 1 - smooth((clamp01(t) / book - 0.45) / 0.55), ...(doubleLine ? { doubleLine } : {}) },
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece, ...(mesh.fade ? { fade: mesh.fade } : {}) }, n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops, duration: HANDLE.seconds,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    fade: mesh.fade ? { mode: 3, p: [0, 0, 0], q: [0, 0, 0], k: [0, 1, FUNNEL_FADE] } : null,
    standTurn: PI / 2,
    anchors: [
      ...W.units.map((u) => ({ kind: 'handle', xy: xyOf(u.apex[0], u.apex[1]) })),
      ...W.crosses.map((m) => ({ kind: 'cross', xy: xyOf(m.p1x[NF], m.p1y[NF]) })),
    ],
    hyp: {
      chart: hypChart,
      O, D, mesh, def: { shape: W.shape }, flat: null, fold: null, funnels: W.funnels.length > 0,
      handle: { W, recs, state: newState(), axes },
      map: mapUnfoldHandle,
      limits: { grow: () => growCopies(W), ...firstCopies(D) },
      meshOf: (density) => tileMesh(W, Math.max(1, Math.round(density)), Math.max(4, 2 * Math.round(density))),
    },
  };
  return initHypScene(scene, mapUnfoldHandle);
}

function doubleLines(W, state, axes) {
  if (state.leg !== 1 || !axes.length) return [];
  const pinch = smooth((state.e - 0.15) / 0.85);
  if (!(pinch > CROSSCAP_DOUBLE_FROM)) return [];
  const share = pinch >= 1 ? 1 : pinch * smooth((pinch - CROSSCAP_DOUBLE_FROM) / (1 - CROSSCAP_DOUBLE_FROM));
  const out = [];
  for (let j = 0; j < W.crosses.length; j++) {
    const M = W.crosses[j], arr = axes[j], { axMin, axMax, dir } = M.cross;
    const d0 = axMax - share * (axMax - axMin), cx = M.Cx[NF], cy = M.Cy[NF];
    for (let i = 0; i < 9; i++) {
      const d = d0 + (axMax - d0) * (i / 8);
      arr[3 * i] = cx + d * dir[0]; arr[3 * i + 1] = cy + d * dir[1]; arr[3 * i + 2] = 0;
    }
    out.push(arr);
  }
  return out;
}

export function mapUnfoldHandle(scene, t) {
  t = clamp01(t);
  const { W, recs, state, axes } = scene.hyp.handle, { pos, n } = scene;
  stateAt(W, t, state);
  let bad = 0;
  for (let v = 0; v < n; v++) put(W, recs[v], state, pos, 3 * v);
  const putZero = (rec, arr, o) => {
    put(W, rec, state, arr, o);
    if (!Number.isFinite(arr[o] + arr[o + 1] + arr[o + 2])) { bad++; arr[o] = arr[o + 1] = arr[o + 2] = 0; }
  };
  for (const e of scene.edges) for (let i = 0; i < e.recs.length; i++) putZero(e.recs[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0; i < c.recs.length; i++) putZero(c.recs[i], c.out, 3 * i);
  for (const c of scene.cones) putZero(c.rec, c.p, 0);
  scene.axis = doubleLines(W, state, axes);
  if (scene.hyp.chart === 'klein') {
    toKleinInPlace(pos);
    for (const e of scene.edges) toKleinInPlace(e.out);
    for (const c of scene.creases) toKleinInPlace(c.out);
    for (const c of scene.cones) toKleinInPlace(c.p);
    for (const a of scene.axis) toKleinInPlace(a);
  }
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

/**
 * First-leg 3D morph start sets for handle surfaces (o2..ooooooo, including ooo, and handle + cross-cap surfaces
 * such as ox, oxx, o2x): maps every vertex, seam sample, crease sample, cone point, and cross-cap seam from the
 * page's exact 3D figure (sphere + spikes + g round handle tubes + c pinched cross-cap domes) to unfold-handle's
 * closed surface so entering Unfold morphs smoothly instead of cross-fading two mismatched shapes.
 */
export function handleLeadSets(scene, place, pose) {
  if (!scene || !scene.hyp || !scene.hyp.handle || !place || !pose || !pose.pieces || pose.pieces.length !== 1) return null;
  const ball = pose.pieces[0], tubes = pose.tubes || [], { W, recs } = scene.hyp.handle;
  const crossEnds = (ball.ends || []).filter((e) => e.kind === 'cross');
  const funnelEnds = (ball.ends || []).filter((e) => e.kind === 'mirror' && e.flare && e.bell && Array.isArray(e.bell.rings) && e.bell.rings.length >= 2);
  const mirrorEnds = (ball.ends || []).filter((e) => (e.kind === 'mirror' && !e.flare) || e.kind === 'crown');
  if (!ball || ball.shape || tubes.length !== W.units.length || crossEnds.length !== W.crosses.length || funnelEnds.length !== W.funnels.length || mirrorEnds.length !== W.mirrors.length || !(ball.R > 0)) return null;
  const reachEnds = (ball.ends || []).filter((e) => e.kind !== 'cross').map((e) => (e.kind === 'crown' ? { ...e, kind: 'neck' } : e));
  const reach = ballReach({ R: ball.R, ends: reachEnds }, HORN_LOG);
  if (!reach) return null;
  const isKlein = scene.hyp.chart === 'klein';
  const toFoldPt = (x, y, z = 0) => (isKlein ? toKleinPt(x, y, z) : [x, y, z]);
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Fold-space closed ball aspect ratio (rescale z puff up to a round unit sphere centered on ball.c).
  let maxXY = 0, maxZ = 0;
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.c < 0 && !(r.fFar > 0)) {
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
  const azPlane = unit3(cross3(ax, ay));
  const toWorldDir = (x, y, z) => unit3([
    x * ax[0] + y * ay[0] + z * az[0],
    x * ax[1] + y * ay[1] + z * az[1],
    x * ax[2] + y * ay[2] + z * az[2],
  ]);

  // Bijectively pair each Unfold handle unit to its nearest figure tube midpoint, and record equator azimuthal anchors.
  const azAnchors = [];
  const foldAz = (x, y) => Math.atan2(y, x);
  const worldAz = (d) => Math.atan2(dot3(d, ay), dot3(d, ax));
  const usedT = new Array(tubes.length).fill(false);
  const unitTube = new Array(W.units.length);
  for (let u = 0; u < W.units.length; u++) {
    const aw = place.toWorld(toFoldPt(W.units[u].apex[0], W.units[u].apex[1], 0));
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
    const wa = place.toWorld(toFoldPt(Ma.c0x[0], Ma.c0y[0], 0)), wb = place.toWorld(toFoldPt(Mb.c0x[0], Mb.c0y[0], 0));
    const swap = (dist3(wa, tb.b.rimC) + dist3(wb, tb.a.rimC)) < (dist3(wa, tb.a.rimC) + dist3(wb, tb.b.rimC));
    azAnchors.push({ src: foldAz(Ma.c0x[0], Ma.c0y[0]), dst: worldAz((swap ? tb.b : tb.a).dir) });
    azAnchors.push({ src: foldAz(Mb.c0x[0], Mb.c0y[0]), dst: worldAz((swap ? tb.a : tb.b).dir) });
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

  // Bijectively pair each cross-cap mouth to its nearest figure cross-cap end.
  const usedC = new Array(crossEnds.length).fill(false);
  const pairedCross = new Array(W.crosses.length);
  for (let j = 0; j < W.crosses.length; j++) {
    const M = W.crosses[j], mw = place.toWorld(toFoldPt(M.p1x[NF], M.p1y[NF], 0));
    let best = -1, bd = Infinity;
    for (let ci = 0; ci < crossEnds.length; ci++) {
      if (usedC[ci]) continue;
      const e = crossEnds[ci];
      if (!e || !e.dir || !Number.isFinite(e.thB + e.H + e.k)) return null;
      const ew = [ball.c[0] + ball.R * e.dir[0], ball.c[1] + ball.R * e.dir[1], ball.c[2] + ball.R * e.dir[2]];
      const d = dist3(mw, ew);
      if (d < bd) { bd = d; best = ci; }
    }
    if (best < 0) return null;
    usedC[best] = true;
    const e = crossEnds[best];
    pairedCross[j] = e;
    const atCap = crosscapPoint(ball, e), fr = e.front || [0, 1, 0], fdot = dot3(fr, e.dir);
    const e1 = unit3([fr[0] - fdot * e.dir[0], fr[1] - fdot * e.dir[1], fr[2] - fdot * e.dir[2]]);
    const e2 = unit3(cross3(e.dir, e1));
    const qi = toDisc(apply(W.Rc, M.Pin)), qo = toDisc(apply(W.Rc, M.Pout));
    const wN = sub3(place.toWorld(toFoldPt(qo[0], qo[1], 0)), place.toWorld(toFoldPt(qi[0], qi[1], 0)));
    const sE2 = dot3(wN, e2) >= 0 ? 1 : -1;
    mouthEval[M.index] = (uFrac, sig, piece) => atCap(clamp01(1 - uFrac), sE2 * (piece ? PI * sig - PI / 2 : -PI / 2 - PI * sig), [0, 0, 0]);
    azAnchors.push({ src: foldAz(M.c0x[NF], M.c0y[NF]), dst: worldAz(e.dir) });
  }

  // Bijectively pair each funnel waist to its nearest figure funnel end and build bell/waist evaluators.
  const usedF = new Array(funnelEnds.length).fill(false);
  const funnelEval = new Array(W.funnels.length);
  for (let j = 0; j < W.funnels.length; j++) {
    const F = W.funnels[j], fw = place.toWorld(toFoldPt(F.midDisc[0], F.midDisc[1], 0));
    let best = -1, bd = Infinity;
    for (let fi = 0; fi < funnelEnds.length; fi++) {
      if (usedF[fi]) continue;
      const e = funnelEnds[fi];
      if (!e || !e.dir || !Number.isFinite(e.rimH + e.rimR + e.thB)) return null;
      const ew = e.rimC || [ball.c[0] + e.dir[0] * e.rimH, ball.c[1] + e.dir[1] * e.rimH, ball.c[2] + e.dir[2] * e.rimH];
      const d = dist3(fw, ew);
      if (d < bd) { bd = d; best = fi; }
    }
    if (best < 0) return null;
    usedF[best] = true;
    const e = funnelEnds[best], ey = unit3(cross3(azPlane, e.dir)), rings = e.bell.rings, last = rings.length - 1;
    const azE = worldAz(e.dir), rimAng = Math.atan2(e.rimR, e.rimH);
    azAnchors.push({ src: F.azA, dst: azE - rimAng });
    azAnchors.push({ src: F.azB, dst: azE + rimAng });
    funnelEval[j] = (tau, far, piece) => {
      const q = clamp01(far) * last, i0 = Math.min(last - 1, Math.floor(q)), fr = q - i0;
      const A = rings[i0].A + (rings[i0 + 1].A - rings[i0].A) * fr, Bq = rings[i0].B + (rings[i0 + 1].B - rings[i0].B) * fr;
      const cs = -Math.cos(PI * tau), sn = Math.sin(PI * tau) * (piece ? 1 : -1);
      const h = e.rimH + e.rimR * A, w = e.rimR * Bq;
      return [
        ball.c[0] + e.dir[0] * h + w * (cs * ey[0] + sn * az[0]),
        ball.c[1] + e.dir[1] * h + w * (cs * ey[1] + sn * az[1]),
        ball.c[2] + e.dir[2] * h + w * (cs * ey[2] + sn * az[2]),
      ];
    };
  }

  // Bijectively pair each mirror boundary to its nearest figure mirror/crown end and build rim evaluators.
  const usedM = new Array(mirrorEnds.length).fill(false);
  const mirrorEval = new Array(W.mirrors.length);
  for (let j = 0; j < W.mirrors.length; j++) {
    const M = W.mirrors[j], mw = place.toWorld(toFoldPt(M.midDisc[0], M.midDisc[1], 0));
    let best = -1, bd = Infinity;
    for (let mi = 0; mi < mirrorEnds.length; mi++) {
      if (usedM[mi]) continue;
      const e = mirrorEnds[mi];
      if (!e || !e.dir || !Number.isFinite(e.rimH + e.rimR + e.thB)) return null;
      const ew = e.rimC || [ball.c[0] + e.dir[0] * e.rimH, ball.c[1] + e.dir[1] * e.rimH, ball.c[2] + e.dir[2] * e.rimH];
      const d = dist3(mw, ew);
      if (d < bd) { bd = d; best = mi; }
    }
    if (best < 0) return null;
    usedM[best] = true;
    const e = mirrorEnds[best], ey = unit3(cross3(azPlane, e.dir));
    const azE = worldAz(e.dir), rimAng = Math.atan2(e.rimR, e.rimH);
    azAnchors.push({ src: M.azA, dst: azE - rimAng });
    azAnchors.push({ src: M.azB, dst: azE + rimAng });
    if (e.kind === 'crown') {
      const cup = cupOf(ball, e), rim = cup.rim, nC = rim.k, lLean = Math.hypot(1, cup.lean);
      const axM = M.ax, corners = M.corners, same = (a, b) => a.length === b.length && a.every((x, idx) => x === b[idx]);
      let phi0 = 0;
      if (nC > 0) {
        let rMatch = 0;
        for (let r = 0; r < nC; r++) {
          const B = corners.slice(r).concat(corners.slice(0, r));
          if (axM.q === 2 && axM.p === 2 && nC % 2 === 0 && same(B.slice(nC / 2), axM.side.slice().reverse())) { rMatch = r; break; }
          if (axM.q > 2 && axM.p === 2 && nC % 2 === 1 && axM.q === 2 * B[0] && same(B.slice(1, 1 + (nC - 1) / 2), axM.side)) { rMatch = r; break; }
          if (axM.q > 2 && axM.p > 2 && nC % 2 === 0 && axM.q === 2 * B[0] && axM.p === 2 * B[nC / 2] && same(B.slice(1, nC / 2), axM.side)) { rMatch = r; break; }
        }
        phi0 = axM.q === 2 ? rim.mid(rMatch) - PI / nC : rim.mid(rMatch);
      }
      const sg = dot3(cup.out(phi0 + PI / 2), az) <= 0 ? 1 : -1;
      const farEnd0 = nC > 0 && axM.q === Infinity, farEnd1 = nC > 0 && axM.p === Infinity;
      const kC = W.cell.k;
      const nMir0 = W.cell.normals[M.firstSide], nSeam0 = W.cell.normals[(M.firstSide + kC - 1) % kC];
      const nMir1 = W.cell.normals[M.lastSide], nSeam1 = W.cell.normals[(M.lastSide + 1) % kC];
      const idxOfPhi = (ang) => { const [idx] = rim.off(ang); return idx; };
      const iEnd0 = farEnd0 ? idxOfPhi(phi0) : -1, iEnd1 = farEnd1 ? idxOfPhi(phi0 + sg * PI) : -1;
      const cutAlong = (pt, nS, wideAng) => {
        // Fraction along M where distance to adjacent seam reaches mDepth (keeps entire seam needle inside horn).
        let lo = 0, hi = pt.len;
        const limS = Math.sinh(W.mDepth);
        if (form(pt.vb, nS) > limS) {
          for (let it = 0; it < 20; it++) {
            const md = (lo + hi) / 2, p = onSheet(geodesicAt(pt.va, pt.vb, pt.len, md));
            if (form(p, nS) < limS) lo = md; else hi = md;
          }
        }
        return Math.min(0.82, Math.max(0.22, wideAng / PI, (pt.s1 - pt.s0) * ((lo + hi) / (2 * pt.len)) + 0.03));
      };
      let cut0 = farEnd0 ? cutAlong(M.parts[0], nSeam0, rim.wide[iEnd0]) : 0;
      let cut1 = farEnd1 ? cutAlong({ ...M.parts[M.parts.length - 1], va: M.parts[M.parts.length - 1].vb, vb: M.parts[M.parts.length - 1].va }, nSeam1, rim.wide[iEnd1]) : 0;
      if (cut0 + cut1 > 0.88) { const sc = 0.88 / (cut0 + cut1); cut0 *= sc; cut1 *= sc; }
      const rimPhi = (tau, sideDir) => {
        const a0 = farEnd0 ? rim.wide[iEnd0] : 0, a1 = farEnd1 ? rim.wide[iEnd1] : 0;
        const u = clamp01((tau - cut0) / Math.max(1e-6, 1 - cut0 - cut1));
        return phi0 + sideDir * (a0 + (PI - a0 - a1) * u);
      };
      mirrorEval[j] = (rec, px, py, pz) => {
        const tau = rec.mTau, sideDir = sg * (rec.piece ? -1 : 1);
        const wB = smooth(rec.mBlend / 0.35);
        let target;
        if (farEnd0 && tau < cut0) {
          const tUp = 1 - tau / cut0;
          const qU = apply(inv(W.Rc), [rec.q0, rec.q1, rec.q2]);
          const dm = Math.max(0, form(qU, nMir0)), ds = Math.max(0, form(qU, nSeam0));
          const w = rec.onMirror ? 1 : (ds + dm > 1e-12 ? ds / (ds + dm) : 0);
          const sgn = sideDir * w * rim.half[iEnd0] * endHalf(tUp);
          target = cup.past(iEnd0, (tUp * HORN_LEN) / lLean, sgn);
        } else if (farEnd1 && tau > 1 - cut1) {
          const tUp = 1 - (1 - tau) / cut1;
          const qU = apply(inv(W.Rc), [rec.q0, rec.q1, rec.q2]);
          const dm = Math.max(0, form(qU, nMir1)), ds = Math.max(0, form(qU, nSeam1));
          const w = rec.onMirror ? 1 : (ds + dm > 1e-12 ? ds / (ds + dm) : 0);
          const sgn = -sideDir * w * rim.half[iEnd1] * endHalf(tUp);
          target = cup.past(iEnd1, (tUp * HORN_LEN) / lLean, sgn);
        } else {
          const phi = rimPhi(tau, sideDir);
          if (rec.mBlend <= 0.35) {
            const cup0 = cup.at(0, phi);
            return [px + (cup0[0] - px) * wB, py + (cup0[1] - py) * wB, pz + (cup0[2] - pz) * wB];
          }
          const uCup = smooth((rec.mBlend - 0.35) / 0.65);
          return cup.at(uCup, phi);
        }
        return rec.mBlend <= 0.35
          ? [px + (target[0] - px) * wB, py + (target[1] - py) * wB, pz + (target[2] - pz) * wB]
          : target;
      };
    } else {
      mirrorEval[j] = (rec, px, py, pz) => {
        const cs = -Math.cos(PI * rec.mTau), sn = Math.sin(PI * rec.mTau) * (rec.piece ? 1 : -1);
        const rimPt = [
          ball.c[0] + e.dir[0] * e.rimH + e.rimR * (cs * ey[0] + sn * az[0]),
          ball.c[1] + e.dir[1] * e.rimH + e.rimR * (cs * ey[1] + sn * az[1]),
          ball.c[2] + e.dir[2] * e.rimH + e.rimR * (cs * ey[2] + sn * az[2]),
        ];
        return [px + (rimPt[0] - px) * rec.mBlend, py + (rimPt[1] - py) * rec.mBlend, pz + (rimPt[2] - pz) * rec.mBlend];
      };
    }
  }

  // Add cone -> spike azimuthal anchors, collect cusp horn definitions, and build piecewise-linear azimuthal warp.
  const spikes = (ball.ends || []).filter((e) => e.kind === 'spike');
  const seenCones = new Set();
  const cuspHorns = [];
  for (const c of scene.cones) {
    if (c.onMirror || seenCones.has(c.cls)) continue;
    seenCones.add(c.cls);
    const f = place.match && place.match.get(c.cls);
    const sp = spikes.find((e) => e.f === f);
    if (sp && sp.dir) {
      azAnchors.push({ src: foldAz(c.rec.X, c.rec.Y), dst: worldAz(sp.dir) });
      if (c.ideal && sp.cusp) {
        const si = W.sides.findIndex((s) => s.cone === c.cls);
        if (si >= 0) {
          const n1 = apply(W.Rc, W.cell.normals[(si + W.cell.k - 1) % W.cell.k]), n2 = apply(W.Rc, W.cell.normals[si]);
          const mouth = HORN_MOUTH * (form([0, 0, 1], n1) + form([0, 0, 1], n2));
          if (mouth > 1e-12) cuspHorns.push({ n1, n2, mouth, th0: sp.th0, A: sp.dir, B: unit3(cross3(azPlane, sp.dir)), C: az });
        }
      }
    }
  }
  let warpAz = null;
  if (azAnchors.length >= 2) {
    azAnchors.sort((a, b) => a.src - b.src);
    const TAU = 2 * PI, nA = azAnchors.length, srcs = [], dsts = [];
    for (let i = 0; i < nA; i++) {
      srcs.push(azAnchors[i].src);
      if (i === 0) dsts.push(azAnchors[0].dst);
      else {
        let d = azAnchors[i].dst - dsts[i - 1];
        d -= TAU * Math.floor(d / TAU);
        dsts.push(dsts[i - 1] + d);
      }
    }
    const endDst = dsts[0] + TAU;
    let mono = endDst > dsts[nA - 1] + 1e-4 && Math.abs(endDst - dsts[0] - TAU) < 1e-6;
    for (let i = 1; i < nA && mono; i++) if (!(dsts[i] > dsts[i - 1] + 1e-4)) mono = false;
    if (mono) {
      warpAz = (a) => {
        let x = a;
        if (x < srcs[0]) x += TAU;
        for (let i = 0; i < nA; i++) {
          const s0 = srcs[i], s1 = i + 1 < nA ? srcs[i + 1] : srcs[0] + TAU;
          if (x <= s1 + 1e-9 || i === nA - 1) {
            const d0 = dsts[i], d1 = i + 1 < nA ? dsts[i + 1] : endDst;
            const span = s1 - s0;
            return span > 1e-9 ? d0 + ((x - s0) / span) * (d1 - d0) : d0;
          }
        }
        return a;
      };
    }
  }

  const fNeck = HANDLE.round0;
  const startOf = (rec) => {
    let dBall;
    if (warpAz) {
      const rEq = Math.hypot(rec.X, rec.Y), z = rec.Z * zScale, l = Math.hypot(rEq, z) || 1;
      if (rEq > 1e-9) {
        const azW = warpAz(Math.atan2(rec.Y, rec.X)), wx = (rEq / l) * Math.cos(azW), wy = (rEq / l) * Math.sin(azW), wz = z / l;
        dBall = [wx * ax[0] + wy * ay[0] + wz * az[0], wx * ax[1] + wy * ay[1] + wz * az[1], wx * ax[2] + wy * ay[2] + wz * az[2]];
      } else dBall = toWorldDir(rec.X, rec.Y, z);
    } else dBall = toWorldDir(rec.X, rec.Y, rec.Z * zScale);
    if (cuspHorns.length) {
      const q = [rec.q0, rec.q1, rec.q2];
      for (const H of cuspHorns) {
        const a = Math.max(0, form(q, H.n1)), b = Math.max(0, form(q, H.n2)), t = (a + b) / H.mouth;
        if (!(t < HORN_BLEND)) continue;
        const om = smooth((HORN_BLEND - t) / (HORN_BLEND - 1)), w = a + b > 1e-300 ? a / (a + b) : 0.5;
        const g = H.th0 * Math.max(HORN_TOP, Math.min(1, t)), cg = Math.cos(g), sg = Math.sin(g), cw = -Math.cos(PI * w), sw = Math.sin(PI * w) * (rec.piece ? 1 : -1);
        dBall = unit3([
          (1 - om) * dBall[0] + om * (cg * H.A[0] + sg * (cw * H.B[0] + sw * H.C[0])),
          (1 - om) * dBall[1] + om * (cg * H.A[1] + sg * (cw * H.B[1] + sw * H.C[1])),
          (1 - om) * dBall[2] + om * (cg * H.A[2] + sg * (cw * H.B[2] + sw * H.C[2])),
        ]);
      }
    }
    const rBall = reach(dBall);
    const px = ball.c[0] + rBall * dBall[0], py = ball.c[1] + rBall * dBall[1], pz = ball.c[2] + rBall * dBall[2];
    if (rec.fIdx >= 0) {
      const evalBell = funnelEval[rec.fIdx];
      if (rec.fFar > 0) return evalBell(rec.fTau, rec.fFar, rec.piece);
      if (rec.fBlend > 0) {
        const rim = evalBell(rec.fTau, 0, rec.piece);
        return [px + (rim[0] - px) * rec.fBlend, py + (rim[1] - py) * rec.fBlend, pz + (rim[2] - pz) * rec.fBlend];
      }
    }
    if (rec.mIdx >= 0 && rec.mBlend > 0) {
      return mirrorEval[rec.mIdx](rec, px, py, pz);
    }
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
  for (let j = 0; j < pairedCross.length; j++) {
    const a = scene.axis && scene.axis[j], e = pairedCross[j];
    if (!a || !e) continue;
    const m = a.length / 3, from = new Float32Array(a.length), to = Float32Array.from(a);
    const d0 = ball.R + e.H - e.k, d1 = ball.R + e.H + e.k;
    for (let i = 0; i < m; i++) {
      const d = d0 + ((d1 - d0) * i) / (m - 1);
      place.toFold([ball.c[0] + e.dir[0] * d, ball.c[1] + e.dir[1] * d, ball.c[2] + e.dir[2] * d], tmp);
      if (!Number.isFinite(tmp[0] + tmp[1] + tmp[2])) ok = false;
      from[3 * i] = tmp[0]; from[3 * i + 1] = tmp[1]; from[3 * i + 2] = tmp[2];
    }
    sets.push({ arr: a, from, to });
  }
  return ok ? sets : null;
}
