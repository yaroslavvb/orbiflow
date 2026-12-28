import assert from 'node:assert/strict';
import { rims, scene, cornerFrame, RMAX } from '../src/pattern.js';
import { makeModel, parseSignature, decode, featuresOf, cutsOf, setTw, setLen, piecesOf, doCut } from '../src/model.js';
import { geometry } from '../src/tree.js';
import { apply, mul, inv, rot, dist, mdot } from '../src/hyp.js';
import { rng } from './support.js';

export const FIRST = 'k=oo33&p=bBc.0ad.cde.e1A&c=2_0.264_1_o0/2_0_2_o1/3.6_0.13428_0/2.17_-0.218_3/7.10763_-0.22626_0&a=1.703_-1.8401_-0.1832_0.5611_0_0&v=2_2.9458910147_1.0816600607_3.0690270852';
export const SECOND = 'k=oo33&p=0ac.B1d.dce.beA&c=2_-0.09159_1_o0/2_0.307_2_o1/7.38466_0.5_3/7.38466_-0.054_4/7.1315_-0.402_5&a=1.703_-2.4858_-0.1832_0_0_-0.1832&v=2_0_0_-0.3288656644';
export const thetaOf = (addr) => (new URLSearchParams(addr).get('a') || '').split('_').map(Number);
export const startsOf = (m, theta = []) => Object.fromEntries(featuresOf(m).map((x, i) => [x.key, theta[i] || 0]));
const inCollar = (st, y) => st.pants[y].some((e) => e.k !== undefined || e.twin);

export const homeOf = (m, x) => (x.kind === 'cone' ? m.geo.home[x.end.f] : x.kind === 'port' ? m.geo.sides[x.cut][x.end.s] : m.geo.sides[x.cut].find((q) => q && !inCollar(m.st, q.y)));
export const frameOf = (m, x, theta) => { const h = homeOf(m, x); return x.kind === 'cone' ? mul(cornerFrame(m.geo, x.end.f), rot(theta || 0)) : m.geo.hex[h.y].end[h.i].K; };

export function seenFrom(m, x, theta) {
  const h = homeOf(m, x), st = { ...m.st, root: h.y, view: inv(frameOf(m, x, theta)) };
  return { kind: 'H', st, geo: geometry(st) };
}

export function sitesOf(m2, R) {
  const sc = scene(m2, R), P = [], L = [];
  for (const c of sc.cones) if (c.p[2] > 1 + 1e-9) P.push({ p: c.p, key: 'f' + c.f });
  for (const l of sc.lines) {
    // (the closed line of a handle, which the marks show since Tue 15 Dec 2026, is of no cut, and no rim keeps off it)
    if (l.loop) continue;
    const cut = m2.st.cuts[l.c];
    if (cut.o === undefined && cut.mir === undefined && cut.crown === undefined) continue;
    if (Math.abs(l.n[2]) < 1e-7) continue;
    const n = l.n[2] < 0 ? l.n : l.n.map((v) => -v);
    let key = 'c' + l.c;
    if (cut.o !== undefined) {
      const r = sc.rows.find((q) => String(q.c) === String(l.c) && Math.abs(mdot(q.p, l.n)) < 1e-6 * q.p[2]);
      assert.ok(r, 'a row of the waist ' + l.c + ' (its line passes ' + Math.asinh(Math.abs(l.n[2])).toFixed(2) + ' from the middle; ' + sc.rows.filter((q) => String(q.c) === String(l.c)).length + ' rows of that waist are listed)');
      const faces = r.F[1] * n[0] + r.F[4] * n[1] - r.F[7] * n[2] > 0 ? r.s : 1 - r.s;
      key += faces ? '+' : '-';
    }
    L.push({ n, key });
  }
  return { P, L };
}

export function reachBy(sites, key, own, a, v) {
  const hit = (r) => {
    const c = Math.cosh(r), s = Math.sinh(r), y = [a[0] * c + v[0] * s, a[1] * c + v[1] * s, a[2] * c + v[2] * s];
    for (const q of sites.P) if ((q.key === key) === own && dist(y, q.p) <= r) return true;
    for (const q of sites.L) if ((q.key === key) === own && Math.asinh(mdot(y, q.n)) <= r) return true;
    return false;
  };
  if (!hit(RMAX)) return RMAX;
  let lo = 0, hi = RMAX;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (hit(mid)) hi = mid; else lo = mid; }
  return hi;
}

export function shapes() {
  const out = [];
  for (const text of ['3333', '2345', '22223', 'o33', 'oo', 'oo33', '333*', 'o*22', '33*23']) out.push([text, makeModel(parseSignature(text)), []]);
  out.push(['his first state', decode(FIRST), thetaOf(FIRST)], ['his second state', decode(SECOND), thetaOf(SECOND)]);
  const R = rng(23);
  for (const text of ['23456', 'o33', 'oo2', '333*', 'o*3']) {
    const m = makeModel(parseSignature(text));
    for (let k = 0; k < 2; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; const i = Math.floor(R() * open.ends.length), j = (i + 1 + Math.floor(R() * (open.ends.length - 1))) % open.ends.length; try { doCut(m, open.ends[i], open.ends[j]); } catch {} }
    for (const c of cutsOf(m)) { if (c.mir === undefined) setTw(m, c.id, R() - 0.5); setLen(m, c.id, Math.max(1, c.len * (0.8 + 0.6 * R()))); }
    out.push([text + ', cut and stretched', m, []]);
  }
  return out;
}

export function profileOf(m, x, rim, theta) {
  if (!rim.open) { const F = inv(frameOf(m, x, theta)); return rim.pts.map((q) => Math.acosh(Math.max(1, apply(F, q)[2]))); }
  const len = m.st.cuts[x.cut].len, n = rim.pts.length - 1, u0 = Math.atanh(rim.pts[0][0] / rim.pts[0][2]), rs = rim.pts.map((q) => Math.asinh(q[1])), out = [];
  for (let j = 0; j < 160; j++) { let t = ((j / 160) * len - u0) / len % 1; if (t < 0) t += 1; const i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i; out.push(rs[i] * (1 - f) + rs[i + 1] * f); }
  return out;
}

export function profiles(m, theta) {
  const starts = startsOf(m, theta), got = rims(m, starts), out = {};
  for (const x of featuresOf(m)) out[x.key] = profileOf(m, x, got[x.key], starts[x.key]);
  return out;
}

export function apart(M, A, B = null) {
  let worst = 0, where = '';
  for (const key of Object.keys(M)) {
    let d = 0;
    for (let k = 0; k < M[key].length; k++) d = Math.max(d, Math.abs(M[key][k] - (B ? (A[key][k] + B[key][k]) / 2 : A[key][k])));
    if (d > worst) { worst = d; where = key; }
  }
  return { d: worst, where };
}

export function jumpsAlong(addr, theta, set, lo, hi, steps, tol = 0.02) {
  const base = decode(addr);
  const shape = (v) => { const m = { kind: base.kind, st: structuredClone(base.st), geo: null }; set(m, v); return profiles(m, theta); }, found = [];
  const check = (va, A, vb, B, depth) => {
    const vm = (va + vb) / 2, M = shape(vm), off = apart(M, A, B);
    if (off.d <= tol / 2) return;
    if (vb - va < 1e-6 || depth > 24) { found.push(`at ${vm.toFixed(5)} the rim of ${off.where} jumps by ${apart(A, B).d.toFixed(3)}`); return; }
    check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
  };
  let va = lo, A = shape(lo);
  for (let i = 1; i <= steps; i++) { const vb = lo + ((hi - lo) * i) / steps, B = shape(vb); check(va, A, vb, B, 0); va = vb; A = B; }
  return found;
}

export function laid(m, theta, R0 = 5.68) {
  const starts = startsOf(m, theta), got = rims(m, starts), F = featuresOf(m);
  let reach = 0;
  for (const x of F) reach = Math.max(reach, got[x.key].reach);
  const sc = scene(m, Math.min(7.4, R0 + Math.max(0, reach - 1))), out = {};
  for (const x of F) {
    const frames = x.kind === 'cone' ? sc.cones.filter((c) => c.f === x.end.f).map((c) => c.T) : x.kind === 'port' ? sc.rows.filter((r) => String(r.c) === String(x.cut) && r.s === x.end.s).map((r) => r.F) : sc.edges.filter((e) => String(e.c) === String(x.cut)).map((e) => e.F);
    const pts = [];
    for (const T of frames) for (const q of got[x.key].pts) pts.push(apply(T, q));
    out[x.key] = pts;
  }
  return out;
}
