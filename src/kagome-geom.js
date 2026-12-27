// kagome-geom.js — the cells of the Kagome weave: where they lie, and in what order they are painted.
//
// The Kagome weave (weaving.js kagomeOf) is painted as a pile, the lowest colour first. Where a colour lies over one
// painted after it (g.over), it is painted again round each crossing, in cells: its halo (the ground's colour, which
// cuts the gap in the band under it), its dark edge and its band, each as far along it as the halo of the band under
// it reaches, the edge half a pixel further and the band a pixel. A band of a third colour that passes through a cell,
// and should lie over it, is painted again after the cells, as a coat, in the order of the colours (disc-paint-2d.js,
// paintKagomeWeave, says why each rule is as it is).
//
// Both painters lay the same cells: chain-gl-weaves.js (drawKagomeWeaveLayer, the card's) and disc-paint-2d.js
// (paintKagomeWeave, the 2D canvas's, where WebGL2 is not there). Until Mon 14 Dec 2026 each had its own copy of
// this, line for line; this is the card's (its travel's level of detail is two arguments the 2D painter gives as 1).
// Each painter keeps only its own way of laying a polygon (`emit`) and of keeping a cell's three layers (`cellOf`).
//
//   const cells = createKagomeCells();             once for a painter: it keeps its scratch from frame to frame
//   const order = cells.lay(P, nls, cmax, hyp, G, W, H, scaleE, minPx, bendMul, cellOf, emit);
//
//   P        the colours, the lowest first: { g: { on, over }, any, ls: [{ half, rim, halo, gi, g, n, n0, n1, n2 }] }
//            (ls: the colour's bands that are not chosen, with their lines' unit normals; nls: how many in all, cmax:
//            the widest halo)
//   minPx    a cell less than this many pixels across is left out (1; more while the picture moves fast, on the card)
//   bendMul  how much more a curve may bend from its straight cuts (1; more while the picture moves fast, on the card)
//   cellOf(key)          the cell's three layers { halo, rim, body } (key 1024 + i: a colour's cells; 2048 + i: its coats)
//   emit(layer, buf, n)  lay the polygon of n points in buf (x, y, x, y ...: the screen's pixels) into a layer
//
// It answers the order in which the colours' coats are painted: after the cells (1024 + i, i in turn), the coats
// (2048 + i, i as it answers). Nothing is made for a point: the points go through buf, the polygons through scratch
// arrays kept here.
import { projectInto, scalesAt } from './chart.js';
import { DISC_ID, RADIAL_ID } from './chart-ids.js';

const PC1 = { side: 1, ends: 1 };

export function createKagomeCells() {
  const buf = new Float64Array(400), y3 = [0, 0, 0], p3 = [0, 0, 0], two = [0, 0], PB = [], KB = new Float64Array(24), PC = { side: 1, ends: 1 };
  let hyp = false, G = null, W = 0, H = 0, scaleE = 1, minPx = 1, bendMul = 1, cellOf = null, emit = null;
  let nb = 0, DISC = false, GR = 0, GX = 0, GY = 0;

  let ovBuf = new Uint8Array(16), ovLen = 0;
  const upsPool = [], ups3Pool = [], ls3Pool = [], hitsPool = [], hitF = [], candPool = [], candF = [];
  const byKey = new Map(), after = new Map(), indeg = new Map(), setPool = [], free = [], ord2 = [];
  const makeFrame = () => ({ X: [0, 0, 0], na: null, nb: null, g: 0, den: 0, id: 0, c: [0, 0, 0], cc: 0, sc: 1, k: 0, det: 0, sin: 0, px: 0, ppu: 1 });
  const tmpFrame = makeFrame();
  const growF64 = (pool, idx, need) => {
    let a = pool[idx];
    if (!a || a.length < need) { a = new Float64Array(Math.max(need, 24)); pool[idx] = a; }
    return a;
  };
  const copyFrame = (src, pool, idx) => {
    let f = pool[idx];
    if (!f) { f = makeFrame(); pool[idx] = f; }
    f.X[0] = src.X[0]; f.X[1] = src.X[1]; f.X[2] = src.X[2];
    f.na = src.na; f.nb = src.nb; f.g = src.g; f.den = src.den; f.id = src.id;
    f.c[0] = src.c[0]; f.c[1] = src.c[1]; f.c[2] = src.c[2];
    f.cc = src.cc; f.sc = src.sc; f.k = src.k; f.det = src.det; f.sin = src.sin; f.px = src.px; f.ppu = src.ppu;
    return f;
  };

  // (how far along a line a strip of half-width w across it runs, from where the two meet)
  const farOf = (w, sin) => (hyp ? Math.asinh(Math.sinh(w) / Math.max(1e-6, sin)) : w / Math.max(1e-6, sin));
  // (where lines a and b meet, and what their cells are laid from, with the pixels to a unit there; null if they do
  // not, or a cell there of half-widths wa and wb would be out of sight or less than minPx across)
  const frameOf = (a, b, wa, wb, f = tmpFrame) => {
    const na = a.n, nb = b.n;
    if (hyp) {
      const g = na[0] * nb[0] + na[1] * nb[1] - na[2] * nb[2], den = 1 - g * g;
      if (!(den > 1e-12)) return null;
      const c0 = na[1] * nb[2] - na[2] * nb[1], c1 = na[2] * nb[0] - na[0] * nb[2], c2 = -(na[0] * nb[1] - na[1] * nb[0]);
      const cc = -(c0 * c0 + c1 * c1 - c2 * c2);
      if (!(cc > 0)) return null;
      const sc = c2 < 0 ? -1 : 1, k = sc / Math.sqrt(cc);
      y3[0] = c0 * k; y3[1] = c1 * k; y3[2] = c2 * k;
      projectInto(G, y3, p3);
      // (a radial view has two scales there: a cell is as long as the greater has it, and laps over the next by a pixel of the lesser)
      let long = p3[2], least = p3[2];
      if (G.chartId === RADIAL_ID && !G.deep) { scalesAt(G, y3, two); long = Math.max(two[0], two[1]); least = Math.min(two[0], two[1]); }
      const sin = Math.sqrt(den), px = (long * (wa + wb)) / sin, m = 2 * px + 4;
      if (!(px > minPx) || !(p3[0] > -m && p3[0] < W + m && p3[1] > -m && p3[1] < H + m)) return null;
      f.X[0] = y3[0]; f.X[1] = y3[1]; f.X[2] = y3[2];
      f.na = na; f.nb = nb; f.g = g; f.den = den; f.id = 1 / den;
      f.c[0] = c0; f.c[1] = c1; f.c[2] = c2;
      f.cc = cc; f.sc = sc; f.k = k; f.sin = sin; f.px = px; f.ppu = least;
      return f;
    }
    const det = na[0] * nb[1] - na[1] * nb[0];
    if (!(Math.abs(det) > 1e-9)) return null;
    const x0 = (na[2] * nb[1] - na[1] * nb[2]) / det, y0 = (na[0] * nb[2] - nb[0] * na[2]) / det;
    const sin = Math.abs(det), px = (scaleE * (wa + wb)) / sin, m = 2 * px + 4, sx = G.cx + scaleE * x0, sy = G.cy - scaleE * y0;
    if (!(sx > -m && sx < W + m && sy > -m && sy < H + m)) return null;
    f.X[0] = x0; f.X[1] = y0; f.X[2] = 1;
    f.na = na; f.nb = nb; f.det = det; f.sin = sin; f.px = px; f.ppu = scaleE;
    return f;
  };
  // (a point of the hyperboloid on the screen, into buf at nb: the Poincare disc's here, without making an array a
  // point, the others' by chart.js projectInto)
  const put2 = (x0, x1, x2) => {
    if (DISC) { const k = GR / (1 + x2); buf[nb++] = GX + k * x0; buf[nb++] = GY - k * x1; return; }
    y3[0] = x0; y3[1] = x1; y3[2] = x2;
    projectInto(G, y3, p3);
    buf[nb++] = p3[0]; buf[nb++] = p3[1];
  };
  const at = (F, u, v) => {
    const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
    const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
    put2(al * na[0] + be * mb[0] + ga * c[0], al * na[1] + be * mb[1] + ga * c[1], al * na[2] + be * mb[2] + ga * c[2]);
  };
  // (how many pieces keep a curve within a fifth of a pixel of the straight cuts that stand for it, from how far its
  // middle stands off the cut through its ends, in pixels; bendMul more while the picture moves fast, on the card)
  const piecesFor = (bend) => {
    const b = bend / bendMul;
    return b < 0.2 ? 1 : b < 0.8 ? 2 : b < 3.2 ? 4 : b < 12.8 ? 8 : 16;
  };
  const bendOf = (i, j, k) => Math.hypot(buf[2 * j] - 0.5 * (buf[2 * i] + buf[2 * k]), buf[2 * j + 1] - 0.5 * (buf[2 * i + 1] + buf[2 * k + 1]));
  // (for a cell of half-width wa whose layers end from wi to wb, into PC: the pieces of its long sides, and of its
  // ends, which lie along the equidistant curves of the other line; at a crossing at a small angle an end runs far
  // along the band. The ends are measured on the innermost curve and the outermost: where a pixel is more than the
  // halo, near the rim, the two bend differently)
  const pieces = (F, wa, wb, wi) => {
    const U = Math.sinh(wa), V = Math.sinh(wb), Vi = Math.sinh(wi);
    nb = 0; at(F, U, -V); at(F, U, 0); at(F, U, V); at(F, 0, V); at(F, -U, V); at(F, -U, 0); at(F, -U, -V); at(F, 0, -V);
    at(F, U, Vi); at(F, 0, Vi); at(F, -U, Vi); at(F, -U, -Vi); at(F, 0, -Vi); at(F, U, -Vi);
    PC.side = piecesFor(Math.max(bendOf(0, 1, 2), bendOf(4, 5, 6)));
    PC.ends = piecesFor(Math.max(bendOf(2, 3, 4), bendOf(6, 7, 0), bendOf(8, 9, 10), bendOf(11, 12, 13)));
    return PC;
  };
  // (a cell of half-widths wa and wb, its sides in `side` pieces and its ends in `ends`, laid into dst)
  const lay = (dst, F, wa, wb, side, ends = 1) => {
    nb = 0;
    if (hyp) {
      const U = Math.sinh(wa), V = Math.sinh(wb);
      for (let i = 0; i <= side; i++) at(F, U, -V + (2 * V * i) / side);
      for (let k = 1; k < ends; k++) at(F, U - (2 * U * k) / ends, V);
      for (let i = 0; i <= side; i++) at(F, -U, V - (2 * V * i) / side);
      for (let k = 1; k < ends; k++) at(F, -U + (2 * U * k) / ends, -V);
    } else {
      const { na, nb: mb, det } = F;
      const ca0 = na[2] + wa, ca1 = na[2] - wa, cb0 = mb[2] - wb, cb1 = mb[2] + wb;
      for (const [ca, cb] of [[ca0, cb0], [ca0, cb1], [ca1, cb1], [ca1, cb0]]) {
        buf[nb++] = GX + scaleE * ((ca * mb[1] - na[1] * cb) / det);
        buf[nb++] = GY - scaleE * ((na[0] * cb - mb[0] * ca) / det);
      }
    }
    emit(dst, buf, nb >> 1);
  };
  // (a cell or a coat as a polygon in scratch arrays, a point as x0 x1 x2: <x, na> = u and <x, nb> = v at its corners,
  // and in the hyperbolic plane between them along its sides; with the strips of lines cut out of it, the pieces left
  // laid as lay lays a cell. Nothing is made anew for a frame; 200 points a polygon, where a cell has 64 at most and
  // each cut along a curve adds 17)
  const pbuf = (k) => PB[k] || (PB[k] = new Float64Array(3 * 200));
  const ptInto = (F, u, v, A, j) => {
    if (hyp) {
      const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
      const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
      A[j] = al * na[0] + be * mb[0] + ga * c[0]; A[j + 1] = al * na[1] + be * mb[1] + ga * c[1]; A[j + 2] = al * na[2] + be * mb[2] + ga * c[2];
    } else {
      const { na, nb: mb, det } = F, ca = na[2] + u, cb = mb[2] + v;
      A[j] = (ca * mb[1] - na[1] * cb) / det; A[j + 1] = (na[0] * cb - mb[0] * ca) / det; A[j + 2] = 1;
    }
  };
  // (the part of the cell with v from v0 to v1, sinh of the distance from b in the hyperbolic plane and the distance
  // itself in the plane; basePoly the whole of it)
  const polyV = (F, wa, v0, v1, side, A, ends) => {
    const U = hyp ? Math.sinh(wa) : wa;
    if (!hyp) { ptInto(F, U, v0, A, 0); ptInto(F, U, v1, A, 3); ptInto(F, -U, v1, A, 6); ptInto(F, -U, v0, A, 9); return 4; }
    let nPts = 0;
    for (let i = 0; i <= side; i++) ptInto(F, U, v0 + ((v1 - v0) * i) / side, A, 3 * nPts++);
    for (let k = 1; k < ends; k++) ptInto(F, U - (2 * U * k) / ends, v1, A, 3 * nPts++);
    for (let i = 0; i <= side; i++) ptInto(F, -U, v1 - ((v1 - v0) * i) / side, A, 3 * nPts++);
    for (let k = 1; k < ends; k++) ptInto(F, -U + (2 * U * k) / ends, v0, A, 3 * nPts++);
    return nPts;
  };
  const basePoly = (F, wa, wb, side, A, ends = 1) => polyV(F, wa, -(hyp ? Math.sinh(wb) : wb), hyp ? Math.sinh(wb) : wb, side, A, ends);
  // (the points of the curve <x, e> = s strictly between the point at B[i1] and x0 x1 x2, both on it, appended to B
  // from m: as many as keep the cuts between them within a fifth of a pixel of the curve. Each end is moved onto the
  // line e, <x, e> = 0, along its normal, and the points between come back from the line between those two)
  const follow = (B, i1, x0, x1, x2, e, s, m) => {
    const p0 = B[3 * i1], p1 = B[3 * i1 + 1], p2 = B[3 * i1 + 2];
    const s1 = p0 * e.n0 + p1 * e.n1 - p2 * e.n2, s2 = x0 * e.n0 + x1 * e.n1 - x2 * e.n2, k1 = 1 / Math.sqrt(1 + s1 * s1), k2 = 1 / Math.sqrt(1 + s2 * s2);
    const a0 = (p0 - s1 * e.n0) * k1, a1 = (p1 - s1 * e.n1) * k1, a2 = (p2 - s1 * e.n2) * k1;
    const d0 = (x0 - s2 * e.n0) * k2 - a0, d1 = (x1 - s2 * e.n1) * k2 - a1, d2 = (x2 - s2 * e.n2) * k2 - a2, r = Math.sqrt(1 + s * s);
    const put = (t, j) => {
      const y0 = a0 + t * d0, y1 = a1 + t * d1, y2 = a2 + t * d2, k = r / Math.sqrt(Math.max(1e-300, y2 * y2 - y0 * y0 - y1 * y1));
      B[j] = s * e.n0 + k * y0; B[j + 1] = s * e.n1 + k * y1; B[j + 2] = s * e.n2 + k * y2;
    };
    if (m > 196) return m;
    put(0.5, 3 * m);
    nb = 0; put2(p0, p1, p2); put2(B[3 * m], B[3 * m + 1], B[3 * m + 2]); put2(x0, x1, x2);
    const N = piecesFor(bendOf(0, 1, 2));
    for (let j = 1; j < N && m < 197; j++) { put(j / N, 3 * m); m++; }
    return m;
  };
  // (what of the polygon in A, nPts points, lies where sg <x, e> <= S: into B, and how many points. Begun at a point
  // that is kept, so that each stretch cut off ends within the round; in the hyperbolic plane the cut follows the
  // curve <x, e> = sg S)
  const clipInto = (A, nPts, e, sg, S, B) => {
    let k0 = -1;
    for (let k = 0; k < nPts; k++) if (sg * (A[3 * k] * e.n0 + A[3 * k + 1] * e.n1 - A[3 * k + 2] * e.n2) - S <= 0) { k0 = k; break; }
    if (k0 < 0) return 0;
    let m = 0, ex = -1;
    for (let i = 0; i < nPts && m < 198; i++) {
      const k = (k0 + i) % nPts, p = 3 * k, r = 3 * ((k + 1) % nPts);
      const fp = sg * (A[p] * e.n0 + A[p + 1] * e.n1 - A[p + 2] * e.n2) - S, fr = sg * (A[r] * e.n0 + A[r + 1] * e.n1 - A[r + 2] * e.n2) - S;
      if (fp <= 0) { B[3 * m] = A[p]; B[3 * m + 1] = A[p + 1]; B[3 * m + 2] = A[p + 2]; m++; }
      if ((fp <= 0) !== (fr <= 0)) {
        const t = fp / (fp - fr);
        let x0 = A[p] + t * (A[r] - A[p]), x1 = A[p + 1] + t * (A[r + 1] - A[p + 1]), x2 = A[p + 2] + t * (A[r + 2] - A[p + 2]);
        if (hyp) { const k2 = 1 / Math.sqrt(Math.max(1e-300, x2 * x2 - x0 * x0 - x1 * x1)); x0 *= k2; x1 *= k2; x2 *= k2; }
        if (hyp && fp > 0 && ex >= 0) m = follow(B, ex, x0, x1, x2, e, sg * S, m);
        B[3 * m] = x0; B[3 * m + 1] = x1; B[3 * m + 2] = x2; m++;
        ex = fp <= 0 ? m - 1 : -1;
      }
    }
    return m;
  };
  const layPoly = (dst, A, nPts) => {
    if (nPts < 3) return;
    nb = 0;
    for (let k = 0; k < 3 * nPts; k += 3) {
      if (hyp) put2(A[k], A[k + 1], A[k + 2]);
      else { buf[nb++] = GX + scaleE * A[k]; buf[nb++] = GY - scaleE * A[k + 1]; }
    }
    emit(dst, buf, nPts);
  };
  // (the polygon in A with the strip of each line in outs, within its halo and wo of it, cut out: the pieces left
  // laid in dst)
  const cutOut = (dst, A, nPts, outs, wo, k) => {
    if (k >= outs.length) { layPoly(dst, A, nPts); return; }
    const z = outs[k], Wz = hyp ? Math.sinh(z.halo + wo) : z.halo + wo, B = pbuf(2 + 2 * k), C = pbuf(3 + 2 * k);
    const m1 = clipInto(A, nPts, z, -1, -Wz, B), m2 = clipInto(A, nPts, z, 1, -Wz, C);
    if (m1 >= 3) cutOut(dst, B, m1, outs, wo, k + 1);
    if (m2 >= 3) cutOut(dst, C, m2, outs, wo, k + 1);
  };

  function layCells(P, nls, cmax, hyp_, G_, W_, H_, scaleE_, minPx_, bendMul_, cellOf_, emit_) {
    hyp = hyp_; G = G_; W = W_; H = H_; scaleE = scaleE_; minPx = minPx_; bendMul = bendMul_; cellOf = cellOf_; emit = emit_;
    DISC = hyp && !G.deep && G.chartId === DISC_ID; GR = G.Rpx; GX = G.cx; GY = G.cy;
    const NP = P.length;
    ovLen = NP * NP;
    if (ovBuf.length < ovLen) ovBuf = new Uint8Array(ovLen);
    const OV = ovBuf;
    OV.fill(0, 0, ovLen);
    for (let i = 0; i < NP; i++) for (const j of P[i].g.over || []) if (j < NP) OV[i * NP + j] = 1;
    for (let i = 0; i < NP; i++) for (let j = i + 1; j < NP; j++) if (!OV[i * NP + j]) OV[j * NP + i] = 1;
    // (for each colour the bands of the colours that lie over it)
    for (let i = 0; i < NP; i++) {
      let L = upsPool[i];
      if (!L) L = upsPool[i] = [];
      L.length = 0;
      for (let s = 0; s < NP; s++) if (s !== i && OV[s * NP + i] && !P[s].g.on && P[s].any) for (const c of P[s].ls) L.push(c);
      const U = growF64(ups3Pool, i, 3 * L.length);
      for (let k = 0; k < L.length; k++) { const c = L[k]; U[3 * k] = c.n0; U[3 * k + 1] = c.n1; U[3 * k + 2] = c.n2; }
      const Q = P[i].ls, LQ = growF64(ls3Pool, i, 3 * Q.length);
      for (let k = 0; k < Q.length; k++) { const c = Q[k]; LQ[3 * k] = c.n0; LQ[3 * k + 1] = c.n1; LQ[3 * k + 2] = c.n2; }
    }
    // ---- level 1: a cell at each crossing of a band with one of a colour it lies over that is painted after it; and
    // where it is more than a speck, the crossing (a hit), for the coats below
    let hitCount = 0;
    for (let i = 0; i < NP; i++) {
      const q = P[i];
      if (q.g.on || !q.any || !q.g.over || !q.g.over.length) continue;
      for (const j of q.g.over) {
        const r = P[j];
        if (!r || r.g.on || !r.any) continue;
        const R3 = ls3Pool[j], RL = r.ls;
        for (const a of q.ls) for (let t = 0, kb = 0; kb < RL.length; kb++, t += 3) {
          if (hyp) { const gv = a.n0 * R3[t] + a.n1 * R3[t + 1] - a.n2 * R3[t + 2]; if (!(gv * gv < 1 - 1e-12)) continue; }
          const b = RL[kb], F = frameOf(a, b, a.halo, b.halo);
          if (!F) continue;
          const px = 1 / F.ppu, cl = cellOf(1024 + i), pp = hyp ? pieces(F, a.halo, b.halo + px, b.halo) : PC1;
          lay(cl.halo, F, a.halo, b.halo, pp.side, pp.ends);
          lay(cl.rim, F, a.rim, b.halo + 0.5 * px, pp.side, pp.ends);
          lay(cl.body, F, a.half, b.halo + px, pp.side, pp.ends);
          if (F.px < 2 || !upsPool[i].length) continue;
          const lim = farOf(a.halo + b.halo + px, F.sin) + cmax + px;
          const hf = copyFrame(F, hitF, hitCount);
          let slot = hitsPool[hitCount];
          if (!slot) slot = hitsPool[hitCount] = { i: 0, j: 0, a: null, b: null, F: null, px: 0, lim: 0 };
          slot.i = i; slot.j = j; slot.a = a; slot.b = b; slot.F = hf; slot.px = px; slot.lim = hyp ? Math.sinh(lim) : lim;
          hitCount++;
        }
      }
    }
    byKey.clear();
    const NLS = nls;
    let candCount = 0;
    for (let hi = 0; hi < hitCount; hi++) {
      const h = hitsPool[hi], X0 = h.F.X[0], X1 = h.F.X[1], X2 = h.F.X[2], lim = h.lim, L = upsPool[h.i], L3 = ups3Pool[h.i], a = h.a, b = h.b;
      let nk = 0;
      for (let k = 0, t = 0; k < L.length; k++, t += 3) {
        const off = X0 * L3[t] + X1 * L3[t + 1] - X2 * L3[t + 2];
        if (off > lim || off < -lim) continue;
        const c = L[k];
        if (!OV[c.gi * NP + h.j] || byKey.has(c.g * NLS + a.g) || byKey.has(c.g * NLS + b.g)) continue;
        if (!nk) nk = basePoly(h.F, a.halo, b.halo + h.px, 2, KB, 2);
        const Wc = (hyp ? Math.sinh(c.halo) : c.halo) + h.px;
        let lo = Infinity, up = -Infinity;
        for (let t2 = 0; t2 < 3 * nk; t2 += 3) { const o = KB[t2] * c.n0 + KB[t2 + 1] * c.n1 - KB[t2 + 2] * c.n2; if (o < lo) lo = o; if (o > up) up = o; }
        if (lo > Wc || up < -Wc) continue;
        let x = a, F = frameOf(c, a, c.halo, a.halo);
        if (!F) { x = b; F = frameOf(c, b, c.halo, b.halo); if (!F) continue; }
        const cf = copyFrame(F, candF, candCount);
        // (the bands of colours over c's whose halos meet the coat, a pixel either way)
        const pc = 1 / cf.ppu, A = pbuf(0), na = basePoly(cf, c.halo, x.halo + pc, 2, A, 2), Lz = upsPool[c.gi], Z3 = ups3Pool[c.gi];
        const Y0 = cf.X[0], Y1 = cf.X[1], Y2 = cf.X[2], lz0 = farOf(c.halo + x.halo + pc, cf.sin) + cmax + pc, lz = hyp ? Math.sinh(lz0) : lz0;
        let q = candPool[candCount];
        if (!q) q = candPool[candCount] = { c: null, x: null, F: null, pc: 0, by: null, outs: null, tops: null };
        let by = q.by;
        if (by) by.length = 0;
        for (let k2 = 0, t2 = 0; k2 < Lz.length; k2++, t2 += 3) {
          const o0 = Y0 * Z3[t2] + Y1 * Z3[t2 + 1] - Y2 * Z3[t2 + 2];
          if (o0 > lz || o0 < -lz) continue;
          const z = Lz[k2], Wz = (hyp ? Math.sinh(z.halo) : z.halo) + pc;
          let lo2 = Infinity, up2 = -Infinity;
          for (let t3 = 0; t3 < 3 * na; t3 += 3) { const o = A[t3] * z.n0 + A[t3 + 1] * z.n1 - A[t3 + 2] * z.n2; if (o < lo2) lo2 = o; if (o > up2) up2 = o; }
          if (up2 > -Wz && lo2 < Wz) (by || (by = [])).push(z);
        }
        q.c = c; q.x = x; q.F = cf; q.pc = pc; q.by = by;
        if (q.outs) q.outs.length = 0;
        if (q.tops) q.tops.length = 0;
        candCount++; byKey.set(c.g * NLS + x.g, q);
      }
    }
    // (the coats in turn: each colour's before those of the colours over it whose coats over the same band its own
    // meet. Colours that stand in a ring there have no right order, and go in the pile's)
    for (const s of after.values()) { s.clear(); setPool.push(s); }
    after.clear(); indeg.clear();
    for (let ci = 0; ci < candCount; ci++) {
      const q = candPool[ci], g = q.c.gi;
      if (!indeg.has(g)) indeg.set(g, 0);
      if (!q.by || !q.by.length) continue;
      let nxt = after.get(g);
      if (!nxt) after.set(g, (nxt = setPool.length ? setPool.pop() : new Set()));
      for (const z of q.by) {
        if (byKey.has(z.g * NLS + q.x.g)) { (q.tops || (q.tops = [])).push(z); if (!nxt.has(z.gi)) { nxt.add(z.gi); indeg.set(z.gi, (indeg.get(z.gi) || 0) + 1); } }
        else (q.outs || (q.outs = [])).push(z);
      }
    }
    ord2.length = 0; free.length = 0;
    for (const [g, d] of indeg) if (!d) free.push(g);
    free.sort((x, y) => x - y);
    while (free.length) {
      const g = free.shift();
      ord2.push(g);
      const nxt = after.get(g);
      if (nxt) for (const z of nxt) { const d = indeg.get(z) - 1; indeg.set(z, d); if (!d) { free.push(z); free.sort((x, y) => x - y); } }
    }
    if (ord2.length < indeg.size) {
      free.length = 0;
      for (const g of indeg.keys()) if (!ord2.includes(g)) free.push(g);
      free.sort((x, y) => x - y);
      for (const g of free) ord2.push(g);
    }
    // (each coat in the three layers of a cell; with the strips of the bands over it that have no coat cut out, the
    // halo's a pixel wider and the edge's half a pixel, so that the soft end of each falls on the next. A band over it
    // with a coat over the same band x goes on after it; but that coat's halo stops at x's halo and its edge half a
    // pixel on, where this one's band runs on a pixel, so in the last pixel or two before its ends this coat has that
    // band's strip cut out too. Without, its colour showed across the other's edge and gap as a hairline where the two
    // cross at a small angle on x: in the half-plane, 222222 after a cut and a twist)
    for (let ci = 0; ci < candCount; ci++) {
      const q = candPool[ci], { c, x, F, pc } = q;
      const outs = q.outs && q.outs.length ? q.outs : null, tops = q.tops && q.tops.length ? q.tops : null;
      const cl = cellOf(2048 + c.gi), pp = hyp ? pieces(F, c.halo, x.halo + pc, x.halo) : PC1;
      if (tops && x.halo > 2 * pc) {
        const all = outs ? outs.concat(tops) : tops, vm = hyp ? Math.sinh(x.halo - pc) : x.halo - pc, A = pbuf(0);
        for (let k = 0; k < 3; k++) {
          const dst = k === 0 ? cl.halo : k === 1 ? cl.rim : cl.body, w = k === 0 ? c.halo : k === 1 ? c.rim : c.half;
          const xe = x.halo + 0.5 * k * pc, ve = hyp ? Math.sinh(xe) : xe, wo = (1 - 0.5 * k) * pc, se = Math.max(1, Math.ceil((pp.side * (ve - vm)) / (2 * ve)));
          let nPts = polyV(F, w, -vm, vm, pp.side, A, pp.ends);
          if (nPts >= 3) { if (outs) cutOut(dst, A, nPts, outs, wo, 0); else layPoly(dst, A, nPts); }
          nPts = polyV(F, w, vm, ve, se, A, pp.ends);
          if (nPts >= 3) cutOut(dst, A, nPts, all, wo, 0);
          nPts = polyV(F, w, -ve, -vm, se, A, pp.ends);
          if (nPts >= 3) cutOut(dst, A, nPts, all, wo, 0);
        }
        continue;
      }
      if (!outs) {
        lay(cl.halo, F, c.halo, x.halo, pp.side, pp.ends);
        lay(cl.rim, F, c.rim, x.halo + 0.5 * pc, pp.side, pp.ends);
        lay(cl.body, F, c.half, x.halo + pc, pp.side, pp.ends);
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const dst = k === 0 ? cl.halo : k === 1 ? cl.rim : cl.body;
        const cw = k === 0 ? c.halo : k === 1 ? c.rim : c.half;
        const xw = x.halo + 0.5 * k * pc, wo = (1 - 0.5 * k) * pc;
        const nPts = basePoly(F, cw, xw, pp.side, pbuf(0), pp.ends);
        if (nPts >= 3) cutOut(dst, pbuf(0), nPts, outs, wo, 0);
      }
    }
    cellOf = null; emit = null; G = null;
    return ord2.slice();
  }

  return { lay: layCells };
}
