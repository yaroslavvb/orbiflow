// jet-copies.js — the jets under "Time + Color": the nozzles of the surface's own piece laid once in every copy of it that the
// fluid's piece holds, with the colour and the time each copy says.

import { mul } from './hyp.js';
import { tcMoves, tcLocate, tcDepth, tcMirrorBeside } from './tc-kernel.js';

/** How far apart two frames stand (a nozzle's place and heading): { pos, dir }, their own points and a point `s` ahead of each. */
function frameGap(kind, F, G, s) {
  const gap = (a, b) => (kind === 'H' ? Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
    : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
      : Math.hypot(a[0] - b[0], a[1] - b[1]));
  const ahead = (M) => {
    if (kind === 'E') { const l = Math.hypot(M[0], M[3]) || 1; return [M[2] + (s * M[0]) / l, M[5] + (s * M[3]) / l, 1]; }
    const c = kind === 'H' ? Math.cosh(s) : Math.cos(s), sn = kind === 'H' ? Math.sinh(s) : Math.sin(s);
    return [sn * M[0] + c * M[2], sn * M[3] + c * M[5], sn * M[6] + c * M[8]];
  };
  return { pos: gap([F[2], F[5], F[8]], [G[2], G[5], G[8]]), dir: gap(ahead(F), ahead(G)) };
}

/**
 * The colour and the time a nozzle had on the last piece of surface, for the piece that is that one reshaped
 * (tc.prev, tc-kernel.js): { c, t } or null where the last piece had no such nozzle there. The nozzle's home frame
 * J0 is laid over the last piece; the copy of that piece it comes into is found, and there the last piece's own
 * nozzle of the same feature that stands in the same place with the same heading. A nozzle on a point where copies
 * meet (a cone point, a corner) stands in several copies at once: the walk goes on round the point, from copy to
 * copy, to the one where the headings agree.
 */
function carriedLabel(tc, key, J0, radius) {
  const pv = tc.prev, old = pv && pv.tc;
  if (!old || !old.laid || !old.laid.length) return null;
  const cands = old.laid.filter((c) => c.key === key);
  if (!cands.length) return null;
  const kind = tc.kind, s = kind === 'E' ? Math.max(1e-9, 0.5 * radius) : 0.3, tol = 0.7 * tcDepth(old), N = old.N;
  const Y = mul(pv.A, J0), loc = tcLocate(old, [Y[2], Y[5], Y[8]]);
  let best = null, frontier = [{ F: mul(loc.f, Y), vi: loc.vi }];
  const seen = new Set(), sig = (F) => [F[2], F[5], F[0], F[3]].map((x) => Math.round(x * 2000)).join(',');
  seen.add(sig(frontier[0].F));
  for (let depth = 0; depth <= 8 && frontier.length; depth++) {
    const next = [];
    for (const st of frontier) {
      for (const c of cands) {
        const g = frameGap(kind, st.F, c.J, s);
        if (g.pos <= tol && (!best || g.pos + g.dir < best.score)) best = { score: g.pos + g.dir, c, vi: st.vi };
      }
      if (depth === 8) continue;
      for (const wl of old.walls) {
        const F2 = mul(wl.gInv, st.F);
        if (!cands.some((c) => frameGap(kind, F2, c.J, s).pos <= tol)) continue;
        const k = sig(F2);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ F: F2, vi: old.mul[st.vi * N + wl.vi] });
      }
    }
    frontier = next;
  }
  if (!best) return null;
  // (the copy's value after the nozzle's own time there: tc-group.js, valMul)
  const v = old.vals[best.vi], m = old.m;
  return { c: v.p[best.c.tcc % v.p.length], t: (((v.t + (v.r ? -1 : 1) * (best.c.tct || 0)) % m) + m) % m, r: !!v.r !== !!best.c.tcr ? 1 : 0 };
}

/**
 * The nozzles of the surface's own piece, each laid once in every copy of it ("Time + Color"): whole sets of copies
 * only, as many nozzles as the budget has room for. Each copy knows its value (`tcv`), the nozzle it is a copy of
 * (`src`), and the colour number and the part of the period its nozzle has at home (`tcc`, `tct`; `tcr`: its round
 * runs backwards there, which a nozzle taken over from a copy that turned time round does). The home ones
 * are written on the piece's own account (`tc.laid`), for the next piece to take over (carriedLabel). `mid`: from the
 * frame of the surface's own piece to the frame of the fluid's, where that has one of its own (fluid-domain.js).
 */
export function tcNozzles(tc, nozzles, mid, budget) {
  const N = tc.N, most = Math.max(1, Math.floor(budget / N)), out = [], laid = [];
  let src = 0;
  for (const nz of nozzles) {
    if (src >= most) break;
    const J = nz.J;
    if (!J.every(Number.isFinite)) continue;
    const moves = tcMoves(tc, [J[2], J[5], J[8]]), J0 = mul(moves[0].M, J);
    // (the colour at home: the first one; but a jet that runs beside a mirror takes one that the mirror keeps, where
    // there is one, so that the jet and its image across the mirror are one plume of one colour)
    let tcc = 0, tct = 0, tcr = 0;
    if (tc.n > 1) {
      const mr = tcMirrorBeside(tc, [J0[2], J0[5], J0[8]]);
      if (mr && (nz.kind === 'corner' || nz.kind === 'mirror' || mr.dist < 2 * nz.radius)) {
        const p = tc.vals[mr.vi].p;
        if (p[0] !== 0) { const kept = p.findIndex((x, c) => x === c); if (kept >= 0) tcc = kept; }
      }
    }
    // (the piece is the last one reshaped by a slider: the nozzle keeps the colour and the time it had there)
    const key = `${nz.kind}:${nz.fi}:${nz.part || 0}:${nz.sub || 0}`;
    const was = tc.prev ? carriedLabel(tc, key, J0, nz.radius) : null;
    if (was) { tcc = was.c; tct = was.t; tcr = was.r || 0; }
    laid.push({ key, J: J0, tcc, tct, tcr });
    for (const mv of moves) {
      const M = mid ? mul(mid, mv.M) : mv.M;
      out.push({ ...nz, J: mul(M, J), wells: (nz.wells || []).map((wl) => ({ ...wl, J: mul(M, wl.J) })), tcv: mv.vi, src, tcc, tct, tcr });
    }
    src++;
  }
  tc.laid = laid;
  return out;
}
