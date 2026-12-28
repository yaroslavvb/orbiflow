// jet-copies.js — the jets under "Time + Color": the nozzles of the surface's own piece laid once in every copy of it that the
// fluid's piece holds, with the colour and the time each copy says.

import { mul } from './hyp.js';
import { tcColorOf, tcMoves, tcLocate, tcDepth, tcMirrorBeside } from './tc-kernel.js';
import { gapOf } from './tc-group.js';
import { tcInk } from './ink-palette.js';
import { euclidSymDist } from './jet-nozzles.js';
import { colorAtHome, copiesOn } from './tc-inks.js';

/** How far apart two frames stand (a nozzle's place and heading): { pos, dir }, their own points and a point `s` ahead of each. */
function frameGap(kind, F, G, s) {
  const ahead = (M) => {
    if (kind === 'E') { const l = Math.hypot(M[0], M[3]) || 1; return [M[2] + (s * M[0]) / l, M[5] + (s * M[3]) / l, 1]; }
    const c = kind === 'H' ? Math.cosh(s) : Math.cos(s), sn = kind === 'H' ? Math.sinh(s) : Math.sin(s);
    return [sn * M[0] + c * M[2], sn * M[3] + c * M[5], sn * M[6] + c * M[8]];
  };
  return { pos: gapOf(kind, [F[2], F[5], F[8]], [G[2], G[5], G[8]]), dir: gapOf(kind, ahead(F), ahead(G)) };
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
 * frame of the surface's own piece to the frame of the fluid's, where that has one of its own (fluid-domain-kernel.js).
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
    const key = `${nz.kind}:${nz.id ?? nz.fi}:${nz.part || 0}:${nz.sub || 0}`;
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

/**
 * A colouring and a timing ("Time + Color", tc-kernel.js): the copy of the value v gives its ink at the time, and
 * where there are colours in the colour, that the value says. `tph`: how far behind the home copy it runs, as a
 * part of the period; `hue`: the ink of its colour, in place of its feature's own.
 * `tback`: its round runs backwards. A value may turn time round (a space-time crystal's symmetry): the copy then
 * does at the time t what the home copy does at −(t − τ T/m), and so do its nozzles: their flash, their sway and
 * the bands of their tones come in the home copy's order turned round. Such a nozzle catches what its partner blew, by
 * a film of the last period, and lays nothing itself (fluid-turn-gl.js). Until there is a film, and on a piece with more
 * walls than it can be read across, it lays a push and ink as the others do, the push the home copy's own, carried over:
 * the ink that the fluid then carries off does not run backwards, and the law holds of what drives the fluid alone (as
 * the paper has it of a driven crystal's potential). The Clocks show it whole.
 * (The nozzle's own time at home, `tct` and `tcr`, is a motion of the period's circle too, taken over from the last
 *  piece under a slider: the copy's time is the value's motion after the nozzle's.)
 */
function timeCopies(domain, list, colored) {
  const { tc } = domain;
  for (const o of list) {
    const v = tc.vals[o.tcv], sv = v.r ? -1 : 1;
    o.tph = ((((v.t + sv * (o.tct || 0)) % tc.m) + tc.m) % tc.m) / tc.m;
    o.tback = !!v.r !== !!o.tcr;
    o.tfwd = !v.r;       // (its copy's own time runs forwards: where the others' jets catch, only such a copy's lay anything)
    if (colored) inkCopy(domain, o);
  }
}

/** The colour number of the copy `o` and its ink. Where the colours are carried over the walls (tc-inks.js) both are what the piece has at home; and a well round which the copies have different ones (`round`: a cone point, a corner) is of none of them. */
function inkCopy(domain, o) {
  const { tc, times, colorSym } = domain, c = tcColorOf(tc, o.tcv, o.tcc);
  o.tccNow = times ? colorAtHome(domain, o.inkAt, c) : c;
  o.hue = times ? colorSym.inks[o.tccNow] : tcInk(tc.n, c);
  if (o.round?.some((perm) => colorAtHome(domain, perm, o.tccNow) !== o.tccNow)) o.mixedTc = true;
}

/** Whether two wells of one feature stand on one place of the fluid's piece. */
function wellSamePlace(domain, a, b) {
  if (Math.abs(a.radius - b.radius) > 1e-6) return false;
  const K = domain.kind, tol = 0.25 * a.radius;
  if (K === 'E') {
    if (!a.uv || !b.uv) return false;
    const syms = domain.syms && domain.syms.length ? domain.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
    return syms.some((s) => euclidSymDist(domain, a.uv, b.uv, s) < tol);
  }
  const at = K === 'H' ? 'q' : 'p', pa = a.copies[0]?.[at], pb = b.copies[0]?.[at];
  return !!(pa && pb && gapOf(K, pa, pb) < tol);
}

const pulseOf = ({ tph, tback, tfwd, tcv, tccNow, hue, ink, fi, tone, mixedTc }) =>
  ({ tph, tback: !!tback, tfwd: !!tfwd, tcv, tccNow, hue, ink, fi, tone, mixedTc });

/**
 * A cone or mirror corner can be fixed in space but shifted in time.
 * Keep one physical site and all its distinct arrival times. mixedTc on
 * the site groups presets as before. On each arrival it means that the
 * *same instant* has conflicting colours, not that later flashes change hue.
 * A copy whose time runs backwards arrives there too, with its round turned
 * round: `phases` are the arrivals that run forwards, `phasesBack` the others.
 */
function sharedSites(domain, wells, colored) {
  const sites = [];
  for (const w of wells) {
    const prev = sites.find((o) => o.key === w.key && wellSamePlace(domain, o, w));
    if (prev) {
      if (!prev.phases && (prev.tph !== w.tph || !prev.tback !== !w.tback)) prev.phases = [pulseOf(prev)];
      if (prev.phases) {
        const pulse = prev.phases.find(p => p.tph === w.tph && p.tback === !!w.tback);
        if (!pulse) prev.phases.push(pulseOf(w));
        else {
          if (colored && pulse.tccNow !== w.tccNow) pulse.mixedTc = true;
          if (w.tfwd) pulse.tfwd = true;
        }
      } else if (w.tfwd) prev.tfwd = true;
      if (colored && prev.tccNow !== w.tccNow) prev.mixedTc = true;
    } else {
      sites.push(w);
    }
  }
  sites.forEach((w, i) => {
    w.index = i;
    if (!w.phases) return;
    const back = w.phases.filter(p => p.tback).sort((a, b) => a.tph - b.tph);
    if (back.length) { w.phasesBack = back; w.phases = w.phases.filter(p => !p.tback); }
    if (w.phases.length) w.phases.sort((a, b) => a.tph - b.tph); else delete w.phases;
  });
  return sites;
}

/**
 * Where the jets of the copies that turn time round catch (fluid-turn-gl.js), all that such a copy does comes by the
 * film, the rounds that arrive at a shared site among it. So a site then lays the arrivals of the copies that run
 * forwards alone: `fwdOnly` is the site with those (null: it has none, and lays nothing). A site of one arrival says
 * the same by its own `tfwd`.
 */
function forwardSites(sites) {
  for (const w of sites) {
    if (!w.phases && !w.phasesBack) continue;
    const a = (w.phases || []).filter((p) => p.tfwd), b = (w.phasesBack || []).filter((p) => p.tfwd);
    w.fwdOnly = a.length || b.length ? { src: w.src, ...(a.length ? { phases: a } : {}), ...(b.length ? { phasesBack: b } : {}) } : null;
  }
}

/** The jets and wells of buildJets under the assignment on the fluid's piece: each copy at its time and in its colour, and the wells that share a place one site. `sources`: how many nozzles the surface's own piece has. */
export function timedJets(domain, { kind, key, radius, jets, wells }, sources) {
  const tc = domain.tc;
  // (colours that no generator moves are no colouring: the jets keep their features' own inks, as under a timing alone)
  const colored = tc.n > 1 && tc.vals.some((v) => v.p.some((x, c) => x !== c));
  timeCopies(domain, [...jets, ...wells], colored);
  const sites = sharedSites(domain, wells, colored);
  if (tc.vals.some((v) => v.r)) forwardSites(sites);
  tc.jetPacketsPerStep = jets.length + sites.length;
  const copies = copiesOn(domain), coverage = { sources, copies, expected: sources * copies, placed: jets.length };
  return { kind, key, radius, jets, wells: sites, tc: { period: tc.period, n: tc.n, m: tc.m, N: tc.N, text: tc.text, coverage } };
}
