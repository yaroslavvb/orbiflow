// chain-gl-weaves.js — the woven prints as the chain renderer draws them: the plain weave and the Kagome.

import { bandLineScale, radialRunEnd } from './chart.js';
import { isRingGeom, isWaist, lineAtTop } from './ring-chart.js';
import { rimRgb } from './chain-gl-geom.js';
import { parseHexRgb } from './gl-math.js';
import { unitLn } from './hyp.js';
import { deepWindow, stretchIn, writeDeepNormal } from './hyp-deep-zoom.js';
import { BAND_MIN, BAND_RIM, BAND_GLOW, bandLeftOut, uhpBandLeftOut } from './paint-2d.js';
import { WEAVE_FLOATS, WEAVE_VERTS, toColor3, bindChartProgram, uploadSubBuf } from './chain-gl-insts.js';

function packWeaveLines(ctx, frame, ls, maxMul, skipHyp = null) {
  const { isEuclid, isUhp, isBand, isKlein, isRadial, G, W, H, scaleE } = frame;
  const uMinW = isUhp ? (-24 - G.cx) / G.S : 0;
  const uMaxW = isUhp ? (W + 24 - G.cx) / G.S : 0;
  const bigE = isEuclid ? Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2 : 0;
  const halfDiagE = isEuclid ? 0.5 * Math.hypot(W, H) + 40 : 0;
  const midXE = 0.5 * W, midYE = 0.5 * H;

  ctx.ensureWeaveCap(ls.length);
  const weaveBuf = ctx.weaveBuf;
  let cnt = 0;
  const deep = !isEuclid && G.deep ? deepWindow(G.deep, W, H) : null;
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (!(l.half > 0)) continue;
    const o = cnt * WEAVE_FLOATS;
    if (isEuclid) {
      if (l.a && l.b) {
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy);
        if (!(dl > 1e-9)) continue;
        weaveBuf[o] = l.a[0]; weaveBuf[o + 1] = l.a[1]; weaveBuf[o + 2] = dx / dl; weaveBuf[o + 3] = dy / dl;
        weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = dl; weaveBuf[o + 7] = 1;
      } else {
        const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
        const tl = Math.hypot(l.t[0], l.t[1]) || 1, tx = l.t[0] / tl, ty = l.t[1] / tl;
        if (Math.abs((px0 - midXE) * ty + (py0 - midYE) * tx) > halfDiagE + scaleE * l.half * Math.max(2.5, maxMul)) continue;
        weaveBuf[o] = l.p[0]; weaveBuf[o + 1] = l.p[1]; weaveBuf[o + 2] = tx; weaveBuf[o + 3] = ty;
        weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = -bigE; weaveBuf[o + 6] = bigE; weaveBuf[o + 7] = 0;
      }
    } else {
      const rawN = l.n;
      let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
      const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
      if (!(nn > 1e-9)) continue;
      n0 /= nn; n1 /= nn; n2 /= nn;
      if (skipHyp && skipHyp(n0, n1, n2)) continue;
      let phi0 = 0, phi1 = 0, turn = 0;
      if (deep) {
        if (n2 < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
        const run = stretchIn(deep, n0, n1, n2, l.half * maxMul);
        if (!run) continue;
        phi0 = run[0]; phi1 = run[1];
      } else if (isBand) {
        if (2 * l.half * bandLineScale(G, [n0, n1, n2], 60) < BAND_MIN) continue;
        const t = n0; n0 = -n1; n1 = t;
      } else if (isUhp) {
        const rx = G.cosA * n0 - G.sinA * n1, ry = G.sinA * n0 + G.cosA * n1;
        n0 = rx; n1 = ry;
        if (uhpBandLeftOut(G, W, n0, n1, n2, l.half)) continue;
        const a = n2 - n1, absA = Math.abs(a);
        phi0 = -99;
        if (absA > 1e-4) {
          const rOut = (1 / absA) * Math.cosh(l.half * maxMul), uc = n0 / a;
          phi0 = Math.max(0, Math.acos(Math.max(-1, Math.min(1, (uMaxW - uc) / rOut))) - 0.02);
          phi1 = Math.min(Math.PI, Math.acos(Math.max(-1, Math.min(1, (uMinW - uc) / rOut))) + 0.02);
        }
      } else if (isKlein) {
        if (2 * l.half * G.Rpx < BAND_MIN * Math.sqrt(1 + n2 * n2)) continue;
      } else if (isRadial) {
        // (from where it comes into the round to where it leaves it, along the line: as the shader counts it, chain-gl-shaders.js, radialAt)
        // (on a tube's ring once round, or from edge to edge, and told as it stands at the top: ring-chart.js, lineAtTop)
        if (isRingGeom(G)) ({ n: [n0, n1, n2], turn } = lineAtTop(G, [n0, n1, n2]));
        const far = bandLeftOut(G, W, G.Rpx, [n0, n1, n2], l.half) ? 0 : radialRunEnd(G, [n0, n1, n2], l.half * maxMul), end = isRingGeom(G) && isWaist([n0, n1, n2]) ? far : Math.asinh(far);
        if (!(end > 0)) continue;
        phi0 = -end; phi1 = end;
      } else {
        if (2 * l.half * G.Rpx < BAND_MIN * (1 + Math.sqrt(1 + n2 * n2))) continue;
        if (n2 < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
      }
      weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
      weaveBuf[o + 4] = phi0; weaveBuf[o + 5] = phi1; weaveBuf[o + 6] = turn; weaveBuf[o + 7] = 0;
      if (deep) writeDeepNormal(weaveBuf, o, G.deep, n0, n1, n2);
    }
    cnt++;
  }
  return cnt;
}

function drawWeavePass(ctx, frame, ls, maxMul, passes, skipHyp = null) {
  const cnt = packWeaveLines(ctx, frame, ls, maxMul, skipHyp);
  if (!cnt) return;
  const { gl, weaveP, weaveInstVbo, weaveVao } = ctx;
  uploadSubBuf(gl, weaveInstVbo, ctx.weaveBuf, cnt * WEAVE_FLOATS);
  bindChartProgram(ctx, frame, weaveP, weaveVao);
  for (let i = 0; i < passes.length; i++) {
    const [mul, add, col, a] = passes[i];
    gl.uniform1f(weaveP.u.uHalfMul, mul);
    gl.uniform1f(weaveP.u.uHalfAdd, add);
    gl.uniform4f(weaveP.u.uColor, col[0], col[1], col[2], a);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
  }
}

function drawPlainWeaveLayer(ctx, frame) {
  const { weave, isEuclid, scaleE, finer, sharpLinear, edgeRgb, hiCol } = frame;
  const eRimAdd = isEuclid ? (0.55 * finer) / Math.max(1e-6, scaleE) : 0;
  const eGlowAdd = isEuclid ? (2.0 * finer) / Math.max(1e-6, scaleE) : 0;
  for (let gi = 0; gi < weave.length; gi++) {
    const g = weave[gi], ls = g && g.lines;
    if (!ls || !ls.length) continue;
    const colRgb = parseHexRgb(g.color);
    const colLin = toColor3(colRgb, sharpLinear);
    const rimLin = toColor3(rimRgb(colRgb, edgeRgb), sharpLinear);
    const passes = g.on
      ? [[BAND_GLOW, eGlowAdd, hiCol, hiCol[3]], [BAND_RIM, eRimAdd, rimLin, 1], [1, 0, colLin, 1]]
      : [[BAND_RIM, eRimAdd, rimLin, 1], [1, 0, colLin, 1]];
    drawWeavePass(ctx, frame, ls, g.on ? BAND_GLOW : BAND_RIM, passes);
  }
}

/**
 * A cell of the Kagome is filled by rungs, from the one of its long sides to the other: out from the corner s of its n they go to s + 1, s - 1, s + 2, s - 2, ..., each with the two before it (rungAt: the k-th of them).
 * A cell bends as its band does, and is hollow on one side. Until Sun 27 Dec 2026 all of its triangles had its first corner in common, and those along a hollow side lay outside it, with no soft edge: where a band passed over another one of
 * its edges was ragged and straight, at the size of the laptop up to 2 px off in the disc, 4 in the band and 7 in the half-plane.
 */
const rungAt = (s, k, n) => (s + (k & 1 ? (k + 1) >> 1 : n - (k >> 1))) % n;
/** Do the rungs from the corner s all lie within the polygon in buf, whose corners go round by `sign`? None of the triangles is turned over then (a twentieth of a square pixel is let go). */
function rungsLie(buf, n, s, sign) {
  let a = 2 * s, b = 2 * rungAt(s, 1, n);
  for (let k = 2; k < n; k++) {
    const c = 2 * rungAt(s, k, n), turn = (buf[b] - buf[a]) * (buf[c + 1] - buf[a + 1]) - (buf[b + 1] - buf[a + 1]) * (buf[c] - buf[a]);
    if ((k & 1 ? -sign : sign) * turn < -0.05) return false;
    a = b; b = c;
  }
  return true;
}

function drawKagomeWeaveLayer(ctx, frame) {
  const {
    weave, isEuclid, gap, scaleE, finer, funnels, G, W, H,
    sharpLinear, edgeRgb, gCol, hiCol, useBlur, travel, fboDpr,
  } = frame;
  const {
    gl, kagomePolyP, kagomeVbo, kagomeVao,
    kagEnx, kagEny, kagCellPool, kagCells,
  } = ctx;

  const invScaleE = finer / Math.max(1e-6, scaleE);
  const eRimAdd = isEuclid ? 0.55 * invScaleE : 0;
  const eHaloAdd = isEuclid ? 1.15 * invScaleE : 0;
  const eGlowAdd = isEuclid ? 2.0 * invScaleE : 0;

  const hyp = !isEuclid, GAP = gap || 0.5, haloMul = BAND_RIM + GAP;
  const cuffs = hyp && funnels ? funnels.map((f) => unitLn(f.n)) : [];
  const onCuff = (u0, u1, u2) => cuffs.some((cf) => Math.abs(Math.abs(u0 * cf[0] + u1 * cf[1] - u2 * cf[2]) - 1) < 1e-6);
  const P = weave.map((g) => {
    const colRgb = parseHexRgb(g.color);
    return { g, colLin: toColor3(colRgb, sharpLinear), rimLin: toColor3(rimRgb(colRgb, edgeRgb), sharpLinear), any: false, ls: [] };
  });
  // (past 16 times the bands that the window shows, and no others: the chart's rule goes by the chart's own frame, which the deep camera's is not, and of thousands listed each was
  // held against each other for where they cross)
  const win = hyp && G.deep ? deepWindow(G.deep, W, H) : null;
  const leftOut = (l) => { if (!win) return hyp && bandLeftOut(G, W, G.Rpx, l.n, l.half); const [n0, n1, n2] = unitLn(l.n); return !stretchIn(win, n0, n1, n2, l.half * BAND_GLOW); };
  let cmax = 0, nls = 0;
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi], src = q.g && q.g.lines;
    if (!src || !src.length) continue;
    for (let li = 0; li < src.length; li++) {
      const l = src[li];
      if (!(l.half > 0) || leftOut(l)) continue;
      const rim = l.half * BAND_RIM + eRimAdd, halo = rim + l.half * GAP + (hyp ? 0 : 0.6 * invScaleE);
      if (!q.g.on) {
        const nv = hyp ? unitLn(l.n) : [-l.t[1], l.t[0], -l.t[1] * l.p[0] + l.t[0] * l.p[1]];
        q.ls.push({ half: l.half, rim, halo, id: q.ls.length, gi, g: nls++, n: nv, n0: nv[0], n1: nv[1], n2: nv[2] });
        if (halo > cmax) cmax = halo;
      }
      q.any = true;
    }
  }
  let below = false;
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi];
    if (q.g.on || !q.any) continue;
    if (below) drawWeavePass(ctx, frame, q.g.lines, haloMul, [[haloMul, eHaloAdd, gCol, 1]], cuffs.length ? onCuff : null);
    drawWeavePass(ctx, frame, q.g.lines, BAND_RIM, [[BAND_RIM, eRimAdd, q.rimLin, 1], [1, 0, q.colLin, 1]]);
    below = true;
  }

  // (the cells, and the order of the coats: kagome-geom.js, the 2D painter's too. While the picture moves fast a cell
  // under a few pixels is left out, and its curves bend more before they are cut finer: the card's own level of detail)
  const kagMinPx = useBlur && travel >= 2.5 ? Math.min(4.0, 1.0 + 0.10 * travel) : 1.0;
  const kagBendMul = useBlur && travel >= 4.0 ? 2.5 : 1.0;
  const aaPx = 0.65 / Math.max(0.5, fboDpr);
  const pushPolyBuf = (dst, buf, nPts) => {
    if (nPts < 3 || nPts > 200) return;
    let ar = 0;
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1;
      ar += buf[2 * i] * buf[2 * j + 1] - buf[2 * j] * buf[2 * i + 1];
    }
    if (!Number.isFinite(ar) || Math.abs(ar) < 1e-6) return;
    const outSign = ar >= 0 ? 1 : -1, need = dst.len + (9 * nPts - 6) * 3;
    if (need > dst.buf.length) {
      let next = dst.buf.length || 512;
      while (next < need) next *= 2;
      const grown = new Float32Array(next);
      if (dst.len) grown.set(dst.buf.subarray(0, dst.len));
      dst.buf = grown;
    }
    const out = dst.buf;
    let w = dst.len, from = 0;
    while (from < nPts && !rungsLie(buf, nPts, from, outSign)) from++;
    for (let k = 2; k < nPts; k++) for (let j = k - 2; j <= k; j++) { const i = rungAt(from, j, nPts); out[w++] = buf[2 * i]; out[w++] = buf[2 * i + 1]; out[w++] = 1; }
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1;
      const dx = buf[2 * j] - buf[2 * i], dy = buf[2 * j + 1] - buf[2 * i + 1], l = Math.hypot(dx, dy);
      kagEnx[i] = l > 1e-6 ? (outSign * dy) / l : 0;
      kagEny[i] = l > 1e-6 ? (-outSign * dx) / l : 0;
    }
    const miterOff = (a, b, e) => {
      let nx = kagEnx[a] + kagEnx[b], ny = kagEny[a] + kagEny[b];
      const l = Math.hypot(nx, ny);
      if (l <= 1e-5) return [kagEnx[e] * aaPx, kagEny[e] * aaPx];
      const m = Math.min(1.6, 1 / Math.max(0.4, (nx * kagEnx[e] + ny * kagEny[e]) / l));
      return [(nx / l) * aaPx * m, (ny / l) * aaPx * m];
    };
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1, pi = i === 0 ? nPts - 1 : i - 1;
      const [nxi, nyi] = miterOff(pi, i, i), [nxj, nyj] = miterOff(i, j, i);
      const ax = buf[2 * i], ay = buf[2 * i + 1], bx = buf[2 * j], by = buf[2 * j + 1];
      out[w++] = ax; out[w++] = ay; out[w++] = 1;
      out[w++] = bx; out[w++] = by; out[w++] = 1;
      out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
      out[w++] = ax; out[w++] = ay; out[w++] = 1;
      out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
      out[w++] = ax + nxi; out[w++] = ay + nyi; out[w++] = 0;
    }
    dst.len = w;
  };
  const makeLayer = () => ({ buf: new Float32Array(512), len: 0 });
  const cells = kagCellPool;
  for (const c of cells.values()) c.halo.len = c.rim.len = c.body.len = 0;
  const cellOf = (k) => {
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { halo: makeLayer(), rim: makeLayer(), body: makeLayer() }));
    return c;
  };
  const NP = P.length;
  const ord2 = kagCells.lay(P, nls, cmax, hyp, G, W, H, scaleE, kagMinPx, kagBendMul, cellOf, pushPolyBuf);
  const drawList = [];
  let totalFloats = 0;
  const enqueueCl = (cl, q) => {
    for (const [layer, col] of [[cl.halo, gCol], [cl.rim, q.rimLin], [cl.body, q.colLin]]) {
      if (layer.len) { drawList.push([layer, col]); totalFloats += layer.len; }
    }
  };
  for (let i = 0; i < NP; i++) { const cl = cells.get(1024 + i); if (cl) enqueueCl(cl, P[i]); }
  for (let oi = 0; oi < ord2.length; oi++) { const i = ord2[oi], cl = cells.get(2048 + i); if (cl) enqueueCl(cl, P[i]); }
  if (totalFloats > 0) {
    ctx.ensureKagomeCap(totalFloats);
    const kagomeVtxBuf = ctx.kagomeVtxBuf;
    let off = 0;
    const ranges = new Array(drawList.length);
    for (let di = 0; di < drawList.length; di++) {
      const [layer, col] = drawList[di];
      kagomeVtxBuf.set(layer.buf.subarray(0, layer.len), off);
      ranges[di] = [off / 3, layer.len / 3, col];
      off += layer.len;
    }
    uploadSubBuf(gl, kagomeVbo, kagomeVtxBuf, off);
    bindChartProgram(ctx, frame, kagomePolyP, kagomeVao);
    for (let di = 0; di < ranges.length; di++) {
      const [firstV, countV, col] = ranges[di];
      gl.uniform4f(kagomePolyP.u.uColor, col[0], col[1], col[2], 1.0);
      gl.drawArrays(gl.TRIANGLES, firstV, countV);
    }
  }
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi];
    if (!q.g.on || !q.any) continue;
    drawWeavePass(ctx, frame, q.g.lines, BAND_GLOW, [[BAND_GLOW, eGlowAdd, hiCol, hiCol[3]], [BAND_RIM, eRimAdd, q.rimLin, 1], [1, 0, q.colLin, 1]]);
  }
}

export function drawWeaveLayer(ctx, frame) {
  if (!frame.weave || !frame.weave.length) return;
  if (!frame.woven) drawPlainWeaveLayer(ctx, frame);
  else drawKagomeWeaveLayer(ctx, frame);
}
